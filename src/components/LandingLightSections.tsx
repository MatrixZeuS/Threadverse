import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { setWillChange, waitForGsapAndFonts } from '../utils/gsapMotion';
import {
  computeStepLitStates,
  getFeatureStaggerOffsetsMs,
  getLanguageIndexFromProgress,
} from '../utils/landingMotion';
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

const FEATURE_TABS: { id: FeatureTabId; label: string; icon: typeof Layers }[] = [
  { id: 'best', label: 'Best answer', icon: Layers },
  { id: 'highlight', label: 'Highlight keywords', icon: Highlighter },
  { id: 'splits', label: 'Consensus & splits', icon: Scale },
  { id: 'comments', label: 'Attributed comments', icon: MessageSquare },
];

const SUPPORTING_CARD_QUOTES: ShowcaseQuoteCard[] = [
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
      <span data-kicker-line className="w-7 h-px bg-[#E5E7EB]" aria-hidden="true" />
      <span>{text}</span>
      <span data-kicker-line className="w-7 h-px bg-[#E5E7EB]" aria-hidden="true" />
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
  const rootRef = useRef<HTMLDivElement | null>(null);
  const languagesSectionRef = useRef<HTMLElement | null>(null);
  const langArcRef = useRef<HTMLDivElement | null>(null);
  const featuresSectionRef = useRef<HTMLElement | null>(null);
  const featuresHeaderRef = useRef<HTMLDivElement | null>(null);
  const featuresBoxRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<FeatureTabId, HTMLButtonElement | null>>({
    best: null,
    highlight: null,
    splits: null,
    comments: null,
  });
  const howSectionRef = useRef<HTMLElement | null>(null);
  const howHeaderRef = useRef<HTMLDivElement | null>(null);
  const howGridRef = useRef<HTMLDivElement | null>(null);
  const howLineXRef = useRef<HTMLSpanElement | null>(null);
  const howLineYRef = useRef<HTMLSpanElement | null>(null);
  const liveSampleSectionRef = useRef<HTMLElement | null>(null);

  // Language morph state (English -> Hindi -> Kannada -> Tamil -> Telugu)
  const [activeLangIdx, setActiveLangIdx] = useState(0);
  const [morphVisible, setMorphVisible] = useState(true);
  const [morphHeight, setMorphHeight] = useState<number | undefined>(undefined);
  const morphInnerRef = useRef<HTMLDivElement | null>(null);
  const morphTargetRef = useRef(0);
  const morphTimerRef = useRef<number | null>(null);

  const [activeTab, setActiveTab] = useState<FeatureTabId>('best');
  const [tabIndicator, setTabIndicator] = useState<{ x: number; scaleX: number }>({
    x: 0,
    scaleX: 1,
  });
  const [demoHighlightTerm, setDemoHighlightTerm] = useState('Aeron');
  const [litSteps, setLitSteps] = useState<boolean[]>([true, false, false]);
  const featuresEnteredRef = useRef(false);

  const updateTabIndicator = useCallback((tabId: FeatureTabId) => {
    const btn = tabRefs.current[tabId];
    if (!btn) return;
    setTabIndicator({
      x: btn.offsetLeft,
      scaleX: btn.offsetWidth / 100,
    });
  }, []);

  useLayoutEffect(() => {
    updateTabIndicator(activeTab);
  }, [activeTab, updateTabIndicator]);

  useEffect(() => {
    const onResize = () => updateTabIndicator(activeTab);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [activeTab, updateTabIndicator]);

  // Trigger clean 350ms crossfade + smooth height measurement when language changes
  const transitionToLanguage = (nextIdx: number) => {
    const safeIdx = ((nextIdx % LOCALIZED_CHAIR_SAMPLES.length) + LOCALIZED_CHAIR_SAMPLES.length) % LOCALIZED_CHAIR_SAMPLES.length;
    if (safeIdx === morphTargetRef.current) return;
    morphTargetRef.current = safeIdx;

    if (reducedMotion) {
      setActiveLangIdx(safeIdx);
      setMorphVisible(true);
      return;
    }

    if (morphTimerRef.current) {
      window.clearTimeout(morphTimerRef.current);
    }

    setMorphVisible(false);
    morphTimerRef.current = window.setTimeout(() => {
      setActiveLangIdx(safeIdx);
      setMorphVisible(true);
    }, 175);
  };

  useLayoutEffect(() => {
    const node = morphInnerRef.current;
    if (!node) return;
    setMorphHeight(node.scrollHeight);
  }, [activeLangIdx]);

  useEffect(() => {
    return () => {
      if (morphTimerRef.current) window.clearTimeout(morphTimerRef.current);
    };
  }, []);

  // GSAP + ScrollTrigger choreography across ALL Sections (2 -> 5)
  useEffect(() => {
    let cancelled = false;
    let ctxRevert: (() => void) | null = null;

    const init = async () => {
      const runtime = await waitForGsapAndFonts();
      if (cancelled || !runtime || !rootRef.current) return;

      const { gsap, ScrollTrigger } = runtime;
      const rootEl = rootRef.current;

      if (reducedMotion) {
        setLitSteps([true, true, true]);
        return;
      }

      const ctx = gsap.context(() => {
        // SECTION 2: LANGUAGES — Globe arc parallax + floating badge stagger + quote card reveals + scroll morph
        if (languagesSectionRef.current) {
          const langBadges = Array.from(
            languagesSectionRef.current.querySelectorAll<HTMLElement>('[data-lang-badge]'),
          );
          const langCards = Array.from(
            languagesSectionRef.current.querySelectorAll<HTMLElement>('[data-lang-card]'),
          );
          const langControls = languagesSectionRef.current.querySelector<HTMLElement>('[data-lang-controls]');

          if (langArcRef.current) {
            const arcSvg = langArcRef.current.querySelector<SVGSVGElement>('svg');
            if (arcSvg) {
              gsap.fromTo(
                arcSvg,
                { opacity: 0, scale: 0.94, y: 18 },
                {
                  opacity: 0.35,
                  scale: 1,
                  y: 0,
                  duration: 0.75,
                  ease: 'power3.out',
                  scrollTrigger: {
                    trigger: langArcRef.current,
                    start: 'top 90%',
                    once: true,
                  },
                },
              );
              gsap.to(arcSvg, {
                y: -16,
                ease: 'none',
                scrollTrigger: {
                  trigger: languagesSectionRef.current,
                  start: 'top bottom',
                  end: 'bottom top',
                  scrub: 0.5,
                },
              });
            }
          }

          if (langBadges.length > 0) {
            setWillChange(langBadges, 'transform, opacity');
            gsap.fromTo(
              langBadges,
              { opacity: 0, y: 18, scale: 0.92 },
              {
                opacity: 1,
                y: 0,
                scale: 1,
                duration: 0.52,
                stagger: { each: 0.075, from: 'center' },
                ease: 'back.out(1.3)',
                clearProps: 'transform,opacity',
                scrollTrigger: {
                  trigger: langArcRef.current || languagesSectionRef.current,
                  start: 'top 86%',
                  once: true,
                },
                onComplete: () => {
                  langBadges.forEach((b) => {
                    b.style.willChange = 'auto';
                  });
                },
              },
            );
          }

          if (langCards.length > 0) {
            setWillChange(langCards, 'transform, opacity');
            gsap.fromTo(
              langCards,
              { opacity: 0, y: 26 },
              {
                opacity: 1,
                y: 0,
                duration: 0.55,
                stagger: 0.09,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
                scrollTrigger: {
                  trigger: langCards[0],
                  start: 'top 90%',
                  once: true,
                },
                onComplete: () => {
                  langCards.forEach((c) => {
                    c.style.willChange = 'auto';
                  });
                },
              },
            );
          }

          if (langControls) {
            gsap.fromTo(
              langControls,
              { opacity: 0, y: 10 },
              {
                opacity: 1,
                y: 0,
                duration: 0.4,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
                scrollTrigger: {
                  trigger: langControls,
                  start: 'top 94%',
                  once: true,
                },
              },
            );
          }

          // Scrubbed active language progression across 5 languages
          ScrollTrigger.create({
            trigger: languagesSectionRef.current,
            start: 'top 76%',
            end: 'bottom 28%',
            onUpdate: (self: { progress: number }) => {
              const nextIdx = getLanguageIndexFromProgress(
                self.progress,
                LOCALIZED_CHAIR_SAMPLES.length,
              );
              transitionToLanguage(nextIdx);
            },
          });
        }

        // SECTION 3: FEATURES — Header reveal + tab bar stagger + showcase frame + uneven card stagger
        if (featuresSectionRef.current) {
          if (featuresHeaderRef.current) {
            const kickerLines = Array.from(
              featuresHeaderRef.current.querySelectorAll<HTMLElement>('[data-kicker-line]'),
            );
            const headerEls = Array.from(
              featuresHeaderRef.current.querySelectorAll<HTMLElement>('[data-section-fade]'),
            );
            if (kickerLines.length) {
              gsap.fromTo(
                kickerLines,
                { scaleX: 0 },
                {
                  scaleX: 1,
                  duration: 0.5,
                  ease: 'power3.out',
                  scrollTrigger: {
                    trigger: featuresHeaderRef.current,
                    start: 'top 90%',
                    once: true,
                  },
                },
              );
            }
            if (headerEls.length) {
              gsap.fromTo(
                headerEls,
                { opacity: 0, y: 20 },
                {
                  opacity: 1,
                  y: 0,
                  duration: 0.55,
                  stagger: 0.085,
                  ease: 'power3.out',
                  clearProps: 'transform,opacity',
                  scrollTrigger: {
                    trigger: featuresHeaderRef.current,
                    start: 'top 90%',
                    once: true,
                  },
                },
              );
            }
          }

          const tabButtons = Array.from(
            featuresSectionRef.current.querySelectorAll<HTMLElement>('[data-features-tab]'),
          );
          if (tabButtons.length) {
            gsap.fromTo(
              tabButtons,
              { opacity: 0, y: 12 },
              {
                opacity: 1,
                y: 0,
                duration: 0.42,
                stagger: 0.055,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
                scrollTrigger: {
                  trigger: tabButtons[0],
                  start: 'top 90%',
                  once: true,
                },
              },
            );
          }

          if (featuresBoxRef.current) {
            gsap.fromTo(
              featuresBoxRef.current,
              { opacity: 0, y: 22, scale: 0.985 },
              {
                opacity: 1,
                y: 0,
                scale: 1,
                duration: 0.55,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
                scrollTrigger: {
                  trigger: featuresBoxRef.current,
                  start: 'top 92%',
                  once: true,
                },
              },
            );

            const cards = Array.from(
              featuresBoxRef.current.querySelectorAll<HTMLElement>('[data-feature-card]'),
            );
            if (cards.length > 0) {
              const offsets = getFeatureStaggerOffsetsMs(cards.length);
              gsap.set(cards, {
                opacity: 0,
                x: (idx: number) => (idx % 3 === 0 ? -18 : idx % 3 === 2 ? 18 : 0),
                y: (idx: number) => (idx % 3 === 1 ? 18 : 8),
              });

              ScrollTrigger.create({
                trigger: featuresBoxRef.current,
                start: 'top 90%',
                once: true,
                onEnter: () => {
                  featuresEnteredRef.current = true;
                  setWillChange(cards, 'transform, opacity');
                  cards.forEach((card, idx) => {
                    gsap.to(card, {
                      opacity: 1,
                      x: 0,
                      y: 0,
                      duration: idx % 2 === 0 ? 0.6 : 0.48,
                      delay: (offsets[idx] ?? 0) / 1000,
                      ease: 'power3.out',
                      clearProps: 'transform,opacity',
                      onComplete: () => {
                        card.style.willChange = 'auto';
                      },
                    });
                  });
                },
              });
            }
          }
        }

        // SECTION 4: HOW IT WORKS — Header reveal + 3 card entrance + scrubbed orange line lighting steps
        if (howSectionRef.current && howGridRef.current) {
          if (howHeaderRef.current) {
            const kickerLines = Array.from(
              howHeaderRef.current.querySelectorAll<HTMLElement>('[data-kicker-line]'),
            );
            const headerEls = Array.from(
              howHeaderRef.current.querySelectorAll<HTMLElement>('[data-section-fade]'),
            );
            if (kickerLines.length) {
              gsap.fromTo(
                kickerLines,
                { scaleX: 0 },
                {
                  scaleX: 1,
                  duration: 0.5,
                  ease: 'power3.out',
                  scrollTrigger: {
                    trigger: howHeaderRef.current,
                    start: 'top 90%',
                    once: true,
                  },
                },
              );
            }
            if (headerEls.length) {
              gsap.fromTo(
                headerEls,
                { opacity: 0, y: 20 },
                {
                  opacity: 1,
                  y: 0,
                  duration: 0.55,
                  stagger: 0.085,
                  ease: 'power3.out',
                  clearProps: 'transform,opacity',
                  scrollTrigger: {
                    trigger: howHeaderRef.current,
                    start: 'top 90%',
                    once: true,
                  },
                },
              );
            }
          }

          const stepCards = Array.from(
            howGridRef.current.querySelectorAll<HTMLElement>('[data-how-card]'),
          );
          if (stepCards.length) {
            setWillChange(stepCards, 'transform, opacity');
            gsap.fromTo(
              stepCards,
              { opacity: 0, y: 26, scale: 0.97 },
              {
                opacity: 1,
                y: 0,
                scale: 1,
                duration: 0.55,
                stagger: 0.1,
                ease: 'power3.out',
                clearProps: 'transform,opacity',
                scrollTrigger: {
                  trigger: howGridRef.current,
                  start: 'top 88%',
                  once: true,
                },
                onComplete: () => {
                  stepCards.forEach((c) => {
                    c.style.willChange = 'auto';
                  });
                },
              },
            );
          }

          if (howLineXRef.current) {
            gsap.set(howLineXRef.current, { scaleX: 0, transformOrigin: 'left center' });
          }
          if (howLineYRef.current) {
            gsap.set(howLineYRef.current, { scaleY: 0, transformOrigin: 'top center' });
          }
          setLitSteps([false, false, false]);

          ScrollTrigger.create({
            trigger: howGridRef.current,
            start: 'top 78%',
            end: 'bottom 58%',
            scrub: 0.35,
            onToggle: ({ isActive }: { isActive: boolean }) => {
              setWillChange([howLineXRef.current, howLineYRef.current], isActive ? 'transform' : 'auto');
            },
            onUpdate: (self: { progress: number }) => {
              const p = Math.max(0, Math.min(1, self.progress));
              if (howLineXRef.current) {
                gsap.set(howLineXRef.current, { scaleX: p });
              }
              if (howLineYRef.current) {
                gsap.set(howLineYRef.current, { scaleY: p });
              }
              const nextLit = computeStepLitStates(p, [0.12, 0.48, 0.84]);
              setLitSteps((prev) =>
                prev[0] === nextLit[0] && prev[1] === nextLit[1] && prev[2] === nextLit[2]
                  ? prev
                  : nextLit,
              );
            },
          });
        }

        // SECTION 5: LIVE SAMPLE — plays once when entering view; resets only if scrolled far away & back
        if (liveSampleSectionRef.current) {
          const kickerLines = Array.from(
            liveSampleSectionRef.current.querySelectorAll<HTMLElement>('[data-kicker-line]'),
          );
          const items = Array.from(
            liveSampleSectionRef.current.querySelectorAll<HTMLElement>('[data-live-sample-item]'),
          );
          if (items.length > 0) {
            let played = false;
            const setInitial = () => {
              gsap.set(items, { opacity: 0, y: 18 });
              if (kickerLines.length) gsap.set(kickerLines, { scaleX: 0 });
            };
            setInitial();

            const playOnce = () => {
              if (played) return;
              played = true;
              setWillChange(items, 'transform, opacity');
              if (kickerLines.length) {
                gsap.to(kickerLines, { scaleX: 1, duration: 0.5, ease: 'power3.out' });
              }
              items.forEach((el, idx) => {
                gsap.to(el, {
                  opacity: 1,
                  y: 0,
                  duration: idx === 1 ? 0.6 : 0.48,
                  delay: idx * 0.085,
                  ease: 'power3.out',
                  clearProps: 'transform,opacity',
                  onComplete: () => {
                    el.style.willChange = 'auto';
                  },
                });
              });
            };

            ScrollTrigger.create({
              trigger: liveSampleSectionRef.current,
              start: 'top 86%',
              onEnter: playOnce,
              onEnterBack: playOnce,
            });

            // Only reset if the user scrolls far away above viewport
            ScrollTrigger.create({
              trigger: liveSampleSectionRef.current,
              start: 'top 150%',
              onLeaveBack: () => {
                if (played) {
                  played = false;
                  setInitial();
                }
              },
            });
          }
        }
      }, rootEl);

      ctxRevert = () => ctx.revert();
      ScrollTrigger.refresh();
    };

    init();
    return () => {
      cancelled = true;
      ctxRevert?.();
    };
  }, [reducedMotion]);

  // Animate newly mounted tab cards in #features with the same uneven directional stagger
  useEffect(() => {
    if (!featuresEnteredRef.current || reducedMotion || !featuresBoxRef.current || !window.gsap) {
      return;
    }
    const gsap = window.gsap;
    const cards = Array.from(
      featuresBoxRef.current.querySelectorAll<HTMLElement>('[data-feature-card]'),
    );
    if (cards.length === 0) return;

    const offsets = getFeatureStaggerOffsetsMs(cards.length);
    setWillChange(cards, 'transform, opacity');
    cards.forEach((card, idx) => {
      gsap.fromTo(
        card,
        {
          opacity: 0,
          x: idx % 3 === 0 ? -14 : idx % 3 === 2 ? 14 : 0,
          y: idx % 3 === 1 ? 14 : 6,
        },
        {
          opacity: 1,
          x: 0,
          y: 0,
          duration: 0.36,
          delay: (offsets[idx] ?? 0) / 1000,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          onComplete: () => {
            card.style.willChange = 'auto';
          },
        },
      );
    });
  }, [activeTab, reducedMotion]);

  const activeVariant = LOCALIZED_CHAIR_SAMPLES[activeLangIdx] ?? LOCALIZED_CHAIR_SAMPLES[0];
  const leadCard: ShowcaseQuoteCard = {
    id: `morph-${activeVariant.bcp47}`,
    source: `${activeVariant.nativeLabel} · r/BuyItForLife`,
    quote: `“${activeVariant.headline} ${activeVariant.why}”`,
    author: 'u/ergo_desk',
    meta: `${activeVariant.consensusLabel} · 42 comments`,
    bcp47: activeVariant.bcp47,
    avatarColor: '#5B5BF0',
  };
  const visibleQuotes: ShowcaseQuoteCard[] = [leadCard, ...SUPPORTING_CARD_QUOTES];

  return (
    <div ref={rootRef} className="bg-[#FAF9F7] text-[#111827]">
      {/* SECTION 2: Multi-language Reach & Attributed Quote Cards */}
      <section
        ref={languagesSectionRef}
        id="languages"
        aria-label="Supported languages and verified thread quotes"
        className="pt-20 pb-20 border-b border-[#EFECE6]"
      >
        <div className="max-w-[1060px] mx-auto px-5 sm:px-8">
          {/* Dotted global arc visual with floating language badges */}
          <div ref={langArcRef} className="relative h-[220px] sm:h-[260px] max-w-[820px] mx-auto overflow-hidden">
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

            {LANGUAGE_MAP_BADGES.map((item, idx) => {
              const isCurrent = idx === activeLangIdx;
              return (
                <button
                  key={item.lang}
                  type="button"
                  data-lang-badge
                  lang={item.bcp47}
                  onClick={() => transitionToLanguage(idx)}
                  aria-pressed={isCurrent}
                  className={`absolute ${item.pos} rounded-xl border bg-white px-3.5 py-2 shadow-[0_8px_24px_-12px_rgba(17,24,39,0.12)] flex items-center gap-2.5 text-left transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                    isCurrent
                      ? 'border-[#F25C1A]/55 scale-[1.05]'
                      : 'border-[#EAE7E1] scale-100 hover:-translate-y-[2px]'
                  }`}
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
                </button>
              );
            })}
          </div>

          {/* 3 Verified Quote Cards side-by-side (lead card morphs smoothly across 5 languages) */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
            {visibleQuotes.map((card, idx) => {
              const isMorphCard = idx === 0;
              return (
                <article
                  key={isMorphCard ? 'morph-sample-card' : card.id}
                  data-lang-card
                  lang={card.bcp47}
                  className="tw-hero-btn-lift rounded-2xl border border-[#EAE7E1] bg-white p-6 flex flex-col justify-between gap-5 shadow-[0_10px_30px_-18px_rgba(17,24,39,0.08)]"
                >
                  <div
                    className={isMorphCard ? 'tw-lang-morph-wrap overflow-hidden' : ''}
                    style={
                      isMorphCard
                        ? {
                            height: morphHeight ? `${morphHeight}px` : 'auto',
                            opacity: morphVisible ? 1 : 0,
                          }
                        : undefined
                    }
                  >
                    <div ref={isMorphCard ? morphInnerRef : undefined} className="space-y-3.5">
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
              );
            })}
          </div>

          {/* Prev / Next arrows */}
          <div data-lang-controls className="mt-6 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => transitionToLanguage(activeLangIdx - 1)}
              aria-label="Previous sample language"
              className="tw-hero-btn-lift w-8 h-8 rounded-full border border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#F25C1A] hover:text-[#111827] flex items-center justify-center transition-colors duration-150 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => transitionToLanguage(activeLangIdx + 1)}
              aria-label="Next sample language"
              className="tw-hero-btn-lift w-8 h-8 rounded-full border border-[#E5E7EB] bg-white text-[#4B5563] hover:border-[#F25C1A] hover:text-[#111827] flex items-center justify-center transition-colors duration-150 cursor-pointer"
            >
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 3: Interactive Features Grid Showcase */}
      <section id="features" ref={featuresSectionRef} aria-labelledby="features-heading" className="py-20 border-b border-[#EFECE6]">
        <div className="max-w-[1000px] mx-auto px-5 sm:px-8">
          <div ref={featuresHeaderRef} className="text-center max-w-[640px] mx-auto">
            <div data-section-fade>
              <SectionKicker text="Features" />
            </div>
            <h2
              id="features-heading"
              data-section-fade
              className="mt-3 font-display text-[32px] sm:text-[44px] font-semibold tracking-[-0.03em] leading-[1.1] text-[#111827] text-balance"
            >
              Long threads turned into clear answers
            </h2>
            <p data-section-fade className="mt-3 text-[16px] leading-[1.6] text-[#6B7280]">
              Explore the consensus verdict, highlight key terms across comments, compare opposing camps, and verify every source.
            </p>
          </div>

          {/* 4-Tab selector with sliding bottom orange underline */}
          <div
            role="tablist"
            aria-label="Product feature previews"
            className="relative mt-9 flex flex-wrap items-center justify-center gap-6 border-b border-[#EAE7E1]"
          >
            {FEATURE_TABS.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  data-features-tab
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-3 inline-flex items-center gap-2 text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? 'text-[#111827] font-semibold'
                      : 'text-[#6B7280] hover:text-[#111827]'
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
            <span
              aria-hidden="true"
              className="tw-tab-underline pointer-events-none hidden sm:block absolute bottom-0 left-0 h-[2px] w-[100px] bg-[#F25C1A]"
              style={{
                transform: `translate3d(${tabIndicator.x}px, 0, 0) scaleX(${tabIndicator.scaleX})`,
              }}
            />
          </div>

          {/* Bordered Light Grid Showcase Box */}
          <div
            ref={featuresBoxRef}
            className="mt-7 rounded-2xl border border-[#EAE7E1] bg-white tw-light-grid p-6 sm:p-10 shadow-[0_14px_40px_-24px_rgba(17,24,39,0.1)]"
          >
            {activeTab === 'best' && (
              <div className="max-w-[680px] mx-auto space-y-5">
                <div data-feature-card className="tw-hero-btn-lift">
                  <BestAnswerGradientCard
                    badgeLabel="Best answer"
                    rightCaption="r/BuyItForLife · 42 comments"
                    metricHighlight="$250"
                    headline={ERGO_CHAIR_SAMPLE_SUMMARY.best_answer?.summary ?? ''}
                    why={ERGO_CHAIR_SAMPLE_SUMMARY.best_answer?.why}
                    reducedMotion={reducedMotion}
                  />
                </div>
                <p data-feature-card className="text-center text-[13.5px] text-[#6B7280]">
                  Top recommendation backed by 78% commenter consensus and replaceable hardware notes.
                </p>
              </div>
            )}

            {activeTab === 'highlight' && (
              <div className="max-w-[700px] mx-auto space-y-4">
                <div
                  data-feature-card
                  className="tw-hero-btn-lift flex flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAF9F7] px-3.5 py-2.5"
                >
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

                <div
                  data-feature-card
                  className="tw-hero-btn-lift rounded-xl border border-[#E5E7EB] bg-white p-5 space-y-3"
                >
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
                <div
                  data-feature-card
                  className="tw-hero-btn-lift rounded-xl border border-[#2563EB]/25 bg-[#2563EB]/[0.04] p-5 space-y-2"
                >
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
                <div data-feature-card className="flex items-center justify-center">
                  <span className="px-2.5 py-1 rounded-full border border-[#E5E7EB] bg-white text-[12px] font-semibold text-[#4B5563]">
                    vs
                  </span>
                </div>
                <div
                  data-feature-card
                  className="tw-hero-btn-lift rounded-xl border border-[#F25C1A]/30 bg-[#F25C1A]/[0.04] p-5 space-y-2"
                >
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
                    <div
                      key={comment.id}
                      data-feature-card
                      className="tw-hero-btn-lift py-4 space-y-1"
                    >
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

      {/* SECTION 4: How It Works — 3 Equal White Cards + Thin Orange Scroll Line */}
      <section id="how-it-works" ref={howSectionRef} aria-labelledby="how-heading" className="py-20 border-b border-[#EFECE6]">
        <div className="max-w-[1060px] mx-auto px-5 sm:px-8">
          <div ref={howHeaderRef} className="text-center max-w-[640px] mx-auto">
            <div data-section-fade>
              <SectionKicker text="How it works" />
            </div>
            <h2
              id="how-heading"
              data-section-fade
              className="mt-3 font-display text-[32px] sm:text-[44px] font-semibold tracking-[-0.03em] leading-[1.1] text-[#111827] text-balance"
            >
              A clearer way to read threads in 3 steps
            </h2>
            <p data-section-fade className="mt-3 text-[16px] leading-[1.6] text-[#6B7280]">
              Skip scrolling through off-topic jokes. Every verdict, split, and comment keeps its author and source.
            </p>
          </div>

          <div ref={howGridRef} className="relative mt-12">
            {/* Desktop horizontal orange track + drawn progress line */}
            <div
              aria-hidden="true"
              className="hidden md:block absolute -top-4 left-6 right-6 h-[2px] rounded-full bg-[#E5E7EB]/80 overflow-hidden"
            >
              <span
                ref={howLineXRef}
                className="block w-full h-full bg-[#F25C1A]"
              />
            </div>

            {/* Mobile vertical orange track + drawn progress line */}
            <div
              aria-hidden="true"
              className="md:hidden absolute top-4 bottom-4 left-2 w-[2px] rounded-full bg-[#E5E7EB]/80 overflow-hidden"
            >
              <span
                ref={howLineYRef}
                className="block w-full h-full bg-[#F25C1A]"
              />
            </div>

            <div className="pl-6 md:pl-0 grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Step 1 */}
              <article
                data-how-card
                className={`relative rounded-2xl border bg-white p-6 flex flex-col justify-between gap-6 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  litSteps[0] ? 'tw-how-step-lit border-[#F25C1A]/50' : 'border-[#EAE7E1]'
                }`}
              >
                <div>
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-md border text-[12px] font-semibold transition-opacity duration-300 ${
                      litSteps[0]
                        ? 'border-[#F25C1A]/40 bg-[#F25C1A]/10 text-[#C2410C]'
                        : 'border-[#EAE7E1] bg-[#FAF9F7] text-[#4B5563]'
                    }`}
                  >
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
              <article
                data-how-card
                className={`relative rounded-2xl border bg-white p-6 flex flex-col justify-between gap-6 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  litSteps[1] ? 'tw-how-step-lit border-[#F25C1A]/50' : 'border-[#EAE7E1]'
                }`}
              >
                <div>
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-md border text-[12px] font-semibold transition-opacity duration-300 ${
                      litSteps[1]
                        ? 'border-[#F25C1A]/40 bg-[#F25C1A]/10 text-[#C2410C]'
                        : 'border-[#EAE7E1] bg-[#FAF9F7] text-[#4B5563]'
                    }`}
                  >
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
              <article
                data-how-card
                className={`relative rounded-2xl border bg-white p-6 flex flex-col justify-between gap-6 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  litSteps[2] ? 'tw-how-step-lit border-[#F25C1A]/50' : 'border-[#EAE7E1]'
                }`}
              >
                <div>
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-md border text-[12px] font-semibold transition-opacity duration-300 ${
                      litSteps[2]
                        ? 'border-[#F25C1A]/40 bg-[#F25C1A]/10 text-[#C2410C]'
                        : 'border-[#EAE7E1] bg-[#FAF9F7] text-[#4B5563]'
                    }`}
                  >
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
                    className="tw-hero-btn-lift w-full py-2 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#F25C1A] text-[12.5px] font-semibold text-[#111827] transition-colors cursor-pointer"
                  >
                    Open sample breakdown
                  </button>
                </div>
              </article>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5: Live sample / Closing CTA */}
      <section
        id="live-sample"
        ref={liveSampleSectionRef}
        aria-labelledby="closing-cta-heading"
        className="py-20"
      >
        <div className="max-w-[720px] mx-auto px-5 sm:px-8 text-center">
          <div data-live-sample-item>
            <SectionKicker text="Get started" />
          </div>
          <h2
            data-live-sample-item
            id="closing-cta-heading"
            className="mt-3 font-display text-[34px] sm:text-[46px] font-semibold tracking-[-0.03em] leading-[1.08] text-[#111827] text-balance"
          >
            Read less noise. Keep the facts.
          </h2>
          <p data-live-sample-item className="mt-3 text-[16px] leading-[1.6] text-[#6B7280]">
            Summarize long discussions in five languages with highlighted terms, attributed comments, and clickable sources.
          </p>

          <div data-live-sample-item className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="group relative tw-hero-btn-lift px-6 py-3 rounded-lg bg-[#F25C1A] hover:bg-[#EA580C] text-white text-[14.5px] font-semibold cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-xl bg-[#F25C1A]/45 blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300"
              />
              <span className="relative z-10">Try Threadwise</span>
            </button>
            <button
              type="button"
              onClick={onOpenPreview}
              className="tw-hero-btn-lift px-6 py-3 rounded-lg border border-[#D1D5DB] bg-white hover:border-[#111827] text-[#111827] text-[14.5px] font-semibold cursor-pointer"
            >
              Live preview
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
