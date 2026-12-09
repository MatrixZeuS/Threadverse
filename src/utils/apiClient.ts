import type {
  ActualProvider,
  FollowUpTurn,
  InputMode,
  SearchScope,
  SearchTimeRange,
  SummaryLanguage,
  SummaryOptions,
  ThreadImage,
  ThreadSummary,
  ThreadVideo,
  WebSearchResponse,
} from '../types/thread';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export interface SummarizeResponse {
  result: ThreadSummary;
  source_text: string;
  source_label: string;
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

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  try {
    const data = (await res.json()) as { error?: string; code?: string };
    return new ApiClientError(
      data.error || `Request failed (${res.status}). Try again.`,
      res.status,
      data.code,
    );
  } catch {
    return new ApiClientError(`Request failed (${res.status}). Try again.`, res.status);
  }
}

export async function prefetchLinkViaServer(
  url: string,
  signal?: AbortSignal,
): Promise<PrefetchResponse | null> {
  try {
    const res = await fetch('/api/prefetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ url }),
    });
    if (!res.ok) return null;
    return (await res.json()) as PrefetchResponse;
  } catch {
    return null;
  }
}

export async function summarizeViaServer(params: {
  mode: InputMode;
  input: string;
  options: SummaryOptions;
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
    }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/event-stream') || !res.body) {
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
      const errObj = parsed as { error?: string; code?: string; status?: number };
      throw new ApiClientError(
        errObj.error || 'Unable to summarize the thread. Try again.',
        errObj.status || 500,
        errObj.code,
      );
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
    }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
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

  return (await res.json()) as WebSearchResponse;
}
