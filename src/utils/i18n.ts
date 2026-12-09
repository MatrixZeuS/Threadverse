import type { SummaryLanguage } from '../types/thread.ts';

export const LANGUAGE_BCP47: Record<SummaryLanguage, string> = {
  English: 'en',
  Hindi: 'hi',
  Kannada: 'kn',
  Tamil: 'ta',
  Telugu: 'te',
};

export interface LocalizedLabels {
  bestAnswer: string;
  agreement: string;
  disagreements: string;
  comparison: string;
  keyQuotes: string;
  caveats: string;
  mentionedInThread: string;
  fetching: string;
  summarizing: string;
  threadDoesNotSay: string;
}

export const LOCALIZED_LABELS: Record<SummaryLanguage, LocalizedLabels> = {
  English: {
    bestAnswer: 'Best answer',
    agreement: 'What people agree on',
    disagreements: 'Where they disagree',
    comparison: 'Comparison',
    keyQuotes: 'Key quotes',
    caveats: 'Caveats',
    mentionedInThread: 'Mentioned in thread',
    fetching: 'Fetching post and comments…',
    summarizing: 'Analyzing discussion & building summary…',
    threadDoesNotSay: "The thread doesn't say.",
  },
  Hindi: {
    bestAnswer: 'सबसे अच्छा उत्तर',
    agreement: 'लोग किस बात पर सहमत हैं',
    disagreements: 'कहाँ असहमति है',
    comparison: 'तुलना',
    keyQuotes: 'मुख्य उद्धरण',
    caveats: 'सावधानियाँ',
    mentionedInThread: 'थ्रेड में उल्लेखित',
    fetching: 'पोस्ट और टिप्पणियाँ लोड हो रही हैं…',
    summarizing: 'चर्चा का विश्लेषण और सारांश तैयार हो रहा है…',
    threadDoesNotSay: 'थ्रेड में इस बारे में नहीं बताया गया है।',
  },
  Kannada: {
    bestAnswer: 'ಅತ್ಯುತ್ತಮ ಉತ್ತರ',
    agreement: 'ಜನರು ಒಪ್ಪುವ ವಿಷಯಗಳು',
    disagreements: 'ಭಿನ್ನಾಭಿಪ್ರಾಯ ಎಲ್ಲಿದೆ',
    comparison: 'ಹೋಲಿಕೆ',
    keyQuotes: 'ಪ್ರಮುಖ ಉಲ್ಲೇಖಗಳು',
    caveats: 'ಎಚ್ಚರಿಕೆಗಳು',
    mentionedInThread: 'ಥ್ರೆಡ್‌ನಲ್ಲಿ ಉಲ್ಲೇಖಿಸಲಾಗಿದೆ',
    fetching: 'ಪೋಸ್ಟ್ ಮತ್ತು ಕಾಮೆಂಟ್‌ಗಳನ್ನು ತರಲಾಗುತ್ತಿದೆ…',
    summarizing: 'ಚರ್ಚೆಯನ್ನು ವಿಶ್ಲೇಷಿಸಿ ಸಾರಾಂಶ ರಚಿಸಲಾಗುತ್ತಿದೆ…',
    threadDoesNotSay: 'ಥ್ರೆಡ್‌ನಲ್ಲಿ ಈ ಬಗ್ಗೆ ಹೇಳಿಲ್ಲ.',
  },
  Tamil: {
    bestAnswer: 'சிறந்த பதில்',
    agreement: 'மக்கள் ஒப்புக்கொள்ளும் கருத்துகள்',
    disagreements: 'கருத்து வேறுபாடு உள்ள இடங்கள்',
    comparison: 'ஒப்பீடு',
    keyQuotes: 'முக்கிய மேற்கோள்கள்',
    caveats: 'கவனிக்க வேண்டியவை',
    mentionedInThread: 'இழையில் குறிப்பிடப்பட்டவை',
    fetching: 'இடுகையும் கருத்துகளும் பெறப்படுகின்றன…',
    summarizing: 'விவாதத்தை ஆராய்ந்து சுருக்கம் உருவாக்கப்படுகிறது…',
    threadDoesNotSay: 'இழையில் இதைப் பற்றி குறிப்பிடவில்லை.',
  },
  Telugu: {
    bestAnswer: 'ఉత్తమ సమాధానం',
    agreement: 'చాలామంది అంగీకరించే అంశాలు',
    disagreements: 'అభిప్రాయ భేదాలు ఎక్కడ ఉన్నాయి',
    comparison: 'పోలిక',
    keyQuotes: 'ముఖ్య వ్యాఖ్యలు',
    caveats: 'జాగ్రత్తలు',
    mentionedInThread: 'థ్రెడ్‌లో ప్రస్తావించినవి',
    fetching: 'పోస్ట్ మరియు కామెంట్లను తీసుకువస్తోంది…',
    summarizing: 'చర్చను విశ్లేషించి సారాంశం రూపొందిస్తోంది…',
    threadDoesNotSay: 'థ్రెడ్‌లో దీని గురించి చెప్పలేదు.',
  },
};

export function getLocalizedLabels(language?: SummaryLanguage): LocalizedLabels {
  if (language && language in LOCALIZED_LABELS) {
    return LOCALIZED_LABELS[language];
  }
  return LOCALIZED_LABELS.English;
}

export function getLanguageBcp47(language?: SummaryLanguage): string {
  if (language && language in LANGUAGE_BCP47) {
    return LANGUAGE_BCP47[language];
  }
  return 'en';
}

export function isIndicLanguage(language?: SummaryLanguage): boolean {
  return Boolean(language && language !== 'English');
}

export function buildLanguagePromptRule(language: SummaryLanguage): string {
  return `Write every human-readable string in the JSON in ${language}, even if the thread is in English. Keep the JSON keys and the values of thread_type and sentiment in English exactly as specified. Keep product, brand and place names as written in the thread. Do not translate key_quotes: copy them exactly as they appear in the thread.`;
}

export function buildLanguageRewriteInstruction(language: SummaryLanguage): string {
  return `Your last reply was not in ${language}. Rewrite ALL strings in ${language} using its own script.`;
}

export function formatLanguageFallbackNote(language: SummaryLanguage): string {
  return `Couldn't write this in ${language}. Showing English.`;
}

const SCRIPT_CHAR_REGEX: Record<Exclude<SummaryLanguage, 'English'>, RegExp> = {
  Hindi: /[\u0900-\u097F]/g,
  Kannada: /[\u0C80-\u0CFF]/g,
  Tamil: /[\u0B80-\u0BFF]/g,
  Telugu: /[\u0C00-\u0C7F]/g,
};

/**
 * Measures the fraction (0..1) of alphabetic letters in the given strings that belong
 * to the Unicode block of `language` (Devanagari, Kannada, Tamil, or Telugu).
 * Non-letter characters (spaces, punctuation, digits, symbols) are ignored.
 */
export function measureTargetScriptRatio(
  texts: string[],
  language: SummaryLanguage,
): number {
  if (language === 'English') return 1;
  const combined = texts.filter((t) => typeof t === 'string' && t.trim().length > 0).join(' ');
  const allLetters = combined.match(/\p{L}/gu);
  if (!allLetters || allLetters.length === 0) {
    return 0;
  }
  const scriptMatches = combined.match(SCRIPT_CHAR_REGEX[language]);
  const scriptCount = scriptMatches ? scriptMatches.length : 0;
  return scriptCount / allLetters.length;
}
