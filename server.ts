import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleAnalyzeEmails,
  handleDailyBriefing,
  handleExtractLinkedInEmails,
  handleExtractQuickPaste,
  handleGateDailyDrill,
  handleSummarizeAssignment,
} from './api/_lib/aiHandlers.js';
import { handlePublicOpportunityFeeds } from './api/_lib/publicFeeds.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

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

  app.all('/api/opportunities/public-feeds', (req, res) => {
    void handlePublicOpportunityFeeds(req, res);
  });

  app.post('/api/ai/discover-opportunities', (req, res) => {
    void handlePublicOpportunityFeeds(req, res);
  });

  if (!IS_PROD) {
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
    app.use(express.static(distPath));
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
