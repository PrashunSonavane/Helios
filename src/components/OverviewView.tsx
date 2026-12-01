import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Info,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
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
import type { ContextAuditTrail, ContextExclusionReason } from '../types/helios';
import type { QuickAcademicTask, StudyBlockProposal } from '../types/focus';
import type { useFocusTimer } from '../hooks/useFocusTimer';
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
import {
  buildStudyProposalFromAssignment,
  buildStudyProposalFromBriefingItem,
  buildStudyProposalFromGateTopic,
  buildStudyProposalFromQuickTask,
} from '../lib/studyPlanner';
import { getTopicsDueForRevision } from '../data/gateSyllabus';
import { sanitizeAiErrorMessage } from '../lib/aiClient';
import { FocusTimerCard } from './FocusTimerCard';
import { KairoCoreEmblem } from './KairoCoreEmblem';
import { RegisteredCountdownsStrip } from './RegisteredCountdownsStrip';

interface OverviewViewProps {
  assignments: Assignment[];
  quickTasks: QuickAcademicTask[];
  emails: ClassroomEmail[];
  emailAnalyses: Record<string, EmailAnalysis>;
  calendarEvents: CalendarEventItem[];
  opportunities: Opportunity[];
  registeredEvents: RegisteredEvent[];
  gateTopicProgress: Record<string, GateTopicProgress>;
  trackedOpportunityIds: Set<string>;
  syncedSourceIds: Set<string>;
  briefing: DailyBriefing | null;
  briefingAudit: ContextAuditTrail;
  briefingHasApprovedData: boolean;
  isLoadingBriefing: boolean;
  briefingError: string | null;
  isLoadingWorkspace: boolean;
  focus: ReturnType<typeof useFocusTimer>;
  onRefreshBriefing: () => void;
  onOpenControls: () => void;
  onNavigate: (section: NavSection) => void;
  onRequestCalendarCreate: (draft: CalendarDraft) => void;
  onPlanStudyBlock: (proposal: StudyBlockProposal) => void;
  onToggleQuickTask: (id: string) => void;
  onDeleteQuickTask: (id: string) => void;
  onAddCustomRegisteredEvent: (ev: Omit<RegisteredEvent, 'id' | 'isCustom'>) => void;
  onRemoveRegisteredEvent: (eventId: string) => void;
  onMarkGateTopicRevised: (topicId: string) => void;
}

const EXCLUSION_LABELS: Record<ContextExclusionReason, string> = {
  paused: 'Paused',
  ai_disabled: 'AI off',
  no_data: 'No data',
  not_relevant: 'Not needed',
  upcoming_module: 'Upcoming',
};

type QueueTab = 'deadlines' | 'mail_dates' | 'gate_revisions';
type SideFeedTab = 'calendar' | 'radar';

export function OverviewView({
  assignments,
  quickTasks,
  emails,
  emailAnalyses,
  calendarEvents,
  opportunities,
  registeredEvents,
  gateTopicProgress,
  trackedOpportunityIds,
  syncedSourceIds,
  briefing,
  briefingAudit,
  briefingHasApprovedData,
  isLoadingBriefing,
  briefingError,
  isLoadingWorkspace,
  focus,
  onRefreshBriefing,
  onOpenControls,
  onNavigate,
  onRequestCalendarCreate,
  onPlanStudyBlock,
  onToggleQuickTask,
  onDeleteQuickTask,
  onAddCustomRegisteredEvent,
  onRemoveRegisteredEvent,
  onMarkGateTopicRevised,
}: OverviewViewProps) {
  const [clock, setClock] = useState(() => new Date());
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showWhyBriefing, setShowWhyBriefing] = useState(false);
  const [queueTab, setQueueTab] = useState<QueueTab>('deadlines');
  const [sideTab, setSideTab] = useState<SideFeedTab>('calendar');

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

  const pendingQuickTasks = useMemo(
    () => quickTasks.filter((t) => !t.completed).slice(0, 6),
    [quickTasks]
  );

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
      voices.find(
        (v) => /en-GB/i.test(v.lang) && /male|daniel|george|google uk english male/i.test(v.name)
      ) ||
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
      {/* Command Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <KairoCoreEmblem size="lg" active={isLoadingBriefing || isSpeaking} />
          <div>
            <p className="text-xs font-mono tabular-nums text-sky-600 dark:text-cyan-400/90 mb-0.5">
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
                    ? 'border-cyan-400 bg-cyan-400/15 text-sky-700 dark:text-cyan-200'
                    : 'border-slate-200 dark:border-sky-400/20 bg-white/90 dark:bg-[#10192B]/90 text-slate-700 dark:text-slate-200 hover:border-sky-500 dark:hover:border-sky-400/50'
                }`}
              >
                {isSpeaking ? (
                  <Square className="w-3.5 h-3.5" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-400" />
                )}
                <span>{isSpeaking ? 'Stop Audio' : 'Read Briefing'}</span>
              </button>
            )}

          <button
            type="button"
            onClick={onRefreshBriefing}
            disabled={isLoadingBriefing || isLoadingWorkspace || !briefingHasApprovedData}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 bg-white/90 dark:bg-[#10192B]/90 text-slate-700 dark:text-slate-200 hover:border-sky-500 dark:hover:border-sky-400/50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingBriefing ? 'animate-spin' : ''}`} />
            <span>{isLoadingBriefing ? 'Updating...' : 'Refresh Brief'}</span>
          </button>
        </div>
      </div>

      {/* Single Unified 4-Column HUD Telemetry Bar */}
      <div className="hud-surface grid grid-cols-2 lg:grid-cols-4 border border-slate-200/90 dark:border-cyan-400/20 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-cyan-400/15 overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate('assignments')}
          className="px-5 py-4 text-left hover:bg-slate-50/80 dark:hover:bg-cyan-400/5 transition-colors group"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Due This Week</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-cyan-300 transition-colors">
            {isLoadingWorkspace ? '—' : dueThisWeek.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Classroom tasks
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('assignments')}
          className="px-5 py-4 text-left hover:bg-slate-50/80 dark:hover:bg-cyan-400/5 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Urgent &amp; Overdue</p>
          <p
            className={`mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-semibold ${
              urgentOrOverdue.length > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {isLoadingWorkspace ? '—' : urgentOrOverdue.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {urgentOrOverdue.length > 0 ? 'Within 48 hours' : 'All clear, Boss'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inbox')}
          className="px-5 py-4 text-left hover:bg-slate-50/80 dark:hover:bg-cyan-400/5 transition-colors group"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Classroom Dates</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-cyan-300 transition-colors">
            {isLoadingWorkspace ? '—' : extractedEmailDates.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            From {emails.length} emails
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('opportunities')}
          className="px-5 py-4 text-left hover:bg-slate-50/80 dark:hover:bg-cyan-400/5 transition-colors group"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Opportunities</p>
          <p className="mt-1.5 font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-sky-600 dark:text-cyan-300">
            {opportunities.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Live feeds + LinkedIn
          </p>
        </button>
      </div>

      {/* Compact Pinned Registered Countdowns Strip */}
      <RegisteredCountdownsStrip
        events={registeredEvents}
        syncedSourceIds={syncedSourceIds}
        onAddCustomEvent={onAddCustomRegisteredEvent}
        onRemoveEvent={onRemoveRegisteredEvent}
        onSyncToCalendar={onRequestCalendarCreate}
      />

      {/* Balanced 2-Column Command Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Focal Daily Briefing + Unified Tabbed Action Queue */}
        <div className="lg:col-span-8 space-y-6">
          {/* Focal Daily Briefing Panel */}
          <motion.section
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="hud-panel hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Daily Briefing
                </h2>
                <span className="text-[11px] font-mono text-slate-400 dark:text-slate-400">
                  Cached · 6h
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowWhyBriefing((prev) => !prev)}
                  aria-expanded={showWhyBriefing}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                    showWhyBriefing
                      ? 'border-sky-400/50 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-200'
                      : 'border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Info className="w-3 h-3" />
                  <span>Why am I seeing this?</span>
                  {showWhyBriefing ? (
                    <ChevronUp className="w-3 h-3" />
                  ) : (
                    <ChevronDown className="w-3 h-3" />
                  )}
                </button>
              </div>
            </div>

            {showWhyBriefing && (
              <div className="mb-4 rounded-lg border border-slate-200/90 dark:border-sky-400/18 bg-slate-50/90 dark:bg-[#0B111E]/90 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                    <ShieldCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Selective AI Context Manifest</span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    Focus window: {briefingAudit.availableMinutes}m
                  </span>
                </div>

                {briefingAudit.activeSignals.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Active deterministic signals
                    </p>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                      {briefingAudit.activeSignals.join(' · ')}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Included in briefing ({briefingAudit.included.length})
                    </p>
                    {briefingAudit.included.length === 0 ? (
                      <p className="text-slate-500 dark:text-slate-400">
                        No approved live data slices right now.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {briefingAudit.included.map((slice) => (
                          <li
                            key={slice.moduleId}
                            className="rounded-md border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-[#10192B]/80 px-2.5 py-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-900 dark:text-slate-100">
                                {slice.label}
                              </span>
                              <span className="font-mono text-[10px] uppercase tracking-wider text-sky-600 dark:text-sky-300">
                                {slice.priority} · {slice.itemCount}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {slice.summary}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Excluded / Protected ({briefingAudit.excluded.length})
                    </p>
                    <ul className="space-y-1 max-h-40 overflow-y-auto pr-1">
                      {briefingAudit.excluded.map((slice) => (
                        <li
                          key={slice.moduleId}
                          className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/60 dark:border-slate-800/70 last:border-b-0"
                        >
                          <span className="text-slate-700 dark:text-slate-300 truncate">
                            {slice.label}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                            {EXCLUSION_LABELS[slice.reason]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Helios only shares active, permission-approved modules with AI.
                  </span>
                  <button
                    type="button"
                    onClick={onOpenControls}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Adjust AI &amp; Priorities</span>
                  </button>
                </div>
              </div>
            )}

            {isLoadingBriefing ? (
              <div className="space-y-3 animate-pulse py-2">
                <div className="h-5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800/80" />
                <div className="h-4 w-5/6 rounded bg-slate-100 dark:bg-slate-800/80" />
              </div>
            ) : !briefingHasApprovedData ? (
              <div className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Briefing is standing by per your AI privacy or pause settings—no data is being
                  sent to AI while active briefing modules are paused or restricted.
                </p>
                <button
                  type="button"
                  onClick={onOpenControls}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/10 whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Open AI &amp; Priorities</span>
                </button>
              </div>
            ) : briefingError ? (
              <div
                role="status"
                className="rounded-lg border border-amber-500/25 bg-amber-500/5 dark:bg-amber-500/8 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      AI Briefing Temporarily Unavailable
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {sanitizeAiErrorMessage(briefingError)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Your Classroom deadlines, GATE revisions, and Registered Countdowns below
                      remain live.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRefreshBriefing}
                  disabled={isLoadingBriefing}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-sky-400/50 transition-colors whitespace-nowrap shrink-0 self-start"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Brief</span>
                </button>
              </div>
            ) : briefing ? (
              <div className="space-y-4">
                <div>
                  <p className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                    {briefing.headline}
                  </p>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {briefing.focusSummary}
                  </p>
                </div>

                {briefing.topPriorities.length > 0 && (
                  <div className="divide-y divide-slate-100 dark:divide-cyan-400/10 border-t border-slate-100 dark:border-cyan-400/10">
                    {briefing.topPriorities.map((item, index) => (
                      <div
                        key={`${item.title}-${index}`}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white">
                            <span className="font-mono tabular-nums text-sky-600 dark:text-cyan-400 mr-2">
                              0{index + 1}.
                            </span>
                            {item.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 pl-7">
                            {item.reason}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 pl-7 sm:pl-0 shrink-0">
                          <span className="text-xs font-mono tabular-nums text-sky-700 dark:text-cyan-300 whitespace-nowrap">
                            {item.suggestedBlock}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onPlanStudyBlock(
                                buildStudyProposalFromBriefingItem(item, calendarEvents)
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 transition-colors whitespace-nowrap"
                          >
                            <CalendarClock className="w-3 h-3" />
                            <span>Plan Block</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {briefing.tip && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-cyan-400/10">
                    Helios note: {briefing.tip}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Standing by, Boss. Click Refresh Brief above to compile today’s priorities from your
                permission-approved modules.
              </p>
            )}
          </motion.section>

          {/* Unified Action Queue (3 Clean Tabs instead of Stacked Boxes) */}
          <section className="hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-cyan-400/15 flex flex-wrap items-center justify-between gap-3">
              {/* Segmented Queue Switcher */}
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/60 dark:border-cyan-400/15 max-w-full overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setQueueTab('deadlines')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    queueTab === 'deadlines'
                      ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Deadlines ({upcomingTimeline.length + pendingQuickTasks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setQueueTab('mail_dates')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    queueTab === 'mail_dates'
                      ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Mail Dates ({extractedEmailDates.length})
                </button>
                <button
                  type="button"
                  onClick={() => setQueueTab('gate_revisions')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    queueTab === 'gate_revisions'
                      ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                      : dueGateRevisions.length > 0
                      ? 'text-amber-600 dark:text-amber-400 hover:text-amber-700'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  GATE Due ({dueGateRevisions.length})
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    queueTab === 'deadlines'
                      ? 'assignments'
                      : queueTab === 'mail_dates'
                      ? 'inbox'
                      : 'gate'
                  )
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-cyan-400 hover:underline whitespace-nowrap shrink-0"
              >
                <span>Open full view</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Tab 1: Upcoming Classroom Deadlines */}
            {queueTab === 'deadlines' && (
              <>
                {isLoadingWorkspace ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {[0, 1, 2].map((idx) => (
                      <div key={idx} className="px-5 py-4 animate-pulse flex justify-between gap-4">
                        <div className="space-y-2 flex-1">
                          <div className="h-4 w-1/2 bg-slate-200 dark:bg-slate-800 rounded" />
                          <div className="h-3 w-1/3 bg-slate-100 dark:bg-slate-800/70 rounded" />
                        </div>
                        <div className="h-8 w-24 bg-slate-100 dark:bg-slate-800 rounded-lg" />
                      </div>
                    ))}
                  </div>
                ) : upcomingTimeline.length === 0 && pendingQuickTasks.length === 0 ? (
                  <div className="px-6 py-10 text-center">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      No pending Classroom deadlines right now, Boss.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Clean window for GATE CS &amp; DA reps, or press Cmd/Ctrl + K to quick-capture a task.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-cyan-400/10">
                    {upcomingTimeline.map((assignment) => {
                      const urgency = getAssignmentUrgency(assignment, now);
                      const isSynced = syncedSourceIds.has(`assignment:${assignment.id}`);
                      const countdownColor =
                        urgency === 'overdue'
                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                          : urgency === 'urgent'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-sky-700 dark:text-cyan-300';

                      return (
                        <div
                          key={assignment.id}
                          className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-cyan-400/5 transition-colors"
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
                                  aria-label={`Open ${assignment.title} in Classroom`}
                                  className="text-slate-400 hover:text-sky-600 dark:hover:text-cyan-300 shrink-0"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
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
                            <button
                              type="button"
                              onClick={() =>
                                onPlanStudyBlock(
                                  buildStudyProposalFromAssignment(assignment, calendarEvents)
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 transition-colors whitespace-nowrap shrink-0"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              <span>Plan Block</span>
                            </button>

                            {isSynced ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                <CalendarCheck2 className="w-3.5 h-3.5" />
                                On Calendar
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestCalendarCreate(buildDraftFromAssignment(assignment))
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-cyan-400/25 text-slate-700 dark:text-cyan-100 hover:border-sky-500 dark:hover:border-cyan-400 transition-colors whitespace-nowrap shrink-0"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                Add to Calendar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {pendingQuickTasks.map((task) => (
                      <div
                        key={task.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/40 dark:bg-sky-400/[0.03] hover:bg-slate-50/80 dark:hover:bg-cyan-400/5 transition-colors"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => onToggleQuickTask(task.id)}
                            aria-label={`Mark ${task.title} complete`}
                            className="mt-0.5 w-4 h-4 rounded border border-slate-300 dark:border-sky-400/40 hover:border-sky-500 flex items-center justify-center shrink-0"
                          >
                            {task.completed && <Check className="w-3 h-3 text-sky-500" />}
                          </button>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {task.title}
                              </p>
                              <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 shrink-0">
                                Quick Task
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                              {task.dueDateIso
                                ? `Target ${formatDueDateDisplay(task.dueDateIso, task.hasDueTime)}`
                                : 'Captured via Quick Capture'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onPlanStudyBlock(
                                buildStudyProposalFromQuickTask(task, calendarEvents)
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 transition-colors whitespace-nowrap"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            <span>Plan Block</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteQuickTask(task.id)}
                            aria-label={`Delete ${task.title}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* Tab 2: Dates Extracted from Classroom Mail */}
            {queueTab === 'mail_dates' && (
              <>
                {extractedEmailDates.length === 0 ? (
                  <div className="px-6 py-10 text-center">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      No new dates extracted from Classroom emails.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Classroom emails stay strictly isolated from LinkedIn alerts.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-cyan-400/10">
                    {extractedEmailDates.slice(0, 6).map(({ email, analysis }) => {
                      const isSynced = syncedSourceIds.has(`email:${email.id}`);
                      return (
                        <div
                          key={email.id}
                          className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-cyan-400/5 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {analysis?.eventTitle || email.subject}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                              {analysis?.summary}
                            </p>
                            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-cyan-300/80 font-mono tabular-nums">
                              <Mail className="w-3 h-3" />
                              <span>{analysis?.startIso || email.dateDisplay}</span>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isSynced ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                <CalendarCheck2 className="w-3.5 h-3.5" />
                                Added
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestCalendarCreate(
                                    buildDraftFromEmailAnalysis(email, analysis)
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white transition-colors whitespace-nowrap shrink-0"
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                Add Date
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* Tab 3: GATE CS & DA Spaced-Repetition Due Revisions */}
            {queueTab === 'gate_revisions' && (
              <>
                {dueGateRevisions.length === 0 ? (
                  <div className="px-6 py-10 text-center">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                      All GATE CS &amp; DA spaced revisions are up to date.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Mark subjects as Studying or PYQs Solved in the GATE Hub to auto-schedule +3d
                      / +7d / +21d revisions.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-cyan-400/10">
                    {dueGateRevisions.map(({ topic, progress, daysOverdue }) => (
                      <div
                        key={topic.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-cyan-400/5 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {topic.subject} — {topic.title}
                          </p>
                          <p className="text-xs font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
                            {daysOverdue > 0
                              ? `${daysOverdue}d overdue · Stage ${progress.revisionStage}/3`
                              : `Due today · Stage ${progress.revisionStage}/3`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onPlanStudyBlock(
                                buildStudyProposalFromGateTopic(topic, calendarEvents)
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 transition-colors whitespace-nowrap"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            <span>Plan Block</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onMarkGateTopicRevised(topic.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-500 text-white transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Mark Revised</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        {/* Right 4 Columns: Focus Sprint Arc Dial + Unified Calendar/Radar Panel */}
        <div className="lg:col-span-4 space-y-6">
          <FocusTimerCard focus={focus} assignments={assignments} />

          <section className="hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-cyan-400/15 flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/60 dark:border-cyan-400/15">
                <button
                  type="button"
                  onClick={() => setSideTab('calendar')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sideTab === 'calendar'
                      ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Calendar
                </button>
                <button
                  type="button"
                  onClick={() => setSideTab('radar')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    sideTab === 'radar'
                      ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Radar ({opportunities.length})
                </button>
              </div>

              <button
                type="button"
                onClick={() => onNavigate(sideTab === 'calendar' ? 'calendar' : 'opportunities')}
                className="text-xs font-medium text-sky-600 dark:text-cyan-400 hover:underline whitespace-nowrap shrink-0"
              >
                View all
              </button>
            </div>

            {sideTab === 'calendar' ? (
              calendarEvents.length === 0 ? (
                <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
                  Your calendar is clear for now, Boss.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-cyan-400/10">
                  {calendarEvents.slice(0, 5).map((ev) => (
                    <div key={ev.id} className="px-4 py-3">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {ev.summary}
                      </p>
                      <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <Clock className="w-3 h-3 shrink-0 text-sky-500 dark:text-cyan-400/70" />
                        <span className="truncate">
                          {formatCalendarTimeRange(ev.startIso, ev.endIso, ev.isAllDay)}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              )
            ) : opportunities.length === 0 ? (
              <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
                Zero-cost public feeds and LinkedIn extractions appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-cyan-400/10">
                {[...opportunities]
                  .sort(
                    (a, b) =>
                      Number(trackedOpportunityIds.has(b.id)) -
                      Number(trackedOpportunityIds.has(a.id))
                  )
                  .slice(0, 4)
                  .map((opp) => {
                    const isSynced = syncedSourceIds.has(`opportunity:${opp.id}`);
                    return (
                      <div key={opp.id} className="px-4 py-3 space-y-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug line-clamp-1">
                          {opp.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {opp.organizer} ·{' '}
                          <span className="font-mono tabular-nums">{opp.deadlineDisplay}</span>
                        </p>
                        <div className="flex items-center gap-3 pt-0.5">
                          {opp.sourceUrl && (
                            <a
                              href={opp.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-cyan-400 hover:underline"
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
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-cyan-300"
                            >
                              <CalendarPlus className="w-3 h-3" />
                              <span>Calendar</span>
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
