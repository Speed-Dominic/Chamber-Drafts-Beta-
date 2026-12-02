import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  IndianRupee,
  Plus,
  Scale,
  ScrollText,
  Search,
} from 'lucide-react';
import {
  CaseMatter,
  DraftLanguage,
  GeneratedDocument,
  LegalDraft,
  MasterTemplate,
  MentionMemoRecord,
  NavSection,
  ProceedingCategory,
  StudioDraftingMode,
} from '../types/legal';
import { MADHYA_PRADESH_COURTS } from '../data/seedData';
import { base64ToUint8Array, triggerDownloadBytes } from '../services/documentEngine';
import {
  ChamberButton,
  EmptyState,
  SectionHeader,
  SurfaceCard,
} from './ui/ChamberPrimitives';
import {
  buildCalendarEvents,
  CALENDAR_CATEGORIES,
  formatDateKeyDisplay,
  getTodayDateKey,
} from '../utils/caseCalendar';
import type { SearchFilterCategory } from './UniversalSearchModal';

interface DashboardViewProps {
  cases: CaseMatter[];
  drafts: LegalDraft[];
  templates: MasterTemplate[];
  documents: GeneratedDocument[];
  proceedings: ProceedingCategory[];
  mentionMemos?: MentionMemoRecord[];
  advocateName?: string;
  chamberLocation?: string;
  onOpenSearch?: (category?: SearchFilterCategory) => void;
  onStartProceedingDraft: (
    proceedingTypeId: string,
    quickOptions?: {
      court?: string;
      language?: DraftLanguage;
      title?: string;
      draftingMode?: StudioDraftingMode;
      openSubTab?: 'studio' | 'rough';
    }
  ) => void;
  onOpenCaseInStudio: (matterId: string, draftId?: string) => void;
  onNavigate: (section: NavSection) => void;
  onPreviewDocument: (doc: GeneratedDocument) => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatChamberDate(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  cases,
  drafts,
  templates,
  documents,
  proceedings,
  mentionMemos = [],
  advocateName = 'Advocate',
  chamberLocation = 'Madhya Pradesh High Court & Subordinate Courts',
  onOpenSearch,
  onStartProceedingDraft,
  onOpenCaseInStudio,
  onNavigate,
  onPreviewDocument,
}) => {
  const allProceedingTypes = proceedings.flatMap((c) => c.items);

  const [quickProceedingId, setQuickProceedingId] = useState<string>(
    allProceedingTypes[0]?.id || 'proc-regular-bail'
  );
  const [quickCourt, setQuickCourt] = useState<string>(MADHYA_PRADESH_COURTS[0]);
  const [quickLanguage, setQuickLanguage] = useState<DraftLanguage>('English');
  const [quickTitle, setQuickTitle] = useState<string>('');

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    []
  );

  const activeMatters = useMemo(
    () => cases.filter((c) => c.status === 'Active' || c.status === 'Pending Filing'),
    [cases]
  );

  const pendingFilingMatters = useMemo(
    () => cases.filter((c) => c.status === 'Pending Filing'),
    [cases]
  );

  const highCourtMattersCount = useMemo(
    () => cases.filter((c) => c.court.includes('High Court')).length,
    [cases]
  );

  const approvedDraftsCount = useMemo(
    () => drafts.filter((d) => d.approvalStatus === 'Advocate Approved').length,
    [drafts]
  );

  const pendingReviewDrafts = useMemo(
    () =>
      [...drafts]
        .filter((d) => d.approvalStatus !== 'Advocate Approved')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [drafts]
  );

  const recentDrafts = useMemo(
    () => [...drafts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
    [drafts]
  );

  const recentDocuments = useMemo(
    () => [...documents].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4),
    [documents]
  );

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const upcomingHearings = useMemo(
    () =>
      buildCalendarEvents({ cases, mentionMemos })
        .filter((ev) => ev.dateKey >= todayKey)
        .slice(0, 5),
    [cases, mentionMemos, todayKey]
  );

  const handleQuickLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    onStartProceedingDraft(quickProceedingId, {
      court: quickCourt,
      language: quickLanguage,
      title: quickTitle.trim() || undefined,
    });
  };

  const handleDownloadDoc = (doc: GeneratedDocument) => {
    const bytes = base64ToUint8Array(doc.binaryBase64);
    const mime =
      doc.format === 'DOCX'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';
    triggerDownloadBytes(bytes, doc.fileName, mime);
  };

  return (
    <div className="space-y-6">
      {/* Compact Welcome Header */}
      <SurfaceCard padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[#9A7020] dark:text-[#D4AE5D] tabular-nums">
            {todayFormatted}
          </div>
          <h2 className="text-lg sm:text-xl font-semibold text-[#0A1628] dark:text-slate-100 mt-0.5 truncate">
            {getTimeGreeting()}, {advocateName}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            Your chamber workspace · {chamberLocation}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <ChamberButton
            variant="secondary"
            onClick={() => onNavigate('calendar')}
          >
            <CalendarDays className="w-4 h-4 text-[#B4882E] dark:text-[#D4AE5D]" />
            <span>Case Calendar</span>
          </ChamberButton>
          <ChamberButton
            variant="primary"
            onClick={() => onStartProceedingDraft('proc-regular-bail')}
          >
            <Plus className="w-4 h-4" />
            <span>Create New Draft</span>
          </ChamberButton>
        </div>
      </SurfaceCard>

      {/* Key Operational Metrics (4 Columns, Real Data Only) */}
      <section aria-label="Chamber Metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <SurfaceCard padding="sm" className="chamber-card-interactive flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Matters
            </span>
            <Scale className="w-4 h-4 text-[#B4882E] dark:text-[#D4AE5D]" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-semibold text-[#0A1628] dark:text-slate-100 font-mono-tabular">
              {activeMatters.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {cases.length} total
            </span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#151B26] text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {highCourtMattersCount} High Court matters
          </div>
        </SurfaceCard>

        <SurfaceCard padding="sm" className="chamber-card-interactive flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Pending Review
            </span>
            <Clock className="w-4 h-4 text-[#B4882E] dark:text-[#D4AE5D]" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-semibold text-[#0A1628] dark:text-slate-100 font-mono-tabular">
              {pendingReviewDrafts.length}
            </span>
            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
              {approvedDraftsCount} approved
            </span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#151B26] text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {drafts.length} saved drafts in vault
          </div>
        </SurfaceCard>

        <SurfaceCard padding="sm" className="chamber-card-interactive flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Pending Filing
            </span>
            <ScrollText className="w-4 h-4 text-[#B4882E] dark:text-[#D4AE5D]" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-semibold text-[#0A1628] dark:text-slate-100 font-mono-tabular">
              {pendingFilingMatters.length}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="text-xs font-medium text-[#9A7020] dark:text-[#D4AE5D] hover:underline"
            >
              Open Studio
            </button>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#151B26] text-[11px] text-slate-500 dark:text-slate-400">
            Matters awaiting final filing
          </div>
        </SurfaceCard>

        <SurfaceCard padding="sm" className="chamber-card-interactive flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Chamber Repository
            </span>
            <FolderOpen className="w-4 h-4 text-[#B4882E] dark:text-[#D4AE5D]" />
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl sm:text-3xl font-semibold text-[#0A1628] dark:text-slate-100 font-mono-tabular">
              {documents.length}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="text-xs font-medium text-[#9A7020] dark:text-[#D4AE5D] hover:underline"
            >
              Documents
            </button>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-[#151B26] text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {templates.length} master court templates
          </div>
        </SurfaceCard>
      </section>

      {/* 4 Practical Quick Actions + Quiet Special Modes Row */}
      <section aria-label="Quick Actions" className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onStartProceedingDraft('proc-regular-bail')}
            className="chamber-card-interactive group bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#1B2230] hover:border-[#C59B43] rounded-xl p-4 text-left flex items-center justify-between gap-3 min-h-[68px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#0A1628] dark:bg-[#132644] text-[#D4AE5D] flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                  New Draft
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  Bail, Writ, Revision or Civil
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#0A1628] dark:group-hover:text-[#D4AE5D] group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => (onOpenSearch ? onOpenSearch('matters') : onNavigate('studio'))}
            className="chamber-card-interactive group bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#1B2230] hover:border-[#C59B43] rounded-xl p-4 text-left flex items-center justify-between gap-3 min-h-[68px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#0D1119] border border-slate-200 dark:border-[#232B3A] text-[#0A1628] dark:text-[#D4AE5D] flex items-center justify-center shrink-0">
                <Search className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                  Find Matter
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  Search cases, drafts &amp; clients
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#0A1628] dark:group-hover:text-[#D4AE5D] group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="chamber-card-interactive group bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#1B2230] hover:border-[#C59B43] rounded-xl p-4 text-left flex items-center justify-between gap-3 min-h-[68px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#0D1119] border border-slate-200 dark:border-[#232B3A] text-[#0A1628] dark:text-[#D4AE5D] flex items-center justify-center shrink-0">
                <CalendarDays className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                  Case Calendar
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  High Court &amp; trial court dates
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#0A1628] dark:group-hover:text-[#D4AE5D] group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="chamber-card-interactive group bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#1B2230] hover:border-[#C59B43] rounded-xl p-4 text-left flex items-center justify-between gap-3 min-h-[68px]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-[#0D1119] border border-slate-200 dark:border-[#232B3A] text-[#0A1628] dark:text-[#D4AE5D] flex items-center justify-center shrink-0">
                <IndianRupee className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                  Record Payment
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  Fee bills, receipts &amp; ledgers
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#0A1628] dark:group-hover:text-[#D4AE5D] group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>
        </div>

        {/* Quiet Special Modes Bar */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-600 dark:text-slate-300">Special Workflows:</span>
          <button
            type="button"
            onClick={() =>
              onStartProceedingDraft('proc-writ-226', {
                draftingMode: 'pending_application',
                title: 'Additional I.A. in Pending Case',
              })
            }
            className="hover:text-[#0A1628] dark:hover:text-[#D4AE5D] hover:underline"
          >
            Additional I.A.
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() =>
              onStartProceedingDraft('proc-writ-226', {
                draftingMode: 'standalone_affidavit',
                title: 'Standalone Affidavit',
              })
            }
            className="hover:text-[#0A1628] dark:hover:text-[#D4AE5D] hover:underline"
          >
            Standalone Affidavit
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() =>
              onStartProceedingDraft('proc-writ-226', {
                draftingMode: 'new_case',
                openSubTab: 'rough',
              })
            }
            className="hover:text-[#0A1628] dark:hover:text-[#D4AE5D] hover:underline"
          >
            Rough Discussion Pad
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onNavigate('district_courts')}
            className="hover:text-[#0A1628] dark:hover:text-[#D4AE5D] hover:underline"
          >
            District Court Hindi
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onNavigate('petty')}
            className="hover:text-[#0A1628] dark:hover:text-[#D4AE5D] hover:underline"
          >
            Petty Matters
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onNavigate('mention_memo')}
            className="hover:text-[#0A1628] dark:hover:text-[#D4AE5D] hover:underline"
          >
            Mention Memo
          </button>
        </div>
      </section>

      {/* Primary Two-Column Operational Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 cols): Upcoming Hearings + Attention + Active Matters + Recent Drafts */}
        <div className="lg:col-span-7 space-y-6">
          {/* Upcoming Hearings & Cause List Preview */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1B2230]">
              <SectionHeader
                title="Upcoming Hearings & Cause List"
                subtitle="Color-coded schedule across High Court, District Courts & Mention Memos"
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('calendar')}
                    className="text-xs font-medium text-[#9A7020] dark:text-[#D4AE5D] hover:underline"
                  >
                    Open Calendar
                  </button>
                }
              />
            </div>

            {upcomingHearings.length === 0 ? (
              <EmptyState
                compact
                icon={CalendarDays}
                title="No upcoming hearings scheduled"
                description="Assign next hearing dates to your cases to track High Court and subordinate court listings."
                action={
                  <ChamberButton
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigate('calendar')}
                  >
                    Schedule in Calendar
                  </ChamberButton>
                }
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#151B26]">
                {upcomingHearings.map((ev) => {
                  const meta = CALENDAR_CATEGORIES[ev.category];
                  return (
                    <div
                      key={ev.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#0C1018] transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`w-1 self-stretch rounded-full shrink-0 ${meta.barClass}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-[11px]">
                            <span className={`font-semibold uppercase tracking-wide ${meta.textClass}`}>
                              {meta.shortLabel}
                            </span>
                            <span aria-hidden="true" className="text-slate-400">·</span>
                            <span className="font-mono-tabular font-semibold text-[#0A1628] dark:text-[#D4AE5D]">
                              {ev.dateKey === todayKey ? 'Today' : formatDateKeyDisplay(ev.dateKey)}
                            </span>
                            {ev.caseNumber && (
                              <>
                                <span aria-hidden="true" className="text-slate-400">·</span>
                                <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
                                  {ev.caseNumber}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-[13px] font-semibold text-[#0A1628] dark:text-slate-100 truncate mt-0.5">
                            {ev.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {ev.subtitle} · {ev.courtName}
                          </div>
                        </div>
                      </div>

                      <ChamberButton
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          ev.matterId
                            ? onOpenCaseInStudio(ev.matterId)
                            : onNavigate('calendar')
                        }
                      >
                        {ev.matterId ? 'Open Matter' : 'View'}
                      </ChamberButton>
                    </div>
                  );
                })}
              </div>
            )}
          </SurfaceCard>

          {/* Matters & Drafts Needing Attention */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1B2230]">
              <SectionHeader
                title="Attention & Pending Review"
                subtitle="Unapproved drafts and matters marked Pending Filing"
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('studio')}
                    className="text-xs font-medium text-[#9A7020] dark:text-[#D4AE5D] hover:underline"
                  >
                    Open Studio
                  </button>
                }
              />
            </div>

            {pendingReviewDrafts.length === 0 && pendingFilingMatters.length === 0 ? (
              <EmptyState
                compact
                icon={CheckCircle2}
                title="All current drafts reviewed"
                description="No unapproved working drafts or pending-filing matters are waiting right now."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#151B26]">
                {pendingFilingMatters.slice(0, 3).map((matter) => (
                  <div
                    key={`pending-${matter.id}`}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#0C1018] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                        {matter.title}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                        <span className="text-amber-700 dark:text-amber-400 font-medium">
                          Pending Filing
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{matter.proceedingName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{matter.caseNumber || 'Unnumbered'}</span>
                      </div>
                    </div>
                    <ChamberButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenCaseInStudio(matter.id)}
                    >
                      Open Matter
                    </ChamberButton>
                  </div>
                ))}

                {pendingReviewDrafts.slice(0, 4).map((draft) => (
                  <div
                    key={`review-${draft.id}`}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#0C1018] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                        {draft.matterTitle}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                        <span
                          className={
                            draft.approvalStatus === 'AI Assisted (Unapproved)'
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : 'text-slate-600 dark:text-slate-300 font-medium'
                          }
                        >
                          {draft.approvalStatus}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{draft.proceedingName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Updated {formatChamberDate(draft.updatedAt)}</span>
                      </div>
                    </div>
                    <ChamberButton
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenCaseInStudio(draft.matterId, draft.id)}
                    >
                      Resume Draft
                    </ChamberButton>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>

          {/* Active Matters List */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1B2230]">
              <SectionHeader
                title="Active Chamber Matters"
                subtitle={`${activeMatters.length} active or pending-filing records`}
                action={
                  onOpenSearch ? (
                    <button
                      type="button"
                      onClick={() => onOpenSearch('matters')}
                      className="text-xs font-medium text-[#9A7020] dark:text-[#D4AE5D] hover:underline"
                    >
                      Search All
                    </button>
                  ) : undefined
                }
              />
            </div>

            {activeMatters.length === 0 ? (
              <EmptyState
                compact
                icon={Scale}
                title="No active matters yet"
                description="Start a new petition from the Quick Launcher or Create New Draft button."
                action={
                  <ChamberButton
                    variant="primary"
                    size="sm"
                    onClick={() => onStartProceedingDraft('proc-regular-bail')}
                  >
                    Create First Draft
                  </ChamberButton>
                }
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#151B26]">
                {activeMatters.slice(0, 6).map((matter) => (
                  <div
                    key={matter.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#0C1018] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                        {matter.title}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>{matter.proceedingName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {matter.caseNumber || 'Unnumbered'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{matter.court}</span>
                        <span aria-hidden="true">·</span>
                        <span>{matter.language}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {matter.status}
                      </span>
                      <ChamberButton
                        variant="primary"
                        size="sm"
                        onClick={() => onOpenCaseInStudio(matter.id)}
                      >
                        Draft / Edit
                      </ChamberButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>

          {/* Recent Drafts Table */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1B2230]">
              <SectionHeader
                title="Recent Drafts"
                subtitle={`${drafts.length} saved in chamber database`}
              />
            </div>

            {recentDrafts.length === 0 ? (
              <EmptyState
                compact
                icon={ScrollText}
                title="No saved drafts yet"
                description="Drafts saved in High Court Studio will appear here for quick continuation."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#1B2230] text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#0B0E14]">
                      <th className="py-2.5 px-5">Matter &amp; Proceeding</th>
                      <th className="py-2.5 px-4">Language</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#151B26] text-sm">
                    {recentDrafts.map((draft) => (
                      <tr
                        key={draft.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-[#0C1018] transition-colors"
                      >
                        <td className="py-3 px-5">
                          <div className="text-[13px] font-medium text-[#0A1628] dark:text-slate-100">
                            {draft.matterTitle}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {draft.proceedingName} · v
                            <span className="font-mono-tabular">{draft.version}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <div>{draft.language}</div>
                          <div className="text-slate-400 dark:text-slate-500">
                            {draft.generationSource}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span
                            className={`font-medium ${
                              draft.approvalStatus === 'Advocate Approved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : draft.approvalStatus === 'AI Assisted (Unapproved)'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {draft.approvalStatus}
                          </span>
                        </td>
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenCaseInStudio(draft.matterId, draft.id)}
                            className="text-xs font-medium text-[#0A1628] dark:text-[#D4AE5D] hover:underline whitespace-nowrap"
                          >
                            Open Draft
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SurfaceCard>
        </div>

        {/* Right Column (5 cols): Quick Petition Launcher + Recent Documents + Templates Snapshot */}
        <div className="lg:col-span-5 space-y-6">
          <SurfaceCard padding="md">
            <SectionHeader
              title="Quick Petition Launcher"
              subtitle="Start a structured pleading in English or Hindi"
            />
            <form onSubmit={handleQuickLaunch} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Matter Title (Optional)
                </label>
                <input
                  type="text"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="e.g., Ajay Singh vs. State of M.P."
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#232B3A] rounded-lg bg-white dark:bg-[#0D1119] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#C59B43]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Proceeding Type
                </label>
                <select
                  value={quickProceedingId}
                  onChange={(e) => setQuickProceedingId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#232B3A] rounded-lg bg-white dark:bg-[#0D1119] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#C59B43]"
                >
                  {proceedings.map((cat) => (
                    <optgroup key={cat.id} label={cat.name}>
                      {cat.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Court / Forum
                </label>
                <select
                  value={quickCourt}
                  onChange={(e) => setQuickCourt(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#232B3A] rounded-lg bg-white dark:bg-[#0D1119] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A1628] dark:focus:border-[#C59B43]"
                >
                  {MADHYA_PRADESH_COURTS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Drafting Language
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['English', 'Hindi'] as DraftLanguage[]).map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => setQuickLanguage(lang)}
                      className={`py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                        quickLanguage === lang
                          ? 'bg-[#0A1628] dark:bg-[#C59B43] text-white dark:text-black border-[#0A1628] dark:border-[#C59B43]'
                          : 'bg-white dark:bg-[#0D1119] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-[#232B3A] hover:bg-slate-50 dark:hover:bg-[#131926]'
                      }`}
                    >
                      {lang === 'Hindi' ? 'Hindi (हिन्दी)' : 'English'}
                    </button>
                  ))}
                </div>
              </div>

              <ChamberButton type="submit" variant="gold" className="w-full">
                Launch Drafting Studio
              </ChamberButton>
            </form>
          </SurfaceCard>

          {/* Recent Generated Documents */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1B2230]">
              <SectionHeader
                title="Recent Documents"
                subtitle="Exported DOCX and PDF filings"
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('documents')}
                    className="text-xs font-medium text-[#9A7020] dark:text-[#D4AE5D] hover:underline"
                  >
                    View All
                  </button>
                }
              />
            </div>
            {recentDocuments.length === 0 ? (
              <EmptyState
                compact
                icon={FolderOpen}
                title="No exported documents"
                description="Exported DOCX, ODT, and PDF pleadings will appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#151B26]">
                {recentDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#0C1018] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                        {doc.fileName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 tabular-nums">
                        {doc.format} · {doc.approvalStatus} · {formatChamberDate(doc.createdAt)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPreviewDocument(doc)}
                        title="Preview Document"
                        aria-label={`Preview ${doc.fileName}`}
                        className="p-2 text-slate-600 dark:text-slate-400 hover:text-[#0A1628] dark:hover:text-[#D4AE5D] border border-slate-200 dark:border-[#232B3A] rounded-lg"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadDoc(doc)}
                        title="Download File"
                        aria-label={`Download ${doc.fileName}`}
                        className="p-2 text-slate-600 dark:text-slate-400 hover:text-[#0A1628] dark:hover:text-[#D4AE5D] border border-slate-200 dark:border-[#232B3A] rounded-lg"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>

          {/* Master Templates Snapshot */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1B2230]">
              <SectionHeader
                title="Master Templates"
                subtitle={`${templates.length} approved chamber formats`}
                action={
                  <button
                    type="button"
                    onClick={() => onNavigate('templates')}
                    className="text-xs font-medium text-[#9A7020] dark:text-[#D4AE5D] hover:underline"
                  >
                    Manage
                  </button>
                }
              />
            </div>
            {templates.length === 0 ? (
              <EmptyState
                compact
                icon={FileCode2}
                title="No custom templates"
                description="Upload .docx/.odt masters or configure section builders."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#151B26]">
                {templates.slice(0, 3).map((tpl) => (
                  <div key={tpl.id} className="px-5 py-3">
                    <div className="text-xs font-semibold text-[#0A1628] dark:text-slate-100 truncate">
                      {tpl.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {tpl.language} · {tpl.parts?.length || 3} parts · {tpl.formattingMeta.margins}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>
    </div>
  );
};
