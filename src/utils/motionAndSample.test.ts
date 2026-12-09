import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ERGO_CHAIR_SAMPLE_SUMMARY,
  LOCALIZED_CHAIR_SAMPLES,
  ORBIT_CHIP_COMMENTS,
  RECEIPTS_QUOTES,
  RECEIPTS_THREAD_EXCERPT,
  buildDotMatrixColumns,
  consumeLandingPrefill,
  saveLandingPrefill,
  verifyQuoteAgainstExcerpt,
} from './ergoChairSample.ts';
import type { StorageLike } from './storage.ts';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      store.set(k, v);
    },
    removeItem: (k) => {
      store.delete(k);
    },
  };
}

test('buildDotMatrixColumns creates deterministic bounded columns', () => {
  assert.deepEqual(buildDotMatrixColumns(0), [1, 1, 1, 1]);
  assert.deepEqual(buildDotMatrixColumns(2), [2, 3, 1, 2]);
  const cols42 = buildDotMatrixColumns(42);
  assert.equal(cols42.length, 5);
  assert.ok(cols42.every((n) => n >= 1 && n <= 4));
  assert.equal(Math.max(...cols42), 4);
});

test('verifyQuoteAgainstExcerpt matches verified quotes and rejects fabricated quote #3', () => {
  assert.equal(verifyQuoteAgainstExcerpt(RECEIPTS_QUOTES[0].quote, RECEIPTS_THREAD_EXCERPT), true);
  assert.equal(verifyQuoteAgainstExcerpt(RECEIPTS_QUOTES[1].quote, RECEIPTS_THREAD_EXCERPT), true);
  assert.equal(verifyQuoteAgainstExcerpt(RECEIPTS_QUOTES[2].quote, RECEIPTS_THREAD_EXCERPT), false);
});

test('saveLandingPrefill and consumeLandingPrefill round-trip once and clear storage', () => {
  const mem = createMemoryStorage();
  saveLandingPrefill('  https://www.reddit.com/r/BuyItForLife/comments/abc/chair/  ', mem);
  assert.equal(
    consumeLandingPrefill(mem),
    'https://www.reddit.com/r/BuyItForLife/comments/abc/chair/',
  );
  assert.equal(consumeLandingPrefill(mem), null);
});

test('ergo chair sample data and 5 language variants are internally consistent', () => {
  assert.equal(ERGO_CHAIR_SAMPLE_SUMMARY.agreement_level, 78);
  assert.equal(ERGO_CHAIR_SAMPLE_SUMMARY.estimated_comments, 42);
  assert.equal(ERGO_CHAIR_SAMPLE_SUMMARY.mentioned_items.length, 3);
  assert.equal(LOCALIZED_CHAIR_SAMPLES.length, 5);
  for (const variant of LOCALIZED_CHAIR_SAMPLES) {
    assert.ok(variant.headline.length > 0);
    assert.ok(variant.agreements.length === 2);
  }
});

import {
  computeOdometerDigitValues,
  computeStepLitStates,
  getActiveNavSectionId,
  getFeatureStaggerOffsetsMs,
  getLanguageIndexFromProgress,
  getNavScrollTargetTop,
  interpolateTabularCount,
  splitWordsWithUnevenTiming,
} from './landingMotion.ts';

test('ORBIT_CHIP_COMMENTS covers 8 chips with balanced signal and noise', () => {
  assert.equal(ORBIT_CHIP_COMMENTS.length, 8);
  assert.equal(ORBIT_CHIP_COMMENTS.filter((c) => c.kind === 'signal').length, 4);
  assert.equal(ORBIT_CHIP_COMMENTS.filter((c) => c.kind === 'noise').length, 4);
  for (const chip of ORBIT_CHIP_COMMENTS) {
    assert.ok(chip.initial.length === 1);
    assert.ok(chip.snippet.length > 0);
    assert.ok(chip.score.startsWith('+'));
  }
});

test('splitWordsWithUnevenTiming creates uneven 60-110ms gaps per word', () => {
  const words = splitWordsWithUnevenTiming('Read the whole thread in twenty seconds');
  assert.equal(words.length, 7);
  assert.equal(words[0].gapMs, 0);
  for (let i = 1; i < words.length; i++) {
    assert.ok(words[i].gapMs >= 60 && words[i].gapMs <= 110);
    assert.ok(words[i].delayMs > words[i - 1].delayMs);
  }
});

test('getFeatureStaggerOffsetsMs uses uneven 40-120ms increments', () => {
  const offsets = getFeatureStaggerOffsetsMs(4);
  assert.equal(offsets.length, 4);
  assert.equal(offsets[0], 0);
  for (let i = 1; i < offsets.length; i++) {
    const gap = offsets[i] - offsets[i - 1];
    assert.ok(gap >= 40 && gap <= 120);
  }
});

test('odometer and tabular interpolation helpers behave monotonically', () => {
  assert.equal(interpolateTabularCount(0, 42), 0);
  assert.equal(interpolateTabularCount(0.5, 42), 21);
  assert.equal(interpolateTabularCount(1.4, 42), 42);

  const midDigits = computeOdometerDigitValues(250, 0.5);
  assert.equal(midDigits.length, 3);
  assert.ok(midDigits[0] > 0 && midDigits[0] <= 2);

  const endDigits = computeOdometerDigitValues(250, 1);
  assert.deepEqual(endDigits.map((n) => Math.round(n)), [2, 5, 0]);
});

test('language scroll mapping and step progress thresholds align accurately', () => {
  assert.equal(getLanguageIndexFromProgress(0, 5), 0);
  assert.equal(getLanguageIndexFromProgress(0.25, 5), 1);
  assert.equal(getLanguageIndexFromProgress(0.5, 5), 2);
  assert.equal(getLanguageIndexFromProgress(0.75, 5), 3);
  assert.equal(getLanguageIndexFromProgress(1, 5), 4);

  assert.deepEqual(computeStepLitStates(0.05), [false, false, false]);
  assert.deepEqual(computeStepLitStates(0.2), [true, false, false]);
  assert.deepEqual(computeStepLitStates(0.6), [true, true, false]);
  assert.deepEqual(computeStepLitStates(0.95), [true, true, true]);
});

test('nav active section & scroll destination helpers account for header height', () => {
  assert.equal(getNavScrollTargetTop(900, 66, 12), 822);
  const sections = [
    { id: 'languages', top: 950, bottom: 1600 },
    { id: 'features', top: 1600, bottom: 2400 },
    { id: 'how-it-works', top: 2400, bottom: 3100 },
    { id: 'live-sample', top: 3100, bottom: 3600 },
  ];
  assert.equal(getActiveNavSectionId(sections, 0, 900, 66), null);
  assert.equal(getActiveNavSectionId(sections, 750, 900, 66), 'languages');
  assert.equal(getActiveNavSectionId(sections, 1500, 900, 66), 'features');
  assert.equal(getActiveNavSectionId(sections, 2900, 900, 66), 'live-sample');
});
