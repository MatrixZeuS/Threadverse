import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import {
  CheckCircle2,
  Globe,
  Highlighter,
  Link2,
  MessageSquare,
  Scale,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import type { SummaryLanguage, SummaryLength } from '../types/thread';
import { saveLandingPrefill } from '../utils/ergoChairSample';
import {
  ThreadwiseLogoMark,
  usePrefersReducedMotion,
} from './ThreadVisualPrimitives';
import { LandingLightSections } from './LandingLightSections';

interface LandingPageProps {
  onNavigateToApp: () => void;
}

const LENGTH_CYCLE: SummaryLength[] = ['Normal', 'Detailed', 'Brief'];
const LANGUAGE_CYCLE: SummaryLanguage[] = ['English', 'Hindi', 'Kannada', 'Tamil', 'Telugu'];
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function LandingPage({ onNavigateToApp }: LandingPageProps) {
  const reducedMotion = usePrefersReducedMotion();
  const heroSectionRef = useRef<HTMLElement | null>(null);

  const [isScrolled, setIsScrolled] = useState(false);
  const [navVisible, setNavVisible] = useState(true);
  const lastScrollYRef = useRef(0);

  const [heroInput, setHeroInput] = useState('');
  const [heroError, setHeroError] = useState<string | null>(null);
  const [selectedLength, setSelectedLength] = useState<SummaryLength>('Normal');
  const [selectedLanguage, setSelectedLanguage] = useState<SummaryLanguage>('English');

  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroSectionRef,
    offset: ['start start', 'end start'],
  });

  const heroCopyY = useTransform(heroScrollProgress, [0, 1], [0, -34]);
  const heroCopyOpacity = useTransform(heroScrollProgress, [0, 0.65], [1, 0.2]);
  const showcaseY = useTransform(heroScrollProgress, [0, 1], [0, 22]);
  const showcaseScale = useTransform(heroScrollProgress, [0, 1], [1, 0.965]);
  const glowOpacity = useTransform(heroScrollProgress, [0, 0.5, 1], [0.95, 1, 0.55]);
  const glowScale = useTransform(heroScrollProgress, [0, 1], [1, 1.08]);
  const promptBarY = useTransform(heroScrollProgress, [0, 1], [0, -22]);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setIsScrolled(y > 36);
      if (y <= 64) {
        setNavVisible(true);
      } else if (y > lastScrollYRef.current + 6) {
        setNavVisible(false);
      } else if (y < lastScrollYRef.current - 6) {
        setNavVisible(true);
      }
      lastScrollYRef.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleOpenWorkspace = () => {
    saveLandingPrefill('__summarize__', undefined, {
      length: selectedLength,
      language: selectedLanguage,
    });
    onNavigateToApp();
  };

  const handleOpenPreview = () => {
    saveLandingPrefill('__preview__', undefined, {
      length: selectedLength,
      language: selectedLanguage,
    });
    onNavigateToApp();
  };

  const handleHeroSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = heroInput.trim();
    if (!trimmed) {
      setHeroError('Paste a discussion link or thread text first.');
      return;
    }
    setHeroError(null);
    saveLandingPrefill(trimmed, undefined, {
      length: selectedLength,
      language: selectedLanguage,
    });
    onNavigateToApp();
  };

  const cycleLength = () => {
    const idx = LENGTH_CYCLE.indexOf(selectedLength);
    setSelectedLength(LENGTH_CYCLE[(idx + 1) % LENGTH_CYCLE.length]);
  };

  const cycleLanguage = () => {
    const idx = LANGUAGE_CYCLE.indexOf(selectedLanguage);
    setSelectedLanguage(LANGUAGE_CYCLE[(idx + 1) % LANGUAGE_CYCLE.length]);
  };

  return (
    <div className="font-landing min-h-screen bg-[#0B0B0D] text-[#F2F2F3] selection:bg-[#F25C1A]/30 overflow-x-clip">
      {/* TOP BAR (3-Zone Contract: Brand Left | Navigation Links Center | Actions Right) */}
      <header
        className={`fixed top-0 left-0 right-0 z-40 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          navVisible ? 'translate-y-0' : '-translate-y-[120%]'
        } ${
          isScrolled
            ? 'bg-[#0B0B0D]/88 backdrop-blur-md border-b border-white/[0.08]'
            : 'bg-transparent border-b border-transparent'
        }`}
      >
        <div className="max-w-[1140px] mx-auto h-[66px] px-5 sm:px-8 flex items-center justify-between gap-4">
          {/* Zone 1: Brand */}
          <a
            href="#hero"
            className="inline-flex items-center gap-2.5 text-left shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5B5BF0]"
          >
            <ThreadwiseLogoMark className="w-8 h-8" variant="dark" />
            <span className="text-[17px] font-semibold tracking-[-0.02em] text-white whitespace-nowrap">
              Threadwise
            </span>
          </a>

          {/* Zone 2: Clean anchor nav */}
          <nav
            aria-label="Homepage sections"
            className="hidden md:flex items-center gap-7 text-[13.5px] font-medium text-[#A1A1AA]"
          >
            <a href="#languages" className="hover:text-white transition-colors whitespace-nowrap">
              Languages
            </a>
            <a href="#features" className="hover:text-white transition-colors whitespace-nowrap">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors whitespace-nowrap">
              How it works
            </a>
            <button
              type="button"
              onClick={handleOpenPreview}
              className="hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Live sample
            </button>
          </nav>

          {/* Zone 3: Workspace actions */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleOpenWorkspace}
              className="hidden sm:inline-flex text-[13.5px] font-medium text-[#D4D4D8] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              Open /app
            </button>
            <button
              type="button"
              onClick={handleOpenWorkspace}
              className="min-h-[38px] px-4 rounded-lg bg-[#F25C1A] hover:bg-[#FF6B2B] text-white text-[13.5px] font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 whitespace-nowrap cursor-pointer"
            >
              Try Threadwise
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* SECTION 1: Dark Hero + Bottom Ember Glow Workflow Showcase + Floating White Prompt Bar */}
        <section
          ref={heroSectionRef}
          id="hero"
          className="relative bg-[#0B0B0D] pt-28 sm:pt-32 pb-16 sm:pb-20 overflow-hidden"
        >
          <motion.div
            style={
              reducedMotion
                ? undefined
                : { y: heroCopyY, opacity: heroCopyOpacity }
            }
            className="will-change-transform"
          >
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: EASE_OUT }}
              className="max-w-[1040px] mx-auto px-5 sm:px-8 text-center"
            >
              <h1 className="font-display text-[38px] sm:text-[54px] lg:text-[62px] font-semibold tracking-[-0.03em] leading-[1.07] text-white max-w-[760px] mx-auto text-balance">
                Read the whole thread in twenty seconds
              </h1>
              <p className="mt-4 text-[16px] sm:text-[17px] leading-[1.6] text-[#9CA3AF] max-w-[540px] mx-auto text-pretty">
                Paste a discussion link or raw comments. Threadwise turns messy replies into full summaries with highlighted terms, who commented, and direct sources.
              </p>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleOpenWorkspace}
                  className="min-h-[42px] px-5 rounded-lg bg-[#F25C1A] hover:bg-[#FF6B2B] text-white text-[14px] font-semibold active:scale-[0.98] transition-[background-color,transform] duration-150 cursor-pointer"
                >
                  Try Threadwise
                </button>
                <button
                  type="button"
                  onClick={handleOpenPreview}
                  className="min-h-[42px] px-5 rounded-lg bg-[#16161A] hover:bg-[#1E1E24] border border-white/15 text-white text-[14px] font-medium active:scale-[0.98] transition-[background-color,border-color,transform] duration-150 cursor-pointer"
                >
                  Live preview
                </button>
              </div>
              <p className="mt-3 text-[12.5px] text-[#8E939E]">
                No account needed · Works on Reddit, Hacker News, and pasted threads.
              </p>
            </motion.div>
          </motion.div>

          {/* Dark Workflow Canvas with Warm Bottom Orange Glow (scroll-scrubbed depth) */}
          <div className="mt-10 max-w-[1040px] mx-auto px-4 sm:px-8">
            <motion.div
              style={
                reducedMotion
                  ? undefined
                  : { y: showcaseY, scale: showcaseScale }
              }
              className="will-change-transform"
            >
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 24, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.55, delay: 0.08, ease: EASE_OUT }}
                className="relative rounded-2xl border border-white/[0.09] bg-[#111114] overflow-hidden shadow-[0_32px_90px_-24px_rgba(0,0,0,0.85)]"
              >
                <motion.div
                  aria-hidden="true"
                  style={
                    reducedMotion
                      ? undefined
                      : { opacity: glowOpacity, scale: glowScale }
                  }
                  className="tw-infera-orange-glow absolute inset-0 pointer-events-none origin-bottom"
                />

                {/* Subtle file header bar inside showcase */}
                <div className="relative z-10 border-b border-white/[0.07] px-4 sm:px-5 py-2.5 flex items-center justify-between text-[12px] font-mono text-[#9CA3AF]">
                  <span>r/BuyItForLife · 42 comments · Source verified</span>
                  <span>chair_thread_summary.json</span>
                </div>

                {/* Connected 3-stage node diagram inside the dark frame */}
                <div className="relative z-10 p-5 sm:p-8 pb-16 sm:pb-20">
                  {/* Connecting hairlines on desktop */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 920 300"
                    className="hidden lg:block absolute inset-0 w-full h-full pointer-events-none opacity-45"
                    fill="none"
                  >
                    <motion.path
                      d="M325 148 C 360 148, 360 148, 392 148"
                      stroke="rgba(255,255,255,0.32)"
                      strokeWidth="1.25"
                      initial={reducedMotion ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.6, delay: 0.25, ease: EASE_OUT }}
                    />
                    <motion.path
                      d="M622 148 C 655 148, 650 62, 682 62"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.25"
                      initial={reducedMotion ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.6, delay: 0.38, ease: EASE_OUT }}
                    />
                    <motion.path
                      d="M622 148 C 655 148, 650 150, 682 150"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.25"
                      initial={reducedMotion ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.6, delay: 0.44, ease: EASE_OUT }}
                    />
                    <motion.path
                      d="M622 148 C 655 148, 650 238, 682 238"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.25"
                      initial={reducedMotion ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.6, delay: 0.5, ease: EASE_OUT }}
                    />
                  </svg>

                  <div className="relative grid grid-cols-1 lg:grid-cols-[1.15fr_0.9fr_0.95fr] gap-4 sm:gap-6 items-center">
                    {/* Left: Comment source code & attribution */}
                    <motion.div
                      initial={reducedMotion ? false : { opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.42, delay: 0.14, ease: EASE_OUT }}
                      className="space-y-3"
                    >
                      <div className="rounded-xl border border-white/[0.1] bg-[#18181D]/95 px-4 py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
                        <span className="font-medium text-white inline-flex items-center gap-2">
                          <Link2 className="w-3.5 h-3.5 text-[#F25C1A]" aria-hidden="true" />
                          <span>Best ergonomic office chair under $200</span>
                        </span>
                        <span className="font-mono text-[11.5px] text-[#9CA3AF]">u/chair_hunter</span>
                      </div>

                      <div className="rounded-xl border border-white/[0.1] bg-[#16161B]/95 p-4 font-mono text-[11.5px] leading-[1.65] text-[#C9CED6]">
                        <div className="text-[#8A8F98] mb-1.5 flex items-center justify-between">
                          <span>Parsed thread comments</span>
                          <span>42 replies</span>
                        </div>
                        <div>
                          <span className="text-[#9696FF]">u/ergo_desk</span>{' '}
                          <span className="text-[#3DDC84]">(+184 pts)</span> · r/BuyItForLife
                        </div>
                        <div className="pl-2 text-[#E5E7EB]">
                          “Bought a 2014{' '}
                          <mark className="rounded px-1 bg-[#F5B13D]/30 text-[#FEF08A]">
                            Aeron
                          </mark>{' '}
                          for{' '}
                          <mark className="rounded px-1 bg-[#F5B13D]/30 text-[#FEF08A]">
                            $260
                          </mark>{' '}
                          — still feels new.”
                        </div>
                        <div className="mt-2">
                          <span className="text-[#9696FF]">u/wfh_bench</span>{' '}
                          <span className="text-[#F5B13D]">(+97 pts)</span> · r/BuyItForLife
                        </div>
                        <div className="pl-2 text-[#E5E7EB]">
                          “Staples{' '}
                          <mark className="rounded px-1 bg-[#F5B13D]/30 text-[#FEF08A]">
                            Hyken
                          </mark>{' '}
                          hits $160 on sale; mesh sags at 18 mo.”
                        </div>
                      </div>
                    </motion.div>

                    {/* Center: Highlight & consensus engine node */}
                    <motion.div
                      initial={reducedMotion ? false : { opacity: 0, y: 14, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.45, delay: 0.24, ease: EASE_OUT }}
                      className="rounded-xl border border-[#F25C1A]/35 bg-[#1B1716]/95 p-4 sm:p-5 space-y-3 shadow-[0_18px_40px_-16px_rgba(242,92,26,0.35)]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#FDBA74]">
                          <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Best answer · 78% agree</span>
                        </span>
                        <span className="font-mono text-[#E5E7EB]">$250</span>
                      </div>
                      <p className="text-[15px] font-semibold text-white leading-snug">
                        A used Herman Miller Aeron is the consensus long-term pick.
                      </p>
                      <p className="text-[12.5px] leading-relaxed text-[#D1D5DB]">
                        Replaceable pellicle mesh and cast aluminum hardware outlast sub-$200 new chairs by years.
                      </p>
                      <button
                        type="button"
                        onClick={handleOpenPreview}
                        className="w-full py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[12.5px] font-medium text-white transition-colors cursor-pointer"
                      >
                        Inspect full breakdown
                      </button>
                    </motion.div>

                    {/* Right: Output cards stacked */}
                    <motion.div
                      initial={reducedMotion ? false : { opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.45, delay: 0.34, ease: EASE_OUT }}
                      className="space-y-3"
                    >
                      <div className="rounded-xl border border-white/[0.1] bg-[#18181D]/95 px-4 py-3 flex items-start gap-3">
                        <CheckCircle2 className="w-4 h-4 text-[#3DDC84] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <div className="text-[13px] font-semibold text-white">
                            What people agree on
                          </div>
                          <div className="text-[12px] text-[#9CA3AF]">
                            4 detailed consensus points · r/BuyItForLife
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/[0.1] bg-[#18181D]/95 px-4 py-3 flex items-start gap-3">
                        <Scale className="w-4 h-4 text-[#F5B13D] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <div className="text-[13px] font-semibold text-white">
                            Where they disagree
                          </div>
                          <div className="text-[12px] text-[#9CA3AF]">
                            Used Aeron vs New Hyken · Headrest height
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/[0.1] bg-[#18181D]/95 px-4 py-3 flex items-start gap-3">
                        <MessageSquare className="w-4 h-4 text-[#9696FF] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <div className="text-[13px] font-semibold text-white">
                            Top attributed comments
                          </div>
                          <div className="text-[12px] text-[#9CA3AF]">
                            u/ergo_desk · u/wfh_bench · u/liquidator_mike
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  </div>
                </div>
              </motion.div>
            </motion.div>

            {/* Attached Floating White Prompt / Paste Bar overlapping bottom of hero showcase */}
            <motion.div
              style={reducedMotion ? undefined : { y: promptBarY }}
              className="-mt-10 sm:-mt-11 relative z-20 max-w-[660px] mx-auto will-change-transform"
            >
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.22, ease: EASE_OUT }}
              >
                <form
                  onSubmit={handleHeroSubmit}
                  noValidate
                  className="rounded-2xl bg-white text-[#111827] border border-[#E5E7EB] shadow-[0_24px_60px_-14px_rgba(0,0,0,0.65)] p-3 sm:p-3.5"
                >
                <div className="flex items-center gap-2.5">
                  <label htmlFor="hero-thread-input" className="sr-only">
                    Paste a thread link or paste comments
                  </label>
                  <input
                    id="hero-thread-input"
                    type="text"
                    value={heroInput}
                    onChange={(e) => {
                      setHeroInput(e.target.value);
                      if (heroError) setHeroError(null);
                    }}
                    placeholder="Paste a Reddit/HN thread link or raw discussion text..."
                    aria-invalid={heroError ? 'true' : 'false'}
                    aria-describedby={heroError ? 'hero-thread-error' : undefined}
                    className="flex-1 min-w-0 bg-transparent px-2 py-1.5 text-[14.5px] sm:text-[15px] text-[#111827] placeholder:text-[#6B7280] focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Summarize thread"
                    className="w-9 h-9 rounded-lg bg-[#F25C1A] hover:bg-[#EA580C] text-white flex items-center justify-center shrink-0 active:scale-[0.97] transition-[background-color,transform] duration-150 cursor-pointer"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {heroError && (
                  <p id="hero-thread-error" role="alert" className="mt-1.5 px-2 text-[12.5px] text-[#DC2626]">
                    {heroError}
                  </p>
                )}

                <div className="mt-2.5 pt-2.5 border-t border-[#F3F4F6] flex flex-wrap items-center gap-2 text-[12px] text-[#4B5563]">
                  <button
                    type="button"
                    onClick={() =>
                      setHeroInput(
                        'https://www.reddit.com/r/BuyItForLife/comments/ergo200/best_ergonomic_office_chair_under_200/',
                      )
                    }
                    className="px-2.5 py-1 rounded-md border border-[#E5E7EB] bg-[#FAF9F7] hover:border-[#F25C1A] text-[#374151] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-[#F25C1A]" aria-hidden="true" />
                    <span>Sample link</span>
                  </button>

                  <button
                    type="button"
                    onClick={cycleLength}
                    className="px-2.5 py-1 rounded-md border border-[#E5E7EB] bg-[#FAF9F7] hover:border-[#F25C1A] text-[#374151] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#6B7280]" aria-hidden="true" />
                    <span>Length: {selectedLength}</span>
                  </button>

                  <button
                    type="button"
                    onClick={cycleLanguage}
                    className="px-2.5 py-1 rounded-md border border-[#E5E7EB] bg-[#FAF9F7] hover:border-[#F25C1A] text-[#374151] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5 text-[#6B7280]" aria-hidden="true" />
                    <span>Language: {selectedLanguage}</span>
                  </button>
                </div>
                </form>
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* SECTIONS 2–5: Warm Off-White Light Content */}
        <LandingLightSections
          onOpenWorkspace={handleOpenWorkspace}
          onOpenPreview={handleOpenPreview}
        />
      </main>

      {/* QUIET FOOTER */}
      <footer className="bg-[#FAF9F7] text-[#4B5563] border-t border-[#E5E7EB]">
        <div className="max-w-[1060px] mx-auto px-5 sm:px-8 py-8 flex flex-wrap items-center justify-between gap-4 text-[13.5px]">
          <div className="flex items-center gap-2.5">
            <ThreadwiseLogoMark className="w-7 h-7" variant="dark" />
            <span className="font-semibold text-[#111827]">Threadwise</span>
            <span className="text-[#6B7280]">· Skip to the answer, keep the sources.</span>
          </div>

          <a
            href="/app"
            onClick={(e) => {
              e.preventDefault();
              handleOpenWorkspace();
            }}
            className="font-medium text-[#111827] hover:text-[#F25C1A] transition-colors"
          >
            Open /app
          </a>
        </div>
      </footer>
    </div>
  );
}
