import type { LinkDiagnostics } from '../types/thread.ts';

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"'`)\]}]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/**
 * Validates that a string is a safe http: or https: URL.
 * Rejects javascript:, data:, vbscript:, file:, and malformed URLs.
 */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Builds a Google Search URL for any query string.
 */
export function buildGoogleSearchUrl(query: string): string {
  const cleaned = query.trim().slice(0, 300);
  if (!cleaned) return 'https://www.google.com/';
  return `https://www.google.com/search?q=${encodeURIComponent(cleaned)}`;
}

/**
 * Builds a site-scoped Google Search URL (e.g. reddit.com, news.ycombinator.com).
 */
export function buildSiteGoogleSearchUrl(site: string, query: string): string {
  const cleaned = query.trim().slice(0, 240);
  if (!cleaned) return `https://www.google.com/search?q=${encodeURIComponent(`site:${site}`)}`;
  return `https://www.google.com/search?q=${encodeURIComponent(`${cleaned} site:${site}`)}`;
}

/**
 * Resolves a clickable href: uses the validated direct URL if available,
 * otherwise falls back to a Google Search URL for the provided label/query.
 */
export function resolveClickableUrl(
  rawUrl: string | null | undefined,
  fallbackQuery: string,
): { href: string; isDirect: boolean } {
  const safe = safeHttpUrl(rawUrl);
  if (safe) {
    return { href: safe, isDirect: true };
  }
  return { href: buildGoogleSearchUrl(fallbackQuery), isDirect: false };
}

/**
 * Returns a clean, human-readable domain for display (no www. prefix).
 */
export function formatDisplayDomain(rawUrl: string, fallbackLabel?: string): string {
  const safe = safeHttpUrl(rawUrl);
  if (!safe) return fallbackLabel || 'google.com';
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.replace(/^www\./i, '');
    if (host === 'vertexaisearch.cloud.google.com' && fallbackLabel) {
      return fallbackLabel.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0] || host;
    }
    return host;
  } catch {
    return fallbackLabel || 'google.com';
  }
}

/**
 * Formats a clean breadcrumb-like URL path (similar to Google SERP display URLs).
 */
export function formatDisplayPath(rawUrl: string, domainFallback?: string): string {
  const safe = safeHttpUrl(rawUrl);
  if (!safe) return domainFallback || 'google.com › search';
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.replace(/^www\./i, '');
    if (host === 'vertexaisearch.cloud.google.com') {
      return domainFallback
        ? domainFallback.replace(/^https?:\/\//i, '').replace(/^www\./i, '')
        : 'Verified web source';
    }
    const segments = parsed.pathname
      .split('/')
      .filter(Boolean)
      .slice(0, 3)
      .map((seg) => {
        try {
          return decodeURIComponent(seg);
        } catch {
          return seg;
        }
      })
      .map((seg) => (seg.length > 26 ? `${seg.slice(0, 24)}…` : seg));
    if (segments.length === 0) return host;
    return `${host} › ${segments.join(' › ')}`;
  } catch {
    return domainFallback || 'google.com';
  }
}

export function isDiscussionDomain(domainOrUrl: string): boolean {
  const lower = domainOrUrl.toLowerCase();
  return (
    lower.includes('reddit.com') ||
    lower.includes('redd.it') ||
    lower.includes('news.ycombinator.com') ||
    lower.includes('stackoverflow.com') ||
    lower.includes('stackexchange.com') ||
    lower.includes('github.com') && lower.includes('/discussions') ||
    lower.includes('quora.com') ||
    lower.includes('forum') ||
    lower.includes('community.') ||
    lower.includes('discourse') ||
    lower.includes('lobste.rs')
  );
}

/**
 * Detects whether a URL is a direct static image rather than an article/thread source.
 */
function isStaticImageUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return (
      /\.(?:png|jpe?g|webp|gif|svg|ico)(?:$|\?)/i.test(parsed.pathname) ||
      host === 'i.redd.it' ||
      host === 'preview.redd.it'
    );
  } catch {
    return false;
  }
}

export interface ExtractedLink {
  url: string;
  domain: string;
  displayPath: string;
  googleUrl: string;
  isDiscussion: boolean;
}

/**
 * Extracts unique, safe http(s) non-image links from pasted or fetched thread text.
 */
export function extractHttpUrlsFromText(
  text: string,
  maxLinks: number = 24,
  excludeUrl?: string | null,
): ExtractedLink[] {
  if (!text) return [];
  const matches = text.match(URL_PATTERN) ?? [];
  const seen = new Set<string>();
  const safeExcluded = safeHttpUrl(excludeUrl);
  if (safeExcluded) {
    seen.add(safeExcluded);
  }
  const results: ExtractedLink[] = [];

  for (const rawMatch of matches) {
    if (results.length >= maxLinks) break;
    const cleaned = rawMatch.replace(TRAILING_PUNCTUATION, '');
    const safe = safeHttpUrl(cleaned);
    if (!safe || seen.has(safe) || isStaticImageUrl(safe)) continue;
    seen.add(safe);
    const domain = formatDisplayDomain(safe);
    results.push({
      url: safe,
      domain,
      displayPath: formatDisplayPath(safe),
      googleUrl: buildGoogleSearchUrl(safe),
      isDiscussion: isDiscussionDomain(safe),
    });
  }

  return results;
}

export interface TextLinkSegment {
  type: 'text' | 'url';
  value: string;
  href?: string;
}

/**
 * Splits plain text into safe text and URL segments for React rendering.
 */
export function splitTextWithUrls(text: string): TextLinkSegment[] {
  if (!text || !text.includes('http')) {
    return [{ type: 'text', value: text }];
  }

  const segments: TextLinkSegment[] = [];
  const regex = new RegExp(URL_PATTERN.source, 'gi');
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const start = match.index;
    const raw = match[0];
    const trimmed = raw.replace(TRAILING_PUNCTUATION, '');
    const trailing = raw.slice(trimmed.length);
    const safe = safeHttpUrl(trimmed);

    if (start > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, start) });
    }

    if (safe) {
      segments.push({ type: 'url', value: trimmed, href: safe });
    } else {
      segments.push({ type: 'text', value: trimmed });
    }

    if (trailing) {
      segments.push({ type: 'text', value: trailing });
    }

    lastIndex = start + raw.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', value: text }];
}

/**
 * Checks if a hostname is likely a grounding redirect that works in browsers
 * and extracts a readable host monogram letter.
 */
export function getDomainMonogram(domain: string): string {
  const cleaned = domain.replace(/^www\./i, '').trim();
  if (!cleaned) return 'W';
  return cleaned.charAt(0).toUpperCase();
}

/**
 * Formats safe route, step, status, and duration metadata for collapsed link failure details.
 */
export function formatLinkDiagnosticsLine(diag: LinkDiagnostics): string {
  const parts = [`route: ${diag.route}`, `step: ${diag.step}`];
  if (typeof diag.status === 'number' && Number.isFinite(diag.status) && diag.status > 0) {
    parts.push(`status: ${diag.status}`);
  }
  parts.push(`${Math.max(0, Math.round(diag.durationMs))} ms`);
  return parts.join(' · ');
}

