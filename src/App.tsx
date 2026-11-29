/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Calendar,
  Compass,
  GraduationCap,
  LayoutDashboard,
  Link2,
  LogOut,
  Mail,
  Menu,
  Moon,
  RefreshCw,
  Sun,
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
  deleteGateMistakeInFirestore,
  loadCacheFromFirestoreOrLocal,
  loadStudentProfileFromFirestore,
  readLocalCache,
  readLocalCustomOpportunities,
  readLocalGateMistakes,
  readLocalGateTopics,
  readLocalRegisteredEvents,
  removeRegisteredEventInFirestore,
  sanitizeDocId,
  saveCacheToLocalAndFirestore,
  saveCustomOpportunityToFirestore,
  saveGateMistakeToFirestore,
  saveGateTopicToFirestore,
  saveStudentProfileToFirestore,
  syncCustomOpportunitiesFromFirestore,
  syncGateMistakesFromFirestore,
  syncGateTopicsFromFirestore,
  syncRegisteredEventsFromFirestore,
  upsertRegisteredEventInFirestore,
  writeLocalCustomOpportunities,
  writeLocalGateMistakes,
  writeLocalGateTopics,
  writeLocalRegisteredEvents,
} from './lib/firestoreStore';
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
import { CalendarView } from './components/CalendarView';
import { AlertsView } from './components/AlertsView';
import { CalendarConfirmModal } from './components/CalendarConfirmModal';
import { KairoCoreEmblem } from './components/KairoCoreEmblem';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const NAV_GROUPS: Array<{
  heading: string;
  items: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }>;
}> = [
  {
    heading: 'Command',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'assignments', label: 'Assignments', icon: BookOpen },
      { id: 'inbox', label: 'Mail Digest', icon: Mail },
    ],
  },
  {
    heading: 'Growth & Prep',
    items: [
      { id: 'opportunities', label: 'Opportunities', icon: Compass },
      { id: 'gate', label: 'GATE CS & DA', icon: GraduationCap },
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
}

function readWorkspaceSnapshot(): WorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WorkspaceSnapshot;
  } catch {
    return null;
  }
}

function writeWorkspaceSnapshot(snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(WORKSPACE_SNAPSHOT_KEY, JSON.stringify(snapshot));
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
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [isDark]);

  // Persistent Auth state (authLoading stays true until Firebase onAuthStateChanged finishes)
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [workspaceTokenExpired, setWorkspaceTokenExpired] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isReconnectingSync, setIsReconnectingSync] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const userRef = useRef<User | null>(null);
  userRef.current = user;

  // Navigation & mobile drawer
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const [linkedinOpportunities, setLinkedinOpportunities] = useState<Opportunity[]>(
    () => readLocalCache<Opportunity[]>('linkedin_extractions', 0)?.data || []
  );
  const [isExtractingLinkedIn, setIsExtractingLinkedIn] = useState(false);
  const [linkedinError, setLinkedinError] = useState<string | null>(null);

  const [assignmentSummaries, setAssignmentSummaries] = useState<Record<string, AssignmentSummary>>(
    () => readLocalCache<Record<string, AssignmentSummary>>('assignment_summaries', 0)?.data || {}
  );
  const [summarizingIds, setSummarizingIds] = useState<Record<string, boolean>>({});
  const [summaryErrors, setSummaryErrors] = useState<Record<string, string>>({});

  const [briefing, setBriefing] = useState<DailyBriefing | null>(
    () => readLocalCache<DailyBriefing>('daily_briefing', 0)?.data || null
  );
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);

  // Opportunities Radar state (Zero-cost public feeds + LinkedIn + Quick-Paste)
  const [studentProfile, setStudentProfile] = useState<StudentProfile>(() => {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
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

  const [publicOpportunities, setPublicOpportunities] = useState<Opportunity[]>(
    () => initialPublicOpps?.opportunities || []
  );
  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>(
    () => initialPublicOpps?.groundingSources || []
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
      const raw = localStorage.getItem(TRACKED_OPPS_KEY);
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

  const showToast = useCallback((title: string, body?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToast({ id, title, body });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 5000);
  }, []);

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

    const addUnique = (items: Opportunity[]) => {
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
        if (cached?.data) {
          setLinkedinOpportunities(cached.data);
          return cached.data;
        }
      }

      setIsExtractingLinkedIn(true);
      setLinkedinError(null);
      try {
        const res = await extractLinkedInOpportunities(linkedinList);
        setLinkedinOpportunities(res.opportunities);
        void saveCacheToLocalAndFirestore(uid, 'linkedin_extractions', res.opportunities);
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

      if (!forceRefresh) {
        const cached = await loadCacheFromFirestoreOrLocal<DailyBriefing>(
          uid,
          'daily_briefing',
          SIX_HOURS_MS
        );
        if (cached?.data) {
          setBriefing(cached.data);
          return;
        }
      }

      setIsLoadingBriefing(true);
      setBriefingError(null);
      try {
        const result = await fetchDailyBriefing(assignmentList, emailList, analysesMap, eventList);
        setBriefing(result);
        void saveCacheToLocalAndFirestore(uid, 'daily_briefing', result);
      } catch (err) {
        setBriefingError(
          err instanceof Error ? err.message : 'Could not refresh your daily focus briefing.'
        );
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
        if (cached?.data && cached.data.opportunities.length > 0) {
          setPublicOpportunities(cached.data.opportunities);
          setGroundingSources(cached.data.groundingSources || []);
          setOppsFetchedAtIso(cached.data.fetchedAtIso || null);
          return;
        }
      }

      setIsLoadingOpportunities(true);
      setOpportunitiesError(null);
      try {
        const res = await fetchPublicOpportunities(profileToUse, focusTrack);
        setPublicOpportunities(res.opportunities);
        setGroundingSources(res.groundingSources);
        setOppsFetchedAtIso(res.fetchedAtIso);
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

    const [
      regEvents,
      customOpps,
      gateTopics,
      mistakes,
      remoteProfile,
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
      loadStudentProfileFromFirestore(uid),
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
    if (remoteProfile) {
      setStudentProfile(remoteProfile);
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(remoteProfile));
      } catch {
        // Ignore storage error
      }
    }
    if (cachedBriefing?.data) setBriefing(cachedBriefing.data);
    if (cachedEmailAnalyses?.data) setEmailAnalyses(cachedEmailAnalyses.data);
    if (cachedLinkedIn?.data) setLinkedinOpportunities(cachedLinkedIn.data);
    if (cachedPublicOpps?.data) {
      setPublicOpportunities(cachedPublicOpps.data.opportunities);
      setGroundingSources(cachedPublicOpps.data.groundingSources || []);
      setOppsFetchedAtIso(cachedPublicOpps.data.fetchedAtIso || null);
    }
    if (cachedSummaries?.data) setAssignmentSummaries(cachedSummaries.data);
    if (cachedGateDrill?.data) setGateDailyDrill(cachedGateDrill.data);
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
    if (authLoading || !user || hasAutoLoadedPublicOppsRef.current) return;
    const isStale =
      !oppsFetchedAtIso || Date.now() - new Date(oppsFetchedAtIso).getTime() > SIX_HOURS_MS;
    if (publicOpportunities.length === 0 || isStale) {
      hasAutoLoadedPublicOppsRef.current = true;
      void loadPublicOpportunities(studentProfile, 'all', false, true);
    }
  }, [
    authLoading,
    user,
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
    if (activeNav !== 'gate' || !user || hasAutoLoadedGateDrillRef.current) return;
    if (gateDailyDrill?.dateKey === getTodayIso()) {
      hasAutoLoadedGateDrillRef.current = true;
      return;
    }
    hasAutoLoadedGateDrillRef.current = true;
    void handleLoadGateDailyDrill(false);
  }, [activeNav, user, gateDailyDrill, handleLoadGateDailyDrill]);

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

  const handleSignOut = async () => {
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
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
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
        localStorage.setItem(TRACKED_OPPS_KEY, JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const handleSprintComplete = useCallback(
    (minutes: number) => {
      const title = `Sprint complete, Boss (${minutes}m)`;
      const body = 'Solid work. Recharge for a moment or knock out the next target.';
      fireBrowserNotification(title, body, `sprint-${Date.now()}`, notifPrefs.soundEnabled);
      recordAlert(title, body, 'focus');
      showToast(title, body);
    },
    [notifPrefs.soundEnabled, recordAlert, showToast]
  );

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

  if (!user) {
    return (
      <SignInView
        onSignIn={handleLogin}
        isSigningIn={isSigningIn}
        error={authError}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />
    );
  }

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
    if (id === 'calendar') return calendarEvents.length;
    return null;
  };

  return (
    <div className="min-h-screen flex kairo-hud-backdrop text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-62 lg:fixed lg:inset-y-0 border-r border-slate-200/90 dark:border-cyan-400/15 bg-white/95 dark:bg-[#050B16]/92 backdrop-blur-xl">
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
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Boss avatar'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 dark:border-cyan-400/30"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-sky-600 dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center shrink-0">
                B
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                Boss · {user.displayName?.split(' ')[0] || 'Commander'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user.email || ''}
              </p>
            </div>
          </div>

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
              <span>Sign Out</span>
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
              className="relative w-64 max-w-[80vw] bg-white dark:bg-[#050B16] border-r border-slate-200 dark:border-cyan-400/20 flex flex-col z-10"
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
              <div className="p-4 border-t border-slate-200 dark:border-cyan-400/15 space-y-3">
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
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-62 flex flex-col min-w-0">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 border-b border-slate-200/80 dark:border-cyan-400/15 bg-white/88 dark:bg-[#040812]/82 backdrop-blur-xl px-4 sm:px-8 flex items-center justify-between gap-4 relative">
          <div className="flex items-center gap-3 min-w-0">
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
              {lastSyncedAt && (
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
            {workspaceTokenExpired ? (
              <button
                type="button"
                onClick={() => void handleReconnectGoogleSync()}
                disabled={isReconnectingSync}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{isReconnectingSync ? 'Reconnecting...' : 'Reconnect Google Sync'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void syncWorkspace(undefined, false)}
                disabled={isSyncing}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Syncing...' : 'Sync Workspace'}</span>
              </button>
            )}
          </div>
          <div className="hud-accent-line absolute inset-x-0 bottom-0 h-px pointer-events-none opacity-60 dark:opacity-100" />
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {/* Non-blocking Google Workspace OAuth reconnect strip (never logs user out of Kairo!) */}
          {workspaceTokenExpired && (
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
              emails={emails}
              emailAnalyses={emailAnalyses}
              calendarEvents={calendarEvents}
              opportunities={combinedOpportunities}
              registeredEvents={registeredEvents}
              gateTopicProgress={gateTopicProgress}
              trackedOpportunityIds={trackedOppIds}
              syncedSourceIds={syncedSourceIds}
              briefing={briefing}
              isLoadingBriefing={isLoadingBriefing}
              briefingError={briefingError}
              isLoadingWorkspace={isSyncing && assignments.length === 0}
              soundEnabled={notifPrefs.soundEnabled}
              onRefreshBriefing={() =>
                void runDailyBriefing(assignments, emails, emailAnalyses, calendarEvents, true)
              }
              onNavigate={setActiveNav}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
              onAddCustomRegisteredEvent={handleAddCustomRegisteredEvent}
              onRemoveRegisteredEvent={handleRemoveRegisteredEvent}
              onMarkGateTopicRevised={handleMarkGateTopicRevised}
              onSprintComplete={handleSprintComplete}
            />
          )}

          {activeNav === 'assignments' && (
            <AssignmentsView
              courses={courses}
              assignments={assignments}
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

      {/* Lightweight In-App Notification Toast */}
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
            className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-4 flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{toast.title}</p>
              {toast.body && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {toast.body}
                </p>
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
