import React from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import type { PettyDocument, PettyFinalCheckIssue, PettyLanguage } from '../types';
import { ChamberButton, StatusNotice, SurfaceCard } from '../../components/ui/ChamberPrimitives';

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
    <SurfaceCard
      padding="md"
      className={`space-y-3 chamber-modal-enter ${isHindi ? 'petty-hindi-font' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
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
            <ChamberButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={onFixDoubledSpaces}
              icon={<Sparkles className="w-3.5 h-3.5" />}
            >
              {isHindi ? 'दोहरे स्पेस ठीक करें' : 'Fix Doubled Spaces'}
            </ChamberButton>
          )}
          {isHindi && hasHindiPunct && (
            <ChamberButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={onFixHindiPunctuation}
              icon={<Sparkles className="w-3.5 h-3.5" />}
            >
              पूर्ण विराम (।) सुधारें
            </ChamberButton>
          )}
        </div>
      </div>

      {issues.length === 0 ? (
        <StatusNotice tone="success" icon={<CheckCircle2 className="w-4 h-4 shrink-0" />}>
          {isHindi
            ? 'सभी प्लेसहोल्डर, परिभाषित पद, संदर्भ, पक्षकार, दिनांक, निष्पादन एवं साक्षी विवरण पूर्ण हैं।'
            : 'All placeholders, defined terms, cross-references, dates, parties, and execution blocks verified.'}
        </StatusNotice>
      ) : (
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {issues.map((issue) => (
            <div
              key={issue.id}
              className={`px-3 py-2.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                issue.severity === 'error'
                  ? 'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/35 text-red-900 dark:text-red-200'
                  : 'bg-amber-50 dark:bg-[#F59E0B]/10 border-amber-200 dark:border-[#F59E0B]/35 text-amber-900 dark:text-amber-200'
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
        <div className="pt-3 border-t border-slate-200/80 dark:border-[#20232B] flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {errors.length > 0
              ? isHindi
                ? 'चेतावनी: कुछ आवश्यक विवरण अधूरे हैं, फिर भी निर्यात किया जा सकता है।'
                : 'Warning: required items or placeholders remain, though you may still export.'
              : isHindi
                ? 'निर्यात के लिए तैयार।'
                : 'Ready to export.'}
          </span>
          <ChamberButton type="button" size="sm" variant="primary" onClick={onProceedExport}>
            {exportActionLabel || (isHindi ? 'निर्यात करें' : 'Proceed to Export')}
          </ChamberButton>
        </div>
      )}
    </SurfaceCard>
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
