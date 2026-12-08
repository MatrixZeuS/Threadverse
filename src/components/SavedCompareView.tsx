import { useState } from 'react';
import {
  ArrowRight,
  Columns2,
  Download,
  ExternalLink,
  Pin,
  Search,
  Trash2,
} from 'lucide-react';
import type { HistoryEntry, ThreadType } from '../types/thread';
import {
  estimateReadingTimeSaved,
  formatRelativeTime,
} from '../utils/threadParser';
import { getThreadTypeColor, getThreadTypeInitial } from '../utils/categoryTheme';
import { buildGoogleSearchUrl, safeHttpUrl } from '../utils/links';

interface SavedCompareViewProps {
  entries: HistoryEntry[];
  onSelect: (entry: HistoryEntry) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onSearchWeb: (query: string) => void;
  onLoadSample: () => void;
  onNewSummary: () => void;
}

export function SavedCompareView({
  entries,
  onSelect,
  onTogglePin,
  onDelete,
  onClearAll,
  onSearchWeb,
  onLoadSample,
  onNewSummary,
}: SavedCompareViewProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ThreadType>('all');
  const [mode, setMode] = useState<'library' | 'compare'>('library');
  const [leftId, setLeftId] = useState<string>(() => entries[0]?.id ?? '');
  const [rightId, setRightId] = useState<string>(() => entries[1]?.id ?? '');

  const availableTypes: ThreadType[] = [];
  for (const e of entries) {
    if (!availableTypes.includes(e.result.thread_type)) {
      availableTypes.push(e.result.thread_type);
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = entries
    .filter((entry) => {
      const matchesType = typeFilter === 'all' || entry.result.thread_type === typeFilter;
      const matchesQ =
        !q ||
        entry.title.toLowerCase().includes(q) ||
        entry.result.tldr.toLowerCase().includes(q) ||
        (entry.notes || '').toLowerCase().includes(q) ||
        entry.result.mentioned_items.some((m) => m.name.toLowerCase().includes(q));
      return matchesType && matchesQ;
    })
    .sort((a, b) => (a.pinned ? 0 : 1) - (b.pinned ? 0 : 1));

  const resolvedLeft = entries.find((e) => e.id === leftId) ?? entries[0] ?? null;
  const resolvedRight =
    entries.find((e) => e.id === rightId && e.id !== resolvedLeft?.id) ??
    entries.find((e) => e.id !== resolvedLeft?.id) ??
    null;

  const overlappingItems =
    resolvedLeft && resolvedRight
      ? resolvedLeft.result.mentioned_items.filter((a) =>
          resolvedRight.result.mentioned_items.some(
            (b) => b.name.toLowerCase() === a.name.toLowerCase(),
          ),
        )
      : [];

  const handleExportAll = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `threadwise-library-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 py-7 space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#DCE2E7] dark:border-[#20272F]">
        <div>
          <h1 className="font-display text-[26px] sm:text-[32px] font-bold tracking-tight text-[#0F1419] dark:text-[#EFF3F6]">
            Saved threads
          </h1>
          <p className="mt-1 text-[14.5px] text-[#5C6873] dark:text-[#86939E] tabular-nums">
            {entries.length} stored locally · search full summaries, export, or compare side by side
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Library view mode"
            className="inline-flex rounded-lg p-0.5 border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'library'}
              onClick={() => setMode('library')}
              className={`min-h-[36px] px-3 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap ${
                mode === 'library'
                  ? 'bg-[#0F1419] text-white dark:bg-[#EFF3F6] dark:text-[#0B0E11]'
                  : 'text-[#5C6873] dark:text-[#86939E] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
              }`}
            >
              Library
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'compare'}
              onClick={() => setMode('compare')}
              className={`min-h-[36px] px-3 rounded-md text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                mode === 'compare'
                  ? 'bg-[#0F1419] text-white dark:bg-[#EFF3F6] dark:text-[#0B0E11]'
                  : 'text-[#5C6873] dark:text-[#86939E] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Compare</span>
            </button>
          </div>

          {entries.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleExportAll}
                className="min-h-[38px] px-3 rounded-lg text-[13px] font-medium border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F] text-[#2C3740] dark:text-[#C8D2DC] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="min-h-[38px] px-3 rounded-lg text-[13px] font-medium text-[#5C6873] dark:text-[#86939E] hover:text-[#C4263E] dark:hover:text-[#FF6B81] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear all</span>
              </button>
            </>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-10 text-center space-y-3">
          <h2 className="text-[17px] font-semibold text-[#0F1419] dark:text-[#EFF3F6]">
            Your library is empty
          </h2>
          <p className="text-[14px] text-[#5C6873] dark:text-[#86939E] max-w-[440px] mx-auto leading-relaxed">
            Summarize a discussion thread or try the sample thread. Your last 10 summaries are stored locally with full notes and checklists.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onNewSummary}
              className="min-h-[42px] px-5 rounded-xl text-[14px] font-semibold bg-[#E8431B] text-white hover:bg-[#D13813] transition-colors"
            >
              Summarize a thread
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="min-h-[42px] px-4 rounded-xl text-[14px] font-medium border border-[#DCE2E7] dark:border-[#262F38] bg-[#F7F8FA] dark:bg-[#0B0E11] text-[#0F1419] dark:text-[#EFF3F6] hover:border-[#E8431B]/50 transition-colors"
            >
              Load sample thread
            </button>
          </div>
        </div>
      ) : mode === 'compare' ? (
        entries.length < 2 || !resolvedLeft || !resolvedRight ? (
          <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-8 text-center space-y-3">
            <Columns2 className="w-6 h-6 text-[#6E7A85] mx-auto" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-[#0F1419] dark:text-[#EFF3F6]">
              Summarize one more thread to compare
            </h2>
            <p className="text-[14px] text-[#5C6873] dark:text-[#86939E] max-w-[420px] mx-auto">
              You currently have 1 saved thread. Summarize a second thread to inspect consensus, overlapping items, and verdicts side by side.
            </p>
            <button
              type="button"
              onClick={onNewSummary}
              className="min-h-[40px] px-4 rounded-xl text-[13.5px] font-semibold bg-[#E8431B] text-white hover:bg-[#D13813] transition-colors"
            >
              Add second summary
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Selectors */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="compare-left"
                  className="block text-[12.5px] font-medium text-[#5C6873] dark:text-[#86939E] mb-1.5"
                >
                  Thread A
                </label>
                <select
                  id="compare-left"
                  value={resolvedLeft.id}
                  onChange={(e) => setLeftId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg text-[14px] border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F] text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  {entries.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="compare-right"
                  className="block text-[12.5px] font-medium text-[#5C6873] dark:text-[#86939E] mb-1.5"
                >
                  Thread B
                </label>
                <select
                  id="compare-right"
                  value={resolvedRight.id}
                  onChange={(e) => setRightId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg text-[14px] border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F] text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  {entries.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {overlappingItems.length > 0 && (
              <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] px-4 py-3 text-[13.5px] text-[#33414D] dark:text-[#B8C2CC]">
                <span className="font-semibold text-[#0F1419] dark:text-[#EFF3F6]">
                  Overlapping mentions:{' '}
                </span>
                {overlappingItems.map((m, i) => (
                  <span key={m.name}>
                    {i > 0 ? ' · ' : ''}
                    <a
                      href={buildGoogleSearchUrl(m.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#1A56DB] dark:text-[#7EB2FF] hover:underline font-medium"
                    >
                      {m.name}
                    </a>
                  </span>
                ))}
              </div>
            )}

            {/* Side-by-side comparison table */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              {[resolvedLeft, resolvedRight].map((entry) => {
                const directHref = safeHttpUrl(entry.sourceUrl);
                return (
                  <article
                    key={entry.id}
                    className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-4">
                      <div>
                        <p className="text-[12px] text-[#5C6873] dark:text-[#86939E] tabular-nums">
                          {entry.result.thread_type} · {entry.result.agreement_level}% consensus · ~
                          {entry.result.estimated_comments} comments ·{' '}
                          {estimateReadingTimeSaved(entry.input, entry.result)} saved
                        </p>
                        <h2 className="mt-1 font-display text-[19px] font-bold leading-snug text-[#0F1419] dark:text-[#EFF3F6]">
                          {entry.title}
                        </h2>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-[#E9EDF1] dark:bg-[#222A33] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#E8431B]"
                            style={{ width: `${entry.result.agreement_level}%` }}
                          />
                        </div>
                      </div>

                      <p className="text-[14px] leading-relaxed text-[#33414D] dark:text-[#B8C2CC]">
                        {entry.result.tldr}
                      </p>

                      {entry.result.best_answer && (
                        <div className="pt-3 border-t border-[#E7ECF0] dark:border-[#20272F]">
                          <h3 className="text-[12.5px] font-semibold text-[#5C6873] dark:text-[#86939E] mb-1">
                            Best answer
                          </h3>
                          <p className="text-[14px] font-medium text-[#0F1419] dark:text-[#EFF3F6] leading-relaxed">
                            {entry.result.best_answer.summary}
                          </p>
                        </div>
                      )}

                      {entry.result.mentioned_items.length > 0 && (
                        <div className="pt-3 border-t border-[#E7ECF0] dark:border-[#20272F]">
                          <h3 className="text-[12.5px] font-semibold text-[#5C6873] dark:text-[#86939E] mb-1.5">
                            Top mentions
                          </h3>
                          <ul className="space-y-1 text-[13.5px]">
                            {entry.result.mentioned_items.slice(0, 5).map((item) => (
                              <li
                                key={item.name}
                                className="flex items-center justify-between gap-2 tabular-nums"
                              >
                                <a
                                  href={buildGoogleSearchUrl(item.name)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-[#1A56DB] dark:text-[#7EB2FF] hover:underline truncate"
                                >
                                  {item.name}
                                </a>
                                <span className="text-[12px] font-mono text-[#5C6873] dark:text-[#86939E] shrink-0">
                                  {item.sentiment} · {item.count}×
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {entry.result.disagreements.length > 0 && (
                        <div className="pt-3 border-t border-[#E7ECF0] dark:border-[#20272F]">
                          <h3 className="text-[12.5px] font-semibold text-[#5C6873] dark:text-[#86939E] mb-1.5">
                            Main splits
                          </h3>
                          <ul className="space-y-1 text-[13.5px] text-[#33414D] dark:text-[#B8C2CC] pl-4 list-disc">
                            {entry.result.disagreements.slice(0, 3).map((d, idx) => (
                              <li key={idx}>{d.topic}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-[#E7ECF0] dark:border-[#20272F] flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium">
                      <button
                        type="button"
                        onClick={() => onSelect(entry)}
                        className="text-[#E8431B] dark:text-[#FF7452] hover:underline inline-flex items-center gap-1"
                      >
                        <span>Open full summary</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <a
                        href={directHref || buildGoogleSearchUrl(entry.title)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#1A56DB] dark:text-[#7EB2FF] hover:underline inline-flex items-center gap-1"
                      >
                        <span>{directHref ? 'Source' : 'Google'}</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )
      ) : (
        <div className="space-y-4">
          {/* Search & filter controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-[420px]">
              <Search
                aria-hidden="true"
                className="w-4 h-4 text-[#5C6873] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <label htmlFor="library-search-input" className="sr-only">
                Search saved threads
              </label>
              <input
                id="library-search-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search titles, TL;DR, mentions, notes…"
                className="w-full min-h-[42px] pl-9 pr-3 rounded-lg text-[14px] border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#65727D]"
              />
            </div>

            {availableTypes.length >= 2 && (
              <div
                role="group"
                aria-label="Filter library by thread type"
                className="inline-flex flex-wrap rounded-lg p-0.5 border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F]"
              >
                <button
                  type="button"
                  aria-pressed={typeFilter === 'all'}
                  onClick={() => setTypeFilter('all')}
                  className={`min-h-[34px] px-3 rounded-md text-[12.5px] font-medium transition-colors ${
                    typeFilter === 'all'
                      ? 'bg-[#0F1419] text-white dark:bg-[#EFF3F6] dark:text-[#0B0E11]'
                      : 'text-[#5C6873] dark:text-[#86939E]'
                  }`}
                >
                  All
                </button>
                {availableTypes.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={typeFilter === t}
                    onClick={() => setTypeFilter(typeFilter === t ? 'all' : t)}
                    className={`min-h-[34px] px-3 rounded-md text-[12.5px] font-medium capitalize transition-colors ${
                      typeFilter === t
                        ? 'bg-[#0F1419] text-white dark:bg-[#EFF3F6] dark:text-[#0B0E11]'
                        : 'text-[#5C6873] dark:text-[#86939E]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filtered.length === 0 ? (
            <p className="text-[14px] text-[#5C6873] dark:text-[#86939E] py-6">
              No saved threads match “{query}”.
            </p>
          ) : (
            <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] divide-y divide-[#E7ECF0] dark:divide-[#20272F]">
              {filtered.map((entry) => {
                const directHref = safeHttpUrl(entry.sourceUrl);
                const googleHref = buildGoogleSearchUrl(entry.title);
                return (
                  <div
                    key={entry.id}
                    className="p-4 sm:p-5 flex items-start justify-between gap-4 hover:bg-[#F7F8FA]/70 dark:hover:bg-[#181F26]/70 transition-colors"
                  >
                    <div className="min-w-0 flex-1 flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: getThreadTypeColor(entry.result.thread_type) }}
                        className="w-8 h-8 rounded-lg text-white text-[13px] font-bold flex items-center justify-center shrink-0 mt-0.5"
                      >
                        {getThreadTypeInitial(entry.result.thread_type)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] text-[#5C6873] dark:text-[#86939E] tabular-nums">
                          {entry.pinned ? 'Pinned · ' : ''}
                          {entry.result.thread_type} · {entry.result.agreement_level}% consensus · ~
                          {entry.result.estimated_comments} comments ·{' '}
                          {formatRelativeTime(entry.date)}
                          {entry.sourceLabel ? ` · ${entry.sourceLabel}` : ''}
                        </p>
                        <button
                          type="button"
                          onClick={() => onSelect(entry)}
                          className="mt-0.5 text-left text-[16.5px] font-bold text-[#0F1419] dark:text-[#EFF3F6] hover:text-[#E8431B] dark:hover:text-[#FF7452] transition-colors leading-snug"
                        >
                          {entry.title}
                        </button>
                        <p className="mt-1 text-[14px] text-[#33414D] dark:text-[#B5C0CA] line-clamp-2 leading-relaxed">
                          {entry.result.tldr}
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] font-medium text-[#5C6873] dark:text-[#86939E]">
                          <button
                            type="button"
                            onClick={() => onSelect(entry)}
                            className="text-[#E8431B] dark:text-[#FF7452] hover:underline inline-flex items-center gap-1"
                          >
                            <span>Open summary</span>
                            <ArrowRight className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <a
                            href={directHref || googleHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1A56DB] dark:text-[#7EB2FF] hover:underline inline-flex items-center gap-1"
                          >
                            <span>{directHref ? 'Original source' : 'Search on Google'}</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => onSearchWeb(entry.title)}
                            className="hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1"
                          >
                            <Search className="w-3 h-3" aria-hidden="true" />
                            <span>Search deeper</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onTogglePin(entry.id)}
                        aria-label={entry.pinned ? `Unpin "${entry.title}"` : `Pin "${entry.title}"`}
                        className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                          entry.pinned
                            ? 'text-[#E8431B]'
                            : 'text-[#5C6873] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                        }`}
                      >
                        <Pin className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(entry.id)}
                        aria-label={`Delete "${entry.title}"`}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-[#5C6873] hover:text-[#C4263E] dark:hover:text-[#FF6B81] transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
