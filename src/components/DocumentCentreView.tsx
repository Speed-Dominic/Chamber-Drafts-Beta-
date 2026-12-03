import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CopyPlus,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Lock,
  Printer,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import { CaseMatter, ChamberUser, GeneratedDocument, LegalDraft, MasterTemplate } from '../types/legal';
import {
  AccentStatCard,
  ChamberButton,
  ChamberHeroBanner,
  EmptyState,
  SurfaceCard,
} from './ui/ChamberPrimitives';
import {
  arrayBufferToBase64,
  base64ToUint8Array,
  generateDocxFromDraft,
  generatePdfFromDraft,
  triggerDownloadBytes,
} from '../services/documentEngine';

interface DocumentCentreViewProps {
  cases: CaseMatter[];
  drafts: LegalDraft[];
  templates?: MasterTemplate[];
  documents: GeneratedDocument[];
  previewDoc: GeneratedDocument | null;
  currentUser?: ChamberUser | null;
  onSetPreviewDoc: (doc: GeneratedDocument | null) => void;
  onOpenCaseInStudio: (matterId: string, draftId?: string) => void;
  onCopyDraft?: (draftId: string) => Promise<void>;
  onCopyDocumentAsDraft?: (docId: string) => Promise<void>;
  onRecordDocumentAccess?: (docId: string, mode: 'view' | 'download') => Promise<void>;
  onSaveDocument: (doc: GeneratedDocument) => Promise<void>;
  onSaveDraft: (draft: LegalDraft) => Promise<void>;
  onLogAudit: (
    action: string,
    category: 'Case' | 'Draft' | 'Document' | 'Template' | 'Cloud AI' | 'Security',
    details: string
  ) => Promise<void>;
  advocateName: string;
}

export const DocumentCentreView: React.FC<DocumentCentreViewProps> = ({
  cases,
  drafts,
  templates = [],
  documents,
  previewDoc,
  currentUser,
  onSetPreviewDoc,
  onOpenCaseInStudio,
  onCopyDraft,
  onCopyDocumentAsDraft,
  onRecordDocumentAccess,
  onSaveDocument,
  onSaveDraft,
  onLogAudit,
  advocateName,
}) => {
  const isRemoteNonAdmin = Boolean(currentUser && currentUser.role !== 'admin');
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [formatFilter, setFormatFilter] = useState<'ALL' | 'DOCX' | 'ODT' | 'PDF'>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name' | 'format'>('newest');
  const [searchQuery, setSearchQuery] = useState('');

  const caseById = useMemo(() => {
    const map = new Map<string, CaseMatter>();
    for (const c of cases) map.set(c.id, c);
    return map;
  }, [cases]);

  const folders = useMemo(() => {
    const map = new Map<string, { folderPath: string; matterTitle: string; count: number }>();
    for (const doc of documents) {
      const existing = map.get(doc.folderPath);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(doc.folderPath, {
          folderPath: doc.folderPath,
          matterTitle: doc.matterTitle,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [documents]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = documents.filter((d) => {
      if (selectedFolder !== 'ALL' && d.folderPath !== selectedFolder) return false;
      if (formatFilter !== 'ALL' && d.format !== formatFilter) return false;
      if (q) {
        const linkedCase = caseById.get(d.matterId);
        const caseNo = (linkedCase?.caseNumber || '').toLowerCase();
        const matchesFile = d.fileName.toLowerCase().includes(q);
        const matchesTitle = d.matterTitle.toLowerCase().includes(q);
        const matchesCaseNo = caseNo.includes(q);
        if (!matchesFile && !matchesTitle && !matchesCaseNo) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'newest') {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    } else if (sortBy === 'name') {
      sorted.sort((a, b) => a.fileName.localeCompare(b.fileName));
    } else if (sortBy === 'format') {
      sorted.sort((a, b) => a.format.localeCompare(b.format) || a.fileName.localeCompare(b.fileName));
    }
    return sorted;
  }, [documents, selectedFolder, formatFilter, sortBy, searchQuery, caseById]);

  const handleDownload = async (doc: GeneratedDocument) => {
    const bytes = base64ToUint8Array(doc.binaryBase64);
    const mime =
      doc.format === 'DOCX'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : doc.format === 'ODT'
          ? 'application/vnd.oasis.opendocument.text'
          : 'application/pdf';
    triggerDownloadBytes(bytes, doc.fileName, mime);
    if (onRecordDocumentAccess) {
      await onRecordDocumentAccess(doc.id, 'download');
    } else {
      await onSaveDocument({ ...doc, lastAccessedAt: new Date().toISOString() });
      await onLogAudit('Downloaded Document', 'Document', `${doc.fileName} (${doc.format})`);
    }
  };

  const handlePreview = async (doc: GeneratedDocument) => {
    const updated: GeneratedDocument = {
      ...doc,
      lastAccessedAt: new Date().toISOString(),
    };
    if (onRecordDocumentAccess) {
      await onRecordDocumentAccess(doc.id, 'view');
    } else {
      await onSaveDocument(updated);
    }
    onSetPreviewDoc(updated);
  };

  const handleCopyDocAsNewDraft = async (doc: GeneratedDocument) => {
    if (!onCopyDocumentAsDraft) return;
    setCopyingId(doc.id);
    try {
      await onCopyDocumentAsDraft(doc.id);
    } finally {
      setCopyingId(null);
    }
  };

  const handleCopyExistingDraft = async (draft: LegalDraft) => {
    if (!onCopyDraft) return;
    setCopyingId(draft.id);
    try {
      await onCopyDraft(draft.id);
    } finally {
      setCopyingId(null);
    }
  };

  const handleQuickExportFromDraft = async (draft: LegalDraft, format: 'DOCX' | 'PDF') => {
    const matchingMatter = cases.find((c) => c.id === draft.matterId);
    const matchingTemplate = templates.find((t) => t.id === draft.templateId);
    const safeTitle = draft.matterTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48);
    const now = new Date().toISOString();
    const cleanSlug = draft.matterTitle
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .slice(0, 32);

    if (format === 'DOCX' && draft.clonedArchiveBase64) {
      const clonedExt = draft.clonedArchiveFormat === 'odt' ? 'odt' : 'docx';
      const clonedFormat: 'DOCX' | 'ODT' = clonedExt === 'odt' ? 'ODT' : 'DOCX';
      const fileName =
        draft.clonedFileName || `${safeTitle}_Cloned_v${draft.version}.${clonedExt}`;
      const bytes = base64ToUint8Array(draft.clonedArchiveBase64);
      const mimeType =
        clonedExt === 'odt'
          ? 'application/vnd.oasis.opendocument.text'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

      const newDoc: GeneratedDocument = {
        id: `doc-${Date.now()}`,
        matterId: draft.matterId,
        matterTitle: draft.matterTitle,
        draftId: draft.id,
        fileName,
        folderPath: `/Matters/${cleanSlug || 'Matter'}/`,
        format: clonedFormat,
        approvalStatus: draft.approvalStatus,
        templateUsedName: draft.templateName,
        fileSizeBytes: bytes.byteLength,
        binaryBase64: draft.clonedArchiveBase64,
        textPreview: draft.renderedFullText,
        htmlPreview: draft.parts[0]?.htmlContent,
        createdAt: now,
        lastAccessedAt: now,
      };

      await onSaveDocument(newDoc);
      await onLogAudit(
        `Exported Exact Duplicated ${clonedFormat} from Document Centre`,
        'Document',
        fileName
      );
      triggerDownloadBytes(bytes, fileName, mimeType);
      return;
    }

    const fileName = `${safeTitle}_v${draft.version}.${format.toLowerCase()}`;
    const bytes =
      format === 'DOCX'
        ? await generateDocxFromDraft(draft, matchingTemplate, matchingMatter, draft.formattingProfile)
        : await generatePdfFromDraft(draft, draft.formattingProfile, matchingMatter);

    const newDoc: GeneratedDocument = {
      id: `doc-${Date.now()}`,
      matterId: draft.matterId,
      matterTitle: draft.matterTitle,
      draftId: draft.id,
      fileName,
      folderPath: `/Matters/${cleanSlug || 'Matter'}/`,
      format,
      approvalStatus: draft.approvalStatus,
      templateUsedName: draft.templateName,
      fileSizeBytes: bytes.byteLength,
      binaryBase64: arrayBufferToBase64(bytes.slice().buffer),
      textPreview: draft.renderedFullText,
      htmlPreview: draft.parts[0]?.htmlContent,
      createdAt: now,
      lastAccessedAt: now,
    };

    await onSaveDocument(newDoc);
    await onLogAudit(`Exported ${format} from Document Centre`, 'Document', fileName);
    triggerDownloadBytes(
      bytes,
      fileName,
      format === 'DOCX'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf'
    );
  };

  const handleApproveDraftFromCentre = async (draft: LegalDraft) => {
    const now = new Date().toISOString();
    const updated: LegalDraft = {
      ...draft,
      approvalStatus: 'Advocate Approved',
      approvedBy: advocateName,
      approvedAt: now,
      updatedAt: now,
    };
    await onSaveDraft(updated);
    await onLogAudit('Approved Draft in Document Centre', 'Draft', draft.matterTitle);
  };

  const approvedDraftCount = useMemo(
    () => drafts.filter((d) => d.approvalStatus === 'Advocate Approved').length,
    [drafts]
  );
  const wordDocCount = useMemo(
    () => documents.filter((d) => d.format === 'DOCX' || d.format === 'ODT').length,
    [documents]
  );

  return (
    <div className="space-y-5">
      {/* Home-Style Hero Banner */}
      <ChamberHeroBanner
        compact
        icon={FolderOpen}
        title="Document Centre & Matter-Wise Vault"
        subtitle="All saved drafts, Microsoft Word (.docx), LibreOffice (.odt), and offline PDF court bundles organized privately per matter."
        contextChips={
          <>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {documents.length} exported file(s)
            </span>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-mono-tabular">
              {folders.length} matter folder(s)
            </span>
          </>
        }
        actions={
          (selectedFolder !== 'ALL' || formatFilter !== 'ALL' || searchQuery.trim()) ? (
            <button
              type="button"
              onClick={() => {
                setSelectedFolder('ALL');
                setFormatFilter('ALL');
                setSearchQuery('');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0A1628] hover:bg-blue-50 dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white text-xs font-semibold whitespace-nowrap transition-all shadow-xs"
            >
              Reset All Filters
            </button>
          ) : undefined
        }
      />

      {/* 4 Colourful Wave-Accented Summary Cards */}
      <section aria-label="Document Vault Summary" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <AccentStatCard
          tone="blue"
          icon={FileText}
          label="Exported Documents"
          value={documents.length}
          delta="All formats"
          active={selectedFolder === 'ALL' && formatFilter === 'ALL'}
          onClick={() => {
            setSelectedFolder('ALL');
            setFormatFilter('ALL');
          }}
        />
        <AccentStatCard
          tone="purple"
          icon={ScrollText}
          label="Saved Matter Drafts"
          value={drafts.length}
          delta={`${approvedDraftCount} approved`}
        />
        <AccentStatCard
          tone="amber"
          icon={Folder}
          label="Matter Folders"
          value={folders.length}
          delta={`${cases.length} cases`}
        />
        <AccentStatCard
          tone="green"
          icon={CheckCircle2}
          label="Editable DOCX / ODT"
          value={wordDocCount}
          delta="Word / Writer"
          active={formatFilter === 'DOCX'}
          onClick={() => setFormatFilter((prev) => (prev === 'DOCX' ? 'ALL' : 'DOCX'))}
        />
      </section>

      {/* Search & Format Filter Bar */}
      <SurfaceCard padding="sm" className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search file, matter, or case no..."
            className="w-full pl-9 pr-3.5 py-2 text-xs border border-slate-200 dark:border-[#20232B] rounded-full bg-slate-50 dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A] focus:outline-none focus:border-[#1677FF]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Sort documents"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'name' | 'format')}
            className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-[#20232B] rounded-xl bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-white focus:outline-none focus:border-[#1677FF]"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
            <option value="name">Sort: File Name (A–Z)</option>
            <option value="format">Sort: Format</option>
          </select>

          <div className="flex items-center p-1 bg-slate-100 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] rounded-xl">
            {(['ALL', 'DOCX', 'ODT', 'PDF'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setFormatFilter(fmt)}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  formatFilter === fmt
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white shadow-xs'
                    : 'text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>
      </SurfaceCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Matter Folders Sidebar (4 cols) */}
        <section className="lg:col-span-4 bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl divide-y divide-slate-100 dark:divide-[#20232B]/70 overflow-hidden">
          <div className="px-5 py-3.5 font-semibold text-sm text-[#0A1628] dark:text-white">
            Matter-Wise Local Folders
          </div>
          <button
            type="button"
            onClick={() => setSelectedFolder('ALL')}
            className={`w-full px-5 py-3 text-left flex items-center justify-between text-xs transition-colors ${
              selectedFolder === 'ALL'
                ? 'bg-slate-50 dark:bg-[#0B0B0B] font-semibold text-[#0A1628] dark:text-white'
                : 'text-slate-700 dark:text-[#A1A1AA] hover:bg-slate-50/70 dark:hover:bg-[#101010]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Folder className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA]" />
              All Matter Folders
            </span>
            <span className="font-mono-tabular text-slate-500 dark:text-[#A1A1AA]">{documents.length}</span>
          </button>
          {folders.map((folder) => (
            <button
              key={folder.folderPath}
              type="button"
              onClick={() => setSelectedFolder(folder.folderPath)}
              className={`w-full px-5 py-3 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                selectedFolder === folder.folderPath
                  ? 'bg-slate-50 dark:bg-[#0B0B0B] font-semibold text-[#0A1628] dark:text-white'
                  : 'text-slate-700 dark:text-[#A1A1AA] hover:bg-slate-50/70 dark:hover:bg-[#101010]'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Folder className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA] shrink-0" />
                  <span className="truncate">{folder.matterTitle}</span>
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-400 dark:text-[#71717A] pl-6 truncate">
                  {folder.folderPath}
                </div>
              </div>
              <span className="font-mono-tabular text-slate-500 dark:text-[#A1A1AA] shrink-0">{folder.count}</span>
            </button>
          ))}
        </section>

        {/* Generated Files + Saved Drafts (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Generated DOCX / PDF Table */}
          <section className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                Generated Court Documents ({filteredDocs.length})
              </h3>
              <span className="text-xs text-slate-500 dark:text-[#A1A1AA]">Offline DOCX &amp; PDF Vault</span>
            </div>

            {filteredDocs.length === 0 ? (
              <EmptyState
                compact
                icon={FolderOpen}
                title={documents.length === 0 ? 'No exported documents yet' : 'No matching documents'}
                description={
                  documents.length === 0
                    ? 'Export a draft below or from Drafting Studio to store it in your matter-wise vault.'
                    : 'No exported court documents match the current folder, format, or search query.'
                }
                action={
                  (selectedFolder !== 'ALL' || formatFilter !== 'ALL' || searchQuery.trim()) && (
                    <ChamberButton
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSelectedFolder('ALL');
                        setFormatFilter('ALL');
                        setSearchQuery('');
                      }}
                    >
                      Reset Filters
                    </ChamberButton>
                  )
                }
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                {filteredDocs.map((doc) => {
                  const isProtected = Boolean(doc.isProtectedExisting || doc.canEdit === false);
                  const linkedMatter = caseById.get(doc.matterId);
                  return (
                  <div
                    key={doc.id}
                    className="px-5 py-3.5 flex flex-col gap-2.5 hover:bg-slate-50/60 dark:hover:bg-[#101010] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <FileText className="w-4 h-4 text-[#0A1628] dark:text-[#60A5FA] shrink-0" />
                        <span className="text-sm font-semibold text-[#0A1628] dark:text-white break-words">
                          {doc.fileName}
                        </span>
                        {isRemoteNonAdmin && isProtected && (
                          <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 shrink-0">
                            <Lock className="w-3 h-3" />
                            Existing · Read-Only
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-1 pl-6 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        {linkedMatter?.caseNumber && (
                          <>
                            <span className="font-mono-tabular text-slate-700 dark:text-[#A1A1AA]">
                              {linkedMatter.caseNumber}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{doc.format}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {(doc.fileSizeBytes / 1024).toFixed(1)} KB
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            doc.approvalStatus === 'Advocate Approved'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-amber-700 dark:text-amber-400 font-medium'
                          }
                        >
                          {doc.approvalStatus}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular break-all">{doc.folderPath}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      {linkedMatter && (
                        <button
                          type="button"
                          onClick={() => onOpenCaseInStudio(doc.matterId, doc.draftId)}
                          className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 dark:border-[#20232B] rounded-lg text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#101010] flex items-center gap-1 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open Matter
                        </button>
                      )}
                      {onCopyDocumentAsDraft && (
                        <button
                          type="button"
                          disabled={copyingId === doc.id}
                          onClick={() => void handleCopyDocAsNewDraft(doc)}
                          className="px-2.5 py-1.5 text-xs font-semibold border border-[#B4882E]/60 dark:border-[#1677FF]/60 text-[#8A6114] dark:text-[#60A5FA] bg-amber-50/70 dark:bg-[#1677FF]/10 rounded-lg hover:bg-amber-100/70 dark:hover:bg-[#1677FF]/20 flex items-center gap-1 transition-colors"
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                          New Draft Copy
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handlePreview(doc)}
                        className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 dark:border-[#20232B] rounded-lg text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#101010] flex items-center gap-1 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownload(doc)}
                        className="px-3 py-1.5 text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white rounded-lg hover:bg-[#132644] dark:hover:bg-[#2B85FF] flex items-center gap-1 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Saved Drafts Ready for Review / Export */}
          <section className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScrollText className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA]" />
                <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                  Saved Matter Drafts ({drafts.length})
                </h3>
              </div>
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-[#A1A1AA]">
                {cases.length} total case files
              </span>
            </div>
            {drafts.length === 0 ? (
              <EmptyState
                compact
                icon={ScrollText}
                title="No saved drafts yet"
                description="Compile or edit a petition in Drafting Studio to save it here."
              />
            ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
              {drafts.map((draft) => {
                const canEditThisDraft = draft.canEdit !== false && !(isRemoteNonAdmin && draft.isProtectedExisting);
                return (
                <div
                  key={draft.id}
                  className="px-5 py-3.5 flex flex-col gap-2.5 hover:bg-slate-50/60 dark:hover:bg-[#101010] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-[#0A1628] dark:text-white break-words">
                        {draft.matterTitle}
                      </span>
                      {!canEditThisDraft ? (
                        <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 inline-flex items-center gap-1 shrink-0">
                          <Lock className="w-3 h-3" />
                          Existing · Read-Only
                        </span>
                      ) : draft.origin === 'copied' ? (
                        <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                          · Editable Copy
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5">
                      {draft.proceedingName} · v<span className="font-mono-tabular">{draft.version}</span> ·{' '}
                      <span
                        className={
                          draft.approvalStatus === 'Advocate Approved'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-amber-700 dark:text-amber-400 font-medium'
                        }
                      >
                        {draft.approvalStatus}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {onCopyDraft && (
                      <button
                        type="button"
                        disabled={copyingId === draft.id}
                        onClick={() => void handleCopyExistingDraft(draft)}
                        className="px-2.5 py-1.5 text-xs font-semibold border border-[#B4882E]/60 dark:border-[#1677FF]/60 text-[#8A6114] dark:text-[#60A5FA] bg-amber-50/70 dark:bg-[#1677FF]/10 rounded-lg hover:bg-amber-100/70 dark:hover:bg-[#1677FF]/20 flex items-center gap-1"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                        Create New Draft from Existing Document
                      </button>
                    )}
                    {canEditThisDraft && draft.approvalStatus !== 'Advocate Approved' && (
                      <button
                        type="button"
                        onClick={() => handleApproveDraftFromCentre(draft)}
                        className="px-2.5 py-1.5 text-xs font-medium border border-emerald-300 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/35 rounded-lg flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenCaseInStudio(draft.matterId, draft.id)}
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 dark:border-[#20232B] rounded-lg text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#101010]"
                    >
                      {canEditThisDraft ? 'Edit Draft' : 'View Read-Only'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickExportFromDraft(draft, 'DOCX')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white rounded-lg hover:bg-[#132644] dark:hover:bg-[#2B85FF]"
                    >
                      {draft.clonedArchiveBase64
                        ? draft.clonedArchiveFormat === 'odt'
                          ? 'ODT (Exact)'
                          : 'DOCX (Exact)'
                        : 'DOCX'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickExportFromDraft(draft, 'PDF')}
                      className="px-2.5 py-1.5 text-xs font-medium border border-[#0A1628] dark:border-[#1677FF]/60 text-[#0A1628] dark:text-[#60A5FA] rounded-lg hover:bg-slate-50 dark:hover:bg-[#101010]"
                    >
                      PDF
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
            )}
          </section>
        </div>
      </div>

      {/* Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#0A1628] dark:text-white truncate">
                  {previewDoc.fileName}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#A1A1AA]">
                  {previewDoc.folderPath} · {previewDoc.format} · {previewDoc.approvalStatus}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-[#20232B] rounded-lg text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-[#101010] flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(previewDoc)}
                  className="px-3 py-1.5 text-xs font-medium bg-[#0A1628] dark:bg-[#1677FF] text-white dark:text-white rounded-lg flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download {previewDoc.format}
                </button>
                <button
                  type="button"
                  onClick={() => onSetPreviewDoc(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-6 bg-slate-100 dark:bg-black overflow-y-auto flex-1">
              {previewDoc.htmlPreview ? (
                <div
                  id="printable-court-document"
                  className="court-sheet bg-white text-[#111827] max-w-[210mm] mx-auto px-14 py-12 border border-slate-300 shadow-sm text-[15px]"
                  dangerouslySetInnerHTML={{ __html: previewDoc.htmlPreview }}
                />
              ) : (
                <div
                  id="printable-court-document"
                  className="court-sheet bg-white text-[#111827] max-w-[210mm] mx-auto px-14 py-12 border border-slate-300 shadow-sm whitespace-pre-wrap text-[15px]"
                >
                  {previewDoc.textPreview}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
