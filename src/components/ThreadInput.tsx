import type { KeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Link2,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import type {
  InputMode,
  SummaryLanguage,
  SummaryLength,
  SummaryOptions,
} from '../types/thread';
import type { PrefetchResponse, SummarizeStage } from '../utils/apiClient';
import { MAX_THREAD_CHARS, isSingleHttpUrl } from '../utils/threadParser';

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
  onChangeMode: (next: InputMode) => void;
  onChangeText: (raw: string) => void;
  onChangeLink: (raw: string) => void;
  onSwitchToLinkFromText: () => void;
  onSwitchToTextFromError: () => void;
  onChangeOptions: (next: SummaryOptions) => void;
  onToggleCollapse?: () => void;
  onSubmit: () => void;
  onLoadSample: () => void;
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
  onChangeMode,
  onChangeText,
  onChangeLink,
  onSwitchToLinkFromText,
  onSwitchToTextFromError,
  onChangeOptions,
  onToggleCollapse,
  onSubmit,
  onLoadSample,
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

  const submitLabel = isLoading
    ? summarizeStage === 'fetching'
      ? 'Fetching thread...'
      : 'Writing summary...'
    : 'Summarize thread';

  const compactSummaryDescriptor =
    mode === 'link'
      ? linkValue.trim() || 'Thread link'
      : textValue
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.length > 0) || 'Pasted discussion';

  if (isCollapsed && hasActiveSummary && !error) {
    return (
      <section
        data-no-print="true"
        aria-label="Thread input"
        className="relative overflow-hidden rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] px-4 py-3"
      >
        {isLoading && (
          <div
            aria-hidden="true"
            className="absolute top-0 left-0 right-0 h-[3px] overflow-hidden bg-[#FF4500]/20"
          >
            <div className="loading-accent-bar h-full w-2/5 bg-[#FF4500]" />
          </div>
        )}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1 flex items-center gap-2 text-[13px]">
            <span className="font-semibold text-[#11161A] dark:text-[#F2F5F7] shrink-0 whitespace-nowrap">
              {mode === 'link' ? 'From link' : 'Paste text'}
            </span>
            <span aria-hidden="true" className="text-[#626F77] dark:text-[#7F8C94] shrink-0">
              ·
            </span>
            <span className="min-w-0 flex-1 text-[#3B444B] dark:text-[#B8C2C8] truncate">
              {compactSummaryDescriptor}
            </span>
            <span className="hidden lg:inline-flex items-center gap-2 text-[#626F77] dark:text-[#7F8C94] shrink-0 max-w-[240px]">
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
                className="min-h-[40px] px-3.5 rounded-xl text-[13px] font-medium bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#11161A] dark:text-[#F2F5F7] hover:bg-[#EEF1F4] dark:hover:bg-[#2A3236] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                <span>Edit input</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSubmit}
              disabled={isLoading}
              className="min-h-[40px] px-3.5 rounded-full text-[13px] font-semibold bg-[#FF4500] text-white hover:bg-[#E03D00] disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{isLoading ? 'Updating...' : 'Re-summarize'}</span>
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
      className="relative overflow-hidden rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-4 sm:p-5"
    >
      {/* Loading sliding accent line across the top */}
      {isLoading && (
        <div
          aria-hidden="true"
          className="absolute top-0 left-0 right-0 h-[3px] overflow-hidden bg-[#FF4500]/20"
        >
          <div className="loading-accent-bar h-full w-2/5 bg-[#FF4500]" />
        </div>
      )}

      {/* Mode segmented switch + sample/counter/collapse */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div
          role="tablist"
          aria-label="Input mode"
          className="inline-flex rounded-xl p-1 border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'text'}
            onClick={() => onChangeMode('text')}
            className={`min-h-[40px] px-4 rounded-lg text-[14px] font-medium transition-colors whitespace-nowrap ${
              mode === 'text'
                ? 'bg-[#11161A] text-white dark:bg-[#2A3236]'
                : 'text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
            }`}
          >
            Paste text
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'link'}
            onClick={() => onChangeMode('link')}
            className={`min-h-[40px] px-4 rounded-lg text-[14px] font-medium transition-colors whitespace-nowrap ${
              mode === 'link'
                ? 'bg-[#11161A] text-white dark:bg-[#2A3236]'
                : 'text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
            }`}
          >
            From link
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {mode === 'text' && (
            <>
              <button
                type="button"
                onClick={onLoadSample}
                disabled={isLoading}
                className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium text-[#4A62D8] dark:text-[#8FA5FF] hover:bg-[#EEF1F4] dark:hover:bg-[#2A3236] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                Load sample thread
              </button>
              <span
                data-testid="char-counter"
                className="text-[13px] font-mono text-[#626F77] dark:text-[#7F8C94] tabular-nums"
              >
                {textValue.length.toLocaleString('en-US')} / {MAX_THREAD_CHARS.toLocaleString('en-US')}
              </span>
            </>
          )}
          {hasActiveSummary && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-expanded="true"
              className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94] hover:text-[#11161A] dark:hover:text-[#F2F5F7] hover:bg-[#EEF1F4] dark:hover:bg-[#2A3236] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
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
          <textarea
            ref={textareaRef}
            id="thread-textarea"
            value={textValue}
            onChange={(e) => onChangeText(e.target.value)}
            onKeyDown={handleTextareaKeyDown}
            rows={6}
            placeholder="Paste the thread text here: the post and its comments."
            className="w-full rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] p-3.5 text-[15px] leading-relaxed text-[#11161A] dark:text-[#F2F5F7] placeholder:text-[#626F77] dark:placeholder:text-[#7F8C94] resize-y min-h-[152px]"
          />

          {looksLikePastedLink && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] px-3.5 py-2">
              <span className="text-[13px] text-[#3B444B] dark:text-[#B8C2C8]">
                This looks like a link. Summarize it as a link?
              </span>
              <button
                type="button"
                onClick={onSwitchToLinkFromText}
                className="min-h-[36px] px-3 rounded-lg text-[13px] font-medium bg-[#11161A] dark:bg-[#2A3236] text-white hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                Use From link
              </button>
            </div>
          )}

          {wasTruncated && (
            <p
              role="status"
              className="mt-2 text-[13px] text-[#855800] dark:text-[#FFD166]"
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
              className="w-4 h-4 text-[#626F77] dark:text-[#7F8C94] absolute left-4 pointer-events-none"
            />
            <input
              ref={linkInputRef}
              id="thread-link-input"
              type="url"
              value={linkValue}
              onChange={(e) => onChangeLink(e.target.value)}
              onKeyDown={handleLinkKeyDown}
              placeholder="Paste a thread link, e.g. a Reddit post"
              className="w-full min-h-[48px] pl-10 pr-4 rounded-xl text-[15px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#11161A] dark:text-[#F2F5F7] placeholder:text-[#626F77] dark:placeholder:text-[#7F8C94]"
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
            {isPrefetchingLink ? (
              <span className="text-[#626F77] dark:text-[#7F8C94]">
                Pre-loading link preview in background...
              </span>
            ) : linkPreview ? (
              <span className="inline-flex items-center gap-1.5 text-[#0B6636] dark:text-[#3DDC84] font-medium tabular-nums">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Ready: {linkPreview.source_label} · ~{linkPreview.estimated_comments} comments ·{' '}
                {linkPreview.char_count.toLocaleString('en-US')} chars
                {linkPreview.images.length > 0
                  ? ` · ${linkPreview.images.length} ${linkPreview.images.length === 1 ? 'image' : 'images'}`
                  : ''}
              </span>
            ) : (
              <span className="text-[#626F77] dark:text-[#7F8C94]">
                Fetches the post and discussion comments on the server (up to 40,000 characters).
              </span>
            )}
          </div>
        </div>
      )}

      {/* Options row */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
        {/* Length segmented control */}
        <div className="sm:col-span-4">
          <span
            id="length-label"
            className="block text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94] mb-1.5"
          >
            Length
          </span>
          <div
            role="group"
            aria-labelledby="length-label"
            className="inline-flex w-full rounded-xl p-1 border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113]"
          >
            {LENGTH_OPTIONS.map((len) => {
              const selected = options.length === len;
              return (
                <button
                  key={len}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onChangeOptions({ ...options, length: len })}
                  className={`flex-1 min-h-[40px] px-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-[#11161A] text-white dark:bg-[#2A3236]'
                      : 'text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
                  }`}
                >
                  {len}
                </button>
              );
            })}
          </div>
        </div>

        {/* Language selector */}
        <div className="sm:col-span-3">
          <label
            htmlFor="summary-language"
            className="block text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94] mb-1.5"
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
              className="w-full appearance-none min-h-[44px] pl-3.5 pr-9 rounded-xl text-[14px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#11161A] dark:text-[#F2F5F7]"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="w-4 h-4 text-[#626F77] dark:text-[#7F8C94] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
          </div>
        </div>

        {/* Optional Focus field */}
        <div className="sm:col-span-5">
          <label
            htmlFor="summary-focus"
            className="block text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94] mb-1.5"
          >
            Focus (optional)
          </label>
          <input
            id="summary-focus"
            type="text"
            value={options.focus}
            onChange={(e) => onChangeOptions({ ...options, focus: e.target.value })}
            placeholder='e.g. "only things under ₹20,000"'
            className="w-full min-h-[44px] px-3.5 rounded-xl text-[14px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#11161A] dark:text-[#F2F5F7] placeholder:text-[#626F77] dark:placeholder:text-[#7F8C94]"
          />
        </div>
      </div>

      {/* Quick focus presets */}
      <div
        role="group"
        aria-label="Quick focus presets"
        className="mt-3 flex flex-wrap items-center gap-1.5"
      >
        <span className="text-[13px] text-[#626F77] dark:text-[#7F8C94] mr-1">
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
              className={`min-h-[40px] px-3 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                isSelected
                  ? 'bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113]'
                  : 'bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
              }`}
            >
              {preset}
            </button>
          );
        })}
      </div>

      {/* Error banner */}
      <div aria-live="polite" className="mt-3">
        {error && (
          <div
            role="alert"
            className="mb-3 rounded-[12px] border border-[#FF5C7A]/35 bg-[#FF5C7A]/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-[14px] text-[#8F152D] dark:text-[#FFD6DE]"
          >
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertCircle
                aria-hidden="true"
                className="w-4 h-4 text-[#B81D3A] dark:text-[#FF5C7A] shrink-0 mt-0.5"
              />
              <span>{error}</span>
            </div>
            {errorCode === 'LINK_FETCH_FAILED' && (
              <button
                type="button"
                onClick={onSwitchToTextFromError}
                className="min-h-[36px] px-3.5 rounded-lg text-[13px] font-semibold bg-[#11161A] dark:bg-[#2A3236] text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                Paste text instead
              </button>
            )}
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-[#E1E5E8] dark:border-[#2A3236] flex flex-wrap items-center justify-between gap-3">
        <span className="text-[13px] text-[#626F77] dark:text-[#7F8C94]">
          Press <kbd className="font-mono text-[12px]">Ctrl+Enter</kbd> or{' '}
          <kbd className="font-mono text-[12px]">Cmd+Enter</kbd> to summarize
        </span>
        <button
          type="button"
          onClick={onSubmit}
          disabled={isLoading}
          className="min-h-[44px] px-5 rounded-full text-[14px] font-semibold bg-[#FF4500] text-white hover:bg-[#E03D00] disabled:opacity-60 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-4 h-4" aria-hidden="true" />
          <span>{submitLabel}</span>
        </button>
      </div>
    </section>
  );
}
