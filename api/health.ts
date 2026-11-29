import { sendJson, type ApiRequest, type ApiResponse } from './_lib/aiHandlers.js';

export default function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
    return;
  }
  sendJson(res, 200, { ok: true });
}
