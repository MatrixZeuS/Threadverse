import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileSearch,
  FileText,
  Highlighter,
  Image as ImageIcon,
  Link2,
  Maximize2,
  NotebookPen,
  Printer,
  Quote,
  Scale,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ActualProvider,
  BookmarkItem,
  FollowUpTurn,
  Sentiment,
  ThreadImage,
  ThreadSummary,
} from '../types/thread';
import type { PrefetchResponse, SummarizeStage } from '../utils/apiClient';
import {
  buildDistinctMentionColors,
  formatMentionCount,
  getSentimentStyles,
} from '../utils/categoryTheme';
import {
  buildGoogleSearchUrl,
  extractHttpUrlsFromText,
  formatDisplayDomain,
  safeHttpUrl,
} from '../utils/links';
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
} from '../utils/threadParser';
import { LinkifiedText } from './LinkifiedText';

interface SummaryFeedProps {
  summary: ThreadSummary | null;
  provider: ActualProvider | null;
  sourceText: string;
  sourceUrl?: string | null;
  sourceLabel?: string | null;
  sourceChars?: number | null;
  images?: ThreadImage[];
  checkedActions?: number[];
  notes?: string;
  onChangeNotes?: (value: string) => void;
  bookmarks?: BookmarkItem[];
  onToggleBookmark?: (item: Omit<BookmarkItem, 'id' | 'savedAt'>) => void;
  onSummarizeUrl?: (url: string) => void;
  onSearchWeb?: (query: string) => void;
  onGoToSearch?: () => void;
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

function SentimentDotLabel({ sentiment }: { sentiment: Sentiment }) {
  const style = getSentimentStyles(sentiment);
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap ${style.textClass}`}
    >
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full shrink-0 ${style.dotClass}`}
      />
      <span>{style.titleLabel}</span>
    </span>
  );
}

function HoverGoogleSearchButton({
  query,
  label,
}: {
  query: string;
  label: string;
}) {
  return (
    <a
      data-no-print="true"
      href={buildGoogleSearchUrl(query)}
      target="_blank"
      rel="noopener noreferrer"
      title="Search Google"
      aria-label={`Search Google for ${label}`}
      className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#4646D8] dark:hover:text-[#9696FF] hover:bg-[#5B5BF0]/10 dark:hover:bg-[#5B5BF0]/18 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-[opacity,color,background-color] duration-150 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0]"
    >
      <Search className="w-3.5 h-3.5" aria-hidden="true" />
    </a>
  );
}

function DomainLinkChip({
  href,
  label,
  isDiscussion,
}: {
  href: string;
  label?: string;
  isDiscussion?: boolean;
}) {
  const domain = label || formatDisplayDomain(href);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={href}
      className="inline-flex items-center gap-1.5 max-w-full min-h-[32px] px-3 py-1 rounded-full border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116] font-sans text-[13px] font-medium text-[#0F1419] dark:text-[#EFF3F6] hover:border-[#5B5BF0]/60 hover:text-[#4646D8] dark:hover:text-[#9696FF] transition-colors duration-150"
    >
      <Link2
        className="w-3.5 h-3.5 text-[#5B5BF0] dark:text-[#9696FF] shrink-0"
        aria-hidden="true"
      />
      <span className="break-words">{domain}</span>
      {isDiscussion && (
        <span className="text-[#4B5563] dark:text-[#9BA6B2] font-normal">
          · thread
        </span>
      )}
    </a>
  );
}

function staggerStyle(index: number): CSSProperties {
  return { '--stagger-idx': index } as CSSProperties;
}

export function SummaryFeed({
  summary,
  provider,
  sourceText,
  sourceUrl,
  sourceLabel,
  sourceChars,
  images = [],
  checkedActions = [],
  notes = '',
  onChangeNotes,
  bookmarks = [],
  onToggleBookmark,
  onSummarizeUrl,
  onSearchWeb,
  onGoToSearch,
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
  const [isNotesOpen, setIsNotesOpen] = useState(false);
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
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const excerptsSectionRef = useRef<HTMLDivElement | null>(null);

  const supportsSpeech =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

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
    setIsNotesOpen(Boolean(notes && notes.trim().length > 0));
    if (supportsSpeech) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis cancel errors
      }
      setIsSpeaking(false);
    }
    // Only reset per summary change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary]);

  useEffect(() => {
    return () => {
      if (supportsSpeech) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [supportsSpeech]);

  const visibleImages = images.filter((img) => !failedImageUrls.includes(img.url));
  const safeOriginalUrl = safeHttpUrl(sourceUrl);
  const extractedLinks = useMemo(
    () => extractHttpUrlsFromText(sourceText, 12, safeOriginalUrl),
    [sourceText, safeOriginalUrl],
  );
  const bookmarkedUrls = useMemo(() => new Set(bookmarks.map((b) => b.url)), [bookmarks]);

  const jumpBarAnchors = useMemo(() => {
    if (!summary) return [];
    const hasComparisons =
      (summary.comparisons?.length ?? 0) > 0 || summary.mentioned_items.length >= 2;
    return [
      summary.best_answer ? { id: 'section-best-answer', label: 'Answer' } : null,
      summary.agreement.length > 0 ? { id: 'section-agreement', label: 'Agree' } : null,
      summary.disagreements.length > 0 ? { id: 'section-disagreements', label: 'Disagree' } : null,
      hasComparisons ? { id: 'section-comparison', label: 'Compare' } : null,
      summary.key_quotes.length > 0 ? { id: 'section-quotes', label: 'Quotes' } : null,
      summary.caveats.length > 0 ? { id: 'section-caveats', label: 'Caveats' } : null,
    ].filter((x): x is { id: string; label: string } => x !== null);
  }, [summary]);

  // Scroll-spy for the slim sticky section jump bar
  useEffect(() => {
    if (jumpBarAnchors.length === 0) {
      setActiveSectionId('');
      return;
    }
    setActiveSectionId(jumpBarAnchors[0].id);

    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const elements = jumpBarAnchors
      .map((a) => document.getElementById(a.id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const visibleRatios = new Map<string, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visibleRatios.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
        }
        // Pick first visible section near top of reading viewport
        let chosen = '';
        let bestScore = -1;
        for (const anchor of jumpBarAnchors) {
          const el = document.getElementById(anchor.id);
          if (!el) continue;
          const ratio = visibleRatios.get(anchor.id) ?? 0;
          if (ratio > 0) {
            const topDist = Math.abs(el.getBoundingClientRect().top - 128);
            const score = ratio * 100 - topDist * 0.15;
            if (score > bestScore) {
              bestScore = score;
              chosen = anchor.id;
            }
          }
        }
        if (chosen) {
          setActiveSectionId(chosen);
        }
      },
      {
        rootMargin: '-108px 0px -52% 0px',
        threshold: [0, 0.15, 0.4, 0.75, 1],
      },
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [jumpBarAnchors]);

  const mentionColorMap = useMemo(
    () =>
      buildDistinctMentionColors(
        (summary?.mentioned_items ?? []).map((item) => item.name),
      ),
    [summary],
  );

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

  const handleToggleSpeech = () => {
    if (!supportsSpeech || !summary) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const parts = [
        summary.title,
        summary.tldr,
        summary.best_answer ? `Best answer: ${summary.best_answer.summary}` : '',
      ].filter(Boolean);
      const utterance = new SpeechSynthesisUtterance(parts.join('. '));
      utterance.rate = 1;
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
    }
  };

  const handleCopy = async (kind: 'copy' | 'share') => {
    if (!summary || !provider) return;
    const baseText = formatSummaryPlainText(summary, provider);
    const trimmedNotes = notes.trim();
    const text = trimmedNotes ? `${baseText}\n\nNotes:\n${trimmedNotes}` : baseText;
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
    const baseMd = formatSummaryMarkdown(summary, provider);
    const trimmedNotes = notes.trim();
    const sourceLine = safeOriginalUrl ? `\n## Source\n\n- ${safeOriginalUrl}\n` : '';
    const notesBlock = trimmedNotes ? `\n## Research notes\n\n${trimmedNotes}\n` : '';
    triggerDownload(
      `${baseMd}${sourceLine}${notesBlock}`,
      `${getSlug()}.md`,
      'text/markdown;charset=utf-8',
    );
  };

  const handleDownloadJson = () => {
    if (!summary || !provider) return;
    const trimmedNotes = notes.trim();
    const rawJson = formatSummaryJson(summary, provider, visibleImages);
    if (!trimmedNotes && !safeOriginalUrl) {
      triggerDownload(rawJson, `${getSlug()}.json`, 'application/json;charset=utf-8');
      return;
    }
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (safeOriginalUrl) parsed.source_url = safeOriginalUrl;
      if (trimmedNotes) parsed.notes = trimmedNotes;
      triggerDownload(
        JSON.stringify(parsed, null, 2),
        `${getSlug()}.json`,
        'application/json;charset=utf-8',
      );
    } catch {
      triggerDownload(rawJson, `${getSlug()}.json`, 'application/json;charset=utf-8');
    }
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
    setActiveSectionId(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Immediate skeleton placeholder state while loading (no spinner)
  if (isLoading) {
    const previewImages = streamedSource?.images ?? [];
    return (
      <div
        aria-live="polite"
        aria-busy="true"
        className="space-y-4"
      >
        {/* Slim sticky jump bar skeleton */}
        <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] px-4 py-2.5 flex items-center gap-4">
          <div className="skeleton-pulse h-3.5 w-14 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
          <div className="skeleton-pulse h-3.5 w-12 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
          <div className="skeleton-pulse h-3.5 w-16 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
          <div className="skeleton-pulse h-3.5 w-16 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
          <div className="skeleton-pulse h-3.5 w-14 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
        </div>

        <div className="rounded-2xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-5 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2]">
            <span className="text-[#4646D8] dark:text-[#9696FF] font-semibold">
              {summarizeStage === 'fetching'
                ? 'Fetching post and comments…'
                : 'Analyzing discussion & building summary…'}
            </span>
            {streamedSource && (
              <span className="font-mono tabular-nums text-[13px]">
                {streamedSource.source_label} · ~{streamedSource.estimated_comments} comments ·{' '}
                {streamedSource.char_count.toLocaleString('en-US')} chars
              </span>
            )}
          </div>

          {previewImages.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {previewImages.slice(0, 3).map((img) => {
                const safeImg = safeHttpUrl(img.url);
                if (!safeImg) return null;
                return (
                  <div
                    key={img.url}
                    className="overflow-hidden rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] aspect-video"
                  >
                    <img
                      src={safeImg}
                      alt={img.alt}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {/* Header skeleton */}
          <div className="space-y-3">
            <div className="skeleton-pulse h-4 w-48 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-8 w-4/5 rounded-lg bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-4 w-full rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-4 w-5/6 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
          </div>

          {/* Best answer hero skeleton */}
          <div className="rounded-xl border-l-[4px] border-l-[#FF4500]/60 bg-[#FF4500]/[0.04] dark:bg-[#FF4500]/[0.06] p-5 space-y-3">
            <div className="skeleton-pulse h-5 w-36 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-6 w-full rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-6 w-3/4 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-4 w-5/6 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
          </div>

          {/* Agree section skeleton */}
          <div className="rounded-xl border-l-[3px] border-l-[#16A34A]/60 bg-[#16A34A]/[0.04] dark:bg-[#16A34A]/[0.055] p-5 space-y-2.5">
            <div className="skeleton-pulse h-5 w-48 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-4 w-11/12 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-4 w-4/5 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-4 w-10/12 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
          </div>

          {/* Disagree dual-card skeleton */}
          <div className="rounded-xl border-l-[3px] border-l-[#D97706]/60 bg-[#D97706]/[0.04] dark:bg-[#D97706]/[0.055] p-5 space-y-3">
            <div className="skeleton-pulse h-5 w-44 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="skeleton-pulse h-20 rounded-xl bg-[#2563EB]/[0.08]" />
              <div className="skeleton-pulse h-20 rounded-xl bg-[#EA580C]/[0.08]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!summary || !provider) {
    return (
      <div
        aria-live="polite"
        className="rounded-2xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-6 sm:p-8"
      >
        <div className="max-w-[640px] mx-auto text-center">
          <h2 className="font-display text-[22px] sm:text-[26px] font-bold tracking-tight text-[#0F1419] dark:text-[#EFF3F6] text-balance">
            Turn 300 comments into a clear, verifiable answer
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#4B5563] dark:text-[#9BA6B2]">
            Paste a long discussion or drop a link above to extract consensus, disagreements, clickable sources, and grounded quotes.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-5 border-t border-[#DCE2E7] dark:border-[#242C34] pt-6">
          <div>
            <p className="text-[13px] font-mono tabular-nums text-[#4646D8] dark:text-[#9696FF] font-semibold">
              01
            </p>
            <p className="mt-0.5 text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]">
              Consensus &amp; splits
            </p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-[#4B5563] dark:text-[#9BA6B2]">
              See the top verdict alongside the main two-sided disagreements in the thread.
            </p>
          </div>
          <div>
            <p className="text-[13px] font-mono tabular-nums text-[#4646D8] dark:text-[#9696FF] font-semibold">
              02
            </p>
            <p className="mt-0.5 text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]">
              Side-by-side matrix
            </p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-[#4B5563] dark:text-[#9BA6B2]">
              Compare mentioned products, specs, and sentiment counts with instant web lookup.
            </p>
          </div>
          <div>
            <p className="text-[13px] font-mono tabular-nums text-[#4646D8] dark:text-[#9696FF] font-semibold">
              03
            </p>
            <p className="mt-0.5 text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]">
              Verified quotes &amp; links
            </p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-[#4B5563] dark:text-[#9BA6B2]">
              Every quote is verified against the source and every link can be opened or summarized.
            </p>
          </div>
        </div>

        {(onLoadSample || onGoToSearch) && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {onLoadSample && (
              <button
                type="button"
                onClick={onLoadSample}
                className="min-h-[42px] px-4 rounded-xl text-[14px] font-semibold border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116] text-[#0F1419] dark:text-[#EFF3F6] hover:border-[#5B5BF0]/60 inline-flex items-center gap-2 transition-colors duration-150 whitespace-nowrap"
              >
                <FileText className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]" aria-hidden="true" />
                <span>Try sample thread</span>
              </button>
            )}
            {onGoToSearch && (
              <button
                type="button"
                onClick={onGoToSearch}
                className="min-h-[42px] px-4 rounded-xl text-[14px] font-semibold bg-[#5B5BF0] text-white hover:bg-[#4949DC] inline-flex items-center gap-2 transition-colors duration-150 whitespace-nowrap"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>Search the web for threads</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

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

  // Reading text: Newsreader serif 18px, line-height 1.65
  const readingBodyClass = compactView
    ? 'font-reading text-[17px] leading-[1.55] text-[#27303A] dark:text-[#D5DEE6]'
    : 'font-reading text-[18px] leading-[1.65] text-[#27303A] dark:text-[#D5DEE6]';

  const sectionGapClass = compactView ? 'space-y-4' : 'space-y-5';
  const sectionPadClass = compactView ? 'p-4 sm:p-5' : 'p-5 sm:p-6';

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

  const topicGoogleUrl = buildGoogleSearchUrl(summary.title);
  const isOriginalBookmarked = safeOriginalUrl ? bookmarkedUrls.has(safeOriginalUrl) : false;

  const activeLightboxImage =
    lightboxIndex !== null ? visibleImages[lightboxIndex] ?? null : null;
  const safeLightboxUrl = activeLightboxImage ? safeHttpUrl(activeLightboxImage.url) : null;

  // Deterministic animation key per loaded summary so stagger plays once on first render
  const summaryRenderKey = `${summary.title}::${provider}::${summary.estimated_comments}`;

  // Stagger counter for sequential 50ms section reveal
  let staggerCounter = 0;
  const nextStagger = () => {
    const current = staggerCounter;
    staggerCounter += 1;
    return staggerStyle(current);
  };

  return (
    <div key={summaryRenderKey} aria-live="polite" className="space-y-4">
      {/* Slim sticky section jump bar above the results */}
      {jumpBarAnchors.length >= 2 && (
        <nav
          data-no-print="true"
          aria-label="Jump to summary section"
          className="sticky top-[64px] z-20 rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF]/92 dark:bg-[#14191F]/92 backdrop-blur-md px-2 sm:px-3 shadow-[0_6px_18px_-14px_rgba(15,20,25,0.28)]"
        >
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {jumpBarAnchors.map((sec) => {
              const isActive = activeSectionId === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  aria-current={isActive ? 'location' : undefined}
                  onClick={() => scrollToSection(sec.id)}
                  className={`relative h-[42px] px-3 inline-flex items-center text-[13.5px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#5B5BF0] ${
                    isActive
                      ? 'text-[#4646D8] dark:text-[#9696FF] font-semibold'
                      : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                  }`}
                >
                  <span>{sec.label}</span>
                  <span
                    aria-hidden="true"
                    className={`absolute left-2 right-2 bottom-0 h-[2.5px] rounded-full bg-[#5B5BF0] transition-[opacity,transform] duration-150 ${
                      isActive ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-50'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <article className="rounded-2xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-5 sm:p-7">
        {/* Clean unboxed typographic metadata row + density toggle */}
        <header className="tw-section-reveal" style={nextStagger()}>
          <div className="flex items-start sm:items-center justify-between gap-3 mb-3">
            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2]">
              <span className="capitalize font-semibold text-[#0F1419] dark:text-[#EFF3F6]">
                {summary.thread_type}
              </span>
              <span aria-hidden="true">·</span>
              <span>via {provider}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums text-[#0F1419] dark:text-[#EFF3F6] font-semibold">
                {summary.agreement_level}% consensus
              </span>
              {readingTimeSaved !== '—' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{readingTimeSaved} saved</span>
                </>
              )}
              {safeOriginalUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={safeOriginalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={safeOriginalUrl}
                    className="inline-flex items-center gap-1 text-[#4646D8] dark:text-[#9696FF] hover:underline underline-offset-2 transition-colors duration-150"
                  >
                    <span>{sourceLabel || formatDisplayDomain(safeOriginalUrl)}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </a>
                  {typeof sourceChars === 'number' && (
                    <span className="tabular-nums text-[13px]">
                      ({sourceChars.toLocaleString('en-US')} chars)
                    </span>
                  )}
                  {onToggleBookmark && (
                    <button
                      type="button"
                      data-no-print="true"
                      onClick={() =>
                        onToggleBookmark({
                          title: summary.title,
                          url: safeOriginalUrl,
                          domain: formatDisplayDomain(safeOriginalUrl),
                          snippet: summary.tldr,
                          sourceKind: 'thread',
                          isDirect: true,
                        })
                      }
                      className={`inline-flex items-center gap-1 text-[13px] font-medium transition-colors duration-150 ${
                        isOriginalBookmarked
                          ? 'text-[#4646D8] dark:text-[#9696FF]'
                          : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                      }`}
                      aria-pressed={isOriginalBookmarked}
                    >
                      {isOriginalBookmarked ? (
                        <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isOriginalBookmarked ? 'Saved' : 'Save'}</span>
                    </button>
                  )}
                </>
              )}
            </div>

            <button
              data-no-print="true"
              type="button"
              onClick={() => setCompactView((prev) => !prev)}
              aria-pressed={compactView}
              className="min-h-[36px] px-3 rounded-lg text-[13px] font-medium bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/50 inline-flex items-center gap-1.5 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{compactView ? 'Compact' : 'Standard'}</span>
            </button>
          </div>

          {/* Title & TL;DR */}
          <h1 className="font-sans text-[24px] sm:text-[29px] font-bold leading-tight tracking-[-0.02em] text-[#0F1419] dark:text-[#EFF3F6] text-balance">
            <LinkifiedText text={summary.title} terms={activeTerms} />
          </h1>
          <p className={`mt-3 ${readingBodyClass}`}>
            <LinkifiedText text={summary.tldr} terms={activeTerms} />
          </p>
        </header>

        {/* Core ordered summary sections */}
        <div className={`mt-6 ${sectionGapClass}`}>
          {/* 1. HERO — Best answer (orange-red #FF4500 reserved exclusively here) */}
          {summary.best_answer && (
            <section
              id="section-best-answer"
              aria-labelledby="heading-best-answer"
              style={nextStagger()}
              className={`tw-section-reveal scroll-mt-[120px] rounded-xl border border-[#FF4500]/18 dark:border-[#FF4500]/22 border-l-[4px] border-l-[#FF4500] bg-[#FF4500]/[0.04] dark:bg-[#FF4500]/[0.06] ${sectionPadClass}`}
            >
              <div className="flex items-center gap-2.5 mb-3">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-lg bg-[#FF4500]/12 dark:bg-[#FF4500]/20 text-[#C43400] dark:text-[#FF7D4D] flex items-center justify-center shrink-0"
                >
                  <Award className="w-4 h-4" />
                </span>
                <h2
                  id="heading-best-answer"
                  className="text-[20px] font-bold tracking-[-0.015em] text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  Best answer
                </h2>
              </div>
              <p className="font-reading text-[20px] leading-[1.6] font-medium text-[#0F1419] dark:text-[#FFFFFF]">
                <LinkifiedText text={summary.best_answer.summary} terms={activeTerms} />
              </p>
              {summary.best_answer.why && (
                <p className="mt-2.5 font-reading text-[18px] leading-[1.65] text-[#374151] dark:text-[#CBD5DF]">
                  <LinkifiedText text={summary.best_answer.why} terms={activeTerms} />
                </p>
              )}
            </section>
          )}

          {/* 2. What people agree on (green #16A34A) */}
          {summary.agreement.length > 0 && (
            <section
              id="section-agreement"
              aria-labelledby="heading-agreement"
              style={nextStagger()}
              className={`tw-section-reveal scroll-mt-[120px] rounded-xl border border-[#16A34A]/14 dark:border-[#16A34A]/20 border-l-[3px] border-l-[#16A34A] bg-[#16A34A]/[0.04] dark:bg-[#16A34A]/[0.05] ${sectionPadClass}`}
            >
              <div className="flex items-center gap-2.5 mb-3.5">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-lg bg-[#16A34A]/12 dark:bg-[#16A34A]/20 text-[#127A38] dark:text-[#4ADE80] flex items-center justify-center shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4" />
                </span>
                <h2
                  id="heading-agreement"
                  className="text-[20px] font-bold tracking-[-0.015em] text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  What people agree on
                </h2>
              </div>
              <ul className="space-y-2.5">
                {summary.agreement.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[#16A34A] dark:bg-[#4ADE80] shrink-0 mt-[13px]"
                    />
                    <span className={readingBodyClass}>
                      <LinkifiedText text={point} terms={activeTerms} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 3. Where they disagree (amber #D97706 + blue & orange side cards with vs badge) */}
          {summary.disagreements.length > 0 && (
            <section
              id="section-disagreements"
              aria-labelledby="heading-disagreements"
              style={nextStagger()}
              className={`tw-section-reveal scroll-mt-[120px] rounded-xl border border-[#D97706]/16 dark:border-[#D97706]/22 border-l-[3px] border-l-[#D97706] bg-[#D97706]/[0.04] dark:bg-[#D97706]/[0.05] ${sectionPadClass}`}
            >
              <div className="flex items-center gap-2.5 mb-4">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-lg bg-[#D97706]/14 dark:bg-[#D97706]/22 text-[#9A5200] dark:text-[#FBBF24] flex items-center justify-center shrink-0"
                >
                  <Scale className="w-4 h-4" />
                </span>
                <h2
                  id="heading-disagreements"
                  className="text-[20px] font-bold tracking-[-0.015em] text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  Where they disagree
                </h2>
              </div>
              <div className="space-y-5">
                {summary.disagreements.map((item, idx) => (
                  <div key={idx} className="group space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[15.5px] font-semibold text-[#0F1419] dark:text-[#EFF3F6]">
                        <LinkifiedText text={item.topic} terms={activeTerms} />
                      </h3>
                      <HoverGoogleSearchButton
                        query={`${summary.title} ${item.topic}`}
                        label={item.topic}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch sm:items-center gap-2.5">
                      <div className="rounded-xl border border-[#2563EB]/25 dark:border-[#2563EB]/32 bg-[#2563EB]/[0.06] dark:bg-[#2563EB]/[0.12] p-3.5 sm:p-4">
                        <p className={readingBodyClass}>
                          <LinkifiedText text={item.sides[0]} terms={activeTerms} />
                        </p>
                      </div>
                      <span className="self-center mx-auto inline-flex items-center justify-center rounded-full border border-[#D4DBE2] dark:border-[#323D49] bg-[#FFFFFF] dark:bg-[#14191F] px-2.5 py-0.5 text-[13px] font-semibold uppercase tracking-wide text-[#4B5563] dark:text-[#CBD5DF] shrink-0">
                        vs
                      </span>
                      <div className="rounded-xl border border-[#EA580C]/25 dark:border-[#EA580C]/32 bg-[#EA580C]/[0.06] dark:bg-[#EA580C]/[0.12] p-3.5 sm:p-4">
                        <p className={readingBodyClass}>
                          <LinkifiedText text={item.sides[1]} terms={activeTerms} />
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 4. Comparison (blue #2563EB) */}
          {(comparisons.length > 0 || summary.mentioned_items.length >= 2) && (
            <section
              id="section-comparison"
              aria-labelledby="heading-comparison"
              style={nextStagger()}
              className={`tw-section-reveal scroll-mt-[120px] rounded-xl border border-[#2563EB]/14 dark:border-[#2563EB]/20 border-l-[3px] border-l-[#2563EB] bg-[#2563EB]/[0.04] dark:bg-[#2563EB]/[0.05] ${sectionPadClass}`}
            >
              <div className="flex items-center gap-2.5 mb-4">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-lg bg-[#2563EB]/12 dark:bg-[#2563EB]/20 text-[#1D4ED8] dark:text-[#60A5FA] flex items-center justify-center shrink-0"
                >
                  <Columns2 className="w-4 h-4" />
                </span>
                <h2
                  id="heading-comparison"
                  className="text-[20px] font-bold tracking-[-0.015em] text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  Comparison
                </h2>
              </div>

              {comparisons.length > 0 && (
                <div className="space-y-3 mb-4">
                  {comparisons.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4"
                    >
                      <h3 className="text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6] mb-3">
                        <LinkifiedText text={row.aspect} terms={activeTerms} />
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E6EB] dark:divide-[#242C34]">
                        {row.options.map((opt, oIdx) => (
                          <div
                            key={oIdx}
                            className={`group ${oIdx > 0 ? 'pt-3 sm:pt-0 sm:pl-4' : ''}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[14px] font-bold text-[#0F1419] dark:text-[#EFF3F6] break-words">
                                <LinkifiedText text={opt.name} terms={activeTerms} />
                              </p>
                              <HoverGoogleSearchButton query={opt.name} label={opt.name} />
                            </div>
                            <p className={`mt-1 ${readingBodyClass}`}>
                              <LinkifiedText text={opt.detail} terms={activeTerms} />
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {summary.mentioned_items.length >= 2 && (
                <div className="space-y-3">
                  {availableSentiments.length >= 2 && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div
                        role="group"
                        aria-label="Filter comparison by sentiment"
                        className="inline-flex flex-wrap rounded-lg p-0.5 border border-[#D4DBE2] dark:border-[#2C3642] bg-[#FFFFFF] dark:bg-[#14191F]"
                      >
                        <button
                          type="button"
                          onClick={() => setSentimentFilter('all')}
                          aria-pressed={sentimentFilter === 'all'}
                          className={`min-h-[34px] px-3 rounded-md text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                            sentimentFilter === 'all'
                              ? 'bg-[#5B5BF0] text-white'
                              : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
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
                            className={`min-h-[34px] px-3 rounded-md text-[13px] font-medium capitalize transition-colors duration-150 whitespace-nowrap ${
                              sentimentFilter === s
                                ? 'bg-[#5B5BF0] text-white'
                                : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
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
                        className="min-h-[34px] px-3 rounded-lg text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1.5 transition-colors duration-150 whitespace-nowrap"
                      >
                        <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Sort: {mentionSort === 'mentions' ? 'Most mentioned' : 'A–Z'}</span>
                      </button>
                    </div>
                  )}

                  {/* Desktop (>= 900px): full wrapping table, NO horizontal scroll, note column min-w-[280px] */}
                  <div className="hidden min-[900px]:block rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F]">
                    <table className="w-full text-left border-collapse text-[14px]">
                      <thead>
                        <tr className="border-b border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] text-[#4B5563] dark:text-[#9BA6B2] text-[13px]">
                          <th className="py-3 px-3.5 font-semibold first:rounded-tl-xl">Option</th>
                          <th className="py-3 px-3 font-semibold">Sentiment</th>
                          <th className="py-3 px-3 font-semibold">Mentions</th>
                          <th className="py-3 px-3.5 font-semibold min-w-[280px] last:rounded-tr-xl">
                            Note
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMentions.map((item) => {
                          const avatarBg = mentionColorMap.get(item.name) ?? '#5B5BF0';
                          const isSelected = selectedMention === item.name;
                          return (
                            <tr
                              key={item.name}
                              className={`group border-b last:border-b-0 border-[#E5E9EE] dark:border-[#222A33] transition-colors duration-150 ${
                                isSelected
                                  ? 'bg-[#5B5BF0]/[0.07] dark:bg-[#5B5BF0]/[0.14]'
                                  : 'hover:bg-[#F7F8FA] dark:hover:bg-[#1A212A]'
                              }`}
                            >
                              <td className="py-3 px-3.5 align-top whitespace-normal break-words">
                                <div className="flex items-start justify-between gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onSelectMention(isSelected ? null : item.name)}
                                    className="inline-flex items-start gap-2 text-left font-semibold text-[14px] leading-snug text-[#4646D8] dark:text-[#9696FF] hover:underline underline-offset-2 whitespace-normal break-words"
                                  >
                                    <span
                                      aria-hidden="true"
                                      style={{ backgroundColor: avatarBg }}
                                      className="w-6 h-6 rounded-md shrink-0 mt-0.5 inline-flex items-center justify-center text-white text-[13px] font-bold"
                                    >
                                      {item.name.charAt(0).toUpperCase()}
                                    </span>
                                    <span className="break-words">{item.name}</span>
                                  </button>
                                  <HoverGoogleSearchButton query={item.name} label={item.name} />
                                </div>
                              </td>
                              <td className="py-3 px-3 align-top whitespace-normal">
                                <SentimentDotLabel sentiment={item.sentiment} />
                              </td>
                              <td className="py-3 px-3 align-top text-[13px] text-[#4B5563] dark:text-[#9BA6B2] tabular-nums whitespace-normal break-words">
                                {formatMentionCount(item.count)}
                              </td>
                              <td className="py-3 px-3.5 align-top min-w-[280px] whitespace-normal break-words font-reading text-[17px] leading-[1.58] text-[#27303A] dark:text-[#D5DEE6]">
                                <LinkifiedText text={item.note || '—'} terms={activeTerms} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile / Tablet (< 900px): stack each row cleanly as a block */}
                  <ul className="min-[900px]:hidden space-y-2.5">
                    {filteredMentions.map((item) => {
                      const avatarBg = mentionColorMap.get(item.name) ?? '#5B5BF0';
                      const isSelected = selectedMention === item.name;
                      return (
                        <li
                          key={item.name}
                          className={`group rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4 space-y-2 transition-colors duration-150 ${
                            isSelected
                              ? 'border-l-[3px] border-l-[#5B5BF0] bg-[#5B5BF0]/[0.06] dark:bg-[#5B5BF0]/[0.14]'
                              : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onSelectMention(isSelected ? null : item.name)}
                              className="inline-flex items-center gap-2.5 text-left font-semibold text-[15px] text-[#4646D8] dark:text-[#9696FF] hover:underline underline-offset-2 break-words min-w-0"
                            >
                              <span
                                aria-hidden="true"
                                style={{ backgroundColor: avatarBg }}
                                className="w-6 h-6 rounded-md shrink-0 inline-flex items-center justify-center text-white text-[13px] font-bold"
                              >
                                {item.name.charAt(0).toUpperCase()}
                              </span>
                              <span className="break-words">{item.name}</span>
                            </button>
                            <HoverGoogleSearchButton query={item.name} label={item.name} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                            <SentimentDotLabel sentiment={item.sentiment} />
                            <span aria-hidden="true" className="text-[#4B5563] dark:text-[#9BA6B2]">
                              ·
                            </span>
                            <span className="text-[#4B5563] dark:text-[#9BA6B2] tabular-nums">
                              {formatMentionCount(item.count)}
                            </span>
                          </div>
                          {item.note && (
                            <p className="font-reading text-[17px] leading-[1.6] text-[#27303A] dark:text-[#D5DEE6] break-words pt-0.5">
                              <LinkifiedText text={item.note} terms={activeTerms} />
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          )}

          {/* 5. Key quotes (violet #7C3AED) */}
          {summary.key_quotes.length > 0 && (
            <section
              id="section-quotes"
              aria-labelledby="heading-quotes"
              style={nextStagger()}
              className={`tw-section-reveal scroll-mt-[120px] rounded-xl border border-[#7C3AED]/14 dark:border-[#7C3AED]/20 border-l-[3px] border-l-[#7C3AED] bg-[#7C3AED]/[0.04] dark:bg-[#7C3AED]/[0.05] ${sectionPadClass}`}
            >
              <div className="flex items-center gap-2.5 mb-4">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-lg bg-[#7C3AED]/12 dark:bg-[#7C3AED]/20 text-[#6D28D9] dark:text-[#A78BFA] flex items-center justify-center shrink-0"
                >
                  <Quote className="w-4 h-4" />
                </span>
                <h2
                  id="heading-quotes"
                  className="text-[20px] font-bold tracking-[-0.015em] text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  Key quotes
                </h2>
              </div>
              <ul className="space-y-4">
                {summary.key_quotes.map((quote, idx) => (
                  <li
                    key={idx}
                    className="group rounded-lg -mx-2 px-2 py-1.5 hover:bg-[#7C3AED]/[0.05] dark:hover:bg-[#7C3AED]/[0.08] transition-colors duration-150"
                  >
                    <blockquote className="font-reading italic text-[18px] leading-[1.65] text-[#0F1419] dark:text-[#EFF3F6]">
                      <span className="quote-highlight">“{quote}”</span>
                    </blockquote>
                    <div
                      data-no-print="true"
                      className="mt-1 flex items-center gap-2"
                    >
                      {sourceText.trim().length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleVerifyQuote(quote)}
                          className="min-h-[28px] px-2 -ml-2 rounded-md text-[13px] font-medium text-[#4646D8] dark:text-[#9696FF] hover:bg-[#5B5BF0]/10 dark:hover:bg-[#5B5BF0]/18 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-[opacity,background-color] duration-150"
                        >
                          Verify in thread
                        </button>
                      )}
                      <HoverGoogleSearchButton
                        query={`"${quote}"`}
                        label={`quote ${idx + 1}`}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* 6. Caveats (rose #E11D48) */}
          {summary.caveats.length > 0 && (
            <section
              id="section-caveats"
              aria-labelledby="heading-caveats"
              style={nextStagger()}
              className={`tw-section-reveal scroll-mt-[120px] rounded-xl border border-[#E11D48]/14 dark:border-[#E11D48]/20 border-l-[3px] border-l-[#E11D48] bg-[#E11D48]/[0.04] dark:bg-[#E11D48]/[0.05] ${sectionPadClass}`}
            >
              <div className="flex items-center gap-2.5 mb-3.5">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-lg bg-[#E11D48]/12 dark:bg-[#E11D48]/20 text-[#BE123C] dark:text-[#FB7185] flex items-center justify-center shrink-0"
                >
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <h2
                  id="heading-caveats"
                  className="text-[20px] font-bold tracking-[-0.015em] text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  Caveats
                </h2>
              </div>
              <ul className="space-y-2.5">
                {summary.caveats.map((caveat, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-[#E11D48] dark:bg-[#FB7185] shrink-0 mt-[13px]"
                    />
                    <span className={readingBodyClass}>
                      <LinkifiedText text={caveat} terms={activeTerms} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Secondary feature sections (preserved after core reading order) */}
          {actionItems.length > 0 && (
            <section
              id="section-checklist"
              aria-labelledby="heading-checklist"
              style={nextStagger()}
              className="tw-section-reveal pt-5 border-t border-[#E2E6EB] dark:border-[#242C34]"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-lg bg-[#5B5BF0]/12 dark:bg-[#5B5BF0]/20 text-[#4646D8] dark:text-[#9696FF] flex items-center justify-center shrink-0"
                  >
                    <CheckSquare className="w-4 h-4" />
                  </span>
                  <h2
                    id="heading-checklist"
                    className="text-[18px] font-bold text-[#0F1419] dark:text-[#EFF3F6]"
                  >
                    Action checklist
                  </h2>
                </div>
                <span className="text-[13px] font-mono tabular-nums text-[#4B5563] dark:text-[#9BA6B2]">
                  {checkedActions.filter((idx) => idx >= 0 && idx < actionItems.length).length} /{' '}
                  {actionItems.length} done
                </span>
              </div>
              <ul className="space-y-2">
                {actionItems.map((step, idx) => {
                  const isChecked = checkedActions.includes(idx);
                  return (
                    <li key={idx}>
                      <label className="min-h-[44px] flex items-start gap-3 rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] px-4 py-2.5 cursor-pointer hover:border-[#5B5BF0]/50 transition-colors duration-150">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => onToggleAction?.(idx)}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`mt-1 shrink-0 ${
                            isChecked
                              ? 'text-[#16A34A] dark:text-[#4ADE80]'
                              : 'text-[#4B5563] dark:text-[#9BA6B2]'
                          }`}
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </span>
                        <span
                          className={`font-reading text-[17.5px] leading-[1.6] transition-colors duration-150 ${
                            isChecked
                              ? 'line-through text-[#4B5563] dark:text-[#9BA6B2]'
                              : 'text-[#0F1419] dark:text-[#EFF3F6]'
                          }`}
                        >
                          <LinkifiedText text={step} terms={activeTerms} />
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Thread images gallery */}
          {visibleImages.length > 0 && (
            <section
              aria-labelledby="heading-images"
              style={nextStagger()}
              className="tw-section-reveal pt-5 border-t border-[#E2E6EB] dark:border-[#242C34]"
            >
              <div className="flex items-center gap-2 mb-3">
                <ImageIcon
                  className="w-4 h-4 text-[#4B5563] dark:text-[#9BA6B2]"
                  aria-hidden="true"
                />
                <h2
                  id="heading-images"
                  className="text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]"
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
                {visibleImages.map((img, idx) => {
                  const safeImg = safeHttpUrl(img.url);
                  if (!safeImg) return null;
                  return (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      aria-label={`View image ${idx + 1}: ${img.alt}`}
                      className="group relative overflow-hidden rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] aspect-video flex items-center justify-center min-h-[120px]"
                    >
                      <img
                        src={safeImg}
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
                        className="absolute bottom-2 right-2 w-8 h-8 rounded-lg bg-black/70 text-white flex items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity duration-150"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Highlighted words + custom highlight word */}
          {(highlightedWords.length > 0 || summary.tldr.length > 0) && (
            <section
              data-no-print="true"
              aria-labelledby="heading-highlighted-words"
              style={nextStagger()}
              className="tw-section-reveal pt-5 border-t border-[#E2E6EB] dark:border-[#242C34]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <Highlighter
                    className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]"
                    aria-hidden="true"
                  />
                  <h2
                    id="heading-highlighted-words"
                    className="text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]"
                  >
                    Highlight keywords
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
                      placeholder="Highlight word…"
                      className="w-36 sm:w-44 min-h-[34px] pl-3 pr-7 rounded-lg text-[13px] border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#4B5563] dark:placeholder:text-[#9BA6B2]"
                    />
                    {customHighlightInput && (
                      <button
                        type="button"
                        onClick={() => setCustomHighlightInput('')}
                        aria-label="Clear custom highlight"
                        className="absolute right-1.5 w-6 h-6 rounded flex items-center justify-center text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]"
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
                      className={`min-h-[34px] px-2.5 rounded-lg text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                        highlightAll
                          ? 'bg-[#5B5BF0]/14 text-[#4646D8] dark:text-[#9696FF]'
                          : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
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
                        className={`min-h-[34px] px-3 rounded-lg text-[13px] font-medium transition-colors duration-150 ${
                          isActive
                            ? 'bg-[#5B5BF0]/14 border border-[#5B5BF0]/50 text-[#4646D8] dark:text-[#C7C7FF]'
                            : 'bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/40'
                        }`}
                      >
                        {word}
                      </button>
                    );
                  })}
                </div>
              )}

              {(activeHighlightWord || customHighlight.length >= 2) && (
                <div className="group mt-2.5 flex flex-wrap items-center gap-3 text-[13px]">
                  {sourceText.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const target =
                          customHighlight.length >= 2 ? customHighlight : activeHighlightWord!;
                        setIsExcerptsOpen(true);
                        setExcerptsTab('search');
                        setExcerptQuery(target);
                        window.setTimeout(() => {
                          excerptsSectionRef.current?.scrollIntoView({ block: 'nearest' });
                        }, 0);
                      }}
                      className="font-medium text-[#4646D8] dark:text-[#9696FF] hover:underline underline-offset-2"
                    >
                      Find “{customHighlight.length >= 2 ? customHighlight : activeHighlightWord}” in source
                    </button>
                  )}
                  {onSearchWeb && (
                    <button
                      type="button"
                      onClick={() =>
                        onSearchWeb(
                          customHighlight.length >= 2 ? customHighlight : activeHighlightWord!,
                        )
                      }
                      className="font-medium text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1 transition-colors duration-150"
                    >
                      <Search className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Search web</span>
                    </button>
                  )}
                  <HoverGoogleSearchButton
                    query={customHighlight.length >= 2 ? customHighlight : activeHighlightWord!}
                    label={customHighlight.length >= 2 ? customHighlight : activeHighlightWord!}
                  />
                </div>
              )}
            </section>
          )}

          {/* Friendly domain chips for Sources & extracted links */}
          <section
            id="section-sources"
            aria-labelledby="heading-sources"
            style={nextStagger()}
            className="tw-section-reveal pt-5 border-t border-[#E2E6EB] dark:border-[#242C34]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Link2
                  className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]"
                  aria-hidden="true"
                />
                <h2
                  id="heading-sources"
                  className="text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]"
                >
                  Sources &amp; links
                </h2>
              </div>
              {onSearchWeb && (
                <button
                  data-no-print="true"
                  type="button"
                  onClick={() => onSearchWeb(summary.title)}
                  className="text-[13px] font-medium text-[#4646D8] dark:text-[#9696FF] hover:underline underline-offset-2 inline-flex items-center gap-1 transition-colors duration-150 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Search deeper in Threadwise</span>
                </button>
              )}
            </div>

            {safeOriginalUrl || extractedLinks.length > 0 ? (
              <ul className="space-y-2">
                {safeOriginalUrl && (
                  <li className="group flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA]/70 dark:bg-[#0D1116]/70 px-3.5 py-2.5">
                    <div className="min-w-0 flex items-center flex-wrap gap-2">
                      <DomainLinkChip
                        href={safeOriginalUrl}
                        label={formatDisplayDomain(safeOriginalUrl)}
                      />
                      <span className="text-[13px] text-[#4B5563] dark:text-[#9BA6B2]">
                        Original thread
                        {sourceLabel && sourceLabel !== formatDisplayDomain(safeOriginalUrl)
                          ? ` · ${sourceLabel}`
                          : ''}
                      </span>
                    </div>
                    <div data-no-print="true" className="flex items-center gap-1.5 shrink-0">
                      {onToggleBookmark && (
                        <button
                          type="button"
                          onClick={() =>
                            onToggleBookmark({
                              title: summary.title,
                              url: safeOriginalUrl,
                              domain: formatDisplayDomain(safeOriginalUrl),
                              snippet: summary.tldr,
                              sourceKind: 'thread',
                              isDirect: true,
                            })
                          }
                          className={`min-h-[32px] px-2.5 rounded-lg border text-[13px] font-medium inline-flex items-center gap-1 transition-colors duration-150 whitespace-nowrap ${
                            isOriginalBookmarked
                              ? 'border-[#5B5BF0]/45 text-[#4646D8] dark:text-[#9696FF] bg-[#5B5BF0]/10'
                              : 'border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                          }`}
                        >
                          {isOriginalBookmarked ? (
                            <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{isOriginalBookmarked ? 'Saved' : 'Save'}</span>
                        </button>
                      )}
                      <HoverGoogleSearchButton
                        query={safeOriginalUrl}
                        label={formatDisplayDomain(safeOriginalUrl)}
                      />
                    </div>
                  </li>
                )}

                {extractedLinks.map((link) => {
                  const isSaved = bookmarkedUrls.has(link.url);
                  return (
                    <li
                      key={link.url}
                      className="group flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA]/70 dark:bg-[#0D1116]/70 px-3.5 py-2"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <DomainLinkChip
                          href={link.url}
                          label={link.domain}
                          isDiscussion={link.isDiscussion}
                        />
                      </div>
                      <div data-no-print="true" className="flex items-center gap-1.5 shrink-0">
                        {onSummarizeUrl && (
                          <button
                            type="button"
                            onClick={() => onSummarizeUrl(link.url)}
                            className="min-h-[32px] px-2.5 rounded-lg border border-[#D4DBE2] dark:border-[#2C3642] bg-[#FFFFFF] dark:bg-[#14191F] text-[#0F1419] dark:text-[#EFF3F6] hover:border-[#5B5BF0]/55 text-[13px] font-medium transition-colors duration-150 whitespace-nowrap"
                          >
                            Summarize
                          </button>
                        )}
                        {onToggleBookmark && (
                          <button
                            type="button"
                            onClick={() =>
                              onToggleBookmark({
                                title: link.domain,
                                url: link.url,
                                domain: link.domain,
                                snippet: `Referenced in: ${summary.title}`,
                                sourceKind: 'extracted',
                                isDirect: true,
                              })
                            }
                            aria-label={isSaved ? 'Remove bookmark' : 'Save bookmark'}
                            className={`min-h-[32px] px-2 rounded-lg border text-[13px] font-medium inline-flex items-center justify-center transition-colors duration-150 ${
                              isSaved
                                ? 'border-[#5B5BF0]/45 text-[#4646D8] dark:text-[#9696FF] bg-[#5B5BF0]/10'
                                : 'border-[#D4DBE2] dark:border-[#2C3642] text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                            }`}
                          >
                            {isSaved ? (
                              <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                        <HoverGoogleSearchButton query={link.url} label={link.domain} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-[13.5px] text-[#4B5563] dark:text-[#9BA6B2]">
                No URLs appeared inside this pasted thread.{' '}
                <a
                  href={topicGoogleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#4646D8] dark:text-[#9696FF] hover:underline underline-offset-2 font-medium"
                >
                  Search this topic
                </a>{' '}
                {onSearchWeb ? 'or search deeper in Threadwise above ' : ''}
                to explore matching discussions.
              </p>
            )}
          </section>
        </div>

        {/* Action toolbar */}
        <div
          data-no-print="true"
          className="mt-6 pt-4 border-t border-[#E2E6EB] dark:border-[#242C34] flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            onClick={() => handleCopy('copy')}
            className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/45 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {copiedAction === 'copy' ? (
              <>
                <Check className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80]" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadMd}
            className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/45 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>.md</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/45 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileJson className="w-4 h-4" aria-hidden="true" />
            <span>.json</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/45 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={() => handleCopy('share')}
            className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/45 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {copiedAction === 'share' ? (
              <>
                <Check className="w-4 h-4 text-[#16A34A] dark:text-[#4ADE80]" aria-hidden="true" />
                <span>Ready to share</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" aria-hidden="true" />
                <span>Share</span>
              </>
            )}
          </button>

          {supportsSpeech && (
            <button
              type="button"
              onClick={handleToggleSpeech}
              aria-pressed={isSpeaking}
              className={`min-h-[40px] px-3 rounded-lg text-[13px] font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap border ${
                isSpeaking
                  ? 'bg-[#5B5BF0]/12 border-[#5B5BF0]/45 text-[#4646D8] dark:text-[#9696FF]'
                  : 'bg-[#F7F8FA] dark:bg-[#0D1116] border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/45'
              }`}
            >
              {isSpeaking ? (
                <>
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                  <span>Stop audio</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                  <span>Read aloud</span>
                </>
              )}
            </button>
          )}

          {onChangeNotes && (
            <button
              type="button"
              onClick={() => setIsNotesOpen((prev) => !prev)}
              aria-expanded={isNotesOpen}
              className={`min-h-[40px] px-3 rounded-lg text-[13px] font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap border ${
                isNotesOpen || notes.trim().length > 0
                  ? 'bg-[#5B5BF0]/12 border-[#5B5BF0]/45 text-[#4646D8] dark:text-[#9696FF]'
                  : 'bg-[#F7F8FA] dark:bg-[#0D1116] border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/45'
              }`}
            >
              <NotebookPen className="w-4 h-4" aria-hidden="true" />
              <span>Notes{notes.trim().length > 0 ? ' •' : ''}</span>
            </button>
          )}

          {onSearchWeb && (
            <button
              type="button"
              onClick={() => onSearchWeb(summary.title)}
              className="min-h-[40px] px-3 rounded-lg text-[13px] font-medium bg-[#F7F8FA] dark:bg-[#0D1116] border border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:border-[#5B5BF0]/45 hover:text-[#0F1419] dark:hover:text-[#EFF3F6] transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Search deeper</span>
            </button>
          )}

          {sourceText.trim().length > 0 && (
            <button
              type="button"
              onClick={handleToggleExcerpts}
              aria-expanded={isExcerptsOpen}
              className={`min-h-[40px] px-3 rounded-lg text-[13px] font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap border ${
                isExcerptsOpen
                  ? 'bg-[#5B5BF0]/12 border-[#5B5BF0]/45 text-[#4646D8] dark:text-[#9696FF]'
                  : 'bg-[#F7F8FA] dark:bg-[#0D1116] border-[#D4DBE2] dark:border-[#2C3642] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] hover:border-[#5B5BF0]/45'
              }`}
            >
              <FileSearch className="w-4 h-4" aria-hidden="true" />
              <span>Source excerpts</span>
            </button>
          )}
        </div>

        {/* Personal auto-saving research notes */}
        {isNotesOpen && onChangeNotes && (
          <div className="mt-4 pt-4 border-t border-[#E2E6EB] dark:border-[#242C34] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="thread-research-notes"
                className="text-[14px] font-semibold text-[#0F1419] dark:text-[#EFF3F6]"
              >
                Research notes
              </label>
              <div className="flex items-center gap-3 text-[13px] text-[#4B5563] dark:text-[#9BA6B2]">
                <span className="font-mono tabular-nums">
                  {notes.length.toLocaleString('en-US')} chars · auto-saved
                </span>
                {notes.trim().length > 0 && (
                  <button
                    type="button"
                    data-no-print="true"
                    onClick={() => onChangeNotes('')}
                    className="hover:text-[#BE123C] dark:hover:text-[#FDA4AF] font-medium transition-colors duration-150"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <textarea
              id="thread-research-notes"
              rows={3}
              value={notes}
              onChange={(e) => onChangeNotes(e.target.value)}
              placeholder="Write takeaways, price checks, or follow-up decisions. Included when you copy or download .md/.json."
              className="w-full rounded-xl border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116] px-3.5 py-2.5 text-[14px] leading-relaxed text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#4B5563] dark:placeholder:text-[#9BA6B2] resize-y"
            />
          </div>
        )}

        {/* Inline searchable source excerpts & top-voted comments explorer */}
        {isExcerptsOpen && sourceText.trim().length > 0 && (
          <div
            data-no-print="true"
            ref={excerptsSectionRef}
            className="mt-4 pt-4 border-t border-[#E2E6EB] dark:border-[#242C34] space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]">
                  Source explorer
                </h2>
                <p className="text-[13px] text-[#4B5563] dark:text-[#9BA6B2] tabular-nums">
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
                    className="inline-flex rounded-lg p-0.5 border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={excerptsTab === 'search'}
                      onClick={() => setExcerptsTab('search')}
                      className={`min-h-[34px] px-3 rounded-md text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                        excerptsTab === 'search'
                          ? 'bg-[#5B5BF0] text-white'
                          : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
                      }`}
                    >
                      Search text
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={excerptsTab === 'top'}
                      onClick={() => setExcerptsTab('top')}
                      className={`min-h-[34px] px-3 rounded-md text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                        excerptsTab === 'top'
                          ? 'bg-[#5B5BF0] text-white'
                          : 'text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6]'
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
                  className="min-h-[34px] px-2.5 rounded-lg text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] inline-flex items-center gap-1 transition-colors duration-150"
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
                    className="w-4 h-4 text-[#4B5563] dark:text-[#9BA6B2] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
                    placeholder="Search words in source text…"
                    className="w-full min-h-[40px] pl-10 pr-4 rounded-xl text-[14px] border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#4B5563] dark:placeholder:text-[#9BA6B2]"
                  />
                </div>
                {excerptQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setExcerptQuery('');
                      onSelectMention(null);
                    }}
                    className="min-h-[40px] px-3 rounded-xl text-[13px] font-medium bg-[#E9EDF1] dark:bg-[#20272F] text-[#374151] dark:text-[#CBD5DF] hover:text-[#0F1419] dark:hover:text-[#EFF3F6] shrink-0 transition-colors duration-150"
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
                    className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] p-3.5 text-[14px] leading-relaxed text-[#27303A] dark:text-[#CBD5DF]"
                  >
                    <div className="flex items-center gap-2 text-[13px] font-mono tabular-nums text-[#4B5563] dark:text-[#9BA6B2] mb-1">
                      <span className="font-semibold text-[#4646D8] dark:text-[#9696FF]">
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
                    <p className="break-words">
                      <LinkifiedText text={comment.text} terms={activeTerms} />
                    </p>
                  </div>
                ))
              ) : trimmedExcerptQuery ? (
                matchingSnippets.length > 0 ? (
                  matchingSnippets.map((snippet) => (
                    <div
                      key={snippet.id}
                      className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] p-3.5 text-[14px] leading-relaxed text-[#27303A] dark:text-[#CBD5DF] break-words"
                    >
                      <LinkifiedText text={snippet.before} />
                      <mark className="rounded px-0.5 bg-[#5B5BF0]/22 dark:bg-[#5B5BF0]/35 text-[#0F1419] dark:text-[#FFFFFF] font-semibold">
                        {snippet.match}
                      </mark>
                      <LinkifiedText text={snippet.after} />
                    </div>
                  ))
                ) : (
                  <p className="text-[14px] text-[#4B5563] dark:text-[#9BA6B2] py-2">
                    No passages matched “{trimmedExcerptQuery}”.
                  </p>
                )
              ) : (
                previewLines.map((line, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] p-3.5 text-[14px] leading-relaxed text-[#27303A] dark:text-[#CBD5DF] break-words"
                  >
                    <LinkifiedText text={line} />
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
        style={nextStagger()}
        className="tw-section-reveal rounded-2xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[16px] font-bold text-[#0F1419] dark:text-[#EFF3F6]">
            Ask about this thread
          </h2>
          {followUps.length > 0 && (
            <button
              type="button"
              onClick={onClearFollowUps}
              className="min-h-[36px] px-2.5 rounded-lg text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] inline-flex items-center gap-1.5 transition-colors duration-150"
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
                className="min-h-[36px] px-3 py-1.5 rounded-lg text-[13px] font-medium text-left border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116] text-[#374151] dark:text-[#CBD5DF] hover:border-[#5B5BF0]/55 hover:text-[#0F1419] dark:hover:text-[#EFF3F6] disabled:opacity-50 transition-colors duration-150"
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
            placeholder="Ask a follow-up grounded in this thread…"
            className="flex-1 min-w-0 min-h-[42px] px-3.5 rounded-xl text-[14px] border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116] text-[#0F1419] dark:text-[#EFF3F6] placeholder:text-[#4B5563] dark:placeholder:text-[#9BA6B2]"
          />
          <button
            type="submit"
            disabled={isFollowUpLoading || !questionInput.trim()}
            aria-label="Send follow-up question"
            className="min-h-[42px] px-4 rounded-xl text-[14px] font-semibold bg-[#5B5BF0] text-white hover:bg-[#4949DC] disabled:opacity-50 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{isFollowUpLoading ? 'Asking…' : 'Ask'}</span>
          </button>
        </form>

        {isFollowUpLoading && (
          <div className="mt-4 space-y-2 rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] p-4">
            <div className="skeleton-pulse h-4 w-3/4 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-4 w-full rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
            <div className="skeleton-pulse h-4 w-2/3 rounded bg-[#E4E9EE] dark:bg-[#222B35]" />
          </div>
        )}

        {followUpError && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-[#E11D48]/30 bg-[#E11D48]/8 px-4 py-2.5 text-[14px] text-[#8F152D] dark:text-[#FFD6DE]"
          >
            {followUpError}
          </div>
        )}

        {followUps.length > 0 && (
          <div className="mt-4 divide-y divide-[#E2E6EB] dark:divide-[#242C34]">
            {followUps.map((turn) => (
              <div key={turn.id} className="group py-4 first:pt-1 last:pb-0 space-y-1.5">
                <p className="text-[15px] font-semibold text-[#0F1419] dark:text-[#EFF3F6]">
                  {turn.question}
                </p>
                <p className="font-reading text-[18px] leading-[1.65] text-[#27303A] dark:text-[#D5DEE6] whitespace-pre-wrap">
                  <LinkifiedText text={turn.answer} />
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#4B5563] dark:text-[#9BA6B2] tabular-nums">
                  <span>
                    via {turn.provider} · {formatRelativeTime(turn.createdAt)}
                  </span>
                  {onSearchWeb && (
                    <button
                      type="button"
                      onClick={() => onSearchWeb(`${summary.title} ${turn.question}`)}
                      className="font-medium text-[#374151] dark:text-[#CBD5DF] hover:text-[#4646D8] dark:hover:text-[#9696FF] inline-flex items-center gap-1 transition-colors duration-150"
                    >
                      <Search className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Search this on web</span>
                    </button>
                  )}
                  <HoverGoogleSearchButton query={turn.question} label={turn.question} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Image lightbox modal */}
      {activeLightboxImage && safeLightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
        >
          <button
            type="button"
            aria-label="Close image preview backdrop"
            onClick={() => setLightboxIndex(null)}
            className="fixed inset-0 cursor-default"
          />
          <div className="relative z-10 max-w-4xl w-full rounded-2xl border border-[#242C34] bg-[#14191F] p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <p className="text-[14px] font-medium text-[#EFF3F6] truncate">
                {activeLightboxImage.alt}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={safeLightboxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3 rounded-lg text-[13px] font-medium text-[#9696FF] hover:bg-[#20272F] inline-flex items-center gap-1 whitespace-nowrap transition-colors duration-150"
                >
                  <span>Open original</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Close image preview"
                  className="w-10 h-10 rounded-lg flex items-center justify-center text-[#CBD5DF] hover:text-white hover:bg-[#20272F] shrink-0 transition-colors duration-150"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="relative flex items-center justify-center bg-[#0D1116] rounded-xl overflow-hidden max-h-[75vh]">
              <img
                src={safeLightboxUrl}
                alt={activeLightboxImage.alt}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto max-w-full object-contain"
              />
              {visibleImages.length > 1 && lightboxIndex !== null && (
                <>
                  <button
                    type="button"
                    aria-label="Previous image"
                    onClick={() =>
                      setLightboxIndex(
                        (lightboxIndex - 1 + visibleImages.length) % visibleImages.length,
                      )
                    }
                    className="absolute left-2 w-10 h-10 rounded-lg bg-black/70 text-white flex items-center justify-center hover:bg-black transition-colors duration-150"
                  >
                    <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next image"
                    onClick={() => setLightboxIndex((lightboxIndex + 1) % visibleImages.length)}
                    className="absolute right-2 w-10 h-10 rounded-lg bg-black/70 text-white flex items-center justify-center hover:bg-black transition-colors duration-150"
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
