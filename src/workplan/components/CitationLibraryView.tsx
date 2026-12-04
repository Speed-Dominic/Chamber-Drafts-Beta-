import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Search,
  Star,
} from 'lucide-react';
import {
  ChamberBadge,
  ChamberInput,
  ChamberSelect,
  EmptyState,
  SurfaceCard,
} from '../../components/ui/ChamberPrimitives';
import type { CitationRef, WorkItem } from '../types';

interface AggregatedCitation {
  key: string;
  primary: CitationRef;
  usedIn: Array<{ item: WorkItem; citationId: string }>;
  forFurtherStudy: boolean;
}

interface CitationLibraryViewProps {
  items: WorkItem[];
  onSelectWorkItem: (item: WorkItem) => void;
  onToggleStudyStar: (workItemId: string, citationId: string) => void;
}

export const CitationLibraryView: React.FC<CitationLibraryViewProps> = ({
  items,
  onSelectWorkItem,
  onToggleStudyStar,
}) => {
  const [query, setQuery] = useState('');
  const [onlyFurtherStudy, setOnlyFurtherStudy] = useState(false);
  const [courtFilter, setCourtFilter] = useState('All');

  const aggregated = useMemo<AggregatedCitation[]>(() => {
    const map = new Map<string, AggregatedCitation>();

    for (const item of items) {
      for (const cit of item.citations) {
        const normKey = `${cit.caseName.trim().toLowerCase()}::${cit.citation
          .trim()
          .toLowerCase()}`;
        const existing = map.get(normKey);
        if (existing) {
          existing.usedIn.push({ item, citationId: cit.id });
          if (cit.forFurtherStudy) existing.forFurtherStudy = true;
        } else {
          map.set(normKey, {
            key: normKey,
            primary: cit,
            usedIn: [{ item, citationId: cit.id }],
            forFurtherStudy: cit.forFurtherStudy,
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      (b.primary.createdAt || '').localeCompare(a.primary.createdAt || '')
    );
  }, [items]);

  const courtOptions = useMemo(() => {
    const set = new Set<string>();
    for (const entry of aggregated) {
      if (entry.primary.court.trim()) set.add(entry.primary.court.trim());
    }
    return Array.from(set).sort();
  }, [aggregated]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return aggregated.filter((entry) => {
      if (onlyFurtherStudy && !entry.forFurtherStudy) return false;
      if (courtFilter !== 'All' && entry.primary.court.trim() !== courtFilter) return false;
      if (!q) return true;

      const hay = [
        entry.primary.caseName,
        entry.primary.citation,
        entry.primary.court,
        entry.primary.year,
        entry.primary.ratioProposition,
        entry.primary.linkOrNote || '',
        ...entry.usedIn.map((u) => `${u.item.title} ${u.item.tags.join(' ')}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [aggregated, query, onlyFurtherStudy, courtFilter]);

  return (
    <div className="space-y-4">
      <SurfaceCard padding="sm" className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white">
              Global Chamber Citation &amp; Precedent Library
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5 font-sans tabular-nums">
              {aggregated.length} unique authority{aggregated.length === 1 ? '' : 'ies'} linked across your work items
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyFurtherStudy((v) => !v)}
              className={`h-[34px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                onlyFurtherStudy
                  ? 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-[#F59E0B]/15 dark:border-[#F59E0B]/40 dark:text-amber-200'
                  : 'bg-white dark:bg-[#0B0B0B] border-slate-200 dark:border-[#20232B] text-slate-700 dark:text-[#A1A1AA]'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  onlyFurtherStudy ? 'fill-amber-500 text-amber-500' : ''
                }`}
              />
              <span>For Further Study</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <ChamberInput
            inputSize="sm"
            leftIcon={<Search className="w-3.5 h-3.5" />}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by case name, AIR / SCC / MP LJ, ratio, tag, or work item..."
            containerClassName="md:col-span-2"
          />

          <ChamberSelect
            selectSize="sm"
            value={courtFilter}
            onChange={(e) => setCourtFilter(e.target.value)}
          >
            <option value="All">All Courts</option>
            {courtOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </ChamberSelect>
        </div>
      </SurfaceCard>

      {filtered.length === 0 ? (
        <SurfaceCard>
          <EmptyState
            icon={BookOpen}
            title={
              aggregated.length === 0
                ? 'No citations recorded yet'
                : 'No citations match these filters'
            }
            description={
              aggregated.length === 0
                ? 'Open any Work Item and add case citations (AIR, SCC, MP LJ) to automatically index them here.'
                : 'Clear your search or star filter to view all indexed chamber citations.'
            }
          />
        </SurfaceCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filtered.map((entry) => {
            const cit = entry.primary;
            const firstUsage = entry.usedIn[0];
            return (
              <SurfaceCard key={entry.key} padding="md" className="flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-[#0A1628] dark:text-white leading-snug">
                        {cit.caseName}
                      </h4>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1 text-xs">
                        <span className="font-mono-tabular font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                          {cit.citation}
                        </span>
                        <span className="text-slate-500 dark:text-[#A1A1AA]">
                          {cit.court} {cit.year ? `· ${cit.year}` : ''}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        firstUsage &&
                        onToggleStudyStar(firstUsage.item.id, firstUsage.citationId)
                      }
                      title={
                        entry.forFurtherStudy
                          ? 'Starred for further study (click to unstar)'
                          : 'Star for further study'
                      }
                      aria-label="Toggle for further study star"
                      className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-[#101010] transition-colors shrink-0"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          entry.forFurtherStudy
                            ? 'fill-amber-500 text-amber-500'
                            : 'text-slate-400 dark:text-[#71717A]'
                        }`}
                      />
                    </button>
                  </div>

                  {cit.ratioProposition && (
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200/70 dark:border-[#20232B] rounded-xl p-3">
                      {cit.ratioProposition}
                    </p>
                  )}

                  {cit.linkOrNote && (
                    <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] flex items-center gap-1.5 break-all">
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      {/^https?:\/\//i.test(cit.linkOrNote.trim()) ? (
                        <a
                          href={cit.linkOrNote.trim()}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#1D4ED8] dark:text-[#60A5FA] hover:underline"
                        >
                          {cit.linkOrNote}
                        </a>
                      ) : (
                        <span>{cit.linkOrNote}</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-slate-100 dark:border-[#20232B]/70 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-[#71717A] mr-1">
                    Used in:
                  </span>
                  {entry.usedIn.map(({ item }) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectWorkItem(item)}
                      className="text-left"
                    >
                      <ChamberBadge tone="info" size="sm">
                        <span className="max-w-[200px] truncate">{item.title}</span>
                      </ChamberBadge>
                    </button>
                  ))}
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
