import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADULT_CONFIRM_TTL_MS,
  hasValidAdultConfirmation,
  loadHistory,
  loadMatureModeEnabled,
  saveAdultConfirmation,
  saveHistory,
  saveMatureModeEnabled,
  type StorageLike,
} from './storage.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('30-day 18+ confirmation persists within TTL and expires afterwards', () => {
  const store = createMemoryStorage();
  const t0 = 1_750_000_000_000;

  assert.equal(hasValidAdultConfirmation(t0, store), false);
  assert.equal(loadMatureModeEnabled(store), false);

  saveAdultConfirmation(t0, store);
  saveMatureModeEnabled(true, store);

  assert.equal(hasValidAdultConfirmation(t0 + ADULT_CONFIRM_TTL_MS - 1000, store), true);
  assert.equal(hasValidAdultConfirmation(t0 + ADULT_CONFIRM_TTL_MS + 1000, store), false);

  // Turning off mature mode clears toggle flag without breaking API
  saveMatureModeEnabled(false, store);
  assert.equal(loadMatureModeEnabled(store), false);
});

test('saveHistory and loadHistory preserve sourceNote and isMature metadata', () => {
  const store = createMemoryStorage();
  saveHistory(
    [
      {
        id: 'hist-1',
        title: 'Test Thread',
        date: new Date().toISOString(),
        input: 'Full sample text',
        inputMode: 'link',
        sourceLabel: 'reddit.com',
        sourceNote: 'Source: reddit.com, read from a public archive',
        isMature: true,
        options: { length: 'Normal', language: 'English', focus: '' },
        provider: 'Gemini',
        result: {
          title: 'Test Thread',
          tldr: 'Concise tldr.',
          thread_type: 'discussion',
          agreement_level: 80,
          agreement: ['Consensus item'],
          disagreements: [],
          best_answer: null,
          mentioned_items: [],
          key_quotes: [],
          caveats: [],
          action_items: [],
          highlighted_words: [],
          comparisons: [],
          estimated_comments: 4,
        },
        notes: '',
      },
    ],
    store,
  );

  const loaded = loadHistory(store);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].sourceNote, 'Source: reddit.com, read from a public archive');
  assert.equal(loaded[0].isMature, true);
});
