import type {
  ActualProvider,
  ComparisonOption,
  ComparisonRow,
  ContentNote,
  MentionedItem,
  MentionedItemWithCount,
  RawThreadSummary,
  Sentiment,
  SummaryLanguage,
  SummaryLength,
  SummaryOptions,
  ThreadImage,
  ThreadSummary,
  ThreadType,
  ThreadVideo,
} from '../types/thread.ts';
import { buildLanguagePromptRule } from './i18n.ts';

export const MAX_THREAD_CHARS = 40_000;

export const SUMMARY_SYSTEM_PROMPT_BASE =
  'Summarize online discussion threads using ONLY what is in the thread. Never invent facts, names, numbers or quotes. Give more weight to points many commenters repeat or that are well-supported. If the thread doesn\'t contain enough information, say so.';

const LENGTH_RULES: Record<
  SummaryLength,
  { maxItems: number; maxWords: number; tldrGuide: string }
> = {
  Brief: {
    maxItems: 4,
    maxWords: 35,
    tldrGuide: '2-3 clear sentences summarizing the verdict and core trade-off',
  },
  Normal: {
    maxItems: 7,
    maxWords: 65,
    tldrGuide:
      '4-5 detailed sentences covering the main consensus, runner-ups, price/context details, and key caveats',
  },
  Detailed: {
    maxItems: 10,
    maxWords: 90,
    tldrGuide:
      '5-7 thorough sentences covering full reasoning, specific numbers, runner-ups, and important exceptions',
  },
};

const VALID_THREAD_TYPES: ReadonlySet<ThreadType> = new Set([
  'question',
  'discussion',
  'recommendations',
  'news',
  'rant',
]);

const VALID_SENTIMENTS: ReadonlySet<Sentiment> = new Set([
  'positive',
  'mixed',
  'negative',
]);

export function truncateThreadInput(raw: string): { text: string; wasTruncated: boolean } {
  if (raw.length <= MAX_THREAD_CHARS) {
    return { text: raw, wasTruncated: false };
  }
  return {
    text: raw.slice(0, MAX_THREAD_CHARS),
    wasTruncated: true,
  };
}

export function isSingleHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function buildSummarySystemPrompt(options: SummaryOptions): string {
  const { maxItems, maxWords, tldrGuide } = LENGTH_RULES[options.length];
  const focusLine = options.focus.trim()
    ? `Prioritize and focus specifically on this angle when relevant: "${options.focus.trim()}".\n`
    : '';
  const languageRule = buildLanguagePromptRule(options.language);

  return `${SUMMARY_SYSTEM_PROMPT_BASE}

${languageRule}

Length & depth constraints (${options.length}):
- Include up to ${maxItems} thorough items in each array (agreement, disagreements, mentioned_items, key_quotes, caveats) whenever the thread supports them.
- Write substantive, informative prose rather than terse fragments (up to ~${maxWords} words per item where supported by the thread).
- Write all descriptive text values in ${options.language}. Keep JSON property names, "thread_type", and "sentiment" enum values strictly in English.
- Summarize normal discussions objectively even when commenters use casual slang, profanity, relationship talk, or heated debate. Only refuse if the thread contains genuinely explicit 18+ pornographic or sexually explicit adult material.
${focusLine}
Return a single JSON object matching this exact schema:
{
  "title": "short descriptive title",
  "tldr": "${tldrGuide}",
  "thread_type": "question | discussion | recommendations | news | rant",
  "agreement_level": 0,
  "agreement": ["well-explained points most commenters agree on, including the reasoning and examples cited"],
  "disagreements": [{"topic": "...", "sides": ["one detailed view with reasoning", "other detailed view with reasoning"]}],
  "best_answer": {"summary": "clear consensus answer sentence", "why": "2-3 sentences explaining why commenters chose this, prices/specs mentioned, and who it fits best"} or null,
  "mentioned_items": [{"name": "product, tool or place", "sentiment": "positive | mixed | negative", "note": "detailed explanation of why commenters praised or criticized it"}],
  "key_quotes": ["verbatim quotes from the thread, up to 35 words each, copied word-for-word"],
  "caveats": ["specific warnings, edge cases, or missing context commenters flagged"],
  "action_items": ["practical next steps, checks, or things to verify recommended by commenters (empty array if none apply)"],
  "highlighted_words": ["important keywords, prices, specs, or recurring terms from the thread"],
  "comparisons": [{"aspect": "Price, durability, or feature", "options": [{"name": "Option A", "detail": "thorough comparison note"}, {"name": "Option B", "detail": "thorough comparison note"}]}],
  "content_note": "none | mature | disturbing"
}
Note: "agreement_level" must be an integer from 0 to 100 estimating how much commenters agree. Set "content_note" to "none" for normal discussions (including casual slang, profanity, relationship talk, heated debate, health, or news); set it to "mature" only for explicit 18+ adult sexual/NSFW content, or "disturbing" only for graphic violence, gore, or self-harm encouragement.`;
}

export function buildSummaryUserMessage(
  sourceText: string,
  language: SummaryLanguage,
): string {
  return `${buildLanguagePromptRule(language)}\n\nHere is the discussion thread text:\n\n${sourceText}`;
}

export function stripCodeFences(raw: string): string {
  let cleaned = raw.trim();
  // Remove leading/trailing markdown code fences like ```json ... ```
  cleaned = cleaned.replace(/^```(?:json|JSON)?\s*\n?/, '');
  cleaned = cleaned.replace(/\n?```\s*$/, '');
  return cleaned.trim();
}

export function extractJsonObject(raw: string): string {
  const unfenced = stripCodeFences(raw);
  const firstBrace = unfenced.indexOf('{');
  const lastBrace = unfenced.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace < firstBrace) {
    throw new Error('MALFORMED_JSON');
  }
  return unfenced.slice(firstBrace, lastBrace + 1);
}

export function parseRawSummaryJson(raw: string): RawThreadSummary {
  const jsonSlice = extractJsonObject(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonSlice);
  } catch {
    throw new Error('MALFORMED_JSON');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('MALFORMED_JSON');
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.title !== 'string' || typeof obj.tldr !== 'string') {
    throw new Error('MALFORMED_JSON');
  }

  const rawType = typeof obj.thread_type === 'string' ? obj.thread_type.toLowerCase().trim() : '';
  const thread_type: ThreadType = VALID_THREAD_TYPES.has(rawType as ThreadType)
    ? (rawType as ThreadType)
    : 'discussion';

  const rawAgreementLevel = Number(obj.agreement_level);
  const agreement_level = Number.isFinite(rawAgreementLevel)
    ? Math.max(0, Math.min(100, Math.round(rawAgreementLevel)))
    : 50;

  const toStringArray = (val: unknown): string[] =>
    Array.isArray(val)
      ? val
          .filter((item): item is string => typeof item === 'string')
          .map((s) => s.trim())
          .filter((s) => s.length > 0)
      : [];

  const disagreements = Array.isArray(obj.disagreements)
    ? obj.disagreements
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
        .map((d) => {
          const topic = typeof d.topic === 'string' ? d.topic.trim() : '';
          const sidesRaw = Array.isArray(d.sides)
            ? d.sides.filter((s): s is string => typeof s === 'string').map((s) => s.trim())
            : [];
          return {
            topic,
            sides: sidesRaw,
          };
        })
        .filter((d) => d.topic.length > 0 && d.sides.length >= 2)
    : [];

  let best_answer: RawThreadSummary['best_answer'] = null;
  if (obj.best_answer && typeof obj.best_answer === 'object' && !Array.isArray(obj.best_answer)) {
    const ba = obj.best_answer as Record<string, unknown>;
    const summary = typeof ba.summary === 'string' ? ba.summary.trim() : '';
    const why = typeof ba.why === 'string' ? ba.why.trim() : '';
    if (summary.length > 0) {
      best_answer = { summary, why };
    }
  }

  const mentioned_items: MentionedItem[] = Array.isArray(obj.mentioned_items)
    ? obj.mentioned_items
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
        .map((m) => {
          const name = typeof m.name === 'string' ? m.name.trim() : '';
          const rawSentiment =
            typeof m.sentiment === 'string' ? m.sentiment.toLowerCase().trim() : '';
          const sentiment: Sentiment = VALID_SENTIMENTS.has(rawSentiment as Sentiment)
            ? (rawSentiment as Sentiment)
            : 'mixed';
          const note = typeof m.note === 'string' ? m.note.trim() : '';
          return { name, sentiment, note };
        })
        .filter((m) => m.name.length > 0)
    : [];

  const comparisons: ComparisonRow[] = Array.isArray(obj.comparisons)
    ? obj.comparisons
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
        .map((c) => {
          const aspect = typeof c.aspect === 'string' ? c.aspect.trim() : '';
          const options: ComparisonOption[] = Array.isArray(c.options)
            ? c.options
                .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
                .map((o) => ({
                  name: typeof o.name === 'string' ? o.name.trim() : '',
                  detail: typeof o.detail === 'string' ? o.detail.trim() : '',
                }))
                .filter((o) => o.name.length > 0 && o.detail.length > 0)
            : [];
          return { aspect, options };
        })
        .filter((c) => c.aspect.length > 0 && c.options.length >= 2)
    : [];

  const rawContentNote =
    typeof obj.content_note === 'string' ? obj.content_note.toLowerCase().trim() : '';
  const content_note: ContentNote | undefined =
    rawContentNote === 'mature' || rawContentNote === 'disturbing' || rawContentNote === 'none'
      ? (rawContentNote as ContentNote)
      : undefined;

  return {
    title: obj.title.trim(),
    tldr: obj.tldr.trim(),
    thread_type,
    agreement_level,
    agreement: toStringArray(obj.agreement),
    disagreements,
    best_answer,
    mentioned_items,
    key_quotes: toStringArray(obj.key_quotes),
    caveats: toStringArray(obj.caveats),
    action_items: toStringArray(obj.action_items),
    highlighted_words: toStringArray(obj.highlighted_words),
    comparisons,
    ...(content_note && content_note !== 'none' ? { content_note } : {}),
  };
}

function stripOuterQuotes(quote: string): string {
  return quote.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
}

/**
 * Anti-hallucination check #1:
 * Drop any key quote that does not appear verbatim in the pasted text
 * (case-insensitive, whitespace-normalized).
 */
export function filterVerifiedQuotes(quotes: string[], sourceText: string): string[] {
  const normalizedSource = normalizeWhitespace(sourceText).toLowerCase();
  if (!normalizedSource) {
    return [];
  }

  const seen = new Set<string>();
  const verified: string[] = [];

  for (const rawQuote of quotes) {
    const stripped = stripOuterQuotes(rawQuote);
    const normalizedQuote = normalizeWhitespace(stripped).toLowerCase();
    if (normalizedQuote.length < 4) {
      continue;
    }
    if (normalizedSource.includes(normalizedQuote) && !seen.has(normalizedQuote)) {
      seen.add(normalizedQuote);
      verified.push(stripped);
    }
  }

  return verified;
}

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Count occurrences of an item name in the pasted thread text.
 * Uses boundary-aware matching for alphanumeric boundaries to avoid false positives
 * (e.g., "LG" inside "algorithm"), while supporting punctuation/spaces in product names.
 */
export function countItemOccurrences(itemName: string, sourceText: string): number {
  const trimmed = itemName.trim();
  if (!trimmed || !sourceText) {
    return 0;
  }

  const normalizedName = normalizeWhitespace(trimmed);
  const normalizedSource = normalizeWhitespace(sourceText);

  const startsWithWord = /[a-zA-Z0-9]/.test(normalizedName[0]);
  const endsWithWord = /[a-zA-Z0-9]/.test(normalizedName[normalizedName.length - 1]);
  const prefix = startsWithWord ? '(?<![a-zA-Z0-9])' : '';
  const suffix = endsWithWord ? '(?![a-zA-Z0-9])' : '';

  const pattern = new RegExp(`${prefix}${escapeRegex(normalizedName)}${suffix}`, 'gi');
  const matches = normalizedSource.match(pattern);
  return matches ? matches.length : 0;
}

/**
 * Anti-hallucination check #2:
 * Count occurrences in pasted text in code, drop items with 0 occurrences,
 * deduplicate by lowercase name, and sort descending by count.
 */
export function countAndFilterMentions(
  items: MentionedItem[],
  sourceText: string,
): MentionedItemWithCount[] {
  const seen = new Set<string>();
  const verified: MentionedItemWithCount[] = [];

  for (const item of items) {
    const key = normalizeWhitespace(item.name).toLowerCase();
    if (!key || seen.has(key)) {
      continue;
    }
    const count = countItemOccurrences(item.name, sourceText);
    if (count > 0) {
      seen.add(key);
      verified.push({
        ...item,
        count,
      });
    }
  }

  verified.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return verified;
}

/**
 * Estimate how many comments / replies were analyzed in the pasted text.
 */
export function estimateCommentCount(sourceText: string): number {
  const trimmed = sourceText.trim();
  if (!trimmed) {
    return 0;
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim());
  let markerHits = 0;

  for (const line of lines) {
    if (!line) continue;
    if (
      /^(u\/|@|comment\s+#?\d+|reply|#|\[?\d+\s*(pts|points|upvotes|likes|ago))/i.test(line) ||
      /\b(\d+\s*(points|upvotes|hrs?\s*ago|hours?\s*ago|days?\s*ago|mins?\s*ago|ago))\b/i.test(
        line,
      )
    ) {
      markerHits += 1;
    }
  }

  if (markerHits >= 2) {
    return markerHits;
  }

  const paragraphs = trimmed
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 15);

  return Math.max(1, paragraphs.length);
}

export function filterVerifiedKeywords(
  rawKeywords: string[],
  sourceText: string,
  mentionedItems: MentionedItemWithCount[] = [],
  maxKeywords: number = 10,
): string[] {
  const normalizedSource = normalizeWhitespace(sourceText).toLowerCase();
  if (!normalizedSource) {
    return [];
  }

  const seen = new Set<string>();
  const verified: string[] = [];

  const tryAdd = (raw: string) => {
    const cleaned = normalizeWhitespace(raw).replace(/^["'“”‘’#]+|["'“”‘’.,;:!?]+$/g, '').trim();
    const lower = cleaned.toLowerCase();
    if (cleaned.length < 2 || cleaned.length > 42 || seen.has(lower)) {
      return;
    }
    if (normalizedSource.includes(lower)) {
      seen.add(lower);
      verified.push(cleaned);
    }
  };

  for (const kw of rawKeywords) {
    if (verified.length >= maxKeywords) break;
    tryAdd(kw);
  }

  // Enrich with top mentioned item names and salient price/spec tokens from sourceText
  for (const item of mentionedItems) {
    if (verified.length >= maxKeywords) break;
    tryAdd(item.name);
  }

  if (verified.length < 4) {
    const tokenMatches =
      sourceText.match(
        /(?:₹|\$|€|£)\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKlLmM])?|\b\d+(?:\.\d+)?[kKlL]\b|\b(?:RTX|GTX|RX|M[1-5])\s?\d{3,4}[A-Za-z]*\b/g,
      ) ?? [];
    for (const token of tokenMatches) {
      if (verified.length >= maxKeywords) break;
      tryAdd(token);
    }
  }

  return verified.slice(0, maxKeywords);
}

export function finalizeSummary(raw: RawThreadSummary, sourceText: string): ThreadSummary {
  const mentioned_items = countAndFilterMentions(raw.mentioned_items, sourceText);
  return {
    title: raw.title,
    tldr: raw.tldr,
    thread_type: raw.thread_type,
    agreement_level: raw.agreement_level,
    agreement: raw.agreement,
    disagreements: raw.disagreements.map((d) => ({
      topic: d.topic,
      sides: [d.sides[0], d.sides[1]],
    })),
    best_answer: raw.best_answer,
    mentioned_items,
    key_quotes: filterVerifiedQuotes(raw.key_quotes, sourceText),
    caveats: raw.caveats,
    action_items: (raw.action_items ?? []).slice(0, 6),
    highlighted_words: filterVerifiedKeywords(
      raw.highlighted_words ?? [],
      sourceText,
      mentioned_items,
    ),
    comparisons: (raw.comparisons ?? []).slice(0, 6),
    estimated_comments: estimateCommentCount(sourceText),
    ...(raw.language_fallback_note ? { language_fallback_note: raw.language_fallback_note } : {}),
    ...(raw.content_note && raw.content_note !== 'none'
      ? { content_note: raw.content_note }
      : {}),
  };
}

export function formatRelativeTime(isoDate: string, nowMs: number = Date.now()): string {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) {
    return 'just now';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(parsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatSummaryPlainText(
  summary: ThreadSummary,
  provider: ActualProvider,
): string {
  const lines: string[] = [];
  lines.push(summary.title);
  lines.push(`${summary.thread_type} · answered by ${provider}`);
  lines.push('');
  lines.push(summary.tldr);

  if (summary.agreement.length > 0) {
    lines.push('');
    lines.push('What people agree on:');
    for (const point of summary.agreement) {
      lines.push(`- ${point}`);
    }
  }

  if (summary.disagreements.length > 0) {
    lines.push('');
    lines.push('Where they disagree:');
    for (const item of summary.disagreements) {
      lines.push(`- ${item.topic}: ${item.sides[0]} vs ${item.sides[1]}`);
    }
  }

  if (summary.best_answer) {
    lines.push('');
    lines.push('Best answer:');
    lines.push(summary.best_answer.summary);
    if (summary.best_answer.why) {
      lines.push(`Why: ${summary.best_answer.why}`);
    }
  }

  if (summary.key_quotes.length > 0) {
    lines.push('');
    lines.push('Key quotes:');
    for (const quote of summary.key_quotes) {
      lines.push(`"${quote}"`);
    }
  }

  if (summary.caveats.length > 0) {
    lines.push('');
    lines.push('Caveats:');
    for (const caveat of summary.caveats) {
      lines.push(`- ${caveat}`);
    }
  }

  if (summary.action_items.length > 0) {
    lines.push('');
    lines.push('Action checklist:');
    for (const item of summary.action_items) {
      lines.push(`[ ] ${item}`);
    }
  }

  return lines.join('\n');
}

export function formatSummaryMarkdown(
  summary: ThreadSummary,
  provider: ActualProvider,
): string {
  const lines: string[] = [];
  lines.push(`# ${summary.title}`);
  lines.push('');
  lines.push(
    `*${summary.thread_type} · answered by ${provider} · ${summary.agreement_level}% agreement*`,
  );
  lines.push('');
  lines.push(summary.tldr);

  if (summary.agreement.length > 0) {
    lines.push('');
    lines.push('## What people agree on');
    for (const point of summary.agreement) {
      lines.push(`- ${point}`);
    }
  }

  if (summary.disagreements.length > 0) {
    lines.push('');
    lines.push('## Where they disagree');
    for (const item of summary.disagreements) {
      lines.push(`- **${item.topic}**: ${item.sides[0]} *vs* ${item.sides[1]}`);
    }
  }

  if (summary.best_answer) {
    lines.push('');
    lines.push('## Best answer');
    lines.push(`> ${summary.best_answer.summary}`);
    if (summary.best_answer.why) {
      lines.push(`>`);
      lines.push(`> *Why:* ${summary.best_answer.why}`);
    }
  }

  if (summary.mentioned_items.length > 0) {
    lines.push('');
    lines.push('## Mentioned in the thread');
    for (const item of summary.mentioned_items) {
      const noun = item.count === 1 ? 'time' : 'times';
      lines.push(
        `- **${item.name}** (${item.sentiment}, mentioned ${item.count} ${noun}): ${item.note}`,
      );
    }
  }

  if (summary.key_quotes.length > 0) {
    lines.push('');
    lines.push('## Key quotes');
    for (const quote of summary.key_quotes) {
      lines.push(`- "${quote}"`);
    }
  }

  if (summary.caveats.length > 0) {
    lines.push('');
    lines.push('## Caveats');
    for (const caveat of summary.caveats) {
      lines.push(`- ${caveat}`);
    }
  }

  if (summary.action_items.length > 0) {
    lines.push('');
    lines.push('## Action checklist');
    for (const item of summary.action_items) {
      lines.push(`- [ ] ${item}`);
    }
  }

  return lines.join('\n');
}

export interface TextSnippet {
  id: string;
  before: string;
  match: string;
  after: string;
}

/**
 * Extracts plain-text context snippets around case-insensitive matches of `query`
 * inside `sourceText`, suitable for safe React text rendering without HTML injection.
 */
export function extractMatchingSnippets(
  sourceText: string,
  query: string,
  maxSnippets: number = 12,
): TextSnippet[] {
  const cleanQuery = normalizeWhitespace(query);
  if (!sourceText.trim() || !cleanQuery) {
    return [];
  }

  const lines = sourceText
    .split(/\r?\n/)
    .map((line) => normalizeWhitespace(line))
    .filter((line) => line.length > 0);

  const lowerQuery = cleanQuery.toLowerCase();
  const snippets: TextSnippet[] = [];

  for (let i = 0; i < lines.length && snippets.length < maxSnippets; i += 1) {
    const line = lines[i];
    const matchIndex = line.toLowerCase().indexOf(lowerQuery);
    if (matchIndex === -1) continue;

    const contextRadius = 110;
    const start = Math.max(0, matchIndex - contextRadius);
    const end = Math.min(line.length, matchIndex + cleanQuery.length + contextRadius);

    const beforeRaw = line.slice(start, matchIndex);
    const match = line.slice(matchIndex, matchIndex + cleanQuery.length);
    const afterRaw = line.slice(matchIndex + cleanQuery.length, end);

    snippets.push({
      id: `${i}-${matchIndex}`,
      before: `${start > 0 ? '…' : ''}${beforeRaw}`,
      match,
      after: `${afterRaw}${end < line.length ? '…' : ''}`,
    });
  }

  return snippets;
}

/**
 * Generates up to 3 grounded, clickable follow-up question prompts directly
 * from the structured summary's disagreements, mentioned items, and caveats.
 */
export function buildSuggestedQuestions(summary: ThreadSummary): string[] {
  const suggestions: string[] = [];

  if (summary.disagreements.length > 0) {
    suggestions.push(`Why do commenters disagree about ${summary.disagreements[0].topic}?`);
  }

  if (summary.mentioned_items.length >= 2) {
    suggestions.push(
      `How do ${summary.mentioned_items[0].name} and ${summary.mentioned_items[1].name} compare in this thread?`,
    );
  } else if (summary.mentioned_items.length === 1) {
    suggestions.push(
      `What pros and cons were mentioned for ${summary.mentioned_items[0].name}?`,
    );
  }

  if (summary.caveats.length > 0) {
    suggestions.push('What warnings or missing context did commenters point out?');
  } else if (summary.best_answer) {
    suggestions.push('What details support the top recommendation?');
  }

  return suggestions.slice(0, 3);
}

/**
 * Estimates reading time saved (in minutes) comparing the raw thread length
 * against the generated summary at 220 words per minute.
 */
export function estimateReadingTimeSaved(
  sourceText: string,
  summary: ThreadSummary,
): string {
  const countWords = (text: string) =>
    text.trim() ? text.trim().split(/\s+/).length : 0;

  const sourceWords = countWords(sourceText);
  if (sourceWords === 0) {
    return '—';
  }

  const summaryText = [
    summary.title,
    summary.tldr,
    ...summary.agreement,
    ...summary.disagreements.flatMap((d) => [d.topic, ...d.sides]),
    summary.best_answer?.summary ?? '',
    summary.best_answer?.why ?? '',
    ...summary.caveats,
  ].join(' ');

  const summaryWords = countWords(summaryText);
  const netWordsSaved = Math.max(0, sourceWords - summaryWords);
  const minutesSaved = Math.round(netWordsSaved / 220);

  if (minutesSaved < 1) {
    return '< 1 min';
  }
  return `~${minutesSaved} min`;
}

export interface HighlightSegment {
  text: string;
  highlighted: boolean;
}

/**
 * Splits plain text into literal segments marking case-insensitive occurrences of
 * `terms` so React can render <mark> spans safely without HTML injection.
 */
export function splitTextByHighlightTerms(
  text: string,
  terms: string[],
): HighlightSegment[] {
  const cleanTerms = Array.from(
    new Set(
      terms
        .map((t) => normalizeWhitespace(t))
        .filter((t) => t.length >= 2),
    ),
  ).sort((a, b) => b.length - a.length);

  if (!text || cleanTerms.length === 0) {
    return [{ text, highlighted: false }];
  }

  const pattern = new RegExp(`(${cleanTerms.map(escapeRegex).join('|')})`, 'gi');
  const parts = text.split(pattern);
  const lowerSet = new Set(cleanTerms.map((t) => t.toLowerCase()));

  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      highlighted: lowerSet.has(part.toLowerCase()),
    }));
}

/**
 * Extracts safe http/https image URLs pasted inside discussion text (e.g. i.redd.it,
 * i.imgur.com, or direct .png/.jpg/.webp/.gif URLs).
 */
export function extractImageUrlsFromText(text: string, maxImages: number = 6): ThreadImage[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s<>"')]+/gi) ?? [];
  const seen = new Set<string>();
  const images: ThreadImage[] = [];

  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?]+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(cleaned);
    } catch {
      continue;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
    const host = parsed.hostname.toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();
    const isImageExt = /\.(?:png|jpe?g|webp|gif)(?:$|\?)/i.test(pathLower);
    const isKnownImageHost =
      host === 'i.redd.it' ||
      host === 'preview.redd.it' ||
      host === 'i.imgur.com';

    if (!isImageExt && !isKnownImageHost) continue;
    if (seen.has(parsed.toString())) continue;
    seen.add(parsed.toString());
    images.push({
      url: parsed.toString(),
      alt: `Image from ${host}`,
    });
    if (images.length >= maxImages) break;
  }

  return images;
}

export interface VideoClassificationMeta {
  posterUrl?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  isGif?: boolean;
  mimeType?: string;
}

function cleanVideoHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '');
}

/**
 * Extracts the Reddit video asset ID from a v.redd.it URL when present.
 */
export function extractRedditVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (cleanVideoHost(parsed.hostname) !== 'v.redd.it') return null;
    const firstSeg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return /^[A-Za-z0-9]{4,24}$/.test(firstSeg) ? firstSeg : null;
  } catch {
    return null;
  }
}

/**
 * Builds ordered candidate audio track URLs for a Reddit v.redd.it video stream.
 */
export function deriveRedditAudioCandidates(rawUrl: string): string[] {
  const id = extractRedditVideoId(rawUrl);
  if (!id) return [];
  return [
    `https://v.redd.it/${id}/DASH_AUDIO_128.mp4`,
    `https://v.redd.it/${id}/DASH_AUDIO_64.mp4`,
    `https://v.redd.it/${id}/DASH_audio.mp4`,
    `https://v.redd.it/${id}/audio`,
  ];
}

/**
 * Classifies a safe http/https URL into a playable direct video, embed, HLS stream, or video link.
 * Converts Imgur .gifv URLs to direct .mp4 URLs and resolves YouTube/Vimeo/Streamable/Dailymotion/RedGIFs embeds.
 */
export function classifyVideoUrl(
  rawUrl: string,
  defaultTitle?: string,
  meta?: VideoClassificationMeta,
): ThreadVideo | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

  const host = cleanVideoHost(parsed.hostname);
  const pathLower = parsed.pathname.toLowerCase();
  const title = normalizeWhitespace(defaultTitle || '') || `Video from ${host}`;

  const withOptionalMeta = (base: ThreadVideo): ThreadVideo => {
    const out: ThreadVideo = { ...base };
    if (meta?.posterUrl) out.posterUrl = meta.posterUrl;
    if (typeof meta?.width === 'number' && Number.isFinite(meta.width) && meta.width > 0) {
      out.width = Math.round(meta.width);
    }
    if (typeof meta?.height === 'number' && Number.isFinite(meta.height) && meta.height > 0) {
      out.height = Math.round(meta.height);
    }
    if (typeof meta?.durationSec === 'number' && Number.isFinite(meta.durationSec) && meta.durationSec > 0) {
      out.durationSec = Math.round(meta.durationSec);
    }
    if (meta?.isGif) out.isGif = true;
    return out;
  };

  // Imgur .gifv -> direct .mp4 stream
  if ((host === 'i.imgur.com' || host === 'imgur.com') && /\.gifv$/i.test(pathLower)) {
    const mp4Url = new URL(parsed.toString());
    mp4Url.pathname = parsed.pathname.replace(/\.gifv$/i, '.mp4');
    mp4Url.hostname = 'i.imgur.com';
    return withOptionalMeta({
      url: mp4Url.toString(),
      title,
      kind: 'direct',
      sourceHost: 'i.imgur.com',
      isGif: true,
    });
  }

  // Direct video file extensions (including Reddit DASH_*.mp4 streams)
  if (/\.(?:mp4|webm|mov|m4v|ogv)(?:$|\?)/i.test(pathLower)) {
    const redditId = !meta?.isGif ? extractRedditVideoId(parsed.toString()) : null;
    return withOptionalMeta({
      url: parsed.toString(),
      title,
      kind: 'direct',
      sourceHost: host,
      ...(redditId
        ? {
            hlsUrl: `https://v.redd.it/${redditId}/HLSPlaylist.m3u8`,
            audioUrl: `https://v.redd.it/${redditId}/DASH_AUDIO_128.mp4`,
          }
        : {}),
    });
  }

  // HLS playlist
  if (/\.m3u8(?:$|\?)/i.test(pathLower)) {
    const redditId = !meta?.isGif ? extractRedditVideoId(parsed.toString()) : null;
    return withOptionalMeta({
      url: parsed.toString(),
      title,
      kind: 'hls',
      hlsUrl: parsed.toString(),
      sourceHost: host,
      ...(redditId ? { audioUrl: `https://v.redd.it/${redditId}/DASH_AUDIO_128.mp4` } : {}),
    });
  }

  // Explicit video mime hint (e.g. og:video:type = video/mp4)
  if (meta?.mimeType && /^video\/(mp4|webm|ogg|quicktime)/i.test(meta.mimeType)) {
    return withOptionalMeta({
      url: parsed.toString(),
      title,
      kind: 'direct',
      sourceHost: host,
    });
  }

  // YouTube (watch, shorts, live, embed, youtu.be)
  let youtubeId: string | null = null;
  if (host === 'youtu.be') {
    const candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    if (/^[A-Za-z0-9_-]{6,20}$/.test(candidate)) {
      youtubeId = candidate;
    }
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    if (parsed.pathname === '/watch') {
      const v = parsed.searchParams.get('v') ?? '';
      if (/^[A-Za-z0-9_-]{6,20}$/.test(v)) youtubeId = v;
    } else {
      const segs = parsed.pathname.split('/').filter(Boolean);
      if (
        segs.length >= 2 &&
        (segs[0] === 'shorts' || segs[0] === 'embed' || segs[0] === 'live' || segs[0] === 'v') &&
        /^[A-Za-z0-9_-]{6,20}$/.test(segs[1])
      ) {
        youtubeId = segs[1];
      }
    }
  }
  if (youtubeId) {
    return withOptionalMeta({
      url: parsed.toString(),
      title,
      kind: 'embed',
      embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`,
      posterUrl: meta?.posterUrl ?? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
      sourceHost: 'youtube.com',
    });
  }

  // Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const segs = parsed.pathname.split('/').filter(Boolean);
    const idCandidate = host === 'player.vimeo.com' && segs[0] === 'video' ? segs[1] : segs[0];
    if (idCandidate && /^\d{5,15}$/.test(idCandidate)) {
      return withOptionalMeta({
        url: parsed.toString(),
        title,
        kind: 'embed',
        embedUrl: `https://player.vimeo.com/video/${idCandidate}`,
        sourceHost: 'vimeo.com',
      });
    }
  }

  // Streamable
  if (host === 'streamable.com') {
    const segs = parsed.pathname.split('/').filter(Boolean);
    const idCandidate = segs[0] === 'e' || segs[0] === 's' ? segs[1] : segs[0];
    if (
      idCandidate &&
      /^[a-z0-9]{4,16}$/i.test(idCandidate) &&
      !/^(?:about|login|signup|pricing|privacy|terms|explore)$/i.test(idCandidate)
    ) {
      return withOptionalMeta({
        url: parsed.toString(),
        title,
        kind: 'embed',
        embedUrl: `https://streamable.com/e/${idCandidate}`,
        sourceHost: 'streamable.com',
      });
    }
  }

  // Dailymotion
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    const segs = parsed.pathname.split('/').filter(Boolean);
    const idCandidate =
      host === 'dai.ly'
        ? segs[0]
        : segs[0] === 'video'
          ? segs[1]
          : segs[0] === 'embed' && segs[1] === 'video'
            ? segs[2]
            : null;
    if (idCandidate && /^[a-z0-9]{5,18}$/i.test(idCandidate)) {
      return withOptionalMeta({
        url: parsed.toString(),
        title,
        kind: 'embed',
        embedUrl: `https://www.dailymotion.com/embed/video/${idCandidate}`,
        sourceHost: 'dailymotion.com',
      });
    }
  }

  // RedGIFs
  if (host === 'redgifs.com' || host === 'v3.redgifs.com') {
    const segs = parsed.pathname.split('/').filter(Boolean);
    if (
      segs.length >= 2 &&
      (segs[0] === 'watch' || segs[0] === 'ifr') &&
      /^[a-z0-9_-]{5,60}$/i.test(segs[1])
    ) {
      return withOptionalMeta({
        url: parsed.toString(),
        title,
        kind: 'embed',
        embedUrl: `https://www.redgifs.com/ifr/${segs[1]}`,
        sourceHost: 'redgifs.com',
      });
    }
  }

  // Bare v.redd.it links (when direct fallback_url wasn't present, e.g. pasted text)
  if (host === 'v.redd.it' && parsed.pathname.replace(/\//g, '').length >= 4) {
    return withOptionalMeta({
      url: parsed.toString(),
      title: normalizeWhitespace(defaultTitle || '') || 'Reddit video',
      kind: 'link',
      sourceHost: 'v.redd.it',
    });
  }

  // Twitch clips
  if (
    (host === 'clips.twitch.tv' && /^\/[A-Za-z0-9_-]{6,80}/.test(parsed.pathname)) ||
    (host === 'twitch.tv' && /\/clip\/[A-Za-z0-9_-]{6,80}/.test(parsed.pathname))
  ) {
    return withOptionalMeta({
      url: parsed.toString(),
      title,
      kind: 'link',
      sourceHost: 'twitch.tv',
    });
  }

  return null;
}

/**
 * Extracts safe http/https video URLs pasted inside discussion text (direct .mp4/.webm/.mov,
 * .gifv, v.redd.it, YouTube, Vimeo, Streamable, Dailymotion, Twitch clips).
 */
export function extractVideoUrlsFromText(text: string, maxVideos: number = 6): ThreadVideo[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s<>"')]+/gi) ?? [];
  const seenKeys = new Set<string>();
  const videos: ThreadVideo[] = [];

  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?]+$/, '');
    const classified = classifyVideoUrl(cleaned);
    if (!classified) continue;

    // Dedupe on embedUrl when present (e.g. youtu.be/abc vs youtube.com/watch?v=abc), else url
    const dedupeKey = classified.embedUrl || classified.url;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    videos.push(classified);
    if (videos.length >= maxVideos) break;
  }

  return videos;
}

export function formatSummaryJson(
  summary: ThreadSummary,
  provider: ActualProvider,
  images: ThreadImage[] = [],
  videos: ThreadVideo[] = [],
): string {
  return JSON.stringify(
    {
      provider,
      ...summary,
      ...(images.length > 0 ? { images } : {}),
      ...(videos.length > 0 ? { videos } : {}),
    },
    null,
    2,
  );
}

export interface ParsedThreadComment {
  id: string;
  score: number | null;
  author: string | null;
  timestamp?: string | null;
  depth: number;
  text: string;
}

/**
 * Parses common discussion comment formats (Reddit flattened lines `- (42 pts) u/name: ...`,
 * `[42 pts] ...`, `u/name · 42 points · 5h ago`, `u/name (42 pts): ...`, or standalone blocks)
 * into structured comment entries for top-voted sorting, attribution, and comment display.
 */
export function parseThreadComments(
  sourceText: string,
  maxComments: number = 80,
): ParsedThreadComment[] {
  if (!sourceText.trim()) return [];
  const rawLines = sourceText.split(/\r?\n/);
  const comments: ParsedThreadComment[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const rawLine = rawLines[i];
    if (!rawLine.trim()) continue;

    const leadingSpaces = rawLine.match(/^(\s*)/)?.[1].length ?? 0;
    const depth = Math.min(3, Math.floor(leadingSpaces / 2));
    const trimmed = rawLine.trim();

    // Format 1: `- (42 pts) u/author: comment text` or `- (42 pts) comment text`
    const serverBulletMatch = trimmed.match(
      /^-\s*\((-?\d+)\s*pts?\)\s+(?:((?:u\/|@)[A-Za-z0-9_-]+):\s+)?(.+)$/i,
    );
    if (serverBulletMatch) {
      comments.push({
        id: `c-${i}`,
        score: Number(serverBulletMatch[1]),
        author: serverBulletMatch[2] ?? null,
        timestamp: null,
        depth,
        text: serverBulletMatch[3].trim(),
      });
      continue;
    }

    // Format 1b: `u/author (42 pts): comment text` inline single line
    const inlineAuthorPtsMatch = trimmed.match(
      /^((?:u\/|@)[A-Za-z0-9_-]+)\s*\((-?\d+)\s*(?:pts?|points|upvotes)\)\s*:\s*(.+)$/i,
    );
    if (inlineAuthorPtsMatch) {
      comments.push({
        id: `c-${i}`,
        score: Number(inlineAuthorPtsMatch[2]),
        author: inlineAuthorPtsMatch[1],
        timestamp: null,
        depth,
        text: inlineAuthorPtsMatch[3].trim(),
      });
      continue;
    }

    // Format 2: `u/author · 42 points · 5h ago` or `@author · 42 upvotes` followed by body lines
    const headerMatch = trimmed.match(
      /^((?:u\/|@)[A-Za-z0-9_-]+)\s*[·•|-]\s*(-?\d+)\s*(?:pts?|points|upvotes)(?:\s*[·•|-]\s*(.+))?$/i,
    );
    if (headerMatch) {
      const bodyParts: string[] = [];
      let j = i + 1;
      while (j < rawLines.length) {
        const nextLine = rawLines[j].trim();
        if (
          !nextLine ||
          /^((?:u\/|@)[A-Za-z0-9_-]+)\s*[·•|-]/i.test(nextLine) ||
          /^((?:u\/|@)[A-Za-z0-9_-]+)\s*\((-?\d+)\s*(?:pts?|points|upvotes)\)\s*:/i.test(
            nextLine,
          ) ||
          /^-\s*\((-?\d+)\s*pts?\)/i.test(nextLine)
        ) {
          break;
        }
        bodyParts.push(nextLine);
        j += 1;
      }
      if (bodyParts.length > 0) {
        comments.push({
          id: `c-${i}`,
          score: Number(headerMatch[2]),
          author: headerMatch[1],
          timestamp: headerMatch[3] ? headerMatch[3].trim() : null,
          depth,
          text: bodyParts.join(' '),
        });
        i = j - 1;
        continue;
      }
    }

    // Format 3: Inline `u/author: text` without points
    const bareAuthorMatch = trimmed.match(/^((?:u\/|@)[A-Za-z0-9_-]+):\s+(.{20,})$/);
    if (bareAuthorMatch) {
      comments.push({
        id: `c-${i}`,
        score: null,
        author: bareAuthorMatch[1],
        timestamp: null,
        depth,
        text: bareAuthorMatch[2].trim(),
      });
      continue;
    }

    // Format 4: Fallback substantive lines (ignore short metadata headers)
    if (
      trimmed.length >= 28 &&
      !/^Comments:\s*$/i.test(trimmed) &&
      !/^Posted by\s+/i.test(trimmed) &&
      !/^[-=]{3,}$/.test(trimmed)
    ) {
      const inlinePts = trimmed.match(/\[(-?\d+)\s*(?:pts?|points|upvotes)\]/i);
      comments.push({
        id: `c-${i}`,
        score: inlinePts ? Number(inlinePts[1]) : null,
        author: null,
        timestamp: null,
        depth,
        text: trimmed.replace(/\[(-?\d+)\s*(?:pts?|points|upvotes)\]\s*/i, '').trim(),
      });
    }
  }

  return comments.slice(0, maxComments);
}

export function sortCommentsByTopScore(
  comments: ParsedThreadComment[],
): ParsedThreadComment[] {
  return [...comments].sort((a, b) => {
    const scoreA = a.score ?? -Infinity;
    const scoreB = b.score ?? -Infinity;
    return scoreB - scoreA;
  });
}

export function findCommentAttribution(
  quote: string,
  comments: ParsedThreadComment[],
): ParsedThreadComment | null {
  const cleanQuote = normalizeWhitespace(stripOuterQuotes(quote)).toLowerCase();
  if (cleanQuote.length < 6 || comments.length === 0) return null;

  for (const comment of comments) {
    const cleanText = normalizeWhitespace(comment.text).toLowerCase();
    if (cleanText.includes(cleanQuote)) {
      return comment;
    }
  }

  // Fallback: match significant prefix/substring (in case quote trims punctuation)
  const prefix = cleanQuote.slice(0, Math.min(40, cleanQuote.length));
  if (prefix.length >= 16) {
    for (const comment of comments) {
      const cleanText = normalizeWhitespace(comment.text).toLowerCase();
      if (cleanText.includes(prefix)) {
        return comment;
      }
    }
  }
  return null;
}


