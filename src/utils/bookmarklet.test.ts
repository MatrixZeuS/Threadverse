import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_BOOKMARKLET_ORIGINS,
  buildBookmarkletHref,
  buildBookmarkletScript,
  parseBookmarkletImportEvent,
} from './bookmarklet.ts';

test('bookmarklet script reads only visible DOM and never touches cookies, storage, or network APIs', () => {
  const script = buildBookmarkletScript('https://threadwise.example.com');
  const href = buildBookmarkletHref('https://threadwise.example.com');

  assert.ok(href.startsWith('javascript:'));
  assert.match(script, /shreddit-post/);
  assert.match(script, /shreddit-comment/);
  assert.match(script, /\.thing/);
  assert.match(script, /\.comment/);
  assert.match(script, /\/app\?import=1/);
  assert.match(script, /threadwise-import/);

  // Privacy / security invariants
  assert.equal(/cookie/i.test(script), false);
  assert.equal(/localStorage|sessionStorage|indexedDB/i.test(script), false);
  assert.equal(/\bfetch\b|XMLHttpRequest|sendBeacon/i.test(script), false);
});

test('parseBookmarkletImportEvent strictly enforces exact Reddit origins and plain text 40k cap', () => {
  assert.deepEqual(
    [...ALLOWED_BOOKMARKLET_ORIGINS],
    ['https://www.reddit.com', 'https://old.reddit.com', 'https://reddit.com'],
  );

  // Blocked origins
  for (const origin of [
    'https://evil.com',
    'http://www.reddit.com',
    'https://www.reddit.com.evil.com',
    'https://notreddit.com',
    'null',
  ]) {
    assert.equal(
      parseBookmarkletImportEvent({
        origin,
        data: { type: 'threadwise-import', text: 'hello world', url: 'https://www.reddit.com/r/test', title: 'Test' },
      }),
      null,
    );
  }

  // Wrong message type or non-string text rejected
  assert.equal(
    parseBookmarkletImportEvent({
      origin: 'https://www.reddit.com',
      data: { type: 'other-event', text: 'hello' },
    }),
    null,
  );
  assert.equal(
    parseBookmarkletImportEvent({
      origin: 'https://www.reddit.com',
      data: { type: 'threadwise-import', text: { html: '<script>' } },
    }),
    null,
  );

  // Valid message passes with plain text and 40,000-char limit
  const longText = 'x'.repeat(45_000);
  const parsed = parseBookmarkletImportEvent({
    origin: 'https://old.reddit.com',
    data: {
      type: 'threadwise-import',
      text: longText,
      url: 'https://old.reddit.com/r/BuyItForLife/comments/abc/chairs/',
      title: '  Best chairs \n under $200  ',
    },
  });

  assert.ok(parsed);
  assert.equal(parsed.text.length, 40_000);
  assert.equal(parsed.title, 'Best chairs under $200');
  assert.equal(parsed.url, 'https://old.reddit.com/r/BuyItForLife/comments/abc/chairs/');
});
