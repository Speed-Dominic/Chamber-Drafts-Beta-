import JSZip from 'jszip';
import type {
  PettyEnglishFont,
  PettyLanguage,
  PettyLineSpacing,
  PettyPageSetup,
  PettyPaperSize,
  PettyPartyEntityType,
  PettyTemplate,
} from './types';
import { clampPettyFontSize, normalizePettyLineSpacing } from './utils';

export interface ExtractedBlock {
  type: 'paragraph' | 'table';
  text: string;
  isBold?: boolean;
  isCentered?: boolean;
  isHeading?: boolean;
  headingLevel?: 1 | 2 | 3;
  listLevel?: 0 | 1 | 2;
  fontSizePt?: number;
  columns?: string[];
  rows?: string[][];
}

export interface TemplateExtractionResult {
  template: PettyTemplate;
  summary: string;
  warnings: string[];
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function mapEnglishFontName(raw?: string): PettyEnglishFont {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('calibri')) return 'Calibri';
  if (lower.includes('arial') || lower.includes('helvetica')) return 'Arial';
  if (lower.includes('cambria')) return 'Cambria';
  return 'Times New Roman';
}

function mapLineSpacingTwips(wLine?: number, wLineRule?: string): PettyLineSpacing {
  if (!wLine || Number.isNaN(wLine)) return 1.5;
  if (wLineRule && wLineRule !== 'auto') {
    // exact/atLeast in twips: ~240 is 1.0 line for 12pt
    return normalizePettyLineSpacing(wLine / 240);
  }
  return normalizePettyLineSpacing(wLine / 240);
}

function extractInlineXmlText(xmlFragment: string): string {
  // Replace Word tabs & line breaks sensibly before extracting <w:t> / <w:delText>
  const withBreaks = xmlFragment
    .replace(/<w:tab\b[^>]*\/>/g, ' ')
    .replace(/<w:(?:br|cr)\b[^>]*\/>/g, ' ');
  const parts: string[] = [];
  const tRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;
  let m: RegExpExecArray | null;
  while ((m = tRegex.exec(withBreaks)) !== null) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join('').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractParagraphFontAndStyle(
  pXml: string,
  stylesXml: string
): {
  isBold: boolean;
  isCentered: boolean;
  headingLevel?: 1 | 2 | 3;
  listLevel?: 0 | 1 | 2;
  fontName?: string;
  fontSizePt?: number;
  lineSpacing?: PettyLineSpacing;
} {
  const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/);
  const pPr = pPrMatch ? pPrMatch[1] : '';

  const pStyleMatch = pPr.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/);
  const styleId = pStyleMatch ? pStyleMatch[1] : '';
  let headingLevel: 1 | 2 | 3 | undefined;
  if (/heading\s*1|^h1$/i.test(styleId)) headingLevel = 1;
  else if (/heading\s*2|^h2$/i.test(styleId)) headingLevel = 2;
  else if (/heading\s*3|^h3$/i.test(styleId)) headingLevel = 3;

  const jcMatch = pPr.match(/<w:jc\b[^>]*w:val="([^"]+)"/);
  const isCentered = jcMatch?.[1]?.toLowerCase() === 'center';

  const ilvlMatch = pPr.match(/<w:ilvl\b[^>]*w:val="(\d+)"/);
  let listLevel: 0 | 1 | 2 | undefined;
  if (ilvlMatch) {
    const num = Number(ilvlMatch[1]);
    listLevel = num <= 0 ? 0 : num === 1 ? 1 : 2;
  } else if (/<w:numPr\b/.test(pPr)) {
    listLevel = 0;
  }

  const spacingMatch = pPr.match(/<w:spacing\b([^>]*)\/>/);
  let lineSpacing: PettyLineSpacing | undefined;
  if (spacingMatch) {
    const lineAttr = spacingMatch[1].match(/w:line="(\d+)"/);
    const ruleAttr = spacingMatch[1].match(/w:lineRule="([^"]+)"/);
    if (lineAttr) {
      lineSpacing = mapLineSpacingTwips(Number(lineAttr[1]), ruleAttr?.[1]);
    }
  }

  // Bold check on pPr/rPr or majority of runs
  const hasBoldTag = /<w:b\b(?:\s+w:val="(?:true|1)")?\s*\/>/.test(pXml) && !/<w:b\b[^>]*w:val="(?:false|0)"/.test(pXml);

  // Font & size check from runs (prefer non-heading body run size or first run size)
  const rFontMatch = pXml.match(/<w:rFonts\b[^>]*w:(?:cs|ascii|hAnsi)="([^"]+)"/);
  const szMatch = pXml.match(/<w:sz(?:Cs)?\b[^>]*w:val="(\d+)"/);

  let fontName = rFontMatch?.[1];
  let fontSizePt = szMatch ? Number(szMatch[1]) / 2 : undefined;

  if ((!fontName || !fontSizePt) && styleId && stylesXml) {
    const escapedId = styleId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const styleBlock = stylesXml.match(new RegExp(`<w:style\\b[^>]*w:styleId="${escapedId}"[^>]*>[\\s\\S]*?<\\/w:style>`));
    if (styleBlock) {
      if (!fontName) {
        const sFont = styleBlock[0].match(/<w:rFonts\b[^>]*w:(?:cs|ascii|hAnsi)="([^"]+)"/);
        if (sFont) fontName = sFont[1];
      }
      if (!fontSizePt) {
        const sSz = styleBlock[0].match(/<w:sz(?:Cs)?\b[^>]*w:val="(\d+)"/);
        if (sSz) fontSizePt = Number(sSz[1]) / 2;
      }
    }
  }

  return {
    isBold: hasBoldTag || Boolean(headingLevel),
    isCentered,
    headingLevel,
    listLevel,
    fontName,
    fontSizePt,
    lineSpacing,
  };
}

/**
 * Splits top-level XML children inside <w:body> preserving sequential order of <w:p> and <w:tbl>.
 */
function parseWordBodyElements(bodyXml: string, stylesXml: string): ExtractedBlock[] {
  const blocks: ExtractedBlock[] = [];
  let idx = 0;

  while (idx < bodyXml.length) {
    const nextP = bodyXml.indexOf('<w:p', idx);
    const nextTbl = bodyXml.indexOf('<w:tbl', idx);

    let targetTag: 'p' | 'tbl' | null = null;
    let startPos = -1;

    if (nextP !== -1 && (nextTbl === -1 || nextP < nextTbl)) {
      // Ensure '<w:p' is followed by '>' or whitespace (not '<w:pPr' etc.)
      const ch = bodyXml[nextP + 4];
      if (ch === '>' || ch === ' ') {
        targetTag = 'p';
        startPos = nextP;
      } else {
        idx = nextP + 4;
        continue;
      }
    } else if (nextTbl !== -1) {
      const ch = bodyXml[nextTbl + 6];
      if (ch === '>' || ch === ' ') {
        targetTag = 'tbl';
        startPos = nextTbl;
      } else {
        idx = nextTbl + 6;
        continue;
      }
    } else {
      break;
    }

    if (targetTag === 'p') {
      // Match self-closing <w:p .../> or </w:p>
      const openEnd = bodyXml.indexOf('>', startPos);
      if (openEnd === -1) break;
      if (bodyXml[openEnd - 1] === '/') {
        idx = openEnd + 1;
        continue;
      }
      const closePos = bodyXml.indexOf('</w:p>', openEnd);
      if (closePos === -1) break;
      const pXml = bodyXml.slice(startPos, closePos + 6);
      idx = closePos + 6;

      // Skip TOC field instruction noise
      if (/instrText[^>]*>[^<]*TOC\b/i.test(pXml)) continue;

      const text = extractInlineXmlText(pXml);
      if (!text) continue;
      const meta = extractParagraphFontAndStyle(pXml, stylesXml);
      blocks.push({
        type: 'paragraph',
        text,
        isBold: meta.isBold,
        isCentered: meta.isCentered,
        isHeading: Boolean(meta.headingLevel),
        headingLevel: meta.headingLevel,
        listLevel: meta.listLevel,
        fontSizePt: meta.fontSizePt,
      });
    } else {
      // Nested tables possible; scan depth for <w:tbl and </w:tbl>
      let depth = 0;
      let cursor = startPos;
      let endPos = -1;
      while (cursor < bodyXml.length) {
        const openIdx = bodyXml.indexOf('<w:tbl', cursor);
        const closeIdx = bodyXml.indexOf('</w:tbl>', cursor);
        if (closeIdx === -1) break;
        if (openIdx !== -1 && openIdx < closeIdx && (bodyXml[openIdx + 6] === '>' || bodyXml[openIdx + 6] === ' ')) {
          depth += 1;
          cursor = openIdx + 6;
        } else {
          depth -= 1;
          cursor = closeIdx + 8;
          if (depth <= 0) {
            endPos = cursor;
            break;
          }
        }
      }
      if (endPos === -1) break;
      const tblXml = bodyXml.slice(startPos, endPos);
      idx = endPos;

      const trMatches = Array.from(tblXml.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g));
      const parsedRows: string[][] = [];
      for (const tr of trMatches) {
        const tcMatches = Array.from(tr[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g));
        const cells = tcMatches.map((tc) => {
          const pTexts = Array.from(tc[1].matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g))
            .map((p) => extractInlineXmlText(p[0]))
            .filter(Boolean);
          return pTexts.join(' ').trim();
        });
        if (cells.some(Boolean)) {
          parsedRows.push(cells);
        }
      }

      if (parsedRows.length >= 1) {
        const colCount = Math.max(...parsedRows.map((r) => r.length));
        const normalizedRows = parsedRows.map((r) => {
          const padded = [...r];
          while (padded.length < colCount) padded.push('');
          return padded;
        });

        // If 2-column table looks like layout-only signature block (Witnesses/Signatures with empty cells), keep as note, not schedule
        const flattened = normalizedRows.flat().join(' ');
        const isPureSignatureGrid =
          colCount === 2 &&
          normalizedRows.length <= 3 &&
          /(signature|witness|first party|second party|प्रथम पक्ष|द्वितीय पक्ष|साक्षी|हस्ताक्षर)/i.test(flattened) &&
          normalizedRows.length <= 2;

        if (!isPureSignatureGrid && normalizedRows.length >= 2) {
          blocks.push({
            type: 'table',
            text: '',
            columns: normalizedRows[0].map((c, ci) => c || `Column ${ci + 1}`),
            rows: normalizedRows.slice(1),
          });
        }
      }
    }
  }

  return blocks;
}

async function extractDocxStructure(bytes: Uint8Array): Promise<{
  blocks: ExtractedBlock[];
  pageSetup: Partial<PettyPageSetup>;
  hasToc: boolean;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const zip = await JSZip.loadAsync(bytes);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Invalid Word (.docx) archive: word/document.xml not found.');
  }
  const docXml = await docFile.async('string');
  const stylesXml = (await zip.file('word/styles.xml')?.async('string')) || '';

  const bodyMatch = docXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  // Detect TOC field
  const hasToc = /instrText[^>]*>[^<]*TOC\b/i.test(bodyXml);

  // Extract section geometry (w:sectPr)
  const sectMatches = Array.from(bodyXml.matchAll(/<w:sectPr\b[^>]*>([\s\S]*?)<\/w:sectPr>/g));
  const lastSect = sectMatches.length > 0 ? sectMatches[sectMatches.length - 1][1] : '';

  let paperSize: PettyPaperSize = 'A4';
  const pgSzMatch = lastSect.match(/<w:pgSz\b([^>]*)\/>/);
  if (pgSzMatch) {
    const hMatch = pgSzMatch[1].match(/w:h="(\d+)"/);
    const wMatch = pgSzMatch[1].match(/w:w="(\d+)"/);
    const hTwips = hMatch ? Number(hMatch[1]) : 16838;
    const wTwips = wMatch ? Number(wMatch[1]) : 11906;
    const majorTwips = Math.max(hTwips, wTwips);
    // Legal height = 20160 twips (14 in); A4 height = 16838 twips (11.69 in)
    paperSize = majorTwips >= 18200 ? 'LEGAL' : 'A4';
  }

  const margins = { top: 1.0, right: 1.0, bottom: 1.0, left: 1.5 };
  const pgMarMatch = lastSect.match(/<w:pgMar\b([^>]*)\/>/);
  if (pgMarMatch) {
    const attrs = pgMarMatch[1];
    const readIn = (name: string, fallback: number) => {
      const m = attrs.match(new RegExp(`w:${name}="(\\d+)"`));
      if (!m) return fallback;
      const inches = Math.round((Number(m[1]) / 1440) * 100) / 100;
      return Math.max(0.3, Math.min(3.0, inches));
    };
    margins.top = readIn('top', 1.0);
    margins.right = readIn('right', 1.0);
    margins.bottom = readIn('bottom', 1.0);
    margins.left = readIn('left', 1.5);
  }

  // Extract header & footer text if present
  let headerText = '';
  let footerText = '';
  const headerKeys = Object.keys(zip.files).filter((k) => /^word\/header\d*\.xml$/.test(k));
  for (const hk of headerKeys) {
    const hx = await zip.file(hk)?.async('string');
    if (hx) {
      const txt = extractInlineXmlText(hx).replace(/\bPAGE\b|\bNUMPAGES\b/g, '').trim();
      if (txt) {
        headerText = txt;
        break;
      }
    }
  }
  const footerKeys = Object.keys(zip.files).filter((k) => /^word\/footer\d*\.xml$/.test(k));
  for (const fk of footerKeys) {
    const fx = await zip.file(fk)?.async('string');
    if (fx) {
      const txt = extractInlineXmlText(fx).replace(/\bPAGE\b|\bNUMPAGES\b/g, '').trim();
      if (txt) {
        footerText = txt;
        break;
      }
    }
  }

  const blocks = parseWordBodyElements(bodyXml, stylesXml);

  // Detect dominant font family, size, and line spacing
  const fontCounts = new Map<string, number>();
  const sizeCounts = new Map<number, number>();
  const spacingCounts = new Map<PettyLineSpacing, number>();

  const defaultDocRunMatch = stylesXml.match(/<w:docDefaults>([\s\S]*?)<\/w:docDefaults>/);
  if (defaultDocRunMatch) {
    const df = defaultDocRunMatch[1].match(/<w:rFonts\b[^>]*w:(?:ascii|cs|hAnsi)="([^"]+)"/);
    if (df) fontCounts.set(df[1], 2);
    const dsz = defaultDocRunMatch[1].match(/<w:sz(?:Cs)?\b[^>]*w:val="(\d+)"/);
    if (dsz) sizeCounts.set(Number(dsz[1]) / 2, 2);
    const dsp = defaultDocRunMatch[1].match(/<w:spacing\b([^>]*)\/>/);
    if (dsp) {
      const lMatch = dsp[1].match(/w:line="(\d+)"/);
      if (lMatch) spacingCounts.set(mapLineSpacingTwips(Number(lMatch[1])), 2);
    }
  }

  const pSampleMatches = Array.from(bodyXml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)).slice(0, 60);
  for (const pm of pSampleMatches) {
    const meta = extractParagraphFontAndStyle(pm[0], stylesXml);
    if (meta.fontName) fontCounts.set(meta.fontName, (fontCounts.get(meta.fontName) || 0) + 1);
    if (meta.fontSizePt && meta.fontSizePt >= 9 && meta.fontSizePt <= 18) {
      sizeCounts.set(meta.fontSizePt, (sizeCounts.get(meta.fontSizePt) || 0) + 1);
    }
    if (meta.lineSpacing) {
      spacingCounts.set(meta.lineSpacing, (spacingCounts.get(meta.lineSpacing) || 0) + 1);
    }
  }

  const topFont = Array.from(fontCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  const topSize = Array.from(sizeCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  const topSpacing = Array.from(spacingCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];

  return {
    blocks,
    hasToc,
    warnings,
    pageSetup: {
      paperSize,
      englishFont: mapEnglishFontName(topFont),
      fontSizePt: topSize,
      lineSpacing: topSpacing || 1.5,
      margins,
      headerText,
      footerText,
      includeTableOfContents: hasToc,
    },
  };
}

async function extractOdtStructure(bytes: Uint8Array): Promise<{
  blocks: ExtractedBlock[];
  pageSetup: Partial<PettyPageSetup>;
  hasToc: boolean;
  warnings: string[];
}> {
  const zip = await JSZip.loadAsync(bytes);
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('Invalid ODT archive: content.xml not found.');
  }
  const contentXml = await contentFile.async('string');
  const blocks: ExtractedBlock[] = [];
  const paraRegex = /<text:(?:p|h)\b([^>]*)>([\s\S]*?)<\/text:(?:p|h)>/g;
  let m: RegExpExecArray | null;
  while ((m = paraRegex.exec(contentXml)) !== null) {
    const attrs = m[1];
    const isH = m[0].startsWith('<text:h');
    const levelMatch = attrs.match(/text:outline-level="(\d+)"/);
    const rawText = decodeXmlEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!rawText) continue;
    blocks.push({
      type: 'paragraph',
      text: rawText,
      isHeading: isH,
      isBold: isH,
      headingLevel: levelMatch ? (Math.min(3, Math.max(1, Number(levelMatch[1]))) as 1 | 2 | 3) : undefined,
    });
  }

  return {
    blocks,
    hasToc: false,
    warnings: ['ODT format parsed via paragraph text; verify margins and font settings in the preview below.'],
    pageSetup: { paperSize: 'A4', lineSpacing: 1.5 },
  };
}

interface PdfLine {
  y: number;
  minX: number;
  maxX: number;
  text: string;
  fontSizePt: number;
}

async function extractPdfStructure(bytes: Uint8Array): Promise<{
  blocks: ExtractedBlock[];
  pageSetup: Partial<PettyPageSetup>;
  hasToc: boolean;
  warnings: string[];
}> {
  const warnings: string[] = [];
  const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
  if (!(globalThis as any).pdfjsWorker) {
    try {
      const workerMod = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
      (globalThis as any).pdfjsWorker = workerMod;
    } catch {
      // Fallback: pdfjs-dist still checks disableWorker or fake worker cleanly
    }
  }

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    isEvalSupported: false,
    verbosity: 0,
  } as any);

  const pdfDoc = await loadingTask.promise;
  if (pdfDoc.numPages === 0) {
    throw new Error('The uploaded PDF contains 0 pages.');
  }

  let pageWidthPt = 595;
  let pageHeightPt = 842;
  let globalMinX = Infinity;
  let globalMaxX = 0;
  let globalTopMarginPt = Infinity;
  let globalBottomMarginPt = Infinity;
  const sizeCounts = new Map<number, number>();
  const allParagraphs: ExtractedBlock[] = [];

  for (let pNum = 1; pNum <= pdfDoc.numPages; pNum++) {
    const page = await pdfDoc.getPage(pNum);
    const vp = page.getViewport({ scale: 1 });
    if (pNum === 1) {
      pageWidthPt = vp.width;
      pageHeightPt = vp.height;
    }

    const content = await page.getTextContent();
    const lines: PdfLine[] = [];

    for (const rawItem of content.items as any[]) {
      const str = typeof rawItem?.str === 'string' ? rawItem.str : '';
      if (!str.trim()) continue;
      const tr = Array.isArray(rawItem.transform) ? rawItem.transform : [12, 0, 0, 12, 72, 700];
      const x = Number(tr[4]) || 0;
      const y = Number(tr[5]) || 0;
      const fontPt = Math.round(Math.max(8, Math.min(28, Number(rawItem.height) || Math.abs(Number(tr[3])) || 12)));
      const itemW = Math.max(4, Number(rawItem.width) || str.length * fontPt * 0.45);

      let line = lines.find((l) => Math.abs(l.y - y) <= Math.max(3, fontPt * 0.35));
      if (!line) {
        line = { y, minX: x, maxX: x + itemW, text: '', fontSizePt: fontPt };
        lines.push(line);
      }
      // Append sorted horizontally later; collect tokens temporarily on line
      (line as any)._items = (line as any)._items || [];
      (line as any)._items.push({ x, str, w: itemW, fontPt });
      line.minX = Math.min(line.minX, x);
      line.maxX = Math.max(line.maxX, x + itemW);
    }

    // Sort top-to-bottom (higher y first in PDF coordinate space)
    lines.sort((a, b) => b.y - a.y);

    for (const line of lines) {
      const tokens: Array<{ x: number; str: string; w: number; fontPt: number }> = (line as any)._items || [];
      tokens.sort((a, b) => a.x - b.x);
      let joined = '';
      let prevEndX = -1;
      for (const tok of tokens) {
        if (prevEndX >= 0 && tok.x - prevEndX > Math.max(2, tok.fontPt * 0.18) && !joined.endsWith(' ') && !tok.str.startsWith(' ')) {
          joined += ' ';
        }
        joined += tok.str;
        prevEndX = tok.x + tok.w;
      }
      line.text = joined.replace(/\s+/g, ' ').trim();
      if (!line.text) continue;

      const avgFont = Math.round(tokens.reduce((acc, t) => acc + t.fontPt, 0) / Math.max(1, tokens.length));
      line.fontSizePt = avgFont;

      // Filter isolated page footer/header digits at very top or very bottom
      const isIsolatedPageNum =
        (line.y < 52 || line.y > vp.height - 42) &&
        /^(?:page\s*)?(?:\d+|[०-९]+)(?:\s*(?:of|\/)\s*(?:\d+|[०-९]+))?$/i.test(line.text);
      if (isIsolatedPageNum) continue;

      globalMinX = Math.min(globalMinX, line.minX);
      globalMaxX = Math.max(globalMaxX, line.maxX);
      globalTopMarginPt = Math.min(globalTopMarginPt, Math.max(24, vp.height - line.y));
      globalBottomMarginPt = Math.min(globalBottomMarginPt, Math.max(24, line.y));

      if (avgFont >= 9 && avgFont <= 18) {
        sizeCounts.set(avgFont, (sizeCounts.get(avgFont) || 0) + line.text.length);
      }
    }

    // Group adjacent wrapped lines on the page into logical paragraphs
    let currentPara: PdfLine | null = null;
    let prevLineY = 0;

    const flushPara = () => {
      if (!currentPara || !currentPara.text.trim()) return;
      const lineCenter = (currentPara.minX + currentPara.maxX) / 2;
      const pageCenter = vp.width / 2;
      const isCentered =
        Math.abs(lineCenter - pageCenter) < 42 &&
        currentPara.maxX - currentPara.minX < vp.width * 0.72;
      allParagraphs.push({
        type: 'paragraph',
        text: currentPara.text.trim(),
        isCentered,
        fontSizePt: currentPara.fontSizePt,
        listLevel: currentPara.minX > globalMinX + 42 ? 2 : currentPara.minX > globalMinX + 20 ? 1 : undefined,
      });
      currentPara = null;
    };

    const numberedStartRe = /^(?:CHAPTER\s+[IVXLC\d]+|अध्याय\s+[०-९\d]+|SCHEDULE|अनुसूची|(?:[०-९]+|\d+)\.(?:[०-९]+|\d+)?\s|\([a-zA-Zक-ह]+\)\s|WHEREAS|AND WHEREAS|चूँकि|और चूँकि|IN WITNESS)/i;

    for (const line of lines) {
      if (!line.text) continue;
      if (!currentPara) {
        currentPara = { ...line };
        prevLineY = line.y;
        continue;
      }

      const verticalGap = prevLineY - line.y;
      const startsNewListOrSection = numberedStartRe.test(line.text);
      const fontChanged = Math.abs(line.fontSizePt - currentPara.fontSizePt) >= 2;
      const prevWasShortHeading =
        currentPara.text.length < 72 &&
        (currentPara.fontSizePt > 13 || /^[A-Z\s\-:&]+$/.test(currentPara.text));
      const largeGap = verticalGap > Math.max(22, currentPara.fontSizePt * 1.95);

      if (startsNewListOrSection || fontChanged || prevWasShortHeading || largeGap) {
        flushPara();
        currentPara = { ...line };
      } else {
        currentPara.text = `${currentPara.text} ${line.text}`.replace(/\s+/g, ' ');
        currentPara.maxX = Math.max(currentPara.maxX, line.maxX);
      }
      prevLineY = line.y;
    }
    flushPara();
  }

  if (allParagraphs.length === 0) {
    throw new Error(
      'No selectable text could be extracted from this PDF (it appears to be a scanned image PDF). Please upload a text-based PDF or a Word (.docx) file.'
    );
  }

  // Legal PDF: ~612 x 1008pt (14in tall); A4 PDF: ~595 x 842pt (11.69in tall)
  const paperSize: PettyPaperSize = Math.max(pageWidthPt, pageHeightPt) >= 910 ? 'LEGAL' : 'A4';
  const roundQuarterIn = (pt: number, fallback: number) => {
    if (!Number.isFinite(pt)) return fallback;
    const inches = Math.round((pt / 72) * 4) / 4;
    return Math.max(0.5, Math.min(2.5, inches));
  };

  const margins = {
    left: roundQuarterIn(globalMinX, 1.5),
    right: roundQuarterIn(pageWidthPt - globalMaxX, 1.0),
    top: roundQuarterIn(globalTopMarginPt, 1.0),
    bottom: roundQuarterIn(globalBottomMarginPt, 1.0),
  };

  const dominantFontPt =
    Array.from(sizeCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || undefined;

  const hasToc = allParagraphs.some((b) => /^(TABLE OF CONTENTS|CONTENTS|विषय-सूची)$/i.test(b.text));

  return {
    blocks: allParagraphs,
    hasToc,
    warnings,
    pageSetup: {
      paperSize,
      fontSizePt: dominantFontPt,
      margins,
      lineSpacing: 1.5,
      includeTableOfContents: hasToc,
    },
  };
}

function detectDominantLanguage(blocks: ExtractedBlock[]): PettyLanguage {
  const joined = blocks.map((b) => b.text).join(' ');
  const devanagariMatches = joined.match(/[\u0900-\u097F]/g) || [];
  const latinMatches = joined.match(/[A-Za-z]/g) || [];
  return devanagariMatches.length > latinMatches.length * 0.4 ? 'hindi' : 'english';
}

function inferEntityType(text: string): PettyPartyEntityType {
  const lower = text.toLowerCase();
  if (/society|samiti|committee|trust|समिति|संस्था|ट्रस्ट/.test(lower)) return 'society';
  if (/ltd|limited|company|pvt|llp|कंपनी|लिमिटेड/.test(lower)) return 'company';
  if (/firm|partners|llp|फर्म|साझेदारी/.test(lower)) return 'firm';
  return 'individual';
}

function stripLeadingNumbering(
  text: string,
  fallbackLevel?: 0 | 1 | 2
): { level: 1 | 2 | 3; cleanedText: string; explicitMatch: boolean } {
  const trimmed = text.trim();

  // Level 2: "1.1.", "1.1 ", "१.१.", "१.१ "
  const l2Match = trimmed.match(/^(?:[०-९]+|\d+)\.(?:[०-९]+|\d+)\.?\s+([\s\S]+)$/);
  if (l2Match) {
    return { level: 2, cleanedText: l2Match[1].trim(), explicitMatch: true };
  }

  // Level 3: "(a) ", "(i) ", "(क) ", "a) ", "क) "
  const l3Match = trimmed.match(/^\(?([a-z]{1,3}|[ivx]{1,4}|[क-ह])\)?[.)]\s+([\s\S]+)$/i);
  if (l3Match) {
    return { level: 3, cleanedText: l3Match[2].trim(), explicitMatch: true };
  }

  // Level 1: "1. ", "1) ", "१. ", "Clause 1: "
  const l1Match = trimmed.match(/^(?:Clause\s+|धारा\s+)?(?:[०-९]+|\d+)[.)\-:]?\s+([\s\S]+)$/i);
  if (l1Match && l1Match[1].length > 3) {
    return { level: 1, cleanedText: l1Match[1].trim(), explicitMatch: true };
  }

  if (fallbackLevel === 1) return { level: 2, cleanedText: trimmed, explicitMatch: false };
  if (fallbackLevel === 2) return { level: 3, cleanedText: trimmed, explicitMatch: false };
  return { level: 1, cleanedText: trimmed, explicitMatch: false };
}

function splitOptionalClauseHeading(text: string): { heading?: string; text: string } {
  // e.g. "Term and Commencement: The Lessor hereby..." or "अवधि एवं प्रारंभ : यह अनुबंध..."
  const colonMatch = text.match(/^([A-Za-z\u0900-\u097F0-9\s,&/\-()]{3,56})\s*[:\-–—]\s+([\s\S]{10,})$/);
  if (colonMatch) {
    const candidate = colonMatch[1].trim();
    // Avoid splitting normal sentences like "Note: ..." unless meaningful title or <= 6 words
    if (candidate.split(/\s+/).length <= 7) {
      return { heading: candidate, text: colonMatch[2].trim() };
    }
  }
  return { text };
}

function buildTemplateFromExtractedBlocks(
  fileName: string,
  blocks: ExtractedBlock[],
  extractedPageSetup: Partial<PettyPageSetup>,
  hasToc: boolean,
  warnings: string[]
): TemplateExtractionResult {
  const language = detectDominantLanguage(blocks);
  const isHindi = language === 'hindi';
  const now = new Date().toISOString();

  const bodyFontSize = extractedPageSetup.fontSizePt
    ? clampPettyFontSize(extractedPageSetup.fontSizePt, language)
    : isHindi
      ? 14
      : 12;

  // Stamp boilerplate lines at top of scanned/converted stamp-paper documents
  const stampSkipRe = /^(?:INDIA NON JUDICIAL|E-?STAMP|GOVERNMENT OF|CERTIFICATE NO|STAMP DUTY|भारतीय गैर न्यायिक|ई-स्टाम्प|स्टाम्प शुल्क)/i;
  let defaultShowStamp = false;
  const filteredBlocks = blocks.filter((b) => {
    if (b.type === 'paragraph' && stampSkipRe.test(b.text)) {
      defaultShowStamp = true;
      return false;
    }
    return true;
  });

  // Extract Title & Subtitle from top short centered/heading lines
  let cursor = 0;
  let defaultTitle = '';
  let defaultSubTitle = '';
  let defaultGoverningLaw = '';

  const introSignalRe = /(THIS\s+[A-Z\s]+\s+IS\s+MADE|BY AND BETWEEN|BETWEEN:|WHEREAS|RECITALS|यह\s+.+\s+निष्पादित|निम्नलिखित पक्षकारों|प्रस्तावना|चूँकि|^\d+\.|^[०-९]+\.)/i;

  while (cursor < Math.min(4, filteredBlocks.length)) {
    const blk = filteredBlocks[cursor];
    if (blk.type !== 'paragraph') break;
    if (introSignalRe.test(blk.text) || blk.text.length > 130) break;

    if (!defaultTitle) {
      defaultTitle = blk.text;
    } else if (!defaultSubTitle) {
      if (/(Act|अधिनियम|Rule|नियम)/i.test(blk.text)) {
        defaultGoverningLaw = blk.text.replace(/^\(|\)$/g, '').trim();
      } else {
        defaultSubTitle = blk.text;
      }
    } else if (!defaultGoverningLaw && /(Act|अधिनियम|Code|संहिता)/i.test(blk.text)) {
      defaultGoverningLaw = blk.text.replace(/^\(|\)$/g, '').trim();
    } else {
      break;
    }
    cursor += 1;
  }

  if (!defaultTitle) {
    defaultTitle = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().toUpperCase();
  }

  let partiesIntro = '';
  const defaultParties: PettyTemplate['defaultParties'] = [];
  const recitals: string[] = [];
  let recitalsHeading = isHindi ? 'प्रस्तावना' : 'RECITALS';
  let clausesHeading = isHindi ? 'प्रमुख शर्तें एवं नियम :' : 'NOW THIS DEED / AGREEMENT WITNESSETH AS FOLLOWS:';
  const clauses: PettyTemplate['clauses'] = [];
  const schedules: PettyTemplate['schedules'] = [];
  const definedTermsMap = new Map<string, string>();
  let executionHeading = isHindi ? 'साक्ष्य एवं हस्ताक्षर' : 'IN WITNESS WHEREOF';
  let executionNote = '';
  let includeWitnesses = false;

  let mode: 'intro' | 'recitals' | 'clauses' | 'schedules' | 'execution' = 'intro';
  let pendingChapterTitle: string | undefined;
  let pendingScheduleTitle: string | undefined;

  const chapterRe = /^(?:CHAPTER\s+[IVXLC0-9]+|ARTICLE\s+[IVXLC0-9]+|PART\s+[IVXLC0-9]+|अध्याय\s+[०-९\d]+|भाग\s+[०-९\d]+)\b[\s:—\-]*(.*)$/i;
  const scheduleHeadRe = /^(?:SCHEDULE|ANNEXURE|अनुसूची|संलग्नक)\b/i;
  const executionStartRe = /^(?:IN WITNESS WHEREOF|WITNESSES\s*:|साक्ष्य एवं हस्ताक्षर|निष्पादन|अतः दोनों पक्षों ने|इति दिनांक)/i;
  const witnessMarkerRe = /^(?:WITNESS(?:ES)?\s*:?|1\.\s*Witness|साक्षी(?:\s*गण)?\s*:?)/i;

  for (let i = cursor; i < filteredBlocks.length; i++) {
    const blk = filteredBlocks[i];

    // Extract defined terms from prose anywhere
    const defMatches = Array.from(
      blk.text.matchAll(/(?:hereinafter referred to as|hereinafter called|जिसे इसमें आगे|यानी)\s*["'“]([^"'”]{2,40})["'”]/gi)
    );
    for (const dm of defMatches) {
      const term = dm[1].trim();
      if (term && !definedTermsMap.has(term)) {
        definedTermsMap.set(term, isHindi ? 'दस्तावेज़ में परिभाषित पद।' : 'As described in this document.');
      }
    }

    if (blk.type === 'table' && blk.columns) {
      schedules.push({
        title: pendingScheduleTitle || (isHindi ? `अनुसूची-${schedules.length + 1}` : `SCHEDULE ${schedules.length + 1}`),
        columns: blk.columns,
        rows: blk.rows && blk.rows.length > 0 ? blk.rows : [blk.columns.map(() => '[____]')],
      });
      pendingScheduleTitle = undefined;
      continue;
    }

    const txt = blk.text.trim();
    if (!txt) continue;

    // Witness / Execution detection
    if (witnessMarkerRe.test(txt)) {
      includeWitnesses = true;
      mode = 'execution';
      continue;
    }

    if (executionStartRe.test(txt)) {
      mode = 'execution';
      if (/^(?:IN WITNESS WHEREOF|साक्ष्य एवं हस्ताक्षर)$/i.test(txt)) {
        executionHeading = txt;
      } else {
        executionNote = executionNote ? `${executionNote}\n${txt}` : txt;
      }
      continue;
    }

    if (scheduleHeadRe.test(txt) && txt.length < 100) {
      mode = 'schedules';
      pendingScheduleTitle = txt;
      continue;
    }

    if (/^(?:RECITALS|प्रस्तावना)$/i.test(txt)) {
      recitalsHeading = txt;
      mode = 'recitals';
      continue;
    }

    if (/^(?:NOW THIS|OPERATIVE|TERMS & CONDITIONS|TERMS AND CONDITIONS|COVENANTS|अनुबंध की शर्तें|मुख्य शर्तें)/i.test(txt) && txt.length < 110) {
      clausesHeading = txt;
      mode = 'clauses';
      continue;
    }

    if (/^(?:WHEREAS|AND WHEREAS|चूँकि|और चूँकि)\b/i.test(txt)) {
      mode = 'recitals';
      recitals.push(txt);
      continue;
    }

    // Chapter detection
    const chMatch = txt.match(chapterRe);
    if (chMatch && txt.length < 110) {
      mode = 'clauses';
      pendingChapterTitle = txt;
      continue;
    }

    if (mode === 'intro') {
      if (/(FIRST PARTY|SECOND PARTY|LESSOR|LESSEE|VENDOR|PURCHASER|EMPLOYER|EMPLOYEE|PARTNER|SOCIETY|प्रथम पक्ष|द्वितीय पक्ष|विक्रेता|क्रेता|भवन स्वामी|किरायेदार)/i.test(txt) && txt.length < 220) {
        const roleMatch = txt.match(/(?:\(|^)([A-Z\s\/]{4,40}|प्रथम पक्ष[^:—\n]*|द्वितीय पक्ष[^:—\n]*)(?:\)|:|$)/);
        defaultParties.push({
          entityType: inferEntityType(txt),
          roleLabel: roleMatch?.[1]?.trim() || (isHindi ? `पक्षकार ${defaultParties.length + 1}` : `PARTY ${defaultParties.length + 1}`),
          namePlaceholder: '[____]',
          parentagePlaceholder: isHindi ? 'पुत्र/पुत्री/पत्नी श्री [____]' : 'S/o / D/o / W/o [____]',
        });
        continue;
      }

      if (!partiesIntro && /(THIS\s+.+\s+IS\s+MADE|BY AND BETWEEN|BETWEEN|निम्नलिखित पक्षकारों के मध्य|निष्पादित किया जाता है)/i.test(txt)) {
        partiesIntro = txt;
        continue;
      }

      // Fall through to clauses once numbered lines or main prose starts
      mode = 'clauses';
    }

    if (mode === 'execution') {
      if (/(?:sign|signature|party|हस्ताक्षर|नाम व पता)/i.test(txt) && txt.length < 80) {
        if (/witness|साक्षी/i.test(txt)) includeWitnesses = true;
        continue;
      }
      executionNote = executionNote ? `${executionNote}\n${txt}` : txt;
      continue;
    }

    if (mode === 'schedules') {
      // If schedule has text lines without a Word table (e.g. PDF boundaries), save as a 2-column schedule row
      const existingSch = schedules[schedules.length - 1];
      if (!existingSch || pendingScheduleTitle) {
        schedules.push({
          title: pendingScheduleTitle || (isHindi ? `अनुसूची-${schedules.length + 1}` : `SCHEDULE ${schedules.length + 1}`),
          columns: isHindi ? ['विवरण', 'जानकारी'] : ['Particulars', 'Details'],
          rows: [[txt, '']],
        });
        pendingScheduleTitle = undefined;
      } else {
        existingSch.rows.push([txt, '']);
      }
      continue;
    }

    // Clauses (and short unnumbered headings right before clauses)
    const stripped = stripLeadingNumbering(txt, blk.listLevel);
    if (!stripped.explicitMatch && (blk.headingLevel === 1 || blk.headingLevel === 2) && txt.length < 90 && !/[।.]$/.test(txt)) {
      pendingChapterTitle = txt;
      continue;
    }

    const { heading, text: cleanBody } = splitOptionalClauseHeading(stripped.cleanedText);
    clauses.push({
      level: stripped.level,
      chapterTitle: stripped.level === 1 ? pendingChapterTitle : undefined,
      heading,
      text: cleanBody,
    });
    if (stripped.level === 1) {
      pendingChapterTitle = undefined;
    }
  }

  if (clauses.length === 0) {
    clauses.push({
      level: 1,
      text: isHindi
        ? '[यहाँ दस्तावेज़ की मुख्य शर्तें दर्ज करें।]'
        : '[Insert operative terms and covenants of this document.]',
    });
    warnings.push('No explicit clause paragraphs detected; added a starter clause so you can customize it.');
  }

  const baseName = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported Template';
  const paper = extractedPageSetup.paperSize || (isHindi ? 'LEGAL' : 'A4');
  const m = extractedPageSetup.margins || { top: 1, right: 1, bottom: 1, left: 1.5 };
  const fontLabel = isHindi ? 'Mangal' : (extractedPageSetup.englishFont || 'Times New Roman');
  const summary = `${fileName} · ${isHindi ? 'Hindi' : 'English'} · ${paper} · ${fontLabel} ${bodyFontSize}pt · Margins ${m.left}/${m.right}/${m.top}/${m.bottom} in · ${clauses.length} clauses · ${schedules.length} schedule(s)`;

  const template: PettyTemplate = {
    id: `pt-tpl-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    language,
    name: baseName,
    category: 'Custom',
    description: `Extracted format from ${fileName}`,
    defaultTitle,
    defaultSubTitle,
    defaultGoverningLaw,
    defaultShowStamp,
    defaultIncludeToc: hasToc,
    partiesIntro:
      partiesIntro ||
      (isHindi
        ? 'यह दस्तावेज़ आज दिनांक [____] को स्थान [____] पर निम्नलिखित पक्षकारों के मध्य निष्पादित किया जाता है :'
        : 'THIS INSTRUMENT is made and executed on [____] at [____] BY AND BETWEEN:'),
    defaultParties:
      defaultParties.length > 0
        ? defaultParties
        : [
            {
              entityType: 'individual',
              roleLabel: isHindi ? 'प्रथम पक्ष' : 'FIRST PARTY',
              namePlaceholder: '[____]',
              parentagePlaceholder: isHindi ? 'पुत्र/पुत्री/पत्नी श्री [____]' : 'S/o / D/o / W/o [____]',
            },
            {
              entityType: 'individual',
              roleLabel: isHindi ? 'द्वितीय पक्ष' : 'SECOND PARTY',
              namePlaceholder: '[____]',
              parentagePlaceholder: isHindi ? 'पुत्र/पुत्री/पत्नी श्री [____]' : 'S/o / D/o / W/o [____]',
            },
          ],
    definedTerms: Array.from(definedTermsMap.entries()).map(([term, definition]) => ({
      term,
      definition,
    })),
    recitalsHeading,
    recitals,
    clausesHeading,
    clauses,
    schedules,
    executionHeading,
    executionNote:
      executionNote ||
      (isHindi
        ? 'अतः साक्ष्य में पक्षकारों ने नीचे हस्ताक्षर किए हैं।'
        : 'IN WITNESS WHEREOF, the parties hereto have signed these presents on the date and place first above written.'),
    includeWitnesses,
    defaultPageSetup: {
      paperSize: paper,
      englishFont: isHindi ? 'Times New Roman' : (extractedPageSetup.englishFont || 'Times New Roman'),
      fontSizePt: bodyFontSize,
      lineSpacing: extractedPageSetup.lineSpacing || 1.5,
      margins: m,
      headerText: extractedPageSetup.headerText || '',
      footerText: extractedPageSetup.footerText || '',
      includeTableOfContents: hasToc,
      pageNumberDigits: isHindi ? 'hindi' : 'latin',
      clauseDigits: isHindi ? 'hindi' : 'latin',
    },
    sourceFormatSummary: summary,
    isCustom: true,
    updatedAt: now,
  };

  return { template, summary, warnings };
}

export async function extractPettyTemplateFromBytes(
  bytes: Uint8Array,
  fileName: string
): Promise<TemplateExtractionResult> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.doc')) {
    throw new Error(
      'Legacy binary .doc files are not supported directly. Please save the file as .docx (Word Document) or .pdf and upload again.'
    );
  }

  if (lower.endsWith('.docx')) {
    const docx = await extractDocxStructure(bytes);
    return buildTemplateFromExtractedBlocks(
      fileName,
      docx.blocks,
      docx.pageSetup,
      docx.hasToc,
      docx.warnings
    );
  }

  if (lower.endsWith('.odt')) {
    const odt = await extractOdtStructure(bytes);
    return buildTemplateFromExtractedBlocks(
      fileName,
      odt.blocks,
      odt.pageSetup,
      odt.hasToc,
      odt.warnings
    );
  }

  if (lower.endsWith('.pdf')) {
    const pdf = await extractPdfStructure(bytes);
    return buildTemplateFromExtractedBlocks(
      fileName,
      pdf.blocks,
      pdf.pageSetup,
      pdf.hasToc,
      pdf.warnings
    );
  }

  if (lower.endsWith('.txt')) {
    const text = new TextDecoder('utf-8').decode(bytes);
    const blocks: ExtractedBlock[] = text
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.replace(/\r?\n/g, ' ').trim())
      .filter(Boolean)
      .map((t) => ({ type: 'paragraph', text: t }));
    return buildTemplateFromExtractedBlocks(fileName, blocks, {}, false, []);
  }

  throw new Error('Unsupported file format. Please upload a Word (.docx) or PDF (.pdf) file.');
}
