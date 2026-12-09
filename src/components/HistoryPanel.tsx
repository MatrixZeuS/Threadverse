import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  Code2,
  Compass,
  Cpu,
  ExternalLink,
  History,
  PanelLeftOpen,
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
import { usePrefersReducedMotion } from './ThreadVisualPrimitives';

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

function CategoryIcon({
  category,
  sizeClass = 'w-3.5 h-3.5',
}: {
  category: VisualThreadCategory;
  sizeClass?: string;
}) {
  switch (category) {
    case 'recommendations':
      return <ThumbsUp className={sizeClass} aria-hidden="true" />;
    case 'hardware':
      return <Cpu className={sizeClass} aria-hidden="true" />;
    case 'engineering':
      return <Code2 className={sizeClass} aria-hidden="true" />;
    case 'travel':
      return <Compass className={sizeClass} aria-hidden="true" />;
    case 'reading':
      return <BookOpen className={sizeClass} aria-hidden="true" />;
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
  const reducedMotion = usePrefersReducedMotion();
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
      <div className="flex items-center justify-between gap-2 mb-3 px-0.5">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-[14.5px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
            Recent threads
          </h2>
          {entries.length > 0 && (
            <span className="text-[12.5px] tabular-nums text-[#4B5563] dark:text-[#8A8F98]">
              {entries.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-[30px] px-2 rounded-lg text-[12.5px] font-medium text-[#4B5563] dark:text-[#8A8F98] hover:text-[#BE123C] dark:hover:text-[#FF5C7A] transition-colors duration-150 whitespace-nowrap"
            >
              Clear
            </button>
          )}
          {inSheet && onCloseSheet && (
            <button
              type="button"
              onClick={onCloseSheet}
              aria-label="Close threads drawer"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#4B5563] dark:text-[#8A8F98] hover:text-[#0F1419] dark:hover:text-[#F2F2F3] hover:bg-[#F1F3F6] dark:hover:bg-[#1B1B1F] transition-colors duration-150"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Filter input */}
      <div className="relative mb-3">
        <Search
          aria-hidden="true"
          className="w-3.5 h-3.5 text-[#4B5563] dark:text-[#8A8F98] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <label
          htmlFor={inSheet ? 'history-search-drawer' : 'history-search-desktop'}
          className="sr-only"
        >
          Filter recent threads
        </label>
        <input
          id={inSheet ? 'history-search-drawer' : 'history-search-desktop'}
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter threads..."
          className="w-full min-h-[36px] pl-8.5 pr-3 rounded-full text-[13px] bg-[#F2F4F7] dark:bg-[#1B1B1F] border border-[#DCE2E7] dark:border-white/[0.08] text-[#0F1419] dark:text-[#F2F2F3] placeholder:text-[#6B7280] dark:placeholder:text-[#8A8F98] focus-visible:border-[#5B5BF0] transition-colors duration-150"
        />
      </div>

      {/* Optional compact type filter */}
      {availableTypes.length >= 2 && (
        <div
          role="group"
          aria-label="Filter recent threads by type"
          className="flex items-center gap-1 overflow-x-auto no-scrollbar mb-3 pb-0.5"
        >
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            aria-pressed={typeFilter === 'all'}
            className={`min-h-[26px] px-2.5 rounded-full text-[11.5px] font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
              typeFilter === 'all'
                ? 'bg-[#5B5BF0] text-white'
                : 'text-[#4B5563] dark:text-[#8A8F98] hover:bg-[#F1F3F6] dark:hover:bg-[#1B1B1F]'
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
                className={`min-h-[26px] px-2.5 rounded-full text-[11.5px] font-medium capitalize transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#5B5BF0] text-white'
                    : 'text-[#4B5563] dark:text-[#8A8F98] hover:bg-[#F1F3F6] dark:hover:bg-[#1B1B1F]'
                }`}
              >
                {threadType}
              </button>
            );
          })}
        </div>
      )}

      {entries.length === 0 ? (
        <p className="text-[13px] text-[#4B5563] dark:text-[#8A8F98] py-3 leading-relaxed">
          Your last 10 summarized threads will appear here.
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-[13px] text-[#4B5563] dark:text-[#8A8F98] py-3">
          {query ? `No threads match “${searchQuery}”.` : `No ${typeFilter} threads saved.`}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-[#ECEFF3] dark:divide-white/[0.06] overflow-y-auto pr-0.5 min-h-0">
          {filtered.map((entry) => {
            const isActive = entry.id === activeId;
            const displayTitle = entry.title || entry.result?.title || 'Untitled thread';
            const snippet = (
              entry.result.best_answer?.summary ||
              entry.result.tldr ||
              ''
            ).trim();
            const visualCat = inferVisualThreadCategory(
              entry.result.thread_type,
              displayTitle,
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
                className={`group relative rounded-r-xl transition-colors duration-150 ${
                  isActive
                    ? 'bg-[#5B5BF0]/[0.07] dark:bg-white/[0.05]'
                    : 'hover:bg-[#F4F6F8] dark:hover:bg-white/[0.03]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId={reducedMotion || inSheet ? undefined : 'active-history-bar'}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-[#5B5BF0]"
                  />
                )}

                <button
                  type="button"
                  onClick={() => {
                    onSelect(entry);
                    if (inSheet && onCloseSheet) {
                      onCloseSheet();
                    }
                  }}
                  aria-current={isActive ? 'true' : undefined}
                  className="w-full text-left pl-3 pr-2 py-2.5 flex items-start gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#5B5BF0]"
                >
                  <span
                    aria-hidden="true"
                    title={catMeta.label}
                    className={`w-7 h-7 rounded-full shrink-0 mt-0.5 flex items-center justify-center ${catMeta.chipClass}`}
                  >
                    <CategoryIcon category={visualCat} />
                  </span>
                  <span className="min-w-0 flex-1 block">
                    <span
                      className={`block text-[13.5px] leading-snug line-clamp-2 pr-1 ${
                        isActive
                          ? 'font-semibold text-[#0F1419] dark:text-[#F2F2F3]'
                          : 'font-medium text-[#1F2937] dark:text-[#F2F2F3]'
                      }`}
                    >
                      {displayTitle}
                    </span>
                    {snippet && (
                      <span className="mt-0.5 block text-[12.5px] leading-snug text-[#4B5563] dark:text-[#8A8F98] truncate">
                        {snippet}
                      </span>
                    )}
                    <span className="mt-0.5 block text-[12px] leading-tight text-[#6B7280] dark:text-[#8A8F98] tabular-nums truncate">
                      {entry.pinned && (
                        <span className="text-[#4646D8] dark:text-[#9696FF] font-medium">
                          Pinned ·{' '}
                        </span>
                      )}
                      {metaParts.join(' · ')}
                    </span>
                  </span>
                </button>

                {/* Open, pin & delete icons: anchored at bottom-right on hover/focus so title stays legible */}
                <div className="absolute bottom-1.5 right-1.5 flex items-center gap-0.5 rounded-lg bg-[#FFFFFF]/95 dark:bg-[#141416]/95 border border-[#D4DBE2] dark:border-white/[0.1] px-0.5 py-0.5 shadow-xs opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity duration-150">
                  {sourceHref && (
                    <a
                      href={sourceHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Open source (${entry.sourceLabel || 'link'})`}
                      aria-label={`Open original source for "${displayTitle}"`}
                      className="w-6 h-6 rounded flex items-center justify-center text-[#4B5563] dark:text-[#8A8F98] hover:text-[#5B5BF0] dark:hover:text-[#9696FF] hover:bg-[#F1F3F6] dark:hover:bg-[#1B1B1F]"
                    >
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onTogglePin(entry.id)}
                    aria-label={entry.pinned ? `Unpin "${displayTitle}"` : `Pin "${displayTitle}"`}
                    aria-pressed={Boolean(entry.pinned)}
                    title={entry.pinned ? 'Unpin' : 'Pin'}
                    className={`w-6 h-6 rounded flex items-center justify-center hover:bg-[#F1F3F6] dark:hover:bg-[#1B1B1F] ${
                      entry.pinned
                        ? 'text-[#5B5BF0] dark:text-[#9696FF]'
                        : 'text-[#4B5563] dark:text-[#8A8F98] hover:text-[#0F1419] dark:hover:text-[#F2F2F3]'
                    }`}
                  >
                    <Pin className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(entry.id)}
                    aria-label={`Delete "${displayTitle}"`}
                    title="Delete"
                    className="w-6 h-6 rounded flex items-center justify-center text-[#4B5563] dark:text-[#8A8F98] hover:text-[#BE123C] dark:hover:text-[#FF5C7A] hover:bg-[#F1F3F6] dark:hover:bg-[#1B1B1F]"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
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

/**
 * 224px left rail inside the 3-column hybrid /app layout (desktop lg+).
 */
export function HistorySidebar(props: HistoryContentProps) {
  return (
    <aside
      aria-label="Recent threads"
      className="hidden lg:flex flex-col sticky top-[84px] w-[224px] shrink-0 max-h-[calc(100vh-108px)]"
    >
      <HistoryListBody {...props} />
    </aside>
  );
}

/**
 * Preserved compact rail export for compatibility.
 */
export function HistoryRail(props: HistoryContentProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  return (
    <>
      <aside
        aria-label="Recent threads rail"
        className="hidden lg:flex flex-col items-center gap-2 sticky top-[84px] w-[56px] shrink-0 rounded-[20px] border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-2"
      >
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
          aria-label={`Open Threads drawer (${props.entries.length} saved)`}
          className="w-10 h-10 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[#0F1419] dark:text-[#F2F2F3] hover:bg-[#5B5BF0]/10"
        >
          <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
          <span className="text-[12px] font-semibold tabular-nums">{props.entries.length}</span>
        </button>
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Threads drawer">
          <button
            type="button"
            aria-label="Close Threads drawer backdrop"
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-black/55"
          />
          <div className="relative z-10 w-full max-w-[320px] h-full bg-[#FFFFFF] dark:bg-[#141416] border-r border-[#DCE2E7] dark:border-white/[0.06] p-5 flex flex-col">
            <HistoryListBody {...props} inSheet onCloseSheet={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}
    </>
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
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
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
      <div className="relative z-10 rounded-t-3xl border-t border-[#DCE2E7] dark:border-white/[0.06] bg-[#FFFFFF] dark:bg-[#141416] p-5 max-h-[82vh] flex flex-col">
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full bg-[#DCE2E7] dark:bg-white/[0.14] mx-auto mb-3"
        />
        <HistoryListBody {...rest} inSheet onCloseSheet={onClose} />
      </div>
    </div>
  );
}

export function ThreadsTriggerButton({
  count,
  onClick,
}: {
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-[38px] px-3.5 rounded-full text-[13px] font-medium border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[#374151] dark:text-[#C9CED6] hover:border-[#5B5BF0]/55 inline-flex items-center gap-2 whitespace-nowrap transition-colors duration-150"
    >
      <History className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]" aria-hidden="true" />
      <span className="tabular-nums">Recent threads ({count})</span>
    </button>
  );
}
