import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import type {
  LinkDiagnostics,
  LinkFetchStep,
  LinkRouteKind,
  ThreadImage,
  ThreadVideo,
} from '../src/types/thread.ts';
import {
  MAX_THREAD_CHARS,
  classifyVideoUrl,
  deriveRedditAudioCandidates,
  estimateCommentCount,
  extractImageUrlsFromText,
  extractRedditVideoId,
  extractVideoUrlsFromText,
  normalizeWhitespace,
  truncateThreadInput,
} from '../src/utils/threadParser.ts';

/*
 * SELF-TEST CASES (verified in server/server.test.ts):
 * Hostname classifier:
 *   https://www.reddit.com/r/x/comments/abc/t/ -> reddit
 *   https://redd.it/abc                         -> reddit
 *   https://news.ycombinator.com/item?id=1      -> hackernews
 *   https://en.wikipedia.org/wiki/Chair         -> generic
 *   https://notreddit.com/                      -> generic
 *   https://reddit.com.evil.com/                -> generic
 * End-to-end link routing & mature-gate scenarios:
 *   1. Normal Reddit thread (Arctic Shift post + top-sorted comments)
 *   2. Reddit thread from today (<48h adds incomplete-scores note)
 *   3. NSFW Reddit thread (over_18=true): Mature mode off -> held in memory, nothing sent to AI; Mature mode on -> summarized cleanly
 *   4. Reddit share link (/r/sub/s/code): resolves redirect or returns share-link instruction
 *   5. Reddit link missing from archive: Tavily best-effort when Mature off, compact failure message otherwise
 *   6. Hacker News link (hn.algolia.com item with flattened depth + authors)
 *   7. Normal generic article link (Wikipedia, news article, GitHub issue)
 *   8. Login-walled / 401-403-429 page -> specific message + "Paste text instead" + collapsed Details
 *   9. Private IP / metadata address (127.0.0.1, 10.0.0.1, 169.254.169.254) -> refused
 *  10. Pasted web page with clutter lines -> cleaned client-side with removed line note
 */

export const MAX_REDIRECTS = 3;
export const FETCH_TIMEOUT_MS = 8_000;
export const STEP_TIMEOUT_MS = 8_000;
export const TOTAL_LINK_BUDGET_MS = 20_000;
export const ARCHIVE_RETRY_DELAY_MS = 1_000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MIN_EXTRACTED_CHARS = 80;
export const REDDIT_MIN_TAVILY_CHARS = 800;
export const TAVILY_EXTRACT_ENDPOINT = 'https://api.tavily.com/extract';
export const ARCTIC_SHIFT_BASE_URL = 'https://arctic-shift.photon-reddit.com';
export const REDDIT_USER_AGENT = 'Threadwise/1.0 (discussion summarizer; +https://threadwise.app)';
export const LINK_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
export const HELD_THREAD_TTL_MS = 15 * 60 * 1000; // 15 minutes
const LINK_CACHE_MAX_ENTRIES = 50;
const HELD_THREAD_MAX_ENTRIES = 50;

export const INVALID_LINK_MESSAGE = "That doesn't look like a valid link.";
export const DNS_FAILURE_MESSAGE = "Couldn't find that website. Check the link.";
export const SITE_REFUSED_MESSAGE = 'The site refused automated access';
export const EMPTY_EXTRACTION_MESSAGE = "The page didn't contain readable text";
export const LOGIN_OR_AGE_WALL_MESSAGE =
  "This page needs a login or age check, so Threadwise can't open it from a link. Copy and paste the text instead.";
export const DEFAULT_LINK_ERROR_MESSAGE =
  "Couldn't read that page. It may block automated access, need a login or load its content with JavaScript. Paste the text instead.";
export const HN_LINK_ERROR_MESSAGE =
  "Couldn't load that Hacker News thread. Check the link or paste the text.";
export const REDDIT_SHARE_LINK_MESSAGE =
  "That's a Reddit share link. Open it in your browser and paste the full address from the address bar.";
export const REDDIT_ARCHIVE_ERROR_MESSAGE =
  "Couldn't load this Reddit thread. The public archive may not have it yet, or isn't responding. Try again later or paste the text.";

export type LinkFetchErrorCode =
  | 'DNS_FAILED'
  | 'SITE_REFUSED'
  | 'LOGIN_OR_AGE_WALL'
  | 'EMPTY_EXTRACTION'
  | 'LINK_FETCH_FAILED'
  | 'HN_FETCH_FAILED'
  | 'REDDIT_SHARE_LINK'
  | 'REDDIT_ARCHIVE_FAILED';

export interface LinkErrorMetadata {
  route?: LinkRouteKind;
  step?: LinkFetchStep;
  httpStatus?: number;
  durationMs?: number;
}

export class LinkValidationError extends Error {
  readonly route: LinkRouteKind;
  readonly step: LinkFetchStep;
  readonly httpStatus?: number;
  readonly durationMs: number;

  constructor(
    message: string = INVALID_LINK_MESSAGE,
    meta?: LinkErrorMetadata,
  ) {
    super(message);
    this.name = 'LinkValidationError';
    this.route = meta?.route ?? 'generic';
    this.step = meta?.step ?? 'classify';
    this.httpStatus = meta?.httpStatus;
    this.durationMs = meta?.durationMs ?? 0;
  }
}

export class LinkFetchError extends Error {
  readonly code: LinkFetchErrorCode;
  readonly route: LinkRouteKind;
  readonly step: LinkFetchStep;
  readonly httpStatus?: number;
  readonly durationMs: number;

  constructor(
    message: string = DEFAULT_LINK_ERROR_MESSAGE,
    code: LinkFetchErrorCode = 'LINK_FETCH_FAILED',
    meta?: LinkErrorMetadata,
  ) {
    super(message);
    this.name = 'LinkFetchError';
    this.code = code;
    this.route = meta?.route ?? 'generic';
    this.step = meta?.step ?? 'fetch';
    this.httpStatus = meta?.httpStatus;
    this.durationMs = meta?.durationMs ?? 0;
  }
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const results = await dns.lookup(hostname, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: r.family }));
};

export function formatLinkDiagnosticsLine(diag: LinkDiagnostics): string {
  const parts = [`route: ${diag.route}`, `step: ${diag.step}`];
  if (typeof diag.status === 'number' && Number.isFinite(diag.status) && diag.status > 0) {
    parts.push(`status: ${diag.status}`);
  }
  parts.push(`${Math.max(0, Math.round(diag.durationMs))} ms`);
  return parts.join(' · ');
}

export function logFetchLinkTelemetry(params: {
  ok: boolean;
  route: LinkRouteKind;
  step: LinkFetchStep;
  status?: number;
  durationMs: number;
}): void {
  try {
    console.log(
      JSON.stringify({
        event: 'fetch_link',
        ok: params.ok,
        route: params.route,
        step: params.step,
        status: typeof params.status === 'number' ? params.status : null,
        durationMs: Math.max(0, Math.round(params.durationMs)),
      }),
    );
  } catch {
    // Ignore logging failures
  }
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const oct = Number(part);
    if (oct < 0 || oct > 255) return null;
    num = (num << 8) | oct;
  }
  return num >>> 0;
}

function isBlockedIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true;

  const first = (n >>> 24) & 0xff;
  const second = (n >>> 16) & 0xff;

  // 0.0.0.0/8 (unspecified / current network)
  if (first === 0) return true;
  // 10.0.0.0/8 (private)
  if (first === 10) return true;
  // 100.64.0.0/10 (carrier-grade NAT)
  if (first === 100 && second >= 64 && second <= 127) return true;
  // 127.0.0.0/8 (loopback)
  if (first === 127) return true;
  // 169.254.0.0/16 (link-local & cloud metadata)
  if (first === 169 && second === 254) return true;
  // 172.16.0.0/12 (private)
  if (first === 172 && second >= 16 && second <= 31) return true;
  // 192.0.0.0/24 (IETF protocol assignments)
  if (first === 192 && second === 0 && ((n >>> 8) & 0xff) === 0) return true;
  // 192.0.2.0/24 (TEST-NET-1)
  if (first === 192 && second === 0 && ((n >>> 8) & 0xff) === 2) return true;
  // 192.168.0.0/16 (private)
  if (first === 192 && second === 168) return true;
  // 198.18.0.0/15 (benchmarking)
  if (first === 198 && (second === 18 || second === 19)) return true;
  // 198.51.100.0/24 (TEST-NET-2)
  if (first === 198 && second === 51 && ((n >>> 8) & 0xff) === 100) return true;
  // 203.0.113.0/24 (TEST-NET-3)
  if (first === 203 && second === 0 && ((n >>> 8) & 0xff) === 113) return true;
  // 224.0.0.0/4 (multicast) and 240.0.0.0/4 (reserved/broadcast)
  if (first >= 224) return true;

  return false;
}

function expandIpv6(ip: string): string[] | null {
  const withoutZone = ip.split('%')[0].toLowerCase();
  const halves = withoutZone.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];

  // Handle IPv4-embedded suffix in right/left (e.g. ::ffff:127.0.0.1)
  const convertTrailingIpv4 = (groups: string[]): string[] | null => {
    if (groups.length === 0) return groups;
    const last = groups[groups.length - 1];
    if (last.includes('.')) {
      const v4 = ipv4ToInt(last);
      if (v4 === null) return null;
      const hi = ((v4 >>> 16) & 0xffff).toString(16);
      const lo = (v4 & 0xffff).toString(16);
      return [...groups.slice(0, -1), hi, lo];
    }
    return groups;
  };

  const leftNorm = convertTrailingIpv4(left);
  const rightNorm = convertTrailingIpv4(right);
  if (!leftNorm || !rightNorm) return null;

  if (halves.length === 1) {
    if (leftNorm.length !== 8) return null;
    return leftNorm.map((g) => g.padStart(4, '0'));
  }

  const missing = 8 - (leftNorm.length + rightNorm.length);
  if (missing < 1) return null;

  const full = [
    ...leftNorm,
    ...Array.from({ length: missing }, () => '0000'),
    ...rightNorm,
  ];
  return full.map((g) => g.padStart(4, '0'));
}

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    return isBlockedIpv4(ip);
  }
  if (version === 6) {
    const groups = expandIpv6(ip);
    if (!groups) return true;

    const hex = groups.join('');
    // :: (unspecified) or ::1 (loopback)
    if (hex === '00000000000000000000000000000000') return true;
    if (hex === '00000000000000000000000000000001') return true;

    const g0 = parseInt(groups[0], 16);
    const g1 = parseInt(groups[1], 16);

    // IPv4-mapped ::ffff:0:0/96 or IPv4-compatible ::/96
    const first6Zeros = groups.slice(0, 5).every((g) => g === '0000');
    if (first6Zeros && (groups[5] === 'ffff' || groups[5] === '0000')) {
      const hi = parseInt(groups[6], 16);
      const lo = parseInt(groups[7], 16);
      const v4Str = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isBlockedIpv4(v4Str);
    }

    // 64:ff9b::/96 and 64:ff9b:1::/48 (NAT64)
    if (g0 === 0x0064 && g1 === 0xff9b) return true;
    // 100::/64 (discard)
    if (g0 === 0x0100 && g1 === 0 && parseInt(groups[2], 16) === 0 && parseInt(groups[3], 16) === 0) {
      return true;
    }
    // fc00::/7 (Unique local addresses: fc00..fdff)
    if ((g0 & 0xfe00) === 0xfc00) return true;
    // fe80::/10 (Link-local)
    if ((g0 & 0xffc0) === 0xfe80) return true;
    // fec0::/10 (Deprecated site-local)
    if ((g0 & 0xffc0) === 0xfec0) return true;
    // ff00::/8 (Multicast)
    if ((g0 & 0xff00) === 0xff00) return true;

    return false;
  }

  return true;
}

async function lookupWithTimeout(
  hostLower: string,
  dnsLookup: DnsLookupFn,
  timeoutMs: number,
): Promise<Array<{ address: string; family: number }>> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      dnsLookup(hostLower),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('DNS_TIMEOUT')), Math.max(100, timeoutMs));
      }),
    ]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

const EXACT_REDDIT_HOSTNAMES = new Set<string>([
  'reddit.com',
  'www.reddit.com',
  'old.reddit.com',
  'np.reddit.com',
  'redd.it',
]);

export function classifyUrlHostname(hostname: string): LinkRouteKind {
  const lower = hostname.trim().toLowerCase().replace(/\.+$/, '');
  if (EXACT_REDDIT_HOSTNAMES.has(lower)) {
    return 'reddit';
  }
  if (lower === 'news.ycombinator.com') {
    return 'hackernews';
  }
  return 'generic';
}

export function classifyUrl(rawUrl: string): LinkRouteKind {
  const parsed = new URL(rawUrl.trim());
  return classifyUrlHostname(parsed.hostname);
}

export function isRedditHostname(hostname: string): boolean {
  return classifyUrlHostname(hostname) === 'reddit';
}

export function isHackerNewsHostname(hostname: string): boolean {
  return classifyUrlHostname(hostname) === 'hackernews';
}

export async function validateSafeHttpUrl(
  rawUrl: string,
  dnsLookup: DnsLookupFn = defaultDnsLookup,
  options?: { route?: LinkRouteKind; timeoutMs?: number; startMs?: number },
): Promise<URL> {
  const startMs = options?.startMs ?? Date.now();
  const routeHint = options?.route;
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new LinkValidationError(INVALID_LINK_MESSAGE, {
      route: routeHint ?? 'generic',
      step: 'classify',
      durationMs: Date.now() - startMs,
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new LinkValidationError(INVALID_LINK_MESSAGE, {
      route: routeHint ?? 'generic',
      step: 'classify',
      durationMs: Date.now() - startMs,
    });
  }

  const route = routeHint ?? classifyUrlHostname(parsed.hostname);

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new LinkValidationError(INVALID_LINK_MESSAGE, {
      route,
      step: 'classify',
      durationMs: Date.now() - startMs,
    });
  }

  if (parsed.username || parsed.password || !parsed.hostname) {
    throw new LinkValidationError(INVALID_LINK_MESSAGE, {
      route,
      step: 'classify',
      durationMs: Date.now() - startMs,
    });
  }

  const hostLower = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    hostLower === 'localhost' ||
    hostLower.endsWith('.localhost') ||
    hostLower.endsWith('.local') ||
    hostLower.endsWith('.internal')
  ) {
    throw new LinkValidationError(INVALID_LINK_MESSAGE, {
      route,
      step: 'classify',
      durationMs: Date.now() - startMs,
    });
  }

  if (net.isIP(hostLower) !== 0) {
    if (isBlockedIp(hostLower)) {
      throw new LinkValidationError(INVALID_LINK_MESSAGE, {
        route,
        step: 'classify',
        durationMs: Date.now() - startMs,
      });
    }
    return parsed;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await lookupWithTimeout(
      hostLower,
      dnsLookup,
      options?.timeoutMs ?? STEP_TIMEOUT_MS,
    );
  } catch {
    throw new LinkFetchError(DNS_FAILURE_MESSAGE, 'DNS_FAILED', {
      route,
      step: 'dns',
      durationMs: Date.now() - startMs,
    });
  }

  if (!addresses || addresses.length === 0) {
    throw new LinkFetchError(DNS_FAILURE_MESSAGE, 'DNS_FAILED', {
      route,
      step: 'dns',
      durationMs: Date.now() - startMs,
    });
  }

  for (const entry of addresses) {
    if (isBlockedIp(entry.address)) {
      throw new LinkValidationError(INVALID_LINK_MESSAGE, {
        route,
        step: 'dns',
        durationMs: Date.now() - startMs,
      });
    }
  }

  return parsed;
}

export function extractHackerNewsItemId(url: URL): string | null {
  if (!isHackerNewsHostname(url.hostname)) {
    return null;
  }
  const rawId = (url.searchParams.get('id') || '').trim();
  return /^\d{1,12}$/.test(rawId) ? rawId : null;
}

export function isRedditShareUrl(url: URL): boolean {
  if (!isRedditHostname(url.hostname)) return false;
  return /^\/(?:r\/[^/]+\/)?s\/[a-z0-9_-]+(?:\/|$)/i.test(url.pathname);
}

export function extractRedditPostId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/\.+$/, '');
  if (host === 'redd.it') {
    const shortMatch = url.pathname.match(/^\/([a-z0-9]{4,12})(?:\/|$)/i);
    return shortMatch ? shortMatch[1] : null;
  }
  if (!isRedditHostname(host)) {
    return null;
  }
  const match = url.pathname.match(/\/comments\/([a-z0-9]{4,12})(?:\/|$)/i);
  return match ? match[1] : null;
}

interface HackerNewsAlgoliaItem {
  id?: number;
  title?: string | null;
  url?: string | null;
  author?: string | null;
  points?: number | null;
  text?: string | null;
  type?: string | null;
  children?: HackerNewsAlgoliaItem[] | null;
}

function cleanHackerNewsHtml(rawHtml: string | null | undefined): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  const withBreaks = rawHtml
    .replace(/<p\b[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n');
  const $ = cheerio.load(withBreaks);
  const decoded = $.root().text();
  return decoded
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function flattenHackerNewsItem(item: HackerNewsAlgoliaItem): string {
  const lines: string[] = [];
  const title = typeof item.title === 'string' ? normalizeWhitespace(item.title) : '';
  const postAuthor =
    typeof item.author === 'string' && item.author.trim() ? item.author.trim() : null;
  const postPoints = typeof item.points === 'number' ? item.points : null;

  if (title) {
    lines.push(title);
  }
  const metaParts: string[] = [];
  if (postAuthor) metaParts.push(`by ${postAuthor}`);
  if (postPoints !== null) metaParts.push(`${postPoints} pts`);
  if (metaParts.length > 0) {
    lines.push(metaParts.join(' · '));
  }

  const body = cleanHackerNewsHtml(item.text);
  if (body) {
    lines.push('');
    lines.push(body);
  }

  const walkChildren = (children: HackerNewsAlgoliaItem[] | null | undefined, depth: number) => {
    if (!Array.isArray(children) || children.length === 0) return;
    for (const child of children) {
      if (!child || typeof child !== 'object') continue;
      const commentBody = cleanHackerNewsHtml(child.text);
      if (commentBody && commentBody !== '[deleted]' && commentBody !== '[dead]') {
        const author =
          typeof child.author === 'string' && child.author.trim()
            ? child.author.trim()
            : 'user';
        const indent = '  '.repeat(Math.min(depth, 4));
        const ptsPrefix = typeof child.points === 'number' ? `(${child.points} pts) ` : '';
        const collapsedComment = commentBody.replace(/\n+/g, ' ');
        lines.push(`${indent}- ${ptsPrefix}${author}: ${collapsedComment}`);
      }
      if (Array.isArray(child.children) && child.children.length > 0) {
        walkChildren(child.children, depth + 1);
      }
    }
  };

  if (Array.isArray(item.children) && item.children.length > 0) {
    lines.push('');
    walkChildren(item.children, 0);
  }

  return truncateThreadInput(lines.join('\n').trim()).text.slice(0, MAX_THREAD_CHARS);
}

interface RedditMediaMetadataItem {
  status?: string;
  e?: string;
  hlsUrl?: string;
  dashUrl?: string;
  s?: {
    u?: string;
    gif?: string;
    mp4?: string;
    x?: number;
    y?: number;
  };
}

interface RedditVideoInfo {
  fallback_url?: string;
  hls_url?: string;
  dash_url?: string;
  scrubber_media_url?: string;
  width?: number;
  height?: number;
  duration?: number;
  is_gif?: boolean;
}

interface RedditOembedInfo {
  provider_name?: string;
  title?: string;
  thumbnail_url?: string;
  html?: string;
  width?: number;
  height?: number;
}

interface RedditMediaContainer {
  reddit_video?: RedditVideoInfo;
  oembed?: RedditOembedInfo;
  type?: string;
}

interface RedditPostData {
  title?: string;
  selftext?: string;
  url?: string;
  url_overridden_by_dest?: string;
  is_video?: boolean;
  media?: RedditMediaContainer | null;
  secure_media?: RedditMediaContainer | null;
  crosspost_parent_list?: RedditPostData[];
  preview?: {
    images?: Array<{
      source?: {
        url?: string;
      };
    }>;
    reddit_video_preview?: RedditVideoInfo;
  };
  media_metadata?: Record<string, RedditMediaMetadataItem>;
}

interface RedditThing {
  kind?: string;
  data?: RedditPostData & {
    body?: string;
    score?: number;
    author?: string;
    replies?: RedditListing | '' | null;
    children?: RedditThing[];
  };
}

interface RedditListing {
  kind?: string;
  data?: {
    children?: RedditThing[];
  };
}

export function extractRedditThreadText(payload: unknown): string {
  if (!Array.isArray(payload) || payload.length === 0) {
    return '';
  }

  const lines: string[] = [];
  const postListing = payload[0] as RedditListing;
  const postData = postListing?.data?.children?.[0]?.data;

  if (postData?.title) {
    lines.push(normalizeWhitespace(postData.title));
  }
  if (postData?.selftext) {
    const body = normalizeWhitespace(postData.selftext);
    if (body) {
      lines.push('');
      lines.push(body);
    }
  }

  const commentsListing = payload[1] as RedditListing | undefined;
  const topComments = commentsListing?.data?.children ?? [];

  const walkComments = (children: RedditThing[], depth: number) => {
    for (const child of children) {
      if (child.kind !== 't1' || !child.data) continue;
      const rawBody = child.data.body;
      if (typeof rawBody === 'string') {
        const cleaned = normalizeWhitespace(rawBody);
        if (cleaned && cleaned !== '[deleted]' && cleaned !== '[removed]') {
          const score = typeof child.data.score === 'number' ? child.data.score : 0;
          const rawAuthor = typeof child.data.author === 'string' ? child.data.author.trim() : '';
          const authorTag =
            rawAuthor && rawAuthor !== '[deleted]' && rawAuthor !== '[removed]'
              ? rawAuthor.startsWith('u/')
                ? ` ${rawAuthor}:`
                : ` u/${rawAuthor}:`
              : '';
          const indent = '  '.repeat(Math.min(depth, 3));
          lines.push(`${indent}- (${score} pts)${authorTag} ${cleaned}`);
        }
      }
      if (
        child.data.replies &&
        typeof child.data.replies === 'object' &&
        Array.isArray(child.data.replies.data?.children)
      ) {
        walkComments(child.data.replies.data.children, depth + 1);
      }
    }
  };

  if (topComments.length > 0) {
    lines.push('');
    walkComments(topComments, 0);
  }

  return lines.join('\n').trim();
}

export function extractHtmlText(html: string): string {
  const $ = cheerio.load(html);

  $(
    [
      'script',
      'style',
      'noscript',
      'svg',
      'iframe',
      'nav',
      'footer',
      'header',
      'aside',
      '[role="navigation"]',
      '[role="banner"]',
      '[role="contentinfo"]',
      '.ad',
      '.ads',
      '.advertisement',
      '[class*="cookie"]',
      '[id*="cookie"]',
    ].join(', '),
  ).remove();

  const title = normalizeWhitespace($('title').first().text());
  const candidates = [$('main').first(), $('article').first(), $('[role="main"]').first()];
  let mainText = '';
  for (const el of candidates) {
    if (el.length > 0) {
      const candidateText = normalizeWhitespace(el.text());
      if (candidateText.length >= 200) {
        mainText = candidateText;
        break;
      }
    }
  }

  if (!mainText) {
    mainText = normalizeWhitespace($('body').text() || $.root().text());
  }

  if (title && mainText && !mainText.toLowerCase().startsWith(title.toLowerCase())) {
    return `${title}\n\n${mainText}`;
  }

  return mainText || title;
}

function normalizeSafeMediaUrl(rawUrl: string | undefined, baseUrl?: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const unescaped = rawUrl.replace(/&amp;/g, '&').trim();
  if (!unescaped) return null;

  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(unescaped, baseUrl) : new URL(unescaped);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const hostLower = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    hostLower === 'localhost' ||
    hostLower.endsWith('.localhost') ||
    hostLower.endsWith('.local') ||
    hostLower.endsWith('.internal') ||
    (net.isIP(hostLower) !== 0 && isBlockedIp(hostLower))
  ) {
    return null;
  }

  return parsed.toString();
}

const normalizeSafeImageUrl = normalizeSafeMediaUrl;

function looksLikeDirectImageUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();
    if (/\.gifv(?:$|\?)/i.test(pathLower)) return false;
    return (
      /\.(?:png|jpe?g|webp|gif)(?:$|\?)/i.test(pathLower) ||
      host === 'i.redd.it' ||
      host === 'preview.redd.it' ||
      host === 'i.imgur.com'
    );
  } catch {
    return false;
  }
}

export function extractRedditImagesFromPostData(
  postData: RedditPostData | undefined,
  maxImages: number = 6,
): ThreadImage[] {
  if (!postData) return [];
  const altBase = normalizeWhitespace(postData.title || '') || 'Thread image';
  const seen = new Set<string>();
  const images: ThreadImage[] = [];

  const pushUrl = (candidate: string | undefined, label?: string) => {
    if (images.length >= maxImages) return;
    const normalized = normalizeSafeImageUrl(candidate);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    images.push({
      url: normalized,
      alt: label || altBase,
    });
  };

  const sources = [postData, ...(postData.crosspost_parent_list ?? [])];
  for (const source of sources) {
    if (images.length >= maxImages) break;
    if (source.media_metadata && typeof source.media_metadata === 'object') {
      for (const item of Object.values(source.media_metadata)) {
        if (item?.status && item.status !== 'valid') continue;
        pushUrl(item?.s?.u || item?.s?.gif, altBase);
      }
    }

    const candidateDirect = source.url_overridden_by_dest || source.url;
    if (candidateDirect && looksLikeDirectImageUrl(candidateDirect)) {
      pushUrl(candidateDirect, altBase);
    }

    if (Array.isArray(source.preview?.images)) {
      for (const img of source.preview.images) {
        pushUrl(img?.source?.url, altBase);
      }
    }
  }

  return images;
}

export function extractRedditImages(payload: unknown, maxImages: number = 6): ThreadImage[] {
  if (!Array.isArray(payload) || payload.length === 0) {
    return [];
  }
  const postListing = payload[0] as RedditListing;
  const postData = postListing?.data?.children?.[0]?.data;
  return extractRedditImagesFromPostData(postData, maxImages);
}

function videoDedupeKey(video: ThreadVideo): string {
  if (video.embedUrl) return video.embedUrl;
  try {
    const parsed = new URL(video.url);
    parsed.searchParams.delete('source');
    return parsed.toString();
  } catch {
    return video.url;
  }
}

function sanitizeThreadVideo(video: ThreadVideo, baseUrl?: string): ThreadVideo | null {
  const safeUrl = normalizeSafeMediaUrl(video.url, baseUrl);
  if (!safeUrl) return null;

  const safeEmbed = video.embedUrl ? normalizeSafeMediaUrl(video.embedUrl, baseUrl) : undefined;
  if (video.embedUrl && !safeEmbed) return null;

  const safeHls = video.hlsUrl ? normalizeSafeMediaUrl(video.hlsUrl, baseUrl) : undefined;
  if (video.hlsUrl && !safeHls) return null;

  const safeAudio = video.audioUrl ? normalizeSafeMediaUrl(video.audioUrl, baseUrl) : undefined;
  if (video.audioUrl && !safeAudio) return null;

  const safePoster = video.posterUrl ? normalizeSafeMediaUrl(video.posterUrl, baseUrl) : undefined;

  return {
    ...video,
    url: safeUrl,
    ...(safeEmbed ? { embedUrl: safeEmbed } : {}),
    ...(safeHls ? { hlsUrl: safeHls } : {}),
    ...(safeAudio ? { audioUrl: safeAudio } : {}),
    ...(safePoster ? { posterUrl: safePoster } : {}),
  };
}

function parseIso8601DurationSeconds(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (typeof raw !== 'string') return undefined;
  const match = raw.trim().match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!match) return undefined;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  const total = Math.round(hours * 3600 + mins * 60 + secs);
  return total > 0 ? total : undefined;
}

export function extractRedditVideosFromPostData(
  postData: RedditPostData | undefined,
  maxVideos: number = 6,
): ThreadVideo[] {
  if (!postData) return [];
  const defaultTitle = normalizeWhitespace(postData.title || '') || 'Reddit video';
  const seen = new Set<string>();
  const videos: ThreadVideo[] = [];

  const pushVideo = (candidate: ThreadVideo | null) => {
    if (!candidate || videos.length >= maxVideos) return;
    const sanitized = sanitizeThreadVideo(candidate);
    if (!sanitized) return;
    const key = videoDedupeKey(sanitized);
    if (seen.has(key)) return;
    seen.add(key);
    videos.push(sanitized);
  };

  const sources = [postData, ...(postData.crosspost_parent_list ?? [])];

  for (const source of sources) {
    if (videos.length >= maxVideos) break;
    const sourceTitle = normalizeWhitespace(source.title || '') || defaultTitle;
    const previewPoster =
      normalizeSafeMediaUrl(source.preview?.images?.[0]?.source?.url) ?? undefined;

    const redditVideoCandidates = [
      source.secure_media?.reddit_video,
      source.media?.reddit_video,
      source.preview?.reddit_video_preview,
    ];

    for (const rv of redditVideoCandidates) {
      if (!rv) continue;
      const safeFallback = normalizeSafeMediaUrl(rv.fallback_url);
      const safeHls = normalizeSafeMediaUrl(rv.hls_url);
      const primaryUrl = safeFallback || safeHls;
      if (!primaryUrl) continue;
      pushVideo({
        url: primaryUrl,
        title: sourceTitle,
        kind: safeFallback ? 'direct' : 'hls',
        ...(safeHls ? { hlsUrl: safeHls } : {}),
        posterUrl: previewPoster,
        sourceHost: 'v.redd.it',
        ...(typeof rv.width === 'number' && rv.width > 0 ? { width: Math.round(rv.width) } : {}),
        ...(typeof rv.height === 'number' && rv.height > 0 ? { height: Math.round(rv.height) } : {}),
        ...(typeof rv.duration === 'number' && rv.duration > 0
          ? { durationSec: Math.round(rv.duration) }
          : {}),
        ...(rv.is_gif ? { isGif: true, hasAudio: false } : {}),
      });
    }

    if (source.media_metadata && typeof source.media_metadata === 'object') {
      for (const item of Object.values(source.media_metadata)) {
        if (item?.status && item.status !== 'valid') continue;
        const itemPoster = normalizeSafeMediaUrl(item?.s?.u) ?? previewPoster;
        if (item?.s?.mp4) {
          const safeMp4 = normalizeSafeMediaUrl(item.s.mp4);
          if (safeMp4) {
            pushVideo({
              url: safeMp4,
              title: sourceTitle,
              kind: 'direct',
              posterUrl: itemPoster,
              sourceHost: 'i.redd.it',
              ...(typeof item.s.x === 'number' && item.s.x > 0 ? { width: Math.round(item.s.x) } : {}),
              ...(typeof item.s.y === 'number' && item.s.y > 0 ? { height: Math.round(item.s.y) } : {}),
              ...(item.e === 'AnimatedImage' ? { isGif: true } : {}),
            });
          }
        } else if (item?.hlsUrl) {
          const safeHls = normalizeSafeMediaUrl(item.hlsUrl);
          if (safeHls) {
            pushVideo({
              url: safeHls,
              title: sourceTitle,
              kind: 'hls',
              posterUrl: itemPoster,
              sourceHost: 'v.redd.it',
            });
          }
        }
      }
    }

    const externalUrl = normalizeSafeMediaUrl(source.url_overridden_by_dest || source.url);
    if (externalUrl) {
      const classified = classifyVideoUrl(externalUrl, sourceTitle, { posterUrl: previewPoster });
      if (classified) pushVideo(classified);
    }

    for (const oembed of [source.secure_media?.oembed, source.media?.oembed]) {
      if (!oembed?.html) continue;
      const $embed = cheerio.load(oembed.html);
      const iframeSrc = normalizeSafeMediaUrl($embed('iframe').attr('src'));
      if (!iframeSrc) continue;
      const oembedPoster = normalizeSafeMediaUrl(oembed.thumbnail_url) ?? previewPoster;
      const classified = classifyVideoUrl(
        iframeSrc,
        normalizeWhitespace(oembed.title || '') || sourceTitle,
        {
          posterUrl: oembedPoster,
          width: oembed.width,
          height: oembed.height,
        },
      );
      if (classified) pushVideo(classified);
    }

    if (typeof source.selftext === 'string' && source.selftext.includes('http')) {
      for (const found of extractVideoUrlsFromText(source.selftext, maxVideos)) {
        pushVideo({
          ...found,
          title: found.title || sourceTitle,
        });
      }
    }
  }

  return videos;
}

export function extractRedditVideos(payload: unknown, maxVideos: number = 6): ThreadVideo[] {
  if (!Array.isArray(payload) || payload.length === 0) {
    return [];
  }
  const postListing = payload[0] as RedditListing;
  const postData = postListing?.data?.children?.[0]?.data;
  const videos = extractRedditVideosFromPostData(postData, maxVideos);
  if (videos.length >= maxVideos) {
    return videos;
  }

  const seen = new Set(videos.map(videoDedupeKey));
  const commentsListing = payload[1] as RedditListing | undefined;
  const topComments = commentsListing?.data?.children ?? [];

  let scannedComments = 0;
  const walkComments = (children: RedditThing[]) => {
    for (const child of children) {
      if (videos.length >= maxVideos || scannedComments >= 200) return;
      if (child.kind !== 't1' || !child.data) continue;
      scannedComments += 1;

      const body = child.data.body;
      if (
        typeof body === 'string' &&
        body.includes('http') &&
        body !== '[deleted]' &&
        body !== '[removed]'
      ) {
        const author =
          typeof child.data.author === 'string' &&
          child.data.author.trim() &&
          child.data.author !== '[deleted]' &&
          child.data.author !== '[removed]'
            ? `u/${child.data.author.trim().replace(/^u\//, '')}`
            : null;
        for (const candidate of extractVideoUrlsFromText(body, maxVideos - videos.length)) {
          const withTitle: ThreadVideo = {
            ...candidate,
            title: author ? `${candidate.title} (${author})` : candidate.title,
          };
          const sanitized = sanitizeThreadVideo(withTitle);
          if (!sanitized) continue;
          const key = videoDedupeKey(sanitized);
          if (seen.has(key)) continue;
          seen.add(key);
          videos.push(sanitized);
          if (videos.length >= maxVideos) return;
        }
      }

      if (
        child.data.replies &&
        typeof child.data.replies === 'object' &&
        Array.isArray(child.data.replies.data?.children)
      ) {
        walkComments(child.data.replies.data.children);
      }
    }
  };

  walkComments(topComments);
  return videos;
}

export function extractAudioUrlFromDashMpd(
  mpdXml: string,
  baseUrl: string,
): { hasAudio: boolean; audioUrl: string | null } | null {
  if (!mpdXml || !/<MPD\b/i.test(mpdXml)) {
    return null;
  }

  const $ = cheerio.load(mpdXml, { xmlMode: true });
  const candidates: Array<{ url: string; bandwidth: number }> = [];

  $('AdaptationSet').each((_idx, el) => {
    const $set = $(el);
    const contentType = ($set.attr('contentType') || '').toLowerCase();
    const setMime = ($set.attr('mimeType') || '').toLowerCase();
    const hasAudioRep = $set
      .find('Representation')
      .toArray()
      .some((rep) => ($(rep).attr('mimeType') || '').toLowerCase().startsWith('audio/'));
    const hasAudioConfig = $set.find('AudioChannelConfiguration').length > 0;

    if (
      contentType !== 'audio' &&
      !setMime.startsWith('audio/') &&
      !hasAudioRep &&
      !hasAudioConfig
    ) {
      return;
    }

    $set.find('Representation').each((_rIdx, rep) => {
      const $rep = $(rep);
      const baseText = normalizeWhitespace($rep.find('BaseURL').first().text());
      if (!baseText) return;
      const safeAudio = normalizeSafeMediaUrl(baseText, baseUrl);
      if (!safeAudio) return;
      const bw = Number($rep.attr('bandwidth') || '0');
      candidates.push({
        url: safeAudio,
        bandwidth: Number.isFinite(bw) ? bw : 0,
      });
    });

    if ($set.find('Representation').length === 0) {
      const setBaseText = normalizeWhitespace($set.children('BaseURL').first().text());
      const safeAudio = normalizeSafeMediaUrl(setBaseText, baseUrl);
      if (safeAudio) {
        candidates.push({ url: safeAudio, bandwidth: 0 });
      }
    }
  });

  if (candidates.length === 0) {
    return { hasAudio: false, audioUrl: null };
  }

  candidates.sort((a, b) => b.bandwidth - a.bandwidth);
  return { hasAudio: true, audioUrl: candidates[0].url };
}

function collectRedditDashUrls(payload: unknown): Map<string, string> {
  const dashById = new Map<string, string>();
  if (!Array.isArray(payload) || payload.length === 0) return dashById;
  const postData = (payload[0] as RedditListing)?.data?.children?.[0]?.data;
  if (!postData) return dashById;

  const sources = [postData, ...(postData.crosspost_parent_list ?? [])];
  for (const source of sources) {
    const rvs = [
      source.secure_media?.reddit_video,
      source.media?.reddit_video,
      source.preview?.reddit_video_preview,
    ];
    for (const rv of rvs) {
      if (!rv?.dash_url) continue;
      const safeDash = normalizeSafeMediaUrl(rv.dash_url);
      if (!safeDash) continue;
      try {
        const parsed = new URL(safeDash);
        if (parsed.hostname.toLowerCase() !== 'v.redd.it') continue;
      } catch {
        continue;
      }
      const id = extractRedditVideoId(safeDash);
      if (id && !dashById.has(id)) {
        dashById.set(id, safeDash);
      }
    }
  }
  return dashById;
}

export async function resolveRedditVideoAudioUrls(
  videos: ThreadVideo[],
  fetchFn: typeof fetch = fetch,
  payload?: unknown,
): Promise<ThreadVideo[]> {
  const hasRedditVideo = videos.some(
    (v) => v.sourceHost === 'v.redd.it' && !v.isGif && v.hasAudio !== false,
  );
  if (!hasRedditVideo) return videos;

  const dashById = collectRedditDashUrls(payload);

  return Promise.all(
    videos.map(async (video): Promise<ThreadVideo> => {
      if (video.sourceHost !== 'v.redd.it' || video.isGif || video.hasAudio === false) {
        return video;
      }
      const id = extractRedditVideoId(video.url);
      if (!id) return video;

      const dashUrl = dashById.get(id) ?? `https://v.redd.it/${id}/DASHPlaylist.mpd`;
      try {
        const mpdRes = await fetchFn(dashUrl, {
          method: 'GET',
          signal: AbortSignal.timeout(2_000),
          headers: { 'User-Agent': REDDIT_USER_AGENT },
        });
        if (mpdRes.ok) {
          const mpdText = await readResponseWithLimit(mpdRes, 128 * 1024);
          const parsedMpd = extractAudioUrlFromDashMpd(mpdText, dashUrl);
          if (parsedMpd) {
            if (parsedMpd.hasAudio && parsedMpd.audioUrl) {
              return { ...video, hasAudio: true, audioUrl: parsedMpd.audioUrl };
            }
            const nextVideo: ThreadVideo = { ...video, hasAudio: false };
            delete nextVideo.audioUrl;
            return nextVideo;
          }
        }
      } catch {
        // Fall through to fast HEAD probe below
      }

      const candidates = deriveRedditAudioCandidates(video.url);
      try {
        const checks = await Promise.all(
          candidates.map(async (candidate) => {
            try {
              const res = await fetchFn(candidate, {
                method: 'HEAD',
                signal: AbortSignal.timeout(1_500),
                headers: { 'User-Agent': REDDIT_USER_AGENT },
              });
              return res.ok ? candidate : null;
            } catch {
              return null;
            }
          }),
        );
        const matched = checks.find((c): c is string => Boolean(c));
        if (matched) {
          return { ...video, hasAudio: true, audioUrl: matched };
        }
      } catch {
        // Ignore probe failures and keep existing metadata
      }

      return video;
    }),
  );
}

export function extractHtmlImages(
  html: string,
  baseUrl: string,
  maxImages: number = 6,
): ThreadImage[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const images: ThreadImage[] = [];

  const addCandidate = (rawSrc: string | undefined, rawAlt?: string) => {
    if (images.length >= maxImages) return;
    const normalized = normalizeSafeImageUrl(rawSrc, baseUrl);
    if (!normalized || seen.has(normalized)) return;
    if (/favicon|sprite|spacer|pixel|avatar|emoji|icon/i.test(normalized)) return;
    seen.add(normalized);
    images.push({
      url: normalized,
      alt: normalizeWhitespace(rawAlt || '') || 'Article image',
    });
  };

  addCandidate(
    $('meta[property="og:image"]').attr('content') ||
      $('meta[name="twitter:image"]').attr('content'),
    $('title').first().text(),
  );

  const scope = $('main, article, [role="main"]');
  const imgEls = scope.length > 0 ? scope.find('img') : $('body img');
  imgEls.each((_idx, el) => {
    if (images.length >= maxImages) return;
    const widthAttr = Number($(el).attr('width'));
    const heightAttr = Number($(el).attr('height'));
    if (
      (Number.isFinite(widthAttr) && widthAttr > 0 && widthAttr < 48) ||
      (Number.isFinite(heightAttr) && heightAttr > 0 && heightAttr < 48)
    ) {
      return;
    }
    const src = $(el).attr('src') || $(el).attr('data-src');
    addCandidate(src, $(el).attr('alt'));
  });

  return images;
}

export function extractHtmlVideos(
  html: string,
  baseUrl: string,
  maxVideos: number = 6,
): ThreadVideo[] {
  const $ = cheerio.load(html);
  const pageTitle = normalizeWhitespace($('title').first().text()) || 'Page video';
  const ogPoster =
    normalizeSafeMediaUrl(
      $('meta[property="og:image"]').attr('content') ||
        $('meta[name="twitter:image"]').attr('content'),
      baseUrl,
    ) ?? undefined;
  const ogVideoType = $('meta[property="og:video:type"]').attr('content')?.trim() || undefined;

  const seen = new Set<string>();
  const videos: ThreadVideo[] = [];

  const pushVideo = (candidate: ThreadVideo | null) => {
    if (!candidate || videos.length >= maxVideos) return;
    const sanitized = sanitizeThreadVideo(candidate, baseUrl);
    if (!sanitized) return;
    const key = videoDedupeKey(sanitized);
    if (seen.has(key)) return;
    seen.add(key);
    videos.push(sanitized);
  };

  // 1. OpenGraph & Twitter video meta tags
  const metaVideoUrls = [
    $('meta[property="og:video:secure_url"]').attr('content'),
    $('meta[property="og:video:url"]').attr('content'),
    $('meta[property="og:video"]').attr('content'),
    $('meta[name="twitter:player:stream"]').attr('content'),
    $('meta[name="twitter:player"]').attr('content'),
  ];
  for (const rawMetaUrl of metaVideoUrls) {
    if (videos.length >= maxVideos) break;
    const normalized = normalizeSafeMediaUrl(rawMetaUrl, baseUrl);
    if (!normalized) continue;
    const classified = classifyVideoUrl(normalized, pageTitle, {
      posterUrl: ogPoster,
      mimeType: ogVideoType,
    });
    if (classified) {
      pushVideo(classified);
    }
  }

  // 2. JSON-LD VideoObject nodes
  $('script[type="application/ld+json"]').each((_idx, el) => {
    if (videos.length >= maxVideos) return;
    const rawJson = $(el).text();
    if (!rawJson || !rawJson.includes('VideoObject')) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      return;
    }

    const walkJsonLd = (node: unknown) => {
      if (videos.length >= maxVideos || !node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const item of node) walkJsonLd(item);
        return;
      }
      const record = node as Record<string, unknown>;
      const nodeType = record['@type'];
      const isVideoObject =
        nodeType === 'VideoObject' ||
        (Array.isArray(nodeType) && nodeType.includes('VideoObject'));

      if (isVideoObject) {
        const ldTitle =
          typeof record.name === 'string' && normalizeWhitespace(record.name)
            ? normalizeWhitespace(record.name)
            : pageTitle;
        let ldPoster = ogPoster;
        const thumb = record.thumbnailUrl;
        if (typeof thumb === 'string') {
          ldPoster = normalizeSafeMediaUrl(thumb, baseUrl) ?? ldPoster;
        } else if (Array.isArray(thumb) && typeof thumb[0] === 'string') {
          ldPoster = normalizeSafeMediaUrl(thumb[0], baseUrl) ?? ldPoster;
        } else if (thumb && typeof thumb === 'object' && typeof (thumb as { url?: unknown }).url === 'string') {
          ldPoster = normalizeSafeMediaUrl((thumb as { url: string }).url, baseUrl) ?? ldPoster;
        }
        const durationSec = parseIso8601DurationSeconds(record.duration);
        const encodingFormat =
          typeof record.encodingFormat === 'string' ? record.encodingFormat : undefined;

        if (typeof record.contentUrl === 'string') {
          const safeContent = normalizeSafeMediaUrl(record.contentUrl, baseUrl);
          if (safeContent) {
            const classified =
              classifyVideoUrl(safeContent, ldTitle, {
                posterUrl: ldPoster,
                durationSec,
                mimeType: encodingFormat,
              }) ??
              (!/\.(?:html?|php)(?:$|\?)/i.test(safeContent)
                ? {
                    url: safeContent,
                    title: ldTitle,
                    kind: 'direct' as const,
                    posterUrl: ldPoster,
                    sourceHost: new URL(safeContent).hostname.replace(/^www\./i, ''),
                    ...(durationSec ? { durationSec } : {}),
                  }
                : null);
            pushVideo(classified);
          }
        }
        if (typeof record.embedUrl === 'string') {
          const safeEmbed = normalizeSafeMediaUrl(record.embedUrl, baseUrl);
          if (safeEmbed) {
            pushVideo(
              classifyVideoUrl(safeEmbed, ldTitle, {
                posterUrl: ldPoster,
                durationSec,
              }),
            );
          }
        }
      }

      for (const value of Object.values(record)) {
        if (value && typeof value === 'object') {
          walkJsonLd(value);
        }
      }
    };

    walkJsonLd(parsed);
  });

  // 3. Native HTML <video> and <source> elements
  const scope = $('main, article, [role="main"]');
  const videoEls = scope.length > 0 ? scope.find('video') : $('body video');
  videoEls.each((_idx, el) => {
    if (videos.length >= maxVideos) return;
    const $video = $(el);
    const poster =
      normalizeSafeMediaUrl($video.attr('poster'), baseUrl) ?? ogPoster;
    const videoTitle =
      normalizeWhitespace($video.attr('title') || $video.attr('aria-label') || '') || pageTitle;

    const candidates: Array<{ src: string; type?: string }> = [];
    const directSrc = $video.attr('src') || $video.attr('data-src');
    if (directSrc) {
      candidates.push({ src: directSrc });
    }
    $video.find('source').each((_sIdx, sEl) => {
      const sSrc = $(sEl).attr('src') || $(sEl).attr('data-src');
      if (sSrc) {
        candidates.push({ src: sSrc, type: $(sEl).attr('type') });
      }
    });

    // Prefer MP4/WebM over HLS if a single <video> lists multiple <source> fallbacks
    candidates.sort((a, b) => {
      const aHls = /\.m3u8/i.test(a.src) || /mpegurl/i.test(a.type || '') ? 1 : 0;
      const bHls = /\.m3u8/i.test(b.src) || /mpegurl/i.test(b.type || '') ? 1 : 0;
      return aHls - bHls;
    });

    for (const candidate of candidates) {
      const normalized = normalizeSafeMediaUrl(candidate.src, baseUrl);
      if (!normalized) continue;
      const classified =
        classifyVideoUrl(normalized, videoTitle, {
          posterUrl: poster,
          mimeType: candidate.type || 'video/mp4',
        }) ??
        {
          url: normalized,
          title: videoTitle,
          kind: 'direct' as const,
          posterUrl: poster,
          sourceHost: new URL(normalized).hostname.replace(/^www\./i, ''),
        };
      pushVideo(classified);
      break;
    }
  });

  // 4. Video embed <iframe> elements (strictly recognized video hosts only)
  const iframeEls = scope.length > 0 ? scope.find('iframe') : $('body iframe');
  iframeEls.each((_idx, el) => {
    if (videos.length >= maxVideos) return;
    const $iframe = $(el);
    const rawSrc = $iframe.attr('src') || $iframe.attr('data-src');
    const normalized = normalizeSafeMediaUrl(rawSrc, baseUrl);
    if (!normalized) return;
    const iframeTitle =
      normalizeWhitespace($iframe.attr('title') || '') || pageTitle;
    const classified = classifyVideoUrl(normalized, iframeTitle, { posterUrl: ogPoster });
    if (classified && classified.kind === 'embed') {
      pushVideo(classified);
    }
  });

  return videos;
}

async function readResponseWithLimit(
  response: Response,
  maxBytes: number,
): Promise<string> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new LinkFetchError();
    }
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new LinkFetchError();
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new LinkFetchError();
      }
      chunks.push(value);
    }
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

export interface FetchThreadResult {
  status: 'ok' | 'needs_mature';
  text: string;
  sourceText: string;
  title: string;
  source: string;
  sourceLabel: string;
  over18: boolean;
  charCount: number;
  images: ThreadImage[];
  videos: ThreadVideo[];
  estimatedComments: number;
  route: LinkRouteKind;
  step: LinkFetchStep;
  httpStatus?: number;
  durationMs: number;
  isNewThread?: boolean;
  sourceNote?: string;
  postId?: string;
  holdId?: string;
}

export interface HeldMatureThread {
  holdId: string;
  postId?: string;
  title: string;
  source: string;
  sourceNote?: string;
  sourceText: string;
  images: ThreadImage[];
  videos: ThreadVideo[];
  estimatedComments: number;
  isNewThread?: boolean;
  createdAt: number;
  expiresAt: number;
}

const linkResultCache = new Map<string, { value: FetchThreadResult; expiresAt: number }>();
const inFlightLinkFetches = new Map<string, Promise<FetchThreadResult>>();
const heldMatureThreads = new Map<string, HeldMatureThread>();

function pruneExpiredHeldThreads(): void {
  const now = Date.now();
  for (const [id, entry] of heldMatureThreads.entries()) {
    if (now > entry.expiresAt) {
      heldMatureThreads.delete(id);
    }
  }
}

export function holdMatureThread(
  entry: Omit<HeldMatureThread, 'holdId' | 'createdAt' | 'expiresAt'>,
  ttlMs: number = HELD_THREAD_TTL_MS,
): string {
  pruneExpiredHeldThreads();
  if (heldMatureThreads.size >= HELD_THREAD_MAX_ENTRIES) {
    const oldest = heldMatureThreads.keys().next().value;
    if (oldest) heldMatureThreads.delete(oldest);
  }
  const holdId = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  heldMatureThreads.set(holdId, {
    ...entry,
    holdId,
    createdAt: now,
    expiresAt: now + ttlMs,
  });
  return holdId;
}

export function getHeldMatureThread(holdId: string): HeldMatureThread | null {
  pruneExpiredHeldThreads();
  const entry = heldMatureThreads.get(holdId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    heldMatureThreads.delete(holdId);
    return null;
  }
  return entry;
}

export function discardHeldMatureThread(holdId: string): boolean {
  return heldMatureThreads.delete(holdId);
}

function getCachedLinkResult(key: string): FetchThreadResult | null {
  const entry = linkResultCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    linkResultCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedLinkResult(key: string, value: FetchThreadResult): void {
  if (linkResultCache.size >= LINK_CACHE_MAX_ENTRIES) {
    const oldestKey = linkResultCache.keys().next().value;
    if (oldestKey) linkResultCache.delete(oldestKey);
  }
  linkResultCache.set(key, {
    value,
    expiresAt: Date.now() + LINK_CACHE_TTL_MS,
  });
}

export function clearLinkCacheForTests(): void {
  linkResultCache.clear();
  inFlightLinkFetches.clear();
  heldMatureThreads.clear();
}

export function hasRedditLoginOrAgeGateWording(text: string): boolean {
  const lower = text.toLowerCase();
  const gatePhrases = [
    'log in',
    'over 18',
    'nsfw',
    'confirm your age',
    'adult content',
  ];
  return gatePhrases.some((phrase) => lower.includes(phrase));
}

export function looksLikeGenericLoginOrAgeWall(text: string, status?: number): boolean {
  const trimmed = text.trim();
  if (status === 401 && trimmed.length < 400) return true;
  if (trimmed.length >= 600) return false;
  const lower = trimmed.toLowerCase();
  const patterns = [
    'log in to continue',
    'sign in to continue',
    'sign in to view',
    'create a free account',
    'subscribe to read',
    'confirm your age',
    'you must be 18',
    'are you over 18',
    'enable javascript and cookies',
    'verify you are human',
    'adult content',
  ];
  return patterns.some((p) => lower.includes(p));
}

export function looksLikeRedditPostWithComments(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < REDDIT_MIN_TAVILY_CHARS) {
    return false;
  }

  const lower = trimmed.toLowerCase();
  const blockSignals = [
    'whoa there, pardner',
    "you've been blocked",
    'your request has been blocked',
    'please wait a moment',
    'enable javascript and cookies',
    'prove you are human',
  ];
  if (blockSignals.some((sig) => lower.includes(sig)) && trimmed.length < 1800) {
    return false;
  }

  const nonEmptyLines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length < 5) {
    return false;
  }

  const hasAuthorOrThreadSignal =
    /(?:^|\s)(?:u|r)\/[a-z0-9_-]+/i.test(trimmed) ||
    /\b(?:\d+\s*(?:pts?|points?|upvotes?|comments?|replies)|ago)\b/i.test(trimmed) ||
    /(?:^|\n)\s*(?:[-•*]|#{1,4})\s+/.test(trimmed);

  return hasAuthorOrThreadSignal;
}

export async function fetchViaTavilyExtract(
  targetUrl: string,
  tavilyApiKey: string,
  fetchFn: typeof fetch = fetch,
  options?: { extractDepth?: 'basic' | 'advanced'; timeoutMs?: number },
): Promise<string | null> {
  const apiKey = tavilyApiKey.trim();
  if (!apiKey) return null;

  const extractDepth = options?.extractDepth ?? 'basic';
  const timeoutMs = Math.max(500, Math.min(STEP_TIMEOUT_MS, options?.timeoutMs ?? STEP_TIMEOUT_MS));

  try {
    const res = await fetchFn(TAVILY_EXTRACT_ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        urls: [targetUrl],
        extract_depth: extractDepth,
      }),
    });
    if (!res.ok) return null;
    const raw = await readResponseWithLimit(res, MAX_RESPONSE_BYTES);
    const data = JSON.parse(raw) as {
      results?: Array<{
        url?: string;
        raw_content?: string | null;
        content?: string | null;
      }>;
    };
    const first = data?.results?.[0];
    const extractedRaw =
      typeof first?.raw_content === 'string' && first.raw_content.trim()
        ? first.raw_content
        : typeof first?.content === 'string'
          ? first.content
          : '';
    const cleaned = extractedRaw
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return cleaned || null;
  } catch {
    return null;
  }
}

function getRemainingStepTimeout(deadlineMs: number): number {
  const remaining = deadlineMs - Date.now();
  return Math.max(400, Math.min(STEP_TIMEOUT_MS, remaining));
}

function extractHtmlTitle(html: string): string {
  const $ = cheerio.load(html);
  return normalizeWhitespace($('title').first().text());
}

interface ArcticShiftPost extends RedditPostData {
  id?: string;
  author?: string;
  subreddit?: string;
  subreddit_name_prefixed?: string;
  over_18?: boolean | number | string;
  created_utc?: number;
  num_comments?: number;
}

interface ArcticShiftCommentData {
  id?: string;
  author?: string;
  body?: string;
  score?: number;
  ups?: number;
  created_utc?: number;
  replies?:
    | {
        kind?: string;
        data?: {
          children?: ArcticShiftCommentNode[];
        };
      }
    | ArcticShiftCommentNode[]
    | ''
    | null;
}

interface ArcticShiftCommentNode {
  kind?: string;
  data?: ArcticShiftCommentData;
  // Support direct comment objects as well
  id?: string;
  author?: string;
  body?: string;
  score?: number;
  ups?: number;
  replies?: ArcticShiftCommentData['replies'];
}

function normalizeArcticCommentNode(node: unknown): {
  author: string;
  body: string;
  score: number;
  children: unknown[];
} | null {
  if (!node || typeof node !== 'object') return null;
  const record = node as ArcticShiftCommentNode;
  if (record.kind === 'more') return null;

  const data: ArcticShiftCommentData =
    record.data && typeof record.data === 'object' ? record.data : record;

  const rawBody = typeof data.body === 'string' ? normalizeWhitespace(data.body) : '';
  const rawAuthor = typeof data.author === 'string' ? data.author.trim() : '';

  let childList: unknown[] = [];
  if (Array.isArray(data.replies)) {
    childList = data.replies;
  } else if (data.replies && typeof data.replies === 'object') {
    const repliesObj = data.replies as { data?: { children?: unknown[] } };
    if (Array.isArray(repliesObj.data?.children)) {
      childList = repliesObj.data.children;
    }
  }

  return {
    author: rawAuthor,
    body: rawBody,
    score:
      typeof data.score === 'number' && Number.isFinite(data.score)
        ? data.score
        : typeof data.ups === 'number' && Number.isFinite(data.ups)
          ? data.ups
          : 0,
    children: childList,
  };
}

function isDeletedOrEmptyValue(value: string): boolean {
  const lower = value.trim().toLowerCase();
  return !lower || lower === '[deleted]' || lower === '[removed]';
}

export function formatArcticShiftCommentsTree(rawTree: unknown): string[] {
  const rootNodes: unknown[] = Array.isArray(rawTree)
    ? rawTree
    : rawTree && typeof rawTree === 'object' && Array.isArray((rawTree as { data?: unknown[] }).data)
      ? ((rawTree as { data: unknown[] }).data ?? [])
      : [];

  interface FormattedNode {
    score: number;
    line: string;
    replies: FormattedNode[];
  }

  const buildNodes = (nodes: unknown[], depth: number): FormattedNode[] => {
    const out: FormattedNode[] = [];
    for (const rawNode of nodes) {
      const parsed = normalizeArcticCommentNode(rawNode);
      if (!parsed) continue;
      const bodyInvalid = isDeletedOrEmptyValue(parsed.body);
      const authorInvalid = isDeletedOrEmptyValue(parsed.author);

      const childNodes = buildNodes(parsed.children, depth + 1);
      if (bodyInvalid || authorInvalid) {
        // Do not emit deleted/empty comments themselves; preserve valid replies if any exist
        continue;
      }

      const indent = '  '.repeat(Math.min(depth, 3));
      const authorLabel = parsed.author.startsWith('u/') ? parsed.author : `u/${parsed.author}`;
      out.push({
        score: parsed.score,
        line: `${indent}- (${parsed.score} pts) ${authorLabel}: ${parsed.body}`,
        replies: childNodes,
      });
    }

    out.sort((a, b) => b.score - a.score);
    return out;
  };

  const flattened: string[] = [];
  const appendTree = (items: FormattedNode[]) => {
    for (const item of items) {
      flattened.push(item.line);
      if (item.replies.length > 0) {
        appendTree(item.replies);
      }
    }
  };

  appendTree(buildNodes(rootNodes, 0));
  return flattened;
}

export function buildArcticShiftRedditText(
  post: ArcticShiftPost | null | undefined,
  commentsPayload: unknown,
): { title: string; text: string; over18: boolean; isNewThread: boolean } {
  const title = post?.title ? normalizeWhitespace(post.title) : '';
  const bodyRaw = post?.selftext ? normalizeWhitespace(post.selftext) : '';
  const body = isDeletedOrEmptyValue(bodyRaw) ? '' : bodyRaw;
  const authorRaw = typeof post?.author === 'string' ? post.author.trim() : '';
  const subredditRaw = typeof post?.subreddit === 'string' ? post.subreddit.trim() : '';

  const lines: string[] = [];
  if (title) {
    lines.push(title);
  }
  const metaParts: string[] = [];
  if (!isDeletedOrEmptyValue(authorRaw)) {
    metaParts.push(authorRaw.startsWith('u/') ? authorRaw : `u/${authorRaw}`);
  }
  if (subredditRaw) {
    metaParts.push(subredditRaw.startsWith('r/') ? subredditRaw : `r/${subredditRaw}`);
  }
  if (metaParts.length > 0) {
    lines.push(metaParts.join(' · '));
  }
  if (body) {
    lines.push('');
    lines.push(body);
  }

  const commentLines = formatArcticShiftCommentsTree(commentsPayload);
  if (commentLines.length > 0) {
    lines.push('');
    lines.push(...commentLines);
  }

  const text = truncateThreadInput(lines.join('\n').trim()).text.slice(0, MAX_THREAD_CHARS);
  const over18 =
    post?.over_18 === true ||
    post?.over_18 === 1 ||
    String(post?.over_18 ?? '').toLowerCase() === 'true';

  const nowSec = Math.floor(Date.now() / 1000);
  const isNewThread =
    typeof post?.created_utc === 'number' &&
    Number.isFinite(post.created_utc) &&
    nowSec - post.created_utc < 48 * 3600;

  return {
    title: title || 'Reddit thread',
    text,
    over18,
    isNewThread,
  };
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchArcticJsonWithRetry(
  url: string,
  fetchFn: typeof fetch,
  deadlineMs: number,
): Promise<{ ok: boolean; status?: number; json: unknown }> {
  let lastStatus: number | undefined;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const timeoutMs = getRemainingStepTimeout(deadlineMs);
    if (timeoutMs < 450 && attempt > 0) break;

    let shouldRetry = false;
    try {
      const response = await fetchFn(url, {
        method: 'GET',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'User-Agent': REDDIT_USER_AGENT,
          Accept: 'application/json',
        },
      });
      lastStatus = response.status;
      if (response.status >= 500 && attempt === 0) {
        shouldRetry = true;
      } else if (!response.ok) {
        return { ok: false, status: response.status, json: null };
      } else {
        const raw = await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
        const parsed = JSON.parse(raw) as unknown;
        return { ok: true, status: response.status, json: parsed };
      }
    } catch {
      if (attempt === 0) {
        shouldRetry = true;
      }
    }

    if (shouldRetry && deadlineMs - Date.now() > ARCHIVE_RETRY_DELAY_MS + 600) {
      await sleepMs(ARCHIVE_RETRY_DELAY_MS);
    } else {
      break;
    }
  }

  return { ok: false, status: lastStatus, json: null };
}

async function resolveRedditShareLink(
  shareUrl: URL,
  fetchFn: typeof fetch,
  dnsLookup: DnsLookupFn,
  deadlineMs: number,
  startMs: number,
): Promise<{ postId: string; resolvedUrl: URL }> {
  let targetUrlStr = shareUrl.toString();
  let lastStatus: number | undefined;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response: Response;
    try {
      response = await fetchFn(targetUrlStr, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(getRemainingStepTimeout(deadlineMs)),
        headers: {
          'User-Agent': REDDIT_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml;q=0.9',
        },
      });
      lastStatus = response.status;
    } catch {
      throw new LinkFetchError(REDDIT_SHARE_LINK_MESSAGE, 'REDDIT_SHARE_LINK', {
        route: 'reddit',
        step: 'classify',
        httpStatus: lastStatus,
        durationMs: Date.now() - startMs,
      });
    }

    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 303 ||
      response.status === 307 ||
      response.status === 308
    ) {
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        break;
      }
      const nextUrl = await validateSafeHttpUrl(new URL(location, targetUrlStr).toString(), dnsLookup, {
        route: 'reddit',
        timeoutMs: getRemainingStepTimeout(deadlineMs),
        startMs,
      });
      const candidateId = extractRedditPostId(nextUrl);
      if (candidateId) {
        return { postId: candidateId, resolvedUrl: nextUrl };
      }
      targetUrlStr = nextUrl.toString();
      continue;
    }

    if (response.ok) {
      try {
        const html = await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
        const $ = cheerio.load(html);
        const canonical =
          $('link[rel="canonical"]').attr('href') ||
          $('meta[property="og:url"]').attr('content');
        if (canonical) {
          const canonicalUrl = new URL(canonical, targetUrlStr);
          const candidateId = extractRedditPostId(canonicalUrl);
          if (candidateId) {
            return { postId: candidateId, resolvedUrl: canonicalUrl };
          }
        }
      } catch {
        // Ignore parse error and fall through to share-link message
      }
    }
    break;
  }

  throw new LinkFetchError(REDDIT_SHARE_LINK_MESSAGE, 'REDDIT_SHARE_LINK', {
    route: 'reddit',
    step: 'classify',
    httpStatus: lastStatus,
    durationMs: Date.now() - startMs,
  });
}

export async function fetchHackerNewsThread(
  itemId: string,
  fetchFn: typeof fetch = fetch,
  deadlineMs: number = Date.now() + TOTAL_LINK_BUDGET_MS,
  startMs: number = Date.now(),
): Promise<FetchThreadResult> {
  if (!/^\d{1,12}$/.test(itemId)) {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED', {
      route: 'hackernews',
      step: 'classify',
      durationMs: Date.now() - startMs,
    });
  }

  const endpoint = `https://hn.algolia.com/api/v1/items/${encodeURIComponent(itemId)}`;
  let response: Response;
  try {
    response = await fetchFn(endpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(getRemainingStepTimeout(deadlineMs)),
      headers: {
        Accept: 'application/json',
        'User-Agent': REDDIT_USER_AGENT,
      },
    });
  } catch {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED', {
      route: 'hackernews',
      step: 'fetch',
      durationMs: Date.now() - startMs,
    });
  }

  if (!response.ok) {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED', {
      route: 'hackernews',
      step: 'fetch',
      httpStatus: response.status,
      durationMs: Date.now() - startMs,
    });
  }

  let parsed: HackerNewsAlgoliaItem;
  try {
    const rawBody = await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
    parsed = JSON.parse(rawBody) as HackerNewsAlgoliaItem;
  } catch {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED', {
      route: 'hackernews',
      step: 'extract',
      httpStatus: response.status,
      durationMs: Date.now() - startMs,
    });
  }

  const sourceText = flattenHackerNewsItem(parsed);
  if (!sourceText || sourceText.length < 20) {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED', {
      route: 'hackernews',
      step: 'extract',
      httpStatus: response.status,
      durationMs: Date.now() - startMs,
    });
  }

  const title =
    typeof parsed.title === 'string' && normalizeWhitespace(parsed.title)
      ? normalizeWhitespace(parsed.title)
      : 'Hacker News discussion';

  const videos = await resolveRedditVideoAudioUrls(extractVideoUrlsFromText(sourceText), fetchFn);
  return {
    status: 'ok',
    text: sourceText,
    sourceText,
    title,
    source: 'news.ycombinator.com',
    sourceLabel: 'news.ycombinator.com',
    over18: false,
    charCount: sourceText.length,
    images: extractImageUrlsFromText(sourceText),
    videos,
    estimatedComments: estimateCommentCount(sourceText),
    route: 'hackernews',
    step: 'extract',
    httpStatus: response.status,
    durationMs: Date.now() - startMs,
  };
}

function resolveRedditMatureResult(
  result: FetchThreadResult,
  matureMode: boolean,
): FetchThreadResult {
  if (result.over18 && !matureMode) {
    return {
      ...result,
      status: 'needs_mature',
    };
  }
  return {
    ...result,
    status: 'ok',
  };
}

export async function routeLink(
  rawUrl: string,
  matureMode: boolean = false,
  deps?: {
    fetchFn?: typeof fetch;
    dnsLookup?: DnsLookupFn;
    tavilyApiKey?: string | null;
    skipCache?: boolean;
  },
): Promise<FetchThreadResult> {
  const startMs = Date.now();
  const deadlineMs = startMs + TOTAL_LINK_BUDGET_MS;
  const fetchFn = deps?.fetchFn ?? fetch;
  const dnsLookup = deps?.dnsLookup ?? defaultDnsLookup;
  const useCache = !(deps?.skipCache ?? Boolean(deps?.fetchFn));
  const tavilyApiKey =
    deps?.tavilyApiKey !== undefined
      ? (deps.tavilyApiKey || '').trim()
      : (process.env.TAVILY_API_KEY || '').trim();

  // 1. Validate URL + SSRF/DNS check; classify strictly by exact hostname FIRST
  const currentUrl = await validateSafeHttpUrl(rawUrl, dnsLookup, {
    timeoutMs: getRemainingStepTimeout(deadlineMs),
    startMs,
  });
  const route = classifyUrlHostname(currentUrl.hostname);

  // 2. Hacker News route
  if (route === 'hackernews') {
    const cacheKey = `hn:${currentUrl.toString()}`;
    if (useCache) {
      const cached = getCachedLinkResult(cacheKey);
      if (cached) {
        return { ...cached, durationMs: Date.now() - startMs };
      }
      const inflight = inFlightLinkFetches.get(cacheKey);
      if (inflight) return inflight;
    }

    const runHn = async (): Promise<FetchThreadResult> => {
      const itemId = extractHackerNewsItemId(currentUrl);
      if (!itemId) {
        throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED', {
          route: 'hackernews',
          step: 'classify',
          durationMs: Date.now() - startMs,
        });
      }
      return fetchHackerNewsThread(itemId, fetchFn, deadlineMs, startMs);
    };

    if (!useCache) return runHn();
    const promise = runHn()
      .then((res) => {
        setCachedLinkResult(cacheKey, res);
        return res;
      })
      .finally(() => {
        inFlightLinkFetches.delete(cacheKey);
      });
    inFlightLinkFetches.set(cacheKey, promise);
    return promise;
  }

  // 3. Reddit route (Arctic Shift archive, never Reddit .json/RSS/OAuth)
  if (route === 'reddit') {
    const runReddit = async (): Promise<FetchThreadResult> => {
      let targetUrl = currentUrl;
      let postId = extractRedditPostId(currentUrl);

      if (!postId && isRedditShareUrl(currentUrl)) {
        const resolved = await resolveRedditShareLink(
          currentUrl,
          fetchFn,
          dnsLookup,
          deadlineMs,
          startMs,
        );
        postId = resolved.postId;
        targetUrl = resolved.resolvedUrl;
      }

      if (!postId) {
        throw new LinkFetchError(REDDIT_ARCHIVE_ERROR_MESSAGE, 'REDDIT_ARCHIVE_FAILED', {
          route: 'reddit',
          step: 'classify',
          durationMs: Date.now() - startMs,
        });
      }

      const redditCacheKey = `reddit:${postId}`;
      if (useCache) {
        const cached = getCachedLinkResult(redditCacheKey);
        if (cached) {
          return resolveRedditMatureResult(
            { ...cached, durationMs: Date.now() - startMs },
            matureMode,
          );
        }
      }

      // Fetch post + comment tree from Arctic Shift (strictly 2 endpoints max)
      const postEndpoint = `${ARCTIC_SHIFT_BASE_URL}/api/posts/ids?ids=${encodeURIComponent(postId)}`;
      const commentsEndpoint = `${ARCTIC_SHIFT_BASE_URL}/api/comments/tree?link_id=t3_${encodeURIComponent(postId)}&limit=500`;

      const [postRes, commentsRes] = await Promise.all([
        fetchArcticJsonWithRetry(postEndpoint, fetchFn, deadlineMs),
        fetchArcticJsonWithRetry(commentsEndpoint, fetchFn, deadlineMs),
      ]);

      const postDataArray =
        postRes.json &&
        typeof postRes.json === 'object' &&
        Array.isArray((postRes.json as { data?: unknown[] }).data)
          ? ((postRes.json as { data: ArcticShiftPost[] }).data ?? [])
          : Array.isArray(postRes.json)
            ? (postRes.json as ArcticShiftPost[])
            : [];
      const post = postDataArray[0] ?? null;

      if (postRes.ok && post) {
        const built = buildArcticShiftRedditText(post, commentsRes.ok ? commentsRes.json : null);
        if (built.text.length >= 20) {
          const images = [
            ...extractRedditImagesFromPostData(post),
            ...extractImageUrlsFromText(built.text),
          ].slice(0, 6);
          const rawVideos = [
            ...extractRedditVideosFromPostData(post),
            ...extractVideoUrlsFromText(built.text),
          ].slice(0, 6);
          const videos = await resolveRedditVideoAudioUrls(rawVideos, fetchFn);
          const sourceNote = built.isNewThread
            ? 'Source: reddit.com, read from a public archive · Scores may be incomplete for new threads.'
            : 'Source: reddit.com, read from a public archive';

          const archiveResult: FetchThreadResult = {
            status: built.over18 && !matureMode ? 'needs_mature' : 'ok',
            text: built.text,
            sourceText: built.text,
            title: built.title,
            source: 'reddit.com',
            sourceLabel: 'reddit.com',
            over18: built.over18,
            charCount: built.text.length,
            images,
            videos,
            estimatedComments: estimateCommentCount(built.text),
            route: 'reddit',
            step: 'archive',
            httpStatus: postRes.status,
            durationMs: Date.now() - startMs,
            isNewThread: built.isNewThread,
            sourceNote,
            postId,
          };

          if (useCache) {
            setCachedLinkResult(redditCacheKey, archiveResult);
          }
          return resolveRedditMatureResult(archiveResult, matureMode);
        }
      }

      // Archive failed: best-effort Tavily Extract once ONLY when Mature mode is OFF
      let triedTavily = false;
      if (!matureMode && tavilyApiKey && deadlineMs - Date.now() > 1_200) {
        triedTavily = true;
        const tavilyText = await fetchViaTavilyExtract(
          targetUrl.toString(),
          tavilyApiKey,
          fetchFn,
          { timeoutMs: getRemainingStepTimeout(deadlineMs) },
        );
        if (
          tavilyText &&
          tavilyText.length >= REDDIT_MIN_TAVILY_CHARS &&
          looksLikeRedditPostWithComments(tavilyText) &&
          !hasRedditLoginOrAgeGateWording(tavilyText)
        ) {
          const clamped = truncateThreadInput(tavilyText).text.slice(0, MAX_THREAD_CHARS);
          const titleLine =
            clamped
              .split(/\r?\n/)
              .map((l) => l.trim())
              .find((l) => l.length > 0)
              ?.replace(/^#+\s*/, '') || 'Reddit thread';
          const videos = await resolveRedditVideoAudioUrls(
            extractVideoUrlsFromText(clamped),
            fetchFn,
          );
          const tavilyResult: FetchThreadResult = {
            status: 'ok',
            text: clamped,
            sourceText: clamped,
            title: titleLine.slice(0, 160),
            source: 'reddit.com',
            sourceLabel: 'reddit.com',
            over18: false,
            charCount: clamped.length,
            images: extractImageUrlsFromText(clamped),
            videos,
            estimatedComments: estimateCommentCount(clamped),
            route: 'reddit',
            step: 'tavily',
            durationMs: Date.now() - startMs,
            postId,
          };
          if (useCache) {
            setCachedLinkResult(redditCacheKey, tavilyResult);
          }
          return tavilyResult;
        }
      }

      throw new LinkFetchError(REDDIT_ARCHIVE_ERROR_MESSAGE, 'REDDIT_ARCHIVE_FAILED', {
        route: 'reddit',
        step: triedTavily ? 'tavily' : 'archive',
        httpStatus: postRes.status ?? commentsRes.status,
        durationMs: Date.now() - startMs,
      });
    };

    return runReddit();
  }

  // 4. Generic URL route (completely isolated from Reddit archive & mature pre-checks)
  const genericCacheKey = `generic:${currentUrl.toString()}`;
  if (useCache) {
    const cached = getCachedLinkResult(genericCacheKey);
    if (cached) {
      return { ...cached, durationMs: Date.now() - startMs };
    }
    const inflight = inFlightLinkFetches.get(genericCacheKey);
    if (inflight) return inflight;
  }

  const runGeneric = async (): Promise<FetchThreadResult> => {
    let targetUrlStr = currentUrl.toString();
    let response: Response | null = null;
    let finalUrl = currentUrl;
    let directFetchFailed = false;
    let lastHttpStatus: number | undefined;
    let lastStep: LinkFetchStep = 'fetch';

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      try {
        response = await fetchFn(targetUrlStr, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(getRemainingStepTimeout(deadlineMs)),
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; Threadwise/1.0)',
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
          },
        });
        lastHttpStatus = response.status;
      } catch {
        directFetchFailed = true;
        break;
      }

      if (
        response.status === 301 ||
        response.status === 302 ||
        response.status === 303 ||
        response.status === 307 ||
        response.status === 308
      ) {
        if (hop === MAX_REDIRECTS) {
          directFetchFailed = true;
          break;
        }
        const location = response.headers.get('location');
        if (!location) {
          directFetchFailed = true;
          break;
        }
        let nextUrlObj: URL;
        try {
          nextUrlObj = new URL(location, targetUrlStr);
        } catch {
          throw new LinkValidationError(INVALID_LINK_MESSAGE, {
            route: 'generic',
            step: 'fetch',
            durationMs: Date.now() - startMs,
          });
        }
        finalUrl = await validateSafeHttpUrl(nextUrlObj.toString(), dnsLookup, {
          route: 'generic',
          timeoutMs: getRemainingStepTimeout(deadlineMs),
          startMs,
        });
        targetUrlStr = finalUrl.toString();
        continue;
      }

      break;
    }

    let extracted = '';
    let pageTitle = '';
    let images: ThreadImage[] = [];
    let videos: ThreadVideo[] = [];

    if (!directFetchFailed && response && response.ok) {
      lastStep = 'extract';
      const bodyText = await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/plain')) {
        extracted = normalizeWhitespace(bodyText);
        images = extractImageUrlsFromText(bodyText);
        videos = extractVideoUrlsFromText(bodyText);
      } else {
        pageTitle = extractHtmlTitle(bodyText);
        extracted = extractHtmlText(bodyText);
        images = extractHtmlImages(bodyText, finalUrl.toString());
        videos = extractHtmlVideos(bodyText, finalUrl.toString());
      }
    }

    const wasDirectOkWithEmptyText =
      !directFetchFailed &&
      Boolean(response?.ok) &&
      extracted.length < MIN_EXTRACTED_CHARS &&
      videos.length === 0;

    let attemptedTavily = false;
    if (extracted.length < MIN_EXTRACTED_CHARS && tavilyApiKey && deadlineMs - Date.now() > 1_200) {
      attemptedTavily = true;
      const tavilyText = await fetchViaTavilyExtract(
        finalUrl.toString(),
        tavilyApiKey,
        fetchFn,
        { timeoutMs: getRemainingStepTimeout(deadlineMs) },
      );
      if (tavilyText && tavilyText.length > extracted.length) {
        extracted = tavilyText;
        lastStep = 'tavily';
        if (images.length === 0) {
          images = extractImageUrlsFromText(tavilyText);
        }
        if (videos.length === 0) {
          videos = await resolveRedditVideoAudioUrls(
            extractVideoUrlsFromText(tavilyText),
            fetchFn,
          );
        }
      }
    }

    const hasEnoughContent =
      extracted.length >= MIN_EXTRACTED_CHARS ||
      (extracted.length > 0 && videos.length > 0);

    if (!hasEnoughContent) {
      const durationMs = Date.now() - startMs;

      if (
        lastHttpStatus === 401 ||
        lastHttpStatus === 403 ||
        lastHttpStatus === 429
      ) {
        if (extracted && looksLikeGenericLoginOrAgeWall(extracted, lastHttpStatus)) {
          throw new LinkFetchError(LOGIN_OR_AGE_WALL_MESSAGE, 'LOGIN_OR_AGE_WALL', {
            route: 'generic',
            step: 'fetch',
            httpStatus: lastHttpStatus,
            durationMs,
          });
        }
        throw new LinkFetchError(SITE_REFUSED_MESSAGE, 'SITE_REFUSED', {
          route: 'generic',
          step: 'fetch',
          httpStatus: lastHttpStatus,
          durationMs,
        });
      }

      if (extracted && looksLikeGenericLoginOrAgeWall(extracted, lastHttpStatus)) {
        throw new LinkFetchError(LOGIN_OR_AGE_WALL_MESSAGE, 'LOGIN_OR_AGE_WALL', {
          route: 'generic',
          step: 'extract',
          httpStatus: lastHttpStatus,
          durationMs,
        });
      }

      if (wasDirectOkWithEmptyText) {
        throw new LinkFetchError(EMPTY_EXTRACTION_MESSAGE, 'EMPTY_EXTRACTION', {
          route: 'generic',
          step: attemptedTavily ? 'tavily' : 'extract',
          httpStatus: lastHttpStatus,
          durationMs,
        });
      }

      throw new LinkFetchError(DEFAULT_LINK_ERROR_MESSAGE, 'LINK_FETCH_FAILED', {
        route: 'generic',
        step: attemptedTavily ? 'tavily' : lastStep,
        httpStatus: lastHttpStatus,
        durationMs,
      });
    }

    const { text } = truncateThreadInput(extracted);
    const clamped = text.slice(0, MAX_THREAD_CHARS);
    const sourceHost = finalUrl.hostname.replace(/^www\./i, '');
    const inferredTitle =
      pageTitle ||
      clamped
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 0)
        ?.slice(0, 140) ||
      sourceHost;

    return {
      status: 'ok',
      text: clamped,
      sourceText: clamped,
      title: inferredTitle,
      source: sourceHost,
      sourceLabel: sourceHost,
      over18: false,
      charCount: clamped.length,
      images,
      videos,
      estimatedComments: estimateCommentCount(clamped),
      route: 'generic',
      step: lastStep,
      httpStatus: lastHttpStatus,
      durationMs: Date.now() - startMs,
    };
  };

  if (!useCache) {
    return runGeneric();
  }

  const promise = runGeneric()
    .then((result) => {
      setCachedLinkResult(genericCacheKey, result);
      return result;
    })
    .finally(() => {
      inFlightLinkFetches.delete(genericCacheKey);
    });

  inFlightLinkFetches.set(genericCacheKey, promise);
  return promise;
}

export async function fetchAndExtractThreadFromUrl(
  rawUrl: string,
  deps?: {
    fetchFn?: typeof fetch;
    dnsLookup?: DnsLookupFn;
    tavilyApiKey?: string | null;
    skipCache?: boolean;
    matureMode?: boolean;
  },
): Promise<FetchThreadResult> {
  return routeLink(rawUrl, deps?.matureMode ?? false, deps);
}
