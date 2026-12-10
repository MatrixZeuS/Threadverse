export type ActualProvider = 'Gemini' | 'Groq' | 'OpenRouter' | 'NVIDIA';

export type AppView = 'search' | 'summarize' | 'saved' | 'bookmarks';

export type InputMode = 'text' | 'link';
export type SummaryLength = 'Brief' | 'Normal' | 'Detailed';
export type SummaryLanguage = 'English' | 'Hindi' | 'Kannada' | 'Tamil' | 'Telugu';

export type SearchScope = 'all' | 'discussions' | 'news' | 'tech' | 'shopping';
export type SearchTimeRange = 'any' | 'day' | 'week' | 'month' | 'year';

export type ThreadType = 'question' | 'discussion' | 'recommendations' | 'news' | 'rant';
export type Sentiment = 'positive' | 'mixed' | 'negative';
export type ContentNote = 'none' | 'mature' | 'disturbing';

export type LinkRouteKind = 'reddit' | 'hackernews' | 'generic';
export type LinkFetchStep = 'classify' | 'dns' | 'fetch' | 'extract' | 'archive' | 'tavily';

export interface LinkDiagnostics {
  route: LinkRouteKind;
  step: LinkFetchStep;
  status?: number;
  durationMs: number;
}

export interface DisagreementItem {
  topic: string;
  sides: [string, string] | string[];
}

export interface BestAnswer {
  summary: string;
  why: string;
}

export interface MentionedItem {
  name: string;
  sentiment: Sentiment;
  note: string;
}

export interface MentionedItemWithCount extends MentionedItem {
  count: number;
}

export interface ComparisonOption {
  name: string;
  detail: string;
}

export interface ComparisonRow {
  aspect: string;
  options: ComparisonOption[];
}

export interface ThreadImage {
  url: string;
  alt: string;
}

export type ThreadVideoKind = 'direct' | 'embed' | 'hls' | 'link';

export interface ThreadVideo {
  url: string;
  title: string;
  kind: ThreadVideoKind;
  posterUrl?: string;
  embedUrl?: string;
  hlsUrl?: string;
  audioUrl?: string;
  hasAudio?: boolean;
  sourceHost?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  isGif?: boolean;
}

export interface RawThreadSummary {
  title: string;
  tldr: string;
  thread_type: ThreadType;
  agreement_level: number;
  agreement: string[];
  disagreements: DisagreementItem[];
  best_answer: BestAnswer | null;
  mentioned_items: MentionedItem[];
  key_quotes: string[];
  caveats: string[];
  action_items?: string[];
  highlighted_words?: string[];
  comparisons?: ComparisonRow[];
  language_fallback_note?: string;
  content_note?: ContentNote;
}

export interface ThreadSummary {
  title: string;
  tldr: string;
  thread_type: ThreadType;
  agreement_level: number;
  agreement: string[];
  disagreements: Array<{
    topic: string;
    sides: [string, string];
  }>;
  best_answer: BestAnswer | null;
  mentioned_items: MentionedItemWithCount[];
  key_quotes: string[];
  caveats: string[];
  action_items: string[];
  highlighted_words: string[];
  comparisons: ComparisonRow[];
  estimated_comments: number;
  language_fallback_note?: string;
  content_note?: ContentNote;
}

export interface SummaryOptions {
  length: SummaryLength;
  language: SummaryLanguage;
  focus: string;
}

export interface FollowUpTurn {
  id: string;
  question: string;
  answer: string;
  provider: ActualProvider;
  createdAt: string;
}

export interface HistoryEntry {
  id: string;
  title: string;
  date: string;
  input: string;
  inputMode?: InputMode;
  sourceUrl?: string;
  sourceLabel?: string;
  sourceNote?: string;
  isMature?: boolean;
  images?: ThreadImage[];
  videos?: ThreadVideo[];
  pinned?: boolean;
  checkedActions?: number[];
  notes?: string;
  result: ThreadSummary;
  provider: ActualProvider;
  options: SummaryOptions;
  followUps?: FollowUpTurn[];
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface GroundedSource {
  id: number;
  title: string;
  url: string;
  domain: string;
  isDirect: boolean;
}

export interface WebSearchResult {
  id: string;
  title: string;
  url: string;
  googleUrl: string;
  domain: string;
  displayPath: string;
  snippet: string;
  content?: string;
  publishedHint?: string;
  isDirect: boolean;
  isDiscussion: boolean;
  sourceIndex?: number;
}

export interface PeopleAlsoAskItem {
  question: string;
  answer: string;
}

export type SearchProvider = ActualProvider | 'Tavily' | 'Web Index';

export interface WebSearchResponse {
  query: string;
  scope: SearchScope;
  timeRange: SearchTimeRange;
  overview: string;
  keyFacts: string[];
  results: WebSearchResult[];
  sources: GroundedSource[];
  peopleAlsoAsk: PeopleAlsoAskItem[];
  relatedQueries: string[];
  searchQueriesUsed: string[];
  googleSearchUrl: string;
  provider: SearchProvider;
  grounded: boolean;
  durationMs: number;
}

export interface BookmarkItem {
  id: string;
  title: string;
  url: string;
  domain: string;
  snippet?: string;
  savedAt: string;
  sourceKind: 'search' | 'thread' | 'extracted';
  isDirect: boolean;
}

export interface SearchHistoryItem {
  query: string;
  scope: SearchScope;
  searchedAt: string;
}
