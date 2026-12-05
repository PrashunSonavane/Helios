import {
  handleAnalyzeEmails,
  handleChessCoach,
  handleCommandChat,
  handleDailyBriefing,
  handleExtractLinkedInEmails,
  handleExtractQuickPaste,
  handleFinanceInsights,
  handleFitnessInsights,
  handleGateDailyDrill,
  handleJournalReflect,
  handleQuickCaptureParse,
  handleSummarizeAssignment,
  handleWeeklyReview,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/aiHandlers.js';
import { handlePublicOpportunityFeeds } from './_lib/publicFeeds.js';

interface VercelApiRequest extends ApiRequest {
  url?: string;
  query?: Record<string, string | string[] | undefined>;
}

function resolveRoutePath(req: VercelApiRequest): string {
  const fromQuery = req.query?.__path;
  if (Array.isArray(fromQuery) && fromQuery.length > 0) {
    return fromQuery.join('/').replace(/^\/+|\/+$/g, '');
  }
  if (typeof fromQuery === 'string' && fromQuery.trim()) {
    return fromQuery.trim().replace(/^\/+|\/+$/g, '');
  }

  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    const qsAll = parsed.searchParams.getAll('__path').filter(Boolean);
    if (qsAll.length > 0) {
      return qsAll.join('/').replace(/^\/+|\/+$/g, '');
    }
    return parsed.pathname
      .replace(/^\/api\/?/, '')
      .replace(/^index\/?/, '')
      .replace(/^\/+|\/+$/g, '');
  } catch {
    return '';
  }
}

export default async function handler(req: VercelApiRequest, res: ApiResponse) {
  const route = resolveRoutePath(req);

  switch (route) {
    case 'health': {
      if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        sendJson(res, 405, { error: 'Method not allowed. Use GET.' });
        return;
      }
      sendJson(res, 200, { ok: true });
      return;
    }
    case 'ai/analyze-emails':
      await handleAnalyzeEmails(req, res);
      return;
    case 'ai/extract-linkedin':
      await handleExtractLinkedInEmails(req, res);
      return;
    case 'ai/extract-quick-paste':
      await handleExtractQuickPaste(req, res);
      return;
    case 'ai/summarize-assignment':
      await handleSummarizeAssignment(req, res);
      return;
    case 'ai/daily-briefing':
      await handleDailyBriefing(req, res);
      return;
    case 'ai/gate-daily-drill':
      await handleGateDailyDrill(req, res);
      return;
    case 'ai/quick-capture':
      await handleQuickCaptureParse(req, res);
      return;
    case 'ai/fitness-insights':
      await handleFitnessInsights(req, res);
      return;
    case 'ai/finance-insights':
      await handleFinanceInsights(req, res);
      return;
    case 'ai/weekly-review':
      await handleWeeklyReview(req, res);
      return;
    case 'ai/command-chat':
      await handleCommandChat(req, res);
      return;
    case 'ai/chess-coach':
      await handleChessCoach(req, res);
      return;
    case 'ai/journal-reflect':
      await handleJournalReflect(req, res);
      return;
    case 'ai/discover-opportunities':
    case 'opportunities/public-feeds':
      await handlePublicOpportunityFeeds(req, res);
      return;
    default:
      sendJson(res, 404, { error: `API route not found: /api/${route}` });
  }
}
