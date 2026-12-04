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
  X,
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
      <div className="bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#1E2533] rounded-xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
        Loading District Court Case Templates (`district_templates`)...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Isolated Backend Banner */}
      <div className="bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#1E2533] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Landmark className="w-4 h-4 text-[#C59B43]" />
              <h3 className="text-sm font-semibold text-[#0A1628] dark:text-slate-100">
                District Court Case Templates (जिला न्यायालय हिंदी प्रारूप)
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50">
                <Database className="w-3 h-3" />
                Isolated Store: district_templates
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Manage Hindi Mangal Legal (8.5&quot; × 14&quot;) templates for Civil, Criminal &amp; Family District Court proceedings. Kept strictly separate from High Court and Petty databases.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hiddenBuiltIns.length > 0 && !readOnly && (
              <button
                type="button"
                onClick={() => void handleRestoreHidden()}
                className="h-9 px-3 text-xs font-medium border border-slate-300 dark:border-[#232B3A] bg-white dark:bg-[#0D1119] text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Hidden ({hiddenBuiltIns.length})</span>
              </button>
            )}

            {readOnly ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-amber-800 dark:text-amber-300">
                <Lock className="w-3.5 h-3.5" />
                Read-Only for Remote Users
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setEditingTpl(createBlankDistrictTemplate())}
                className="h-9 px-3.5 text-xs font-medium bg-[#0A1628] dark:bg-[#C59B43] hover:bg-[#132644] dark:hover:bg-[#D4AE5D] text-white dark:text-black rounded-lg inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ New District Template</span>
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-lg bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Filter Bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-[#161B26] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="खोजें: वाद-पत्र, जमानत, परिवाद, Civil, Criminal..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-slate-300 dark:border-[#232B3A] rounded-lg bg-white dark:bg-[#0D1119] text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {['सभी', ...DISTRICT_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'bg-[#0A1628] dark:bg-[#C59B43] text-white dark:text-black'
                    : 'bg-slate-100 dark:bg-[#0D1119] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#232B3A]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Templates Grid */}
      {filteredTemplates.length === 0 ? (
        <div className="bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#1E2533] rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No District Court templates match your filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredTemplates.map((tpl) => {
            const isConfirmingDel = confirmDeleteId === tpl.id;
            const isOverriddenBuiltIn = builtInIds.has(tpl.id) && tpl.isCustom;
            const isPureCustom = !builtInIds.has(tpl.id);
            return (
              <article
                key={tpl.id}
                className="bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#1E2533] rounded-xl p-4 flex flex-col justify-between gap-3 district-hindi-font"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[#0A1628] dark:text-slate-100">
                        {tpl.name}
                      </h4>
                      {tpl.englishSubtitle && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-sans">
                          {tpl.englishSubtitle}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-sans">
                      {isPureCustom && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/40">
                          Custom
                        </span>
                      )}
                      {isOverriddenBuiltIn && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/35 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900/40">
                          Customized
                        </span>
                      )}
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 dark:bg-[#131926] text-slate-700 dark:text-slate-300">
                        {tpl.category}
                      </span>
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

                <div className="pt-2.5 border-t border-slate-100 dark:border-[#161B26] flex flex-wrap items-center justify-between gap-2 font-sans">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewTpl(tpl)}
                      className="h-8 px-2.5 text-xs font-medium border border-slate-200 dark:border-[#232B3A] bg-white dark:bg-[#0D1119] text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                    {!readOnly && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingTpl({
                              ...tpl,
                              facts: [...tpl.facts],
                              grounds: [...tpl.grounds],
                              prayerClauses: [...tpl.prayerClauses],
                            })
                          }
                          className="h-8 px-2.5 text-xs font-medium border border-slate-200 dark:border-[#232B3A] bg-white dark:bg-[#0D1119] text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateTemplate(tpl)}
                          className="h-8 px-2.5 text-xs font-medium border border-slate-200 dark:border-[#232B3A] bg-white dark:bg-[#0D1119] text-slate-700 dark:text-slate-200 rounded-lg inline-flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Duplicate</span>
                        </button>
                      </>
                    )}
                  </div>

                  {!readOnly && (
                    <div>
                      {isConfirmingDel ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteTemplateItem(tpl)}
                            className="h-8 px-2.5 text-xs font-semibold bg-red-600 text-white rounded-lg"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-8 px-2 text-xs border border-slate-200 dark:border-[#232B3A] rounded-lg"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(tpl.id)}
                          className="h-8 px-2.5 text-xs font-medium border border-red-200 dark:border-red-900/40 text-red-600 dark:text-red-400 rounded-lg inline-flex items-center gap-1"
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
      {previewTpl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#232B3A] rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2533] flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0A1628] dark:text-slate-100 district-hindi-font">
                  {previewTpl.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewTpl.category} · {previewTpl.defaultCaseType}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTpl(null)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-[#232B3A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto bg-slate-50 dark:bg-[#05070A] district-hindi-font text-sm">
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
          </div>
        </div>
      )}

      {/* CREATE / EDIT DISTRICT TEMPLATE MODAL */}
      {editingTpl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTemplateForm}
            className="bg-white dark:bg-[#0B0E14] border border-slate-200 dark:border-[#232B3A] rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#1E2533] flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0A1628] dark:text-slate-100">
                  {editingTpl.name ? `Edit District Template — ${editingTpl.name}` : 'New District Court Template (Hindi)'}
                </h3>
                <p className="text-xs text-slate-500">
                  Native Hindi Devanagari input (Mangal · Legal 8.5&quot;×14&quot;) · Saved in `district_templates`
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTpl(null)}
                className="p-1.5 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 district-hindi-font">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1 font-sans">
                    Template Name (हिंदी नाम) *
                  </label>
                  <HindiField
                    value={editingTpl.name}
                    onChange={(v) => setEditingTpl((p) => (p ? { ...p, name: v } : p))}
                    placeholder="उदा. अस्थायी निषेधाज्ञा आवेदन"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1 font-sans">
                    English Subtitle (Optional)
                  </label>
                  <input
                    type="text"
                    value={editingTpl.englishSubtitle}
                    onChange={(e) =>
                      setEditingTpl((p) => (p ? { ...p, englishSubtitle: e.target.value } : p))
                    }
                    placeholder="e.g., Order 39 Rule 1 & 2 CPC Application"
                    className="w-full px-3 py-2 text-xs font-sans bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1 font-sans">Category</label>
                  <select
                    value={editingTpl.category}
                    onChange={(e) =>
                      setEditingTpl((p) =>
                        p ? { ...p, category: e.target.value as DistrictTemplateCategory } : p
                      )
                    }
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
                  >
                    {DISTRICT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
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
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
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
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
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
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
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
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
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
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
                  />
                </div>
              </div>

              {/* Starter Facts */}
              <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-[#1E2533]">
                <div className="flex items-center justify-between font-sans">
                  <span className="text-xs font-semibold">Starter Facts Paragraphs ({editingTpl.factsHeading})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTpl((p) =>
                        p ? { ...p, facts: [...p.facts, 'यह कि '] } : p
                      )
                    }
                    className="px-2 py-1 text-xs rounded bg-slate-100 dark:bg-[#131926] border border-slate-200 dark:border-[#232B3A]"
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
                      className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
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
              <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-[#1E2533]">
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
                      className="px-2 py-1 text-xs rounded bg-slate-100 dark:bg-[#131926] border border-slate-200 dark:border-[#232B3A]"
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
                        className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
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
              <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-[#1E2533]">
                <div className="flex items-center justify-between font-sans">
                  <span className="text-xs font-semibold">Prayer Intro &amp; Relief Clauses</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingTpl((p) =>
                        p ? { ...p, prayerClauses: [...p.prayerClauses, ''] } : p
                      )
                    }
                    className="px-2 py-1 text-xs rounded bg-slate-100 dark:bg-[#131926] border border-slate-200 dark:border-[#232B3A]"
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
                  className="w-full px-3 py-1.5 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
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
                      className="flex-1 px-3 py-1.5 text-sm bg-white dark:bg-[#0D1119] border border-slate-300 dark:border-[#232B3A] rounded-lg"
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
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#1E2533] flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Stored privately in `district_templates`
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTpl(null)}
                  className="px-3.5 py-2 text-xs border border-slate-300 dark:border-[#232B3A] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !editingTpl.name.trim()}
                  className="px-4 py-2 text-xs font-semibold bg-[#0A1628] dark:bg-[#C59B43] text-white dark:text-black rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save District Template'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
