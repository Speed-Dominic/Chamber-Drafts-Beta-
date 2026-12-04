import React from 'react';
import { ArrowRight, Award, CalendarClock, Route } from 'lucide-react';
import {
  ChamberBadge,
  EmptyState,
  SurfaceCard,
} from '../../components/ui/ChamberPrimitives';
import type { WorkItem, WorkItemStatus } from '../types';
import {
  WORKPLAN_PIPELINE_ORDER,
  WORKPLAN_STAGE_META,
  computeWorkItemProgress,
  formatShortDate,
  getNextRelevantDate,
  isItemOverdue,
} from '../utils';
import { MiniLiquidVessel } from './LiquidContainerCard';

interface IdeaJourneyViewProps {
  items: WorkItem[];
  onSelectItem: (item: WorkItem) => void;
  onAdvanceStage: (item: WorkItem, nextStatus: WorkItemStatus) => void;
}

export const IdeaJourneyView: React.FC<IdeaJourneyViewProps> = ({
  items,
  onSelectItem,
  onAdvanceStage,
}) => {
  const activePipelineItems = items.filter((item) => item.status !== 'Archived');

  if (activePipelineItems.length === 0) {
    return (
      <SurfaceCard>
        <EmptyState
          icon={Route}
          title="No items in the Idea Journey yet"
          description="Ideas, fresh filings, and active matters move horizontally across the 7-stage chamber pipeline as glass containers fill toward completion."
        />
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard padding="md" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
            Chamber Idea &amp; Case Journey
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5">
            Track how ideas mature through study, drafting, filing, and hearings into a gold-sealed completion.
          </p>
        </div>
        <span className="text-xs text-slate-500 dark:text-[#A1A1AA] font-sans tabular-nums">
          {activePipelineItems.length} item{activePipelineItems.length === 1 ? '' : 's'} on track
        </span>
      </div>

      {/* Horizontal Milestone Track */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[1060px] space-y-4">
          {/* Spine & Milestone Nodes */}
          <div className="relative grid grid-cols-7 gap-3 px-2 pt-1">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-5 left-10 right-10 h-0.5 bg-slate-200 dark:bg-[#20232B]"
            />

            {WORKPLAN_PIPELINE_ORDER.map((stage, idx) => {
              const meta = WORKPLAN_STAGE_META[stage];
              const stageItems = activePipelineItems.filter((i) => i.status === stage);
              return (
                <div key={stage} className="relative flex flex-col items-center text-center">
                  <div
                    className={`relative z-10 w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-sans tabular-nums font-bold shadow-xs ${
                      stageItems.length > 0
                        ? `text-white border-white dark:border-[#080808] ${
                            meta.isGoldSeal ? 'bg-[#C59B43] dark:bg-[#1677FF]' : ''
                          }`
                        : 'bg-white dark:bg-[#0B0B0B] text-slate-500 dark:text-[#71717A] border-slate-300 dark:border-[#20232B]'
                    }`}
                    style={
                      stageItems.length > 0 && !meta.isGoldSeal
                        ? { backgroundColor: meta.liquidHex }
                        : undefined
                    }
                  >
                    {meta.isGoldSeal ? <Award className="w-4 h-4" /> : idx + 1}
                  </div>
                  <div className="mt-2 text-xs font-semibold text-[#0A1628] dark:text-white">
                    {meta.shortLabel}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#71717A] font-sans tabular-nums">
                    {stageItems.length} {stageItems.length === 1 ? 'item' : 'items'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Stage Columns with Mini Glass Containers */}
          <div className="grid grid-cols-7 gap-3 items-start">
            {WORKPLAN_PIPELINE_ORDER.map((stage, idx) => {
              const meta = WORKPLAN_STAGE_META[stage];
              const stageItems = activePipelineItems.filter((i) => i.status === stage);
              const nextStage =
                idx < WORKPLAN_PIPELINE_ORDER.length - 1
                  ? WORKPLAN_PIPELINE_ORDER[idx + 1]
                  : null;

              return (
                <div
                  key={stage}
                  className="rounded-xl border border-slate-200/80 dark:border-[#20232B] bg-slate-50/70 dark:bg-[#0B0B0B] p-2.5 min-h-[240px] space-y-2.5"
                >
                  {stageItems.length === 0 ? (
                    <div className="h-24 flex items-center justify-center text-[11px] text-slate-400 dark:text-[#71717A] text-center px-2">
                      Empty stage
                    </div>
                  ) : (
                    stageItems.map((item) => {
                      const progress = computeWorkItemProgress(item);
                      const overdue = isItemOverdue(item);
                      const nextDate = getNextRelevantDate(item);

                      return (
                        <div
                          key={item.id}
                          className={`rounded-xl border p-2.5 bg-white dark:bg-[#080808] transition-all ${
                            overdue
                              ? 'border-red-400/80 dark:border-red-500/60'
                              : meta.isGoldSeal
                                ? 'border-[#C59B43]/60 dark:border-[#1677FF]/60'
                                : 'border-slate-200 dark:border-[#20232B] hover:border-[#0A1628]/40 dark:hover:border-[#1677FF]/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectItem(item)}
                            className="w-full text-left flex items-start gap-2.5"
                          >
                            <MiniLiquidVessel
                              progress={progress}
                              status={item.status}
                              overdue={overdue}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[10px] font-medium text-slate-500 dark:text-[#71717A] truncate">
                                {item.type}
                              </div>
                              <div className="text-xs font-semibold text-[#0A1628] dark:text-white line-clamp-2 leading-snug mt-0.5">
                                {item.title}
                              </div>
                              {nextDate && (
                                <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-[#A1A1AA] mt-1 font-sans tabular-nums">
                                  <CalendarClock className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{formatShortDate(nextDate.date)}</span>
                                </div>
                              )}
                            </div>
                          </button>

                          {nextStage && (
                            <div className="mt-2 pt-2 border-t border-slate-100 dark:border-[#20232B]/70 flex items-center justify-between gap-1">
                              <ChamberBadge tone={meta.badgeTone} size="sm">
                                {progress}%
                              </ChamberBadge>
                              <button
                                type="button"
                                onClick={() => onAdvanceStage(item, nextStage)}
                                title={`Move to ${nextStage}`}
                                className="inline-flex items-center gap-1 text-[10px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                              >
                                <span>{WORKPLAN_STAGE_META[nextStage].shortLabel}</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </SurfaceCard>
  );
};
