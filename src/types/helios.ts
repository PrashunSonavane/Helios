export type HeliosModuleId =
  | 'academics'
  | 'gate'
  | 'focus'
  | 'opportunities'
  | 'fitness'
  | 'finance'
  | 'chess'
  | 'reading'
  | 'journal'
  | 'goals';

export type ModuleStatus = 'active' | 'paused';
export type ModulePriority = 'high' | 'normal' | 'low';

export interface ModuleControlState {
  status: ModuleStatus;
  priority: ModulePriority;
  allowAiAccess: boolean;
}

export interface HeliosCommandPreferences {
  modules: Record<HeliosModuleId, ModuleControlState>;
  defaultFocusWindowMinutes: number;
  updatedAtIso: string;
}

export interface HeliosModuleDefinition {
  id: HeliosModuleId;
  label: string;
  shortLabel: string;
  description: string;
  /** Sensitive personal domains default to AI access OFF until explicitly enabled by the user. */
  isSensitive: boolean;
  /** Honest status flag: true for modules currently live in Helios, false for scheduled phases. */
  implemented: boolean;
  phaseLabel: string;
  defaultPriority: ModulePriority;
  defaultAiAccess: boolean;
}

export const HELIOS_MODULES: readonly HeliosModuleDefinition[] = [
  {
    id: 'academics',
    label: 'Academic Command',
    shortLabel: 'Academics',
    description: 'Google Classroom assignments, Classroom-only mail dates, and Google Calendar.',
    isSensitive: false,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'high',
    defaultAiAccess: true,
  },
  {
    id: 'gate',
    label: 'GATE CS & DA Hub',
    shortLabel: 'GATE Prep',
    description: 'Two-paper syllabus tracker, spaced-repetition revisions, drills, and mistake log.',
    isSensitive: false,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'high',
    defaultAiAccess: true,
  },
  {
    id: 'opportunities',
    label: 'Opportunity Radar',
    shortLabel: 'Opportunities',
    description: 'Hackathons, internships, LinkedIn alerts, Quick-Paste, and registered countdowns.',
    isSensitive: false,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'normal',
    defaultAiAccess: true,
  },
  {
    id: 'focus',
    label: 'Focus Mode & Pomodoro',
    shortLabel: 'Focus',
    description: 'Study sprints, session history, and task-linked focus blocks.',
    isSensitive: false,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'normal',
    defaultAiAccess: true,
  },
  {
    id: 'fitness',
    label: 'Fitness & Workouts',
    shortLabel: 'Fitness',
    description: 'Strength/cardio logs, workout templates, charts, and BMI screening tool.',
    isSensitive: true,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'normal',
    defaultAiAccess: false,
  },
  {
    id: 'finance',
    label: 'Personal Finance',
    shortLabel: 'Finance',
    description: 'Expense/income tracking, category budgets, CSV tools, and grounded insights.',
    isSensitive: true,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'normal',
    defaultAiAccess: false,
  },
  {
    id: 'chess',
    label: 'Chess Intelligence',
    shortLabel: 'Chess',
    description: 'Public Chess.com / PGN import, opening stats, engine evals, and AI coaching.',
    isSensitive: false,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'low',
    defaultAiAccess: true,
  },
  {
    id: 'reading',
    label: 'Reading Library',
    shortLabel: 'Library',
    description: 'Visual bookshelf, reading progress, book metadata, and reading analytics.',
    isSensitive: false,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'low',
    defaultAiAccess: true,
  },
  {
    id: 'journal',
    label: 'Private Journal',
    shortLabel: 'Journal',
    description: 'Calm private reflections with autosave; AI reflection strictly opt-in.',
    isSensitive: true,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'low',
    defaultAiAccess: false,
  },
  {
    id: 'goals',
    label: 'Goals & Habits',
    shortLabel: 'Goals',
    description: 'Cross-domain milestones, auto-linked progress, and guilt-free habit tracking.',
    isSensitive: false,
    implemented: true,
    phaseLabel: 'Live',
    defaultPriority: 'normal',
    defaultAiAccess: true,
  },
] as const;

export type ContextIntent =
  | 'daily_briefing'
  | 'quick_capture'
  | 'gate_drill'
  | 'focus_plan'
  | 'weekly_review'
  | 'command_chat';

export interface ContextIncludedSlice {
  moduleId: HeliosModuleId;
  label: string;
  priority: ModulePriority;
  itemCount: number;
  summary: string;
}

export type ContextExclusionReason =
  | 'paused'
  | 'ai_disabled'
  | 'not_relevant'
  | 'no_data'
  | 'upcoming_module';

export interface ContextExcludedSlice {
  moduleId: HeliosModuleId;
  label: string;
  reason: ContextExclusionReason;
  detail: string;
}

export interface ContextAuditTrail {
  intent: ContextIntent;
  assembledAtIso: string;
  availableMinutes: number;
  included: ContextIncludedSlice[];
  excluded: ContextExcludedSlice[];
  priorityOrder: string[];
  activeSignals: string[];
}

export interface BriefingContextPayload {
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
  gateRevisions: Array<{
    subject: string;
    daysOverdue: number;
    revisionStage: number;
  }>;
  registeredCountdowns: Array<{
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
  priorityDirectives: string[];
  availableMinutes: number;
}

export interface BuiltBriefingContext {
  payload: BriefingContextPayload;
  audit: ContextAuditTrail;
  hasAnyApprovedData: boolean;
}
