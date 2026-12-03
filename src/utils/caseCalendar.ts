import type { CaseMatter, MentionMemoRecord } from '../types/legal';
import type { DistrictDraft } from '../districtCourts/types';
import type { PettyDocument } from '../petty/types';

export type CalendarCourtCategory =
  | 'high_court'
  | 'district_trial'
  | 'tribunal_family'
  | 'mention_memo'
  | 'petty';

export interface CalendarCategoryMeta {
  id: CalendarCourtCategory;
  label: string;
  shortLabel: string;
  description: string;
  sortOrder: number;
  // Explicit accessible light + AMOLED dark tokens (never hue-only; paired with text badge/label)
  dotClass: string;
  barClass: string;
  surfaceClass: string;
  textClass: string;
  borderClass: string;
  swatchHex: string;
}

export const CALENDAR_CATEGORIES: Record<CalendarCourtCategory, CalendarCategoryMeta> = {
  high_court: {
    id: 'high_court',
    label: 'High Court Matters',
    shortLabel: 'High Court',
    description: 'M.P. High Court (Jabalpur, Indore & Gwalior Benches)',
    sortOrder: 1,
    dotClass: 'bg-blue-700 dark:bg-blue-400',
    barClass: 'bg-blue-700 dark:bg-blue-400',
    surfaceClass: 'bg-blue-50/90 dark:bg-blue-950/35 hover:bg-blue-100/80 dark:hover:bg-blue-950/55',
    textClass: 'text-blue-900 dark:text-blue-200',
    borderClass: 'border-blue-200 dark:border-blue-800/70',
    swatchHex: '#1D4ED8',
  },
  district_trial: {
    id: 'district_trial',
    label: 'District & Trial Courts',
    shortLabel: 'District / Trial',
    description: 'Sessions, JMFC, Special Judges, District & Commercial Courts',
    sortOrder: 2,
    dotClass: 'bg-amber-700 dark:bg-[#60A5FA]',
    barClass: 'bg-amber-600 dark:bg-[#60A5FA]',
    surfaceClass: 'bg-amber-50/90 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-950/50',
    textClass: 'text-amber-950 dark:text-amber-200',
    borderClass: 'border-amber-200 dark:border-amber-800/60',
    swatchHex: '#B45309',
  },
  tribunal_family: {
    id: 'tribunal_family',
    label: 'Family & MACT Tribunals',
    shortLabel: 'Family / MACT',
    description: 'Family Courts & Motor Accident Claims Tribunals',
    sortOrder: 3,
    dotClass: 'bg-teal-700 dark:bg-teal-400',
    barClass: 'bg-teal-700 dark:bg-teal-400',
    surfaceClass: 'bg-teal-50/90 dark:bg-teal-950/35 hover:bg-teal-100/80 dark:hover:bg-teal-950/55',
    textClass: 'text-teal-950 dark:text-teal-200',
    borderClass: 'border-teal-200 dark:border-teal-800/60',
    swatchHex: '#0F766E',
  },
  mention_memo: {
    id: 'mention_memo',
    label: 'Mention Memos',
    shortLabel: 'Mention',
    description: 'Urgent posting requests & bench mention dates',
    sortOrder: 4,
    dotClass: 'bg-rose-700 dark:bg-rose-400',
    barClass: 'bg-rose-700 dark:bg-rose-400',
    surfaceClass: 'bg-rose-50/90 dark:bg-rose-950/35 hover:bg-rose-100/80 dark:hover:bg-rose-950/55',
    textClass: 'text-rose-950 dark:text-rose-200',
    borderClass: 'border-rose-200 dark:border-rose-800/60',
    swatchHex: '#BE123C',
  },
  petty: {
    id: 'petty',
    label: 'Petty & Agreements',
    shortLabel: 'Petty',
    description: 'Contracts, deeds, society by-laws & non-court notices',
    sortOrder: 5,
    dotClass: 'bg-violet-700 dark:bg-violet-400',
    barClass: 'bg-violet-700 dark:bg-violet-400',
    surfaceClass: 'bg-violet-50/90 dark:bg-violet-950/35 hover:bg-violet-100/80 dark:hover:bg-violet-950/55',
    textClass: 'text-violet-950 dark:text-violet-200',
    borderClass: 'border-violet-200 dark:border-violet-800/60',
    swatchHex: '#6D28D9',
  },
};

export const CALENDAR_CATEGORY_LIST: CalendarCategoryMeta[] = [
  CALENDAR_CATEGORIES.high_court,
  CALENDAR_CATEGORIES.district_trial,
  CALENDAR_CATEGORIES.tribunal_family,
  CALENDAR_CATEGORIES.mention_memo,
  CALENDAR_CATEGORIES.petty,
];

export type CalendarEventKind =
  | 'hearing'
  | 'mention'
  | 'chronology'
  | 'district_filing'
  | 'petty_date';

export interface CalendarCaseEvent {
  id: string;
  dateKey: string; // YYYY-MM-DD
  category: CalendarCourtCategory;
  kind: CalendarEventKind;
  title: string;
  subtitle: string;
  courtName: string;
  caseNumber?: string;
  courtRoomNo?: string;
  statusLabel: string;
  isPrimaryListing: boolean;
  sourceType: 'case' | 'mention_memo' | 'district_draft' | 'petty_doc';
  sourceId: string;
  matterId?: string;
  canEditCase?: boolean;
}

export function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDateKey(): string {
  return toLocalDateKey(new Date());
}

/**
 * Parses ISO (YYYY-MM-DD / ISO timestamp), Indian dot/slash/dash (DD.MM.YYYY, DD/MM/YYYY, DD-MM-YYYY),
 * or human readable dates ("15 Dec 2026") into canonical YYYY-MM-DD, returning null if invalid.
 */
export function normalizeToDateKey(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // ISO prefix YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidCalendarYmd(y, m, d)) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
    return null;
  }

  // Indian format DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (isValidCalendarYmd(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // Fallback JS Date parser only when month name is explicitly present (avoids ambiguous MM/DD parsing)
  if (/[a-zA-Z]{3,}/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return toLocalDateKey(parsed);
    }
  }

  return null;
}

function isValidCalendarYmd(year: number, month: number, day: number): boolean {
  if (year < 1950 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(year, month - 1, day);
  return (
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day
  );
}

export function formatDateKeyDisplay(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateKeyWeekday(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dt.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Classifies a CaseMatter into High Court, Family/MACT Tribunal, or District/Trial Court.
 */
export function categorizeCaseCourt(
  courtName?: string,
  proceedingName?: string
): Exclude<CalendarCourtCategory, 'mention_memo' | 'petty'> {
  const court = (courtName || '').toLowerCase();
  const proc = (proceedingName || '').toLowerCase();

  if (
    court.includes('high court') ||
    court.includes('उच्च न्यायालय') ||
    court.includes('supreme court')
  ) {
    return 'high_court';
  }

  if (
    court.includes('family court') ||
    court.includes('mact') ||
    court.includes('motor accident') ||
    court.includes('tribunal') ||
    court.includes('कुटुम्ब न्यायालय') ||
    proc.includes('maintenance') ||
    proc.includes('matrimonial') ||
    proc.includes('mact')
  ) {
    return 'tribunal_family';
  }

  return 'district_trial';
}

/**
 * Classifies a District Courts module draft into Family/MACT Tribunal or District/Trial Court.
 */
export function categorizeDistrictDraft(
  draft: Pick<DistrictDraft, 'courtName' | 'caseType'>
): Exclude<CalendarCourtCategory, 'high_court' | 'mention_memo' | 'petty'> {
  const combined = `${draft.courtName || ''} ${draft.caseType || ''}`.toLowerCase();
  if (
    combined.includes('कुटुम्ब') ||
    combined.includes('family') ||
    combined.includes('mact') ||
    combined.includes('मोटर दुर्घटना') ||
    combined.includes('भरण-पोषण') ||
    combined.includes('पारिवारिक')
  ) {
    return 'tribunal_family';
  }
  return 'district_trial';
}

export function buildCalendarEvents(input: {
  cases: CaseMatter[];
  mentionMemos?: MentionMemoRecord[];
  districtDrafts?: DistrictDraft[];
  pettyDocuments?: PettyDocument[];
  includeHistoricalDates?: boolean;
}): CalendarCaseEvent[] {
  const {
    cases,
    mentionMemos = [],
    districtDrafts = [],
    pettyDocuments = [],
    includeHistoricalDates = false,
  } = input;

  const events: CalendarCaseEvent[] = [];

  for (const matter of cases) {
    const category = categorizeCaseCourt(matter.court, matter.proceedingName);
    const nextKey = normalizeToDateKey(matter.nextHearingDate);

    if (nextKey) {
      events.push({
        id: `case-hearing-${matter.id}`,
        dateKey: nextKey,
        category,
        kind: 'hearing',
        title: matter.title,
        subtitle: matter.nextHearingPurpose?.trim() || `${matter.proceedingName} Listing`,
        courtName: matter.court,
        caseNumber: matter.caseNumber || undefined,
        courtRoomNo: matter.courtRoomNo || undefined,
        statusLabel: matter.status,
        isPrimaryListing: true,
        sourceType: 'case',
        sourceId: matter.id,
        matterId: matter.id,
        canEditCase: matter.canEdit,
      });
    }

    if (includeHistoricalDates && Array.isArray(matter.chronologyEvents)) {
      matter.chronologyEvents.forEach((ev, idx) => {
        const key = normalizeToDateKey(ev.date);
        if (!key || key === nextKey) return;
        events.push({
          id: `case-chron-${matter.id}-${ev.id || idx}`,
          dateKey: key,
          category,
          kind: 'chronology',
          title: matter.title,
          subtitle: ev.particulars.slice(0, 120),
          courtName: matter.court,
          caseNumber: matter.caseNumber || undefined,
          statusLabel: 'Chronology Date',
          isPrimaryListing: false,
          sourceType: 'case',
          sourceId: matter.id,
          matterId: matter.id,
          canEditCase: matter.canEdit,
        });
      });
    }
  }

  for (const memo of mentionMemos) {
    const dateKey =
      normalizeToDateKey(memo.prayedPostingDate) || normalizeToDateKey(memo.mentionDate);
    if (!dateKey) continue;
    const partyTitle =
      memo.petitionerName && memo.respondentName
        ? `${memo.petitionerName} vs. ${memo.respondentName}`
        : memo.caseNumber || memo.institutionNo || 'Mention Memo';

    events.push({
      id: `memo-${memo.id}`,
      dateKey,
      category: 'mention_memo',
      kind: 'mention',
      title: `Mention: ${partyTitle}`,
      subtitle: memo.urgencyReason || memo.reasonForPosting || 'Urgent Bench Mention',
      courtName: memo.court || 'High Court of Madhya Pradesh',
      caseNumber: memo.caseNumber || memo.institutionNo || undefined,
      courtRoomNo: memo.benchOrCourtRoom || undefined,
      statusLabel: memo.prayedPostingDate ? 'Prayed Posting' : 'Mention Date',
      isPrimaryListing: true,
      sourceType: 'mention_memo',
      sourceId: memo.id,
      matterId: memo.matterId,
    });
  }

  for (const dDraft of districtDrafts) {
    const dateKey =
      normalizeToDateKey(dDraft.filingDate) ||
      (includeHistoricalDates ? normalizeToDateKey(dDraft.updatedAt) : null);
    if (!dateKey) continue;

    events.push({
      id: `district-${dDraft.id}`,
      dateKey,
      category: categorizeDistrictDraft(dDraft),
      kind: 'district_filing',
      title: dDraft.draftTitle || dDraft.templateName || 'District Court Draft',
      subtitle: `${dDraft.caseType}${dDraft.filingPlace ? ` · ${dDraft.filingPlace}` : ''}`,
      courtName: dDraft.courtName || 'जिला न्यायालय',
      caseNumber:
        dDraft.caseNumber && dDraft.caseYear
          ? `${dDraft.caseNumber}/${dDraft.caseYear}`
          : dDraft.caseNumber || undefined,
      statusLabel: dDraft.status,
      isPrimaryListing: true,
      sourceType: 'district_draft',
      sourceId: dDraft.id,
    });
  }

  for (const pDoc of pettyDocuments) {
    const dateKey =
      normalizeToDateKey(pDoc.dateText) ||
      (includeHistoricalDates ? normalizeToDateKey(pDoc.updatedAt) : null);
    if (!dateKey) continue;

    events.push({
      id: `petty-${pDoc.id}`,
      dateKey,
      category: 'petty',
      kind: 'petty_date',
      title: pDoc.title || pDoc.templateName || 'Petty Matter',
      subtitle: `${pDoc.category}${pDoc.placeText ? ` · ${pDoc.placeText}` : ''}`,
      courtName: 'Petty / Non-Court Chamber Matter',
      statusLabel: pDoc.status,
      isPrimaryListing: true,
      sourceType: 'petty_doc',
      sourceId: pDoc.id,
    });
  }

  return events.sort((a, b) => {
    const dateCmp = a.dateKey.localeCompare(b.dateKey);
    if (dateCmp !== 0) return dateCmp;
    const catCmp =
      CALENDAR_CATEGORIES[a.category].sortOrder - CALENDAR_CATEGORIES[b.category].sortOrder;
    if (catCmp !== 0) return catCmp;
    return a.title.localeCompare(b.title);
  });
}

export interface MonthGridCell {
  dateKey: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/**
 * Generates a 35- or 42-day Monday-start calendar matrix for a given year & 0-indexed month.
 */
export function buildMonthGrid(year: number, monthIndex: number, todayKey = getTodayDateKey()): MonthGridCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Convert JS Sun=0..Sat=6 into Mon=0..Sun=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

  const cells: MonthGridCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const dt = new Date(year, monthIndex, 1 - startOffset + i);
    const key = toLocalDateKey(dt);
    cells.push({
      dateKey: key,
      dayOfMonth: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex && dt.getFullYear() === year,
      isToday: key === todayKey,
    });
  }
  return cells;
}
