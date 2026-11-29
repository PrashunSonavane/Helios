import type {
  Assignment,
  AssignmentMaterial,
  CalendarDraft,
  CalendarEventItem,
  ClassroomEmail,
  Course,
  LinkedInEmail,
  SubmissionState,
} from '../types/workspace';

export class AuthExpiredError extends Error {
  constructor(message = 'Your Google Workspace sync token expired. Click Reconnect Google Sync to refresh.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

async function googleFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || detail;
    } catch {
      // Ignore parse failure
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

// ---------- GOOGLE CLASSROOM ----------

interface RawClassroomCoursesResponse {
  courses?: Array<{
    id: string;
    name: string;
    section?: string;
    descriptionHeading?: string;
    alternateLink?: string;
    courseState?: string;
  }>;
}

interface RawCourseWorkItem {
  id: string;
  courseId: string;
  title?: string;
  description?: string;
  dueDate?: { year: number; month: number; day: number };
  dueTime?: { hours?: number; minutes?: number };
  maxPoints?: number;
  alternateLink?: string;
  creationTime?: string;
  updateTime?: string;
  materials?: Array<{
    driveFile?: { driveFile?: { title?: string; alternateLink?: string } };
    youtubeVideo?: { title?: string; alternateLink?: string };
    link?: { title?: string; url?: string };
    form?: { title?: string; formUrl?: string };
  }>;
}

interface RawCourseWorkResponse {
  courseWork?: RawCourseWorkItem[];
}

interface RawSubmissionItem {
  courseWorkId: string;
  state?: SubmissionState;
  late?: boolean;
  assignedGrade?: number;
}

interface RawSubmissionsResponse {
  studentSubmissions?: RawSubmissionItem[];
}

function parseClassroomDueDate(
  dueDate?: { year: number; month: number; day: number },
  dueTime?: { hours?: number; minutes?: number }
): { iso: string | null; hasTime: boolean } {
  if (!dueDate?.year || !dueDate?.month || !dueDate?.day) {
    return { iso: null, hasTime: false };
  }
  if (dueTime && (typeof dueTime.hours === 'number' || typeof dueTime.minutes === 'number')) {
    const dt = new Date(
      Date.UTC(dueDate.year, dueDate.month - 1, dueDate.day, dueTime.hours ?? 0, dueTime.minutes ?? 0, 0)
    );
    return { iso: dt.toISOString(), hasTime: true };
  }
  const dt = new Date(dueDate.year, dueDate.month - 1, dueDate.day, 23, 59, 0);
  return { iso: dt.toISOString(), hasTime: false };
}

function parseMaterials(raw?: RawCourseWorkItem['materials']): AssignmentMaterial[] {
  if (!Array.isArray(raw)) return [];
  const items: AssignmentMaterial[] = [];
  for (const m of raw) {
    if (m.driveFile?.driveFile) {
      items.push({
        title: m.driveFile.driveFile.title || 'Drive Attachment',
        url: m.driveFile.driveFile.alternateLink,
        type: 'drive',
      });
    } else if (m.link) {
      items.push({
        title: m.link.title || m.link.url || 'Reference Link',
        url: m.link.url,
        type: 'link',
      });
    } else if (m.youtubeVideo) {
      items.push({
        title: m.youtubeVideo.title || 'YouTube Video',
        url: m.youtubeVideo.alternateLink,
        type: 'youtube',
      });
    } else if (m.form) {
      items.push({
        title: m.form.title || 'Google Form',
        url: m.form.formUrl,
        type: 'form',
      });
    }
  }
  return items;
}

export async function fetchClassroomData(
  accessToken: string
): Promise<{ courses: Course[]; assignments: Assignment[] }> {
  const coursesRes = await googleFetch<RawClassroomCoursesResponse>(
    'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=30',
    accessToken
  );

  const courses: Course[] = (coursesRes.courses || []).map((c) => ({
    id: c.id,
    name: c.name,
    section: c.section,
    descriptionHeading: c.descriptionHeading,
    alternateLink: c.alternateLink,
    courseState: c.courseState,
  }));

  if (courses.length === 0) {
    return { courses: [], assignments: [] };
  }

  const perCourseResults = await Promise.all(
    courses.map(async (course) => {
      try {
        const [workRes, subRes] = await Promise.all([
          googleFetch<RawCourseWorkResponse>(
            `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(
              course.id
            )}/courseWork?courseWorkStates=PUBLISHED&pageSize=50`,
            accessToken
          ),
          googleFetch<RawSubmissionsResponse>(
            `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(
              course.id
            )}/courseWork/-/studentSubmissions?userId=me&pageSize=100`,
            accessToken
          ).catch(() => ({ studentSubmissions: [] as RawSubmissionItem[] })),
        ]);

        const subMap = new Map<string, RawSubmissionItem>();
        for (const sub of subRes.studentSubmissions || []) {
          subMap.set(sub.courseWorkId, sub);
        }

        return (workRes.courseWork || []).map((item): Assignment => {
          const { iso, hasTime } = parseClassroomDueDate(item.dueDate, item.dueTime);
          const sub = subMap.get(item.id);
          return {
            id: `${course.id}:${item.id}`,
            courseId: course.id,
            courseName: course.name,
            title: item.title || 'Untitled Assignment',
            description: item.description || '',
            dueDateIso: iso,
            hasDueTime: hasTime,
            maxPoints: typeof item.maxPoints === 'number' ? item.maxPoints : null,
            alternateLink: item.alternateLink,
            creationTime: item.creationTime,
            updateTime: item.updateTime,
            submissionState: sub?.state || 'UNKNOWN',
            late: Boolean(sub?.late),
            assignedGrade: typeof sub?.assignedGrade === 'number' ? sub.assignedGrade : null,
            materials: parseMaterials(item.materials),
          };
        });
      } catch (err) {
        if (err instanceof AuthExpiredError) throw err;
        return [];
      }
    })
  );

  const assignments = perCourseResults.flat().sort((a, b) => {
    if (a.dueDateIso && b.dueDateIso) {
      return new Date(a.dueDateIso).getTime() - new Date(b.dueDateIso).getTime();
    }
    if (a.dueDateIso) return -1;
    if (b.dueDateIso) return 1;
    return (b.updateTime || '').localeCompare(a.updateTime || '');
  });

  return { courses, assignments };
}

// ---------- DUAL-SOURCE GMAIL SYNC (STRICTLY CLASSROOM + LINKEDIN ONLY) ----------

const DUAL_SOURCE_GMAIL_QUERY = '(from:classroom.google.com OR from:linkedin.com) newer_than:14d';

interface GmailListResponse {
  messages?: Array<{ id: string; threadId: string }>;
}

interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

interface GmailMessageResponse {
  id: string;
  threadId: string;
  snippet?: string;
  internalDate?: string;
  payload?: {
    headers?: Array<{ name: string; value: string }>;
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailMessagePart[];
  };
}

function decodeBase64Url(data: string): string {
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4;
    const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function findPartByMime(part: GmailMessagePart, targetMime: string): string | null {
  if (part.mimeType === targetMime && part.body?.data) {
    return decodeBase64Url(part.body.data);
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const found = findPartByMime(child, targetMime);
      if (found) return found;
    }
  }
  return null;
}

function extractUrlsFromContent(plain: string, html: string): string[] {
  const candidates: string[] = [];
  const hrefRegex = /href=["'](https?:\/\/[^"'\s<>]+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = hrefRegex.exec(html)) !== null) {
    candidates.push(match[1].replace(/&amp;/g, '&'));
  }
  const urlRegex = /https?:\/\/[^\s<>"')]+/gi;
  while ((match = urlRegex.exec(plain)) !== null) {
    candidates.push(match[0]);
  }

  const seen = new Set<string>();
  const filtered: string[] = [];
  for (const raw of candidates) {
    // Skip unsubscribe, tracking pixels, image assets, and help/settings links
    if (
      /unsubscribe|email-settings|help\.linkedin|privacy|pixel|logo|icon|\.png|\.jpg|\.gif|\.svg/i.test(
        raw
      )
    ) {
      continue;
    }
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
      const clean = u.toString();
      if (!seen.has(clean)) {
        seen.add(clean);
        filtered.push(clean);
      }
    } catch {
      // Skip malformed URLs
    }
    if (filtered.length >= 8) break;
  }
  return filtered;
}

function extractBodyAndLinks(payload?: GmailMessageResponse['payload']): {
  body: string;
  links: string[];
} {
  if (!payload) return { body: '', links: [] };
  const plain = findPartByMime(payload, 'text/plain') || '';
  const html = findPartByMime(payload, 'text/html') || '';
  const body = plain.trim() || (html.trim() ? stripHtmlTags(html) : '');
  const links = extractUrlsFromContent(plain, html);
  return { body, links };
}

export async function fetchDualSourceEmails(
  accessToken: string,
  maxResults = 30
): Promise<{ classroomEmails: ClassroomEmail[]; linkedinEmails: LinkedInEmail[] }> {
  const listRes = await googleFetch<GmailListResponse>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(
      DUAL_SOURCE_GMAIL_QUERY
    )}&maxResults=${maxResults}`,
    accessToken
  );

  const refs = listRes.messages || [];
  if (refs.length === 0) {
    return { classroomEmails: [], linkedinEmails: [] };
  }

  const classroomEmails: ClassroomEmail[] = [];
  const linkedinEmails: LinkedInEmail[] = [];

  const detailed = await Promise.all(
    refs.map(async (ref) => {
      try {
        const msg = await googleFetch<GmailMessageResponse>(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
            ref.id
          )}?format=full`,
          accessToken
        );
        const headers = msg.payload?.headers || [];
        const getHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

        const from = getHeader('From');
        const isClassroom = /classroom\.google\.com/i.test(from);
        const isLinkedIn = !isClassroom && /@([a-z0-9-]+\.)?linkedin\.com/i.test(from);

        // Strictly discard any email not from classroom.google.com or linkedin.com
        if (!isClassroom && !isLinkedIn) {
          return null;
        }

        const subject =
          getHeader('Subject') ||
          (isClassroom ? 'Google Classroom Notification' : 'LinkedIn Alert');
        const rawDate = getHeader('Date');
        const parsedDate = rawDate
          ? new Date(rawDate)
          : msg.internalDate
          ? new Date(Number(msg.internalDate))
          : new Date();
        const validDate = isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
        const { body, links } = extractBodyAndLinks(msg.payload);
        const finalBody = (body || msg.snippet || '').slice(0, 4000);
        const dateDisplay = validDate.toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });

        if (isClassroom) {
          return {
            kind: 'classroom' as const,
            item: {
              id: msg.id,
              threadId: msg.threadId,
              from,
              subject,
              dateIso: validDate.toISOString(),
              dateDisplay,
              snippet: msg.snippet || finalBody.slice(0, 160),
              body: finalBody,
            } satisfies ClassroomEmail,
          };
        }

        return {
          kind: 'linkedin' as const,
          item: {
            id: msg.id,
            threadId: msg.threadId,
            from,
            subject,
            dateIso: validDate.toISOString(),
            dateDisplay,
            snippet: msg.snippet || finalBody.slice(0, 160),
            body: finalBody,
            links,
          } satisfies LinkedInEmail,
        };
      } catch (err) {
        if (err instanceof AuthExpiredError) throw err;
        return null;
      }
    })
  );

  for (const entry of detailed) {
    if (!entry) continue;
    if (entry.kind === 'classroom') {
      classroomEmails.push(entry.item);
    } else {
      linkedinEmails.push(entry.item);
    }
  }

  return {
    classroomEmails: classroomEmails.slice(0, 15),
    linkedinEmails: linkedinEmails.slice(0, 15),
  };
}

// ---------- GOOGLE CALENDAR ----------

interface RawCalendarEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  extendedProperties?: {
    private?: {
      kairoSourceId?: string;
    };
  };
}

interface RawCalendarListResponse {
  items?: RawCalendarEvent[];
}

export async function fetchUpcomingCalendarEvents(
  accessToken: string
): Promise<CalendarEventItem[]> {
  const now = new Date();
  const timeMin = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const timeMax = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString();

  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
    timeMin
  )}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime&maxResults=60`;

  const res = await googleFetch<RawCalendarListResponse>(url, accessToken);
  return (res.items || [])
    .filter((item) => Boolean(item.start?.dateTime || item.start?.date))
    .map((item) => {
      const isAllDay = Boolean(item.start?.date && !item.start?.dateTime);
      return {
        id: item.id,
        summary: item.summary || 'Untitled Event',
        description: item.description,
        location: item.location,
        startIso: item.start?.dateTime || item.start?.date || '',
        endIso: item.end?.dateTime || item.end?.date || item.start?.dateTime || item.start?.date || '',
        isAllDay,
        htmlLink: item.htmlLink,
        kairoSourceId: item.extendedProperties?.private?.kairoSourceId,
      };
    });
}

export async function createCalendarEvent(
  accessToken: string,
  draft: CalendarDraft
): Promise<CalendarEventItem> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  let start: { date?: string; dateTime?: string; timeZone?: string };
  let end: { date?: string; dateTime?: string; timeZone?: string };

  if (draft.isAllDay) {
    const startObj = new Date(`${draft.startDate}T00:00:00`);
    const endObj = new Date(`${draft.endDate || draft.startDate}T00:00:00`);
    if (endObj <= startObj) {
      endObj.setDate(startObj.getDate() + 1);
    } else {
      endObj.setDate(endObj.getDate() + 1);
    }
    const endDateStr = `${endObj.getFullYear()}-${String(endObj.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(endObj.getDate()).padStart(2, '0')}`;
    start = { date: draft.startDate };
    end = { date: endDateStr };
  } else {
    const startDt = new Date(`${draft.startDate}T${draft.startTime || '09:00'}:00`);
    let endDt = new Date(`${draft.endDate || draft.startDate}T${draft.endTime || '10:00'}:00`);
    if (endDt <= startDt) {
      endDt = new Date(startDt.getTime() + 60 * 60 * 1000);
    }
    start = { dateTime: startDt.toISOString(), timeZone };
    end = { dateTime: endDt.toISOString(), timeZone };
  }

  const body: Record<string, unknown> = {
    summary: draft.title.trim(),
    description: draft.description.trim(),
    start,
    end,
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: Math.max(0, draft.reminderMinutes) }],
    },
  };

  if (draft.sourceId) {
    body.extendedProperties = {
      private: {
        kairoSourceId: draft.sourceId,
      },
    };
  }

  const created = await googleFetch<RawCalendarEvent>(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );

  const isAllDay = Boolean(created.start?.date && !created.start?.dateTime);
  return {
    id: created.id,
    summary: created.summary || draft.title,
    description: created.description,
    location: created.location,
    startIso: created.start?.dateTime || created.start?.date || '',
    endIso: created.end?.dateTime || created.end?.date || '',
    isAllDay,
    htmlLink: created.htmlLink,
    kairoSourceId: draft.sourceId,
  };
}

export async function deleteCalendarEvent(accessToken: string, eventId: string): Promise<void> {
  await googleFetch<void>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    accessToken,
    {
      method: 'DELETE',
    }
  );
}
