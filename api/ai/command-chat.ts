import type { ApiRequest, ApiResponse } from '../_lib/aiHandlers.js';
import { handleCommandChat } from '../_lib/aiHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleCommandChat(req, res);
}
