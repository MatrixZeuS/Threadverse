import { useEffect, useState } from 'react';
import {
  BookOpen,
  Code2,
  Compass,
  Cpu,
  ExternalLink,
  Pin,
  Search,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import type { HistoryEntry, ThreadType } from '../types/thread';
import {
  VISUAL_CATEGORY_META,
  inferVisualThreadCategory,
  type VisualThreadCategory,
} from '../utils/categoryTheme';
import { formatRelativeTime } from '../utils/threadParser';
import { formatDisplayDomain, safeHttpUrl } from '../utils/links';

interface HistoryContentProps {
  entries: HistoryEntry[];
  activeId: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSelect: (entry: HistoryEntry) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  inSheet?: boolean;
  onCloseSheet?: () => void;
}

function CategoryIcon({ category }: { category: VisualThreadCategory }) {
  const iconClass = 'w-3.5 h-3.5';
  switch (category) {
    case 'recommendations':
      return <ThumbsUp className={iconClass} aria-hidden="true" />;
    case 'hardware':
      return <Cpu className={iconClass} aria-hidden="true" />;
    case 'engineering':
      return <Code2 className={iconClass} aria-hidden="true" />;
    case 'travel':
      return <Compass className={iconClass} aria-hidden="true" />;
    case 'reading':
      return <BookOpen className={iconClass} aria-hidden="true" />;
  }
}

function formatCompactSource(entry: HistoryEntry): string | null {
  const rawUrl = safeHttpUrl(entry.sourceUrl);
  if (rawUrl) {
    const domain = formatDisplayDomain(rawUrl).toLowerCase();
    if (domain.includes('reddit.com') || domain === 'redd.it') return 'reddit';
    if (domain === 'news.ycombinator.com') return 'hn';
    if (domain.includes('stackoverflow.com')) return 'stackoverflow';
    if (domain.includes('github.com')) return 'github';
    if (domain.includes('quora.com')) return 'quora';
    return domain.replace(/\.(com|org|net|io)$/i, '');
  }
  const label = entry.sourceLabel?.trim().toLowerCase();
  if (!label) return null;
  if (label.startsWith('r/') || label.includes('reddit')) return 'reddit';
  if (label.includes('hacker news') || label.includes('ycombinator')) return 'hn';
  return label.replace(/^www\./, '').split('/')[0];
}

function formatCompactRelativeTime(timestamp: string): string {
  const rel = formatRelativeTime(timestamp);
  return rel
    .replace(/\bjust now\b/i, 'now')
    .replace(/\s+minutes?\s+ago\b/i, 'm ago')
    .replace(/\s+mins?\s+ago\b/i, 'm ago')
    .replace(/\s+hours?\s+ago\b/i, 'h ago')
    .replace(/\s+hrs?\s+ago\b/i, 'h ago')
    .replace(/\s+days?\s+ago\b/i, 'd ago')
    .replace(/\s+weeks?\s+ago\b/i, 'w ago')
    .replace(/\s+months?\s+ago\b/i, 'mo ago');
}

function HistoryListBody({
  entries,
  activeId,
  searchQuery,
  onSearchChange,
  onSelect,
  onTogglePin,
  onDelete,
  onClearAll,
  inSheet,
  onCloseSheet,
}: HistoryContentProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | ThreadType>('all');

  const availableTypes: ThreadType[] = [];
  for (const entry of entries) {
    if (!availableTypes.includes(entry.result.thread_type)) {
      availableTypes.push(entry.result.thread_type);
    }
  }

  useEffect(() => {
    if (typeFilter !== 'all' && !availableTypes.includes(typeFilter)) {
      setTypeFilter('all');
    }
  }, [typeFilter, entries]);

  const query = searchQuery.trim().toLowerCase();
  const filtered = entries
    .filter((item) => {
      const matchesType = typeFilter === 'all' || item.result.thread_type === typeFilter;
      const matchesQuery =
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.result.tldr.toLowerCase().includes(query) ||
        (item.result.best_answer?.summary ?? '').toLowerCase().includes(query) ||
        item.result.mentioned_items.some((m) => m.name.toLowerCase().includes(query));
      return matchesType && matchesQuery;
    })
    .sort((a, b) => (a.pinned ? 0 : 1) - (b.pinned ? 0 : 1));

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]">
          Recent threads
        </h2>
        <div className="flex items-center gap-1">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-[34px] px-2 rounded-lg text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] transition-colors duration-150 whitespace-nowrap"
            >
              Clear all
            </button>
          )}
          {inSheet && onCloseSheet && (
            <button
              type="button"
              onClick={onCloseSheet}
              aria-label="Close history"
              className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] transition-colors duration-150"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* History search filter */}
      <div className="relative mb-2.5">
        <Search
          aria-hidden="true"
          className="w-4 h-4 text-[#4B5563] dark:text-[#9BA6B2] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <label
          htmlFor={inSheet ? 'history-search-mobile' : 'history-search-desktop'}
          className="sr-only"
        >
          Filter recent threads
        </label>
        <input
          id={inSheet ? 'history-search-mobile' : 'history-search-desktop'}
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter saved threads"
          className="w-full min-h-[38px] pl-9 pr-3 rounded-lg text-[13px] bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#262F38] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#4B5563] dark:placeholder:text-[#9BA6B2] focus-visible:border-[#5B5BF0] transition-colors duration-150"
        />
      </div>

      {/* Category filter buttons */}
      {availableTypes.length >= 2 && (
        <div
          role="group"
          aria-label="Filter recent threads by type"
          className="flex flex-wrap gap-1 mb-3"
        >
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            aria-pressed={typeFilter === 'all'}
            className={`min-h-[32px] px-2.5 rounded-md text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
              typeFilter === 'all'
                ? 'bg-[#5B5BF0] text-white'
                : 'text-[#4B5563] dark:text-[#9BA6B2] hover:bg-[#EEF2F5] dark:hover:bg-[#1B222A] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
            }`}
          >
            All
          </button>
          {availableTypes.map((threadType) => {
            const active = typeFilter === threadType;
            return (
              <button
                key={threadType}
                type="button"
                onClick={() => setTypeFilter(active ? 'all' : threadType)}
                aria-pressed={active}
                className={`min-h-[32px] px-2.5 rounded-md text-[13px] font-medium capitalize transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-[#5B5BF0] text-white'
                    : 'text-[#4B5563] dark:text-[#9BA6B2] hover:bg-[#EEF2F5] dark:hover:bg-[#1B222A] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                }`}
              >
                {threadType}
              </button>
            );
          })}
        </div>
      )}

      {entries.length === 0 ? (
        <p className="text-[13px] text-[#4B5563] dark:text-[#9BA6B2] py-4 leading-relaxed">
          Your last 10 summarized threads will appear here.
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-[13px] text-[#4B5563] dark:text-[#9BA6B2] py-4">
          {query ? `No threads match “${searchQuery}”.` : `No ${typeFilter} threads saved.`}
        </p>
      ) : (
        <ul className="space-y-1.5 overflow-y-auto pr-0.5 min-h-0">
          {filtered.map((entry) => {
            const isActive = entry.id === activeId;
            const snippet = (
              entry.result.best_answer?.summary ||
              entry.result.tldr ||
              ''
            ).trim();
            const visualCat = inferVisualThreadCategory(
              entry.result.thread_type,
              entry.title,
              snippet,
            );
            const catMeta = VISUAL_CATEGORY_META[visualCat];
            const sourceHref = safeHttpUrl(entry.sourceUrl);
            const compactSource = formatCompactSource(entry);
            const commentsCount = entry.result.estimated_comments;
            const metaParts = [
              formatCompactRelativeTime(entry.date),
              compactSource,
              typeof commentsCount === 'number' && commentsCount > 0
                ? `${commentsCount} ${commentsCount === 1 ? 'comment' : 'comments'}`
                : null,
            ].filter(Boolean);

            return (
              <li
                key={entry.id}
                className={`group relative rounded-lg border-l-[3px] transition-colors duration-150 ${
                  isActive
                    ? 'border-l-[#5B5BF0] bg-[#5B5BF0]/[0.08] dark:bg-[#5B5BF0]/[0.15]'
                    : 'border-l-transparent hover:bg-[#F1F3F6] dark:hover:bg-[#1B222A]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelect(entry);
                    if (inSheet && onCloseSheet) {
                      onCloseSheet();
                    }
                  }}
                  aria-current={isActive ? 'true' : undefined}
                  className="w-full text-left px-2.5 py-2.5 rounded-lg flex items-start gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#5B5BF0]"
                >
                  <span
                    aria-hidden="true"
                    title={catMeta.label}
                    className={`w-7 h-7 rounded-lg shrink-0 mt-0.5 flex items-center justify-center ${catMeta.chipClass}`}
                  >
                    <CategoryIcon category={visualCat} />
                  </span>
                  <span className="min-w-0 flex-1 block">
                    <span className="block text-[14px] font-semibold leading-snug text-[#0F1419] dark:text-[#EFF3F6] line-clamp-2 pr-1">
                      {entry.title}
                    </span>
                    {snippet && (
                      <span className="mt-0.5 block text-[13px] leading-snug text-[#4B5563] dark:text-[#9BA6B2] line-clamp-1">
                        {snippet}
                      </span>
                    )}
                    <span className="mt-1 block text-[13px] leading-tight text-[#4B5563] dark:text-[#9BA6B2] tabular-nums truncate">
                      {entry.pinned && (
                        <span className="text-[#4646D8] dark:text-[#9696FF] font-medium">
                          Pinned ·{' '}
                        </span>
                      )}
                      {metaParts.join(' · ')}
                    </span>
                  </span>
                </button>

                {/* Open, pin & delete icons: hidden until hover or keyboard focus */}
                <div className="absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-md bg-[#FFFFFF]/95 dark:bg-[#14191F]/95 border border-[#D4DBE2] dark:border-[#2C3642] px-0.5 py-0.5 shadow-xs opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity duration-150">
                  {sourceHref && (
                    <a
                      href={sourceHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Open source (${entry.sourceLabel || 'link'})`}
                      aria-label={`Open original source for "${entry.title}"`}
                      className="w-7 h-7 rounded flex items-center justify-center text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#4646D8] dark:hover:text-[#9696FF] hover:bg-[#F1F3F6] dark:hover:bg-[#222B35] transition-colors duration-150"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onTogglePin(entry.id)}
                    aria-label={entry.pinned ? `Unpin "${entry.title}"` : `Pin "${entry.title}"`}
                    aria-pressed={Boolean(entry.pinned)}
                    title={entry.pinned ? 'Unpin' : 'Pin'}
                    className={`w-7 h-7 rounded flex items-center justify-center hover:bg-[#F1F3F6] dark:hover:bg-[#222B35] transition-colors duration-150 ${
                      entry.pinned
                        ? 'text-[#4646D8] dark:text-[#9696FF]'
                        : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                    }`}
                  >
                    <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(entry.id)}
                    aria-label={`Delete "${entry.title}"`}
                    title="Delete"
                    className="w-7 h-7 rounded flex items-center justify-center text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] hover:bg-[#F1F3F6] dark:hover:bg-[#222B35] transition-colors duration-150"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function HistorySidebar(props: HistoryContentProps) {
  return (
    <aside
      aria-label="Recent threads"
      className="hidden min-[900px]:block sticky top-[80px] w-[256px] shrink-0"
    >
      <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4 max-h-[calc(100vh-104px)] flex flex-col">
        <HistoryListBody {...props} />
      </div>
    </aside>
  );
}

interface HistoryBottomSheetProps extends HistoryContentProps {
  isOpen: boolean;
  onClose: () => void;
}

export function HistoryBottomSheet({
  isOpen,
  onClose,
  ...rest
}: HistoryBottomSheetProps) {
  if (!isOpen) return null;

  return (
    <div
      className="min-[900px]:hidden fixed inset-0 z-50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Recent threads"
    >
      <button
        type="button"
        aria-label="Close history sheet"
        onClick={onClose}
        className="fixed inset-0 bg-black/60"
      />
      <div className="relative z-10 rounded-t-2xl border-t border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-5 max-h-[80vh] flex flex-col">
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full bg-[#DCE2E7] dark:bg-[#262F38] mx-auto mb-3"
        />
        <HistoryListBody {...rest} inSheet onCloseSheet={onClose} />
      </div>
    </div>
  );
}
