/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  Command,
  Compass,
  Crown,
  Dumbbell,
  Feather,
  GraduationCap,
  LayoutDashboard,
  Link2,
  LogOut,
  Mail,
  Menu,
  Moon,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  clearAccessToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebaseAuth';
import {
  SIX_HOURS_MS,
  clearLocalCache,
  deleteGateMistakeInFirestore,
  deleteQuickTaskInFirestore,
  isValidDailyBriefing,
  validateDailyBriefing,
  loadCacheFromFirestoreOrLocal,
  loadHeliosPrefsFromFirestore,
  loadStudentProfileFromFirestore,
  purgeCorruptedBriefingCaches,
  readLocalCache,
  readLocalCustomOpportunities,
  readLocalFocusSessions,
  readLocalGateMistakes,
  readLocalGateTopics,
  readLocalHeliosPrefs,
  readLocalQuickTasks,
  readLocalRegisteredEvents,
  removeRegisteredEventInFirestore,
  sanitizeDocId,
  saveCacheToLocalAndFirestore,
  saveCustomOpportunityToFirestore,
  saveFocusSessionToFirestore,
  saveGateMistakeToFirestore,
  saveGateTopicToFirestore,
  saveHeliosPrefsToFirestore,
  saveQuickTaskToFirestore,
  saveStudentProfileToFirestore,
  syncCustomOpportunitiesFromFirestore,
  syncFocusSessionsFromFirestore,
  syncGateMistakesFromFirestore,
  syncGateTopicsFromFirestore,
  syncQuickTasksFromFirestore,
  syncRegisteredEventsFromFirestore,
  upsertRegisteredEventInFirestore,
  writeLocalCustomOpportunities,
  writeLocalFocusSessions,
  writeLocalGateMistakes,
  writeLocalGateTopics,
  writeLocalQuickTasks,
  writeLocalRegisteredEvents,
} from './lib/firestoreStore';
import { buildDailyBriefingContext } from './lib/contextEngine';
import {
  UPCOMING_CAPTURE_MODULES,
  applyReadingQuickCapture,
  buildChessLogFromQuickCapture,
  buildGoalFromQuickCapture,
  buildJournalEntryFromQuickCapture,
  buildTransactionFromQuickCapture,
  buildWorkoutFromQuickCapture,
} from './lib/quickCaptureParser';
import {
  deleteGoalInFirestore,
  readLocalGoals,
  saveGoalToFirestore,
  syncGoalsFromFirestore,
  writeLocalGoals,
} from './lib/goalsStore';
import {
  deleteChessGameInFirestore,
  readLocalChessGames,
  readLocalChessProfile,
  saveChessGameToFirestore,
  saveChessProfileToFirestore,
  syncChessGamesFromFirestore,
  syncChessProfileFromFirestore,
  writeLocalChessGames,
} from './lib/chessStore';
import {
  deleteBookInFirestore,
  readLocalBooks,
  saveBookToFirestore,
  syncBooksFromFirestore,
  writeLocalBooks,
} from './lib/libraryStore';
import {
  deleteJournalEntryInFirestore,
  readLocalJournalEntries,
  saveJournalEntryToFirestore,
  syncJournalFromFirestore,
  writeLocalJournalEntries,
} from './lib/journalStore';
import {
  deleteTransactionInFirestore,
  loadFinanceBudgetsFromFirestore,
  readLocalFinanceBudgets,
  readLocalTransactions,
  saveFinanceBudgetsToFirestore,
  saveTransactionToFirestore,
  syncTransactionsFromFirestore,
  writeLocalTransactions,
} from './lib/financeStore';
import { formatCurrency } from './lib/financeAnalytics';
import {
  deleteBodyMeasurementInFirestore,
  deleteWorkoutInFirestore,
  deleteWorkoutTemplateInFirestore,
  readLocalBodyMeasurements,
  readLocalCustomExercises,
  readLocalWorkoutTemplates,
  readLocalWorkouts,
  saveBodyMeasurementToFirestore,
  saveWorkoutTemplateToFirestore,
  saveWorkoutToFirestore,
  syncBodyMeasurementsFromFirestore,
  syncWorkoutTemplatesFromFirestore,
  syncWorkoutsFromFirestore,
  writeLocalBodyMeasurements,
  writeLocalCustomExercises,
  writeLocalWorkoutTemplates,
  writeLocalWorkouts,
} from './lib/fitnessStore';
import { useFocusTimer } from './hooks/useFocusTimer';
import { HELIOS_MODULES, type HeliosCommandPreferences } from './types/helios';
import type {
  BodyMeasurementEntry,
  CustomExerciseDef,
  WorkoutRecord,
  WorkoutTemplate,
} from './types/fitness';
import type { FinanceBudgetConfig, FinanceTransaction } from './types/finance';
import type { GoalRecord, ProposedAction } from './types/goals';
import type { ChessGameRecord, ChessProfileConfig } from './types/chess';
import type { BookRecord } from './types/library';
import type { JournalEntryRecord } from './types/journal';
import type {
  FocusSessionRecord,
  QuickAcademicTask,
  QuickCaptureDraftItem,
  StudyBlockProposal,
} from './types/focus';
import {
  AuthExpiredError,
  createCalendarEvent,
  deleteCalendarEvent,
  fetchClassroomData,
  fetchDualSourceEmails,
  fetchUpcomingCalendarEvents,
} from './lib/workspaceApi';
import {
  analyzeClassroomEmails,
  extractLinkedInOpportunities,
  extractQuickPasteOpportunity,
  fetchDailyBriefing,
  fetchGateDailyDrill,
  fetchPublicOpportunities,
  sanitizeAiErrorMessage,
  summarizeAssignment,
} from './lib/aiClient';
import {
  fireBrowserNotification,
  formatLeadTimeLabel,
  formatOpportunityNotification,
  getNotificationPermission,
  hasAlertFired,
  loadAlertLog,
  loadNotificationPrefs,
  markAlertFired,
  requestNotificationPermission,
  saveAlertLog,
  saveNotificationPrefs,
} from './lib/notifications';
import { isAssignmentDone } from './lib/dateUtils';
import {
  GATE_SYLLABUS,
  addDaysIso,
  advanceSpacedRepetition,
  computeNextProgressForStatus,
  getTodayIso,
  getTopicsDueForRevision,
  toggleTopicCompletedProgress,
} from './data/gateSyllabus';
import type {
  AlertLogItem,
  Assignment,
  AssignmentSummary,
  CalendarDraft,
  CalendarEventItem,
  ClassroomEmail,
  Course,
  DailyBriefing,
  EmailAnalysis,
  GateDailyDrill,
  GateMistakeEntry,
  GateTopicProgress,
  GateTopicStatus,
  GroundingSource,
  LinkedInEmail,
  NavSection,
  NotificationPrefs,
  Opportunity,
  PendingCalendarMutation,
  RegisteredEvent,
  StudentProfile,
} from './types/workspace';
import { SignInView } from './components/SignInView';
import { OverviewView } from './components/OverviewView';
import { AssignmentsView } from './components/AssignmentsView';
import { InboxDigestView } from './components/InboxDigestView';
import { OpportunitiesView } from './components/OpportunitiesView';
import { GatePrepView } from './components/GatePrepView';
import { FitnessModule } from './components/FitnessModule';
import { FinanceModule } from './components/FinanceModule';
import { GoalsModule } from './components/GoalsModule';
import { InsightsHub } from './components/InsightsHub';
import { ChessModule } from './components/ChessModule';
import { LibraryModule } from './components/LibraryModule';
import { JournalModule } from './components/JournalModule';
import { CalendarView } from './components/CalendarView';
import { AlertsView } from './components/AlertsView';
import { CalendarConfirmModal } from './components/CalendarConfirmModal';
import {
  HeliosControlDrawer,
  type ControlDrawerTab,
} from './components/HeliosControlDrawer';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { StudyBlockPreviewModal } from './components/StudyBlockPreviewModal';
import { KairoCoreEmblem } from './components/KairoCoreEmblem';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SyncStatusBadge } from './components/SyncStatusBadge';
import {
  clearAllLocalHeliosData,
  downloadHeliosExportJson,
  migrateLocalStorageToIndexedDb,
} from './lib/offlineStore';
import {
  flushSyncQueue,
  initSyncQueue,
  recordCloudSyncConfirmed,
  resetSyncQueueState,
} from './lib/syncQueue';
import {
  DEMO_USER_IDENTITY,
  clearDemoStorage,
  enterDemoModeSession,
  exitDemoModeSession,
  isDemoModeActive,
  scopedStorageKey,
} from './lib/demoMode';
import { buildDemoDataset } from './lib/demoDataset';
import { simulateDemoDailyBriefing } from './lib/demoAiSimulator';

const NAV_GROUPS: Array<{
  heading: string;
  items: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }>;
}> = [
  {
    heading: 'Command',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'insights', label: 'Insights & AI', icon: Sparkles },
      { id: 'assignments', label: 'Assignments', icon: BookOpen },
      { id: 'inbox', label: 'Mail Digest', icon: Mail },
    ],
  },
  {
    heading: 'Growth & Prep',
    items: [
      { id: 'opportunities', label: 'Opportunities', icon: Compass },
      { id: 'gate', label: 'GATE CS & DA', icon: GraduationCap },
      { id: 'goals', label: 'Goals & Habits', icon: Target },
      { id: 'fitness', label: 'Fitness', icon: Dumbbell },
      { id: 'finance', label: 'Finance', icon: Wallet },
      { id: 'chess', label: 'Chess', icon: Crown },
      { id: 'library', label: 'Library', icon: BookMarked },
      { id: 'journal', label: 'Journal', icon: Feather },
    ],
  },
  {
    heading: 'Schedule',
    items: [
      { id: 'calendar', label: 'Calendar', icon: Calendar },
      { id: 'alerts', label: 'Push Alerts', icon: Bell },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const THEME_STORAGE_KEY = 'kairo_theme_v1';
const PROFILE_STORAGE_KEY = 'kairo_student_profile_v1';
const TRACKED_OPPS_KEY = 'kairo_tracked_opps_v1';
const WORKSPACE_SNAPSHOT_KEY = 'kairo_workspace_snapshot_v2';

const DEFAULT_STUDENT_PROFILE: StudentProfile = {
  year: '1st Year B.Tech',
  branch: 'AI & Data Science',
  university: 'University of Mumbai',
  city: 'Mumbai, India',
  interests: [
    'Tech Hackathons',
    'AI & Data Science',
    'Business & Case Competitions',
    '1st-Year Internships',
  ],
};

interface WorkspaceSnapshot {
  courses: Course[];
  assignments: Assignment[];
  emails: ClassroomEmail[];
  linkedinEmails: LinkedInEmail[];
  calendarEvents: CalendarEventItem[];
  savedAtIso: string;
}

interface PublicOppsCacheData {
  opportunities: Opportunity[];
  groundingSources: GroundingSource[];
  fetchedAtIso: string;
}

interface ToastMessage {
  id: string;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}

function readWorkspaceSnapshot(): WorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(scopedStorageKey(WORKSPACE_SNAPSHOT_KEY));
    if (!raw) return null;
    return JSON.parse(raw) as WorkspaceSnapshot;
  } catch {
    return null;
  }
}

function writeWorkspaceSnapshot(snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(scopedStorageKey(WORKSPACE_SNAPSHOT_KEY), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  // Theme state synced with <html class="dark"> (defaults to sleek dark HUD mode)
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light') return false;
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    const themeColor = isDark ? '#06b6d4' : '#F4F7FB';
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute('content', themeColor);
    });
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [isDark]);

  // Persistent Auth state (authLoading stays true until Firebase onAuthStateChanged finishes)
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => isDemoModeActive());
  const [workspaceTokenExpired, setWorkspaceTokenExpired] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isReconnectingSync, setIsReconnectingSync] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const userRef = useRef<User | null>(null);
  userRef.current = isDemoMode ? null : user;
  const demoBootedRef = useRef(false);

  // Navigation & mobile drawer
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Handle installed PWA home-screen shortcut URLs (e.g. /?action=capture)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const action = params.get('action');
      const tab = params.get('tab');
      if (tab === 'overview') {
        setActiveNav('overview');
      }
      if (action === 'capture') {
        setQuickCaptureOpen(true);
      }
      if (action || tab) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, []);

  // Hydrate last workspace snapshot so cached data is visible immediately on reload
  const initialSnapshot = useMemo(() => readWorkspaceSnapshot(), []);

  // Workspace data (strictly isolated Classroom vs LinkedIn emails)
  const [courses, setCourses] = useState<Course[]>(() => initialSnapshot?.courses || []);
  const [assignments, setAssignments] = useState<Assignment[]>(
    () => initialSnapshot?.assignments || []
  );
  const [emails, setEmails] = useState<ClassroomEmail[]>(() => initialSnapshot?.emails || []);
  const [linkedinEmails, setLinkedinEmails] = useState<LinkedInEmail[]>(
    () => initialSnapshot?.linkedinEmails || []
  );
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>(
    () => initialSnapshot?.calendarEvents || []
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(() =>
    initialSnapshot?.savedAtIso ? new Date(initialSnapshot.savedAtIso) : null
  );

  // AI states (hydrated from 6-hour localStorage cache immediately)
  const [emailAnalyses, setEmailAnalyses] = useState<Record<string, EmailAnalysis>>(
    () => readLocalCache<Record<string, EmailAnalysis>>('email_analyses', 0)?.data || {}
  );
  const [isAnalyzingEmails, setIsAnalyzingEmails] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [linkedinOpportunities, setLinkedinOpportunities] = useState<Opportunity[]>(() => {
    const data = readLocalCache<Opportunity[]>('linkedin_extractions', 0)?.data;
    return Array.isArray(data) ? data : [];
  });
  const [isExtractingLinkedIn, setIsExtractingLinkedIn] = useState(false);
  const [linkedinError, setLinkedinError] = useState<string | null>(null);

  const [assignmentSummaries, setAssignmentSummaries] = useState<Record<string, AssignmentSummary>>(
    () => readLocalCache<Record<string, AssignmentSummary>>('assignment_summaries', 0)?.data || {}
  );
  const [summarizingIds, setSummarizingIds] = useState<Record<string, boolean>>({});
  const [summaryErrors, setSummaryErrors] = useState<Record<string, string>>({});

  const [briefing, setBriefing] = useState<DailyBriefing | null>(() => {
    purgeCorruptedBriefingCaches();
    const cached = readLocalCache<DailyBriefing>('daily_briefing', 0)?.data;
    return isValidDailyBriefing(cached) ? (cached as DailyBriefing) : null;
  });
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);

  // Opportunities Radar state (Zero-cost public feeds + LinkedIn + Quick-Paste)
  const [studentProfile, setStudentProfile] = useState<StudentProfile>(() => {
    try {
      const raw = localStorage.getItem(scopedStorageKey(PROFILE_STORAGE_KEY));
      if (raw) return { ...DEFAULT_STUDENT_PROFILE, ...JSON.parse(raw) };
    } catch {
      // Ignore storage error
    }
    return DEFAULT_STUDENT_PROFILE;
  });

  const initialPublicOpps = useMemo(
    () => readLocalCache<PublicOppsCacheData>('public_opportunities', 0)?.data || null,
    []
  );

  const [publicOpportunities, setPublicOpportunities] = useState<Opportunity[]>(() =>
    Array.isArray(initialPublicOpps?.opportunities) ? initialPublicOpps.opportunities : []
  );
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>(() =>
    Array.isArray(initialPublicOpps?.groundingSources) ? initialPublicOpps.groundingSources : []
  );
  const [oppsFetchedAtIso, setOppsFetchedAtIso] = useState<string | null>(
    () => initialPublicOpps?.fetchedAtIso || null
  );
  const [customOpportunities, setCustomOpportunities] = useState<Opportunity[]>(() =>
    readLocalCustomOpportunities()
  );
  const [isLoadingOpportunities, setIsLoadingOpportunities] = useState(false);
  const [isExtractingPaste, setIsExtractingPaste] = useState(false);
  const [opportunitiesError, setOpportunitiesError] = useState<string | null>(null);

  const [trackedOppIds, setTrackedOppIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(scopedStorageKey(TRACKED_OPPS_KEY));
      const arr = raw ? JSON.parse(raw) : [];
      return new Set<string>(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set<string>();
    }
  });

  // Registered Event Live Countdowns (persisted in localStorage + Firestore)
  const [registeredEvents, setRegisteredEvents] = useState<RegisteredEvent[]>(() =>
    readLocalRegisteredEvents()
  );

  // GATE CS & DA Prep Hub state (persisted in localStorage + Firestore)
  const [gateTopicProgress, setGateTopicProgress] = useState<Record<string, GateTopicProgress>>(
    () => readLocalGateTopics()
  );
  const [gateMistakes, setGateMistakes] = useState<GateMistakeEntry[]>(() =>
    readLocalGateMistakes()
  );
  const [gateDailyDrill, setGateDailyDrill] = useState<GateDailyDrill | null>(
    () => readLocalCache<GateDailyDrill>('gate_daily_drill', 0, getTodayIso())?.data || null
  );
  const [isLoadingGateDrill, setIsLoadingGateDrill] = useState(false);
  const [gateDrillError, setGateDrillError] = useState<string | null>(null);

  // Helios Context Engine preferences (AI permissions, guilt-free pause, module priorities)
  const [heliosPrefs, setHeliosPrefs] = useState<HeliosCommandPreferences>(() =>
    readLocalHeliosPrefs()
  );
  const [controlsDrawerOpen, setControlsDrawerOpen] = useState(false);
  const [controlsDrawerTab, setControlsDrawerTab] = useState<ControlDrawerTab>('controls');

  // Phase 2: Timestamp-accurate Focus History, Quick Capture Tasks, & Study Block Planner
  const [focusSessions, setFocusSessions] = useState<FocusSessionRecord[]>(() =>
    readLocalFocusSessions()
  );
  const [quickTasks, setQuickTasks] = useState<QuickAcademicTask[]>(() => readLocalQuickTasks());
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [pendingStudyProposal, setPendingStudyProposal] = useState<StudyBlockProposal | null>(null);

  // Phase 3: Fitness & Workouts state (persisted to localStorage + Firestore)
  const [workouts, setWorkouts] = useState<WorkoutRecord[]>(() => readLocalWorkouts());
  const [workoutTemplates, setWorkoutTemplates] = useState<WorkoutTemplate[]>(() =>
    readLocalWorkoutTemplates()
  );
  const [customExercises, setCustomExercises] = useState<CustomExerciseDef[]>(() =>
    readLocalCustomExercises()
  );
  const [bodyMeasurements, setBodyMeasurements] = useState<BodyMeasurementEntry[]>(() =>
    readLocalBodyMeasurements()
  );

  // Phase 4: Personal Finance state (persisted to localStorage + Firestore)
  const [transactions, setTransactions] = useState<FinanceTransaction[]>(() =>
    readLocalTransactions()
  );
  const [financeBudgets, setFinanceBudgets] = useState<FinanceBudgetConfig>(() =>
    readLocalFinanceBudgets()
  );

  // Phase 5: Unified Goals & Habits state (persisted to localStorage + Firestore)
  const [goals, setGoals] = useState<GoalRecord[]>(() => readLocalGoals());

  // Phase 6: Chess Intelligence state (persisted to localStorage + Firestore)
  const [chessProfile, setChessProfile] = useState<ChessProfileConfig | null>(() =>
    readLocalChessProfile()
  );
  const [chessGames, setChessGames] = useState<ChessGameRecord[]>(() => readLocalChessGames());

  // Phase 7: Reading Library & Private Journal state (persisted to localStorage + Firestore)
  const [books, setBooks] = useState<BookRecord[]>(() => readLocalBooks());
  const [journalEntries, setJournalEntries] = useState<JournalEntryRecord[]>(() =>
    readLocalJournalEntries()
  );

  const heliosPrefsRef = useRef<HeliosCommandPreferences>(heliosPrefs);
  heliosPrefsRef.current = heliosPrefs;
  const gateTopicProgressRef = useRef<Record<string, GateTopicProgress>>(gateTopicProgress);
  gateTopicProgressRef.current = gateTopicProgress;
  const registeredEventsRef = useRef<RegisteredEvent[]>(registeredEvents);
  registeredEventsRef.current = registeredEvents;
  const focusSessionsRef = useRef<FocusSessionRecord[]>(focusSessions);
  focusSessionsRef.current = focusSessions;
  const quickTasksRef = useRef<QuickAcademicTask[]>(quickTasks);
  quickTasksRef.current = quickTasks;
  const workoutsRef = useRef<WorkoutRecord[]>(workouts);
  workoutsRef.current = workouts;
  const transactionsRef = useRef<FinanceTransaction[]>(transactions);
  transactionsRef.current = transactions;
  const financeBudgetsRef = useRef<FinanceBudgetConfig>(financeBudgets);
  financeBudgetsRef.current = financeBudgets;
  const goalsRef = useRef<GoalRecord[]>(goals);
  goalsRef.current = goals;
  const chessProfileRef = useRef<ChessProfileConfig | null>(chessProfile);
  chessProfileRef.current = chessProfile;
  const chessGamesRef = useRef<ChessGameRecord[]>(chessGames);
  chessGamesRef.current = chessGames;
  const booksRef = useRef<BookRecord[]>(books);
  booksRef.current = books;

  // Calendar confirmation modal state
  const [pendingCalendarMutation, setPendingCalendarMutation] =
    useState<PendingCalendarMutation | null>(null);
  const [isMutatingCalendar, setIsMutatingCalendar] = useState(false);

  // Push notifications & toast state
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(
    () => getNotificationPermission()
  );
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [alertLog, setAlertLog] = useState<AlertLogItem[]>(() => loadAlertLog());
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Guards to avoid duplicate initial auto-fetches
  const hydratedUidRef = useRef<string | null>(null);
  const hasAutoLoadedPublicOppsRef = useRef(false);
  const hasAutoLoadedGateDrillRef = useRef(false);

  const showToast = useCallback(
    (title: string, body?: string, action?: { label: string; onClick: () => void }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToast({
        id,
        title,
        body,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(
        () => {
          setToast((current) => (current?.id === id ? null : current));
        },
        action ? 7000 : 5000
      );
    },
    []
  );

  const recordAlert = useCallback(
    (title: string, body: string, kind: AlertLogItem['kind']) => {
      const entry: AlertLogItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        timestampIso: new Date().toISOString(),
        kind,
      };
      setAlertLog((prev) => {
        const next = [entry, ...prev].slice(0, 40);
        saveAlertLog(next);
        return next;
      });
    },
    []
  );

  // Combine Quick-Paste + LinkedIn Email Extractions + Zero-Cost Public Feeds (deduplicated)
  const combinedOpportunities = useMemo(() => {
    const merged: Opportunity[] = [];
    const seenIds = new Set<string>();
    const seenKeys = new Set<string>();

    const addUnique = (items: Opportunity[] | null | undefined) => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        if (!item?.id || !item?.title) continue;
        const normKey = `${item.title.toLowerCase().trim()}::${(item.organizer || '').toLowerCase().trim()}`;
        if (seenIds.has(item.id) || seenKeys.has(normKey)) continue;
        seenIds.add(item.id);
        seenKeys.add(normKey);
        merged.push(item);
      }
    };

    addUnique(customOpportunities);
    addUnique(linkedinOpportunities);
    addUnique(publicOpportunities);
    return merged;
  }, [customOpportunities, linkedinOpportunities, publicOpportunities]);

  // Derived set of synced source IDs (for "On Calendar" states)
  const syncedSourceIds = useMemo(() => {
    const set = new Set<string>();
    for (const ev of calendarEvents) {
      if (ev.kairoSourceId) {
        set.add(ev.kairoSourceId);
      }
    }
    return set;
  }, [calendarEvents]);

  // Derived count of GATE topics due for spaced-repetition revision today
  const dueGateRevisionsCount = useMemo(
    () => getTopicsDueForRevision(gateTopicProgress).length,
    [gateTopicProgress]
  );

  // Live Explainable AI context audit (updates deterministically as permissions or data change)
  const briefingContext = useMemo(
    () =>
      buildDailyBriefingContext(
        {
          assignments,
          quickTasks,
          emails,
          analyses: emailAnalyses,
          calendarEvents,
          gateTopicProgress,
          registeredEvents,
          focusSessions,
          workouts,
          transactions,
          financeBudgets,
          goals,
          chessGames,
          chessProfile,
          books,
        },
        heliosPrefs
      ),
    [
      assignments,
      quickTasks,
      emails,
      emailAnalyses,
      calendarEvents,
      gateTopicProgress,
      registeredEvents,
      focusSessions,
      workouts,
      transactions,
      financeBudgets,
      goals,
      chessGames,
      chessProfile,
      books,
      heliosPrefs,
    ]
  );

  const restrictedLiveModulesCount = useMemo(
    () =>
      HELIOS_MODULES.filter((m) => {
        if (!m.implemented) return false;
        const st = heliosPrefs.modules[m.id];
        return st.status === 'paused' || !st.allowAiAccess;
      }).length,
    [heliosPrefs]
  );

  const handleWorkspaceTokenExpired = useCallback(
    (message?: string) => {
      clearAccessToken();
      setWorkspaceTokenExpired(true);
      showToast(
        'Google Workspace sync paused',
        message || 'Your 1-hour Google sync token expired. Click Reconnect Google Sync to refresh.'
      );
    },
    [showToast]
  );

  // ---------- 6-HOUR COOLDOWN AI RUNNERS (ZERO PARALLEL BURSTS) ----------

  const runEmailAnalysis = useCallback(
    async (emailList: ClassroomEmail[], forceRefresh = false): Promise<Record<string, EmailAnalysis>> => {
      if (emailList.length === 0) return {};
      const uid = userRef.current?.uid;

      if (!forceRefresh) {
        const cached = await loadCacheFromFirestoreOrLocal<Record<string, EmailAnalysis>>(
          uid,
          'email_analyses',
          SIX_HOURS_MS
        );
        if (cached?.data && Object.keys(cached.data).length > 0) {
          setEmailAnalyses(cached.data);
          return cached.data;
        }
      }

      setIsAnalyzingEmails(true);
      setAnalysisError(null);
      try {
        const results = await analyzeClassroomEmails(emailList);
        const map: Record<string, EmailAnalysis> = {};
        for (const item of results) {
          map[item.id] = item;
        }
        setEmailAnalyses((prev) => {
          const merged = { ...prev, ...map };
          void saveCacheToLocalAndFirestore(uid, 'email_analyses', merged);
          return merged;
        });
        return map;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to summarize Classroom emails.';
        setAnalysisError(msg);
        return {};
      } finally {
        setIsAnalyzingEmails(false);
      }
    },
    []
  );

  const runLinkedInExtraction = useCallback(
    async (linkedinList: LinkedInEmail[], forceRefresh = false): Promise<Opportunity[]> => {
      if (linkedinList.length === 0) return [];
      const uid = userRef.current?.uid;

      if (!forceRefresh) {
        const cached = await loadCacheFromFirestoreOrLocal<Opportunity[]>(
          uid,
          'linkedin_extractions',
          SIX_HOURS_MS
        );
        if (Array.isArray(cached?.data)) {
          setLinkedinOpportunities(cached.data);
          return cached.data;
        }
      }

      setIsExtractingLinkedIn(true);
      setLinkedinError(null);
      try {
        const res = await extractLinkedInOpportunities(linkedinList);
        const safeOpps = Array.isArray(res.opportunities) ? res.opportunities : [];
        setLinkedinOpportunities(safeOpps);
        void saveCacheToLocalAndFirestore(uid, 'linkedin_extractions', safeOpps);
        if (forceRefresh) {
          showToast(
            'LinkedIn alerts scanned, Boss',
            res.opportunities.length > 0
              ? `Extracted ${res.opportunities.length} opportunities (${res.filteredNoiseCount} noise filtered).`
              : `No hackathons or internships found (${res.filteredNoiseCount} social emails filtered).`
          );
        }
        return res.opportunities;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Could not extract opportunities from LinkedIn mail.';
        setLinkedinError(msg);
        return [];
      } finally {
        setIsExtractingLinkedIn(false);
      }
    },
    [showToast]
  );

  const runDailyBriefing = useCallback(
    async (
      assignmentList: Assignment[],
      emailList: ClassroomEmail[],
      analysesMap: Record<string, EmailAnalysis>,
      eventList: CalendarEventItem[],
      forceRefresh = false
    ) => {
      const uid = userRef.current?.uid;

      const built = buildDailyBriefingContext(
        {
          assignments: assignmentList,
          quickTasks: quickTasksRef.current,
          emails: emailList,
          analyses: analysesMap,
          calendarEvents: eventList,
          gateTopicProgress: gateTopicProgressRef.current,
          registeredEvents: registeredEventsRef.current,
          focusSessions: focusSessionsRef.current,
          workouts: workoutsRef.current,
          transactions: transactionsRef.current,
          financeBudgets: financeBudgetsRef.current,
          goals: goalsRef.current,
          chessGames: chessGamesRef.current,
          chessProfile: chessProfileRef.current,
          books: booksRef.current,
        },
        heliosPrefsRef.current
      );

      if (!built.hasAnyApprovedData) {
        setBriefing(null);
        setBriefingError(null);
        return;
      }

      if (!forceRefresh) {
        const cached = await loadCacheFromFirestoreOrLocal<DailyBriefing>(
          uid,
          'daily_briefing',
          SIX_HOURS_MS
        );
        if (cached?.data && isValidDailyBriefing(cached.data)) {
          setBriefing(cached.data);
          return;
        }
        if (cached?.data && !isValidDailyBriefing(cached.data)) {
          clearLocalCache('daily_briefing');
        }
      } else {
        // Clear stale local briefing cache before forcing a fresh fetch
        clearLocalCache('daily_briefing');
      }

      setIsLoadingBriefing(true);
      setBriefingError(null);
      try {
        const result = await fetchDailyBriefing(built.payload);
        const validation = validateDailyBriefing(result);
        if (!validation.valid) {
          console.error(
            '[Helios][daily-briefing] Client validation rejected response:',
            validation.reason,
            result
          );
          throw new Error(validation.reason);
        }
        setBriefing(result);
        void saveCacheToLocalAndFirestore(uid, 'daily_briefing', result);
      } catch (err) {
        clearLocalCache('daily_briefing');
        const detail =
          err instanceof Error ? err.message : 'Could not refresh your daily focus briefing.';
        console.error('[Helios][daily-briefing] Refresh failed:', detail);
        setBriefingError(sanitizeAiErrorMessage(detail));
      } finally {
        setIsLoadingBriefing(false);
      }
    },
    []
  );

  // Zero-Cost Public Opportunities Radar (Devpost API + SimplifyJobs Open Feed + India portals — ZERO Gemini quota!)
  const loadPublicOpportunities = useCallback(
    async (
      profileToUse: StudentProfile,
      focusTrack = 'all',
      forceRefresh = false,
      notifyTopPick = false
    ) => {
      const uid = userRef.current?.uid;

      if (!forceRefresh && focusTrack === 'all') {
        const cached = await loadCacheFromFirestoreOrLocal<PublicOppsCacheData>(
          uid,
          'public_opportunities',
          SIX_HOURS_MS
        );
        if (Array.isArray(cached?.data?.opportunities) && cached.data.opportunities.length > 0) {
          setPublicOpportunities(cached.data.opportunities);
          setGroundingSources(
            Array.isArray(cached.data.groundingSources) ? cached.data.groundingSources : []
          );
          setOppsFetchedAtIso(cached.data.fetchedAtIso || null);
          return;
        }
      }

      setIsLoadingOpportunities(true);
      setOpportunitiesError(null);
      try {
        const res = await fetchPublicOpportunities(profileToUse, focusTrack);
        const safePublic = Array.isArray(res?.opportunities) ? res.opportunities : [];
        const safeSources = Array.isArray(res?.groundingSources) ? res.groundingSources : [];
        setPublicOpportunities(safePublic);
        setGroundingSources(safeSources);
        setOppsFetchedAtIso(res?.fetchedAtIso || new Date().toISOString());
        if (focusTrack === 'all') {
          void saveCacheToLocalAndFirestore(uid, 'public_opportunities', res);
        }

        if (notifyTopPick && notifPrefs.opportunityAlertsEnabled && res.opportunities.length > 0) {
          const topOpp = res.opportunities[0];
          const alertKey = `opp-discover:${topOpp.id}:${getTodayIso()}`;
          if (!hasAlertFired(alertKey)) {
            markAlertFired(alertKey);
            const { title, body } = formatOpportunityNotification(topOpp, 'Upcoming Opportunity');
            fireBrowserNotification(title, body, alertKey, notifPrefs.soundEnabled);
            recordAlert(title, body, 'opportunity');
            showToast(title, body);
          }
        }
      } catch (err) {
        setOpportunitiesError(
          err instanceof Error
            ? err.message
            : 'Could not fetch live hackathons and internships right now.'
        );
      } finally {
        setIsLoadingOpportunities(false);
      }
    },
    [notifPrefs.opportunityAlertsEnabled, notifPrefs.soundEnabled, recordAlert, showToast]
  );

  // Sync Google Workspace (Classroom + Dual-Source Gmail + Calendar), then run SEQUENTIAL 6h-cached AI
  const syncWorkspace = useCallback(
    async (explicitToken?: string, forceAiRefresh = false) => {
      const accessToken = explicitToken || getAccessToken();
      if (!accessToken) {
        setWorkspaceTokenExpired(true);
        return;
      }

      setIsSyncing(true);
      setSyncError(null);
      setWorkspaceTokenExpired(false);

      try {
        const [classroomRes, dualEmailsRes, calEventsRes] = await Promise.all([
          fetchClassroomData(accessToken),
          fetchDualSourceEmails(accessToken, 30),
          fetchUpcomingCalendarEvents(accessToken),
        ]);

        const now = new Date();
        setCourses(classroomRes.courses);
        setAssignments(classroomRes.assignments);
        setEmails(dualEmailsRes.classroomEmails);
        setLinkedinEmails(dualEmailsRes.linkedinEmails);
        setCalendarEvents(calEventsRes);
        setLastSyncedAt(now);

        writeWorkspaceSnapshot({
          courses: classroomRes.courses,
          assignments: classroomRes.assignments,
          emails: dualEmailsRes.classroomEmails,
          linkedinEmails: dualEmailsRes.linkedinEmails,
          calendarEvents: calEventsRes,
          savedAtIso: now.toISOString(),
        });

        // Strict sequential AI pipeline with 6-hour cooldown (NEVER parallel bursts!)
        const analysesMap = await runEmailAnalysis(dualEmailsRes.classroomEmails, forceAiRefresh);
        if (dualEmailsRes.linkedinEmails.length > 0) {
          await runLinkedInExtraction(dualEmailsRes.linkedinEmails, forceAiRefresh);
        }
        await runDailyBriefing(
          classroomRes.assignments,
          dualEmailsRes.classroomEmails,
          analysesMap,
          calEventsRes,
          forceAiRefresh
        );
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleWorkspaceTokenExpired(err.message);
        } else {
          setSyncError(
            err instanceof Error
              ? err.message
              : 'Could not sync Google Workspace right now. Please try again.'
          );
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [handleWorkspaceTokenExpired, runDailyBriefing, runEmailAnalysis, runLinkedInExtraction]
  );

  // Hydrate all Firestore user collections & 6-hour caches upon login / persistent session restore
  const hydrateUserFromFirestore = useCallback(async (uid: string) => {
    if (hydratedUidRef.current === uid) return;
    hydratedUidRef.current = uid;

    // Flush any queued offline mutations before pulling remote state
    await initSyncQueue();
    await flushSyncQueue(uid, false);

    const [
      regEvents,
      customOpps,
      gateTopics,
      mistakes,
      remoteFocusSessions,
      remoteQuickTasks,
      remoteWorkouts,
      remoteWorkoutTemplates,
      remoteBodyMeasurements,
      remoteTransactions,
      remoteFinanceBudgets,
      remoteGoals,
      remoteChessProfile,
      remoteChessGames,
      remoteBooks,
      remoteJournalEntries,
      remoteProfile,
      remoteHeliosPrefs,
      cachedBriefing,
      cachedEmailAnalyses,
      cachedLinkedIn,
      cachedPublicOpps,
      cachedSummaries,
      cachedGateDrill,
    ] = await Promise.all([
      syncRegisteredEventsFromFirestore(uid),
      syncCustomOpportunitiesFromFirestore(uid),
      syncGateTopicsFromFirestore(uid),
      syncGateMistakesFromFirestore(uid),
      syncFocusSessionsFromFirestore(uid),
      syncQuickTasksFromFirestore(uid),
      syncWorkoutsFromFirestore(uid),
      syncWorkoutTemplatesFromFirestore(uid),
      syncBodyMeasurementsFromFirestore(uid),
      syncTransactionsFromFirestore(uid),
      loadFinanceBudgetsFromFirestore(uid),
      syncGoalsFromFirestore(uid),
      syncChessProfileFromFirestore(uid),
      syncChessGamesFromFirestore(uid),
      syncBooksFromFirestore(uid),
      syncJournalFromFirestore(uid),
      loadStudentProfileFromFirestore(uid),
      loadHeliosPrefsFromFirestore(uid),
      loadCacheFromFirestoreOrLocal<DailyBriefing>(uid, 'daily_briefing', SIX_HOURS_MS),
      loadCacheFromFirestoreOrLocal<Record<string, EmailAnalysis>>(uid, 'email_analyses', SIX_HOURS_MS),
      loadCacheFromFirestoreOrLocal<Opportunity[]>(uid, 'linkedin_extractions', SIX_HOURS_MS),
      loadCacheFromFirestoreOrLocal<PublicOppsCacheData>(uid, 'public_opportunities', SIX_HOURS_MS),
      loadCacheFromFirestoreOrLocal<Record<string, AssignmentSummary>>(
        uid,
        'assignment_summaries',
        0
      ),
      loadCacheFromFirestoreOrLocal<GateDailyDrill>(uid, 'gate_daily_drill', 0, getTodayIso()),
    ]);

    setRegisteredEvents(regEvents);
    setCustomOpportunities(customOpps);
    setGateTopicProgress(gateTopics);
    setGateMistakes(mistakes);
    setFocusSessions(remoteFocusSessions);
    setQuickTasks(remoteQuickTasks);
    setWorkouts(remoteWorkouts);
    setWorkoutTemplates(remoteWorkoutTemplates);
    setBodyMeasurements(remoteBodyMeasurements);
    setTransactions(remoteTransactions);
    if (remoteFinanceBudgets) {
      setFinanceBudgets(remoteFinanceBudgets);
    }
    setGoals(remoteGoals);
    if (remoteChessProfile) {
      setChessProfile(remoteChessProfile);
    }
    setChessGames(remoteChessGames);
    setBooks(remoteBooks);
    setJournalEntries(remoteJournalEntries);
    if (remoteProfile) {
      setStudentProfile(remoteProfile);
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(remoteProfile));
      } catch {
        // Ignore storage error
      }
    }
    if (remoteHeliosPrefs) {
      setHeliosPrefs(remoteHeliosPrefs);
    }
    if (cachedBriefing?.data && isValidDailyBriefing(cachedBriefing.data)) {
      setBriefing(cachedBriefing.data);
    } else if (cachedBriefing?.data) {
      clearLocalCache('daily_briefing');
    }
    if (cachedEmailAnalyses?.data && typeof cachedEmailAnalyses.data === 'object') {
      setEmailAnalyses(cachedEmailAnalyses.data);
    }
    if (Array.isArray(cachedLinkedIn?.data)) {
      setLinkedinOpportunities(cachedLinkedIn.data);
    }
    if (Array.isArray(cachedPublicOpps?.data?.opportunities)) {
      setPublicOpportunities(cachedPublicOpps.data.opportunities);
      setGroundingSources(
        Array.isArray(cachedPublicOpps.data.groundingSources)
          ? cachedPublicOpps.data.groundingSources
          : []
      );
      setOppsFetchedAtIso(cachedPublicOpps.data.fetchedAtIso || null);
    }
    if (cachedSummaries?.data) setAssignmentSummaries(cachedSummaries.data);
    if (cachedGateDrill?.data) setGateDailyDrill(cachedGateDrill.data);
    recordCloudSyncConfirmed();
  }, []);

  // Phase 8: Safe one-time migration from localStorage to IndexedDB & sync queue boot
  useEffect(() => {
    void migrateLocalStorageToIndexedDb().then(() => initSyncQueue());
  }, []);

  // Persistent Auth listener (waits for Firebase browserLocalPersistence before showing SignInView)
  useEffect(() => {
    const unsubscribe = initAuth(({ user: authedUser, accessToken, tokenExpired }) => {
      setUser(authedUser);
      setAuthLoading(false);

      if (!authedUser) {
        setWorkspaceTokenExpired(false);
        hydratedUidRef.current = null;
        return;
      }

      // If a real user signs in while Demo Mode was open, cleanly exit Demo Mode first
      if (isDemoModeActive()) {
        exitDemoModeSession();
        setIsDemoMode(false);
      }

      setAuthError(null);
      setWorkspaceTokenExpired(tokenExpired);

      void hydrateUserFromFirestore(authedUser.uid).then(() => {
        if (accessToken) {
          void syncWorkspace(accessToken, false);
        }
      });
    });
    return unsubscribe;
  }, [hydrateUserFromFirestore, syncWorkspace]);

  // Auto-load zero-cost public opportunities once after login if missing or older than 6 hours
  useEffect(() => {
    if (authLoading || (!user && !isDemoMode) || hasAutoLoadedPublicOppsRef.current) return;
    const isStale =
      !oppsFetchedAtIso || Date.now() - new Date(oppsFetchedAtIso).getTime() > SIX_HOURS_MS;
    if (publicOpportunities.length === 0 || isStale) {
      hasAutoLoadedPublicOppsRef.current = true;
      void loadPublicOpportunities(studentProfile, 'all', false, !isDemoMode);
    }
  }, [
    authLoading,
    user,
    isDemoMode,
    publicOpportunities.length,
    oppsFetchedAtIso,
    studentProfile,
    loadPublicOpportunities,
  ]);

  // GATE Daily 3-Question Warmup loader (cached daily per YYYY-MM-DD in localStorage + Firestore)
  const handleLoadGateDailyDrill = useCallback(
    async (forceRefresh = false) => {
      const uid = userRef.current?.uid;
      const todayKey = getTodayIso();

      if (!forceRefresh) {
        const cached = await loadCacheFromFirestoreOrLocal<GateDailyDrill>(
          uid,
          'gate_daily_drill',
          0,
          todayKey
        );
        if (cached?.data && cached.data.dateKey === todayKey) {
          setGateDailyDrill(cached.data);
          return;
        }
      }

      setIsLoadingGateDrill(true);
      setGateDrillError(null);
      try {
        const studyingTopics = GATE_SYLLABUS.filter((t) => {
          const st = gateTopicProgress[t.id]?.status;
          return st === 'studying' || st === 'pyqs_solved';
        })
          .map((t) => t.subject)
          .slice(0, 4);

        const drill = await fetchGateDailyDrill(todayKey, studyingTopics);
        setGateDailyDrill(drill);
        void saveCacheToLocalAndFirestore(uid, 'gate_daily_drill', drill, todayKey);
      } catch (err) {
        setGateDrillError(
          err instanceof Error ? err.message : 'Could not load today’s GATE 3-question warmup.'
        );
      } finally {
        setIsLoadingGateDrill(false);
      }
    },
    [gateTopicProgress]
  );

  // Auto-load GATE Daily Warmup once when the user opens the GATE CS & DA tab
  useEffect(() => {
    if (activeNav !== 'gate' || (!user && !isDemoMode) || hasAutoLoadedGateDrillRef.current) return;
    if (gateDailyDrill?.dateKey === getTodayIso()) {
      hasAutoLoadedGateDrillRef.current = true;
      return;
    }
    hasAutoLoadedGateDrillRef.current = true;
    void handleLoadGateDailyDrill(false);
  }, [activeNav, user, isDemoMode, gateDailyDrill, handleLoadGateDailyDrill]);

  // Background push notification deadline watcher (Classroom + Tracked Opportunities + GATE Revisions)
  useEffect(() => {
    if (authLoading || !user) return;

    const checkDeadlines = () => {
      const nowMs = Date.now();

      // 1. Classroom Assignment Deadlines
      if (notifPrefs.enabled && notifPrefs.leadTimesMinutes.length > 0) {
        for (const a of assignments) {
          if (isAssignmentDone(a) || !a.dueDateIso) continue;
          const dueMs = new Date(a.dueDateIso).getTime();
          if (isNaN(dueMs)) continue;
          const minutesRemaining = (dueMs - nowMs) / (60 * 1000);
          if (minutesRemaining <= 0) continue;

          for (const threshold of notifPrefs.leadTimesMinutes) {
            const alertKey = `${a.id}:${threshold}:${a.dueDateIso}`;
            if (minutesRemaining <= threshold && !hasAlertFired(alertKey)) {
              markAlertFired(alertKey);
              const label = formatLeadTimeLabel(threshold);
              const title = `Heads up, Boss — ${a.title}`;
              const body = `${a.courseName} · Due reminder (${label})`;
              fireBrowserNotification(title, body, alertKey, notifPrefs.soundEnabled);
              recordAlert(title, body, 'deadline');
              showToast(title, body);
              break;
            }
          }
        }
      }

      // 2. Tracked Hackathons & Internships Deadlines
      if (notifPrefs.opportunityAlertsEnabled && combinedOpportunities.length > 0) {
        const oppWindowsMinutes = [10080, 2880, 1440];
        for (const opp of combinedOpportunities) {
          if (!trackedOppIds.has(opp.id) || !opp.deadlineIso) continue;
          const dueMs = new Date(`${opp.deadlineIso}T23:59:00`).getTime();
          if (isNaN(dueMs)) continue;
          const minutesRemaining = (dueMs - nowMs) / (60 * 1000);
          if (minutesRemaining <= 0) continue;

          for (const threshold of oppWindowsMinutes) {
            const alertKey = `opp-due:${opp.id}:${threshold}:${opp.deadlineIso}`;
            if (minutesRemaining <= threshold && !hasAlertFired(alertKey)) {
              markAlertFired(alertKey);
              const label = formatLeadTimeLabel(threshold);
              const { title, body } = formatOpportunityNotification(
                opp,
                `Registration closing (${label})`
              );
              fireBrowserNotification(title, body, alertKey, notifPrefs.soundEnabled);
              recordAlert(title, body, 'opportunity');
              showToast(title, body);
              break;
            }
          }
        }
      }
    };

    checkDeadlines();
    const intervalId = window.setInterval(checkDeadlines, 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [
    authLoading,
    user,
    assignments,
    combinedOpportunities,
    trackedOppIds,
    notifPrefs,
    recordAlert,
    showToast,
  ]);

  // ---------- AUTH HANDLERS ----------

  const handleLogin = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setWorkspaceTokenExpired(false);
      await hydrateUserFromFirestore(result.user.uid);
      await syncWorkspace(result.accessToken, false);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or failed. Please retry.';
      setAuthError(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleReconnectGoogleSync = async () => {
    setIsReconnectingSync(true);
    setSyncError(null);
    try {
      const result = await googleSignIn(user?.email);
      setUser(result.user);
      setWorkspaceTokenExpired(false);
      showToast('Google Workspace reconnected, Boss', 'Syncing Classroom, Gmail & Calendar...');
      await syncWorkspace(result.accessToken, false);
    } catch (err) {
      showToast(
        'Could not reconnect Google Sync',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setIsReconnectingSync(false);
    }
  };

  const resetInMemoryDomainState = useCallback(() => {
    setCourses([]);
    setAssignments([]);
    setEmails([]);
    setLinkedinEmails([]);
    setCalendarEvents([]);
    setEmailAnalyses({});
    setBriefing(null);
    setLastSyncedAt(null);
    setRegisteredEvents([]);
    setCustomOpportunities([]);
    setGateTopicProgress({});
    setGateMistakes([]);
    setFocusSessions([]);
    setQuickTasks([]);
    setWorkouts([]);
    setWorkoutTemplates([]);
    setCustomExercises([]);
    setBodyMeasurements([]);
    setTransactions([]);
    setFinanceBudgets(readLocalFinanceBudgets());
    setGoals([]);
    setChessProfile(null);
    setChessGames([]);
    setBooks([]);
    setJournalEntries([]);
    setHeliosPrefs(readLocalHeliosPrefs());
  }, []);

  const hydrateDemoSandbox = useCallback((resetExisting: boolean) => {
    enterDemoModeSession();
    if (resetExisting) {
      clearDemoStorage();
    }
    setIsDemoMode(true);
    setAuthError(null);
    setSyncError(null);
    setWorkspaceTokenExpired(false);

    const ds = buildDemoDataset();
    const existingSnap = !resetExisting ? readWorkspaceSnapshot() : null;

    const nextCourses = existingSnap?.courses?.length ? existingSnap.courses : ds.courses;
    const nextAssignments = existingSnap?.assignments?.length
      ? existingSnap.assignments
      : ds.assignments;
    const nextEmails = existingSnap?.emails?.length ? existingSnap.emails : ds.emails;
    const nextCalendar = existingSnap?.calendarEvents?.length
      ? existingSnap.calendarEvents
      : ds.calendarEvents;

    const existingQuickTasks = !resetExisting ? readLocalQuickTasks() : [];
    const nextQuickTasks = existingQuickTasks.length ? existingQuickTasks : ds.quickTasks;

    const existingGateTopics = !resetExisting ? readLocalGateTopics() : {};
    const nextGateTopics =
      Object.keys(existingGateTopics).length > 0 ? existingGateTopics : ds.gateTopics;

    const existingGateMistakes = !resetExisting ? readLocalGateMistakes() : [];
    const nextGateMistakes = existingGateMistakes.length ? existingGateMistakes : ds.gateMistakes;

    const existingRegEvents = !resetExisting ? readLocalRegisteredEvents() : [];
    const nextRegEvents = existingRegEvents.length ? existingRegEvents : ds.registeredEvents;

    const existingFocus = !resetExisting ? readLocalFocusSessions() : [];
    const nextFocus = existingFocus.length ? existingFocus : ds.focusSessions;

    const existingWorkouts = !resetExisting ? readLocalWorkouts() : [];
    const nextWorkouts = existingWorkouts.length ? existingWorkouts : ds.workouts;

    const existingMeasurements = !resetExisting ? readLocalBodyMeasurements() : [];
    const nextMeasurements = existingMeasurements.length
      ? existingMeasurements
      : ds.bodyMeasurements;

    const existingTransactions = !resetExisting ? readLocalTransactions() : [];
    const nextTransactions = existingTransactions.length ? existingTransactions : ds.transactions;

    const nextBudgets = !resetExisting
      ? readLocalFinanceBudgets().monthlyBudget > 0
        ? readLocalFinanceBudgets()
        : ds.financeBudgets
      : ds.financeBudgets;

    const existingGoals = !resetExisting ? readLocalGoals() : [];
    const nextGoals = existingGoals.length ? existingGoals : ds.goals;

    const existingChessProfile = !resetExisting ? readLocalChessProfile() : null;
    const nextChessProfile = existingChessProfile || ds.chessProfile;

    const existingChessGames = !resetExisting ? readLocalChessGames() : [];
    const nextChessGames = existingChessGames.length ? existingChessGames : ds.chessGames;

    const existingBooks = !resetExisting ? readLocalBooks() : [];
    const nextBooks = existingBooks.length ? existingBooks : ds.books;

    const existingJournal = !resetExisting ? readLocalJournalEntries() : [];
    const nextJournal = existingJournal.length ? existingJournal : ds.journalEntries;

    const nextPrefs = resetExisting ? ds.heliosPrefs : readLocalHeliosPrefs();
    // On first demo boot, ensure our curated demo prefs apply (including fitness AI on, finance/journal private)
    const demoPrefsToUse =
      resetExisting || !localStorage.getItem(scopedStorageKey('helios_command_prefs_v1'))
        ? ds.heliosPrefs
        : nextPrefs;

    // Persist into isolated `helios_demo_*` namespace only (never touches real user storage/IDB/Firestore)
    writeWorkspaceSnapshot({
      courses: nextCourses,
      assignments: nextAssignments,
      emails: nextEmails,
      linkedinEmails: [],
      calendarEvents: nextCalendar,
      savedAtIso: new Date().toISOString(),
    });
    writeLocalQuickTasks(nextQuickTasks);
    writeLocalGateTopics(nextGateTopics);
    writeLocalGateMistakes(nextGateMistakes);
    writeLocalRegisteredEvents(nextRegEvents);
    writeLocalFocusSessions(nextFocus);
    writeLocalWorkouts(nextWorkouts);
    writeLocalBodyMeasurements(nextMeasurements);
    writeLocalTransactions(nextTransactions);
    writeLocalGoals(nextGoals);
    writeLocalChessGames(nextChessGames);
    writeLocalBooks(nextBooks);
    writeLocalJournalEntries(nextJournal);
    void saveHeliosPrefsToFirestore(null, demoPrefsToUse);
    void saveFinanceBudgetsToFirestore(null, nextBudgets);
    void saveChessProfileToFirestore(null, nextChessProfile);

    setStudentProfile(ds.studentProfile);
    setHeliosPrefs(demoPrefsToUse);
    setCourses(nextCourses);
    setAssignments(nextAssignments);
    setEmails(nextEmails);
    setLinkedinEmails([]);
    setEmailAnalyses(ds.emailAnalyses);
    setCalendarEvents(nextCalendar);
    setQuickTasks(nextQuickTasks);
    setGateTopicProgress(nextGateTopics);
    setGateMistakes(nextGateMistakes);
    setGateDailyDrill(null);
    setRegisteredEvents(nextRegEvents);
    setPublicOpportunities(ds.publicOpportunities);
    setCustomOpportunities([]);
    setLinkedinOpportunities([]);
    setGroundingSources([
      {
        title: 'Helios Isolated Demo Feed',
        uri: 'https://devpost.com/hackathons',
      },
    ]);
    setOppsFetchedAtIso(new Date().toISOString());
    setFocusSessions(nextFocus);
    setWorkouts(nextWorkouts);
    setWorkoutTemplates([]);
    setCustomExercises([]);
    setBodyMeasurements(nextMeasurements);
    setTransactions(nextTransactions);
    setFinanceBudgets(nextBudgets);
    setGoals(nextGoals);
    setChessProfile(nextChessProfile);
    setChessGames(nextChessGames);
    setBooks(nextBooks);
    setJournalEntries(nextJournal);
    setLastSyncedAt(new Date());
    hasAutoLoadedPublicOppsRef.current = true;
    hasAutoLoadedGateDrillRef.current = false;

    const ctx = buildDailyBriefingContext(
      {
        assignments: nextAssignments,
        quickTasks: nextQuickTasks,
        emails: nextEmails,
        analyses: ds.emailAnalyses,
        calendarEvents: nextCalendar,
        gateTopicProgress: nextGateTopics,
        registeredEvents: nextRegEvents,
        focusSessions: nextFocus,
        workouts: nextWorkouts,
        transactions: nextTransactions,
        financeBudgets: nextBudgets,
        goals: nextGoals,
        chessGames: nextChessGames,
        chessProfile: nextChessProfile,
        books: nextBooks,
      },
      demoPrefsToUse
    );
    setBriefing(simulateDemoDailyBriefing(ctx.payload));
    setBriefingError(null);
  }, []);

  // If the page refreshes while Demo Mode session flag is active (and no real user), restore demo cleanly
  useEffect(() => {
    if (authLoading || user || !isDemoMode || demoBootedRef.current) return;
    demoBootedRef.current = true;
    hydrateDemoSandbox(false);
  }, [authLoading, user, isDemoMode, hydrateDemoSandbox]);

  const handleEnterDemo = useCallback(() => {
    demoBootedRef.current = true;
    setActiveNav('overview');
    hydrateDemoSandbox(true);
    showToast(
      'Demo Sandbox Active',
      'Explore all 10 modules freely — isolated from real Firebase & local user data.'
    );
  }, [hydrateDemoSandbox, showToast]);

  const handleResetDemo = useCallback(() => {
    hydrateDemoSandbox(true);
    showToast('Demo Sandbox reset', 'Restored default B.Tech student workspace.');
  }, [hydrateDemoSandbox, showToast]);

  const handleExitDemo = useCallback(() => {
    exitDemoModeSession();
    demoBootedRef.current = false;
    setIsDemoMode(false);
    setActiveNav('overview');
    hasAutoLoadedPublicOppsRef.current = false;
    hasAutoLoadedGateDrillRef.current = false;

    // Reload real un-prefixed localStorage state (never modified during Demo Mode)
    const realSnap = readWorkspaceSnapshot();
    setCourses(realSnap?.courses || []);
    setAssignments(realSnap?.assignments || []);
    setEmails(realSnap?.emails || []);
    setLinkedinEmails(realSnap?.linkedinEmails || []);
    setCalendarEvents(realSnap?.calendarEvents || []);
    setLastSyncedAt(realSnap?.savedAtIso ? new Date(realSnap.savedAtIso) : null);
    setEmailAnalyses(
      readLocalCache<Record<string, EmailAnalysis>>('email_analyses', 0)?.data || {}
    );
    const cachedBriefing = readLocalCache<DailyBriefing>('daily_briefing', 0)?.data;
    setBriefing(isValidDailyBriefing(cachedBriefing) ? (cachedBriefing as DailyBriefing) : null);
    setRegisteredEvents(readLocalRegisteredEvents());
    setCustomOpportunities(readLocalCustomOpportunities());
    setGateTopicProgress(readLocalGateTopics());
    setGateMistakes(readLocalGateMistakes());
    setFocusSessions(readLocalFocusSessions());
    setQuickTasks(readLocalQuickTasks());
    setWorkouts(readLocalWorkouts());
    setWorkoutTemplates(readLocalWorkoutTemplates());
    setCustomExercises(readLocalCustomExercises());
    setBodyMeasurements(readLocalBodyMeasurements());
    setTransactions(readLocalTransactions());
    setFinanceBudgets(readLocalFinanceBudgets());
    setGoals(readLocalGoals());
    setChessProfile(readLocalChessProfile());
    setChessGames(readLocalChessGames());
    setBooks(readLocalBooks());
    setJournalEntries(readLocalJournalEntries());
    setHeliosPrefs(readLocalHeliosPrefs());
    showToast('Exited Demo Sandbox', 'Returned cleanly to sign-in — zero real data was modified.');
  }, [showToast]);

  const handleSignOut = async () => {
    if (isDemoMode) {
      handleExitDemo();
      return;
    }
    await logout();
    hydratedUidRef.current = null;
    hasAutoLoadedPublicOppsRef.current = false;
    hasAutoLoadedGateDrillRef.current = false;
    setUser(null);
    setWorkspaceTokenExpired(false);
    setCourses([]);
    setAssignments([]);
    setEmails([]);
    setLinkedinEmails([]);
    setCalendarEvents([]);
    setEmailAnalyses({});
    setBriefing(null);
    setLastSyncedAt(null);
  };

  const handleExportAllData = useCallback(() => {
    const filename = downloadHeliosExportJson({
      userEmail: isDemoMode ? DEMO_USER_IDENTITY.email : userRef.current?.email ?? null,
      studentProfile,
      heliosPrefs,
      quickTasks,
      gateTopics: gateTopicProgress,
      gateMistakes,
      registeredEvents,
      customOpportunities,
      focusSessions,
      workouts,
      workoutTemplates,
      bodyMeasurements,
      customExercises,
      transactions,
      financeBudgets,
      goals,
      chessProfile,
      chessGames,
      books,
      journalEntries,
    });
    showToast('Helios backup exported', `Saved ${filename} (auth tokens excluded).`);
    return filename;
  }, [
    books,
    bodyMeasurements,
    chessGames,
    chessProfile,
    customExercises,
    customOpportunities,
    financeBudgets,
    focusSessions,
    gateMistakes,
    gateTopicProgress,
    goals,
    heliosPrefs,
    isDemoMode,
    journalEntries,
    quickTasks,
    registeredEvents,
    showToast,
    studentProfile,
    transactions,
    workoutTemplates,
    workouts,
  ]);

  const handleClearLocalCache = useCallback(async () => {
    if (isDemoMode) {
      handleResetDemo();
      return;
    }
    await resetSyncQueueState();
    await clearAllLocalHeliosData();
    const uid = userRef.current?.uid;
    hydratedUidRef.current = null;
    resetInMemoryDomainState();
    if (uid) {
      await hydrateUserFromFirestore(uid);
      showToast('Local cache cleared', 'Re-hydrated synced records from Firestore.');
    } else {
      showToast('Local cache cleared', 'All local IndexedDB and storage caches were wiped.');
    }
  }, [handleResetDemo, hydrateUserFromFirestore, isDemoMode, resetInMemoryDomainState, showToast]);

  const handleSignOutAndWipe = useCallback(async () => {
    if (isDemoMode) {
      handleExitDemo();
      return;
    }
    await resetSyncQueueState();
    await clearAllLocalHeliosData();
    await logout();
    hydratedUidRef.current = null;
    hasAutoLoadedPublicOppsRef.current = false;
    hasAutoLoadedGateDrillRef.current = false;
    setUser(null);
    setWorkspaceTokenExpired(false);
    resetInMemoryDomainState();
  }, [handleExitDemo, isDemoMode, resetInMemoryDomainState]);

  const handleFlushSyncQueue = useCallback(async () => {
    const uid = userRef.current?.uid;
    const res = await flushSyncQueue(uid, true);
    if (res.flushed > 0) {
      showToast(
        `Synced ${res.flushed} queued change${res.flushed === 1 ? '' : 's'}`,
        res.remaining > 0 ? `${res.remaining} remaining in queue.` : 'All changes confirmed in Firestore.'
      );
    } else if (res.remaining === 0) {
      showToast('Already up to date', 'No pending mutations in the offline sync queue.');
    } else {
      showToast('Sync still pending', 'Check your connection and retry when back online.');
    }
  }, [showToast]);

  const moduleRecordCounts = useMemo(
    () => ({
      academics: assignments.length + quickTasks.length,
      gate: Object.keys(gateTopicProgress).length + gateMistakes.length,
      focus: focusSessions.length,
      opportunities: registeredEvents.length + customOpportunities.length,
      fitness: workouts.length + bodyMeasurements.length,
      finance: transactions.length,
      goals: goals.length,
      chess: chessGames.length,
      reading: books.length,
      journal: journalEntries.length,
    }),
    [
      assignments.length,
      bodyMeasurements.length,
      books.length,
      chessGames.length,
      customOpportunities.length,
      focusSessions.length,
      gateMistakes.length,
      gateTopicProgress,
      goals.length,
      journalEntries.length,
      quickTasks.length,
      registeredEvents.length,
      transactions.length,
      workouts.length,
    ]
  );

  // ---------- ASSIGNMENT SUMMARY (CACHED) ----------

  const handleSummarizeAssignment = async (assignment: Assignment) => {
    const uid = userRef.current?.uid;
    setSummarizingIds((prev) => ({ ...prev, [assignment.id]: true }));
    setSummaryErrors((prev) => {
      const copy = { ...prev };
      delete copy[assignment.id];
      return copy;
    });
    try {
      const summary = await summarizeAssignment(assignment);
      setAssignmentSummaries((prev) => {
        const next = { ...prev, [assignment.id]: summary };
        void saveCacheToLocalAndFirestore(uid, 'assignment_summaries', next);
        return next;
      });
    } catch (err) {
      setSummaryErrors((prev) => ({
        ...prev,
        [assignment.id]: err instanceof Error ? err.message : 'Could not summarize assignment.',
      }));
    } finally {
      setSummarizingIds((prev) => ({ ...prev, [assignment.id]: false }));
    }
  };

  // ---------- QUICK-PASTE LINKEDIN POST / URL ----------

  const handleQuickPasteExtract = async (text: string, url: string): Promise<boolean> => {
    const uid = userRef.current?.uid;
    setIsExtractingPaste(true);
    setOpportunitiesError(null);
    try {
      const extracted = await extractQuickPasteOpportunity(text, url);
      const safeOpp: Opportunity = {
        ...extracted,
        id: sanitizeDocId(extracted.id || `paste-${Date.now()}`),
        sourceType: 'quick_paste',
      };
      setCustomOpportunities((prev) => {
        const next = [safeOpp, ...prev.filter((o) => o.id !== safeOpp.id)];
        writeLocalCustomOpportunities(next);
        return next;
      });
      void saveCustomOpportunityToFirestore(uid, safeOpp);
      showToast('Opportunity added to Radar, Boss', safeOpp.title);
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not extract details from that LinkedIn post or URL.';
      setOpportunitiesError(msg);
      showToast('Extraction failed', msg);
      return false;
    } finally {
      setIsExtractingPaste(false);
    }
  };

  // ---------- REGISTERED EVENT LIVE COUNTDOWNS ----------

  const handleToggleRegistered = (opp: Opportunity) => {
    const uid = userRef.current?.uid;
    const safeId = sanitizeDocId(opp.id);
    const exists = registeredEvents.some((ev) => ev.id === opp.id || ev.id === safeId);

    if (exists) {
      const next = registeredEvents.filter((ev) => ev.id !== opp.id && ev.id !== safeId);
      setRegisteredEvents(next);
      writeLocalRegisteredEvents(next);
      void removeRegisteredEventInFirestore(uid, opp.id);
      void removeRegisteredEventInFirestore(uid, safeId);
      showToast('Removed from Registered Countdowns', opp.title);
      return;
    }

    const validIso = (val?: string | null) =>
      val && /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : null;

    const targetDateIso =
      validIso(opp.eventDateIso) || validIso(opp.deadlineIso) || addDaysIso(new Date(), 14);

    const regEvent: RegisteredEvent = {
      id: safeId,
      title: opp.title,
      organizer: opp.organizer,
      targetDateIso,
      category: opp.category,
      sourceUrl: opp.sourceUrl,
      notes: opp.eligibility ? `Eligibility: ${opp.eligibility}` : opp.summary,
      isCustom: false,
    };

    const next = [...registeredEvents, regEvent];
    setRegisteredEvents(next);
    writeLocalRegisteredEvents(next);
    void upsertRegisteredEventInFirestore(uid, regEvent);
    showToast('Pinned to Registered Countdowns, Boss', `${opp.title} (${targetDateIso})`);
  };

  const handleAddCustomRegisteredEvent = (ev: Omit<RegisteredEvent, 'id' | 'isCustom'>) => {
    const uid = userRef.current?.uid;
    const newEvent: RegisteredEvent = {
      ...ev,
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      isCustom: true,
    };
    const next = [...registeredEvents, newEvent];
    setRegisteredEvents(next);
    writeLocalRegisteredEvents(next);
    void upsertRegisteredEventInFirestore(uid, newEvent);
    showToast('Custom countdown pinned, Boss', `${newEvent.title} · ${newEvent.targetDateIso}`);
  };

  const handleRemoveRegisteredEvent = (eventId: string) => {
    const uid = userRef.current?.uid;
    const target = registeredEvents.find((e) => e.id === eventId);
    const next = registeredEvents.filter((e) => e.id !== eventId);
    setRegisteredEvents(next);
    writeLocalRegisteredEvents(next);
    void removeRegisteredEventInFirestore(uid, eventId);
    if (target) {
      showToast('Countdown removed', target.title);
    }
  };

  // ---------- GATE CS & DA HANDLERS ----------

  const handleUpdateGateTopicStatus = (topicId: string, status: GateTopicStatus) => {
    const uid = userRef.current?.uid;
    const current = gateTopicProgress[topicId];
    const updated = computeNextProgressForStatus(topicId, status, current);
    setGateTopicProgress((prev) => {
      const next = { ...prev, [topicId]: updated };
      writeLocalGateTopics(next);
      return next;
    });
    void saveGateTopicToFirestore(uid, updated);
  };

  const handleToggleGateTopicCompleted = (topicId: string) => {
    const uid = userRef.current?.uid;
    const current = gateTopicProgress[topicId];
    const updated = toggleTopicCompletedProgress(topicId, current);
    setGateTopicProgress((prev) => {
      const next = { ...prev, [topicId]: updated };
      writeLocalGateTopics(next);
      return next;
    });
    void saveGateTopicToFirestore(uid, updated);
    const topicDef = GATE_SYLLABUS.find((t) => t.id === topicId);
    if (updated.completed && topicDef) {
      showToast('Chapter completed, Boss', `${topicDef.subject} ticked off in your GATE tracker.`);
    }
  };

  const handleToggleGateSubtopic = (topicId: string, subtopic: string) => {
    const uid = userRef.current?.uid;
    const current = gateTopicProgress[topicId];
    const existing = current?.completedSubtopics || [];
    const exists = existing.includes(subtopic);
    const nextSubtopics = exists
      ? existing.filter((s) => s !== subtopic)
      : [...existing, subtopic].slice(0, 30);

    const todayIso = getTodayIso();
    const baseStatus: GateTopicStatus =
      current?.status && current.status !== 'todo'
        ? current.status
        : nextSubtopics.length > 0
        ? 'studying'
        : 'todo';

    const updated: GateTopicProgress = {
      ...(current || { topicId, status: baseStatus, revisionStage: 0 }),
      topicId,
      status: baseStatus,
      revisionStage:
        current?.revisionStage !== undefined
          ? current.revisionStage
          : baseStatus === 'studying'
          ? 1
          : 0,
      completed: current?.completed ?? baseStatus === 'mastered',
      completedSubtopics: nextSubtopics,
      ...(baseStatus !== 'todo' && !current?.nextRevisionIso
        ? { lastStudiedIso: todayIso, nextRevisionIso: addDaysIso(new Date(), 3) }
        : {}),
    };

    setGateTopicProgress((prev) => {
      const next = { ...prev, [topicId]: updated };
      writeLocalGateTopics(next);
      return next;
    });
    void saveGateTopicToFirestore(uid, updated);
  };

  const handleSetAllGateSubtopics = (topicId: string, subtopics: string[]) => {
    const uid = userRef.current?.uid;
    const current = gateTopicProgress[topicId];
    const todayIso = getTodayIso();
    const baseStatus: GateTopicStatus =
      current?.status && current.status !== 'todo'
        ? current.status
        : subtopics.length > 0
        ? 'studying'
        : 'todo';

    const updated: GateTopicProgress = {
      ...(current || { topicId, status: baseStatus, revisionStage: 0 }),
      topicId,
      status: baseStatus,
      revisionStage:
        current?.revisionStage !== undefined
          ? current.revisionStage
          : baseStatus === 'studying'
          ? 1
          : 0,
      completed: current?.completed ?? baseStatus === 'mastered',
      completedSubtopics: subtopics.slice(0, 30),
      ...(baseStatus !== 'todo' && !current?.nextRevisionIso
        ? { lastStudiedIso: todayIso, nextRevisionIso: addDaysIso(new Date(), 3) }
        : {}),
    };

    setGateTopicProgress((prev) => {
      const next = { ...prev, [topicId]: updated };
      writeLocalGateTopics(next);
      return next;
    });
    void saveGateTopicToFirestore(uid, updated);
  };

  const handleUpdateGateTopicNotes = (topicId: string, notes: string) => {
    const uid = userRef.current?.uid;
    const trimmed = notes.slice(0, 2000);
    const current = gateTopicProgress[topicId];
    if ((current?.notes || '') === trimmed) return;

    const updated: GateTopicProgress = {
      ...(current || { topicId, status: 'todo', revisionStage: 0, completed: false }),
      topicId,
      notes: trimmed,
    };

    setGateTopicProgress((prev) => {
      const next = { ...prev, [topicId]: updated };
      writeLocalGateTopics(next);
      return next;
    });
    void saveGateTopicToFirestore(uid, updated);
  };

  const handleMarkGateTopicRevised = (topicId: string) => {
    const uid = userRef.current?.uid;
    const current = gateTopicProgress[topicId];
    if (!current) return;
    const advanced = advanceSpacedRepetition(current);
    setGateTopicProgress((prev) => {
      const next = { ...prev, [topicId]: advanced };
      writeLocalGateTopics(next);
      return next;
    });
    void saveGateTopicToFirestore(uid, advanced);
    const topicDef = GATE_SYLLABUS.find((t) => t.id === topicId);
    const label = topicDef?.subject || 'GATE Topic';
    const body = `Next spaced-repetition check scheduled for ${advanced.nextRevisionIso}.`;
    recordAlert(`GATE Revised: ${label}`, body, 'gate');
    showToast(`Revision logged, Boss — ${label}`, body);
  };

  const handleAddGateMistake = (entry: Omit<GateMistakeEntry, 'id' | 'createdAtIso'>) => {
    const uid = userRef.current?.uid;
    const newMistake: GateMistakeEntry = {
      ...entry,
      id: `mistake_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAtIso: new Date().toISOString(),
    };
    setGateMistakes((prev) => {
      const next = [newMistake, ...prev];
      writeLocalGateMistakes(next);
      return next;
    });
    void saveGateMistakeToFirestore(uid, newMistake);
    showToast('Saved to GATE Error Log, Boss', `${newMistake.subject} · ${newMistake.topic}`);
  };

  const handleDeleteGateMistake = (id: string) => {
    const uid = userRef.current?.uid;
    setGateMistakes((prev) => {
      const next = prev.filter((m) => m.id !== id);
      writeLocalGateMistakes(next);
      return next;
    });
    void deleteGateMistakeInFirestore(uid, id);
  };

  // ---------- CONFIRMED GOOGLE CALENDAR MUTATIONS ----------

  const handleConfirmCreateEvent = async (draft: CalendarDraft) => {
    if (isDemoMode) {
      const startIso = draft.isAllDay
        ? draft.startDate
        : new Date(`${draft.startDate}T${draft.startTime || '09:00'}:00`).toISOString();
      const endIso = draft.isAllDay
        ? draft.endDate || draft.startDate
        : new Date(`${draft.endDate || draft.startDate}T${draft.endTime || '10:00'}:00`).toISOString();
      const demoEvent: CalendarEventItem = {
        id: `demo-cal-${Date.now()}`,
        summary: draft.title,
        description: draft.description,
        startIso,
        endIso,
        isAllDay: draft.isAllDay,
        kairoSourceId: draft.sourceId,
      };
      setCalendarEvents((prev) =>
        [...prev, demoEvent].sort((a, b) => a.startIso.localeCompare(b.startIso))
      );
      setPendingCalendarMutation(null);
      recordAlert('Added to Demo Calendar', `${demoEvent.summary} saved in Demo Sandbox.`, 'calendar');
      showToast('Scheduled in Demo Calendar', demoEvent.summary);
      return;
    }

    const accessToken = getAccessToken();
    if (!accessToken) {
      setPendingCalendarMutation(null);
      handleWorkspaceTokenExpired('Reconnect Google Sync first to save events to Google Calendar.');
      return;
    }

    setIsMutatingCalendar(true);
    try {
      const created = await createCalendarEvent(accessToken, draft);
      setCalendarEvents((prev) =>
        [...prev, created].sort((a, b) => a.startIso.localeCompare(b.startIso))
      );
      setPendingCalendarMutation(null);
      const body = `${created.summary} is now locked into your Google Calendar, Boss.`;
      recordAlert('Added to Calendar', body, 'calendar');
      showToast('Scheduled on Calendar, Boss', created.summary);
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        setPendingCalendarMutation(null);
        handleWorkspaceTokenExpired(err.message);
      } else {
        showToast(
          'Could not add calendar event',
          err instanceof Error ? err.message : 'Please try again.'
        );
      }
    } finally {
      setIsMutatingCalendar(false);
    }
  };

  const handleConfirmDeleteEvent = async (eventId: string) => {
    if (isDemoMode) {
      setCalendarEvents((prev) => prev.filter((e) => e.id !== eventId));
      setPendingCalendarMutation(null);
      showToast('Removed from Demo Calendar', 'Deleted in isolated Demo Sandbox.');
      return;
    }

    const accessToken = getAccessToken();
    if (!accessToken) {
      setPendingCalendarMutation(null);
      handleWorkspaceTokenExpired('Reconnect Google Sync first to remove events from Calendar.');
      return;
    }

    setIsMutatingCalendar(true);
    try {
      await deleteCalendarEvent(accessToken, eventId);
      setCalendarEvents((prev) => prev.filter((e) => e.id !== eventId));
      setPendingCalendarMutation(null);
      showToast('Calendar event deleted', 'Removed from your Google Calendar.');
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        setPendingCalendarMutation(null);
        handleWorkspaceTokenExpired(err.message);
      } else {
        showToast(
          'Could not delete event',
          err instanceof Error ? err.message : 'Please try again.'
        );
      }
    } finally {
      setIsMutatingCalendar(false);
    }
  };

  // ---------- ALERTS, PROFILE & FOCUS HANDLERS ----------

  const handleRequestPushPermission = async () => {
    const result = await requestNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      const title = 'Helios alerts online, Boss';
      const body = 'You will receive browser push alerts ahead of deadlines and opportunities.';
      fireBrowserNotification(title, body, 'kairo-welcome', notifPrefs.soundEnabled);
      recordAlert(title, body, 'test');
      showToast(title, body);
    }
  };

  const handleUpdateNotifPrefs = (next: NotificationPrefs) => {
    setNotifPrefs(next);
    saveNotificationPrefs(next);
  };

  const handleSendTestAlert = async () => {
    if (notifPermission === 'default') {
      const perm = await requestNotificationPermission();
      setNotifPermission(perm);
    }
    const title = 'Heads up, Boss — Helios Alert Test';
    const body = 'Your upcoming Google Classroom deadlines will alert you like this.';
    fireBrowserNotification(title, body, `test-${Date.now()}`, notifPrefs.soundEnabled);
    recordAlert(title, body, 'test');
    showToast(title, body);
  };

  const handleSendOpportunityAlert = async (opp: Opportunity) => {
    if (notifPermission === 'default') {
      const perm = await requestNotificationPermission();
      setNotifPermission(perm);
    }
    const { title, body } = formatOpportunityNotification(opp, 'Opportunity Alert');
    fireBrowserNotification(
      title,
      body,
      `opp-manual-${opp.id}-${Date.now()}`,
      notifPrefs.soundEnabled
    );
    recordAlert(title, body, 'opportunity');
    showToast(title, body);
  };

  const handleSendTestOpportunityAlert = async () => {
    if (combinedOpportunities.length > 0) {
      await handleSendOpportunityAlert(combinedOpportunities[0]);
      return;
    }
    if (notifPermission === 'default') {
      const perm = await requestNotificationPermission();
      setNotifPermission(perm);
    }
    const title = 'Upcoming Opportunity, Boss — IIT Bombay AI & Data Hackathon';
    const body =
      'Due: Open Soon · Prerequisites: Python basics, Pandas/NumPy, Git & GitHub, slide pitch basics. Prep: Weekend prep (6–8 hrs).';
    fireBrowserNotification(title, body, `opp-test-${Date.now()}`, notifPrefs.soundEnabled);
    recordAlert(title, body, 'opportunity');
    showToast(title, body);
  };

  const handleUpdateStudentProfile = (next: StudentProfile) => {
    const uid = userRef.current?.uid;
    setStudentProfile(next);
    try {
      localStorage.setItem(scopedStorageKey(PROFILE_STORAGE_KEY), JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
    void saveStudentProfileToFirestore(uid, next);
    void loadPublicOpportunities(next, 'all', true, false);
  };

  const handleToggleTrackOpportunity = (opp: Opportunity) => {
    setTrackedOppIds((prev) => {
      const next = new Set(prev);
      const nowTracked = !next.has(opp.id);
      if (nowTracked) {
        next.add(opp.id);
        const { title, body } = formatOpportunityNotification(opp, 'Tracking Enabled');
        fireBrowserNotification(title, body, `track-${opp.id}`, notifPrefs.soundEnabled);
        recordAlert(title, body, 'opportunity');
        showToast(title, body);
      } else {
        next.delete(opp.id);
        showToast('Stopped tracking opportunity', opp.title);
      }
      try {
        localStorage.setItem(scopedStorageKey(TRACKED_OPPS_KEY), JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const handleFocusSessionCompleted = useCallback(
    (session: FocusSessionRecord) => {
      const uid = userRef.current?.uid;
      setFocusSessions((prev) => {
        const next = [session, ...prev.filter((s) => s.id !== session.id)].slice(0, 120);
        writeLocalFocusSessions(next);
        return next;
      });
      void saveFocusSessionToFirestore(uid, session);

      const title = `Focus complete, Boss (${session.durationMinutes}m)`;
      const body = `${session.targetLabel} logged to your study telemetry.`;
      fireBrowserNotification(title, body, `sprint-${session.id}`, notifPrefs.soundEnabled);
      recordAlert(title, body, 'focus');
      showToast(title, body);
    },
    [notifPrefs.soundEnabled, recordAlert, showToast]
  );

  const focus = useFocusTimer({
    sessions: focusSessions,
    soundEnabled: notifPrefs.soundEnabled,
    onSessionCompleted: handleFocusSessionCompleted,
  });

  // Global Cmd/Ctrl + K shortcut for Universal Quick Capture
  useEffect(() => {
    if (!user) return;
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickCaptureOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, [user]);

  const handleToggleQuickTask = useCallback((taskId: string) => {
    const uid = userRef.current?.uid;
    setQuickTasks((prev) => {
      const next = prev.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t));
      writeLocalQuickTasks(next);
      const updated = next.find((t) => t.id === taskId);
      if (updated) {
        void saveQuickTaskToFirestore(uid, updated);
      }
      return next;
    });
  }, []);

  const handleDeleteQuickTask = useCallback((taskId: string) => {
    const uid = userRef.current?.uid;
    setQuickTasks((prev) => {
      const next = prev.filter((t) => t.id !== taskId);
      writeLocalQuickTasks(next);
      return next;
    });
    void deleteQuickTaskInFirestore(uid, taskId);
  }, []);

  const handleQueueStudyFocusSprint = useCallback(
    (proposal: StudyBlockProposal, durationMinutes: number, autoStart: boolean) => {
      focus.queueSession(proposal.target, durationMinutes, autoStart);
      setActiveNav('overview');
      showToast(
        autoStart ? `Linked Focus started (${durationMinutes}m)` : `Focus queued (${durationMinutes}m)`,
        proposal.target.label
      );
    },
    [focus, showToast]
  );

  const handleConfirmQuickCapture = useCallback(
    (items: QuickCaptureDraftItem[]) => {
      const uid = userRef.current?.uid;
      const createdTaskIds: string[] = [];
      const createdEventIds: string[] = [];
      const createdMistakeIds: string[] = [];
      const createdWorkoutIds: string[] = [];
      const createdTransactionIds: string[] = [];
      const createdGoalIds: string[] = [];
      const createdChessGameIds: string[] = [];
      const bookRollbackEntries: Array<{ bookId: string; previous: BookRecord | null }> = [];
      const createdJournalIds: string[] = [];
      const prevGateSnapshots: Array<{ topicId: string; prev: GateTopicProgress | undefined }> = [];
      let workingBooks = [...booksRef.current];
      const prevFocusSnapshot = focus.snapshot;
      let focusChanged = false;
      let savedCount = 0;
      let upcomingQueuedCount = 0;

      for (const item of items) {
        const cleanTitle = item.title.trim();
        if (!cleanTitle) continue;

        if (item.module in UPCOMING_CAPTURE_MODULES) {
          upcomingQueuedCount++;
          continue;
        }

        if (item.module === 'academics') {
          const combinedDueIso = item.dueDateIso
            ? item.dueTime
              ? `${item.dueDateIso}T${item.dueTime}:00`
              : item.dueDateIso
            : null;
          const newTask: QuickAcademicTask = {
            id: `qtask_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: cleanTitle.slice(0, 180),
            courseName: 'Quick Capture',
            dueDateIso: combinedDueIso,
            hasDueTime: Boolean(item.dueDateIso && item.dueTime),
            notes: item.notes?.trim() || undefined,
            completed: false,
            createdAtIso: new Date().toISOString(),
          };
          createdTaskIds.push(newTask.id);
          setQuickTasks((prev) => {
            const next = [newTask, ...prev].slice(0, 80);
            writeLocalQuickTasks(next);
            return next;
          });
          void saveQuickTaskToFirestore(uid, newTask);
          savedCount++;
        } else if (item.module === 'focus') {
          focus.queueSession(
            {
              kind: 'custom',
              label: cleanTitle,
              courseOrTrack: 'Quick Capture',
            },
            item.durationMinutes || 25,
            false
          );
          focusChanged = true;
          savedCount++;
        } else if (item.module === 'gate') {
          if (item.gateTopicId) {
            const current = gateTopicProgressRef.current[item.gateTopicId];
            prevGateSnapshots.push({ topicId: item.gateTopicId, prev: current });
            const todayIso = getTodayIso();
            const updated: GateTopicProgress = {
              ...(current || {
                topicId: item.gateTopicId,
                status: 'studying',
                revisionStage: 1,
                completed: false,
              }),
              topicId: item.gateTopicId,
              status:
                current?.status && current.status !== 'todo' ? current.status : 'studying',
              revisionStage: Math.max(1, current?.revisionStage || 1),
              lastStudiedIso: todayIso,
              nextRevisionIso: item.dueDateIso || todayIso,
              notes: item.notes
                ? `${current?.notes ? `${current.notes}\n` : ''}${cleanTitle} — ${item.notes}`.slice(
                    0,
                    2000
                  )
                : current?.notes,
            };
            setGateTopicProgress((prev) => {
              const next = { ...prev, [item.gateTopicId!]: updated };
              writeLocalGateTopics(next);
              return next;
            });
            void saveGateTopicToFirestore(uid, updated);
          } else {
            const mistake: GateMistakeEntry = {
              id: `mistake_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              subject: 'GATE CS & DA',
              topic: cleanTitle.slice(0, 140),
              mistake: item.notes?.trim() || 'Captured via Universal Quick Capture for revision.',
              formulaOrFix: 'Review key concepts and solve 5 PYQs before marking resolved.',
              sourceTag: 'Quick Capture',
              createdAtIso: new Date().toISOString(),
            };
            createdMistakeIds.push(mistake.id);
            setGateMistakes((prev) => {
              const next = [mistake, ...prev];
              writeLocalGateMistakes(next);
              return next;
            });
            void saveGateMistakeToFirestore(uid, mistake);
          }
          savedCount++;
        } else if (item.module === 'opportunities') {
          const regEvent: RegisteredEvent = {
            id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: cleanTitle.slice(0, 180),
            organizer: 'Quick Capture',
            targetDateIso: item.dueDateIso || addDaysIso(new Date(), 7),
            category: 'hackathon',
            notes: item.notes?.trim() || 'Captured via Universal Quick Capture',
            isCustom: true,
          };
          createdEventIds.push(regEvent.id);
          setRegisteredEvents((prev) => {
            const next = [...prev, regEvent];
            writeLocalRegisteredEvents(next);
            return next;
          });
          void upsertRegisteredEventInFirestore(uid, regEvent);
          savedCount++;
        } else if (item.module === 'fitness') {
          const workout = buildWorkoutFromQuickCapture(item);
          createdWorkoutIds.push(workout.id);
          setWorkouts((prev) => {
            const next = [workout, ...prev].slice(0, 250);
            writeLocalWorkouts(next);
            return next;
          });
          void saveWorkoutToFirestore(uid, workout);
          savedCount++;
        } else if (item.module === 'finance') {
          const tx = buildTransactionFromQuickCapture(item);
          if (tx) {
            createdTransactionIds.push(tx.id);
            setTransactions((prev) => {
              const next = [tx, ...prev]
                .sort(
                  (a, b) =>
                    b.dateIso.localeCompare(a.dateIso) ||
                    b.createdAtIso.localeCompare(a.createdAtIso)
                )
                .slice(0, 600);
              writeLocalTransactions(next);
              return next;
            });
            void saveTransactionToFirestore(uid, tx);
            savedCount++;
          }
        } else if (item.module === 'goals') {
          const newGoal = buildGoalFromQuickCapture(item);
          createdGoalIds.push(newGoal.id);
          setGoals((prev) => {
            const next = [newGoal, ...prev].slice(0, 150);
            writeLocalGoals(next);
            return next;
          });
          void saveGoalToFirestore(uid, newGoal);
          savedCount++;
        } else if (item.module === 'chess') {
          const chessLog = buildChessLogFromQuickCapture(item, chessProfileRef.current?.username);
          createdChessGameIds.push(chessLog.id);
          setChessGames((prev) => {
            const next = [chessLog, ...prev]
              .sort((a, b) => b.playedAtIso.localeCompare(a.playedAtIso))
              .slice(0, 120);
            writeLocalChessGames(next);
            return next;
          });
          void saveChessGameToFirestore(uid, chessLog);
          savedCount++;
        } else if (item.module === 'library') {
          const { book, previousBook } = applyReadingQuickCapture(item, workingBooks);
          bookRollbackEntries.push({ bookId: book.id, previous: previousBook });
          workingBooks = previousBook
            ? workingBooks.map((b) => (b.id === book.id ? book : b))
            : [book, ...workingBooks];
          setBooks((prev) => {
            const exists = prev.some((b) => b.id === book.id);
            const next = exists ? prev.map((b) => (b.id === book.id ? book : b)) : [book, ...prev];
            const sorted = [...next]
              .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso))
              .slice(0, 300);
            writeLocalBooks(sorted);
            return sorted;
          });
          void saveBookToFirestore(uid, book);
          savedCount++;
        } else if (item.module === 'journal') {
          const entry = buildJournalEntryFromQuickCapture(item);
          createdJournalIds.push(entry.id);
          setJournalEntries((prev) => {
            const next = [entry, ...prev]
              .sort((a, b) =>
                b.dateIso !== a.dateIso
                  ? b.dateIso.localeCompare(a.dateIso)
                  : b.updatedAtIso.localeCompare(a.updatedAtIso)
              )
              .slice(0, 500);
            writeLocalJournalEntries(next);
            return next;
          });
          void saveJournalEntryToFirestore(uid, entry);
          savedCount++;
        }
      }

      const undoAction =
        savedCount > 0
          ? {
              label: 'Undo',
              onClick: () => {
                if (createdTaskIds.length > 0) {
                  setQuickTasks((prev) => {
                    const next = prev.filter((t) => !createdTaskIds.includes(t.id));
                    writeLocalQuickTasks(next);
                    return next;
                  });
                  for (const id of createdTaskIds) {
                    void deleteQuickTaskInFirestore(uid, id);
                  }
                }
                if (createdEventIds.length > 0) {
                  setRegisteredEvents((prev) => {
                    const next = prev.filter((e) => !createdEventIds.includes(e.id));
                    writeLocalRegisteredEvents(next);
                    return next;
                  });
                  for (const id of createdEventIds) {
                    void removeRegisteredEventInFirestore(uid, id);
                  }
                }
                if (createdMistakeIds.length > 0) {
                  setGateMistakes((prev) => {
                    const next = prev.filter((m) => !createdMistakeIds.includes(m.id));
                    writeLocalGateMistakes(next);
                    return next;
                  });
                  for (const id of createdMistakeIds) {
                    void deleteGateMistakeInFirestore(uid, id);
                  }
                }
                if (prevGateSnapshots.length > 0) {
                  setGateTopicProgress((prev) => {
                    const next = { ...prev };
                    for (const snap of prevGateSnapshots) {
                      if (snap.prev) {
                        next[snap.topicId] = snap.prev;
                        void saveGateTopicToFirestore(uid, snap.prev);
                      } else {
                        delete next[snap.topicId];
                      }
                    }
                    writeLocalGateTopics(next);
                    return next;
                  });
                }
                if (createdWorkoutIds.length > 0) {
                  setWorkouts((prev) => {
                    const next = prev.filter((w) => !createdWorkoutIds.includes(w.id));
                    writeLocalWorkouts(next);
                    return next;
                  });
                  for (const id of createdWorkoutIds) {
                    void deleteWorkoutInFirestore(uid, id);
                  }
                }
                if (createdTransactionIds.length > 0) {
                  setTransactions((prev) => {
                    const next = prev.filter((t) => !createdTransactionIds.includes(t.id));
                    writeLocalTransactions(next);
                    return next;
                  });
                  for (const id of createdTransactionIds) {
                    void deleteTransactionInFirestore(uid, id);
                  }
                }
                if (createdGoalIds.length > 0) {
                  setGoals((prev) => {
                    const next = prev.filter((g) => !createdGoalIds.includes(g.id));
                    writeLocalGoals(next);
                    return next;
                  });
                  for (const id of createdGoalIds) {
                    void deleteGoalInFirestore(uid, id);
                  }
                }
                if (createdChessGameIds.length > 0) {
                  setChessGames((prev) => {
                    const next = prev.filter((g) => !createdChessGameIds.includes(g.id));
                    writeLocalChessGames(next);
                    return next;
                  });
                  for (const id of createdChessGameIds) {
                    void deleteChessGameInFirestore(uid, id);
                  }
                }
                if (bookRollbackEntries.length > 0) {
                  setBooks((prev) => {
                    let next = [...prev];
                    for (const rb of [...bookRollbackEntries].reverse()) {
                      if (rb.previous) {
                        next = next.map((b) => (b.id === rb.bookId ? rb.previous! : b));
                        void saveBookToFirestore(uid, rb.previous);
                      } else {
                        next = next.filter((b) => b.id !== rb.bookId);
                        void deleteBookInFirestore(uid, rb.bookId);
                      }
                    }
                    writeLocalBooks(next);
                    return next;
                  });
                }
                if (createdJournalIds.length > 0) {
                  setJournalEntries((prev) => {
                    const next = prev.filter((e) => !createdJournalIds.includes(e.id));
                    writeLocalJournalEntries(next);
                    return next;
                  });
                  for (const id of createdJournalIds) {
                    void deleteJournalEntryInFirestore(uid, id);
                  }
                }
                if (focusChanged) {
                  focus.restoreSnapshot(prevFocusSnapshot);
                }
                showToast('Quick Capture undone', 'All items from that capture were reverted.');
              },
            }
          : undefined;

      const summaryParts: string[] = [];
      if (savedCount > 0) summaryParts.push(`${savedCount} saved`);
      if (upcomingQueuedCount > 0) {
        summaryParts.push(`${upcomingQueuedCount} noted`);
      }

      showToast(
        savedCount > 0 ? 'Quick Capture saved, Boss' : 'Nothing saved — add missing details',
        summaryParts.join(' · '),
        undoAction
      );
    },
    [focus, showToast]
  );

  const handleUpdateHeliosPrefs = useCallback((next: HeliosCommandPreferences) => {
    const uid = userRef.current?.uid;
    setHeliosPrefs(next);
    void saveHeliosPrefsToFirestore(uid, next);
  }, []);

  // ---------- PHASE 3: FITNESS & WORKOUTS HANDLERS ----------

  const handleSaveWorkout = useCallback(
    (workout: WorkoutRecord, saveAsTemplateName?: string) => {
      const uid = userRef.current?.uid;
      let isUpdate = false;
      setWorkouts((prev) => {
        isUpdate = prev.some((w) => w.id === workout.id);
        const next = isUpdate
          ? prev.map((w) => (w.id === workout.id ? workout : w))
          : [workout, ...prev];
        const sorted = [...next]
          .sort(
            (a, b) =>
              b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
          )
          .slice(0, 250);
        writeLocalWorkouts(sorted);
        return sorted;
      });
      void saveWorkoutToFirestore(uid, workout);

      if (saveAsTemplateName?.trim()) {
        const tpl: WorkoutTemplate = {
          id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: saveAsTemplateName.trim().slice(0, 120),
          primaryFormat: workout.primaryFormat,
          defaultDurationMinutes: workout.durationMinutes,
          exercises: workout.exercises,
          isBuiltIn: false,
        };
        setWorkoutTemplates((prev) => {
          const next = [tpl, ...prev].slice(0, 40);
          writeLocalWorkoutTemplates(next);
          return next;
        });
        void saveWorkoutTemplateToFirestore(uid, tpl);
      }

      showToast(
        isUpdate ? 'Workout updated' : 'Workout logged',
        `${workout.title} · ${workout.durationMinutes}m`
      );
    },
    [showToast]
  );

  const handleDeleteWorkout = useCallback(
    (id: string) => {
      const uid = userRef.current?.uid;
      setWorkouts((prev) => {
        const next = prev.filter((w) => w.id !== id);
        writeLocalWorkouts(next);
        return next;
      });
      void deleteWorkoutInFirestore(uid, id);
      showToast('Workout removed', 'Analytics and personal records recalculated.');
    },
    [showToast]
  );

  const handleDeleteWorkoutTemplate = useCallback(
    (id: string) => {
      const uid = userRef.current?.uid;
      setWorkoutTemplates((prev) => {
        const next = prev.filter((t) => t.id !== id);
        writeLocalWorkoutTemplates(next);
        return next;
      });
      void deleteWorkoutTemplateInFirestore(uid, id);
      showToast('Template deleted');
    },
    [showToast]
  );

  const handleAddCustomExercise = useCallback(
    (ex: CustomExerciseDef) => {
      setCustomExercises((prev) => {
        const next = [ex, ...prev].slice(0, 60);
        writeLocalCustomExercises(next);
        return next;
      });
      showToast('Custom exercise added', ex.name);
    },
    [showToast]
  );

  const handleDeleteCustomExercise = useCallback((id: string) => {
    setCustomExercises((prev) => {
      const next = prev.filter((ex) => ex.id !== id);
      writeLocalCustomExercises(next);
      return next;
    });
  }, []);

  const handleSaveBodyMeasurement = useCallback(
    (entry: BodyMeasurementEntry) => {
      const uid = userRef.current?.uid;
      setBodyMeasurements((prev) => {
        const next = [entry, ...prev]
          .sort(
            (a, b) =>
              b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
          )
          .slice(0, 120);
        writeLocalBodyMeasurements(next);
        return next;
      });
      void saveBodyMeasurementToFirestore(uid, entry);
      showToast('Measurement saved', `${entry.weightKg} kg · ${entry.dateIso}`);
    },
    [showToast]
  );

  const handleDeleteBodyMeasurement = useCallback((id: string) => {
    const uid = userRef.current?.uid;
    setBodyMeasurements((prev) => {
      const next = prev.filter((m) => m.id !== id);
      writeLocalBodyMeasurements(next);
      return next;
    });
    void deleteBodyMeasurementInFirestore(uid, id);
  }, []);

  const handleEnableFitnessAi = useCallback(() => {
    const current = heliosPrefsRef.current;
    const next: HeliosCommandPreferences = {
      ...current,
      modules: {
        ...current.modules,
        fitness: {
          ...current.modules.fitness,
          allowAiAccess: true,
        },
      },
      updatedAtIso: new Date().toISOString(),
    };
    handleUpdateHeliosPrefs(next);
    showToast(
      'Fitness AI insights enabled',
      'You can revoke Fitness AI sharing anytime in AI & Priorities.'
    );
  }, [handleUpdateHeliosPrefs, showToast]);

  // ---------- PHASE 4: PERSONAL FINANCE HANDLERS ----------

  const handleSaveTransaction = useCallback(
    (tx: FinanceTransaction) => {
      const uid = userRef.current?.uid;
      let isUpdate = false;
      setTransactions((prev) => {
        isUpdate = prev.some((t) => t.id === tx.id);
        const next = isUpdate ? prev.map((t) => (t.id === tx.id ? tx : t)) : [tx, ...prev];
        const sorted = [...next]
          .sort(
            (a, b) =>
              b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
          )
          .slice(0, 600);
        writeLocalTransactions(sorted);
        return sorted;
      });
      void saveTransactionToFirestore(uid, tx);
      showToast(
        isUpdate ? 'Transaction updated' : tx.type === 'income' ? 'Income logged' : 'Expense logged',
        `${formatCurrency(tx.amount, financeBudgetsRef.current.currencySymbol)} · ${tx.category}`
      );
    },
    [showToast]
  );

  const handleDeleteTransaction = useCallback(
    (id: string) => {
      const uid = userRef.current?.uid;
      setTransactions((prev) => {
        const next = prev.filter((t) => t.id !== id);
        writeLocalTransactions(next);
        return next;
      });
      void deleteTransactionInFirestore(uid, id);
      showToast('Transaction deleted', 'Balances and budgets recalculated.');
    },
    [showToast]
  );

  const handleImportTransactions = useCallback(
    (items: FinanceTransaction[]) => {
      if (items.length === 0) return;
      const uid = userRef.current?.uid;
      setTransactions((prev) => {
        const merged = [...items, ...prev]
          .sort(
            (a, b) =>
              b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
          )
          .slice(0, 600);
        writeLocalTransactions(merged);
        return merged;
      });
      for (const tx of items) {
        void saveTransactionToFirestore(uid, tx);
      }
      showToast(
        `Imported ${items.length} transaction${items.length === 1 ? '' : 's'}`,
        'Analytics and budget progress updated.'
      );
    },
    [showToast]
  );

  const handleSaveFinanceBudgets = useCallback(
    (next: FinanceBudgetConfig) => {
      const uid = userRef.current?.uid;
      setFinanceBudgets(next);
      void saveFinanceBudgetsToFirestore(uid, next);
      showToast('Finance budgets saved', `Caution threshold set to ${next.warningThresholdPct}%.`);
    },
    [showToast]
  );

  const handleEnableFinanceAi = useCallback(() => {
    const current = heliosPrefsRef.current;
    const next: HeliosCommandPreferences = {
      ...current,
      modules: {
        ...current.modules,
        finance: {
          ...current.modules.finance,
          allowAiAccess: true,
        },
      },
      updatedAtIso: new Date().toISOString(),
    };
    handleUpdateHeliosPrefs(next);
    showToast(
      'Finance AI summary enabled',
      'Only summarized monthly totals are shared; revoke anytime in AI & Priorities.'
    );
  }, [handleUpdateHeliosPrefs, showToast]);

  // ---------- PHASE 5: UNIFIED GOALS & CLOSED-LOOP AI ACTION EXECUTION ----------

  const handleSaveGoal = useCallback(
    (goal: GoalRecord) => {
      const uid = userRef.current?.uid;
      let isUpdate = false;
      setGoals((prev) => {
        isUpdate = prev.some((g) => g.id === goal.id);
        const next = isUpdate ? prev.map((g) => (g.id === goal.id ? goal : g)) : [goal, ...prev];
        const sorted = [...next]
          .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso))
          .slice(0, 150);
        writeLocalGoals(sorted);
        return sorted;
      });
      void saveGoalToFirestore(uid, goal);
      showToast(isUpdate ? 'Goal updated' : 'Goal created', goal.title);
    },
    [showToast]
  );

  const handleDeleteGoal = useCallback(
    (goalId: string) => {
      const uid = userRef.current?.uid;
      setGoals((prev) => {
        const next = prev.filter((g) => g.id !== goalId);
        writeLocalGoals(next);
        return next;
      });
      void deleteGoalInFirestore(uid, goalId);
      showToast('Goal deleted');
    },
    [showToast]
  );

  const handleExecuteProposedAction = useCallback(
    (action: ProposedAction) => {
      const uid = userRef.current?.uid;

      if (action.kind === 'create_goal') {
        const nowIso = new Date().toISOString();
        const newGoal: GoalRecord = {
          id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: action.title.trim().slice(0, 160),
          domain: action.domain || 'personal',
          status: 'active',
          cadence: action.cadence || (action.dateIso ? 'deadline' : 'ongoing'),
          trackingMode: action.autoMetric
            ? 'auto_linked'
            : (action.targetValue || 1) > 1
            ? 'manual_count'
            : 'milestones',
          autoMetric: action.autoMetric,
          targetValue: Math.max(1, Number(action.targetValue || 1)),
          currentValue: 0,
          unit: (action.unit || 'steps').slice(0, 32),
          targetDateIso: action.dateIso,
          milestones: [],
          notes: action.notes || action.reason,
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };
        handleSaveGoal(newGoal);
        return;
      }

      if (action.kind === 'queue_focus_session') {
        const mins = Math.max(10, Math.min(180, Number(action.durationMinutes || 45)));
        focus.queueSession(
          {
            kind: 'custom',
            label: action.title,
            courseOrTrack: 'AI Command Proposal',
          },
          mins,
          false
        );
        showToast(`Focus sprint queued (${mins}m)`, action.title, {
          label: 'Open Timer',
          onClick: () => setActiveNav('overview'),
        });
        return;
      }

      if (action.kind === 'create_academic_task') {
        const newTask: QuickAcademicTask = {
          id: `qtask_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: action.title.trim().slice(0, 180),
          courseName: 'Helios Command',
          dueDateIso: action.dateIso || null,
          hasDueTime: false,
          notes: action.notes || action.reason,
          completed: false,
          createdAtIso: new Date().toISOString(),
        };
        setQuickTasks((prev) => {
          const next = [newTask, ...prev].slice(0, 80);
          writeLocalQuickTasks(next);
          return next;
        });
        void saveQuickTaskToFirestore(uid, newTask);
        showToast('Study task saved', newTask.title);
        return;
      }

      if (action.kind === 'schedule_calendar_block') {
        const startDate = action.dateIso || addDaysIso(new Date(), 1);
        const startTime = action.startTime || '18:00';
        const durMins = Math.max(15, Math.min(180, Number(action.durationMinutes || 60)));
        const [hh, mm] = startTime.split(':').map((v) => parseInt(v, 10));
        const totalEnd = (isNaN(hh) ? 18 : hh) * 60 + (isNaN(mm) ? 0 : mm) + durMins;
        const endHour = Math.min(23, Math.floor(totalEnd / 60));
        const endMin = totalEnd >= 24 * 60 ? 59 : totalEnd % 60;
        const endTime = `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`;

        const draft: CalendarDraft = {
          sourceId: `cmd_${action.id}`,
          sourceLabel: 'Helios AI Command',
          title: action.title,
          startDate,
          startTime,
          endDate: startDate,
          endTime,
          isAllDay: false,
          description: `${action.reason}${action.notes ? `\n\n${action.notes}` : ''}`,
          reminderMinutes: 15,
        };
        setPendingCalendarMutation({ mode: 'create', draft });
      }
    },
    [focus, handleSaveGoal, showToast]
  );

  // ---------- PHASE 6: CHESS INTELLIGENCE HANDLERS ----------

  const handleSaveChessProfile = useCallback(
    (profile: ChessProfileConfig) => {
      const uid = userRef.current?.uid;
      setChessProfile(profile);
      void saveChessProfileToFirestore(uid, profile);
      showToast('Chess.com profile synced', `@${profile.username}`);
    },
    [showToast]
  );

  const handleMergeChessGames = useCallback(
    (incomingGames: ChessGameRecord[]) => {
      if (incomingGames.length === 0) return;
      const uid = userRef.current?.uid;
      setChessGames((prev) => {
        const map = new Map<string, ChessGameRecord>();
        for (const g of prev) map.set(g.id, g);
        for (const incoming of incomingGames) {
          const existing = map.get(incoming.id);
          // Preserve existing deterministic analysis if the same game is re-synced
          map.set(
            incoming.id,
            existing?.analysisSummary
              ? { ...incoming, analysisSummary: existing.analysisSummary }
              : incoming
          );
        }
        const merged = Array.from(map.values())
          .sort((a, b) => b.playedAtIso.localeCompare(a.playedAtIso))
          .slice(0, 120);
        writeLocalChessGames(merged);
        return merged;
      });
      for (const game of incomingGames) {
        void saveChessGameToFirestore(uid, game);
      }
      showToast(
        `Saved ${incomingGames.length} chess ${incomingGames.length === 1 ? 'game' : 'games'}`,
        'Ratings, opening stats, and replay library updated.'
      );
    },
    [showToast]
  );

  const handleUpdateChessGame = useCallback((game: ChessGameRecord) => {
    const uid = userRef.current?.uid;
    setChessGames((prev) => {
      const next = prev.map((g) => (g.id === game.id ? game : g));
      writeLocalChessGames(next);
      return next;
    });
    void saveChessGameToFirestore(uid, game);
  }, []);

  const handleDeleteChessGame = useCallback(
    (gameId: string) => {
      const uid = userRef.current?.uid;
      setChessGames((prev) => {
        const next = prev.filter((g) => g.id !== gameId);
        writeLocalChessGames(next);
        return next;
      });
      void deleteChessGameInFirestore(uid, gameId);
      showToast('Chess game removed', 'Opening intelligence recalculated.');
    },
    [showToast]
  );

  // ---------- PHASE 7: READING LIBRARY & PRIVATE JOURNAL HANDLERS ----------

  const handleSaveBook = useCallback(
    (book: BookRecord) => {
      const uid = userRef.current?.uid;
      setBooks((prev) => {
        const exists = prev.some((b) => b.id === book.id);
        const next = exists ? prev.map((b) => (b.id === book.id ? book : b)) : [book, ...prev];
        const sorted = [...next]
          .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso))
          .slice(0, 300);
        writeLocalBooks(sorted);
        return sorted;
      });
      void saveBookToFirestore(uid, book);
    },
    []
  );

  const handleDeleteBook = useCallback(
    (bookId: string) => {
      const uid = userRef.current?.uid;
      setBooks((prev) => {
        const next = prev.filter((b) => b.id !== bookId);
        writeLocalBooks(next);
        return next;
      });
      void deleteBookInFirestore(uid, bookId);
      showToast('Book removed from library');
    },
    [showToast]
  );

  const handleSaveJournalEntry = useCallback(async (entry: JournalEntryRecord) => {
    const uid = userRef.current?.uid;
    setJournalEntries((prev) => {
      const exists = prev.some((e) => e.id === entry.id);
      const next = exists ? prev.map((e) => (e.id === entry.id ? entry : e)) : [entry, ...prev];
      const sorted = [...next]
        .sort((a, b) =>
          b.dateIso !== a.dateIso
            ? b.dateIso.localeCompare(a.dateIso)
            : b.updatedAtIso.localeCompare(a.updatedAtIso)
        )
        .slice(0, 500);
      writeLocalJournalEntries(sorted);
      return sorted;
    });
    await saveJournalEntryToFirestore(uid, entry);
  }, []);

  const handleDeleteJournalEntry = useCallback(
    (entryId: string) => {
      const uid = userRef.current?.uid;
      setJournalEntries((prev) => {
        const next = prev.filter((e) => e.id !== entryId);
        writeLocalJournalEntries(next);
        return next;
      });
      void deleteJournalEntryInFirestore(uid, entryId);
      showToast('Journal entry deleted');
    },
    [showToast]
  );

  const handleEnableJournalAi = useCallback(() => {
    const next: HeliosCommandPreferences = {
      ...heliosPrefsRef.current,
      modules: {
        ...heliosPrefsRef.current.modules,
        journal: {
          ...heliosPrefsRef.current.modules.journal,
          allowAiAccess: true,
        },
      },
      updatedAtIso: new Date().toISOString(),
    };
    handleUpdateHeliosPrefs(next);
    showToast(
      'Opt-in Journal reflection enabled',
      'Entries are still never sent automatically — trigger reflection manually when you choose.'
    );
  }, [handleUpdateHeliosPrefs, showToast]);

  // ---------- LOADING GATE (PREVENTS SIGN-IN FLASH ON RELOAD) ----------

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center kairo-hud-backdrop text-slate-900 dark:text-slate-100 px-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <KairoCoreEmblem size="lg" active />
          <div className="space-y-1">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Helios
            </h1>
            <p className="text-xs font-mono text-slate-500 dark:text-cyan-300/80">
              Restoring your command deck session, Boss...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!user && !isDemoMode) {
    return (
      <SignInView
        onSignIn={handleLogin}
        onEnterDemo={handleEnterDemo}
        isSigningIn={isSigningIn}
        error={authError}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />
    );
  }

  const activeIdentity = isDemoMode
    ? DEMO_USER_IDENTITY
    : {
        uid: user!.uid,
        displayName: user!.displayName || 'Commander',
        email: user!.email || '',
        photoURL: user!.photoURL,
      };

  const pendingCount = assignments.filter((a) => !isAssignmentDone(a)).length;
  const detectedDatesCount =
    emails.filter((e) => Boolean(emailAnalyses[e.id]?.hasEvent)).length +
    linkedinOpportunities.length;
  const activeTitle = NAV_ITEMS.find((n) => n.id === activeNav)?.label || 'Overview';

  const getNavCount = (id: NavSection): number | null => {
    if (id === 'assignments') return pendingCount;
    if (id === 'inbox') return detectedDatesCount;
    if (id === 'opportunities') return combinedOpportunities.length;
    if (id === 'gate') return dueGateRevisionsCount;
    if (id === 'goals') return goals.filter((g) => g.status === 'active').length;
    if (id === 'chess' && chessGames.length > 0) return chessGames.length;
    if (id === 'library') {
      const readingCount = books.filter((b) => b.status === 'reading').length;
      return readingCount > 0 ? readingCount : null;
    }
    if (id === 'calendar') return calendarEvents.length;
    return null;
  };

  return (
    <div className="min-h-screen flex kairo-hud-backdrop text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-62 lg:fixed lg:inset-y-0 border-r border-slate-200/90 dark:border-sky-400/14 bg-white/95 dark:bg-[#0E1626]/95 backdrop-blur-md">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200/80 dark:border-cyan-400/15">
          <KairoCoreEmblem size="sm" active={isSyncing} />
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Helios
          </span>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 px-3 py-5 space-y-5 overflow-y-auto">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {group.heading}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                const count = getNavCount(item.id);

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveNav(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-sky-50 dark:bg-cyan-400/12 text-sky-700 dark:text-cyan-200 ring-1 ring-inset ring-sky-200/80 dark:ring-cyan-400/25'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-cyan-400/5 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-sky-600 dark:text-cyan-300' : ''
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {count !== null && count > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          item.id === 'gate'
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : active
                            ? 'text-sky-700 dark:text-cyan-300'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200/80 dark:border-cyan-400/15 space-y-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeIdentity.photoURL ? (
              <img
                src={activeIdentity.photoURL}
                alt={activeIdentity.displayName || 'Boss avatar'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 dark:border-cyan-400/30"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-sky-600 dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center shrink-0">
                {isDemoMode ? 'D' : 'B'}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {isDemoMode
                  ? `${activeIdentity.displayName} (Demo)`
                  : `Boss · ${activeIdentity.displayName.split(' ')[0] || 'Commander'}`}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {activeIdentity.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setControlsDrawerTab('controls');
              setControlsDrawerOpen(true);
            }}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200/90 dark:border-sky-400/18 bg-slate-50/80 dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-sky-400/60 dark:hover:border-sky-400/45 transition-colors"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Settings &amp; Privacy</span>
            </span>
            {restrictedLiveModulesCount > 0 && (
              <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                {restrictedLiveModulesCount} scoped
              </span>
            )}
          </button>

          <PWAInstallButton />

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded-lg transition-colors whitespace-nowrap"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isDemoMode ? 'Exit Demo' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0E1626] border-r border-slate-200 dark:border-sky-400/18 flex flex-col z-10"
            >
              <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-cyan-400/15">
                <div className="flex items-center gap-2">
                  <KairoCoreEmblem size="sm" active={isSyncing} />
                  <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Helios
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
                {NAV_GROUPS.map((group) => (
                  <div key={group.heading} className="space-y-1">
                    <p className="px-3 pb-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {group.heading}
                    </p>
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = activeNav === item.id;
                      const count = getNavCount(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveNav(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                            active
                              ? 'bg-sky-50 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-200'
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{item.label}</span>
                          </span>
                          {count !== null && count > 0 && (
                            <span
                              className={`text-xs font-mono tabular-nums ${
                                item.id === 'gate'
                                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </nav>
              <div className="p-4 border-t border-slate-200 dark:border-sky-400/15 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setControlsDrawerTab('controls');
                    setControlsDrawerOpen(true);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/18 bg-slate-50 dark:bg-[#10192B] text-slate-700 dark:text-slate-200"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Settings &amp; Privacy</span>
                  </span>
                  {restrictedLiveModulesCount > 0 && (
                    <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400">
                      {restrictedLiveModulesCount} scoped
                    </span>
                  )}
                </button>
                <PWAInstallButton />
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setIsDark((d) => !d)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                    <span>{isDark ? 'Light' : 'Dark'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isDemoMode ? 'Exit Demo' : 'Sign Out'}</span>
                  </button>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-62 flex flex-col min-w-0">
        {/* Isolated Demo Sandbox Banner */}
        {isDemoMode && (
          <div className="bg-amber-50 dark:bg-amber-500/12 border-b border-amber-300/60 dark:border-amber-400/25 px-4 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 min-w-0">
              <span className="font-semibold whitespace-nowrap">Demo Sandbox Active</span>
              <span className="hidden sm:inline text-amber-800/80 dark:text-amber-200/80 truncate">
                · Pre-loaded B.Tech student workspace · Isolated from real accounts
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-400/50 dark:border-amber-400/35 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-500/20 font-medium transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleExitDemo}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-semibold transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3 h-3" />
                <span>Exit Demo</span>
              </button>
            </div>
          </div>
        )}

        {/* Contextual Top Bar */}
        <header className="pwa-safe-top sticky top-0 z-30 min-h-14 lg:min-h-16 border-b border-slate-200/80 dark:border-sky-400/14 bg-white/90 dark:bg-[#0B111E]/90 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between gap-2 sm:gap-4 relative">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-cyan-300/60 hidden sm:inline whitespace-nowrap">
                Helios
              </span>
              <span className="text-slate-300 dark:text-cyan-400/30 hidden sm:inline">/</span>
              <span className="font-medium text-slate-900 dark:text-white truncate">
                {activeTitle}
              </span>
              {lastSyncedAt && !isDemoMode && (
                <span className="hidden md:inline text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 ml-2 whitespace-nowrap">
                  · Synced{' '}
                  {lastSyncedAt.toLocaleTimeString(undefined, {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="lg:hidden">
              <PWAInstallButton compact iconOnlyOnXs />
            </div>

            <SyncStatusBadge
              uid={isDemoMode ? null : activeIdentity.uid}
              isDemoMode={isDemoMode}
              onOpenDataSettings={() => {
                setControlsDrawerTab('data');
                setControlsDrawerOpen(true);
              }}
            />

            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              aria-label="Open Universal Quick Capture (Cmd/Ctrl + K)"
              className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 bg-slate-50/90 dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-sky-500 dark:hover:border-sky-400/50 transition-colors whitespace-nowrap shrink-0"
            >
              <Command className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span className="hidden sm:inline">Quick Capture</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono rounded border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-400">
                ⌘K
              </kbd>
            </button>

            {isDemoMode ? (
              <button
                type="button"
                onClick={() => {
                  setControlsDrawerTab('controls');
                  setControlsDrawerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">AI &amp; Privacy</span>
              </button>
            ) : workspaceTokenExpired ? (
              <button
                type="button"
                onClick={() => void handleReconnectGoogleSync()}
                disabled={isReconnectingSync}
                className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {isReconnectingSync ? 'Reconnecting...' : 'Reconnect Google Sync'}
                </span>
                <span className="sm:hidden">Reconnect</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void syncWorkspace(undefined, false)}
                disabled={isSyncing}
                className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">
                  {isSyncing ? 'Syncing...' : 'Sync Workspace'}
                </span>
                <span className="sm:hidden">{isSyncing ? 'Sync...' : 'Sync'}</span>
              </button>
            )}
          </div>
          <div className="hud-accent-line absolute inset-x-0 bottom-0 h-px pointer-events-none opacity-60 dark:opacity-100" />
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {/* Non-blocking Google Workspace OAuth reconnect strip (never logs user out of Kairo!) */}
          {workspaceTokenExpired && !isDemoMode && (
            <div className="mb-6 p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-800 dark:text-amber-200">
              <div className="min-w-0">
                <p className="font-semibold">
                  You’re still signed in, Boss — Google Classroom / Gmail token expired.
                </p>
                <p className="text-xs opacity-90 mt-0.5">
                  Your GATE Hub, Registered Countdowns, Opportunities Radar, and cached Classroom
                  data remain live. Reconnect when you want fresh Classroom/Gmail/Calendar data.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleReconnectGoogleSync()}
                disabled={isReconnectingSync}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{isReconnectingSync ? 'Reconnecting...' : 'Reconnect Google Sync'}</span>
              </button>
            </div>
          )}

          {syncError && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300"
            >
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => void syncWorkspace(undefined, false)}
                className="text-xs font-semibold underline self-start sm:self-auto whitespace-nowrap"
              >
                Retry Sync
              </button>
            </div>
          )}

          {activeNav === 'overview' && (
            <OverviewView
              assignments={assignments}
              quickTasks={quickTasks}
              emails={emails}
              emailAnalyses={emailAnalyses}
              calendarEvents={calendarEvents}
              opportunities={combinedOpportunities}
              registeredEvents={registeredEvents}
              gateTopicProgress={gateTopicProgress}
              trackedOpportunityIds={trackedOppIds}
              syncedSourceIds={syncedSourceIds}
              briefing={briefing}
              briefingAudit={briefingContext.audit}
              briefingHasApprovedData={briefingContext.hasAnyApprovedData}
              isLoadingBriefing={isLoadingBriefing}
              briefingError={briefingError}
              isLoadingWorkspace={isSyncing && assignments.length === 0}
              focus={focus}
              onRefreshBriefing={() =>
                void runDailyBriefing(assignments, emails, emailAnalyses, calendarEvents, true)
              }
              onOpenControls={() => setControlsDrawerOpen(true)}
              onNavigate={setActiveNav}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
              onPlanStudyBlock={setPendingStudyProposal}
              onToggleQuickTask={handleToggleQuickTask}
              onDeleteQuickTask={handleDeleteQuickTask}
              onAddCustomRegisteredEvent={handleAddCustomRegisteredEvent}
              onRemoveRegisteredEvent={handleRemoveRegisteredEvent}
              onMarkGateTopicRevised={handleMarkGateTopicRevised}
            />
          )}

          {activeNav === 'insights' && (
            <InsightsHub
              assignments={assignments}
              quickTasks={quickTasks}
              emails={emails}
              emailAnalyses={emailAnalyses}
              calendarEvents={calendarEvents}
              gateTopicProgress={gateTopicProgress}
              registeredEvents={registeredEvents}
              focusSessions={focusSessions}
              workouts={workouts}
              transactions={transactions}
              financeBudgets={financeBudgets}
              goals={goals}
              chessGames={chessGames}
              chessProfile={chessProfile}
              books={books}
              heliosPrefs={heliosPrefs}
              onExecuteProposedAction={handleExecuteProposedAction}
              onOpenControls={() => setControlsDrawerOpen(true)}
            />
          )}

          {activeNav === 'assignments' && (
            <AssignmentsView
              courses={courses}
              assignments={assignments}
              calendarEvents={calendarEvents}
              quickTasks={quickTasks}
              syncedSourceIds={syncedSourceIds}
              summaries={assignmentSummaries}
              summarizingIds={summarizingIds}
              summaryErrors={summaryErrors}
              isLoading={isSyncing && assignments.length === 0}
              soundEnabled={notifPrefs.soundEnabled}
              onSummarizeAssignment={handleSummarizeAssignment}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
              onPlanStudyBlock={setPendingStudyProposal}
              onToggleQuickTask={handleToggleQuickTask}
              onDeleteQuickTask={handleDeleteQuickTask}
              onRefresh={() => void syncWorkspace(undefined, false)}
            />
          )}

          {activeNav === 'inbox' && (
            <InboxDigestView
              emails={emails}
              linkedinEmails={linkedinEmails}
              linkedinOpportunities={linkedinOpportunities}
              analyses={emailAnalyses}
              syncedSourceIds={syncedSourceIds}
              isLoadingEmails={isSyncing && emails.length === 0 && linkedinEmails.length === 0}
              isAnalyzingEmails={isAnalyzingEmails}
              isExtractingLinkedIn={isExtractingLinkedIn}
              analysisError={analysisError}
              linkedinError={linkedinError}
              onAnalyzeEmails={() => void runEmailAnalysis(emails, true)}
              onExtractLinkedIn={() => void runLinkedInExtraction(linkedinEmails, true)}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
              onRefresh={() => void syncWorkspace(undefined, false)}
            />
          )}

          {activeNav === 'opportunities' && (
            <OpportunitiesView
              profile={studentProfile}
              opportunities={combinedOpportunities}
              groundingSources={groundingSources}
              registeredEvents={registeredEvents}
              trackedIds={trackedOppIds}
              syncedSourceIds={syncedSourceIds}
              isLoading={isLoadingOpportunities}
              isExtractingPaste={isExtractingPaste}
              error={opportunitiesError}
              lastFetchedIso={oppsFetchedAtIso}
              soundEnabled={notifPrefs.soundEnabled}
              onUpdateProfile={handleUpdateStudentProfile}
              onRefreshOpportunities={(track) =>
                void loadPublicOpportunities(studentProfile, track || 'all', true, false)
              }
              onQuickPasteExtract={handleQuickPasteExtract}
              onToggleTrack={handleToggleTrackOpportunity}
              onToggleRegistered={handleToggleRegistered}
              onAddCustomRegisteredEvent={handleAddCustomRegisteredEvent}
              onRemoveRegisteredEvent={handleRemoveRegisteredEvent}
              onSendOpportunityAlert={(opp) => void handleSendOpportunityAlert(opp)}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
            />
          )}

          {activeNav === 'gate' && (
            <GatePrepView
              topicProgress={gateTopicProgress}
              mistakes={gateMistakes}
              dailyDrill={gateDailyDrill}
              isLoadingDrill={isLoadingGateDrill}
              drillError={gateDrillError}
              onUpdateTopicStatus={handleUpdateGateTopicStatus}
              onToggleTopicCompleted={handleToggleGateTopicCompleted}
              onToggleSubtopic={handleToggleGateSubtopic}
              onSetAllSubtopics={handleSetAllGateSubtopics}
              onUpdateTopicNotes={handleUpdateGateTopicNotes}
              onMarkTopicRevised={handleMarkGateTopicRevised}
              onLoadDailyDrill={(force) => void handleLoadGateDailyDrill(Boolean(force))}
              onAddMistake={handleAddGateMistake}
              onDeleteMistake={handleDeleteGateMistake}
            />
          )}

          {activeNav === 'goals' && (
            <GoalsModule
              goals={goals}
              records={{
                assignments,
                quickTasks,
                gateTopicProgress,
                focusSessions,
                workouts,
                transactions,
                financeBudgets,
                registeredEvents,
                chessGames,
                chessProfile,
                books,
              }}
              moduleControl={heliosPrefs.modules.goals}
              onSaveGoal={handleSaveGoal}
              onDeleteGoal={handleDeleteGoal}
              onOpenControls={() => setControlsDrawerOpen(true)}
            />
          )}

          {activeNav === 'fitness' && (
            <FitnessModule
              workouts={workouts}
              customTemplates={workoutTemplates}
              customExercises={customExercises}
              measurements={bodyMeasurements}
              moduleControl={heliosPrefs.modules.fitness}
              onSaveWorkout={handleSaveWorkout}
              onDeleteWorkout={handleDeleteWorkout}
              onDeleteTemplate={handleDeleteWorkoutTemplate}
              onAddCustomExercise={handleAddCustomExercise}
              onDeleteCustomExercise={handleDeleteCustomExercise}
              onSaveMeasurement={handleSaveBodyMeasurement}
              onDeleteMeasurement={handleDeleteBodyMeasurement}
              onOpenControls={() => setControlsDrawerOpen(true)}
              onEnableFitnessAi={handleEnableFitnessAi}
            />
          )}

          {activeNav === 'finance' && (
            <FinanceModule
              transactions={transactions}
              budgetConfig={financeBudgets}
              moduleControl={heliosPrefs.modules.finance}
              onSaveTransaction={handleSaveTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onImportTransactions={handleImportTransactions}
              onSaveBudgetConfig={handleSaveFinanceBudgets}
              onOpenControls={() => setControlsDrawerOpen(true)}
              onEnableFinanceAi={handleEnableFinanceAi}
            />
          )}

          {activeNav === 'chess' && (
            <ChessModule
              profile={chessProfile}
              games={chessGames}
              isModulePaused={heliosPrefs.modules.chess.status === 'paused'}
              isAiAllowed={heliosPrefs.modules.chess.allowAiAccess}
              onSaveProfile={handleSaveChessProfile}
              onMergeGames={handleMergeChessGames}
              onUpdateGame={handleUpdateChessGame}
              onDeleteGame={handleDeleteChessGame}
              onOpenSettings={() => setControlsDrawerOpen(true)}
            />
          )}

          {activeNav === 'library' && (
            <LibraryModule
              books={books}
              readingGoals={goals.filter((g) => g.domain === 'reading')}
              isPaused={heliosPrefs.modules.reading.status === 'paused'}
              onSaveBook={handleSaveBook}
              onDeleteBook={handleDeleteBook}
              onOpenGoals={() => setActiveNav('goals')}
              onOpenControls={() => setControlsDrawerOpen(true)}
            />
          )}

          {activeNav === 'journal' && (
            <JournalModule
              entries={journalEntries}
              isPaused={heliosPrefs.modules.journal.status === 'paused'}
              isAiAllowed={heliosPrefs.modules.journal.allowAiAccess}
              isCloudSignedIn={Boolean(user?.emailVerified)}
              onSaveEntry={handleSaveJournalEntry}
              onDeleteEntry={handleDeleteJournalEntry}
              onEnableAiAccess={handleEnableJournalAi}
              onOpenControls={() => setControlsDrawerOpen(true)}
            />
          )}

          {activeNav === 'calendar' && (
            <CalendarView
              events={calendarEvents}
              assignments={assignments}
              syncedSourceIds={syncedSourceIds}
              isLoading={isSyncing && calendarEvents.length === 0}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
              onRequestCalendarDelete={(event) =>
                setPendingCalendarMutation({ mode: 'delete', event })
              }
            />
          )}

          {activeNav === 'alerts' && (
            <AlertsView
              permission={notifPermission}
              prefs={notifPrefs}
              assignments={assignments}
              trackedOpportunities={combinedOpportunities.filter((o) => trackedOppIds.has(o.id))}
              alertLog={alertLog}
              onRequestPermission={() => void handleRequestPushPermission()}
              onUpdatePrefs={handleUpdateNotifPrefs}
              onSendTestNotification={() => void handleSendTestAlert()}
              onSendTestOpportunityAlert={() => void handleSendTestOpportunityAlert()}
              onClearLog={() => {
                setAlertLog([]);
                saveAlertLog([]);
              }}
            />
          )}
        </main>
      </div>

      {/* Explicit Confirmation Modal for Google Calendar Create/Delete */}
      <CalendarConfirmModal
        mutation={pendingCalendarMutation}
        isSubmitting={isMutatingCalendar}
        onCancel={() => setPendingCalendarMutation(null)}
        onConfirmCreate={(draft) => void handleConfirmCreateEvent(draft)}
        onConfirmDelete={(eventId) => void handleConfirmDeleteEvent(eventId)}
      />

      {/* Helios AI Data Permissions, Priorities & Data Portability Drawer */}
      <HeliosControlDrawer
        open={controlsDrawerOpen}
        initialTab={controlsDrawerTab}
        prefs={heliosPrefs}
        moduleRecordCounts={moduleRecordCounts}
        onClose={() => setControlsDrawerOpen(false)}
        onChangePrefs={handleUpdateHeliosPrefs}
        onExportAllData={handleExportAllData}
        onClearLocalCache={handleClearLocalCache}
        onSignOutAndWipe={handleSignOutAndWipe}
        onFlushSyncQueue={handleFlushSyncQueue}
      />

      {/* Universal Quick Capture Command Palette (Cmd/Ctrl + K) */}
      <QuickCaptureModal
        open={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
        assignments={assignments}
        quickTasks={quickTasks}
        registeredEvents={registeredEvents}
        focusSessions={focusSessions}
        transactions={transactions}
        goals={goals}
        currencySymbol={financeBudgets.currencySymbol}
        onConfirmItems={handleConfirmQuickCapture}
      />

      {/* Closed-Loop Study Block Confirmation Preview */}
      <StudyBlockPreviewModal
        proposal={pendingStudyProposal}
        onClose={() => setPendingStudyProposal(null)}
        onQueueFocusSprint={handleQueueStudyFocusSprint}
        onPreviewCalendarCreate={(draft) =>
          setPendingCalendarMutation({ mode: 'create', draft })
        }
      />

      {/* Lightweight In-App Notification Toast (with optional Undo action) */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] shadow-lg p-4 flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{toast.title}</p>
              {toast.body && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {toast.body}
                </p>
              )}
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    const fn = toast.onAction;
                    setToast(null);
                    fn?.();
                  }}
                  className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md border border-sky-300 dark:border-sky-400/35 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{toast.actionLabel}</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Offline Status Banner */}
      <OfflineIndicator />
    </div>
  );
}
