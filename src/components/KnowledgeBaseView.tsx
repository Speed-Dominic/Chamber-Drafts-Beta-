import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Maximize2,
  Plus,
  Scale,
  Search,
  Upload,
} from 'lucide-react';
import { KnowledgeItemType, KnowledgeNote, ProceedingCategory } from '../types/legal';
import {
  AccentStatCard,
  ChamberButton,
  ChamberHeroBanner,
  EmptyState,
  ModalShell,
  SurfaceCard,
} from './ui/ChamberPrimitives';

interface KnowledgeBaseViewProps {
  knowledge: KnowledgeNote[];
  proceedings: ProceedingCategory[];
  onSaveKnowledge: (note: KnowledgeNote) => Promise<void>;
  onLogAudit: (
    action: string,
    category: 'Case' | 'Draft' | 'Document' | 'Template' | 'Cloud AI' | 'Security',
    details: string
  ) => Promise<void>;
}

const NOTE_TYPES: KnowledgeItemType[] = [
  'Judgment',
  'Legal Proposition',
  'Statutory Provision',
  'Drafting Clause',
  'Frequently Used Ground',
  'Research Note',
  'Court Drafting Rule',
];

export const KnowledgeBaseView: React.FC<KnowledgeBaseViewProps> = ({
  knowledge,
  proceedings,
  onSaveKnowledge,
  onLogAudit,
}) => {
  const allProcNames = proceedings.flatMap((c) => c.items.map((i) => i.name));
  const mdInputRef = useRef<HTMLInputElement | null>(null);

  const [typeFilter, setTypeFilter] = useState<'ALL' | KnowledgeItemType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [readingNote, setReadingNote] = useState<KnowledgeNote | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyContent = async (note: KnowledgeNote) => {
    try {
      await navigator.clipboard.writeText(`${note.title}\nSource: ${note.sourceReference}\n\n${note.content}`);
      setCopiedId(note.id);
      setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS contexts; ignore silently
    }
  };

  // Add note state — defaults to 'Unverified Source' per policy!
  const [title, setTitle] = useState('');
  const [type, setType] = useState<KnowledgeItemType>('Judgment');
  const [subject, setSubject] = useState('Criminal Law & Bail');
  const [proceedingTypeName, setProceedingTypeName] = useState(
    allProcNames[0] || 'Regular Bail Application'
  );
  const [sourceReference, setSourceReference] = useState('');
  const [content, setContent] = useState('');
  const [tagsInput, setTagsInput] = useState('#MPLaw, #Research');

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return knowledge.filter((n) => {
      if (typeFilter !== 'ALL' && n.type !== typeFilter) return false;
      if (
        q &&
        !n.title.toLowerCase().includes(q) &&
        !n.content.toLowerCase().includes(q) &&
        !n.subject.toLowerCase().includes(q) &&
        !n.sourceReference.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [knowledge, typeFilter, searchQuery]);

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const newNote: KnowledgeNote = {
      id: `kb-${Date.now()}`,
      title: title.trim(),
      type,
      subject: subject.trim() || 'General Law',
      proceedingTypeName,
      sourceReference: sourceReference.trim() || 'Manual Entry — Verify Official Citation',
      // Never treat newly uploaded/added note as verified law automatically
      verificationStatus: 'Unverified Source',
      content: content.trim(),
      obsidianTags: tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`)),
      updatedAt: new Date().toISOString(),
    };
    await onSaveKnowledge(newNote);
    await onLogAudit(
      'Added Knowledge Note (Unverified Source)',
      'Case',
      `${newNote.type}: ${newNote.title}`
    );
    setTitle('');
    setSourceReference('');
    setContent('');
    setShowAddForm(false);
  };

  const handleToggleVerification = async (note: KnowledgeNote) => {
    const nextStatus =
      note.verificationStatus === 'Advocate Verified'
        ? 'Unverified Source'
        : 'Advocate Verified';
    const updated: KnowledgeNote = {
      ...note,
      verificationStatus: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    await onSaveKnowledge(updated);
    await onLogAudit(
      `Marked Knowledge Note as ${nextStatus}`,
      'Case',
      note.title
    );
  };

  const handleExportObsidianMarkdown = (note: KnowledgeNote) => {
    const frontmatter = [
      '---',
      `title: "${note.title.replace(/"/g, '\\"')}"`,
      `type: "${note.type}"`,
      `subject: "${note.subject}"`,
      `proceeding: "${note.proceedingTypeName}"`,
      `source: "${note.sourceReference.replace(/"/g, '\\"')}"`,
      `verification: "${note.verificationStatus}"`,
      `tags: [${note.obsidianTags.map((t) => `"${t.replace('#', '')}"`).join(', ')}]`,
      `updated: "${note.updatedAt}"`,
      '---',
      '',
      `# ${note.title}`,
      '',
      `> **Source:** ${note.sourceReference} (${note.verificationStatus})`,
      '',
      note.content,
      '',
      note.obsidianTags.join(' '),
    ].join('\n');

    const blob = new Blob([frontmatter], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${note.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportObsidianMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const raw = await file.text();
    const cleanedTitle = file.name.replace(/\.md$/i, '').replace(/[_-]+/g, ' ');
    const newNote: KnowledgeNote = {
      id: `kb-md-${Date.now()}`,
      title: cleanedTitle,
      type: 'Research Note',
      subject: 'Obsidian Vault Import',
      proceedingTypeName: allProcNames[0] || 'Regular Bail Application',
      sourceReference: `Imported Markdown (${file.name}) — Manual Verification Required`,
      verificationStatus: 'Unverified Source',
      content: raw.trim(),
      obsidianTags: ['#ObsidianImport', '#NeedsVerification'],
      updatedAt: new Date().toISOString(),
    };
    await onSaveKnowledge(newNote);
    await onLogAudit('Imported Obsidian Markdown Note', 'Case', file.name);
    if (mdInputRef.current) mdInputRef.current.value = '';
  };

  const verifiedCount = useMemo(
    () => knowledge.filter((n) => n.verificationStatus === 'Advocate Verified').length,
    [knowledge]
  );
  const unverifiedCount = knowledge.length - verifiedCount;
  const judgmentAndStatuteCount = useMemo(
    () => knowledge.filter((n) => n.type === 'Judgment' || n.type === 'Statutory Provision').length,
    [knowledge]
  );

  return (
    <div className="space-y-5">
      {/* Home-Style Hero Banner */}
      <ChamberHeroBanner
        compact
        icon={BookOpen}
        title="Legal Knowledge Base (Obsidian-Compatible)"
        subtitle="Store judgments, statutory propositions, reusable grounds, and court rules. Newly added or imported items stay marked Unverified Source until Advocate review."
        actions={
          <>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#101010] border border-white/25 dark:border-[#20232B] text-white text-xs font-medium cursor-pointer whitespace-nowrap transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>Import Obsidian .md</span>
              <input
                ref={mdInputRef}
                type="file"
                accept=".md,text/markdown"
                onChange={handleImportObsidianMd}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0A1628] hover:bg-blue-50 dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white text-xs font-semibold whitespace-nowrap transition-all shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Legal Note</span>
            </button>
          </>
        }
      />

      {/* 4 Colourful Wave-Accented Knowledge KPIs */}
      <section aria-label="Knowledge Base Summary" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AccentStatCard
          tone="blue"
          icon={BookOpen}
          label="Total Knowledge Notes"
          value={knowledge.length}
          delta={`${filteredNotes.length} shown`}
          active={typeFilter === 'ALL'}
          onClick={() => setTypeFilter('ALL')}
        />
        <AccentStatCard
          tone="green"
          icon={CheckCircle2}
          label="Advocate Verified"
          value={verifiedCount}
          delta="Court-ready"
        />
        <AccentStatCard
          tone="amber"
          icon={AlertTriangle}
          label="Unverified Source"
          value={unverifiedCount}
          delta="Review needed"
        />
        <AccentStatCard
          tone="purple"
          icon={Scale}
          label="Judgments & Statutes"
          value={judgmentAndStatuteCount}
          delta="Citations"
          active={typeFilter === 'Judgment'}
          onClick={() => setTypeFilter((prev) => (prev === 'Judgment' ? 'ALL' : 'Judgment'))}
        />
      </section>

      {/* Filter & Rounded Search Bar */}
      <SurfaceCard padding="sm" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTypeFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
              typeFilter === 'ALL'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-[#0A1628] dark:border-[#1677FF]'
                : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:bg-slate-100 dark:hover:bg-[#101010]'
            }`}
          >
            All ({knowledge.length})
          </button>
          {NOTE_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                typeFilter === t
                  ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-[#0A1628] dark:border-[#1677FF]'
                  : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:bg-slate-100 dark:hover:bg-[#101010]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search judgments, sections, clauses..."
            className="w-full pl-9 pr-3.5 py-2 text-xs border border-slate-200 dark:border-[#20232B] rounded-full bg-slate-50 dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1677FF]"
          />
        </div>
      </SurfaceCard>

      {/* Add Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddNote}
          className="bg-white dark:bg-[#080808] border border-[#B4882E] dark:border-[#1677FF]/60 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
              Add Entry to Legal Knowledge Base
            </h3>
            <span className="text-xs text-amber-700 dark:text-amber-400 font-medium">
              Saved initially as Unverified Source
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Title / Legal Proposition Heading
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Parity in Bail Grants (MP High Court Note)"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Entry Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as KnowledgeItemType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white"
              >
                {NOTE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Legal Subject
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Associated Proceeding
              </label>
              <select
                value={proceedingTypeName}
                onChange={(e) => setProceedingTypeName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white"
              >
                {allProcNames.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Source / Citation Reference
              </label>
              <input
                type="text"
                required
                value={sourceReference}
                onChange={(e) => setSourceReference(e.target.value)}
                placeholder="Reporter citation, statute section, or file origin"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
              Note / Ground / Statutory Extract
            </label>
            <textarea
              rows={4}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Enter exact proposition, drafting ground, or legal research note..."
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Obsidian tags (comma separated)"
              className="px-3 py-1.5 text-xs border border-slate-300 dark:border-[#20232B] rounded-lg bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white w-64"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 dark:border-[#20232B] rounded-lg text-slate-700 dark:text-[#A1A1AA] hover:bg-slate-50 dark:hover:bg-[#101010]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-[#B4882E] dark:bg-[#1677FF] text-white dark:text-white rounded-lg hover:bg-[#9C7322] dark:hover:bg-[#2B85FF]"
              >
                Save to Knowledge Base
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Notes Grid */}
      {filteredNotes.length === 0 ? (
        <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl">
          <EmptyState
            icon={BookOpen}
            title={knowledge.length === 0 ? 'Knowledge base is empty' : 'No matching legal notes'}
            description={
              knowledge.length === 0
                ? 'Add a judgment summary, statutory proposition, or import an Obsidian .md note to build your chamber reference vault.'
                : 'No entries match your selected category or search query.'
            }
            action={
              typeFilter !== 'ALL' || searchQuery.trim() ? (
                <ChamberButton
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setTypeFilter('ALL');
                    setSearchQuery('');
                  }}
                >
                  Clear Filters
                </ChamberButton>
              ) : (
                <ChamberButton variant="primary" size="sm" onClick={() => setShowAddForm(true)}>
                  Add Legal Note
                </ChamberButton>
              )
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {filteredNotes.map((note) => {
            const isLong = note.content.length > 260 || note.content.split('\n').length > 4;
            return (
              <article
                key={note.id}
                className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl p-5 space-y-3 hover:border-blue-300/70 dark:hover:border-[#1677FF]/40 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA] shrink-0" />
                      <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                        {note.title}
                      </h3>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-[#A1A1AA]">
                      <span>{note.type}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{note.subject}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{note.proceedingTypeName}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleVerification(note)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border flex items-center gap-1.5 transition-colors ${
                        note.verificationStatus === 'Advocate Verified'
                          ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-400'
                          : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-400'
                      }`}
                    >
                      {note.verificationStatus === 'Advocate Verified' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      {note.verificationStatus}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyContent(note)}
                      title="Copy text to clipboard"
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 dark:border-[#20232B] rounded-lg text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#101010] flex items-center gap-1 transition-colors"
                    >
                      {copiedId === note.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportObsidianMarkdown(note)}
                      title="Export as Obsidian Markdown (.md)"
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 dark:border-[#20232B] rounded-lg text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#101010] flex items-center gap-1 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      .md
                    </button>
                  </div>
                </div>

                <p className="text-sm text-slate-700 dark:text-[#A1A1AA] leading-relaxed whitespace-pre-wrap line-clamp-4">
                  {note.content}
                </p>

                <div className="pt-2 border-t border-slate-100 dark:border-[#20232B] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#A1A1AA]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>Source: {note.sourceReference}</span>
                    {isLong && (
                      <button
                        type="button"
                        onClick={() => setReadingNote(note)}
                        className="font-semibold text-[#0A1628] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1"
                      >
                        <Maximize2 className="w-3 h-3" />
                        Read Full Entry
                      </button>
                    )}
                  </div>
                  <span className="font-mono-tabular">{note.obsidianTags.join(' ')}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full Entry Reader Modal */}
      <ModalShell
        open={Boolean(readingNote)}
        onClose={() => setReadingNote(null)}
        title={readingNote?.title || ''}
        subtitle={
          readingNote
            ? `${readingNote.type} · ${readingNote.subject} · ${readingNote.proceedingTypeName}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
        footer={
          readingNote && (
            <>
              <ChamberButton
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyContent(readingNote)}
              >
                {copiedId === readingNote.id ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Content
                  </>
                )}
              </ChamberButton>
              <ChamberButton
                variant="secondary"
                size="sm"
                onClick={() => handleExportObsidianMarkdown(readingNote)}
              >
                <Download className="w-3.5 h-3.5" />
                Export .md
              </ChamberButton>
              <ChamberButton
                variant="primary"
                size="sm"
                onClick={() => {
                  void handleToggleVerification(readingNote);
                  setReadingNote((prev) =>
                    prev
                      ? {
                          ...prev,
                          verificationStatus:
                            prev.verificationStatus === 'Advocate Verified'
                              ? 'Unverified Source'
                              : 'Advocate Verified',
                        }
                      : null
                  );
                }}
              >
                {readingNote.verificationStatus === 'Advocate Verified'
                  ? 'Mark Unverified'
                  : 'Mark Advocate Verified'}
              </ChamberButton>
            </>
          )
        }
      >
        {readingNote && (
          <div className="space-y-4">
            <div className="text-xs text-slate-600 dark:text-[#A1A1AA] flex flex-wrap items-center gap-x-2 gap-y-1 pb-3 border-b border-slate-100 dark:border-[#20232B]">
              <span
                className={
                  readingNote.verificationStatus === 'Advocate Verified'
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'font-semibold text-amber-700 dark:text-amber-400'
                }
              >
                {readingNote.verificationStatus}
              </span>
              <span aria-hidden="true">·</span>
              <span>Source: {readingNote.sourceReference}</span>
            </div>
            <div className="text-sm text-slate-800 dark:text-white leading-relaxed whitespace-pre-wrap">
              {readingNote.content}
            </div>
            {readingNote.obsidianTags.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-[#20232B] text-xs font-mono-tabular text-slate-500 dark:text-[#A1A1AA]">
                {readingNote.obsidianTags.join('  ')}
              </div>
            )}
          </div>
        )}
      </ModalShell>
    </div>
  );
};
