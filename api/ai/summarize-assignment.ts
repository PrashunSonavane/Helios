import {
  handleSummarizeAssignment,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/aiHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleSummarizeAssignment(req, res);
}
