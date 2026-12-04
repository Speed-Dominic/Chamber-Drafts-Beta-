import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Database,
  Edit3,
  Eye,
  Landmark,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import '../styles.css';
import type { DistrictTemplate, DistrictTemplateCategory } from '../types';
import { DISTRICT_TEMPLATES } from '../templates';
import {
  deleteDistrictTemplate,
  fetchDistrictTemplatesOnly,
  saveDistrictTemplate,
} from '../districtApiClient';
import { HindiField } from './HindiField';
import {
  ChamberBadge,
  ChamberButton,
  ChamberInput,
  ChamberSelect,
  EmptyState,
  ModalShell,
  StatusNotice,
  SurfaceCard,
} from '../../components/ui/ChamberPrimitives';

interface DistrictTemplatesManagerProps {
  readOnly?: boolean;
  onLogAudit?: (
    action: string,
    category: 'Case' | 'Draft' | 'Document' | 'Template' | 'Cloud AI' | 'Security',
    details: string
  ) => Promise<void>;
  onCountChange?: (count: number) => void;
}

const DISTRICT_CATEGORIES: DistrictTemplateCategory[] = [
  'दीवानी (Civil)',
  'दाण्डिक (Criminal)',
  'पारिवारिक / अन्य (Family & Misc)',
  'कस्टम (Custom)',
];

function createBlankDistrictTemplate(): DistrictTemplate {
  return {
    id: `dc-tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    englishSubtitle: '',
    category: 'कस्टम (Custom)',
    supportsCriminalRegime: false,
    defaultCaseType: 'नियमित दीवानी वाद (R.C.S.A.)',
    defaultDraftTitle: '',
    defaultFirstPartyLabel: 'वादी',
    defaultSecondPartyLabel: 'प्रतिवादी',
    defaultStatutoryProvisions: '',
    showCauseTitle: true,
    factsHeading: 'तथ्य',
    facts: ['यह कि [यहाँ प्रथम कंडिका लिखें]।'],
    showGroundsSection: false,
    groundsHeading: 'आधार',
    grounds: [],
    prayerHeading: 'प्रार्थना',
    prayerIntro: 'अतः माननीय न्यायालय से विनम्र प्रार्थना है कि :-',
    prayerClauses: ['[यहाँ प्रार्थित अनुतोष लिखें]।'],
    showVerificationSection: true,
    verificationHeading: 'सत्यापन',
    verificationText:
      'मैं [नाम], उपरोक्त आवेदन/वाद की कंडिका १ से [अंतिम पैरा] तक के तथ्य मेरे निजी ज्ञान एवं अभिलेखों के आधार पर सत्य होना सत्यापित करता हूँ।',
    defaultPartySignatureLabel: 'वादी',
    isCustom: true,
    updatedAt: new Date().toISOString(),
  };
}

export const DistrictTemplatesManager: React.FC<DistrictTemplatesManagerProps> = ({
  readOnly = false,
  onLogAudit,
  onCountChange,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [customTemplates, setCustomTemplates] = useState<DistrictTemplate[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('सभी');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewTpl, setPreviewTpl] = useState<DistrictTemplate | null>(null);
  const [editingTpl, setEditingTpl] = useState<DistrictTemplate | null>(null);
  const [saving, setSaving] = useState(false);

  const builtInIds = useMemo(
    () => new Set<string>(DISTRICT_TEMPLATES.map((t) => t.id)),
    []
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await fetchDistrictTemplatesOnly();
        if (!cancelled) setCustomTemplates(list);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load District Court templates.'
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

  const allTemplates = useMemo<DistrictTemplate[]>(() => {
    const map = new Map<string, DistrictTemplate>();
    for (const t of DISTRICT_TEMPLATES) {
      map.set(t.id, t);
    }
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

  useEffect(() => {
    onCountChange?.(allTemplates.length);
  }, [allTemplates.length, onCountChange]);

  const hiddenBuiltIns = useMemo(
    () => customTemplates.filter((t) => t.isDeletedOverride && builtInIds.has(t.id)),
    [customTemplates, builtInIds]
  );

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTemplates.filter((t) => {
      if (categoryFilter !== 'सभी' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.englishSubtitle.toLowerCase().includes(q) ||
        t.defaultDraftTitle.toLowerCase().includes(q) ||
        t.defaultCaseType.toLowerCase().includes(q)
      );
    });
  }, [allTemplates, categoryFilter, searchQuery]);

  const handleSaveTemplateForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTpl || !editingTpl.name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const payload: DistrictTemplate = {
        ...editingTpl,
        name: editingTpl.name.trim(),
        facts: editingTpl.facts.filter((f) => f.trim().length > 0),
        grounds: editingTpl.showGroundsSection
          ? editingTpl.grounds.filter((g) => g.trim().length > 0)
          : [],
        prayerClauses: editingTpl.prayerClauses.filter((p) => p.trim().length > 0),
        isCustom: true,
        isDeletedOverride: false,
        updatedAt: new Date().toISOString(),
      };
      const saved = await saveDistrictTemplate(payload);
      setCustomTemplates((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
      setEditingTpl(null);
      if (onLogAudit) {
        await onLogAudit('Saved District Court Template', 'Template', saved.name);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save District template.');
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicateTemplate = async (tpl: DistrictTemplate) => {
    const copy: DistrictTemplate = {
      ...tpl,
      id: `dc-tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `${tpl.name} (प्रतिलिपि)`,
      category: tpl.category || 'कस्टम (Custom)',
      isCustom: true,
      isDeletedOverride: false,
      updatedAt: new Date().toISOString(),
    };
    const saved = await saveDistrictTemplate(copy);
    setCustomTemplates((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
    if (onLogAudit) {
      await onLogAudit('Duplicated District Court Template', 'Template', saved.name);
    }
  };

  const handleDeleteTemplateItem = async (tpl: DistrictTemplate) => {
    if (builtInIds.has(tpl.id)) {
      const hidden = await saveDistrictTemplate({
        ...tpl,
        isCustom: true,
        isDeletedOverride: true,
      });
      setCustomTemplates((prev) => [hidden, ...prev.filter((x) => x.id !== hidden.id)]);
    } else {
      await deleteDistrictTemplate(tpl.id);
      setCustomTemplates((prev) => prev.filter((x) => x.id !== tpl.id));
    }
    setConfirmDeleteId(null);
    if (onLogAudit) {
      await onLogAudit('Deleted District Court Template', 'Template', tpl.name);
    }
  };

  const handleRestoreHidden = async () => {
    for (const h of hiddenBuiltIns) {
      await deleteDistrictTemplate(h.id);
    }
    setCustomTemplates((prev) => prev.filter((x) => !x.isDeletedOverride));
  };

  if (loading) {
    return (
      <SurfaceCard padding="lg" className="text-center text-xs text-slate-500 dark:text-slate-400 chamber-stage-enter">
        Loading District Court Case Templates (`district_templates`)...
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
              <Landmark className="w-4 h-4 text-[#C59B43] dark:text-[#60A5FA]" />
              <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                District Court Case Templates (जिला न्यायालय हिंदी प्रारूप)
              </h3>
              <ChamberBadge tone="success">
                <Database className="w-3 h-3" />
                Isolated Store: district_templates
              </ChamberBadge>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Manage Hindi Mangal Legal (8.5&quot; × 14&quot;) templates for Civil, Criminal &amp; Family District Court proceedings. Kept strictly separate from High Court and Petty databases.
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
                onClick={() => setEditingTpl(createBlankDistrictTemplate())}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ New District Template</span>
              </ChamberButton>
            )}
          </div>
        </div>

        {error && <StatusNotice tone="error">{error}</StatusNotice>}

        {/* Filter Bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-[#20232B] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex-1 max-w-md">
            <ChamberInput
              inputSize="sm"
              leftIcon={<Search className="w-3.5 h-3.5" />}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="खोजें: वाद-पत्र, जमानत, परिवाद, Civil, Criminal..."
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['सभी', ...DISTRICT_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors ${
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
          icon={<Landmark className="w-6 h-6" />}
          title="No matching District Court templates"
          description="Try clearing the search query or selecting another category filter."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 chamber-stagger">
          {filteredTemplates.map((tpl) => {
            const isConfirmingDel = confirmDeleteId === tpl.id;
            const isOverriddenBuiltIn = builtInIds.has(tpl.id) && tpl.isCustom;
            const isPureCustom = !builtInIds.has(tpl.id);
            return (
              <article
                key={tpl.id}
                className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl p-4 flex flex-col justify-between gap-3 district-hindi-font shadow-[0_1px_2px_rgba(10,22,40,0.03)] dark:shadow-none chamber-card-interactive"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[#0A1628] dark:text-white">
                        {tpl.name}
                      </h4>
                      {tpl.englishSubtitle && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                          {tpl.englishSubtitle}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-sans">
                      {isPureCustom && <ChamberBadge tone="success">Custom</ChamberBadge>}
                      {isOverriddenBuiltIn && <ChamberBadge tone="warning">Customized</ChamberBadge>}
                      <ChamberBadge tone="neutral">{tpl.category}</ChamberBadge>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">
                    {tpl.defaultDraftTitle || tpl.defaultCaseType}
                  </p>

                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1 pt-1">
                    <span>प्रकरण: {tpl.defaultCaseType}</span>
                    <span>पक्षकार: {tpl.defaultFirstPartyLabel} / {tpl.defaultSecondPartyLabel}</span>
                    <span>
                      कंडिकाएँ: {tpl.facts.length} तथ्य · {tpl.prayerClauses.length} प्रार्थना
                    </span>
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
                            setEditingTpl({
                              ...tpl,
                              facts: [...tpl.facts],
                              grounds: [...tpl.grounds],
                              prayerClauses: [...tpl.prayerClauses],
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
                            Confirm Delete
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
        subtitle={previewTpl ? `${previewTpl.category} · ${previewTpl.defaultCaseType}` : undefined}
        maxWidthClassName="max-w-3xl"
      >
        {previewTpl && (
          <div className="-m-5 p-6 bg-slate-100 dark:bg-[#050505] district-hindi-font text-sm">
            <div className="bg-white text-slate-900 border border-slate-200 p-7 rounded-lg space-y-4 leading-relaxed shadow-sm">
              <div className="text-center font-bold underline text-base">
                {previewTpl.defaultDraftTitle || previewTpl.name}
              </div>
              {previewTpl.defaultStatutoryProvisions && (
                <div className="text-center text-xs font-semibold">
                  {previewTpl.defaultStatutoryProvisions}
                </div>
              )}
              {previewTpl.showCauseTitle && (
                <div className="border-y border-slate-200 py-2 text-xs flex justify-between">
                  <span>[प्रथम पक्ष — {previewTpl.defaultFirstPartyLabel}]</span>
                  <span className="font-bold">बनाम</span>
                  <span>[द्वितीय पक्ष — {previewTpl.defaultSecondPartyLabel}]</span>
                </div>
              )}
              <div>
                <div className="font-bold underline mb-1">{previewTpl.factsHeading} :-</div>
                <ol className="list-decimal pl-5 space-y-1">
                  {previewTpl.facts.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ol>
              </div>
              {previewTpl.showGroundsSection && previewTpl.grounds.length > 0 && (
                <div>
                  <div className="font-bold underline mb-1">{previewTpl.groundsHeading} :-</div>
                  <ol className="list-decimal pl-5 space-y-1">
                    {previewTpl.grounds.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ol>
                </div>
              )}
              <div>
                <div className="font-bold underline mb-1">{previewTpl.prayerHeading} :-</div>
                {previewTpl.prayerIntro && <p className="mb-1">{previewTpl.prayerIntro}</p>}
                <ol className="list-decimal pl-5 space-y-1">
                  {previewTpl.prayerClauses.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ol>
              </div>
              {previewTpl.showVerificationSection && (
                <div>
                  <div className="font-bold underline mb-1">{previewTpl.verificationHeading} :-</div>
                  <p>{previewTpl.verificationText}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </ModalShell>

      {/* CREATE / EDIT DISTRICT TEMPLATE MODAL */}
      <ModalShell
        open={Boolean(editingTpl)}
        onClose={() => setEditingTpl(null)}
        title={
          editingTpl?.name
            ? `Edit District Template — ${editingTpl.name}`
            : 'New District Court Template (Hindi)'
        }
        subtitle='Native Hindi Devanagari input (Mangal · Legal 8.5"×14") · Saved in `district_templates`'
        maxWidthClassName="max-w-3xl"
      >
        {editingTpl && (
          <form onSubmit={handleSaveTemplateForm} className="space-y-4 district-hindi-font">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-slate-300">
                  Template Name (हिंदी नाम) *
                </label>
                <HindiField
                  value={editingTpl.name}
                  onChange={(v) => setEditingTpl((p) => (p ? { ...p, name: v } : p))}
                  placeholder="उदा. अस्थायी निषेधाज्ञा आवेदन"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-slate-300">
                  English Subtitle (Optional)
                </label>
                <ChamberInput
                  inputSize="sm"
                  type="text"
                  value={editingTpl.englishSubtitle}
                  onChange={(e) =>
                    setEditingTpl((p) => (p ? { ...p, englishSubtitle: e.target.value } : p))
                  }
                  placeholder="e.g., Order 39 Rule 1 & 2 CPC Application"
                  className="font-sans"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-slate-300">Category</label>
                <ChamberSelect
                  selectSize="sm"
                  value={editingTpl.category}
                  onChange={(e) =>
                    setEditingTpl((p) =>
                      p ? { ...p, category: e.target.value as DistrictTemplateCategory } : p
                    )
                  }
                >
                  {DISTRICT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </ChamberSelect>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-slate-300">
                  Default Case Type
                </label>
                <HindiField
                  value={editingTpl.defaultCaseType}
                  onChange={(v) =>
                    setEditingTpl((p) => (p ? { ...p, defaultCaseType: v } : p))
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-slate-300">
                  Default Draft Heading
                </label>
                <HindiField
                  value={editingTpl.defaultDraftTitle}
                  onChange={(v) =>
                    setEditingTpl((p) => (p ? { ...p, defaultDraftTitle: v } : p))
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-slate-300">
                  Default Statutory Provisions
                </label>
                <HindiField
                  value={editingTpl.defaultStatutoryProvisions}
                  onChange={(v) =>
                    setEditingTpl((p) => (p ? { ...p, defaultStatutoryProvisions: v } : p))
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-slate-300">
                  First Party Role Label
                </label>
                <HindiField
                  value={editingTpl.defaultFirstPartyLabel}
                  onChange={(v) =>
                    setEditingTpl((p) => (p ? { ...p, defaultFirstPartyLabel: v } : p))
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-slate-300">
                  Second Party Role Label
                </label>
                <HindiField
                  value={editingTpl.defaultSecondPartyLabel}
                  onChange={(v) =>
                    setEditingTpl((p) => (p ? { ...p, defaultSecondPartyLabel: v } : p))
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                />
              </div>
            </div>

            {/* Starter Facts */}
            <div className="space-y-2 p-3 rounded-xl bg-slate-50/70 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B]">
              <div className="flex items-center justify-between font-sans">
                <span className="text-xs font-semibold">Starter Facts Paragraphs ({editingTpl.factsHeading})</span>
                <ChamberButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEditingTpl((p) =>
                      p ? { ...p, facts: [...p.facts, 'यह कि '] } : p
                    )
                  }
                >
                  + Add Fact
                </ChamberButton>
              </div>
              {editingTpl.facts.map((fact, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <HindiField
                    multiline
                    rows={2}
                    value={fact}
                    onChange={(v) =>
                      setEditingTpl((p) =>
                        p
                          ? {
                              ...p,
                              facts: p.facts.map((x, i) => (i === idx ? v : x)),
                            }
                          : p
                      )
                    }
                    className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#101010] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                  />
                  {editingTpl.facts.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTpl((p) =>
                          p
                            ? { ...p, facts: p.facts.filter((_, i) => i !== idx) }
                            : p
                        )
                      }
                      className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Grounds Toggle & List */}
            <div className="space-y-2 p-3 rounded-xl bg-slate-50/70 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B]">
              <div className="flex items-center justify-between font-sans">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingTpl.showGroundsSection}
                    onChange={(e) =>
                      setEditingTpl((p) =>
                        p ? { ...p, showGroundsSection: e.target.checked } : p
                      )
                    }
                  />
                  <span>Include Grounds Section ({editingTpl.groundsHeading})</span>
                </label>
                {editingTpl.showGroundsSection && (
                  <ChamberButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      setEditingTpl((p) =>
                        p ? { ...p, grounds: [...p.grounds, 'यह कि '] } : p
                      )
                    }
                  >
                    + Add Ground
                  </ChamberButton>
                )}
              </div>
              {editingTpl.showGroundsSection &&
                editingTpl.grounds.map((g, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <HindiField
                      multiline
                      rows={2}
                      value={g}
                      onChange={(v) =>
                        setEditingTpl((p) =>
                          p
                            ? {
                                ...p,
                                grounds: p.grounds.map((x, i) => (i === idx ? v : x)),
                              }
                            : p
                        )
                      }
                      className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#101010] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTpl((p) =>
                          p
                            ? { ...p, grounds: p.grounds.filter((_, i) => i !== idx) }
                            : p
                        )
                      }
                      className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
            </div>

            {/* Starter Prayer Clauses */}
            <div className="space-y-2 p-3 rounded-xl bg-slate-50/70 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B]">
              <div className="flex items-center justify-between font-sans">
                <span className="text-xs font-semibold">Prayer Intro &amp; Relief Clauses</span>
                <ChamberButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setEditingTpl((p) =>
                      p ? { ...p, prayerClauses: [...p.prayerClauses, ''] } : p
                    )
                  }
                >
                  + Add Prayer Clause
                </ChamberButton>
              </div>
              <HindiField
                value={editingTpl.prayerIntro}
                onChange={(v) =>
                  setEditingTpl((p) => (p ? { ...p, prayerIntro: v } : p))
                }
                placeholder="प्रार्थना भूमिका"
                className="w-full px-3 py-1.5 text-sm bg-white dark:bg-[#101010] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
              />
              {editingTpl.prayerClauses.map((pr, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <HindiField
                    multiline
                    rows={2}
                    value={pr}
                    onChange={(v) =>
                      setEditingTpl((p) =>
                        p
                          ? {
                              ...p,
                              prayerClauses: p.prayerClauses.map((x, i) =>
                                i === idx ? v : x
                              ),
                            }
                          : p
                      )
                    }
                    className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#101010] border border-slate-300 dark:border-[#20232B] rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-[#C59B43] dark:focus:border-[#1677FF]"
                  />
                  {editingTpl.prayerClauses.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTpl((p) =>
                          p
                            ? {
                                ...p,
                                prayerClauses: p.prayerClauses.filter((_, i) => i !== idx),
                              }
                            : p
                        )
                      }
                      className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-[#20232B] flex items-center justify-between font-sans">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Stored privately in `district_templates`
              </span>
              <div className="flex items-center gap-2">
                <ChamberButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setEditingTpl(null)}
                >
                  Cancel
                </ChamberButton>
                <ChamberButton
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={saving || !editingTpl.name.trim()}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save District Template'}</span>
                </ChamberButton>
              </div>
            </div>
          </form>
        )}
      </ModalShell>
    </div>
  );
};
