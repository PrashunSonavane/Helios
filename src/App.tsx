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
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Moon,
  RefreshCw,
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { clearAccessToken, getAccessToken, googleSignIn, initAuth, logout } from './lib/firebaseAuth';
import {
  AuthExpiredError,
  createCalendarEvent,
  deleteCalendarEvent,
  fetchClassroomData,
  fetchClassroomEmails,
  fetchUpcomingCalendarEvents,
} from './lib/workspaceApi';
import {
  analyzeClassroomEmails,
  discoverOpportunities,
  fetchDailyBriefing,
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
  GroundingSource,
  NavSection,
  NotificationPrefs,
  Opportunity,
  PendingCalendarMutation,
  StudentProfile,
} from './types/workspace';
import { SignInView } from './components/SignInView';
import { OverviewView } from './components/OverviewView';
import { AssignmentsView } from './components/AssignmentsView';
import { InboxDigestView } from './components/InboxDigestView';
import { OpportunitiesView } from './components/OpportunitiesView';
import { CalendarView } from './components/CalendarView';
import { AlertsView } from './components/AlertsView';
import { CalendarConfirmModal } from './components/CalendarConfirmModal';
import { KairoCoreEmblem } from './components/KairoCoreEmblem';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'assignments', label: 'Assignments', icon: BookOpen },
  { id: 'inbox', label: 'Mail Digest', icon: Mail },
  { id: 'opportunities', label: 'Opportunities', icon: Compass },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'alerts', label: 'Push Alerts', icon: Bell },
];

const THEME_STORAGE_KEY = 'kairo_theme_v1';
const PROFILE_STORAGE_KEY = 'kairo_student_profile_v1';
const TRACKED_OPPS_KEY = 'kairo_tracked_opps_v1';
const CACHED_OPPS_KEY = 'kairo_cached_opps_v1';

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

interface ToastMessage {
  id: string;
  title: string;
  body?: string;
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

  // Auth state
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Navigation & mobile drawer
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Workspace data
  const [courses, setCourses] = useState<Course[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [emails, setEmails] = useState<ClassroomEmail[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  // AI states
  const [emailAnalyses, setEmailAnalyses] = useState<Record<string, EmailAnalysis>>({});
  const [isAnalyzingEmails, setIsAnalyzingEmails] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [assignmentSummaries, setAssignmentSummaries] = useState<Record<string, AssignmentSummary>>({});
  const [summarizingIds, setSummarizingIds] = useState<Record<string, boolean>>({});
  const [summaryErrors, setSummaryErrors] = useState<Record<string, string>>({});

  const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);

  // Opportunities Radar state (Hackathons & Internships tailored to 1st-year B.Tech AI & DS, University of Mumbai)
  const [studentProfile, setStudentProfile] = useState<StudentProfile>(() => {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) return { ...DEFAULT_STUDENT_PROFILE, ...JSON.parse(raw) };
    } catch {
      // Ignore storage error
    }
    return DEFAULT_STUDENT_PROFILE;
  });

  const [opportunities, setOpportunities] = useState<Opportunity[]>(() => {
    try {
      const raw = localStorage.getItem(CACHED_OPPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.opportunities)) return parsed.opportunities;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const [groundingSources, setGroundingSources] = useState<GroundingSource[]>(() => {
    try {
      const raw = localStorage.getItem(CACHED_OPPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.groundingSources)) return parsed.groundingSources;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const [oppsFetchedAtIso, setOppsFetchedAtIso] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem(CACHED_OPPS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return typeof parsed.fetchedAtIso === 'string' ? parsed.fetchedAtIso : null;
      }
    } catch {
      // Ignore storage error
    }
    return null;
  });

  const [trackedOppIds, setTrackedOppIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(TRACKED_OPPS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set<string>(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set<string>();
    }
  });

  const [isLoadingOpportunities, setIsLoadingOpportunities] = useState(false);
  const [opportunitiesError, setOpportunitiesError] = useState<string | null>(null);
  const hasAutoFetchedOppsRef = useRef(false);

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

  const handleAuthExpired = useCallback((message?: string) => {
    clearAccessToken();
    setNeedsAuth(true);
    setAuthError(message || 'Your Google Workspace session expired. Please sign in again.');
  }, []);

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

  const runEmailAnalysis = useCallback(async (emailList: ClassroomEmail[]) => {
    if (emailList.length === 0) return {};
    setIsAnalyzingEmails(true);
    setAnalysisError(null);
    try {
      const results = await analyzeClassroomEmails(emailList);
      const map: Record<string, EmailAnalysis> = {};
      for (const item of results) {
        map[item.id] = item;
      }
      setEmailAnalyses((prev) => ({ ...prev, ...map }));
      return map;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to summarize Classroom emails.';
      setAnalysisError(msg);
      return {};
    } finally {
      setIsAnalyzingEmails(false);
    }
  }, []);

  const runDailyBriefing = useCallback(
    async (
      assignmentList: Assignment[],
      emailList: ClassroomEmail[],
      analysesMap: Record<string, EmailAnalysis>,
      eventList: CalendarEventItem[]
    ) => {
      setIsLoadingBriefing(true);
      setBriefingError(null);
      try {
        const result = await fetchDailyBriefing(assignmentList, emailList, analysesMap, eventList);
        setBriefing(result);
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

  // Sync all Google Workspace data (Classroom + Classroom-only Gmail + Calendar)
  const syncWorkspace = useCallback(
    async (explicitToken?: string) => {
      const accessToken = explicitToken || getAccessToken();
      if (!accessToken) {
        setNeedsAuth(true);
        return;
      }

      setIsSyncing(true);
      setSyncError(null);

      try {
        const [classroomRes, classroomEmailsRes, calEventsRes] = await Promise.all([
          fetchClassroomData(accessToken),
          fetchClassroomEmails(accessToken, 15),
          fetchUpcomingCalendarEvents(accessToken),
        ]);

        setCourses(classroomRes.courses);
        setAssignments(classroomRes.assignments);
        setEmails(classroomEmailsRes);
        setCalendarEvents(calEventsRes);
        setLastSyncedAt(new Date());

        // Automatically analyze fetched Google Classroom emails and generate briefing
        const analysesMap = await runEmailAnalysis(classroomEmailsRes);
        await runDailyBriefing(
          classroomRes.assignments,
          classroomEmailsRes,
          analysesMap,
          calEventsRes
        );
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          handleAuthExpired(err.message);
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
    [handleAuthExpired, runEmailAnalysis, runDailyBriefing]
  );

  // Auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setNeedsAuth(false);
        setAuthError(null);
        void syncWorkspace(token);
      },
      () => {
        setNeedsAuth(true);
      }
    );
    return unsubscribe;
  }, [syncWorkspace]);

  // Fetch live hackathons & internships via Gemini Google Search grounding
  const loadOpportunities = useCallback(
    async (profileToUse: StudentProfile, focusTrack = 'all', notifyTopPick = false) => {
      setIsLoadingOpportunities(true);
      setOpportunitiesError(null);
      try {
        const res = await discoverOpportunities(profileToUse, focusTrack);
        setOpportunities(res.opportunities);
        setGroundingSources(res.groundingSources);
        setOppsFetchedAtIso(res.fetchedAtIso);
        try {
          localStorage.setItem(CACHED_OPPS_KEY, JSON.stringify(res));
        } catch {
          // Ignore storage error
        }

        // Notify user with prerequisites for the top upcoming opportunity when enabled
        if (notifyTopPick && notifPrefs.opportunityAlertsEnabled && res.opportunities.length > 0) {
          const topOpp = res.opportunities[0];
          const alertKey = `opp-discover:${topOpp.id}:${new Date().toISOString().slice(0, 10)}`;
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

  // Auto-load live opportunities once after signing in if none cached or cache older than 12 hours
  useEffect(() => {
    if (needsAuth || hasAutoFetchedOppsRef.current) return;
    const isStale =
      !oppsFetchedAtIso || Date.now() - new Date(oppsFetchedAtIso).getTime() > 12 * 60 * 60 * 1000;
    if (opportunities.length === 0 || isStale) {
      hasAutoFetchedOppsRef.current = true;
      void loadOpportunities(studentProfile, 'all', true);
    }
  }, [needsAuth, opportunities.length, oppsFetchedAtIso, studentProfile, loadOpportunities]);

  // Background push notification deadline watcher (Classroom assignments + Tracked opportunities with prerequisites)
  useEffect(() => {
    if (needsAuth) return;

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

      // 2. Tracked Hackathons & Internships Deadlines (always include prerequisites!)
      if (notifPrefs.opportunityAlertsEnabled && opportunities.length > 0) {
        const oppWindowsMinutes = [10080, 2880, 1440]; // 7 days, 2 days, 24 hours before registration closes
        for (const opp of opportunities) {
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
    needsAuth,
    assignments,
    opportunities,
    trackedOppIds,
    notifPrefs,
    recordAlert,
    showToast,
  ]);

  const handleLogin = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setNeedsAuth(false);
      await syncWorkspace(result.accessToken);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed. Please retry.';
      setAuthError(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setCourses([]);
    setAssignments([]);
    setEmails([]);
    setCalendarEvents([]);
    setEmailAnalyses({});
    setBriefing(null);
    setLastSyncedAt(null);
  };

  const handleSummarizeAssignment = async (assignment: Assignment) => {
    setSummarizingIds((prev) => ({ ...prev, [assignment.id]: true }));
    setSummaryErrors((prev) => {
      const copy = { ...prev };
      delete copy[assignment.id];
      return copy;
    });
    try {
      const summary = await summarizeAssignment(assignment);
      setAssignmentSummaries((prev) => ({ ...prev, [assignment.id]: summary }));
    } catch (err) {
      setSummaryErrors((prev) => ({
        ...prev,
        [assignment.id]: err instanceof Error ? err.message : 'Could not summarize assignment.',
      }));
    } finally {
      setSummarizingIds((prev) => ({ ...prev, [assignment.id]: false }));
    }
  };

  // Confirmed Google Calendar mutations
  const handleConfirmCreateEvent = async (draft: CalendarDraft) => {
    const accessToken = getAccessToken();
    if (!accessToken) {
      setPendingCalendarMutation(null);
      handleAuthExpired();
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
        handleAuthExpired(err.message);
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
      handleAuthExpired();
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
        handleAuthExpired(err.message);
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

  const handleRequestPushPermission = async () => {
    const result = await requestNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      const title = 'Kairo alerts online, Boss';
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
    const title = 'Heads up, Boss — Kairo Alert Test';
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
    fireBrowserNotification(title, body, `opp-manual-${opp.id}-${Date.now()}`, notifPrefs.soundEnabled);
    recordAlert(title, body, 'opportunity');
    showToast(title, body);
  };

  const handleSendTestOpportunityAlert = async () => {
    if (opportunities.length > 0) {
      await handleSendOpportunityAlert(opportunities[0]);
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
    setStudentProfile(next);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
    void loadOpportunities(next, 'all', false);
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

  if (needsAuth) {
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
  const detectedDatesCount = emails.filter((e) => Boolean(emailAnalyses[e.id]?.hasEvent)).length;
  const activeTitle = NAV_ITEMS.find((n) => n.id === activeNav)?.label || 'Overview';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#060B14] kairo-hud-backdrop text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#080F1D]">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200 dark:border-sky-400/15">
          <KairoCoreEmblem size="sm" active={isSyncing} />
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Kairo
          </span>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            const count =
              item.id === 'assignments'
                ? pendingCount
                : item.id === 'inbox'
                ? detectedDatesCount
                : item.id === 'opportunities'
                ? opportunities.length
                : item.id === 'calendar'
                ? calendarEvents.length
                : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-50 dark:bg-sky-400/15 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-sky-400/5 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {count !== null && count > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-sky-300/70">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-sky-400/15 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'Boss avatar'}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 dark:border-sky-400/30"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-sky-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                B
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                Boss · {user?.displayName?.split(' ')[0] || 'Commander'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user?.email || ''}
              </p>
            </div>
          </div>

          <PWAInstallButton />

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors whitespace-nowrap"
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
              className="fixed inset-0 bg-slate-950/50"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-64 max-w-[80vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col z-10"
            >
              <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
                <span className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Kairo
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 p-3 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveNav(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-slate-200 dark:border-sky-400/15 space-y-3">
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400"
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
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 border-b border-slate-200 dark:border-sky-400/15 bg-white/90 dark:bg-[#060B14]/85 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between gap-4">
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
              <span className="text-slate-400 dark:text-sky-300/60 hidden sm:inline whitespace-nowrap">
                Kairo
              </span>
              <span className="text-slate-300 dark:text-sky-400/30 hidden sm:inline">/</span>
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
            <button
              type="button"
              onClick={() => void syncWorkspace()}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Workspace'}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {syncError && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300"
            >
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => void syncWorkspace()}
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
              opportunities={opportunities}
              trackedOpportunityIds={trackedOppIds}
              syncedSourceIds={syncedSourceIds}
              briefing={briefing}
              isLoadingBriefing={isLoadingBriefing}
              briefingError={briefingError}
              isLoadingWorkspace={isSyncing && assignments.length === 0}
              soundEnabled={notifPrefs.soundEnabled}
              onRefreshBriefing={() =>
                void runDailyBriefing(assignments, emails, emailAnalyses, calendarEvents)
              }
              onNavigate={setActiveNav}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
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
              onRefresh={() => void syncWorkspace()}
            />
          )}

          {activeNav === 'inbox' && (
            <InboxDigestView
              emails={emails}
              analyses={emailAnalyses}
              syncedSourceIds={syncedSourceIds}
              isLoadingEmails={isSyncing && emails.length === 0}
              isAnalyzingEmails={isAnalyzingEmails}
              analysisError={analysisError}
              onAnalyzeEmails={() => void runEmailAnalysis(emails)}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
              onRefresh={() => void syncWorkspace()}
            />
          )}

          {activeNav === 'opportunities' && (
            <OpportunitiesView
              profile={studentProfile}
              opportunities={opportunities}
              groundingSources={groundingSources}
              trackedIds={trackedOppIds}
              syncedSourceIds={syncedSourceIds}
              isLoading={isLoadingOpportunities}
              error={opportunitiesError}
              lastFetchedIso={oppsFetchedAtIso}
              soundEnabled={notifPrefs.soundEnabled}
              onUpdateProfile={handleUpdateStudentProfile}
              onRefreshOpportunities={(track) => void loadOpportunities(studentProfile, track, false)}
              onToggleTrack={handleToggleTrackOpportunity}
              onSendOpportunityAlert={(opp) => void handleSendOpportunityAlert(opp)}
              onRequestCalendarCreate={(draft) =>
                setPendingCalendarMutation({ mode: 'create', draft })
              }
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
              trackedOpportunities={opportunities.filter((o) => trackedOppIds.has(o.id))}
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
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{toast.body}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />
    </div>
  );
}
