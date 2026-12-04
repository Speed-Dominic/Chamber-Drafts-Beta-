import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Printer, ZoomIn, ZoomOut } from 'lucide-react';
import type { PettyDocument, PettyPaperSize } from '../types';
import {
  computeNumberedPettyClauses,
  formatPettyDigit,
  formatPettyPartyBlock,
  resolvePettyCrossRefs,
} from '../utils';

interface PettyPagePreviewProps {
  doc: PettyDocument;
  onRequestPrintPdf?: () => void;
}

interface PreviewBlock {
  id: string;
  tocLabel?: string;
  tocIndent?: number;
  render: () => React.ReactNode;
}

const DPI = 96;
const HEADER_RESERVE_IN = 0.28;
const FOOTER_RESERVE_IN = 0.42;

export function triggerPettyPrintPdf(paperSize: PettyPaperSize): void {
  const styleId = 'petty-print-page-override';
  let overrideEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!overrideEl) {
    overrideEl = document.createElement('style');
    overrideEl.id = styleId;
    document.head.appendChild(overrideEl);
  }
  const sizeCss = paperSize === 'LEGAL' ? '8.5in 14in portrait' : 'A4 portrait';
  overrideEl.textContent = `
    @media print {
      @page {
        size: ${sizeCss};
        margin: 0 !important;
      }
    }
  `;
  document.body.classList.add('petty-printing');

  const cleanup = () => {
    document.body.classList.remove('petty-printing');
    const el = document.getElementById(styleId);
    if (el) el.remove();
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    window.print();
    setTimeout(cleanup, 2500);
  }, 60);
}

/**
 * Highlights unfilled placeholders like [____] or [Party Name] in preview
 * while keeping regular text crisp. Highlight disappears automatically in print CSS.
 */
function renderHighlightedText(text: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(/(_{3,}|\[[^\]\n]{1,64}\])/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^(_{3,}|\[[^\]\n]{1,64}\])$/.test(part)) {
      return (
        <span key={idx} className="petty-placeholder-highlight">
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const PettyPagePreview: React.FC<PettyPagePreviewProps> = ({ doc, onRequestPrintPdf }) => {
  const [zoom, setZoom] = useState<number>(0.72);
  const [paginatedIndices, setPaginatedIndices] = useState<number[][]>([[0]]);
  const [tocEntries, setTocEntries] = useState<Array<{ label: string; indent: number; pageNo: number }>>([]);
  const measureRootRef = useRef<HTMLDivElement | null>(null);

  const isHindi = doc.language === 'hindi';
  const isLegal = doc.pageSetup.paperSize === 'LEGAL';
  const pageWidthIn = isLegal ? 8.5 : 8.27;
  const pageHeightIn = isLegal ? 14 : 11.69;

  const fontSizePt = Math.max(10, Math.min(18, doc.pageSetup.fontSizePt || (isHindi ? 14 : 12)));
  const lineSpacing = doc.pageSetup.lineSpacing || 1.5;
  const margins = doc.pageSetup.margins;

  const englishFontFamily = `"${doc.pageSetup.englishFont || 'Times New Roman'}", Georgia, serif`;
  const sheetClass = isHindi ? 'petty-sheet-hindi' : 'petty-sheet-english';

  const contentWidthIn = Math.max(3, pageWidthIn - margins.left - margins.right);
  const headerExtra = doc.pageSetup.headerText.trim() ? HEADER_RESERVE_IN : 0;
  const usableHeightPx = Math.max(
    180,
    (pageHeightIn - margins.top - margins.bottom - FOOTER_RESERVE_IN - headerExtra) * DPI
  );

  const numberedClauses = useMemo(
    () => computeNumberedPettyClauses(doc.clauses, doc.language, doc.pageSetup.clauseDigits),
    [doc.clauses, doc.language, doc.pageSetup.clauseDigits]
  );

  const blocks = useMemo<PreviewBlock[]>(() => {
    const list: PreviewBlock[] = [];

    if (doc.stampDetails.applicable) {
      const stampItems: string[] = [];
      if (doc.stampDetails.value.trim()) {
        stampItems.push(isHindi ? `स्टाम्प मूल्य: ${doc.stampDetails.value}` : `Stamp Value: ${doc.stampDetails.value}`);
      }
      if (doc.stampDetails.serialNumber.trim()) {
        stampItems.push(isHindi ? `क्र./ई-स्टाम्प: ${doc.stampDetails.serialNumber}` : `Stamp No.: ${doc.stampDetails.serialNumber}`);
      }
      if (doc.stampDetails.purchaseDate.trim()) {
        stampItems.push(isHindi ? `दिनांक: ${doc.stampDetails.purchaseDate}` : `Date: ${doc.stampDetails.purchaseDate}`);
      }
      if (doc.stampDetails.purchasedBy.trim()) {
        stampItems.push(isHindi ? `क्रेता: ${doc.stampDetails.purchasedBy}` : `Purchased By: ${doc.stampDetails.purchasedBy}`);
      }
      if (stampItems.length > 0) {
        list.push({
          id: 'stamp-meta',
          render: () => (
            <div
              className="text-center italic mb-2 border-b border-slate-300 pb-1"
              style={{ fontSize: `${Math.max(9, fontSizePt - 2)}pt`, lineHeight: lineSpacing }}
            >
              [ {renderHighlightedText(stampItems.join(' | '))} ]
            </div>
          ),
        });
      }
    }

    list.push({
      id: 'title-block',
      render: () => (
        <div className="text-center mb-3">
          <div
            className="font-bold underline underline-offset-4"
            style={{ fontSize: `${fontSizePt + 2}pt`, lineHeight: lineSpacing }}
          >
            {renderHighlightedText(doc.title.trim() || (isHindi ? '[शीर्षक]' : '[DOCUMENT TITLE]'))}
          </div>
          {doc.subTitle.trim() && (
            <div className="font-bold mt-1" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
              {renderHighlightedText(doc.subTitle.trim())}
            </div>
          )}
          {doc.governingLaw.trim() && (
            <div className="mt-1" style={{ fontSize: `${Math.max(10, fontSizePt - 1)}pt`, lineHeight: lineSpacing }}>
              ({renderHighlightedText(doc.governingLaw.trim())})
            </div>
          )}
        </div>
      ),
    });

    if (doc.pageSetup.includeTableOfContents) {
      list.push({
        id: 'toc-block',
        render: () => (
          <div className="my-3 p-3 border border-slate-300 rounded">
            <div
              className="text-center font-bold underline underline-offset-4 mb-2"
              style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
            >
              {isHindi ? 'विषय-सूची (TABLE OF CONTENTS)' : 'TABLE OF CONTENTS'}
            </div>
            {tocEntries.length === 0 ? (
              <div style={{ fontSize: `${fontSizePt - 1}pt` }}>
                {isHindi ? 'अध्याय व मुख्य अनुभाग स्वतः सूचीबद्ध होंगे...' : 'Chapters and sections will populate automatically...'}
              </div>
            ) : (
              <div className="space-y-1" style={{ fontSize: `${Math.max(10, fontSizePt - 1)}pt` }}>
                {tocEntries.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-baseline justify-between gap-2"
                    style={{ paddingLeft: `${item.indent * 14}px` }}
                  >
                    <span className={item.indent === 0 ? 'font-bold' : ''}>{item.label}</span>
                    <span className="flex-1 border-b border-dotted border-slate-400 mx-1" />
                    <span className="shrink-0 font-mono-tabular">
                      {formatPettyDigit(item.pageNo, doc.pageSetup.pageNumberDigits)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ),
      });
    }

    if (doc.partiesIntro.trim()) {
      list.push({
        id: 'parties-intro',
        render: () => (
          <p className="text-justify mb-2" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
            {renderHighlightedText(doc.partiesIntro.trim())}
          </p>
        ),
      });
    } else if (doc.dateText.trim() || doc.placeText.trim()) {
      list.push({
        id: 'date-place-line',
        render: () => (
          <div className="font-bold mb-2" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
            {isHindi
              ? `दिनांक : ${doc.dateText.trim()} | स्थान : ${doc.placeText.trim()}`
              : `Date: ${doc.dateText.trim()} | Place: ${doc.placeText.trim()}`}
          </div>
        ),
      });
    }

    doc.parties.forEach((party, idx) => {
      const formatted = formatPettyPartyBlock(party, doc.language);
      list.push({
        id: `party-${party.id}`,
        render: () => (
          <div className="mb-2">
            <p className="text-justify" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
              {party.roleLabel.trim() && (
                <span className="font-bold">{renderHighlightedText(party.roleLabel.trim())} : </span>
              )}
              {renderHighlightedText(formatted)}
            </p>
            {idx < doc.parties.length - 1 && (
              <div
                className="text-center font-bold my-1"
                style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
              >
                {isHindi ? 'एवं' : 'AND'}
              </div>
            )}
          </div>
        ),
      });
    });

    if (doc.recitals.some((r) => r.trim())) {
      const headingText = doc.recitalsHeading.trim() || (isHindi ? 'प्रस्तावना' : 'RECITALS');
      list.push({
        id: 'recitals-heading',
        tocLabel: headingText,
        tocIndent: 1,
        render: () => (
          <div
            className="font-bold underline underline-offset-4 mt-3 mb-1.5"
            style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
          >
            {headingText}
          </div>
        ),
      });
      doc.recitals.forEach((r, idx) => {
        if (!r.trim()) return;
        const resolved = resolvePettyCrossRefs(r, numberedClauses, doc.language).trim();
        list.push({
          id: `recital-${idx}`,
          render: () => (
            <p className="text-justify mb-2" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
              {renderHighlightedText(resolved)}
            </p>
          ),
        });
      });
    }

    if (doc.clausesHeading.trim()) {
      list.push({
        id: 'clauses-heading',
        tocLabel: doc.clausesHeading.trim(),
        tocIndent: 1,
        render: () => (
          <div
            className="font-bold underline underline-offset-4 mt-3 mb-2"
            style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
          >
            {doc.clausesHeading.trim()}
          </div>
        ),
      });
    }

    numberedClauses.forEach((entry) => {
      const { clause, numberLabel, chapterNumberLabel } = entry;
      if (clause.chapterTitle && clause.chapterTitle.trim()) {
        const chLabel = `${chapterNumberLabel ? `${chapterNumberLabel} — ` : ''}${clause.chapterTitle.trim()}`;
        list.push({
          id: `chapter-${clause.id}`,
          tocLabel: chLabel,
          tocIndent: 0,
          render: () => (
            <div
              className="text-center font-bold underline underline-offset-4 mt-4 mb-2"
              style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
            >
              {chLabel}
            </div>
          ),
        });
      }

      const resolvedText = resolvePettyCrossRefs(clause.text, numberedClauses, doc.language).trim();
      const leftPad = clause.level === 1 ? '0px' : clause.level === 2 ? '22px' : '44px';

      list.push({
        id: `clause-${clause.id}`,
        render: () => (
          <p
            className="text-justify mb-2"
            style={{
              fontSize: `${fontSizePt}pt`,
              lineHeight: lineSpacing,
              paddingLeft: leftPad,
            }}
          >
            <span className="font-bold">{numberLabel} </span>
            {clause.heading && clause.heading.trim() && (
              <span className="font-bold">{renderHighlightedText(clause.heading.trim())}: </span>
            )}
            {renderHighlightedText(resolvedText)}
          </p>
        ),
      });
    });

    doc.schedules.forEach((sch) => {
      list.push({
        id: `schedule-${sch.id}`,
        tocLabel: sch.title.trim() || 'SCHEDULE',
        tocIndent: 0,
        render: () => (
          <div className="my-3">
            <div
              className="text-center font-bold underline underline-offset-4 mb-1.5"
              style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
            >
              {renderHighlightedText(sch.title.trim() || 'SCHEDULE')}
            </div>
            {sch.subtitle && sch.subtitle.trim() && (
              <div className="text-center mb-1.5" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
                {renderHighlightedText(sch.subtitle.trim())}
              </div>
            )}
            <table
              className="petty-schedule-table"
              style={{ fontSize: `${Math.max(10, fontSizePt - 1)}pt`, lineHeight: lineSpacing }}
            >
              <thead>
                <tr>
                  {sch.columns.map((col, cIdx) => (
                    <th key={cIdx} className="text-left">
                      {renderHighlightedText(col)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sch.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {sch.columns.map((_, cIdx) => (
                      <td key={cIdx}>{renderHighlightedText(row[cIdx] ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      });
    });

    list.push({
      id: 'execution-block',
      tocLabel: doc.executionHeading.trim() || (isHindi ? 'साक्ष्य एवं हस्ताक्षर' : 'EXECUTION'),
      tocIndent: 1,
      render: () => (
        <div className="mt-5">
          <div
            className="font-bold underline underline-offset-4 mb-1.5"
            style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
          >
            {doc.executionHeading.trim() || (isHindi ? 'साक्ष्य एवं हस्ताक्षर' : 'IN WITNESS WHEREOF')}
          </div>
          <p className="text-justify mb-2" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
            {renderHighlightedText(doc.executionNote.trim())}
          </p>
          <div className="font-bold mb-4" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
            {isHindi
              ? `स्थान : ${doc.placeText.trim() || '________'}   |   दिनांक : ${doc.dateText.trim() || '________'}`
              : `Place: ${doc.placeText.trim() || '________'}   |   Date: ${doc.dateText.trim() || '________'}`}
          </div>

          <div className="grid grid-cols-2 gap-6 mt-6">
            {doc.parties.map((p, idx) => (
              <div
                key={p.id}
                className={idx % 2 === 1 ? 'text-right' : 'text-left'}
                style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
              >
                <div className="mt-6">________________________</div>
                <div className="font-bold">
                  {renderHighlightedText(p.name.trim() || p.roleLabel)}
                </div>
                <div style={{ fontSize: `${Math.max(10, fontSizePt - 1)}pt` }}>
                  ({p.roleLabel.trim() || (isHindi ? 'पक्षकार' : 'Party')})
                </div>
              </div>
            ))}
          </div>
        </div>
      ),
    });

    if (doc.includeWitnesses && doc.witnesses.length > 0) {
      list.push({
        id: 'witness-block',
        render: () => (
          <div className="mt-5" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
            <div className="font-bold underline underline-offset-4 mb-2">
              {isHindi ? 'साक्षीगण (WITNESSES) :' : 'WITNESSES:'}
            </div>
            <div className="grid grid-cols-2 gap-6">
              {doc.witnesses.map((w, idx) => (
                <div key={w.id}>
                  <div className="font-bold">
                    {isHindi
                      ? `साक्षी ${formatPettyDigit(idx + 1, doc.pageSetup.clauseDigits)} : `
                      : `Witness ${idx + 1}: `}
                    {renderHighlightedText(w.name.trim() || '________________')}
                  </div>
                  {w.parentage.trim() && (
                    <div style={{ fontSize: `${Math.max(10, fontSizePt - 1)}pt` }}>
                      {renderHighlightedText(w.parentage.trim())}
                    </div>
                  )}
                  {w.address.trim() && (
                    <div style={{ fontSize: `${Math.max(10, fontSizePt - 1)}pt` }}>
                      {renderHighlightedText(w.address.trim())}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ),
      });
    }

    if (doc.includeAdvocateFooter && doc.advocateName.trim()) {
      list.push({
        id: 'advocate-footer',
        render: () => (
          <div
            className="text-right italic mt-5"
            style={{ fontSize: `${Math.max(10, fontSizePt - 1)}pt`, lineHeight: lineSpacing }}
          >
            {isHindi
              ? `प्रारूपकार : ${doc.advocateName.trim()} (अधिवक्ता${doc.advocateEnrollment.trim() ? `, पंजीयन क्र. ${doc.advocateEnrollment.trim()}` : ''})`
              : `Drafted By: ${doc.advocateName.trim()}, Advocate${doc.advocateEnrollment.trim() ? ` (Enrl. No. ${doc.advocateEnrollment.trim()})` : ''}`}
          </div>
        ),
      });
    }

    return list;
  }, [doc, isHindi, fontSizePt, lineSpacing, numberedClauses, tocEntries]);

  useLayoutEffect(() => {
    const container = measureRootRef.current;
    if (!container) return;

    const nodes = Array.from(container.children) as HTMLElement[];
    const pages: number[][] = [];
    let currentPage: number[] = [];
    let currentHeight = 0;

    nodes.forEach((node, idx) => {
      const style = window.getComputedStyle(node);
      const marginTop = parseFloat(style.marginTop || '0') || 0;
      const marginBottom = parseFloat(style.marginBottom || '0') || 0;
      const blockHeight = node.getBoundingClientRect().height + marginTop + marginBottom;

      if (currentPage.length > 0 && currentHeight + blockHeight > usableHeightPx) {
        pages.push(currentPage);
        currentPage = [idx];
        currentHeight = blockHeight;
      } else {
        currentPage.push(idx);
        currentHeight += blockHeight;
      }
    });

    if (currentPage.length > 0) pages.push(currentPage);
    if (pages.length === 0) pages.push([]);
    setPaginatedIndices(pages);

    if (doc.pageSetup.includeTableOfContents) {
      const nextToc: Array<{ label: string; indent: number; pageNo: number }> = [];
      pages.forEach((blkIdxs, pIdx) => {
        blkIdxs.forEach((bIdx) => {
          const blk = blocks[bIdx];
          if (blk?.tocLabel) {
            nextToc.push({
              label: blk.tocLabel,
              indent: blk.tocIndent ?? 0,
              pageNo: pIdx + 1,
            });
          }
        });
      });
      // Only update if serialized contents differ to prevent infinite layout loop
      setTocEntries((prev) =>
        JSON.stringify(prev) === JSON.stringify(nextToc) ? prev : nextToc
      );
    } else if (tocEntries.length > 0) {
      setTocEntries([]);
    }
  }, [blocks, usableHeightPx, contentWidthIn, doc.pageSetup.includeTableOfContents, tocEntries.length]);

  const scaledWidthPx = Math.round(pageWidthIn * DPI * zoom);
  const scaledHeightPx = Math.round(pageHeightIn * DPI * zoom);
  const pageClass = isLegal ? 'petty-page-legal' : 'petty-page-a4';

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-100 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] rounded-t-xl">
        <div className={`text-xs font-medium text-slate-700 dark:text-slate-200 ${isHindi ? 'petty-hindi-font' : ''}`}>
          {isHindi
            ? `पूर्वावलोकन (${isLegal ? 'Legal 8.5" × 14"' : 'A4'}) · कुल पृष्ठ: ${formatPettyDigit(paginatedIndices.length, doc.pageSetup.pageNumberDigits)}`
            : `Preview (${isLegal ? 'Legal 8.5" × 14"' : 'A4'}) · Pages: ${paginatedIndices.length}`}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
            title="Zoom Out"
            className="p-1.5 rounded-xl bg-white dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#16181E] transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono-tabular px-1.5 min-w-[44px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.0, Number((z + 0.1).toFixed(2))))}
            title="Zoom In"
            className="p-1.5 rounded-xl bg-white dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#16181E] transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {onRequestPrintPdf && (
            <button
              type="button"
              onClick={onRequestPrintPdf}
              className="ml-2 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#0A1628] hover:bg-[#132644] dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] text-white flex items-center gap-1.5 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isHindi ? 'PDF / प्रिंट' : 'PDF / Print'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Offscreen Measurement Container */}
      <div
        aria-hidden="true"
        className={`fixed left-[-99999px] top-0 pointer-events-none ${sheetClass}`}
        style={{
          width: `${contentWidthIn}in`,
          fontSize: `${fontSizePt}pt`,
          lineHeight: lineSpacing,
          fontFamily: isHindi ? undefined : englishFontFamily,
        }}
        ref={measureRootRef}
      >
        {blocks.map((block) => (
          <div key={block.id} className="flow-root">
            {block.render()}
          </div>
        ))}
      </div>

      {/* Paginated WYSIWYG Preview */}
      <div className="flex-1 overflow-auto bg-slate-200/80 dark:bg-[#050505] border-x border-b border-slate-200 dark:border-[#20232B] rounded-b-xl p-4">
        <div id="printable-petty-document" className="flex flex-col items-center gap-6">
          {paginatedIndices.map((blockIdxs, pageIndex) => (
            <div
              key={pageIndex}
              className="relative shrink-0 petty-page-scale-box"
              style={{ width: `${scaledWidthPx}px`, height: `${scaledHeightPx}px` }}
            >
              <div
                className={`${pageClass} ${sheetClass} shadow-lg border border-slate-300 origin-top-left`}
                style={{
                  transform: `scale(${zoom})`,
                  paddingTop: `${margins.top + headerExtra}in`,
                  paddingRight: `${margins.right}in`,
                  paddingBottom: `${margins.bottom + FOOTER_RESERVE_IN}in`,
                  paddingLeft: `${margins.left}in`,
                  fontSize: `${fontSizePt}pt`,
                  lineHeight: lineSpacing,
                  fontFamily: isHindi ? undefined : englishFontFamily,
                }}
              >
                {/* Optional Header */}
                {doc.pageSetup.headerText.trim() && (
                  <div
                    className="absolute italic text-slate-600 truncate"
                    style={{
                      top: `${Math.max(0.25, margins.top * 0.45)}in`,
                      left: `${margins.left}in`,
                      right: `${margins.right}in`,
                      textAlign: 'right',
                      fontSize: `${Math.max(9, fontSizePt - 2)}pt`,
                    }}
                  >
                    {doc.pageSetup.headerText.trim()}
                  </div>
                )}

                <div>
                  {blockIdxs.map((bIdx) => {
                    const block = blocks[bIdx];
                    if (!block) return null;
                    return <React.Fragment key={block.id}>{block.render()}</React.Fragment>;
                  })}
                </div>

                {/* Optional Footer & Bottom-centre Page Number */}
                <div
                  className="absolute left-0 right-0 text-center"
                  style={{
                    bottom: `${Math.max(0.24, margins.bottom * 0.45)}in`,
                    fontSize: `${Math.max(9, fontSizePt - 2)}pt`,
                  }}
                >
                  {doc.pageSetup.footerText.trim() && (
                    <div className="mb-0.5 text-slate-600">{doc.pageSetup.footerText.trim()}</div>
                  )}
                  <div>
                    {formatPettyDigit(pageIndex + 1, doc.pageSetup.pageNumberDigits)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
