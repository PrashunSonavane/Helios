import type { ApiRequest, ApiResponse } from '../_lib/aiHandlers.js';
import { handleWeeklyReview } from '../_lib/aiHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleWeeklyReview(req, res);
}
