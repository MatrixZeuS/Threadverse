import zlib from 'node:zlib';
import express, { type NextFunction, type Request, type Response } from 'express';
import type {
  SearchScope,
  SearchTimeRange,
  SummaryLanguage,
  SummaryLength,
  ThreadImage,
  ThreadVideo,
} from '../src/types/thread.ts';
import {
  estimateCommentCount,
  extractImageUrlsFromText,
  extractVideoUrlsFromText,
  truncateThreadInput,
} from '../src/utils/threadParser.ts';
import {
  DEFAULT_DAILY_LIMIT,
  RateLimiter,
} from './rateLimiter.ts';
import {
  LinkFetchError,
  LinkValidationError,
  discardHeldMatureThread,
  getHeldMatureThread,
  holdMatureThread,
  logFetchLinkTelemetry,
  resolveRedditVideoAudioUrls,
  routeLink,
} from './linkFetcher.ts';
import {
  AiServiceError,
  MATURE_CONTENT_ERROR_MESSAGE,
  askFollowUpServer,
  hasAnyAiProvider,
  hasAnySearchProvider,
  readServerAiConfig,
  summarizeThreadServer,
  webSearchServer,
} from './aiService.ts';

const VALID_LENGTHS = new Set<SummaryLength>(['Brief', 'Normal', 'Detailed']);
const VALID_LANGUAGES = new Set<SummaryLanguage>([
  'English',
  'Hindi',
  'Kannada',
  'Tamil',
  'Telugu',
]);
const VALID_SEARCH_SCOPES = new Set<SearchScope>([
  'all',
  'discussions',
  'news',
  'tech',
  'shopping',
]);
const VALID_TIME_RANGES = new Set<SearchTimeRange>([
  'any',
  'day',
  'week',
  'month',
  'year',
]);

function isAllowedOrigin(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) {
    // Same-origin non-CORS or server-local fetch without Origin header
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(originHeader);
  } catch {
    return false;
  }

  const originHost = originUrl.host.toLowerCase();
  const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '')
    .toString()
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (hostHeader && originHost === hostHeader) {
    return true;
  }

  const vercelHosts = [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]
    .map((v) => (v || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);

  if (vercelHosts.includes(originHost)) {
    return true;
  }

  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      const allowedAppOrigin = new URL(appUrl).origin.toLowerCase();
      if (originUrl.origin.toLowerCase() === allowedAppOrigin) {
        return true;
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }

  return false;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isCompressibleContentType(contentType: string): boolean {
  const lower = contentType.toLowerCase();
  if (!lower || lower.includes('text/event-stream')) return false;
  return (
    lower.includes('text/') ||
    lower.includes('javascript') ||
    lower.includes('application/json') ||
    lower.includes('image/svg+xml')
  );
}

function gzipMiddleware(req: Request, res: Response, next: NextFunction) {
  if (
    process.env.VERCEL ||
    req.method === 'HEAD' ||
    req.headers.accept?.includes('text/event-stream')
  ) {
    next();
    return;
  }
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/i.test(acceptEncoding)) {
    next();
    return;
  }

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  let passthrough = false;

  const shouldBypass = (): boolean => {
    if (passthrough) return true;
    if (res.headersSent) return true;
    if (res.getHeader('content-encoding')) return true;
    const ct = String(res.getHeader('content-type') || '');
    if (ct && !isCompressibleContentType(ct)) return true;
    return false;
  };

  const flushBufferedRaw = () => {
    for (const c of chunks) {
      origWrite(c);
    }
    chunks.length = 0;
  };

  res.write = ((
    chunk: unknown,
    encodingOrCb?: BufferEncoding | ((error: Error | null | undefined) => void),
    cb?: (error: Error | null | undefined) => void,
  ): boolean => {
    if (shouldBypass()) {
      passthrough = true;
      flushBufferedRaw();
      return (origWrite as (...args: unknown[]) => boolean)(chunk, encodingOrCb, cb);
    }
    if (chunk !== undefined && chunk !== null) {
      const encoding = typeof encodingOrCb === 'string' ? encodingOrCb : 'utf8';
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding);
      totalBytes += buf.length;
      if (totalBytes > 8 * 1024 * 1024) {
        passthrough = true;
        flushBufferedRaw();
        return (origWrite as (...args: unknown[]) => boolean)(chunk, encodingOrCb, cb);
      }
      chunks.push(buf);
    }
    if (typeof encodingOrCb === 'function') encodingOrCb(null);
    else if (typeof cb === 'function') cb(null);
    return true;
  }) as typeof res.write;

  res.end = ((
    chunk?: unknown,
    encodingOrCb?: BufferEncoding | (() => void),
    cb?: () => void,
  ): Response => {
    if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
      const encoding = typeof encodingOrCb === 'string' ? encodingOrCb : 'utf8';
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding);
      chunks.push(buf);
      totalBytes += buf.length;
    }

    const doneCb =
      typeof chunk === 'function'
        ? chunk
        : typeof encodingOrCb === 'function'
          ? encodingOrCb
          : cb;

    const ct = String(res.getHeader('content-type') || '');
    const canCompress =
      !passthrough &&
      !res.headersSent &&
      !res.getHeader('content-encoding') &&
      res.statusCode >= 200 &&
      res.statusCode < 300 &&
      totalBytes >= 1024 &&
      isCompressibleContentType(ct);

    if (canCompress) {
      const merged = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
      const compressed = zlib.gzipSync(merged, { level: 5 });
      res.removeHeader('content-length');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      return (origEnd as (...args: unknown[]) => Response)(compressed, doneCb);
    }

    const merged =
      chunks.length === 0
        ? undefined
        : chunks.length === 1
          ? chunks[0]
          : Buffer.concat(chunks);
    return (origEnd as (...args: unknown[]) => Response)(merged, doneCb);
  }) as typeof res.end;

  next();
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(gzipMiddleware);

  const dailyLimitEnv = Number(process.env.DAILY_LIMIT);
  const limiter = new RateLimiter(
    Number.isFinite(dailyLimitEnv) && dailyLimitEnv > 0
      ? dailyLimitEnv
      : DEFAULT_DAILY_LIMIT,
  );

  // Preserve req.body if a serverless runtime (e.g., Vercel) already consumed and parsed it
  app.use((req: Request, res: Response, next: NextFunction) => {
    const r = req as Request & { _body?: boolean };
    try {
      if (
        r.body !== undefined &&
        typeof r.body === 'object' &&
        r.body !== null &&
        !Buffer.isBuffer(r.body)
      ) {
        r._body = true;
      }
    } catch {
      res.status(400).json({ error: 'Invalid request format.' });
      return;
    }
    next();
  });

  // Cap JSON body at 600 KB
  app.use(express.json({ limit: '600kb' }));

  // Handle oversized JSON payloads cleanly without stack traces
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      err &&
      typeof err === 'object' &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({
        error: 'The request is too large. Keep your pasted thread under 40,000 characters.',
      });
      return;
    }
    if (err instanceof SyntaxError) {
      res.status(400).json({ error: 'Invalid request format.' });
      return;
    }
    next(err);
  });

  // Strict own-origin CORS enforcement for /api routes
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Vary', 'Origin');
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
      return;
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Routed link fetch & pre-check endpoint (step 1 of two-step serverless pipeline)
  app.post('/api/fetch-link', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;

      if (body.action === 'discard') {
        const holdId = typeof body.holdId === 'string' ? body.holdId.trim() : '';
        if (holdId) {
          discardHeldMatureThread(holdId);
        }
        res.json({ ok: true });
        return;
      }

      const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
      const matureMode = Boolean(body.matureMode);
      if (!rawUrl) {
        res.status(400).json({ error: "That doesn't look like a valid link." });
        return;
      }

      const decision = limiter.checkPrefetch(getClientIp(req));
      if (!decision.allowed) {
        res.status(429).json({ error: decision.message });
        return;
      }

      const result = await routeLink(rawUrl, matureMode);
      logFetchLinkTelemetry({
        ok: true,
        route: result.route,
        step: result.step,
        status: result.httpStatus,
        durationMs: result.durationMs,
      });

      if (result.status === 'needs_mature') {
        const holdId = holdMatureThread({
          postId: result.postId,
          title: result.title,
          source: result.source,
          sourceNote: result.sourceNote,
          sourceText: result.sourceText,
          images: result.images,
          videos: result.videos,
          estimatedComments: result.estimatedComments,
          isNewThread: result.isNewThread,
        });

        res.json({
          status: 'needs_mature',
          holdId,
          title: result.title,
          source: result.source,
          over18: true,
          text: '',
          images: [],
          videos: [],
          estimatedComments: result.estimatedComments,
          isNewThread: Boolean(result.isNewThread),
          sourceNote: result.sourceNote,
          route: result.route,
          step: result.step,
          httpStatus: result.httpStatus,
          durationMs: result.durationMs,
        });
        return;
      }

      res.json({
        status: 'ok',
        text: result.text,
        title: result.title,
        source: result.source,
        over18: result.over18,
        charCount: result.charCount,
        images: result.images,
        videos: result.videos,
        estimatedComments: result.estimatedComments,
        isNewThread: Boolean(result.isNewThread),
        sourceNote: result.sourceNote,
        route: result.route,
        step: result.step,
        httpStatus: result.httpStatus,
        durationMs: result.durationMs,
      });
    } catch (err) {
      if (err instanceof LinkValidationError) {
        logFetchLinkTelemetry({
          ok: false,
          route: err.route,
          step: err.step,
          status: err.httpStatus,
          durationMs: err.durationMs,
        });
        res.status(400).json({
          error: err.message,
          route: err.route,
          step: err.step,
          httpStatus: err.httpStatus,
          durationMs: err.durationMs,
        });
        return;
      }
      if (err instanceof LinkFetchError) {
        logFetchLinkTelemetry({
          ok: false,
          route: err.route,
          step: err.step,
          status: err.httpStatus,
          durationMs: err.durationMs,
        });
        res.status(422).json({
          error: err.message,
          code: err.code,
          route: err.route,
          step: err.step,
          httpStatus: err.httpStatus,
          durationMs: err.durationMs,
        });
        return;
      }
      res.status(500).json({ error: 'Unable to fetch that link right now.' });
    }
  });

  // Background URL prefetch to warm link cache before the user submits
  app.post('/api/prefetch', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
      if (!rawUrl) {
        res.status(400).json({ error: "That doesn't look like a valid link." });
        return;
      }

      const decision = limiter.checkPrefetch(getClientIp(req));
      if (!decision.allowed) {
        res.status(429).json({ error: decision.message });
        return;
      }

      const fetched = await routeLink(rawUrl, Boolean(body.matureMode));
      if (fetched.status === 'needs_mature') {
        res.status(422).json({
          error: MATURE_CONTENT_ERROR_MESSAGE,
          code: 'MATURE_CONTENT_BLOCKED',
        });
        return;
      }
      res.json({
        source_label: fetched.sourceLabel,
        char_count: fetched.charCount,
        images: fetched.images,
        videos: fetched.videos,
        estimated_comments: estimateCommentCount(fetched.sourceText),
      });
    } catch (err) {
      if (err instanceof LinkValidationError) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof LinkFetchError) {
        res.status(422).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to preview link right now.' });
    }
  });

  app.post('/api/summarize', async (req: Request, res: Response) => {
    const wantsSse = Boolean(req.headers.accept?.includes('text/event-stream'));
    let sseOpen = false;
    let keepAliveTimer: ReturnType<typeof setInterval> | null = null;

    const clearKeepAlive = () => {
      if (keepAliveTimer !== null) {
        clearInterval(keepAliveTimer);
        keepAliveTimer = null;
      }
    };

    const sendSse = (eventName: string, data: unknown) => {
      if (!sseOpen || res.writableEnded) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    res.on('close', clearKeepAlive);

    let resolvedSourceText = '';
    let resolvedSourceLabel = 'pasted text';
    let resolvedSourceNote: string | undefined;
    let resolvedTitle = '';
    let resolvedImages: ThreadImage[] = [];
    let resolvedVideos: ThreadVideo[] = [];
    let effectiveMatureMode = false;

    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const holdId = typeof body.holdId === 'string' ? body.holdId.trim() : '';
      effectiveMatureMode = Boolean(body.matureMode);
      const mode = body.mode === 'link' ? 'link' : body.mode === 'text' ? 'text' : null;
      const rawInput = typeof body.input === 'string' ? body.input : '';

      if (!holdId) {
        if (!mode) {
          res.status(400).json({ error: 'Choose either Paste text or From link.' });
          return;
        }

        if (mode === 'text' && !rawInput.trim()) {
          res.status(400).json({ error: 'Paste the thread text first.' });
          return;
        }

        if (mode === 'link' && !rawInput.trim()) {
          res.status(400).json({ error: "That doesn't look like a valid link." });
          return;
        }
      }

      const length: SummaryLength = VALID_LENGTHS.has(body.length as SummaryLength)
        ? (body.length as SummaryLength)
        : 'Normal';
      const language: SummaryLanguage = VALID_LANGUAGES.has(body.language as SummaryLanguage)
        ? (body.language as SummaryLanguage)
        : 'English';
      const focus = typeof body.focus === 'string' ? body.focus.trim().slice(0, 300) : '';

      const config = readServerAiConfig();
      if (!hasAnyAiProvider(config)) {
        res.status(503).json({
          error: "This app isn't configured yet. The owner needs to set the API keys on the server.",
        });
        return;
      }

      const decision = limiter.checkSummary(getClientIp(req));
      if (!decision.allowed) {
        res.status(429).json({ error: decision.message });
        return;
      }

      if (wantsSse) {
        res.status(200);
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();
        sseOpen = true;
        keepAliveTimer = setInterval(() => {
          if (sseOpen && !res.writableEnded) {
            res.write(': keep-alive\n\n');
          }
        }, 10_000);
      }

      let isMature = Boolean(body.is_mature);

      if (holdId) {
        const held = getHeldMatureThread(holdId);
        if (!held) {
          const expiredMsg = 'That held thread expired. Paste or fetch it again.';
          if (sseOpen) {
            sendSse('error', { error: expiredMsg, status: 410 });
            res.end();
          } else {
            res.status(410).json({ error: expiredMsg });
          }
          return;
        }
        if (!effectiveMatureMode) {
          const matureErrPayload = {
            error: MATURE_CONTENT_ERROR_MESSAGE,
            code: 'MATURE_CONTENT_BLOCKED',
            status: 422,
            holdId,
            title: held.title,
            source: held.source,
            source_note: held.sourceNote,
            isMatureTrigger: true,
          };
          if (sseOpen) {
            sendSse('error', matureErrPayload);
            res.end();
          } else {
            res.status(422).json(matureErrPayload);
          }
          return;
        }

        resolvedSourceText = held.sourceText;
        resolvedSourceLabel = held.source;
        resolvedSourceNote = held.sourceNote;
        resolvedTitle = held.title;
        resolvedImages = held.images;
        resolvedVideos = held.videos;
        isMature = true;

        sendSse('source', {
          source_label: resolvedSourceLabel,
          char_count: resolvedSourceText.length,
          images: resolvedImages,
          videos: resolvedVideos,
          estimated_comments: held.estimatedComments,
        });
      } else if (mode === 'link') {
        sendSse('stage', { stage: 'fetching' });
        const fetched = await routeLink(rawInput, effectiveMatureMode);
        if (fetched.status === 'needs_mature') {
          const nextHoldId = holdMatureThread({
            postId: fetched.postId,
            title: fetched.title,
            source: fetched.source,
            sourceNote: fetched.sourceNote,
            sourceText: fetched.sourceText,
            images: fetched.images,
            videos: fetched.videos,
            estimatedComments: fetched.estimatedComments,
            isNewThread: fetched.isNewThread,
          });
          const maturePayload = {
            error: MATURE_CONTENT_ERROR_MESSAGE,
            code: 'MATURE_CONTENT_BLOCKED',
            status: 422,
            holdId: nextHoldId,
            title: fetched.title,
            source: fetched.source,
            source_note: fetched.sourceNote,
            isMatureTrigger: true,
          };
          clearKeepAlive();
          if (sseOpen) {
            sendSse('error', maturePayload);
            res.end();
          } else {
            res.status(422).json(maturePayload);
          }
          return;
        }
        resolvedSourceText = fetched.sourceText;
        resolvedSourceLabel = fetched.sourceLabel;
        resolvedSourceNote = fetched.sourceNote;
        resolvedTitle = fetched.title;
        resolvedImages = fetched.images;
        resolvedVideos = fetched.videos;
        isMature = isMature || fetched.over18;
        sendSse('source', {
          source_label: resolvedSourceLabel,
          char_count: fetched.charCount,
          images: resolvedImages,
          videos: resolvedVideos,
          estimated_comments: estimateCommentCount(resolvedSourceText),
        });
      } else {
        resolvedSourceText = truncateThreadInput(rawInput).text;
        resolvedSourceLabel =
          typeof body.source_label === 'string' && body.source_label.trim()
            ? body.source_label.trim().slice(0, 120)
            : 'pasted text';
        resolvedSourceNote =
          typeof body.source_note === 'string' && body.source_note.trim()
            ? body.source_note.trim().slice(0, 220)
            : undefined;
        resolvedTitle =
          resolvedSourceText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .find((l) => l.length > 0)
            ?.slice(0, 140) || 'Thread discussion';

        const suppliedImages = Array.isArray(body.images)
          ? (body.images as unknown[])
              .filter(
                (item): item is ThreadImage =>
                  Boolean(
                    item &&
                      typeof item === 'object' &&
                      typeof (item as { url?: unknown }).url === 'string' &&
                      /^https?:\/\//i.test((item as { url: string }).url) &&
                      typeof (item as { alt?: unknown }).alt === 'string',
                  ),
              )
              .slice(0, 6)
          : null;

        const suppliedVideos = Array.isArray(body.videos)
          ? (body.videos as unknown[])
              .filter(
                (item): item is ThreadVideo =>
                  Boolean(
                    item &&
                      typeof item === 'object' &&
                      typeof (item as { url?: unknown }).url === 'string' &&
                      /^https?:\/\//i.test((item as { url: string }).url) &&
                      typeof (item as { title?: unknown }).title === 'string',
                  ),
              )
              .slice(0, 6)
          : null;

        resolvedImages =
          suppliedImages && suppliedImages.length > 0
            ? suppliedImages
            : extractImageUrlsFromText(resolvedSourceText);
        resolvedVideos =
          suppliedVideos && suppliedVideos.length > 0
            ? suppliedVideos
            : await resolveRedditVideoAudioUrls(extractVideoUrlsFromText(resolvedSourceText));

        sendSse('source', {
          source_label: resolvedSourceLabel,
          char_count: resolvedSourceText.length,
          images: resolvedImages,
          videos: resolvedVideos,
          estimated_comments: estimateCommentCount(resolvedSourceText),
        });
      }

      sendSse('stage', { stage: 'summarizing' });

      const { summary, provider } = await summarizeThreadServer({
        sourceText: resolvedSourceText,
        options: { length, language, focus },
        matureMode: effectiveMatureMode,
        config,
      });

      const finalIsMature = Boolean(
        isMature ||
          summary.content_note === 'mature' ||
          summary.content_note === 'disturbing',
      );

      const payload = {
        result: summary,
        source_text: resolvedSourceText,
        source_label: resolvedSourceLabel,
        ...(resolvedSourceNote ? { source_note: resolvedSourceNote } : {}),
        ...(finalIsMature ? { is_mature: true } : {}),
        images: resolvedImages,
        videos: resolvedVideos,
        provider,
      };

      if (sseOpen) {
        clearKeepAlive();
        sendSse('result', payload);
        res.end();
      } else {
        res.json(payload);
      }
    } catch (err) {
      clearKeepAlive();
      const sendErr = (status: number, extra: Record<string, unknown>) => {
        if (sseOpen) {
          sendSse('error', { ...extra, status });
          res.end();
        } else {
          res.status(status).json(extra);
        }
      };

      if (err instanceof LinkValidationError) {
        sendErr(400, {
          error: err.message,
          route: err.route,
          step: err.step,
          httpStatus: err.httpStatus,
          durationMs: err.durationMs,
        });
        return;
      }
      if (err instanceof LinkFetchError) {
        sendErr(422, {
          error: err.message,
          code: err.code,
          route: err.route,
          step: err.step,
          httpStatus: err.httpStatus,
          durationMs: err.durationMs,
        });
        return;
      }
      if (err instanceof AiServiceError) {
        if (err.code === 'MATURE_CONTENT_BLOCKED' && !effectiveMatureMode && resolvedSourceText) {
          const heldId = holdMatureThread({
            title: resolvedTitle || 'Thread discussion',
            source: resolvedSourceLabel,
            sourceNote: resolvedSourceNote,
            sourceText: resolvedSourceText,
            images: resolvedImages,
            videos: resolvedVideos,
            estimatedComments: estimateCommentCount(resolvedSourceText),
          });
          sendErr(err.statusCode, {
            error: err.message,
            code: err.code,
            holdId: heldId,
            title: resolvedTitle || 'Thread discussion',
            source: resolvedSourceLabel,
            ...(resolvedSourceNote ? { source_note: resolvedSourceNote } : {}),
            isMatureTrigger: true,
          });
          return;
        }
        sendErr(
          err.statusCode,
          err.code ? { error: err.message, code: err.code } : { error: err.message },
        );
        return;
      }
      console.error(
        '[Threadwise] Unexpected /api/summarize error:',
        err instanceof Error ? err.message : String(err),
      );
      sendErr(500, { error: 'Something went wrong while summarizing. Try again.' });
    } finally {
      clearKeepAlive();
    }
  });

  app.post('/api/ask', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawSource = typeof body.source_text === 'string' ? body.source_text : '';
      const rawQuestion = typeof body.question === 'string' ? body.question.trim() : '';
      const language: SummaryLanguage = VALID_LANGUAGES.has(body.language as SummaryLanguage)
        ? (body.language as SummaryLanguage)
        : 'English';
      const matureMode = Boolean(body.matureMode);

      if (!rawSource.trim()) {
        res.status(400).json({ error: 'Paste or load a thread first.' });
        return;
      }
      if (!rawQuestion) {
        res.status(400).json({ error: 'Enter a question first.' });
        return;
      }

      const config = readServerAiConfig();
      if (!hasAnyAiProvider(config)) {
        res.status(503).json({
          error: "This app isn't configured yet. The owner needs to set the API keys on the server.",
        });
        return;
      }

      const decision = limiter.checkAsk(getClientIp(req));
      if (!decision.allowed) {
        res.status(429).json({ error: decision.message });
        return;
      }

      const rawHistory = Array.isArray(body.history) ? body.history : [];
      const history = rawHistory
        .filter(
          (item): item is { question: string; answer: string } =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof (item as { question?: unknown }).question === 'string' &&
                typeof (item as { answer?: unknown }).answer === 'string',
            ),
        )
        .map((item) => ({
          question: item.question.slice(0, 1000),
          answer: item.answer.slice(0, 4000),
        }));

      const sourceText = truncateThreadInput(rawSource).text;
      const { answer, provider } = await askFollowUpServer({
        sourceText,
        question: rawQuestion.slice(0, 1000),
        history,
        language,
        matureMode,
        config,
      });

      res.json({ answer, provider });
    } catch (err) {
      if (err instanceof AiServiceError) {
        res
          .status(err.statusCode)
          .json(err.code ? { error: err.message, code: err.code } : { error: err.message });
        return;
      }
      console.error(
        '[Threadwise] Unexpected /api/ask error:',
        err instanceof Error ? err.message : String(err),
      );
      res.status(500).json({
        error: 'Something went wrong while answering that question. Try again.',
      });
    }
  });

  app.post('/api/search', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawQuery = typeof body.query === 'string' ? body.query.trim() : '';
      if (!rawQuery) {
        res.status(400).json({ error: 'Enter a search query first.' });
        return;
      }

      const scope: SearchScope = VALID_SEARCH_SCOPES.has(body.scope as SearchScope)
        ? (body.scope as SearchScope)
        : 'all';
      const timeRange: SearchTimeRange = VALID_TIME_RANGES.has(body.timeRange as SearchTimeRange)
        ? (body.timeRange as SearchTimeRange)
        : 'any';
      const language: SummaryLanguage = VALID_LANGUAGES.has(body.language as SummaryLanguage)
        ? (body.language as SummaryLanguage)
        : 'English';

      const config = readServerAiConfig();
      if (!hasAnySearchProvider(config)) {
        res.status(503).json({
          error: "This app isn't configured yet. The owner needs to set the API keys on the server.",
        });
        return;
      }

      const decision = limiter.checkSearch(getClientIp(req));
      if (!decision.allowed) {
        res.status(429).json({ error: decision.message });
        return;
      }

      const result = await webSearchServer({
        query: rawQuery.slice(0, 300),
        scope,
        timeRange,
        language,
        config,
      });

      res.json(result);
    } catch (err) {
      if (err instanceof AiServiceError) {
        res
          .status(err.statusCode)
          .json(err.code ? { error: err.message, code: err.code } : { error: err.message });
        return;
      }
      console.error(
        '[Threadwise] Unexpected /api/search error:',
        err instanceof Error ? err.message : String(err),
      );
      res.status(500).json({
        error: 'Something went wrong while searching. Try again.',
      });
    }
  });

  return app;
}
