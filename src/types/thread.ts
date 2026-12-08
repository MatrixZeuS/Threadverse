export type ActualProvider = 'Gemini' | 'NVIDIA';

export type InputMode = 'text' | 'link';
export type SummaryLength = 'Brief' | 'Normal' | 'Detailed';
export type SummaryLanguage = 'English' | 'Hindi' | 'Kannada' | 'Tamil' | 'Telugu';

export type ThreadType = 'question' | 'discussion' | 'recommendations' | 'news' | 'rant';
export type Sentiment = 'positive' | 'mixed' | 'negative';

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
  images?: ThreadImage[];
  pinned?: boolean;
  checkedActions?: number[];
  result: ThreadSummary;
  provider: ActualProvider;
  options: SummaryOptions;
  followUps?: FollowUpTurn[];
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
