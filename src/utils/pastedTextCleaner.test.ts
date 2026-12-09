import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPastedWebText, looksLikeCopiedWebPage } from './pastedTextCleaner.ts';

test('cleanPastedWebText strips copied Reddit/forum clutter lines, collapses blank runs, and preserves real sentences verbatim', () => {
  const rawRedditCopy = [
    'Skip to main content',
    'Open in app',
    'Log in or sign up',
    'Accept all cookies',
    'Best ergonomic chair under $200?',
    'Sort by: Best',
    'u/chair_hunter',
    '42',
    'My Steelcase Amia has held up for six years without any cylinder sag.',
    'level 1',
    'Reply',
    'Share',
    'Award',
    'Report',
    'Save',
    'Follow',
    '128 upvotes',
    'Awards (2)',
    'Best',
    'Top',
    'level 2',
    'Seconding this! Mesh seats wear out faster than foam cushions over long daily sessions.',
    '5 more replies',
    'View more comments',
  ].join('\n\n');

  assert.equal(looksLikeCopiedWebPage(rawRedditCopy), true);

  const res = cleanPastedWebText(rawRedditCopy);
  assert.ok(res.removedLines >= 15);
  assert.match(res.cleanedText, /Best ergonomic chair under \$200\?/);
  assert.match(
    res.cleanedText,
    /My Steelcase Amia has held up for six years without any cylinder sag\./,
  );
  assert.match(
    res.cleanedText,
    /Seconding this! Mesh seats wear out faster than foam cushions over long daily sessions\./,
  );
  // Real sentence content must not be modified
  assert.equal(res.cleanedText.includes('u/chair_hunter'), true);
  // Clutter removed
  assert.equal(/^(?:Reply|Share|Award|Report|Save|Follow)$/m.test(res.cleanedText), false);
  assert.equal(/^level 1$/m.test(res.cleanedText), false);
  assert.equal(/^5 more replies$/m.test(res.cleanedText), false);
  assert.equal(/^View more comments$/m.test(res.cleanedText), false);
  assert.equal(/\n{3,}/.test(res.cleanedText), false);
});

test('cleanPastedWebText leaves normal pasted threads unaltered and keeps sentences containing keywords', () => {
  const cleanThread = [
    'Title: Need headphones for coding',
    '',
    'Reply from support was quick and they offered to Share the RMA label.',
    'Best option right now is Sony WH-1000XM4.',
    'Save your receipt just in case.',
  ].join('\n');

  assert.equal(looksLikeCopiedWebPage(cleanThread), false);
  const res = cleanPastedWebText(cleanThread);
  assert.equal(res.removedLines, 0);
  assert.equal(res.cleanedText, cleanThread);
});
