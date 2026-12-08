import type { Sentiment, ThreadType } from '../types/thread';

export const CATEGORY_COLORS: Record<string, string> = {
  recommendations: '#7C5CFF',
  hardware: '#3D9BFF',
  question: '#3D9BFF',
  engineering: '#22D3C5',
  discussion: '#22D3C5',
  travel: '#FF8A3D',
  news: '#FF8A3D',
  reading: '#FF5C8A',
  rant: '#FF5C8A',
};

const MENTION_PALETTE = ['#7C5CFF', '#3D9BFF', '#22D3C5', '#FF8A3D', '#FF5C8A'];

export function getThreadTypeColor(threadType: ThreadType): string {
  return CATEGORY_COLORS[threadType] ?? '#7C5CFF';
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

export function getMentionColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return MENTION_PALETTE[hash % MENTION_PALETTE.length];
}

export function getSentimentStyles(sentiment: Sentiment): {
  label: string;
  accentHex: string;
  pillClass: string;
} {
  switch (sentiment) {
    case 'positive':
      return {
        label: 'positive',
        accentHex: '#3DDC84',
        pillClass:
          'bg-[#3DDC84]/12 text-[#0B6636] dark:text-[#3DDC84] border border-[#3DDC84]/30',
      };
    case 'negative':
      return {
        label: 'negative',
        accentHex: '#FF5C7A',
        pillClass:
          'bg-[#FF5C7A]/12 text-[#A61B36] dark:text-[#FF5C7A] border border-[#FF5C7A]/30',
      };
    case 'mixed':
    default:
      return {
        label: 'mixed',
        accentHex: '#FFD166',
        pillClass:
          'bg-[#FFD166]/18 text-[#785000] dark:text-[#FFD166] border border-[#FFD166]/35',
      };
  }
}
