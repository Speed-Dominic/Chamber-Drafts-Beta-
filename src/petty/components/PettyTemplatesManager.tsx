import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Copy,
  Database,
  Edit3,
  Eye,
  FileUp,
  Lock,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import '../styles.css';
import type { PettyLanguage, PettyTemplate } from '../types';
import { PETTY_ENGLISH_TEMPLATES } from '../templatesEnglish';
import { PETTY_HINDI_TEMPLATES } from '../templatesHindi';
import {
  deletePettyTemplate,
  fetchPettyTemplatesOnly,
  savePettyTemplate,
} from '../pettyApiClient';
import { PettyTemplateEditorModal } from './PettyTemplateEditorModal';
import {
  ChamberBadge,
  ChamberButton,
  ChamberInput,
  EmptyState,
  ModalShell,
  SegmentedTabs,
  StatusNotice,
  SurfaceCard,
} from '../../components/ui/ChamberPrimitives';

interface PettyTemplatesManagerProps {
  readOnly?: boolean;
  onLogAudit?: (
    action: string,
    category: 'Case' | 'Draft' | 'Document' | 'Template' | 'Cloud AI' | 'Security',
    details: string
  ) => Promise<void>;
  onCountChange?: (count: number) => void;
}

export const PettyTemplatesManager: React.FC<PettyTemplatesManagerProps> = ({
  readOnly = false,
  onLogAudit,
  onCountChange,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customTemplates, setCustomTemplates] = useState<PettyTemplate[]>([]);

  const [langFilter, setLangFilter] = useState<'all' | PettyLanguage>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [editorState, setEditorState] = useState<{
    open: boolean;
    template: PettyTemplate | null;
    defaultLang: PettyLanguage;
  }>({ open: false, template: null, defaultLang: 'english' });

  const [previewTpl, setPreviewTpl] = useState<PettyTemplate | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const builtInIds = useMemo(
    () =>
      new Set<string>([
        ...PETTY_ENGLISH_TEMPLATES.map((t) => t.id),
        ...PETTY_HINDI_TEMPLATES.map((t) => t.id),
      ]),
    []
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchPettyTemplatesOnly();
        if (!cancelled) setCustomTemplates(list);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load Petty case templates.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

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

  useEffect(() => {
    onCountChange?.(allTemplates.length);
  }, [allTemplates.length, onCountChange]);

  const hiddenBuiltIns = useMemo(
    () => customTemplates.filter((t) => t.isDeletedOverride && builtInIds.has(t.id)),
    [customTemplates, builtInIds]
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const t of allTemplates) {
      if (langFilter === 'all' || t.language === langFilter) {
        set.add(t.category);
      }
    }
    return ['All', ...Array.from(set)];
  }, [allTemplates, langFilter]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTemplates.filter((t) => {
      if (langFilter !== 'all' && t.language !== langFilter) return false;
      if (categoryFilter !== 'All' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.defaultTitle.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      );
    });
  }, [allTemplates, langFilter, categoryFilter, searchQuery]);

  const handleSaveTemplateItem = async (tpl: PettyTemplate) => {
    const saved = await savePettyTemplate(tpl);
    setCustomTemplates((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
    setEditorState({ open: false, template: null, defaultLang: saved.language });
    if (onLogAudit) {
      await onLogAudit('Saved Petty Case Template', 'Template', saved.name);
    }
  };

  const handleDuplicateTemplate = async (tpl: PettyTemplate) => {
    const copy: PettyTemplate = {
      ...tpl,
      id: `pt-tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: tpl.language === 'hindi' ? `${tpl.name} (प्रतिलिपि)` : `${tpl.name} (Copy)`,
      isCustom: true,
      isDeletedOverride: false,
      updatedAt: new Date().toISOString(),
    };
    const saved = await savePettyTemplate(copy);
    setCustomTemplates((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
    if (onLogAudit) {
      await onLogAudit('Duplicated Petty Case Template', 'Template', saved.name);
    }
  };

  const handleDeleteTemplateItem = async (tpl: PettyTemplate) => {
    if (builtInIds.has(tpl.id)) {
      const hidden = await savePettyTemplate({
        ...tpl,
        isDeletedOverride: true,
        isCustom: true,
      });
      setCustomTemplates((prev) => [hidden, ...prev.filter((x) => x.id !== hidden.id)]);
    } else {
      await deletePettyTemplate(tpl.id);
      setCustomTemplates((prev) => prev.filter((x) => x.id !== tpl.id));
    }
    setConfirmDeleteId(null);
    if (onLogAudit) {
      await onLogAudit('Deleted Petty Case Template', 'Template', tpl.name);
    }
  };

  const handleRestoreHidden = async () => {
    for (const h of hiddenBuiltIns) {
      await deletePettyTemplate(h.id);
    }
    setCustomTemplates((prev) => prev.filter((x) => !x.isDeletedOverride));
  };

  if (loading) {
    return (
      <SurfaceCard padding="lg" className="text-center text-xs text-slate-500 dark:text-slate-400 chamber-stage-enter">
        Loading Petty Case Templates (`petty_templates`)...
      </SurfaceCard>
    );
  }

  return (
    <div className="space-y-4 chamber-stage-enter">
      {/* Header & Isolated Backend Banner */}
      <SurfaceCard padding="sm" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Briefcase className="w-4 h-4 text-[#C59B43] dark:text-[#60A5FA]" />
              <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                Petty Case Templates (Contracts, Agreements, By-Laws, Notices &amp; Deeds)
              </h3>
              <ChamberBadge tone="success">
                <Database className="w-3 h-3" />
                Isolated Store: petty_templates
              </ChamberBadge>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Upload Word (.docx) or PDF (.pdf) files to extract formats, or build custom English (A4) and Hindi (Legal Mangal) Petty templates. Stored strictly in `petty_templates`.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hiddenBuiltIns.length > 0 && !readOnly && (
              <ChamberButton
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleRestoreHidden()}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Hidden ({hiddenBuiltIns.length})</span>
              </ChamberButton>
            )}

            {readOnly ? (
              <ChamberBadge tone="warning" size="md">
                <Lock className="w-3.5 h-3.5" />
                Read-Only for Remote Users
              </ChamberBadge>
            ) : (
              <ChamberButton
                type="button"
                size="sm"
                variant="primary"
                onClick={() =>
                  setEditorState({
                    open: true,
                    template: null,
                    defaultLang: langFilter === 'hindi' ? 'hindi' : 'english',
                  })
                }
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>+ Add / Extract Template (Word / PDF)</span>
              </ChamberButton>
            )}
          </div>
        </div>

        {error && <StatusNotice tone="error">{error}</StatusNotice>}

        {/* Language + Search + Category Filter Bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-[#20232B] space-y-2.5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1 max-w-md">
              <ChamberInput
                inputSize="sm"
                leftIcon={<Search className="w-3.5 h-3.5" />}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search contracts, rent lease, by-laws, notice, किरायानामा..."
              />
            </div>

            <SegmentedTabs<'all' | PettyLanguage>
              value={langFilter}
              onChange={(val) => {
                setLangFilter(val);
                setCategoryFilter('All');
              }}
              size="sm"
              options={[
                { value: 'all', label: 'All Languages' },
                { value: 'english', label: 'English (A4)' },
                { value: 'hindi', label: 'हिंदी (Legal Mangal)' },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-xl text-xs font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white border border-transparent'
                    : 'bg-slate-100 dark:bg-[#101010] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#20232B] hover:bg-slate-200/70 dark:hover:bg-[#16181E]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </SurfaceCard>

      {/* Templates Grid */}
      {filteredTemplates.length === 0 ? (
        <EmptyState
          icon={<Briefcase className="w-6 h-6" />}
          title="No matching Petty templates"
          description="Try switching languages, clearing search text, or adding a new template."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 chamber-stagger">
          {filteredTemplates.map((tpl) => {
            const isHindiTpl = tpl.language === 'hindi';
            const isConfirmingDel = confirmDeleteId === tpl.id;
            const isOverriddenBuiltIn = builtInIds.has(tpl.id) && tpl.isCustom;
            const isPureCustom = !builtInIds.has(tpl.id);
            return (
              <article
                key={tpl.id}
                className={`bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(10,22,40,0.03)] dark:shadow-none chamber-card-interactive ${
                  isHindiTpl ? 'petty-hindi-font' : ''
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[#0A1628] dark:text-white">
                        {tpl.name}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                        {tpl.description || tpl.defaultTitle}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-sans">
                      {isPureCustom && <ChamberBadge tone="success">Custom</ChamberBadge>}
                      {isOverriddenBuiltIn && <ChamberBadge tone="warning">Customized</ChamberBadge>}
                      <ChamberBadge tone="neutral">
                        {isHindiTpl ? 'हिंदी · Legal' : 'English · A4'}
                      </ChamberBadge>
                    </div>
                  </div>

                  {tpl.sourceFormatSummary && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-sans">
                      {tpl.sourceFormatSummary}
                    </p>
                  )}

                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1 font-sans">
                    <span>Category: {tpl.category}</span>
                    <span>Clauses: {tpl.clauses.length}</span>
                    <span>Schedules: {tpl.schedules.length}</span>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 dark:border-[#20232B] flex flex-wrap items-center justify-between gap-2 font-sans">
                  <div className="flex items-center gap-1.5">
                    <ChamberButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setPreviewTpl(tpl)}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </ChamberButton>
                    {!readOnly && (
                      <>
                        <ChamberButton
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setEditorState({
                              open: true,
                              template: tpl,
                              defaultLang: tpl.language,
                            })
                          }
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </ChamberButton>
                        <ChamberButton
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleDuplicateTemplate(tpl)}
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Duplicate</span>
                        </ChamberButton>
                      </>
                    )}
                  </div>

                  {!readOnly && (
                    <div>
                      {isConfirmingDel ? (
                        <div className="flex items-center gap-1.5">
                          <ChamberButton
                            type="button"
                            size="sm"
                            variant="danger"
                            onClick={() => void handleDeleteTemplateItem(tpl)}
                          >
                            Confirm
                          </ChamberButton>
                          <ChamberButton
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </ChamberButton>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(tpl.id)}
                          className="h-8 px-2.5 text-xs font-medium border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl inline-flex items-center gap-1 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{builtInIds.has(tpl.id) ? 'Hide' : 'Delete'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* PREVIEW MODAL */}
      <ModalShell
        open={Boolean(previewTpl)}
        onClose={() => setPreviewTpl(null)}
        title={previewTpl?.name || ''}
        subtitle={
          previewTpl
            ? `${previewTpl.language === 'hindi' ? 'हिंदी · Legal (Mangal)' : 'English · A4'} · ${previewTpl.category}`
            : undefined
        }
        maxWidthClassName="max-w-3xl"
      >
        {previewTpl && (
          <div
            className={`-m-5 p-6 bg-slate-100 dark:bg-[#050505] text-sm ${
              previewTpl.language === 'hindi' ? 'petty-hindi-font' : ''
            }`}
          >
            <div className="bg-white text-slate-900 border border-slate-200 p-7 rounded-lg space-y-4 leading-relaxed shadow-sm">
              <div className="text-center font-bold underline text-base">
                {previewTpl.defaultTitle || previewTpl.name}
              </div>
              {previewTpl.defaultSubTitle && (
                <div className="text-center text-xs font-semibold">
                  {previewTpl.defaultSubTitle}
                </div>
              )}
              {previewTpl.defaultGoverningLaw && (
                <div className="text-center text-xs text-slate-600">
                  {previewTpl.defaultGoverningLaw}
                </div>
              )}
              {previewTpl.partiesIntro && <p>{previewTpl.partiesIntro}</p>}
              {previewTpl.recitals.length > 0 && (
                <div>
                  <div className="font-bold underline mb-1">{previewTpl.recitalsHeading}</div>
                  <ul className="list-disc pl-5 space-y-1">
                    {previewTpl.recitals.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <div className="font-bold underline mb-1">{previewTpl.clausesHeading}</div>
                <ol className="list-decimal pl-5 space-y-1.5">
                  {previewTpl.clauses.map((c, idx) => (
                    <li key={idx}>
                      {c.chapterTitle && (
                        <div className="font-bold mt-2 mb-0.5">{c.chapterTitle}</div>
                      )}
                      {c.heading && <span className="font-semibold">{c.heading}: </span>}
                      <span>{c.text}</span>
                    </li>
                  ))}
                </ol>
              </div>
              {previewTpl.schedules.length > 0 && (
                <div className="space-y-2">
                  {previewTpl.schedules.map((s, idx) => (
                    <div key={idx}>
                      <div className="font-bold">{s.title}</div>
                      <div className="text-xs text-slate-600">
                        Columns: {s.columns.join(' | ')}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {previewTpl.executionNote && (
                <div className="pt-2 border-t border-slate-200">
                  <div className="font-bold mb-1">{previewTpl.executionHeading}</div>
                  <p>{previewTpl.executionNote}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </ModalShell>

      {/* ADD / EXTRACT (WORD & PDF) / EDIT PETTY TEMPLATE MODAL */}
      {editorState.open && (
        <PettyTemplateEditorModal
          initialTemplate={editorState.template}
          defaultLanguage={editorState.defaultLang}
          showStartDrafting={false}
          onClose={() =>
            setEditorState({ open: false, template: null, defaultLang: 'english' })
          }
          onSaveTemplate={handleSaveTemplateItem}
        />
      )}
    </div>
  );
};
