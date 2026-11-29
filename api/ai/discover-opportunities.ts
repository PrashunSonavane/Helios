import { handlePublicOpportunityFeeds } from '../_lib/publicFeeds.js';
import type { ApiRequest, ApiResponse } from '../_lib/aiHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handlePublicOpportunityFeeds(req, res);
}
