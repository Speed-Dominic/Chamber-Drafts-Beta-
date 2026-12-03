import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  BookMarked,
  ClipboardCheck,
  Copy,
  FileDown,
  FilePlus2,
  FolderOpen,
  Landmark,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import '../styles.css';
import {
  ChamberHeroBanner,
  SurfaceCard,
} from '../../components/ui/ChamberPrimitives';
import type { ChamberUser, SecuritySettings } from '../../types/legal';
import type {
  DistrictClauseSnippet,
  DistrictCriminalRegime,
  DistrictDraft,
  DistrictLineSpacing,
  DistrictNumeralMode,
  DistrictPartyMember,
  DistrictPartyRelation,
  DistrictTemplate,
  DistrictTemplateCategory,
} from '../types';
import {
  DEFAULT_DISTRICT_SNIPPETS,
  DISTRICT_CASE_TYPE_SUGGESTIONS,
  DISTRICT_COURT_NAME_SUGGESTIONS,
  DISTRICT_TEMPLATES,
} from '../templates';
import {
  DEFAULT_DISTRICT_PAGE_SETUP,
  clampDistrictFontSize,
  createDraftFromTemplate,
  createEmptyDistrictParty,
  detectMangalFontAvailable,
  formatDistrictNumeral,
  formatDistrictSubClause,
  normalizeLineSpacing,
  runDistrictFinalCheck,
} from '../utils';
import {
  deleteDistrictDraft,
  deleteDistrictSnippet,
  deleteDistrictTemplate,
  duplicateDistrictDraft,
  fetchDistrictBootstrap,
  saveDistrictDraft,
  saveDistrictSnippet,
  saveDistrictTemplate,
} from '../districtApiClient';
import { downloadDistrictDocx } from '../districtDocxExporter';
import { HindiField } from './HindiField';
import { LegalPagePreview, triggerDistrictPrintPdf } from './LegalPagePreview';
import {
  FinalCheckPanel,
  cleanDraftDoubledSpaces,
  cleanDraftLatinPunctuation,
} from './FinalCheckPanel';

interface DistrictDraftingViewProps {
  settings: SecuritySettings;
  currentUser: ChamberUser | null;
}

const LOCAL_MIRROR_KEY = 'chamber-district-courts-mirror-v1';

const PARTY_ROLE_PRESETS: Array<{ label: string; first: string; second: string; sign: string }> = [
  { label: 'वादी / प्रतिवादी', first: 'वादी', second: 'प्रतिवादी', sign: 'वादी' },
  { label: 'आवेदक / अनावेदक', first: 'आवेदक', second: 'अनावेदक', sign: 'आवेदक' },
  {
    label: 'आवेदक / मध्य प्रदेश शासन',
    first: 'आवेदक',
    second: 'मध्य प्रदेश शासन',
    sign: 'आवेदक',
  },
  { label: 'परिवादी / अभियुक्त', first: 'परिवादी', second: 'अभियुक्त', sign: 'परिवादी' },
  { label: 'अपीलार्थी / प्रत्यर्थी', first: 'अपीलार्थी', second: 'प्रत्यर्थी', sign: 'अपीलार्थी' },
  { label: 'वादी / आपत्तिकर्ता', first: 'वादी', second: 'आपत्तिकर्ता', sign: 'आपत्तिकर्ता' },
];

const PARTY_RELATIONS: DistrictPartyRelation[] = ['पुत्र', 'पुत्री', 'पत्नी', 'द्वारा', ''];

const SNIPPET_CATEGORIES: DistrictClauseSnippet['category'][] = [
  'तथ्य',
  'आधार',
  'प्रार्थना',
  'सत्यापन',
  'शपथ-पत्र',
  'सामान्य',
];

export const DistrictDraftingView: React.FC<DistrictDraftingViewProps> = ({ settings }) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mangalMissing, setMangalMissing] = useState<boolean>(false);

  const [drafts, setDrafts] = useState<DistrictDraft[]>([]);
  const [customTemplates, setCustomTemplates] = useState<DistrictTemplate[]>([]);
  const [snippets, setSnippets] = useState<DistrictClauseSnippet[]>(DEFAULT_DISTRICT_SNIPPETS);

  const [activeDraft, setActiveDraft] = useState<DistrictDraft>(() =>
    createDraftFromTemplate(DISTRICT_TEMPLATES[0], {
      advocateName: settings.advocateName,
      enrollmentNo: settings.enrollmentNo,
      chamberLocation: settings.chamberLocation,
    })
  );

  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved');
  const [saveMessage, setSaveMessage] = useState<string>('');
  const [editorTab, setEditorTab] = useState<'case' | 'body' | 'layout'>('case');
  const [viewMode, setViewMode] = useState<'split' | 'editor' | 'preview'>('split');

  // Modals / Drawers
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [templateCategoryFilter, setTemplateCategoryFilter] = useState<string>('सभी');
  const [showDraftsModal, setShowDraftsModal] = useState(false);
  const [showSnippetsDrawer, setShowSnippetsDrawer] = useState(false);
  const [snippetCategoryFilter, setSnippetCategoryFilter] = useState<string>('सभी');
  const [showFinalCheckModal, setShowFinalCheckModal] = useState<{
    open: boolean;
    pendingAction?: 'docx' | 'pdf';
  }>({ open: false });

  // New / Edit custom snippet state
  const [newSnippetTitle, setNewSnippetTitle] = useState('');
  const [newSnippetCategory, setNewSnippetCategory] =
    useState<DistrictClauseSnippet['category']>('तथ्य');
  const [newSnippetText, setNewSnippetText] = useState('');
  const [editingSnippetId, setEditingSnippetId] = useState<string | null>(null);

  // Save as custom template prompt
  const [showSaveTemplateDialog, setShowSaveTemplateDialog] = useState(false);
  const [customTemplateName, setCustomTemplateName] = useState('');
  const [customTemplateCategory, setCustomTemplateCategory] =
    useState<DistrictTemplateCategory>('कस्टम (Custom)');

  // Track last focused Hindi textarea/input for caret insertion from Snippets or Cross-Refs
  const focusedTargetRef = useRef<{
    kind: 'fact' | 'ground' | 'prayer' | 'prayerIntro' | 'verification';
    id?: string;
    element: HTMLInputElement | HTMLTextAreaElement;
  } | null>(null);

  const dirtyRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const activeDraftRef = useRef(activeDraft);
  activeDraftRef.current = activeDraft;

  const allTemplates = useMemo<DistrictTemplate[]>(() => {
    const map = new Map<string, DistrictTemplate>();
    for (const t of DISTRICT_TEMPLATES) map.set(t.id, t);
    const pureCustom: DistrictTemplate[] = [];
    for (const ct of customTemplates) {
      if (ct.isDeletedOverride) {
        map.delete(ct.id);
      } else if (map.has(ct.id)) {
        map.set(ct.id, ct);
      } else {
        pureCustom.push(ct);
      }
    }
    return [...pureCustom, ...Array.from(map.values())];
  }, [customTemplates]);

  const currentTemplateMeta = useMemo(
    () => allTemplates.find((t) => t.id === activeDraft.templateId),
    [allTemplates, activeDraft.templateId]
  );

  const finalCheckIssues = useMemo(() => runDistrictFinalCheck(activeDraft), [activeDraft]);
  const errorCount = finalCheckIssues.filter((i) => i.severity === 'error').length;

  // Detect Mangal availability cleanly
  useEffect(() => {
    const check = () => {
      setMangalMissing(!detectMangalFontAvailable());
    };
    check();
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(check);
    }
  }, []);

  // Load isolated District Courts data from backend (/api/district/bootstrap)
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchDistrictBootstrap();
        if (cancelled) return;
        const loadedDrafts = res.drafts || [];
        const loadedTemplates = res.customTemplates || [];
        const loadedSnippets =
          res.snippets && res.snippets.length > 0 ? res.snippets : DEFAULT_DISTRICT_SNIPPETS;

        setDrafts(loadedDrafts);
        setCustomTemplates(loadedTemplates);
        setSnippets(loadedSnippets);

        if (loadedDrafts.length > 0) {
          setActiveDraft(loadedDrafts[0]);
        } else {
          // Check local fallback mirror in case user drafted before saving
          try {
            const raw = localStorage.getItem(LOCAL_MIRROR_KEY);
            if (raw) {
              const parsed = JSON.parse(raw) as { activeDraft?: DistrictDraft };
              if (parsed?.activeDraft?.id) {
                setActiveDraft(parsed.activeDraft);
              }
            }
          } catch {
            // Ignore malformed local mirror
          }
        }
        dirtyRef.current = false;
        setSaveStatus('saved');
      } catch (err: unknown) {
        if (cancelled) return;
        setLoadError(
          err instanceof Error ? err.message : 'जिला न्यायालय अभिलेख लोड नहीं हो सके।'
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistDraft = useCallback(async (draftToSave: DistrictDraft) => {
    setSaveStatus('saving');
    try {
      localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify({ activeDraft: draftToSave }));
    } catch {
      // Ignore storage quota issues
    }
    try {
      const saved = await saveDistrictDraft({
        ...draftToSave,
        updatedAt: new Date().toISOString(),
      });
      setDrafts((prev) => {
        const exists = prev.some((d) => d.id === saved.id);
        return exists
          ? prev.map((d) => (d.id === saved.id ? saved : d))
          : [saved, ...prev];
      });
      dirtyRef.current = false;
      setSaveStatus('saved');
      setSaveMessage('सहेजा गया');
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveMessage(err instanceof Error ? err.message : 'सहेजने में त्रुटि');
    }
  }, []);

  // Debounced autosave when draft changes
  useEffect(() => {
    if (!dirtyRef.current) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void persistDraft(activeDraftRef.current);
    }, 1200);
    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, [activeDraft, persistDraft]);

  const updateDraft = useCallback((updater: (prev: DistrictDraft) => DistrictDraft) => {
    dirtyRef.current = true;
    setSaveStatus('dirty');
    setActiveDraft((prev) => updater(prev));
  }, []);

  const handleStartFromTemplate = async (template: DistrictTemplate) => {
    const fresh = createDraftFromTemplate(template, {
      advocateName: activeDraft.advocateName || settings.advocateName,
      enrollmentNo: activeDraft.enrollmentNo || settings.enrollmentNo,
      chamberLocation: activeDraft.districtPlace || settings.chamberLocation,
    });
    if (activeDraft.courtName && activeDraft.courtName !== 'न्यायालय श्रीमान् व्यवहार न्यायाधीश (वरिष्ठ खण्ड), ') {
      fresh.courtName = activeDraft.courtName;
    }
    dirtyRef.current = true;
    setActiveDraft(fresh);
    setShowTemplatesModal(false);
    setEditorTab('case');
    await persistDraft(fresh);
  };

  const handleDuplicateDraft = async (id: string) => {
    try {
      const copy = await duplicateDistrictDraft(id);
      setDrafts((prev) => [copy, ...prev]);
      dirtyRef.current = false;
      setActiveDraft(copy);
      setShowDraftsModal(false);
      setSaveStatus('saved');
      setSaveMessage('प्रतिलिपि तैयार की गई');
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveMessage(err instanceof Error ? err.message : 'प्रतिलिपि बनाने में त्रुटि');
    }
  };

  const handleDeleteDraft = async (id: string) => {
    try {
      await deleteDistrictDraft(id);
      const remaining = drafts.filter((d) => d.id !== id);
      setDrafts(remaining);
      if (activeDraft.id === id) {
        if (remaining.length > 0) {
          setActiveDraft(remaining[0]);
        } else {
          setActiveDraft(
            createDraftFromTemplate(DISTRICT_TEMPLATES[0], {
              advocateName: settings.advocateName,
              enrollmentNo: settings.enrollmentNo,
              chamberLocation: settings.chamberLocation,
            })
          );
        }
      }
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveMessage(err instanceof Error ? err.message : 'हटाने में त्रुटि');
    }
  };

  // Paragraph list helpers (Facts & Grounds)
  const moveItem = <T,>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return arr;
    const copy = [...arr];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    return copy;
  };

  const insertAtCaretOrAppend = (textToInsert: string, snippetCat?: DistrictClauseSnippet['category']) => {
    const focused = focusedTargetRef.current;
    if (focused && document.contains(focused.element)) {
      const el = focused.element;
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      const before = el.value.slice(0, start);
      const after = el.value.slice(end);
      const sepBefore = before && !before.endsWith(' ') && !before.endsWith('\n') ? ' ' : '';
      const updated = `${before}${sepBefore}${textToInsert}${after}`;

      updateDraft((prev) => {
        if (focused.kind === 'fact' && focused.id) {
          return {
            ...prev,
            facts: prev.facts.map((f) => (f.id === focused.id ? { ...f, text: updated } : f)),
          };
        }
        if (focused.kind === 'ground' && focused.id) {
          return {
            ...prev,
            grounds: prev.grounds.map((g) => (g.id === focused.id ? { ...g, text: updated } : g)),
          };
        }
        if (focused.kind === 'prayer' && focused.id) {
          return {
            ...prev,
            prayerClauses: prev.prayerClauses.map((p) =>
              p.id === focused.id ? { ...p, text: updated } : p
            ),
          };
        }
        if (focused.kind === 'prayerIntro') {
          return { ...prev, prayerIntro: updated };
        }
        if (focused.kind === 'verification') {
          return { ...prev, verificationText: updated };
        }
        return prev;
      });
      return;
    }

    // Fallback: append cleanly into matching section
    updateDraft((prev) => {
      if (snippetCat === 'प्रार्थना') {
        return {
          ...prev,
          prayerClauses: [
            ...prev.prayerClauses,
            { id: `prayer-${Date.now()}`, text: textToInsert },
          ],
        };
      }
      if (snippetCat === 'आधार') {
        return {
          ...prev,
          showGroundsSection: true,
          grounds: [...prev.grounds, { id: `ground-${Date.now()}`, text: textToInsert }],
        };
      }
      if (snippetCat === 'सत्यापन') {
        return {
          ...prev,
          showVerificationSection: true,
          verificationText: textToInsert,
        };
      }
      return {
        ...prev,
        facts: [...prev.facts, { id: `fact-${Date.now()}`, text: textToInsert }],
      };
    });
  };

  const handleSwitchCriminalRegime = (nextRegime: DistrictCriminalRegime) => {
    updateDraft((prev) => {
      let nextProvisions = prev.statutoryProvisions;
      if (currentTemplateMeta?.supportsCriminalRegime) {
        if (nextRegime === 'bns_bnss' && currentTemplateMeta.bnsProvisions) {
          nextProvisions = currentTemplateMeta.bnsProvisions;
        } else if (nextRegime === 'ipc_crpc' && currentTemplateMeta.ipcProvisions) {
          nextProvisions = currentTemplateMeta.ipcProvisions;
        }
      }
      return {
        ...prev,
        criminalRegime: nextRegime,
        statutoryProvisions: nextProvisions,
      };
    });
  };

  const handleExportAction = async (kind: 'docx' | 'pdf', bypassCheck = false) => {
    if (!bypassCheck && finalCheckIssues.length > 0) {
      setShowFinalCheckModal({ open: true, pendingAction: kind });
      return;
    }
    setShowFinalCheckModal({ open: false });
    await persistDraft(activeDraft);
    if (kind === 'docx') {
      await downloadDistrictDocx(activeDraft);
    } else {
      triggerDistrictPrintPdf();
    }
  };

  const handleSaveSnippetForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSnippetTitle.trim() || !newSnippetText.trim()) return;
    const item: DistrictClauseSnippet = {
      id: editingSnippetId || `dc-snip-${Date.now()}`,
      title: newSnippetTitle.trim(),
      category: newSnippetCategory,
      text: newSnippetText.trim(),
      isCustom: true,
      updatedAt: new Date().toISOString(),
    };
    const saved = await saveDistrictSnippet(item);
    setSnippets((prev) => {
      const exists = prev.some((s) => s.id === saved.id);
      return exists ? prev.map((s) => (s.id === saved.id ? saved : s)) : [saved, ...prev];
    });
    setNewSnippetTitle('');
    setNewSnippetText('');
    setEditingSnippetId(null);
  };

  const handleDeleteSnippetItem = async (id: string) => {
    await deleteDistrictSnippet(id);
    setSnippets((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSaveCurrentAsTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTemplateName.trim()) return;
    const tpl: DistrictTemplate = {
      id: `dc-tpl-custom-${Date.now()}`,
      name: customTemplateName.trim(),
      englishSubtitle: 'Custom Saved Hindi District Template',
      category: customTemplateCategory,
      supportsCriminalRegime: activeDraft.criminalRegime !== 'none',
      defaultCaseType: activeDraft.caseType,
      defaultDraftTitle: activeDraft.draftTitle,
      defaultFirstPartyLabel: activeDraft.firstPartyLabel,
      defaultSecondPartyLabel: activeDraft.secondPartyLabel,
      defaultStatutoryProvisions: activeDraft.statutoryProvisions,
      showCauseTitle: activeDraft.showCauseTitle,
      factsHeading: activeDraft.factsHeading,
      facts: activeDraft.facts.map((f) => f.text),
      showGroundsSection: activeDraft.showGroundsSection,
      groundsHeading: activeDraft.groundsHeading,
      grounds: activeDraft.grounds.map((g) => g.text),
      prayerHeading: activeDraft.prayerHeading,
      prayerIntro: activeDraft.prayerIntro,
      prayerClauses: activeDraft.prayerClauses.map((p) => p.text),
      showVerificationSection: activeDraft.showVerificationSection,
      verificationHeading: activeDraft.verificationHeading,
      verificationText: activeDraft.verificationText,
      defaultPartySignatureLabel: activeDraft.partySignatureLabel,
      isCustom: true,
      updatedAt: new Date().toISOString(),
    };
    const saved = await saveDistrictTemplate(tpl);
    setCustomTemplates((prev) => [saved, ...prev]);
    setCustomTemplateName('');
    setShowSaveTemplateDialog(false);
  };

  const updatePartyField = (
    side: 'firstParties' | 'secondParties',
    partyId: string,
    field: keyof DistrictPartyMember,
    val: string
  ) => {
    updateDraft((prev) => ({
      ...prev,
      [side]: prev[side].map((p) => (p.id === partyId ? { ...p, [field]: val } : p)),
    }));
  };

  const paraDigitMode = activeDraft.pageSetup.paragraphDigits || 'hindi';

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-600 dark:text-[#A1A1AA] district-hindi-font">
        जिला न्यायालय अभिलेखन कार्यक्षेत्र लोड हो रहा है...
      </div>
    );
  }

  return (
    <div className="space-y-4 district-hindi-font">
      {/* Mangal Font Missing Warning */}
      {mangalMissing && (
        <div className="px-4 py-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <span className="font-bold">चेतावनी — Mangal फ़ॉन्ट उपलब्ध नहीं है:</span> इस सिस्टम पर
            &quot;Mangal&quot; फ़ॉन्ट स्थापित नहीं मिला। अस्थायी रूप से ऑफ़लाइन बंडल किया गया{' '}
            &quot;Noto Sans Devanagari&quot; फ़ॉन्ट दिखाया जा रहा है। Windows / Word में सटीक न्यायालयीन
            प्रारूपण के लिए कृपया सिस्टम में <strong>Mangal</strong> फ़ॉन्ट सुनिश्चित करें।
          </div>
        </div>
      )}

      {loadError && (
        <div className="px-4 py-3 rounded-xl border border-red-300 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-200 text-xs">
          {loadError}
        </div>
      )}

      {/* Home-Style Hero Banner */}
      <ChamberHeroBanner
        compact
        icon={Landmark}
        title={activeDraft.draftTitle || activeDraft.templateName || 'जिला न्यायालय हिंदी प्रारूपण'}
        subtitle={`${activeDraft.courtName || 'जिला एवं सत्र न्यायालय'} · Legal Paper (8.5" × 14") · Mangal Unicode`}
        contextChips={
          <>
            <span
              className={`inline-flex items-center px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular ${
                saveStatus === 'error'
                  ? 'text-red-200 dark:text-red-400'
                  : saveStatus === 'saving' || saveStatus === 'dirty'
                    ? 'text-amber-200 dark:text-amber-300'
                    : 'text-emerald-200 dark:text-emerald-300'
              }`}
            >
              {saveStatus === 'saving'
                ? 'सहेजा जा रहा है...'
                : saveStatus === 'dirty'
                  ? 'असहेजे परिवर्तन'
                  : saveStatus === 'error'
                    ? saveMessage || 'त्रुटि'
                    : 'स्वतः सहेजा गया'}
            </span>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {drafts.length} सहेजे गए मसौदे
            </span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowTemplatesModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>नया मसौदा / टेम्पलेट ({allTemplates.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setShowDraftsModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>मसौदे ({drafts.length})</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportAction('docx')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>DOCX (Mangal)</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportAction('pdf')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0A1628] hover:bg-blue-50 dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white text-xs font-semibold whitespace-nowrap transition-all shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>PDF / प्रिंट</span>
            </button>
          </>
        }
      />

      {/* Secondary Action & Quick-Tools Bar */}
      <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSnippetsDrawer((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              showSnippetsDrawer
                ? 'bg-[#1677FF]/10 border-[#1677FF]/40 text-[#1677FF] dark:text-[#60A5FA]'
                : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-800 dark:text-white border-slate-200 dark:border-[#20232B] hover:bg-slate-100 dark:hover:bg-[#101010]'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5" />
            <span>मानक वाक्यांश बैंक</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSaveTemplateDialog(true)}
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border border-slate-200 dark:border-[#20232B] hover:bg-slate-100 dark:hover:bg-[#101010] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            title="वर्तमान मसौदे को कस्टम टेम्पलेट के रूप में सहेजें"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            <span>टेम्पलेट सहेजें</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void persistDraft(activeDraft)}
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-[#0B0B0B] text-slate-800 dark:text-white border border-slate-200 dark:border-[#20232B] hover:bg-slate-100 dark:hover:bg-[#101010] flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>सहेजें</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFinalCheckModal({ open: true })}
            className={`px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              errorCount > 0
                ? 'bg-red-50 dark:bg-red-950/35 border-red-300 dark:border-red-700/60 text-red-800 dark:text-red-200'
                : 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>अंतिम जाँच ({finalCheckIssues.length})</span>
          </button>
        </div>
      </SurfaceCard>

      {/* View Mode Switcher + Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 bg-white dark:bg-[#080808] p-1 rounded-full border border-slate-200 dark:border-[#20232B]">
          <button
            type="button"
            onClick={() => setEditorTab('case')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
              editorTab === 'case'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-600 dark:text-[#A1A1AA] hover:bg-slate-100 dark:hover:bg-[#101010]'
            }`}
          >
            १. प्रकरण व पक्षकार
          </button>
          <button
            type="button"
            onClick={() => setEditorTab('body')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
              editorTab === 'body'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-600 dark:text-[#A1A1AA] hover:bg-slate-100 dark:hover:bg-[#101010]'
            }`}
          >
            २. कंडिकाएँ, आधार व प्रार्थना
          </button>
          <button
            type="button"
            onClick={() => setEditorTab('layout')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              editorTab === 'layout'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-600 dark:text-[#A1A1AA] hover:bg-slate-100 dark:hover:bg-[#101010]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>३. पृष्ठ व फ़ॉन्ट (Legal)</span>
          </button>
        </div>

        <div className="flex items-center gap-1 bg-white dark:bg-[#080808] p-1 rounded-full border border-slate-200 dark:border-[#20232B]">
          <button
            type="button"
            onClick={() => setViewMode('editor')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
              viewMode === 'editor'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-500 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
            }`}
          >
            केवल संपादन
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
              viewMode === 'split'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-500 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
            }`}
          >
            द्वि-स्तंभ
          </button>
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
              viewMode === 'preview'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-500 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
            }`}
          >
            केवल पूर्वावलोकन
          </button>
        </div>
      </div>

      {/* Collapsible Snippet Bank Drawer */}
      {showSnippetsDrawer && (
        <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                मानक हिंदी वाक्यांश बैंक (Reusable Clause Bank)
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                किसी भी कंडिका पर क्लिक कर कर्सर स्थान पर डालें अथवा नया वाक्यांश सहेजें।
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {['सभी', ...SNIPPET_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSnippetCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs ${
                    snippetCategoryFilter === cat
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white font-medium'
                      : 'bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-[#A1A1AA]'
                  }`}
                >
                  {cat}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowSnippetsDrawer(false)}
                className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {snippets
              .filter(
                (s) => snippetCategoryFilter === 'सभी' || s.category === snippetCategoryFilter
              )
              .map((snip) => (
                <div
                  key={snip.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B] flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[#0A1628] dark:text-white">
                        {snip.title}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-[#A1A1AA]">
                        {snip.category}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1 line-clamp-3">
                      {snip.text}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-200/70 dark:border-[#20232B]">
                    <button
                      type="button"
                      onClick={() => insertAtCaretOrAppend(snip.text, snip.category)}
                      className="text-xs font-medium text-[#0A1628] dark:text-[#60A5FA] hover:underline"
                    >
                      + मसौदे में जोड़ें
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSnippetId(snip.id);
                          setNewSnippetTitle(snip.title);
                          setNewSnippetCategory(snip.category);
                          setNewSnippetText(snip.text);
                        }}
                        className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white px-1"
                      >
                        संपादित
                      </button>
                      {snip.isCustom && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteSnippetItem(snip.id)}
                          className="text-[11px] text-red-600 hover:underline px-1"
                        >
                          हटाएँ
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
          </div>

          <form
            onSubmit={handleSaveSnippetForm}
            className="pt-3 border-t border-slate-200 dark:border-[#20232B] grid grid-cols-1 md:grid-cols-12 gap-2 items-end"
          >
            <div className="md:col-span-3">
              <label className="block text-[11px] text-slate-600 dark:text-[#A1A1AA] mb-1">
                शीर्षक
              </label>
              <HindiField
                value={newSnippetTitle}
                onChange={setNewSnippetTitle}
                placeholder="वाक्यांश का शीर्षक"
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-600 dark:text-[#A1A1AA] mb-1">
                श्रेणी
              </label>
              <select
                value={newSnippetCategory}
                onChange={(e) =>
                  setNewSnippetCategory(e.target.value as DistrictClauseSnippet['category'])
                }
                className="w-full px-2 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
              >
                {SNIPPET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-5">
              <label className="block text-[11px] text-slate-600 dark:text-[#A1A1AA] mb-1">
                हिंदी पाठ
              </label>
              <HindiField
                value={newSnippetText}
                onChange={setNewSnippetText}
                placeholder="यहाँ नया मानक हिंदी वाक्यांश लिखें..."
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
              />
            </div>
            <div className="md:col-span-2 flex gap-1">
              <button
                type="submit"
                className="flex-1 py-1.5 px-3 text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white rounded-lg"
              >
                {editingSnippetId ? 'अपडेट करें' : 'जोड़ें'}
              </button>
              {editingSnippetId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSnippetId(null);
                    setNewSnippetTitle('');
                    setNewSnippetText('');
                  }}
                  className="py-1.5 px-2 text-xs rounded-lg border border-slate-300 dark:border-[#20232B]"
                >
                  रद्द
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Main Split / Single Workspace */}
      <div
        className={`grid gap-4 items-start ${
          viewMode === 'split' ? 'grid-cols-1 xl:grid-cols-12' : 'grid-cols-1'
        }`}
      >
        {/* LEFT PANE: EDITOR */}
        {viewMode !== 'preview' && (
          <div
            className={`${
              viewMode === 'split' ? 'xl:col-span-6' : ''
            } space-y-4`}
          >
            {/* TAB 1: CASE DETAILS & PARTIES */}
            {editorTab === 'case' && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                      न्यायालय एवं प्रकरण विवरण
                    </h3>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-[#A1A1AA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeDraft.showCauseTitle}
                        onChange={(e) =>
                          updateDraft((prev) => ({ ...prev, showCauseTitle: e.target.checked }))
                        }
                      />
                      <span>वाद-शीर्षक (Cause Title) दिखाएँ</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      शीघ्र न्यायालय चयन (वैकल्पिक सुझाव)
                    </label>
                    <select
                      value=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const val = e.target.value;
                        updateDraft((prev) => ({ ...prev, courtName: val }));
                      }}
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg mb-2"
                    >
                      <option value="">-- मानक जिला न्यायालय पदनाम चुनें --</option>
                      {DISTRICT_COURT_NAME_SUGGESTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      न्यायालय का पूरा नाम (मुक्त पाठ / Free Text)
                    </label>
                    <HindiField
                      value={activeDraft.courtName}
                      onChange={(val) => updateDraft((prev) => ({ ...prev, courtName: val }))}
                      placeholder="न्यायालय श्रीमान् ... व्यवहार न्यायाधीश वर्ग-1 / जिला एवं सत्र न्यायाधीश"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        जिला / स्थान
                      </label>
                      <HindiField
                        value={activeDraft.districtPlace}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, districtPlace: val }))
                        }
                        placeholder="उदा. जबलपुर (म.प्र.)"
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        प्रकरण का प्रकार
                      </label>
                      <input
                        list="dc-case-types-list"
                        lang="hi"
                        spellCheck={false}
                        value={activeDraft.caseType}
                        onChange={(e) =>
                          updateDraft((prev) => ({ ...prev, caseType: e.target.value }))
                        }
                        className="district-hindi-font w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                      <datalist id="dc-case-types-list">
                        {DISTRICT_CASE_TYPE_SUGGESTIONS.map((ct) => (
                          <option key={ct} value={ct} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        प्रकरण क्रमांक
                      </label>
                      <HindiField
                        value={activeDraft.caseNumber}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, caseNumber: val }))
                        }
                        placeholder="क्रमांक (यदि पंजीबद्ध हो)"
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        वर्ष
                      </label>
                      <HindiField
                        value={activeDraft.caseYear}
                        onChange={(val) => updateDraft((prev) => ({ ...prev, caseYear: val }))}
                        placeholder="2026"
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                      अभिलेख / आवेदन का शीर्षक (रेखांकित मुख्य शीर्षक)
                    </label>
                    <HindiField
                      value={activeDraft.draftTitle}
                      onChange={(val) => updateDraft((prev) => ({ ...prev, draftTitle: val }))}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                    />
                  </div>

                  {/* Statutory Regime selector (especially for Criminal IPC/CrPC vs BNS/BNSS) */}
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-white">
                        विधिक धाराएँ एवं संहिता चयन (संपादनीय)
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSwitchCriminalRegime('bns_bnss')}
                          className={`px-2 py-1 rounded text-[11px] font-medium border ${
                            activeDraft.criminalRegime === 'bns_bnss'
                              ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                              : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                          }`}
                        >
                          BNS / BNSS (2023)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSwitchCriminalRegime('ipc_crpc')}
                          className={`px-2 py-1 rounded text-[11px] font-medium border ${
                            activeDraft.criminalRegime === 'ipc_crpc'
                              ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                              : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                          }`}
                        >
                          IPC / CrPC (1973)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSwitchCriminalRegime('none')}
                          className={`px-2 py-1 rounded text-[11px] font-medium border ${
                            activeDraft.criminalRegime === 'none'
                              ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                              : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                          }`}
                        >
                          दीवानी / अन्य
                        </button>
                      </div>
                    </div>
                    <HindiField
                      value={activeDraft.statutoryProvisions}
                      onChange={(val) =>
                        updateDraft((prev) => ({ ...prev, statutoryProvisions: val }))
                      }
                      placeholder="अधिनियम एवं धाराएँ स्पष्ट लिखें (यहाँ कुछ स्वतः अनुमान नहीं लगाया जाता)"
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                    />
                  </div>
                </div>

                {/* Parties Card */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                      पक्षकार विवरण (बहु-पक्षकार समर्थित)
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {PARTY_ROLE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              firstPartyLabel: preset.first,
                              secondPartyLabel: preset.second,
                              partySignatureLabel: preset.sign,
                            }))
                          }
                          className="px-2 py-1 rounded text-[11px] bg-slate-100 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] hover:border-[#C59B43]"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* First Side Parties */}
                  <div className="space-y-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#0A1628] dark:text-white">
                          प्रथम पक्ष लेबल:
                        </span>
                        <HindiField
                          value={activeDraft.firstPartyLabel}
                          onChange={(val) =>
                            updateDraft((prev) => ({ ...prev, firstPartyLabel: val }))
                          }
                          className="px-2.5 py-1 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md w-44"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            firstParties: [
                              ...prev.firstParties,
                              createEmptyDistrictParty(prev.firstParties.length + 1),
                            ],
                          }))
                        }
                        className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>पक्षकार जोड़ें</span>
                      </button>
                    </div>

                    {activeDraft.firstParties.map((party, idx) => (
                      <div
                        key={party.id}
                        className="p-2.5 rounded-lg bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-600 dark:text-[#A1A1AA]">
                            {activeDraft.firstPartyLabel || 'प्रथम पक्ष'} #
                            {formatDistrictNumeral(idx + 1, paraDigitMode)}
                          </span>
                          {activeDraft.firstParties.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  firstParties: prev.firstParties.filter((p) => p.id !== party.id),
                                }))
                              }
                              className="text-xs text-red-600 hover:underline flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> हटाएँ
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                          <div className="md:col-span-5">
                            <HindiField
                              value={party.name}
                              onChange={(val) =>
                                updatePartyField('firstParties', party.id, 'name', val)
                              }
                              placeholder="पूरा नाम"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <select
                              value={party.relationType}
                              onChange={(e) =>
                                updatePartyField(
                                  'firstParties',
                                  party.id,
                                  'relationType',
                                  e.target.value
                                )
                              }
                              className="w-full px-2 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            >
                              {PARTY_RELATIONS.map((r) => (
                                <option key={r || 'none'} value={r}>
                                  {r || '(कोई नहीं)'}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="md:col-span-5">
                            <HindiField
                              value={party.relationName}
                              onChange={(val) =>
                                updatePartyField('firstParties', party.id, 'relationName', val)
                              }
                              placeholder="पिता / पति का नाम"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <HindiField
                              value={party.age}
                              onChange={(val) =>
                                updatePartyField('firstParties', party.id, 'age', val)
                              }
                              placeholder="आयु"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <HindiField
                              value={party.occupation}
                              onChange={(val) =>
                                updatePartyField('firstParties', party.id, 'occupation', val)
                              }
                              placeholder="व्यवसाय (वैकल्पिक)"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                          <div className="md:col-span-7">
                            <HindiField
                              value={party.address}
                              onChange={(val) =>
                                updatePartyField('firstParties', party.id, 'address', val)
                              }
                              placeholder="पूर्ण पता (निवासी / थाना / जिला)"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Second Side Parties */}
                  <div className="space-y-2.5 p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#0A1628] dark:text-white">
                          द्वितीय पक्ष लेबल:
                        </span>
                        <HindiField
                          value={activeDraft.secondPartyLabel}
                          onChange={(val) =>
                            updateDraft((prev) => ({ ...prev, secondPartyLabel: val }))
                          }
                          className="px-2.5 py-1 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md w-44"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            secondParties: [
                              ...prev.secondParties,
                              createEmptyDistrictParty(prev.secondParties.length + 1),
                            ],
                          }))
                        }
                        className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>पक्षकार जोड़ें</span>
                      </button>
                    </div>

                    {activeDraft.secondParties.map((party, idx) => (
                      <div
                        key={party.id}
                        className="p-2.5 rounded-lg bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-600 dark:text-[#A1A1AA]">
                            {activeDraft.secondPartyLabel || 'द्वितीय पक्ष'} #
                            {formatDistrictNumeral(idx + 1, paraDigitMode)}
                          </span>
                          {activeDraft.secondParties.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  secondParties: prev.secondParties.filter(
                                    (p) => p.id !== party.id
                                  ),
                                }))
                              }
                              className="text-xs text-red-600 hover:underline flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> हटाएँ
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                          <div className="md:col-span-5">
                            <HindiField
                              value={party.name}
                              onChange={(val) =>
                                updatePartyField('secondParties', party.id, 'name', val)
                              }
                              placeholder="पूरा नाम / शासन"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <select
                              value={party.relationType}
                              onChange={(e) =>
                                updatePartyField(
                                  'secondParties',
                                  party.id,
                                  'relationType',
                                  e.target.value
                                )
                              }
                              className="w-full px-2 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            >
                              {PARTY_RELATIONS.map((r) => (
                                <option key={r || 'none'} value={r}>
                                  {r || '(कोई नहीं)'}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="md:col-span-5">
                            <HindiField
                              value={party.relationName}
                              onChange={(val) =>
                                updatePartyField('secondParties', party.id, 'relationName', val)
                              }
                              placeholder="पिता / पति / द्वारा"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <HindiField
                              value={party.age}
                              onChange={(val) =>
                                updatePartyField('secondParties', party.id, 'age', val)
                              }
                              placeholder="आयु"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <HindiField
                              value={party.occupation}
                              onChange={(val) =>
                                updatePartyField('secondParties', party.id, 'occupation', val)
                              }
                              placeholder="व्यवसाय (वैकल्पिक)"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                          <div className="md:col-span-7">
                            <HindiField
                              value={party.address}
                              onChange={(val) =>
                                updatePartyField('secondParties', party.id, 'address', val)
                              }
                              placeholder="पूर्ण पता"
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Advocate, Place & Date */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                    अधिवक्ता, दिनांक एवं प्रस्तुति स्थान
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        अधिवक्ता का नाम
                      </label>
                      <HindiField
                        value={activeDraft.advocateName}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, advocateName: val }))
                        }
                        placeholder="अधिवक्ता का नाम"
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        बार पंजीयन क्रमांक (Enrollment No.)
                      </label>
                      <HindiField
                        value={activeDraft.enrollmentNo}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, enrollmentNo: val }))
                        }
                        placeholder="MP/..../20.."
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        प्रस्तुति स्थान
                      </label>
                      <HindiField
                        value={activeDraft.filingPlace}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, filingPlace: val }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        दिनांक
                      </label>
                      <HindiField
                        value={activeDraft.filingDate}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, filingDate: val }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                        हस्ताक्षरकर्ता पक्षकार लेबल (अंतिम हस्ताक्षर ब्लॉक)
                      </label>
                      <HindiField
                        value={activeDraft.partySignatureLabel}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, partySignatureLabel: val }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: FACTS, GROUNDS, PRAYER, VERIFICATION */}
            {editorTab === 'body' && (
              <div className="space-y-4">
                {/* Facts Section */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#0A1628] dark:text-white">
                        अनुभाग शीर्षक:
                      </span>
                      <HindiField
                        value={activeDraft.factsHeading}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, factsHeading: val }))
                        }
                        className="px-2.5 py-1 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md w-56"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          facts: [
                            ...prev.facts,
                            { id: `fact-${Date.now()}`, text: 'यह कि ' },
                          ],
                        }))
                      }
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>नई कंडिका जोड़ें</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                    कंडिका क्रमांक स्वतः अद्यतन होते हैं (ऊपर/नीचे करने, बीच में जोड़ने या हटाने पर भी)।
                    अंतःसंदर्भ हेतु किसी अन्य कंडिका के लिए &quot;पैरा संदर्भ&quot; बटन दबाएँ।
                  </p>

                  <div className="space-y-3">
                    {activeDraft.facts.map((fact, idx) => (
                      <div
                        key={fact.id}
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0A1628] dark:text-[#60A5FA]">
                            कंडिका {formatDistrictNumeral(idx + 1, paraDigitMode)}.
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            <select
                              value=""
                              onChange={(e) => {
                                const targetId = e.target.value;
                                if (!targetId) return;
                                const marker = `{{पैरा:${targetId}}}`;
                                updateDraft((prev) => ({
                                  ...prev,
                                  facts: prev.facts.map((f) =>
                                    f.id === fact.id
                                      ? { ...f, text: `${f.text} कंडिका ${marker}`.trim() }
                                      : f
                                  ),
                                }));
                              }}
                              className="px-1.5 py-1 text-[11px] bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                              title="दूसरी कंडिका का सुरक्षित क्रॉस-रेफ़रेंस जोड़ें"
                            >
                              <option value="">+ पैरा संदर्भ</option>
                              {activeDraft.facts.map((other, oIdx) => (
                                <option key={other.id} value={other.id}>
                                  कंडिका {formatDistrictNumeral(oIdx + 1, paraDigitMode)}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={() =>
                                updateDraft((prev) => {
                                  const next = [...prev.facts];
                                  next.splice(idx + 1, 0, {
                                    id: `fact-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                    text: 'यह कि ',
                                  });
                                  return { ...prev, facts: next };
                                })
                              }
                              title="नीचे नई कंडिका डालें"
                              className="px-2 py-1 text-[11px] rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B]"
                            >
                              + नीचे
                            </button>

                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  facts: moveItem(prev.facts, idx, -1),
                                }))
                              }
                              className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] disabled:opacity-40"
                              title="ऊपर ले जाएँ"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeDraft.facts.length - 1}
                              onClick={() =>
                                updateDraft((prev) => ({
                                  ...prev,
                                  facts: moveItem(prev.facts, idx, 1),
                                }))
                              }
                              className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] disabled:opacity-40"
                              title="नीचे ले जाएँ"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            {activeDraft.facts.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft((prev) => ({
                                    ...prev,
                                    facts: prev.facts.filter((f) => f.id !== fact.id),
                                  }))
                                }
                                className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                title="कंडिका हटाएँ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <HindiField
                          multiline
                          rows={3}
                          value={fact.text}
                          onFocusField={(el) => {
                            focusedTargetRef.current = { kind: 'fact', id: fact.id, element: el };
                          }}
                          onChange={(val) =>
                            updateDraft((prev) => ({
                              ...prev,
                              facts: prev.facts.map((f) =>
                                f.id === fact.id ? { ...f, text: val } : f
                              ),
                            }))
                          }
                          className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg leading-relaxed"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Optional Grounds Section */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm font-bold text-[#0A1628] dark:text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeDraft.showGroundsSection}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            showGroundsSection: e.target.checked,
                            grounds:
                              e.target.checked && prev.grounds.length === 0
                                ? [{ id: `ground-${Date.now()}`, text: 'यह कि ' }]
                                : prev.grounds,
                          }))
                        }
                      />
                      <span>आधार अनुभाग (Grounds Section) सम्मिलित करें</span>
                    </label>
                    {activeDraft.showGroundsSection && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            grounds: [
                              ...prev.grounds,
                              { id: `ground-${Date.now()}`, text: 'यह कि ' },
                            ],
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> आधार जोड़ें
                      </button>
                    )}
                  </div>

                  {activeDraft.showGroundsSection && (
                    <div className="space-y-2.5">
                      <HindiField
                        value={activeDraft.groundsHeading}
                        onChange={(val) =>
                          updateDraft((prev) => ({ ...prev, groundsHeading: val }))
                        }
                        placeholder="आधार"
                        className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md w-48"
                      />

                      {activeDraft.grounds.map((g, idx) => (
                        <div
                          key={g.id}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold">
                              आधार {formatDistrictNumeral(idx + 1, paraDigitMode)}.
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  updateDraft((prev) => ({
                                    ...prev,
                                    grounds: moveItem(prev.grounds, idx, -1),
                                  }))
                                }
                                className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] disabled:opacity-40"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === activeDraft.grounds.length - 1}
                                onClick={() =>
                                  updateDraft((prev) => ({
                                    ...prev,
                                    grounds: moveItem(prev.grounds, idx, 1),
                                  }))
                                }
                                className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] disabled:opacity-40"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft((prev) => ({
                                    ...prev,
                                    grounds: prev.grounds.filter((x) => x.id !== g.id),
                                  }))
                                }
                                className="p-1 rounded text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <HindiField
                            multiline
                            rows={2}
                            value={g.text}
                            onFocusField={(el) => {
                              focusedTargetRef.current = { kind: 'ground', id: g.id, element: el };
                            }}
                            onChange={(val) =>
                              updateDraft((prev) => ({
                                ...prev,
                                grounds: prev.grounds.map((x) =>
                                  x.id === g.id ? { ...x, text: val } : x
                                ),
                              }))
                            }
                            className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Prayer Section */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                      प्रार्थना (Prayer)
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          prayerClauses: [
                            ...prev.prayerClauses,
                            { id: `prayer-${Date.now()}`, text: '' },
                          ],
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> उप-कंडिका जोड़ें
                    </button>
                  </div>

                  <HindiField
                    value={activeDraft.prayerIntro}
                    onFocusField={(el) => {
                      focusedTargetRef.current = { kind: 'prayerIntro', element: el };
                    }}
                    onChange={(val) => updateDraft((prev) => ({ ...prev, prayerIntro: val }))}
                    placeholder="अतः माननीय न्यायालय से विनम्र प्रार्थना है कि :-"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                  />

                  <div className="space-y-2">
                    {activeDraft.prayerClauses.map((clause, idx) => (
                      <div key={clause.id} className="flex items-start gap-2">
                        <span className="text-xs font-bold pt-2.5 w-8 shrink-0">
                          {formatDistrictSubClause(idx)}
                        </span>
                        <HindiField
                          multiline
                          rows={2}
                          value={clause.text}
                          onFocusField={(el) => {
                            focusedTargetRef.current = {
                              kind: 'prayer',
                              id: clause.id,
                              element: el,
                            };
                          }}
                          onChange={(val) =>
                            updateDraft((prev) => ({
                              ...prev,
                              prayerClauses: prev.prayerClauses.map((p) =>
                                p.id === clause.id ? { ...p, text: val } : p
                              ),
                            }))
                          }
                          className="flex-1 px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                        />
                        {activeDraft.prayerClauses.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((prev) => ({
                                ...prev,
                                prayerClauses: prev.prayerClauses.filter((p) => p.id !== clause.id),
                              }))
                            }
                            className="p-2 text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Verification Section */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <label className="flex items-center gap-2 text-sm font-bold text-[#0A1628] dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeDraft.showVerificationSection}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          showVerificationSection: e.target.checked,
                        }))
                      }
                    />
                    <span>सत्यापन अनुभाग (Verification) सम्मिलित करें</span>
                  </label>
                  {activeDraft.showVerificationSection && (
                    <HindiField
                      multiline
                      rows={3}
                      value={activeDraft.verificationText}
                      onFocusField={(el) => {
                        focusedTargetRef.current = { kind: 'verification', element: el };
                      }}
                      onChange={(val) =>
                        updateDraft((prev) => ({ ...prev, verificationText: val }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                    />
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: PAGE FORMAT & TYPOGRAPHY */}
            {editorTab === 'layout' && (
              <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                      लीगल पृष्ठ एवं मंगल टाइपोग्राफी सेटिंग
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                      पेपर आकार: <strong>Legal (8.5&quot; × 14&quot; / 216 × 356 mm) Portrait</strong> ·
                      फ़ॉन्ट: <strong>Mangal</strong> (ऑफ़लाइन फ़ॉलबैक: Noto Sans Devanagari)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({
                        ...prev,
                        pageSetup: {
                          ...DEFAULT_DISTRICT_PAGE_SETUP,
                          margins: { ...DEFAULT_DISTRICT_PAGE_SETUP.margins },
                        },
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg text-xs border border-slate-300 dark:border-[#20232B] flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> मानक सेटिंग रीसेट
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>मुख्य पाठ आकार (Font Size)</span>
                      <span>{activeDraft.pageSetup.fontSizePt} pt</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={16}
                      step={1}
                      value={activeDraft.pageSetup.fontSizePt}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          pageSetup: {
                            ...prev.pageSetup,
                            fontSizePt: clampDistrictFontSize(Number(e.target.value)),
                          },
                        }))
                      }
                      className="w-full"
                    />
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>12pt</span>
                      <span>14pt (मानक)</span>
                      <span>16pt</span>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                    <span className="block text-xs font-semibold">पंक्ति अंतराल (Line Spacing)</span>
                    <div className="grid grid-cols-3 gap-2">
                      {([1.15, 1.5, 2.0] as DistrictLineSpacing[]).map((ls) => (
                        <button
                          key={ls}
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              pageSetup: {
                                ...prev.pageSetup,
                                lineSpacing: normalizeLineSpacing(ls),
                              },
                            }))
                          }
                          className={`py-2 rounded-lg text-xs font-medium border ${
                            activeDraft.pageSetup.lineSpacing === ls
                              ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                              : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                          }`}
                        >
                          {ls === 1.5 ? '1.5 (मानक)' : ls.toFixed(ls === 1.15 ? 2 : 1)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Margins */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                  <span className="block text-xs font-semibold">
                    पृष्ठ हाशिया (Margins — इंच में · डिफ़ॉल्ट बायाँ 1.5&quot;, अन्य 1.0&quot;)
                  </span>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {(
                      [
                        ['left', 'बायाँ (Left)'],
                        ['right', 'दायाँ (Right)'],
                        ['top', 'ऊपर (Top)'],
                        ['bottom', 'नीचे (Bottom)'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key}>
                        <label className="block text-[11px] text-slate-600 dark:text-[#A1A1AA] mb-1">
                          {label}
                        </label>
                        <input
                          type="number"
                          step={0.1}
                          min={0.4}
                          max={2.5}
                          value={activeDraft.pageSetup.margins[key]}
                          onChange={(e) => {
                            const num = Math.max(0.4, Math.min(2.5, Number(e.target.value) || 1));
                            updateDraft((prev) => ({
                              ...prev,
                              pageSetup: {
                                ...prev.pageSetup,
                                margins: {
                                  ...prev.pageSetup.margins,
                                  [key]: num,
                                },
                              },
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Numeral toggles */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                    <span className="block text-xs font-semibold">
                      पृष्ठ क्रमांक अंक प्रणाली (Bottom Centre)
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['hindi', 'देवनागरी (१, २, ३)'],
                          ['latin', 'अंग्रेज़ी (1, 2, 3)'],
                        ] as Array<[DistrictNumeralMode, string]>
                      ).map(([mode, lbl]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              pageSetup: { ...prev.pageSetup, pageNumberDigits: mode },
                            }))
                          }
                          className={`py-1.5 px-2 rounded-lg text-xs font-medium border ${
                            activeDraft.pageSetup.pageNumberDigits === mode
                              ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                              : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                    <span className="block text-xs font-semibold">कंडिका क्रमांक अंक प्रणाली</span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['hindi', 'देवनागरी (१, २, ३)'],
                          ['latin', 'अंग्रेज़ी (1, 2, 3)'],
                        ] as Array<[DistrictNumeralMode, string]>
                      ).map(([mode, lbl]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() =>
                            updateDraft((prev) => ({
                              ...prev,
                              pageSetup: { ...prev.pageSetup, paragraphDigits: mode },
                            }))
                          }
                          className={`py-1.5 px-2 rounded-lg text-xs font-medium border ${
                            activeDraft.pageSetup.paragraphDigits === mode
                              ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                              : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* RIGHT PANE: WYSIWYG LEGAL PREVIEW */}
        {viewMode !== 'editor' && (
          <div
            className={`${
              viewMode === 'split' ? 'xl:col-span-6 xl:sticky xl:top-4 h-[78vh]' : 'h-[82vh]'
            }`}
          >
            <LegalPagePreview
              draft={activeDraft}
              onRequestPrintPdf={() => void handleExportAction('pdf')}
            />
          </div>
        )}
      </div>

      {/* TEMPLATES MODAL */}
      {showTemplatesModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl max-w-4xl w-full max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0A1628] dark:text-white">
                  जिला न्यायालय हिंदी टेम्पलेट पुस्तकालय
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                  प्रारंभ करने हेतु कोई भी टेम्पलेट चुनें (चयन के बाद प्रत्येक भाग पूर्णतः संपादनीय है)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplatesModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#101010]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-slate-100 dark:border-[#20232B] flex flex-wrap gap-1.5">
              {[
                'सभी',
                'दीवानी (Civil)',
                'दाण्डिक (Criminal)',
                'पारिवारिक / अन्य (Family & Misc)',
                'कस्टम (Custom)',
              ].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTemplateCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium ${
                    templateCategoryFilter === cat
                      ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white'
                      : 'bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-[#A1A1AA]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3">
              {allTemplates
                .filter(
                  (t) =>
                    templateCategoryFilter === 'सभी' || t.category === templateCategoryFilter
                )
                .map((tpl) => (
                  <div
                    key={tpl.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-[#20232B] bg-slate-50/70 dark:bg-[#0B0B0B] flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-bold text-[#0A1628] dark:text-white">
                          {tpl.name}
                        </h4>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200 dark:bg-[#101010] text-slate-700 dark:text-[#A1A1AA] shrink-0">
                          {tpl.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA] mt-0.5">
                        {tpl.englishSubtitle}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1.5">
                        {tpl.defaultDraftTitle}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleStartFromTemplate(tpl)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white hover:opacity-90"
                      >
                        इस टेम्पलेट से नया मसौदा खोलें
                      </button>
                      {tpl.isCustom && (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteDistrictTemplate(tpl.id);
                            setCustomTemplates((prev) => prev.filter((x) => x.id !== tpl.id));
                          }}
                          className="text-xs text-red-600 hover:underline"
                        >
                          हटाएँ
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* SAVED DRAFTS MODAL */}
      {showDraftsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0A1628] dark:text-white">
                  सहेजे गए जिला न्यायालय मसौदे ({drafts.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                  उच्च न्यायालय अभिलेखों से पूर्णतः पृथक स्थानीय संग्रह
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDraftsModal(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#101010]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5">
              {drafts.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  अभी कोई सहेजा गया जिला न्यायालय मसौदा नहीं है। वर्तमान मसौदा स्वतः सहेजा जाएगा अथवा
                  &quot;सहेजें&quot; बटन दबाएँ।
                </div>
              ) : (
                drafts.map((d) => (
                  <div
                    key={d.id}
                    className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                      d.id === activeDraft.id
                        ? 'border-[#C59B43] bg-[#C59B43]/10'
                        : 'border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[#0A1628] dark:text-white truncate">
                        {d.draftTitle || d.templateName}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-[#A1A1AA] truncate">
                        {d.firstParties[0]?.name || d.firstPartyLabel} बनाम{' '}
                        {d.secondParties[0]?.name || d.secondPartyLabel} · {d.districtPlace}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        अंतिम अद्यतन: {new Date(d.updatedAt).toLocaleString('hi-IN')}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          dirtyRef.current = false;
                          setActiveDraft(d);
                          setShowDraftsModal(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white"
                      >
                        खोलें
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDuplicateDraft(d.id)}
                        title="प्रतिलिपि बनाएँ"
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-[#20232B]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDraft(d.id)}
                        title="हटाएँ"
                        className="p-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SAVE AS CUSTOM TEMPLATE DIALOG */}
      {showSaveTemplateDialog && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCurrentAsTemplate}
            className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl max-w-md w-full p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                कस्टम टेम्पलेट के रूप में सहेजें
              </h3>
              <button
                type="button"
                onClick={() => setShowSaveTemplateDialog(false)}
                className="p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs mb-1">टेम्पलेट का नाम</label>
              <HindiField
                value={customTemplateName}
                onChange={setCustomTemplateName}
                placeholder="जैसे — मेरा वसूली वाद प्रारूप"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs mb-1">श्रेणी</label>
              <select
                value={customTemplateCategory}
                onChange={(e) =>
                  setCustomTemplateCategory(e.target.value as DistrictTemplateCategory)
                }
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
              >
                <option value="कस्टम (Custom)">कस्टम (Custom)</option>
                <option value="दीवानी (Civil)">दीवानी (Civil)</option>
                <option value="दाण्डिक (Criminal)">दाण्डिक (Criminal)</option>
                <option value="पारिवारिक / अन्य (Family & Misc)">
                  पारिवारिक / अन्य (Family & Misc)
                </option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSaveTemplateDialog(false)}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-[#20232B]"
              >
                रद्द करें
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white"
              >
                टेम्पलेट सहेजें
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FINAL CHECK MODAL */}
      {showFinalCheckModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="max-w-2xl w-full relative">
            <button
              type="button"
              onClick={() => setShowFinalCheckModal({ open: false })}
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-100 dark:bg-[#101010] text-slate-600 dark:text-[#A1A1AA] z-10"
              aria-label="बंद करें"
            >
              <X className="w-4 h-4" />
            </button>
            <FinalCheckPanel
              issues={finalCheckIssues}
              onFixDoubledSpaces={() => updateDraft((prev) => cleanDraftDoubledSpaces(prev))}
              onFixLatinPunctuation={() =>
                updateDraft((prev) => cleanDraftLatinPunctuation(prev))
              }
              exportActionLabel={
                showFinalCheckModal.pendingAction === 'docx'
                  ? 'DOCX डाउनलोड करें'
                  : showFinalCheckModal.pendingAction === 'pdf'
                    ? 'PDF प्रिंट खोलें'
                    : undefined
              }
              onProceedExport={
                showFinalCheckModal.pendingAction
                  ? () => void handleExportAction(showFinalCheckModal.pendingAction!, true)
                  : undefined
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};
