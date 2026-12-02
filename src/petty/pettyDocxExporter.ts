import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import JSZip from 'jszip';
import type { PettyDocument, PettyLanguage, PettyNumeralMode } from './types';
import {
  computeNumberedPettyClauses,
  formatPettyPartyBlock,
  resolvePettyCrossRefs,
} from './utils';

const MANGAL_FONT = {
  ascii: 'Mangal',
  hAnsi: 'Mangal',
  eastAsia: 'Mangal',
  cs: 'Mangal',
};

function getDocxFont(doc: PettyDocument) {
  if (doc.language === 'hindi') return MANGAL_FONT;
  const f = doc.pageSetup.englishFont || 'Times New Roman';
  return { ascii: f, hAnsi: f, eastAsia: f, cs: f };
}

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

const TABLE_CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
  left: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
  right: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
};

function makeRun(
  text: string,
  font: ReturnType<typeof getDocxFont>,
  halfPt: number,
  options?: { bold?: boolean; italic?: boolean; underline?: boolean }
): TextRun {
  return new TextRun({
    text,
    font,
    size: halfPt,
    bold: Boolean(options?.bold),
    italics: Boolean(options?.italic),
    underline: options?.underline ? { type: UnderlineType.SINGLE } : undefined,
  });
}

function patchHindiXmlProperties(xml: string, defaultHalfPt: number): string {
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

function patchEnglishFontInStyles(xml: string, fontName: string, defaultHalfPt: number): string {
  const targetRFonts = `<w:rFonts w:ascii="${fontName}" w:hAnsi="${fontName}" w:eastAsia="${fontName}" w:cs="${fontName}"/>`;
  return xml.replace(/<w:rPr>([\s\S]*?)<\/w:rPr>/g, (_full, inner: string) => {
    let next = inner;
    if (/<w:rFonts\b[^>]*\/>/.test(next)) {
      next = next.replace(/<w:rFonts\b[^>]*\/>/g, targetRFonts);
    }
    const szMatch = next.match(/<w:sz\s+w:val="(\d+)"\s*\/>/);
    const effectiveHalfPt = szMatch ? szMatch[1] : String(defaultHalfPt);
    if (/<w:szCs\b[^>]*\/>/.test(next)) {
      next = next.replace(/<w:szCs\b[^>]*\/>/g, `<w:szCs w:val="${effectiveHalfPt}"/>`);
    }
    return `<w:rPr>${next}</w:rPr>`;
  });
}

function patchSectionPageNumbersXml(
  xml: string,
  language: PettyLanguage,
  digitMode: PettyNumeralMode
): string {
  if (language !== 'hindi' || digitMode !== 'hindi') return xml;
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

function patchNumberingXmlForHindi(xml: string, digitMode: PettyNumeralMode): string {
  if (digitMode !== 'hindi') return xml;
  // Switch decimal level formats inside our petty-multilevel list to hindiNumbers for Devanagari numbering in Word
  return xml.replace(/<w:numFmt w:val="decimal"\s*\/>/g, '<w:numFmt w:val="hindiNumbers"/>');
}

export async function exportPettyDocxBytes(doc: PettyDocument): Promise<Uint8Array> {
  const isHindi = doc.language === 'hindi';
  const font = getDocxFont(doc);
  const defaultPt = isHindi ? 14 : 12;
  const fontSizePt = Math.max(10, Math.min(18, doc.pageSetup.fontSizePt || defaultPt));
  const halfPt = fontSizePt * 2;
  const headingHalfPt = (fontSizePt + 2) * 2;
  const subHeadingHalfPt = (fontSizePt + 1) * 2;
  const lineTwips = Math.round((doc.pageSetup.lineSpacing || 1.5) * 240);

  // Page dimensions in twips: A4 = 11906 x 16838 | LEGAL = 12240 x 20160
  const pageDims =
    doc.pageSetup.paperSize === 'LEGAL'
      ? { width: 12240, height: 20160 }
      : { width: 11906, height: 16838 };

  const marginsTwips = {
    top: Math.round((doc.pageSetup.margins.top ?? 1.0) * 1440),
    right: Math.round((doc.pageSetup.margins.right ?? 1.0) * 1440),
    bottom: Math.round((doc.pageSetup.margins.bottom ?? 1.0) * 1440),
    left: Math.round((doc.pageSetup.margins.left ?? 1.5) * 1440),
  };

  const numberedClauses = computeNumberedPettyClauses(
    doc.clauses,
    doc.language,
    doc.pageSetup.clauseDigits
  );

  const children: Array<Paragraph | Table | TableOfContents> = [];

  // Optional Stamp Paper header note
  if (doc.stampDetails.applicable) {
    const stampParts: string[] = [];
    if (doc.stampDetails.value.trim()) {
      stampParts.push(
        isHindi ? `स्टाम्प मूल्य : ${doc.stampDetails.value.trim()}` : `Stamp Value: ${doc.stampDetails.value.trim()}`
      );
    }
    if (doc.stampDetails.serialNumber.trim()) {
      stampParts.push(
        isHindi ? `क्र./ई-स्टाम्प नं. : ${doc.stampDetails.serialNumber.trim()}` : `Stamp / E-Stamp No.: ${doc.stampDetails.serialNumber.trim()}`
      );
    }
    if (doc.stampDetails.purchaseDate.trim()) {
      stampParts.push(
        isHindi ? `दिनांक : ${doc.stampDetails.purchaseDate.trim()}` : `Dated: ${doc.stampDetails.purchaseDate.trim()}`
      );
    }
    if (doc.stampDetails.purchasedBy.trim()) {
      stampParts.push(
        isHindi ? `क्रेता : ${doc.stampDetails.purchasedBy.trim()}` : `Purchased By: ${doc.stampDetails.purchasedBy.trim()}`
      );
    }
    if (stampParts.length > 0) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          widowControl: true,
          spacing: { line: lineTwips, after: 100 },
          children: [makeRun(`[ ${stampParts.join(' | ')} ]`, font, Math.max(20, halfPt - 4), { italic: true })],
        })
      );
    }
  }

  // Title & SubTitle
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      widowControl: true,
      spacing: { line: lineTwips, after: 60 },
      children: [makeRun(doc.title.trim() || 'DOCUMENT', font, headingHalfPt, { bold: true, underline: true })],
    })
  );

  if (doc.subTitle.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        spacing: { line: lineTwips, after: 80 },
        children: [makeRun(doc.subTitle.trim(), font, halfPt, { bold: true })],
      })
    );
  }

  if (doc.governingLaw.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        spacing: { line: lineTwips, after: 140 },
        children: [makeRun(`(${doc.governingLaw.trim()})`, font, Math.max(20, halfPt - 2))],
      })
    );
  }

  // Optional Real Word Table of Contents
  if (doc.pageSetup.includeTableOfContents) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        widowControl: true,
        spacing: { line: lineTwips, before: 80, after: 80 },
        children: [
          makeRun(
            isHindi ? 'विषय-सूची (TABLE OF CONTENTS)' : 'TABLE OF CONTENTS',
            font,
            subHeadingHalfPt,
            { bold: true, underline: true }
          ),
        ],
      }),
      new TableOfContents(isHindi ? 'विषय-सूची' : 'Table of Contents', {
        hyperlink: true,
        headingStyleRange: '1-2',
      }),
      new Paragraph({
        spacing: { before: 120, after: 120 },
        children: [],
      })
    );
  }

  // Date / Place & Parties Intro
  if (doc.partiesIntro.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        widowControl: true,
        spacing: { line: lineTwips, after: 100 },
        children: [makeRun(doc.partiesIntro.trim(), font, halfPt)],
      })
    );
  } else if (doc.dateText.trim() || doc.placeText.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        widowControl: true,
        spacing: { line: lineTwips, after: 100 },
        children: [
          makeRun(
            isHindi
              ? `दिनांक : ${doc.dateText.trim()} | स्थान : ${doc.placeText.trim()}`
              : `Date: ${doc.dateText.trim()} | Place: ${doc.placeText.trim()}`,
            font,
            halfPt,
            { bold: true }
          ),
        ],
      })
    );
  }

  // Parties Block
  doc.parties.forEach((party, idx) => {
    const desc = formatPettyPartyBlock(party, doc.language);
    children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        widowControl: true,
        spacing: { line: lineTwips, after: 80 },
        children: [
          ...(party.roleLabel.trim()
            ? [makeRun(`${party.roleLabel.trim()} : `, font, halfPt, { bold: true })]
            : []),
          makeRun(desc, font, halfPt),
        ],
      })
    );
    if (idx < doc.parties.length - 1) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          widowControl: true,
          spacing: { line: lineTwips, after: 60 },
          children: [makeRun(isHindi ? 'एवं' : 'AND', font, halfPt, { bold: true })],
        })
      );
    }
  });

  // Recitals / WHEREAS
  if (doc.recitals.some((r) => r.trim())) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        alignment: AlignmentType.LEFT,
        keepNext: true,
        widowControl: true,
        spacing: { line: lineTwips, before: 140, after: 80 },
        children: [
          makeRun(doc.recitalsHeading.trim() || (isHindi ? 'प्रस्तावना' : 'RECITALS'), font, subHeadingHalfPt, {
            bold: true,
            underline: true,
          }),
        ],
      })
    );

    doc.recitals.forEach((rec) => {
      if (!rec.trim()) return;
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          widowControl: true,
          spacing: { line: lineTwips, after: 90 },
          children: [makeRun(resolvePettyCrossRefs(rec, numberedClauses, doc.language).trim(), font, halfPt)],
        })
      );
    });
  }

  // Operative Clauses Heading
  if (doc.clausesHeading.trim()) {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        alignment: AlignmentType.LEFT,
        keepNext: true,
        widowControl: true,
        spacing: { line: lineTwips, before: 140, after: 80 },
        children: [makeRun(doc.clausesHeading.trim(), font, subHeadingHalfPt, { bold: true, underline: true })],
      })
    );
  }

  // Multi-level Clauses (with optional Chapter Headings + real Word multi-level numbering)
  numberedClauses.forEach((entry) => {
    const { clause, chapterNumberLabel } = entry;

    if (clause.chapterTitle && clause.chapterTitle.trim()) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
          keepNext: true,
          widowControl: true,
          spacing: { line: lineTwips, before: 180, after: 80 },
          children: [
            makeRun(
              `${chapterNumberLabel ? `${chapterNumberLabel} — ` : ''}${clause.chapterTitle.trim()}`,
              font,
              subHeadingHalfPt,
              { bold: true, underline: true }
            ),
          ],
        })
      );
    }

    const resolvedBody = resolvePettyCrossRefs(clause.text, numberedClauses, doc.language).trim();

    children.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        widowControl: true,
        numbering: {
          reference: 'petty-multilevel',
          level: Math.max(0, Math.min(2, clause.level - 1)),
        },
        spacing: { line: lineTwips, after: 90 },
        children: [
          ...(clause.heading && clause.heading.trim()
            ? [makeRun(`${clause.heading.trim()}: `, font, halfPt, { bold: true })]
            : []),
          makeRun(resolvedBody, font, halfPt),
        ],
      })
    );
  });

  // Schedules / Annexures with real Word tables
  doc.schedules.forEach((schedule) => {
    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_2,
        alignment: AlignmentType.CENTER,
        keepNext: true,
        widowControl: true,
        spacing: { line: lineTwips, before: 180, after: 80 },
        children: [makeRun(schedule.title.trim() || 'SCHEDULE', font, subHeadingHalfPt, { bold: true, underline: true })],
      })
    );

    if (schedule.subtitle && schedule.subtitle.trim()) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          keepNext: true,
          widowControl: true,
          spacing: { line: lineTwips, after: 80 },
          children: [makeRun(schedule.subtitle.trim(), font, halfPt)],
        })
      );
    }

    const colCount = Math.max(1, schedule.columns.length);
    const colWidthPct = Math.floor(100 / colCount);

    const headerRow = new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: schedule.columns.map(
        (col) =>
          new TableCell({
            width: { size: colWidthPct, type: WidthType.PERCENTAGE },
            borders: TABLE_CELL_BORDERS,
            shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                widowControl: true,
                spacing: { line: lineTwips },
                children: [makeRun(col, font, halfPt, { bold: true })],
              }),
            ],
          })
      ),
    });

    const bodyRows = schedule.rows.map(
      (row) =>
        new TableRow({
          cantSplit: true,
          children: schedule.columns.map((_, cIdx) => (
            new TableCell({
              width: { size: colWidthPct, type: WidthType.PERCENTAGE },
              borders: TABLE_CELL_BORDERS,
              margins: { top: 80, bottom: 80, left: 100, right: 100 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  widowControl: true,
                  spacing: { line: lineTwips },
                  children: [makeRun(row[cIdx] ?? '', font, halfPt)],
                }),
              ],
            })
          )),
        })
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [headerRow, ...bodyRows],
      })
    );
  });

  // Execution Block
  children.push(
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      alignment: AlignmentType.LEFT,
      keepNext: true,
      widowControl: true,
      spacing: { line: lineTwips, before: 200, after: 80 },
      children: [
        makeRun(
          doc.executionHeading.trim() || (isHindi ? 'साक्ष्य एवं हस्ताक्षर' : 'IN WITNESS WHEREOF'),
          font,
          subHeadingHalfPt,
          { bold: true, underline: true }
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      widowControl: true,
      spacing: { line: lineTwips, after: 140 },
      children: [makeRun(doc.executionNote.trim(), font, halfPt)],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      widowControl: true,
      spacing: { line: lineTwips, after: 160 },
      children: [
        makeRun(
          isHindi
            ? `स्थान : ${doc.placeText.trim() || '________'}   |   दिनांक : ${doc.dateText.trim() || '________'}`
            : `Place: ${doc.placeText.trim() || '________'}   |   Date: ${doc.dateText.trim() || '________'}`,
          font,
          halfPt,
          { bold: true }
        ),
      ],
    })
  );

  // Party Signatures Table (2 columns cleanly)
  const sigRows: TableRow[] = [];
  for (let i = 0; i < doc.parties.length; i += 2) {
    const pLeft = doc.parties[i];
    const pRight = doc.parties[i + 1];
    sigRows.push(
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: NO_CELL_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { line: lineTwips, before: 260, after: 20 },
                children: [makeRun('____________________________', font, halfPt)],
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { line: lineTwips, after: 20 },
                children: [makeRun(pLeft.name.trim() || pLeft.roleLabel, font, halfPt, { bold: true })],
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { line: lineTwips, after: 100 },
                children: [makeRun(`(${pLeft.roleLabel.trim() || (isHindi ? 'पक्षकार' : 'Party')})`, font, Math.max(20, halfPt - 2))],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: NO_CELL_BORDERS,
            children: pRight
              ? [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { line: lineTwips, before: 260, after: 20 },
                    children: [makeRun('____________________________', font, halfPt)],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { line: lineTwips, after: 20 },
                    children: [makeRun(pRight.name.trim() || pRight.roleLabel, font, halfPt, { bold: true })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { line: lineTwips, after: 100 },
                    children: [makeRun(`(${pRight.roleLabel.trim() || (isHindi ? 'पक्षकार' : 'Party')})`, font, Math.max(20, halfPt - 2))],
                  }),
                ]
              : [new Paragraph({ children: [] })],
          }),
        ],
      })
    );
  }

  if (sigRows.length > 0) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: sigRows,
      })
    );
  }

  // Witness Block
  if (doc.includeWitnesses && doc.witnesses.length > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        keepNext: true,
        widowControl: true,
        spacing: { line: lineTwips, before: 200, after: 80 },
        children: [
          makeRun(isHindi ? 'साक्षीगण (WITNESSES) :' : 'WITNESSES:', font, halfPt, {
            bold: true,
            underline: true,
          }),
        ],
      })
    );

    const wCells = doc.witnesses.map((w, idx) => (
      new TableCell({
        width: { size: Math.floor(100 / Math.max(1, doc.witnesses.length)), type: WidthType.PERCENTAGE },
        borders: NO_CELL_BORDERS,
        children: [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { line: lineTwips, after: 40 },
            children: [
              makeRun(
                isHindi ? `साक्षी ${idx + 1} : ${w.name.trim() || '________________'}` : `Witness ${idx + 1}: ${w.name.trim() || '________________'}`,
                font,
                halfPt,
                { bold: true }
              ),
            ],
          }),
          ...(w.parentage.trim()
            ? [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  spacing: { line: lineTwips, after: 20 },
                  children: [makeRun(w.parentage.trim(), font, Math.max(20, halfPt - 2))],
                }),
              ]
            : []),
          ...(w.address.trim()
            ? [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  spacing: { line: lineTwips, after: 60 },
                  children: [makeRun(w.address.trim(), font, Math.max(20, halfPt - 2))],
                }),
              ]
            : []),
        ],
      })
    ));

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: [new TableRow({ cantSplit: true, children: wCells })],
      })
    );
  }

  // Optional Drafted-by Advocate Footer
  if (doc.includeAdvocateFooter && doc.advocateName.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        widowControl: true,
        spacing: { line: lineTwips, before: 220, after: 20 },
        children: [
          makeRun(
            isHindi
              ? `प्रारूपकार : ${doc.advocateName.trim()} (अधिवक्ता${doc.advocateEnrollment.trim() ? `, पंजीयन क्र. ${doc.advocateEnrollment.trim()}` : ''})`
              : `Drafted By: ${doc.advocateName.trim()}, Advocate${doc.advocateEnrollment.trim() ? ` (Enrl. No. ${doc.advocateEnrollment.trim()})` : ''}`,
            font,
            Math.max(20, halfPt - 2),
            { italic: true }
          ),
        ],
      })
    );
  }

  // Optional Header & Footer
  const headerObj = doc.pageSetup.headerText.trim()
    ? new Header({
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [makeRun(doc.pageSetup.headerText.trim(), font, Math.max(18, halfPt - 4), { italic: true })],
          }),
        ],
      })
    : undefined;

  const footerChildren: Paragraph[] = [];
  if (doc.pageSetup.footerText.trim()) {
    footerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [makeRun(doc.pageSetup.footerText.trim(), font, Math.max(18, halfPt - 4))],
      })
    );
  }
  footerChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          children: [PageNumber.CURRENT],
          font,
          size: Math.max(20, halfPt - 4),
        }),
      ],
    })
  );

  const footerObj = new Footer({ children: footerChildren });

  const wordDoc = new Document({
    features: {
      updateFields: doc.pageSetup.includeTableOfContents,
    },
    numbering: {
      config: [
        {
          reference: 'petty-multilevel',
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: '%1.',
              alignment: AlignmentType.LEFT,
              style: {
                paragraph: { indent: { left: 360, hanging: 360 } },
                run: { font, size: halfPt },
              },
            },
            {
              level: 1,
              format: LevelFormat.DECIMAL,
              text: '%1.%2.',
              alignment: AlignmentType.LEFT,
              style: {
                paragraph: { indent: { left: 720, hanging: 420 } },
                run: { font, size: halfPt },
              },
            },
            {
              level: 2,
              format: LevelFormat.LOWER_LETTER,
              text: '(%3)',
              alignment: AlignmentType.LEFT,
              style: {
                paragraph: { indent: { left: 1080, hanging: 360 } },
                run: { font, size: halfPt },
              },
            },
          ],
        },
      ],
    },
    styles: {
      default: {
        document: {
          run: { font, size: halfPt },
          paragraph: { spacing: { line: lineTwips } },
        },
        heading1: {
          run: { font, size: subHeadingHalfPt, bold: true },
        },
        heading2: {
          run: { font, size: subHeadingHalfPt, bold: true },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: pageDims,
            margin: marginsTwips,
          },
        },
        headers: headerObj ? { default: headerObj } : undefined,
        footers: { default: footerObj },
        children,
      },
    ],
  });

  const rawBlob = await Packer.toBlob(wordDoc);
  const rawBuffer = await rawBlob.arrayBuffer();

  const zip = await JSZip.loadAsync(rawBuffer);
  const xmlFiles = Object.keys(zip.files).filter(
    (name) => name.startsWith('word/') && name.endsWith('.xml')
  );

  await Promise.all(
    xmlFiles.map(async (fileName) => {
      const file = zip.file(fileName);
      if (!file) return;
      let xml = await file.async('string');

      if (isHindi) {
        xml = patchHindiXmlProperties(xml, halfPt);
        if (fileName === 'word/document.xml') {
          xml = patchSectionPageNumbersXml(xml, doc.language, doc.pageSetup.pageNumberDigits);
        }
        if (fileName === 'word/numbering.xml') {
          xml = patchNumberingXmlForHindi(xml, doc.pageSetup.clauseDigits);
        }
      } else {
        xml = patchEnglishFontInStyles(xml, doc.pageSetup.englishFont || 'Times New Roman', halfPt);
      }

      zip.file(fileName, xml);
    })
  );

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function downloadPettyDocx(doc: PettyDocument): Promise<void> {
  const bytes = await exportPettyDocxBytes(doc);
  const safeBase =
    (doc.title || doc.templateName || 'petty-document')
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 64)
      .trim() || 'petty-document';
  const blob = new Blob([bytes as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeBase}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
