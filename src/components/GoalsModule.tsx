import { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  Link2,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  SlidersHorizontal,
  Target,
  Trash2,
} from 'lucide-react';
import {
  GOAL_DOMAINS,
  GOAL_DOMAIN_MAP,
  computeGoalProgress,
  type HeliosRecordsSnapshot,
} from '../lib/goalProgress';
import type { ModuleControlState } from '../types/helios';
import type { GoalDomain, GoalRecord, GoalStatus } from '../types/goals';
import { GoalModal } from './GoalModal';

interface GoalsModuleProps {
  goals: GoalRecord[];
  records: HeliosRecordsSnapshot;
  moduleControl: ModuleControlState;
  onSaveGoal: (goal: GoalRecord) => void;
  onDeleteGoal: (goalId: string) => void;
  onOpenControls: () => void;
}

const STATUS_TABS: Array<{ id: GoalStatus; label: string }> = [
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'completed', label: 'Completed' },
  { id: 'archived', label: 'Archived' },
];

export function GoalsModule({
  goals,
  records,
  moduleControl,
  onSaveGoal,
  onDeleteGoal,
  onOpenControls,
}: GoalsModuleProps) {
  const [statusFilter, setStatusFilter] = useState<GoalStatus>('active');
  const [domainFilter, setDomainFilter] = useState<GoalDomain | 'all'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalRecord | null>(null);
  const [quickMilestoneInputs, setQuickMilestoneInputs] = useState<Record<string, string>>({});

  const summary = useMemo(() => {
    const active = goals.filter((g) => g.status === 'active');
    const paused = goals.filter((g) => g.status === 'paused');
    const completed = goals.filter((g) => g.status === 'completed');
    const autoLinked = active.filter((g) => g.trackingMode === 'auto_linked').length;
    const totalMilestonesDone = goals.reduce(
      (sum, g) => sum + g.milestones.filter((m) => m.done).length,
      0
    );
    return {
      activeCount: active.length,
      pausedCount: paused.length,
      completedCount: completed.length,
      autoLinked,
      totalMilestonesDone,
    };
  }, [goals]);

  const filteredGoals = useMemo(() => {
    return goals.filter((g) => {
      if (g.status !== statusFilter) return false;
      if (domainFilter !== 'all' && g.domain !== domainFilter) return false;
      return true;
    });
  }, [goals, statusFilter, domainFilter]);

  const handleSetStatus = (goal: GoalRecord, nextStatus: GoalStatus) => {
    onSaveGoal({
      ...goal,
      status: nextStatus,
      updatedAtIso: new Date().toISOString(),
    });
  };

  const handleToggleMilestone = (goal: GoalRecord, milestoneId: string) => {
    const nextMilestones = goal.milestones.map((m) =>
      m.id === milestoneId ? { ...m, done: !m.done } : m
    );
    onSaveGoal({
      ...goal,
      milestones: nextMilestones,
      updatedAtIso: new Date().toISOString(),
    });
  };

  const handleQuickAddMilestone = (goal: GoalRecord) => {
    const text = (quickMilestoneInputs[goal.id] || '').trim();
    if (!text || goal.milestones.length >= 20) return;
    onSaveGoal({
      ...goal,
      milestones: [
        ...goal.milestones,
        {
          id: `ms_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          title: text.slice(0, 140),
          done: false,
        },
      ],
      updatedAtIso: new Date().toISOString(),
    });
    setQuickMilestoneInputs((prev) => ({ ...prev, [goal.id]: '' }));
  };

  const handleStepManualCount = (goal: GoalRecord, delta: number) => {
    const nextVal = Math.max(0, Math.round((goal.currentValue + delta) * 100) / 100);
    onSaveGoal({
      ...goal,
      currentValue: nextVal,
      updatedAtIso: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-sky-600 dark:text-sky-400">
            Unified Cross-Domain Layer
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Goals &amp; Habits
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Auto-sync targets directly with Fitness, Focus, GATE, Finance &amp; Academics — or pause anytime without guilt.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenControls}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-600 dark:text-slate-300 hover:border-sky-400/50 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>AI &amp; Priorities</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingGoal(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Goal</span>
          </button>
        </div>
      </div>

      {/* Calm Guilt-Free Paused Banner */}
      {moduleControl.status === 'paused' && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-sky-400/20 bg-slate-50/80 dark:bg-[#10192B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-white">
              Goals &amp; Habits is currently paused in Helios AI.
            </span>{' '}
            Your goals remain saved and live here, and are calmly omitted from Daily Briefings and Weekly Reviews until you resume.
          </div>
          <button
            type="button"
            onClick={onOpenControls}
            className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline shrink-0 self-start sm:self-auto"
          >
            Resume in AI &amp; Priorities
          </button>
        </div>
      )}

      {/* 4-Column Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/16 bg-white/90 dark:bg-[#10192B] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Active Goals</p>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {summary.activeCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {summary.completedCount} completed overall
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/16 bg-white/90 dark:bg-[#10192B] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Auto-Synced</p>
          <p className="font-mono text-2xl font-bold text-sky-600 dark:text-sky-400 mt-1 tabular-nums">
            {summary.autoLinked}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Live from Helios modules
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/16 bg-white/90 dark:bg-[#10192B] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Milestones Done</p>
          <p className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {summary.totalMilestonesDone}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Checklist steps completed
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/16 bg-white/90 dark:bg-[#10192B] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Paused</p>
          <p className="font-mono text-2xl font-bold text-slate-700 dark:text-slate-300 mt-1 tabular-nums">
            {summary.pausedCount}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Guilt-free · resume anytime
          </p>
        </div>
      </div>

      {/* Filters Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl border border-slate-200/90 dark:border-sky-400/16 bg-slate-100/70 dark:bg-[#0B111E] self-start">
          {STATUS_TABS.map((tab) => {
            const count = goals.filter((g) => g.status === tab.id).length;
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  active
                    ? 'bg-white dark:bg-[#142038] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.label} <span className="font-mono opacity-70 ml-1">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setDomainFilter('all')}
            className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
              domainFilter === 'all'
                ? 'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-300 font-medium'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-slate-300'
            }`}
          >
            All Domains
          </button>
          {GOAL_DOMAINS.map((d) => {
            const active = domainFilter === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDomainFilter(d.id)}
                className={`px-2.5 py-1 text-xs rounded-lg border transition-colors ${
                  active
                    ? 'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-300 font-medium'
                    : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:border-slate-300'
                }`}
              >
                {d.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Goals Grid or Empty State */}
      {filteredGoals.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-sky-400/20 bg-white/70 dark:bg-[#10192B]/60 p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center mx-auto">
            <Target className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              {statusFilter === 'active'
                ? 'No active goals in this view yet'
                : `No ${statusFilter} goals`}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Create an auto-synced goal (like 4 workouts/week, 15 focus sessions/month, or a monthly spending cap) so Helios updates progress automatically as you live your week.
            </p>
          </div>
          {statusFilter === 'active' && (
            <button
              type="button"
              onClick={() => {
                setEditingGoal(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create First Goal</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredGoals.map((goal) => {
            const progress = computeGoalProgress(goal, records);
            const domainMeta = GOAL_DOMAIN_MAP[goal.domain] || GOAL_DOMAIN_MAP.personal;
            const barColor =
              goal.status === 'paused' || goal.status === 'archived'
                ? 'bg-slate-400 dark:bg-slate-600'
                : progress.isCapMetric
                ? progress.isCapWithin
                  ? 'bg-emerald-500'
                  : 'bg-amber-500'
                : progress.isMet
                ? 'bg-emerald-500'
                : 'bg-sky-500';

            return (
              <div
                key={goal.id}
                className="rounded-2xl border border-slate-200/90 dark:border-sky-400/18 bg-white/95 dark:bg-[#10192B] p-4 sm:p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Row: Domain + Cadence + Actions */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${domainMeta.accentClass}`}
                      >
                        {domainMeta.label}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 capitalize">
                        {goal.cadence}
                      </span>
                      {progress.isAutoLinked && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300">
                          <Link2 className="w-2.5 h-2.5" />
                          <span>Auto-synced</span>
                        </span>
                      )}
                      {goal.status === 'paused' && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          Paused · guilt-free
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGoal(goal);
                          setModalOpen(true);
                        }}
                        aria-label="Edit goal"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-sky-500 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGoal(goal.id)}
                        aria-label="Delete goal"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Title & Optional Target Date */}
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white leading-snug">
                      {goal.title}
                    </h3>
                    {goal.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        {goal.notes}
                      </p>
                    )}
                    {goal.targetDateIso && (
                      <p className="text-[11px] font-mono text-slate-400 mt-1">
                        Target date: {goal.targetDateIso}
                      </p>
                    )}
                  </div>

                  {/* Deterministic Progress Meter */}
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        {progress.displayValue}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {progress.percent}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${Math.max(progress.percent > 0 ? 4 : 0, progress.percent)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {progress.detailLabel}
                    </p>
                  </div>

                  {/* Manual Counter Controls */}
                  {goal.trackingMode === 'manual_count' && goal.status === 'active' && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleStepManualCount(goal, -1)}
                        disabled={goal.currentValue <= 0}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400 disabled:opacity-40"
                      >
                        <Minus className="w-3 h-3" />
                        <span>1</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStepManualCount(goal, 1)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Log +1 {goal.unit}</span>
                      </button>
                    </div>
                  )}

                  {/* Interactive Milestones Checklist */}
                  {goal.trackingMode === 'milestones' && (
                    <div className="space-y-1.5 pt-1">
                      {goal.milestones.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleToggleMilestone(goal, m.id)}
                          className="w-full flex items-center gap-2 text-left text-xs py-1 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-[#0B111E] transition-colors"
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              m.done
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {m.done && <Check className="w-3 h-3" />}
                          </span>
                          <span
                            className={
                              m.done
                                ? 'line-through text-slate-400'
                                : 'text-slate-700 dark:text-slate-200'
                            }
                          >
                            {m.title}
                          </span>
                        </button>
                      ))}

                      {goal.status === 'active' && goal.milestones.length < 20 && (
                        <div className="flex gap-1.5 pt-1">
                          <input
                            type="text"
                            value={quickMilestoneInputs[goal.id] || ''}
                            onChange={(e) =>
                              setQuickMilestoneInputs((prev) => ({
                                ...prev,
                                [goal.id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickAddMilestone(goal);
                              }
                            }}
                            placeholder="Add milestone..."
                            maxLength={140}
                            className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-400"
                          />
                          <button
                            type="button"
                            onClick={() => handleQuickAddMilestone(goal)}
                            className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400"
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Calm State Controls */}
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800/80 flex flex-wrap items-center gap-2 text-xs">
                  {goal.status === 'active' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSetStatus(goal, 'completed')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 font-medium transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Complete</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetStatus(goal, 'paused')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700/80 font-medium transition-colors"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetStatus(goal, 'archived')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors ml-auto"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive</span>
                      </button>
                    </>
                  )}

                  {goal.status !== 'active' && (
                    <button
                      type="button"
                      onClick={() => handleSetStatus(goal, 'active')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 font-medium transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume as Active</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <GoalModal
        open={modalOpen}
        editingGoal={editingGoal}
        currencySymbol={records.financeBudgets.currencySymbol || '₹'}
        onClose={() => {
          setModalOpen(false);
          setEditingGoal(null);
        }}
        onSave={onSaveGoal}
      />
    </div>
  );
}
