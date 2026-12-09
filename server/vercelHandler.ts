import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './app.ts';

let cachedApp: ReturnType<typeof createApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp;
}

export function handleVercelApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  fallbackPath?: string,
) {
  if (fallbackPath) {
    const currentUrl = req.url || '';
    const queryIdx = currentUrl.indexOf('?');
    const pathnamePart = queryIdx === -1 ? currentUrl : currentUrl.slice(0, queryIdx);
    const searchPart = queryIdx === -1 ? '' : currentUrl.slice(queryIdx + 1);
    if (!pathnamePart || !pathnamePart.startsWith('/api/')) {
      req.url = searchPart ? `${fallbackPath}?${searchPart}` : fallbackPath;
    }
  }
  const app = getApp();
  return app(
    req as Parameters<typeof app>[0],
    res as Parameters<typeof app>[1],
  );
}
