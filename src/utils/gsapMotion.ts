export interface GsapTweenVars {
  [key: string]: unknown;
}

export interface GsapTimeline {
  to: (target: unknown, vars: GsapTweenVars, position?: number | string) => GsapTimeline;
  from: (target: unknown, vars: GsapTweenVars, position?: number | string) => GsapTimeline;
  fromTo: (
    target: unknown,
    fromVars: GsapTweenVars,
    toVars: GsapTweenVars,
    position?: number | string,
  ) => GsapTimeline;
  call: (callback: () => void, params?: unknown[], position?: number | string) => GsapTimeline;
  kill: () => void;
}

export interface ScrollTriggerInstance {
  progress: number;
  kill: (revert?: boolean) => void;
  refresh: () => void;
}

export interface ScrollTriggerStatic {
  create: (vars: Record<string, unknown>) => ScrollTriggerInstance;
  refresh: (safe?: boolean) => void;
  matchMedia: (vars: Record<string, () => void | (() => void)>) => void;
  getAll: () => ScrollTriggerInstance[];
}

export interface GsapInstance {
  registerPlugin: (...plugins: unknown[]) => void;
  context: (func: () => void, scope?: Element | object | string) => { revert: () => void };
  timeline: (vars?: GsapTweenVars) => GsapTimeline;
  to: (target: unknown, vars: GsapTweenVars) => unknown;
  from: (target: unknown, vars: GsapTweenVars) => unknown;
  fromTo: (target: unknown, fromVars: GsapTweenVars, toVars: GsapTweenVars) => unknown;
  set: (target: unknown, vars: GsapTweenVars) => void;
  matchMedia: () => {
    add: (
      conditions: string | Record<string, string>,
      handler: (context: { conditions?: Record<string, boolean> }) => void | (() => void),
    ) => void;
    revert: () => void;
  };
}

interface GsapRuntime {
  gsap: GsapInstance;
  ScrollTrigger: ScrollTriggerStatic;
}

declare global {
  interface Window {
    gsap?: GsapInstance;
    ScrollTrigger?: ScrollTriggerStatic;
  }
}

let registered = false;

/**
 * Waits for CDN GSAP + ScrollTrigger AND document.fonts.ready before returning.
 * If scripts fail or time out, returns null so CSS stays visible (fail-safe rule).
 */
export async function waitForGsapAndFonts(timeoutMs = 1800): Promise<GsapRuntime | null> {
  if (typeof window === 'undefined') return null;

  const waitFonts =
    typeof document !== 'undefined' && 'fonts' in document
      ? Promise.race([
          document.fonts.ready.catch(() => undefined),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
        ])
      : Promise.resolve();

  const waitGsap = new Promise<GsapRuntime | null>((resolve) => {
    const start = performance.now();
    const check = () => {
      if (window.gsap && window.ScrollTrigger) {
        if (!registered) {
          window.gsap.registerPlugin(window.ScrollTrigger);
          registered = true;
        }
        resolve({ gsap: window.gsap, ScrollTrigger: window.ScrollTrigger });
        return;
      }
      if (performance.now() - start >= timeoutMs) {
        resolve(null);
        return;
      }
      window.requestAnimationFrame(check);
    };
    check();
  });

  const [, runtime] = await Promise.all([waitFonts, waitGsap]);
  return runtime;
}

/**
 * Sets will-change strictly while elements are actively animating and resets to auto.
 */
export function setWillChange(
  targets: (HTMLElement | SVGElement | null | undefined)[],
  value: string,
): void {
  for (const el of targets) {
    if (el) {
      el.style.willChange = value;
    }
  }
}

/**
 * Pauses off-screen looping/ambient CSS animations using IntersectionObserver.
 */
export function observeOffscreenAnimations(root: HTMLElement | null): () => void {
  if (!root || typeof IntersectionObserver === 'undefined') {
    return () => {};
  }

  const targets = Array.from(
    root.querySelectorAll<HTMLElement>('[data-ambient-pause="true"]'),
  );
  if (targets.length === 0) return () => {};

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        el.dataset.inView = entry.isIntersecting ? 'true' : 'false';
        el.style.animationPlayState = entry.isIntersecting ? 'running' : 'paused';
      }
    },
    { rootMargin: '80px 0px' },
  );

  for (const el of targets) {
    observer.observe(el);
  }

  return () => observer.disconnect();
}
