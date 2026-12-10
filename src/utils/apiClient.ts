import type {
  ActualProvider,
  FollowUpTurn,
  InputMode,
  LinkDiagnostics,
  LinkFetchStep,
  LinkRouteKind,
  SearchScope,
  SearchTimeRange,
  SummaryLanguage,
  SummaryOptions,
  ThreadImage,
  ThreadSummary,
  ThreadVideo,
  WebSearchResponse,
} from '../types/thread.ts';

function normalizeSafeErrorString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === '[object Object]') return null;
  return trimmed;
}

const VALID_ROUTES = new Set<LinkRouteKind>(['reddit', 'hackernews', 'generic']);
const VALID_STEPS = new Set<LinkFetchStep>([
  'classify',
  'dns',
  'fetch',
  'extract',
  'archive',
  'tavily',
]);

export function extractLinkDiagnosticsFromPayload(
  payload: unknown,
): LinkDiagnostics | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const record = payload as Record<string, unknown>;
  const route = VALID_ROUTES.has(record.route as LinkRouteKind)
    ? (record.route as LinkRouteKind)
    : undefined;
  const step = VALID_STEPS.has(record.step as LinkFetchStep)
    ? (record.step as LinkFetchStep)
    : undefined;
  if (!route || !step) return undefined;

  const rawHttpStatus = record.httpStatus ?? record.status;
  const status =
    typeof rawHttpStatus === 'number' && Number.isFinite(rawHttpStatus) && rawHttpStatus > 0
      ? rawHttpStatus
      : undefined;
  const durationMs =
    typeof record.durationMs === 'number' && Number.isFinite(record.durationMs)
      ? Math.max(0, Math.round(record.durationMs))
      : 0;

  return { route, step, status, durationMs };
}

export interface ExtractedErrorExtras {
  diagnostics?: LinkDiagnostics;
  holdId?: string;
  source?: string;
  title?: string;
  sourceNote?: string;
  isMatureTrigger?: boolean;
}

export function extractApiErrorInfo(
  payload: unknown,
  status: number,
  fallbackMessage?: string,
): { message: string; code?: string } & ExtractedErrorExtras {
  const defaultMsg = fallbackMessage || `Request failed (${status}). Try again.`;

  const directString = normalizeSafeErrorString(payload);
  if (directString) {
    return { message: directString };
  }

  if (!payload || typeof payload !== 'object') {
    return { message: defaultMsg };
  }

  const record = payload as Record<string, unknown>;
  const topCode = normalizeSafeErrorString(record.code) ?? undefined;
  const diagnostics = extractLinkDiagnosticsFromPayload(record);
  const holdId = normalizeSafeErrorString(record.holdId) ?? undefined;
  const source = normalizeSafeErrorString(record.source) ?? undefined;
  const title = normalizeSafeErrorString(record.title) ?? undefined;
  const sourceNote = normalizeSafeErrorString(record.source_note ?? record.sourceNote) ?? undefined;
  const isMatureTrigger = record.isMatureTrigger === true ? true : undefined;

  const extras: ExtractedErrorExtras = {
    ...(diagnostics ? { diagnostics } : {}),
    ...(holdId ? { holdId } : {}),
    ...(source ? { source } : {}),
    ...(title ? { title } : {}),
    ...(sourceNote ? { sourceNote } : {}),
    ...(isMatureTrigger ? { isMatureTrigger } : {}),
  };

  const rawError = record.error;
  const errorStr = normalizeSafeErrorString(rawError);
  if (errorStr) {
    return { message: errorStr, code: topCode, ...extras };
  }

  if (rawError && typeof rawError === 'object') {
    const errObj = rawError as Record<string, unknown>;
    const nestedCode = normalizeSafeErrorString(errObj.code) ?? topCode;
    const nestedMessage =
      normalizeSafeErrorString(errObj.message) ??
      normalizeSafeErrorString(errObj.error) ??
      normalizeSafeErrorString(errObj.detail);

    if (nestedMessage) {
      if (nestedCode === 'NOT_FOUND') {
        return {
          message:
            'The API endpoint could not be found (404). Make sure the server API routes are deployed.',
          code: nestedCode,
          ...extras,
        };
      }
      return { message: nestedMessage, code: nestedCode, ...extras };
    }

    if (nestedCode) {
      return {
        message: `Server error (${nestedCode}). Try again.`,
        code: nestedCode,
        ...extras,
      };
    }
  }

  const topMessage =
    normalizeSafeErrorString(record.message) ?? normalizeSafeErrorString(record.detail);
  if (topMessage) {
    return { message: topMessage, code: topCode, ...extras };
  }

  return { message: defaultMsg, code: topCode, ...extras };
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly diagnostics?: LinkDiagnostics;
  readonly holdId?: string;
  readonly source?: string;
  readonly title?: string;
  readonly sourceNote?: string;
  readonly isMatureTrigger?: boolean;

  constructor(
    message: string,
    status: number,
    code?: string,
    extras?: ExtractedErrorExtras,
  ) {
    const safeMessage =
      normalizeSafeErrorString(message) || `Request failed (${status}). Try again.`;
    super(safeMessage);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.diagnostics = extras?.diagnostics;
    this.holdId = extras?.holdId;
    this.source = extras?.source;
    this.title = extras?.title;
    this.sourceNote = extras?.sourceNote;
    this.isMatureTrigger = extras?.isMatureTrigger;
  }
}

export interface FetchLinkResponse {
  status: 'ok' | 'needs_mature';
  holdId?: string;
  text: string;
  title: string;
  source: string;
  over18: boolean;
  charCount?: number;
  images: ThreadImage[];
  videos: ThreadVideo[];
  estimatedComments: number;
  isNewThread?: boolean;
  sourceNote?: string;
  route: LinkRouteKind;
  step: LinkFetchStep;
  httpStatus?: number;
  durationMs: number;
}

export interface SummarizeResponse {
  result: ThreadSummary;
  source_text: string;
  source_label: string;
  source_note?: string;
  is_mature?: boolean;
  images?: ThreadImage[];
  videos?: ThreadVideo[];
  provider: ActualProvider;
}

export interface AskResponse {
  answer: string;
  provider: ActualProvider;
}

export interface PrefetchResponse {
  source_label: string;
  char_count: number;
  images: ThreadImage[];
  videos?: ThreadVideo[];
  estimated_comments: number;
}

export type SummarizeStage = 'fetching' | 'summarizing';

export async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (contentType.includes('application/json') || !contentType) {
    try {
      const rawText = await res.text();
      if (rawText.trim()) {
        const parsed = JSON.parse(rawText) as unknown;
        const info = extractApiErrorInfo(parsed, res.status);
        return new ApiClientError(info.message, res.status, info.code, info);
      }
    } catch {
      // Fall through to status-based fallback below
    }
  } else {
    try {
      const text = (await res.text()).trim();
      if (text && !text.startsWith('<') && text.length <= 240) {
        return new ApiClientError(text, res.status);
      }
    } catch {
      // Ignore body read failures
    }
  }

  if (res.status === 404) {
    return new ApiClientError(
      'The API endpoint was not found (404). Make sure the server API routes are deployed.',
      404,
      'NOT_FOUND',
    );
  }
  if (res.status === 504) {
    return new ApiClientError(
      'The request timed out on the server (504). Try again or paste the thread text.',
      504,
    );
  }

  return new ApiClientError(`Request failed (${res.status}). Try again.`, res.status);
}

export async function fetchLinkViaServer(
  url: string,
  matureMode: boolean = false,
  signal?: AbortSignal,
): Promise<FetchLinkResponse> {
  const res = await fetch('/api/fetch-link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({ url, matureMode }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new ApiClientError(
      'The server returned an unexpected response instead of link data. Check that the API routes are deployed.',
      res.status || 502,
    );
  }

  return (await res.json()) as FetchLinkResponse;
}

export async function discardHeldThreadViaServer(holdId: string): Promise<void> {
  const clean = holdId.trim();
  if (!clean) return;
  try {
    await fetch('/api/fetch-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'discard', holdId: clean }),
    });
  } catch {
    // Best-effort cleanup only
  }
}

export async function prefetchLinkViaServer(
  url: string,
  signal?: AbortSignal,
  matureMode: boolean = false,
): Promise<PrefetchResponse | null> {
  try {
    const res = await fetch('/api/prefetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ url, matureMode }),
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) return null;
    return (await res.json()) as PrefetchResponse;
  } catch {
    return null;
  }
}

export async function summarizeViaServer(params: {
  mode: InputMode;
  input: string;
  options: SummaryOptions;
  holdId?: string;
  matureMode?: boolean;
  sourceLabel?: string;
  sourceNote?: string;
  images?: ThreadImage[];
  videos?: ThreadVideo[];
  isMature?: boolean;
  onStage?: (stage: SummarizeStage) => void;
  onSource?: (source: PrefetchResponse) => void;
}): Promise<SummarizeResponse> {
  const res = await fetch('/api/summarize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    },
    body: JSON.stringify({
      mode: params.mode,
      input: params.input,
      length: params.options.length,
      language: params.options.language,
      focus: params.options.focus,
      ...(params.holdId ? { holdId: params.holdId } : {}),
      ...(params.matureMode !== undefined ? { matureMode: params.matureMode } : {}),
      ...(params.sourceLabel ? { source_label: params.sourceLabel } : {}),
      ...(params.sourceNote ? { source_note: params.sourceNote } : {}),
      ...(params.images && params.images.length > 0 ? { images: params.images } : {}),
      ...(params.videos && params.videos.length > 0 ? { videos: params.videos } : {}),
      ...(params.isMature ? { is_mature: true } : {}),
    }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/event-stream') || !res.body) {
    if (!contentType.includes('application/json')) {
      throw new ApiClientError(
        'The server returned an unexpected response instead of summary data. Check that the API routes are deployed.',
        res.status || 502,
      );
    }
    return (await res.json()) as SummarizeResponse;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: SummarizeResponse | null = null;

  const processEventBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }

    if (eventName === 'stage' && parsed && typeof parsed === 'object') {
      const stage = (parsed as { stage?: SummarizeStage }).stage;
      if (stage) params.onStage?.(stage);
    } else if (eventName === 'source' && parsed && typeof parsed === 'object') {
      params.onSource?.(parsed as PrefetchResponse);
    } else if (eventName === 'result') {
      finalResult = parsed as SummarizeResponse;
    } else if (eventName === 'error' && parsed && typeof parsed === 'object') {
      const errObj = parsed as { status?: number };
      const status = typeof errObj.status === 'number' ? errObj.status : 500;
      const info = extractApiErrorInfo(
        parsed,
        status,
        'Unable to summarize the thread. Try again.',
      );
      throw new ApiClientError(info.message, status, info.code, info);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: !done });
      let separatorIdx = buffer.indexOf('\n\n');
      while (separatorIdx !== -1) {
        const block = buffer.slice(0, separatorIdx);
        buffer = buffer.slice(separatorIdx + 2);
        if (block.trim()) {
          processEventBlock(block);
        }
        separatorIdx = buffer.indexOf('\n\n');
      }
    }
    if (done) break;
  }

  if (buffer.trim()) {
    processEventBlock(buffer);
  }

  if (!finalResult) {
    throw new ApiClientError('The summary came back incomplete. Try again.', 502);
  }

  return finalResult;
}

export async function askFollowUpViaServer(params: {
  sourceText: string;
  question: string;
  history: FollowUpTurn[];
  language: SummaryLanguage;
  matureMode?: boolean;
}): Promise<AskResponse> {
  const res = await fetch('/api/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source_text: params.sourceText,
      question: params.question,
      history: params.history.map((turn) => ({
        question: turn.question,
        answer: turn.answer,
      })),
      language: params.language,
      ...(params.matureMode !== undefined ? { matureMode: params.matureMode } : {}),
    }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new ApiClientError(
      'The server returned an unexpected response instead of an answer. Check that the API routes are deployed.',
      res.status || 502,
    );
  }
  return (await res.json()) as AskResponse;
}

export async function searchWebViaServer(params: {
  query: string;
  scope: SearchScope;
  timeRange: SearchTimeRange;
  language: SummaryLanguage;
  signal?: AbortSignal;
}): Promise<WebSearchResponse> {
  const res = await fetch('/api/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      query: params.query,
      scope: params.scope,
      timeRange: params.timeRange,
      language: params.language,
    }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new ApiClientError(
      'The server returned an unexpected response instead of search results. Check that the API routes are deployed.',
      res.status || 502,
    );
  }
  return (await res.json()) as WebSearchResponse;
}
