import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Highlighter,
  Layers,
  Link2,
  MessageSquare,
  Scale,
  Send,
} from 'lucide-react';
import {
  ERGO_CHAIR_SAMPLE_SUMMARY,
  LOCALIZED_CHAIR_SAMPLES,
  PINNED_THREAD_COMMENTS,
  SPLIT_CAMPS,
} from '../utils/ergoChairSample';
import { splitTextByHighlightTerms } from '../utils/threadParser';
import {
  BestAnswerGradientCard,
  usePrefersReducedMotion,
} from './ThreadVisualPrimitives';

interface LandingLightSectionsProps {
  onOpenWorkspace: () => void;
  onOpenPreview: () => void;
}

type FeatureTabId = 'best' | 'highlight' | 'splits' | 'comments';

interface ShowcaseQuoteCard {
  id: string;
  source: string;
  quote: string;
  author: string;
  meta: string;
  bcp47: string;
  avatarColor: string;
}

const ENGLISH_CARD_QUOTES: ShowcaseQuoteCard[] = [
  {
    id: 'q1',
    source: 'r/BuyItForLife',
    quote:
      '"Bought a 2014 Aeron from an office liquidator for $260 and it still feels brand new after three years of remote work."',
    author: 'u/ergo_desk',
    meta: '184 pts · Office worker',
    bcp47: 'en',
    avatarColor: '#5B5BF0',
  },
  {
    id: 'q2',
    source: 'r/BuyItForLife',
    quote:
      '"The Hyken mesh sags after 18 months if you sit in it eight hours a day, though Staples replaced mine once under warranty."',
    author: 'u/wfh_bench',
    meta: '97 pts · Remote dev',
    bcp47: 'en',
    avatarColor: '#16A34A',
  },
  {
    id: 'q3',
    source: 'r/BuyItForLife',
    quote:
      '"Look for office closures locally. Steelcase Amia and Leap V2 sit right around $200–$250 and the foam outlasts bonded leather."',
    author: 'u/liquidator_mike',
    meta: '73 pts · Buyer guide',
    bcp47: 'en',
    avatarColor: '#F25C1A',
  },
];

const INDIC_CARD_QUOTES: ShowcaseQuoteCard[] = [
  {
    id: 'hi',
    source: 'हिन्दी · r/BuyItForLife',
    quote: `“${LOCALIZED_CHAIR_SAMPLES[1].headline} ${LOCALIZED_CHAIR_SAMPLES[1].why}”`,
    author: 'u/ergo_desk',
    meta: '78% सहमति · 42 comments',
    bcp47: 'hi',
    avatarColor: '#F25C1A',
  },
  {
    id: 'kn',
    source: 'ಕನ್ನಡ · r/BuyItForLife',
    quote: `“${LOCALIZED_CHAIR_SAMPLES[2].headline} ${LOCALIZED_CHAIR_SAMPLES[2].why}”`,
    author: 'u/wfh_bench',
    meta: '78% ಒಮ್ಮತ · 42 comments',
    bcp47: 'kn',
    avatarColor: '#5B5BF0',
  },
  {
    id: 'ta',
    source: 'தமிழ் · r/BuyItForLife',
    quote: `“${LOCALIZED_CHAIR_SAMPLES[3].headline} ${LOCALIZED_CHAIR_SAMPLES[3].why}”`,
    author: 'u/liquidator_mike',
    meta: '78% ஒருமித்த கருத்து · 42 comments',
    bcp47: 'ta',
    avatarColor: '#16A34A',
  },
];

const LANGUAGE_MAP_BADGES = [
  {
    lang: 'English',
    native: 'English',
    note: 'Default summary & comments',
    bcp47: 'en',
    pos: 'top-8 left-[6%] sm:left-[12%]',
    dotColor: '#2563EB',
  },
  {
    lang: 'Hindi',
    native: 'हिन्दी',
    note: 'Devanagari script',
    bcp47: 'hi',
    pos: 'top-4 left-[36%] sm:left-[40%]',
    dotColor: '#F25C1A',
  },
  {
    lang: 'Kannada',
    native: 'ಕನ್ನಡ',
    note: 'Kannada script',
    bcp47: 'kn',
    pos: 'top-10 right-[6%] sm:right-[14%]',
    dotColor: '#16A34A',
  },
  {
    lang: 'Tamil',
    native: 'தமிழ்',
    note: 'Tamil script',
    bcp47: 'ta',
    pos: 'bottom-8 left-[16%] sm:left-[24%]',
    dotColor: '#7C3AED',
  },
  {
    lang: 'Telugu',
    native: 'తెలుగు',
    note: 'Telugu script',
    bcp47: 'te',
    pos: 'bottom-6 right-[14%] sm:right-[22%]',
    dotColor: '#D97706',
  },
];

function SectionKicker({ text }: { text: string }) {
  return (
    <div className="inline-flex items-center gap-3 text-[12px] font-medium tracking-[0.06em] text-[#EA580C]">
      <span className="w-7 h-px bg-[#E5E7EB]" aria-hidden="true" />
      <span>{text}</span>
      <span className="w-7 h-px bg-[#E5E7EB]" aria-hidden="true" />
    </div>
  );
}

function InlineHighlightPreview({ text, term }: { text: string; term: string }) {
  const segments = splitTextByHighlightTerms(text, [term]);
  return (
    <>
      {segments.map((seg, i) =>
        seg.highlighted ? (
          <mark
            key={i}
            className="rounded px-1 py-0.5 bg-[#FEF08A] text-[#111827] ring-1 ring-[#EAB308]/50 font-medium"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

export function LandingLightSections({
  onOpenWorkspace,
  onOpenPreview,
}: LandingLightSectionsProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [quoteSlide, setQuoteSlide] = useState<0 | 1>(0);
  const [activeTab, setActiveTab] = useState<FeatureTabId>('best');
  const [demoHighlightTerm, setDemoHighlightTerm] = useState('Aeron');

  const activeQuotes = quoteSlide === 0 ? ENGLISH_CARD_QUOTES : INDIC_CARD_QUOTES;

  return (
    <div className="bg-[#FAF9F7] text-[#111827]">
      {/* SECTION 2: Multi-language Reach & Attributed Quote Cards */}
      <section
        id="languages"
        aria-label="Supported languages and verified thread quotes"
        className="pt-20 pb-20 border-b border-[#EFECE6]"
      >
        <div className="max-w-[1060px] mx-auto px-5 sm:px-8">
          {/* Dotted global arc visual with floating language badges */}
          <div className="relative h-[220px] sm:h-[260px] max-w-[820px] mx-auto overflow-hidden">
            <svg
              aria-hidden="true"
              viewBox="0 0 800 260"
              className="w-full h-full opacity-35"
              fill="none"
            >
              {Array.from({ length: 11 }).map((_, row) =>
                Array.from({ length: 34 }).map((__, col) => {
                  const x = 40 + col * 22;
                  const y = 18 + row * 21;
                  const dx = (x - 400) / 360;
                  const dy = (y - 240) / 220;
                  if (dx * dx + dy * dy > 1) return null;
                  return (
                    <circle
                      key={`${row}-${col}`}
                      cx={x}
                      cy={y}
                      r="1.7"
                      fill="#EA580C"
                      fillOpacity={0.38}
                    />
                  );
                }),
              )}
            </svg>

            {LANGUAGE_MAP_BADGES.map((item) => (
              <div
                key={item.lang}
                lang={item.bcp47}
                className={`absolute ${item.pos} rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2 shadow-[0_8px_24px_-12px_rgba(17,24,39,0.12)] flex items-center gap-2.5`}
              >
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.dotColor }}
                />
                <div className="leading-tight">
                  <div className="text-[13.5px] font-semibold text-[#111827]">
                    {item.native}
                  </div>
                  <div className="text-[11.5px] text-[#6B7280]">{item.note}</div>
                </div>
              </div>
            ))}
          </div>

          {/* 3 Verified Quote Cards side-by-side (matching Image 1 top-right) */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-5">
            {activeQuotes.map((card) => (
              <article
                key={card.id}
                lang={card.bcp47}
                className="rounded-2xl border border-[#EAE7E1] bg-white p-6 flex flex-col justify-between gap-5 shadow-[0_10px_30px_-18px_rgba(17,24,39,0.08)]"
              >
                <div className="space-y-3.5">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-[#111827]">
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full bg-[#F25C1A] shrink-0"
                    />
                    <span>{card.source}</span>
                  </div>
                  <p className="text-[15.5px] leading-[1.6] text-[#1F2937] font-medium">
                    {card.quote}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 pt-2 border-t border-[#F3F4F6]">
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: card.avatarColor }}
                    className="w-8 h-8 rounded-full text-white text-[12px] font-semibold flex items-center justify-center shrink-0"
                  >
                    {card.author.replace(/^u\//, '').charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#111827] truncate">
                      {card.author}
                    </div>
                    <div className="text-[12px] text-[#6B7280] tabular-nums">
                      {card.meta}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Prev / Next arrows matching Image 1 */}
          <div className="mt-6 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setQuoteSlide((prev) => (prev === 0 ? 1 : 0))}
              aria-label="Show English or regional language cards"
              className="w-8 h-8 rounded-full border border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#F25C1A] hover:text-[#111827] flex items-center justify-center transition-colors duration-150 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setQuoteSlide((prev) => (prev === 0 ? 1 : 0))}
              aria-label="Switch verified quote language view"
              className="w-8 h-8 rounded-full border border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#F25C1A] hover:text-[#111827] flex items-center justify-center transition-colors duration-150 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 3: Interactive Features Grid Showcase (matching Image 1 middle-right) */}
      <section id="features" aria-labelledby="features-heading" className="py-20 border-b border-[#EFECE6]">
        <div className="max-w-[1000px] mx-auto px-5 sm:px-8">
          <div className="text-center max-w-[640px] mx-auto">
            <SectionKicker text="Features" />
            <h2
              id="features-heading"
              className="mt-3 font-display text-[32px] sm:text-[44px] font-semibold tracking-[-0.03em] leading-[1.1] text-[#111827] text-balance"
            >
              Long threads turned into clear answers
            </h2>
            <p className="mt-3 text-[16px] leading-[1.6] text-[#6B7280]">
              Explore the consensus verdict, highlight key terms across comments, compare opposing camps, and verify every source.
            </p>
          </div>

          {/* 4-Tab selector with bottom orange underline */}
          <div
            role="tablist"
            aria-label="Product feature previews"
            className="mt-9 flex flex-wrap items-center justify-center gap-6 border-b border-[#EAE7E1]"
          >
            {[
              { id: 'best' as const, label: 'Best answer', icon: Layers },
              { id: 'highlight' as const, label: 'Highlight keywords', icon: Highlighter },
              { id: 'splits' as const, label: 'Consensus & splits', icon: Scale },
              { id: 'comments' as const, label: 'Attributed comments', icon: MessageSquare },
            ].map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-3 inline-flex items-center gap-2 text-[14px] font-medium border-b-2 -mb-px transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? 'border-[#F25C1A] text-[#111827] font-semibold'
                      : 'border-transparent text-[#6B7280] hover:text-[#111827]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${isSelected ? 'text-[#F25C1A]' : 'text-[#9CA3AF]'}`}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Bordered Light Grid Showcase Box */}
          <div className="mt-7 rounded-2xl border border-[#EAE7E1] bg-white tw-light-grid p-6 sm:p-10 shadow-[0_14px_40px_-24px_rgba(17,24,39,0.1)]">
            {activeTab === 'best' && (
              <div className="max-w-[680px] mx-auto space-y-5">
                <BestAnswerGradientCard
                  badgeLabel="Best answer"
                  rightCaption="r/BuyItForLife · 42 comments"
                  metricHighlight="$250"
                  headline={ERGO_CHAIR_SAMPLE_SUMMARY.best_answer?.summary ?? ''}
                  why={ERGO_CHAIR_SAMPLE_SUMMARY.best_answer?.why}
                  reducedMotion={reducedMotion}
                />
                <p className="text-center text-[13.5px] text-[#6B7280]">
                  Top recommendation backed by 78% commenter consensus and replaceable hardware notes.
                </p>
              </div>
            )}

            {activeTab === 'highlight' && (
              <div className="max-w-[700px] mx-auto space-y-4">
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F7] px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#111827] mr-1">
                    <Highlighter className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
                    <span>Highlight:</span>
                  </span>
                  {['Aeron', '$260', 'Hyken', '$160'].map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => setDemoHighlightTerm(kw)}
                      aria-pressed={demoHighlightTerm === kw}
                      className={`px-3 py-1 rounded-full text-[12.5px] font-medium border cursor-pointer transition-colors ${
                        demoHighlightTerm === kw
                          ? 'bg-[#FEF08A] border-[#EAB308] text-[#111827]'
                          : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:border-[#F25C1A]'
                      }`}
                    >
                      {kw}
                    </button>
                  ))}
                </div>

                <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-3">
                  <p className="font-reading text-[17.5px] leading-[1.65] text-[#1F2937]">
                    <InlineHighlightPreview
                      text="Commenters favor hunting a used Herman Miller Aeron ($260 locally) over new sub-$200 mesh chairs. If buying new, the Staples Hyken drops to $160 on sale."
                      term={demoHighlightTerm}
                    />
                  </p>
                  <div className="pt-3 border-t border-[#F3F4F6] text-[14px] text-[#374151]">
                    <div className="text-[12.5px] text-[#6B7280] mb-1">
                      <strong className="text-[#111827]">u/ergo_desk</strong> · +184 pts · Source: r/BuyItForLife
                    </div>
                    <InlineHighlightPreview
                      text="Bought a 2014 Aeron from an office liquidator for $260 and it still feels brand new after three years of remote work."
                      term={demoHighlightTerm}
                    />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'splits' && (
              <div className="max-w-[740px] mx-auto grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-stretch gap-4">
                <div className="rounded-xl border border-[#2563EB]/25 bg-[#2563EB]/[0.04] p-5 space-y-2">
                  <div className="text-[14px] font-semibold text-[#1E3A8A]">
                    {SPLIT_CAMPS.aeron.name}
                  </div>
                  <p className="text-[14.5px] leading-relaxed text-[#1F2937]">
                    {SPLIT_CAMPS.aeron.stance}
                  </p>
                  <div className="pt-2 text-[12.5px] text-[#6B7280]">
                    u/ergo_desk · 184 pts · r/BuyItForLife
                  </div>
                </div>
                <div className="flex items-center justify-center">
                  <span className="px-2.5 py-1 rounded-full border border-[#E5E7EB] bg-white text-[12px] font-semibold text-[#4B5563]">
                    vs
                  </span>
                </div>
                <div className="rounded-xl border border-[#F25C1A]/30 bg-[#F25C1A]/[0.04] p-5 space-y-2">
                  <div className="text-[14px] font-semibold text-[#9A3412]">
                    {SPLIT_CAMPS.hyken.name}
                  </div>
                  <p className="text-[14.5px] leading-relaxed text-[#1F2937]">
                    {SPLIT_CAMPS.hyken.stance}
                  </p>
                  <div className="pt-2 text-[12.5px] text-[#6B7280]">
                    u/wfh_bench · 97 pts · r/BuyItForLife
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'comments' && (
              <div className="max-w-[720px] mx-auto divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white px-5">
                {PINNED_THREAD_COMMENTS.filter((c) => c.kind === 'signal')
                  .slice(0, 3)
                  .map((comment) => (
                    <div key={comment.id} className="py-4 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#6B7280]">
                        <span className="font-semibold text-[#111827]">
                          {comment.author}
                        </span>
                        <span className="font-mono tabular-nums text-[#F25C1A] font-medium">
                          +{comment.score} pts
                        </span>
                        <span>· {comment.age} ago</span>
                        <span>· Source: r/BuyItForLife</span>
                      </div>
                      <p className="text-[15px] leading-relaxed text-[#1F2937]">
                        {comment.body}
                      </p>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 4: How It Works — 3 Equal White Cards (matching Image 1 bottom-left) */}
      <section id="how-it-works" aria-labelledby="how-heading" className="py-20 border-b border-[#EFECE6]">
        <div className="max-w-[1060px] mx-auto px-5 sm:px-8">
          <div className="text-center max-w-[640px] mx-auto">
            <SectionKicker text="How it works" />
            <h2
              id="how-heading"
              className="mt-3 font-display text-[32px] sm:text-[44px] font-semibold tracking-[-0.03em] leading-[1.1] text-[#111827] text-balance"
            >
              A clearer way to read threads in 3 steps
            </h2>
            <p className="mt-3 text-[16px] leading-[1.6] text-[#6B7280]">
              Skip scrolling through off-topic jokes. Every verdict, split, and comment keeps its author and source.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Step 1 */}
            <article className="rounded-2xl border border-[#EAE7E1] bg-white p-6 flex flex-col justify-between gap-6">
              <div>
                <span className="inline-flex px-2.5 py-1 rounded-md border border-[#EAE7E1] bg-[#FAF9F7] text-[12px] font-semibold text-[#4B5563]">
                  Step 1
                </span>
                <h3 className="mt-4 font-display text-[19px] font-semibold text-[#111827]">
                  Paste a thread link or text
                </h3>
                <p className="mt-2 text-[14.5px] leading-[1.6] text-[#6B7280]">
                  Drop any Reddit link, forum thread URL, or copied discussion. Threadwise fetches the comment tree automatically.
                </p>
              </div>

              <div className="rounded-xl border border-[#EAE7E1] bg-[#FAF9F7] p-3.5 space-y-2.5">
                <div className="text-[11.5px] font-semibold text-[#4B5563] inline-flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#F25C1A]" aria-hidden="true" />
                  <span>Thread input</span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[12.5px] text-[#374151]">
                  <span className="truncate">reddit.com/r/BuyItForLife/chair...</span>
                  <span className="w-6 h-6 rounded-md bg-[#F25C1A] text-white flex items-center justify-center shrink-0">
                    <Send className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </article>

            {/* Step 2 */}
            <article className="rounded-2xl border border-[#EAE7E1] bg-white p-6 flex flex-col justify-between gap-6">
              <div>
                <span className="inline-flex px-2.5 py-1 rounded-md border border-[#EAE7E1] bg-[#FAF9F7] text-[12px] font-semibold text-[#4B5563]">
                  Step 2
                </span>
                <h3 className="mt-4 font-display text-[19px] font-semibold text-[#111827]">
                  Extract answer &amp; highlights
                </h3>
                <p className="mt-2 text-[14.5px] leading-[1.6] text-[#6B7280]">
                  We group consensus points, separate competing viewpoints, highlight key prices and products, and verify every quote.
                </p>
              </div>

              <div className="rounded-xl border border-[#EAE7E1] bg-[#FAF9F7] p-3.5 flex flex-col items-center gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] bg-white text-[12px] font-medium text-[#374151]">
                    78% agreement
                  </span>
                  <span className="px-2.5 py-1 rounded-lg border border-[#E5E7EB] bg-white text-[12px] font-medium text-[#374151]">
                    2 splits
                  </span>
                </div>
                <div className="w-px h-3 bg-[#D1D5DB]" aria-hidden="true" />
                <span className="px-3 py-1.5 rounded-lg border border-[#F25C1A]/35 bg-[#F25C1A]/10 text-[12px] font-semibold text-[#C2410C] inline-flex items-center gap-1.5">
                  <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Keywords highlighted</span>
                </span>
              </div>
            </article>

            {/* Step 3 */}
            <article className="rounded-2xl border border-[#EAE7E1] bg-white p-6 flex flex-col justify-between gap-6">
              <div>
                <span className="inline-flex px-2.5 py-1 rounded-md border border-[#EAE7E1] bg-[#FAF9F7] text-[12px] font-semibold text-[#4B5563]">
                  Step 3
                </span>
                <h3 className="mt-4 font-display text-[19px] font-semibold text-[#111827]">
                  Read prose with real sources
                </h3>
                <p className="mt-2 text-[14.5px] leading-[1.6] text-[#6B7280]">
                  70% open reading prose, 30% quick summary tiles, plus attributed comments showing who spoke and where.
                </p>
              </div>

              <div className="rounded-xl border border-[#EAE7E1] bg-[#FAF9F7] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#111827]">u/ergo_desk · +184 pts</span>
                  <span className="text-[#16A34A] inline-flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    r/BuyItForLife
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenPreview}
                  className="w-full py-2 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#F25C1A] text-[12.5px] font-semibold text-[#111827] transition-colors cursor-pointer"
                >
                  Open sample breakdown
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* SECTION 5: Closing CTA & Quiet Footer */}
      <section aria-labelledby="closing-cta-heading" className="py-20">
        <div className="max-w-[720px] mx-auto px-5 sm:px-8 text-center">
          <SectionKicker text="Get started" />
          <h2
            id="closing-cta-heading"
            className="mt-3 font-display text-[34px] sm:text-[46px] font-semibold tracking-[-0.03em] leading-[1.08] text-[#111827] text-balance"
          >
            Read less noise. Keep the facts.
          </h2>
          <p className="mt-3 text-[16px] leading-[1.6] text-[#6B7280]">
            Summarize long discussions in five languages with highlighted terms, attributed comments, and clickable sources.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="px-6 py-3 rounded-lg bg-[#F25C1A] hover:bg-[#EA580C] text-white text-[14.5px] font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
            >
              Try Threadwise
            </button>
            <button
              type="button"
              onClick={onOpenPreview}
              className="px-6 py-3 rounded-lg border border-[#D1D5DB] bg-white hover:border-[#111827] text-[#111827] text-[14.5px] font-semibold active:scale-[0.98] transition-[border-color,transform] duration-150 cursor-pointer"
            >
              Live preview
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
