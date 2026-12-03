import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  FilePlus2,
  FileText,
  IndianRupee,
  Plus,
  Receipt,
  Search,
  UserPlus,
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
  BillingQuotation,
  BillingReceipt,
  BillingRefund,
  BillingSettings,
} from '../types';
import {
  createDirectBillingBill,
  fetchBillingBootstrap,
  recordBillingPayment,
  saveBillingCase,
  saveBillingClient,
  updateBillingSettings,
} from '../billingApiClient';
import type { BillingPdfPayload } from '../billingPdfGenerator';
import {
  computeFeeBreakdown,
  DEFAULT_BILLING_TERMS_CLAUSES,
  formatINR,
  formatIsoDateDisplay,
  formatPaymentMethodLabel,
  roundCurrency,
  validateIndianPhone,
  validateOptionalAadhaar,
} from '../utils';
import { BillingDocumentPreviewModal } from './BillingDocumentPreviewModal';
import {
  AccentStatCard,
  ChamberHeroBanner,
  SurfaceCard,
} from '../../components/ui/ChamberPrimitives';

interface BillingViewProps {
  cases: CaseMatter[];
  settings: SecuritySettings;
  currentUser: ChamberUser | null;
}

type BillingTab = 'dashboard' | 'documents' | 'clients';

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
  caseTitle?: string;
  amount: number;
  balanceRemaining?: number;
  status: string;
  isLegacy?: boolean;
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

  // Documents search & simple filter
  const [searchQuery, setSearchQuery] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState<'ALL' | 'BILL' | 'RECEIPT' | 'HISTORICAL'>('ALL');

  // Client accounts tab selection
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string>('');
  const [showLegacyForClient, setShowLegacyForClient] = useState(false);

  // Modals
  const [previewPayload, setPreviewPayload] = useState<BillingPdfPayload | null>(null);
  const [showCreateBillModal, setShowCreateBillModal] = useState<{ defaultClientId?: string } | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState<{
    clientId?: string;
    billId?: string;
    quotationId?: string;
  } | null>(null);
  const [showClientModal, setShowClientModal] = useState<BillingClient | 'new' | null>(null);
  const [showChamberDetailsModal, setShowChamberDetailsModal] = useState(false);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const boot = await fetchBillingBootstrap();
      setData(boot);
      setSelectedClientId((prev) => {
        if (prev && boot.clients.some((c) => c.id === prev)) return prev;
        return boot.clients[0]?.id || '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Billing module.');
    } finally {
      setLoading(false);
    }
  }, []);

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

  const hasHistoricalRecords = useMemo(() => {
    if (!data) return false;
    return data.quotations.length > 0 || data.refunds.length > 0 || data.creditNotes.length > 0;
  }, [data]);

  const getClientAccountStats = useCallback(
    (clientId: string) => {
      if (!data) {
        return { totalBilled: 0, totalReceived: 0, outstanding: 0 };
      }
      const clientDirectBills = data.bills.filter(
        (b) => b.clientId === clientId && (!b.quotationId || b.isDirectBill) && b.status !== 'Cancelled' && b.status !== 'Draft'
      );
      const clientQuos = data.quotations.filter(
        (q) => q.clientId === clientId && q.status !== 'Cancelled'
      );

      const directBilled = clientDirectBills.reduce((s, b) => s + b.totalDueThisBill, 0);
      const legacyBilled = clientQuos.reduce(
        (s, q) =>
          s +
          (q.status === 'Refunded'
            ? Math.max(0, q.totalPaid - q.refundedTotal)
            : roundCurrency(q.totalPaid + q.balance)),
        0
      );
      const totalBilled = roundCurrency(directBilled + legacyBilled);

      const clientReceipts = data.receipts.filter((r) => r.clientId === clientId && !r.cancelled);
      const clientRefunds = data.refunds.filter((rv) => rv.clientId === clientId);
      const totalReceived = roundCurrency(
        Math.max(
          0,
          clientReceipts.reduce((s, r) => s + r.amountReceived, 0) -
            clientRefunds.reduce((s, rv) => s + rv.totalRefundAmount, 0)
        )
      );

      const directOutstanding = clientDirectBills.reduce(
        (s, b) => s + Math.max(0, roundCurrency(b.totalDueThisBill - b.amountPaidAgainstBill)),
        0
      );
      const legacyOutstanding = clientQuos.reduce((s, q) => s + Math.max(0, q.balance), 0);
      const outstanding = roundCurrency(directOutstanding + legacyOutstanding);

      return { totalBilled, totalReceived, outstanding };
    },
    [data]
  );

  const unifiedDocs = useMemo<UnifiedDocRow[]>(() => {
    if (!data) return [];
    const rows: UnifiedDocRow[] = [];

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
        caseTitle: bc?.caseTitle,
        amount: b.totalDueThisBill,
        balanceRemaining: Math.max(0, roundCurrency(b.totalDueThisBill - b.amountPaidAgainstBill)),
        status: b.status,
        rawBill: b,
        rawQuotation: b.quotationId ? quotationMap.get(b.quotationId) : undefined,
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
        caseTitle: bc?.caseTitle,
        amount: r.amountReceived,
        balanceRemaining: r.remainingBalanceAfterReceipt,
        status: r.cancelled ? 'Cancelled' : r.balanceLabel,
        rawReceipt: r,
        rawQuotation: r.quotationId ? quotationMap.get(r.quotationId) : undefined,
      });
    }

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
        caseTitle: bc?.caseTitle,
        amount: q.feeBreakdown.total,
        balanceRemaining: q.balance,
        status: q.status,
        isLegacy: true,
        rawQuotation: q,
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
        caseTitle: bc?.caseTitle,
        amount: rv.totalRefundAmount,
        status: 'Refunded',
        isLegacy: true,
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
        caseTitle: bc?.caseTitle,
        amount: cn.amountAdjusted,
        status: 'Issued',
        isLegacy: true,
        rawCreditNote: cn,
        rawQuotation: cn.quotationId ? quotationMap.get(cn.quotationId) : undefined,
      });
    }

    const q = searchQuery.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (docTypeFilter === 'BILL' && row.docType !== 'BILL') return false;
        if (docTypeFilter === 'RECEIPT' && row.docType !== 'RECEIPT') return false;
        if (docTypeFilter === 'HISTORICAL' && !row.isLegacy) return false;
        if (docTypeFilter === 'ALL' && row.isLegacy && !q) return false;
        if (q) {
          const hay = `${row.documentNumber} ${row.clientName} ${row.clientPhone} ${row.caseNumber || ''} ${row.caseTitle || ''} ${row.status}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.documentNumber.localeCompare(a.documentNumber));
  }, [data, clientMap, caseMap, quotationMap, searchQuery, docTypeFilter]);

  const openBillPdf = (bill: BillingBill) => {
    if (!data) return;
    const client = clientMap.get(bill.clientId);
    if (!client) return;
    setPreviewPayload({
      docType: 'BILL',
      bill,
      quotation: bill.quotationId ? quotationMap.get(bill.quotationId) : undefined,
      client,
      billingCase: bill.caseId ? caseMap.get(bill.caseId) : undefined,
      settings: data.settings,
    });
  };

  const openReceiptPdf = (receipt: BillingReceipt) => {
    if (!data) return;
    const client = clientMap.get(receipt.clientId);
    if (!client) return;
    setPreviewPayload({
      docType: 'RECEIPT',
      receipt,
      quotation: receipt.quotationId ? quotationMap.get(receipt.quotationId) : undefined,
      bill: receipt.billId ? billMap.get(receipt.billId) : undefined,
      client,
      billingCase: receipt.caseId ? caseMap.get(receipt.caseId) : undefined,
      settings: data.settings,
    });
  };

  const openDocPreview = (row: UnifiedDocRow) => {
    if (!data) return;
    const client = clientMap.get(row.clientId);
    if (!client) return;
    const billingCase = row.caseId ? caseMap.get(row.caseId) : undefined;
    if (row.docType === 'BILL' && row.rawBill) {
      openBillPdf(row.rawBill);
    } else if (row.docType === 'RECEIPT' && row.rawReceipt) {
      openReceiptPdf(row.rawReceipt);
    } else if (row.docType === 'QUOTATION' && row.rawQuotation) {
      setPreviewPayload({
        docType: 'QUOTATION',
        quotation: row.rawQuotation,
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

  const recentBills = useMemo(() => {
    if (!data) return [];
    return [...data.bills]
      .sort((a, b) => b.billDate.localeCompare(a.billDate) || b.documentNumber.localeCompare(a.documentNumber))
      .slice(0, 6);
  }, [data]);

  const recentPayments = useMemo(() => {
    if (!data) return [];
    return [...data.receipts]
      .filter((r) => !r.cancelled)
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.documentNumber.localeCompare(a.documentNumber))
      .slice(0, 6);
  }, [data]);

  const filteredClients = useMemo(() => {
    if (!data) return [];
    const q = clientSearchQuery.trim().toLowerCase();
    if (!q) return data.clients;
    return data.clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.address || '').toLowerCase().includes(q)
    );
  }, [data, clientSearchQuery]);

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl p-8 text-center text-sm text-slate-500 dark:text-[#A1A1AA]">
        Loading Chamber Billing Module...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl p-6 text-sm text-red-700 dark:text-red-300">
        {error || 'Unable to load Billing module.'}
      </div>
    );
  }

  const selectedClient = selectedClientId ? clientMap.get(selectedClientId) : undefined;
  const selectedClientStats = selectedClient
    ? getClientAccountStats(selectedClient.id)
    : { totalBilled: 0, totalReceived: 0, outstanding: 0 };
  const selectedClientBills = selectedClient
    ? data.bills
        .filter((b) => b.clientId === selectedClient.id)
        .sort((a, b) => b.billDate.localeCompare(a.billDate) || b.documentNumber.localeCompare(a.documentNumber))
    : [];
  const selectedClientReceipts = selectedClient
    ? data.receipts
        .filter((r) => r.clientId === selectedClient.id)
        .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.documentNumber.localeCompare(a.documentNumber))
    : [];
  const selectedClientLegacyQuotes = selectedClient
    ? data.quotations.filter((q) => q.clientId === selectedClient.id)
    : [];
  const selectedClientLegacyRefunds = selectedClient
    ? data.refunds.filter((rv) => rv.clientId === selectedClient.id)
    : [];
  const selectedClientLegacyCreditNotes = selectedClient
    ? data.creditNotes.filter((cn) => cn.clientId === selectedClient.id)
    : [];
  const selectedClientHasLegacy =
    selectedClientLegacyQuotes.length > 0 ||
    selectedClientLegacyRefunds.length > 0 ||
    selectedClientLegacyCreditNotes.length > 0;

  return (
    <div className="space-y-5">
      {/* Home-Style Hero Banner */}
      <ChamberHeroBanner
        compact
        icon={IndianRupee}
        title="Chamber Fee Billing & Client Ledger"
        subtitle="Issue Fee Bills, track client accounts, record receipts, and export A4 legal fee statements offline."
        contextChips={
          <>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {data.clients.length} client(s)
            </span>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {data.dashboard.pendingPayments.length} pending due
            </span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowChamberDetailsModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Chamber Details</span>
            </button>

            <button
              type="button"
              onClick={() => setShowClientModal('new')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Client</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPaymentModal({})}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#16A34A] hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap transition-colors shadow-xs"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Record Payment</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCreateBillModal({})}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0A1628] hover:bg-blue-50 dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white text-xs font-semibold whitespace-nowrap transition-all shadow-xs"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Create Bill</span>
            </button>
          </>
        }
      />

      {/* Segmented Billing Tabs Bar */}
      <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'dashboard' as const, label: 'Dashboard', icon: IndianRupee },
            { id: 'documents' as const, label: 'Bills & Receipts', icon: FileText },
            { id: 'clients' as const, label: 'Client Accounts', icon: Users },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] hover:bg-slate-100 dark:hover:bg-[#101010]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs font-mono-tabular text-slate-500 dark:text-[#A1A1AA]">
          Active Tab: {activeTab === 'dashboard' ? 'Overview' : activeTab === 'documents' ? 'Bills & Receipts' : 'Client Ledger'}
        </span>
      </SurfaceCard>

      {(error || notice) && (
        <div
          className={`px-4 py-3 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            error
              ? 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
              : 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span>{error || notice}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setNotice(null);
            }}
            className="p-1 opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================== 1. SIMPLIFIED DASHBOARD TAB ==================== */}
      {activeTab === 'dashboard' && (
        <div className="space-y-5">
          {/* 4 Home-Style Wave Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <SummaryCard label="Total Billed" value={formatINR(data.dashboard.totalBilled)} tone="navy" />
            <SummaryCard label="Total Received" value={formatINR(data.dashboard.totalReceived)} tone="green" />
            <SummaryCard label="Outstanding Balance" value={formatINR(data.dashboard.outstanding)} tone="gold" />
            <AccentStatCard
              tone="purple"
              icon={Users}
              label="Client Accounts"
              value={data.clients.length}
              delta={`${data.dashboard.pendingPayments.length} pending`}
              onClick={() => setActiveTab('clients')}
            />
          </div>

          {/* Pending Payments */}
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#0A1628] dark:text-white">
                <CreditCard className="w-4 h-4 text-[#C59B43]" />
                <span>Pending Payments</span>
              </div>
              <span className="text-xs text-slate-500">
                {data.dashboard.pendingPayments.length} item(s)
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
              {data.dashboard.pendingPayments.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No pending payments right now.
                </div>
              ) : (
                data.dashboard.pendingPayments.map((item) => {
                  const billObj = item.billId ? billMap.get(item.billId) : undefined;
                  const quoObj = item.quotationId ? quotationMap.get(item.quotationId) : undefined;
                  return (
                    <div
                      key={`${item.billId || item.quotationId}-${item.documentNumber}`}
                      className="p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0A1628] dark:text-white flex items-center gap-2">
                          <span>{item.clientName}</span>
                          <span className="text-xs font-mono-tabular text-slate-500">
                            · {item.documentNumber}
                          </span>
                          <StatusBadge status={item.status} />
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          Date: {formatIsoDateDisplay(item.date)} · Total: {formatINR(item.totalAmount)} · Paid:{' '}
                          {formatINR(item.amountPaid)}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="text-right mr-2">
                          <div className="text-[10px] uppercase tracking-wider text-slate-400">
                            Outstanding
                          </div>
                          <div className="text-sm font-bold font-mono-tabular text-amber-700 dark:text-[#60A5FA]">
                            {formatINR(item.balanceDue)}
                          </div>
                        </div>

                        {billObj && (
                          <button
                            type="button"
                            onClick={() => openBillPdf(billObj)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-white hover:bg-slate-200 dark:hover:bg-[#101010]"
                          >
                            PDF
                          </button>
                        )}
                        {!billObj && quoObj && (
                          <button
                            type="button"
                            onClick={() => {
                              const client = clientMap.get(quoObj.clientId);
                              if (!client) return;
                              setPreviewPayload({
                                docType: 'QUOTATION',
                                quotation: quoObj,
                                client,
                                billingCase: quoObj.caseId ? caseMap.get(quoObj.caseId) : undefined,
                                settings: data.settings,
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-white"
                          >
                            PDF
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setShowPaymentModal({
                              clientId: item.clientId,
                              billId: item.billId,
                              quotationId: item.quotationId,
                            })
                          }
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          Record Payment
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Recent Bills & Recent Payments */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Recent Bills */}
            <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0A1628] dark:text-white">
                  <FileText className="w-4 h-4 text-[#0A1628] dark:text-[#60A5FA]" />
                  <span>Recent Bills</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDocTypeFilter('BILL');
                    setActiveTab('documents');
                  }}
                  className="text-xs font-medium text-[#0A1628] dark:text-[#60A5FA] hover:underline"
                >
                  View All
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                {recentBills.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No bills created yet. Click &ldquo;Create Bill&rdquo; to issue your first bill.
                  </div>
                ) : (
                  recentBills.map((bill) => {
                    const client = clientMap.get(bill.clientId);
                    const bal = Math.max(0, roundCurrency(bill.totalDueThisBill - bill.amountPaidAgainstBill));
                    return (
                      <div key={bill.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-2">
                            <span className="font-mono-tabular">{bill.documentNumber}</span>
                            <StatusBadge status={bill.status} />
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {client?.name || 'Client'} · {formatIsoDateDisplay(bill.billDate)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-bold font-mono-tabular text-[#0A1628] dark:text-white">
                              {formatINR(bill.totalDueThisBill)}
                            </div>
                            {bal > 0 && (
                              <div className="text-[10px] font-mono-tabular text-amber-600 dark:text-[#60A5FA]">
                                Bal: {formatINR(bal)}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => openBillPdf(bill)}
                            className="px-2.5 py-1 rounded-md text-xs bg-[#0A1628] dark:bg-[#101010] text-white hover:opacity-90"
                          >
                            PDF
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Recent Payments */}
            <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0A1628] dark:text-white">
                  <Receipt className="w-4 h-4 text-emerald-600" />
                  <span>Recent Payments</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDocTypeFilter('RECEIPT');
                    setActiveTab('documents');
                  }}
                  className="text-xs font-medium text-[#0A1628] dark:text-[#60A5FA] hover:underline"
                >
                  View All
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                {recentPayments.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No payments recorded yet.
                  </div>
                ) : (
                  recentPayments.map((rec) => {
                    const client = clientMap.get(rec.clientId);
                    return (
                      <div key={rec.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-2">
                            <span className="font-mono-tabular">{rec.documentNumber}</span>
                            <span className="text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA]">
                              · {formatPaymentMethodLabel(rec.paymentMethod)}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 truncate mt-0.5">
                            {client?.name || 'Client'} · Against {rec.referencedDocNumber} ·{' '}
                            {formatIsoDateDisplay(rec.paymentDate)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400">
                              +{formatINR(rec.amountReceived)}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {rec.remainingBalanceAfterReceipt === 0
                                ? 'Settled'
                                : `Bal: ${formatINR(rec.remainingBalanceAfterReceipt)}`}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => openReceiptPdf(rec)}
                            className="px-2.5 py-1 rounded-md text-xs bg-[#0A1628] dark:bg-[#101010] text-white hover:opacity-90"
                          >
                            Receipt
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 2. BILLS & RECEIPTS TAB ==================== */}
      {activeTab === 'documents' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search client name, phone, case no., bill or receipt #..."
                className="w-full pl-9 pr-3.5 py-2 text-xs rounded-full border border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B] text-slate-900 dark:text-white focus:outline-none focus:border-[#1677FF]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'All Bills & Receipts' },
                  { id: 'BILL', label: 'Bills' },
                  { id: 'RECEIPT', label: 'Receipts' },
                  ...(hasHistoricalRecords
                    ? [{ id: 'HISTORICAL' as const, label: 'Historical Archive' }]
                    : []),
                ] as Array<{ id: 'ALL' | 'BILL' | 'RECEIPT' | 'HISTORICAL'; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDocTypeFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                    docTypeFilter === f.id
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                      : 'bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-[#A1A1AA]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#101010] border-b border-slate-200 dark:border-[#20232B] text-slate-500 uppercase tracking-wider">
                  <th className="px-4 py-3">Document #</th>
                  <th className="px-4 py-3">Document Type</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Client / Linked Case</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                {unifiedDocs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No billing documents match your search.
                    </td>
                  </tr>
                ) : (
                  unifiedDocs.map((row) => {
                    const bill = row.rawBill;
                    const billBalance =
                      bill ? Math.max(0, roundCurrency(bill.totalDueThisBill - bill.amountPaidAgainstBill)) : 0;
                    const canPayBill =
                      bill &&
                      billBalance > 0 &&
                      bill.status !== 'Cancelled' &&
                      bill.status !== 'Paid' &&
                      bill.status !== 'Draft';
                    return (
                      <tr key={`${row.docType}-${row.id}`} className="hover:bg-slate-50/70 dark:hover:bg-[#101010]">
                        <td className="px-4 py-3 font-mono-tabular font-semibold text-[#0A1628] dark:text-[#60A5FA]">
                          {row.documentNumber}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-700 dark:text-[#A1A1AA]">
                          {row.docType === 'BILL'
                            ? 'Bill / Fee Statement'
                            : row.docType === 'RECEIPT'
                              ? 'Payment Receipt'
                              : row.docType.replace('_', ' ')}
                        </td>
                        <td className="px-4 py-3 font-mono-tabular">{formatIsoDateDisplay(row.date)}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-[#0A1628] dark:text-white">{row.clientName}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.clientPhone}
                            {row.caseNumber
                              ? ` · ${row.caseNumber}${row.courtName ? ` (${row.courtName})` : ''}`
                              : row.caseTitle
                                ? ` · ${row.caseTitle}`
                                : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                          {formatINR(row.amount)}
                          {row.docType === 'BILL' && billBalance > 0 && (
                            <div className="text-[10px] text-amber-600 dark:text-[#60A5FA] font-normal">
                              Bal: {formatINR(billBalance)}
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
                              className="px-2.5 py-1 rounded bg-[#0A1628] dark:bg-[#101010] text-white hover:opacity-90"
                            >
                              PDF / Print
                            </button>
                            {canPayBill && bill && (
                              <button
                                type="button"
                                onClick={() =>
                                  setShowPaymentModal({
                                    clientId: bill.clientId,
                                    billId: bill.id,
                                    quotationId: bill.quotationId || undefined,
                                  })
                                }
                                className="px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                              >
                                Record Payment
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedClientId(row.clientId);
                                setShowLegacyForClient(false);
                                setActiveTab('clients');
                              }}
                              className="px-2.5 py-1 rounded bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-[#A1A1AA] border border-slate-200 dark:border-[#20232B]"
                            >
                              Client Account
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== 3. CLIENT ACCOUNTS TAB ==================== */}
      {activeTab === 'clients' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Clients Directory */}
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#0A1628] dark:text-white">
                  Clients ({data.clients.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowClientModal('new')}
                  className="text-xs font-medium text-[#0A1628] dark:text-[#60A5FA] hover:underline"
                >
                  + Add Client
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={clientSearchQuery}
                  onChange={(e) => setClientSearchQuery(e.target.value)}
                  placeholder="Filter clients..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70 max-h-[560px] overflow-y-auto">
              {filteredClients.map((c) => {
                const selected = selectedClientId === c.id;
                const stats = getClientAccountStats(c.id);
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setSelectedClientId(c.id);
                      setShowLegacyForClient(false);
                    }}
                    className={`p-3.5 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-blue-50/80 dark:bg-[#1677FF]/12 ring-1 ring-inset ring-[#1677FF]/35'
                        : 'hover:bg-slate-50 dark:hover:bg-[#101010]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#0A1628] dark:text-white truncate">
                          {c.name}
                        </div>
                        <div className="text-xs text-slate-500">Ph: +91 {c.phone}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs font-bold font-mono-tabular text-[#0A1628] dark:text-[#60A5FA]">
                          {formatINR(stats.outstanding)}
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
              {filteredClients.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-500">
                  {data.clients.length === 0
                    ? 'No clients added yet. Click "Add Client" or create a bill directly.'
                    : 'No matching clients found.'}
                </div>
              )}
            </div>
          </div>

          {/* Right: Selected Client Account Summary, Bills & Payment History */}
          <div className="lg:col-span-2 space-y-4">
            {selectedClient ? (
              <>
                {/* Client Header & Actions */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl p-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[#0A1628] dark:text-white">
                      {selectedClient.name}
                    </h3>
                    <div className="text-xs text-slate-500 mt-0.5 space-y-0.5">
                      <div>
                        Phone: +91 {selectedClient.phone}
                        {selectedClient.email ? ` · Email: ${selectedClient.email}` : ''}
                      </div>
                      {selectedClient.address && <div>{selectedClient.address}</div>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowClientModal(selectedClient)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-white border border-slate-200 dark:border-[#20232B]"
                    >
                      Edit Client
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPaymentModal({ clientId: selectedClient.id })}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      Record Payment
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowCreateBillModal({ defaultClientId: selectedClient.id })}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white"
                    >
                      + Create Bill
                    </button>
                  </div>
                </div>

                {/* Client Account Totals */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <SummaryCard
                    label="Total Amount Billed"
                    value={formatINR(selectedClientStats.totalBilled)}
                    tone="navy"
                  />
                  <SummaryCard
                    label="Total Amount Received"
                    value={formatINR(selectedClientStats.totalReceived)}
                    tone="green"
                  />
                  <SummaryCard
                    label="Outstanding Balance"
                    value={formatINR(selectedClientStats.outstanding)}
                    tone="gold"
                  />
                </div>

                {/* Associated Bills */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#0A1628] dark:text-white">
                      Associated Bills ({selectedClientBills.length})
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-[#101010] border-b border-slate-200 dark:border-[#20232B] text-slate-500">
                          <th className="px-4 py-2.5">Bill #</th>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Linked Case</th>
                          <th className="px-4 py-2.5 text-right">Total</th>
                          <th className="px-4 py-2.5 text-right">Paid</th>
                          <th className="px-4 py-2.5 text-right">Balance</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                        {selectedClientBills.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                              No bills raised for this client yet.
                            </td>
                          </tr>
                        ) : (
                          selectedClientBills.map((bill) => {
                            const bc = bill.caseId ? caseMap.get(bill.caseId) : undefined;
                            const bal = Math.max(0, roundCurrency(bill.totalDueThisBill - bill.amountPaidAgainstBill));
                            const canPay =
                              bal > 0 &&
                              bill.status !== 'Cancelled' &&
                              bill.status !== 'Paid' &&
                              bill.status !== 'Draft';
                            return (
                              <tr key={bill.id}>
                                <td className="px-4 py-2.5 font-mono-tabular font-semibold text-[#0A1628] dark:text-[#60A5FA]">
                                  {bill.documentNumber}
                                </td>
                                <td className="px-4 py-2.5 font-mono-tabular">
                                  {formatIsoDateDisplay(bill.billDate)}
                                </td>
                                <td className="px-4 py-2.5 text-slate-600 dark:text-[#A1A1AA]">
                                  {bc?.caseNumber || bc?.caseTitle || '—'}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono-tabular">
                                  {formatINR(bill.totalDueThisBill)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono-tabular text-emerald-700 dark:text-emerald-400">
                                  {formatINR(bill.amountPaidAgainstBill)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono-tabular font-semibold">
                                  {formatINR(bal)}
                                </td>
                                <td className="px-4 py-2.5">
                                  <StatusBadge status={bill.status} />
                                </td>
                                <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => openBillPdf(bill)}
                                    className="px-2 py-1 rounded bg-[#0A1628] dark:bg-[#101010] text-white"
                                  >
                                    PDF
                                  </button>
                                  {canPay && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShowPaymentModal({
                                          clientId: selectedClient.id,
                                          billId: bill.id,
                                          quotationId: bill.quotationId || undefined,
                                        })
                                      }
                                      className="px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                                    >
                                      Pay
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Payment History & Receipts */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#0A1628] dark:text-white">
                      Payment History &amp; Receipts ({selectedClientReceipts.length})
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-[#101010] border-b border-slate-200 dark:border-[#20232B] text-slate-500">
                          <th className="px-4 py-2.5">Receipt #</th>
                          <th className="px-4 py-2.5">Date</th>
                          <th className="px-4 py-2.5">Against</th>
                          <th className="px-4 py-2.5">Method</th>
                          <th className="px-4 py-2.5 text-right">Amount Paid</th>
                          <th className="px-4 py-2.5 text-right">Balance After</th>
                          <th className="px-4 py-2.5 text-right">Receipt PDF</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                        {selectedClientReceipts.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                              No payments recorded for this client yet.
                            </td>
                          </tr>
                        ) : (
                          selectedClientReceipts.map((rec) => (
                            <tr key={rec.id} className={rec.cancelled ? 'opacity-60' : ''}>
                              <td className="px-4 py-2.5 font-mono-tabular font-semibold text-[#0A1628] dark:text-[#60A5FA]">
                                {rec.documentNumber}
                              </td>
                              <td className="px-4 py-2.5 font-mono-tabular">
                                {formatIsoDateDisplay(rec.paymentDate)}
                              </td>
                              <td className="px-4 py-2.5 font-mono-tabular text-slate-600 dark:text-[#A1A1AA]">
                                {rec.referencedDocNumber}
                              </td>
                              <td className="px-4 py-2.5">
                                {formatPaymentMethodLabel(rec.paymentMethod)}
                                {rec.referenceNumber ? ` (${rec.referenceNumber})` : ''}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                                {formatINR(rec.amountReceived)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono-tabular">
                                {rec.cancelled
                                  ? 'Cancelled'
                                  : rec.remainingBalanceAfterReceipt === 0
                                    ? 'Nil (₹0)'
                                    : formatINR(rec.remainingBalanceAfterReceipt)}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => openReceiptPdf(rec)}
                                  className="px-2.5 py-1 rounded bg-[#0A1628] dark:bg-[#101010] text-white"
                                >
                                  PDF
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Historical Legacy Records Accordion (rendered ONLY when legacy records exist) */}
                {selectedClientHasLegacy && (
                  <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowLegacyForClient((v) => !v)}
                      className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-[#A1A1AA] hover:bg-slate-50 dark:hover:bg-[#101010]"
                    >
                      <span>
                        Historical Records (Legacy Quotations: {selectedClientLegacyQuotes.length}, Refunds:{' '}
                        {selectedClientLegacyRefunds.length}, Credit Notes: {selectedClientLegacyCreditNotes.length})
                      </span>
                      {showLegacyForClient ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>

                    {showLegacyForClient && (
                      <div className="border-t border-slate-200 dark:border-[#20232B] p-4 space-y-3 text-xs">
                        {selectedClientLegacyQuotes.map((q) => (
                          <div
                            key={q.id}
                            className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#101010]"
                          >
                            <div>
                              <span className="font-mono-tabular font-semibold">{q.documentNumber}</span> ·{' '}
                              {formatIsoDateDisplay(q.issueDate)} · Total {formatINR(q.feeBreakdown.total)} · Bal{' '}
                              {formatINR(q.balance)} · {q.status}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewPayload({
                                    docType: 'QUOTATION',
                                    quotation: q,
                                    client: selectedClient,
                                    billingCase: q.caseId ? caseMap.get(q.caseId) : undefined,
                                    settings: data.settings,
                                  })
                                }
                                className="px-2 py-1 rounded bg-[#0A1628] text-white"
                              >
                                View PDF
                              </button>
                              {q.balance > 0 && q.status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowPaymentModal({
                                      clientId: selectedClient.id,
                                      quotationId: q.id,
                                    })
                                  }
                                  className="px-2 py-1 rounded bg-emerald-600 text-white"
                                >
                                  Record Payment
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                        {selectedClientLegacyRefunds.map((rv) => (
                          <div
                            key={rv.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#101010]"
                          >
                            <div>
                              <span className="font-mono-tabular font-semibold">{rv.voucherNumber}</span> · Refund{' '}
                              {formatINR(rv.totalRefundAmount)} · {formatIsoDateDisplay(rv.refundDate)}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const q = quotationMap.get(rv.quotationId);
                                if (!q) return;
                                setPreviewPayload({
                                  docType: 'REFUND_VOUCHER',
                                  refund: rv,
                                  quotation: q,
                                  client: selectedClient,
                                  billingCase: rv.caseId ? caseMap.get(rv.caseId) : undefined,
                                  settings: data.settings,
                                });
                              }}
                              className="px-2 py-1 rounded bg-[#0A1628] text-white"
                            >
                              View PDF
                            </button>
                          </div>
                        ))}
                        {selectedClientLegacyCreditNotes.map((cn) => (
                          <div
                            key={cn.id}
                            className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#101010]"
                          >
                            <div>
                              <span className="font-mono-tabular font-semibold">{cn.creditNoteNumber}</span> · Adj{' '}
                              {formatINR(cn.amountAdjusted)} ({cn.targetDocNumber})
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewPayload({
                                  docType: 'CREDIT_NOTE',
                                  creditNote: cn,
                                  quotation: cn.quotationId ? quotationMap.get(cn.quotationId) : undefined,
                                  client: selectedClient,
                                  billingCase: cn.caseId ? caseMap.get(cn.caseId) : undefined,
                                  settings: data.settings,
                                })
                              }
                              className="px-2 py-1 rounded bg-[#0A1628] text-white"
                            >
                              View PDF
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl p-8 text-center text-xs text-slate-500">
                Select a client on the left or click &ldquo;Add Client&rdquo; to view account history and balances.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODALS ==================== */}
      {previewPayload && (
        <BillingDocumentPreviewModal
          payload={previewPayload}
          onClose={() => setPreviewPayload(null)}
        />
      )}

      {showClientModal && (
        <ClientFormModal
          existing={showClientModal === 'new' ? undefined : showClientModal}
          onClose={() => setShowClientModal(null)}
          onSaved={async (client) => {
            setShowClientModal(null);
            setSelectedClientId(client.id);
            await loadBilling();
            setNotice(`Client "${client.name}" saved.`);
          }}
        />
      )}

      {showCreateBillModal && (
        <CreateBillModal
          clients={data.clients}
          billingCases={data.cases}
          chamberCases={cases}
          defaultClientId={showCreateBillModal.defaultClientId}
          onClose={() => setShowCreateBillModal(null)}
          onCreated={async (bill, client, billingCase) => {
            setShowCreateBillModal(null);
            setSelectedClientId(client.id);
            await loadBilling();
            setNotice(`Bill ${bill.documentNumber} (${formatINR(bill.totalDueThisBill)}) created.`);
            setPreviewPayload({
              docType: 'BILL',
              bill,
              client,
              billingCase,
              settings: data.settings,
            });
          }}
        />
      )}

      {showPaymentModal && (
        <RecordPaymentModal
          clients={data.clients}
          bills={data.bills}
          quotations={data.quotations}
          initialClientId={showPaymentModal.clientId}
          initialBillId={showPaymentModal.billId}
          initialQuotationId={showPaymentModal.quotationId}
          onClose={() => setShowPaymentModal(null)}
          onRecorded={async (res) => {
            setShowPaymentModal(null);
            await loadBilling();
            const c = clientMap.get(res.receipt.clientId);
            setNotice(
              `Receipt ${res.receipt.documentNumber} recorded for ${formatINR(res.receipt.amountReceived)}. Outstanding balance updated.`
            );
            if (c) {
              setPreviewPayload({
                docType: 'RECEIPT',
                receipt: res.receipt,
                bill: res.bill,
                quotation: res.quotation,
                client: c,
                billingCase: res.receipt.caseId ? caseMap.get(res.receipt.caseId) : undefined,
                settings: data.settings,
              });
            }
          }}
        />
      )}

      {showChamberDetailsModal && (
        <ChamberDetailsModal
          settings={data.settings}
          onClose={() => setShowChamberDetailsModal(false)}
          onSaved={async () => {
            setShowChamberDetailsModal(false);
            await loadBilling();
            setNotice('Chamber and advocate letterhead details saved.');
          }}
        />
      )}
    </div>
  );
};

/* ==================== SHARED SMALL COMPONENTS ==================== */

const SummaryCard: React.FC<{
  label: string;
  value: string;
  tone: 'navy' | 'green' | 'gold';
}> = ({ label, value, tone }) => {
  const mappedTone = tone === 'navy' ? 'blue' : tone === 'green' ? 'green' : 'amber';
  const Icon = tone === 'navy' ? IndianRupee : tone === 'green' ? CheckCircle2 : CreditCard;
  return <AccentStatCard tone={mappedTone} icon={Icon} label={label} value={value} />;
};

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = status.toLowerCase();
  const cls =
    s.includes('paid in full') || s === 'paid' || s === 'fully paid' || s === 'nil balance'
      ? 'text-emerald-700 dark:text-emerald-400'
      : s.includes('partially') || s === 'balance due'
        ? 'text-amber-700 dark:text-amber-400'
        : s === 'overdue' || s === 'cancelled' || s === 'refunded'
          ? 'text-red-700 dark:text-red-400'
          : 'text-slate-600 dark:text-[#A1A1AA]';
  return (
    <span className={`inline-block text-[11px] font-semibold ${cls}`}>
      · {status}
    </span>
  );
};

/* ==================== CLIENT MODAL ==================== */

const ClientFormModal: React.FC<{
  existing?: BillingClient;
  onClose: () => void;
  onSaved: (client: BillingClient) => Promise<void>;
}> = ({ existing, onClose, onSaved }) => {
  const [name, setName] = useState(existing?.name || '');
  const [phone, setPhone] = useState(existing?.phone || '');
  const [address, setAddress] = useState(existing?.address || '');
  const [email, setEmail] = useState(existing?.email || '');
  const [aadhaar, setAadhaar] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const phoneCheck = validateIndianPhone(phone);
    if (!phoneCheck.valid) {
      setErr(phoneCheck.error || 'Invalid 10-digit phone number.');
      return;
    }
    const aadCheck = validateOptionalAadhaar(aadhaar);
    if (!aadCheck.valid) {
      setErr(aadCheck.error || 'Invalid Aadhaar number.');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveBillingClient({
        id: existing?.id,
        name: name.trim(),
        address: address.trim(),
        phone: phoneCheck.digits,
        email: email.trim() || undefined,
        aadhaar: aadCheck.digits || undefined,
      });
      await onSaved(saved);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to save client.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={existing ? 'Edit Client' : 'Add New Client'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {err && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs space-y-1">
            <span className="font-medium">Client Name *</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">10-Digit Phone Number *</span>
            <input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9826012345"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
        </div>

        <label className="block text-xs space-y-1">
          <span className="font-medium">Address (optional)</span>
          <textarea
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs space-y-1">
            <span className="font-medium">Email (optional)</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">
              Aadhaar (optional{existing?.aadhaarMasked ? ` · Current: ${existing.aadhaarMasked}` : ''})
            </span>
            <input
              value={aadhaar}
              onChange={(e) => setAadhaar(e.target.value)}
              placeholder="12 digits (encrypted & masked)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs bg-slate-100 dark:bg-[#101010]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Client'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* ==================== OPERATION A: CREATE BILL MODAL ==================== */

const CreateBillModal: React.FC<{
  clients: BillingClient[];
  billingCases: BillingCase[];
  chamberCases: CaseMatter[];
  defaultClientId?: string;
  onClose: () => void;
  onCreated: (bill: BillingBill, client: BillingClient, billingCase?: BillingCase) => Promise<void>;
}> = ({ clients, billingCases, chamberCases, defaultClientId, onClose, onCreated }) => {
  const [clientMode, setClientMode] = useState<'existing' | 'new'>(
    clients.length > 0 ? 'existing' : 'new'
  );
  const [clientId, setClientId] = useState(defaultClientId || clients[0]?.id || '');

  // Inline new client fields
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientAddress, setNewClientAddress] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');

  // Optional Case Linking
  const [caseMode, setCaseMode] = useState<'none' | 'existing' | 'chamber' | 'new'>('none');
  const [selectedBillingCaseId, setSelectedBillingCaseId] = useState('');
  const [selectedChamberCaseId, setSelectedChamberCaseId] = useState(chamberCases[0]?.id || '');
  const [newCaseNumber, setNewCaseNumber] = useState('');
  const [newCourtName, setNewCourtName] = useState('');
  const [newCaseTitle, setNewCaseTitle] = useState('');

  // Fee Breakdown
  const [billDate, setBillDate] = useState(new Date().toISOString().slice(0, 10));
  const [professionalFee, setProfessionalFee] = useState('15000');
  const [filingCourtFee, setFilingCourtFee] = useState('0');
  const [otherCharges, setOtherCharges] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const clientExistingCases = useMemo(
    () => (clientMode === 'existing' ? billingCases.filter((c) => c.clientId === clientId) : []),
    [clientMode, billingCases, clientId]
  );

  useEffect(() => {
    if (caseMode === 'existing') {
      if (clientExistingCases.length > 0 && !clientExistingCases.some((c) => c.id === selectedBillingCaseId)) {
        setSelectedBillingCaseId(clientExistingCases[0].id);
      } else if (clientExistingCases.length === 0) {
        setCaseMode('none');
      }
    }
  }, [caseMode, clientExistingCases, selectedBillingCaseId]);

  const breakdown = useMemo(
    () =>
      computeFeeBreakdown({
        professionalFee: Number(professionalFee) || 0,
        filingCourtFee: Number(filingCourtFee) || 0,
        otherCharges: Number(otherCharges) || 0,
      }),
    [professionalFee, filingCourtFee, otherCharges]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);

    if (breakdown.total <= 0) {
      setErr('Total bill amount must be greater than ₹0.');
      return;
    }

    let resolvedClient: BillingClient | undefined;
    if (clientMode === 'new') {
      if (!newClientName.trim()) {
        setErr('Please enter client name.');
        return;
      }
      const phoneCheck = validateIndianPhone(newClientPhone);
      if (!phoneCheck.valid) {
        setErr(phoneCheck.error || 'Please enter a valid 10-digit phone number.');
        return;
      }
    } else {
      resolvedClient = clients.find((c) => c.id === clientId);
      if (!resolvedClient) {
        setErr('Please select a client or add a new client.');
        return;
      }
    }

    setSaving(true);
    try {
      if (clientMode === 'new') {
        const phoneCheck = validateIndianPhone(newClientPhone);
        resolvedClient = await saveBillingClient({
          name: newClientName.trim(),
          phone: phoneCheck.digits,
          address: newClientAddress.trim(),
          email: newClientEmail.trim() || undefined,
        });
      }

      let linkedCase: BillingCase | undefined;
      if (caseMode === 'existing' && selectedBillingCaseId) {
        linkedCase = billingCases.find((c) => c.id === selectedBillingCaseId);
      } else if (caseMode === 'chamber' && selectedChamberCaseId) {
        const cm = chamberCases.find((c) => c.id === selectedChamberCaseId);
        if (cm && resolvedClient) {
          linkedCase = await saveBillingCase({
            clientId: resolvedClient.id,
            caseNumber: cm.caseNumber || undefined,
            courtName: cm.court || undefined,
            caseTitle: cm.title,
            matterFiled: true,
            linkedCaseMatterId: cm.id,
          });
        }
      } else if (caseMode === 'new' && resolvedClient) {
        if (newCaseNumber.trim() || newCourtName.trim() || newCaseTitle.trim()) {
          linkedCase = await saveBillingCase({
            clientId: resolvedClient.id,
            caseNumber: newCaseNumber.trim() || undefined,
            courtName: newCourtName.trim() || undefined,
            caseTitle: newCaseTitle.trim() || undefined,
            matterFiled: true,
          });
        }
      }

      const bill = await createDirectBillingBill({
        clientId: resolvedClient!.id,
        caseId: linkedCase?.id,
        billDate,
        professionalFee: breakdown.professionalFee,
        filingCourtFee: breakdown.filingCourtFee,
        otherCharges: breakdown.otherCharges,
        notes: notes.trim() || undefined,
      });

      await onCreated(bill, resolvedClient!, linkedCase);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to create bill.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Create Bill / Fee Statement" onClose={onClose} maxWidth="max-w-2xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        {err && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}

        {/* Step 1: Select or Add Client */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#0A1628] dark:text-white">
              1. Client Details
            </span>
            {clients.length > 0 && (
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#20232B] overflow-hidden text-[11px]">
                <button
                  type="button"
                  onClick={() => setClientMode('existing')}
                  className={`px-2.5 py-1 font-medium ${
                    clientMode === 'existing'
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white'
                      : 'bg-white dark:bg-[#0B0B0B] text-slate-600 dark:text-[#A1A1AA]'
                  }`}
                >
                  Existing Client
                </button>
                <button
                  type="button"
                  onClick={() => setClientMode('new')}
                  className={`px-2.5 py-1 font-medium ${
                    clientMode === 'new'
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white'
                      : 'bg-white dark:bg-[#0B0B0B] text-slate-600 dark:text-[#A1A1AA]'
                  }`}
                >
                  + New Client
                </button>
              </div>
            )}
          </div>

          {clientMode === 'existing' ? (
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (+91 {c.phone})
                </option>
              ))}
            </select>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
                placeholder="Client Full Name *"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
              <input
                type="text"
                required
                value={newClientPhone}
                onChange={(e) => setNewClientPhone(e.target.value)}
                placeholder="10-Digit Phone *"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
              <input
                type="text"
                value={newClientAddress}
                onChange={(e) => setNewClientAddress(e.target.value)}
                placeholder="Address (optional)"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
              <input
                type="email"
                value={newClientEmail}
                onChange={(e) => setNewClientEmail(e.target.value)}
                placeholder="Email (optional)"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
            </div>
          )}
        </div>

        {/* Step 2: Optional Case Linking */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#C59B43]" />
              <span>2. Link to Case (Optional)</span>
            </span>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCaseMode('none')}
                className={`px-2.5 py-1 rounded-md border ${
                  caseMode === 'none'
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                    : 'bg-white dark:bg-[#0B0B0B] border-slate-200 dark:border-[#20232B]'
                }`}
              >
                No Case
              </button>
              {clientExistingCases.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCaseMode('existing')}
                  className={`px-2.5 py-1 rounded-md border ${
                    caseMode === 'existing'
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                      : 'bg-white dark:bg-[#0B0B0B] border-slate-200 dark:border-[#20232B]'
                  }`}
                >
                  Client Case ({clientExistingCases.length})
                </button>
              )}
              {chamberCases.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCaseMode('chamber')}
                  className={`px-2.5 py-1 rounded-md border ${
                    caseMode === 'chamber'
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                      : 'bg-white dark:bg-[#0B0B0B] border-slate-200 dark:border-[#20232B]'
                  }`}
                >
                  Chamber Case
                </button>
              )}
              <button
                type="button"
                onClick={() => setCaseMode('new')}
                className={`px-2.5 py-1 rounded-md border ${
                  caseMode === 'new'
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                    : 'bg-white dark:bg-[#0B0B0B] border-slate-200 dark:border-[#20232B]'
                }`}
              >
                Enter Case Details
              </button>
            </div>
          </div>

          {caseMode === 'existing' && (
            <select
              value={selectedBillingCaseId}
              onChange={(e) => setSelectedBillingCaseId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            >
              {clientExistingCases.map((bc) => (
                <option key={bc.id} value={bc.id}>
                  {[bc.caseNumber, bc.courtName, bc.caseTitle].filter(Boolean).join(' · ') || 'Matter'}
                </option>
              ))}
            </select>
          )}

          {caseMode === 'chamber' && (
            <select
              value={selectedChamberCaseId}
              onChange={(e) => setSelectedChamberCaseId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            >
              {chamberCases.map((cm) => (
                <option key={cm.id} value={cm.id}>
                  {cm.caseNumber ? `${cm.caseNumber} — ` : ''}{cm.title} ({cm.court})
                </option>
              ))}
            </select>
          )}

          {caseMode === 'new' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={newCaseNumber}
                onChange={(e) => setNewCaseNumber(e.target.value)}
                placeholder="Case No. (e.g. W.P. 1234/2026)"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
              <input
                type="text"
                value={newCourtName}
                onChange={(e) => setNewCourtName(e.target.value)}
                placeholder="Court / Forum"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
              <input
                type="text"
                value={newCaseTitle}
                onChange={(e) => setNewCaseTitle(e.target.value)}
                placeholder="Case Title / Parties"
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
            </div>
          )}
        </div>

        {/* Step 3: Fee Details & Auto-Total */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <label className="text-xs space-y-1">
            <span className="font-medium">Professional Fees (₹)</span>
            <input
              type="number"
              min="0"
              step="1"
              value={professionalFee}
              onChange={(e) => setProfessionalFee(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B] font-mono-tabular"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">Court / Filing Fees (₹)</span>
            <input
              type="number"
              min="0"
              step="1"
              value={filingCourtFee}
              onChange={(e) => setFilingCourtFee(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B] font-mono-tabular"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">Other Expenses (₹)</span>
            <input
              type="number"
              min="0"
              step="1"
              value={otherCharges}
              onChange={(e) => setOtherCharges(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B] font-mono-tabular"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">Bill Date</span>
            <input
              type="date"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
        </div>

        <div className="p-3.5 rounded-xl bg-[#FEF9EE] dark:bg-[#F59E0B]/10 border border-[#E7CFA0] dark:border-[#F59E0B]/35 flex items-center justify-between text-xs">
          <span className="font-semibold text-[#7A5810] dark:text-[#F59E0B]">
            Calculated Total Amount:
          </span>
          <span className="text-base font-bold font-mono-tabular text-[#0A1628] dark:text-white">
            {formatINR(breakdown.total)}
          </span>
        </div>

        <label className="block text-xs space-y-1">
          <span className="font-medium">Description / Remarks (optional)</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Appearance, drafting & filing charges for writ petition..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs bg-slate-100 dark:bg-[#101010]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white disabled:opacity-50"
          >
            {saving ? 'Creating Bill...' : 'Create Bill & Preview A4 PDF'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* ==================== OPERATION B: RECORD PAYMENT MODAL ==================== */

type SelectablePendingTarget = {
  key: string;
  kind: 'bill' | 'quotation';
  bill?: BillingBill;
  quotation?: BillingQuotation;
  clientId: string;
  documentNumber: string;
  date: string;
  totalAmount: number;
  amountPaid: number;
  remaining: number;
};

const PAYMENT_METHOD_OPTIONS: Array<{ value: BillingPaymentMethod; label: string }> = [
  { value: 'Cash', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'Bank', label: 'Bank Transfer' },
  { value: 'Cheque', label: 'Cheque' },
];

function createPaymentIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pay-${crypto.randomUUID()}`;
  }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const RecordPaymentModal: React.FC<{
  clients: BillingClient[];
  bills: BillingBill[];
  quotations: BillingQuotation[];
  initialClientId?: string;
  initialBillId?: string;
  initialQuotationId?: string;
  onClose: () => void;
  onRecorded: (res: { quotation?: BillingQuotation; bill?: BillingBill; receipt: BillingReceipt }) => Promise<void>;
}> = ({
  clients,
  bills,
  quotations,
  initialClientId,
  initialBillId,
  initialQuotationId,
  onClose,
  onRecorded,
}) => {
  const allPendingTargets = useMemo<SelectablePendingTarget[]>(() => {
    const items: SelectablePendingTarget[] = [];
    for (const b of bills) {
      if (b.status === 'Cancelled' || b.status === 'Draft' || b.status === 'Paid') continue;
      const remaining = roundCurrency(Math.max(0, b.totalDueThisBill - b.amountPaidAgainstBill));
      if (remaining <= 0) continue;
      items.push({
        key: `bill:${b.id}`,
        kind: 'bill',
        bill: b,
        clientId: b.clientId,
        documentNumber: b.documentNumber,
        date: b.billDate,
        totalAmount: b.totalDueThisBill,
        amountPaid: b.amountPaidAgainstBill,
        remaining,
      });
    }
    for (const q of quotations) {
      if (q.status === 'Cancelled' || q.status === 'Refunded' || q.balance <= 0) continue;
      items.push({
        key: `quo:${q.id}`,
        kind: 'quotation',
        quotation: q,
        clientId: q.clientId,
        documentNumber: q.documentNumber,
        date: q.issueDate,
        totalAmount: roundCurrency(q.feeBreakdown.total + q.lateFeesTotal),
        amountPaid: q.totalPaid,
        remaining: q.balance,
      });
    }
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }, [bills, quotations]);

  const clientsWithPending = useMemo(() => {
    const ids = new Set(allPendingTargets.map((t) => t.clientId));
    return clients.filter((c) => ids.has(c.id));
  }, [clients, allPendingTargets]);

  const initialTarget = useMemo(() => {
    if (initialBillId) return allPendingTargets.find((t) => t.bill?.id === initialBillId);
    if (initialQuotationId) return allPendingTargets.find((t) => t.quotation?.id === initialQuotationId);
    if (initialClientId) return allPendingTargets.find((t) => t.clientId === initialClientId);
    return allPendingTargets[0];
  }, [allPendingTargets, initialBillId, initialQuotationId, initialClientId]);

  const [selectedClientId, setSelectedClientId] = useState<string>(
    initialTarget?.clientId || initialClientId || clientsWithPending[0]?.id || ''
  );

  const clientPendingTargets = useMemo(
    () => allPendingTargets.filter((t) => t.clientId === selectedClientId),
    [allPendingTargets, selectedClientId]
  );

  const [selectedTargetKey, setSelectedTargetKey] = useState<string>(initialTarget?.key || '');
  const activeTarget = useMemo(
    () =>
      clientPendingTargets.find((t) => t.key === selectedTargetKey) || clientPendingTargets[0],
    [clientPendingTargets, selectedTargetKey]
  );

  const [amount, setAmount] = useState<string>(
    initialTarget ? String(initialTarget.remaining) : ''
  );
  const [paymentMethod, setPaymentMethod] = useState<BillingPaymentMethod>('UPI');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createPaymentIdempotencyKey());
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (activeTarget) {
      if (selectedTargetKey !== activeTarget.key) {
        setSelectedTargetKey(activeTarget.key);
        setAmount(String(activeTarget.remaining));
        setIdempotencyKey(createPaymentIdempotencyKey());
      } else if (!amount) {
        setAmount(String(activeTarget.remaining));
      }
    }
  }, [activeTarget, selectedTargetKey, amount]);

  const parsedAmount = roundCurrency(Number(amount) || 0);
  const exceedsRemaining = Boolean(activeTarget && parsedAmount > activeTarget.remaining);
  const balanceAfter = activeTarget
    ? roundCurrency(Math.max(0, activeTarget.remaining - parsedAmount))
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);

    if (!activeTarget) {
      setErr('Please select a pending bill to record payment against.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErr('Amount received must be greater than ₹0.');
      return;
    }
    if (parsedAmount > activeTarget.remaining) {
      setErr(
        `Amount received (${formatINR(parsedAmount)}) cannot exceed outstanding balance (${formatINR(activeTarget.remaining)}).`
      );
      return;
    }

    setSaving(true);
    try {
      const res = await recordBillingPayment({
        billId: activeTarget.bill?.id,
        quotationId: activeTarget.quotation?.id || activeTarget.bill?.quotationId || undefined,
        amount: parsedAmount,
        paymentMethod,
        paymentDate,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey,
      });
      await onRecorded(res);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Record Payment & Generate Receipt" onClose={onClose}>
      {allPendingTargets.length === 0 ? (
        <div className="py-6 text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <p className="text-xs text-slate-600 dark:text-[#A1A1AA]">
            All bills are settled. Create a new bill first before recording a payment.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-[#0A1628] text-white"
          >
            Close
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {err && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs space-y-1">
              <span className="font-medium">Client *</span>
              <select
                value={selectedClientId}
                onChange={(e) => {
                  const nextCli = e.target.value;
                  setSelectedClientId(nextCli);
                  const firstForCli = allPendingTargets.find((t) => t.clientId === nextCli);
                  setSelectedTargetKey(firstForCli?.key || '');
                  setAmount(firstForCli ? String(firstForCli.remaining) : '');
                  setIdempotencyKey(createPaymentIdempotencyKey());
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              >
                {clientsWithPending.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (+91 {c.phone})
                  </option>
                ))}
              </select>
            </label>

            <label className="text-xs space-y-1">
              <span className="font-medium">Select Bill *</span>
              <select
                value={activeTarget?.key || ''}
                onChange={(e) => {
                  const k = e.target.value;
                  setSelectedTargetKey(k);
                  const found = clientPendingTargets.find((t) => t.key === k);
                  setAmount(found ? String(found.remaining) : '');
                  setIdempotencyKey(createPaymentIdempotencyKey());
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              >
                {clientPendingTargets.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.documentNumber} — Bal: {formatINR(t.remaining)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {activeTarget && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] grid grid-cols-3 gap-2 text-xs">
              <div>
                <div className="text-[10px] text-slate-500">Bill Total</div>
                <div className="font-bold font-mono-tabular">{formatINR(activeTarget.totalAmount)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Already Paid</div>
                <div className="font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400">
                  {formatINR(activeTarget.amountPaid)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Outstanding</div>
                <div className="font-bold font-mono-tabular text-amber-700 dark:text-[#60A5FA]">
                  {formatINR(activeTarget.remaining)}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs space-y-1">
              <span className="font-medium flex items-center justify-between">
                <span>Amount Received (₹) *</span>
                {activeTarget && (
                  <button
                    type="button"
                    onClick={() => setAmount(String(activeTarget.remaining))}
                    className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Pay Full ({formatINR(activeTarget.remaining)})
                  </button>
                )}
              </span>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B] font-mono-tabular"
              />
            </label>

            <label className="text-xs space-y-1">
              <span className="font-medium">Payment Date *</span>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
            </label>
          </div>

          <div className="text-xs space-y-1.5">
            <span className="font-medium block">Payment Method *</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PAYMENT_METHOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPaymentMethod(opt.value)}
                  className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                    paymentMethod === opt.value
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                      : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B] text-slate-700 dark:text-[#A1A1AA]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs space-y-1">
              <span className="font-medium">Reference / Cheque / UPI ID (optional)</span>
              <input
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="e.g. UPI Ref / Cheque No."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
            </label>
            <label className="text-xs space-y-1">
              <span className="font-medium">Remarks (optional)</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional payment note"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
            </label>
          </div>

          {activeTarget && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                exceedsRemaining
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
              }`}
            >
              <span>
                {exceedsRemaining
                  ? 'Payment exceeds outstanding balance!'
                  : balanceAfter === 0
                    ? 'Full Settlement (Bill Paid in Full)'
                    : 'Partial Payment — Outstanding Balance After Payment:'}
              </span>
              <span className="font-bold font-mono-tabular">
                {exceedsRemaining ? 'Not allowed' : balanceAfter === 0 ? 'Nil (₹0)' : formatINR(balanceAfter)}
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs bg-slate-100 dark:bg-[#101010]">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || exceedsRemaining || parsedAmount <= 0}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              {saving ? 'Recording Payment...' : 'Record Payment & Generate Receipt'}
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
};

/* ==================== CHAMBER DETAILS MODAL ==================== */

const ChamberDetailsModal: React.FC<{
  settings: BillingSettings;
  onClose: () => void;
  onSaved: () => Promise<void>;
}> = ({ settings, onClose, onSaved }) => {
  const [officeName, setOfficeName] = useState(settings.officeName);
  const [advocateName, setAdvocateName] = useState(settings.advocateName);
  const [designation, setDesignation] = useState(settings.designation || 'Advocate');
  const [courtLine, setCourtLine] = useState(settings.courtLine || 'M.P. High Court');
  const [enrollmentNo, setEnrollmentNo] = useState(settings.enrollmentNo);
  const [officeAddress, setOfficeAddress] = useState(settings.officeAddress);
  const [officePhone, setOfficePhone] = useState(settings.officePhone);
  const [upiId, setUpiId] = useState(settings.upiId || '');
  const [upiLabel, setUpiLabel] = useState(settings.upiLabel || 'Google Pay / PhonePe');
  const [upiQrDataUrl, setUpiQrDataUrl] = useState(settings.upiQrDataUrl || '');
  const [officeLogoDataUrl, setOfficeLogoDataUrl] = useState(settings.officeLogoDataUrl || '');
  const [signatureDataUrl, setSignatureDataUrl] = useState(settings.signatureDataUrl || '');
  const [termsText, setTermsText] = useState(
    (settings.termsClauses && settings.termsClauses.length > 0
      ? settings.termsClauses
      : DEFAULT_BILLING_TERMS_CLAUSES
    ).join('\n\n')
  );
  const [showTermsEditor, setShowTermsEditor] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setErr('Image size must be under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      const parsedTerms = termsText
        .split(/\n\s*\n/)
        .map((c) => c.trim())
        .filter(Boolean);
      await updateBillingSettings({
        officeName,
        advocateName,
        designation,
        courtLine,
        enrollmentNo,
        officeAddress,
        officePhone,
        upiId,
        upiLabel,
        upiQrDataUrl,
        officeLogoDataUrl,
        signatureDataUrl,
        termsClauses: parsedTerms.length > 0 ? parsedTerms : DEFAULT_BILLING_TERMS_CLAUSES,
      });
      await onSaved();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to save chamber details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Chamber & Advocate Letterhead Details" onClose={onClose} maxWidth="max-w-2xl">
      <form onSubmit={handleSubmit} className="space-y-4">
        {err && <div className="p-2.5 rounded-lg bg-red-50 text-red-700 text-xs">{err}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-xs space-y-1">
            <span className="font-medium">Advocate Name (Letterhead Left)</span>
            <input
              value={advocateName}
              onChange={(e) => setAdvocateName(e.target.value)}
              placeholder="e.g. Anurag Verma"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">Designation</span>
            <input
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="e.g. Advocate"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">Court / Practice Line</span>
            <input
              value={courtLine}
              onChange={(e) => setCourtLine(e.target.value)}
              placeholder="e.g. M.P. High Court"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">Chamber / Office Name</span>
            <input
              value={officeName}
              onChange={(e) => setOfficeName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">Bar Enrolment No. (optional)</span>
            <input
              value={enrollmentNo}
              onChange={(e) => setEnrollmentNo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="font-medium">Mobile / Contact No.(s)</span>
            <input
              value={officePhone}
              onChange={(e) => setOfficePhone(e.target.value)}
              placeholder="e.g. 9826012345, 8989101023"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
            />
          </label>
        </div>

        <label className="block text-xs space-y-1">
          <span className="font-medium">Chamber Address (supports multi-line for letterhead)</span>
          <textarea
            rows={2}
            value={officeAddress}
            onChange={(e) => setOfficeAddress(e.target.value)}
            placeholder={'e.g. 1219, Napier Town,\nJabalpur, 484001'}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
          />
        </label>

        {/* UPI & Payment QR Section */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] space-y-3">
          <div className="text-xs font-semibold text-[#0A1628] dark:text-white">
            Payment QR &amp; UPI Details (Footer of Fee Bill)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs space-y-1">
              <span className="font-medium">UPI ID or Mobile No. for Auto-QR</span>
              <input
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="e.g. chamber@okaxis or 9826012345"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
              <span className="block text-[10px] text-slate-500">
                Leave blank to fall back to the first 10-digit Mobile No. if available.
              </span>
            </label>
            <label className="text-xs space-y-1">
              <span className="font-medium">Payment App Label</span>
              <input
                value={upiLabel}
                onChange={(e) => setUpiLabel(e.target.value)}
                placeholder="Google Pay / PhonePe"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B]"
              />
            </label>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-medium">Custom UPI QR Image Override (optional PNG/JPG)</div>
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => handleImageUpload(e, setUpiQrDataUrl)}
              className="text-xs"
            />
            {upiQrDataUrl && (
              <div className="flex items-center gap-2 pt-1">
                <img src={upiQrDataUrl} alt="Custom UPI QR" className="h-12 w-12 object-contain border rounded p-0.5 bg-white" />
                <button
                  type="button"
                  onClick={() => setUpiQrDataUrl('')}
                  className="text-[11px] text-red-600 hover:underline"
                >
                  Remove custom QR (use auto-generated QR)
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-3 rounded-lg border border-slate-200 dark:border-[#20232B] space-y-2">
            <div className="text-xs font-medium">Chamber Logo (PNG/JPG)</div>
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => handleImageUpload(e, setOfficeLogoDataUrl)}
              className="text-xs"
            />
            {officeLogoDataUrl && (
              <div className="flex items-center gap-2">
                <img src={officeLogoDataUrl} alt="Logo" className="h-10 object-contain border rounded p-1" />
                <button
                  type="button"
                  onClick={() => setOfficeLogoDataUrl('')}
                  className="text-[11px] text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-[#20232B] space-y-2">
            <div className="text-xs font-medium">Advocate Signature Image (PNG/JPG)</div>
            <input
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => handleImageUpload(e, setSignatureDataUrl)}
              className="text-xs"
            />
            {signatureDataUrl && (
              <div className="flex items-center gap-2">
                <img src={signatureDataUrl} alt="Signature" className="h-10 object-contain border rounded p-1" />
                <button
                  type="button"
                  onClick={() => setSignatureDataUrl('')}
                  className="text-[11px] text-red-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Page 2 Terms & Conditions */}
        <div className="border border-slate-200 dark:border-[#20232B] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTermsEditor((v) => !v)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium bg-slate-50 dark:bg-[#101010] hover:bg-slate-100 dark:hover:bg-[#101010]"
          >
            <span>Terms &amp; Conditions (Page 2 of Fee Bill)</span>
            {showTermsEditor ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          {showTermsEditor && (
            <div className="p-3.5 space-y-2 border-t border-slate-200 dark:border-[#20232B]">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Separate clauses with a blank line. Prefix bullet sub-points with &ldquo;• &rdquo;.</span>
                <button
                  type="button"
                  onClick={() => setTermsText(DEFAULT_BILLING_TERMS_CLAUSES.join('\n\n'))}
                  className="text-[#0A1628] dark:text-[#60A5FA] font-medium hover:underline"
                >
                  Reset to Default Clauses
                </button>
              </div>
              <textarea
                rows={8}
                value={termsText}
                onChange={(e) => setTermsText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B] bg-white dark:bg-[#0B0B0B] font-mono"
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs bg-slate-100 dark:bg-[#101010]">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Chamber Details'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

/* ==================== MODAL SHELL ==================== */

const ModalShell: React.FC<{
  title: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ title, onClose, maxWidth = 'max-w-lg', children }) => (
  <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
    <div
      className={`bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl w-full ${maxWidth} max-h-[90vh] flex flex-col shadow-2xl overflow-hidden`}
    >
      <div className="px-5 py-3.5 bg-[#0A1628] text-white flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/15">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 overflow-y-auto">{children}</div>
    </div>
  </div>
);
