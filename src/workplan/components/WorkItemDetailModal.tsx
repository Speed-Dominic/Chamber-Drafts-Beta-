import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  CheckSquare,
  Compass,
  ExternalLink,
  FilePlus2,
  GitCommitVertical,
  History,
  ListChecks,
  MessageSquarePlus,
  Plus,
  Scale,
  Star,
  Trash2,
} from 'lucide-react';
import {
  ChamberBadge,
  ChamberButton,
  ChamberInput,
  ChamberSelect,
  ChamberTextarea,
  EmptyState,
  ModalShell,
} from '../../components/ui/ChamberPrimitives';
import { MADHYA_PRADESH_COURTS } from '../../data/seedData';
import type {
  ApplicationChecklistItem,
  ApplicationChecklistStatus,
  CitationRef,
  DraftingNavigationTarget,
  FilingMode,
  TrajectoryEvent,
  TrajectoryEventStage,
  WorkItem,
  WorkItemPriority,
  WorkItemStatus,
  WorkItemType,
} from '../types';
import {
  APPLICATION_PRESETS,
  APPLICATION_STATUSES,
  WORKPLAN_ALL_STATUSES,
  WORKPLAN_ITEM_TYPES,
  WORKPLAN_PRIORITIES,
  WORKPLAN_STAGE_META,
  appendActivityLog,
  calculateLimitationDate,
  computeWorkItemProgress,
  createBlankWorkItem,
  createDefaultFreshPlanner,
  createId,
  formatShortDate,
  getTodayKey,
  hasLimitationWarning,
  isItemOverdue,
} from '../utils';
import { MiniLiquidVessel } from './LiquidContainerCard';

type DetailTab =
  | 'overview'
  | 'trajectory'
  | 'applications'
  | 'fresh'
  | 'citations'
  | 'history';

const TRAJECTORY_STAGES: TrajectoryEventStage[] = [
  'Filing',
  'Notice',
  'Hearing',
  'Order',
  'Adjournment',
  'Next Date',
  'Judgment',
  'Appeal',
  'Execution',
];

interface WorkItemDetailModalProps {
  open: boolean;
  item: WorkItem | null;
  isNew?: boolean;
  defaultOwner?: string;
  onClose: () => void;
  onSave: (item: WorkItem) => void;
  onRequestDelete?: (item: WorkItem) => void;
  onOpenDraftingChamber: (target: DraftingNavigationTarget) => void;
}

export const WorkItemDetailModal: React.FC<WorkItemDetailModalProps> = ({
  open,
  item,
  isNew = false,
  defaultOwner = 'Self',
  onClose,
  onSave,
  onRequestDelete,
  onOpenDraftingChamber,
}) => {
  const [draft, setDraft] = useState<WorkItem>(() =>
    item || createBlankWorkItem({ owner: defaultOwner })
  );
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [tagInput, setTagInput] = useState('');
  const [thoughtInput, setThoughtInput] = useState('');

  // Trajectory form
  const [evDate, setEvDate] = useState(getTodayKey());
  const [evStage, setEvStage] = useState<TrajectoryEventStage>('Hearing');
  const [evCourt, setEvCourt] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evNote, setEvNote] = useState('');

  // Custom application form
  const [appTitle, setAppTitle] = useState('');
  const [appProvision, setAppProvision] = useState('');
  const [appDue, setAppDue] = useState('');
  const [appTarget, setAppTarget] = useState<'studio' | 'district_courts' | 'petty'>('studio');

  // Fresh filing checklist custom step
  const [stepLabel, setStepLabel] = useState('');

  // Citation form
  const [citCaseName, setCitCaseName] = useState('');
  const [citRef, setCitRef] = useState('');
  const [citCourt, setCitCourt] = useState('Supreme Court of India');
  const [citYear, setCitYear] = useState('');
  const [citRatio, setCitRatio] = useState('');
  const [citLink, setCitLink] = useState('');
  const [citStudy, setCitStudy] = useState(false);

  useEffect(() => {
    if (open) {
      const base = item
        ? JSON.parse(JSON.stringify(item)) as WorkItem
        : createBlankWorkItem({ owner: defaultOwner });
      setDraft(base);
      setActiveTab('overview');
      setTagInput('');
      setThoughtInput('');
      setEvDate(getTodayKey());
      setEvCourt(base.court || '');
    }
  }, [open, item, defaultOwner]);

  if (!open) return null;

  const progress = computeWorkItemProgress(draft);
  const overdue = isItemOverdue(draft);
  const limWarn = hasLimitationWarning(draft);
  const stageMeta = WORKPLAN_STAGE_META[draft.status];

  const updateDraft = (
    updater: (prev: WorkItem) => WorkItem,
    logSummary?: string,
    field?: string
  ) => {
    setDraft((prev) => {
      const next = updater(prev);
      return {
        ...next,
        updatedAt: new Date().toISOString(),
        activityLog: logSummary
          ? appendActivityLog(next.activityLog, logSummary, field)
          : next.activityLog,
      };
    });
  };

  const handleStatusChange = (nextStatus: WorkItemStatus) => {
    updateDraft(
      (prev) => ({
        ...prev,
        status: nextStatus,
        completedAt:
          nextStatus === 'Completed'
            ? prev.completedAt || getTodayKey()
            : prev.completedAt,
      }),
      `Stage changed from "${draft.status}" to "${nextStatus}"`,
      'status'
    );
  };

  const handleTypeChange = (nextType: WorkItemType) => {
    updateDraft(
      (prev) => ({
        ...prev,
        type: nextType,
        freshPlanner:
          nextType === 'Fresh Case' && !prev.freshPlanner
            ? createDefaultFreshPlanner(prev.court)
            : prev.freshPlanner,
      }),
      `Changed item type to ${nextType}`,
      'type'
    );
  };

  const handleAddTag = () => {
    const cleaned = tagInput.trim();
    if (!cleaned || draft.tags.includes(cleaned)) return;
    updateDraft((prev) => ({ ...prev, tags: [...prev.tags, cleaned] }));
    setTagInput('');
  };

  const handleAppendThought = () => {
    const body = thoughtInput.trim();
    if (!body) return;
    updateDraft(
      (prev) => ({
        ...prev,
        thoughts: [
          {
            id: createId('th'),
            createdAt: new Date().toISOString(),
            author: draft.owner || defaultOwner || 'Advocate',
            body,
          },
          ...prev.thoughts,
        ],
      }),
      'Appended timestamped chamber thought',
      'thoughts'
    );
    setThoughtInput('');
  };

  const handleAddTrajectoryEvent = () => {
    if (!evDesc.trim()) return;
    const ev: TrajectoryEvent = {
      id: createId('tr'),
      date: evDate || getTodayKey(),
      stage: evStage,
      description: evDesc.trim(),
      courtOrBench: evCourt.trim() || undefined,
      note: evNote.trim() || undefined,
    };
    updateDraft(
      (prev) => ({
        ...prev,
        trajectory: [...prev.trajectory, ev].sort((a, b) =>
          (a.date || '').localeCompare(b.date || '')
        ),
      }),
      `Added trajectory event (${evStage} on ${ev.date})`,
      'trajectory'
    );
    setEvDesc('');
    setEvNote('');
  };

  const handleAddPresetApp = (presetId: string) => {
    const preset = APPLICATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const newApp: ApplicationChecklistItem = {
      id: createId('app'),
      title: preset.title,
      provision: preset.provision,
      status: 'Not Started',
      dueDate: draft.dueDate || '',
      proceedingTypeId: preset.proceedingTypeId,
      draftingTarget: preset.draftingTarget,
      draftingMode: preset.draftingMode,
    };
    updateDraft(
      (prev) => ({ ...prev, applications: [...prev.applications, newApp] }),
      `Added checklist document: ${preset.title}`,
      'applications'
    );
  };

  const handleAddCustomApp = () => {
    if (!appTitle.trim()) return;
    const newApp: ApplicationChecklistItem = {
      id: createId('app'),
      title: appTitle.trim(),
      provision: appProvision.trim() || undefined,
      status: 'Not Started',
      dueDate: appDue || undefined,
      proceedingTypeId:
        appTarget === 'studio' ? 'proc-misc-civil' : undefined,
      draftingTarget: appTarget,
      draftingMode: appTarget === 'studio' ? 'pending_application' : undefined,
    };
    updateDraft(
      (prev) => ({ ...prev, applications: [...prev.applications, newApp] }),
      `Added checklist application: ${newApp.title}`,
      'applications'
    );
    setAppTitle('');
    setAppProvision('');
    setAppDue('');
  };

  const handleAddCitation = () => {
    if (!citCaseName.trim() || !citRef.trim()) return;
    const newCit: CitationRef = {
      id: createId('cit'),
      caseName: citCaseName.trim(),
      citation: citRef.trim(),
      court: citCourt.trim() || 'Supreme Court of India',
      year: citYear.trim(),
      ratioProposition: citRatio.trim(),
      linkOrNote: citLink.trim() || undefined,
      forFurtherStudy: citStudy,
      createdAt: new Date().toISOString(),
    };
    updateDraft(
      (prev) => ({ ...prev, citations: [newCit, ...prev.citations] }),
      `Linked citation: ${newCit.caseName} (${newCit.citation})`,
      'citations'
    );
    setCitCaseName('');
    setCitRef('');
    setCitYear('');
    setCitRatio('');
    setCitLink('');
    setCitStudy(false);
  };

  const handleSave = () => {
    if (!draft.title.trim()) return;
    const cleaned: WorkItem = {
      ...draft,
      title: draft.title.trim(),
      updatedAt: new Date().toISOString(),
      activityLog: isNew
        ? draft.activityLog
        : appendActivityLog(draft.activityLog, 'Saved work item updates'),
    };
    onSave(cleaned);
    onClose();
  };

  const tabs: Array<{ id: DetailTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Overview & Thoughts', count: draft.thoughts.length },
    { id: 'trajectory', label: 'Case Trajectory', count: draft.trajectory.length },
    { id: 'applications', label: 'Applications Checklist', count: draft.applications.length },
    { id: 'fresh', label: 'Fresh Filing Planner' },
    { id: 'citations', label: 'Citations', count: draft.citations.length },
    { id: 'history', label: 'Outcome & Log', count: draft.activityLog.length },
  ];

  const fp = draft.freshPlanner;

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title={isNew ? 'New Chamber Work Item' : draft.title || 'Work Item Detail'}
      subtitle={`${draft.type} · ${stageMeta.label} (${progress}%)`}
      maxWidthClass="max-w-5xl"
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div>
            {!isNew && onRequestDelete && (
              <ChamberButton
                variant="danger"
                size="sm"
                onClick={() => onRequestDelete(draft)}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Item</span>
              </ChamberButton>
            )}
          </div>
          <div className="flex items-center gap-2">
            <ChamberButton variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </ChamberButton>
            <ChamberButton
              variant="gold"
              size="sm"
              disabled={!draft.title.trim()}
              onClick={handleSave}
            >
              <span>{isNew ? 'Create Work Item' : 'Save Changes'}</span>
            </ChamberButton>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Top Live Status + Vessel Banner */}
        <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] bg-slate-50/80 dark:bg-[#0B0B0B] p-4 flex flex-col sm:flex-row sm:items-center gap-4">
          <MiniLiquidVessel
            progress={progress}
            status={draft.status}
            overdue={overdue}
            size="md"
          />

          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <ChamberBadge tone={stageMeta.badgeTone} size="md">
                {stageMeta.isGoldSeal && <Award className="w-3.5 h-3.5" />}
                {stageMeta.label}
              </ChamberBadge>
              <span className="text-xs font-sans tabular-nums font-semibold text-[#0A1628] dark:text-white">
                {progress}% Progress
              </span>
              {overdue && (
                <ChamberBadge tone="danger" size="sm">
                  <AlertTriangle className="w-3 h-3" />
                  Overdue
                </ChamberBadge>
              )}
              {limWarn.warn && limWarn.label && (
                <ChamberBadge tone={limWarn.urgent ? 'danger' : 'warning'} size="sm">
                  {limWarn.label}
                </ChamberBadge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] mb-1">
                  Pipeline Stage
                </label>
                <ChamberSelect
                  selectSize="sm"
                  value={draft.status}
                  onChange={(e) => handleStatusChange(e.target.value as WorkItemStatus)}
                >
                  {WORKPLAN_ALL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {WORKPLAN_STAGE_META[st].label}
                    </option>
                  ))}
                </ChamberSelect>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] mb-1">
                  Item Type
                </label>
                <ChamberSelect
                  selectSize="sm"
                  value={draft.type}
                  onChange={(e) => handleTypeChange(e.target.value as WorkItemType)}
                >
                  {WORKPLAN_ITEM_TYPES.map((tp) => (
                    <option key={tp} value={tp}>
                      {tp === 'Fresh Case' ? 'Fresh Case (to be filed)' : tp}
                    </option>
                  ))}
                </ChamberSelect>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] mb-1">
                  Priority
                </label>
                <ChamberSelect
                  selectSize="sm"
                  value={draft.priority}
                  onChange={(e) =>
                    updateDraft((p) => ({
                      ...p,
                      priority: e.target.value as WorkItemPriority,
                    }))
                  }
                >
                  {WORKPLAN_PRIORITIES.map((pr) => (
                    <option key={pr} value={pr}>
                      {pr}
                    </option>
                  ))}
                </ChamberSelect>
              </div>
            </div>
          </div>
        </div>

        {/* Detail Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-[#20232B] pb-2.5">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#0A1628] text-white dark:bg-[#1677FF] dark:text-white'
                    : 'text-slate-600 dark:text-[#A1A1AA] hover:bg-slate-100 dark:hover:bg-[#101010]'
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span
                    className={`font-sans tabular-nums text-[10px] px-1.5 py-0.2 rounded-full ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/80 dark:bg-[#1A1D24] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* TAB 1: OVERVIEW & THOUGHTS */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Title <span className="text-red-500">*</span>
                </label>
                <ChamberInput
                  required
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="Enter case title, fresh filing name, task, or legal idea..."
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Owner (Junior / Associate)
                </label>
                <ChamberInput
                  inputSize="sm"
                  value={draft.owner}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, owner: e.target.value }))
                  }
                  placeholder="Self / Junior / Associate name"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Court / Forum
                </label>
                <ChamberInput
                  inputSize="sm"
                  list="workplan-mp-courts-list"
                  value={draft.court || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, court: e.target.value }))
                  }
                  placeholder="High Court of M.P. / Sessions / JMFC / District Court"
                />
                <datalist id="workplan-mp-courts-list">
                  {MADHYA_PRADESH_COURTS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Case Number (if registered)
                </label>
                <ChamberInput
                  inputSize="sm"
                  value={draft.caseNumber || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, caseNumber: e.target.value }))
                  }
                  placeholder="e.g., W.P. 18421 / 2026 or M.Cr.C. ..."
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                    Start Date
                  </label>
                  <ChamberInput
                    inputSize="sm"
                    type="date"
                    value={draft.startDate || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, startDate: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                    Due Date
                  </label>
                  <ChamberInput
                    inputSize="sm"
                    type="date"
                    value={draft.dueDate || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, dueDate: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                    Reminder
                  </label>
                  <ChamberInput
                    inputSize="sm"
                    type="date"
                    value={draft.reminderDate || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, reminderDate: e.target.value }))
                    }
                  />
                </div>
              </div>
            </div>

            {/* Tags editor */}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Tags
              </label>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                {draft.tags.map((tg) => (
                  <span
                    key={tg}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-[#14161D] text-xs text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#20232B]"
                  >
                    <span>{tg}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          tags: prev.tags.filter((x) => x !== tg),
                        }))
                      }
                      aria-label={`Remove tag ${tg}`}
                      className="text-slate-400 hover:text-red-500 text-xs"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-2 max-w-md">
                <ChamberInput
                  inputSize="sm"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder="Add tag (e.g., Writ Art. 226, Bail, Revenue)"
                />
                <ChamberButton variant="secondary" size="sm" onClick={handleAddTag}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </ChamberButton>
              </div>
            </div>

            {/* Free-flowing Notes */}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Structured Legal Notes &amp; Free-Flowing Reasoning
              </label>
              <ChamberTextarea
                rows={4}
                value={draft.notes}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="Write strategic framing, statutory points, evidentiary gaps, or opposing counsel submissions..."
              />
            </div>

            {/* Timestamped Appendable Thoughts */}
            <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] bg-slate-50/60 dark:bg-[#0B0B0B] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
                  <MessageSquarePlus className="w-4 h-4 text-[#1677FF]" />
                  <span>Timestamped Thoughts &amp; Chronological Reasoning</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-[#71717A] font-sans tabular-nums">
                  {draft.thoughts.length} entr{draft.thoughts.length === 1 ? 'y' : 'ies'}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <ChamberInput
                  inputSize="sm"
                  value={thoughtInput}
                  onChange={(e) => setThoughtInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAppendThought();
                    }
                  }}
                  placeholder="Append a new timestamped thought or observation..."
                  containerClassName="flex-1"
                />
                <ChamberButton
                  variant="primary"
                  size="sm"
                  onClick={handleAppendThought}
                  disabled={!thoughtInput.trim()}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Append Thought</span>
                </ChamberButton>
              </div>

              {draft.thoughts.length > 0 && (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {draft.thoughts.map((th) => (
                    <div
                      key={th.id}
                      className="rounded-xl border border-slate-200/80 dark:border-[#20232B] bg-white dark:bg-[#080808] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#71717A] mb-1">
                        <span>{th.author || 'Chamber Note'}</span>
                        <span className="font-sans tabular-nums">
                          {new Date(th.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {th.body}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: CASE TRAJECTORY */}
        {activeTab === 'trajectory' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-slate-50/70 dark:bg-[#0B0B0B] p-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Current Stage Summary
                </label>
                <ChamberInput
                  inputSize="sm"
                  value={draft.currentStageLabel || ''}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, currentStageLabel: e.target.value }))
                  }
                  placeholder="e.g., Notice issued · Interim relief continuing"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Next Expected Step
                </label>
                <ChamberInput
                  inputSize="sm"
                  value={draft.nextExpectedStep || ''}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, nextExpectedStep: e.target.value }))
                  }
                  placeholder="e.g., File Rejoinder & Synopsis before next hearing"
                />
              </div>
            </div>

            {/* Add Timeline Event */}
            <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] p-4 space-y-3">
              <div className="text-xs font-semibold text-[#0A1628] dark:text-white">
                Add Trajectory Event
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <ChamberInput
                  inputSize="sm"
                  type="date"
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                />
                <ChamberSelect
                  selectSize="sm"
                  value={evStage}
                  onChange={(e) => setEvStage(e.target.value as TrajectoryEventStage)}
                >
                  {TRAJECTORY_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </ChamberSelect>
                <ChamberInput
                  inputSize="sm"
                  value={evCourt}
                  onChange={(e) => setEvCourt(e.target.value)}
                  placeholder="Court / Bench (optional)"
                />
              </div>
              <ChamberInput
                inputSize="sm"
                value={evDesc}
                onChange={(e) => setEvDesc(e.target.value)}
                placeholder="Event description (e.g., Arguments heard; matter adjourned for State reply)"
              />
              <div className="flex flex-col sm:flex-row gap-2">
                <ChamberInput
                  inputSize="sm"
                  value={evNote}
                  onChange={(e) => setEvNote(e.target.value)}
                  placeholder="Attached procedural note or direction (optional)"
                  containerClassName="flex-1"
                />
                <ChamberButton
                  variant="primary"
                  size="sm"
                  onClick={handleAddTrajectoryEvent}
                  disabled={!evDesc.trim()}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Event</span>
                </ChamberButton>
              </div>
            </div>

            {/* Visual Vertical Timeline */}
            {draft.trajectory.length === 0 ? (
              <EmptyState
                compact
                icon={GitCommitVertical}
                title="No timeline events recorded"
                description="Log filing dates, notices, hearings, orders, adjournments, judgments, or appeals to view the full case trajectory."
              />
            ) : (
              <div className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-[#20232B]">
                {draft.trajectory.map((ev) => (
                  <div
                    key={ev.id}
                    className="relative rounded-xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] p-3.5"
                  >
                    <span className="absolute -left-[22px] top-4 w-3.5 h-3.5 rounded-full bg-[#1677FF] border-2 border-white dark:border-[#080808]" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ChamberBadge
                          tone={
                            ev.stage === 'Order' || ev.stage === 'Judgment'
                              ? 'gold'
                              : ev.stage === 'Next Date'
                                ? 'amber'
                                : 'blue'
                          }
                        >
                          {ev.stage}
                        </ChamberBadge>
                        <span className="text-xs font-sans tabular-nums font-semibold text-[#0A1628] dark:text-white">
                          {formatShortDate(ev.date)}
                        </span>
                        {ev.courtOrBench && (
                          <span className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                            · {ev.courtOrBench}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(
                            (p) => ({
                              ...p,
                              trajectory: p.trajectory.filter((x) => x.id !== ev.id),
                            }),
                            `Removed trajectory event (${ev.stage})`
                          )
                        }
                        aria-label="Remove event"
                        className="text-xs text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 mt-1.5 leading-relaxed">
                      {ev.description}
                    </p>
                    {ev.note && (
                      <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA] mt-1 bg-slate-50 dark:bg-[#0B0B0B] px-2.5 py-1.5 rounded-lg">
                        {ev.note}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: APPLICATIONS CHECKLIST */}
        {activeTab === 'applications' && (
          <div className="space-y-4">
            {/* Quick Preset Pills */}
            <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] bg-slate-50/70 dark:bg-[#0B0B0B] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-[#0A1628] dark:text-white">
                Quick-Add Common Chamber Applications &amp; Documents
              </div>
              <div className="flex flex-wrap gap-1.5">
                {APPLICATION_PRESETS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => handleAddPresetApp(pr.id)}
                    className="px-2.5 py-1 rounded-xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] hover:border-[#C59B43] dark:hover:border-[#1677FF] text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3 text-[#1677FF]" />
                    <span>{pr.title}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Application Input */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] mb-1">
                  Application / Document Title
                </label>
                <ChamberInput
                  inputSize="sm"
                  value={appTitle}
                  onChange={(e) => setAppTitle(e.target.value)}
                  placeholder="Custom I.A., Reply, Rejoinder..."
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] mb-1">
                  Provision / Note
                </label>
                <ChamberInput
                  inputSize="sm"
                  value={appProvision}
                  onChange={(e) => setAppProvision(e.target.value)}
                  placeholder="Sec. / Order / Rule"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] mb-1">
                  Due Date
                </label>
                <ChamberInput
                  inputSize="sm"
                  type="date"
                  value={appDue}
                  onChange={(e) => setAppDue(e.target.value)}
                />
              </div>
              <div className="sm:col-span-3 flex gap-2">
                <ChamberSelect
                  selectSize="sm"
                  value={appTarget}
                  onChange={(e) =>
                    setAppTarget(
                      e.target.value as 'studio' | 'district_courts' | 'petty'
                    )
                  }
                >
                  <option value="studio">HC Studio</option>
                  <option value="district_courts">District Courts</option>
                  <option value="petty">Petty Matter</option>
                </ChamberSelect>
                <ChamberButton
                  variant="primary"
                  size="sm"
                  onClick={handleAddCustomApp}
                  disabled={!appTitle.trim()}
                >
                  Add
                </ChamberButton>
              </div>
            </div>

            {/* Checklist Table */}
            {draft.applications.length === 0 ? (
              <EmptyState
                compact
                icon={ListChecks}
                title="No applications or documents queued yet"
                description="Use the quick presets above or add custom applications (Vakalatnama, O.39 R.1&2 CPC, Sec. 482/528, Stay, Condonation, Affidavit, Court Fee, Annexures)."
              />
            ) : (
              <div className="space-y-2">
                {draft.applications.map((app) => (
                  <div
                    key={app.id}
                    className="rounded-xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-[13px] font-semibold text-[#0A1628] dark:text-white">
                        {app.title}
                      </div>
                      {app.provision && (
                        <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] mt-0.5">
                          {app.provision}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <ChamberSelect
                        selectSize="sm"
                        className="w-34"
                        value={app.status}
                        onChange={(e) => {
                          const nextStatus = e.target.value as ApplicationChecklistStatus;
                          updateDraft(
                            (p) => ({
                              ...p,
                              applications: p.applications.map((row) =>
                                row.id === app.id ? { ...row, status: nextStatus } : row
                              ),
                            }),
                            `Updated "${app.title}" status to ${nextStatus}`,
                            'applications'
                          );
                        }}
                      >
                        {APPLICATION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </ChamberSelect>

                      <ChamberInput
                        inputSize="sm"
                        type="date"
                        className="w-36"
                        value={app.dueDate || ''}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            applications: p.applications.map((row) =>
                              row.id === app.id ? { ...row, dueDate: e.target.value } : row
                            ),
                          }))
                        }
                      />

                      <ChamberButton
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          onOpenDraftingChamber({
                            target: app.draftingTarget || 'studio',
                            proceedingTypeId: app.proceedingTypeId || 'proc-misc-civil',
                            court: draft.court || draft.freshPlanner?.forumCourt,
                            title: `${draft.title} — ${app.title}`,
                            draftingMode: app.draftingMode || 'pending_application',
                          })
                        }
                      >
                        <FilePlus2 className="w-3.5 h-3.5 text-[#1677FF]" />
                        <span>Open in Drafting Chamber</span>
                      </ChamberButton>

                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(
                            (p) => ({
                              ...p,
                              applications: p.applications.filter((r) => r.id !== app.id),
                            }),
                            `Removed checklist item: ${app.title}`
                          )
                        }
                        aria-label="Delete application item"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: FRESH CASE FILING PLANNER */}
        {activeTab === 'fresh' && (
          <div className="space-y-4">
            {!fp ? (
              <EmptyState
                compact
                icon={Compass}
                title="Fresh Case Filing Planner is optional for this item"
                description="Enable the Fresh Case Filing Planner to calculate limitation periods, court fees, filing mode, and step-by-step scrutiny checks."
                action={
                  <ChamberButton
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      updateDraft(
                        (p) => ({
                          ...p,
                          freshPlanner: createDefaultFreshPlanner(p.court),
                        }),
                        'Enabled Fresh Case Filing Planner'
                      )
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Enable Filing Planner</span>
                  </ChamberButton>
                }
              />
            ) : (
              <div className="space-y-4">
                {limWarn.warn && limWarn.label && (
                  <div className="rounded-xl border border-amber-300 dark:border-amber-500/45 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 flex items-center gap-2.5 text-xs text-amber-950 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="font-semibold">{limWarn.label}</span>
                    <span>— Verify statutory limitation and court fee payment urgently.</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      Forum / Court
                    </label>
                    <ChamberInput
                      inputSize="sm"
                      list="workplan-mp-courts-list"
                      value={fp.forumCourt}
                      onChange={(e) =>
                        setDraft((p) =>
                          p.freshPlanner
                            ? {
                                ...p,
                                freshPlanner: { ...p.freshPlanner, forumCourt: e.target.value },
                              }
                            : p
                        )
                      }
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      Jurisdiction Basis
                    </label>
                    <ChamberInput
                      inputSize="sm"
                      value={fp.jurisdictionBasis}
                      onChange={(e) =>
                        setDraft((p) =>
                          p.freshPlanner
                            ? {
                                ...p,
                                freshPlanner: {
                                  ...p.freshPlanner,
                                  jurisdictionBasis: e.target.value,
                                },
                              }
                            : p
                        )
                      }
                      placeholder="e.g., Art. 226 Territorial / Sec. 20 CPC / Sec. 19 Family Courts Act"
                    />
                  </div>
                </div>

                {/* Simple Limitation Calculator */}
                <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] bg-slate-50/75 dark:bg-[#0B0B0B] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-[#C59B43] dark:text-[#60A5FA]" />
                      <span>Limitation Period Calculator</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { label: '30d', val: 30, unit: 'days' as const },
                        { label: '60d', val: 60, unit: 'days' as const },
                        { label: '90d', val: 90, unit: 'days' as const },
                        { label: '1 yr', val: 1, unit: 'years' as const },
                        { label: '3 yrs', val: 3, unit: 'years' as const },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            const computed = fp.causeOfActionDate
                              ? calculateLimitationDate(
                                  fp.causeOfActionDate,
                                  preset.val,
                                  preset.unit
                                )
                              : fp.lastDateToFile;
                            setDraft((p) =>
                              p.freshPlanner
                                ? {
                                    ...p,
                                    freshPlanner: {
                                      ...p.freshPlanner,
                                      limitationValue: preset.val,
                                      limitationUnit: preset.unit,
                                      lastDateToFile: computed,
                                    },
                                  }
                                : p
                            );
                          }}
                          className="px-2 py-0.5 rounded-xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] text-[11px] font-sans tabular-nums hover:border-[#C59B43] dark:hover:border-[#1677FF]"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1">
                        Cause of Action / Order Date
                      </label>
                      <ChamberInput
                        inputSize="sm"
                        type="date"
                        value={fp.causeOfActionDate || ''}
                        onChange={(e) => {
                          const coa = e.target.value;
                          const computed = coa
                            ? calculateLimitationDate(
                                coa,
                                fp.limitationValue ?? 90,
                                fp.limitationUnit || 'days'
                              )
                            : '';
                          setDraft((p) =>
                            p.freshPlanner
                              ? {
                                  ...p,
                                  freshPlanner: {
                                    ...p.freshPlanner,
                                    causeOfActionDate: coa,
                                    lastDateToFile: computed || p.freshPlanner.lastDateToFile,
                                  },
                                }
                              : p
                          );
                        }}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1">
                        Period
                      </label>
                      <div className="flex gap-1.5">
                        <ChamberInput
                          inputSize="sm"
                          type="number"
                          min={0}
                          value={fp.limitationValue ?? 90}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            const computed = fp.causeOfActionDate
                              ? calculateLimitationDate(
                                  fp.causeOfActionDate,
                                  val,
                                  fp.limitationUnit || 'days'
                                )
                              : fp.lastDateToFile;
                            setDraft((p) =>
                              p.freshPlanner
                                ? {
                                    ...p,
                                    freshPlanner: {
                                      ...p.freshPlanner,
                                      limitationValue: val,
                                      lastDateToFile: computed,
                                    },
                                  }
                                : p
                            );
                          }}
                        />
                        <ChamberSelect
                          selectSize="sm"
                          value={fp.limitationUnit || 'days'}
                          onChange={(e) => {
                            const unit = e.target.value as 'days' | 'months' | 'years';
                            const computed = fp.causeOfActionDate
                              ? calculateLimitationDate(
                                  fp.causeOfActionDate,
                                  fp.limitationValue ?? 90,
                                  unit
                                )
                              : fp.lastDateToFile;
                            setDraft((p) =>
                              p.freshPlanner
                                ? {
                                    ...p,
                                    freshPlanner: {
                                      ...p.freshPlanner,
                                      limitationUnit: unit,
                                      lastDateToFile: computed,
                                    },
                                  }
                                : p
                            );
                          }}
                        >
                          <option value="days">Days</option>
                          <option value="months">Months</option>
                          <option value="years">Years</option>
                        </ChamberSelect>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1">
                        Last Date to File
                      </label>
                      <ChamberInput
                        inputSize="sm"
                        type="date"
                        value={fp.lastDateToFile || ''}
                        onChange={(e) =>
                          setDraft((p) =>
                            p.freshPlanner
                              ? {
                                  ...p,
                                  freshPlanner: {
                                    ...p.freshPlanner,
                                    lastDateToFile: e.target.value,
                                  },
                                }
                              : p
                          )
                        }
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1">
                        Proposed Filing Date
                      </label>
                      <ChamberInput
                        inputSize="sm"
                        type="date"
                        value={fp.proposedFilingDate || ''}
                        onChange={(e) =>
                          setDraft((p) =>
                            p.freshPlanner
                              ? {
                                  ...p,
                                  freshPlanner: {
                                    ...p.freshPlanner,
                                    proposedFilingDate: e.target.value,
                                  },
                                }
                              : p
                          )
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      Court Fee Estimate
                    </label>
                    <ChamberInput
                      inputSize="sm"
                      value={fp.courtFee || ''}
                      onChange={(e) =>
                        setDraft((p) =>
                          p.freshPlanner
                            ? {
                                ...p,
                                freshPlanner: { ...p.freshPlanner, courtFee: e.target.value },
                              }
                            : p
                        )
                      }
                      placeholder="e.g., Rs. 1,250 e-Challan"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      Mode of Filing
                    </label>
                    <ChamberSelect
                      selectSize="sm"
                      value={fp.filingMode}
                      onChange={(e) =>
                        setDraft((p) =>
                          p.freshPlanner
                            ? {
                                ...p,
                                freshPlanner: {
                                  ...p.freshPlanner,
                                  filingMode: e.target.value as FilingMode,
                                },
                              }
                            : p
                        )
                      }
                    >
                      <option value="e-Filing">e-Filing (CIS / HC Portal)</option>
                      <option value="Physical">Physical Counter Filing</option>
                      <option value="Hybrid">Hybrid (e-Filing + Hard Copy)</option>
                    </ChamberSelect>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      Documents Required
                    </label>
                    <ChamberInput
                      inputSize="sm"
                      value={fp.documentsRequired}
                      onChange={(e) =>
                        setDraft((p) =>
                          p.freshPlanner
                            ? {
                                ...p,
                                freshPlanner: {
                                  ...p.freshPlanner,
                                  documentsRequired: e.target.value,
                                },
                              }
                            : p
                        )
                      }
                      placeholder="Certified order, Vakalatnama, ID proof..."
                    />
                  </div>
                </div>

                {/* How and When to File + Interactive Checklist */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      How and When to File (Filing Strategy &amp; Sequence)
                    </label>
                    <ChamberTextarea
                      rows={6}
                      value={fp.howWhenNotes}
                      onChange={(e) =>
                        setDraft((p) =>
                          p.freshPlanner
                            ? {
                                ...p,
                                freshPlanner: {
                                  ...p.freshPlanner,
                                  howWhenNotes: e.target.value,
                                },
                              }
                            : p
                        )
                      }
                      placeholder="Step-by-step filing sequence, bench mentioning plan, urgent listing notes..."
                    />
                  </div>

                  <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
                      <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Step-by-Step Filing Checklist</span>
                    </div>

                    <div className="space-y-1.5">
                      {fp.filingChecklist.map((step) => (
                        <label
                          key={step.id}
                          className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer py-1"
                        >
                          <input
                            type="checkbox"
                            checked={step.done}
                            onChange={() =>
                              setDraft((p) =>
                                p.freshPlanner
                                  ? {
                                      ...p,
                                      freshPlanner: {
                                        ...p.freshPlanner,
                                        filingChecklist: p.freshPlanner.filingChecklist.map((s) =>
                                          s.id === step.id ? { ...s, done: !s.done } : s
                                        ),
                                      },
                                    }
                                  : p
                              )
                            }
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <span className={step.done ? 'line-through opacity-65' : ''}>
                            {step.label}
                          </span>
                        </label>
                      ))}
                    </div>

                    <div className="flex gap-2 pt-1">
                      <ChamberInput
                        inputSize="sm"
                        value={stepLabel}
                        onChange={(e) => setStepLabel(e.target.value)}
                        placeholder="Add custom filing step..."
                      />
                      <ChamberButton
                        variant="secondary"
                        size="sm"
                        disabled={!stepLabel.trim()}
                        onClick={() => {
                          if (!stepLabel.trim()) return;
                          setDraft((p) =>
                            p.freshPlanner
                              ? {
                                  ...p,
                                  freshPlanner: {
                                    ...p.freshPlanner,
                                    filingChecklist: [
                                      ...p.freshPlanner.filingChecklist,
                                      {
                                        id: createId('fstep'),
                                        label: stepLabel.trim(),
                                        done: false,
                                      },
                                    ],
                                  },
                                }
                              : p
                          );
                          setStepLabel('');
                        }}
                      >
                        Add
                      </ChamberButton>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: CITATIONS & REFERENCES */}
        {activeTab === 'citations' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] bg-slate-50/75 dark:bg-[#0B0B0B] p-4 space-y-3">
              <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-[#C59B43] dark:text-[#60A5FA]" />
                <span>Add Case Citation / Judgment Authority</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <ChamberInput
                  inputSize="sm"
                  value={citCaseName}
                  onChange={(e) => setCitCaseName(e.target.value)}
                  placeholder="Case Name (e.g., Bhajan Lal vs. State)"
                />
                <ChamberInput
                  inputSize="sm"
                  value={citRef}
                  onChange={(e) => setCitRef(e.target.value)}
                  placeholder="Citation (AIR / SCC / MP LJ)"
                />
                <ChamberInput
                  inputSize="sm"
                  value={citCourt}
                  onChange={(e) => setCitCourt(e.target.value)}
                  placeholder="Court (SC / MP HC)"
                />
                <ChamberInput
                  inputSize="sm"
                  value={citYear}
                  onChange={(e) => setCitYear(e.target.value)}
                  placeholder="Year (e.g., 2024)"
                />
              </div>

              <ChamberTextarea
                rows={2}
                value={citRatio}
                onChange={(e) => setCitRatio(e.target.value)}
                placeholder="Short ratio / proposition of law laid down..."
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
                  <ChamberInput
                    inputSize="sm"
                    value={citLink}
                    onChange={(e) => setCitLink(e.target.value)}
                    placeholder="Paragraph note or URL (optional)"
                    containerClassName="flex-1 min-w-[200px]"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={citStudy}
                      onChange={(e) => setCitStudy(e.target.checked)}
                    />
                    <Star className="w-3.5 h-3.5 text-amber-500" />
                    <span>For further study</span>
                  </label>
                </div>

                <ChamberButton
                  variant="primary"
                  size="sm"
                  onClick={handleAddCitation}
                  disabled={!citCaseName.trim() || !citRef.trim()}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Citation</span>
                </ChamberButton>
              </div>
            </div>

            {draft.citations.length === 0 ? (
              <EmptyState
                compact
                icon={BookOpen}
                title="No citations attached yet"
                description="All citations added here automatically sync into the global Chamber Citation Library."
              />
            ) : (
              <div className="space-y-2.5">
                {draft.citations.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs sm:text-[13px] font-semibold text-[#0A1628] dark:text-white">
                          {c.caseName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5">
                          <span className="font-mono-tabular font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                            {c.citation}
                          </span>{' '}
                          · {c.court} {c.year ? `(${c.year})` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft((p) => ({
                              ...p,
                              citations: p.citations.map((row) =>
                                row.id === c.id
                                  ? { ...row, forFurtherStudy: !row.forFurtherStudy }
                                  : row
                              ),
                            }))
                          }
                          className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#101010]"
                          title="Toggle for further study"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              c.forFurtherStudy
                                ? 'fill-amber-500 text-amber-500'
                                : 'text-slate-400'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateDraft(
                              (p) => ({
                                ...p,
                                citations: p.citations.filter((row) => row.id !== c.id),
                              }),
                              `Removed citation ${c.caseName}`
                            )
                          }
                          className="p-1 rounded-lg text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {c.ratioProposition && (
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {c.ratioProposition}
                      </p>
                    )}
                    {c.linkOrNote && (
                      <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] flex items-center gap-1">
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span>{c.linkOrNote}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: OUTCOME & ACTIVITY LOG */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] bg-slate-50/75 dark:bg-[#0B0B0B] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-[#C59B43] dark:text-[#60A5FA]" />
                  <span>Completion &amp; Outcome Record</span>
                </div>
                {draft.status !== 'Completed' && (
                  <ChamberButton
                    variant="gold"
                    size="sm"
                    onClick={() => handleStatusChange('Completed')}
                  >
                    Mark as Completed
                  </ChamberButton>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] mb-1">
                    Completion Date
                  </label>
                  <ChamberInput
                    inputSize="sm"
                    type="date"
                    value={draft.completedAt || ''}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, completedAt: e.target.value }))
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA] mb-1">
                    Outcome Notes / Final Disposal Summary
                  </label>
                  <ChamberTextarea
                    rows={2}
                    value={draft.outcomeNotes || ''}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, outcomeNotes: e.target.value }))
                    }
                    placeholder="Order passed, relief granted, filing number, or resolution remarks..."
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-[#20232B] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
                <History className="w-4 h-4 text-[#1677FF]" />
                <span>Chronological Activity Log</span>
              </div>

              {draft.activityLog.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                  No activity recorded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70 max-h-64 overflow-y-auto">
                  {draft.activityLog.map((act) => (
                    <div
                      key={act.id}
                      className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-slate-700 dark:text-slate-200">
                        {act.summary}
                      </span>
                      <span className="text-[11px] font-sans tabular-nums text-slate-500 dark:text-[#71717A]">
                        {new Date(act.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
