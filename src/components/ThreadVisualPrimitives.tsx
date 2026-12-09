import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Lightbulb,
  Scale,
  Search,
  ThumbsUp,
} from 'lucide-react';
import type { ActualProvider, MentionedItemWithCount, Sentiment } from '../types/thread';
import { buildDotMatrixColumns } from '../utils/ergoChairSample';
import { buildGoogleSearchUrl, safeHttpUrl, formatDisplayDomain } from '../utils/links';
import { formatMentionCount } from '../utils/categoryTheme';

/* ============================================================
   Shared Motion Hooks
   ============================================================ */

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

export function useInViewOnce(threshold = 0.2): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible) return;
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold, visible]);

  return [ref, visible];
}

export function useTabularCountUp(
  target: number,
  active: boolean,
  durationMs = 700,
  reducedMotion = false,
): number {
  const [value, setValue] = useState<number>(() => (active && reducedMotion ? target : 0));

  useEffect(() => {
    if (!active) {
      setValue(0);
      return;
    }
    if (reducedMotion) {
      setValue(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / Math.max(1, durationMs));
      // cubic-bezier(0.22, 1, 0.36, 1) ease-out curve approximation
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setValue(target);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, active, durationMs, reducedMotion]);

  return value;
}

/* ============================================================
   Shared Brand Mark (Inline SVG — zero <img> on landing page)
   ============================================================ */

export function ThreadwiseLogoMark({
  className = 'w-8 h-8',
  variant = 'dark',
}: {
  className?: string;
  variant?: 'dark' | 'adaptive';
}) {
  const boxClass =
    variant === 'dark'
      ? 'bg-[#1B1B1F] border border-white/10'
      : 'bg-[#FFFFFF] dark:bg-[#1B1B1F] border border-[#DCE2E7] dark:border-white/10';
  const strokeColor = variant === 'dark' ? '#F2F2F3' : 'currentColor';

  return (
    <span
      aria-hidden="true"
      className={`${className} rounded-[10px] inline-flex items-center justify-center shrink-0 text-[#0F1419] dark:text-[#F2F2F3] ${boxClass}`}
    >
      <svg className="w-[54%] h-[54%]" viewBox="0 0 20 20" fill="none">
        <path
          d="M4 5.5H13.5C15 5.5 16 6.5 16 8"
          stroke={strokeColor}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M4 10H16"
          stroke="#FF4500"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M4 14.5H12.5C14 14.5 15 13.5 15 12"
          stroke={strokeColor}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

/* ============================================================
   Sentiment Pill (Always Icon + Word, Never Color Alone)
   ============================================================ */

export function SentimentBadge({
  sentiment,
  popIn = false,
  compact = false,
}: {
  sentiment: Sentiment;
  popIn?: boolean;
  compact?: boolean;
}) {
  const cfg =
    sentiment === 'positive'
      ? {
          label: 'Positive',
          icon: <ThumbsUp className="w-3 h-3 shrink-0" aria-hidden="true" />,
          cls: 'bg-[#16A34A]/12 text-[#117A37] border-[#16A34A]/30 dark:bg-[#3DDC84]/14 dark:text-[#3DDC84] dark:border-[#3DDC84]/30',
        }
      : sentiment === 'negative'
        ? {
            label: 'Negative',
            icon: <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />,
            cls: 'bg-[#E11D48]/12 text-[#BE123C] border-[#E11D48]/30 dark:bg-[#FF5C7A]/14 dark:text-[#FF5C7A] dark:border-[#FF5C7A]/30',
          }
        : {
            label: 'Mixed',
            icon: <Scale className="w-3 h-3 shrink-0" aria-hidden="true" />,
            cls: 'bg-[#D97706]/12 text-[#9A5200] border-[#D97706]/30 dark:bg-[#F5B13D]/14 dark:text-[#F5B13D] dark:border-[#F5B13D]/30',
          };

  return (
    <motion.span
      initial={popIn ? { scale: 0.92, opacity: 0 } : false}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
      className={`inline-flex items-center gap-1 rounded-full border font-medium shrink-0 whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11.5px]' : 'px-2.5 py-0.5 text-[12px]'
      } ${cfg.cls}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </motion.span>
  );
}

/* ============================================================
   Best Answer Gradient Card (Single Gradient on Whole Page)
   ============================================================ */

export function BestAnswerGradientCard({
  badgeLabel = 'Best answer',
  rightCaption = 'Top consensus pick',
  headline,
  why,
  metricHighlight,
  animateSpring = false,
  reducedMotion = false,
  footerLeft,
  footerRight,
  headerAction,
  bcp47Lang,
}: {
  badgeLabel?: string;
  rightCaption?: string;
  headline: ReactNode;
  why?: ReactNode;
  metricHighlight?: string;
  animateSpring?: boolean;
  reducedMotion?: boolean;
  footerLeft?: ReactNode;
  footerRight?: ReactNode;
  headerAction?: ReactNode;
  bcp47Lang?: string;
}) {
  const shouldSpring = animateSpring && !reducedMotion;

  return (
    <motion.div
      lang={bcp47Lang}
      initial={shouldSpring ? { opacity: 0, y: 14, scale: 0.965 } : false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={
        shouldSpring
          ? { type: 'spring', stiffness: 170, damping: 18 }
          : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
      }
      className="tw-best-answer-mesh rounded-3xl p-6 text-[#F2F2F3] relative overflow-hidden flex flex-col gap-3.5 border border-white/[0.12] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]"
    >
      <div aria-hidden="true" className="tw-hero-grain absolute inset-0 pointer-events-none" />
      <div
        aria-hidden="true"
        className={`w-36 h-36 rounded-full bg-white/[0.14] border border-white/25 absolute -bottom-10 -right-8 pointer-events-none ${
          reducedMotion ? '' : 'tw-glass-circle-ambient'
        }`}
      />

      <div className="relative z-10 flex items-center justify-between gap-2">
        <span className="px-3 py-1 rounded-full bg-[#0B0B0D]/45 border border-white/25 text-[13px] font-medium inline-flex items-center gap-1.5 text-white">
          <Lightbulb className="w-3.5 h-3.5 text-[#FDBA74] shrink-0" aria-hidden="true" />
          <span>{badgeLabel}</span>
        </span>
        <div className="flex items-center gap-2">
          {rightCaption && (
            <span className="text-[12.5px] text-white/90 font-medium">{rightCaption}</span>
          )}
          {headerAction}
        </div>
      </div>

      <div className="relative z-10 flex flex-col gap-1.5">
        {metricHighlight && (
          <div className="text-[48px] sm:text-[58px] leading-none font-normal tracking-tight tabular-nums text-white">
            {metricHighlight}
          </div>
        )}
        <h2 className="font-display text-[20px] sm:text-[22px] font-semibold leading-snug text-white">
          {headline}
        </h2>
        {why && (
          <p className="text-[14.5px] sm:text-[15px] text-white/90 leading-relaxed max-w-[58ch]">
            {why}
          </p>
        )}
      </div>

      {(footerLeft || footerRight) && (
        <div className="relative z-10 pt-3 mt-1 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-[13px] text-white/85">
          <div>{footerLeft}</div>
          <div>{footerRight}</div>
        </div>
      )}
    </motion.div>
  );
}

/* ============================================================
   Right Rail Tile 1: Agreement Meter with Hatched Bars
   ============================================================ */

export interface AgreementBarItem {
  label: string;
  pct: number;
  tone: 'green' | 'blue' | 'pink';
}

export function AgreementMeterTile({
  agreementLevel,
  bars,
  active = true,
  reducedMotion = false,
  darkOnly = false,
  headerAction,
}: {
  agreementLevel: number;
  bars: AgreementBarItem[];
  active?: boolean;
  reducedMotion?: boolean;
  darkOnly?: boolean;
  headerAction?: ReactNode;
}) {
  const animatedPct = useTabularCountUp(agreementLevel, active, 700, reducedMotion);

  const consensusMeta =
    agreementLevel >= 70
      ? {
          label: 'High consensus',
          cls: 'bg-[#16A34A]/12 border-[#16A34A]/30 text-[#117A37] dark:bg-[#3DDC84]/15 dark:border-[#3DDC84]/30 dark:text-[#3DDC84]',
        }
      : agreementLevel >= 45
        ? {
            label: 'Split consensus',
            cls: 'bg-[#D97706]/12 border-[#D97706]/30 text-[#9A5200] dark:bg-[#F5B13D]/15 dark:border-[#F5B13D]/30 dark:text-[#F5B13D]',
          }
        : {
            label: 'Low consensus',
            cls: 'bg-[#E11D48]/12 border-[#E11D48]/30 text-[#BE123C] dark:bg-[#FF5C7A]/15 dark:border-[#FF5C7A]/30 dark:text-[#FF5C7A]',
          };

  const cardSurface = darkOnly
    ? 'bg-[#1B1B1F] border-white/[0.06] text-[#F2F2F3]'
    : 'bg-[#F8F9FB] dark:bg-[#1B1B1F] border-[#E2E6EC] dark:border-white/[0.06] text-[#0F1419] dark:text-[#F2F2F3]';

  const mutedText = darkOnly ? 'text-[#8A8F98]' : 'text-[#4B5563] dark:text-[#8A8F98]';
  const trackBg = darkOnly ? 'bg-white/[0.07]' : 'bg-[#E2E6EC] dark:bg-white/[0.07]';

  return (
    <article
      className={`rounded-[24px] border p-5 flex flex-col gap-4 ${cardSurface}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-[18px] font-medium tracking-[-0.01em]">
          Agreement
        </h2>
        {headerAction}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span
          role="progressbar"
          aria-valuenow={agreementLevel}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Commenter agreement percentage"
          className="text-[52px] sm:text-[58px] leading-none font-normal tracking-tight tabular-nums"
        >
          {animatedPct}%
        </span>
        <span
          className={`px-2.5 py-1 rounded-full border text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${consensusMeta.cls}`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{consensusMeta.label}</span>
        </span>
      </div>

      {bars.length > 0 && (
        <div className="flex flex-col gap-3">
          {bars.map((bar, idx) => {
            const hatchClass =
              bar.tone === 'green'
                ? 'hatched-green'
                : bar.tone === 'blue'
                  ? 'hatched-blue'
                  : 'hatched-pink';
            const clampPct = Math.max(12, Math.min(100, bar.pct));
            const delayMs = idx * 80;
            return (
              <div key={idx} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="font-medium truncate">{bar.label}</span>
                  <span className={`tabular-nums shrink-0 ${mutedText}`}>
                    {clampPct}%
                  </span>
                </div>
                <div className={`h-2.5 rounded-full overflow-hidden ${trackBg}`}>
                  <div
                    className={`h-full rounded-full ${hatchClass}`}
                    style={{
                      width: `${clampPct}%`,
                      transformOrigin: 'left center',
                      transform: active ? 'scaleX(1)' : 'scaleX(0)',
                      transition: reducedMotion
                        ? 'none'
                        : `transform 620ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

/* ============================================================
   Right Rail Tile 2: Mentioned in thread
   ============================================================ */

function buildInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

const AVATAR_COLORS = ['#5B8CFF', '#B44214', '#E11D8C', '#3DDC84', '#7C3AED', '#F5B13D'];

export function MentionedInThreadTile({
  heading = 'Mentioned in thread',
  items,
  selectedMention = null,
  onSelectMention,
  active = true,
  animateStagger = true,
  reducedMotion = false,
  darkOnly = false,
  headerAction,
  footerAction,
  showSearchHover = false,
}: {
  heading?: string;
  items: MentionedItemWithCount[];
  selectedMention?: string | null;
  onSelectMention?: (name: string | null) => void;
  active?: boolean;
  animateStagger?: boolean;
  reducedMotion?: boolean;
  darkOnly?: boolean;
  headerAction?: ReactNode;
  footerAction?: ReactNode;
  showSearchHover?: boolean;
}) {
  const maxCount = items.reduce((m, i) => Math.max(m, i.count), 1);
  const cardSurface = darkOnly
    ? 'bg-[#1B1B1F] border-white/[0.06] text-[#F2F2F3]'
    : 'bg-[#F8F9FB] dark:bg-[#1B1B1F] border-[#E2E6EC] dark:border-white/[0.06] text-[#0F1419] dark:text-[#F2F2F3]';
  const mutedText = darkOnly ? 'text-[#8A8F98]' : 'text-[#4B5563] dark:text-[#8A8F98]';
  const trackBg = darkOnly ? 'bg-white/[0.07]' : 'bg-[#E2E6EC] dark:bg-white/[0.07]';

  return (
    <article
      className={`rounded-[24px] border p-5 flex flex-col gap-4 ${cardSurface}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-[18px] font-medium tracking-[-0.01em]">
          {heading}
        </h2>
        {headerAction}
      </div>

      {items.length > 0 ? (
        <div className="flex flex-col gap-3.5">
          {items.map((item, idx) => {
            const pct = Math.max(18, Math.round((item.count / maxCount) * 100));
            const hatchClass =
              item.sentiment === 'positive'
                ? idx === 2
                  ? 'hatched-blue'
                  : 'hatched-green'
                : item.sentiment === 'negative'
                  ? 'hatched-rose'
                  : 'hatched-amber';
            const avatarBg = AVATAR_COLORS[idx % AVATAR_COLORS.length];
            const isSelected = selectedMention === item.name;
            const staggerDelayMs = animateStagger && !reducedMotion ? idx * 45 : 0;

            return (
              <motion.div
                key={item.name}
                initial={
                  animateStagger && !reducedMotion ? { opacity: 0, y: 6 } : false
                }
                animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
                transition={{
                  duration: reducedMotion ? 0.15 : 0.24,
                  delay: staggerDelayMs / 1000,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className={`group flex flex-col gap-1.5 rounded-xl p-1 -m-1 transition-colors duration-150 ${
                  isSelected ? 'bg-[#5B5BF0]/12 ring-1 ring-[#5B5BF0]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: avatarBg }}
                      className="w-8 h-8 rounded-full text-white text-[12px] font-semibold flex items-center justify-center shrink-0"
                    >
                      {buildInitials(item.name)}
                    </span>
                    <div className="flex flex-col min-w-0">
                      {onSelectMention ? (
                        <button
                          type="button"
                          onClick={() => onSelectMention(isSelected ? null : item.name)}
                          aria-pressed={isSelected}
                          className="text-left text-[13px] font-medium truncate hover:text-[#5B5BF0] dark:hover:text-[#9696FF] transition-colors duration-150"
                        >
                          {item.name}
                        </button>
                      ) : (
                        <span className="text-[13px] font-medium truncate">
                          {item.name}
                        </span>
                      )}
                      <span className={`text-[11.5px] tabular-nums whitespace-nowrap ${mutedText}`}>
                        {formatMentionCount(item.count)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {showSearchHover && (
                      <a
                        data-no-print="true"
                        href={buildGoogleSearchUrl(item.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Search Google"
                        aria-label={`Search Google for ${item.name}`}
                        className="w-6 h-6 rounded-md inline-flex items-center justify-center text-[#8A8F98] hover:text-[#5B5BF0] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity duration-150"
                      >
                        <Search className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                    <SentimentBadge
                      sentiment={item.sentiment}
                      popIn={active && animateStagger && !reducedMotion}
                      compact
                    />
                  </div>
                </div>

                <div className={`h-2 rounded-full overflow-hidden ${trackBg}`}>
                  <div
                    className={`h-full rounded-full ${hatchClass}`}
                    style={{
                      width: `${pct}%`,
                      transformOrigin: 'left center',
                      transform: active ? 'scaleX(1)' : 'scaleX(0)',
                      transition: reducedMotion
                        ? 'none'
                        : `transform 580ms cubic-bezier(0.22, 1, 0.36, 1) ${staggerDelayMs + 60}ms`,
                    }}
                  />
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <p className={`text-[14px] ${mutedText}`}>
          No specific products or tools were singled out repeatedly.
        </p>
      )}

      {footerAction}
    </article>
  );
}

/* ============================================================
   Right Rail Tile 3: Thread Stats with Circular Dot-Matrix
   ============================================================ */

function DotMatrixHistogram({
  value,
  tone,
}: {
  value: number;
  tone: 'green' | 'blue';
}) {
  const cols = buildDotMatrixColumns(value);
  const dotBg =
    tone === 'green'
      ? 'bg-[#16A34A] dark:bg-[#3DDC84]'
      : 'bg-[#2563EB] dark:bg-[#5B8CFF]';

  return (
    <div className="flex items-end gap-1 shrink-0" aria-hidden="true">
      {cols.map((dots, colIdx) => {
        const isPeak = colIdx === Math.floor(cols.length / 2);
        return (
          <div key={colIdx} className="flex flex-col gap-1">
            {Array.from({ length: dots }).map((_, dotIdx) => (
              <span
                key={dotIdx}
                className={`w-2 h-2 rounded-full ${dotBg}`}
                style={{
                  opacity: isPeak ? 1 : colIdx === 0 || colIdx === cols.length - 1 ? 0.35 : 0.68,
                }}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

export function ThreadStatsDotTile({
  commentsAnalyzed,
  disagreementsCount,
  providerLabel,
  readingTimeSaved,
  sourceUrl,
  sourceLabel,
  active = true,
  reducedMotion = false,
  darkOnly = false,
  headerAction,
  extraFooter,
}: {
  commentsAnalyzed: number;
  disagreementsCount: number;
  providerLabel?: ActualProvider | string | null;
  readingTimeSaved?: string;
  sourceUrl?: string | null;
  sourceLabel?: string | null;
  active?: boolean;
  reducedMotion?: boolean;
  darkOnly?: boolean;
  headerAction?: ReactNode;
  extraFooter?: ReactNode;
}) {
  const animatedComments = useTabularCountUp(commentsAnalyzed, active, 650, reducedMotion);
  const animatedDisagreements = useTabularCountUp(disagreementsCount, active, 450, reducedMotion);
  const safeHref = safeHttpUrl(sourceUrl);

  const cardSurface = darkOnly
    ? 'bg-[#1B1B1F] border-white/[0.06] text-[#F2F2F3]'
    : 'bg-[#F8F9FB] dark:bg-[#1B1B1F] border-[#E2E6EC] dark:border-white/[0.06] text-[#0F1419] dark:text-[#F2F2F3]';
  const mutedText = darkOnly ? 'text-[#8A8F98]' : 'text-[#4B5563] dark:text-[#8A8F98]';
  const dividerClass = darkOnly ? 'border-white/[0.07]' : 'border-[#E2E6EC] dark:border-white/[0.07]';

  return (
    <article
      className={`rounded-[24px] border p-5 flex flex-col gap-4 ${cardSurface}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-[18px] font-medium tracking-[-0.01em]">
          Thread stats
        </h2>
        {headerAction}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="flex flex-col">
          <span className="text-[48px] sm:text-[54px] leading-none font-normal tracking-tight tabular-nums">
            {animatedComments}
          </span>
          <span className={`mt-1 text-[13px] ${mutedText}`}>comments analyzed</span>
        </div>
        <DotMatrixHistogram value={commentsAnalyzed} tone="green" />
      </div>

      <div className={`flex items-end justify-between gap-3 pt-3 border-t ${dividerClass}`}>
        <div className="flex flex-col">
          <span className="text-[34px] leading-none font-normal tracking-tight tabular-nums">
            {animatedDisagreements}
          </span>
          <span className={`mt-1 text-[13px] ${mutedText}`}>
            {disagreementsCount === 1 ? 'disagreement' : 'disagreements'}
          </span>
        </div>
        <DotMatrixHistogram value={disagreementsCount} tone="blue" />
      </div>

      <div className={`text-[13px] flex flex-col gap-1.5 pt-2.5 border-t ${dividerClass}`}>
        {readingTimeSaved && readingTimeSaved !== '—' && (
          <div className="flex items-center justify-between gap-2">
            <span className={mutedText}>Time saved</span>
            <span className="font-medium tabular-nums">{readingTimeSaved}</span>
          </div>
        )}
        {providerLabel && (
          <div className="flex items-center justify-between gap-2">
            <span className={mutedText}>Provider</span>
            <span className="font-medium">{providerLabel}</span>
          </div>
        )}
        {safeHref && (
          <div className="flex items-center justify-between gap-2">
            <span className={mutedText}>Source</span>
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#4646D8] dark:text-[#9696FF] hover:underline truncate max-w-[180px]"
            >
              {sourceLabel || formatDisplayDomain(safeHref)}
            </a>
          </div>
        )}
      </div>

      {extraFooter}
    </article>
  );
}
