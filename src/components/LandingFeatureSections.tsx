import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Link2, FileText, ShieldCheck } from 'lucide-react';
import {
  whenGsapReady,
  type GsapMatchMedia,
} from './LandingScrollSections';

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

interface AskTurnSpec {
  id: 'battery' | 'catch';
  label: string;
  question: string;
  answer: string;
  footnote: string;
  isHonestEmpty?: boolean;
}

const ASK_TURNS: AskTurnSpec[] = [
  {
    id: 'battery',
    label: 'Battery life',
    question: 'Which one lasts longer on battery?',
    answer:
      'The AMD Ryzen 5 ThinkPad T14 lasts longer — owners reported 7 to 9 hours on a healthy battery, compared to 5 to 6 hours on Intel units.',
    footnote: 'Grounded in 11 replies · No outside guesses',
  },
  {
    id: 'catch',
    label: "What's the catch?",
    question: "What's the catch?",
    answer: "The thread doesn't say.",
    footnote: 'Nothing invented when the source is silent',
    isHonestEmpty: true,
  },
];

/**
 * 1) "Ask it anything."
 * Pill input auto-types "Which one lasts longer on battery?" and streams the
 * answer word by word, then types "What's the catch?" and answers
 * "The thread doesn't say." Interactive pills let visitors replay either turn.
 */
export function AskAnythingSection() {
  const reducedMotion = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [activeIndex, setActiveIndex] = useState<0 | 1>(0);
  const [typedQuestion, setTypedQuestion] = useState(ASK_TURNS[0].question);
  const [visibleWordCount, setVisibleWordCount] = useState(
    ASK_TURNS[0].answer.split(' ').length,
  );
  const [phase, setPhase] = useState<'typing' | 'thinking' | 'streaming' | 'done'>('done');
  const [runNonce, setRunNonce] = useState(0);
  const [manualLock, setManualLock] = useState(false);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || reducedMotion) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion || !isVisible) return;

    const timers: number[] = [];
    let cancelled = false;
    const turn = ASK_TURNS[activeIndex];
    const words = turn.answer.split(' ');

    setTypedQuestion('');
    setVisibleWordCount(0);
    setPhase('typing');

    const charDelay = 34;
    for (let i = 1; i <= turn.question.length; i += 1) {
      timers.push(
        window.setTimeout(() => {
          if (!cancelled) setTypedQuestion(turn.question.slice(0, i));
        }, i * charDelay),
      );
    }

    const afterTyping = turn.question.length * charDelay + 240;
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) setPhase('thinking');
      }, afterTyping),
    );

    const streamStart = afterTyping + 380;
    const wordDelay = turn.isHonestEmpty ? 110 : 62;
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) setPhase('streaming');
      }, streamStart),
    );

    for (let w = 1; w <= words.length; w += 1) {
      timers.push(
        window.setTimeout(() => {
          if (!cancelled) setVisibleWordCount(w);
        }, streamStart + w * wordDelay),
      );
    }

    const doneAt = streamStart + words.length * wordDelay + 180;
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) setPhase('done');
      }, doneAt),
    );

    if (!manualLock) {
      const holdMs = turn.isHonestEmpty ? 2800 : 2100;
      timers.push(
        window.setTimeout(() => {
          if (!cancelled) {
            setActiveIndex((prev) => (prev === 0 ? 1 : 0));
          }
        }, doneAt + holdMs),
      );
    }

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [activeIndex, isVisible, reducedMotion, runNonce, manualLock]);

  const handleSelectTurn = (idx: 0 | 1) => {
    setManualLock(true);
    setIsVisible(true);
    setActiveIndex(idx);
    setRunNonce((n) => n + 1);
  };

  const currentTurn = ASK_TURNS[activeIndex];
  const currentWords = currentTurn.answer.split(' ');

  return (
    <section
      ref={sectionRef}
      aria-labelledby="tw-ask-heading"
      className="tw-reveal-section py-24 sm:py-36 px-5 sm:px-8 border-t border-white/[0.06] bg-[#0A0B0D]"
    >
      <div className="w-full max-w-[760px] mx-auto">
        <div className="text-center">
          <h2
            id="tw-ask-heading"
            className="text-[clamp(2.1rem,5vw,3.75rem)] font-bold tracking-[-0.04em] leading-[1.06] text-white text-balance"
          >
            Ask it anything.
          </h2>
          <p className="mt-4 text-[17px] sm:text-[19px] leading-relaxed text-[#A1A9B1] tracking-[-0.012em] max-w-[540px] mx-auto text-balance">
            Follow-up answers stay strictly inside the thread — and tell you plainly when commenters never covered it.
          </p>
        </div>

        {reducedMotion ? (
          <div className="mt-12 space-y-5">
            {ASK_TURNS.map((turn) => (
              <div
                key={turn.id}
                className="rounded-3xl bg-[#111318] border border-white/[0.08] p-6 sm:p-7"
              >
                <div className="rounded-full bg-[#171B22] border border-white/[0.1] px-5 py-3 text-[15px] text-white font-medium flex items-center justify-between gap-3">
                  <span>{turn.question}</span>
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-full bg-[#FF4500] text-white inline-flex items-center justify-center shrink-0"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p
                  className={`mt-5 px-2 text-[17px] sm:text-[19px] leading-relaxed tracking-[-0.015em] ${
                    turn.isHonestEmpty
                      ? 'text-[#A1A9B1] font-medium'
                      : 'text-white font-normal'
                  }`}
                >
                  {turn.answer}
                </p>
                <p className="mt-2.5 px-2 text-[12.5px] text-[#6E7680]">
                  {turn.footnote}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-12 sm:mt-14">
            {/* Pill input */}
            <div className="rounded-full bg-[#13161D] border border-white/[0.12] px-5 sm:px-6 py-2.5 flex items-center justify-between gap-4 shadow-[0_20px_60px_-28px_rgba(0,0,0,0.9)]">
              <div className="min-w-0 flex-1 min-h-[36px] flex items-center text-[15.5px] sm:text-[17px] text-white font-medium tracking-[-0.012em]">
                <span className="truncate sm:whitespace-normal">
                  {typedQuestion}
                </span>
                {phase === 'typing' && (
                  <span
                    aria-hidden="true"
                    className="tw-typing-caret inline-block w-[2px] h-5 bg-[#FF4500] ml-0.5 shrink-0 align-middle"
                  />
                )}
                {!typedQuestion && phase !== 'typing' && (
                  <span className="text-[#6E7680]">Ask about this thread…</span>
                )}
              </div>
              <span
                aria-hidden="true"
                className={`w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 transition-[background-color,transform] duration-200 ${
                  phase === 'typing'
                    ? 'bg-white/10 text-white/50 scale-95'
                    : 'bg-[#FF4500] text-white scale-100'
                }`}
              >
                <ArrowUp className="w-4 h-4" />
              </span>
            </div>

            {/* Streamed answer card */}
            <div
              aria-live="polite"
              className="mt-5 rounded-3xl bg-[#111318] border border-white/[0.08] px-6 sm:px-8 py-7 sm:py-8 min-h-[154px] flex flex-col justify-between"
            >
              {phase === 'typing' ? (
                <p className="text-[14px] text-[#6E7680] tracking-[-0.005em]">
                  Waiting for question…
                </p>
              ) : phase === 'thinking' ? (
                <div className="flex items-center gap-2 text-[14.5px] text-[#A1A9B1]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF4500] animate-pulse" />
                  <span>Checking 300 comments…</span>
                </div>
              ) : (
                <p
                  className={`text-[18px] sm:text-[21px] leading-[1.48] tracking-[-0.018em] ${
                    currentTurn.isHonestEmpty
                      ? 'text-[#D6DCE2] font-semibold'
                      : 'text-white font-normal'
                  }`}
                >
                  {currentWords.slice(0, visibleWordCount).map((word, idx) => (
                    <span key={`${currentTurn.id}-${idx}`} className="tw-word-in mr-[0.28em]">
                      {word}
                    </span>
                  ))}
                </p>
              )}

              <div
                className={`mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between text-[12.5px] text-[#6E7680] transition-opacity duration-300 ${
                  phase === 'done' ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <span>{currentTurn.footnote}</span>
                <span className="font-mono text-[#A1A9B1]">
                  {activeIndex + 1} / 2
                </span>
              </div>
            </div>

            {/* Interactive prompt switcher pills */}
            <div
              role="tablist"
              aria-label="Sample follow-up questions"
              className="mt-5 flex flex-wrap items-center justify-center gap-2"
            >
              {ASK_TURNS.map((turn, idx) => {
                const selected = activeIndex === idx;
                return (
                  <button
                    key={turn.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => handleSelectTurn(idx as 0 | 1)}
                    className={`min-h-[38px] px-4 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4500] ${
                      selected
                        ? 'bg-white text-[#0A0B0D]'
                        : 'bg-white/[0.06] text-[#A1A9B1] hover:bg-white/[0.11] hover:text-white'
                    }`}
                  >
                    {turn.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

const DEMO_URL = 'https://reddit.com/r/IndianGaming/comments/t14_best_under_30k';

/**
 * 2) "Paste text. Or just a link."
 * An animated pill switch toggles smoothly between "Paste text" and "Just a link"
 * while a typed URL fetches and produces a crisp summary card.
 */
export function PasteOrLinkSection() {
  const reducedMotion = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [mode, setMode] = useState<'text' | 'link'>('link');
  const [typedUrl, setTypedUrl] = useState(DEMO_URL);
  const [linkStage, setLinkStage] = useState<'typing' | 'fetching' | 'ready'>('ready');
  const [manualLock, setManualLock] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || reducedMotion) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  const manualTextMode = manualLock && mode === 'text';

  useEffect(() => {
    if (reducedMotion || !isVisible) return;

    const timers: number[] = [];
    let cancelled = false;

    const runLinkTyping = (delayOffset: number) => {
      timers.push(
        window.setTimeout(() => {
          if (cancelled) return;
          setMode('link');
          setTypedUrl('');
          setLinkStage('typing');
        }, delayOffset),
      );

      const stepMs = 20;
      for (let i = 1; i <= DEMO_URL.length; i += 1) {
        timers.push(
          window.setTimeout(() => {
            if (!cancelled) setTypedUrl(DEMO_URL.slice(0, i));
          }, delayOffset + 180 + i * stepMs),
        );
      }

      const fetchAt = delayOffset + 180 + DEMO_URL.length * stepMs + 160;
      timers.push(
        window.setTimeout(() => {
          if (!cancelled) setLinkStage('fetching');
        }, fetchAt),
      );

      const readyAt = fetchAt + 680;
      timers.push(
        window.setTimeout(() => {
          if (!cancelled) setLinkStage('ready');
        }, readyAt),
      );

      return readyAt;
    };

    if (manualLock) {
      if (!manualTextMode) {
        runLinkTyping(0);
      }
      return () => {
        cancelled = true;
        timers.forEach((id) => window.clearTimeout(id));
      };
    }

    // Automatic looping sequence: Paste text -> switch pill -> type URL -> produce summary card
    setMode('text');
    setTypedUrl('');
    setLinkStage('typing');

    const readyAt = runLinkTyping(1550);
    timers.push(
      window.setTimeout(() => {
        if (!cancelled) setReplayNonce((n) => n + 1);
      }, readyAt + 2800),
    );

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [isVisible, reducedMotion, manualLock, replayNonce, manualTextMode]);

  const handleManualMode = (next: 'text' | 'link') => {
    setManualLock(true);
    setIsVisible(true);
    setMode(next);
    if (next === 'link') {
      if (reducedMotion) {
        setTypedUrl(DEMO_URL);
        setLinkStage('ready');
      } else {
        setReplayNonce((n) => n + 1);
      }
    }
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby="tw-input-heading"
      className="tw-reveal-section py-24 sm:py-36 px-5 sm:px-8 border-t border-white/[0.06] bg-[#0A0B0D]"
    >
      <div className="w-full max-w-[820px] mx-auto">
        <div className="text-center">
          <h2
            id="tw-input-heading"
            className="text-[clamp(2.1rem,5vw,3.75rem)] font-bold tracking-[-0.04em] leading-[1.06] text-white text-balance"
          >
            Paste text. Or just a link.
          </h2>
          <p className="mt-4 text-[17px] sm:text-[19px] leading-relaxed text-[#A1A9B1] tracking-[-0.012em] max-w-[540px] mx-auto text-balance">
            Drop copied replies from any forum or enter a Reddit, Hacker News, or web URL directly.
          </p>
        </div>

        {/* Animated sliding pill switch */}
        <div className="mt-10 sm:mt-12 flex justify-center">
          <div
            role="tablist"
            aria-label="Thread input mode demonstration"
            className="relative grid grid-cols-2 w-[280px] sm:w-[308px] p-1 rounded-full bg-[#141820] border border-white/[0.09]"
          >
            <span
              aria-hidden="true"
              className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-white transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                mode === 'link' ? 'translate-x-full' : 'translate-x-0'
              }`}
            />
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'text'}
              onClick={() => handleManualMode('text')}
              className={`relative z-10 min-h-[40px] rounded-full text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4500] ${
                mode === 'text' ? 'text-[#0A0B0D]' : 'text-[#A1A9B1] hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Paste text</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'link'}
              onClick={() => handleManualMode('link')}
              className={`relative z-10 min-h-[40px] rounded-full text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4500] ${
                mode === 'link' ? 'text-[#0A0B0D]' : 'text-[#A1A9B1] hover:text-white'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Just a link</span>
            </button>
          </div>
        </div>

        {/* Mode stage — grid overlap keeps container height calm with zero jump */}
        <div className="mt-8 grid">
          {/* Paste text panel */}
          <div
            aria-hidden={mode !== 'text'}
            className={`[grid-area:1/1] transition-[opacity,transform] duration-400 ease-[cubic-bezier(0.16,1,0.36,1)] will-change-transform ${
              mode === 'text'
                ? 'opacity-100 translate-y-0 pointer-events-auto'
                : 'opacity-0 translate-y-3 pointer-events-none'
            }`}
          >
            <div className="rounded-3xl bg-[#111318] border border-white/[0.08] p-6 sm:p-8 font-mono text-[13px] sm:text-[13.5px] leading-relaxed text-[#A1A9B1] space-y-2.5">
              <p className="text-white/90 font-sans text-[12.5px] font-medium mb-3">
                Raw copied thread · 34,210 characters
              </p>
              <p className="truncate">u/arjun_sys (128 pts) — Skip budget plastic laptops. Get a refurb T14.</p>
              <p className="pl-4 border-l border-white/10 truncate">
                u/meera_linux (94 pts) — Paid ₹25,500 for Ryzen 5 + 16 GB RAM.
              </p>
              <p className="pl-4 border-l border-white/10 truncate">
                u/kabir_hw (51 pts) — Check it has the 1080p IPS screen, not TN.
              </p>
              <p className="truncate text-[#6E7680]">
                u/sid_notes (81 pts) — Verify BIOS lock is disabled before buying…
              </p>
            </div>
          </div>

          {/* Just a link panel -> typed URL produces summary card */}
          <div
            aria-hidden={mode !== 'link'}
            className={`[grid-area:1/1] transition-[opacity,transform] duration-400 ease-[cubic-bezier(0.16,1,0.36,1)] will-change-transform ${
              mode === 'link'
                ? 'opacity-100 translate-y-0 pointer-events-auto'
                : 'opacity-0 translate-y-3 pointer-events-none'
            }`}
          >
            <div className="relative overflow-hidden rounded-full bg-[#13161D] border border-white/[0.12] px-5 sm:px-6 py-3 flex items-center gap-3">
              <Link2 className="w-4 h-4 text-[#FF4500] shrink-0" aria-hidden="true" />
              <span className="font-mono text-[12.5px] sm:text-[13.5px] text-[#EFF3F6] truncate flex-1">
                {typedUrl}
                {linkStage === 'typing' && !reducedMotion && (
                  <span
                    aria-hidden="true"
                    className="tw-typing-caret inline-block w-[2px] h-4 bg-[#FF4500] ml-0.5 align-middle"
                  />
                )}
              </span>
              <span className="text-[12px] font-medium text-[#A1A9B1] shrink-0 hidden sm:inline">
                {linkStage === 'fetching'
                  ? 'Fetching…'
                  : linkStage === 'ready'
                    ? 'Ready'
                    : 'Paste URL'}
              </span>
              {linkStage === 'fetching' && !reducedMotion && (
                <div
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#FF4500]/20 overflow-hidden"
                >
                  <div className="tw-fetch-bar h-full w-2/5 bg-[#FF4500]" />
                </div>
              )}
            </div>

            {/* Resulting summary card */}
            <article
              aria-live="polite"
              className={`mt-4 relative rounded-2xl bg-[#12151B] border border-white/[0.09] pl-6 sm:pl-8 pr-6 sm:pr-7 py-6 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.16,1,0.36,1)] will-change-transform ${
                linkStage === 'ready' || reducedMotion
                  ? 'opacity-100 translate-y-0 scale-100'
                  : 'opacity-0 translate-y-4 scale-[0.98]'
              }`}
            >
              <span
                aria-hidden="true"
                className="absolute left-0 top-0 bottom-0 w-[4px] rounded-l-2xl bg-[#FF4500]"
              />
              <p className="text-[12.5px] font-medium text-[#A1A9B1] tabular-nums">
                r/IndianGaming · 300 comments · 84% consensus
              </p>
              <h3 className="mt-2 text-[19px] sm:text-[22px] font-bold tracking-[-0.026em] text-white leading-snug">
                Best answer: a refurbished ThinkPad T14 around ₹26,000
              </h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-[#A1A9B1]">
                Insist on a 1080p IPS display, unlocked BIOS, and 16 GB RAM over any new budget laptop.
              </p>
              <p className="mt-3.5 text-[12px] text-[#6E7680] tabular-nums">
                6 verified quotes · 3 key disagreements · Written by Gemini
              </p>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}

interface LanguageCardSpec {
  code: string;
  label: string;
  meta: string;
  verdictPrefix: string;
  verdict: string;
  detail: string;
  modelNote: string;
}

const LANGUAGE_CARDS: LanguageCardSpec[] = [
  {
    code: 'en',
    label: 'English',
    meta: '300 comments · 84% consensus',
    verdictPrefix: 'Best answer:',
    verdict: 'a refurbished ThinkPad T14 around ₹26,000.',
    detail:
      'Pick the Ryzen 5 model with a 1080p IPS screen, 16 GB RAM, and check battery health before paying.',
    modelNote: 'Summarized in English · Written by Gemini',
  },
  {
    code: 'hi',
    label: 'हिन्दी',
    meta: '300 टिप्पणियाँ · 84% सहमति',
    verdictPrefix: 'सबसे अच्छा उत्तर:',
    verdict: 'लगभग ₹26,000 में रिफर्बिश्ड ThinkPad T14।',
    detail:
      '1080p IPS स्क्रीन और 16 GB RAM वाला Ryzen 5 मॉडल चुनें, और खरीदने से पहले बैटरी की स्थिति ज़रूर जाँचें।',
    modelNote: 'हिन्दी में सारांश · Gemini द्वारा लिखा गया',
  },
  {
    code: 'kn',
    label: 'ಕನ್ನಡ',
    meta: '300 ಕಾಮೆಂಟ್‌ಗಳು · 84% ಒಮ್ಮತ',
    verdictPrefix: 'ಉತ್ತಮ ಉತ್ತರ:',
    verdict: 'ಸುಮಾರು ₹26,000 ಕ್ಕೆ ರೀಫರ್ಬಿಶ್ಡ್ ThinkPad T14.',
    detail:
      '1080p IPS ಸ್ಕ್ರೀನ್ ಮತ್ತು 16 GB RAM ಇರುವ Ryzen 5 ಮಾದರಿಯನ್ನು ಆರಿಸಿ, ಖರೀದಿಸುವ ಮೊದಲು ಬ್ಯಾಟರಿ ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಿ.',
    modelNote: 'ಕನ್ನಡದಲ್ಲಿ ಸಾರಾಂಶ · Gemini ಬರೆದಿದೆ',
  },
  {
    code: 'ta',
    label: 'தமிழ்',
    meta: '300 கருத்துகள் · 84% ஒருமித்த கருத்து',
    verdictPrefix: 'சிறந்த பதில்:',
    verdict: 'சுமார் ₹26,000-க்கு புதுப்பிக்கப்பட்ட ThinkPad T14.',
    detail:
      '1080p IPS திரை, 16 GB RAM கொண்ட Ryzen 5 மாடலைத் தேர்ந்தெடுத்து, வாங்கும் முன் பேட்டரி நிலையைச் சரிபார்க்கவும்.',
    modelNote: 'தமிழில் சுருக்கம் · Gemini எழுதியது',
  },
  {
    code: 'te',
    label: 'తెలుగు',
    meta: '300 వ్యాఖ్యలు · 84% ఏకాభిప్రాయం',
    verdictPrefix: 'ఉత్తమ సమాధానం:',
    verdict: 'సుమారు ₹26,000 వద్ద రీఫర్బిష్డ్ ThinkPad T14.',
    detail:
      '1080p IPS స్క్రీన్, 16 GB RAM ఉన్న Ryzen 5 మోడల్ ఎంచుకుని, కొనే ముందు బ్యాటరీ ఆరోగ్యాన్ని తనిఖీ చేయండి.',
    modelNote: 'తెలుగులో సారాంశం · Gemini రాసింది',
  },
];

/**
 * 3) "In your language."
 * Interactive pill row (English, हिन्दी, ಕನ್ನಡ, தமிழ், తెలుగు) while the same
 * summary card smoothly crossfades between languages as the user scrolls.
 * Desktop (>= 768px) uses a gentle pinned scrub; mobile (< 768px) simplifies
 * without pinning to keep touch scrolling natural.
 */
export function InYourLanguageSection() {
  const reducedMotion = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const manualOverrideRef = useRef<number | null>(null);

  useEffect(() => {
    if (reducedMotion) return;

    let mm: GsapMatchMedia | null = null;
    let refreshTimer: number | null = null;

    const cancelWait = whenGsapReady((gsap, ScrollTrigger) => {
      const section = sectionRef.current;
      if (!section) return;

      mm = gsap.matchMedia();
      mm.add(
        {
          isDesktop: '(min-width: 768px) and (prefers-reduced-motion: no-preference)',
          isMobile: '(max-width: 767px) and (prefers-reduced-motion: no-preference)',
        },
        (context) => {
          const isDesktop = Boolean(context.conditions?.isDesktop);

          ScrollTrigger.create({
            trigger: section,
            start: isDesktop ? 'top top' : 'top 76%',
            end: isDesktop ? '+=1650' : 'bottom 32%',
            pin: isDesktop,
            anticipatePin: isDesktop ? 1 : 0,
            scrub: true,
            invalidateOnRefresh: true,
            refreshPriority: isDesktop ? 1 : 0,
            onUpdate: (self: { progress: number }) => {
              const now = Date.now();
              if (manualOverrideRef.current !== null && now < manualOverrideRef.current) {
                return;
              }
              const idx = Math.min(
                LANGUAGE_CARDS.length - 1,
                Math.floor(self.progress * LANGUAGE_CARDS.length),
              );
              setActiveIndex((prev) => (prev === idx ? prev : idx));
            },
          });
        },
      );

      refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 260);
    });

    return () => {
      cancelWait();
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      mm?.revert();
    };
  }, [reducedMotion]);

  const handleSelectLanguage = (idx: number) => {
    manualOverrideRef.current = Date.now() + 2600;
    setActiveIndex(idx);
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby="tw-lang-heading"
      className="relative py-24 md:py-0 md:min-h-[100svh] flex flex-col items-center justify-center px-5 sm:px-8 border-t border-white/[0.06] bg-[#0A0B0D]"
    >
      <div className="w-full max-w-[820px] mx-auto flex flex-col items-center">
        <div className="text-center">
          <h2
            id="tw-lang-heading"
            className="text-[clamp(2.1rem,5.2vw,3.9rem)] font-bold tracking-[-0.042em] leading-[1.05] text-white text-balance"
          >
            In your language.
          </h2>
          <p className="mt-4 text-[17px] sm:text-[19px] leading-relaxed text-[#A1A9B1] tracking-[-0.012em] max-w-[520px] mx-auto text-balance">
            Read any English thread summarized naturally in the script you think in.
          </p>
        </div>

        {/* Language pill row */}
        <div
          role="tablist"
          aria-label="Summary languages"
          className="mt-10 flex flex-wrap items-center justify-center gap-2"
        >
          {LANGUAGE_CARDS.map((lang, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={lang.code}
                type="button"
                role="tab"
                lang={lang.code}
                aria-selected={active}
                onClick={() => handleSelectLanguage(idx)}
                className={`min-h-[40px] px-4 sm:px-5 rounded-full text-[14px] font-medium transition-[background-color,color,transform] duration-200 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4500] ${
                  active
                    ? 'bg-white text-[#0A0B0D] scale-[1.03]'
                    : 'bg-[#141820] text-[#A1A9B1] border border-white/[0.08] hover:text-white hover:border-white/[0.18]'
                }`}
              >
                {lang.label}
              </button>
            );
          })}
        </div>

        {/* Single crossfading summary card — stacked grid avoids layout shift */}
        <div
          aria-live="polite"
          className="mt-8 w-full max-w-[660px] relative rounded-3xl bg-[#12151B] border border-white/[0.09] pl-7 sm:pl-9 pr-6 sm:pr-9 py-7 sm:py-9 tw-best-answer-glow"
        >
          <span
            aria-hidden="true"
            className="absolute left-0 top-0 bottom-0 w-[4px] rounded-l-3xl bg-[#FF4500]"
          />
          <div className="grid">
            {LANGUAGE_CARDS.map((lang, idx) => {
              const active = idx === activeIndex;
              return (
                <article
                  key={lang.code}
                  lang={lang.code}
                  aria-hidden={!active}
                  className={`[grid-area:1/1] flex flex-col justify-between transition-[opacity,transform] duration-400 ease-[cubic-bezier(0.16,1,0.36,1)] will-change-transform ${
                    active
                      ? 'opacity-100 translate-y-0'
                      : 'opacity-0 translate-y-2 pointer-events-none select-none'
                  }`}
                >
                  <div>
                    <p className="text-[13px] font-medium text-[#A1A9B1] tabular-nums">
                      {lang.meta}
                    </p>
                    <h3 className="mt-3 text-[clamp(1.28rem,2.7vw,1.8rem)] font-bold tracking-[-0.025em] leading-[1.3] text-white text-balance">
                      <span className="text-[#FF4500]">{lang.verdictPrefix}</span>{' '}
                      {lang.verdict}
                    </h3>
                    <p className="mt-3.5 text-[15.5px] sm:text-[16.5px] leading-relaxed text-[#C4CCD4]">
                      {lang.detail}
                    </p>
                  </div>
                  <p className="mt-6 pt-4 border-t border-white/[0.07] text-[12.5px] text-[#7A848E]">
                    {lang.modelNote}
                  </p>
                </article>
              );
            })}
          </div>
        </div>

        <p
          aria-hidden="true"
          className="mt-5 hidden md:block text-[12.5px] text-[#6E7680] select-none"
        >
          Scroll or pick a language
        </p>
      </div>
    </section>
  );
}

const TRUST_LINES = [
  'Quotes are checked against the original thread. Anything made up is removed.',
  'Mentions are counted by code, not guessed by AI.',
  'Every summary says which AI model wrote it.',
] as const;

/**
 * 4) "Built to be trusted"
 * Three editorial verification principles fading in one by one on scroll.
 */
export function TrustSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const lineRefs = useRef<Array<HTMLLIElement | null>>([]);

  useEffect(() => {
    let mm: GsapMatchMedia | null = null;
    const cancelWait = whenGsapReady((gsap) => {
      const section = sectionRef.current;
      const lines = lineRefs.current.filter(Boolean) as HTMLLIElement[];
      if (!section || lines.length === 0) return;

      mm = gsap.matchMedia();
      mm.add(
        {
          reduceMotion: '(prefers-reduced-motion: reduce)',
          allowMotion: '(prefers-reduced-motion: no-preference)',
        },
        (context) => {
          if (context.conditions?.reduceMotion) {
            gsap.set(lines, { opacity: 1, y: 0 });
            return;
          }

          gsap.set(lines, { opacity: 0, y: 26 });

          lines.forEach((lineEl, index) => {
            gsap.to(lineEl, {
              opacity: 1,
              y: 0,
              duration: 0.65,
              delay: index * 0.08,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: lineEl,
                start: 'top 86%',
                end: 'top 58%',
                toggleActions: 'play none none reverse',
              },
            });
          });
        },
      );
    });

    return () => {
      cancelWait();
      mm?.revert();
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="tw-trust-heading"
      className="py-28 sm:py-40 px-5 sm:px-8 border-t border-white/[0.06] bg-[#0A0B0D]"
    >
      <div className="w-full max-w-[820px] mx-auto">
        <div className="flex items-center gap-2.5 text-[13.5px] font-medium text-[#FF4500] mb-4">
          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
          <span>Verification first</span>
        </div>

        <h2
          id="tw-trust-heading"
          className="text-[clamp(2.25rem,5.4vw,4rem)] font-bold tracking-[-0.042em] leading-[1.05] text-white text-balance"
        >
          Built to be trusted
        </h2>

        <ol className="mt-12 sm:mt-16 divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {TRUST_LINES.map((statement, idx) => (
            <li
              key={statement}
              ref={(el) => {
                lineRefs.current[idx] = el;
              }}
              className="py-8 sm:py-10 flex items-baseline gap-5 sm:gap-8 will-change-transform"
            >
              <span className="font-mono text-[13px] font-medium text-[#FF4500] tabular-nums shrink-0">
                0{idx + 1}
              </span>
              <p className="text-[clamp(1.25rem,2.6vw,1.85rem)] font-semibold tracking-[-0.026em] leading-[1.32] text-white text-balance">
                {statement}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
