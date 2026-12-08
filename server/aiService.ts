import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type {
  ActualProvider,
  ChatMessage,
  FollowUpTurn,
  SummaryLanguage,
  SummaryOptions,
  ThreadSummary,
} from '../src/types/thread.ts';
import {
  buildSummarySystemPrompt,
  finalizeSummary,
  parseRawSummaryJson,
} from '../src/utils/threadParser.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_NVIDIA_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
export const DEFAULT_NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';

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

export function normalizeGeminiModel(rawModel?: string): string {
  const trimmed = (rawModel || '').trim().replace(/^models\//i, '');
  if (!trimmed || DEPRECATED_GEMINI_MODELS.has(trimmed.toLowerCase())) {
    return DEFAULT_GEMINI_MODEL;
  }
  return trimmed;
}

export function normalizeNvidiaModel(rawModel?: string): string {
  const trimmed = (rawModel || '').trim();
  if (!trimmed || DEPRECATED_NVIDIA_MODELS.has(trimmed.toLowerCase())) {
    return DEFAULT_NVIDIA_MODEL;
  }
  return trimmed;
}

export function normalizeNvidiaBaseUrl(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return DEFAULT_NVIDIA_BASE_URL;
  }
  const withoutEndpoint = trimmed.replace(/\/chat\/completions$/i, '');
  try {
    const parsed = new URL(withoutEndpoint);
    if (
      parsed.hostname.toLowerCase() === 'integrate.api.nvidia.com' &&
      (parsed.pathname === '' || parsed.pathname === '/')
    ) {
      parsed.pathname = '/v1';
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // Keep non-URL override as-is for custom proxies
  }
  return withoutEndpoint;
}

export interface ServerAiConfig {
  geminiApiKey: string;
  geminiModel: string;
  nvidiaApiKey: string;
  nvidiaModel: string;
  nvidiaBaseUrl: string;
}

export function readServerAiConfig(env: NodeJS.ProcessEnv = process.env): ServerAiConfig {
  return {
    geminiApiKey: (env.GEMINI_API_KEY || '').trim(),
    geminiModel: normalizeGeminiModel(env.GEMINI_MODEL),
    nvidiaApiKey: (env.NVIDIA_API_KEY || '').trim(),
    nvidiaModel: normalizeNvidiaModel(env.NVIDIA_MODEL),
    nvidiaBaseUrl: normalizeNvidiaBaseUrl(env.NVIDIA_BASE_URL),
  };
}

export class AiServiceError extends Error {
  readonly statusCode: number;
  readonly isFallbackEligible: boolean;
  readonly isRateLimit: boolean;

  constructor(
    message: string,
    opts: {
      statusCode: number;
      isFallbackEligible?: boolean;
      isRateLimit?: boolean;
    },
  ) {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = opts.statusCode;
    this.isFallbackEligible = Boolean(opts.isFallbackEligible);
    this.isRateLimit = Boolean(opts.isRateLimit);
  }
}

export interface ServerCallParams {
  systemPrompt: string;
  messages: ChatMessage[];
  jsonMode?: boolean;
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
  return /thinkingConfig|thinking_budget|thinkingBudget|thinking is not supported/i.test(msg);
}

const defaultGeminiGenerateFn: GeminiGenerateFn = async (model, params, config) => {
  const ai = getGeminiClient(config.geminiApiKey);
  const contents = params.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  try {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: params.systemPrompt,
        thinkingConfig: { thinkingBudget: 0 },
        ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    });
    return response.text;
  } catch (err) {
    if (!isThinkingConfigUnsupportedError(err)) {
      throw err;
    }
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction: params.systemPrompt,
        ...(params.jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    });
    return response.text;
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

      if (isModelNotFoundError(status, rawMsg) && primaryModel !== DEFAULT_GEMINI_MODEL) {
        try {
          return await runWithModel(DEFAULT_GEMINI_MODEL);
        } catch (retryErr) {
          if (retryErr instanceof AiServiceError) throw retryErr;
          status = classifyStatusFromError(retryErr);
          rawMsg = retryErr instanceof Error ? retryErr.message : String(retryErr);
        }
      }

      console.error('[Threadwise] Gemini provider error:', status ?? 'unknown', rawMsg);

      if (status === 429 || isQuotaOrTransientMessage(rawMsg)) {
        throw new AiServiceError('Rate limit reached. Wait a minute and try again.', {
          statusCode: 429,
          isFallbackEligible: true,
          isRateLimit: true,
        });
      }
      if (status === 503 || (status !== undefined && status >= 500)) {
        throw new AiServiceError(
          'Both providers are unavailable right now. Wait a minute and try again.',
          {
            statusCode: 503,
            isFallbackEligible: true,
          },
        );
      }
      throw new AiServiceError(
        'Both providers are unavailable right now. Wait a minute and try again.',
        {
          statusCode: 502,
          isFallbackEligible: true,
        },
      );
    }
  };
}

const defaultGeminiCaller = createGeminiCaller();

export function createNvidiaCaller(fetchFn: typeof fetch = fetch): NvidiaCallerFn {
  return async (params, config) => {
    const baseUrl = normalizeNvidiaBaseUrl(config.nvidiaBaseUrl);
    const endpoint = `${baseUrl}/chat/completions`;
    const systemPrompt = params.jsonMode
      ? `${params.systemPrompt}\n\nReturn ONLY the JSON object. No markdown, no code fences, no commentary.`
      : params.systemPrompt;

    const sendRequest = async (model: string): Promise<Response> => {
      try {
        return await fetchFn(endpoint, {
          method: 'POST',
          signal: AbortSignal.timeout(30_000),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.nvidiaApiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              ...params.messages.map((m) => ({
                role: m.role,
                content: m.content,
              })),
            ],
            temperature: 0.2,
            max_tokens: 2000,
          }),
        });
      } catch (err) {
        console.error(
          '[Threadwise] NVIDIA network error:',
          err instanceof Error ? err.message : String(err),
        );
        throw new AiServiceError(
          'Both providers are unavailable right now. Wait a minute and try again.',
          {
            statusCode: 503,
            isFallbackEligible: true,
          },
        );
      }
    };

    const primaryModel = normalizeNvidiaModel(config.nvidiaModel);
    let response = await sendRequest(primaryModel);

    if (
      (response.status === 404 || response.status === 410) &&
      primaryModel !== DEFAULT_NVIDIA_MODEL
    ) {
      response = await sendRequest(DEFAULT_NVIDIA_MODEL);
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.error('[Threadwise] NVIDIA HTTP error:', response.status, errText.slice(0, 300));
      if (response.status === 429 || isQuotaOrTransientMessage(errText)) {
        throw new AiServiceError('Rate limit reached. Wait a minute and try again.', {
          statusCode: 429,
          isFallbackEligible: true,
          isRateLimit: true,
        });
      }
      if (response.status === 503 || response.status >= 500) {
        throw new AiServiceError(
          'Both providers are unavailable right now. Wait a minute and try again.',
          {
            statusCode: 503,
            isFallbackEligible: true,
          },
        );
      }
      throw new AiServiceError(
        'Both providers are unavailable right now. Wait a minute and try again.',
        {
          statusCode: 502,
          isFallbackEligible: true,
        },
      );
    }

    let data: {
      choices?: Array<{
        message?: {
          content?: string;
        };
      }>;
    };
    try {
      data = (await response.json()) as typeof data;
    } catch {
      throw new AiServiceError('The summary came back malformed. Try again.', {
        statusCode: 502,
        isFallbackEligible: true,
      });
    }

    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) {
      throw new AiServiceError('The summary came back malformed. Try again.', {
        statusCode: 502,
        isFallbackEligible: true,
      });
    }
    return text;
  };
}

export function createServerModelCaller(deps?: {
  config?: ServerAiConfig;
  geminiCaller?: GeminiCallerFn;
  nvidiaCaller?: NvidiaCallerFn;
  autoPrimary?: ActualProvider;
}): (params: ServerCallParams) => Promise<ServerCallResult> {
  const config = deps?.config ?? readServerAiConfig();
  const geminiCaller = deps?.geminiCaller ?? defaultGeminiCaller;
  const nvidiaCaller = deps?.nvidiaCaller ?? createNvidiaCaller();

  const hasGemini = config.geminiApiKey.length > 0;
  const hasNvidia = config.nvidiaApiKey.length > 0;

  const invokeProvider = async (
    provider: ActualProvider,
    params: ServerCallParams,
  ): Promise<ServerCallResult> => {
    if (provider === 'Gemini') {
      const text = await geminiCaller(params, config);
      return { text, provider: 'Gemini' };
    }
    const text = await nvidiaCaller(params, config);
    return { text, provider: 'NVIDIA' };
  };

  return async function callModel(params: ServerCallParams): Promise<ServerCallResult> {
    if (!hasGemini && !hasNvidia) {
      throw new AiServiceError(
        "This app isn't configured yet. The owner needs to set the API keys on the server.",
        { statusCode: 503 },
      );
    }

    const primary: ActualProvider =
      deps?.autoPrimary ?? (hasGemini ? 'Gemini' : 'NVIDIA');
    const secondary: ActualProvider = primary === 'Gemini' ? 'NVIDIA' : 'Gemini';
    const hasSecondary = secondary === 'Gemini' ? hasGemini : hasNvidia;

    try {
      return await invokeProvider(primary, params);
    } catch (primaryErr) {
      if (!hasSecondary) {
        if (primaryErr instanceof AiServiceError) {
          if (primaryErr.isRateLimit) {
            throw new AiServiceError(
              'Rate limit reached. Wait a minute and try again.',
              { statusCode: 429 },
            );
          }
          throw primaryErr;
        }
        throw new AiServiceError(
          'Both providers are unavailable right now. Wait a minute and try again.',
          { statusCode: 503 },
        );
      }

      const eligible =
        primaryErr instanceof AiServiceError ? primaryErr.isFallbackEligible : true;
      if (!eligible) {
        throw primaryErr;
      }

      try {
        return await invokeProvider(secondary, params);
      } catch (secondaryErr) {
        console.error(
          '[Threadwise] Secondary provider failed:',
          secondaryErr instanceof Error ? secondaryErr.message : String(secondaryErr),
        );
        throw new AiServiceError(
          'Both providers are unavailable right now. Wait a minute and try again.',
          { statusCode: 503 },
        );
      }
    }
  };
}

const SUMMARY_CACHE_TTL_MS = 5 * 60 * 1000;
const SUMMARY_CACHE_MAX_ENTRIES = 40;
const summaryResultCache = new Map<
  string,
  { value: { summary: ThreadSummary; provider: ActualProvider }; expiresAt: number }
>();

function buildSummaryCacheKey(sourceText: string, options: SummaryOptions): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ sourceText, options }))
    .digest('hex');
}

export async function summarizeThreadServer(params: {
  sourceText: string;
  options: SummaryOptions;
  config?: ServerAiConfig;
  geminiCaller?: GeminiCallerFn;
  nvidiaCaller?: NvidiaCallerFn;
}): Promise<{ summary: ThreadSummary; provider: ActualProvider }> {
  const useCache = !params.geminiCaller && !params.nvidiaCaller;
  const cacheKey = useCache ? buildSummaryCacheKey(params.sourceText, params.options) : '';

  if (useCache) {
    const cached = summaryResultCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      return cached.value;
    }
    if (cached) {
      summaryResultCache.delete(cacheKey);
    }
  }

  const callModel = createServerModelCaller({
    config: params.config,
    geminiCaller: params.geminiCaller,
    nvidiaCaller: params.nvidiaCaller,
  });

  const systemPrompt = buildSummarySystemPrompt(params.options);
  const baseMessages: ChatMessage[] = [
    {
      role: 'user',
      content: `Here is the discussion thread text:\n\n${params.sourceText}`,
    },
  ];

  const storeResult = (res: { summary: ThreadSummary; provider: ActualProvider }) => {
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
  });

  try {
    const raw = parseRawSummaryJson(first.text);
    return storeResult({
      summary: finalizeSummary(raw, params.sourceText),
      provider: first.provider,
    });
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'MALFORMED_JSON') {
      throw err;
    }
  }

  const retry = await callModel({
    systemPrompt,
    messages: [
      ...baseMessages,
      { role: 'assistant', content: first.text },
      {
        role: 'user',
        content: 'Your last reply was not valid JSON. Reply with only the JSON object.',
      },
    ],
    jsonMode: true,
  });

  try {
    const rawRetry = parseRawSummaryJson(retry.text);
    return storeResult({
      summary: finalizeSummary(rawRetry, params.sourceText),
      provider: retry.provider,
    });
  } catch {
    throw new AiServiceError('The summary came back malformed. Try again.', {
      statusCode: 502,
    });
  }
}

export async function askFollowUpServer(params: {
  sourceText: string;
  question: string;
  history: Array<Pick<FollowUpTurn, 'question' | 'answer'>>;
  language: SummaryLanguage;
  config?: ServerAiConfig;
  geminiCaller?: GeminiCallerFn;
  nvidiaCaller?: NvidiaCallerFn;
}): Promise<{ answer: string; provider: ActualProvider }> {
  const callModel = createServerModelCaller({
    config: params.config,
    geminiCaller: params.geminiCaller,
    nvidiaCaller: params.nvidiaCaller,
  });

  const systemPrompt = `Answer follow-up questions about an online discussion thread using ONLY what is written in the thread text provided by the user.
Never invent facts, names, numbers, or external knowledge.
If the pasted thread text does not contain the answer, reply with exactly: "The thread doesn't say."
Respond in plain text only (no HTML, no code blocks) in ${params.language}, except keep "The thread doesn't say." exact if the information is missing.`;

  const messages: ChatMessage[] = [
    {
      role: 'user',
      content: `Discussion thread text:\n\n${params.sourceText}`,
    },
    {
      role: 'assistant',
      content: 'I have read the thread. Ask any follow-up question about it.',
    },
  ];

  for (const turn of params.history.slice(-20)) {
    messages.push({ role: 'user', content: turn.question });
    messages.push({ role: 'assistant', content: turn.answer });
  }

  messages.push({ role: 'user', content: params.question });

  const result = await callModel({
    systemPrompt,
    messages,
    jsonMode: false,
  });

  return {
    answer: result.text.trim(),
    provider: result.provider,
  };
}
