// Isolated TypeScript definitions for the District Courts Drafting (जिला न्यायालय अभिलेखन) module.
// Kept strictly separate from High Court types so nothing in the High Court workflow is affected.

export type DistrictNumeralMode = 'hindi' | 'latin';

export type DistrictLineSpacing = 1.15 | 1.5 | 2.0;

export type DistrictCriminalRegime = 'none' | 'bns_bnss' | 'ipc_crpc';

export type DistrictPartyRelation = 'पुत्र' | 'पुत्री' | 'पत्नी' | 'द्वारा' | '';

export interface DistrictPartyMember {
  id: string;
  name: string;
  relationType: DistrictPartyRelation;
  relationName: string;
  age: string;
  occupation: string;
  address: string;
}

export interface DistrictNumberedParagraph {
  id: string;
  text: string;
}

export interface DistrictPrayerClause {
  id: string;
  text: string;
}

export interface DistrictPageMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface DistrictPageSetup {
  // Always Legal portrait (8.5 x 14 inches) for District Courts
  paperSize: 'LEGAL';
  fontSizePt: number; // 12 to 16pt, default 14pt
  lineSpacing: DistrictLineSpacing; // 1.15 | 1.5 | 2.0, default 1.5
  margins: DistrictPageMargins; // default left 1.5in, others 1in
  pageNumberDigits: DistrictNumeralMode;
  paragraphDigits: DistrictNumeralMode;
}

export interface DistrictDraft {
  id: string;
  templateId: string;
  templateName: string;
  draftTitle: string;
  // Case details
  courtName: string;
  districtPlace: string;
  caseType: string;
  caseNumber: string;
  caseYear: string;
  criminalRegime: DistrictCriminalRegime;
  statutoryProvisions: string;
  // Parties
  firstPartyLabel: string; // e.g., वादी / आवेदक / अभियोजन / परिवादी / अपीलार्थी
  secondPartyLabel: string; // e.g., प्रतिवादी / अनावेदक / आरोपी / अभियुक्त / प्रत्यर्थी
  firstParties: DistrictPartyMember[];
  secondParties: DistrictPartyMember[];
  // Structured sections
  showCauseTitle: boolean;
  factsHeading: string; // e.g. "तथ्य" or "मुख्य कथन"
  facts: DistrictNumberedParagraph[];
  showGroundsSection: boolean;
  groundsHeading: string; // e.g. "आधार"
  grounds: DistrictNumberedParagraph[];
  prayerHeading: string; // e.g. "प्रार्थना"
  prayerIntro: string;
  prayerClauses: DistrictPrayerClause[];
  showVerificationSection: boolean;
  verificationHeading: string; // e.g. "सत्यापन"
  verificationText: string;
  // Sign-off & date/place
  filingPlace: string;
  filingDate: string;
  advocateName: string;
  enrollmentNo: string;
  partySignatureLabel: string; // e.g. "वादी / आवेदक"
  // Formatting & metadata
  pageSetup: DistrictPageSetup;
  status: 'मसौदा' | 'समीक्षित' | 'अंतिम';
  ownerUserId?: string;
  ownerUsername?: string;
  isProtectedExisting?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type DistrictTemplateCategory =
  | 'दीवानी (Civil)'
  | 'दाण्डिक (Criminal)'
  | 'पारिवारिक / अन्य (Family & Misc)'
  | 'कस्टम (Custom)';

export interface DistrictTemplate {
  id: string;
  name: string;
  englishSubtitle: string;
  category: DistrictTemplateCategory;
  supportsCriminalRegime: boolean;
  defaultCaseType: string;
  defaultDraftTitle: string;
  defaultFirstPartyLabel: string;
  defaultSecondPartyLabel: string;
  bnsProvisions?: string;
  ipcProvisions?: string;
  defaultStatutoryProvisions: string;
  showCauseTitle: boolean;
  factsHeading: string;
  facts: string[];
  showGroundsSection: boolean;
  groundsHeading: string;
  grounds: string[];
  prayerHeading: string;
  prayerIntro: string;
  prayerClauses: string[];
  showVerificationSection: boolean;
  verificationHeading: string;
  verificationText: string;
  defaultPartySignatureLabel: string;
  isCustom?: boolean;
  isDeletedOverride?: boolean;
  updatedAt: string;
}

export interface DistrictClauseSnippet {
  id: string;
  title: string;
  category: 'तथ्य' | 'आधार' | 'प्रार्थना' | 'सत्यापन' | 'शपथ-पत्र' | 'सामान्य';
  text: string;
  isCustom?: boolean;
  updatedAt: string;
}

export interface DistrictFinalCheckIssue {
  id: string;
  severity: 'error' | 'warning';
  section: string;
  fieldAnchor?: string;
  message: string;
  suggestion?: string;
}
