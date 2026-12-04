import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FileSpreadsheet,
  FileText,
  FileUp,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  PettyEnglishFont,
  PettyLanguage,
  PettyLineSpacing,
  PettyPaperSize,
  PettyPartyEntityType,
  PettyTemplate,
  PettyTemplateCategory,
} from '../types';
import { extractPettyTemplateFromBytes } from '../templateExtractor';
import { clampPettyFontSize, getDefaultPettyPageSetup, normalizePettyLineSpacing } from '../utils';
import { PettyField } from './PettyField';
import {
  ChamberButton,
  ChamberInput,
  ChamberSelect,
  ModalShell,
  StatusNotice,
} from '../../components/ui/ChamberPrimitives';

interface PettyTemplateEditorModalProps {
  initialTemplate: PettyTemplate | null;
  defaultLanguage: PettyLanguage;
  showStartDrafting?: boolean;
  onClose: () => void;
  onSaveTemplate: (template: PettyTemplate, openDraftImmediately: boolean) => Promise<void>;
}

function createBlankPettyTemplate(language: PettyLanguage): PettyTemplate {
  const isHindi = language === 'hindi';
  const defPage = getDefaultPettyPageSetup(language);
  return {
    id: `pt-tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    language,
    name: '',
    category: 'Custom',
    description: '',
    defaultTitle: '',
    defaultSubTitle: '',
    defaultGoverningLaw: '',
    defaultShowStamp: false,
    defaultIncludeToc: false,
    partiesIntro: isHindi
      ? 'यह दस्तावेज़ आज दिनांक [____] को स्थान [____] पर निम्नलिखित पक्षकारों के मध्य निष्पादित किया जाता है :'
      : 'THIS INSTRUMENT is made and executed on [____] at [____] BY AND BETWEEN:',
    defaultParties: [
      {
        entityType: 'individual',
        roleLabel: isHindi ? 'प्रथम पक्ष' : 'FIRST PARTY',
        namePlaceholder: '[____]',
        parentagePlaceholder: isHindi ? 'पुत्र/पुत्री/पत्नी श्री [____]' : 'S/o / D/o / W/o [____]',
      },
      {
        entityType: 'individual',
        roleLabel: isHindi ? 'द्वितीय पक्ष' : 'SECOND PARTY',
        namePlaceholder: '[____]',
        parentagePlaceholder: isHindi ? 'पुत्र/पुत्री/पत्नी श्री [____]' : 'S/o / D/o / W/o [____]',
      },
    ],
    definedTerms: [],
    recitalsHeading: isHindi ? 'प्रस्तावना' : 'RECITALS',
    recitals: [],
    clausesHeading: isHindi ? 'प्रमुख शर्तें एवं नियम :' : 'NOW THIS INSTRUMENT WITNESSETH AS FOLLOWS:',
    clauses: [
      {
        level: 1,
        heading: '',
        text: isHindi ? '[यहाँ प्रथम खंड का विवरण लिखें।]' : '[Insert operative term here.]',
      },
    ],
    schedules: [],
    executionHeading: isHindi ? 'साक्ष्य एवं हस्ताक्षर' : 'IN WITNESS WHEREOF',
    executionNote: isHindi
      ? 'अतः दोनों पक्षों ने बिना किसी दबाव के निम्न साक्षियों के समक्ष हस्ताक्षर किए हैं।'
      : 'IN WITNESS WHEREOF, the parties hereto have set their respective hands on the date and place first above written.',
    includeWitnesses: true,
    defaultPageSetup: defPage,
    isCustom: true,
    updatedAt: new Date().toISOString(),
  };
}

export const PettyTemplateEditorModal: React.FC<PettyTemplateEditorModalProps> = ({
  initialTemplate,
  defaultLanguage,
  showStartDrafting = true,
  onClose,
  onSaveTemplate,
}) => {
  const isEditing = Boolean(initialTemplate);
  const [tpl, setTpl] = useState<PettyTemplate>(() => {
    if (initialTemplate) {
      return {
        ...initialTemplate,
        defaultParties: initialTemplate.defaultParties.map((p) => ({ ...p })),
        definedTerms: initialTemplate.definedTerms.map((d) => ({ ...d })),
        recitals: [...initialTemplate.recitals],
        clauses: initialTemplate.clauses.map((c) => ({ ...c })),
        schedules: initialTemplate.schedules.map((s) => ({
          ...s,
          columns: [...s.columns],
          rows: s.rows.map((r) => [...r]),
        })),
        defaultPageSetup: {
          ...getDefaultPettyPageSetup(initialTemplate.language),
          ...(initialTemplate.defaultPageSetup || {}),
          includeTableOfContents:
            initialTemplate.defaultPageSetup?.includeTableOfContents ?? initialTemplate.defaultIncludeToc,
        },
      };
    }
    return createBlankPettyTemplate(defaultLanguage);
  });

  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [extractSummary, setExtractSummary] = useState<string | null>(
    initialTemplate?.sourceFormatSummary || null
  );
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isHindi = tpl.language === 'hindi';
  const pageSetup = useMemo(
    () => ({
      ...getDefaultPettyPageSetup(tpl.language),
      ...(tpl.defaultPageSetup || {}),
    }),
    [tpl.language, tpl.defaultPageSetup]
  );

  const categories: PettyTemplateCategory[] = isHindi
    ? ['संविदा एवं अनुबंध', 'संस्था / सोसायटी कार्य', 'सूचना, विलेख एवं अन्य', 'Custom']
    : ['Agreements & Contracts', 'Society & Organisation', 'Notices, Deeds & Misc', 'Custom'];

  const handleFileExtract = async (file: File) => {
    setErrorMsg(null);
    setWarnings([]);
    setExtracting(true);
    try {
      const buf = await file.arrayBuffer();
      const result = await extractPettyTemplateFromBytes(new Uint8Array(buf), file.name);
      // Preserve existing id if editing an existing template and replacing from file
      const nextTpl: PettyTemplate = {
        ...result.template,
        id: isEditing && initialTemplate ? initialTemplate.id : result.template.id,
        name: isEditing && tpl.name.trim() ? tpl.name : result.template.name,
      };
      setTpl(nextTpl);
      setExtractSummary(result.summary);
      setWarnings(result.warnings);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to parse uploaded Word / PDF file.');
    } finally {
      setExtracting(false);
    }
  };

  const updatePageSetup = (patch: Partial<typeof pageSetup>) => {
    setTpl((prev) => ({
      ...prev,
      defaultIncludeToc:
        typeof patch.includeTableOfContents === 'boolean'
          ? patch.includeTableOfContents
          : prev.defaultIncludeToc,
      defaultPageSetup: {
        ...getDefaultPettyPageSetup(prev.language),
        ...(prev.defaultPageSetup || {}),
        ...patch,
      },
    }));
  };

  const handleLanguageSwitch = (lang: PettyLanguage) => {
    const defaults = getDefaultPettyPageSetup(lang);
    setTpl((prev) => ({
      ...prev,
      language: lang,
      defaultPageSetup: {
        ...defaults,
        ...(prev.defaultPageSetup || {}),
        paperSize: prev.defaultPageSetup?.paperSize || defaults.paperSize,
        fontSizePt: prev.defaultPageSetup?.fontSizePt || defaults.fontSizePt,
        pageNumberDigits: lang === 'hindi' ? 'hindi' : 'latin',
        clauseDigits: lang === 'hindi' ? 'hindi' : 'latin',
      },
    }));
  };

  const handleSave = async (openDraftImmediately: boolean) => {
    setErrorMsg(null);
    if (!tpl.name.trim()) {
      setErrorMsg(isHindi ? 'कृपया टेम्पलेट का नाम दर्ज करें।' : 'Please enter a Template Name.');
      return;
    }
    if (!tpl.defaultTitle.trim()) {
      setErrorMsg(
        isHindi ? 'कृपया दस्तावेज़ का शीर्षक दर्ज करें।' : 'Please enter a Default Document Title.'
      );
      return;
    }
    setSaving(true);
    try {
      const normalized: PettyTemplate = {
        ...tpl,
        name: tpl.name.trim(),
        defaultTitle: tpl.defaultTitle.trim(),
        isCustom: true,
        isDeletedOverride: false,
        sourceFormatSummary: extractSummary || tpl.sourceFormatSummary,
        updatedAt: new Date().toISOString(),
      };
      await onSaveTemplate(normalized, openDraftImmediately);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      open
      onClose={onClose}
      maxWidthClass="max-w-5xl"
      title={
        isEditing
          ? isHindi
            ? `टेम्पलेट संपादित करें — ${tpl.name || tpl.defaultTitle}`
            : `Edit Template — ${tpl.name || tpl.defaultTitle}`
          : 'Add / Import Petty Template (Word .docx or PDF .pdf)'
      }
      subtitle={
        isEditing
          ? 'Modify format settings, parties, clauses, schedules or replace structure from a Word / PDF file.'
          : 'Upload a Word (.docx) or PDF (.pdf) sample to auto-extract its page size, margins, headings, parties, clauses & tables, or build from scratch.'
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-[#A1A1AA]">
            Templates are stored privately in Petty SQLite storage (`petty_templates`).
          </div>
          <div className="flex items-center gap-2">
            <ChamberButton variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </ChamberButton>
            <ChamberButton
              variant={showStartDrafting ? 'secondary' : 'primary'}
              size="sm"
              disabled={saving}
              onClick={() => void handleSave(false)}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Template'}</span>
            </ChamberButton>
            {showStartDrafting && (
              <ChamberButton
                variant="primary"
                size="sm"
                disabled={saving}
                onClick={() => void handleSave(true)}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save &amp; Start Drafting</span>
              </ChamberButton>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Upload / Format Extraction Box */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFileExtract(file);
          }}
          className={`rounded-2xl border-2 border-dashed p-4 transition-colors ${
            dragActive
              ? 'border-[#C59B43] dark:border-[#1677FF] bg-[#C59B43]/10 dark:bg-[#1677FF]/10'
              : 'border-slate-300 dark:border-[#20232B] bg-slate-50/70 dark:bg-[#0B0B0B]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-[#0A1628]/10 dark:bg-[#1677FF]/15 text-[#0A1628] dark:text-[#60A5FA]">
                <FileUp className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {isEditing
                    ? 'Optional: Re-extract Format from Word (.docx) or PDF (.pdf)'
                    : 'Extract Format & Clauses from Word (.docx) or PDF (.pdf)'}
                </div>
                <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5">
                  100% offline parser — detects Legal/A4 size, margins, font, language (Hindi/English), title, recitals, numbered clauses, defined terms &amp; tables.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".docx,.pdf,.odt,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileExtract(file);
                  e.target.value = '';
                }}
              />
              <ChamberButton
                variant="primary"
                size="sm"
                disabled={extracting}
                onClick={() => fileInputRef.current?.click()}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{extracting ? 'Extracting format...' : 'Choose Word / PDF File'}</span>
              </ChamberButton>
            </div>
          </div>

          {extractSummary && (
            <StatusNotice
              tone="success"
              message={`Extracted Format: ${extractSummary}`}
              className="mt-3"
            />
          )}

          {warnings.length > 0 && (
            <StatusNotice
              tone="warning"
              message={warnings.join(' • ')}
              className="mt-2"
            />
          )}

          {errorMsg && (
            <StatusNotice tone="error" message={errorMsg} className="mt-2" />
          )}
        </div>

        {/* Language & Basic Metadata */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808]">
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
              Template Language
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleLanguageSwitch('english')}
                className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                  tpl.language === 'english'
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-transparent'
                    : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B]'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => handleLanguageSwitch('hindi')}
                className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-semibold border petty-hindi-font transition-colors ${
                  tpl.language === 'hindi'
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-transparent'
                    : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B]'
                }`}
              >
                हिंदी (Devanagari / Mangal)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
              Category
            </label>
            <ChamberSelect
              selectSize="sm"
              value={tpl.category}
              onChange={(e) => setTpl((p) => ({ ...p, category: e.target.value as PettyTemplateCategory }))}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </ChamberSelect>
          </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                Template Name *
              </label>
              <PettyField
                language={tpl.language}
                value={tpl.name}
                onChange={(v) => setTpl((p) => ({ ...p, name: v }))}
                placeholder={isHindi ? 'जैसे: दुकान किराया अनुबंध प्रारूप' : 'e.g. Commercial Shop Lease Format'}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                Default Document Heading / Title *
              </label>
              <PettyField
                language={tpl.language}
                value={tpl.defaultTitle}
                onChange={(v) => setTpl((p) => ({ ...p, defaultTitle: v }))}
                placeholder={isHindi ? 'जैसे: किराया अनुबंध पत्र' : 'e.g. COMMERCIAL LEASE AGREEMENT'}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                Default Subtitle
              </label>
              <PettyField
                language={tpl.language}
                value={tpl.defaultSubTitle}
                onChange={(v) => setTpl((p) => ({ ...p, defaultSubTitle: v }))}
                placeholder={isHindi ? '(वैकल्पिक उप-शीर्षक)' : '(Optional subtitle)'}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                Governing Law / Act (Editable)
              </label>
              <PettyField
                language={tpl.language}
                value={tpl.defaultGoverningLaw}
                onChange={(v) => setTpl((p) => ({ ...p, defaultGoverningLaw: v }))}
                placeholder={isHindi ? 'जैसे: संपत्ति अंतरण अधिनियम, १८८२' : 'e.g. Indian Contract Act, 1872'}
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1 text-slate-600 dark:text-slate-300">
                Description
              </label>
              <PettyField
                language={tpl.language}
                value={tpl.description}
                onChange={(v) => setTpl((p) => ({ ...p, description: v }))}
                placeholder={isHindi ? 'टेम्पलेट का संक्षिप्त विवरण' : 'Short summary of when to use this template'}
              />
            </div>

            <div className="md:col-span-2 flex flex-wrap gap-5 pt-1">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={tpl.defaultShowStamp}
                  onChange={(e) => setTpl((p) => ({ ...p, defaultShowStamp: e.target.checked }))}
                />
                <span>Include Stamp Paper Details Section</span>
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(pageSetup.includeTableOfContents)}
                  onChange={(e) => updatePageSetup({ includeTableOfContents: e.target.checked })}
                />
                <span>Include Table of Contents (TOC)</span>
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={tpl.includeWitnesses}
                  onChange={(e) => setTpl((p) => ({ ...p, includeWitnesses: e.target.checked }))}
                />
                <span>Include Witnesses Block</span>
              </label>
            </div>
          </div>

          {/* Extracted / Default Page Format */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Page Format &amp; Typography Defaults
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1">Paper Size</label>
                <ChamberSelect
                  selectSize="sm"
                  value={pageSetup.paperSize}
                  onChange={(e) => updatePageSetup({ paperSize: e.target.value as PettyPaperSize })}
                >
                  <option value="A4">A4 (8.27" × 11.69")</option>
                  <option value="LEGAL">Legal (8.5" × 14")</option>
                </ChamberSelect>
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1">Font</label>
                {isHindi ? (
                  <ChamberInput
                    readOnly
                    inputSize="sm"
                    value="Mangal (Noto fallback)"
                    className="bg-slate-100 dark:bg-[#101010]"
                  />
                ) : (
                  <ChamberSelect
                    selectSize="sm"
                    value={pageSetup.englishFont}
                    onChange={(e) => updatePageSetup({ englishFont: e.target.value as PettyEnglishFont })}
                  >
                    <option value="Times New Roman">Times New Roman</option>
                    <option value="Calibri">Calibri</option>
                    <option value="Arial">Arial</option>
                    <option value="Cambria">Cambria</option>
                  </ChamberSelect>
                )}
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1">Font Size (pt)</label>
                <ChamberInput
                  type="number"
                  inputSize="sm"
                  min={10}
                  max={18}
                  value={pageSetup.fontSizePt}
                  onChange={(e) =>
                    updatePageSetup({
                      fontSizePt: clampPettyFontSize(Number(e.target.value), tpl.language),
                    })
                  }
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1">Line Spacing</label>
                <ChamberSelect
                  selectSize="sm"
                  value={pageSetup.lineSpacing}
                  onChange={(e) =>
                    updatePageSetup({
                      lineSpacing: normalizePettyLineSpacing(Number(e.target.value)) as PettyLineSpacing,
                    })
                  }
                >
                  <option value={1.15}>1.15</option>
                  <option value={1.5}>1.5</option>
                  <option value={2.0}>2.0</option>
                </ChamberSelect>
              </div>

              {(['left', 'right', 'top', 'bottom'] as const).map((side) => (
                <div key={side}>
                  <label className="block text-[11px] text-slate-500 dark:text-[#A1A1AA] mb-1 capitalize">
                    {side} Margin (in)
                  </label>
                  <ChamberInput
                    type="number"
                    inputSize="sm"
                    step={0.1}
                    min={0.4}
                    max={2.5}
                    value={pageSetup.margins[side]}
                    onChange={(e) =>
                      updatePageSetup({
                        margins: {
                          ...pageSetup.margins,
                          [side]: Math.max(0.4, Math.min(2.5, Number(e.target.value) || 1)),
                        },
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Parties Intro & Party Roles */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Parties &amp; Intro
              </h4>
              <ChamberButton
                variant="secondary"
                size="sm"
                onClick={() =>
                  setTpl((p) => ({
                    ...p,
                    defaultParties: [
                      ...p.defaultParties,
                      {
                        entityType: 'individual',
                        roleLabel: isHindi ? `पक्षकार ${p.defaultParties.length + 1}` : `PARTY ${p.defaultParties.length + 1}`,
                        namePlaceholder: '[____]',
                        parentagePlaceholder: isHindi ? 'पुत्र/पत्नी श्री [____]' : 'S/o / D/o / W/o [____]',
                      },
                    ],
                  }))
                }
              >
                <Plus className="w-3 h-3" /> Add Party Role
              </ChamberButton>
            </div>

            <PettyField
              language={tpl.language}
              multiline
              rows={2}
              value={tpl.partiesIntro}
              onChange={(v) => setTpl((p) => ({ ...p, partiesIntro: v }))}
              placeholder="Opening parties line..."
            />

            <div className="space-y-2">
              {tpl.defaultParties.map((pt, idx) => (
                <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <div className="md:col-span-2">
                    <ChamberSelect
                      selectSize="sm"
                      value={pt.entityType}
                      onChange={(e) => {
                        const val = e.target.value as PettyPartyEntityType;
                        setTpl((p) => ({
                          ...p,
                          defaultParties: p.defaultParties.map((x, i) => (i === idx ? { ...x, entityType: val } : x)),
                        }));
                      }}
                    >
                      <option value="individual">Individual</option>
                      <option value="firm">Firm</option>
                      <option value="company">Company</option>
                      <option value="society">Society</option>
                    </ChamberSelect>
                  </div>
                  <div className="md:col-span-4">
                    <PettyField
                      language={tpl.language}
                      value={pt.roleLabel}
                      onChange={(v) =>
                        setTpl((p) => ({
                          ...p,
                          defaultParties: p.defaultParties.map((x, i) => (i === idx ? { ...x, roleLabel: v } : x)),
                        }))
                      }
                      placeholder="Role label (e.g. LESSOR)"
                    />
                  </div>
                  <div className="md:col-span-5">
                    <PettyField
                      language={tpl.language}
                      value={pt.namePlaceholder}
                      onChange={(v) =>
                        setTpl((p) => ({
                          ...p,
                          defaultParties: p.defaultParties.map((x, i) => (i === idx ? { ...x, namePlaceholder: v } : x)),
                        }))
                      }
                      placeholder="Name placeholder"
                    />
                  </div>
                  <div className="md:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setTpl((p) => ({
                          ...p,
                          defaultParties: p.defaultParties.filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recitals */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Recitals ({tpl.recitals.length})
              </h4>
              <ChamberButton
                variant="secondary"
                size="sm"
                onClick={() => setTpl((p) => ({ ...p, recitals: [...p.recitals, ''] }))}
              >
                <Plus className="w-3 h-3" /> Add Recital
              </ChamberButton>
            </div>
            {tpl.recitals.map((rec, idx) => (
              <div key={idx} className="flex gap-2 items-start">
                <div className="flex-1">
                  <PettyField
                    language={tpl.language}
                    multiline
                    rows={2}
                    value={rec}
                    onChange={(v) =>
                      setTpl((p) => ({
                        ...p,
                        recitals: p.recitals.map((x, i) => (i === idx ? v : x)),
                      }))
                    }
                    placeholder={isHindi ? 'चूँकि ...' : 'WHEREAS ...'}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setTpl((p) => ({ ...p, recitals: p.recitals.filter((_, i) => i !== idx) }))
                  }
                  className="p-1.5 text-red-600 dark:text-red-400 mt-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Operative Clauses & Chapters */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Clauses &amp; Chapters ({tpl.clauses.length})
              </h4>
              <ChamberButton
                variant="primary"
                size="sm"
                onClick={() =>
                  setTpl((p) => ({
                    ...p,
                    clauses: [...p.clauses, { level: 1, heading: '', text: '' }],
                  }))
                }
              >
                <Plus className="w-3 h-3" /> Add Clause
              </ChamberButton>
            </div>

            <div className="space-y-2.5">
              {tpl.clauses.map((cl, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-50/70 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2"
                >
                  <div className="flex flex-wrap items-center gap-2 justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-slate-500 dark:text-[#A1A1AA]">#{idx + 1}</span>
                      <ChamberSelect
                        selectSize="sm"
                        value={cl.level}
                        onChange={(e) => {
                          const lvl = Number(e.target.value) as 1 | 2 | 3;
                          setTpl((p) => ({
                            ...p,
                            clauses: p.clauses.map((x, i) => (i === idx ? { ...x, level: lvl } : x)),
                          }));
                        }}
                        className="w-auto"
                      >
                        <option value={1}>Level 1 (Main Clause)</option>
                        <option value={2}>Level 2 (Sub-clause)</option>
                        <option value={3}>Level 3 (Item)</option>
                      </ChamberSelect>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setTpl((p) => {
                            const next = [...p.clauses];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return { ...p, clauses: next };
                          })
                        }
                        className="p-1.5 rounded-xl hover:bg-slate-200 dark:hover:bg-[#16181E] disabled:opacity-40 transition-colors"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === tpl.clauses.length - 1}
                        onClick={() =>
                          setTpl((p) => {
                            const next = [...p.clauses];
                            [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                            return { ...p, clauses: next };
                          })
                        }
                        className="p-1.5 rounded-xl hover:bg-slate-200 dark:hover:bg-[#16181E] disabled:opacity-40 transition-colors"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTpl((p) => ({
                            ...p,
                            clauses: p.clauses.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {cl.level === 1 && (
                      <PettyField
                        language={tpl.language}
                        value={cl.chapterTitle || ''}
                        onChange={(v) =>
                          setTpl((p) => ({
                            ...p,
                            clauses: p.clauses.map((x, i) => (i === idx ? { ...x, chapterTitle: v || undefined } : x)),
                          }))
                        }
                        placeholder="Optional Chapter Heading (e.g. CHAPTER I / अध्याय १)"
                      />
                    )}
                    <PettyField
                      language={tpl.language}
                      value={cl.heading || ''}
                      onChange={(v) =>
                        setTpl((p) => ({
                          ...p,
                          clauses: p.clauses.map((x, i) => (i === idx ? { ...x, heading: v || undefined } : x)),
                        }))
                      }
                      placeholder="Optional Clause Title"
                    />
                  </div>

                  <PettyField
                    language={tpl.language}
                    multiline
                    rows={2}
                    value={cl.text}
                    onChange={(v) =>
                      setTpl((p) => ({
                        ...p,
                        clauses: p.clauses.map((x, i) => (i === idx ? { ...x, text: v } : x)),
                      }))
                    }
                    placeholder="Clause body text..."
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Schedule Tables */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Schedules / Tables ({tpl.schedules.length})
              </h4>
              <ChamberButton
                variant="secondary"
                size="sm"
                onClick={() =>
                  setTpl((p) => ({
                    ...p,
                    schedules: [
                      ...p.schedules,
                      {
                        title: isHindi ? `अनुसूची-${p.schedules.length + 1}` : `SCHEDULE ${p.schedules.length + 1}`,
                        columns: isHindi ? ['विवरण', 'जानकारी'] : ['Particulars', 'Details'],
                        rows: [['[____]', '[____]']],
                      },
                    ],
                  }))
                }
              >
                <Plus className="w-3 h-3" /> Add Schedule Table
              </ChamberButton>
            </div>

            {tpl.schedules.map((sch, sIdx) => (
              <div key={sIdx} className="p-3 rounded-xl bg-slate-50/70 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1">
                    <PettyField
                      language={tpl.language}
                      value={sch.title}
                      onChange={(v) =>
                        setTpl((p) => ({
                          ...p,
                          schedules: p.schedules.map((x, i) => (i === sIdx ? { ...x, title: v } : x)),
                        }))
                      }
                      placeholder="Schedule title"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setTpl((p) => ({
                        ...p,
                        schedules: p.schedules.filter((_, i) => i !== sIdx),
                      }))
                    }
                    className="p-1.5 text-red-600 dark:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                  Columns: {sch.columns.join(' | ')} · {sch.rows.length} row(s)
                </div>
              </div>
            ))}
          </div>

          {/* Execution Note */}
          <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Execution &amp; Closing Block
            </h4>
            <PettyField
              language={tpl.language}
              value={tpl.executionHeading}
              onChange={(v) => setTpl((p) => ({ ...p, executionHeading: v }))}
              placeholder="Execution heading"
            />
            <PettyField
              language={tpl.language}
              multiline
              rows={2}
              value={tpl.executionNote}
              onChange={(v) => setTpl((p) => ({ ...p, executionNote: v }))}
              placeholder="IN WITNESS WHEREOF..."
            />
          </div>
      </div>
    </ModalShell>
  );
};
