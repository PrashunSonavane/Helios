import {
  handleDiscoverOpportunities,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/aiHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleDiscoverOpportunities(req, res);
}
