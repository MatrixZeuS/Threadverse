import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { History } from 'lucide-react';
import type {
  ActualProvider,
  AppView,
  BookmarkItem,
  FollowUpTurn,
  HistoryEntry,
  InputMode,
  SearchHistoryItem,
  SearchScope,
  SearchTimeRange,
  SummaryOptions,
  ThreadImage,
  ThreadSummary,
  WebSearchResponse,
} from './types/thread';
import {
  addHistoryEntry,
  addSearchHistoryItem,
  clearBookmarks,
  clearHistory,
  clearSearchHistory,
  deleteBookmarkItem,
  deleteHistoryEntry,
  loadBookmarks,
  loadHistory,
  loadSearchHistory,
  loadTheme,
  removeSearchHistoryItem,
  saveTheme,
  toggleBookmarkItem,
  updateHistoryEntry,
} from './utils/storage';
import {
  extractImageUrlsFromText,
  isSingleHttpUrl,
  truncateThreadInput,
} from './utils/threadParser';
import {
  ApiClientError,
  askFollowUpViaServer,
  prefetchLinkViaServer,
  searchWebViaServer,
  summarizeViaServer,
  type PrefetchResponse,
  type SummarizeStage,
} from './utils/apiClient';
import { TopBar } from './components/TopBar';
import { SearchEngine } from './components/SearchEngine';
import { HistoryBottomSheet, HistorySidebar } from './components/HistoryPanel';
import { ThreadInput } from './components/ThreadInput';
import { SummaryFeed } from './components/SummaryFeed';
import { SidebarPanels } from './components/SidebarPanels';
import type { ComponentType } from 'react';

function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  key: string,
) {
  return lazy(async () => {
    const retryDelays = [250, 750];
    let lastError: unknown;
    for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
      try {
        const mod = await factory();
        try {
          window.sessionStorage.removeItem(`tw_chunk_reload_${key}`);
        } catch {
          // Ignore unavailable sessionStorage
        }
        return mod;
      } catch (err) {
        lastError = err;
        if (attempt < retryDelays.length) {
          await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
        }
      }
    }
    try {
      const storageKey = `tw_chunk_reload_${key}`;
      if (!window.sessionStorage.getItem(storageKey)) {
        window.sessionStorage.setItem(storageKey, '1');
        window.location.reload();
        return new Promise<{ default: T }>(() => {
          // Wait for reload
        });
      }
    } catch {
      // Ignore unavailable sessionStorage
    }
    throw lastError;
  });
}

const BookmarksView = lazyWithRetry(
  () => import('./components/BookmarksView').then((m) => ({ default: m.BookmarksView })),
  'bookmarks',
);
const SavedCompareView = lazyWithRetry(
  () => import('./components/SavedCompareView').then((m) => ({ default: m.SavedCompareView })),
  'saved-compare',
);
const CommandPalette = lazyWithRetry(
  () => import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })),
  'command-palette',
);

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('search');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => loadBookmarks());
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>(() =>
    loadSearchHistory(),
  );

  // Built-in Google-style search engine state
  const [webQuery, setWebQuery] = useState('');
  const [webScope, setWebScope] = useState<SearchScope>('all');
  const [webTimeRange, setWebTimeRange] = useState<SearchTimeRange>('any');
  const [webResult, setWebResult] = useState<WebSearchResponse | null>(null);
  const [isWebSearching, setIsWebSearching] = useState(false);
  const [webSearchError, setWebSearchError] = useState<string | null>(null);
  const webSearchAbortRef = useRef<AbortController | null>(null);

  // Thread summarizer state
  const [inputMode, setInputMode] = useState<InputMode>('text');
  const [threadText, setThreadText] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [wasTruncated, setWasTruncated] = useState(false);
  const [options, setOptions] = useState<SummaryOptions>({
    length: 'Normal',
    language: 'English',
    focus: '',
  });

  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [currentSummary, setCurrentSummary] = useState<ThreadSummary | null>(null);
  const [currentProvider, setCurrentProvider] = useState<ActualProvider | null>(null);
  const [activeSourceText, setActiveSourceText] = useState('');
  const [activeSourceUrl, setActiveSourceUrl] = useState<string | null>(null);
  const [activeSourceLabel, setActiveSourceLabel] = useState<string | null>(null);
  const [activeImages, setActiveImages] = useState<ThreadImage[]>([]);
  const [checkedActions, setCheckedActions] = useState<number[]>([]);
  const [activeNotes, setActiveNotes] = useState('');
  const [followUps, setFollowUps] = useState<FollowUpTurn[]>([]);
  const [isInputCollapsed, setIsInputCollapsed] = useState(false);

  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summarizeStage, setSummarizeStage] = useState<SummarizeStage | null>(null);
  const [streamedSource, setStreamedSource] = useState<PrefetchResponse | null>(null);
  const [linkPreview, setLinkPreview] = useState<PrefetchResponse | null>(null);
  const [isPrefetchingLink, setIsPrefetchingLink] = useState(false);

  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryErrorCode, setSummaryErrorCode] = useState<string | null>(null);
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const [historyFilterQuery, setHistoryFilterQuery] = useState('');
  const [selectedMention, setSelectedMention] = useState<string | null>(null);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const webSearchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  // Global keyboard shortcuts: Cmd/Ctrl+K command palette, "/" focuses search
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      if (webSearchInputRef.current && webSearchInputRef.current.offsetParent !== null) {
        event.preventDefault();
        webSearchInputRef.current.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Abort any in-flight search on unmount
  useEffect(() => {
    return () => {
      webSearchAbortRef.current?.abort();
    };
  }, []);

  // Warm the server link cache in the background while the user adjusts options
  useEffect(() => {
    if (activeView !== 'summarize' || inputMode !== 'link' || !isSingleHttpUrl(linkUrl)) {
      setLinkPreview(null);
      setIsPrefetchingLink(false);
      return;
    }

    const controller = new AbortController();
    setIsPrefetchingLink(true);
    const timer = window.setTimeout(async () => {
      const preview = await prefetchLinkViaServer(linkUrl.trim(), controller.signal);
      if (!controller.signal.aborted) {
        setLinkPreview(preview);
        setIsPrefetchingLink(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeView, inputMode, linkUrl]);

  // --- Web Search handlers ---

  const handleRunWebSearch = async (
    nextQuery?: string,
    nextScope?: SearchScope,
    nextTimeRange?: SearchTimeRange,
  ) => {
    const resolvedQuery = (nextQuery ?? webQuery).trim();
    const resolvedScope = nextScope ?? webScope;
    const resolvedTimeRange = nextTimeRange ?? webTimeRange;

    if (!resolvedQuery) return;

    setActiveView('search');
    setWebQuery(resolvedQuery);
    setWebScope(resolvedScope);
    setWebTimeRange(resolvedTimeRange);
    setWebSearchError(null);
    setIsWebSearching(true);
    setSearchHistory((prev) => addSearchHistoryItem(prev, resolvedQuery, resolvedScope));

    webSearchAbortRef.current?.abort();
    const controller = new AbortController();
    webSearchAbortRef.current = controller;

    try {
      const response = await searchWebViaServer({
        query: resolvedQuery,
        scope: resolvedScope,
        timeRange: resolvedTimeRange,
        language: options.language,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setWebResult(response);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof ApiClientError) {
        setWebSearchError(err.message);
      } else {
        setWebSearchError(
          err instanceof Error ? err.message : 'Unable to run web search right now.',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsWebSearching(false);
      }
    }
  };

  const handleScopeChange = (nextScope: SearchScope) => {
    setWebScope(nextScope);
    if ((webResult || isWebSearching) && webQuery.trim()) {
      void handleRunWebSearch(webQuery, nextScope, webTimeRange);
    }
  };

  const handleTimeRangeChange = (nextRange: SearchTimeRange) => {
    setWebTimeRange(nextRange);
    if ((webResult || isWebSearching) && webQuery.trim()) {
      void handleRunWebSearch(webQuery, webScope, nextRange);
    }
  };

  const handleResetSearch = () => {
    webSearchAbortRef.current?.abort();
    setWebQuery('');
    setWebResult(null);
    setWebSearchError(null);
    setIsWebSearching(false);
    setActiveView('search');
    window.setTimeout(() => webSearchInputRef.current?.focus(), 0);
  };

  const handleRemoveSearchHistory = (queryToRemove: string) => {
    setSearchHistory((prev) => removeSearchHistoryItem(prev, queryToRemove));
  };

  const handleClearSearchHistory = () => {
    setSearchHistory(clearSearchHistory());
  };

  // --- Bookmarks handlers ---

  const handleToggleBookmark = (candidate: Omit<BookmarkItem, 'id' | 'savedAt'>) => {
    setBookmarks((prev) => toggleBookmarkItem(prev, candidate));
  };

  const handleDeleteBookmark = (id: string) => {
    setBookmarks((prev) => deleteBookmarkItem(prev, id));
  };

  const handleClearBookmarks = () => {
    setBookmarks(clearBookmarks());
  };

  // --- Summarizer handlers ---

  const handleModeChange = (nextMode: InputMode) => {
    setInputMode(nextMode);
    setSummaryError(null);
    setSummaryErrorCode(null);
  };

  const handleTextChange = (raw: string) => {
    const { text, wasTruncated: truncated } = truncateThreadInput(raw);
    setThreadText(text);
    setWasTruncated(truncated);
    if (summaryError) {
      setSummaryError(null);
      setSummaryErrorCode(null);
    }
  };

  const handleLinkChange = (raw: string) => {
    setLinkUrl(raw);
    if (summaryError) {
      setSummaryError(null);
      setSummaryErrorCode(null);
    }
  };

  const handleSwitchToLinkFromText = () => {
    const url = threadText.trim();
    setLinkUrl(url);
    setThreadText('');
    setWasTruncated(false);
    setInputMode('link');
    setIsInputCollapsed(false);
    setSummaryError(null);
    setSummaryErrorCode(null);
    window.setTimeout(() => linkInputRef.current?.focus(), 0);
  };

  const handleSwitchToTextFromError = () => {
    setInputMode('text');
    setIsInputCollapsed(false);
    setSummaryError(null);
    setSummaryErrorCode(null);
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const handleNewSummary = () => {
    setActiveView('summarize');
    setActiveHistoryId(null);
    setIsInputCollapsed(false);
    setThreadText('');
    setLinkUrl('');
    setWasTruncated(false);
    setCurrentSummary(null);
    setCurrentProvider(null);
    setActiveSourceText('');
    setActiveSourceUrl(null);
    setActiveSourceLabel(null);
    setActiveImages([]);
    setCheckedActions([]);
    setActiveNotes('');
    setSelectedMention(null);
    setFollowUps([]);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setFollowUpError(null);
    setStreamedSource(null);
    setLinkPreview(null);
    window.setTimeout(() => {
      if (inputMode === 'link') {
        linkInputRef.current?.focus();
      } else {
        textareaRef.current?.focus();
      }
    }, 0);
  };

  const handleLoadSample = async () => {
    setActiveView('summarize');
    const { SAMPLE_THREAD_TEXT } = await import('./utils/sampleThread');
    const { text, wasTruncated: truncated } = truncateThreadInput(SAMPLE_THREAD_TEXT);
    setInputMode('text');
    setIsInputCollapsed(false);
    setThreadText(text);
    setLinkUrl('');
    setWasTruncated(truncated);
    setSummaryError(null);
    setSummaryErrorCode(null);
    if (!options.focus) {
      setOptions((prev) => ({ ...prev, focus: 'only things under ₹20,000' }));
    }
  };

  const runSummarize = async (overrideMode?: InputMode, overrideInput?: string) => {
    const resolvedMode = overrideMode ?? inputMode;
    const rawInput =
      overrideInput !== undefined
        ? overrideInput
        : resolvedMode === 'link'
          ? linkUrl
          : threadText;

    if (resolvedMode === 'text' && !rawInput.trim()) {
      setSummaryError('Paste the thread text first.');
      setSummaryErrorCode(null);
      return;
    }

    if (resolvedMode === 'link' && !isSingleHttpUrl(rawInput)) {
      setSummaryError("That doesn't look like a valid link.");
      setSummaryErrorCode(null);
      return;
    }

    const payloadInput = resolvedMode === 'link' ? rawInput.trim() : rawInput;
    const matchedPreview =
      resolvedMode === 'link' && overrideInput === undefined ? linkPreview : null;

    setIsSummarizing(true);
    setSummarizeStage(resolvedMode === 'link' && !matchedPreview ? 'fetching' : 'summarizing');
    setStreamedSource(matchedPreview);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setFollowUpError(null);

    try {
      const response = await summarizeViaServer({
        mode: resolvedMode,
        input: payloadInput,
        options,
        onStage: (stage) => setSummarizeStage(stage),
        onSource: (source) => setStreamedSource(source),
      });

      const resolvedImages =
        response.images && response.images.length > 0
          ? response.images
          : extractImageUrlsFromText(response.source_text);

      const entry: HistoryEntry = {
        id: createId(),
        title: response.result.title,
        date: new Date().toISOString(),
        input: response.source_text,
        inputMode: resolvedMode,
        sourceUrl: resolvedMode === 'link' ? payloadInput : undefined,
        sourceLabel: resolvedMode === 'link' ? response.source_label : undefined,
        images: resolvedImages,
        checkedActions: [],
        notes: '',
        result: response.result,
        provider: response.provider,
        options: { ...options },
        followUps: [],
      };

      setHistory((prev) => addHistoryEntry(prev, entry));
      setActiveHistoryId(entry.id);
      setCurrentSummary(response.result);
      setCurrentProvider(response.provider);
      setActiveSourceText(response.source_text);
      setActiveSourceUrl(resolvedMode === 'link' ? payloadInput : null);
      setActiveSourceLabel(resolvedMode === 'link' ? response.source_label : null);
      setActiveImages(resolvedImages);
      setCheckedActions([]);
      setActiveNotes('');
      setSelectedMention(null);
      setFollowUps([]);
      setIsInputCollapsed(true);
    } catch (err) {
      setIsInputCollapsed(false);
      if (err instanceof ApiClientError) {
        setSummaryError(err.message);
        setSummaryErrorCode(err.code ?? null);
      } else {
        setSummaryError(
          err instanceof Error ? err.message : 'Unable to summarize the thread. Try again.',
        );
        setSummaryErrorCode(null);
      }
    } finally {
      setIsSummarizing(false);
      setSummarizeStage(null);
    }
  };

  const handleSummarize = () => {
    void runSummarize();
  };

  const handleSummarizeUrl = (url: string) => {
    const trimmed = url.trim();
    if (!isSingleHttpUrl(trimmed)) return;
    setActiveView('summarize');
    setInputMode('link');
    setLinkUrl(trimmed);
    setThreadText('');
    setWasTruncated(false);
    setIsInputCollapsed(false);
    setSummaryError(null);
    setSummaryErrorCode(null);
    void runSummarize('link', trimmed);
  };

  const handleSelectHistory = (entry: HistoryEntry) => {
    setActiveView('summarize');
    setActiveHistoryId(entry.id);
    if (entry.inputMode === 'link') {
      setInputMode('link');
      setLinkUrl(entry.sourceUrl ?? '');
      setThreadText('');
      setActiveSourceUrl(entry.sourceUrl ?? null);
      setActiveSourceLabel(entry.sourceLabel ?? null);
    } else {
      setInputMode('text');
      setThreadText(entry.input);
      setLinkUrl('');
      setActiveSourceUrl(null);
      setActiveSourceLabel(null);
    }
    setWasTruncated(false);
    setOptions(entry.options ?? { length: 'Normal', language: 'English', focus: '' });
    setCurrentSummary(entry.result);
    setCurrentProvider(entry.provider);
    setActiveSourceText(entry.input);
    setActiveImages(entry.images ?? extractImageUrlsFromText(entry.input));
    setCheckedActions(entry.checkedActions ?? []);
    setActiveNotes(entry.notes ?? '');
    setSelectedMention(null);
    setFollowUps(entry.followUps ?? []);
    setIsInputCollapsed(true);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setFollowUpError(null);
  };

  const handleToggleAction = (actionIndex: number) => {
    const nextChecked = checkedActions.includes(actionIndex)
      ? checkedActions.filter((idx) => idx !== actionIndex)
      : [...checkedActions, actionIndex];
    setCheckedActions(nextChecked);
    if (activeHistoryId) {
      setHistory((prev) => {
        const existing = prev.find((e) => e.id === activeHistoryId);
        if (!existing) return prev;
        return updateHistoryEntry(prev, { ...existing, checkedActions: nextChecked });
      });
    }
  };

  const handleChangeNotes = (nextNotes: string) => {
    setActiveNotes(nextNotes);
    if (activeHistoryId) {
      setHistory((prev) => {
        const existing = prev.find((e) => e.id === activeHistoryId);
        if (!existing) return prev;
        return updateHistoryEntry(prev, { ...existing, notes: nextNotes });
      });
    }
  };

  const handleTogglePinHistory = (id: string) => {
    setHistory((prev) => {
      const target = prev.find((e) => e.id === id);
      if (!target) return prev;
      return updateHistoryEntry(prev, { ...target, pinned: !target.pinned });
    });
  };

  const handleDeleteHistory = (id: string) => {
    setHistory((prev) => deleteHistoryEntry(prev, id));
    if (activeHistoryId === id) {
      setActiveHistoryId(null);
    }
  };

  const handleClearHistory = () => {
    setHistory(clearHistory());
    setActiveHistoryId(null);
  };

  const handleAskFollowUp = async (question: string) => {
    const sourceForAsk = activeSourceText || threadText;
    if (!sourceForAsk.trim()) {
      setFollowUpError('Paste or load a thread first.');
      return;
    }
    setIsFollowUpLoading(true);
    setFollowUpError(null);

    try {
      const { answer, provider } = await askFollowUpViaServer({
        sourceText: sourceForAsk,
        question,
        history: followUps,
        language: options.language,
      });

      const nextTurn: FollowUpTurn = {
        id: createId(),
        question,
        answer,
        provider,
        createdAt: new Date().toISOString(),
      };
      const nextFollowUps = [...followUps, nextTurn];
      setFollowUps(nextFollowUps);

      if (activeHistoryId) {
        setHistory((prev) => {
          const existing = prev.find((e) => e.id === activeHistoryId);
          if (!existing) return prev;
          return updateHistoryEntry(prev, { ...existing, followUps: nextFollowUps });
        });
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not answer that question. Try again.';
      setFollowUpError(message);
    } finally {
      setIsFollowUpLoading(false);
    }
  };

  const handleClearFollowUps = () => {
    setFollowUps([]);
    setFollowUpError(null);
    if (activeHistoryId) {
      setHistory((prev) => {
        const existing = prev.find((e) => e.id === activeHistoryId);
        if (!existing) return prev;
        return updateHistoryEntry(prev, { ...existing, followUps: [] });
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F1419] dark:bg-[#0A0B0D] dark:text-[#EFF3F6] overflow-x-clip">
      <TopBar
        activeView={activeView}
        onChangeView={setActiveView}
        onNewSummary={handleNewSummary}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        historyCount={history.length}
        bookmarksCount={bookmarks.length}
      />

      {activeView === 'search' && (
        <main key="view-search" className="animate-fade-up w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-5 sm:py-7">
          <SearchEngine
            query={webQuery}
            scope={webScope}
            timeRange={webTimeRange}
            result={webResult}
            isLoading={isWebSearching}
            error={webSearchError}
            searchHistory={searchHistory}
            savedThreads={history}
            bookmarks={bookmarks}
            searchInputRef={webSearchInputRef}
            onQueryChange={setWebQuery}
            onSearch={handleRunWebSearch}
            onScopeChange={handleScopeChange}
            onTimeRangeChange={handleTimeRangeChange}
            onResetSearch={handleResetSearch}
            onSummarizeUrl={handleSummarizeUrl}
            onToggleBookmark={handleToggleBookmark}
            onOpenSavedThread={handleSelectHistory}
            onRemoveSearchHistory={handleRemoveSearchHistory}
            onClearSearchHistory={handleClearSearchHistory}
            onSwitchToSummarize={() => setActiveView('summarize')}
          />
        </main>
      )}

      {activeView === 'summarize' && (
        <div key="view-summarize" className="animate-fade-up w-full max-w-[1360px] mx-auto px-4 min-[900px]:px-6 py-6 flex flex-col min-[900px]:flex-row flex-wrap min-[1280px]:flex-nowrap gap-5 items-start">
          <HistorySidebar
            entries={history}
            activeId={activeHistoryId}
            searchQuery={historyFilterQuery}
            onSearchChange={setHistoryFilterQuery}
            onSelect={handleSelectHistory}
            onTogglePin={handleTogglePinHistory}
            onDelete={handleDeleteHistory}
            onClearAll={handleClearHistory}
          />

          <main className="w-full min-w-0 flex-1 space-y-4">
            {/* Compact mobile history trigger */}
            {history.length > 0 && (
              <div className="min-[900px]:hidden flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setIsMobileHistoryOpen(true)}
                  className="min-h-[38px] px-3 rounded-xl text-[13px] font-medium border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] text-[#374151] dark:text-[#BAC3CC] inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <History className="w-4 h-4 text-[#5A6672] dark:text-[#8592A0]" aria-hidden="true" />
                  <span className="tabular-nums">Recent threads ({history.length})</span>
                </button>
              </div>
            )}

            <ThreadInput
              mode={inputMode}
              textValue={threadText}
              linkValue={linkUrl}
              wasTruncated={wasTruncated}
              options={options}
              isLoading={isSummarizing}
              isCollapsed={isInputCollapsed}
              hasActiveSummary={Boolean(currentSummary)}
              summarizeStage={summarizeStage}
              linkPreview={linkPreview}
              isPrefetchingLink={isPrefetchingLink}
              error={summaryError}
              errorCode={summaryErrorCode}
              onChangeMode={handleModeChange}
              onChangeText={handleTextChange}
              onChangeLink={handleLinkChange}
              onSwitchToLinkFromText={handleSwitchToLinkFromText}
              onSwitchToTextFromError={handleSwitchToTextFromError}
              onChangeOptions={setOptions}
              onToggleCollapse={() => setIsInputCollapsed((prev) => !prev)}
              onSubmit={handleSummarize}
              onLoadSample={handleLoadSample}
              onFindThreadsInSearch={() => {
                setWebScope('discussions');
                setActiveView('search');
                window.setTimeout(() => webSearchInputRef.current?.focus(), 0);
              }}
              textareaRef={textareaRef}
              linkInputRef={linkInputRef}
            />

            <SummaryFeed
              summary={currentSummary}
              provider={currentProvider}
              sourceText={activeSourceText}
              sourceUrl={activeSourceUrl}
              sourceLabel={activeSourceLabel}
              sourceChars={activeSourceLabel ? activeSourceText.length : null}
              images={activeImages}
              checkedActions={checkedActions}
              notes={activeNotes}
              onChangeNotes={handleChangeNotes}
              bookmarks={bookmarks}
              onToggleBookmark={handleToggleBookmark}
              onSummarizeUrl={handleSummarizeUrl}
              onSearchWeb={(q) => void handleRunWebSearch(q, 'all', 'any')}
              onGoToSearch={() => {
                setActiveView('search');
                window.setTimeout(() => webSearchInputRef.current?.focus(), 0);
              }}
              isLoading={isSummarizing}
              summarizeStage={summarizeStage}
              streamedSource={streamedSource}
              selectedMention={selectedMention}
              onSelectMention={setSelectedMention}
              onToggleAction={handleToggleAction}
              followUps={followUps}
              isFollowUpLoading={isFollowUpLoading}
              followUpError={followUpError}
              onAskFollowUp={handleAskFollowUp}
              onClearFollowUps={handleClearFollowUps}
              onLoadSample={handleLoadSample}
            />
          </main>

          {(currentSummary || isSummarizing) && (
            <Suspense fallback={null}>
              <SidebarPanels
                summary={currentSummary}
                provider={currentProvider}
                sourceText={activeSourceText}
                sourceUrl={activeSourceUrl}
                sourceLabel={activeSourceLabel}
                isLoading={isSummarizing}
                selectedMention={selectedMention}
                onSelectMention={setSelectedMention}
                onSearchWeb={(q) => void handleRunWebSearch(q, 'all', 'any')}
              />
            </Suspense>
          )}
        </div>
      )}

      {activeView === 'saved' && (
        <main key="view-saved" className="animate-fade-up w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-5 sm:py-7">
          <Suspense fallback={null}>
            <SavedCompareView
              entries={history}
              onSelect={handleSelectHistory}
              onTogglePin={handleTogglePinHistory}
              onDelete={handleDeleteHistory}
              onClearAll={handleClearHistory}
              onSearchWeb={(q) => void handleRunWebSearch(q, 'all', 'any')}
              onLoadSample={handleLoadSample}
              onNewSummary={handleNewSummary}
            />
          </Suspense>
        </main>
      )}

      {activeView === 'bookmarks' && (
        <main key="view-bookmarks" className="animate-fade-up w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-5 sm:py-7">
          <Suspense fallback={null}>
            <BookmarksView
              bookmarks={bookmarks}
              onAddBookmark={handleToggleBookmark}
              onDeleteBookmark={handleDeleteBookmark}
              onClearBookmarks={handleClearBookmarks}
              onSummarizeUrl={handleSummarizeUrl}
              onSearchQuery={(q) => void handleRunWebSearch(q, 'all', 'any')}
              onGoToSearch={() => setActiveView('search')}
            />
          </Suspense>
        </main>
      )}

      {isMobileHistoryOpen && (
        <Suspense fallback={null}>
          <HistoryBottomSheet
            isOpen={isMobileHistoryOpen}
            onClose={() => setIsMobileHistoryOpen(false)}
            entries={history}
            activeId={activeHistoryId}
            searchQuery={historyFilterQuery}
            onSearchChange={setHistoryFilterQuery}
            onSelect={handleSelectHistory}
            onTogglePin={handleTogglePinHistory}
            onDelete={handleDeleteHistory}
            onClearAll={handleClearHistory}
          />
        </Suspense>
      )}

      {isCommandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            isOpen={isCommandPaletteOpen}
            onClose={() => setIsCommandPaletteOpen(false)}
            theme={theme}
            savedThreads={history}
            bookmarks={bookmarks}
            onNavigate={(view) => setActiveView(view)}
            onWebSearch={(q) => void handleRunWebSearch(q, 'all', 'any')}
            onNewSummary={handleNewSummary}
            onLoadSample={handleLoadSample}
            onOpenSaved={handleSelectHistory}
            onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          />
        </Suspense>
      )}
    </div>
  );
}
