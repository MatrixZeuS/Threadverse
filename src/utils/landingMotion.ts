export interface WordRevealTiming {
  word: string;
  index: number;
  gapMs: number;
  delayMs: number;
  durationMs: number;
}

const UNEVEN_WORD_GAPS_MS = [74, 96, 64, 108, 78, 92, 68, 104];
const FEATURE_STAGGER_GAPS_MS = [44, 112, 62, 96, 54, 118];

/**
 * Splits a headline into individual word tokens with deterministic, uneven
 * reveal gaps between 60ms and 110ms so nothing feels mechanical.
 */
export function splitWordsWithUnevenTiming(
  text: string,
  baseDelayMs = 60,
): WordRevealTiming[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  let cumulativeDelay = baseDelayMs;
  return words.map((word, index) => {
    const gapMs = index === 0 ? 0 : UNEVEN_WORD_GAPS_MS[(index - 1) % UNEVEN_WORD_GAPS_MS.length];
    cumulativeDelay += gapMs;
    const durationMs = index % 2 === 0 ? 600 : 540;
    return {
      word,
      index,
      gapMs,
      delayMs: cumulativeDelay,
      durationMs,
    };
  });
}

/**
 * Computes uneven feature-card stagger delays strictly between 40ms and 120ms.
 */
export function getFeatureStaggerOffsetsMs(count: number): number[] {
  const offsets: number[] = [];
  let acc = 0;
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      offsets.push(0);
    } else {
      acc += FEATURE_STAGGER_GAPS_MS[(i - 1) % FEATURE_STAGGER_GAPS_MS.length];
      offsets.push(acc);
    }
  }
  return offsets;
}

/**
 * Clamps and interpolates a target number for tabular-nums counters.
 */
export function interpolateTabularCount(progress: number, target: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return Math.round(clamped * target);
}

/**
 * Computes per-digit roll progress (0..targetDigit) for odometer displays like "$250".
 */
export function computeOdometerDigitValues(
  targetNumber: number,
  progress: number,
): number[] {
  const digits = String(Math.max(0, Math.round(targetNumber)))
    .split('')
    .map((ch) => Number(ch));
  const clamped = Math.max(0, Math.min(1, progress));

  return digits.map((digit, idx) => {
    const staggerOffset = idx * 0.12;
    const span = Math.max(0.25, 1 - staggerOffset);
    const localProgress = Math.max(0, Math.min(1, (clamped - staggerOffset) / span));
    // Smooth cubic ease-out feel
    const eased = 1 - Math.pow(1 - localProgress, 3);
    return digit * eased;
  });
}

/**
 * Maps scroll progress (0..1) inside the Languages section to one of the N languages
 * without skipping the first or last entry.
 */
export function getLanguageIndexFromProgress(
  progress: number,
  totalLanguages = 5,
): number {
  if (totalLanguages <= 1) return 0;
  const clamped = Math.max(0, Math.min(0.9999, progress));
  return Math.min(totalLanguages - 1, Math.floor(clamped * totalLanguages));
}

/**
 * Computes which step cards in "How it works" are lit up as the orange line reaches them.
 */
export function computeStepLitStates(
  progress: number,
  thresholds: readonly number[] = [0.12, 0.48, 0.84],
): boolean[] {
  const clamped = Math.max(0, Math.min(1, progress));
  return thresholds.map((threshold) => clamped >= threshold);
}

/**
 * Calculates smooth-scroll vertical destination accounting for fixed header height.
 */
export function getNavScrollTargetTop(
  elementTopInDocument: number,
  navHeightPx = 66,
  breathingGapPx = 12,
): number {
  return Math.max(0, Math.round(elementTopInDocument - navHeightPx - breathingGapPx));
}

export interface SectionAnchorOffset {
  id: string;
  top: number;
  bottom: number;
}

/**
 * Picks the section currently in view for the sliding nav underline.
 */
export function getActiveNavSectionId(
  sections: readonly SectionAnchorOffset[],
  scrollY: number,
  viewportHeight: number,
  navHeightPx = 66,
): string | null {
  if (sections.length === 0) return null;
  const probeY = scrollY + navHeightPx + viewportHeight * 0.28;
  if (probeY < sections[0].top - 40) {
    return null;
  }
  let current: string | null = sections[0].id;
  for (const sec of sections) {
    if (probeY >= sec.top) {
      current = sec.id;
    }
  }
  return current;
}
