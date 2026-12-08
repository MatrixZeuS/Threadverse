import { useMemo } from 'react';
import { ExternalLink, Globe, Link2, Search } from 'lucide-react';
import type { ActualProvider, Sentiment, ThreadSummary } from '../types/thread';
import {
  buildDistinctMentionColors,
  formatMentionCount,
  getSentimentStyles,
} from '../utils/categoryTheme';
import { estimateReadingTimeSaved } from '../utils/threadParser';
import {
  buildGoogleSearchUrl,
  extractHttpUrlsFromText,
  safeHttpUrl,
} from '../utils/links';

interface SidebarPanelsProps {
  summary: ThreadSummary | null;
  provider: ActualProvider | null;
  sourceText: string;
  sourceUrl?: string | null;
  sourceLabel?: string | null;
  isLoading?: boolean;
  selectedMention: string | null;
  onSelectMention: (name: string | null) => void;
  onSearchWeb?: (query: string) => void;
}

function SentimentDotLabel({ sentiment }: { sentiment: Sentiment }) {
  const style = getSentimentStyles(sentiment);
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[13px] font-medium shrink-0 ${style.textClass}`}
    >
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full shrink-0 ${style.dotClass}`}
      />
      <span>{style.titleLabel}</span>
    </span>
  );
}

export function SidebarPanels({
  summary,
  provider,
  sourceText,
  sourceUrl,
  sourceLabel,
  isLoading = false,
  selectedMention,
  onSelectMention,
  onSearchWeb,
}: SidebarPanelsProps) {
  const sortedMentions = useMemo(() => {
    if (!summary) return [];
    return summary.mentioned_items
      .slice()
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [summary]);

  const mentionColorMap = useMemo(
    () => buildDistinctMentionColors(sortedMentions.map((m) => m.name)),
    [sortedMentions],
  );

  if (isLoading) {
    return (
      <aside
        aria-label="Thread details"
        className="w-full min-[1280px]:w-[296px] min-[1280px]:sticky min-[1280px]:top-[80px] shrink-0 space-y-4"
      >
        {/* Compact 3-button source row skeleton */}
        <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="skeleton-pulse h-14 rounded-lg bg-[#E9EDF1] dark:bg-[#222A33]" />
            <div className="skeleton-pulse h-14 rounded-lg bg-[#E9EDF1] dark:bg-[#222A33]" />
            <div className="skeleton-pulse h-14 rounded-lg bg-[#E9EDF1] dark:bg-[#222A33]" />
          </div>
        </div>
        {/* Mentioned items skeleton */}
        <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4 space-y-3">
          <div className="skeleton-pulse h-4 w-40 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
          <div className="skeleton-pulse h-16 w-full rounded-lg bg-[#F3F5F8] dark:bg-[#0D1116]" />
          <div className="skeleton-pulse h-16 w-full rounded-lg bg-[#F3F5F8] dark:bg-[#0D1116]" />
          <div className="skeleton-pulse h-16 w-full rounded-lg bg-[#F3F5F8] dark:bg-[#0D1116]" />
        </div>
        {/* Stats skeleton */}
        <div className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4 space-y-3">
          <div className="skeleton-pulse h-4 w-28 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
          <div className="skeleton-pulse h-4 w-full rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
          <div className="skeleton-pulse h-4 w-5/6 rounded bg-[#E9EDF1] dark:bg-[#222A33]" />
        </div>
      </aside>
    );
  }

  if (!summary || !provider) {
    return null;
  }

  const maxCount = sortedMentions.reduce(
    (max, item) => Math.max(max, item.count),
    1,
  );
  const readingTimeSaved = estimateReadingTimeSaved(sourceText, summary);

  const sentimentCounts = sortedMentions.reduce(
    (acc, item) => {
      acc[item.sentiment] += 1;
      return acc;
    },
    { positive: 0, mixed: 0, negative: 0 },
  );
  const totalMentioned = sortedMentions.length;
  const directSourceHref = safeHttpUrl(sourceUrl);
  const topicGoogleUrl = buildGoogleSearchUrl(summary.title);
  const extractedLinks = extractHttpUrlsFromText(sourceText, 6, directSourceHref);

  const actionTileClass =
    'flex flex-col items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EB] dark:border-[#242C34] bg-[#F7F8FA] dark:bg-[#0D1116] px-2 py-2.5 text-center text-[13px] leading-tight font-medium text-[#0F1419] dark:text-[#EFF3F6] hover:border-[#5B5BF0]/55 hover:text-[#4646D8] dark:hover:text-[#9696FF] hover:bg-[#5B5BF0]/[0.05] dark:hover:bg-[#5B5BF0]/[0.1] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B5BF0]';

  return (
    <aside
      aria-label="Thread details"
      className="w-full min-[1280px]:w-[296px] min-[1280px]:sticky min-[1280px]:top-[80px] shrink-0 space-y-4"
    >
      {/* Collapsed Source & Web row: three compact icon buttons with labels */}
      <section
        aria-label="Source and web actions"
        className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-3 space-y-3"
      >
        <div className="grid grid-cols-3 gap-2">
          {directSourceHref ? (
            <a
              href={directSourceHref}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${sourceLabel || 'source'}`}
              className={actionTileClass}
            >
              <ExternalLink
                className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF] shrink-0"
                aria-hidden="true"
              />
              <span>Open source</span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              title="Pasted thread has no source URL"
              className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EB] dark:border-[#242C34] bg-[#F7F8FA]/60 dark:bg-[#0D1116]/50 px-2 py-2.5 text-center text-[13px] leading-tight font-medium text-[#4B5563] dark:text-[#9BA6B2] opacity-55 cursor-not-allowed"
            >
              <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Open source</span>
            </button>
          )}

          {onSearchWeb ? (
            <button
              type="button"
              onClick={() => onSearchWeb(summary.title)}
              title="Search topic in Threadwise"
              className={actionTileClass}
            >
              <Search
                className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF] shrink-0"
                aria-hidden="true"
              />
              <span>Search in Threadwise</span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EB] dark:border-[#242C34] bg-[#F7F8FA]/60 dark:bg-[#0D1116]/50 px-2 py-2.5 text-center text-[13px] leading-tight font-medium text-[#4B5563] dark:text-[#9BA6B2] opacity-55 cursor-not-allowed"
            >
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Search in Threadwise</span>
            </button>
          )}

          <a
            href={topicGoogleUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Search Google"
            className={actionTileClass}
          >
            <Globe
              className="w-4 h-4 text-[#5B5BF0] dark:text-[#9696FF] shrink-0"
              aria-hidden="true"
            />
            <span>Search Google</span>
          </a>
        </div>

        {/* Friendly domain link chips (normal sans font, NOT monospace) */}
        {extractedLinks.length > 0 && (
          <div className="pt-2.5 border-t border-[#E7ECF0] dark:border-[#222A33]">
            <p className="text-[13px] font-medium text-[#4B5563] dark:text-[#9BA6B2] mb-2">
              Links in thread ({extractedLinks.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {extractedLinks.map((lnk) => (
                <a
                  key={lnk.url}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={lnk.url}
                  className="inline-flex items-center gap-1.5 max-w-full min-h-[30px] px-2.5 py-1 rounded-full border border-[#D4DBE2] dark:border-[#2C3642] bg-[#F7F8FA] dark:bg-[#0D1116] font-sans text-[13px] font-medium text-[#0F1419] dark:text-[#EFF3F6] hover:border-[#5B5BF0]/60 hover:text-[#4646D8] dark:hover:text-[#9696FF] transition-colors duration-150"
                >
                  <Link2
                    className="w-3.5 h-3.5 text-[#5B5BF0] dark:text-[#9696FF] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">{lnk.domain}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Mentioned in thread (sorted by mention count desc) */}
      {sortedMentions.length > 0 && (
        <section
          aria-labelledby="sidebar-mentioned-heading"
          className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4"
        >
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h2
              id="sidebar-mentioned-heading"
              className="text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6]"
            >
              Mentioned in thread
            </h2>
            <span className="text-[13px] text-[#4B5563] dark:text-[#9BA6B2] tabular-nums">
              {sortedMentions.length}
            </span>
          </div>
          <ul className="space-y-1.5">
            {sortedMentions.map((item) => {
              const iconColor = mentionColorMap.get(item.name) ?? '#5B5BF0';
              const sentimentStyle = getSentimentStyles(item.sentiment);
              const widthPct = Math.max(12, Math.round((item.count / maxCount) * 100));
              const isSelected = selectedMention === item.name;

              return (
                <li
                  key={item.name}
                  className={`group relative rounded-lg border-l-[3px] transition-colors duration-150 ${
                    isSelected
                      ? 'border-l-[#5B5BF0] bg-[#5B5BF0]/[0.08] dark:bg-[#5B5BF0]/[0.15]'
                      : 'border-l-transparent hover:bg-[#F3F5F8] dark:hover:bg-[#1B222A]'
                  }`}
                >
                  <div className="p-2.5">
                    <div className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: iconColor }}
                        className="w-7 h-7 rounded-lg shrink-0 mt-0.5 flex items-center justify-center text-white text-[13px] font-bold"
                      >
                        {item.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectMention(isSelected ? null : item.name)}
                            aria-pressed={isSelected}
                            className="text-left text-[14px] font-semibold leading-snug text-[#0F1419] dark:text-[#EFF3F6] hover:text-[#4646D8] dark:hover:text-[#9696FF] break-words min-w-0 transition-colors duration-150"
                          >
                            {item.name}
                          </button>
                          <a
                            href={buildGoogleSearchUrl(item.name)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Search Google"
                            aria-label={`Search Google for ${item.name}`}
                            className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[#4B5563] dark:text-[#9BA6B2] hover:text-[#4646D8] dark:hover:text-[#9696FF] hover:bg-[#5B5BF0]/10 dark:hover:bg-[#5B5BF0]/18 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-[opacity,color,background-color] duration-150 shrink-0"
                          >
                            <Search className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                          <SentimentDotLabel sentiment={item.sentiment} />
                          <span className="text-[13px] text-[#4B5563] dark:text-[#9BA6B2] tabular-nums">
                            {formatMentionCount(item.count)}
                          </span>
                        </div>

                        <div className="mt-2 h-1.5 w-full rounded-full bg-[#E5E9EE] dark:bg-[#222B35] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-[width] duration-200"
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor: sentimentStyle.accentHex,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Thread stats */}
      <section
        aria-labelledby="sidebar-stats-heading"
        className="rounded-xl border border-[#DCE2E7] dark:border-[#242C34] bg-[#FFFFFF] dark:bg-[#14191F] p-4"
      >
        <h2
          id="sidebar-stats-heading"
          className="text-[15px] font-bold text-[#0F1419] dark:text-[#EFF3F6] mb-3"
        >
          Thread stats
        </h2>
        <dl className="space-y-3 text-[13.5px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#4B5563] dark:text-[#9BA6B2]">Comments analyzed</dt>
            <dd className="font-semibold text-[#0F1419] dark:text-[#EFF3F6] tabular-nums font-mono">
              ~{summary.estimated_comments}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#4B5563] dark:text-[#9BA6B2]">Reading time saved</dt>
            <dd className="font-semibold text-[#0F1419] dark:text-[#EFF3F6] tabular-nums font-mono">
              {readingTimeSaved}
            </dd>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <dt className="text-[#4B5563] dark:text-[#9BA6B2]">Agreement level</dt>
              <dd className="font-semibold text-[#0F1419] dark:text-[#EFF3F6] tabular-nums font-mono">
                {summary.agreement_level}%
              </dd>
            </div>
            <div
              role="progressbar"
              aria-valuenow={summary.agreement_level}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Commenter agreement level"
              className="h-1.5 w-full rounded-full bg-[#E5E9EE] dark:bg-[#222B35] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-[#5B5BF0]"
                style={{ width: `${summary.agreement_level}%` }}
              />
            </div>
          </div>

          {totalMentioned > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <dt className="text-[#4B5563] dark:text-[#9BA6B2]">Item sentiment</dt>
                <dd className="text-[13px] font-medium text-[#374151] dark:text-[#CBD5DF] tabular-nums">
                  {[
                    sentimentCounts.positive > 0 ? `${sentimentCounts.positive} pos` : '',
                    sentimentCounts.mixed > 0 ? `${sentimentCounts.mixed} mix` : '',
                    sentimentCounts.negative > 0 ? `${sentimentCounts.negative} neg` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </dd>
              </div>
              <div
                aria-label="Mentioned items sentiment breakdown"
                className="h-1.5 w-full rounded-full bg-[#E5E9EE] dark:bg-[#222B35] overflow-hidden flex"
              >
                {sentimentCounts.positive > 0 && (
                  <div
                    className="h-full bg-[#16A34A]"
                    style={{ width: `${(sentimentCounts.positive / totalMentioned) * 100}%` }}
                  />
                )}
                {sentimentCounts.mixed > 0 && (
                  <div
                    className="h-full bg-[#D97706]"
                    style={{ width: `${(sentimentCounts.mixed / totalMentioned) * 100}%` }}
                  />
                )}
                {sentimentCounts.negative > 0 && (
                  <div
                    className="h-full bg-[#E11D48]"
                    style={{ width: `${(sentimentCounts.negative / totalMentioned) * 100}%` }}
                  />
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#E7ECF0] dark:border-[#222A33]">
            <dt className="text-[#4B5563] dark:text-[#9BA6B2]">Answered by</dt>
            <dd className="font-semibold text-[#0F1419] dark:text-[#EFF3F6]">{provider}</dd>
          </div>
        </dl>
      </section>
    </aside>
  );
}
