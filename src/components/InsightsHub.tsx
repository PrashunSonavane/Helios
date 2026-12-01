import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { buildHeliosContext } from '../lib/contextEngine';
import { computeWeeklyReviewStats } from '../lib/goalProgress';
import { fetchWeeklyReview, sanitizeAiErrorMessage, sendHeliosCommandChat } from '../lib/aiClient';
import {
  readLocalCommandChat,
  readLocalWeeklyReview,
  writeLocalCommandChat,
  writeLocalWeeklyReview,
} from '../lib/goalsStore';
import type { HeliosCommandPreferences } from '../types/helios';
import type {
  Assignment,
  CalendarEventItem,
  ClassroomEmail,
  EmailAnalysis,
  GateTopicProgress,
  RegisteredEvent,
} from '../types/workspace';
import type { FocusSessionRecord, QuickAcademicTask } from '../types/focus';
import type { WorkoutRecord } from '../types/fitness';
import type { FinanceBudgetConfig, FinanceTransaction } from '../types/finance';
import type { ChessGameRecord, ChessProfileConfig } from '../types/chess';
import type { BookRecord } from '../types/library';
import type {
  GoalRecord,
  HeliosCommandMessage,
  ProposedAction,
  WeeklyReviewSynthesis,
} from '../types/goals';
import { ActionPreviewCard } from './ActionPreviewCard';

interface InsightsHubProps {
  assignments: Assignment[];
  quickTasks: QuickAcademicTask[];
  emails: ClassroomEmail[];
  emailAnalyses: Record<string, EmailAnalysis>;
  calendarEvents: CalendarEventItem[];
  gateTopicProgress: Record<string, GateTopicProgress>;
  registeredEvents: RegisteredEvent[];
  focusSessions: FocusSessionRecord[];
  workouts: WorkoutRecord[];
  transactions: FinanceTransaction[];
  financeBudgets: FinanceBudgetConfig;
  goals: GoalRecord[];
  chessGames: ChessGameRecord[];
  chessProfile: ChessProfileConfig | null;
  books: BookRecord[];
  heliosPrefs: HeliosCommandPreferences;
  onExecuteProposedAction: (action: ProposedAction) => void;
  onOpenControls: () => void;
}

const COMMAND_QUICK_PROMPTS = [
  'What should I focus on tomorrow?',
  'How am I progressing toward my goals?',
  'Plan my next 3 days around my upcoming deadlines',
  'Suggest 2 concrete study blocks for this week',
];

export function InsightsHub({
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
  onExecuteProposedAction,
  onOpenControls,
}: InsightsHubProps) {
  const [activeTab, setActiveTab] = useState<'weekly' | 'command'>('weekly');
  const [showAuditDetails, setShowAuditDetails] = useState(false);

  // Weekly Review state
  const [weeklyReview, setWeeklyReview] = useState<WeeklyReviewSynthesis | null>(() =>
    readLocalWeeklyReview()
  );
  const [isLoadingReview, setIsLoadingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Central AI Command Chat state
  const [messages, setMessages] = useState<HeliosCommandMessage[]>(() => readLocalCommandChat());
  const [chatInput, setChatInput] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Action Preview execution & dismissal tracking
  const [executedActionIds, setExecutedActionIds] = useState<Set<string>>(() => new Set());
  const [dismissedActionIds, setDismissedActionIds] = useState<Set<string>>(() => new Set());

  const weeklyStats = useMemo(
    () =>
      computeWeeklyReviewStats(
        {
          assignments,
          quickTasks,
          gateTopicProgress,
          focusSessions,
          workouts,
          transactions,
          financeBudgets,
          registeredEvents,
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
      gateTopicProgress,
      focusSessions,
      workouts,
      transactions,
      financeBudgets,
      registeredEvents,
      goals,
      chessGames,
      chessProfile,
      books,
      heliosPrefs,
    ]
  );

  const commandContext = useMemo(
    () =>
      buildHeliosContext(
        'command_chat',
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

  const handleGenerateWeeklyReview = async () => {
    if (!weeklyStats.hasAnyApprovedData) return;
    setIsLoadingReview(true);
    setReviewError(null);
    try {
      const synthesis = await fetchWeeklyReview(weeklyStats);
      setWeeklyReview(synthesis);
      writeLocalWeeklyReview(synthesis);
    } catch (err) {
      setReviewError(
        sanitizeAiErrorMessage(
          err instanceof Error ? err.message : 'Could not synthesize weekly review right now.'
        )
      );
    } finally {
      setIsLoadingReview(false);
    }
  };

  const handleSendCommand = async (overrideText?: string) => {
    const promptText = (overrideText ?? chatInput).trim();
    if (!promptText || isSendingChat) return;

    const userMsg: HeliosCommandMessage = {
      id: `cmd_u_${Date.now()}`,
      role: 'user',
      content: promptText,
      timestampIso: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg].slice(-24);
    setMessages(nextHistory);
    writeLocalCommandChat(nextHistory);
    setChatInput('');
    setIsSendingChat(true);
    setChatError(null);

    try {
      const result = await sendHeliosCommandChat({
        message: promptText,
        history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        context: commandContext.payload,
      });

      const assistantMsg: HeliosCommandMessage = {
        id: `cmd_a_${Date.now()}`,
        role: 'assistant',
        content: result.reply,
        timestampIso: new Date().toISOString(),
        includedModules: commandContext.payload.includedModules.map((m) => m.label),
        excludedModules: commandContext.payload.excludedModules.map(
          (m) => `${m.label} (${m.reason})`
        ),
        proposedActions: result.proposedActions || [],
      };

      const updated = [...nextHistory, assistantMsg].slice(-30);
      setMessages(updated);
      writeLocalCommandChat(updated);
    } catch (err) {
      setChatError(
        sanitizeAiErrorMessage(
          err instanceof Error ? err.message : 'Helios AI Command could not respond right now.'
        )
      );
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleApproveAction = (edited: ProposedAction) => {
    onExecuteProposedAction(edited);
    setExecutedActionIds((prev) => new Set(prev).add(edited.id));
  };

  const handleDismissAction = (actionId: string) => {
    setDismissedActionIds((prev) => new Set(prev).add(actionId));
  };

  const handleClearChat = () => {
    setMessages([]);
    writeLocalCommandChat([]);
    setChatError(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-sky-600 dark:text-sky-400">
            Command Intelligence
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Weekly Review &amp; AI Command
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Cross-domain 7-day synthesis and context-aware planning strictly across your approved, non-paused modules.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenControls}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-600 dark:text-slate-300 hover:border-sky-400/50 transition-colors self-start sm:self-auto"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>AI Permissions &amp; Pause</span>
        </button>
      </div>

      {/* Mode Switch Tabs */}
      <div className="inline-flex p-1 rounded-xl border border-slate-200/90 dark:border-sky-400/18 bg-slate-100/70 dark:bg-[#0B111E]">
        <button
          type="button"
          onClick={() => setActiveTab('weekly')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'weekly'
              ? 'bg-white dark:bg-[#142038] text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-sky-500" />
          <span>7-Day Weekly Review</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('command')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            activeTab === 'command'
              ? 'bg-white dark:bg-[#142038] text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 text-cyan-500" />
          <span>Helios AI Command</span>
        </button>
      </div>

      {/* ---------- TAB 1: CROSS-DOMAIN WEEKLY REVIEW ---------- */}
      {activeTab === 'weekly' && (
        <div className="space-y-5">
          {/* Deterministic 7-Day Telemetry Cards */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/18 bg-white/95 dark:bg-[#10192B] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Deterministic 7-Day Telemetry
                </h2>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  Window: {weeklyStats.periodStartIso} → {weeklyStats.periodEndIso} · Computed locally from verified records
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateWeeklyReview()}
                disabled={isLoadingReview || !weeklyStats.hasAnyApprovedData}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white disabled:opacity-50 transition-colors self-start sm:self-auto"
              >
                {isLoadingReview ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>
                  {isLoadingReview
                    ? 'Synthesizing...'
                    : weeklyReview
                    ? 'Refresh Weekly Review'
                    : 'Generate Weekly Review'}
                </span>
              </button>
            </div>

            {weeklyStats.includedModules.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No permission-approved modules have logged data yet.
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Log a focus session, GATE chapter, workout, goal, or sync Google Classroom — or enable AI sharing in AI &amp; Priorities.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                {weeklyStats.includedModules.map((mod) => (
                  <div
                    key={mod.moduleId}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] p-3.5"
                  >
                    <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      {mod.label}
                    </p>
                    <p className="font-mono text-lg font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                      {mod.primaryMetric}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                      {mod.secondaryDetail}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Honest Data Grounding & Privacy Audit Disclosure */}
            <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowAuditDetails((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>
                    Data Grounding Audit: {weeklyStats.includedModules.length} included ·{' '}
                    {weeklyStats.excludedModules.length} excluded
                  </span>
                </span>
                {showAuditDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {showAuditDetails && (
                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 space-y-1.5">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Contributing Modules
                    </p>
                    {weeklyStats.includedModules.length === 0 ? (
                      <p className="text-slate-500">None currently eligible.</p>
                    ) : (
                      weeklyStats.includedModules.map((m) => (
                        <p key={m.moduleId} className="text-slate-700 dark:text-slate-300">
                          <span className="font-medium">{m.label}:</span> {m.primaryMetric} ({m.secondaryDetail})
                        </p>
                      ))
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] p-3 space-y-1.5">
                    <p className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                      <span>Excluded Modules (Not Sent to AI)</span>
                    </p>
                    {weeklyStats.excludedModules.length === 0 ? (
                      <p className="text-slate-500">All live modules contributed.</p>
                    ) : (
                      weeklyStats.excludedModules.map((ex) => (
                        <p key={ex.moduleId} className="text-slate-500 dark:text-slate-400">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {ex.label}
                          </span>{' '}
                          — {ex.detail}
                        </p>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {reviewError && (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
              {reviewError}
            </div>
          )}

          {/* Grounded Gemini Synthesis + Closed-Loop Action Proposals */}
          {weeklyReview && (
            <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/20 bg-white/95 dark:bg-[#10192B] p-5 space-y-5">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-sky-600 dark:text-sky-400">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Grounded 7-Day Synthesis</span>
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    Generated {new Date(weeklyReview.generatedAtIso).toLocaleString()}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {weeklyReview.headline}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {weeklyReview.summary}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 space-y-2">
                  <h4 className="text-xs font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Verified Momentum &amp; Wins
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                    {weeklyReview.wins.map((w, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-4 space-y-2">
                  <h4 className="text-xs font-mono uppercase tracking-wider text-sky-700 dark:text-sky-300">
                    Constructive Next-Week Focus
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                    {weeklyReview.focusAreas.map((f, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0 mt-1.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Proposed Closed-Loop Actions */}
              {weeklyReview.proposedActions.filter((a) => !dismissedActionIds.has(a.id)).length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Proposed Next Actions (Review &amp; Edit Before Executing)
                    </h4>
                  </div>
                  <div className="space-y-2.5">
                    {weeklyReview.proposedActions
                      .filter((a) => !dismissedActionIds.has(a.id))
                      .map((act) => (
                        <ActionPreviewCard
                          key={act.id}
                          action={act}
                          executed={executedActionIds.has(act.id)}
                          onApprove={handleApproveAction}
                          onDismiss={handleDismissAction}
                        />
                      ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-400 dark:text-slate-500 pt-1">
                Based solely on: {weeklyReview.includedModuleLabels.join(', ') || 'approved modules'}.
                {weeklyReview.excludedModuleLabels.length > 0
                  ? ` Excluded: ${weeklyReview.excludedModuleLabels.join(', ')}.`
                  : ''}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ---------- TAB 2: CENTRAL HELIOS AI COMMAND CHAT ---------- */}
      {activeTab === 'command' && (
        <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/20 bg-white/95 dark:bg-[#10192B] overflow-hidden flex flex-col">
          {/* Context Boundary Banner */}
          <div className="px-4 py-3 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="font-medium">Active Context:</span>
              {commandContext.payload.includedModules.length > 0 ? (
                <span>
                  {commandContext.payload.includedModules.map((m) => m.label).join(' · ')}
                </span>
              ) : (
                <span className="text-amber-600 dark:text-amber-400">
                  No active modules with data shared
                </span>
              )}
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-500 transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear thread</span>
              </button>
            )}
          </div>

          {/* Conversation Thread */}
          <div className="p-4 sm:p-5 space-y-4 min-h-[340px] max-h-[560px] overflow-y-auto">
            {messages.length === 0 ? (
              <div className="py-8 text-center space-y-4">
                <div className="space-y-1 max-w-md mx-auto">
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Central Helios AI Command
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Ask tactical questions across your approved domains. Whenever Helios recommends a study block, focus sprint, or goal, you’ll get an editable Action Preview Card before anything is saved.
                  </p>
                </div>

                <div className="flex flex-wrap justify-center gap-2 max-w-2xl mx-auto">
                  {COMMAND_QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void handleSendCommand(q)}
                      className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-sky-400/20 bg-slate-50 dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-500 dark:hover:border-sky-400/50 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  } gap-2`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 font-medium'
                        : 'border border-slate-200/90 dark:border-sky-400/18 bg-slate-50/80 dark:bg-[#0B111E] text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {msg.content}
                    {msg.role === 'assistant' && msg.includedModules && msg.includedModules.length > 0 && (
                      <p className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[10px] font-mono text-slate-400">
                        Grounded in: {msg.includedModules.join(', ')}
                      </p>
                    )}
                  </div>

                  {msg.role === 'assistant' &&
                    msg.proposedActions &&
                    msg.proposedActions.filter((a) => !dismissedActionIds.has(a.id)).length > 0 && (
                      <div className="w-full max-w-[95%] sm:max-w-[88%] space-y-2">
                        {msg.proposedActions
                          .filter((a) => !dismissedActionIds.has(a.id))
                          .map((act) => (
                            <ActionPreviewCard
                              key={act.id}
                              action={act}
                              executed={executedActionIds.has(act.id)}
                              onApprove={handleApproveAction}
                              onDismiss={handleDismissAction}
                            />
                          ))}
                      </div>
                    )}
                </div>
              ))
            )}

            {isSendingChat && (
              <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-sky-400/20 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-500 dark:text-slate-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-500" />
                <span>Helios is checking your approved context...</span>
              </div>
            )}

            {chatError && (
              <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
                {chatError}
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendCommand();
            }}
            className="p-3.5 border-t border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder='Ask Helios — e.g. "Plan my next 3 days around my upcoming deadlines"'
              maxLength={1200}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
            />
            <button
              type="submit"
              disabled={isSendingChat || !chatInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white disabled:opacity-45 transition-colors shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
