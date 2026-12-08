import type { Sentiment, ThreadType } from '../types/thread';

export type VisualThreadCategory =
  | 'recommendations'
  | 'hardware'
  | 'engineering'
  | 'travel'
  | 'reading';

export const CATEGORY_COLORS: Record<string, string> = {
  recommendations: '#7C3AED',
  hardware: '#2563EB',
  question: '#2563EB',
  engineering: '#0D9488',
  discussion: '#0D9488',
  travel: '#EA580C',
  news: '#E11D48',
  reading: '#E11D48',
  rant: '#E11D48',
};

export const VISUAL_CATEGORY_META: Record<
  VisualThreadCategory,
  { label: string; color: string; chipClass: string }
> = {
  recommendations: {
    label: 'Recommendations',
    color: '#7C3AED',
    chipClass:
      'bg-[#7C3AED]/12 text-[#6D28D9] dark:bg-[#7C3AED]/20 dark:text-[#C4B5FD]',
  },
  hardware: {
    label: 'Hardware',
    color: '#2563EB',
    chipClass:
      'bg-[#2563EB]/12 text-[#1D4ED8] dark:bg-[#2563EB]/20 dark:text-[#93C5FD]',
  },
  engineering: {
    label: 'Engineering',
    color: '#0D9488',
    chipClass:
      'bg-[#0D9488]/12 text-[#0F766E] dark:bg-[#0D9488]/22 dark:text-[#5EEAD4]',
  },
  travel: {
    label: 'Travel',
    color: '#EA580C',
    chipClass:
      'bg-[#EA580C]/12 text-[#C2410C] dark:bg-[#EA580C]/20 dark:text-[#FDBA74]',
  },
  reading: {
    label: 'Reading',
    color: '#E11D48',
    chipClass:
      'bg-[#E11D48]/12 text-[#BE123C] dark:bg-[#E11D48]/20 dark:text-[#FDA4AF]',
  },
};

const DISTINCT_MENTION_PALETTE = [
  '#5B5BF0', // indigo
  '#0D9488', // teal
  '#7C3AED', // violet
  '#2563EB', // blue
  '#D97706', // amber
  '#E11D48', // rose
  '#059669', // emerald
  '#0284C7', // sky
  '#9333EA', // purple
  '#EA580C', // orange
  '#0891B2', // cyan
  '#4F46E5', // deep indigo
];

const HARDWARE_RE =
  /\b(laptop|thinkpad|macbook|pc|gpu|cpu|monitor|keyboard|mouse|headphone|earbud|iem|speaker|audio|phone|iphone|android|pixel|ipad|tablet|camera|lens|chair|desk|router|nas|ssd|nvme|ram|battery|charger|usb|watch|hardware|console|steam deck|oled|ergonomic|espresso|appliance|tv)\b/i;

const ENGINEERING_RE =
  /\b(code|coding|software|engineer|engineering|programming|developer|api|backend|frontend|react|typescript|javascript|python|rust|go|golang|linux|docker|kubernetes|k8s|postgres|sql|database|server|cloud|aws|git|llm|ai|model|framework|architecture|bug|deploy|css|browser|vim|neovim|ide|selfhost)\b/i;

const TRAVEL_RE =
  /\b(travel|trip|flight|airline|hotel|hostel|airport|visa|itinerary|vacation|city|japan|tokyo|europe|london|paris|india|goa|bali|thailand|nyc|train|rail|backpack|luggage|packing|passport|cafe|restaurant|neighborhood|commute|drive|roadtrip|beach|mountain|hike)\b/i;

const READING_RE =
  /\b(book|books|read|reading|novel|author|essay|article|paper|research|study|journal|magazine|newsletter|podcast|history|biography|fiction|sci-fi|fantasy|philosophy|blog|docs|documentation|poetry|library|kindle)\b/i;

/**
 * Pure UI helper that derives a visual category icon/color for recent threads
 * without changing any underlying thread_type schema or stored data.
 */
export function inferVisualThreadCategory(
  threadType: ThreadType,
  title: string,
  snippet?: string,
): VisualThreadCategory {
  const haystack = `${title} ${snippet ?? ''}`;
  if (HARDWARE_RE.test(haystack)) return 'hardware';
  if (ENGINEERING_RE.test(haystack)) return 'engineering';
  if (TRAVEL_RE.test(haystack)) return 'travel';
  if (READING_RE.test(haystack)) return 'reading';

  switch (threadType) {
    case 'recommendations':
      return 'recommendations';
    case 'question':
      return 'hardware';
    case 'news':
    case 'rant':
      return 'reading';
    case 'discussion':
    default:
      return 'engineering';
  }
}

export function getThreadTypeColor(threadType: ThreadType): string {
  return CATEGORY_COLORS[threadType] ?? '#7C3AED';
}

export function getThreadTypeInitial(threadType: ThreadType): string {
  switch (threadType) {
    case 'recommendations':
      return 'R';
    case 'question':
      return 'Q';
    case 'discussion':
      return 'D';
    case 'news':
      return 'N';
    case 'rant':
      return '!';
    default:
      return 'T';
  }
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getMentionColor(name: string): string {
  return DISTINCT_MENTION_PALETTE[hashString(name) % DISTINCT_MENTION_PALETTE.length];
}

/**
 * Assigns a distinct avatar color to every item in a list of names (wrapping
 * only if there are more items than colors in the 12-color palette).
 */
export function buildDistinctMentionColors(names: string[]): Map<string, string> {
  const map = new Map<string, string>();
  const usedIndices = new Set<number>();
  const total = DISTINCT_MENTION_PALETTE.length;

  for (const name of names) {
    if (map.has(name)) continue;
    let idx = hashString(name.toLowerCase()) % total;
    if (usedIndices.size < total) {
      let guard = 0;
      while (usedIndices.has(idx) && guard < total) {
        idx = (idx + 1) % total;
        guard += 1;
      }
      usedIndices.add(idx);
    }
    map.set(name, DISTINCT_MENTION_PALETTE[idx]);
  }
  return map;
}

export function getSentimentStyles(sentiment: Sentiment): {
  label: string;
  titleLabel: string;
  accentHex: string;
  dotClass: string;
  textClass: string;
  pillClass: string;
} {
  switch (sentiment) {
    case 'positive':
      return {
        label: 'positive',
        titleLabel: 'Positive',
        accentHex: '#16A34A',
        dotClass: 'bg-[#16A34A] dark:bg-[#22C55E]',
        textClass: 'text-[#127A38] dark:text-[#4ADE80]',
        pillClass:
          'bg-[#16A34A]/10 text-[#127A38] dark:text-[#4ADE80] border border-[#16A34A]/30',
      };
    case 'negative':
      return {
        label: 'negative',
        titleLabel: 'Negative',
        accentHex: '#E11D48',
        dotClass: 'bg-[#E11D48] dark:bg-[#FB7185]',
        textClass: 'text-[#BE123C] dark:text-[#FDA4AF]',
        pillClass:
          'bg-[#E11D48]/10 text-[#BE123C] dark:text-[#FDA4AF] border border-[#E11D48]/30',
      };
    case 'mixed':
    default:
      return {
        label: 'mixed',
        titleLabel: 'Mixed',
        accentHex: '#D97706',
        dotClass: 'bg-[#D97706] dark:bg-[#F59E0B]',
        textClass: 'text-[#9A5200] dark:text-[#FCD34D]',
        pillClass:
          'bg-[#D97706]/10 text-[#9A5200] dark:text-[#FCD34D] border border-[#D97706]/30',
      };
  }
}

export function formatMentionCount(count: number): string {
  return count === 1 ? 'mentioned 1 time' : `mentioned ${count} times`;
}
