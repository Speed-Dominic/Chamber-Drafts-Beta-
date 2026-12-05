import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Award,
  BookOpen,
  Calendar as CalendarIcon,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Download,
  FilePlus2,
  FolderKanban,
  LayoutGrid,
  Lightbulb,
  List,
  ListChecks,
  Plus,
  RotateCcw,
  Route,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import {
  AccentStatCard,
  CHAMBER_DURATION,
  CHAMBER_EASE,
  ChamberBadge,
  ChamberButton,
  ChamberHeroBanner,
  ChamberInput,
  ChamberRevealSection,
  ChamberSelect,
  ChamberTable,
  ConfirmDialog,
  EmptyState,
  SectionHeader,
  StatusNotice,
  SurfaceCard,
} from '../../components/ui/ChamberPrimitives';
import type {
  DraftingNavigationTarget,
  WorkItem,
  WorkItemPriority,
  WorkItemStatus,
  WorkItemType,
  WorkplanFilterState,
  WorkplanTopTab,
  WorkplanViewMode,
} from '../types';
import {
  INITIAL_WORKPLAN_FILTERS,
  WORKPLAN_ALL_STATUSES,
  WORKPLAN_DISCLAIMER,
  WORKPLAN_ITEM_TYPES,
  WORKPLAN_PIPELINE_ORDER,
  WORKPLAN_PRIORITIES,
  WORKPLAN_STAGE_META,
  addDaysToDateKey,
  appendActivityLog,
  computeWorkItemProgress,
  createBlankWorkItem,
  createDemoWorkplanItems,
  exportWorkplanBackup,
  filterWorkItems,
  formatShortDate,
  getDaysUntil,
  getNextRelevantDate,
  getTodayKey,
  hasLimitationWarning,
  isItemOverdue,
  parseAndValidateWorkplanBackup,
} from '../utils';
import { CitationLibraryView } from './CitationLibraryView';
import { IdeaJourneyView } from './IdeaJourneyView';
import { LiquidContainerCard, MiniLiquidVessel } from './LiquidContainerCard';
import { WorkItemDetailModal } from './WorkItemDetailModal';
import { WorkplanNotificationsBell } from './WorkplanNotificationsBell';

interface WorkplanViewProps {
  items: WorkItem[];
  loading: boolean;
  defaultOwner: string;
  onSaveItem: (item: WorkItem) => Promise<void>;
  onReplaceAllItems: (items: WorkItem[]) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onOpenQuickCapture: () => void;
  onOpenDraftingChamber: (target: DraftingNavigationTarget) => void;
}

export const WorkplanView: React.FC<WorkplanViewProps> = ({
  items,
  loading,
  defaultOwner,
  onSaveItem,
  onReplaceAllItems,
  onDeleteItem,
  onOpenQuickCapture,
  onOpenDraftingChamber,
}) => {
  const [topTab, setTopTab] = useState<WorkplanTopTab>('workspace');
  const [viewMode, setViewMode] = useState<WorkplanViewMode>('containers');
  const [filters, setFilters] = useState<WorkplanFilterState>(INITIAL_WORKPLAN_FILTERS);
  const [onlyOverdueFilter, setOnlyOverdueFilter] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<WorkItem | null>(null);
  const [detailIsNew, setDetailIsNew] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<WorkItem | null>(null);
  const [undoDeletedItem, setUndoDeletedItem] = useState<WorkItem | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<{
    tone: 'info' | 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const todayKey = getTodayKey();

  // Summary metrics
  const stats = useMemo(() => {
    const total = items.length;
    const ideas = items.filter((i) => i.type === 'Idea' || i.status === 'Idea').length;
    const activeCases = items.filter(
      (i) =>
        (i.type === 'Existing Case' || i.type === 'Fresh Case') &&
        i.status !== 'Completed' &&
        i.status !== 'Archived'
    ).length;
    const freshToFile = items.filter(
      (i) =>
        i.type === 'Fresh Case' &&
        i.status !== 'Filed' &&
        i.status !== 'Hearing/Pending' &&
        i.status !== 'Completed' &&
        i.status !== 'Archived'
    ).length;
    const pendingApps = items.reduce(
      (sum, item) =>
        sum +
        (item.status === 'Completed' || item.status === 'Archived'
          ? 0
          : item.applications.filter((a) => a.status !== 'Filed').length),
      0
    );
    const completed = items.filter((i) => i.status === 'Completed').length;
    const overdue = items.filter((i) => isItemOverdue(i, todayKey)).length;
    const citationCount = items.reduce((sum, i) => sum + i.citations.length, 0);

    return {
      total,
      ideas,
      activeCases,
      freshToFile,
      pendingApps,
      completed,
      overdue,
      citationCount,
    };
  }, [items, todayKey]);

  // Dynamic filter dropdown options
  const courtOptions = useMemo(() => {
    const set = new Set<string>();
    for (const i of items) {
      const c = (i.court || i.freshPlanner?.forumCourt || '').trim();
      if (c) set.add(c);
    }
    return Array.from(set).sort();
  }, [items]);

  const tagOptions = useMemo(() => {
    const set = new Set<string>();
    for (const i of items) {
      for (const t of i.tags) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const base = filterWorkItems(items, filters);
    if (onlyOverdueFilter) {
      return base.filter((i) => isItemOverdue(i, todayKey));
    }
    return base;
  }, [items, filters, onlyOverdueFilter, todayKey]);

  // Today and This Week upcoming items (next 7 days + overdue)
  const upcomingThisWeek = useMemo(() => {
    const weekEnd = addDaysToDateKey(todayKey, 7);
    const rows: Array<{
      item: WorkItem;
      date: string;
      kind: string;
      daysLeft: number;
      limWarnLabel?: string;
    }> = [];

    for (const item of items) {
      if (item.status === 'Completed' || item.status === 'Archived') continue;
      const lim = hasLimitationWarning(item, todayKey);
      const next = getNextRelevantDate(item, todayKey);
      if (!next) continue;
      const diff = getDaysUntil(next.date, todayKey);
      if (diff === null) continue;
      if (next.date <= weekEnd || diff < 0) {
        rows.push({
          item,
          date: next.date,
          kind: next.kind,
          daysLeft: diff,
          limWarnLabel: lim.warn ? lim.label : undefined,
        });
      }
    }

    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [items, todayKey]);

  const completedAndArchivedItems = useMemo(
    () => items.filter((i) => i.status === 'Completed' || i.status === 'Archived'),
    [items]
  );

  const openExistingItem = (item: WorkItem) => {
    setDetailItem(item);
    setDetailIsNew(false);
    setDetailOpen(true);
  };

  const openNewItemModal = (presetType: WorkItemType = 'Idea') => {
    setDetailItem(
      createBlankWorkItem({
        type: presetType,
        status: presetType === 'Idea' ? 'Idea' : 'Under Study',
        owner: defaultOwner || 'Self',
      })
    );
    setDetailIsNew(true);
    setDetailOpen(true);
  };

  const handleAdvanceStage = async (item: WorkItem, nextStatus: WorkItemStatus) => {
    const updated: WorkItem = {
      ...item,
      status: nextStatus,
      completedAt:
        nextStatus === 'Completed' ? item.completedAt || todayKey : item.completedAt,
      updatedAt: new Date().toISOString(),
      activityLog: appendActivityLog(
        item.activityLog,
        `Moved stage from "${item.status}" to "${nextStatus}"`,
        'status'
      ),
    };
    await onSaveItem(updated);
  };

  const handleToggleCitationStudyStar = async (
    workItemId: string,
    citationId: string
  ) => {
    const target = items.find((i) => i.id === workItemId);
    if (!target) return;
    const updated: WorkItem = {
      ...target,
      citations: target.citations.map((c) =>
        c.id === citationId ? { ...c, forFurtherStudy: !c.forFurtherStudy } : c
      ),
      updatedAt: new Date().toISOString(),
    };
    await onSaveItem(updated);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const removed = deleteTarget;
    setDeleteTarget(null);
    setDetailOpen(false);
    await onDeleteItem(removed.id);
    setUndoDeletedItem(removed);
  };

  const handleUndoDelete = async () => {
    if (!undoDeletedItem) return;
    const restored = {
      ...undoDeletedItem,
      updatedAt: new Date().toISOString(),
      activityLog: appendActivityLog(
        undoDeletedItem.activityLog,
        'Restored item after deletion undo'
      ),
    };
    setUndoDeletedItem(null);
    await onSaveItem(restored);
    setFeedbackNotice({
      tone: 'success',
      message: `Restored "${restored.title}" to Chamber Workplan.`,
    });
  };

  const handleExportJson = () => {
    try {
      const json = exportWorkplanBackup(items);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chamber-workplan-backup-${todayKey}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedbackNotice({
        tone: 'success',
        message: `Exported ${items.length} workplan record${items.length === 1 ? '' : 's'} as JSON backup.`,
      });
    } catch {
      setFeedbackNotice({
        tone: 'error',
        message: 'Failed to export Chamber Workplan JSON backup.',
      });
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseAndValidateWorkplanBackup(text);
      const mergedMap = new Map<string, WorkItem>();
      for (const existing of items) mergedMap.set(existing.id, existing);
      for (const inc of imported) mergedMap.set(inc.id, inc);
      const merged = Array.from(mergedMap.values()).sort((a, b) =>
        (b.updatedAt || '').localeCompare(a.updatedAt || '')
      );
      await onReplaceAllItems(merged);
      setFeedbackNotice({
        tone: 'success',
        message: `Imported ${imported.length} workplan record${imported.length === 1 ? '' : 's'} cleanly into local storage.`,
      });
    } catch (err) {
      setFeedbackNotice({
        tone: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to parse Workplan JSON backup.',
      });
    }
  };

  const handleLoadDemoData = async () => {
    const demo = createDemoWorkplanItems();
    const existingIds = new Set(items.map((i) => i.id));
    const combined = [
      ...demo.filter((d) => !existingIds.has(d.id)),
      ...items,
    ];
    await onReplaceAllItems(combined);
    setFeedbackNotice({
      tone: 'info',
      message:
        'Loaded sample chamber matters (Fresh Writ, Sec. 528 BNSS, Idea, Research & Completed). Edit or delete them anytime.',
    });
  };

  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    filters.type !== 'All' ||
    filters.status !== 'All' ||
    filters.court !== 'All' ||
    filters.priority !== 'All' ||
    filters.tag !== 'All' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    onlyOverdueFilter;

  const resetFilters = () => {
    setFilters(INITIAL_WORKPLAN_FILTERS);
    setOnlyOverdueFilter(false);
  };

  // Calendar Grid Helpers
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateKey: string | null; dayNum?: number }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateKey: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(
        2,
        '0'
      )}`;
      cells.push({ dateKey, dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateKey: null });
    }
    return cells;
  }, [calendarMonth]);

  const calendarEventsByDate = useMemo(() => {
    const map = new Map<string, Array<{ item: WorkItem; label: string }>>();
    const pushEv = (dateKey: string | undefined, item: WorkItem, label: string) => {
      if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
      const list = map.get(dateKey) || [];
      list.push({ item, label });
      map.set(dateKey, list);
    };

    for (const item of filteredItems) {
      pushEv(item.dueDate, item, 'Due');
      pushEv(item.freshPlanner?.lastDateToFile, item, 'Limitation');
      pushEv(item.freshPlanner?.proposedFilingDate, item, 'Filing');
      for (const tr of item.trajectory) {
        if (tr.stage === 'Next Date' || tr.stage === 'Hearing') {
          pushEv(tr.date, item, tr.stage);
        }
      }
    }
    return map;
  }, [filteredItems]);

  return (
    <div className="space-y-5">
      {/* Hidden JSON Import input */}
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        onChange={(e) => void handleImportFile(e)}
        className="hidden"
      />

      {/* Hero Command Header */}
      <ChamberHeroBanner
        icon={FolderKanban}
        title="Chamber Workplan"
        subtitle="Command centre for legal ideas, fresh filings, active cases, citations & trajectory — stored locally on this device"
        contextChips={
          <>
            <span className="font-sans tabular-nums">
              {stats.total} total item{stats.total === 1 ? '' : 's'}
            </span>
            <span>·</span>
            <span className="font-sans tabular-nums">
              {stats.activeCases} active case{stats.activeCases === 1 ? '' : 's'}
            </span>
            <span>·</span>
            <span className="font-sans tabular-nums">
              {stats.citationCount} citation{stats.citationCount === 1 ? '' : 's'}
            </span>
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <WorkplanNotificationsBell items={items} onSelectItem={openExistingItem} />
            <ChamberButton
              variant="translucent"
              size="sm"
              onClick={handleExportJson}
              disabled={items.length === 0}
              title="Export all workplan records as JSON backup"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </ChamberButton>
            <ChamberButton
              variant="translucent"
              size="sm"
              onClick={() => importInputRef.current?.click()}
              title="Import Chamber Workplan JSON backup"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </ChamberButton>
            <ChamberButton
              variant="translucent"
              size="sm"
              onClick={onOpenQuickCapture}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Quick Idea</span>
            </ChamberButton>
            <ChamberButton
              variant="gold"
              size="sm"
              onClick={() => openNewItemModal('Fresh Case')}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Work Item</span>
            </ChamberButton>
          </div>
        }
      />

      {/* Required Legal Disclaimer */}
      <StatusNotice tone="info" message={WORKPLAN_DISCLAIMER} />

      {/* Undo Deletion Banner */}
      {undoDeletedItem && (
        <StatusNotice
          tone="warning"
          message={`Removed "${undoDeletedItem.title}" from Chamber Workplan.`}
          action={
            <ChamberButton
              variant="primary"
              size="sm"
              onClick={() => void handleUndoDelete()}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo Delete</span>
            </ChamberButton>
          }
          onDismiss={() => setUndoDeletedItem(null)}
        />
      )}

      {/* Operation Feedback Notice */}
      {feedbackNotice && (
        <StatusNotice
          tone={feedbackNotice.tone}
          message={feedbackNotice.message}
          onDismiss={() => setFeedbackNotice(null)}
        />
      )}

      {/* Top Sub-Navigation + Load Sample Data */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808]">
          {[
            { id: 'workspace' as const, label: 'Workplan Board', count: items.length },
            { id: 'citations' as const, label: 'Citation Library', count: stats.citationCount },
            {
              id: 'completed' as const,
              label: 'Completed Record',
              count: completedAndArchivedItems.length,
            },
          ].map((tab) => {
            const active = topTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTopTab(tab.id)}
                className={`relative px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'text-white'
                    : 'text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="workplan-top-tab-pill"
                    transition={{ duration: 0.22, ease: CHAMBER_EASE }}
                    className="absolute inset-0 rounded-xl bg-[#0A1628] dark:bg-[#1677FF] shadow-[0_0_0_1px_rgba(125,211,252,0.28)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
                <span
                  className={`relative z-10 font-sans tabular-nums text-[10px] px-1.5 py-0.5 rounded-full ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-[#14161D] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ChamberButton
            variant="secondary"
            size="sm"
            onClick={() => void handleLoadDemoData()}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#C59B43] dark:text-[#60A5FA]" />
            <span>Load sample data</span>
          </ChamberButton>
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
      {/* GLOBAL CITATION LIBRARY TAB */}
      {topTab === 'citations' && (
        <motion.div
          key="citations"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
        >
          <CitationLibraryView
            items={items}
            onSelectWorkItem={openExistingItem}
            onToggleStudyStar={(itemId, citId) =>
              void handleToggleCitationStudyStar(itemId, citId)
            }
          />
        </motion.div>
      )}

      {/* COMPLETED RECORD ARCHIVE TAB */}
      {topTab === 'completed' && (
        <motion.div
          key="completed"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
        >
        <SurfaceCard padding="md" className="space-y-4">
          <SectionHeader
            title="Completed & Archived Matters Record"
            subtitle="Gold-sealed completed work items, disposal dates, and outcome summaries"
          />

          {completedAndArchivedItems.length === 0 ? (
            <EmptyState
              icon={Award}
              title="No completed records yet"
              description="When a matter or work item reaches the Completed stage, its completion date and outcome notes appear here."
            />
          ) : (
            <div className="chamber-stagger grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {completedAndArchivedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openExistingItem(item)}
                  className="chamber-card-interactive text-left rounded-2xl border border-[#C59B43]/55 dark:border-[#1677FF]/55 bg-white dark:bg-[#080808] p-4 flex items-start gap-3.5"
                >
                  <MiniLiquidVessel progress={100} status={item.status} size="sm" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <ChamberBadge
                        tone={item.status === 'Completed' ? 'gold' : 'neutral'}
                      >
                        {item.status === 'Completed' ? (
                          <Award className="w-3 h-3" />
                        ) : (
                          <Archive className="w-3 h-3" />
                        )}
                        {item.status}
                      </ChamberBadge>
                      <span className="text-[11px] font-sans tabular-nums text-slate-500 dark:text-[#A1A1AA]">
                        {item.completedAt
                          ? `Completed ${formatShortDate(item.completedAt)}`
                          : formatShortDate(item.updatedAt)}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-[#0A1628] dark:text-white leading-snug">
                      {item.title}
                    </h4>
                    {item.outcomeNotes ? (
                      <p className="text-xs text-slate-600 dark:text-[#A1A1AA] line-clamp-2 leading-relaxed">
                        {item.outcomeNotes}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400 dark:text-[#71717A] italic">
                        Click to add outcome notes...
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </SurfaceCard>
        </motion.div>
      )}

      {/* MAIN WORKSPACE TAB */}
      {topTab === 'workspace' && (
        <motion.div
          key="workspace"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          className="space-y-5"
        >
          {/* 7 Summary KPI Cards */}
          <ChamberRevealSection>
          <div className="chamber-stagger grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3 items-stretch">
            <AccentStatCard
              tone="blue"
              icon={FolderKanban}
              label="Total Items"
              value={stats.total}
              active={!hasActiveFilters}
              onClick={resetFilters}
            />
            <AccentStatCard
              tone="amber"
              icon={Lightbulb}
              label="Ideas"
              value={stats.ideas}
              active={filters.type === 'Idea'}
              onClick={() => {
                setOnlyOverdueFilter(false);
                setFilters((f) => ({
                  ...INITIAL_WORKPLAN_FILTERS,
                  type: f.type === 'Idea' ? 'All' : 'Idea',
                }));
              }}
            />
            <AccentStatCard
              tone="green"
              icon={Scale}
              label="Active Cases"
              value={stats.activeCases}
              active={filters.type === 'Existing Case'}
              onClick={() => {
                setOnlyOverdueFilter(false);
                setFilters((f) => ({
                  ...INITIAL_WORKPLAN_FILTERS,
                  type: f.type === 'Existing Case' ? 'All' : 'Existing Case',
                }));
              }}
            />
            <AccentStatCard
              tone="purple"
              icon={FilePlus2}
              label="Fresh Cases to File"
              value={stats.freshToFile}
              active={filters.type === 'Fresh Case'}
              onClick={() => {
                setOnlyOverdueFilter(false);
                setFilters((f) => ({
                  ...INITIAL_WORKPLAN_FILTERS,
                  type: f.type === 'Fresh Case' ? 'All' : 'Fresh Case',
                }));
              }}
            />
            <AccentStatCard
              tone="blue"
              icon={ListChecks}
              label="Applications Pending"
              value={stats.pendingApps}
              delta="Checklist"
            />
            <AccentStatCard
              tone="green"
              icon={CheckCircle2}
              label="Completed"
              value={stats.completed}
              deltaTone="gold"
              delta="Sealed"
              active={filters.status === 'Completed'}
              onClick={() => {
                setOnlyOverdueFilter(false);
                setFilters((f) => ({
                  ...INITIAL_WORKPLAN_FILTERS,
                  status: f.status === 'Completed' ? 'All' : 'Completed',
                }));
              }}
            />
            <AccentStatCard
              tone="amber"
              icon={AlertTriangle}
              label="Overdue"
              value={stats.overdue}
              deltaTone={stats.overdue > 0 ? 'danger' : 'neutral'}
              delta={stats.overdue > 0 ? 'Urgent' : 'Clear'}
              active={onlyOverdueFilter}
              onClick={() => {
                setFilters(INITIAL_WORKPLAN_FILTERS);
                setOnlyOverdueFilter((v) => !v);
              }}
            />
          </div>
          </ChamberRevealSection>

          {/* Today and This Week Panel */}
          <SurfaceCard padding="md" className="space-y-3">
            <SectionHeader
              title="Today and This Week"
              subtitle="Upcoming deadlines, hearings, limitation cutoffs & proposed filing dates"
              action={
                <span className="text-xs text-slate-500 dark:text-[#A1A1AA] font-sans tabular-nums">
                  {upcomingThisWeek.length} item{upcomingThisWeek.length === 1 ? '' : 's'}
                </span>
              }
            />

            {upcomingThisWeek.length === 0 ? (
              <div className="text-xs text-slate-500 dark:text-[#A1A1AA] py-2 flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400 dark:text-[#71717A]" />
                <span>
                  No deadlines, hearings, or limitation dates falling due within the next 7 days.
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {upcomingThisWeek.slice(0, 6).map((row) => (
                  <button
                    key={`${row.item.id}-${row.date}`}
                    type="button"
                    onClick={() => openExistingItem(row.item)}
                    className={`text-left rounded-xl border p-3 transition-colors flex items-start justify-between gap-2.5 ${
                      row.daysLeft < 0
                        ? 'border-red-300 dark:border-red-500/45 bg-red-50/50 dark:bg-red-500/10'
                        : row.daysLeft === 0
                          ? 'border-amber-300 dark:border-amber-500/45 bg-amber-50/60 dark:bg-amber-500/10'
                          : 'border-slate-200 dark:border-[#20232B] bg-slate-50/60 dark:bg-[#0B0B0B] hover:border-[#0A1628]/40 dark:hover:border-[#1677FF]/50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                        {row.item.title}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-[#A1A1AA] truncate mt-0.5">
                        {row.kind} · {row.item.type}
                      </div>
                      {row.limWarnLabel && (
                        <div className="mt-1">
                          <ChamberBadge tone="warning" size="sm">
                            {row.limWarnLabel}
                          </ChamberBadge>
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[11px] font-sans tabular-nums font-semibold text-[#0A1628] dark:text-white">
                        {formatShortDate(row.date)}
                      </div>
                      <div
                        className={`text-[10px] font-sans tabular-nums font-medium ${
                          row.daysLeft < 0
                            ? 'text-red-600 dark:text-red-400'
                            : row.daysLeft === 0
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-slate-500 dark:text-[#A1A1AA]'
                        }`}
                      >
                        {row.daysLeft < 0
                          ? `${Math.abs(row.daysLeft)}d overdue`
                          : row.daysLeft === 0
                            ? 'Today'
                            : `In ${row.daysLeft}d`}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </SurfaceCard>

          {/* Search, Multi-Filter Bar & View Switcher Toggle */}
          <SurfaceCard padding="sm" className="space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'containers' as const, label: 'Containers', icon: LayoutGrid },
                  { id: 'kanban' as const, label: 'Kanban', icon: Columns3 },
                  { id: 'list' as const, label: 'List', icon: List },
                  { id: 'calendar' as const, label: 'Calendar', icon: CalendarIcon },
                  { id: 'journey' as const, label: 'Idea Journey', icon: Route },
                ].map((vm) => {
                  const Icon = vm.icon;
                  const active = viewMode === vm.id;
                  return (
                    <button
                      key={vm.id}
                      type="button"
                      onClick={() => setViewMode(vm.id)}
                      className={`h-[34px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors ${
                        active
                          ? 'bg-[#0A1628] text-white border-[#0A1628] dark:bg-[#1677FF] dark:border-[#1677FF]'
                          : 'bg-white dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:border-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{vm.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasActiveFilters && (
                  <ChamberButton variant="ghost" size="sm" onClick={resetFilters}>
                    Clear Filters
                  </ChamberButton>
                )}
                <span className="text-xs text-slate-500 dark:text-[#A1A1AA] font-sans tabular-nums">
                  Showing {filteredItems.length} of {items.length}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-2">
              <ChamberInput
                inputSize="sm"
                leftIcon={<Search className="w-3.5 h-3.5" />}
                value={filters.search}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, search: e.target.value }))
                }
                placeholder="Search title, notes, tag, citation..."
                containerClassName="sm:col-span-2"
              />

              <ChamberSelect
                selectSize="sm"
                value={filters.type}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    type: e.target.value as WorkItemType | 'All',
                  }))
                }
              >
                <option value="All">All Types</option>
                {WORKPLAN_ITEM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </ChamberSelect>

              <ChamberSelect
                selectSize="sm"
                value={filters.status}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    status: e.target.value as WorkItemStatus | 'All',
                  }))
                }
              >
                <option value="All">All Stages</option>
                {WORKPLAN_ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {WORKPLAN_STAGE_META[s].label}
                  </option>
                ))}
              </ChamberSelect>

              <ChamberSelect
                selectSize="sm"
                value={filters.priority}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    priority: e.target.value as WorkItemPriority | 'All',
                  }))
                }
              >
                <option value="All">All Priorities</option>
                {WORKPLAN_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </ChamberSelect>

              <ChamberSelect
                selectSize="sm"
                value={filters.court}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, court: e.target.value }))
                }
              >
                <option value="All">All Courts</option>
                {courtOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </ChamberSelect>

              <ChamberSelect
                selectSize="sm"
                value={filters.tag}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, tag: e.target.value }))
                }
              >
                <option value="All">All Tags</option>
                {tagOptions.map((tg) => (
                  <option key={tg} value={tg}>
                    {tg}
                  </option>
                ))}
              </ChamberSelect>

              <div className="grid grid-cols-2 gap-1.5">
                <ChamberInput
                  inputSize="sm"
                  type="date"
                  title="Date from"
                  aria-label="Date range start"
                  value={filters.dateFrom}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, dateFrom: e.target.value }))
                  }
                />
                <ChamberInput
                  inputSize="sm"
                  type="date"
                  title="Date to"
                  aria-label="Date range end"
                  value={filters.dateTo}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, dateTo: e.target.value }))
                  }
                />
              </div>
            </div>
          </SurfaceCard>

          {/* EMPTY STATE (Zero auto-seeded sample data; explicit demo button) */}
          {!loading && items.length === 0 && (
            <SurfaceCard>
              <EmptyState
                icon={FolderKanban}
                title="Your Chamber Workplan is empty"
                description="Capture legal ideas, plan fresh filings with limitation tracking, map active case trajectories, and track applications locally on this device."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <ChamberButton variant="gold" size="sm" onClick={onOpenQuickCapture}>
                      <Zap className="w-3.5 h-3.5" />
                      <span>Quick Capture Idea</span>
                    </ChamberButton>
                    <ChamberButton
                      variant="primary"
                      size="sm"
                      onClick={() => openNewItemModal('Fresh Case')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Work Item</span>
                    </ChamberButton>
                    <ChamberButton
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleLoadDemoData()}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#C59B43] dark:text-[#60A5FA]" />
                      <span>Load sample data</span>
                    </ChamberButton>
                  </div>
                }
              />
            </SurfaceCard>
          )}

          {/* FILTERED EMPTY STATE */}
          {items.length > 0 && filteredItems.length === 0 && (
            <SurfaceCard>
              <EmptyState
                icon={Search}
                title="No work items match current filters"
                description="Adjust or clear your search query, stage, court, tag, or date range filters."
                action={
                  <ChamberButton variant="secondary" size="sm" onClick={resetFilters}>
                    Clear All Filters
                  </ChamberButton>
                }
              />
            </SurfaceCard>
          )}

          {/* VIEW 1: CONTAINER BOARD */}
          {filteredItems.length > 0 && viewMode === 'containers' && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredItems.map((item) => (
                <LiquidContainerCard
                  key={item.id}
                  item={item}
                  onSelect={openExistingItem}
                />
              ))}
            </div>
          )}

          {/* VIEW 2: KANBAN BOARD */}
          {filteredItems.length > 0 && viewMode === 'kanban' && (
            <div className="overflow-x-auto pb-2">
              <div className="grid grid-cols-7 gap-3 min-w-[1180px] items-start">
                {WORKPLAN_PIPELINE_ORDER.map((stage, sIdx) => {
                  const meta = WORKPLAN_STAGE_META[stage];
                  const colItems = filteredItems.filter((i) => i.status === stage);
                  const nextStage =
                    sIdx < WORKPLAN_PIPELINE_ORDER.length - 1
                      ? WORKPLAN_PIPELINE_ORDER[sIdx + 1]
                      : null;

                  return (
                    <div
                      key={stage}
                      className="rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] p-3 space-y-2.5 min-h-[300px]"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-[#20232B]">
                        <ChamberBadge tone={meta.badgeTone}>{meta.shortLabel}</ChamberBadge>
                        <span className="text-xs font-sans tabular-nums text-slate-500 dark:text-[#A1A1AA]">
                          {colItems.length}
                        </span>
                      </div>

                      {colItems.length === 0 ? (
                        <div className="py-10 text-center text-[11px] text-slate-400 dark:text-[#71717A]">
                          No items
                        </div>
                      ) : (
                        colItems.map((item) => {
                          const prog = computeWorkItemProgress(item);
                          const overdue = isItemOverdue(item, todayKey);
                          const nextDate = getNextRelevantDate(item, todayKey);

                          return (
                            <div
                              key={item.id}
                              className={`rounded-xl border p-2.5 bg-slate-50/70 dark:bg-[#0B0B0B] space-y-2 ${
                                overdue
                                  ? 'border-red-400 dark:border-red-500/50'
                                  : 'border-slate-200/80 dark:border-[#20232B]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => openExistingItem(item)}
                                className="w-full text-left space-y-1"
                              >
                                <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 dark:text-[#71717A]">
                                  <span className="truncate">{item.type}</span>
                                  <span className="font-sans tabular-nums font-semibold">
                                    {prog}%
                                  </span>
                                </div>
                                <div className="text-xs font-semibold text-[#0A1628] dark:text-white line-clamp-2 leading-snug">
                                  {item.title}
                                </div>
                                {nextDate && (
                                  <div className="text-[10px] text-slate-500 dark:text-[#A1A1AA] font-sans tabular-nums flex items-center gap-1">
                                    <CalendarClock className="w-3 h-3" />
                                    <span>{formatShortDate(nextDate.date)}</span>
                                  </div>
                                )}
                              </button>

                              {nextStage && (
                                <button
                                  type="button"
                                  onClick={() => void handleAdvanceStage(item, nextStage)}
                                  className="w-full pt-1.5 border-t border-slate-200/70 dark:border-[#20232B] flex items-center justify-between text-[10px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                                >
                                  <span>Advance to {WORKPLAN_STAGE_META[nextStage].shortLabel}</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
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
          )}

          {/* VIEW 3: HIGH-DENSITY LIST VIEW */}
          {filteredItems.length > 0 && viewMode === 'list' && (
            <ChamberTable>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#20232B] bg-slate-50/80 dark:bg-[#0B0B0B] text-[11px] font-semibold text-slate-600 dark:text-[#A1A1AA]">
                    <th className="py-2.5 px-3.5">Work Item</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Stage</th>
                    <th className="py-2.5 px-3 text-right">Progress</th>
                    <th className="py-2.5 px-3">Next Date</th>
                    <th className="py-2.5 px-3">Owner</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                  {filteredItems.map((item) => {
                    const prog = computeWorkItemProgress(item);
                    const meta = WORKPLAN_STAGE_META[item.status];
                    const nextDate = getNextRelevantDate(item, todayKey);
                    const overdue = isItemOverdue(item, todayKey);

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-[#101010] transition-colors"
                      >
                        <td className="py-2.5 px-3.5 max-w-xs">
                          <button
                            type="button"
                            onClick={() => openExistingItem(item)}
                            className="text-left font-semibold text-[#0A1628] dark:text-white hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] block truncate max-w-full"
                          >
                            {item.title}
                          </button>
                          {(item.court || item.caseNumber) && (
                            <div className="text-[11px] text-slate-500 dark:text-[#71717A] truncate">
                              {item.caseNumber ? `${item.caseNumber} · ` : ''}
                              {item.court || ''}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {item.type}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <ChamberBadge tone={meta.badgeTone}>{meta.shortLabel}</ChamberBadge>
                            {overdue && <ChamberBadge tone="danger">Overdue</ChamberBadge>}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-sans tabular-nums font-semibold text-[#0A1628] dark:text-white">
                          {prog}%
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-sans tabular-nums text-slate-600 dark:text-[#A1A1AA]">
                          {nextDate ? `${nextDate.kind}: ${formatShortDate(nextDate.date)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600 dark:text-[#A1A1AA]">
                          {item.owner || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <ChamberButton
                              variant="ghost"
                              size="sm"
                              onClick={() => openExistingItem(item)}
                            >
                              Open
                            </ChamberButton>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              aria-label={`Delete ${item.title}`}
                              className="p-1.5 rounded-xl text-slate-400 hover:text-red-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ChamberTable>
          )}

          {/* VIEW 4: WORKPLAN CALENDAR VIEW */}
          {filteredItems.length > 0 && viewMode === 'calendar' && (
            <SurfaceCard padding="md" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                  {calendarMonth.toLocaleString('en-US', {
                    month: 'long',
                    year: 'numeric',
                  })}
                </h3>
                <div className="flex items-center gap-1.5">
                  <ChamberButton
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setCalendarMonth(
                        (d) => new Date(d.getFullYear(), d.getMonth() - 1, 1)
                      )
                    }
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </ChamberButton>
                  <ChamberButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const now = new Date();
                      setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                    }}
                  >
                    Today
                  </ChamberButton>
                  <ChamberButton
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setCalendarMonth(
                        (d) => new Date(d.getFullYear(), d.getMonth() + 1, 1)
                      )
                    }
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </ChamberButton>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-500 dark:text-[#A1A1AA]">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {calendarDays.map((cell, idx) => {
                  if (!cell.dateKey) {
                    return (
                      <div
                        key={`blank-${idx}`}
                        className="min-h-[86px] rounded-xl bg-slate-50/40 dark:bg-[#050505]/40 border border-slate-100 dark:border-[#20232B]/70"
                      />
                    );
                  }
                  const evs = calendarEventsByDate.get(cell.dateKey) || [];
                  const isToday = cell.dateKey === todayKey;

                  return (
                    <div
                      key={cell.dateKey}
                      className={`min-h-[86px] rounded-xl border p-1.5 flex flex-col gap-1 ${
                        isToday
                          ? 'border-[#1677FF] bg-blue-50/40 dark:bg-[#1677FF]/10'
                          : 'border-slate-200/80 dark:border-[#20232B] bg-white dark:bg-[#080808]'
                      }`}
                    >
                      <div
                        className={`text-[11px] font-sans tabular-nums font-semibold ${
                          isToday
                            ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                            : 'text-slate-600 dark:text-[#A1A1AA]'
                        }`}
                      >
                        {cell.dayNum}
                      </div>

                      <div className="space-y-1 overflow-y-auto max-h-[64px]">
                        {evs.map((ev, evIdx) => (
                          <button
                            key={`${ev.item.id}-${evIdx}`}
                            type="button"
                            onClick={() => openExistingItem(ev.item)}
                            className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] truncate font-medium ${
                              ev.label === 'Limitation'
                                ? 'bg-amber-100 text-amber-900 dark:bg-[#F59E0B]/20 dark:text-amber-200'
                                : 'bg-blue-50 text-[#1D4ED8] dark:bg-[#1677FF]/20 dark:text-[#60A5FA]'
                            }`}
                            title={`${ev.label}: ${ev.item.title}`}
                          >
                            {ev.label}: {ev.item.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </SurfaceCard>
          )}

          {/* VIEW 5: IDEA JOURNEY */}
          {filteredItems.length > 0 && viewMode === 'journey' && (
            <IdeaJourneyView
              items={filteredItems}
              onSelectItem={openExistingItem}
              onAdvanceStage={(it, nextSt) => void handleAdvanceStage(it, nextSt)}
            />
          )}
        </motion.div>
      )}
      </AnimatePresence>

      {/* Detail Modal */}
      <WorkItemDetailModal
        open={detailOpen}
        item={detailItem}
        isNew={detailIsNew}
        defaultOwner={defaultOwner}
        onClose={() => setDetailOpen(false)}
        onSave={(saved) => {
          void onSaveItem(saved);
          setFeedbackNotice({
            tone: 'success',
            message: `${detailIsNew ? 'Created' : 'Updated'} "${saved.title}".`,
          });
        }}
        onRequestDelete={(target) => setDeleteTarget(target)}
        onOpenDraftingChamber={(target) => {
          setDetailOpen(false);
          onOpenDraftingChamber(target);
        }}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Workplan Item?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}" from your local Chamber Workplan? You can undo immediately after deleting.`
            : ''
        }
        confirmLabel="Delete Item"
        tone="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
