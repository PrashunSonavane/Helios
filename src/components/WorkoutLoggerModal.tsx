import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BookmarkPlus,
  CopyPlus,
  Dumbbell,
  Flame,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { getTodayIso } from '../data/gateSyllabus';
import {
  BUILT_IN_EXERCISES,
  MUSCLE_GROUP_LABELS,
  formatPacePerKm,
  toKm,
} from '../lib/fitnessAnalytics';
import type {
  CardioIntensity,
  CustomExerciseDef,
  DistanceUnit,
  ExerciseLog,
  MuscleGroup,
  StrengthSet,
  WeightUnit,
  WorkoutFormat,
  WorkoutRecord,
  WorkoutTemplate,
} from '../types/fitness';

interface WorkoutLoggerModalProps {
  open: boolean;
  onClose: () => void;
  initialWorkout?: WorkoutRecord | null;
  initialTemplate?: WorkoutTemplate | null;
  /** When true, treat initialWorkout as a blueprint for a brand new session today */
  duplicateMode?: boolean;
  customExercises: CustomExerciseDef[];
  onAddCustomExercise: (ex: CustomExerciseDef) => void;
  onSaveWorkout: (workout: WorkoutRecord, saveAsTemplateName?: string) => void;
}

function makeExercise(
  format: WorkoutFormat,
  catalog: CustomExerciseDef[],
  preferred?: CustomExerciseDef
): ExerciseLog {
  const def =
    preferred ||
    catalog.find((c) => c.format === format) || {
      id: 'ex-fallback',
      name: format === 'strength' ? 'Bench Press' : format === 'cardio' ? 'Running' : 'Pushups',
      format,
      muscleGroup: (format === 'cardio' ? 'cardio' : format === 'strength' ? 'chest' : 'core') as MuscleGroup,
    };

  const baseId = `exlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (format === 'strength') {
    return {
      id: baseId,
      name: def.name,
      format: 'strength',
      muscleGroup: def.muscleGroup,
      sets: [{ reps: 8, weight: 20, unit: 'kg' }],
    };
  }
  if (format === 'cardio') {
    return {
      id: baseId,
      name: def.name,
      format: 'cardio',
      muscleGroup: 'cardio',
      distance: 3,
      distanceUnit: 'km',
      durationMinutes: 25,
      intensity: 'moderate',
    };
  }
  return {
    id: baseId,
    name: def.name,
    format: 'bodyweight',
    muscleGroup: def.muscleGroup,
    setCount: 3,
    reps: 12,
    holdSeconds: def.muscleGroup === 'core' || def.muscleGroup === 'mobility' ? 45 : undefined,
  };
}

function cloneExercises(list: ExerciseLog[]): ExerciseLog[] {
  return list.map((ex, idx) => ({
    ...ex,
    id: `exlog_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    sets: ex.sets ? ex.sets.map((s) => ({ ...s })) : undefined,
  }));
}

export function WorkoutLoggerModal({
  open,
  onClose,
  initialWorkout,
  initialTemplate,
  duplicateMode = false,
  customExercises,
  onAddCustomExercise,
  onSaveWorkout,
}: WorkoutLoggerModalProps) {
  const allExercises = useMemo(
    () => [...BUILT_IN_EXERCISES, ...customExercises],
    [customExercises]
  );

  const [primaryFormat, setPrimaryFormat] = useState<WorkoutFormat>('strength');
  const [title, setTitle] = useState('');
  const [dateIso, setDateIso] = useState(getTodayIso());
  const [durationMinutes, setDurationMinutes] = useState(35);
  const [notes, setNotes] = useState('');
  const [exercises, setExercises] = useState<ExerciseLog[]>([]);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');

  // Quick inline custom exercise creator
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [newExName, setNewExName] = useState('');
  const [newExGroup, setNewExGroup] = useState<MuscleGroup>('full_body');

  useEffect(() => {
    if (!open) return;
    setSaveAsTemplate(false);
    setTemplateName('');
    setShowCustomForm(false);

    if (initialWorkout) {
      setPrimaryFormat(initialWorkout.primaryFormat);
      setTitle(initialWorkout.title);
      setDateIso(duplicateMode ? getTodayIso() : initialWorkout.dateIso);
      setDurationMinutes(initialWorkout.durationMinutes || 30);
      setNotes(duplicateMode ? '' : initialWorkout.notes || '');
      setExercises(
        initialWorkout.exercises.length > 0
          ? cloneExercises(initialWorkout.exercises)
          : [makeExercise(initialWorkout.primaryFormat, allExercises)]
      );
      return;
    }

    if (initialTemplate) {
      setPrimaryFormat(initialTemplate.primaryFormat);
      setTitle(initialTemplate.name);
      setDateIso(getTodayIso());
      setDurationMinutes(initialTemplate.defaultDurationMinutes || 30);
      setNotes('');
      setExercises(cloneExercises(initialTemplate.exercises));
      return;
    }

    // Fresh blank workout
    setPrimaryFormat('strength');
    setTitle('');
    setDateIso(getTodayIso());
    setDurationMinutes(35);
    setNotes('');
    setExercises([makeExercise('strength', allExercises)]);
  }, [open, initialWorkout, initialTemplate, duplicateMode, allExercises]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const formatCatalog = useMemo(
    () => allExercises.filter((ex) => ex.format === primaryFormat),
    [allExercises, primaryFormat]
  );

  const handleFormatSwitch = (nextFormat: WorkoutFormat) => {
    setPrimaryFormat(nextFormat);
    // If editing a fresh/unmodified single exercise of the previous format, adapt it seamlessly
    if (exercises.length <= 1 && (!initialWorkout || duplicateMode)) {
      setExercises([makeExercise(nextFormat, allExercises)]);
      if (nextFormat === 'cardio') setDurationMinutes(30);
      else if (nextFormat === 'bodyweight') setDurationMinutes(20);
      else setDurationMinutes(40);
    }
  };

  const updateExercise = (exId: string, patch: Partial<ExerciseLog>) => {
    setExercises((prev) => prev.map((ex) => (ex.id === exId ? { ...ex, ...patch } : ex)));
  };

  const removeExercise = (exId: string) => {
    setExercises((prev) => prev.filter((ex) => ex.id !== exId));
  };

  const handleSelectExercisePreset = (exId: string, name: string) => {
    const found = allExercises.find((c) => c.name === name);
    updateExercise(exId, {
      name,
      muscleGroup: found?.muscleGroup || (primaryFormat === 'cardio' ? 'cardio' : 'full_body'),
    });
  };

  const addSetToExercise = (exId: string, repeatLast: boolean) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        const current = ex.sets || [];
        const last = current[current.length - 1];
        const nextSet: StrengthSet =
          repeatLast && last ? { ...last } : { reps: 8, weight: last?.weight || 20, unit: last?.unit || 'kg' };
        return { ...ex, sets: [...current, nextSet] };
      })
    );
  };

  const updateStrengthSet = (exId: string, setIdx: number, patch: Partial<StrengthSet>) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        const nextSets = (ex.sets || []).map((s, idx) => (idx === setIdx ? { ...s, ...patch } : s));
        return { ...ex, sets: nextSets };
      })
    );
  };

  const removeStrengthSet = (exId: string, setIdx: number) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.id !== exId) return ex;
        const nextSets = (ex.sets || []).filter((_, idx) => idx !== setIdx);
        return { ...ex, sets: nextSets.length > 0 ? nextSets : [{ reps: 8, weight: 0, unit: 'kg' }] };
      })
    );
  };

  const handleCreateCustomExercise = () => {
    const clean = newExName.trim();
    if (!clean) return;
    const def: CustomExerciseDef = {
      id: `cex_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: clean,
      format: primaryFormat,
      muscleGroup: primaryFormat === 'cardio' ? 'cardio' : newExGroup,
    };
    onAddCustomExercise(def);
    setExercises((prev) => [...prev, makeExercise(primaryFormat, allExercises, def)]);
    setNewExName('');
    setShowCustomForm(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedExercises = exercises.filter((ex) => ex.name.trim().length > 0);
    if (cleanedExercises.length === 0) return;

    const autoTitle =
      title.trim() ||
      (cleanedExercises.length === 1
        ? cleanedExercises[0].name
        : primaryFormat === 'strength'
        ? 'Strength Session'
        : primaryFormat === 'cardio'
        ? 'Cardio Session'
        : 'Bodyweight & Mobility');

    const isEditingExisting = Boolean(initialWorkout && !duplicateMode);
    const record: WorkoutRecord = {
      id: isEditingExisting && initialWorkout
        ? initialWorkout.id
        : `wk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dateIso: dateIso || getTodayIso(),
      title: autoTitle,
      primaryFormat,
      durationMinutes: Math.max(1, Math.min(600, Math.round(durationMinutes || 20))),
      exercises: cleanedExercises,
      notes: notes.trim() || undefined,
      templateId: initialTemplate?.id,
      createdAtIso:
        isEditingExisting && initialWorkout
          ? initialWorkout.createdAtIso
          : new Date().toISOString(),
    };

    onSaveWorkout(record, saveAsTemplate ? templateName.trim() || autoTitle : undefined);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Log Workout"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/80 dark:bg-[#0B111E] flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {initialWorkout && !duplicateMode
                    ? 'Edit Workout'
                    : duplicateMode
                    ? 'Repeat Workout'
                    : initialTemplate
                    ? `Start Template: ${initialTemplate.name}`
                    : 'Log Workout'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Fields adapt automatically to Strength, Cardio, or Bodyweight sessions.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close workout modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Format Adaptive Selector */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'strength', label: 'Strength', icon: Dumbbell },
                    { id: 'cardio', label: 'Cardio', icon: Activity },
                    { id: 'bodyweight', label: 'Bodyweight / Core', icon: Flame },
                  ] as const
                ).map((fmt) => {
                  const Icon = fmt.icon;
                  const active = primaryFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => handleFormatSwitch(fmt.id)}
                      className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                        active
                          ? 'border-sky-500 dark:border-sky-400 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B111E] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{fmt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Top Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <label className="sm:col-span-6 block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Session Title
                  </span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={120}
                    placeholder={
                      primaryFormat === 'strength'
                        ? 'e.g. Upper Body Push'
                        : primaryFormat === 'cardio'
                        ? 'e.g. Morning 5K Run'
                        : 'e.g. Core & Mobility Circuit'
                    }
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                  />
                </label>

                <label className="sm:col-span-3 block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Date
                  </span>
                  <input
                    type="date"
                    value={dateIso}
                    onChange={(e) => setDateIso(e.target.value)}
                    className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                  />
                </label>

                <label className="sm:col-span-3 block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Total Min
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 0)}
                    className="mt-1 w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                  />
                </label>
              </div>

              {/* Exercises List */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Exercises ({exercises.length})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCustomForm((v) => !v)}
                      className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      + Custom Exercise
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExercises((prev) => [...prev, makeExercise(primaryFormat, allExercises)])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 hover:border-sky-400"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Exercise</span>
                    </button>
                  </div>
                </div>

                {/* Inline Custom Exercise Creator */}
                {showCustomForm && (
                  <div className="p-3 rounded-xl border border-sky-400/30 bg-sky-500/5 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={newExName}
                      onChange={(e) => setNewExName(e.target.value)}
                      maxLength={80}
                      placeholder="Exercise name (e.g. Kettlebell Swing)"
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                    />
                    {primaryFormat !== 'cardio' && (
                      <select
                        value={newExGroup}
                        onChange={(e) => setNewExGroup(e.target.value as MuscleGroup)}
                        aria-label="Muscle group"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs text-slate-800 dark:text-slate-200"
                      >
                        {Object.entries(MUSCLE_GROUP_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={handleCreateCustomExercise}
                      disabled={!newExName.trim()}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 disabled:opacity-45"
                    >
                      Save &amp; Add
                    </button>
                  </div>
                )}

                {exercises.map((ex) => {
                  const pace =
                    ex.format === 'cardio' && ex.distance && (ex.durationMinutes || durationMinutes)
                      ? formatPacePerKm(
                          toKm(ex.distance, ex.distanceUnit || 'km'),
                          ex.durationMinutes || durationMinutes
                        )
                      : null;

                  return (
                    <div
                      key={ex.id}
                      className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111E] p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={formatCatalog.some((c) => c.name === ex.name) ? ex.name : '__custom__'}
                          onChange={(e) => {
                            if (e.target.value !== '__custom__') {
                              handleSelectExercisePreset(ex.id, e.target.value);
                            }
                          }}
                          aria-label="Choose exercise preset"
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                        >
                          {!formatCatalog.some((c) => c.name === ex.name) && (
                            <option value="__custom__">{ex.name}</option>
                          )}
                          {formatCatalog.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name} ({MUSCLE_GROUP_LABELS[c.muscleGroup]})
                            </option>
                          ))}
                        </select>

                        <select
                          value={ex.muscleGroup}
                          onChange={(e) =>
                            updateExercise(ex.id, { muscleGroup: e.target.value as MuscleGroup })
                          }
                          aria-label="Category"
                          className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-[11px] text-slate-600 dark:text-slate-300"
                        >
                          {Object.entries(MUSCLE_GROUP_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>

                        {exercises.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeExercise(ex.id)}
                            aria-label="Remove exercise"
                            className="p-1.5 text-slate-400 hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Format-specific inputs */}
                      {ex.format === 'strength' && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-12 gap-2 text-[10px] font-mono uppercase text-slate-400 px-1">
                            <span className="col-span-2">Set</span>
                            <span className="col-span-3">Reps</span>
                            <span className="col-span-4">Weight</span>
                            <span className="col-span-2">Unit</span>
                            <span className="col-span-1" />
                          </div>
                          {(ex.sets || []).map((set, idx) => (
                            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                              <span className="col-span-2 text-xs font-mono text-slate-500 pl-1">
                                #{idx + 1}
                              </span>
                              <input
                                type="number"
                                min={1}
                                max={200}
                                value={set.reps}
                                onChange={(e) =>
                                  updateStrengthSet(ex.id, idx, {
                                    reps: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                aria-label={`Set ${idx + 1} reps`}
                                className="col-span-3 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-900 dark:text-white"
                              />
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                max={1000}
                                value={set.weight}
                                onChange={(e) =>
                                  updateStrengthSet(ex.id, idx, {
                                    weight: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                aria-label={`Set ${idx + 1} weight`}
                                className="col-span-4 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-900 dark:text-white"
                              />
                              <select
                                value={set.unit}
                                onChange={(e) =>
                                  updateStrengthSet(ex.id, idx, {
                                    unit: e.target.value as WeightUnit,
                                  })
                                }
                                aria-label={`Set ${idx + 1} unit`}
                                className="col-span-2 px-1.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-700 dark:text-slate-200"
                              >
                                <option value="kg">kg</option>
                                <option value="lb">lb</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => removeStrengthSet(ex.id, idx)}
                                aria-label={`Remove set ${idx + 1}`}
                                className="col-span-1 p-1 text-slate-400 hover:text-rose-500 justify-self-center"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => addSetToExercise(ex.id, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25 hover:bg-sky-500/20"
                            >
                              <CopyPlus className="w-3 h-3" />
                              <span>Repeat Last Set</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => addSetToExercise(ex.id, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add Blank Set</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {ex.format === 'cardio' && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Distance
                            </span>
                            <input
                              type="number"
                              step="0.1"
                              min={0}
                              max={300}
                              value={ex.distance ?? ''}
                              onChange={(e) =>
                                updateExercise(ex.id, {
                                  distance: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-900 dark:text-white"
                            />
                          </label>

                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Unit
                            </span>
                            <select
                              value={ex.distanceUnit || 'km'}
                              onChange={(e) =>
                                updateExercise(ex.id, {
                                  distanceUnit: e.target.value as DistanceUnit,
                                })
                              }
                              className="mt-1 w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-800 dark:text-slate-200"
                            >
                              <option value="km">km</option>
                              <option value="mi">mi</option>
                            </select>
                          </label>

                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Duration (min)
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={600}
                              value={ex.durationMinutes ?? durationMinutes}
                              onChange={(e) => {
                                const val = Number(e.target.value) || 0;
                                updateExercise(ex.id, { durationMinutes: val });
                                if (exercises.length === 1 && val > 0) setDurationMinutes(val);
                              }}
                              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-900 dark:text-white"
                            />
                          </label>

                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Intensity
                            </span>
                            <select
                              value={ex.intensity || 'moderate'}
                              onChange={(e) =>
                                updateExercise(ex.id, {
                                  intensity: e.target.value as CardioIntensity,
                                })
                              }
                              className="mt-1 w-full px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-800 dark:text-slate-200"
                            >
                              <option value="easy">Easy</option>
                              <option value="moderate">Moderate</option>
                              <option value="hard">Hard</option>
                            </select>
                          </label>

                          {pace && (
                            <p className="col-span-full text-[11px] font-mono text-sky-600 dark:text-sky-400">
                              Auto-computed pace: {pace}
                            </p>
                          )}
                        </div>
                      )}

                      {ex.format === 'bodyweight' && (
                        <div className="grid grid-cols-3 gap-2.5">
                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Sets
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={ex.setCount ?? 3}
                              onChange={(e) =>
                                updateExercise(ex.id, {
                                  setCount: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-900 dark:text-white"
                            />
                          </label>

                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Reps / Set
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={ex.reps ?? ''}
                              onChange={(e) =>
                                updateExercise(ex.id, {
                                  reps: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              placeholder="Optional"
                              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-900 dark:text-white"
                            />
                          </label>

                          <label className="block">
                            <span className="text-[10px] font-mono uppercase text-slate-400">
                              Hold (sec)
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={3600}
                              value={ex.holdSeconds ?? ''}
                              onChange={(e) =>
                                updateExercise(ex.id, {
                                  holdSeconds: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              placeholder="Optional"
                              className="mt-1 w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs font-mono text-slate-900 dark:text-white"
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Notes & Save-as-Template */}
              <div className="space-y-3 pt-1">
                <label className="block">
                  <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    Session Notes (optional)
                  </span>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Energy level, form cues, or pacing notes..."
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-400 resize-none"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B111E]">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveAsTemplate}
                      onChange={(e) => setSaveAsTemplate(e.target.checked)}
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    <BookmarkPlus className="w-3.5 h-3.5 text-sky-500" />
                    <span>Also save as reusable template</span>
                  </label>

                  {saveAsTemplate && (
                    <input
                      type="text"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      maxLength={80}
                      placeholder="Template name (optional)"
                      className="flex-1 min-w-[160px] px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                    />
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-sky-400/15 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={exercises.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-45 transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{initialWorkout && !duplicateMode ? 'Update Workout' : 'Save Workout'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
