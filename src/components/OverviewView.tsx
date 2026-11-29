import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck2,
  CalendarPlus,
  Clock,
  ExternalLink,
  GraduationCap,
  Mail,
  RefreshCw,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  Assignment,
  CalendarDraft,
  CalendarEventItem,
  ClassroomEmail,
  DailyBriefing,
  EmailAnalysis,
  GateTopicProgress,
  NavSection,
  Opportunity,
  RegisteredEvent,
} from '../types/workspace';
import {
  buildDraftFromAssignment,
  buildDraftFromEmailAnalysis,
  buildDraftFromOpportunity,
  formatCalendarTimeRange,
  formatDueDateDisplay,
  formatRelativeCountdown,
  getAssignmentUrgency,
  isAssignmentDone,
} from '../lib/dateUtils';
import { getTopicsDueForRevision } from '../data/gateSyllabus';
import { FocusTimerCard } from './FocusTimerCard';
import { KairoCoreEmblem } from './KairoCoreEmblem';
import { RegisteredCountdownsStrip } from './RegisteredCountdownsStrip';

interface OverviewViewProps {
  assignments: Assignment[];
  emails: ClassroomEmail[];
  emailAnalyses: Record<string, EmailAnalysis>;
  calendarEvents: CalendarEventItem[];
  opportunities: Opportunity[];
  registeredEvents: RegisteredEvent[];
  gateTopicProgress: Record<string, GateTopicProgress>;
  trackedOpportunityIds: Set<string>;
  syncedSourceIds: Set<string>;
  briefing: DailyBriefing | null;
  isLoadingBriefing: boolean;
  briefingError: string | null;
  isLoadingWorkspace: boolean;
  soundEnabled: boolean;
  onRefreshBriefing: () => void;
  onNavigate: (section: NavSection) => void;
  onRequestCalendarCreate: (draft: CalendarDraft) => void;
  onAddCustomRegisteredEvent: (ev: Omit<RegisteredEvent, 'id' | 'isCustom'>) => void;
  onRemoveRegisteredEvent: (eventId: string) => void;
  onMarkGateTopicRevised: (topicId: string) => void;
  onSprintComplete: (minutes: number) => void;
}

export function OverviewView({
  assignments,
  emails,
  emailAnalyses,
  calendarEvents,
  opportunities,
  registeredEvents,
  gateTopicProgress,
  trackedOpportunityIds,
  syncedSourceIds,
  briefing,
  isLoadingBriefing,
  briefingError,
  isLoadingWorkspace,
  soundEnabled,
  onRefreshBriefing,
  onNavigate,
  onRequestCalendarCreate,
  onAddCustomRegisteredEvent,
  onRemoveRegisteredEvent,
  onMarkGateTopicRevised,
  onSprintComplete,
}: OverviewViewProps) {
  const [clock, setClock] = useState(() => new Date());
  const [isSpeaking, setIsSpeaking] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const now = clock;
  const pendingAssignments = assignments.filter((a) => !isAssignmentDone(a));

  const dueThisWeek = pendingAssignments.filter((a) => {
    if (!a.dueDateIso) return false;
    const diff = new Date(a.dueDateIso).getTime() - now.getTime();
    return diff >= 0 && diff <= 7 * 24 * 60 * 60 * 1000;
  });

  const urgentOrOverdue = pendingAssignments.filter((a) => {
    const u = getAssignmentUrgency(a, now);
    return u === 'overdue' || u === 'urgent';
  });

  const extractedEmailDates = emails
    .map((email) => ({ email, analysis: emailAnalyses[email.id] }))
    .filter(({ analysis }) => Boolean(analysis?.hasEvent));

  const upcomingTimeline = pendingAssignments
    .filter((a) => Boolean(a.dueDateIso))
    .slice(0, 6);

  const dueGateRevisions = useMemo(
    () => getTopicsDueForRevision(gateTopicProgress),
    [gateTopicProgress]
  );

  const greetingHour = now.getHours();
  const greeting =
    greetingHour < 12 ? 'Good morning' : greetingHour < 18 ? 'Good afternoon' : 'Good evening';

  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const handleToggleVoiceBrief = () => {
    if (!canSpeak || !briefing) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const prioritiesSpoken = briefing.topPriorities
      .slice(0, 3)
      .map((p, idx) => `Priority ${idx + 1}: ${p.title}. ${p.reason}.`)
      .join(' ');
    const script = `${greeting}, Boss. ${briefing.headline}. ${briefing.focusSummary} ${prioritiesSpoken} ${briefing.tip}`;

    const utterance = new SpeechSynthesisUtterance(script);
    utterance.rate = 1.02;
    utterance.pitch = 0.96;
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find((v) => /en-GB/i.test(v.lang) && /male|daniel|george|google uk english male/i.test(v.name)) ||
      voices.find((v) => /en-GB/i.test(v.lang)) ||
      voices.find((v) => /en/i.test(v.lang));
    if (preferred) {
      utterance.voice = preferred;
    }
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="space-y-6">
      {/* Command Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <KairoCoreEmblem size="lg" active={isLoadingBriefing || isSpeaking} />
          <div>
            <p className="text-xs font-mono tabular-nums text-sky-600 dark:text-sky-400 mb-0.5">
              {now.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}{' '}
              ·{' '}
              {now.toLocaleTimeString(undefined, {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              {greeting}, Boss.
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {canSpeak && briefing && (
            <button
              type="button"
              onClick={handleToggleVoiceBrief}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                isSpeaking
                  ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-sky-400/20 bg-white dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:border-sky-500/50'
              }`}
            >
              {isSpeaking ? (
                <Square className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              )}
              <span>{isSpeaking ? 'Stop Audio' : 'Read Briefing'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRefreshBriefing}
            disabled={isLoadingBriefing || isLoadingWorkspace}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:border-sky-500/50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingBriefing ? 'animate-spin' : ''}`} />
            <span>{isLoadingBriefing ? 'Updating Brief...' : 'Force Refresh Brief'}</span>
          </button>
        </div>
      </div>

      {/* Pinned Registered Event Live Countdowns Strip */}
      <RegisteredCountdownsStrip
        events={registeredEvents}
        syncedSourceIds={syncedSourceIds}
        onAddCustomEvent={onAddCustomRegisteredEvent}
        onRemoveEvent={onRemoveRegisteredEvent}
        onSyncToCalendar={onRequestCalendarCreate}
      />

      {/* GATE CS & DA Spaced-Repetition Due for Revision Today Alert */}
      {dueGateRevisions.length > 0 && (
        <section className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <GraduationCap className="w-4 h-4 shrink-0" />
              <h2 className="font-display text-sm sm:text-base font-semibold">
                GATE CS &amp; DA · Due for Revision Today ({dueGateRevisions.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('gate')}
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 dark:text-amber-300 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open GATE Hub</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {dueGateRevisions.slice(0, 4).map(({ topic, progress }) => (
              <div
                key={topic.id}
                className="rounded-lg border border-amber-200/80 dark:border-amber-500/25 bg-white/80 dark:bg-[#0B1221]/80 px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {topic.subject}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {topic.title} · Stage {progress.revisionStage}/3
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onMarkGateTopicRevised(topic.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Revised</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4-Column Flat HUD KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-sky-400/15 rounded-xl bg-white dark:bg-[#0B1221] divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-sky-400/15 overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate('assignments')}
          className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-sky-400/5 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Due This Week</p>
          <p className="mt-2 font-mono tabular-nums text-3xl font-semibold text-slate-900 dark:text-white">
            {isLoadingWorkspace ? '—' : dueThisWeek.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Active Classroom items</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('assignments')}
          className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-sky-400/5 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Urgent &amp; Overdue</p>
          <p
            className={`mt-2 font-mono tabular-nums text-3xl font-semibold ${
              urgentOrOverdue.length > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {isLoadingWorkspace ? '—' : urgentOrOverdue.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {urgentOrOverdue.length > 0 ? 'Within 48 hours' : 'Clear horizon, Boss'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inbox')}
          className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-sky-400/5 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Classroom Mail Dates</p>
          <p className="mt-2 font-mono tabular-nums text-3xl font-semibold text-slate-900 dark:text-white">
            {isLoadingWorkspace ? '—' : extractedEmailDates.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            From {emails.length} Classroom emails
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('opportunities')}
          className="p-5 text-left hover:bg-slate-50/80 dark:hover:bg-sky-400/5 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Market Opportunities</p>
          <p className="mt-2 font-mono tabular-nums text-3xl font-semibold text-sky-600 dark:text-sky-400">
            {opportunities.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Public feeds + LinkedIn
          </p>
        </button>
      </div>

      {/* Main 2-Column Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Daily Briefing + Upcoming Deadlines */}
        <div className="lg:col-span-8 space-y-6">
          {/* AI Daily Briefing Surface with HUD Corner Brackets */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="hud-panel rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B1221] p-6"
          >
            <div className="flex items-center justify-between gap-4 mb-3">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Kairo Daily Briefing
              </h2>
              <span className="text-xs font-mono text-sky-600 dark:text-sky-400">
                6h Cached · Flash-Lite
              </span>
            </div>

            {isLoadingBriefing ? (
              <div className="space-y-3 animate-pulse py-2">
                <div className="h-5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800/80" />
                <div className="h-4 w-5/6 rounded bg-slate-100 dark:bg-slate-800/80" />
              </div>
            ) : briefingError ? (
              <p className="text-sm text-red-600 dark:text-red-400">{briefingError}</p>
            ) : briefing ? (
              <div className="space-y-5">
                <div>
                  <p className="text-base font-semibold text-slate-900 dark:text-white">
                    {briefing.headline}
                  </p>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {briefing.focusSummary}
                  </p>
                </div>

                {briefing.topPriorities.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-sky-400/10 border-t border-slate-100 dark:border-sky-400/10">
                    {briefing.topPriorities.map((item, index) => (
                      <div
                        key={`${item.title}-${index}`}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white">
                            <span className="font-mono tabular-nums text-sky-600 dark:text-sky-400 mr-2">
                              0{index + 1}.
                            </span>
                            {item.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 pl-6">
                            {item.reason}
                          </p>
                        </div>
                        <span className="text-xs font-mono tabular-nums text-sky-700 dark:text-sky-300 pl-6 sm:pl-0 whitespace-nowrap shrink-0">
                          {item.suggestedBlock}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {briefing.tip && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-sky-400/10">
                    Kairo note: {briefing.tip}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Standing by, Boss. Click Force Refresh Brief to compile today’s priorities from
                  Classroom and Calendar (cached for 6 hours).
                </p>
              </div>
            )}
          </motion.section>

          {/* Next Up Deadlines List */}
          <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-sky-400/15 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  Upcoming Deadlines
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chronological Classroom work pending submission
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('assignments')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 whitespace-nowrap shrink-0"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {isLoadingWorkspace ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="px-6 py-4 animate-pulse flex justify-between gap-4">
                    <div className="space-y-2 flex-1">
                      <div className="h-4 w-1/2 bg-slate-200 dark:bg-slate-800 rounded" />
                      <div className="h-3 w-1/3 bg-slate-100 dark:bg-slate-800/70 rounded" />
                    </div>
                    <div className="h-8 w-24 bg-slate-100 dark:bg-slate-800 rounded-lg" />
                  </div>
                ))}
              </div>
            ) : upcomingTimeline.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  All clear on dated Classroom deadlines, Boss.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Great window to tackle your GATE CS &amp; DA reps or explore upcoming hackathons.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
                {upcomingTimeline.map((assignment) => {
                  const urgency = getAssignmentUrgency(assignment, now);
                  const isSynced = syncedSourceIds.has(`assignment:${assignment.id}`);
                  const countdownColor =
                    urgency === 'overdue'
                      ? 'text-red-600 dark:text-red-400 font-semibold'
                      : urgency === 'urgent'
                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                      : 'text-sky-700 dark:text-sky-300';

                  return (
                    <div
                      key={assignment.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-sky-400/5 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {assignment.title}
                          </p>
                          {assignment.alternateLink && (
                            <a
                              href={assignment.alternateLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${assignment.title} in Google Classroom`}
                              className="text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>{assignment.courseName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatDueDateDisplay(assignment.dueDateIso, assignment.hasDueTime)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-mono tabular-nums ${countdownColor}`}>
                            {formatRelativeCountdown(assignment.dueDateIso, now)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isSynced ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 px-2.5 py-1.5">
                            <CalendarCheck2 className="w-3.5 h-3.5" />
                            On Calendar
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onRequestCalendarCreate(buildDraftFromAssignment(assignment))
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/25 text-slate-700 dark:text-sky-100 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            Add to Calendar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Classroom Email Dates Ready to Schedule */}
          {extractedEmailDates.length > 0 && (
            <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-sky-400/15 flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Dates Detected in Classroom Emails
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Strictly isolated to classroom.google.com notifications
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('inbox')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:text-sky-700 whitespace-nowrap shrink-0"
                >
                  <span>Open Digest</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
                {extractedEmailDates.slice(0, 4).map(({ email, analysis }) => {
                  const isSynced = syncedSourceIds.has(`email:${email.id}`);
                  return (
                    <div
                      key={email.id}
                      className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {analysis?.eventTitle || email.subject}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                          {analysis?.summary}
                        </p>
                        <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          <Mail className="w-3 h-3" />
                          <span>{analysis?.startIso || email.dateDisplay}</span>
                        </div>
                      </div>
                      {isSynced ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                          <CalendarCheck2 className="w-3.5 h-3.5" />
                          Added
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onRequestCalendarCreate(buildDraftFromEmailAnalysis(email, analysis))
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          Add Date
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Right 4 Columns: Focus Sprint Timer + Calendar + Market Radar */}
        <div className="lg:col-span-4 space-y-6">
          <FocusTimerCard soundEnabled={soundEnabled} onSprintComplete={onSprintComplete} />

          <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-sky-400/15 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Next on Calendar
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                Full schedule
              </button>
            </div>

            {calendarEvents.length === 0 ? (
              <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
                Your calendar is clear for now, Boss.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
                {calendarEvents.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="px-5 py-3.5">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {ev.summary}
                    </p>
                    <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span className="truncate">
                        {formatCalendarTimeRange(ev.startIso, ev.endIso, ev.isAllDay)}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Hackathons & Internships Radar Preview */}
          <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-sky-400/15 flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Market Radar
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('opportunities')}
                className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                Explore all ({opportunities.length})
              </button>
            </div>

            {opportunities.length === 0 ? (
              <div className="p-5 space-y-2.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Zero-cost public hackathon feeds and LinkedIn extractions appear here.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('opportunities')}
                  className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Open Opportunities Radar
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
                {[...opportunities]
                  .sort(
                    (a, b) =>
                      Number(trackedOpportunityIds.has(b.id)) -
                      Number(trackedOpportunityIds.has(a.id))
                  )
                  .slice(0, 3)
                  .map((opp) => {
                    const isSynced = syncedSourceIds.has(`opportunity:${opp.id}`);
                    return (
                      <div key={opp.id} className="px-5 py-3.5 space-y-1.5">
                        <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug">
                          {opp.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {opp.organizer} ·{' '}
                          <span className="font-mono tabular-nums">{opp.deadlineDisplay}</span>
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          Needs: {opp.prerequisites.mustHaveSkills.slice(0, 3).join(', ')}
                        </p>
                        <div className="flex items-center gap-3 pt-0.5">
                          {opp.sourceUrl && (
                            <a
                              href={opp.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                            >
                              <span>Open Site</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {!isSynced && (
                            <button
                              type="button"
                              onClick={() =>
                                onRequestCalendarCreate(buildDraftFromOpportunity(opp))
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-sky-500"
                            >
                              <CalendarPlus className="w-3 h-3" />
                              <span>Add deadline</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
