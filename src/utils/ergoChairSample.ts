import type { SummaryLanguage, SummaryLength, ThreadSummary } from '../types/thread.ts';
import type { StorageLike } from './storage.ts';

export const LANDING_PREFILL_KEY = 'threadwise_landing_prefill_v1';

export interface LandingPrefillPayload {
  input: string;
  length?: SummaryLength;
  language?: SummaryLanguage;
}

export function saveLandingPrefill(
  value: string,
  storageOverride?: StorageLike | null,
  options?: { length?: SummaryLength; language?: SummaryLanguage },
): void {
  const trimmed = value.trim();
  if (!trimmed) return;
  try {
    const store =
      storageOverride !== undefined
        ? storageOverride
        : typeof window !== 'undefined'
          ? window.sessionStorage
          : null;
    if (!store) return;
    if (options && (options.length || options.language)) {
      store.setItem(
        LANDING_PREFILL_KEY,
        JSON.stringify({
          input: trimmed,
          ...(options.length ? { length: options.length } : {}),
          ...(options.language ? { language: options.language } : {}),
        }),
      );
    } else {
      store.setItem(LANDING_PREFILL_KEY, trimmed);
    }
  } catch {
    // Ignore storage unavailability
  }
}

export function consumeLandingPrefillPayload(
  storageOverride?: StorageLike | null,
): LandingPrefillPayload | null {
  try {
    const store =
      storageOverride !== undefined
        ? storageOverride
        : typeof window !== 'undefined'
          ? window.sessionStorage
          : null;
    if (!store) return null;
    const val = store.getItem(LANDING_PREFILL_KEY);
    if (!val) return null;
    store.removeItem(LANDING_PREFILL_KEY);
    if (val.startsWith('{')) {
      try {
        const parsed = JSON.parse(val) as Partial<LandingPrefillPayload>;
        if (typeof parsed.input === 'string' && parsed.input.trim()) {
          return {
            input: parsed.input.trim(),
            length: parsed.length,
            language: parsed.language,
          };
        }
      } catch {
        // Fall through to plain string
      }
    }
    return { input: val };
  } catch {
    return null;
  }
}

export function consumeLandingPrefill(
  storageOverride?: StorageLike | null,
): string | null {
  return consumeLandingPrefillPayload(storageOverride)?.input ?? null;
}

/**
 * Generates deterministic 5-column circle counts (1..4 dots per column) for the
 * Thread stats dot-matrix histogram so numbers feel alive without random layout jitter.
 */
export function buildDotMatrixColumns(
  value: number,
  maxDotsPerColumn = 4,
): number[] {
  const safeVal = Math.max(0, Math.round(value));
  if (safeVal === 0) {
    return [1, 1, 1, 1];
  }
  if (safeVal <= 4) {
    // 4 compact columns matching the 2-disagreements motif in the reference
    const base = Math.max(1, Math.min(maxDotsPerColumn - 1, safeVal));
    return [base, Math.min(maxDotsPerColumn, base + 1), 1, base];
  }
  // 5-column bell distribution scaled with total comments
  const peak = safeVal >= 30 ? maxDotsPerColumn : Math.max(2, Math.min(maxDotsPerColumn, Math.ceil(safeVal / 10)));
  const shoulderLeft = Math.max(1, peak - 2);
  const shoulderRight = Math.max(1, peak - 1);
  return [1, shoulderLeft, peak, shoulderRight, 1];
}

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function verifyQuoteAgainstExcerpt(
  quote: string,
  sourceExcerpt: string,
): boolean {
  const cleanQuote = normalizeWhitespace(quote);
  const cleanSource = normalizeWhitespace(sourceExcerpt);
  if (!cleanQuote || !cleanSource) return false;
  return cleanSource.includes(cleanQuote);
}

export const ERGO_CHAIR_SAMPLE_SUMMARY: ThreadSummary = {
  title: 'Best ergonomic office chair under $200',
  tldr:
    'Most commenters strongly advise against buying a brand-new budget mesh or racing chair under $200 because thin seat foam flattens and cheap gas cylinders begin sinking within a year. Instead, the top-voted advice favors hunting for a used Herman Miller Aeron ($220–$300) or Steelcase Leap V2 ($200–$250) from local office liquidators closing corporate floors. If buying brand-new with porch delivery and a warranty is essential, the Staples Hyken ($160 on sale) is the consensus fallback pick—provided you are under 5\'9" or flip the headrest bracket.',
  thread_type: 'recommendations',
  agreement_level: 78,
  agreement: [
    'Used commercial-grade chairs hold up five to ten years longer than sub-$200 new chairs built with bonded leather or thin foam.',
    'Local office liquidators and corporate closure listings are the most reliable sources for finding $200–$300 Aerons and Steelcase Leaps.',
    'Lower lumbar tension and seat-pan depth matter significantly more for eight-hour remote workdays than a tall built-in headrest.',
    'Avoid faux PU leather chairs entirely if you work in a warm room, because they peel within months and trap heat.',
  ],
  disagreements: [
    {
      topic: 'Buying a new Staples Hyken vs hunting for a used Aeron',
      sides: [
        'Used Aeron camp: Even a 10-year-old Aeron uses replaceable pellicle mesh, aluminum frames, and swap-in $30 gas cylinders with far better pelvic support.',
        'New Hyken camp: Ships straight to your porch for ~$160 on sale with a 7-year parts replacement warranty, which matters outside major metro markets.',
      ],
    },
    {
      topic: 'Headrest suitability for taller vs shorter users',
      sides: [
        '5\'8" and under: The Hyken headrest supports the back of the head cleanly when leaning back during long calls.',
        '5\'10" and taller: The stock headrest pushes awkwardly into your upper shoulders unless you invert the mounting bracket.',
      ],
    },
  ],
  best_answer: {
    summary: 'A used Herman Miller Aeron is the best long-term pick.',
    why: 'Frequently recommended around $250 from office liquidators with replaceable pellicle mesh and aluminum hardware reported to outlast cheap new chairs by a decade.',
  },
  mentioned_items: [
    {
      name: 'Herman Miller Aeron',
      sentiment: 'positive',
      note: 'Replaceable pellicle mesh, 10+ year durability, commonly $220-$300 from local liquidators.',
      count: 9,
    },
    {
      name: 'Staples Hyken',
      sentiment: 'mixed',
      note: 'Best sub-$200 new warranty pick at ~$160 on sale; mesh may soften around month 18 and headrest runs low for taller frames.',
      count: 6,
    },
    {
      name: 'Steelcase',
      sentiment: 'positive',
      note: 'Leap V2 and Amia turn up around $200-$280 locally with high-density seat foam that lasts.',
      count: 2,
    },
  ],
  key_quotes: [
    'Bought a 2014 Aeron from an office liquidator for $260 and it still feels brand new after three years of remote work.',
    'The Hyken mesh sags after 18 months if you sit in it eight hours a day, though Staples replaced mine once under warranty.',
  ],
  caveats: [
    'Used Aeron prices jump above $400 outside major metro areas where office liquidators are scarce.',
    'Size B fits most people, so check the raised size dots inside the backrest lip; taller or broader users need Size C.',
    'Secondhand local buys carry no factory warranty if the tilt mechanism or pneumatic cylinder fails.',
  ],
  action_items: [
    'Test the pneumatic cylinder and front mesh foam pad before buying used.',
    'Check the raised size dots inside the top lip of the Aeron backrest.',
  ],
  highlighted_words: ['Herman Miller Aeron', 'Staples Hyken', '$250', 'Steelcase'],
  comparisons: [
    {
      aspect: 'Long-term durability vs warranty',
      options: [
        {
          name: 'Used Herman Miller Aeron',
          detail: 'Cast aluminum frame and replaceable mesh around $250 used; no factory warranty.',
        },
        {
          name: 'New Staples Hyken',
          detail: 'Ships new for ~$160 on sale with a 7-year parts replacement warranty.',
        },
      ],
    },
  ],
  estimated_comments: 42,
};

export interface OrbitChipItem {
  id: string;
  initial: string;
  author: string;
  snippet: string;
  score: string;
  ring: 0 | 1 | 2;
  angleDeg: number;
  kind: 'signal' | 'noise';
  avatarBg: string;
}

export const ORBIT_CHIP_COMMENTS: OrbitChipItem[] = [
  {
    id: 'o1',
    initial: 'E',
    author: 'u/ergo_desk',
    snippet: '2014 Aeron $260 feels new',
    score: '+184',
    ring: 0,
    angleDeg: 196,
    kind: 'signal',
    avatarBg: '#5B3DF5',
  },
  {
    id: 'o2',
    initial: 'P',
    author: 'u/pixel_wanderer',
    snippet: 'Sit on two pillows lol',
    score: '+14',
    ring: 0,
    angleDeg: 242,
    kind: 'noise',
    avatarBg: '#4A4678',
  },
  {
    id: 'o3',
    initial: 'W',
    author: 'u/wfh_bench',
    snippet: 'Hyken hits $160 on sale',
    score: '+97',
    ring: 0,
    angleDeg: 298,
    kind: 'signal',
    avatarBg: '#3DDC84',
  },
  {
    id: 'o4',
    initial: 'K',
    author: 'u/keeb_goblin',
    snippet: 'What keyboard is that?',
    score: '+3',
    ring: 0,
    angleDeg: 344,
    kind: 'noise',
    avatarBg: '#4A4678',
  },
  {
    id: 'o5',
    initial: 'L',
    author: 'u/liquidator_mike',
    snippet: 'Steelcase Leap ~$240',
    score: '+73',
    ring: 1,
    angleDeg: 168,
    kind: 'signal',
    avatarBg: '#FF4500',
  },
  {
    id: 'o6',
    initial: 'S',
    author: 'u/late_night_snack',
    snippet: 'EDIT: thanks for gold!',
    score: '+41',
    ring: 1,
    angleDeg: 218,
    kind: 'noise',
    avatarBg: '#4A4678',
  },
  {
    id: 'o7',
    initial: 'T',
    author: 'u/tall_dev_6ft2',
    snippet: 'Check Aeron Size B dots',
    score: '+52',
    ring: 1,
    angleDeg: 324,
    kind: 'signal',
    avatarBg: '#5B8CFF',
  },
  {
    id: 'o8',
    initial: 'C',
    author: 'u/cat_on_chair',
    snippet: 'Cat shredded faux leather',
    score: '+8',
    ring: 1,
    angleDeg: 12,
    kind: 'noise',
    avatarBg: '#4A4678',
  },
];

export interface PinnedCommentNode {
  id: string;
  author: string;
  score: number;
  age: string;
  body: string;
  kind: 'noise' | 'signal';
}

export const PINNED_THREAD_COMMENTS: PinnedCommentNode[] = [
  {
    id: 'c1',
    author: 'u/pixel_wanderer',
    score: 14,
    age: '6h',
    body: 'Just sit on two pillows like a medieval peasant lol my spine is already toast.',
    kind: 'noise',
  },
  {
    id: 'c2',
    author: 'u/ergo_desk',
    score: 184,
    age: '5h',
    body: 'Skip the $150 Amazon mesh chairs. Bought a 2014 Aeron from an office liquidator for $260 and it still feels brand new after three years of remote work.',
    kind: 'signal',
  },
  {
    id: 'c3',
    author: 'u/keeb_goblin',
    score: 3,
    age: '5h',
    body: 'Wait does anyone know what keyboard OP uses in their desk pic? Looks like a Keychron.',
    kind: 'noise',
  },
  {
    id: 'c4',
    author: 'u/wfh_bench',
    score: 97,
    age: '4h',
    body: 'If you have to buy new under $200, Staples Hyken goes to $160 on sale. The Hyken mesh sags after 18 months if you sit in it eight hours a day, though Staples replaced mine once under warranty.',
    kind: 'signal',
  },
  {
    id: 'c5',
    author: 'u/late_night_snack',
    score: 41,
    age: '4h',
    body: 'EDIT: thanks for the gold kind stranger!! never thought my chair rant would blow up like this',
    kind: 'noise',
  },
  {
    id: 'c6',
    author: 'u/liquidator_mike',
    score: 73,
    age: '3h',
    body: 'Look for office closures on Craigslist or local liquidators. Steelcase Amia and Leap V2 sit right around $200-$250 and the seat foam holds up way longer than cheap bonded leather.',
    kind: 'signal',
  },
  {
    id: 'c7',
    author: 'u/tall_dev_6ft2',
    score: 52,
    age: '2h',
    body: 'Warning on the Hyken if you are over 5\'10": the headrest hits your shoulders unless you flip the mounting bracket upside down.',
    kind: 'signal',
  },
  {
    id: 'c8',
    author: 'u/cat_on_chair',
    score: 8,
    age: '1h',
    body: 'My cat shredded my faux leather racing chair in 3 weeks so now I stand in shame.',
    kind: 'noise',
  },
];

export interface ReceiptCheckQuote {
  id: string;
  quote: string;
  author: string;
  verified: boolean;
  highlightSnippet?: string;
}

export const RECEIPTS_THREAD_EXCERPT = [
  'u/ergo_desk (184 pts): Skip every $150 no-name chair on Amazon. Bought a 2014 Aeron from an office liquidator for $260 and it still feels brand new after three years of remote work.',
  'u/wfh_bench (97 pts): For new under $200, Staples Hyken is fine if you flip the headrest bracket. The Hyken mesh sags after 18 months if you sit in it eight hours a day, though Staples replaced mine once under warranty.',
  'u/liquidator_mike (73 pts): Size B Aeron fits most people; check the raised dots inside the top lip before handing over cash.',
].join('\n\n');

export const RECEIPTS_QUOTES: ReceiptCheckQuote[] = [
  {
    id: 'q1',
    quote:
      'Bought a 2014 Aeron from an office liquidator for $260 and it still feels brand new after three years of remote work.',
    author: 'u/ergo_desk',
    verified: true,
    highlightSnippet:
      'Bought a 2014 Aeron from an office liquidator for $260 and it still feels brand new after three years of remote work.',
  },
  {
    id: 'q2',
    quote:
      'The Hyken mesh sags after 18 months if you sit in it eight hours a day, though Staples replaced mine once under warranty.',
    author: 'u/wfh_bench',
    verified: true,
    highlightSnippet:
      'The Hyken mesh sags after 18 months if you sit in it eight hours a day, though Staples replaced mine once under warranty.',
  },
  {
    id: 'q3',
    quote:
      'Herman Miller ships refurbished Aerons direct for $199 with a lifetime cylinder guarantee.',
    author: 'Model draft',
    verified: false,
  },
];

export interface SplitCampQuote {
  author: string;
  score: string;
  quote: string;
}

export const SPLIT_CAMPS = {
  aeron: {
    id: 'aeron' as const,
    name: 'Used Aeron camp',
    tone: 'blue' as const,
    stance: 'Even a 10-year-old Aeron has replaceable mesh and better pelvic support.',
    quotes: [
      {
        author: 'u/ergo_desk',
        score: '184 pts',
        quote:
          'Bought a 2014 Aeron from an office liquidator for $260 and it still feels brand new after three years of remote work.',
      },
      {
        author: 'u/liquidator_mike',
        score: '73 pts',
        quote:
          'Replacement gas cylinders cost $30 on Amazon and swap out in 15 minutes with a pipe wrench.',
      },
    ] satisfies SplitCampQuote[],
  },
  hyken: {
    id: 'hyken' as const,
    name: 'New Hyken camp',
    tone: 'orange' as const,
    stance: 'Comes with a 7-year warranty and ships to your door for $160 on sale.',
    quotes: [
      {
        author: 'u/wfh_bench',
        score: '97 pts',
        quote:
          'Staples shipped a brand-new mesh seat pan within four days when mine started sagging at month 18.',
      },
      {
        author: 'u/small_town_dev',
        score: '44 pts',
        quote:
          'If you live two hours from a big city, used Aerons are nonexistent or $450+ — Hyken delivers straight to your porch.',
      },
    ] satisfies SplitCampQuote[],
  },
};

export const ASK_DEMO_TURNS = [
  {
    id: 'lasting',
    question: 'Which one lasts longer?',
    grounded: true,
    answer:
      'Commenters consistently report used Herman Miller Aerons lasting 10+ years with replaceable parts, whereas the Staples Hyken seat mesh often sags after 18 to 24 months of daily eight-hour use.',
  },
  {
    id: 'catch',
    question: "What's the catch?",
    grounded: false,
    answer: "The thread doesn't say.",
  },
];

export interface LocalizedLandingSample {
  language: SummaryLanguage;
  nativeLabel: string;
  bcp47: 'en' | 'hi' | 'kn' | 'ta' | 'te';
  badge: string;
  consensusLabel: string;
  priceHighlight: string;
  headline: string;
  why: string;
  agreementHeading: string;
  agreements: [string, string];
}

export const LOCALIZED_CHAIR_SAMPLES: LocalizedLandingSample[] = [
  {
    language: 'English',
    nativeLabel: 'English',
    bcp47: 'en',
    badge: 'Best answer',
    consensusLabel: '78% consensus',
    priceHighlight: '$250',
    headline: 'A used Herman Miller Aeron is the best long-term pick.',
    why: 'Frequently recommended around $250 from office liquidators and reported to last many years.',
    agreementHeading: 'What people agree on',
    agreements: [
      'Used commercial chairs outlast new sub-$200 Amazon chairs by five to ten years.',
      'Check cylinder height and mesh tension in person before paying.',
    ],
  },
  {
    language: 'Hindi',
    nativeLabel: 'हिन्दी',
    bcp47: 'hi',
    badge: 'सबसे अच्छा उत्तर',
    consensusLabel: '78% सहमति',
    priceHighlight: '$250',
    headline: 'लंबे समय के लिए सेकेंड-हैंड Herman Miller Aeron सबसे बेहतर विकल्प है।',
    why: 'ऑफ़िस लिक्विडेटर से लगभग $250 में मिलने पर यह कई वर्षों तक टिकता है और सस्ती नई मेश कुर्सियों से कहीं ज़्यादा मजबूत है।',
    agreementHeading: 'लोग किस बात पर सहमत हैं',
    agreements: [
      '$200 से कम की नई ऑनलाइन कुर्सियों की तुलना में पुरानी कमर्शियल कुर्सियाँ पाँच से दस साल ज़्यादा चलती हैं।',
      'खरीदने से पहले गैस सिलेंडर और मेश की स्थिति ज़रूर जाँच लें।',
    ],
  },
  {
    language: 'Kannada',
    nativeLabel: 'ಕನ್ನಡ',
    bcp47: 'kn',
    badge: 'ಅತ್ಯುತ್ತಮ ಉತ್ತರ',
    consensusLabel: '78% ಒಮ್ಮತ',
    priceHighlight: '$250',
    headline: 'ದೀರ್ಘಕಾಲದ ಬಳಕೆಗೆ ಬಳಸಿದ Herman Miller Aeron ಅತ್ಯುತ್ತಮ ಆಯ್ಕೆಯಾಗಿದೆ.',
    why: 'ಆಫೀಸ್ ಲಿಕ್ವಿಡೇಟರ್‌ಗಳ ಬಳಿ ಸುಮಾರು $250 ಬೆಲೆಗೆ ಸಿಗುವ ಈ ಕುರ್ಚಿ ಹಲವು ವರ್ಷಗಳ ಕಾಲ ಬಾಳಿಕೆ ಬರುತ್ತದೆ ಎಂದು ಚರ್ಚೆಯಲ್ಲಿ ತಿಳಿಸಲಾಗಿದೆ.',
    agreementHeading: 'ಜನರು ಒಪ್ಪುವ ವಿಷಯಗಳು',
    agreements: [
      '$200 ಕ್ಕಿಂತ ಕಡಿಮೆ ಬೆಲೆಯ ಹೊಸ ಕುರ್ಚಿಗಳಿಗಿಂತ ಬಳಸಿದ ಕಮರ್ಷಿಯಲ್ ಕುರ್ಚಿಗಳು ಹೆಚ್ಚು ವರ್ಷ ಬಾಳಿಕೆ ಬರುತ್ತವೆ.',
      'ಖರೀದಿಸುವ ಮುನ್ನ ಗ್ಯಾಸ್ ಸಿಲಿಂಡರ್ ಮತ್ತು ಮೆಶ್ ಬಿಗಿತವನ್ನು ಪರಿಶೀಲಿಸಿ.',
    ],
  },
  {
    language: 'Tamil',
    nativeLabel: 'தமிழ்',
    bcp47: 'ta',
    badge: 'சிறந்த பதில்',
    consensusLabel: '78% ஒருமித்த கருத்து',
    priceHighlight: '$250',
    headline: 'நீண்ட கால பயன்பாட்டிற்கு பயன்படுத்தப்பட்ட Herman Miller Aeron சிறந்த தேர்வாகும்.',
    why: 'அலுவலக விற்பனையாளர்களிடம் சுமார் $250 விலையில் கிடைக்கும் இது பல ஆண்டுகள் நீடித்து உழைக்கும் எனப் பலரும் பரிந்துரைக்கின்றனர்.',
    agreementHeading: 'மக்கள் ஒப்புக்கொள்ளும் கருத்துகள்',
    agreements: [
      '$200-க்கு கீழ் உள்ள புதிய நாற்காலிகளை விட பழைய வணிக நாற்காலிகள் 5 முதல் 10 ஆண்டுகள் கூடுதலாக உழைக்கும்.',
      'வாங்கும் முன் கேஸ் சிலிண்டர் மற்றும் மெஷ் இறுக்கத்தை நேரில் சரிபார்க்கவும்.',
    ],
  },
  {
    language: 'Telugu',
    nativeLabel: 'తెలుగు',
    bcp47: 'te',
    badge: 'ఉత్తమ సమాధానం',
    consensusLabel: '78% ఏకాభిప్రాయం',
    priceHighlight: '$250',
    headline: 'దీర్ఘకాల వినియోగానికి ఉపయోగించిన Herman Miller Aeron ఉత్తమ ఎంపిక.',
    why: 'ఆఫీస్ లిక్విడేటర్ల వద్ద సుమారు $250కి లభించే ఈ కుర్చీ చాలా సంవత్సరాలు మన్నికగా ఉంటుందని చర్చలో సూచించారు.',
    agreementHeading: 'చాలామంది అంగీకరించే అంశాలు',
    agreements: [
      '$200 లోపు కొత్త ఆన్‌లైన్ కుర్చీల కంటే ఉపయోగించిన కమర్షియల్ కుర్చీలు ఐదు నుండి పదేళ్లు ఎక్కువ కాలం వస్తాయి.',
      'కొనే ముందు గ్యాస్ సిలిండర్ మరియు మెష్ స్థితిని తప్పకుండా పరీక్షించండి.',
    ],
  },
];
