import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  BookMarked,
  Briefcase,
  ClipboardCheck,
  Copy,
  FileDown,
  FilePlus2,
  FolderOpen,
  History,
  Indent,
  Outdent,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Sliders,
  Table2,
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
  PettyClauseSnippet,
  PettyDocument,
  PettyEnglishFont,
  PettyLanguage,
  PettyLineSpacing,
  PettyNumeralMode,
  PettyPaperSize,
  PettyPartyEntityType,
  PettyTemplate,
  PettyVersionSnapshot,
} from '../types';
import { DEFAULT_PETTY_ENGLISH_SNIPPETS, PETTY_ENGLISH_TEMPLATES } from '../templatesEnglish';
import { DEFAULT_PETTY_HINDI_SNIPPETS, PETTY_HINDI_TEMPLATES } from '../templatesHindi';
import {
  clampPettyFontSize,
  computeNumberedPettyClauses,
  createEmptyPettyParty,
  createEmptyPettyWitness,
  createPettyDocFromTemplate,
  detectPettyMangalAvailable,
  getDefaultPettyPageSetup,
  normalizePettyLineSpacing,
  runPettyFinalCheck,
} from '../utils';
import {
  createPettyVersion,
  deletePettyDocument,
  deletePettySnippet,
  duplicatePettyDocument,
  fetchPettyBootstrap,
  listPettyVersions,
  savePettyDocument,
  savePettySnippet,
} from '../pettyApiClient';
import { downloadPettyDocx } from '../pettyDocxExporter';
import { PettyField } from './PettyField';
import { PettyPagePreview, triggerPettyPrintPdf } from './PettyPagePreview';
import {
  PettyFinalCheckPanel,
  cleanPettyDoubledSpaces,
  cleanPettyHindiPunctuation,
} from './PettyFinalCheckPanel';

interface PettyDraftingViewProps {
  settings: SecuritySettings;
  currentUser: ChamberUser | null;
  onOpenMasterTemplates?: () => void;
}

const LOCAL_MIRROR_KEY = 'chamber-petty-mirror-v1';

const ENGLISH_FONTS: PettyEnglishFont[] = ['Times New Roman', 'Arial', 'Calibri', 'Cambria'];

export const PettyDraftingView: React.FC<PettyDraftingViewProps> = ({
  settings,
  onOpenMasterTemplates,
}) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mangalMissing, setMangalMissing] = useState(false);

  const [documents, setDocuments] = useState<PettyDocument[]>([]);
  const [customTemplates, setCustomTemplates] = useState<PettyTemplate[]>([]);
  const [snippets, setSnippets] = useState<PettyClauseSnippet[]>([
    ...DEFAULT_PETTY_ENGLISH_SNIPPETS,
    ...DEFAULT_PETTY_HINDI_SNIPPETS,
  ]);

  const [activeDoc, setActiveDoc] = useState<PettyDocument>(() =>
    createPettyDocFromTemplate(PETTY_ENGLISH_TEMPLATES[0], {
      advocateName: settings.advocateName,
      enrollmentNo: settings.enrollmentNo,
      chamberLocation: settings.chamberLocation,
    })
  );

  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved');
  const [saveMessage, setSaveMessage] = useState('');
  const [editorTab, setEditorTab] = useState<'details' | 'clauses' | 'schedules' | 'layout'>('details');
  const [viewMode, setViewMode] = useState<'split' | 'editor' | 'preview'>('split');

  // Modals / Drawers
  const [showNewModal, setShowNewModal] = useState(false);
  const [creationLang, setCreationLang] = useState<PettyLanguage>('english');
  const [templateCatFilter, setTemplateCatFilter] = useState<string>('All');
  const [showSavedModal, setShowSavedModal] = useState(false);
  const [showSnippetsDrawer, setShowSnippetsDrawer] = useState(false);
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [versions, setVersions] = useState<PettyVersionSnapshot[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');

  const [showFinalCheckModal, setShowFinalCheckModal] = useState<{
    open: boolean;
    pendingAction?: 'docx' | 'pdf';
  }>({ open: false });

  // New custom snippet form
  const [newSnippetTitle, setNewSnippetTitle] = useState('');
  const [newSnippetHeading, setNewSnippetHeading] = useState('');
  const [newSnippetText, setNewSnippetText] = useState('');

  const dirtyRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const activeDocRef = useRef(activeDoc);
  activeDocRef.current = activeDoc;

  const isHindi = activeDoc.language === 'hindi';

  const allTemplates = useMemo<PettyTemplate[]>(() => {
    const map = new Map<string, PettyTemplate>();
    for (const t of PETTY_ENGLISH_TEMPLATES) map.set(t.id, t);
    for (const t of PETTY_HINDI_TEMPLATES) map.set(t.id, t);

    const pureCustom: PettyTemplate[] = [];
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

  const numberedClauses = useMemo(
    () =>
      computeNumberedPettyClauses(
        activeDoc.clauses,
        activeDoc.language,
        activeDoc.pageSetup.clauseDigits
      ),
    [activeDoc.clauses, activeDoc.language, activeDoc.pageSetup.clauseDigits]
  );

  const finalCheckIssues = useMemo(() => runPettyFinalCheck(activeDoc), [activeDoc]);
  const errorCount = finalCheckIssues.filter((i) => i.severity === 'error').length;

  useEffect(() => {
    const check = () => setMangalMissing(!detectPettyMangalAvailable());
    check();
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(check);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchPettyBootstrap();
        if (cancelled) return;
        const loadedDocs = res.documents || [];
        setDocuments(loadedDocs);
        setCustomTemplates(res.customTemplates || []);
        const mergedSnippets = [
          ...DEFAULT_PETTY_ENGLISH_SNIPPETS,
          ...DEFAULT_PETTY_HINDI_SNIPPETS,
          ...(res.snippets || []),
        ];
        // Deduplicate by ID
        const uniq = Array.from(new Map(mergedSnippets.map((s) => [s.id, s])).values());
        setSnippets(uniq);

        if (loadedDocs.length > 0) {
          setActiveDoc(loadedDocs[0]);
        } else {
          try {
            const raw = localStorage.getItem(LOCAL_MIRROR_KEY);
            if (raw) {
              const parsed = JSON.parse(raw) as { activeDoc?: PettyDocument };
              if (parsed?.activeDoc?.id) setActiveDoc(parsed.activeDoc);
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
          err instanceof Error ? err.message : 'Unable to load Petty drafting workspace.'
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

  const persistDoc = useCallback(async (docToSave: PettyDocument) => {
    setSaveStatus('saving');
    try {
      localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify({ activeDoc: docToSave }));
    } catch {
      // Ignore quota
    }
    try {
      const saved = await savePettyDocument({
        ...docToSave,
        updatedAt: new Date().toISOString(),
      });
      setDocuments((prev) => {
        const exists = prev.some((d) => d.id === saved.id);
        return exists ? prev.map((d) => (d.id === saved.id ? saved : d)) : [saved, ...prev];
      });
      dirtyRef.current = false;
      setSaveStatus('saved');
      setSaveMessage(saved.language === 'hindi' ? 'सहेजा गया' : 'Saved');
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveMessage(err instanceof Error ? err.message : 'Save error');
    }
  }, []);

  useEffect(() => {
    if (!dirtyRef.current) return;
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      void persistDoc(activeDocRef.current);
    }, 1200);
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [activeDoc, persistDoc]);

  const updateDoc = useCallback((updater: (prev: PettyDocument) => PettyDocument) => {
    dirtyRef.current = true;
    setSaveStatus('dirty');
    setActiveDoc((prev) => updater(prev));
  }, []);

  const handleStartFromTemplate = async (tpl: PettyTemplate) => {
    const fresh = createPettyDocFromTemplate(tpl, {
      advocateName: activeDoc.advocateName || settings.advocateName,
      enrollmentNo: activeDoc.advocateEnrollment || settings.enrollmentNo,
      chamberLocation: settings.chamberLocation,
    });
    dirtyRef.current = true;
    setActiveDoc(fresh);
    setShowNewModal(false);
    setEditorTab('details');
    await persistDoc(fresh);
  };

  const handleDuplicateDoc = async (id: string) => {
    const copy = await duplicatePettyDocument(id);
    setDocuments((prev) => [copy, ...prev]);
    dirtyRef.current = false;
    setActiveDoc(copy);
    setShowSavedModal(false);
  };

  const handleDeleteDoc = async (id: string) => {
    await deletePettyDocument(id);
    const rem = documents.filter((d) => d.id !== id);
    setDocuments(rem);
    if (activeDoc.id === id) {
      if (rem.length > 0) {
        setActiveDoc(rem[0]);
      } else {
        setActiveDoc(
          createPettyDocFromTemplate(PETTY_ENGLISH_TEMPLATES[0], {
            advocateName: settings.advocateName,
            enrollmentNo: settings.enrollmentNo,
            chamberLocation: settings.chamberLocation,
          })
        );
      }
    }
  };

  const handleOpenVersions = async () => {
    setShowVersionsModal(true);
    try {
      const list = await listPettyVersions(activeDoc.id);
      setVersions(list);
    } catch {
      setVersions([]);
    }
  };

  const handleCreateVersionSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistDoc(activeDoc);
    const created = await createPettyVersion(
      activeDoc.id,
      snapshotLabel.trim() || (isHindi ? 'हस्तचालित स्नैपशॉट' : 'Manual Snapshot'),
      activeDoc
    );
    setVersions((prev) => [created, ...prev]);
    setSnapshotLabel('');
  };

  const handleRestoreSnapshot = async (snap: PettyVersionSnapshot) => {
    const restored: PettyDocument = {
      ...snap.snapshot,
      id: activeDoc.id,
      updatedAt: new Date().toISOString(),
    };
    dirtyRef.current = true;
    setActiveDoc(restored);
    setShowVersionsModal(false);
    await persistDoc(restored);
  };

  const handleExportAction = async (kind: 'docx' | 'pdf', bypass = false) => {
    if (!bypass && finalCheckIssues.length > 0) {
      setShowFinalCheckModal({ open: true, pendingAction: kind });
      return;
    }
    setShowFinalCheckModal({ open: false });
    await persistDoc(activeDoc);
    if (kind === 'docx') {
      await downloadPettyDocx(activeDoc);
    } else {
      triggerPettyPrintPdf(activeDoc.pageSetup.paperSize);
    }
  };

  const handleSaveClauseToSnippets = async (clauseId: string) => {
    const cl = activeDoc.clauses.find((c) => c.id === clauseId);
    if (!cl || !cl.text.trim()) return;
    const item: PettyClauseSnippet = {
      id: `pt-snip-${Date.now()}`,
      language: activeDoc.language,
      title: cl.heading?.trim() || cl.text.trim().slice(0, 36),
      category: isHindi ? 'सहेजा खंड' : 'Saved Clause',
      level: cl.level,
      heading: cl.heading,
      text: cl.text,
      isCustom: true,
      updatedAt: new Date().toISOString(),
    };
    const saved = await savePettySnippet(item);
    setSnippets((prev) => [saved, ...prev]);
    setShowSnippetsDrawer(true);
  };

  const handleSaveCustomSnippet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSnippetTitle.trim() || !newSnippetText.trim()) return;
    const item: PettyClauseSnippet = {
      id: `pt-snip-${Date.now()}`,
      language: activeDoc.language,
      title: newSnippetTitle.trim(),
      category: isHindi ? 'कस्टम' : 'Custom',
      level: 1,
      heading: newSnippetHeading.trim() || undefined,
      text: newSnippetText.trim(),
      isCustom: true,
      updatedAt: new Date().toISOString(),
    };
    const saved = await savePettySnippet(item);
    setSnippets((prev) => [saved, ...prev]);
    setNewSnippetTitle('');
    setNewSnippetHeading('');
    setNewSnippetText('');
  };

  const moveItem = <T,>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return arr;
    const copy = [...arr];
    const [it] = copy.splice(idx, 1);
    copy.splice(target, 0, it);
    return copy;
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-600 dark:text-[#A1A1AA]">
        Loading Petty Workspace (विविध / पेटी कार्य)...
      </div>
    );
  }

  return (
    <div className={`space-y-4 ${isHindi ? 'petty-hindi-font' : ''}`}>
      {/* Mangal Warning when active document is Hindi and Mangal font isn't detected */}
      {isHindi && mangalMissing && (
        <div className="px-4 py-3 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <span className="font-bold">चेतावनी — Mangal फ़ॉन्ट उपलब्ध नहीं मिला:</span> इस
            सिस्टम पर &quot;Mangal&quot; फ़ॉन्ट नहीं मिला, अतः ऑफ़लाइन बंडल किया गया{' '}
            &quot;Noto Sans Devanagari&quot; दिखाया जा रहा है। Windows / Word आउटपुट हेतु सिस्टम में{' '}
            <strong>Mangal</strong> फ़ॉन्ट सुनिश्चित करें।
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
        icon={Briefcase}
        title={activeDoc.title || activeDoc.templateName || (isHindi ? 'पेटी एवं विविध दस्तावेज़' : 'Petty & Miscellaneous Drafting')}
        subtitle={`${activeDoc.category} · ${isHindi ? 'भाषा: हिंदी' : 'English'} · ${activeDoc.pageSetup.paperSize}`}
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
                ? isHindi ? 'सहेजा जा रहा है...' : 'Saving...'
                : saveStatus === 'dirty'
                  ? isHindi ? 'असहेजे परिवर्तन' : 'Unsaved'
                  : saveStatus === 'error'
                    ? saveMessage || 'Error'
                    : isHindi ? 'स्वतः सहेजा गया' : 'Autosaved'}
            </span>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {documents.length} {isHindi ? 'सहेजे दस्तावेज़' : 'Saved Docs'}
            </span>
          </>
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setCreationLang(activeDoc.language);
                setTemplateCatFilter('All');
                setShowNewModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>{isHindi ? 'नया दस्तावेज़ / टेम्पलेट' : 'New Document / Templates'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSavedModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{isHindi ? `दस्तावेज़ (${documents.length})` : `Saved (${documents.length})`}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportAction('docx')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium whitespace-nowrap transition-colors"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>DOCX</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportAction('pdf')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0A1628] hover:bg-blue-50 dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white text-xs font-semibold whitespace-nowrap transition-all shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>PDF</span>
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
            <span>{isHindi ? 'मानक खंड बैंक' : 'Clause Snippets'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleOpenVersions()}
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border border-slate-200 dark:border-[#20232B] hover:bg-slate-100 dark:hover:bg-[#101010] flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            <span>{isHindi ? 'संस्करण इतिहास' : 'Versions'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void persistDoc(activeDoc)}
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-50 dark:bg-[#0B0B0B] text-slate-800 dark:text-white border border-slate-200 dark:border-[#20232B] hover:bg-slate-100 dark:hover:bg-[#101010] flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isHindi ? 'सहेजें' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFinalCheckModal({ open: true })}
            className={`px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              errorCount > 0
                ? 'bg-red-50 dark:bg-red-950/35 border-red-300 text-red-800 dark:text-red-200'
                : 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-300 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>
              {isHindi
                ? `अंतिम जाँच (${finalCheckIssues.length})`
                : `Final Check (${finalCheckIssues.length})`}
            </span>
          </button>
        </div>
      </SurfaceCard>

      {/* Sub-Tabs & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 bg-white dark:bg-[#080808] p-1 rounded-full border border-slate-200 dark:border-[#20232B]">
          <button
            type="button"
            onClick={() => setEditorTab('details')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
              editorTab === 'details'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
            }`}
          >
            {isHindi ? '१. विवरण, पक्षकार व स्टाम्प' : '1. Details, Parties & Stamp'}
          </button>
          <button
            type="button"
            onClick={() => setEditorTab('clauses')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
              editorTab === 'clauses'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
            }`}
          >
            {isHindi ? '२. प्रस्तावना, खंड व परिभाषाएँ' : '2. Recitals, Clauses & Terms'}
          </button>
          <button
            type="button"
            onClick={() => setEditorTab('schedules')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              editorTab === 'schedules'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>
              {isHindi
                ? `३. अनुसूची / तालिका (${activeDoc.schedules.length})`
                : `3. Schedules / Tables (${activeDoc.schedules.length})`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setEditorTab('layout')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
              editorTab === 'layout'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                : 'text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{isHindi ? '४. पृष्ठ, फ़ॉन्ट व विषय-सूची' : '4. Page, Font & TOC'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1 bg-white dark:bg-[#080808] p-1 rounded-full border border-slate-200 dark:border-[#20232B]">
          {(['editor', 'split', 'preview'] as const).map((vm) => (
            <button
              key={vm}
              type="button"
              onClick={() => setViewMode(vm)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                viewMode === vm
                  ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                  : 'text-slate-500 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
              }`}
            >
              {vm === 'editor'
                ? isHindi ? 'संपादन' : 'Editor'
                : vm === 'split'
                  ? isHindi ? 'द्वि-स्तंभ' : 'Split'
                  : isHindi ? 'पूर्वावलोकन' : 'Preview'}
            </button>
          ))}
        </div>
      </div>

      {/* Clause Snippets Drawer */}
      {showSnippetsDrawer && (
        <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
              {isHindi
                ? 'मानक हिंदी खंड बैंक (Reusable Snippets)'
                : 'Reusable Clause Snippets Library'}
            </h3>
            <button type="button" onClick={() => setShowSnippetsDrawer(false)} className="p-1">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-52 overflow-y-auto">
            {snippets
              .filter((s) => s.language === activeDoc.language)
              .map((snip) => (
                <div
                  key={snip.id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B] flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-bold">{snip.title}</div>
                    <p className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1 line-clamp-3">
                      {snip.text}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-[#20232B]">
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc((prev) => ({
                          ...prev,
                          clauses: [
                            ...prev.clauses,
                            {
                              id: `pt-cl-${Date.now()}`,
                              level: snip.level || 1,
                              heading: snip.heading,
                              text: snip.text,
                            },
                          ],
                        }))
                      }
                      className="text-xs font-medium text-[#0A1628] dark:text-[#60A5FA] hover:underline"
                    >
                      {isHindi ? '+ खंड के रूप में जोड़ें' : '+ Append as Clause'}
                    </button>
                    {snip.isCustom && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deletePettySnippet(snip.id);
                          setSnippets((prev) => prev.filter((x) => x.id !== snip.id));
                        }}
                        className="text-[11px] text-red-600 hover:underline"
                      >
                        {isHindi ? 'हटाएँ' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>

          <form
            onSubmit={handleSaveCustomSnippet}
            className="pt-3 border-t border-slate-200 dark:border-[#20232B] grid grid-cols-1 md:grid-cols-12 gap-2 items-end"
          >
            <div className="md:col-span-3">
              <label className="block text-[11px] mb-1">
                {isHindi ? 'स्निपेट शीर्षक' : 'Snippet Title'}
              </label>
              <PettyField
                language={activeDoc.language}
                value={newSnippetTitle}
                onChange={setNewSnippetTitle}
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
              />
            </div>
            <div className="md:col-span-3">
              <label className="block text-[11px] mb-1">
                {isHindi ? 'खंड उप-शीर्षक (वैकल्पिक)' : 'Clause Heading (opt)'}
              </label>
              <PettyField
                language={activeDoc.language}
                value={newSnippetHeading}
                onChange={setNewSnippetHeading}
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-[11px] mb-1">{isHindi ? 'पाठ' : 'Clause Text'}</label>
              <PettyField
                language={activeDoc.language}
                value={newSnippetText}
                onChange={setNewSnippetText}
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-md"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full py-1.5 px-3 text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white rounded-md"
              >
                {isHindi ? 'सहेजें' : 'Save Snippet'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MAIN WORKSPACE GRID */}
      <div
        className={`grid gap-4 items-start ${
          viewMode === 'split' ? 'grid-cols-1 xl:grid-cols-12' : 'grid-cols-1'
        }`}
      >
        {viewMode !== 'preview' && (
          <div className={`${viewMode === 'split' ? 'xl:col-span-6' : ''} space-y-4`}>
            {/* TAB 1: DETAILS, PARTIES, STAMP, WITNESSES */}
            {editorTab === 'details' && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                    {isHindi ? 'दस्तावेज़ मूल विवरण' : 'Document Details'}
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium mb-1">
                        {isHindi ? 'शीर्षक (Title)' : 'Document Title'}
                      </label>
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.title}
                        onChange={(v) => updateDoc((p) => ({ ...p, title: v }))}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        {isHindi ? 'उप-शीर्षक (वैकल्पिक)' : 'Sub-title (optional)'}
                      </label>
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.subTitle}
                        onChange={(v) => updateDoc((p) => ({ ...p, subTitle: v }))}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        {isHindi ? 'लागू विधि / अधिनियम (संपादनीय)' : 'Governing Law / Act (Editable)'}
                      </label>
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.governingLaw}
                        onChange={(v) => updateDoc((p) => ({ ...p, governingLaw: v }))}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        {isHindi ? 'निष्पादन दिनांक' : 'Execution Date'}
                      </label>
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.dateText}
                        onChange={(v) => updateDoc((p) => ({ ...p, dateText: v }))}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">
                        {isHindi ? 'निष्पादन स्थान' : 'Execution Place'}
                      </label>
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.placeText}
                        onChange={(v) => updateDoc((p) => ({ ...p, placeText: v }))}
                        className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                {/* Stamp Paper Plain Fields */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeDoc.stampDetails.applicable}
                        onChange={(e) =>
                          updateDoc((p) => ({
                            ...p,
                            stampDetails: { ...p.stampDetails, applicable: e.target.checked },
                          }))
                        }
                      />
                      <span>
                        {isHindi
                          ? 'स्टाम्प पेपर / ई-स्टाम्प विवरण (सादे फ़ील्ड)'
                          : 'Stamp Paper / E-Stamp Details (Plain Editable Fields)'}
                      </span>
                    </label>
                  </div>
                  {activeDoc.stampDetails.applicable && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.stampDetails.value}
                        onChange={(v) =>
                          updateDoc((p) => ({
                            ...p,
                            stampDetails: { ...p.stampDetails, value: v },
                          }))
                        }
                        placeholder={isHindi ? 'स्टाम्प मूल्य (जैसे रु. ५००/-)' : 'Stamp Value (e.g. Rs. 500/-)'}
                        className="px-3 py-2 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.stampDetails.serialNumber}
                        onChange={(v) =>
                          updateDoc((p) => ({
                            ...p,
                            stampDetails: { ...p.stampDetails, serialNumber: v },
                          }))
                        }
                        placeholder={isHindi ? 'ई-स्टाम्प / क्रमांक' : 'Stamp / E-Stamp Number'}
                        className="px-3 py-2 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.stampDetails.purchaseDate}
                        onChange={(v) =>
                          updateDoc((p) => ({
                            ...p,
                            stampDetails: { ...p.stampDetails, purchaseDate: v },
                          }))
                        }
                        placeholder={isHindi ? 'क्रय दिनांक' : 'Purchase Date'}
                        className="px-3 py-2 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                      <PettyField
                        language={activeDoc.language}
                        value={activeDoc.stampDetails.purchasedBy}
                        onChange={(v) =>
                          updateDoc((p) => ({
                            ...p,
                            stampDetails: { ...p.stampDetails, purchasedBy: v },
                          }))
                        }
                        placeholder={isHindi ? 'क्रेता का नाम' : 'Purchased By'}
                        className="px-3 py-2 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      />
                    </div>
                  )}
                </div>

                {/* Parties */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#0A1628] dark:text-white">
                      {isHindi
                        ? 'पक्षकार विवरण (व्यक्ति / फर्म / कंपनी / संस्था)'
                        : 'Parties (Individuals, Firms, Companies, Societies)'}
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc((p) => ({
                          ...p,
                          parties: [
                            ...p.parties,
                            createEmptyPettyParty(
                              p.parties.length + 1,
                              isHindi ? 'अन्य पक्ष' : 'ADDITIONAL PARTY'
                            ),
                          ],
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'पक्षकार जोड़ें' : 'Add Party'}</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] mb-1">
                      {isHindi ? 'प्रारंभिक पंक्ति (Parties Intro)' : 'Opening / Execution Line'}
                    </label>
                    <PettyField
                      language={activeDoc.language}
                      value={activeDoc.partiesIntro}
                      onChange={(v) => updateDoc((p) => ({ ...p, partiesIntro: v }))}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                    />
                  </div>

                  {activeDoc.parties.map((party, idx) => (
                    <div
                      key={party.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">
                          {isHindi ? `पक्षकार #${idx + 1}` : `Party #${idx + 1}`}
                        </span>
                        <div className="flex items-center gap-2">
                          <select
                            value={party.entityType}
                            onChange={(e) =>
                              updateDoc((p) => ({
                                ...p,
                                parties: p.parties.map((x) =>
                                  x.id === party.id
                                    ? { ...x, entityType: e.target.value as PettyPartyEntityType }
                                    : x
                                ),
                              }))
                            }
                            className="px-2 py-1 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                          >
                            <option value="individual">{isHindi ? 'व्यक्ति' : 'Individual'}</option>
                            <option value="firm">{isHindi ? 'फर्म' : 'Firm'}</option>
                            <option value="company">{isHindi ? 'कंपनी' : 'Company'}</option>
                            <option value="society">{isHindi ? 'सोसायटी / संस्था' : 'Society'}</option>
                          </select>
                          {activeDoc.parties.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDoc((p) => ({
                                  ...p,
                                  parties: p.parties.filter((x) => x.id !== party.id),
                                }))
                              }
                              className="text-xs text-red-600 hover:underline"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <PettyField
                          language={activeDoc.language}
                          value={party.roleLabel}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              parties: p.parties.map((x) =>
                                x.id === party.id ? { ...x, roleLabel: v } : x
                              ),
                            }))
                          }
                          placeholder={isHindi ? 'भूमिका (जैसे प्रथम पक्ष)' : 'Role (e.g. LESSOR)'}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                        <PettyField
                          language={activeDoc.language}
                          value={party.name}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              parties: p.parties.map((x) =>
                                x.id === party.id ? { ...x, name: v } : x
                              ),
                            }))
                          }
                          placeholder={isHindi ? 'पूरा नाम / संस्था नाम' : 'Full Name / Entity Name'}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                        <PettyField
                          language={activeDoc.language}
                          value={party.parentageOrDesignation}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              parties: p.parties.map((x) =>
                                x.id === party.id ? { ...x, parentageOrDesignation: v } : x
                              ),
                            }))
                          }
                          placeholder={
                            isHindi
                              ? 'पिता/पति नाम या पदनाम'
                              : 'Parentage / Authorised Designation'
                          }
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                        <PettyField
                          language={activeDoc.language}
                          value={party.idOrPan}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              parties: p.parties.map((x) =>
                                x.id === party.id ? { ...x, idOrPan: v } : x
                              ),
                            }))
                          }
                          placeholder={isHindi ? 'पैन / पहचान क्र. (वैकल्पिक)' : 'PAN / Reg. No. (optional)'}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                        <div className="md:col-span-2">
                          <PettyField
                            language={activeDoc.language}
                            value={party.address}
                            onChange={(v) =>
                              updateDoc((p) => ({
                                ...p,
                                parties: p.parties.map((x) =>
                                  x.id === party.id ? { ...x, address: v } : x
                                ),
                              }))
                            }
                            placeholder={isHindi ? 'पूर्ण पता' : 'Full Address'}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Witnesses & Advocate Details */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeDoc.includeWitnesses}
                        onChange={(e) =>
                          updateDoc((p) => ({
                            ...p,
                            includeWitnesses: e.target.checked,
                            witnesses:
                              e.target.checked && p.witnesses.length === 0
                                ? [createEmptyPettyWitness(1), createEmptyPettyWitness(2)]
                                : p.witnesses,
                          }))
                        }
                      />
                      <span>{isHindi ? 'साक्षी अनुभाग (Witness Block)' : 'Include Witness Block'}</span>
                    </label>
                    {activeDoc.includeWitnesses && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDoc((p) => ({
                            ...p,
                            witnesses: [...p.witnesses, createEmptyPettyWitness(p.witnesses.length + 1)],
                          }))
                        }
                        className="px-2.5 py-1 rounded text-xs font-medium bg-slate-100 dark:bg-[#101010] border border-slate-300 dark:border-[#20232B]"
                      >
                        {isHindi ? '+ साक्षी जोड़ें' : '+ Add Witness'}
                      </button>
                    )}
                  </div>

                  {activeDoc.includeWitnesses &&
                    activeDoc.witnesses.map((w, idx) => (
                      <div key={w.id} className="grid grid-cols-1 md:grid-cols-3 gap-2">
                        <PettyField
                          language={activeDoc.language}
                          value={w.name}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              witnesses: p.witnesses.map((x) =>
                                x.id === w.id ? { ...x, name: v } : x
                              ),
                            }))
                          }
                          placeholder={isHindi ? `साक्षी ${idx + 1} नाम` : `Witness ${idx + 1} Name`}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                        <PettyField
                          language={activeDoc.language}
                          value={w.parentage}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              witnesses: p.witnesses.map((x) =>
                                x.id === w.id ? { ...x, parentage: v } : x
                              ),
                            }))
                          }
                          placeholder={isHindi ? 'पिता/पति का नाम' : 'Parentage (S/o / D/o)'}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                        <div className="flex gap-1">
                          <PettyField
                            language={activeDoc.language}
                            value={w.address}
                            onChange={(v) =>
                              updateDoc((p) => ({
                                ...p,
                                witnesses: p.witnesses.map((x) =>
                                  x.id === w.id ? { ...x, address: v } : x
                                ),
                              }))
                            }
                            placeholder={isHindi ? 'पता' : 'Address'}
                            className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                          />
                          {activeDoc.witnesses.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDoc((p) => ({
                                  ...p,
                                  witnesses: p.witnesses.filter((x) => x.id !== w.id),
                                }))
                              }
                              className="p-1.5 text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}

                  <div className="pt-2 border-t border-slate-200 dark:border-[#20232B] space-y-2">
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeDoc.includeAdvocateFooter}
                        onChange={(e) =>
                          updateDoc((p) => ({ ...p, includeAdvocateFooter: e.target.checked }))
                        }
                      />
                      <span>
                        {isHindi
                          ? 'अधिवक्ता प्रारूपकार विवरण जोड़ें (Drafted By)'
                          : 'Include Drafted-By Advocate Details'}
                      </span>
                    </label>
                    {activeDoc.includeAdvocateFooter && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <PettyField
                          language={activeDoc.language}
                          value={activeDoc.advocateName}
                          onChange={(v) => updateDoc((p) => ({ ...p, advocateName: v }))}
                          placeholder={isHindi ? 'अधिवक्ता का नाम' : 'Advocate Name'}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                        <PettyField
                          language={activeDoc.language}
                          value={activeDoc.advocateEnrollment}
                          onChange={(v) => updateDoc((p) => ({ ...p, advocateEnrollment: v }))}
                          placeholder={isHindi ? 'पंजीयन क्रमांक' : 'Bar Enrollment No.'}
                          className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: RECITALS, DEFINED TERMS, MULTI-LEVEL CLAUSES */}
            {editorTab === 'clauses' && (
              <div className="space-y-4">
                {/* Defined Terms Manager */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold">
                        {isHindi ? 'परिभाषित शब्द (Defined Terms)' : 'Defined Terms Glossary'}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {isHindi
                          ? 'अंतिम जाँच में इन पदों की एकरूपता व अपरिभाषित शब्दों की स्वतः जाँच होती है।'
                          : 'Final Check validates consistent capitalization and flags undefined quoted terms.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc((p) => ({
                          ...p,
                          definedTerms: [
                            ...p.definedTerms,
                            { id: `pt-def-${Date.now()}`, term: '', definition: '' },
                          ],
                        }))
                      }
                      className="px-2.5 py-1 rounded text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'शब्द जोड़ें' : 'Add Term'}</span>
                    </button>
                  </div>

                  {activeDoc.definedTerms.map((dt) => (
                    <div key={dt.id} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-4">
                        <PettyField
                          language={activeDoc.language}
                          value={dt.term}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              definedTerms: p.definedTerms.map((x) =>
                                x.id === dt.id ? { ...x, term: v } : x
                              ),
                            }))
                          }
                          placeholder={isHindi ? 'पद (जैसे संस्था)' : 'Term (e.g. Lessor)'}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                      </div>
                      <div className="col-span-7">
                        <PettyField
                          language={activeDoc.language}
                          value={dt.definition}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              definedTerms: p.definedTerms.map((x) =>
                                x.id === dt.id ? { ...x, definition: v } : x
                              ),
                            }))
                          }
                          placeholder={isHindi ? 'परिभाषा / अर्थ' : 'Meaning / Definition'}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                      </div>
                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc((p) => ({
                              ...p,
                              definedTerms: p.definedTerms.filter((x) => x.id !== dt.id),
                            }))
                          }
                          className="p-1 text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Recitals */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <PettyField
                      language={activeDoc.language}
                      value={activeDoc.recitalsHeading}
                      onChange={(v) => updateDoc((p) => ({ ...p, recitalsHeading: v }))}
                      className="px-2.5 py-1 text-xs font-bold bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded w-60"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc((p) => ({ ...p, recitals: [...p.recitals, ''] }))
                      }
                      className="px-2.5 py-1 rounded text-xs font-medium bg-slate-100 dark:bg-[#101010] border border-slate-300 dark:border-[#20232B]"
                    >
                      {isHindi ? '+ प्रस्तावना कंडिका' : '+ Add Recital'}
                    </button>
                  </div>

                  {activeDoc.recitals.map((rec, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <PettyField
                        multiline
                        rows={2}
                        language={activeDoc.language}
                        value={rec}
                        onChange={(v) =>
                          updateDoc((p) => ({
                            ...p,
                            recitals: p.recitals.map((r, i) => (i === idx ? v : r)),
                          }))
                        }
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateDoc((p) => ({
                            ...p,
                            recitals: p.recitals.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Multi-level Clauses & Chapters Builder */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <PettyField
                      language={activeDoc.language}
                      value={activeDoc.clausesHeading}
                      onChange={(v) => updateDoc((p) => ({ ...p, clausesHeading: v }))}
                      className="px-2.5 py-1 text-xs font-bold bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded w-72"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc((p) => ({
                          ...p,
                          clauses: [
                            ...p.clauses,
                            { id: `pt-cl-${Date.now()}`, level: 1, heading: '', text: '' },
                          ],
                        }))
                      }
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'नया खंड जोड़ें' : 'Add Clause'}</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {numberedClauses.map((entry, idx) => {
                      const { clause, numberLabel, bareNumber } = entry;
                      return (
                        <div
                          key={clause.id}
                          style={{ marginLeft: `${(clause.level - 1) * 18}px` }}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-xs font-bold text-[#0A1628] dark:text-[#60A5FA]">
                              {numberLabel} ({isHindi ? `स्तर ${clause.level}` : `Level ${clause.level}`})
                            </span>

                            <div className="flex flex-wrap items-center gap-1">
                              {/* Live Cross-reference inserter */}
                              <select
                                value=""
                                onChange={(e) => {
                                  const targetId = e.target.value;
                                  if (!targetId) return;
                                  const token = isHindi
                                    ? ` खंड {{संदर्भ:${targetId}}}`
                                    : ` Clause {{ref:${targetId}}}`;
                                  updateDoc((p) => ({
                                    ...p,
                                    clauses: p.clauses.map((c) =>
                                      c.id === clause.id ? { ...c, text: `${c.text}${token}` } : c
                                    ),
                                  }));
                                }}
                                className="px-1.5 py-1 text-[11px] bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                                title="Insert live cross-reference"
                              >
                                <option value="">
                                  {isHindi ? '+ खंड संदर्भ' : '+ Cross-Ref'}
                                </option>
                                {numberedClauses.map((other) => (
                                  <option key={other.clause.id} value={other.clause.id}>
                                    {isHindi
                                      ? `खंड ${other.bareNumber}`
                                      : `Clause ${other.bareNumber}`}
                                  </option>
                                ))}
                              </select>

                              {/* Outdent / Indent level */}
                              <button
                                type="button"
                                disabled={clause.level <= 1}
                                onClick={() =>
                                  updateDoc((p) => ({
                                    ...p,
                                    clauses: p.clauses.map((c) =>
                                      c.id === clause.id
                                        ? { ...c, level: Math.max(1, c.level - 1) as 1 | 2 | 3 }
                                        : c
                                    ),
                                  }))
                                }
                                title="Outdent level"
                                className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] disabled:opacity-40"
                              >
                                <Outdent className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={clause.level >= 3}
                                onClick={() =>
                                  updateDoc((p) => ({
                                    ...p,
                                    clauses: p.clauses.map((c) =>
                                      c.id === clause.id
                                        ? {
                                            ...c,
                                            level: Math.min(3, c.level + 1) as 1 | 2 | 3,
                                            chapterTitle: undefined,
                                          }
                                        : c
                                    ),
                                  }))
                                }
                                title="Indent sub-level"
                                className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] disabled:opacity-40"
                              >
                                <Indent className="w-3 h-3" />
                              </button>

                              {/* Insert below */}
                              <button
                                type="button"
                                onClick={() =>
                                  updateDoc((p) => {
                                    const next = [...p.clauses];
                                    next.splice(idx + 1, 0, {
                                      id: `pt-cl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                      level: clause.level,
                                      text: '',
                                    });
                                    return { ...p, clauses: next };
                                  })
                                }
                                className="px-1.5 py-0.5 text-[11px] rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B]"
                              >
                                +↓
                              </button>

                              {/* Move up/down */}
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  updateDoc((p) => ({
                                    ...p,
                                    clauses: moveItem(p.clauses, idx, -1),
                                  }))
                                }
                                className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] disabled:opacity-40"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === activeDoc.clauses.length - 1}
                                onClick={() =>
                                  updateDoc((p) => ({
                                    ...p,
                                    clauses: moveItem(p.clauses, idx, 1),
                                  }))
                                }
                                className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] disabled:opacity-40"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleSaveClauseToSnippets(clause.id)}
                                title={isHindi ? 'स्निपेट बैंक में सहेजें' : 'Save to Snippet Bank'}
                                className="p-1 rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B]"
                              >
                                <BookmarkPlus className="w-3 h-3" />
                              </button>

                              {activeDoc.clauses.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDoc((p) => ({
                                      ...p,
                                      clauses: p.clauses.filter((c) => c.id !== clause.id),
                                    }))
                                  }
                                  className="p-1 text-red-600"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Optional Chapter Header for top-level clauses (e.g. Society By-Laws) */}
                          {clause.level === 1 && (
                            <PettyField
                              language={activeDoc.language}
                              value={clause.chapterTitle || ''}
                              onChange={(v) =>
                                updateDoc((p) => ({
                                  ...p,
                                  clauses: p.clauses.map((c) =>
                                    c.id === clause.id ? { ...c, chapterTitle: v || undefined } : c
                                  ),
                                }))
                              }
                              placeholder={
                                isHindi
                                  ? `अध्याय शीर्षक (वैकल्पिक — खंड ${bareNumber} से प्रारंभ)`
                                  : `Chapter Heading (optional — starts at Clause ${bareNumber})`
                              }
                              className="w-full px-2.5 py-1 text-xs font-semibold bg-amber-50/50 dark:bg-[#101010] border border-slate-300 dark:border-[#20232B] rounded"
                            />
                          )}

                          <PettyField
                            language={activeDoc.language}
                            value={clause.heading || ''}
                            onChange={(v) =>
                              updateDoc((p) => ({
                                ...p,
                                clauses: p.clauses.map((c) =>
                                  c.id === clause.id ? { ...c, heading: v || undefined } : c
                                ),
                              }))
                            }
                            placeholder={isHindi ? 'खंड उप-शीर्षक (वैकल्पिक)' : 'Clause Sub-heading (optional)'}
                            className="w-full px-2.5 py-1 text-xs font-medium bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                          />

                          <PettyField
                            multiline
                            rows={3}
                            language={activeDoc.language}
                            value={clause.text}
                            onChange={(v) =>
                              updateDoc((p) => ({
                                ...p,
                                clauses: p.clauses.map((c) =>
                                  c.id === clause.id ? { ...c, text: v } : c
                                ),
                              }))
                            }
                            className="w-full px-2.5 py-1.5 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded leading-relaxed"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Execution Note */}
                <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-2">
                  <PettyField
                    language={activeDoc.language}
                    value={activeDoc.executionHeading}
                    onChange={(v) => updateDoc((p) => ({ ...p, executionHeading: v }))}
                    className="px-2.5 py-1 text-xs font-bold bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded w-64"
                  />
                  <PettyField
                    multiline
                    rows={2}
                    language={activeDoc.language}
                    value={activeDoc.executionNote}
                    onChange={(v) => updateDoc((p) => ({ ...p, executionNote: v }))}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                  />
                </div>
              </div>
            )}

            {/* TAB 3: SCHEDULES & TABLES */}
            {editorTab === 'schedules' && (
              <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold">
                      {isHindi ? 'अनुसूचियाँ एवं तालिकाएँ (Schedules)' : 'Schedules & Annexure Tables'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {isHindi
                        ? 'संपत्ति विवरण, परिसंपत्ति सूची या कार्य चरण तालिका के रूप में जोड़ें।'
                        : 'Add structured property descriptions, asset lists, or payment schedules.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDoc((p) => ({
                        ...p,
                        schedules: [
                          ...p.schedules,
                          {
                            id: `pt-sch-${Date.now()}`,
                            title: isHindi
                              ? `अनुसूची-${p.schedules.length + 1}`
                              : `SCHEDULE ${p.schedules.length + 1}`,
                            columns: isHindi
                              ? ['क्र.', 'विवरण', 'टिप्पणी']
                              : ['S.No.', 'Particulars', 'Details'],
                            rows: [['1', '[____]', '[____]']],
                          },
                        ],
                      }))
                    }
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isHindi ? 'अनुसूची तालिका जोड़ें' : 'Add Schedule Table'}</span>
                  </button>
                </div>

                {activeDoc.schedules.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-500">
                    {isHindi ? 'कोई अनुसूची तालिका नहीं जोड़ी गई है।' : 'No schedules attached yet.'}
                  </div>
                ) : (
                  activeDoc.schedules.map((sch) => (
                    <div
                      key={sch.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <PettyField
                          language={activeDoc.language}
                          value={sch.title}
                          onChange={(v) =>
                            updateDoc((p) => ({
                              ...p,
                              schedules: p.schedules.map((s) =>
                                s.id === sch.id ? { ...s, title: v } : s
                              ),
                            }))
                          }
                          className="flex-1 px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc((p) => ({
                              ...p,
                              schedules: p.schedules.filter((s) => s.id !== sch.id),
                            }))
                          }
                          className="text-xs text-red-600 hover:underline px-2"
                        >
                          {isHindi ? 'हटाएँ' : 'Remove'}
                        </button>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr>
                              {sch.columns.map((col, cIdx) => (
                                <th key={cIdx} className="p-1 border border-slate-300 dark:border-[#20232B]">
                                  <PettyField
                                    language={activeDoc.language}
                                    value={col}
                                    onChange={(v) =>
                                      updateDoc((p) => ({
                                        ...p,
                                        schedules: p.schedules.map((s) =>
                                          s.id === sch.id
                                            ? {
                                                ...s,
                                                columns: s.columns.map((x, i) =>
                                                  i === cIdx ? v : x
                                                ),
                                              }
                                            : s
                                        ),
                                      }))
                                    }
                                    className="w-full px-2 py-1 font-bold bg-white dark:bg-[#0B0B0B] rounded"
                                  />
                                </th>
                              ))}
                              <th className="w-8" />
                            </tr>
                          </thead>
                          <tbody>
                            {sch.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {sch.columns.map((_, cIdx) => (
                                  <td key={cIdx} className="p-1 border border-slate-300 dark:border-[#20232B]">
                                    <PettyField
                                      language={activeDoc.language}
                                      value={row[cIdx] ?? ''}
                                      onChange={(v) =>
                                        updateDoc((p) => ({
                                          ...p,
                                          schedules: p.schedules.map((s) =>
                                            s.id === sch.id
                                              ? {
                                                  ...s,
                                                  rows: s.rows.map((rw, ri) =>
                                                    ri === rIdx
                                                      ? s.columns.map((__, ci) =>
                                                          ci === cIdx ? v : rw[ci] ?? ''
                                                        )
                                                      : rw
                                                  ),
                                                }
                                              : s
                                          ),
                                        }))
                                      }
                                      className="w-full px-2 py-1 bg-white dark:bg-[#0B0B0B] rounded"
                                    />
                                  </td>
                                ))}
                                <td className="p-1 text-center">
                                  {sch.rows.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateDoc((p) => ({
                                          ...p,
                                          schedules: p.schedules.map((s) =>
                                            s.id === sch.id
                                              ? { ...s, rows: s.rows.filter((_, ri) => ri !== rIdx) }
                                              : s
                                          ),
                                        }))
                                      }
                                      className="text-red-600"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc((p) => ({
                              ...p,
                              schedules: p.schedules.map((s) =>
                                s.id === sch.id
                                  ? { ...s, rows: [...s.rows, s.columns.map(() => '')] }
                                  : s
                              ),
                            }))
                          }
                          className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B]"
                        >
                          {isHindi ? '+ पंक्ति जोड़ें' : '+ Add Row'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc((p) => ({
                              ...p,
                              schedules: p.schedules.map((s) =>
                                s.id === sch.id
                                  ? {
                                      ...s,
                                      columns: [...s.columns, isHindi ? 'स्तंभ' : 'Column'],
                                      rows: s.rows.map((r) => [...r, '']),
                                    }
                                  : s
                              ),
                            }))
                          }
                          className="px-2.5 py-1 text-xs rounded bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B]"
                        >
                          {isHindi ? '+ स्तंभ जोड़ें' : '+ Add Column'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 4: PAGE SETUP, FONTS & TOC */}
            {editorTab === 'layout' && (
              <div className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold">
                    {isHindi ? 'पृष्ठ आकार, फ़ॉन्ट व विषय-सूची' : 'Page Size, Fonts & TOC'}
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      updateDoc((p) => ({
                        ...p,
                        pageSetup: {
                          ...getDefaultPettyPageSetup(p.language),
                          includeTableOfContents: p.pageSetup.includeTableOfContents,
                        },
                      }))
                    }
                    className="px-2.5 py-1 rounded text-xs border border-slate-300 dark:border-[#20232B] flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {isHindi ? 'मानक रीसेट' : 'Reset Defaults'}
                  </button>
                </div>

                {/* Paper Size & TOC */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                    <span className="block text-xs font-semibold">
                      {isHindi ? 'पेपर आकार (Paper Size)' : 'Paper Size'}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['A4', 'A4 (210 × 297 mm)'],
                          ['LEGAL', 'Legal (8.5" × 14")'],
                        ] as Array<[PettyPaperSize, string]>
                      ).map(([sz, lbl]) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() =>
                            updateDoc((p) => ({
                              ...p,
                              pageSetup: { ...p.pageSetup, paperSize: sz },
                            }))
                          }
                          className={`py-2 px-2 rounded-lg text-xs font-medium border ${
                            activeDoc.pageSetup.paperSize === sz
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
                    <span className="block text-xs font-semibold">
                      {isHindi ? 'फ़ॉन्ट परिवार (Font Family)' : 'Font Family'}
                    </span>
                    {isHindi ? (
                      <div className="text-xs text-slate-700 dark:text-white pt-1">
                        <strong>Mangal</strong> (ऑफ़लाइन फ़ॉलबैक: Noto Sans Devanagari)
                      </div>
                    ) : (
                      <select
                        value={activeDoc.pageSetup.englishFont}
                        onChange={(e) =>
                          updateDoc((p) => ({
                            ...p,
                            pageSetup: {
                              ...p.pageSetup,
                              englishFont: e.target.value as PettyEnglishFont,
                            },
                          }))
                        }
                        className="w-full px-2.5 py-2 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                      >
                        {ENGLISH_FONTS.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {/* Font Size & Line Spacing */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>{isHindi ? 'फ़ॉन्ट आकार' : 'Font Size'}</span>
                      <span>{activeDoc.pageSetup.fontSizePt} pt</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={18}
                      step={1}
                      value={activeDoc.pageSetup.fontSizePt}
                      onChange={(e) =>
                        updateDoc((p) => ({
                          ...p,
                          pageSetup: {
                            ...p.pageSetup,
                            fontSizePt: clampPettyFontSize(Number(e.target.value), p.language),
                          },
                        }))
                      }
                      className="w-full"
                    />
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                    <span className="block text-xs font-semibold">
                      {isHindi ? 'पंक्ति अंतराल (Line Spacing)' : 'Line Spacing'}
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {([1.15, 1.5, 2.0] as PettyLineSpacing[]).map((ls) => (
                        <button
                          key={ls}
                          type="button"
                          onClick={() =>
                            updateDoc((p) => ({
                              ...p,
                              pageSetup: {
                                ...p.pageSetup,
                                lineSpacing: normalizePettyLineSpacing(ls),
                              },
                            }))
                          }
                          className={`py-1.5 rounded-lg text-xs font-medium border ${
                            activeDoc.pageSetup.lineSpacing === ls
                              ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                              : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                          }`}
                        >
                          {ls}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Margins */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-2">
                  <span className="block text-xs font-semibold">
                    {isHindi
                      ? 'हाशिया (इंच में — डिफ़ॉल्ट बायाँ 1.5", अन्य 1.0")'
                      : 'Page Margins (inches — Default Left 1.5", Others 1.0")'}
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {(
                      [
                        ['left', isHindi ? 'बायाँ' : 'Left'],
                        ['right', isHindi ? 'दायाँ' : 'Right'],
                        ['top', isHindi ? 'ऊपर' : 'Top'],
                        ['bottom', isHindi ? 'नीचे' : 'Bottom'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <div key={k}>
                        <label className="block text-[11px] mb-1">{lbl}</label>
                        <input
                          type="number"
                          step={0.1}
                          min={0.4}
                          max={2.5}
                          value={activeDoc.pageSetup.margins[k]}
                          onChange={(e) => {
                            const num = Math.max(0.4, Math.min(2.5, Number(e.target.value) || 1));
                            updateDoc((p) => ({
                              ...p,
                              pageSetup: {
                                ...p.pageSetup,
                                margins: { ...p.pageSetup.margins, [k]: num },
                              },
                            }));
                          }}
                          className="w-full px-2 py-1 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Numerals (for Hindi) + Optional Header/Footer + TOC toggle */}
                {isHindi && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-1.5">
                      <span className="block text-xs font-semibold">पृष्ठ संख्या अंक</span>
                      <div className="grid grid-cols-2 gap-2">
                        {(['hindi', 'latin'] as PettyNumeralMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              updateDoc((p) => ({
                                ...p,
                                pageSetup: { ...p.pageSetup, pageNumberDigits: m },
                              }))
                            }
                            className={`py-1.5 text-xs rounded border ${
                              activeDoc.pageSetup.pageNumberDigits === m
                                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                                : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                            }`}
                          >
                            {m === 'hindi' ? 'देवनागरी (१, २)' : 'लैटिन (1, 2)'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] space-y-1.5">
                      <span className="block text-xs font-semibold">खंड संख्या अंक</span>
                      <div className="grid grid-cols-2 gap-2">
                        {(['hindi', 'latin'] as PettyNumeralMode[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() =>
                              updateDoc((p) => ({
                                ...p,
                                pageSetup: { ...p.pageSetup, clauseDigits: m },
                              }))
                            }
                            className={`py-1.5 text-xs rounded border ${
                              activeDoc.pageSetup.clauseDigits === m
                                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white border-transparent'
                                : 'bg-white dark:bg-[#0B0B0B] border-slate-300 dark:border-[#20232B]'
                            }`}
                          >
                            {m === 'hindi' ? 'देवनागरी (१, २)' : 'लैटिन (1, 2)'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      {isHindi ? 'पृष्ठ शीर्ष (Header Text — वैकल्पिक)' : 'Optional Running Header'}
                    </label>
                    <PettyField
                      language={activeDoc.language}
                      value={activeDoc.pageSetup.headerText}
                      onChange={(v) =>
                        updateDoc((p) => ({
                          ...p,
                          pageSetup: { ...p.pageSetup, headerText: v },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      {isHindi ? 'पृष्ठ पाद (Footer Text — वैकल्पिक)' : 'Optional Running Footer'}
                    </label>
                    <PettyField
                      language={activeDoc.language}
                      value={activeDoc.pageSetup.footerText}
                      onChange={(v) =>
                        updateDoc((p) => ({
                          ...p,
                          pageSetup: { ...p.pageSetup, footerText: v },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={activeDoc.pageSetup.includeTableOfContents}
                    onChange={(e) =>
                      updateDoc((p) => ({
                        ...p,
                        pageSetup: { ...p.pageSetup, includeTableOfContents: e.target.checked },
                      }))
                    }
                  />
                  <span>
                    {isHindi
                      ? 'विषय-सूची (Table of Contents — उपनियम व दीर्घ अनुबंधों हेतु) सम्मिलित करें'
                      : 'Include Table of Contents (real Word TOC field + live preview TOC)'}
                  </span>
                </label>
              </div>
            )}
          </div>
        )}

        {/* RIGHT PANE: WYSIWYG PREVIEW */}
        {viewMode !== 'editor' && (
          <div
            className={`${
              viewMode === 'split' ? 'xl:col-span-6 xl:sticky xl:top-4 h-[78vh]' : 'h-[82vh]'
            }`}
          >
            <PettyPagePreview
              doc={activeDoc}
              onRequestPrintPdf={() => void handleExportAction('pdf')}
            />
          </div>
        )}
      </div>

      {/* NEW DOCUMENT / LANGUAGE & TEMPLATE PICKER MODAL */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl max-w-4xl w-full max-h-[86vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0A1628] dark:text-white">
                  Create New Petty Document / नया विविध दस्तावेज़ बनाएँ
                </h3>
                <p className="text-xs text-slate-500">
                  Choose document language first — each language loads its own templates, fonts & default page size.
                </p>
              </div>

              {/* Explicit Per-Document Language Toggle */}
              <div className="flex items-center gap-2">
                <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B]">
                  <button
                    type="button"
                    onClick={() => {
                      setCreationLang('english');
                      setTemplateCatFilter('All');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                      creationLang === 'english'
                        ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white'
                        : 'text-slate-600 dark:text-[#A1A1AA]'
                    }`}
                  >
                    English (A4 · 12pt)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreationLang('hindi');
                      setTemplateCatFilter('All');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold petty-hindi-font ${
                      creationLang === 'hindi'
                        ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white'
                        : 'text-slate-600 dark:text-[#A1A1AA]'
                    }`}
                  >
                    हिंदी (Legal · 14pt Mangal)
                  </button>
                </div>
                {onOpenMasterTemplates && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewModal(false);
                      onOpenMasterTemplates();
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-[#20232B] text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-[#101010]"
                  >
                    {creationLang === 'hindi'
                      ? 'टेम्पलेट प्रबंधित करें (Master Library) →'
                      : 'Manage Templates in Master Library →'}
                  </button>
                )}
                <button type="button" onClick={() => setShowNewModal(false)} className="p-1.5">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-5 py-2.5 border-b border-slate-100 dark:border-[#20232B] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(creationLang === 'english'
                  ? ['All', 'Agreements & Contracts', 'Society & Organisation', 'Notices, Deeds & Misc', 'Custom']
                  : ['All', 'संविदा एवं अनुबंध', 'संस्था / सोसायटी कार्य', 'सूचना, विलेख एवं अन्य', 'Custom']
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setTemplateCatFilter(cat)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium ${
                      templateCatFilter === cat
                        ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white'
                        : 'bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-[#A1A1AA]'
                    }`}
                  >
                    {cat === 'All' && creationLang === 'hindi' ? 'सभी' : cat}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-500">
                Add, extract (Word/PDF), edit or delete Petty templates under Master Template Library → Petty Case Templates
              </span>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3">
              {allTemplates
                .filter(
                  (t) =>
                    t.language === creationLang &&
                    (templateCatFilter === 'All' || t.category === templateCatFilter)
                )
                .map((tpl) => (
                  <div
                    key={tpl.id}
                    className={`p-3.5 rounded-xl border border-slate-200 dark:border-[#20232B] bg-slate-50/70 dark:bg-[#0B0B0B] flex flex-col justify-between gap-2.5 ${
                      creationLang === 'hindi' ? 'petty-hindi-font' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-bold">{tpl.name}</h4>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-200 dark:bg-[#101010] shrink-0">
                          {tpl.category}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1">
                        {tpl.description}
                      </p>
                      {tpl.sourceFormatSummary && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-1">
                          {tpl.sourceFormatSummary}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void handleStartFromTemplate(tpl)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white hover:opacity-90"
                      >
                        {creationLang === 'hindi' ? 'इस प्रारूप से शुरू करें' : 'Create from Template'}
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* SAVED DOCUMENTS MODAL */}
      {showSavedModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">
                  {isHindi ? `सहेजे गए पेटी दस्तावेज़ (${documents.length})` : `Saved Petty Documents (${documents.length})`}
                </h3>
                <p className="text-xs text-slate-500">
                  {isHindi
                    ? 'उच्च न्यायालय व जिला न्यायालय अभिलेखों से पूर्णतः पृथक'
                    : 'Completely isolated from High Court & District Courts lists'}
                </p>
              </div>
              <button type="button" onClick={() => setShowSavedModal(false)} className="p-1.5">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5">
              {documents.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  No saved Petty documents yet.
                </div>
              ) : (
                documents.map((d) => (
                  <div
                    key={d.id}
                    className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                      d.id === activeDoc.id
                        ? 'border-[#C59B43] bg-[#C59B43]/10'
                        : 'border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B]'
                    }`}
                  >
                    <div className={`min-w-0 flex-1 ${d.language === 'hindi' ? 'petty-hindi-font' : ''}`}>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold truncate">{d.title}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-[#101010]">
                          {d.language === 'hindi' ? 'हिंदी' : 'EN'} · {d.pageSetup.paperSize}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {d.parties.map((p) => p.name).filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          dirtyRef.current = false;
                          setActiveDoc(d);
                          setShowSavedModal(false);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white"
                      >
                        {d.language === 'hindi' ? 'खोलें' : 'Open'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDuplicateDoc(d.id)}
                        title="Duplicate"
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-[#20232B]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDoc(d.id)}
                        title="Delete"
                        className="p-1.5 rounded-lg border border-red-300 text-red-600"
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

      {/* VERSION SNAPSHOTS MODAL */}
      {showVersionsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl max-w-2xl w-full max-h-[82vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {isHindi ? 'संस्करण इतिहास (Version Snapshots)' : 'Version Snapshots & Restore'}
              </h3>
              <button type="button" onClick={() => setShowVersionsModal(false)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateVersionSnapshot}
              className="px-5 py-3 border-b border-slate-100 dark:border-[#20232B] flex gap-2"
            >
              <PettyField
                language={activeDoc.language}
                value={snapshotLabel}
                onChange={setSnapshotLabel}
                placeholder={isHindi ? 'स्नैपशॉट नाम (जैसे प्रथम ड्राफ्ट)' : 'Snapshot label (e.g. Before client review)'}
                className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white"
              >
                {isHindi ? 'स्नैपशॉट सहेजें' : 'Save Snapshot'}
              </button>
            </form>

            <div className="p-5 overflow-y-auto space-y-2">
              {versions.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-500">
                  {isHindi ? 'अभी कोई सहेजा गया संस्करण स्नैपशॉट नहीं है।' : 'No snapshots saved for this document yet.'}
                </div>
              ) : (
                versions.map((ver) => (
                  <div
                    key={ver.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-[#20232B] bg-slate-50 dark:bg-[#0B0B0B] flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-bold">{ver.label}</div>
                      <div className="text-[11px] text-slate-500">
                        {new Date(ver.createdAt).toLocaleString()} · {ver.createdBy} ·{' '}
                        {ver.snapshot.clauses.length} clauses
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRestoreSnapshot(ver)}
                      className="px-2.5 py-1 rounded text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white"
                    >
                      {isHindi ? 'पुनर्स्थापित करें' : 'Restore'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* FINAL CHECK MODAL */}
      {showFinalCheckModal.open && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="max-w-2xl w-full relative">
            <button
              type="button"
              onClick={() => setShowFinalCheckModal({ open: false })}
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-100 dark:bg-[#101010] z-10"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
            <PettyFinalCheckPanel
              language={activeDoc.language}
              issues={finalCheckIssues}
              onFixDoubledSpaces={() => updateDoc((p) => cleanPettyDoubledSpaces(p))}
              onFixHindiPunctuation={() => updateDoc((p) => cleanPettyHindiPunctuation(p))}
              exportActionLabel={
                showFinalCheckModal.pendingAction === 'docx'
                  ? isHindi ? 'DOCX डाउनलोड करें' : 'Download DOCX'
                  : showFinalCheckModal.pendingAction === 'pdf'
                    ? isHindi ? 'PDF प्रिंट खोलें' : 'Open PDF Print'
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
