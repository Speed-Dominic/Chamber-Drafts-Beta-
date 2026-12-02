import type {
  PettyClause,
  PettyDocument,
  PettyFinalCheckIssue,
  PettyLanguage,
  PettyLineSpacing,
  PettyNumeralMode,
  PettyPageSetup,
  PettyParty,
  PettyTemplate,
  PettyWitness,
} from './types';

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
const HINDI_CONSONANT_BULLETS = [
  'क', 'ख', 'ग', 'घ', 'ङ', 'च', 'छ', 'ज', 'झ', 'ट', 'ठ', 'ड', 'ढ', 'त', 'थ', 'द', 'ध', 'न', 'प', 'फ', 'ब', 'भ', 'म',
];

export function toPettyDevanagariDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => DEVANAGARI_DIGITS[Number(d)] || d);
}

export function formatPettyDigit(value: number, mode: PettyNumeralMode): string {
  return mode === 'hindi' ? toPettyDevanagariDigits(value) : String(value);
}

function toAlphaLabel(indexZeroBased: number): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  if (indexZeroBased < 26) return letters[indexZeroBased];
  const first = letters[Math.floor(indexZeroBased / 26) - 1] || 'a';
  const second = letters[indexZeroBased % 26] || 'a';
  return `${first}${second}`;
}

export interface NumberedPettyClause {
  clause: PettyClause;
  numberLabel: string; // e.g. "1.", "1.1.", "(a)" or "१.", "१.१.", "(क)"
  bareNumber: string; // e.g. "1", "1.1", "1.1(a)" (for cross-reference resolution)
  chapterNumberLabel?: string; // e.g. "CHAPTER I" / "अध्याय १"
}

function toRoman(num: number): string {
  const map: Array<[number, string]> = [
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let n = Math.max(1, num);
  let out = '';
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

/**
 * Computes multi-level numbering across chapters & clauses:
 * - Level 1: "1." / "१."
 * - Level 2: "1.1" / "१.१"
 * - Level 3: "(a)" / "(क)"
 * Any insertion, deletion, or reorder automatically renumbers every clause and chapter.
 */
export function computeNumberedPettyClauses(
  clauses: PettyClause[],
  language: PettyLanguage,
  digitMode: PettyNumeralMode
): NumberedPettyClause[] {
  let l1 = 0;
  let l2 = 0;
  let l3 = 0;
  let chapterIdx = 0;

  return clauses.map((clause) => {
    let chapterNumberLabel: string | undefined;
    if (clause.chapterTitle && clause.chapterTitle.trim()) {
      chapterIdx += 1;
      chapterNumberLabel =
        language === 'hindi'
          ? `अध्याय ${formatPettyDigit(chapterIdx, digitMode)}`
          : `CHAPTER ${toRoman(chapterIdx)}`;
    }

    if (clause.level === 1) {
      l1 += 1;
      l2 = 0;
      l3 = 0;
      const d1 = formatPettyDigit(l1, digitMode);
      return {
        clause,
        numberLabel: `${d1}.`,
        bareNumber: d1,
        chapterNumberLabel,
      };
    }

    if (clause.level === 2) {
      if (l1 === 0) l1 = 1;
      l2 += 1;
      l3 = 0;
      const d1 = formatPettyDigit(l1, digitMode);
      const d2 = formatPettyDigit(l2, digitMode);
      return {
        clause,
        numberLabel: `${d1}.${d2}`,
        bareNumber: `${d1}.${d2}`,
        chapterNumberLabel,
      };
    }

    // Level 3
    if (l1 === 0) l1 = 1;
    l3 += 1;
    const d1 = formatPettyDigit(l1, digitMode);
    const l2Part = l2 > 0 ? `.${formatPettyDigit(l2, digitMode)}` : '';
    const bullet =
      language === 'hindi'
        ? HINDI_CONSONANT_BULLETS[l3 - 1] || formatPettyDigit(l3, digitMode)
        : toAlphaLabel(l3 - 1);
    return {
      clause,
      numberLabel: `(${bullet})`,
      bareNumber: `${d1}${l2Part}(${bullet})`,
      chapterNumberLabel,
    };
  });
}

/**
 * Resolves live cross-reference tokens `{{ref:clauseId}}` (or `{{संदर्भ:clauseId}}`)
 * against the current live numbered clause tree.
 */
export function resolvePettyCrossRefs(
  text: string,
  numberedClauses: NumberedPettyClause[],
  language: PettyLanguage
): string {
  if (!text) return '';
  return text.replace(/\{\{(?:ref|संदर्भ):([^}]+)\}\}/g, (_m, targetId: string) => {
    const found = numberedClauses.find((item) => item.clause.id === targetId);
    if (!found) {
      return language === 'hindi' ? '[हटाया गया खंड]' : '[REMOVED CLAUSE]';
    }
    return found.bareNumber;
  });
}

export function getDefaultPettyPageSetup(language: PettyLanguage): PettyPageSetup {
  if (language === 'hindi') {
    return {
      paperSize: 'LEGAL',
      englishFont: 'Times New Roman',
      fontSizePt: 14,
      lineSpacing: 1.5,
      margins: { top: 1.0, right: 1.0, bottom: 1.0, left: 1.5 },
      pageNumberDigits: 'hindi',
      clauseDigits: 'hindi',
      headerText: '',
      footerText: '',
      includeTableOfContents: false,
    };
  }
  return {
    paperSize: 'A4',
    englishFont: 'Times New Roman',
    fontSizePt: 12,
    lineSpacing: 1.5,
    margins: { top: 1.0, right: 1.0, bottom: 1.0, left: 1.5 },
    pageNumberDigits: 'latin',
    clauseDigits: 'latin',
    headerText: '',
    footerText: '',
    includeTableOfContents: false,
  };
}

export function formatTodayDateForLanguage(language: PettyLanguage): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = String(now.getFullYear());
  if (language === 'hindi') {
    return `${dd}/${mm}/${yyyy}`;
  }
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${now.getDate()} ${months[now.getMonth()]} ${yyyy}`;
}

export function createEmptyPettyParty(
  seed = 0,
  roleLabel = '',
  entityType: PettyParty['entityType'] = 'individual'
): PettyParty {
  return {
    id: `pt-party-${Date.now()}-${seed}-${Math.random().toString(36).slice(2, 6)}`,
    entityType,
    roleLabel,
    name: '',
    parentageOrDesignation: '',
    address: '',
    idOrPan: '',
  };
}

export function createEmptyPettyWitness(seed = 0): PettyWitness {
  return {
    id: `pt-wit-${Date.now()}-${seed}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    parentage: '',
    address: '',
  };
}

export function createPettyDocFromTemplate(
  template: PettyTemplate,
  advocateDefaults?: { advocateName?: string; enrollmentNo?: string; chamberLocation?: string }
): PettyDocument {
  const now = new Date().toISOString();
  const baseSetup = getDefaultPettyPageSetup(template.language);
  const override = template.defaultPageSetup;
  if (override) {
    if (override.paperSize === 'A4' || override.paperSize === 'LEGAL') {
      baseSetup.paperSize = override.paperSize;
    }
    if (override.englishFont) {
      baseSetup.englishFont = override.englishFont;
    }
    if (typeof override.fontSizePt === 'number' && !Number.isNaN(override.fontSizePt)) {
      baseSetup.fontSizePt = clampPettyFontSize(override.fontSizePt, template.language);
    }
    if (typeof override.lineSpacing === 'number') {
      baseSetup.lineSpacing = normalizePettyLineSpacing(override.lineSpacing);
    }
    if (override.margins) {
      baseSetup.margins = {
        top: override.margins.top ?? baseSetup.margins.top,
        right: override.margins.right ?? baseSetup.margins.right,
        bottom: override.margins.bottom ?? baseSetup.margins.bottom,
        left: override.margins.left ?? baseSetup.margins.left,
      };
    }
    if (override.pageNumberDigits === 'hindi' || override.pageNumberDigits === 'latin') {
      baseSetup.pageNumberDigits = override.pageNumberDigits;
    }
    if (override.clauseDigits === 'hindi' || override.clauseDigits === 'latin') {
      baseSetup.clauseDigits = override.clauseDigits;
    }
    if (typeof override.headerText === 'string') {
      baseSetup.headerText = override.headerText;
    }
    if (typeof override.footerText === 'string') {
      baseSetup.footerText = override.footerText;
    }
  }
  baseSetup.includeTableOfContents =
    override?.includeTableOfContents ?? template.defaultIncludeToc;

  return {
    id: `pt-doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    language: template.language,
    templateId: template.id,
    templateName: template.name,
    category: template.category,
    title: template.defaultTitle,
    subTitle: template.defaultSubTitle,
    governingLaw: template.defaultGoverningLaw,
    dateText: formatTodayDateForLanguage(template.language),
    placeText:
      advocateDefaults?.chamberLocation ||
      (template.language === 'hindi' ? 'जबलपुर (म.प्र.)' : 'Jabalpur, Madhya Pradesh'),
    stampDetails: {
      applicable: template.defaultShowStamp,
      value: '',
      serialNumber: '',
      purchaseDate: '',
      purchasedBy: '',
    },
    partiesIntro: template.partiesIntro,
    parties:
      template.defaultParties.length > 0
        ? template.defaultParties.map((p, idx) => ({
            id: `pt-party-${Date.now()}-${idx}`,
            entityType: p.entityType,
            roleLabel: p.roleLabel,
            name: p.namePlaceholder,
            parentageOrDesignation: p.parentagePlaceholder,
            address: '',
            idOrPan: '',
          }))
        : [createEmptyPettyParty(1, template.language === 'hindi' ? 'प्रथम पक्ष' : 'FIRST PARTY')],
    recitalsHeading: template.recitalsHeading,
    recitals: [...template.recitals],
    clausesHeading: template.clausesHeading,
    clauses: template.clauses.map((c, idx) => ({
      id: `pt-cl-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      level: c.level,
      chapterTitle: c.chapterTitle,
      heading: c.heading,
      text: c.text,
    })),
    definedTerms: template.definedTerms.map((d, idx) => ({
      id: `pt-def-${Date.now()}-${idx}`,
      term: d.term,
      definition: d.definition,
    })),
    schedules: template.schedules.map((s, idx) => ({
      id: `pt-sch-${Date.now()}-${idx}`,
      title: s.title,
      subtitle: s.subtitle,
      columns: [...s.columns],
      rows: s.rows.map((r) => [...r]),
    })),
    executionHeading: template.executionHeading,
    executionNote: template.executionNote,
    includeWitnesses: template.includeWitnesses,
    witnesses: template.includeWitnesses
      ? [createEmptyPettyWitness(1), createEmptyPettyWitness(2)]
      : [],
    advocateName: advocateDefaults?.advocateName || '',
    advocateEnrollment: advocateDefaults?.enrollmentNo || '',
    includeAdvocateFooter: false,
    pageSetup: baseSetup,
    status: 'Draft',
    canEdit: true,
    canDelete: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function formatPettyPartyBlock(
  party: PettyParty,
  language: PettyLanguage
): string {
  const namePart = party.name.trim() || (language === 'hindi' ? '[पक्षकार का नाम]' : '[PARTY NAME]');
  const bits: string[] = [namePart];
  if (party.parentageOrDesignation.trim()) {
    bits.push(party.parentageOrDesignation.trim());
  }
  if (party.address.trim()) {
    const prefix = language === 'hindi' ? 'निवासी / पता: ' : 'having address at ';
    bits.push(`${prefix}${party.address.trim()}`);
  }
  if (party.idOrPan.trim()) {
    const idLabel = language === 'hindi' ? 'पैन / पहचान क्र.: ' : 'PAN / ID No.: ';
    bits.push(`(${idLabel}${party.idOrPan.trim()})`);
  }
  return bits.join(', ');
}

export function detectPettyMangalAvailable(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return true;
    const sample = 'संविदा क्ष त्र ज्ञ श्र पट्टाकर्ता म्प्र';
    ctx.font = '24px monospace';
    const monoWidth = ctx.measureText(sample).width;
    ctx.font = '24px "Mangal", monospace';
    const mangalWidth = ctx.measureText(sample).width;
    if (Math.abs(mangalWidth - monoWidth) > 0.5) return true;
    if (document.fonts && typeof document.fonts.check === 'function') {
      return document.fonts.check('14pt "Mangal"');
    }
    return false;
  } catch {
    return true;
  }
}

export function clampPettyFontSize(pt: number, language: PettyLanguage): number {
  if (Number.isNaN(pt)) return language === 'hindi' ? 14 : 12;
  return Math.max(10, Math.min(18, Math.round(pt)));
}

export function normalizePettyLineSpacing(val: number): PettyLineSpacing {
  if (val <= 1.2) return 1.15;
  if (val >= 1.8) return 2.0;
  return 1.5;
}

/**
 * Comprehensive Final Check for Petty documents before export.
 * Flags: unfilled placeholders, empty required fields, undefined or inconsistent defined terms,
 * broken cross-references, numbering gaps/orphan subclauses, missing date/place, missing execution
 * or witness block, doubled spaces, stray Latin full stops in Hindi text, and inconsistent party names.
 */
export function runPettyFinalCheck(doc: PettyDocument): PettyFinalCheckIssue[] {
  const issues: PettyFinalCheckIssue[] = [];
  const isHindi = doc.language === 'hindi';

  if (!doc.title.trim()) {
    issues.push({
      id: 'pt-chk-title',
      severity: 'error',
      section: isHindi ? 'शीर्षक' : 'Document Title',
      message: isHindi ? 'अभिलेख का शीर्षक रिक्त है।' : 'Document title is empty.',
    });
  }

  if (!doc.dateText.trim() || !doc.placeText.trim()) {
    issues.push({
      id: 'pt-chk-date-place',
      severity: 'error',
      section: isHindi ? 'दिनांक व स्थान' : 'Date & Place',
      message: isHindi
        ? 'निष्पादन दिनांक अथवा स्थान रिक्त है।'
        : 'Execution date or place is missing.',
    });
  }

  if (doc.parties.length === 0 || doc.parties.some((p) => !p.name.trim() || p.name.includes('['))) {
    issues.push({
      id: 'pt-chk-parties',
      severity: 'error',
      section: isHindi ? 'पक्षकार' : 'Parties',
      message: isHindi
        ? 'एक या अधिक पक्षकारों का वास्तविक नाम रिक्त या अपूर्ण है।'
        : 'One or more party names are empty or still contain placeholders.',
    });
  }

  if (doc.stampDetails.applicable && !doc.stampDetails.value.trim()) {
    issues.push({
      id: 'pt-chk-stamp',
      severity: 'warning',
      section: isHindi ? 'स्टाम्प विवरण' : 'Stamp Paper Details',
      message: isHindi
        ? 'स्टाम्प पेपर अनुभाग सक्रिय है किंतु स्टाम्प मूल्य दर्ज नहीं है।'
        : 'Stamp paper section is enabled but stamp value is empty.',
    });
  }

  if (!doc.executionNote.trim()) {
    issues.push({
      id: 'pt-chk-execution',
      severity: 'error',
      section: isHindi ? 'निष्पादन व हस्ताक्षर' : 'Execution Block',
      message: isHindi
        ? 'निष्पादन / साक्ष्य हस्ताक्षर पाठ रिक्त है।'
        : 'Execution / signature block note is missing.',
    });
  }

  if (doc.includeWitnesses) {
    if (doc.witnesses.length === 0) {
      issues.push({
        id: 'pt-chk-witness-empty',
        severity: 'error',
        section: isHindi ? 'साक्षी (Witnesses)' : 'Witness Block',
        message: isHindi
          ? 'साक्षी अनुभाग सक्रिय है किंतु कोई साक्षी जोड़ा नहीं गया है।'
          : 'Witness block is enabled but no witnesses are listed.',
      });
    } else if (doc.witnesses.some((w) => !w.name.trim())) {
      issues.push({
        id: 'pt-chk-witness-names',
        severity: 'warning',
        section: isHindi ? 'साक्षी (Witnesses)' : 'Witness Block',
        message: isHindi
          ? 'कुछ साक्षी पंक्तियों में नाम रिक्त हैं (यदि हस्ताक्षर के समय भरे जाने हैं तो अनदेखा करें)।'
          : 'One or more witness names are blank (leave blank only if filled at execution).',
      });
    }
  }

  if (doc.clauses.length === 0 || doc.clauses.every((c) => !c.text.trim())) {
    issues.push({
      id: 'pt-chk-clauses-empty',
      severity: 'error',
      section: isHindi ? 'मुख्य शर्तें / खंड' : 'Operative Clauses',
      message: isHindi
        ? 'कम से कम एक मुख्य खंड दर्ज होना आवश्यक है।'
        : 'At least one operative clause is required.',
    });
  }

  // Check clause hierarchy gaps (e.g., level 2/3 before any level 1, or level 3 directly under level 1 without level 2 if unusual, or empty text)
  let seenLevel1 = false;
  let seenLevel2SinceL1 = false;
  doc.clauses.forEach((c, idx) => {
    if (c.level === 1) {
      seenLevel1 = true;
      seenLevel2SinceL1 = false;
    } else if (c.level === 2) {
      seenLevel2SinceL1 = true;
      if (!seenLevel1) {
        issues.push({
          id: `pt-chk-gap-l2-${idx}`,
          severity: 'warning',
          section: isHindi ? `खंड क्रम #${idx + 1}` : `Clause Hierarchy #${idx + 1}`,
          message: isHindi
            ? 'मुख्य खंड (स्तर १) से पहले उप-खंड (स्तर २) आ गया है।'
            : 'Sub-clause (level 2) appears before any top-level clause (level 1).',
        });
      }
    } else if (c.level === 3 && !seenLevel2SinceL1 && !seenLevel1) {
      issues.push({
        id: `pt-chk-gap-l3-${idx}`,
        severity: 'warning',
        section: isHindi ? `खंड क्रम #${idx + 1}` : `Clause Hierarchy #${idx + 1}`,
        message: isHindi
          ? 'मुख्य खंड के बिना स्तर ३ उप-बिंदु प्रारंभ हुआ है।'
          : 'Level 3 item appears without a preceding parent clause.',
      });
    }

    if (!c.text.trim()) {
      issues.push({
        id: `pt-chk-empty-clause-${idx}`,
        severity: 'warning',
        section: isHindi ? `खंड #${idx + 1}` : `Clause #${idx + 1}`,
        message: isHindi
          ? 'यह खंड खाली है — क्रमांक में रिक्त पंक्ति दिख सकती है।'
          : 'This clause is blank and may create a numbering gap.',
      });
    }
  });

  // Check cross-references, placeholders, doubled spaces, and language-specific rules
  const numbered = computeNumberedPettyClauses(doc.clauses, doc.language, doc.pageSetup.clauseDigits);
  const allBlocks: Array<{ label: string; text: string; isClause?: boolean }> = [
    { label: isHindi ? 'शीर्षक व कानून' : 'Title & Governing Law', text: `${doc.title} ${doc.subTitle} ${doc.governingLaw}` },
    { label: isHindi ? 'पक्षकार भूमिका' : 'Parties Intro', text: doc.partiesIntro },
    ...doc.recitals.map((r, i) => ({
      label: isHindi ? `प्रस्तावना #${i + 1}` : `Recital #${i + 1}`,
      text: r,
    })),
    ...numbered.map((n) => ({
      label: isHindi ? `खंड ${n.bareNumber}` : `Clause ${n.bareNumber}`,
      text: `${n.clause.heading || ''} ${n.clause.text}`,
      isClause: true,
    })),
    { label: isHindi ? 'निष्पादन' : 'Execution Note', text: doc.executionNote },
  ];

  const placeholderRegex = /(_{3,}|\[[^\]\n]{1,64}\]|\{\{(?!ref:|संदर्भ:)[^}]+\}\})/g;
  const brokenCrossRefRegex = /\{\{(?:ref|संदर्भ):([^}]+)\}\}/g;
  const latinSentencePeriodRegex = /[\u0900-\u097F]\s*\.(?!\s*\d)/;
  const latinCommaSemicolonRegex = /[\u0900-\u097F][,;]/;
  const manualNumberPrefixRegex = /^\s*(?:[०-९]+|\d+)(?:\.[०-९\d]+)?\s*[.)।-]\s+/;

  for (const blk of allBlocks) {
    if (!blk.text) continue;

    // Broken cross-refs
    let m: RegExpExecArray | null;
    brokenCrossRefRegex.lastIndex = 0;
    while ((m = brokenCrossRefRegex.exec(blk.text)) !== null) {
      const targetId = m[1];
      if (!doc.clauses.some((c) => c.id === targetId)) {
        issues.push({
          id: `pt-chk-xref-${blk.label}-${targetId}`,
          severity: 'error',
          section: blk.label,
          message: isHindi
            ? 'टूटा हुआ क्रॉस-रेफ़रेंस मिला (संदर्भित खंड हटाया जा चुका है)।'
            : 'Broken cross-reference detected (referenced clause was deleted).',
        });
      }
    }

    const phMatches = blk.text.match(placeholderRegex);
    if (phMatches && phMatches.length > 0) {
      issues.push({
        id: `pt-chk-ph-${blk.label}`,
        severity: 'error',
        section: blk.label,
        message: isHindi
          ? `अधूरा प्लेसहोल्डर मिला: "${phMatches.slice(0, 2).join(', ')}"`
          : `Unfilled placeholder found: "${phMatches.slice(0, 2).join(', ')}"`,
      });
    }

    if (/ {2,}/.test(blk.text)) {
      issues.push({
        id: `pt-chk-dbl-${blk.label}`,
        severity: 'warning',
        section: blk.label,
        message: isHindi ? 'दोहरा स्पेस पाया गया है।' : 'Doubled spaces found.',
      });
    }

    if (isHindi) {
      if (latinSentencePeriodRegex.test(blk.text)) {
        issues.push({
          id: `pt-chk-dot-${blk.label}`,
          severity: 'warning',
          section: blk.label,
          message: 'हिंदी वाक्य के अंत में पूर्ण विराम (।) के स्थान पर अंग्रेज़ी बिंदु (.) लगा है।',
        });
      }
      if (latinCommaSemicolonRegex.test(blk.text)) {
        issues.push({
          id: `pt-chk-punct-${blk.label}`,
          severity: 'warning',
          section: blk.label,
          message: 'देवनागरी पाठ के ठीक बाद लैटिन विराम चिह्न (, या ;) मिला।',
        });
      }
    } else {
      if (/[\u0900-\u097F]/.test(blk.text)) {
        issues.push({
          id: `pt-chk-wronglang-${blk.label}`,
          severity: 'warning',
          section: blk.label,
          message: 'Devanagari characters detected inside an English document.',
        });
      }
    }

    if (blk.isClause && manualNumberPrefixRegex.test(blk.text)) {
      issues.push({
        id: `pt-chk-manualnum-${blk.label}`,
        severity: 'warning',
        section: blk.label,
        message: isHindi
          ? 'खंड के प्रारंभ में हस्तलिखित क्रमांक लिखा है (दोहरा क्रमांक दिख सकता है)।'
          : 'Manual numbering prefix found inside an auto-numbered clause.',
      });
    }
  }

  // Defined terms consistency & undefined capitalized/quoted terms check
  const combinedBody = allBlocks.map((b) => b.text).join('\n');
  for (const def of doc.definedTerms) {
    if (!def.term.trim()) continue;
    const escaped = def.term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactRegex = new RegExp(escaped, 'g');
    const countExact = (combinedBody.match(exactRegex) || []).length;

    if (!def.definition.trim()) {
      issues.push({
        id: `pt-chk-def-empty-${def.id}`,
        severity: 'warning',
        section: isHindi ? 'परिभाषित शब्द' : 'Defined Terms',
        message: isHindi
          ? `परिभाषित शब्द "${def.term}" की परिभाषा रिक्त है।`
          : `Defined term "${def.term}" has no definition.`,
      });
    }

    if (!isHindi) {
      const ciRegex = new RegExp(`\\b${escaped}\\b`, 'gi');
      const ciMatches = combinedBody.match(ciRegex) || [];
      const inconsistent = ciMatches.filter((mStr) => mStr !== def.term.trim());
      if (inconsistent.length > 0) {
        issues.push({
          id: `pt-chk-def-case-${def.id}`,
          severity: 'warning',
          section: 'Defined Terms',
          message: `Inconsistent capitalization/form of "${def.term.trim()}": found "${inconsistent[0]}".`,
        });
      }
    } else if (countExact === 0) {
      issues.push({
        id: `pt-chk-def-unused-${def.id}`,
        severity: 'warning',
        section: 'परिभाषित शब्द',
        message: `परिभाषित शब्द "${def.term}" का मुख्य पाठ में उपयोग नहीं मिला।`,
      });
    }
  }

  // Flag quoted/defined-looking terms in body not present in definedTerms (e.g. hereinafter referred to as "Vendor" or 'मतलब "संस्था"')
  const definedSet = new Set(doc.definedTerms.map((d) => d.term.trim().toLowerCase()).filter(Boolean));
  const inlineTermMatches = Array.from(
    combinedBody.matchAll(/(?:referred to as|called|यानी|कहा जाएगा)\s*["'“]([A-Za-z\u0900-\u097F\s]{2,32})["'”]/gi)
  );
  for (const match of inlineTermMatches) {
    const candidate = match[1].trim();
    if (candidate && !definedSet.has(candidate.toLowerCase())) {
      issues.push({
        id: `pt-chk-undef-${candidate}`,
        severity: 'warning',
        section: isHindi ? 'अपरिभाषित पद' : 'Undefined Term',
        message: isHindi
          ? `पाठ में संदर्भित पद "${candidate}" परिभाषित शब्द तालिका में दर्ज नहीं है।`
          : `Term "${candidate}" is introduced in text but not listed in Defined Terms panel.`,
      });
    }
  }

  // Party name consistency in execution/body if multi-word name appears partially misspelled
  for (const p of doc.parties) {
    if (p.roleLabel.trim() && !combinedBody.includes(p.roleLabel.trim()) && !isHindi) {
      // Check case-insensitive match
      const ci = new RegExp(p.roleLabel.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      if (!ci.test(combinedBody) && doc.parties.length >= 2) {
        issues.push({
          id: `pt-chk-party-role-${p.id}`,
          severity: 'warning',
          section: 'Parties Consistency',
          message: `Party role "${p.roleLabel.trim()}" does not appear in the operative clauses or recitals.`,
        });
      }
    }
  }

  return issues;
}
