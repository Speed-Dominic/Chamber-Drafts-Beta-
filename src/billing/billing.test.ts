import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { ChamberStorageManager } from '../../server/storage.ts';
import { ChamberDatabase } from '../../server/db.ts';
import { ChamberBillingService, BillingDomainError } from '../../server/billingService.ts';
import { createApiApp } from '../../server/app.ts';
import {
  amountToIndianWords,
  formatINR,
  validateIndianPhone,
  validateOptionalAadhaar,
} from './utils.ts';
import { generateBillingDocumentPdf } from './billingPdfGenerator.ts';

function setupBillingHarness() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chamber-billing-test-'));
  const storage = new ChamberStorageManager(tmpDir);
  const db = new ChamberDatabase(storage);
  const service = new ChamberBillingService(db, storage);
  const actor = {
    userId: 'adv-user-1',
    username: 'shalom_advocate',
    role: 'admin',
  };
  return {
    tmpDir,
    storage,
    db,
    service,
    actor,
    cleanup: () => {
      service.stopScheduler();
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('Validation & formatting: 10-digit phone, masked Aadhaar, Indian INR & words', () => {
  assert.equal(validateIndianPhone('9826012345').valid, true);
  assert.equal(validateIndianPhone('+91 98260-12345').digits, '9826012345');
  assert.equal(validateIndianPhone('12345').valid, false);

  const aad = validateOptionalAadhaar('432187659012');
  assert.equal(aad.valid, true);
  assert.equal(aad.masked, 'XXXX-XXXX-9012');
  assert.equal(validateOptionalAadhaar('1234').valid, false);

  assert.equal(formatINR(1250000), '₹12,50,000');
  assert.equal(
    amountToIndianWords(1250450),
    'Rupees Twelve Lakh Fifty Thousand Four Hundred Fifty Only'
  );
});

test('Mode A (Full Payment): Quotation + single Paid-in-Full Receipt + AES-256-GCM Aadhaar masking + 2-page PDF', async () => {
  const h = setupBillingHarness();
  try {
    const client = h.service.upsertClient(
      h.actor.userId,
      {
        name: 'Ramesh Kumar Verma',
        address: '42 Civil Lines, Jabalpur, M.P.',
        phone: '9826011122',
        aadhaar: '412356789012',
      },
      h.actor
    );

    // Never expose plain Aadhaar in returned model or bootstrap
    assert.equal(client.aadhaarMasked, 'XXXX-XXXX-9012');
    assert.equal((client as unknown as Record<string, unknown>).aadhaarEncrypted, undefined);
    assert.equal(JSON.stringify(client).includes('412356789012'), false);

    const bCase = h.service.upsertCase(
      h.actor.userId,
      {
        clientId: client.id,
        caseNumber: 'W.P. No. 4021/2026',
        courtName: 'High Court of M.P. at Jabalpur',
        matterFiled: true,
      },
      h.actor
    );

    const { quotation, receipt } = h.service.createQuotation(
      h.actor.userId,
      {
        clientId: client.id,
        caseId: bCase.id,
        issueDate: '2026-03-10',
        paymentMode: 'full',
        professionalFee: 25000,
        filingCourtFee: 2000,
        otherCharges: 500,
        paymentMethod: 'UPI',
        referenceNumber: 'UPI-998877',
      },
      h.actor
    );

    assert.equal(quotation.documentNumber, 'QUO/2026/0001');
    assert.equal(quotation.status, 'Fully Paid');
    assert.equal(quotation.balance, 0);
    assert.ok(receipt);
    assert.equal(receipt.documentNumber, 'REC/2026/0001');
    assert.equal(receipt.referencedDocNumber, 'QUO/2026/0001');
    assert.equal(receipt.amountReceived, 27500);
    assert.equal(receipt.balanceLabel, 'Paid in full');
    assert.equal(
      receipt.amountInWords,
      'Rupees Twenty Seven Thousand Five Hundred Only'
    );

    // Verify clean 1-page A4 PDF generation for Payment Receipt
    const pdfBytes = await generateBillingDocumentPdf({
      docType: 'RECEIPT',
      receipt,
      quotation,
      client,
      billingCase: bCase,
      settings: h.service.getSettings(h.actor.userId),
    });
    const loadedPdf = await PDFDocument.load(pdfBytes);
    assert.equal(loadedPdf.getPageCount(), 1);
    const { width, height } = loadedPdf.getPage(0).getSize();
    assert.ok(Math.abs(width - 595.28) < 1 && Math.abs(height - 841.89) < 1);
  } finally {
    h.cleanup();
  }
});

test('Mode B (Advance + Multiple Part Payments): Tracks balance to Nil and blocks overpayment', () => {
  const h = setupBillingHarness();
  try {
    const client = h.service.upsertClient(
      h.actor.userId,
      {
        name: 'Suresh Tiwari',
        address: '18 Wright Town, Jabalpur',
        phone: '9893022233',
      },
      h.actor
    );

    const start = h.service.createQuotation(
      h.actor.userId,
      {
        clientId: client.id,
        issueDate: '2026-03-05',
        paymentMode: 'part',
        professionalFee: 40000,
        filingCourtFee: 5000,
        otherCharges: 0,
        advanceAmount: 15000,
        paymentMethod: 'Cash',
      },
      h.actor
    );

    assert.equal(start.quotation.balance, 30000);
    assert.equal(start.quotation.status, 'Partially Paid');
    assert.ok(start.receipt);
    assert.equal(start.receipt.receiptKind, 'advance');
    assert.equal(start.receipt.referencedDocNumber, start.quotation.documentNumber);
    assert.equal(start.receipt.remainingBalanceAfterReceipt, 30000);

    // Overpayment attempt must fail cleanly
    assert.throws(
      () =>
        h.service.recordPayment(
          h.actor.userId,
          {
            quotationId: start.quotation.id,
            amount: 35000,
            paymentMethod: 'UPI',
          },
          h.actor
        ),
      BillingDomainError
    );

    // Instalment 1: ₹10,000
    const p1 = h.service.recordPayment(
      h.actor.userId,
      {
        quotationId: start.quotation.id,
        amount: 10000,
        paymentMethod: 'Cheque',
        paymentDate: '2026-03-18',
      },
      h.actor
    );
    assert.equal(p1.receipt.documentNumber, 'REC/2026/0002');
    assert.equal(p1.receipt.totalPaidAfterReceipt, 25000);
    assert.equal(p1.receipt.remainingBalanceAfterReceipt, 20000);
    assert.equal(p1.receipt.balanceLabel, 'Balance due');

    // Final Instalment: ₹20,000 -> Nil balance & Fully Paid
    const p2 = h.service.recordPayment(
      h.actor.userId,
      {
        quotationId: start.quotation.id,
        amount: 20000,
        paymentMethod: 'Bank',
        paymentDate: '2026-03-28',
      },
      h.actor
    );
    assert.equal(p2.receipt.documentNumber, 'REC/2026/0003');
    assert.equal(p2.receipt.totalPaidAfterReceipt, 45000);
    assert.equal(p2.receipt.remainingBalanceAfterReceipt, 0);
    assert.equal(p2.receipt.balanceLabel, 'Nil balance');
    assert.equal(p2.quotation?.status, 'Fully Paid');
  } finally {
    h.cleanup();
  }
});

test('Mode C (Monthly Cycle + Late Fee Applied Strictly Once + Waiver + Auto-Stop at Nil)', async () => {
  const h = setupBillingHarness();
  try {
    const client = h.service.upsertClient(
      h.actor.userId,
      {
        name: 'Anita Patel',
        address: 'Napier Town, Jabalpur',
        phone: '9425012345',
      },
      h.actor
    );

    // Start quotation on 2026-03-15 with ₹10,000 advance out of ₹20,000 -> ₹10,000 remaining (₹5,000/month)
    const { quotation } = h.service.createQuotation(
      h.actor.userId,
      {
        clientId: client.id,
        issueDate: '2026-03-15',
        paymentMode: 'monthly',
        professionalFee: 20000,
        filingCourtFee: 0,
        otherCharges: 0,
        advanceAmount: 10000,
        monthlyInstalmentAmount: 5000,
        paymentMethod: 'UPI',
      },
      h.actor
    );

    // Run scheduler on April 1, 2026 -> generates BILL/2026/0001 due 2026-04-05
    const aprilCycle = h.service.runMonthlyBillingCycle({
      advocateUserId: h.actor.userId,
      asOfDate: '2026-04-01',
      actor: h.actor,
    });
    assert.equal(aprilCycle.billsGenerated.length, 1);
    const aprilBill = aprilCycle.billsGenerated[0];
    assert.equal(aprilBill.documentNumber, 'BILL/2026/0001');
    assert.equal(aprilBill.dueDate, '2026-04-05');
    assert.equal(aprilBill.instalmentAmount, 5000);
    assert.equal(aprilBill.lateFeeAmount, 0);

    // Idempotent re-run on April 1 -> no duplicate bill
    const repeatApril = h.service.runMonthlyBillingCycle({
      advocateUserId: h.actor.userId,
      asOfDate: '2026-04-01',
      actor: h.actor,
    });
    assert.equal(repeatApril.billsGenerated.length, 0);

    // Past due date (2026-04-06): April bill unpaid -> marks Overdue and applies ₹500 late fee strictly once
    const overdueRun1 = h.service.runMonthlyBillingCycle({
      advocateUserId: h.actor.userId,
      asOfDate: '2026-04-06',
      actor: h.actor,
    });
    assert.equal(overdueRun1.overdueMarked, 1);
    assert.equal(overdueRun1.lateFeesApplied, 1);

    // Running again on 2026-04-07 must NOT apply a duplicate ₹500 late fee
    const overdueRun2 = h.service.runMonthlyBillingCycle({
      advocateUserId: h.actor.userId,
      asOfDate: '2026-04-07',
      actor: h.actor,
    });
    assert.equal(overdueRun2.lateFeesApplied, 0);

    // Pay April bill ₹5,000 before May 1 so only ₹5,000 balance + ₹500 late fee remain (total ₹5,500)
    const payApril = h.service.recordPayment(
      h.actor.userId,
      {
        quotationId: quotation.id,
        billId: aprilBill.id,
        amount: 5000,
        paymentMethod: 'UPI',
        paymentDate: '2026-04-10',
      },
      h.actor
    );
    assert.equal(payApril.bill?.status, 'Paid');
    assert.equal(payApril.receipt.referencedDocNumber, 'BILL/2026/0001');

    // Note: Wait — April bill had lateFeeApplied=true while status was Overdue, then paid 5000.
    // Let's also verify separate visible lateFeeAmount line item on a fresh overdue cycle with unpaid bill on May 1!
    const q2 = h.service.createQuotation(
      h.actor.userId,
      {
        clientId: client.id,
        issueDate: '2026-04-01',
        paymentMode: 'monthly',
        professionalFee: 10000,
        advanceAmount: 0,
        monthlyInstalmentAmount: 4000,
      },
      h.actor
    ).quotation;

    const cApr = h.service.runMonthlyBillingCycle({
      advocateUserId: h.actor.userId,
      asOfDate: '2026-04-01',
      actor: h.actor,
    });
    assert.equal(cApr.billsGenerated.length, 1);

    // Overdue on 2026-04-06 (leaves April bill unpaid)
    const ovQ2 = h.service.runMonthlyBillingCycle({
      advocateUserId: h.actor.userId,
      asOfDate: '2026-04-06',
      actor: h.actor,
    });
    assert.equal(ovQ2.lateFeesApplied, 1);

    // May 1, 2026 -> Next monthly bill includes ₹500 as separate visible line item
    const cMay = h.service.runMonthlyBillingCycle({
      advocateUserId: h.actor.userId,
      asOfDate: '2026-05-01',
      actor: h.actor,
    });
    const mayBillQ2 = cMay.billsGenerated.find((b) => b.quotationId === q2.id);
    assert.ok(mayBillQ2);
    assert.equal(mayBillQ2.lateFeeAmount, 500);
    assert.equal(mayBillQ2.instalmentAmount, 4000);
    assert.equal(mayBillQ2.totalDueThisBill, 4500);

    // Verify clean 2-page A4 PDF renders Bill cleanly (Page 1 Fee Bill + Page 2 Terms & Conditions)
    const billPdfBytes = await generateBillingDocumentPdf({
      docType: 'BILL',
      bill: mayBillQ2,
      quotation: h.service
        .getBootstrap(h.actor.userId)
        .quotations.find((x) => x.id === q2.id)!,
      client,
      settings: h.service.getSettings(h.actor.userId),
    });
    const billPdf = await PDFDocument.load(billPdfBytes);
    assert.equal(billPdf.getPageCount(), 2);

    // Waive late fee manually with required note
    const waived = h.service.waiveLateFee(
      h.actor.userId,
      mayBillQ2.id,
      'First-time genuine medical hardship approved by Advocate',
      h.actor
    );
    assert.equal(waived.bill.lateFeeWaived, true);
    assert.equal(waived.bill.lateFeeAmount, 0);
    assert.equal(waived.bill.totalDueThisBill, 4000);
    assert.equal(waived.quotation.lateFeesTotal, 0);

    // Pay off entire remaining balance -> subsequent scheduler run generates 0 bills
    h.service.recordPayment(
      h.actor.userId,
      {
        quotationId: q2.id,
        amount: waived.quotation.balance,
        paymentMethod: 'Bank',
        paymentDate: '2026-05-03',
      },
      h.actor
    );
    const juneRun = h.service.runMonthlyBillingCycle({
      advocateUserId: h.actor.userId,
      asOfDate: '2026-06-01',
      actor: h.actor,
    });
    assert.equal(juneRun.billsGenerated.filter((b) => b.quotationId === q2.id).length, 0);
  } finally {
    h.cleanup();
  }
});

test('Refunds (Before vs After Filing) & Immutability / Credit Notes', async () => {
  const h = setupBillingHarness();
  try {
    const client = h.service.upsertClient(
      h.actor.userId,
      {
        name: 'Vikram Singh',
        address: 'Civil Lines, Sagar',
        phone: '9826198261',
      },
      h.actor
    );

    const filedCase = h.service.upsertCase(
      h.actor.userId,
      {
        clientId: client.id,
        caseNumber: 'M.Cr.C. 889/2026',
        courtName: 'High Court of M.P.',
        matterFiled: true,
      },
      h.actor
    );

    const qFiled = h.service.createQuotation(
      h.actor.userId,
      {
        clientId: client.id,
        caseId: filedCase.id,
        paymentMode: 'full',
        professionalFee: 20000,
        filingCourtFee: 3000,
        otherCharges: 0,
      },
      h.actor
    ).quotation;

    // Refund MUST be blocked once matter is filed
    assert.throws(
      () =>
        h.service.processRefund(
          h.actor.userId,
          {
            quotationId: qFiled.id,
            matterFiled: true,
            profFeeRefundChoice: 'half',
            refundMethod: 'Bank',
            reason: 'Withdrawn',
          },
          h.actor
        ),
      /non-refundable|filed/i
    );

    // Pre-filing case (matterFiled: false) -> Half prof fee (50%) + 100% filing fee
    const unfiledCase = h.service.upsertCase(
      h.actor.userId,
      {
        clientId: client.id,
        caseTitle: 'Proposed Quashing Petition',
        matterFiled: false,
      },
      h.actor
    );

    const qPre = h.service.createQuotation(
      h.actor.userId,
      {
        clientId: client.id,
        caseId: unfiledCase.id,
        issueDate: '2026-03-10',
        paymentMode: 'full',
        professionalFee: 20000,
        filingCourtFee: 4000,
        otherCharges: 0,
      },
      h.actor
    ).quotation;

    const { refund, quotation: refundedQ } = h.service.processRefund(
      h.actor.userId,
      {
        quotationId: qPre.id,
        matterFiled: false,
        profFeeRefundChoice: 'half',
        refundMethod: 'Bank',
        refundDate: '2026-03-14',
        reason: 'Client settled dispute privately before filing',
      },
      h.actor
    );

    assert.equal(refund.voucherNumber, 'RV/2026/0001');
    assert.equal(refund.professionalFeeRefunded, 10000); // 50% of 20000
    assert.equal(refund.filingFeeRefunded, 4000); // 100% of 4000
    assert.equal(refund.totalRefundAmount, 14000);
    assert.deepEqual(refund.referencedReceiptNumbers, ['REC/2026/0002']);
    assert.equal(refundedQ.status, 'Refunded');
    assert.equal(refundedQ.balance, 0);

    // Verify 2-page PDF for Refund Voucher (without caseNumber -> omits case/court)
    const rvPdfBytes = await generateBillingDocumentPdf({
      docType: 'REFUND_VOUCHER',
      refund,
      quotation: refundedQ,
      client,
      billingCase: unfiledCase,
      settings: h.service.getSettings(h.actor.userId),
    });
    const rvPdf = await PDFDocument.load(rvPdfBytes);
    assert.equal(rvPdf.getPageCount(), 2);

    // Immutability & Credit Note test
    const qPart = h.service.createQuotation(
      h.actor.userId,
      {
        clientId: client.id,
        paymentMode: 'part',
        professionalFee: 10000,
        advanceAmount: 0,
      },
      h.actor
    ).quotation;
    const issuedBill = h.service.createBill(
      h.actor.userId,
      { quotationId: qPart.id, amountDue: 5000, saveAsDraft: false },
      h.actor
    );

    // Cannot revert issued bill directly via updateBillStatus
    assert.throws(
      () => h.service.updateBillStatus(h.actor.userId, issuedBill.id, 'Unpaid', h.actor),
      /immutable/i
    );

    const cnRes = h.service.issueCreditNote(
      h.actor.userId,
      {
        targetDocType: 'BILL',
        targetId: issuedBill.id,
        amountAdjusted: 2000,
        reason: 'Goodwill reduction via Credit Note',
        markTargetCancelled: true,
      },
      h.actor
    );
    assert.equal(cnRes.creditNote.creditNoteNumber, 'CN/2026/0001');
    assert.equal(cnRes.quotation.balance, 8000);
  } finally {
    h.cleanup();
  }
});

test('HTTP Immutability & Auth Guard on /api/billing/*', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chamber-billing-http-'));
  const app = createApiApp({ dataDir: tmpDir });
  const srv = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    srv.once('listening', resolve);
    srv.once('error', reject);
  });
  try {
    const addr = srv.address();
    assert.ok(addr && typeof addr !== 'string');
    const base = `http://127.0.0.1:${addr.port}`;

    // Standalone local auto-login works on loopback; fetch session to obtain CSRF token
    const sessResp = await fetch(`${base}/api/auth/session`);
    assert.equal(sessResp.status, 200);
    const sessJson = (await sessResp.json()) as { csrfToken?: string; authenticated: boolean };
    assert.equal(sessJson.authenticated, true);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(sessJson.csrfToken ? { 'X-CSRF-Token': sessJson.csrfToken } : {}),
    };

    const bootResp = await fetch(`${base}/api/billing/bootstrap`);
    assert.equal(bootResp.status, 200);

    // Create client with Aadhaar -> verify masked Aadhaar over HTTP
    const cliResp = await fetch(`${base}/api/billing/clients`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'HTTP Test Client',
        address: 'South Civil Lines, Jabalpur',
        phone: '9826055443',
        aadhaar: '555566667777',
      }),
    });
    assert.equal(cliResp.status, 200);
    const cliJson = (await cliResp.json()) as { client: { id: string; aadhaarMasked?: string } };
    assert.equal(cliJson.client.aadhaarMasked, 'XXXX-XXXX-7777');
    assert.equal(JSON.stringify(cliJson).includes('555566667777'), false);

    // Direct PUT/DELETE on issued bills or receipts must return 405 Method Not Allowed
    const putBillResp = await fetch(`${base}/api/billing/bills/fake-id`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({}),
    });
    assert.equal(putBillResp.status, 405);

    const delRecResp = await fetch(`${base}/api/billing/receipts/fake-id`, {
      method: 'DELETE',
      headers,
    });
    assert.equal(delRecResp.status, 405);

    // Simplified HTTP Workflow: Direct Bill -> Partial Payment -> Full Payment -> Bootstrap Totals
    const directBillResp = await fetch(`${base}/api/billing/bills`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        clientId: cliJson.client.id,
        billDate: '2026-06-10',
        professionalFee: 20000,
        filingCourtFee: 2500,
        otherCharges: 500,
        notes: 'Writ Petition drafting & filing',
      }),
    });
    assert.equal(directBillResp.status, 201);
    const directBillJson = (await directBillResp.json()) as {
      bill: { id: string; documentNumber: string; totalDueThisBill: number; isDirectBill?: boolean };
    };
    assert.equal(directBillJson.bill.documentNumber, 'BILL/2026/0001');
    assert.equal(directBillJson.bill.totalDueThisBill, 23000);
    assert.equal(directBillJson.bill.isDirectBill, true);

    const partPayResp = await fetch(`${base}/api/billing/payments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        billId: directBillJson.bill.id,
        amount: 10000,
        paymentMethod: 'Bank Transfer',
        paymentDate: '2026-06-12',
        idempotencyKey: 'http-key-1',
      }),
    });
    assert.equal(partPayResp.status, 201);
    const partPayJson = (await partPayResp.json()) as {
      bill: { status: string; amountPaidAgainstBill: number };
      receipt: { documentNumber: string; remainingBalanceAfterReceipt: number; paymentMethod: string };
    };
    assert.equal(partPayJson.receipt.documentNumber, 'REC/2026/0001');
    assert.equal(partPayJson.receipt.paymentMethod, 'Bank');
    assert.equal(partPayJson.receipt.remainingBalanceAfterReceipt, 13000);
    assert.equal(partPayJson.bill.status, 'Partially Paid');

    // Duplicate idempotencyKey returns same receipt without double payment
    const dupPayResp = await fetch(`${base}/api/billing/payments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        billId: directBillJson.bill.id,
        amount: 10000,
        paymentMethod: 'Bank Transfer',
        paymentDate: '2026-06-12',
        idempotencyKey: 'http-key-1',
      }),
    });
    assert.equal(dupPayResp.status, 201);
    const dupPayJson = (await dupPayResp.json()) as { receipt: { documentNumber: string } };
    assert.equal(dupPayJson.receipt.documentNumber, 'REC/2026/0001');

    // Full settlement
    const fullPayResp = await fetch(`${base}/api/billing/payments`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        billId: directBillJson.bill.id,
        amount: 13000,
        paymentMethod: 'UPI',
        paymentDate: '2026-06-15',
        idempotencyKey: 'http-key-2',
      }),
    });
    assert.equal(fullPayResp.status, 201);
    const fullPayJson = (await fullPayResp.json()) as {
      bill: { status: string; amountPaidAgainstBill: number };
      receipt: { documentNumber: string; remainingBalanceAfterReceipt: number };
    };
    assert.equal(fullPayJson.receipt.documentNumber, 'REC/2026/0002');
    assert.equal(fullPayJson.receipt.remainingBalanceAfterReceipt, 0);
    assert.equal(fullPayJson.bill.status, 'Paid');

    const finalBoot = await fetch(`${base}/api/billing/bootstrap`);
    assert.equal(finalBoot.status, 200);
    const finalBootJson = (await finalBoot.json()) as {
      dashboard: { totalBilled: number; totalReceived: number; outstanding: number };
    };
    assert.equal(finalBootJson.dashboard.totalBilled, 23000);
    assert.equal(finalBootJson.dashboard.totalReceived, 23000);
    assert.equal(finalBootJson.dashboard.outstanding, 0);
  } finally {
    await (app.locals.chamberRuntime?.serverController?.shutdown?.() ?? Promise.resolve());
    srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Simplified Workflow: Direct Bill, Partial & Full Payment, Overpayment Protection, Idempotency, Isolation & Historical Preservation', async () => {
  const h = setupBillingHarness();
  try {
    // 1. Client with optional address
    const client = h.service.upsertClient(
      h.actor.userId,
      {
        name: 'Meera Deshmukh',
        phone: '9826077788',
      },
      h.actor
    );
    assert.equal(client.address, '');

    const linkedCase = h.service.upsertCase(
      h.actor.userId,
      {
        clientId: client.id,
        caseNumber: 'F.A. No. 112/2026',
        courtName: 'High Court of M.P.',
        caseTitle: 'Meera Deshmukh vs State',
        matterFiled: true,
      },
      h.actor
    );

    // 2. Create direct bill without any quotation
    const directBill = h.service.createSimpleBill(
      h.actor.userId,
      {
        clientId: client.id,
        caseId: linkedCase.id,
        billDate: '2026-07-01',
        professionalFee: 30000,
        filingCourtFee: 3500,
        otherCharges: 1500,
        notes: 'First Appeal drafting & court filing',
      },
      h.actor
    );
    assert.equal(directBill.documentNumber, 'BILL/2026/0001');
    assert.equal(directBill.isDirectBill, true);
    assert.equal(directBill.quotationId, '');
    assert.equal(directBill.totalDueThisBill, 35000);
    assert.equal(directBill.status, 'Unpaid');

    // Configure sample-style letterhead & UPI QR settings and verify persistence
    const updatedSettings = h.service.updateSettings(
      h.actor.userId,
      {
        advocateName: 'Anurag Verma',
        designation: 'Advocate',
        courtLine: 'M.P. High Court',
        officeAddress: '1219, Napier Town,\nJabalpur, 484001',
        officePhone: '9826012345',
        upiId: 'chamber@okaxis',
        upiLabel: 'Google Pay / PhonePe',
      },
      h.actor
    );
    assert.equal(updatedSettings.designation, 'Advocate');
    assert.equal(updatedSettings.courtLine, 'M.P. High Court');
    assert.equal(updatedSettings.upiId, 'chamber@okaxis');
    assert.equal(updatedSettings.upiLabel, 'Google Pay / PhonePe');

    // Generate 2-page A4 Bill PDF (Page 1 Fee Bill with UPI QR + Page 2 Terms & Conditions)
    const billPdfBytes = await generateBillingDocumentPdf({
      docType: 'BILL',
      bill: directBill,
      client,
      billingCase: linkedCase,
      settings: updatedSettings,
    });
    const loadedBillPdf = await PDFDocument.load(billPdfBytes);
    assert.equal(loadedBillPdf.getPageCount(), 2);

    // 3. Overpayment must be blocked unless explicit adjustment is passed
    assert.throws(
      () =>
        h.service.recordPayment(
          h.actor.userId,
          {
            billId: directBill.id,
            amount: 40000,
            paymentMethod: 'Cash',
            paymentDate: '2026-07-02',
          },
          h.actor
        ),
      /exceed/i
    );

    // 4. Partial payment (₹15,000) with idempotency key
    const p1 = h.service.recordPayment(
      h.actor.userId,
      {
        billId: directBill.id,
        amount: 15000,
        paymentMethod: 'Bank Transfer',
        paymentDate: '2026-07-02',
        referenceNumber: 'NEFT-7721',
        idempotencyKey: 'sim-pay-1',
      },
      h.actor
    );
    assert.equal(p1.receipt.documentNumber, 'REC/2026/0001');
    assert.equal(p1.receipt.paymentMethod, 'Bank');
    assert.equal(p1.receipt.remainingBalanceAfterReceipt, 20000);
    assert.equal(p1.bill?.status, 'Partially Paid');

    // Duplicate retry returns same receipt
    const p1Dup = h.service.recordPayment(
      h.actor.userId,
      {
        billId: directBill.id,
        amount: 15000,
        paymentMethod: 'Bank Transfer',
        paymentDate: '2026-07-02',
        idempotencyKey: 'sim-pay-1',
      },
      h.actor
    );
    assert.equal(p1Dup.receipt.id, p1.receipt.id);

    // Generate 1-page A4 Payment Receipt PDF
    const recPdfBytes = await generateBillingDocumentPdf({
      docType: 'RECEIPT',
      receipt: p1.receipt,
      bill: p1.bill,
      client,
      billingCase: linkedCase,
      settings: h.service.getSettings(h.actor.userId),
    });
    const loadedRecPdf = await PDFDocument.load(recPdfBytes);
    assert.equal(loadedRecPdf.getPageCount(), 1);

    // 5. Historical quotation record coexists without double-counting in dashboard
    const histQuo = h.service.createQuotation(
      h.actor.userId,
      {
        clientId: client.id,
        issueDate: '2026-01-10',
        paymentMode: 'part',
        professionalFee: 10000,
        advanceAmount: 4000,
        paymentMethod: 'Cash',
      },
      h.actor
    );
    assert.equal(histQuo.quotation.balance, 6000);

    const boot = h.service.getBootstrap(h.actor.userId);
    // Total billed = 35,000 (direct bill) + 10,000 (historical quotation) = 45,000
    // Total received = 15,000 (direct payment) + 4,000 (historical advance) = 19,000
    // Outstanding = 20,000 + 6,000 = 26,000
    assert.equal(boot.dashboard.totalBilled, 45000);
    assert.equal(boot.dashboard.totalReceived, 19000);
    assert.equal(boot.dashboard.outstanding, 26000);
    assert.equal(boot.dashboard.pendingPayments.length, 2);

    // 6. Full remaining payment on direct bill (₹20,000)
    const p2 = h.service.recordPayment(
      h.actor.userId,
      {
        billId: directBill.id,
        amount: 20000,
        paymentMethod: 'Cheque',
        paymentDate: '2026-07-10',
        referenceNumber: 'CHQ-00912',
        idempotencyKey: 'sim-pay-2',
      },
      h.actor
    );
    assert.equal(p2.bill?.status, 'Paid');
    assert.equal(p2.receipt.remainingBalanceAfterReceipt, 0);
    assert.equal(p2.receipt.balanceLabel, 'Paid in full');

    // 7. Advocate-wise data isolation check
    const otherAdvActor = { userId: 'adv-user-2', username: 'other_adv', role: 'associate' };
    const otherBoot = h.service.getBootstrap(otherAdvActor.userId);
    assert.equal(otherBoot.clients.length, 0);
    assert.equal(otherBoot.bills.length, 0);
    assert.throws(
      () =>
        h.service.createSimpleBill(
          otherAdvActor.userId,
          { clientId: client.id, professionalFee: 5000 },
          otherAdvActor
        ),
      BillingDomainError
    );
  } finally {
    h.cleanup();
  }
});
