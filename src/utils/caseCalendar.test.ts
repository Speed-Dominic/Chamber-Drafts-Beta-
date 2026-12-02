import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarEvents,
  buildMonthGrid,
  categorizeCaseCourt,
  categorizeDistrictDraft,
  normalizeToDateKey,
} from './caseCalendar.ts';
import type { CaseMatter, MentionMemoRecord } from '../types/legal';
import type { DistrictDraft } from '../districtCourts/types';
import type { PettyDocument } from '../petty/types';

test('normalizeToDateKey handles ISO, DD.MM.YYYY, DD/MM/YYYY, and invalid dates', () => {
  assert.equal(normalizeToDateKey('2026-12-08'), '2026-12-08');
  assert.equal(normalizeToDateKey('2026-12-08T10:30:00.000Z'), '2026-12-08');
  assert.equal(normalizeToDateKey('08.12.2026'), '2026-12-08');
  assert.equal(normalizeToDateKey('8/12/2026'), '2026-12-08');
  assert.equal(normalizeToDateKey('31-02-2026'), null);
  assert.equal(normalizeToDateKey(''), null);
});

test('categorizeCaseCourt distinguishes High Court, Family/MACT, and District/Trial Courts', () => {
  assert.equal(
    categorizeCaseCourt('High Court of Madhya Pradesh at Jabalpur', 'Writ Petition'),
    'high_court'
  );
  assert.equal(
    categorizeCaseCourt('High Court of Madhya Pradesh, Bench at Indore', 'Criminal Revision'),
    'high_court'
  );
  assert.equal(
    categorizeCaseCourt('Principal Judge, Family Court, Madhya Pradesh', 'Maintenance'),
    'tribunal_family'
  );
  assert.equal(
    categorizeCaseCourt('Motor Accident Claims Tribunal (MACT), Madhya Pradesh', 'Claim Petition'),
    'tribunal_family'
  );
  assert.equal(
    categorizeCaseCourt('Court of Sessions Judge, Jabalpur (M.P.)', 'Bail Application'),
    'district_trial'
  );
  assert.equal(
    categorizeCaseCourt('Court of Judicial Magistrate First Class (JMFC), M.P.', 'Complaint'),
    'district_trial'
  );
});

test('categorizeDistrictDraft separates Family/MACT Hindi drafts from Civil/Criminal trial drafts', () => {
  assert.equal(
    categorizeDistrictDraft({
      courtName: 'न्यायालय श्रीमान प्रधान न्यायाधीश, कुटुम्ब न्यायालय',
      caseType: 'भरण-पोषण आवेदन',
    }),
    'tribunal_family'
  );
  assert.equal(
    categorizeDistrictDraft({
      courtName: 'न्यायालय श्रीमान जिला एवं सत्र न्यायाधीश',
      caseType: 'सिविल वाद',
    }),
    'district_trial'
  );
});

test('buildCalendarEvents merges and sorts High Court, District, Petty, and Mention Memo events by date and category', () => {
  const hcCase = {
    id: 'c1',
    title: 'Sharma vs. State of M.P.',
    proceedingCategoryId: 'cat-constitutional',
    proceedingTypeId: 'proc-writ-226',
    proceedingName: 'Writ Petition under Article 226',
    court: 'High Court of Madhya Pradesh at Jabalpur',
    caseNumber: 'W.P. 1024/2026',
    nextHearingDate: '2026-12-10',
    nextHearingPurpose: 'Admission & Stay',
    courtRoomNo: 'Court No. 4',
    applicantDetails: '',
    respondentDetails: '',
    policeStationCrimeNo: '',
    statutoryRegime: 'Constitutional & Statutory Special Acts',
    statutoryProvisions: '',
    relevantDates: '',
    facts: '',
    grounds: '',
    prayer: '',
    annexures: [],
    language: 'English',
    draftingStyle: 'Elaborate Constitutional / Writ',
    advocateInstructions: '',
    status: 'Active',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  } satisfies CaseMatter;

  const dcCase = {
    ...hcCase,
    id: 'c2',
    title: 'State vs. Ramesh Patel',
    proceedingName: 'Sessions Trial',
    court: 'Court of Sessions Judge, Jabalpur (M.P.)',
    caseNumber: 'S.T. 88/2026',
    nextHearingDate: '10.12.2026',
    nextHearingPurpose: 'Prosecution Evidence',
  } satisfies CaseMatter;

  const memo = {
    id: 'm1',
    court: 'High Court of Madhya Pradesh at Jabalpur',
    proceedingType: 'Writ Petition',
    institutionNo: '',
    caseNumber: 'W.P. 1024/2026',
    petitionerName: 'Sharma',
    respondentName: 'State of M.P.',
    officeDefaults: '',
    reasonForPosting: 'Urgent Stay',
    urgencyReason: 'Demolition notice expiring',
    prayedPostingDate: '10/12/2026',
    benchOrCourtRoom: 'DB-I',
    listTypeAndItemNo: '',
    mentionDate: '09/12/2026',
    counselName: 'Advocate',
    partyRepresented: 'Petitioner',
    counselSide: '',
    counselContact: '',
    place: 'Jabalpur',
    renderedHtml: '',
    renderedText: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  } satisfies MentionMemoRecord;

  const dDraft = {
    id: 'd1',
    courtName: 'न्यायालय श्रीमान व्यवहार न्यायाधीश वर्ग-१',
    caseType: 'अस्थायी निषेधाज्ञा',
    draftTitle: 'राम बनाम श्याम',
    filingDate: '12.12.2026',
    status: 'अंतिम',
  } as unknown as DistrictDraft;

  const pDoc = {
    id: 'p1',
    title: 'Lease Agreement — Wright Town',
    category: 'Agreements & Contracts',
    dateText: '2026-12-15',
    placeText: 'Jabalpur',
    status: 'Final',
  } as unknown as PettyDocument;

  const events = buildCalendarEvents({
    cases: [dcCase, hcCase],
    mentionMemos: [memo],
    districtDrafts: [dDraft],
    pettyDocuments: [pDoc],
  });

  assert.equal(events.length, 5);
  // Same day (2026-12-10) sorts High Court -> District/Trial -> Mention Memo
  assert.equal(events[0].category, 'high_court');
  assert.equal(events[1].category, 'district_trial');
  assert.equal(events[2].category, 'mention_memo');
  assert.equal(events[3].dateKey, '2026-12-12');
  assert.equal(events[3].category, 'district_trial');
  assert.equal(events[4].dateKey, '2026-12-15');
  assert.equal(events[4].category, 'petty');
});

test('buildMonthGrid generates Monday-start grid covering entire month', () => {
  const cells = buildMonthGrid(2026, 11, '2026-12-02'); // Dec 2026 (Dec 1 = Tuesday -> offset 1)
  assert.equal(cells.length, 35);
  assert.equal(cells[0].dateKey, '2026-11-30');
  assert.equal(cells[0].inCurrentMonth, false);
  assert.equal(cells[1].dateKey, '2026-12-01');
  assert.equal(cells[1].inCurrentMonth, true);
  assert.equal(cells[2].isToday, true);
  assert.equal(cells[31].dateKey, '2026-12-31');
});
