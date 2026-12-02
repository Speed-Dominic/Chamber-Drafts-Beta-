import { getCurrentCsrfToken } from '../services/aiClient';
import type {
  BillingBill,
  BillingBootstrapResponse,
  BillingCase,
  BillingClient,
  BillingCreditNote,
  BillingPaymentMethod,
  BillingPaymentMode,
  BillingQuotation,
  BillingReceipt,
  BillingRefund,
  BillingSettings,
} from './types';

async function billingRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  const csrf = getCurrentCsrfToken();
  if (csrf && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    headers['X-CSRF-Token'] = csrf;
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = { error: text || `Request failed (${res.status})` };
  }

  if (!res.ok) {
    throw new Error(String(json.error || `Billing request failed (${res.status})`));
  }

  return json as T;
}

export async function fetchBillingBootstrap(asOfDate?: string): Promise<BillingBootstrapResponse> {
  const qs = asOfDate ? `?asOfDate=${encodeURIComponent(asOfDate)}` : '';
  return billingRequest<BillingBootstrapResponse>(`/api/billing/bootstrap${qs}`);
}

export async function saveBillingClient(payload: {
  id?: string;
  name: string;
  address?: string;
  phone: string;
  email?: string;
  aadhaar?: string;
  clearAadhaar?: boolean;
}): Promise<BillingClient> {
  const res = await billingRequest<{ client: BillingClient }>('/api/billing/clients', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.client;
}

export async function saveBillingCase(payload: {
  id?: string;
  clientId: string;
  caseNumber?: string;
  courtName?: string;
  caseTitle?: string;
  matterFiled?: boolean;
  linkedCaseMatterId?: string;
}): Promise<BillingCase> {
  const res = await billingRequest<{ billingCase: BillingCase }>('/api/billing/cases', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.billingCase;
}

export async function createBillingQuotation(payload: {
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
}): Promise<{ quotation: BillingQuotation; receipt?: BillingReceipt }> {
  return billingRequest('/api/billing/quotations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createDirectBillingBill(payload: {
  clientId: string;
  caseId?: string;
  billDate?: string;
  professionalFee: number;
  filingCourtFee?: number;
  otherCharges?: number;
  notes?: string;
}): Promise<BillingBill> {
  const res = await billingRequest<{ bill: BillingBill }>('/api/billing/bills', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.bill;
}

export async function createBillingBill(payload: {
  quotationId: string;
  billDate?: string;
  dueDate?: string;
  amountDue?: number;
  saveAsDraft?: boolean;
  notes?: string;
}): Promise<BillingBill> {
  const res = await billingRequest<{ bill: BillingBill }>('/api/billing/bills', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.bill;
}

export async function updateBillingBillStatus(
  billId: string,
  status: 'Sent' | 'Unpaid'
): Promise<BillingBill> {
  const res = await billingRequest<{ bill: BillingBill }>(
    `/api/billing/bills/${encodeURIComponent(billId)}/status`,
    {
      method: 'POST',
      body: JSON.stringify({ status }),
    }
  );
  return res.bill;
}

export async function waiveBillingLateFee(
  billId: string,
  note: string
): Promise<{ bill: BillingBill; quotation: BillingQuotation }> {
  return billingRequest(`/api/billing/bills/${encodeURIComponent(billId)}/waive-late-fee`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
}

export async function recordBillingPayment(payload: {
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
}): Promise<{ quotation?: BillingQuotation; bill?: BillingBill; receipt: BillingReceipt }> {
  return billingRequest('/api/billing/payments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function issueBillingCreditNote(payload: {
  targetDocType: 'BILL' | 'RECEIPT' | 'QUOTATION';
  targetId: string;
  amountAdjusted: number;
  reason: string;
  markTargetCancelled?: boolean;
}): Promise<{ creditNote: BillingCreditNote; quotation: BillingQuotation }> {
  return billingRequest('/api/billing/credit-notes', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function processBillingRefund(payload: {
  quotationId: string;
  matterFiled: boolean;
  profFeeRefundChoice: 'full' | 'half';
  refundMethod: BillingPaymentMethod;
  refundDate?: string;
  reason: string;
}): Promise<{ refund: BillingRefund; quotation: BillingQuotation }> {
  return billingRequest('/api/billing/refunds', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function runBillingSchedulerNow(asOfDate?: string): Promise<{
  asOfDate: string;
  overdueMarked: number;
  lateFeesApplied: number;
  billsGenerated: BillingBill[];
}> {
  return billingRequest('/api/billing/scheduler/run', {
    method: 'POST',
    body: JSON.stringify({ asOfDate }),
  });
}

export async function updateBillingSettings(
  patch: Partial<BillingSettings>
): Promise<BillingSettings> {
  const res = await billingRequest<{ settings: BillingSettings }>('/api/billing/settings', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  return res.settings;
}
