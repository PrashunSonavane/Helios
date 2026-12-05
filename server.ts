import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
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
} from './api/_lib/aiHandlers.js';
import { handlePublicOpportunityFeeds } from './api/_lib/publicFeeds.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use('/api/ai', express.json({ limit: '512kb' }));
  app.use(express.json({ limit: '1mb' }));

  // Clean JSON error response for oversized/malformed bodies
  app.use((err: { type?: string; status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
    if (err?.status === 400) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Note: /api/ai/* handlers verify the caller's Firebase ID token via guardAiRequest()
  // and clear req.headers.authorization afterwards; Gemini always uses server-side GEMINI_API_KEY.

  app.post('/api/ai/analyze-emails', (req, res) => {
    void handleAnalyzeEmails(req, res);
  });

  app.post('/api/ai/extract-linkedin', (req, res) => {
    void handleExtractLinkedInEmails(req, res);
  });

  app.post('/api/ai/extract-quick-paste', (req, res) => {
    void handleExtractQuickPaste(req, res);
  });

  app.post('/api/ai/summarize-assignment', (req, res) => {
    void handleSummarizeAssignment(req, res);
  });

  app.post('/api/ai/daily-briefing', (req, res) => {
    void handleDailyBriefing(req, res);
  });

  app.post('/api/ai/gate-daily-drill', (req, res) => {
    void handleGateDailyDrill(req, res);
  });

  app.post('/api/ai/quick-capture', (req, res) => {
    void handleQuickCaptureParse(req, res);
  });

  app.post('/api/ai/fitness-insights', (req, res) => {
    void handleFitnessInsights(req, res);
  });

  app.post('/api/ai/finance-insights', (req, res) => {
    void handleFinanceInsights(req, res);
  });

  app.post('/api/ai/weekly-review', (req, res) => {
    void handleWeeklyReview(req, res);
  });

  app.post('/api/ai/command-chat', (req, res) => {
    void handleCommandChat(req, res);
  });

  app.post('/api/ai/chess-coach', (req, res) => {
    void handleChessCoach(req, res);
  });

  app.post('/api/ai/journal-reflect', (req, res) => {
    void handleJournalReflect(req, res);
  });

  app.all('/api/opportunities/public-feeds', (req, res) => {
    void handlePublicOpportunityFeeds(req, res);
  });

  app.post('/api/ai/discover-opportunities', (req, res) => {
    void handlePublicOpportunityFeeds(req, res);
  });

  if (!IS_PROD) {
    // HMR WebSocket is disabled in AI Studio's proxied preview (port 24678 is unreachable).
    // Serve a lightweight /@vite/client module that preserves dev CSS injection without opening a WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          if (filePath.endsWith('manifest.json') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          } else if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Helios server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
