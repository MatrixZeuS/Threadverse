import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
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
  observeOffscreenAnimations,
  setWillChange,
  waitForGsapAndFonts,
} from '../utils/gsapMotion';
import {
  type SectionAnchorOffset,
  computeOdometerDigitValues,
  getActiveNavSectionId,
  getNavScrollTargetTop,
  interpolateTabularCount,
  splitWordsWithUnevenTiming,
} from '../utils/landingMotion';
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
const HERO_HEADLINE = 'Read the whole thread in twenty seconds';
const NAV_ITEMS = [
  { id: 'languages', label: 'Languages' },
  { id: 'features', label: 'Features' },
  { id: 'how-it-works', label: 'How it works' },
  { id: 'live-sample', label: 'Live sample' },
] as const;

const PRICE_DIGITS = [
  [0, 1, 2],
  [0, 1, 2, 3, 4, 5],
  [0],
] as const;

export function LandingPage({ onNavigateToApp }: LandingPageProps) {
  const reducedMotion = usePrefersReducedMotion();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const headlineRef = useRef<HTMLHeadingElement | null>(null);
  const showcaseWrapperRef = useRef<HTMLDivElement | null>(null);
  const productWindowRef = useRef<HTMLDivElement | null>(null);
  const productGlowRef = useRef<HTMLDivElement | null>(null);
  const promptBarRef = useRef<HTMLDivElement | null>(null);
  const scrollProgressRef = useRef<HTMLSpanElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);

  const navContainerRef = useRef<HTMLElement | null>(null);
  const navLinkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  // Product window dynamic counters / odometer state driven by GSAP timeline
  const [headerCommentCount, setHeaderCommentCount] = useState(42);
  const [repliesCount, setRepliesCount] = useState(42);
  const [agreementPct, setAgreementPct] = useState(78);
  const [ergoPts, setErgoPts] = useState(184);
  const [wfhPts, setWfhPts] = useState(97);
  const [odometerDigits, setOdometerDigits] = useState<[number, number, number]>([2, 5, 0]);

  const [isScrolled, setIsScrolled] = useState(false);
  const [navVisible, setNavVisible] = useState(true);
  const [activeNavId, setActiveNavId] = useState<string | null>(null);
  const [underlineStyle, setUnderlineStyle] = useState<{ x: number; scaleX: number; opacity: number }>({
    x: 0,
    scaleX: 0,
    opacity: 0,
  });
  const lastScrollYRef = useRef(0);

  const [heroInput, setHeroInput] = useState('');
  const [heroError, setHeroError] = useState<string | null>(null);
  const [selectedLength, setSelectedLength] = useState<SummaryLength>('Normal');
  const [selectedLanguage, setSelectedLanguage] = useState<SummaryLanguage>('English');

  const heroWords = useMemo(() => splitWordsWithUnevenTiming(HERO_HEADLINE, 40), []);

  // Synchronize root class for fail-safe initial pre-hide (never hides if scripts fail or reducedMotion)
  useLayoutEffect(() => {
    const html = document.documentElement;
    if (reducedMotion) {
      html.classList.add('tw-reduced-motion');
      html.classList.remove('tw-motion-ready');
      return;
    }
    html.classList.remove('tw-reduced-motion');
    html.classList.add('tw-motion-ready');

    // Hard failsafe: if GSAP fails to load within 1400ms, guarantee hero elements are visible
    const fallbackTimer = window.setTimeout(() => {
      if (!window.gsap) {
        html.classList.remove('tw-motion-ready');
      }
    }, 1400);

    return () => {
      window.clearTimeout(fallbackTimer);
      html.classList.remove('tw-motion-ready');
      html.classList.remove('tw-reduced-motion');
    };
  }, [reducedMotion]);

  // Recalculate sliding orange nav underline transform cleanly (transform & opacity only)
  const updateNavUnderline = useCallback((sectionId: string | null) => {
    const navEl = navContainerRef.current;
    if (!navEl || !sectionId) {
      setUnderlineStyle((prev) => ({ ...prev, opacity: 0 }));
      return;
    }
    const linkEl = navLinkRefs.current[sectionId];
    if (!linkEl) {
      setUnderlineStyle((prev) => ({ ...prev, opacity: 0 }));
      return;
    }
    const x = linkEl.offsetLeft;
    const width = linkEl.offsetWidth;
    setUnderlineStyle({
      x,
      scaleX: width / 100,
      opacity: 1,
    });
  }, []);

  // Scroll listener for Nav top bar behavior + active section tracking
  useEffect(() => {
    const measureSections = () => {
      const y = window.scrollY;
      setIsScrolled(y > 40);

      if (y <= 64) {
        setNavVisible(true);
      } else if (y > lastScrollYRef.current + 6) {
        setNavVisible(false);
      } else if (y < lastScrollYRef.current - 6) {
        setNavVisible(true);
      }
      lastScrollYRef.current = y;

      const anchors = NAV_ITEMS.map<SectionAnchorOffset | null>((item) => {
        const el = document.getElementById(item.id);
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const top = rect.top + y;
        return {
          id: item.id,
          top,
          bottom: top + rect.height,
        };
      }).filter((v): v is SectionAnchorOffset => v !== null);

      const nextActive = getActiveNavSectionId(anchors, y, window.innerHeight, 66);
      setActiveNavId((prev) => {
        if (prev !== nextActive) {
          updateNavUnderline(nextActive);
        }
        return nextActive;
      });
    };

    measureSections();
    window.addEventListener('scroll', measureSections, { passive: true });
    window.addEventListener('resize', measureSections, { passive: true });
    return () => {
      window.removeEventListener('scroll', measureSections);
      window.removeEventListener('resize', measureSections);
    };
  }, [updateNavUnderline]);

  useEffect(() => {
    updateNavUnderline(activeNavId);
  }, [activeNavId, updateNavUnderline]);

  // GSAP + ScrollTrigger Motion Choreography (Hero Load + Hero->Window 3D Tilt + Pinned Main Moment)
  useEffect(() => {
    let cancelled = false;
    let ctxRevert: (() => void) | null = null;
    let disconnectObserver: (() => void) | null = null;
    let resizeRaf = 0;

    const init = async () => {
      const runtime = await waitForGsapAndFonts();
      if (cancelled) return;

      const rootEl = rootRef.current;
      disconnectObserver = observeOffscreenAnimations(rootEl);

      if (!runtime || !rootEl) {
        document.documentElement.classList.remove('tw-motion-ready');
        return;
      }

      const { gsap, ScrollTrigger } = runtime;

      if (reducedMotion) {
        // Reduced motion: simple 150ms fade, NO pinning, NO scrubbing, NO parallax
        const ctx = gsap.context(() => {
          const heroBlocks = rootEl.querySelectorAll<HTMLElement>('[data-hero-word], [data-hero-stagger], [data-pw-anim]');
          gsap.fromTo(
            heroBlocks,
            { opacity: 0 },
            { opacity: 1, duration: 0.15, ease: 'power1.out', clearProps: 'opacity' },
          );
        }, rootEl);
        ctxRevert = () => ctx.revert();
        return;
      }

      const ctx = gsap.context(() => {
        // 1) HERO ON-LOAD REVEAL (plays once, uneven word gaps 60-110ms)
        const wordEls = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-hero-word]'));
        const staggerEls = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-hero-stagger]'));

        if (wordEls.length > 0) {
          setWillChange(wordEls, 'transform, opacity, filter');
          wordEls.forEach((wordEl, idx) => {
            const timing = heroWords[idx] ?? { delayMs: idx * 80, durationMs: 600 };
            gsap.fromTo(
              wordEl,
              { opacity: 0, y: 24, filter: 'blur(5px)' },
              {
                opacity: 1,
                y: 0,
                filter: 'blur(0px)',
                duration: timing.durationMs / 1000,
                delay: timing.delayMs / 1000,
                ease: 'power3.out',
                onComplete: () => {
                  wordEl.dataset.heroWord = 'done';
                  wordEl.style.willChange = 'auto';
                  wordEl.style.filter = '';
                },
              },
            );
          });
        }

        if (staggerEls.length > 0) {
          setWillChange(staggerEls, 'transform, opacity');
          const staggerDelays = [0.54, 0.68, 0.82];
          staggerEls.forEach((el, idx) => {
            gsap.fromTo(
              el,
              { opacity: 0, y: 14 },
              {
                opacity: 1,
                y: 0,
                duration: idx === 1 ? 0.6 : 0.45,
                delay: staggerDelays[idx] ?? 0.6 + idx * 0.12,
                ease: 'power3.out',
                onComplete: () => {
                  el.dataset.heroStagger = 'done';
                  el.style.willChange = 'auto';
                },
              },
            );
          });
        }

        // 2) HERO PARALLAX + PROMPT BAR ENTRANCE + FULL-PAGE SCROLL PROGRESS
        if (promptBarRef.current) {
          gsap.fromTo(
            promptBarRef.current,
            { opacity: 0, y: 20 },
            {
              opacity: 1,
              y: 0,
              duration: 0.55,
              delay: 0.78,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
            },
          );
        }

        if (scrollProgressRef.current) {
          gsap.to(scrollProgressRef.current, {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: rootEl,
              start: 'top top',
              end: 'bottom bottom',
              scrub: 0.15,
            },
          });
        }

        if (footerRef.current) {
          gsap.fromTo(
            footerRef.current,
            { opacity: 0, y: 18 },
            {
              opacity: 1,
              y: 0,
              duration: 0.45,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
              scrollTrigger: {
                trigger: footerRef.current,
                start: 'top 96%',
                once: true,
              },
            },
          );
        }

        if (heroCopyRef.current && showcaseWrapperRef.current) {
          gsap.to(heroCopyRef.current, {
            y: -52,
            opacity: 0.2,
            ease: 'none',
            scrollTrigger: {
              trigger: heroCopyRef.current,
              start: 'top 112px',
              endTrigger: showcaseWrapperRef.current,
              end: 'center center',
              scrub: 0.4,
              onToggle: ({ isActive }: { isActive: boolean }) => {
                setWillChange([heroCopyRef.current], isActive ? 'transform, opacity' : 'auto');
              },
            },
          });
        }

        // Responsive desktop (>= 768px) vs mobile (< 768px) Product Window choreography
        const mm = gsap.matchMedia();

        mm.add('(min-width: 768px)', () => {
          const showcaseEl = showcaseWrapperRef.current;
          const windowEl = productWindowRef.current;
          if (!showcaseEl || !windowEl) return;

          // Subtle 3D perspective flattening as window approaches center
          gsap.fromTo(
            windowEl,
            { rotateX: 12, scale: 0.94, transformPerspective: 1200, transformOrigin: 'center center' },
            {
              rotateX: 0,
              scale: 1,
              ease: 'none',
              scrollTrigger: {
                trigger: showcaseEl,
                start: 'top 88%',
                end: 'center center',
                scrub: 0.5,
                onToggle: ({ isActive }: { isActive: boolean }) => {
                  setWillChange([windowEl], isActive ? 'transform' : 'auto');
                },
              },
            },
          );

          // Main Moment elements inside Product Window
          const sourceCheckPath = windowEl.querySelector<SVGPathElement>('[data-pw-source-check]');
          const bestCard = windowEl.querySelector<HTMLElement>('[data-pw-best-card]');
          const agreeCard = windowEl.querySelector<HTMLElement>('[data-pw-agree-card]');
          const agreeBullets = Array.from(windowEl.querySelectorAll<HTMLElement>('[data-pw-agree-bullet]'));
          const disagreeCard = windowEl.querySelector<HTMLElement>('[data-pw-disagree-card]');
          const commentsCard = windowEl.querySelector<HTMLElement>('[data-pw-comments-card]');
          const hatchedBars = Array.from(windowEl.querySelectorAll<HTMLElement>('[data-pw-hatch]'));
          const sentimentPills = Array.from(windowEl.querySelectorAll<HTMLElement>('[data-pw-sentiment]'));
          const quoteMarks = Array.from(windowEl.querySelectorAll<HTMLElement>('[data-pw-mark]'));
          const verifiedChecks = Array.from(windowEl.querySelectorAll<HTMLElement>('[data-pw-verified]'));
          const filenameChip = windowEl.querySelector<HTMLElement>('[data-pw-filename]');
          const connectorPaths = Array.from(windowEl.querySelectorAll<SVGPathElement>('[data-pw-wire]'));

          // Set initial reading-order hidden states (only while pinned ScrollTrigger controls them)
          if (sourceCheckPath) {
            const len = sourceCheckPath.getTotalLength?.() || 18;
            gsap.set(sourceCheckPath, { strokeDasharray: len, strokeDashoffset: len });
          }
          connectorPaths.forEach((p) => {
            const len = p.getTotalLength?.() || 120;
            gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
          });

          if (bestCard) gsap.set(bestCard, { opacity: 0, y: 20, scale: 0.94 });
          if (agreeCard) gsap.set(agreeCard, { opacity: 0, y: 12 });
          if (agreeBullets.length) gsap.set(agreeBullets, { opacity: 0, x: -6 });
          if (disagreeCard) gsap.set(disagreeCard, { opacity: 0, y: 12 });
          if (commentsCard) gsap.set(commentsCard, { opacity: 0, y: 12 });
          if (hatchedBars.length) gsap.set(hatchedBars, { scaleX: 0, transformOrigin: 'left center' });
          if (sentimentPills.length) gsap.set(sentimentPills, { scale: 0.92, opacity: 0 });
          if (quoteMarks.length) gsap.set(quoteMarks, { clipPath: 'inset(0 100% 0 0)' });
          if (verifiedChecks.length) gsap.set(verifiedChecks, { opacity: 0, scale: 0.85 });
          if (filenameChip) gsap.set(filenameChip, { opacity: 0, y: 4 });

          setHeaderCommentCount(0);
          setAgreementPct(0);
          setRepliesCount(0);
          setErgoPts(0);
          setWfhPts(0);
          setOdometerDigits([0, 0, 0]);

          const countState = { comments: 0, agreement: 0, price: 0, mentions: 0 };

          const mainMoment = gsap.timeline({
            scrollTrigger: {
              trigger: showcaseEl,
              start: 'center center',
              end: '+=150%',
              pin: true,
              pinSpacing: true,
              anticipatePin: 1,
              scrub: 0.6,
              onToggle: ({ isActive }: { isActive: boolean }) => {
                setWillChange(
                  [bestCard, agreeCard, disagreeCard, commentsCard, filenameChip],
                  isActive ? 'transform, opacity' : 'auto',
                );
              },
            },
          });

          // Beat 1: Header comment count 0->42 + "Source verified" check draws
          mainMoment.to(
            countState,
            {
              comments: 1,
              duration: 0.45,
              ease: 'power2.out',
              onUpdate: () => {
                const c = interpolateTabularCount(countState.comments, 42);
                setHeaderCommentCount(c);
                setRepliesCount(c);
              },
            },
            0,
          );
          if (sourceCheckPath) {
            mainMoment.to(sourceCheckPath, { strokeDashoffset: 0, duration: 0.35, ease: 'power2.out' }, 0.18);
          }

          // Wire draw
          if (connectorPaths.length) {
            mainMoment.to(
              connectorPaths,
              { strokeDashoffset: 0, duration: 0.45, stagger: 0.06, ease: 'power2.out' },
              0.22,
            );
          }

          // Beat 2: Best answer card springs in + $250 odometer rolls up
          if (bestCard) {
            mainMoment.to(
              bestCard,
              { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.45)' },
              0.38,
            );
          }
          mainMoment.to(
            countState,
            {
              price: 1,
              duration: 0.55,
              ease: 'power2.out',
              onUpdate: () => {
                const d = computeOdometerDigitValues(250, countState.price);
                setOdometerDigits([d[0] ?? 0, d[1] ?? 0, d[2] ?? 0]);
              },
            },
            0.45,
          );

          // Beat 3: "What people agree on" bullets appear one at a time ~80ms cadence
          if (agreeCard) {
            mainMoment.to(agreeCard, { opacity: 1, y: 0, duration: 0.35, ease: 'power3.out' }, 0.85);
          }
          if (agreeBullets.length) {
            mainMoment.to(
              agreeBullets,
              { opacity: 1, x: 0, duration: 0.25, stagger: 0.08, ease: 'power3.out' },
              0.98,
            );
          }

          // Beat 4: Agreement % counts up, hatched bars fill at varied speeds, sentiment pills pop 0.92 -> 1
          mainMoment.to(
            countState,
            {
              agreement: 1,
              duration: 0.55,
              ease: 'power2.out',
              onUpdate: () => {
                setAgreementPct(interpolateTabularCount(countState.agreement, 78));
              },
            },
            1.15,
          );
          if (disagreeCard) {
            mainMoment.to(disagreeCard, { opacity: 1, y: 0, duration: 0.32, ease: 'power3.out' }, 1.2);
          }
          if (commentsCard) {
            mainMoment.to(commentsCard, { opacity: 1, y: 0, duration: 0.32, ease: 'power3.out' }, 1.32);
          }
          hatchedBars.forEach((bar, idx) => {
            const variedDur = idx === 0 ? 0.42 : idx === 1 ? 0.64 : 0.5;
            mainMoment.to(bar, { scaleX: 1, duration: variedDur, ease: 'power3.out' }, 1.25 + idx * 0.1);
          });
          if (sentimentPills.length) {
            mainMoment.to(
              sentimentPills,
              { scale: 1, opacity: 1, duration: 0.28, stagger: 0.08, ease: 'back.out(1.6)' },
              1.45,
            );
          }

          // Beat 5: Mention counts count up + yellow highlighter swipe + "Verified" check
          mainMoment.to(
            countState,
            {
              mentions: 1,
              duration: 0.5,
              ease: 'power2.out',
              onUpdate: () => {
                setErgoPts(interpolateTabularCount(countState.mentions, 184));
                setWfhPts(interpolateTabularCount(countState.mentions, 97));
              },
            },
            1.65,
          );
          if (quoteMarks.length) {
            mainMoment.to(
              quoteMarks,
              { clipPath: 'inset(0 0% 0 0)', duration: 0.45, stagger: 0.1, ease: 'power3.out' },
              1.8,
            );
          }
          if (verifiedChecks.length) {
            mainMoment.to(
              verifiedChecks,
              { opacity: 1, scale: 1, duration: 0.24, stagger: 0.1, ease: 'power3.out' },
              2.1,
            );
          }

          // Beat 6: Top-right filename chip fades in cleanly at ~85% of pin, leaving hold before unpin
          if (filenameChip) {
            mainMoment.to(filenameChip, { opacity: 1, y: 0, duration: 0.3, ease: 'power3.out' }, 2.3);
          }
          mainMoment.to({}, { duration: 0.35 }, 2.6);

          if (productGlowRef.current) {
            mainMoment.fromTo(
              productGlowRef.current,
              { opacity: 0.85, scale: 0.96 },
              { opacity: 1, scale: 1.05, duration: 2.5, ease: 'none' },
              0,
            );
          }
        });

        // Mobile < 768px: NO pinned sections, NO 3D tilt; simple scroll reveal with lighter stagger
        mm.add('(max-width: 767px)', () => {
          const windowEl = productWindowRef.current;
          if (!windowEl) return;

          const mobileCards = Array.from(
            windowEl.querySelectorAll<HTMLElement>('[data-pw-best-card], [data-pw-agree-card], [data-pw-disagree-card], [data-pw-comments-card]'),
          );

          setHeaderCommentCount(42);
          setAgreementPct(78);
          setRepliesCount(42);
          setErgoPts(184);
          setWfhPts(97);
          setOdometerDigits([2, 5, 0]);

          gsap.fromTo(
            mobileCards,
            { opacity: 0, y: 14 },
            {
              opacity: 1,
              y: 0,
              duration: 0.45,
              stagger: 0.08,
              ease: 'power3.out',
              clearProps: 'transform,opacity',
              scrollTrigger: {
                trigger: windowEl,
                start: 'top 82%',
                once: true,
              },
            },
          );
        });
      }, rootEl);

      ctxRevert = () => ctx.revert();

      const onResize = () => {
        window.cancelAnimationFrame(resizeRaf);
        resizeRaf = window.requestAnimationFrame(() => {
          ScrollTrigger.refresh();
        });
      };
      window.addEventListener('resize', onResize, { passive: true });
      const prevRevert = ctxRevert;
      ctxRevert = () => {
        window.removeEventListener('resize', onResize);
        window.cancelAnimationFrame(resizeRaf);
        prevRevert();
      };

      // Refresh once fonts & layout settle
      ScrollTrigger.refresh();
    };

    init();

    return () => {
      cancelled = true;
      disconnectObserver?.();
      ctxRevert?.();
    };
  }, [heroWords, reducedMotion]);

  const handleNavAnchorClick = (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
    e.preventDefault();
    const targetEl = document.getElementById(sectionId);
    if (!targetEl) return;
    const targetDocTop = targetEl.getBoundingClientRect().top + window.scrollY;
    const scrollTop = getNavScrollTargetTop(targetDocTop, 66, 12);
    window.scrollTo({
      top: scrollTop,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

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
    <div ref={rootRef} className="font-landing min-h-screen bg-[#0B0B0D] text-[#F2F2F3] selection:bg-[#F25C1A]/30 overflow-x-clip">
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
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
            }}
            className="inline-flex items-center gap-2.5 text-left shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5B5BF0]"
          >
            <ThreadwiseLogoMark className="w-8 h-8" variant="dark" />
            <span className="text-[17px] font-semibold tracking-[-0.02em] text-white whitespace-nowrap">
              Threadwise
            </span>
          </a>

          {/* Zone 2: Clean anchor nav with sliding orange underline */}
          <nav
            ref={navContainerRef}
            aria-label="Homepage sections"
            className="relative hidden md:flex items-center gap-7 text-[13.5px] font-medium text-[#A1A1AA] py-2"
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                ref={(el) => {
                  navLinkRefs.current[item.id] = el;
                }}
                href={`#${item.id}`}
                onClick={(e) => handleNavAnchorClick(e, item.id)}
                className={`transition-colors whitespace-nowrap ${
                  activeNavId === item.id ? 'text-white' : 'hover:text-white'
                }`}
              >
                {item.label}
              </a>
            ))}
            <span
              aria-hidden="true"
              className="tw-nav-underline pointer-events-none absolute left-0 bottom-0 h-[2px] w-[100px] rounded-full bg-[#F25C1A]"
              style={{
                opacity: underlineStyle.opacity,
                transform: `translate3d(${underlineStyle.x}px, 0, 0) scaleX(${underlineStyle.scaleX})`,
              }}
            />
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
              className="group relative tw-hero-btn-lift min-h-[38px] px-4 rounded-lg bg-[#F25C1A] hover:bg-[#FF6B2B] text-white text-[13.5px] font-semibold whitespace-nowrap cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1 rounded-xl bg-[#F25C1A]/45 blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300"
              />
              <span className="relative z-10">Try Threadwise</span>
            </button>
          </div>
        </div>
        {/* Full-page subtle orange scroll progress hairline */}
        <span
          ref={scrollProgressRef}
          aria-hidden="true"
          className="tw-scroll-progress pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] bg-[#F25C1A]/85"
        />
      </header>

      <main>
        {/* SECTION 1: Dark Hero + Bottom Ember Glow Workflow Showcase + Floating White Prompt Bar */}
        <section
          ref={heroSectionRef}
          id="hero"
          className="relative bg-[#0B0B0D] pt-28 sm:pt-32 pb-16 sm:pb-20 overflow-x-clip"
        >
          <div ref={heroCopyRef}>
            <div className="max-w-[1040px] mx-auto px-5 sm:px-8 text-center">
              <h1
                ref={headlineRef}
                className="font-display text-[38px] sm:text-[54px] lg:text-[62px] font-semibold tracking-[-0.03em] leading-[1.07] text-white max-w-[760px] mx-auto text-balance"
              >
                {heroWords.map((token, idx) => (
                  <span key={`${token.word}-${idx}`}>
                    <span
                      data-hero-word="pending"
                      className="inline-block"
                    >
                      {token.word}
                    </span>
                    {idx < heroWords.length - 1 ? ' ' : ''}
                  </span>
                ))}
              </h1>
              <p
                data-hero-stagger="pending"
                className="mt-4 text-[16px] sm:text-[17px] leading-[1.6] text-[#9CA3AF] max-w-[540px] mx-auto text-pretty"
              >
                Paste a discussion link or raw comments. Threadwise turns messy replies into full summaries with highlighted terms, who commented, and direct sources.
              </p>

              <div
                data-hero-stagger="pending"
                className="mt-7 flex flex-wrap items-center justify-center gap-3"
              >
                <button
                  type="button"
                  onClick={handleOpenWorkspace}
                  className="group relative tw-hero-btn-lift min-h-[42px] px-5 rounded-lg bg-[#F25C1A] hover:bg-[#FF6B2B] text-white text-[14px] font-semibold cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-1 rounded-xl bg-[#F25C1A]/50 blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                  />
                  <span className="relative z-10">Try Threadwise</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenPreview}
                  className="tw-hero-btn-lift min-h-[42px] px-5 rounded-lg bg-[#16161A] hover:bg-[#1E1E24] border border-white/15 text-white text-[14px] font-medium cursor-pointer"
                >
                  Live preview
                </button>
              </div>
              <p
                data-hero-stagger="pending"
                className="mt-3 text-[12.5px] text-[#8E939E]"
              >
                No account needed · Works on Reddit, Hacker News, and pasted threads.
              </p>
            </div>
          </div>

          {/* Dark Workflow Canvas with Warm Bottom Orange Glow (scroll-scrubbed depth + pinned build) */}
          <div
            ref={showcaseWrapperRef}
            className="mt-10 max-w-[1040px] mx-auto px-4 sm:px-8"
          >
            <div style={{ perspective: '1200px' }}>
              <div
                ref={productWindowRef}
                className="relative rounded-2xl border border-white/[0.09] bg-[#111114] overflow-hidden shadow-[0_32px_90px_-24px_rgba(0,0,0,0.85)]"
              >
                <div
                  ref={productGlowRef}
                  aria-hidden="true"
                  className="tw-infera-orange-glow absolute inset-0 pointer-events-none origin-bottom"
                />

                {/* Subtle file header bar inside showcase */}
                <div className="relative z-10 border-b border-white/[0.07] px-4 sm:px-5 py-2.5 flex items-center justify-between text-[12px] font-mono text-[#9CA3AF]">
                  <span className="inline-flex items-center gap-1.5 flex-wrap">
                    <span>r/BuyItForLife ·</span>
                    <span className="tabular-nums font-medium text-[#E5E7EB]">
                      {headerCommentCount}
                    </span>
                    <span>comments · Source verified</span>
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 14 14"
                      className="w-3.5 h-3.5 text-[#3DDC84] shrink-0"
                      fill="none"
                    >
                      <path
                        data-pw-source-check
                        d="M2.5 7.5L5.5 10.5L11.5 3.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span data-pw-filename className="tabular-nums">
                    chair_thread_summary.json
                  </span>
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
                    <path
                      data-pw-wire
                      d="M325 148 C 360 148, 360 148, 392 148"
                      stroke="rgba(255,255,255,0.32)"
                      strokeWidth="1.25"
                    />
                    <path
                      data-pw-wire
                      d="M622 148 C 655 148, 650 62, 682 62"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.25"
                    />
                    <path
                      data-pw-wire
                      d="M622 148 C 655 148, 650 150, 682 150"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.25"
                    />
                    <path
                      data-pw-wire
                      d="M622 148 C 655 148, 650 238, 682 238"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="1.25"
                    />
                  </svg>

                  <div className="relative grid grid-cols-1 lg:grid-cols-[1.15fr_0.9fr_0.95fr] gap-4 sm:gap-6 items-center">
                    {/* Left: Comment source code & attribution */}
                    <div className="space-y-3">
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
                          <span className="tabular-nums">{repliesCount} replies</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            <span className="text-[#9696FF]">u/ergo_desk</span>{' '}
                            <span className="text-[#3DDC84] tabular-nums">(+{ergoPts} pts)</span> · r/BuyItForLife
                          </span>
                          <span
                            data-pw-verified
                            className="inline-flex items-center gap-1 text-[10px] text-[#3DDC84] font-sans font-medium"
                          >
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            <span>Verified</span>
                          </span>
                        </div>
                        <div className="pl-2 text-[#E5E7EB]">
                          “Bought a 2014{' '}
                          <mark className="relative inline-block rounded px-1 bg-transparent text-[#FEF08A]">
                            <span
                              aria-hidden="true"
                              data-pw-mark
                              className="tw-mark-clip absolute inset-0 rounded bg-[#F5B13D]/32 pointer-events-none"
                            />
                            <span className="relative z-10">Aeron</span>
                          </mark>{' '}
                          for{' '}
                          <mark className="relative inline-block rounded px-1 bg-transparent text-[#FEF08A]">
                            <span
                              aria-hidden="true"
                              data-pw-mark
                              className="tw-mark-clip absolute inset-0 rounded bg-[#F5B13D]/32 pointer-events-none"
                            />
                            <span className="relative z-10">$260</span>
                          </mark>{' '}
                          — still feels new.”
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span>
                            <span className="text-[#9696FF]">u/wfh_bench</span>{' '}
                            <span className="text-[#F5B13D] tabular-nums">(+{wfhPts} pts)</span> · r/BuyItForLife
                          </span>
                          <span
                            data-pw-sentiment
                            className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-sans font-medium bg-[#F5B13D]/15 text-[#F5B13D] border border-[#F5B13D]/25"
                          >
                            Mixed
                          </span>
                        </div>
                        <div className="pl-2 text-[#E5E7EB]">
                          “Staples{' '}
                          <mark className="relative inline-block rounded px-1 bg-transparent text-[#FEF08A]">
                            <span
                              aria-hidden="true"
                              data-pw-mark
                              className="tw-mark-clip absolute inset-0 rounded bg-[#F5B13D]/32 pointer-events-none"
                            />
                            <span className="relative z-10">Hyken</span>
                          </mark>{' '}
                          hits $160 on sale; mesh sags at 18 mo.”
                        </div>
                      </div>
                    </div>

                    {/* Center: Highlight & consensus engine node */}
                    <div
                      data-pw-best-card
                      className="rounded-xl border border-[#F25C1A]/35 bg-[#1B1716]/95 p-4 sm:p-5 space-y-3 shadow-[0_18px_40px_-16px_rgba(242,92,26,0.35)]"
                    >
                      <div className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#FDBA74]">
                          <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            Best answer · <span className="tabular-nums">{agreementPct}%</span> agree
                          </span>
                        </span>
                        <span
                          aria-label="$250"
                          className="font-mono text-[#E5E7EB] tabular-nums inline-flex items-center leading-[1.25em]"
                        >
                          <span className="leading-[1.25em]">$</span>
                          {PRICE_DIGITS.map((wheel, colIdx) => {
                            const val = odometerDigits[colIdx] ?? 0;
                            const translateEm = -(val * 1.25);
                            return (
                              <span key={colIdx} aria-hidden="true" className="tw-odometer-window">
                                <span
                                  className="tw-odometer-strip"
                                  style={{
                                    transform: `translate3d(0, ${translateEm.toFixed(3)}em, 0)`,
                                  }}
                                >
                                  {wheel.map((d) => (
                                    <span key={d} className="tw-odometer-digit">
                                      {d}
                                    </span>
                                  ))}
                                </span>
                              </span>
                            );
                          })}
                        </span>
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
                    </div>

                    {/* Right: Output cards stacked */}
                    <div className="space-y-3">
                      <div
                        data-pw-agree-card
                        className="rounded-xl border border-white/[0.1] bg-[#18181D]/95 px-4 py-3 flex items-start gap-3"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#3DDC84] shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-[13px] font-semibold text-white">
                              What people agree on
                            </div>
                            <span
                              data-pw-sentiment
                              className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-[#3DDC84]/15 text-[#3DDC84] border border-[#3DDC84]/25"
                            >
                              Positive
                            </span>
                          </div>
                          <div className="text-[12px] text-[#9CA3AF]">
                            4 detailed consensus points · r/BuyItForLife
                          </div>
                          <div className="mt-2 flex items-center gap-1.5" aria-hidden="true">
                            {[0, 1, 2, 3].map((dot) => (
                              <span
                                key={dot}
                                data-pw-agree-bullet
                                className="w-1.5 h-1.5 rounded-full bg-[#3DDC84]"
                              />
                            ))}
                            <div className="ml-1 flex-1 h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                              <div
                                data-pw-hatch
                                className="h-full w-[78%] rounded-full hatched-green"
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div
                        data-pw-disagree-card
                        className="rounded-xl border border-white/[0.1] bg-[#18181D]/95 px-4 py-3 flex items-start gap-3"
                      >
                        <Scale className="w-4 h-4 text-[#F5B13D] shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="flex-1 min-w-0">
                          <div className="text-[13px] font-semibold text-white">
                            Where they disagree
                          </div>
                          <div className="text-[12px] text-[#9CA3AF]">
                            Used Aeron vs New Hyken · Headrest height
                          </div>
                          <div className="mt-2 h-1.5 rounded-full bg-white/[0.07] overflow-hidden" aria-hidden="true">
                            <div
                              data-pw-hatch
                              className="h-full w-[58%] rounded-full hatched-blue"
                            />
                          </div>
                        </div>
                      </div>

                      <div
                        data-pw-comments-card
                        className="rounded-xl border border-white/[0.1] bg-[#18181D]/95 px-4 py-3 flex items-start gap-3"
                      >
                        <MessageSquare className="w-4 h-4 text-[#9696FF] shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="flex-1 min-w-0">
                          <div className="text-[13px] font-semibold text-white">
                            Top attributed comments
                          </div>
                          <div className="text-[12px] text-[#9CA3AF]">
                            u/ergo_desk · u/wfh_bench · u/liquidator_mike
                          </div>
                          <div className="mt-2 h-1.5 rounded-full bg-white/[0.07] overflow-hidden" aria-hidden="true">
                            <div
                              data-pw-hatch
                              className="h-full w-[66%] rounded-full hatched-amber"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Attached Floating White Prompt / Paste Bar overlapping bottom of hero showcase */}
            <div ref={promptBarRef} className="-mt-10 sm:-mt-11 relative z-20 max-w-[660px] mx-auto">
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
                    className="tw-hero-btn-lift w-9 h-9 rounded-lg bg-[#F25C1A] hover:bg-[#EA580C] text-white flex items-center justify-center shrink-0 cursor-pointer"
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
            </div>
          </div>
        </section>

        {/* SECTIONS 2–5: Warm Off-White Light Content */}
        <LandingLightSections
          onOpenWorkspace={handleOpenWorkspace}
          onOpenPreview={handleOpenPreview}
        />
      </main>

      {/* QUIET FOOTER */}
      <footer ref={footerRef} className="bg-[#FAF9F7] text-[#4B5563] border-t border-[#E5E7EB]">
        <div className="max-w-[1060px] mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13.5px]">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <ThreadwiseLogoMark className="w-7 h-7" variant="dark" />
              <span className="font-semibold text-[#111827]">Threadwise</span>
              <span className="text-[#6B7280]">· Skip to the answer, keep the sources.</span>
            </div>
            <p className="text-[12.5px] text-[#6B7280]">
              Reddit links are read through a public archive, so the post ID is sent to that service.
            </p>
          </div>

          <a
            href="/app"
            onClick={(e) => {
              e.preventDefault();
              handleOpenWorkspace();
            }}
            className="font-medium text-[#111827] hover:text-[#F25C1A] transition-colors shrink-0"
          >
            Open /app
          </a>
        </div>
      </footer>
    </div>
  );
}
