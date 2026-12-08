import { useState, type FormEvent, type RefObject } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  MessageSquareText,
  Newspaper,
  Search,
  ShoppingBag,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BookmarkItem,
  HistoryEntry,
  SearchHistoryItem,
  SearchScope,
  SearchTimeRange,
  WebSearchResponse,
  WebSearchResult,
} from '../types/thread';
import {
  buildGoogleSearchUrl,
  buildSiteGoogleSearchUrl,
  getDomainMonogram,
  safeHttpUrl,
} from '../utils/links';
import { formatRelativeTime } from '../utils/threadParser';
import { getMentionColor } from '../utils/categoryTheme';
import { LinkifiedText } from './LinkifiedText';

interface SearchEngineProps {
  query: string;
  scope: SearchScope;
  timeRange: SearchTimeRange;
  result: WebSearchResponse | null;
  isLoading: boolean;
  error: string | null;
  searchHistory: SearchHistoryItem[];
  savedThreads: HistoryEntry[];
  bookmarks: BookmarkItem[];
  searchInputRef?: RefObject<HTMLInputElement | null>;
  onQueryChange: (value: string) => void;
  onSearch: (nextQuery?: string, nextScope?: SearchScope, nextTimeRange?: SearchTimeRange) => void;
  onScopeChange: (scope: SearchScope) => void;
  onTimeRangeChange: (timeRange: SearchTimeRange) => void;
  onResetSearch: () => void;
  onSummarizeUrl: (url: string) => void;
  onToggleBookmark: (item: Omit<BookmarkItem, 'id' | 'savedAt'>) => void;
  onOpenSavedThread: (entry: HistoryEntry) => void;
  onRemoveSearchHistory: (query: string) => void;
  onClearSearchHistory: () => void;
  onSwitchToSummarize: () => void;
}

const SCOPE_TABS: Array<{
  id: SearchScope;
  label: string;
  icon: typeof Globe;
}> = [
  { id: 'all', label: 'All', icon: Globe },
  { id: 'discussions', label: 'Discussions', icon: MessageSquareText },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'tech', label: 'Tech & Docs', icon: Terminal },
  { id: 'shopping', label: 'Reviews', icon: ShoppingBag },
];

const TIME_OPTIONS: Array<{ id: SearchTimeRange; label: string }> = [
  { id: 'any', label: 'Any time' },
  { id: 'day', label: 'Past 24 hours' },
  { id: 'week', label: 'Past week' },
  { id: 'month', label: 'Past month' },
  { id: 'year', label: 'Past year' },
];

const STARTER_QUERIES: Array<{ query: string; scope: SearchScope; label: string }> = [
  {
    query: 'best ergonomic mesh office chair under 20000 reddit',
    scope: 'discussions',
    label: 'Discussions',
  },
  {
    query: 'Postgres vs SQLite for production web apps hacker news',
    scope: 'tech',
    label: 'Tech & Docs',
  },
  {
    query: 'noise cancelling headphones long term reliability review',
    scope: 'shopping',
    label: 'Reviews',
  },
  {
    query: 'latest open source AI model releases and benchmarks',
    scope: 'news',
    label: 'News',
  },
  {
    query: 'best mechanical keyboard switches for quiet office typing',
    scope: 'discussions',
    label: 'Discussions',
  },
  {
    query: 'TypeScript performance optimization guide monorepo',
    scope: 'tech',
    label: 'Tech & Docs',
  },
];

function isResultBookmarked(bookmarks: BookmarkItem[], url: string): boolean {
  return bookmarks.some((b) => b.url === url);
}

export function SearchEngine({
  query,
  scope,
  timeRange,
  result,
  isLoading,
  error,
  searchHistory,
  savedThreads,
  bookmarks,
  searchInputRef,
  onQueryChange,
  onSearch,
  onScopeChange,
  onTimeRangeChange,
  onResetSearch,
  onSummarizeUrl,
  onToggleBookmark,
  onOpenSavedThread,
  onRemoveSearchHistory,
  onClearSearchHistory,
  onSwitchToSummarize,
}: SearchEngineProps) {
  const [expandedPaa, setExpandedPaa] = useState<number | null>(0);
  const [overviewCollapsed, setOverviewCollapsed] = useState(false);
  const [copiedOverview, setCopiedOverview] = useState(false);

  const hasSubmittedView = isLoading || Boolean(result) || Boolean(error);
  const activeQuery = (result?.query || query).trim();

  const matchingSavedThreads = activeQuery
    ? savedThreads.filter((entry) => {
        const q = activeQuery.toLowerCase();
        return (
          entry.title.toLowerCase().includes(q) ||
          entry.result.tldr.toLowerCase().includes(q) ||
          entry.result.mentioned_items.some((m) => m.name.toLowerCase().includes(q))
        );
      })
    : [];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isLoading) return;
    setExpandedPaa(0);
    setOverviewCollapsed(false);
    onSearch(trimmed, scope, timeRange);
  };

  const handleQuickQuery = (q: string, s: SearchScope = scope) => {
    setExpandedPaa(0);
    setOverviewCollapsed(false);
    onQueryChange(q);
    onScopeChange(s);
    onSearch(q, s, timeRange);
  };

  const handleCopyOverview = async () => {
    if (!result?.overview) return;
    const text = [
      `${result.query}`,
      '',
      result.overview,
      ...(result.keyFacts.length > 0
        ? ['', ...result.keyFacts.map((f) => `- ${f}`)]
        : []),
      ...(result.sources.length > 0
        ? ['', 'Sources:', ...result.sources.map((s) => `[${s.id}] ${s.title} — ${s.url}`)]
        : []),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedOverview(true);
      window.setTimeout(() => setCopiedOverview(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  const handleToggleResultBookmark = (item: WebSearchResult) => {
    const safeUrl = safeHttpUrl(item.url) || item.googleUrl;
    onToggleBookmark({
      title: item.title,
      url: safeUrl,
      domain: item.domain,
      snippet: item.snippet,
      sourceKind: 'search',
      isDirect: item.isDirect,
    });
  };

  // ── Centered Google-style Search Home ─────────────────────────────────────
  if (!hasSubmittedView) {
    const liveGoogleHref = buildGoogleSearchUrl(query.trim() || 'online discussion threads');
    return (
      <div className="w-full max-w-[1320px] mx-auto px-2 sm:px-6 py-12 sm:py-20 min-[1024px]:py-24">
        <div className="max-w-[760px] mx-auto">
          <div className="text-center mb-9 sm:mb-11">
            <div
              aria-hidden="true"
              className="w-12 h-[3.5px] rounded-full bg-[#FF4500] mx-auto mb-6"
            />
            <h1 className="font-landing text-[clamp(2.2rem,5.2vw,3.35rem)] font-bold tracking-[-0.04em] leading-[1.06] text-[#0F1419] dark:text-white text-balance">
              Search the web &amp; real discussions
            </h1>
            <p className="mt-3.5 text-[15.5px] sm:text-[17px] leading-relaxed text-[#4E5A64] dark:text-[#A1A9B1] max-w-[560px] mx-auto text-balance">
              Live grounded answers, direct clickable sources, and one-click thread summaries from Reddit, Hacker News, and across the web.
            </p>
          </div>

          {/* Primary Google-style pill search bar */}
          <form onSubmit={handleSubmit} role="search" aria-label="Web search">
            <div className="tw-app-search-shell relative flex items-center rounded-full border border-[#D4DBE1] dark:border-white/[0.12] bg-[#FFFFFF] dark:bg-[#12151B] shadow-[0_12px_36px_-22px_rgba(0,0,0,0.55)] focus-within:border-[#FF4500] dark:focus-within:border-[#FF4500] transition-[border-color,box-shadow] duration-200">
              <Search
                aria-hidden="true"
                className="w-5 h-5 text-[#5C6873] dark:text-[#8E98A3] ml-5 sm:ml-6 shrink-0"
              />
              <label htmlFor="home-search-input" className="sr-only">
                Search the web or enter a topic
              </label>
              <input
                ref={searchInputRef}
                id="home-search-input"
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder="Search anything — products, errors, Reddit debates, news..."
                autoComplete="off"
                className="w-full min-h-[56px] sm:min-h-[62px] px-3.5 text-[15.5px] sm:text-[16px] bg-transparent text-[#0F1419] dark:text-white placeholder:text-[#65727D] dark:placeholder:text-[#7A848E] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => onQueryChange('')}
                  aria-label="Clear search query"
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#5C6873] dark:text-[#8E98A3] hover:text-[#0F1419] dark:hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                disabled={!query.trim()}
                className="m-1.5 min-h-[44px] sm:min-h-[48px] px-6 sm:px-7 rounded-full text-[14px] font-semibold bg-[#FF4500] text-white hover:bg-[#E03D00] active:scale-[0.98] disabled:opacity-40 transition-[background-color,transform,opacity] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4500]"
              >
                Search
              </button>
            </div>

            {/* Scope segmented tabs */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5">
              {SCOPE_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = scope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onScopeChange(tab.id)}
                    className={`min-h-[38px] px-4 rounded-full text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4500] ${
                      active
                        ? 'bg-[#0F1419] text-white dark:bg-white dark:text-[#0A0B0D]'
                        : 'text-[#4E5A64] dark:text-[#A1A9B1] hover:bg-[#E9EDF1] dark:hover:bg-white/[0.08] hover:text-[#0F1419] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Direct actions row below search box (like Google's secondary buttons) */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-[13px]">
              {query.trim() ? (
                <a
                  href={liveGoogleHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3.5 rounded-lg border border-[#D4DBE1] dark:border-[#2A323A] bg-[#FFFFFF] dark:bg-[#14191F] text-[#33414D] dark:text-[#B8C2CC] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1.5 font-medium transition-colors whitespace-nowrap"
                >
                  <span>Search “{query.trim().slice(0, 28)}{query.trim().length > 28 ? '…' : ''}” on Google</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={onSwitchToSummarize}
                  className="min-h-[38px] px-3.5 rounded-lg text-[#4E5A64] dark:text-[#9AA6B0] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:underline underline-offset-4 inline-flex items-center gap-1.5 font-medium transition-colors whitespace-nowrap"
                >
                  <span>Have a thread already? Paste text or URL to summarize</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </form>

          {/* Instant matching saved threads while typing */}
          {query.trim().length >= 2 && matchingSavedThreads.length > 0 && (
            <section
              aria-label="Matching saved threads"
              className="mt-6 rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] divide-y divide-[#E7ECF0] dark:divide-[#20272F]"
            >
              <div className="px-4 py-2.5 text-[12px] font-medium text-[#5C6873] dark:text-[#86939E]">
                Matching saved summaries ({matchingSavedThreads.length})
              </div>
              {matchingSavedThreads.slice(0, 3).map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onOpenSavedThread(entry)}
                  className="w-full px-4 py-3 text-left hover:bg-[#F3F5F7] dark:hover:bg-[#1A2028] transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#0F1419] dark:text-[#EFF3F6] truncate">
                      {entry.title}
                    </p>
                    <p className="text-[12px] text-[#5C6873] dark:text-[#86939E] truncate">
                      {entry.result.thread_type} · {entry.result.agreement_level}% consensus ·{' '}
                      {formatRelativeTime(entry.date)}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#5C6873] shrink-0" aria-hidden="true" />
                </button>
              ))}
            </section>
          )}

          {/* Recent searches */}
          {searchHistory.length > 0 && (
            <section aria-label="Recent searches" className="mt-10 pt-6 border-t border-[#E1E6EB] dark:border-[#1E252D]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-[13px] font-semibold text-[#4E5A64] dark:text-[#9AA6B0]">
                  Recent searches
                </h2>
                <button
                  type="button"
                  onClick={onClearSearchHistory}
                  className="text-[12px] font-medium text-[#5C6873] dark:text-[#86939E] hover:text-[#C4263E] dark:hover:text-[#FF6B81] transition-colors inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              </div>
              <ul className="divide-y divide-[#E7ECF0] dark:divide-[#1D242C]">
                {searchHistory.slice(0, 6).map((item) => (
                  <li key={item.query} className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickQuery(item.query, item.scope)}
                      className="flex-1 min-w-0 min-h-[42px] py-2 text-left flex items-center gap-2.5 text-[14px] text-[#1D2730] dark:text-[#D5DEE6] hover:text-[#E8431B] dark:hover:text-[#FF6B47] transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5 text-[#6E7A85] shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.query}</span>
                      <span className="text-[12px] text-[#6E7A85] dark:text-[#7A8793] shrink-0 hidden sm:inline">
                        · {item.scope}
                      </span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <a
                        href={buildGoogleSearchUrl(item.query)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open on Google"
                        aria-label={`Open "${item.query}" on Google`}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6E7A85] hover:text-[#1A56DB] dark:hover:text-[#7EB2FF] transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onRemoveSearchHistory(item.query)}
                        aria-label={`Remove "${item.query}" from recent searches`}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-[#6E7A85] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] transition-colors"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Curated starter queries */}
          <section aria-label="Popular searches" className="mt-10 pt-6 border-t border-[#E1E6EB] dark:border-[#1E252D]">
            <h2 className="text-[13px] font-semibold text-[#4E5A64] dark:text-[#9AA6B0] mb-3">
              Try searching
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1">
              {STARTER_QUERIES.map((item) => (
                <button
                  key={item.query}
                  type="button"
                  onClick={() => handleQuickQuery(item.query, item.scope)}
                  className="group min-h-[44px] py-2.5 text-left border-b border-[#E7ECF0] dark:border-[#1D242C] flex items-center justify-between gap-3 hover:border-[#E8431B]/50 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-[#1D2730] dark:text-[#DCE4EB] group-hover:text-[#E8431B] dark:group-hover:text-[#FF6B47] truncate transition-colors">
                      {item.query}
                    </p>
                    <p className="text-[12px] text-[#6E7A85] dark:text-[#7A8793]">
                      {item.label}
                    </p>
                  </div>
                  <ArrowUpRight
                    className="w-4 h-4 text-[#6E7A85] group-hover:text-[#E8431B] shrink-0 transition-colors"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // ── Google-style SERP Results View ────────────────────────────────────────
  const directCount = result ? result.results.filter((r) => r.isDirect).length : 0;
  const googleSerpUrl = result?.googleSearchUrl || buildGoogleSearchUrl(activeQuery);

  return (
    <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 pt-5 pb-12">
      {/* Top query bar & filters */}
      <div className="pb-4 border-b border-[#DCE2E7] dark:border-white/[0.08]">
        <form
          onSubmit={handleSubmit}
          role="search"
          aria-label="Refine web search"
          className="flex items-center gap-2 max-w-[820px]"
        >
          <div className="tw-app-search-shell relative flex-1 flex items-center rounded-full border border-[#D4DBE1] dark:border-white/[0.12] bg-[#FFFFFF] dark:bg-[#12151B] focus-within:border-[#FF4500] dark:focus-within:border-[#FF4500] transition-[border-color,box-shadow]">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-[#5C6873] dark:text-[#8E98A3] ml-4 shrink-0"
            />
            <label htmlFor="serp-search-input" className="sr-only">
              Search query
            </label>
            <input
              ref={searchInputRef}
              id="serp-search-input"
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search the web..."
              className="w-full min-h-[46px] px-3 text-[15px] bg-transparent text-[#0F1419] dark:text-white placeholder:text-[#65727D] dark:placeholder:text-[#7A848E] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Clear search query"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#5C6873] hover:text-[#0F1419] dark:hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={!query.trim() || isLoading}
              className="m-1 min-h-[38px] px-5 rounded-full text-[13px] font-semibold bg-[#FF4500] text-white hover:bg-[#E03D00] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4500]"
            >
              {isLoading ? 'Searching…' : 'Search'}
            </button>
          </div>
          <button
            type="button"
            onClick={onResetSearch}
            className="hidden sm:inline-flex min-h-[46px] px-4 rounded-full text-[13px] font-medium text-[#5C6873] dark:text-[#A1A9B1] hover:text-[#0F1419] dark:hover:text-white hover:bg-[#E9EDF1] dark:hover:bg-white/[0.07] items-center transition-colors whitespace-nowrap shrink-0"
          >
            Home
          </button>
        </form>

        {/* Scope tabs + Time filter + Open on Google */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Search category"
            className="flex items-center gap-1 overflow-x-auto pb-0.5"
          >
            {SCOPE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = scope === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    onScopeChange(tab.id);
                    if (activeQuery) {
                      onSearch(activeQuery, tab.id, timeRange);
                    }
                  }}
                  className={`min-h-[38px] px-3 text-[13px] font-medium inline-flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#E8431B] text-[#0F1419] dark:text-[#EFF3F6]'
                      : 'border-transparent text-[#5C6873] dark:text-[#86939E] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative">
              <label htmlFor="serp-time-range" className="sr-only">
                Time range
              </label>
              <select
                id="serp-time-range"
                value={timeRange}
                onChange={(e) => {
                  const next = e.target.value as SearchTimeRange;
                  onTimeRangeChange(next);
                  if (activeQuery) {
                    onSearch(activeQuery, scope, next);
                  }
                }}
                className="appearance-none min-h-[36px] pl-3 pr-8 rounded-lg text-[13px] font-medium border border-[#DCE2E7] dark:border-[#262F38] bg-[#FFFFFF] dark:bg-[#14191F] text-[#2C3740] dark:text-[#C8D2DC]"
              >
                {TIME_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="w-3.5 h-3.5 text-[#5C6873] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
            </div>

            <a
              href={googleSerpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-3 rounded-lg text-[13px] font-medium text-[#1A56DB] dark:text-[#7EB2FF] hover:bg-[#E9EDF1] dark:hover:bg-[#1B222A] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Open on Google</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      {/* Loading skeleton */}
      {isLoading && (
        <div
          aria-live="polite"
          aria-busy="true"
          className="mt-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_310px] gap-8 items-start"
        >
          <div className="space-y-6">
            <div className="relative overflow-hidden rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-5 space-y-3">
              <div
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[3px] overflow-hidden bg-[#E8431B]/20"
              >
                <div className="loading-accent-bar h-full w-2/5 bg-[#E8431B]" />
              </div>
              <p className="text-[13px] font-medium text-[#E8431B]">
                Searching live web sources for “{query.trim()}”…
              </p>
              <div className="skeleton-pulse h-4 w-full rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
              <div className="skeleton-pulse h-4 w-11/12 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
              <div className="skeleton-pulse h-4 w-3/4 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
            </div>

            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="space-y-2 py-2">
                <div className="skeleton-pulse h-3.5 w-48 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
                <div className="skeleton-pulse h-5 w-3/4 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
                <div className="skeleton-pulse h-4 w-full rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
                <div className="skeleton-pulse h-4 w-5/6 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
              </div>
            ))}
          </div>
          <aside className="hidden lg:block rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4 space-y-3">
            <div className="skeleton-pulse h-4 w-32 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
            <div className="skeleton-pulse h-10 w-full rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
            <div className="skeleton-pulse h-10 w-full rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
            <div className="skeleton-pulse h-10 w-full rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
          </aside>
        </div>
      )}

      {/* Error state (always keeps paste-thread shortcut & Google fallback link) */}
      {!isLoading && error && (() => {
        const isMonthlyLimit = /monthly|for this month/i.test(error);
        const isRateLimit = /hourly limit|daily limit|rate limit/i.test(error);
        const isUnconfigured = /owner needs to set the API keys/i.test(error);
        const displayError = isMonthlyLimit
          ? 'Search limit reached for this month. You can still paste a thread or a link.'
          : isRateLimit || isUnconfigured
            ? error
            : 'No results found. Try different words, or paste the thread text.';
        return (
          <div
            role="alert"
            className="mt-6 max-w-[760px] rounded-xl border border-[#E03B56]/35 bg-[#E03B56]/10 p-5 space-y-3"
          >
            <div className="flex items-start gap-2.5 text-[14px] text-[#8F152D] dark:text-[#FFD6DE]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{displayError}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onSwitchToSummarize}
                className="min-h-[40px] px-4 rounded-lg text-[13px] font-semibold bg-[#FF4500] text-white hover:bg-[#E03D00] transition-colors inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Paste thread or link</span>
              </button>
              {!isMonthlyLimit && (
                <button
                  type="button"
                  onClick={() => onSearch(activeQuery, scope, timeRange)}
                  className="min-h-[40px] px-4 rounded-lg text-[13px] font-semibold bg-[#0F1419] text-white dark:bg-[#EFF3F6] dark:text-[#0B0E11] hover:opacity-90 transition-opacity"
                >
                  Try again
                </button>
              )}
              <a
                href={googleSerpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-4 rounded-lg text-[13px] font-semibold border border-[#D4DBE1] dark:border-[#2A323A] bg-[#FFFFFF] dark:bg-[#14191F] text-[#1A56DB] dark:text-[#7EB2FF] inline-flex items-center gap-1.5 hover:underline"
              >
                <span>Search on Google instead</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        );
      })()}

      {/* Populated SERP */}
      {!isLoading && result && (
        <div className="mt-4 animate-fade-up">
          {/* Quiet unboxed result metadata line */}
          <p className="text-[12.5px] text-[#5C6873] dark:text-[#86939E] tabular-nums mb-5">
            {result.results.length} {result.results.length === 1 ? 'result' : 'results'}
            <span aria-hidden="true"> · </span>
            {directCount} verified direct {directCount === 1 ? 'source' : 'sources'}
            <span aria-hidden="true"> · </span>
            {(result.durationMs / 1000).toFixed(2)}s
            <span aria-hidden="true"> · </span>
            {result.provider === 'Tavily'
              ? 'Tavily Web Search (direct verified links)'
              : result.provider === 'Web Index'
                ? 'Live Web Index (direct verified links)'
                : result.provider === 'OpenRouter' && result.grounded
                  ? 'OpenRouter with Web Search'
                  : result.grounded
                    ? `${result.provider} with live web search`
                    : `${result.provider} (links open Google Search)`}
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_316px] gap-8 items-start">
            {/* Main column */}
            <div className="min-w-0 space-y-7">
              {/* AI Overview panel */}
              {result.overview.trim().length > 0 && (
              <section
                aria-labelledby="ai-overview-heading"
                className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2
                      id="ai-overview-heading"
                      className="text-[14px] font-bold text-[#0F1419] dark:text-[#EFF3F6]"
                    >
                      Overview
                    </h2>
                    <span className="text-[12px] text-[#5C6873] dark:text-[#86939E] truncate">
                      · {result.grounded ? 'Synthesized from live web sources' : 'Generated overview'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyOverview}
                      aria-label="Copy overview"
                      className="min-h-[34px] px-2.5 rounded-lg text-[12px] font-medium text-[#5C6873] dark:text-[#86939E] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:bg-[#EEF2F5] dark:hover:bg-[#1E262F] inline-flex items-center gap-1 transition-colors"
                    >
                      {copiedOverview ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#12804A] dark:text-[#3DDC84]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverviewCollapsed((prev) => !prev)}
                      aria-expanded={!overviewCollapsed}
                      aria-label={overviewCollapsed ? 'Expand overview' : 'Collapse overview'}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5C6873] dark:text-[#86939E] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:bg-[#EEF2F5] dark:hover:bg-[#1E262F] transition-colors"
                    >
                      {overviewCollapsed ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronUp className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {!overviewCollapsed && (
                  <>
                    <p className="mt-3 text-[15.5px] leading-[1.68] text-[#1D2730] dark:text-[#DFE6EC] whitespace-pre-line">
                      <LinkifiedText text={result.overview} />
                    </p>

                    {result.keyFacts.length > 0 && (
                      <ul className="mt-4 pt-3.5 border-t border-[#E7ECF0] dark:border-[#20272F] space-y-1.5 pl-4 list-disc marker:text-[#8A96A1] text-[14px] leading-relaxed text-[#33414D] dark:text-[#B8C2CC]">
                        {result.keyFacts.map((fact, idx) => (
                          <li key={idx}>
                            <LinkifiedText text={fact} />
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* Inline clickable source citation links */}
                    {result.sources.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-[#E7ECF0] dark:border-[#20272F] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px]">
                        <span className="text-[#5C6873] dark:text-[#86939E] font-medium">
                          Sources:
                        </span>
                        {result.sources.slice(0, 6).map((src) => (
                          <a
                            key={src.id}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={src.title}
                            className="inline-flex items-center gap-1 text-[#1A56DB] dark:text-[#7EB2FF] hover:underline underline-offset-2 font-medium"
                          >
                            <span className="font-mono text-[11px] opacity-75">[{src.id}]</span>
                            <span className="max-w-[180px] truncate">{src.domain}</span>
                            <ExternalLink className="w-3 h-3 opacity-70 shrink-0" aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
              )}

              {/* Matching local saved thread summaries */}
              {matchingSavedThreads.length > 0 && (
                <section aria-label="From your saved summaries" className="space-y-2">
                  <h2 className="text-[13px] font-semibold text-[#5C6873] dark:text-[#86939E]">
                    From your saved summaries
                  </h2>
                  <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] divide-y divide-[#E7ECF0] dark:divide-[#20272F]">
                    {matchingSavedThreads.slice(0, 3).map((entry) => (
                      <div
                        key={entry.id}
                        className="px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenSavedThread(entry)}
                          className="min-w-0 flex-1 text-left group"
                        >
                          <p className="text-[14.5px] font-semibold text-[#1A56DB] dark:text-[#7EB2FF] group-hover:underline truncate">
                            {entry.title}
                          </p>
                          <p className="mt-0.5 text-[12.5px] text-[#5C6873] dark:text-[#86939E] truncate tabular-nums">
                            Saved {formatRelativeTime(entry.date)} · {entry.result.thread_type} ·{' '}
                            {entry.result.agreement_level}% consensus
                          </p>
                        </button>
                        {safeHttpUrl(entry.sourceUrl) && (
                          <a
                            href={safeHttpUrl(entry.sourceUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-2.5 rounded-lg text-[12px] font-medium text-[#5C6873] dark:text-[#86939E] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1 shrink-0"
                          >
                            <span>Source</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Clickable thread cards */}
              <section aria-label="Web search results" className="space-y-3">
                {result.results.length === 0 ? (
                  <div className="rounded-xl border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#12151B] py-10 px-6 text-center space-y-4">
                    <p className="text-[15px] text-[#33414D] dark:text-[#B5C0CA]">
                      No results found. Try different words, or paste the thread text.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={onSwitchToSummarize}
                        className="min-h-[42px] px-4 rounded-xl text-[13.5px] font-semibold bg-[#FF4500] text-white hover:bg-[#E03D00] inline-flex items-center gap-1.5 transition-colors"
                      >
                        <FileText className="w-4 h-4" aria-hidden="true" />
                        <span>Paste thread text</span>
                      </button>
                      <a
                        href={googleSerpUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[42px] px-4 rounded-xl text-[13.5px] font-semibold border border-[#D4DBE1] dark:border-[#2A323A] bg-[#FFFFFF] dark:bg-[#14191F] text-[#1A56DB] dark:text-[#7EB2FF] inline-flex items-center gap-1.5 hover:underline transition-colors"
                      >
                        <span>View live results on Google</span>
                        <ExternalLink className="w-4 h-4" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                ) : (
                  result.results.map((item) => {
                    const href = safeHttpUrl(item.url) || item.googleUrl;
                    const bookmarked = isResultBookmarked(bookmarks, href);
                    const monogramBg = getMentionColor(item.domain);
                    return (
                      <article
                        key={item.id}
                        className="group rounded-xl border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#12151B] p-4 sm:p-5 hover:border-[#FF4500]/45 dark:hover:border-[#FF4500]/45 transition-colors"
                      >
                        {/* Site identity & breadcrumb path (clickable to source) */}
                        <div className="flex items-center justify-between gap-2 mb-2 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: monogramBg }}
                              className="w-6 h-6 rounded-md text-white text-[11px] font-bold flex items-center justify-center shrink-0"
                            >
                              {getDomainMonogram(item.domain)}
                            </span>
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-w-0 flex items-center gap-1.5 text-[12.5px] text-[#4E5A64] dark:text-[#9AA6B0] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] transition-colors truncate"
                            >
                              <span className="font-medium text-[#1D2730] dark:text-[#DCE4EB] shrink-0">
                                {item.domain}
                              </span>
                              <span aria-hidden="true" className="opacity-50 shrink-0">
                                ·
                              </span>
                              <span className="truncate font-mono text-[11.5px]">
                                {item.displayPath}
                              </span>
                            </a>
                            {item.sourceIndex && (
                              <span className="text-[11.5px] font-mono text-[#6E7A85] dark:text-[#7A8793] shrink-0 tabular-nums">
                                [{item.sourceIndex}]
                              </span>
                            )}
                          </div>
                          {item.isDiscussion && (
                            <span className="text-[11.5px] font-medium text-[#FF4500] shrink-0">
                              Thread
                            </span>
                          )}
                        </div>

                        {/* Clickable headline */}
                        <h3 className="text-[17.5px] sm:text-[18.5px] font-semibold leading-snug">
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#0F1419] dark:text-[#EFF3F6] group-hover:text-[#1A56DB] dark:group-hover:text-[#8BBCFF] hover:underline underline-offset-2 inline-flex items-baseline gap-1.5 transition-colors"
                          >
                            <span>{item.title}</span>
                          </a>
                        </h3>

                        {/* Snippet */}
                        <p className="mt-1.5 text-[14px] sm:text-[14.5px] leading-[1.6] text-[#33414D] dark:text-[#B5C0CA] max-w-[72ch]">
                          {item.publishedHint && (
                            <span className="text-[#65727D] dark:text-[#86939E]">
                              {item.publishedHint} —{' '}
                            </span>
                          )}
                          <LinkifiedText text={item.snippet} />
                        </p>

                        {/* Thread card action bar */}
                        <div className="mt-3.5 pt-3 border-t border-[#E7ECF0] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5 text-[12.5px] font-medium text-[#5C6873] dark:text-[#86939E]">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                            {item.isDirect && (
                              <button
                                type="button"
                                onClick={() => onSummarizeUrl(href)}
                                className="min-h-[34px] px-3.5 rounded-full bg-[#FF4500] text-white hover:bg-[#E03D00] active:scale-[0.98] inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-[background-color,transform] whitespace-nowrap"
                              >
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Summarize this</span>
                              </button>
                            )}

                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1 transition-colors"
                            >
                              <span>{item.isDirect ? 'Open thread' : 'Find on Google'}</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>

                            {item.isDirect && (
                              <a
                                href={item.googleUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-[#1A56DB] dark:hover:text-[#7EB2FF] inline-flex items-center gap-1 transition-colors"
                              >
                                <span>Google results</span>
                              </a>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleToggleResultBookmark(item)}
                            aria-pressed={bookmarked}
                            className={`inline-flex items-center gap-1 transition-colors ${
                              bookmarked
                                ? 'text-[#0F1419] dark:text-[#EFF3F6]'
                                : 'hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                            }`}
                          >
                            {bookmarked ? (
                              <>
                                <BookmarkCheck className="w-3.5 h-3.5 text-[#E8431B]" aria-hidden="true" />
                                <span>Saved</span>
                              </>
                            ) : (
                              <>
                                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Save</span>
                              </>
                            )}
                          </button>
                        </div>
                      </article>
                    );
                  })
                )}
              </section>

              {/* People also ask accordion */}
              {result.peopleAlsoAsk.length > 0 && (
                <section
                  aria-labelledby="paa-heading"
                  className="pt-2"
                >
                  <h2
                    id="paa-heading"
                    className="font-display text-[18px] font-bold text-[#0F1419] dark:text-[#EFF3F6] mb-3"
                  >
                    People also ask
                  </h2>
                  <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] divide-y divide-[#E7ECF0] dark:divide-[#20272F]">
                    {result.peopleAlsoAsk.map((item, idx) => {
                      const open = expandedPaa === idx;
                      return (
                        <div key={item.question}>
                          <button
                            type="button"
                            aria-expanded={open}
                            onClick={() => setExpandedPaa(open ? null : idx)}
                            className="w-full min-h-[48px] px-4 py-3 text-left flex items-center justify-between gap-3 text-[14.5px] font-medium text-[#0F1419] dark:text-[#EFF3F6] hover:bg-[#F3F5F7] dark:hover:bg-[#1A2028] transition-colors"
                          >
                            <span>{item.question}</span>
                            {open ? (
                              <ChevronUp className="w-4 h-4 text-[#5C6873] shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-[#5C6873] shrink-0" aria-hidden="true" />
                            )}
                          </button>
                          {open && (
                            <div className="px-4 pb-4 text-[14px] leading-relaxed text-[#33414D] dark:text-[#B8C2CC] space-y-2.5">
                              <p>
                                <LinkifiedText text={item.answer} />
                              </p>
                              <div className="flex flex-wrap items-center gap-4 text-[12.5px] font-medium">
                                <button
                                  type="button"
                                  onClick={() => handleQuickQuery(item.question, scope)}
                                  className="text-[#E8431B] dark:text-[#FF7452] hover:underline inline-flex items-center gap-1"
                                >
                                  <Search className="w-3 h-3" aria-hidden="true" />
                                  <span>Search this question</span>
                                </button>
                                <a
                                  href={buildGoogleSearchUrl(item.question)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#1A56DB] dark:text-[#7EB2FF] hover:underline inline-flex items-center gap-1"
                                >
                                  <span>Search on Google</span>
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                </a>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Related searches */}
              {result.relatedQueries.length > 0 && (
                <section aria-labelledby="related-searches-heading" className="pt-2">
                  <h2
                    id="related-searches-heading"
                    className="font-display text-[18px] font-bold text-[#0F1419] dark:text-[#EFF3F6] mb-3"
                  >
                    Related searches
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {result.relatedQueries.map((rq) => (
                      <div
                        key={rq}
                        className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] flex items-center justify-between gap-2 px-3.5 hover:border-[#B6C2CC] dark:hover:border-[#394552] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => handleQuickQuery(rq, scope)}
                          className="flex-1 min-w-0 min-h-[44px] py-2 text-left text-[13.5px] font-medium text-[#1D2730] dark:text-[#DCE4EB] hover:text-[#E8431B] dark:hover:text-[#FF7452] flex items-center gap-2 transition-colors"
                        >
                          <Search className="w-3.5 h-3.5 text-[#6E7A85] shrink-0" aria-hidden="true" />
                          <span className="truncate">{rq}</span>
                        </button>
                        <a
                          href={buildGoogleSearchUrl(rq)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Open "${rq}" on Google`}
                          aria-label={`Open "${rq}" on Google`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6E7A85] hover:text-[#1A56DB] dark:hover:text-[#7EB2FF] shrink-0 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* Right rail: Verified sources + Search externally */}
            <aside aria-label="Sources and external search" className="space-y-4 lg:sticky lg:top-[84px]">
              {/* Verified grounded sources */}
              <section className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4">
                <div className="flex items-baseline justify-between gap-2 mb-3">
                  <h2 className="text-[14px] font-bold text-[#0F1419] dark:text-[#EFF3F6]">
                    Verified sources
                  </h2>
                  <span className="text-[12px] font-mono tabular-nums text-[#5C6873] dark:text-[#86939E]">
                    {result.sources.length}
                  </span>
                </div>

                {result.sources.length > 0 ? (
                  <ul className="divide-y divide-[#E7ECF0] dark:divide-[#20272F]">
                    {result.sources.map((src) => {
                      const saved = isResultBookmarked(bookmarks, src.url);
                      return (
                        <li key={src.id} className="py-2.5 first:pt-0 last:pb-0">
                          <div className="flex items-start justify-between gap-2">
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-w-0 flex-1 group"
                            >
                              <p className="text-[13px] font-semibold text-[#1A56DB] dark:text-[#7EB2FF] group-hover:underline line-clamp-2 leading-snug">
                                <span className="font-mono text-[11px] text-[#6E7A85] dark:text-[#7A8793] mr-1.5">
                                  [{src.id}]
                                </span>
                                {src.title}
                              </p>
                              <p className="mt-0.5 text-[11.5px] font-mono text-[#5C6873] dark:text-[#86939E] truncate">
                                {src.domain}
                              </p>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                onToggleBookmark({
                                  title: src.title,
                                  url: src.url,
                                  domain: src.domain,
                                  sourceKind: 'search',
                                  isDirect: true,
                                })
                              }
                              aria-label={saved ? `Remove ${src.title} bookmark` : `Bookmark ${src.title}`}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5C6873] hover:text-[#E8431B] shrink-0 transition-colors"
                            >
                              {saved ? (
                                <BookmarkCheck className="w-3.5 h-3.5 text-[#E8431B]" aria-hidden="true" />
                              ) : (
                                <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-[13px] text-[#5C6873] dark:text-[#86939E] leading-relaxed">
                    Every result links directly to its live Google Search page.
                  </p>
                )}
              </section>

              {/* Quick direct external engines */}
              <section className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4">
                <h2 className="text-[14px] font-bold text-[#0F1419] dark:text-[#EFF3F6] mb-2.5">
                  Search directly on
                </h2>
                <ul className="space-y-1 text-[13px]">
                  {[
                    { label: 'Google Web', href: buildGoogleSearchUrl(result.query) },
                    {
                      label: 'Reddit via Google',
                      href: buildSiteGoogleSearchUrl('reddit.com', result.query),
                    },
                    {
                      label: 'Hacker News via Google',
                      href: buildSiteGoogleSearchUrl('news.ycombinator.com', result.query),
                    },
                    {
                      label: 'Stack Overflow via Google',
                      href: buildSiteGoogleSearchUrl('stackoverflow.com', result.query),
                    },
                    {
                      label: 'GitHub via Google',
                      href: buildSiteGoogleSearchUrl('github.com', result.query),
                    },
                    {
                      label: 'Wikipedia via Google',
                      href: buildSiteGoogleSearchUrl('wikipedia.org', result.query),
                    },
                  ].map((engine) => (
                    <li key={engine.label}>
                      <a
                        href={engine.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] px-2.5 -mx-2.5 rounded-lg flex items-center justify-between gap-2 text-[#2C3740] dark:text-[#C8D2DC] hover:bg-[#F1F4F7] dark:hover:bg-[#1B222A] hover:text-[#1A56DB] dark:hover:text-[#7EB2FF] transition-colors font-medium"
                      >
                        <span>{engine.label}</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-65 shrink-0" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
