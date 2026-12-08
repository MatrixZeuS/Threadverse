import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Download,
  FileJson,
  FileSearch,
  Highlighter,
  Image as ImageIcon,
  Maximize2,
  MinusCircle,
  Printer,
  Quote,
  Scale,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ActualProvider,
  FollowUpTurn,
  Sentiment,
  ThreadImage,
  ThreadSummary,
} from '../types/thread';
import type { PrefetchResponse, SummarizeStage } from '../utils/apiClient';
import {
  getSentimentStyles,
  getThreadTypeColor,
  getThreadTypeInitial,
} from '../utils/categoryTheme';
import {
  buildSuggestedQuestions,
  estimateReadingTimeSaved,
  extractMatchingSnippets,
  formatRelativeTime,
  formatSummaryJson,
  formatSummaryMarkdown,
  formatSummaryPlainText,
  parseThreadComments,
  sortCommentsByTopScore,
  splitTextByHighlightTerms,
} from '../utils/threadParser';

interface SummaryFeedProps {
  summary: ThreadSummary | null;
  provider: ActualProvider | null;
  sourceText: string;
  sourceLabel?: string | null;
  sourceChars?: number | null;
  images?: ThreadImage[];
  checkedActions?: number[];
  isLoading?: boolean;
  summarizeStage?: SummarizeStage | null;
  streamedSource?: PrefetchResponse | null;
  selectedMention: string | null;
  onSelectMention: (name: string | null) => void;
  onToggleAction?: (index: number) => void;
  followUps: FollowUpTurn[];
  isFollowUpLoading: boolean;
  followUpError: string | null;
  onAskFollowUp: (question: string) => void;
  onClearFollowUps: () => void;
  onLoadSample?: () => void;
}

function HighlightedText({
  text,
  terms,
}: {
  text: string;
  terms: string[];
}) {
  if (terms.length === 0) {
    return <>{text}</>;
  }
  const segments = splitTextByHighlightTerms(text, terms);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.highlighted ? (
          <mark
            key={idx}
            className="rounded px-0.5 bg-[#FFD166]/55 dark:bg-[#FFD166]/30 text-[#11161A] dark:text-[#F2F5F7] font-semibold"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        ),
      )}
    </>
  );
}

function InlineSentimentLabel({ sentiment }: { sentiment: Sentiment }) {
  const style = getSentimentStyles(sentiment);
  const Icon =
    sentiment === 'positive'
      ? CheckCircle2
      : sentiment === 'negative'
        ? XCircle
        : MinusCircle;

  const textColor =
    sentiment === 'positive'
      ? 'text-[#0B6636] dark:text-[#3DDC84]'
      : sentiment === 'negative'
        ? 'text-[#B81D3A] dark:text-[#FF5C7A]'
        : 'text-[#855800] dark:text-[#FFD166]';

  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${textColor}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}

export function SummaryFeed({
  summary,
  provider,
  sourceText,
  sourceLabel,
  sourceChars,
  images = [],
  checkedActions = [],
  isLoading = false,
  summarizeStage,
  streamedSource,
  selectedMention,
  onSelectMention,
  onToggleAction,
  followUps,
  isFollowUpLoading,
  followUpError,
  onAskFollowUp,
  onClearFollowUps,
  onLoadSample,
}: SummaryFeedProps) {
  const [copiedAction, setCopiedAction] = useState<'copy' | 'share' | null>(null);
  const [questionInput, setQuestionInput] = useState('');
  const [isExcerptsOpen, setIsExcerptsOpen] = useState(false);
  const [excerptsTab, setExcerptsTab] = useState<'search' | 'top'>('search');
  const [excerptQuery, setExcerptQuery] = useState('');
  const [activeHighlightWord, setActiveHighlightWord] = useState<string | null>(null);
  const [customHighlightInput, setCustomHighlightInput] = useState('');
  const [highlightAll, setHighlightAll] = useState(false);
  const [compactView, setCompactView] = useState(false);
  const [sentimentFilter, setSentimentFilter] = useState<'all' | Sentiment>('all');
  const [mentionSort, setMentionSort] = useState<'mentions' | 'name'>('mentions');
  const [failedImageUrls, setFailedImageUrls] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const excerptsSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (selectedMention) {
      setIsExcerptsOpen(true);
      setExcerptsTab('search');
      setExcerptQuery(selectedMention);
      setActiveHighlightWord(selectedMention);
      setHighlightAll(false);
      window.setTimeout(() => {
        excerptsSectionRef.current?.scrollIntoView({ block: 'nearest' });
      }, 0);
    }
  }, [selectedMention]);

  useEffect(() => {
    if (!selectedMention) {
      setIsExcerptsOpen(false);
      setExcerptQuery('');
    }
  }, [summary, selectedMention]);

  useEffect(() => {
    setActiveHighlightWord(null);
    setCustomHighlightInput('');
    setHighlightAll(false);
    setSentimentFilter('all');
    setMentionSort('mentions');
    setExcerptsTab('search');
    setFailedImageUrls([]);
    setLightboxIndex(null);
  }, [summary]);

  const visibleImages = images.filter((img) => !failedImageUrls.includes(img.url));

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight' && visibleImages.length > 1) {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % visibleImages.length,
        );
      } else if (e.key === 'ArrowLeft' && visibleImages.length > 1) {
        setLightboxIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + visibleImages.length) % visibleImages.length,
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, visibleImages.length]);

  const handleCopy = async (kind: 'copy' | 'share') => {
    if (!summary || !provider) return;
    const text = formatSummaryPlainText(summary, provider);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAction(kind);
      window.setTimeout(() => setCopiedAction(null), 2000);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', 'true');
      el.style.position = 'absolute';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedAction(kind);
      window.setTimeout(() => setCopiedAction(null), 2000);
    }
  };

  const triggerDownload = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const getSlug = () =>
    (summary?.title || 'thread-summary')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'thread-summary';

  const handleDownloadMd = () => {
    if (!summary || !provider) return;
    triggerDownload(
      formatSummaryMarkdown(summary, provider),
      `${getSlug()}.md`,
      'text/markdown;charset=utf-8',
    );
  };

  const handleDownloadJson = () => {
    if (!summary || !provider) return;
    triggerDownload(
      formatSummaryJson(summary, provider, visibleImages),
      `${getSlug()}.json`,
      'application/json;charset=utf-8',
    );
  };

  const handleFollowUpSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = questionInput.trim();
    if (!trimmed || isFollowUpLoading) return;
    onAskFollowUp(trimmed);
    setQuestionInput('');
  };

  const handleToggleExcerpts = () => {
    if (isExcerptsOpen) {
      setIsExcerptsOpen(false);
      setExcerptQuery('');
      onSelectMention(null);
    } else {
      setIsExcerptsOpen(true);
    }
  };

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Immediate streaming skeleton state while loading
  if (isLoading) {
    const previewImages = streamedSource?.images ?? [];
    return (
      <div
        aria-live="polite"
        aria-busy="true"
        className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94]">
          <span className="text-[#FF4500] font-semibold">
            {summarizeStage === 'fetching'
              ? 'Fetching post and comments...'
              : 'Analyzing discussion & building summary...'}
          </span>
          {streamedSource && (
            <span className="tabular-nums">
              {streamedSource.source_label} · ~{streamedSource.estimated_comments} comments ·{' '}
              {streamedSource.char_count.toLocaleString('en-US')} chars
            </span>
          )}
        </div>

        {/* If images already arrived via SSE or prefetch, preview them immediately */}
        {previewImages.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {previewImages.slice(0, 3).map((img) => (
              <div
                key={img.url}
                className="overflow-hidden rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] aspect-video"
              >
                <img
                  src={img.url}
                  alt={img.alt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            ))}
          </div>
        )}

        <div className="space-y-3">
          <div className="skeleton-pulse h-7 w-3/4 rounded-lg bg-[#EEF1F4] dark:bg-[#2A3236]" />
          <div className="skeleton-pulse h-4 w-full rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
          <div className="skeleton-pulse h-4 w-5/6 rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
        </div>

        <div className="border-t border-[#E1E5E8] dark:border-[#2A3236] pt-4 space-y-2.5">
          <div className="skeleton-pulse h-4 w-32 rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
          <div className="skeleton-pulse h-20 w-full rounded-[12px] bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236]" />
        </div>

        <div className="border-t border-[#E1E5E8] dark:border-[#2A3236] pt-4 space-y-2.5">
          <div className="skeleton-pulse h-4 w-44 rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
          <div className="skeleton-pulse h-4 w-11/12 rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
          <div className="skeleton-pulse h-4 w-4/5 rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
        </div>
      </div>
    );
  }

  if (!summary || !provider) {
    return (
      <div
        aria-live="polite"
        className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-6 sm:p-8"
      >
        <div className="max-w-[680px] mx-auto text-center">
          <h2 className="text-[20px] sm:text-[22px] font-bold text-[#11161A] dark:text-[#F2F5F7] text-balance">
            Turn 300 comments into a clear, verifiable answer
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]">
            Paste a long discussion or drop a link above to extract what commenters agree on, where they split, and grounded quotes.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#E1E5E8] dark:border-[#2A3236] pt-6">
          <div>
            <p className="text-[14px] font-bold text-[#11161A] dark:text-[#F2F5F7]">
              01. Consensus & splits
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#626F77] dark:text-[#7F8C94]">
              See the top verdict alongside the main two-sided disagreements in the thread.
            </p>
          </div>
          <div>
            <p className="text-[14px] font-bold text-[#11161A] dark:text-[#F2F5F7]">
              02. Side-by-side comparison
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#626F77] dark:text-[#7F8C94]">
              Compare mentioned products, specs, and sentiment counts in one scannable matrix.
            </p>
          </div>
          <div>
            <p className="text-[14px] font-bold text-[#11161A] dark:text-[#F2F5F7]">
              03. Verified quotes & images
            </p>
            <p className="mt-1 text-[13px] leading-relaxed text-[#626F77] dark:text-[#7F8C94]">
              Every quote, mention count, and keyword is checked directly against the source text.
            </p>
          </div>
        </div>

        {onLoadSample && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={onLoadSample}
              className="min-h-[44px] px-4 rounded-xl text-[14px] font-semibold border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#11161A] dark:text-[#F2F5F7] hover:border-[#FF4500]/50 inline-flex items-center gap-2 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#FF4500]" aria-hidden="true" />
              <span>Try sample thread</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  const avatarColor = getThreadTypeColor(summary.thread_type);
  const avatarInitial = getThreadTypeInitial(summary.thread_type);

  const highlightedWords = summary.highlighted_words ?? [];
  const comparisons = summary.comparisons ?? [];
  const actionItems = summary.action_items ?? [];
  const customHighlight = customHighlightInput.trim();
  const baseActiveTerms = highlightAll
    ? highlightedWords
    : activeHighlightWord
      ? [activeHighlightWord]
      : [];
  const activeTerms =
    customHighlight.length >= 2 && !baseActiveTerms.includes(customHighlight)
      ? [...baseActiveTerms, customHighlight]
      : baseActiveTerms;

  const readingTimeSaved = estimateReadingTimeSaved(sourceText, summary);
  const parsedComments = sourceText.trim() ? parseThreadComments(sourceText, 60) : [];
  const scoredComments = sortCommentsByTopScore(parsedComments).filter((c) => c.score !== null);

  const trimmedExcerptQuery = excerptQuery.trim();
  const matchingSnippets = trimmedExcerptQuery
    ? extractMatchingSnippets(sourceText, trimmedExcerptQuery, 12)
    : [];

  const previewLines = !trimmedExcerptQuery
    ? sourceText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
        .slice(0, 10)
    : [];

  const suggestedQuestions = buildSuggestedQuestions(summary).filter(
    (q) => !followUps.some((turn) => turn.question.toLowerCase() === q.toLowerCase()),
  );

  const dividerClass = compactView
    ? 'my-4 border-t border-[#E1E5E8] dark:border-[#2A3236]'
    : 'my-6 border-t border-[#E1E5E8] dark:border-[#2A3236]';

  const bodyTextClass = compactView
    ? 'text-[15px] leading-snug text-[#3B444B] dark:text-[#B8C2C8]'
    : 'text-[16px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]';

  const sectionAnchors = [
    summary.best_answer ? { id: 'heading-best-answer', label: 'Best answer' } : null,
    actionItems.length > 0 ? { id: 'heading-checklist', label: 'Checklist' } : null,
    summary.agreement.length > 0 ? { id: 'heading-agreement', label: 'Agreement' } : null,
    summary.disagreements.length > 0
      ? { id: 'heading-disagreements', label: 'Disagreements' }
      : null,
    comparisons.length > 0 || summary.mentioned_items.length >= 2
      ? { id: 'heading-comparison', label: 'Comparison' }
      : null,
    summary.key_quotes.length > 0 ? { id: 'heading-quotes', label: 'Quotes' } : null,
  ].filter((x): x is { id: string; label: string } => x !== null);

  const handleVerifyQuote = (quote: string) => {
    const clean = quote.trim();
    if (!clean || !sourceText.trim()) return;
    const probe = clean.length > 48 ? clean.slice(0, 48) : clean;
    setIsExcerptsOpen(true);
    setExcerptsTab('search');
    setExcerptQuery(probe);
    window.setTimeout(() => {
      excerptsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 0);
  };

  const availableSentiments = (['positive', 'mixed', 'negative'] as Sentiment[]).filter((s) =>
    summary.mentioned_items.some((i) => i.sentiment === s),
  );

  const filteredMentions = summary.mentioned_items
    .filter((item) => sentimentFilter === 'all' || item.sentiment === sentimentFilter)
    .slice()
    .sort((a, b) =>
      mentionSort === 'name'
        ? a.name.localeCompare(b.name)
        : b.count - a.count || a.name.localeCompare(b.name),
    );

  return (
    <div aria-live="polite" className="space-y-4">
      <article className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-5 sm:p-6">
        {/* Clean typographic metadata row + density toggle */}
        <div className="flex items-start sm:items-center justify-between gap-3 mb-3">
          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94]">
            <span
              aria-hidden="true"
              style={{ backgroundColor: avatarColor }}
              className="w-6 h-6 rounded-full shrink-0 inline-flex items-center justify-center text-white text-[12px] font-bold"
            >
              {avatarInitial}
            </span>
            <span>{summary.thread_type}</span>
            <span aria-hidden="true">·</span>
            <span>answered by {provider}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#11161A] dark:text-[#F2F5F7]">
              {summary.agreement_level}% consensus
            </span>
            {readingTimeSaved !== '—' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{readingTimeSaved} saved</span>
              </>
            )}
            {sourceLabel && typeof sourceChars === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {sourceLabel} ({sourceChars.toLocaleString('en-US')} chars)
                </span>
              </>
            )}
          </div>

          <button
            data-no-print="true"
            type="button"
            onClick={() => setCompactView((prev) => !prev)}
            aria-pressed={compactView}
            className="min-h-[38px] px-3 rounded-lg text-[13px] font-medium bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{compactView ? 'Compact view' : 'Standard view'}</span>
          </button>
        </div>

        {/* Title & TL;DR */}
        <h1 className="text-[22px] sm:text-[26px] font-bold leading-snug text-[#11161A] dark:text-[#F2F5F7] text-balance">
          <HighlightedText text={summary.title} terms={activeTerms} />
        </h1>
        <p className={`mt-2.5 ${bodyTextClass}`}>
          <HighlightedText text={summary.tldr} terms={activeTerms} />
        </p>

        {/* Quick section jump bar */}
        {sectionAnchors.length >= 2 && (
          <nav
            data-no-print="true"
            aria-label="Summary sections"
            className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94]"
          >
            {sectionAnchors.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className="py-1 hover:text-[#11161A] dark:hover:text-[#F2F5F7] hover:underline underline-offset-4 transition-colors whitespace-nowrap"
              >
                {sec.label}
              </button>
            ))}
          </nav>
        )}

        {/* Thread images gallery */}
        {visibleImages.length > 0 && (
          <section aria-labelledby="heading-images" className="mt-5">
            <div className="flex items-center gap-2 mb-2.5">
              <ImageIcon
                className="w-4 h-4 text-[#626F77] dark:text-[#7F8C94]"
                aria-hidden="true"
              />
              <h2
                id="heading-images"
                className="text-[14px] font-semibold text-[#11161A] dark:text-[#F2F5F7]"
              >
                Thread images ({visibleImages.length})
              </h2>
            </div>
            <div
              className={`grid gap-2.5 ${
                visibleImages.length === 1
                  ? 'grid-cols-1 max-w-[440px]'
                  : visibleImages.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-2 sm:grid-cols-3'
              }`}
            >
              {visibleImages.map((img, idx) => (
                <button
                  key={img.url}
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  aria-label={`View image ${idx + 1}: ${img.alt}`}
                  className="group relative overflow-hidden rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] aspect-video flex items-center justify-center min-h-[120px]"
                >
                  <img
                    src={img.url}
                    alt={img.alt}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImageUrls((prev) =>
                        prev.includes(img.url) ? prev : [...prev, img.url],
                      )
                    }
                    className="w-full h-full object-cover"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 right-2 w-8 h-8 rounded-lg bg-black/70 text-white flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Highlighted words + custom highlight word */}
        {(highlightedWords.length > 0 || summary.tldr.length > 0) && (
          <section
            data-no-print="true"
            aria-labelledby="heading-highlighted-words"
            className="mt-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <Highlighter
                  className="w-4 h-4 text-[#785000] dark:text-[#FFD166]"
                  aria-hidden="true"
                />
                <h2
                  id="heading-highlighted-words"
                  className="text-[14px] font-semibold text-[#11161A] dark:text-[#F2F5F7]"
                >
                  Highlighted words
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="custom-highlight-input" className="sr-only">
                  Highlight a custom word
                </label>
                <div className="relative flex items-center">
                  <input
                    id="custom-highlight-input"
                    type="text"
                    value={customHighlightInput}
                    onChange={(e) => setCustomHighlightInput(e.target.value)}
                    placeholder="Highlight word..."
                    className="w-36 sm:w-44 min-h-[36px] pl-3 pr-7 rounded-lg text-[13px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#11161A] dark:text-[#F2F5F7] placeholder:text-[#626F77] dark:placeholder:text-[#7F8C94]"
                  />
                  {customHighlightInput && (
                    <button
                      type="button"
                      onClick={() => setCustomHighlightInput('')}
                      aria-label="Clear custom highlight"
                      className="absolute right-1.5 w-6 h-6 rounded flex items-center justify-center text-[#626F77] dark:text-[#7F8C94] hover:text-[#11161A] dark:hover:text-[#F2F5F7]"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {highlightedWords.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHighlightAll((prev) => !prev);
                      if (!highlightAll) {
                        setActiveHighlightWord(null);
                      }
                    }}
                    aria-pressed={highlightAll}
                    className={`min-h-[36px] px-3 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                      highlightAll
                        ? 'bg-[#FFD166]/35 text-[#11161A] dark:text-[#FFD166]'
                        : 'text-[#626F77] dark:text-[#7F8C94] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
                    }`}
                  >
                    {highlightAll ? 'Clear all' : 'Highlight all'}
                  </button>
                )}
              </div>
            </div>

            {highlightedWords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {highlightedWords.map((word) => {
                  const isActive = highlightAll || activeHighlightWord === word;
                  return (
                    <button
                      key={word}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setHighlightAll(false);
                        const nextWord = activeHighlightWord === word ? null : word;
                        setActiveHighlightWord(nextWord);
                        if (nextWord && isExcerptsOpen) {
                          setExcerptQuery(nextWord);
                        }
                      }}
                      className={`min-h-[38px] px-3 rounded-lg text-[13px] font-medium transition-colors ${
                        isActive
                          ? 'bg-[#FFD166]/45 dark:bg-[#FFD166]/25 border border-[#FFD166]/70 text-[#11161A] dark:text-[#F2F5F7]'
                          : 'bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
                      }`}
                    >
                      {word}
                    </button>
                  );
                })}
              </div>
            )}

            {(activeHighlightWord || customHighlight.length >= 2) && sourceText.trim().length > 0 && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = customHighlight.length >= 2 ? customHighlight : activeHighlightWord!;
                    setIsExcerptsOpen(true);
                    setExcerptsTab('search');
                    setExcerptQuery(target);
                    window.setTimeout(() => {
                      excerptsSectionRef.current?.scrollIntoView({ block: 'nearest' });
                    }, 0);
                  }}
                  className="min-h-[38px] px-3 rounded-lg text-[13px] font-medium text-[#4A62D8] dark:text-[#8FA5FF] hover:bg-[#EEF1F4] dark:hover:bg-[#2A3236] transition-colors"
                >
                  Search “{customHighlight.length >= 2 ? customHighlight : activeHighlightWord}” in source excerpts
                </button>
              </div>
            )}
          </section>
        )}

        {/* Best answer */}
        {summary.best_answer && (
          <>
            <div className={dividerClass} />
            <section aria-labelledby="heading-best-answer">
              <div className="flex items-center gap-2.5 mb-3">
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-lg bg-[#FF4500]/15 text-[#D93B00] dark:text-[#FF6D33] flex items-center justify-center shrink-0"
                >
                  <Award className="w-3.5 h-3.5" />
                </span>
                <h2
                  id="heading-best-answer"
                  className="text-[16px] font-bold text-[#11161A] dark:text-[#F2F5F7]"
                >
                  Best answer
                </h2>
              </div>
              <div className="rounded-[12px] border border-[#FF4500]/30 bg-[#FF4500]/[0.05] dark:bg-[#FF4500]/[0.08] p-4">
                <p className="text-[16px] font-medium leading-relaxed text-[#11161A] dark:text-[#F2F5F7]">
                  <HighlightedText text={summary.best_answer.summary} terms={activeTerms} />
                </p>
                {summary.best_answer.why && (
                  <p className="mt-2 text-[14px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]">
                    <HighlightedText text={summary.best_answer.why} terms={activeTerms} />
                  </p>
                )}
              </div>
            </section>
          </>
        )}

        {/* Action checklist */}
        {actionItems.length > 0 && (
          <>
            <div className={dividerClass} />
            <section aria-labelledby="heading-checklist">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="w-6 h-6 rounded-lg bg-[#0B6636]/15 dark:bg-[#3DDC84]/15 text-[#0B6636] dark:text-[#3DDC84] flex items-center justify-center shrink-0"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                  </span>
                  <h2
                    id="heading-checklist"
                    className="text-[16px] font-bold text-[#11161A] dark:text-[#F2F5F7]"
                  >
                    Action checklist
                  </h2>
                </div>
                <span className="text-[13px] font-mono tabular-nums text-[#626F77] dark:text-[#7F8C94]">
                  {checkedActions.filter((idx) => idx >= 0 && idx < actionItems.length).length} /{' '}
                  {actionItems.length} done
                </span>
              </div>
              <ul className="space-y-1.5">
                {actionItems.map((step, idx) => {
                  const isChecked = checkedActions.includes(idx);
                  return (
                    <li key={idx}>
                      <label className="min-h-[44px] flex items-start gap-3 rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] px-3.5 py-2.5 cursor-pointer hover:border-[#FF4500]/40 transition-colors">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleAction?.(idx)}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 shrink-0 ${
                            isChecked
                              ? 'text-[#0B6636] dark:text-[#3DDC84]'
                              : 'text-[#626F77] dark:text-[#7F8C94]'
                          }`}
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </span>
                        <span
                          className={`text-[15px] leading-relaxed transition-colors ${
                            isChecked
                              ? 'line-through text-[#626F77] dark:text-[#7F8C94]'
                              : 'text-[#11161A] dark:text-[#F2F5F7]'
                          }`}
                        >
                          <HighlightedText text={step} terms={activeTerms} />
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}

        {/* What people agree on */}
        {summary.agreement.length > 0 && (
          <>
            <div className={dividerClass} />
            <section aria-labelledby="heading-agreement">
              <div className="flex items-center gap-2.5 mb-3">
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-lg bg-[#3DDC84]/15 text-[#0B6636] dark:text-[#3DDC84] flex items-center justify-center shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </span>
                <h2
                  id="heading-agreement"
                  className="text-[16px] font-bold text-[#11161A] dark:text-[#F2F5F7]"
                >
                  What people agree on
                </h2>
              </div>
              <ul className="space-y-2 pl-5 list-disc marker:text-[#626F77] dark:marker:text-[#7F8C94]">
                {summary.agreement.map((point, idx) => (
                  <li key={idx} className={bodyTextClass}>
                    <HighlightedText text={point} terms={activeTerms} />
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        {/* Where they disagree */}
        {summary.disagreements.length > 0 && (
          <>
            <div className={dividerClass} />
            <section aria-labelledby="heading-disagreements">
              <div className="flex items-center gap-2.5 mb-3">
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-lg bg-[#3D9BFF]/15 text-[#1967C2] dark:text-[#3D9BFF] flex items-center justify-center shrink-0"
                >
                  <Scale className="w-3.5 h-3.5" />
                </span>
                <h2
                  id="heading-disagreements"
                  className="text-[16px] font-bold text-[#11161A] dark:text-[#F2F5F7]"
                >
                  Where they disagree
                </h2>
              </div>
              <div className="space-y-4">
                {summary.disagreements.map((item, idx) => (
                  <div key={idx} className="space-y-2">
                    <h3 className="text-[15px] font-semibold text-[#11161A] dark:text-[#F2F5F7]">
                      <HighlightedText text={item.topic} terms={activeTerms} />
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch sm:items-center gap-2.5">
                      <div className="rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] p-3 text-[14px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]">
                        <HighlightedText text={item.sides[0]} terms={activeTerms} />
                      </div>
                      <span className="text-center text-[13px] font-semibold text-[#626F77] dark:text-[#7F8C94] px-1">
                        vs
                      </span>
                      <div className="rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] p-3 text-[14px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]">
                        <HighlightedText text={item.sides[1]} terms={activeTerms} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {/* Side-by-side Comparison */}
        {(comparisons.length > 0 || summary.mentioned_items.length >= 2) && (
          <>
            <div className={dividerClass} />
            <section aria-labelledby="heading-comparison">
              <div className="flex items-center gap-2.5 mb-3">
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-lg bg-[#4A62D8]/15 text-[#4A62D8] dark:text-[#8FA5FF] flex items-center justify-center shrink-0"
                >
                  <Columns2 className="w-3.5 h-3.5" />
                </span>
                <h2
                  id="heading-comparison"
                  className="text-[16px] font-bold text-[#11161A] dark:text-[#F2F5F7]"
                >
                  Comparison
                </h2>
              </div>

              {comparisons.length > 0 && (
                <div className="space-y-3 mb-3.5">
                  {comparisons.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] p-3.5"
                    >
                      <h3 className="text-[14px] font-bold text-[#11161A] dark:text-[#F2F5F7] mb-2.5">
                        <HighlightedText text={row.aspect} terms={activeTerms} />
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E1E5E8] dark:divide-[#2A3236]">
                        {row.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            className={oIdx > 0 ? 'pt-2.5 sm:pt-0 sm:pl-3' : ''}
                          >
                            <p className="text-[13px] font-bold text-[#11161A] dark:text-[#F2F5F7]">
                              <HighlightedText text={opt.name} terms={activeTerms} />
                            </p>
                            <p className="mt-1 text-[14px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]">
                              <HighlightedText text={opt.detail} terms={activeTerms} />
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {summary.mentioned_items.length >= 2 && (
                <div className="space-y-2.5">
                  {availableSentiments.length >= 2 && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div
                        role="group"
                        aria-label="Filter comparison by sentiment"
                        className="inline-flex rounded-lg p-0.5 border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113]"
                      >
                        <button
                          type="button"
                          onClick={() => setSentimentFilter('all')}
                          aria-pressed={sentimentFilter === 'all'}
                          className={`min-h-[34px] px-2.5 rounded-md text-[12px] font-medium transition-colors ${
                            sentimentFilter === 'all'
                              ? 'bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113]'
                              : 'text-[#3B444B] dark:text-[#B8C2C8]'
                          }`}
                        >
                          All ({summary.mentioned_items.length})
                        </button>
                        {availableSentiments.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setSentimentFilter(sentimentFilter === s ? 'all' : s)}
                            aria-pressed={sentimentFilter === s}
                            className={`min-h-[34px] px-2.5 rounded-md text-[12px] font-medium capitalize transition-colors ${
                              sentimentFilter === s
                                ? 'bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113]'
                                : 'text-[#3B444B] dark:text-[#B8C2C8]'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setMentionSort((prev) => (prev === 'mentions' ? 'name' : 'mentions'))
                        }
                        className="min-h-[34px] px-2.5 rounded-lg text-[12px] font-medium text-[#626F77] dark:text-[#7F8C94] hover:text-[#11161A] dark:hover:text-[#F2F5F7] inline-flex items-center gap-1"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sort: {mentionSort === 'mentions' ? 'Most mentioned' : 'A–Z'}</span>
                      </button>
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236]">
                    <table className="w-full text-left border-collapse text-[14px]">
                      <thead>
                        <tr className="border-b border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#626F77] dark:text-[#7F8C94] text-[13px]">
                          <th className="py-2.5 px-3.5 font-semibold">Option</th>
                          <th className="py-2.5 px-3.5 font-semibold">Sentiment</th>
                          <th className="py-2.5 px-3.5 font-semibold text-right">Mentions</th>
                          <th className="py-2.5 px-3.5 font-semibold">Community takeaway</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMentions.map((item) => (
                          <tr
                            key={item.name}
                            className="border-b last:border-b-0 border-[#E1E5E8] dark:border-[#2A3236] hover:bg-[#F6F7F8]/60 dark:hover:bg-[#0E1113]/60 transition-colors"
                          >
                            <td className="py-2 px-3.5 font-semibold text-[#11161A] dark:text-[#F2F5F7] whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onSelectMention(item.name)}
                                className="min-h-[40px] text-left hover:underline text-[#4A62D8] dark:text-[#8FA5FF]"
                              >
                                {item.name}
                              </button>
                            </td>
                            <td className="py-2 px-3.5 whitespace-nowrap">
                              <InlineSentimentLabel sentiment={item.sentiment} />
                            </td>
                            <td className="py-2 px-3.5 tabular-nums text-right text-[#3B444B] dark:text-[#B8C2C8] whitespace-nowrap font-mono text-[13px]">
                              {item.count}
                            </td>
                            <td className="py-2 px-3.5 text-[#3B444B] dark:text-[#B8C2C8] min-w-[180px]">
                              <HighlightedText text={item.note || '—'} terms={activeTerms} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {/* Key quotes (clickable to verify in source) */}
        {summary.key_quotes.length > 0 && (
          <>
            <div className={dividerClass} />
            <section aria-labelledby="heading-quotes">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="w-6 h-6 rounded-lg bg-[#FFD166]/25 text-[#785000] dark:text-[#FFD166] flex items-center justify-center shrink-0"
                  >
                    <Quote className="w-3.5 h-3.5" />
                  </span>
                  <h2
                    id="heading-quotes"
                    className="text-[16px] font-bold text-[#11161A] dark:text-[#F2F5F7]"
                  >
                    Key quotes
                  </h2>
                </div>
                {sourceText.trim().length > 0 && (
                  <span
                    data-no-print="true"
                    className="text-[12px] text-[#626F77] dark:text-[#7F8C94]"
                  >
                    Click a quote to verify in thread
                  </span>
                )}
              </div>
              <ul className="space-y-3">
                {summary.key_quotes.map((quote, idx) => (
                  <li key={idx} className="text-[16px] leading-relaxed italic text-[#11161A] dark:text-[#F2F5F7]">
                    {sourceText.trim().length > 0 ? (
                      <button
                        type="button"
                        onClick={() => handleVerifyQuote(quote)}
                        title="Find this quote in the source thread"
                        className="group text-left hover:opacity-90 transition-opacity"
                      >
                        <span className="quote-highlight">“{quote}”</span>
                        <span
                          data-no-print="true"
                          className="ml-2 not-italic text-[12px] font-medium text-[#4A62D8] dark:text-[#8FA5FF] opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
                        >
                          Verify
                        </span>
                      </button>
                    ) : (
                      <span className="quote-highlight">“{quote}”</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        {/* Caveats */}
        {summary.caveats.length > 0 && (
          <>
            <div className={dividerClass} />
            <section aria-labelledby="heading-caveats">
              <div className="flex items-center gap-2.5 mb-3">
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-lg bg-[#FF8A3D]/20 text-[#9C4700] dark:text-[#FF8A3D] flex items-center justify-center shrink-0"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                </span>
                <h2
                  id="heading-caveats"
                  className="text-[16px] font-bold text-[#11161A] dark:text-[#F2F5F7]"
                >
                  Caveats
                </h2>
              </div>
              <ul className="space-y-2 pl-5 list-disc marker:text-[#626F77] dark:marker:text-[#7F8C94]">
                {summary.caveats.map((caveat, idx) => (
                  <li key={idx} className={bodyTextClass}>
                    <HighlightedText text={caveat} terms={activeTerms} />
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        {/* Action toolbar */}
        <div
          data-no-print="true"
          className="mt-6 pt-4 border-t border-[#E1E5E8] dark:border-[#2A3236] flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            onClick={() => handleCopy('copy')}
            className="min-h-[42px] px-3.5 rounded-lg text-[13px] font-medium bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {copiedAction === 'copy' ? (
              <>
                <Check className="w-4 h-4 text-[#0B6636] dark:text-[#3DDC84]" aria-hidden="true" />
                <span>Copied summary</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy summary</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadMd}
            className="min-h-[42px] px-3.5 rounded-lg text-[13px] font-medium bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download .md</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="min-h-[42px] px-3.5 rounded-lg text-[13px] font-medium bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileJson className="w-4 h-4" aria-hidden="true" />
            <span>Download .json</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-3.5 rounded-lg text-[13px] font-medium bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopy('share')}
            className="min-h-[42px] px-3.5 rounded-lg text-[13px] font-medium bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {copiedAction === 'share' ? (
              <>
                <Check className="w-4 h-4 text-[#0B6636] dark:text-[#3DDC84]" aria-hidden="true" />
                <span>Copied to share</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" aria-hidden="true" />
                <span>Share</span>
              </>
            )}
          </button>

          {sourceText.trim().length > 0 && (
            <button
              type="button"
              onClick={handleToggleExcerpts}
              aria-expanded={isExcerptsOpen}
              className={`min-h-[42px] px-3.5 rounded-lg text-[13px] font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                isExcerptsOpen
                  ? 'bg-[#FF4500]/15 border border-[#FF4500]/40 text-[#D93B00] dark:text-[#FF6D33]'
                  : 'bg-[#F6F7F8] dark:bg-[#0E1113] border border-[#E1E5E8] dark:border-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7]'
              }`}
            >
              <FileSearch className="w-4 h-4" aria-hidden="true" />
              <span>Source excerpts</span>
            </button>
          )}
        </div>

        {/* Inline searchable source excerpts & top-voted comments explorer */}
        {isExcerptsOpen && sourceText.trim().length > 0 && (
          <div
            data-no-print="true"
            ref={excerptsSectionRef}
            className="mt-4 pt-4 border-t border-[#E1E5E8] dark:border-[#2A3236] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-bold text-[#11161A] dark:text-[#F2F5F7]">
                  Source explorer
                </h2>
                <p className="text-[13px] text-[#626F77] dark:text-[#7F8C94] tabular-nums">
                  {excerptsTab === 'top'
                    ? `Top ${Math.min(20, scoredComments.length)} highest-scored comments`
                    : trimmedExcerptQuery
                      ? `${matchingSnippets.length} matching ${
                          matchingSnippets.length === 1 ? 'passage' : 'passages'
                        }`
                      : 'Showing opening lines from the thread'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {scoredComments.length >= 2 && (
                  <div
                    role="tablist"
                    aria-label="Source explorer mode"
                    className="inline-flex rounded-lg p-0.5 border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={excerptsTab === 'search'}
                      onClick={() => setExcerptsTab('search')}
                      className={`min-h-[34px] px-2.5 rounded-md text-[12px] font-medium transition-colors ${
                        excerptsTab === 'search'
                          ? 'bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113]'
                          : 'text-[#3B444B] dark:text-[#B8C2C8]'
                      }`}
                    >
                      Search text
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={excerptsTab === 'top'}
                      onClick={() => setExcerptsTab('top')}
                      className={`min-h-[34px] px-2.5 rounded-md text-[12px] font-medium transition-colors ${
                        excerptsTab === 'top'
                          ? 'bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113]'
                          : 'text-[#3B444B] dark:text-[#B8C2C8]'
                      }`}
                    >
                      Top voted
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleToggleExcerpts}
                  aria-label="Close source excerpts"
                  className="min-h-[38px] px-3 rounded-lg text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94] hover:text-[#11161A] dark:hover:text-[#F2F5F7] inline-flex items-center gap-1"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
            </div>

            {excerptsTab === 'search' && (
              <div className="relative flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search
                    aria-hidden="true"
                    className="w-4 h-4 text-[#626F77] dark:text-[#7F8C94] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <label htmlFor="source-excerpts-search" className="sr-only">
                    Search words in source text
                  </label>
                  <input
                    id="source-excerpts-search"
                    type="search"
                    value={excerptQuery}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setExcerptQuery(nextVal);
                      if (selectedMention && nextVal !== selectedMention) {
                        onSelectMention(null);
                      }
                    }}
                    placeholder="Search words in source text..."
                    className="w-full min-h-[42px] pl-10 pr-4 rounded-xl text-[14px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#11161A] dark:text-[#F2F5F7] placeholder:text-[#626F77] dark:placeholder:text-[#7F8C94]"
                  />
                </div>
                {excerptQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setExcerptQuery('');
                      onSelectMention(null);
                    }}
                    className="min-h-[42px] px-3.5 rounded-xl text-[13px] font-medium bg-[#EEF1F4] dark:bg-[#2A3236] text-[#3B444B] dark:text-[#B8C2C8] hover:text-[#11161A] dark:hover:text-[#F2F5F7] shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {excerptsTab === 'top' ? (
                scoredComments.slice(0, 20).map((comment) => (
                  <div
                    key={comment.id}
                    className="rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] p-3 text-[14px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]"
                  >
                    <div className="flex items-center gap-2 text-[12px] font-mono tabular-nums text-[#626F77] dark:text-[#7F8C94] mb-1">
                      <span className="font-semibold text-[#D93B00] dark:text-[#FF6D33]">
                        {comment.score !== null && comment.score > 0
                          ? `+${comment.score}`
                          : comment.score}{' '}
                        pts
                      </span>
                      {comment.author && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{comment.author}</span>
                        </>
                      )}
                    </div>
                    <p>
                      <HighlightedText text={comment.text} terms={activeTerms} />
                    </p>
                  </div>
                ))
              ) : trimmedExcerptQuery ? (
                matchingSnippets.length > 0 ? (
                  matchingSnippets.map((snippet) => (
                    <div
                      key={snippet.id}
                      className="rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] p-3 text-[14px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]"
                    >
                      {snippet.before}
                      <mark className="rounded px-0.5 bg-[#FFD166]/55 dark:bg-[#FFD166]/30 text-[#11161A] dark:text-[#F2F5F7] font-semibold">
                        {snippet.match}
                      </mark>
                      {snippet.after}
                    </div>
                  ))
                ) : (
                  <p className="text-[14px] text-[#626F77] dark:text-[#7F8C94] py-2">
                    No passages matched “{trimmedExcerptQuery}”.
                  </p>
                )
              ) : (
                previewLines.map((line, idx) => (
                  <div
                    key={idx}
                    className="rounded-[12px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] p-3 text-[14px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8]"
                  >
                    {line}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </article>

      {/* Follow-up questions */}
      <section
        data-no-print="true"
        aria-label="Follow-up questions"
        className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-5"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[15px] font-bold text-[#11161A] dark:text-[#F2F5F7]">
            Follow-up questions
          </h2>
          {followUps.length > 0 && (
            <button
              type="button"
              onClick={onClearFollowUps}
              className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94] hover:text-[#B81D3A] dark:hover:text-[#FF5C7A] inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {suggestedQuestions.length > 0 && (
          <div
            aria-label="Suggested follow-up questions"
            className="flex flex-wrap gap-2 mb-3"
          >
            {suggestedQuestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                disabled={isFollowUpLoading}
                onClick={() => onAskFollowUp(suggestion)}
                className="min-h-[40px] px-3.5 py-2 rounded-lg text-[13px] font-medium text-left border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#3B444B] dark:text-[#B8C2C8] hover:border-[#FF4500]/50 hover:text-[#11161A] dark:hover:text-[#F2F5F7] disabled:opacity-50 transition-colors"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleFollowUpSubmit} className="flex items-center gap-2">
          <label htmlFor="followup-input" className="sr-only">
            Ask something about this thread
          </label>
          <input
            id="followup-input"
            type="text"
            value={questionInput}
            onChange={(e) => setQuestionInput(e.target.value)}
            placeholder="Ask something about this thread"
            className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl text-[14px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#F6F7F8] dark:bg-[#0E1113] text-[#11161A] dark:text-[#F2F5F7] placeholder:text-[#626F77] dark:placeholder:text-[#7F8C94]"
          />
          <button
            type="submit"
            disabled={isFollowUpLoading || !questionInput.trim()}
            aria-label="Send follow-up question"
            className="min-h-[44px] px-4 rounded-xl text-[14px] font-semibold bg-[#11161A] text-white dark:bg-[#F2F5F7] dark:text-[#0E1113] hover:opacity-90 disabled:opacity-50 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{isFollowUpLoading ? 'Asking...' : 'Ask'}</span>
          </button>
        </form>

        {followUpError && (
          <div
            role="alert"
            className="mt-3 rounded-[12px] border border-[#FF5C7A]/35 bg-[#FF5C7A]/10 px-4 py-2.5 text-[14px] text-[#8F152D] dark:text-[#FFD6DE]"
          >
            {followUpError}
          </div>
        )}

        {followUps.length > 0 && (
          <div className="mt-4 divide-y divide-[#E1E5E8] dark:divide-[#2A3236]">
            {followUps.map((turn) => (
              <div key={turn.id} className="py-3.5 first:pt-1 last:pb-0 space-y-1.5">
                <p className="text-[14px] font-semibold text-[#11161A] dark:text-[#F2F5F7]">
                  {turn.question}
                </p>
                <p className="text-[15px] leading-relaxed text-[#3B444B] dark:text-[#B8C2C8] whitespace-pre-wrap">
                  {turn.answer}
                </p>
                <p className="text-[13px] text-[#626F77] dark:text-[#7F8C94] tabular-nums">
                  answered by {turn.provider} · {formatRelativeTime(turn.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Image lightbox modal */}
      {lightboxIndex !== null && visibleImages[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
        >
          <button
            type="button"
            aria-label="Close image preview backdrop"
            onClick={() => setLightboxIndex(null)}
            className="fixed inset-0 cursor-default"
          />
          <div className="relative z-10 max-w-4xl w-full rounded-[16px] border border-[#2A3236] bg-[#161B1E] p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <p className="text-[14px] font-medium text-[#F2F5F7] truncate">
                {visibleImages[lightboxIndex].alt}
              </p>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Close image preview"
                className="w-11 h-11 rounded-lg flex items-center justify-center text-[#B8C2C8] hover:text-white hover:bg-[#2A3236] shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="relative flex items-center justify-center bg-[#0E1113] rounded-[12px] overflow-hidden max-h-[75vh]">
              <img
                src={visibleImages[lightboxIndex].url}
                alt={visibleImages[lightboxIndex].alt}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto max-w-full object-contain"
              />
              {visibleImages.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous image"
                    onClick={() =>
                      setLightboxIndex(
                        (lightboxIndex - 1 + visibleImages.length) %
                          visibleImages.length,
                      )
                    }
                    className="absolute left-2 w-11 h-11 rounded-lg bg-black/70 text-white flex items-center justify-center hover:bg-black"
                  >
                    <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next image"
                    onClick={() =>
                      setLightboxIndex((lightboxIndex + 1) % visibleImages.length)
                    }
                    className="absolute right-2 w-11 h-11 rounded-lg bg-black/70 text-white flex items-center justify-center hover:bg-black"
                  >
                    <ChevronRight className="w-5 h-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
