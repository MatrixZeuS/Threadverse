import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import type { ThreadImage } from '../src/types/thread.ts';
import {
  MAX_THREAD_CHARS,
  normalizeWhitespace,
  truncateThreadInput,
} from '../src/utils/threadParser.ts';

export const MAX_REDIRECTS = 3;
export const FETCH_TIMEOUT_MS = 6_000;
export const REDDIT_DIRECT_TIMEOUT_MS = 3_500;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MIN_EXTRACTED_CHARS = 80;
export const REDDIT_USER_AGENT = 'Threadwise/1.0 (discussion summarizer; +https://threadwise.app)';
const LINK_CACHE_TTL_MS = 5 * 60 * 1000;
const LINK_CACHE_MAX_ENTRIES = 50;

export class LinkValidationError extends Error {
  constructor(message: string = "That doesn't look like a valid link.") {
    super(message);
    this.name = 'LinkValidationError';
  }
}

export class LinkFetchError extends Error {
  constructor(
    message: string = "Couldn't read that page. It may block automated access, need a login, or load its content with JavaScript. Paste the text instead.",
  ) {
    super(message);
    this.name = 'LinkFetchError';
  }
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  const results = await dns.lookup(hostname, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: r.family }));
};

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

export async function validateSafeHttpUrl(
  rawUrl: string,
  dnsLookup: DnsLookupFn = defaultDnsLookup,
): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new LinkValidationError();
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new LinkValidationError();
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new LinkValidationError();
  }

  if (parsed.username || parsed.password || !parsed.hostname) {
    throw new LinkValidationError();
  }

  const hostLower = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    hostLower === 'localhost' ||
    hostLower.endsWith('.localhost') ||
    hostLower.endsWith('.local') ||
    hostLower.endsWith('.internal')
  ) {
    throw new LinkValidationError();
  }

  if (net.isIP(hostLower) !== 0) {
    if (isBlockedIp(hostLower)) {
      throw new LinkValidationError();
    }
    return parsed;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dnsLookup(hostLower);
  } catch {
    throw new LinkFetchError();
  }

  if (!addresses || addresses.length === 0) {
    throw new LinkFetchError();
  }

  for (const entry of addresses) {
    if (isBlockedIp(entry.address)) {
      throw new LinkValidationError();
    }
  }

  return parsed;
}

export function isRedditHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'reddit.com' ||
    lower === 'www.reddit.com' ||
    lower === 'old.reddit.com' ||
    lower === 'new.reddit.com' ||
    lower === 'np.reddit.com' ||
    lower === 'sh.reddit.com' ||
    lower === 'redd.it'
  );
}

export function extractRedditPostId(url: URL): string | null {
  const host = url.hostname.toLowerCase();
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

export function buildRedditJsonUrl(url: URL): string {
  if (url.hostname.toLowerCase() === 'redd.it') {
    const postId = extractRedditPostId(url);
    if (postId) {
      return `https://www.reddit.com/comments/${postId}.json?limit=300`;
    }
  }
  const copy = new URL(url.toString());
  let path = copy.pathname.replace(/\/+$/, '');
  if (!path.endsWith('.json')) {
    path = `${path || ''}.json`;
  }
  copy.pathname = path;
  copy.search = '?limit=300';
  copy.hash = '';
  return copy.toString();
}

interface RedditMediaMetadataItem {
  status?: string;
  s?: {
    u?: string;
    gif?: string;
  };
}

interface RedditPostData {
  title?: string;
  selftext?: string;
  url?: string;
  url_overridden_by_dest?: string;
  preview?: {
    images?: Array<{
      source?: {
        url?: string;
      };
    }>;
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

function normalizeSafeImageUrl(rawUrl: string | undefined, baseUrl?: string): string | null {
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

function looksLikeDirectImageUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();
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

  if (postData.media_metadata && typeof postData.media_metadata === 'object') {
    for (const item of Object.values(postData.media_metadata)) {
      if (item?.status && item.status !== 'valid') continue;
      pushUrl(item?.s?.u || item?.s?.gif, altBase);
    }
  }

  const candidateDirect = postData.url_overridden_by_dest || postData.url;
  if (candidateDirect && looksLikeDirectImageUrl(candidateDirect)) {
    pushUrl(candidateDirect, altBase);
  }

  if (Array.isArray(postData.preview?.images)) {
    for (const img of postData.preview.images) {
      pushUrl(img?.source?.url, altBase);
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
  sourceText: string;
  sourceLabel: string;
  charCount: number;
  images: ThreadImage[];
}

const linkResultCache = new Map<string, { value: FetchThreadResult; expiresAt: number }>();
const inFlightLinkFetches = new Map<string, Promise<FetchThreadResult>>();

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

let cachedRedditOAuthToken: { token: string; expiresAt: number } | null = null;

async function getRedditOAuthToken(
  fetchFn: typeof fetch,
  clientId: string,
  clientSecret: string,
): Promise<string | null> {
  if (cachedRedditOAuthToken && Date.now() < cachedRedditOAuthToken.expiresAt) {
    return cachedRedditOAuthToken.token;
  }

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  try {
    const res = await fetchFn('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': REDDIT_USER_AGENT,
      },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data?.access_token) return null;
    const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
    cachedRedditOAuthToken = {
      token: data.access_token,
      expiresAt: Date.now() + Math.max(60, expiresInSec - 60) * 1000,
    };
    return data.access_token;
  } catch {
    return null;
  }
}

async function fetchRedditViaOAuth(
  url: URL,
  fetchFn: typeof fetch,
  clientId: string,
  clientSecret: string,
): Promise<{ text: string; images: ThreadImage[] }> {
  const token = await getRedditOAuthToken(fetchFn, clientId, clientSecret);
  if (!token) return { text: '', images: [] };

  const postId = extractRedditPostId(url);
  let pathname = url.pathname.replace(/\/+$/, '');
  if (url.hostname.toLowerCase() === 'redd.it' && postId) {
    pathname = `/comments/${postId}`;
  }
  if (!pathname.endsWith('.json')) {
    pathname = `${pathname || ''}.json`;
  }
  const oauthUrl = `https://oauth.reddit.com${pathname}?limit=300&raw_json=1`;

  try {
    const res = await fetchFn(oauthUrl, {
      method: 'GET',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': REDDIT_USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return { text: '', images: [] };
    const text = await readResponseWithLimit(res, MAX_RESPONSE_BYTES);
    const parsed = JSON.parse(text);
    return {
      text: extractRedditThreadText(parsed),
      images: extractRedditImages(parsed),
    };
  } catch {
    return { text: '', images: [] };
  }
}

export async function fetchRedditViaArchive(
  postId: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ text: string; images: ThreadImage[] }> {
  if (!/^[a-z0-9]{4,12}$/i.test(postId)) {
    return { text: '', images: [] };
  }

  const encodedId = encodeURIComponent(postId);
  const postUrl = `https://arctic-shift.photon-reddit.com/api/posts/ids?ids=${encodedId}`;
  const treeUrl = `https://arctic-shift.photon-reddit.com/api/comments/tree?link_id=${encodedId}&limit=150`;

  try {
    const [postRes, treeRes] = await Promise.all([
      fetchFn(postUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': REDDIT_USER_AGENT,
          Accept: 'application/json',
        },
      }),
      fetchFn(treeUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': REDDIT_USER_AGENT,
          Accept: 'application/json',
        },
      }),
    ]);

    if (!postRes.ok) {
      return { text: '', images: [] };
    }

    const postText = await readResponseWithLimit(postRes, MAX_RESPONSE_BYTES);
    const postJson = JSON.parse(postText) as { data?: RedditPostData[] };
    const postData = postJson?.data?.[0];
    if (!postData) {
      return { text: '', images: [] };
    }

    let commentNodes: RedditThing[] = [];
    if (treeRes.ok) {
      const treeText = await readResponseWithLimit(treeRes, MAX_RESPONSE_BYTES);
      const treeJson = JSON.parse(treeText) as { data?: RedditThing[] };
      if (Array.isArray(treeJson?.data)) {
        commentNodes = treeJson.data;
      }
    }

    const syntheticListing = [
      {
        kind: 'Listing',
        data: {
          children: [
            {
              kind: 't3',
              data: {
                title: postData.title,
                selftext: postData.selftext,
              },
            },
          ],
        },
      },
      {
        kind: 'Listing',
        data: {
          children: commentNodes,
        },
      },
    ];

    const extracted = extractRedditThreadText(syntheticListing);
    if (!extracted) return { text: '', images: [] };

    const images = extractRedditImagesFromPostData(postData);

    if (commentNodes.length === 0) {
      return {
        text: `${extracted}\n\n[Note: Comments for this very recent Reddit post are not yet indexed in the public archive, so only the post text is included.]`,
        images,
      };
    }
    return { text: extracted, images };
  } catch {
    return { text: '', images: [] };
  }
}

export async function fetchAndExtractThreadFromUrl(
  rawUrl: string,
  deps?: {
    fetchFn?: typeof fetch;
    dnsLookup?: DnsLookupFn;
    redditCredentials?: { clientId: string; clientSecret: string } | null;
    skipCache?: boolean;
  },
): Promise<FetchThreadResult> {
  const fetchFn = deps?.fetchFn ?? fetch;
  const dnsLookup = deps?.dnsLookup ?? defaultDnsLookup;
  const useCache = !(deps?.skipCache ?? Boolean(deps?.fetchFn));

  let currentUrl = await validateSafeHttpUrl(rawUrl, dnsLookup);
  const cacheKey = currentUrl.toString();

  if (useCache) {
    const cached = getCachedLinkResult(cacheKey);
    if (cached) return cached;
    const inflight = inFlightLinkFetches.get(cacheKey);
    if (inflight) return inflight;
  }

  const runFetch = async (): Promise<FetchThreadResult> => {
    const initialIsReddit = isRedditHostname(currentUrl.hostname);

    const clientId =
      deps?.redditCredentials !== undefined
        ? deps.redditCredentials?.clientId || ''
        : (process.env.REDDIT_CLIENT_ID || '').trim();
    const clientSecret =
      deps?.redditCredentials !== undefined
        ? deps.redditCredentials?.clientSecret || ''
        : (process.env.REDDIT_CLIENT_SECRET || '').trim();

    if (initialIsReddit && clientId && clientSecret) {
      const oauthRes = await fetchRedditViaOAuth(
        currentUrl,
        fetchFn,
        clientId,
        clientSecret,
      );
      if (oauthRes.text.length >= MIN_EXTRACTED_CHARS) {
        const { text } = truncateThreadInput(oauthRes.text);
        const clamped = text.slice(0, MAX_THREAD_CHARS);
        return {
          sourceText: clamped,
          sourceLabel: currentUrl.hostname.replace(/^www\./i, ''),
          charCount: clamped.length,
          images: oauthRes.images,
        };
      }
    }

    const postIdHint = initialIsReddit ? extractRedditPostId(currentUrl) : null;
    const archivePromise = postIdHint
      ? fetchRedditViaArchive(postIdHint, fetchFn)
      : null;

    let targetUrlStr = initialIsReddit
      ? buildRedditJsonUrl(currentUrl)
      : currentUrl.toString();

    let response: Response | null = null;
    let finalUrl = currentUrl;
    let directFetchFailed = false;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const isReddit = isRedditHostname(finalUrl.hostname);
      const timeoutMs = isReddit ? REDDIT_DIRECT_TIMEOUT_MS : FETCH_TIMEOUT_MS;
      try {
        response = await fetchFn(targetUrlStr, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            'User-Agent': isReddit
              ? REDDIT_USER_AGENT
              : 'Mozilla/5.0 (compatible; Threadwise/1.0)',
            Accept: isReddit
              ? 'application/json,text/plain;q=0.9'
              : 'text/html,application/xhtml+xml,text/plain;q=0.9',
          },
        });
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
          throw new LinkValidationError();
        }
        finalUrl = await validateSafeHttpUrl(nextUrlObj.toString(), dnsLookup);
        targetUrlStr = isRedditHostname(finalUrl.hostname)
          ? buildRedditJsonUrl(finalUrl)
          : finalUrl.toString();
        continue;
      }

      break;
    }

    const isFinalReddit = isRedditHostname(finalUrl.hostname);
    let extracted = '';
    let images: ThreadImage[] = [];

    if (!directFetchFailed && response && response.ok) {
      const bodyText = await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
      if (isFinalReddit) {
        try {
          const parsedJson = JSON.parse(bodyText);
          extracted = extractRedditThreadText(parsedJson);
          images = extractRedditImages(parsedJson);
        } catch {
          extracted = '';
          images = [];
        }
      } else {
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/plain')) {
          extracted = normalizeWhitespace(bodyText);
        } else {
          extracted = extractHtmlText(bodyText);
          images = extractHtmlImages(bodyText, finalUrl.toString());
        }
      }
    }

    if (extracted.length < MIN_EXTRACTED_CHARS && isFinalReddit) {
      const postId = extractRedditPostId(finalUrl) ?? postIdHint;
      if (postId) {
        const archiveRes =
          archivePromise && postId === postIdHint
            ? await archivePromise
            : await fetchRedditViaArchive(postId, fetchFn);
        extracted = archiveRes.text;
        images = archiveRes.images;
      }
    }

    if (extracted.length < MIN_EXTRACTED_CHARS) {
      throw new LinkFetchError();
    }

    const { text } = truncateThreadInput(extracted);
    const clamped = text.slice(0, MAX_THREAD_CHARS);

    return {
      sourceText: clamped,
      sourceLabel: finalUrl.hostname.replace(/^www\./i, ''),
      charCount: clamped.length,
      images,
    };
  };

  if (!useCache) {
    return runFetch();
  }

  const promise = runFetch()
    .then((result) => {
      setCachedLinkResult(cacheKey, result);
      return result;
    })
    .finally(() => {
      inFlightLinkFetches.delete(cacheKey);
    });

  inFlightLinkFetches.set(cacheKey, promise);
  return promise;
}
