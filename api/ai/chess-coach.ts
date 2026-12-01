import type { ApiRequest, ApiResponse } from '../_lib/aiHandlers.js';
import { handleChessCoach } from '../_lib/aiHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleChessCoach(req, res);
}
