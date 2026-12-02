import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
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
import {
  DEFAULT_BILLING_TERMS_CLAUSES,
  amountToIndianWords,
  buildUpiPayUri,
  formatDotDateDisplay,
  formatINR,
  formatIsoDateDisplay,
  formatPaymentMethodLabel,
} from './utils';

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
      quotation?: BillingQuotation;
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

const BLACK = rgb(15 / 255, 23 / 255, 42 / 255);
const MUTED = rgb(71 / 255, 85 / 255, 105 / 255);
const BLUE_BAR = rgb(46 / 255, 109 / 255, 164 / 255);
const BORDER_DARK = rgb(30 / 255, 41 / 255, 59 / 255);
const BG_TINT = rgb(248 / 255, 250 / 255, 252 / 255);
const WHITE = rgb(1, 1, 1);

const RUPEE_CHAR = '\u20B9';

function sanitizeWinAnsiSegment(text: string): string {
  return String(text || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '-')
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

  page.drawLine({ start: { x, y: topY }, end: { x: x + w, y: topY }, thickness, color });
  page.drawLine({ start: { x, y: midBarY }, end: { x: x + w, y: midBarY }, thickness, color });
  page.drawLine({ start: { x: stemX, y: topY }, end: { x: x + w * 0.78, y: midBarY }, thickness, color });
  page.drawLine({ start: { x: x + w * 0.78, y: midBarY }, end: { x: x + w * 0.76, y: y + h * 0.48 }, thickness, color });
  page.drawLine({ start: { x: x + w * 0.76, y: y + h * 0.48 }, end: { x: x + w * 0.48, y: bellyBottomY }, thickness, color });
  page.drawLine({ start: { x: x + w * 0.48, y: bellyBottomY }, end: { x: x + w * 0.08, y: bellyBottomY }, thickness, color });
  page.drawLine({ start: { x: x + w * 0.14, y: bellyBottomY }, end: { x: x + w * 0.88, y }, thickness, color });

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
    underline?: boolean;
  }
): void {
  const {
    x,
    y,
    size,
    font,
    color = BLACK,
    bold = false,
    align = 'left',
    underline = false,
  } = options;

  const totalWidth = measureTextWithRupee(font, text, size);
  let cursorX = x;
  if (align === 'right') cursorX = x - totalWidth;
  if (align === 'center') cursorX = x - totalWidth / 2;
  const startX = cursorX;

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

  if (underline && totalWidth > 0) {
    page.drawLine({
      start: { x: startX, y: y - 1.8 },
      end: { x: startX + totalWidth, y: y - 1.8 },
      thickness: bold ? 0.9 : 0.65,
      color,
    });
  }
}

function wrapTextLines(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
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

export async function generateUpiQrDataUrl(params: {
  upiId?: string;
  payeeName: string;
  amount?: number;
  note?: string;
}): Promise<string | null> {
  const uri = buildUpiPayUri(params);
  if (!uri) return null;
  try {
    return await QRCode.toDataURL(uri, {
      margin: 1,
      width: 240,
      color: { dark: '#000000', light: '#FFFFFF' },
    });
  } catch {
    return null;
  }
}

export function resolveEffectiveUpiHandle(settings: BillingSettings): string {
  const explicit = (settings.upiId || '').trim();
  if (explicit) return explicit;
  const firstPhone = (settings.officePhone || '')
    .split(/[,/|\s]+/)
    .map((p) => p.replace(/[^\d]/g, ''))
    .find((p) => p.length === 10);
  return firstPhone || '';
}

function getDocumentHeaderMeta(payload: BillingPdfPayload): {
  subjectTitle: string;
  numLabel: string;
  docNumber: string;
  dotDate: string;
  introText: string;
} {
  switch (payload.docType) {
    case 'BILL':
      return {
        subjectTitle: 'FEE BILL',
        numLabel: 'Bill No.',
        docNumber: payload.bill.documentNumber,
        dotDate: formatDotDateDisplay(payload.bill.billDate),
        introText:
          'Kindly remit as below the fee bill for the following matter / legal services.',
      };
    case 'RECEIPT':
      return {
        subjectTitle: 'PAYMENT RECEIPT',
        numLabel: 'Receipt No.',
        docNumber: payload.receipt.documentNumber,
        dotDate: formatDotDateDisplay(payload.receipt.paymentDate),
        introText: `With thanks, please find below the payment receipt issued against ${payload.receipt.referencedDocNumber}.`,
      };
    case 'QUOTATION':
      return {
        subjectTitle: 'FEE QUOTATION',
        numLabel: 'Quotation No.',
        docNumber: payload.quotation.documentNumber,
        dotDate: formatDotDateDisplay(payload.quotation.issueDate),
        introText: 'Kindly find below the estimated fee particulars for the following matter.',
      };
    case 'REFUND_VOUCHER':
      return {
        subjectTitle: 'REFUND VOUCHER',
        numLabel: 'Voucher No.',
        docNumber: payload.refund.voucherNumber,
        dotDate: formatDotDateDisplay(payload.refund.refundDate),
        introText: `Pre-filing refund voucher issued against ${payload.quotation.documentNumber}.`,
      };
    case 'CREDIT_NOTE':
      return {
        subjectTitle: 'CREDIT NOTE',
        numLabel: 'Credit Note No.',
        docNumber: payload.creditNote.creditNoteNumber,
        dotDate: formatDotDateDisplay(payload.creditNote.createdAt.slice(0, 10)),
        introText: `Credit adjustment issued against ${payload.creditNote.targetDocType} ${payload.creditNote.targetDocNumber}.`,
      };
  }
}

async function drawSampleStyleLetterhead(params: {
  pdf: PDFDocument;
  page: PDFPage;
  pageW: number;
  pageH: number;
  marginX: number;
  settings: BillingSettings;
  fontRegular: PDFFont;
  fontBold: PDFFont;
}): Promise<number> {
  const { pdf, page, pageW, pageH, marginX, settings, fontRegular, fontBold } = params;
  const barLeft = marginX - 14;
  const barW = pageW - barLeft * 2;
  let y = pageH - 52;

  let logoOffset = 0;
  const decodedLogo = decodeImageDataUrl(settings.officeLogoDataUrl);
  if (decodedLogo) {
    try {
      const img =
        decodedLogo.mime === 'png'
          ? await pdf.embedPng(decodedLogo.bytes)
          : await pdf.embedJpg(decodedLogo.bytes);
      const dims = img.scaleToFit(42, 42);
      page.drawImage(img, {
        x: marginX,
        y: y - dims.height + 10,
        width: dims.width,
        height: dims.height,
      });
      logoOffset = dims.width + 10;
    } catch {
      // Ignore invalid logo
    }
  }

  // Left column: Advocate Name, Designation, Court/Chamber line
  const leftLines: Array<{ text: string; size: number }> = [
    { text: settings.advocateName || 'Advocate', size: 12.5 },
    {
      text: `${settings.designation || 'Advocate'}${
        settings.enrollmentNo ? ` (Enrol. ${settings.enrollmentNo})` : ''
      }`,
      size: 11.5,
    },
  ];
  const thirdLine = (settings.courtLine || settings.officeName || '').trim();
  if (thirdLine && thirdLine.toLowerCase() !== (settings.advocateName || '').toLowerCase()) {
    leftLines.push({ text: thirdLine, size: 11 });
  }

  leftLines.forEach((line, idx) => {
    drawTextWithRupee(page, line.text, {
      x: marginX + logoOffset,
      y: y - idx * 14,
      size: line.size,
      font: fontBold,
      color: BLACK,
      bold: true,
    });
  });

  // Right column: Address lines (Bold) + Mob. (Regular)
  const rightX = pageW - marginX;
  const addrParts = (settings.officeAddress || '')
    .split(/\r?\n/)
    .flatMap((seg) => wrapTextLines(seg, fontBold, 11, 210))
    .slice(0, 3);

  addrParts.forEach((line, idx) => {
    drawTextWithRupee(page, line, {
      x: rightX,
      y: y - idx * 14,
      size: 11,
      font: fontBold,
      color: BLACK,
      bold: true,
      align: 'right',
    });
  });

  if (settings.officePhone) {
    const mobY = y - Math.max(1, addrParts.length) * 14;
    drawTextWithRupee(page, `Mob. - ${settings.officePhone}`, {
      x: rightX,
      y: mobY,
      size: 10.5,
      font: fontRegular,
      color: BLACK,
      align: 'right',
    });
  }

  const linesUsed = Math.max(
    leftLines.length,
    addrParts.length + (settings.officePhone ? 1 : 0),
    3
  );
  const barY = y - linesUsed * 14 - 4;

  // Signature thick blue horizontal divider bar matching sample bill
  page.drawRectangle({
    x: barLeft,
    y: barY,
    width: barW,
    height: 6,
    color: BLUE_BAR,
  });

  return barY - 16;
}

interface BillTableLine {
  type: 'item';
  sNo: string;
  lines: Array<{ text: string; bold?: boolean; indent?: number }>;
  amount: string;
}

interface BillSummaryLine {
  type: 'summary';
  label: string;
  amount: string;
  bold?: boolean;
}

/**
 * Generates print-ready A4 PDF matching the classic Advocate Fee Bill format:
 * - BILL: 2 pages (Page 1: Letterhead, Blue bar, Bill No./Dated, To, Subject: FEE BILL,
 *   S.No.|Particulars|Amount grid, Gross/Paid/Net Payable, Words, Advocate Signature + UPI QR;
 *   Page 2: Letterhead, Blue bar, Terms and Conditions - Advocate Fee Bill).
 * - RECEIPT: 1 clean A4 page matching the same classic letterhead, blue bar, grid & signature.
 */
export async function generateBillingDocumentPdf(payload: BillingPdfPayload): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fontRegular = await pdf.embedFont(StandardFonts.TimesRoman);
  const fontBold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const fontItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic);

  const [pageW, pageH] = PageSizes.A4; // 595.28 x 841.89 pt
  const marginX = 52;
  const contentW = pageW - marginX * 2;
  const meta = getDocumentHeaderMeta(payload);
  const { client, billingCase, settings } = payload;
  const isSinglePageReceipt = payload.docType === 'RECEIPT';

  // ==================== PAGE 1 ====================
  const page1 = pdf.addPage(PageSizes.A4);
  let y = await drawSampleStyleLetterhead({
    pdf,
    page: page1,
    pageW,
    pageH,
    marginX,
    settings,
    fontRegular,
    fontBold,
  });

  // Bill No. / Dated row
  drawTextWithRupee(page1, `${meta.numLabel} - ${meta.docNumber}`, {
    x: marginX,
    y,
    size: 10.5,
    font: fontRegular,
    color: BLACK,
  });
  drawTextWithRupee(page1, `Dated - ${meta.dotDate}`, {
    x: pageW - marginX,
    y,
    size: 10.5,
    font: fontRegular,
    color: BLACK,
    align: 'right',
  });
  y -= 28;

  // Addressee Block: To, Client Name, R/o, Mob
  drawTextWithRupee(page1, 'To,', {
    x: marginX,
    y,
    size: 10.5,
    font: fontRegular,
    color: BLACK,
  });
  y -= 15;

  const clientIndentX = marginX + 34;
  drawTextWithRupee(page1, client.name, {
    x: clientIndentX,
    y,
    size: 11,
    font: fontBold,
    color: BLACK,
    bold: true,
  });
  y -= 15;

  if (client.address?.trim()) {
    const addrLines = wrapTextLines(`R/o - ${client.address.trim()}`, fontRegular, 10.5, contentW - 40);
    for (const line of addrLines.slice(0, 2)) {
      drawTextWithRupee(page1, line, {
        x: clientIndentX,
        y,
        size: 10.5,
        font: fontRegular,
        color: BLACK,
      });
      y -= 14;
    }
  }
  drawTextWithRupee(page1, `Mob - ${client.phone}`, {
    x: clientIndentX,
    y,
    size: 10.5,
    font: fontRegular,
    color: BLACK,
  });
  y -= 14;
  if (client.email?.trim()) {
    drawTextWithRupee(page1, `Email - ${client.email.trim()}`, {
      x: clientIndentX,
      y,
      size: 10,
      font: fontRegular,
      color: MUTED,
    });
    y -= 14;
  }

  y -= 10;

  // Subject : FEE BILL (bold underlined)
  const subjectPrefix = 'Subject : ';
  drawTextWithRupee(page1, subjectPrefix, {
    x: marginX,
    y,
    size: 11,
    font: fontBold,
    color: BLACK,
    bold: true,
  });
  const prefixW = measureTextWithRupee(fontBold, subjectPrefix, 11);
  drawTextWithRupee(page1, meta.subjectTitle, {
    x: marginX + prefixW,
    y,
    size: 11,
    font: fontBold,
    color: BLACK,
    bold: true,
    underline: true,
  });
  y -= 22;

  // Salutation & Opening line
  drawTextWithRupee(page1, 'Dear Sir / Madam,', {
    x: marginX,
    y,
    size: 10.5,
    font: fontRegular,
    color: BLACK,
  });
  y -= 18;

  const introWrapped = wrapTextLines(meta.introText, fontRegular, 10.5, contentW - 10);
  introWrapped.forEach((line, idx) => {
    drawTextWithRupee(page1, line, {
      x: idx === 0 ? marginX + 28 : marginX,
      y,
      size: 10.5,
      font: fontRegular,
      color: BLACK,
    });
    y -= 14;
  });
  y -= 8;

  // Build Sample-Style Table Rows
  const itemRows: BillTableLine[] = [];
  const summaryRows: BillSummaryLine[] = [];
  let wordsFooterText = '';

  const buildCaseSnippetLines = (): Array<{ text: string; bold?: boolean; indent?: number }> => {
    const out: Array<{ text: string; bold?: boolean; indent?: number }> = [];
    if (
      billingCase &&
      (billingCase.caseTitle?.trim() ||
        billingCase.caseNumber?.trim() ||
        billingCase.courtName?.trim())
    ) {
      out.push({ text: 'In the matter of:', bold: false, indent: 0 });
      if (billingCase.caseTitle?.trim()) {
        out.push({ text: billingCase.caseTitle.trim(), bold: true, indent: 24 });
      }
      if (billingCase.caseNumber?.trim() || billingCase.courtName?.trim()) {
        const ref = [billingCase.caseNumber?.trim(), billingCase.courtName?.trim()]
          .filter(Boolean)
          .join(' | ');
        out.push({ text: `~ ${ref}`, bold: true, indent: 24 });
      }
    }
    return out;
  };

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

    const row1Lines = buildCaseSnippetLines();
    if (row1Lines.length === 0) {
      row1Lines.push({ text: 'Professional Legal Services & Representation', bold: true, indent: 0 });
    } else {
      row1Lines.push({ text: '- Professional Fees', bold: false, indent: 42 });
    }
    if (b.notes?.trim()) {
      row1Lines.push({ text: `- ${b.notes.trim()}`, bold: false, indent: 42 });
    }

    let seq = 1;
    if (isDirect) {
      itemRows.push({
        type: 'item',
        sNo: `${seq}.`,
        lines: row1Lines,
        amount: formatINR(fb.professionalFee),
      });
      seq += 1;

      if (fb.filingCourtFee > 0) {
        itemRows.push({
          type: 'item',
          sNo: `${seq}.`,
          lines: [{ text: 'Court Fees / Filing Expenses', bold: true, indent: 0 }],
          amount: formatINR(fb.filingCourtFee),
        });
        seq += 1;
      }

      if (fb.otherCharges > 0) {
        itemRows.push({
          type: 'item',
          sNo: `${seq}.`,
          lines: [{ text: 'Other Expenses', bold: true, indent: 0 }],
          amount: formatINR(fb.otherCharges),
        });
        seq += 1;
      }
    } else {
      const q = payload.quotation;
      if (q) {
        row1Lines.push({ text: `- Ref Quotation: ${q.documentNumber}`, bold: false, indent: 42 });
      }
      itemRows.push({
        type: 'item',
        sNo: `${seq}.`,
        lines: row1Lines,
        amount: formatINR(b.instalmentAmount),
      });
      seq += 1;
      if (b.lateFeeAmount > 0) {
        itemRows.push({
          type: 'item',
          sNo: `${seq}.`,
          lines: [{ text: 'Late Fee (Historical Line Item)', bold: true, indent: 0 }],
          amount: formatINR(b.lateFeeAmount),
        });
        seq += 1;
      }
    }

    summaryRows.push({ type: 'summary', label: 'GROSS TOTAL', amount: formatINR(b.totalDueThisBill) });
    if (b.amountPaidAgainstBill > 0) {
      summaryRows.push({
        type: 'summary',
        label: 'AMOUNT PAID',
        amount: formatINR(b.amountPaidAgainstBill),
      });
    }
    summaryRows.push({
      type: 'summary',
      label: outstanding === 0 ? 'OUTSTANDING BALANCE (PAID IN FULL)' : 'NET PAYABLE AMOUNT',
      amount: outstanding === 0 ? 'Nil (₹0)' : formatINR(outstanding),
      bold: true,
    });
    wordsFooterText = amountToIndianWords(outstanding > 0 ? outstanding : b.totalDueThisBill);
  } else if (payload.docType === 'RECEIPT') {
    const r = payload.receipt;
    const row1Lines = buildCaseSnippetLines();
    row1Lines.push({
      text: `Payment Received Against: ${r.referencedDocNumber}`,
      bold: true,
      indent: 0,
    });
    row1Lines.push({
      text: `- Method: ${formatPaymentMethodLabel(r.paymentMethod)}${
        r.referenceNumber ? ` (Ref: ${r.referenceNumber})` : ''
      }`,
      bold: false,
      indent: 24,
    });
    if (r.notes?.trim()) {
      row1Lines.push({ text: `- ${r.notes.trim()}`, bold: false, indent: 24 });
    }
    if (r.cancelled) {
      row1Lines.push({
        text: `CANCELLED: ${r.cancellationNote || 'Cancelled via Credit Note'}`,
        bold: true,
        indent: 24,
      });
    }

    let seq = 1;
    itemRows.push({
      type: 'item',
      sNo: `${seq}.`,
      lines: row1Lines,
      amount: formatINR(r.amountReceived),
    });
    seq += 1;

    if (r.feeBreakdown.professionalFee > 0) {
      itemRows.push({
        type: 'item',
        sNo: `${seq}.`,
        lines: [{ text: 'Towards Professional Fees', indent: 0 }],
        amount: formatINR(r.feeBreakdown.professionalFee),
      });
      seq += 1;
    }
    if (r.feeBreakdown.filingCourtFee > 0) {
      itemRows.push({
        type: 'item',
        sNo: `${seq}.`,
        lines: [{ text: 'Towards Court Fees / Filing Expenses', indent: 0 }],
        amount: formatINR(r.feeBreakdown.filingCourtFee),
      });
      seq += 1;
    }
    if (r.feeBreakdown.otherCharges > 0) {
      itemRows.push({
        type: 'item',
        sNo: `${seq}.`,
        lines: [{ text: 'Towards Other Expenses', indent: 0 }],
        amount: formatINR(r.feeBreakdown.otherCharges),
      });
      seq += 1;
    }

    summaryRows.push({
      type: 'summary',
      label: 'TOTAL BILL AMOUNT',
      amount: formatINR(r.quotationTotalSnapshot),
    });
    summaryRows.push({
      type: 'summary',
      label: 'AMOUNT PAID (THIS RECEIPT)',
      amount: formatINR(r.amountReceived),
      bold: true,
    });
    summaryRows.push({
      type: 'summary',
      label: 'TOTAL PAID TO DATE',
      amount: formatINR(r.totalPaidAfterReceipt),
    });
    summaryRows.push({
      type: 'summary',
      label: r.remainingBalanceAfterReceipt === 0 ? 'OUTSTANDING BALANCE (PAID IN FULL)' : 'OUTSTANDING BALANCE',
      amount: r.remainingBalanceAfterReceipt === 0 ? 'Nil (₹0)' : formatINR(r.remainingBalanceAfterReceipt),
      bold: true,
    });
    wordsFooterText = r.amountInWords;
  } else if (payload.docType === 'QUOTATION') {
    const q = payload.quotation;
    const row1Lines = buildCaseSnippetLines();
    if (row1Lines.length === 0) {
      row1Lines.push({ text: 'Professional Fees (Proceeding Quotation)', bold: true, indent: 0 });
    }
    itemRows.push({ type: 'item', sNo: '1.', lines: row1Lines, amount: formatINR(q.feeBreakdown.professionalFee) });
    if (q.feeBreakdown.filingCourtFee > 0) {
      itemRows.push({ type: 'item', sNo: '2.', lines: [{ text: 'Filing / Court Fees' }], amount: formatINR(q.feeBreakdown.filingCourtFee) });
    }
    if (q.feeBreakdown.otherCharges > 0) {
      itemRows.push({ type: 'item', sNo: '3.', lines: [{ text: 'Other Charges' }], amount: formatINR(q.feeBreakdown.otherCharges) });
    }
    summaryRows.push({ type: 'summary', label: 'GROSS TOTAL', amount: formatINR(q.feeBreakdown.total) });
    summaryRows.push({ type: 'summary', label: 'AMOUNT PAID TO DATE', amount: formatINR(q.totalPaid) });
    summaryRows.push({
      type: 'summary',
      label: 'NET PAYABLE BALANCE',
      amount: q.balance === 0 ? 'Nil (₹0)' : formatINR(q.balance),
      bold: true,
    });
    wordsFooterText = amountToIndianWords(q.feeBreakdown.total);
  } else if (payload.docType === 'REFUND_VOUCHER') {
    const rv = payload.refund;
    itemRows.push({
      type: 'item',
      sNo: '1.',
      lines: [
        { text: `Professional Fee Refunded (${rv.profFeeRefundChoice === 'full' ? 'Full 100%' : 'Half 50%'})`, bold: true },
        { text: `- Reason: ${rv.reason}`, indent: 18 },
      ],
      amount: formatINR(rv.professionalFeeRefunded),
    });
    if (rv.filingFeeRefunded > 0) {
      itemRows.push({
        type: 'item',
        sNo: '2.',
        lines: [{ text: 'Filing / Court Fees Refunded (100%)' }],
        amount: formatINR(rv.filingFeeRefunded),
      });
    }
    summaryRows.push({ type: 'summary', label: 'TOTAL REFUND AMOUNT', amount: formatINR(rv.totalRefundAmount), bold: true });
    wordsFooterText = rv.amountInWords;
  } else {
    const cn = payload.creditNote;
    itemRows.push({
      type: 'item',
      sNo: '1.',
      lines: [
        { text: `Credit Adjustment (${cn.targetDocType}: ${cn.targetDocNumber})`, bold: true },
        { text: `- ${cn.reason}`, indent: 18 },
      ],
      amount: formatINR(cn.amountAdjusted),
    });
    summaryRows.push({ type: 'summary', label: 'CREDIT ADJUSTED', amount: formatINR(cn.amountAdjusted), bold: true });
    wordsFooterText = amountToIndianWords(cn.amountAdjusted);
  }

  // Draw crisp 3-column Table (S.No. | Particulars | Amount)
  const col1W = 46;
  const col3W = 112;
  const col2W = contentW - col1W - col3W;
  const x1 = marginX;
  const x2 = x1 + col1W;
  const x3 = x2 + col2W;

  const headerH = 22;
  page1.drawRectangle({
    x: x1,
    y: y - headerH,
    width: contentW,
    height: headerH,
    color: BG_TINT,
    borderColor: BORDER_DARK,
    borderWidth: 0.75,
  });
  page1.drawLine({ start: { x: x2, y }, end: { x: x2, y: y - headerH }, thickness: 0.75, color: BORDER_DARK });
  page1.drawLine({ start: { x: x3, y }, end: { x: x3, y: y - headerH }, thickness: 0.75, color: BORDER_DARK });

  drawTextWithRupee(page1, 'S.No.', { x: x1 + col1W / 2, y: y - 15, size: 10.5, font: fontBold, bold: true, align: 'center' });
  drawTextWithRupee(page1, 'Particulars', { x: x2 + col2W / 2, y: y - 15, size: 10.5, font: fontBold, bold: true, align: 'center' });
  drawTextWithRupee(page1, 'Amount', { x: x3 + col3W / 2, y: y - 15, size: 10.5, font: fontBold, bold: true, align: 'center' });
  y -= headerH;

  // Render numbered item rows
  for (const row of itemRows) {
    const renderedLines: Array<{ text: string; bold?: boolean; indent: number }> = [];
    for (const seg of row.lines) {
      const indent = seg.indent || 0;
      const f = seg.bold ? fontBold : fontRegular;
      const wrapped = wrapTextLines(seg.text, f, 10, col2W - 14 - indent);
      wrapped.forEach((wl) => renderedLines.push({ text: wl, bold: seg.bold, indent }));
    }
    const rowH = Math.max(22, renderedLines.length * 14 + 10);

    page1.drawRectangle({
      x: x1,
      y: y - rowH,
      width: contentW,
      height: rowH,
      color: WHITE,
      borderColor: BORDER_DARK,
      borderWidth: 0.75,
    });
    page1.drawLine({ start: { x: x2, y }, end: { x: x2, y: y - rowH }, thickness: 0.75, color: BORDER_DARK });
    page1.drawLine({ start: { x: x3, y }, end: { x: x3, y: y - rowH }, thickness: 0.75, color: BORDER_DARK });

    drawTextWithRupee(page1, row.sNo, { x: x1 + 8, y: y - 15, size: 10, font: fontRegular });
    let lineY = y - 15;
    for (const rl of renderedLines) {
      drawTextWithRupee(page1, rl.text, {
        x: x2 + 8 + rl.indent,
        y: lineY,
        size: 10,
        font: rl.bold ? fontBold : fontRegular,
        bold: Boolean(rl.bold),
      });
      lineY -= 14;
    }
    drawTextWithRupee(page1, row.amount, {
      x: x3 + col3W - 8,
      y: y - 15,
      size: 10,
      font: fontRegular,
      align: 'right',
    });

    y -= rowH;
  }

  // Render summary rows (S.No. + Particulars merged, centered)
  for (const srow of summaryRows) {
    const rowH = 20;
    page1.drawRectangle({
      x: x1,
      y: y - rowH,
      width: contentW,
      height: rowH,
      color: WHITE,
      borderColor: BORDER_DARK,
      borderWidth: 0.75,
    });
    page1.drawLine({ start: { x: x3, y }, end: { x: x3, y: y - rowH }, thickness: 0.75, color: BORDER_DARK });

    drawTextWithRupee(page1, srow.label, {
      x: x1 + (col1W + col2W) / 2,
      y: y - 14,
      size: 10,
      font: srow.bold ? fontBold : fontRegular,
      bold: Boolean(srow.bold),
      align: 'center',
    });
    drawTextWithRupee(page1, srow.amount, {
      x: x3 + col3W - 8,
      y: y - 14,
      size: 10,
      font: srow.bold ? fontBold : fontRegular,
      bold: Boolean(srow.bold),
      align: 'right',
    });
    y -= rowH;
  }

  // Bottom full-span Amount in Words row (bold underlined right-aligned)
  const wordsH = 22;
  page1.drawRectangle({
    x: x1,
    y: y - wordsH,
    width: contentW,
    height: wordsH,
    color: WHITE,
    borderColor: BORDER_DARK,
    borderWidth: 0.75,
  });
  drawTextWithRupee(page1, wordsFooterText, {
    x: x1 + contentW - 8,
    y: y - 15,
    size: 10,
    font: fontBold,
    bold: true,
    align: 'right',
    underline: true,
  });
  y -= wordsH + 22;

  // Regards,
  drawTextWithRupee(page1, 'Regards,', {
    x: marginX,
    y: Math.max(y, 178),
    size: 10.5,
    font: fontRegular,
  });

  // Bottom Signature (Left) & UPI QR Block (Right for Bill)
  const footerBaseY = 94;
  const decodedSig = decodeImageDataUrl(settings.signatureDataUrl);
  if (decodedSig) {
    try {
      const sigImg =
        decodedSig.mime === 'png'
          ? await pdf.embedPng(decodedSig.bytes)
          : await pdf.embedJpg(decodedSig.bytes);
      const dims = sigImg.scaleToFit(120, 42);
      page1.drawImage(sigImg, {
        x: marginX,
        y: footerBaseY + 26,
        width: dims.width,
        height: dims.height,
      });
    } catch {
      // Ignore invalid signature image
    }
  }

  drawTextWithRupee(page1, settings.advocateName || 'Advocate', {
    x: marginX,
    y: footerBaseY + 12,
    size: 11,
    font: fontBold,
    bold: true,
  });
  drawTextWithRupee(page1, settings.designation || 'Advocate', {
    x: marginX,
    y: footerBaseY - 3,
    size: 10.5,
    font: fontItalic,
  });
  if (settings.enrollmentNo) {
    drawTextWithRupee(page1, `Enrolment: ${settings.enrollmentNo}`, {
      x: marginX,
      y: footerBaseY - 17,
      size: 9,
      font: fontRegular,
      color: MUTED,
    });
  }

  if (payload.docType === 'BILL') {
    const upiHandle = resolveEffectiveUpiHandle(settings);
    const outstanding = Math.max(0, payload.bill.totalDueThisBill - payload.bill.amountPaidAgainstBill);
    let qrDataUrl = settings.upiQrDataUrl;
    if (!qrDataUrl && upiHandle) {
      qrDataUrl =
        (await generateUpiQrDataUrl({
          upiId: upiHandle,
          payeeName: settings.advocateName || settings.officeName,
          amount: outstanding > 0 ? outstanding : payload.bill.totalDueThisBill,
          note: payload.bill.documentNumber,
        })) || undefined;
    }

    const decodedQr = decodeImageDataUrl(qrDataUrl);
    if (decodedQr || upiHandle) {
      const qrSize = 72;
      const qrX = pageW - marginX - qrSize;
      const qrY = footerBaseY - 18;
      const qrCenterX = qrX + qrSize / 2;

      if (upiHandle) {
        drawTextWithRupee(page1, settings.upiLabel || 'Google Pay / PhonePe', {
          x: qrCenterX,
          y: qrY + qrSize + 28,
          size: 8.5,
          font: fontRegular,
          align: 'center',
        });
        drawTextWithRupee(page1, '@', {
          x: qrCenterX,
          y: qrY + qrSize + 17,
          size: 8.5,
          font: fontRegular,
          align: 'center',
        });
        drawTextWithRupee(page1, upiHandle, {
          x: qrCenterX,
          y: qrY + qrSize + 6,
          size: 9,
          font: fontBold,
          bold: true,
          align: 'center',
        });
      }

      const helperLines = [
        'For your convenience, please use',
        'the attached QR code or UPI ID',
        'for online payments.',
      ];
      helperLines.forEach((hl, i) => {
        drawTextWithRupee(page1, hl, {
          x: qrX - 10,
          y: qrY + 42 - i * 11,
          size: 8.5,
          font: fontRegular,
          align: 'right',
        });
      });

      if (decodedQr) {
        try {
          const qrImg =
            decodedQr.mime === 'png'
              ? await pdf.embedPng(decodedQr.bytes)
              : await pdf.embedJpg(decodedQr.bytes);
          page1.drawImage(qrImg, {
            x: qrX,
            y: qrY,
            width: qrSize,
            height: qrSize,
          });
        } catch {
          // Ignore malformed QR image
        }
      }
    }
  } else {
    // Receipt: Client Acknowledgement on bottom right
    page1.drawLine({
      start: { x: pageW - marginX - 165, y: footerBaseY + 24 },
      end: { x: pageW - marginX, y: footerBaseY + 24 },
      thickness: 0.75,
      color: MUTED,
    });
    drawTextWithRupee(page1, `Client: ${client.name}`, {
      x: pageW - marginX,
      y: footerBaseY + 11,
      size: 9.5,
      font: fontBold,
      bold: true,
      align: 'right',
    });
    drawTextWithRupee(page1, 'Received / Acknowledged', {
      x: pageW - marginX,
      y: footerBaseY - 3,
      size: 8.5,
      font: fontRegular,
      color: MUTED,
      align: 'right',
    });
  }

  if (isSinglePageReceipt) {
    return pdf.save();
  }

  // ==================== PAGE 2 (TERMS AND CONDITIONS - ADVOCATE FEE BILL) ====================
  const page2 = pdf.addPage(PageSizes.A4);
  let y2 = await drawSampleStyleLetterhead({
    pdf,
    page: page2,
    pageW,
    pageH,
    marginX,
    settings,
    fontRegular,
    fontBold,
  });

  drawTextWithRupee(page2, 'Terms and Conditions - Advocate Fee Bill', {
    x: marginX,
    y: y2,
    size: 12,
    font: fontBold,
    color: BLACK,
    bold: true,
    underline: true,
  });
  y2 -= 24;

  const clauses =
    settings.termsClauses && settings.termsClauses.length > 0
      ? settings.termsClauses
      : DEFAULT_BILLING_TERMS_CLAUSES;

  for (const clause of clauses) {
    const segments = String(clause || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) continue;

    // First segment is numbered clause heading
    const headingLines = wrapTextLines(segments[0], fontRegular, 10.5, contentW - 22);
    for (const hl of headingLines) {
      if (y2 < 65) break;
      drawTextWithRupee(page2, hl, {
        x: marginX + 20,
        y: y2,
        size: 10.5,
        font: fontRegular,
        color: BLACK,
      });
      y2 -= 15;
    }

    // Remaining lines as clean bullet sub-points
    for (const sub of segments.slice(1)) {
      const cleanSub = sub.replace(/^[-•*]\s*/, '');
      const subWrapped = wrapTextLines(cleanSub, fontRegular, 10, contentW - 64);
      subWrapped.forEach((sl, idx) => {
        if (y2 < 65) return;
        if (idx === 0) {
          page2.drawCircle({
            x: marginX + 54,
            y: y2 + 3.2,
            size: 1.8,
            color: BLACK,
          });
        }
        drawTextWithRupee(page2, sl, {
          x: marginX + 66,
          y: y2,
          size: 10,
          font: fontRegular,
          color: BLACK,
        });
        y2 -= 14;
      });
      y2 -= 3;
    }
    y2 -= 8;
  }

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
    `Fee bill reminder from ${params.officeName} (${params.advocateName})${caseSegment}:\n` +
    `Bill Ref: ${params.docNumber}\n` +
    `Amount Due: ${formatINR(params.amountDue)}\n` +
    `Date: ${formatIsoDateDisplay(params.dueDate)}\n` +
    `Kindly remit at your earliest convenience. Thank you.`
  );
}
