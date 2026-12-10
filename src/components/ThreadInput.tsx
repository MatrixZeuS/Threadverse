import type { KeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  RotateCw,
  Search,
} from 'lucide-react';
import type {
  InputMode,
  LinkDiagnostics,
  SummaryLanguage,
  SummaryLength,
  SummaryOptions,
} from '../types/thread';
import type { PrefetchResponse, SummarizeStage } from '../utils/apiClient';
import { MAX_THREAD_CHARS, isSingleHttpUrl } from '../utils/threadParser';
import { formatLinkDiagnosticsLine, safeHttpUrl } from '../utils/links';
import { RedditImportPanel } from './RedditImportPanel';

interface ThreadInputProps {
  mode: InputMode;
  textValue: string;
  linkValue: string;
  wasTruncated: boolean;
  options: SummaryOptions;
  isLoading: boolean;
  isCollapsed?: boolean;
  hasActiveSummary?: boolean;
  summarizeStage?: SummarizeStage | null;
  linkPreview?: PrefetchResponse | null;
  isPrefetchingLink?: boolean;
  error: string | null;
  errorCode: string | null;
  errorDiagnostics?: LinkDiagnostics | null;
  browserImportTitle?: string | null;
  removedClutterLines?: number;
  matureMode?: boolean;
  matureAutoNotice?: string | null;
  onToggleMatureMode?: () => void;
  onTurnOffMatureMode?: () => void;
  onChangeMode: (next: InputMode) => void;
  onChangeText: (raw: string) => void;
  onChangeLink: (raw: string) => void;
  onSwitchToLinkFromText: () => void;
  onSwitchToTextFromError: () => void;
  onChangeOptions: (next: SummaryOptions) => void;
  onToggleCollapse?: () => void;
  onSubmit: () => void;
  onLoadSample: () => void;
  onFindThreadsInSearch?: () => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  linkInputRef?: React.RefObject<HTMLInputElement | null>;
}

const LENGTH_OPTIONS: SummaryLength[] = ['Brief', 'Normal', 'Detailed'];
const LANGUAGE_OPTIONS: SummaryLanguage[] = [
  'English',
  'Hindi',
  'Kannada',
  'Tamil',
  'Telugu',
];

const LINK_ERROR_CODES = new Set([
  'DNS_FAILED',
  'SITE_REFUSED',
  'LOGIN_OR_AGE_WALL',
  'EMPTY_EXTRACTION',
  'LINK_FETCH_FAILED',
  'HN_FETCH_FAILED',
  'REDDIT_SHARE_LINK',
  'REDDIT_ARCHIVE_FAILED',
]);

export function ThreadInput({
  mode,
  textValue,
  linkValue,
  wasTruncated,
  options,
  isLoading,
  isCollapsed = false,
  hasActiveSummary = false,
  summarizeStage,
  linkPreview,
  isPrefetchingLink,
  error,
  errorCode,
  errorDiagnostics = null,
  browserImportTitle = null,
  removedClutterLines = 0,
  matureMode = false,
  matureAutoNotice = null,
  onToggleMatureMode,
  onTurnOffMatureMode,
  onChangeMode,
  onChangeText,
  onChangeLink,
  onSwitchToLinkFromText,
  onSwitchToTextFromError,
  onChangeOptions,
  onToggleCollapse,
  onSubmit,
  onLoadSample,
  onFindThreadsInSearch,
  textareaRef,
  linkInputRef,
}: ThreadInputProps) {
  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!isLoading) {
        onSubmit();
      }
    }
  };

  const handleLinkKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
      e.preventDefault();
      if (!isLoading) {
        onSubmit();
      }
    }
  };

  const looksLikePastedLink = mode === 'text' && isSingleHttpUrl(textValue);
  const safeLinkHref = mode === 'link' ? safeHttpUrl(linkValue) : null;

  const submitLabel = isLoading
    ? summarizeStage === 'fetching'
      ? 'Fetching thread…'
      : 'Writing summary…'
    : 'Summarize thread';

  const compactSummaryDescriptor =
    mode === 'link'
      ? linkValue.trim() || 'Thread link'
      : textValue
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.length > 0) || 'Pasted discussion';

  const isLinkFailure = Boolean(
    error && (mode === 'link' || (errorCode && LINK_ERROR_CODES.has(errorCode)) || errorDiagnostics),
  );

  if (isCollapsed && hasActiveSummary && !error) {
    return (
      <section
        data-no-print="true"
        aria-label="Thread input"
        className="relative overflow-hidden rounded-[22px] border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] px-4 sm:px-5 py-3.5"
      >
        {isLoading && (
          <div
            aria-hidden="true"
            className="absolute top-0 left-0 right-0 h-[3px] overflow-hidden bg-[#5B5BF0]/20"
          >
            <div className="loading-accent-bar h-full w-2/5 bg-[#5B5BF0]" />
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1 flex items-center gap-2 text-[13px]">
            <span className="font-semibold text-[#0F1419] dark:text-white shrink-0 whitespace-nowrap">
              {mode === 'link' ? 'From link' : 'Paste text'}
            </span>
            <span aria-hidden="true" className="text-[#4B5563] dark:text-[#9BA6B2] shrink-0">
              ·
            </span>
            {safeLinkHref ? (
              <a
                href={safeLinkHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 text-[#4646D8] dark:text-[#9696FF] hover:underline truncate inline-flex items-center gap-1 transition-colors duration-150"
              >
                <span className="truncate">{compactSummaryDescriptor}</span>
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </a>
            ) : (
              <span className="min-w-0 flex-1 text-[#4B5563] dark:text-[#9BA6B2] truncate">
                {compactSummaryDescriptor}
              </span>
            )}
            <span className="hidden lg:inline-flex items-center gap-2 text-[#4B5563] dark:text-[#9BA6B2] shrink-0 max-w-[240px]">
              <span aria-hidden="true">·</span>
              <span className="truncate">
                {options.length} · {options.language}
                {options.focus.trim() ? ` · ${options.focus.trim()}` : ''}
              </span>
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-expanded="false"
                className="min-h-[38px] px-4 rounded-full text-[13px] font-medium bg-[#F7F8FA] dark:bg-white/[0.05] border border-[#D4DBE2] dark:border-white/[0.12] text-[#0F1419] dark:text-white hover:bg-[#EEF2F5] dark:hover:bg-white/[0.1] inline-flex items-center gap-1.5 transition-colors duration-150 whitespace-nowrap shrink-0"
              >
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                <span>Edit input</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSubmit}
              disabled={isLoading}
              className="min-h-[38px] px-4 rounded-full text-[13px] font-semibold bg-[#5B5BF0] text-white hover:bg-[#4949DC] active:scale-[0.98] disabled:opacity-60 inline-flex items-center gap-1.5 transition-[background-color,transform] duration-150 whitespace-nowrap shrink-0"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isLoading ? 'Updating…' : 'Re-summarize'}</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      data-no-print="true"
      aria-label="Thread input"
      className="relative overflow-hidden rounded-[24px] border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-4 sm:p-6"
    >
      {isLoading && (
        <div
          aria-hidden="true"
          className="absolute top-0 left-0 right-0 h-[3px] overflow-hidden bg-[#5B5BF0]/20"
        >
          <div className="loading-accent-bar h-full w-2/5 bg-[#5B5BF0]" />
        </div>
      )}

      {/* Animated sliding pill mode switch + utility actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div
          role="tablist"
          aria-label="Input mode"
          className="relative grid grid-cols-2 w-[232px] rounded-full p-1 border border-[#D4DBE2] dark:border-white/[0.08] bg-[#EEF1F5] dark:bg-[#141416]"
        >
          <span
            aria-hidden="true"
            className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[#0F1419] dark:bg-[#F2F2F3] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
              mode === 'link' ? 'translate-x-full' : 'translate-x-0'
            }`}
          />
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'text'}
            onClick={() => onChangeMode('text')}
            className={`relative z-10 min-h-[36px] px-3 rounded-full text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0] ${
              mode === 'text'
                ? 'text-white dark:text-[#0A0B0D]'
                : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-white'
            }`}
          >
            Paste text
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'link'}
            onClick={() => onChangeMode('link')}
            className={`relative z-10 min-h-[36px] px-3 rounded-full text-[13px] font-semibold transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0] ${
              mode === 'link'
                ? 'text-white dark:text-[#0A0B0D]'
                : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-white'
            }`}
          >
            From link
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {mode === 'text' ? (
            <>
              <button
                type="button"
                onClick={onLoadSample}
                disabled={isLoading}
                className="min-h-[38px] px-3 rounded-lg text-[13px] font-medium text-[#4646D8] dark:text-[#9696FF] hover:bg-[#EEF2F5] dark:hover:bg-[#1B222A] transition-colors duration-150 disabled:opacity-50 whitespace-nowrap"
              >
                Load sample
              </button>
              <span
                data-testid="char-counter"
                className="text-[13px] font-mono text-[#4B5563] dark:text-[#9BA6B2] tabular-nums"
              >
                {textValue.length.toLocaleString('en-US')} / {MAX_THREAD_CHARS.toLocaleString('en-US')}
              </span>
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              {onFindThreadsInSearch && (
                <button
                  type="button"
                  onClick={onFindThreadsInSearch}
                  className="min-h-[38px] px-3 rounded-lg text-[13px] font-medium text-[#4646D8] dark:text-[#9696FF] hover:bg-[#EEF2F5] dark:hover:bg-[#1B222A] inline-flex items-center gap-1.5 transition-colors duration-150 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Find threads via Search</span>
                </button>
              )}
            </div>
          )}
          {hasActiveSummary && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded="true"
              className="min-h-[38px] px-2.5 rounded-lg text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:bg-[#EEF2F5] dark:hover:bg-[#1B222A] inline-flex items-center gap-1 transition-colors duration-150 whitespace-nowrap"
            >
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
              <span>Minimize</span>
            </button>
          )}
        </div>
      </div>

      {mode === 'text' ? (
        <>
          <label htmlFor="thread-textarea" className="sr-only">
            Discussion thread text
          </label>
          {browserImportTitle && (
            <p
              data-testid="browser-import-label"
              className="mb-2 text-[13px] font-medium text-[#4646D8] dark:text-[#9696FF]"
            >
              Imported from your browser: {browserImportTitle}
            </p>
          )}
          <textarea
            ref={textareaRef}
            id="thread-textarea"
            value={textValue}
            onChange={(e) => onChangeText(e.target.value)}
            onKeyDown={handleTextareaKeyDown}
            rows={6}
            placeholder="Paste the thread text here — the original post and its comments."
            className="w-full rounded-xl border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] p-3.5 text-[15px] leading-relaxed text-[#0F1419] dark:text-[#F2F2F3] placeholder:text-[#65727D] dark:placeholder:text-[#8A8F98] resize-y min-h-[152px]"
          />

          {looksLikePastedLink && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DCE2E7] dark:border-[#262F38] bg-[#F7F8FA] dark:bg-[#0B0E11] px-3.5 py-2">
              <span className="text-[13px] text-[#33414D] dark:text-[#B8C2CC]">
                This looks like a link. Fetch and summarize it directly?
              </span>
              <button
                type="button"
                onClick={onSwitchToLinkFromText}
                className="min-h-[34px] px-3 rounded-lg text-[13px] font-semibold bg-[#5B5BF0] text-white hover:bg-[#4949DC] transition-colors duration-150 whitespace-nowrap"
              >
                Use From link
              </button>
            </div>
          )}

          {removedClutterLines > 0 && (
            <p
              role="status"
              data-testid="clutter-cleaned-note"
              className="mt-2 text-[13px] text-[#4B5563] dark:text-[#9BA6B2]"
            >
              Removed {removedClutterLines}{' '}
              {removedClutterLines === 1 ? 'line' : 'lines'} of page clutter.
            </p>
          )}

          {wasTruncated && (
            <p
              role="status"
              className="mt-2 text-[13px] text-[#8A5A00] dark:text-[#F5B942]"
            >
              Your pasted text exceeded 40,000 characters and was truncated to 40,000 characters.
            </p>
          )}
        </>
      ) : (
        <div>
          <label htmlFor="thread-link-input" className="sr-only">
            Thread link URL
          </label>
          <div className="relative flex items-center">
            <Link2
              aria-hidden="true"
              className="w-4 h-4 text-[#5C6873] dark:text-[#86939E] absolute left-3.5 pointer-events-none"
            />
            <input
              ref={linkInputRef}
              id="thread-link-input"
              type="url"
              value={linkValue}
              onChange={(e) => onChangeLink(e.target.value)}
              onKeyDown={handleLinkKeyDown}
              placeholder="Paste a thread or article link, e.g. https://www.reddit.com/r/..."
              className="w-full min-h-[48px] pl-10 pr-24 rounded-xl text-[15px] border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] text-[#0F1419] dark:text-[#F2F2F3] placeholder:text-[#65727D] dark:placeholder:text-[#8A8F98]"
            />
            {safeLinkHref && (
              <a
                href={safeLinkHref}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute right-2.5 min-h-[32px] px-2.5 rounded-md text-[13px] font-medium text-[#4646D8] dark:text-[#9696FF] hover:bg-[#E9EDF1] dark:hover:bg-[#1B222A] inline-flex items-center gap-1 transition-colors duration-150"
              >
                <span>Open</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
            {isPrefetchingLink && !error ? (
              <span className="text-[#4B5563] dark:text-[#9BA6B2]">
                Checking link preview…
              </span>
            ) : linkPreview ? (
              <span className="inline-flex items-center gap-1.5 text-[#127A38] dark:text-[#4ADE80] font-medium tabular-nums">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Ready: {linkPreview.source_label} · ~{linkPreview.estimated_comments} comments ·{' '}
                {linkPreview.char_count.toLocaleString('en-US')} chars
                {linkPreview.images.length > 0
                  ? ` · ${linkPreview.images.length} ${linkPreview.images.length === 1 ? 'image' : 'images'}`
                  : ''}
                {(linkPreview.videos?.length ?? 0) > 0
                  ? ` · ${linkPreview.videos?.length} ${linkPreview.videos?.length === 1 ? 'video' : 'videos'}`
                  : ''}
              </span>
            ) : (
              <span className="text-[#4B5563] dark:text-[#9BA6B2]">
                Reads Reddit via a public archive, Hacker News via API, or normal web pages (up to 40,000 characters).
              </span>
            )}
          </div>

          <details
            data-testid="more-ways-to-import"
            className="mt-2.5 rounded-xl border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] px-3.5 py-2.5"
          >
            <summary className="cursor-pointer select-none text-[13px] font-medium text-[#4646D8] dark:text-[#9696FF] hover:underline">
              More ways to import
            </summary>
            <RedditImportPanel
              compact
              threadUrl={safeLinkHref}
              onSwitchToText={onSwitchToTextFromError}
            />
          </details>
        </div>
      )}

      {/* Options row */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        <div className="sm:col-span-4">
          <span
            id="length-label"
            className="block text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] mb-1.5"
          >
            Length
          </span>
          <div
            role="group"
            aria-labelledby="length-label"
            className="inline-flex w-full rounded-lg p-1 border border-[#D4DBE2] dark:border-[#262F38] bg-[#F7F8FA] dark:bg-[#0D1116]"
          >
            {LENGTH_OPTIONS.map((len) => {
              const selected = options.length === len;
              return (
                <button
                  key={len}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChangeOptions({ ...options, length: len })}
                  className={`flex-1 min-h-[36px] px-2 rounded-md text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                    selected
                      ? 'bg-[#5B5BF0] text-white'
                      : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                  }`}
                >
                  {len}
                </button>
              );
            })}
          </div>
        </div>

        <div className="sm:col-span-3">
          <label
            htmlFor="summary-language"
            className="block text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] mb-1.5"
          >
            Language
          </label>
          <div className="relative">
            <select
              id="summary-language"
              value={options.language}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  language: e.target.value as SummaryLanguage,
                })
              }
              className="w-full appearance-none min-h-[44px] pl-3.5 pr-9 rounded-lg text-[14px] border border-[#D4DBE2] dark:border-[#262F38] bg-[#F7F8FA] dark:bg-[#0D1116] text-[#0F1419] dark:text-[#EFF3F6]"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="w-4 h-4 text-[#4B5563] dark:text-[#9BA6B2] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
          </div>
        </div>

        <div className="sm:col-span-5">
          <label
            htmlFor="summary-focus"
            className="block text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] mb-1.5"
          >
            Focus (optional)
          </label>
          <input
            id="summary-focus"
            type="text"
            value={options.focus}
            onChange={(e) => onChangeOptions({ ...options, focus: e.target.value })}
            placeholder='e.g. "only things under ₹20,000"'
            className="w-full min-h-[44px] px-3.5 rounded-lg text-[14px] border border-[#D4DBE2] dark:border-[#262F38] bg-[#F7F8FA] dark:bg-[#0D1116] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#4B5563] dark:placeholder:text-[#9BA6B2]"
          />
        </div>
      </div>

      {/* Quick focus interactive buttons + Mature mode toggle */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Quick focus presets"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="text-[13px] text-[#4B5563] dark:text-[#9BA6B2] mr-1">
            Quick focus:
          </span>
          {['Pros & cons', 'Price & deals', 'Warnings only', 'Top picks'].map((preset) => {
            const isSelected = options.focus.trim().toLowerCase() === preset.toLowerCase();
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  onChangeOptions({
                    ...options,
                    focus: isSelected ? '' : preset,
                  })
                }
                className={`min-h-[34px] px-3.5 rounded-full text-[13px] font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0] ${
                  isSelected
                    ? 'bg-[#5B5BF0] text-white'
                    : 'bg-[#F7F8FA] dark:bg-white/[0.04] border border-[#D4DBE2] dark:border-white/[0.1] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-white hover:border-[#5B5BF0]/45'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>

        {onToggleMatureMode && (
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(matureMode)}
            data-testid="mature-mode-toggle"
            onClick={onToggleMatureMode}
            className="min-h-[34px] inline-flex items-center gap-2 text-[13px] font-medium text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-white cursor-pointer"
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors duration-150 ${
                matureMode
                  ? 'bg-[#5B5BF0] border-[#5B5BF0]'
                  : 'bg-[#DCE2E7] dark:bg-white/[0.14] border-transparent'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transform transition-transform duration-150 mt-[1px] ${
                  matureMode ? 'translate-x-4 ml-[1px]' : 'translate-x-[1px]'
                }`}
              />
            </span>
            <span>Mature content (18+)</span>
          </button>
        )}
      </div>

      {matureAutoNotice && (
        <div
          role="status"
          data-testid="mature-auto-notice"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F5B13D]/35 bg-[#F5B13D]/10 px-3 py-1.5 text-[12.5px] text-[#9A5200] dark:text-[#F5B13D]"
        >
          <span>{matureAutoNotice}</span>
          {onTurnOffMatureMode && (
            <button
              type="button"
              onClick={onTurnOffMatureMode}
              className="font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer"
            >
              Turn off
            </button>
          )}
        </div>
      )}

      {/* Error banner */}
      <div aria-live="polite" className="mt-3">
        {error && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-[#E11D48]/35 bg-[#E11D48]/8 px-4 py-3 space-y-2 text-[14px] text-[#8F152D] dark:text-[#FFD6DE]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle
                  aria-hidden="true"
                  className="w-4 h-4 text-[#BE123C] dark:text-[#FB7185] shrink-0 mt-0.5"
                />
                <span>{error}</span>
              </div>
              {isLinkFailure && (
                <div className="flex items-center gap-2 shrink-0">
                  {safeLinkHref && (
                    <a
                      href={safeLinkHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] px-3 rounded-lg text-[13px] font-medium border border-[#E11D48]/30 text-[#8F152D] dark:text-[#FFD6DE] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>Open link</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={onSwitchToTextFromError}
                    className="min-h-[34px] px-3 rounded-lg text-[13px] font-semibold bg-[#0F1419] dark:bg-[#EFF3F6] text-white dark:text-[#0B0E11] hover:opacity-90 transition-opacity duration-150 whitespace-nowrap"
                  >
                    Paste text instead
                  </button>
                </div>
              )}
            </div>

            {errorDiagnostics && (
              <details
                data-testid="link-error-details"
                className="pt-1 border-t border-[#E11D48]/20 text-[12.5px]"
              >
                <summary className="cursor-pointer select-none font-medium opacity-85 hover:opacity-100">
                  Details
                </summary>
                <p className="mt-1.5 font-mono text-[12px] opacity-90">
                  {formatLinkDiagnosticsLine(errorDiagnostics)}
                </p>
              </details>
            )}
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-[#E7ECF0] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] text-[#4B5563] dark:text-[#9BA6B2]">
          Press <kbd className="font-mono text-[13px]">Ctrl+Enter</kbd> or{' '}
          <kbd className="font-mono text-[13px]">Cmd+Enter</kbd> ·{' '}
          <kbd className="font-mono text-[13px]">Cmd+K</kbd> quick menu
        </span>
        <button
          type="button"
          onClick={onSubmit}
          disabled={isLoading}
          className="min-h-[44px] px-6 rounded-full text-[14px] font-semibold bg-[#5B5BF0] text-white hover:bg-[#4949DC] active:scale-[0.98] disabled:opacity-60 transition-[background-color,transform] duration-150 inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0]"
        >
          <span>{submitLabel}</span>
        </button>
      </div>
    </section>
  );
}
