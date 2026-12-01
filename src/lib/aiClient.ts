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
import type { FitnessAiInsight } from '../types/fitness';
import type { FinanceAiInsight } from '../types/finance';
import type {
  ProposedAction,
  WeeklyReviewDeterministicStats,
  WeeklyReviewSynthesis,
} from '../types/goals';
import type { ChessCoachAdvice } from '../types/chess';
import type { JournalEntryRecord, JournalReflectionResponse } from '../types/journal';
import type { HeliosCommandContextPayload } from './contextEngine';

import { auth } from './firebaseAuth';
import { isDemoModeActive } from './demoMode';
import {
  simulateDemoAssignmentSummary,
  simulateDemoChessCoach,
  simulateDemoCommandChat,
  simulateDemoDailyBriefing,
  simulateDemoFinanceInsights,
  simulateDemoFitnessInsights,
  simulateDemoGateDailyDrill,
  simulateDemoJournalReflection,
  simulateDemoPublicOpportunities,
  simulateDemoQuickCapture,
  simulateDemoQuickPasteOpportunity,
  simulateDemoWeeklyReview,
} from './demoAiSimulator';

function shouldUseDemoAi(): boolean {
  return isDemoModeActive() && !auth.currentUser;
}

export function sanitizeAiErrorMessage(raw: unknown, status?: number, code?: string): string {
  const text = typeof raw === 'string' ? raw.trim() : '';

  if (code === 'AUTH_REQUIRED' || code === 'AUTH_INVALID' || code === 'AUTH_TOKEN_EXPIRED') {
    return 'Please sign in to Helios to use AI features.';
  }

  if (
    code === 'MISSING_GEMINI_API_KEY' ||
    code === 'INVALID_GEMINI_API_KEY' ||
    code === 'BRIEFING_INVALID' ||
    code === 'AI_EMPTY_RESPONSE' ||
    code === 'AI_TRUNCATED_RESPONSE' ||
    code === 'AI_MALFORMED_JSON'
  ) {
    if (text && text.length <= 280 && !text.startsWith('{')) {
      return text;
    }
  }

  if (
    /^(Missing GEMINI_API_KEY|Invalid GEMINI_API_KEY|Malformed JSON|Empty AI response|Response truncated|AI endpoint returned non-JSON)/i.test(
      text
    ) &&
    text.length <= 280
  ) {
    return text;
  }

  if (code === 'RATE_LIMITED' || status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(text)) {
    return text && text.length < 220 && !text.startsWith('{')
      ? text
      : 'AI rate limit reached momentarily. Your cached workspace remains active — try again in a minute.';
  }

  const isAuthIssue =
    status === 401 ||
    status === 403 ||
    /UNAUTHENTICATED|ACCESS_TOKEN_TYPE_UNSUPPORTED|API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(
      text
    );
  if (isAuthIssue) {
    return 'Invalid GEMINI_API_KEY or session: verify you are signed in and GEMINI_API_KEY is valid in Settings > Secrets, then retry.';
  }

  const looksRawOrTechnical =
    !text ||
    text.startsWith('{') ||
    text.startsWith('[') ||
    text.startsWith('<') ||
    text.includes('"@type"') ||
    text.includes('google.rpc') ||
    text.includes('generativelanguage.googleapis.com') ||
    text.length > 280;

  if (looksRawOrTechnical) {
    return 'Helios could not generate an AI update right now. Your live workspace data remains available.';
  }

  return text;
}

async function getFirebaseIdTokenSafe(forceRefresh = false): Promise<string | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    const token = await user.getIdToken(forceRefresh);
    // Double-guard: never send a Google OAuth access token (ya29.*) as Firebase ID token
    if (!token || /^ya29\./i.test(token)) return null;
    return token;
  } catch {
    return null;
  }
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const isAiRoute = url.startsWith('/api/ai/');

  const execute = async (forceRefreshToken: boolean): Promise<Response> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (isAiRoute) {
      const idToken = await getFirebaseIdTokenSafe(forceRefreshToken);
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    }
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify(body),
    });
  };

  const parseResponseJson = async (
    response: Response
  ): Promise<{ okJson: boolean; data: Record<string, unknown> }> => {
    const rawText = await response.text().catch(() => '');
    if (!rawText.trim()) {
      return { okJson: false, data: {} };
    }
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { okJson: true, data: parsed as Record<string, unknown> };
      }
      return { okJson: false, data: {} };
    } catch {
      return { okJson: false, data: {} };
    }
  };

  let res = await execute(false);
  let parsedRes = await parseResponseJson(res);

  // If the Firebase ID token just expired, refresh once automatically and retry
  if (
    isAiRoute &&
    res.status === 401 &&
    parsedRes.data?.code === 'AUTH_TOKEN_EXPIRED' &&
    auth.currentUser
  ) {
    res = await execute(true);
    parsedRes = await parseResponseJson(res);
  }

  if (!res.ok) {
    throw new Error(
      sanitizeAiErrorMessage(
        parsedRes.data?.error,
        res.status,
        typeof parsedRes.data?.code === 'string' ? parsedRes.data.code : undefined
      )
    );
  }

  if (!parsedRes.okJson) {
    const contentType = res.headers.get('content-type') || 'unknown';
    console.error(
      `[Helios][aiClient] Non-JSON HTTP ${res.status} response from ${url} (content-type: ${contentType}, redirected: ${res.redirected})`
    );
    throw new Error(`AI endpoint returned non-JSON response (HTTP ${res.status}).`);
  }

  return parsedRes.data as T;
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
  if (shouldUseDemoAi()) {
    return simulateDemoQuickPasteOpportunity(text, url);
  }
  const res = await postJson<{ opportunity: Opportunity }>('/api/ai/extract-quick-paste', {
    text,
    url,
    currentIso: new Date().toISOString(),
  });
  return res.opportunity;
}

export async function summarizeAssignment(assignment: Assignment): Promise<AssignmentSummary> {
  if (shouldUseDemoAi()) {
    return simulateDemoAssignmentSummary(assignment);
  }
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

export async function fetchDailyBriefing(payload: {
  assignments: Array<{
    title: string;
    courseName: string;
    dueIso: string | null;
    status: string;
  }>;
  emailSummaries: Array<{
    subject: string;
    summary: string;
    hasEvent: boolean;
    startIso?: string;
  }>;
  calendarEvents: Array<{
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
}): Promise<DailyBriefing> {
  if (shouldUseDemoAi()) {
    return simulateDemoDailyBriefing(payload);
  }
  const res = await postJson<{ briefing?: DailyBriefing }>('/api/ai/daily-briefing', {
    ...payload,
    currentIso: new Date().toISOString(),
  });
  if (!res || typeof res !== 'object' || !res.briefing) {
    throw new Error('Malformed JSON field: briefing (missing from API response).');
  }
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
  if (shouldUseDemoAi()) {
    return simulateDemoPublicOpportunities();
  }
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
  if (shouldUseDemoAi()) {
    return simulateDemoGateDailyDrill(dateKey);
  }
  const res = await postJson<{ drill: GateDailyDrill }>('/api/ai/gate-daily-drill', {
    dateKey,
    focusTopics,
  });
  return res.drill;
}

export interface AiQuickCaptureRawItem {
  title: string;
  module:
    | 'academics'
    | 'gate'
    | 'opportunities'
    | 'focus'
    | 'fitness'
    | 'finance'
    | 'goals'
    | 'chess'
    | 'library'
    | 'journal';
  dueDateIso?: string;
  dueTime?: string;
  durationMinutes?: number;
  amount?: number;
  transactionType?: 'expense' | 'income';
  financeCategory?: string;
  goalDomain?: string;
  targetValue?: number;
  goalUnit?: string;
  chessGameCount?: number;
  chessTimeClass?: 'rapid' | 'blitz' | 'bullet' | 'daily' | 'classical' | 'other';
  bookTitle?: string;
  bookPagesDelta?: number;
  journalMood?: 'calm' | 'focused' | 'energized' | 'grateful' | 'reflective' | 'tired' | 'stressed';
  notes?: string;
  confidence: 'high' | 'medium' | 'low';
  missingFields: string[];
}

export async function parseQuickCaptureWithAi(input: string): Promise<AiQuickCaptureRawItem[]> {
  if (shouldUseDemoAi()) {
    return simulateDemoQuickCapture(input);
  }
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const res = await postJson<{ items: AiQuickCaptureRawItem[] }>('/api/ai/quick-capture', {
    input,
    timezone,
    currentIso: new Date().toISOString(),
  });
  return Array.isArray(res.items) ? res.items : [];
}

export async function fetchFitnessInsights(payload: {
  summary: {
    totalWorkouts: number;
    weeklyWorkoutCount: number;
    weeklyDurationMinutes: number;
    weeklyStrengthVolumeKg: number;
    weeklyCardioKm: number;
    activeStreakDays: number;
  };
  recentWorkouts: Array<{
    dateIso: string;
    title: string;
    primaryFormat: string;
    durationMinutes: number;
    exercises: string[];
  }>;
}): Promise<FitnessAiInsight> {
  if (shouldUseDemoAi()) {
    return simulateDemoFitnessInsights(payload);
  }
  const res = await postJson<{ insight: FitnessAiInsight }>('/api/ai/fitness-insights', {
    ...payload,
    currentIso: new Date().toISOString(),
  });
  return res.insight;
}

export async function fetchFinanceInsights(payload: {
  monthLabel: string;
  currencySymbol: string;
  summary: {
    transactionCount: number;
    totalIncome: number;
    totalExpenses: number;
    netBalance: number;
    monthlyBudget: number;
    budgetPctUsed: number | null;
    recurringTotal: number;
    priorMonthExpenses: number | null;
  };
  topCategories: Array<{ category: string; amount: number; percentage: number }>;
  budgetWarnings: Array<{ label: string; spent: number; limit: number; pctUsed: number }>;
}): Promise<FinanceAiInsight> {
  if (shouldUseDemoAi()) {
    return simulateDemoFinanceInsights(payload);
  }
  const res = await postJson<{ insight: FinanceAiInsight }>('/api/ai/finance-insights', {
    ...payload,
    currentIso: new Date().toISOString(),
  });
  return res.insight;
}

export async function fetchWeeklyReview(
  stats: WeeklyReviewDeterministicStats
): Promise<WeeklyReviewSynthesis> {
  if (shouldUseDemoAi()) {
    return simulateDemoWeeklyReview(stats);
  }
  const res = await postJson<{ review: WeeklyReviewSynthesis }>('/api/ai/weekly-review', {
    periodStartIso: stats.periodStartIso,
    periodEndIso: stats.periodEndIso,
    includedModules: stats.includedModules,
    excludedModules: stats.excludedModules,
    rawMetrics: stats.rawMetrics,
    currentIso: new Date().toISOString(),
  });
  return res.review;
}

export async function sendHeliosCommandChat(payload: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: HeliosCommandContextPayload;
}): Promise<{ reply: string; proposedActions: ProposedAction[] }> {
  if (shouldUseDemoAi()) {
    return simulateDemoCommandChat(payload);
  }
  return postJson<{ reply: string; proposedActions: ProposedAction[] }>('/api/ai/command-chat', {
    ...payload,
    currentIso: new Date().toISOString(),
  });
}

export async function fetchChessCoach(payload: {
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
  criticalMoments: Array<{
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
  openingStats: Array<{
    eco: string;
    openingName: string;
    games: number;
    winRate: number;
    whiteWinRate: number | null;
    blackWinRate: number | null;
  }>;
  recentSummary: {
    totalGames: number;
    winRate: number;
    rapidRating: number | null;
  };
}): Promise<ChessCoachAdvice> {
  if (shouldUseDemoAi()) {
    return simulateDemoChessCoach(payload);
  }
  const res = await postJson<{ advice: ChessCoachAdvice }>('/api/ai/chess-coach', payload);
  return res.advice;
}

export async function fetchJournalReflection(
  entries: JournalEntryRecord[],
  userConsentGranted: boolean
): Promise<JournalReflectionResponse> {
  if (shouldUseDemoAi()) {
    return simulateDemoJournalReflection(entries, userConsentGranted);
  }
  const res = await postJson<{ reflection: JournalReflectionResponse }>('/api/ai/journal-reflect', {
    userConsentGranted,
    entries: entries.slice(0, 5).map((e) => ({
      dateIso: e.dateIso,
      title: e.title,
      mood: e.mood,
      content: e.content,
      highlight: e.highlight,
      gratitude: e.gratitude,
      challenge: e.challenge,
      tags: e.tags,
    })),
  });
  return res.reflection;
}



