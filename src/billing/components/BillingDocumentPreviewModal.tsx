import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Download, Printer, Share2, X } from 'lucide-react';
import {
  downloadBillingPdf,
  generateBillingDocumentPdf,
  getBillingDocFilename,
  type BillingPdfPayload,
} from '../billingPdfGenerator';
import { amountToIndianWords, formatINR, formatIsoDateDisplay } from '../utils';
import {
  CHAMBER_DURATION,
  CHAMBER_EASE,
  ChamberButton,
} from '../../components/ui/ChamberPrimitives';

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
    return () => {
      active = false;
    };
  }, [payload]);

  const { client, billingCase, settings } = payload;
  const hasCase = Boolean(billingCase?.caseNumber?.trim());

  const docMeta =
    payload.docType === 'QUOTATION'
      ? {
          title: 'QUOTATION',
          num: payload.quotation.documentNumber,
          date: formatIsoDateDisplay(payload.quotation.issueDate),
          words: amountToIndianWords(payload.quotation.feeBreakdown.total),
        }
      : payload.docType === 'BILL'
        ? {
            title: 'BILL (DEMAND)',
            num: payload.bill.documentNumber,
            date: formatIsoDateDisplay(payload.bill.billDate),
            words: amountToIndianWords(payload.bill.totalDueThisBill),
          }
        : payload.docType === 'RECEIPT'
          ? {
              title: 'RECEIPT',
              num: payload.receipt.documentNumber,
              date: formatIsoDateDisplay(payload.receipt.paymentDate),
              words: payload.receipt.amountInWords,
            }
          : payload.docType === 'REFUND_VOUCHER'
            ? {
                title: 'REFUND VOUCHER',
                num: payload.refund.voucherNumber,
                date: formatIsoDateDisplay(payload.refund.refundDate),
                words: payload.refund.amountInWords,
              }
            : {
                title: 'CREDIT NOTE',
                num: payload.creditNote.creditNoteNumber,
                date: formatIsoDateDisplay(payload.creditNote.createdAt.slice(0, 10)),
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
          title: `${docMeta.title} ${docMeta.num}`,
          text: `${settings.officeName} — ${docMeta.title} ${docMeta.num} for ${client.name}`,
          files: [file],
        });
        return;
      } catch {
        // Fallback to download if share cancelled or unsupported
      }
    }
    downloadBillingPdf(fileName, bytes);
    setShareNote(`PDF downloaded as ${fileName} for sharing.`);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
      className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 6 }}
        transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
        className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#7DD3FC]/25 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Top Controls Bar */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#0A1628] dark:bg-[#0B0B0B] border-b border-transparent dark:border-[#20232B] text-white flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-wider text-[#C59B43] dark:text-[#60A5FA] font-semibold">
              2-Page Print-Ready A4 Preview
            </div>
            <div className="text-sm font-semibold truncate">
              {docMeta.title} · {docMeta.num} · {client.name}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ChamberButton
              variant="gold"
              size="sm"
              onClick={() => void handleDownload()}
              icon={<Download className="w-3.5 h-3.5" />}
            >
              Download PDF
            </ChamberButton>
            <ChamberButton
              variant="translucent"
              size="sm"
              onClick={() => void handlePrint()}
              icon={<Printer className="w-3.5 h-3.5" />}
            >
              Print A4
            </ChamberButton>
            <ChamberButton
              variant="translucent"
              size="sm"
              onClick={() => void handleShare()}
              icon={<Share2 className="w-3.5 h-3.5" />}
            >
              Share
            </ChamberButton>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {(pdfError || shareNote) && (
          <div
            className={`px-6 py-2 text-xs ${
              pdfError
                ? 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border-b border-red-200 dark:border-red-900'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-b border-emerald-200 dark:border-emerald-900'
            }`}
          >
            {pdfError || shareNote}
          </div>
        )}

        {/* Scrollable 2-Page A4 Sheets */}
        <div className="flex-1 overflow-y-auto bg-slate-200 dark:bg-[#050505] p-4 sm:p-6 space-y-6">
          {/* PAGE 1 SHEET */}
          <div className="mx-auto max-w-[794px] bg-white text-slate-900 shadow-lg border border-slate-300 overflow-hidden">
            <div className="h-2.5 bg-[#0A1628]" />
            <div className="h-1 bg-[#C59B43]" />
            <div className="p-6 sm:p-10 space-y-6">
              {/* Letterhead */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-5">
                <div className="flex items-start gap-3">
                  {settings.officeLogoDataUrl && (
                    <img
                      src={settings.officeLogoDataUrl}
                      alt="Chamber Logo"
                      className="w-14 h-14 object-contain shrink-0 rounded border border-slate-200 p-1"
                    />
                  )}
                  <div>
                    <h2 className="font-serif-legal text-xl font-bold text-[#0A1628]">
                      {settings.officeName}
                    </h2>
                    <p className="text-xs font-semibold text-slate-800">
                      {settings.advocateName}
                      {settings.enrollmentNo ? ` · Enrolment: ${settings.enrollmentNo}` : ''}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {settings.officeAddress}
                      {settings.officePhone ? ` · Ph: ${settings.officePhone}` : ''}
                    </p>
                  </div>
                </div>

                <div className="bg-[#0A1628] text-white px-4 py-3 rounded-lg text-center min-w-[190px] shrink-0">
                  <div className="text-[11px] font-bold tracking-wider text-[#C59B43]">
                    {docMeta.title}
                  </div>
                  <div className="text-sm font-bold font-mono-tabular mt-0.5">{docMeta.num}</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">Date: {docMeta.date}</div>
                </div>
              </div>

              {/* Client & Conditional Case Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Bill To / Client Particulars
                  </div>
                  <div className="text-sm font-bold text-[#0A1628] mt-1">{client.name}</div>
                  <div className="text-xs text-slate-700 mt-0.5 whitespace-pre-line">
                    {client.address}
                  </div>
                  <div className="text-xs text-slate-800 font-medium mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                    <span>Phone: +91 {client.phone}</span>
                    {client.aadhaarMasked && <span>Aadhaar: {client.aadhaarMasked}</span>}
                  </div>
                </div>

                {hasCase && billingCase && (
                  <div className="sm:border-l sm:border-slate-200 sm:pl-4">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Case / Matter Details
                    </div>
                    <div className="text-xs font-bold text-[#0A1628] mt-1">
                      Case No.: {billingCase.caseNumber}
                    </div>
                    <div className="text-xs text-slate-700 mt-0.5">
                      Court: {billingCase.courtName || "Hon'ble Court"}
                    </div>
                    {billingCase.caseTitle && (
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {billingCase.caseTitle}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Document Body Table */}
              {payload.docType === 'QUOTATION' && (
                <PreviewTable
                  headers={['Particulars (Proceeding Quotation)', 'Amount (INR)']}
                  rows={[
                    ['Professional Fee', formatINR(payload.quotation.feeBreakdown.professionalFee, true)],
                    ['Filing / Court Fees', formatINR(payload.quotation.feeBreakdown.filingCourtFee, true)],
                    ['Other Charges / Clerkage', formatINR(payload.quotation.feeBreakdown.otherCharges, true)],
                    ['Total Estimated Proceeding Fee', formatINR(payload.quotation.feeBreakdown.total, true), true],
                    ['Advance / Paid Till Date', formatINR(payload.quotation.totalPaid, true)],
                    ...(payload.quotation.lateFeesTotal > 0
                      ? [['Late Fees Accrued', formatINR(payload.quotation.lateFeesTotal, true)] as [string, string]]
                      : []),
                    [
                      payload.quotation.balance === 0 ? 'Remaining Balance (Nil balance)' : 'Remaining Balance Payable',
                      payload.quotation.balance === 0 ? 'Nil (₹0)' : formatINR(payload.quotation.balance, true),
                      true,
                    ],
                  ]}
                />
              )}

              {payload.docType === 'BILL' && (
                <PreviewTable
                  headers={[`Payment Demand (Ref: ${payload.quotation.documentNumber})`, 'Amount (INR)']}
                  rows={[
                    ['Quotation Total', formatINR(payload.bill.quotationTotalSnapshot, true)],
                    ['Paid So Far Prior to Bill', formatINR(payload.bill.paidSoFarSnapshot, true)],
                    ['Balance Before This Bill', formatINR(payload.bill.balanceBeforeBill, true)],
                    [
                      payload.bill.billingMonth
                        ? `Monthly Instalment Due (${payload.bill.billingMonth})`
                        : 'Current Instalment / Balance Demand',
                      formatINR(payload.bill.instalmentAmount, true),
                      true,
                    ],
                    ...(payload.bill.lateFeeAmount > 0
                      ? [
                          [
                            'Late Fee (Unpaid Past Due Date — Separate Line Item)',
                            formatINR(payload.bill.lateFeeAmount, true),
                            true,
                          ] as [string, string, boolean],
                        ]
                      : []),
                    ['Total Due This Bill', formatINR(payload.bill.totalDueThisBill, true), true],
                    ['Due Date', formatIsoDateDisplay(payload.bill.dueDate)],
                  ]}
                />
              )}

              {payload.docType === 'RECEIPT' && (
                <PreviewTable
                  headers={[`Receipt Breakdown (Ref: ${payload.receipt.referencedDocNumber})`, 'Amount (INR)']}
                  rows={[
                    ['Professional Fee Component', formatINR(payload.receipt.feeBreakdown.professionalFee, true)],
                    ['Filing / Court Fee Component', formatINR(payload.receipt.feeBreakdown.filingCourtFee, true)],
                    ['Other Charges Component', formatINR(payload.receipt.feeBreakdown.otherCharges, true)],
                    ['Amount Received', formatINR(payload.receipt.amountReceived, true), true],
                    ['Payment Mode', `${payload.receipt.paymentMethod}${payload.receipt.referenceNumber ? ` (${payload.receipt.referenceNumber})` : ''}`],
                    ['Quotation Total', formatINR(payload.receipt.quotationTotalSnapshot, true)],
                    ['Total Paid To Date', formatINR(payload.receipt.totalPaidAfterReceipt, true)],
                    [
                      `Remaining Balance (${payload.receipt.balanceLabel})`,
                      payload.receipt.remainingBalanceAfterReceipt === 0
                        ? 'Nil (₹0)'
                        : formatINR(payload.receipt.remainingBalanceAfterReceipt, true),
                      true,
                    ],
                  ]}
                />
              )}

              {payload.docType === 'REFUND_VOUCHER' && (
                <PreviewTable
                  headers={['Pre-Filing Refund Computation', 'Amount (INR)']}
                  rows={[
                    ['Has Matter Been Filed?', 'No (Pre-Filing Withdrawal)'],
                    ['Professional Fee Paid', formatINR(payload.refund.professionalFeePaid, true)],
                    [
                      `Professional Fee Refunded (${payload.refund.profFeeRefundChoice === 'full' ? 'Full 100%' : 'Half 50%'})`,
                      formatINR(payload.refund.professionalFeeRefunded, true),
                    ],
                    ['Filing / Court Fees Paid', formatINR(payload.refund.filingFeePaid, true)],
                    ['Filing / Court Fees Refunded (100%)', formatINR(payload.refund.filingFeeRefunded, true)],
                    ['Total Refund Issued', formatINR(payload.refund.totalRefundAmount, true), true],
                    ['Referenced Receipts', payload.refund.referencedReceiptNumbers.join(', ') || 'N/A'],
                  ]}
                />
              )}

              {payload.docType === 'CREDIT_NOTE' && (
                <PreviewTable
                  headers={['Credit / Cancellation Note', 'Value']}
                  rows={[
                    ['Target Document', `${payload.creditNote.targetDocType} ${payload.creditNote.targetDocNumber}`],
                    ['Amount Adjusted', formatINR(payload.creditNote.amountAdjusted, true), true],
                    ['Reason', payload.creditNote.reason],
                  ]}
                />
              )}

              {/* Amount in Words */}
              <div className="bg-[#FEF9EE] border border-[#C59B43]/50 rounded-lg p-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Amount in Words (Indian Format)
                </div>
                <div className="text-xs font-bold text-[#0A1628] mt-0.5">{docMeta.words}</div>
              </div>

              {/* Advocate Signature */}
              <div className="flex items-end justify-between pt-4">
                <div className="text-[11px] text-slate-400">
                  Page 1 of 2 · Continued on Page 2 (Terms &amp; Conditions of Service)
                </div>
                <div className="text-right">
                  {settings.signatureDataUrl && (
                    <img
                      src={settings.signatureDataUrl}
                      alt="Advocate Signature"
                      className="h-10 object-contain ml-auto mb-1"
                    />
                  )}
                  <div className="w-44 border-t border-slate-800 pt-1 text-xs font-bold text-[#0A1628]">
                    {settings.advocateName}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Authorised Signatory · {docMeta.date}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* PAGE 2 SHEET: TERMS & CONDITIONS OF SERVICE */}
          <div className="mx-auto max-w-[794px] bg-white text-slate-900 shadow-lg border border-slate-300 overflow-hidden">
            <div className="h-2.5 bg-[#0A1628]" />
            <div className="h-1 bg-[#C59B43]" />
            <div className="p-6 sm:p-10 space-y-5">
              <div className="text-center border-b-2 border-[#C59B43] pb-3">
                <h3 className="font-serif-legal text-lg font-bold text-[#0A1628]">
                  TERMS &amp; CONDITIONS OF SERVICE
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {settings.officeName} · Document: {docMeta.num} · Client: {client.name}
                </p>
              </div>

              <div className="space-y-3">
                {settings.termsClauses.map((clause, i) => (
                  <div
                    key={i}
                    className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs sm:text-[13px] text-slate-800 leading-relaxed"
                  >
                    {clause}
                  </div>
                ))}
              </div>

              <div className="pt-8 border-t border-slate-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-6">
                  Acknowledgement &amp; Execution
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                  <div>
                    {settings.signatureDataUrl && (
                      <img
                        src={settings.signatureDataUrl}
                        alt="Advocate Signature"
                        className="h-10 object-contain mb-1"
                      />
                    )}
                    <div className="border-t border-slate-800 pt-1.5 text-xs font-bold text-[#0A1628]">
                      Advocate: {settings.advocateName}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Place: ___________________ · Date: {docMeta.date}
                    </div>
                  </div>
                  <div className="sm:pt-10">
                    <div className="border-t border-slate-800 pt-1.5 text-xs font-bold text-[#0A1628]">
                      Client: {client.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      Place: ___________________ · Date: ____________
                    </div>
                  </div>
                </div>
              </div>

              <div className="text-center text-[11px] text-slate-400 pt-2">
                Page 2 of 2 · Terms &amp; Conditions of Service
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

const PreviewTable: React.FC<{
  headers: [string, string];
  rows: Array<[string, string, boolean?]>;
}> = ({ headers, rows }) => (
  <div className="border border-slate-200 rounded-lg overflow-hidden">
    <table className="w-full text-xs">
      <thead>
        <tr className="bg-[#0A1628] text-white">
          <th className="text-left px-3.5 py-2.5 font-semibold">{headers[0]}</th>
          <th className="text-right px-3.5 py-2.5 font-semibold">{headers[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, val, bold], idx) => (
          <tr
            key={idx}
            className={`border-t border-slate-200 ${
              bold ? 'bg-[#FEF9EE] font-bold text-[#0A1628]' : idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'
            }`}
          >
            <td className="px-3.5 py-2">{label}</td>
            <td className="px-3.5 py-2 text-right font-mono-tabular">{val}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
