import type { StudioDraftingMode } from '../types/legal';

export type WorkItemType =
  | 'Idea'
  | 'Task'
  | 'Existing Case'
  | 'Fresh Case'
  | 'Research Topic';

export type WorkItemStatus =
  | 'Idea'
  | 'Under Study'
  | 'Drafting'
  | 'Ready to File'
  | 'Filed'
  | 'Hearing/Pending'
  | 'Completed'
  | 'Archived';

export type WorkItemPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ApplicationChecklistStatus =
  | 'Not Started'
  | 'Drafting'
  | 'Ready'
  | 'Filed';

export type TrajectoryEventStage =
  | 'Filing'
  | 'Notice'
  | 'Hearing'
  | 'Order'
  | 'Adjournment'
  | 'Next Date'
  | 'Judgment'
  | 'Appeal'
  | 'Execution';

export type FilingMode = 'e-Filing' | 'Physical' | 'Hybrid';

export interface ThoughtEntry {
  id: string;
  createdAt: string;
  author?: string;
  body: string;
}

export interface TrajectoryEvent {
  id: string;
  date: string;
  stage: TrajectoryEventStage;
  description: string;
  courtOrBench?: string;
  note?: string;
}

export interface ApplicationChecklistItem {
  id: string;
  title: string;
  provision?: string;
  status: ApplicationChecklistStatus;
  dueDate?: string;
  proceedingTypeId?: string;
  draftingTarget?: 'studio' | 'district_courts' | 'petty';
  draftingMode?: StudioDraftingMode;
}

export interface FilingStepItem {
  id: string;
  label: string;
  done: boolean;
}

export interface FreshCasePlanner {
  forumCourt: string;
  jurisdictionBasis: string;
  causeOfActionDate?: string;
  limitationValue?: number;
  limitationUnit?: 'days' | 'months' | 'years';
  lastDateToFile?: string;
  courtFee?: string;
  documentsRequired: string;
  filingMode: FilingMode;
  proposedFilingDate?: string;
  howWhenNotes: string;
  filingChecklist: FilingStepItem[];
}

export interface CitationRef {
  id: string;
  caseName: string;
  citation: string;
  court: string;
  year: string;
  ratioProposition: string;
  linkOrNote?: string;
  forFurtherStudy: boolean;
  createdAt: string;
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  summary: string;
  field?: string;
}

export interface WorkItem {
  id: string;
  title: string;
  type: WorkItemType;
  status: WorkItemStatus;
  priority: WorkItemPriority;
  owner: string;
  court?: string;
  caseNumber?: string;
  tags: string[];
  startDate?: string;
  dueDate?: string;
  reminderDate?: string;
  notes: string;
  thoughts: ThoughtEntry[];
  currentStageLabel?: string;
  nextExpectedStep?: string;
  trajectory: TrajectoryEvent[];
  applications: ApplicationChecklistItem[];
  freshPlanner?: FreshCasePlanner;
  citations: CitationRef[];
  activityLog: ActivityLogItem[];
  completedAt?: string;
  outcomeNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkplanViewMode =
  | 'containers'
  | 'kanban'
  | 'list'
  | 'calendar'
  | 'journey';

export type WorkplanTopTab = 'workspace' | 'citations' | 'completed';

export interface WorkplanFilterState {
  search: string;
  type: WorkItemType | 'All';
  status: WorkItemStatus | 'All';
  court: string;
  priority: WorkItemPriority | 'All';
  tag: string;
  dateFrom: string;
  dateTo: string;
}

export interface WorkplanBackupPayload {
  app: 'chamber-draft-workplan';
  version: 1;
  exportedAt: string;
  items: WorkItem[];
}

export interface DraftingNavigationTarget {
  target: 'studio' | 'district_courts' | 'petty';
  proceedingTypeId?: string;
  court?: string;
  title?: string;
  draftingMode?: StudioDraftingMode;
}
