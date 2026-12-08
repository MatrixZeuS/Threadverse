import { useEffect, useState } from 'react';
import { Pin, Search, Trash2, X } from 'lucide-react';
import type { HistoryEntry, ThreadType } from '../types/thread';
import { getThreadTypeColor, getThreadTypeInitial } from '../utils/categoryTheme';
import { formatRelativeTime } from '../utils/threadParser';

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
      const matchesQuery = !query || item.title.toLowerCase().includes(query);
      return matchesType && matchesQuery;
    })
    .sort((a, b) => (a.pinned ? 0 : 1) - (b.pinned ? 0 : 1));

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-[15px] font-bold text-[#11161A] dark:text-[#F2F5F7]">
          Recent threads
        </h2>
        <div className="flex items-center gap-1">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="min-h-[44px] px-2.5 rounded-full text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94] hover:text-[#B81D3A] dark:hover:text-[#FF5C7A] transition-colors whitespace-nowrap"
            >
              Clear all
            </button>
          )}
          {inSheet && onCloseSheet && (
            <button
              type="button"
              onClick={onCloseSheet}
              aria-label="Close history"
              className="w-11 h-11 rounded-full flex items-center justify-center text-[#626F77] dark:text-[#7F8C94] hover:text-[#11161A] dark:hover:text-[#F2F5F7]"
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
          className="w-4 h-4 text-[#626F77] dark:text-[#7F8C94] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <label htmlFor={inSheet ? 'history-search-mobile' : 'history-search-desktop'} className="sr-only">
          Filter recent threads by title
        </label>
        <input
          id={inSheet ? 'history-search-mobile' : 'history-search-desktop'}
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Filter by title"
          className="w-full min-h-[42px] pl-9 pr-3 rounded-xl text-[13px] bg-[#EEF1F4] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#11161A] dark:text-[#F2F5F7] placeholder:text-[#626F77] dark:placeholder:text-[#7F8C94]"
        />
      </div>

      {/* Category filter pills when history contains multiple thread types */}
      {availableTypes.length >= 2 && (
        <div
          role="group"
          aria-label="Filter recent threads by type"
          className="flex flex-wrap gap-1.5 mb-3"
        >
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            aria-pressed={typeFilter === 'all'}
            className={`min-h-[38px] px-3 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
              typeFilter === 'all'
                ? 'bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113]'
                : 'bg-[#EEF1F4] dark:bg-[#0E1113] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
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
                className={`min-h-[38px] px-3 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113]'
                    : 'bg-[#EEF1F4] dark:bg-[#0E1113] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
                }`}
              >
                {threadType}
              </button>
            );
          })}
        </div>
      )}

      {entries.length === 0 ? (
        <p className="text-[13px] text-[#626F77] dark:text-[#7F8C94] py-4 leading-relaxed">
          Your last 10 summarized threads will show up here.
        </p>
      ) : filtered.length === 0 ? (
        <p className="text-[13px] text-[#626F77] dark:text-[#7F8C94] py-4">
          {query ? `No threads match “${searchQuery}”.` : `No ${typeFilter} threads saved.`}
        </p>
      ) : (
        <ul className="space-y-1.5 overflow-y-auto pr-0.5">
          {filtered.map((entry) => {
            const isActive = entry.id === activeId;
            const avatarColor = getThreadTypeColor(entry.result.thread_type);
            const initial = getThreadTypeInitial(entry.result.thread_type);
            return (
              <li
                key={entry.id}
                className={`group rounded-[14px] p-1.5 border transition-colors ${
                  isActive
                    ? 'bg-[#FF4500]/[0.07] border-[#FF4500]/30 dark:bg-[#22292D] dark:border-[#3A454B]'
                    : 'border-transparent hover:bg-[#F6F7F8] dark:hover:bg-[#1E2529]'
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
                  className="w-full min-h-[44px] flex items-start gap-2.5 text-left px-1.5 pt-1 pb-0.5 rounded-[10px]"
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: avatarColor }}
                    className="w-7 h-7 rounded-full shrink-0 mt-0.5 flex items-center justify-center text-white text-[13px] font-bold"
                  >
                    {initial}
                  </span>
                  <span className="min-w-0 flex-1 text-[14px] font-semibold leading-snug text-[#11161A] dark:text-[#F2F5F7] line-clamp-2">
                    {entry.title}
                  </span>
                </button>
                <div className="flex items-center justify-between gap-1 pl-10 pr-0.5">
                  <span className="text-[13px] text-[#626F77] dark:text-[#7F8C94] tabular-nums truncate">
                    {entry.pinned ? 'Pinned · ' : ''}
                    {entry.result.thread_type} · {formatRelativeTime(entry.date)}
                  </span>
                  <div className="flex items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => onTogglePin(entry.id)}
                      aria-label={entry.pinned ? `Unpin "${entry.title}"` : `Pin "${entry.title}"`}
                      aria-pressed={Boolean(entry.pinned)}
                      title={entry.pinned ? 'Unpin' : 'Pin'}
                      className={`w-10 h-11 shrink-0 rounded-full flex items-center justify-center transition-colors ${
                        entry.pinned
                          ? 'text-[#FF4500]'
                          : 'text-[#626F77] dark:text-[#7F8C94] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(entry.id)}
                      aria-label={`Delete "${entry.title}"`}
                      title="Delete"
                      className="w-10 h-11 shrink-0 rounded-full flex items-center justify-center text-[#626F77] dark:text-[#7F8C94] hover:text-[#B81D3A] dark:hover:text-[#FF5C7A] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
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
      className="hidden min-[900px]:block sticky top-[84px] w-[240px] shrink-0"
    >
      <div className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-4 max-h-[calc(100vh-108px)] flex flex-col">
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
      <div className="relative z-10 rounded-t-[20px] border-t border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-5 max-h-[80vh] flex flex-col">
        <div
          aria-hidden="true"
          className="w-10 h-1 rounded-full bg-[#E1E5E8] dark:bg-[#2A3236] mx-auto mb-3"
        />
        <HistoryListBody {...rest} inSheet onCloseSheet={onClose} />
      </div>
    </div>
  );
}
