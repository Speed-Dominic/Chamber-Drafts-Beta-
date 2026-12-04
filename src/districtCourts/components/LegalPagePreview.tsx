import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Printer, ZoomIn, ZoomOut } from 'lucide-react';
import type { DistrictDraft } from '../types';
import {
  buildCauseTitleLines,
  formatDistrictNumeral,
  formatDistrictSubClause,
  resolveDistrictCrossRefs,
} from '../utils';

interface LegalPagePreviewProps {
  draft: DistrictDraft;
  onRequestPrintPdf?: () => void;
}

interface PreviewBlock {
  id: string;
  render: () => React.ReactNode;
}

const DPI = 96;
const PAGE_WIDTH_IN = 8.5;
const PAGE_HEIGHT_IN = 14;
const FOOTER_RESERVE_IN = 0.42;

export function triggerDistrictPrintPdf(): void {
  const styleId = 'district-print-page-override';
  let overrideEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!overrideEl) {
    overrideEl = document.createElement('style');
    overrideEl.id = styleId;
    document.head.appendChild(overrideEl);
  }
  overrideEl.textContent = `
    @media print {
      @page {
        size: 8.5in 14in portrait;
        margin: 0 !important;
      }
    }
  `;
  document.body.classList.add('district-printing');

  const cleanup = () => {
    document.body.classList.remove('district-printing');
    const el = document.getElementById(styleId);
    if (el) el.remove();
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    window.print();
    // Safety cleanup in case browser suppresses afterprint event
    setTimeout(cleanup, 2500);
  }, 60);
}

export const LegalPagePreview: React.FC<LegalPagePreviewProps> = ({
  draft,
  onRequestPrintPdf,
}) => {
  const [zoom, setZoom] = useState<number>(0.72);
  const [paginatedIndices, setPaginatedIndices] = useState<number[][]>([[0]]);

  const measureRootRef = useRef<HTMLDivElement | null>(null);

  const fontSizePt = Math.max(12, Math.min(16, draft.pageSetup.fontSizePt || 14));
  const lineSpacing = draft.pageSetup.lineSpacing || 1.5;
  const margins = draft.pageSetup.margins;
  const paraDigitMode = draft.pageSetup.paragraphDigits || 'hindi';
  const pageDigitMode = draft.pageSetup.pageNumberDigits || 'hindi';

  const cause = useMemo(() => buildCauseTitleLines(draft), [draft]);

  const contentWidthIn = Math.max(3, PAGE_WIDTH_IN - margins.left - margins.right);
  const usableHeightPx = Math.max(
    180,
    (PAGE_HEIGHT_IN - margins.top - margins.bottom - FOOTER_RESERVE_IN) * DPI
  );

  const blocks = useMemo<PreviewBlock[]>(() => {
    const list: PreviewBlock[] = [];

    if (draft.showCauseTitle) {
      list.push({
        id: 'cause-header',
        render: () => (
          <div className="text-center mb-3">
            <div
              className="font-bold"
              style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
            >
              {cause.courtHeaderLine}
            </div>
            <div
              className="font-bold mt-1"
              style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
            >
              {cause.caseNumberLine}
            </div>
          </div>
        ),
      });

      list.push({
        id: 'cause-first-parties',
        render: () => (
          <div className="mb-2" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
            <div className="flex items-end justify-between gap-2">
              <div className="flex-1 min-w-0">
                {cause.firstPartyLines.map((line, i) => (
                  <div key={i} className="mb-1">
                    {line}
                  </div>
                ))}
              </div>
              <div className="shrink-0 flex items-end whitespace-nowrap font-bold pl-2">
                <span>...........{cause.firstPartyRoleLabel}</span>
              </div>
            </div>
          </div>
        ),
      });

      list.push({
        id: 'cause-versus',
        render: () => (
          <div
            className="text-center font-bold my-2"
            style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
          >
            विरुद्ध
          </div>
        ),
      });

      list.push({
        id: 'cause-second-parties',
        render: () => (
          <div className="mb-3" style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}>
            <div className="flex items-end justify-between gap-2">
              <div className="flex-1 min-w-0">
                {cause.secondPartyLines.map((line, i) => (
                  <div key={i} className="mb-1">
                    {line}
                  </div>
                ))}
              </div>
              <div className="shrink-0 flex items-end whitespace-nowrap font-bold pl-2">
                <span>...........{cause.secondPartyRoleLabel}</span>
              </div>
            </div>
          </div>
        ),
      });
    }

    list.push({
      id: 'draft-title',
      render: () => (
        <div className="text-center mt-2 mb-3">
          <div
            className="font-bold underline underline-offset-4"
            style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
          >
            {draft.draftTitle.trim() || 'आवेदन पत्र'}
          </div>
          {draft.statutoryProvisions.trim() && (
            <div
              className="mt-1"
              style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
            >
              ({draft.statutoryProvisions.trim()})
            </div>
          )}
        </div>
      ),
    });

    if (draft.factsHeading.trim()) {
      list.push({
        id: 'facts-heading',
        render: () => (
          <div
            className="font-bold mt-2 mb-1.5"
            style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
          >
            {draft.factsHeading.trim()} :-
          </div>
        ),
      });
    }

    draft.facts.forEach((fact, idx) => {
      const resolved = resolveDistrictCrossRefs(fact.text, draft.facts, paraDigitMode).trim();
      list.push({
        id: `fact-${fact.id}`,
        render: () => (
          <p
            className="text-justify mb-2"
            style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
          >
            {formatDistrictNumeral(idx + 1, paraDigitMode)}. {resolved}
          </p>
        ),
      });
    });

    if (draft.showGroundsSection && draft.grounds.length > 0) {
      list.push({
        id: 'grounds-heading',
        render: () => (
          <div
            className="text-center font-bold underline underline-offset-4 mt-3 mb-2"
            style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
          >
            {draft.groundsHeading.trim() || 'आधार'}
          </div>
        ),
      });

      draft.grounds.forEach((ground, idx) => {
        const resolved = resolveDistrictCrossRefs(ground.text, draft.facts, paraDigitMode).trim();
        list.push({
          id: `ground-${ground.id}`,
          render: () => (
            <p
              className="text-justify mb-2"
              style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
            >
              {formatDistrictNumeral(idx + 1, paraDigitMode)}. {resolved}
            </p>
          ),
        });
      });
    }

    if (draft.prayerHeading.trim() || draft.prayerIntro.trim() || draft.prayerClauses.length > 0) {
      list.push({
        id: 'prayer-heading',
        render: () => (
          <div
            className="text-center font-bold underline underline-offset-4 mt-3 mb-2"
            style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
          >
            {draft.prayerHeading.trim() || 'प्रार्थना'}
          </div>
        ),
      });

      if (draft.prayerIntro.trim()) {
        list.push({
          id: 'prayer-intro',
          render: () => (
            <p
              className="text-justify mb-2"
              style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
            >
              {resolveDistrictCrossRefs(draft.prayerIntro, draft.facts, paraDigitMode).trim()}
            </p>
          ),
        });
      }

      draft.prayerClauses.forEach((clause, idx) => {
        const resolved = resolveDistrictCrossRefs(clause.text, draft.facts, paraDigitMode).trim();
        list.push({
          id: `prayer-${clause.id}`,
          render: () => (
            <p
              className="text-justify mb-2 pl-6"
              style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
            >
              {formatDistrictSubClause(idx)} {resolved}
            </p>
          ),
        });
      });
    }

    list.push({
      id: 'signoff-block',
      render: () => (
        <div
          className="mt-6 mb-4 flex items-end justify-between gap-6"
          style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
        >
          <div>
            <div>स्थान : {draft.filingPlace.trim() || '________'}</div>
            <div>दिनांक : {draft.filingDate.trim() || '________'}</div>
          </div>
          <div className="text-right">
            <div className="font-bold">{draft.partySignatureLabel.trim() || 'आवेदक / वादी'}</div>
            <div className="font-bold mt-4">
              द्वारा अधिवक्ता : {draft.advocateName.trim() || '________________'}
            </div>
            {draft.enrollmentNo.trim() && (
              <div style={{ fontSize: `${Math.max(11, fontSizePt - 1)}pt` }}>
                पंजीयन क्रमांक : {draft.enrollmentNo.trim()}
              </div>
            )}
          </div>
        </div>
      ),
    });

    if (draft.showVerificationSection && draft.verificationText.trim()) {
      list.push({
        id: 'verification-block',
        render: () => (
          <div className="mt-5">
            <div
              className="text-center font-bold underline underline-offset-4 mb-2"
              style={{ fontSize: `${fontSizePt + 1}pt`, lineHeight: lineSpacing }}
            >
              {draft.verificationHeading.trim() || 'सत्यापन'}
            </div>
            <p
              className="text-justify mb-4"
              style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
            >
              {resolveDistrictCrossRefs(draft.verificationText, draft.facts, paraDigitMode).trim()}
            </p>
            <div
              className="text-right font-bold mt-4"
              style={{ fontSize: `${fontSizePt}pt`, lineHeight: lineSpacing }}
            >
              सत्यापनकर्ता ({draft.partySignatureLabel.trim() || 'हस्ताक्षर'})
            </div>
          </div>
        ),
      });
    }

    return list;
  }, [draft, cause, fontSizePt, lineSpacing, paraDigitMode]);

  // Measure each block accurately in hidden offscreen WYSIWYG container and split across Legal pages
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

    if (currentPage.length > 0) {
      pages.push(currentPage);
    }
    if (pages.length === 0) {
      pages.push([]);
    }
    setPaginatedIndices(pages);
  }, [blocks, usableHeightPx, contentWidthIn]);

  const scaledHeightPx = Math.round(PAGE_HEIGHT_IN * DPI * zoom);
  const scaledWidthPx = Math.round(PAGE_WIDTH_IN * DPI * zoom);

  return (
    <div className="flex flex-col h-full">
      {/* Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-100 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] rounded-t-xl">
        <div className="text-xs font-medium text-slate-700 dark:text-slate-200 district-hindi-font">
          लीगल पूर्वावलोकन (8.5&quot; × 14&quot; Portrait) · कुल पृष्ठ:{' '}
          <span className="font-bold">
            {formatDistrictNumeral(paginatedIndices.length, pageDigitMode)}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.1).toFixed(2))))}
            title="ज़ूम कम करें"
            className="p-1.5 rounded-xl bg-white dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#16181E] transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono-tabular px-1.5 text-slate-700 dark:text-slate-200 min-w-[44px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.0, Number((z + 0.1).toFixed(2))))}
            title="ज़ूम बढ़ाएँ"
            className="p-1.5 rounded-xl bg-white dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#16181E] transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {onRequestPrintPdf && (
            <button
              type="button"
              onClick={onRequestPrintPdf}
              className="ml-2 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#0A1628] hover:bg-[#132644] dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] text-white flex items-center gap-1.5 transition-colors district-hindi-font"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>PDF / प्रिंट</span>
            </button>
          )}
        </div>
      </div>

      {/* Offscreen Measurement Container (exact content width & typography) */}
      <div
        aria-hidden="true"
        className="fixed left-[-99999px] top-0 pointer-events-none district-legal-sheet"
        style={{
          width: `${contentWidthIn}in`,
          fontSize: `${fontSizePt}pt`,
          lineHeight: lineSpacing,
        }}
        ref={measureRootRef}
      >
        {blocks.map((block) => (
          <div key={block.id} className="flow-root">
            {block.render()}
          </div>
        ))}
      </div>

      {/* Scrollable Legal Pages Viewport */}
      <div className="flex-1 overflow-auto bg-slate-200/80 dark:bg-[#050505] border-x border-b border-slate-200 dark:border-[#20232B] rounded-b-xl p-4">
        <div id="printable-district-document" className="flex flex-col items-center gap-6">
          {paginatedIndices.map((blockIdxs, pageIndex) => (
            <div
              key={pageIndex}
              className="relative shrink-0 district-legal-page-scale-box"
              style={{
                width: `${scaledWidthPx}px`,
                height: `${scaledHeightPx}px`,
              }}
            >
              <div
                className="district-legal-page district-legal-sheet shadow-lg border border-slate-300 origin-top-left"
                style={{
                  transform: `scale(${zoom})`,
                  paddingTop: `${margins.top}in`,
                  paddingRight: `${margins.right}in`,
                  paddingBottom: `${margins.bottom + FOOTER_RESERVE_IN}in`,
                  paddingLeft: `${margins.left}in`,
                  fontSize: `${fontSizePt}pt`,
                  lineHeight: lineSpacing,
                }}
              >
                <div>
                  {blockIdxs.map((bIdx) => {
                    const block = blocks[bIdx];
                    if (!block) return null;
                    return <React.Fragment key={block.id}>{block.render()}</React.Fragment>;
                  })}
                </div>

                {/* Bottom-centre page number */}
                <div
                  className="absolute left-0 right-0 text-center"
                  style={{
                    bottom: `${Math.max(0.28, margins.bottom * 0.55)}in`,
                    fontSize: `${Math.max(10, fontSizePt - 2)}pt`,
                  }}
                >
                  {formatDistrictNumeral(pageIndex + 1, pageDigitMode)}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
