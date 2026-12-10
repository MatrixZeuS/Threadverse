import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpDown,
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
  Film,
  Globe,
  Highlighter,
  Image as ImageIcon,
  Link2,
  Maximize2,
  MessageSquare,
  NotebookPen,
  Printer,
  Quote,
  Scale,
  Search,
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
  SummaryLanguage,
  ThreadImage,
  ThreadSummary,
  ThreadVideo,
} from '../types/thread';
import type { PrefetchResponse, SummarizeStage } from '../utils/apiClient';
import {
  buildDistinctMentionColors,
  formatMentionCount,
  inferVisualThreadCategory,
  VISUAL_CATEGORY_META,
} from '../utils/categoryTheme';
import { getLanguageBcp47, getLocalizedLabels } from '../utils/i18n';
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
  findCommentAttribution,
  formatRelativeTime,
  formatSummaryJson,
  formatSummaryMarkdown,
  formatSummaryPlainText,
  parseThreadComments,
  sortCommentsByTopScore,
} from '../utils/threadParser';
import { LinkifiedText } from './LinkifiedText';
import { ThreadVideoPlayer } from './ThreadVideoPlayer';
import {
  AgreementMeterTile,
  BestAnswerGradientCard,
  MentionedInThreadTile,
  SentimentBadge,
  ThreadStatsDotTile,
  usePrefersReducedMotion,
  type AgreementBarItem,
} from './ThreadVisualPrimitives';

interface SummaryFeedProps {
  summary: ThreadSummary | null;
  provider: ActualProvider | null;
  resultLanguage?: SummaryLanguage;
  sourceText: string;
  sourceUrl?: string | null;
  sourceLabel?: string | null;
  sourceNote?: string | null;
  isMature?: boolean;
  sourceChars?: number | null;
  images?: ThreadImage[];
  videos?: ThreadVideo[];
  checkedActions?: number[];
  notes?: string;
  onChangeNotes?: (value: string) => void;
  bookmarks?: BookmarkItem[];
  onToggleBookmark?: (item: Omit<BookmarkItem, 'id' | 'savedAt'>) => void;
  onSummarizeUrl?: (url: string) => void;
  onSearchWeb?: (query: string) => void;
  onGoToSearch?: () => void;
  isLoading?: boolean;
  isRestoredFromHistory?: boolean;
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

type ExpandableTileId =
  | 'best_answer'
  | 'agreement'
  | 'disagreements'
  | 'comparison'
  | 'mentioned'
  | 'quotes'
  | 'caveats'
  | 'stats';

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
      className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-[#4B5563] dark:text-[#8A8F98] hover:text-[#4646D8] dark:hover:text-[#9696FF] hover:bg-[#5B5BF0]/10 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-[opacity,color,background-color] duration-150 shrink-0"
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
      className="inline-flex items-center gap-1.5 max-w-full min-h-[30px] px-3 py-1 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] font-sans text-[12.5px] font-medium text-[#0F1419] dark:text-[#F2F2F3] hover:border-[#5B5BF0]/60 hover:text-[#4646D8] dark:hover:text-[#9696FF] transition-colors duration-150"
    >
      <Link2
        className="w-3.5 h-3.5 text-[#5B5BF0] dark:text-[#9696FF] shrink-0"
        aria-hidden="true"
      />
      <span className="break-words">{domain}</span>
      {isDiscussion && (
        <span className="text-[#6B7280] dark:text-[#8A8F98] font-normal">
          · thread
        </span>
      )}
    </a>
  );
}

function ExpandTileButton({
  title,
  onClick,
  toneClass = 'text-[#6B7280] dark:text-[#8A8F98] hover:text-[#0F1419] dark:hover:text-[#F2F2F3] hover:bg-black/5 dark:hover:bg-white/[0.08]',
}: {
  title: string;
  onClick: () => void;
  toneClass?: string;
}) {
  return (
    <button
      data-no-print="true"
      type="button"
      onClick={onClick}
      aria-label={`Expand ${title}`}
      title={`Expand ${title}`}
      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors duration-150 ${toneClass}`}
    >
      <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  );
}

function ShowMoreButton({
  expanded,
  hiddenCount,
  onToggle,
}: {
  expanded: boolean;
  hiddenCount: number;
  onToggle: () => void;
}) {
  if (hiddenCount <= 0) return null;
  return (
    <button
      data-no-print="true"
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className="mt-3 min-h-[32px] px-3.5 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[13px] font-medium text-[#374151] dark:text-[#C9CED6] hover:text-[#0F1419] dark:hover:text-[#F2F2F3] active:scale-[0.98] inline-flex items-center gap-1.5 transition-[color,transform] duration-150 self-start"
    >
      <span>{expanded ? 'Show less' : `Show more (${hiddenCount})`}</span>
    </button>
  );
}

// Uneven stagger rhythm (0, 60, 140, 210, 300, 380, 480ms) skipped when restored from history
const UNEVEN_STAGGER_MS = [0, 60, 140, 210, 300, 380, 480, 560];

function buildAgreementBars(summary: ThreadSummary): AgreementBarItem[] {
  const base = Math.max(20, Math.min(95, summary.agreement_level || 65));
  const tones: Array<'green' | 'blue' | 'pink'> = ['green', 'blue', 'pink'];
  return summary.agreement.slice(0, 3).map((text, idx) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    const label = clean.length > 34 ? `${clean.slice(0, 32).trim()}…` : clean;
    const pct = Math.max(32, Math.min(96, base + (idx === 0 ? 6 : idx === 1 ? -2 : -15)));
    return {
      label,
      pct,
      tone: tones[idx % tones.length],
    };
  });
}

export function SummaryFeed({
  summary,
  provider,
  resultLanguage = 'English',
  sourceText,
  sourceUrl,
  sourceLabel,
  sourceNote,
  isMature = false,
  images = [],
  videos = [],
  checkedActions = [],
  notes = '',
  onChangeNotes,
  bookmarks = [],
  onToggleBookmark,
  onSummarizeUrl,
  onSearchWeb,
  onGoToSearch,
  isLoading = false,
  isRestoredFromHistory = false,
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
  const reducedMotion = usePrefersReducedMotion();
  const [copiedAction, setCopiedAction] = useState<'copy' | 'share' | null>(null);
  const [questionInput, setQuestionInput] = useState('');
  const [isExcerptsOpen, setIsExcerptsOpen] = useState(false);
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  const [excerptsTab, setExcerptsTab] = useState<'search' | 'top'>('search');
  const [excerptQuery, setExcerptQuery] = useState('');
  const [activeHighlightWord, setActiveHighlightWord] = useState<string | null>(null);
  const [customHighlightInput, setCustomHighlightInput] = useState('');
  const [highlightAll, setHighlightAll] = useState(true);
  const [commentSortMode, setCommentSortMode] = useState<'top' | 'order'>('top');
  const [compactView, setCompactView] = useState(false);
  const [sentimentFilter, setSentimentFilter] = useState<'all' | Sentiment>('all');
  const [mentionSort, setMentionSort] = useState<'mentions' | 'name'>('mentions');
  const [failedImageUrls, setFailedImageUrls] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [expandedTile, setExpandedTile] = useState<ExpandableTileId | null>(null);
  const [showAllMap, setShowAllMap] = useState<Record<string, boolean>>({});
  const excerptsSectionRef = useRef<HTMLDivElement | null>(null);

  const labels = useMemo(() => getLocalizedLabels(resultLanguage), [resultLanguage]);
  const bcp47Lang = useMemo(() => getLanguageBcp47(resultLanguage), [resultLanguage]);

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
    setHighlightAll(true);
    setCommentSortMode('top');
    setSentimentFilter('all');
    setMentionSort('mentions');
    setExcerptsTab('search');
    setFailedImageUrls([]);
    setLightboxIndex(null);
    setExpandedTile(null);
    setShowAllMap({});
    setIsNotesOpen(Boolean(notes && notes.trim().length > 0));
    if (supportsSpeech) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup errors
      }
      setIsSpeaking(false);
    }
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

  useEffect(() => {
    if (!expandedTile) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpandedTile(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [expandedTile]);

  const visibleImages = images.filter((img) => !failedImageUrls.includes(img.url));
  const visibleVideos = videos.filter((vid) => Boolean(safeHttpUrl(vid.url)));
  const safeOriginalUrl = safeHttpUrl(sourceUrl);
  const extractedLinks = useMemo(
    () => extractHttpUrlsFromText(sourceText, 12, safeOriginalUrl),
    [sourceText, safeOriginalUrl],
  );
  const bookmarkedUrls = useMemo(() => new Set(bookmarks.map((b) => b.url)), [bookmarks]);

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
        summary.best_answer ? `${labels.bestAnswer}: ${summary.best_answer.summary}` : '',
      ].filter(Boolean);
      const utterance = new SpeechSynthesisUtterance(parts.join('. '));
      utterance.lang = bcp47Lang;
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
    const rawJson = formatSummaryJson(summary, provider, visibleImages, visibleVideos);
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

  const toggleShowAll = (key: string) => {
    setShowAllMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Loading skeleton matching exact 2-column center + 316px right rail, crossfading in 200ms
  if (isLoading) {
    const previewImages = streamedSource?.images ?? [];
    const previewVideoCount = streamedSource?.videos?.length ?? 0;
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="summary-skeleton"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          lang={bcp47Lang}
          aria-live="polite"
          aria-busy="true"
          className="space-y-5"
        >
          <div className="rounded-[20px] border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-[14px] font-medium">
            <span className="text-[#4646D8] dark:text-[#9696FF] font-semibold">
              {summarizeStage === 'fetching' ? labels.fetching : labels.summarizing}
            </span>
            {streamedSource && (
              <span className="font-mono tabular-nums text-[13px] text-[#4B5563] dark:text-[#8A8F98]">
                {streamedSource.source_label} · ~{streamedSource.estimated_comments} comments ·{' '}
                {streamedSource.char_count.toLocaleString('en-US')} chars
                {previewVideoCount > 0
                  ? ` · ${previewVideoCount} ${previewVideoCount === 1 ? 'video' : 'videos'}`
                  : ''}
              </span>
            )}
          </div>

          {previewImages.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {previewImages.slice(0, 3).map((img) => {
                const safeImg = safeHttpUrl(img.url);
                if (!safeImg) return null;
                return (
                  <div
                    key={img.url}
                    className="overflow-hidden rounded-[20px] border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] aspect-video"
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

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,7fr)_minmax(240px,3fr)] gap-7 items-start">
            <div className="space-y-5">
              <div className="space-y-3">
                <div className="skeleton-pulse h-4 w-52 rounded-full bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-9 w-4/5 rounded-xl bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-4 w-full rounded bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-4 w-5/6 rounded bg-[#E5E9EF] dark:bg-[#25252B]" />
              </div>
              <div className="rounded-3xl p-6 bg-[#2A1811] border border-white/[0.08] space-y-3">
                <div className="skeleton-pulse h-6 w-28 rounded-full bg-white/15" />
                <div className="skeleton-pulse h-8 w-4/5 rounded-lg bg-white/15" />
                <div className="skeleton-pulse h-4 w-2/3 rounded bg-white/10" />
              </div>
              <div className="pt-4 border-t border-[#E2E6EC] dark:border-white/[0.06] space-y-3">
                <div className="skeleton-pulse h-5 w-44 rounded bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-4 w-full rounded bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-4 w-5/6 rounded bg-[#E5E9EF] dark:bg-[#25252B]" />
              </div>
            </div>

            <div className="space-y-5">
              <div className="rounded-[24px] border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-5 space-y-4">
                <div className="skeleton-pulse h-5 w-28 rounded bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-12 w-24 rounded-lg bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-3 w-full rounded-full bg-[#E5E9EF] dark:bg-[#25252B]" />
              </div>
              <div className="rounded-[24px] border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-5 space-y-3">
                <div className="skeleton-pulse h-5 w-36 rounded bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-10 w-full rounded-xl bg-[#E5E9EF] dark:bg-[#25252B]" />
                <div className="skeleton-pulse h-10 w-full rounded-xl bg-[#E5E9EF] dark:bg-[#25252B]" />
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    );
  }

  if (!summary || !provider) {
    return (
      <div
        aria-live="polite"
        className="rounded-[24px] border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-6 sm:p-8"
      >
        <div className="max-w-[600px]">
          <h2 className="font-display text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] text-[#0F1419] dark:text-[#F2F2F3] text-balance">
            Turn 300 comments into a clear, verifiable answer
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-[#4B5563] dark:text-[#8A8F98]">
            Paste a long discussion or drop a link above to extract consensus, disagreements, clickable sources, and grounded quotes.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-5 border-t border-[#E2E6EC] dark:border-white/[0.06] pt-6">
          <div>
            <p className="text-[13px] font-mono tabular-nums text-[#5B5BF0] dark:text-[#9696FF] font-semibold">
              01
            </p>
            <p className="mt-0.5 font-display text-[15.5px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
              Consensus &amp; splits
            </p>
            <p className="mt-1 text-[14px] leading-relaxed text-[#4B5563] dark:text-[#8A8F98]">
              See the top verdict alongside the main two-sided disagreements in the thread.
            </p>
          </div>
          <div>
            <p className="text-[13px] font-mono tabular-nums text-[#5B5BF0] dark:text-[#9696FF] font-semibold">
              02
            </p>
            <p className="mt-0.5 font-display text-[15.5px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
              Verified quotes &amp; mentions
            </p>
            <p className="mt-1 text-[14px] leading-relaxed text-[#4B5563] dark:text-[#8A8F98]">
              Every quote is verified against the source and every mention count is checked by code.
            </p>
          </div>
          <div>
            <p className="text-[13px] font-mono tabular-nums text-[#5B5BF0] dark:text-[#9696FF] font-semibold">
              03
            </p>
            <p className="mt-0.5 font-display text-[15.5px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
              Follow-up Q&amp;A
            </p>
            <p className="mt-1 text-[14px] leading-relaxed text-[#4B5563] dark:text-[#8A8F98]">
              Ask follow-up questions grounded strictly in the original thread comments.
            </p>
          </div>
        </div>

        {(onLoadSample || onGoToSearch) && (
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {onLoadSample && (
              <button
                type="button"
                onClick={onLoadSample}
                className="min-h-[42px] px-4 rounded-full text-[14px] font-semibold border border-[#D4DBE2] dark:border-white/[0.1] bg-[#FFFFFF] dark:bg-[#141416] text-[#0F1419] dark:text-[#F2F2F3] hover:border-[#5B5BF0]/60 active:scale-[0.98] inline-flex items-center gap-2 transition-[border-color,transform] duration-150 whitespace-nowrap"
              >
                <FileText className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]" aria-hidden="true" />
                <span>Try sample thread</span>
              </button>
            )}
            {onGoToSearch && (
              <button
                type="button"
                onClick={onGoToSearch}
                className="min-h-[42px] px-4 rounded-full text-[14px] font-semibold bg-[#0F1419] dark:bg-[#F2F2F3] text-white dark:text-[#0B0B0D] hover:opacity-90 active:scale-[0.98] inline-flex items-center gap-2 transition-[opacity,transform] duration-150 whitespace-nowrap"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>Search threads</span>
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

  const shouldChoreograph = !isRestoredFromHistory && !reducedMotion;
  const staggerStyle = (index: number): CSSProperties =>
    shouldChoreograph
      ? ({ '--stagger-ms': `${UNEVEN_STAGGER_MS[index] ?? index * 70}ms` } as CSSProperties)
      : {};
  const revealClass = shouldChoreograph ? 'tw-section-reveal' : '';

  const readingProseClass = compactView
    ? 'font-reading text-[16.5px] leading-[1.6]'
    : 'font-reading text-[18px] leading-[1.65]';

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

  const sortedMentions = summary.mentioned_items
    .slice()
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const filteredMentions = summary.mentioned_items
    .filter((item) => sentimentFilter === 'all' || item.sentiment === sentimentFilter)
    .slice()
    .sort((a, b) =>
      mentionSort === 'name'
        ? a.name.localeCompare(b.name)
        : b.count - a.count || a.name.localeCompare(b.name),
    );

  const visualCat = inferVisualThreadCategory(
    summary.thread_type,
    summary.title,
    summary.tldr,
  );
  const catMeta = VISUAL_CATEGORY_META[visualCat];

  const topicGoogleUrl = buildGoogleSearchUrl(summary.title);
  const isOriginalBookmarked = safeOriginalUrl ? bookmarkedUrls.has(safeOriginalUrl) : false;

  const activeLightboxImage =
    lightboxIndex !== null ? visibleImages[lightboxIndex] ?? null : null;
  const safeLightboxUrl = activeLightboxImage ? safeHttpUrl(activeLightboxImage.url) : null;

  const summaryRenderKey = `${summary.title}::${provider}::${summary.estimated_comments}::${bcp47Lang}`;

  const visibleAgreements = summary.agreement.slice(
    0,
    showAllMap.agreement ? summary.agreement.length : 7,
  );
  const visibleDisagreements = summary.disagreements.slice(
    0,
    showAllMap.disagreements ? summary.disagreements.length : 4,
  );
  const visibleComparisons = comparisons.slice(
    0,
    showAllMap.comparison ? comparisons.length : 4,
  );
  const visibleCompMentions = filteredMentions.slice(
    0,
    showAllMap.comparison ? filteredMentions.length : 6,
  );
  const visibleMentions = sortedMentions.slice(
    0,
    showAllMap.mentioned ? sortedMentions.length : 4,
  );
  const visibleQuotes = summary.key_quotes.slice(
    0,
    showAllMap.quotes ? summary.key_quotes.length : 6,
  );
  const visibleCaveats = summary.caveats.slice(
    0,
    showAllMap.caveats ? summary.caveats.length : 5,
  );
  const visibleLinks = extractedLinks.slice(
    0,
    showAllMap.source ? extractedLinks.length : 3,
  );

  const displayComments =
    commentSortMode === 'top' && scoredComments.length > 0
      ? sortCommentsByTopScore(parsedComments)
      : parsedComments;
  const visibleComments = displayComments.slice(
    0,
    showAllMap.comments ? displayComments.length : 6,
  );

  const agreementBars = buildAgreementBars(summary);
  const sourceDomainText = safeOriginalUrl
    ? sourceLabel || formatDisplayDomain(safeOriginalUrl)
    : 'Pasted text';

  const renderSourceAttribution = () =>
    safeOriginalUrl ? (
      <a
        href={safeOriginalUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-medium text-[#4646D8] dark:text-[#9696FF] hover:underline underline-offset-2"
      >
        <span>{sourceDomainText}</span>
        <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
      </a>
    ) : (
      <span>{sourceDomainText}</span>
    );

  const renderDisagreementList = (items: typeof summary.disagreements) => (
    <div className="space-y-5">
      {items.map((item, idx) => (
        <div key={idx} className="group space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15.5px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
              <LinkifiedText text={item.topic} terms={activeTerms} />
            </h3>
            <HoverGoogleSearchButton
              query={`${summary.title} ${item.topic}`}
              label={item.topic}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch sm:items-center gap-3">
            <div className="border-l-2 border-[#2563EB] dark:border-[#5B8CFF] pl-3.5 py-1 text-[15px] leading-relaxed text-[#1F2937] dark:text-[#C9CED6]">
              <LinkifiedText text={item.sides[0]} terms={activeTerms} />
            </div>
            <span className="mx-auto text-[12px] font-semibold uppercase tracking-wide text-[#4B5563] dark:text-[#8A8F98] shrink-0">
              vs
            </span>
            <div className="border-l-2 border-[#D97706] dark:border-[#F5B13D] pl-3.5 py-1 text-[15px] leading-relaxed text-[#1F2937] dark:text-[#C9CED6]">
              <LinkifiedText text={item.sides[1]} terms={activeTerms} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );

  const renderComparisonBody = (
    compRows: typeof comparisons,
    mentionCards: typeof filteredMentions,
  ) => (
    <div className="space-y-4">
      {compRows.length > 0 && (
        <div className="divide-y divide-[#E2E6EC] dark:divide-white/[0.06]">
          {compRows.map((row, rIdx) => (
            <div key={rIdx} className="py-3.5 first:pt-0 last:pb-0">
              <h3 className="text-[15px] font-semibold text-[#0F1419] dark:text-[#F2F2F3] mb-2">
                <LinkifiedText text={row.aspect} terms={activeTerms} />
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {row.options.map((opt, oIdx) => (
                  <div key={oIdx} className="group min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[14.5px] font-semibold text-[#0F1419] dark:text-[#F2F2F3] break-words">
                        <LinkifiedText text={opt.name} terms={activeTerms} />
                      </p>
                      <HoverGoogleSearchButton query={opt.name} label={opt.name} />
                    </div>
                    <p className="mt-1 text-[14.5px] leading-relaxed text-[#374151] dark:text-[#C9CED6]">
                      <LinkifiedText text={opt.detail} terms={activeTerms} />
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {compRows.length === 0 && summary.mentioned_items.length >= 2 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {availableSentiments.length >= 2 ? (
              <div
                role="group"
                aria-label="Filter comparison by sentiment"
                className="inline-flex flex-wrap rounded-full p-0.5 border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F]"
              >
                <button
                  type="button"
                  onClick={() => setSentimentFilter('all')}
                  aria-pressed={sentimentFilter === 'all'}
                  className={`min-h-[30px] px-3 rounded-full text-[12.5px] font-medium transition-colors duration-150 ${
                    sentimentFilter === 'all'
                      ? 'bg-[#5B5BF0] text-white'
                      : 'text-[#4B5563] dark:text-[#8A8F98] hover:text-[#0F1419] dark:hover:text-[#F2F2F3]'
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
                    className={`min-h-[30px] px-3 rounded-full text-[12.5px] font-medium capitalize transition-colors duration-150 ${
                      sentimentFilter === s
                        ? 'bg-[#5B5BF0] text-white'
                        : 'text-[#4B5563] dark:text-[#8A8F98] hover:text-[#0F1419] dark:hover:text-[#F2F2F3]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() =>
                setMentionSort((prev) => (prev === 'mentions' ? 'name' : 'mentions'))
              }
              className="min-h-[30px] px-3 rounded-full text-[12.5px] font-medium border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[#374151] dark:text-[#C9CED6] inline-flex items-center gap-1.5"
            >
              <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{mentionSort === 'mentions' ? 'Sort: mentions' : 'Sort: name'}</span>
            </button>
          </div>

          <div className="divide-y divide-[#E2E6EC] dark:divide-white/[0.06]">
            {mentionCards.map((item) => {
              const isSelected = selectedMention === item.name;
              const iconColor = mentionColorMap.get(item.name) ?? '#5B5BF0';
              return (
                <div
                  key={item.name}
                  className={`group py-3 transition-colors duration-150 ${
                    isSelected ? 'bg-[#5B5BF0]/[0.06] -mx-2 px-2 rounded-xl' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: iconColor }}
                        className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-white text-[12px] font-semibold"
                      >
                        {item.name.charAt(0).toUpperCase()}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectMention(isSelected ? null : item.name)}
                        aria-pressed={isSelected}
                        className="text-left text-[15px] font-semibold text-[#0F1419] dark:text-[#F2F2F3] hover:text-[#5B5BF0] dark:hover:text-[#9696FF] break-words min-w-0"
                      >
                        <LinkifiedText text={item.name} terms={activeTerms} />
                      </button>
                      <span className="text-[12.5px] text-[#4B5563] dark:text-[#8A8F98] tabular-nums">
                        · {formatMentionCount(item.count)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <HoverGoogleSearchButton query={item.name} label={item.name} />
                      <SentimentBadge sentiment={item.sentiment} compact />
                    </div>
                  </div>
                  <p className="mt-1.5 pl-8 text-[14.5px] leading-relaxed text-[#374151] dark:text-[#C9CED6] break-words">
                    <LinkifiedText text={item.note} terms={activeTerms} />
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  const renderQuotesList = (quotes: string[], closeOnVerify = false) =>
    quotes.length > 0 ? (
      <div className="flex flex-col gap-5 max-w-[72ch]">
        {quotes.map((quote, idx) => {
          const attribution = findCommentAttribution(quote, parsedComments);
          return (
            <blockquote
              key={idx}
              className="group border-l-2 border-[#7C3AED]/45 dark:border-[#C4B5FD]/35 pl-4 flex flex-col gap-1.5"
            >
              <p className={`italic ${readingProseClass} text-[#1F2937] dark:text-[#E5E7EB]`}>
                “
                <span
                  className={`quote-highlight ${
                    shouldChoreograph ? 'tw-quote-swipe' : ''
                  }`}
                >
                  <LinkifiedText text={quote} terms={activeTerms} />
                </span>
                ”
              </p>
              <div
                data-no-print="true"
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#4B5563] dark:text-[#9CA3AF]"
              >
                <span className="font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
                  {attribution?.author ?? 'Thread commenter'}
                </span>
                {attribution?.score !== null && attribution?.score !== undefined && (
                  <span className="tabular-nums font-mono text-[12.5px]">
                    · {attribution.score > 0 ? `+${attribution.score}` : attribution.score} pts
                  </span>
                )}
                <span>· Source: {renderSourceAttribution()}</span>
                {sourceText.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (closeOnVerify) setExpandedTile(null);
                      handleVerifyQuote(quote);
                    }}
                    className="font-medium text-[#2563EB] dark:text-[#5B8CFF] hover:underline underline-offset-2 ml-1"
                  >
                    Verify in thread
                  </button>
                )}
                <HoverGoogleSearchButton
                  query={quote}
                  label={`quote: ${quote.slice(0, 40)}`}
                />
              </div>
            </blockquote>
          );
        })}
      </div>
    ) : (
      <p className="text-[15px] text-[#4B5563] dark:text-[#8A8F98]">
        No verbatim quotes verified from the thread text.
      </p>
    );

  const renderExpandModal = (): ReactNode => {
    if (!expandedTile) return null;

    let modalTitle = '';
    let modalBody: ReactNode = null;

    switch (expandedTile) {
      case 'best_answer':
        modalTitle = labels.bestAnswer;
        modalBody = (
          <BestAnswerGradientCard
            badgeLabel={labels.bestAnswer}
            rightCaption="Top consensus pick"
            headline={
              summary.best_answer?.summary ??
              'No single consensus verdict emerged across replies.'
            }
            why={summary.best_answer?.why}
            reducedMotion={reducedMotion}
          />
        );
        break;
      case 'agreement':
        modalTitle = labels.agreement;
        modalBody = (
          <ul className={`${readingProseClass} text-[#1F2937] dark:text-[#C9CED6] space-y-3 pl-5 list-disc`}>
            {summary.agreement.map((pt, idx) => (
              <li key={idx}>
                <LinkifiedText text={pt} terms={activeTerms} />
              </li>
            ))}
          </ul>
        );
        break;
      case 'disagreements':
        modalTitle = labels.disagreements;
        modalBody = renderDisagreementList(summary.disagreements);
        break;
      case 'comparison':
        modalTitle = labels.comparison;
        modalBody = renderComparisonBody(comparisons, filteredMentions);
        break;
      case 'mentioned':
        modalTitle = labels.mentionedInThread;
        modalBody = (
          <MentionedInThreadTile
            heading={labels.mentionedInThread}
            items={sortedMentions}
            selectedMention={selectedMention}
            onSelectMention={(n) => {
              setExpandedTile(null);
              onSelectMention(n);
            }}
            active
            animateStagger={false}
            reducedMotion
            showSearchHover
          />
        );
        break;
      case 'quotes':
        modalTitle = labels.keyQuotes;
        modalBody = renderQuotesList(summary.key_quotes, true);
        break;
      case 'caveats':
        modalTitle = labels.caveats;
        modalBody = (
          <ul className="text-[15px] leading-relaxed text-[#1F2937] dark:text-[#C9CED6] space-y-2.5 pl-5 list-disc">
            {summary.caveats.map((cav, idx) => (
              <li key={idx}>
                <LinkifiedText text={cav} terms={activeTerms} />
              </li>
            ))}
          </ul>
        );
        break;
      case 'stats':
        modalTitle = 'Thread stats';
        modalBody = (
          <ThreadStatsDotTile
            commentsAnalyzed={summary.estimated_comments}
            disagreementsCount={summary.disagreements.length}
            providerLabel={provider}
            readingTimeSaved={readingTimeSaved}
            sourceUrl={safeOriginalUrl}
            sourceLabel={sourceLabel}
            active
            reducedMotion
          />
        );
        break;
    }

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={modalTitle}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-xs"
      >
        <button
          type="button"
          aria-label="Close expanded tile backdrop"
          onClick={() => setExpandedTile(null)}
          className="fixed inset-0 cursor-default"
        />
        <div
          lang={bcp47Lang}
          className="relative z-10 w-full max-w-3xl max-h-[88vh] rounded-[28px] border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] text-[#0F1419] dark:text-[#F2F2F3] p-6 sm:p-8 flex flex-col shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3 mb-5 shrink-0">
            <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em]">
              {modalTitle}
            </h2>
            <button
              type="button"
              onClick={() => setExpandedTile(null)}
              aria-label="Close modal"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#4B5563] dark:text-[#8A8F98] hover:bg-black/5 dark:hover:bg-white/[0.08]"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <div className="overflow-y-auto pr-1 flex-1">{modalBody}</div>
        </div>
      </div>
    );
  };

  return (
    <motion.div
      key={summaryRenderKey}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: shouldChoreograph ? 0.2 : 0.08, ease: [0.22, 1, 0.36, 1] }}
      lang={bcp47Lang}
      aria-live="polite"
      className="space-y-5"
    >
      {summary.language_fallback_note && (
        <div
          role="status"
          className="rounded-2xl border border-[#F5B13D]/35 bg-[#F5B13D]/10 px-4 py-3 text-[14px] font-medium text-[#9A5200] dark:text-[#F5B13D] flex items-center gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{summary.language_fallback_note}</span>
        </div>
      )}

      {/* 2-Column 70% Reading Text / 30% Bento Tiles split */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,7fr)_minmax(240px,3fr)] gap-7 items-start">
        {/* CENTER COLUMN (70%): Text-first reading column */}
        <main className="flex flex-col min-w-0 px-0.5 lg:px-1">
          {/* Meta row with explicit Source & Comment Count */}
          <div
            style={staggerStyle(0)}
            className={`${revealClass} flex flex-wrap items-center justify-between gap-2 pb-3`}
          >
            <div className="flex items-start gap-2 text-[13px] leading-snug text-[#4B5563] dark:text-[#9CA3AF]">
              <span
                aria-hidden="true"
                className={`w-6 h-6 rounded-full inline-flex items-center justify-center font-semibold text-[11.5px] shrink-0 ${catMeta.chipClass}`}
              >
                {summary.thread_type.charAt(0).toUpperCase()}
              </span>
              <span className="pt-0.5">
                <strong className="font-medium text-[#0F1419] dark:text-[#F2F2F3] capitalize">
                  {summary.thread_type}
                </strong>{' '}
                · Source: {renderSourceAttribution()} · answered by {provider} ·{' '}
                {summary.estimated_comments} comments
              </span>
            </div>

            <div data-no-print="true" className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCompactView((prev) => !prev)}
                aria-pressed={compactView}
                className="min-h-[30px] px-2.5 rounded-full text-[12.5px] font-medium border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[#374151] dark:text-[#C9CED6] hover:border-[#5B5BF0] inline-flex items-center gap-1"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{compactView ? 'Compact' : 'Standard'}</span>
              </button>
            </div>
          </div>

          {/* Title + Muted Archive Note / Mature Notice + Prominent Highlight Bar + TL;DR */}
          <div style={staggerStyle(0)} className={revealClass}>
            <h1 className="font-display text-[28px] sm:text-[32px] font-bold tracking-[-0.025em] leading-[1.15] text-[#0F1419] dark:text-[#F2F2F3] pb-2 text-balance">
              <LinkifiedText text={summary.title} terms={activeTerms} />
            </h1>
            {(sourceNote ||
              isMature ||
              summary.content_note === 'mature' ||
              summary.content_note === 'disturbing') && (
              <div className="pb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                {sourceNote && (
                  <p
                    data-testid="source-note"
                    className="text-[#4B5563] dark:text-[#9CA3AF]"
                  >
                    {sourceNote}
                  </p>
                )}
                {(isMature ||
                  summary.content_note === 'mature' ||
                  summary.content_note === 'disturbing') && (
                  <span
                    data-testid="mature-content-label"
                    className="inline-flex items-center gap-1.5 font-medium text-[#9A5200] dark:text-[#F5B13D]"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Contains mature language or themes</span>
                  </span>
                )}
              </div>
            )}

            {/* Prominent Top Highlight Bar */}
            <div
              data-no-print="true"
              aria-label="Highlight keywords"
              className="mb-4 py-2.5 px-3.5 rounded-2xl border border-[#E2E6EC] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F]/80 flex flex-wrap items-center gap-1.5"
            >
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0F1419] dark:text-[#F2F2F3] mr-1">
                <Highlighter className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5B13D]" aria-hidden="true" />
                <span>Highlights</span>
              </span>

              {highlightedWords.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setHighlightAll((prev) => !prev);
                    setActiveHighlightWord(null);
                  }}
                  aria-pressed={highlightAll}
                  className={`min-h-[28px] px-2.5 rounded-full border text-[12px] font-medium transition-colors duration-150 ${
                    highlightAll
                      ? 'bg-[#F5B13D]/25 border-[#D97706]/50 text-[#92400E] dark:text-[#FEF08A]'
                      : 'border-[#DCE2E7] dark:border-white/[0.1] text-[#374151] dark:text-[#C9CED6] hover:border-[#5B5BF0]'
                  }`}
                >
                  {highlightAll ? 'All active' : 'Show all'}
                </button>
              )}

              {highlightedWords.map((word) => {
                const isSelected = !highlightAll && activeHighlightWord === word;
                return (
                  <button
                    key={word}
                    type="button"
                    onClick={() => {
                      setHighlightAll(false);
                      setActiveHighlightWord((prev) => (prev === word ? null : word));
                    }}
                    aria-pressed={isSelected || highlightAll}
                    className={`min-h-[28px] px-2.5 rounded-full border text-[12px] font-medium transition-colors duration-150 ${
                      isSelected || highlightAll
                        ? 'bg-[#FEF08A]/70 dark:bg-[#F5B13D]/20 border-[#EAB308]/50 dark:border-[#F5B13D]/40 text-[#111827] dark:text-[#FEF08A]'
                        : 'bg-[#FFFFFF] dark:bg-[#141416] border-[#DCE2E7] dark:border-white/[0.08] text-[#374151] dark:text-[#C9CED6]'
                    }`}
                  >
                    {word}
                  </button>
                );
              })}

              <input
                type="text"
                value={customHighlightInput}
                onChange={(e) => setCustomHighlightInput(e.target.value)}
                placeholder="+ highlight word"
                aria-label="Highlight custom word in summary and comments"
                className="min-h-[28px] w-36 px-2.5 rounded-full text-[12px] border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] text-[#0F1419] dark:text-[#F2F2F3] placeholder:text-[#6B7280] dark:placeholder:text-[#8A8F98] focus:border-[#5B5BF0] focus:outline-none"
              />
            </div>

            <p className={`${readingProseClass} text-[#1F2937] dark:text-[#D1D5DB] max-w-[72ch] pb-6 text-pretty`}>
              <LinkifiedText text={summary.tldr} terms={activeTerms} />
            </p>
          </div>

          {/* Best Answer hero card (the SINGLE gradient card) */}
          {summary.best_answer && (
            <section
              id="section-best-answer"
              aria-label={labels.bestAnswer}
              style={staggerStyle(1)}
              className={`${revealClass} pb-7`}
            >
              <BestAnswerGradientCard
                badgeLabel={labels.bestAnswer}
                rightCaption="Top consensus pick"
                headline={
                  <LinkifiedText text={summary.best_answer.summary} terms={[]} />
                }
                why={
                  summary.best_answer.why ? (
                    <LinkifiedText text={summary.best_answer.why} terms={[]} />
                  ) : undefined
                }
                animateSpring={shouldChoreograph}
                reducedMotion={reducedMotion || isRestoredFromHistory}
                bcp47Lang={bcp47Lang}
                headerAction={
                  <ExpandTileButton
                    title={labels.bestAnswer}
                    onClick={() => setExpandedTile('best_answer')}
                    toneClass="text-white/80 hover:text-white hover:bg-white/15"
                  />
                }
                footerLeft={
                  <span>
                    {summary.agreement_level}% thread agreement · {provider}
                  </span>
                }
                footerRight={
                  safeOriginalUrl ? (
                    <a
                      href={safeOriginalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-white hover:underline underline-offset-2"
                    >
                      <span>Open original thread</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  ) : undefined
                }
              />
            </section>
          )}

          {/* What people agree on */}
          <section
            id="section-agreement"
            aria-labelledby="heading-agreement"
            style={staggerStyle(2)}
            className={`${revealClass} py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] flex flex-col gap-3.5`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#16A34A]/14 dark:bg-[#3DDC84]/18 text-[#127A38] dark:text-[#3DDC84] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                </span>
                <h2
                  id="heading-agreement"
                  className="font-display text-[18px] font-bold text-[#0F1419] dark:text-[#F2F2F3]"
                >
                  {labels.agreement}
                </h2>
              </div>
              <ExpandTileButton
                title={labels.agreement}
                onClick={() => setExpandedTile('agreement')}
              />
            </div>

            {visibleAgreements.length > 0 ? (
              <ul className={`${readingProseClass} text-[#1F2937] dark:text-[#C9CED6] max-w-[70ch] flex flex-col gap-2.5 pl-5 list-disc`}>
                {visibleAgreements.map((point, idx) => (
                  <li key={idx}>
                    <LinkifiedText text={point} terms={activeTerms} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[15px] text-[#4B5563] dark:text-[#8A8F98]">
                No strong points of agreement were repeated across comments.
              </p>
            )}

            <ShowMoreButton
              expanded={Boolean(showAllMap.agreement)}
              hiddenCount={summary.agreement.length - 7}
              onToggle={() => toggleShowAll('agreement')}
            />
          </section>

          {/* Where they disagree */}
          <section
            id="section-disagreements"
            aria-labelledby="heading-disagreements"
            style={staggerStyle(3)}
            className={`${revealClass} py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] flex flex-col gap-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#D97706]/14 dark:bg-[#F5B13D]/18 text-[#9A5200] dark:text-[#F5B13D] flex items-center justify-center shrink-0">
                  <Scale className="w-4 h-4" aria-hidden="true" />
                </span>
                <h2
                  id="heading-disagreements"
                  className="font-display text-[18px] font-bold text-[#0F1419] dark:text-[#F2F2F3]"
                >
                  {labels.disagreements}
                </h2>
              </div>
              <ExpandTileButton
                title={labels.disagreements}
                onClick={() => setExpandedTile('disagreements')}
              />
            </div>

            {visibleDisagreements.length > 0 ? (
              renderDisagreementList(visibleDisagreements)
            ) : (
              <p className="text-[15px] text-[#4B5563] dark:text-[#8A8F98]">
                No major disagreements surfaced in this thread.
              </p>
            )}

            <ShowMoreButton
              expanded={Boolean(showAllMap.disagreements)}
              hiddenCount={summary.disagreements.length - 4}
              onToggle={() => toggleShowAll('disagreements')}
            />
          </section>

          {/* Comparison (when comparison rows or >=2 mentions exist) */}
          {(comparisons.length > 0 || summary.mentioned_items.length >= 2) && (
            <section
              id="section-comparison"
              aria-labelledby="heading-comparison"
              style={staggerStyle(4)}
              className={`${revealClass} py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] flex flex-col gap-4`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-[#2563EB]/14 dark:bg-[#5B8CFF]/18 text-[#1D4ED8] dark:text-[#5B8CFF] flex items-center justify-center shrink-0">
                    <Columns2 className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <h2
                    id="heading-comparison"
                    className="font-display text-[18px] font-bold text-[#0F1419] dark:text-[#F2F2F3]"
                  >
                    {labels.comparison}
                  </h2>
                </div>
                <ExpandTileButton
                  title={labels.comparison}
                  onClick={() => setExpandedTile('comparison')}
                />
              </div>

              {renderComparisonBody(visibleComparisons, visibleCompMentions)}

              <ShowMoreButton
                expanded={Boolean(showAllMap.comparison)}
                hiddenCount={
                  comparisons.length > 0
                    ? comparisons.length - 4
                    : filteredMentions.length - 6
                }
                onToggle={() => toggleShowAll('comparison')}
              />
            </section>
          )}

          {/* Key quotes */}
          <section
            id="section-quotes"
            aria-labelledby="heading-quotes"
            style={staggerStyle(5)}
            className={`${revealClass} py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] flex flex-col gap-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#7C3AED]/14 dark:bg-[#7C3AED]/20 text-[#6D28D9] dark:text-[#C4B5FD] flex items-center justify-center shrink-0">
                  <Quote className="w-4 h-4" aria-hidden="true" />
                </span>
                <h2
                  id="heading-quotes"
                  className="font-display text-[18px] font-bold text-[#0F1419] dark:text-[#F2F2F3]"
                >
                  {labels.keyQuotes}
                </h2>
              </div>
              <ExpandTileButton
                title={labels.keyQuotes}
                onClick={() => setExpandedTile('quotes')}
              />
            </div>

            {renderQuotesList(visibleQuotes)}

            <ShowMoreButton
              expanded={Boolean(showAllMap.quotes)}
              hiddenCount={summary.key_quotes.length - 6}
              onToggle={() => toggleShowAll('quotes')}
            />
          </section>

          {/* Thread Comments (Always visible prose with Who Commented & Source) */}
          {parsedComments.length > 0 && (
            <section
              id="section-comments"
              aria-labelledby="heading-comments"
              style={staggerStyle(6)}
              className={`${revealClass} py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] flex flex-col gap-4`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-[#5B5BF0]/14 dark:bg-[#9696FF]/18 text-[#4646D8] dark:text-[#9696FF] flex items-center justify-center shrink-0">
                    <MessageSquare className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <h2
                    id="heading-comments"
                    className="font-display text-[18px] font-bold text-[#0F1419] dark:text-[#F2F2F3]"
                  >
                    Thread comments ({displayComments.length})
                  </h2>
                </div>

                {scoredComments.length >= 2 && (
                  <div
                    role="group"
                    aria-label="Sort thread comments"
                    className="inline-flex rounded-full p-0.5 border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F]"
                  >
                    <button
                      type="button"
                      onClick={() => setCommentSortMode('top')}
                      aria-pressed={commentSortMode === 'top'}
                      className={`min-h-[28px] px-2.5 rounded-full text-[12px] font-medium ${
                        commentSortMode === 'top'
                          ? 'bg-[#5B5BF0] text-white'
                          : 'text-[#4B5563] dark:text-[#8A8F98]'
                      }`}
                    >
                      Top voted
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommentSortMode('order')}
                      aria-pressed={commentSortMode === 'order'}
                      className={`min-h-[28px] px-2.5 rounded-full text-[12px] font-medium ${
                        commentSortMode === 'order'
                          ? 'bg-[#5B5BF0] text-white'
                          : 'text-[#4B5563] dark:text-[#8A8F98]'
                      }`}
                    >
                      Thread order
                    </button>
                  </div>
                )}
              </div>

              <div className="divide-y divide-[#E2E6EC] dark:divide-white/[0.06] max-w-[72ch]">
                {visibleComments.map((comment) => (
                  <article
                    key={comment.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col gap-1.5"
                    style={
                      comment.depth > 0
                        ? { paddingLeft: `${Math.min(comment.depth, 2) * 14}px` }
                        : undefined
                    }
                  >
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
                      <span className="font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
                        {comment.author ?? 'Thread commenter'}
                      </span>
                      {comment.score !== null && (
                        <span className="font-mono tabular-nums text-[12px] font-medium text-[#5B5BF0] dark:text-[#9696FF]">
                          {comment.score > 0 ? `+${comment.score}` : comment.score} pts
                        </span>
                      )}
                      {comment.timestamp && <span>· {comment.timestamp}</span>}
                      <span>· Source: {renderSourceAttribution()}</span>
                    </div>
                    <p className={`${readingProseClass} text-[#1F2937] dark:text-[#D1D5DB] break-words`}>
                      <LinkifiedText text={comment.text} terms={activeTerms} />
                    </p>
                  </article>
                ))}
              </div>

              <ShowMoreButton
                expanded={Boolean(showAllMap.comments)}
                hiddenCount={displayComments.length - 6}
                onToggle={() => toggleShowAll('comments')}
              />
            </section>
          )}

          {/* Caveats */}
          <section
            id="section-caveats"
            aria-labelledby="heading-caveats"
            style={staggerStyle(6)}
            className={`${revealClass} py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] flex flex-col gap-3`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#E11D48]/14 dark:bg-[#FF5C7A]/18 text-[#BE123C] dark:text-[#FF5C7A] flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                </span>
                <h2
                  id="heading-caveats"
                  className="font-display text-[18px] font-bold text-[#0F1419] dark:text-[#F2F2F3]"
                >
                  {labels.caveats}
                </h2>
              </div>
              <ExpandTileButton
                title={labels.caveats}
                onClick={() => setExpandedTile('caveats')}
              />
            </div>

            {visibleCaveats.length > 0 ? (
              <ul className="text-[15px] leading-relaxed text-[#1F2937] dark:text-[#C9CED6] flex flex-col gap-2 pl-5 list-disc max-w-[70ch]">
                {visibleCaveats.map((caveat, idx) => (
                  <li key={idx}>
                    <LinkifiedText text={caveat} terms={activeTerms} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[15px] text-[#4B5563] dark:text-[#8A8F98]">
                No major caveats or missing context were flagged.
              </p>
            )}

            <ShowMoreButton
              expanded={Boolean(showAllMap.caveats)}
              hiddenCount={summary.caveats.length - 5}
              onToggle={() => toggleShowAll('caveats')}
            />
          </section>

          {/* Muted utility & export action row */}
          <div
            data-no-print="true"
            className="py-4 border-t border-[#E2E6EC] dark:border-white/[0.06] flex flex-wrap items-center gap-3.5 text-[13.5px] font-medium text-[#4B5563] dark:text-[#8A8F98]"
          >
            <button
              type="button"
              onClick={() => handleCopy('copy')}
              className="inline-flex items-center gap-1.5 hover:text-[#0F1419] dark:hover:text-[#F2F2F3] transition-colors duration-150"
            >
              {copiedAction === 'copy' ? (
                <>
                  <Check className="w-4 h-4 text-[#16A34A] dark:text-[#3DDC84]" aria-hidden="true" />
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
              className="inline-flex items-center gap-1.5 hover:text-[#0F1419] dark:hover:text-[#F2F2F3] transition-colors duration-150"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download .md</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 hover:text-[#0F1419] dark:hover:text-[#F2F2F3] transition-colors duration-150"
            >
              <FileJson className="w-4 h-4" aria-hidden="true" />
              <span>.json</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 hover:text-[#0F1419] dark:hover:text-[#F2F2F3] transition-colors duration-150"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => handleCopy('share')}
              className="inline-flex items-center gap-1.5 hover:text-[#0F1419] dark:hover:text-[#F2F2F3] transition-colors duration-150"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span>{copiedAction === 'share' ? 'Ready' : 'Share'}</span>
            </button>
            {supportsSpeech && (
              <button
                type="button"
                onClick={handleToggleSpeech}
                aria-pressed={isSpeaking}
                className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${
                  isSpeaking
                    ? 'text-[#5B5BF0] dark:text-[#9696FF] font-semibold'
                    : 'hover:text-[#0F1419] dark:hover:text-[#F2F2F3]'
                }`}
              >
                {isSpeaking ? (
                  <VolumeX className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isSpeaking ? 'Stop' : 'Listen'}</span>
              </button>
            )}
            {onChangeNotes && (
              <button
                type="button"
                onClick={() => setIsNotesOpen((prev) => !prev)}
                aria-expanded={isNotesOpen}
                className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${
                  isNotesOpen || notes.trim().length > 0
                    ? 'text-[#5B5BF0] dark:text-[#9696FF] font-semibold'
                    : 'hover:text-[#0F1419] dark:hover:text-[#F2F2F3]'
                }`}
              >
                <NotebookPen className="w-4 h-4" aria-hidden="true" />
                <span>Notes{notes.trim().length > 0 ? ' •' : ''}</span>
              </button>
            )}
            {sourceText.trim().length > 0 && (
              <button
                type="button"
                onClick={handleToggleExcerpts}
                aria-expanded={isExcerptsOpen}
                className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${
                  isExcerptsOpen
                    ? 'text-[#5B5BF0] dark:text-[#9696FF] font-semibold'
                    : 'hover:text-[#0F1419] dark:hover:text-[#F2F2F3]'
                }`}
              >
                <FileSearch className="w-4 h-4" aria-hidden="true" />
                <span>Excerpts</span>
              </button>
            )}
          </div>

          {/* Ask something about this thread */}
          <section
            data-no-print="true"
            aria-labelledby="bento-ask-heading"
            style={staggerStyle(7)}
            className={`${revealClass} py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] flex flex-col gap-4`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare
                  className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]"
                  aria-hidden="true"
                />
                <h2
                  id="bento-ask-heading"
                  className="font-display text-[17px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]"
                >
                  Ask something about this thread
                </h2>
              </div>
              {followUps.length > 0 && (
                <button
                  type="button"
                  onClick={onClearFollowUps}
                  className="text-[13px] font-medium text-[#4B5563] dark:text-[#8A8F98] hover:text-[#BE123C] dark:hover:text-[#FF5C7A] inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {suggestedQuestions.length > 0 && (
              <div
                aria-label="Suggested follow-up questions"
                className="flex flex-wrap gap-2"
              >
                {suggestedQuestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    disabled={isFollowUpLoading}
                    onClick={() => onAskFollowUp(suggestion)}
                    className="min-h-[34px] px-3.5 py-1 rounded-full text-[13px] font-medium text-left border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[#374151] dark:text-[#C9CED6] hover:border-[#5B5BF0] hover:text-[#0F1419] dark:hover:text-[#F2F2F3] active:scale-[0.98] disabled:opacity-50 transition-[border-color,color,transform] duration-150"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={handleFollowUpSubmit}
              className="flex items-center gap-2 rounded-full border border-[#DCE2E7] dark:border-white/[0.1] bg-[#F8F9FB] dark:bg-[#1B1B1F] px-4 py-2"
            >
              <label htmlFor="followup-input" className="sr-only">
                Ask something about this thread
              </label>
              <input
                id="followup-input"
                type="text"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                placeholder={`Ask a follow-up grounded in this thread (${resultLanguage})…`}
                className="w-full min-w-0 bg-transparent border-0 p-0 text-[14.5px] text-[#0F1419] dark:text-[#F2F2F3] placeholder:text-[#6B7280] dark:placeholder:text-[#8A8F98] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isFollowUpLoading || !questionInput.trim()}
                aria-label="Send follow-up question"
                className="w-8 h-8 rounded-full bg-[#0F1419] text-white dark:bg-[#F2F2F3] dark:text-[#0B0B0D] disabled:opacity-45 flex items-center justify-center shrink-0 hover:opacity-90 active:scale-[0.98] transition-[opacity,transform] duration-150"
              >
                <ArrowUp className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>

            {isFollowUpLoading && (
              <div className="space-y-2 rounded-2xl border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-4">
                <div className="skeleton-pulse h-4 w-3/4 rounded bg-[#E5E9EF] dark:bg-[#2A2A32]" />
                <div className="skeleton-pulse h-4 w-full rounded bg-[#E5E9EF] dark:bg-[#2A2A32]" />
              </div>
            )}

            {followUpError && (
              <div
                role="alert"
                className="rounded-2xl border border-[#E11D48]/30 bg-[#E11D48]/10 px-4 py-2.5 text-[14px] text-[#8F152D] dark:text-[#FF5C7A]"
              >
                {followUpError}
              </div>
            )}

            {followUps.length > 0 && (
              <div className="flex flex-col gap-4 pt-1">
                {followUps.map((turn) => (
                  <div
                    key={turn.id}
                    className="group border-l-2 border-[#DCE2E7] dark:border-white/[0.15] pl-4 flex flex-col gap-1.5"
                  >
                    <p className="text-[14.5px] font-semibold text-[#0F1419] dark:text-[#F2F2F3]">
                      {turn.question}
                    </p>
                    <p className="font-reading text-[17px] leading-[1.6] text-[#1F2937] dark:text-[#C9CED6] max-w-[66ch] whitespace-pre-wrap">
                      <LinkifiedText text={turn.answer} />
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[#4B5563] dark:text-[#8A8F98] tabular-nums">
                      <span>
                        via {turn.provider} · {formatRelativeTime(turn.createdAt)}
                      </span>
                      {onSearchWeb && (
                        <button
                          type="button"
                          onClick={() => onSearchWeb(`${summary.title} ${turn.question}`)}
                          className="font-medium hover:text-[#5B5BF0] dark:hover:text-[#9696FF] inline-flex items-center gap-1"
                        >
                          <Search className="w-3 h-3" aria-hidden="true" />
                          <span>Search web</span>
                        </button>
                      )}
                      <HoverGoogleSearchButton query={turn.question} label={turn.question} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Optional secondary tools preserved cleanly */}
          {actionItems.length > 0 && (
            <section
              aria-labelledby="bento-actions-heading"
              className="py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]" aria-hidden="true" />
                  <h2 id="bento-actions-heading" className="font-display text-[17px] font-semibold">
                    Action checklist
                  </h2>
                </div>
                <span className="text-[13px] font-mono tabular-nums text-[#4B5563] dark:text-[#8A8F98]">
                  {checkedActions.length}/{actionItems.length}
                </span>
              </div>
              <ul className="space-y-1.5">
                {actionItems.map((action, idx) => {
                  const checked = checkedActions.includes(idx);
                  return (
                    <li key={idx}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => onToggleAction?.(idx)}
                        className="w-full text-left flex items-start gap-2.5 rounded-xl px-2.5 py-2 hover:bg-[#F4F6F8] dark:hover:bg-[#1B1B1F]"
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF] shrink-0 mt-1" aria-hidden="true" />
                        ) : (
                          <Square className="w-4 h-4 text-[#4B5563] dark:text-[#8A8F98] shrink-0 mt-1" aria-hidden="true" />
                        )}
                        <span
                          className={`text-[15px] leading-relaxed ${
                            checked
                              ? 'line-through text-[#6B7280] dark:text-[#8A8F98]'
                              : 'text-[#0F1419] dark:text-[#F2F2F3]'
                          }`}
                        >
                          <LinkifiedText text={action} terms={activeTerms} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Highlight controls moved prominently above TL;DR */}

          {visibleVideos.length > 0 && (
            <section
              aria-labelledby="bento-videos-heading"
              className="py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] space-y-3"
            >
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]" aria-hidden="true" />
                <h2 id="bento-videos-heading" className="font-display text-[17px] font-semibold">
                  Thread videos ({visibleVideos.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {visibleVideos.map((vid) => (
                  <ThreadVideoPlayer key={vid.embedUrl || vid.url} video={vid} />
                ))}
              </div>
            </section>
          )}

          {visibleImages.length > 0 && (
            <section
              aria-labelledby="bento-images-heading"
              className="py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] space-y-3"
            >
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF]" aria-hidden="true" />
                <h2 id="bento-images-heading" className="font-display text-[17px] font-semibold">
                  Thread photos ({visibleImages.length})
                </h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {visibleImages.map((img, idx) => {
                  const safeImg = safeHttpUrl(img.url);
                  if (!safeImg) return null;
                  return (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className="group overflow-hidden rounded-2xl border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] aspect-video"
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
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {isNotesOpen && onChangeNotes && (
            <section
              aria-labelledby="bento-notes-heading"
              className="py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  id="bento-notes-heading"
                  htmlFor="thread-research-notes"
                  className="font-display text-[17px] font-semibold"
                >
                  Research notes
                </label>
                <div className="flex items-center gap-3 text-[12.5px] text-[#4B5563] dark:text-[#8A8F98]">
                  <span className="font-mono tabular-nums">
                    {notes.length.toLocaleString('en-US')} chars · auto-saved
                  </span>
                  {notes.trim().length > 0 && (
                    <button
                      type="button"
                      data-no-print="true"
                      onClick={() => onChangeNotes('')}
                      className="hover:text-[#BE123C] dark:hover:text-[#FF5C7A]"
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
                placeholder="Write takeaways, price checks, or follow-up decisions."
                className="w-full rounded-2xl border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] px-4 py-3 text-[14.5px] leading-relaxed text-[#0F1419] dark:text-[#F2F2F3] placeholder:text-[#6B7280] dark:placeholder:text-[#8A8F98]"
              />
            </section>
          )}

          {isExcerptsOpen && sourceText.trim().length > 0 && (
            <section
              data-no-print="true"
              ref={excerptsSectionRef}
              aria-labelledby="bento-excerpts-heading"
              className="py-6 border-t border-[#E2E6EC] dark:border-white/[0.06] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="bento-excerpts-heading" className="font-display text-[17px] font-semibold">
                    Source explorer
                  </h2>
                  <p className="text-[12.5px] text-[#4B5563] dark:text-[#8A8F98] tabular-nums">
                    {excerptsTab === 'top'
                      ? `Top ${Math.min(20, scoredComments.length)} highest-scored comments`
                      : trimmedExcerptQuery
                        ? `${matchingSnippets.length} matching passages`
                        : 'Showing opening lines from the thread'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {scoredComments.length >= 2 && (
                    <div
                      role="tablist"
                      aria-label="Source explorer mode"
                      className="inline-flex rounded-full p-0.5 border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F]"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={excerptsTab === 'search'}
                        onClick={() => setExcerptsTab('search')}
                        className={`min-h-[30px] px-3 rounded-full text-[12.5px] font-medium ${
                          excerptsTab === 'search'
                            ? 'bg-[#5B5BF0] text-white'
                            : 'text-[#4B5563] dark:text-[#8A8F98]'
                        }`}
                      >
                        Search text
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={excerptsTab === 'top'}
                        onClick={() => setExcerptsTab('top')}
                        className={`min-h-[30px] px-3 rounded-full text-[12.5px] font-medium ${
                          excerptsTab === 'top'
                            ? 'bg-[#5B5BF0] text-white'
                            : 'text-[#4B5563] dark:text-[#8A8F98]'
                        }`}
                      >
                        Top voted
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleToggleExcerpts}
                    className="min-h-[30px] px-2.5 rounded-full text-[12.5px] text-[#4B5563] dark:text-[#8A8F98] hover:text-[#0F1419] dark:hover:text-[#F2F2F3] inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>
              </div>

              {excerptsTab === 'search' && (
                <div className="relative flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search
                      aria-hidden="true"
                      className="w-4 h-4 text-[#4B5563] dark:text-[#8A8F98] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
                      className="w-full min-h-[38px] pl-10 pr-4 rounded-full text-[13.5px] border border-[#DCE2E7] dark:border-white/[0.08] bg-[#F8F9FB] dark:bg-[#1B1B1F] text-[#0F1419] dark:text-[#F2F2F3]"
                    />
                  </div>
                </div>
              )}

              <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                {excerptsTab === 'top' ? (
                  scoredComments.slice(0, 20).map((comment) => (
                    <div
                      key={comment.id}
                      className="rounded-2xl border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-3.5 text-[14px] leading-relaxed text-[#1F2937] dark:text-[#C9CED6]"
                    >
                      <div className="flex items-center gap-2 text-[12.5px] font-mono tabular-nums text-[#4B5563] dark:text-[#8A8F98] mb-1">
                        <span className="font-semibold text-[#5B5BF0] dark:text-[#9696FF]">
                          {comment.score !== null && comment.score > 0
                            ? `+${comment.score}`
                            : comment.score}{' '}
                          pts
                        </span>
                        {comment.author && <span>· {comment.author}</span>}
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
                        className="rounded-2xl border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-3.5 text-[14px] leading-relaxed text-[#1F2937] dark:text-[#C9CED6] break-words"
                      >
                        <LinkifiedText text={snippet.before} />
                        <mark className="rounded px-0.5 bg-[#5B5BF0]/25 text-[#0F1419] dark:text-[#F2F2F3] font-semibold">
                          {snippet.match}
                        </mark>
                        <LinkifiedText text={snippet.after} />
                      </div>
                    ))
                  ) : (
                    <p className="text-[14px] text-[#4B5563] dark:text-[#8A8F98] py-2">
                      No passages matched “{trimmedExcerptQuery}”.
                    </p>
                  )
                ) : (
                  previewLines.map((line, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-[#DCE2E7] dark:border-white/[0.06] bg-[#F8F9FB] dark:bg-[#1B1B1F] p-3.5 text-[14px] leading-relaxed text-[#1F2937] dark:text-[#C9CED6] break-words"
                    >
                      <LinkifiedText text={line} />
                    </div>
                  ))
                )}
              </div>
            </section>
          )}
        </main>

        {/* RIGHT RAIL: 316px Bento Tiles matching screenshot */}
        <aside className="flex flex-col gap-5">
          {/* Tile 1: Agreement with hatched bars */}
          <div style={staggerStyle(2)} className={revealClass}>
            <AgreementMeterTile
              agreementLevel={summary.agreement_level}
              bars={agreementBars}
              active
              reducedMotion={reducedMotion || isRestoredFromHistory}
              headerAction={
                <ExpandTileButton
                  title="Agreement"
                  onClick={() => setExpandedTile('agreement')}
                />
              }
            />
          </div>

          {/* Tile 2: Mentioned in thread */}
          <div style={staggerStyle(3)} className={revealClass}>
            <MentionedInThreadTile
              heading={labels.mentionedInThread}
              items={visibleMentions}
              selectedMention={selectedMention}
              onSelectMention={onSelectMention}
              active
              animateStagger={shouldChoreograph}
              reducedMotion={reducedMotion || isRestoredFromHistory}
              showSearchHover
              headerAction={
                <ExpandTileButton
                  title={labels.mentionedInThread}
                  onClick={() => setExpandedTile('mentioned')}
                />
              }
              footerAction={
                <ShowMoreButton
                  expanded={Boolean(showAllMap.mentioned)}
                  hiddenCount={sortedMentions.length - 4}
                  onToggle={() => toggleShowAll('mentioned')}
                />
              }
            />
          </div>

          {/* Tile 3: Thread stats with circular dot-matrix + Source/Actions */}
          <div style={staggerStyle(4)} className={revealClass}>
            <ThreadStatsDotTile
              commentsAnalyzed={summary.estimated_comments}
              disagreementsCount={summary.disagreements.length}
              providerLabel={provider}
              readingTimeSaved={readingTimeSaved}
              sourceUrl={safeOriginalUrl}
              sourceLabel={sourceLabel}
              active
              reducedMotion={reducedMotion || isRestoredFromHistory}
              headerAction={
                <ExpandTileButton
                  title="Thread stats"
                  onClick={() => setExpandedTile('stats')}
                />
              }
              extraFooter={
                <div className="pt-2 border-t border-[#E2E6EC] dark:border-white/[0.06] space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {safeOriginalUrl && onToggleBookmark && (
                      <button
                        data-no-print="true"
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
                        aria-pressed={isOriginalBookmarked}
                        className="min-h-[30px] px-3 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] text-[12.5px] font-medium inline-flex items-center gap-1.5 hover:border-[#5B5BF0]"
                      >
                        {isOriginalBookmarked ? (
                          <BookmarkCheck className="w-3.5 h-3.5 text-[#5B5BF0]" aria-hidden="true" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{isOriginalBookmarked ? 'Saved' : 'Save link'}</span>
                      </button>
                    )}

                    {onSearchWeb && (
                      <button
                        data-no-print="true"
                        type="button"
                        onClick={() => onSearchWeb(summary.title)}
                        className="min-h-[30px] px-3 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] text-[12.5px] font-medium inline-flex items-center gap-1.5 hover:border-[#5B5BF0]"
                      >
                        <Search className="w-3.5 h-3.5 text-[#5B5BF0]" aria-hidden="true" />
                        <span>Web search</span>
                      </button>
                    )}

                    <a
                      data-no-print="true"
                      href={topicGoogleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[30px] px-3 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] bg-[#FFFFFF] dark:bg-[#141416] text-[12.5px] font-medium inline-flex items-center gap-1.5 hover:border-[#5B5BF0]"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#5B5BF0]" aria-hidden="true" />
                      <span>Google</span>
                    </a>
                  </div>

                  {visibleLinks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {visibleLinks.map((lnk) => (
                        <DomainLinkChip
                          key={lnk.url}
                          href={lnk.url}
                          label={lnk.domain}
                          isDiscussion={lnk.isDiscussion}
                        />
                      ))}
                      {onSummarizeUrl && visibleLinks[0] && (
                        <button
                          type="button"
                          onClick={() => onSummarizeUrl(visibleLinks[0].url)}
                          className="min-h-[30px] px-3 rounded-full border border-[#DCE2E7] dark:border-white/[0.08] text-[12.5px] font-medium text-[#5B5BF0] dark:text-[#9696FF] hover:border-[#5B5BF0]"
                        >
                          Summarize linked
                        </button>
                      )}
                    </div>
                  )}

                  {!safeOriginalUrl && visibleLinks.length === 0 && (
                    <p className="text-[12.5px] text-[#4B5563] dark:text-[#8A8F98]">
                      Source: {sourceDomainText}
                    </p>
                  )}
                </div>
              }
            />
          </div>
        </aside>
      </div>

      {/* Modals */}
      {renderExpandModal()}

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
          <div className="relative z-10 max-w-4xl w-full rounded-[24px] border border-white/[0.1] bg-[#141416] p-4">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <p className="text-[14px] font-medium text-[#F2F2F3] truncate">
                {activeLightboxImage.alt}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={safeLightboxUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-3 rounded-full text-[13px] font-medium text-[#9696FF] hover:bg-[#1B1B1F] inline-flex items-center gap-1"
                >
                  <span>Open original</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Close image preview"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[#C9CED6] hover:text-white hover:bg-[#1B1B1F]"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="relative flex items-center justify-center bg-[#0B0B0D] rounded-2xl overflow-hidden max-h-[75vh]">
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
                    className="absolute left-2 w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                  >
                    <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next image"
                    onClick={() => setLightboxIndex((lightboxIndex + 1) % visibleImages.length)}
                    className="absolute right-2 w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black"
                  >
                    <ChevronRight className="w-5 h-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
