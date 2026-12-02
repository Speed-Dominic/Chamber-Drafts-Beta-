// Isolated TypeScript definitions for the Chamber Billing Module.
// Kept strictly separate from High Court, District Courts, and Petty data models.

export type BillingDocType = 'QUOTATION' | 'BILL' | 'RECEIPT' | 'REFUND_VOUCHER' | 'CREDIT_NOTE';

export type BillingPaymentMode = 'full' | 'part' | 'monthly';

export type BillingPaymentMethod = 'Cash' | 'UPI' | 'Cheque' | 'Bank';

export type BillingQuotationStatus =
  | 'Draft'
  | 'Issued'
  | 'Partially Paid'
  | 'Fully Paid'
  | 'Refunded'
  | 'Cancelled';

export type BillingBillStatus =
  | 'Draft'
  | 'Sent'
  | 'Unpaid'
  | 'Partially Paid'
  | 'Paid'
  | 'Overdue'
  | 'Cancelled';

export type BillingLedgerEntryType =
  | 'quotation'
  | 'bill'
  | 'receipt'
  | 'late_fee'
  | 'late_fee_waiver'
  | 'refund'
  | 'credit_note';

export interface BillingFeeBreakdown {
  professionalFee: number;
  filingCourtFee: number;
  otherCharges: number;
  total: number;
}

export interface BillingClient {
  id: string;
  advocateUserId: string;
  name: string;
  address: string;
  phone: string; // Strictly validated 10 digits
  email?: string;
  aadhaarMasked?: string; // Always masked as XXXX-XXXX-1234; plain digits never returned
  hasAadhaar: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BillingCase {
  id: string;
  advocateUserId: string;
  clientId: string;
  caseNumber?: string;
  courtName?: string; // Shown whenever caseNumber is present
  caseTitle?: string;
  matterFiled: boolean;
  linkedCaseMatterId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BillingQuotation {
  id: string;
  documentNumber: string; // e.g. QUO/2026/0001
  advocateUserId: string;
  clientId: string;
  caseId?: string;
  issueDate: string; // YYYY-MM-DD
  paymentMode: BillingPaymentMode;
  feeBreakdown: BillingFeeBreakdown;
  advanceAmount: number;
  monthlyInstalmentAmount: number;
  monthlyBillingDay: number; // Always 1 for monthly schedule
  totalPaid: number;
  lateFeesTotal: number;
  refundedTotal: number;
  balance: number;
  status: BillingQuotationStatus;
  cancellationNote?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BillingBill {
  id: string;
  documentNumber: string; // e.g. BILL/2026/0001
  advocateUserId: string;
  clientId: string;
  caseId?: string;
  quotationId: string; // Empty string '' for direct bills created in simplified workflow
  isDirectBill?: boolean;
  feeBreakdown?: BillingFeeBreakdown;
  billingMonth?: string; // YYYY-MM for legacy monthly auto-bills
  isAutoMonthly: boolean;
  billDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  instalmentAmount: number;
  lateFeeAmount: number; // Legacy overdue line item when present on historical bills
  lateFeeSourceBillId?: string;
  lateFeeApplied: boolean;
  lateFeeWaived: boolean;
  lateFeeWaiverNote?: string;
  quotationTotalSnapshot: number;
  paidSoFarSnapshot: number;
  balanceBeforeBill: number;
  totalDueThisBill: number;
  amountPaidAgainstBill: number;
  status: BillingBillStatus;
  issuedAt?: string;
  cancellationNote?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BillingReceipt {
  id: string;
  documentNumber: string; // e.g. REC/2026/0001
  advocateUserId: string;
  clientId: string;
  caseId?: string;
  quotationId?: string;
  billId?: string;
  referencedDocNumber: string; // BILL/... or QUO/...
  receiptKind: 'full' | 'advance' | 'instalment' | 'bill_settlement';
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: BillingPaymentMethod;
  referenceNumber?: string;
  feeBreakdown: BillingFeeBreakdown;
  amountReceived: number;
  amountInWords: string;
  quotationTotalSnapshot: number;
  totalPaidAfterReceipt: number;
  remainingBalanceAfterReceipt: number;
  balanceLabel: 'Paid in full' | 'Nil balance' | 'Balance due';
  immutable: true;
  cancelled?: boolean;
  cancellationNote?: string;
  notes?: string;
  createdAt: string;
}

export interface BillingPayment {
  id: string;
  advocateUserId: string;
  clientId: string;
  caseId?: string;
  quotationId?: string;
  billId?: string;
  receiptId: string;
  idempotencyKey?: string;
  amount: number;
  paymentMethod: BillingPaymentMethod;
  referenceNumber?: string;
  paymentDate: string;
  recordedByUserId: string;
  createdAt: string;
}

export interface BillingLedgerEntry {
  id: string;
  advocateUserId: string;
  clientId: string;
  caseId?: string;
  quotationId?: string;
  billId?: string;
  receiptId?: string;
  refundId?: string;
  creditNoteId?: string;
  entryDate: string; // YYYY-MM-DD
  entryType: BillingLedgerEntryType;
  documentNumber: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
  createdBy: string;
  createdAt: string;
}

export interface BillingRefund {
  id: string;
  voucherNumber: string; // e.g. RV/2026/0001
  advocateUserId: string;
  clientId: string;
  caseId?: string;
  quotationId: string;
  matterFiledAtRefund: false;
  profFeeRefundChoice: 'full' | 'half';
  professionalFeePaid: number;
  professionalFeeRefunded: number;
  filingFeePaid: number;
  filingFeeRefunded: number; // Always 100% of filing/court fees paid
  totalRefundAmount: number;
  amountInWords: string;
  referencedReceiptIds: string[];
  referencedReceiptNumbers: string[];
  refundMethod: BillingPaymentMethod;
  refundDate: string;
  reason: string;
  processedBy: string;
  createdAt: string;
}

export interface BillingCreditNote {
  id: string;
  creditNoteNumber: string; // e.g. CN/2026/0001
  advocateUserId: string;
  clientId: string;
  caseId?: string;
  quotationId?: string;
  billId?: string;
  receiptId?: string;
  targetDocType: 'BILL' | 'RECEIPT' | 'QUOTATION';
  targetDocNumber: string;
  amountAdjusted: number;
  reason: string;
  createdBy: string;
  createdAt: string;
}

export interface BillingSettings {
  advocateUserId: string;
  officeName: string;
  advocateName: string;
  designation?: string;
  courtLine?: string;
  enrollmentNo: string;
  officeAddress: string;
  officePhone: string;
  upiId?: string;
  upiLabel?: string;
  upiQrDataUrl?: string;
  officeLogoDataUrl?: string;
  signatureDataUrl?: string;
  defaultDueDays: number;
  monthlyPaymentDeadlineDay: number;
  lateFeeAmount: number;
  numberPrefixQuotation: string;
  numberPrefixBill: string;
  numberPrefixReceipt: string;
  termsClauses: string[];
  updatedAt: string;
}

export interface BillingDashboardPendingItem {
  billId?: string;
  quotationId?: string;
  documentNumber: string;
  clientId: string;
  clientName: string;
  phone: string;
  date: string;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: string;
}

export interface BillingDashboardSummary {
  totalBilled: number;
  totalQuoted: number;
  totalReceived: number;
  totalRefunded: number;
  outstanding: number;
  overdueCount: number;
  overdueClients: Array<{
    clientId: string;
    clientName: string;
    phone: string;
    overdueAmount: number;
    oldestDueDate: string;
    billNumbers: string[];
  }>;
  upcomingDues: Array<{
    billId: string;
    billNumber: string;
    clientId: string;
    clientName: string;
    dueDate: string;
    amountDue: number;
    status: BillingBillStatus;
  }>;
  pendingPayments: BillingDashboardPendingItem[];
}

export interface BillingBootstrapResponse {
  clients: BillingClient[];
  cases: BillingCase[];
  quotations: BillingQuotation[];
  bills: BillingBill[];
  receipts: BillingReceipt[];
  payments: BillingPayment[];
  ledger: BillingLedgerEntry[];
  refunds: BillingRefund[];
  creditNotes: BillingCreditNote[];
  settings: BillingSettings;
  dashboard: BillingDashboardSummary;
}
