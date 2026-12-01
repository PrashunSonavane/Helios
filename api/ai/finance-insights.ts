import type { ApiRequest, ApiResponse } from '../_lib/aiHandlers.js';
import { handleFinanceInsights } from '../_lib/aiHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleFinanceInsights(req, res);
}
