import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Bookmark,
  Clock,
  Copy,
  Dumbbell,
  Edit3,
  Flame,
  Info,
  Loader2,
  Lock,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import { fetchFitnessInsights, sanitizeAiErrorMessage } from '../lib/aiClient';
import {
  BUILT_IN_TEMPLATES,
  MUSCLE_GROUP_LABELS,
  WORKOUT_FORMAT_LABELS,
  computeFitnessAnalytics,
  formatPacePerKm,
  toKm,
} from '../lib/fitnessAnalytics';
import type {
  BodyMeasurementEntry,
  CustomExerciseDef,
  ExerciseLog,
  FitnessAiInsight,
  MuscleGroup,
  WorkoutFormat,
  WorkoutRecord,
  WorkoutTemplate,
} from '../types/fitness';
import type { ModuleControlState } from '../types/helios';
import { BmiScreeningCard } from './BmiScreeningCard';
import { FitnessCharts } from './FitnessCharts';
import { WorkoutLoggerModal } from './WorkoutLoggerModal';

interface FitnessModuleProps {
  workouts: WorkoutRecord[];
  customTemplates: WorkoutTemplate[];
  customExercises: CustomExerciseDef[];
  measurements: BodyMeasurementEntry[];
  moduleControl: ModuleControlState;
  onSaveWorkout: (workout: WorkoutRecord, saveAsTemplateName?: string) => void;
  onDeleteWorkout: (id: string) => void;
  onDeleteTemplate: (id: string) => void;
  onAddCustomExercise: (ex: CustomExerciseDef) => void;
  onDeleteCustomExercise: (id: string) => void;
  onSaveMeasurement: (entry: BodyMeasurementEntry) => void;
  onDeleteMeasurement: (id: string) => void;
  onOpenControls: () => void;
  onEnableFitnessAi: () => void;
}

type FitnessTab = 'overview' | 'history' | 'templates' | 'bmi';

function summarizeExerciseLine(ex: ExerciseLog): string {
  if (ex.format === 'strength') {
    const sets = ex.sets || [];
    if (sets.length === 0) return ex.name;
    const maxSet = sets.reduce((best, s) => (s.weight > best.weight ? s : best), sets[0]);
    return `${ex.name}: ${sets.length}×${maxSet.reps} @ ${maxSet.weight}${maxSet.unit}`;
  }
  if (ex.format === 'cardio') {
    const dist = ex.distance ? `${ex.distance} ${ex.distanceUnit || 'km'}` : null;
    const dur = ex.durationMinutes ? `${ex.durationMinutes}m` : null;
    const pace =
      ex.distance && ex.durationMinutes
        ? formatPacePerKm(toKm(ex.distance, ex.distanceUnit || 'km'), ex.durationMinutes)
        : null;
    return [ex.name, dist, dur, pace].filter(Boolean).join(' · ');
  }
  const parts: string[] = [];
  if (ex.setCount) parts.push(`${ex.setCount} sets`);
  if (ex.reps) parts.push(`${ex.reps} reps`);
  if (ex.holdSeconds) parts.push(`${ex.holdSeconds}s hold`);
  return parts.length > 0 ? `${ex.name}: ${parts.join(' · ')}` : ex.name;
}

export function FitnessModule({
  workouts,
  customTemplates,
  customExercises,
  measurements,
  moduleControl,
  onSaveWorkout,
  onDeleteWorkout,
  onDeleteTemplate,
  onAddCustomExercise,
  onDeleteCustomExercise,
  onSaveMeasurement,
  onDeleteMeasurement,
  onOpenControls,
  onEnableFitnessAi,
}: FitnessModuleProps) {
  const [activeTab, setActiveTab] = useState<FitnessTab>('overview');
  const [historyFilter, setHistoryFilter] = useState<'all' | WorkoutFormat>('all');

  // Logger Modal State
  const [loggerOpen, setLoggerOpen] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState<WorkoutRecord | null>(null);
  const [startingTemplate, setStartingTemplate] = useState<WorkoutTemplate | null>(null);
  const [duplicateMode, setDuplicateMode] = useState(false);

  // Custom Exercise Manager Form (in Templates & Exercises tab)
  const [customExName, setCustomExName] = useState('');
  const [customExFormat, setCustomExFormat] = useState<WorkoutFormat>('strength');
  const [customExGroup, setCustomExGroup] = useState<MuscleGroup>('full_body');

  // Opt-in AI Fitness Insights State
  const [aiInsight, setAiInsight] = useState<FitnessAiInsight | null>(null);
  const [isLoadingInsight, setIsLoadingInsight] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);

  const analytics = useMemo(() => computeFitnessAnalytics(workouts), [workouts]);

  const sortedWorkouts = useMemo(
    () =>
      [...workouts].sort(
        (a, b) => b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
      ),
    [workouts]
  );

  const filteredHistory = useMemo(() => {
    if (historyFilter === 'all') return sortedWorkouts;
    return sortedWorkouts.filter((w) => w.primaryFormat === historyFilter);
  }, [sortedWorkouts, historyFilter]);

  const allTemplates = useMemo(
    () => [...customTemplates, ...BUILT_IN_TEMPLATES],
    [customTemplates]
  );

  const openBlankLogger = () => {
    setEditingWorkout(null);
    setStartingTemplate(null);
    setDuplicateMode(false);
    setLoggerOpen(true);
  };

  const openEditWorkout = (workout: WorkoutRecord) => {
    setEditingWorkout(workout);
    setStartingTemplate(null);
    setDuplicateMode(false);
    setLoggerOpen(true);
  };

  const openRepeatWorkout = (workout: WorkoutRecord) => {
    setEditingWorkout(workout);
    setStartingTemplate(null);
    setDuplicateMode(true);
    setLoggerOpen(true);
  };

  const openFromTemplate = (tpl: WorkoutTemplate) => {
    setEditingWorkout(null);
    setStartingTemplate(tpl);
    setDuplicateMode(false);
    setLoggerOpen(true);
  };

  const handleGenerateInsight = async () => {
    if (!moduleControl.allowAiAccess || sortedWorkouts.length === 0) return;
    setIsLoadingInsight(true);
    setInsightError(null);
    try {
      const result = await fetchFitnessInsights({
        summary: {
          totalWorkouts: analytics.totalWorkouts,
          weeklyWorkoutCount: analytics.weeklyWorkoutCount,
          weeklyDurationMinutes: analytics.weeklyDurationMinutes,
          weeklyStrengthVolumeKg: analytics.weeklyStrengthVolumeKg,
          weeklyCardioKm: analytics.weeklyCardioKm,
          activeStreakDays: analytics.activeStreakDays,
        },
        recentWorkouts: sortedWorkouts.slice(0, 12).map((w) => ({
          dateIso: w.dateIso,
          title: w.title,
          primaryFormat: w.primaryFormat,
          durationMinutes: w.durationMinutes,
          exercises: w.exercises.map((ex) => summarizeExerciseLine(ex)),
        })),
      });
      setAiInsight(result);
    } catch (err) {
      setInsightError(sanitizeAiErrorMessage(err instanceof Error ? err.message : String(err)));
    } finally {
      setIsLoadingInsight(false);
    }
  };

  const handleCreateCustomExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = customExName.trim();
    if (!clean) return;
    onAddCustomExercise({
      id: `cex_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: clean,
      format: customExFormat,
      muscleGroup: customExFormat === 'cardio' ? 'cardio' : customExGroup,
    });
    setCustomExName('');
  };

  const isPaused = moduleControl.status === 'paused';

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              Fitness &amp; Workouts
            </h2>
            <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded border border-slate-200 dark:border-sky-400/25 bg-slate-50 dark:bg-[#10192B] text-slate-600 dark:text-sky-300">
              {moduleControl.priority} priority
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Format-adaptive training logs, deterministic progression analytics, and body screening.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sortedWorkouts.length > 0 && (
            <button
              type="button"
              onClick={() => openRepeatWorkout(sortedWorkouts[0])}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-sky-500" />
              <span>Repeat Last</span>
            </button>
          )}
          <button
            type="button"
            onClick={openBlankLogger}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Log Workout</span>
          </button>
        </div>
      </div>

      {/* Calm, Zero-Guilt Paused Banner */}
      {isPaused && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#10192B] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <PauseCircle className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              Fitness is currently paused in Helios Controls—excluded from Daily Briefings while you
              focus on other priorities. You can still log sessions anytime.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenControls}
            className="text-sky-600 dark:text-sky-400 font-medium hover:underline"
          >
            Adjust Controls
          </button>
        </div>
      )}

      {/* 4-Column HUD Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">This Week</span>
            <Dumbbell className="w-3.5 h-3.5 text-sky-500" />
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {analytics.weeklyWorkoutCount}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {analytics.totalWorkouts} total logged
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Weekly Time</span>
            <Clock className="w-3.5 h-3.5 text-cyan-500" />
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {analytics.weeklyDurationMinutes}m
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {analytics.weeklyCardioKm > 0
              ? `${analytics.weeklyCardioKm} km cardio`
              : analytics.weeklyStrengthVolumeKg > 0
              ? `${analytics.weeklyStrengthVolumeKg.toLocaleString()} kg volume`
              : 'Rolling 7-day window'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Active Streak</span>
            <Flame className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {analytics.activeStreakDays}d
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {analytics.lastWorkoutDateIso
              ? `Last: ${analytics.lastWorkoutDateIso}`
              : 'Ready when you are'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider">Personal Records</span>
            <Trophy className="w-3.5 h-3.5 text-emerald-500" />
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {analytics.personalRecords.length}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Unit-verified benchmarks
          </p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div
        className="flex items-center gap-1.5 border-b border-slate-200/80 dark:border-sky-400/15 overflow-x-auto pb-px"
        role="tablist"
      >
        {(
          [
            { id: 'overview', label: 'Overview & Charts', icon: Activity },
            { id: 'history', label: `Workout Log (${sortedWorkouts.length})`, icon: Dumbbell },
            { id: 'templates', label: 'Templates & Library', icon: Bookmark },
            { id: 'bmi', label: 'BMI & Measurements', icon: Scale },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
                active
                  ? 'border-sky-500 dark:border-sky-400 text-sky-700 dark:text-sky-300'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & CHARTS */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <FitnessCharts workouts={workouts} analytics={analytics} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Personal Records Card */}
            <div className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Personal Records
                  </h3>
                </div>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Deterministic
                </span>
              </div>

              {analytics.personalRecords.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    No personal records recorded yet
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                    Log strength sets, cardio runs, or bodyweight reps to surface verified PRs here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {analytics.personalRecords.map((pr) => (
                    <div
                      key={pr.key}
                      className="py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-white truncate">
                          {pr.exerciseName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {WORKOUT_FORMAT_LABELS[pr.format]} · {pr.dateIso}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-mono font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                          {pr.metricLabel}
                        </span>
                        <p className="text-[10px] font-mono text-slate-400">{pr.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Opt-In AI Training Insights Card */}
            <div className="lg:col-span-6 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    AI Training Insights
                  </h3>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${
                    moduleControl.allowAiAccess
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {moduleControl.allowAiAccess ? (
                    <>
                      <ShieldCheck className="w-3 h-3" /> Opted In
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" /> Private by Default
                    </>
                  )}
                </span>
              </div>

              {!moduleControl.allowAiAccess ? (
                <div className="flex-1 flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] p-4">
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Fitness AI sharing is currently OFF
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      Because health and workout logs are personal, Helios keeps them local to your
                      charts and never sends them to Gemini until you explicitly enable Fitness AI
                      access.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onEnableFitnessAi}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Enable Fitness AI</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenControls}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>AI &amp; Priorities</span>
                    </button>
                  </div>
                </div>
              ) : sortedWorkouts.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Log at least one workout first
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 max-w-[260px]">
                    Helios only generates insights grounded in real logged workouts—it never invents
                    training history.
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col justify-between space-y-3">
                  {insightError && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                      {insightError}
                    </div>
                  )}

                  {aiInsight ? (
                    <div className="space-y-2.5">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {aiInsight.headline}
                      </p>
                      <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        {aiInsight.observations.map((obs, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                            <span>{obs}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="rounded-lg border border-sky-400/20 bg-sky-500/5 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
                        <span className="font-semibold text-sky-700 dark:text-sky-300">
                          Next step:{' '}
                        </span>
                        {aiInsight.nextStepSuggestion}
                      </div>
                      <p className="flex items-start gap-1.5 text-[10px] text-slate-400 dark:text-slate-500">
                        <Info className="w-3 h-3 shrink-0 mt-0.5" />
                        <span>{aiInsight.disclaimer}</span>
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      Generate a concise, non-medical training review grounded strictly in your{' '}
                      <span className="font-mono text-slate-700 dark:text-slate-200">
                        {sortedWorkouts.length}
                      </span>{' '}
                      logged session{sortedWorkouts.length === 1 ? '' : 's'}.
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isLoadingInsight}
                      onClick={() => void handleGenerateInsight()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-50 transition-colors"
                    >
                      {isLoadingInsight ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isLoadingInsight
                          ? 'Analyzing Logs...'
                          : aiInsight
                          ? 'Refresh Insight'
                          : 'Analyze My Workouts'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onOpenControls}
                      className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-sky-500"
                    >
                      Privacy settings
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: WORKOUT HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'strength', label: 'Strength' },
                  { id: 'cardio', label: 'Cardio' },
                  { id: 'bodyweight', label: 'Bodyweight & Mobility' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHistoryFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    historyFilter === f.id
                      ? 'border-sky-500 dark:border-sky-400 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10192B] text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Showing {filteredHistory.length} session{filteredHistory.length === 1 ? '' : 's'}
            </span>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10192B] p-10 text-center space-y-2.5">
              <Dumbbell className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {sortedWorkouts.length === 0
                  ? 'No workouts logged yet'
                  : 'No workouts match this filter'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Log a strength, cardio, or bodyweight session—or launch a starter template in one
                click.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openBlankLogger}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Log First Workout</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredHistory.map((workout) => (
                <div
                  key={workout.id}
                  className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                          {workout.title}
                        </h4>
                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {WORKOUT_FORMAT_LABELS[workout.primaryFormat]}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                        {workout.dateIso} · {workout.durationMinutes} min ·{' '}
                        {workout.exercises.length} exercise
                        {workout.exercises.length === 1 ? '' : 's'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openRepeatWorkout(workout)}
                        title="Repeat workout today"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Repeat</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditWorkout(workout)}
                        aria-label={`Edit ${workout.title}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-sky-500"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteWorkout(workout.id)}
                        aria-label={`Delete ${workout.title}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {workout.exercises.map((ex) => (
                      <span
                        key={ex.id}
                        className="text-[11px] font-mono px-2.5 py-1 rounded-md border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111E] text-slate-700 dark:text-slate-300"
                      >
                        {summarizeExerciseLine(ex)}
                      </span>
                    ))}
                  </div>

                  {workout.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                      “{workout.notes}”
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TEMPLATES & CUSTOM EXERCISE LIBRARY */}
      {activeTab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Workout Templates */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Reusable Workout Templates
              </h3>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                1-tap launch
              </span>
            </div>

            <div className="space-y-2.5">
              {allTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {tpl.name}
                      </h4>
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {WORKOUT_FORMAT_LABELS[tpl.primaryFormat]}
                      </span>
                      {tpl.isBuiltIn && (
                        <span className="text-[10px] font-mono text-slate-400">Starter</span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                      ~{tpl.defaultDurationMinutes}m · {tpl.exercises.map((e) => e.name).join(', ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openFromTemplate(tpl)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
                    >
                      <Play className="w-3 h-3" />
                      <span>Use</span>
                    </button>
                    {!tpl.isBuiltIn && (
                      <button
                        type="button"
                        onClick={() => onDeleteTemplate(tpl.id)}
                        aria-label={`Delete template ${tpl.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Custom Exercise Library */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 space-y-4 self-start">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Custom Exercises
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Add exercises specific to your gym or home setup. They appear immediately in the
                workout logger.
              </p>
            </div>

            <form onSubmit={handleCreateCustomExercise} className="space-y-2.5">
              <input
                type="text"
                value={customExName}
                onChange={(e) => setCustomExName(e.target.value)}
                maxLength={80}
                placeholder="e.g. Bulgarian Split Squat"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={customExFormat}
                  onChange={(e) => setCustomExFormat(e.target.value as WorkoutFormat)}
                  aria-label="Exercise format"
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="strength">Strength</option>
                  <option value="cardio">Cardio</option>
                  <option value="bodyweight">Bodyweight</option>
                </select>
                <select
                  value={customExFormat === 'cardio' ? 'cardio' : customExGroup}
                  disabled={customExFormat === 'cardio'}
                  onChange={(e) => setCustomExGroup(e.target.value as MuscleGroup)}
                  aria-label="Muscle group"
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60"
                >
                  {Object.entries(MUSCLE_GROUP_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={!customExName.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-45"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Custom Exercise</span>
              </button>
            </form>

            {customExercises.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-4">
                No custom exercises added yet. 18 built-in exercises are already available.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
                {customExercises.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate block">
                        {ex.name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {WORKOUT_FORMAT_LABELS[ex.format]} · {MUSCLE_GROUP_LABELS[ex.muscleGroup]}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteCustomExercise(ex.id)}
                      aria-label={`Delete custom exercise ${ex.name}`}
                      className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BMI & MEASUREMENTS */}
      {activeTab === 'bmi' && (
        <BmiScreeningCard
          measurements={measurements}
          onSaveMeasurement={onSaveMeasurement}
          onDeleteMeasurement={onDeleteMeasurement}
        />
      )}

      {/* Format-Adaptive Workout Logger Modal */}
      <WorkoutLoggerModal
        open={loggerOpen}
        onClose={() => setLoggerOpen(false)}
        initialWorkout={editingWorkout}
        initialTemplate={startingTemplate}
        duplicateMode={duplicateMode}
        customExercises={customExercises}
        onAddCustomExercise={onAddCustomExercise}
        onSaveWorkout={onSaveWorkout}
      />
    </div>
  );
}
