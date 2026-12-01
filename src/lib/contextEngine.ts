import { getDaysUntilDate, getTopicsDueForRevision } from '../data/gateSyllabus';
import { isAssignmentDone } from './dateUtils';
import { computeFitnessAnalytics } from './fitnessAnalytics';
import {
  computeFinanceAnalytics,
  formatCurrency,
  getCurrentMonthKey,
  getDefaultFinanceBudgets,
} from './financeAnalytics';
import {
  HELIOS_MODULES,
  type BriefingContextPayload,
  type BuiltBriefingContext,
  type ContextAuditTrail,
  type ContextExcludedSlice,
  type ContextIncludedSlice,
  type HeliosCommandPreferences,
  type HeliosModuleId,
  type ModuleControlState,
  type ModulePriority,
} from '../types/helios';
import type {
  Assignment,
  CalendarEventItem,
  ClassroomEmail,
  EmailAnalysis,
  GateTopicProgress,
  RegisteredEvent,
} from '../types/workspace';
import type { WorkoutRecord } from '../types/fitness';
import type { FinanceBudgetConfig, FinanceTransaction } from '../types/finance';
import type { FocusSessionRecord, QuickAcademicTask } from '../types/focus';
import type { GoalRecord } from '../types/goals';
import type { ChessGameRecord, ChessProfileConfig } from '../types/chess';
import type { BookRecord } from '../types/library';
import { computeChessAnalytics } from './chessAnalysis';
import { computeLibraryAnalytics } from './booksApi';
import { computeGoalProgress } from './goalProgress';

const PRIORITY_WEIGHT: Record<ModulePriority, number> = {
  high: 3,
  normal: 2,
  low: 1,
};

export function getDefaultHeliosPreferences(): HeliosCommandPreferences {
  const modules = {} as Record<HeliosModuleId, ModuleControlState>;
  for (const def of HELIOS_MODULES) {
    modules[def.id] = {
      status: 'active',
      priority: def.defaultPriority,
      allowAiAccess: def.defaultAiAccess,
    };
  }
  return {
    modules,
    defaultFocusWindowMinutes: 90,
    updatedAtIso: new Date().toISOString(),
  };
}

/**
 * Safely merges partial/older persisted preferences with canonical defaults
 * so new modules or fields never break existing user accounts.
 */
export function normalizeHeliosPreferences(raw: unknown): HeliosCommandPreferences {
  const defaults = getDefaultHeliosPreferences();
  if (!raw || typeof raw !== 'object') return defaults;

  const obj = raw as Partial<HeliosCommandPreferences>;
  const rawModules =
    obj.modules && typeof obj.modules === 'object'
      ? (obj.modules as Partial<Record<HeliosModuleId, Partial<ModuleControlState>>>)
      : {};

  const modules = { ...defaults.modules };
  for (const def of HELIOS_MODULES) {
    const incoming = rawModules[def.id];
    if (!incoming || typeof incoming !== 'object') continue;
    const status = incoming.status === 'paused' ? 'paused' : 'active';
    const priority: ModulePriority =
      incoming.priority === 'high' || incoming.priority === 'normal' || incoming.priority === 'low'
        ? incoming.priority
        : def.defaultPriority;
    const allowAiAccess =
      typeof incoming.allowAiAccess === 'boolean' ? incoming.allowAiAccess : def.defaultAiAccess;
    modules[def.id] = { status, priority, allowAiAccess };
  }

  const rawMinutes = Number(obj.defaultFocusWindowMinutes);
  const defaultFocusWindowMinutes =
    Number.isFinite(rawMinutes) && rawMinutes >= 15 && rawMinutes <= 240
      ? Math.round(rawMinutes)
      : defaults.defaultFocusWindowMinutes;

  return {
    modules,
    defaultFocusWindowMinutes,
    updatedAtIso:
      typeof obj.updatedAtIso === 'string' && obj.updatedAtIso
        ? obj.updatedAtIso
        : defaults.updatedAtIso,
  };
}

export interface DailyBriefingContextInput {
  assignments: Assignment[];
  quickTasks?: QuickAcademicTask[];
  emails: ClassroomEmail[];
  analyses: Record<string, EmailAnalysis>;
  calendarEvents: CalendarEventItem[];
  gateTopicProgress: Record<string, GateTopicProgress>;
  registeredEvents: RegisteredEvent[];
  focusSessions?: FocusSessionRecord[];
  workouts?: WorkoutRecord[];
  transactions?: FinanceTransaction[];
  financeBudgets?: FinanceBudgetConfig;
  goals?: GoalRecord[];
  chessGames?: ChessGameRecord[];
  chessProfile?: ChessProfileConfig | null;
  books?: BookRecord[];
  now?: Date;
}

/**
 * Helios Context Engine (Selective & Permission-Gated).
 *
 * Instead of dumping the whole database into Gemini, this function deterministically
 * inspects the user's module pause states, AI privacy toggles, and priority weights,
 * selects only high-signal upcoming records, and returns an auditable ContextAuditTrail
 * explaining every inclusion and exclusion ("Why am I seeing this?").
 */
export function buildDailyBriefingContext(
  input: DailyBriefingContextInput,
  prefs: HeliosCommandPreferences
): BuiltBriefingContext {
  const now = input.now || new Date();
  const included: ContextIncludedSlice[] = [];
  const excluded: ContextExcludedSlice[] = [];
  const activeSignals: string[] = [];

  const payload: BriefingContextPayload = {
    assignments: [],
    emailSummaries: [],
    calendarEvents: [],
    gateRevisions: [],
    registeredCountdowns: [],
    priorityDirectives: [],
    availableMinutes: prefs.defaultFocusWindowMinutes,
  };

  // 1. Academics (Google Classroom + Classroom Mail + Calendar)
  const acadCtrl = prefs.modules.academics;
  if (acadCtrl.status === 'paused') {
    excluded.push({
      moduleId: 'academics',
      label: 'Academic Command',
      reason: 'paused',
      detail: 'Paused by you — excluded from briefing without penalty.',
    });
  } else if (!acadCtrl.allowAiAccess) {
    excluded.push({
      moduleId: 'academics',
      label: 'Academic Command',
      reason: 'ai_disabled',
      detail: 'AI access is turned off for Classroom, Mail, and Calendar.',
    });
  } else {
    const maxAssignments = acadCtrl.priority === 'high' ? 10 : acadCtrl.priority === 'normal' ? 6 : 3;
    const pendingAssignments = input.assignments.filter((a) => !isAssignmentDone(a));

    const urgent48h = pendingAssignments.filter((a) => {
      if (!a.dueDateIso) return false;
      const diffHours = (new Date(a.dueDateIso).getTime() - now.getTime()) / (60 * 60 * 1000);
      return diffHours <= 48;
    });
    if (urgent48h.length > 0) {
      activeSignals.push(
        `${urgent48h.length} assignment${urgent48h.length === 1 ? '' : 's'} due within 48 hours`
      );
    }

    payload.assignments = pendingAssignments.slice(0, maxAssignments).map((a) => ({
      title: a.title,
      courseName: a.courseName,
      dueIso: a.dueDateIso,
      status: a.submissionState,
    }));

    payload.emailSummaries = input.emails.slice(0, acadCtrl.priority === 'low' ? 3 : 6).map((e) => {
      const a = input.analyses[e.id];
      return {
        subject: e.subject,
        summary: a?.summary || e.snippet,
        hasEvent: Boolean(a?.hasEvent),
        startIso: a?.startIso,
      };
    });

    payload.calendarEvents = input.calendarEvents
      .slice(0, acadCtrl.priority === 'low' ? 4 : 8)
      .map((ev) => ({
        summary: ev.summary,
        start: ev.startIso,
      }));

    const totalAcadItems =
      payload.assignments.length + payload.emailSummaries.length + payload.calendarEvents.length;

    if (totalAcadItems > 0) {
      included.push({
        moduleId: 'academics',
        label: 'Academic Command',
        priority: acadCtrl.priority,
        itemCount: totalAcadItems,
        summary: `${payload.assignments.length} pending assignments, ${payload.emailSummaries.length} Classroom mails, ${payload.calendarEvents.length} calendar events`,
      });
    } else {
      excluded.push({
        moduleId: 'academics',
        label: 'Academic Command',
        reason: 'no_data',
        detail: 'No pending assignments, Classroom mail updates, or upcoming events.',
      });
    }
  }

  // 2. GATE CS & DA Hub (only due spaced-repetition revisions)
  const gateCtrl = prefs.modules.gate;
  if (gateCtrl.status === 'paused') {
    excluded.push({
      moduleId: 'gate',
      label: 'GATE CS & DA Hub',
      reason: 'paused',
      detail: 'Paused by you — GATE revisions suppressed from daily briefing.',
    });
  } else if (!gateCtrl.allowAiAccess) {
    excluded.push({
      moduleId: 'gate',
      label: 'GATE CS & DA Hub',
      reason: 'ai_disabled',
      detail: 'AI access is turned off for GATE progress.',
    });
  } else {
    const dueRevs = getTopicsDueForRevision(input.gateTopicProgress, now);
    const maxRevs = gateCtrl.priority === 'high' ? 5 : gateCtrl.priority === 'normal' ? 3 : 2;
    payload.gateRevisions = dueRevs.slice(0, maxRevs).map((item) => ({
      subject: item.topic.subject,
      daysOverdue: item.daysOverdue,
      revisionStage: item.progress.revisionStage,
    }));

    if (payload.gateRevisions.length > 0) {
      activeSignals.push(
        `${dueRevs.length} GATE chapter${dueRevs.length === 1 ? '' : 's'} due for spaced-repetition revision`
      );
      included.push({
        moduleId: 'gate',
        label: 'GATE CS & DA Hub',
        priority: gateCtrl.priority,
        itemCount: payload.gateRevisions.length,
        summary: `${payload.gateRevisions.length} spaced-repetition revision${
          payload.gateRevisions.length === 1 ? '' : 's'
        } due today`,
      });
    } else {
      excluded.push({
        moduleId: 'gate',
        label: 'GATE CS & DA Hub',
        reason: 'no_data',
        detail: 'No GATE chapters are due for revision today.',
      });
    }
  }

  // 3. Opportunities (only registered events happening within 14 days so the briefing stays focused)
  const oppCtrl = prefs.modules.opportunities;
  if (oppCtrl.status === 'paused') {
    excluded.push({
      moduleId: 'opportunities',
      label: 'Opportunity Radar',
      reason: 'paused',
      detail: 'Paused by you — registered event countdowns omitted from briefing.',
    });
  } else if (!oppCtrl.allowAiAccess) {
    excluded.push({
      moduleId: 'opportunities',
      label: 'Opportunity Radar',
      reason: 'ai_disabled',
      detail: 'AI access is turned off for Opportunities & Countdowns.',
    });
  } else {
    const soonEvents = input.registeredEvents
      .map((ev) => ({
        title: ev.title,
        organizer: ev.organizer,
        targetDateIso: ev.targetDateIso,
        daysLeft: getDaysUntilDate(ev.targetDateIso, now),
      }))
      .filter((ev) => ev.daysLeft >= 0 && ev.daysLeft <= 14)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, oppCtrl.priority === 'high' ? 4 : 2);

    payload.registeredCountdowns = soonEvents;

    if (soonEvents.length > 0) {
      activeSignals.push(
        `${soonEvents.length} registered event${soonEvents.length === 1 ? '' : 's'} within 14 days`
      );
      included.push({
        moduleId: 'opportunities',
        label: 'Opportunity Radar',
        priority: oppCtrl.priority,
        itemCount: soonEvents.length,
        summary: `${soonEvents.length} registered countdown${soonEvents.length === 1 ? '' : 's'} within 14 days`,
      });
    } else {
      excluded.push({
        moduleId: 'opportunities',
        label: 'Opportunity Radar',
        reason: 'not_relevant',
        detail: 'No registered events within the next 14 days.',
      });
    }
  }

  // 4. Fitness & Workouts (sensitive domain — strictly opt-in AI access, defaults to OFF)
  const fitCtrl = prefs.modules.fitness;
  if (fitCtrl.status === 'paused') {
    excluded.push({
      moduleId: 'fitness',
      label: 'Fitness & Workouts',
      reason: 'paused',
      detail: 'Paused by you — workout telemetry omitted without penalty.',
    });
  } else if (!fitCtrl.allowAiAccess) {
    excluded.push({
      moduleId: 'fitness',
      label: 'Fitness & Workouts',
      reason: 'ai_disabled',
      detail: 'Private by default — enable AI access in AI & Priorities to include training context.',
    });
  } else {
    const loggedWorkouts = input.workouts || [];
    if (loggedWorkouts.length === 0) {
      excluded.push({
        moduleId: 'fitness',
        label: 'Fitness & Workouts',
        reason: 'no_data',
        detail: 'No workouts logged yet.',
      });
    } else {
      const stats = computeFitnessAnalytics(loggedWorkouts, now);
      const recentTitles = [...loggedWorkouts]
        .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
        .slice(0, fitCtrl.priority === 'high' ? 4 : 2)
        .map((w) => `${w.title} (${w.durationMinutes}m, ${w.dateIso})`);

      payload.fitnessSummary = {
        weeklyWorkouts: stats.weeklyWorkoutCount,
        weeklyMinutes: stats.weeklyDurationMinutes,
        activeStreakDays: stats.activeStreakDays,
        lastWorkoutDateIso: stats.lastWorkoutDateIso,
        recentTitles,
      };
      activeSignals.push(
        `${stats.weeklyWorkoutCount} workout${stats.weeklyWorkoutCount === 1 ? '' : 's'} (${stats.weeklyDurationMinutes}m) in last 7d`
      );
      included.push({
        moduleId: 'fitness',
        label: 'Fitness & Workouts',
        priority: fitCtrl.priority,
        itemCount: stats.weeklyWorkoutCount,
        summary: `${stats.weeklyWorkoutCount} sessions (${stats.weeklyDurationMinutes}m) this week · ${stats.activeStreakDays}d streak`,
      });
    }
  }

  // 5. Personal Finance (sensitive domain — strictly opt-in AI access, defaults to OFF; summary totals only)
  const finCtrl = prefs.modules.finance;
  if (finCtrl.status === 'paused') {
    excluded.push({
      moduleId: 'finance',
      label: 'Personal Finance',
      reason: 'paused',
      detail: 'Paused by you — spending & budget summary omitted.',
    });
  } else if (!finCtrl.allowAiAccess) {
    excluded.push({
      moduleId: 'finance',
      label: 'Personal Finance',
      reason: 'ai_disabled',
      detail: 'Private by default — enable AI access in AI & Priorities to include summarized budget context.',
    });
  } else {
    const allTx = input.transactions || [];
    const currentMonth = getCurrentMonthKey(now);
    const budgets = input.financeBudgets || getDefaultFinanceBudgets();
    const finStats = computeFinanceAnalytics(allTx, budgets, currentMonth);
    if (finStats.transactionCount === 0) {
      excluded.push({
        moduleId: 'finance',
        label: 'Personal Finance',
        reason: 'no_data',
        detail: `No transactions logged for ${finStats.monthLabel} yet.`,
      });
    } else {
      const sym = budgets.currencySymbol || '₹';
      payload.financeSummary = {
        monthLabel: finStats.monthLabel,
        currencySymbol: sym,
        totalIncome: finStats.totalIncome,
        totalExpenses: finStats.totalExpenses,
        netBalance: finStats.netBalance,
        monthlyBudget: budgets.monthlyBudget,
        budgetPctUsed: finStats.overallBudget.limit > 0 ? finStats.overallBudget.pctUsed : null,
        warningCount: finStats.triggeredWarnings.length,
      };
      if (finStats.triggeredWarnings.length > 0) {
        activeSignals.push(
          `${finStats.triggeredWarnings.length} finance budget threshold${
            finStats.triggeredWarnings.length === 1 ? '' : 's'
          } reached`
        );
      }
      included.push({
        moduleId: 'finance',
        label: 'Personal Finance',
        priority: finCtrl.priority,
        itemCount: finStats.transactionCount,
        summary: `${formatCurrency(finStats.totalExpenses, sym)} spent in ${finStats.monthLabel}${
          finStats.overallBudget.limit > 0 ? ` (${finStats.overallBudget.pctUsed}% of budget)` : ''
        }`,
      });
    }
  }

  // 6. Goals & Habits (active cross-domain goals with deterministic live progress)
  const goalsCtrl = prefs.modules.goals;
  if (goalsCtrl.status === 'paused') {
    excluded.push({
      moduleId: 'goals',
      label: 'Goals & Habits',
      reason: 'paused',
      detail: 'Paused by you — goals omitted from AI briefing without penalty.',
    });
  } else if (!goalsCtrl.allowAiAccess) {
    excluded.push({
      moduleId: 'goals',
      label: 'Goals & Habits',
      reason: 'ai_disabled',
      detail: 'AI access is turned off for Goals & Habits.',
    });
  } else {
    const activeGoals = (input.goals || []).filter((g) => g.status === 'active');
    if (activeGoals.length === 0) {
      excluded.push({
        moduleId: 'goals',
        label: 'Goals & Habits',
        reason: 'no_data',
        detail: 'No active goals tracked yet.',
      });
    } else {
      const recordsSnapshot = {
        assignments: input.assignments,
        quickTasks: input.quickTasks || [],
        gateTopicProgress: input.gateTopicProgress,
        focusSessions: input.focusSessions || [],
        workouts: input.workouts || [],
        transactions: input.transactions || [],
        financeBudgets: input.financeBudgets || getDefaultFinanceBudgets(),
        registeredEvents: input.registeredEvents,
        chessGames: input.chessGames || [],
        chessProfile: input.chessProfile || null,
        books: input.books || [],
      };
      const maxGoals = goalsCtrl.priority === 'high' ? 6 : goalsCtrl.priority === 'normal' ? 4 : 2;
      payload.goalsSummary = activeGoals.slice(0, maxGoals).map((g) => {
        const prog = computeGoalProgress(g, recordsSnapshot, now);
        return {
          title: g.title,
          domain: g.domain,
          progressLabel: prog.displayValue,
          percent: prog.percent,
          targetDateIso: g.targetDateIso,
        };
      });
      included.push({
        moduleId: 'goals',
        label: 'Goals & Habits',
        priority: goalsCtrl.priority,
        itemCount: payload.goalsSummary.length,
        summary: `${activeGoals.length} active goal${activeGoals.length === 1 ? '' : 's'} tracked`,
      });
    }
  }

  // 7. Chess Intelligence (public stats, games, and focus openings)
  const chessCtrl = prefs.modules.chess;
  if (chessCtrl.status === 'paused') {
    excluded.push({
      moduleId: 'chess',
      label: 'Chess Intelligence',
      reason: 'paused',
      detail: 'Paused by you — chess progress omitted without penalty.',
    });
  } else if (!chessCtrl.allowAiAccess) {
    excluded.push({
      moduleId: 'chess',
      label: 'Chess Intelligence',
      reason: 'ai_disabled',
      detail: 'AI access is turned off for Chess Intelligence.',
    });
  } else {
    const chessStats = computeChessAnalytics(input.chessGames || [], input.chessProfile || null, {
      now,
    });
    if (chessStats.totalGames === 0 && !chessStats.rapidRating) {
      excluded.push({
        moduleId: 'chess',
        label: 'Chess Intelligence',
        reason: 'no_data',
        detail: 'No Chess.com sync, PGN imports, or logged chess games yet.',
      });
    } else {
      payload.chessSummary = {
        username: input.chessProfile?.username,
        totalGames: chessStats.totalGames,
        gamesLast7d: chessStats.gamesLast7d,
        winRate: chessStats.winRate,
        rapidRating: chessStats.rapidRating,
        focusOpenings: chessStats.focusOpenings.slice(0, 3).map((o) => `${o.openingName} (${o.winRate}%)`),
      };
      included.push({
        moduleId: 'chess',
        label: 'Chess Intelligence',
        priority: chessCtrl.priority,
        itemCount: chessStats.totalGames,
        summary: `${chessStats.totalGames} games (${chessStats.winRate}% win)${
          chessStats.rapidRating ? ` · ${chessStats.rapidRating} Rapid` : ''
        }`,
      });
    }
  }

  // 8. Reading Library (bookshelf progress & total pages read)
  const readingCtrl = prefs.modules.reading;
  if (readingCtrl.status === 'paused') {
    excluded.push({
      moduleId: 'reading',
      label: 'Reading Library',
      reason: 'paused',
      detail: 'Paused by you — reading progress omitted without penalty.',
    });
  } else if (!readingCtrl.allowAiAccess) {
    excluded.push({
      moduleId: 'reading',
      label: 'Reading Library',
      reason: 'ai_disabled',
      detail: 'AI access is turned off for Reading Library.',
    });
  } else {
    const books = input.books || [];
    if (books.length === 0) {
      excluded.push({
        moduleId: 'reading',
        label: 'Reading Library',
        reason: 'no_data',
        detail: 'No books added to Reading Library yet.',
      });
    } else {
      const libStats = computeLibraryAnalytics(books, [], now);
      const currentTitles = books
        .filter((b) => b.status === 'reading')
        .slice(0, 3)
        .map((b) => `${b.title} (${b.currentPage}/${b.totalPages}p)`);
      payload.readingSummary = {
        currentlyReading: libStats.currentlyReading,
        booksCompleted: libStats.booksCompleted,
        totalPagesRead: libStats.totalPagesRead,
        currentTitles,
      };
      included.push({
        moduleId: 'reading',
        label: 'Reading Library',
        priority: readingCtrl.priority,
        itemCount: books.length,
        summary: `${libStats.currentlyReading} reading · ${libStats.booksCompleted} completed · ${libStats.totalPagesRead.toLocaleString()} pages`,
      });
    }
  }

  // 9. Other modules (Focus & Private Journal) — explicitly audit why they were NOT included
  for (const def of HELIOS_MODULES) {
    if (
      def.id === 'academics' ||
      def.id === 'gate' ||
      def.id === 'opportunities' ||
      def.id === 'fitness' ||
      def.id === 'finance' ||
      def.id === 'goals' ||
      def.id === 'chess' ||
      def.id === 'reading'
    ) {
      continue;
    }
    const ctrl = prefs.modules[def.id];
    if (!def.implemented) {
      excluded.push({
        moduleId: def.id,
        label: def.label,
        reason: 'upcoming_module',
        detail: `Scheduled for ${def.phaseLabel}${def.isSensitive ? ' · AI off by default' : ''}.`,
      });
    } else if (def.id === 'journal') {
      excluded.push({
        moduleId: def.id,
        label: def.label,
        reason: ctrl.status === 'paused' ? 'paused' : ctrl.allowAiAccess ? 'not_relevant' : 'ai_disabled',
        detail:
          ctrl.status === 'paused'
            ? 'Paused by you.'
            : ctrl.allowAiAccess
            ? 'Private entries are never auto-sent — trigger opt-in reflection manually inside Private Journal.'
            : 'Private by default — AI access is off.',
      });
    } else if (ctrl.status === 'paused') {
      excluded.push({
        moduleId: def.id,
        label: def.label,
        reason: 'paused',
        detail: 'Paused by you.',
      });
    } else if (!ctrl.allowAiAccess) {
      excluded.push({
        moduleId: def.id,
        label: def.label,
        reason: 'ai_disabled',
        detail: 'AI access disabled.',
      });
    } else {
      excluded.push({
        moduleId: def.id,
        label: def.label,
        reason: 'not_relevant',
        detail: 'Timer state stays local; focus window target is respected.',
      });
    }
  }

  // Sort included slices by user priority weight so Gemini weights them accurately
  included.sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]);
  const priorityOrder = included.map((s) => `${s.label} (${s.priority})`);

  payload.priorityDirectives = [
    ...included.map(
      (s) => `${s.label}: ${s.priority.toUpperCase()} priority (${s.summary})`
    ),
    `Target study block budget: ~${prefs.defaultFocusWindowMinutes} minutes.`,
  ];

  const audit: ContextAuditTrail = {
    intent: 'daily_briefing',
    assembledAtIso: now.toISOString(),
    availableMinutes: prefs.defaultFocusWindowMinutes,
    included,
    excluded,
    priorityOrder,
    activeSignals,
  };

  return {
    payload,
    audit,
    hasAnyApprovedData: included.length > 0,
  };
}

export interface HeliosCommandContextPayload {
  intent: 'weekly_review' | 'command_chat';
  assembledAtIso: string;
  availableMinutes: number;
  priorityDirectives: string[];
  includedModules: Array<{ id: string; label: string; summary: string }>;
  excludedModules: Array<{ id: string; label: string; reason: string; detail: string }>;
  assignments: BriefingContextPayload['assignments'];
  quickTasks: Array<{ title: string; dueIso: string | null; completed: boolean }>;
  calendarEvents: BriefingContextPayload['calendarEvents'];
  gateRevisions: BriefingContextPayload['gateRevisions'];
  registeredCountdowns: BriefingContextPayload['registeredCountdowns'];
  focusSummary?: {
    sessionsLast7d: number;
    minutesLast7d: number;
    recentLabels: string[];
  };
  fitnessSummary?: BriefingContextPayload['fitnessSummary'];
  financeSummary?: BriefingContextPayload['financeSummary'];
  goalsSummary?: BriefingContextPayload['goalsSummary'];
  chessSummary?: BriefingContextPayload['chessSummary'];
  readingSummary?: BriefingContextPayload['readingSummary'];
}

/**
 * Unified permission-gated Context Engine entrypoint for Central Helios AI Command
 * and Cross-Domain Weekly Reviews. Strictly enforces pause states and AI privacy toggles.
 */
export function buildHeliosContext(
  intent: 'weekly_review' | 'command_chat',
  input: DailyBriefingContextInput,
  prefs: HeliosCommandPreferences
): {
  payload: HeliosCommandContextPayload;
  audit: ContextAuditTrail;
  hasAnyApprovedData: boolean;
} {
  const now = input.now || new Date();
  const base = buildDailyBriefingContext(input, prefs);
  const included = [...base.audit.included];
  const excluded = [...base.audit.excluded];

  // Include recent Focus summary for command_chat / weekly_review if Focus is active & AI allowed
  let focusSummary: HeliosCommandContextPayload['focusSummary'];
  const focusCtrl = prefs.modules.focus;
  if (focusCtrl.status === 'active' && focusCtrl.allowAiAccess) {
    const sessions = input.focusSessions || [];
    const weekStartMs = now.getTime() - 6 * 24 * 60 * 60 * 1000;
    const recent = sessions.filter((s) => {
      const t = new Date(`${s.dateKey}T12:00:00`).getTime();
      return !isNaN(t) && t >= weekStartMs;
    });
    if (recent.length > 0) {
      const minutesLast7d = recent.reduce((sum, s) => sum + Math.max(0, s.durationMinutes || 0), 0);
      focusSummary = {
        sessionsLast7d: recent.length,
        minutesLast7d,
        recentLabels: recent.slice(0, 5).map((s) => `${s.targetLabel} (${s.durationMinutes}m)`),
      };
      // Replace the "not_relevant" focus exclusion with an included slice
      const exIdx = excluded.findIndex((e) => e.moduleId === 'focus');
      if (exIdx >= 0) excluded.splice(exIdx, 1);
      included.push({
        moduleId: 'focus',
        label: 'Focus Mode & Pomodoro',
        priority: focusCtrl.priority,
        itemCount: recent.length,
        summary: `${recent.length} sprints (${minutesLast7d}m) in last 7d`,
      });
    }
  }

  const quickTasks =
    prefs.modules.academics.status === 'active' && prefs.modules.academics.allowAiAccess
      ? (input.quickTasks || [])
          .filter((t) => !t.completed)
          .slice(0, 8)
          .map((t) => ({
            title: t.title,
            dueIso: t.dueDateIso,
            completed: t.completed,
          }))
      : [];

  const audit: ContextAuditTrail = {
    ...base.audit,
    intent,
    included,
    excluded,
  };

  const payload: HeliosCommandContextPayload = {
    intent,
    assembledAtIso: now.toISOString(),
    availableMinutes: prefs.defaultFocusWindowMinutes,
    priorityDirectives: base.payload.priorityDirectives,
    includedModules: included.map((s) => ({
      id: s.moduleId,
      label: s.label,
      summary: s.summary,
    })),
    excludedModules: excluded
      .filter((e) => e.reason !== 'upcoming_module')
      .map((e) => ({
        id: e.moduleId,
        label: e.label,
        reason: e.reason,
        detail: e.detail,
      })),
    assignments: base.payload.assignments,
    quickTasks,
    calendarEvents: base.payload.calendarEvents,
    gateRevisions: base.payload.gateRevisions,
    registeredCountdowns: base.payload.registeredCountdowns,
    focusSummary,
    fitnessSummary: base.payload.fitnessSummary,
    financeSummary: base.payload.financeSummary,
    goalsSummary: base.payload.goalsSummary,
    chessSummary: base.payload.chessSummary,
    readingSummary: base.payload.readingSummary,
  };

  return {
    payload,
    audit,
    hasAnyApprovedData: included.length > 0,
  };
}
