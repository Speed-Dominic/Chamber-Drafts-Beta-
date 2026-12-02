import type {
  DistrictDraft,
  DistrictFinalCheckIssue,
  DistrictLineSpacing,
  DistrictNumeralMode,
  DistrictPageSetup,
  DistrictPartyMember,
  DistrictTemplate,
} from './types';

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
const HINDI_SUB_CLAUSES = [
  'अ',
  'ब',
  'स',
  'द',
  'इ',
  'फ',
  'ग',
  'ह',
  'ज',
  'क',
  'ल',
  'म',
  'न',
  'प',
  'र',
  'य',
];

export function toDevanagariDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => DEVANAGARI_DIGITS[Number(d)] || d);
}

export function formatDistrictNumeral(value: number, mode: DistrictNumeralMode): string {
  return mode === 'hindi' ? toDevanagariDigits(value) : String(value);
}

export function formatDistrictSubClause(index: number): string {
  const label = HINDI_SUB_CLAUSES[index] || toDevanagariDigits(index + 1);
  return `(${label})`;
}

export function formatTodayHindiDate(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = String(now.getFullYear());
  return `${dd}/${mm}/${yyyy}`;
}

export function createEmptyDistrictParty(seedIndex = 0): DistrictPartyMember {
  return {
    id: `dc-party-${Date.now()}-${seedIndex}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    relationType: 'पुत्र',
    relationName: '',
    age: '',
    occupation: '',
    address: '',
  };
}

export const DEFAULT_DISTRICT_PAGE_SETUP: DistrictPageSetup = {
  paperSize: 'LEGAL',
  fontSizePt: 14,
  lineSpacing: 1.5,
  margins: {
    top: 1.0,
    right: 1.0,
    bottom: 1.0,
    left: 1.5,
  },
  pageNumberDigits: 'hindi',
  paragraphDigits: 'hindi',
};

export function createDraftFromTemplate(
  template: DistrictTemplate,
  advocateDefaults?: { advocateName?: string; enrollmentNo?: string; chamberLocation?: string }
): DistrictDraft {
  const now = new Date().toISOString();
  const year = String(new Date().getFullYear());
  const id = `dc-draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  let provisions = template.defaultStatutoryProvisions;
  if (template.supportsCriminalRegime && template.bnsProvisions) {
    provisions = template.bnsProvisions;
  }

  return {
    id,
    templateId: template.id,
    templateName: template.name,
    draftTitle: template.defaultDraftTitle,
    courtName: 'न्यायालय श्रीमान् व्यवहार न्यायाधीश (वरिष्ठ खण्ड), ',
    districtPlace: advocateDefaults?.chamberLocation || 'जबलपुर (म.प्र.)',
    caseType: template.defaultCaseType,
    caseNumber: '',
    caseYear: year,
    criminalRegime: template.supportsCriminalRegime ? 'bns_bnss' : 'none',
    statutoryProvisions: provisions,
    firstPartyLabel: template.defaultFirstPartyLabel,
    secondPartyLabel: template.defaultSecondPartyLabel,
    firstParties: [createEmptyDistrictParty(1)],
    secondParties: [createEmptyDistrictParty(2)],
    showCauseTitle: template.showCauseTitle,
    factsHeading: template.factsHeading,
    facts: template.facts.map((text, idx) => ({
      id: `fact-${Date.now()}-${idx}`,
      text,
    })),
    showGroundsSection: template.showGroundsSection,
    groundsHeading: template.groundsHeading,
    grounds: template.grounds.map((text, idx) => ({
      id: `ground-${Date.now()}-${idx}`,
      text,
    })),
    prayerHeading: template.prayerHeading,
    prayerIntro: template.prayerIntro,
    prayerClauses: template.prayerClauses.map((text, idx) => ({
      id: `prayer-${Date.now()}-${idx}`,
      text,
    })),
    showVerificationSection: template.showVerificationSection,
    verificationHeading: template.verificationHeading,
    verificationText: template.verificationText,
    filingPlace: advocateDefaults?.chamberLocation || 'जबलपुर (म.प्र.)',
    filingDate: formatTodayHindiDate(),
    advocateName: advocateDefaults?.advocateName || '',
    enrollmentNo: advocateDefaults?.enrollmentNo || '',
    partySignatureLabel: template.defaultPartySignatureLabel,
    pageSetup: { ...DEFAULT_DISTRICT_PAGE_SETUP, margins: { ...DEFAULT_DISTRICT_PAGE_SETUP.margins } },
    status: 'मसौदा',
    canEdit: true,
    canDelete: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function formatDistrictPartyDescription(
  party: DistrictPartyMember,
  index: number,
  total: number,
  digitMode: DistrictNumeralMode
): string {
  const prefix = total > 1 ? `${formatDistrictNumeral(index + 1, digitMode)}. ` : '';
  const namePart = party.name.trim() || '[पक्षकार का नाम]';
  const parts: string[] = [`${prefix}${namePart}`];

  if (party.relationName.trim()) {
    const rel = party.relationType ? `${party.relationType} श्री ` : '';
    parts.push(`${rel}${party.relationName.trim()}`);
  }
  if (party.age.trim()) {
    parts.push(`आयु ${party.age.trim()} वर्ष`);
  }
  if (party.occupation.trim()) {
    parts.push(`व्यवसाय ${party.occupation.trim()}`);
  }
  if (party.address.trim()) {
    parts.push(`निवासी ${party.address.trim()}`);
  }
  return parts.join(', ');
}

/**
 * Resolves safe cross-reference markers like `{{पैरा:fact-id}}` using the current
 * live index of paragraphs after any insertion, deletion, or reordering.
 */
export function resolveDistrictCrossRefs(
  text: string,
  paragraphs: Array<{ id: string }>,
  digitMode: DistrictNumeralMode
): string {
  if (!text) return '';
  return text.replace(/\{\{पैरा:([^}]+)\}\}/g, (_match, targetId: string) => {
    const idx = paragraphs.findIndex((p) => p.id === targetId);
    if (idx === -1) return '[हटाई गई कंडिका]';
    return formatDistrictNumeral(idx + 1, digitMode);
  });
}

export function buildCauseTitleLines(draft: DistrictDraft): {
  courtHeaderLine: string;
  caseNumberLine: string;
  firstPartyLines: string[];
  secondPartyLines: string[];
  firstPartyRoleLabel: string;
  secondPartyRoleLabel: string;
} {
  const courtBase = draft.courtName.trim() || '[न्यायालय का नाम दर्ज करें]';
  const place = draft.districtPlace.trim();
  const courtHeaderLine =
    place && !courtBase.includes(place.split('(')[0].trim())
      ? `${courtBase.replace(/,\s*$/, '')}, ${place}`
      : courtBase;

  const caseTypePart = draft.caseType.trim() || 'प्रकरण';
  const numPart = draft.caseNumber.trim() || '____';
  const yearPart = draft.caseYear.trim() || String(new Date().getFullYear());
  const caseNumberLine = `${caseTypePart} क्रमांक ${numPart} / ${yearPart}`;

  const firstPartyLines = draft.firstParties.map((p, i) =>
    formatDistrictPartyDescription(p, i, draft.firstParties.length, draft.pageSetup.paragraphDigits)
  );
  const secondPartyLines = draft.secondParties.map((p, i) =>
    formatDistrictPartyDescription(p, i, draft.secondParties.length, draft.pageSetup.paragraphDigits)
  );

  return {
    courtHeaderLine,
    caseNumberLine,
    firstPartyLines,
    secondPartyLines,
    firstPartyRoleLabel: draft.firstPartyLabel.trim() || 'वादी',
    secondPartyRoleLabel: draft.secondPartyLabel.trim() || 'प्रतिवादी',
  };
}

/**
 * Detects whether Microsoft's "Mangal" font is genuinely available on the user's system.
 * Uses document.fonts plus a canvas Devanagari glyph-width comparison against monospace/Noto Sans Devanagari
 * so a silent fallback is never mistaken for Mangal.
 */
export function detectMangalFontAvailable(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return true;
    const sample = 'न्यायालय क्ष त्र ज्ञ श्र क्त म्प्र';
    ctx.font = '24px monospace';
    const monoWidth = ctx.measureText(sample).width;
    ctx.font = '24px "Mangal", monospace';
    const mangalWidth = ctx.measureText(sample).width;
    if (Math.abs(mangalWidth - monoWidth) > 0.5) {
      return true;
    }
    if (document.fonts && typeof document.fonts.check === 'function') {
      return document.fonts.check('14pt "Mangal"');
    }
    return false;
  } catch {
    return true;
  }
}

export function clampDistrictFontSize(pt: number): number {
  if (Number.isNaN(pt)) return 14;
  return Math.max(12, Math.min(16, Math.round(pt)));
}

export function normalizeLineSpacing(val: number): DistrictLineSpacing {
  if (val <= 1.2) return 1.15;
  if (val >= 1.8) return 2.0;
  return 1.5;
}

/**
 * Pre-export Final Check ("अंतिम जाँच") analyzer:
 * Detects missing required fields, unreplaced placeholders, party inconsistencies,
 * missing signature/date/place, doubled spaces, stray Latin punctuation inside Devanagari text,
 * and hardcoded numbering prefixes inside auto-numbered paragraphs.
 */
export function runDistrictFinalCheck(draft: DistrictDraft): DistrictFinalCheckIssue[] {
  const issues: DistrictFinalCheckIssue[] = [];

  if (!draft.courtName.trim() || draft.courtName.trim().endsWith(',')) {
    issues.push({
      id: 'chk-court',
      severity: 'error',
      section: 'प्रकरण विवरण',
      message: 'न्यायालय का पूरा नाम अधूरा है (जैसे न्यायाधीश पदनाम एवं जिला)।',
    });
  }
  if (!draft.districtPlace.trim()) {
    issues.push({
      id: 'chk-district',
      severity: 'error',
      section: 'प्रकरण विवरण',
      message: 'स्थान / जिला रिक्त है।',
    });
  }
  if (!draft.draftTitle.trim()) {
    issues.push({
      id: 'chk-title',
      severity: 'error',
      section: 'शीर्षक',
      message: 'अभिलेख का शीर्षक रिक्त है।',
    });
  }
  if (draft.firstParties.length === 0 || draft.firstParties.some((p) => !p.name.trim())) {
    issues.push({
      id: 'chk-first-party',
      severity: 'error',
      section: 'पक्षकार',
      message: `${draft.firstPartyLabel || 'प्रथम पक्ष'} का नाम रिक्त है।`,
    });
  }
  if (draft.secondParties.length === 0 || draft.secondParties.some((p) => !p.name.trim())) {
    issues.push({
      id: 'chk-second-party',
      severity: 'error',
      section: 'पक्षकार',
      message: `${draft.secondPartyLabel || 'द्वितीय पक्ष'} का नाम रिक्त है।`,
    });
  }
  if (draft.facts.length === 0 || draft.facts.every((f) => !f.text.trim())) {
    issues.push({
      id: 'chk-facts-empty',
      severity: 'error',
      section: draft.factsHeading || 'तथ्य',
      message: 'कम से कम एक तथ्य कंडिका दर्ज होना आवश्यक है।',
    });
  }
  if (!draft.filingPlace.trim() || !draft.filingDate.trim()) {
    issues.push({
      id: 'chk-date-place',
      severity: 'error',
      section: 'हस्ताक्षर व दिनांक',
      message: 'प्रस्तुति स्थान अथवा दिनांक रिक्त है।',
    });
  }
  if (!draft.advocateName.trim()) {
    issues.push({
      id: 'chk-advocate',
      severity: 'error',
      section: 'अधिवक्ता हस्ताक्षर',
      message: 'अधिवक्ता का नाम एवं हस्ताक्षर ब्लॉक रिक्त है।',
    });
  }
  if (!draft.enrollmentNo.trim()) {
    issues.push({
      id: 'chk-enrollment',
      severity: 'warning',
      section: 'अधिवक्ता हस्ताक्षर',
      message: 'अधिवक्ता पंजीयन क्रमांक (Bar Enrollment No.) दर्ज नहीं है।',
    });
  }

  // Check placeholders, doubled spaces, stray Latin punctuation, and party name consistency
  const textBlocks: Array<{ label: string; text: string; isNumberedPara?: boolean }> = [
    { label: 'न्यायालय एवं शीर्षक', text: `${draft.courtName} ${draft.draftTitle} ${draft.statutoryProvisions}` },
    ...draft.facts.map((f, idx) => ({
      label: `${draft.factsHeading} पैरा ${idx + 1}`,
      text: f.text,
      isNumberedPara: true,
    })),
    ...(draft.showGroundsSection
      ? draft.grounds.map((g, idx) => ({
          label: `${draft.groundsHeading} पैरा ${idx + 1}`,
          text: g.text,
          isNumberedPara: true,
        }))
      : []),
    { label: 'प्रार्थना प्रस्तावना', text: draft.prayerIntro },
    ...draft.prayerClauses.map((p, idx) => ({
      label: `प्रार्थना ${formatDistrictSubClause(idx)}`,
      text: p.text,
    })),
    ...(draft.showVerificationSection
      ? [{ label: draft.verificationHeading || 'सत्यापन', text: draft.verificationText }]
      : []),
  ];

  const placeholderRegex = /(_{3,}|\[[^\]\n]{1,60}\]|\{\{(?!पैरा:)[^}]+\}\}|हटाई गई कंडिका)/g;
  const latinSentencePeriodRegex = /[\u0900-\u097F]\s*\.(?!\s*\d)/;
  const latinCommaOrSemicolonRegex = /[\u0900-\u097F][,;]/;
  const manualNumberPrefixRegex = /^\s*(?:[०-९]+|\d+)\s*[.)।-]\s+/;

  for (const blk of textBlocks) {
    if (!blk.text) continue;
    const placeholderMatches = blk.text.match(placeholderRegex);
    if (placeholderMatches && placeholderMatches.length > 0) {
      issues.push({
        id: `chk-ph-${blk.label}`,
        severity: 'error',
        section: blk.label,
        message: `अधूरा प्लेसहोल्डर मिला: "${placeholderMatches.slice(0, 2).join(', ')}"`,
        suggestion: 'निर्यात से पहले सभी खाली कोष्ठक/रेखाएँ भरें।',
      });
    }
    if (/ {2,}/.test(blk.text)) {
      issues.push({
        id: `chk-dblspace-${blk.label}`,
        severity: 'warning',
        section: blk.label,
        message: 'दोहरा स्पेस (Doubled spaces) पाया गया है।',
        suggestion: 'अतिरिक्त स्पेस हटाकर एकल स्पेस रखें।',
      });
    }
    if (latinSentencePeriodRegex.test(blk.text)) {
      issues.push({
        id: `chk-latin-dot-${blk.label}`,
        severity: 'warning',
        section: blk.label,
        message: 'हिंदी वाक्य के अंत में पूर्ण विराम (।) के स्थान पर अंग्रेज़ी बिंदु (.) लगा है।',
        suggestion: 'हिंदी वाक्यों में "।" का प्रयोग करें।',
      });
    }
    if (latinCommaOrSemicolonRegex.test(blk.text)) {
      issues.push({
        id: `chk-latin-punct-${blk.label}`,
        severity: 'warning',
        section: blk.label,
        message: 'देवनागरी पाठ के ठीक बाद लैटिन विराम चिह्न (, या ;) मिला।',
      });
    }
    if (blk.isNumberedPara && manualNumberPrefixRegex.test(blk.text)) {
      issues.push({
        id: `chk-manual-num-${blk.label}`,
        severity: 'warning',
        section: blk.label,
        message: 'पैरा के आरंभ में हस्तलिखित क्रमांक लिखा है जबकि स्वतः क्रमांक सक्रिय है (दोहरा क्रमांक आ सकता है)।',
        suggestion: 'पैरा के प्रारंभ का हस्तलिखित क्रमांक हटाएँ।',
      });
    }
  }

  // Empty paragraph check (gaps in numbered paragraphs)
  draft.facts.forEach((f, idx) => {
    if (!f.text.trim()) {
      issues.push({
        id: `chk-empty-fact-${idx}`,
        severity: 'warning',
        section: `${draft.factsHeading} पैरा ${idx + 1}`,
        message: `कंडिका ${idx + 1} खाली है — क्रमांक में रिक्तता दिख सकती है।`,
      });
    }
  });

  // Inconsistent party names check in verification text
  if (draft.showVerificationSection && draft.verificationText.trim()) {
    const firstNames = draft.firstParties.map((p) => p.name.trim()).filter(Boolean);
    const secondNames = draft.secondParties.map((p) => p.name.trim()).filter(Boolean);
    const isSecondPartySigner =
      draft.partySignatureLabel.includes('प्रतिवादी') ||
      draft.partySignatureLabel.includes('अनावेदक') ||
      draft.partySignatureLabel.includes('आपत्तिकर्ता');
    const expectedSigners = isSecondPartySigner ? secondNames : firstNames;
    if (
      expectedSigners.length > 0 &&
      !expectedSigners.some((n) => draft.verificationText.includes(n)) &&
      !draft.verificationText.includes('[')
    ) {
      issues.push({
        id: 'chk-party-consistency',
        severity: 'warning',
        section: 'सत्यापन व पक्षकार सामंजस्य',
        message: `सत्यापन पाठ में हस्ताक्षरकर्ता पक्षकार (${expectedSigners[0]}) का नाम स्पष्ट रूप से नहीं मिल रहा है।`,
        suggestion: 'कृपया सत्यापन में पक्षकार का नाम जांच लें।',
      });
    }
  }

  return issues;
}
