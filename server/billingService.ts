import crypto from 'node:crypto';
import type {
  BillingBill,
  BillingBillStatus,
  BillingBootstrapResponse,
  BillingCase,
  BillingClient,
  BillingCreditNote,
  BillingDashboardSummary,
  BillingDocType,
  BillingLedgerEntry,
  BillingPayment,
  BillingPaymentMethod,
  BillingPaymentMode,
  BillingQuotation,
  BillingReceipt,
  BillingRefund,
  BillingSettings,
} from '../src/billing/types';
import {
  DEFAULT_BILLING_TERMS_CLAUSES,
  addDaysIsoDate,
  allocatePaymentBreakdown,
  amountToIndianWords,
  buildMonthlyDueDate,
  computeFeeBreakdown,
  computePreFilingRefundBreakdown,
  roundCurrency,
  validateIndianPhone,
  validateOptionalAadhaar,
} from '../src/billing/utils.ts';
import type { ChamberDatabase } from './db.ts';
import type { ChamberStorageManager } from './storage.ts';
import { BillingAadhaarVault } from './billingCrypto.ts';

export interface BillingActor {
  userId: string;
  username: string;
  role: string;
  deviceId?: string;
  ipAddress?: string;
}

export class BillingDomainError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizePaymentMethod(raw?: string): BillingPaymentMethod {
  const s = String(raw || '').trim();
  if (s === 'Cash') return 'Cash';
  if (s === 'UPI') return 'UPI';
  if (s === 'Cheque') return 'Cheque';
  if (s === 'Bank' || s === 'Bank Transfer') return 'Bank';
  return 'UPI';
}

export class ChamberBillingService {
  private readonly db: ChamberDatabase;
  private readonly storage: ChamberStorageManager;
  private readonly aadhaarVault: BillingAadhaarVault;
  private schedulerTimer: NodeJS.Timeout | null = null;

  constructor(db: ChamberDatabase, storage: ChamberStorageManager) {
    this.db = db;
    this.storage = storage;
    this.aadhaarVault = new BillingAadhaarVault(storage.paths.configDir);
  }

  startScheduler(): void {
    // Run once at boot (catches up 1st-of-month bills and overdue late fees safely/idempotently)
    try {
      this.runMonthlyBillingCycle();
    } catch {
      // Ignore startup cycle errors gracefully
    }
    if (!this.schedulerTimer) {
      // Check every 60 minutes for date rollover to 1st of month or past due dates
      this.schedulerTimer = setInterval(() => {
        try {
          this.runMonthlyBillingCycle();
        } catch {
          // Ignore background tick failures cleanly
        }
      }, 60 * 60 * 1000);
      this.schedulerTimer.unref?.();
    }
  }

  stopScheduler(): void {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private get sql() {
    return this.db.getRawSqlite();
  }

  /**
   * Generates sequential, per-advocate document numbers that are never decremented or reused:
   * QUO/2026/0001, BILL/2026/0001, REC/2026/0001, RV/2026/0001, CN/2026/0001
   */
  private nextDocumentNumber(
    advocateUserId: string,
    docType: BillingDocType,
    prefix: string,
    dateIso: string
  ): string {
    const parsedYear = Number(String(dateIso || '').slice(0, 4));
    const year = parsedYear >= 2000 && parsedYear <= 2100 ? parsedYear : new Date().getFullYear();

    this.sql
      .prepare(
        `INSERT INTO billing_sequences (advocate_user_id, doc_type, year, last_seq)
         VALUES (?, ?, ?, 1)
         ON CONFLICT(advocate_user_id, doc_type, year)
         DO UPDATE SET last_seq = billing_sequences.last_seq + 1`
      )
      .run(advocateUserId, docType, year);

    const row = this.sql
      .prepare(
        'SELECT last_seq FROM billing_sequences WHERE advocate_user_id = ? AND doc_type = ? AND year = ?'
      )
      .get(advocateUserId, docType, year) as { last_seq: number };

    const cleanPrefix = prefix.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase() || docType;
    return `${cleanPrefix}/${year}/${String(row.last_seq).padStart(4, '0')}`;
  }

  getSettings(advocateUserId: string): BillingSettings {
    const row = this.sql
      .prepare('SELECT data_json FROM billing_settings WHERE advocate_user_id = ?')
      .get(advocateUserId) as { data_json: string } | undefined;

    if (row) {
      return JSON.parse(row.data_json) as BillingSettings;
    }

    const coreSettings = this.db.getSettings();
    const defaults: BillingSettings = {
      advocateUserId,
      officeName: `${coreSettings.advocateName || 'Advocate'} Chambers`,
      advocateName: coreSettings.advocateName || 'Advocate',
      designation: 'Advocate',
      courtLine: 'M.P. High Court',
      enrollmentNo: coreSettings.enrollmentNo || '',
      officeAddress: coreSettings.chamberLocation || 'Jabalpur, Madhya Pradesh',
      officePhone: '',
      upiId: '',
      upiLabel: 'Google Pay / PhonePe',
      defaultDueDays: 2,
      monthlyPaymentDeadlineDay: 5,
      lateFeeAmount: 500,
      numberPrefixQuotation: 'QUO',
      numberPrefixBill: 'BILL',
      numberPrefixReceipt: 'REC',
      termsClauses: [...DEFAULT_BILLING_TERMS_CLAUSES],
      updatedAt: new Date().toISOString(),
    };

    this.sql
      .prepare(
        `INSERT OR IGNORE INTO billing_settings (advocate_user_id, data_json, updated_at)
         VALUES (?, ?, ?)`
      )
      .run(advocateUserId, JSON.stringify(defaults), defaults.updatedAt);

    return defaults;
  }

  updateSettings(
    advocateUserId: string,
    patch: Partial<BillingSettings>,
    actor: BillingActor
  ): BillingSettings {
    const current = this.getSettings(advocateUserId);

    const validateOptionalDataUrl = (url?: string): string | undefined => {
      if (!url) return undefined;
      const trimmed = url.trim();
      if (!trimmed) return undefined;
      if (!/^data:image\/(?:png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
        throw new BillingDomainError(400, 'Uploaded image must be valid PNG/JPEG/WEBP/SVG.');
      }
      if (trimmed.length > 2_000_000) {
        throw new BillingDomainError(400, 'Uploaded image exceeds 1.5 MB limit.');
      }
      return trimmed;
    };

    const next: BillingSettings = {
      ...current,
      officeName: typeof patch.officeName === 'string' ? patch.officeName.trim() || current.officeName : current.officeName,
      advocateName: typeof patch.advocateName === 'string' ? patch.advocateName.trim() || current.advocateName : current.advocateName,
      designation:
        typeof patch.designation === 'string'
          ? patch.designation.trim() || 'Advocate'
          : current.designation || 'Advocate',
      courtLine:
        typeof patch.courtLine === 'string'
          ? patch.courtLine.trim()
          : current.courtLine,
      enrollmentNo: typeof patch.enrollmentNo === 'string' ? patch.enrollmentNo.trim() : current.enrollmentNo,
      officeAddress: typeof patch.officeAddress === 'string' ? patch.officeAddress.trim() : current.officeAddress,
      officePhone: typeof patch.officePhone === 'string' ? patch.officePhone.trim() : current.officePhone,
      upiId: typeof patch.upiId === 'string' ? patch.upiId.trim() : current.upiId,
      upiLabel:
        typeof patch.upiLabel === 'string'
          ? patch.upiLabel.trim() || 'Google Pay / PhonePe'
          : current.upiLabel || 'Google Pay / PhonePe',
      upiQrDataUrl:
        patch.upiQrDataUrl === ''
          ? undefined
          : patch.upiQrDataUrl !== undefined
            ? validateOptionalDataUrl(patch.upiQrDataUrl)
            : current.upiQrDataUrl,
      officeLogoDataUrl:
        patch.officeLogoDataUrl === ''
          ? undefined
          : patch.officeLogoDataUrl !== undefined
            ? validateOptionalDataUrl(patch.officeLogoDataUrl)
            : current.officeLogoDataUrl,
      signatureDataUrl:
        patch.signatureDataUrl === ''
          ? undefined
          : patch.signatureDataUrl !== undefined
            ? validateOptionalDataUrl(patch.signatureDataUrl)
            : current.signatureDataUrl,
      defaultDueDays:
        typeof patch.defaultDueDays === 'number'
          ? Math.max(0, Math.min(60, Math.round(patch.defaultDueDays)))
          : current.defaultDueDays,
      monthlyPaymentDeadlineDay:
        typeof patch.monthlyPaymentDeadlineDay === 'number'
          ? Math.max(1, Math.min(28, Math.round(patch.monthlyPaymentDeadlineDay)))
          : current.monthlyPaymentDeadlineDay,
      lateFeeAmount:
        typeof patch.lateFeeAmount === 'number'
          ? roundCurrency(Math.max(0, patch.lateFeeAmount))
          : current.lateFeeAmount,
      numberPrefixQuotation: current.numberPrefixQuotation,
      numberPrefixBill: current.numberPrefixBill,
      numberPrefixReceipt: current.numberPrefixReceipt,
      termsClauses:
        Array.isArray(patch.termsClauses) && patch.termsClauses.length > 0
          ? patch.termsClauses.map((c) => String(c || '').trim()).filter(Boolean)
          : current.termsClauses,
      updatedAt: new Date().toISOString(),
    };

    this.sql
      .prepare(
        `INSERT INTO billing_settings (advocate_user_id, data_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(advocate_user_id) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`
      )
      .run(advocateUserId, JSON.stringify(next), next.updatedAt);

    this.db.appendAudit({
      action: 'Updated Billing Settings',
      category: 'Security',
      actorUserId: actor.userId,
      actorUsername: actor.username,
      deviceId: actor.deviceId,
      ipAddress: actor.ipAddress,
      resourceType: 'billing_settings',
      resourceId: advocateUserId,
      outcome: 'success',
      details: `Updated billing defaults (dueDays=${next.defaultDueDays}, monthlyDay=${next.monthlyPaymentDeadlineDay}, lateFee=${next.lateFeeAmount}).`,
    });

    return next;
  }

  private getClientLatestBalance(advocateUserId: string, clientId: string): number {
    const row = this.sql
      .prepare(
        `SELECT data_json FROM billing_ledger_entries
         WHERE advocate_user_id = ? AND client_id = ?
         ORDER BY created_at DESC, rowid DESC LIMIT 1`
      )
      .get(advocateUserId, clientId) as { data_json: string } | undefined;
    if (!row) return 0;
    const parsed = JSON.parse(row.data_json) as BillingLedgerEntry;
    return roundCurrency(parsed.runningBalance);
  }

  private appendLedgerEntry(params: {
    advocateUserId: string;
    clientId: string;
    caseId?: string;
    quotationId?: string;
    billId?: string;
    receiptId?: string;
    refundId?: string;
    creditNoteId?: string;
    entryDate: string;
    entryType: BillingLedgerEntry['entryType'];
    documentNumber: string;
    description: string;
    debit: number;
    credit: number;
    createdBy: string;
  }): BillingLedgerEntry {
    const prevBal = this.getClientLatestBalance(params.advocateUserId, params.clientId);
    const debit = roundCurrency(Math.max(0, params.debit));
    const credit = roundCurrency(Math.max(0, params.credit));
    const runningBalance = roundCurrency(prevBal + debit - credit);

    const entry: BillingLedgerEntry = {
      id: makeId('blg'),
      advocateUserId: params.advocateUserId,
      clientId: params.clientId,
      caseId: params.caseId,
      quotationId: params.quotationId,
      billId: params.billId,
      receiptId: params.receiptId,
      refundId: params.refundId,
      creditNoteId: params.creditNoteId,
      entryDate: params.entryDate,
      entryType: params.entryType,
      documentNumber: params.documentNumber,
      description: params.description,
      debit,
      credit,
      runningBalance,
      createdBy: params.createdBy,
      createdAt: new Date().toISOString(),
    };

    this.sql
      .prepare(
        `INSERT INTO billing_ledger_entries
         (id, advocate_user_id, client_id, case_id, quotation_id, entry_type, entry_date, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.id,
        entry.advocateUserId,
        entry.clientId,
        entry.caseId || null,
        entry.quotationId || null,
        entry.entryType,
        entry.entryDate,
        JSON.stringify(entry),
        entry.createdAt
      );

    return entry;
  }

  private saveQuotationRow(q: BillingQuotation): void {
    this.sql
      .prepare(
        `INSERT INTO billing_quotations
         (id, document_number, advocate_user_id, client_id, case_id, payment_mode, status, balance, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           balance = excluded.balance,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`
      )
      .run(
        q.id,
        q.documentNumber,
        q.advocateUserId,
        q.clientId,
        q.caseId || null,
        q.paymentMode,
        q.status,
        q.balance,
        JSON.stringify(q),
        q.createdAt,
        q.updatedAt
      );
  }

  private saveBillRow(b: BillingBill): void {
    this.sql
      .prepare(
        `INSERT INTO billing_bills
         (id, document_number, advocate_user_id, client_id, case_id, quotation_id, billing_month, due_date, status, late_fee_applied, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           late_fee_applied = excluded.late_fee_applied,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`
      )
      .run(
        b.id,
        b.documentNumber,
        b.advocateUserId,
        b.clientId,
        b.caseId || null,
        b.quotationId,
        b.billingMonth || null,
        b.dueDate,
        b.status,
        b.lateFeeApplied ? 1 : 0,
        JSON.stringify(b),
        b.createdAt,
        b.updatedAt
      );
  }

  private saveReceiptRow(r: BillingReceipt): void {
    this.sql
      .prepare(
        `INSERT INTO billing_receipts
         (id, document_number, advocate_user_id, client_id, case_id, quotation_id, bill_id, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        r.id,
        r.documentNumber,
        r.advocateUserId,
        r.clientId,
        r.caseId || null,
        r.quotationId || null,
        r.billId || null,
        JSON.stringify(r),
        r.createdAt
      );
  }

  private savePaymentRow(p: BillingPayment): void {
    this.sql
      .prepare(
        `INSERT INTO billing_payments
         (id, advocate_user_id, client_id, quotation_id, bill_id, receipt_id, amount, payment_date, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        p.id,
        p.advocateUserId,
        p.clientId,
        p.quotationId || null,
        p.billId || null,
        p.receiptId,
        p.amount,
        p.paymentDate,
        JSON.stringify(p),
        p.createdAt
      );
  }

  upsertClient(
    advocateUserId: string,
    payload: {
      id?: string;
      name: string;
      address?: string;
      phone: string;
      email?: string;
      aadhaar?: string;
      clearAadhaar?: boolean;
    },
    actor: BillingActor
  ): BillingClient {
    const name = String(payload.name || '').trim();
    const address = String(payload.address || '').trim();
    if (!name) throw new BillingDomainError(400, 'Client name is required.');

    const phoneRes = validateIndianPhone(payload.phone);
    if (!phoneRes.valid) {
      throw new BillingDomainError(400, phoneRes.error || 'Invalid 10-digit phone number.');
    }

    const aadhaarRes = validateOptionalAadhaar(payload.aadhaar);
    if (!aadhaarRes.valid) {
      throw new BillingDomainError(400, aadhaarRes.error || 'Invalid 12-digit Aadhaar number.');
    }

    const now = new Date().toISOString();
    const existingRow = payload.id
      ? (this.sql
          .prepare('SELECT * FROM billing_clients WHERE id = ? AND advocate_user_id = ?')
          .get(payload.id, advocateUserId) as
          | {
              id: string;
              aadhaar_encrypted: string | null;
              aadhaar_hash: string | null;
              aadhaar_masked: string | null;
              created_at: string;
            }
          | undefined)
      : undefined;

    let aadhaarEncrypted = existingRow?.aadhaar_encrypted || null;
    let aadhaarHash = existingRow?.aadhaar_hash || null;
    let aadhaarMasked = existingRow?.aadhaar_masked || undefined;

    if (payload.clearAadhaar) {
      aadhaarEncrypted = null;
      aadhaarHash = null;
      aadhaarMasked = undefined;
    } else if (aadhaarRes.digits) {
      const sealed = this.aadhaarVault.encryptAadhaar(aadhaarRes.digits);
      aadhaarEncrypted = sealed.encrypted;
      aadhaarHash = sealed.hash;
      aadhaarMasked = sealed.masked;
    }

    const client: BillingClient = {
      id: existingRow?.id || payload.id || makeId('bcli'),
      advocateUserId,
      name,
      address,
      phone: phoneRes.digits,
      email: payload.email?.trim() || undefined,
      aadhaarMasked,
      hasAadhaar: Boolean(aadhaarEncrypted && aadhaarMasked),
      createdAt: existingRow?.created_at || now,
      updatedAt: now,
    };

    this.sql
      .prepare(
        `INSERT INTO billing_clients
         (id, advocate_user_id, name, phone, aadhaar_encrypted, aadhaar_hash, aadhaar_masked, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           phone = excluded.phone,
           aadhaar_encrypted = excluded.aadhaar_encrypted,
           aadhaar_hash = excluded.aadhaar_hash,
           aadhaar_masked = excluded.aadhaar_masked,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`
      )
      .run(
        client.id,
        advocateUserId,
        client.name,
        client.phone,
        aadhaarEncrypted,
        aadhaarHash,
        aadhaarMasked || null,
        JSON.stringify(client),
        client.createdAt,
        client.updatedAt
      );

    this.db.appendAudit({
      action: existingRow ? 'Updated Billing Client' : 'Created Billing Client',
      category: 'Case',
      actorUserId: actor.userId,
      actorUsername: actor.username,
      deviceId: actor.deviceId,
      ipAddress: actor.ipAddress,
      resourceType: 'billing_client',
      resourceId: client.id,
      outcome: 'success',
      details: `${existingRow ? 'Updated' : 'Created'} billing client "${client.name}" (${client.phone}).`,
    });

    return client;
  }

  upsertCase(
    advocateUserId: string,
    payload: {
      id?: string;
      clientId: string;
      caseNumber?: string;
      courtName?: string;
      caseTitle?: string;
      matterFiled?: boolean;
      linkedCaseMatterId?: string;
    },
    actor: BillingActor
  ): BillingCase {
    const clientRow = this.sql
      .prepare('SELECT id FROM billing_clients WHERE id = ? AND advocate_user_id = ?')
      .get(payload.clientId, advocateUserId);
    if (!clientRow) {
      throw new BillingDomainError(404, 'Client not found for this advocate.');
    }

    const caseNumber = payload.caseNumber?.trim() || undefined;
    const courtName = caseNumber ? payload.courtName?.trim() || undefined : payload.courtName?.trim() || undefined;
    const now = new Date().toISOString();

    const existing = payload.id
      ? (this.sql
          .prepare('SELECT created_at FROM billing_cases WHERE id = ? AND advocate_user_id = ?')
          .get(payload.id, advocateUserId) as { created_at: string } | undefined)
      : undefined;

    const bCase: BillingCase = {
      id: existing ? payload.id! : payload.id || makeId('bcas'),
      advocateUserId,
      clientId: payload.clientId,
      caseNumber,
      courtName,
      caseTitle: payload.caseTitle?.trim() || undefined,
      matterFiled: Boolean(payload.matterFiled),
      linkedCaseMatterId: payload.linkedCaseMatterId || undefined,
      createdAt: existing?.created_at || now,
      updatedAt: now,
    };

    this.sql
      .prepare(
        `INSERT INTO billing_cases
         (id, advocate_user_id, client_id, case_number, court_name, matter_filed, data_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           case_number = excluded.case_number,
           court_name = excluded.court_name,
           matter_filed = excluded.matter_filed,
           data_json = excluded.data_json,
           updated_at = excluded.updated_at`
      )
      .run(
        bCase.id,
        advocateUserId,
        bCase.clientId,
        bCase.caseNumber || null,
        bCase.courtName || null,
        bCase.matterFiled ? 1 : 0,
        JSON.stringify(bCase),
        bCase.createdAt,
        bCase.updatedAt
      );

    this.db.appendAudit({
      action: existing ? 'Updated Billing Case' : 'Created Billing Case',
      category: 'Case',
      actorUserId: actor.userId,
      actorUsername: actor.username,
      deviceId: actor.deviceId,
      ipAddress: actor.ipAddress,
      resourceType: 'billing_case',
      resourceId: bCase.id,
      outcome: 'success',
      details: `${existing ? 'Updated' : 'Created'} billing matter ${bCase.caseNumber || bCase.caseTitle || bCase.id} (matterFiled=${bCase.matterFiled}).`,
    });

    return bCase;
  }

  createQuotation(
    advocateUserId: string,
    payload: {
      clientId: string;
      caseId?: string;
      issueDate?: string;
      paymentMode: BillingPaymentMode;
      professionalFee: number;
      filingCourtFee?: number;
      otherCharges?: number;
      advanceAmount?: number;
      monthlyInstalmentAmount?: number;
      paymentMethod?: BillingPaymentMethod;
      referenceNumber?: string;
      notes?: string;
    },
    actor: BillingActor
  ): { quotation: BillingQuotation; receipt?: BillingReceipt } {
    return this.db.runInTransaction(() => {
      const client = this.sql
        .prepare('SELECT id, name FROM billing_clients WHERE id = ? AND advocate_user_id = ?')
        .get(payload.clientId, advocateUserId) as { id: string; name: string } | undefined;
      if (!client) {
        throw new BillingDomainError(404, 'Client not found.');
      }

      if (payload.caseId) {
        const cRow = this.sql
          .prepare('SELECT id FROM billing_cases WHERE id = ? AND advocate_user_id = ? AND client_id = ?')
          .get(payload.caseId, advocateUserId, payload.clientId);
        if (!cRow) {
          throw new BillingDomainError(404, 'Selected case does not belong to this client.');
        }
      }

      const feeBreakdown = computeFeeBreakdown({
        professionalFee: payload.professionalFee,
        filingCourtFee: payload.filingCourtFee,
        otherCharges: payload.otherCharges,
      });

      if (feeBreakdown.total <= 0) {
        throw new BillingDomainError(400, 'Total fee must be greater than ₹0.');
      }

      const settings = this.getSettings(advocateUserId);
      const issueDate = payload.issueDate?.slice(0, 10) || todayIsoDate();
      const paymentMode = payload.paymentMode;

      const requestedAdvance =
        paymentMode === 'full'
          ? feeBreakdown.total
          : roundCurrency(Math.max(0, Number(payload.advanceAmount) || 0));

      if (requestedAdvance > feeBreakdown.total) {
        throw new BillingDomainError(
          400,
          'Advance payment cannot exceed total quotation fee.'
        );
      }

      let monthlyInstalmentAmount = roundCurrency(
        Math.max(0, Number(payload.monthlyInstalmentAmount) || 0)
      );
      if (paymentMode === 'monthly' && feeBreakdown.total - requestedAdvance > 0 && monthlyInstalmentAmount <= 0) {
        throw new BillingDomainError(
          400,
          'Monthly instalment amount must be greater than ₹0 when balance remains.'
        );
      }
      if (paymentMode !== 'monthly') {
        monthlyInstalmentAmount = 0;
      }

      const now = new Date().toISOString();
      const quotationNumber = this.nextDocumentNumber(
        advocateUserId,
        'QUOTATION',
        settings.numberPrefixQuotation,
        issueDate
      );

      const initialBalance = roundCurrency(feeBreakdown.total - requestedAdvance);
      const quotation: BillingQuotation = {
        id: makeId('bquo'),
        documentNumber: quotationNumber,
        advocateUserId,
        clientId: payload.clientId,
        caseId: payload.caseId || undefined,
        issueDate,
        paymentMode,
        feeBreakdown,
        advanceAmount: requestedAdvance,
        monthlyInstalmentAmount,
        monthlyBillingDay: 1,
        totalPaid: requestedAdvance,
        lateFeesTotal: 0,
        refundedTotal: 0,
        balance: initialBalance,
        status:
          initialBalance === 0
            ? 'Fully Paid'
            : requestedAdvance > 0
              ? 'Partially Paid'
              : 'Issued',
        notes: payload.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      this.saveQuotationRow(quotation);

      // Record Quotation obligation debit in ledger
      this.appendLedgerEntry({
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        entryDate: issueDate,
        entryType: 'quotation',
        documentNumber: quotation.documentNumber,
        description: `Quotation (${paymentMode}) created — Total ${feeBreakdown.total}`,
        debit: feeBreakdown.total,
        credit: 0,
        createdBy: actor.username,
      });

      let createdReceipt: BillingReceipt | undefined;
      if (requestedAdvance > 0) {
        const receiptNumber = this.nextDocumentNumber(
          advocateUserId,
          'RECEIPT',
          settings.numberPrefixReceipt,
          issueDate
        );
        const breakdown =
          paymentMode === 'full'
            ? feeBreakdown
            : allocatePaymentBreakdown(feeBreakdown, requestedAdvance);

        createdReceipt = {
          id: makeId('brec'),
          documentNumber: receiptNumber,
          advocateUserId,
          clientId: quotation.clientId,
          caseId: quotation.caseId,
          quotationId: quotation.id,
          referencedDocNumber: quotation.documentNumber,
          receiptKind: paymentMode === 'full' ? 'full' : 'advance',
          paymentDate: issueDate,
          paymentMethod: payload.paymentMethod || 'UPI',
          referenceNumber: payload.referenceNumber?.trim() || undefined,
          feeBreakdown: breakdown,
          amountReceived: requestedAdvance,
          amountInWords: amountToIndianWords(requestedAdvance),
          quotationTotalSnapshot: feeBreakdown.total,
          totalPaidAfterReceipt: requestedAdvance,
          remainingBalanceAfterReceipt: initialBalance,
          balanceLabel:
            paymentMode === 'full'
              ? 'Paid in full'
              : initialBalance === 0
                ? 'Nil balance'
                : 'Balance due',
          immutable: true,
          notes: payload.notes?.trim() || undefined,
          createdAt: now,
        };

        this.saveReceiptRow(createdReceipt);
        this.savePaymentRow({
          id: makeId('bpay'),
          advocateUserId,
          clientId: quotation.clientId,
          caseId: quotation.caseId,
          quotationId: quotation.id,
          receiptId: createdReceipt.id,
          amount: requestedAdvance,
          paymentMethod: createdReceipt.paymentMethod,
          referenceNumber: createdReceipt.referenceNumber,
          paymentDate: issueDate,
          recordedByUserId: actor.userId,
          createdAt: now,
        });

        this.appendLedgerEntry({
          advocateUserId,
          clientId: quotation.clientId,
          caseId: quotation.caseId,
          quotationId: quotation.id,
          receiptId: createdReceipt.id,
          entryDate: issueDate,
          entryType: 'receipt',
          documentNumber: createdReceipt.documentNumber,
          description:
            paymentMode === 'full'
              ? `Full payment received (${createdReceipt.paymentMethod}) against ${quotation.documentNumber}`
              : `Advance received (${createdReceipt.paymentMethod}) against ${quotation.documentNumber}`,
          debit: 0,
          credit: requestedAdvance,
          createdBy: actor.username,
        });
      }

      this.db.appendAudit({
        action: 'Created Billing Quotation',
        category: 'Draft',
        actorUserId: actor.userId,
        actorUsername: actor.username,
        deviceId: actor.deviceId,
        ipAddress: actor.ipAddress,
        resourceType: 'billing_quotation',
        resourceId: quotation.id,
        outcome: 'success',
        details: `Created ${quotation.documentNumber} for ${client.name} (${paymentMode}, total=${feeBreakdown.total}, paid=${requestedAdvance}).`,
      });

      this.storage.saveJsonSnapshot(
        'Billing',
        ['Quotations'],
        `${quotation.id}.json`,
        { quotation, receipt: createdReceipt },
        true
      );

      return { quotation, receipt: createdReceipt };
    });
  }

  private getPendingLateFeeCarryoverForQuotation(
    advocateUserId: string,
    quotationId: string
  ): { lateFeeAmount: number; sourceBillId?: string } {
    const bills = this.sql
      .prepare('SELECT data_json FROM billing_bills WHERE advocate_user_id = ? AND quotation_id = ?')
      .all(advocateUserId, quotationId) as Array<{ data_json: string }>;

    const parsedBills = bills.map((r) => JSON.parse(r.data_json) as BillingBill);
    const alreadyBilledSourceIds = new Set(
      parsedBills.map((b) => b.lateFeeSourceBillId).filter(Boolean) as string[]
    );
    const settings = this.getSettings(advocateUserId);

    for (const b of parsedBills) {
      if (
        b.status === 'Overdue' &&
        b.lateFeeApplied &&
        !b.lateFeeWaived &&
        !alreadyBilledSourceIds.has(b.id)
      ) {
        return {
          lateFeeAmount: roundCurrency(settings.lateFeeAmount),
          sourceBillId: b.id,
        };
      }
    }
    return { lateFeeAmount: 0 };
  }

  /**
   * Simplified direct Bill / Fee Statement creation without quotation or monthly schedule overhead.
   */
  createSimpleBill(
    advocateUserId: string,
    payload: {
      clientId: string;
      caseId?: string;
      billDate?: string;
      professionalFee: number;
      filingCourtFee?: number;
      otherCharges?: number;
      notes?: string;
    },
    actor: BillingActor
  ): BillingBill {
    return this.db.runInTransaction(() => {
      const clientRow = this.sql
        .prepare('SELECT id, name FROM billing_clients WHERE id = ? AND advocate_user_id = ?')
        .get(payload.clientId, advocateUserId) as { id: string; name: string } | undefined;
      if (!clientRow) {
        throw new BillingDomainError(404, 'Client not found.');
      }

      if (payload.caseId) {
        const caseRow = this.sql
          .prepare('SELECT id FROM billing_cases WHERE id = ? AND advocate_user_id = ? AND client_id = ?')
          .get(payload.caseId, advocateUserId, payload.clientId);
        if (!caseRow) {
          throw new BillingDomainError(404, 'Selected case does not belong to this client.');
        }
      }

      const feeBreakdown = computeFeeBreakdown({
        professionalFee: payload.professionalFee,
        filingCourtFee: payload.filingCourtFee,
        otherCharges: payload.otherCharges,
      });

      if (feeBreakdown.total <= 0) {
        throw new BillingDomainError(400, 'Total bill amount must be greater than ₹0.');
      }

      const settings = this.getSettings(advocateUserId);
      const billDate = payload.billDate?.slice(0, 10) || todayIsoDate();
      const now = new Date().toISOString();
      const docNumber = this.nextDocumentNumber(
        advocateUserId,
        'BILL',
        settings.numberPrefixBill,
        billDate
      );

      const bill: BillingBill = {
        id: makeId('bbil'),
        documentNumber: docNumber,
        advocateUserId,
        clientId: payload.clientId,
        caseId: payload.caseId || undefined,
        quotationId: '',
        isDirectBill: true,
        feeBreakdown,
        isAutoMonthly: false,
        billDate,
        dueDate: billDate,
        instalmentAmount: feeBreakdown.total,
        lateFeeAmount: 0,
        lateFeeApplied: false,
        lateFeeWaived: false,
        quotationTotalSnapshot: feeBreakdown.total,
        paidSoFarSnapshot: 0,
        balanceBeforeBill: feeBreakdown.total,
        totalDueThisBill: feeBreakdown.total,
        amountPaidAgainstBill: 0,
        status: 'Unpaid',
        issuedAt: now,
        notes: payload.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      this.saveBillRow(bill);
      this.appendLedgerEntry({
        advocateUserId,
        clientId: bill.clientId,
        caseId: bill.caseId,
        billId: bill.id,
        entryDate: billDate,
        entryType: 'bill',
        documentNumber: bill.documentNumber,
        description: bill.notes
          ? `Bill issued (${bill.documentNumber}) — ${bill.notes}`
          : `Bill issued (${bill.documentNumber}) — Total ${feeBreakdown.total}`,
        debit: feeBreakdown.total,
        credit: 0,
        createdBy: actor.username,
      });

      this.db.appendAudit({
        action: 'Created Billing Bill',
        category: 'Draft',
        actorUserId: actor.userId,
        actorUsername: actor.username,
        deviceId: actor.deviceId,
        ipAddress: actor.ipAddress,
        resourceType: 'billing_bill',
        resourceId: bill.id,
        outcome: 'success',
        details: `Created ${bill.documentNumber} for ${clientRow.name} (total=${feeBreakdown.total}).`,
      });

      this.storage.saveJsonSnapshot(
        'Billing',
        ['Bills'],
        `${bill.id}.json`,
        bill,
        true
      );

      return bill;
    });
  }

  createBill(
    advocateUserId: string,
    payload: {
      quotationId: string;
      billDate?: string;
      dueDate?: string;
      amountDue?: number;
      saveAsDraft?: boolean;
      notes?: string;
    },
    actor: BillingActor
  ): BillingBill {
    return this.db.runInTransaction(() => {
      const qRow = this.sql
        .prepare('SELECT data_json FROM billing_quotations WHERE id = ? AND advocate_user_id = ?')
        .get(payload.quotationId, advocateUserId) as { data_json: string } | undefined;
      if (!qRow) throw new BillingDomainError(404, 'Quotation not found.');
      const quotation = JSON.parse(qRow.data_json) as BillingQuotation;

      if (quotation.status === 'Cancelled' || quotation.status === 'Refunded') {
        throw new BillingDomainError(400, `Cannot raise a bill for a ${quotation.status} quotation.`);
      }
      if (quotation.balance <= 0) {
        throw new BillingDomainError(400, 'Quotation balance is already Nil. No bill is required.');
      }

      const settings = this.getSettings(advocateUserId);
      const billDate = payload.billDate?.slice(0, 10) || todayIsoDate();
      const dueDate = payload.dueDate?.slice(0, 10) || addDaysIsoDate(billDate, settings.defaultDueDays);

      const carryover = this.getPendingLateFeeCarryoverForQuotation(advocateUserId, quotation.id);
      const maxFeeBase = Math.max(0, roundCurrency(quotation.balance - carryover.lateFeeAmount));
      const requestedBase =
        typeof payload.amountDue === 'number' && payload.amountDue > 0
          ? Math.min(roundCurrency(payload.amountDue), maxFeeBase)
          : quotation.paymentMode === 'monthly' && quotation.monthlyInstalmentAmount > 0
            ? Math.min(quotation.monthlyInstalmentAmount, maxFeeBase)
            : maxFeeBase;

      const totalDue = roundCurrency(requestedBase + carryover.lateFeeAmount);
      if (totalDue <= 0) {
        throw new BillingDomainError(400, 'Bill amount due must be greater than ₹0.');
      }

      const now = new Date().toISOString();
      const docNumber = this.nextDocumentNumber(
        advocateUserId,
        'BILL',
        settings.numberPrefixBill,
        billDate
      );

      const status: BillingBillStatus = payload.saveAsDraft ? 'Draft' : 'Unpaid';
      const bill: BillingBill = {
        id: makeId('bbil'),
        documentNumber: docNumber,
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        isAutoMonthly: false,
        billDate,
        dueDate,
        instalmentAmount: requestedBase,
        lateFeeAmount: carryover.lateFeeAmount,
        lateFeeSourceBillId: carryover.sourceBillId,
        lateFeeApplied: false,
        lateFeeWaived: false,
        quotationTotalSnapshot: quotation.feeBreakdown.total,
        paidSoFarSnapshot: quotation.totalPaid,
        balanceBeforeBill: quotation.balance,
        totalDueThisBill: totalDue,
        amountPaidAgainstBill: 0,
        status,
        issuedAt: payload.saveAsDraft ? undefined : now,
        notes: payload.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      this.saveBillRow(bill);
      this.appendLedgerEntry({
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        billId: bill.id,
        entryDate: billDate,
        entryType: 'bill',
        documentNumber: bill.documentNumber,
        description:
          bill.lateFeeAmount > 0
            ? `Demand bill issued (${bill.documentNumber}) incl. carried late fee ₹${bill.lateFeeAmount}`
            : `Demand bill issued (${bill.documentNumber}) — due ${bill.dueDate}`,
        debit: 0, // Demand against existing Quotation obligation; late fee already debited when overdue triggered
        credit: 0,
        createdBy: actor.username,
      });

      this.db.appendAudit({
        action: 'Created Demand Bill',
        category: 'Draft',
        actorUserId: actor.userId,
        actorUsername: actor.username,
        deviceId: actor.deviceId,
        ipAddress: actor.ipAddress,
        resourceType: 'billing_bill',
        resourceId: bill.id,
        outcome: 'success',
        details: `Created ${bill.documentNumber} (${status}, amount=${totalDue}, due=${dueDate}).`,
      });

      return bill;
    });
  }

  updateBillStatus(
    advocateUserId: string,
    billId: string,
    nextStatus: 'Sent' | 'Unpaid',
    actor: BillingActor
  ): BillingBill {
    return this.db.runInTransaction(() => {
      const row = this.sql
        .prepare('SELECT data_json FROM billing_bills WHERE id = ? AND advocate_user_id = ?')
        .get(billId, advocateUserId) as { data_json: string } | undefined;
      if (!row) throw new BillingDomainError(404, 'Bill not found.');
      const bill = JSON.parse(row.data_json) as BillingBill;

      if (bill.status !== 'Draft' && !(bill.status === 'Unpaid' && nextStatus === 'Sent')) {
        throw new BillingDomainError(
          409,
          'Issued bills are immutable and cannot be altered except through a Credit Note or Cancellation Note.'
        );
      }

      const now = new Date().toISOString();
      const updated: BillingBill = {
        ...bill,
        status: nextStatus,
        issuedAt: bill.issuedAt || now,
        updatedAt: now,
      };
      this.saveBillRow(updated);

      this.db.appendAudit({
        action: 'Issued / Sent Billing Bill',
        category: 'Draft',
        actorUserId: actor.userId,
        actorUsername: actor.username,
        deviceId: actor.deviceId,
        ipAddress: actor.ipAddress,
        resourceType: 'billing_bill',
        resourceId: updated.id,
        outcome: 'success',
        details: `${updated.documentNumber} transitioned ${bill.status} -> ${nextStatus}.`,
      });

      return updated;
    });
  }

  recordPayment(
    advocateUserId: string,
    payload: {
      quotationId?: string;
      billId?: string;
      amount: number;
      paymentMethod: BillingPaymentMethod | 'Bank Transfer';
      paymentDate?: string;
      referenceNumber?: string;
      notes?: string;
      idempotencyKey?: string;
      explicitAdjustment?: {
        amount: number;
        reason: string;
      };
    },
    actor: BillingActor
  ): { quotation?: BillingQuotation; bill?: BillingBill; receipt: BillingReceipt } {
    return this.db.runInTransaction(() => {
      const cleanIdempotencyKey =
        typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey.trim() : '';

      if (cleanIdempotencyKey) {
        const existingPayRows = this.sql
          .prepare('SELECT data_json FROM billing_payments WHERE advocate_user_id = ?')
          .all(advocateUserId) as Array<{ data_json: string }>;
        for (const row of existingPayRows) {
          const existingPay = JSON.parse(row.data_json) as BillingPayment;
          if (existingPay.idempotencyKey && existingPay.idempotencyKey === cleanIdempotencyKey) {
            const recRow = this.sql
              .prepare('SELECT data_json FROM billing_receipts WHERE id = ? AND advocate_user_id = ?')
              .get(existingPay.receiptId, advocateUserId) as { data_json: string } | undefined;
            if (recRow) {
              const existingReceipt = JSON.parse(recRow.data_json) as BillingReceipt;
              const existingBillRow = existingPay.billId
                ? (this.sql
                    .prepare('SELECT data_json FROM billing_bills WHERE id = ? AND advocate_user_id = ?')
                    .get(existingPay.billId, advocateUserId) as { data_json: string } | undefined)
                : undefined;
              const existingQuoRow = existingPay.quotationId
                ? (this.sql
                    .prepare('SELECT data_json FROM billing_quotations WHERE id = ? AND advocate_user_id = ?')
                    .get(existingPay.quotationId, advocateUserId) as { data_json: string } | undefined)
                : undefined;
              return {
                quotation: existingQuoRow
                  ? (JSON.parse(existingQuoRow.data_json) as BillingQuotation)
                  : undefined,
                bill: existingBillRow
                  ? (JSON.parse(existingBillRow.data_json) as BillingBill)
                  : undefined,
                receipt: existingReceipt,
              };
            }
          }
        }
      }

      const amount = roundCurrency(Number(payload.amount));
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new BillingDomainError(400, 'Payment amount must be greater than ₹0.');
      }

      const normalizedMethod = normalizePaymentMethod(payload.paymentMethod);
      const settings = this.getSettings(advocateUserId);
      const paymentDate = payload.paymentDate?.slice(0, 10) || todayIsoDate();
      const now = new Date().toISOString();

      // Determine whether this is a direct bill payment or legacy quotation-linked payment
      let directBill: BillingBill | undefined;
      if (payload.billId) {
        const bRow = this.sql
          .prepare('SELECT data_json FROM billing_bills WHERE id = ? AND advocate_user_id = ?')
          .get(payload.billId, advocateUserId) as { data_json: string } | undefined;
        if (!bRow) throw new BillingDomainError(404, 'Bill not found.');
        const candidateBill = JSON.parse(bRow.data_json) as BillingBill;
        if (!candidateBill.quotationId || candidateBill.isDirectBill) {
          directBill = candidateBill;
        }
      }

      if (directBill) {
        if (directBill.status === 'Draft' || directBill.status === 'Cancelled' || directBill.status === 'Paid') {
          throw new BillingDomainError(400, `Cannot accept payment against a ${directBill.status} bill.`);
        }

        let workingBill = directBill;
        let billRemaining = roundCurrency(
          Math.max(0, workingBill.totalDueThisBill - workingBill.amountPaidAgainstBill)
        );

        if (amount > billRemaining) {
          const adjAmt = roundCurrency(Number(payload.explicitAdjustment?.amount) || 0);
          const adjReason = String(payload.explicitAdjustment?.reason || '').trim();
          const excess = roundCurrency(amount - billRemaining);
          if (adjAmt >= excess && adjReason) {
            const newTotal = roundCurrency(workingBill.totalDueThisBill + adjAmt);
            const prevBreakdown = workingBill.feeBreakdown || {
              professionalFee: workingBill.totalDueThisBill,
              filingCourtFee: 0,
              otherCharges: 0,
              total: workingBill.totalDueThisBill,
            };
            workingBill = {
              ...workingBill,
              totalDueThisBill: newTotal,
              instalmentAmount: newTotal,
              quotationTotalSnapshot: newTotal,
              feeBreakdown: {
                ...prevBreakdown,
                otherCharges: roundCurrency(prevBreakdown.otherCharges + adjAmt),
                total: newTotal,
              },
              notes: workingBill.notes
                ? `${workingBill.notes} | Adjustment (+₹${adjAmt}): ${adjReason}`
                : `Adjustment (+₹${adjAmt}): ${adjReason}`,
              updatedAt: now,
            };
            billRemaining = roundCurrency(newTotal - workingBill.amountPaidAgainstBill);
            this.appendLedgerEntry({
              advocateUserId,
              clientId: workingBill.clientId,
              caseId: workingBill.caseId,
              billId: workingBill.id,
              entryDate: paymentDate,
              entryType: 'bill',
              documentNumber: workingBill.documentNumber,
              description: `Explicit fee adjustment (+₹${adjAmt}): ${adjReason}`,
              debit: adjAmt,
              credit: 0,
              createdBy: actor.username,
            });
          } else {
            throw new BillingDomainError(
              400,
              `Payment (₹${amount}) cannot exceed outstanding balance (₹${billRemaining}).`
            );
          }
        }

        const receiptNumber = this.nextDocumentNumber(
          advocateUserId,
          'RECEIPT',
          settings.numberPrefixReceipt,
          paymentDate
        );

        const newBillPaid = roundCurrency(workingBill.amountPaidAgainstBill + amount);
        const newRemaining = roundCurrency(Math.max(0, workingBill.totalDueThisBill - newBillPaid));
        const baseBreakdown = workingBill.feeBreakdown || {
          professionalFee: workingBill.totalDueThisBill,
          filingCourtFee: 0,
          otherCharges: 0,
          total: workingBill.totalDueThisBill,
        };

        const receipt: BillingReceipt = {
          id: makeId('brec'),
          documentNumber: receiptNumber,
          advocateUserId,
          clientId: workingBill.clientId,
          caseId: workingBill.caseId,
          billId: workingBill.id,
          referencedDocNumber: workingBill.documentNumber,
          receiptKind: newRemaining === 0 ? 'full' : 'bill_settlement',
          paymentDate,
          paymentMethod: normalizedMethod,
          referenceNumber: payload.referenceNumber?.trim() || undefined,
          feeBreakdown: allocatePaymentBreakdown(baseBreakdown, amount),
          amountReceived: amount,
          amountInWords: amountToIndianWords(amount),
          quotationTotalSnapshot: workingBill.totalDueThisBill,
          totalPaidAfterReceipt: newBillPaid,
          remainingBalanceAfterReceipt: newRemaining,
          balanceLabel: newRemaining === 0 ? 'Paid in full' : 'Balance due',
          immutable: true,
          notes: payload.notes?.trim() || undefined,
          createdAt: now,
        };

        const updatedBill: BillingBill = {
          ...workingBill,
          amountPaidAgainstBill: newBillPaid,
          status: newRemaining <= 0 ? 'Paid' : 'Partially Paid',
          updatedAt: now,
        };

        this.saveBillRow(updatedBill);
        this.saveReceiptRow(receipt);
        this.savePaymentRow({
          id: makeId('bpay'),
          advocateUserId,
          clientId: workingBill.clientId,
          caseId: workingBill.caseId,
          billId: workingBill.id,
          receiptId: receipt.id,
          idempotencyKey: cleanIdempotencyKey || undefined,
          amount,
          paymentMethod: receipt.paymentMethod,
          referenceNumber: receipt.referenceNumber,
          paymentDate,
          recordedByUserId: actor.userId,
          createdAt: now,
        });

        this.appendLedgerEntry({
          advocateUserId,
          clientId: workingBill.clientId,
          caseId: workingBill.caseId,
          billId: workingBill.id,
          receiptId: receipt.id,
          entryDate: paymentDate,
          entryType: 'receipt',
          documentNumber: receipt.documentNumber,
          description: `Payment received (${receipt.paymentMethod}) against ${workingBill.documentNumber}`,
          debit: 0,
          credit: amount,
          createdBy: actor.username,
        });

        this.db.appendAudit({
          action: 'Recorded Billing Payment & Receipt',
          category: 'Draft',
          actorUserId: actor.userId,
          actorUsername: actor.username,
          deviceId: actor.deviceId,
          ipAddress: actor.ipAddress,
          resourceType: 'billing_receipt',
          resourceId: receipt.id,
          outcome: 'success',
          details: `Issued ${receipt.documentNumber} for ₹${amount} against ${workingBill.documentNumber}; remaining=${newRemaining}.`,
        });

        this.storage.saveJsonSnapshot(
          'Billing',
          ['Receipts'],
          `${receipt.id}.json`,
          receipt,
          true
        );

        return { bill: updatedBill, receipt };
      }

      // Legacy quotation-linked payment flow (preserved for historical quotations/bills)
      let targetQuotationId = payload.quotationId || '';
      if (!targetQuotationId && payload.billId) {
        const bRow = this.sql
          .prepare('SELECT data_json FROM billing_bills WHERE id = ? AND advocate_user_id = ?')
          .get(payload.billId, advocateUserId) as { data_json: string } | undefined;
        if (!bRow) throw new BillingDomainError(404, 'Bill not found.');
        targetQuotationId = (JSON.parse(bRow.data_json) as BillingBill).quotationId;
      }

      if (!targetQuotationId) {
        throw new BillingDomainError(400, 'Please select a bill or quotation to record payment.');
      }

      const qRow = this.sql
        .prepare('SELECT data_json FROM billing_quotations WHERE id = ? AND advocate_user_id = ?')
        .get(targetQuotationId, advocateUserId) as { data_json: string } | undefined;
      if (!qRow) throw new BillingDomainError(404, 'Quotation not found.');
      const quotation = JSON.parse(qRow.data_json) as BillingQuotation;

      if (quotation.status === 'Cancelled' || quotation.status === 'Refunded') {
        throw new BillingDomainError(400, `Cannot record payment on a ${quotation.status} quotation.`);
      }

      if (amount > quotation.balance) {
        throw new BillingDomainError(
          400,
          `Payment (₹${amount}) cannot exceed remaining balance (₹${quotation.balance}).`
        );
      }

      let bill: BillingBill | undefined;
      if (payload.billId) {
        const bRow = this.sql
          .prepare('SELECT data_json FROM billing_bills WHERE id = ? AND advocate_user_id = ? AND quotation_id = ?')
          .get(payload.billId, advocateUserId, quotation.id) as { data_json: string } | undefined;
        if (!bRow) throw new BillingDomainError(404, 'Bill not found for this quotation.');
        bill = JSON.parse(bRow.data_json) as BillingBill;

        if (bill.status === 'Draft' || bill.status === 'Cancelled' || bill.status === 'Paid') {
          throw new BillingDomainError(400, `Cannot accept payment against a ${bill.status} bill.`);
        }
        const billRemaining = roundCurrency(bill.totalDueThisBill - bill.amountPaidAgainstBill);
        if (amount > billRemaining) {
          throw new BillingDomainError(
            400,
            `Payment (₹${amount}) cannot exceed bill due amount (₹${billRemaining}).`
          );
        }
      }

      const receiptNumber = this.nextDocumentNumber(
        advocateUserId,
        'RECEIPT',
        settings.numberPrefixReceipt,
        paymentDate
      );

      const newTotalPaid = roundCurrency(quotation.totalPaid + amount);
      const newBalance = roundCurrency(Math.max(0, quotation.balance - amount));
      const newQuoStatus = newBalance === 0 ? 'Fully Paid' : 'Partially Paid';

      const receipt: BillingReceipt = {
        id: makeId('brec'),
        documentNumber: receiptNumber,
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        billId: bill?.id,
        referencedDocNumber: bill ? bill.documentNumber : quotation.documentNumber,
        receiptKind: bill ? 'bill_settlement' : 'instalment',
        paymentDate,
        paymentMethod: normalizedMethod,
        referenceNumber: payload.referenceNumber?.trim() || undefined,
        feeBreakdown: allocatePaymentBreakdown(quotation.feeBreakdown, amount),
        amountReceived: amount,
        amountInWords: amountToIndianWords(amount),
        quotationTotalSnapshot: quotation.feeBreakdown.total,
        totalPaidAfterReceipt: newTotalPaid,
        remainingBalanceAfterReceipt: newBalance,
        balanceLabel: newBalance === 0 ? 'Nil balance' : 'Balance due',
        immutable: true,
        notes: payload.notes?.trim() || undefined,
        createdAt: now,
      };

      const updatedQuotation: BillingQuotation = {
        ...quotation,
        totalPaid: newTotalPaid,
        balance: newBalance,
        status: newQuoStatus,
        updatedAt: now,
      };

      this.saveQuotationRow(updatedQuotation);
      this.saveReceiptRow(receipt);
      this.savePaymentRow({
        id: makeId('bpay'),
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        billId: bill?.id,
        receiptId: receipt.id,
        idempotencyKey: cleanIdempotencyKey || undefined,
        amount,
        paymentMethod: receipt.paymentMethod,
        referenceNumber: receipt.referenceNumber,
        paymentDate,
        recordedByUserId: actor.userId,
        createdAt: now,
      });

      let updatedBill: BillingBill | undefined;
      if (bill) {
        const newBillPaid = roundCurrency(bill.amountPaidAgainstBill + amount);
        const billStillRemaining = roundCurrency(bill.totalDueThisBill - newBillPaid);
        updatedBill = {
          ...bill,
          amountPaidAgainstBill: newBillPaid,
          status: billStillRemaining <= 0 ? 'Paid' : 'Partially Paid',
          updatedAt: now,
        };
        this.saveBillRow(updatedBill);
      }

      this.appendLedgerEntry({
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        billId: bill?.id,
        receiptId: receipt.id,
        entryDate: paymentDate,
        entryType: 'receipt',
        documentNumber: receipt.documentNumber,
        description: bill
          ? `Payment received (${receipt.paymentMethod}) settling ${bill.documentNumber}`
          : `Instalment received (${receipt.paymentMethod}) against ${quotation.documentNumber}`,
        debit: 0,
        credit: amount,
        createdBy: actor.username,
      });

      this.db.appendAudit({
        action: 'Recorded Billing Payment & Receipt',
        category: 'Draft',
        actorUserId: actor.userId,
        actorUsername: actor.username,
        deviceId: actor.deviceId,
        ipAddress: actor.ipAddress,
        resourceType: 'billing_receipt',
        resourceId: receipt.id,
        outcome: 'success',
        details: `Issued ${receipt.documentNumber} for ₹${amount} against ${receipt.referencedDocNumber}; balance=${newBalance}.`,
      });

      return { quotation: updatedQuotation, bill: updatedBill, receipt };
    });
  }

  /**
   * Scheduled monthly job & overdue/late-fee processor.
   * Accepts optional asOfDate (YYYY-MM-DD) for deterministic automated testing.
   */
  runMonthlyBillingCycle(options?: {
    advocateUserId?: string;
    asOfDate?: string;
    actor?: BillingActor;
  }): {
    asOfDate: string;
    overdueMarked: number;
    lateFeesApplied: number;
    billsGenerated: BillingBill[];
  } {
    const asOfDate = options?.asOfDate?.slice(0, 10) || todayIsoDate();
    const billingMonth = asOfDate.slice(0, 7);
    const actorUsername = options?.actor?.username || 'Monthly Scheduler';

    return this.db.runInTransaction(() => {
      const advocateIds = new Set<string>();
      if (options?.advocateUserId) {
        advocateIds.add(options.advocateUserId);
      } else {
        const qAdvs = this.sql
          .prepare('SELECT DISTINCT advocate_user_id FROM billing_quotations')
          .all() as Array<{ advocate_user_id: string }>;
        for (const r of qAdvs) advocateIds.add(r.advocate_user_id);
      }

      let overdueMarked = 0;
      let lateFeesApplied = 0;
      const billsGenerated: BillingBill[] = [];
      const now = new Date().toISOString();

      for (const advId of advocateIds) {
        const settings = this.getSettings(advId);

        // Pass 1: Check overdue unpaid bills and apply single ₹500 late fee per overdue bill
        const openBillRows = this.sql
          .prepare(
            `SELECT data_json FROM billing_bills
             WHERE advocate_user_id = ? AND status IN ('Sent', 'Unpaid', 'Partially Paid', 'Overdue')`
          )
          .all(advId) as Array<{ data_json: string }>;

        for (const row of openBillRows) {
          const bill = JSON.parse(row.data_json) as BillingBill;
          const unpaid = roundCurrency(bill.totalDueThisBill - bill.amountPaidAgainstBill);
          if (unpaid <= 0) continue;

          if (bill.dueDate < asOfDate) {
            let changed = false;
            const nextBill: BillingBill = { ...bill };

            if (nextBill.status !== 'Overdue') {
              nextBill.status = 'Overdue';
              overdueMarked += 1;
              changed = true;
            }

            if (!nextBill.lateFeeApplied && !nextBill.lateFeeWaived && settings.lateFeeAmount > 0) {
              nextBill.lateFeeApplied = true;
              changed = true;
              lateFeesApplied += 1;

              const qRow = this.sql
                .prepare('SELECT data_json FROM billing_quotations WHERE id = ? AND advocate_user_id = ?')
                .get(nextBill.quotationId, advId) as { data_json: string } | undefined;

              if (qRow) {
                const q = JSON.parse(qRow.data_json) as BillingQuotation;
                if (q.status !== 'Cancelled' && q.status !== 'Refunded') {
                  const lateFee = roundCurrency(settings.lateFeeAmount);
                  const updatedQ: BillingQuotation = {
                    ...q,
                    lateFeesTotal: roundCurrency(q.lateFeesTotal + lateFee),
                    balance: roundCurrency(q.balance + lateFee),
                    status: q.totalPaid > 0 ? 'Partially Paid' : 'Issued',
                    updatedAt: now,
                  };
                  this.saveQuotationRow(updatedQ);

                  this.appendLedgerEntry({
                    advocateUserId: advId,
                    clientId: q.clientId,
                    caseId: q.caseId,
                    quotationId: q.id,
                    billId: nextBill.id,
                    entryDate: asOfDate,
                    entryType: 'late_fee',
                    documentNumber: nextBill.documentNumber,
                    description: `Late fee ₹${lateFee} charged for overdue bill ${nextBill.documentNumber} (due ${nextBill.dueDate})`,
                    debit: lateFee,
                    credit: 0,
                    createdBy: actorUsername,
                  });

                  this.db.appendAudit({
                    action: 'Applied Overdue Late Fee',
                    category: 'Security',
                    actorUserId: options?.actor?.userId,
                    actorUsername,
                    resourceType: 'billing_bill',
                    resourceId: nextBill.id,
                    outcome: 'success',
                    details: `Late fee ₹${lateFee} applied once to overdue ${nextBill.documentNumber}.`,
                  });
                }
              }
            }

            if (changed) {
              nextBill.updatedAt = now;
              this.saveBillRow(nextBill);
            }
          }
        }

        // Pass 2: Auto-generate 1st-of-month bills for active monthly quotations with balance > 0
        const monthlyQuoRows = this.sql
          .prepare(
            `SELECT data_json FROM billing_quotations
             WHERE advocate_user_id = ?
               AND payment_mode = 'monthly'
               AND status NOT IN ('Cancelled', 'Refunded', 'Draft', 'Fully Paid')
               AND balance > 0`
          )
          .all(advId) as Array<{ data_json: string }>;

        for (const row of monthlyQuoRows) {
          const quotation = JSON.parse(row.data_json) as BillingQuotation;
          if (quotation.balance <= 0) continue;

          // Only auto-bill for months on or after the quotation's 1st-of-month billing cycle
          if (quotation.issueDate.slice(0, 10) > `${billingMonth}-01`) {
            continue;
          }

          const existingMonthBill = this.sql
            .prepare(
              `SELECT id FROM billing_bills
               WHERE advocate_user_id = ? AND quotation_id = ? AND billing_month = ? AND status != 'Cancelled'`
            )
            .get(advId, quotation.id, billingMonth);

          if (existingMonthBill) continue;

          const carryover = this.getPendingLateFeeCarryoverForQuotation(advId, quotation.id);
          const principalRemaining = Math.max(0, roundCurrency(quotation.balance - carryover.lateFeeAmount));
          const instalmentDue = Math.min(
            roundCurrency(quotation.monthlyInstalmentAmount || principalRemaining),
            principalRemaining
          );
          const totalDue = roundCurrency(instalmentDue + carryover.lateFeeAmount);
          if (totalDue <= 0) continue;

          const billDate = `${billingMonth}-01`;
          const dueDate = buildMonthlyDueDate(billingMonth, settings.monthlyPaymentDeadlineDay);
          const docNumber = this.nextDocumentNumber(advId, 'BILL', settings.numberPrefixBill, billDate);

          const bill: BillingBill = {
            id: makeId('bbil'),
            documentNumber: docNumber,
            advocateUserId: advId,
            clientId: quotation.clientId,
            caseId: quotation.caseId,
            quotationId: quotation.id,
            billingMonth,
            isAutoMonthly: true,
            billDate,
            dueDate,
            instalmentAmount: instalmentDue,
            lateFeeAmount: carryover.lateFeeAmount,
            lateFeeSourceBillId: carryover.sourceBillId,
            lateFeeApplied: false,
            lateFeeWaived: false,
            quotationTotalSnapshot: quotation.feeBreakdown.total,
            paidSoFarSnapshot: quotation.totalPaid,
            balanceBeforeBill: quotation.balance,
            totalDueThisBill: totalDue,
            amountPaidAgainstBill: 0,
            status: 'Unpaid',
            issuedAt: now,
            notes: `Auto-generated monthly instalment for ${billingMonth}`,
            createdAt: now,
            updatedAt: now,
          };

          this.saveBillRow(bill);
          this.appendLedgerEntry({
            advocateUserId: advId,
            clientId: quotation.clientId,
            caseId: quotation.caseId,
            quotationId: quotation.id,
            billId: bill.id,
            entryDate: billDate,
            entryType: 'bill',
            documentNumber: bill.documentNumber,
            description:
              bill.lateFeeAmount > 0
                ? `Monthly instalment bill (${billingMonth}) + late fee ₹${bill.lateFeeAmount} — due ${dueDate}`
                : `Monthly instalment bill (${billingMonth}) — due ${dueDate}`,
            debit: 0,
            credit: 0,
            createdBy: actorUsername,
          });

          this.db.appendAudit({
            action: 'Auto-Generated Monthly Bill',
            category: 'Draft',
            actorUserId: options?.actor?.userId,
            actorUsername,
            resourceType: 'billing_bill',
            resourceId: bill.id,
            outcome: 'success',
            details: `Auto-generated ${bill.documentNumber} for ${quotation.documentNumber} (${billingMonth}, due=${dueDate}, totalDue=${totalDue}).`,
          });

          billsGenerated.push(bill);
        }
      }

      return { asOfDate, overdueMarked, lateFeesApplied, billsGenerated };
    });
  }

  waiveLateFee(
    advocateUserId: string,
    billId: string,
    waiverNote: string,
    actor: BillingActor
  ): { bill: BillingBill; quotation: BillingQuotation } {
    const note = String(waiverNote || '').trim();
    if (!note) {
      throw new BillingDomainError(400, 'A note explaining the late fee waiver is required.');
    }

    return this.db.runInTransaction(() => {
      const bRow = this.sql
        .prepare('SELECT data_json FROM billing_bills WHERE id = ? AND advocate_user_id = ?')
        .get(billId, advocateUserId) as { data_json: string } | undefined;
      if (!bRow) throw new BillingDomainError(404, 'Bill not found.');
      const bill = JSON.parse(bRow.data_json) as BillingBill;

      // Support waiving either on the overdue source bill OR on a subsequent bill carrying that late fee
      let targetOverdueBill = bill;
      let carryoverBill: BillingBill | undefined;

      if (bill.lateFeeSourceBillId && bill.lateFeeAmount > 0 && !bill.lateFeeWaived) {
        const srcRow = this.sql
          .prepare('SELECT data_json FROM billing_bills WHERE id = ? AND advocate_user_id = ?')
          .get(bill.lateFeeSourceBillId, advocateUserId) as { data_json: string } | undefined;
        if (srcRow) {
          targetOverdueBill = JSON.parse(srcRow.data_json) as BillingBill;
          carryoverBill = bill;
        }
      }

      if (!targetOverdueBill.lateFeeApplied || targetOverdueBill.lateFeeWaived) {
        throw new BillingDomainError(400, 'No active unwaived late fee exists on this bill.');
      }

      const settings = this.getSettings(advocateUserId);
      const waiverAmount = roundCurrency(
        carryoverBill?.lateFeeAmount || settings.lateFeeAmount
      );

      const qRow = this.sql
        .prepare('SELECT data_json FROM billing_quotations WHERE id = ? AND advocate_user_id = ?')
        .get(targetOverdueBill.quotationId, advocateUserId) as { data_json: string } | undefined;
      if (!qRow) throw new BillingDomainError(404, 'Quotation not found.');
      const q = JSON.parse(qRow.data_json) as BillingQuotation;

      const now = new Date().toISOString();
      const updatedOverdue: BillingBill = {
        ...targetOverdueBill,
        lateFeeWaived: true,
        lateFeeWaiverNote: note,
        updatedAt: now,
      };
      this.saveBillRow(updatedOverdue);

      // Update any child bill that itemized this late fee (and wasn't already paid)
      const childRow =
        carryoverBill ||
        (() => {
          const allB = this.sql
            .prepare('SELECT data_json FROM billing_bills WHERE advocate_user_id = ? AND quotation_id = ?')
            .all(advocateUserId, q.id) as Array<{ data_json: string }>;
          return allB
            .map((r) => JSON.parse(r.data_json) as BillingBill)
            .find((b) => b.lateFeeSourceBillId === updatedOverdue.id);
        })();

      let returnedBill = updatedOverdue;
      if (childRow && childRow.status !== 'Paid' && !childRow.lateFeeWaived) {
        const reducedTotal = Math.max(0, roundCurrency(childRow.totalDueThisBill - childRow.lateFeeAmount));
        const updatedChild: BillingBill = {
          ...childRow,
          lateFeeAmount: 0,
          lateFeeWaived: true,
          lateFeeWaiverNote: note,
          totalDueThisBill: reducedTotal,
          status:
            childRow.amountPaidAgainstBill >= reducedTotal && reducedTotal > 0
              ? 'Paid'
              : childRow.status,
          updatedAt: now,
        };
        this.saveBillRow(updatedChild);
        if (bill.id === updatedChild.id) {
          returnedBill = updatedChild;
        }
      }

      const newBalance = Math.max(0, roundCurrency(q.balance - waiverAmount));
      const updatedQ: BillingQuotation = {
        ...q,
        lateFeesTotal: Math.max(0, roundCurrency(q.lateFeesTotal - waiverAmount)),
        balance: newBalance,
        status: newBalance === 0 ? 'Fully Paid' : q.status,
        updatedAt: now,
      };
      this.saveQuotationRow(updatedQ);

      this.appendLedgerEntry({
        advocateUserId,
        clientId: q.clientId,
        caseId: q.caseId,
        quotationId: q.id,
        billId: returnedBill.id,
        entryDate: todayIsoDate(),
        entryType: 'late_fee_waiver',
        documentNumber: returnedBill.documentNumber,
        description: `Late fee ₹${waiverAmount} waived: ${note}`,
        debit: 0,
        credit: waiverAmount,
        createdBy: actor.username,
      });

      this.db.appendAudit({
        action: 'Waived Late Fee',
        category: 'Security',
        actorUserId: actor.userId,
        actorUsername: actor.username,
        deviceId: actor.deviceId,
        ipAddress: actor.ipAddress,
        resourceType: 'billing_bill',
        resourceId: returnedBill.id,
        outcome: 'success',
        details: `Waived late fee ₹${waiverAmount} on ${returnedBill.documentNumber} — Note: ${note}`,
      });

      return { bill: returnedBill, quotation: updatedQ };
    });
  }

  issueCreditNote(
    advocateUserId: string,
    payload: {
      targetDocType: 'BILL' | 'RECEIPT' | 'QUOTATION';
      targetId: string;
      amountAdjusted: number;
      reason: string;
      markTargetCancelled?: boolean;
    },
    actor: BillingActor
  ): { creditNote: BillingCreditNote; quotation: BillingQuotation } {
    const reason = String(payload.reason || '').trim();
    if (!reason) throw new BillingDomainError(400, 'Reason / cancellation note is required.');

    return this.db.runInTransaction(() => {
      const amount = roundCurrency(Math.max(0, Number(payload.amountAdjusted) || 0));
      let quotationId = '';
      let targetDocNumber = '';
      let billId: string | undefined;
      let receiptId: string | undefined;
      const now = new Date().toISOString();

      if (payload.targetDocType === 'BILL') {
        const bRow = this.sql
          .prepare('SELECT data_json FROM billing_bills WHERE id = ? AND advocate_user_id = ?')
          .get(payload.targetId, advocateUserId) as { data_json: string } | undefined;
        if (!bRow) throw new BillingDomainError(404, 'Bill not found.');
        const b = JSON.parse(bRow.data_json) as BillingBill;
        quotationId = b.quotationId;
        targetDocNumber = b.documentNumber;
        billId = b.id;

        if (payload.markTargetCancelled) {
          this.saveBillRow({
            ...b,
            status: 'Cancelled',
            cancellationNote: reason,
            updatedAt: now,
          });
        }
      } else if (payload.targetDocType === 'RECEIPT') {
        const rRow = this.sql
          .prepare('SELECT data_json FROM billing_receipts WHERE id = ? AND advocate_user_id = ?')
          .get(payload.targetId, advocateUserId) as { data_json: string } | undefined;
        if (!rRow) throw new BillingDomainError(404, 'Receipt not found.');
        const r = JSON.parse(rRow.data_json) as BillingReceipt;
        if (!r.quotationId) throw new BillingDomainError(400, 'Receipt missing quotation link.');
        quotationId = r.quotationId;
        targetDocNumber = r.documentNumber;
        receiptId = r.id;

        if (payload.markTargetCancelled) {
          const updatedR: BillingReceipt = {
            ...r,
            cancelled: true,
            cancellationNote: reason,
          };
          this.sql
            .prepare('UPDATE billing_receipts SET data_json = ? WHERE id = ?')
            .run(JSON.stringify(updatedR), r.id);
        }
      } else {
        const qRow = this.sql
          .prepare('SELECT data_json FROM billing_quotations WHERE id = ? AND advocate_user_id = ?')
          .get(payload.targetId, advocateUserId) as { data_json: string } | undefined;
        if (!qRow) throw new BillingDomainError(404, 'Quotation not found.');
        const q = JSON.parse(qRow.data_json) as BillingQuotation;
        quotationId = q.id;
        targetDocNumber = q.documentNumber;
      }

      const qRow = this.sql
        .prepare('SELECT data_json FROM billing_quotations WHERE id = ? AND advocate_user_id = ?')
        .get(quotationId, advocateUserId) as { data_json: string } | undefined;
      if (!qRow) throw new BillingDomainError(404, 'Associated quotation not found.');
      const quotation = JSON.parse(qRow.data_json) as BillingQuotation;

      const dateIso = todayIsoDate();
      const cnNumber = this.nextDocumentNumber(advocateUserId, 'CREDIT_NOTE', 'CN', dateIso);

      const effectiveCredit = Math.min(amount, quotation.balance);
      const newBalance = roundCurrency(Math.max(0, quotation.balance - effectiveCredit));

      const updatedQuotation: BillingQuotation = {
        ...quotation,
        balance: payload.targetDocType === 'QUOTATION' && payload.markTargetCancelled ? 0 : newBalance,
        status:
          payload.targetDocType === 'QUOTATION' && payload.markTargetCancelled
            ? 'Cancelled'
            : newBalance === 0
              ? 'Fully Paid'
              : quotation.status,
        cancellationNote:
          payload.targetDocType === 'QUOTATION' && payload.markTargetCancelled
            ? reason
            : quotation.cancellationNote,
        updatedAt: now,
      };
      this.saveQuotationRow(updatedQuotation);

      const creditNote: BillingCreditNote = {
        id: makeId('bcn'),
        creditNoteNumber: cnNumber,
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        billId,
        receiptId,
        targetDocType: payload.targetDocType,
        targetDocNumber,
        amountAdjusted: effectiveCredit,
        reason,
        createdBy: actor.username,
        createdAt: now,
      };

      this.sql
        .prepare(
          `INSERT INTO billing_credit_notes (id, credit_note_number, advocate_user_id, client_id, data_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          creditNote.id,
          creditNote.creditNoteNumber,
          advocateUserId,
          quotation.clientId,
          JSON.stringify(creditNote),
          creditNote.createdAt
        );

      this.appendLedgerEntry({
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        billId,
        receiptId,
        creditNoteId: creditNote.id,
        entryDate: dateIso,
        entryType: 'credit_note',
        documentNumber: creditNote.creditNoteNumber,
        description: `Credit/Cancellation Note (${targetDocNumber}): ${reason}`,
        debit: 0,
        credit: effectiveCredit,
        createdBy: actor.username,
      });

      this.db.appendAudit({
        action: 'Issued Billing Credit Note',
        category: 'Security',
        actorUserId: actor.userId,
        actorUsername: actor.username,
        deviceId: actor.deviceId,
        ipAddress: actor.ipAddress,
        resourceType: 'billing_credit_note',
        resourceId: creditNote.id,
        outcome: 'success',
        details: `Issued ${creditNote.creditNoteNumber} on ${targetDocNumber} (adj=₹${effectiveCredit}) — ${reason}`,
      });

      return { creditNote, quotation: updatedQuotation };
    });
  }

  processRefund(
    advocateUserId: string,
    payload: {
      quotationId: string;
      matterFiled: boolean;
      profFeeRefundChoice: 'full' | 'half';
      refundMethod: BillingPaymentMethod;
      refundDate?: string;
      reason: string;
    },
    actor: BillingActor
  ): { refund: BillingRefund; quotation: BillingQuotation } {
    return this.db.runInTransaction(() => {
      const qRow = this.sql
        .prepare('SELECT data_json FROM billing_quotations WHERE id = ? AND advocate_user_id = ?')
        .get(payload.quotationId, advocateUserId) as { data_json: string } | undefined;
      if (!qRow) throw new BillingDomainError(404, 'Quotation not found.');
      const quotation = JSON.parse(qRow.data_json) as BillingQuotation;

      let caseMatterFiled = false;
      if (quotation.caseId) {
        const cRow = this.sql
          .prepare('SELECT matter_filed FROM billing_cases WHERE id = ? AND advocate_user_id = ?')
          .get(quotation.caseId, advocateUserId) as { matter_filed: number } | undefined;
        caseMatterFiled = Boolean(cRow?.matter_filed);
      }

      if (payload.matterFiled || caseMatterFiled) {
        throw new BillingDomainError(
          400,
          'Refund blocked: The matter has already been filed in court. Under Terms Clause 2 & 3, fees are non-refundable once filed.'
        );
      }

      if (quotation.status === 'Refunded' || quotation.refundedTotal > 0) {
        throw new BillingDomainError(400, 'A refund has already been processed for this quotation.');
      }

      if (quotation.totalPaid <= 0) {
        throw new BillingDomainError(400, 'No payments have been received on this quotation to refund.');
      }

      const calc = computePreFilingRefundBreakdown(quotation, payload.profFeeRefundChoice);
      if (calc.totalRefundAmount <= 0) {
        throw new BillingDomainError(400, 'Calculated refund amount is ₹0.');
      }

      const receiptRows = this.sql
        .prepare('SELECT data_json FROM billing_receipts WHERE advocate_user_id = ? AND quotation_id = ?')
        .all(advocateUserId, quotation.id) as Array<{ data_json: string }>;
      const receipts = receiptRows
        .map((r) => JSON.parse(r.data_json) as BillingReceipt)
        .filter((r) => !r.cancelled);

      const refundDate = payload.refundDate?.slice(0, 10) || todayIsoDate();
      const voucherNumber = this.nextDocumentNumber(
        advocateUserId,
        'REFUND_VOUCHER',
        'RV',
        refundDate
      );
      const now = new Date().toISOString();

      const refund: BillingRefund = {
        id: makeId('bref'),
        voucherNumber,
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        matterFiledAtRefund: false,
        profFeeRefundChoice: payload.profFeeRefundChoice,
        professionalFeePaid: calc.professionalFeePaid,
        professionalFeeRefunded: calc.professionalFeeRefunded,
        filingFeePaid: calc.filingFeePaid,
        filingFeeRefunded: calc.filingFeeRefunded,
        totalRefundAmount: calc.totalRefundAmount,
        amountInWords: amountToIndianWords(calc.totalRefundAmount),
        referencedReceiptIds: receipts.map((r) => r.id),
        referencedReceiptNumbers: receipts.map((r) => r.documentNumber),
        refundMethod: payload.refundMethod || 'Bank',
        refundDate,
        reason: payload.reason?.trim() || 'Client withdrawal prior to court filing',
        processedBy: actor.username,
        createdAt: now,
      };

      this.sql
        .prepare(
          `INSERT INTO billing_refunds (id, voucher_number, advocate_user_id, client_id, quotation_id, data_json, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          refund.id,
          refund.voucherNumber,
          advocateUserId,
          quotation.clientId,
          quotation.id,
          JSON.stringify(refund),
          refund.createdAt
        );

      const updatedQuotation: BillingQuotation = {
        ...quotation,
        refundedTotal: calc.totalRefundAmount,
        balance: 0,
        status: 'Refunded',
        updatedAt: now,
      };
      this.saveQuotationRow(updatedQuotation);

      // Cancel any unpaid bills on refunded quotation
      const openBills = this.sql
        .prepare(
          `SELECT data_json FROM billing_bills
           WHERE advocate_user_id = ? AND quotation_id = ? AND status IN ('Draft', 'Sent', 'Unpaid', 'Partially Paid', 'Overdue')`
        )
        .all(advocateUserId, quotation.id) as Array<{ data_json: string }>;
      for (const br of openBills) {
        const b = JSON.parse(br.data_json) as BillingBill;
        this.saveBillRow({
          ...b,
          status: 'Cancelled',
          cancellationNote: `Cancelled upon pre-filing Refund Voucher ${refund.voucherNumber}`,
          updatedAt: now,
        });
      }

      // Settle remaining balance to 0 cleanly in ledger while logging refund payout
      const currentLedgerBalance = this.getClientLatestBalance(advocateUserId, quotation.clientId);
      const settlementCredit = Math.max(0, currentLedgerBalance);
      if (settlementCredit > 0) {
        this.appendLedgerEntry({
          advocateUserId,
          clientId: quotation.clientId,
          caseId: quotation.caseId,
          quotationId: quotation.id,
          refundId: refund.id,
          entryDate: refundDate,
          entryType: 'credit_note',
          documentNumber: refund.voucherNumber,
          description: `Balance closed on pre-filing withdrawal (${quotation.documentNumber})`,
          debit: 0,
          credit: settlementCredit,
          createdBy: actor.username,
        });
      }

      this.appendLedgerEntry({
        advocateUserId,
        clientId: quotation.clientId,
        caseId: quotation.caseId,
        quotationId: quotation.id,
        refundId: refund.id,
        entryDate: refundDate,
        entryType: 'refund',
        documentNumber: refund.voucherNumber,
        description: `Pre-filing Refund Voucher (${payload.profFeeRefundChoice} prof. fee ₹${calc.professionalFeeRefunded} + 100% filing ₹${calc.filingFeeRefunded})`,
        debit: calc.totalRefundAmount,
        credit: calc.totalRefundAmount, // Paid out immediately so running balance remains settled
        createdBy: actor.username,
      });

      this.db.appendAudit({
        action: 'Processed Pre-Filing Refund',
        category: 'Security',
        actorUserId: actor.userId,
        actorUsername: actor.username,
        deviceId: actor.deviceId,
        ipAddress: actor.ipAddress,
        resourceType: 'billing_refund',
        resourceId: refund.id,
        outcome: 'success',
        details: `Issued ${refund.voucherNumber} for ₹${refund.totalRefundAmount} referencing ${refund.referencedReceiptNumbers.join(', ')}.`,
      });

      return { refund, quotation: updatedQuotation };
    });
  }

  getBootstrap(advocateUserId: string, asOfDate?: string): BillingBootstrapResponse {
    const clients = (
      this.sql
        .prepare('SELECT data_json FROM billing_clients WHERE advocate_user_id = ? ORDER BY updated_at DESC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingClient);

    const cases = (
      this.sql
        .prepare('SELECT data_json FROM billing_cases WHERE advocate_user_id = ? ORDER BY updated_at DESC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingCase);

    const quotations = (
      this.sql
        .prepare('SELECT data_json FROM billing_quotations WHERE advocate_user_id = ? ORDER BY created_at DESC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingQuotation);

    const bills = (
      this.sql
        .prepare('SELECT data_json FROM billing_bills WHERE advocate_user_id = ? ORDER BY created_at DESC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingBill);

    const receipts = (
      this.sql
        .prepare('SELECT data_json FROM billing_receipts WHERE advocate_user_id = ? ORDER BY created_at DESC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingReceipt);

    const payments = (
      this.sql
        .prepare('SELECT data_json FROM billing_payments WHERE advocate_user_id = ? ORDER BY created_at DESC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingPayment);

    const ledger = (
      this.sql
        .prepare('SELECT data_json FROM billing_ledger_entries WHERE advocate_user_id = ? ORDER BY created_at ASC, rowid ASC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingLedgerEntry);

    const refunds = (
      this.sql
        .prepare('SELECT data_json FROM billing_refunds WHERE advocate_user_id = ? ORDER BY created_at DESC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingRefund);

    const creditNotes = (
      this.sql
        .prepare('SELECT data_json FROM billing_credit_notes WHERE advocate_user_id = ? ORDER BY created_at DESC')
        .all(advocateUserId) as Array<{ data_json: string }>
    ).map((r) => JSON.parse(r.data_json) as BillingCreditNote);

    const settings = this.getSettings(advocateUserId);
    const dashboard = this.buildDashboardSummary(
      clients,
      quotations,
      bills,
      receipts,
      refunds,
      asOfDate || todayIsoDate()
    );

    return {
      clients,
      cases,
      quotations,
      bills,
      receipts,
      payments,
      ledger,
      refunds,
      creditNotes,
      settings,
      dashboard,
    };
  }

  private buildDashboardSummary(
    clients: BillingClient[],
    quotations: BillingQuotation[],
    bills: BillingBill[],
    receipts: BillingReceipt[],
    refunds: BillingRefund[],
    asOfDate: string
  ): BillingDashboardSummary {
    const clientMap = new Map(clients.map((c) => [c.id, c]));

    const activeQuotations = quotations.filter((q) => q.status !== 'Cancelled');
    const directActiveBills = bills.filter(
      (b) => (!b.quotationId || b.isDirectBill) && b.status !== 'Cancelled' && b.status !== 'Draft'
    );

    const totalQuoted = roundCurrency(
      activeQuotations.reduce((sum, q) => sum + q.feeBreakdown.total + q.lateFeesTotal, 0)
    );
    const directBilled = roundCurrency(
      directActiveBills.reduce((sum, b) => sum + b.totalDueThisBill, 0)
    );
    const legacyBilled = roundCurrency(
      activeQuotations.reduce(
        (sum, q) =>
          sum +
          (q.status === 'Refunded'
            ? Math.max(0, q.totalPaid - q.refundedTotal)
            : roundCurrency(q.totalPaid + q.balance)),
        0
      )
    );
    const totalBilled = roundCurrency(directBilled + legacyBilled);

    const totalRefunded = roundCurrency(refunds.reduce((sum, r) => sum + r.totalRefundAmount, 0));
    const totalReceived = roundCurrency(
      Math.max(
        0,
        receipts.filter((r) => !r.cancelled).reduce((sum, r) => sum + r.amountReceived, 0) -
          totalRefunded
      )
    );

    const directOutstanding = roundCurrency(
      directActiveBills.reduce(
        (sum, b) => sum + Math.max(0, roundCurrency(b.totalDueThisBill - b.amountPaidAgainstBill)),
        0
      )
    );
    const legacyOutstanding = roundCurrency(
      activeQuotations.reduce((sum, q) => sum + Math.max(0, q.balance), 0)
    );
    const outstanding = roundCurrency(directOutstanding + legacyOutstanding);

    const overdueByClient = new Map<
      string,
      {
        clientId: string;
        clientName: string;
        phone: string;
        overdueAmount: number;
        oldestDueDate: string;
        billNumbers: string[];
      }
    >();

    const upcomingDues: BillingDashboardSummary['upcomingDues'] = [];
    const pendingPayments: BillingDashboardSummary['pendingPayments'] = [];
    const openBillSumByQuotation = new Map<string, number>();
    let overdueCount = 0;

    for (const b of bills) {
      if (b.status === 'Cancelled' || b.status === 'Draft' || b.status === 'Paid') continue;
      const due = roundCurrency(Math.max(0, b.totalDueThisBill - b.amountPaidAgainstBill));
      if (due <= 0) continue;

      if (b.quotationId) {
        openBillSumByQuotation.set(
          b.quotationId,
          roundCurrency((openBillSumByQuotation.get(b.quotationId) || 0) + due)
        );
      }

      const c = clientMap.get(b.clientId);
      pendingPayments.push({
        billId: b.id,
        quotationId: b.quotationId || undefined,
        documentNumber: b.documentNumber,
        clientId: b.clientId,
        clientName: c?.name || 'Client',
        phone: c?.phone || '',
        date: b.billDate,
        totalAmount: b.totalDueThisBill,
        amountPaid: b.amountPaidAgainstBill,
        balanceDue: due,
        status: b.status,
      });

      if (b.status === 'Overdue' || b.dueDate < asOfDate) {
        overdueCount += 1;
        const prev = overdueByClient.get(b.clientId);
        if (prev) {
          prev.overdueAmount = roundCurrency(prev.overdueAmount + due);
          if (b.dueDate < prev.oldestDueDate) prev.oldestDueDate = b.dueDate;
          prev.billNumbers.push(b.documentNumber);
        } else {
          overdueByClient.set(b.clientId, {
            clientId: b.clientId,
            clientName: c?.name || 'Client',
            phone: c?.phone || '',
            overdueAmount: due,
            oldestDueDate: b.dueDate,
            billNumbers: [b.documentNumber],
          });
        }
      } else {
        upcomingDues.push({
          billId: b.id,
          billNumber: b.documentNumber,
          clientId: b.clientId,
          clientName: c?.name || 'Client',
          dueDate: b.dueDate,
          amountDue: due,
          status: b.status,
        });
      }
    }

    // Include any historical quotations that still have a pending balance not covered by an open bill
    for (const q of activeQuotations) {
      if (q.balance <= 0) continue;
      const covered = openBillSumByQuotation.get(q.id) || 0;
      const uncovered = roundCurrency(Math.max(0, q.balance - covered));
      if (uncovered <= 0) continue;
      const c = clientMap.get(q.clientId);
      pendingPayments.push({
        quotationId: q.id,
        documentNumber: q.documentNumber,
        clientId: q.clientId,
        clientName: c?.name || 'Client',
        phone: c?.phone || '',
        date: q.issueDate,
        totalAmount: roundCurrency(q.feeBreakdown.total + q.lateFeesTotal),
        amountPaid: q.totalPaid,
        balanceDue: uncovered,
        status: q.status,
      });
    }

    upcomingDues.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    pendingPayments.sort((a, b) => b.date.localeCompare(a.date));

    return {
      totalBilled,
      totalQuoted,
      totalReceived,
      totalRefunded,
      outstanding,
      overdueCount,
      overdueClients: Array.from(overdueByClient.values()).sort((a, b) => b.overdueAmount - a.overdueAmount),
      upcomingDues,
      pendingPayments,
    };
  }
}
