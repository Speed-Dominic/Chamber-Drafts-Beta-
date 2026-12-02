import React from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import type { PettyDocument, PettyFinalCheckIssue, PettyLanguage } from '../types';

interface PettyFinalCheckPanelProps {
  language: PettyLanguage;
  issues: PettyFinalCheckIssue[];
  onFixDoubledSpaces: () => void;
  onFixHindiPunctuation: () => void;
  onProceedExport?: () => void;
  exportActionLabel?: string;
}

export const PettyFinalCheckPanel: React.FC<PettyFinalCheckPanelProps> = ({
  language,
  issues,
  onFixDoubledSpaces,
  onFixHindiPunctuation,
  onProceedExport,
  exportActionLabel,
}) => {
  const isHindi = language === 'hindi';
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  const hasDoubledSpaces = issues.some((i) => i.id.startsWith('pt-chk-dbl-'));
  const hasHindiPunct = issues.some(
    (i) => i.id.startsWith('pt-chk-dot-') || i.id.startsWith('pt-chk-punct-')
  );

  return (
    <div
      className={`bg-white dark:bg-[#0B0E14] border border-slate-200 dark:border-[#1E2533] rounded-xl p-4 space-y-3 ${
        isHindi ? 'petty-hindi-font' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#0A1628] dark:text-slate-100">
            {isHindi ? 'अंतिम जाँच (Pre-Export Final Check)' : 'Pre-Export Final Check'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {issues.length === 0
              ? isHindi
                ? 'कोई त्रुटि या चेतावनी नहीं — अभिलेख निर्यात हेतु तैयार है।'
                : 'No errors or warnings found — document is ready for export.'
              : isHindi
                ? `${errors.length} त्रुटि(याँ) · ${warnings.length} चेतावनी(याँ)`
                : `${errors.length} Error(s) · ${warnings.length} Warning(s)`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {hasDoubledSpaces && (
            <button
              type="button"
              onClick={onFixDoubledSpaces}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 hover:bg-amber-100 flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isHindi ? 'दोहरे स्पेस ठीक करें' : 'Fix Doubled Spaces'}
            </button>
          )}
          {isHindi && hasHindiPunct && (
            <button
              type="button"
              onClick={onFixHindiPunctuation}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 hover:bg-amber-100 flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" />
              पूर्ण विराम (।) सुधारें
            </button>
          )}
        </div>
      </div>

      {issues.length === 0 ? (
        <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-emerald-800 dark:text-emerald-200 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            {isHindi
              ? 'सभी प्लेसहोल्डर, परिभाषित पद, संदर्भ, पक्षकार, दिनांक, निष्पादन एवं साक्षी विवरण पूर्ण हैं।'
              : 'All placeholders, defined terms, cross-references, dates, parties, and execution blocks verified.'}
          </span>
        </div>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {issues.map((issue) => (
            <div
              key={issue.id}
              className={`px-3 py-2 rounded-lg border text-xs flex items-start gap-2.5 ${
                issue.severity === 'error'
                  ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800/50 text-red-900 dark:text-red-200'
                  : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50 text-amber-900 dark:text-amber-200'
              }`}
            >
              {issue.severity === 'error' ? (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{issue.section}</div>
                <div>{issue.message}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {onProceedExport && (
        <div className="pt-2 border-t border-slate-100 dark:border-[#1A202C] flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {errors.length > 0
              ? isHindi
                ? 'चेतावनी: कुछ आवश्यक विवरण अधूरे हैं, फिर भी निर्यात किया जा सकता है।'
                : 'Warning: required items or placeholders remain, though you may still export.'
              : isHindi
                ? 'निर्यात के लिए तैयार।'
                : 'Ready to export.'}
          </span>
          <button
            type="button"
            onClick={onProceedExport}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#C59B43] text-white dark:text-black hover:opacity-90"
          >
            {exportActionLabel || (isHindi ? 'निर्यात करें' : 'Proceed to Export')}
          </button>
        </div>
      )}
    </div>
  );
};

export function cleanPettyDoubledSpaces(doc: PettyDocument): PettyDocument {
  const sq = (s: string) => s.replace(/ {2,}/g, ' ');
  return {
    ...doc,
    title: sq(doc.title),
    subTitle: sq(doc.subTitle),
    partiesIntro: sq(doc.partiesIntro),
    recitals: doc.recitals.map(sq),
    clauses: doc.clauses.map((c) => ({ ...c, heading: c.heading ? sq(c.heading) : c.heading, text: sq(c.text) })),
    executionNote: sq(doc.executionNote),
  };
}

export function cleanPettyHindiPunctuation(doc: PettyDocument): PettyDocument {
  const fix = (s: string) => s.replace(/([\u0900-\u097F])\s*\.(?!\s*\d)/g, '$1।');
  return {
    ...doc,
    partiesIntro: fix(doc.partiesIntro),
    recitals: doc.recitals.map(fix),
    clauses: doc.clauses.map((c) => ({ ...c, text: fix(c.text) })),
    executionNote: fix(doc.executionNote),
  };
}
