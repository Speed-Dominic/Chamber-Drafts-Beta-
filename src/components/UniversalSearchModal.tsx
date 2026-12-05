import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  ClipboardList,
  FileCode2,
  FileText,
  FolderOpen,
  IndianRupee,
  Scale,
  Search,
  X,
} from 'lucide-react';
import {
  CaseMatter,
  GeneratedDocument,
  KnowledgeNote,
  LegalDraft,
  MasterTemplate,
  MentionMemoRecord,
  NavSection,
  ProceedingCategory,
} from '../types/legal';
import { fetchBillingBootstrap } from '../billing/billingApiClient';
import type { BillingBill, BillingClient } from '../billing/types';
import { CHAMBER_DURATION, CHAMBER_EASE, ChamberBadge, EmptyState } from './ui/ChamberPrimitives';

export type SearchFilterCategory =
  | 'all'
  | 'matters'
  | 'drafts'
  | 'documents'
  | 'templates'
  | 'knowledge'
  | 'proceedings'
  | 'billing';

interface SearchResultItem {
  id: string;
  category: Exclude<SearchFilterCategory, 'all'>;
  title: string;
  meta: string;
  badgeText: string;
  onSelect: () => void;
}

interface UniversalSearchModalProps {
  open: boolean;
  initialCategory?: SearchFilterCategory;
  cases: CaseMatter[];
  drafts: LegalDraft[];
  documents: GeneratedDocument[];
  templates: MasterTemplate[];
  knowledge: KnowledgeNote[];
  proceedings: ProceedingCategory[];
  mentionMemos: MentionMemoRecord[];
  onClose: () => void;
  onOpenCaseInStudio: (matterId: string, draftId?: string) => void;
  onStartProceedingDraft: (proceedingTypeId: string) => void;
  onPreviewDocument: (doc: GeneratedDocument) => void;
  onNavigate: (section: NavSection) => void;
}

const FILTER_TABS: Array<{ id: SearchFilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'matters', label: 'Matters' },
  { id: 'drafts', label: 'Drafts' },
  { id: 'documents', label: 'Documents' },
  { id: 'templates', label: 'Templates' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'proceedings', label: 'Proceedings' },
  { id: 'billing', label: 'Billing' },
];

export const UniversalSearchModal: React.FC<UniversalSearchModalProps> = ({
  open,
  initialCategory = 'all',
  cases,
  drafts,
  documents,
  templates,
  knowledge,
  proceedings,
  mentionMemos,
  onClose,
  onOpenCaseInStudio,
  onStartProceedingDraft,
  onPreviewDocument,
  onNavigate,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const filterPillId = useId();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchFilterCategory>(initialCategory);
  const [billingClients, setBillingClients] = useState<BillingClient[]>([]);
  const [billingBills, setBillingBills] = useState<BillingBill[]>([]);
  const [billingLoaded, setBillingLoaded] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCategory(initialCategory);
    setTimeout(() => inputRef.current?.focus(), 20);

    if (!billingLoaded) {
      fetchBillingBootstrap()
        .then((res) => {
          setBillingClients(res.clients || []);
          setBillingBills(res.bills || []);
          setBillingLoaded(true);
        })
        .catch(() => {
          setBillingLoaded(true);
        });
    }
  }, [open, initialCategory, billingLoaded]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const allItems = useMemo<SearchResultItem[]>(() => {
    const items: SearchResultItem[] = [];

    for (const c of cases) {
      const hearingSuffix = c.nextHearingDate ? ` · Hearing: ${c.nextHearingDate}` : '';
      items.push({
        id: `case-${c.id}`,
        category: 'matters',
        title: c.title,
        meta: `${c.caseNumber || 'No Case No.'} · ${c.proceedingName} · ${c.court}${hearingSuffix}`,
        badgeText: c.status,
        onSelect: () => {
          onOpenCaseInStudio(c.id);
          onClose();
        },
      });
    }

    for (const d of drafts) {
      items.push({
        id: `draft-${d.id}`,
        category: 'drafts',
        title: `${d.matterTitle} — ${d.proceedingName}`,
        meta: `v${d.version} · ${d.language} · ${d.approvalStatus}`,
        badgeText: 'Draft',
        onSelect: () => {
          onOpenCaseInStudio(d.matterId, d.id);
          onClose();
        },
      });
    }

    for (const doc of documents) {
      items.push({
        id: `doc-${doc.id}`,
        category: 'documents',
        title: doc.fileName,
        meta: `${doc.matterTitle} · ${doc.format} · ${doc.approvalStatus}`,
        badgeText: doc.format,
        onSelect: () => {
          onPreviewDocument(doc);
          onClose();
        },
      });
    }

    for (const memo of mentionMemos) {
      items.push({
        id: `memo-${memo.id}`,
        category: 'drafts',
        title: `Mention Memo · ${memo.petitionerName} vs ${memo.respondentName}`,
        meta: `${memo.caseNumber || memo.institutionNo || 'Mention'} · ${memo.court}`,
        badgeText: 'Memo',
        onSelect: () => {
          onNavigate('mention_memo');
          onClose();
        },
      });
    }

    for (const tpl of templates) {
      items.push({
        id: `tpl-${tpl.id}`,
        category: 'templates',
        title: tpl.name,
        meta: `${tpl.proceedingName} · ${tpl.court} · ${tpl.language}`,
        badgeText: tpl.isApprovedMaster ? 'Approved' : 'Template',
        onSelect: () => {
          onNavigate('templates');
          onClose();
        },
      });
    }

    for (const note of knowledge) {
      items.push({
        id: `kb-${note.id}`,
        category: 'knowledge',
        title: note.title,
        meta: `${note.type} · ${note.subject} · ${note.sourceReference}`,
        badgeText: note.verificationStatus === 'Advocate Verified' ? 'Verified' : 'Note',
        onSelect: () => {
          onNavigate('knowledge');
          onClose();
        },
      });
    }

    for (const cat of proceedings) {
      for (const proc of cat.items) {
        items.push({
          id: `proc-${proc.id}`,
          category: 'proceedings',
          title: proc.name,
          meta: `${cat.name} · ${proc.code} · ${proc.defaultCourt}`,
          badgeText: proc.code,
          onSelect: () => {
            onStartProceedingDraft(proc.id);
            onClose();
          },
        });
      }
    }

    for (const client of billingClients) {
      items.push({
        id: `bill-client-${client.id}`,
        category: 'billing',
        title: client.name,
        meta: `Client Account · ${client.phone}${client.email ? ` · ${client.email}` : ''}`,
        badgeText: 'Client',
        onSelect: () => {
          onNavigate('billing');
          onClose();
        },
      });
    }

    const clientMap = new Map(billingClients.map((c) => [c.id, c.name]));
    for (const bill of billingBills) {
      const clientName = clientMap.get(bill.clientId) || 'Client';
      items.push({
        id: `bill-${bill.id}`,
        category: 'billing',
        title: `${bill.documentNumber} · ${clientName}`,
        meta: `Bill Date ${bill.billDate} · Total ₹${bill.totalDueThisBill.toLocaleString('en-IN')} · ${bill.status}`,
        badgeText: bill.status,
        onSelect: () => {
          onNavigate('billing');
          onClose();
        },
      });
    }

    return items;
  }, [
    cases,
    drafts,
    documents,
    mentionMemos,
    templates,
    knowledge,
    proceedings,
    billingClients,
    billingBills,
    onOpenCaseInStudio,
    onStartProceedingDraft,
    onPreviewDocument,
    onNavigate,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems
      .filter((item) => (category === 'all' ? true : item.category === category))
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.meta.toLowerCase().includes(q) ||
          item.badgeText.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [allItems, category, query]);

  const getCategoryIcon = (cat: Exclude<SearchFilterCategory, 'all'>) => {
    switch (cat) {
      case 'matters':
        return Briefcase;
      case 'drafts':
        return FileText;
      case 'documents':
        return FolderOpen;
      case 'templates':
        return FileCode2;
      case 'knowledge':
        return BookOpen;
      case 'proceedings':
        return Scale;
      case 'billing':
        return IndianRupee;
      default:
        return ClipboardList;
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
          className="fixed inset-0 z-50 bg-slate-950/65 dark:bg-black/80 backdrop-blur-sm flex items-start justify-center pt-[8vh] px-4 pb-6"
          role="dialog"
          aria-modal="true"
          aria-label="Search Chamber Workspace"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
            className="w-full max-w-2xl bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#7DD3FC]/25 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
          >
            {/* Search Input Header */}
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-[#20232B] flex items-center gap-3">
              <Search className="w-4 h-4 text-[#B4882E] dark:text-[#7DD3FC] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search matters, case numbers, drafts, documents, templates, or clients..."
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-xs text-slate-400 dark:text-[#71717A] hover:text-slate-700 dark:hover:text-white px-1.5 transition-colors"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close search"
                className="p-1.5 rounded-xl text-slate-500 dark:text-[#A1A1AA] hover:bg-slate-100 dark:hover:bg-[#101010] active:scale-95 transition-all"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Category Filter Strip */}
            <div className="px-4 py-2 bg-slate-50 dark:bg-[#0B0B0B] border-b border-slate-200 dark:border-[#20232B] flex items-center gap-1.5 overflow-x-auto">
              {FILTER_TABS.map((tab) => {
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategory(tab.id)}
                    className={`relative px-3 py-1 rounded-xl text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                      active
                        ? 'text-white'
                        : 'text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId={`search-filter-pill-${filterPillId}`}
                        transition={{ duration: 0.22, ease: CHAMBER_EASE }}
                        className="absolute inset-0 rounded-xl bg-[#0A1628] dark:bg-[#1677FF] shadow-[0_0_0_1px_rgba(125,211,252,0.28)]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Results */}
            <div className="overflow-y-auto flex-1 divide-y divide-slate-100 dark:divide-[#20232B]/70">
              {filtered.length === 0 ? (
                <EmptyState
                  compact
                  icon={Search}
                  title="No matching records found"
                  description="Try another case number, party name, proceeding code, or switch filter tabs."
                />
              ) : (
                filtered.map((item) => {
                  const Icon = getCategoryIcon(item.category);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onSelect}
                      className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-[#10131C] transition-colors group"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-[#1677FF]/15 border border-slate-200 dark:border-[#7DD3FC]/30 flex items-center justify-center text-slate-600 dark:text-[#7DD3FC] shrink-0 mt-0.5">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5">
                            {item.meta}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <ChamberBadge tone="neutral" size="sm">
                          {item.badgeText}
                        </ChamberBadge>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-[#71717A] group-hover:text-[#0A1628] dark:group-hover:text-[#7DD3FC] group-hover:translate-x-0.5 transition-all" />
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Keyboard Hint Footer */}
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0B0B0B] border-t border-slate-200 dark:border-[#20232B] flex items-center justify-between text-[11px] text-slate-500 dark:text-[#71717A]">
              <span className="font-sans tabular-nums">Showing {filtered.length} matching item(s)</span>
              <span>Press Esc to close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
