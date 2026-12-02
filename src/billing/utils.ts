import type { BillingFeeBreakdown, BillingQuotation } from './types';

export const DEFAULT_BILLING_TERMS_CLAUSES: string[] = [
  '1. Payment Acknowledgment and Non-Refundability:\n• Upon receipt of payment, whether in full or as an advance, the client acknowledges and agrees that the transferred amount represents fees for professional services rendered or to be rendered.\n• It is explicitly understood and agreed that any amount transferred as payment towards this fee bill shall not be subject to refund under any circumstances. This policy is in place due to the professional commitment and resources allocated upon commencement of legal services.',
  '2. Fee Bill Validity and Disputes:\n• This fee bill, including the terms and conditions herein, shall be deemed accepted upon receipt of payment or commencement of legal services, whichever occurs first.\n• Any disputes regarding the fee bill or these terms and conditions must be communicated in writing within seven (7) days of receipt of the bill. Failure to do so shall constitute acceptance of the bill in its entirety.',
  '3. Professional Services and Scope:\n• This fee bill pertains to the specific legal services as detailed within the provided invoice.\n• Any additional legal services requested by the client, beyond the scope of those outlined in the invoice, will be subject to a separate fee agreement.',
  '4. Confidentiality:\n• All financial transactions and related information shall be kept confidential, in accordance with professional ethical standards.',
  '5. Right to withhold services:\n• In the event of non-payment of the fee bill, the advocate has the right to withhold services until the payment has been made.',
];

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeDigits(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

export function validateIndianPhone(raw: string): { valid: boolean; digits: string; error?: string } {
  let digits = normalizeDigits(raw);
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (!/^\d{10}$/.test(digits)) {
    return { valid: false, digits, error: 'Phone number must be exactly 10 digits.' };
  }
  return { valid: true, digits };
}

export function validateOptionalAadhaar(
  raw?: string
): { valid: boolean; digits: string; masked?: string; error?: string } {
  const digits = normalizeDigits(raw || '');
  if (!digits) {
    return { valid: true, digits: '' };
  }
  if (!/^\d{12}$/.test(digits)) {
    return { valid: false, digits, error: 'Aadhaar number must be exactly 12 digits when provided.' };
  }
  return {
    valid: true,
    digits,
    masked: `XXXX-XXXX-${digits.slice(-4)}`,
  };
}

export function formatINR(amount: number, includeDecimals = false): string {
  const val = roundCurrency(amount);
  const abs = Math.abs(val);
  const hasFraction = Math.abs(abs - Math.round(abs)) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: includeDecimals || hasFraction ? 2 : 0,
    maximumFractionDigits: includeDecimals || hasFraction ? 2 : 0,
  }).format(abs);
  return val < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitWords(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rest > 0) parts.push(twoDigitWords(rest));
  return parts.join(' ');
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  let n = Math.floor(Math.abs(num));
  const parts: string[] = [];

  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  if (crore > 0) {
    parts.push(`${integerToIndianWords(crore)} Crore`);
  }

  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  if (lakh > 0) {
    parts.push(`${twoDigitWords(lakh)} Lakh`);
  }

  const thousand = Math.floor(n / 1_000);
  n %= 1_000;
  if (thousand > 0) {
    parts.push(`${twoDigitWords(thousand)} Thousand`);
  }

  if (n > 0) {
    parts.push(threeDigitWords(n));
  }

  return parts.join(' ').trim();
}

export function amountToIndianWords(amount: number): string {
  const rounded = roundCurrency(Math.max(0, amount));
  const rupees = Math.floor(rounded);
  const paise = Math.round((rounded - rupees) * 100);

  const rupeeWords = `Rupees ${integerToIndianWords(rupees)}`;
  if (paise > 0) {
    return `${rupeeWords} and ${twoDigitWords(paise)} Paise Only`;
  }
  return `${rupeeWords} Only`;
}

export function computeFeeBreakdown(input: {
  professionalFee?: number;
  filingCourtFee?: number;
  otherCharges?: number;
}): BillingFeeBreakdown {
  const professionalFee = roundCurrency(Math.max(0, Number(input.professionalFee) || 0));
  const filingCourtFee = roundCurrency(Math.max(0, Number(input.filingCourtFee) || 0));
  const otherCharges = roundCurrency(Math.max(0, Number(input.otherCharges) || 0));
  const total = roundCurrency(professionalFee + filingCourtFee + otherCharges);
  return { professionalFee, filingCourtFee, otherCharges, total };
}

export function allocatePaymentBreakdown(
  feeBreakdown: BillingFeeBreakdown,
  amountReceived: number
): BillingFeeBreakdown {
  const totalQuote = Math.max(0, feeBreakdown.total);
  const cleanAmt = roundCurrency(Math.max(0, amountReceived));
  if (totalQuote <= 0 || cleanAmt <= 0) {
    return { professionalFee: 0, filingCourtFee: 0, otherCharges: 0, total: cleanAmt };
  }
  const ratio = Math.min(1, cleanAmt / totalQuote);
  const filingCourtFee = roundCurrency(feeBreakdown.filingCourtFee * ratio);
  const otherCharges = roundCurrency(feeBreakdown.otherCharges * ratio);
  const professionalFee = roundCurrency(Math.max(0, cleanAmt - filingCourtFee - otherCharges));
  return {
    professionalFee,
    filingCourtFee,
    otherCharges,
    total: cleanAmt,
  };
}

export function computePreFilingRefundBreakdown(
  quotation: BillingQuotation,
  profFeeRefundChoice: 'full' | 'half'
): {
  professionalFeePaid: number;
  professionalFeeRefunded: number;
  filingFeePaid: number;
  filingFeeRefunded: number;
  totalRefundAmount: number;
} {
  const quoteTotal = Math.max(0, quotation.feeBreakdown.total);
  const paidEligible = roundCurrency(Math.min(quoteTotal, Math.max(0, quotation.totalPaid)));

  if (quoteTotal <= 0 || paidEligible <= 0) {
    return {
      professionalFeePaid: 0,
      professionalFeeRefunded: 0,
      filingFeePaid: 0,
      filingFeeRefunded: 0,
      totalRefundAmount: 0,
    };
  }

  // Filing / court fees paid are refunded 100%; allocate up to filingCourtFee first/proportionally
  // When full payment was made, exact 100% of filingCourtFee & 100% of professionalFee were paid.
  // When partial payment was made, allocate proportionally across fee components cleanly.
  const ratio = Math.min(1, paidEligible / quoteTotal);
  const filingFeePaid = roundCurrency(quotation.feeBreakdown.filingCourtFee * ratio);
  const professionalFeePaid = roundCurrency(quotation.feeBreakdown.professionalFee * ratio);

  const filingFeeRefunded = filingFeePaid; // Always 100% refunded
  const professionalFeeRefunded =
    profFeeRefundChoice === 'full'
      ? professionalFeePaid
      : roundCurrency(professionalFeePaid * 0.5);

  return {
    professionalFeePaid,
    professionalFeeRefunded,
    filingFeePaid,
    filingFeeRefunded,
    totalRefundAmount: roundCurrency(professionalFeeRefunded + filingFeeRefunded),
  };
}

export function addDaysIsoDate(isoDate: string, days: number): string {
  const base = isoDate ? new Date(`${isoDate.slice(0, 10)}T00:00:00Z`) : new Date();
  if (Number.isNaN(base.getTime())) return new Date().toISOString().slice(0, 10);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function buildMonthlyDueDate(billingMonth: string, deadlineDay: number): string {
  const [yStr, mStr] = billingMonth.split('-');
  const year = Number(yStr) || new Date().getUTCFullYear();
  const month = Number(mStr) || new Date().getUTCMonth() + 1;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const clampedDay = Math.max(1, Math.min(maxDay, Math.round(deadlineDay) || 5));
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function formatIsoDateDisplay(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatDotDateDisplay(isoDate: string): string {
  if (!isoDate) return '';
  const m = isoDate.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

export function formatPaymentMethodLabel(method: string): string {
  if (method === 'Bank') return 'Bank Transfer';
  return method || 'UPI';
}

export function buildUpiPayUri(params: {
  upiId?: string;
  payeeName: string;
  amount?: number;
  note?: string;
}): string | null {
  const raw = String(params.upiId || '').trim();
  if (!raw) return null;
  const pa = raw.includes('@') ? raw : `${raw.replace(/[^\dA-Za-z._-]/g, '')}@upi`;
  if (!pa || pa.startsWith('@')) return null;
  const query = new URLSearchParams({
    pa,
    pn: params.payeeName || 'Advocate',
    cu: 'INR',
  });
  if (params.amount && params.amount > 0) {
    query.set('am', String(roundCurrency(params.amount)));
  }
  if (params.note) {
    query.set('tn', params.note.slice(0, 50));
  }
  return `upi://pay?${query.toString()}`;
}

