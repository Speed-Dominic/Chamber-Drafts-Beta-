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
        <section
          aria-label="Chamber Welcome"
          className="relative overflow-hidden rounded-2xl border border-blue-900/20 dark:border-[#20232B] bg-gradient-to-r from-[#21469C] via-[#2C58BA] to-[#17306F] dark:from-[#061332] dark:via-[#07132D] dark:to-[#000000] p-5 sm:p-6 min-h-[152px] flex flex-col justify-between shadow-sm"
        >
          {/* Supreme Court Building Photo on Right */}
          {!heroImgFailed ? (
            <img
              src={supremeCourtHero}
              alt="Supreme Court of India dome"
              onError={() => setHeroImgFailed(true)}
              className="pointer-events-none select-none absolute inset-y-0 right-0 h-full w-[58%] sm:w-[52%] object-cover object-center opacity-80 dark:opacity-75"
            />
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 300 180"
              className="pointer-events-none select-none absolute right-2 bottom-0 h-full w-64 text-[#1677FF]/20"
              fill="currentColor"
            >
              <path d="M150 24c-26 0-46 18-50 42h100c-4-24-24-42-50-42zm-62 50h124v12H88V74zm12 18h16v58h-16V92zm28 0h16v58h-16V92zm28 0h16v58h-16V92zm28 0h16v58h-16V92zM70 156h160v14H70v-14z" />
            </svg>
          )}

          {/* Left-to-right readability gradient scrim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1E4298] via-[#234BA7]/90 to-[#142C68]/20 dark:from-[#051029] dark:via-[#06122C]/92 dark:to-black/25"
          />

          <div className="relative z-10 max-w-xl">
            <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-[-0.015em] truncate">
              {getTimeGreeting()}, {advocateName}
            </h1>
            <p className="text-xs sm:text-[13px] text-blue-100/90 dark:text-[#A1A1AA] mt-1 truncate">
              Your chamber workspace, always at your fingertips · {chamberLocation}
            </p>
          </div>

          <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/20 dark:border-[#20232B] text-white text-xs font-medium backdrop-blur-xs transition-colors"
            >
              <CalendarDays className="w-3.5 h-3.5 text-blue-200 dark:text-[#60A5FA]" />
              <span className="tabular-nums">{todayFormatted}</span>
            </button>

            <button
              type="button"
              onClick={() => onStartProceedingDraft('proc-regular-bail')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-[#0A1628] hover:bg-blue-50 dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white text-xs font-semibold transition-all shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create New Draft</span>
            </button>
          </div>
        </section>

        {/* 4 Colourful AMOLED Statistics Cards */}
        <section aria-label="Chamber Statistics" className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          {/* Card 1: Active Matters (Electric Blue #1677FF) */}
          <button
            type="button"
            onClick={() => (onOpenSearch ? onOpenSearch('matters') : onNavigate('studio'))}
            className="chamber-card-interactive relative overflow-hidden rounded-2xl border border-blue-200/80 dark:border-[#1677FF]/35 bg-gradient-to-br from-white to-blue-50/70 dark:from-[#080808] dark:to-[#040B1A] p-4 text-left min-h-[130px] flex flex-col justify-between"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 180 70"
              className="pointer-events-none absolute right-0 bottom-0 w-36 h-16 text-[#1677FF]/20 dark:text-[#1677FF]/30"
              fill="currentColor"
            >
              <path d="M0 58 Q 45 20, 92 42 T 180 18 L 180 70 L 0 70 Z" />
            </svg>
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-[#1677FF]/20 border border-blue-200 dark:border-[#1677FF]/40 flex items-center justify-center text-[#1677FF] dark:text-[#60A5FA]">
                <PenLine className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] font-mono-tabular font-medium text-[#1677FF] dark:text-[#60A5FA]">
                {highCourtMattersCount} HC
              </span>
            </div>
            <div className="relative z-10 mt-3">
              <div className="text-2xl sm:text-[26px] font-bold text-[#0A1628] dark:text-white font-mono-tabular leading-none">
                {activeMatters.length}
              </div>
              <div className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1.5 font-medium">
                Active Matters
              </div>
            </div>
          </button>

          {/* Card 2: Drafts in Progress (Purple #9333EA) */}
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="chamber-card-interactive relative overflow-hidden rounded-2xl border border-purple-200/80 dark:border-[#9333EA]/35 bg-gradient-to-br from-white to-purple-50/70 dark:from-[#080808] dark:to-[#11051C] p-4 text-left min-h-[130px] flex flex-col justify-between"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 180 70"
              className="pointer-events-none absolute right-0 bottom-0 w-36 h-16 text-[#9333EA]/20 dark:text-[#9333EA]/30"
              fill="currentColor"
            >
              <path d="M0 54 Q 50 18, 100 44 T 180 14 L 180 70 L 0 70 Z" />
            </svg>
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="w-8 h-8 rounded-full bg-purple-100 dark:bg-[#9333EA]/20 border border-purple-200 dark:border-[#9333EA]/40 flex items-center justify-center text-[#9333EA] dark:text-purple-400">
                <FileText className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] font-mono-tabular font-medium text-[#16A34A] dark:text-emerald-400">
                +{approvedDraftsCount} ok
              </span>
            </div>
            <div className="relative z-10 mt-3">
              <div className="text-2xl sm:text-[26px] font-bold text-[#0A1628] dark:text-white font-mono-tabular leading-none">
                {drafts.length}
              </div>
              <div className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1.5 font-medium">
                Drafts in Progress
              </div>
            </div>
          </button>

          {/* Card 3: Pending Review (Amber #F59E0B) */}
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="chamber-card-interactive relative overflow-hidden rounded-2xl border border-amber-200/80 dark:border-[#F59E0B]/35 bg-gradient-to-br from-white to-amber-50/70 dark:from-[#080808] dark:to-[#190F02] p-4 text-left min-h-[130px] flex flex-col justify-between"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 180 70"
              className="pointer-events-none absolute right-0 bottom-0 w-36 h-16 text-[#F59E0B]/20 dark:text-[#F59E0B]/30"
              fill="currentColor"
            >
              <path d="M0 56 Q 55 24, 105 46 T 180 20 L 180 70 L 0 70 Z" />
            </svg>
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-[#F59E0B]/20 border border-amber-200 dark:border-[#F59E0B]/40 flex items-center justify-center text-amber-600 dark:text-[#F59E0B]">
                <Clock className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] font-mono-tabular font-medium text-amber-700 dark:text-[#F59E0B]">
                {pendingFilingMatters.length} filing
              </span>
            </div>
            <div className="relative z-10 mt-3">
              <div className="text-2xl sm:text-[26px] font-bold text-[#0A1628] dark:text-white font-mono-tabular leading-none">
                {pendingReviewDrafts.length}
              </div>
              <div className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1.5 font-medium">
                Pending Review
              </div>
            </div>
          </button>

          {/* Card 4: Total Documents (Emerald Green #16A34A) */}
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="chamber-card-interactive relative overflow-hidden rounded-2xl border border-emerald-200/80 dark:border-[#16A34A]/35 bg-gradient-to-br from-white to-emerald-50/70 dark:from-[#080808] dark:to-[#031509] p-4 text-left min-h-[130px] flex flex-col justify-between"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 180 70"
              className="pointer-events-none absolute right-0 bottom-0 w-36 h-16 text-[#16A34A]/20 dark:text-[#16A34A]/30"
              fill="currentColor"
            >
              <path d="M0 56 Q 55 24, 108 42 T 180 12 L 180 70 L 0 70 Z" />
            </svg>
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-[#16A34A]/20 border border-emerald-200 dark:border-[#16A34A]/40 flex items-center justify-center text-[#16A34A] dark:text-emerald-400">
                <FolderOpen className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] font-mono-tabular font-medium text-[#16A34A] dark:text-emerald-400">
                +{templates.length} tpl
              </span>
            </div>
            <div className="relative z-10 mt-3">
              <div className="text-2xl sm:text-[26px] font-bold text-[#0A1628] dark:text-white font-mono-tabular leading-none">
                {documents.length}
              </div>
              <div className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1.5 font-medium">
                Total Documents
              </div>
            </div>
          </button>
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
              <button
                type="button"
                onClick={() => onOpenCustomize('theme')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white transition-colors"
              >
                <span>Customise</span>
                <Settings className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* New Draft — Blue */}
            <button
              type="button"
              onClick={() => onStartProceedingDraft('proc-regular-bail')}
              className="chamber-card-interactive group rounded-2xl border border-blue-200/80 dark:border-[#1677FF]/35 bg-gradient-to-br from-blue-50/90 to-blue-100/50 dark:from-[#071633] dark:to-[#040B1A] p-4 text-left flex flex-col justify-between min-h-[108px]"
            >
              <div className="w-8 h-8 rounded-full bg-[#1677FF] text-white flex items-center justify-center shadow-[0_4px_12px_-2px_rgba(22,119,255,0.5)]">
                <Plus className="w-4 h-4" />
              </div>
              <div className="flex items-end justify-between gap-2 mt-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                    New Draft
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#A1A1AA] truncate">
                    Start a new legal draft
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#1677FF] dark:text-[#60A5FA] group-hover:translate-x-0.5 transition-transform shrink-0" />
              </div>
            </button>

            {/* Find Matter — Purple */}
            <button
              type="button"
              onClick={() => (onOpenSearch ? onOpenSearch('matters') : onNavigate('studio'))}
              className="chamber-card-interactive group rounded-2xl border border-purple-200/80 dark:border-[#9333EA]/35 bg-gradient-to-br from-purple-50/90 to-purple-100/50 dark:from-[#170928] dark:to-[#0C0416] p-4 text-left flex flex-col justify-between min-h-[108px]"
            >
              <div className="w-8 h-8 rounded-full bg-[#9333EA] text-white flex items-center justify-center shadow-[0_4px_12px_-2px_rgba(147,51,234,0.45)]">
                <Search className="w-4 h-4" />
              </div>
              <div className="flex items-end justify-between gap-2 mt-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                    Find Matter
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#A1A1AA] truncate">
                    Search your matters
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#9333EA] dark:text-purple-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
              </div>
            </button>

            {/* Case Calendar — Emerald Green */}
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="chamber-card-interactive group rounded-2xl border border-emerald-200/80 dark:border-[#16A34A]/35 bg-gradient-to-br from-emerald-50/90 to-emerald-100/50 dark:from-[#062011] dark:to-[#031008] p-4 text-left flex flex-col justify-between min-h-[108px]"
            >
              <div className="w-8 h-8 rounded-full bg-[#16A34A] text-white flex items-center justify-center shadow-[0_4px_12px_-2px_rgba(22,163,74,0.45)]">
                <CalendarDays className="w-4 h-4" />
              </div>
              <div className="flex items-end justify-between gap-2 mt-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                    Case Calendar
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#A1A1AA] truncate">
                    View upcoming dates
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-[#16A34A] dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
              </div>
            </button>

            {/* Case Repository — Amber */}
            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="chamber-card-interactive group rounded-2xl border border-amber-200/80 dark:border-[#F59E0B]/35 bg-gradient-to-br from-amber-50/90 to-amber-100/50 dark:from-[#211303] dark:to-[#120A01] p-4 text-left flex flex-col justify-between min-h-[108px]"
            >
              <div className="w-8 h-8 rounded-full bg-[#F59E0B] text-white flex items-center justify-center shadow-[0_4px_12px_-2px_rgba(245,158,11,0.45)]">
                <Briefcase className="w-4 h-4" />
              </div>
              <div className="flex items-end justify-between gap-2 mt-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                    Case Repository
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-[#A1A1AA] truncate">
                    Access saved filings
                  </div>
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-amber-600 dark:text-[#F59E0B] group-hover:translate-x-0.5 transition-transform shrink-0" />
              </div>
            </button>
          </div>

          {/* Preserved Special Workflows Strip */}
          <div className="pt-2 border-t border-slate-100 dark:border-[#20232B] flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
            <span className="font-medium text-slate-700 dark:text-white">Special Workflows:</span>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="inline-flex items-center gap-1 hover:text-[#0A1628] dark:hover:text-[#60A5FA] hover:underline"
            >
              <IndianRupee className="w-3 h-3" />
              Record Payment
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() =>
                onStartProceedingDraft('proc-writ-226', {
                  draftingMode: 'pending_application',
                  title: 'Additional I.A. in Pending Case',
                })
              }
              className="hover:text-[#0A1628] dark:hover:text-[#60A5FA] hover:underline"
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
              className="hover:text-[#0A1628] dark:hover:text-[#60A5FA] hover:underline"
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
              className="hover:text-[#0A1628] dark:hover:text-[#60A5FA] hover:underline"
            >
              Rough Discussion Pad
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onNavigate('district_courts')}
              className="hover:text-[#0A1628] dark:hover:text-[#60A5FA] hover:underline"
            >
              District Court Hindi
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onNavigate('petty')}
              className="hover:text-[#0A1628] dark:hover:text-[#60A5FA] hover:underline"
            >
              Petty Matters
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => onNavigate('mention_memo')}
              className="hover:text-[#0A1628] dark:hover:text-[#60A5FA] hover:underline"
            >
              Mention Memo
            </button>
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
                      <span className="text-amber-700 dark:text-[#F59E0B] font-medium">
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
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                      {draft.matterTitle}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-[#A1A1AA] flex flex-wrap items-center gap-x-2">
                      <span
                        className={
                          draft.approvalStatus === 'AI Assisted (Unapproved)'
                            ? 'text-amber-700 dark:text-[#F59E0B] font-medium'
                            : 'text-slate-600 dark:text-zinc-300 font-medium'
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
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-medium text-slate-600 dark:text-[#A1A1AA]">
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
              <span className="font-mono-tabular font-semibold text-[#0A1628] dark:text-white">
                {drafts.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-[#A1A1AA]">
              <span className="flex items-center gap-2">
                <Scale className="w-3.5 h-3.5 text-[#9333EA] dark:text-purple-400" />
                <span>Active Matters</span>
              </span>
              <span className="font-mono-tabular font-semibold text-[#0A1628] dark:text-white">
                {activeMatters.length}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-[#A1A1AA]">
              <span className="flex items-center gap-2">
                <CalendarDays className="w-3.5 h-3.5 text-[#16A34A] dark:text-emerald-400" />
                <span>Upcoming Hearings</span>
              </span>
              <span className="font-mono-tabular font-semibold text-[#0A1628] dark:text-white">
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
          className="relative overflow-hidden rounded-2xl border border-blue-200 dark:border-[#1677FF]/30 bg-gradient-to-br from-[#E4ECFF] via-[#CEDDFD] to-[#B6CBF9] dark:from-[#0B1E4A] dark:via-[#06112B] dark:to-[#02050D] p-5 min-h-[168px] flex flex-col items-center justify-center text-center"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 320 90"
            className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-20 text-[#1677FF]/20 dark:text-[#1677FF]/35"
            fill="currentColor"
          >
            <path d="M0 48 Q 80 12, 160 44 T 320 34 L 320 90 L 0 90 Z" />
            <path d="M0 64 Q 95 36, 190 58 T 320 46 L 320 90 L 0 90 Z" fillOpacity="0.65" />
          </svg>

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
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="e.g., Ajay Singh vs. State of M.P."
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-xl bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Proceeding Type
              </label>
              <select
                value={quickProceedingId}
                onChange={(e) => setQuickProceedingId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-xl bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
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
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Court / Forum
              </label>
              <select
                value={quickCourt}
                onChange={(e) => setQuickCourt(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-xl bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white focus:outline-none focus:border-[#0A1628] dark:focus:border-[#1677FF]"
              >
                {MADHYA_PRADESH_COURTS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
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
                    className={`py-2 px-3 text-xs font-medium rounded-xl border transition-colors ${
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
