import type {
  Assignment,
  AssignmentSummary,
  CalendarEventItem,
  ClassroomEmail,
  DailyBriefing,
  EmailAnalysis,
  GateDailyDrill,
  GroundingSource,
  LinkedInEmail,
  Opportunity,
  StudentProfile,
} from '../types/workspace';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function analyzeClassroomEmails(emails: ClassroomEmail[]): Promise<EmailAnalysis[]> {
  if (emails.length === 0) return [];
  // Strict Classroom-only guard
  const classroomOnly = emails.filter((e) => /classroom\.google\.com/i.test(e.from));
  if (classroomOnly.length === 0) return [];

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const res = await postJson<{ analyses: EmailAnalysis[] }>('/api/ai/analyze-emails', {
    emails: classroomOnly.map((e) => ({
      id: e.id,
      from: e.from,
      subject: e.subject,
      date: e.dateIso,
      snippet: e.snippet,
      body: e.body,
    })),
    timezone,
    currentIso: new Date().toISOString(),
  });
  return res.analyses || [];
}

export async function extractLinkedInOpportunities(
  emails: LinkedInEmail[]
): Promise<{ opportunities: Opportunity[]; filteredNoiseCount: number }> {
  if (emails.length === 0) return { opportunities: [], filteredNoiseCount: 0 };
  const linkedinOnly = emails.filter((e) => /linkedin\.com/i.test(e.from));
  if (linkedinOnly.length === 0) return { opportunities: [], filteredNoiseCount: 0 };

  const res = await postJson<{ opportunities: Opportunity[]; filteredNoiseCount: number }>(
    '/api/ai/extract-linkedin',
    {
      emails: linkedinOnly.map((e) => ({
        id: e.id,
        from: e.from,
        subject: e.subject,
        date: e.dateIso,
        snippet: e.snippet,
        body: e.body,
        links: e.links,
      })),
      currentIso: new Date().toISOString(),
    }
  );

  return {
    opportunities: res.opportunities || [],
    filteredNoiseCount: res.filteredNoiseCount || 0,
  };
}

export async function extractQuickPasteOpportunity(
  text: string,
  url: string
): Promise<Opportunity> {
  const res = await postJson<{ opportunity: Opportunity }>('/api/ai/extract-quick-paste', {
    text,
    url,
    currentIso: new Date().toISOString(),
  });
  return res.opportunity;
}

export async function summarizeAssignment(assignment: Assignment): Promise<AssignmentSummary> {
  const res = await postJson<{ summary: AssignmentSummary }>('/api/ai/summarize-assignment', {
    title: assignment.title,
    courseName: assignment.courseName,
    description: assignment.description,
    dueDate: assignment.dueDateIso,
    maxPoints: assignment.maxPoints,
    materialTitles: assignment.materials.map((m) => m.title),
  });
  return res.summary;
}

export async function fetchDailyBriefing(
  assignments: Assignment[],
  emails: ClassroomEmail[],
  analyses: Record<string, EmailAnalysis>,
  calendarEvents: CalendarEventItem[]
): Promise<DailyBriefing> {
  const pendingAssignments = assignments
    .filter((a) => a.submissionState !== 'TURNED_IN' && a.submissionState !== 'RETURNED')
    .slice(0, 10)
    .map((a) => ({
      title: a.title,
      courseName: a.courseName,
      dueIso: a.dueDateIso,
      status: a.submissionState,
    }));

  const emailSummaries = emails.slice(0, 6).map((e) => {
    const a = analyses[e.id];
    return {
      subject: e.subject,
      summary: a?.summary || e.snippet,
      hasEvent: Boolean(a?.hasEvent),
      startIso: a?.startIso,
    };
  });

  const upcomingEvents = calendarEvents.slice(0, 8).map((ev) => ({
    summary: ev.summary,
    start: ev.startIso,
  }));

  const res = await postJson<{ briefing: DailyBriefing }>('/api/ai/daily-briefing', {
    assignments: pendingAssignments,
    emailSummaries,
    calendarEvents: upcomingEvents,
    currentIso: new Date().toISOString(),
  });
  return res.briefing;
}

export async function fetchPublicOpportunities(
  studentProfile: StudentProfile,
  focusTrack = 'all'
): Promise<{
  opportunities: Opportunity[];
  groundingSources: GroundingSource[];
  fetchedAtIso: string;
}> {
  return postJson<{
    opportunities: Opportunity[];
    groundingSources: GroundingSource[];
    fetchedAtIso: string;
  }>('/api/opportunities/public-feeds', {
    studentProfile,
    focusTrack,
    currentIso: new Date().toISOString(),
  });
}

export async function fetchGateDailyDrill(
  dateKey: string,
  focusTopics: string[] = []
): Promise<GateDailyDrill> {
  const res = await postJson<{ drill: GateDailyDrill }>('/api/ai/gate-daily-drill', {
    dateKey,
    focusTopics,
  });
  return res.drill;
}
