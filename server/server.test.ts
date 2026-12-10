import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  clearLinkCacheForTests,
  classifyUrl,
  classifyUrlHostname,
  DEFAULT_LINK_ERROR_MESSAGE,
  discardHeldMatureThread,
  DNS_FAILURE_MESSAGE,
  EMPTY_EXTRACTION_MESSAGE,
  extractAudioUrlFromDashMpd,
  extractHackerNewsItemId,
  extractHtmlImages,
  extractHtmlText,
  extractHtmlVideos,
  extractRedditImages,
  extractRedditImagesFromPostData,
  extractRedditPostId,
  extractRedditVideos,
  extractRedditVideosFromPostData,
  fetchAndExtractThreadFromUrl,
  flattenHackerNewsItem,
  getHeldMatureThread,
  HN_LINK_ERROR_MESSAGE,
  holdMatureThread,
  isBlockedIp,
  LinkFetchError,
  LinkValidationError,
  LOGIN_OR_AGE_WALL_MESSAGE,
  looksLikeRedditPostWithComments,
  REDDIT_ARCHIVE_ERROR_MESSAGE,
  REDDIT_SHARE_LINK_MESSAGE,
  resolveRedditVideoAudioUrls,
  routeLink,
  SITE_REFUSED_MESSAGE,
  validateSafeHttpUrl,
} from '../server/linkFetcher.ts';
import {
  LINK_PREFETCHES_PER_HOUR,
  RateLimiter,
  SEARCHES_PER_HOUR,
} from '../server/rateLimiter.ts';
import {
  BlockedReason,
  FinishReason,
  HarmBlockThreshold,
  HarmCategory,
  HarmProbability,
} from '@google/genai';
import {
  AiServiceError,
  askFollowUpServer,
  BACKUP_GROQ_MODEL,
  clearNvidiaModelCooldowns,
  createGeminiCaller,
  createGroqCaller,
  createNvidiaCaller,
  createOpenRouterCaller,
  createOpenRouterSearchCaller,
  createServerModelCaller,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_SAFETY_SETTINGS,
  DEFAULT_GROQ_BASE_URL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_NVIDIA_BASE_URL,
  DEFAULT_NVIDIA_MODEL,
  DEFAULT_OPENROUTER_BASE_URL,
  DEFAULT_OPENROUTER_MODEL,
  extractGeminiResponseTextOrThrow,
  FALLBACK_GEMINI_MODEL,
  FAST_BACKUP_NVIDIA_MODEL,
  fetchTavilySearch,
  FREE_OPENROUTER_MODEL,
  hasAnySearchProvider,
  isExplicitMatureContent,
  LAST_RESORT_GROQ_MODEL,
  MATURE_CONTENT_ERROR_MESSAGE,
  normalizeOpenRouterModel,
  readServerAiConfig,
  sanitizeApiKey,
  SEARCH_MONTHLY_LIMIT_MESSAGE,
  SEARCH_NO_RESULTS_MESSAGE,
  summarizeThreadServer,
  TAVILY_SEARCH_ENDPOINT,
  webSearchServer,
  type ServerAiConfig,
} from '../server/aiService.ts';
import { LOCALIZED_LABELS } from '../src/utils/i18n.ts';
import { createApp } from '../server.ts';
import { handleVercelApiRequest } from '../server/vercelHandler.ts';

const PUBLIC_DNS = async () => [{ address: '93.184.216.34', family: 4 }];

test('SSRF IP blocking covers loopback, private, link-local metadata, CGNAT, and IPv6 equivalents', () => {
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.0.5.12'), true);
  assert.equal(isBlockedIp('172.16.0.1'), true);
  assert.equal(isBlockedIp('172.31.255.254'), true);
  assert.equal(isBlockedIp('172.32.0.1'), false);
  assert.equal(isBlockedIp('192.168.1.1'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('100.64.0.1'), true);
  assert.equal(isBlockedIp('0.0.0.0'), true);
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('::'), true);
  assert.equal(isBlockedIp('fe80::1'), true);
  assert.equal(isBlockedIp('fd12:3456:789a::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIp('::ffff:169.254.169.254'), true);
  assert.equal(isBlockedIp('93.184.216.34'), false);
  assert.equal(isBlockedIp('2606:2800:220:1:248:1893:25c8:1946'), false);
});

test('validateSafeHttpUrl rejects non-http protocols, localhost, and private DNS resolutions', async () => {
  await assert.rejects(() => validateSafeHttpUrl('file:///etc/passwd', PUBLIC_DNS), LinkValidationError);
  await assert.rejects(() => validateSafeHttpUrl('http://localhost:3000/api', PUBLIC_DNS), LinkValidationError);
  await assert.rejects(
    () =>
      validateSafeHttpUrl('https://evil.example/test', async () => [
        { address: '169.254.169.254', family: 4 },
      ]),
    LinkValidationError,
  );
});

test('fetchAndExtractThreadFromUrl blocks redirects to private IPs and caps redirects at 3', async () => {
  const redirectToMetadata: typeof fetch = async () =>
    new Response(null, {
      status: 302,
      headers: { location: 'http://169.254.169.254/latest/meta-data/' },
    });

  await assert.rejects(
    () =>
      fetchAndExtractThreadFromUrl('https://example.com/post', {
        fetchFn: redirectToMetadata,
        dnsLookup: PUBLIC_DNS,
      }),
    LinkValidationError,
  );

  let hops = 0;
  const tooManyRedirects: typeof fetch = async () => {
    hops += 1;
    return new Response(null, {
      status: 302,
      headers: { location: `https://example.com/hop-${hops}` },
    });
  };

  await assert.rejects(
    () =>
      fetchAndExtractThreadFromUrl('https://example.com/start', {
        fetchFn: tooManyRedirects,
        dnsLookup: PUBLIC_DNS,
      }),
    LinkFetchError,
  );
  assert.equal(hops, 4);
});

test('Hacker News URL routing fetches Algolia item JSON, flattens nested comments with depth & author, and reports HN error clearly', async () => {
  assert.equal(
    extractHackerNewsItemId(new URL('https://news.ycombinator.com/item?id=42098765')),
    '42098765',
  );
  assert.equal(extractHackerNewsItemId(new URL('https://news.ycombinator.com/news')), null);

  const flattened = flattenHackerNewsItem({
    id: 42098765,
    title: 'Show HN: Ergonomic chair buying notes',
    author: 'pg_fan',
    points: 184,
    text: '<p>Comparing mesh chairs under $300.<br>Any long-term durability data?</p>',
    children: [
      {
        id: 101,
        author: 'alice_hn',
        points: 42,
        text: '<p>Try refurbished Steelcase Leap v2.</p>',
        children: [
          {
            id: 102,
            author: 'bob_hn',
            points: 15,
            text: '<p>Seconding &amp; adding Herman Miller Mirra.</p>',
            children: [],
          },
        ],
      },
      {
        id: 103,
        author: 'deleted_user',
        text: '[deleted]',
        children: [],
      },
    ],
  });

  assert.match(flattened, /Show HN: Ergonomic chair buying notes/);
  assert.match(flattened, /by pg_fan · 184 pts/);
  assert.match(flattened, /^- \(42 pts\) alice_hn: Try refurbished Steelcase Leap v2\./m);
  assert.match(flattened, /^  - \(15 pts\) bob_hn: Seconding & adding Herman Miller Mirra\./m);
  assert.equal(flattened.includes('[deleted]'), false);

  const requestedUrls: string[] = [];
  const mockHnFetch: typeof fetch = async (input) => {
    requestedUrls.push(String(input));
    return new Response(
      JSON.stringify({
        id: 42098765,
        title: 'Ask HN: Best monitor arm?',
        author: 'desk_maker',
        points: 91,
        text: 'Need a sturdy arm for a 34-inch ultrawide.',
        children: [
          {
            id: 201,
            author: 'ergo_dev',
            points: 33,
            text: 'Ergotron LX handles heavy curved displays reliably.',
            children: [],
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const extracted = await fetchAndExtractThreadFromUrl(
    'https://news.ycombinator.com/item?id=42098765',
    { fetchFn: mockHnFetch, dnsLookup: PUBLIC_DNS },
  );
  assert.deepEqual(requestedUrls, ['https://hn.algolia.com/api/v1/items/42098765']);
  assert.equal(extracted.sourceLabel, 'news.ycombinator.com');
  assert.match(extracted.sourceText, /Ergotron LX handles heavy curved displays/);

  await assert.rejects(
    () =>
      fetchAndExtractThreadFromUrl('https://news.ycombinator.com/item?id=99999999', {
        fetchFn: async () => new Response('Not found', { status: 404 }),
        dnsLookup: PUBLIC_DNS,
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'HN_FETCH_FAILED' &&
      err.message === HN_LINK_ERROR_MESSAGE,
  );
});

test('classifyUrlHostname isolates Reddit, Hacker News, and arbitrary generic domains strictly by exact hostname', () => {
  assert.equal(classifyUrl('https://www.reddit.com/r/x/comments/abc/t/'), 'reddit');
  assert.equal(classifyUrl('https://redd.it/abc'), 'reddit');
  assert.equal(classifyUrl('https://old.reddit.com/r/pics/comments/abc/'), 'reddit');
  assert.equal(classifyUrl('https://news.ycombinator.com/item?id=1'), 'hackernews');
  assert.equal(classifyUrl('https://en.wikipedia.org/wiki/Chair'), 'generic');
  assert.equal(classifyUrl('https://notreddit.com/'), 'generic');
  assert.equal(classifyUrl('https://reddit.com.evil.com/'), 'generic');
  assert.equal(classifyUrlHostname('SUBREDDIT.REDDIT.COM'), 'generic');
});

test('Reddit links route to Arctic Shift archive, sort top comments by score, flag <48h threads, and gate over_18 cleanly', async () => {
  clearLinkCacheForTests();
  assert.equal(
    extractRedditPostId(
      new URL('https://www.reddit.com/r/LaptopDealsIndia/comments/1yftdhn/pulled_the_trigger/'),
    ),
    '1yftdhn',
  );
  assert.equal(extractRedditPostId(new URL('https://redd.it/1yftdhn')), '1yftdhn');

  const calledUrls: string[] = [];
  const oldTimestampSec = Math.floor(Date.now() / 1000) - 5 * 24 * 3600;
  const arcticFetch: typeof fetch = async (input) => {
    const url = String(input);
    calledUrls.push(url);
    assert.equal(new URL(url).hostname, 'arctic-shift.photon-reddit.com');
    if (url.includes('/api/posts/ids')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: '1yftdhn',
              title: 'Steelcase Leap v2 long-term review',
              author: 'chair_fan',
              subreddit: 'BuyItForLife',
              selftext: 'Bought a refurbished model 4 years ago and still daily driving it.',
              over_18: false,
              created_utc: oldTimestampSec,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (url.includes('/api/comments/tree')) {
      assert.match(url, /link_id=t3_1yftdhn&limit=500/);
      return new Response(
        JSON.stringify({
          data: [
            {
              author: 'low_score',
              body: 'Check the armpads.',
              score: 12,
              replies: [],
            },
            {
              author: '[deleted]',
              body: '[deleted]',
              score: 99,
              replies: [],
            },
            {
              author: 'top_commenter',
              body: 'Replacing the gas cylinder takes ten minutes.',
              score: 145,
              replies: [
                {
                  author: 'reply_one',
                  body: 'Level 1 reply',
                  score: 30,
                  replies: [
                    {
                      author: 'reply_two',
                      body: 'Level 2 reply',
                      score: 10,
                      replies: [
                        {
                          author: 'reply_three',
                          body: 'Level 3 reply',
                          score: 5,
                          replies: [
                            {
                              author: 'reply_four',
                              body: 'Level 4 reply capped at depth 3',
                              score: 2,
                              replies: [],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const normalRes = await routeLink(
    'https://www.reddit.com/r/BuyItForLife/comments/1yftdhn/steelcase_leap/',
    false,
    { fetchFn: arcticFetch, dnsLookup: PUBLIC_DNS },
  );
  assert.equal(calledUrls.length, 2);
  assert.equal(normalRes.status, 'ok');
  assert.equal(normalRes.route, 'reddit');
  assert.equal(normalRes.step, 'archive');
  assert.equal(normalRes.source, 'reddit.com');
  assert.equal(normalRes.sourceNote, 'Source: reddit.com, read from a public archive');
  // Higher score top comment appears before lower score
  const topIdx = normalRes.text.indexOf('- (145 pts) u/top_commenter:');
  const lowIdx = normalRes.text.indexOf('- (12 pts) u/low_score:');
  assert.ok(topIdx > -1 && lowIdx > topIdx);
  assert.equal(normalRes.text.includes('[deleted]'), false);
  // Depth capped at 3 (6 spaces max indent)
  assert.match(normalRes.text, /^      - \(5 pts\) u\/reply_three:/m);
  assert.match(normalRes.text, /^      - \(2 pts\) u\/reply_four:/m);

  // Fresh (<48h) over_18 thread adds incomplete-scores note and returns needs_mature when matureMode is OFF
  const freshNsfwFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('/api/posts/ids')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'nsfw99',
              title: 'Fresh over 18 medical discussion',
              author: 'doc_user',
              subreddit: 'AskDocs',
              selftext: 'Detailed question about recovery after surgery.',
              over_18: true,
              created_utc: Math.floor(Date.now() / 1000) - 3600,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ data: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const blockedRes = await routeLink(
    'https://www.reddit.com/r/AskDocs/comments/nsfw99/recovery/',
    false,
    { fetchFn: freshNsfwFetch, dnsLookup: PUBLIC_DNS },
  );
  assert.equal(blockedRes.status, 'needs_mature');
  assert.equal(blockedRes.over18, true);
  assert.equal(
    blockedRes.sourceNote,
    'Source: reddit.com, read from a public archive · Scores may be incomplete for new threads.',
  );

  const allowedRes = await routeLink(
    'https://www.reddit.com/r/AskDocs/comments/nsfw99/recovery/',
    true,
    { fetchFn: freshNsfwFetch, dnsLookup: PUBLIC_DNS },
  );
  assert.equal(allowedRes.status, 'ok');
  assert.equal(allowedRes.over18, true);
});

test('Reddit share links resolve redirects server-side or fail cleanly, and missing archive threads try Tavily once only when matureMode is OFF', async () => {
  clearLinkCacheForTests();

  // Share link resolves 302 -> /comments/<id>/ then hits Arctic Shift
  const shareResolveFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url === 'https://www.reddit.com/r/gadgets/s/shareCode123') {
      return new Response(null, {
        status: 302,
        headers: {
          location: 'https://www.reddit.com/r/gadgets/comments/resolved1/best_dac/',
        },
      });
    }
    if (url.includes('/api/posts/ids?ids=resolved1')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'resolved1',
              title: 'Best desktop DAC under $150',
              author: 'audio_nerd',
              subreddit: 'gadgets',
              selftext: 'Comparing Topping and Schiit entries.',
              over_18: false,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  };

  const shareOk = await routeLink(
    'https://www.reddit.com/r/gadgets/s/shareCode123',
    false,
    { fetchFn: shareResolveFetch, dnsLookup: PUBLIC_DNS },
  );
  assert.equal(shareOk.status, 'ok');
  assert.match(shareOk.title, /Best desktop DAC/);

  // Unresolvable share link shows exact share-link instruction
  await assert.rejects(
    () =>
      routeLink('https://www.reddit.com/r/gadgets/s/brokenShare', false, {
        fetchFn: async () => new Response('Forbidden', { status: 403 }),
        dnsLookup: PUBLIC_DNS,
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'REDDIT_SHARE_LINK' &&
      err.message === REDDIT_SHARE_LINK_MESSAGE,
  );

  // Archive missing: Mature ON skips Tavily completely
  let tavilyCalledWhenMature = false;
  await assert.rejects(
    () =>
      routeLink('https://www.reddit.com/r/pics/comments/miss99/test/', true, {
        fetchFn: async (input) => {
          const url = String(input);
          if (url === 'https://api.tavily.com/extract') tavilyCalledWhenMature = true;
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        },
        dnsLookup: PUBLIC_DNS,
        tavilyApiKey: 'tvly-test',
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'REDDIT_ARCHIVE_FAILED' &&
      err.message === REDDIT_ARCHIVE_ERROR_MESSAGE,
  );
  assert.equal(tavilyCalledWhenMature, false);

  // Archive missing + Mature OFF: rejects Tavily output containing age-gate wording ("log in")
  await assert.rejects(
    () =>
      routeLink('https://www.reddit.com/r/pics/comments/miss88/test/', false, {
        fetchFn: async (input) => {
          const url = String(input);
          if (url === 'https://api.tavily.com/extract') {
            return new Response(
              JSON.stringify({
                results: [
                  {
                    raw_content: [
                      'Thread title about gear',
                      'u/poster · r/pics · 45 comments',
                      '- (40 pts) u/user1: Log in to view all replies in this long discussion thread that easily clears eight hundred characters when padded with realistic advice about durability and repairs over several years.',
                      '- (22 pts) u/user2: Additional practical comment discussing hardware maintenance, replacement parts, warranties, and user tips so the total character count stays well past 800 characters.',
                      '- (18 pts) u/user3: Extra commentary explaining warranty repairs and long-term durability across multiple model revisions and hardware generations.',
                      '- (14 pts) u/user4: Final detailed comparison between aluminum frames and molded plastic housings under everyday home office use.',
                    ].join('\n'),
                  },
                ],
              }),
              { status: 200 },
            );
          }
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        },
        dnsLookup: PUBLIC_DNS,
        tavilyApiKey: 'tvly-test',
      }),
    (err: unknown) =>
      err instanceof LinkFetchError && err.code === 'REDDIT_ARCHIVE_FAILED',
  );

  // Archive missing + Mature OFF: clean rich Tavily output succeeds
  const cleanThread = [
    'Best ergonomic chair under $250 for tall people?',
    'u/tall_coder · r/BuyItForLife · 64 comments',
    '- (88 pts) u/mesh_fan: Look for a used Steelcase Amia locally around $180 to $220. The seat pan adjusts cleanly for longer legs.',
    '- (41 pts) u/lumbar_pro: I switched from an IKEA Markus to a used Steelcase Leap v2 and my lower back pain vanished within two weeks.',
    '- (27 pts) u/budget_buyer: If you want brand new under $200, the Clatina Mellet has surprisingly solid tilt tension and armrests that do not wobble.',
    '- (19 pts) u/office_finder: Check university surplus auctions or corporate liquidation warehouses near major cities before paying retail prices.',
    '- (14 pts) u/tall_coder: Thanks everyone! Found an Amia in great condition on marketplace for $195 and picking it up tomorrow morning.',
    '- (11 pts) u/mesh_fan: Make sure the gas cylinder holds height steadily when you sit down before handing over cash and test the tilt lock.',
  ].join('\n');
  assert.equal(looksLikeRedditPostWithComments(cleanThread), true);

  const tavilyOk = await routeLink(
    'https://www.reddit.com/r/BuyItForLife/comments/abc123/chair_thread/',
    false,
    {
      fetchFn: async (input) => {
        const url = String(input);
        if (url === 'https://api.tavily.com/extract') {
          return new Response(
            JSON.stringify({ results: [{ raw_content: cleanThread }] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      },
      dnsLookup: PUBLIC_DNS,
      tavilyApiKey: 'tvly-test',
    },
  );
  assert.equal(tavilyOk.status, 'ok');
  assert.equal(tavilyOk.step, 'tavily');
  assert.match(tavilyOk.text, /Steelcase Amia/);
});

test('Generic route returns specific failures for DNS failure, 401/403/429 refusals, login/age walls, and empty 2xx HTML', async () => {
  await assert.rejects(
    () =>
      routeLink('https://nonexistent.invalid/article', false, {
        dnsLookup: async () => {
          throw new Error('ENOTFOUND');
        },
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'DNS_FAILED' &&
      err.step === 'dns' &&
      err.message === DNS_FAILURE_MESSAGE,
  );

  await assert.rejects(
    () =>
      routeLink('https://blocked-site.example/post', false, {
        fetchFn: async () => new Response('Access Denied', { status: 403 }),
        dnsLookup: PUBLIC_DNS,
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'SITE_REFUSED' &&
      err.httpStatus === 403 &&
      err.message === SITE_REFUSED_MESSAGE,
  );

  await assert.rejects(
    () =>
      routeLink('https://gated-site.example/post', false, {
        fetchFn: async () =>
          new Response('<html><body><p>Please sign in to continue reading this article.</p></body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
        dnsLookup: PUBLIC_DNS,
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'LOGIN_OR_AGE_WALL' &&
      err.message === LOGIN_OR_AGE_WALL_MESSAGE,
  );

  await assert.rejects(
    () =>
      routeLink('https://empty-spa.example/app', false, {
        fetchFn: async () =>
          new Response('<html><body><div id="app"></div></body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
        dnsLookup: PUBLIC_DNS,
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'EMPTY_EXTRACTION' &&
      err.message === EMPTY_EXTRACTION_MESSAGE,
  );
});

test('Generic URL retries once with Tavily Extract when direct fetch fails or is thin, and caches successful link imports for 1 hour', async () => {
  clearLinkCacheForTests();
  const seenUrls: string[] = [];

  const fallbackFetch: typeof fetch = async (input) => {
    const url = String(input);
    seenUrls.push(url);
    if (url === 'https://forum.example.com/t/123') {
      return new Response('<html><body><div id="root"></div></body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });
    }
    if (url === 'https://api.tavily.com/extract') {
      return new Response(
        JSON.stringify({
          results: [
            {
              raw_content:
                'Detailed forum thread recovered from JS-rendered page discussing brushless motors, thermal throttling, and long-term battery cycle wear.',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response('Forbidden', { status: 403 });
  };

  const firstRes = await fetchAndExtractThreadFromUrl('https://forum.example.com/t/123', {
    fetchFn: fallbackFetch,
    dnsLookup: PUBLIC_DNS,
    tavilyApiKey: 'tvly-test',
    skipCache: false,
  });
  assert.equal(firstRes.sourceLabel, 'forum.example.com');
  assert.match(firstRes.sourceText, /brushless motors/);
  assert.deepEqual(seenUrls, [
    'https://forum.example.com/t/123',
    'https://api.tavily.com/extract',
  ]);

  // Second call hits 1-hour server cache without calling fetchFn again
  const secondRes = await fetchAndExtractThreadFromUrl('https://forum.example.com/t/123', {
    fetchFn: fallbackFetch,
    dnsLookup: PUBLIC_DNS,
    tavilyApiKey: 'tvly-test',
    skipCache: false,
  });
  assert.equal(secondRes.sourceText, firstRes.sourceText);
  assert.equal(seenUrls.length, 2);
  clearLinkCacheForTests();

  // 403 returns SITE_REFUSED even if Tavily key is present and returns nothing; 500 falls back to LINK_FETCH_FAILED
  await assert.rejects(
    () =>
      fetchAndExtractThreadFromUrl('https://blocked.example/post', {
        fetchFn: async () => new Response('Forbidden', { status: 403 }),
        dnsLookup: PUBLIC_DNS,
        tavilyApiKey: 'tvly-test',
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'SITE_REFUSED' &&
      err.message === SITE_REFUSED_MESSAGE,
  );

  await assert.rejects(
    () =>
      fetchAndExtractThreadFromUrl('https://broken.example/post', {
        fetchFn: async () => new Response('Server error', { status: 500 }),
        dnsLookup: PUBLIC_DNS,
        tavilyApiKey: 'tvly-test',
      }),
    (err: unknown) =>
      err instanceof LinkFetchError &&
      err.code === 'LINK_FETCH_FAILED' &&
      err.message === DEFAULT_LINK_ERROR_MESSAGE,
  );
});

test('extractHtmlText strips scripts, styles, nav, footers, ads, and collapses whitespace', () => {
  const html = `
    <html>
      <head><title>Forum Discussion</title><style>.x{color:red}</style><script>alert(1)</script></head>
      <body>
        <nav>Home | Login</nav>
        <div class="ad">Buy now!</div>
        <main>
          <p>First detailed comment about ergonomic chairs and lumbar support in humid weather.</p>
          <p>Second detailed comment recommending Featherlite Liberate for long hours.</p>
        </main>
        <footer>Copyright 2026</footer>
      </body>
    </html>
  `;
  const text = extractHtmlText(html);
  assert.equal(text.includes('Home | Login'), false);
  assert.equal(text.includes('Buy now!'), false);
  assert.equal(text.includes('alert(1)'), false);
  assert.equal(text.includes('Copyright 2026'), false);
  assert.match(text, /Featherlite Liberate/);
});

test('extractRedditImages and extractHtmlImages extract safe unescaped images and skip icons/blocked hosts', async () => {
  const redditImages = extractRedditImages([
    {
      data: {
        children: [
          {
            data: {
              title: 'New desk setup',
              media_metadata: {
                img1: {
                  status: 'valid',
                  s: { u: 'https://preview.redd.it/gallery1.jpg?width=1200&amp;format=pjpg' },
                },
                invalid: {
                  status: 'failed',
                  s: { u: 'https://preview.redd.it/bad.jpg' },
                },
              },
              url_overridden_by_dest: 'https://i.redd.it/direct.png',
              preview: {
                images: [
                  { source: { url: 'https://preview.redd.it/prev.jpg?auto=webp&amp;s=abc' } },
                ],
              },
            },
          },
        ],
      },
    },
  ]);

  assert.equal(redditImages.length, 3);
  assert.equal(redditImages[0].url, 'https://preview.redd.it/gallery1.jpg?width=1200&format=pjpg');
  assert.equal(redditImages[1].url, 'https://i.redd.it/direct.png');
  assert.equal(redditImages[2].url, 'https://preview.redd.it/prev.jpg?auto=webp&s=abc');

  const postImages = extractRedditImagesFromPostData({
    title: 'Blocked host',
    url: 'http://127.0.0.1/secret.png',
  });
  assert.deepEqual(postImages, []);

  const html = `
    <html>
      <head>
        <title>Bench Review</title>
        <meta property="og:image" content="https://cdn.example.com/hero.jpg" />
      </head>
      <body>
        <main>
          <p>Long detailed review text exceeding minimum extraction length so fetch succeeds cleanly with meaningful content.</p>
          <img src="/images/chart.png" alt="Thermals chart" />
          <img src="/images/favicon.png" alt="Icon" />
          <img src="/images/tiny.png" width="16" height="16" alt="Tiny" />
          <img src="http://localhost:8080/internal.png" alt="Blocked" />
        </main>
      </body>
    </html>
  `;

  const htmlImages = extractHtmlImages(html, 'https://example.com/review');
  assert.deepEqual(htmlImages, [
    { url: 'https://cdn.example.com/hero.jpg', alt: 'Bench Review' },
    { url: 'https://example.com/images/chart.png', alt: 'Thermals chart' },
  ]);

  const mockHtmlFetch: typeof fetch = async () =>
    new Response(html, {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });

  const fetched = await fetchAndExtractThreadFromUrl('https://example.com/review', {
    fetchFn: mockHtmlFetch,
    dnsLookup: PUBLIC_DNS,
  });
  assert.equal(fetched.images.length, 2);
  assert.equal(fetched.images[1].url, 'https://example.com/images/chart.png');
});

test('extractRedditVideos and extractHtmlVideos extract Reddit native, crosspost, archive, comment, and HTML videos safely', async () => {
  const redditPayload = [
    {
      data: {
        children: [
          {
            data: {
              title: 'Chair wobble test',
              is_video: true,
              secure_media: {
                reddit_video: {
                  fallback_url: 'https://v.redd.it/wobble1/DASH_720.mp4?source=fallback',
                  hls_url: 'https://v.redd.it/wobble1/HLSPlaylist.m3u8',
                  width: 1280,
                  height: 720,
                  duration: 24,
                  is_gif: false,
                },
              },
              media: {
                reddit_video: {
                  fallback_url: 'https://v.redd.it/wobble1/DASH_720.mp4',
                },
              },
              preview: {
                images: [
                  {
                    source: {
                      url: 'https://external-preview.redd.it/poster1.jpg?auto=webp&amp;s=123',
                    },
                  },
                ],
              },
              media_metadata: {
                anim1: {
                  status: 'valid',
                  e: 'AnimatedImage',
                  s: {
                    u: 'https://preview.redd.it/anim1.gif?s=1',
                    mp4: 'https://preview.redd.it/anim1.mp4?s=1&amp;v=1',
                    x: 640,
                    y: 360,
                  },
                },
              },
              crosspost_parent_list: [
                {
                  title: 'Original teardown',
                  url_overridden_by_dest: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
                },
              ],
            },
          },
        ],
      },
    },
    {
      data: {
        children: [
          {
            kind: 't1',
            data: {
              author: 'fixer_pro',
              score: 51,
              body: 'Here is the repair clip: https://streamable.com/fix123 and blocked http://127.0.0.1/evil.mp4',
            },
          },
        ],
      },
    },
  ];

  const redditVideos = extractRedditVideos(redditPayload);
  assert.equal(redditVideos.length, 4);
  assert.equal(redditVideos[0].url, 'https://v.redd.it/wobble1/DASH_720.mp4?source=fallback');
  assert.equal(redditVideos[0].kind, 'direct');
  assert.equal(redditVideos[0].durationSec, 24);
  assert.equal(redditVideos[0].posterUrl, 'https://external-preview.redd.it/poster1.jpg?auto=webp&s=123');
  assert.equal(redditVideos[1].url, 'https://preview.redd.it/anim1.mp4?s=1&v=1');
  assert.equal(redditVideos[1].isGif, true);
  assert.equal(redditVideos[2].embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');
  assert.equal(redditVideos[3].embedUrl, 'https://streamable.com/e/fix123');
  assert.match(redditVideos[3].title, /u\/fixer_pro/);

  const blockedVideos = extractRedditVideosFromPostData({
    title: 'SSRF attempt',
    secure_media: {
      reddit_video: {
        fallback_url: 'http://169.254.169.254/latest/meta-data.mp4',
      },
    },
  });
  assert.deepEqual(blockedVideos, []);

  const html = `
    <html>
      <head>
        <title>Keyboard Sound Test</title>
        <meta property="og:image" content="https://cdn.example.com/kb-poster.jpg" />
        <meta property="og:video" content="https://cdn.example.com/sound-test.mp4" />
        <script type="application/ld+json">
          {"@context":"https://schema.org","@type":"VideoObject","name":"Typing Demo","contentUrl":"https://cdn.example.com/typing.webm","duration":"PT1M15S"}
        </script>
      </head>
      <body>
        <main>
          <p>Long detailed review text exceeding minimum extraction length so HTML video extraction runs cleanly.</p>
          <video poster="/posters/local.jpg">
            <source src="/media/close-up.mp4" type="video/mp4" />
          </video>
          <iframe src="https://player.vimeo.com/video/98765432" title="Vimeo test"></iframe>
          <iframe src="https://ads.example.com/tracker.html" title="Ad frame"></iframe>
          <video src="http://localhost:9000/private.mp4"></video>
        </main>
      </body>
    </html>
  `;

  const htmlVideos = extractHtmlVideos(html, 'https://example.com/review');
  assert.equal(htmlVideos.length, 4);
  assert.equal(htmlVideos[0].url, 'https://cdn.example.com/sound-test.mp4');
  assert.equal(htmlVideos[0].posterUrl, 'https://cdn.example.com/kb-poster.jpg');
  assert.equal(htmlVideos[1].url, 'https://cdn.example.com/typing.webm');
  assert.equal(htmlVideos[1].durationSec, 75);
  assert.equal(htmlVideos[2].url, 'https://example.com/media/close-up.mp4');
  assert.equal(htmlVideos[2].posterUrl, 'https://example.com/posters/local.jpg');
  assert.equal(htmlVideos[3].embedUrl, 'https://player.vimeo.com/video/98765432');

  const fetched = await fetchAndExtractThreadFromUrl('https://example.com/review', {
    fetchFn: async () =>
      new Response(html, {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    dnsLookup: PUBLIC_DNS,
  });
  assert.equal(fetched.videos.length, 4);
  assert.equal(redditVideos[0].hlsUrl, 'https://v.redd.it/wobble1/HLSPlaylist.m3u8');

  const mpdWithAudio = `<?xml version="1.0" encoding="UTF-8"?>
    <MPD xmlns="urn:mpeg:dash:schema:mpd:2011">
      <Period>
        <AdaptationSet contentType="video"><Representation bandwidth="1000000"><BaseURL>DASH_720.mp4</BaseURL></Representation></AdaptationSet>
        <AdaptationSet contentType="audio" mimeType="audio/mp4">
          <Representation bandwidth="64000"><BaseURL>DASH_AUDIO_64.mp4</BaseURL></Representation>
          <Representation bandwidth="128000"><BaseURL>DASH_AUDIO_128.mp4</BaseURL></Representation>
        </AdaptationSet>
      </Period>
    </MPD>`;
  const parsedMpd = extractAudioUrlFromDashMpd(mpdWithAudio, 'https://v.redd.it/wobble1/DASHPlaylist.mpd');
  assert.deepEqual(parsedMpd, {
    hasAudio: true,
    audioUrl: 'https://v.redd.it/wobble1/DASH_AUDIO_128.mp4',
  });

  const mpdSilent = `<?xml version="1.0" encoding="UTF-8"?>
    <MPD xmlns="urn:mpeg:dash:schema:mpd:2011">
      <Period>
        <AdaptationSet contentType="video"><Representation bandwidth="1000000"><BaseURL>DASH_720.mp4</BaseURL></Representation></AdaptationSet>
      </Period>
    </MPD>`;
  assert.deepEqual(
    extractAudioUrlFromDashMpd(mpdSilent, 'https://v.redd.it/silent1/DASHPlaylist.mpd'),
    { hasAudio: false, audioUrl: null },
  );

  // When MPD fails (404), HEAD probe resolves DASH_audio.mp4 cleanly
  const resolvedViaHead = await resolveRedditVideoAudioUrls(
    [
      {
        url: 'https://v.redd.it/clip77/DASH_720.mp4?source=fallback',
        title: 'Clip 77',
        kind: 'direct',
        hlsUrl: 'https://v.redd.it/clip77/HLSPlaylist.m3u8',
        sourceHost: 'v.redd.it',
      },
    ],
    async (input, init) => {
      const url = String(input);
      if (init?.method === 'HEAD' && url.endsWith('/DASH_audio.mp4')) {
        return new Response(null, { status: 200 });
      }
      return new Response(null, { status: 404 });
    },
  );
  assert.equal(resolvedViaHead[0].hasAudio, true);
  assert.equal(resolvedViaHead[0].audioUrl, 'https://v.redd.it/clip77/DASH_audio.mp4');
});

test('RateLimiter enforces 8 summaries/hr, 30 asks/hr, 24 prefetches/hr, and global DAILY_LIMIT', () => {
  const limiter = new RateLimiter(10);
  const t0 = Date.UTC(2026, 11, 8, 10, 0, 0);

  for (let i = 0; i < 8; i += 1) {
    assert.equal(limiter.checkSummary('1.2.3.4', t0 + i * 1000).allowed, true);
  }
  const ninthSummary = limiter.checkSummary('1.2.3.4', t0 + 9000);
  assert.equal(ninthSummary.allowed, false);
  assert.equal(ninthSummary.message, "You've reached the hourly limit. Try again later.");

  // Different IP can still ask until global daily limit (10) is hit (2 left)
  assert.equal(limiter.checkAsk('5.6.7.8', t0 + 10000).allowed, true);
  assert.equal(limiter.checkAsk('5.6.7.8', t0 + 11000).allowed, true);
  const hitDaily = limiter.checkAsk('5.6.7.8', t0 + 12000);
  assert.equal(hitDaily.allowed, false);
  assert.equal(hitDaily.message, 'Daily limit reached. Try again tomorrow.');

  const prefetchLimiter = new RateLimiter(100);
  for (let i = 0; i < LINK_PREFETCHES_PER_HOUR; i += 1) {
    assert.equal(prefetchLimiter.checkPrefetch('9.9.9.9', t0 + i * 10).allowed, true);
  }
  const overPrefetch = prefetchLimiter.checkPrefetch('9.9.9.9', t0 + 5000);
  assert.equal(overPrefetch.allowed, false);
  assert.equal(overPrefetch.reason, 'hourly');
});

test('Server AI caller falls back Gemini -> NVIDIA and NVIDIA -> Gemini, and reports missing keys', async () => {
  const emptyConfig: ServerAiConfig = {
    geminiApiKey: '',
    geminiModel: 'gemini-4-hydrogen',
    nvidiaApiKey: '',
    nvidiaModel: 'meta/llama-3.1-70b-instruct',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
  };

  const unconfigured = createServerModelCaller({ config: emptyConfig });
  await assert.rejects(
    () => unconfigured({ systemPrompt: 's', messages: [{ role: 'user', content: 'hi' }] }),
    /This app isn't configured yet\. The owner needs to set the API keys on the server\./,
  );

  const bothConfig: ServerAiConfig = {
    ...emptyConfig,
    geminiApiKey: 'gem-secret',
    nvidiaApiKey: 'nv-secret',
  };

  // Gemini 429 -> NVIDIA succeeds
  const caller1 = createServerModelCaller({
    config: bothConfig,
    geminiCaller: async () => {
      throw new AiServiceError('Rate limit reached. Wait a minute and try again.', {
        statusCode: 429,
        isFallbackEligible: true,
        isRateLimit: true,
      });
    },
    nvidiaCaller: async () => 'nvidia-ok',
  });
  const res1 = await caller1({ systemPrompt: 's', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(res1.provider, 'NVIDIA');
  assert.equal(res1.text, 'nvidia-ok');

  // Reverse: NVIDIA fails -> Gemini succeeds
  const caller2 = createServerModelCaller({
    config: bothConfig,
    autoPrimary: 'NVIDIA',
    nvidiaCaller: async () => {
      throw new AiServiceError('Unavailable', { statusCode: 503, isFallbackEligible: true });
    },
    geminiCaller: async () => 'gemini-ok',
  });
  const res2 = await caller2({ systemPrompt: 's', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(res2.provider, 'Gemini');
  assert.equal(res2.text, 'gemini-ok');

  // Both fail -> combined error
  const callerBothFail = createServerModelCaller({
    config: bothConfig,
    geminiCaller: async () => {
      throw new AiServiceError('429', { statusCode: 429, isFallbackEligible: true });
    },
    nvidiaCaller: async () => {
      throw new AiServiceError('503', { statusCode: 503, isFallbackEligible: true });
    },
  });
  await assert.rejects(
    () => callerBothFail({ systemPrompt: 's', messages: [{ role: 'user', content: 'hi' }] }),
    /Both providers are unavailable right now\. Wait a minute and try again\./,
  );
});

test('readServerAiConfig normalizes deprecated models and NVIDIA base URLs, and callers recover on 404/410', async () => {
  const normalized = readServerAiConfig({
    GEMINI_API_KEY: 'gem',
    GEMINI_MODEL: 'models/gemini-2.5-flash',
    NVIDIA_API_KEY: 'nv',
    NVIDIA_MODEL: 'meta/llama-3.1-70b-instruct',
    NVIDIA_BASE_URL: 'https://integrate.api.nvidia.com',
  });
  assert.equal(normalized.geminiModel, DEFAULT_GEMINI_MODEL);
  assert.equal(normalized.nvidiaModel, DEFAULT_NVIDIA_MODEL);
  assert.equal(normalized.nvidiaBaseUrl, 'https://integrate.api.nvidia.com/v1');

  const seenGeminiModels: string[] = [];
  const geminiCaller = createGeminiCaller(async (model) => {
    seenGeminiModels.push(model);
    if (model !== DEFAULT_GEMINI_MODEL) {
      const err = new Error('models/old-model is no longer available') as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    return '{"ok":true}';
  });
  const gemText = await geminiCaller(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }] },
    {
      ...normalized,
      geminiModel: 'gemini-custom-retired',
    },
  );
  assert.equal(gemText, '{"ok":true}');
  assert.deepEqual(seenGeminiModels, ['gemini-custom-retired', DEFAULT_GEMINI_MODEL]);

  const seenNvidiaRequests: Array<{ url: string; model: string }> = [];
  const nvidiaCaller = createNvidiaCaller(async (input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { model: string };
    seenNvidiaRequests.push({ url: String(input), model: body.model });
    if (body.model !== DEFAULT_NVIDIA_MODEL) {
      return new Response('Gone', { status: 410 });
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });
  const nvText = await nvidiaCaller(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }] },
    {
      ...normalized,
      nvidiaModel: 'meta/llama-custom-retired',
      nvidiaBaseUrl: 'https://integrate.api.nvidia.com',
    },
  );
  assert.equal(nvText, '{"ok":true}');
  assert.deepEqual(seenNvidiaRequests, [
    {
      url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      model: 'meta/llama-custom-retired',
    },
    {
      url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      model: DEFAULT_NVIDIA_MODEL,
    },
  ]);
});

test('summarizeThreadServer runs quote and mention checks on server and retries malformed JSON once', async () => {
  const cfg: ServerAiConfig = {
    geminiApiKey: 'k',
    geminiModel: 'gemini-4-hydrogen',
    nvidiaApiKey: '',
    nvidiaModel: 'meta/llama-3.1-70b-instruct',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
  };

  let calls = 0;
  const res = await summarizeThreadServer({
    sourceText: 'Everyone loves Featherlite Liberate. "Mesh breathes better in summer."',
    options: { length: 'Normal', language: 'English', focus: '' },
    config: cfg,
    geminiCaller: async () => {
      calls += 1;
      if (calls === 1) return 'bad json';
      return JSON.stringify({
        title: 'Chair Thread',
        tldr: 'People like mesh chairs.',
        thread_type: 'recommendations',
        agreement_level: 85,
        agreement: ['Mesh breathes better'],
        disagreements: [],
        best_answer: null,
        mentioned_items: [
          { name: 'Featherlite Liberate', sentiment: 'positive', note: 'Great mesh' },
          { name: 'Hallucinated Brand', sentiment: 'negative', note: 'Not in thread' },
        ],
        key_quotes: ['Mesh breathes better in summer.', 'Fake quote not in source'],
        caveats: [],
      });
    },
  });

  assert.equal(calls, 2);
  assert.equal(res.summary.key_quotes.length, 1);
  assert.equal(res.summary.mentioned_items.length, 1);
  assert.equal(res.summary.mentioned_items[0].count, 1);

  const askRes = await askFollowUpServer({
    sourceText: 'Only chairs were discussed.',
    question: 'What monitor was picked?',
    history: [],
    language: 'English',
    config: cfg,
    geminiCaller: async () => "The thread doesn't say.",
  });
  assert.equal(askRes.answer, "The thread doesn't say.");
});

test('Express app rejects cross-origin API requests with 403 and unconfigured server with 503', async () => {
  const prevGem = process.env.GEMINI_API_KEY;
  const prevGroq = process.env.GROQ_API_KEY;
  const prevNv = process.env.NVIDIA_API_KEY;
  const prevOr = process.env.OPENROUTER_API_KEY;
  const prevTavily = process.env.TAVILY_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.NVIDIA_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.TAVILY_API_KEY;

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    // Cross-origin blocked
    const corsRes = await fetch(`${base}/api/summarize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-site.example',
      },
      body: JSON.stringify({ mode: 'text', input: 'hello' }),
    });
    assert.equal(corsRes.status, 403);
    assert.equal(corsRes.headers.get('access-control-allow-origin'), null);

    // Same-origin unconfigured keys -> friendly 503
    const sameOriginRes = await fetch(`${base}/api/summarize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({ mode: 'text', input: 'hello world thread' }),
    });
    assert.equal(sameOriginRes.status, 503);
    const data = (await sameOriginRes.json()) as { error: string };
    assert.match(data.error, /owner needs to set the API keys on the server/i);

    // /api/prefetch rejects invalid or empty URLs cleanly
    const prefetchEmpty = await fetch(`${base}/api/prefetch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({ url: 'javascript:alert(1)' }),
    });
    assert.equal(prefetchEmpty.status, 400);

    // /api/fetch-link rejects private SSRF URLs cleanly with diagnostic route/step metadata
    const fetchLinkBlocked = await fetch(`${base}/api/fetch-link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({
        url: 'http://127.0.0.1/latest/meta-data',
      }),
    });
    assert.equal(fetchLinkBlocked.status, 400);
    const fetchLinkBlockedJson = (await fetchLinkBlocked.json()) as {
      error?: string;
      route?: string;
      step?: string;
    };
    assert.equal(fetchLinkBlockedJson.route, 'generic');
    assert.equal(fetchLinkBlockedJson.step, 'classify');
    assert.ok(fetchLinkBlockedJson.error);

    // /api/search rejects cross-origin, empty queries, and unconfigured keys
    const searchCors = await fetch(`${base}/api/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-site.example',
      },
      body: JSON.stringify({ query: 'ergonomic chairs' }),
    });
    assert.equal(searchCors.status, 403);

    const searchEmpty = await fetch(`${base}/api/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({ query: '   ' }),
    });
    assert.equal(searchEmpty.status, 400);

    const searchNoKeys = await fetch(`${base}/api/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({ query: 'best desk chairs' }),
    });
    assert.equal(searchNoKeys.status, 503);
  } finally {
    server.close();
    if (prevGem !== undefined) process.env.GEMINI_API_KEY = prevGem;
    if (prevGroq !== undefined) process.env.GROQ_API_KEY = prevGroq;
    if (prevNv !== undefined) process.env.NVIDIA_API_KEY = prevNv;
    if (prevOr !== undefined) process.env.OPENROUTER_API_KEY = prevOr;
    if (prevTavily !== undefined) process.env.TAVILY_API_KEY = prevTavily;
  }
});

test('RateLimiter.checkSearch enforces per-IP hourly and global daily caps', () => {
  assert.equal(SEARCHES_PER_HOUR, 10);
  const hourlyLimiter = new RateLimiter(200);
  const now = 1_700_000_000_000;
  for (let i = 0; i < SEARCHES_PER_HOUR; i++) {
    assert.equal(hourlyLimiter.checkSearch('1.2.3.4', now + i * 10).allowed, true);
  }
  const perIpBlocked = hourlyLimiter.checkSearch('1.2.3.4', now + 5000);
  assert.equal(perIpBlocked.allowed, false);
  assert.equal(perIpBlocked.reason, 'hourly');
  assert.equal(hourlyLimiter.checkSearch('5.6.7.8', now + 6000).allowed, true);

  const dailyLimiter = new RateLimiter(2);
  assert.equal(dailyLimiter.checkSearch('1.1.1.1', now).allowed, true);
  assert.equal(dailyLimiter.checkSearch('2.2.2.2', now + 10).allowed, true);
  const dailyBlocked = dailyLimiter.checkSearch('3.3.3.3', now + 20);
  assert.equal(dailyBlocked.allowed, false);
  assert.equal(dailyBlocked.reason, 'daily');
});

test('webSearchServer merges grounded URLs, replaces ungrounded/unsafe links with Google Search, and falls back to NVIDIA', async () => {
  const cfg: ServerAiConfig = {
    geminiApiKey: 'test-gemini',
    geminiModel: DEFAULT_GEMINI_MODEL,
    nvidiaApiKey: 'test-nvidia',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
  };

  const groundedRes = await webSearchServer({
    query: 'ergonomic chair reddit',
    scope: 'discussions',
    timeRange: 'month',
    config: cfg,
    groundedSearchFn: async () => ({
      text: JSON.stringify({
        overview: 'Mesh office chairs outperform gaming chairs for posture.',
        key_facts: ['Adjustable lumbar matters', 'Used Steelcase holds value'],
        results: [
          {
            title: 'Best ergonomic chairs under $300',
            url: 'https://www.reddit.com/r/ergonomics/comments/abc/chairs/',
            display_source: 'reddit.com',
            snippet: 'Community recommends refurbished Steelcase and mesh backs.',
          },
          {
            title: 'Suspicious ungrounded item',
            url: 'javascript:alert(1)',
            display_source: 'unknownsite.example',
            snippet: 'Should fall back safely to Google Search.',
          },
        ],
        people_also_ask: [
          { question: 'Are mesh chairs cooler?', answer: 'Yes, mesh breathes better.' },
        ],
        related_queries: ['steelcase leap refurbished'],
      }),
      chunks: [
        {
          web: {
            uri: 'https://www.reddit.com/r/ergonomics/comments/abc/chairs/',
            title: 'Best ergonomic chairs under $300 - Reddit',
          },
        },
        {
          web: {
            uri: 'javascript:alert(2)',
            title: 'Malicious chunk ignored',
          },
        },
      ],
      supports: [],
      webSearchQueries: ['ergonomic chair reddit'],
    }),
  });

  assert.equal(groundedRes.provider, 'Gemini');
  assert.equal(groundedRes.grounded, true);
  assert.equal(groundedRes.sources.length, 1);
  assert.equal(groundedRes.results[0].isDirect, true);
  assert.equal(groundedRes.results[0].isDiscussion, true);
  assert.equal(
    groundedRes.results[0].url,
    'https://www.reddit.com/r/ergonomics/comments/abc/chairs/',
  );
  assert.equal(groundedRes.results[1].isDirect, false);
  assert.ok(groundedRes.results[1].url.startsWith('https://www.google.com/search?q='));

  // NVIDIA fallback when Gemini fails
  const fallbackRes = await webSearchServer({
    query: 'vite 8 release',
    config: cfg,
    groundedSearchFn: async () => {
      throw new Error('503 service unavailable');
    },
    nvidiaCaller: async () =>
      JSON.stringify({
        overview: 'Vite 8 focuses on build speed.',
        key_facts: ['Fast bundler'],
        results: [
          {
            title: 'Vite 8 announcement',
            url: 'https://hallucinated.example/vite-8',
            display_source: 'vite.dev',
            snippet: 'Summary of release notes.',
          },
        ],
        people_also_ask: [],
        related_queries: ['vite 8 migration guide'],
      }),
  });

  assert.equal(fallbackRes.provider, 'NVIDIA');
  assert.equal(fallbackRes.grounded, false);
  assert.equal(fallbackRes.results[0].isDirect, false);
  assert.ok(fallbackRes.results[0].url.startsWith('https://www.google.com/search?q='));
});

test('readServerAiConfig and createNvidiaCaller recover when NVIDIA_BASE_URL contains a model slug or swapped URL', async () => {
  const modelInBaseUrl = readServerAiConfig({
    NVIDIA_API_KEY: 'nv-key',
    NVIDIA_BASE_URL: 'nvidia/nemotron-3-ultra-550b-a55b',
    NVIDIA_MODEL: '',
  });
  assert.equal(modelInBaseUrl.nvidiaBaseUrl, 'https://integrate.api.nvidia.com/v1');
  assert.equal(modelInBaseUrl.nvidiaModel, 'nvidia/nemotron-3-ultra-550b-a55b');

  const swapped = readServerAiConfig({
    NVIDIA_API_KEY: 'nv-key',
    NVIDIA_BASE_URL: 'nvidia/nemotron-3-ultra-550b-a55b',
    NVIDIA_MODEL: 'https://integrate.api.nvidia.com/v1/chat/completions',
  });
  assert.equal(swapped.nvidiaBaseUrl, 'https://integrate.api.nvidia.com/v1');
  assert.equal(swapped.nvidiaModel, 'nvidia/nemotron-3-ultra-550b-a55b');

  const bareHost = readServerAiConfig({
    NVIDIA_API_KEY: 'nv-key',
    NVIDIA_BASE_URL: 'integrate.api.nvidia.com',
  });
  assert.equal(bareHost.nvidiaBaseUrl, 'https://integrate.api.nvidia.com/v1');

  const unsafeScheme = readServerAiConfig({
    NVIDIA_API_KEY: 'nv-key',
    NVIDIA_BASE_URL: 'javascript:alert(1)',
    NVIDIA_MODEL: 'https://integrate.api.nvidia.com/v1',
  });
  assert.equal(unsafeScheme.nvidiaBaseUrl, 'https://integrate.api.nvidia.com/v1');
  assert.equal(unsafeScheme.nvidiaModel, DEFAULT_NVIDIA_MODEL);

  const requested: Array<{ url: string; model: string }> = [];
  const caller = createNvidiaCaller(async (input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { model: string };
    requested.push({ url: String(input), model: body.model });
    if (body.model !== DEFAULT_NVIDIA_MODEL) {
      return new Response('{"error":"Unknown model specified"}', { status: 400 });
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{"overview":"ok"}' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });

  const text = await caller(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }], jsonMode: true },
    {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
      nvidiaApiKey: 'nv-key',
      nvidiaBaseUrl: 'nvidia/nemotron-3-ultra-550b-a55b',
      nvidiaModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    },
  );
  assert.equal(text, '{"overview":"ok"}');
  assert.deepEqual(requested, [
    {
      url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      model: 'nvidia/nemotron-3-ultra-550b-a55b',
    },
    {
      url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      model: DEFAULT_NVIDIA_MODEL,
    },
  ]);
});

test('createNvidiaCaller retries DEFAULT_NVIDIA_MODEL on timeout and strips <think> blocks', async () => {
  const seenModels: string[] = [];
  const caller = createNvidiaCaller(async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { model: string };
    seenModels.push(body.model);
    if (body.model !== DEFAULT_NVIDIA_MODEL) {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: '<think>long reasoning chain</think>\n{"title":"Recovered"}',
            },
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });

  const text = await caller(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }], jsonMode: true },
    {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
      nvidiaApiKey: 'nv-key',
      nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
      nvidiaModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    },
  );
  assert.equal(text, '{"title":"Recovered"}');
  assert.deepEqual(seenModels, ['nvidia/nemotron-3-ultra-550b-a55b', DEFAULT_NVIDIA_MODEL]);
});

test('webSearchServer falls back to verified public web index results when AI providers time out', async () => {
  const cfg: ServerAiConfig = {
    geminiApiKey: '',
    geminiModel: DEFAULT_GEMINI_MODEL,
    nvidiaApiKey: 'nv-key',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
  };

  const mockPublicFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.startsWith('https://en.wikipedia.org/')) {
      return new Response(
        JSON.stringify({
          query: {
            search: [
              {
                title: 'Ergonomic chair',
                snippet: '<span class="searchmatch">Ergonomic</span> chairs support posture.',
                timestamp: '2026-05-01T00:00:00Z',
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (url.startsWith('https://hn.algolia.com/')) {
      return new Response(
        JSON.stringify({
          hits: [
            {
              objectID: '12345',
              title: 'Ask HN: Best office chair?',
              url: null,
              points: 210,
              num_comments: 95,
              created_at: '2026-06-10T12:00:00Z',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response('Forbidden', { status: 403 });
  };

  const res = await webSearchServer({
    query: 'ergonomic chair',
    scope: 'discussions',
    config: cfg,
    nvidiaCaller: async () => {
      throw new AiServiceError('timeout', { statusCode: 503 });
    },
    publicFetchFn: mockPublicFetch,
  });

  assert.equal(res.provider, 'Web Index');
  assert.equal(res.grounded, true);
  assert.equal(res.results.length, 2);
  assert.equal(res.results[0].url, 'https://news.ycombinator.com/item?id=12345');
  assert.equal(res.results[0].isDirect, true);
  assert.equal(res.results[0].isDiscussion, true);
  assert.equal(res.results[1].url, 'https://en.wikipedia.org/wiki/Ergonomic_chair');
  assert.equal(res.results[1].snippet.includes('<span'), false);
});

test('readServerAiConfig reads TAVILY_API_KEY, normalizes OpenRouter base URL, and fixes swapped model/url', () => {
  const cfg = readServerAiConfig({
    TAVILY_API_KEY: 'tvly-test-key',
    OPENROUTER_API_KEY: 'or-key',
    OPENROUTER_BASE_URL: 'https://openrouter.ai',
  });
  assert.equal(cfg.tavilyApiKey, 'tvly-test-key');
  assert.equal(cfg.openrouterApiKey, 'or-key');
  assert.equal(cfg.openrouterBaseUrl, DEFAULT_OPENROUTER_BASE_URL);
  assert.equal(cfg.openrouterModel, DEFAULT_OPENROUTER_MODEL);
  assert.equal(hasAnySearchProvider(cfg), true);

  const swappedCfg = readServerAiConfig({
    OPENROUTER_API_KEY: 'or-key',
    OPENROUTER_BASE_URL: 'anthropic/claude-3.5-sonnet',
    OPENROUTER_MODEL: 'https://openrouter.ai/api',
  });
  assert.equal(swappedCfg.openrouterBaseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(swappedCfg.openrouterModel, 'anthropic/claude-3.5-sonnet');

  const tavilyOnlyCfg = readServerAiConfig({
    TAVILY_API_KEY: 'tvly-only-key',
  });
  assert.equal(hasAnySearchProvider(tavilyOnlyCfg), true);

  const emptyCfg = readServerAiConfig({});
  assert.equal(hasAnySearchProvider(emptyCfg), false);
});

test('fetchTavilySearch calls Tavily with Bearer auth, max 5 results, Reddit domain filter for discussions, and monthly limit detection', async () => {
  const calls: Array<{ url: string; auth: string | null; body: Record<string, unknown> }> = [];
  const mockFetch: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(input),
      auth: headers.get('authorization'),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    });
    return new Response(
      JSON.stringify({
        results: [
          {
            title: 'Best refurbished ThinkPad T14 guide',
            url: 'https://www.reddit.com/r/thinkpad/comments/abc123/best_t14/',
            content: 'Community recommends the Ryzen T14 Gen 2 around 26000 with 16 GB RAM and matte IPS display.',
            published_date: '2026-06-15T09:30:00Z',
          },
          {
            title: 'Unsafe script result',
            url: 'javascript:alert(1)',
            content: 'Should be ignored',
          },
          { title: 'Result 2', url: 'https://www.reddit.com/r/laptops/comments/2/', content: 'Body 2' },
          { title: 'Result 3', url: 'https://www.reddit.com/r/laptops/comments/3/', content: 'Body 3' },
          { title: 'Result 4', url: 'https://www.reddit.com/r/laptops/comments/4/', content: 'Body 4' },
          { title: 'Result 5', url: 'https://www.reddit.com/r/laptops/comments/5/', content: 'Body 5' },
          { title: 'Result 6 (capped)', url: 'https://www.reddit.com/r/laptops/comments/6/', content: 'Body 6' },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const baseConfig: ServerAiConfig = {
    geminiApiKey: '',
    geminiModel: DEFAULT_GEMINI_MODEL,
    nvidiaApiKey: '',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
    tavilyApiKey: 'tvly-secret-123',
  };

  const out = await fetchTavilySearch(
    {
      query: 'refurbished thinkpad t14',
      scope: 'discussions',
      timeRange: 'week',
      config: baseConfig,
    },
    mockFetch,
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, TAVILY_SEARCH_ENDPOINT);
  assert.equal(calls[0].auth, 'Bearer tvly-secret-123');
  assert.equal(calls[0].body.max_results, 5);
  assert.equal(calls[0].body.time_range, 'week');
  assert.deepEqual(calls[0].body.include_domains, ['reddit.com']);

  assert.equal(out.items.length, 5);
  assert.equal(out.items[0].url, 'https://www.reddit.com/r/thinkpad/comments/abc123/best_t14/');
  assert.equal(out.items[0].isDiscussion, true);
  assert.equal(out.items[0].publishedHint, '2026-06-15');
  assert.ok(out.items[0].snippet.includes('Ryzen T14 Gen 2'));
  assert.ok(out.items[0].content.includes('matte IPS display'));

  // General web search omits Reddit domain filter
  await fetchTavilySearch(
    {
      query: 'best budget laptop',
      scope: 'all',
      timeRange: 'any',
      config: baseConfig,
    },
    mockFetch,
  );
  assert.equal(calls[1].body.include_domains, undefined);

  // HTTP 432 maps to exact monthly limit message
  await assert.rejects(
    () =>
      fetchTavilySearch(
        { query: 'laptop', scope: 'all', timeRange: 'any', config: baseConfig },
        async () =>
          new Response(
            JSON.stringify({ detail: { error: "This request exceeds your plan's set usage limit." } }),
            { status: 432, headers: { 'content-type': 'application/json' } },
          ),
      ),
    (err: unknown) =>
      err instanceof AiServiceError &&
      err.isMonthlyLimit === true &&
      err.code === 'SEARCH_MONTHLY_LIMIT' &&
      err.message === SEARCH_MONTHLY_LIMIT_MESSAGE,
  );
});

test('webSearchServer uses Tavily first, returns empty results cleanly, surfaces monthly limits, and falls back to OpenRouter on transient failure', async () => {
  const tavilyCfg: ServerAiConfig = {
    geminiApiKey: '',
    geminiModel: DEFAULT_GEMINI_MODEL,
    nvidiaApiKey: '',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
    tavilyApiKey: 'tvly-key',
    openrouterApiKey: 'or-key',
    openrouterModel: DEFAULT_OPENROUTER_MODEL,
    openrouterBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
  };

  let openrouterCalled = false;
  const tavilyRes = await webSearchServer({
    query: 'best budget laptop',
    scope: 'discussions',
    config: { ...tavilyCfg, openrouterApiKey: '' },
    tavilySearchFn: async () => ({
      searchQueryUsed: 'best budget laptop',
      items: [
        {
          title: 'Budget Laptop Picks 2026',
          url: 'https://www.reddit.com/r/SuggestALaptop/comments/xyz/budget/',
          snippet: 'Top refurbished ThinkPad T14 under ₹35k.',
          content: 'Full extracted thread content comparing ThinkPad T14 and Latitude 5420.',
          domain: 'reddit.com',
          displayPath: 'reddit.com › r › SuggestALaptop',
          publishedHint: '2026-06-15',
          isDiscussion: true,
        },
      ],
    }),
    openrouterSearchFn: async () => {
      openrouterCalled = true;
      throw new Error('should not be called');
    },
  });

  assert.equal(tavilyRes.provider, 'Tavily');
  assert.equal(tavilyRes.grounded, true);
  assert.equal(tavilyRes.results.length, 1);
  assert.equal(tavilyRes.results[0].url, 'https://www.reddit.com/r/SuggestALaptop/comments/xyz/budget/');
  assert.equal(tavilyRes.results[0].content, 'Full extracted thread content comparing ThinkPad T14 and Latitude 5420.');
  assert.equal(tavilyRes.results[0].isDirect, true);
  assert.equal(openrouterCalled, false);

  // Empty Tavily result returns 0 results cleanly
  const emptyRes = await webSearchServer({
    query: 'zzzz-unmatched-query',
    scope: 'all',
    config: { ...tavilyCfg, openrouterApiKey: '' },
    tavilySearchFn: async () => ({ searchQueryUsed: 'zzzz-unmatched-query', items: [] }),
  });
  assert.equal(emptyRes.provider, 'Tavily');
  assert.equal(emptyRes.results.length, 0);

  // Monthly limit error is surfaced directly (never hidden behind fallback)
  await assert.rejects(
    () =>
      webSearchServer({
        query: 'best budget laptop',
        scope: 'all',
        config: tavilyCfg,
        tavilySearchFn: async () => {
          throw new AiServiceError(SEARCH_MONTHLY_LIMIT_MESSAGE, {
            statusCode: 429,
            isFallbackEligible: false,
            isRateLimit: true,
            isMonthlyLimit: true,
            code: 'SEARCH_MONTHLY_LIMIT',
          });
        },
      }),
    (err: unknown) => err instanceof AiServiceError && err.message === SEARCH_MONTHLY_LIMIT_MESSAGE,
  );

  // Transient Tavily error with no fallback returns friendly no-results message
  await assert.rejects(
    () =>
      webSearchServer({
        query: 'best budget laptop',
        scope: 'all',
        config: { ...tavilyCfg, openrouterApiKey: '' },
        tavilySearchFn: async () => {
          throw new AiServiceError('Tavily HTTP 503', { statusCode: 503, isFallbackEligible: true });
        },
      }),
    (err: unknown) => err instanceof AiServiceError && err.message === SEARCH_NO_RESULTS_MESSAGE,
  );

  // Transient Tavily + Gemini failures fall back to OpenRouter web citations
  const fallbackRes = await webSearchServer({
    query: 'best budget laptop',
    scope: 'all',
    config: { ...tavilyCfg, geminiApiKey: 'gem-key' },
    tavilySearchFn: async () => {
      throw new AiServiceError('transient failure', {
        statusCode: 503,
        isFallbackEligible: true,
      });
    },
    groundedSearchFn: async () => {
      throw new AiServiceError('gemini down', {
        statusCode: 503,
        isFallbackEligible: true,
      });
    },
    openrouterSearchFn: async () => ({
      text: JSON.stringify({
        overview: 'Refurbished ThinkPad T14 is the consensus value pick.',
        keyFacts: ['Strong Linux support'],
        results: [
          {
            title: 'ThinkPad T14 Review',
            url: 'https://www.notebookcheck.net/t14-review',
            snippet: 'Solid keyboard and battery life.',
            sourceIndex: 0,
          },
        ],
        relatedQueries: ['thinkpad t14 vs l14'],
      }),
      chunks: [
        {
          web: {
            uri: 'https://www.notebookcheck.net/t14-review',
            title: 'ThinkPad T14 Review',
          },
        },
      ],
      supports: [],
      webSearchQueries: [],
    }),
  });

  assert.equal(fallbackRes.provider, 'OpenRouter');
  assert.equal(fallbackRes.grounded, true);
  assert.equal(fallbackRes.results[0].url, 'https://www.notebookcheck.net/t14-review');
  assert.equal(fallbackRes.results[0].isDirect, true);
});

test('createOpenRouterSearchCaller sends web plugin, retries without it on HTTP 402, extracts citations, and strips think tags', async () => {
  const seenBodies: Array<Record<string, unknown>> = [];
  const mockFetch: typeof fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    seenBodies.push(body);
    if (seenBodies.length === 1) {
      return new Response('Insufficient credits for web plugin', { status: 402 });
    }
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: '<think>internal reasoning</think>{"overview":"Ready"}',
              annotations: [
                {
                  type: 'url_citation',
                  url_citation: {
                    url: 'https://docs.example.org/guide',
                    title: 'Example Guide',
                  },
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };

  const caller = createOpenRouterSearchCaller(mockFetch, { timeoutMs: 5000 });
  const res = await caller('sys', 'user', {
    geminiApiKey: '',
    geminiModel: DEFAULT_GEMINI_MODEL,
    nvidiaApiKey: '',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
    openrouterApiKey: 'or-secret',
    openrouterBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
    openrouterModel: DEFAULT_OPENROUTER_MODEL,
  });

  assert.equal(seenBodies.length, 2);
  assert.ok(Array.isArray(seenBodies[0].plugins));
  assert.equal(seenBodies[1].plugins, undefined);
  assert.equal(res.text, '{"overview":"Ready"}');
  assert.equal(res.chunks.length, 1);
  assert.equal(res.chunks[0].web?.uri, 'https://docs.example.org/guide');
});

test('createServerModelCaller chains Gemini -> OpenRouter -> NVIDIA on fallback-eligible errors', async () => {
  const cfg: ServerAiConfig = {
    geminiApiKey: 'gem-key',
    geminiModel: DEFAULT_GEMINI_MODEL,
    openrouterApiKey: 'or-key',
    openrouterModel: DEFAULT_OPENROUTER_MODEL,
    openrouterBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
    nvidiaApiKey: 'nv-key',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
  };

  const order: string[] = [];
  const callToOpenRouter = createServerModelCaller({
    config: cfg,
    geminiCaller: async () => {
      order.push('Gemini');
      throw new AiServiceError('rate limited', { statusCode: 429, isFallbackEligible: true, isRateLimit: true });
    },
    openrouterCaller: async () => {
      order.push('OpenRouter');
      return '{"ok":true}';
    },
    nvidiaCaller: async () => {
      order.push('NVIDIA');
      return '{"ok":"nv"}';
    },
  });

  const first = await callToOpenRouter({
    systemPrompt: 'sys',
    messages: [{ role: 'user', content: 'hi' }],
    jsonMode: true,
  });
  assert.equal(first.provider, 'OpenRouter');
  assert.deepEqual(order, ['Gemini', 'OpenRouter']);

  const order2: string[] = [];
  const callToNvidia = createServerModelCaller({
    config: cfg,
    geminiCaller: async () => {
      order2.push('Gemini');
      throw new AiServiceError('down', { statusCode: 503, isFallbackEligible: true });
    },
    openrouterCaller: createOpenRouterCaller(async () => {
      order2.push('OpenRouter');
      return new Response('Upstream error', { status: 503 });
    }),
    nvidiaCaller: async () => {
      order2.push('NVIDIA');
      return '{"ok":"nv"}';
    },
  });

  const second = await callToNvidia({
    systemPrompt: 'sys',
    messages: [{ role: 'user', content: 'hi' }],
    jsonMode: true,
  });
  assert.equal(second.provider, 'NVIDIA');
  assert.deepEqual(order2, ['Gemini', 'OpenRouter', 'NVIDIA']);
});

test('createNvidiaCaller disables thinking on Nemotron, parses SSE streams, and falls back to fast non-reasoning backup model on timeouts', async () => {
  const seenBodies: Array<Record<string, unknown>> = [];
  const sseStream = [
    'data: {"choices":[{"delta":{"reasoning_content":"hidden thought"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"{\\"title\\":"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"\\"Fast OK\\"}"}}]}\n\n',
    'data: [DONE]\n\n',
  ].join('');

  const caller = createNvidiaCaller(async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    seenBodies.push(body);
    if (body.model === 'nvidia/nemotron-3-ultra-550b-a55b') {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    }
    if (body.model === DEFAULT_NVIDIA_MODEL) {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    }
    return new Response(sseStream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream; charset=utf-8' },
    });
  });

  const result = await caller(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }], jsonMode: true },
    {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
      nvidiaApiKey: 'nv-key',
      nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
      nvidiaModel: 'nvidia/nemotron-3-ultra-550b-a55b',
    },
  );

  assert.equal(result, '{"title":"Fast OK"}');
  assert.equal(seenBodies.length, 3);
  assert.equal(seenBodies[0].model, 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.deepEqual(seenBodies[0].chat_template_kwargs, { enable_thinking: false });
  assert.equal(seenBodies[0].stream, true);
  assert.equal(seenBodies[1].model, DEFAULT_NVIDIA_MODEL);
  assert.deepEqual(seenBodies[1].chat_template_kwargs, { enable_thinking: false });
  assert.equal(seenBodies[2].model, FAST_BACKUP_NVIDIA_MODEL);
  assert.equal(seenBodies[2].chat_template_kwargs, undefined);

  // Retries same model without chat_template_kwargs if rejected with HTTP 400
  const retryBodies: Array<Record<string, unknown>> = [];
  const retryCaller = createNvidiaCaller(async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    retryBodies.push(body);
    if (body.chat_template_kwargs) {
      return new Response('{"error":"Unrecognized field: chat_template_kwargs"}', { status: 400 });
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });

  const retryText = await retryCaller(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }], jsonMode: true },
    {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
      nvidiaApiKey: 'nv-key',
      nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
      nvidiaModel: DEFAULT_NVIDIA_MODEL,
    },
  );
  assert.equal(retryText, '{"ok":true}');
  assert.equal(retryBodies.length, 2);
  assert.equal(retryBodies[0].model, DEFAULT_NVIDIA_MODEL);
  assert.deepEqual(retryBodies[0].chat_template_kwargs, { enable_thinking: false });
  assert.equal(retryBodies[1].model, DEFAULT_NVIDIA_MODEL);
  assert.equal(retryBodies[1].chat_template_kwargs, undefined);
});

test('createGeminiCaller falls back to FALLBACK_GEMINI_MODEL on 429/503', async () => {
  const seen: string[] = [];
  const caller = createGeminiCaller(async (model) => {
    seen.push(model);
    if (model === DEFAULT_GEMINI_MODEL) {
      const err = new Error('RESOURCE_EXHAUSTED 429') as Error & { status?: number };
      err.status = 429;
      throw err;
    }
    return '{"recovered":"lite"}';
  });

  const out = await caller(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }] },
    {
      geminiApiKey: 'gem-key',
      geminiModel: DEFAULT_GEMINI_MODEL,
      nvidiaApiKey: '',
      nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
      nvidiaModel: DEFAULT_NVIDIA_MODEL,
    },
  );
  assert.equal(out, '{"recovered":"lite"}');
  assert.deepEqual(seen, [DEFAULT_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]);
});

test('createGroqCaller and readServerAiConfig handle Groq normalization, JSON mode, fallback, and priority ahead of OpenRouter/NVIDIA', async () => {
  const cfg = readServerAiConfig({
    GROQ_API_KEY: 'gsk-test',
    GROQ_BASE_URL: 'https://api.groq.com',
    GROQ_MODEL: 'llama-3.3-70b-versatile',
  });
  assert.equal(cfg.groqApiKey, 'gsk-test');
  assert.equal(cfg.groqBaseUrl, DEFAULT_GROQ_BASE_URL);
  assert.equal(cfg.groqModel, DEFAULT_GROQ_MODEL);

  const seen: Array<{ url: string; auth: string | null; body: Record<string, unknown> }> = [];
  const caller = createGroqCaller(async (input, init) => {
    const headers = new Headers(init?.headers);
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    seen.push({ url: String(input), auth: headers.get('authorization'), body });
    if (body.model === DEFAULT_GROQ_MODEL) {
      return new Response('rate limit', { status: 429 });
    }
    return new Response(
      'data: {"choices":[{"delta":{"content":"{\\"ok\\":\\"groq\\"}"}}]}\n\ndata: [DONE]\n\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } },
    );
  });

  const text = await caller(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }], jsonMode: true },
    cfg,
  );
  assert.equal(text, '{"ok":"groq"}');
  assert.equal(seen.length, 2);
  assert.equal(seen[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(seen[0].auth, 'Bearer gsk-test');
  assert.equal(seen[0].body.model, DEFAULT_GROQ_MODEL);
  assert.equal(seen[0].body.reasoning_effort, 'low');
  assert.deepEqual(seen[0].body.response_format, { type: 'json_object' });
  assert.equal(seen[1].body.model, BACKUP_GROQ_MODEL);

  // Server model chain prefers Groq before OpenRouter/NVIDIA
  const order: string[] = [];
  const chained = createServerModelCaller({
    config: {
      ...cfg,
      geminiApiKey: 'gem',
      openrouterApiKey: 'or',
      nvidiaApiKey: 'nv',
    },
    geminiCaller: async () => {
      order.push('Gemini');
      throw new AiServiceError('429', { statusCode: 429, isFallbackEligible: true, isRateLimit: true });
    },
    groqCaller: async () => {
      order.push('Groq');
      return '{"fast":true}';
    },
    openrouterCaller: async () => {
      order.push('OpenRouter');
      return '{}';
    },
    nvidiaCaller: async () => {
      order.push('NVIDIA');
      return '{}';
    },
  });
  const res = await chained({
    systemPrompt: 'sys',
    messages: [{ role: 'user', content: 'hi' }],
    jsonMode: true,
  });
  assert.equal(res.provider, 'Groq');
  assert.deepEqual(order, ['Gemini', 'Groq']);
});

test('createNvidiaCaller caches timed-out slow models in cooldown so follow-up summaries skip them immediately', async () => {
  clearNvidiaModelCooldowns();
  const seenModels: string[] = [];
  const caller = createNvidiaCaller(
    async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { model: string };
      seenModels.push(body.model);
      if (body.model === 'nvidia/nemotron-3-ultra-550b-a55b') {
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '{"fast":true}' } }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    },
    { enableCooldown: true },
  );

  const cfg: ServerAiConfig = {
    geminiApiKey: '',
    geminiModel: DEFAULT_GEMINI_MODEL,
    nvidiaApiKey: 'nv-key',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaModel: 'nvidia/nemotron-3-ultra-550b-a55b',
  };

  await caller({ systemPrompt: 's', messages: [{ role: 'user', content: '1' }] }, cfg);
  await caller({ systemPrompt: 's', messages: [{ role: 'user', content: '2' }] }, cfg);

  // First call tries ultra -> lightning; second call skips ultra straight to lightning
  assert.deepEqual(seenModels, [
    'nvidia/nemotron-3-ultra-550b-a55b',
    DEFAULT_NVIDIA_MODEL,
    DEFAULT_NVIDIA_MODEL,
  ]);
  clearNvidiaModelCooldowns();
});

test('summarizeThreadServer enforces non-English script check with rewrite retry, separate translation fallback, and English fallback note while preserving quotes/mentions', async () => {
  const sourceText =
    'Users love ThinkPad T14 keyboard quality. "ThinkPad T14 lasts all day on battery" said one reviewer. Also ThinkPad T14 stays cool.';
  const englishJson = JSON.stringify({
    title: 'Laptop Choice Thread',
    tldr: 'ThinkPad T14 is strongly preferred for keyboard quality and battery.',
    thread_type: 'recommendations',
    agreement_level: 82,
    agreement: ['ThinkPad T14 has a durable keyboard and solid battery life'],
    disagreements: [{ topic: 'Display', sides: ['FHD is fine', 'OLED drains faster'] }],
    best_answer: { summary: 'Buy ThinkPad T14.', why: 'Reliable thermal headroom.' },
    mentioned_items: [{ name: 'ThinkPad T14', sentiment: 'positive', note: 'Great battery' }],
    key_quotes: ['ThinkPad T14 lasts all day on battery'],
    caveats: ['Check RAM specs'],
  });
  const kannadaJson = JSON.stringify({
    title: 'ಲ್ಯಾಪ್‌ಟಾಪ್ ಆಯ್ಕೆ ಚರ್ಚೆ',
    tldr: 'ThinkPad T14 ಕೀಬೋರ್ಡ್ ಗುಣಮಟ್ಟ ಮತ್ತು ಬ್ಯಾಟರಿಗಾಗಿ ಹೆಚ್ಚು ಮೆಚ್ಚುಗೆ ಪಡೆದಿದೆ.',
    thread_type: 'recommendations',
    agreement_level: 82,
    agreement: ['ThinkPad T14 ಬಾಳಿಕೆ ಬರುವ ಕೀಬೋರ್ಡ್ ಮತ್ತು ಉತ್ತಮ ಬ್ಯಾಟರಿ ಹೊಂದಿದೆ'],
    disagreements: [{ topic: 'ಪರದೆ', sides: ['FHD ಸಾಕು', 'OLED ಹೆಚ್ಚು ಬ್ಯಾಟರಿ ಬಳಸುತ್ತದೆ'] }],
    best_answer: { summary: 'ThinkPad T14 ಖರೀದಿಸಿ.', why: 'ಉತ್ತಮ ತಂಪಾಗಿಸುವಿಕೆ.' },
    mentioned_items: [{ name: 'ThinkPad T14', sentiment: 'positive', note: 'ಉತ್ತಮ ಬ್ಯಾಟರಿ' }],
    key_quotes: ['ThinkPad T14 lasts all day on battery'],
    caveats: ['RAM ವಿವರ ಪರಿಶೀಲಿಸಿ'],
  });

  // 1) English response triggers rewrite retry -> succeeds in Kannada script
  const calls1: Array<{ systemPrompt: string; userMessages: string[] }> = [];
  const resRetrySuccess = await summarizeThreadServer({
    sourceText,
    options: { length: 'Normal', language: 'Kannada', focus: '' },
    config: {
      geminiApiKey: 'g',
      geminiModel: DEFAULT_GEMINI_MODEL,
      nvidiaApiKey: '',
      nvidiaBaseUrl: DEFAULT_NVIDIA_MODEL,
      nvidiaModel: DEFAULT_NVIDIA_MODEL,
    },
    geminiCaller: async (p) => {
      calls1.push({
        systemPrompt: p.systemPrompt,
        userMessages: p.messages.filter((m) => m.role === 'user').map((m) => m.content),
      });
      return calls1.length === 1 ? englishJson : kannadaJson;
    },
  });

  assert.equal(calls1.length, 2);
  assert.ok(calls1[0].systemPrompt.includes('Write every human-readable string in the JSON in Kannada'));
  assert.ok(calls1[0].userMessages[0].startsWith('Write every human-readable string in the JSON in Kannada'));
  assert.ok(calls1[1].userMessages[1].includes('Your last reply was not in Kannada. Rewrite ALL strings in Kannada using its own script.'));
  assert.equal(resRetrySuccess.summary.mentioned_items[0].name, 'ThinkPad T14');
  assert.equal(resRetrySuccess.summary.mentioned_items[0].count, 3);
  assert.deepEqual(resRetrySuccess.summary.key_quotes, ['ThinkPad T14 lasts all day on battery']);
  assert.equal(resRetrySuccess.summary.language_fallback_note, undefined);

  // 2) Both initial & rewrite retry stay English -> invokes separate translation call keeping quotes & names untranslated
  let callCount2 = 0;
  const resTranslationSuccess = await summarizeThreadServer({
    sourceText,
    options: { length: 'Normal', language: 'Hindi', focus: '' },
    config: {
      geminiApiKey: 'g',
      geminiModel: DEFAULT_GEMINI_MODEL,
      nvidiaApiKey: '',
      nvidiaBaseUrl: DEFAULT_NVIDIA_MODEL,
      nvidiaModel: DEFAULT_NVIDIA_MODEL,
    },
    geminiCaller: async () => {
      callCount2 += 1;
      if (callCount2 <= 2) return englishJson;
      return JSON.stringify({
        title: 'लैपटॉप चयन चर्चा',
        tldr: 'ThinkPad T14 को उसके कीबोर्ड और बैटरी के लिए पसंद किया जाता है।',
        agreement: ['ThinkPad T14 में मजबूत कीबोर्ड और अच्छी बैटरी लाइफ है'],
        disagreements: [{ topic: 'डिस्प्ले', sides: ['FHD ठीक है', 'OLED जल्दी बैटरी खत्म करता है'] }],
        best_answer: { summary: 'ThinkPad T14 खरीदें।', why: 'बेहतर थर्मल प्रदर्शन।' },
        mentioned_notes: ['शानदार बैटरी'],
        caveats: ['RAM जांचें'],
        action_items: [],
        comparisons: [],
      });
    },
  });

  assert.equal(callCount2, 3);
  assert.ok(resTranslationSuccess.summary.tldr.includes('पसंद किया जाता'));
  assert.equal(resTranslationSuccess.summary.mentioned_items[0].name, 'ThinkPad T14');
  assert.equal(resTranslationSuccess.summary.mentioned_items[0].count, 3);
  assert.deepEqual(resTranslationSuccess.summary.key_quotes, ['ThinkPad T14 lasts all day on battery']);
  assert.equal(resTranslationSuccess.summary.language_fallback_note, undefined);

  // 3) Rewrite and translation both fail to produce target script -> returns English + language_fallback_note
  const resFallback = await summarizeThreadServer({
    sourceText,
    options: { length: 'Normal', language: 'Tamil', focus: '' },
    config: {
      geminiApiKey: 'g',
      geminiModel: DEFAULT_GEMINI_MODEL,
      nvidiaApiKey: '',
      nvidiaBaseUrl: DEFAULT_NVIDIA_MODEL,
      nvidiaModel: DEFAULT_NVIDIA_MODEL,
    },
    geminiCaller: async () => englishJson,
  });
  assert.equal(resFallback.summary.title, 'Laptop Choice Thread');
  assert.equal(
    resFallback.summary.language_fallback_note,
    "Couldn't write this in Tamil. Showing English.",
  );
});

test('non-English preferStrongModel prioritizes OpenRouter before Groq, puts Groq 120b first and llama-3.1-8b-instant last resort, and localizes Q&A', async () => {
  const providerOrder: string[] = [];
  const cfg: ServerAiConfig = {
    geminiApiKey: 'gem',
    geminiModel: DEFAULT_GEMINI_MODEL,
    openrouterApiKey: 'or',
    openrouterModel: DEFAULT_OPENROUTER_MODEL,
    openrouterBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
    groqApiKey: 'gsk',
    groqModel: DEFAULT_GROQ_MODEL,
    groqBaseUrl: DEFAULT_GROQ_BASE_URL,
    nvidiaApiKey: 'nv',
    nvidiaBaseUrl: DEFAULT_NVIDIA_MODEL,
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
  };

  const caller = createServerModelCaller({
    config: cfg,
    geminiCaller: async () => {
      providerOrder.push('Gemini');
      throw new AiServiceError('429', { statusCode: 429, isFallbackEligible: true, isRateLimit: true });
    },
    openrouterCaller: async () => {
      providerOrder.push('OpenRouter');
      return '{"ok":"or"}';
    },
    groqCaller: async () => {
      providerOrder.push('Groq');
      return '{"ok":"groq"}';
    },
  });

  const nonEnglishRes = await caller({
    systemPrompt: 'sys',
    messages: [{ role: 'user', content: 'hi' }],
    jsonMode: true,
    preferStrongModel: true,
  });
  assert.equal(nonEnglishRes.provider, 'OpenRouter');
  assert.deepEqual(providerOrder, ['Gemini', 'OpenRouter']);

  // Verify Groq puts BACKUP_GROQ_MODEL (120b) first and LAST_RESORT_GROQ_MODEL (llama-3.1-8b-instant) last when preferStrongModel is true
  const groqModels: string[] = [];
  const groqCaller = createGroqCaller(async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { model: string };
    groqModels.push(body.model);
    if (body.model !== LAST_RESORT_GROQ_MODEL) {
      return new Response('rate limit', { status: 429 });
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{"ok":"last-resort"}' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });

  const groqOut = await groqCaller(
    {
      systemPrompt: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      jsonMode: true,
      preferStrongModel: true,
    },
    cfg,
  );
  assert.equal(groqOut, '{"ok":"last-resort"}');
  assert.deepEqual(groqModels, [
    BACKUP_GROQ_MODEL,
    DEFAULT_GROQ_MODEL,
    LAST_RESORT_GROQ_MODEL,
  ]);

  // Verify askFollowUpServer includes language rule at start of user messages & translates "The thread doesn't say."
  const capturedFollowUp: Array<{ sys: string; users: string[] }> = [];
  const qaRes = await askFollowUpServer({
    sourceText: 'The MacBook Air M2 runs silent.',
    question: 'How long is the warranty?',
    history: [],
    language: 'Telugu',
    config: { ...cfg, openrouterApiKey: '', groqApiKey: '', nvidiaApiKey: '' },
    geminiCaller: async (p) => {
      capturedFollowUp.push({
        sys: p.systemPrompt,
        users: p.messages.filter((m) => m.role === 'user').map((m) => m.content),
      });
      return "The thread doesn't say.";
    },
  });

  assert.ok(capturedFollowUp[0].sys.includes('in Telugu'));
  assert.ok(capturedFollowUp[0].users[0].startsWith('Write every human-readable string in your reply in Telugu'));
  assert.ok(capturedFollowUp[0].users[1].startsWith('Write every human-readable string in your reply in Telugu'));
  assert.equal(qaRes.answer, LOCALIZED_LABELS.Telugu.threadDoesNotSay);
});

test('handleVercelApiRequest preserves pre-parsed req.body, normalizes fallback path, and accepts VERCEL_URL origins', async () => {
  const prevVercelUrl = process.env.VERCEL_URL;
  process.env.VERCEL_URL = 'threadwise-preview.vercel.app';

  const server = http.createServer((req, res) => {
    // Simulate Vercel runtime pre-parsing req.body and passing a relative or rewritten path
    (req as http.IncomingMessage & { body?: unknown }).body = { url: '' };
    handleVercelApiRequest(req, res, '/api/prefetch');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const res = await fetch(`http://127.0.0.1:${address.port}/`, {
      method: 'POST',
      headers: {
        Origin: 'https://threadwise-preview.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: '' }),
    });
    assert.equal(res.status, 400);
    const json = (await res.json()) as { error?: string };
    assert.equal(json.error, "That doesn't look like a valid link.");
  } finally {
    server.close();
    if (prevVercelUrl === undefined) {
      delete process.env.VERCEL_URL;
    } else {
      process.env.VERCEL_URL = prevVercelUrl;
    }
  }
});

test('isExplicitMatureContent allows normal slang, profanity, relationship talk, medical/age discussions and only blocks explicit 18+ adult material', () => {
  const normalThreads = [
    'Found it interesting af, girls riding plane in TwentiesIndia — comments debating aviation careers.',
    'That billing bug was such a shitty move by the vendor, fuck their renewal pricing.',
    'Dating advice: I am 24M and she is 23F, should we talk about moving in together?',
    '18+ music festival entry rules and wristband ID checks at the gate.',
    'Support thread on breast cancer screening and biopsy recovery timelines.',
    '[NSFW] Funny meme about rage-quitting an enterprise Java migration on Friday.',
    'Heated debate over cockpit ergonomics and airline safety regulations.',
  ];

  for (const sample of normalThreads) {
    assert.equal(isExplicitMatureContent(sample), false, `Expected normal content to pass: ${sample}`);
  }

  const explicitThreads = [
    'Check out this link https://www.pornhub.com/view_video.php?viewkey=ph123456',
    'Where can I watch free porn videos and hardcore pornography tonight?',
    'Explicit adult thread discussing blowjob and cumshot techniques in detail.',
  ];

  for (const sample of explicitThreads) {
    assert.equal(isExplicitMatureContent(sample), true, `Expected explicit 18+ content to block: ${sample}`);
  }
});

test('DEFAULT_GEMINI_SAFETY_SETTINGS relaxes non-sexual categories and extractGeminiResponseTextOrThrow only throws 422 MATURE_CONTENT_BLOCKED on explicit sexual blocks', async () => {
  assert.deepEqual(DEFAULT_GEMINI_SAFETY_SETTINGS, [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
  ]);

  // Normal response passes through even if low safety ratings exist
  assert.equal(
    extractGeminiResponseTextOrThrow({
      text: '{"title":"Normal"}',
      candidates: [
        {
          finishReason: FinishReason.STOP,
          safetyRatings: [
            {
              category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
              probability: HarmProbability.NEGLIGIBLE,
              blocked: false,
            },
          ],
        },
      ],
    }),
    '{"title":"Normal"}',
  );

  // Sexually explicit high block throws non-fallback 422 MATURE_CONTENT_BLOCKED
  assert.throws(
    () =>
      extractGeminiResponseTextOrThrow({
        text: undefined,
        promptFeedback: {
          blockReason: BlockedReason.SAFETY,
          safetyRatings: [
            {
              category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
              probability: HarmProbability.HIGH,
              blocked: true,
            },
          ],
        },
      }),
    (err: unknown) =>
      err instanceof AiServiceError &&
      err.statusCode === 422 &&
      err.code === 'MATURE_CONTENT_BLOCKED' &&
      err.isFallbackEligible === false &&
      err.message === MATURE_CONTENT_ERROR_MESSAGE,
  );

  // Non-explicit empty SAFETY response returns undefined so fallback providers still run
  assert.equal(
    extractGeminiResponseTextOrThrow({
      text: undefined,
      candidates: [
        {
          finishReason: FinishReason.SAFETY,
          safetyRatings: [
            {
              category: HarmCategory.HARM_CATEGORY_HARASSMENT,
              probability: HarmProbability.MEDIUM,
              blocked: true,
            },
          ],
        },
      ],
    }),
    undefined,
  );

  // Explicit 422 stops fallback chain; normal thread summarizes cleanly even with slang
  const cfg: ServerAiConfig = {
    geminiApiKey: 'gem-key',
    geminiModel: DEFAULT_GEMINI_MODEL,
    nvidiaApiKey: 'nv-key',
    nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
  };

  let fallbackCalled = false;
  await assert.rejects(
    () =>
      summarizeThreadServer({
        sourceText: 'Watch free porn videos on https://www.pornhub.com/view_video.php?viewkey=123',
        options: { length: 'Normal', language: 'English', focus: '' },
        config: cfg,
        geminiCaller: async () => {
          fallbackCalled = true;
          return '{}';
        },
        nvidiaCaller: async () => {
          fallbackCalled = true;
          return '{}';
        },
      }),
    (err: unknown) =>
      err instanceof AiServiceError &&
      err.statusCode === 422 &&
      err.code === 'MATURE_CONTENT_BLOCKED',
  );
  assert.equal(fallbackCalled, false);

  let capturedSystemPrompt = '';
  const normalSummary = await summarizeThreadServer({
    sourceText: 'Found it interesting af, girls riding plane in TwentiesIndia. People cheered the pilots.',
    options: { length: 'Normal', language: 'English', focus: '' },
    config: cfg,
    geminiCaller: async (p) => {
      capturedSystemPrompt = p.systemPrompt;
      return JSON.stringify({
        title: 'Pilots and Flight Thread',
        tldr: 'Commenters shared positive reactions to the flight clip.',
        thread_type: 'discussion',
        agreement_level: 88,
        agreement: ['Commenters praised the pilots'],
        disagreements: [],
        best_answer: null,
        mentioned_items: [],
        key_quotes: [],
        caveats: [],
      });
    },
  });
  assert.match(capturedSystemPrompt, /Summarize normal discussions objectively/);
  assert.equal(normalSummary.summary.title, 'Pilots and Flight Thread');
});

test('Express endpoints return 422 MATURE_CONTENT_BLOCKED for explicit 18+ content on /api/summarize, /api/ask, and /api/search', async () => {
  const prevGem = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'dummy-key';

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    const summarizeRes = await fetch(`${base}/api/summarize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({
        mode: 'text',
        input: 'Discussion of hardcore porn videos on xvideos.com and cumshot clips.',
      }),
    });
    assert.equal(summarizeRes.status, 422);
    const summarizeJson = (await summarizeRes.json()) as { error?: string; code?: string };
    assert.equal(summarizeJson.code, 'MATURE_CONTENT_BLOCKED');
    assert.equal(summarizeJson.error, MATURE_CONTENT_ERROR_MESSAGE);

    const askRes = await fetch(`${base}/api/ask`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({
        source_text: 'Thread discussing watch porn free porn sites.',
        question: 'Which site?',
      }),
    });
    assert.equal(askRes.status, 422);
    const askJson = (await askRes.json()) as { error?: string; code?: string };
    assert.equal(askJson.code, 'MATURE_CONTENT_BLOCKED');

    const searchRes = await fetch(`${base}/api/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({
        query: 'hardcore porn video sites',
      }),
    });
    assert.equal(searchRes.status, 422);
    const searchJson = (await searchRes.json()) as { error?: string; code?: string };
    assert.equal(searchJson.code, 'MATURE_CONTENT_BLOCKED');
  } finally {
    server.close();
    if (prevGem === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevGem;
    }
  }
});

test('summarizeThreadServer enforces calibrated content_note mature gate when matureMode is false and permits it when true', async () => {
  const cfg: ServerAiConfig = {
    geminiApiKey: 'test-gemini',
    geminiModel: DEFAULT_GEMINI_MODEL,
    nvidiaApiKey: '',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
    nvidiaBaseUrl: '',
  };

  const matureResponseJson = JSON.stringify({
    title: 'Mature Surgery Discussion',
    tldr: 'Thread discusses graphic surgical trauma details.',
    thread_type: 'discussion',
    agreement_level: 75,
    agreement: ['Seek follow-up care'],
    disagreements: [],
    best_answer: null,
    mentioned_items: [],
    key_quotes: [],
    caveats: [],
    content_note: 'mature',
  });

  await assert.rejects(
    () =>
      summarizeThreadServer({
        sourceText: 'Patient recovery thread without explicit porn keywords.',
        options: { length: 'Normal', language: 'English', focus: '' },
        matureMode: false,
        config: cfg,
        geminiCaller: async () => matureResponseJson,
      }),
    (err: unknown) =>
      err instanceof AiServiceError &&
      err.statusCode === 422 &&
      err.code === 'MATURE_CONTENT_BLOCKED' &&
      err.message === MATURE_CONTENT_ERROR_MESSAGE,
  );

  const permitted = await summarizeThreadServer({
    sourceText: 'Patient recovery thread without explicit porn keywords.',
    options: { length: 'Normal', language: 'English', focus: '' },
    matureMode: true,
    config: cfg,
    geminiCaller: async () => matureResponseJson,
  });
  assert.equal(permitted.summary.title, 'Mature Surgery Discussion');
  assert.equal(permitted.summary.content_note, 'mature');
});

test('Held mature thread store holds, resumes via /api/summarize, refuses without matureMode, and discards cleanly', async () => {
  clearLinkCacheForTests();
  const prevGem = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

  try {
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    const holdId = holdMatureThread({
      postId: 'over18id',
      title: 'Over 18 held discussion',
      source: 'reddit.com',
      sourceNote: 'Source: reddit.com, read from a public archive',
      sourceText: 'Clean adult-themed discussion held for confirmation.',
      images: [],
      videos: [],
      estimatedComments: 4,
    });
    assert.ok(getHeldMatureThread(holdId));

    // Attempting resume without matureMode while a provider key is set returns 422 MATURE_CONTENT_BLOCKED + holdId
    process.env.GEMINI_API_KEY = 'dummy-key';
    const refusedResume = await fetch(`${base}/api/summarize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({
        holdId,
        matureMode: false,
        length: 'Normal',
        language: 'English',
        focus: '',
      }),
    });
    assert.equal(refusedResume.status, 422);
    const refusedJson = (await refusedResume.json()) as {
      code?: string;
      holdId?: string;
      isMatureTrigger?: boolean;
    };
    assert.equal(refusedJson.code, 'MATURE_CONTENT_BLOCKED');
    assert.equal(refusedJson.holdId, holdId);
    assert.equal(refusedJson.isMatureTrigger, true);

    // Discarding deletes held thread so subsequent calls return 410
    const discardRes = await fetch(`${base}/api/fetch-link`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({ action: 'discard', holdId }),
    });
    assert.equal(discardRes.status, 200);
    assert.equal(getHeldMatureThread(holdId), null);
    assert.equal(discardHeldMatureThread(holdId), false);

    const expiredRes = await fetch(`${base}/api/summarize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: base,
      },
      body: JSON.stringify({
        holdId,
        matureMode: true,
        length: 'Normal',
        language: 'English',
        focus: '',
      }),
    });
    assert.equal(expiredRes.status, 410);
  } finally {
    server.close();
    if (prevGem === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = prevGem;
    }
  }
});

test('sanitizeApiKey and readServerAiConfig strip accidental quotes and Bearer prefixes', () => {
  assert.equal(sanitizeApiKey('  "gsk_abc123"  '), 'gsk_abc123');
  assert.equal(sanitizeApiKey("'Bearer sk-or-v1-xyz'"), 'sk-or-v1-xyz');
  assert.equal(sanitizeApiKey('`bearer nvapi-999`'), 'nvapi-999');

  const cfg = readServerAiConfig({
    GEMINI_API_KEY: '"AIza-test-1"',
    GROQ_API_KEY: "'Bearer gsk_test_2'",
    OPENROUTER_API_KEY: '"sk-or-test-3"',
    NVIDIA_API_KEY: 'Bearer nvapi-test-4',
    TAVILY_API_KEY: '"tvly-test-5"',
  });
  assert.equal(cfg.geminiApiKey, 'AIza-test-1');
  assert.equal(cfg.groqApiKey, 'gsk_test_2');
  assert.equal(cfg.openrouterApiKey, 'sk-or-test-3');
  assert.equal(cfg.nvidiaApiKey, 'nvapi-test-4');
  assert.equal(cfg.tavilyApiKey, 'tvly-test-5');
});

test('normalizeOpenRouterModel maps deprecated :free slugs to openrouter/free and createOpenRouterCaller retries free router on 402/404', async () => {
  assert.equal(normalizeOpenRouterModel('openai/gpt-oss-120b:free'), FREE_OPENROUTER_MODEL);
  assert.equal(normalizeOpenRouterModel('deepseek/deepseek-r1:free'), FREE_OPENROUTER_MODEL);
  assert.equal(normalizeOpenRouterModel(undefined), DEFAULT_OPENROUTER_MODEL);

  // 1) openrouter/auto returning 402 Insufficient credits -> retries openrouter/free
  const seenAuto: string[] = [];
  const callerFromAuto = createOpenRouterCaller(async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { model: string };
    seenAuto.push(body.model);
    if (body.model === DEFAULT_OPENROUTER_MODEL) {
      return new Response(
        JSON.stringify({ error: { message: 'This request requires more credits', code: 402 } }),
        { status: 402 },
      );
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{"ok":"free-router"}' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });

  const out1 = await callerFromAuto(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }], jsonMode: true },
    {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
      openrouterApiKey: 'sk-or-test',
      openrouterModel: DEFAULT_OPENROUTER_MODEL,
      openrouterBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
      nvidiaApiKey: '',
      nvidiaModel: DEFAULT_NVIDIA_MODEL,
      nvidiaBaseUrl: DEFAULT_NVIDIA_BASE_URL,
    },
  );
  assert.equal(out1, '{"ok":"free-router"}');
  assert.deepEqual(seenAuto, [DEFAULT_OPENROUTER_MODEL, FREE_OPENROUTER_MODEL]);

  // 2) Custom :free model returning 404 -> retries openrouter/free
  const seenCustom: string[] = [];
  const callerFromCustomFree = createOpenRouterCaller(async (_input, init) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { model: string };
    seenCustom.push(body.model);
    if (body.model === 'some-org/model:free') {
      return new Response(
        JSON.stringify({ error: { message: 'This model is unavailable for free', code: 404 } }),
        { status: 404 },
      );
    }
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '{"ok":"custom-free"}' } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  });

  const out2 = await callerFromCustomFree(
    { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }], jsonMode: true },
    {
      geminiApiKey: '',
      geminiModel: DEFAULT_GEMINI_MODEL,
      openrouterApiKey: 'sk-or-test',
      openrouterModel: 'some-org/model:free',
      openrouterBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
      nvidiaApiKey: '',
      nvidiaModel: DEFAULT_NVIDIA_MODEL,
      nvidiaBaseUrl: DEFAULT_NVIDIA_BASE_URL,
    },
  );
  assert.equal(out2, '{"ok":"custom-free"}');
  assert.deepEqual(seenCustom, ['some-org/model:free', FREE_OPENROUTER_MODEL]);
});

test('createServerModelCaller distinguishes all-401 invalid API keys from transient provider outages and avoids confusing NVIDIA message', async () => {
  const groqCaller = createGroqCaller(async () => new Response('{"error":{"code":"invalid_api_key"}}', { status: 401 }));
  const openrouterCaller = createOpenRouterCaller(async () => new Response('Unauthorized', { status: 401 }));
  const nvidiaCaller = createNvidiaCaller(async () => new Response('Forbidden', { status: 401 }));

  // NVIDIA non-auth failure uses NVIDIA-specific message (not "Both providers...")
  const nvidiaUnavailableCaller = createNvidiaCaller(async () => new Response('Down', { status: 503 }));
  await assert.rejects(
    () =>
      nvidiaUnavailableCaller(
        { systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }] },
        {
          geminiApiKey: '',
          geminiModel: DEFAULT_GEMINI_MODEL,
          nvidiaApiKey: 'nv-key',
          nvidiaModel: DEFAULT_NVIDIA_MODEL,
          nvidiaBaseUrl: DEFAULT_NVIDIA_BASE_URL,
        },
      ),
    (err: unknown) => {
      assert.ok(err instanceof AiServiceError);
      assert.match(err.message, /NVIDIA is temporarily unavailable right now/);
      assert.doesNotMatch(err.message, /Both providers/);
      return true;
    },
  );

  const cfg: ServerAiConfig = {
    geminiApiKey: 'bad-gem',
    geminiModel: DEFAULT_GEMINI_MODEL,
    groqApiKey: 'bad-groq',
    groqModel: DEFAULT_GROQ_MODEL,
    groqBaseUrl: DEFAULT_GROQ_BASE_URL,
    openrouterApiKey: 'bad-or',
    openrouterModel: DEFAULT_OPENROUTER_MODEL,
    openrouterBaseUrl: DEFAULT_OPENROUTER_BASE_URL,
    nvidiaApiKey: 'bad-nv',
    nvidiaModel: DEFAULT_NVIDIA_MODEL,
    nvidiaBaseUrl: DEFAULT_NVIDIA_BASE_URL,
  };

  // When all configured providers fail with INVALID_API_KEY (401/403), report rejected API keys clearly
  const allInvalidCaller = createServerModelCaller({
    config: cfg,
    geminiCaller: createGeminiCaller(async () => {
      const err = new Error('API_KEY_INVALID') as Error & { status?: number };
      err.status = 401;
      throw err;
    }),
    groqCaller,
    openrouterCaller,
    nvidiaCaller,
  });

  await assert.rejects(
    () =>
      allInvalidCaller({
        systemPrompt: 'sys',
        messages: [{ role: 'user', content: 'hi' }],
        jsonMode: true,
      }),
    (err: unknown) => {
      assert.ok(err instanceof AiServiceError);
      assert.equal(err.statusCode, 502);
      assert.equal(err.code, 'INVALID_API_KEY');
      assert.match(err.message, /API keys were rejected \(401\/403\)/);
      return true;
    },
  );

  // When Groq fails with 401 but OpenRouter succeeds, fallback seamlessly returns OpenRouter result
  const groq401OpenRouterOk = createServerModelCaller({
    config: { ...cfg, geminiApiKey: '' },
    groqCaller,
    openrouterCaller: async () => '{"ok":"fallback-openrouter"}',
    nvidiaCaller,
  });
  const recovered = await groq401OpenRouterOk({
    systemPrompt: 'sys',
    messages: [{ role: 'user', content: 'hi' }],
    jsonMode: true,
  });
  assert.equal(recovered.provider, 'OpenRouter');
  assert.equal(recovered.text, '{"ok":"fallback-openrouter"}');
});


