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
