import crypto from 'node:crypto';
import {
  BlockedReason,
  FinishReason,
  GoogleGenAI,
  HarmBlockThreshold,
  HarmCategory,
  ThinkingLevel,
  type GenerateContentResponse,
  type SafetyRating,
} from '@google/genai';
import type {
  ActualProvider,
  ChatMessage,
  FollowUpTurn,
  GroundedSource,
  PeopleAlsoAskItem,
  SearchScope,
  SearchTimeRange,
  SummaryLanguage,
  SummaryOptions,
  ThreadSummary,
  WebSearchResponse,
  WebSearchResult,
} from '../src/types/thread.ts';
import {
  buildSummarySystemPrompt,
  buildSummaryUserMessage,
  extractJsonObject,
  finalizeSummary,
  parseRawSummaryJson,
  stripCodeFences,
} from '../src/utils/threadParser.ts';
import {
  buildLanguagePromptRule,
  buildLanguageRewriteInstruction,
  formatLanguageFallbackNote,
  LOCALIZED_LABELS,
  measureTargetScriptRatio,
} from '../src/utils/i18n.ts';
import {
  buildGoogleSearchUrl,
  formatDisplayDomain,
  formatDisplayPath,
  isDiscussionDomain,
  safeHttpUrl,
} from '../src/utils/links.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';
export const BACKUP_GROQ_MODEL = 'openai/gpt-oss-120b';
export const LAST_RESORT_GROQ_MODEL = 'llama-3.1-8b-instant';
export const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const DEFAULT_NVIDIA_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
export const FAST_BACKUP_NVIDIA_MODEL = 'google/gemma-3-12b-it';
export const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const DEFAULT_OPENROUTER_MODEL = 'openrouter/auto';
export const FREE_OPENROUTER_MODEL = 'openrouter/free';
export const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const TAVILY_SEARCH_ENDPOINT = 'https://api.tavily.com/search';
export const SEARCH_NO_RESULTS_MESSAGE =
  'No results found. Try different words, or paste the thread text.';
export const SEARCH_MONTHLY_LIMIT_MESSAGE =
  'Search limit reached for this month. You can still paste a thread or a link.';
export const MATURE_CONTENT_ERROR_MESSAGE =
  'This content appears to contain explicit or mature (18+) material and cannot be summarized.';

export const DEFAULT_GEMINI_SAFETY_SETTINGS = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH,
  },
];

const EXPLICIT_MATURE_PATTERNS: RegExp[] = [
  /\b(?:pornhub|xvideos|xnxx|xhamster|redtube|youporn|spankbang|eporner|chaturbate|brazzers|bangbros|naughtyamerica|hentaihaven|hanime|nhentai)\.(?:com|net|org|tv|xxx)\b/i,
  /https?:\/\/(?:www\.|m\.)?rule34\.(?:xxx|paheal\.net)\b/i,
  /\b(?:hardcore\s+porn(?:ography)?|porn\s+video|watch\s+porn|free\s+porn|amateur\s+porn|gay\s+porn|lesbian\s+porn|stepmom\s+porn|hentai\s+porn|porn\s+site|xxx\s+video|sex\s+tape)\b/i,
  /\b(?:blowjob|handjob|rimjob|footjob|titjob|cumshot|creampie|gangbang|bukkake|deepthroat|doggystyle|facefuck(?:ing)?)\b/i,
  /\b(?:leaked\s+nudes|nude\s+pics|sexting\s+nudes|erotic\s+roleplay|sexually\s+explicit\s+roleplay)\b/i,
  /\b(?:masturbat(?:e|ed|ing|ion)\s+(?:to|with|video|porn)|suck(?:ing|ed)\s+(?:his|my|a)\s+(?:dick|cock)|eat(?:ing)?\s+(?:her|my)\s+pussy|fuck(?:ing|ed)\s+(?:her|him|me)\s+(?:hard|raw|asshole)|anal\s+(?:sex|penetration|creampie)|vaginal\s+penetration)\b/i,
];

export function isExplicitMatureContent(text: string): boolean {
  const sample = (text || '').trim();
  if (!sample) return false;
  return EXPLICIT_MATURE_PATTERNS.some((pattern) => pattern.test(sample));
}

export function extractGeminiResponseTextOrThrow(
  response: Pick<GenerateContentResponse, 'text' | 'promptFeedback' | 'candidates'>,
): string | undefined {
  const text = typeof response.text === 'string' ? response.text : undefined;
  if (text && text.trim().length > 0) {
    return text;
  }

  const promptFeedback = response.promptFeedback;
  const candidate = response.candidates?.[0];
  const safetyRatings: SafetyRating[] = [
    ...(Array.isArray(promptFeedback?.safetyRatings) ? promptFeedback.safetyRatings : []),
    ...(Array.isArray(candidate?.safetyRatings) ? candidate.safetyRatings : []),
  ];

  const isSexuallyExplicitBlocked = safetyRatings.some(
    (rating) =>
      rating?.category === HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT &&
      (rating.blocked === true || rating.probability === 'HIGH'),
  );

  if (
    isSexuallyExplicitBlocked ||
    promptFeedback?.blockReason === BlockedReason.PROHIBITED_CONTENT ||
    candidate?.finishReason === FinishReason.PROHIBITED_CONTENT
  ) {
    throw new AiServiceError(MATURE_CONTENT_ERROR_MESSAGE, {
      statusCode: 422,
      isFallbackEligible: false,
      code: 'MATURE_CONTENT_BLOCKED',
    });
  }

  return text;
}

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-2.5-flash',
]);

const DEPRECATED_NVIDIA_MODELS = new Set([
  'meta/llama-3.1-70b-instruct',
  'meta/llama-3.3-70b-instruct',
]);

const DEPRECATED_GROQ_MODELS = new Set([
  'llama-3.1-8b-instant',
  'llama-3.3-70b-versatile',
  'llama3-8b-8192',
  'llama3-70b-8192',
  'mixtral-8x7b-32768',
  'gemma2-9b-it',
]);

const DEPRECATED_OPENROUTER_MODELS = new Set([
  'openai/gpt-oss-120b:free',
  'openai/gpt-oss-20b:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'deepseek/deepseek-chat-v3-0324:free',
  'deepseek/deepseek-r1:free',
  'qwen/qwq-32b:free',
]);

export function sanitizeApiKey(raw?: string): string {
  let cleaned = (raw || '').trim();
  while (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
      (cleaned.startsWith('`') && cleaned.endsWith('`')))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  cleaned = cleaned.replace(/^bearer\s+/i, '').trim();
  return cleaned;
}

export function normalizeGeminiModel(rawModel?: string): string {
  const trimmed = (rawModel || '').trim().replace(/^models\//i, '');
  if (!trimmed || DEPRECATED_GEMINI_MODELS.has(trimmed.toLowerCase())) {
    return DEFAULT_GEMINI_MODEL;
  }
  return trimmed;
}

function parseValidHttpBaseUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  const withoutEndpoint = trimmed.replace(/\/chat\/completions$/i, '');

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(withoutEndpoint);
  let candidate = withoutEndpoint;

  if (!hasScheme) {
    // Reject obvious non-http schemes like javascript: or data:
    if (/^[a-z][a-z0-9+.-]*:/i.test(withoutEndpoint)) return null;
    const firstSegment = withoutEndpoint.split('/')[0] ?? '';
    const looksLikeHost =
      /^localhost(?::\d+)?$/i.test(firstSegment) ||
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?$/i.test(firstSegment);
    if (!looksLikeHost) return null;
    candidate = /^localhost(?::\d+)?$/i.test(firstSegment)
      ? `http://${withoutEndpoint}`
      : `https://${withoutEndpoint}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) return null;
    if (
      parsed.hostname.toLowerCase() === 'integrate.api.nvidia.com' &&
      (parsed.pathname === '' || parsed.pathname === '/')
    ) {
      parsed.pathname = '/v1';
    }
    if (
      parsed.hostname.toLowerCase() === 'openrouter.ai' &&
      (parsed.pathname === '' || parsed.pathname === '/' || parsed.pathname === '/api')
    ) {
      parsed.pathname = '/api/v1';
    }
    if (
      parsed.hostname.toLowerCase() === 'api.groq.com' &&
      (parsed.pathname === '' || parsed.pathname === '/' || parsed.pathname === '/openai')
    ) {
      parsed.pathname = '/openai/v1';
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function looksLikeNvidiaModelSlug(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (parseValidHttpBaseUrl(trimmed)) return false;
  const parts = trimmed.split('/');
  if (parts.length !== 2) return false;
  const [org, model] = parts;
  return (
    /^[a-z0-9_-]+$/i.test(org) &&
    org.toLowerCase() !== 'localhost' &&
    /^[a-z0-9._-]+$/i.test(model)
  );
}

export function normalizeNvidiaModel(rawModel?: string): string {
  const trimmed = (rawModel || '').trim();
  if (
    !trimmed ||
    DEPRECATED_NVIDIA_MODELS.has(trimmed.toLowerCase()) ||
    parseValidHttpBaseUrl(trimmed) !== null
  ) {
    return DEFAULT_NVIDIA_MODEL;
  }
  return trimmed;
}

export function normalizeNvidiaBaseUrl(rawUrl?: string): string {
  const valid = parseValidHttpBaseUrl(rawUrl || '');
  return valid ?? DEFAULT_NVIDIA_BASE_URL;
}

export function normalizeOpenRouterModel(rawModel?: string): string {
  const trimmed = (rawModel || '').trim();
  if (!trimmed || parseValidHttpBaseUrl(trimmed) !== null) {
    return DEFAULT_OPENROUTER_MODEL;
  }
  if (DEPRECATED_OPENROUTER_MODELS.has(trimmed.toLowerCase())) {
    return FREE_OPENROUTER_MODEL;
  }
  return trimmed;
}

export function normalizeOpenRouterBaseUrl(rawUrl?: string): string {
  const valid = parseValidHttpBaseUrl(rawUrl || '');
  return valid ?? DEFAULT_OPENROUTER_BASE_URL;
}

export function normalizeGroqModel(rawModel?: string): string {
  const trimmed = (rawModel || '').trim();
  if (
    !trimmed ||
    DEPRECATED_GROQ_MODELS.has(trimmed.toLowerCase()) ||
    parseValidHttpBaseUrl(trimmed) !== null
  ) {
    return DEFAULT_GROQ_MODEL;
  }
  return trimmed;
}

export function normalizeGroqBaseUrl(rawUrl?: string): string {
  const valid = parseValidHttpBaseUrl(rawUrl || '');
  return valid ?? DEFAULT_GROQ_BASE_URL;
}

export interface ServerAiConfig {
  geminiApiKey: string;
  geminiModel: string;
  groqApiKey?: string;
  groqModel?: string;
  groqBaseUrl?: string;
  nvidiaApiKey: string;
  nvidiaModel: string;
  nvidiaBaseUrl: string;
  tavilyApiKey?: string;
  openrouterApiKey?: string;
  openrouterModel?: string;
  openrouterBaseUrl?: string;
  appUrl?: string;
}

export function hasTavilySearchConfig(config: ServerAiConfig): boolean {
  return Boolean((config.tavilyApiKey || '').trim());
}

export function hasAnyAiProvider(config: ServerAiConfig): boolean {
  return Boolean(
    (config.geminiApiKey || '').trim() ||
      (config.groqApiKey || '').trim() ||
      (config.openrouterApiKey || '').trim() ||
      (config.nvidiaApiKey || '').trim(),
  );
}

export function hasAnySearchProvider(config: ServerAiConfig): boolean {
  return hasTavilySearchConfig(config) || hasAnyAiProvider(config);
}

export function readServerAiConfig(env: NodeJS.ProcessEnv = process.env): ServerAiConfig {
  let rawNvidiaBaseUrl = (env.NVIDIA_BASE_URL || '').trim();
  let rawNvidiaModel = (env.NVIDIA_MODEL || '').trim();

  // Recover gracefully if NVIDIA_BASE_URL accidentally holds a model ID
  // (e.g. "nvidia/nemotron-3-ultra-550b-a55b") or if BASE_URL and MODEL were swapped.
  if (rawNvidiaBaseUrl && !parseValidHttpBaseUrl(rawNvidiaBaseUrl)) {
    const swappedUrl = parseValidHttpBaseUrl(rawNvidiaModel);
    if (swappedUrl) {
      rawNvidiaModel = looksLikeNvidiaModelSlug(rawNvidiaBaseUrl) ? rawNvidiaBaseUrl : '';
      rawNvidiaBaseUrl = swappedUrl;
    } else if (!rawNvidiaModel && looksLikeNvidiaModelSlug(rawNvidiaBaseUrl)) {
      rawNvidiaModel = rawNvidiaBaseUrl;
      rawNvidiaBaseUrl = DEFAULT_NVIDIA_BASE_URL;
    } else {
      rawNvidiaBaseUrl = DEFAULT_NVIDIA_BASE_URL;
    }
  }

  let rawOrBaseUrl = (env.OPENROUTER_BASE_URL || '').trim();
  let rawOrModel = (env.OPENROUTER_MODEL || '').trim();
  if (rawOrBaseUrl && !parseValidHttpBaseUrl(rawOrBaseUrl)) {
    const swapped = parseValidHttpBaseUrl(rawOrModel);
    if (swapped) {
      rawOrModel = rawOrBaseUrl;
      rawOrBaseUrl = swapped;
    } else if (!rawOrModel && rawOrBaseUrl.includes('/') && !/\s/.test(rawOrBaseUrl)) {
      rawOrModel = rawOrBaseUrl;
      rawOrBaseUrl = DEFAULT_OPENROUTER_BASE_URL;
    } else {
      rawOrBaseUrl = DEFAULT_OPENROUTER_BASE_URL;
    }
  }

  let rawGroqBaseUrl = (env.GROQ_BASE_URL || '').trim();
  let rawGroqModel = (env.GROQ_MODEL || '').trim();
  if (rawGroqBaseUrl && !parseValidHttpBaseUrl(rawGroqBaseUrl)) {
    const swapped = parseValidHttpBaseUrl(rawGroqModel);
    if (swapped) {
      rawGroqModel = rawGroqBaseUrl;
      rawGroqBaseUrl = swapped;
    } else if (!rawGroqModel && !/\s/.test(rawGroqBaseUrl)) {
      rawGroqModel = rawGroqBaseUrl;
      rawGroqBaseUrl = DEFAULT_GROQ_BASE_URL;
    } else {
      rawGroqBaseUrl = DEFAULT_GROQ_BASE_URL;
    }
  }

  const tavilyApiKey = sanitizeApiKey(env.TAVILY_API_KEY);
  const rawAppUrl = (env.APP_URL || '').trim();

  return {
    geminiApiKey: sanitizeApiKey(env.GEMINI_API_KEY),
    geminiModel: normalizeGeminiModel(env.GEMINI_MODEL),
    groqApiKey: sanitizeApiKey(env.GROQ_API_KEY),
    groqModel: normalizeGroqModel(rawGroqModel),
    groqBaseUrl: normalizeGroqBaseUrl(rawGroqBaseUrl),
    nvidiaApiKey: sanitizeApiKey(env.NVIDIA_API_KEY),
    nvidiaModel: normalizeNvidiaModel(rawNvidiaModel),
    nvidiaBaseUrl: normalizeNvidiaBaseUrl(rawNvidiaBaseUrl),
    tavilyApiKey,
    openrouterApiKey: sanitizeApiKey(env.OPENROUTER_API_KEY),
    openrouterModel: normalizeOpenRouterModel(rawOrModel),
    openrouterBaseUrl: normalizeOpenRouterBaseUrl(rawOrBaseUrl),
    appUrl: rawAppUrl && rawAppUrl !== 'MY_APP_URL' ? rawAppUrl : undefined,
  };
}

export class AiServiceError extends Error {
  readonly statusCode: number;
  readonly isFallbackEligible: boolean;
  readonly isRateLimit: boolean;
  readonly isMonthlyLimit: boolean;
  readonly code?: string;

  constructor(
    message: string,
    opts: {
      statusCode: number;
      isFallbackEligible?: boolean;
      isRateLimit?: boolean;
      isMonthlyLimit?: boolean;
      code?: string;
    },
  ) {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = opts.statusCode;
    this.isFallbackEligible = Boolean(opts.isFallbackEligible);
    this.isRateLimit = Boolean(opts.isRateLimit);
    this.isMonthlyLimit = Boolean(opts.isMonthlyLimit);
    this.code = opts.code;
  }
}

export interface ServerCallParams {
  systemPrompt: string;
  messages: ChatMessage[];
  jsonMode?: boolean;
  preferStrongModel?: boolean;
}

export interface ServerCallResult {
  text: string;
  provider: ActualProvider;
}

export type GeminiCallerFn = (
  params: ServerCallParams,
  config: ServerAiConfig,
) => Promise<string>;

export type NvidiaCallerFn = (
  params: ServerCallParams,
  config: ServerAiConfig,
) => Promise<string>;

export type OpenRouterCallerFn = (
  params: ServerCallParams,
  config: ServerAiConfig,
) => Promise<string>;

export type GroqCallerFn = (
  params: ServerCallParams,
  config: ServerAiConfig,
) => Promise<string>;

function classifyStatusFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as Record<string, unknown>;
  if (typeof record.status === 'number') return record.status;
  if (typeof record.statusCode === 'number') return record.statusCode;
  if (typeof record.code === 'number') return record.code;
  return undefined;
}

function isQuotaOrTransientMessage(msg: string): boolean {
  return /429|503|quota|resource_exhausted|rate[\s_-]?limit|too many requests|unavailable|overloaded/i.test(
    msg,
  );
}

function isModelNotFoundError(status: number | undefined, msg: string): boolean {
  return (
    status === 404 ||
    /NOT_FOUND|no longer available|not found for API version/i.test(msg)
  );
}

export type GeminiGenerateFn = (
  model: string,
  params: ServerCallParams,
  config: ServerAiConfig,
) => Promise<string | undefined>;

const geminiClientCache = new Map<string, GoogleGenAI>();

function getGeminiClient(apiKey: string): GoogleGenAI {
  let client = geminiClientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    if (geminiClientCache.size >= 8) {
      const oldest = geminiClientCache.keys().next().value;
      if (oldest) geminiClientCache.delete(oldest);
    }
    geminiClientCache.set(apiKey, client);
  }
  return client;
}

function isThinkingConfigUnsupportedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /thinkingConfig|thinking_level|thinkingLevel|thinking_budget|thinkingBudget|thinking is not supported/i.test(msg);
}

function isSafetySettingsUnsupportedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /safetySettings|safety_settings|harmCategory|harm_category|HARM_CATEGORY_/i.test(msg);
}

const GEMINI_REQUEST_TIMEOUT_MS = 25_000;

const defaultGeminiGenerateFn: GeminiGenerateFn = async (model, params, config) => {
  const ai = getGeminiClient(config.geminiApiKey);
  const contents = params.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const thinkingConfig =
    model === FALLBACK_GEMINI_MODEL
      ? { thinkingLevel: ThinkingLevel.MINIMAL }
      : { thinkingLevel: ThinkingLevel.LOW };

  const callGemini = async (opts: { includeThinking: boolean; includeSafety: boolean }) =>
    ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: params.systemPrompt,
        ...(opts.includeThinking ? { thinkingConfig } : {}),
        ...(opts.includeSafety ? { safetySettings: DEFAULT_GEMINI_SAFETY_SETTINGS } : {}),
        abortSignal: AbortSignal.timeout(GEMINI_REQUEST_TIMEOUT_MS),
        ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    });

  let includeThinking = true;
  let includeSafety = true;

  try {
    const response = await callGemini({ includeThinking, includeSafety });
    return extractGeminiResponseTextOrThrow(response);
  } catch (err) {
    if (err instanceof AiServiceError) throw err;
    const unsupportedThinking = isThinkingConfigUnsupportedError(err);
    const unsupportedSafety = isSafetySettingsUnsupportedError(err);
    if (!unsupportedThinking && !unsupportedSafety) {
      throw err;
    }
    if (unsupportedThinking) includeThinking = false;
    if (unsupportedSafety) includeSafety = false;
    try {
      const response = await callGemini({ includeThinking, includeSafety });
      return extractGeminiResponseTextOrThrow(response);
    } catch (retryErr) {
      if (retryErr instanceof AiServiceError) throw retryErr;
      if (includeSafety && isSafetySettingsUnsupportedError(retryErr)) {
        const response = await callGemini({ includeThinking, includeSafety: false });
        return extractGeminiResponseTextOrThrow(response);
      }
      if (includeThinking && isThinkingConfigUnsupportedError(retryErr)) {
        const response = await callGemini({ includeThinking: false, includeSafety });
        return extractGeminiResponseTextOrThrow(response);
      }
      throw retryErr;
    }
  }
};

export function createGeminiCaller(
  generateFn: GeminiGenerateFn = defaultGeminiGenerateFn,
): GeminiCallerFn {
  return async (params, config) => {
    const primaryModel = normalizeGeminiModel(config.geminiModel);

    const runWithModel = async (model: string): Promise<string> => {
      const rawText = await generateFn(model, params, config);
      const text = (rawText ?? '').trim();
      if (!text) {
        throw new AiServiceError('The summary came back malformed. Try again.', {
          statusCode: 502,
          isFallbackEligible: true,
        });
      }
      return text;
    };

    try {
      return await runWithModel(primaryModel);
    } catch (err) {
      if (err instanceof AiServiceError) throw err;
      let status = classifyStatusFromError(err);
      let rawMsg = err instanceof Error ? err.message : String(err);

      const retryModels: string[] = [];
      if (isModelNotFoundError(status, rawMsg) && primaryModel !== DEFAULT_GEMINI_MODEL) {
        retryModels.push(DEFAULT_GEMINI_MODEL);
      }
      const isRetryableWithLite =
        status === 404 ||
        status === 429 ||
        status === 503 ||
        (status !== undefined && status >= 500) ||
        isModelNotFoundError(status, rawMsg) ||
        isQuotaOrTransientMessage(rawMsg) ||
        isTimeoutOrAbortError(err);
      if (
        isRetryableWithLite &&
        primaryModel !== FALLBACK_GEMINI_MODEL &&
        !retryModels.includes(FALLBACK_GEMINI_MODEL)
      ) {
        retryModels.push(FALLBACK_GEMINI_MODEL);
      }

      for (const retryModel of retryModels) {
        try {
          return await runWithModel(retryModel);
        } catch (retryErr) {
          if (retryErr instanceof AiServiceError) throw retryErr;
          status = classifyStatusFromError(retryErr);
          rawMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
          // Do not keep retrying if the API key itself is invalid or denied
          if (
            status === 401 ||
            status === 403 ||
            /API_KEY_INVALID|invalid api key|api key not valid|permission_denied/i.test(rawMsg)
          ) {
            break;
          }
        }
      }

      const isInvalidApiKey =
        status === 401 ||
        status === 403 ||
        /API_KEY_INVALID|invalid api key|api key not valid|permission_denied/i.test(rawMsg);

      if (isInvalidApiKey) {
        console.warn('[Threadwise] Gemini API key rejected:', status ?? 'unknown', rawMsg.slice(0, 200));
        throw new AiServiceError('Gemini API key was rejected. Check GEMINI_API_KEY.', {
          statusCode: 502,
          isFallbackEligible: true,
          code: 'INVALID_API_KEY',
        });
      }

      console.warn('[Threadwise] Gemini provider error:', status ?? 'unknown', rawMsg.slice(0, 260));

      if (status === 429 || isQuotaOrTransientMessage(rawMsg)) {
        throw new AiServiceError('Rate limit reached. Wait a minute and try again.', {
          statusCode: 429,
          isFallbackEligible: true,
          isRateLimit: true,
        });
      }
      if (status === 503 || (status !== undefined && status >= 500)) {
        throw new AiServiceError(
          'Gemini is temporarily unavailable right now. Wait a minute and try again.',
          {
            statusCode: 503,
            isFallbackEligible: true,
          },
        );
      }
      throw new AiServiceError(
        'Gemini is temporarily unavailable right now. Wait a minute and try again.',
        {
          statusCode: 502,
          isFallbackEligible: true,
        },
      );
    }
  };
}

const defaultGeminiCaller = createGeminiCaller();

function isTimeoutOrAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { name?: string; message?: string; code?: string };
  return (
    record.name === 'TimeoutError' ||
    record.name === 'AbortError' ||
    record.code === 'ABORT_ERR' ||
    /timeout|timed out|aborted/i.test(record.message ?? '')
  );
}

function stripThinkingBlocks(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^<think>[\s\S]*$/i, '')
    .trim();
}

export interface NvidiaCallerOptions {
  primaryTimeoutMs?: number;
  fallbackTimeoutMs?: number;
  tertiaryTimeoutMs?: number;
  singleModelTimeoutMs?: number;
  maxTokens?: number;
  enableCooldown?: boolean;
}

const NVIDIA_SLOW_MODEL_COOLDOWN_MS = 15 * 60 * 1000;
const nvidiaModelCooldownMap = new Map<string, number>();

export function clearNvidiaModelCooldowns(): void {
  nvidiaModelCooldownMap.clear();
}

function isHeavySlowNvidiaModel(model: string): boolean {
  return /(?:^|[-_/])(405b|550b|671b|1t)(?:$|[-_/])/i.test(model);
}

function isReasoningByDefaultNvidiaModel(model: string): boolean {
  return /nemotron-3|deepseek-r1|qwen3|qwq|glm-5|kimi-k3|reasoning/i.test(model);
}

function isThinkingParamRejectedError(status: number, errText: string): boolean {
  return (
    (status === 400 || status === 422) &&
    /chat_template_kwargs|enable_thinking|extra_body|unknown field|unrecognized|not permitted/i.test(
      errText,
    )
  );
}

function isRetryableNvidiaModelStatus(status: number, errText: string): boolean {
  if (
    status === 404 ||
    status === 410 ||
    status === 429 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status >= 500
  ) {
    return true;
  }
  return (
    status === 400 &&
    /model|not found|does not exist|unsupported|unknown/i.test(errText)
  );
}

async function readOpenAiSseContent(res: Response): Promise<string> {
  if (!res.body) {
    return '';
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';

  const consumeLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || !line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{
          delta?: { content?: string | null };
          message?: { content?: string | null };
        }>;
      };
      const delta = parsed.choices?.[0]?.delta?.content;
      if (typeof delta === 'string' && delta.length > 0) {
        content += delta;
        return;
      }
      const msg = parsed.choices?.[0]?.message?.content;
      if (typeof msg === 'string' && msg.length > 0) {
        content += msg;
      }
    } catch {
      // Ignore partial or malformed keep-alive SSE chunk
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: !done });
      let nlIdx = buffer.indexOf('\n');
      while (nlIdx !== -1) {
        consumeLine(buffer.slice(0, nlIdx));
        buffer = buffer.slice(nlIdx + 1);
        nlIdx = buffer.indexOf('\n');
      }
    }
    if (done) break;
  }
  if (buffer.trim()) {
    consumeLine(buffer);
  }
  return stripThinkingBlocks(content);
}

export function createNvidiaCaller(
  fetchFn: typeof fetch = fetch,
  options?: NvidiaCallerOptions,
): NvidiaCallerFn {
  const useCooldown = options?.enableCooldown ?? fetchFn === fetch;

  return async (params, config) => {
    const baseUrl = normalizeNvidiaBaseUrl(config.nvidiaBaseUrl);
    const endpoint = `${baseUrl}/chat/completions`;
    const systemPrompt = params.jsonMode
      ? `${params.systemPrompt}\n\nReturn ONLY the JSON object. No markdown, no code fences, no commentary.`
      : params.systemPrompt;

    const primaryModel = normalizeNvidiaModel(config.nvidiaModel);
    const hasFastFallback = primaryModel !== DEFAULT_NVIDIA_MODEL;
    const defaultPrimaryTimeout = isHeavySlowNvidiaModel(primaryModel) ? 3_500 : 12_000;
    const primaryTimeoutMs = hasFastFallback
      ? (options?.primaryTimeoutMs ?? defaultPrimaryTimeout)
      : (options?.singleModelTimeoutMs ?? 28_000);
    const fallbackTimeoutMs = options?.fallbackTimeoutMs ?? 25_000;
    const tertiaryTimeoutMs = options?.tertiaryTimeoutMs ?? 20_000;
    const maxTokens = options?.maxTokens ?? 2000;

    // Build deduplicated ordered candidate chain: primary -> fast Nemotron -> fast non-reasoning backup
    const allCandidates: Array<{ model: string; timeoutMs: number }> = [
      { model: primaryModel, timeoutMs: primaryTimeoutMs },
    ];
    if (primaryModel !== DEFAULT_NVIDIA_MODEL) {
      allCandidates.push({ model: DEFAULT_NVIDIA_MODEL, timeoutMs: fallbackTimeoutMs });
    }
    if (!allCandidates.some((c) => c.model === FAST_BACKUP_NVIDIA_MODEL)) {
      allCandidates.push({ model: FAST_BACKUP_NVIDIA_MODEL, timeoutMs: tertiaryTimeoutMs });
    }

    const now = Date.now();
    const cooldownKey = (model: string) => `${endpoint}::${model}`;
    const isCooledDown = (model: string): boolean => {
      if (!useCooldown) return false;
      const until = nvidiaModelCooldownMap.get(cooldownKey(model));
      if (!until) return false;
      if (now >= until) {
        nvidiaModelCooldownMap.delete(cooldownKey(model));
        return false;
      }
      return true;
    };
    const markCooledDown = (model: string) => {
      if (!useCooldown) return;
      nvidiaModelCooldownMap.set(cooldownKey(model), Date.now() + NVIDIA_SLOW_MODEL_COOLDOWN_MS);
    };

    const warmCandidates = allCandidates.filter((c) => !isCooledDown(c.model));
    const candidates = warmCandidates.length > 0 ? warmCandidates : allCandidates;

    const sendRaw = async (
      model: string,
      timeoutMs: number,
      disableThinking: boolean,
      mergeSystemIntoUser: boolean,
    ): Promise<Response> => {
      const chatMessages = mergeSystemIntoUser
        ? params.messages.map((m, idx) =>
            idx === 0 && m.role === 'user'
              ? { role: m.role, content: `${systemPrompt}\n\n${m.content}` }
              : { role: m.role, content: m.content },
          )
        : [
            { role: 'system', content: systemPrompt },
            ...params.messages.map((m) => ({
              role: m.role,
              content: m.content,
            })),
          ];

      const body: Record<string, unknown> = {
        model,
        messages: chatMessages,
        temperature: 0.2,
        max_tokens: maxTokens,
        stream: true,
      };
      if (disableThinking) {
        body.chat_template_kwargs = { enable_thinking: false };
      }

      return fetchFn(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
          Authorization: `Bearer ${config.nvidiaApiKey}`,
        },
        body: JSON.stringify(body),
      });
    };

    const extractResponseText = async (res: Response): Promise<string> => {
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/event-stream')) {
        return readOpenAiSseContent(res);
      }

      let data: {
        choices?: Array<{
          message?: {
            content?: string | null;
          };
        }>;
      };
      try {
        data = (await res.json()) as typeof data;
      } catch {
        throw new AiServiceError('The summary came back malformed. Try again.', {
          statusCode: 502,
          isFallbackEligible: true,
        });
      }
      return stripThinkingBlocks(data.choices?.[0]?.message?.content ?? '');
    };

    let lastStatus: number | undefined;
    let lastReason = 'No response from NVIDIA';
    let sawRateLimit = false;
    let sawMalformed = false;

    for (let i = 0; i < candidates.length; i += 1) {
      const { model, timeoutMs } = candidates[i];
      const hasNext = i < candidates.length - 1;
      const tryDisableThinking = isReasoningByDefaultNvidiaModel(model);

      let response: Response;
      try {
        response = await sendRaw(model, timeoutMs, tryDisableThinking, false);
      } catch (err) {
        lastReason = err instanceof Error ? err.message : String(err);
        lastStatus = 503;
        if (hasNext && isTimeoutOrAbortError(err)) {
          markCooledDown(model);
          continue;
        }
        if (hasNext) {
          continue;
        }
        break;
      }

      if (!response.ok) {
        let errText = await response.text().catch(() => '');

        // Retry same model without chat_template_kwargs if the endpoint rejects it
        if (tryDisableThinking && isThinkingParamRejectedError(response.status, errText)) {
          try {
            response = await sendRaw(model, timeoutMs, false, false);
            errText = response.ok ? '' : await response.text().catch(() => '');
          } catch (retryErr) {
            lastReason = retryErr instanceof Error ? retryErr.message : String(retryErr);
            lastStatus = 503;
            if (hasNext) {
              if (isTimeoutOrAbortError(retryErr)) markCooledDown(model);
              continue;
            }
            break;
          }
        }

        // Retry same model with system prompt folded into user message if system role is unsupported
        if (
          !response.ok &&
          response.status === 400 &&
          /system\s+role|role.*not supported|developer instruction/i.test(errText)
        ) {
          try {
            response = await sendRaw(model, timeoutMs, false, true);
            errText = response.ok ? '' : await response.text().catch(() => '');
          } catch (retryErr) {
            lastReason = retryErr instanceof Error ? retryErr.message : String(retryErr);
            lastStatus = 503;
            if (hasNext) {
              if (isTimeoutOrAbortError(retryErr)) markCooledDown(model);
              continue;
            }
            break;
          }
        }

        if (!response.ok) {
          lastStatus = response.status;
          lastReason = `HTTP ${response.status}: ${errText.slice(0, 200)}`;
          if (response.status === 429 || isQuotaOrTransientMessage(errText)) {
            sawRateLimit = true;
          }
          // Stop immediately on invalid API key / unauthorized
          if (response.status === 401 || response.status === 403) {
            break;
          }
          if (hasNext && isRetryableNvidiaModelStatus(response.status, errText)) {
            if (
              response.status === 404 ||
              response.status === 410 ||
              response.status === 502 ||
              response.status === 503 ||
              response.status === 504
            ) {
              markCooledDown(model);
            }
            continue;
          }
          break;
        }
      }

      try {
        const text = await extractResponseText(response);
        if (text) {
          return text;
        }
        sawMalformed = true;
        lastStatus = 502;
        lastReason = `Empty content from ${model}`;
      } catch (readErr) {
        if (readErr instanceof AiServiceError) {
          sawMalformed = true;
          lastStatus = readErr.statusCode;
          lastReason = readErr.message;
        } else {
          lastStatus = 503;
          lastReason = readErr instanceof Error ? readErr.message : String(readErr);
          if (isTimeoutOrAbortError(readErr)) {
            markCooledDown(model);
          }
        }
      }

      if (!hasNext) {
        break;
      }
    }

    if (sawRateLimit && lastStatus === 429) {
      console.warn('[Threadwise] NVIDIA rate limit reached:', lastReason);
      throw new AiServiceError('Rate limit reached. Wait a minute and try again.', {
        statusCode: 429,
        isFallbackEligible: true,
        isRateLimit: true,
      });
    }
    if (sawMalformed && lastStatus === 502) {
      throw new AiServiceError('The summary came back malformed. Try again.', {
        statusCode: 502,
        isFallbackEligible: true,
      });
    }
    if (lastStatus === 401 || lastStatus === 403) {
      console.warn('[Threadwise] NVIDIA API key rejected:', lastReason);
      throw new AiServiceError('NVIDIA API key was rejected. Check NVIDIA_API_KEY.', {
        statusCode: 502,
        isFallbackEligible: true,
        code: 'INVALID_API_KEY',
      });
    }
    console.warn('[Threadwise] NVIDIA provider unavailable:', lastReason);
    throw new AiServiceError(
      'NVIDIA is temporarily unavailable right now. Wait a minute and try again.',
      {
        statusCode: lastStatus && lastStatus >= 500 ? 503 : 502,
        isFallbackEligible: true,
      },
    );
  };
}

export interface GroqCallerOptions {
  timeoutMs?: number;
  maxTokens?: number;
}

function isGroqReasoningModel(model: string): boolean {
  return /gpt-oss|qwen|deepseek/i.test(model);
}

export function createGroqCaller(
  fetchFn: typeof fetch = fetch,
  options?: GroqCallerOptions,
): GroqCallerFn {
  return async (params, config) => {
    const apiKey = (config.groqApiKey || '').trim();
    const baseUrl = normalizeGroqBaseUrl(config.groqBaseUrl);
    const endpoint = `${baseUrl}/chat/completions`;
    const primaryModel = normalizeGroqModel(config.groqModel);
    const timeoutMs = options?.timeoutMs ?? 14_000;
    const maxTokens = options?.maxTokens ?? 2200;

    const systemPrompt = params.jsonMode
      ? `${params.systemPrompt}\n\nReturn ONLY a valid JSON object. No markdown, no code fences, no commentary.`
      : params.systemPrompt;

    const candidates: string[] = [];
    if (params.preferStrongModel) {
      // Strongest available model first for non-English scripts; smallest models only last resort
      if (!candidates.includes(BACKUP_GROQ_MODEL)) candidates.push(BACKUP_GROQ_MODEL);
      if (!candidates.includes(primaryModel)) candidates.push(primaryModel);
      if (!candidates.includes(DEFAULT_GROQ_MODEL)) candidates.push(DEFAULT_GROQ_MODEL);
      if (!candidates.includes(LAST_RESORT_GROQ_MODEL)) candidates.push(LAST_RESORT_GROQ_MODEL);
    } else {
      candidates.push(primaryModel);
      if (!candidates.includes(DEFAULT_GROQ_MODEL)) candidates.push(DEFAULT_GROQ_MODEL);
      if (!candidates.includes(BACKUP_GROQ_MODEL)) candidates.push(BACKUP_GROQ_MODEL);
    }

    const sendRequest = async (
      model: string,
      includeReasoningEffort: boolean,
      includeJsonFormat: boolean,
    ): Promise<Response> => {
      const body: Record<string, unknown> = {
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          ...params.messages.map((m) => ({ role: m.role, content: m.content })),
        ],
        temperature: 0.2,
        max_tokens: maxTokens,
        stream: true,
      };
      if (includeReasoningEffort) {
        body.reasoning_effort = 'low';
      }
      if (includeJsonFormat) {
        body.response_format = { type: 'json_object' };
      }
      return fetchFn(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
      });
    };

    const readText = async (res: Response): Promise<string> => {
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/event-stream')) {
        return readOpenAiSseContent(res);
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      return stripThinkingBlocks(data.choices?.[0]?.message?.content ?? '');
    };

    let lastStatus: number | undefined;
    let lastReason = 'No response from Groq';
    let sawRateLimit = false;

    for (let i = 0; i < candidates.length; i += 1) {
      const model = candidates[i];
      const hasNext = i < candidates.length - 1;
      let useEffort = isGroqReasoningModel(model);
      let useJson = Boolean(params.jsonMode);

      let response: Response;
      try {
        response = await sendRequest(model, useEffort, useJson);
      } catch (err) {
        lastStatus = 503;
        lastReason = err instanceof Error ? err.message : String(err);
        if (hasNext) continue;
        break;
      }

      if (!response.ok) {
        let errText = await response.text().catch(() => '');
        if (
          (response.status === 400 || response.status === 422) &&
          ((useEffort && /reasoning_effort/i.test(errText)) ||
            (useJson && /response_format|json_object|json_validate_failed/i.test(errText)))
        ) {
          if (/reasoning_effort/i.test(errText)) useEffort = false;
          if (/response_format|json_object|json_validate_failed/i.test(errText)) useJson = false;
          try {
            response = await sendRequest(model, useEffort, useJson);
            errText = response.ok ? '' : await response.text().catch(() => '');
          } catch (retryErr) {
            lastStatus = 503;
            lastReason = retryErr instanceof Error ? retryErr.message : String(retryErr);
            if (hasNext) continue;
            break;
          }
        }

        if (!response.ok) {
          lastStatus = response.status;
          lastReason = `HTTP ${response.status}: ${errText.slice(0, 200)}`;
          if (response.status === 429 || isQuotaOrTransientMessage(errText)) {
            sawRateLimit = true;
          }
          if (response.status === 401 || response.status === 403) {
            break;
          }
          if (hasNext && isRetryableNvidiaModelStatus(response.status, errText)) {
            continue;
          }
          break;
        }
      }

      try {
        const text = await readText(response);
        if (text) return text;
        lastStatus = 502;
        lastReason = `Empty content from ${model}`;
      } catch (readErr) {
        lastStatus = 502;
        lastReason = readErr instanceof Error ? readErr.message : String(readErr);
      }
      if (!hasNext) break;
    }

    if (sawRateLimit && lastStatus === 429) {
      console.warn('[Threadwise] Groq rate limit reached:', lastReason);
      throw new AiServiceError('Rate limit reached. Wait a minute and try again.', {
        statusCode: 429,
        isFallbackEligible: true,
        isRateLimit: true,
      });
    }
    if (lastStatus === 401 || lastStatus === 403) {
      console.warn('[Threadwise] Groq API key rejected:', lastReason);
      throw new AiServiceError('Groq API key was rejected. Check GROQ_API_KEY.', {
        statusCode: 502,
        isFallbackEligible: true,
        code: 'INVALID_API_KEY',
      });
    }
    console.warn('[Threadwise] Groq provider unavailable:', lastReason);
    throw new AiServiceError(
      'Groq is temporarily unavailable right now. Wait a minute and try again.',
      {
        statusCode: lastStatus && lastStatus >= 500 ? 503 : 502,
        isFallbackEligible: true,
      },
    );
  };
}

export interface OpenRouterCallerOptions {
  timeoutMs?: number;
  maxTokens?: number;
  enableWebPlugin?: boolean;
  maxWebResults?: number;
}

interface OpenRouterAnnotation {
  type?: string;
  url_citation?: {
    url?: string;
    title?: string;
    content?: string;
  };
}

interface OpenRouterResponsePayload {
  choices?: Array<{
    message?: {
      content?: string | null;
      annotations?: OpenRouterAnnotation[];
    };
  }>;
}

async function callOpenRouterRaw(
  fetchFn: typeof fetch,
  params: ServerCallParams,
  config: ServerAiConfig,
  options?: OpenRouterCallerOptions,
): Promise<{
  text: string;
  chunks: GroundingChunkLike[];
  supports: GroundingSupportLike[];
}> {
  const apiKey = (config.openrouterApiKey || '').trim();
  const baseUrl = normalizeOpenRouterBaseUrl(config.openrouterBaseUrl);
  const endpoint = `${baseUrl}/chat/completions`;
  const primaryModel = normalizeOpenRouterModel(config.openrouterModel);
  const hasAutoFallback = primaryModel !== DEFAULT_OPENROUTER_MODEL;
  const timeoutMs = options?.timeoutMs ?? 24_000;
  const maxTokens = options?.maxTokens ?? 1800;
  const wantWeb = Boolean(options?.enableWebPlugin);
  const referer = config.appUrl || 'https://threadwise.app';

  const systemPrompt = params.jsonMode
    ? `${params.systemPrompt}\n\nReturn ONLY the JSON object. No markdown, no code fences, no commentary.`
    : params.systemPrompt;

  const sendRequest = async (model: string, useWeb: boolean): Promise<Response> => {
    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...params.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ],
      temperature: 0.2,
      max_tokens: maxTokens,
    };
    if (useWeb) {
      body.plugins = [{ id: 'web', max_results: options?.maxWebResults ?? 8 }];
    }
    return fetchFn(endpoint, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': referer,
        'X-Title': 'Threadwise',
      },
      body: JSON.stringify(body),
    });
  };

  let response: Response;
  let usedWeb = wantWeb;
  let usedModel = primaryModel;

  try {
    response = await sendRequest(primaryModel, wantWeb);
  } catch (err) {
    if (hasAutoFallback && isTimeoutOrAbortError(err)) {
      console.warn(
        `[Threadwise] OpenRouter model "${primaryModel}" timed out, retrying with ${DEFAULT_OPENROUTER_MODEL}`,
      );
      usedModel = DEFAULT_OPENROUTER_MODEL;
      try {
        response = await sendRequest(DEFAULT_OPENROUTER_MODEL, wantWeb);
      } catch (retryErr) {
        console.warn(
          '[Threadwise] OpenRouter fallback network error:',
          retryErr instanceof Error ? retryErr.message : String(retryErr),
        );
        throw new AiServiceError(
          'OpenRouter is temporarily unavailable right now. Wait a minute and try again.',
          { statusCode: 503, isFallbackEligible: true },
        );
      }
    } else {
      console.warn(
        '[Threadwise] OpenRouter network error:',
        err instanceof Error ? err.message : String(err),
      );
      throw new AiServiceError(
        'OpenRouter is temporarily unavailable right now. Wait a minute and try again.',
        { statusCode: 503, isFallbackEligible: true },
      );
    }
  }

  // If the web plugin isn't enabled/funded for this key or model, retry once without plugins
  if (
    !response.ok &&
    usedWeb &&
    (response.status === 400 ||
      response.status === 402 ||
      response.status === 404 ||
      response.status === 422)
  ) {
    const firstErr = await response.text().catch(() => '');
    console.warn(
      `[Threadwise] OpenRouter web plugin failed (${response.status}), retrying standard chat:`,
      firstErr.slice(0, 180),
    );
    usedWeb = false;
    try {
      response = await sendRequest(usedModel, false);
    } catch (retryErr) {
      console.warn(
        '[Threadwise] OpenRouter plain retry network error:',
        retryErr instanceof Error ? retryErr.message : String(retryErr),
      );
      throw new AiServiceError(
        'OpenRouter is temporarily unavailable right now. Wait a minute and try again.',
        { statusCode: 503, isFallbackEligible: true },
      );
    }
  }

  // Fallback on invalid/unavailable/paid-only OpenRouter model slugs -> prefer openrouter/free for free tiers
  const shouldFallbackToFreeRouter = (
    status: number,
    model: string,
    errBody: string,
  ): boolean => {
    if (model === FREE_OPENROUTER_MODEL) return false;
    if (status === 402) return true;
    if (/more credits|afford|unavailable for free|no endpoints found/i.test(errBody)) {
      return true;
    }
    if (model !== DEFAULT_OPENROUTER_MODEL) {
      return (
        status === 400 ||
        status === 404 ||
        status === 410 ||
        status === 502 ||
        status === 503 ||
        status === 504
      );
    }
    return status === 404 || status === 410;
  };

  if (!response.ok && response.status !== 401 && response.status !== 403) {
    const clonedBody = await response.clone().text().catch(() => '');
    if (shouldFallbackToFreeRouter(response.status, usedModel, clonedBody)) {
      const nextModel =
        usedModel.endsWith(':free') ||
        response.status === 402 ||
        /unavailable for free|more credits|afford/i.test(clonedBody) ||
        usedModel === DEFAULT_OPENROUTER_MODEL
          ? FREE_OPENROUTER_MODEL
          : DEFAULT_OPENROUTER_MODEL;
      console.warn(
        `[Threadwise] OpenRouter model "${usedModel}" returned ${response.status}, retrying ${nextModel}:`,
        clonedBody.slice(0, 180),
      );
      usedModel = nextModel;
      try {
        response = await sendRequest(nextModel, usedWeb);
      } catch (retryErr) {
        console.warn(
          '[Threadwise] OpenRouter fallback model retry error:',
          retryErr instanceof Error ? retryErr.message : String(retryErr),
        );
        throw new AiServiceError(
          'OpenRouter is temporarily unavailable right now. Wait a minute and try again.',
          { statusCode: 503, isFallbackEligible: true },
        );
      }
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) {
      console.warn('[Threadwise] OpenRouter API key rejected:', response.status, errText.slice(0, 200));
      throw new AiServiceError('OpenRouter API key was rejected. Check OPENROUTER_API_KEY.', {
        statusCode: 502,
        isFallbackEligible: true,
        code: 'INVALID_API_KEY',
      });
    }
    console.warn('[Threadwise] OpenRouter HTTP error:', response.status, errText.slice(0, 260));
    if (response.status === 429 || isQuotaOrTransientMessage(errText)) {
      throw new AiServiceError('Rate limit reached. Wait a minute and try again.', {
        statusCode: 429,
        isFallbackEligible: true,
        isRateLimit: true,
      });
    }
    throw new AiServiceError(
      'OpenRouter is temporarily unavailable right now. Wait a minute and try again.',
      {
        statusCode: response.status >= 500 ? 503 : 502,
        isFallbackEligible: true,
      },
    );
  }

  let data: OpenRouterResponsePayload;
  try {
    data = (await response.json()) as OpenRouterResponsePayload;
  } catch {
    throw new AiServiceError('The response from OpenRouter came back malformed. Try again.', {
      statusCode: 502,
      isFallbackEligible: true,
    });
  }

  const msg = data.choices?.[0]?.message;
  const text = stripThinkingBlocks(msg?.content ?? '');
  const chunks: GroundingChunkLike[] = [];
  const supports: GroundingSupportLike[] = [];

  if (Array.isArray(msg?.annotations)) {
    for (const ann of msg.annotations) {
      const cit = ann?.url_citation;
      if (ann?.type === 'url_citation' && cit?.url) {
        const idx = chunks.length;
        chunks.push({
          web: {
            uri: cit.url,
            title: cit.title || undefined,
          },
        });
        if (cit.content) {
          supports.push({
            segment: { text: cit.content },
            groundingChunkIndices: [idx],
          });
        }
      }
    }
  }

  if (!text && chunks.length === 0) {
    throw new AiServiceError('The response from OpenRouter came back empty. Try again.', {
      statusCode: 502,
      isFallbackEligible: true,
    });
  }

  return { text, chunks, supports };
}

export function createOpenRouterCaller(
  fetchFn: typeof fetch = fetch,
  options?: OpenRouterCallerOptions,
): OpenRouterCallerFn {
  return async (params, config) => {
    const res = await callOpenRouterRaw(fetchFn, params, config, {
      ...options,
      enableWebPlugin: false,
    });
    if (!res.text) {
      throw new AiServiceError('The summary came back malformed. Try again.', {
        statusCode: 502,
        isFallbackEligible: true,
      });
    }
    return res.text;
  };
}

export type OpenRouterSearchFn = (
  systemPrompt: string,
  userPrompt: string,
  config: ServerAiConfig,
) => Promise<GroundedSearchRawResult>;

export function createOpenRouterSearchCaller(
  fetchFn: typeof fetch = fetch,
  options?: OpenRouterCallerOptions,
): OpenRouterSearchFn {
  return async (systemPrompt, userPrompt, config) => {
    const res = await callOpenRouterRaw(
      fetchFn,
      {
        systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
        jsonMode: true,
      },
      config,
      {
        timeoutMs: options?.timeoutMs ?? 24_000,
        maxTokens: options?.maxTokens ?? 1800,
        enableWebPlugin: options?.enableWebPlugin ?? true,
        maxWebResults: options?.maxWebResults ?? 8,
      },
    );
    return {
      text: res.text,
      chunks: res.chunks,
      supports: res.supports,
      webSearchQueries: [],
    };
  };
}

export function createServerModelCaller(deps?: {
  config?: ServerAiConfig;
  geminiCaller?: GeminiCallerFn;
  groqCaller?: GroqCallerFn;
  openrouterCaller?: OpenRouterCallerFn;
  nvidiaCaller?: NvidiaCallerFn;
  autoPrimary?: ActualProvider;
}): (params: ServerCallParams) => Promise<ServerCallResult> {
  const config = deps?.config ?? readServerAiConfig();
  const geminiCaller = deps?.geminiCaller ?? defaultGeminiCaller;
  const groqCaller = deps?.groqCaller ?? createGroqCaller();
  const openrouterCaller = deps?.openrouterCaller ?? createOpenRouterCaller();
  const nvidiaCaller = deps?.nvidiaCaller ?? createNvidiaCaller();

  const isConfigured = (provider: ActualProvider): boolean => {
    if (provider === 'Gemini') return (config.geminiApiKey || '').length > 0;
    if (provider === 'Groq') return (config.groqApiKey || '').length > 0;
    if (provider === 'OpenRouter') return (config.openrouterApiKey || '').length > 0;
    return (config.nvidiaApiKey || '').length > 0;
  };

  const invokeProvider = async (
    provider: ActualProvider,
    params: ServerCallParams,
  ): Promise<ServerCallResult> => {
    if (provider === 'Gemini') {
      const text = await geminiCaller(params, config);
      return { text, provider: 'Gemini' };
    }
    if (provider === 'Groq') {
      const text = await groqCaller(params, config);
      return { text, provider: 'Groq' };
    }
    if (provider === 'OpenRouter') {
      const text = await openrouterCaller(params, config);
      return { text, provider: 'OpenRouter' };
    }
    const text = await nvidiaCaller(params, config);
    return { text, provider: 'NVIDIA' };
  };

  return async function callModel(params: ServerCallParams): Promise<ServerCallResult> {
    const defaultOrder: ActualProvider[] = params.preferStrongModel
      ? ['Gemini', 'OpenRouter', 'Groq', 'NVIDIA']
      : ['Gemini', 'Groq', 'OpenRouter', 'NVIDIA'];
    const baseOrder: ActualProvider[] = deps?.autoPrimary
      ? [deps.autoPrimary, ...defaultOrder.filter((p) => p !== deps.autoPrimary)]
      : defaultOrder;
    const activeChain = baseOrder.filter(isConfigured);

    if (activeChain.length === 0) {
      throw new AiServiceError(
        "This app isn't configured yet. The owner needs to set the API keys on the server.",
        { statusCode: 503 },
      );
    }

    let lastErr: unknown = null;
    const providerErrors: unknown[] = [];
    for (let i = 0; i < activeChain.length; i += 1) {
      const provider = activeChain[i];
      const hasNext = i < activeChain.length - 1;
      try {
        return await invokeProvider(provider, params);
      } catch (err) {
        lastErr = err;
        providerErrors.push(err);
        if (!hasNext) {
          if (activeChain.length === 1) {
            if (err instanceof AiServiceError) {
              if (err.isRateLimit) {
                throw new AiServiceError(
                  'Rate limit reached. Wait a minute and try again.',
                  { statusCode: 429 },
                );
              }
              throw err;
            }
          } else {
            console.error(
              `[Threadwise] Fallback provider ${provider} failed:`,
              err instanceof Error ? err.message : String(err),
            );
          }

          const allAuthRejected =
            providerErrors.length > 0 &&
            providerErrors.every(
              (e) => e instanceof AiServiceError && e.code === 'INVALID_API_KEY',
            );
          if (allAuthRejected) {
            throw new AiServiceError(
              'The configured server AI API keys were rejected (401/403). Update your API keys in server environment settings and try again.',
              { statusCode: 502, code: 'INVALID_API_KEY' },
            );
          }

          throw new AiServiceError(
            'Both providers are unavailable right now. Wait a minute and try again.',
            { statusCode: 503 },
          );
        }

        const eligible = err instanceof AiServiceError ? err.isFallbackEligible : true;
        if (!eligible) {
          throw err;
        }
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new AiServiceError(
          'Both providers are unavailable right now. Wait a minute and try again.',
          { statusCode: 503 },
        );
  };
}

const SUMMARY_CACHE_TTL_MS = 5 * 60 * 1000;
const SUMMARY_CACHE_MAX_ENTRIES = 40;
const summaryResultCache = new Map<
  string,
  { value: { summary: ThreadSummary; provider: ActualProvider }; expiresAt: number }
>();

function buildSummaryCacheKey(
  sourceText: string,
  options: SummaryOptions,
  matureMode: boolean = false,
): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ sourceText, options, matureMode }))
    .digest('hex');
}

function hasTargetScriptCoverage(
  raw: ReturnType<typeof parseRawSummaryJson>,
  language: SummaryLanguage,
): boolean {
  if (language === 'English') return true;
  const ratio = measureTargetScriptRatio([raw.tldr, ...raw.agreement], language);
  return ratio >= 0.4;
}

async function translateSummaryStringsServer(params: {
  raw: ReturnType<typeof parseRawSummaryJson>;
  language: SummaryLanguage;
  callModel: (p: ServerCallParams) => Promise<ServerCallResult>;
}): Promise<{ raw: ReturnType<typeof parseRawSummaryJson>; provider: ActualProvider } | null> {
  const { raw, language, callModel } = params;
  const translatablePayload = {
    title: raw.title,
    tldr: raw.tldr,
    agreement: raw.agreement,
    disagreements: raw.disagreements.map((d) => ({
      topic: d.topic,
      sides: d.sides,
    })),
    best_answer: raw.best_answer
      ? { summary: raw.best_answer.summary, why: raw.best_answer.why }
      : null,
    mentioned_notes: raw.mentioned_items.map((m) => m.note),
    caveats: raw.caveats,
    action_items: raw.action_items ?? [],
    comparisons: (raw.comparisons ?? []).map((c) => ({
      aspect: c.aspect,
      details: c.options.map((o) => o.detail),
    })),
  };

  const systemPrompt = `You are a precise translator. Translate all human-readable string values in the JSON object into ${language} using the ${language} script.
Keep the exact JSON structure and English JSON keys unchanged.
Keep product, brand, and place names as written in English/original text where appropriate.
Return ONLY the translated JSON object.`;

  const userPrompt = `Translate every string value in this JSON into ${language} using its own script, preserving the exact JSON structure and array lengths:\n\n${JSON.stringify(translatablePayload)}`;

  try {
    const translatedRes = await callModel({
      systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
      jsonMode: true,
      preferStrongModel: true,
    });
    const parsed = JSON.parse(extractJsonObject(translatedRes.text)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }

    const toStringArray = (val: unknown, fallback: string[]): string[] =>
      Array.isArray(val) && val.every((x) => typeof x === 'string')
        ? val.map((x) => x.trim()).filter((x) => x.length > 0)
        : fallback;

    const translatedTitle =
      typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : raw.title;
    const translatedTldr =
      typeof parsed.tldr === 'string' && parsed.tldr.trim() ? parsed.tldr.trim() : raw.tldr;
    const translatedAgreement = toStringArray(parsed.agreement, raw.agreement);

    const parsedDisagreements = Array.isArray(parsed.disagreements) ? parsed.disagreements : null;
    const translatedDisagreements = parsedDisagreements
      ? raw.disagreements.map((orig, idx) => {
          const item = parsedDisagreements[idx] as Record<string, unknown> | undefined;
          if (!item || typeof item !== 'object') return orig;
          const topic =
            typeof item.topic === 'string' && item.topic.trim() ? item.topic.trim() : orig.topic;
          const sidesRaw = Array.isArray(item.sides)
            ? item.sides.map((s, sIdx) =>
                typeof s === 'string' && s.trim() ? s.trim() : orig.sides[sIdx] ?? '',
              )
            : orig.sides;
          return {
            topic,
            sides: sidesRaw.length >= 2 ? sidesRaw : orig.sides,
          };
        })
      : raw.disagreements;

    let translatedBest = raw.best_answer;
    if (raw.best_answer && parsed.best_answer && typeof parsed.best_answer === 'object') {
      const ba = parsed.best_answer as Record<string, unknown>;
      translatedBest = {
        summary:
          typeof ba.summary === 'string' && ba.summary.trim()
            ? ba.summary.trim()
            : raw.best_answer.summary,
        why:
          typeof ba.why === 'string' && ba.why.trim() ? ba.why.trim() : raw.best_answer.why,
      };
    }

    const notesArr = Array.isArray(parsed.mentioned_notes) ? parsed.mentioned_notes : [];
    const translatedMentioned = raw.mentioned_items.map((item, idx) => {
      const note = notesArr[idx];
      return {
        ...item,
        note: typeof note === 'string' && note.trim() ? note.trim() : item.note,
      };
    });

    const translatedComparisons = (raw.comparisons ?? []).map((comp, idx) => {
      const tComp = Array.isArray(parsed.comparisons)
        ? (parsed.comparisons[idx] as Record<string, unknown> | undefined)
        : undefined;
      if (!tComp || typeof tComp !== 'object') return comp;
      const aspect =
        typeof tComp.aspect === 'string' && tComp.aspect.trim()
          ? tComp.aspect.trim()
          : comp.aspect;
      const details = Array.isArray(tComp.details) ? tComp.details : [];
      return {
        aspect,
        options: comp.options.map((opt, oIdx) => ({
          name: opt.name,
          detail:
            typeof details[oIdx] === 'string' && String(details[oIdx]).trim()
              ? String(details[oIdx]).trim()
              : opt.detail,
        })),
      };
    });

    const merged: ReturnType<typeof parseRawSummaryJson> = {
      ...raw,
      title: translatedTitle,
      tldr: translatedTldr,
      agreement: translatedAgreement,
      disagreements: translatedDisagreements,
      best_answer: translatedBest,
      mentioned_items: translatedMentioned,
      caveats: toStringArray(parsed.caveats, raw.caveats),
      action_items: toStringArray(parsed.action_items, raw.action_items ?? []),
      comparisons: translatedComparisons,
      // Keep original key_quotes, mentioned_items[].name, and highlighted_words untouched
      // so source-text anti-hallucination checks stay accurate.
      key_quotes: raw.key_quotes,
      highlighted_words: raw.highlighted_words,
    };

    if (!hasTargetScriptCoverage(merged, language)) {
      return null;
    }

    return { raw: merged, provider: translatedRes.provider };
  } catch {
    return null;
  }
}

export async function summarizeThreadServer(params: {
  sourceText: string;
  options: SummaryOptions;
  matureMode?: boolean;
  config?: ServerAiConfig;
  geminiCaller?: GeminiCallerFn;
  groqCaller?: GroqCallerFn;
  openrouterCaller?: OpenRouterCallerFn;
  nvidiaCaller?: NvidiaCallerFn;
}): Promise<{ summary: ThreadSummary; provider: ActualProvider }> {
  const matureMode = Boolean(params.matureMode);
  if (!matureMode && isExplicitMatureContent(`${params.sourceText}\n${params.options.focus ?? ''}`)) {
    throw new AiServiceError(MATURE_CONTENT_ERROR_MESSAGE, {
      statusCode: 422,
      isFallbackEligible: false,
      code: 'MATURE_CONTENT_BLOCKED',
    });
  }

  const useCache =
    !params.geminiCaller &&
    !params.groqCaller &&
    !params.openrouterCaller &&
    !params.nvidiaCaller;
  const cacheKey = useCache
    ? buildSummaryCacheKey(params.sourceText, params.options, matureMode)
    : '';

  if (useCache) {
    const cached = summaryResultCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      return cached.value;
    }
    if (cached) {
      summaryResultCache.delete(cacheKey);
    }
  }

  const primaryCaller = createServerModelCaller({
    config: params.config,
    geminiCaller: params.geminiCaller,
    groqCaller: params.groqCaller,
    openrouterCaller: params.openrouterCaller,
    nvidiaCaller: params.nvidiaCaller,
  });

  const resolvedConfig = params.config ?? readServerAiConfig();
  const hasSecondaryProvider = Boolean(
    (resolvedConfig.groqApiKey || '').trim() ||
      (resolvedConfig.openrouterApiKey || '').trim() ||
      (resolvedConfig.nvidiaApiKey || '').trim(),
  );
  const secondaryCaller = hasSecondaryProvider
    ? createServerModelCaller({
        config: { ...resolvedConfig, geminiApiKey: '' },
        geminiCaller: params.geminiCaller,
        groqCaller: params.groqCaller,
        openrouterCaller: params.openrouterCaller,
        nvidiaCaller: params.nvidiaCaller,
      })
    : null;

  const callModel = async (callParams: ServerCallParams): Promise<ServerCallResult> => {
    try {
      return await primaryCaller(callParams);
    } catch (err) {
      if (
        matureMode &&
        secondaryCaller &&
        err instanceof AiServiceError &&
        err.code === 'MATURE_CONTENT_BLOCKED'
      ) {
        return secondaryCaller(callParams);
      }
      throw err;
    }
  };

  const preferStrongModel = params.options.language !== 'English';
  const systemPrompt = buildSummarySystemPrompt(params.options);
  const baseMessages: ChatMessage[] = [
    {
      role: 'user',
      content: buildSummaryUserMessage(params.sourceText, params.options.language),
    },
  ];

  const storeResult = (
    rawSummary: ReturnType<typeof parseRawSummaryJson>,
    provider: ActualProvider,
  ) => {
    const finalized = finalizeSummary(rawSummary, params.sourceText);
    if (
      !matureMode &&
      (finalized.content_note === 'mature' || finalized.content_note === 'disturbing')
    ) {
      throw new AiServiceError(MATURE_CONTENT_ERROR_MESSAGE, {
        statusCode: 422,
        isFallbackEligible: false,
        code: 'MATURE_CONTENT_BLOCKED',
      });
    }
    const res = { summary: finalized, provider };
    if (useCache) {
      if (summaryResultCache.size >= SUMMARY_CACHE_MAX_ENTRIES) {
        const oldest = summaryResultCache.keys().next().value;
        if (oldest) summaryResultCache.delete(oldest);
      }
      summaryResultCache.set(cacheKey, {
        value: res,
        expiresAt: Date.now() + SUMMARY_CACHE_TTL_MS,
      });
    }
    return res;
  };

  const first = await callModel({
    systemPrompt,
    messages: baseMessages,
    jsonMode: true,
    preferStrongModel,
  });

  let parsedRaw: ReturnType<typeof parseRawSummaryJson>;
  let parsedText = first.text;
  let parsedProvider: ActualProvider = first.provider;

  try {
    parsedRaw = parseRawSummaryJson(first.text);
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'MALFORMED_JSON') {
      throw err;
    }
    const retry = await callModel({
      systemPrompt,
      messages: [
        ...baseMessages,
        { role: 'assistant', content: first.text },
        {
          role: 'user',
          content: `${buildLanguagePromptRule(params.options.language)}\n\nYour last reply was not valid JSON. Reply with only the JSON object.`,
        },
      ],
      jsonMode: true,
      preferStrongModel,
    });

    try {
      parsedRaw = parseRawSummaryJson(retry.text);
      parsedText = retry.text;
      parsedProvider = retry.provider;
    } catch {
      throw new AiServiceError('The summary came back malformed. Try again.', {
        statusCode: 502,
      });
    }
  }

  // Programmatic target-script verification for non-English languages
  if (
    params.options.language !== 'English' &&
    !hasTargetScriptCoverage(parsedRaw, params.options.language)
  ) {
    // 1. Retry once with explicit rewrite instruction
    try {
      const langRetry = await callModel({
        systemPrompt,
        messages: [
          ...baseMessages,
          { role: 'assistant', content: parsedText },
          {
            role: 'user',
            content: `${buildLanguageRewriteInstruction(params.options.language)} ${buildLanguagePromptRule(params.options.language)}`,
          },
        ],
        jsonMode: true,
        preferStrongModel: true,
      });
      const retriedRaw = parseRawSummaryJson(langRetry.text);
      if (hasTargetScriptCoverage(retriedRaw, params.options.language)) {
        return storeResult(retriedRaw, langRetry.provider);
      }
    } catch {
      // Proceed to separate translation fallback
    }

    // 2. Separate translation call sending only string values
    const translated = await translateSummaryStringsServer({
      raw: parsedRaw,
      language: params.options.language,
      callModel,
    });
    if (translated) {
      return storeResult(translated.raw, translated.provider);
    }

    // 3. Final graceful fallback: keep English summary with clear note
    return storeResult(
      {
        ...parsedRaw,
        language_fallback_note: formatLanguageFallbackNote(params.options.language),
      },
      parsedProvider,
    );
  }

  return storeResult(parsedRaw, parsedProvider);
}

export async function askFollowUpServer(params: {
  sourceText: string;
  question: string;
  history: Array<Pick<FollowUpTurn, 'question' | 'answer'>>;
  language: SummaryLanguage;
  matureMode?: boolean;
  config?: ServerAiConfig;
  geminiCaller?: GeminiCallerFn;
  groqCaller?: GroqCallerFn;
  openrouterCaller?: OpenRouterCallerFn;
  nvidiaCaller?: NvidiaCallerFn;
}): Promise<{ answer: string; provider: ActualProvider }> {
  const matureMode = Boolean(params.matureMode);
  if (!matureMode && isExplicitMatureContent(`${params.sourceText}\n${params.question}`)) {
    throw new AiServiceError(MATURE_CONTENT_ERROR_MESSAGE, {
      statusCode: 422,
      isFallbackEligible: false,
      code: 'MATURE_CONTENT_BLOCKED',
    });
  }

  const primaryCaller = createServerModelCaller({
    config: params.config,
    geminiCaller: params.geminiCaller,
    groqCaller: params.groqCaller,
    openrouterCaller: params.openrouterCaller,
    nvidiaCaller: params.nvidiaCaller,
  });

  const resolvedConfig = params.config ?? readServerAiConfig();
  const hasSecondaryProvider = Boolean(
    (resolvedConfig.groqApiKey || '').trim() ||
      (resolvedConfig.openrouterApiKey || '').trim() ||
      (resolvedConfig.nvidiaApiKey || '').trim(),
  );
  const secondaryCaller = hasSecondaryProvider
    ? createServerModelCaller({
        config: { ...resolvedConfig, geminiApiKey: '' },
        geminiCaller: params.geminiCaller,
        groqCaller: params.groqCaller,
        openrouterCaller: params.openrouterCaller,
        nvidiaCaller: params.nvidiaCaller,
      })
    : null;

  const callModel = async (callParams: ServerCallParams): Promise<ServerCallResult> => {
    try {
      return await primaryCaller(callParams);
    } catch (err) {
      if (
        matureMode &&
        secondaryCaller &&
        err instanceof AiServiceError &&
        err.code === 'MATURE_CONTENT_BLOCKED'
      ) {
        return secondaryCaller(callParams);
      }
      throw err;
    }
  };

  const missingReply = LOCALIZED_LABELS[params.language].threadDoesNotSay;
  const followUpLangRule = `Write every human-readable string in your reply in ${params.language}, even if the thread is in English. Keep product, brand and place names as written in the thread. If the pasted thread text does not contain the answer, reply with exactly: "${missingReply}"`;

  const systemPrompt = `Answer follow-up questions about an online discussion thread using ONLY what is written in the thread text provided by the user.
Never invent facts, names, numbers, or external knowledge.
Summarize and answer normal discussions objectively even when commenters use casual slang, profanity, relationship talk, or heated debate. Only refuse if the thread contains genuinely explicit 18+ pornographic or sexually explicit adult material.
${followUpLangRule}
Respond in plain text only (no HTML, no code blocks).`;

  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: `${followUpLangRule}\n\nDiscussion thread text:\n\n${params.sourceText}`,
    },
    {
      role: 'assistant',
      content: 'I have read the thread. Ask any follow-up question about it.',
    },
  ];

  for (const turn of params.history.slice(-20)) {
    messages.push({
      role: 'user',
      content: `${followUpLangRule}\n\nQuestion: ${turn.question}`,
    });
    messages.push({ role: 'assistant', content: turn.answer });
  }

  messages.push({
    role: 'user',
    content: `${followUpLangRule}\n\nQuestion: ${params.question}`,
  });

  const result = await callModel({
    systemPrompt,
    messages,
    jsonMode: false,
    preferStrongModel: params.language !== 'English',
  });

  let answer = result.text.trim();
  if (
    params.language !== 'English' &&
    /^the thread doesn['’]?t say\.?$/i.test(answer)
  ) {
    answer = missingReply;
  }

  return {
    answer,
    provider: result.provider,
  };
}

interface RawSearchPayload {
  overview?: unknown;
  key_facts?: unknown;
  results?: unknown;
  people_also_ask?: unknown;
  related_queries?: unknown;
}

interface GroundingChunkLike {
  web?: {
    uri?: string;
    title?: string;
  };
}

interface GroundingSupportLike {
  segment?: {
    text?: string;
  };
  groundingChunkIndices?: number[];
}

export interface GroundedSearchRawResult {
  text: string;
  chunks: GroundingChunkLike[];
  supports: GroundingSupportLike[];
  webSearchQueries: string[];
}

export type GroundedSearchFn = (
  model: string,
  systemPrompt: string,
  userPrompt: string,
  config: ServerAiConfig,
) => Promise<GroundedSearchRawResult>;

const SCOPE_INSTRUCTIONS: Record<SearchScope, string> = {
  all: 'Cover the most relevant, authoritative, and diverse web pages across the open web.',
  discussions:
    'Prioritize real human discussions, community threads, and Q&A from Reddit, Hacker News, Stack Exchange, GitHub Discussions, and specialist forums.',
  news: 'Prioritize recent news reporting, official announcements, press releases, and timely journalism.',
  tech: 'Prioritize official documentation, engineering blogs, benchmarks, GitHub repositories, RFCs, and developer references.',
  shopping:
    'Prioritize independent product reviews, comparisons, real user feedback, buying guides, and pricing details.',
};

const TIME_INSTRUCTIONS: Record<SearchTimeRange, string> = {
  any: '',
  day: 'Focus strongly on information published or updated within the past 24 hours.',
  week: 'Focus strongly on information published or updated within the past 7 days.',
  month: 'Focus strongly on information published or updated within the past 30 days.',
  year: 'Focus strongly on information published or updated within the past 12 months.',
};

const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_CACHE_MAX_ENTRIES = 40;
const searchResultCache = new Map<string, { value: WebSearchResponse; expiresAt: number }>();

function buildSearchCacheKey(
  query: string,
  scope: SearchScope,
  timeRange: SearchTimeRange,
  language: SummaryLanguage,
): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ q: query.toLowerCase(), scope, timeRange, language }))
    .digest('hex');
}

const defaultGroundedSearchFn: GroundedSearchFn = async (
  model,
  systemPrompt,
  userPrompt,
  config,
) => {
  const ai = getGeminiClient(config.geminiApiKey);
  let response: GenerateContentResponse;
  try {
    response = await ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        safetySettings: DEFAULT_GEMINI_SAFETY_SETTINGS,
        tools: [{ googleSearch: {} }],
      },
    });
  } catch (err) {
    if (!isSafetySettingsUnsupportedError(err)) {
      throw err;
    }
    response = await ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        tools: [{ googleSearch: {} }],
      },
    });
  }

  const candidate = response.candidates?.[0] as
    | {
        groundingMetadata?: {
          groundingChunks?: GroundingChunkLike[];
          groundingSupports?: GroundingSupportLike[];
          webSearchQueries?: string[];
        };
      }
    | undefined;

  const meta = candidate?.groundingMetadata;
  const safeText = extractGeminiResponseTextOrThrow(response);
  return {
    text: (safeText ?? '').trim(),
    chunks: Array.isArray(meta?.groundingChunks) ? meta.groundingChunks : [],
    supports: Array.isArray(meta?.groundingSupports) ? meta.groundingSupports : [],
    webSearchQueries: Array.isArray(meta?.webSearchQueries)
      ? meta.webSearchQueries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
      : [],
  };
};

function cleanString(value: unknown, maxLen: number = 400): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function tryParseSearchJson(rawText: string): RawSearchPayload | null {
  if (!rawText) return null;
  try {
    const slice = extractJsonObject(rawText);
    const parsed = JSON.parse(slice);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as RawSearchPayload;
    }
  } catch {
    // Grounded responses may return natural prose instead of JSON; handle gracefully
  }
  return null;
}

function sanitizePlainOverview(rawText: string): string {
  return stripCodeFences(rawText)
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 2200);
}

function stripHtmlSnippet(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

function getCutoffUnixSeconds(timeRange: SearchTimeRange): number | null {
  const nowSec = Math.floor(Date.now() / 1000);
  if (timeRange === 'day') return nowSec - 86_400;
  if (timeRange === 'week') return nowSec - 7 * 86_400;
  if (timeRange === 'month') return nowSec - 30 * 86_400;
  if (timeRange === 'year') return nowSec - 365 * 86_400;
  return null;
}

export async function fetchPublicWebSearchFallback(params: {
  query: string;
  scope: SearchScope;
  timeRange: SearchTimeRange;
  startedAt: number;
  fetchFn?: typeof fetch;
}): Promise<WebSearchResponse | null> {
  const { query, scope, timeRange, startedAt } = params;
  const doFetch = params.fetchFn ?? fetch;
  const encoded = encodeURIComponent(query);
  const cutoffSec = getCutoffUnixSeconds(timeRange);
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'Threadwise/1.0 (+https://github.com/MatrixZeuS/Threadverse)',
  };

  type CandidateItem = {
    title: string;
    url: string;
    domain: string;
    snippet: string;
    publishedHint?: string;
    isDiscussion: boolean;
    bucket: 'wiki' | 'hn' | 'reddit';
  };

  const fetchWiki = async (): Promise<CandidateItem[]> => {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encoded}&srlimit=4&utf8=1&format=json`;
    const res = await doFetch(url, { headers, signal: AbortSignal.timeout(6_000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        search?: Array<{
          title?: string;
          snippet?: string;
          timestamp?: string;
        }>;
      };
    };
    const rows = data.query?.search ?? [];
    const out: CandidateItem[] = [];
    for (const row of rows) {
      const title = cleanString(row.title, 180);
      if (!title) continue;
      const articleUrl = safeHttpUrl(
        `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
      );
      if (!articleUrl) continue;
      const snippet = stripHtmlSnippet(row.snippet ?? '');
      const publishedHint =
        typeof row.timestamp === 'string' ? row.timestamp.slice(0, 10) : undefined;
      out.push({
        title: `${title} — Wikipedia`,
        url: articleUrl,
        domain: 'en.wikipedia.org',
        snippet: snippet || `Encyclopedia overview and references for ${title}.`,
        publishedHint,
        isDiscussion: false,
        bucket: 'wiki',
      });
    }
    return out;
  };

  const fetchHn = async (): Promise<CandidateItem[]> => {
    const filterParam = cutoffSec ? `&numericFilters=created_at_i>${cutoffSec}` : '';
    const endpoint =
      timeRange === 'day' || timeRange === 'week'
        ? `https://hn.algolia.com/api/v1/search_by_date?query=${encoded}&tags=story&hitsPerPage=6${filterParam}`
        : `https://hn.algolia.com/api/v1/search?query=${encoded}&tags=story&hitsPerPage=6${filterParam}`;
    const res = await doFetch(endpoint, { headers, signal: AbortSignal.timeout(6_000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      hits?: Array<{
        objectID?: string;
        title?: string;
        url?: string | null;
        points?: number | null;
        num_comments?: number | null;
        created_at?: string;
        story_text?: string | null;
      }>;
    };
    const out: CandidateItem[] = [];
    for (const hit of data.hits ?? []) {
      const title = cleanString(hit.title, 180);
      const id = typeof hit.objectID === 'string' ? hit.objectID.trim() : '';
      if (!title || !id) continue;
      const hnThreadUrl = safeHttpUrl(`https://news.ycombinator.com/item?id=${encodeURIComponent(id)}`);
      const externalUrl = safeHttpUrl(hit.url);
      const targetUrl = scope === 'discussions' ? hnThreadUrl ?? externalUrl : externalUrl ?? hnThreadUrl;
      if (!targetUrl) continue;
      const pts = typeof hit.points === 'number' ? hit.points : 0;
      const comments = typeof hit.num_comments === 'number' ? hit.num_comments : 0;
      const bodyPreview = hit.story_text ? stripHtmlSnippet(hit.story_text) : '';
      const metaSummary = `Hacker News discussion · ${pts} points · ${comments} comments.`;
      const domain = formatDisplayDomain(targetUrl);
      out.push({
        title,
        url: targetUrl,
        domain,
        snippet: bodyPreview ? `${bodyPreview} (${metaSummary})` : metaSummary,
        publishedHint: typeof hit.created_at === 'string' ? hit.created_at.slice(0, 10) : undefined,
        isDiscussion: isDiscussionDomain(targetUrl) || targetUrl.includes('news.ycombinator.com'),
        bucket: 'hn',
      });
    }
    return out;
  };

  const fetchReddit = async (): Promise<CandidateItem[]> => {
    const tParam = timeRange === 'any' ? 'all' : timeRange;
    const url = `https://www.reddit.com/search.json?q=${encoded}&limit=5&sort=relevance&t=${tParam}&raw_json=1`;
    const res = await doFetch(url, { headers, signal: AbortSignal.timeout(6_000) });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: {
        children?: Array<{
          data?: {
            title?: string;
            permalink?: string;
            subreddit_name_prefixed?: string;
            selftext?: string;
            score?: number;
            num_comments?: number;
            created_utc?: number;
          };
        }>;
      };
    };
    const out: CandidateItem[] = [];
    for (const child of data.data?.children ?? []) {
      const post = child.data;
      if (!post) continue;
      const title = cleanString(post.title, 180);
      const permalink = typeof post.permalink === 'string' ? post.permalink : '';
      if (!title || !permalink.startsWith('/r/')) continue;
      const postUrl = safeHttpUrl(`https://www.reddit.com${permalink}`);
      if (!postUrl) continue;
      const sub = cleanString(post.subreddit_name_prefixed, 60) || 'Reddit';
      const score = typeof post.score === 'number' ? post.score : 0;
      const comments = typeof post.num_comments === 'number' ? post.num_comments : 0;
      const preview = cleanString(post.selftext, 200);
      const created =
        typeof post.created_utc === 'number'
          ? new Date(post.created_utc * 1000).toISOString().slice(0, 10)
          : undefined;
      out.push({
        title,
        url: postUrl,
        domain: 'reddit.com',
        snippet: preview
          ? `${preview} — ${sub} · ${score} upvotes · ${comments} comments.`
          : `${sub} community thread · ${score} upvotes · ${comments} comments.`,
        publishedHint: created,
        isDiscussion: true,
        bucket: 'reddit',
      });
    }
    return out;
  };

  const [wikiSettled, hnSettled, redditSettled] = await Promise.allSettled([
    fetchWiki(),
    fetchHn(),
    fetchReddit(),
  ]);

  const wiki = wikiSettled.status === 'fulfilled' ? wikiSettled.value : [];
  const hn = hnSettled.status === 'fulfilled' ? hnSettled.value : [];
  const reddit = redditSettled.status === 'fulfilled' ? redditSettled.value : [];

  const ordered: CandidateItem[] =
    scope === 'discussions'
      ? [...reddit, ...hn, ...wiki]
      : scope === 'tech'
        ? [...hn, ...wiki, ...reddit]
        : [...wiki.slice(0, 2), ...reddit.slice(0, 3), ...hn, ...wiki.slice(2), ...reddit.slice(3)];

  const seen = new Set<string>();
  const results: WebSearchResult[] = [];
  const sources: GroundedSource[] = [];

  for (const item of ordered) {
    if (results.length >= 10) break;
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    const sourceId = sources.length + 1;
    sources.push({
      id: sourceId,
      title: item.title,
      url: item.url,
      domain: item.domain,
      isDirect: true,
    });
    results.push({
      id: `res-${sourceId}`,
      title: item.title,
      url: item.url,
      googleUrl: buildGoogleSearchUrl(`${item.title} ${item.domain}`),
      domain: item.domain,
      displayPath: formatDisplayPath(item.url, item.domain),
      snippet: item.snippet,
      publishedHint: item.publishedHint,
      isDirect: true,
      isDiscussion: item.isDiscussion,
      sourceIndex: sourceId,
    });
  }

  if (results.length === 0) {
    return null;
  }

  const topWiki = wiki[0];
  const discussionCount = results.filter((r) => r.isDiscussion).length;
  const overview = topWiki
    ? `${topWiki.snippet} Found ${results.length} verified direct pages for "${query}" (${discussionCount} community discussions). AI synthesis timed out upstream, so live web index results are shown directly.`
    : `Found ${results.length} verified direct pages for "${query}" across live community and reference indexes. AI synthesis timed out upstream; open any source directly or click "Summarize thread" to analyze a discussion.`;

  const keyFacts = results.slice(0, 4).map((r) => `${r.title} (${r.domain})`);

  return {
    query,
    scope,
    timeRange,
    overview,
    keyFacts,
    results,
    sources,
    peopleAlsoAsk: [],
    relatedQueries: [
      `${query} reddit`,
      `${query} reviews`,
      `${query} pros and cons`,
      `${query} alternatives`,
      `${query} guide`,
    ],
    searchQueriesUsed: [query],
    googleSearchUrl: buildGoogleSearchUrl(query),
    provider: 'Web Index',
    grounded: true,
    durationMs: Math.max(1, Date.now() - startedAt),
  };
}

export interface TavilySearchItem {
  title: string;
  url: string;
  snippet: string;
  content: string;
  domain: string;
  displayPath: string;
  publishedHint?: string;
  isDiscussion: boolean;
}

export interface TavilySearchRawResult {
  items: TavilySearchItem[];
  answer?: string;
  searchQueryUsed: string;
}

export type TavilySearchFn = (params: {
  query: string;
  scope: SearchScope;
  timeRange: SearchTimeRange;
  config: ServerAiConfig;
}) => Promise<TavilySearchRawResult>;

function mapTimeRangeToTavily(
  timeRange: SearchTimeRange,
): 'day' | 'week' | 'month' | 'year' | undefined {
  if (timeRange === 'day') return 'day';
  if (timeRange === 'week') return 'week';
  if (timeRange === 'month') return 'month';
  if (timeRange === 'year') return 'year';
  return undefined;
}

function isTavilyMonthlyLimitResponse(status: number, bodyText: string): boolean {
  if (status === 432 || status === 433) return true;
  return /plan'?s?\s+set\s+usage\s+limit|monthly\s+(?:usage\s+|credit\s+)?limit|out\s+of\s+credits|exceeds?\s+your\s+plan|credit\s+limit|usage\s+limit\s+exceeded/i.test(
    bodyText,
  );
}

function buildSnippetFromContent(content: string, domain: string): string {
  const collapsed = content.replace(/\s+/g, ' ').trim();
  if (!collapsed) return `View discussion and details on ${domain}.`;
  if (collapsed.length <= 260) return collapsed;
  const sliced = collapsed.slice(0, 257);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 160 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}…`;
}

function extractPublishedHintFromTavily(rawDate: unknown): string | undefined {
  if (typeof rawDate !== 'string') return undefined;
  const trimmed = rawDate.trim();
  const iso = trimmed.match(/^\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return undefined;
}

export async function fetchTavilySearch(
  params: {
    query: string;
    scope: SearchScope;
    timeRange: SearchTimeRange;
    config: ServerAiConfig;
  },
  fetchFn: typeof fetch = fetch,
): Promise<TavilySearchRawResult> {
  const apiKey = (params.config.tavilyApiKey || '').trim();
  if (!apiKey) {
    throw new AiServiceError('Tavily API key is not configured.', {
      statusCode: 503,
      isFallbackEligible: true,
    });
  }

  const timeRangeVal = mapTimeRangeToTavily(params.timeRange);
  const requestBody: Record<string, unknown> = {
    query: params.query,
    search_depth: 'basic',
    max_results: 5,
    include_answer: false,
    include_raw_content: false,
  };

  if (params.scope === 'discussions') {
    requestBody.include_domains = ['reddit.com'];
  }
  if (params.scope === 'news') {
    requestBody.topic = 'news';
  }
  if (timeRangeVal) {
    requestBody.time_range = timeRangeVal;
  }

  let res: Response;
  try {
    res = await fetchFn(TAVILY_SEARCH_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    throw new AiServiceError(
      `Tavily search network error: ${err instanceof Error ? err.message : String(err)}`,
      { statusCode: 503, isFallbackEligible: true },
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (isTavilyMonthlyLimitResponse(res.status, errText)) {
      throw new AiServiceError(SEARCH_MONTHLY_LIMIT_MESSAGE, {
        statusCode: 429,
        isFallbackEligible: false,
        isRateLimit: true,
        isMonthlyLimit: true,
        code: 'SEARCH_MONTHLY_LIMIT',
      });
    }
    throw new AiServiceError(
      `Tavily search HTTP ${res.status}: ${errText.slice(0, 200)}`,
      {
        statusCode: res.status === 429 ? 429 : 503,
        isFallbackEligible: true,
        isRateLimit: res.status === 429,
      },
    );
  }

  const data = (await res.json()) as {
    answer?: unknown;
    results?: Array<{
      title?: unknown;
      url?: unknown;
      content?: unknown;
      published_date?: unknown;
    }>;
  };

  const seen = new Set<string>();
  const items: TavilySearchItem[] = [];
  for (const row of data.results ?? []) {
    if (items.length >= 5) break;
    const safe = safeHttpUrl(typeof row.url === 'string' ? row.url : '');
    if (!safe || seen.has(safe)) continue;
    seen.add(safe);
    const title = cleanString(row.title, 180);
    if (!title) continue;
    const domain = formatDisplayDomain(safe);
    const rawContent = typeof row.content === 'string' ? row.content.trim().slice(0, 4000) : '';
    const snippet = buildSnippetFromContent(rawContent, domain);
    items.push({
      title,
      url: safe,
      snippet,
      content: rawContent || snippet,
      domain,
      displayPath: formatDisplayPath(safe, domain),
      publishedHint: extractPublishedHintFromTavily(row.published_date),
      isDiscussion: isDiscussionDomain(`${domain} ${safe} ${title}`),
    });
  }

  return {
    items,
    answer: cleanString(data.answer, 1600) || undefined,
    searchQueryUsed: params.query,
  };
}

export async function webSearchServer(params: {
  query: string;
  scope?: SearchScope;
  timeRange?: SearchTimeRange;
  language?: SummaryLanguage;
  config?: ServerAiConfig;
  tavilySearchFn?: TavilySearchFn;
  groundedSearchFn?: GroundedSearchFn;
  openrouterSearchFn?: OpenRouterSearchFn;
  nvidiaCaller?: NvidiaCallerFn;
  publicFetchFn?: typeof fetch;
}): Promise<WebSearchResponse> {
  const startedAt = Date.now();
  const query = params.query.trim().slice(0, 300);
  if (isExplicitMatureContent(query)) {
    throw new AiServiceError(MATURE_CONTENT_ERROR_MESSAGE, {
      statusCode: 422,
      isFallbackEligible: false,
      code: 'MATURE_CONTENT_BLOCKED',
    });
  }
  const scope: SearchScope = params.scope ?? 'all';
  const timeRange: SearchTimeRange = params.timeRange ?? 'any';
  const language: SummaryLanguage = params.language ?? 'English';
  const config = params.config ?? readServerAiConfig();

  const hasCustomMocks = Boolean(
    params.tavilySearchFn ||
      params.groundedSearchFn ||
      params.openrouterSearchFn ||
      params.nvidiaCaller,
  );
  const useCache = !hasCustomMocks;
  const cacheKey = useCache ? buildSearchCacheKey(query, scope, timeRange, language) : '';
  if (useCache) {
    const cached = searchResultCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      return { ...cached.value, durationMs: Math.max(1, Date.now() - startedAt) };
    }
    if (cached) {
      searchResultCache.delete(cacheKey);
    }
  }

  if (!hasAnySearchProvider(config) && !params.tavilySearchFn) {
    throw new AiServiceError(
      "This app isn't configured yet. The owner needs to set the API keys on the server.",
      { statusCode: 503 },
    );
  }

  const storeSearchCache = (payload: WebSearchResponse): WebSearchResponse => {
    if (useCache) {
      if (searchResultCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
        const oldest = searchResultCache.keys().next().value;
        if (oldest) searchResultCache.delete(oldest);
      }
      searchResultCache.set(cacheKey, {
        value: payload,
        expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      });
    }
    return payload;
  };

  const googleSearchUrlBase =
    scope === 'discussions'
      ? buildGoogleSearchUrl(`${query} site:reddit.com`)
      : buildGoogleSearchUrl(query);

  // ── 1. Primary: Tavily Web Search API (top 5 results: { title, url, snippet, content }) ─
  const useTavily = hasTavilySearchConfig(config) || Boolean(params.tavilySearchFn);
  let tavilyFailed = false;
  if (useTavily) {
    const runTavily = params.tavilySearchFn ?? ((p) => fetchTavilySearch(p));
    try {
      const tavilyRes = await runTavily({ query, scope, timeRange, config });
      const topItems = tavilyRes.items.slice(0, 5);
      if (topItems.length === 0) {
        return storeSearchCache({
          query,
          scope,
          timeRange,
          overview: '',
          keyFacts: [],
          results: [],
          sources: [],
          peopleAlsoAsk: [],
          relatedQueries: [],
          searchQueriesUsed: [tavilyRes.searchQueryUsed],
          googleSearchUrl: googleSearchUrlBase,
          provider: 'Tavily',
          grounded: true,
          durationMs: Math.max(1, Date.now() - startedAt),
        });
      }

      const sources: GroundedSource[] = topItems.map((item, idx) => ({
        id: idx + 1,
        title: item.title,
        url: item.url,
        domain: item.domain,
        isDirect: true,
      }));
      const results: WebSearchResult[] = topItems.map((item, idx) => ({
        id: `tv-${idx + 1}`,
        title: item.title,
        url: item.url,
        snippet: item.snippet,
        content: item.content,
        googleUrl: buildGoogleSearchUrl(`${item.title} ${item.domain}`),
        domain: item.domain,
        displayPath: item.displayPath,
        publishedHint: item.publishedHint,
        isDirect: true,
        isDiscussion: item.isDiscussion,
        sourceIndex: idx + 1,
      }));

      // Return direct Tavily results immediately using verified snippets (avoids
      // extra latency, wasted LLM quota, and fallback timeout errors on search).
      const topSnippets = topItems
        .slice(0, 2)
        .map((it) => it.snippet)
        .filter(Boolean)
        .join(' ');
      const overview =
        tavilyRes.answer ||
        topSnippets ||
        `Found ${results.length} verified direct web results for "${query}".`;
      const keyFacts = results.slice(0, 4).map((r) => `${r.title} (${r.domain})`);
      const peopleAlsoAsk: PeopleAlsoAskItem[] = [];
      const relatedQueries = [
        `${query} reddit`,
        `${query} reviews`,
        `${query} pros and cons`,
        `${query} alternatives`,
        `${query} guide`,
      ];

      return storeSearchCache({
        query,
        scope,
        timeRange,
        overview,
        keyFacts,
        results,
        sources,
        peopleAlsoAsk,
        relatedQueries,
        searchQueriesUsed: [tavilyRes.searchQueryUsed],
        googleSearchUrl: googleSearchUrlBase,
        provider: 'Tavily',
        grounded: true,
        durationMs: Math.max(1, Date.now() - startedAt),
      });
    } catch (tavilyErr) {
      if (tavilyErr instanceof AiServiceError && tavilyErr.isMonthlyLimit) {
        throw tavilyErr;
      }
      tavilyFailed = true;
      console.warn(
        '[Threadwise] Tavily search failed, trying fallback providers:',
        tavilyErr instanceof Error ? tavilyErr.message : String(tavilyErr),
      );
    }
  }

  const timeNote = TIME_INSTRUCTIONS[timeRange];
  const scopeNote = SCOPE_INSTRUCTIONS[scope];

  const systemPrompt = `You are a precision web search engine synthesizing real search results for the user.
${scopeNote}
${timeNote}
Write all descriptive text in ${language}. Keep JSON keys in English.
Never fabricate or guess fake URLs. Only include an exact URL if it came directly from the search results; otherwise leave "url" as an empty string "".
Respond with a single JSON object (no markdown fences, no commentary outside JSON):
{
  "overview": "A crisp, neutral, factual 2-4 sentence direct answer synthesizing the top web findings.",
  "key_facts": ["3 to 5 short, scannable factual takeaways"],
  "results": [
    {
      "title": "Exact or accurate page/thread headline",
      "url": "Exact URL from search results or empty string",
      "display_source": "Site or domain name, e.g. reddit.com or wikipedia.org",
      "snippet": "Clear 1-2 sentence summary of what this specific page says",
      "published_hint": "Optional short date/recency string like 'Mar 2026' or ''"
    }
  ],
  "people_also_ask": [
    { "question": "Natural follow-up question?", "answer": "Concise 1-2 sentence direct answer." }
  ],
  "related_queries": ["5 to 6 concise related search queries"]
}
Return 6 to 8 high-signal items in "results" whenever available.`;

  const scopeQueryHint =
    scope === 'discussions'
      ? `${query} (focus on Reddit, Hacker News, forums, and community threads)`
      : scope === 'news'
        ? `${query} (latest news and announcements)`
        : scope === 'tech'
          ? `${query} (documentation, benchmarks, GitHub, engineering guides)`
          : scope === 'shopping'
            ? `${query} (reviews, comparisons, prices, pros and cons)`
            : query;

  const userPrompt = `Search query: ${scopeQueryHint}${timeNote ? `\nTime filter: ${timeRange}` : ''}`;

  let rawText = '';
  let rawChunks: GroundingChunkLike[] = [];
  let rawSupports: GroundingSupportLike[] = [];
  let searchQueriesUsed: string[] = [];
  let provider: ActualProvider = 'Gemini';
  let grounded = false;

  const groundedFn = params.groundedSearchFn ?? defaultGroundedSearchFn;
  const hasGemini = (config.geminiApiKey || '').length > 0;
  const hasOpenRouter =
    (config.openrouterApiKey || '').length > 0 || Boolean(params.openrouterSearchFn);
  const hasNvidia = (config.nvidiaApiKey || '').length > 0;

  let geminiError: unknown = null;
  if (hasGemini) {
    const primaryModel = normalizeGeminiModel(config.geminiModel);
    try {
      const res = await groundedFn(primaryModel, systemPrompt, userPrompt, config);
      rawText = res.text;
      rawChunks = res.chunks;
      rawSupports = res.supports;
      searchQueriesUsed = res.webSearchQueries;
      provider = 'Gemini';
      grounded = rawChunks.length > 0 || searchQueriesUsed.length > 0;
    } catch (err) {
      if (err instanceof AiServiceError && !err.isFallbackEligible) {
        throw err;
      }
      const status = classifyStatusFromError(err);
      const msg = err instanceof Error ? err.message : String(err);
      if (isModelNotFoundError(status, msg) && primaryModel !== DEFAULT_GEMINI_MODEL) {
        try {
          const retry = await groundedFn(DEFAULT_GEMINI_MODEL, systemPrompt, userPrompt, config);
          rawText = retry.text;
          rawChunks = retry.chunks;
          rawSupports = retry.supports;
          searchQueriesUsed = retry.webSearchQueries;
          provider = 'Gemini';
          grounded = rawChunks.length > 0 || searchQueriesUsed.length > 0;
        } catch (retryErr) {
          if (retryErr instanceof AiServiceError && !retryErr.isFallbackEligible) {
            throw retryErr;
          }
          geminiError = retryErr;
        }
      } else {
        geminiError = err;
      }
    }
  }

  let hasResult = rawText.length > 0 || rawChunks.length > 0;

  // ── 3. OpenRouter API fallback (with live web plugin & url_citation grounding) ──
  let openrouterFailed = false;
  let lastOpenRouterErr = '';
  if (!hasResult && hasOpenRouter) {
    if (geminiError) {
      const gStatus = classifyStatusFromError(geminiError);
      const gMsg = geminiError instanceof Error ? geminiError.message : String(geminiError);
      console.warn(
        '[Threadwise] Gemini search failed, trying OpenRouter fallback:',
        gStatus ?? 'unknown',
        gMsg.slice(0, 240),
      );
    }
    const orSearchFn =
      params.openrouterSearchFn ??
      createOpenRouterSearchCaller(fetch, {
        timeoutMs: 22_000,
        maxTokens: 1700,
        enableWebPlugin: true,
        maxWebResults: 8,
      });
    try {
      const orRes = await orSearchFn(systemPrompt, userPrompt, config);
      rawText = orRes.text;
      rawChunks = orRes.chunks;
      rawSupports = orRes.supports;
      searchQueriesUsed = orRes.webSearchQueries;
      provider = 'OpenRouter';
      grounded = rawChunks.length > 0;
      hasResult = rawText.length > 0 || rawChunks.length > 0;
    } catch (orErr) {
      openrouterFailed = true;
      lastOpenRouterErr = orErr instanceof Error ? orErr.message : String(orErr);
      console.warn('[Threadwise] OpenRouter search attempt failed:', lastOpenRouterErr);
    }
  }

  if (!hasResult && geminiError && hasNvidia && !openrouterFailed) {
    const gStatus = classifyStatusFromError(geminiError);
    const gMsg = geminiError instanceof Error ? geminiError.message : String(geminiError);
    console.warn(
      '[Threadwise] Gemini search failed, trying NVIDIA fallback:',
      gStatus ?? 'unknown',
      gMsg.slice(0, 240),
    );
  }

  // ── 4. NVIDIA API fallback ────────────────────────────────────────────────
  let nvidiaFailed = false;
  let lastNvidiaErr = '';
  if (!hasResult && hasNvidia) {
    const nvCaller =
      params.nvidiaCaller ??
      createNvidiaCaller(fetch, {
        primaryTimeoutMs: 12_000,
        fallbackTimeoutMs: 14_000,
        tertiaryTimeoutMs: 12_000,
        singleModelTimeoutMs: 16_000,
        maxTokens: 1400,
      });
    try {
      rawText = await nvCaller(
        {
          systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
          jsonMode: true,
        },
        config,
      );
      provider = 'NVIDIA';
      grounded = false;
    } catch (nvErr) {
      nvidiaFailed = true;
      lastNvidiaErr = nvErr instanceof Error ? nvErr.message : String(nvErr);
      console.warn('[Threadwise] NVIDIA search attempt failed:', lastNvidiaErr);
    }
  }

  // Last-resort Gemini recovery: if live Google Search tool rejected (e.g. tool disabled on key)
  // and NVIDIA didn't succeed, synthesize structured overview + Google Search links via Gemini.
  if (
    !rawText &&
    rawChunks.length === 0 &&
    hasGemini &&
    !params.groundedSearchFn &&
    geminiError
  ) {
    const gStatus = classifyStatusFromError(geminiError);
    const gMsg = geminiError instanceof Error ? geminiError.message : String(geminiError);
    const isHardKeyOrQuotaFailure =
      gStatus === 401 ||
      gStatus === 429 ||
      /API_KEY_INVALID|invalid api key|api key not valid/i.test(gMsg) ||
      isQuotaOrTransientMessage(gMsg);
    if (!isHardKeyOrQuotaFailure) {
      try {
        rawText = await defaultGeminiCaller(
          {
            systemPrompt,
            messages: [{ role: 'user', content: userPrompt }],
            jsonMode: true,
          },
          config,
        );
        provider = 'Gemini';
        grounded = false;
      } catch {
        // Fall through to live public index fallback below
      }
    }
  }

  // Live public web index fallback (Wikipedia + Hacker News + Reddit) when AI providers fail
  if (
    !rawText &&
    rawChunks.length === 0 &&
    (params.publicFetchFn !== undefined || !hasCustomMocks)
  ) {
    try {
      const publicFallback = await fetchPublicWebSearchFallback({
        query,
        scope,
        timeRange,
        startedAt,
        fetchFn: params.publicFetchFn,
      });
      if (publicFallback) {
        return storeSearchCache(publicFallback);
      }
    } catch {
      // Ignore public index error and throw clean AiServiceError below
    }
  }

  if (!rawText && rawChunks.length === 0) {
    if (nvidiaFailed || openrouterFailed || tavilyFailed) {
      console.error(
        '[Threadwise] Search failed across all providers:',
        lastNvidiaErr || lastOpenRouterErr || 'Tavily unavailable',
      );
      throw new AiServiceError(SEARCH_NO_RESULTS_MESSAGE, { statusCode: 503 });
    }
    if (geminiError) {
      const status = classifyStatusFromError(geminiError);
      const msg = geminiError instanceof Error ? geminiError.message : String(geminiError);
      console.error('[Threadwise] Gemini search error:', status ?? 'unknown', msg);
      if (status === 429 || isQuotaOrTransientMessage(msg)) {
        throw new AiServiceError('Rate limit reached. Wait a minute and try again.', {
          statusCode: 429,
        });
      }
    }
    throw new AiServiceError(SEARCH_NO_RESULTS_MESSAGE, { statusCode: 503 });
  }

  // Build deduplicated verified sources from Google Search grounding chunks
  const sources: GroundedSource[] = [];
  const sourceIndexByChunkIdx = new Map<number, number>();
  const sourceByUrl = new Map<string, GroundedSource>();
  const chunkSnippetMap = new Map<number, string>();

  for (const sup of rawSupports) {
    const segText = cleanString(sup?.segment?.text, 260);
    if (!segText || !Array.isArray(sup?.groundingChunkIndices)) continue;
    for (const cIdx of sup.groundingChunkIndices) {
      if (typeof cIdx === 'number' && !chunkSnippetMap.has(cIdx)) {
        chunkSnippetMap.set(cIdx, segText);
      }
    }
  }

  rawChunks.forEach((chunk, idx) => {
    const safe = safeHttpUrl(chunk?.web?.uri);
    if (!safe) return;
    const existing = sourceByUrl.get(safe);
    if (existing) {
      sourceIndexByChunkIdx.set(idx, existing.id);
      return;
    }
    const rawTitle = cleanString(chunk?.web?.title, 180);
    const domain = formatDisplayDomain(safe, rawTitle || undefined);
    const source: GroundedSource = {
      id: sources.length + 1,
      title: rawTitle || domain,
      url: safe,
      domain,
      isDirect: true,
    };
    sources.push(source);
    sourceByUrl.set(safe, source);
    sourceIndexByChunkIdx.set(idx, source.id);
  });

  const parsed = tryParseSearchJson(rawText);

  const overview =
    cleanString(parsed?.overview, 2200) ||
    sanitizePlainOverview(rawText) ||
    `Showing web results and sources for "${query}".`;

  const keyFacts = Array.isArray(parsed?.key_facts)
    ? parsed.key_facts
        .map((item) => cleanString(item, 240))
        .filter(Boolean)
        .slice(0, 6)
    : [];

  const peopleAlsoAsk: PeopleAlsoAskItem[] = Array.isArray(parsed?.people_also_ask)
    ? parsed.people_also_ask
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          question: cleanString(item.question, 180),
          answer: cleanString(item.answer, 420),
        }))
        .filter((item) => item.question.length > 0 && item.answer.length > 0)
        .slice(0, 5)
    : [];

  const relatedSet = new Set<string>();
  const relatedQueries: string[] = [];
  const pushRelated = (candidate: unknown) => {
    const cleaned = cleanString(candidate, 100);
    if (!cleaned || cleaned.toLowerCase() === query.toLowerCase()) return;
    const key = cleaned.toLowerCase();
    if (relatedSet.has(key) || relatedQueries.length >= 6) return;
    relatedSet.add(key);
    relatedQueries.push(cleaned);
  };

  if (Array.isArray(parsed?.related_queries)) {
    parsed.related_queries.forEach(pushRelated);
  }
  searchQueriesUsed.forEach(pushRelated);

  // Merge parsed organic results with verified grounded URLs
  const usedSourceIds = new Set<number>();
  const seenResultKeys = new Set<string>();
  const results: WebSearchResult[] = [];

  const findMatchingSource = (
    rawUrl: string,
    displaySource: string,
    title: string,
  ): GroundedSource | null => {
    const safe = safeHttpUrl(rawUrl);
    if (safe && sourceByUrl.has(safe)) {
      return sourceByUrl.get(safe)!;
    }

    const sourceDomainHint = (
      safe ? formatDisplayDomain(safe) : displaySource.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0]
    )
      .toLowerCase()
      .trim();

    const titleWords = title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4);

    let best: GroundedSource | null = null;
    let bestScore = 0;

    for (const s of sources) {
      let score = 0;
      const sDom = s.domain.toLowerCase();
      const sTitle = s.title.toLowerCase();

      if (sourceDomainHint && (sDom === sourceDomainHint || sDom.includes(sourceDomainHint) || sourceDomainHint.includes(sDom))) {
        score += 4;
      }
      for (const word of titleWords) {
        if (sTitle.includes(word) || sDom.includes(word)) {
          score += 1;
        }
      }
      if (!usedSourceIds.has(s.id) && score > 0) {
        score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }

    return bestScore >= 3 ? best : null;
  };

  if (Array.isArray(parsed?.results)) {
    for (const rawItem of parsed.results) {
      if (!rawItem || typeof rawItem !== 'object') continue;
      const rec = rawItem as Record<string, unknown>;
      const title = cleanString(rec.title, 180);
      if (!title) continue;
      const rawUrl = cleanString(rec.url, 600);
      const displaySource = cleanString(rec.display_source, 100);
      const snippet = cleanString(rec.snippet, 340);
      const publishedHint = cleanString(rec.published_hint, 40) || undefined;

      const googleFallback = buildGoogleSearchUrl(
        displaySource ? `${title} ${displaySource}` : title,
      );

      const matched = findMatchingSource(rawUrl, displaySource, title);
      let finalUrl = googleFallback;
      let isDirect = false;
      let domain = displaySource
        ? displaySource.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0]
        : 'google.com';
      let displayPath = displaySource ? `${domain} › search on Google` : 'google.com › search';
      let sourceIndex: number | undefined;

      if (matched) {
        usedSourceIds.add(matched.id);
        finalUrl = matched.url;
        isDirect = true;
        domain = matched.domain;
        displayPath = formatDisplayPath(matched.url, displaySource || matched.domain);
        sourceIndex = matched.id;
      } else {
        const parsedDirect = safeHttpUrl(rawUrl);
        if (parsedDirect) {
          const parsedDomain = formatDisplayDomain(parsedDirect);
          const isPlaceholderHost =
            parsedDomain === 'example.com' || parsedDomain.endsWith('.example');
          const matchesAnyGroundedHost = sources.some(
            (s) => s.domain.toLowerCase() === parsedDomain.toLowerCase(),
          );
          if (!isPlaceholderHost && grounded && matchesAnyGroundedHost) {
            finalUrl = parsedDirect;
            isDirect = true;
            domain = parsedDomain;
            displayPath = formatDisplayPath(parsedDirect, parsedDomain);
          }
        }
      }

      const dedupeKey = isDirect ? finalUrl : title.toLowerCase();
      if (seenResultKeys.has(dedupeKey)) continue;
      seenResultKeys.add(dedupeKey);

      results.push({
        id: `res-${results.length + 1}`,
        title,
        url: finalUrl,
        googleUrl: googleFallback,
        domain,
        displayPath,
        snippet:
          snippet ||
          `View discussion and details for "${title}" on ${isDirect ? domain : 'Google Search'}.`,
        publishedHint,
        isDirect,
        isDiscussion: isDiscussionDomain(`${domain} ${finalUrl} ${title}`),
        sourceIndex,
      });
    }
  }

  // Ensure every single real grounded chunk appears as a clickable result
  for (const s of sources) {
    if (usedSourceIds.has(s.id) || seenResultKeys.has(s.url)) continue;
    seenResultKeys.add(s.url);

    let snippet = '';
    for (const [chunkIdx, sid] of sourceIndexByChunkIdx.entries()) {
      if (sid === s.id && chunkSnippetMap.has(chunkIdx)) {
        snippet = chunkSnippetMap.get(chunkIdx)!;
        break;
      }
    }

    const googleFallback = buildGoogleSearchUrl(
      s.title && s.title !== s.domain ? `${s.title} ${s.domain}` : `${query} site:${s.domain}`,
    );

    results.push({
      id: `src-${s.id}`,
      title: s.title === s.domain ? `${query} — ${s.domain}` : s.title,
      url: s.url,
      googleUrl: googleFallback,
      domain: s.domain,
      displayPath: formatDisplayPath(s.url, s.domain),
      snippet: snippet || `Grounded web source from ${s.domain} matching "${query}".`,
      isDirect: true,
      isDiscussion: isDiscussionDomain(`${s.domain} ${s.url}`),
      sourceIndex: s.id,
    });
  }

  // Sort direct verified grounded sources ahead of Google Search fallbacks while preserving order within groups
  results.sort((a, b) => Number(b.isDirect) - Number(a.isDirect));

  const googleSearchUrl =
    scope === 'discussions'
      ? buildGoogleSearchUrl(`${query} (site:reddit.com OR site:news.ycombinator.com)`)
      : buildGoogleSearchUrl(query);

  const responsePayload: WebSearchResponse = {
    query,
    scope,
    timeRange,
    overview,
    keyFacts,
    results: results.slice(0, 12),
    sources,
    peopleAlsoAsk,
    relatedQueries,
    searchQueriesUsed,
    googleSearchUrl,
    provider,
    grounded,
    durationMs: Math.max(1, Date.now() - startedAt),
  };

  if (useCache) {
    if (searchResultCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
      const oldest = searchResultCache.keys().next().value;
      if (oldest) searchResultCache.delete(oldest);
    }
    searchResultCache.set(cacheKey, {
      value: responsePayload,
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    });
  }

  return responsePayload;
}
