import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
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
      <SurfaceCard padding="lg" className="text-center text-xs text-slate-500 dark:text-[#A1A1AA]">
        Loading District Court Case Templates (district_templates)...
      </SurfaceCard>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Isolated Backend Card */}
      <SurfaceCard padding="md" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Landmark className="w-4 h-4 text-[#F59E0B] shrink-0" />
              <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                District Court Case Templates (जिला न्यायालय हिंदी प्रारूप)
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-1">
              Hindi Mangal Legal (8.5&quot; × 14&quot;) templates for Civil, Criminal &amp; Family District Court proceedings · Store:{' '}
              <span className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                district_templates
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hiddenBuiltIns.length > 0 && !readOnly && (
              <ChamberButton
                variant="secondary"
                size="sm"
                onClick={() => void handleRestoreHidden()}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Hidden ({hiddenBuiltIns.length})</span>
              </ChamberButton>
            )}

            {readOnly ? (
              <ChamberBadge tone="amber" size="md">
                <Lock className="w-3.5 h-3.5" />
                Read-Only for Remote Users
              </ChamberBadge>
            ) : (
              <ChamberButton
                variant="primary"
                size="sm"
                onClick={() => setEditingTpl(createBlankDistrictTemplate())}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New District Template</span>
              </ChamberButton>
            )}
          </div>
        </div>

        {error && <StatusNotice tone="error" message={error} />}

        {/* Filter Bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-[#20232B] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <ChamberInput
            type="text"
            inputSize="sm"
            leftIcon={<Search className="w-3.5 h-3.5" />}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="खोजें: वाद-पत्र, जमानत, परिवाद, Civil, Criminal..."
            containerClassName="flex-1 max-w-md"
            className="bg-slate-50 dark:bg-[#0B0B0B]"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            {['सभी', ...DISTRICT_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-[#0A1628] dark:bg-[#1677FF] text-white'
                    : 'bg-slate-100 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border border-slate-200 dark:border-[#20232B] hover:text-[#0A1628] dark:hover:text-white'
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
        <SurfaceCard padding="none">
          <EmptyState
            icon={Landmark}
            title="No District Court Templates Found"
            description="No District Court templates match your filter."
            compact
          />
        </SurfaceCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredTemplates.map((tpl) => {
            const isConfirmingDel = confirmDeleteId === tpl.id;
            const isOverriddenBuiltIn = builtInIds.has(tpl.id) && tpl.isCustom;
            const isPureCustom = !builtInIds.has(tpl.id);
            return (
              <article
                key={tpl.id}
                className="bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] hover:border-amber-300/80 dark:hover:border-[#F59E0B]/40 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3 district-hindi-font transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-[#0A1628] dark:text-white">
                      {tpl.name}
                    </h4>
                    <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] font-sans flex flex-wrap items-center gap-x-2 mt-0.5">
                      <span>{tpl.category}</span>
                      {tpl.englishSubtitle && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{tpl.englishSubtitle}</span>
                        </>
                      )}
                      {isPureCustom && <ChamberBadge tone="green">Custom</ChamberBadge>}
                      {isOverriddenBuiltIn && <ChamberBadge tone="amber">Customized</ChamberBadge>}
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-[#A1A1AA] line-clamp-2">
                    {tpl.defaultDraftTitle || tpl.defaultCaseType}
                  </p>

                  <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] flex flex-wrap gap-x-3 gap-y-1 pt-1 tabular-nums">
                    <span>प्रकरण: {tpl.defaultCaseType}</span>
                    <span aria-hidden="true">·</span>
                    <span>पक्षकार: {tpl.defaultFirstPartyLabel} / {tpl.defaultSecondPartyLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      कंडिकाएँ: {tpl.facts.length} तथ्य · {tpl.prayerClauses.length} प्रार्थना
                    </span>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-100 dark:border-[#20232B] flex flex-wrap items-center justify-between gap-2 font-sans">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ChamberButton
                      variant="secondary"
                      size="sm"
                      onClick={() => setPreviewTpl(tpl)}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </ChamberButton>
                    {!readOnly && (
                      <>
                        <ChamberButton
                          variant="secondary"
                          size="sm"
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
                          variant="secondary"
                          size="sm"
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
                            variant="danger"
                            size="sm"
                            onClick={() => void handleDeleteTemplateItem(tpl)}
                          >
                            Confirm Delete
                          </ChamberButton>
                          <ChamberButton
                            variant="secondary"
                            size="sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </ChamberButton>
                        </div>
                      ) : (
                        <ChamberButton
                          variant="secondary"
                          size="sm"
                          onClick={() => setConfirmDeleteId(tpl.id)}
                          className="border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{builtInIds.has(tpl.id) ? 'Hide' : 'Delete'}</span>
                        </ChamberButton>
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
        title={previewTpl?.name || 'Template Preview'}
        subtitle={
          previewTpl ? `${previewTpl.category} · ${previewTpl.defaultCaseType}` : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          <ChamberButton variant="secondary" size="sm" onClick={() => setPreviewTpl(null)}>
            Close
          </ChamberButton>
        }
      >
        {previewTpl && (
          <div className="district-hindi-font text-sm">
            <div className="bg-white text-slate-900 border border-slate-200 p-7 rounded-lg space-y-4 leading-relaxed">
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
        subtitle='Native Hindi Devanagari input (Mangal · Legal 8.5"×14") · Saved in district_templates'
        maxWidthClass="max-w-3xl"
        footer={
          editingTpl ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                Stored privately in <span className="font-mono-tabular">district_templates</span>
              </span>
              <div className="flex items-center gap-2">
                <ChamberButton variant="secondary" size="sm" onClick={() => setEditingTpl(null)}>
                  Cancel
                </ChamberButton>
                <ChamberButton
                  type="submit"
                  form="district-template-editor-form"
                  variant="primary"
                  size="sm"
                  disabled={saving || !editingTpl.name.trim()}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save District Template'}</span>
                </ChamberButton>
              </div>
            </div>
          ) : undefined
        }
      >
        {editingTpl && (
          <form
            id="district-template-editor-form"
            onSubmit={handleSaveTemplateForm}
            className="space-y-4 district-hindi-font"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-[#A1A1AA]">
                  Template Name (हिंदी नाम) *
                </label>
                <HindiField
                  value={editingTpl.name}
                  onChange={(v) => setEditingTpl((p) => (p ? { ...p, name: v } : p))}
                  placeholder="उदा. अस्थायी निषेधाज्ञा आवेदन"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white border border-slate-300 dark:border-[#20232B] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-[#A1A1AA]">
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
                <label className="block text-xs font-medium mb-1 font-sans text-slate-700 dark:text-[#A1A1AA]">
                  Category
                </label>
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
                  <label className="block text-xs font-medium mb-1 font-sans">
                    Default Case Type
                  </label>
                  <HindiField
                    value={editingTpl.defaultCaseType}
                    onChange={(v) =>
                      setEditingTpl((p) => (p ? { ...p, defaultCaseType: v } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1 font-sans">
                    Default Draft Heading
                  </label>
                  <HindiField
                    value={editingTpl.defaultDraftTitle}
                    onChange={(v) =>
                      setEditingTpl((p) => (p ? { ...p, defaultDraftTitle: v } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1 font-sans">
                    Default Statutory Provisions
                  </label>
                  <HindiField
                    value={editingTpl.defaultStatutoryProvisions}
                    onChange={(v) =>
                      setEditingTpl((p) => (p ? { ...p, defaultStatutoryProvisions: v } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1 font-sans">
                    First Party Role Label
                  </label>
                  <HindiField
                    value={editingTpl.defaultFirstPartyLabel}
                    onChange={(v) =>
                      setEditingTpl((p) => (p ? { ...p, defaultFirstPartyLabel: v } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1 font-sans">
                    Second Party Role Label
                  </label>
                  <HindiField
                    value={editingTpl.defaultSecondPartyLabel}
                    onChange={(v) =>
                      setEditingTpl((p) => (p ? { ...p, defaultSecondPartyLabel: v } : p))
                    }
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
                  />
                </div>
              </div>

              {/* Starter Facts */}
              <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-[#20232B]">
                <div className="flex items-center justify-between font-sans">
                  <span className="text-xs font-semibold">Starter Facts Paragraphs ({editingTpl.factsHeading})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTpl((p) =>
                        p ? { ...p, facts: [...p.facts, 'यह कि '] } : p
                      )
                    }
                    className="px-2 py-1 text-xs rounded bg-slate-100 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B]"
                  >
                    + Add Fact
                  </button>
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
                      className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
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
                        className="p-1.5 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Grounds Toggle & List */}
              <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-[#20232B]">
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
                    <button
                      type="button"
                      onClick={() =>
                        setEditingTpl((p) =>
                          p ? { ...p, grounds: [...p.grounds, 'यह कि '] } : p
                        )
                      }
                      className="px-2 py-1 text-xs rounded bg-slate-100 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B]"
                    >
                      + Add Ground
                    </button>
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
                        className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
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
                        className="p-1.5 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
              </div>

              {/* Starter Prayer Clauses */}
              <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-[#20232B]">
                <div className="flex items-center justify-between font-sans">
                  <span className="text-xs font-semibold">Prayer Intro &amp; Relief Clauses</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTpl((p) =>
                        p ? { ...p, prayerClauses: [...p.prayerClauses, ''] } : p
                      )
                    }
                    className="px-2 py-1 text-xs rounded bg-slate-100 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B]"
                  >
                    + Add Prayer Clause
                  </button>
                </div>
                <HindiField
                  value={editingTpl.prayerIntro}
                  onChange={(v) =>
                    setEditingTpl((p) => (p ? { ...p, prayerIntro: v } : p))
                  }
                  placeholder="प्रार्थना भूमिका"
                  className="w-full px-3 py-1.5 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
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
                      className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#0B0B0B] border border-slate-300 dark:border-[#20232B] rounded-lg"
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
                        className="p-1.5 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
          </form>
        )}
      </ModalShell>
    </div>
  );
};
