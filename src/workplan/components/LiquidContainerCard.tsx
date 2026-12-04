import React from 'react';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  UserCheck,
} from 'lucide-react';
import { ChamberBadge } from '../../components/ui/ChamberPrimitives';
import type { WorkItem } from '../types';
import {
  WORKPLAN_STAGE_META,
  computeWorkItemProgress,
  formatShortDate,
  getNextRelevantDate,
  hasLimitationWarning,
  isItemOverdue,
} from '../utils';

interface MiniLiquidVesselProps {
  progress: number;
  status: WorkItem['status'];
  overdue?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const MiniLiquidVessel: React.FC<MiniLiquidVesselProps> = ({
  progress,
  status,
  overdue = false,
  size = 'md',
}) => {
  const meta = WORKPLAN_STAGE_META[status];
  const clamped = Math.max(8, Math.min(100, progress));

  const dims =
    size === 'sm'
      ? 'w-11 h-14'
      : size === 'lg'
        ? 'w-20 h-28'
        : 'w-16 h-22';

  const neckWidth = size === 'sm' ? 'w-6 h-1.5' : size === 'lg' ? 'w-11 h-2' : 'w-9 h-1.5';

  return (
    <div className="relative inline-flex flex-col items-center shrink-0 select-none">
      {/* Glass stopper / rim lip */}
      <div
        className={`${neckWidth} rounded-t-md border border-b-0 ${
          overdue
            ? 'border-red-400/80 dark:border-red-500/70 bg-red-50/40 dark:bg-red-950/30'
            : meta.isGoldSeal
              ? 'border-[#C59B43]/70 bg-[#C59B43]/15 dark:border-[#1677FF]/60 dark:bg-[#1677FF]/15'
              : 'border-slate-300/90 dark:border-[#20232B] bg-slate-100/70 dark:bg-[#101010]'
        }`}
      />

      {/* Glass chamber vessel body */}
      <div
        className={`relative ${dims} rounded-b-2xl rounded-t-lg overflow-hidden border backdrop-blur-xs transition-all ${
          overdue
            ? 'border-red-500/75 dark:border-red-500/70 workplan-overdue-pulse bg-red-50/20 dark:bg-[#140709]'
            : meta.isGoldSeal
              ? 'border-[#C59B43]/80 shadow-[0_0_20px_-4px_rgba(197,155,67,0.45)] bg-amber-50/25 dark:border-[#1677FF]/60 dark:shadow-[0_0_20px_-4px_rgba(22,119,255,0.4)] dark:bg-[#0B0B0B]'
              : 'border-slate-300/85 dark:border-[#20232B] bg-slate-50/75 dark:bg-[#0B0B0B]'
        }`}
      >
        {/* Rising liquid fill column */}
        <div
          className="absolute inset-x-0 bottom-0 transition-[height] duration-500 ease-out"
          style={{ height: `${clamped}%` }}
        >
          {/* Animated SVG dual wave crest sitting at meniscus */}
          {clamped < 99 && (
            <div className="pointer-events-none absolute -top-2.5 left-0 right-0 h-3 overflow-hidden">
              <svg
                viewBox="0 0 240 16"
                preserveAspectRatio="none"
                className={`workplan-wave-back absolute bottom-0 left-0 w-[200%] h-full opacity-55 ${
                  meta.isGoldSeal ? 'text-amber-300 dark:text-[#60A5FA]' : ''
                }`}
              >
                <path
                  d="M0 8 Q 30 0 60 8 T 120 8 T 180 8 T 240 8 L 240 16 L 0 16 Z"
                  fill={meta.isGoldSeal ? 'currentColor' : meta.liquidSecondaryHex}
                />
              </svg>
              <svg
                viewBox="0 0 240 16"
                preserveAspectRatio="none"
                className={`workplan-wave-front absolute bottom-0 left-0 w-[200%] h-full ${
                  meta.isGoldSeal ? 'text-[#C59B43] dark:text-[#1677FF]' : ''
                }`}
              >
                <path
                  d="M0 8 Q 30 15 60 8 T 120 8 T 180 8 T 240 8 L 240 16 L 0 16 Z"
                  fill={meta.isGoldSeal ? 'currentColor' : meta.liquidHex}
                />
              </svg>
            </div>
          )}

          {/* Liquid body gradient */}
          <div
            className={`w-full h-full ${
              meta.isGoldSeal
                ? 'bg-gradient-to-b from-[#C59B43]/90 to-[#C59B43] dark:from-[#1677FF]/90 dark:to-[#1677FF]'
                : ''
            }`}
            style={
              meta.isGoldSeal
                ? undefined
                : {
                    background: `linear-gradient(180deg, ${meta.liquidHex}EE 0%, ${meta.liquidHex} 100%)`,
                  }
            }
          />
        </div>

        {/* Left glass specular highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1.5 left-1.5 w-1.5 rounded-full bg-white/40 dark:bg-white/15"
        />

        {/* Graduation ticks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-1 inset-y-2 flex flex-col justify-between opacity-35"
        >
          <span className="w-1.5 h-px bg-slate-500 dark:bg-slate-300" />
          <span className="w-1 h-px bg-slate-500 dark:bg-slate-300" />
          <span className="w-1.5 h-px bg-slate-500 dark:bg-slate-300" />
        </div>

        {/* Center progress / seal readout */}
        <div className="relative z-10 w-full h-full flex flex-col items-center justify-center px-1">
          {meta.isGoldSeal ? (
            <div className="w-6 h-6 rounded-full bg-[#0A1628]/85 dark:bg-[#1677FF] text-amber-200 dark:text-white border border-[#C59B43]/60 dark:border-[#60A5FA]/60 flex items-center justify-center shadow-xs">
              <Award className="w-3.5 h-3.5" />
            </div>
          ) : (
            <span
              className={`font-sans tabular-nums font-bold leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)] ${
                size === 'sm' ? 'text-[10px]' : 'text-xs'
              } ${
                clamped >= 48
                  ? 'text-white'
                  : 'text-[#0A1628] dark:text-white'
              }`}
            >
              {progress}%
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

interface LiquidContainerCardProps {
  item: WorkItem;
  onSelect: (item: WorkItem) => void;
}

export const LiquidContainerCard: React.FC<LiquidContainerCardProps> = ({
  item,
  onSelect,
}) => {
  const progress = computeWorkItemProgress(item);
  const overdue = isItemOverdue(item);
  const limWarning = hasLimitationWarning(item);
  const nextDate = getNextRelevantDate(item);
  const meta = WORKPLAN_STAGE_META[item.status];
  const pendingApps = item.applications.filter((a) => a.status !== 'Filed').length;

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className={`chamber-card-interactive group w-full text-left rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 bg-white dark:bg-[#080808] ${
        overdue
          ? 'border-red-300 dark:border-red-500/50 workplan-overdue-pulse'
          : meta.isGoldSeal
            ? 'border-[#C59B43]/60 dark:border-[#1677FF]/60 shadow-[0_0_24px_-10px_rgba(197,155,67,0.4)] dark:shadow-[0_0_24px_-10px_rgba(22,119,255,0.35)]'
            : `${meta.ringClass} hover:border-[#0A1628]/40 dark:hover:border-[#1677FF]/60`
      }`}
    >
      {/* Top Row: Stage & Urgent Indicators */}
      <div className="flex items-start justify-between gap-2 w-full">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <ChamberBadge tone={meta.badgeTone} size="sm">
            {meta.isGoldSeal && <Award className="w-3 h-3" />}
            {meta.label}
          </ChamberBadge>
          {overdue && (
            <ChamberBadge tone="danger" size="sm">
              <AlertTriangle className="w-3 h-3" />
              Overdue
            </ChamberBadge>
          )}
          {!overdue && limWarning.warn && limWarning.label && (
            <ChamberBadge tone={limWarning.urgent ? 'danger' : 'warning'} size="sm">
              {limWarning.label}
            </ChamberBadge>
          )}
        </div>

        <span className="text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] shrink-0">
          {item.priority}
        </span>
      </div>

      {/* Main Content: Glass Liquid Vessel + Title/Metadata */}
      <div className="flex items-center gap-4 min-w-0 w-full">
        <MiniLiquidVessel
          progress={progress}
          status={item.status}
          overdue={overdue}
          size="md"
        />

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-[#71717A] truncate">
            {item.type}
            {item.caseNumber ? ` · ${item.caseNumber}` : ''}
          </div>

          <h4 className="text-sm font-semibold text-[#0A1628] dark:text-white leading-snug line-clamp-2 group-hover:text-[#1D4ED8] dark:group-hover:text-[#60A5FA] transition-colors">
            {item.title}
          </h4>

          {(item.court || item.freshPlanner?.forumCourt) && (
            <p className="text-[11px] text-slate-600 dark:text-[#A1A1AA] truncate">
              {item.court || item.freshPlanner?.forumCourt}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-[#A1A1AA] pt-0.5">
            <span className="font-sans tabular-nums font-semibold text-[#0A1628] dark:text-white">
              {progress}% complete
            </span>
            {item.applications.length > 0 && (
              <span className="font-sans tabular-nums">
                {pendingApps === 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3 h-3" /> All docs filed
                  </span>
                ) : (
                  `${pendingApps} app${pendingApps === 1 ? '' : 's'} pending`
                )}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Footer Row: Next Due / Owner */}
      <div className="pt-2.5 border-t border-slate-100 dark:border-[#20232B]/70 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#A1A1AA] w-full">
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          <CalendarClock className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-[#71717A]" />
          <span className="truncate font-sans tabular-nums">
            {nextDate ? `${nextDate.kind}: ${formatShortDate(nextDate.date)}` : 'No target date'}
          </span>
        </span>

        <span className="inline-flex items-center gap-1 shrink-0 max-w-[42%] truncate">
          <UserCheck className="w-3 h-3 shrink-0 text-slate-400 dark:text-[#71717A]" />
          <span className="truncate">{item.owner || 'Unassigned'}</span>
        </span>
      </div>
    </button>
  );
};
