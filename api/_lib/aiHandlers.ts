import { GoogleGenAI, Type } from '@google/genai';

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

const GEMINI_MODEL_CHAIN = [
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;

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

function isLinkedInSender(from: string): boolean {
  return /@([a-z0-9-]+\.)?linkedin\.com/i.test(from || '') || /linkedin\.com/i.test(from || '');
}

function sanitizeHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function isSafePublicFetchUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    // Block localhost, loopback, private IPv4/IPv6, link-local metadata endpoints
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('[') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchPublicPagePreview(rawUrl: string): Promise<string> {
  const safeUrl = isSafePublicFetchUrl(rawUrl);
  if (!safeUrl) return '';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  try {
    const resp = await fetch(safeUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; KairoBot/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!resp.ok) return '';
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return '';
    const html = (await resp.text()).slice(0, 120000);

    const pickMeta = (regex: RegExp) => {
      const match = html.match(regex);
      return match?.[1]?.replace(/\s+/g, ' ').trim() || '';
    };

    const title =
      pickMeta(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
      pickMeta(/<title[^>]*>([^<]+)<\/title>/i);
    const desc =
      pickMeta(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
      pickMeta(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);

    return [title ? `Page Title: ${title}` : '', desc ? `Page Description: ${desc}` : '']
      .filter(Boolean)
      .join('\n')
      .slice(0, 1200);
  } catch {
    return '';
  } finally {
    clearTimeout(timeoutId);
  }
}

async function generateJsonWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  }
): Promise<string> {
  let lastError: unknown;

  for (const model of GEMINI_MODEL_CHAIN) {
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema,
          },
        });
        return (response.text ?? '').trim();
      } catch (err: unknown) {
        lastError = err;
        const status = (err as { status?: number })?.status;
        const msg = String((err as { message?: string })?.message || '');
        const isAuthOrBadReq =
          status === 400 || status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg);
        if (isAuthOrBadReq) {
          throw err;
        }
        const isModelNotFound = status === 404 || /NOT_FOUND|not found|not supported/i.test(msg);
        const isQuotaOrOverload =
          status === 429 || status === 503 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg);

        if (isModelNotFound) {
          // Immediately try next fallback model
          break;
        }
        if (isQuotaOrOverload && attempt === 0) {
          // Short backoff once, then try next fallback model
          await new Promise((resolve) => setTimeout(resolve, 600));
          break;
        }
        if (attempt < 1) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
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
      message:
        'Gemini Free Tier rate limit hit momentarily. Your cached data remains active — wait a minute and use Force Refresh.',
    };
  }
  return {
    status: e?.status && e.status >= 400 && e.status < 600 ? e.status : 500,
    message: msg,
  };
}

// 1. Batched Google Classroom Email Analysis (STRICTLY classroom.google.com only)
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
        subject: String(email.subject || '').slice(0, 200),
        date: String(email.date || '').slice(0, 60),
        text: String(email.body || email.snippet || '').slice(0, 900),
      }));

    if (classroomEmails.length === 0) {
      sendJson(res, 200, { analyses: [] });
      return;
    }

    const ai = getGeminiClient();
    const tz = typeof timezone === 'string' && timezone ? timezone.slice(0, 80) : 'UTC';
    const nowRef =
      typeof currentIso === 'string' && currentIso ? currentIso.slice(0, 40) : new Date().toISOString();

    const prompt = `Now: ${nowRef} (${tz}).
Analyze this batch of Google Classroom notification emails in ONE pass.
For each email:
- summary: concise 1-2 sentence plain-English summary (course + task/update).
- category: "assignment" | "deadline_change" | "announcement" | "material" | "grade" | "other".
- actionRequired: boolean.
- hasEvent: true ONLY if a concrete due date/exam/quiz/session date exists; else false.
- startIso: YYYY-MM-DD (if isAllDay=true) or YYYY-MM-DDTHH:mm:ss in ${tz}.

Emails:
${JSON.stringify(classroomEmails)}`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You extract concise student summaries and concrete deadline dates strictly from Google Classroom notification emails. Never invent dates not present in the emails.',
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
    });

    const parsed = JSON.parse(rawText || '[]');
    sendJson(res, 200, { analyses: Array.isArray(parsed) ? parsed : [] });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 2. Single-Batch LinkedIn Alert Email Extraction (STRICTLY linkedin.com only)
export async function handleExtractLinkedInEmails(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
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
        links?: string[];
      }>;
      currentIso?: string;
    };

    const { emails, currentIso } = body;
    if (!Array.isArray(emails) || emails.length === 0) {
      sendJson(res, 200, { opportunities: [], filteredNoiseCount: 0 });
      return;
    }

    const linkedinEmails = emails
      .filter((e) => e && isLinkedInSender(String(e.from || '')))
      .slice(0, 15)
      .map((e) => ({
        id: String(e.id || '').slice(0, 120),
        subject: String(e.subject || '').slice(0, 220),
        date: String(e.date || '').slice(0, 60),
        text: String(e.body || e.snippet || '').slice(0, 1200),
        links: Array.isArray(e.links)
          ? e.links
              .map((l) => sanitizeHttpUrl(l))
              .filter((l): l is string => Boolean(l))
              .slice(0, 6)
          : [],
      }));

    if (linkedinEmails.length === 0) {
      sendJson(res, 200, { opportunities: [], filteredNoiseCount: 0 });
      return;
    }

    const ai = getGeminiClient();
    const nowRef =
      typeof currentIso === 'string' && currentIso ? currentIso.slice(0, 40) : new Date().toISOString();

    const prompt = `Current date: ${nowRef}.
Student: 1st-Year B.Tech Artificial Intelligence & Data Science (AI & DS) at University of Mumbai.
Process these @linkedin.com emails in a SINGLE batch.
DISCARD all social noise (connection requests, profile views, post likes, comments, birthdays, generic job-view digest spam without specific roles, work anniversaries).
EXTRACT ONLY genuine opportunities: hackathons, IIT/IISc/top-institute research internships, tech/AI/DS internships, and business/tech competitions.

For each valid opportunity return:
- emailId: matching email id
- title: clear opportunity title
- organizer: company, IIT/IISc, institute, or platform
- category: "tech_hackathon" | "business_hackathon" | "ai_ds_challenge" | "internship"
- roleOrTrack: e.g. "AI/ML Research Intern", "Data Science Hackathon", "Business Case Track"
- tier: "Top Institute" | "Global Organization" | "National Flagship" | "Industry & Startup"
- locationMode: "Online" | "Hybrid" | "In-Person" | city name
- eligibility: concise eligibility note (highlight if open to 1st-year/undergrads)
- deadlineIso: YYYY-MM-DD if stated, else ""
- deadlineDisplay: readable deadline or "Open / Check Link"
- eventDateIso: YYYY-MM-DD if event date stated, else ""
- eventDateDisplay: readable event date or ""
- sourceUrl: direct application/website URL found in the email text or links array (NEVER invent a URL)
- summary: crisp 1-2 sentence summary
- mustHaveSkills: 3 concrete prerequisites for a 1st-year B.Tech AI & DS student
- goodToKnow: 2 bonus skills
- prepTimeHint: e.g. "Weekend prep (6-8 hrs)"
- firstYearReadiness: "Beginner Friendly" | "Team Recommended" | "Stretch Goal"
- quickPrepTip: 1 concise tactical tip addressing "Boss"

LinkedIn Emails:
${JSON.stringify(linkedinEmails)}`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios, an elite academic & opportunity filter speaking to "Boss". Extract ONLY genuine hackathons, research internships, tech internships, and competitions from LinkedIn emails while discarding all social noise. Never invent URLs.',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            emailId: { type: Type.STRING },
            title: { type: Type.STRING },
            organizer: { type: Type.STRING },
            category: { type: Type.STRING },
            roleOrTrack: { type: Type.STRING },
            tier: { type: Type.STRING },
            locationMode: { type: Type.STRING },
            eligibility: { type: Type.STRING },
            deadlineIso: { type: Type.STRING },
            deadlineDisplay: { type: Type.STRING },
            eventDateIso: { type: Type.STRING },
            eventDateDisplay: { type: Type.STRING },
            sourceUrl: { type: Type.STRING },
            summary: { type: Type.STRING },
            mustHaveSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            goodToKnow: { type: Type.ARRAY, items: { type: Type.STRING } },
            prepTimeHint: { type: Type.STRING },
            firstYearReadiness: { type: Type.STRING },
            quickPrepTip: { type: Type.STRING },
          },
          required: [
            'emailId',
            'title',
            'organizer',
            'category',
            'eligibility',
            'deadlineDisplay',
            'summary',
            'mustHaveSkills',
            'firstYearReadiness',
          ],
        },
      },
    });

    const parsed = JSON.parse(rawText || '[]');
    const items = Array.isArray(parsed) ? parsed : [];
    const opportunities = items.map((item: Record<string, unknown>, idx: number) => {
      const rawCat = String(item.category || 'tech_hackathon');
      const category =
        rawCat === 'tech_hackathon' ||
        rawCat === 'business_hackathon' ||
        rawCat === 'ai_ds_challenge' ||
        rawCat === 'internship'
          ? rawCat
          : 'tech_hackathon';
      const rawReadiness = String(item.firstYearReadiness || 'Team Recommended');
      const firstYearReadiness =
        rawReadiness === 'Beginner Friendly' ||
        rawReadiness === 'Team Recommended' ||
        rawReadiness === 'Stretch Goal'
          ? rawReadiness
          : 'Team Recommended';

      const deadlineIso =
        typeof item.deadlineIso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.deadlineIso)
          ? item.deadlineIso.slice(0, 10)
          : null;
      const eventDateIso =
        typeof item.eventDateIso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.eventDateIso)
          ? item.eventDateIso.slice(0, 10)
          : null;

      return {
        id: `li-${String(item.emailId || idx).replace(/[^a-zA-Z0-9_-]/g, '')}-${idx}`,
        title: String(item.title || 'LinkedIn Opportunity').slice(0, 180),
        organizer: String(item.organizer || 'LinkedIn Alert').slice(0, 120),
        category,
        roleOrTrack: String(item.roleOrTrack || '').slice(0, 100) || undefined,
        tier: String(item.tier || 'Industry & Startup').slice(0, 60),
        locationMode: String(item.locationMode || 'Online / Check Link').slice(0, 60),
        deadlineIso,
        deadlineDisplay: String(item.deadlineDisplay || (deadlineIso || 'Check Link')).slice(0, 60),
        eventDateIso,
        eventDateDisplay: String(item.eventDateDisplay || (eventDateIso || '')).slice(0, 60) || undefined,
        eligibility: String(item.eligibility || 'Check official link for undergrad eligibility').slice(0, 160),
        summary: String(item.summary || '').slice(0, 420),
        sourceUrl: sanitizeHttpUrl(item.sourceUrl),
        sourceName: 'LinkedIn Mail',
        sourceType: 'linkedin_email' as const,
        relevanceScore: 88,
        relevanceTags: ['LinkedIn Mail', firstYearReadiness, String(item.roleOrTrack || 'AI & DS Match')].filter(Boolean),
        prerequisites: {
          mustHaveSkills: Array.isArray(item.mustHaveSkills)
            ? item.mustHaveSkills.slice(0, 4).map((s) => String(s).slice(0, 100))
            : ['Python fundamentals', 'Git & GitHub', 'Problem solving'],
          goodToKnow: Array.isArray(item.goodToKnow)
            ? item.goodToKnow.slice(0, 3).map((s) => String(s).slice(0, 100))
            : ['Basic ML / APIs', 'Clean pitch deck'],
          prepTimeHint: String(item.prepTimeHint || 'Weekend prep (6-8 hrs)').slice(0, 60),
          firstYearReadiness,
          quickPrepTip: String(
            item.quickPrepTip || 'Review the requirements early and lock in your submission form, Boss.'
          ).slice(0, 220),
        },
      };
    });

    sendJson(res, 200, {
      opportunities,
      filteredNoiseCount: Math.max(0, linkedinEmails.length - opportunities.length),
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 3. Quick-Paste LinkedIn Post / URL Extractor
export async function handleExtractQuickPaste(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!assertPostMethod(req, res)) return;
  try {
    const body = getJsonBody(req) as {
      text?: string;
      url?: string;
      currentIso?: string;
    };

    const rawText = typeof body.text === 'string' ? body.text.trim().slice(0, 6000) : '';
    const cleanUrl = sanitizeHttpUrl(body.url);

    if (!rawText && !cleanUrl) {
      sendJson(res, 400, { error: 'Paste a LinkedIn post, opportunity text, or registration URL first.' });
      return;
    }

    let urlPreview = '';
    if (cleanUrl) {
      urlPreview = await fetchPublicPagePreview(cleanUrl);
    }

    const ai = getGeminiClient();
    const nowRef =
      typeof body.currentIso === 'string' && body.currentIso
        ? body.currentIso.slice(0, 40)
        : new Date().toISOString();

    const prompt = `Current date: ${nowRef}.
Student: 1st-Year B.Tech AI & Data Science (University of Mumbai).
Extract a structured hackathon, internship, or competition card from the pasted LinkedIn post / URL below.
Return clean JSON with:
- title, organizer, category ("tech_hackathon" | "business_hackathon" | "ai_ds_challenge" | "internship")
- roleOrTrack, tier ("Top Institute" | "Global Organization" | "National Flagship" | "Industry & Startup")
- locationMode, eligibility
- deadlineIso (YYYY-MM-DD if stated else ""), deadlineDisplay
- eventDateIso (YYYY-MM-DD if stated else ""), eventDateDisplay
- sourceUrl (prefer explicit registration/application link in the post, otherwise use the provided URL)
- summary (1-2 crisp sentences)
- mustHaveSkills (3-4 skills for a 1st-year AI & DS student)
- goodToKnow (2-3 bonus skills)
- prepTimeHint, firstYearReadiness ("Beginner Friendly" | "Team Recommended" | "Stretch Goal")
- quickPrepTip (1 concise sentence addressing "Boss")

Provided URL: ${cleanUrl || 'None'}
URL Metadata Preview:
${urlPreview || 'None'}

Pasted Post Content:
${rawText || 'No raw text pasted — infer cleanly from URL and metadata above.'}`;

    const rawJson = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios extracting an opportunity card from a student-pasted LinkedIn post or link. Address "Boss" in quickPrepTip. Never invent fake URLs.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          organizer: { type: Type.STRING },
          category: { type: Type.STRING },
          roleOrTrack: { type: Type.STRING },
          tier: { type: Type.STRING },
          locationMode: { type: Type.STRING },
          eligibility: { type: Type.STRING },
          deadlineIso: { type: Type.STRING },
          deadlineDisplay: { type: Type.STRING },
          eventDateIso: { type: Type.STRING },
          eventDateDisplay: { type: Type.STRING },
          sourceUrl: { type: Type.STRING },
          summary: { type: Type.STRING },
          mustHaveSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
          goodToKnow: { type: Type.ARRAY, items: { type: Type.STRING } },
          prepTimeHint: { type: Type.STRING },
          firstYearReadiness: { type: Type.STRING },
          quickPrepTip: { type: Type.STRING },
        },
        required: [
          'title',
          'organizer',
          'category',
          'eligibility',
          'deadlineDisplay',
          'summary',
          'mustHaveSkills',
          'firstYearReadiness',
        ],
      },
    });

    const item = JSON.parse(rawJson || '{}') as Record<string, unknown>;
    const rawCat = String(item.category || 'tech_hackathon');
    const category =
      rawCat === 'tech_hackathon' ||
      rawCat === 'business_hackathon' ||
      rawCat === 'ai_ds_challenge' ||
      rawCat === 'internship'
        ? rawCat
        : 'tech_hackathon';
    const rawReadiness = String(item.firstYearReadiness || 'Team Recommended');
    const firstYearReadiness =
      rawReadiness === 'Beginner Friendly' ||
      rawReadiness === 'Team Recommended' ||
      rawReadiness === 'Stretch Goal'
        ? rawReadiness
        : 'Team Recommended';

    const deadlineIso =
      typeof item.deadlineIso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.deadlineIso)
        ? item.deadlineIso.slice(0, 10)
        : null;
    const eventDateIso =
      typeof item.eventDateIso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.eventDateIso)
        ? item.eventDateIso.slice(0, 10)
        : null;

    const opportunity = {
      id: `paste-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: String(item.title || 'Saved LinkedIn Opportunity').slice(0, 180),
      organizer: String(item.organizer || 'LinkedIn Post').slice(0, 120),
      category,
      roleOrTrack: String(item.roleOrTrack || '').slice(0, 100) || undefined,
      tier: String(item.tier || 'Top Institute').slice(0, 60),
      locationMode: String(item.locationMode || 'Online / Check Link').slice(0, 60),
      deadlineIso,
      deadlineDisplay: String(item.deadlineDisplay || (deadlineIso || 'Check Link')).slice(0, 60),
      eventDateIso,
      eventDateDisplay: String(item.eventDateDisplay || (eventDateIso || '')).slice(0, 60) || undefined,
      eligibility: String(item.eligibility || 'Open to undergraduates').slice(0, 160),
      summary: String(item.summary || rawText.slice(0, 220)).slice(0, 420),
      sourceUrl: sanitizeHttpUrl(item.sourceUrl) || cleanUrl,
      sourceName: 'Quick-Paste LinkedIn',
      sourceType: 'quick_paste' as const,
      relevanceScore: 95,
      relevanceTags: ['Quick-Paste', firstYearReadiness, String(item.roleOrTrack || 'Saved Pick')].filter(Boolean),
      prerequisites: {
        mustHaveSkills: Array.isArray(item.mustHaveSkills)
          ? item.mustHaveSkills.slice(0, 4).map((s) => String(s).slice(0, 100))
          : ['Python basics', 'Git & GitHub', 'Problem structuring'],
        goodToKnow: Array.isArray(item.goodToKnow)
          ? item.goodToKnow.slice(0, 3).map((s) => String(s).slice(0, 100))
          : ['API integration', 'Demo pitch deck'],
        prepTimeHint: String(item.prepTimeHint || 'Weekend prep (6-8 hrs)').slice(0, 60),
        firstYearReadiness,
        quickPrepTip: String(
          item.quickPrepTip || 'Lock in your registration early and pin the countdown, Boss.'
        ).slice(0, 220),
      },
    };

    sendJson(res, 200, { opportunity });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 4. Assignment Summarizer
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
${String(description || 'No detailed instructions provided.').slice(0, 3000)}`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios, a sharp, composed, Jarvis-inspired personal engineering assistant who addresses the user as "Boss". Produce crisp, tactical, scannable assignment breakdowns without fluff.',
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
    });

    const parsed = JSON.parse(rawText || '{}');
    sendJson(res, 200, { summary: parsed });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 5. Daily Focus Briefing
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
    const safeAssignments = Array.isArray(assignments) ? assignments.slice(0, 10) : [];
    const safeEmails = Array.isArray(emailSummaries) ? emailSummaries.slice(0, 6) : [];
    const safeEvents = Array.isArray(calendarEvents) ? calendarEvents.slice(0, 8) : [];
    const nowRef =
      typeof currentIso === 'string' && currentIso ? currentIso.slice(0, 40) : new Date().toISOString();

    const prompt = `Current time: ${nowRef}.
Create a crisp, motivating daily time-management briefing for a 1st-year B.Tech AI & DS student based ONLY on their real Google Classroom assignments, Classroom email updates, and upcoming Google Calendar events.

Pending Assignments:
${JSON.stringify(safeAssignments)}

Recent Classroom Email Summaries:
${JSON.stringify(safeEmails)}

Upcoming Calendar Events:
${JSON.stringify(safeEvents)}

Keep it concise, tactical, and encouraging.`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios, a composed, sharp, Jarvis-inspired personal AI assistant speaking directly to "Boss" (a 1st-year B.Tech AI & Data Science student). Naturally address them as "Boss", stay concise and practical, reference actual assignment titles and times, and never invent tasks that were not provided.',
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
    });

    const parsed = JSON.parse(rawText || '{}');
    sendJson(res, 200, { briefing: parsed });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 6. Daily 3-Question GATE CS & DA Warmup Drill (1 General Aptitude + 1 Engineering Math + 1 Core CS/DA)
export async function handleGateDailyDrill(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!assertPostMethod(req, res)) return;
  try {
    const body = getJsonBody(req) as {
      dateKey?: string;
      focusTopics?: string[];
    };

    const dateKey =
      typeof body.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateKey)
        ? body.dateKey
        : new Date().toISOString().slice(0, 10);
    const focusTopics = Array.isArray(body.focusTopics)
      ? body.focusTopics.slice(0, 5).map((t) => String(t).slice(0, 80))
      : [];

    const ai = getGeminiClient();
    const prompt = `Date: ${dateKey}.
Generate an authentic 3-question daily GATE CS & DA warmup mini-drill for a 1st-year B.Tech AI & Data Science student targeting GATE 2029/2030.
${focusTopics.length > 0 ? `Student is currently studying: ${focusTopics.join(', ')}. Incorporate one if helpful.` : ''}

EXACTLY 3 questions in this exact order:
1. Question 1 — section: "General Aptitude", questionType: "MCQ" (4 options labeled A, B, C, D; correctAnswer is a single letter like "B").
2. Question 2 — section: "Engineering Mathematics", questionType: "NAT" (Numerical Answer Type — options MUST be an empty array []; correctAnswer is an exact integer or clean decimal string like "12" or "0.25", unambiguous, solvable without a calculator).
3. Question 3 — section: "Core CS & DA", questionType: "MSQ" (Multiple Select Question — 4 options labeled A, B, C, D where 2 or 3 options are correct; correctAnswer is comma-separated uppercase letters sorted alphabetically like "A,C"). Cover Programming/DS, Algorithms, Probability/Linear Algebra, DBMS, or ML fundamentals accessible to a sharp 1st-year undergrad.

For EVERY question include:
- id: "q1" | "q2" | "q3"
- section: "General Aptitude" | "Engineering Mathematics" | "Core CS & DA"
- subject: specific GATE subject name
- topic: specific topic name
- questionType: "MCQ" | "MSQ" | "NAT"
- marks: 1 or 2
- prompt: crystal-clear, mathematically verified question text
- options: array of { label: "A"|"B"|"C"|"D", text: string } (empty array [] for NAT)
- correctAnswer: exact verified answer ("B", "12", or "A,C")
- explanation: clear step-by-step derivation double-checked for arithmetic accuracy
- keyFormula: concise 1-line formula or rule worth saving in a Mistake Notebook`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios, an IIT-caliber GATE CS & DA mentor speaking to "Boss". Double-check every arithmetic calculation, probability, recurrence, and option letter so every answer and explanation is 100% mathematically accurate.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          dateKey: { type: Type.STRING },
          dailyNote: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                section: { type: Type.STRING },
                subject: { type: Type.STRING },
                topic: { type: Type.STRING },
                questionType: { type: Type.STRING },
                marks: { type: Type.INTEGER },
                prompt: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      text: { type: Type.STRING },
                    },
                    required: ['label', 'text'],
                  },
                },
                correctAnswer: { type: Type.STRING },
                explanation: { type: Type.STRING },
                keyFormula: { type: Type.STRING },
              },
              required: [
                'id',
                'section',
                'subject',
                'topic',
                'questionType',
                'marks',
                'prompt',
                'options',
                'correctAnswer',
                'explanation',
                'keyFormula',
              ],
            },
          },
        },
        required: ['dateKey', 'dailyNote', 'questions'],
      },
    });

    const parsed = JSON.parse(rawText || '{}');
    sendJson(res, 200, {
      drill: {
        dateKey,
        dailyNote: String(parsed.dailyNote || 'Three sharp reps to keep your GATE CS & DA edge sharp, Boss.'),
        questions: Array.isArray(parsed.questions) ? parsed.questions.slice(0, 3) : [],
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}
