import type { ChamberBadgeTone } from '../components/ui/ChamberPrimitives';
import type { StudioDraftingMode } from '../types/legal';
import type {
  ActivityLogItem,
  ApplicationChecklistItem,
  ApplicationChecklistStatus,
  FilingStepItem,
  FreshCasePlanner,
  WorkItem,
  WorkItemPriority,
  WorkItemStatus,
  WorkItemType,
  WorkplanBackupPayload,
  WorkplanFilterState,
} from './types';

export const WORKPLAN_DISCLAIMER =
  'This workplan is a personal organiser and not a substitute for verifying limitation periods and court procedure.';

export const WORKPLAN_ITEM_TYPES: WorkItemType[] = [
  'Idea',
  'Task',
  'Existing Case',
  'Fresh Case',
  'Research Topic',
];

export const WORKPLAN_PIPELINE_ORDER: WorkItemStatus[] = [
  'Idea',
  'Under Study',
  'Drafting',
  'Ready to File',
  'Filed',
  'Hearing/Pending',
  'Completed',
];

export const WORKPLAN_ALL_STATUSES: WorkItemStatus[] = [
  ...WORKPLAN_PIPELINE_ORDER,
  'Archived',
];

export const WORKPLAN_PRIORITIES: WorkItemPriority[] = [
  'Low',
  'Medium',
  'High',
  'Urgent',
];

export const APPLICATION_STATUSES: ApplicationChecklistStatus[] = [
  'Not Started',
  'Drafting',
  'Ready',
  'Filed',
];

export interface WorkplanStageMeta {
  status: WorkItemStatus;
  label: string;
  shortLabel: string;
  liquidHex: string;
  liquidSecondaryHex: string;
  ringClass: string;
  badgeTone: ChamberBadgeTone;
  isGoldSeal?: boolean;
}

export const WORKPLAN_STAGE_META: Record<WorkItemStatus, WorkplanStageMeta> = {
  Idea: {
    status: 'Idea',
    label: 'Idea',
    shortLabel: 'Idea',
    liquidHex: '#64748B',
    liquidSecondaryHex: '#94A3B8',
    ringClass: 'border-slate-300 dark:border-slate-700',
    badgeTone: 'neutral',
  },
  'Under Study': {
    status: 'Under Study',
    label: 'Under Study',
    shortLabel: 'Study',
    liquidHex: '#F59E0B',
    liquidSecondaryHex: '#FBBF24',
    ringClass: 'border-amber-300/80 dark:border-[#F59E0B]/40',
    badgeTone: 'amber',
  },
  Drafting: {
    status: 'Drafting',
    label: 'Drafting',
    shortLabel: 'Drafting',
    liquidHex: '#1677FF',
    liquidSecondaryHex: '#60A5FA',
    ringClass: 'border-blue-300/80 dark:border-[#1677FF]/45',
    badgeTone: 'blue',
  },
  'Ready to File': {
    status: 'Ready to File',
    label: 'Ready to File',
    shortLabel: 'Ready',
    liquidHex: '#9333EA',
    liquidSecondaryHex: '#C084FC',
    ringClass: 'border-purple-300/80 dark:border-[#9333EA]/45',
    badgeTone: 'purple',
  },
  Filed: {
    status: 'Filed',
    label: 'Filed',
    shortLabel: 'Filed',
    liquidHex: '#16A34A',
    liquidSecondaryHex: '#4ADE80',
    ringClass: 'border-emerald-300/80 dark:border-[#16A34A]/45',
    badgeTone: 'green',
  },
  'Hearing/Pending': {
    status: 'Hearing/Pending',
    label: 'Hearing / Pending',
    shortLabel: 'Hearing',
    liquidHex: '#059669',
    liquidSecondaryHex: '#34D399',
    ringClass: 'border-emerald-400/80 dark:border-emerald-500/45',
    badgeTone: 'success',
  },
  Completed: {
    status: 'Completed',
    label: 'Completed',
    shortLabel: 'Completed',
    liquidHex: '#C59B43',
    liquidSecondaryHex: '#E6C885',
    ringClass: 'border-[#C59B43]/70 dark:border-[#C59B43]/60',
    badgeTone: 'gold',
    isGoldSeal: true,
  },
  Archived: {
    status: 'Archived',
    label: 'Archived',
    shortLabel: 'Archived',
    liquidHex: '#475569',
    liquidSecondaryHex: '#64748B',
    ringClass: 'border-slate-300/70 dark:border-[#20232B]',
    badgeTone: 'neutral',
  },
};

export interface ApplicationPreset {
  id: string;
  title: string;
  provision: string;
  proceedingTypeId?: string;
  draftingTarget: 'studio' | 'district_courts' | 'petty';
  draftingMode?: StudioDraftingMode;
}

export const APPLICATION_PRESETS: ApplicationPreset[] = [
  {
    id: 'preset-vakalatnama',
    title: 'Vakalatnama (Memo of Appearance)',
    provision: 'Order III Rule 4 C.P.C. / High Court Rules',
    proceedingTypeId: 'proc-misc-civil',
    draftingTarget: 'studio',
    draftingMode: 'pending_application',
  },
  {
    id: 'preset-o39',
    title: 'Interim Application under Order 39 Rules 1 & 2 CPC',
    provision: 'Order XXXIX Rules 1 & 2 read with Section 151 C.P.C.',
    proceedingTypeId: 'proc-temp-injunction',
    draftingTarget: 'studio',
    draftingMode: 'pending_application',
  },
  {
    id: 'preset-482-528',
    title: 'Section 482 CrPC / Section 528 BNSS Quashing Petition',
    provision: 'Section 528 BNSS, 2023 / Section 482 Cr.P.C., 1973',
    proceedingTypeId: 'proc-528-bnss',
    draftingTarget: 'studio',
    draftingMode: 'new_case',
  },
  {
    id: 'preset-stay',
    title: 'Application for Ad-Interim Stay / Interim Relief',
    provision: 'High Court Inherent / Writ Stay Application (I.A.)',
    proceedingTypeId: 'proc-interim-relief',
    draftingTarget: 'studio',
    draftingMode: 'pending_application',
  },
  {
    id: 'preset-delay',
    title: 'Application for Condonation of Delay',
    provision: 'Section 5 of the Limitation Act, 1963',
    proceedingTypeId: 'proc-misc-civil',
    draftingTarget: 'studio',
    draftingMode: 'pending_application',
  },
  {
    id: 'preset-affidavit',
    title: 'Supporting Affidavit',
    provision: 'Order XIX C.P.C. / Oath Commissioner Verification',
    proceedingTypeId: 'proc-misc-civil',
    draftingTarget: 'studio',
    draftingMode: 'standalone_affidavit',
  },
  {
    id: 'preset-court-fee',
    title: 'Court Fee Valuation & e-Challan Verification',
    provision: 'M.P. Court Fees Act Valuation & Stamp Deposit',
    proceedingTypeId: 'proc-civil-appeal',
    draftingTarget: 'studio',
    draftingMode: 'new_case',
  },
  {
    id: 'preset-annexures',
    title: 'Certified Copies, List of Documents & Annexures',
    provision: 'Index, Page Numbering & True Copy Certification',
    proceedingTypeId: 'proc-writ-226',
    draftingTarget: 'studio',
    draftingMode: 'new_case',
  },
  {
    id: 'preset-district',
    title: 'District Court Application (Hindi / Mangal)',
    provision: 'Subordinate Court Filing Format',
    draftingTarget: 'district_courts',
  },
  {
    id: 'preset-petty',
    title: 'Notice / Contract / Petty Deed',
    provision: 'Petty Matter & Legal Notice Draft',
    draftingTarget: 'petty',
  },
];

export const DEFAULT_FILING_CHECKLIST: FilingStepItem[] = [
  { id: 'step-limitation', label: 'Verify statutory limitation period & exclusion days', done: false },
  { id: 'step-courtfee', label: 'Calculate & pay requisite Court Fee / e-Challan', done: false },
  { id: 'step-affidavit', label: 'Swear Affidavit & sign Vakalatnama by client', done: false },
  { id: 'step-annexures', label: 'Compile legible Annexures, Index & Chronology', done: false },
  { id: 'step-scrutiny', label: 'Clear Registry scrutiny / defects & note Diary No.', done: false },
];

export function createId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function calculateLimitationDate(
  causeOfActionDate: string,
  value: number,
  unit: 'days' | 'months' | 'years'
): string {
  if (!causeOfActionDate || !Number.isFinite(value) || value < 0) return '';
  const [y, m, d] = causeOfActionDate.split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d);
  if (unit === 'days') {
    dt.setDate(dt.getDate() + value);
  } else if (unit === 'months') {
    dt.setMonth(dt.getMonth() + value);
  } else {
    dt.setFullYear(dt.getFullYear() + value);
  }
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export function getDaysUntil(dateStr?: string, referenceToday = getTodayKey()): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y1, m1, d1] = referenceToday.split('-').map(Number);
  const [y2, m2, d2] = dateStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function isItemOverdue(item: WorkItem, referenceToday = getTodayKey()): boolean {
  if (item.status === 'Completed' || item.status === 'Archived') return false;
  const dueDiff = getDaysUntil(item.dueDate, referenceToday);
  if (dueDiff !== null && dueDiff < 0) return true;
  if (item.type === 'Fresh Case' && item.freshPlanner?.lastDateToFile) {
    const limDiff = getDaysUntil(item.freshPlanner.lastDateToFile, referenceToday);
    if (limDiff !== null && limDiff < 0) return true;
  }
  return false;
}

export function hasLimitationWarning(
  item: WorkItem,
  referenceToday = getTodayKey()
): { warn: boolean; label?: string; daysLeft?: number; urgent?: boolean } {
  if (item.status === 'Completed' || item.status === 'Archived' || item.status === 'Filed') {
    return { warn: false };
  }
  if (!item.freshPlanner) return { warn: false };

  const candidates: Array<{ date?: string; kind: string }> = [
    { date: item.freshPlanner.lastDateToFile, kind: 'Limitation' },
    { date: item.freshPlanner.proposedFilingDate, kind: 'Proposed Filing' },
  ];

  let nearest: { days: number; kind: string } | null = null;
  for (const c of candidates) {
    const diff = getDaysUntil(c.date, referenceToday);
    if (diff !== null && diff <= 7) {
      if (!nearest || diff < nearest.days) {
        nearest = { days: diff, kind: c.kind };
      }
    }
  }

  if (!nearest) return { warn: false };

  if (nearest.days < 0) {
    return {
      warn: true,
      urgent: true,
      daysLeft: nearest.days,
      label: `${nearest.kind} passed ${Math.abs(nearest.days)}d ago`,
    };
  }
  if (nearest.days === 0) {
    return {
      warn: true,
      urgent: true,
      daysLeft: 0,
      label: `${nearest.kind} Today`,
    };
  }
  return {
    warn: true,
    urgent: nearest.days <= 3,
    daysLeft: nearest.days,
    label: `${nearest.kind} in ${nearest.days}d`,
  };
}

export function getNextRelevantDate(
  item: WorkItem,
  referenceToday = getTodayKey()
): { date: string; kind: string } | null {
  const list: Array<{ date?: string; kind: string }> = [
    { date: item.dueDate, kind: 'Due' },
    { date: item.reminderDate, kind: 'Reminder' },
    { date: item.freshPlanner?.lastDateToFile, kind: 'Limitation' },
    { date: item.freshPlanner?.proposedFilingDate, kind: 'Proposed Filing' },
    ...item.applications.map((a) => ({ date: a.dueDate, kind: a.title })),
    ...item.trajectory
      .filter((t) => t.stage === 'Next Date' || t.stage === 'Hearing')
      .map((t) => ({ date: t.date, kind: t.stage })),
  ].filter((x) => Boolean(x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date)));

  if (list.length === 0) return null;

  const sorted = [...list].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const upcoming = sorted.find((x) => (x.date || '') >= referenceToday);
  const picked = upcoming || sorted[sorted.length - 1];
  return picked.date ? { date: picked.date, kind: picked.kind } : null;
}

export function computeWorkItemProgress(item: WorkItem): number {
  if (item.status === 'Completed') return 100;

  const baseWeights: Record<WorkItemStatus, number> = {
    Idea: 12,
    'Under Study': 26,
    Drafting: 46,
    'Ready to File': 68,
    Filed: 80,
    'Hearing/Pending': 88,
    Completed: 100,
    Archived: 100,
  };

  let progress = baseWeights[item.status] ?? 12;

  const hasApps = item.applications.length > 0;
  const hasFilingSteps = Boolean(item.freshPlanner?.filingChecklist?.length);

  if (hasApps) {
    const appScore =
      item.applications.reduce((sum, app) => {
        if (app.status === 'Filed') return sum + 1;
        if (app.status === 'Ready') return sum + 0.78;
        if (app.status === 'Drafting') return sum + 0.42;
        return sum;
      }, 0) / item.applications.length;
    progress = Math.round(progress * 0.72 + appScore * 100 * 0.28);
  }

  if (hasFilingSteps && item.freshPlanner) {
    const steps = item.freshPlanner.filingChecklist;
    const doneRatio = steps.filter((s) => s.done).length / steps.length;
    progress = Math.round(progress * 0.8 + doneRatio * 100 * 0.2);
  }

  if (item.status !== 'Archived') {
    return Math.min(98, Math.max(8, progress));
  }

  return Math.min(100, Math.max(0, progress));
}

export function appendActivityLog(
  existing: ActivityLogItem[],
  summary: string,
  field?: string
): ActivityLogItem[] {
  const entry: ActivityLogItem = {
    id: createId('act'),
    timestamp: new Date().toISOString(),
    summary,
    field,
  };
  return [entry, ...existing].slice(0, 120);
}

export function createDefaultFreshPlanner(court = ''): FreshCasePlanner {
  return {
    forumCourt: court || 'High Court of Madhya Pradesh at Jabalpur',
    jurisdictionBasis: '',
    causeOfActionDate: '',
    limitationValue: 90,
    limitationUnit: 'days',
    lastDateToFile: '',
    courtFee: '',
    documentsRequired: '',
    filingMode: 'e-Filing',
    proposedFilingDate: '',
    howWhenNotes: '',
    filingChecklist: DEFAULT_FILING_CHECKLIST.map((s) => ({ ...s })),
  };
}

export function createBlankWorkItem(partial?: Partial<WorkItem>): WorkItem {
  const now = new Date().toISOString();
  const type: WorkItemType = partial?.type || 'Idea';
  const status: WorkItemStatus = partial?.status || 'Idea';
  return {
    id: partial?.id || createId('wp'),
    title: partial?.title || '',
    type,
    status,
    priority: partial?.priority || 'Medium',
    owner: partial?.owner || '',
    court: partial?.court || '',
    caseNumber: partial?.caseNumber || '',
    tags: partial?.tags || [],
    startDate: partial?.startDate || getTodayKey(),
    dueDate: partial?.dueDate || '',
    reminderDate: partial?.reminderDate || '',
    notes: partial?.notes || '',
    thoughts: partial?.thoughts || [],
    currentStageLabel: partial?.currentStageLabel || '',
    nextExpectedStep: partial?.nextExpectedStep || '',
    trajectory: partial?.trajectory || [],
    applications: partial?.applications || [],
    freshPlanner:
      partial?.freshPlanner ||
      (type === 'Fresh Case' ? createDefaultFreshPlanner(partial?.court) : undefined),
    citations: partial?.citations || [],
    activityLog: partial?.activityLog || [
      {
        id: createId('act'),
        timestamp: now,
        summary: `Created ${type} in ${status} stage`,
      },
    ],
    completedAt: partial?.completedAt,
    outcomeNotes: partial?.outcomeNotes,
    createdAt: partial?.createdAt || now,
    updatedAt: partial?.updatedAt || now,
  };
}

export const INITIAL_WORKPLAN_FILTERS: WorkplanFilterState = {
  search: '',
  type: 'All',
  status: 'All',
  court: 'All',
  priority: 'All',
  tag: 'All',
  dateFrom: '',
  dateTo: '',
};

export function filterWorkItems(
  items: WorkItem[],
  filters: WorkplanFilterState
): WorkItem[] {
  const q = filters.search.trim().toLowerCase();

  return items.filter((item) => {
    if (filters.type !== 'All' && item.type !== filters.type) return false;
    if (filters.status !== 'All' && item.status !== filters.status) return false;
    if (filters.priority !== 'All' && item.priority !== filters.priority) return false;
    if (
      filters.court !== 'All' &&
      (item.court || item.freshPlanner?.forumCourt || '').trim() !== filters.court
    ) {
      return false;
    }
    if (filters.tag !== 'All' && !item.tags.includes(filters.tag)) return false;

    const relevantDate =
      item.dueDate ||
      item.freshPlanner?.lastDateToFile ||
      item.freshPlanner?.proposedFilingDate ||
      item.startDate ||
      '';

    if (filters.dateFrom && (!relevantDate || relevantDate < filters.dateFrom)) {
      return false;
    }
    if (filters.dateTo && (!relevantDate || relevantDate > filters.dateTo)) {
      return false;
    }

    if (q) {
      const hay = [
        item.title,
        item.type,
        item.status,
        item.owner,
        item.court || '',
        item.caseNumber || '',
        item.notes,
        ...item.tags,
        ...item.thoughts.map((t) => t.body),
        ...item.citations.map((c) => `${c.caseName} ${c.citation} ${c.ratioProposition}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
}

export function formatShortDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const m = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Number(m[2]) - 1;
  return `${m[3]} ${months[monthIdx] || m[2]} ${m[1]}`;
}

export function exportWorkplanBackup(items: WorkItem[]): string {
  const payload: WorkplanBackupPayload = {
    app: 'chamber-draft-workplan',
    version: 1,
    exportedAt: new Date().toISOString(),
    items,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateWorkplanBackup(rawJson: string): WorkItem[] {
  const parsed: unknown = JSON.parse(rawJson);
  let candidateList: unknown[] = [];

  if (Array.isArray(parsed)) {
    candidateList = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Partial<WorkplanBackupPayload>).items)
  ) {
    candidateList = (parsed as WorkplanBackupPayload).items;
  } else {
    throw new Error('Invalid backup format. Expected Chamber Workplan JSON backup.');
  }

  return candidateList.map((raw, idx) => {
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Invalid work item at index ${idx}.`);
    }
    const obj = raw as Partial<WorkItem>;
    if (!obj.title || typeof obj.title !== 'string') {
      throw new Error(`Work item at index ${idx} is missing a valid title.`);
    }
    return {
      ...createBlankWorkItem({
        id: typeof obj.id === 'string' && obj.id ? obj.id : createId('wp'),
        title: obj.title,
        type: WORKPLAN_ITEM_TYPES.includes(obj.type as WorkItemType)
          ? (obj.type as WorkItemType)
          : 'Task',
        status: WORKPLAN_ALL_STATUSES.includes(obj.status as WorkItemStatus)
          ? (obj.status as WorkItemStatus)
          : 'Idea',
        priority: WORKPLAN_PRIORITIES.includes(obj.priority as WorkItemPriority)
          ? (obj.priority as WorkItemPriority)
          : 'Medium',
      }),
      ...obj,
      tags: Array.isArray(obj.tags) ? obj.tags.filter((t) => typeof t === 'string') : [],
      thoughts: Array.isArray(obj.thoughts) ? obj.thoughts : [],
      trajectory: Array.isArray(obj.trajectory) ? obj.trajectory : [],
      applications: Array.isArray(obj.applications) ? obj.applications : [],
      citations: Array.isArray(obj.citations) ? obj.citations : [],
      activityLog: Array.isArray(obj.activityLog) ? obj.activityLog : [],
    };
  });
}

export function createDemoWorkplanItems(): WorkItem[] {
  const today = getTodayKey();
  const in3Days = addDaysToDateKey(today, 3);
  const in5Days = addDaysToDateKey(today, 5);
  const minus2Days = addDaysToDateKey(today, -2);
  const minus18Days = addDaysToDateKey(today, -18);
  const minus85Days = addDaysToDateKey(today, -85);
  const nowIso = new Date().toISOString();

  const freshCaseApp1: ApplicationChecklistItem = {
    id: createId('app'),
    title: 'Interim Application under Order 39 Rules 1 & 2 CPC',
    provision: 'Order XXXIX Rules 1 & 2 r/w Sec. 151 CPC',
    status: 'Drafting',
    dueDate: in3Days,
    proceedingTypeId: 'proc-temp-injunction',
    draftingTarget: 'studio',
    draftingMode: 'pending_application',
  };

  const freshCaseApp2: ApplicationChecklistItem = {
    id: createId('app'),
    title: 'Vakalatnama & Supporting Affidavit',
    provision: 'Order III Rule 4 CPC',
    status: 'Ready',
    dueDate: in3Days,
    proceedingTypeId: 'proc-misc-civil',
    draftingTarget: 'studio',
    draftingMode: 'standalone_affidavit',
  };

  return [
    createBlankWorkItem({
      id: createId('wp'),
      title: 'Challenge Municipal Mutation Notice u/Art. 226 (Fresh Writ)',
      type: 'Fresh Case',
      status: 'Drafting',
      priority: 'Urgent',
      owner: 'Adv. Priya Sharma (Associate)',
      court: 'High Court of Madhya Pradesh at Jabalpur',
      tags: ['Writ Art. 226', 'Revenue', 'Urgent Stay'],
      startDate: minus18Days,
      dueDate: in3Days,
      reminderDate: today,
      notes:
        'Impugned demolition / mutation order passed without statutory 15-day hearing notice under M.P. Municipal Corporation Act. Alternative remedy bar does not apply where breach of natural justice is ex facie.',
      thoughts: [
        {
          id: createId('th'),
          createdAt: nowIso,
          author: 'Chamber Note',
          body: 'Checked certified copy of order-sheet: no service report on record. Strong case for ad-interim status quo.',
        },
      ],
      currentStageLabel: 'Drafting Writ Grounds & Stay I.A.',
      nextExpectedStep: 'Verify Court Fee e-Challan & file via MP HC e-Filing portal before 10:30 AM listing.',
      applications: [
        freshCaseApp1,
        freshCaseApp2,
        {
          id: createId('app'),
          title: 'Application for Ad-Interim Stay',
          provision: 'Interim Relief in W.P.',
          status: 'Drafting',
          dueDate: in3Days,
          proceedingTypeId: 'proc-interim-relief',
          draftingTarget: 'studio',
          draftingMode: 'pending_application',
        },
      ],
      freshPlanner: {
        forumCourt: 'High Court of Madhya Pradesh at Jabalpur',
        jurisdictionBasis: 'Article 226 of the Constitution of India — Territorial jurisdiction at Jabalpur',
        causeOfActionDate: minus85Days,
        limitationValue: 90,
        limitationUnit: 'days',
        lastDateToFile: in5Days,
        courtFee: 'Rs. 1,250 (Writ Petition + I.A. Stamp)',
        documentsRequired: 'Impugned Notice (Annx. P/1), Khasra & Registry Copy (Annx. P/2), Representation Receipt (Annx. P/3)',
        filingMode: 'e-Filing',
        proposedFilingDate: in3Days,
        howWhenNotes:
          '1. Scan Annexures at 300 DPI OCR PDF.\n2. Upload on MP HC e-Filing & pay Treasury e-Challan.\n3. Mention before Single Bench for urgent interim hearing.',
        filingChecklist: DEFAULT_FILING_CHECKLIST.map((s, idx) => ({
          ...s,
          done: idx < 3,
        })),
      },
      citations: [
        {
          id: createId('cit'),
          caseName: 'Whirlpool Corporation vs. Registrar of Trade Marks',
          citation: '(1998) 8 SCC 1',
          court: 'Supreme Court of India',
          year: '1998',
          ratioProposition:
            'Alternative statutory remedy is no bar to Art. 226 writ jurisdiction when order violates principles of natural justice.',
          linkOrNote: 'Para 15 — key precedent for admission stage.',
          forFurtherStudy: true,
          createdAt: nowIso,
        },
      ],
    }),
    createBlankWorkItem({
      id: createId('wp'),
      title: 'Ramesh Tiwari vs. State of M.P. — 528 BNSS Quashing',
      type: 'Existing Case',
      status: 'Hearing/Pending',
      priority: 'High',
      owner: 'Self / Senior Associate',
      court: 'High Court of Madhya Pradesh at Jabalpur',
      caseNumber: 'M.Cr.C. 14209 / 2026',
      tags: ['Sec. 528 BNSS', 'Quashing', 'Civil Dispute'],
      startDate: minus18Days,
      dueDate: in5Days,
      reminderDate: today,
      notes:
        'Commercial breach of agreement coloured as cheating. Opposite counsel granted 2 weeks for reply; interim protection against coercive steps continues.',
      thoughts: [
        {
          id: createId('th'),
          createdAt: nowIso,
          author: 'Hearing Prep',
          body: 'Prepare comparative chart showing civil suit RCS-A 112/2025 already pending prior to FIR.',
        },
      ],
      currentStageLabel: 'Notice Issued · Interim Protection Operating',
      nextExpectedStep: 'File Rejoinder & Synopsis compilation before next Motion Hearing date.',
      trajectory: [
        {
          id: createId('tr'),
          date: minus85Days,
          stage: 'Filing',
          courtOrBench: 'Registry MP HC Jabalpur',
          description: 'M.Cr.C. filed u/s 528 BNSS with I.A. for stay of charge-sheet.',
        },
        {
          id: createId('tr'),
          date: minus18Days,
          stage: 'Notice',
          courtOrBench: 'Hon. Single Bench (Court Hall 7)',
          description: 'Notice issued to State & Respondent No. 2; no coercive action ordered.',
        },
        {
          id: createId('tr'),
          date: in5Days,
          stage: 'Next Date',
          courtOrBench: 'Hon. Single Bench',
          description: 'Listed for Reply & Final Disposal arguments.',
          note: 'Carry hard-bound Bhajan Lal & State of Haryana compilation.',
        },
      ],
      applications: [
        {
          id: createId('app'),
          title: 'Section 528 BNSS Main Quashing Petition',
          provision: 'Section 528 BNSS, 2023',
          status: 'Filed',
          proceedingTypeId: 'proc-528-bnss',
          draftingTarget: 'studio',
          draftingMode: 'new_case',
        },
        {
          id: createId('app'),
          title: 'Application for Taking Additional Documents on Record',
          provision: 'I.A. with Plaint Copy of Civil Suit',
          status: 'Not Started',
          dueDate: in3Days,
          proceedingTypeId: 'proc-misc-criminal',
          draftingTarget: 'studio',
          draftingMode: 'pending_application',
        },
      ],
      citations: [
        {
          id: createId('cit'),
          caseName: 'State of Haryana vs. Bhajan Lal',
          citation: '1992 Supp (1) SCC 335',
          court: 'Supreme Court of India',
          year: '1992',
          ratioProposition:
            'Categories (1), (3) & (7) — FIR disclosing purely civil breach without dishonest inception liable to be quashed.',
          forFurtherStudy: false,
          createdAt: nowIso,
        },
        {
          id: createId('cit'),
          caseName: 'Lalit Chaturvedi vs. State of U.P.',
          citation: '2024 SCC OnLine SC 171',
          court: 'Supreme Court of India',
          year: '2024',
          ratioProposition:
            'Criminal proceedings cannot be used as an instrument of recovery in commercial payment disputes.',
          forFurtherStudy: true,
          createdAt: nowIso,
        },
      ],
    }),
    createBlankWorkItem({
      id: createId('wp'),
      title: 'Standardize Sec. 531 BNSS Transitional Clause Bank for Chamber',
      type: 'Idea',
      status: 'Idea',
      priority: 'Medium',
      owner: 'Adv. Chamber Junior',
      court: 'High Court of Madhya Pradesh at Jabalpur',
      tags: ['BNSS Transition', 'Template Idea'],
      startDate: today,
      dueDate: addDaysToDateKey(today, 12),
      notes:
        'Build a verified chamber note distinguishing pre-01.07.2024 FIRs governed by Cr.P.C. vs. post-01.07.2024 appeals and revisions u/s 531 BNSS.',
      thoughts: [],
      citations: [],
    }),
    createBlankWorkItem({
      id: createId('wp'),
      title: 'Verify Limitation Applicability on MACT Cross-Objections',
      type: 'Research Topic',
      status: 'Under Study',
      priority: 'High',
      owner: 'Self',
      court: 'High Court of Madhya Pradesh, Bench at Indore',
      tags: ['MACT', 'Sec. 173 MV Act', 'Limitation'],
      startDate: minus18Days,
      dueDate: minus2Days,
      notes:
        'Check whether Order XLI Rule 22 CPC cross-objections in Sec. 173 MV Act appeal require separate condonation when notice served late.',
      thoughts: [
        {
          id: createId('th'),
          createdAt: nowIso,
          body: 'Look up MP HC Full Bench rulings on Order 41 Rule 22 in M.A. appeals.',
        },
      ],
      citations: [],
    }),
    createBlankWorkItem({
      id: createId('wp'),
      title: 'Kailash Patel vs. Branch Manager Bank — Delay Condonation Allowed',
      type: 'Existing Case',
      status: 'Completed',
      priority: 'Medium',
      owner: 'Self',
      court: 'Court of District Judge / Commercial Court, Madhya Pradesh',
      caseNumber: 'MCA 48 / 2026',
      tags: ['Delay Condonation', 'District Court'],
      startDate: minus85Days,
      dueDate: minus18Days,
      notes: 'Application under Section 5 Limitation Act for 28 days medical delay in filing Civil Misc. Appeal.',
      completedAt: minus2Days,
      outcomeNotes:
        'I.A. u/s 5 Limitation Act allowed with Rs. 500 cost; main appeal admitted and notice issued.',
      trajectory: [
        {
          id: createId('tr'),
          date: minus18Days,
          stage: 'Hearing',
          courtOrBench: 'District Judge',
          description: 'Arguments heard on medical certificate.',
        },
        {
          id: createId('tr'),
          date: minus2Days,
          stage: 'Order',
          courtOrBench: 'District Judge',
          description: 'Delay condoned; appeal registered for regular hearing.',
        },
      ],
      applications: [
        {
          id: createId('app'),
          title: 'Application for Condonation of Delay',
          provision: 'Section 5 Limitation Act',
          status: 'Filed',
          proceedingTypeId: 'proc-misc-civil',
          draftingTarget: 'studio',
          draftingMode: 'pending_application',
        },
      ],
      citations: [],
    }),
  ];
}
