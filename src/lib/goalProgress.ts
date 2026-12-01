import { GATE_SYLLABUS, addDaysIso, getDaysUntilDate, getTodayIso, getTopicsDueForRevision } from '../data/gateSyllabus';
import { isAssignmentDone } from './dateUtils';
import { computeFitnessAnalytics } from './fitnessAnalytics';
import {
  computeFinanceAnalytics,
  formatCurrency,
  getCurrentMonthKey,
  getDefaultFinanceBudgets,
} from './financeAnalytics';
import type { HeliosCommandPreferences } from '../types/helios';
import type { Assignment, GateTopicProgress, RegisteredEvent } from '../types/workspace';
import type { FocusSessionRecord, QuickAcademicTask } from '../types/focus';
import type { WorkoutRecord } from '../types/fitness';
import type { FinanceBudgetConfig, FinanceTransaction } from '../types/finance';
import type { ChessGameRecord, ChessProfileConfig } from '../types/chess';
import type { BookRecord } from '../types/library';
import { computeChessAnalytics } from './chessAnalysis';
import { computeLibraryAnalytics } from './booksApi';
import type {
  ComputedGoalProgress,
  GoalAutoLinkMetric,
  GoalCadence,
  GoalDomain,
  GoalRecord,
  WeeklyExcludedModule,
  WeeklyModuleStatCard,
  WeeklyReviewDeterministicStats,
} from '../types/goals';

export interface GoalDomainMeta {
  id: GoalDomain;
  label: string;
  shortLabel: string;
  accentClass: string;
  upcoming?: boolean;
}

export const GOAL_DOMAINS: readonly GoalDomainMeta[] = [
  {
    id: 'academics',
    label: 'Academics',
    shortLabel: 'Academics',
    accentClass: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
  },
  {
    id: 'gate',
    label: 'GATE CS & DA',
    shortLabel: 'GATE',
    accentClass: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
  },
  {
    id: 'focus',
    label: 'Focus & Deep Work',
    shortLabel: 'Focus',
    accentClass: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
  },
  {
    id: 'fitness',
    label: 'Fitness & Workouts',
    shortLabel: 'Fitness',
    accentClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  },
  {
    id: 'finance',
    label: 'Personal Finance',
    shortLabel: 'Finance',
    accentClass: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25',
  },
  {
    id: 'opportunities',
    label: 'Opportunities',
    shortLabel: 'Opps',
    accentClass: 'text-violet-600 dark:text-violet-400 bg-violet-500/10 border-violet-500/25',
  },
  {
    id: 'chess',
    label: 'Chess',
    shortLabel: 'Chess',
    accentClass: 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-500/25',
  },
  {
    id: 'reading',
    label: 'Reading',
    shortLabel: 'Reading',
    accentClass: 'text-teal-600 dark:text-teal-400 bg-teal-500/10 border-teal-500/25',
  },
  {
    id: 'personal',
    label: 'Personal',
    shortLabel: 'Personal',
    accentClass: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/25',
  },
] as const;

export const GOAL_DOMAIN_MAP: Record<GoalDomain, GoalDomainMeta> = GOAL_DOMAINS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<GoalDomain, GoalDomainMeta>
);

export interface AutoMetricDefinition {
  id: GoalAutoLinkMetric;
  label: string;
  domain: GoalDomain;
  defaultUnit: string;
  defaultTarget: number;
  defaultCadence: GoalCadence;
  isCapMetric?: boolean;
  description: string;
}

export const AUTO_LINK_METRICS: readonly AutoMetricDefinition[] = [
  {
    id: 'workouts_weekly',
    label: 'Workouts logged (last 7 days)',
    domain: 'fitness',
    defaultUnit: 'workouts',
    defaultTarget: 4,
    defaultCadence: 'weekly',
    description: 'Counts logged Fitness sessions in the rolling 7-day window.',
  },
  {
    id: 'workouts_monthly',
    label: 'Workouts logged (this month)',
    domain: 'fitness',
    defaultUnit: 'workouts',
    defaultTarget: 16,
    defaultCadence: 'monthly',
    description: 'Counts logged Fitness sessions in the current calendar month.',
  },
  {
    id: 'focus_sessions_weekly',
    label: 'Focus sessions (last 7 days)',
    domain: 'focus',
    defaultUnit: 'sessions',
    defaultTarget: 10,
    defaultCadence: 'weekly',
    description: 'Counts completed Focus/Pomodoro sprints in the last 7 days.',
  },
  {
    id: 'focus_sessions_monthly',
    label: 'Focus sessions (this month)',
    domain: 'focus',
    defaultUnit: 'sessions',
    defaultTarget: 25,
    defaultCadence: 'monthly',
    description: 'Counts completed Focus/Pomodoro sprints in the current month.',
  },
  {
    id: 'focus_minutes_weekly',
    label: 'Focus minutes (last 7 days)',
    domain: 'focus',
    defaultUnit: 'min',
    defaultTarget: 300,
    defaultCadence: 'weekly',
    description: 'Sums verified Focus minutes logged over the last 7 days.',
  },
  {
    id: 'gate_chapters_completed',
    label: 'GATE chapters completed',
    domain: 'gate',
    defaultUnit: 'chapters',
    defaultTarget: 5,
    defaultCadence: 'ongoing',
    description: 'Counts GATE CS & DA syllabus chapters marked completed or mastered.',
  },
  {
    id: 'gate_subtopics_completed',
    label: 'GATE subtopics checked off',
    domain: 'gate',
    defaultUnit: 'subtopics',
    defaultTarget: 20,
    defaultCadence: 'deadline',
    description: 'Counts completed subtopic checklist items across the GATE syllabus.',
  },
  {
    id: 'finance_monthly_spend_cap',
    label: 'Monthly spending cap (stay under)',
    domain: 'finance',
    defaultUnit: '₹',
    defaultTarget: 5000,
    defaultCadence: 'monthly',
    isCapMetric: true,
    description: 'Tracks current-month logged expenses against your chosen cap.',
  },
  {
    id: 'academic_tasks_completed',
    label: 'Completed assignments & tasks',
    domain: 'academics',
    defaultUnit: 'tasks',
    defaultTarget: 10,
    defaultCadence: 'monthly',
    description: 'Counts turned-in Classroom assignments plus completed Quick Tasks.',
  },
  {
    id: 'registered_events_count',
    label: 'Registered hackathons / events',
    domain: 'opportunities',
    defaultUnit: 'events',
    defaultTarget: 3,
    defaultCadence: 'ongoing',
    description: 'Counts pinned events in your Registered Countdowns.',
  },
  {
    id: 'chess_games_played',
    label: 'Chess games played (last 7 days)',
    domain: 'chess',
    defaultUnit: 'games',
    defaultTarget: 10,
    defaultCadence: 'weekly',
    description: 'Counts synced Chess.com, PGN imported, and quick-logged games over the last 7 days.',
  },
  {
    id: 'chess_rapid_rating',
    label: 'Chess Rapid rating target',
    domain: 'chess',
    defaultUnit: 'Elo',
    defaultTarget: 1200,
    defaultCadence: 'ongoing',
    description: 'Tracks your live Chess.com Rapid rating (or latest Rapid game rating).',
  },
  {
    id: 'books_completed',
    label: 'Books completed',
    domain: 'reading',
    defaultUnit: 'books',
    defaultTarget: 12,
    defaultCadence: 'ongoing',
    description: 'Counts books marked Completed in your Reading Library (monthly cadence counts this month).',
  },
  {
    id: 'pages_read',
    label: 'Total pages read',
    domain: 'reading',
    defaultUnit: 'pages',
    defaultTarget: 1000,
    defaultCadence: 'ongoing',
    description: 'Sums verified pages read across your Reading Library bookshelf.',
  },
] as const;

export interface HeliosRecordsSnapshot {
  assignments: Assignment[];
  quickTasks: QuickAcademicTask[];
  gateTopicProgress: Record<string, GateTopicProgress>;
  focusSessions: FocusSessionRecord[];
  workouts: WorkoutRecord[];
  transactions: FinanceTransaction[];
  financeBudgets: FinanceBudgetConfig;
  registeredEvents: RegisteredEvent[];
  chessGames?: ChessGameRecord[];
  chessProfile?: ChessProfileConfig | null;
  books?: BookRecord[];
}

function isWithinLast7Days(dateIso: string, now: Date): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
  const startIso = addDaysIso(now, -6);
  const endIso = getTodayIso(now);
  return dateIso >= startIso && dateIso <= endIso;
}

/**
 * Deterministically computes progress for any goal directly from Helios module records
 * (zero duplicate tracking and zero AI math).
 */
export function computeGoalProgress(
  goal: GoalRecord,
  records: HeliosRecordsSnapshot,
  now = new Date()
): ComputedGoalProgress {
  const safeTarget = Math.max(1, Number(goal.targetValue) || 1);
  const currentMonthKey = getCurrentMonthKey(now);
  const sym = records.financeBudgets?.currencySymbol || '₹';

  if (goal.trackingMode === 'milestones') {
    const total = goal.milestones.length;
    const done = goal.milestones.filter((m) => m.done).length;
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    return {
      currentValue: done,
      targetValue: total,
      percent: pct,
      displayValue: total > 0 ? `${done} / ${total} milestones` : 'No milestones yet',
      detailLabel:
        total > 0
          ? `${pct}% complete`
          : 'Add checklist milestones to track step-by-step progress',
      isAutoLinked: false,
      isCapMetric: false,
      isMet: total > 0 && done >= total,
    };
  }

  if (goal.trackingMode === 'auto_linked' && goal.autoMetric) {
    let current = 0;
    let detailLabel = 'Auto-synced from Helios records';
    let isCapMetric = false;

    switch (goal.autoMetric) {
      case 'workouts_weekly': {
        current = records.workouts.filter((w) => isWithinLast7Days(w.dateIso, now)).length;
        detailLabel = 'Auto-synced · Fitness logs (last 7 days)';
        break;
      }
      case 'workouts_monthly': {
        current = records.workouts.filter((w) => w.dateIso.startsWith(currentMonthKey)).length;
        detailLabel = `Auto-synced · Fitness logs (${currentMonthKey})`;
        break;
      }
      case 'focus_sessions_weekly': {
        current = records.focusSessions.filter((s) => isWithinLast7Days(s.dateKey, now)).length;
        detailLabel = 'Auto-synced · Focus sessions (last 7 days)';
        break;
      }
      case 'focus_sessions_monthly': {
        current = records.focusSessions.filter((s) => s.dateKey.startsWith(currentMonthKey)).length;
        detailLabel = `Auto-synced · Focus sessions (${currentMonthKey})`;
        break;
      }
      case 'focus_minutes_weekly': {
        current = records.focusSessions
          .filter((s) => isWithinLast7Days(s.dateKey, now))
          .reduce((sum, s) => sum + Math.max(0, s.durationMinutes || 0), 0);
        detailLabel = 'Auto-synced · Verified focus minutes (last 7 days)';
        break;
      }
      case 'gate_chapters_completed': {
        current = Object.values(records.gateTopicProgress).filter(
          (p) => Boolean(p.completed) || p.status === 'mastered'
        ).length;
        detailLabel = `Auto-synced · GATE CS & DA (${current}/${GATE_SYLLABUS.length} chapters)`;
        break;
      }
      case 'gate_subtopics_completed': {
        current = Object.values(records.gateTopicProgress).reduce(
          (sum, p) => sum + (Array.isArray(p.completedSubtopics) ? p.completedSubtopics.length : 0),
          0
        );
        detailLabel = 'Auto-synced · GATE syllabus subtopic checklist';
        break;
      }
      case 'finance_monthly_spend_cap': {
        isCapMetric = true;
        const finStats = computeFinanceAnalytics(
          records.transactions,
          records.financeBudgets || getDefaultFinanceBudgets(),
          currentMonthKey
        );
        current = Math.round(finStats.totalExpenses * 100) / 100;
        const remaining = Math.max(0, Math.round((safeTarget - current) * 100) / 100);
        const within = current <= safeTarget;
        const pct = Math.min(100, Math.round((current / safeTarget) * 100));
        return {
          currentValue: current,
          targetValue: safeTarget,
          percent: pct,
          displayValue: `${formatCurrency(current, sym)} / ${formatCurrency(safeTarget, sym)}`,
          detailLabel: within
            ? `Auto-synced · ${formatCurrency(remaining, sym)} remaining in ${finStats.monthLabel}`
            : `Auto-synced · ${formatCurrency(current - safeTarget, sym)} above cap in ${finStats.monthLabel}`,
          isAutoLinked: true,
          isCapMetric: true,
          isCapWithin: within,
          isMet: within,
        };
      }
      case 'academic_tasks_completed': {
        const doneAssignments = records.assignments.filter((a) => isAssignmentDone(a)).length;
        const doneQuick = records.quickTasks.filter((t) => t.completed).length;
        current = doneAssignments + doneQuick;
        detailLabel = `Auto-synced · ${doneAssignments} Classroom + ${doneQuick} Quick Tasks done`;
        break;
      }
      case 'registered_events_count': {
        current = records.registeredEvents.length;
        detailLabel = 'Auto-synced · Opportunity Radar countdowns';
        break;
      }
      case 'chess_games_played': {
        const chessStats = computeChessAnalytics(
          records.chessGames || [],
          records.chessProfile || null,
          { now }
        );
        current = chessStats.gamesLast7d;
        detailLabel = 'Auto-synced · Chess games played (last 7 days)';
        break;
      }
      case 'chess_rapid_rating': {
        const chessStats = computeChessAnalytics(
          records.chessGames || [],
          records.chessProfile || null,
          { now }
        );
        current = chessStats.rapidRating || 0;
        detailLabel = chessStats.rapidRating
          ? `Auto-synced · Current Rapid rating (${chessStats.rapidRating})`
          : 'Auto-synced · Sync Chess.com or import Rapid PGNs to populate';
        break;
      }
      case 'books_completed': {
        const libStats = computeLibraryAnalytics(records.books || [], [], now);
        current =
          goal.cadence === 'monthly'
            ? libStats.booksCompletedThisMonth
            : libStats.booksCompleted;
        detailLabel =
          goal.cadence === 'monthly'
            ? `Auto-synced · Books completed this month (${libStats.booksCompleted} total)`
            : `Auto-synced · Completed books in Reading Library`;
        break;
      }
      case 'pages_read': {
        const libStats = computeLibraryAnalytics(records.books || [], [], now);
        current = libStats.totalPagesRead;
        detailLabel = `Auto-synced · Verified pages logged across ${libStats.totalBooks} book${
          libStats.totalBooks === 1 ? '' : 's'
        }`;
        break;
      }
    }

    const pct = Math.min(100, Math.round((current / safeTarget) * 100));
    return {
      currentValue: current,
      targetValue: safeTarget,
      percent: pct,
      displayValue: `${current} / ${safeTarget} ${goal.unit}`.trim(),
      detailLabel,
      isAutoLinked: true,
      isCapMetric,
      isMet: current >= safeTarget,
    };
  }

  // Manual numeric counter mode
  const current = Math.max(0, Number(goal.currentValue) || 0);
  const pct = Math.min(100, Math.round((current / safeTarget) * 100));
  return {
    currentValue: current,
    targetValue: safeTarget,
    percent: pct,
    displayValue: `${current} / ${safeTarget} ${goal.unit}`.trim(),
    detailLabel: 'Manual progress counter',
    isAutoLinked: false,
    isCapMetric: false,
    isMet: current >= safeTarget,
  };
}

/**
 * Computes deterministic 7-day cross-domain telemetry strictly honoring module pause states
 * and explicit AI access permissions. Never invents data for paused or restricted modules.
 */
export function computeWeeklyReviewStats(
  records: HeliosRecordsSnapshot & { goals: GoalRecord[] },
  prefs: HeliosCommandPreferences,
  now = new Date()
): WeeklyReviewDeterministicStats {
  const periodStartIso = addDaysIso(now, -6);
  const periodEndIso = getTodayIso(now);
  const includedModules: WeeklyModuleStatCard[] = [];
  const excludedModules: WeeklyExcludedModule[] = [];
  const rawMetrics: WeeklyReviewDeterministicStats['rawMetrics'] = {};

  // 1. Academics
  const acadCtrl = prefs.modules.academics;
  if (acadCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'academics',
      label: 'Academic Command',
      reason: 'paused',
      detail: 'Paused by you — excluded without penalty.',
    });
  } else if (!acadCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'academics',
      label: 'Academic Command',
      reason: 'ai_disabled',
      detail: 'AI access is disabled for Academics.',
    });
  } else {
    const completedAssignments = records.assignments.filter((a) => isAssignmentDone(a)).length;
    const pendingAssignments = records.assignments.length - completedAssignments;
    const quickTasksCompleted = records.quickTasks.filter((t) => t.completed).length;
    const quickTasksOpen = records.quickTasks.length - quickTasksCompleted;
    const dueWithin7Days = records.assignments.filter((a) => {
      if (isAssignmentDone(a) || !a.dueDateIso) return false;
      const days = getDaysUntilDate(a.dueDateIso.slice(0, 10), now);
      return days >= 0 && days <= 7;
    }).length;

    if (records.assignments.length + records.quickTasks.length === 0) {
      excludedModules.push({
        moduleId: 'academics',
        label: 'Academic Command',
        reason: 'no_data',
        detail: 'No Classroom assignments or Quick Tasks logged yet.',
      });
    } else {
      rawMetrics.academics = {
        pendingAssignments,
        completedAssignments,
        quickTasksCompleted,
        quickTasksOpen,
        dueWithin7Days,
      };
      includedModules.push({
        moduleId: 'academics',
        label: 'Academics',
        primaryMetric: `${completedAssignments + quickTasksCompleted} done`,
        secondaryDetail: `${pendingAssignments + quickTasksOpen} open · ${dueWithin7Days} due in 7d`,
      });
    }
  }

  // 2. GATE CS & DA
  const gateCtrl = prefs.modules.gate;
  if (gateCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'gate',
      label: 'GATE CS & DA Hub',
      reason: 'paused',
      detail: 'Paused by you — excluded without penalty.',
    });
  } else if (!gateCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'gate',
      label: 'GATE CS & DA Hub',
      reason: 'ai_disabled',
      detail: 'AI access is disabled for GATE Prep.',
    });
  } else {
    const progressVals = Object.values(records.gateTopicProgress);
    const chaptersCompleted = progressVals.filter(
      (p) => Boolean(p.completed) || p.status === 'mastered'
    ).length;
    const subtopicsCompleted = progressVals.reduce(
      (sum, p) => sum + (Array.isArray(p.completedSubtopics) ? p.completedSubtopics.length : 0),
      0
    );
    const studiedLast7d = progressVals.filter(
      (p) => typeof p.lastStudiedIso === 'string' && isWithinLast7Days(p.lastStudiedIso.slice(0, 10), now)
    ).length;
    const dueForRevision = getTopicsDueForRevision(records.gateTopicProgress, now).length;

    if (progressVals.length === 0) {
      excludedModules.push({
        moduleId: 'gate',
        label: 'GATE CS & DA Hub',
        reason: 'no_data',
        detail: 'No GATE syllabus chapters tracked yet.',
      });
    } else {
      rawMetrics.gate = {
        chaptersCompleted,
        totalChapters: GATE_SYLLABUS.length,
        subtopicsCompleted,
        studiedLast7d,
        dueForRevision,
      };
      includedModules.push({
        moduleId: 'gate',
        label: 'GATE CS & DA',
        primaryMetric: `${studiedLast7d} touched (7d)`,
        secondaryDetail: `${chaptersCompleted}/${GATE_SYLLABUS.length} mastered · ${dueForRevision} due rev`,
      });
    }
  }

  // 3. Focus Sessions
  const focusCtrl = prefs.modules.focus;
  if (focusCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'focus',
      label: 'Focus Mode',
      reason: 'paused',
      detail: 'Paused by you.',
    });
  } else if (!focusCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'focus',
      label: 'Focus Mode',
      reason: 'ai_disabled',
      detail: 'AI access is disabled for Focus sessions.',
    });
  } else {
    const weekSessions = records.focusSessions.filter((s) => isWithinLast7Days(s.dateKey, now));
    const minutesLast7d = weekSessions.reduce((sum, s) => sum + Math.max(0, s.durationMinutes || 0), 0);
    const activeDaysLast7d = new Set(weekSessions.map((s) => s.dateKey)).size;

    if (weekSessions.length === 0 && records.focusSessions.length === 0) {
      excludedModules.push({
        moduleId: 'focus',
        label: 'Focus Mode',
        reason: 'no_data',
        detail: 'No completed focus sprints logged yet.',
      });
    } else {
      rawMetrics.focus = {
        sessionsLast7d: weekSessions.length,
        minutesLast7d,
        activeDaysLast7d,
      };
      includedModules.push({
        moduleId: 'focus',
        label: 'Focus Sprints',
        primaryMetric: `${minutesLast7d}m`,
        secondaryDetail: `${weekSessions.length} session${weekSessions.length === 1 ? '' : 's'} across ${activeDaysLast7d}d`,
      });
    }
  }

  // 4. Fitness (Sensitive — opt-in)
  const fitCtrl = prefs.modules.fitness;
  if (fitCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'fitness',
      label: 'Fitness & Workouts',
      reason: 'paused',
      detail: 'Paused by you — excluded without penalty.',
    });
  } else if (!fitCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'fitness',
      label: 'Fitness & Workouts',
      reason: 'ai_disabled',
      detail: 'Private by default — enable AI access in AI & Priorities to include.',
    });
  } else if (records.workouts.length === 0) {
    excludedModules.push({
      moduleId: 'fitness',
      label: 'Fitness & Workouts',
      reason: 'no_data',
      detail: 'No workouts logged yet.',
    });
  } else {
    const stats = computeFitnessAnalytics(records.workouts, now);
    rawMetrics.fitness = {
      workoutsLast7d: stats.weeklyWorkoutCount,
      minutesLast7d: stats.weeklyDurationMinutes,
      activeStreakDays: stats.activeStreakDays,
    };
    includedModules.push({
      moduleId: 'fitness',
      label: 'Fitness',
      primaryMetric: `${stats.weeklyWorkoutCount} workouts`,
      secondaryDetail: `${stats.weeklyDurationMinutes}m active · ${stats.activeStreakDays}d streak`,
    });
  }

  // 5. Personal Finance (Sensitive — opt-in, summarized totals only)
  const finCtrl = prefs.modules.finance;
  if (finCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'finance',
      label: 'Personal Finance',
      reason: 'paused',
      detail: 'Paused by you.',
    });
  } else if (!finCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'finance',
      label: 'Personal Finance',
      reason: 'ai_disabled',
      detail: 'Private by default — enable AI access in AI & Priorities to include monthly totals.',
    });
  } else {
    const monthKey = getCurrentMonthKey(now);
    const finStats = computeFinanceAnalytics(records.transactions, records.financeBudgets, monthKey);
    if (finStats.transactionCount === 0) {
      excludedModules.push({
        moduleId: 'finance',
        label: 'Personal Finance',
        reason: 'no_data',
        detail: `No transactions logged in ${finStats.monthLabel} yet.`,
      });
    } else {
      const sym = records.financeBudgets.currencySymbol || '₹';
      rawMetrics.finance = {
        monthLabel: finStats.monthLabel,
        currencySymbol: sym,
        totalExpenses: finStats.totalExpenses,
        totalIncome: finStats.totalIncome,
        monthlyBudget: records.financeBudgets.monthlyBudget,
        budgetPctUsed: finStats.overallBudget.limit > 0 ? finStats.overallBudget.pctUsed : null,
        warningCount: finStats.triggeredWarnings.length,
      };
      includedModules.push({
        moduleId: 'finance',
        label: 'Finance',
        primaryMetric: formatCurrency(finStats.totalExpenses, sym),
        secondaryDetail:
          finStats.overallBudget.limit > 0
            ? `${finStats.overallBudget.pctUsed}% of ${finStats.monthLabel} budget`
            : `${finStats.transactionCount} entries in ${finStats.monthLabel}`,
      });
    }
  }

  // 6. Opportunities
  const oppCtrl = prefs.modules.opportunities;
  if (oppCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'opportunities',
      label: 'Opportunity Radar',
      reason: 'paused',
      detail: 'Paused by you.',
    });
  } else if (!oppCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'opportunities',
      label: 'Opportunity Radar',
      reason: 'ai_disabled',
      detail: 'AI access is disabled for Opportunities.',
    });
  } else if (records.registeredEvents.length === 0) {
    excludedModules.push({
      moduleId: 'opportunities',
      label: 'Opportunity Radar',
      reason: 'no_data',
      detail: 'No registered event countdowns pinned.',
    });
  } else {
    const upcomingWithin14d = records.registeredEvents.filter((ev) => {
      const d = getDaysUntilDate(ev.targetDateIso, now);
      return d >= 0 && d <= 14;
    }).length;
    rawMetrics.opportunities = {
      registeredCount: records.registeredEvents.length,
      upcomingWithin14d,
    };
    includedModules.push({
      moduleId: 'opportunities',
      label: 'Opportunities',
      primaryMetric: `${records.registeredEvents.length} pinned`,
      secondaryDetail: `${upcomingWithin14d} happening within 14d`,
    });
  }

  // 7. Unified Goals & Habits
  const goalsCtrl = prefs.modules.goals;
  if (goalsCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'goals',
      label: 'Goals & Habits',
      reason: 'paused',
      detail: 'Paused by you — excluded without penalty.',
    });
  } else if (!goalsCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'goals',
      label: 'Goals & Habits',
      reason: 'ai_disabled',
      detail: 'AI access is disabled for Goals.',
    });
  } else if (records.goals.length === 0) {
    excludedModules.push({
      moduleId: 'goals',
      label: 'Goals & Habits',
      reason: 'no_data',
      detail: 'No goals created yet.',
    });
  } else {
    const activeGoals = records.goals.filter((g) => g.status === 'active');
    const pausedCount = records.goals.filter((g) => g.status === 'paused').length;
    const completedCount = records.goals.filter((g) => g.status === 'completed').length;
    const summaries = activeGoals.slice(0, 8).map((g) => {
      const prog = computeGoalProgress(g, records, now);
      return {
        title: g.title,
        domain: g.domain,
        progressLabel: prog.displayValue,
        percent: prog.percent,
        met: prog.isMet,
      };
    });
    const goalsMetOrOnTrack = summaries.filter((s) => s.met || s.percent >= 50).length;

    rawMetrics.goals = {
      activeCount: activeGoals.length,
      pausedCount,
      completedCount,
      goalsMetOrOnTrack,
      summaries: summaries.map(({ title, domain, progressLabel, percent }) => ({
        title,
        domain,
        progressLabel,
        percent,
      })),
    };
    includedModules.push({
      moduleId: 'goals',
      label: 'Goals',
      primaryMetric: `${activeGoals.length} active`,
      secondaryDetail: `${completedCount} completed · ${goalsMetOrOnTrack} on track`,
    });
  }

  // 8. Chess Intelligence
  const chessCtrl = prefs.modules.chess;
  if (chessCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'chess',
      label: 'Chess Intelligence',
      reason: 'paused',
      detail: 'Paused by you — excluded without penalty.',
    });
  } else if (!chessCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'chess',
      label: 'Chess Intelligence',
      reason: 'ai_disabled',
      detail: 'AI access is disabled for Chess Intelligence.',
    });
  } else {
    const chessStats = computeChessAnalytics(
      records.chessGames || [],
      records.chessProfile || null,
      { now }
    );
    if (chessStats.totalGames === 0 && !chessStats.rapidRating) {
      excludedModules.push({
        moduleId: 'chess',
        label: 'Chess Intelligence',
        reason: 'no_data',
        detail: 'No Chess.com sync, imported PGNs, or logged games yet.',
      });
    } else {
      rawMetrics.chess = {
        gamesLast7d: chessStats.gamesLast7d,
        totalGames: chessStats.totalGames,
        winRate: chessStats.winRate,
        rapidRating: chessStats.rapidRating,
        topFocusOpening: chessStats.focusOpenings[0]?.openingName,
      };
      includedModules.push({
        moduleId: 'chess',
        label: 'Chess',
        primaryMetric: chessStats.rapidRating
          ? `${chessStats.rapidRating} Rapid`
          : `${chessStats.gamesLast7d} games (7d)`,
        secondaryDetail: `${chessStats.gamesLast7d} games in 7d · ${chessStats.winRate}% win rate`,
      });
    }
  }

  // 9. Reading Library
  const readingCtrl = prefs.modules.reading;
  if (readingCtrl.status === 'paused') {
    excludedModules.push({
      moduleId: 'reading',
      label: 'Reading Library',
      reason: 'paused',
      detail: 'Paused by you — excluded without penalty.',
    });
  } else if (!readingCtrl.allowAiAccess) {
    excludedModules.push({
      moduleId: 'reading',
      label: 'Reading Library',
      reason: 'ai_disabled',
      detail: 'AI access is disabled for Reading Library.',
    });
  } else {
    const books = records.books || [];
    if (books.length === 0) {
      excludedModules.push({
        moduleId: 'reading',
        label: 'Reading Library',
        reason: 'no_data',
        detail: 'No books added to your bookshelf yet.',
      });
    } else {
      const libStats = computeLibraryAnalytics(books, [], now);
      const currentTitles = books
        .filter((b) => b.status === 'reading')
        .slice(0, 3)
        .map((b) => b.title);
      rawMetrics.reading = {
        booksCompleted: libStats.booksCompleted,
        currentlyReading: libStats.currentlyReading,
        totalPagesRead: libStats.totalPagesRead,
        currentTitles,
      };
      includedModules.push({
        moduleId: 'reading',
        label: 'Reading',
        primaryMetric: `${libStats.totalPagesRead.toLocaleString()} pages`,
        secondaryDetail: `${libStats.booksCompleted} completed · ${libStats.currentlyReading} reading`,
      });
    }
  }

  // 10. Private Journal (Always kept private from automated cross-domain weekly reviews)
  const journalCtrl = prefs.modules.journal;
  excludedModules.push({
    moduleId: 'journal',
    label: 'Private Journal',
    reason: journalCtrl.status === 'paused' ? 'paused' : 'ai_disabled',
    detail:
      journalCtrl.status === 'paused'
        ? 'Paused by you.'
        : 'Private by design — journal entries are never auto-sent here; use opt-in reflection inside Journal.',
  });

  return {
    periodStartIso,
    periodEndIso,
    includedModules,
    excludedModules,
    rawMetrics,
    hasAnyApprovedData: includedModules.length > 0,
  };
}
