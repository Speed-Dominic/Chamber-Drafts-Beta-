import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageNumber,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import JSZip from 'jszip';
import type { DistrictDraft, DistrictNumeralMode } from './types';
import {
  buildCauseTitleLines,
  formatDistrictNumeral,
  formatDistrictSubClause,
  resolveDistrictCrossRefs,
} from './utils';

const MANGAL_FONT = {
  ascii: 'Mangal',
  hAnsi: 'Mangal',
  eastAsia: 'Mangal',
  cs: 'Mangal',
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const NO_CELL_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function makeRun(
  text: string,
  halfPt: number,
  options?: { bold?: boolean; underline?: boolean }
): TextRun {
  return new TextRun({
    text,
    font: MANGAL_FONT,
    size: halfPt,
    bold: Boolean(options?.bold),
    underline: options?.underline ? { type: UnderlineType.SINGLE } : undefined,
  });
}

function buildPartySideTable(
  lines: string[],
  roleLabel: string,
  halfPt: number,
  lineTwips: number
): Table {
  const safeLines = lines.length > 0 ? lines : ['[पक्षकार का नाम]'];

  const leftParagraphs = safeLines.map(
    (line, idx) =>
      new Paragraph({
        alignment: AlignmentType.LEFT,
        widowControl: true,
        spacing: {
          line: lineTwips,
          after: idx === safeLines.length - 1 ? 40 : 60,
        },
        children: [makeRun(line, halfPt)],
      })
  );

  const rightParagraphs = [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      widowControl: true,
      spacing: { line: lineTwips, after: 40 },
      children: [makeRun(`...........${roleLabel}`, halfPt, { bold: true })],
    }),
  ];

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 70, type: WidthType.PERCENTAGE },
            borders: NO_CELL_BORDERS,
            children: leftParagraphs,
          }),
          new TableCell({
            width: { size: 30, type: WidthType.PERCENTAGE },
            borders: NO_CELL_BORDERS,
            verticalAlign: 'bottom',
            children: rightParagraphs,
          }),
        ],
      }),
    ],
  });
}

function patchRunPropertiesXml(xml: string, defaultHalfPt: number): string {
  const mangalRFonts =
    '<w:rFonts w:ascii="Mangal" w:hAnsi="Mangal" w:eastAsia="Mangal" w:cs="Mangal"/>';

  return xml.replace(/<w:rPr>([\s\S]*?)<\/w:rPr>/g, (_full, inner: string) => {
    let next = inner;

    if (/<w:rFonts\b[^>]*\/>/.test(next)) {
      next = next.replace(/<w:rFonts\b[^>]*\/>/g, mangalRFonts);
    } else {
      next = `${mangalRFonts}${next}`;
    }

    const szMatch = next.match(/<w:sz\s+w:val="(\d+)"\s*\/>/);
    const effectiveHalfPt = szMatch ? szMatch[1] : String(defaultHalfPt);

    if (!szMatch) {
      next = `${next}<w:sz w:val="${effectiveHalfPt}"/>`;
    }

    if (/<w:szCs\b[^>]*\/>/.test(next)) {
      next = next.replace(/<w:szCs\b[^>]*\/>/g, `<w:szCs w:val="${effectiveHalfPt}"/>`);
    } else {
      next = `${next}<w:szCs w:val="${effectiveHalfPt}"/>`;
    }

    if (!/<w:lang\b/.test(next)) {
      next = `${next}<w:lang w:val="hi-IN" w:bidi="hi-IN"/>`;
    } else if (!/w:bidi=/.test(next)) {
      next = next.replace(/<w:lang\b([^>]*)\/>/, '<w:lang$1 w:bidi="hi-IN"/>');
    }

    return `<w:rPr>${next}</w:rPr>`;
  });
}

function patchSectionPageNumbersXml(xml: string, digitMode: DistrictNumeralMode): string {
  if (digitMode !== 'hindi') return xml;
  return xml.replace(/<w:sectPr\b([^>]*)>([\s\S]*?)<\/w:sectPr>/g, (_m, attrs: string, inner: string) => {
    if (/<w:pgNumType\b[^>]*\/>/.test(inner)) {
      const updatedInner = inner.replace(
        /<w:pgNumType\b([^>]*)\/>/,
        '<w:pgNumType$1 w:fmt="hindiNumbers"/>'
      );
      return `<w:sectPr${attrs}>${updatedInner}</w:sectPr>`;
    }
    return `<w:sectPr${attrs}>${inner}<w:pgNumType w:fmt="hindiNumbers"/></w:sectPr>`;
  });
}

export async function exportDistrictDocxBytes(draft: DistrictDraft): Promise<Uint8Array> {
  const fontSizePt = Math.max(12, Math.min(16, draft.pageSetup.fontSizePt || 14));
  const halfPt = fontSizePt * 2;
  const headingHalfPt = (fontSizePt + 1) * 2;
  const lineTwips = Math.round((draft.pageSetup.lineSpacing || 1.5) * 240);
  const paraDigitMode = draft.pageSetup.paragraphDigits || 'hindi';

  const marginsTwips = {
    top: Math.round((draft.pageSetup.margins.top ?? 1.0) * 1440),
    right: Math.round((draft.pageSetup.margins.right ?? 1.0) * 1440),
    bottom: Math.round((draft.pageSetup.margins.bottom ?? 1.0) * 1440),
    left: Math.round((draft.pageSetup.margins.left ?? 1.5) * 1440),
  };

  const cause = buildCauseTitleLines(draft);
  const children: Array<Paragraph | Table> = [];

  if (draft.showCauseTitle) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        spacing: { line: lineTwips, after: 80 },
        children: [makeRun(cause.courtHeaderLine, headingHalfPt, { bold: true })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        spacing: { line: lineTwips, after: 140 },
        children: [makeRun(cause.caseNumberLine, halfPt, { bold: true })],
      }),
      buildPartySideTable(cause.firstPartyLines, cause.firstPartyRoleLabel, halfPt, lineTwips),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        spacing: { line: lineTwips, before: 80, after: 80 },
        children: [makeRun('विरुद्ध', halfPt, { bold: true })],
      }),
      buildPartySideTable(cause.secondPartyLines, cause.secondPartyRoleLabel, halfPt, lineTwips)
    );
  }

  // Draft title (centred, bold, underlined)
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      widowControl: true,
      spacing: { line: lineTwips, before: 160, after: 100 },
      children: [
        makeRun(draft.draftTitle.trim() || 'आवेदन पत्र', headingHalfPt, {
          bold: true,
          underline: true,
        }),
      ],
    })
  );

  if (draft.statutoryProvisions.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        spacing: { line: lineTwips, after: 160 },
        children: [makeRun(`(${draft.statutoryProvisions.trim()})`, halfPt)],
      })
    );
  }

  // Facts section
  if (draft.factsHeading.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        widowControl: true,
        keepNext: true,
        spacing: { line: lineTwips, before: 120, after: 80 },
        children: [makeRun(`${draft.factsHeading.trim()} :-`, halfPt, { bold: true })],
      })
    );
  }

  draft.facts.forEach((para, idx) => {
    const resolved = resolveDistrictCrossRefs(para.text, draft.facts, paraDigitMode).trim();
    const numPrefix = `${formatDistrictNumeral(idx + 1, paraDigitMode)}. `;
    children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        widowControl: true,
        spacing: { line: lineTwips, after: 100 },
        children: [makeRun(`${numPrefix}${resolved}`, halfPt)],
      })
    );
  });

  // Optional Grounds section
  if (draft.showGroundsSection && draft.grounds.length > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        keepNext: true,
        spacing: { line: lineTwips, before: 160, after: 80 },
        children: [
          makeRun(draft.groundsHeading.trim() || 'आधार', headingHalfPt, {
            bold: true,
            underline: true,
          }),
        ],
      })
    );

    draft.grounds.forEach((g, idx) => {
      const resolved = resolveDistrictCrossRefs(g.text, draft.facts, paraDigitMode).trim();
      const numPrefix = `${formatDistrictNumeral(idx + 1, paraDigitMode)}. `;
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          widowControl: true,
          spacing: { line: lineTwips, after: 100 },
          children: [makeRun(`${numPrefix}${resolved}`, halfPt)],
        })
      );
    });
  }

  // Prayer section
  if (draft.prayerHeading.trim() || draft.prayerIntro.trim() || draft.prayerClauses.length > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        keepNext: true,
        spacing: { line: lineTwips, before: 160, after: 80 },
        children: [
          makeRun(draft.prayerHeading.trim() || 'प्रार्थना', headingHalfPt, {
            bold: true,
            underline: true,
          }),
        ],
      })
    );

    if (draft.prayerIntro.trim()) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          widowControl: true,
          spacing: { line: lineTwips, after: 80 },
          children: [
            makeRun(resolveDistrictCrossRefs(draft.prayerIntro, draft.facts, paraDigitMode).trim(), halfPt),
          ],
        })
      );
    }

    draft.prayerClauses.forEach((clause, idx) => {
      const resolved = resolveDistrictCrossRefs(clause.text, draft.facts, paraDigitMode).trim();
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          widowControl: true,
          indent: { left: 360 },
          spacing: { line: lineTwips, after: 80 },
          children: [makeRun(`${formatDistrictSubClause(idx)} ${resolved}`, halfPt)],
        })
      );
    });
  }

  // Date / Place / Signatures block
  const placeDateTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: NO_CELL_BORDERS,
            verticalAlign: 'bottom',
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                widowControl: true,
                spacing: { line: lineTwips, before: 240, after: 40 },
                children: [makeRun(`स्थान : ${draft.filingPlace.trim() || '________'}`, halfPt)],
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                widowControl: true,
                spacing: { line: lineTwips, after: 40 },
                children: [makeRun(`दिनांक : ${draft.filingDate.trim() || '________'}`, halfPt)],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: NO_CELL_BORDERS,
            verticalAlign: 'bottom',
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                widowControl: true,
                spacing: { line: lineTwips, before: 240, after: 40 },
                children: [makeRun(draft.partySignatureLabel.trim() || 'आवेदक / वादी', halfPt, { bold: true })],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                widowControl: true,
                spacing: { line: lineTwips, before: 180, after: 20 },
                children: [
                  makeRun(
                    `द्वारा अधिवक्ता : ${draft.advocateName.trim() || '________________'}`,
                    halfPt,
                    { bold: true }
                  ),
                ],
              }),
              ...(draft.enrollmentNo.trim()
                ? [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      widowControl: true,
                      spacing: { line: lineTwips, after: 40 },
                      children: [makeRun(`पंजीयन क्रमांक : ${draft.enrollmentNo.trim()}`, halfPt - 2)],
                    }),
                  ]
                : []),
            ],
          }),
        ],
      }),
    ],
  });

  children.push(
    new Paragraph({
      spacing: { before: 160, after: 0 },
      children: [],
    }),
    placeDateTable
  );

  // Optional Verification section
  if (draft.showVerificationSection && draft.verificationText.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        keepNext: true,
        spacing: { line: lineTwips, before: 260, after: 80 },
        children: [
          makeRun(draft.verificationHeading.trim() || 'सत्यापन', headingHalfPt, {
            bold: true,
            underline: true,
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        widowControl: true,
        spacing: { line: lineTwips, after: 180 },
        children: [
          makeRun(
            resolveDistrictCrossRefs(draft.verificationText, draft.facts, paraDigitMode).trim(),
            halfPt
          ),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        widowControl: true,
        spacing: { line: lineTwips, before: 120, after: 40 },
        children: [
          makeRun(`सत्यापनकर्ता (${draft.partySignatureLabel.trim() || 'हस्ताक्षर'})`, halfPt, {
            bold: true,
          }),
        ],
      })
    );
  }

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            children: [PageNumber.CURRENT],
            font: MANGAL_FONT,
            size: Math.max(20, halfPt - 4),
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: MANGAL_FONT,
            size: halfPt,
          },
          paragraph: {
            spacing: { line: lineTwips },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              // Legal portrait: 8.5 x 14 inches = 12240 x 20160 twips
              width: 12240,
              height: 20160,
            },
            margin: marginsTwips,
          },
        },
        footers: {
          default: footer,
        },
        children,
      },
    ],
  });

  const rawBlob = await Packer.toBlob(doc);
  const rawBytes = await rawBlob.arrayBuffer();

  // XML Post-pass: guarantee w:cs="Mangal" and w:szCs == w:sz across every <w:rPr>
  // in document.xml, styles.xml, and footers, plus Devanagari page numbering if toggled.
  const zip = await JSZip.loadAsync(rawBytes);
  const xmlFiles = Object.keys(zip.files).filter(
    (name) => name.startsWith('word/') && name.endsWith('.xml')
  );

  await Promise.all(
    xmlFiles.map(async (fileName) => {
      const file = zip.file(fileName);
      if (!file) return;
      let xml = await file.async('string');
      xml = patchRunPropertiesXml(xml, halfPt);
      if (fileName === 'word/document.xml') {
        xml = patchSectionPageNumbersXml(xml, draft.pageSetup.pageNumberDigits);
      }
      zip.file(fileName, xml);
    })
  );

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function downloadDistrictDocx(draft: DistrictDraft): Promise<void> {
  const bytes = await exportDistrictDocxBytes(draft);
  const safeBase =
    (draft.draftTitle || draft.templateName || 'district-draft')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 64)
      .trim() || 'district-draft';
  const fileName = `${safeBase}.docx`;

  const blob = new Blob([bytes as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
