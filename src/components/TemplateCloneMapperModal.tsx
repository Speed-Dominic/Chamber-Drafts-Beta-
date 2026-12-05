import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Download, Lock, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import {
  CloneEditOperation,
  CloneOperationAction,
  MasterTemplate,
  PreExportValidationReport,
  TemplateClonePlan,
  TemplateSlotRole,
} from '../types/legal';
import {
  CHAMBER_DURATION,
  CHAMBER_EASE,
  ChamberAccordion,
  ChamberBadge,
  ChamberButton,
  ChamberInput,
  ChamberProgressBar,
  ChamberSelect,
  ChamberTextarea,
  EmptyState,
  SegmentedTabs,
} from './ui/ChamberPrimitives';

interface TemplateCloneMapperModalProps {
  template: MasterTemplate;
  plan: TemplateClonePlan;
  validationReport?: PreExportValidationReport | null;
  isOnline: boolean;
  redactDefault: boolean;
  isFittingAI: boolean;
  isExporting: boolean;
  onUpdatePlan: (nextPlan: TemplateClonePlan) => void;
  onResetPlan: () => void;
  onRunAIFit: (redact: boolean) => Promise<void>;
  onExportClone: (bypassGate?: boolean) => Promise<void>;
  onClose: () => void;
}

const ROLE_LABELS: Record<TemplateSlotRole, string> = {
  court_heading: 'Court Heading',
  case_number: 'Case No.',
  police_crime_particulars: 'Police / Crime Particulars',
  statutory_provisions: 'Statutory Provisions',
  standard_cause_title_petitioner: 'Std Petitioner',
  standard_cause_title_respondent: 'Std Respondent',
  cause_title_repeat: 'Repeated Cause Title',
  elaborate_petitioner: 'Elaborate Petitioner',
  elaborate_respondent: 'Elaborate Respondent',
  particulars_of_cause: 'Particulars of Cause / Order',
  chronology_heading: 'Chronology Heading',
  chronology_row: 'Chronology Row',
  brief_heading: 'Brief of Case Heading',
  brief_of_case: 'Brief of the Case',
  facts_heading: 'Facts Heading',
  fact_paragraph: 'Facts Block',
  grounds_heading: 'Grounds Heading',
  ground_paragraph: 'Grounds Block',
  interim_relief: 'Interim Relief',
  prayer: 'Prayer',
  counsel_signoff: 'Counsel / Place / Date',
  affidavit_heading: 'Affidavit Heading',
  affidavit_deponent: 'Affidavit Deponent',
  affidavit_para: 'Affidavit Para',
  affidavit_verification: 'Affidavit Verification',
  annexure_row: 'Annexure / Index Row',
  placeholder_token: 'Token Slot',
  keep_verbatim: 'Template Fixed Text',
  optional_deletable: 'Optional / Deletable',
};

export const TemplateCloneMapperModal: React.FC<TemplateCloneMapperModalProps> = ({
  template,
  plan,
  validationReport,
  isOnline,
  redactDefault,
  isFittingAI,
  isExporting,
  onUpdatePlan,
  onResetPlan,
  onRunAIFit,
  onExportClone,
  onClose,
}) => {
  const [filterAction, setFilterAction] = useState<'all' | CloneOperationAction>('all');
  const [redactPII, setRedactPII] = useState<boolean>(redactDefault);
  const [showAIDiff, setShowAIDiff] = useState<boolean>(false);

  const counts = useMemo(() => {
    const ops = plan.operations;
    return {
      all: ops.length,
      replace: ops.filter((o) => o.action === 'replace').length,
      clone_repeat: ops.filter((o) => o.action === 'clone_repeat').length,
      insert_before: ops.filter((o) => o.action === 'insert_before').length,
      delete: ops.filter((o) => o.action === 'delete').length,
      keep: ops.filter((o) => o.action === 'keep').length,
    };
  }, [plan.operations]);

  const visibleOps = useMemo(() => {
    if (filterAction === 'all') return plan.operations;
    return plan.operations.filter((o) => o.action === filterAction);
  }, [plan.operations, filterAction]);

  const updateOperation = (
    opId: string,
    updater: (op: CloneEditOperation) => CloneEditOperation
  ) => {
    onUpdatePlan({
      ...plan,
      operations: plan.operations.map((o) => (o.id === opId ? updater(o) : o)),
    });
  };

  const extLabel = plan.archiveFormat === 'odt' ? '.ODT' : '.DOCX';

  const filterTabs = [
    { id: 'all' as const, label: 'All', count: counts.all },
    { id: 'replace' as const, label: 'Replaced', count: counts.replace },
    { id: 'clone_repeat' as const, label: 'Repeated', count: counts.clone_repeat },
    ...(counts.insert_before > 0
      ? [{ id: 'insert_before' as const, label: 'Inserted', count: counts.insert_before }]
      : []),
    { id: 'delete' as const, label: 'Deleted', count: counts.delete },
    { id: 'keep' as const, label: 'Kept', count: counts.keep },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
      className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Template Clone Content Mapper — ${template.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 6 }}
        transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
        className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#7DD3FC]/25 rounded-2xl shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-[#20232B] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-[#0A1628] dark:text-white">
                Template Clone Content Mapper — {template.name}
              </h3>
              <ChamberBadge tone="success">
                Exact {extLabel} Archive Clone
              </ChamberBadge>
              {plan.fittedWithAI && (
                <ChamberBadge tone="gold">
                  AI Diplomatic Fit Applied
                </ChamberBadge>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5">
              100% of your master template&rsquo;s styles, fonts, spacing, borders, and page geometry stay untouched. Edit, repeat, or delete only content blocks below before cloning.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 dark:text-[#A1A1AA] hover:bg-slate-100 dark:hover:bg-[#101010] rounded-xl transition-colors"
            title="Close"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls & Filter Strip */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-[#0B0B0B] border-b border-slate-200 dark:border-[#20232B] flex flex-wrap items-center justify-between gap-3">
          <SegmentedTabs
            items={filterTabs}
            value={filterAction}
            onChange={(next) => setFilterAction(next)}
          />

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={redactPII}
                onChange={(e) => setRedactPII(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 accent-[#0A1628] dark:accent-[#1677FF]"
              />
              <Lock className="w-3 h-3 text-[#9A7020] dark:text-[#60A5FA]" />
              <span>Redact PII before AI Pick</span>
            </label>

            <ChamberButton
              variant="gold"
              size="sm"
              disabled={!isOnline || isFittingAI}
              onClick={() => onRunAIFit(redactPII)}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isFittingAI ? 'AI Picking Needed Slots...' : 'AI Pick & Replace Needed Slots'}
            </ChamberButton>
          </div>
        </div>

        <ChamberProgressBar active={isFittingAI || isExporting} />

        {/* AI Content-Fitting Comparison & Validation Summary Strip */}
        {(plan.aiComparison || validationReport) && (
          <div className="px-6 py-2.5 bg-amber-50/60 dark:bg-[#0B0B0B] border-b border-amber-200/80 dark:border-[#20232B] text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-[#0A1628] dark:text-slate-200">
                {plan.aiComparison && (
                  <span>
                    <strong className="font-semibold">AI Fit Audit:</strong>{' '}
                    {plan.aiComparison.changedCount} slot diff(s)
                    {plan.aiComparison.preservedRedactionTokens.length > 0
                      ? ` · ${plan.aiComparison.preservedRedactionTokens.length} redaction token(s) preserved`
                      : ''}
                    {plan.aiComparison.materialWarnings.length > 0 && (
                      <span className="text-red-700 dark:text-red-400 font-medium">
                        {' '}
                        · {plan.aiComparison.materialWarnings.length} material warning(s)
                      </span>
                    )}
                  </span>
                )}
                {validationReport && (
                  <ChamberBadge
                    tone={validationReport.blockingErrors.length > 0 ? 'danger' : 'success'}
                  >
                    14-Point Gate:{' '}
                    {validationReport.blockingErrors.length > 0
                      ? `${validationReport.blockingErrors.length} Blocking Error(s)`
                      : `Passed (${validationReport.warnings.length} warning(s))`}
                  </ChamberBadge>
                )}
              </div>
              {plan.aiComparison && plan.aiComparison.diffs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAIDiff((prev) => !prev)}
                  className="text-[11px] font-medium text-[#9A7020] dark:text-[#60A5FA] hover:underline"
                >
                  {showAIDiff ? 'Hide AI Diffs' : `Inspect ${plan.aiComparison.diffs.length} AI Diff(s)`}
                </button>
              )}
            </div>

            {plan.aiComparison && plan.aiComparison.materialWarnings.length > 0 && (
              <div className="text-[11px] text-red-800 dark:text-red-200 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/35 rounded-xl px-3 py-2 space-y-0.5">
                {plan.aiComparison.materialWarnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}

            {validationReport && validationReport.blockingErrors.length > 0 && (
              <div className="text-[11px] text-amber-950 dark:text-red-200 bg-red-50 dark:bg-red-500/10 border border-red-300 dark:border-red-500/35 rounded-xl px-3 py-2 space-y-1">
                <div className="font-semibold text-red-900 dark:text-red-200">
                  Validation Check Warning — {validationReport.blockingErrors.length} Issue(s) Found (fix below or choose Download Anyhow):
                </div>
                {validationReport.blockingErrors.map((err) => (
                  <div key={err.id}>
                    • <span className="font-semibold">#{err.number} {err.label}:</span> {err.detail}
                  </div>
                ))}
              </div>
            )}

            {validationReport && validationReport.warnings.length > 0 && (
              <div className="text-[11px] text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-[#F59E0B]/10 border border-amber-200 dark:border-[#F59E0B]/35 rounded-xl px-3 py-2 space-y-0.5">
                {validationReport.warnings.slice(0, 4).map((warn) => (
                  <div key={warn.id}>
                    • <span className="font-semibold">#{warn.number} {warn.label}:</span> {warn.detail}
                  </div>
                ))}
              </div>
            )}

            <ChamberAccordion open={Boolean(showAIDiff && plan.aiComparison)}>
              {plan.aiComparison && (
                <div className="max-h-40 overflow-y-auto bg-white dark:bg-[#080808] border border-amber-200 dark:border-[#20232B] rounded-xl divide-y divide-slate-100 dark:divide-[#20232B]">
                  {plan.aiComparison.diffs.slice(0, 20).map((d, di) => (
                    <div key={di} className="p-2.5 text-[11px] grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <div className="font-semibold text-slate-600 dark:text-[#A1A1AA]">{d.label} (Before)</div>
                        <div className="text-slate-500 dark:text-slate-400 line-clamp-2">{d.beforeText}</div>
                      </div>
                      <div>
                        <div className="font-semibold text-emerald-800 dark:text-emerald-400">
                          After {d.warnings.length > 0 ? `· ${d.warnings.join('; ')}` : ''}
                        </div>
                        <div className="text-slate-800 dark:text-slate-200 line-clamp-2">{d.afterText}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ChamberAccordion>
          </div>
        )}

        {/* Mapping Grid */}
        <div className="flex-1 overflow-y-auto">
          {visibleOps.length === 0 ? (
            <EmptyState
              compact
              icon={RefreshCw}
              title="No matching clone slots"
              description="No operations match the currently selected filter."
            />
          ) : (
            <table className="w-full border-collapse text-xs">
              <thead className="bg-slate-100 dark:bg-[#0B0B0B] sticky top-0 z-10 border-b border-slate-200 dark:border-[#20232B] text-slate-600 dark:text-[#A1A1AA]">
                <tr>
                  <th className="py-2.5 px-3 text-left font-semibold w-40">Slot &amp; Role</th>
                  <th className="py-2.5 px-3 text-left font-semibold w-64">Template Original</th>
                  <th className="py-2.5 px-3 text-left font-semibold w-40">Clone Action</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Cloned Output Content</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#20232B]">
                {visibleOps.map((op, idx) => (
                  <tr
                    key={op.id}
                    className="align-top hover:bg-slate-50/70 dark:hover:bg-[#0B0B0B] transition-colors"
                  >
                    <td className="py-3 px-3">
                      <div className="font-mono text-[11px] text-slate-400 dark:text-[#71717A]">
                        #{idx + 1} · {op.kind === 'table_row' ? 'Table Row' : 'Paragraph'}
                      </div>
                      <div className="font-medium text-[#0A1628] dark:text-white mt-0.5">
                        {ROLE_LABELS[op.role] || op.role}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-slate-600 dark:text-[#A1A1AA]">
                      <div className="line-clamp-3 leading-relaxed">{op.originalText}</div>
                      {op.action === 'clone_repeat' &&
                        (op.surplusNodeIdsToDelete?.length || 0) > 0 && (
                          <div className="mt-1 text-[10px] font-mono text-slate-400 dark:text-[#71717A]">
                            Covers +{op.surplusNodeIdsToDelete!.length} template sample blocks
                          </div>
                        )}
                    </td>

                    <td className="py-3 px-3">
                      <ChamberSelect
                        selectSize="sm"
                        value={op.action}
                        onChange={(e) => {
                          const nextAction = e.target.value as CloneOperationAction;
                          updateOperation(op.id, (prev) => ({
                            ...prev,
                            action: nextAction,
                            newText:
                              nextAction === 'replace' && prev.newText === undefined
                                ? prev.originalText
                                : prev.newText,
                            repeatedItems:
                              nextAction === 'clone_repeat' &&
                              !prev.repeatedItems &&
                              !prev.repeatedRows
                                ? [prev.newText || prev.originalText]
                                : prev.repeatedItems,
                          }));
                        }}
                        className={`text-[11px] font-medium ${
                          op.action === 'replace'
                            ? 'bg-emerald-50 dark:bg-[#16A34A]/15 border-emerald-300 dark:border-[#16A34A]/40 text-emerald-800 dark:text-emerald-300'
                            : op.action === 'clone_repeat'
                              ? 'bg-blue-50 dark:bg-[#1677FF]/15 border-blue-300 dark:border-[#1677FF]/40 text-blue-800 dark:text-[#60A5FA]'
                              : op.action === 'insert_before'
                                ? 'bg-amber-50 dark:bg-[#F59E0B]/15 border-amber-300 dark:border-[#F59E0B]/40 text-amber-800 dark:text-amber-300'
                                : op.action === 'delete'
                                  ? 'bg-red-50 dark:bg-red-500/15 border-red-300 dark:border-red-500/40 text-red-800 dark:text-red-300'
                                  : ''
                        }`}
                      >
                        <option value="keep">Keep Verbatim</option>
                        <option value="replace">Replace Text</option>
                        <option value="clone_repeat">Repeat Prototype</option>
                        <option value="insert_before">Insert Before Block</option>
                        <option value="delete">Delete Block</option>
                      </ChamberSelect>
                    </td>

                    <td className="py-3 px-3">
                      {op.action === 'keep' && (
                        <span className="text-slate-400 dark:text-[#71717A] italic">
                          Kept verbatim from original template formatting.
                        </span>
                      )}

                      {op.action === 'delete' && (
                        <span className="text-red-700 dark:text-red-400 font-medium">
                          Will be removed cleanly from the cloned document.
                        </span>
                      )}

                      {op.action === 'replace' &&
                        (op.kind === 'table_row' && op.repeatedRows?.[0] ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {op.repeatedRows[0].map((cellVal, ci) => (
                              <ChamberInput
                                key={ci}
                                inputSize="sm"
                                type="text"
                                value={cellVal}
                                onChange={(e) => {
                                  const nextRow = [...(op.repeatedRows?.[0] || [])];
                                  nextRow[ci] = e.target.value;
                                  updateOperation(op.id, (prev) => ({
                                    ...prev,
                                    repeatedRows: [nextRow],
                                  }));
                                }}
                              />
                            ))}
                          </div>
                        ) : (
                          <ChamberTextarea
                            rows={Math.min(4, Math.max(2, (op.newText || '').split('\n').length))}
                            value={op.newText ?? ''}
                            onChange={(e) =>
                              updateOperation(op.id, (prev) => ({
                                ...prev,
                                newText: e.target.value,
                              }))
                            }
                            className="text-xs"
                          />
                        ))}

                      {op.action === 'insert_before' && (
                        <div className="space-y-2">
                          {op.insertHeadingText !== undefined && (
                            <ChamberInput
                              inputSize="sm"
                              type="text"
                              value={op.insertHeadingText}
                              onChange={(e) =>
                                updateOperation(op.id, (prev) => ({
                                  ...prev,
                                  insertHeadingText: e.target.value,
                                }))
                              }
                              placeholder="Optional section heading (e.g., BRIEF OF THE CASE:)"
                              className="font-semibold border-amber-300 dark:border-[#F59E0B]/45 bg-amber-50/40 dark:bg-[#F59E0B]/10"
                            />
                          )}
                          {(op.repeatedItems || [op.newText || '']).map((itemText, itemIdx) => (
                            <div key={itemIdx} className="flex items-start gap-1.5">
                              <span className="font-sans tabular-nums text-[11px] text-slate-400 dark:text-[#71717A] pt-1.5 w-6 shrink-0">
                                {itemIdx + 1}.
                              </span>
                              <ChamberTextarea
                                rows={2}
                                value={itemText}
                                onChange={(e) => {
                                  const next = [...(op.repeatedItems || [op.newText || ''])];
                                  next[itemIdx] = e.target.value;
                                  updateOperation(op.id, (prev) => ({
                                    ...prev,
                                    repeatedItems: next,
                                  }));
                                }}
                                className="flex-1 text-xs"
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {op.action === 'clone_repeat' && op.repeatedItems && (
                        <div className="space-y-1.5">
                          {op.repeatedItems.map((itemText, itemIdx) => (
                            <div key={itemIdx} className="flex items-start gap-1.5">
                              <span className="font-sans tabular-nums text-[11px] text-slate-400 dark:text-[#71717A] pt-1.5 w-6 shrink-0">
                                {itemIdx + 1}.
                              </span>
                              <ChamberTextarea
                                rows={2}
                                value={itemText}
                                onChange={(e) => {
                                  const next = [...(op.repeatedItems || [])];
                                  next[itemIdx] = e.target.value;
                                  updateOperation(op.id, (prev) => ({
                                    ...prev,
                                    repeatedItems: next,
                                  }));
                                }}
                                className="flex-1 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = (op.repeatedItems || []).filter(
                                    (_, i) => i !== itemIdx
                                  );
                                  updateOperation(op.id, (prev) => ({
                                    ...prev,
                                    repeatedItems: next,
                                  }));
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                                title="Remove Paragraph"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                          <ChamberButton
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              updateOperation(op.id, (prev) => ({
                                ...prev,
                                repeatedItems: [...(prev.repeatedItems || []), ''],
                              }))
                            }
                            className="border-dashed"
                          >
                            <Plus className="w-3 h-3" />
                            Add Cloned Paragraph
                          </ChamberButton>
                        </div>
                      )}

                      {op.action === 'clone_repeat' && op.repeatedRows && (
                        <div className="space-y-1.5">
                          {op.repeatedRows.map((rowCells, rIdx) => (
                            <div key={rIdx} className="flex items-center gap-1.5">
                              <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                {rowCells.map((cell, cIdx) => (
                                  <ChamberInput
                                    key={cIdx}
                                    inputSize="sm"
                                    type="text"
                                    value={cell}
                                    onChange={(e) => {
                                      const nextRows = (op.repeatedRows || []).map((r, ri) =>
                                        ri === rIdx
                                          ? r.map((c, ci) => (ci === cIdx ? e.target.value : c))
                                          : r
                                      );
                                      updateOperation(op.id, (prev) => ({
                                        ...prev,
                                        repeatedRows: nextRows,
                                      }));
                                    }}
                                  />
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextRows = (op.repeatedRows || []).filter(
                                    (_, ri) => ri !== rIdx
                                  );
                                  updateOperation(op.id, (prev) => ({
                                    ...prev,
                                    repeatedRows: nextRows,
                                  }));
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                                title="Remove Row"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                          <ChamberButton
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              const colCount = op.repeatedRows?.[0]?.length || 3;
                              updateOperation(op.id, (prev) => ({
                                ...prev,
                                repeatedRows: [
                                  ...(prev.repeatedRows || []),
                                  Array(colCount).fill(''),
                                ],
                              }));
                            }}
                            className="border-dashed"
                          >
                            <Plus className="w-3 h-3" />
                            Add Cloned Table Row
                          </ChamberButton>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B] flex flex-wrap items-center justify-between gap-3">
          <ChamberButton
            variant="secondary"
            size="sm"
            onClick={onResetPlan}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Rebuild Mapping from Case Inputs
          </ChamberButton>

          <div className="flex items-center gap-2">
            <ChamberButton
              variant="secondary"
              size="sm"
              onClick={onClose}
            >
              Cancel
            </ChamberButton>
            {validationReport && validationReport.blockingErrors.length > 0 ? (
              <ChamberButton
                variant="gold"
                size="sm"
                disabled={isExporting}
                onClick={() => onExportClone(true)}
              >
                <Download className="w-3.5 h-3.5" />
                {isExporting
                  ? `Cloning ${extLabel}...`
                  : `Download Anyhow (${extLabel}) & Save to Vault`}
              </ChamberButton>
            ) : (
              <ChamberButton
                variant="primary"
                size="sm"
                disabled={isExporting}
                onClick={() => onExportClone(false)}
              >
                <Download className="w-3.5 h-3.5" />
                {isExporting
                  ? `Cloning ${extLabel}...`
                  : `Export Exact Cloned ${extLabel} & Save to Vault`}
              </ChamberButton>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

