import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Link2, ListChecks, Plus, Sliders, Sparkles, Trash2, X } from 'lucide-react';
import { AUTO_LINK_METRICS, GOAL_DOMAINS } from '../lib/goalProgress';
import type {
  GoalAutoLinkMetric,
  GoalCadence,
  GoalDomain,
  GoalMilestone,
  GoalRecord,
  GoalTrackingMode,
} from '../types/goals';

interface GoalModalProps {
  open: boolean;
  editingGoal: GoalRecord | null;
  currencySymbol: string;
  onClose: () => void;
  onSave: (goal: GoalRecord) => void;
}

interface QuickGoalPreset {
  label: string;
  title: string;
  domain: GoalDomain;
  trackingMode: GoalTrackingMode;
  autoMetric?: GoalAutoLinkMetric;
  targetValue: number;
  unit: string;
  cadence: GoalCadence;
}

const QUICK_PRESETS: QuickGoalPreset[] = [
  {
    label: '4 workouts / week',
    title: 'Complete 4 workouts per week',
    domain: 'fitness',
    trackingMode: 'auto_linked',
    autoMetric: 'workouts_weekly',
    targetValue: 4,
    unit: 'workouts',
    cadence: 'weekly',
  },
  {
    label: '15 focus sprints / month',
    title: 'Log 15 focus sessions this month',
    domain: 'focus',
    trackingMode: 'auto_linked',
    autoMetric: 'focus_sessions_monthly',
    targetValue: 15,
    unit: 'sessions',
    cadence: 'monthly',
  },
  {
    label: 'Monthly spend cap',
    title: 'Keep monthly expenses under budget cap',
    domain: 'finance',
    trackingMode: 'auto_linked',
    autoMetric: 'finance_monthly_spend_cap',
    targetValue: 5000,
    unit: '₹',
    cadence: 'monthly',
  },
  {
    label: '5 GATE chapters',
    title: 'Complete 5 GATE CS & DA chapters',
    domain: 'gate',
    trackingMode: 'auto_linked',
    autoMetric: 'gate_chapters_completed',
    targetValue: 5,
    unit: 'chapters',
    cadence: 'ongoing',
  },
  {
    label: '10 chess games / week',
    title: 'Play 10 chess games per week',
    domain: 'chess',
    trackingMode: 'auto_linked',
    autoMetric: 'chess_games_played',
    targetValue: 10,
    unit: 'games',
    cadence: 'weekly',
  },
  {
    label: '12 books completed',
    title: 'Complete 12 books in Reading Library',
    domain: 'reading',
    trackingMode: 'auto_linked',
    autoMetric: 'books_completed',
    targetValue: 12,
    unit: 'books',
    cadence: 'ongoing',
  },
  {
    label: '500 pages read',
    title: 'Read 500 pages across my bookshelf',
    domain: 'reading',
    trackingMode: 'auto_linked',
    autoMetric: 'pages_read',
    targetValue: 500,
    unit: 'pages',
    cadence: 'ongoing',
  },
];

export function GoalModal({
  open,
  editingGoal,
  currencySymbol,
  onClose,
  onSave,
}: GoalModalProps) {
  const [title, setTitle] = useState('');
  const [domain, setDomain] = useState<GoalDomain>('gate');
  const [trackingMode, setTrackingMode] = useState<GoalTrackingMode>('auto_linked');
  const [autoMetric, setAutoMetric] = useState<GoalAutoLinkMetric>('gate_chapters_completed');
  const [cadence, setCadence] = useState<GoalCadence>('ongoing');
  const [targetValue, setTargetValue] = useState('5');
  const [currentValue, setCurrentValue] = useState('0');
  const [unit, setUnit] = useState('chapters');
  const [targetDateIso, setTargetDateIso] = useState('');
  const [milestones, setMilestones] = useState<GoalMilestone[]>([]);
  const [newMilestoneText, setNewMilestoneText] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingGoal) {
      setTitle(editingGoal.title);
      setDomain(editingGoal.domain);
      setTrackingMode(editingGoal.trackingMode);
      setAutoMetric(editingGoal.autoMetric || 'gate_chapters_completed');
      setCadence(editingGoal.cadence);
      setTargetValue(String(editingGoal.targetValue));
      setCurrentValue(String(editingGoal.currentValue));
      setUnit(editingGoal.unit);
      setTargetDateIso(editingGoal.targetDateIso || '');
      setMilestones(editingGoal.milestones || []);
      setNotes(editingGoal.notes || '');
      setNewMilestoneText('');
    } else {
      setTitle('');
      setDomain('gate');
      setTrackingMode('auto_linked');
      setAutoMetric('gate_chapters_completed');
      setCadence('ongoing');
      setTargetValue('5');
      setCurrentValue('0');
      setUnit('chapters');
      setTargetDateIso('');
      setMilestones([]);
      setNotes('');
      setNewMilestoneText('');
    }
  }, [open, editingGoal]);

  const applyPreset = (preset: QuickGoalPreset) => {
    setTitle(preset.title);
    setDomain(preset.domain);
    setTrackingMode(preset.trackingMode);
    if (preset.autoMetric) setAutoMetric(preset.autoMetric);
    setTargetValue(String(preset.targetValue));
    setUnit(preset.autoMetric === 'finance_monthly_spend_cap' ? currencySymbol : preset.unit);
    setCadence(preset.cadence);
  };

  const handleMetricChange = (metricId: GoalAutoLinkMetric) => {
    setAutoMetric(metricId);
    const def = AUTO_LINK_METRICS.find((m) => m.id === metricId);
    if (def) {
      setDomain(def.domain);
      setUnit(metricId === 'finance_monthly_spend_cap' ? currencySymbol : def.defaultUnit);
      setCadence(def.defaultCadence);
      if (!editingGoal) {
        setTargetValue(String(def.defaultTarget));
      }
    }
  };

  const handleAddMilestone = () => {
    const clean = newMilestoneText.trim();
    if (!clean || milestones.length >= 20) return;
    setMilestones((prev) => [
      ...prev,
      {
        id: `ms_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        title: clean.slice(0, 140),
        done: false,
      },
    ]);
    setNewMilestoneText('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;

    const nowIso = new Date().toISOString();
    const parsedTarget = Math.max(
      1,
      trackingMode === 'milestones'
        ? Math.max(1, milestones.length)
        : Number(targetValue) || 1
    );
    const parsedCurrent =
      trackingMode === 'manual_count' ? Math.max(0, Number(currentValue) || 0) : 0;

    const record: GoalRecord = {
      id: editingGoal?.id || `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle.slice(0, 160),
      domain,
      status: editingGoal?.status || 'active',
      cadence,
      trackingMode,
      autoMetric: trackingMode === 'auto_linked' ? autoMetric : undefined,
      targetValue: parsedTarget,
      currentValue: parsedCurrent,
      unit:
        trackingMode === 'milestones'
          ? 'milestones'
          : unit.trim().slice(0, 32) || 'steps',
      targetDateIso: targetDateIso.trim() || undefined,
      milestones: trackingMode === 'milestones' ? milestones : editingGoal?.milestones || [],
      notes: notes.trim().slice(0, 600) || undefined,
      createdAtIso: editingGoal?.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    };

    onSave(record);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingGoal ? 'Edit Goal' : 'New Goal'}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-xl rounded-2xl border border-slate-200/90 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {editingGoal ? 'Edit Goal' : 'Create Unified Goal'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Auto-sync with existing Helios records or track step-by-step milestones.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close goal modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
              {!editingGoal && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Quick Auto-Synced Starters
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 bg-slate-50 dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-500 dark:hover:border-sky-400/50 transition-colors"
                      >
                        <Sparkles className="w-3 h-3 text-sky-500" />
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Goal Title
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  placeholder="e.g. Complete 10 GATE DSA subtopics by Dec 20"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Domain
                  </label>
                  <select
                    value={domain}
                    onChange={(e) => setDomain(e.target.value as GoalDomain)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  >
                    {GOAL_DOMAINS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                        {d.upcoming ? ' (Manual / Milestones)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cadence
                  </label>
                  <select
                    value={cadence}
                    onChange={(e) => setCadence(e.target.value as GoalCadence)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  >
                    <option value="weekly">Weekly habit</option>
                    <option value="monthly">Monthly target</option>
                    <option value="deadline">Target deadline</option>
                    <option value="ongoing">Ongoing milestone</option>
                  </select>
                </div>
              </div>

              {/* Tracking Mode Selector */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Progress Tracking Mode
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'auto_linked' as const, label: 'Auto-Linked', icon: Link2 },
                    { id: 'milestones' as const, label: 'Milestones', icon: ListChecks },
                    { id: 'manual_count' as const, label: 'Manual Count', icon: Sliders },
                  ].map((mode) => {
                    const ModeIcon = mode.icon;
                    const active = trackingMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setTrackingMode(mode.id)}
                        className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition-colors ${
                          active
                            ? 'border-sky-500 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <ModeIcon className="w-3.5 h-3.5" />
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {trackingMode === 'auto_linked' && (
                <div className="p-3.5 rounded-xl border border-sky-500/20 bg-sky-500/5 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Live Helios Metric (Zero Duplicate Logging)
                    </label>
                    <select
                      value={autoMetric}
                      onChange={(e) => handleMetricChange(e.target.value as GoalAutoLinkMetric)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white"
                    >
                      {AUTO_LINK_METRICS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {AUTO_LINK_METRICS.find((m) => m.id === autoMetric)?.description}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {autoMetric === 'finance_monthly_spend_cap' ? 'Spending Cap' : 'Target Value'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100000000}
                        required
                        value={targetValue}
                        onChange={(e) => setTargetValue(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Unit Label
                      </label>
                      <input
                        type="text"
                        value={unit}
                        onChange={(e) => setUnit(e.target.value)}
                        maxLength={32}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              {trackingMode === 'milestones' && (
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#0B111E] space-y-2.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Milestone Checklist ({milestones.length}/20)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newMilestoneText}
                      onChange={(e) => setNewMilestoneText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddMilestone();
                        }
                      }}
                      placeholder="Add a concrete milestone step..."
                      maxLength={140}
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddMilestone}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>
                  {milestones.length > 0 && (
                    <ul className="space-y-1.5 pt-1">
                      {milestones.map((m) => (
                        <li
                          key={m.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#10192B] border border-slate-200/80 dark:border-slate-800 text-xs"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setMilestones((prev) =>
                                prev.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x))
                              )
                            }
                            className="flex items-center gap-2 min-w-0 text-left"
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                m.done
                                  ? 'bg-emerald-500 border-emerald-500 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {m.done && <Check className="w-3 h-3" />}
                            </span>
                            <span
                              className={`truncate ${
                                m.done
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {m.title}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setMilestones((prev) => prev.filter((x) => x.id !== m.id))
                            }
                            aria-label="Remove milestone"
                            className="text-slate-400 hover:text-rose-500 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {trackingMode === 'manual_count' && (
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Current
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000000}
                      value={currentValue}
                      onChange={(e) => setCurrentValue(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Target
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000000}
                      required
                      value={targetValue}
                      onChange={(e) => setTargetValue(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Unit
                    </label>
                    <input
                      type="text"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      maxLength={32}
                      placeholder="books, puzzles..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Optional Target Date
                  </label>
                  <input
                    type="date"
                    value={targetDateIso}
                    onChange={(e) => setTargetDateIso(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Optional Note
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={600}
                    placeholder="Why this matters right now..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200/80 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{editingGoal ? 'Save Changes' : 'Create Goal'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
