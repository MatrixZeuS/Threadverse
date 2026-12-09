import dns from 'node:dns/promises';
import net from 'node:net';
import * as cheerio from 'cheerio';
import type { ThreadImage, ThreadVideo } from '../src/types/thread.ts';
import {
  MAX_THREAD_CHARS,
  classifyVideoUrl,
  deriveRedditAudioCandidates,
  extractImageUrlsFromText,
  extractRedditVideoId,
  extractVideoUrlsFromText,
  normalizeWhitespace,
  truncateThreadInput,
} from '../src/utils/threadParser.ts';

export const MAX_REDIRECTS = 3;
export const FETCH_TIMEOUT_MS = 10_000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MIN_EXTRACTED_CHARS = 80;
export const REDDIT_MIN_TAVILY_CHARS = 800;
export const TAVILY_EXTRACT_ENDPOINT = 'https://api.tavily.com/extract';
export const REDDIT_USER_AGENT = 'Threadwise/1.0 (discussion summarizer; +https://threadwise.app)';
export const LINK_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const LINK_CACHE_MAX_ENTRIES = 50;

export const DEFAULT_LINK_ERROR_MESSAGE =
  "Couldn't read that page. It may block automated access, need a login or load its content with JavaScript. Paste the text instead.";
export const HN_LINK_ERROR_MESSAGE =
  "Couldn't load that Hacker News thread. Check the link or paste the text.";
export const REDDIT_IMPORT_NEEDED_MESSAGE =
  'Reddit blocks servers from reading its pages.';

export type LinkFetchErrorCode =
  | 'LINK_FETCH_FAILED'
  | 'HN_FETCH_FAILED'
  | 'REDDIT_IMPORT_NEEDED';

export class LinkValidationError extends Error {
  constructor(message: string = "That doesn't look like a valid link.") {
    super(message);
    this.name = 'LinkValidationError';
  }
}

export class LinkFetchError extends Error {
  readonly code: LinkFetchErrorCode;

  constructor(
    message: string = DEFAULT_LINK_ERROR_MESSAGE,
    code: LinkFetchErrorCode = 'LINK_FETCH_FAILED',
  ) {
    super(message);
    this.name = 'LinkFetchError';
    this.code = code;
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
    lower === 'redd.it' ||
    lower.endsWith('.reddit.com')
  );
}

export function isHackerNewsHostname(hostname: string): boolean {
  return hostname.toLowerCase() === 'news.ycombinator.com';
}

export function extractHackerNewsItemId(url: URL): string | null {
  if (!isHackerNewsHostname(url.hostname)) {
    return null;
  }
  const rawId = (url.searchParams.get('id') || '').trim();
  return /^\d{1,12}$/.test(rawId) ? rawId : null;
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
  sourceText: string;
  sourceLabel: string;
  charCount: number;
  images: ThreadImage[];
  videos: ThreadVideo[];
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

export function clearLinkCacheForTests(): void {
  linkResultCache.clear();
  inFlightLinkFetches.clear();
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
    'log in or sign up',
  ];
  if (blockSignals.some((sig) => lower.includes(sig)) && trimmed.length < 1800) {
    return false;
  }

  const nonEmptyLines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length < 5) {
    return false;
  }

  const hasAuthorOrThreadSignal =
    /(?:^|\s)u\/[a-z0-9_-]+/i.test(trimmed) ||
    /\b(?:\d+\s*(?:pts?|points?|upvotes?|comments?|replies)|ago)\b/i.test(trimmed) ||
    /(?:^|\n)\s*[-•*]\s+/.test(trimmed);

  return hasAuthorOrThreadSignal;
}

export async function fetchViaTavilyExtract(
  targetUrl: string,
  tavilyApiKey: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  const apiKey = tavilyApiKey.trim();
  if (!apiKey) return null;

  try {
    const res = await fetchFn(TAVILY_EXTRACT_ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        urls: [targetUrl],
        extract_depth: 'basic',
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

export async function fetchHackerNewsThread(
  itemId: string,
  fetchFn: typeof fetch = fetch,
): Promise<FetchThreadResult> {
  if (!/^\d{1,12}$/.test(itemId)) {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED');
  }

  const endpoint = `https://hn.algolia.com/api/v1/items/${encodeURIComponent(itemId)}`;
  let response: Response;
  try {
    response = await fetchFn(endpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        'User-Agent': REDDIT_USER_AGENT,
      },
    });
  } catch {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED');
  }

  if (!response.ok) {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED');
  }

  let parsed: HackerNewsAlgoliaItem;
  try {
    const rawBody = await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
    parsed = JSON.parse(rawBody) as HackerNewsAlgoliaItem;
  } catch {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED');
  }

  const sourceText = flattenHackerNewsItem(parsed);
  if (!sourceText || sourceText.length < 20) {
    throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED');
  }

  return {
    sourceText,
    sourceLabel: 'news.ycombinator.com',
    charCount: sourceText.length,
    images: extractImageUrlsFromText(sourceText),
    videos: await resolveRedditVideoAudioUrls(extractVideoUrlsFromText(sourceText), fetchFn),
  };
}

export async function fetchAndExtractThreadFromUrl(
  rawUrl: string,
  deps?: {
    fetchFn?: typeof fetch;
    dnsLookup?: DnsLookupFn;
    tavilyApiKey?: string | null;
    skipCache?: boolean;
  },
): Promise<FetchThreadResult> {
  const fetchFn = deps?.fetchFn ?? fetch;
  const dnsLookup = deps?.dnsLookup ?? defaultDnsLookup;
  const useCache = !(deps?.skipCache ?? Boolean(deps?.fetchFn));
  const tavilyApiKey =
    deps?.tavilyApiKey !== undefined
      ? (deps.tavilyApiKey || '').trim()
      : (process.env.TAVILY_API_KEY || '').trim();

  const currentUrl = await validateSafeHttpUrl(rawUrl, dnsLookup);
  const cacheKey = currentUrl.toString();

  if (useCache) {
    const cached = getCachedLinkResult(cacheKey);
    if (cached) return cached;
    const inflight = inFlightLinkFetches.get(cacheKey);
    if (inflight) return inflight;
  }

  const runFetch = async (): Promise<FetchThreadResult> => {
    // 1. Reddit: never call Reddit's .json, RSS, or OAuth. Try Tavily Extract once as best effort.
    if (isRedditHostname(currentUrl.hostname)) {
      if (tavilyApiKey) {
        const tavilyText = await fetchViaTavilyExtract(
          currentUrl.toString(),
          tavilyApiKey,
          fetchFn,
        );
        if (tavilyText && looksLikeRedditPostWithComments(tavilyText)) {
          const { text } = truncateThreadInput(tavilyText);
          const clamped = text.slice(0, MAX_THREAD_CHARS);
          const videos = await resolveRedditVideoAudioUrls(
            extractVideoUrlsFromText(clamped),
            fetchFn,
          );
          return {
            sourceText: clamped,
            sourceLabel: currentUrl.hostname.replace(/^www\./i, ''),
            charCount: clamped.length,
            images: extractImageUrlsFromText(clamped),
            videos,
          };
        }
      }
      throw new LinkFetchError(REDDIT_IMPORT_NEEDED_MESSAGE, 'REDDIT_IMPORT_NEEDED');
    }

    // 2. Hacker News: fetch public Algolia item JSON and flatten comments with depth & author.
    if (isHackerNewsHostname(currentUrl.hostname)) {
      const itemId = extractHackerNewsItemId(currentUrl);
      if (!itemId) {
        throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED');
      }
      return fetchHackerNewsThread(itemId, fetchFn);
    }

    // 3. Any other URL: direct SSRF-safe fetch + HTML extraction, retrying once with Tavily Extract.
    let targetUrlStr = currentUrl.toString();
    let response: Response | null = null;
    let finalUrl = currentUrl;
    let directFetchFailed = false;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      try {
        response = await fetchFn(targetUrlStr, {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; Threadwise/1.0)',
            Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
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
        if (isRedditHostname(finalUrl.hostname)) {
          throw new LinkFetchError(REDDIT_IMPORT_NEEDED_MESSAGE, 'REDDIT_IMPORT_NEEDED');
        }
        if (isHackerNewsHostname(finalUrl.hostname)) {
          const redirectedHnId = extractHackerNewsItemId(finalUrl);
          if (!redirectedHnId) {
            throw new LinkFetchError(HN_LINK_ERROR_MESSAGE, 'HN_FETCH_FAILED');
          }
          return fetchHackerNewsThread(redirectedHnId, fetchFn);
        }
        targetUrlStr = finalUrl.toString();
        continue;
      }

      break;
    }

    let extracted = '';
    let images: ThreadImage[] = [];
    let videos: ThreadVideo[] = [];

    if (!directFetchFailed && response && response.ok) {
      const bodyText = await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/plain')) {
        extracted = normalizeWhitespace(bodyText);
        images = extractImageUrlsFromText(bodyText);
        videos = extractVideoUrlsFromText(bodyText);
      } else {
        extracted = extractHtmlText(bodyText);
        images = extractHtmlImages(bodyText, finalUrl.toString());
        videos = extractHtmlVideos(bodyText, finalUrl.toString());
      }
    }

    if (extracted.length < MIN_EXTRACTED_CHARS && tavilyApiKey) {
      const tavilyText = await fetchViaTavilyExtract(
        finalUrl.toString(),
        tavilyApiKey,
        fetchFn,
      );
      if (tavilyText && tavilyText.length > extracted.length) {
        extracted = tavilyText;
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
      throw new LinkFetchError(DEFAULT_LINK_ERROR_MESSAGE, 'LINK_FETCH_FAILED');
    }

    const { text } = truncateThreadInput(extracted);
    const clamped = text.slice(0, MAX_THREAD_CHARS);

    return {
      sourceText: clamped,
      sourceLabel: finalUrl.hostname.replace(/^www\./i, ''),
      charCount: clamped.length,
      images,
      videos,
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
