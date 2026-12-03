import React, { useEffect, useState } from 'react';
import { Download, Printer, Share2, X } from 'lucide-react';
import {
  downloadBillingPdf,
  generateBillingDocumentPdf,
  generateUpiQrDataUrl,
  getBillingDocFilename,
  resolveEffectiveUpiHandle,
  type BillingPdfPayload,
} from '../billingPdfGenerator';
import type { BillingSettings } from '../types';
import {
  DEFAULT_BILLING_TERMS_CLAUSES,
  amountToIndianWords,
  formatDotDateDisplay,
  formatINR,
  formatPaymentMethodLabel,
} from '../utils';

interface BillingDocumentPreviewModalProps {
  payload: BillingPdfPayload;
  onClose: () => void;
}

export const BillingDocumentPreviewModal: React.FC<BillingDocumentPreviewModalProps> = ({
  payload,
  onClose,
}) => {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [autoQrUrl, setAutoQrUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void generateBillingDocumentPdf(payload)
      .then((bytes) => {
        if (active) setPdfBytes(bytes);
      })
      .catch((err) => {
        if (active) {
          setPdfError(err instanceof Error ? err.message : 'Unable to build A4 PDF.');
        }
      });

    if (payload.docType === 'BILL' && !payload.settings.upiQrDataUrl) {
      const handle = resolveEffectiveUpiHandle(payload.settings);
      const outstanding = Math.max(
        0,
        payload.bill.totalDueThisBill - payload.bill.amountPaidAgainstBill
      );
      if (handle) {
        void generateUpiQrDataUrl({
          upiId: handle,
          payeeName: payload.settings.advocateName || payload.settings.officeName,
          amount: outstanding > 0 ? outstanding : payload.bill.totalDueThisBill,
          note: payload.bill.documentNumber,
        }).then((url) => {
          if (active) setAutoQrUrl(url);
        });
      }
    } else {
      setAutoQrUrl(null);
    }

    return () => {
      active = false;
    };
  }, [payload]);

  const { client, billingCase, settings } = payload;
  const hasCase = Boolean(
    billingCase &&
      (billingCase.caseTitle?.trim() ||
        billingCase.caseNumber?.trim() ||
        billingCase.courtName?.trim())
  );
  const isSinglePageReceipt = payload.docType === 'RECEIPT';

  const docMeta =
    payload.docType === 'BILL'
      ? (() => {
          const out = Math.max(0, payload.bill.totalDueThisBill - payload.bill.amountPaidAgainstBill);
          return {
            subject: 'FEE BILL',
            numLabel: 'Bill No.',
            num: payload.bill.documentNumber,
            dotDate: formatDotDateDisplay(payload.bill.billDate),
            intro: 'Kindly remit as below the fee bill for the following matter / legal services.',
            words: amountToIndianWords(out > 0 ? out : payload.bill.totalDueThisBill),
          };
        })()
      : payload.docType === 'RECEIPT'
        ? {
            subject: 'PAYMENT RECEIPT',
            numLabel: 'Receipt No.',
            num: payload.receipt.documentNumber,
            dotDate: formatDotDateDisplay(payload.receipt.paymentDate),
            intro: `With thanks, please find below the payment receipt issued against ${payload.receipt.referencedDocNumber}.`,
            words: payload.receipt.amountInWords,
          }
        : payload.docType === 'QUOTATION'
          ? {
              subject: 'FEE QUOTATION',
              numLabel: 'Quotation No.',
              num: payload.quotation.documentNumber,
              dotDate: formatDotDateDisplay(payload.quotation.issueDate),
              intro: 'Kindly find below the estimated fee particulars for the following matter.',
              words: amountToIndianWords(payload.quotation.feeBreakdown.total),
            }
          : payload.docType === 'REFUND_VOUCHER'
            ? {
                subject: 'REFUND VOUCHER',
                numLabel: 'Voucher No.',
                num: payload.refund.voucherNumber,
                dotDate: formatDotDateDisplay(payload.refund.refundDate),
                intro: `Pre-filing refund voucher issued against ${payload.quotation.documentNumber}.`,
                words: payload.refund.amountInWords,
              }
            : {
                subject: 'CREDIT NOTE',
                numLabel: 'Credit Note No.',
                num: payload.creditNote.creditNoteNumber,
                dotDate: formatDotDateDisplay(payload.creditNote.createdAt.slice(0, 10)),
                intro: `Credit adjustment issued against ${payload.creditNote.targetDocType} ${payload.creditNote.targetDocNumber}.`,
                words: amountToIndianWords(payload.creditNote.amountAdjusted),
              };

  const fileName = getBillingDocFilename(payload.docType, docMeta.num);

  const handleDownload = async () => {
    const bytes = pdfBytes || (await generateBillingDocumentPdf(payload));
    downloadBillingPdf(fileName, bytes);
  };

  const handlePrint = async () => {
    const bytes = pdfBytes || (await generateBillingDocumentPdf(payload));
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          document.body.removeChild(iframe);
          URL.revokeObjectURL(url);
        }, 60_000);
      }
    };
  };

  const handleShare = async () => {
    setShareNote(null);
    const bytes = pdfBytes || (await generateBillingDocumentPdf(payload));
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const file = new File([copy], fileName, { type: 'application/pdf' });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          title: `${docMeta.subject} ${docMeta.num}`,
          text: `${settings.advocateName} — ${docMeta.subject} ${docMeta.num} for ${client.name}`,
          files: [file],
        });
        return;
      } catch {
        // Fallback to download
      }
    }
    downloadBillingPdf(fileName, bytes);
    setShareNote(`PDF downloaded as ${fileName} for sharing.`);
  };

  const upiHandle = resolveEffectiveUpiHandle(settings);
  const qrSrc = settings.upiQrDataUrl || autoQrUrl;
  const clauses =
    settings.termsClauses && settings.termsClauses.length > 0
      ? settings.termsClauses
      : DEFAULT_BILLING_TERMS_CLAUSES;

  const renderCaseDetails = () => {
    if (!hasCase || !billingCase) return null;
    const refLine = [billingCase.caseNumber?.trim(), billingCase.courtName?.trim()]
      .filter(Boolean)
      .join(' | ');
    return (
      <div>
        <div>In the matter of:</div>
        {billingCase.caseTitle?.trim() && (
          <div className="pl-6 font-bold text-black">{billingCase.caseTitle.trim()}</div>
        )}
        {refLine && <div className="pl-6 font-bold text-black">~ {refLine}</div>}
      </div>
    );
  };

  const renderTableBody = () => {
    if (payload.docType === 'BILL') {
      const b = payload.bill;
      const isDirect = !b.quotationId || b.isDirectBill;
      const outstanding = Math.max(0, b.totalDueThisBill - b.amountPaidAgainstBill);
      const fb = b.feeBreakdown || {
        professionalFee: b.instalmentAmount,
        filingCourtFee: 0,
        otherCharges: 0,
        total: b.totalDueThisBill,
      };
      let seq = 1;
      return (
        <>
          <tr className="border-t border-slate-800 align-top">
            <td className="border-r border-slate-800 px-2.5 py-2">{seq++}.</td>
            <td className="border-r border-slate-800 px-3 py-2 space-y-1">
              {hasCase ? (
                <>
                  {renderCaseDetails()}
                  <div className="pl-10">• Professional Fees</div>
                </>
              ) : (
                <div className="font-bold">Professional Legal Services &amp; Representation</div>
              )}
              {b.notes?.trim() && <div className="pl-10">• {b.notes.trim()}</div>}
              {!isDirect && payload.quotation && (
                <div className="pl-10">• Ref Quotation: {payload.quotation.documentNumber}</div>
              )}
            </td>
            <td className="px-3 py-2 text-right font-mono-tabular whitespace-nowrap">
              {formatINR(isDirect ? fb.professionalFee : b.instalmentAmount)}
            </td>
          </tr>
          {isDirect && fb.filingCourtFee > 0 && (
            <tr className="border-t border-slate-800">
              <td className="border-r border-slate-800 px-2.5 py-1.5">{seq++}.</td>
              <td className="border-r border-slate-800 px-3 py-1.5 font-bold">
                Court Fees / Filing Expenses
              </td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(fb.filingCourtFee)}
              </td>
            </tr>
          )}
          {isDirect && fb.otherCharges > 0 && (
            <tr className="border-t border-slate-800">
              <td className="border-r border-slate-800 px-2.5 py-1.5">{seq++}.</td>
              <td className="border-r border-slate-800 px-3 py-1.5 font-bold">Other Expenses</td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(fb.otherCharges)}
              </td>
            </tr>
          )}
          {!isDirect && b.lateFeeAmount > 0 && (
            <tr className="border-t border-slate-800">
              <td className="border-r border-slate-800 px-2.5 py-1.5">{seq++}.</td>
              <td className="border-r border-slate-800 px-3 py-1.5 font-bold">
                Late Fee (Historical Line Item)
              </td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(b.lateFeeAmount)}
              </td>
            </tr>
          )}
          <tr className="border-t border-slate-800">
            <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
              GROSS TOTAL
            </td>
            <td className="px-3 py-1.5 text-right font-mono-tabular">
              {formatINR(b.totalDueThisBill)}
            </td>
          </tr>
          {b.amountPaidAgainstBill > 0 && (
            <tr className="border-t border-slate-800">
              <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
                AMOUNT PAID
              </td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(b.amountPaidAgainstBill)}
              </td>
            </tr>
          )}
          <tr className="border-t border-slate-800 font-bold">
            <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
              {outstanding === 0 ? 'OUTSTANDING BALANCE (PAID IN FULL)' : 'NET PAYABLE AMOUNT'}
            </td>
            <td className="px-3 py-1.5 text-right font-mono-tabular">
              {outstanding === 0 ? 'Nil (₹0)' : formatINR(outstanding)}
            </td>
          </tr>
        </>
      );
    }

    if (payload.docType === 'RECEIPT') {
      const r = payload.receipt;
      let seq = 1;
      return (
        <>
          <tr className="border-t border-slate-800 align-top">
            <td className="border-r border-slate-800 px-2.5 py-2">{seq++}.</td>
            <td className="border-r border-slate-800 px-3 py-2 space-y-1">
              {renderCaseDetails()}
              <div className="font-bold">Payment Received Against: {r.referencedDocNumber}</div>
              <div className="pl-6">
                • Method: {formatPaymentMethodLabel(r.paymentMethod)}
                {r.referenceNumber ? ` (Ref: ${r.referenceNumber})` : ''}
              </div>
              {r.notes?.trim() && <div className="pl-6">• {r.notes.trim()}</div>}
              {r.cancelled && (
                <div className="pl-6 font-bold text-red-700">
                  CANCELLED: {r.cancellationNote || 'Cancelled via Credit Note'}
                </div>
              )}
            </td>
            <td className="px-3 py-2 text-right font-mono-tabular font-bold">
              {formatINR(r.amountReceived)}
            </td>
          </tr>
          {r.feeBreakdown.professionalFee > 0 && (
            <tr className="border-t border-slate-800">
              <td className="border-r border-slate-800 px-2.5 py-1.5">{seq++}.</td>
              <td className="border-r border-slate-800 px-3 py-1.5">Towards Professional Fees</td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(r.feeBreakdown.professionalFee)}
              </td>
            </tr>
          )}
          {r.feeBreakdown.filingCourtFee > 0 && (
            <tr className="border-t border-slate-800">
              <td className="border-r border-slate-800 px-2.5 py-1.5">{seq++}.</td>
              <td className="border-r border-slate-800 px-3 py-1.5">
                Towards Court Fees / Filing Expenses
              </td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(r.feeBreakdown.filingCourtFee)}
              </td>
            </tr>
          )}
          {r.feeBreakdown.otherCharges > 0 && (
            <tr className="border-t border-slate-800">
              <td className="border-r border-slate-800 px-2.5 py-1.5">{seq++}.</td>
              <td className="border-r border-slate-800 px-3 py-1.5">Towards Other Expenses</td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(r.feeBreakdown.otherCharges)}
              </td>
            </tr>
          )}
          <tr className="border-t border-slate-800">
            <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
              TOTAL BILL AMOUNT
            </td>
            <td className="px-3 py-1.5 text-right font-mono-tabular">
              {formatINR(r.quotationTotalSnapshot)}
            </td>
          </tr>
          <tr className="border-t border-slate-800 font-bold">
            <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
              AMOUNT PAID (THIS RECEIPT)
            </td>
            <td className="px-3 py-1.5 text-right font-mono-tabular">
              {formatINR(r.amountReceived)}
            </td>
          </tr>
          <tr className="border-t border-slate-800">
            <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
              TOTAL PAID TO DATE
            </td>
            <td className="px-3 py-1.5 text-right font-mono-tabular">
              {formatINR(r.totalPaidAfterReceipt)}
            </td>
          </tr>
          <tr className="border-t border-slate-800 font-bold">
            <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
              {r.remainingBalanceAfterReceipt === 0
                ? 'OUTSTANDING BALANCE (PAID IN FULL)'
                : 'OUTSTANDING BALANCE'}
            </td>
            <td className="px-3 py-1.5 text-right font-mono-tabular">
              {r.remainingBalanceAfterReceipt === 0
                ? 'Nil (₹0)'
                : formatINR(r.remainingBalanceAfterReceipt)}
            </td>
          </tr>
        </>
      );
    }

    if (payload.docType === 'QUOTATION') {
      const q = payload.quotation;
      return (
        <>
          <tr className="border-t border-slate-800">
            <td className="border-r border-slate-800 px-2.5 py-2">1.</td>
            <td className="border-r border-slate-800 px-3 py-2">
              {hasCase ? renderCaseDetails() : <b>Professional Fee (Quotation)</b>}
            </td>
            <td className="px-3 py-2 text-right font-mono-tabular">
              {formatINR(q.feeBreakdown.professionalFee)}
            </td>
          </tr>
          {q.feeBreakdown.filingCourtFee > 0 && (
            <tr className="border-t border-slate-800">
              <td className="border-r border-slate-800 px-2.5 py-1.5">2.</td>
              <td className="border-r border-slate-800 px-3 py-1.5">Filing / Court Fees</td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(q.feeBreakdown.filingCourtFee)}
              </td>
            </tr>
          )}
          <tr className="border-t border-slate-800 font-bold">
            <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
              NET PAYABLE BALANCE
            </td>
            <td className="px-3 py-1.5 text-right font-mono-tabular">
              {q.balance === 0 ? 'Nil (₹0)' : formatINR(q.balance)}
            </td>
          </tr>
        </>
      );
    }

    if (payload.docType === 'REFUND_VOUCHER') {
      const rv = payload.refund;
      return (
        <>
          <tr className="border-t border-slate-800">
            <td className="border-r border-slate-800 px-2.5 py-2">1.</td>
            <td className="border-r border-slate-800 px-3 py-2">
              Professional Fee Refunded ({rv.profFeeRefundChoice === 'full' ? '100%' : '50%'}) —{' '}
              {rv.reason}
            </td>
            <td className="px-3 py-2 text-right font-mono-tabular">
              {formatINR(rv.professionalFeeRefunded)}
            </td>
          </tr>
          {rv.filingFeeRefunded > 0 && (
            <tr className="border-t border-slate-800">
              <td className="border-r border-slate-800 px-2.5 py-1.5">2.</td>
              <td className="border-r border-slate-800 px-3 py-1.5">
                Filing / Court Fees Refunded (100%)
              </td>
              <td className="px-3 py-1.5 text-right font-mono-tabular">
                {formatINR(rv.filingFeeRefunded)}
              </td>
            </tr>
          )}
          <tr className="border-t border-slate-800 font-bold">
            <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
              TOTAL REFUND AMOUNT
            </td>
            <td className="px-3 py-1.5 text-right font-mono-tabular">
              {formatINR(rv.totalRefundAmount)}
            </td>
          </tr>
        </>
      );
    }

    const cn = payload.creditNote;
    return (
      <>
        <tr className="border-t border-slate-800">
          <td className="border-r border-slate-800 px-2.5 py-2">1.</td>
          <td className="border-r border-slate-800 px-3 py-2">
            Credit Note ({cn.targetDocType} {cn.targetDocNumber}) — {cn.reason}
          </td>
          <td className="px-3 py-2 text-right font-mono-tabular">
            {formatINR(cn.amountAdjusted)}
          </td>
        </tr>
        <tr className="border-t border-slate-800 font-bold">
          <td colSpan={2} className="border-r border-slate-800 px-3 py-1.5 text-center">
            CREDIT ADJUSTED
          </td>
          <td className="px-3 py-1.5 text-right font-mono-tabular">
            {formatINR(cn.amountAdjusted)}
          </td>
        </tr>
      </>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Controls Bar */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#0A1628] dark:bg-[#050505] dark:border-b dark:border-[#20232B] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs uppercase tracking-wider text-[#D4AE5D] dark:text-[#60A5FA] font-semibold">
              {isSinglePageReceipt ? 'Print-Ready A4 Receipt' : 'Print-Ready A4 Fee Bill'}
            </div>
            <div className="text-sm font-semibold truncate">
              {docMeta.subject} · {docMeta.num} · {client.name}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#C59B43] hover:bg-[#D4AE5D] text-black dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => void handlePrint()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#132644] hover:bg-[#1B3359] text-white border border-[#2A4773] dark:bg-[#101010] dark:hover:bg-[#16181E] dark:border-[#20232B] transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print A4</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#132644] hover:bg-[#1B3359] text-white border border-[#2A4773] dark:bg-[#101010] dark:hover:bg-[#16181E] dark:border-[#20232B] transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {(pdfError || shareNote) && (
          <div
            className={`px-6 py-2 text-xs ${
              pdfError
                ? 'bg-red-50 text-red-800 border-b border-red-200'
                : 'bg-emerald-50 text-emerald-800 border-b border-emerald-200'
            }`}
          >
            {pdfError || shareNote}
          </div>
        )}

        {/* Scrollable A4 Sheet(s) */}
        <div className="flex-1 overflow-y-auto bg-slate-200 dark:bg-black p-4 sm:p-6 space-y-6">
          {/* PAGE 1 SHEET */}
          <div className="mx-auto max-w-[794px] bg-white text-black shadow-lg border border-slate-300 p-8 sm:p-12 font-serif-legal">
            <SampleLetterhead settings={settings} />

            {/* Doc No & Date */}
            <div className="flex flex-wrap items-center justify-between text-[13px] mt-3 mb-7">
              <div>
                {docMeta.numLabel} – {docMeta.num}
              </div>
              <div>Dated - {docMeta.dotDate}</div>
            </div>

            {/* To Block */}
            <div className="text-[13px] leading-relaxed mb-6">
              <div>To,</div>
              <div className="pl-10 mt-1">
                <div className="font-bold">{client.name}</div>
                {client.address?.trim() && <div>R/o - {client.address.trim()}</div>}
                <div>Mob - {client.phone}</div>
                {client.email?.trim() && <div className="text-slate-600">Email - {client.email}</div>}
              </div>
            </div>

            {/* Subject & Intro */}
            <div className="text-[14px] font-bold mb-4">
              <span>Subject : </span>
              <span className="underline">{docMeta.subject}</span>
            </div>

            <div className="text-[13px] mb-3">Dear Sir / Madam,</div>
            <p className="text-[13px] leading-relaxed mb-5 indent-8">{docMeta.intro}</p>

            {/* Sample-Style S.No. | Particulars | Amount Table */}
            <div className="border border-slate-800 overflow-hidden mb-6">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 font-bold text-center">
                    <th className="border-r border-slate-800 px-2.5 py-1.5 w-14">S.No.</th>
                    <th className="border-r border-slate-800 px-3 py-1.5">Particulars</th>
                    <th className="px-3 py-1.5 w-32">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {renderTableBody()}
                  <tr className="border-t border-slate-800">
                    <td colSpan={3} className="px-3 py-2 text-right font-bold underline">
                      {docMeta.words}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="text-[13px] mb-10">Regards,</div>

            {/* Signature (Left) & UPI QR (Right for Bills) */}
            <div className="flex flex-wrap items-end justify-between gap-6 pt-2">
              <div>
                {settings.signatureDataUrl && (
                  <img
                    src={settings.signatureDataUrl}
                    alt="Advocate Signature"
                    className="h-11 object-contain mb-1"
                  />
                )}
                <div className="text-[14px] font-bold">{settings.advocateName}</div>
                <div className="text-[13px] italic font-semibold">
                  {settings.designation || 'Advocate'}
                </div>
                {settings.enrollmentNo && (
                  <div className="text-[11px] text-slate-600">
                    Enrolment: {settings.enrollmentNo}
                  </div>
                )}
              </div>

              {payload.docType === 'BILL' && (qrSrc || upiHandle) && (
                <div className="flex items-end gap-3 ml-auto">
                  <div className="text-[11px] leading-snug text-right max-w-[165px]">
                    For your convenience, please use the attached QR code or UPI ID for online
                    payments.
                  </div>
                  <div className="text-center shrink-0">
                    {upiHandle && (
                      <div className="text-[11px] leading-tight mb-1">
                        <div>{settings.upiLabel || 'Google Pay / PhonePe'}</div>
                        <div>@</div>
                        <div className="font-bold font-mono-tabular">{upiHandle}</div>
                      </div>
                    )}
                    {qrSrc && (
                      <img
                        src={qrSrc}
                        alt="UPI Payment QR"
                        className="w-20 h-20 object-contain border border-slate-200 mx-auto"
                      />
                    )}
                  </div>
                </div>
              )}

              {payload.docType === 'RECEIPT' && (
                <div className="text-right ml-auto">
                  <div className="w-44 border-t border-slate-500 pt-1 text-xs font-bold">
                    Client: {client.name}
                  </div>
                  <div className="text-[11px] text-slate-600">Received / Acknowledged</div>
                </div>
              )}
            </div>
          </div>

          {/* PAGE 2 SHEET (TERMS AND CONDITIONS - ADVOCATE FEE BILL) */}
          {!isSinglePageReceipt && (
            <div className="mx-auto max-w-[794px] bg-white text-black shadow-lg border border-slate-300 p-8 sm:p-12 font-serif-legal">
              <SampleLetterhead settings={settings} />

              <h3 className="text-[15px] font-bold underline mt-5 mb-5">
                Terms and Conditions - Advocate Fee Bill
              </h3>

              <div className="space-y-4 text-[13px] leading-relaxed">
                {clauses.map((clause, i) => {
                  const lines = String(clause)
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (lines.length === 0) return null;
                  return (
                    <div key={i} className="pl-3 space-y-1.5">
                      <div>{lines[0]}</div>
                      {lines.length > 1 && (
                        <ul className="list-disc pl-10 space-y-1">
                          {lines.slice(1).map((sub, j) => (
                            <li key={j}>{sub.replace(/^[-•*]\s*/, '')}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const SampleLetterhead: React.FC<{ settings: BillingSettings }> = ({ settings }) => {
  const thirdLine = (settings.courtLine || settings.officeName || '').trim();
  const showThirdLine =
    Boolean(thirdLine) && thirdLine.toLowerCase() !== (settings.advocateName || '').toLowerCase();
  const addrLines = (settings.officeAddress || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-2">
        <div className="flex items-start gap-3">
          {settings.officeLogoDataUrl && (
            <img
              src={settings.officeLogoDataUrl}
              alt="Chamber Logo"
              className="w-12 h-12 object-contain shrink-0"
            />
          )}
          <div className="text-[14px] font-bold leading-snug">
            <div>{settings.advocateName || 'Advocate'}</div>
            <div>
              {settings.designation || 'Advocate'}
              {settings.enrollmentNo ? ` (Enrol. ${settings.enrollmentNo})` : ''}
            </div>
            {showThirdLine && <div>{thirdLine}</div>}
          </div>
        </div>

        <div className="text-left sm:text-right text-[13px] leading-snug">
          {addrLines.map((line, idx) => (
            <div key={idx} className="font-bold">
              {line}
            </div>
          ))}
          {settings.officePhone && <div>Mob. – {settings.officePhone}</div>}
        </div>
      </div>

      {/* Signature Solid Blue Horizontal Bar */}
      <div className="-mx-2 h-2 bg-[#2E6DA4]" />
    </div>
  );
};
