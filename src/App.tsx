import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type {
  ActualProvider,
  FollowUpTurn,
  HistoryEntry,
  InputMode,
  SummaryOptions,
  ThreadImage,
  ThreadSummary,
} from './types/thread';
import {
  addHistoryEntry,
  clearHistory,
  deleteHistoryEntry,
  loadHistory,
  loadTheme,
  saveTheme,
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
  summarizeViaServer,
  type PrefetchResponse,
  type SummarizeStage,
} from './utils/apiClient';
import { TopBar } from './components/TopBar';
import { HistorySidebar } from './components/HistoryPanel';
import { ThreadInput } from './components/ThreadInput';
import { SummaryFeed } from './components/SummaryFeed';

const SidebarPanels = lazy(() =>
  import('./components/SidebarPanels').then((m) => ({ default: m.SidebarPanels })),
);
const HistoryBottomSheet = lazy(() =>
  import('./components/HistoryPanel').then((m) => ({ default: m.HistoryBottomSheet })),
);

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => loadTheme());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());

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
  const [activeSourceLabel, setActiveSourceLabel] = useState<string | null>(null);
  const [activeImages, setActiveImages] = useState<ThreadImage[]>([]);
  const [checkedActions, setCheckedActions] = useState<number[]>([]);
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

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMention, setSelectedMention] = useState<string | null>(null);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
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
      if (searchInputRef.current && searchInputRef.current.offsetParent !== null) {
        event.preventDefault();
        searchInputRef.current.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Warm the server link cache in the background while the user adjusts options
  useEffect(() => {
    if (inputMode !== 'link' || !isSingleHttpUrl(linkUrl)) {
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
  }, [inputMode, linkUrl]);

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
    setActiveHistoryId(null);
    setIsInputCollapsed(false);
    setThreadText('');
    setLinkUrl('');
    setWasTruncated(false);
    setCurrentSummary(null);
    setCurrentProvider(null);
    setActiveSourceText('');
    setActiveSourceLabel(null);
    setActiveImages([]);
    setCheckedActions([]);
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
    const { SAMPLE_THREAD_TEXT } = await import('./utils/sampleThread');
    const { text, wasTruncated: truncated } = truncateThreadInput(SAMPLE_THREAD_TEXT);
    setInputMode('text');
    setIsInputCollapsed(false);
    setThreadText(text);
    setWasTruncated(truncated);
    setSummaryError(null);
    setSummaryErrorCode(null);
    if (!options.focus) {
      setOptions((prev) => ({ ...prev, focus: 'only things under ₹20,000' }));
    }
  };

  const handleSummarize = async () => {
    if (inputMode === 'text' && !threadText.trim()) {
      setSummaryError('Paste the thread text first.');
      setSummaryErrorCode(null);
      return;
    }

    if (inputMode === 'link' && !isSingleHttpUrl(linkUrl)) {
      setSummaryError("That doesn't look like a valid link.");
      setSummaryErrorCode(null);
      return;
    }

    setIsSummarizing(true);
    setSummarizeStage(inputMode === 'link' && !linkPreview ? 'fetching' : 'summarizing');
    setStreamedSource(inputMode === 'link' ? linkPreview : null);
    setSummaryError(null);
    setSummaryErrorCode(null);
    setFollowUpError(null);

    const payloadInput = inputMode === 'link' ? linkUrl.trim() : threadText;

    try {
      const response = await summarizeViaServer({
        mode: inputMode,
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
        inputMode,
        sourceUrl: inputMode === 'link' ? payloadInput : undefined,
        sourceLabel: inputMode === 'link' ? response.source_label : undefined,
        images: resolvedImages,
        checkedActions: [],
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
      setActiveSourceLabel(inputMode === 'link' ? response.source_label : null);
      setActiveImages(resolvedImages);
      setCheckedActions([]);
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

  const handleSelectHistory = (entry: HistoryEntry) => {
    setActiveHistoryId(entry.id);
    if (entry.inputMode === 'link') {
      setInputMode('link');
      setLinkUrl(entry.sourceUrl ?? '');
      setThreadText('');
      setActiveSourceLabel(entry.sourceLabel ?? null);
    } else {
      setInputMode('text');
      setThreadText(entry.input);
      setLinkUrl('');
      setActiveSourceLabel(null);
    }
    setWasTruncated(false);
    setOptions(entry.options ?? { length: 'Normal', language: 'English', focus: '' });
    setCurrentSummary(entry.result);
    setCurrentProvider(entry.provider);
    setActiveSourceText(entry.input);
    setActiveImages(entry.images ?? extractImageUrlsFromText(entry.input));
    setCheckedActions(entry.checkedActions ?? []);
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
    <div className="min-h-screen bg-[#F6F7F8] text-[#11161A] dark:bg-[#0E1113] dark:text-[#F2F5F7]">
      <TopBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNewSummary={handleNewSummary}
        onOpenMobileHistory={() => setIsMobileHistoryOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        historyCount={history.length}
        searchInputRef={searchInputRef}
      />

      <div className="w-full max-w-[1340px] mx-auto px-4 min-[900px]:px-6 py-5 flex flex-col min-[900px]:flex-row gap-5 items-start">
        <HistorySidebar
          entries={history}
          activeId={activeHistoryId}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelect={handleSelectHistory}
          onTogglePin={handleTogglePinHistory}
          onDelete={handleDeleteHistory}
          onClearAll={handleClearHistory}
        />

        <main className="w-full min-w-0 flex-1 space-y-4">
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
            textareaRef={textareaRef}
            linkInputRef={linkInputRef}
          />

          <SummaryFeed
            summary={currentSummary}
            provider={currentProvider}
            sourceText={activeSourceText}
            sourceLabel={activeSourceLabel}
            sourceChars={activeSourceLabel ? activeSourceText.length : null}
            images={activeImages}
            checkedActions={checkedActions}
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
              isLoading={isSummarizing}
              selectedMention={selectedMention}
              onSelectMention={setSelectedMention}
            />
          </Suspense>
        )}
      </div>

      {isMobileHistoryOpen && (
        <Suspense fallback={null}>
          <HistoryBottomSheet
            isOpen={isMobileHistoryOpen}
            onClose={() => setIsMobileHistoryOpen(false)}
            entries={history}
            activeId={activeHistoryId}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSelect={handleSelectHistory}
            onTogglePin={handleTogglePinHistory}
            onDelete={handleDeleteHistory}
            onClearAll={handleClearHistory}
          />
        </Suspense>
      )}
    </div>
  );
}
