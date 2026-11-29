import {
  handleExtractQuickPaste,
  type ApiRequest,
  type ApiResponse,
} from '../_lib/aiHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleExtractQuickPaste(req, res);
}
