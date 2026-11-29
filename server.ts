import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isClassroomSender(from: string): boolean {
  return /classroom\.google\.com/i.test(from || '');
}

async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 450 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const msg = e?.message || 'Unexpected AI service error.';
  if (e?.status === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
    return {
      status: 403,
      message: 'Invalid or unauthorized Gemini API key. Check your key in Settings > Secrets.',
    };
  }
  if (e?.status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
    return {
      status: 429,
      message: 'AI quota reached temporarily. Please wait a moment and try again.',
    };
  }
  return { status: e?.status && e.status >= 400 && e.status < 600 ? e.status : 500, message: msg };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Analyze & summarize ONLY Google Classroom emails, extracting calendar-worthy deadlines/events
  app.post('/api/ai/analyze-emails', async (req, res) => {
    try {
      const { emails, timezone, currentIso } = req.body as {
        emails?: Array<{
          id: string;
          from: string;
          subject: string;
          date: string;
          snippet: string;
          body: string;
        }>;
        timezone?: string;
        currentIso?: string;
      };

      if (!Array.isArray(emails) || emails.length === 0) {
        return res.json({ analyses: [] });
      }

      // Strict server-side enforcement: only process emails from classroom.google.com
      const classroomEmails = emails
        .filter((email) => isClassroomSender(email.from))
        .slice(0, 15)
        .map((email) => ({
          id: String(email.id || ''),
          from: String(email.from || '').slice(0, 200),
          subject: String(email.subject || '').slice(0, 260),
          date: String(email.date || '').slice(0, 100),
          body: String(email.body || email.snippet || '').slice(0, 1800),
        }));

      if (classroomEmails.length === 0) {
        return res.json({ analyses: [] });
      }

      const ai = getGeminiClient();
      const tz = typeof timezone === 'string' && timezone ? timezone : 'UTC';
      const nowRef = typeof currentIso === 'string' && currentIso ? currentIso : new Date().toISOString();

      const prompt = `Current reference timestamp: ${nowRef} (User timezone: ${tz}).
You are analyzing notification emails strictly from Google Classroom.
For EACH email in the JSON array below:
1. Write a clear, concise 1-2 sentence plain-English summary of what the notification is about (course name, assignment/announcement details, or grade update).
2. Classify the email into one of: "assignment", "deadline_change", "announcement", "material", "grade", "other".
3. Set "actionRequired" to true if the student needs to complete, submit, attend, or prepare something.
4. Extract a calendar event ONLY if the email mentions a concrete due date, exam date, quiz date, live session, or deadline. If no concrete date is mentioned, set "hasEvent" to false and leave event fields empty.
   - Use ISO 8601 format (YYYY-MM-DDTHH:mm:ss) in the user's local timezone (${tz}) for timed deadlines, or YYYY-MM-DD when only a date is given (set isAllDay=true).
   - If a due date mentions a day without a time (e.g. "Due Friday"), set isAllDay=true and startIso to YYYY-MM-DD.
   - If a due time is mentioned (e.g. "11:59 PM"), set isAllDay=false, startIso to 1 hour before due time or exact start time, and endIso to the due time.

Emails to analyze:
${JSON.stringify(classroomEmails)}`;

      const response = await runWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction:
              'You extract concise student summaries and concrete deadline dates strictly from Google Classroom notification emails. Never invent dates that are not stated or clearly implied by the email date.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  courseName: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  category: { type: Type.STRING },
                  actionRequired: { type: Type.BOOLEAN },
                  hasEvent: { type: Type.BOOLEAN },
                  eventTitle: { type: Type.STRING },
                  startIso: { type: Type.STRING },
                  endIso: { type: Type.STRING },
                  isAllDay: { type: Type.BOOLEAN },
                  eventNotes: { type: Type.STRING },
                },
                required: ['id', 'summary', 'category', 'actionRequired', 'hasEvent'],
              },
            },
          },
        })
      );

      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText);
      return res.json({ analyses: Array.isArray(parsed) ? parsed : [] });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Summarize a specific Google Classroom assignment into actionable steps
  app.post('/api/ai/summarize-assignment', async (req, res) => {
    try {
      const { title, courseName, description, dueDate, maxPoints, materialTitles } = req.body as {
        title?: string;
        courseName?: string;
        description?: string;
        dueDate?: string | null;
        maxPoints?: number | null;
        materialTitles?: string[];
      };

      if (!title) {
        return res.status(400).json({ error: 'Assignment title is required.' });
      }

      const ai = getGeminiClient();
      const prompt = `Summarize this Google Classroom assignment for a student so they can plan their time easily.

Course: ${courseName || 'Course'}
Title: ${title}
Due Date: ${dueDate || 'No due date set'}
Points: ${maxPoints != null ? `${maxPoints} pts` : 'Ungraded / Not specified'}
Attached Materials: ${Array.isArray(materialTitles) && materialTitles.length > 0 ? materialTitles.join(', ') : 'None'}
Instructions:
${(description || 'No detailed instructions provided.').slice(0, 3500)}`;

      const response = await runWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction:
              'You are Kairo, a sharp, composed, Jarvis-inspired personal engineering assistant who addresses the user as "Boss". Produce crisp, tactical, scannable assignment breakdowns without fluff.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                tldr: { type: Type.STRING },
                keyDeliverable: { type: Type.STRING },
                estimatedMinutes: { type: Type.INTEGER },
                actionSteps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['tldr', 'keyDeliverable', 'estimatedMinutes', 'actionSteps'],
            },
          },
        })
      );

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      return res.json({ summary: parsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Generate a concise daily focus briefing combining Classroom assignments, Classroom email summaries, and Calendar schedule
  app.post('/api/ai/daily-briefing', async (req, res) => {
    try {
      const { assignments, emailSummaries, calendarEvents, currentIso } = req.body as {
        assignments?: Array<{
          title: string;
          courseName: string;
          dueIso: string | null;
          status: string;
        }>;
        emailSummaries?: Array<{
          subject: string;
          summary: string;
          hasEvent: boolean;
          startIso?: string;
        }>;
        calendarEvents?: Array<{
          summary: string;
          start: string;
        }>;
        currentIso?: string;
      };

      const ai = getGeminiClient();
      const prompt = `Current time: ${currentIso || new Date().toISOString()}.
Create a crisp, motivating daily time-management briefing for a student based ONLY on their real Google Classroom assignments, Google Classroom email updates, and upcoming Google Calendar events.

Pending / Upcoming Assignments:
${JSON.stringify((assignments || []).slice(0, 12))}

Recent Classroom Email Summaries:
${JSON.stringify((emailSummaries || []).slice(0, 8))}

Upcoming Calendar Events:
${JSON.stringify((calendarEvents || []).slice(0, 10))}

Keep it concise, practical, and encouraging. If there are no urgent deadlines, acknowledge the breathing room and suggest getting ahead or reviewing materials.`;

      const response = await runWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction:
              'You are Kairo, a composed, sharp, Jarvis-inspired personal AI assistant speaking directly to "Boss" (a 1st-year B.Tech AI & Data Science student). Naturally address them as "Boss" in the headline or summary, stay concise and practical, reference actual assignment titles and times, and never invent tasks that were not provided.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                focusSummary: { type: Type.STRING },
                topPriorities: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      suggestedBlock: { type: Type.STRING },
                    },
                    required: ['title', 'reason', 'suggestedBlock'],
                  },
                },
                tip: { type: Type.STRING },
              },
              required: ['headline', 'focusSummary', 'topPriorities', 'tip'],
            },
          },
        })
      );

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      return res.json({ briefing: parsed });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  // Discover live upcoming hackathons (tech, business, AI/DS) & internships using Google Search grounding + prerequisite analysis
  app.post('/api/ai/discover-opportunities', async (req, res) => {
    try {
      const { studentProfile, focusTrack, currentIso } = req.body as {
        studentProfile?: {
          year?: string;
          branch?: string;
          university?: string;
          city?: string;
          interests?: string[];
        };
        focusTrack?: string;
        currentIso?: string;
      };

      const ai = getGeminiClient();
      const nowRef =
        typeof currentIso === 'string' && currentIso ? currentIso : new Date().toISOString();
      const year = studentProfile?.year || '1st Year B.Tech';
      const branch = studentProfile?.branch || 'Artificial Intelligence & Data Science';
      const university = studentProfile?.university || 'University of Mumbai';
      const city = studentProfile?.city || 'Mumbai, India';
      const interests =
        Array.isArray(studentProfile?.interests) && studentProfile.interests.length > 0
          ? studentProfile.interests.join(', ')
          : 'AI & Data Science, Tech Hackathons, Business & Case Competitions, Internships';

      const trackFilterNote =
        focusTrack && focusTrack !== 'all'
          ? `Prioritize opportunities matching "${focusTrack}", while still covering the top upcoming items.`
          : 'Include a balanced mix of: (1) Top-institute tech & AI/DS hackathons (IIT Bombay, IIT Delhi, IIT Madras, NITs, BITS, Mumbai colleges like VJTI/SPIT), (2) Business, strategy, and product case competitions from top institutes/organizations (IIMs, IIT E-Cells, Flipkart, Unstop), (3) Global/national organization hackathons (Google, Microsoft, Amazon, SIH, Kaggle, MLH, Devfolio), and (4) 1st-year/undergrad-friendly internships, research internships, or open-source fellowship programs.';

      // Pass 1: Live Google Search Grounding to fetch current real-world opportunities
      const searchPrompt = `Current date: ${nowRef}.
Find 8 to 10 REAL, current or upcoming hackathons, business/case competitions, AI/DS challenges, and student internship or fellowship opportunities relevant for a ${year} student in ${branch} at ${university} (${city}).
Interests: ${interests}.
${trackFilterNote}

For each opportunity found from live search results, capture:
- Exact official name and organizing institute or company
- Official registration deadline or expected seasonal registration window (relative to ${nowRef})
- Online vs Mumbai/Hybrid/In-person mode
- Official URL if found
- Eligibility for 1st-year engineering undergraduates
- Specific technical, analytical, or business prerequisites a 1st-year B.Tech AI & DS student needs to participate effectively.`;

      const groundedResponse = await runWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: searchPrompt,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      const groundedNotes = (groundedResponse.text ?? '').trim();
      const rawChunks = groundedResponse.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const groundingSources: Array<{ title: string; uri: string }> = [];
      const seenUris = new Set<string>();
      for (const chunk of rawChunks) {
        const uri = chunk?.web?.uri;
        const title = chunk?.web?.title;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          groundingSources.push({ title: title || uri, uri });
        }
      }

      // Pass 2: Structure the grounded search findings into clean typed JSON with tailored 1st-year prerequisites
      const structurePrompt = `Current date: ${nowRef}.
Student profile: ${year} ${branch} student at ${university} (${city}).

Using ONLY the verified live research notes and source links below, produce a JSON array of 8 to 10 opportunities.
Requirements for every item:
- "category" MUST be one of: "tech_hackathon", "business_hackathon", "ai_ds_challenge", "internship".
- "tier" MUST be one of: "Top Institute", "Global Organization", "National Flagship", "Industry & Startup".
- "deadlineIso": YYYY-MM-DD if a concrete upcoming registration date is known; otherwise empty string "".
- "deadlineDisplay": concise readable deadline or window (e.g., "Dec 18, 2026" or "Rolling / Winter 2026").
- "sourceUrl": pick the most relevant real URL from the Verified Sources list below if one matches, else empty string "". Never invent fake URLs.
- "prerequisites": tailor specifically for a 1st-year B.Tech AI & Data Science student:
  * "mustHaveSkills": 3 to 4 concrete, actionable prerequisite skills or concepts they need before entering (e.g. "Python basics & pandas DataFrames", "Git & GitHub workflow", "Basic problem-structuring & slide deck design").
  * "goodToKnow": 2 to 3 bonus skills that boost competitiveness.
  * "prepTimeHint": realistic prep window (e.g. "Weekend prep (6-8 hrs)", "1-2 weeks prep", "Start now (3-4 weeks)").
  * "firstYearReadiness": one of "Beginner Friendly", "Team Recommended", "Stretch Goal".
  * "quickPrepTip": one concise, encouraging 1-sentence tip tailored to a 1st-year AI & DS undergrad.

Verified Sources:
${JSON.stringify(groundingSources.slice(0, 20))}

Live Research Notes:
${groundedNotes.slice(0, 12000)}`;

      const structuredResponse = await runWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: structurePrompt,
          config: {
            systemInstruction:
              'You are Kairo, a sharp Jarvis-inspired assistant addressing the user as "Boss". Format live-researched hackathons, business competitions, and internships into clean structured JSON with accurate, practical prerequisites for a 1st-year B.Tech AI & DS student. Make quickPrepTip speak directly to "Boss". Never invent URLs not present in the provided sources.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                  organizer: { type: Type.STRING },
                  category: { type: Type.STRING },
                  tier: { type: Type.STRING },
                  locationMode: { type: Type.STRING },
                  deadlineIso: { type: Type.STRING },
                  deadlineDisplay: { type: Type.STRING },
                  eligibility: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  sourceUrl: { type: Type.STRING },
                  sourceName: { type: Type.STRING },
                  prerequisites: {
                    type: Type.OBJECT,
                    properties: {
                      mustHaveSkills: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      goodToKnow: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      prepTimeHint: { type: Type.STRING },
                      firstYearReadiness: { type: Type.STRING },
                      quickPrepTip: { type: Type.STRING },
                    },
                    required: [
                      'mustHaveSkills',
                      'goodToKnow',
                      'prepTimeHint',
                      'firstYearReadiness',
                      'quickPrepTip',
                    ],
                  },
                },
                required: [
                  'id',
                  'title',
                  'organizer',
                  'category',
                  'tier',
                  'locationMode',
                  'deadlineDisplay',
                  'eligibility',
                  'summary',
                  'prerequisites',
                ],
              },
            },
          },
        })
      );

      const rawJson = (structuredResponse.text ?? '[]').trim();
      const parsed = JSON.parse(rawJson);
      const opportunities = Array.isArray(parsed)
        ? parsed.map((item: Record<string, unknown>, idx: number) => ({
            ...item,
            id: String(item.id || `opp-${idx}-${Date.now()}`),
            deadlineIso:
              typeof item.deadlineIso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.deadlineIso)
                ? item.deadlineIso.slice(0, 10)
                : null,
            sourceUrl:
              typeof item.sourceUrl === 'string' && /^https?:\/\//i.test(item.sourceUrl)
                ? item.sourceUrl
                : undefined,
          }))
        : [];

      return res.json({
        opportunities,
        groundingSources: groundingSources.slice(0, 12),
        fetchedAtIso: new Date().toISOString(),
      });
    } catch (err) {
      const { status, message } = formatApiError(err);
      return res.status(status).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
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
    console.log(`Kairo server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
