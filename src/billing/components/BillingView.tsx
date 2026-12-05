import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  FileText,
  IndianRupee,
  Layers,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import type { CaseMatter, ChamberUser, SecuritySettings } from '../../types/legal';
import type {
  BillingBill,
  BillingBootstrapResponse,
  BillingCase,
  BillingClient,
  BillingCreditNote,
  BillingDocType,
  BillingPaymentMethod,
  BillingPaymentMode,
  BillingQuotation,
  BillingReceipt,
  BillingRefund,
} from '../types';
import {
  createBillingBill,
  createBillingQuotation,
  fetchBillingBootstrap,
  issueBillingCreditNote,
  processBillingRefund,
  recordBillingPayment,
  runBillingSchedulerNow,
  saveBillingCase,
  saveBillingClient,
  updateBillingBillStatus,
  updateBillingSettings,
  waiveBillingLateFee,
} from '../billingApiClient';
import {
  buildBillingReminderText,
  downloadBillingPdf,
  generateBillingDocumentPdf,
  getBillingDocFilename,
  type BillingPdfPayload,
} from '../billingPdfGenerator';
import {
  DEFAULT_BILLING_TERMS_CLAUSES,
  computeFeeBreakdown,
  formatINR,
  formatIsoDateDisplay,
  validateIndianPhone,
  validateOptionalAadhaar,
} from '../utils';
import { BillingDocumentPreviewModal } from './BillingDocumentPreviewModal';
import {
  AccentStatCard,
  CHAMBER_DURATION,
  CHAMBER_EASE,
  ChamberBadge,
  ChamberButton,
  ChamberHeroBanner,
  ChamberInput,
  ChamberProgressBar,
  ChamberSelect,
  ChamberSkeleton,
  EmptyState,
  ModalShell,
  SegmentedTabs,
  StatusNotice,
  SurfaceCard,
} from '../../components/ui/ChamberPrimitives';

interface BillingViewProps {
  cases: CaseMatter[];
  settings: SecuritySettings;
  currentUser: ChamberUser | null;
}

type BillingTab = 'dashboard' | 'documents' | 'ledger' | 'settings';

interface UnifiedDocRow {
  id: string;
  docType: BillingDocType;
  documentNumber: string;
  date: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  caseId?: string;
  caseNumber?: string;
  courtName?: string;
  amount: number;
  status: string;
  quotationId?: string;
  rawQuotation?: BillingQuotation;
  rawBill?: BillingBill;
  rawReceipt?: BillingReceipt;
  rawRefund?: BillingRefund;
  rawCreditNote?: BillingCreditNote;
}

export const BillingView: React.FC<BillingViewProps> = ({ cases }) => {
  const [data, setData] = useState<BillingBootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<BillingTab>('dashboard');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDocType, setFilterDocType] = useState<BillingDocType | 'ALL'>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterClientId, setFilterClientId] = useState<string>('ALL');
  const [filterCaseId, setFilterCaseId] = useState<string>('ALL');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  // Ledger selection
  const [selectedLedgerClientId, setSelectedLedgerClientId] = useState<string>('');
  const [selectedLedgerCaseId, setSelectedLedgerCaseId] = useState<string>('ALL');

  // Modals
  const [previewPayload, setPreviewPayload] = useState<BillingPdfPayload | null>(null);
  const [showNewQuoteModal, setShowNewQuoteModal] = useState(false);
  const [showClientModal, setShowClientModal] = useState<BillingClient | null | 'new'>(null);
  const [showCaseModal, setShowCaseModal] = useState<BillingCase | null | 'new'>(null);
  const [paymentTarget, setPaymentTarget] = useState<{
    quotation: BillingQuotation;
    bill?: BillingBill;
  } | null>(null);
  const [demandBillQuotation, setDemandBillQuotation] = useState<BillingQuotation | null>(null);
  const [refundQuotation, setRefundQuotation] = useState<BillingQuotation | null>(null);
  const [waiveBill, setWaiveBill] = useState<BillingBill | null>(null);
  const [creditNoteTarget, setCreditNoteTarget] = useState<{
    docType: 'BILL' | 'RECEIPT' | 'QUOTATION';
    id: string;
    docNumber: string;
    maxAmount: number;
  } | null>(null);
  const [reminderModal, setReminderModal] = useState<{
    client: BillingClient;
    bill?: BillingBill;
    docNumber: string;
    amountDue: number;
    dueDate: string;
    caseNumber?: string;
    quotation?: BillingQuotation;
    billingCase?: BillingCase;
  } | null>(null);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const boot = await fetchBillingBootstrap();
      setData(boot);
      if (!selectedLedgerClientId && boot.clients.length > 0) {
        setSelectedLedgerClientId(boot.clients[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Billing module.');
    } finally {
      setLoading(false);
    }
  }, [selectedLedgerClientId]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  const clientMap = useMemo(
    () => new Map((data?.clients || []).map((c) => [c.id, c])),
    [data?.clients]
  );
  const caseMap = useMemo(
    () => new Map((data?.cases || []).map((c) => [c.id, c])),
    [data?.cases]
  );
  const quotationMap = useMemo(
    () => new Map((data?.quotations || []).map((q) => [q.id, q])),
    [data?.quotations]
  );
  const billMap = useMemo(
    () => new Map((data?.bills || []).map((b) => [b.id, b])),
    [data?.bills]
  );

  const unifiedDocs = useMemo<UnifiedDocRow[]>(() => {
    if (!data) return [];
    const rows: UnifiedDocRow[] = [];

    for (const q of data.quotations) {
      const c = clientMap.get(q.clientId);
      const bc = q.caseId ? caseMap.get(q.caseId) : undefined;
      rows.push({
        id: q.id,
        docType: 'QUOTATION',
        documentNumber: q.documentNumber,
        date: q.issueDate,
        clientId: q.clientId,
        clientName: c?.name || 'Client',
        clientPhone: c?.phone || '',
        caseId: q.caseId,
        caseNumber: bc?.caseNumber,
        courtName: bc?.courtName,
        amount: q.feeBreakdown.total,
        status: q.status,
        quotationId: q.id,
        rawQuotation: q,
      });
    }

    for (const b of data.bills) {
      const c = clientMap.get(b.clientId);
      const bc = b.caseId ? caseMap.get(b.caseId) : undefined;
      rows.push({
        id: b.id,
        docType: 'BILL',
        documentNumber: b.documentNumber,
        date: b.billDate,
        clientId: b.clientId,
        clientName: c?.name || 'Client',
        clientPhone: c?.phone || '',
        caseId: b.caseId,
        caseNumber: bc?.caseNumber,
        courtName: bc?.courtName,
        amount: b.totalDueThisBill,
        status: b.status,
        quotationId: b.quotationId,
        rawBill: b,
        rawQuotation: quotationMap.get(b.quotationId),
      });
    }

    for (const r of data.receipts) {
      const c = clientMap.get(r.clientId);
      const bc = r.caseId ? caseMap.get(r.caseId) : undefined;
      rows.push({
        id: r.id,
        docType: 'RECEIPT',
        documentNumber: r.documentNumber,
        date: r.paymentDate,
        clientId: r.clientId,
        clientName: c?.name || 'Client',
        clientPhone: c?.phone || '',
        caseId: r.caseId,
        caseNumber: bc?.caseNumber,
        courtName: bc?.courtName,
        amount: r.amountReceived,
        status: r.cancelled ? 'Cancelled' : r.balanceLabel,
        quotationId: r.quotationId,
        rawReceipt: r,
        rawQuotation: r.quotationId ? quotationMap.get(r.quotationId) : undefined,
      });
    }

    for (const rv of data.refunds) {
      const c = clientMap.get(rv.clientId);
      const bc = rv.caseId ? caseMap.get(rv.caseId) : undefined;
      rows.push({
        id: rv.id,
        docType: 'REFUND_VOUCHER',
        documentNumber: rv.voucherNumber,
        date: rv.refundDate,
        clientId: rv.clientId,
        clientName: c?.name || 'Client',
        clientPhone: c?.phone || '',
        caseId: rv.caseId,
        caseNumber: bc?.caseNumber,
        courtName: bc?.courtName,
        amount: rv.totalRefundAmount,
        status: 'Refunded',
        quotationId: rv.quotationId,
        rawRefund: rv,
        rawQuotation: quotationMap.get(rv.quotationId),
      });
    }

    for (const cn of data.creditNotes) {
      const c = clientMap.get(cn.clientId);
      const bc = cn.caseId ? caseMap.get(cn.caseId) : undefined;
      rows.push({
        id: cn.id,
        docType: 'CREDIT_NOTE',
        documentNumber: cn.creditNoteNumber,
        date: cn.createdAt.slice(0, 10),
        clientId: cn.clientId,
        clientName: c?.name || 'Client',
        clientPhone: c?.phone || '',
        caseId: cn.caseId,
        caseNumber: bc?.caseNumber,
        courtName: bc?.courtName,
        amount: cn.amountAdjusted,
        status: 'Issued',
        quotationId: cn.quotationId,
        rawCreditNote: cn,
        rawQuotation: cn.quotationId ? quotationMap.get(cn.quotationId) : undefined,
      });
    }

    const q = searchQuery.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (filterDocType !== 'ALL' && row.docType !== filterDocType) return false;
        if (filterClientId !== 'ALL' && row.clientId !== filterClientId) return false;
        if (filterCaseId !== 'ALL' && row.caseId !== filterCaseId) return false;
        if (filterStatus !== 'ALL' && row.status !== filterStatus) return false;
        if (filterDateFrom && row.date < filterDateFrom) return false;
        if (filterDateTo && row.date > filterDateTo) return false;
        if (q) {
          const hay = `${row.documentNumber} ${row.clientName} ${row.clientPhone} ${row.caseNumber || ''} ${row.status}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.documentNumber.localeCompare(a.documentNumber));
  }, [
    data,
    clientMap,
    caseMap,
    quotationMap,
    searchQuery,
    filterDocType,
    filterClientId,
    filterCaseId,
    filterStatus,
    filterDateFrom,
    filterDateTo,
  ]);

  const openDocPreview = (row: UnifiedDocRow) => {
    if (!data) return;
    const client = clientMap.get(row.clientId);
    if (!client) return;
    const billingCase = row.caseId ? caseMap.get(row.caseId) : undefined;
    if (row.docType === 'QUOTATION' && row.rawQuotation) {
      setPreviewPayload({
        docType: 'QUOTATION',
        quotation: row.rawQuotation,
        client,
        billingCase,
        settings: data.settings,
      });
    } else if (row.docType === 'BILL' && row.rawBill && row.rawQuotation) {
      setPreviewPayload({
        docType: 'BILL',
        bill: row.rawBill,
        quotation: row.rawQuotation,
        client,
        billingCase,
        settings: data.settings,
      });
    } else if (row.docType === 'RECEIPT' && row.rawReceipt) {
      setPreviewPayload({
        docType: 'RECEIPT',
        receipt: row.rawReceipt,
        quotation: row.rawQuotation,
        bill: row.rawReceipt.billId ? billMap.get(row.rawReceipt.billId) : undefined,
        client,
        billingCase,
        settings: data.settings,
      });
    } else if (row.docType === 'REFUND_VOUCHER' && row.rawRefund && row.rawQuotation) {
      setPreviewPayload({
        docType: 'REFUND_VOUCHER',
        refund: row.rawRefund,
        quotation: row.rawQuotation,
        client,
        billingCase,
        settings: data.settings,
      });
    } else if (row.docType === 'CREDIT_NOTE' && row.rawCreditNote) {
      setPreviewPayload({
        docType: 'CREDIT_NOTE',
        creditNote: row.rawCreditNote,
        quotation: row.rawQuotation,
        client,
        billingCase,
        settings: data.settings,
      });
    }
  };

  const handleRunScheduler = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await runBillingSchedulerNow();
      await loadBilling();
      setNotice(
        `Monthly cycle checked (${formatIsoDateDisplay(res.asOfDate)}): ${res.billsGenerated.length} new bill(s) generated, ${res.overdueMarked} marked overdue, ${res.lateFeesApplied} late fee(s) applied.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run monthly scheduler.');
    }
  };

  if (loading && !data) {
    return (
      <SurfaceCard padding="lg" className="space-y-4">
        <ChamberProgressBar active label="Loading Chamber Billing Module..." />
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <ChamberSkeleton className="h-20 w-full rounded-2xl" />
          <ChamberSkeleton className="h-20 w-full rounded-2xl" />
          <ChamberSkeleton className="h-20 w-full rounded-2xl" />
          <ChamberSkeleton className="h-20 w-full rounded-2xl" />
        </div>
        <ChamberSkeleton className="h-44 w-full rounded-2xl" />
      </SurfaceCard>
    );
  }

  if (!data) {
    return (
      <StatusNotice tone="error">
        {error || 'Unable to load Billing module.'}
      </StatusNotice>
    );
  }

  return (
    <div className="space-y-6 chamber-stage-enter">
      {/* Unified Billing Hero & Primary Actions */}
      <ChamberHeroBanner
        compact
        eyebrow="Chamber Accounts & Fee Ledger"
        title="Billing, Quotations & Client Ledgers"
        subtitle="Manage legal quotations, monthly demand bills, immutable receipts, credit notes, and client account ledgers."
        icon={<IndianRupee className="w-5 h-5" />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ChamberButton
              variant="translucent"
              size="sm"
              onClick={() => setShowClientModal('new')}
              icon={<Plus className="w-3.5 h-3.5" />}
            >
              Add Client
            </ChamberButton>
            <ChamberButton
              variant="gold"
              size="sm"
              onClick={() => setShowNewQuoteModal(true)}
              icon={<FilePlus2 className="w-3.5 h-3.5" />}
            >
              New Quotation / Full Receipt
            </ChamberButton>
          </div>
        }
      />

      {/* Segmented Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          value={activeTab}
          onChange={(id) => setActiveTab(id)}
          options={[
            { id: 'dashboard', label: 'Dashboard', icon: <IndianRupee className="w-3.5 h-3.5" /> },
            { id: 'documents', label: 'Quotations, Bills & Receipts', icon: <FileText className="w-3.5 h-3.5" />, badge: unifiedDocs.length },
            { id: 'ledger', label: 'Clients & Ledger', icon: <Users className="w-3.5 h-3.5" />, badge: data.clients.length },
            { id: 'settings', label: 'Billing Settings & Terms', icon: <Settings className="w-3.5 h-3.5" /> },
          ]}
        />
      </div>

      {(error || notice) && (
        <StatusNotice
          tone={error ? 'error' : 'success'}
          onDismiss={() => {
            setError(null);
            setNotice(null);
          }}
        >
          {error || notice}
        </StatusNotice>
      )}

      <ChamberProgressBar active={loading && Boolean(data)} />

      <AnimatePresence mode="wait" initial={false}>
      {/* ==================== DASHBOARD TAB ==================== */}
      {activeTab === 'dashboard' && (
        <motion.div
          key="billing-dashboard"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          className="space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 chamber-stagger">
            <AccentStatCard
              accent="blue"
              label="Total Quoted"
              value={formatINR(data.dashboard.totalQuoted)}
            />
            <AccentStatCard
              accent="purple"
              label="Total Billed (Demand)"
              value={formatINR(data.dashboard.totalBilled)}
            />
            <AccentStatCard
              accent="green"
              label="Total Received"
              value={formatINR(data.dashboard.totalReceived)}
            />
            <AccentStatCard
              accent="amber"
              label="Outstanding Balance"
              value={formatINR(data.dashboard.outstanding)}
            />
            <AccentStatCard
              accent={data.dashboard.overdueCount > 0 ? 'amber' : 'blue'}
              label="Overdue Bills"
              value={`${data.dashboard.overdueCount}`}
              badge={data.dashboard.overdueCount > 0 ? { label: 'Action due', tone: 'danger' } : { label: 'On track', tone: 'green' }}
            />
          </div>

          <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <strong className="text-[#0A1628] dark:text-white">Monthly Scheduler &amp; Late Fee Engine:</strong>{' '}
              Auto-generates monthly demand bills on the <strong>1st of every month</strong> (due before{' '}
              <strong>{data.settings.monthlyPaymentDeadlineDay}th</strong>) and applies a one-time{' '}
              <strong>{formatINR(data.settings.lateFeeAmount)}</strong> late fee to overdue unpaid bills.
            </div>
            <ChamberButton
              variant="primary"
              size="sm"
              onClick={() => void handleRunScheduler()}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Run Monthly Cycle Now
            </ChamberButton>
          </SurfaceCard>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Overdue Clients */}
            <SurfaceCard padding="none" className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0A1628] dark:text-white">
                  <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
                  <span>Overdue Clients</span>
                </div>
                <ChamberBadge tone="neutral" size="xs">{data.dashboard.overdueClients.length} client(s)</ChamberBadge>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]">
                {data.dashboard.overdueClients.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No overdue accounts right now.
                  </div>
                ) : (
                  data.dashboard.overdueClients.map((ov) => {
                    const c = clientMap.get(ov.clientId);
                    const matchingBill = data.bills.find(
                      (b) => b.clientId === ov.clientId && ov.billNumbers.includes(b.documentNumber)
                    );
                    return (
                      <div key={ov.clientId} className="p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0A1628] dark:text-white">
                            {ov.clientName}
                          </div>
                          <div className="text-xs text-slate-500">
                            Ph: {ov.phone} · Bills: {ov.billNumbers.join(', ')} · Oldest Due:{' '}
                            {formatIsoDateDisplay(ov.oldestDueDate)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold tabular-nums text-red-600 dark:text-red-400">
                            {formatINR(ov.overdueAmount)}
                          </span>
                          {c && (
                            <button
                              type="button"
                              onClick={() =>
                                setReminderModal({
                                  client: c,
                                  bill: matchingBill,
                                  docNumber: ov.billNumbers[0] || 'Account Balance',
                                  amountDue: ov.overdueAmount,
                                  dueDate: ov.oldestDueDate,
                                  quotation: matchingBill
                                    ? quotationMap.get(matchingBill.quotationId)
                                    : undefined,
                                  billingCase: matchingBill?.caseId
                                    ? caseMap.get(matchingBill.caseId)
                                    : undefined,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors"
                            >
                              <BellRing className="w-3.5 h-3.5" />
                              <span>Send reminder</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </SurfaceCard>

            {/* Upcoming Dues */}
            <SurfaceCard padding="none" className="overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0A1628] dark:text-white">
                  <CalendarClock className="w-4 h-4 text-[#C59B43] dark:text-[#60A5FA]" />
                  <span>Upcoming Bill Dues</span>
                </div>
                <ChamberBadge tone="neutral" size="xs">{data.dashboard.upcomingDues.length} bill(s)</ChamberBadge>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]">
                {data.dashboard.upcomingDues.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No upcoming unpaid demand bills.
                  </div>
                ) : (
                  data.dashboard.upcomingDues.slice(0, 8).map((up) => {
                    const bill = billMap.get(up.billId);
                    const q = bill ? quotationMap.get(bill.quotationId) : undefined;
                    const c = clientMap.get(up.clientId);
                    return (
                      <div key={up.billId} className="p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#0A1628] dark:text-white">
                            {up.clientName} · <span className="font-mono text-xs">{up.billNumber}</span>
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            Due: {formatIsoDateDisplay(up.dueDate)} · Status: {up.status}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold tabular-nums text-[#0A1628] dark:text-[#60A5FA]">
                            {formatINR(up.amountDue)}
                          </span>
                          {q && bill && (
                            <button
                              type="button"
                              onClick={() => setPaymentTarget({ quotation: q, bill })}
                              className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                            >
                              Record Payment
                            </button>
                          )}
                          {c && bill && (
                            <ChamberButton
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setReminderModal({
                                  client: c,
                                  bill,
                                  docNumber: bill.documentNumber,
                                  amountDue: up.amountDue,
                                  dueDate: bill.dueDate,
                                  quotation: q,
                                  billingCase: bill.caseId ? caseMap.get(bill.caseId) : undefined,
                                })
                              }
                            >
                              Remind
                            </ChamberButton>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </SurfaceCard>
          </div>
        </motion.div>
      )}

      {/* ==================== DOCUMENTS TAB ==================== */}
      {activeTab === 'documents' && (
        <motion.div
          key="billing-documents"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          className="space-y-4"
        >
          {/* Search & Filters Bar */}
          <SurfaceCard padding="sm" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="lg:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <ChamberInput
                inputSize="sm"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search client name, phone, case no., doc no..."
                className="pl-9"
              />
            </div>

            <ChamberSelect
              selectSize="sm"
              value={filterDocType}
              onChange={(e) => setFilterDocType(e.target.value as BillingDocType | 'ALL')}
            >
              <option value="ALL">All Document Types</option>
              <option value="QUOTATION">Quotations (QUO)</option>
              <option value="BILL">Bills (BILL)</option>
              <option value="RECEIPT">Receipts (REC)</option>
              <option value="REFUND_VOUCHER">Refund Vouchers (RV)</option>
              <option value="CREDIT_NOTE">Credit Notes (CN)</option>
            </ChamberSelect>

            <ChamberSelect
              selectSize="sm"
              value={filterClientId}
              onChange={(e) => {
                setFilterClientId(e.target.value);
                setFilterCaseId('ALL');
              }}
            >
              <option value="ALL">All Clients</option>
              {data.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                </option>
              ))}
            </ChamberSelect>

            <ChamberSelect
              selectSize="sm"
              value={filterCaseId}
              onChange={(e) => setFilterCaseId(e.target.value)}
            >
              <option value="ALL">All Cases</option>
              {data.cases
                .filter((bc) => filterClientId === 'ALL' || bc.clientId === filterClientId)
                .map((bc) => (
                  <option key={bc.id} value={bc.id}>
                    {bc.caseNumber || bc.caseTitle || 'Matter'}
                  </option>
                ))}
            </ChamberSelect>

            <ChamberSelect
              selectSize="sm"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Sent">Sent</option>
              <option value="Unpaid">Unpaid</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid</option>
              <option value="Overdue">Overdue</option>
              <option value="Fully Paid">Fully Paid</option>
              <option value="Issued">Issued</option>
              <option value="Refunded">Refunded</option>
              <option value="Cancelled">Cancelled</option>
            </ChamberSelect>

            <div className="lg:col-span-6 flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <span>From:</span>
                <ChamberInput
                  inputSize="sm"
                  type="date"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  className="w-auto"
                />
              </label>
              <label className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <span>To:</span>
                <ChamberInput
                  inputSize="sm"
                  type="date"
                  value={filterDateTo}
                  onChange={(e) => setFilterDateTo(e.target.value)}
                  className="w-auto"
                />
              </label>
              <span className="ml-auto text-slate-500 dark:text-slate-400 tabular-nums">
                Showing {unifiedDocs.length} document(s)
              </span>
            </div>
          </SurfaceCard>

          {/* Documents List */}
          <SurfaceCard padding="none" className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#0B0B0B] border-b border-slate-200 dark:border-[#20232B] text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  <th className="px-4 py-3">Document #</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Client / Case</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#20232B]">
                {unifiedDocs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      No billing documents match your filters.
                    </td>
                  </tr>
                ) : (
                  unifiedDocs.map((row) => {
                    const q = row.rawQuotation;
                    const bill = row.rawBill;
                    const client = clientMap.get(row.clientId);
                    return (
                      <tr key={`${row.docType}-${row.id}`} className="hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors">
                        <td className="px-4 py-3 font-mono font-semibold text-[#0A1628] dark:text-[#60A5FA]">
                          {row.documentNumber}
                        </td>
                        <td className="px-4 py-3">
                          <ChamberBadge tone="neutral" size="xs">
                            {row.docType.replace('_', ' ')}
                          </ChamberBadge>
                        </td>
                        <td className="px-4 py-3 tabular-nums">{formatIsoDateDisplay(row.date)}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#0A1628] dark:text-white">{row.clientName}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.clientPhone}
                            {row.caseNumber ? ` · ${row.caseNumber} (${row.courtName || 'Court'})` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold">
                          {formatINR(row.amount)}
                          {row.docType === 'QUOTATION' && q && q.balance > 0 && (
                            <div className="text-[10px] text-amber-600 font-normal">
                              Bal: {formatINR(q.balance)}
                            </div>
                          )}
                          {row.docType === 'BILL' && bill && bill.lateFeeAmount > 0 && (
                            <div className="text-[10px] text-red-600 font-normal">
                              Incl. {formatINR(bill.lateFeeAmount)} late fee
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDocPreview(row)}
                              className="px-2 py-1 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] text-white hover:opacity-90 transition-opacity"
                            >
                              PDF / Print
                            </button>

                            {row.docType === 'QUOTATION' && q && q.balance > 0 && q.status !== 'Cancelled' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPaymentTarget({ quotation: q })}
                                  className="px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                                >
                                  Add Payment
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDemandBillQuotation(q)}
                                  className="px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700"
                                >
                                  Raise Bill
                                </button>
                              </>
                            )}

                            {row.docType === 'QUOTATION' &&
                              q &&
                              q.totalPaid > 0 &&
                              q.status !== 'Refunded' &&
                              q.status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => setRefundQuotation(q)}
                                  className="px-2 py-1 rounded bg-rose-100 text-rose-800 hover:bg-rose-200"
                                >
                                  Process Refund
                                </button>
                              )}

                            {row.docType === 'BILL' && bill && bill.status === 'Draft' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await updateBillingBillStatus(bill.id, 'Unpaid');
                                  await loadBilling();
                                  setNotice(`${bill.documentNumber} issued and marked Unpaid.`);
                                }}
                                className="px-2 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-700"
                              >
                                Issue Bill
                              </button>
                            )}

                            {row.docType === 'BILL' &&
                              bill &&
                              q &&
                              (bill.status === 'Unpaid' ||
                                bill.status === 'Sent' ||
                                bill.status === 'Partially Paid' ||
                                bill.status === 'Overdue') && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setPaymentTarget({ quotation: q, bill })}
                                    className="px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                                  >
                                    Pay Bill
                                  </button>
                                  {client && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReminderModal({
                                          client,
                                          bill,
                                          docNumber: bill.documentNumber,
                                          amountDue: Math.max(0, bill.totalDueThisBill - bill.amountPaidAgainstBill),
                                          dueDate: bill.dueDate,
                                          caseNumber: row.caseNumber,
                                          quotation: q,
                                          billingCase: bill.caseId ? caseMap.get(bill.caseId) : undefined,
                                        })
                                      }
                                      className="px-2 py-1 rounded bg-amber-100 text-amber-900 hover:bg-amber-200"
                                    >
                                      Send reminder
                                    </button>
                                  )}
                                </>
                              )}

                            {row.docType === 'BILL' &&
                              bill &&
                              ((bill.lateFeeApplied && !bill.lateFeeWaived) ||
                                (bill.lateFeeAmount > 0 && !bill.lateFeeWaived)) && (
                                <button
                                  type="button"
                                  onClick={() => setWaiveBill(bill)}
                                  className="px-2.5 py-1 rounded-xl bg-slate-200 dark:bg-[#101010] dark:border dark:border-[#20232B] text-slate-800 dark:text-slate-200 hover:bg-slate-300/70 dark:hover:bg-[#16181E] transition-colors"
                                >
                                  Waive Late Fee
                                </button>
                              )}

                            {(row.docType === 'BILL' || row.docType === 'RECEIPT' || row.docType === 'QUOTATION') &&
                              row.status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCreditNoteTarget({
                                      docType: row.docType as 'BILL' | 'RECEIPT' | 'QUOTATION',
                                      id: row.id,
                                      docNumber: row.documentNumber,
                                      maxAmount: q?.balance ?? row.amount,
                                    })
                                  }
                                  className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#20232B] hover:bg-slate-200/70 dark:hover:bg-[#16181E] transition-colors"
                                >
                                  Credit Note
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </SurfaceCard>
        </motion.div>
      )}

      {/* ==================== CLIENTS & LEDGER TAB ==================== */}
      {activeTab === 'ledger' && (
        <motion.div
          key="billing-ledger"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          className="grid grid-cols-1 lg:grid-cols-3 gap-5"
        >
          {/* Left: Clients & Cases Directory */}
          <SurfaceCard padding="none" className="overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <span className="text-sm font-semibold text-[#0A1628] dark:text-white">
                Billing Clients ({data.clients.length})
              </span>
              <button
                type="button"
                onClick={() => setShowClientModal('new')}
                className="text-xs font-medium text-[#0A1628] dark:text-[#60A5FA] hover:underline"
              >
                + New Client
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[#20232B] max-h-[540px] overflow-y-auto">
              {data.clients.map((c) => {
                const selected = selectedLedgerClientId === c.id;
                const clientQuos = data.quotations.filter((q) => q.clientId === c.id && q.status !== 'Cancelled');
                const bal = clientQuos.reduce((s, q) => s + q.balance, 0);
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setSelectedLedgerClientId(c.id);
                      setSelectedLedgerCaseId('ALL');
                    }}
                    className={`p-3.5 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[#0A1628]/5 dark:bg-[#1677FF]/10 border-l-4 border-[#C59B43] dark:border-[#1677FF]'
                        : 'hover:bg-slate-50 dark:hover:bg-[#101010]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[#0A1628] dark:text-white">{c.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Ph: {c.phone}
                          {c.aadhaarMasked ? ` · Aadhaar: ${c.aadhaarMasked}` : ''}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-bold tabular-nums text-[#0A1628] dark:text-[#60A5FA]">
                          {formatINR(bal)}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowClientModal(c);
                          }}
                          className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {data.clients.length === 0 && (
                <EmptyState
                  title="No billing clients added yet"
                  description="Add a billing client to start tracking quotations, bills, and running ledgers."
                  action={
                    <ChamberButton variant="primary" size="sm" onClick={() => setShowClientModal('new')}>
                      Add Client
                    </ChamberButton>
                  }
                />
              )}
            </div>
          </SurfaceCard>

          {/* Right: Selected Client Cases & Running Ledger */}
          <div className="lg:col-span-2 space-y-4">
            {selectedLedgerClientId && clientMap.get(selectedLedgerClientId) ? (
              <>
                <SurfaceCard padding="sm" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                        Cases for {clientMap.get(selectedLedgerClientId)?.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {clientMap.get(selectedLedgerClientId)?.address}
                      </p>
                    </div>
                    <ChamberButton
                      variant="primary"
                      size="sm"
                      onClick={() => setShowCaseModal('new')}
                      icon={<Plus className="w-3.5 h-3.5" />}
                    >
                      Add Matter / Case
                    </ChamberButton>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedLedgerCaseId('ALL')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                        selectedLedgerCaseId === 'ALL'
                          ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-[#0A1628] dark:border-[#1677FF]'
                          : 'bg-slate-50 dark:bg-[#101010] border-slate-200 dark:border-[#20232B]'
                      }`}
                    >
                      All Matters
                    </button>
                    {data.cases
                      .filter((bc) => bc.clientId === selectedLedgerClientId)
                      .map((bc) => (
                        <div key={bc.id} className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedLedgerCaseId(bc.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                              selectedLedgerCaseId === bc.id
                                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-[#0A1628] dark:border-[#1677FF]'
                                : 'bg-slate-50 dark:bg-[#101010] border-slate-200 dark:border-[#20232B]'
                            }`}
                          >
                            {bc.caseNumber
                              ? `${bc.caseNumber} (${bc.courtName || 'Court'})`
                              : bc.caseTitle || 'Pre-filing Consultation'}{' '}
                            · {bc.matterFiled ? 'Filed' : 'Not Filed'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCaseModal(bc)}
                            className="px-2 py-1.5 text-[11px] rounded-xl border border-slate-200 dark:border-[#20232B] hover:bg-slate-50 dark:hover:bg-[#16181E]"
                          >
                            Edit
                          </button>
                        </div>
                      ))}
                  </div>
                </SurfaceCard>

                {/* Running Ledger Table */}
                <SurfaceCard padding="none" className="overflow-x-auto">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#0A1628] dark:text-white">
                      Chronological Client Ledger
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Server-verified running balance</span>
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-[#0B0B0B] border-b border-slate-200 dark:border-[#20232B] text-slate-500 dark:text-slate-400 uppercase">
                        <th className="px-3.5 py-2.5">Date</th>
                        <th className="px-3.5 py-2.5">Doc Ref</th>
                        <th className="px-3.5 py-2.5">Particulars</th>
                        <th className="px-3.5 py-2.5 text-right">Debit</th>
                        <th className="px-3.5 py-2.5 text-right">Credit</th>
                        <th className="px-3.5 py-2.5 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#20232B]">
                      {data.ledger
                        .filter(
                          (e) =>
                            e.clientId === selectedLedgerClientId &&
                            (selectedLedgerCaseId === 'ALL' || e.caseId === selectedLedgerCaseId)
                        )
                        .map((entry) => (
                          <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors">
                            <td className="px-3.5 py-2.5 tabular-nums">
                              {formatIsoDateDisplay(entry.entryDate)}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono font-semibold text-[#0A1628] dark:text-[#60A5FA]">
                              {entry.documentNumber}
                            </td>
                            <td className="px-3.5 py-2.5">{entry.description}</td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-400">
                              {entry.debit > 0 ? formatINR(entry.debit) : '—'}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                              {entry.credit > 0 ? formatINR(entry.credit) : '—'}
                            </td>
                            <td className="px-3.5 py-2.5 text-right tabular-nums font-bold">
                              {formatINR(entry.runningBalance)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </SurfaceCard>
              </>
            ) : (
              <SurfaceCard padding="lg" className="text-center text-xs text-slate-500 dark:text-slate-400">
                Select or create a billing client to view their cases and ledger.
              </SurfaceCard>
            )}
          </div>
        </motion.div>
      )}

      {/* ==================== SETTINGS TAB ==================== */}
      {activeTab === 'settings' && (
        <motion.div
          key="billing-settings"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
        >
          <BillingSettingsPanel
            settings={data.settings}
            onSave={async (patch) => {
              await updateBillingSettings(patch);
              await loadBilling();
              setNotice('Billing settings and Page 2 Terms & Conditions updated.');
            }}
          />
        </motion.div>
      )}
      </AnimatePresence>

      {/* ==================== MODALS ==================== */}
      <AnimatePresence>
        {previewPayload && (
          <BillingDocumentPreviewModal
            payload={previewPayload}
            onClose={() => setPreviewPayload(null)}
          />
        )}
      </AnimatePresence>

      {showClientModal && (
        <ClientEditorModal
          initial={showClientModal === 'new' ? undefined : showClientModal}
          onClose={() => setShowClientModal(null)}
          onSaved={async (saved) => {
            setShowClientModal(null);
            setSelectedLedgerClientId(saved.id);
            await loadBilling();
            setNotice(`Saved client ${saved.name}.`);
          }}
        />
      )}

      {showCaseModal && selectedLedgerClientId && (
        <CaseEditorModal
          clientId={selectedLedgerClientId}
          initial={showCaseModal === 'new' ? undefined : showCaseModal}
          chamberCases={cases}
          onClose={() => setShowCaseModal(null)}
          onSaved={async () => {
            setShowCaseModal(null);
            await loadBilling();
            setNotice('Saved billing case details.');
          }}
        />
      )}

      {showNewQuoteModal && (
        <NewQuotationModal
          clients={data.clients}
          cases={data.cases}
          chamberCases={cases}
          onClose={() => setShowNewQuoteModal(false)}
          onCreated={async (res) => {
            setShowNewQuoteModal(false);
            await loadBilling();
            setNotice(
              res.receipt
                ? `Created ${res.quotation.documentNumber} and Receipt ${res.receipt.documentNumber}.`
                : `Created Quotation ${res.quotation.documentNumber}.`
            );
            setActiveTab('documents');
          }}
        />
      )}

      {paymentTarget && (
        <RecordPaymentModal
          quotation={paymentTarget.quotation}
          bill={paymentTarget.bill}
          onClose={() => setPaymentTarget(null)}
          onSaved={async (res) => {
            setPaymentTarget(null);
            await loadBilling();
            setNotice(
              `Issued immutable Receipt ${res.receipt.documentNumber} (${res.receipt.balanceLabel}).`
            );
          }}
        />
      )}

      {demandBillQuotation && (
        <DemandBillModal
          quotation={demandBillQuotation}
          defaultDueDays={data.settings.defaultDueDays}
          onClose={() => setDemandBillQuotation(null)}
          onSaved={async (bill) => {
            setDemandBillQuotation(null);
            await loadBilling();
            setNotice(`Created Demand Bill ${bill.documentNumber} (${bill.status}).`);
          }}
        />
      )}

      {refundQuotation && (
        <ProcessRefundModal
          quotation={refundQuotation}
          billingCase={refundQuotation.caseId ? caseMap.get(refundQuotation.caseId) : undefined}
          onClose={() => setRefundQuotation(null)}
          onSaved={async (res) => {
            setRefundQuotation(null);
            await loadBilling();
            setNotice(
              `Issued Refund Voucher ${res.refund.voucherNumber} for ${formatINR(res.refund.totalRefundAmount)}.`
            );
          }}
        />
      )}

      {waiveBill && (
        <WaiveLateFeeModal
          bill={waiveBill}
          lateFeeAmount={waiveBill.lateFeeAmount || data.settings.lateFeeAmount}
          onClose={() => setWaiveBill(null)}
          onSaved={async () => {
            setWaiveBill(null);
            await loadBilling();
            setNotice('Late fee waived and ledger updated.');
          }}
        />
      )}

      {creditNoteTarget && (
        <CreditNoteModal
          target={creditNoteTarget}
          onClose={() => setCreditNoteTarget(null)}
          onSaved={async (cn) => {
            setCreditNoteTarget(null);
            await loadBilling();
            setNotice(`Issued Credit Note ${cn.creditNoteNumber}.`);
          }}
        />
      )}

      {reminderModal && (
        <SendReminderModal
          info={reminderModal}
          settings={data.settings}
          onClose={() => setReminderModal(null)}
        />
      )}
    </div>
  );
};

// ==================== SUB-COMPONENTS & MODALS ====================

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const tone =
    status === 'Paid' || status === 'Fully Paid' || status === 'Paid in full' || status === 'Nil balance'
      ? 'green'
      : status === 'Overdue' || status === 'Cancelled' || status === 'Refunded'
        ? 'danger'
        : status === 'Draft'
          ? 'neutral'
          : 'amber';
  return (
    <ChamberBadge tone={tone} size="xs">
      {status}
    </ChamberBadge>
  );
};

const ClientEditorModal: React.FC<{
  initial?: BillingClient;
  onClose: () => void;
  onSaved: (c: BillingClient) => Promise<void>;
}> = ({ initial, onClose, onSaved }) => {
  const [name, setName] = useState(initial?.name || '');
  const [address, setAddress] = useState(initial?.address || '');
  const [phone, setPhone] = useState(initial?.phone || '');
  const [email, setEmail] = useState(initial?.email || '');
  const [aadhaar, setAadhaar] = useState('');
  const [clearAadhaar, setClearAadhaar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const ph = validateIndianPhone(phone);
    if (!ph.valid) {
      setErr(ph.error || 'Invalid 10-digit phone number.');
      return;
    }
    const aad = validateOptionalAadhaar(aadhaar);
    if (!aad.valid) {
      setErr(aad.error || 'Invalid 12-digit Aadhaar.');
      return;
    }
    setSubmitting(true);
    try {
      const saved = await saveBillingClient({
        id: initial?.id,
        name,
        address,
        phone: ph.digits,
        email: email || undefined,
        aadhaar: aad.digits || undefined,
        clearAadhaar,
      });
      await onSaved(saved);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to save client.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame title={initial ? 'Edit Billing Client' : 'Add Billing Client'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {err && <ErrorBanner message={err} />}
        <div>
          <label className="block font-medium mb-1">Client Full Name *</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Client Address *</label>
          <textarea
            required
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Phone (10 digits) *</label>
            <input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9826012345"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Email (optional)</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
          </div>
        </div>
        <div>
          <label className="block font-medium mb-1">
            Aadhaar Number (optional, encrypted at rest)
          </label>
          <input
            value={aadhaar}
            onChange={(e) => {
              setAadhaar(e.target.value);
              setClearAadhaar(false);
            }}
            placeholder={
              initial?.aadhaarMasked
                ? `Stored: ${initial.aadhaarMasked} (enter 12 digits to replace)`
                : '12-digit Aadhaar (shown masked as XXXX-XXXX-1234)'
            }
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
          {initial?.aadhaarMasked && (
            <label className="inline-flex items-center gap-1.5 mt-1.5 text-[11px] text-slate-500">
              <input
                type="checkbox"
                checked={clearAadhaar}
                onChange={(e) => setClearAadhaar(e.target.checked)}
              />
              <span>Remove stored Aadhaar number</span>
            </label>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] hover:bg-[#132644] dark:hover:bg-[#1677FF]/90 text-white font-semibold"
          >
            {submitting ? 'Saving...' : 'Save Client'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

const CaseEditorModal: React.FC<{
  clientId: string;
  initial?: BillingCase;
  chamberCases: CaseMatter[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}> = ({ clientId, initial, chamberCases, onClose, onSaved }) => {
  const [caseNumber, setCaseNumber] = useState(initial?.caseNumber || '');
  const [courtName, setCourtName] = useState(initial?.courtName || '');
  const [caseTitle, setCaseTitle] = useState(initial?.caseTitle || '');
  const [matterFiled, setMatterFiled] = useState(Boolean(initial?.matterFiled));
  const [linkedId, setLinkedId] = useState(initial?.linkedCaseMatterId || '');
  const [err, setErr] = useState<string | null>(null);

  const handleLinkChamberMatter = (id: string) => {
    setLinkedId(id);
    const found = chamberCases.find((c) => c.id === id);
    if (found) {
      if (found.caseNumber) setCaseNumber(found.caseNumber);
      if (found.court) setCourtName(found.court);
      if (found.title) setCaseTitle(found.title);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await saveBillingCase({
        id: initial?.id,
        clientId,
        caseNumber: caseNumber.trim() || undefined,
        courtName: courtName.trim() || undefined,
        caseTitle: caseTitle.trim() || undefined,
        matterFiled,
        linkedCaseMatterId: linkedId || undefined,
      });
      await onSaved();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to save case.');
    }
  };

  return (
    <ModalFrame title={initial ? 'Edit Billing Case' : 'Add Billing Case / Matter'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {err && <ErrorBanner message={err} />}
        {chamberCases.length > 0 && (
          <div>
            <label className="block font-medium mb-1">Prefill from Chamber Case (optional)</label>
            <select
              value={linkedId}
              onChange={(e) => handleLinkChamberMatter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            >
              <option value="">-- Standalone / Manual Entry --</option>
              {chamberCases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.caseNumber ? `${c.caseNumber} — ` : ''}
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Case Number (optional)</label>
            <input
              value={caseNumber}
              onChange={(e) => setCaseNumber(e.target.value)}
              placeholder="e.g. M.Cr.C. No. 1245/2026"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Court Name</label>
            <input
              value={courtName}
              onChange={(e) => setCourtName(e.target.value)}
              placeholder="High Court of M.P. at Jabalpur"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
          </div>
        </div>
        <div>
          <label className="block font-medium mb-1">Matter Title / Brief Description</label>
          <input
            value={caseTitle}
            onChange={(e) => setCaseTitle(e.target.value)}
            placeholder="e.g. Regular Bail Application"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <label className="flex items-center gap-2 pt-1">
          <input
            type="checkbox"
            checked={matterFiled}
            onChange={(e) => setMatterFiled(e.target.checked)}
          />
          <span className="font-medium">
            Matter has already been filed in court (blocks refunds per Terms Clause 2 &amp; 3)
          </span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]">
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] hover:bg-[#132644] dark:hover:bg-[#1677FF]/90 text-white font-semibold"
          >
            Save Matter
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

const NewQuotationModal: React.FC<{
  clients: BillingClient[];
  cases: BillingCase[];
  chamberCases: CaseMatter[];
  onClose: () => void;
  onCreated: (res: { quotation: BillingQuotation; receipt?: BillingReceipt }) => Promise<void>;
}> = ({ clients, cases, chamberCases, onClose, onCreated }) => {
  const [clientId, setClientId] = useState(clients[0]?.id || 'inline_new');
  const [inlineName, setInlineName] = useState('');
  const [inlineAddress, setInlineAddress] = useState('');
  const [inlinePhone, setInlinePhone] = useState('');
  const [inlineAadhaar, setInlineAadhaar] = useState('');

  const [caseId, setCaseId] = useState<string>('none');
  const [inlineCaseNumber, setInlineCaseNumber] = useState('');
  const [inlineCourtName, setInlineCourtName] = useState('');
  const [linkedChamberId, setLinkedChamberId] = useState('');

  const [paymentMode, setPaymentMode] = useState<BillingPaymentMode>('part');
  const [professionalFee, setProfessionalFee] = useState('25000');
  const [filingCourtFee, setFilingCourtFee] = useState('2000');
  const [otherCharges, setOtherCharges] = useState('500');
  const [advanceAmount, setAdvanceAmount] = useState('10000');
  const [monthlyInstalment, setMonthlyInstalment] = useState('5000');
  const [paymentMethod, setPaymentMethod] = useState<BillingPaymentMethod>('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const breakdown = computeFeeBreakdown({
    professionalFee: Number(professionalFee) || 0,
    filingCourtFee: Number(filingCourtFee) || 0,
    otherCharges: Number(otherCharges) || 0,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSubmitting(true);
    try {
      let targetClientId = clientId;
      if (targetClientId === 'inline_new') {
        const ph = validateIndianPhone(inlinePhone);
        if (!ph.valid) throw new Error(ph.error || 'Valid 10-digit phone required.');
        const savedClient = await saveBillingClient({
          name: inlineName,
          address: inlineAddress,
          phone: ph.digits,
          aadhaar: inlineAadhaar || undefined,
        });
        targetClientId = savedClient.id;
      }

      let targetCaseId: string | undefined =
        caseId !== 'none' && caseId !== 'inline_case' ? caseId : undefined;
      if (caseId === 'inline_case' && (inlineCaseNumber.trim() || inlineCourtName.trim())) {
        const savedCase = await saveBillingCase({
          clientId: targetClientId,
          caseNumber: inlineCaseNumber.trim() || undefined,
          courtName: inlineCourtName.trim() || undefined,
          linkedCaseMatterId: linkedChamberId || undefined,
        });
        targetCaseId = savedCase.id;
      }

      const res = await createBillingQuotation({
        clientId: targetClientId,
        caseId: targetCaseId,
        paymentMode,
        professionalFee: Number(professionalFee) || 0,
        filingCourtFee: Number(filingCourtFee) || 0,
        otherCharges: Number(otherCharges) || 0,
        advanceAmount: paymentMode === 'full' ? breakdown.total : Number(advanceAmount) || 0,
        monthlyInstalmentAmount: paymentMode === 'monthly' ? Number(monthlyInstalment) || 0 : 0,
        paymentMethod,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      await onCreated(res);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to create quotation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame title="New Quotation / Full Payment Receipt" onClose={onClose} wide>
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {err && <ErrorBanner message={err} />}

        {/* Client Selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Client *</label>
            <select
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setCaseId('none');
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                </option>
              ))}
              <option value="inline_new">+ Create New Client Below</option>
            </select>
          </div>

          <div>
            <label className="block font-medium mb-1">Case Details (optional)</label>
            <select
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            >
              <option value="none">No Case Number (Client details only)</option>
              {cases
                .filter((bc) => bc.clientId === clientId)
                .map((bc) => (
                  <option key={bc.id} value={bc.id}>
                    {bc.caseNumber || bc.caseTitle || 'Matter'} ({bc.courtName || 'Court'})
                  </option>
                ))}
              <option value="inline_case">+ Enter Case Number &amp; Court</option>
            </select>
          </div>
        </div>

        {clientId === 'inline_new' && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              required
              placeholder="Client Full Name *"
              value={inlineName}
              onChange={(e) => setInlineName(e.target.value)}
              className="px-3 py-2 rounded border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
            <input
              required
              placeholder="10-Digit Phone *"
              value={inlinePhone}
              onChange={(e) => setInlinePhone(e.target.value)}
              className="px-3 py-2 rounded border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
            <input
              required
              placeholder="Address *"
              value={inlineAddress}
              onChange={(e) => setInlineAddress(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
            <input
              placeholder="Optional 12-Digit Aadhaar (stored encrypted & masked)"
              value={inlineAadhaar}
              onChange={(e) => setInlineAadhaar(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
          </div>
        )}

        {caseId === 'inline_case' && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={linkedChamberId}
              onChange={(e) => {
                setLinkedChamberId(e.target.value);
                const m = chamberCases.find((x) => x.id === e.target.value);
                if (m) {
                  setInlineCaseNumber(m.caseNumber || '');
                  setInlineCourtName(m.court || '');
                }
              }}
              className="px-3 py-2 rounded border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            >
              <option value="">Prefill from Chamber Case...</option>
              {chamberCases.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
            <input
              placeholder="Case Number"
              value={inlineCaseNumber}
              onChange={(e) => setInlineCaseNumber(e.target.value)}
              className="px-3 py-2 rounded border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
            <input
              placeholder="Court Name"
              value={inlineCourtName}
              onChange={(e) => setInlineCourtName(e.target.value)}
              className="px-3 py-2 rounded border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
          </div>
        )}

        {/* Payment Mode Selector */}
        <div>
          <label className="block font-medium mb-1.5">Payment Mode *</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              { id: 'full' as const, title: 'A. Full Payment (Lump Sum)', desc: 'Generates Paid-in-Full Receipt' },
              { id: 'part' as const, title: 'B. Part Payment (Advance)', desc: 'Quotation + Advance Receipt' },
              { id: 'monthly' as const, title: 'C. Monthly Instalment', desc: 'Auto-bills on 1st of month' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPaymentMode(m.id)}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  paymentMode === m.id
                    ? 'border-[#C59B43] dark:border-[#1677FF] bg-[#FEF9EE] dark:bg-[#1677FF]/12'
                    : 'border-slate-200 dark:border-[#20232B]'
                }`}
              >
                <div className="font-semibold text-[#0A1628] dark:text-white">{m.title}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{m.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Fee Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block font-medium mb-1">Professional Fee (₹)</label>
            <input
              type="number"
              min="0"
              step="1"
              value={professionalFee}
              onChange={(e) => setProfessionalFee(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF] tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Filing / Court Fee (₹)</label>
            <input
              type="number"
              min="0"
              step="1"
              value={filingCourtFee}
              onChange={(e) => setFilingCourtFee(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF] tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Other Charges (₹)</label>
            <input
              type="number"
              min="0"
              step="1"
              value={otherCharges}
              onChange={(e) => setOtherCharges(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF] tabular-nums"
            />
          </div>
          <div className="bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] rounded-lg px-3 py-2 flex flex-col justify-center">
            <span className="text-[10px] text-slate-500 uppercase">Quotation Total</span>
            <span className="text-base font-bold tabular-nums text-[#0A1628] dark:text-[#60A5FA]">
              {formatINR(breakdown.total)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {paymentMode !== 'full' && (
            <div>
              <label className="block font-medium mb-1">Advance Received Now (₹)</label>
              <input
                type="number"
                min="0"
                max={breakdown.total}
                value={advanceAmount}
                onChange={(e) => setAdvanceAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF] tabular-nums"
              />
            </div>
          )}
          {paymentMode === 'monthly' && (
            <div>
              <label className="block font-medium mb-1">Monthly Instalment (₹)</label>
              <input
                type="number"
                min="1"
                value={monthlyInstalment}
                onChange={(e) => setMonthlyInstalment(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF] tabular-nums"
              />
            </div>
          )}
          <div>
            <label className="block font-medium mb-1">Payment Mode</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as BillingPaymentMethod)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            >
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
              <option value="Bank">Bank Transfer</option>
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Transaction / Cheque Ref (optional)</label>
            <input
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
          </div>
        </div>

        <input
          placeholder="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
        />

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] hover:bg-[#132644] dark:hover:bg-[#1677FF]/90 text-white font-semibold"
          >
            {submitting ? 'Generating...' : 'Create & Issue'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

const RecordPaymentModal: React.FC<{
  quotation: BillingQuotation;
  bill?: BillingBill;
  onClose: () => void;
  onSaved: (res: { receipt: BillingReceipt }) => Promise<void>;
}> = ({ quotation, bill, onClose, onSaved }) => {
  const maxAllowed = bill
    ? Math.max(0, bill.totalDueThisBill - bill.amountPaidAgainstBill)
    : quotation.balance;
  const [amount, setAmount] = useState(String(maxAllowed));
  const [paymentMethod, setPaymentMethod] = useState<BillingPaymentMethod>('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setSubmitting(true);
    try {
      const res = await recordBillingPayment({
        quotationId: quotation.id,
        billId: bill?.id,
        amount: Number(amount),
        paymentMethod,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      await onSaved(res);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame
      title={`Record Payment (${bill ? bill.documentNumber : quotation.documentNumber})`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {err && <ErrorBanner message={err} />}
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B]">
          Quotation Total: <strong>{formatINR(quotation.feeBreakdown.total)}</strong> · Remaining Balance:{' '}
          <strong>{formatINR(quotation.balance)}</strong>
          {bill && (
            <>
              {' '}
              · Bill Due: <strong>{formatINR(maxAllowed)}</strong>
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Amount Received (₹) *</label>
            <input
              type="number"
              required
              min="1"
              max={maxAllowed}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF] tabular-nums"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Mode of Payment *</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as BillingPaymentMethod)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            >
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
              <option value="Bank">Bank Transfer</option>
            </select>
          </div>
        </div>
        <input
          placeholder="Reference / UTR / Cheque No. (optional)"
          value={referenceNumber}
          onChange={(e) => setReferenceNumber(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
        />
        <input
          placeholder="Receipt Note (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
        />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold"
          >
            {submitting ? 'Issuing Receipt...' : 'Issue Immutable Receipt'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

const DemandBillModal: React.FC<{
  quotation: BillingQuotation;
  defaultDueDays: number;
  onClose: () => void;
  onSaved: (b: BillingBill) => Promise<void>;
}> = ({ quotation, defaultDueDays, onClose, onSaved }) => {
  const suggested =
    quotation.paymentMode === 'monthly' && quotation.monthlyInstalmentAmount > 0
      ? Math.min(quotation.monthlyInstalmentAmount, quotation.balance)
      : quotation.balance;
  const [amountDue, setAmountDue] = useState(String(suggested));
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const bill = await createBillingBill({
        quotationId: quotation.id,
        amountDue: Number(amountDue),
        saveAsDraft,
        notes: notes.trim() || undefined,
      });
      await onSaved(bill);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to create demand bill.');
    }
  };

  return (
    <ModalFrame title={`Raise Demand Bill (${quotation.documentNumber})`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {err && <ErrorBanner message={err} />}
        <p className="text-slate-600 dark:text-slate-300">
          Remaining Quotation Balance: <strong>{formatINR(quotation.balance)}</strong> · Default due date: +{defaultDueDays} day(s).
        </p>
        <div>
          <label className="block font-medium mb-1">Bill Demand Amount (₹)</label>
          <input
            type="number"
            min="1"
            max={quotation.balance}
            value={amountDue}
            onChange={(e) => setAmountDue(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF] tabular-nums"
          />
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={saveAsDraft}
            onChange={(e) => setSaveAsDraft(e.target.checked)}
          />
          <span>Save as Draft (issue later before making immutable)</span>
        </label>
        <input
          placeholder="Demand Bill Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
        />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]">
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] hover:bg-[#132644] dark:hover:bg-[#1677FF]/90 text-white font-semibold">
            {saveAsDraft ? 'Save Draft Bill' : 'Issue Demand Bill'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

const ProcessRefundModal: React.FC<{
  quotation: BillingQuotation;
  billingCase?: BillingCase;
  onClose: () => void;
  onSaved: (res: { refund: BillingRefund }) => Promise<void>;
}> = ({ quotation, billingCase, onClose, onSaved }) => {
  const [matterFiledAnswer, setMatterFiledAnswer] = useState<'yes' | 'no'>(
    billingCase?.matterFiled ? 'yes' : 'no'
  );
  const [choice, setChoice] = useState<'full' | 'half'>('half');
  const [refundMethod, setRefundMethod] = useState<BillingPaymentMethod>('Bank');
  const [reason, setReason] = useState('Client withdrew instructions before filing in court');
  const [err, setErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isFiledBlocked = matterFiledAnswer === 'yes' || Boolean(billingCase?.matterFiled);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFiledBlocked) return;
    setErr(null);
    setSubmitting(true);
    try {
      const res = await processBillingRefund({
        quotationId: quotation.id,
        matterFiled: false,
        profFeeRefundChoice: choice,
        refundMethod,
        reason,
      });
      await onSaved(res);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to process refund.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame title={`Process Refund — ${quotation.documentNumber}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {err && <ErrorBanner message={err} />}
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B]">
          <div className="font-semibold mb-2">Has the matter been filed?</div>
          <div className="flex gap-3">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="matterFiled"
                checked={matterFiledAnswer === 'yes'}
                onChange={() => setMatterFiledAnswer('yes')}
              />
              <span>Yes — Filed in Court</span>
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="matterFiled"
                checked={matterFiledAnswer === 'no'}
                onChange={() => setMatterFiledAnswer('no')}
              />
              <span>No — Withdrawn Before Filing</span>
            </label>
          </div>
        </div>

        {isFiledBlocked ? (
          <div className="p-3.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Refund Blocked (Non-Refundable Clause)</div>
              <p className="mt-1">
                Fees for services engaged are non-refundable once the matter has been filed in court (Terms Clauses 2 &amp; 3).
              </p>
            </div>
          </div>
        ) : (
          <>
            <div>
              <label className="block font-medium mb-1">
                Professional Fee Refund (Advocate Discretion)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setChoice('full')}
                  className={`p-2.5 rounded-lg border text-left ${
                    choice === 'full' ? 'border-[#C59B43] dark:border-[#1677FF] bg-[#FEF9EE] dark:bg-[#1677FF]/12 font-semibold' : 'border-slate-200 dark:border-[#20232B]'
                  }`}
                >
                  Full (100% Prof. Fee + 100% Filing Fee)
                </button>
                <button
                  type="button"
                  onClick={() => setChoice('half')}
                  className={`p-2.5 rounded-lg border text-left ${
                    choice === 'half' ? 'border-[#C59B43] dark:border-[#1677FF] bg-[#FEF9EE] dark:bg-[#1677FF]/12 font-semibold' : 'border-slate-200 dark:border-[#20232B]'
                  }`}
                >
                  Half (50% Prof. Fee + 100% Filing Fee)
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Filing/court fees paid are always refunded 100% on pre-filing withdrawal.
              </p>
            </div>
            <div>
              <label className="block font-medium mb-1">Refund Method</label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as BillingPaymentMethod)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
              >
                <option value="Bank">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="Cheque">Cheque</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Reason for Refund *</label>
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
              />
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]">
            Close
          </button>
          {!isFiledBlocked && (
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-rose-700 text-white font-semibold"
            >
              {submitting ? 'Processing...' : 'Generate Refund Voucher'}
            </button>
          )}
        </div>
      </form>
    </ModalFrame>
  );
};

const WaiveLateFeeModal: React.FC<{
  bill: BillingBill;
  lateFeeAmount: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
}> = ({ bill, lateFeeAmount, onClose, onSaved }) => {
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await waiveBillingLateFee(bill.id, note);
      await onSaved();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to waive late fee.');
    }
  };

  return (
    <ModalFrame title={`Waive Late Fee (${bill.documentNumber})`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {err && <ErrorBanner message={err} />}
        <p>
          Waiving <strong>{formatINR(lateFeeAmount)}</strong> late fee on{' '}
          <strong>{bill.documentNumber}</strong> requires an audit note.
        </p>
        <textarea
          required
          rows={3}
          placeholder="Mandatory waiver reason / advocate note..."
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
        />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]">
            Cancel
          </button>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] hover:bg-[#132644] dark:hover:bg-[#1677FF]/90 text-white font-semibold">
            Confirm Waiver
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

const CreditNoteModal: React.FC<{
  target: { docType: 'BILL' | 'RECEIPT' | 'QUOTATION'; id: string; docNumber: string; maxAmount: number };
  onClose: () => void;
  onSaved: (cn: BillingCreditNote) => Promise<void>;
}> = ({ target, onClose, onSaved }) => {
  const [amount, setAmount] = useState(String(target.maxAmount));
  const [reason, setReason] = useState('');
  const [cancelTarget, setCancelTarget] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      const res = await issueBillingCreditNote({
        targetDocType: target.docType,
        targetId: target.id,
        amountAdjusted: Number(amount) || 0,
        reason,
        markTargetCancelled: cancelTarget,
      });
      await onSaved(res.creditNote);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Unable to issue credit note.');
    }
  };

  return (
    <ModalFrame title={`Credit / Cancellation Note — ${target.docNumber}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {err && <ErrorBanner message={err} />}
        <p className="text-slate-600 dark:text-slate-300">
          Issued bills and receipts are immutable. Record corrections via a Credit Note with an audit log entry.
        </p>
        <div>
          <label className="block font-medium mb-1">Credit Amount Adjustment (₹)</label>
          <input
            type="number"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF] tabular-nums"
          />
        </div>
        <textarea
          required
          rows={3}
          placeholder="Reason for credit note / cancellation *"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
        />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={cancelTarget}
            onChange={(e) => setCancelTarget(e.target.checked)}
          />
          <span>Mark {target.docNumber} as Cancelled</span>
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]">
            Close
          </button>
          <button type="submit" className="px-4 py-2 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] hover:bg-[#132644] dark:hover:bg-[#1677FF]/90 text-white font-semibold">
            Issue Credit Note
          </button>
        </div>
      </form>
    </ModalFrame>
  );
};

const SendReminderModal: React.FC<{
  info: {
    client: BillingClient;
    bill?: BillingBill;
    docNumber: string;
    amountDue: number;
    dueDate: string;
    caseNumber?: string;
    quotation?: BillingQuotation;
    billingCase?: BillingCase;
  };
  settings: BillingBootstrapResponse['settings'];
  onClose: () => void;
}> = ({ info, settings, onClose }) => {
  const [msg, setMsg] = useState(() =>
    buildBillingReminderText({
      clientName: info.client.name,
      officeName: settings.officeName,
      advocateName: settings.advocateName,
      docNumber: info.docNumber,
      amountDue: info.amountDue,
      dueDate: info.dueDate,
      caseNumber: info.caseNumber,
    })
  );
  const [copied, setCopied] = useState(false);

  const waHref = `https://wa.me/91${info.client.phone}?text=${encodeURIComponent(msg)}`;
  const smsHref = `sms:+91${info.client.phone}?body=${encodeURIComponent(msg)}`;
  const mailHref = `mailto:${encodeURIComponent(info.client.email || '')}?subject=${encodeURIComponent(
    `Fee Reminder: ${info.docNumber} (${settings.officeName})`
  )}&body=${encodeURIComponent(msg)}`;

  const handleDownloadPdfAttachment = async () => {
    if (info.bill && info.quotation) {
      const bytes = await generateBillingDocumentPdf({
        docType: 'BILL',
        bill: info.bill,
        quotation: info.quotation,
        client: info.client,
        billingCase: info.billingCase,
        settings,
      });
      downloadBillingPdf(getBillingDocFilename('BILL', info.bill.documentNumber), bytes);
    }
  };

  return (
    <ModalFrame title={`Send Reminder — ${info.client.name}`} onClose={onClose}>
      <div className="space-y-3 text-xs">
        <textarea
          rows={6}
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
        />
        <div className="flex flex-wrap gap-2">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-lg bg-emerald-600 text-white font-semibold"
          >
            WhatsApp (+91 {info.client.phone})
          </a>
          <a
            href={smsHref}
            className="px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold"
          >
            SMS
          </a>
          <a
            href={mailHref}
            className="px-3 py-2 rounded-lg bg-slate-700 text-white font-semibold"
          >
            Email
          </a>
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard?.writeText(msg);
              setCopied(true);
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B]"
          >
            {copied ? 'Copied!' : 'Copy Message'}
          </button>
          {info.bill && info.quotation && (
            <button
              type="button"
              onClick={() => void handleDownloadPdfAttachment()}
              className="px-3 py-2 rounded-lg bg-[#0A1628] text-white"
            >
              Download Bill PDF
            </button>
          )}
        </div>
      </div>
    </ModalFrame>
  );
};

const BillingSettingsPanel: React.FC<{
  settings: BillingBootstrapResponse['settings'];
  onSave: (patch: Partial<BillingBootstrapResponse['settings']>) => Promise<void>;
}> = ({ settings, onSave }) => {
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleImageUpload = (
    file: File | undefined,
    field: 'officeLogoDataUrl' | 'signatureDataUrl'
  ) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, [field]: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
          await onSave(form);
        } finally {
          setSaving(false);
        }
      }}
      className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-5 space-y-5 text-xs shadow-[0_1px_2px_rgba(10,22,40,0.03)] dark:shadow-none"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block font-medium mb-1">Advocate / Office Name</label>
          <input
            value={form.officeName}
            onChange={(e) => setForm({ ...form, officeName: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Advocate Name</label>
          <input
            value={form.advocateName}
            onChange={(e) => setForm({ ...form, advocateName: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Enrolment Number</label>
          <input
            value={form.enrollmentNo}
            onChange={(e) => setForm({ ...form, enrollmentNo: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-medium mb-1">Chamber Address</label>
          <input
            value={form.officeAddress}
            onChange={(e) => setForm({ ...form, officeAddress: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Office Phone</label>
          <input
            value={form.officePhone}
            onChange={(e) => setForm({ ...form, officePhone: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Default Bill Due Days (Default: 2)</label>
          <input
            type="number"
            min="0"
            max="60"
            value={form.defaultDueDays}
            onChange={(e) => setForm({ ...form, defaultDueDays: Number(e.target.value) || 0 })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Monthly Deadline Day (Default: 5th)</label>
          <input
            type="number"
            min="1"
            max="28"
            value={form.monthlyPaymentDeadlineDay}
            onChange={(e) =>
              setForm({ ...form, monthlyPaymentDeadlineDay: Number(e.target.value) || 5 })
            }
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Overdue Late Fee (₹ Default: 500)</label>
          <input
            type="number"
            min="0"
            value={form.lateFeeAmount}
            onChange={(e) => setForm({ ...form, lateFeeAmount: Number(e.target.value) || 0 })}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
          />
        </div>
      </div>

      {/* Logo & Signature Uploads */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-[#20232B]">
        <div>
          <label className="block font-medium mb-1">Office Logo (PNG/JPEG)</label>
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => handleImageUpload(e.target.files?.[0], 'officeLogoDataUrl')}
            className="block w-full text-xs"
          />
          {form.officeLogoDataUrl && (
            <div className="mt-2 flex items-center gap-3">
              <img src={form.officeLogoDataUrl} alt="Logo" className="h-10 object-contain border rounded p-0.5" />
              <button
                type="button"
                onClick={() => setForm({ ...form, officeLogoDataUrl: '' })}
                className="text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
          )}
        </div>
        <div>
          <label className="block font-medium mb-1">Advocate Signature (PNG/JPEG)</label>
          <input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => handleImageUpload(e.target.files?.[0], 'signatureDataUrl')}
            className="block w-full text-xs"
          />
          {form.signatureDataUrl && (
            <div className="mt-2 flex items-center gap-3">
              <img src={form.signatureDataUrl} alt="Signature" className="h-10 object-contain border rounded p-0.5" />
              <button
                type="button"
                onClick={() => setForm({ ...form, signatureDataUrl: '' })}
                className="text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editable Page 2 Terms & Conditions */}
      <div className="pt-2 border-t border-slate-200 dark:border-[#20232B] space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="font-semibold text-sm text-[#0A1628] dark:text-white">
            Page 2: Terms &amp; Conditions of Service (Auto-appended to EVERY document)
          </label>
          <button
            type="button"
            onClick={() => setForm({ ...form, termsClauses: [...DEFAULT_BILLING_TERMS_CLAUSES] })}
            className="text-xs text-blue-600 hover:underline"
          >
            Reset Default Clauses
          </button>
        </div>
        {form.termsClauses.map((clause, idx) => (
          <div key={idx} className="flex gap-2">
            <textarea
              rows={2}
              value={clause}
              onChange={(e) => {
                const next = [...form.termsClauses];
                next[idx] = e.target.value;
                setForm({ ...form, termsClauses: next });
              }}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
            />
            {form.termsClauses.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    termsClauses: form.termsClauses.filter((_, i) => i !== idx),
                  })
                }
                className="px-2.5 text-red-600"
              >
                Remove
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setForm({ ...form, termsClauses: [...form.termsClauses, ''] })}
          className="text-xs text-[#0A1628] dark:text-[#60A5FA] font-medium hover:underline"
        >
          + Add Clause
        </button>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] hover:bg-[#132644] dark:hover:bg-[#1677FF]/90 text-white font-semibold"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{saving ? 'Saving...' : 'Save Billing Settings'}</span>
        </button>
      </div>
    </form>
  );
};

const ModalFrame: React.FC<{
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ title, onClose, wide, children }) => (
  <ModalShell
    open
    onClose={onClose}
    title={title}
    maxWidthClassName={wide ? 'max-w-3xl' : 'max-w-lg'}
  >
    {children}
  </ModalShell>
);

const ErrorBanner: React.FC<{ message: string }> = ({ message }) => (
  <StatusNotice tone="error">{message}</StatusNotice>
);

// Suppress unused icon warnings if any icons reserved for future quick actions
void [CreditCard, Layers, Receipt, RotateCcw];
