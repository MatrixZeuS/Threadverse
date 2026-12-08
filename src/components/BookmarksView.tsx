import { useState, type FormEvent } from 'react';
import {
  Bookmark,
  ExternalLink,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { BookmarkItem } from '../types/thread';
import {
  buildGoogleSearchUrl,
  formatDisplayDomain,
  getDomainMonogram,
  safeHttpUrl,
} from '../utils/links';
import { formatRelativeTime } from '../utils/threadParser';
import { getMentionColor } from '../utils/categoryTheme';

interface BookmarksViewProps {
  bookmarks: BookmarkItem[];
  onAddBookmark: (item: Omit<BookmarkItem, 'id' | 'savedAt'>) => void;
  onDeleteBookmark: (id: string) => void;
  onClearBookmarks: () => void;
  onSummarizeUrl: (url: string) => void;
  onSearchQuery: (query: string) => void;
  onGoToSearch: () => void;
}

export function BookmarksView({
  bookmarks,
  onAddBookmark,
  onDeleteBookmark,
  onClearBookmarks,
  onSummarizeUrl,
  onSearchQuery,
  onGoToSearch,
}: BookmarksViewProps) {
  const [filter, setFilter] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | BookmarkItem['sourceKind']>('all');
  const [newUrl, setNewUrl] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  const q = filter.trim().toLowerCase();
  const filtered = bookmarks.filter((b) => {
    const matchesKind = kindFilter === 'all' || b.sourceKind === kindFilter;
    const matchesQ =
      !q ||
      b.title.toLowerCase().includes(q) ||
      b.domain.toLowerCase().includes(q) ||
      (b.snippet || '').toLowerCase().includes(q);
    return matchesKind && matchesQ;
  });

  const handleManualAdd = (e: FormEvent) => {
    e.preventDefault();
    const safe = safeHttpUrl(newUrl);
    if (!safe) {
      setAddError('Enter a valid http:// or https:// URL.');
      return;
    }
    const domain = formatDisplayDomain(safe);
    onAddBookmark({
      title: newTitle.trim() || domain,
      url: safe,
      domain,
      sourceKind: 'thread',
      isDirect: true,
    });
    setNewUrl('');
    setNewTitle('');
    setAddError(null);
  };

  return (
    <div className="w-full max-w-[1060px] mx-auto px-4 sm:px-6 py-7 space-y-6 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#DCE2E7] dark:border-[#20272F]">
        <div>
          <h1 className="font-display text-[26px] sm:text-[32px] font-bold tracking-tight text-[#0F1419] dark:text-[#EFF3F6]">
            Bookmarks
          </h1>
          <p className="mt-1 text-[14.5px] text-[#5C6873] dark:text-[#86939E] tabular-nums">
            {bookmarks.length} saved {bookmarks.length === 1 ? 'link' : 'links'} for reading or summarizing later
          </p>
        </div>
        {bookmarks.length > 0 && (
          <button
            type="button"
            onClick={onClearBookmarks}
            className="min-h-[40px] px-3.5 rounded-lg text-[13px] font-medium text-[#5C6873] dark:text-[#86939E] hover:text-[#C4263E] dark:hover:text-[#FF6B81] hover:bg-[#E9EDF1] dark:hover:bg-[#1B222A] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear all</span>
          </button>
        )}
      </div>

      {/* Quick save URL bar */}
      <form
        onSubmit={handleManualAdd}
        className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4"
      >
        <p className="text-[13px] font-semibold text-[#0F1419] dark:text-[#EFF3F6] mb-2.5">
          Save a link to your reading list
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-6">
            <label htmlFor="bookmark-url-input" className="sr-only">
              URL to bookmark
            </label>
            <input
              id="bookmark-url-input"
              type="url"
              value={newUrl}
              onChange={(e) => {
                setNewUrl(e.target.value);
                if (addError) setAddError(null);
              }}
              placeholder="https://www.reddit.com/r/..."
              className="w-full min-h-[42px] px-3.5 rounded-lg text-[14px] border border-[#DCE2E7] dark:border-[#262F38] bg-[#F7F8FA] dark:bg-[#0B0E11] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#65727D] dark:placeholder:text-[#7E8B96]"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="bookmark-title-input" className="sr-only">
              Optional title
            </label>
            <input
              id="bookmark-title-input"
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Label (optional)"
              className="w-full min-h-[42px] px-3.5 rounded-lg text-[14px] border border-[#DCE2E7] dark:border-[#262F38] bg-[#F7F8FA] dark:bg-[#0B0E11] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#65727D] dark:placeholder:text-[#7E8B96]"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={!newUrl.trim()}
              className="w-full min-h-[42px] px-4 rounded-lg text-[13px] font-semibold bg-[#0F1419] text-white dark:bg-[#EFF3F6] dark:text-[#0B0E11] hover:opacity-90 disabled:opacity-45 inline-flex items-center justify-center gap-1.5 transition-opacity whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>
        </div>
        {addError && (
          <p role="alert" className="mt-2 text-[13px] text-[#C4263E] dark:text-[#FF6B81]">
            {addError}
          </p>
        )}
      </form>

      {/* Filter row */}
      {bookmarks.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-[380px]">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-[#5C6873] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <label htmlFor="bookmarks-filter" className="sr-only">
              Filter bookmarks
            </label>
            <input
              id="bookmarks-filter"
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter by title or domain…"
              className="w-full min-h-[40px] pl-9 pr-3 rounded-lg text-[13.5px] border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#65727D]"
            />
          </div>

          <div
            role="group"
            aria-label="Filter bookmarks by origin"
            className="inline-flex rounded-lg p-0.5 border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F]"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'search', label: 'Search' },
                { id: 'thread', label: 'Threads' },
                { id: 'extracted', label: 'Extracted' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={kindFilter === opt.id}
                onClick={() => setKindFilter(opt.id)}
                className={`min-h-[34px] px-3 rounded-md text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                  kindFilter === opt.id
                    ? 'bg-[#0F1419] text-white dark:bg-[#EFF3F6] dark:text-[#0B0E11]'
                    : 'text-[#5C6873] dark:text-[#86939E] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* List / empty state */}
      {bookmarks.length === 0 ? (
        <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-10 text-center space-y-3">
          <Bookmark className="w-6 h-6 text-[#6E7A85] mx-auto" aria-hidden="true" />
          <h2 className="text-[17px] font-semibold text-[#0F1419] dark:text-[#EFF3F6]">
            No bookmarks saved yet
          </h2>
          <p className="text-[14px] text-[#5C6873] dark:text-[#86939E] max-w-[420px] mx-auto leading-relaxed">
            Save any link from web search results or extracted thread sources to open or summarize later.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToSearch}
              className="min-h-[42px] px-5 rounded-xl text-[14px] font-semibold bg-[#E8431B] text-white hover:bg-[#D13813] transition-colors"
            >
              Explore web search
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-[14px] text-[#5C6873] dark:text-[#86939E] py-6">
          No bookmarks match your filter.
        </p>
      ) : (
        <ul className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] divide-y divide-[#E7ECF0] dark:divide-[#20272F]">
          {filtered.map((item) => {
            const href = safeHttpUrl(item.url) || buildGoogleSearchUrl(item.title);
            const googleHref = buildGoogleSearchUrl(`${item.title} ${item.domain}`);
            return (
              <li key={item.id} className="p-4 flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1 flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: getMentionColor(item.domain) }}
                    className="w-7 h-7 rounded-md text-white text-[12px] font-bold flex items-center justify-center shrink-0 mt-0.5"
                  >
                    {getDomainMonogram(item.domain)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[15.5px] font-semibold text-[#1A56DB] dark:text-[#7EB2FF] hover:underline leading-snug inline-flex items-baseline gap-1.5"
                    >
                      <span>{item.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
                    </a>
                    <p className="mt-0.5 text-[12px] text-[#5C6873] dark:text-[#86939E] tabular-nums truncate">
                      <span className="font-mono">{item.domain}</span>
                      <span aria-hidden="true"> · </span>
                      <span>from {item.sourceKind}</span>
                      <span aria-hidden="true"> · </span>
                      <span>saved {formatRelativeTime(item.savedAt)}</span>
                    </p>
                    {item.snippet && (
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#33414D] dark:text-[#B5C0CA] line-clamp-2">
                        {item.snippet}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] font-medium text-[#5C6873] dark:text-[#86939E]">
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1"
                      >
                        <span>{item.isDirect ? 'Open page' : 'Open Google'}</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                      {item.isDirect && (
                        <button
                          type="button"
                          onClick={() => onSummarizeUrl(href)}
                          className="text-[#C73512] dark:text-[#FF7452] hover:underline inline-flex items-center gap-1"
                        >
                          <FileText className="w-3 h-3" aria-hidden="true" />
                          <span>Summarize</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSearchQuery(item.title)}
                        className="hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1"
                      >
                        <Search className="w-3 h-3" aria-hidden="true" />
                        <span>Search similar</span>
                      </button>
                      <a
                        href={googleHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-[#1A56DB] dark:hover:text-[#7EB2FF]"
                      >
                        Google
                      </a>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteBookmark(item.id)}
                  aria-label={`Remove bookmark "${item.title}"`}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[#5C6873] hover:text-[#C4263E] dark:hover:text-[#FF6B81] hover:bg-[#F1F4F7] dark:hover:bg-[#1B222A] shrink-0 transition-colors"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
