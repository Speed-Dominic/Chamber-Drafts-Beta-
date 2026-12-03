import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  IndianRupee,
  Link2,
  MoreVertical,
  PenLine,
  Plus,
  Scale,
  ScrollText,
  Search,
  Settings,
  Zap,
} from 'lucide-react';
import supremeCourtHero from '../assets/images/supreme_court_india_1796307528471.jpg';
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
  AccentStatCard,
  ChamberBadge,
  ChamberButton,
  ChamberHeroBanner,
  ChamberInput,
  ChamberSelect,
  EmptyState,
  QuickActionTile,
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
  onOpenCustomize?: (tab: 'theme' | 'ai') => void;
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

function getMonthDayParts(dateKey: string): { day: string; month: string } {
  const parsed = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { day: '—', month: 'Date' };
  }
  return {
    day: String(parsed.getDate()).padStart(2, '0'),
    month: parsed.toLocaleDateString('en-IN', { month: 'short' }),
  };
}

function buildSplinePath(points: Array<{ x: number; y: number }>): {
  linePath: string;
  areaPath: string;
} {
  if (points.length === 0) return { linePath: '', areaPath: '' };
  if (points.length === 1) {
    const p = points[0];
    return {
      linePath: `M ${p.x} ${p.y}`,
      areaPath: `M ${p.x} 76 L ${p.x} ${p.y} L ${p.x} 76 Z`,
    };
  }
  let line = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = ((p0.x + p1.x) / 2).toFixed(1);
    line += ` C ${midX} ${p0.y.toFixed(1)}, ${midX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  const first = points[0];
  const last = points[points.length - 1];
  const area = `${line} L ${last.x.toFixed(1)} 76 L ${first.x.toFixed(1)} 76 Z`;
  return { linePath: line, areaPath: area };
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
  onOpenCustomize,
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
  const [heroImgFailed, setHeroImgFailed] = useState(false);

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
    () => [...drafts].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4),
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
        .slice(0, 4),
    [cases, mentionMemos, todayKey]
  );

  // Activity curve over the last 7 days derived from real chamber timestamps
  const overviewChart = useMemo(() => {
    const now = new Date();
    const buckets: number[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dayKey = d.toISOString().slice(0, 10);
      const draftHits = drafts.filter((x) => (x.updatedAt || '').startsWith(dayKey)).length;
      const caseHits = cases.filter((x) => (x.updatedAt || '').startsWith(dayKey)).length;
      const docHits = documents.filter((x) => (x.createdAt || '').startsWith(dayKey)).length;
      buckets.push(draftHits + caseHits + docHits);
    }

    const totalRecent = buckets.reduce((acc, n) => acc + n, 0);
    // Provide gentle chamber curve shaping when database is sparse while keeping real latest peak proportional
    const shaped =
      totalRecent > 0
        ? buckets.map((val, idx) => Math.max(1, val * 3 + (idx % 2 === 0 ? 1 : 2)))
        : [2, 3, 2, 4, 3, 5, 4];

    const maxVal = Math.max(...shaped, 1);
    const width = 260;
    const coords = shaped.map((val, idx) => ({
      x: (idx / (shaped.length - 1)) * (width - 14) + 6,
      y: 66 - (val / maxVal) * 46,
    }));
    const paths = buildSplinePath(coords);
    return {
      ...paths,
      lastPoint: coords[coords.length - 1],
    };
  }, [cases, drafts, documents]);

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
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Main Left & Center Workspace (8 cols on xl) */}
      <div className="xl:col-span-8 space-y-5 min-w-0">
        {/* Welcome Banner with Supreme Court Photograph */}
        <ChamberHeroBanner
          title={`${getTimeGreeting()}, ${advocateName}`}
          subtitle={`Your chamber workspace, always at your fingertips · ${chamberLocation}`}
          backgroundImage={!heroImgFailed ? supremeCourtHero : undefined}
          backgroundImageAlt="Supreme Court of India dome"
          onBackgroundImageError={() => setHeroImgFailed(true)}
          heroFallbackSvg={
            <svg
              aria-hidden="true"
              viewBox="0 0 300 180"
              className="pointer-events-none select-none absolute right-2 bottom-0 h-full w-64 text-[#1677FF]/20"
              fill="currentColor"
            >
              <path d="M150 24c-26 0-46 18-50 42h100c-4-24-24-42-50-42zm-62 50h124v12H88V74zm12 18h16v58h-16V92zm28 0h16v58h-16V92zm28 0h16v58h-16V92zm28 0h16v58h-16V92zM70 156h160v14H70v-14z" />
            </svg>
          }
          actions={
            <>
              <ChamberButton
                variant="translucent"
                size="md"
                onClick={() => onNavigate('calendar')}
              >
                <CalendarDays className="w-3.5 h-3.5 text-blue-200 dark:text-[#60A5FA]" />
                <span className="tabular-nums">{todayFormatted}</span>
              </ChamberButton>

              <ChamberButton
                variant="translucent"
                size="md"
                onClick={() => onStartProceedingDraft('proc-regular-bail')}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create New Draft</span>
              </ChamberButton>
            </>
          }
        />

        {/* 4 Colourful AMOLED Statistics Cards */}
        <section
          aria-label="Chamber Statistics"
          className="grid grid-cols-2 md:grid-cols-4 gap-3.5 items-stretch"
        >
          <AccentStatCard
            tone="blue"
            icon={PenLine}
            label="Active Matters"
            value={activeMatters.length}
            delta={`${highCourtMattersCount} High Court`}
            onClick={() => (onOpenSearch ? onOpenSearch('matters') : onNavigate('studio'))}
          />

          <AccentStatCard
            tone="purple"
            icon={FileText}
            label="Drafts in Progress"
            value={drafts.length}
            delta={`${approvedDraftsCount} approved`}
            deltaTone="success"
            onClick={() => onNavigate('studio')}
          />

          <AccentStatCard
            tone="amber"
            icon={Clock}
            label="Pending Review"
            value={pendingReviewDrafts.length}
            delta={`${pendingFilingMatters.length} ${
              pendingFilingMatters.length === 1 ? 'filing' : 'filings'
            }`}
            onClick={() => onNavigate('studio')}
          />

          <AccentStatCard
            tone="green"
            icon={FolderOpen}
            label="Total Documents"
            value={documents.length}
            delta={`${templates.length} ${templates.length === 1 ? 'template' : 'templates'}`}
            onClick={() => onNavigate('documents')}
          />
        </section>

        {/* Quick Actions Panel */}
        <SurfaceCard padding="md" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#F59E0B] fill-[#F59E0B]/20 shrink-0" />
              <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white tracking-[-0.01em]">
                Quick Actions
              </h2>
            </div>
            {onOpenCustomize && (
              <ChamberButton
                variant="ghost"
                size="sm"
                onClick={() => onOpenCustomize('theme')}
              >
                <span>Customize</span>
                <Settings className="w-3.5 h-3.5" />
              </ChamberButton>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
            <QuickActionTile
              tone="blue"
              icon={Plus}
              title="New Draft"
              subtitle="Start a new legal draft"
              onClick={() => onStartProceedingDraft('proc-regular-bail')}
            />

            <QuickActionTile
              tone="purple"
              icon={Search}
              title="Find Matter"
              subtitle="Search your matters"
              onClick={() => (onOpenSearch ? onOpenSearch('matters') : onNavigate('studio'))}
            />

            <QuickActionTile
              tone="green"
              icon={CalendarDays}
              title="Case Calendar"
              subtitle="View upcoming dates"
              onClick={() => onNavigate('calendar')}
            />

            <QuickActionTile
              tone="amber"
              icon={Briefcase}
              title="Case Repository"
              subtitle="Access saved filings"
              onClick={() => onNavigate('documents')}
            />
          </div>

          {/* Preserved Special Workflows Strip */}
          <div className="pt-3 border-t border-slate-100 dark:border-[#20232B] flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#A1A1AA]">
            <span className="font-medium text-slate-700 dark:text-white mr-1">
              Special Workflows:
            </span>
            <ChamberButton
              variant="secondary"
              size="sm"
              pill
              onClick={() => onNavigate('billing')}
            >
              <IndianRupee className="w-3 h-3" />
              <span>Record Payment</span>
            </ChamberButton>
            <ChamberButton
              variant="secondary"
              size="sm"
              pill
              onClick={() =>
                onStartProceedingDraft('proc-writ-226', {
                  draftingMode: 'pending_application',
                  title: 'Additional I.A. in Pending Case',
                })
              }
            >
              Additional I.A.
            </ChamberButton>
            <ChamberButton
              variant="secondary"
              size="sm"
              pill
              onClick={() =>
                onStartProceedingDraft('proc-writ-226', {
                  draftingMode: 'standalone_affidavit',
                  title: 'Standalone Affidavit',
                })
              }
            >
              Standalone Affidavit
            </ChamberButton>
            <ChamberButton
              variant="secondary"
              size="sm"
              pill
              onClick={() =>
                onStartProceedingDraft('proc-writ-226', {
                  draftingMode: 'new_case',
                  openSubTab: 'rough',
                })
              }
            >
              Rough Discussion Pad
            </ChamberButton>
            <ChamberButton
              variant="secondary"
              size="sm"
              pill
              onClick={() => onNavigate('district_courts')}
            >
              District Court Hindi
            </ChamberButton>
            <ChamberButton
              variant="secondary"
              size="sm"
              pill
              onClick={() => onNavigate('petty')}
            >
              Petty Matters
            </ChamberButton>
            <ChamberButton
              variant="secondary"
              size="sm"
              pill
              onClick={() => onNavigate('mention_memo')}
            >
              Mention Memo
            </ChamberButton>
          </div>
        </SurfaceCard>

        {/* Side-by-Side Recent Drafts & Upcoming Hearings */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
          {/* Recent Drafts Card */}
          <SurfaceCard padding="none" className="overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-4 h-4 text-slate-500 dark:text-[#A1A1AA] shrink-0" />
                <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white truncate">
                  Recent Drafts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1677FF] dark:text-[#60A5FA] hover:underline shrink-0"
              >
                <span>View all</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {recentDrafts.length === 0 ? (
              <EmptyState
                compact
                icon={ScrollText}
                title="No saved drafts yet"
                description="Drafts saved in High Court Studio will appear here for quick continuation."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70 flex-1">
                {recentDrafts.map((draft) => (
                  <button
                    key={draft.id}
                    type="button"
                    onClick={() => onOpenCaseInStudio(draft.matterId, draft.id)}
                    className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#101010] transition-colors group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-[#1677FF]/15 border border-blue-200/70 dark:border-[#1677FF]/30 text-[#1677FF] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                          {draft.matterTitle}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5">
                          {draft.proceedingName} · v
                          <span className="font-mono-tabular">{draft.version}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-[#71717A] whitespace-nowrap">
                        {formatChamberDate(draft.updatedAt)}
                      </span>
                      <MoreVertical className="w-3.5 h-3.5 text-slate-400 dark:text-[#71717A] group-hover:text-[#1677FF] transition-colors" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </SurfaceCard>

          {/* Upcoming Hearings & Cause List */}
          <SurfaceCard padding="none" className="overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarDays className="w-4 h-4 text-slate-500 dark:text-[#A1A1AA] shrink-0" />
                <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white truncate">
                  Upcoming Hearings &amp; Cause List
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1677FF] dark:text-[#60A5FA] hover:underline shrink-0"
              >
                <span>View all</span>
                <ArrowRight className="w-3 h-3" />
              </button>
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
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70 flex-1">
                {upcomingHearings.map((ev, index) => {
                  const meta = CALENDAR_CATEGORIES[ev.category];
                  const { day, month } = getMonthDayParts(ev.dateKey);
                  const accentBoxClasses =
                    index % 3 === 0
                      ? 'bg-blue-50 dark:bg-[#1677FF]/15 border-blue-200 dark:border-[#1677FF]/35 text-[#1677FF] dark:text-[#60A5FA]'
                      : index % 3 === 1
                        ? 'bg-emerald-50 dark:bg-[#16A34A]/15 border-emerald-200 dark:border-[#16A34A]/35 text-[#16A34A] dark:text-emerald-400'
                        : 'bg-amber-50 dark:bg-[#F59E0B]/15 border-amber-200 dark:border-[#F59E0B]/35 text-amber-700 dark:text-[#F59E0B]';

                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() =>
                        ev.matterId ? onOpenCaseInStudio(ev.matterId) : onNavigate('calendar')
                      }
                      className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#101010] transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl border flex flex-col items-center justify-center shrink-0 leading-tight ${accentBoxClasses}`}
                        >
                          <span className="text-xs font-bold font-mono-tabular">{day}</span>
                          <span className="text-[10px] font-medium uppercase">{month}</span>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                            {ev.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5">
                            {ev.courtName} · {meta.shortLabel}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-[#A1A1AA]">
                          {ev.dateKey === todayKey ? 'Today' : formatDateKeyDisplay(ev.dateKey)}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-[#71717A] group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </SurfaceCard>
        </div>

        {/* Preserved Detailed Operational Workspace: Attention & Active Matters */}
        <SurfaceCard padding="none" className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B]">
            <SectionHeader
              title="Attention & Pending Review"
              subtitle="Unapproved drafts and matters marked Pending Filing"
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('studio')}
                  className="text-xs font-medium text-[#1677FF] dark:text-[#60A5FA] hover:underline"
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
            <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
              {pendingFilingMatters.slice(0, 3).map((matter) => (
                <div
                  key={`pending-${matter.id}`}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                      {matter.title}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA] flex flex-wrap items-center gap-x-2">
                      <ChamberBadge tone="warning" size="sm">
                        Pending Filing
                      </ChamberBadge>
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
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                      {draft.matterTitle}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA] flex flex-wrap items-center gap-x-2">
                      <ChamberBadge
                        tone={
                          draft.approvalStatus === 'AI Assisted (Unapproved)'
                            ? 'warning'
                            : 'neutral'
                        }
                        size="sm"
                      >
                        {draft.approvalStatus}
                      </ChamberBadge>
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
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B]">
            <SectionHeader
              title="Active Chamber Matters"
              subtitle={`${activeMatters.length} active or pending-filing records`}
              action={
                onOpenSearch ? (
                  <button
                    type="button"
                    onClick={() => onOpenSearch('matters')}
                    className="text-xs font-medium text-[#1677FF] dark:text-[#60A5FA] hover:underline"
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
            <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
              {activeMatters.slice(0, 6).map((matter) => (
                <div
                  key={matter.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#0A1628] dark:text-white truncate">
                      {matter.title}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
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
                  <div className="flex items-center gap-2.5 shrink-0">
                    <ChamberBadge
                      tone={matter.status === 'Pending Filing' ? 'warning' : 'info'}
                      size="sm"
                    >
                      {matter.status}
                    </ChamberBadge>
                    <ChamberButton
                      variant="secondary"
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
      </div>

      {/* Right Sidebar (4 cols on xl): Today's Overview + Quick Links + Quote Card + Quick Launcher + Recent Docs */}
      <div className="xl:col-span-4 space-y-5 min-w-0">
        {/* Today's Overview Card with Electric Blue Spline Chart */}
        <SurfaceCard padding="md" className="space-y-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#1677FF] dark:text-[#60A5FA] shrink-0" />
            <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white">
              Today&apos;s Overview
            </h2>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-slate-600 dark:text-[#A1A1AA]">
              <span className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-[#1677FF] dark:text-[#60A5FA]" />
                <span>Saved Drafts</span>
              </span>
              <span className="font-sans tabular-nums font-semibold text-[#0A1628] dark:text-white">
                {drafts.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-[#A1A1AA]">
              <span className="flex items-center gap-2">
                <Scale className="w-3.5 h-3.5 text-[#9333EA] dark:text-purple-400" />
                <span>Active Matters</span>
              </span>
              <span className="font-sans tabular-nums font-semibold text-[#0A1628] dark:text-white">
                {activeMatters.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-[#A1A1AA]">
              <span className="flex items-center gap-2">
                <CalendarDays className="w-3.5 h-3.5 text-[#16A34A] dark:text-emerald-400" />
                <span>Upcoming Hearings</span>
              </span>
              <span className="font-sans tabular-nums font-semibold text-[#0A1628] dark:text-white">
                {upcomingHearings.length}
              </span>
            </div>
          </div>

          <div className="pt-2">
            <svg
              viewBox="0 0 260 78"
              className="w-full h-20 overflow-visible"
              role="img"
              aria-label="Chamber 7-day drafting and matter activity sparkline"
            >
              <defs>
                <linearGradient id="chamberOverviewArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1677FF" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#1677FF" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              <line
                x1="0"
                y1="74"
                x2="260"
                y2="74"
                className="stroke-slate-200 dark:stroke-[#20232B]"
                strokeWidth="1"
              />
              {overviewChart.areaPath && (
                <path d={overviewChart.areaPath} fill="url(#chamberOverviewArea)" />
              )}
              {overviewChart.linePath && (
                <path
                  d={overviewChart.linePath}
                  fill="none"
                  stroke="#1677FF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              )}
              {overviewChart.lastPoint && (
                <>
                  <circle
                    cx={overviewChart.lastPoint.x}
                    cy={overviewChart.lastPoint.y}
                    r="5.5"
                    fill="#1677FF"
                    fillOpacity="0.28"
                  />
                  <circle
                    cx={overviewChart.lastPoint.x}
                    cy={overviewChart.lastPoint.y}
                    r="3"
                    fill="#60A5FA"
                    stroke="#FFFFFF"
                    strokeWidth="1"
                  />
                </>
              )}
            </svg>
          </div>
        </SurfaceCard>

        {/* Quick Links Card */}
        <SurfaceCard padding="md" className="space-y-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-slate-500 dark:text-[#A1A1AA] shrink-0" />
            <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white">Quick Links</h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
            {[
              { label: 'High Court Drafting Studio', section: 'studio' as NavSection },
              { label: 'District Courts (Hindi)', section: 'district_courts' as NavSection },
              { label: 'Master Template Library', section: 'templates' as NavSection },
              { label: 'Legal Knowledge Base', section: 'knowledge' as NavSection },
              { label: 'Billing & Client Accounts', section: 'billing' as NavSection },
            ].map((link) => (
              <button
                key={link.section}
                type="button"
                onClick={() => onNavigate(link.section)}
                className="w-full py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white transition-colors group"
              >
                <span className="truncate">{link.label}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 dark:text-[#71717A] group-hover:text-[#1677FF] dark:group-hover:text-[#60A5FA] shrink-0" />
              </button>
            ))}
          </div>
        </SurfaceCard>

        {/* Quotation Card: "Justice delayed is justice denied." */}
        <section
          aria-label="Judicial Maxim"
          className="relative overflow-hidden rounded-2xl border border-blue-200/80 dark:border-[#1677FF]/35 bg-gradient-to-br from-white via-blue-50/70 to-blue-100/75 dark:from-[#080808] dark:via-[#06112B] dark:to-[#040B1A] p-5 min-h-[168px] flex flex-col items-center justify-center text-center"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[40%] [mask-image:linear-gradient(to_top,black_35%,transparent)] [-webkit-mask-image:linear-gradient(to_top,black_35%,transparent)]"
          >
            <svg
              viewBox="0 0 320 64"
              preserveAspectRatio="none"
              className="w-full h-full text-[#1677FF]/18 dark:text-[#1677FF]/28"
              fill="currentColor"
            >
              <path d="M0 36 Q 80 8, 160 32 T 320 18 L 320 64 L 0 64 Z" opacity="0.6" />
              <path d="M0 48 Q 95 24, 195 44 T 320 30 L 320 64 L 0 64 Z" />
            </svg>
          </div>

          <div className="relative z-10 space-y-2.5">
            <div className="font-serif-legal text-2xl leading-none text-[#1E3A8A]/70 dark:text-[#60A5FA]/80">
              &ldquo;
            </div>
            <blockquote className="text-sm font-medium italic text-[#0A1628] dark:text-white leading-relaxed">
              Justice delayed is justice denied.
            </blockquote>
            <div className="pt-1 flex items-center justify-center gap-3">
              <span className="h-px w-8 bg-[#1E3A8A]/25 dark:bg-[#1677FF]/40" />
              <Scale className="w-5 h-5 text-[#1E40AF] dark:text-[#60A5FA]" />
              <span className="h-px w-8 bg-[#1E3A8A]/25 dark:bg-[#1677FF]/40" />
            </div>
          </div>
        </section>

        {/* Quick Petition Launcher (Preserved Workflow) */}
        <SurfaceCard padding="md">
          <SectionHeader
            title="Quick Petition Launcher"
            subtitle="Start a structured pleading in English or Hindi"
          />
          <form onSubmit={handleQuickLaunch} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Matter Title (Optional)
              </label>
              <ChamberInput
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="e.g., Ajay Singh vs. State of M.P."
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Proceeding Type
              </label>
              <ChamberSelect
                value={quickProceedingId}
                onChange={(e) => setQuickProceedingId(e.target.value)}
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
              </ChamberSelect>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Court / Forum
              </label>
              <ChamberSelect
                value={quickCourt}
                onChange={(e) => setQuickCourt(e.target.value)}
              >
                {MADHYA_PRADESH_COURTS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </ChamberSelect>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Drafting Language
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['English', 'Hindi'] as DraftLanguage[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setQuickLanguage(lang)}
                    className={`min-h-[38px] py-2 px-3 text-xs font-medium rounded-xl border transition-colors ${
                      quickLanguage === lang
                        ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-[#0A1628] dark:border-[#3B82F6]/50'
                        : 'bg-white dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-300 dark:border-[#20232B] hover:bg-slate-50 dark:hover:bg-[#101010]'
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
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B]">
            <SectionHeader
              title="Recent Documents"
              subtitle="Exported DOCX and PDF filings"
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('documents')}
                  className="text-xs font-medium text-[#1677FF] dark:text-[#60A5FA] hover:underline"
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
            <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
              {recentDocuments.map((doc) => (
                <div
                  key={doc.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                      {doc.fileName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5 tabular-nums">
                      {doc.format} · {doc.approvalStatus} · {formatChamberDate(doc.createdAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPreviewDocument(doc)}
                      title="Preview Document"
                      aria-label={`Preview ${doc.fileName}`}
                      className="p-2 text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-[#60A5FA] border border-slate-200 dark:border-[#20232B] rounded-xl"
                    >
                      <FileText className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadDoc(doc)}
                      title="Download File"
                      aria-label={`Download ${doc.fileName}`}
                      className="p-2 text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-[#60A5FA] border border-slate-200 dark:border-[#20232B] rounded-xl"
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
          <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B]">
            <SectionHeader
              title="Master Templates"
              subtitle={`${templates.length} approved chamber formats`}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('templates')}
                  className="text-xs font-medium text-[#1677FF] dark:text-[#60A5FA] hover:underline"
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
            <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
              {templates.slice(0, 3).map((tpl) => (
                <div key={tpl.id} className="px-5 py-3">
                  <div className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                    {tpl.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] mt-0.5 truncate">
                    {tpl.language} · {tpl.parts?.length || 3} parts · {tpl.formattingMeta.margins}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
};
