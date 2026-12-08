import { useEffect, useRef, type CSSProperties, type MouseEvent } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import {
  ConsensusSplitSection,
  ScrollDistillSection,
  whenGsapReady,
  type GsapMatchMedia,
} from './LandingScrollSections';
import {
  AskAnythingSection,
  InYourLanguageSection,
  PasteOrLinkSection,
  TrustSection,
} from './LandingFeatureSections';

interface LandingPageProps {
  onNavigateToApp: () => void;
}

interface CommentLineSpec {
  id: string;
  widthPx: number;
  heightPx: number;
  color: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  yc: number;
  blur0: number;
  blur1: number;
  opacity: number;
  duration: number;
  delay: number;
  desktopOnly: boolean;
}

const GREY_TONES = [
  '#5D6570',
  '#6E7782',
  '#7D8691',
  '#8D96A0',
  '#9BA3AC',
  '#A8B0B9',
] as const;

/**
 * Deterministic 60 thin comment-lines rising behind the headline in a column
 * (first 25 shown on mobile <768px; all 60 on desktop), drifting upward at
 * varied speeds before being pulled into the center #FF4500 answer beam.
 */
const HERO_COMMENT_LINES: CommentLineSpec[] = Array.from({ length: 60 }, (_, idx) => {
  const hashA = ((idx * 37 + 13) % 100) / 100;
  const hashB = ((idx * 61 + 29) % 100) / 100;
  const hashC = ((idx * 19 + 7) % 100) / 100;
  const spread = (hashA - 0.5) * 620;
  const widthPx = Math.round(78 + hashB * 210);
  const heightPx = idx % 4 === 0 ? 2.5 : idx % 2 === 0 ? 2 : 1.5;
  const startY = Math.round(140 + (idx / 60) * 520 + hashC * 90);
  const midY = Math.round(-230 + hashB * 240 - hashC * 95);
  const convergeY = 92;
  const duration = Number((1.38 + hashC * 0.24).toFixed(2));
  const delay = Number((hashB * 0.18).toFixed(2));
  const blur0 = Number((1.2 + hashA * 2.1).toFixed(1));
  const blur1 = Number((2.0 + hashC * 2.4).toFixed(1));
  const opacity = Number((0.28 + hashB * 0.16).toFixed(2));
  return {
    id: `cl-${idx}`,
    widthPx,
    heightPx,
    color: GREY_TONES[idx % GREY_TONES.length],
    x0: Math.round(spread),
    x1: Math.round(spread * 0.72),
    y0: startY,
    y1: midY,
    yc: convergeY,
    blur0,
    blur1,
    opacity,
    duration,
    delay,
    desktopOnly: idx >= 25,
  };
});

/**
 * 40px top-nav SVG brand mark echoing Threadwise's icon with a short
 * orange-red line-draw reveal on load (pure CSS/SVG, strictly transform & opacity).
 */
function NavBrandLogo() {
  return (
    <span
      className="w-10 h-10 rounded-[11px] relative inline-flex shrink-0 items-center justify-center bg-[#14161A] border border-white/[0.12] shadow-[0_6px_20px_-8px_rgba(255,69,0,0.45)]"
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="w-10 h-10" fill="none">
        {/* Subtle inner top highlight */}
        <path
          d="M9 1.25H31"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
        {/* Vertical thread stem */}
        <line
          x1="10.5"
          y1="9"
          x2="10.5"
          y2="31"
          stroke="#7A828C"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        {/* Top grey comment branch */}
        <line
          x1="10.5"
          y1="13"
          x2="14.5"
          y2="13"
          stroke="#7A828C"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <rect x="16.2" y="11.6" width="8.8" height="2.8" rx="1.4" fill="#8A929C" />
        {/* Bottom grey comment branch */}
        <line
          x1="10.5"
          y1="27"
          x2="14.5"
          y2="27"
          stroke="#7A828C"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <rect x="16.2" y="25.6" width="10.8" height="2.8" rx="1.4" fill="#8A929C" />
        {/* Middle orange-red answer branch — draws cleanly left-to-right on load */}
        <g className="tw-nav-logo-branch">
          <line
            x1="10.5"
            y1="20"
            x2="14.8"
            y2="20"
            stroke="#FF4500"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <rect x="16.2" y="18.35" width="12.1" height="3.3" rx="1.65" fill="#FF4500" />
        </g>
        {/* Orange-red endpoint dot */}
        <circle
          cx="30.8"
          cy="20"
          r="1.9"
          fill="#FF4500"
          className="tw-nav-logo-dot"
        />
      </svg>
    </span>
  );
}

/* Kept untouched for footer */
function BrandLogo({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const boxClass =
    size === 'sm'
      ? 'w-7 h-7 rounded-[7px]'
      : 'w-8 h-8 rounded-[8px]';
  return (
    <span
      className={`${boxClass} relative inline-flex shrink-0 overflow-hidden bg-[#141414] ring-1 ring-white/12`}
    >
      <img
        src="/assets/aistudio/image_681357a1.png"
        alt="Threadwise logo"
        className="w-full h-full object-cover scale-[2.16] select-none pointer-events-none"
      />
    </span>
  );
}

const MOCKUP_AGREE_POINTS = [
  '16 GB RAM is the real minimum once you run a browser, IDE, and Docker.',
  'Matte FHD IPS displays matter far more than thinner plastic bezels.',
  'Ask for battery cycle count (under 250) and at least a 6-month seller warranty.',
] as const;

const MOCKUP_MENTIONS: Array<{
  name: string;
  count: string;
  sentiment: 'Positive' | 'Mixed' | 'Negative';
  pillClass: string;
}> = [
  {
    name: 'ThinkPad T14',
    count: '19×',
    sentiment: 'Positive',
    pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
  },
  {
    name: 'Latitude 5420',
    count: '9×',
    sentiment: 'Positive',
    pillClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25',
  },
  {
    name: 'Acer Aspire 3',
    count: '6×',
    sentiment: 'Mixed',
    pillClass: 'bg-amber-500/15 text-amber-300 border-amber-400/25',
  },
  {
    name: 'HP 15s (TN)',
    count: '4×',
    sentiment: 'Negative',
    pillClass: 'bg-rose-500/15 text-rose-300 border-rose-400/25',
  },
];

export function LandingPage({ onNavigateToApp }: LandingPageProps) {
  const pageRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressRef = useRef<HTMLDivElement | null>(null);
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroCopyScrollRef = useRef<HTMLDivElement | null>(null);
  const heroMockupScrollRef = useRef<HTMLDivElement | null>(null);
  const heroTiltRef = useRef<HTMLDivElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);

  // Smooth eased cursor spotlight + subtle 3D mockup tilt (disabled on touch & reduced motion)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!isFinePointer || prefersReduced) return;

    const heroEl = heroSectionRef.current;
    const spotEl = spotlightRef.current;
    const tiltEl = heroTiltRef.current;
    if (!heroEl) return;

    const rect = heroEl.getBoundingClientRect();
    let targetX = rect.width * 0.5;
    let targetY = rect.height * 0.32;
    let curX = targetX;
    let curY = targetY;
    let targetSpotOpacity = 0;
    let curSpotOpacity = 0;

    let targetRx = 0;
    let targetRy = 0;
    let curRx = 0;
    let curRy = 0;
    let rafId = 0;

    const tick = () => {
      curX += (targetX - curX) * 0.1;
      curY += (targetY - curY) * 0.1;
      curSpotOpacity += (targetSpotOpacity - curSpotOpacity) * 0.08;
      curRx += (targetRx - curRx) * 0.075;
      curRy += (targetRy - curRy) * 0.075;

      if (spotEl) {
        spotEl.style.transform = `translate3d(${curX - 290}px, ${curY - 290}px, 0)`;
        spotEl.style.opacity = curSpotOpacity.toFixed(3);
      }
      if (tiltEl) {
        tiltEl.style.transform = `rotateX(${curRx.toFixed(2)}deg) rotateY(${curRy.toFixed(2)}deg)`;
      }

      const settled =
        Math.abs(targetX - curX) < 0.25 &&
        Math.abs(targetY - curY) < 0.25 &&
        Math.abs(targetSpotOpacity - curSpotOpacity) < 0.004 &&
        Math.abs(targetRx - curRx) < 0.01 &&
        Math.abs(targetRy - curRy) < 0.01;

      if (settled) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const box = heroEl.getBoundingClientRect();
      targetX = e.clientX - box.left;
      targetY = e.clientY - box.top;
      targetSpotOpacity = 1;

      const nx = Math.max(-1, Math.min(1, (targetX / Math.max(1, box.width) - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, (targetY / Math.max(1, box.height) - 0.5) * 2));
      // Subtle tilt a few degrees toward the mouse
      targetRy = nx * 3.4;
      targetRx = -ny * 2.6;
      ensureLoop();
    };

    const handleLeave = () => {
      targetSpotOpacity = 0;
      targetRx = 0;
      targetRy = 0;
      ensureLoop();
    };

    heroEl.addEventListener('pointermove', handleMove, { passive: true });
    heroEl.addEventListener('pointerleave', handleLeave, { passive: true });

    return () => {
      heroEl.removeEventListener('pointermove', handleMove);
      heroEl.removeEventListener('pointerleave', handleLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    let mm: GsapMatchMedia | null = null;
    const cancelWait = whenGsapReady((gsap) => {
      const pageEl = pageRef.current;
      const progressEl = scrollProgressRef.current;
      const heroEl = heroSectionRef.current;
      const copyEl = heroCopyScrollRef.current;
      const mockupEl = heroMockupScrollRef.current;
      if (!pageEl) return;

      mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          isDesktop: '(min-width: 768px) and (prefers-reduced-motion: no-preference)',
          isMobile: '(max-width: 767px) and (prefers-reduced-motion: no-preference)',
        },
        (context) => {
          const reduceMotion = Boolean(context.conditions?.reduceMotion);

          const revealNodes = Array.from(
            pageEl.querySelectorAll<HTMLElement>('.tw-reveal-section'),
          );

          if (reduceMotion) {
            if (progressEl) gsap.set(progressEl, { scaleX: 0, opacity: 0 });
            if (copyEl) gsap.set(copyEl, { y: 0, opacity: 1 });
            if (mockupEl) gsap.set(mockupEl, { y: 0, scale: 1 });
            gsap.set(revealNodes, { opacity: 1, y: 0 });
            return;
          }

          // Top hairline page scroll progress bar (strictly transform: scaleX)
          if (progressEl) {
            gsap.set(progressEl, { scaleX: 0, opacity: 1, transformOrigin: '0% 50%' });
            gsap.to(progressEl, {
              scaleX: 1,
              ease: 'none',
              scrollTrigger: {
                trigger: pageEl,
                start: 'top top',
                end: 'bottom bottom',
                scrub: 0.2,
              },
            });
          }

          // Apple-style hero scroll transition: headline fades, mockup scales 100% -> 92% & rises slightly
          if (heroEl && copyEl) {
            gsap.to(copyEl, {
              y: -38,
              opacity: 0.08,
              ease: 'none',
              scrollTrigger: {
                trigger: heroEl,
                start: 'top top',
                end: 'bottom top',
                scrub: 0.45,
              },
            });
          }

          if (heroEl && mockupEl) {
            gsap.to(mockupEl, {
              scale: 0.92,
              y: -42,
              transformOrigin: '50% 0%',
              ease: 'none',
              scrollTrigger: {
                trigger: heroEl,
                start: 'top top',
                end: 'bottom top',
                scrub: 0.45,
              },
            });
          }

          // Smooth editorial fade-up on below-the-fold sections
          revealNodes.forEach((node) => {
            gsap.fromTo(
              node,
              { opacity: 0, y: 28 },
              {
                opacity: 1,
                y: 0,
                duration: 0.72,
                ease: 'power3.out',
                scrollTrigger: {
                  trigger: node,
                  start: 'top 84%',
                  toggleActions: 'play none none none',
                },
              },
            );
          });
        },
      );
    });

    return () => {
      cancelWait();
      mm?.revert();
    };
  }, []);

  const handleAppLinkClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    onNavigateToApp();
  };

  const handleScrollTop = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSeeHowItWorks = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    const target =
      document.getElementById('how-it-works') || heroSectionRef.current?.nextElementSibling;
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      ref={pageRef}
      className="font-landing min-h-screen bg-[#0A0B0D] text-white antialiased selection:bg-[#FF4500]/30 selection:text-white overflow-x-clip"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-full focus:bg-white focus:text-[#0A0B0D] focus:text-[13.5px] focus:font-semibold focus:outline-2 focus:outline-offset-2 focus:outline-[#FF4500]"
      >
        Skip to content
      </a>

      {/* Sticky translucent top bar: 40px animated SVG logo left, "Try Threadwise" white pill right */}
      <header className="sticky top-0 z-40 h-[72px] bg-[#0A0B0D]/74 backdrop-blur-2xl border-b border-white/[0.07]">
        <div className="w-full max-w-[1180px] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-4">
          <a
            href="/"
            onClick={handleScrollTop}
            aria-label="Threadwise home"
            className="inline-flex items-center gap-3 text-white whitespace-nowrap shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF4500]"
          >
            <NavBrandLogo />
            <span className="text-[17px] font-semibold tracking-[-0.025em] text-white">
              Threadwise
            </span>
          </a>

          <a
            href="/app"
            onClick={handleAppLinkClick}
            className="min-h-[40px] px-5 rounded-full bg-white text-[#0A0B0D] text-[13.5px] font-semibold tracking-[-0.01em] inline-flex items-center justify-center shadow-[0_0_24px_-8px_rgba(255,255,255,0.45)] hover:bg-white/95 hover:-translate-y-[1px] active:scale-[0.98] transition-[background-color,transform,box-shadow] duration-200 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4500]"
          >
            Try Threadwise
          </a>
        </div>
        <div
          ref={scrollProgressRef}
          aria-hidden="true"
          className="absolute left-0 right-0 bottom-0 h-[1.5px] bg-[#FF4500] opacity-0 pointer-events-none will-change-transform"
        />
      </header>

      <main id="main-content">
        {/* Hero section — Apple product reveal with aurora, 60 rising lines, and peeking dark-glass mockup */}
        <section
          ref={heroSectionRef}
          aria-labelledby="tw-hero-heading"
          className="relative min-h-[calc(100svh-4.5rem)] flex flex-col items-center justify-start px-5 sm:px-8 pt-10 sm:pt-14 lg:pt-16 pb-12 sm:pb-16 overflow-hidden"
        >
          {/* Slow independent 3-blob aurora behind headline (brightens gently at 2.2–3.2s) */}
          <div
            aria-hidden="true"
            className="tw-aurora-stage absolute inset-0 pointer-events-none select-none overflow-hidden"
          >
            <div className="tw-aurora-orange absolute top-[4%] left-[22%] w-[min(620px,85vw)] h-[min(480px,68vw)] rounded-full" />
            <div className="tw-aurora-violet absolute top-[0%] right-[16%] w-[min(640px,88vw)] h-[min(500px,70vw)] rounded-full" />
            <div className="tw-aurora-teal absolute top-[18%] left-[36%] w-[min(560px,78vw)] h-[min(420px,62vw)] rounded-full" />
          </div>

          {/* Fine dot grid at 6% opacity fading smoothly toward the edges */}
          <div
            aria-hidden="true"
            className="tw-hero-dot-grid absolute inset-0 pointer-events-none select-none"
          />

          {/* Eased cursor spotlight (desktop fine pointers only) */}
          <div
            ref={spotlightRef}
            aria-hidden="true"
            className="tw-cursor-spotlight hidden md:block absolute top-0 left-0 w-[580px] h-[580px] rounded-full opacity-0 pointer-events-none select-none"
          />

          {/* Phase 1 (0–1.2s) -> Phase 3 (1.2–1.65s): 60 comment-lines rising & converging (25 on mobile) */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-[760px] flex items-center justify-center pointer-events-none select-none overflow-hidden z-[1]"
          >
            {HERO_COMMENT_LINES.map((line) => {
              const cssVars = {
                width: `${line.widthPx}px`,
                height: `${line.heightPx}px`,
                backgroundColor: line.color,
                '--tw-x0': `${line.x0}px`,
                '--tw-x1': `${line.x1}px`,
                '--tw-y0': `${line.y0}px`,
                '--tw-y1': `${line.y1}px`,
                '--tw-yc': `${line.yc}px`,
                '--tw-blur0': `${line.blur0}px`,
                '--tw-blur1': `${line.blur1}px`,
                '--tw-op': String(line.opacity),
                '--tw-dur': `${line.duration}s`,
                '--tw-delay': `${line.delay}s`,
              } as CSSProperties;
              return (
                <span
                  key={line.id}
                  style={cssVars}
                  className={`tw-comment-line absolute rounded-full ${line.desktopOnly ? 'hidden md:block' : 'block'}`}
                />
              );
            })}
          </div>

          {/* Headline + sub + buttons read as one tight, cohesive group */}
          <div
            ref={heroCopyScrollRef}
            className="relative z-10 w-full max-w-[1040px] mx-auto flex flex-col items-center text-center will-change-transform"
          >
            <h1
              id="tw-hero-heading"
              className="text-[clamp(56px,8.2vw,120px)] font-bold tracking-[-0.048em] leading-[0.98] text-white"
            >
              <span className="block">
                <span className="tw-hero-word" style={{ '--tw-wd': '0.40s' } as CSSProperties}>
                  Read
                </span>{' '}
                <span className="tw-hero-word" style={{ '--tw-wd': '0.48s' } as CSSProperties}>
                  less.
                </span>
              </span>
              <span className="relative inline-block overflow-hidden pb-[0.06em] -mb-[0.06em]">
                <span
                  className="tw-hero-word bg-gradient-to-b from-white via-[#F1F4F8] to-[#C8D0DA] bg-clip-text text-transparent"
                  style={{ '--tw-wd': '0.56s' } as CSSProperties}
                >
                  Know
                </span>{' '}
                <span
                  className="tw-hero-word bg-gradient-to-b from-white via-[#F1F4F8] to-[#C8D0DA] bg-clip-text text-transparent"
                  style={{ '--tw-wd': '0.64s' } as CSSProperties}
                >
                  more.
                </span>
                {/* One-time slow light sheen sweeping across "Know more." 1s after reveal */}
                <span
                  aria-hidden="true"
                  className="tw-know-sheen-beam pointer-events-none absolute inset-y-0 left-0 w-[46%]"
                />
              </span>
            </h1>

            <p className="tw-hero-sub-in mt-4 sm:mt-5 text-[18px] sm:text-[22px] font-normal tracking-[-0.018em] leading-[1.4] text-[#A1A9B1] max-w-[560px] text-balance">
              Paste a long thread. Get the answer.
            </p>

            <div className="tw-hero-cta-in mt-6 sm:mt-7 flex flex-wrap items-center justify-center gap-5 sm:gap-7">
              <a
                href="/app"
                onClick={handleAppLinkClick}
                className="group tw-hero-primary-pill min-h-[52px] px-7 sm:px-8 rounded-full bg-white text-[#0A0B0D] text-[15.5px] font-semibold tracking-[-0.012em] inline-flex items-center gap-2 hover:-translate-y-[2px] active:scale-[0.98] transition-[transform,box-shadow,background-color] duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#FF4500]"
              >
                <span>Try Threadwise</span>
                <ArrowRight
                  className="w-4 h-4 transition-transform duration-200 ease-out group-hover:translate-x-[4px]"
                  aria-hidden="true"
                />
              </a>

              <a
                href="#how-it-works"
                onClick={handleSeeHowItWorks}
                className="min-h-[44px] px-1 text-[15.5px] font-medium text-[#A1A9B1] hover:text-white transition-colors duration-200 inline-flex items-center whitespace-nowrap rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF4500]"
              >
                See how it works
              </a>
            </div>
          </div>

          {/* Large dark-glass product mockup peeking up from the bottom edge of the viewport */}
          <div
            ref={heroMockupScrollRef}
            className="relative z-10 w-full max-w-[900px] mx-auto mt-10 sm:mt-12 lg:mt-14 tw-hero-stage-3d will-change-transform"
          >
            <div ref={heroTiltRef} className="tw-hero-tilt-plane relative">
              {/* Glowing orange-red merged line expanding straight into the Best Answer panel */}
              <div
                aria-hidden="true"
                className="tw-hero-merge-beam pointer-events-none absolute left-1/2 top-[39%] z-20 h-[4px] w-[min(820px,92%)] rounded-full"
              />

              {/* Main 900px dark glass summary card (glass backdrop builds around Best Answer) */}
              <div
                aria-label="Preview of a Threadwise budget laptop summary"
                className="relative w-full rounded-[16px] overflow-hidden text-left"
              >
                <div
                  aria-hidden="true"
                  className="tw-mockup-glass-bg pointer-events-none absolute inset-0 rounded-[16px] border border-[#2A3236] bg-[#101318]/88 backdrop-blur-2xl"
                >
                  {/* Subtle top edge highlight */}
                  <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                </div>

                <div className="relative z-10 p-5 sm:p-7 lg:p-8 space-y-5">
                  {/* Card meta bar */}
                  <div className="tw-mockup-row-1 flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/[0.07] text-[12px] text-[#8D96A0]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex h-2 w-2 rounded-full bg-[#FF4500]" aria-hidden="true" />
                      <span className="font-medium text-[#D2D8DF]">r/SuggestALaptop</span>
                      <span aria-hidden="true" className="opacity-45">·</span>
                      <span className="tabular-nums">86% consensus</span>
                      <span aria-hidden="true" className="hidden sm:inline opacity-45">·</span>
                      <span className="hidden sm:inline tabular-nums">38 sec read</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#7D8691]">
                      Summarized by Gemini
                    </span>
                  </div>

                  {/* Title & short TL;DR */}
                  <div className="tw-mockup-row-2 space-y-2">
                    <h2 className="text-[19px] sm:text-[23px] font-bold tracking-[-0.03em] leading-snug text-white">
                      Best budget laptop for coding &amp; college under ₹35,000?
                    </h2>
                    <p className="text-[13.5px] sm:text-[14.5px] leading-[1.6] text-[#A1A9B1] max-w-[74ch]">
                      <span className="font-semibold text-[#D6DCE2]">TL;DR — </span>
                      Skip cheap new Celeron laptops with glossy TN screens. A refurbished business ThinkPad T14 gives you better keyboard feel, quiet thermals, and 7–9 hours of real battery life.
                    </p>
                  </div>

                  {/* Best answer panel — anchor built from the merged orange-red line */}
                  <div className="tw-mockup-best-answer relative rounded-[12px] border border-[#FF4500]/28 bg-gradient-to-r from-[#FF4500]/[0.13] via-[#FF4500]/[0.05] to-white/[0.015] pl-5 pr-4 py-4 overflow-hidden">
                    {/* Crisp #FF4500 left edge */}
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-0 bottom-0 w-[3.5px] bg-[#FF4500]"
                    />
                    {/* Soft pulsing glow along left edge (every 4s after settle) */}
                    <span
                      aria-hidden="true"
                      className="tw-best-answer-edge-glow absolute -left-1 top-1 bottom-1 w-3 pointer-events-none"
                    />
                    <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[#FF7A4D]">
                      Best answer
                    </p>
                    <p className="mt-1 text-[15px] sm:text-[16.5px] font-semibold tracking-[-0.018em] leading-snug text-white">
                      Get a refurbished ThinkPad T14 Gen 2 (Ryzen 5 Pro, 16 GB RAM, 512 GB SSD) around ₹26,000–₹29,000.
                    </p>
                    <p className="mt-1 text-[12.5px] sm:text-[13px] text-[#A1A9B1]">
                      Backed by 19 commenters citing spare-part availability, matte IPS displays, and upgradeable memory.
                    </p>
                  </div>

                  {/* What people agree on — 3 green-checked lines */}
                  <div className="tw-mockup-row-3 space-y-2.5">
                    <p className="text-[12px] font-semibold tracking-[-0.005em] text-[#D6DCE2]">
                      What people agree on
                    </p>
                    <ul className="space-y-2">
                      {MOCKUP_AGREE_POINTS.map((point) => (
                        <li
                          key={point}
                          className="flex items-start gap-2.5 text-[13px] sm:text-[13.5px] leading-snug text-[#C4CCD4]"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-0.5 w-4 h-4 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 inline-flex items-center justify-center shrink-0"
                          >
                            <Check className="w-2.5 h-2.5 stroke-[2.8]" />
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Where they disagree — blue & orange mini panels */}
                  <div className="tw-mockup-row-4 space-y-2.5 pt-1">
                    <p className="text-[12px] font-semibold tracking-[-0.005em] text-[#D6DCE2]">
                      Where they disagree
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-[11px] border border-sky-400/25 bg-sky-500/[0.08] p-3.5">
                        <p className="text-[11.5px] font-semibold text-sky-300">
                          Refurbished business class
                        </p>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-[#B9C5D0]">
                          ThinkPad T14 and Latitude 5420 beat new ₹35k laptops on hinge durability, keyboard travel, and repairability.
                        </p>
                      </div>
                      <div className="rounded-[11px] border border-[#FF6B3D]/28 bg-[#FF4500]/[0.08] p-3.5">
                        <p className="text-[11.5px] font-semibold text-[#FF9B76]">
                          New entry-level warranty
                        </p>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-[#C9BEB9]">
                          First-time buyers prefer a brand-new Acer Aspire or Vivobook for official 1-year OEM doorstep warranty.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Left floating 3D card: "Mentioned in the thread" with sentiment pills (hidden on mobile <768px) */}
              <div
                aria-hidden="true"
                className="hidden md:block absolute -left-4 lg:-left-16 xl:-left-24 bottom-[18%] z-20 w-[206px] lg:w-[228px] pointer-events-none select-none"
              >
                <div className="tw-bob-a">
                  <div className="tw-float-card-left relative rounded-[14px] border border-[#2A3236] bg-[#12161D]/92 backdrop-blur-xl p-3.5 text-left overflow-hidden">
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                    <p className="text-[11px] font-semibold tracking-[-0.01em] text-[#D6DCE2] mb-2.5">
                      Mentioned in the thread
                    </p>
                    <ul className="space-y-2">
                      {MOCKUP_MENTIONS.map((item) => (
                        <li
                          key={item.name}
                          className="flex items-center justify-between gap-2 text-[11.5px]"
                        >
                          <div className="min-w-0 flex items-center gap-1.5">
                            <span className="font-medium text-white truncate">{item.name}</span>
                            <span className="font-mono text-[10px] text-[#7D8691] tabular-nums shrink-0">
                              {item.count}
                            </span>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded-full border text-[9.5px] font-semibold shrink-0 ${item.pillClass}`}
                          >
                            {item.sentiment}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Right floating 3D pill: "42 comments analyzed" (hidden on mobile <768px) */}
              <div
                aria-hidden="true"
                className="hidden md:block absolute -right-3 lg:-right-14 xl:-right-20 top-[15%] z-20 pointer-events-none select-none"
              >
                <div className="tw-bob-b">
                  <div className="tw-float-card-right relative rounded-full border border-[#2A3236] bg-[#12161D]/94 backdrop-blur-xl px-4 py-2.5 inline-flex items-center gap-2.5 whitespace-nowrap overflow-hidden">
                    <div className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                    <span className="w-2 h-2 rounded-full bg-[#FF4500] shadow-[0_0_10px_#FF4500]" />
                    <span className="text-[12.5px] font-semibold tracking-[-0.01em] text-white tabular-nums">
                      42 comments analyzed
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Soft bottom vignette so the peeking glass card melts gracefully into the next section */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0A0B0D] via-[#0A0B0D]/60 to-transparent z-[15]"
          />
        </section>

        {/* Scroll anchor for "See how it works" link */}
        <span id="how-it-works" className="block scroll-mt-[72px]" aria-hidden="true" />

        {/* Scroll-pinned comment stream collapsing into one Best Answer card */}
        <ScrollDistillSection />

        {/* Scroll-scrubbed agreement vs disagreement split section */}
        <ConsensusSplitSection />

        {/* 1) Ask it anything — typing pill input & word-by-word streaming answers */}
        <AskAnythingSection />

        {/* 2) Paste text. Or just a link. — animated pill switch & typed URL card */}
        <PasteOrLinkSection />

        {/* 3) In your language. — scroll-crossfading multilingual summary card */}
        <InYourLanguageSection />

        {/* Quiet product demonstration — pure CSS/SVG geometry mirroring real Threadwise output */}
        <section className="tw-reveal-section py-24 sm:py-36 px-5 sm:px-8 border-t border-white/[0.06]">
          <div className="w-full max-w-[1040px] mx-auto">
            <div className="max-w-[680px] mx-auto text-center">
              <h2 className="text-[clamp(2rem,4.8vw,3.5rem)] font-bold tracking-[-0.038em] leading-[1.08] text-white text-balance">
                Noise goes in.
                <br />
                Clarity comes out.
              </h2>
              <p className="mt-5 text-[17px] sm:text-[19px] leading-relaxed text-[#A1A9B1] tracking-[-0.01em] text-balance">
                Threadwise extracts the real consensus, shows where commenters split, and verifies every quote straight against the source.
              </p>
            </div>

            {/* Minimal Apple-like dark distillation preview (SVG + typography only) */}
            <div className="mt-16 sm:mt-20 grid grid-cols-1 lg:grid-cols-[0.82fr_1.18fr] gap-px rounded-3xl overflow-hidden bg-white/[0.08] border border-white/[0.08]">
              {/* Left: raw comment noise represented with crisp SVG lines */}
              <div className="bg-[#0E1014] p-8 sm:p-11 flex flex-col justify-between gap-10">
                <div>
                  <p className="text-[13px] font-medium text-[#A1A9B1]">
                    Before · 342 comments
                  </p>
                  <p className="mt-2 text-[19px] font-semibold tracking-[-0.02em] text-white">
                    Endless nested replies.
                  </p>
                </div>

                <svg
                  viewBox="0 0 320 196"
                  className="w-full h-auto"
                  aria-hidden="true"
                >
                  {/* Vertical thread rail echoing the uploaded Threadwise logo */}
                  <line x1="12" y1="8" x2="12" y2="188" stroke="#363B42" strokeWidth="2" strokeLinecap="round" />
                  <line x1="42" y1="42" x2="42" y2="108" stroke="#2B3036" strokeWidth="1.5" strokeLinecap="round" />
                  <line x1="42" y1="138" x2="42" y2="182" stroke="#2B3036" strokeWidth="1.5" strokeLinecap="round" />

                  <rect x="26" y="12" width="184" height="5" rx="2.5" fill="#464C54" />
                  <rect x="26" y="24" width="248" height="4" rx="2" fill="#2E333A" />

                  <rect x="56" y="44" width="152" height="4.5" rx="2.25" fill="#3F454D" />
                  <rect x="56" y="55" width="212" height="4" rx="2" fill="#292E34" />
                  <rect x="56" y="66" width="128" height="4" rx="2" fill="#24292F" />

                  <rect x="56" y="84" width="192" height="4.5" rx="2.25" fill="#FF4500" fillOpacity="0.85" />
                  <rect x="56" y="95" width="144" height="4" rx="2" fill="#4B525A" />

                  <rect x="26" y="118" width="224" height="5" rx="2.5" fill="#3B4148" />
                  <rect x="56" y="138" width="176" height="4" rx="2" fill="#2D3239" />
                  <rect x="56" y="150" width="228" height="4" rx="2" fill="#262B31" />
                  <rect x="56" y="162" width="114" height="4" rx="2" fill="#22272D" />
                  <rect x="56" y="176" width="160" height="4" rx="2" fill="#282D34" />
                </svg>

                <p className="text-[13px] text-[#6E7680] tabular-nums">
                  ~24 min reading time
                </p>
              </div>

              {/* Right: distilled structured answer */}
              <div className="bg-[#111318] p-8 sm:p-11 flex flex-col justify-between gap-8">
                <div>
                  <p className="text-[13px] font-medium text-[#A1A9B1] tabular-nums">
                    After · 84% consensus · 40 sec read
                  </p>
                  <div className="mt-4 h-[3px] w-12 rounded-full bg-[#FF4500]" />
                  <h3 className="mt-5 text-[22px] sm:text-[26px] font-semibold tracking-[-0.025em] leading-snug text-white">
                    Skip vinyl gaming chairs. Pick adjustable mesh lumbar or a refurbished office chair.
                  </h3>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#A1A9B1]">
                    Repeated by 29 commenters with multi-year ownership. Breathability and warranty service drove the verdict over aesthetics.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-white/[0.07]">
                  <div>
                    <p className="text-[12.5px] font-medium text-white">
                      Where people split
                    </p>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-[#A1A9B1]">
                      New mid-range mesh with local warranty versus used flagship frames without return policies.
                    </p>
                  </div>
                  <div>
                    <p className="text-[12.5px] font-medium text-white">
                      Verified quote
                    </p>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-[#A1A9B1] italic">
                      “Gaming chairs are lumbar traps dressed up in vinyl.”
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric editorial capabilities */}
        <section className="tw-reveal-section py-24 sm:py-36 px-5 sm:px-8 border-t border-white/[0.06]">
          <div className="w-full max-w-[1040px] mx-auto">
            <h2 className="text-[clamp(2rem,4.5vw,3.25rem)] font-bold tracking-[-0.036em] leading-[1.08] text-white max-w-[640px] text-balance">
              Built for people who read before they decide.
            </h2>

            <div className="mt-14 sm:mt-18 grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Wide lead block */}
              <div className="md:col-span-2 rounded-3xl bg-[#111318] border border-white/[0.07] p-8 sm:p-12 flex flex-col md:flex-row md:items-end justify-between gap-8">
                <div className="max-w-[520px]">
                  <p className="text-[13px] font-mono text-[#FF4500] tabular-nums">01</p>
                  <h3 className="mt-3 text-[24px] sm:text-[30px] font-bold tracking-[-0.03em] text-white">
                    Search the web and summarize in one step.
                  </h3>
                  <p className="mt-3 text-[16px] leading-relaxed text-[#A1A9B1]">
                    Find discussions across Reddit, Hacker News, and the open web with clickable direct sources — then open any thread straight into a structured summary.
                  </p>
                </div>

                {/* Minimal inline SVG motif inspired by the Threadwise logo */}
                <svg
                  viewBox="0 0 180 88"
                  className="w-40 sm:w-44 shrink-0 self-start md:self-end"
                  aria-hidden="true"
                >
                  <line x1="16" y1="8" x2="16" y2="80" stroke="#4D545E" strokeWidth="3.5" strokeLinecap="round" />
                  <line x1="16" y1="22" x2="36" y2="22" stroke="#4D545E" strokeWidth="3.5" strokeLinecap="round" />
                  <rect x="46" y="18.5" width="58" height="7" rx="3.5" fill="#4D545E" />
                  <line x1="16" y1="44" x2="36" y2="44" stroke="#FF4500" strokeWidth="3.5" strokeLinecap="round" />
                  <rect x="46" y="40.5" width="96" height="7" rx="3.5" fill="#FF4500" />
                  <circle cx="158" cy="44" r="5" fill="#FF4500" />
                  <line x1="16" y1="66" x2="36" y2="66" stroke="#4D545E" strokeWidth="3.5" strokeLinecap="round" />
                  <rect x="46" y="62.5" width="76" height="7" rx="3.5" fill="#4D545E" />
                </svg>
              </div>

              <div className="rounded-3xl bg-[#111318] border border-white/[0.07] p-8 sm:p-10">
                <p className="text-[13px] font-mono text-[#FF4500] tabular-nums">02</p>
                <h3 className="mt-3 text-[22px] sm:text-[25px] font-bold tracking-[-0.028em] text-white">
                  Every quote verified.
                </h3>
                <p className="mt-3 text-[15.5px] leading-relaxed text-[#A1A9B1]">
                  Mention counts and key quotes are checked against the original text before they reach your screen. Click any quote to jump directly to its passage.
                </p>
              </div>

              <div className="rounded-3xl bg-[#111318] border border-white/[0.07] p-8 sm:p-10">
                <p className="text-[13px] font-mono text-[#FF4500] tabular-nums">03</p>
                <h3 className="mt-3 text-[22px] sm:text-[25px] font-bold tracking-[-0.028em] text-white">
                  Compare, bookmark, ask.
                </h3>
                <p className="mt-3 text-[15.5px] leading-relaxed text-[#A1A9B1]">
                  Ask grounded follow-up questions, compare two saved threads side by side, keep research notes, listen aloud, or export clean Markdown.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Built to be trusted — 3 verification principles fading in one by one */}
        <TrustSection />

        {/* Closing Apple-style CTA */}
        <section
          aria-labelledby="tw-final-cta-heading"
          className="tw-reveal-section relative py-32 sm:py-44 px-5 sm:px-8 border-t border-white/[0.06] overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="tw-hero-aura absolute bottom-0 left-1/2 w-[min(780px,110vw)] h-[340px] pointer-events-none"
          />
          <div className="relative z-10 w-full max-w-[780px] mx-auto text-center flex flex-col items-center">
            <div className="w-20 h-[4px] rounded-full bg-[#FF4500] mb-10" />
            <h2
              id="tw-final-cta-heading"
              className="text-[clamp(2.7rem,7vw,5rem)] font-bold tracking-[-0.044em] leading-[1.03] text-white text-balance"
            >
              Skip to the answer.
            </h2>
            <a
              href="/app"
              onClick={handleAppLinkClick}
              className="group tw-cta-surface mt-10 min-h-[58px] px-10 rounded-full bg-white text-[#0A0B0D] text-[17px] font-semibold tracking-[-0.012em] inline-flex items-center gap-2.5 hover:bg-white/95 hover:-translate-y-0.5 active:scale-[0.98] transition-[background-color,transform,box-shadow] duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#FF4500]"
            >
              <span>Try Threadwise</span>
              <ArrowRight
                className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </a>
            <p className="mt-4 text-[14px] text-[#A1A9B1] tracking-[-0.005em]">
              No account needed.
            </p>
          </div>
        </section>
      </main>

      {/* Quiet minimal footer */}
      <footer className="border-t border-white/[0.06] py-9 px-5 sm:px-8">
        <div className="w-full max-w-[1160px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-[#A1A9B1]">
          <a
            href="/"
            onClick={handleScrollTop}
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF4500]"
          >
            <BrandLogo size="sm" />
            <span className="font-medium text-white">Threadwise</span>
          </a>

          <nav aria-label="Footer navigation" className="flex items-center gap-6">
            <a
              href="/app"
              onClick={handleAppLinkClick}
              className="hover:text-white transition-colors whitespace-nowrap rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF4500]"
            >
              Open app
            </a>
            <a
              href="#main-content"
              onClick={handleScrollTop}
              className="hover:text-white transition-colors whitespace-nowrap rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF4500]"
            >
              Back to top
            </a>
            <span className="text-[#6E7680]">© 2026 Threadwise</span>
          </nav>
        </div>
      </footer>
    </div>
  );
}
