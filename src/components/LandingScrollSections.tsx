import { useEffect, useRef } from 'react';

export interface GsapTimeline {
  to: (
    target: unknown,
    vars: Record<string, unknown>,
    position?: number | string,
  ) => GsapTimeline;
  fromTo: (
    target: unknown,
    fromVars: Record<string, unknown>,
    toVars: Record<string, unknown>,
    position?: number | string,
  ) => GsapTimeline;
}

export interface GsapMatchMedia {
  add: (
    conditions: Record<string, string>,
    callback: (context: { conditions?: Record<string, boolean> }) => void,
  ) => void;
  revert: () => void;
}

export interface GsapGlobal {
  registerPlugin: (...plugins: unknown[]) => void;
  set: (target: unknown, vars: Record<string, unknown>) => void;
  to: (target: unknown, vars: Record<string, unknown>) => unknown;
  fromTo: (
    target: unknown,
    fromVars: Record<string, unknown>,
    toVars: Record<string, unknown>,
  ) => unknown;
  timeline: (vars?: Record<string, unknown>) => GsapTimeline;
  matchMedia: () => GsapMatchMedia;
}

export interface ScrollTriggerGlobal {
  refresh: (safe?: boolean) => void;
  create: (vars: Record<string, unknown>) => { kill: () => void };
}

declare global {
  interface Window {
    gsap?: GsapGlobal;
    ScrollTrigger?: ScrollTriggerGlobal;
  }
}

export function whenGsapReady(
  onReady: (gsap: GsapGlobal, scrollTrigger: ScrollTriggerGlobal) => void,
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let cancelled = false;
  let attempts = 0;
  let timerId: number | null = null;

  const tryInit = () => {
    if (cancelled) return;
    if (window.gsap && window.ScrollTrigger) {
      window.gsap.registerPlugin(window.ScrollTrigger);
      onReady(window.gsap, window.ScrollTrigger);
      return;
    }
    attempts += 1;
    if (attempts < 80) {
      timerId = window.setTimeout(tryInit, 50);
    }
  };

  const handleLoad = () => {
    tryInit();
  };

  window.addEventListener('load', handleLoad, { once: true });
  tryInit();

  return () => {
    cancelled = true;
    window.removeEventListener('load', handleLoad);
    if (timerId !== null) {
      window.clearTimeout(timerId);
    }
  };
}

interface FakeComment {
  id: string;
  author: string;
  points: string;
  age: string;
  body: string;
  indentClass: string;
  subtleHighlight?: boolean;
}

const FAKE_COMMENTS: FakeComment[] = [
  {
    id: 'c-01',
    author: 'u/rohan_builds',
    points: '44 pts',
    age: '8h',
    body: 'Avoid new plastic laptops under ₹30k — the hinges give up before year two.',
    indentClass: 'ml-0 mr-4 sm:mr-10',
  },
  {
    id: 'c-02',
    author: 'u/sneha_ux',
    points: '19 pts',
    age: '7h',
    body: 'I grabbed a budget IdeaPad last Diwali and the screen backlight already bleeds.',
    indentClass: 'ml-5 sm:ml-9 mr-0',
  },
  {
    id: 'c-03',
    author: 'u/arjun_sys',
    points: '128 pts',
    age: '7h',
    body: 'Look at corporate off-lease machines. Refurbished ThinkPad T14 is the sweet spot.',
    indentClass: 'ml-0 mr-2 sm:mr-6',
    subtleHighlight: true,
  },
  {
    id: 'c-04',
    author: 'u/vikram_blr',
    points: '37 pts',
    age: '6h',
    body: 'Dell Latitude 5420 is decent too if you find one with a fresh battery.',
    indentClass: 'ml-4 sm:ml-7 mr-2',
  },
  {
    id: 'c-05',
    author: 'u/meera_linux',
    points: '94 pts',
    age: '6h',
    body: 'Seconding the T14 Gen 1 AMD. Paid ₹25,500 with 16 GB RAM and Ubuntu worked out of the box.',
    indentClass: 'ml-2 sm:ml-4 mr-2 sm:mr-8',
    subtleHighlight: true,
  },
  {
    id: 'c-06',
    author: 'u/dev_kapoor',
    points: '12 pts',
    age: '6h',
    body: 'Can you stretch to ₹48k for a used MacBook Air M1? Totally different league.',
    indentClass: 'ml-0 mr-6 sm:mr-14',
  },
  {
    id: 'c-07',
    author: 'u/tanvi_py',
    points: '63 pts',
    age: '5h',
    body: 'OP literally said strict ₹28k budget. T14 beats everything else anywhere near ₹26,000.',
    indentClass: 'ml-6 sm:ml-10 mr-0',
  },
  {
    id: 'c-08',
    author: 'u/kabir_hw',
    points: '51 pts',
    age: '5h',
    body: 'Skip the 1366×768 TN panel if a seller sneaks one in — insist on 1080p IPS.',
    indentClass: 'ml-0 mr-4 sm:mr-8',
  },
  {
    id: 'c-09',
    author: 'u/ananya_cs',
    points: '29 pts',
    age: '4h',
    body: 'HP EliteBook 840 G7 is close, though ThinkPad keyboard travel still wins easily.',
    indentClass: 'ml-3 sm:ml-6 mr-2',
  },
  {
    id: 'c-10',
    author: 'u/sid_notes',
    points: '81 pts',
    age: '4h',
    body: 'Check BIOS lock before paying! Computrace should show disabled in security settings.',
    indentClass: 'ml-0 mr-2 sm:mr-6',
  },
  {
    id: 'c-11',
    author: 'u/prateek_ops',
    points: '16 pts',
    age: '4h',
    body: 'Chromebooks are fine only if you never leave the browser. Too limiting for dev work.',
    indentClass: 'ml-5 sm:ml-9 mr-2',
  },
  {
    id: 'c-12',
    author: 'u/nisha_eng',
    points: '112 pts',
    age: '3h',
    body: 'Bought my refurb ThinkPad T14 at ₹26,000 two years ago. Dropped it twice, zero flex.',
    indentClass: 'ml-0 mr-4 sm:mr-10',
    subtleHighlight: true,
  },
  {
    id: 'c-13',
    author: 'u/farhan_io',
    points: '33 pts',
    age: '3h',
    body: 'Budget ₹1,800 extra if it comes with 8 GB RAM — one slot is always free to upgrade.',
    indentClass: 'ml-4 sm:ml-8 mr-0',
  },
  {
    id: 'c-14',
    author: 'u/kiran_k',
    points: '47 pts',
    age: '2h',
    body: 'Make sure the USB-C charging port feels snug and ask for the original 65W adapter.',
    indentClass: 'ml-1 sm:ml-3 mr-4 sm:mr-8',
  },
  {
    id: 'c-15',
    author: 'u/aditya_m',
    points: '76 pts',
    age: '1h',
    body: 'Another vote for ThinkPad T14 around ₹26k. Nothing new in that price bracket comes close.',
    indentClass: 'ml-0 mr-2 sm:mr-6',
    subtleHighlight: true,
  },
  {
    id: 'c-16',
    author: 'u/pooja_s',
    points: '22 pts',
    age: '38m',
    body: 'TL;DR of this entire thread: refurb ThinkPad T14, 1080p IPS, 16 GB RAM, battery under 250 cycles.',
    indentClass: 'ml-4 sm:ml-8 mr-0',
    subtleHighlight: true,
  },
];

const AGREE_POINTS = [
  'Refurbished ThinkPad T14 outlasts new budget laptops.',
  'Upgrade to 16 GB RAM and an NVMe SSD first.',
  'Check battery cycle count before paying.',
] as const;

interface DisagreePair {
  id: string;
  left: string;
  right: string;
}

const DISAGREE_PAIRS: DisagreePair[] = [
  {
    id: 'd-01',
    left: 'AMD Ryzen 5 runs cooler with better battery.',
    right: 'Intel units offer Thunderbolt and easier parts.',
  },
  {
    id: 'd-02',
    left: 'Buy online with a 6-month return window.',
    right: 'Inspect in person to test hinges and display.',
  },
];

/**
 * Scroll-pinned Apple-style distillation section:
 * "300 comments. One answer."
 * A vertical column of fake comment bubbles scrolls past while the counter
 * rises smoothly from 42 to 300, then collapses into a single answer card
 * with a bold orange-red (#FF4500) left edge.
 */
export function ScrollDistillSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const counterRef = useRef<HTMLSpanElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const streamWrapRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const answerCardRef = useRef<HTMLDivElement | null>(null);
  const answerEdgeRef = useRef<HTMLSpanElement | null>(null);
  const scrollHintRef = useRef<HTMLParagraphElement | null>(null);

  useEffect(() => {
    let mm: GsapMatchMedia | null = null;
    let refreshTimer: number | null = null;

    const cancelWait = whenGsapReady((gsap, ScrollTrigger) => {
      const section = sectionRef.current;
      const counterEl = counterRef.current;
      const progressBar = progressBarRef.current;
      const streamWrap = streamWrapRef.current;
      const track = trackRef.current;
      const answerCard = answerCardRef.current;
      const answerEdge = answerEdgeRef.current;
      const scrollHint = scrollHintRef.current;

      if (
        !section ||
        !counterEl ||
        !progressBar ||
        !streamWrap ||
        !track ||
        !answerCard ||
        !answerEdge
      ) {
        return;
      }

      mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          isDesktop: '(min-width: 768px) and (prefers-reduced-motion: no-preference)',
          isMobile: '(max-width: 767px) and (prefers-reduced-motion: no-preference)',
        },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);
          const isDesktop = Boolean(context.conditions?.isDesktop);
          if (reduceMotion) {
            counterEl.textContent = '300';
            gsap.set(progressBar, { scaleX: 1 });
            gsap.set(streamWrap, { opacity: 0, pointerEvents: 'none' });
            gsap.set(answerCard, { opacity: 1, scale: 1, y: 0 });
            gsap.set(answerEdge, { scaleY: 1 });
            if (scrollHint) gsap.set(scrollHint, { opacity: 0 });
            return;
          }

          // Simplified unpinned animation on mobile (< 768px) for smooth natural scrolling
          if (!isDesktop) {
            const counterState = { value: 42 };
            counterEl.textContent = '42';
            gsap.set(progressBar, { scaleX: 42 / 300 });
            gsap.set(streamWrap, {
              opacity: 0.75,
              scaleX: 1,
              scaleY: 1,
              y: 0,
              transformOrigin: '50% 50%',
            });
            gsap.set(track, { y: 12 });
            gsap.set(answerCard, { opacity: 0, scale: 0.95, y: 18 });
            gsap.set(answerEdge, { scaleY: 0.25, transformOrigin: '50% 50%' });
            if (scrollHint) gsap.set(scrollHint, { opacity: 0 });

            const mobileTl = gsap.timeline({
              scrollTrigger: {
                trigger: section,
                start: 'top 78%',
                end: 'center 36%',
                pin: false,
                scrub: 0.6,
                invalidateOnRefresh: true,
              },
            });

            mobileTl.to(
              track,
              { y: -260, duration: 0.65, ease: 'none' },
              0,
            );
            mobileTl.to(
              counterState,
              {
                value: 300,
                duration: 0.65,
                ease: 'power1.out',
                onUpdate: () => {
                  const next = String(Math.round(counterState.value));
                  if (counterEl.textContent !== next) counterEl.textContent = next;
                },
              },
              0,
            );
            mobileTl.to(progressBar, { scaleX: 1, duration: 0.65, ease: 'power1.out' }, 0);
            mobileTl.to(
              streamWrap,
              { opacity: 0, scaleY: 0.35, duration: 0.28, ease: 'power2.in' },
              0.46,
            );
            mobileTl.to(
              answerCard,
              { opacity: 1, scale: 1, y: 0, duration: 0.34, ease: 'power2.out' },
              0.6,
            );
            mobileTl.to(
              answerEdge,
              { scaleY: 1, duration: 0.32, ease: 'expo.out' },
              0.62,
            );
            return;
          }

          const counterState = { value: 42 };
          counterEl.textContent = '42';

          gsap.set(progressBar, { scaleX: 42 / 300 });
          gsap.set(streamWrap, {
            opacity: 1,
            scaleX: 1,
            scaleY: 1,
            y: 0,
            transformOrigin: '50% 50%',
          });
          gsap.set(track, { y: 36 });
          gsap.set(answerCard, { opacity: 0, scale: 0.9, y: 26 });
          gsap.set(answerEdge, { scaleY: 0.12, transformOrigin: '50% 50%' });
          if (scrollHint) gsap.set(scrollHint, { opacity: 0.85, y: 0 });

          const tl = gsap.timeline({
            scrollTrigger: {
              trigger: section,
              start: 'top top',
              end: '+=2400',
              pin: true,
              scrub: 0.85,
              anticipatePin: 1,
              invalidateOnRefresh: true,
              refreshPriority: 3,
            },
          });

          if (scrollHint) {
            tl.to(
              scrollHint,
              { opacity: 0, y: -6, duration: 0.12, ease: 'power1.out' },
              0,
            );
          }

          // Phase 1: Comments stream past while the counter climbs from 42 to 300
          tl.to(
            track,
            {
              y: () => -Math.max(0, track.scrollHeight - streamWrap.clientHeight + 28),
              duration: 0.72,
              ease: 'none',
            },
            0,
          );

          tl.to(
            counterState,
            {
              value: 300,
              duration: 0.72,
              ease: 'power1.inOut',
              onUpdate: () => {
                const next = String(Math.round(counterState.value));
                if (counterEl.textContent !== next) {
                  counterEl.textContent = next;
                }
              },
            },
            0,
          );

          tl.to(
            progressBar,
            {
              scaleX: 1,
              duration: 0.72,
              ease: 'power1.inOut',
            },
            0,
          );

          // Phase 2: Entire comment column collapses inward toward center line
          tl.to(
            streamWrap,
            {
              scaleY: 0.08,
              scaleX: 0.92,
              opacity: 0,
              duration: 0.16,
              ease: 'power3.in',
            },
            0.66,
          );

          // Phase 3: Single distilled Best Answer card reveals with orange-red edge
          tl.to(
            answerCard,
            {
              opacity: 1,
              scale: 1,
              y: 0,
              duration: 0.15,
              ease: 'power3.out',
            },
            0.75,
          );

          tl.to(
            answerEdge,
            {
              scaleY: 1,
              duration: 0.16,
              ease: 'expo.out',
            },
            0.76,
          );

          // Quiet hold at the end so the collapsed answer rests on screen before release
          tl.to(answerCard, { y: 0, duration: 0.1 }, 0.9);
        },
      );

      refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 250);
    });

    return () => {
      cancelWait();
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      mm?.revert();
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="tw-distill-heading"
      className="relative min-h-[100svh] bg-[#0A0B0D] border-t border-white/[0.06] flex flex-col items-center justify-center px-5 sm:px-8 pt-20 pb-12"
    >
      <div className="w-full max-w-[920px] mx-auto flex flex-col items-center">
        <h2
          id="tw-distill-heading"
          className="text-[clamp(2.2rem,5.4vw,4.15rem)] font-bold tracking-[-0.042em] leading-[1.04] text-white text-center text-balance"
        >
          300 comments. One answer.
        </h2>

        {/* Live scrubbed counter rising from 42 to 300 */}
        <div className="mt-6 sm:mt-7 flex flex-col items-center">
          <div className="flex items-baseline gap-2.5">
            <span
              ref={counterRef}
              className="text-[clamp(2.4rem,4.6vw,3.5rem)] font-bold tracking-[-0.04em] leading-none text-white tabular-nums"
            >
              300
            </span>
            <span className="text-[15px] sm:text-[16px] font-medium text-[#A1A9B1] tracking-[-0.01em]">
              comments scanned
            </span>
          </div>
          <div
            aria-hidden="true"
            className="mt-3 w-40 h-[2px] rounded-full bg-white/[0.1] overflow-hidden"
          >
            <div
              ref={progressBarRef}
              className="w-full h-full bg-[#FF4500] origin-left will-change-transform"
            />
          </div>
        </div>

        {/* Pinned stage: vertical comment bubbles stream & collapse into one card */}
        <div className="mt-9 sm:mt-11 relative w-full max-w-[640px] h-[340px] sm:h-[388px]">
          <div
            ref={streamWrapRef}
            aria-hidden="true"
            className="absolute inset-0 tw-comment-viewport-mask overflow-hidden opacity-0 pointer-events-none select-none will-change-transform"
          >
            <div ref={trackRef} className="flex flex-col gap-3 py-6 will-change-transform">
              {FAKE_COMMENTS.map((comment) => (
                <div
                  key={comment.id}
                  className={`${comment.indentClass} rounded-2xl px-4 sm:px-5 py-3.5 border ${
                    comment.subtleHighlight
                      ? 'bg-[#151820] border-white/[0.12]'
                      : 'bg-[#111318] border-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[12px] text-[#7D8690] tabular-nums">
                    <span className="font-medium text-[#A1A9B1]">{comment.author}</span>
                    <span>·</span>
                    <span>{comment.points}</span>
                    <span>·</span>
                    <span>{comment.age}</span>
                  </div>
                  <p className="mt-1.5 text-[14.5px] sm:text-[15px] leading-snug text-[#D6DCE2] tracking-[-0.008em]">
                    {comment.body}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Final collapsed Best Answer card with bold orange-red left edge */}
          <div
            ref={answerCardRef}
            className="absolute inset-0 flex items-center justify-center will-change-transform"
          >
            <article className="relative w-full max-w-[600px] rounded-2xl bg-[#13161C] border border-white/[0.1] overflow-hidden tw-best-answer-glow pl-7 sm:pl-9 pr-6 sm:pr-9 py-7 sm:py-9">
              <span
                ref={answerEdgeRef}
                aria-hidden="true"
                className="absolute left-0 top-0 bottom-0 w-[5px] bg-[#FF4500] will-change-transform"
              />
              <p className="text-[13px] font-medium text-[#A1A9B1] tracking-[-0.005em] tabular-nums">
                r/IndianGaming · Distilled from 300 comments
              </p>
              <h3 className="mt-3 text-[clamp(1.38rem,3.1vw,2.05rem)] font-bold tracking-[-0.03em] leading-[1.2] text-white text-balance">
                <span className="text-[#FF4500]">Best answer:</span> a refurbished ThinkPad T14 around ₹26,000
              </h3>
              <p className="mt-3.5 text-[15px] leading-relaxed text-[#A1A9B1]">
                Repeated across top replies for build quality, 1080p IPS display, and easy RAM and battery upgrades.
              </p>
            </article>
          </div>
        </div>

        <p
          ref={scrollHintRef}
          aria-hidden="true"
          className="mt-4 text-[12.5px] text-[#6E7680] tracking-[-0.005em] opacity-0 select-none"
        >
          Scroll to distill
        </p>
      </div>
    </section>
  );
}

/**
 * Scroll-animated split section:
 * "See where people agree."
 * On scroll, a unified neutral column of comments splits into two groups:
 * matching points glow green under "What people agree on", while opposing
 * points turn amber and slide apart to the left and right sides under
 * "Where they disagree". One line of copy each.
 */
export function ConsensusSplitSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const agreeHeaderRef = useRef<HTMLDivElement | null>(null);
  const disagreeHeaderRef = useRef<HTMLDivElement | null>(null);
  const groupRuleRef = useRef<HTMLDivElement | null>(null);

  const agreeCardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const agreeGlowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const agreeDotRefs = useRef<Array<HTMLSpanElement | null>>([]);

  const disagreeLeftRefs = useRef<Array<HTMLDivElement | null>>([]);
  const disagreeRightRefs = useRef<Array<HTMLDivElement | null>>([]);
  const disagreeGlowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const disagreeDotRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const vsRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    let mm: GsapMatchMedia | null = null;
    let refreshTimer: number | null = null;

    const cancelWait = whenGsapReady((gsap, ScrollTrigger) => {
      const section = sectionRef.current;
      const agreeHeader = agreeHeaderRef.current;
      const disagreeHeader = disagreeHeaderRef.current;
      const groupRule = groupRuleRef.current;
      const agreeCards = agreeCardRefs.current.filter(Boolean) as HTMLDivElement[];
      const agreeGlows = agreeGlowRefs.current.filter(Boolean) as HTMLDivElement[];
      const agreeDots = agreeDotRefs.current.filter(Boolean) as HTMLSpanElement[];
      const leftCards = disagreeLeftRefs.current.filter(Boolean) as HTMLDivElement[];
      const rightCards = disagreeRightRefs.current.filter(Boolean) as HTMLDivElement[];
      const disagreeGlows = disagreeGlowRefs.current.filter(Boolean) as HTMLDivElement[];
      const disagreeDots = disagreeDotRefs.current.filter(Boolean) as HTMLSpanElement[];
      const vsNodes = vsRefs.current.filter(Boolean) as HTMLSpanElement[];

      if (!section || !agreeHeader || !disagreeHeader) {
        return;
      }

      mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          isDesktop: '(min-width: 768px) and (prefers-reduced-motion: no-preference)',
          isMobile: '(max-width: 767px) and (prefers-reduced-motion: no-preference)',
        },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);
          const isDesktop = Boolean(context.conditions?.isDesktop);

          if (reduceMotion) {
            gsap.set([agreeHeader, disagreeHeader, groupRule, ...vsNodes], {
              opacity: 1,
              y: 0,
            });
            gsap.set([...agreeCards, ...leftCards, ...rightCards], {
              x: 0,
              y: 0,
              scale: 1,
              opacity: 1,
            });
            gsap.set([...agreeGlows, ...agreeDots, ...disagreeGlows, ...disagreeDots], {
              opacity: 1,
            });
            return;
          }

          // Starting state: one unified, neutral-grey mixed column near center
          gsap.set([agreeHeader, disagreeHeader], { opacity: 0.14, y: 10 });
          if (groupRule) gsap.set(groupRule, { opacity: 0, scaleX: 0.25 });
          gsap.set(vsNodes, { opacity: 0, scale: 0.8 });
          gsap.set([...agreeGlows, ...agreeDots, ...disagreeGlows, ...disagreeDots], {
            opacity: 0,
          });

          const agreeStartY = isDesktop ? [58, 86, 114] : [14, 20, 26];
          const agreeStartX = isDesktop ? [-18, 22, -14] : [0, 0, 0];
          agreeCards.forEach((card, idx) => {
            gsap.set(card, {
              x: agreeStartX[idx] ?? 0,
              y: agreeStartY[idx] ?? 40,
              scale: 0.96,
              opacity: 0.72,
            });
          });

          const leftStartX = isDesktop ? [168, 152] : [8, 8];
          const leftStartY = isDesktop ? [-102, -66] : [-12, -8];
          leftCards.forEach((card, idx) => {
            gsap.set(card, {
              x: leftStartX[idx] ?? 0,
              y: leftStartY[idx] ?? 0,
              scale: 0.95,
              opacity: 0.72,
            });
          });

          const rightStartX = isDesktop ? [-168, -152] : [-8, -8];
          const rightStartY = isDesktop ? [-82, -46] : [-10, -6];
          rightCards.forEach((card, idx) => {
            gsap.set(card, {
              x: rightStartX[idx] ?? 0,
              y: rightStartY[idx] ?? 0,
              scale: 0.95,
              opacity: 0.72,
            });
          });

          const tl = gsap.timeline({
            scrollTrigger: isDesktop
              ? {
                  trigger: section,
                  start: 'top top',
                  end: '+=1850',
                  pin: true,
                  scrub: 0.85,
                  anticipatePin: 1,
                  invalidateOnRefresh: true,
                  refreshPriority: 2,
                }
              : {
                  trigger: section,
                  start: 'top 80%',
                  end: 'center 42%',
                  pin: false,
                  scrub: 0.55,
                  invalidateOnRefresh: true,
                },
          });

          // Reveal group headings as comments begin separating
          tl.to(
            agreeHeader,
            { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out' },
            0.06,
          );
          tl.to(
            disagreeHeader,
            { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out' },
            0.12,
          );
          if (groupRule) {
            tl.to(
              groupRule,
              { opacity: 1, scaleX: 1, duration: 0.32, ease: 'power2.out' },
              0.18,
            );
          }

          // Matching points pull into center stack & glow green
          tl.to(
            agreeCards,
            {
              x: 0,
              y: 0,
              scale: 1,
              opacity: 1,
              duration: 0.48,
              stagger: 0.05,
              ease: 'power2.inOut',
            },
            0.08,
          );
          tl.to(
            [...agreeGlows, ...agreeDots],
            {
              opacity: 1,
              duration: 0.34,
              stagger: 0.03,
              ease: 'power2.out',
            },
            0.34,
          );

          // Opposing points turn amber and slide apart to the left and right sides
          tl.to(
            leftCards,
            {
              x: isDesktop ? -10 : 0,
              y: 0,
              scale: 1,
              opacity: 1,
              duration: 0.56,
              stagger: 0.07,
              ease: 'power2.inOut',
            },
            0.14,
          );
          tl.to(
            rightCards,
            {
              x: isDesktop ? 10 : 0,
              y: 0,
              scale: 1,
              opacity: 1,
              duration: 0.56,
              stagger: 0.07,
              ease: 'power2.inOut',
            },
            0.14,
          );
          tl.to(
            [...disagreeGlows, ...disagreeDots],
            {
              opacity: 1,
              duration: 0.36,
              stagger: 0.025,
              ease: 'power2.out',
            },
            0.38,
          );
          tl.to(
            vsNodes,
            {
              opacity: 1,
              scale: 1,
              duration: 0.24,
              stagger: 0.06,
              ease: 'power2.out',
            },
            0.54,
          );

          // Quiet hold at finished split state before unpinning
          tl.to(agreeHeader, { opacity: 1, duration: 0.18 }, 0.82);
        },
      );

      refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 250);
    });

    return () => {
      cancelWait();
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      mm?.revert();
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="tw-agree-heading"
      className="relative min-h-[100svh] bg-[#0A0B0D] border-t border-white/[0.06] flex flex-col items-center justify-center px-5 sm:px-8 pt-20 pb-12"
    >
      <div className="w-full max-w-[1000px] mx-auto flex flex-col items-center">
        <h2
          id="tw-agree-heading"
          className="text-[clamp(2.2rem,5.4vw,4.15rem)] font-bold tracking-[-0.042em] leading-[1.04] text-white text-center text-balance"
        >
          See where people agree.
        </h2>

        {/* Group 1: Matching points glowing green */}
        <div className="mt-10 sm:mt-12 w-full flex flex-col items-center">
          <div ref={agreeHeaderRef} className="text-center">
            <h3 className="inline-flex items-center gap-2 text-[17px] sm:text-[19px] font-semibold tracking-[-0.02em] text-[#4ADE80]">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#22C55E]"
              />
              <span>What people agree on</span>
            </h3>
            <p className="mt-1 text-[14px] sm:text-[15px] text-[#A1A9B1] tracking-[-0.01em]">
              Matching points glow together as shared consensus.
            </p>
          </div>

          <div className="mt-4 w-full max-w-[580px] flex flex-col gap-2.5">
            {AGREE_POINTS.map((line, index) => (
              <div
                key={line}
                ref={(el) => {
                  agreeCardRefs.current[index] = el;
                }}
                className="relative rounded-xl bg-[#12151B] border border-white/[0.08] will-change-transform"
              >
                <div
                  ref={(el) => {
                    agreeGlowRefs.current[index] = el;
                  }}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-xl tw-agree-card-tint pointer-events-none"
                >
                  <span className="absolute left-0 top-0 bottom-0 w-[3.5px] rounded-l-xl bg-[#22C55E]" />
                </div>
                <div className="relative px-4 sm:px-5 py-3 flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="relative w-2 h-2 rounded-full bg-[#4B525C] shrink-0"
                  >
                    <span
                      ref={(el) => {
                        agreeDotRefs.current[index] = el;
                      }}
                      className="absolute inset-0 rounded-full bg-[#4ADE80]"
                    />
                  </span>
                  <p className="text-[14.5px] sm:text-[15.5px] font-medium text-[#EFF3F6] tracking-[-0.012em] leading-snug">
                    {line}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Hairline separator between groups */}
        <div
          ref={groupRuleRef}
          aria-hidden="true"
          className="my-7 sm:my-8 h-px w-full max-w-[780px] bg-white/[0.08] origin-center will-change-transform"
        />

        {/* Group 2: Opposing points turning amber & sliding apart to opposite sides */}
        <div className="w-full flex flex-col items-center">
          <div ref={disagreeHeaderRef} className="text-center">
            <h3 className="inline-flex items-center gap-2 text-[17px] sm:text-[19px] font-semibold tracking-[-0.02em] text-[#FBBF24]">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#F59E0B]"
              />
              <span>Where they disagree</span>
            </h3>
            <p className="mt-1 text-[14px] sm:text-[15px] text-[#A1A9B1] tracking-[-0.01em]">
              Opposing points slide apart so both sides stay clear.
            </p>
          </div>

          <div className="mt-4 w-full flex flex-col gap-2.5 md:px-3">
            {DISAGREE_PAIRS.map((pair, index) => {
              const leftGlowIdx = index * 2;
              const rightGlowIdx = index * 2 + 1;
              return (
                <div
                  key={pair.id}
                  className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-2.5 md:gap-5"
                >
                  {/* Left opposing take (slides left) */}
                  <div
                    ref={(el) => {
                      disagreeLeftRefs.current[index] = el;
                    }}
                    className="relative rounded-xl bg-[#12151B] border border-white/[0.08] will-change-transform"
                  >
                    <div
                      ref={(el) => {
                        disagreeGlowRefs.current[leftGlowIdx] = el;
                      }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl tw-disagree-card-tint pointer-events-none"
                    >
                      <span className="absolute left-0 top-0 bottom-0 w-[3.5px] rounded-l-xl bg-[#F59E0B]" />
                    </div>
                    <div className="relative px-4 sm:px-5 py-3 flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="relative w-2 h-2 rounded-full bg-[#4B525C] shrink-0"
                      >
                        <span
                          ref={(el) => {
                            disagreeDotRefs.current[leftGlowIdx] = el;
                          }}
                          className="absolute inset-0 rounded-full bg-[#FBBF24]"
                        />
                      </span>
                      <p className="text-[14px] sm:text-[15px] font-medium text-[#EFF3F6] tracking-[-0.012em] leading-snug">
                        {pair.left}
                      </p>
                    </div>
                  </div>

                  {/* Quiet center axis marker */}
                  <span
                    ref={(el) => {
                      vsRefs.current[index] = el;
                    }}
                    aria-hidden="true"
                    className="hidden md:inline-block text-[11px] font-mono uppercase tracking-[0.14em] text-[#6E7680] select-none"
                  >
                    vs
                  </span>

                  {/* Right opposing take (slides right) */}
                  <div
                    ref={(el) => {
                      disagreeRightRefs.current[index] = el;
                    }}
                    className="relative rounded-xl bg-[#12151B] border border-white/[0.08] will-change-transform"
                  >
                    <div
                      ref={(el) => {
                        disagreeGlowRefs.current[rightGlowIdx] = el;
                      }}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-xl tw-disagree-card-tint pointer-events-none"
                    >
                      <span className="absolute right-0 top-0 bottom-0 w-[3.5px] rounded-r-xl bg-[#F59E0B]" />
                    </div>
                    <div className="relative px-4 sm:px-5 py-3 flex items-center justify-start md:justify-end gap-3 md:text-right">
                      <p className="text-[14px] sm:text-[15px] font-medium text-[#EFF3F6] tracking-[-0.012em] leading-snug order-2 md:order-1">
                        {pair.right}
                      </p>
                      <span
                        aria-hidden="true"
                        className="relative w-2 h-2 rounded-full bg-[#4B525C] shrink-0 order-1 md:order-2"
                      >
                        <span
                          ref={(el) => {
                            disagreeDotRefs.current[rightGlowIdx] = el;
                          }}
                          className="absolute inset-0 rounded-full bg-[#FBBF24]"
                        />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
