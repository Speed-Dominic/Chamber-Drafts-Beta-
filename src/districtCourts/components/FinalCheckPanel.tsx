import React from 'react';
import { AlertTriangle, CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import type { DistrictDraft, DistrictFinalCheckIssue } from '../types';
import { ChamberButton, StatusNotice, SurfaceCard } from '../../components/ui/ChamberPrimitives';

interface FinalCheckPanelProps {
  issues: DistrictFinalCheckIssue[];
  onFixDoubledSpaces: () => void;
  onFixLatinPunctuation: () => void;
  onProceedExport?: () => void;
  exportActionLabel?: string;
}

export const FinalCheckPanel: React.FC<FinalCheckPanelProps> = ({
  issues,
  onFixDoubledSpaces,
  onFixLatinPunctuation,
  onProceedExport,
  exportActionLabel,
}) => {
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  const hasDoubledSpaceIssue = issues.some((i) => i.id.startsWith('chk-dblspace-'));
  const hasLatinPunctIssue = issues.some(
    (i) => i.id.startsWith('chk-latin-dot-') || i.id.startsWith('chk-latin-punct-')
  );

  return (
    <SurfaceCard padding="md" className="space-y-3 district-hindi-font chamber-modal-enter">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
            अंतिम जाँच (Pre-Export Final Check)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {errors.length === 0 && warnings.length === 0
              ? 'कोई त्रुटि या चेतावनी नहीं मिली — अभिलेख निर्यात हेतु तैयार है।'
              : `${errors.length} त्रुटि(याँ) · ${warnings.length} चेतावनी(याँ)`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasDoubledSpaceIssue && (
            <ChamberButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={onFixDoubledSpaces}
              icon={<Sparkles className="w-3.5 h-3.5" />}
            >
              दोहरे स्पेस ठीक करें
            </ChamberButton>
          )}
          {hasLatinPunctIssue && (
            <ChamberButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={onFixLatinPunctuation}
              icon={<Sparkles className="w-3.5 h-3.5" />}
            >
              पूर्ण विराम (।) सुधारें
            </ChamberButton>
          )}
        </div>
      </div>

      {issues.length === 0 ? (
        <StatusNotice tone="success" icon={<CheckCircle2 className="w-4 h-4 shrink-0" />}>
          सभी अनिवार्य विवरण, प्लेसहोल्डर, कंडिका क्रमांक व हस्ताक्षर पूर्ण हैं।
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
                {issue.suggestion && (
                  <div className="opacity-80 mt-0.5 text-[11px]">{issue.suggestion}</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {onProceedExport && (
        <div className="pt-3 border-t border-slate-200/80 dark:border-[#20232B] flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {errors.length > 0
              ? 'चेतावनी: कुछ अनिवार्य फ़ील्ड अधूरे हैं, फिर भी आप चाहें तो निर्यात कर सकते हैं।'
              : 'निर्यात के लिए तैयार।'}
          </span>
          <ChamberButton type="button" size="sm" variant="primary" onClick={onProceedExport}>
            {exportActionLabel || 'फिर भी निर्यात करें'}
          </ChamberButton>
        </div>
      )}
    </SurfaceCard>
  );
};

export function cleanDraftDoubledSpaces(draft: DistrictDraft): DistrictDraft {
  const squash = (s: string) => s.replace(/ {2,}/g, ' ');
  return {
    ...draft,
    courtName: squash(draft.courtName),
    draftTitle: squash(draft.draftTitle),
    statutoryProvisions: squash(draft.statutoryProvisions),
    facts: draft.facts.map((f) => ({ ...f, text: squash(f.text) })),
    grounds: draft.grounds.map((g) => ({ ...g, text: squash(g.text) })),
    prayerIntro: squash(draft.prayerIntro),
    prayerClauses: draft.prayerClauses.map((p) => ({ ...p, text: squash(p.text) })),
    verificationText: squash(draft.verificationText),
  };
}

export function cleanDraftLatinPunctuation(draft: DistrictDraft): DistrictDraft {
  const fix = (s: string) =>
    s
      .replace(/([\u0900-\u097F])\s*\.(?!\s*\d)/g, '$1।')
      .replace(/([\u0900-\u097F]),/g, '$1,');
  return {
    ...draft,
    facts: draft.facts.map((f) => ({ ...f, text: fix(f.text) })),
    grounds: draft.grounds.map((g) => ({ ...g, text: fix(g.text) })),
    prayerIntro: fix(draft.prayerIntro),
    prayerClauses: draft.prayerClauses.map((p) => ({ ...p, text: fix(p.text) })),
    verificationText: fix(draft.verificationText),
  };
}
