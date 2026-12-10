import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type {
  ActualProvider,
  AppView,
  BookmarkItem,
  FollowUpTurn,
  HistoryEntry,
  InputMode,
  LinkDiagnostics,
  SearchHistoryItem,
  SearchScope,
  SearchTimeRange,
  SummaryOptions,
  ThreadImage,
  ThreadSummary,
  ThreadVideo,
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
  hasValidAdultConfirmation,
  loadBookmarks,
  loadHistory,
  loadMatureModeEnabled,
  loadSearchHistory,
  loadTheme,
  removeSearchHistoryItem,
  saveAdultConfirmation,
  saveMatureModeEnabled,
  saveTheme,
  toggleBookmarkItem,
  updateHistoryEntry,
} from './utils/storage';
import {
  extractImageUrlsFromText,
  extractVideoUrlsFromText,
  isSingleHttpUrl,
  truncateThreadInput,
} from './utils/threadParser';
import { cleanPastedWebText } from './utils/pastedTextCleaner';
import { parseBookmarkletImportEvent } from './utils/bookmarklet';
import {
  consumeLandingPrefillPayload,
  ERGO_CHAIR_SAMPLE_SUMMARY,
  PINNED_THREAD_COMMENTS,
} from './utils/ergoChairSample';
import {
  ApiClientError,
  askFollowUpViaServer,
  discardHeldThreadViaServer,
  fetchLinkViaServer,
  searchWebViaServer,
  summarizeViaServer,
  type PrefetchResponse,
  type SummarizeResponse,
  type SummarizeStage,
} from './utils/apiClient';
import { TopBar } from './components/TopBar';
import { SearchEngine } from './components/SearchEngine';
import {
  HistoryBottomSheet,
  HistorySidebar,
  ThreadsTriggerButton,
} from './components/HistoryPanel';
import { ThreadInput } from './components/ThreadInput';
import { SummaryFeed } from './components/SummaryFeed';
import { MatureConfirmModal } from './components/MatureConfirmModal';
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
  const [activeSourceNote, setActiveSourceNote] = useState<string | null>(null);
  const [activeIsMature, setActiveIsMature] = useState(false);
  const [activeImages, setActiveImages] = useState<ThreadImage[]>([]);
  const [activeVideos, setActiveVideos] = useState<ThreadVideo[]>([]);
  const [checkedActions, setCheckedActions] = useState<number[]>([]);
  const [activeNotes, setActiveNotes] = useState('');
  const [followUps, setFollowUps] = useState<FollowUpTurn[]>([]);
  const [isInputCollapsed, setIsInputCollapsed] = useState(false);
  const [isRestoredFromHistory, setIsRestoredFromHistory] = useState(false);

  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summarizeStage, setSummarizeStage] = useState<SummarizeStage | null>(null);
  const [streamedSource, setStreamedSource] = useState<PrefetchResponse | null>(null);

  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryErrorCode, setSummaryErrorCode] = useState<string | null>(null);
  const [summaryErrorDiagnostics, setSummaryErrorDiagnostics] =
    useState<LinkDiagnostics | null>(null);
  const [browserImportTitle, setBrowserImportTitle] = useState<string | null>(null);
  const [removedClutterLines, setRemovedClutterLines] = useState(0);
  const [matureMode, setMatureMode] = useState<boolean>(() => loadMatureModeEnabled());
  const [matureAutoNotice, setMatureAutoNotice] = useState<string | null>(null);
  const [isMaturePopupOpen, setIsMaturePopupOpen] = useState(false);
  const [pendingHeldThread, setPendingHeldThread] = useState<{
    holdId: string;
    title: string;
    source: string;
    sourceNote?: string;
    sourceUrl?: string;
    mode: InputMode;
  } | null>(null);
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const [followUpError, setFollowUpError] = useState<string | null>(null);

  const [historyFilterQuery, setHistoryFilterQuery] = useState('');
  const [selectedMention, setSelectedMention] = useState<string | null>(null);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const webSearchInputRef = useRef<HTMLInputElement | null>(null);
  const runSummarizeRef = useRef<
    (overrideMode?: InputMode, overrideInput?: string) => Promise<void>
  >(async () => {});

  // Consume optional prefill or navigation intent submitted from the landing page
  useEffect(() => {
    const payload = consumeLandingPrefillPayload();
    if (!payload) return;

    if (payload.length || payload.language) {
      setOptions((prev) => ({
        ...prev,
        ...(payload.length ? { length: payload.length } : {}),
        ...(payload.language ? { language: payload.language } : {}),
      }));
    }

    if (payload.input === '__summarize__') {
      setActiveView('summarize');
      setIsInputCollapsed(false);
      return;
    }

    if (payload.input === '__preview__') {
      const demoText = [
        'Best ergonomic office chair under $200',
        '',
        'Posted by u/chair_hunter · r/BuyItForLife · 42 comments',
        '',
        ...PINNED_THREAD_COMMENTS.map(
          (c) => `${c.author} · ${c.score} points · ${c.age} ago\n${c.body}`,
        ),
      ].join('\n\n');

      setActiveView('summarize');
      setInputMode('link');
      setLinkUrl('https://www.reddit.com/r/BuyItForLife/comments/ergo200/best_ergonomic_office_chair_under_200/');
      setThreadText('');
      setActiveSourceText(demoText);
      setActiveSourceUrl(
        'https://www.reddit.com/r/BuyItForLife/comments/ergo200/best_ergonomic_office_chair_under_200/',
      );
      setActiveSourceLabel('r/BuyItForLife');
      setActiveSourceNote(null);
      setActiveIsMature(false);
      setActiveImages([]);
      setActiveVideos([]);
      setCurrentSummary(ERGO_CHAIR_SAMPLE_SUMMARY);
      setCurrentProvider('Gemini');
      setIsRestoredFromHistory(false);
      setIsInputCollapsed(true);
      setSummaryError(null);
      setSummaryErrorCode(null);
      setSummaryErrorDiagnostics(null);
      return;
    }

    setActiveView('summarize');
    setIsInputCollapsed(false);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
    if (isSingleHttpUrl(payload.input)) {
      setInputMode('link');
      setLinkUrl(payload.input);
      setThreadText('');
      void runSummarize('link', payload.input);
    } else {
      const { text, wasTruncated: truncated } = truncateThreadInput(payload.input);
      setInputMode('text');
      setThreadText(text);
      setLinkUrl('');
      setWasTruncated(truncated);
      void runSummarize('text', text);
    }
  }, []);

  // Bookmarklet ?import=1 postMessage handshake (strict origin check, plain text only, auto-summarize)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('import') !== '1') return;

    setActiveView('summarize');
    setInputMode('text');
    setIsInputCollapsed(false);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);

    let imported = false;
    const handleMessage = (event: MessageEvent) => {
      const parsed = parseBookmarkletImportEvent(event);
      if (!parsed || imported) return;
      imported = true;

      const { cleanedText, removedLines } = cleanPastedWebText(parsed.text);
      const { text, wasTruncated: truncated } = truncateThreadInput(cleanedText);

      setActiveView('summarize');
      setInputMode('text');
      setIsInputCollapsed(false);
      setThreadText(text);
      setLinkUrl('');
      setWasTruncated(truncated);
      setBrowserImportTitle(parsed.title);
      setRemovedClutterLines(removedLines);
      setSummaryError(null);
      setSummaryErrorCode(null);
      setSummaryErrorDiagnostics(null);

      try {
        window.history.replaceState({}, '', '/app');
      } catch {
        // Ignore history restriction
      }

      void runSummarizeRef.current('text', text);
    };

    window.addEventListener('message', handleMessage);

    let retryTimer: number | undefined;
    if (window.opener && typeof window.opener.postMessage === 'function') {
      try {
        window.opener.postMessage('ready', '*');
        retryTimer = window.setTimeout(() => {
          if (!imported && window.opener && typeof window.opener.postMessage === 'function') {
            try {
              window.opener.postMessage('ready', '*');
            } catch {
              // Ignore cross-origin opener restrictions
            }
          }
        }, 200);
      } catch {
        // Ignore cross-origin opener restrictions
      }
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
    };
  }, []);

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

  const applySummarySuccess = (params: {
    response: SummarizeResponse;
    resolvedMode: InputMode;
    sourceUrl?: string;
    sourceNoteOverride?: string | null;
    forceIsMature?: boolean;
  }) => {
    const { response, resolvedMode, sourceUrl, sourceNoteOverride, forceIsMature } = params;
    const resolvedImages =
      response.images && response.images.length > 0
        ? response.images
        : extractImageUrlsFromText(response.source_text);
    const resolvedVideos =
      response.videos && response.videos.length > 0
        ? response.videos
        : extractVideoUrlsFromText(response.source_text);
    const resolvedNote = response.source_note ?? sourceNoteOverride ?? null;
    const resolvedMature = Boolean(
      forceIsMature ||
        response.is_mature ||
        response.result.content_note === 'mature' ||
        response.result.content_note === 'disturbing',
    );

    const entry: HistoryEntry = {
      id: createId(),
      title: response.result.title,
      date: new Date().toISOString(),
      input: response.source_text,
      inputMode: resolvedMode,
      sourceUrl: resolvedMode === 'link' ? sourceUrl : undefined,
      sourceLabel: resolvedMode === 'link' ? response.source_label : undefined,
      sourceNote: resolvedNote ?? undefined,
      isMature: resolvedMature || undefined,
      images: resolvedImages,
      videos: resolvedVideos,
      checkedActions: [],
      notes: '',
      result: response.result,
      provider: response.provider,
      options: { ...options },
      followUps: [],
    };

    setHistory((prev) => addHistoryEntry(prev, entry));
    setIsRestoredFromHistory(false);
    setActiveHistoryId(entry.id);
    setCurrentSummary(response.result);
    setCurrentProvider(response.provider);
    setActiveSourceText(response.source_text);
    setActiveSourceUrl(resolvedMode === 'link' ? sourceUrl ?? null : null);
    setActiveSourceLabel(resolvedMode === 'link' ? response.source_label : null);
    setActiveSourceNote(resolvedNote);
    setActiveIsMature(resolvedMature);
    setActiveImages(resolvedImages);
    setActiveVideos(resolvedVideos);
    setCheckedActions([]);
    setActiveNotes('');
    setSelectedMention(null);
    setFollowUps([]);
    setIsInputCollapsed(true);
  };

  const handleToggleMatureMode = () => {
    if (matureMode) {
      setMatureMode(false);
      saveMatureModeEnabled(false);
      setMatureAutoNotice(null);
      return;
    }
    if (hasValidAdultConfirmation()) {
      setMatureMode(true);
      saveMatureModeEnabled(true);
      return;
    }
    setPendingHeldThread(null);
    setIsMaturePopupOpen(true);
  };

  const handleTurnOffMatureMode = () => {
    setMatureMode(false);
    saveMatureModeEnabled(false);
    setMatureAutoNotice(null);
  };

  const handleModeChange = (nextMode: InputMode) => {
    setInputMode(nextMode);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
  };

  const handleTextChange = (raw: string) => {
    if (!raw.trim()) {
      setThreadText(raw);
      setWasTruncated(false);
      setRemovedClutterLines(0);
      setBrowserImportTitle(null);
      if (summaryError) {
        setSummaryError(null);
        setSummaryErrorCode(null);
        setSummaryErrorDiagnostics(null);
      }
      return;
    }

    const isBulkPaste = raw.length - threadText.length >= 40;
    let nextText = raw;
    if (isBulkPaste) {
      const cleaned = cleanPastedWebText(raw);
      nextText = cleaned.cleanedText;
      setRemovedClutterLines(cleaned.removedLines);
    }

    const { text, wasTruncated: truncated } = truncateThreadInput(nextText);
    setThreadText(text);
    setWasTruncated(truncated);
    if (summaryError) {
      setSummaryError(null);
      setSummaryErrorCode(null);
      setSummaryErrorDiagnostics(null);
    }
  };

  const handleLinkChange = (raw: string) => {
    setLinkUrl(raw);
    if (summaryError) {
      setSummaryError(null);
      setSummaryErrorCode(null);
      setSummaryErrorDiagnostics(null);
    }
  };

  const handleSwitchToLinkFromText = () => {
    const url = threadText.trim();
    setLinkUrl(url);
    setThreadText('');
    setWasTruncated(false);
    setBrowserImportTitle(null);
    setRemovedClutterLines(0);
    setInputMode('link');
    setIsInputCollapsed(false);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
    window.setTimeout(() => linkInputRef.current?.focus(), 0);
  };

  const handleSwitchToTextFromError = () => {
    setInputMode('text');
    setIsInputCollapsed(false);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const handleNewSummary = () => {
    setActiveView('summarize');
    setActiveHistoryId(null);
    setIsRestoredFromHistory(false);
    setIsInputCollapsed(false);
    setThreadText('');
    setLinkUrl('');
    setWasTruncated(false);
    setBrowserImportTitle(null);
    setRemovedClutterLines(0);
    setCurrentSummary(null);
    setCurrentProvider(null);
    setActiveSourceText('');
    setActiveSourceUrl(null);
    setActiveSourceLabel(null);
    setActiveSourceNote(null);
    setActiveIsMature(false);
    setActiveImages([]);
    setActiveVideos([]);
    setCheckedActions([]);
    setActiveNotes('');
    setSelectedMention(null);
    setFollowUps([]);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
    setFollowUpError(null);
    setStreamedSource(null);
    setMatureAutoNotice(null);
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
    setBrowserImportTitle(null);
    setRemovedClutterLines(0);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
    if (!options.focus) {
      setOptions((prev) => ({ ...prev, focus: 'only things under ₹20,000' }));
    }
  };

  const resumeHeldSummary = async (held: {
    holdId: string;
    title: string;
    source: string;
    sourceNote?: string;
    sourceUrl?: string;
    mode: InputMode;
  }) => {
    setIsSummarizing(true);
    setSummarizeStage('summarizing');
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
    setFollowUpError(null);

    try {
      const response = await summarizeViaServer({
        mode: 'text',
        input: '',
        holdId: held.holdId,
        matureMode: true,
        options,
        onStage: (stage) => setSummarizeStage(stage),
        onSource: (source) => setStreamedSource(source),
      });

      applySummarySuccess({
        response,
        resolvedMode: held.mode,
        sourceUrl: held.sourceUrl,
        sourceNoteOverride: held.sourceNote,
        forceIsMature: true,
      });
    } catch (err) {
      setIsInputCollapsed(false);
      if (err instanceof ApiClientError) {
        setSummaryError(err.message);
        setSummaryErrorCode(err.code ?? null);
        setSummaryErrorDiagnostics(err.diagnostics ?? null);
      } else {
        setSummaryError(
          err instanceof Error ? err.message : 'Unable to summarize the thread. Try again.',
        );
        setSummaryErrorCode(null);
        setSummaryErrorDiagnostics(null);
      }
    } finally {
      setIsSummarizing(false);
      setSummarizeStage(null);
    }
  };

  const handleConfirmMatureModal = () => {
    saveAdultConfirmation();
    saveMatureModeEnabled(true);
    setMatureMode(true);
    const held = pendingHeldThread;
    setPendingHeldThread(null);
    setIsMaturePopupOpen(false);
    if (held) {
      setMatureAutoNotice('Mature mode turned on for this thread');
      void resumeHeldSummary(held);
    }
  };

  const handleCancelMatureModal = () => {
    const held = pendingHeldThread;
    setPendingHeldThread(null);
    setIsMaturePopupOpen(false);
    if (held) {
      void discardHeldThreadViaServer(held.holdId);
      handleNewSummary();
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
      setSummaryErrorDiagnostics(null);
      return;
    }

    if (resolvedMode === 'link' && !isSingleHttpUrl(rawInput)) {
      setSummaryError("That doesn't look like a valid link.");
      setSummaryErrorCode(null);
      setSummaryErrorDiagnostics(null);
      return;
    }

    let payloadInput = resolvedMode === 'link' ? rawInput.trim() : rawInput;
    if (resolvedMode === 'text') {
      const cleaned = cleanPastedWebText(rawInput);
      if (cleaned.removedLines > 0) {
        const { text, wasTruncated: truncated } = truncateThreadInput(cleaned.cleanedText);
        payloadInput = text;
        if (overrideInput === undefined) {
          setThreadText(text);
          setWasTruncated(truncated);
          setRemovedClutterLines((prev) => (prev > 0 ? prev : cleaned.removedLines));
        }
      }
    }

    setIsSummarizing(true);
    setSummarizeStage(resolvedMode === 'link' ? 'fetching' : 'summarizing');
    setStreamedSource(null);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
    setFollowUpError(null);
    setMatureAutoNotice(null);

    let effectiveMature = matureMode;

    try {
      if (resolvedMode === 'link') {
        const fetched = await fetchLinkViaServer(payloadInput, effectiveMature);

        if (fetched.status === 'needs_mature' && fetched.holdId) {
          if (hasValidAdultConfirmation()) {
            effectiveMature = true;
            setMatureMode(true);
            saveMatureModeEnabled(true);
            setMatureAutoNotice('Mature mode turned on for this thread');
            setSummarizeStage('summarizing');
            const response = await summarizeViaServer({
              mode: 'text',
              input: '',
              holdId: fetched.holdId,
              matureMode: true,
              options,
              onStage: (stage) => setSummarizeStage(stage),
              onSource: (source) => setStreamedSource(source),
            });
            applySummarySuccess({
              response,
              resolvedMode: 'link',
              sourceUrl: payloadInput,
              sourceNoteOverride: fetched.sourceNote,
              forceIsMature: true,
            });
            return;
          }

          setPendingHeldThread({
            holdId: fetched.holdId,
            title: fetched.title,
            source: fetched.source,
            sourceNote: fetched.sourceNote,
            sourceUrl: payloadInput,
            mode: 'link',
          });
          setIsMaturePopupOpen(true);
          setIsSummarizing(false);
          setSummarizeStage(null);
          return;
        }

        setStreamedSource({
          source_label: fetched.source,
          char_count: fetched.charCount ?? fetched.text.length,
          images: fetched.images,
          videos: fetched.videos,
          estimated_comments: fetched.estimatedComments,
        });
        setSummarizeStage('summarizing');

        const response = await summarizeViaServer({
          mode: 'text',
          input: fetched.text,
          options,
          matureMode: effectiveMature,
          sourceLabel: fetched.source,
          sourceNote: fetched.sourceNote,
          images: fetched.images,
          videos: fetched.videos,
          isMature: fetched.over18,
          onStage: (stage) => setSummarizeStage(stage),
          onSource: (source) => setStreamedSource(source),
        });

        applySummarySuccess({
          response,
          resolvedMode: 'link',
          sourceUrl: payloadInput,
          sourceNoteOverride: fetched.sourceNote,
          forceIsMature: fetched.over18,
        });
        return;
      }

      const response = await summarizeViaServer({
        mode: 'text',
        input: payloadInput,
        options,
        matureMode: effectiveMature,
        onStage: (stage) => setSummarizeStage(stage),
        onSource: (source) => setStreamedSource(source),
      });

      applySummarySuccess({
        response,
        resolvedMode: 'text',
      });
    } catch (err) {
      setIsInputCollapsed(false);
      if (err instanceof ApiClientError && err.code === 'MATURE_CONTENT_BLOCKED') {
        if (err.holdId) {
          if (hasValidAdultConfirmation() && !effectiveMature) {
            setMatureMode(true);
            saveMatureModeEnabled(true);
            setMatureAutoNotice('Mature mode turned on for this thread');
            await resumeHeldSummary({
              holdId: err.holdId,
              title: err.title || 'Thread discussion',
              source: err.source || (resolvedMode === 'link' ? payloadInput : 'pasted text'),
              sourceNote: err.sourceNote,
              sourceUrl: resolvedMode === 'link' ? payloadInput : undefined,
              mode: resolvedMode,
            });
            return;
          }

          setPendingHeldThread({
            holdId: err.holdId,
            title: err.title || 'Thread discussion',
            source: err.source || (resolvedMode === 'link' ? payloadInput : 'pasted text'),
            sourceNote: err.sourceNote,
            sourceUrl: resolvedMode === 'link' ? payloadInput : undefined,
            mode: resolvedMode,
          });
          setIsMaturePopupOpen(true);
          return;
        }
        setSummaryError(err.message);
        setSummaryErrorCode(err.code);
        setSummaryErrorDiagnostics(err.diagnostics ?? null);
        return;
      }

      if (err instanceof ApiClientError) {
        setSummaryError(err.message);
        setSummaryErrorCode(err.code ?? null);
        setSummaryErrorDiagnostics(err.diagnostics ?? null);
      } else {
        setSummaryError(
          err instanceof Error ? err.message : 'Unable to summarize the thread. Try again.',
        );
        setSummaryErrorCode(null);
        setSummaryErrorDiagnostics(null);
      }
    } finally {
      setIsSummarizing(false);
      setSummarizeStage(null);
    }
  };

  runSummarizeRef.current = runSummarize;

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
    setBrowserImportTitle(null);
    setRemovedClutterLines(0);
    setIsInputCollapsed(false);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
    void runSummarize('link', trimmed);
  };

  const handleSelectHistory = (entry: HistoryEntry) => {
    setActiveView('summarize');
    setIsRestoredFromHistory(true);
    setActiveHistoryId(entry.id);
    setBrowserImportTitle(null);
    setRemovedClutterLines(0);
    if (entry.inputMode === 'link') {
      setInputMode('link');
      setLinkUrl(entry.sourceUrl ?? '');
      setThreadText('');
      setActiveSourceUrl(entry.sourceUrl ?? null);
      setActiveSourceLabel(entry.sourceLabel ?? null);
      setActiveSourceNote(entry.sourceNote ?? null);
    } else {
      setInputMode('text');
      setThreadText(entry.input);
      setLinkUrl('');
      setActiveSourceUrl(null);
      setActiveSourceLabel(null);
      setActiveSourceNote(null);
    }
    setActiveIsMature(
      Boolean(
        entry.isMature ||
          entry.result.content_note === 'mature' ||
          entry.result.content_note === 'disturbing',
      ),
    );
    setWasTruncated(false);
    setOptions(entry.options ?? { length: 'Normal', language: 'English', focus: '' });
    setCurrentSummary(entry.result);
    setCurrentProvider(entry.provider);
    setActiveSourceText(entry.input);
    setActiveImages(entry.images ?? extractImageUrlsFromText(entry.input));
    setActiveVideos(entry.videos ?? extractVideoUrlsFromText(entry.input));
    setCheckedActions(entry.checkedActions ?? []);
    setActiveNotes(entry.notes ?? '');
    setSelectedMention(null);
    setFollowUps(entry.followUps ?? []);
    setIsInputCollapsed(true);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setSummaryErrorDiagnostics(null);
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
        matureMode: matureMode || activeIsMature,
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
    <div className="min-h-screen bg-[#F6F7F9] text-[#0F1419] dark:bg-[#0B0B0D] dark:text-[#F2F2F3] sm:p-4 md:p-6 overflow-x-clip">
      <div className="max-w-[1380px] mx-auto sm:rounded-[32px] border-x sm:border border-[#E2E6EC] dark:border-white/[0.06] bg-[#FFFFFF] dark:bg-[#141416] shadow-[0_28px_70px_rgba(0,0,0,0.12)] dark:shadow-[0_28px_70px_rgba(0,0,0,0.55)] min-h-[calc(100vh-48px)] flex flex-col">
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
          <main key="view-search" className="animate-fade-up w-full px-4 sm:px-6 py-5 sm:py-7 flex-1">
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
          <div
            key="view-summarize"
            className="animate-fade-up w-full px-4 sm:px-6 py-5 sm:py-6 grid grid-cols-1 lg:grid-cols-[224px_minmax(0,1fr)] gap-6 items-start flex-1"
          >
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

            <div className="w-full min-w-0 space-y-5">
              {/* Compact mobile Threads drawer trigger */}
              {history.length > 0 && (
                <div className="lg:hidden flex items-center justify-between gap-2">
                  <ThreadsTriggerButton
                    count={history.length}
                    onClick={() => setIsMobileHistoryOpen(true)}
                  />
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
                error={summaryError}
                errorCode={summaryErrorCode}
                errorDiagnostics={summaryErrorDiagnostics}
                browserImportTitle={browserImportTitle}
                removedClutterLines={removedClutterLines}
                matureMode={matureMode}
                matureAutoNotice={matureAutoNotice}
                onToggleMatureMode={handleToggleMatureMode}
                onTurnOffMatureMode={handleTurnOffMatureMode}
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
                resultLanguage={
                  (activeHistoryId
                    ? history.find((e) => e.id === activeHistoryId)?.options?.language
                    : undefined) ?? options.language
                }
                sourceText={activeSourceText}
                sourceUrl={activeSourceUrl}
                sourceLabel={activeSourceLabel}
                sourceNote={activeSourceNote}
                isMature={activeIsMature}
                sourceChars={activeSourceLabel ? activeSourceText.length : null}
                images={activeImages}
                videos={activeVideos}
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
                isRestoredFromHistory={isRestoredFromHistory}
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
            </div>
          </div>
        )}

        {activeView === 'saved' && (
          <main key="view-saved" className="animate-fade-up w-full px-4 sm:px-6 py-5 sm:py-7 flex-1">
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
          <main key="view-bookmarks" className="animate-fade-up w-full px-4 sm:px-6 py-5 sm:py-7 flex-1">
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

        <footer className="mt-auto border-t border-[#E2E6EC] dark:border-white/[0.06] px-4 sm:px-6 py-3 text-[12px] text-[#6B7280] dark:text-[#8A8F98]">
          <span>
            Reddit links are read through a public archive, so the post ID is sent to that service.
          </span>
        </footer>
      </div>

      <MatureConfirmModal
        isOpen={isMaturePopupOpen}
        threadTitle={pendingHeldThread?.title}
        sourceLabel={pendingHeldThread?.source}
        onConfirm={handleConfirmMatureModal}
        onCancel={handleCancelMatureModal}
      />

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
