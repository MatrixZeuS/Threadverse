import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  buildRedditJsonUrl,
  extractHtmlImages,
  extractHtmlText,
  extractRedditImages,
  extractRedditImagesFromPostData,
  extractRedditPostId,
  extractRedditThreadText,
  fetchAndExtractThreadFromUrl,
  isBlockedIp,
  LinkFetchError,
  LinkValidationError,
  validateSafeHttpUrl,
} from '../server/linkFetcher.ts';
import { RateLimiter } from '../server/rateLimiter.ts';
import {
  AiServiceError,
  askFollowUpServer,
  createGeminiCaller,
  createNvidiaCaller,
  createServerModelCaller,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_NVIDIA_MODEL,
  readServerAiConfig,
  summarizeThreadServer,
  type ServerAiConfig,
} from '../server/aiService.ts';
import { createApp } from '../server.ts';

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

test('Reddit JSON URL builder and comment flattening format post and nested comments up to 3 levels', async () => {
  const url = buildRedditJsonUrl(new URL('https://www.reddit.com/r/india/comments/abc123/chair_thread/'));
  assert.equal(url, 'https://www.reddit.com/r/india/comments/abc123/chair_thread.json?limit=300');

  const redditPayload = [
    {
      data: {
        children: [
          {
            data: {
              title: 'Best chair under 20k',
              selftext: 'Looking for mesh chair recommendations.',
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
              score: 42,
              body: 'Try Featherlite Liberate.',
              replies: {
                data: {
                  children: [
                    {
                      kind: 't1',
                      data: {
                        score: 12,
                        body: 'Seconding this.',
                        replies: {
                          data: {
                            children: [
                              {
                                kind: 't1',
                                data: {
                                  score: 5,
                                  body: 'Third level.',
                                  replies: {
                                    data: {
                                      children: [
                                        {
                                          kind: 't1',
                                          data: {
                                            score: 2,
                                            body: 'Fourth level still indented max 3.',
                                          },
                                        },
                                      ],
                                    },
                                  },
                                },
                              },
                            ],
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },
          },
        ],
      },
    },
  ];

  const flattened = extractRedditThreadText(redditPayload);
  assert.match(flattened, /Best chair under 20k/);
  assert.match(flattened, /^- \(42 pts\) Try Featherlite Liberate\./m);
  assert.match(flattened, /^  - \(12 pts\) Seconding this\./m);
  assert.match(flattened, /^    - \(5 pts\) Third level\./m);
  assert.match(flattened, /^      - \(2 pts\) Fourth level still indented max 3\./m);

  let seenUserAgent = '';
  const mockRedditFetch: typeof fetch = async (_u, init) => {
    seenUserAgent = String((init?.headers as Record<string, string>)?.['User-Agent'] ?? '');
    return new Response(JSON.stringify(redditPayload), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const extracted = await fetchAndExtractThreadFromUrl(
    'https://old.reddit.com/r/india/comments/abc123/chair_thread/',
    { fetchFn: mockRedditFetch, dnsLookup: PUBLIC_DNS, redditCredentials: null },
  );
  assert.match(seenUserAgent, /Threadwise/i);
  assert.equal(extracted.sourceLabel, 'old.reddit.com');
  assert.match(extracted.sourceText, /Try Featherlite Liberate/);
});

test('extractRedditPostId parses standard and redd.it short URLs and archive fallback handles 403 blocks', async () => {
  assert.equal(
    extractRedditPostId(
      new URL('https://www.reddit.com/r/LaptopDealsIndia/comments/1yftdhn/pulled_the_trigger/'),
    ),
    '1yftdhn',
  );
  assert.equal(extractRedditPostId(new URL('https://redd.it/1yftdhn')), '1yftdhn');

  const blockedWithArchiveFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes('www.reddit.com')) {
      return new Response('<html><title>Blocked</title></html>', {
        status: 403,
        headers: { 'content-type': 'text/html' },
      });
    }
    if (url.includes('/api/posts/ids')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              title: 'Laptop deal check',
              selftext: 'Is this laptop exchange deal worth taking at 1.5L with credit card discount?',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (url.includes('/api/comments/tree')) {
      return new Response(
        JSON.stringify({
          data: [
            {
              kind: 't1',
              data: {
                score: 27,
                body: 'Yes, just record a video of the dead laptop before pickup.',
                replies: '',
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response(null, { status: 404 });
  };

  const res = await fetchAndExtractThreadFromUrl(
    'https://www.reddit.com/r/LaptopDealsIndia/comments/1yftdhn/pulled_the_trigger/',
    {
      fetchFn: blockedWithArchiveFetch,
      dnsLookup: PUBLIC_DNS,
      redditCredentials: null,
    },
  );

  assert.equal(res.sourceLabel, 'reddit.com');
  assert.match(res.sourceText, /Laptop deal check/);
  assert.match(res.sourceText, /\(27 pts\) Yes, just record a video/);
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

test('RateLimiter enforces 8 summaries/hr, 30 asks/hr, and global DAILY_LIMIT', () => {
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
  const prevNv = process.env.NVIDIA_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.NVIDIA_API_KEY;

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
  } finally {
    server.close();
    if (prevGem !== undefined) process.env.GEMINI_API_KEY = prevGem;
    if (prevNv !== undefined) process.env.NVIDIA_API_KEY = prevNv;
  }
});

