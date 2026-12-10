import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleVercelApiRequest } from '../server/vercelHandler.ts';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleVercelApiRequest(req, res, '/api/fetch-link');
}
