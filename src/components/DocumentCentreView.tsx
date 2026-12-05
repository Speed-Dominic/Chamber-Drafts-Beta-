import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  CopyPlus,
  Download,
  Eye,
  FileCheck2,
  FileCode2,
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
  arrayBufferToBase64,
  base64ToUint8Array,
  generateDocxFromDraft,
  generatePdfFromDraft,
  triggerDownloadBytes,
} from '../services/documentEngine';
import {
  AccentStatCard,
  CHAMBER_DURATION,
  CHAMBER_EASE,
  ChamberBadge,
  ChamberButton,
  ChamberHeroBanner,
  ChamberInput,
  EmptyState,
  SegmentedTabs,
  SurfaceCard,
} from './ui/ChamberPrimitives';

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
  const [searchQuery, setSearchQuery] = useState('');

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

  const docxOdtCount = useMemo(
    () => documents.filter((d) => d.format === 'DOCX' || d.format === 'ODT').length,
    [documents]
  );
  const pdfCount = useMemo(
    () => documents.filter((d) => d.format === 'PDF').length,
    [documents]
  );
  const approvedDraftsCount = useMemo(
    () => drafts.filter((d) => d.approvalStatus === 'Advocate Approved').length,
    [drafts]
  );

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((d) => {
      if (selectedFolder !== 'ALL' && d.folderPath !== selectedFolder) return false;
      if (formatFilter !== 'ALL' && d.format !== formatFilter) return false;
      if (
        q &&
        !d.fileName.toLowerCase().includes(q) &&
        !d.matterTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [documents, selectedFolder, formatFilter, searchQuery]);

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

  return (
    <div className="space-y-6">
      <ChamberHeroBanner
        compact
        icon={FolderOpen}
        title="Document Centre & Matter-Wise Folders"
        subtitle="All saved drafts, Microsoft Word (.docx), OpenDocument (.odt), and offline PDF filings organized privately per matter."
        contextChips={
          <>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-sans tabular-nums">
              {folders.length} matter folders
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-sans tabular-nums">
              {documents.length} exported documents
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 dark:bg-[#0B0B0B]/85 border border-white/20 dark:border-[#20232B] font-sans tabular-nums">
              {drafts.length} saved drafts
            </span>
          </>
        }
      />

      {/* Metric Summary Cards */}
      <section aria-label="Document Centre Summary" className="chamber-stagger grid grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
        <AccentStatCard
          tone="blue"
          icon={FolderOpen}
          label="Total Documents"
          value={documents.length}
          delta={`${folders.length} folders`}
          active={formatFilter === 'ALL'}
          onClick={() => setFormatFilter('ALL')}
        />
        <AccentStatCard
          tone="purple"
          icon={FileCode2}
          label="Word & ODT Filings"
          value={docxOdtCount}
          delta="Editable"
          active={formatFilter === 'DOCX'}
          onClick={() => setFormatFilter((prev) => (prev === 'DOCX' ? 'ALL' : 'DOCX'))}
        />
        <AccentStatCard
          tone="amber"
          icon={FileText}
          label="PDF Court Copies"
          value={pdfCount}
          delta="Print-ready"
          active={formatFilter === 'PDF'}
          onClick={() => setFormatFilter((prev) => (prev === 'PDF' ? 'ALL' : 'PDF'))}
        />
        <AccentStatCard
          tone="green"
          icon={FileCheck2}
          label="Approved Drafts"
          value={approvedDraftsCount}
          delta={`${drafts.length} total`}
        />
      </section>

      {/* Search & Format Filter Strip */}
      <SurfaceCard padding="sm" className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <ChamberInput
          inputSize="sm"
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search files or matters..."
          leftIcon={<Search className="w-3.5 h-3.5" />}
          containerClassName="w-full md:w-72"
        />

        <SegmentedTabs<'ALL' | 'DOCX' | 'ODT' | 'PDF'>
          value={formatFilter}
          onChange={setFormatFilter}
          items={[
            { id: 'ALL', label: 'All Formats', count: documents.length },
            { id: 'DOCX', label: 'DOCX' },
            { id: 'ODT', label: 'ODT' },
            { id: 'PDF', label: 'PDF', count: pdfCount },
          ]}
        />
      </SurfaceCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Matter Folders Sidebar (4 cols) */}
        <SurfaceCard padding="none" className="lg:col-span-4 divide-y divide-slate-100 dark:divide-[#20232B]/70 overflow-hidden">
          <div className="px-5 py-3.5 font-semibold text-sm text-[#0A1628] dark:text-white bg-slate-50/70 dark:bg-[#0B0B0B]">
            Matter-Wise Local Folders
          </div>
          <button
            type="button"
            onClick={() => setSelectedFolder('ALL')}
            className={`w-full px-5 py-3 text-left flex items-center justify-between text-xs transition-colors ${
              selectedFolder === 'ALL'
                ? 'bg-blue-50/80 dark:bg-[#1677FF]/12 font-semibold text-[#0A1628] dark:text-white border-l-2 border-[#0A1628] dark:border-[#1677FF]'
                : 'text-slate-700 dark:text-[#A1A1AA] hover:bg-slate-50/70 dark:hover:bg-[#101010]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Folder className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA]" />
              All Matter Folders
            </span>
            <ChamberBadge tone="neutral" size="sm">{documents.length}</ChamberBadge>
          </button>
          {folders.map((folder) => (
            <button
              key={folder.folderPath}
              type="button"
              onClick={() => setSelectedFolder(folder.folderPath)}
              className={`w-full px-5 py-3 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                selectedFolder === folder.folderPath
                  ? 'bg-blue-50/80 dark:bg-[#1677FF]/12 font-semibold text-[#0A1628] dark:text-white border-l-2 border-[#0A1628] dark:border-[#1677FF]'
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
              <ChamberBadge tone="neutral" size="sm">{folder.count}</ChamberBadge>
            </button>
          ))}
        </SurfaceCard>

        {/* Generated Files + Saved Drafts (8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Generated DOCX / PDF Table */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                Generated Court Documents ({filteredDocs.length})
              </h3>
              <span className="text-xs text-slate-500 dark:text-[#A1A1AA]">Offline DOCX &amp; PDF Vault</span>
            </div>

            {filteredDocs.length === 0 ? (
              <EmptyState
                compact
                icon={FolderOpen}
                title="No matching documents"
                description="No documents match the current folder or format filter. Export a draft below or from Drafting Studio."
              />
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                {filteredDocs.map((doc) => {
                  const isProtected = Boolean(doc.isProtectedExisting || doc.canEdit === false);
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
                          <ChamberBadge tone={doc.format === 'PDF' ? 'amber' : 'blue'} size="sm">
                            {doc.format}
                          </ChamberBadge>
                          {isRemoteNonAdmin && isProtected && (
                            <ChamberBadge tone="warning" size="sm">
                              <Lock className="w-2.5 h-2.5" />
                              Existing · Read-Only
                            </ChamberBadge>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-1 pl-6">
                          <span className="font-mono-tabular">
                            {(doc.fileSizeBytes / 1024).toFixed(1)} KB
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={
                              doc.approvalStatus === 'Advocate Approved'
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : 'text-amber-700 dark:text-amber-400 font-medium'
                            }
                          >
                            {doc.approvalStatus}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono-tabular break-all">{doc.folderPath}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pl-6">
                        {onCopyDocumentAsDraft && (
                          <ChamberButton
                            variant="secondary"
                            size="sm"
                            disabled={copyingId === doc.id}
                            onClick={() => void handleCopyDocAsNewDraft(doc)}
                            className="border-[#B4882E]/50 dark:border-[#1677FF]/40 text-[#8A6114] dark:text-[#60A5FA]"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                            <span>Create New Draft from Existing Document</span>
                          </ChamberButton>
                        )}
                        <ChamberButton variant="secondary" size="sm" onClick={() => handlePreview(doc)}>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </ChamberButton>
                        <ChamberButton variant="primary" size="sm" onClick={() => handleDownload(doc)}>
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </ChamberButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SurfaceCard>

          {/* Saved Drafts Ready for Review / Export */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScrollText className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA]" />
                <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                  Saved Matter Drafts ({drafts.length})
                </h3>
              </div>
              <span className="text-xs text-slate-500 dark:text-[#A1A1AA] font-sans tabular-nums">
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
                  const canEditThisDraft =
                    draft.canEdit !== false && !(isRemoteNonAdmin && draft.isProtectedExisting);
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
                            <ChamberBadge tone="warning" size="sm">
                              <Lock className="w-2.5 h-2.5" />
                              Existing · Read-Only
                            </ChamberBadge>
                          ) : draft.origin === 'copied' ? (
                            <ChamberBadge tone="success" size="sm">
                              Editable Copy
                            </ChamberBadge>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{draft.proceedingName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-sans tabular-nums">v{draft.version}</span>
                          <span aria-hidden="true">·</span>
                          <ChamberBadge
                            tone={draft.approvalStatus === 'Advocate Approved' ? 'success' : 'warning'}
                            size="sm"
                          >
                            {draft.approvalStatus}
                          </ChamberBadge>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {onCopyDraft && (
                          <ChamberButton
                            variant="secondary"
                            size="sm"
                            disabled={copyingId === draft.id}
                            onClick={() => void handleCopyExistingDraft(draft)}
                            className="border-[#B4882E]/50 dark:border-[#1677FF]/40 text-[#8A6114] dark:text-[#60A5FA]"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                            <span>Create New Draft from Existing Document</span>
                          </ChamberButton>
                        )}
                        {canEditThisDraft && draft.approvalStatus !== 'Advocate Approved' && (
                          <ChamberButton
                            variant="secondary"
                            size="sm"
                            onClick={() => handleApproveDraftFromCentre(draft)}
                            className="border-emerald-300 dark:border-[#16A34A]/40 text-emerald-800 dark:text-emerald-300"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </ChamberButton>
                        )}
                        <ChamberButton
                          variant="secondary"
                          size="sm"
                          onClick={() => onOpenCaseInStudio(draft.matterId, draft.id)}
                        >
                          {canEditThisDraft ? 'Edit Draft' : 'View Read-Only'}
                        </ChamberButton>
                        <ChamberButton
                          variant="primary"
                          size="sm"
                          onClick={() => handleQuickExportFromDraft(draft, 'DOCX')}
                        >
                          {draft.clonedArchiveBase64
                            ? draft.clonedArchiveFormat === 'odt'
                              ? 'ODT (Exact)'
                              : 'DOCX (Exact)'
                            : 'DOCX'}
                        </ChamberButton>
                        <ChamberButton
                          variant="secondary"
                          size="sm"
                          onClick={() => handleQuickExportFromDraft(draft, 'PDF')}
                        >
                          PDF
                        </ChamberButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SurfaceCard>
        </div>
      </div>

      {/* Document Preview Modal (Preserves White Judicial A4 Paper) */}
      <AnimatePresence>
        {previewDoc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
            className="fixed inset-0 z-50 bg-slate-950/65 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={previewDoc.fileName}
            onClick={(e) => {
              if (e.target === e.currentTarget) onSetPreviewDoc(null);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
              className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#7DD3FC]/25 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[#0A1628] dark:text-white truncate">
                    {previewDoc.fileName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#A1A1AA] truncate">
                    {previewDoc.folderPath} · {previewDoc.format} · {previewDoc.approvalStatus}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <ChamberButton variant="secondary" size="sm" onClick={() => window.print()}>
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </ChamberButton>
                  <ChamberButton variant="primary" size="sm" onClick={() => handleDownload(previewDoc)}>
                    <Download className="w-3.5 h-3.5" />
                    <span>Download {previewDoc.format}</span>
                  </ChamberButton>
                  <button
                    type="button"
                    onClick={() => onSetPreviewDoc(null)}
                    aria-label="Close document preview"
                    className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#101010] rounded-xl active:scale-95 transition-all"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-6 bg-slate-100 dark:bg-[#050505] overflow-y-auto flex-1">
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
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
