import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Bell,
  CalendarDays,
  ChevronDown,
  Cpu,
  FileText,
  Lock,
  LogOut,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { AdvocateBandIcon } from './components/AdvocateBandIcon';
import { ChamberIntroOverlay } from './components/ChamberIntroOverlay';
import {
  SearchFilterCategory,
  UniversalSearchModal,
} from './components/UniversalSearchModal';
import {
  CHAMBER_DURATION,
  CHAMBER_EASE,
  ChamberButton,
  ChamberInput,
  ChamberProgressBar,
  ChamberScrollTopButton,
  ChamberToastItem,
  ChamberToastViewport,
  StatusNotice,
} from './components/ui/ChamberPrimitives';
import {
  AuditLogEntry,
  AuthSessionState,
  CaseMatter,
  DraftLanguage,
  GeneratedDocument,
  KnowledgeNote,
  LegalDraft,
  MasterTemplate,
  MentionMemoFormat,
  MentionMemoRecord,
  NavSection,
  ProceedingCategory,
  SecuritySettings,
  StudioDraftingMode,
} from './types/legal';
import {
  loadOrSeedVault,
  sha256Hex,
  VaultState,
} from './services/localVault';
import {
  copyDocumentAsNewDraft,
  copyDraftFromExisting,
  deleteCentralMentionMemoRecord,
  deleteCentralTemplate,
  fetchCentralBootstrap,
  fetchSessionState,
  importLocalVaultToServer,
  logCentralAudit,
  logoutFromChamber,
  recordDocumentAccess,
  saveCentralCase,
  saveCentralDocument,
  saveCentralDraft,
  saveCentralKnowledge,
  saveCentralMentionMemoFormat,
  saveCentralMentionMemoRecord,
  saveCentralProceedings,
  saveCentralSettings,
  saveCentralTemplate,
} from './services/centralVaultClient';
import { AuthGateView } from './components/AuthGateView';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { DraftingStudio } from './components/DraftingStudio';
import { MentionMemoView } from './components/MentionMemoView';
import { ProceedingLibraryView } from './components/ProceedingLibraryView';
import { TemplateLibraryDomain, TemplateLibraryView } from './components/TemplateLibraryView';
import { DocumentCentreView } from './components/DocumentCentreView';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { VaultSecurityView } from './components/VaultSecurityView';
import { DistrictDraftingView } from './districtCourts/components/DistrictDraftingView';
import { PettyDraftingView } from './petty/components/PettyDraftingView';
import { BillingView } from './billing/components/BillingView';
import { CaseCalendarView } from './components/CaseCalendarView';
import { AiServerStatus, CustomizeChamberModal } from './components/CustomizeChamberModal';
import { buildAiRequestHeaders, setStoredGeminiApiKey } from './services/aiClient';
import { buildCalendarEvents, getTodayDateKey, normalizeToDateKey } from './utils/caseCalendar';
import { WorkplanView } from './workplan/components/WorkplanView';
import { QuickCaptureFab, QuickCaptureModal } from './workplan/components/QuickCaptureModal';
import type { DraftingNavigationTarget, WorkItem } from './workplan/types';
import {
  deleteWorkplanItem,
  loadWorkplanItems,
  saveAllWorkplanItems,
  saveWorkplanItem,
} from './workplan/workplanStorage';

const SECTION_TITLES: Record<NavSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Chamber Dashboard',
    subtitle: 'Overview of chamber matters, saved drafts, templates, and urgent filing shortcuts',
  },
  workplan: {
    title: 'Chamber Workplan',
    subtitle: 'Local-first command centre for ideas, fresh filings, active cases, citations & trajectory',
  },
  calendar: {
    title: 'Case Management Calendar',
    subtitle: 'Color-categorized cause list for High Court, District Courts, Family/MACT, Petty & Mention Memos',
  },
  studio: {
    title: 'Drafting Studio',
    subtitle: 'Prepare, edit, approve, and export court-ready pleadings in English or Hindi',
  },
  district_courts: {
    title: 'जिला न्यायालय अभिलेखन (District Courts Drafting)',
    subtitle: 'यूनिकोड हिंदी / मंगल फ़ॉन्ट · लीगल पेपर (8.5" × 14") · उच्च न्यायालय कार्यक्षेत्र से पूर्णतः पृथक',
  },
  petty: {
    title: 'Petty — विविध / पेटी कार्य',
    subtitle: 'Contracts, Society By-Laws, Notices & Deeds · Bilingual (English A4 / Hindi Legal Mangal)',
  },
  mention_memo: {
    title: 'Mention Memo',
    subtitle: 'Constant single-page format across all case types — upload format & generate 1-page output',
  },
  proceedings: {
    title: 'Proceeding Library',
    subtitle: 'Criminal, Constitutional, Civil, Family, Motor Accident & custom categories',
  },
  templates: {
    title: 'Master Template Library',
    subtitle: 'High Court, District Court & Petty Case Templates — each stored separately in its own chamber database',
  },
  documents: {
    title: 'Document Centre',
    subtitle: 'Matter-wise chamber folders for saved drafts, DOCX, ODT, and PDF filings',
  },
  knowledge: {
    title: 'Legal Knowledge Base',
    subtitle: 'Judgments, statutory transitional notes, reusable grounds & Obsidian Markdown export',
  },
  billing: {
    title: 'Chamber Billing & Client Accounts',
    subtitle: 'Create bills, record payments, track client balances & download A4 PDF statements and receipts',
  },
  vault: {
    title: 'Vault & Security',
    subtitle: 'Network & device access, user authentication, PII redaction, backups & audit history',
  },
};

function getInitials(rawName?: string): string {
  if (!rawName) return 'CD';
  const cleaned = rawName
    .replace(/^adv\.?\s+/i, '')
    .replace(/^advocate\s+/i, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function App() {
  const [sessionState, setSessionState] = useState<AuthSessionState | null>(null);
  const [vault, setVault] = useState<VaultState | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [templatesDomain, setTemplatesDomain] = useState<TemplateLibraryDomain>('high_court');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const initialLockCheckedRef = useRef(false);

  // Header popovers
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; right: number }>({
    top: 64,
    right: 24,
  });
  const headerMenusRef = useRef<HTMLDivElement | null>(null);
  const notifTriggerRef = useRef<HTMLButtonElement | null>(null);
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const notifPanelRef = useRef<HTMLDivElement | null>(null);
  const profilePanelRef = useRef<HTMLDivElement | null>(null);

  // Studio routing context
  const [studioMatterId, setStudioMatterId] = useState<string | undefined>(undefined);
  const [studioDraftId, setStudioDraftId] = useState<string | undefined>(undefined);
  const [studioProceedingId, setStudioProceedingId] = useState<string | undefined>(undefined);
  const [studioQuickOpts, setStudioQuickOpts] = useState<
    | {
        court?: string;
        language?: DraftLanguage;
        title?: string;
        draftingMode?: StudioDraftingMode;
        openSubTab?: 'studio' | 'rough';
      }
    | undefined
  >(undefined);

  // Document preview modal routing
  const [previewDoc, setPreviewDoc] = useState<GeneratedDocument | null>(null);

  // Customization & Server AI API modal + status
  const [customizeTab, setCustomizeTab] = useState<'theme' | 'ai' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInitialCategory, setSearchInitialCategory] =
    useState<SearchFilterCategory>('all');
  const [workplanItems, setWorkplanItems] = useState<WorkItem[]>([]);
  const [workplanLoading, setWorkplanLoading] = useState<boolean>(true);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState<boolean>(false);
  const [aiServerStatus, setAiServerStatus] = useState<AiServerStatus>({
    checked: false,
    reachable: false,
    aiConfigured: false,
  });
  const [toasts, setToasts] = useState<ChamberToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (input: Omit<ChamberToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = input.durationMs ?? 4500;
      setToasts((prev) => [...prev.slice(-3), { ...input, id, durationMs }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadWorkplanItems()
      .then((loaded) => {
        if (active) {
          setWorkplanItems(loaded);
          setWorkplanLoading(false);
        }
      })
      .catch(() => {
        if (active) setWorkplanLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveWorkplanItem = useCallback(async (item: WorkItem) => {
    await saveWorkplanItem(item);
    setWorkplanItems((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      const next = exists
        ? prev.map((x) => (x.id === item.id ? item : x))
        : [item, ...prev];
      return next.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    });
  }, []);

  const handleReplaceAllWorkplanItems = useCallback(async (nextItems: WorkItem[]) => {
    await saveAllWorkplanItems(nextItems);
    setWorkplanItems(
      [...nextItems].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    );
  }, []);

  const handleDeleteWorkplanItem = useCallback(async (id: string) => {
    await deleteWorkplanItem(id);
    setWorkplanItems((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const handleOpenDraftingFromWorkplan = (nav: DraftingNavigationTarget) => {
    if (nav.target === 'district_courts') {
      setActiveSection('district_courts');
      return;
    }
    if (nav.target === 'petty') {
      setActiveSection('petty');
      return;
    }
    handleStartProceedingDraft(nav.proceedingTypeId || 'proc-misc-civil', {
      court: nav.court,
      title: nav.title,
      draftingMode: nav.draftingMode || 'pending_application',
    });
  };

  const refreshAiHealth = useCallback(async (overrideApiKey?: string): Promise<AiServerStatus> => {
    try {
      const res = await fetch('/api/health', {
        credentials: 'include',
        headers: buildAiRequestHeaders(undefined, overrideApiKey),
      });
      if (!res.ok) {
        const next: AiServerStatus = {
          checked: true,
          reachable: false,
          aiConfigured: false,
          keySource: 'none',
        };
        setAiServerStatus(next);
        return next;
      }
      const data = await res.json();
      const next: AiServerStatus = {
        checked: true,
        reachable: true,
        aiConfigured: Boolean(data.aiConfigured),
        keySource: data.keySource,
        mode: data.mode,
      };
      setAiServerStatus(next);
      return next;
    } catch {
      const next: AiServerStatus = {
        checked: true,
        reachable: false,
        aiConfigured: false,
        keySource: 'none',
      };
      setAiServerStatus(next);
      return next;
    }
  }, []);

  const refreshCentralVault = useCallback(async () => {
    const loaded = await fetchCentralBootstrap();
    setVault(loaded);
    if (loaded.settings.customGeminiApiKey) {
      setStoredGeminiApiKey(loaded.settings.customGeminiApiKey);
    }
    void refreshAiHealth(loaded.settings.customGeminiApiKey);
    return loaded;
  }, [refreshAiHealth]);

  const refreshSessionAndVault = useCallback(async () => {
    setBootError(null);
    try {
      const session = await fetchSessionState();
      setSessionState(session);

      if (!session.authenticated) {
        setVault(null);
        setIsLocked(false);
        return;
      }

      let loaded = await fetchCentralBootstrap();

      if (
        session.standaloneLocalMode &&
        loaded.cases.length === 0 &&
        loaded.drafts.length === 0 &&
        loaded.documents.length === 0
      ) {
        try {
          const localLegacy = await loadOrSeedVault();
          if (localLegacy.cases.length > 0 || localLegacy.templates.length > 0) {
            await importLocalVaultToServer(localLegacy);
            loaded = await fetchCentralBootstrap();
          }
        } catch {
          // Non-fatal fallback; central DB already seeded defaults
        }
      }

      setVault(loaded);
      if (loaded.settings.customGeminiApiKey) {
        setStoredGeminiApiKey(loaded.settings.customGeminiApiKey);
      }

      if (
        !initialLockCheckedRef.current &&
        session.standaloneLocalMode &&
        loaded.settings.lockEnabled &&
        loaded.settings.passcodeHash
      ) {
        setIsLocked(true);
      }
      initialLockCheckedRef.current = true;
      void refreshAiHealth(loaded.settings.customGeminiApiKey);
    } catch (err: unknown) {
      setBootError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Chamber Draft backend server.'
      );
    }
  }, [refreshAiHealth]);

  useEffect(() => {
    void refreshSessionAndVault();

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchInitialCategory('all');
        setSearchOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setNotificationsOpen(false);
        setProfileMenuOpen(false);
      }
    };
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (headerMenusRef.current && headerMenusRef.current.contains(target)) ||
        (notifPanelRef.current && notifPanelRef.current.contains(target)) ||
        (profilePanelRef.current && profilePanelRef.current.contains(target))
      ) {
        return;
      }
      setNotificationsOpen(false);
      setProfileMenuOpen(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('keydown', handleGlobalKey);
    window.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('keydown', handleGlobalKey);
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, [refreshSessionAndVault]);

  // Synchronize .dark class & localStorage whenever vault theme changes
  useEffect(() => {
    if (!vault) return;
    const isAmoled = vault.settings.theme === 'amoled';
    document.documentElement.classList.toggle('dark', isAmoled);
    try {
      localStorage.setItem('chamber-draft-theme', isAmoled ? 'amoled' : 'light');
    } catch {
      // Ignore storage quota errors
    }
  }, [vault?.settings.theme]);

  const handleApiError = (err: unknown, fallback: string) => {
    const msg = err instanceof Error ? err.message : fallback;
    setActionError(msg);
    pushToast({ tone: 'error', title: 'Action Failed', description: msg });
    throw err instanceof Error ? err : new Error(msg);
  };

  const handleLogAudit = async (
    action: string,
    category: AuditLogEntry['category'],
    details: string
  ) => {
    try {
      const entry = await logCentralAudit(action, category, details);
      setVault((prev) => (prev ? { ...prev, auditLog: [entry, ...prev.auditLog] } : prev));
    } catch {
      // Audit failures must not block user drafting workflow
    }
  };

  const handleSaveCase = async (matter: CaseMatter) => {
    setActionError(null);
    try {
      const saved = await saveCentralCase(matter);
      setVault((prev) => {
        if (!prev) return prev;
        const exists = prev.cases.some((c) => c.id === saved.id);
        const nextCases = exists
          ? prev.cases.map((c) => (c.id === saved.id ? saved : c))
          : [saved, ...prev.cases];
        return { ...prev, cases: nextCases };
      });
      pushToast({ tone: 'success', title: 'Case Saved', description: saved.title });
    } catch (err) {
      handleApiError(err, 'Unable to save case matter.');
    }
  };

  const handleSaveDraft = async (draft: LegalDraft) => {
    setActionError(null);
    try {
      const saved = await saveCentralDraft(draft);
      setVault((prev) => {
        if (!prev) return prev;
        const exists = prev.drafts.some((d) => d.id === saved.id);
        const nextDrafts = exists
          ? prev.drafts.map((d) => (d.id === saved.id ? saved : d))
          : [saved, ...prev.drafts];
        return { ...prev, drafts: nextDrafts };
      });
      pushToast({ tone: 'success', title: 'Draft Saved', description: `${saved.matterTitle} (v${saved.version})` });
    } catch (err) {
      handleApiError(err, 'Unable to save draft.');
    }
  };

  const handleSaveTemplate = async (template: MasterTemplate) => {
    setActionError(null);
    try {
      const saved = await saveCentralTemplate(template);
      setVault((prev) => {
        if (!prev) return prev;
        const exists = prev.templates.some((t) => t.id === saved.id);
        const nextTemplates = exists
          ? prev.templates.map((t) => (t.id === saved.id ? saved : t))
          : [saved, ...prev.templates];
        return { ...prev, templates: nextTemplates };
      });
      pushToast({ tone: 'success', title: 'Master Format Saved', description: saved.name });
    } catch (err) {
      handleApiError(err, 'Unable to save master template.');
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setActionError(null);
    try {
      await deleteCentralTemplate(id);
      setVault((prev) => {
        if (!prev) return prev;
        return { ...prev, templates: prev.templates.filter((t) => t.id !== id) };
      });
    } catch (err) {
      handleApiError(err, 'Unable to delete master template.');
    }
  };

  const handleSaveDocument = async (doc: GeneratedDocument) => {
    setActionError(null);
    try {
      const saved = await saveCentralDocument(doc);
      setVault((prev) => {
        if (!prev) return prev;
        const exists = prev.documents.some((d) => d.id === saved.id);
        const nextDocs = exists
          ? prev.documents.map((d) => (d.id === saved.id ? saved : d))
          : [saved, ...prev.documents];
        return { ...prev, documents: nextDocs };
      });
      pushToast({ tone: 'success', title: 'Document Archived', description: saved.fileName || saved.matterTitle });
    } catch (err) {
      handleApiError(err, 'Unable to save document.');
    }
  };

  const handleRecordDocumentAccess = async (docId: string, mode: 'view' | 'download') => {
    try {
      await recordDocumentAccess(docId, mode);
      const now = new Date().toISOString();
      setVault((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === docId ? { ...d, lastAccessedAt: now } : d
          ),
        };
      });
    } catch {
      // Access logging should not disrupt read-only preview/download
    }
  };

  const handleCopyDraftFromExisting = async (draftId: string) => {
    setActionError(null);
    try {
      const copied = await copyDraftFromExisting(draftId);
      setVault((prev) => {
        if (!prev) return prev;
        return { ...prev, drafts: [copied, ...prev.drafts] };
      });
      handleOpenCaseInStudio(copied.matterId, copied.id);
    } catch (err) {
      handleApiError(err, 'Unable to create new draft copy from existing draft.');
    }
  };

  const handleCopyDocumentAsNewDraft = async (docId: string) => {
    setActionError(null);
    try {
      const copied = await copyDocumentAsNewDraft(docId);
      await refreshCentralVault();
      handleOpenCaseInStudio(copied.matterId, copied.id);
    } catch (err) {
      handleApiError(err, 'Unable to create new draft from existing document.');
    }
  };

  const handleSaveProceedings = async (updated: ProceedingCategory[]) => {
    setActionError(null);
    try {
      await saveCentralProceedings(updated);
      setVault((prev) => (prev ? { ...prev, proceedings: updated } : prev));
    } catch (err) {
      handleApiError(err, 'Unable to update proceeding library.');
    }
  };

  const handleSaveKnowledge = async (note: KnowledgeNote) => {
    setActionError(null);
    try {
      const saved = await saveCentralKnowledge(note);
      setVault((prev) => {
        if (!prev) return prev;
        const exists = prev.knowledge.some((k) => k.id === saved.id);
        const nextKnowledge = exists
          ? prev.knowledge.map((k) => (k.id === saved.id ? saved : k))
          : [saved, ...prev.knowledge];
        return { ...prev, knowledge: nextKnowledge };
      });
    } catch (err) {
      handleApiError(err, 'Unable to save knowledge note.');
    }
  };

  const handleUpdateSettings = async (next: SecuritySettings) => {
    setActionError(null);
    try {
      const saved = await saveCentralSettings(next);
      setStoredGeminiApiKey(saved.customGeminiApiKey);
      setVault((prev) => (prev ? { ...prev, settings: saved } : prev));
      if (saved.customGeminiApiKey !== vault?.settings.customGeminiApiKey) {
        void refreshAiHealth(saved.customGeminiApiKey);
      }
    } catch (err) {
      handleApiError(err, 'Unable to update chamber settings.');
    }
  };

  const handleSaveMentionMemoFormat = async (format: MentionMemoFormat | null) => {
    setActionError(null);
    try {
      await saveCentralMentionMemoFormat(format);
      setVault((prev) => (prev ? { ...prev, mentionMemoFormat: format } : prev));
    } catch (err) {
      handleApiError(err, 'Unable to update constant Mention Memo format.');
    }
  };

  const handleSaveMentionMemoRecord = async (record: MentionMemoRecord) => {
    setActionError(null);
    try {
      const saved = await saveCentralMentionMemoRecord(record);
      setVault((prev) => {
        if (!prev) return prev;
        const existing = prev.mentionMemos || [];
        const exists = existing.some((m) => m.id === saved.id);
        const next = exists
          ? existing.map((m) => (m.id === saved.id ? saved : m))
          : [saved, ...existing];
        return { ...prev, mentionMemos: next };
      });
    } catch (err) {
      handleApiError(err, 'Unable to save Mention Memo record.');
    }
  };

  const handleDeleteMentionMemoRecord = async (id: string) => {
    setActionError(null);
    try {
      await deleteCentralMentionMemoRecord(id);
      setVault((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          mentionMemos: (prev.mentionMemos || []).filter((m) => m.id !== id),
        };
      });
    } catch (err) {
      handleApiError(err, 'Unable to delete Mention Memo record.');
    }
  };

  const handleRestoreVault = async (restored: VaultState) => {
    setActionError(null);
    try {
      await importLocalVaultToServer(restored);
      if (restored.settings) {
        await saveCentralSettings(restored.settings);
      }
      if (restored.proceedings) {
        await saveCentralProceedings(restored.proceedings);
      }
      await refreshCentralVault();
      await handleLogAudit(
        'Restored Encrypted Chamber Backup',
        'Security',
        'Imported encrypted backup into central Chamber Draft server'
      );
    } catch (err) {
      handleApiError(err, 'Unable to restore encrypted backup into central server.');
    }
  };

  const handleLogout = async () => {
    try {
      await logoutFromChamber();
    } finally {
      await refreshSessionAndVault();
    }
  };

  const handleStartProceedingDraft = (
    proceedingTypeId: string,
    quickOptions?: {
      court?: string;
      language?: DraftLanguage;
      title?: string;
      draftingMode?: StudioDraftingMode;
      openSubTab?: 'studio' | 'rough';
    }
  ) => {
    setStudioMatterId(undefined);
    setStudioDraftId(undefined);
    setStudioProceedingId(proceedingTypeId);
    setStudioQuickOpts(quickOptions);
    setActiveSection('studio');
  };

  const handleOpenCaseInStudio = (matterId: string, draftId?: string) => {
    setStudioProceedingId(undefined);
    setStudioQuickOpts(undefined);
    setStudioMatterId(matterId);
    setStudioDraftId(draftId);
    setActiveSection('studio');
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vault?.settings.passcodeHash) {
      setIsLocked(false);
      return;
    }
    const candidate = await sha256Hex(unlockInput);
    if (candidate === vault.settings.passcodeHash) {
      setIsLocked(false);
      setUnlockInput('');
      setUnlockError('');
      await handleLogAudit('Unlocked Chamber Vault', 'Security', 'Private advocate login succeeded');
      pushToast({ tone: 'info', title: 'Chamber Unlocked', description: 'Private advocate session resumed.' });
    } else {
      setUnlockError('Invalid chamber passcode.');
    }
  };

  const headerMeta = SECTION_TITLES[activeSection];
  const isCompact = Boolean(vault?.settings.uiCompactDensity);
  const currentUser = sessionState?.currentUser || null;
  const isReadOnlyRemote = Boolean(currentUser && currentUser.role !== 'admin');
  const isAmoled = vault?.settings.theme === 'amoled';

  const displayAdvocateName =
    currentUser && !sessionState?.standaloneLocalMode
      ? currentUser.displayName
      : vault?.settings.advocateName || 'Advocate';

  const avatarInitials = useMemo(() => getInitials(displayAdvocateName), [displayAdvocateName]);

  const notificationItems = useMemo(() => {
    if (!vault) return [];
    const todayKey = getTodayDateKey();
    const unapprovedDrafts = vault.drafts
      .filter((d) => d.approvalStatus !== 'Advocate Approved')
      .slice(0, 4)
      .map((d) => ({
        id: `notif-draft-${d.id}`,
        title: d.matterTitle,
        meta: `${d.approvalStatus} · ${d.proceedingName}`,
        kind: 'Pending Review',
        onClick: () => {
          handleOpenCaseInStudio(d.matterId, d.id);
          setNotificationsOpen(false);
        },
      }));

    const upcomingEvs = buildCalendarEvents({
      cases: vault.cases,
      mentionMemos: vault.mentionMemos || [],
    })
      .filter((ev) => ev.dateKey >= todayKey)
      .slice(0, 4)
      .map((ev) => ({
        id: `notif-ev-${ev.id}`,
        title: ev.title,
        meta: `${ev.dateKey === todayKey ? 'Today' : ev.dateKey} · ${ev.courtName}`,
        kind: 'Hearing',
        onClick: () => {
          if (ev.matterId) {
            handleOpenCaseInStudio(ev.matterId);
          } else {
            setActiveSection('calendar');
          }
          setNotificationsOpen(false);
        },
      }));

    return [...upcomingEvs, ...unapprovedDrafts];
  }, [vault]);

  const handleToggleTheme = async () => {
    if (!vault) return;
    const nextTheme = vault.settings.theme === 'amoled' ? 'light' : 'amoled';
    if (isReadOnlyRemote) {
      setVault((prev) =>
        prev ? { ...prev, settings: { ...prev.settings, theme: nextTheme } } : prev
      );
      return;
    }
    await handleUpdateSettings({ ...vault.settings, theme: nextTheme });
    await handleLogAudit(
      'Switched Chamber Theme',
      'Security',
      nextTheme === 'amoled' ? 'AMOLED Black Dark Mode' : 'Parchment Light Mode'
    );
    pushToast({
      tone: 'info',
      title: nextTheme === 'amoled' ? 'AMOLED Obsidian Active' : 'Parchment Light Active',
    });
  };

  const introReady =
    Boolean(vault) ||
    Boolean(sessionState && !sessionState.authenticated) ||
    Boolean(bootError);

  return (
    <MotionConfig reducedMotion="user">
      <ChamberIntroOverlay vaultReady={introReady} />
      <ChamberToastViewport toasts={toasts} onDismiss={dismissToast} />

      <AnimatePresence mode="wait">
      {bootError ? (
        <motion.div
          key="root-boot-error"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          className="min-h-screen bg-black text-white flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-[#080808] border border-red-500/40 rounded-2xl p-6 text-center space-y-4">
            <AdvocateBandIcon className="w-11 h-11 mx-auto" />
            <div className="font-serif-legal text-xl font-bold tracking-wide">CHAMBER DRAFT</div>
            <p className="text-xs text-red-300 leading-relaxed">{bootError}</p>
            <ChamberButton
              variant="primary"
              size="md"
              onClick={() => void refreshSessionAndVault()}
            >
              Retry Connection
            </ChamberButton>
          </div>
        </motion.div>
      ) : sessionState && !sessionState.authenticated ? (
        <motion.div
          key="root-auth-gate"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
        >
          <AuthGateView
            sessionState={sessionState}
            onAuthenticated={refreshSessionAndVault}
          />
        </motion.div>
      ) : !vault ? (
        <motion.div
          key="root-connecting"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          className="min-h-screen bg-black text-white flex items-center justify-center p-6"
        >
          <div className="text-center space-y-3 w-64">
            <AdvocateBandIcon className="w-12 h-12 mx-auto" />
            <div className="font-serif-legal text-2xl font-bold tracking-wide">CHAMBER DRAFT</div>
            <p className="text-xs text-[#A1A1AA]">Connecting to Chamber Vault...</p>
            <ChamberProgressBar active />
          </div>
        </motion.div>
      ) : isLocked ? (
        <motion.div
          key="root-locked"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          className="min-h-screen bg-[#0A1628] dark:bg-black flex items-center justify-center p-6"
        >
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl max-w-md w-full p-8 space-y-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <AdvocateBandIcon className="w-10 h-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <h1 className="font-serif-legal text-xl font-bold text-[#0A1628] dark:text-white">
                  CHAMBER DRAFT
                </h1>
                <p className="text-xs text-slate-500 dark:text-[#A1A1AA] flex items-center gap-1.5">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>Private Advocate Chamber Vault Locked</span>
                </p>
              </div>
            </div>

            <form onSubmit={handleUnlock} className="space-y-4">
              <div className="chamber-field-group">
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Chamber Passcode
                </label>
                <ChamberInput
                  type="password"
                  autoFocus
                  required
                  value={unlockInput}
                  onChange={(e) => setUnlockInput(e.target.value)}
                  placeholder="Enter passcode to unlock local records"
                />
              </div>
              {unlockError && <p className="text-xs text-red-700 dark:text-red-400">{unlockError}</p>}
              <ChamberButton type="submit" variant="primary" className="w-full h-10">
                Unlock Chamber
              </ChamberButton>
            </form>
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="root-workspace"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          className="min-h-screen flex flex-col lg:flex-row bg-[#F6F7F9] dark:bg-black text-[#0F172A] dark:text-white transition-colors"
        >
          <Sidebar
            activeSection={activeSection}
            onSelectSection={setActiveSection}
            onOpenSearch={() => {
              setSearchInitialCategory('all');
              setSearchOpen(true);
            }}
            isOnline={isOnline}
            settings={vault.settings}
            sessionState={sessionState}
            onLogout={handleLogout}
            onLockChamber={() => {
              if (sessionState && !sessionState.standaloneLocalMode) {
                void handleLogout();
              } else {
                setIsLocked(true);
              }
            }}
            counts={{
              cases: vault.cases.length,
              drafts: vault.drafts.length,
              templates: vault.templates.length,
              documents: vault.documents.length,
              mentionMemos: (vault.mentionMemos || []).length,
              scheduledHearings: vault.cases.filter((c) => Boolean(normalizeToDateKey(c.nextHearingDate))).length,
              workplan: workplanItems.filter(
                (w) => w.status !== 'Completed' && w.status !== 'Archived'
              ).length,
            }}
          />

          <div className="flex-1 flex flex-col min-w-0">
            {/* Top Workspace Header */}
            <header
              className={`bg-white dark:bg-[#050505] border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-3 transition-colors sticky top-0 z-30 ${
                isCompact ? 'px-5 lg:px-6 py-2.5' : 'px-5 sm:px-6 lg:px-8 py-3'
              }`}
            >
              <div className="flex items-center gap-4 min-w-0 flex-1">
                {activeSection !== 'dashboard' && (
                  <div className="min-w-0 hidden md:block">
                    <h2 className="text-sm sm:text-base font-semibold text-[#0A1628] dark:text-white truncate tracking-[-0.01em]">
                      {headerMeta.title}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA] truncate">
                      {headerMeta.subtitle}
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSearchInitialCategory('all');
                    setSearchOpen(true);
                  }}
                  title="Search chamber workspace (Ctrl+K)"
                  className={`h-10 flex items-center justify-between gap-3 px-3.5 text-xs rounded-xl border transition-all text-left min-w-0 ${
                    activeSection === 'dashboard'
                      ? 'w-full max-w-xl'
                      : 'w-full max-w-sm lg:ml-auto'
                  } bg-slate-50 dark:bg-[#0B0B0B] hover:bg-slate-100 dark:hover:bg-[#101010] text-slate-500 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] focus-visible:border-[#C59B43] dark:focus-visible:border-[#1677FF]`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Search className="w-4 h-4 text-slate-400 dark:text-[#71717A] shrink-0" />
                    <span className="truncate">Search drafts, templates, or cases...</span>
                  </span>
                  <kbd className="hidden sm:inline-block text-[10px] font-mono-tabular text-slate-400 dark:text-[#71717A] px-1.5 py-0.5 rounded bg-white dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] shrink-0">
                    Ctrl K
                  </kbd>
                </button>
              </div>

              <div ref={headerMenusRef} className="shrink-0 flex items-center gap-2">
                {activeSection !== 'calendar' && (
                  <button
                    type="button"
                    onClick={() => setActiveSection('calendar')}
                    title="Open Case Management Calendar"
                    className="hidden xl:inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium bg-slate-50 dark:bg-[#0B0B0B] hover:bg-slate-100 dark:hover:bg-[#101010] text-slate-700 dark:text-[#A1A1AA] dark:hover:text-white border border-slate-200 dark:border-[#20232B] rounded-xl transition-all whitespace-nowrap"
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-[#1677FF] dark:text-[#60A5FA]" />
                    <span>Calendar</span>
                  </button>
                )}

                {/* Theme Quick Toggle */}
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  title={isAmoled ? 'Switch to Parchment Light' : 'Switch to AMOLED Black'}
                  aria-label="Toggle Light or AMOLED Dark mode"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-xl bg-slate-50 dark:bg-[#0B0B0B] hover:bg-slate-100 dark:hover:bg-[#101010] border border-slate-200 dark:border-[#20232B] text-slate-600 dark:text-[#A1A1AA] dark:hover:text-white transition-colors"
                >
                  {isAmoled ? (
                    <Sun className="w-4 h-4 text-[#60A5FA]" />
                  ) : (
                    <Moon className="w-4 h-4 text-[#0A1628]" />
                  )}
                </button>

                {/* Functional Chamber Notifications Popover */}
                <button
                  ref={notifTriggerRef}
                  type="button"
                  onClick={() => {
                    const rect = notifTriggerRef.current?.getBoundingClientRect();
                    if (rect) {
                      setPopoverCoords({
                        top: Math.round(rect.bottom + 8),
                        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
                      });
                    }
                    setNotificationsOpen((v) => !v);
                    setProfileMenuOpen(false);
                  }}
                  title="Chamber Alerts & Upcoming Hearings"
                  aria-label="Chamber notifications"
                  aria-expanded={notificationsOpen}
                  className="relative w-10 h-10 inline-flex items-center justify-center rounded-xl bg-slate-50 dark:bg-[#0B0B0B] hover:bg-slate-100 dark:hover:bg-[#101010] border border-slate-200 dark:border-[#20232B] text-slate-600 dark:text-[#A1A1AA] dark:hover:text-white transition-colors"
                >
                  <Bell className="w-4 h-4" />
                  {notificationItems.length > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-sans tabular-nums font-semibold flex items-center justify-center">
                      {notificationItems.length}
                    </span>
                  )}
                </button>

                {typeof document !== 'undefined' &&
                  createPortal(
                    <AnimatePresence>
                      {notificationsOpen && (
                        <motion.div
                          key="header-notif-popover"
                          ref={notifPanelRef}
                          initial={{ opacity: 0, scale: 0.96, y: -4 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.96, y: -4 }}
                          transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
                          style={{ top: popoverCoords.top, right: popoverCoords.right, transformOrigin: 'top right' }}
                          className="fixed w-80 max-w-[90vw] bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] dark:shadow-[0_20px_50px_-14px_rgba(125,211,252,0.18)] rounded-2xl shadow-2xl overflow-hidden z-40"
                        >
                          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
                            <span className="text-xs font-semibold text-[#0A1628] dark:text-white">
                              Chamber Alerts
                            </span>
                            <span className="text-[11px] font-sans tabular-nums text-slate-500 dark:text-[#71717A]">
                              {notificationItems.length} items
                            </span>
                          </div>
                          {notificationItems.length === 0 ? (
                            <div className="p-5 text-center text-xs text-slate-500 dark:text-[#A1A1AA]">
                              No pending draft reviews or upcoming hearings right now.
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70 max-h-72 overflow-y-auto">
                              {notificationItems.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={item.onClick}
                                  className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#101010] transition-colors flex items-start gap-2.5"
                                >
                                  <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-[#1677FF]/15 text-[#0A1628] dark:text-[#60A5FA] flex items-center justify-center shrink-0 mt-0.5">
                                    {item.kind === 'Hearing' ? (
                                      <CalendarDays className="w-3.5 h-3.5" />
                                    ) : (
                                      <FileText className="w-3.5 h-3.5" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                                      {item.title}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5">
                                      {item.kind} · {item.meta}
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>,
                    document.body
                  )}

                {/* Advocate Initials Account Menu */}
                <button
                  ref={profileTriggerRef}
                  type="button"
                  onClick={() => {
                    const rect = profileTriggerRef.current?.getBoundingClientRect();
                    if (rect) {
                      setPopoverCoords({
                        top: Math.round(rect.bottom + 8),
                        right: Math.max(12, Math.round(window.innerWidth - rect.right)),
                      });
                    }
                    setProfileMenuOpen((v) => !v);
                    setNotificationsOpen(false);
                  }}
                  title={displayAdvocateName}
                  aria-label="Chamber Profile Menu"
                  aria-expanded={profileMenuOpen}
                  className="h-10 flex items-center gap-1.5 px-2 rounded-xl bg-slate-50 dark:bg-[#0B0B0B] hover:bg-slate-100 dark:hover:bg-[#101010] border border-slate-200 dark:border-[#20232B] hover:border-[#7DD3FC]/60 transition-all active:scale-[0.97]"
                >
                  <span className="w-7 h-7 rounded-lg bg-[#0A1628] dark:bg-[#1677FF] text-white text-[11px] font-semibold flex items-center justify-center shrink-0">
                    {avatarInitials}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-500 dark:text-[#A1A1AA] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      profileMenuOpen ? 'rotate-180' : 'rotate-0'
                    }`}
                  />
                </button>

                {typeof document !== 'undefined' &&
                  createPortal(
                    <AnimatePresence>
                      {profileMenuOpen && (
                        <motion.div
                          key="header-profile-popover"
                          ref={profilePanelRef}
                          initial={{ opacity: 0, scale: 0.96, y: -4 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.96, y: -4 }}
                          transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
                          style={{ top: popoverCoords.top, right: popoverCoords.right, transformOrigin: 'top right' }}
                          className="fixed w-60 bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] dark:shadow-[0_20px_50px_-14px_rgba(125,211,252,0.18)] rounded-2xl shadow-2xl overflow-hidden z-40"
                        >
                          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B]">
                            <div className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                              {displayAdvocateName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#71717A] truncate mt-0.5">
                              {vault.settings.chamberLocation}
                            </div>
                          </div>
                          <div className="p-1.5 space-y-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setCustomizeTab('theme');
                                setProfileMenuOpen(false);
                              }}
                              className="w-full px-3 py-2 rounded-xl text-left text-xs text-slate-700 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#101010] flex items-center gap-2 transition-colors"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5 text-[#1677FF]" />
                              <span>Appearance &amp; Display</span>
                            </button>
                            {!isReadOnlyRemote && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCustomizeTab('ai');
                                  setProfileMenuOpen(false);
                                }}
                                className="w-full px-3 py-2 rounded-xl text-left text-xs text-slate-700 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#101010] flex items-center gap-2 transition-colors"
                              >
                                <Cpu className="w-3.5 h-3.5 text-[#9333EA]" />
                                <span>AI Engine &amp; API Setup</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSection('vault');
                                setProfileMenuOpen(false);
                              }}
                              className="w-full px-3 py-2 rounded-xl text-left text-xs text-slate-700 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#101010] flex items-center gap-2 transition-colors"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                              <span>Vault &amp; Security</span>
                            </button>
                            {(sessionState && !sessionState.standaloneLocalMode) || vault.settings.lockEnabled ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setProfileMenuOpen(false);
                                  if (sessionState && !sessionState.standaloneLocalMode) {
                                    void handleLogout();
                                  } else {
                                    setIsLocked(true);
                                  }
                                }}
                                className="w-full px-3 py-2 rounded-xl text-left text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center gap-2 transition-colors"
                              >
                                {sessionState && !sessionState.standaloneLocalMode ? (
                                  <>
                                    <LogOut className="w-3.5 h-3.5" />
                                    <span>Sign Out</span>
                                  </>
                                ) : (
                                  <>
                                    <Lock className="w-3.5 h-3.5" />
                                    <span>Lock Chamber Vault</span>
                                  </>
                                )}
                              </button>
                            ) : null}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>,
                    document.body
                  )}

                {/* Primary Create Draft Action */}
                <ChamberButton
                  variant="primary"
                  size="md"
                  onClick={() => handleStartProceedingDraft('proc-regular-bail')}
                  className="hidden sm:inline-flex h-10 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Draft</span>
                </ChamberButton>
              </div>
            </header>

            {/* Main Content Viewport */}
            <main
              className={`flex-1 max-w-[1440px] w-full mx-auto ${
                isCompact ? 'px-4 sm:px-5 lg:px-6 py-4' : 'px-4 sm:px-6 lg:px-8 py-6'
              }`}
            >
              <AnimatePresence>
                {actionError && (
                  <StatusNotice
                    tone="error"
                    message={actionError}
                    onDismiss={() => setActionError(null)}
                    className="mb-4"
                  />
                )}
              </AnimatePresence>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeSection}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
                >
              {activeSection === 'dashboard' && (
                <DashboardView
                  cases={vault.cases}
                  drafts={vault.drafts}
                  templates={vault.templates}
                  documents={vault.documents}
                  proceedings={vault.proceedings}
                  onStartProceedingDraft={handleStartProceedingDraft}
                  onOpenCaseInStudio={handleOpenCaseInStudio}
                  onNavigate={setActiveSection}
                  onPreviewDocument={(doc) => {
                    setPreviewDoc(doc);
                    setActiveSection('documents');
                    void handleRecordDocumentAccess(doc.id, 'view');
                  }}
                />
              )}

              {activeSection === 'workplan' && (
                <WorkplanView
                  items={workplanItems}
                  loading={workplanLoading}
                  defaultOwner={displayAdvocateName}
                  onSaveItem={handleSaveWorkplanItem}
                  onReplaceAllItems={handleReplaceAllWorkplanItems}
                  onDeleteItem={handleDeleteWorkplanItem}
                  onOpenQuickCapture={() => setQuickCaptureOpen(true)}
                  onOpenDraftingChamber={handleOpenDraftingFromWorkplan}
                />
              )}

              {activeSection === 'calendar' && (
                <CaseCalendarView
                  cases={vault.cases}
                  mentionMemos={vault.mentionMemos || []}
                  currentUser={currentUser}
                  onSaveCase={handleSaveCase}
                  onOpenCaseInStudio={(matterId) => handleOpenCaseInStudio(matterId)}
                  onNavigate={setActiveSection}
                  onLogAudit={handleLogAudit}
                />
              )}

              {activeSection === 'studio' && (
                <DraftingStudio
                  cases={vault.cases}
                  drafts={vault.drafts}
                  templates={vault.templates}
                  proceedings={vault.proceedings}
                  knowledge={vault.knowledge}
                  settings={vault.settings}
                  isOnline={isOnline}
                  currentUser={currentUser}
                  initialMatterId={studioMatterId}
                  initialDraftId={studioDraftId}
                  initialProceedingId={studioProceedingId}
                  initialQuickOptions={studioQuickOpts}
                  onSaveCase={handleSaveCase}
                  onSaveDraft={handleSaveDraft}
                  onCopyDraft={handleCopyDraftFromExisting}
                  onSaveDocument={handleSaveDocument}
                  onLogAudit={handleLogAudit}
                />
              )}

              {activeSection === 'district_courts' && (
                <DistrictDraftingView
                  settings={vault.settings}
                  currentUser={currentUser}
                />
              )}

              {activeSection === 'petty' && (
                <PettyDraftingView
                  settings={vault.settings}
                  currentUser={currentUser}
                  onOpenMasterTemplates={() => {
                    setTemplatesDomain('petty');
                    setActiveSection('templates');
                  }}
                />
              )}

              {activeSection === 'mention_memo' && (
                <MentionMemoView
                  cases={vault.cases}
                  proceedings={vault.proceedings}
                  settings={vault.settings}
                  mentionMemoFormat={vault.mentionMemoFormat || null}
                  mentionMemos={vault.mentionMemos || []}
                  isOnline={isOnline}
                  aiConfigured={aiServerStatus.aiConfigured}
                  currentUser={currentUser}
                  onSaveMentionMemoFormat={handleSaveMentionMemoFormat}
                  onSaveMentionMemoRecord={handleSaveMentionMemoRecord}
                  onDeleteMentionMemoRecord={handleDeleteMentionMemoRecord}
                  onSaveDocument={handleSaveDocument}
                  onLogAudit={handleLogAudit}
                />
              )}

              {activeSection === 'proceedings' && (
                <ProceedingLibraryView
                  proceedings={vault.proceedings}
                  readOnly={isReadOnlyRemote}
                  onSaveProceedings={handleSaveProceedings}
                  onStartProceedingDraft={(id) => handleStartProceedingDraft(id)}
                  onLogAudit={handleLogAudit}
                />
              )}

              {activeSection === 'templates' && (
                <TemplateLibraryView
                  templates={vault.templates}
                  proceedings={vault.proceedings}
                  readOnly={isReadOnlyRemote}
                  initialDomain={templatesDomain}
                  onSaveTemplate={handleSaveTemplate}
                  onDeleteTemplate={handleDeleteTemplate}
                  onLogAudit={handleLogAudit}
                />
              )}

              {activeSection === 'documents' && (
                <DocumentCentreView
                  cases={vault.cases}
                  drafts={vault.drafts}
                  templates={vault.templates}
                  documents={vault.documents}
                  previewDoc={previewDoc}
                  currentUser={currentUser}
                  onSetPreviewDoc={setPreviewDoc}
                  onOpenCaseInStudio={handleOpenCaseInStudio}
                  onCopyDraft={handleCopyDraftFromExisting}
                  onCopyDocumentAsDraft={handleCopyDocumentAsNewDraft}
                  onRecordDocumentAccess={handleRecordDocumentAccess}
                  onSaveDocument={handleSaveDocument}
                  onSaveDraft={handleSaveDraft}
                  onLogAudit={handleLogAudit}
                  advocateName={vault.settings.advocateName}
                />
              )}

              {activeSection === 'knowledge' && (
                <KnowledgeBaseView
                  knowledge={vault.knowledge}
                  proceedings={vault.proceedings}
                  onSaveKnowledge={handleSaveKnowledge}
                  onLogAudit={handleLogAudit}
                />
              )}

              {activeSection === 'billing' && (
                <BillingView
                  cases={vault.cases}
                  settings={vault.settings}
                  currentUser={currentUser}
                />
              )}

              {activeSection === 'vault' && (
                <VaultSecurityView
                  vaultState={vault}
                  settings={vault.settings}
                  auditLog={vault.auditLog}
                  aiServerStatus={aiServerStatus}
                  sessionState={sessionState}
                  onSessionRefresh={refreshSessionAndVault}
                  onVaultRefresh={async () => {
                    await refreshCentralVault();
                  }}
                  onLogout={handleLogout}
                  onRefreshAiStatus={refreshAiHealth}
                  onOpenCustomize={(tab) => {
                    if (tab === 'ai' && isReadOnlyRemote) return;
                    setCustomizeTab(tab);
                  }}
                  onUpdateSettings={handleUpdateSettings}
                  onRestoreVault={handleRestoreVault}
                  onLockNow={() => {
                    if (sessionState && !sessionState.standaloneLocalMode) {
                      void handleLogout();
                    } else {
                      setIsLocked(true);
                    }
                  }}
                  onLogAudit={handleLogAudit}
                />
              )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>

          <CustomizeChamberModal
            open={Boolean(customizeTab)}
            initialTab={customizeTab || 'theme'}
            settings={vault.settings}
            aiServerStatus={aiServerStatus}
            onRefreshAiStatus={refreshAiHealth}
            onUpdateSettings={handleUpdateSettings}
            onLogAudit={handleLogAudit}
            onClose={() => setCustomizeTab(null)}
          />

          <UniversalSearchModal
            open={searchOpen}
            initialCategory={searchInitialCategory}
            cases={vault.cases}
            drafts={vault.drafts}
            documents={vault.documents}
            templates={vault.templates}
            knowledge={vault.knowledge}
            proceedings={vault.proceedings}
            mentionMemos={vault.mentionMemos || []}
            onClose={() => setSearchOpen(false)}
            onOpenCaseInStudio={handleOpenCaseInStudio}
            onStartProceedingDraft={handleStartProceedingDraft}
            onPreviewDocument={(doc) => {
              setPreviewDoc(doc);
              setActiveSection('documents');
              void handleRecordDocumentAccess(doc.id, 'view');
            }}
            onNavigate={setActiveSection}
          />

          <ChamberScrollTopButton />
          <QuickCaptureFab onClick={() => setQuickCaptureOpen(true)} />
          <QuickCaptureModal
            open={quickCaptureOpen}
            defaultOwner={displayAdvocateName}
            onClose={() => setQuickCaptureOpen(false)}
            onSaveItem={(item) => {
              void handleSaveWorkplanItem(item);
              pushToast({ tone: 'success', title: 'Workplan Item Saved', description: item.title });
              setActiveSection('workplan');
            }}
          />
        </motion.div>
      )}
      </AnimatePresence>
    </MotionConfig>
  );
}
