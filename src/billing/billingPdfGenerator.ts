import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type {
  BillingBill,
  BillingCase,
  BillingClient,
  BillingCreditNote,
  BillingDocType,
  BillingQuotation,
  BillingReceipt,
  BillingRefund,
  BillingSettings,
} from './types';
import { amountToIndianWords, formatINR, formatIsoDateDisplay } from './utils';

export type BillingPdfPayload =
  | {
      docType: 'QUOTATION';
      quotation: BillingQuotation;
      client: BillingClient;
      billingCase?: BillingCase;
      settings: BillingSettings;
    }
  | {
      docType: 'BILL';
      bill: BillingBill;
      quotation: BillingQuotation;
      client: BillingClient;
      billingCase?: BillingCase;
      settings: BillingSettings;
    }
  | {
      docType: 'RECEIPT';
      receipt: BillingReceipt;
      quotation?: BillingQuotation;
      bill?: BillingBill;
      client: BillingClient;
      billingCase?: BillingCase;
      settings: BillingSettings;
    }
  | {
      docType: 'REFUND_VOUCHER';
      refund: BillingRefund;
      quotation: BillingQuotation;
      client: BillingClient;
      billingCase?: BillingCase;
      settings: BillingSettings;
    }
  | {
      docType: 'CREDIT_NOTE';
      creditNote: BillingCreditNote;
      quotation?: BillingQuotation;
      client: BillingClient;
      billingCase?: BillingCase;
      settings: BillingSettings;
    };

const NAVY = rgb(10 / 255, 22 / 255, 40 / 255);
const GOLD = rgb(197 / 255, 155 / 255, 67 / 255);
const SLATE_DARK = rgb(30 / 255, 41 / 255, 59 / 255);
const SLATE_MUTED = rgb(100 / 255, 116 / 255, 139 / 255);
const BORDER_LIGHT = rgb(203 / 255, 213 / 255, 225 / 255);
const BG_TINT = rgb(248 / 255, 250 / 255, 252 / 255);
const BG_GOLD_TINT = rgb(254 / 255, 249 / 255, 238 / 255);
const GREEN_DARK = rgb(22 / 255, 101 / 255, 52 / 255);
const RED_DARK = rgb(153 / 255, 27 / 255, 27 / 255);

const RUPEE_CHAR = '\u20B9';

function sanitizeWinAnsiSegment(text: string): string {
  return String(text || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, '');
}

function drawVectorRupee(
  page: PDFPage,
  x: number,
  y: number,
  size: number,
  color: ReturnType<typeof rgb>,
  bold: boolean
): number {
  const w = size * 0.44;
  const h = size * 0.68;
  const thickness = bold ? Math.max(0.85, size * 0.088) : Math.max(0.65, size * 0.068);
  const topY = y + h;
  const midBarY = y + h * 0.72;
  const bellyBottomY = y + h * 0.34;
  const stemX = x + w * 0.45;

  // Top bar
  page.drawLine({
    start: { x, y: topY },
    end: { x: x + w, y: topY },
    thickness,
    color,
  });
  // Second horizontal bar
  page.drawLine({
    start: { x, y: midBarY },
    end: { x: x + w, y: midBarY },
    thickness,
    color,
  });
  // Right curve approximation from top down to belly bottom and left
  page.drawLine({
    start: { x: stemX, y: topY },
    end: { x: x + w * 0.78, y: midBarY },
    thickness,
    color,
  });
  page.drawLine({
    start: { x: x + w * 0.78, y: midBarY },
    end: { x: x + w * 0.76, y: y + h * 0.48 },
    thickness,
    color,
  });
  page.drawLine({
    start: { x: x + w * 0.76, y: y + h * 0.48 },
    end: { x: x + w * 0.48, y: bellyBottomY },
    thickness,
    color,
  });
  page.drawLine({
    start: { x: x + w * 0.48, y: bellyBottomY },
    end: { x: x + w * 0.08, y: bellyBottomY },
    thickness,
    color,
  });
  // Diagonal leg down to bottom-right
  page.drawLine({
    start: { x: x + w * 0.14, y: bellyBottomY },
    end: { x: x + w * 0.88, y },
    thickness,
    color,
  });

  return size * 0.56;
}

function measureTextWithRupee(font: PDFFont, text: string, size: number): number {
  const parts = String(text || '').split(RUPEE_CHAR);
  let total = 0;
  for (let i = 0; i < parts.length; i += 1) {
    const clean = sanitizeWinAnsiSegment(parts[i]);
    if (clean) {
      total += font.widthOfTextAtSize(clean, size);
    }
    if (i < parts.length - 1) {
      total += size * 0.56;
    }
  }
  return total;
}

function drawTextWithRupee(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    size: number;
    font: PDFFont;
    color?: ReturnType<typeof rgb>;
    bold?: boolean;
    align?: 'left' | 'right' | 'center';
    maxWidth?: number;
  }
): void {
  const {
    x,
    y,
    size,
    font,
    color = SLATE_DARK,
    bold = false,
    align = 'left',
  } = options;

  const totalWidth = measureTextWithRupee(font, text, size);
  let cursorX = x;
  if (align === 'right') cursorX = x - totalWidth;
  if (align === 'center') cursorX = x - totalWidth / 2;

  const parts = String(text || '').split(RUPEE_CHAR);
  for (let i = 0; i < parts.length; i += 1) {
    const clean = sanitizeWinAnsiSegment(parts[i]);
    if (clean) {
      page.drawText(clean, { x: cursorX, y, size, font, color });
      cursorX += font.widthOfTextAtSize(clean, size);
    }
    if (i < parts.length - 1) {
      cursorX += drawVectorRupee(page, cursorX, y, size, color, bold);
    }
  }
}

function wrapTextLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureTextWithRupee(font, candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function decodeImageDataUrl(dataUrl?: string): { mime: 'png' | 'jpg'; bytes: Uint8Array } | null {
  if (!dataUrl) return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'png' ? 'png' : 'jpg';
  const b64 = match[2];
  try {
    if (typeof Buffer !== 'undefined') {
      return { mime, bytes: new Uint8Array(Buffer.from(b64, 'base64')) };
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return { mime, bytes };
  } catch {
    return null;
  }
}

function getDocumentHeaderMeta(payload: BillingPdfPayload): {
  badge: string;
  docNumber: string;
  dateStr: string;
  subRef?: string;
} {
  switch (payload.docType) {
    case 'QUOTATION':
      return {
        badge: 'QUOTATION',
        docNumber: payload.quotation.documentNumber,
        dateStr: formatIsoDateDisplay(payload.quotation.issueDate),
        subRef: `Mode: ${
          payload.quotation.paymentMode === 'full'
            ? 'Full Payment'
            : payload.quotation.paymentMode === 'part'
              ? 'Part Payment (Advance)'
              : 'Monthly Instalment'
        }`,
      };
    case 'BILL':
      return {
        badge: 'BILL (DEMAND)',
        docNumber: payload.bill.documentNumber,
        dateStr: formatIsoDateDisplay(payload.bill.billDate),
        subRef: `Ref Quotation: ${payload.quotation.documentNumber}`,
      };
    case 'RECEIPT':
      return {
        badge: 'RECEIPT',
        docNumber: payload.receipt.documentNumber,
        dateStr: formatIsoDateDisplay(payload.receipt.paymentDate),
        subRef: `Against: ${payload.receipt.referencedDocNumber}`,
      };
    case 'REFUND_VOUCHER':
      return {
        badge: 'REFUND VOUCHER',
        docNumber: payload.refund.voucherNumber,
        dateStr: formatIsoDateDisplay(payload.refund.refundDate),
        subRef: `Ref Quotation: ${payload.quotation.documentNumber}`,
      };
    case 'CREDIT_NOTE':
      return {
        badge: 'CREDIT NOTE',
        docNumber: payload.creditNote.creditNoteNumber,
        dateStr: formatIsoDateDisplay(payload.creditNote.createdAt.slice(0, 10)),
        subRef: `Ref ${payload.creditNote.targetDocType}: ${payload.creditNote.targetDocNumber}`,
      };
  }
}

/**
 * Generates a strict 2-page print-ready A4 PDF for any Billing document.
 * Page 1: Chamber Letterhead, Client (+ Case/Court only if case number exists), Breakdown & Totals, Advocate Signature.
 * Page 2: Editable Terms & Conditions of Service + Advocate & Client Execution Signatures, Place & Date.
 */
export async function generateBillingDocumentPdf(payload: BillingPdfPayload): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const [pageW, pageH] = PageSizes.A4; // 595.28 x 841.89 pt
  const marginX = 42;
  const contentW = pageW - marginX * 2;
  const meta = getDocumentHeaderMeta(payload);
  const { client, billingCase, settings } = payload;

  // ==================== PAGE 1 ====================
  const page1 = pdf.addPage(PageSizes.A4);

  // Top navy banner strip
  page1.drawRectangle({
    x: 0,
    y: pageH - 12,
    width: pageW,
    height: 12,
    color: NAVY,
  });
  page1.drawRectangle({
    x: 0,
    y: pageH - 15,
    width: pageW,
    height: 3,
    color: GOLD,
  });

  let y = pageH - 42;

  // Optional Advocate Office Logo
  let logoOffset = 0;
  const decodedLogo = decodeImageDataUrl(settings.officeLogoDataUrl);
  if (decodedLogo) {
    try {
      const img =
        decodedLogo.mime === 'png'
          ? await pdf.embedPng(decodedLogo.bytes)
          : await pdf.embedJpg(decodedLogo.bytes);
      const dims = img.scaleToFit(54, 54);
      page1.drawImage(img, {
        x: marginX,
        y: y - dims.height + 10,
        width: dims.width,
        height: dims.height,
      });
      logoOffset = dims.width + 12;
    } catch {
      // Ignore malformed image data cleanly
    }
  }

  // Left: Advocate / Office Header
  drawTextWithRupee(page1, settings.officeName || 'Advocate Chambers', {
    x: marginX + logoOffset,
    y,
    size: 15,
    font: fontBold,
    color: NAVY,
    bold: true,
  });
  drawTextWithRupee(
    page1,
    `${settings.advocateName}${settings.enrollmentNo ? `  |  Enrolment: ${settings.enrollmentNo}` : ''}`,
    {
      x: marginX + logoOffset,
      y: y - 16,
      size: 9.5,
      font: fontBold,
      color: SLATE_DARK,
      bold: true,
    }
  );
  const addrLines = wrapTextLines(
    `${settings.officeAddress}${settings.officePhone ? ` | Ph: ${settings.officePhone}` : ''}`,
    fontRegular,
    8.5,
    contentW - logoOffset - 190
  );
  addrLines.slice(0, 2).forEach((line, idx) => {
    drawTextWithRupee(page1, line, {
      x: marginX + logoOffset,
      y: y - 30 - idx * 11,
      size: 8.5,
      font: fontRegular,
      color: SLATE_MUTED,
    });
  });

  // Right: Document Badge Box
  const badgeBoxW = 175;
  const badgeBoxX = pageW - marginX - badgeBoxW;
  page1.drawRectangle({
    x: badgeBoxX,
    y: y - 42,
    width: badgeBoxW,
    height: 54,
    color: NAVY,
  });
  drawTextWithRupee(page1, meta.badge, {
    x: badgeBoxX + badgeBoxW / 2,
    y: y - 4,
    size: 11,
    font: fontBold,
    color: GOLD,
    bold: true,
    align: 'center',
  });
  drawTextWithRupee(page1, meta.docNumber, {
    x: badgeBoxX + badgeBoxW / 2,
    y: y - 20,
    size: 10.5,
    font: fontBold,
    color: rgb(1, 1, 1),
    bold: true,
    align: 'center',
  });
  drawTextWithRupee(page1, `Date: ${meta.dateStr}`, {
    x: badgeBoxX + badgeBoxW / 2,
    y: y - 34,
    size: 8.5,
    font: fontRegular,
    color: rgb(226 / 255, 232 / 255, 240 / 255),
    align: 'center',
  });

  y -= 64;
  page1.drawLine({
    start: { x: marginX, y },
    end: { x: pageW - marginX, y },
    thickness: 1,
    color: BORDER_LIGHT,
  });
  y -= 18;

  // Client & Case Box (Case & Court shown ONLY if caseNumber exists)
  const hasCaseNumber = Boolean(billingCase?.caseNumber && billingCase.caseNumber.trim());
  const clientAddrWrapped = wrapTextLines(client.address, fontRegular, 9, hasCaseNumber ? 245 : 400);
  const clientBoxH = Math.max(76, 46 + clientAddrWrapped.slice(0, 3).length * 12 + (client.aadhaarMasked ? 14 : 0));

  page1.drawRectangle({
    x: marginX,
    y: y - clientBoxH,
    width: contentW,
    height: clientBoxH,
    color: BG_TINT,
    borderColor: BORDER_LIGHT,
    borderWidth: 0.8,
  });

  let cy = y - 15;
  drawTextWithRupee(page1, 'BILL TO / CLIENT PARTICULARS', {
    x: marginX + 12,
    y: cy,
    size: 8,
    font: fontBold,
    color: SLATE_MUTED,
    bold: true,
  });
  cy -= 14;
  drawTextWithRupee(page1, client.name, {
    x: marginX + 12,
    y: cy,
    size: 11,
    font: fontBold,
    color: NAVY,
    bold: true,
  });
  cy -= 13;
  for (const line of clientAddrWrapped.slice(0, 3)) {
    drawTextWithRupee(page1, line, {
      x: marginX + 12,
      y: cy,
      size: 8.8,
      font: fontRegular,
      color: SLATE_DARK,
    });
    cy -= 12;
  }
  drawTextWithRupee(page1, `Phone: +91 ${client.phone}`, {
    x: marginX + 12,
    y: cy,
    size: 8.8,
    font: fontBold,
    color: SLATE_DARK,
    bold: true,
  });
  if (client.aadhaarMasked) {
    drawTextWithRupee(page1, `Aadhaar: ${client.aadhaarMasked}`, {
      x: marginX + 145,
      y: cy,
      size: 8.8,
      font: fontRegular,
      color: SLATE_DARK,
    });
  }

  // Right column in Client box: Case & Court ONLY when caseNumber exists
  if (hasCaseNumber && billingCase) {
    const rightColX = marginX + 295;
    let ry = y - 15;
    drawTextWithRupee(page1, 'CASE / MATTER DETAILS', {
      x: rightColX,
      y: ry,
      size: 8,
      font: fontBold,
      color: SLATE_MUTED,
      bold: true,
    });
    ry -= 14;
    drawTextWithRupee(page1, `Case No.: ${billingCase.caseNumber}`, {
      x: rightColX,
      y: ry,
      size: 10,
      font: fontBold,
      color: NAVY,
      bold: true,
    });
    ry -= 14;
    const courtLines = wrapTextLines(
      `Court: ${billingCase.courtName || 'Hon\'ble Court'}`,
      fontRegular,
      8.8,
      contentW - 305
    );
    for (const cl of courtLines.slice(0, 2)) {
      drawTextWithRupee(page1, cl, {
        x: rightColX,
        y: ry,
        size: 8.8,
        font: fontRegular,
        color: SLATE_DARK,
      });
      ry -= 12;
    }
    if (billingCase.caseTitle) {
      drawTextWithRupee(page1, billingCase.caseTitle.slice(0, 42), {
        x: rightColX,
        y: ry,
        size: 8.2,
        font: fontRegular,
        color: SLATE_MUTED,
      });
    }
  }

  y -= clientBoxH + 16;
  if (meta.subRef) {
    drawTextWithRupee(page1, meta.subRef, {
      x: marginX,
      y,
      size: 9.2,
      font: fontBold,
      color: NAVY,
      bold: true,
    });
    y -= 16;
  }

  // Helper to draw structured table rows
  const drawTable = (
    headers: [string, string],
    rows: Array<{ label: string; value: string; bold?: boolean; highlight?: 'gold' | 'green' | 'red' }>
  ) => {
    const rowH = 22;
    // Header bar
    page1.drawRectangle({
      x: marginX,
      y: y - rowH,
      width: contentW,
      height: rowH,
      color: NAVY,
    });
    drawTextWithRupee(page1, headers[0], {
      x: marginX + 10,
      y: y - 15,
      size: 9,
      font: fontBold,
      color: rgb(1, 1, 1),
      bold: true,
    });
    drawTextWithRupee(page1, headers[1], {
      x: pageW - marginX - 10,
      y: y - 15,
      size: 9,
      font: fontBold,
      color: rgb(1, 1, 1),
      bold: true,
      align: 'right',
    });
    y -= rowH;

    rows.forEach((row, idx) => {
      const bg =
        row.highlight === 'gold'
          ? BG_GOLD_TINT
          : idx % 2 === 1
            ? BG_TINT
            : rgb(1, 1, 1);
      page1.drawRectangle({
        x: marginX,
        y: y - rowH,
        width: contentW,
        height: rowH,
        color: bg,
        borderColor: BORDER_LIGHT,
        borderWidth: 0.5,
      });
      const textColor =
        row.highlight === 'green'
          ? GREEN_DARK
          : row.highlight === 'red'
            ? RED_DARK
            : NAVY;
      drawTextWithRupee(page1, row.label, {
        x: marginX + 10,
        y: y - 15,
        size: row.bold ? 9.5 : 9,
        font: row.bold ? fontBold : fontRegular,
        color: textColor,
        bold: Boolean(row.bold),
      });
      drawTextWithRupee(page1, row.value, {
        x: pageW - marginX - 10,
        y: y - 15,
        size: row.bold ? 9.5 : 9,
        font: row.bold ? fontBold : fontRegular,
        color: textColor,
        bold: Boolean(row.bold),
        align: 'right',
      });
      y -= rowH;
    });
  };

  let summaryWords = '';
  let extraNoticeLines: string[] = [];

  if (payload.docType === 'QUOTATION') {
    const q = payload.quotation;
    const rows: Array<{ label: string; value: string; bold?: boolean; highlight?: 'gold' | 'green' | 'red' }> = [
      { label: 'Professional Fee', value: formatINR(q.feeBreakdown.professionalFee, true) },
      { label: 'Filing / Court Fees', value: formatINR(q.feeBreakdown.filingCourtFee, true) },
      { label: 'Other Charges / Clerkage / Misc.', value: formatINR(q.feeBreakdown.otherCharges, true) },
      { label: 'Total Estimated Proceeding Fee', value: formatINR(q.feeBreakdown.total, true), bold: true, highlight: 'gold' },
      { label: 'Advance / Paid Till Date', value: formatINR(q.totalPaid, true) },
    ];
    if (q.lateFeesTotal > 0) {
      rows.push({ label: 'Late Fees Accrued', value: formatINR(q.lateFeesTotal, true), highlight: 'red' });
    }
    if (q.paymentMode === 'monthly' && q.monthlyInstalmentAmount > 0) {
      rows.push({ label: 'Agreed Monthly Instalment (Auto-billed 1st of month)', value: formatINR(q.monthlyInstalmentAmount, true) });
    }
    rows.push({
      label: q.balance === 0 ? 'Remaining Balance (Nil balance)' : 'Remaining Balance Payable',
      value: q.balance === 0 ? 'Nil (₹0)' : formatINR(q.balance, true),
      bold: true,
      highlight: q.balance === 0 ? 'green' : 'gold',
    });
    drawTable(['PARTICULARS (PROCEEDING QUOTATION)', 'AMOUNT (INR)'], rows);
    summaryWords = amountToIndianWords(q.feeBreakdown.total);
    extraNoticeLines.push(`Quotation Status: ${q.status}`);
    if (q.notes) extraNoticeLines.push(`Notes: ${q.notes}`);
  } else if (payload.docType === 'BILL') {
    const b = payload.bill;
    const q = payload.quotation;
    const rows: Array<{ label: string; value: string; bold?: boolean; highlight?: 'gold' | 'green' | 'red' }> = [
      { label: `Quotation Total (${q.documentNumber})`, value: formatINR(b.quotationTotalSnapshot, true) },
      { label: 'Payments Received Prior to This Bill', value: formatINR(b.paidSoFarSnapshot, true) },
      { label: 'Total Balance Before This Bill', value: formatINR(b.balanceBeforeBill, true) },
      { label: b.billingMonth ? `Monthly Instalment Due (${b.billingMonth})` : 'Current Demand / Instalment Due', value: formatINR(b.instalmentAmount, true), bold: true },
    ];
    if (b.lateFeeAmount > 0) {
      rows.push({
        label: 'Late Fee (Unpaid Past Due Date — Separate Line Item)',
        value: formatINR(b.lateFeeAmount, true),
        bold: true,
        highlight: 'red',
      });
    }
    if (b.lateFeeWaived && b.lateFeeWaiverNote) {
      rows.push({
        label: `Late Fee Waived (${b.lateFeeWaiverNote})`,
        value: formatINR(0, true),
        highlight: 'green',
      });
    }
    rows.push({
      label: 'TOTAL AMOUNT DUE ON THIS BILL',
      value: formatINR(b.totalDueThisBill, true),
      bold: true,
      highlight: 'gold',
    });
    if (b.amountPaidAgainstBill > 0) {
      rows.push({
        label: 'Amount Paid Against This Bill',
        value: formatINR(b.amountPaidAgainstBill, true),
        highlight: 'green',
      });
    }
    drawTable(['PARTICULARS (PAYMENT DEMAND)', 'AMOUNT (INR)'], rows);
    summaryWords = amountToIndianWords(b.totalDueThisBill);
    extraNoticeLines.push(
      `Bill Status: ${b.status}   |   Due Date: ${formatIsoDateDisplay(b.dueDate)}   |   Late fee policy: ${formatINR(settings.lateFeeAmount)} after due date`
    );
    if (b.notes) extraNoticeLines.push(`Notes: ${b.notes}`);
  } else if (payload.docType === 'RECEIPT') {
    const r = payload.receipt;
    const rows: Array<{ label: string; value: string; bold?: boolean; highlight?: 'gold' | 'green' | 'red' }> = [
      { label: `Professional Fee Component (${r.receiptKind.replace('_', ' ')})`, value: formatINR(r.feeBreakdown.professionalFee, true) },
      { label: 'Filing / Court Fee Component', value: formatINR(r.feeBreakdown.filingCourtFee, true) },
      { label: 'Other Charges Component', value: formatINR(r.feeBreakdown.otherCharges, true) },
      { label: 'AMOUNT RECEIVED IN THIS RECEIPT', value: formatINR(r.amountReceived, true), bold: true, highlight: 'gold' },
      { label: 'Quotation Total Fee', value: formatINR(r.quotationTotalSnapshot, true) },
      { label: 'Total Payments Received To Date', value: formatINR(r.totalPaidAfterReceipt, true) },
      {
        label: `Remaining Balance (${r.balanceLabel})`,
        value: r.remainingBalanceAfterReceipt === 0 ? 'Nil (₹0)' : formatINR(r.remainingBalanceAfterReceipt, true),
        bold: true,
        highlight: r.remainingBalanceAfterReceipt === 0 ? 'green' : 'gold',
      },
    ];
    drawTable([`RECEIPT BREAKDOWN (REF: ${r.referencedDocNumber})`, 'AMOUNT (INR)'], rows);
    summaryWords = r.amountInWords;
    extraNoticeLines.push(
      `Mode of Payment: ${r.paymentMethod}${r.referenceNumber ? ` (Ref: ${r.referenceNumber})` : ''}   |   Settlement Status: ${r.balanceLabel}`
    );
    if (r.cancelled) {
      extraNoticeLines.push(`CANCELLED NOTE: ${r.cancellationNote || 'Cancelled via Credit Note'}`);
    } else if (r.notes) {
      extraNoticeLines.push(`Notes: ${r.notes}`);
    }
  } else if (payload.docType === 'REFUND_VOUCHER') {
    const rv = payload.refund;
    const rows: Array<{ label: string; value: string; bold?: boolean; highlight?: 'gold' | 'green' | 'red' }> = [
      { label: 'Matter Filed Status Verified', value: 'No (Pre-Filing Withdrawal)', highlight: 'green' },
      { label: 'Professional Fee Paid', value: formatINR(rv.professionalFeePaid, true) },
      {
        label: `Professional Fee Refunded (${rv.profFeeRefundChoice === 'full' ? 'Full - 100%' : 'Half - 50%'})`,
        value: formatINR(rv.professionalFeeRefunded, true),
      },
      { label: 'Filing / Court Fees Paid', value: formatINR(rv.filingFeePaid, true) },
      { label: 'Filing / Court Fees Refunded (Always 100%)', value: formatINR(rv.filingFeeRefunded, true) },
      { label: 'TOTAL REFUND PAYABLE / ISSUED', value: formatINR(rv.totalRefundAmount, true), bold: true, highlight: 'gold' },
    ];
    drawTable(['PRE-FILING REFUND COMPUTATION', 'AMOUNT (INR)'], rows);
    summaryWords = rv.amountInWords;
    extraNoticeLines.push(
      `Referenced Receipts: ${rv.referencedReceiptNumbers.join(', ') || 'N/A'}   |   Refund Mode: ${rv.refundMethod}`
    );
    extraNoticeLines.push(`Reason: ${rv.reason}`);
  } else {
    const cn = payload.creditNote;
    const rows: Array<{ label: string; value: string; bold?: boolean; highlight?: 'gold' | 'green' | 'red' }> = [
      { label: `Target Document (${cn.targetDocType})`, value: cn.targetDocNumber },
      { label: 'Credit Adjustment Applied to Balance', value: formatINR(cn.amountAdjusted, true), bold: true, highlight: 'gold' },
    ];
    drawTable(['CREDIT / CANCELLATION NOTE PARTICULARS', 'AMOUNT (INR)'], rows);
    summaryWords = amountToIndianWords(cn.amountAdjusted);
    extraNoticeLines.push(`Reason / Audit Note: ${cn.reason}`);
  }

  y -= 18;
  // Amount in words box
  page1.drawRectangle({
    x: marginX,
    y: y - 34,
    width: contentW,
    height: 34,
    color: BG_GOLD_TINT,
    borderColor: GOLD,
    borderWidth: 0.8,
  });
  drawTextWithRupee(page1, 'AMOUNT IN WORDS (INDIAN FORMAT)', {
    x: marginX + 10,
    y: y - 12,
    size: 7.5,
    font: fontBold,
    color: SLATE_MUTED,
    bold: true,
  });
  drawTextWithRupee(page1, summaryWords, {
    x: marginX + 10,
    y: y - 25,
    size: 9.5,
    font: fontBold,
    color: NAVY,
    bold: true,
  });
  y -= 48;

  for (const notice of extraNoticeLines) {
    const wrapped = wrapTextLines(notice, fontRegular, 8.8, contentW);
    for (const line of wrapped.slice(0, 2)) {
      drawTextWithRupee(page1, line, {
        x: marginX,
        y,
        size: 8.8,
        font: fontRegular,
        color: SLATE_DARK,
      });
      y -= 12;
    }
  }

  // Advocate Signature Block near bottom of Page 1
  const sigY = 82;
  const decodedSig = decodeImageDataUrl(settings.signatureDataUrl);
  if (decodedSig) {
    try {
      const sigImg =
        decodedSig.mime === 'png'
          ? await pdf.embedPng(decodedSig.bytes)
          : await pdf.embedJpg(decodedSig.bytes);
      const dims = sigImg.scaleToFit(120, 42);
      page1.drawImage(sigImg, {
        x: pageW - marginX - dims.width - 10,
        y: sigY + 18,
        width: dims.width,
        height: dims.height,
      });
    } catch {
      // Ignore malformed signature image
    }
  }
  page1.drawLine({
    start: { x: pageW - marginX - 180, y: sigY + 14 },
    end: { x: pageW - marginX, y: sigY + 14 },
    thickness: 0.8,
    color: NAVY,
  });
  drawTextWithRupee(page1, settings.advocateName || 'Advocate Signature', {
    x: pageW - marginX,
    y: sigY + 2,
    size: 9,
    font: fontBold,
    color: NAVY,
    bold: true,
    align: 'right',
  });
  drawTextWithRupee(page1, `Authorised Signatory | Date: ${meta.dateStr}`, {
    x: pageW - marginX,
    y: sigY - 10,
    size: 8,
    font: fontRegular,
    color: SLATE_MUTED,
    align: 'right',
  });

  drawTextWithRupee(
    page1,
    'Page 1 of 2 — Continued on Page 2 (Terms & Conditions of Service)',
    {
      x: pageW / 2,
      y: 26,
      size: 8,
      font: fontRegular,
      color: SLATE_MUTED,
      align: 'center',
    }
  );

  // ==================== PAGE 2 (TERMS & CONDITIONS OF SERVICE) ====================
  const page2 = pdf.addPage(PageSizes.A4);
  page2.drawRectangle({ x: 0, y: pageH - 12, width: pageW, height: 12, color: NAVY });
  page2.drawRectangle({ x: 0, y: pageH - 15, width: pageW, height: 3, color: GOLD });

  let y2 = pageH - 46;
  drawTextWithRupee(page2, 'TERMS & CONDITIONS OF SERVICE', {
    x: pageW / 2,
    y: y2,
    size: 14,
    font: fontBold,
    color: NAVY,
    bold: true,
    align: 'center',
  });
  y2 -= 16;
  drawTextWithRupee(
    page2,
    `${settings.officeName}  |  Document: ${meta.docNumber}  |  Client: ${client.name}`,
    {
      x: pageW / 2,
      y: y2,
      size: 9,
      font: fontRegular,
      color: SLATE_MUTED,
      align: 'center',
    }
  );
  y2 -= 14;
  page2.drawLine({
    start: { x: marginX, y: y2 },
    end: { x: pageW - marginX, y: y2 },
    thickness: 1,
    color: GOLD,
  });
  y2 -= 24;

  const clauses =
    settings.termsClauses && settings.termsClauses.length > 0
      ? settings.termsClauses
      : [];

  for (const clause of clauses) {
    const wrapped = wrapTextLines(clause, fontRegular, 10.2, contentW - 16);
    const boxH = Math.max(30, wrapped.length * 15 + 14);
    if (y2 - boxH < 175) break;
    page2.drawRectangle({
      x: marginX,
      y: y2 - boxH,
      width: contentW,
      height: boxH,
      color: BG_TINT,
      borderColor: BORDER_LIGHT,
      borderWidth: 0.7,
    });
    let cy2 = y2 - 16;
    for (const line of wrapped) {
      drawTextWithRupee(page2, line, {
        x: marginX + 10,
        y: cy2,
        size: 10.2,
        font: fontRegular,
        color: SLATE_DARK,
      });
      cy2 -= 15;
    }
    y2 -= boxH + 12;
  }

  // Execution & Acceptance Signatures at bottom of Page 2
  const execY = 135;
  page2.drawLine({
    start: { x: marginX, y: execY + 42 },
    end: { x: pageW - marginX, y: execY + 42 },
    thickness: 0.8,
    color: BORDER_LIGHT,
  });
  drawTextWithRupee(page2, 'ACKNOWLEDGEMENT & EXECUTION', {
    x: marginX,
    y: execY + 26,
    size: 9,
    font: fontBold,
    color: NAVY,
    bold: true,
  });

  if (decodedSig) {
    try {
      const sigImg =
        decodedSig.mime === 'png'
          ? await pdf.embedPng(decodedSig.bytes)
          : await pdf.embedJpg(decodedSig.bytes);
      const dims = sigImg.scaleToFit(110, 36);
      page2.drawImage(sigImg, {
        x: marginX + 10,
        y: execY - 30,
        width: dims.width,
        height: dims.height,
      });
    } catch {
      // Ignore signature embed error
    }
  }

  // Left: Advocate signature block
  page2.drawLine({
    start: { x: marginX, y: execY - 34 },
    end: { x: marginX + 205, y: execY - 34 },
    thickness: 0.8,
    color: NAVY,
  });
  drawTextWithRupee(page2, `Advocate: ${settings.advocateName}`, {
    x: marginX,
    y: execY - 46,
    size: 9,
    font: fontBold,
    color: NAVY,
    bold: true,
  });
  drawTextWithRupee(page2, `Place: ______________________   Date: ${meta.dateStr}`, {
    x: marginX,
    y: execY - 62,
    size: 8.5,
    font: fontRegular,
    color: SLATE_MUTED,
  });

  // Right: Client signature block
  const clientSigX = pageW - marginX - 205;
  page2.drawLine({
    start: { x: clientSigX, y: execY - 34 },
    end: { x: pageW - marginX, y: execY - 34 },
    thickness: 0.8,
    color: NAVY,
  });
  drawTextWithRupee(page2, `Client: ${client.name}`, {
    x: clientSigX,
    y: execY - 46,
    size: 9,
    font: fontBold,
    color: NAVY,
    bold: true,
  });
  drawTextWithRupee(page2, 'Place: ______________________   Date: ____________', {
    x: clientSigX,
    y: execY - 62,
    size: 8.5,
    font: fontRegular,
    color: SLATE_MUTED,
  });

  drawTextWithRupee(page2, 'Page 2 of 2 — Terms & Conditions of Service', {
    x: pageW / 2,
    y: 26,
    size: 8,
    font: fontRegular,
    color: SLATE_MUTED,
    align: 'center',
  });

  return pdf.save();
}

export function downloadBillingPdf(fileName: string, bytes: Uint8Array): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function getBillingDocFilename(docType: BillingDocType, docNumber: string): string {
  const safeNum = docNumber.replace(/[^A-Za-z0-9_-]+/g, '_');
  return `${docType}_${safeNum}.pdf`;
}

export function buildBillingReminderText(params: {
  clientName: string;
  officeName: string;
  advocateName: string;
  docNumber: string;
  amountDue: number;
  dueDate: string;
  caseNumber?: string;
}): string {
  const caseSegment = params.caseNumber ? ` (${params.caseNumber})` : '';
  return (
    `Dear ${params.clientName},\n` +
    `Payment reminder from ${params.officeName} (${params.advocateName})${caseSegment}:\n` +
    `Bill Ref: ${params.docNumber}\n` +
    `Amount Due: ${formatINR(params.amountDue)}\n` +
    `Due Date: ${formatIsoDateDisplay(params.dueDate)}\n` +
    `Kindly clear the dues on time to avoid a late fee. Thank you.`
  );
}
