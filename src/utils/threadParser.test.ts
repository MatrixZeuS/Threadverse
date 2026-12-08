import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_THREAD_CHARS,
  buildSuggestedQuestions,
  buildSummarySystemPrompt,
  countAndFilterMentions,
  countItemOccurrences,
  estimateCommentCount,
  estimateReadingTimeSaved,
  extractImageUrlsFromText,
  extractJsonObject,
  extractMatchingSnippets,
  filterVerifiedKeywords,
  filterVerifiedQuotes,
  finalizeSummary,
  formatSummaryJson,
  formatSummaryMarkdown,
  formatSummaryPlainText,
  isSingleHttpUrl,
  parseRawSummaryJson,
  parseThreadComments,
  sortCommentsByTopScore,
  splitTextByHighlightTerms,
  truncateThreadInput,
} from './threadParser';
import {
  addHistoryEntry,
  addSearchHistoryItem,
  clearBookmarks,
  clearHistory,
  clearSearchHistory,
  deleteHistoryEntry,
  loadBookmarks,
  loadHistory,
  loadSearchHistory,
  removeSearchHistoryItem,
  toggleBookmarkItem,
  type StorageLike,
} from './storage';
import {
  buildGoogleSearchUrl,
  extractHttpUrlsFromText,
  resolveClickableUrl,
  safeHttpUrl,
  splitTextWithUrls,
} from './links';
import { SAMPLE_THREAD_TEXT } from './sampleThread';
import type { HistoryEntry } from '../types/thread';

function createMemoryStorage(shouldThrow = false): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key) {
      if (shouldThrow) throw new Error('Storage unavailable');
      return map.get(key) ?? null;
    },
    setItem(key, value) {
      if (shouldThrow) throw new Error('Storage unavailable');
      map.set(key, value);
    },
    removeItem(key) {
      if (shouldThrow) throw new Error('Storage unavailable');
      map.delete(key);
    },
  };
}

test('truncateThreadInput enforces 40,000 character cap and flags truncation', () => {
  const short = 'hello';
  assert.deepEqual(truncateThreadInput(short), { text: 'hello', wasTruncated: false });

  const over = 'a'.repeat(MAX_THREAD_CHARS + 250);
  const res = truncateThreadInput(over);
  assert.equal(res.text.length, MAX_THREAD_CHARS);
  assert.equal(res.wasTruncated, true);
});

test('isSingleHttpUrl identifies single URLs and ignores multi-word text', () => {
  assert.equal(isSingleHttpUrl('https://www.reddit.com/r/ergonomics/comments/abc/chair/'), true);
  assert.equal(isSingleHttpUrl('http://example.com/thread'), true);
  assert.equal(isSingleHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSingleHttpUrl('Check out https://example.com for details'), false);
  assert.equal(isSingleHttpUrl(''), false);
});

test('extractJsonObject strips code fences and surrounding prose', () => {
  const raw = 'Sure, here is the JSON:\n```json\n{"title":"Test","tldr":"Overview"}\n```\nHope that helps!';
  assert.equal(extractJsonObject(raw), '{"title":"Test","tldr":"Overview"}');
});

test('filterVerifiedQuotes keeps verbatim quotes case-insensitively with normalized whitespace and drops hallucinations', () => {
  const source = 'First commenter said:\n"Gaming   chairs are lumbar traps dressed up in vinyl." And others agreed.';
  const quotes = [
    'gaming chairs are lumbar traps dressed up in vinyl.',
    'This quote was completely invented by the model.',
  ];
  assert.deepEqual(filterVerifiedQuotes(quotes, source), [
    'gaming chairs are lumbar traps dressed up in vinyl.',
  ]);
});

test('countAndFilterMentions counts real occurrences, removes 0-count items, and sorts descending', () => {
  const items = [
    { name: 'Herman Miller Mirra', sentiment: 'mixed' as const, note: 'Refurbished only' },
    { name: 'FakeBrand X99', sentiment: 'positive' as const, note: 'Hallucinated' },
    { name: 'Featherlite Liberate', sentiment: 'positive' as const, note: 'Top choice' },
    { name: 'LG 24MP60G', sentiment: 'positive' as const, note: 'Good IPS monitor' },
  ];

  const verified = countAndFilterMentions(items, SAMPLE_THREAD_TEXT);
  assert.equal(verified.some((i) => i.name === 'FakeBrand X99'), false);
  assert.equal(verified[0].name, 'Featherlite Liberate');
  assert.equal(verified[0].count, countItemOccurrences('Featherlite Liberate', SAMPLE_THREAD_TEXT));
  assert.ok(verified[0].count >= verified[1].count);
  assert.ok(verified[1].count >= verified[2].count);
});

test('finalizeSummary handles valid JSON and estimates comments', () => {
  const rawJson = JSON.stringify({
    title: 'Budget WFH Chair & Monitor Setup',
    tldr: 'Commenters strongly favor investing in a breathable mesh ergonomic chair first.',
    thread_type: 'recommendations',
    agreement_level: 82,
    agreement: ['Avoid PU leather in humid climates'],
    disagreements: [{ topic: 'Green Soul chairs', sides: ['Too hot and clicky', 'Mesh Zodiac Pro is decent'] }],
    best_answer: { summary: 'Buy Featherlite Liberate mesh chair first.', why: 'Proven durability and metro service.' },
    mentioned_items: [
      { name: 'Featherlite Liberate', sentiment: 'positive', note: 'Durable mesh' },
      { name: 'Nonexistent Desk', sentiment: 'negative', note: 'Not in thread' },
    ],
    key_quotes: ['Gaming chairs are lumbar traps dressed up in vinyl.', 'Invented quote'],
    caveats: ['Height was not mentioned'],
    action_items: ['Test mesh tension in showroom', 'Compare showroom price against online sale'],
    highlighted_words: ['Featherlite Liberate', 'Mesh', 'HallucinatedTerm99'],
    comparisons: [
      {
        aspect: 'Breathability',
        options: [
          { name: 'Featherlite Liberate', detail: 'Breathable mesh back' },
          { name: 'Gaming chairs', detail: 'Traps heat in vinyl' },
        ],
      },
    ],
  });

  const raw = parseRawSummaryJson(rawJson);
  const finalized = finalizeSummary(raw, SAMPLE_THREAD_TEXT);
  assert.equal(finalized.thread_type, 'recommendations');
  assert.equal(finalized.key_quotes.length, 1);
  assert.equal(finalized.mentioned_items.length, 1);
  assert.equal(finalized.mentioned_items[0].name, 'Featherlite Liberate');
  assert.equal(finalized.action_items.length, 2);
  assert.equal(finalized.action_items[0], 'Test mesh tension in showroom');
  assert.equal(finalized.highlighted_words.includes('HallucinatedTerm99'), false);
  assert.equal(finalized.highlighted_words.includes('Featherlite Liberate'), true);
  assert.equal(finalized.comparisons.length, 1);
  assert.equal(finalized.comparisons[0].aspect, 'Breathability');
  assert.ok(finalized.estimated_comments >= 8);
});

test('buildSummarySystemPrompt injects length, language, and focus rules', () => {
  const prompt = buildSummarySystemPrompt({
    length: 'Detailed',
    language: 'Kannada',
    focus: 'only things under ₹20,000',
  });
  assert.match(prompt, /at most 8 items/);
  assert.match(prompt, /50 words/);
  assert.match(prompt, /in Kannada/);
  assert.match(prompt, /only things under ₹20,000/);
});

test('formatSummaryPlainText and formatSummaryMarkdown hide null/empty sections', () => {
  const summary = finalizeSummary(
    parseRawSummaryJson(
      JSON.stringify({
        title: 'Clean Thread',
        tldr: 'Short overview.',
        thread_type: 'question',
        agreement_level: 70,
        agreement: ['Point A'],
        disagreements: [],
        best_answer: null,
        mentioned_items: [],
        key_quotes: [],
        caveats: [],
      }),
    ),
    'Point A is discussed here.',
  );

  const md = formatSummaryMarkdown(summary, 'Gemini');
  const txt = formatSummaryPlainText(summary, 'Gemini');
  assert.equal(md.includes('Best answer'), false);
  assert.equal(md.includes('Key quotes'), false);
  assert.equal(txt.includes('Best answer'), false);
  assert.match(md, /## What people agree on/);
});

test('history storage caps at 10 items and survives unavailable localStorage', () => {
  const brokenStorage = createMemoryStorage(true);
  assert.deepEqual(loadHistory(brokenStorage), []);
  const memStorage = createMemoryStorage(false);

  let entries: HistoryEntry[] = [];
  for (let i = 1; i <= 12; i += 1) {
    entries = addHistoryEntry(
      entries,
      {
        id: `id-${i}`,
        title: `Thread ${i}`,
        date: new Date().toISOString(),
        input: 'text',
        provider: 'Gemini',
        options: { length: 'Normal', language: 'English', focus: '' },
        result: {
          title: `Thread ${i}`,
          tldr: 'tldr',
          thread_type: 'discussion',
          agreement_level: 50,
          agreement: [],
          disagreements: [],
          best_answer: null,
          mentioned_items: [],
          key_quotes: [],
          caveats: [],
          action_items: [],
          highlighted_words: [],
          comparisons: [],
          estimated_comments: 1,
        },
      },
      memStorage,
    );
  }

  assert.equal(entries.length, 10);
  assert.equal(entries[0].id, 'id-12');
  entries = deleteHistoryEntry(entries, 'id-12', memStorage);
  assert.equal(entries.length, 9);
  entries = clearHistory(memStorage);
  assert.equal(entries.length, 0);
});

test('estimateCommentCount counts comment headers accurately', () => {
  assert.ok(estimateCommentCount(SAMPLE_THREAD_TEXT) >= 8);
});

test('extractMatchingSnippets extracts case-insensitive context with ellipsis and respects cap', () => {
  const longLine = `${'word '.repeat(30)}Featherlite Liberate has great lumbar support${' more'.repeat(30)}`;
  const source = [
    'First comment mentions featherlite liberate briefly.',
    'Unrelated comment about monitors.',
    longLine,
  ].join('\n');

  const snippets = extractMatchingSnippets(source, 'Featherlite Liberate');
  assert.equal(snippets.length, 2);
  assert.equal(snippets[0].match, 'featherlite liberate');
  assert.equal(snippets[0].before.startsWith('…'), false);
  assert.equal(snippets[1].match, 'Featherlite Liberate');
  assert.equal(snippets[1].before.startsWith('…'), true);
  assert.equal(snippets[1].after.endsWith('…'), true);

  assert.deepEqual(extractMatchingSnippets(source, 'NonexistentItem'), []);
  assert.deepEqual(extractMatchingSnippets('', 'Featherlite'), []);
});

test('buildSuggestedQuestions derives up to 3 grounded prompts from summary sections', () => {
  const summary = finalizeSummary(
    parseRawSummaryJson(
      JSON.stringify({
        title: 'Chair Comparison',
        tldr: 'Two popular mesh chairs compared.',
        thread_type: 'recommendations',
        agreement_level: 75,
        agreement: ['Mesh breathes better'],
        disagreements: [{ topic: 'Headrest comfort', sides: ['Useful for leaning', 'Gets in the way'] }],
        best_answer: { summary: 'Pick Featherlite Liberate.', why: 'Reliable warranty.' },
        mentioned_items: [
          { name: 'Featherlite Liberate', sentiment: 'positive', note: 'Solid mesh' },
          { name: 'Green Soul Zodiac', sentiment: 'mixed', note: 'Mixed build' },
        ],
        key_quotes: [],
        caveats: ['Long-term cylinder wear varies'],
      }),
    ),
    'Featherlite Liberate and Green Soul Zodiac are discussed.',
  );

  const suggestions = buildSuggestedQuestions(summary);
  assert.equal(suggestions.length, 3);
  assert.match(suggestions[0], /Headrest comfort/);
  assert.match(suggestions[1], /Featherlite Liberate and Green Soul Zodiac/);
  assert.match(suggestions[2], /warnings or missing context/);
});

test('estimateReadingTimeSaved compares raw thread words against summary length', () => {
  const summary = finalizeSummary(
    parseRawSummaryJson(
      JSON.stringify({
        title: 'Short Title',
        tldr: 'Brief overview.',
        thread_type: 'discussion',
        agreement_level: 60,
        agreement: [],
        disagreements: [],
        best_answer: null,
        mentioned_items: [],
        key_quotes: [],
        caveats: [],
      }),
    ),
    'Brief overview.',
  );

  assert.equal(estimateReadingTimeSaved('', summary), '—');
  assert.equal(estimateReadingTimeSaved('Short twenty word thread.', summary), '< 1 min');
  const longThread = 'word '.repeat(900);
  assert.equal(estimateReadingTimeSaved(longThread, summary), '~4 min');
});

test('filterVerifiedKeywords verifies terms against source and enriches with prices/specs', () => {
  const source = 'Featherlite Liberate costs ₹18,500 and pairs well with RTX 4060 builds under 20k.';
  const verified = filterVerifiedKeywords(
    ['Featherlite Liberate', 'fake keyword', '₹18,500'],
    source,
  );
  assert.equal(verified.includes('Featherlite Liberate'), true);
  assert.equal(verified.includes('₹18,500'), true);
  assert.equal(verified.includes('fake keyword'), false);
  assert.equal(verified.some((k) => /RTX 4060/i.test(k)), true);
});

test('splitTextByHighlightTerms splits text safely preserving longest-match highlights', () => {
  const segments = splitTextByHighlightTerms(
    'Buy the Featherlite Liberate chair for ₹18,500 today.',
    ['Liberate', 'Featherlite Liberate', '₹18,500'],
  );
  assert.deepEqual(
    segments.filter((s) => s.highlighted).map((s) => s.text),
    ['Featherlite Liberate', '₹18,500'],
  );
  assert.equal(segments.map((s) => s.text).join(''), 'Buy the Featherlite Liberate chair for ₹18,500 today.');
});

test('extractImageUrlsFromText extracts unique valid image URLs and ignores non-image/unsafe links', () => {
  const input = [
    'Photo 1: https://i.redd.it/laptop123.jpg.',
    'Duplicate: https://i.redd.it/laptop123.jpg',
    'Non-image: https://example.com/post/123',
    'JS link: javascript:alert(1)',
    'Screenshot: https://cdn.example.org/desk-setup.webp',
  ].join('\n');

  const images = extractImageUrlsFromText(input);
  assert.equal(images.length, 2);
  assert.equal(images[0].url, 'https://i.redd.it/laptop123.jpg');
  assert.equal(images[1].url, 'https://cdn.example.org/desk-setup.webp');
});

test('formatSummaryJson serializes provider, summary fields, and optional images', () => {
  const summary = finalizeSummary(
    parseRawSummaryJson(
      JSON.stringify({
        title: 'JSON Export Test',
        tldr: 'Concise summary.',
        thread_type: 'news',
        agreement_level: 80,
        agreement: ['Confirmed'],
        disagreements: [],
        best_answer: null,
        mentioned_items: [],
        key_quotes: [],
        caveats: [],
      }),
    ),
    'Confirmed in source.',
  );

  const parsed = JSON.parse(
    formatSummaryJson(summary, 'NVIDIA', [{ url: 'https://i.redd.it/a.png', alt: 'Demo' }]),
  ) as { provider: string; title: string; images: Array<{ url: string; alt: string }> };

  assert.equal(parsed.provider, 'NVIDIA');
  assert.equal(parsed.title, 'JSON Export Test');
  assert.equal(parsed.images[0].url, 'https://i.redd.it/a.png');
});

test('parseThreadComments and sortCommentsByTopScore parse scores, authors, and sort descending', () => {
  const sample = [
    'Comments:',
    '- (14 pts) Check the warranty before buying refurbished units.',
    '  - (87 pts) Featherlite service center replaced my gas lift free within two days.',
    'u/ergo_dev · 125 points',
    'Always prioritize lumbar support over an RGB gaming chair.',
  ].join('\n');

  const parsed = parseThreadComments(sample);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].score, 14);
  assert.equal(parsed[1].score, 87);
  assert.equal(parsed[1].depth, 1);
  assert.equal(parsed[2].author, 'u/ergo_dev');
  assert.equal(parsed[2].score, 125);

  const sorted = sortCommentsByTopScore(parsed);
  assert.deepEqual(
    sorted.map((c) => c.score),
    [125, 87, 14],
  );
});

test('safeHttpUrl, resolveClickableUrl, and buildGoogleSearchUrl block unsafe schemes', () => {
  assert.equal(safeHttpUrl('https://example.com/path?a=1'), 'https://example.com/path?a=1');
  assert.equal(safeHttpUrl('http://reddit.com/r/webdev'), 'http://reddit.com/r/webdev');
  assert.equal(safeHttpUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safeHttpUrl('vbscript:msgbox(1)'), null);
  assert.equal(safeHttpUrl('not a url'), null);

  const fallback = resolveClickableUrl('javascript:void(0)', 'best office chair');
  assert.equal(fallback.isDirect, false);
  assert.equal(fallback.href, buildGoogleSearchUrl('best office chair'));

  const direct = resolveClickableUrl('https://news.ycombinator.com/item?id=1', 'hn');
  assert.equal(direct.isDirect, true);
  assert.equal(direct.href, 'https://news.ycombinator.com/item?id=1');
});

test('extractHttpUrlsFromText and splitTextWithUrls handle punctuation, deduplication, and skip static images', () => {
  const sample =
    'Compare https://news.ycombinator.com/item?id=42, https://i.redd.it/photo.jpg, and https://news.ycombinator.com/item?id=42! Also see https://docs.example.org/guide.';
  const links = extractHttpUrlsFromText(sample, 10, 'https://docs.example.org/guide');
  assert.equal(links.length, 1);
  assert.equal(links[0].url, 'https://news.ycombinator.com/item?id=42');
  assert.equal(links[0].isDiscussion, true);

  const segments = splitTextWithUrls('Visit https://example.com/docs.');
  assert.equal(segments.length, 3);
  assert.equal(segments[1].type, 'url');
  assert.equal(segments[1].href, 'https://example.com/docs');
  assert.equal(segments[2].value, '.');
});

test('bookmarks and search history storage helpers toggle, dedupe, remove, and clear', () => {
  const mem = createMemoryStorage();
  let bookmarks = loadBookmarks(mem);
  assert.equal(bookmarks.length, 0);

  bookmarks = toggleBookmarkItem(
    bookmarks,
    {
      title: 'Ergonomics Guide',
      url: 'https://example.org/ergo',
      domain: 'example.org',
      sourceKind: 'search',
      isDirect: true,
    },
    mem,
  );
  assert.equal(bookmarks.length, 1);
  assert.equal(loadBookmarks(mem).length, 1);

  // Toggling same URL removes it
  bookmarks = toggleBookmarkItem(
    bookmarks,
    {
      title: 'Ergonomics Guide',
      url: 'https://example.org/ergo',
      domain: 'example.org',
      sourceKind: 'search',
      isDirect: true,
    },
    mem,
  );
  assert.equal(bookmarks.length, 0);
  clearBookmarks(mem);

  let searches = loadSearchHistory(mem);
  searches = addSearchHistoryItem(searches, 'best mesh chair', 'discussions', mem);
  searches = addSearchHistoryItem(searches, 'BEST MESH CHAIR', 'all', mem);
  assert.equal(searches.length, 1);
  assert.equal(searches[0].scope, 'all');

  searches = removeSearchHistoryItem(searches, 'best mesh chair', mem);
  assert.equal(searches.length, 0);
  searches = addSearchHistoryItem(searches, 'react 19', 'tech', mem);
  assert.equal(clearSearchHistory(mem).length, 0);
});


