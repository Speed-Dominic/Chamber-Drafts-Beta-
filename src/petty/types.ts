// Isolated TypeScript definitions for the Petty (विविध / पेटी कार्य) module.
// Completely separate from High Court and District Courts types.

export type PettyLanguage = 'hindi' | 'english';

export type PettyPaperSize = 'LEGAL' | 'A4';

export type PettyEnglishFont = 'Times New Roman' | 'Arial' | 'Calibri' | 'Cambria';

export type PettyLineSpacing = 1.15 | 1.5 | 2.0;

export type PettyNumeralMode = 'hindi' | 'latin';

export type PettyPartyEntityType = 'individual' | 'firm' | 'company' | 'society';

export interface PettyParty {
  id: string;
  entityType: PettyPartyEntityType;
  roleLabel: string; // e.g. "FIRST PARTY / LESSOR", "प्रथम पक्ष / मकान मालिक"
  name: string;
  parentageOrDesignation: string; // e.g. "S/o Shri ...", "Through Authorised Signatory ...", "पुत्र श्री ..."
  address: string;
  idOrPan: string; // optional PAN / Aadhaar / Reg. No.
}

export interface PettyWitness {
  id: string;
  name: string;
  parentage: string;
  address: string;
}

export interface PettyStampDetails {
  applicable: boolean;
  value: string; // plain editable string, e.g. "Rs. 500/-" or "रु. ५००/-" (never auto-calculated)
  serialNumber: string;
  purchaseDate: string;
  purchasedBy: string;
}

export interface PettyDefinedTerm {
  id: string;
  term: string; // e.g. "the Lessor", "Society", "पट्टाकर्ता"
  definition: string;
}

export interface PettyClause {
  id: string;
  level: 1 | 2 | 3; // 1 => "1" / "१", 2 => "1.1" / "१.१", 3 => "(a)" / "(क)"
  chapterTitle?: string; // Optional chapter heading starting at this top-level clause (e.g. Society By-Laws chapters)
  heading?: string;
  text: string;
}

export interface PettyScheduleTable {
  id: string;
  title: string; // e.g. "SCHEDULE I — DESCRIPTION OF PROPERTY" / "अनुसूची-१ : संपत्ति विवरण"
  subtitle?: string;
  columns: string[];
  rows: string[][];
}

export interface PettyPageSetup {
  paperSize: PettyPaperSize; // Default LEGAL for Hindi, A4 for English
  englishFont: PettyEnglishFont; // Used when language === 'english'
  fontSizePt: number; // Default 14pt for Hindi, 12pt for English
  lineSpacing: PettyLineSpacing; // Default 1.5
  margins: {
    top: number;
    right: number;
    bottom: number;
    left: number; // Default 1.5in
  };
  pageNumberDigits: PettyNumeralMode; // Devanagari or Latin for Hindi, Latin for English
  clauseDigits: PettyNumeralMode; // Devanagari or Latin for Hindi, Latin for English
  headerText: string;
  footerText: string;
  includeTableOfContents: boolean;
}

export interface PettyDocument {
  id: string;
  language: PettyLanguage;
  templateId: string;
  templateName: string;
  category: string;
  title: string;
  subTitle: string;
  governingLaw: string; // Editable field, never hard-coded/guessed
  dateText: string;
  placeText: string;
  stampDetails: PettyStampDetails;
  partiesIntro: string; // Optional opening paragraph before parties
  parties: PettyParty[];
  recitalsHeading: string; // "RECITALS / WHEREAS" or "प्रस्तावना"
  recitals: string[]; // Separate recital paragraphs
  clausesHeading: string; // e.g. "OPERATIVE TERMS & COVENANTS" / "शर्तें एवं नियम"
  clauses: PettyClause[];
  definedTerms: PettyDefinedTerm[];
  schedules: PettyScheduleTable[];
  executionHeading: string; // e.g. "IN WITNESS WHEREOF..." / "साक्ष्य में हस्ताक्षर"
  executionNote: string;
  includeWitnesses: boolean;
  witnesses: PettyWitness[];
  advocateName: string;
  advocateEnrollment: string;
  includeAdvocateFooter: boolean;
  pageSetup: PettyPageSetup;
  status: 'Draft' | 'Reviewed' | 'Final';
  ownerUserId?: string;
  ownerUsername?: string;
  isProtectedExisting?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PettyTemplateCategory =
  | 'Agreements & Contracts'
  | 'Society & Organisation'
  | 'Notices, Deeds & Misc'
  | 'संविदा एवं अनुबंध'
  | 'संस्था / सोसायटी कार्य'
  | 'सूचना, विलेख एवं अन्य'
  | 'Custom';

export interface PettyTemplate {
  id: string;
  language: PettyLanguage;
  name: string;
  category: PettyTemplateCategory;
  description: string;
  defaultTitle: string;
  defaultSubTitle: string;
  defaultGoverningLaw: string;
  defaultShowStamp: boolean;
  defaultIncludeToc: boolean;
  partiesIntro: string;
  defaultParties: Array<{
    entityType: PettyPartyEntityType;
    roleLabel: string;
    namePlaceholder: string;
    parentagePlaceholder: string;
  }>;
  definedTerms: Array<{ term: string; definition: string }>;
  recitalsHeading: string;
  recitals: string[];
  clausesHeading: string;
  clauses: Array<{
    level: 1 | 2 | 3;
    chapterTitle?: string;
    heading?: string;
    text: string;
  }>;
  schedules: Array<{
    title: string;
    subtitle?: string;
    columns: string[];
    rows: string[][];
  }>;
  executionHeading: string;
  executionNote: string;
  includeWitnesses: boolean;
  defaultPageSetup?: Partial<PettyPageSetup>;
  sourceFormatSummary?: string;
  isDeletedOverride?: boolean;
  isCustom?: boolean;
  updatedAt: string;
}

export interface PettyClauseSnippet {
  id: string;
  language: PettyLanguage;
  title: string;
  category: string;
  level: 1 | 2 | 3;
  heading?: string;
  text: string;
  isCustom?: boolean;
  updatedAt: string;
}

export interface PettyVersionSnapshot {
  id: string;
  documentId: string;
  label: string;
  createdBy: string;
  createdAt: string;
  snapshot: PettyDocument;
}

export interface PettyFinalCheckIssue {
  id: string;
  severity: 'error' | 'warning';
  section: string;
  message: string;
  suggestion?: string;
}
