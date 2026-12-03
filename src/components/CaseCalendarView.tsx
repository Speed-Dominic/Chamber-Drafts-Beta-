import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Gavel,
  Landmark,
  List,
  Plus,
  Scale,
  Search,
} from 'lucide-react';
import type {
  CaseMatter,
  ChamberUser,
  MentionMemoRecord,
  NavSection,
} from '../types/legal';
import { fetchDistrictBootstrap } from '../districtCourts/districtApiClient';
import type { DistrictDraft } from '../districtCourts/types';
import { fetchPettyBootstrap } from '../petty/pettyApiClient';
import type { PettyDocument } from '../petty/types';
import {
  buildCalendarEvents,
  buildMonthGrid,
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_LIST,
  categorizeCaseCourt,
  formatDateKeyDisplay,
  formatDateKeyWeekday,
  getTodayDateKey,
  normalizeToDateKey,
  type CalendarCaseEvent,
  type CalendarCourtCategory,
} from '../utils/caseCalendar';
import {
  AccentStatCard,
  ChamberButton,
  ChamberHeroBanner,
  EmptyState,
  ModalShell,
  SectionHeader,
  StatusNotice,
  SurfaceCard,
} from './ui/ChamberPrimitives';

interface CaseCalendarViewProps {
  cases: CaseMatter[];
  mentionMemos: MentionMemoRecord[];
  currentUser?: ChamberUser | null;
  onSaveCase: (matter: CaseMatter) => Promise<void>;
  onOpenCaseInStudio: (matterId: string) => void;
  onNavigate: (section: NavSection) => void;
  onLogAudit: (
    action: string,
    category: 'Case' | 'Draft' | 'Document' | 'Template' | 'Cloud AI' | 'Security',
    details: string
  ) => Promise<void>;
}

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const HEARING_PURPOSE_PRESETS = [
  'Admission / Motion Hearing',
  'Bail Hearing',
  'Final Arguments',
  'Reply / Counter Affidavit',
  'Evidence / Cross-Examination',
  'Arguments on I.A. / Stay',
  'Compliance / Filing Defects',
  'Pronouncement of Orders',
];

export const CaseCalendarView: React.FC<CaseCalendarViewProps> = ({
  cases,
  mentionMemos,
  currentUser,
  onSaveCase,
  onOpenCaseInStudio,
  onNavigate,
  onLogAudit,
}) => {
  const todayKey = useMemo(() => getTodayDateKey(), []);
  const initialNow = useMemo(() => new Date(), []);

  const [viewYear, setViewYear] = useState<number>(initialNow.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialNow.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');
  const [activeCategory, setActiveCategory] = useState<CalendarCourtCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [includeHistoricalDates, setIncludeHistoricalDates] = useState(false);

  const [districtDrafts, setDistrictDrafts] = useState<DistrictDraft[]>([]);
  const [pettyDocs, setPettyDocs] = useState<PettyDocument[]>([]);
  const [secondaryLoaded, setSecondaryLoaded] = useState(false);

  // Schedule / Edit Hearing Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMatterId, setEditingMatterId] = useState<string>('');
  const [draftDate, setDraftDate] = useState<string>(todayKey);
  const [draftPurpose, setDraftPurpose] = useState<string>('');
  const [draftCourtRoom, setDraftCourtRoom] = useState<string>('');
  const [savingHearing, setSavingHearing] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([fetchDistrictBootstrap(), fetchPettyBootstrap()])
      .then(([districtRes, pettyRes]) => {
        if (!active) return;
        if (districtRes.status === 'fulfilled') {
          setDistrictDrafts(districtRes.value.drafts || []);
        }
        if (pettyRes.status === 'fulfilled') {
          setPettyDocs(pettyRes.value.documents || []);
        }
        setSecondaryLoaded(true);
      })
      .catch(() => {
        if (active) setSecondaryLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const allEvents = useMemo(
    () =>
      buildCalendarEvents({
        cases,
        mentionMemos,
        districtDrafts,
        pettyDocuments: pettyDocs,
        includeHistoricalDates,
      }),
    [cases, mentionMemos, districtDrafts, pettyDocs, includeHistoricalDates]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<CalendarCourtCategory, number> = {
      high_court: 0,
      district_trial: 0,
      tribunal_family: 0,
      mention_memo: 0,
      petty: 0,
    };
    for (const ev of allEvents) {
      counts[ev.category]++;
    }
    return counts;
  }, [allEvents]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEvents.filter((ev) => {
      if (activeCategory !== 'all' && ev.category !== activeCategory) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.subtitle.toLowerCase().includes(q) ||
        ev.courtName.toLowerCase().includes(q) ||
        (ev.caseNumber || '').toLowerCase().includes(q) ||
        (ev.courtRoomNo || '').toLowerCase().includes(q)
      );
    });
  }, [allEvents, activeCategory, searchQuery]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarCaseEvent[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.dateKey);
      if (list) list.push(ev);
      else map.set(ev.dateKey, [ev]);
    }
    return map;
  }, [filteredEvents]);

  const monthCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, todayKey),
    [viewYear, viewMonth, todayKey]
  );

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('en-IN', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const selectedDayEvents = useMemo(
    () => eventsByDate.get(selectedDateKey) || [],
    [eventsByDate, selectedDateKey]
  );

  const upcomingCount = useMemo(
    () => filteredEvents.filter((ev) => ev.dateKey >= todayKey).length,
    [filteredEvents, todayKey]
  );

  const todayEventsCount = useMemo(
    () => allEvents.filter((ev) => ev.dateKey === todayKey).length,
    [allEvents, todayKey]
  );

  const unscheduledMatters = useMemo(() => {
    return cases.filter(
      (c) =>
        (c.status === 'Active' || c.status === 'Pending Filing') &&
        !normalizeToDateKey(c.nextHearingDate)
    );
  }, [cases]);

  const editableCases = useMemo(() => {
    return cases.filter((c) => {
      if (c.canEdit !== undefined) return c.canEdit;
      if (!currentUser || currentUser.role === 'admin') return true;
      return !c.isProtectedExisting;
    });
  }, [cases, currentUser]);

  const groupedAgenda = useMemo(() => {
    const groups: Array<{ dateKey: string; events: CalendarCaseEvent[] }> = [];
    const byDate = new Map<string, CalendarCaseEvent[]>();
    for (const ev of filteredEvents) {
      const existing = byDate.get(ev.dateKey);
      if (existing) existing.push(ev);
      else byDate.set(ev.dateKey, [ev]);
    }
    for (const [dateKey, events] of Array.from(byDate.entries()).sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      groups.push({ dateKey, events });
    }
    return groups;
  }, [filteredEvents]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDateKey(todayKey);
  };

  const openScheduleModal = (opts?: { matterId?: string; prefillDate?: string }) => {
    const targetMatter =
      (opts?.matterId && cases.find((c) => c.id === opts.matterId)) ||
      editableCases[0] ||
      cases[0];

    setModalError(null);
    if (targetMatter) {
      setEditingMatterId(targetMatter.id);
      setDraftDate(
        opts?.prefillDate ||
          normalizeToDateKey(targetMatter.nextHearingDate) ||
          selectedDateKey ||
          todayKey
      );
      setDraftPurpose(targetMatter.nextHearingPurpose || '');
      setDraftCourtRoom(targetMatter.courtRoomNo || '');
    } else {
      setEditingMatterId('');
      setDraftDate(opts?.prefillDate || selectedDateKey || todayKey);
      setDraftPurpose('');
      setDraftCourtRoom('');
    }
    setModalOpen(true);
  };

  const handleSelectMatterInModal = (nextId: string) => {
    setEditingMatterId(nextId);
    const found = cases.find((c) => c.id === nextId);
    if (found) {
      const existingDate = normalizeToDateKey(found.nextHearingDate);
      if (existingDate) setDraftDate(existingDate);
      setDraftPurpose(found.nextHearingPurpose || '');
      setDraftCourtRoom(found.courtRoomNo || '');
    }
  };

  const selectedModalMatter = useMemo(
    () => cases.find((c) => c.id === editingMatterId) || null,
    [cases, editingMatterId]
  );

  const selectedModalMatterCanEdit = useMemo(() => {
    if (!selectedModalMatter) return false;
    if (selectedModalMatter.canEdit !== undefined) return selectedModalMatter.canEdit;
    if (!currentUser || currentUser.role === 'admin') return true;
    return !selectedModalMatter.isProtectedExisting;
  }, [selectedModalMatter, currentUser]);

  const handleSaveHearing = async (clearDate = false) => {
    if (!selectedModalMatter) return;
    if (!clearDate && !draftDate) {
      setModalError('Select a valid hearing date.');
      return;
    }
    setModalError(null);
    setSavingHearing(true);
    try {
      const updatedMatter: CaseMatter = {
        ...selectedModalMatter,
        nextHearingDate: clearDate ? '' : draftDate,
        nextHearingPurpose: clearDate ? '' : draftPurpose.trim(),
        courtRoomNo: clearDate ? '' : draftCourtRoom.trim(),
        updatedAt: new Date().toISOString(),
      };
      await onSaveCase(updatedMatter);
      await onLogAudit(
        clearDate ? 'Cleared Hearing Date' : 'Scheduled Case Hearing Date',
        'Case',
        clearDate
          ? `Removed listing date for "${updatedMatter.title}".`
          : `Listed "${updatedMatter.title}" (${updatedMatter.court}) on ${draftDate}${
              draftPurpose.trim() ? ` — ${draftPurpose.trim()}` : ''
            }.`
      );
      if (!clearDate && draftDate) {
        setSelectedDateKey(draftDate);
        const m = draftDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m) {
          setViewYear(Number(m[1]));
          setViewMonth(Number(m[2]) - 1);
        }
      }
      setBannerMessage(
        clearDate
          ? `Cleared scheduled date for "${updatedMatter.title}".`
          : `Scheduled "${updatedMatter.title}" for ${formatDateKeyDisplay(draftDate)}.`
      );
      setModalOpen(false);
    } catch (err: unknown) {
      setModalError(err instanceof Error ? err.message : 'Unable to save hearing date.');
    } finally {
      setSavingHearing(false);
    }
  };

  const handleOpenEvent = (ev: CalendarCaseEvent) => {
    if (ev.sourceType === 'case' && ev.matterId) {
      onOpenCaseInStudio(ev.matterId);
    } else if (ev.sourceType === 'mention_memo') {
      onNavigate('mention_memo');
    } else if (ev.sourceType === 'district_draft') {
      onNavigate('district_courts');
    } else if (ev.sourceType === 'petty_doc') {
      onNavigate('petty');
    }
  };

  return (
    <div className="space-y-5">
      {bannerMessage && (
        <StatusNotice
          tone="success"
          message={bannerMessage}
          onDismiss={() => setBannerMessage(null)}
        />
      )}

      {/* Home-Style Hero Banner */}
      <ChamberHeroBanner
        compact
        icon={CalendarDays}
        title="Chamber Cause List & Hearing Calendar"
        subtitle="Track High Court, District & Trial Courts, Family/MACT Tribunals, Mention Memos, and Petty listings."
        contextChips={
          <>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {todayEventsCount} listed today
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {upcomingCount} upcoming
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {unscheduledMatters.length} unscheduled
            </span>
          </>
        }
        actions={
          <>
            <div className="inline-flex items-center rounded-full border border-white/25 dark:border-[#20232B] bg-white/15 dark:bg-[#0B0B0B]/90 p-0.5 backdrop-blur-xs">
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="Previous month"
                className="p-1.5 rounded-full text-white/90 hover:bg-white/20 dark:hover:bg-[#101010] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 text-xs sm:text-sm font-semibold text-white min-w-[132px] text-center tabular-nums">
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label="Next month"
                className="p-1.5 rounded-full text-white/90 hover:bg-white/20 dark:hover:bg-[#101010] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={jumpToToday}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              Today
            </button>

            <button
              type="button"
              onClick={() => openScheduleModal({ prefillDate: selectedDateKey })}
              disabled={cases.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0A1628] hover:bg-blue-50 dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white text-xs font-semibold transition-all shadow-xs whitespace-nowrap disabled:opacity-50"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>Schedule Hearing</span>
            </button>
          </>
        }
      />

      {/* 4 Colourful Wave-Accented Court Category Cards */}
      <section aria-label="Court Listing Summary" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AccentStatCard
          tone="blue"
          icon={Scale}
          label="High Court Listings"
          value={categoryCounts.high_court}
          delta="HC"
          active={activeCategory === 'high_court'}
          onClick={() =>
            setActiveCategory((prev) => (prev === 'high_court' ? 'all' : 'high_court'))
          }
        />
        <AccentStatCard
          tone="amber"
          icon={Landmark}
          label="District & Trial Courts"
          value={categoryCounts.district_trial}
          delta="Trial"
          active={activeCategory === 'district_trial'}
          onClick={() =>
            setActiveCategory((prev) => (prev === 'district_trial' ? 'all' : 'district_trial'))
          }
        />
        <AccentStatCard
          tone="green"
          icon={Gavel}
          label="Family & MACT Tribunals"
          value={categoryCounts.tribunal_family}
          delta="Tribunal"
          active={activeCategory === 'tribunal_family'}
          onClick={() =>
            setActiveCategory((prev) => (prev === 'tribunal_family' ? 'all' : 'tribunal_family'))
          }
        />
        <AccentStatCard
          tone="purple"
          icon={CalendarDays}
          label="Mention Memos & Petty"
          value={categoryCounts.mention_memo + categoryCounts.petty}
          delta="Daily"
          active={activeCategory === 'mention_memo' || activeCategory === 'petty'}
          onClick={() =>
            setActiveCategory((prev) =>
              prev === 'mention_memo' ? 'petty' : prev === 'petty' ? 'all' : 'mention_memo'
            )
          }
        />
      </section>

      {/* Court Filter Legend, View Switcher & Search */}
      <SurfaceCard padding="sm" className="space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Court category filter">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all whitespace-nowrap ${
                activeCategory === 'all'
                  ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-[#0A1628] dark:border-[#1677FF]'
                  : 'bg-white dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <span>All Courts</span>
              <span className="font-mono-tabular opacity-80">{allEvents.length}</span>
            </button>

            {CALENDAR_CATEGORY_LIST.map((cat) => {
              const selected = activeCategory === cat.id;
              const count = categoryCounts[cat.id];
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(selected ? 'all' : cat.id)}
                  title={cat.description}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all whitespace-nowrap ${
                    selected
                      ? `${cat.surfaceClass} ${cat.textClass} ${cat.borderClass} ring-1 ring-current/25`
                      : 'bg-white dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:bg-slate-50 dark:hover:bg-[#101010]'
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${cat.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{cat.shortLabel}</span>
                  <span className="font-mono-tabular text-[11px] opacity-75">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                  viewMode === 'month'
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white shadow-xs'
                    : 'text-slate-600 dark:text-[#A1A1AA] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Month Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('agenda')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                  viewMode === 'agenda'
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white shadow-xs'
                    : 'text-slate-600 dark:text-[#A1A1AA] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Cause List</span>
              </button>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#A1A1AA] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeHistoricalDates}
                onChange={(e) => setIncludeHistoricalDates(e.target.checked)}
                className="rounded border-slate-300 dark:border-[#20232B] text-[#1677FF] focus:ring-[#1677FF]"
              />
              <span>Include chronology &amp; draft dates</span>
            </label>

            <div className="relative min-w-[210px] flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by party, case no., court..."
                className="w-full pl-9 pr-3.5 py-2 text-xs border border-slate-200 dark:border-[#20232B] rounded-full bg-slate-50 dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1677FF]"
              />
            </div>
          </div>
        </div>
      </SurfaceCard>

      {/* Main Content Workspace */}
      {viewMode === 'month' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Monthly Grid (8 cols) */}
          <SurfaceCard padding="none" className="xl:col-span-8 overflow-hidden">
            {/* Weekday Header Row */}
            <div className="grid grid-cols-7 bg-slate-50 dark:bg-[#080808] border-b border-slate-200 dark:border-[#20232B]">
              {WEEKDAY_HEADERS.map((dayName, idx) => (
                <div
                  key={dayName}
                  className={`py-2.5 px-2 text-center text-[11px] font-semibold uppercase tracking-wider ${
                    idx >= 5
                      ? 'text-slate-400 dark:text-[#71717A]'
                      : 'text-slate-600 dark:text-[#A1A1AA]'
                  }`}
                >
                  {dayName}
                </div>
              ))}
            </div>

            {/* Day Matrix */}
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-[#20232B]/70">
              {monthCells.map((cell) => {
                const dayEvents = eventsByDate.get(cell.dateKey) || [];
                const isSelected = cell.dateKey === selectedDateKey;
                const maxPreview = 3;
                const overflow = Math.max(0, dayEvents.length - maxPreview);

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDateKey(cell.dateKey)}
                    className={`min-h-[104px] sm:min-h-[118px] p-1.5 sm:p-2 text-left flex flex-col gap-1 transition-colors relative focus:z-10 ${
                      !cell.inCurrentMonth
                        ? 'bg-slate-50/60 dark:bg-black text-slate-400 dark:text-[#71717A]'
                        : 'bg-white dark:bg-[#080808] hover:bg-slate-50/80 dark:hover:bg-[#101010]'
                    } ${
                      isSelected
                        ? 'ring-2 ring-inset ring-[#C59B43] bg-amber-50/25 dark:bg-[#101010]'
                        : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-xs font-mono-tabular font-semibold ${
                          cell.isToday
                            ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white'
                            : cell.inCurrentMonth
                              ? 'text-slate-800 dark:text-white'
                              : 'text-slate-400 dark:text-[#71717A]'
                        }`}
                      >
                        {cell.dayOfMonth}
                      </span>

                      {dayEvents.length > 0 && (
                        <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-[#A1A1AA]">
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 w-full overflow-hidden">
                      {dayEvents.slice(0, maxPreview).map((ev) => {
                        const meta = CALENDAR_CATEGORIES[ev.category];
                        return (
                          <div
                            key={ev.id}
                            className={`flex items-center gap-1.5 px-1.5 py-1 rounded border text-[10.5px] leading-tight truncate ${meta.surfaceClass} ${meta.borderClass} ${meta.textClass}`}
                            title={`${meta.label}: ${ev.title}${ev.caseNumber ? ` (${ev.caseNumber})` : ''}`}
                          >
                            <span
                              className={`w-1 h-3 rounded-full shrink-0 ${meta.barClass}`}
                              aria-hidden="true"
                            />
                            <span className="truncate font-medium">
                              {ev.caseNumber || ev.title}
                            </span>
                          </div>
                        );
                      })}
                      {overflow > 0 && (
                        <div className="text-[10px] font-medium text-[#9A7020] dark:text-[#60A5FA] px-1 tabular-nums">
                          +{overflow} more
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </SurfaceCard>

          {/* Selected Day Cause List Inspector (4 cols) */}
          <div className="xl:col-span-4 space-y-5">
            <SurfaceCard padding="none" className="overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#9A7020] dark:text-[#60A5FA] uppercase tracking-wider tabular-nums">
                    {selectedDateKey === todayKey ? 'Today’s Cause List' : 'Selected Date'}
                  </div>
                  <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white mt-0.5">
                    {formatDateKeyWeekday(selectedDateKey)}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5 tabular-nums">
                    {selectedDayEvents.length} listed item(s)
                  </p>
                </div>
                <ChamberButton
                  variant="secondary"
                  size="sm"
                  onClick={() => openScheduleModal({ prefillDate: selectedDateKey })}
                  disabled={cases.length === 0}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </ChamberButton>
              </div>

              {selectedDayEvents.length === 0 ? (
                <EmptyState
                  compact
                  icon={CalendarIcon}
                  title="No matters listed on this date"
                  description="Schedule a High Court, District Court, Family/MACT hearing or enable historical draft dates."
                  action={
                    cases.length > 0 ? (
                      <ChamberButton
                        variant="primary"
                        size="sm"
                        onClick={() => openScheduleModal({ prefillDate: selectedDateKey })}
                      >
                        Schedule on {formatDateKeyDisplay(selectedDateKey)}
                      </ChamberButton>
                    ) : undefined
                  }
                />
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                  {selectedDayEvents.map((ev) => {
                    const meta = CALENDAR_CATEGORIES[ev.category];
                    return (
                      <div
                        key={ev.id}
                        className="p-4 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className={`text-[11px] font-semibold uppercase tracking-wide ${meta.textClass}`}>
                              {meta.label}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 dark:text-[#A1A1AA] tabular-nums shrink-0">
                            {ev.statusLabel}
                          </span>
                        </div>

                        <div>
                          <div className="text-[13.5px] font-semibold text-[#0A1628] dark:text-white leading-snug">
                            {ev.title}
                          </div>
                          <div className="mt-1 text-xs text-slate-600 dark:text-[#A1A1AA] leading-relaxed">
                            {ev.subtitle}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                            <span>{ev.courtName}</span>
                            {ev.caseNumber && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono-tabular font-medium text-slate-700 dark:text-[#A1A1AA]">
                                  {ev.caseNumber}
                                </span>
                              </>
                            )}
                            {ev.courtRoomNo && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium">{ev.courtRoomNo}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <ChamberButton
                            variant="secondary"
                            size="sm"
                            onClick={() => handleOpenEvent(ev)}
                          >
                            <span>
                              {ev.sourceType === 'case'
                                ? 'Open in Studio'
                                : ev.sourceType === 'mention_memo'
                                  ? 'Open Mention Memo'
                                  : ev.sourceType === 'district_draft'
                                    ? 'Open District Courts'
                                    : 'Open Petty'}
                            </span>
                            <ArrowRight className="w-3 h-3" />
                          </ChamberButton>
                          {ev.sourceType === 'case' && ev.matterId && (
                            <ChamberButton
                              variant="ghost"
                              size="sm"
                              onClick={() => openScheduleModal({ matterId: ev.matterId })}
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit Date</span>
                            </ChamberButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SurfaceCard>

            {/* Unscheduled Matters Quick-Assign Panel */}
            <SurfaceCard padding="none" className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#20232B]">
                <SectionHeader
                  title="Matters Without Hearing Date"
                  subtitle={`${unscheduledMatters.length} active or pending-filing matter(s)`}
                />
              </div>
              {unscheduledMatters.length === 0 ? (
                <div className="px-5 py-4 text-xs text-slate-500 dark:text-[#A1A1AA]">
                  All active chamber matters have a scheduled hearing date.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70 max-h-[280px] overflow-y-auto">
                  {unscheduledMatters.slice(0, 8).map((matter) => {
                    const cat = CALENDAR_CATEGORIES[categorizeCaseCourt(matter.court, matter.proceedingName)];
                    return (
                      <div
                        key={matter.id}
                        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${cat.dotClass}`}
                              aria-hidden="true"
                            />
                            <span className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                              {matter.title}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5 pl-4">
                            {cat.shortLabel} · {matter.proceedingName}
                          </div>
                        </div>
                        <ChamberButton
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            openScheduleModal({
                              matterId: matter.id,
                              prefillDate: selectedDateKey,
                            })
                          }
                        >
                          Assign Date
                        </ChamberButton>
                      </div>
                    );
                  })}
                </div>
              )}
            </SurfaceCard>
          </div>
        </div>
      ) : (
        /* Cause List / Agenda View */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <SurfaceCard padding="none" className="lg:col-span-8 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B]">
              <SectionHeader
                title="Chronological Cause List"
                subtitle={`${filteredEvents.length} categorized court & chamber listing(s)`}
              />
            </div>

            {groupedAgenda.length === 0 ? (
              <EmptyState
                icon={Gavel}
                title="No scheduled hearings match the active filters"
                description="Schedule a next hearing date for any High Court, District Court, or Family/MACT matter, or reset your category filter."
                action={
                  <ChamberButton
                    variant="primary"
                    size="sm"
                    onClick={() => openScheduleModal({ prefillDate: todayKey })}
                  >
                    Schedule First Hearing
                  </ChamberButton>
                }
              />
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-[#20232B]/70">
                {groupedAgenda.map((group) => {
                  const isPast = group.dateKey < todayKey;
                  const isToday = group.dateKey === todayKey;
                  return (
                    <div key={group.dateKey}>
                      <div className="px-5 py-2.5 bg-slate-50/90 dark:bg-[#080808] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-[#B4882E] dark:text-[#60A5FA]" />
                          <span className="text-xs font-semibold text-[#0A1628] dark:text-white">
                            {formatDateKeyWeekday(group.dateKey)}
                          </span>
                          {isToday && (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              · Today
                            </span>
                          )}
                          {isPast && (
                            <span className="text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                              · Past
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-[#A1A1AA]">
                          {group.events.length} listing(s)
                        </span>
                      </div>

                      <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                        {group.events.map((ev) => {
                          const meta = CALENDAR_CATEGORIES[ev.category];
                          return (
                            <div
                              key={ev.id}
                              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                            >
                              <div className="flex items-start gap-3 min-w-0">
                                <span
                                  className={`w-1 self-stretch rounded-full shrink-0 ${meta.barClass}`}
                                  aria-hidden="true"
                                />
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className={`text-[11px] font-semibold uppercase tracking-wide ${meta.textClass}`}>
                                      {meta.label}
                                    </span>
                                    {ev.caseNumber && (
                                      <>
                                        <span aria-hidden="true" className="text-slate-400">·</span>
                                        <span className="text-xs font-mono-tabular font-medium text-slate-700 dark:text-[#A1A1AA]">
                                          {ev.caseNumber}
                                        </span>
                                      </>
                                    )}
                                    {ev.courtRoomNo && (
                                      <>
                                        <span aria-hidden="true" className="text-slate-400">·</span>
                                        <span className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                                          {ev.courtRoomNo}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <div className="text-[13.5px] font-semibold text-[#0A1628] dark:text-white mt-0.5 truncate">
                                    {ev.title}
                                  </div>
                                  <div className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5 truncate">
                                    {ev.subtitle} · {ev.courtName}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 pl-4 sm:pl-0">
                                {ev.sourceType === 'case' && ev.matterId && (
                                  <ChamberButton
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => openScheduleModal({ matterId: ev.matterId })}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Reschedule</span>
                                  </ChamberButton>
                                )}
                                <ChamberButton
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => handleOpenEvent(ev)}
                                >
                                  <span>Open</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </ChamberButton>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SurfaceCard>

          <div className="lg:col-span-4 space-y-5">
            <SurfaceCard padding="md" className="space-y-3">
              <SectionHeader
                title="Court Color Categories"
                subtitle={
                  secondaryLoaded
                    ? 'High Court, District Courts, Tribunals & Petty matters'
                    : 'Loading District & Petty matters...'
                }
              />
              <div className="space-y-2 pt-1">
                {CALENDAR_CATEGORY_LIST.map((cat) => (
                  <div
                    key={cat.id}
                    className={`p-3 rounded-lg border flex items-start justify-between gap-3 ${cat.surfaceClass} ${cat.borderClass}`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${cat.dotClass}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className={`text-xs font-semibold ${cat.textClass}`}>
                          {cat.label}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-[#A1A1AA]/80 mt-0.5">
                          {cat.description}
                        </div>
                      </div>
                    </div>
                    <span className={`text-sm font-mono-tabular font-semibold ${cat.textClass}`}>
                      {categoryCounts[cat.id]}
                    </span>
                  </div>
                ))}
              </div>
            </SurfaceCard>
          </div>
        </div>
      )}

      {/* Schedule / Reschedule Hearing Date Modal */}
      <ModalShell
        open={modalOpen}
        onClose={() => (savingHearing ? undefined : setModalOpen(false))}
        title="Schedule or Update Hearing Date"
        subtitle="Set the next listing date, purpose, and courtroom for any editable chamber matter"
        footer={
          <>
            {selectedModalMatter && normalizeToDateKey(selectedModalMatter.nextHearingDate) && (
              <ChamberButton
                variant="ghost"
                size="sm"
                onClick={() => void handleSaveHearing(true)}
                disabled={savingHearing || !selectedModalMatterCanEdit}
                className="mr-auto text-red-700 dark:text-red-400"
              >
                Clear Date
              </ChamberButton>
            )}
            <ChamberButton
              variant="secondary"
              size="sm"
              onClick={() => setModalOpen(false)}
              disabled={savingHearing}
            >
              Cancel
            </ChamberButton>
            <ChamberButton
              variant="primary"
              size="sm"
              onClick={() => void handleSaveHearing(false)}
              disabled={savingHearing || !selectedModalMatter || !selectedModalMatterCanEdit}
            >
              {savingHearing ? 'Saving...' : 'Save Hearing Date'}
            </ChamberButton>
          </>
        }
      >
        <div className="space-y-4">
          {modalError && <StatusNotice tone="error" message={modalError} />}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
              Select Case Matter
            </label>
            <select
              value={editingMatterId}
              onChange={(e) => handleSelectMatterInModal(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43]"
            >
              {cases.map((c) => {
                const cat = CALENDAR_CATEGORIES[categorizeCaseCourt(c.court, c.proceedingName)];
                return (
                  <option key={c.id} value={c.id}>
                    [{cat.shortLabel}] {c.title} {c.caseNumber ? `(${c.caseNumber})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {selectedModalMatter && !selectedModalMatterCanEdit && (
            <StatusNotice
              tone="warning"
              message="This existing chamber case is protected for remote non-admin users and cannot be edited from this account."
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Next Hearing Date
              </label>
              <input
                type="date"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Court Room / Bench No. (Optional)
              </label>
              <input
                type="text"
                value={draftCourtRoom}
                onChange={(e) => setDraftCourtRoom(e.target.value)}
                placeholder="e.g., Court No. 5 / DB-I"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#C59B43]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
              Hearing Purpose / Stage
            </label>
            <input
              type="text"
              value={draftPurpose}
              onChange={(e) => setDraftPurpose(e.target.value)}
              placeholder="e.g., Admission & Stay, Final Arguments, Bail Hearing..."
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#C59B43]"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {HEARING_PURPOSE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDraftPurpose(preset)}
                  className={`px-2 py-1 rounded text-[11px] border transition-colors ${
                    draftPurpose === preset
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-[#0A1628] dark:border-[#1677FF]'
                      : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-600 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:border-[#C59B43]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>
      </ModalShell>
    </div>
  );
};
