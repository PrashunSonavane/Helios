import type {
  Assignment,
  AssignmentSummary,
  DailyBriefing,
  GateDailyDrill,
  GroundingSource,
  Opportunity,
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
import type { AiQuickCaptureRawItem } from './aiClient';
import { buildDemoDataset } from './demoDataset';

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function addDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Dynamically generates a context-aware Daily Briefing from the exact
 * permission-gated payload produced by `buildDailyBriefingContext`.
 * Pausing a module or turning off AI Context Access immediately removes it here.
 */
export function simulateDemoDailyBriefing(payload: {
  assignments: Array<{ title: string; courseName: string; dueIso: string | null; status: string }>;
  emailSummaries: Array<{ subject: string; summary: string; hasEvent: boolean; startIso?: string }>;
  calendarEvents: Array<{ summary: string; start: string }>;
  gateRevisions?: Array<{ subject: string; daysOverdue: number; revisionStage: number }>;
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
  availableMinutes?: number;
}): DailyBriefing {
  const topPriorities: DailyBriefing['topPriorities'] = [];
  const activeDomains: string[] = [];

  if (payload.assignments.length > 0) {
    activeDomains.push(`${payload.assignments.length} assignment${payload.assignments.length === 1 ? '' : 's'}`);
    const first = payload.assignments[0];
    topPriorities.push({
      title: `Finish ${first.title}`,
      reason: `${first.courseName} — highest-urgency deliverable in your permitted academic queue.`,
      suggestedBlock: '45 min deep sprint',
    });
  }

  if (payload.gateRevisions && payload.gateRevisions.length > 0) {
    activeDomains.push(`${payload.gateRevisions.length} GATE revision${payload.gateRevisions.length === 1 ? '' : 's'}`);
    const subjects = payload.gateRevisions
      .slice(0, 2)
      .map((r) => r.subject)
      .join(' & ');
    topPriorities.push({
      title: `Clear due GATE revisions (${subjects})`,
      reason: `${payload.gateRevisions.length} spaced-repetition chapter${
        payload.gateRevisions.length === 1 ? ' is' : 's are'
      } due today to lock in retention.`,
      suggestedBlock: '30 min active recall',
    });
  }

  if (payload.registeredCountdowns && payload.registeredCountdowns.length > 0 && topPriorities.length < 3) {
    const ev = payload.registeredCountdowns[0];
    activeDomains.push(ev.title);
    topPriorities.push({
      title: `Prep milestone for ${ev.title}`,
      reason: `${ev.daysLeft} day${ev.daysLeft === 1 ? '' : 's'} left (${ev.organizer}) — lock your architecture early.`,
      suggestedBlock: '25 min planning block',
    });
  }

  if (payload.goalsSummary && payload.goalsSummary.length > 0 && topPriorities.length < 3) {
    const g = payload.goalsSummary[0];
    topPriorities.push({
      title: `Advance goal: ${g.title}`,
      reason: `Currently at ${g.progressLabel} (${g.percent}%). Consistent small wins beat cramming.`,
      suggestedBlock: '20 min checkpoint',
    });
  }

  if (payload.fitnessSummary && topPriorities.length < 3) {
    activeDomains.push(`${payload.fitnessSummary.weeklyWorkouts} workouts this week`);
    topPriorities.push({
      title: 'Protect recovery & movement cadence',
      reason: `${payload.fitnessSummary.weeklyWorkouts} workouts (${payload.fitnessSummary.weeklyMinutes} min) logged this week.`,
      suggestedBlock: '20 min mobility or walk',
    });
  }

  if (payload.financeSummary && topPriorities.length < 3) {
    const pct = payload.financeSummary.budgetPctUsed;
    topPriorities.push({
      title: `Review ${payload.financeSummary.monthLabel} spending cap`,
      reason: `${payload.financeSummary.currencySymbol}${payload.financeSummary.totalExpenses.toLocaleString()} spent${
        pct !== null ? ` (${pct}% of monthly budget)` : ''
      }.`,
      suggestedBlock: '5 min budget check',
    });
  }

  if (payload.readingSummary && payload.readingSummary.currentTitles.length > 0 && topPriorities.length < 3) {
    topPriorities.push({
      title: `Read 15 pages of ${payload.readingSummary.currentTitles[0]}`,
      reason: 'Wind down screen-free after completing your core study blocks.',
      suggestedBlock: '15 min evening read',
    });
  }

  if (topPriorities.length === 0) {
    topPriorities.push({
      title: 'All permitted queues are clear',
      reason: 'Enable additional modules in Settings & Privacy or capture a new task via Cmd/Ctrl + K.',
      suggestedBlock: '25 min open focus',
    });
  }

  const windowMin = payload.availableMinutes || 90;
  const headline =
    payload.assignments.length > 0 && payload.gateRevisions && payload.gateRevisions.length > 0
      ? 'Lock Lab 6 first, then clear your due GATE revisions.'
      : payload.assignments.length > 0
      ? `Focus on ${payload.assignments[0].title} within your ${windowMin}-minute window.`
      : payload.gateRevisions && payload.gateRevisions.length > 0
      ? `${payload.gateRevisions.length} GATE spaced-repetition review${
          payload.gateRevisions.length === 1 ? '' : 's'
        } ready to clear today.`
      : 'Calm command deck — focus on your highest-leverage active module.';

  const focusSummary =
    activeDomains.length > 0
      ? `[Demo Sandbox AI] Grounded strictly in your currently permitted modules (${activeDomains.join(
          ' · '
        )}). Try pausing a module in Settings & Privacy and refreshing to watch the Context Engine adapt live.`
      : `[Demo Sandbox AI] Generated strictly from your currently active and AI-permitted modules within a ${windowMin}-minute focus budget.`;

  return {
    headline,
    focusSummary,
    topPriorities: topPriorities.slice(0, 3),
    tip: 'Click "Why am I seeing this?" below to audit exact module inclusions, exclusions, and privacy boundaries.',
  };
}

/**
 * Multi-intent natural-language Quick Capture simulator for Demo Mode.
 * Splits compound phrases and classifies into exact Helios modules.
 */
export function simulateDemoQuickCapture(input: string): AiQuickCaptureRawItem[] {
  const cleaned = input.trim();
  if (!cleaned) return [];

  const segments = cleaned
    .split(/\n|;|(?:\s+and\s+(?=(?:spent|paid|logged|ran|run|did|read|revise|study|finish|submit|played|goal|journal|focus|bought|earned|received|workout|gym)))/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: AiQuickCaptureRawItem[] = [];

  for (const seg of segments.slice(0, 6)) {
    const lower = seg.toLowerCase();

    // 1. Finance (amount + spend/income cue)
    const amtMatch = seg.match(/(?:₹|rs\.?|inr|\$)\s*([0-9]+(?:[.,][0-9]+)?)|([0-9]+(?:[.,][0-9]+)?)\s*(?:rs|inr|rupees|bucks)/i);
    if (
      amtMatch ||
      /\b(spent|paid|expense|bought|earned|salary|allowance|freelance|income)\b/i.test(lower)
    ) {
      const amount = amtMatch ? parseFloat((amtMatch[1] || amtMatch[2] || '0').replace(',', '')) : undefined;
      const isIncome = /\b(earned|received|salary|allowance|freelance|gift|income)\b/i.test(lower);
      let category = isIncome ? 'Allowance' : 'Other';
      if (!isIncome) {
        if (/coffee|lunch|dinner|food|snack|mess|canteen|tea|pizza|biryani/.test(lower)) category = 'Food';
        else if (/uber|auto|metro|train|bus|cab|petrol|commute/.test(lower)) category = 'Transportation';
        else if (/book|course|nptel|exam|tuition|fee|notes/.test(lower)) category = 'Education';
        else if (/netflix|spotify|cloud|domain|subscription|plan/.test(lower)) category = 'Subscriptions';
        else if (/movie|game|concert|outing/.test(lower)) category = 'Entertainment';
      } else if (/freelance/.test(lower)) {
        category = 'Freelance';
      } else if (/salary/.test(lower)) {
        category = 'Salary';
      }
      items.push({
        title: seg.slice(0, 120),
        module: 'finance',
        amount: Number.isFinite(amount) && (amount || 0) > 0 ? amount : undefined,
        transactionType: isIncome ? 'income' : 'expense',
        financeCategory: category,
        dueDateIso: todayIso(),
        confidence: amount ? 'high' : 'medium',
        missingFields: amount ? [] : ['amount'],
      });
      continue;
    }

    // 2. Fitness
    if (/\b(workout|gym|ran|run|running|jog|cycling|walked|pushups|plank|squat|bench|deadlift|cardio|km|mobility)\b/i.test(lower)) {
      const minMatch = seg.match(/(\d+)\s*(?:min|mins|minutes)/i);
      items.push({
        title: seg.slice(0, 120),
        module: 'fitness',
        durationMinutes: minMatch ? parseInt(minMatch[1], 10) : 35,
        dueDateIso: todayIso(),
        confidence: 'high',
        missingFields: [],
      });
      continue;
    }

    // 3. GATE
    if (/\b(gate|pyq|eigen|svd|bayes|linear algebra|probability|operating systems|algorithms|calculus|revise|revision)\b/i.test(lower)) {
      const minMatch = seg.match(/(\d+)\s*(?:min|mins|minutes)/i);
      items.push({
        title: seg.slice(0, 120),
        module: 'gate',
        durationMinutes: minMatch ? parseInt(minMatch[1], 10) : 45,
        dueDateIso: todayIso(),
        confidence: 'high',
        missingFields: [],
      });
      continue;
    }

    // 4. Reading Library
    if (/\b(read|reading|pages|book|chapter|deep work|atomic habits|kleppmann)\b/i.test(lower)) {
      const pagesMatch = seg.match(/(\d+)\s*(?:pages|pgs|p\b)/i);
      items.push({
        title: seg.slice(0, 120),
        module: 'library',
        bookTitle: /deep work/i.test(lower)
          ? 'Deep Work: Rules for Focused Success in a Distracted World'
          : /atomic/i.test(lower)
          ? 'Atomic Habits'
          : undefined,
        bookPagesDelta: pagesMatch ? parseInt(pagesMatch[1], 10) : 20,
        confidence: pagesMatch ? 'high' : 'medium',
        missingFields: [],
      });
      continue;
    }

    // 5. Chess
    if (/\b(chess|rapid|blitz|bullet|pgn|opening|sicilian|italian)\b/i.test(lower)) {
      const countMatch = seg.match(/(\d+)\s*(?:game|games|rapid|blitz|bullet)/i);
      items.push({
        title: seg.slice(0, 120),
        module: 'chess',
        chessGameCount: countMatch ? parseInt(countMatch[1], 10) : 1,
        chessTimeClass: /blitz/i.test(lower)
          ? 'blitz'
          : /bullet/i.test(lower)
          ? 'bullet'
          : 'rapid',
        confidence: 'high',
        missingFields: [],
      });
      continue;
    }

    // 6. Focus Sprint
    if (/\b(focus|pomodoro|sprint|deep work block|timer)\b/i.test(lower)) {
      const minMatch = seg.match(/(\d+)\s*(?:min|mins|minutes)/i);
      items.push({
        title: seg.slice(0, 120),
        module: 'focus',
        durationMinutes: minMatch ? parseInt(minMatch[1], 10) : 45,
        confidence: 'high',
        missingFields: [],
      });
      continue;
    }

    // 7. Journal
    if (/\b(journal|reflect|feeling|grateful|stressed|calm|tired|energized)\b/i.test(lower)) {
      const mood = /stressed/i.test(lower)
        ? 'stressed'
        : /grateful/i.test(lower)
        ? 'grateful'
        : /tired/i.test(lower)
        ? 'tired'
        : /energized/i.test(lower)
        ? 'energized'
        : /calm/i.test(lower)
        ? 'calm'
        : 'reflective';
      items.push({
        title: seg.slice(0, 120),
        module: 'journal',
        journalMood: mood,
        notes: seg,
        confidence: 'medium',
        missingFields: [],
      });
      continue;
    }

    // 8. Goals
    if (/\b(goal|habit|target|every week|per week|this month)\b/i.test(lower)) {
      const numMatch = seg.match(/(\d+)/);
      items.push({
        title: seg.slice(0, 120),
        module: 'goals',
        goalDomain: 'personal',
        targetValue: numMatch ? parseInt(numMatch[1], 10) : 3,
        goalUnit: 'times',
        confidence: 'medium',
        missingFields: [],
      });
      continue;
    }

    // Default: Academic task
    const tomorrow = /\btomorrow\b/i.test(lower);
    items.push({
      title: seg.slice(0, 120),
      module: 'academics',
      dueDateIso: tomorrow ? addDays(1) : todayIso(),
      confidence: 'medium',
      missingFields: [],
    });
  }

  return items;
}

export function simulateDemoWeeklyReview(
  stats: WeeklyReviewDeterministicStats
): WeeklyReviewSynthesis {
  const includedLabels = stats.includedModules.map((m) => m.label);
  const excludedLabels = stats.excludedModules.map((m) => `${m.label} (${m.reason})`);

  const wins: string[] = [];
  if (stats.rawMetrics.focus && stats.rawMetrics.focus.sessionsLast7d > 0) {
    wins.push(
      `Logged ${stats.rawMetrics.focus.sessionsLast7d} focus sessions (${stats.rawMetrics.focus.minutesLast7d} min) across ${stats.rawMetrics.focus.activeDaysLast7d} active days.`
    );
  }
  if (stats.rawMetrics.fitness && stats.rawMetrics.fitness.workoutsLast7d > 0) {
    wins.push(
      `Completed ${stats.rawMetrics.fitness.workoutsLast7d} workouts (${stats.rawMetrics.fitness.minutesLast7d} min) while keeping exam prep on track.`
    );
  }
  if (stats.rawMetrics.goals && stats.rawMetrics.goals.activeCount > 0) {
    wins.push(
      `${stats.rawMetrics.goals.goalsMetOrOnTrack} of ${stats.rawMetrics.goals.activeCount} active goals are on track via deterministic auto-linking.`
    );
  }
  if (wins.length === 0) {
    wins.push('Maintained clean privacy boundaries with selective module permissions.');
  }

  const focusAreas: string[] = [];
  if (stats.rawMetrics.gate && stats.rawMetrics.gate.dueForRevision > 0) {
    focusAreas.push(
      `Clear ${stats.rawMetrics.gate.dueForRevision} due GATE spaced-repetition revision${
        stats.rawMetrics.gate.dueForRevision === 1 ? '' : 's'
      } before starting new chapters.`
    );
  }
  if (stats.rawMetrics.academics && stats.rawMetrics.academics.pendingAssignments > 0) {
    focusAreas.push(
      `Front-load ${stats.rawMetrics.academics.pendingAssignments} pending coursework item${
        stats.rawMetrics.academics.pendingAssignments === 1 ? '' : 's'
      } due this week.`
    );
  }
  if (focusAreas.length === 0) {
    focusAreas.push('Protect two 45-minute deep work sprints early in the morning next week.');
  }

  const proposedActions: ProposedAction[] = [
    {
      id: `demo-wr-act-1-${Date.now()}`,
      kind: 'queue_focus_session',
      title: 'GATE Linear Algebra & Bayes Active Recall Sprint',
      reason: 'Clears your due spaced-repetition queue before upcoming coursework deadlines.',
      domain: 'gate',
      durationMinutes: 45,
    },
    {
      id: `demo-wr-act-2-${Date.now()}`,
      kind: 'create_academic_task',
      title: 'Finalize Lab 6 complexity plots & PDF submission',
      reason: 'Locks in your highest-urgency academic deliverable ahead of the deadline.',
      domain: 'academics',
      dateIso: addDays(1),
    },
  ];

  return {
    headline: 'Strong cross-domain momentum — protect GATE revisions next.',
    summary: `[Demo Sandbox AI] Synthesized strictly from your ${includedLabels.length} permitted module${
      includedLabels.length === 1 ? '' : 's'
    } (${includedLabels.join(', ') || 'none'}). Excluded or private modules were never read.`,
    wins,
    focusAreas,
    proposedActions,
    includedModuleLabels: includedLabels,
    excludedModuleLabels: excludedLabels,
    generatedAtIso: new Date().toISOString(),
  };
}

export function simulateDemoCommandChat(payload: {
  message: string;
  context: HeliosCommandContextPayload;
}): { reply: string; proposedActions: ProposedAction[] } {
  const msg = payload.message.toLowerCase();
  const includedNames = payload.context.includedModules.map((m) => m.label);
  const excludedNames = payload.context.excludedModules.map((m) => `${m.label} (${m.reason})`);

  const proposedActions: ProposedAction[] = [];

  if (/goal|habit|target|workout|exercise/.test(msg)) {
    proposedActions.push({
      id: `demo-chat-goal-${Date.now()}`,
      kind: 'create_goal',
      title: 'Complete 3 GATE PYQ review sessions weekly',
      reason: 'Builds steady exam readiness alongside semester coursework.',
      domain: 'gate',
      cadence: 'weekly',
      targetValue: 3,
      unit: 'sessions',
    });
  } else if (/schedule|calendar|block|plan|tomorrow/.test(msg)) {
    proposedActions.push({
      id: `demo-chat-cal-${Date.now()}`,
      kind: 'schedule_calendar_block',
      title: 'Deep Focus: Lab 6 Shortest Paths + GATE Recall',
      reason: 'Protects an uninterrupted 60-minute study slot before evening classes.',
      domain: 'academics',
      dateIso: addDays(1),
      startTime: '18:00',
      durationMinutes: 60,
    });
  } else {
    proposedActions.push({
      id: `demo-chat-focus-${Date.now()}`,
      kind: 'queue_focus_session',
      title: '45m Sprint: Dijkstra Benchmark & Bayes Revision',
      reason: 'Targets the two highest-urgency items in your permitted workspace context.',
      domain: 'focus',
      durationMinutes: 45,
    });
  }

  const reply = [
    `[Demo Sandbox AI] Based strictly on your permitted modules (${
      includedNames.join(', ') || 'none'
    }), here is a focused plan:`,
    '',
    '1. Finish **Lab 6: Dijkstra & Bellman-Ford Benchmark** first since it is your nearest deadline.',
    '2. Follow with a 30-minute active recall pass on your **2 due GATE revisions** (Linear Algebra & Probability).',
    '3. Keep your workout and reading cadence light and guilt-free while mid-sem work peaks.',
    '',
    excludedNames.length > 0
      ? `Privacy boundary honored — excluded modules were not sent: ${excludedNames.join(', ')}.`
      : 'All active modules with AI Context Access enabled were considered.',
    '',
    'Review or edit the proposed action card below before approving it.',
  ].join('\n');

  return { reply, proposedActions };
}

export function simulateDemoFitnessInsights(payload: {
  summary: {
    weeklyWorkoutCount: number;
    weeklyDurationMinutes: number;
    weeklyCardioKm: number;
    activeStreakDays: number;
  };
}): FitnessAiInsight {
  return {
    headline: `${payload.summary.weeklyWorkoutCount} balanced sessions logged this week (${payload.summary.weeklyDurationMinutes} min).`,
    observations: [
      `You combined upper/lower strength work with ${payload.summary.weeklyCardioKm.toFixed(
        1
      )} km of cardio — strong variety without overtraining.`,
      `Your ${payload.summary.activeStreakDays}-day consistency streak stays sustainable alongside heavy semester labs.`,
    ],
    nextStepSuggestion:
      'Add a 15-minute posterior chain & shoulder mobility session on your next rest day to protect desk posture.',
    disclaimer:
      'Demo Sandbox AI preview — general fitness observations only, not medical or clinical advice.',
    generatedAtIso: new Date().toISOString(),
  };
}

export function simulateDemoFinanceInsights(payload: {
  monthLabel: string;
  currencySymbol: string;
  summary: {
    totalExpenses: number;
    totalIncome: number;
    monthlyBudget: number;
    budgetPctUsed: number | null;
    recurringTotal: number;
  };
  topCategories: Array<{ category: string; amount: number; percentage: number }>;
}): FinanceAiInsight {
  const sym = payload.currencySymbol || '₹';
  const topCat = payload.topCategories[0];
  return {
    headline: `${payload.monthLabel} spending is at ${sym}${payload.summary.totalExpenses.toLocaleString()}${
      payload.summary.budgetPctUsed !== null
        ? ` (${payload.summary.budgetPctUsed}% of your ${sym}${payload.summary.monthlyBudget.toLocaleString()} cap)`
        : ''
    }.`,
    observations: [
      topCat
        ? `${topCat.category} leads monthly outflows at ${sym}${topCat.amount.toLocaleString()} (${topCat.percentage}% of spend).`
        : 'Expenses are spread evenly across your tracked student categories.',
      `Recurring essentials account for ${sym}${payload.summary.recurringTotal.toLocaleString()}, leaving healthy room against ${sym}${payload.summary.totalIncome.toLocaleString()} monthly inflow.`,
    ],
    practicalTip:
      'Set aside your fixed mess, transit, and subscription costs on day 1 so your remaining discretionary food budget stays effortless to track.',
    disclaimer:
      'Demo Sandbox AI preview — descriptive personal expense summary only, not certified financial or investment advice.',
    generatedAtIso: new Date().toISOString(),
  };
}

export function simulateDemoChessCoach(payload: {
  game?: {
    openingName: string;
    result: string;
    userAccuracy: number;
    blunders: number;
    mistakes: number;
  };
  criticalMoments: Array<{
    moveNumber: number;
    playedSan: string;
    bestMoveSan: string;
    cpLoss: number;
    classification: string;
  }>;
  recentSummary: {
    totalGames: number;
    winRate: number;
    rapidRating: number | null;
  };
}): ChessCoachAdvice {
  const game = payload.game;
  const moveExplanations = payload.criticalMoments.slice(0, 3).map((m) => ({
    moveLabel: `Move ${m.moveNumber} · ${m.playedSan} (${m.classification})`,
    engineFinding: `Engine preferred ${m.bestMoveSan} (~${Math.round(m.cpLoss)} cp swing).`,
    coachingExplanation:
      'Before initiating tactical trades in the center, verify king safety and check for pinned pieces along open files.',
  }));

  return {
    headline: game
      ? `${game.openingName} — ${game.userAccuracy}% accuracy (${game.blunders} blunders, ${game.mistakes} mistakes)`
      : `Rapid ${payload.recentSummary.rapidRating ?? 1385} · ${payload.recentSummary.winRate}% win rate across ${payload.recentSummary.totalGames} games`,
    gameVerdict:
      '[Demo Sandbox AI] Your opening development as White (Italian & QGD) is solid and active; most rating points are left on the table in sharp tactical middlegames as Black.',
    moveExplanations,
    recurringPatterns: [
      'Strong central control with White in classical e4/d4 structures.',
      'Check open e-file pins before pushing central pawns in the Sicilian.',
    ],
    studyFocus: 'Spend 15 minutes reviewing Sicilian e6/d5 move orders and pin tactics.',
    drillSuggestion: 'Play 10 untimed pin & skewer puzzles before your next Rapid session.',
    generatedAtIso: new Date().toISOString(),
  };
}

export function simulateDemoGateDailyDrill(dateKey: string): GateDailyDrill {
  return {
    dateKey,
    dailyNote:
      '[Demo Sandbox AI] 3-question GATE CS & DA warmup targeting Linear Algebra, Probability, and Graph Algorithms.',
    questions: [
      {
        id: `demo-drill-1-${dateKey}`,
        section: 'GATE DA · Linear Algebra',
        subject: 'Linear Algebra',
        topic: 'Eigenvalues & Trace',
        questionType: 'NAT',
        marks: 2,
        prompt:
          'A 3×3 real matrix A has eigenvalues λ₁ = 2 and λ₂ = -3, and its trace is tr(A) = 4. What is the determinant det(A)?',
        options: [],
        correctAnswer: '-30',
        explanation:
          'Since tr(A) = λ₁ + λ₂ + λ₃ = 4, we get λ₃ = 4 - 2 - (-3) = 5. Therefore det(A) = 2 × (-3) × 5 = -30.',
        keyFormula: 'tr(A) = Σλᵢ and det(A) = Πλᵢ',
      },
      {
        id: `demo-drill-2-${dateKey}`,
        section: 'GATE CS/DA · Probability',
        subject: 'Probability & Statistics',
        topic: 'Exponential Distribution',
        questionType: 'MCQ',
        marks: 1,
        prompt:
          'If X follows an Exponential distribution with rate parameter λ = 0.5, what is the variance Var(X)?',
        options: [
          { label: 'A', text: '0.25' },
          { label: 'B', text: '2' },
          { label: 'C', text: '4' },
          { label: 'D', text: '0.5' },
        ],
        correctAnswer: 'C',
        explanation: 'For X ~ Exp(λ), E[X] = 1/λ = 2 and Var(X) = 1/λ² = 1 / 0.25 = 4.',
        keyFormula: 'Var(Exp(λ)) = 1 / λ²',
      },
      {
        id: `demo-drill-3-${dateKey}`,
        section: 'GATE CS · Algorithms',
        subject: 'Algorithms',
        topic: 'Shortest Paths',
        questionType: 'MCQ',
        marks: 2,
        prompt:
          'Which statement is TRUE regarding Dijkstra’s algorithm implemented with a binary min-heap on a graph with V vertices and E edges?',
        options: [
          { label: 'A', text: 'It always finds shortest paths even with negative edge weights.' },
          { label: 'B', text: 'Its worst-case time complexity is O((V + E) log V).' },
          { label: 'C', text: 'It requires O(V²) space for adjacency lists.' },
          { label: 'D', text: 'It detects negative weight cycles in O(E) time.' },
        ],
        correctAnswer: 'B',
        explanation:
          'With a binary heap and adjacency list, each vertex is extracted once (O(V log V)) and each edge triggers at most one decrease-key (O(E log V)), giving O((V + E) log V).',
        keyFormula: 'T(V, E) = O((V + E) log V) for non-negative edge weights',
      },
    ],
  };
}

export function simulateDemoAssignmentSummary(assignment: Assignment): AssignmentSummary {
  return {
    tldr: `[Demo Sandbox AI] Break "${assignment.title}" (${assignment.courseName}) into a 20-minute core implementation pass and a 25-minute verification & write-up sprint.`,
    keyDeliverable: `Submit the complete deliverable for ${assignment.title}${
      assignment.maxPoints ? ` (${assignment.maxPoints} pts)` : ''
    } with clean documentation.`,
    estimatedMinutes: 45,
    actionSteps: [
      'Review the rubric and confirm required input/output formats.',
      'Implement and verify the core logic on edge cases first.',
      'Export plots/results cleanly and proofread before uploading.',
    ],
  };
}

export function simulateDemoQuickPasteOpportunity(text: string, url: string): Opportunity {
  const firstLine = text.split('\n').map((l) => l.trim()).find(Boolean) || 'Captured Student Opportunity';
  return {
    id: `demo-paste-${Date.now()}`,
    title: firstLine.slice(0, 90),
    organizer: 'Demo Sandbox Extraction',
    category: /intern/i.test(text) ? 'internship' : 'tech_hackathon',
    tier: 'Student Opportunity',
    locationMode: /remote|online/i.test(text) ? 'Online' : 'Hybrid',
    deadlineIso: addDays(10),
    deadlineDisplay: 'Closes in 10 days',
    eligibility: 'Undergraduate B.Tech / Engineering students',
    summary: text.trim().slice(0, 220),
    prerequisites: {
      mustHaveSkills: ['Problem Solving', 'Git'],
      goodToKnow: ['Python / TypeScript'],
      prepTimeHint: '3–4 hrs prep',
      firstYearReadiness: 'Beginner Friendly',
      quickPrepTip: 'Pin this event to Registered Countdowns to track its submission window.',
    },
    sourceUrl: url || undefined,
    sourceName: 'Quick-Paste (Demo)',
    sourceType: 'quick_paste',
  };
}

export function simulateDemoPublicOpportunities(): {
  opportunities: Opportunity[];
  groundingSources: GroundingSource[];
  fetchedAtIso: string;
} {
  const ds = buildDemoDataset();
  return {
    opportunities: ds.publicOpportunities,
    groundingSources: [
      { title: 'Helios Isolated Demo Feed (No external tokens required)', uri: 'https://devpost.com/hackathons' },
    ],
    fetchedAtIso: new Date().toISOString(),
  };
}

export function simulateDemoJournalReflection(
  entries: JournalEntryRecord[],
  userConsentGranted: boolean
): JournalReflectionResponse {
  if (!userConsentGranted) {
    throw new Error('Explicit user consent is required before generating a Journal reflection.');
  }
  return {
    summary: `[Demo Sandbox AI] Across your ${entries.length} selected private reflection${
      entries.length === 1 ? '' : 's'
    }, you show strong self-awareness around protecting morning focus blocks and using physical movement to reset mental clarity.`,
    themes: ['Morning deep-work protection', 'Movement as cognitive reset', 'Simplifying architecture'],
    notedWins: [
      'Protected a distraction-free 50-minute coding sprint before opening messages.',
      'Used a 5km run to unlock a cleaner engineering approach instead of pushing through fatigue.',
    ],
    reflectionPrompts: [
      'What one boundary made this week feel calmer than last week?',
      'Which task tomorrow deserves your first uninterrupted 45-minute block?',
    ],
    disclaimer:
      'Demo Sandbox AI reflection — generated only after your explicit opt-in consent. Not therapy or medical advice.',
    entryCount: entries.length,
    generatedAtIso: new Date().toISOString(),
  };
}
