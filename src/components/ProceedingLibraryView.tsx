import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FolderPlus,
  Gavel,
  Layers,
  Plus,
  Scale,
  Search,
} from 'lucide-react';
import { ProceedingCategory, ProceedingTypeItem, StatutoryRegime } from '../types/legal';
import { MADHYA_PRADESH_COURTS } from '../data/seedData';
import {
  AccentStatCard,
  ChamberButton,
  ChamberHeroBanner,
  ChamberInput,
  ChamberSelect,
  EmptyState,
  SurfaceCard,
} from './ui/ChamberPrimitives';

interface ProceedingLibraryViewProps {
  proceedings: ProceedingCategory[];
  readOnly?: boolean;
  onSaveProceedings: (updated: ProceedingCategory[]) => Promise<void>;
  onStartProceedingDraft: (proceedingTypeId: string) => void;
  onLogAudit: (
    action: string,
    category: 'Case' | 'Draft' | 'Document' | 'Template' | 'Cloud AI' | 'Security',
    details: string
  ) => Promise<void>;
}

const REGIME_OPTIONS: StatutoryRegime[] = [
  'BNS / BNSS / BSA (New Criminal Laws, w.e.f. 01.07.2024)',
  'IPC / CrPC / Indian Evidence Act (Pre-01.07.2024 / Savings Sec. 531 BNSS)',
  'Constitutional & Statutory Special Acts',
  'CPC / Civil & Family Laws',
  'Motor Vehicles Act, 1988',
];

export const ProceedingLibraryView: React.FC<ProceedingLibraryViewProps> = ({
  proceedings,
  readOnly = false,
  onSaveProceedings,
  onStartProceedingDraft,
  onLogAudit,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(proceedings.map((p) => [p.id, true]))
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Add Category Modal/Panel
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Add Proceeding Type Form
  const [addingToCatId, setAddingToCatId] = useState<string | null>(null);
  const [newProcName, setNewProcName] = useState('');
  const [newProcCode, setNewProcCode] = useState('');
  const [newProcCourt, setNewProcCourt] = useState(MADHYA_PRADESH_COURTS[0]);
  const [newProcRegime, setNewProcRegime] = useState<StatutoryRegime>(REGIME_OPTIONS[0]);
  const [newProcProvisions, setNewProcProvisions] = useState('');
  const [newProcDesc, setNewProcDesc] = useState('');

  const toggleCategory = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const newCat: ProceedingCategory = {
      id: `cat-custom-${Date.now()}`,
      name: newCatName.trim(),
      description: newCatDesc.trim() || 'Custom proceeding category added by Advocate.',
      isCustom: true,
      items: [],
    };
    const updated = [...proceedings, newCat];
    await onSaveProceedings(updated);
    await onLogAudit('Added Proceeding Category', 'Case', `Category: ${newCat.name}`);
    setExpandedIds((prev) => ({ ...prev, [newCat.id]: true }));
    setNewCatName('');
    setNewCatDesc('');
    setShowAddCategory(false);
  };

  const handleAddProceedingType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingToCatId || !newProcName.trim()) return;
    const newItem: ProceedingTypeItem = {
      id: `proc-custom-${Date.now()}`,
      name: newProcName.trim(),
      code: newProcCode.trim() || 'Misc.',
      defaultCourt: newProcCourt,
      defaultRegime: newProcRegime,
      defaultProvisions: newProcProvisions.trim(),
      description: newProcDesc.trim() || 'Custom proceeding type configured in chamber.',
    };
    const updated = proceedings.map((cat) =>
      cat.id === addingToCatId ? { ...cat, items: [...cat.items, newItem] } : cat
    );
    await onSaveProceedings(updated);
    await onLogAudit('Added Proceeding Type', 'Case', `Added ${newItem.name}`);
    setAddingToCatId(null);
    setNewProcName('');
    setNewProcCode('');
    setNewProcProvisions('');
    setNewProcDesc('');
  };

  const q = searchQuery.trim().toLowerCase();

  const visibleCategories = useMemo(() => {
    return proceedings
      .map((cat) => {
        const filteredItems = q
          ? cat.items.filter(
              (i) =>
                i.name.toLowerCase().includes(q) ||
                i.code.toLowerCase().includes(q) ||
                i.defaultProvisions.toLowerCase().includes(q)
            )
          : cat.items;
        const matchesCat = !q || filteredItems.length > 0 || cat.name.toLowerCase().includes(q);
        return matchesCat ? { cat, filteredItems } : null;
      })
      .filter((x): x is { cat: ProceedingCategory; filteredItems: ProceedingTypeItem[] } => Boolean(x));
  }, [proceedings, q]);

  const allExpanded =
    visibleCategories.length > 0 && visibleCategories.every(({ cat }) => expandedIds[cat.id] ?? true);

  const handleToggleAll = () => {
    const nextState = !allExpanded;
    setExpandedIds((prev) => {
      const next = { ...prev };
      for (const { cat } of visibleCategories) {
        next[cat.id] = nextState;
      }
      return next;
    });
  };

  const totalProceedingItems = useMemo(
    () => proceedings.reduce((sum, c) => sum + c.items.length, 0),
    [proceedings]
  );
  const customCategoryCount = useMemo(
    () => proceedings.filter((c) => c.isCustom).length,
    [proceedings]
  );

  return (
    <div className="space-y-5">
      {/* Home-Style Hero Banner */}
      <ChamberHeroBanner
        compact
        icon={Scale}
        title="Expandable Legal Proceeding Library"
        subtitle="Organized by Madhya Pradesh jurisdiction. Launch new drafts directly or add custom categories and filing codes anytime."
        actions={
          <>
            {visibleCategories.length > 0 && (
              <ChamberButton
                variant="translucent"
                size="md"
                onClick={handleToggleAll}
              >
                {allExpanded ? (
                  <>
                    <ChevronsDownUp className="w-3.5 h-3.5" />
                    <span>Collapse All</span>
                  </>
                ) : (
                  <>
                    <ChevronsUpDown className="w-3.5 h-3.5" />
                    <span>Expand All</span>
                  </>
                )}
              </ChamberButton>
            )}
            {!readOnly && (
              <ChamberButton
                variant="secondary"
                size="md"
                onClick={() => setShowAddCategory((v) => !v)}
                className="dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:border-[#3B82F6]/30"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Add Proceeding Category</span>
              </ChamberButton>
            )}
          </>
        }
      />

      {/* 3 Home-Style Wave Stat Cards + Search Filter */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-stretch">
        <AccentStatCard
          tone="blue"
          icon={Layers}
          label="Jurisdiction Categories"
          value={proceedings.length}
          delta={`${visibleCategories.length} shown`}
        />
        <AccentStatCard
          tone="purple"
          icon={Scale}
          label="Proceeding Types"
          value={totalProceedingItems}
          delta="Ready to draft"
        />
        <AccentStatCard
          tone="green"
          icon={Gavel}
          label="Custom Categories"
          value={customCategoryCount}
          delta="Chamber added"
        />
      </section>

      {/* Search Filter Bar */}
      <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-3">
        <ChamberInput
          inputSize="sm"
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter proceedings by name, code, or statute..."
          leftIcon={<Search className="w-3.5 h-3.5" />}
          containerClassName="flex-1 min-w-[220px] max-w-md"
        />
        <span className="text-xs font-sans tabular-nums text-slate-500 dark:text-[#A1A1AA]">
          Showing {visibleCategories.reduce((sum, c) => sum + c.filteredItems.length, 0)} proceeding(s)
        </span>
      </SurfaceCard>

      {/* Add New Category Form */}
      {showAddCategory && (
        <SurfaceCard className="border-[#B4882E] dark:border-[#1677FF]/60">
          <form onSubmit={handleAddCategory} className="space-y-4">
            <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
              Create New Proceeding Category
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Category Name
                </label>
                <ChamberInput
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g., Revenue & Land Proceedings / Consumer / Arbitration"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Description
                </label>
                <ChamberInput
                  type="text"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="Scope of courts, boards, or tribunals covered..."
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <ChamberButton
                variant="secondary"
                size="sm"
                onClick={() => setShowAddCategory(false)}
              >
                Cancel
              </ChamberButton>
              <ChamberButton type="submit" variant="primary" size="sm">
                Save Category
              </ChamberButton>
            </div>
          </form>
        </SurfaceCard>
      )}

      {/* Categories List */}
      {visibleCategories.length === 0 ? (
        <SurfaceCard padding="none">
          <EmptyState
            icon={Scale}
            title="No matching proceedings"
            description="No proceeding categories or filing codes match your current search filter."
            action={
              q ? (
                <ChamberButton variant="secondary" size="sm" onClick={() => setSearchQuery('')}>
                  Clear Filter
                </ChamberButton>
              ) : undefined
            }
          />
        </SurfaceCard>
      ) : (
      <div className="space-y-4">
        {visibleCategories.map(({ cat, filteredItems }) => {
          const isExpanded = expandedIds[cat.id] ?? true;

          return (
            <section key={cat.id} className="bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] rounded-2xl overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between gap-4 bg-slate-50/60 dark:bg-[#080808] border-b border-slate-200 dark:border-[#20232B]">
                <button
                  type="button"
                  onClick={() => toggleCategory(cat.id)}
                  className="flex items-center gap-3 text-left min-w-0 flex-1"
                >
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-[#0A1628] dark:text-[#60A5FA] shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#0A1628] dark:text-[#60A5FA] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">{cat.name}</h3>
                      <span className="text-xs font-sans tabular-nums text-slate-500 dark:text-[#A1A1AA]">
                        ({filteredItems.length})
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-[#A1A1AA] truncate">{cat.description}</p>
                  </div>
                </button>

                {!readOnly && (
                <ChamberButton
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setAddingToCatId(cat.id);
                    setExpandedIds((prev) => ({ ...prev, [cat.id]: true }));
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Proceeding Type
                </ChamberButton>
                )}
              </div>

              {isExpanded && (
                <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70">
                  {addingToCatId === cat.id && (
                    <form onSubmit={handleAddProceedingType} className="p-5 bg-amber-50/40 dark:bg-[#0B0B0B] space-y-3">
                      <div className="text-xs font-semibold text-[#0A1628] dark:text-[#60A5FA]">
                        New Proceeding Type under {cat.name}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <ChamberInput
                          inputSize="sm"
                          type="text"
                          required
                          value={newProcName}
                          onChange={(e) => setNewProcName(e.target.value)}
                          placeholder="Proceeding Name (e.g., Sec. 138 NI Act Complaint)"
                        />
                        <ChamberInput
                          inputSize="sm"
                          type="text"
                          value={newProcCode}
                          onChange={(e) => setNewProcCode(e.target.value)}
                          placeholder="Filing Code (e.g., SC-NIA)"
                        />
                        <ChamberSelect
                          selectSize="sm"
                          value={newProcCourt}
                          onChange={(e) => setNewProcCourt(e.target.value)}
                        >
                          {MADHYA_PRADESH_COURTS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </ChamberSelect>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <ChamberSelect
                          selectSize="sm"
                          value={newProcRegime}
                          onChange={(e) => setNewProcRegime(e.target.value as StatutoryRegime)}
                        >
                          {REGIME_OPTIONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </ChamberSelect>
                        <ChamberInput
                          inputSize="sm"
                          type="text"
                          value={newProcProvisions}
                          onChange={(e) => setNewProcProvisions(e.target.value)}
                          placeholder="Default Statutory Provisions"
                        />
                      </div>
                      <ChamberInput
                        inputSize="sm"
                        type="text"
                        value={newProcDesc}
                        onChange={(e) => setNewProcDesc(e.target.value)}
                        placeholder="Short description of relief / procedure..."
                      />
                      <div className="flex justify-end gap-2">
                        <ChamberButton
                          variant="secondary"
                          size="sm"
                          onClick={() => setAddingToCatId(null)}
                        >
                          Cancel
                        </ChamberButton>
                        <ChamberButton type="submit" variant="primary" size="sm">
                          Save Proceeding Type
                        </ChamberButton>
                      </div>
                    </form>
                  )}

                  {filteredItems.length === 0 ? (
                    <div className="p-5 text-xs text-slate-500 dark:text-[#A1A1AA]">
                      No proceeding types in this category yet. Click &ldquo;Add Proceeding Type&rdquo; above.
                    </div>
                  ) : (
                    filteredItems.map((item) => (
                      <div
                        key={item.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-[#101010] transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Scale className="w-3.5 h-3.5 text-[#B4882E] dark:text-[#60A5FA] shrink-0" />
                            <span className="text-sm font-semibold text-[#0A1628] dark:text-white">
                              {item.name}
                            </span>
                            <span className="text-xs font-mono-tabular text-slate-500 dark:text-[#A1A1AA]">
                              [{item.code}]
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1">{item.description}</div>
                          <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] mt-0.5">
                            {item.defaultCourt} · {item.defaultProvisions}
                          </div>
                        </div>
                        <ChamberButton
                          variant="primary"
                          size="sm"
                          onClick={() => onStartProceedingDraft(item.id)}
                        >
                          Draft Petition
                        </ChamberButton>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
      )}
    </div>
  );
};
