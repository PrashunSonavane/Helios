export type GoalDomain =
  | 'academics'
  | 'gate'
  | 'fitness'
  | 'finance'
  | 'focus'
  | 'opportunities'
  | 'chess'
  | 'reading'
  | 'personal';

export type GoalStatus = 'active' | 'paused' | 'completed' | 'archived';

export type GoalCadence = 'weekly' | 'monthly' | 'deadline' | 'ongoing';

export type GoalTrackingMode = 'auto_linked' | 'milestones' | 'manual_count';

export type GoalAutoLinkMetric =
  | 'workouts_weekly'
  | 'workouts_monthly'
  | 'focus_sessions_weekly'
  | 'focus_sessions_monthly'
  | 'focus_minutes_weekly'
  | 'gate_chapters_completed'
  | 'gate_subtopics_completed'
  | 'finance_monthly_spend_cap'
  | 'academic_tasks_completed'
  | 'registered_events_count'
  | 'chess_games_played'
  | 'chess_rapid_rating'
  | 'books_completed'
  | 'pages_read';

export interface GoalMilestone {
  id: string;
  title: string;
  done: boolean;
}

export interface GoalRecord {
  id: string;
  title: string;
  domain: GoalDomain;
  status: GoalStatus;
  cadence: GoalCadence;
  trackingMode: GoalTrackingMode;
  autoMetric?: GoalAutoLinkMetric;
  targetValue: number;
  currentValue: number;
  unit: string;
  targetDateIso?: string; // YYYY-MM-DD
  milestones: GoalMilestone[];
  notes?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface ComputedGoalProgress {
  currentValue: number;
  targetValue: number;
  percent: number;
  displayValue: string;
  detailLabel: string;
  isAutoLinked: boolean;
  isCapMetric: boolean;
  isCapWithin?: boolean;
  isMet: boolean;
}

// ---------- CLOSED-LOOP ACTION PROPOSALS (WEEKLY REVIEW & AI COMMAND) ----------

export type ProposedActionKind =
  | 'create_goal'
  | 'schedule_calendar_block'
  | 'queue_focus_session'
  | 'create_academic_task';

export interface ProposedAction {
  id: string;
  kind: ProposedActionKind;
  title: string;
  reason: string;
  domain?: GoalDomain;
  durationMinutes?: number;
  dateIso?: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  targetValue?: number;
  unit?: string;
  cadence?: GoalCadence;
  autoMetric?: GoalAutoLinkMetric;
  notes?: string;
}

// ---------- WEEKLY REVIEW & CENTRAL AI COMMAND ----------

export interface WeeklyModuleStatCard {
  moduleId: string;
  label: string;
  primaryMetric: string;
  secondaryDetail: string;
}

export interface WeeklyExcludedModule {
  moduleId: string;
  label: string;
  reason: 'paused' | 'ai_disabled' | 'no_data';
  detail: string;
}

export interface WeeklyReviewDeterministicStats {
  periodStartIso: string;
  periodEndIso: string;
  includedModules: WeeklyModuleStatCard[];
  excludedModules: WeeklyExcludedModule[];
  rawMetrics: {
    academics?: {
      pendingAssignments: number;
      completedAssignments: number;
      quickTasksCompleted: number;
      quickTasksOpen: number;
      dueWithin7Days: number;
    };
    gate?: {
      chaptersCompleted: number;
      totalChapters: number;
      subtopicsCompleted: number;
      studiedLast7d: number;
      dueForRevision: number;
    };
    focus?: {
      sessionsLast7d: number;
      minutesLast7d: number;
      activeDaysLast7d: number;
    };
    opportunities?: {
      registeredCount: number;
      upcomingWithin14d: number;
    };
    fitness?: {
      workoutsLast7d: number;
      minutesLast7d: number;
      activeStreakDays: number;
    };
    finance?: {
      monthLabel: string;
      currencySymbol: string;
      totalExpenses: number;
      totalIncome: number;
      monthlyBudget: number;
      budgetPctUsed: number | null;
      warningCount: number;
    };
    goals?: {
      activeCount: number;
      pausedCount: number;
      completedCount: number;
      goalsMetOrOnTrack: number;
      summaries: Array<{
        title: string;
        domain: GoalDomain;
        progressLabel: string;
        percent: number;
      }>;
    };
    chess?: {
      gamesLast7d: number;
      totalGames: number;
      winRate: number;
      rapidRating: number | null;
      topFocusOpening?: string;
    };
    reading?: {
      booksCompleted: number;
      currentlyReading: number;
      totalPagesRead: number;
      currentTitles: string[];
    };
  };
  hasAnyApprovedData: boolean;
}

export interface WeeklyReviewSynthesis {
  headline: string;
  summary: string;
  wins: string[];
  focusAreas: string[];
  proposedActions: ProposedAction[];
  includedModuleLabels: string[];
  excludedModuleLabels: string[];
  generatedAtIso: string;
}

export interface HeliosCommandMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestampIso: string;
  includedModules?: string[];
  excludedModules?: string[];
  proposedActions?: ProposedAction[];
}
