import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

export interface ApiRequest {
  method?: string;
  body?: unknown;
}

export interface ApiResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(chunk?: string): unknown;
  status?: (code: number) => ApiResponse;
  json?: (data: unknown) => unknown;
}

export function sendJson(res: ApiResponse, status: number, payload: unknown): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const chained = res.status(status);
    if (typeof chained?.json === 'function') {
      chained.json(payload);
      return;
    }
    res.json(payload);
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function getJsonBody(req: ApiRequest): Record<string, unknown> {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
}

export function assertPostMethod(req: ApiRequest, res: ApiResponse): boolean {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method not allowed. Use POST.' });
    return false;
  }
  return true;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Vercel Project Settings > Environment Variables (or AI Studio Settings > Secrets) and redeploy.'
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
      message:
        'Invalid or unauthorized Gemini API key. Verify GEMINI_API_KEY in your server environment variables.',
    };
  }
  if (e?.status === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
    return {
      status: 429,
      message: 'AI quota reached temporarily. Please wait a moment and try again.',
    };
  }
  return {
    status: e?.status && e.status >= 400 && e.status < 600 ? e.status : 500,
    message: msg,
  };
}

export async function handleAnalyzeEmails(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!assertPostMethod(req, res)) return;
  try {
    const body = getJsonBody(req) as {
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

    const { emails, timezone, currentIso } = body;

    if (!Array.isArray(emails) || emails.length === 0) {
      sendJson(res, 200, { analyses: [] });
      return;
    }

    // Strict server-side enforcement: only process emails from classroom.google.com
    const classroomEmails = emails
      .filter((email) => email && isClassroomSender(String(email.from || '')))
      .slice(0, 15)
      .map((email) => ({
        id: String(email.id || '').slice(0, 120),
        from: String(email.from || '').slice(0, 200),
        subject: String(email.subject || '').slice(0, 260),
        date: String(email.date || '').slice(0, 100),
        body: String(email.body || email.snippet || '').slice(0, 1800),
      }));

    if (classroomEmails.length === 0) {
      sendJson(res, 200, { analyses: [] });
      return;
    }

    const ai = getGeminiClient();
    const tz = typeof timezone === 'string' && timezone ? timezone.slice(0, 80) : 'UTC';
    const nowRef =
      typeof currentIso === 'string' && currentIso ? currentIso.slice(0, 40) : new Date().toISOString();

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
    sendJson(res, 200, { analyses: Array.isArray(parsed) ? parsed : [] });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

export async function handleSummarizeAssignment(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!assertPostMethod(req, res)) return;
  try {
    const body = getJsonBody(req) as {
      title?: string;
      courseName?: string;
      description?: string;
      dueDate?: string | null;
      maxPoints?: number | null;
      materialTitles?: string[];
    };

    const { title, courseName, description, dueDate, maxPoints, materialTitles } = body;

    if (!title || typeof title !== 'string') {
      sendJson(res, 400, { error: 'Assignment title is required.' });
      return;
    }

    const ai = getGeminiClient();
    const safeMaterials = Array.isArray(materialTitles)
      ? materialTitles.slice(0, 12).map((m) => String(m).slice(0, 140))
      : [];

    const prompt = `Summarize this Google Classroom assignment for a student so they can plan their time easily.

Course: ${String(courseName || 'Course').slice(0, 140)}
Title: ${title.slice(0, 260)}
Due Date: ${dueDate ? String(dueDate).slice(0, 80) : 'No due date set'}
Points: ${maxPoints != null ? `${Number(maxPoints)} pts` : 'Ungraded / Not specified'}
Attached Materials: ${safeMaterials.length > 0 ? safeMaterials.join(', ') : 'None'}
Instructions:
${String(description || 'No detailed instructions provided.').slice(0, 3500)}`;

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
    sendJson(res, 200, { summary: parsed });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

export async function handleDailyBriefing(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!assertPostMethod(req, res)) return;
  try {
    const body = getJsonBody(req) as {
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

    const { assignments, emailSummaries, calendarEvents, currentIso } = body;

    const ai = getGeminiClient();
    const safeAssignments = Array.isArray(assignments) ? assignments.slice(0, 12) : [];
    const safeEmails = Array.isArray(emailSummaries) ? emailSummaries.slice(0, 8) : [];
    const safeEvents = Array.isArray(calendarEvents) ? calendarEvents.slice(0, 10) : [];
    const nowRef =
      typeof currentIso === 'string' && currentIso ? currentIso.slice(0, 40) : new Date().toISOString();

    const prompt = `Current time: ${nowRef}.
Create a crisp, motivating daily time-management briefing for a student based ONLY on their real Google Classroom assignments, Google Classroom email updates, and upcoming Google Calendar events.

Pending / Upcoming Assignments:
${JSON.stringify(safeAssignments)}

Recent Classroom Email Summaries:
${JSON.stringify(safeEmails)}

Upcoming Calendar Events:
${JSON.stringify(safeEvents)}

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
    sendJson(res, 200, { briefing: parsed });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

export async function handleDiscoverOpportunities(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  if (!assertPostMethod(req, res)) return;
  try {
    const body = getJsonBody(req) as {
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

    const { studentProfile, focusTrack, currentIso } = body;

    const ai = getGeminiClient();
    const nowRef =
      typeof currentIso === 'string' && currentIso ? currentIso.slice(0, 40) : new Date().toISOString();
    const year = String(studentProfile?.year || '1st Year B.Tech').slice(0, 80);
    const branch = String(
      studentProfile?.branch || 'Artificial Intelligence & Data Science'
    ).slice(0, 120);
    const university = String(studentProfile?.university || 'University of Mumbai').slice(0, 120);
    const city = String(studentProfile?.city || 'Mumbai, India').slice(0, 80);
    const interests =
      Array.isArray(studentProfile?.interests) && studentProfile.interests.length > 0
        ? studentProfile.interests
            .slice(0, 10)
            .map((i) => String(i).slice(0, 60))
            .join(', ')
        : 'AI & Data Science, Tech Hackathons, Business & Case Competitions, Internships';

    const safeTrack = typeof focusTrack === 'string' ? focusTrack.slice(0, 60) : 'all';
    const trackFilterNote =
      safeTrack && safeTrack !== 'all'
        ? `Prioritize opportunities matching "${safeTrack}", while still covering the top upcoming items.`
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
      if (uri && /^https?:\/\//i.test(uri) && !seenUris.has(uri)) {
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

    sendJson(res, 200, {
      opportunities,
      groundingSources: groundingSources.slice(0, 12),
      fetchedAtIso: new Date().toISOString(),
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}
