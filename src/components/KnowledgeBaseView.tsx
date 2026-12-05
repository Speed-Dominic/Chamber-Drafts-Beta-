import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import { KnowledgeItemType, KnowledgeNote, ProceedingCategory } from '../types/legal';
import {
  AccentStatCard,
  ChamberAccordion,
  ChamberBadge,
  ChamberButton,
  ChamberHeroBanner,
  ChamberInput,
  ChamberRevealSection,
  ChamberSelect,
  ChamberTextarea,
  EmptyState,
  SectionHeader,
  StatusNotice,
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

  const verifiedCount = useMemo(
    () => knowledge.filter((n) => n.verificationStatus === 'Advocate Verified').length,
    [knowledge]
  );
  const unverifiedCount = useMemo(
    () => knowledge.filter((n) => n.verificationStatus !== 'Advocate Verified').length,
    [knowledge]
  );
  const judgmentsCount = useMemo(
    () => knowledge.filter((n) => n.type === 'Judgment').length,
    [knowledge]
  );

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

  return (
    <div className="space-y-6">
      <ChamberHeroBanner
        compact
        icon={BookOpen}
        title="Legal Knowledge Base (Obsidian-Compatible)"
        subtitle="Store judgments, statutory notes, reusable grounds, and court rules. Newly added entries remain flagged as Unverified Source until verified by the Advocate."
        contextChips={
          <>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-sans tabular-nums">
              {knowledge.length} total entries
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-sans tabular-nums">
              {verifiedCount} verified
            </span>
          </>
        }
        actions={
          <>
            <label className="inline-flex items-center justify-center font-medium rounded-xl px-4 py-2 text-xs sm:text-[13px] gap-2 min-h-[38px] bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/80 dark:hover:bg-[#16181E] text-white border border-white/25 dark:border-[#2A303D] backdrop-blur-xs cursor-pointer transition-all whitespace-nowrap">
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
            <ChamberButton
              variant="gold"
              size="md"
              onClick={() => setShowAddForm((v) => !v)}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Legal Note</span>
            </ChamberButton>
          </>
        }
      />

      <section aria-label="Knowledge Base Overview" className="chamber-stagger grid grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
        <AccentStatCard
          tone="blue"
          icon={BookOpen}
          label="Total Entries"
          value={knowledge.length}
          delta="All"
          active={typeFilter === 'ALL'}
          onClick={() => setTypeFilter('ALL')}
        />
        <AccentStatCard
          tone="green"
          icon={CheckCircle2}
          label="Advocate Verified"
          value={verifiedCount}
          delta="Ready"
        />
        <AccentStatCard
          tone="amber"
          icon={AlertTriangle}
          label="Needs Verification"
          value={unverifiedCount}
          delta="Review"
        />
        <AccentStatCard
          tone="purple"
          icon={FileText}
          label="Saved Judgments"
          value={judgmentsCount}
          delta="Precedents"
          active={typeFilter === 'Judgment'}
          onClick={() => setTypeFilter((prev) => (prev === 'Judgment' ? 'ALL' : 'Judgment'))}
        />
      </section>

      {/* Filter Bar */}
      <SurfaceCard padding="sm" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTypeFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-all ${
              typeFilter === 'ALL'
                ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-[#0A1628] dark:border-[#1677FF]'
                : 'bg-white dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:bg-slate-50 dark:hover:bg-[#101010]'
            }`}
          >
            All ({knowledge.length})
          </button>
          {NOTE_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-all ${
                typeFilter === t
                  ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border-[#0A1628] dark:border-[#1677FF]'
                  : 'bg-white dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:bg-slate-50 dark:hover:bg-[#101010]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <ChamberInput
          inputSize="sm"
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search judgments, sections, clauses..."
          leftIcon={<Search className="w-3.5 h-3.5" />}
          containerClassName="w-full lg:w-64 shrink-0"
        />
      </SurfaceCard>

      {/* Add Form */}
      <ChamberAccordion open={showAddForm}>
        <SurfaceCard padding="md" className="border-[#7DD3FC]/50 dark:border-[#7DD3FC]/35">
          <form onSubmit={handleAddNote} className="space-y-4">
            <SectionHeader
              title="Add Entry to Legal Knowledge Base"
              action={<ChamberBadge tone="warning" size="sm">Saved initially as Unverified Source</ChamberBadge>}
            />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Title / Legal Proposition Heading
                </label>
                <ChamberInput
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Parity in Bail Grants (MP High Court Note)"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Entry Type
                </label>
                <ChamberSelect
                  value={type}
                  onChange={(e) => setType(e.target.value as KnowledgeItemType)}
                >
                  {NOTE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </ChamberSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Legal Subject
                </label>
                <ChamberInput
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Associated Proceeding
                </label>
                <ChamberSelect
                  value={proceedingTypeName}
                  onChange={(e) => setProceedingTypeName(e.target.value)}
                >
                  {allProcNames.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </ChamberSelect>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Source / Citation Reference
                </label>
                <ChamberInput
                  type="text"
                  required
                  value={sourceReference}
                  onChange={(e) => setSourceReference(e.target.value)}
                  placeholder="Reporter citation, statute section, or file origin"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Note / Ground / Statutory Extract
              </label>
              <ChamberTextarea
                rows={4}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Enter exact proposition, drafting ground, or legal research note..."
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <ChamberInput
                inputSize="sm"
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Obsidian tags (comma separated)"
                containerClassName="w-64"
              />
              <div className="flex items-center gap-2">
                <ChamberButton variant="secondary" size="sm" onClick={() => setShowAddForm(false)}>
                  Cancel
                </ChamberButton>
                <ChamberButton type="submit" variant="gold" size="sm">
                  Save to Knowledge Base
                </ChamberButton>
              </div>
            </div>
          </form>
        </SurfaceCard>
      </ChamberAccordion>

      {/* Notes Grid */}
      <ChamberRevealSection>
      {filteredNotes.length === 0 ? (
        <SurfaceCard padding="md">
          <EmptyState
            compact
            icon={BookOpen}
            title="No matching knowledge entries"
            description="Adjust your search query or category filter, or add a new legal proposition note."
          />
        </SurfaceCard>
      ) : (
        <div className="chamber-stagger space-y-4">
          {filteredNotes.map((note) => (
            <SurfaceCard key={note.id} interactive padding="md" className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA] shrink-0" />
                    <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">{note.title}</h3>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#A1A1AA]">
                    <ChamberBadge tone="blue" size="sm">{note.type}</ChamberBadge>
                    <span>{note.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{note.proceedingTypeName}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <ChamberButton
                    variant="secondary"
                    size="sm"
                    onClick={() => handleToggleVerification(note)}
                    className={
                      note.verificationStatus === 'Advocate Verified'
                        ? '!bg-emerald-50 dark:!bg-[#16A34A]/15 !border-emerald-200 dark:!border-[#16A34A]/35 !text-emerald-800 dark:!text-emerald-300'
                        : '!bg-amber-50 dark:!bg-[#F59E0B]/15 !border-amber-200 dark:!border-[#F59E0B]/35 !text-amber-800 dark:!text-amber-300'
                    }
                  >
                    {note.verificationStatus === 'Advocate Verified' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                    <span>{note.verificationStatus}</span>
                  </ChamberButton>
                  <ChamberButton
                    variant="secondary"
                    size="sm"
                    onClick={() => handleExportObsidianMarkdown(note)}
                    title="Export as Obsidian Markdown (.md)"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.md</span>
                  </ChamberButton>
                </div>
              </div>

              <p className="text-[13.5px] text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                {note.content}
              </p>

              <div className="pt-2.5 border-t border-slate-100 dark:border-[#20232B]/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#A1A1AA]">
                <span>Source: {note.sourceReference}</span>
                <span className="font-mono-tabular text-[#9A7020] dark:text-[#60A5FA]">
                  {note.obsidianTags.join(' ')}
                </span>
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}
      </ChamberRevealSection>

      {knowledge.length > 0 && unverifiedCount > 0 && (
        <StatusNotice
          tone="info"
          message="Reminder: Entries marked Unverified Source require Advocate verification against official case reporters before citation in court filings."
        />
      )}
    </div>
  );
};
