import { GoogleGenAI, Type } from '@google/genai';
import { guardAiRequest } from './aiSecurity.js';

export interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
}

export interface ApiResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(chunk?: string): unknown;
  status?: (code: number) => ApiResponse;
  json?: (data: unknown) => unknown;
}

const GEMINI_MODEL_CHAIN = [
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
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

class AiConfigError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'AI_CONFIG_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

class AiValidationError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getGeminiClient(): GoogleGenAI {
  const rawKey = process.env.GEMINI_API_KEY;
  const apiKey = typeof rawKey === 'string' ? rawKey.trim().replace(/^["']|["']$/g, '') : '';

  if (!apiKey || /^MY_GEMINI_API_KEY$/i.test(apiKey) || /^your[_-]?api[_-]?key/i.test(apiKey)) {
    console.error('[Helios][ai] Missing GEMINI_API_KEY in server runtime environment.');
    throw new AiConfigError(
      500,
      'Missing GEMINI_API_KEY: add a valid Gemini API key in Settings > Secrets (or server environment variables) and retry.',
      'MISSING_GEMINI_API_KEY'
    );
  }

  // Guard against accidentally passing a Google OAuth Bearer token instead of a Gemini API key
  if (/^(ya29\.|Bearer\s+)/i.test(apiKey)) {
    console.error(
      '[Helios][ai] Invalid GEMINI_API_KEY: detected OAuth access token format instead of Gemini API key.'
    );
    throw new AiConfigError(
      401,
      'Invalid GEMINI_API_KEY: value appears to be an OAuth access token instead of a Gemini API key. Update Settings > Secrets and retry.',
      'INVALID_GEMINI_API_KEY'
    );
  }

  // Always authenticate via server-side GEMINI_API_KEY (x-goog-api-key) — never forward user OAuth Bearer headers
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

function stripMarkdownJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function generateJsonWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: string;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
    endpointLabel?: string;
    validator?: (cleanedText: string) => void;
  }
): Promise<string> {
  const label = params.endpointLabel || 'ai-json';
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

        const finishReason = String(response.candidates?.[0]?.finishReason || 'UNKNOWN');
        const cleanedText = stripMarkdownJsonFences(response.text ?? '');

        if (finishReason === 'MAX_TOKENS') {
          const reason = `Response truncated before completion (finishReason: MAX_TOKENS, model: ${model}).`;
          console.error(`[Helios][${label}] ${reason}`, {
            attempt: attempt + 1,
            rawLength: cleanedText.length,
          });
          throw new AiValidationError(502, 'AI_TRUNCATED_RESPONSE', reason);
        }

        if (!cleanedText) {
          const blockReason = String(
            (response as { promptFeedback?: { blockReason?: string } }).promptFeedback?.blockReason || ''
          );
          const detail = blockReason ? `${finishReason}, blockReason: ${blockReason}` : finishReason;
          const reason = `Empty AI response from ${model} (finishReason: ${detail}).`;
          console.error(`[Helios][${label}] ${reason}`, { attempt: attempt + 1 });
          throw new AiValidationError(502, 'AI_EMPTY_RESPONSE', reason);
        }

        if (params.validator) {
          try {
            params.validator(cleanedText);
          } catch (validationErr) {
            const reason =
              validationErr instanceof Error
                ? validationErr.message
                : 'AI response failed completeness validation.';
            console.error(`[Helios][${label}] Response validation failed:`, {
              model,
              attempt: attempt + 1,
              finishReason,
              reason,
              rawLength: cleanedText.length,
              rawPreview: cleanedText.slice(0, 240),
            });
            throw validationErr instanceof AiValidationError
              ? validationErr
              : new AiValidationError(502, 'AI_MALFORMED_JSON', reason);
          }
        }

        return cleanedText;
      } catch (err: unknown) {
        lastError = err;
        if (err instanceof AiValidationError) {
          // Retry once on same model, then fall back to next model in chain
          if (attempt < 1) {
            await new Promise((resolve) => setTimeout(resolve, 350));
          }
          continue;
        }

        const status = (err as { status?: number })?.status;
        const msg = String((err as { message?: string })?.message || '');
        const isAuthOrBadReq =
          status === 400 || status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg);
        if (isAuthOrBadReq) {
          console.error(`[Helios][${label}] Gemini auth/request error on ${model}:`, {
            status: status ?? 'unknown',
            message: msg.slice(0, 200),
          });
          throw err;
        }
        const isModelNotFound = status === 404 || /NOT_FOUND|not found|not supported/i.test(msg);
        const isQuotaOrOverload =
          status === 429 || status === 503 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg);

        console.error(`[Helios][${label}] Model call failed on ${model} (attempt ${attempt + 1}):`, {
          status: status ?? 'unknown',
          message: msg.slice(0, 200),
        });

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

function formatApiError(err: unknown): { status: number; message: string; code?: string } {
  if (err instanceof AiConfigError) {
    return { status: err.status, message: err.message, code: err.code };
  }
  if (err instanceof AiValidationError) {
    return { status: err.status, message: err.message, code: err.code };
  }

  const e = err as { status?: number; message?: string };
  const rawMsg = typeof e?.message === 'string' ? e.message.trim() : '';

  // Try extracting structured error info if @google/genai embedded a JSON payload in err.message
  let parsedStatus: number | undefined = typeof e?.status === 'number' ? e.status : undefined;
  let parsedCodeStr = '';
  let parsedInnerMsg = '';

  if (rawMsg.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMsg) as {
        error?: {
          code?: number;
          status?: string;
          message?: string;
          details?: Array<{ reason?: string }>;
        };
      };
      if (typeof parsed?.error?.code === 'number') {
        parsedStatus = parsedStatus || parsed.error.code;
      }
      parsedCodeStr = [
        parsed?.error?.status || '',
        ...(Array.isArray(parsed?.error?.details)
          ? parsed.error.details.map((d) => d?.reason || '')
          : []),
      ].join(' ');
      parsedInnerMsg = typeof parsed?.error?.message === 'string' ? parsed.error.message : '';
    } catch {
      // Ignore JSON parse failure and sanitize below
    }
  }

  const combined = `${rawMsg} ${parsedCodeStr} ${parsedInnerMsg}`;

  if (/ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(combined)) {
    return {
      status: 401,
      code: 'INVALID_GEMINI_API_KEY',
      message:
        'Invalid GEMINI_API_KEY (ACCESS_TOKEN_TYPE_UNSUPPORTED): open Settings > Secrets and select a valid Gemini API key (with Generative Language API enabled), then click Retry Brief.',
    };
  }

  if (
    parsedStatus === 401 ||
    parsedStatus === 403 ||
    /UNAUTHENTICATED|API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(combined)
  ) {
    return {
      status: parsedStatus === 403 ? 403 : 401,
      code: 'INVALID_GEMINI_API_KEY',
      message:
        'Invalid GEMINI_API_KEY: Gemini API authentication failed. Verify GEMINI_API_KEY in Settings > Secrets (or server environment variables), then click Retry Brief.',
    };
  }

  if (parsedStatus === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(combined)) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      message:
        'Gemini Free Tier rate limit hit momentarily. Your cached data remains active — wait a minute and click Retry Brief.',
    };
  }

  if (parsedStatus === 404 || /NOT_FOUND/i.test(combined)) {
    return {
      status: 404,
      code: 'MODEL_UNAVAILABLE',
      message: 'The configured AI model is temporarily unavailable. Please retry in a moment.',
    };
  }

  const safeStatus =
    parsedStatus && parsedStatus >= 400 && parsedStatus < 600 ? parsedStatus : 500;

  // Never dump raw JSON blobs or stack traces to the frontend
  const looksTechnical =
    !rawMsg ||
    rawMsg.startsWith('{') ||
    rawMsg.includes('"@type"') ||
    rawMsg.includes('google.rpc') ||
    rawMsg.length > 260;

  return {
    status: safeStatus,
    message: looksTechnical
      ? 'Helios could not reach the AI service right now. Please try Retry Brief again shortly.'
      : rawMsg,
  };
}

// 1. Batched Google Classroom Email Analysis (STRICTLY classroom.google.com only)
export async function handleAnalyzeEmails(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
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
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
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
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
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
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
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

interface ValidatedDailyBriefing {
  headline: string;
  focusSummary: string;
  topPriorities: Array<{
    title: string;
    reason: string;
    suggestedBlock: string;
  }>;
  tip: string;
}

function parseAndValidateDailyBriefing(rawText: string): ValidatedDailyBriefing {
  const cleaned = stripMarkdownJsonFences(rawText || '');
  if (!cleaned) {
    throw new AiValidationError(
      502,
      'AI_EMPTY_RESPONSE',
      'Empty AI response: Gemini returned no daily briefing content.'
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const parseMsg = err instanceof Error ? err.message : 'invalid syntax';
    throw new AiValidationError(
      502,
      'BRIEFING_INVALID',
      `Malformed JSON in daily briefing response (${parseMsg}).`
    );
  }

  // Unwrap accidental envelope ({ briefing: { ... } }) or single-element array ([{ ... }])
  if (Array.isArray(parsed) && parsed.length === 1 && parsed[0] && typeof parsed[0] === 'object') {
    parsed = parsed[0];
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    'briefing' in (parsed as Record<string, unknown>) &&
    (parsed as Record<string, unknown>).briefing &&
    typeof (parsed as Record<string, unknown>).briefing === 'object'
  ) {
    parsed = (parsed as Record<string, unknown>).briefing;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AiValidationError(
      502,
      'BRIEFING_INVALID',
      'Malformed JSON field: root daily briefing must be a JSON object.'
    );
  }

  const obj = parsed as Record<string, unknown>;
  const errorSignatureRe =
    /ACCESS_TOKEN_TYPE_UNSUPPORTED|UNAUTHENTICATED|API_KEY_INVALID|google\.rpc/i;

  const headline = typeof obj.headline === 'string' ? obj.headline.trim() : '';
  if (!headline || headline.startsWith('{') || errorSignatureRe.test(headline)) {
    throw new AiValidationError(
      502,
      'BRIEFING_INVALID',
      'Malformed JSON field: headline (missing or empty).'
    );
  }

  const focusSummary = typeof obj.focusSummary === 'string' ? obj.focusSummary.trim() : '';
  if (!focusSummary || errorSignatureRe.test(focusSummary)) {
    throw new AiValidationError(
      502,
      'BRIEFING_INVALID',
      'Malformed JSON field: focusSummary (missing or empty).'
    );
  }

  if (!Array.isArray(obj.topPriorities)) {
    throw new AiValidationError(
      502,
      'BRIEFING_INVALID',
      'Malformed JSON field: topPriorities (expected array).'
    );
  }

  const normalizedPriorities: ValidatedDailyBriefing['topPriorities'] = [];
  for (let i = 0; i < obj.topPriorities.length; i++) {
    const entry = obj.topPriorities[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new AiValidationError(
        502,
        'BRIEFING_INVALID',
        `Malformed JSON field: topPriorities[${i}] (expected object).`
      );
    }
    const item = entry as Record<string, unknown>;
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const reason = typeof item.reason === 'string' ? item.reason.trim() : '';
    const suggestedBlock =
      typeof item.suggestedBlock === 'string' ? item.suggestedBlock.trim() : '';

    if (!title) {
      throw new AiValidationError(
        502,
        'BRIEFING_INVALID',
        `Malformed JSON field: topPriorities[${i}].title (missing or empty).`
      );
    }
    if (!reason) {
      throw new AiValidationError(
        502,
        'BRIEFING_INVALID',
        `Malformed JSON field: topPriorities[${i}].reason (missing or empty).`
      );
    }
    if (!suggestedBlock) {
      throw new AiValidationError(
        502,
        'BRIEFING_INVALID',
        `Malformed JSON field: topPriorities[${i}].suggestedBlock (missing or empty).`
      );
    }

    normalizedPriorities.push({ title, reason, suggestedBlock });
  }

  if (normalizedPriorities.length === 0) {
    throw new AiValidationError(
      502,
      'BRIEFING_INVALID',
      'Malformed JSON field: topPriorities (expected at least 1 priority item).'
    );
  }

  const tip = typeof obj.tip === 'string' ? obj.tip.trim() : '';
  if (!tip) {
    throw new AiValidationError(
      502,
      'BRIEFING_INVALID',
      'Malformed JSON field: tip (missing or empty).'
    );
  }

  return {
    headline,
    focusSummary,
    topPriorities: normalizedPriorities.slice(0, 5),
    tip,
  };
}

// 5. Daily Focus Briefing
export async function handleDailyBriefing(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
  res.setHeader('Cache-Control', 'no-store');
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
      gateRevisions?: Array<{
        subject: string;
        daysOverdue: number;
        revisionStage: number;
      }>;
      registeredCountdowns?: Array<{
        title: string;
        organizer: string;
        daysLeft: number;
        targetDateIso: string;
      }>;
      fitnessSummary?: {
        weeklyWorkouts: number;
        weeklyMinutes: number;
        activeStreakDays: number;
        lastWorkoutDateIso: string | null;
        recentTitles: string[];
      };
      financeSummary?: {
        monthLabel: string;
        currencySymbol: string;
        totalIncome: number;
        totalExpenses: number;
        netBalance: number;
        monthlyBudget: number;
        budgetPctUsed: number | null;
        warningCount: number;
      };
      goalsSummary?: Array<{
        title: string;
        domain: string;
        progressLabel: string;
        percent: number;
        targetDateIso?: string;
      }>;
      chessSummary?: {
        username?: string;
        totalGames: number;
        gamesLast7d: number;
        winRate: number;
        rapidRating: number | null;
        focusOpenings: string[];
      };
      readingSummary?: {
        currentlyReading: number;
        booksCompleted: number;
        totalPagesRead: number;
        currentTitles: string[];
      };
      priorityDirectives?: string[];
      availableMinutes?: number;
      currentIso?: string;
    };

    const {
      assignments,
      emailSummaries,
      calendarEvents,
      gateRevisions,
      registeredCountdowns,
      fitnessSummary,
      financeSummary,
      goalsSummary,
      chessSummary,
      readingSummary,
      priorityDirectives,
      availableMinutes,
      currentIso,
    } = body;

    const ai = getGeminiClient();
    const safeAssignments = Array.isArray(assignments) ? assignments.slice(0, 10) : [];
    const safeEmails = Array.isArray(emailSummaries) ? emailSummaries.slice(0, 6) : [];
    const safeEvents = Array.isArray(calendarEvents) ? calendarEvents.slice(0, 8) : [];
    const safeGateRevs = Array.isArray(gateRevisions) ? gateRevisions.slice(0, 5) : [];
    const safeCountdowns = Array.isArray(registeredCountdowns) ? registeredCountdowns.slice(0, 4) : [];
    const safeGoals = Array.isArray(goalsSummary) ? goalsSummary.slice(0, 6) : [];
    const safeDirectives = Array.isArray(priorityDirectives)
      ? priorityDirectives.slice(0, 8).map((d) => String(d).slice(0, 180))
      : [];
    const safeBudget =
      typeof availableMinutes === 'number' && availableMinutes >= 15 && availableMinutes <= 240
        ? Math.round(availableMinutes)
        : 90;
    const nowRef =
      typeof currentIso === 'string' && currentIso ? currentIso.slice(0, 40) : new Date().toISOString();

    const fitnessSection =
      fitnessSummary && typeof fitnessSummary === 'object'
        ? `\nOpt-In Fitness Telemetry (last 7 days — mention calmly only if relevant, never nag):\n${JSON.stringify(
            fitnessSummary
          )}\n`
        : '';

    const financeSection =
      financeSummary && typeof financeSummary === 'object'
        ? `\nOpt-In Summarized Finance Snapshot (informational only, never give investment/financial advice):\n${JSON.stringify(
            financeSummary
          )}\n`
        : '';

    const goalsSection =
      safeGoals.length > 0
        ? `\nActive Goals Progress (guilt-free, celebrate or align if relevant):\n${JSON.stringify(
            safeGoals
          )}\n`
        : '';

    const chessSection =
      chessSummary && typeof chessSummary === 'object'
        ? `\nChess Intelligence Snapshot (mention briefly only if relevant):\n${JSON.stringify(
            chessSummary
          )}\n`
        : '';

    const readingSection =
      readingSummary && typeof readingSummary === 'object'
        ? `\nReading Library Snapshot (mention briefly only if relevant):\n${JSON.stringify(
            readingSummary
          )}\n`
        : '';

    const prompt = `Current time: ${nowRef}.
Create a crisp, calm, tactical daily briefing for a 1st-year B.Tech AI & DS student based STRICTLY on the permission-approved context slices below (never mention or nag about omitted/paused modules).

User Priority Directives & Focus Budget (${safeBudget} min):
${safeDirectives.length > 0 ? safeDirectives.join('\n') : 'Balanced priority across provided records.'}

Pending Assignments:
${JSON.stringify(safeAssignments)}

Recent Classroom Email Summaries:
${JSON.stringify(safeEmails)}

Upcoming Calendar Events:
${JSON.stringify(safeEvents)}

GATE Chapters Due for Spaced-Repetition Revision:
${JSON.stringify(safeGateRevs)}

Registered Events Happening Soon (<=14d):
${JSON.stringify(safeCountdowns)}
${fitnessSection}${financeSection}${goalsSection}${chessSection}${readingSection}
Keep it concise, practical, and realistic for a ${safeBudget}-minute study window. Always return non-empty headline, focusSummary, tip, and 1 to 3 topPriorities items.`;

    const rawText = await generateJsonWithFallback(ai, {
      endpointLabel: 'daily-briefing',
      contents: prompt,
      systemInstruction:
        'You are Helios, a composed, sharp, Jarvis-inspired personal AI assistant speaking directly to "Boss" (a 1st-year B.Tech AI & Data Science student). Naturally address them as "Boss", stay concise and practical, reference actual assignment titles and times, and never invent tasks that were not provided. Return a single JSON object with non-empty strings for headline, focusSummary, and tip, and 1-3 topPriorities items each containing non-empty title, reason, and suggestedBlock.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: {
            type: Type.STRING,
            description: 'One concise tactical headline sentence addressing Boss.',
          },
          focusSummary: {
            type: Type.STRING,
            description: 'Short 1-2 sentence synthesis of the current focus window.',
          },
          topPriorities: {
            type: Type.ARRAY,
            description: '1 to 3 concrete prioritized actions for the current focus window.',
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
          tip: {
            type: Type.STRING,
            description: 'One brief, practical execution tip.',
          },
        },
        required: ['headline', 'focusSummary', 'topPriorities', 'tip'],
      },
      validator: (candidateText) => {
        parseAndValidateDailyBriefing(candidateText);
      },
    });

    const briefing = parseAndValidateDailyBriefing(rawText);
    sendJson(res, 200, { briefing });
  } catch (err) {
    const { status, message, code } = formatApiError(err);
    console.error('[Helios][daily-briefing] Failed to generate valid briefing:', {
      status,
      code: code || 'UNKNOWN',
      message,
    });
    sendJson(res, status, { error: message, ...(code ? { code } : {}) });
  }
}

// 6. Daily 3-Question GATE CS & DA Warmup Drill (1 General Aptitude + 1 Engineering Math + 1 Core CS/DA)
export async function handleGateDailyDrill(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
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

// 7. Universal Quick Capture Multi-Intent Parser
export async function handleQuickCaptureParse(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
  try {
    const body = getJsonBody(req) as {
      input?: string;
      currentIso?: string;
      timezone?: string;
    };

    const rawInput = typeof body.input === 'string' ? body.input.trim().slice(0, 1000) : '';
    if (!rawInput) {
      sendJson(res, 400, { error: 'Enter a task, GATE revision, or focus sprint first.' });
      return;
    }

    const ai = getGeminiClient();
    const tz = typeof body.timezone === 'string' && body.timezone ? body.timezone.slice(0, 80) : 'UTC';
    const nowRef =
      typeof body.currentIso === 'string' && body.currentIso
        ? body.currentIso.slice(0, 40)
        : new Date().toISOString();

    const prompt = `Current time: ${nowRef} (${tz}).
Parse the student's single-line command into 1 to 6 distinct structured actions.
Allowed modules:
- "academics": assignments, homework, labs, study tasks, reading for college courses
- "gate": GATE CS/DA revision, PYQs, syllabus chapter study, mistake notes
- "opportunities": hackathons, internships, competitions, registration deadlines
- "focus": timed focus sprints, pomodoro blocks, deep work timers
- "fitness": workouts, gym, strength training, running, cardio, mobility, pushups
- "finance": personal expenses, purchases, bills, budgets, or income (e.g., "Spent ₹120 on lunch", "Received ₹2000 allowance")
- "goals": personal or academic goals, habits, milestones, targets (e.g., "Goal: Complete 10 GATE DSA subtopics by Dec 20", "Habit: 4 workouts per week")
- "chess": chess game activity logs (e.g., "Played 3 rapid chess games", "Logged 2 blitz matches on Chess.com")
- "library": book reading progress or bookshelf updates (e.g., "Read 25 pages of Linear Algebra", "Finished Atomic Habits")
- "journal": private reflection notes or daily journal entries (e.g., "Journal: Great deep work session on GATE OS today")

Rules:
- Split multi-intent lines cleanly (e.g., "Finish OS assignment tomorrow 5pm, spent ₹120 on lunch, focus 45m" -> 3 items).
- Convert relative dates ("tomorrow", "Friday", "Dec 20") into YYYY-MM-DD relative to ${nowRef}.
- Convert times ("5pm", "17:30") into 24-hour HH:mm if stated, else "".
- Extract durationMinutes (integer 5..240) if mentioned (e.g., "45m" -> 45), else 0.
- For "finance" items ONLY: extract numeric amount (positive number, else 0), transactionType ("expense" | "income"), and financeCategory (Expense: Food|Transportation|Education|Entertainment|Shopping|Subscriptions|Health|Bills|Travel|Other; Income: Allowance|Salary|Freelance|Gifts|Other).
- For "goals" items ONLY: extract goalDomain ("academics"|"gate"|"fitness"|"finance"|"focus"|"opportunities"|"chess"|"reading"|"personal"), targetValue (positive number if mentioned, else 1), and goalUnit (short unit like "subtopics", "workouts", "chapters", "sessions", "books", "pages", "₹", "steps").
- For "chess" items ONLY: extract chessGameCount (integer 1..50, default 1) and chessTimeClass ("rapid"|"blitz"|"bullet"|"daily"|"classical"|"other", default "rapid").
- For "library" items ONLY: extract bookTitle (clean book name) and bookPagesDelta (integer 1..5000 if pages read were mentioned, else 0).
- For "journal" items ONLY: put the clean journal text in notes and optionally infer journalMood ("calm"|"focused"|"energized"|"grateful"|"reflective"|"tired"|"stressed", or "").
- Set confidence: "high" | "medium" | "low".
- List any ambiguous or missing fields in missingFields (e.g., "No due date", "Missing amount").
- Never invent details not implied by the input.

Student input:
${rawInput}`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios Universal Quick Capture. Parse natural-language student commands into concise, accurate JSON action previews without inventing facts.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                module: { type: Type.STRING },
                dueDateIso: { type: Type.STRING },
                dueTime: { type: Type.STRING },
                durationMinutes: { type: Type.INTEGER },
                amount: { type: Type.NUMBER },
                transactionType: { type: Type.STRING },
                financeCategory: { type: Type.STRING },
                goalDomain: { type: Type.STRING },
                targetValue: { type: Type.NUMBER },
                goalUnit: { type: Type.STRING },
                chessGameCount: { type: Type.INTEGER },
                chessTimeClass: { type: Type.STRING },
                bookTitle: { type: Type.STRING },
                bookPagesDelta: { type: Type.INTEGER },
                journalMood: { type: Type.STRING },
                notes: { type: Type.STRING },
                confidence: { type: Type.STRING },
                missingFields: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['title', 'module', 'confidence', 'missingFields'],
            },
          },
        },
        required: ['items'],
      },
    });

    const parsed = JSON.parse(rawText || '{"items":[]}') as { items?: Array<Record<string, unknown>> };
    const validModules = new Set([
      'academics',
      'gate',
      'opportunities',
      'focus',
      'fitness',
      'finance',
      'goals',
      'chess',
      'library',
      'journal',
    ]);
    const validGoalDomains = new Set([
      'academics',
      'gate',
      'fitness',
      'finance',
      'focus',
      'opportunities',
      'chess',
      'reading',
      'personal',
    ]);
    const validChessClasses = new Set(['rapid', 'blitz', 'bullet', 'daily', 'classical', 'other']);
    const validJournalMoods = new Set([
      'calm',
      'focused',
      'energized',
      'grateful',
      'reflective',
      'tired',
      'stressed',
    ]);
    const items = (Array.isArray(parsed.items) ? parsed.items : []).slice(0, 8).map((item) => {
      const modRaw = String(item.module || 'academics').toLowerCase();
      const module = validModules.has(modRaw) ? modRaw : 'academics';
      const rawConf = String(item.confidence || 'medium').toLowerCase();
      const confidence = rawConf === 'high' || rawConf === 'low' ? rawConf : 'medium';
      const dueDateIso =
        typeof item.dueDateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDateIso.trim())
          ? item.dueDateIso.trim()
          : undefined;
      const dueTime =
        typeof item.dueTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(item.dueTime.trim())
          ? item.dueTime.trim()
          : undefined;
      const rawDur = Number(item.durationMinutes);
      const durationMinutes =
        Number.isFinite(rawDur) && rawDur >= 5 && rawDur <= 240 ? Math.round(rawDur) : undefined;
      const rawAmt = Number(item.amount);
      const amount =
        module === 'finance' && Number.isFinite(rawAmt) && rawAmt > 0 && rawAmt <= 100_000_000
          ? Math.round(rawAmt * 100) / 100
          : undefined;
      const rawTxType = String(item.transactionType || '').toLowerCase();
      const transactionType =
        module === 'finance'
          ? rawTxType === 'income'
            ? 'income'
            : 'expense'
          : undefined;
      const financeCategory =
        module === 'finance' && typeof item.financeCategory === 'string' && item.financeCategory.trim()
          ? item.financeCategory.trim().slice(0, 40)
          : undefined;
      const rawGoalDomain = String(item.goalDomain || '').toLowerCase();
      const goalDomain =
        module === 'goals' && validGoalDomains.has(rawGoalDomain) ? rawGoalDomain : undefined;
      const rawTarget = Number(item.targetValue);
      const targetValue =
        module === 'goals' && Number.isFinite(rawTarget) && rawTarget >= 1 && rawTarget <= 100_000_000
          ? Math.round(rawTarget)
          : undefined;
      const goalUnit =
        module === 'goals' && typeof item.goalUnit === 'string' && item.goalUnit.trim()
          ? item.goalUnit.trim().slice(0, 32)
          : undefined;
      const rawChessCount = Number(item.chessGameCount);
      const chessGameCount =
        module === 'chess' && Number.isFinite(rawChessCount) && rawChessCount >= 1 && rawChessCount <= 50
          ? Math.round(rawChessCount)
          : module === 'chess'
          ? 1
          : undefined;
      const rawChessClass = String(item.chessTimeClass || '').toLowerCase();
      const chessTimeClass =
        module === 'chess'
          ? validChessClasses.has(rawChessClass)
            ? rawChessClass
            : 'rapid'
          : undefined;
      const bookTitle =
        module === 'library' && typeof item.bookTitle === 'string' && item.bookTitle.trim()
          ? item.bookTitle.trim().slice(0, 140)
          : undefined;
      const rawPages = Number(item.bookPagesDelta);
      const bookPagesDelta =
        module === 'library' && Number.isFinite(rawPages) && rawPages >= 1 && rawPages <= 5000
          ? Math.round(rawPages)
          : undefined;
      const rawMood = String(item.journalMood || '').toLowerCase();
      const journalMood =
        module === 'journal' && validJournalMoods.has(rawMood) ? rawMood : undefined;

      return {
        title: String(item.title || '').trim().slice(0, 180) || rawInput.slice(0, 120),
        module,
        dueDateIso,
        dueTime,
        durationMinutes,
        amount,
        transactionType,
        financeCategory,
        goalDomain,
        targetValue,
        goalUnit,
        chessGameCount,
        chessTimeClass,
        bookTitle,
        bookPagesDelta,
        journalMood,
        notes: typeof item.notes === 'string' ? item.notes.trim().slice(0, 400) : '',
        confidence,
        missingFields: Array.isArray(item.missingFields)
          ? item.missingFields.slice(0, 4).map((f) => String(f).slice(0, 60))
          : [],
      };
    });

    sendJson(res, 200, { items });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 8. Opt-In Grounded Fitness Insights (Strict Non-Medical, Verified-Records-Only)
export async function handleFitnessInsights(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
  try {
    const body = getJsonBody(req) as {
      summary?: {
        totalWorkouts?: number;
        weeklyWorkoutCount?: number;
        weeklyDurationMinutes?: number;
        weeklyStrengthVolumeKg?: number;
        weeklyCardioKm?: number;
        activeStreakDays?: number;
      };
      recentWorkouts?: Array<{
        dateIso: string;
        title: string;
        primaryFormat: string;
        durationMinutes: number;
        exercises: string[];
      }>;
      currentIso?: string;
    };

    const recentWorkouts = Array.isArray(body.recentWorkouts)
      ? body.recentWorkouts.slice(0, 12).map((w) => ({
          dateIso: String(w.dateIso || '').slice(0, 20),
          title: String(w.title || '').slice(0, 120),
          primaryFormat: String(w.primaryFormat || 'strength').slice(0, 24),
          durationMinutes: Number(w.durationMinutes || 0),
          exercises: Array.isArray(w.exercises)
            ? w.exercises.slice(0, 10).map((e) => String(e).slice(0, 100))
            : [],
        }))
      : [];

    if (recentWorkouts.length === 0) {
      sendJson(res, 400, {
        error: 'Log at least one workout first so Helios can generate grounded insights from real data.',
      });
      return;
    }

    const ai = getGeminiClient();
    const nowRef =
      typeof body.currentIso === 'string' && body.currentIso
        ? body.currentIso.slice(0, 40)
        : new Date().toISOString();

    const prompt = `Current date: ${nowRef}.
Analyze ONLY the student's actual logged workout metrics below.

Deterministic Summary:
${JSON.stringify(body.summary || {})}

Recent Logged Workouts (newest first):
${JSON.stringify(recentWorkouts)}

Strict Grounding Rules:
1. Reference ONLY workouts, numbers, and dates present above. NEVER invent history, weights, distances, or missed days.
2. NEVER make medical claims, diagnose injuries/conditions, or prescribe medical/dietary treatment.
3. Keep tone calm, encouraging, and guilt-free (treat rest days or light weeks neutrally).
4. Return:
   - headline: crisp 1-sentence training pattern takeaway addressing "Boss"
   - observations: 2-3 short, data-backed bullet points referencing actual logged numbers
   - nextStepSuggestion: 1 practical, low-friction next session idea based on their logged balance`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios providing grounded, non-medical workout pattern reflections to "Boss". Only cite logged records provided in the prompt. Never fabricate workout history or give medical advice.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          observations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          nextStepSuggestion: { type: Type.STRING },
        },
        required: ['headline', 'observations', 'nextStepSuggestion'],
      },
    });

    const parsed = JSON.parse(rawText || '{}') as {
      headline?: string;
      observations?: string[];
      nextStepSuggestion?: string;
    };

    sendJson(res, 200, {
      insight: {
        headline: String(parsed.headline || 'Training pattern summary ready, Boss.').slice(0, 240),
        observations: Array.isArray(parsed.observations)
          ? parsed.observations.slice(0, 4).map((o) => String(o).slice(0, 220))
          : [],
        nextStepSuggestion: String(
          parsed.nextStepSuggestion || 'Keep sessions consistent at a sustainable pace.'
        ).slice(0, 260),
        disclaimer:
          'Grounded strictly in your logged Helios workouts for general training reflection — not medical advice.',
        generatedAtIso: new Date().toISOString(),
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 9. Opt-In Grounded Personal Finance Insights (Summarized Data Only — Informational, Not Financial Advice)
export async function handleFinanceInsights(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
  try {
    const body = getJsonBody(req) as {
      monthLabel?: string;
      currencySymbol?: string;
      summary?: {
        transactionCount?: number;
        totalIncome?: number;
        totalExpenses?: number;
        netBalance?: number;
        monthlyBudget?: number;
        budgetPctUsed?: number | null;
        recurringTotal?: number;
        priorMonthExpenses?: number | null;
      };
      topCategories?: Array<{ category: string; amount: number; percentage: number }>;
      budgetWarnings?: Array<{ label: string; spent: number; limit: number; pctUsed: number }>;
      currentIso?: string;
    };

    const txCount = Number(body.summary?.transactionCount || 0);
    if (!Number.isFinite(txCount) || txCount <= 0) {
      sendJson(res, 400, {
        error: 'Log at least one transaction in this month before requesting an AI spending summary.',
      });
      return;
    }

    const ai = getGeminiClient();
    const sym =
      typeof body.currencySymbol === 'string' && ['₹', '$', '€', '£'].includes(body.currencySymbol)
        ? body.currencySymbol
        : '₹';
    const monthLabel = String(body.monthLabel || 'Current Month').slice(0, 40);
    const safeTopCategories = Array.isArray(body.topCategories)
      ? body.topCategories.slice(0, 6).map((c) => ({
          category: String(c.category || '').slice(0, 40),
          amount: Number(c.amount || 0),
          percentage: Number(c.percentage || 0),
        }))
      : [];
    const safeWarnings = Array.isArray(body.budgetWarnings)
      ? body.budgetWarnings.slice(0, 5).map((w) => ({
          label: String(w.label || '').slice(0, 40),
          spent: Number(w.spent || 0),
          limit: Number(w.limit || 0),
          pctUsed: Number(w.pctUsed || 0),
        }))
      : [];

    const prompt = `Period: ${monthLabel} (Currency: ${sym}).
Provide a calm, factual informational summary of ONLY the student's pre-computed spending figures below.

Deterministic Totals (DO NOT recompute or alter these figures):
${JSON.stringify(body.summary || {})}

Top Expense Categories:
${JSON.stringify(safeTopCategories)}

Active Budget Warnings:
${JSON.stringify(safeWarnings)}

Strict Grounding Rules:
1. Cite ONLY numbers and categories present above. NEVER invent transactions, merchants, or prior months.
2. DO NOT give investment, tax, credit, or professional financial advice.
3. Keep tone calm, practical, and non-judgmental.
4. Return:
   - headline: concise 1-sentence cash-flow & budget summary addressing "Boss"
   - observations: 2-3 factual bullets grounded in the exact numbers provided
   - practicalTip: 1 realistic student budgeting habit or category check-in based on the largest category or budget status`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios providing a concise, informational spending summary to "Boss". Cite only the pre-computed figures provided. Never give investment, tax, or professional financial advice.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          observations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          practicalTip: { type: Type.STRING },
        },
        required: ['headline', 'observations', 'practicalTip'],
      },
    });

    const parsed = JSON.parse(rawText || '{}') as {
      headline?: string;
      observations?: string[];
      practicalTip?: string;
    };

    sendJson(res, 200, {
      insight: {
        headline: String(parsed.headline || `${monthLabel} spending summary ready, Boss.`).slice(0, 240),
        observations: Array.isArray(parsed.observations)
          ? parsed.observations.slice(0, 4).map((o) => String(o).slice(0, 220))
          : [],
        practicalTip: String(
          parsed.practicalTip || 'Review your top spending category once a week to stay ahead of your monthly cap.'
        ).slice(0, 260),
        disclaimer:
          'Informational summary generated strictly from your approved Helios totals — not professional financial, tax, or investment advice.',
        generatedAtIso: new Date().toISOString(),
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

const PROPOSED_ACTION_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      kind: { type: Type.STRING },
      title: { type: Type.STRING },
      reason: { type: Type.STRING },
      domain: { type: Type.STRING },
      durationMinutes: { type: Type.INTEGER },
      dateIso: { type: Type.STRING },
      startTime: { type: Type.STRING },
      targetValue: { type: Type.NUMBER },
      unit: { type: Type.STRING },
      cadence: { type: Type.STRING },
      notes: { type: Type.STRING },
    },
    required: ['kind', 'title', 'reason'],
  },
};

function sanitizeProposedActions(raw: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return [];
  const validKinds = new Set([
    'create_goal',
    'schedule_calendar_block',
    'queue_focus_session',
    'create_academic_task',
  ]);
  const validDomains = new Set([
    'academics',
    'gate',
    'fitness',
    'finance',
    'focus',
    'opportunities',
    'chess',
    'reading',
    'personal',
  ]);
  const validCadences = new Set(['weekly', 'monthly', 'deadline', 'ongoing']);

  const results: Array<Record<string, unknown>> = [];
  raw.slice(0, 3).forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const kind = String(obj.kind || '').trim();
    const title = String(obj.title || '').trim().slice(0, 140);
    if (!validKinds.has(kind) || !title) return;

    const domainRaw = String(obj.domain || '').toLowerCase();
    const cadenceRaw = String(obj.cadence || '').toLowerCase();
    const dur = Number(obj.durationMinutes);
    const target = Number(obj.targetValue);

    results.push({
      id: `act_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      kind,
      title,
      reason: String(obj.reason || 'Suggested based on your active Helios records.').slice(0, 220),
      domain: validDomains.has(domainRaw) ? domainRaw : undefined,
      durationMinutes:
        Number.isFinite(dur) && dur >= 10 && dur <= 180 ? Math.round(dur) : undefined,
      dateIso:
        typeof obj.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dateIso.trim())
          ? obj.dateIso.trim()
          : undefined,
      startTime:
        typeof obj.startTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(obj.startTime.trim())
          ? obj.startTime.trim()
          : undefined,
      targetValue:
        Number.isFinite(target) && target >= 1 && target <= 100_000_000
          ? Math.round(target)
          : undefined,
      unit: typeof obj.unit === 'string' && obj.unit.trim() ? obj.unit.trim().slice(0, 28) : undefined,
      cadence: validCadences.has(cadenceRaw) ? cadenceRaw : undefined,
      notes: typeof obj.notes === 'string' ? obj.notes.trim().slice(0, 240) : undefined,
    });
  });

  return results;
}

// 10. Cross-Domain Weekly Review (Permission-Gated, Strictly Grounded, Closed-Loop Proposals)
export async function handleWeeklyReview(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
  try {
    const body = getJsonBody(req) as {
      periodStartIso?: string;
      periodEndIso?: string;
      includedModules?: Array<{ moduleId: string; label: string; primaryMetric: string; secondaryDetail: string }>;
      excludedModules?: Array<{ moduleId: string; label: string; reason: string; detail: string }>;
      rawMetrics?: Record<string, unknown>;
      currentIso?: string;
    };

    const included = Array.isArray(body.includedModules) ? body.includedModules.slice(0, 8) : [];
    const excluded = Array.isArray(body.excludedModules) ? body.excludedModules.slice(0, 10) : [];

    if (included.length === 0) {
      sendJson(res, 400, {
        error: 'Enable AI access on at least one active module with logged data to generate a Weekly Review.',
      });
      return;
    }

    const ai = getGeminiClient();
    const nowRef =
      typeof body.currentIso === 'string' && body.currentIso
        ? body.currentIso.slice(0, 40)
        : new Date().toISOString();

    const prompt = `Current timestamp: ${nowRef}.
Review Period: ${String(body.periodStartIso || '').slice(0, 20)} to ${String(body.periodEndIso || '').slice(0, 20)}.

Permission-Approved Modules Contributing to This Review:
${JSON.stringify(included)}

Deterministic Verified Metrics (ONLY cite numbers present here):
${JSON.stringify(body.rawMetrics || {})}

Excluded Modules (Paused or AI-Restricted — DO NOT guess their data, DO NOT scold or mention gaps in them):
${JSON.stringify(excluded.map((e) => ({ label: e.label, reason: e.reason })))}

Strict Grounding & Tone Rules:
1. Reference ONLY the approved modules and exact numbers above. NEVER invent history, missed days, or causal links not supported by data.
2. Keep tone calm, sharp, and guilt-free (address "Boss"). Treat paused modules with full respect.
3. Never provide medical, diagnostic, or professional financial/investment advice.
4. Propose 1 to 3 concrete, low-friction closed-loop actions (kind must be one of: "create_goal", "schedule_calendar_block", "queue_focus_session", "create_academic_task") using realistic dates (YYYY-MM-DD relative to ${nowRef.slice(0, 10)}) and durations (15..120m).`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios synthesizing a strictly grounded 7-day personal command review for "Boss". Cite only verified metrics provided in the prompt, avoid unsupported causal claims, and propose realistic editable next actions.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          summary: { type: Type.STRING },
          wins: { type: Type.ARRAY, items: { type: Type.STRING } },
          focusAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
          proposedActions: PROPOSED_ACTION_SCHEMA,
        },
        required: ['headline', 'summary', 'wins', 'focusAreas', 'proposedActions'],
      },
    });

    const parsed = JSON.parse(rawText || '{}') as Record<string, unknown>;
    sendJson(res, 200, {
      review: {
        headline: String(parsed.headline || '7-Day Helios Command Review ready, Boss.').slice(0, 220),
        summary: String(parsed.summary || '').slice(0, 600),
        wins: Array.isArray(parsed.wins)
          ? parsed.wins.slice(0, 4).map((w) => String(w).slice(0, 220))
          : [],
        focusAreas: Array.isArray(parsed.focusAreas)
          ? parsed.focusAreas.slice(0, 3).map((f) => String(f).slice(0, 220))
          : [],
        proposedActions: sanitizeProposedActions(parsed.proposedActions),
        includedModuleLabels: included.map((m) => String(m.label || '')).filter(Boolean),
        excludedModuleLabels: excluded.map((m) => `${m.label} (${m.reason})`),
        generatedAtIso: new Date().toISOString(),
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 11. Central Helios AI Command Chat (Context-Engine Grounded + Editable Action Proposals)
export async function handleCommandChat(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
  try {
    const body = getJsonBody(req) as {
      message?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
      context?: Record<string, unknown>;
      currentIso?: string;
    };

    const userMessage = typeof body.message === 'string' ? body.message.trim().slice(0, 1200) : '';
    if (!userMessage) {
      sendJson(res, 400, { error: 'Enter a question or planning request for Helios first.' });
      return;
    }

    const safeHistory = Array.isArray(body.history)
      ? body.history.slice(-6).map((h) => ({
          role: h.role === 'assistant' ? 'assistant' : 'user',
          content: String(h.content || '').slice(0, 500),
        }))
      : [];

    const ai = getGeminiClient();
    const nowRef =
      typeof body.currentIso === 'string' && body.currentIso
        ? body.currentIso.slice(0, 40)
        : new Date().toISOString();

    const prompt = `Current time: ${nowRef}.
Permission-Gated Helios Context (ONLY reference modules in includedModules; if the user asks about a module listed in excludedModules, clearly and politely explain it is currently paused or AI-restricted without guessing its data):
${JSON.stringify(body.context || {})}

Recent Conversation History:
${JSON.stringify(safeHistory)}

Boss asks:
${userMessage}

Instructions:
1. Give a crisp, tactical, well-structured answer addressing "Boss" (concise paragraphs or short bullets, grounded strictly in the provided context).
2. Never invent deadlines, assignments, GATE scores, workouts, or transactions not present in context.
3. Never give medical advice or professional financial/investment advice.
4. ONLY when the user asks for a plan, next steps, scheduling, or goal ideas (or when a concrete action directly answers their question), attach 1 to 3 editable proposedActions (kind: "create_goal" | "schedule_calendar_block" | "queue_focus_session" | "create_academic_task"). Otherwise return an empty proposedActions array [].`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios, a calm, Jarvis-inspired personal life command center AI speaking to "Boss". Be strictly honest about data boundaries, respect paused/AI-disabled modules without guilt, and propose concrete editable actions only when genuinely useful.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          proposedActions: PROPOSED_ACTION_SCHEMA,
        },
        required: ['reply', 'proposedActions'],
      },
    });

    const parsed = JSON.parse(rawText || '{}') as Record<string, unknown>;
    sendJson(res, 200, {
      reply: String(parsed.reply || 'Standing by, Boss. Let me know what you would like to plan next.').slice(
        0,
        2400
      ),
      proposedActions: sanitizeProposedActions(parsed.proposedActions),
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 12. Grounded Chess AI Coach (Strictly Grounded in Deterministic Engine Output & Opening Stats)
export async function handleChessCoach(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
  try {
    const body = getJsonBody(req) as {
      game?: {
        whitePlayer: string;
        blackPlayer: string;
        userColor: string;
        result: string;
        timeClass: string;
        openingName: string;
        eco?: string;
        moveCount: number;
        engineLabel: string;
        userAccuracy: number;
        blunders: number;
        mistakes: number;
        inaccuracies: number;
      };
      criticalMoments?: Array<{
        moveNumber: number;
        color: string;
        playedSan: string;
        bestMoveSan: string;
        evalBeforeCp: number;
        evalAfterCp: number;
        cpLoss: number;
        classification: string;
        fenBefore: string;
      }>;
      openingStats?: Array<{
        eco: string;
        openingName: string;
        games: number;
        winRate: number;
        whiteWinRate: number | null;
        blackWinRate: number | null;
      }>;
      recentSummary?: {
        totalGames: number;
        winRate: number;
        rapidRating: number | null;
      };
    };

    const moments = Array.isArray(body.criticalMoments) ? body.criticalMoments.slice(0, 6) : [];
    const openings = Array.isArray(body.openingStats) ? body.openingStats.slice(0, 6) : [];

    if (!body.game && openings.length === 0) {
      sendJson(res, 400, {
        error: 'Analyze a game with the Helios Tactical Engine or sync games before requesting AI Coaching.',
      });
      return;
    }

    const ai = getGeminiClient();
    const prompt = `You are a calm, practical Chess Coach inside Helios explaining OBJECTIVE engine findings to "Boss".

STRICT ANTI-HALLUCINATION RULES:
1. NEVER invent centipawn evaluations, alternate move variations not listed below, or ratings not present in the payload.
2. Reference ONLY the objective Engine Findings provided in criticalMoments and openingStats below.
3. Clearly distinguish what the deterministic engine found ("engineFinding") from your human conceptual explanation ("coachingExplanation" — e.g., king safety, loose piece, central tension, or development).
4. Keep explanations beginner-to-intermediate friendly, constructive, and actionable.

Analyzed Game Summary:
${JSON.stringify(body.game || null)}

Objective Engine Critical Turning Points (calculated by deterministic alpha-beta engine — treat as ground truth):
${JSON.stringify(moments)}

Deterministic Opening Statistics (from user's real games):
${JSON.stringify(openings)}

Overall Recent Summary:
${JSON.stringify(body.recentSummary || null)}

Return concise JSON with:
- headline: 1 crisp coaching takeaway (<= 140 chars)
- gameVerdict: 2 sentences summarizing accuracy and the decisive turning point from the engine data
- moveExplanations: array of up to 4 items corresponding strictly to criticalMoments above, each with { moveLabel (e.g. "Move 14 (White): played Qh5 vs best Nf3"), engineFinding (cite exact cpLoss & eval swing), coachingExplanation (plain-language conceptual lesson why this matters) }
- recurringPatterns: 2-3 short observations grounded in the opening stats and error counts
- studyFocus: 1 specific opening or tactical theme to practice next
- drillSuggestion: 1 concrete 15-minute practice drill Boss can run offline or on a tactics trainer`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios Chess Coach. Explain objective deterministic engine evaluations in plain chess concepts without ever fabricating engine lines, centipawns, or game history.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          gameVerdict: { type: Type.STRING },
          moveExplanations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                moveLabel: { type: Type.STRING },
                engineFinding: { type: Type.STRING },
                coachingExplanation: { type: Type.STRING },
              },
              required: ['moveLabel', 'engineFinding', 'coachingExplanation'],
            },
          },
          recurringPatterns: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          studyFocus: { type: Type.STRING },
          drillSuggestion: { type: Type.STRING },
        },
        required: [
          'headline',
          'gameVerdict',
          'moveExplanations',
          'recurringPatterns',
          'studyFocus',
          'drillSuggestion',
        ],
      },
    });

    const parsed = JSON.parse(rawText || '{}') as Record<string, unknown>;
    const rawExplanations = Array.isArray(parsed.moveExplanations) ? parsed.moveExplanations : [];
    sendJson(res, 200, {
      advice: {
        headline: String(parsed.headline || 'Chess Coaching Report Ready, Boss.').slice(0, 180),
        gameVerdict: String(parsed.gameVerdict || '').slice(0, 500),
        moveExplanations: rawExplanations.slice(0, 5).map((item) => {
          const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            moveLabel: String(obj.moveLabel || '').slice(0, 120),
            engineFinding: String(obj.engineFinding || '').slice(0, 220),
            coachingExplanation: String(obj.coachingExplanation || '').slice(0, 320),
          };
        }),
        recurringPatterns: Array.isArray(parsed.recurringPatterns)
          ? parsed.recurringPatterns.slice(0, 4).map((p) => String(p).slice(0, 220))
          : [],
        studyFocus: String(parsed.studyFocus || '').slice(0, 260),
        drillSuggestion: String(parsed.drillSuggestion || '').slice(0, 280),
        generatedAtIso: new Date().toISOString(),
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}

// 13. Opt-In Private Journal Reflection (Strict Consent & Non-Diagnostic Guardrails)
export async function handleJournalReflect(req: ApiRequest, res: ApiResponse): Promise<void> {
  const guard = await guardAiRequest(req, res);
  if (!guard.ok) return;
  try {
    const body = getJsonBody(req) as {
      userConsentGranted?: boolean;
      entries?: Array<{
        dateIso?: string;
        title?: string;
        mood?: string;
        content?: string;
        highlight?: string;
        gratitude?: string;
        challenge?: string;
        tags?: string[];
      }>;
    };

    if (body.userConsentGranted !== true) {
      sendJson(res, 403, {
        error: 'Private Journal AI reflection requires explicit opt-in consent before entries are processed.',
      });
      return;
    }

    const rawEntries = Array.isArray(body.entries) ? body.entries.slice(0, 5) : [];
    const safeEntries = rawEntries
      .map((e) => ({
        dateIso: typeof e.dateIso === 'string' ? e.dateIso.slice(0, 20) : '',
        title: typeof e.title === 'string' ? e.title.trim().slice(0, 140) : '',
        mood: typeof e.mood === 'string' ? e.mood.trim().slice(0, 24) : '',
        content: typeof e.content === 'string' ? e.content.trim().slice(0, 3500) : '',
        highlight: typeof e.highlight === 'string' ? e.highlight.trim().slice(0, 400) : '',
        gratitude: typeof e.gratitude === 'string' ? e.gratitude.trim().slice(0, 400) : '',
        challenge: typeof e.challenge === 'string' ? e.challenge.trim().slice(0, 400) : '',
        tags: Array.isArray(e.tags) ? e.tags.slice(0, 8).map((t) => String(t).slice(0, 24)) : [],
      }))
      .filter((e) => e.content || e.highlight || e.gratitude || e.challenge);

    if (safeEntries.length === 0) {
      sendJson(res, 400, {
        error: 'Select at least one journal entry with written text to generate a reflection.',
      });
      return;
    }

    const ai = getGeminiClient();
    const prompt = `The user explicitly opted in to a calm, supportive reflection on ${safeEntries.length} selected journal ${
      safeEntries.length === 1 ? 'entry' : 'entries'
    }.

STRICT SAFETY & NON-DIAGNOSTIC GUARDRAILS:
1. NEVER diagnose mental health conditions, label psychological disorders, offer therapy/clinical advice, or speculate about medical/psychiatric states.
2. NEVER judge, lecture, guilt-trip, or assume feelings not explicitly written by the user.
3. Ground every observation strictly in what the user actually wrote below.
4. Keep the tone warm, calm, grounded, and concise.

Selected Journal Entries:
${JSON.stringify(safeEntries)}

Return JSON with:
- summary: 2-3 calm sentences summarizing the user's written reflections objectively
- themes: 2-4 short recurring topics or ideas mentioned by the user
- notedWins: 1-3 positive moments, efforts, or things the user appreciated (empty array if none mentioned)
- reflectionPrompts: 2-3 gentle, open-ended journaling questions for the user's next entry`;

    const rawText = await generateJsonWithFallback(ai, {
      contents: prompt,
      systemInstruction:
        'You are Helios Journal Reflection Companion. Provide gentle, grounded, strictly non-diagnostic summarization and open-ended reflection prompts based solely on user-selected journal entries. Never diagnose mental health or give clinical/therapeutic advice.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          themes: { type: Type.ARRAY, items: { type: Type.STRING } },
          notedWins: { type: Type.ARRAY, items: { type: Type.STRING } },
          reflectionPrompts: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['summary', 'themes', 'notedWins', 'reflectionPrompts'],
      },
    });

    const parsed = JSON.parse(rawText || '{}') as Record<string, unknown>;
    sendJson(res, 200, {
      reflection: {
        summary: String(parsed.summary || '').slice(0, 700),
        themes: Array.isArray(parsed.themes)
          ? parsed.themes.slice(0, 5).map((t) => String(t).slice(0, 80))
          : [],
        notedWins: Array.isArray(parsed.notedWins)
          ? parsed.notedWins.slice(0, 4).map((w) => String(w).slice(0, 180))
          : [],
        reflectionPrompts: Array.isArray(parsed.reflectionPrompts)
          ? parsed.reflectionPrompts.slice(0, 4).map((p) => String(p).slice(0, 220))
          : [],
        disclaimer:
          'Personal reflection aid only — non-diagnostic and not a substitute for professional mental health or medical advice.',
        entryCount: safeEntries.length,
        generatedAtIso: new Date().toISOString(),
      },
    });
  } catch (err) {
    const { status, message } = formatApiError(err);
    sendJson(res, status, { error: message });
  }
}
