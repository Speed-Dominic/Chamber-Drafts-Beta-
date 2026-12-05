import React, { useState } from 'react';
import {
  ArrowRight,
  Download,
  FileCode2,
  FileText,
  FolderKanban,
  FolderOpen,
  Gavel,
  LayoutDashboard,
  Plus,
  Scale,
  ScrollText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  CaseMatter,
  DraftLanguage,
  GeneratedDocument,
  LegalDraft,
  MasterTemplate,
  NavSection,
  ProceedingCategory,
  StudioDraftingMode,
} from '../types/legal';
import { MADHYA_PRADESH_COURTS } from '../data/seedData';
import { base64ToUint8Array, triggerDownloadBytes } from '../services/documentEngine';
import supremeCourtPhoto from '../assets/images/supreme_court_india_1796307528471.jpg';
import {
  AccentStatCard,
  ChamberAccentTone,
  ChamberBadge,
  ChamberButton,
  ChamberHeroBanner,
  ChamberInput,
  ChamberRevealSection,
  ChamberSelect,
  ChamberTable,
  EmptyState,
  QuickActionTile,
  SectionHeader,
  SegmentedTabs,
  SurfaceCard,
} from './ui/ChamberPrimitives';

interface DashboardViewProps {
  cases: CaseMatter[];
  drafts: LegalDraft[];
  templates: MasterTemplate[];
  documents: GeneratedDocument[];
  proceedings: ProceedingCategory[];
  onStartProceedingDraft: (
    proceedingTypeId: string,
    quickOptions?: {
      court?: string;
      language?: DraftLanguage;
      title?: string;
      draftingMode?: StudioDraftingMode;
      openSubTab?: 'studio' | 'rough';
    }
  ) => void;
  onOpenCaseInStudio: (matterId: string, draftId?: string) => void;
  onNavigate: (section: NavSection) => void;
  onPreviewDocument: (doc: GeneratedDocument) => void;
}

const SHORTCUT_ITEMS: Array<{
  id: string;
  label: string;
  code: string;
  tone: ChamberAccentTone;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'proc-regular-bail',
    label: 'New Regular Bail Application',
    code: 'Sec. 483 BNSS / 439 CrPC',
    tone: 'blue',
    icon: Scale,
  },
  {
    id: 'proc-anticipatory-bail',
    label: 'New Anticipatory Bail Application',
    code: 'Sec. 482 BNSS / 438 CrPC',
    tone: 'purple',
    icon: ShieldCheck,
  },
  {
    id: 'proc-writ-226',
    label: 'New Writ Petition',
    code: 'Article 226 Constitution',
    tone: 'amber',
    icon: Gavel,
  },
  {
    id: 'proc-criminal-revision',
    label: 'New Criminal Revision',
    code: 'Sec. 438 BNSS / 397 CrPC',
    tone: 'green',
    icon: ScrollText,
  },
  {
    id: 'proc-528-bnss',
    label: 'New Quashing Petition',
    code: 'Section 528 BNSS',
    tone: 'blue',
    icon: FileText,
  },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  cases,
  drafts,
  templates,
  documents,
  proceedings,
  onStartProceedingDraft,
  onOpenCaseInStudio,
  onNavigate,
  onPreviewDocument,
}) => {
  const allProceedingTypes = proceedings.flatMap((c) => c.items);

  const [quickProceedingId, setQuickProceedingId] = useState<string>(
    allProceedingTypes[0]?.id || 'proc-regular-bail'
  );
  const [quickCourt, setQuickCourt] = useState<string>(MADHYA_PRADESH_COURTS[0]);
  const [quickLanguage, setQuickLanguage] = useState<DraftLanguage>('English');
  const [quickTitle, setQuickTitle] = useState<string>('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const activeMatters = cases.filter((c) => c.status === 'Active' || c.status === 'Pending Filing');
  const highCourtMattersCount = cases.filter((c) => c.court.includes('High Court')).length;
  const approvedDraftsCount = drafts.filter((d) => d.approvalStatus === 'Advocate Approved').length;

  const handleQuickLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    onStartProceedingDraft(quickProceedingId, {
      court: quickCourt,
      language: quickLanguage,
      title: quickTitle.trim() || undefined,
    });
  };

  const handleDownloadDoc = (doc: GeneratedDocument) => {
    const bytes = base64ToUint8Array(doc.binaryBase64);
    const mime =
      doc.format === 'DOCX'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';
    triggerDownloadBytes(bytes, doc.fileName, mime);
  };

  return (
    <div className="space-y-6">
      {/* Chamber Hero Command Banner */}
      <ChamberHeroBanner
        icon={LayoutDashboard}
        title="Chamber Command & Drafting Hub"
        subtitle="Madhya Pradesh High Court & Subordinate Jurisdictions — launch petitions, manage active matters, and organize chamber work."
        backgroundImage={!heroImgFailed ? supremeCourtPhoto : undefined}
        backgroundImageAlt="Supreme Court of India architectural facade"
        onBackgroundImageError={() => setHeroImgFailed(true)}
        contextChips={
          <>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-sans tabular-nums">
              {activeMatters.length} active matters
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-sans tabular-nums">
              {drafts.length} saved drafts
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-sans tabular-nums">
              {templates.length} master templates
            </span>
          </>
        }
        actions={
          <>
            <ChamberButton
              variant="gold"
              size="md"
              onClick={() => onStartProceedingDraft('proc-regular-bail')}
            >
              <Plus className="w-4 h-4" />
              <span>New Regular Bail</span>
            </ChamberButton>
            <ChamberButton
              variant="translucent"
              size="md"
              onClick={() => onNavigate('workplan')}
            >
              <FolderKanban className="w-4 h-4" />
              <span>Chamber Workplan</span>
            </ChamberButton>
            <ChamberButton
              variant="translucent"
              size="md"
              onClick={() =>
                onStartProceedingDraft('proc-writ-226', {
                  draftingMode: 'new_case',
                  openSubTab: 'rough',
                })
              }
            >
              <Sparkles className="w-4 h-4" />
              <span>Rough Lab</span>
            </ChamberButton>
          </>
        }
      />

      {/* Prominent Urgent Filing Shortcuts */}
      <section aria-labelledby="shortcuts-heading" className="space-y-3">
        <SectionHeader
          title="Urgent Filing Shortcuts"
          subtitle="Madhya Pradesh High Court & Subordinate Jurisdictions"
          action={
            <ChamberButton variant="ghost" size="sm" onClick={() => onNavigate('proceedings')}>
              <span>All Proceedings</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </ChamberButton>
          }
        />

        <div id="shortcuts-heading" className="chamber-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {SHORTCUT_ITEMS.map((sc) => (
            <QuickActionTile
              key={sc.id}
              tone={sc.tone}
              icon={sc.icon}
              title={sc.label}
              subtitle={sc.code}
              onClick={() => onStartProceedingDraft(sc.id)}
            />
          ))}
        </div>

        {/* Pending Case Applications, Standalone Affidavits & Rough Discussion Pad */}
        <div className="chamber-stagger grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() =>
              onStartProceedingDraft('proc-writ-226', {
                draftingMode: 'pending_application',
                title: 'Additional I.A. in Pending Case',
              })
            }
            className="chamber-card-interactive group bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] hover:border-[#C59B43] dark:hover:border-[#1677FF] rounded-2xl px-4 py-3.5 text-left flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white leading-snug">
                Additional Application (I.A.) in Pending Case
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] mt-0.5 truncate">
                Urgent Hearing, Stay, Amendment, Addl. Documents, Sec. 430 BNSS
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 dark:text-[#71717A] group-hover:text-[#0A1628] dark:group-hover:text-[#60A5FA] group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              onStartProceedingDraft('proc-writ-226', {
                draftingMode: 'standalone_affidavit',
                title: 'Standalone Affidavit',
              })
            }
            className="chamber-card-interactive group bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] hover:border-[#C59B43] dark:hover:border-[#1677FF] rounded-2xl px-4 py-3.5 text-left flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white leading-snug">
                Standalone Affidavit
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] mt-0.5 truncate">
                Counter / Rejoinder / Compliance / Custom Deponent Oath Format
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-slate-400 dark:text-[#71717A] group-hover:text-[#0A1628] dark:group-hover:text-[#60A5FA] group-hover:translate-x-0.5 transition-all shrink-0" />
          </button>

          <button
            type="button"
            onClick={() =>
              onStartProceedingDraft('proc-writ-226', {
                draftingMode: 'new_case',
                openSubTab: 'rough',
              })
            }
            className="chamber-card-interactive group bg-amber-50/75 dark:bg-[#071633]/85 border border-[#C59B43]/40 dark:border-[#1677FF]/40 hover:border-[#B4882E] dark:hover:border-[#1677FF] rounded-2xl px-4 py-3.5 text-left flex items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[#0A1628] dark:text-[#60A5FA] leading-snug">
                Rough Facts &amp; Grounds Discussion Pad
              </div>
              <div className="text-[11px] text-slate-600 dark:text-[#A1A1AA] mt-0.5 truncate">
                Jot rough points, arrange &amp; reiterate in diplomatic language via AI
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA] group-hover:translate-x-0.5 transition-transform shrink-0" />
          </button>
        </div>
      </section>

      {/* Summary Metrics Row */}
      <ChamberRevealSection>
        <section aria-label="Chamber Metrics Overview" className="chamber-stagger grid grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
          <AccentStatCard
            tone="blue"
            icon={Scale}
            label="Total Cases"
            value={cases.length}
            delta={`${highCourtMattersCount} High Court`}
            onClick={() => onNavigate('calendar')}
          />
          <AccentStatCard
            tone="green"
            icon={ScrollText}
            label="Active Matters"
            value={activeMatters.length}
            delta={`${approvedDraftsCount} Approved`}
            onClick={() => onNavigate('studio')}
          />
          <AccentStatCard
            tone="purple"
            icon={FileCode2}
            label="Template Library"
            value={templates.length}
            delta="Manage"
            onClick={() => onNavigate('templates')}
          />
          <AccentStatCard
            tone="amber"
            icon={FolderOpen}
            label="Document Centre"
            value={documents.length}
            delta="Folders"
            onClick={() => onNavigate('documents')}
          />
        </section>
      </ChamberRevealSection>

      {/* Main Split: Active Matters + Quick Drafting */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Active Matters & Recent Drafts (8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Active Matters List */}
          <ChamberRevealSection>
            <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-[#1677FF]/15 border border-blue-200/80 dark:border-[#1677FF]/30 flex items-center justify-center text-[#1677FF] dark:text-[#60A5FA] shrink-0">
                  <Scale className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white truncate">
                    Active Matters
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA] font-sans tabular-nums">
                    {activeMatters.length} active or pending-filing record(s)
                  </p>
                </div>
              </div>
              <ChamberButton variant="secondary" size="sm" onClick={() => onNavigate('studio')}>
                <span>Open Drafting Studio</span>
                <ArrowRight className="w-3 h-3" />
              </ChamberButton>
            </div>

            {activeMatters.length === 0 ? (
              <EmptyState
                compact
                icon={Scale}
                title="No active matters yet"
                description="Launch a filing shortcut above or start a structured draft in the Drafting Studio."
                action={
                  <ChamberButton
                    variant="primary"
                    size="sm"
                    onClick={() => onStartProceedingDraft('proc-regular-bail')}
                  >
                    Create First Case
                  </ChamberButton>
                }
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                {activeMatters.map((matter) => (
                  <div
                    key={matter.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[#0A1628] dark:text-white truncate">
                        {matter.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-[#A1A1AA]">
                        <span>{matter.proceedingName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{matter.caseNumber || 'Unnumbered'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{matter.court}</span>
                        <span aria-hidden="true">·</span>
                        <span>{matter.language}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <ChamberBadge
                        tone={matter.status === 'Active' ? 'blue' : 'amber'}
                        size="sm"
                      >
                        {matter.status}
                      </ChamberBadge>
                      <ChamberButton
                        variant="primary"
                        size="sm"
                        onClick={() => onOpenCaseInStudio(matter.id)}
                      >
                        Draft / Edit
                      </ChamberButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SurfaceCard>
          </ChamberRevealSection>

          {/* Recent Drafts */}
          <ChamberRevealSection delay={0.05}>
            <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-[#16A34A]/15 border border-emerald-200/80 dark:border-[#16A34A]/30 flex items-center justify-center text-[#16A34A] dark:text-emerald-400 shrink-0">
                  <ScrollText className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white truncate">
                    Recent Drafts
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA] font-sans tabular-nums">
                    {drafts.length} saved locally in Chamber Vault
                  </p>
                </div>
              </div>
            </div>

            {drafts.length === 0 ? (
              <EmptyState
                compact
                icon={ScrollText}
                title="No saved drafts yet"
                description="Start a matter from the shortcuts above or open Drafting Studio."
              />
            ) : (
              <ChamberTable className="border-0 rounded-none">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#20232B] text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#71717A] bg-slate-50/70 dark:bg-[#0B0B0B]">
                      <th className="py-2.5 px-5">Matter &amp; Proceeding</th>
                      <th className="py-2.5 px-4">Language / Source</th>
                      <th className="py-2.5 px-4">Approval State</th>
                      <th className="py-2.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#20232B]/70 text-sm">
                    {drafts.slice(0, 6).map((draft) => (
                      <tr
                        key={draft.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                      >
                        <td className="py-3 px-5">
                          <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white">
                            {draft.matterTitle}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                            {draft.proceedingName} · v<span className="font-sans tabular-nums">{draft.version}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-[#A1A1AA]">
                          <div className="font-medium text-slate-800 dark:text-white">
                            {draft.language}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#71717A]">
                            {draft.generationSource}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <ChamberBadge
                            tone={
                              draft.approvalStatus === 'Advocate Approved'
                                ? 'success'
                                : draft.approvalStatus === 'AI Assisted (Unapproved)'
                                  ? 'warning'
                                  : 'neutral'
                            }
                            size="sm"
                          >
                            {draft.approvalStatus}
                          </ChamberBadge>
                        </td>
                        <td className="py-3 px-5 text-right">
                          <ChamberButton
                            variant="secondary"
                            size="sm"
                            onClick={() => onOpenCaseInStudio(draft.matterId, draft.id)}
                          >
                            Open Draft
                          </ChamberButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ChamberTable>
            )}
            </SurfaceCard>
          </ChamberRevealSection>
        </div>

        {/* Right Column (4 cols): Quick Drafting + Recently Accessed Documents + Approved Templates */}
        <div className="lg:col-span-4 space-y-5">
          {/* Quick Drafting */}
          <ChamberRevealSection>
            <SurfaceCard padding="md">
            <SectionHeader
              title="Quick Drafting"
              subtitle="Start a structured petition in English or Hindi using chamber formats."
            />
            <form onSubmit={handleQuickLaunch} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Matter Title (Optional)
                </label>
                <ChamberInput
                  type="text"
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  placeholder="e.g., Ajay Singh vs. State of M.P."
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Proceeding Type
                </label>
                <ChamberSelect
                  value={quickProceedingId}
                  onChange={(e) => setQuickProceedingId(e.target.value)}
                >
                  {proceedings.map((cat) => (
                    <optgroup key={cat.id} label={cat.name}>
                      {cat.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </ChamberSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Court / Forum
                </label>
                <ChamberSelect
                  value={quickCourt}
                  onChange={(e) => setQuickCourt(e.target.value)}
                >
                  {MADHYA_PRADESH_COURTS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </ChamberSelect>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Drafting Language
                </label>
                <SegmentedTabs<DraftLanguage>
                  className="w-full grid grid-cols-2"
                  value={quickLanguage}
                  onChange={setQuickLanguage}
                  items={[
                    { id: 'English', label: 'English' },
                    { id: 'Hindi', label: 'Hindi (हिन्दी)' },
                  ]}
                />
              </div>

              <ChamberButton type="submit" variant="gold" size="md" className="w-full">
                <span>Launch Drafting Studio</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </ChamberButton>
            </form>
            </SurfaceCard>
          </ChamberRevealSection>

          {/* Recently Accessed Documents */}
          <ChamberRevealSection delay={0.05}>
            <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FolderOpen className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA] shrink-0" />
                <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white truncate">
                  Recently Accessed Documents
                </h2>
              </div>
              <ChamberButton variant="ghost" size="sm" onClick={() => onNavigate('documents')}>
                View All
              </ChamberButton>
            </div>
            {documents.length === 0 ? (
              <EmptyState
                compact
                icon={FolderOpen}
                title="No exported files yet"
                description="Generated DOCX and PDF files will appear here."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                {documents.slice(0, 4).map((doc) => (
                  <div
                    key={doc.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                        {doc.fileName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5">
                        {doc.format} · {doc.approvalStatus} · {doc.folderPath}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ChamberButton
                        variant="secondary"
                        size="sm"
                        onClick={() => onPreviewDocument(doc)}
                        title="Preview Document"
                        className="!px-2"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </ChamberButton>
                      <ChamberButton
                        variant="secondary"
                        size="sm"
                        onClick={() => handleDownloadDoc(doc)}
                        title="Download File"
                        className="!px-2"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </ChamberButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
            </SurfaceCard>
          </ChamberRevealSection>

          {/* Approved Templates Snapshot */}
          <ChamberRevealSection delay={0.08}>
            <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileCode2 className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA] shrink-0" />
                <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white truncate">
                  Approved Templates
                </h2>
              </div>
              <ChamberButton variant="ghost" size="sm" onClick={() => onNavigate('templates')}>
                Open Builder
              </ChamberButton>
            </div>
            {templates.length === 0 ? (
              <EmptyState
                compact
                icon={FileCode2}
                title="No custom formats yet"
                description="Open Template Builder to define your multi-part court layout."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                {templates.slice(0, 3).map((tpl) => (
                  <div
                    key={tpl.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                        {tpl.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] mt-0.5 truncate">
                        {tpl.language} · {tpl.parts?.length || 3} parts · {tpl.formattingMeta.margins}
                      </div>
                    </div>
                    <ChamberBadge tone="purple" size="sm">
                      Master
                    </ChamberBadge>
                  </div>
                ))}
              </div>
            )}
            </SurfaceCard>
          </ChamberRevealSection>
        </div>
      </div>
    </div>
  );
};
