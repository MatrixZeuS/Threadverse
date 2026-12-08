import { CheckCircle2, MinusCircle, XCircle } from 'lucide-react';
import type { ActualProvider, Sentiment, ThreadSummary } from '../types/thread';
import { getMentionColor, getSentimentStyles } from '../utils/categoryTheme';
import { estimateReadingTimeSaved } from '../utils/threadParser';

interface SidebarPanelsProps {
  summary: ThreadSummary | null;
  provider: ActualProvider | null;
  sourceText: string;
  isLoading?: boolean;
  selectedMention: string | null;
  onSelectMention: (name: string | null) => void;
}

function SentimentLabel({ sentiment }: { sentiment: Sentiment }) {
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
    <span className={`inline-flex items-center gap-1 text-[13px] font-medium shrink-0 ${textColor}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}

export function SidebarPanels({
  summary,
  provider,
  sourceText,
  isLoading = false,
  selectedMention,
  onSelectMention,
}: SidebarPanelsProps) {
  if (isLoading) {
    return (
      <aside
        aria-label="Thread details"
        className="w-full min-[900px]:w-[320px] min-[900px]:sticky min-[900px]:top-[84px] shrink-0 space-y-4"
      >
        <div className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-4 space-y-3">
          <div className="skeleton-pulse h-4 w-40 rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
          <div className="skeleton-pulse h-14 w-full rounded-[12px] bg-[#F6F7F8] dark:bg-[#0E1113]" />
          <div className="skeleton-pulse h-14 w-full rounded-[12px] bg-[#F6F7F8] dark:bg-[#0E1113]" />
        </div>
        <div className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-4 space-y-3">
          <div className="skeleton-pulse h-4 w-28 rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
          <div className="skeleton-pulse h-4 w-full rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
          <div className="skeleton-pulse h-4 w-5/6 rounded bg-[#EEF1F4] dark:bg-[#2A3236]" />
        </div>
      </aside>
    );
  }

  if (!summary || !provider) {
    return null;
  }

  const maxCount = summary.mentioned_items.reduce(
    (max, item) => Math.max(max, item.count),
    1,
  );
  const readingTimeSaved = estimateReadingTimeSaved(sourceText, summary);

  const sentimentCounts = summary.mentioned_items.reduce(
    (acc, item) => {
      acc[item.sentiment] += 1;
      return acc;
    },
    { positive: 0, mixed: 0, negative: 0 },
  );
  const totalMentioned = summary.mentioned_items.length;

  return (
    <aside
      aria-label="Thread details"
      className="w-full min-[900px]:w-[320px] min-[900px]:sticky min-[900px]:top-[84px] shrink-0 space-y-4"
    >
      {/* Mentioned in the thread */}
      {summary.mentioned_items.length > 0 && (
        <section
          aria-labelledby="sidebar-mentioned-heading"
          className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-4"
        >
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h2
              id="sidebar-mentioned-heading"
              className="text-[15px] font-bold text-[#11161A] dark:text-[#F2F5F7]"
            >
              Mentioned in the thread
            </h2>
            <span className="text-[13px] text-[#626F77] dark:text-[#7F8C94]">
              Click to inspect
            </span>
          </div>
          <ul className="space-y-2">
            {summary.mentioned_items.map((item) => {
              const iconColor = getMentionColor(item.name);
              const sentimentStyle = getSentimentStyles(item.sentiment);
              const widthPct = Math.max(12, Math.round((item.count / maxCount) * 100));
              const countLabel =
                item.count === 1 ? 'mentioned 1 time' : `mentioned ${item.count} times`;
              const isSelected = selectedMention === item.name;

              return (
                <li
                  key={item.name}
                  className="pt-2 first:pt-0 border-t first:border-t-0 border-[#E1E5E8] dark:border-[#2A3236]"
                >
                  <button
                    type="button"
                    onClick={() => onSelectMention(isSelected ? null : item.name)}
                    aria-pressed={isSelected}
                    className={`w-full min-h-[44px] text-left rounded-[12px] p-2 transition-colors ${
                      isSelected
                        ? 'bg-[#FF4500]/[0.08] ring-1 ring-[#FF4500]/50'
                        : 'hover:bg-[#F6F7F8] dark:hover:bg-[#1E2529]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: iconColor }}
                        className="w-7 h-7 rounded-lg shrink-0 mt-0.5 flex items-center justify-center text-white text-[13px] font-bold"
                      >
                        {item.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-bold text-[#11161A] dark:text-[#F2F5F7] truncate">
                            {item.name}
                          </span>
                          <SentimentLabel sentiment={item.sentiment} />
                        </div>
                        {item.note && (
                          <p className="mt-1 text-[13px] text-[#3B444B] dark:text-[#B8C2C8] line-clamp-1">
                            {item.note}
                          </p>
                        )}
                        <div className="mt-2 flex items-center gap-2.5">
                          <div className="flex-1 h-1.5 rounded-full bg-[#EEF1F4] dark:bg-[#2A3236] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${widthPct}%`,
                                backgroundColor: sentimentStyle.accentHex,
                              }}
                            />
                          </div>
                          <span className="text-[13px] font-medium text-[#626F77] dark:text-[#7F8C94] tabular-nums shrink-0">
                            {countLabel}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Thread stats */}
      <section
        aria-labelledby="sidebar-stats-heading"
        className="rounded-[16px] border border-[#E1E5E8] dark:border-[#2A3236] bg-[#FFFFFF] dark:bg-[#161B1E] p-4"
      >
        <h2
          id="sidebar-stats-heading"
          className="text-[15px] font-bold text-[#11161A] dark:text-[#F2F5F7] mb-3.5"
        >
          Thread stats
        </h2>
        <dl className="space-y-3 text-[14px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#626F77] dark:text-[#7F8C94]">Comments analyzed</dt>
            <dd className="font-semibold text-[#11161A] dark:text-[#F2F5F7] tabular-nums font-mono">
              ~{summary.estimated_comments}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2">
            <dt className="text-[#626F77] dark:text-[#7F8C94]">Reading time saved</dt>
            <dd className="font-semibold text-[#11161A] dark:text-[#F2F5F7] tabular-nums font-mono">
              {readingTimeSaved}
            </dd>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <dt className="text-[#626F77] dark:text-[#7F8C94]">Agreement level</dt>
              <dd className="font-semibold text-[#11161A] dark:text-[#F2F5F7] tabular-nums font-mono">
                {summary.agreement_level}%
              </dd>
            </div>
            <div
              role="progressbar"
              aria-valuenow={summary.agreement_level}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Commenter agreement level"
              className="h-2 w-full rounded-full bg-[#EEF1F4] dark:bg-[#2A3236] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-[#FF4500]"
                style={{ width: `${summary.agreement_level}%` }}
              />
            </div>
          </div>

          {totalMentioned > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <dt className="text-[#626F77] dark:text-[#7F8C94]">Item sentiment</dt>
                <dd className="text-[13px] font-medium text-[#3B444B] dark:text-[#B8C2C8] tabular-nums font-mono">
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
                className="h-2 w-full rounded-full bg-[#EEF1F4] dark:bg-[#2A3236] overflow-hidden flex"
              >
                {sentimentCounts.positive > 0 && (
                  <div
                    className="h-full bg-[#3DDC84]"
                    style={{ width: `${(sentimentCounts.positive / totalMentioned) * 100}%` }}
                  />
                )}
                {sentimentCounts.mixed > 0 && (
                  <div
                    className="h-full bg-[#FFD166]"
                    style={{ width: `${(sentimentCounts.mixed / totalMentioned) * 100}%` }}
                  />
                )}
                {sentimentCounts.negative > 0 && (
                  <div
                    className="h-full bg-[#FF5C7A]"
                    style={{ width: `${(sentimentCounts.negative / totalMentioned) * 100}%` }}
                  />
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E1E5E8] dark:border-[#2A3236]">
            <dt className="text-[#626F77] dark:text-[#7F8C94]">Answered by</dt>
            <dd className="font-semibold text-[#11161A] dark:text-[#F2F5F7]">{provider}</dd>
          </div>
        </dl>
      </section>
    </aside>
  );
}
