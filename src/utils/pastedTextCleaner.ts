export interface CleanPastedTextResult {
  cleanedText: string;
  removedLines: number;
}

const EXACT_UI_CLUTTER_PATTERNS: RegExp[] = [
  /^(?:reply|share|award|report|save|saved|follow|following|unfollow|hide|crosspost|embed|permalink|parent|context|full comments|give award|upvote|downvote|vote|subscribe|subscribed|join|joined|copy link)$/i,
  /^(?:sort by|sort by:?|best|top|new|hot|rising|controversial|old|q&a|live|suggested)$/i,
  /^sort by\s*:?\s*(?:best|top|new|hot|controversial|old|q&a|live)$/i,
  /^level\s+\d+$/i,
  /^(?:\d+\s+)?more\s+repl(?:y|ies)$/i,
  /^(?:view|load|show)\s+(?:more\s+comments?|more\s+replies|all\s+\d+\s+comments?|entire\s+discussion)$/i,
  /^\d+\s+more\s+(?:comments?|replies?)$/i,
  /^continue\s+this\s+thread$/i,
  /^(?:skip to main content|go to comments|search reddit|create post|open in app|get app|get the reddit app|use app)$/i,
  /^(?:log\s*in|sign\s*in|sign\s*up|log\s*in\s+or\s+sign\s*up|create\s+(?:an\s+)?account|continue\s+with\s+(?:google|apple|email)|accept\s+all(?:\s+cookies)?|reject\s+(?:all|non-essential)(?:\s+cookies)?|manage\s+cookies|cookie\s+(?:settings|preferences|policy))$/i,
  /^[•·|—–]+$/,
];

const EXPLICIT_COUNT_LINE_RE =
  /^[+-]?\d+(?:\.\d+)?[kKmMbB]?\s*(?:votes?|upvotes?|downvotes?|awards?)$|^awards?\s*\(\d+\)$/i;

const BARE_COUNT_LINE_RE = /^[+-]?\d+(?:\.\d+)?[kKmM]?$/;

function looksLikeSentence(trimmed: string): boolean {
  if (!trimmed) return false;
  // Comment-structured lines are real thread content
  if (/^(?:-\s*\(-?\d+\s*pts?\)|u\/|@)/i.test(trimmed)) {
    return true;
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 6) {
    return true;
  }
  if (words.length >= 3 && /[.?!:]$/.test(trimmed)) {
    return true;
  }
  return false;
}

function isExplicitUiClutter(trimmed: string): boolean {
  if (!trimmed || looksLikeSentence(trimmed)) return false;
  if (EXPLICIT_COUNT_LINE_RE.test(trimmed)) return true;
  return EXACT_UI_CLUTTER_PATTERNS.some((re) => re.test(trimmed));
}

export function looksLikeCopiedWebPage(raw: string): boolean {
  if (!raw || !raw.includes('\n')) return false;
  const lines = raw.split(/\r?\n/);
  let explicitHits = 0;
  for (const line of lines) {
    if (isExplicitUiClutter(line.trim())) {
      explicitHits += 1;
      if (explicitHits >= 2) return true;
    }
  }
  return false;
}

export function cleanPastedWebText(raw: string): CleanPastedTextResult {
  if (!looksLikeCopiedWebPage(raw)) {
    return { cleanedText: raw, removedLines: 0 };
  }

  const lines = raw.split(/\r?\n/);
  const kept: string[] = [];
  let removedLines = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (
      trimmed &&
      (isExplicitUiClutter(trimmed) ||
        (BARE_COUNT_LINE_RE.test(trimmed) && !looksLikeSentence(trimmed)))
    ) {
      removedLines += 1;
      continue;
    }
    kept.push(line);
  }

  if (removedLines === 0) {
    return { cleanedText: raw, removedLines: 0 };
  }

  // Collapse consecutive blank lines to a single blank line and trim outer blank lines
  const collapsed: string[] = [];
  let prevBlank = true;
  for (const line of kept) {
    const isBlank = line.trim().length === 0;
    if (isBlank) {
      if (!prevBlank) {
        collapsed.push('');
        prevBlank = true;
      }
    } else {
      collapsed.push(line);
      prevBlank = false;
    }
  }
  while (collapsed.length > 0 && collapsed[collapsed.length - 1].trim().length === 0) {
    collapsed.pop();
  }

  return {
    cleanedText: collapsed.join('\n'),
    removedLines,
  };
}
