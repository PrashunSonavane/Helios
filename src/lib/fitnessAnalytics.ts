import { getTodayIso } from '../data/gateSyllabus';
import type {
  BodyMeasurementEntry,
  CustomExerciseDef,
  DistanceUnit,
  MuscleGroup,
  WeightUnit,
  WorkoutFormat,
  WorkoutRecord,
  WorkoutTemplate,
} from '../types/fitness';

// ---------- CANONICAL UNIT CONVERSIONS ----------

const LB_PER_KG = 2.2046226218;
const MI_PER_KM = 0.6213711922;

export function toKg(weight: number, unit: WeightUnit): number {
  if (!Number.isFinite(weight) || weight < 0) return 0;
  return unit === 'lb' ? weight / LB_PER_KG : weight;
}

export function fromKg(weightKg: number, unit: WeightUnit): number {
  if (!Number.isFinite(weightKg) || weightKg < 0) return 0;
  const val = unit === 'lb' ? weightKg * LB_PER_KG : weightKg;
  return Math.round(val * 10) / 10;
}

export function toKm(distance: number, unit: DistanceUnit): number {
  if (!Number.isFinite(distance) || distance < 0) return 0;
  return unit === 'mi' ? distance / MI_PER_KM : distance;
}

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  if (!Number.isFinite(cm) || cm <= 0) return { feet: 5, inches: 7 };
  const totalInches = cm / 2.54;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round((totalInches - feet * 12) * 10) / 10;
  return { feet, inches };
}

export function feetInchesToCm(feet: number, inches: number): number {
  const safeFeet = Number.isFinite(feet) && feet >= 0 ? feet : 0;
  const safeInches = Number.isFinite(inches) && inches >= 0 ? inches : 0;
  return Math.round((safeFeet * 12 + safeInches) * 2.54 * 10) / 10;
}

export function formatPacePerKm(distanceKm: number, durationMinutes: number): string | null {
  if (!Number.isFinite(distanceKm) || !Number.isFinite(durationMinutes)) return null;
  if (distanceKm <= 0.05 || durationMinutes <= 0) return null;
  const minPerKm = durationMinutes / distanceKm;
  const wholeMin = Math.floor(minPerKm);
  const secs = Math.round((minPerKm - wholeMin) * 60);
  if (secs === 60) return `${wholeMin + 1}:00 /km`;
  return `${wholeMin}:${String(secs).padStart(2, '0')} /km`;
}

// ---------- BMI SCREENING MATH (DETERMINISTIC) ----------

export interface BmiResult {
  bmi: number;
  category: 'Underweight' | 'Normal range' | 'Overweight' | 'Obesity range';
  toneClass: string;
}

export function calculateBmi(weightKg: number, heightCm: number): BmiResult | null {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm)) return null;
  if (weightKg < 15 || weightKg > 400 || heightCm < 80 || heightCm > 260) return null;
  const heightM = heightCm / 100;
  const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;

  if (bmi < 18.5) {
    return {
      bmi,
      category: 'Underweight',
      toneClass: 'text-sky-600 dark:text-sky-400',
    };
  }
  if (bmi < 25) {
    return {
      bmi,
      category: 'Normal range',
      toneClass: 'text-emerald-600 dark:text-emerald-400',
    };
  }
  if (bmi < 30) {
    return {
      bmi,
      category: 'Overweight',
      toneClass: 'text-amber-600 dark:text-amber-400',
    };
  }
  return {
    bmi,
    category: 'Obesity range',
    toneClass: 'text-rose-600 dark:text-rose-400',
  };
}

// ---------- BUILT-IN EXERCISE CATALOG & STARTER TEMPLATES ----------

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  chest: 'Chest',
  back: 'Back',
  legs: 'Legs',
  shoulders: 'Shoulders',
  arms: 'Arms',
  core: 'Core',
  full_body: 'Full Body',
  cardio: 'Cardio',
  mobility: 'Mobility',
};

export const WORKOUT_FORMAT_LABELS: Record<WorkoutFormat, string> = {
  strength: 'Strength',
  cardio: 'Cardio',
  bodyweight: 'Bodyweight & Mobility',
};

export const BUILT_IN_EXERCISES: CustomExerciseDef[] = [
  // Strength
  { id: 'ex-bench', name: 'Bench Press', format: 'strength', muscleGroup: 'chest' },
  { id: 'ex-incline-db', name: 'Incline Dumbbell Press', format: 'strength', muscleGroup: 'chest' },
  { id: 'ex-squat', name: 'Back Squat', format: 'strength', muscleGroup: 'legs' },
  { id: 'ex-deadlift', name: 'Deadlift', format: 'strength', muscleGroup: 'back' },
  { id: 'ex-ohp', name: 'Overhead Press', format: 'strength', muscleGroup: 'shoulders' },
  { id: 'ex-barbell-row', name: 'Barbell Row', format: 'strength', muscleGroup: 'back' },
  { id: 'ex-lat-pulldown', name: 'Lat Pulldown', format: 'strength', muscleGroup: 'back' },
  { id: 'ex-bicep-curl', name: 'Dumbbell Curl', format: 'strength', muscleGroup: 'arms' },
  { id: 'ex-leg-press', name: 'Leg Press', format: 'strength', muscleGroup: 'legs' },
  // Cardio
  { id: 'ex-run', name: 'Running', format: 'cardio', muscleGroup: 'cardio' },
  { id: 'ex-walk', name: 'Brisk Walking', format: 'cardio', muscleGroup: 'cardio' },
  { id: 'ex-cycle', name: 'Cycling', format: 'cardio', muscleGroup: 'cardio' },
  { id: 'ex-jump-rope', name: 'Jump Rope', format: 'cardio', muscleGroup: 'cardio' },
  // Bodyweight / Core / Mobility
  { id: 'ex-pushups', name: 'Pushups', format: 'bodyweight', muscleGroup: 'chest' },
  { id: 'ex-pullups', name: 'Pullups', format: 'bodyweight', muscleGroup: 'back' },
  { id: 'ex-plank', name: 'Plank Hold', format: 'bodyweight', muscleGroup: 'core' },
  { id: 'ex-bw-squats', name: 'Bodyweight Squats', format: 'bodyweight', muscleGroup: 'legs' },
  { id: 'ex-mobility', name: 'Desk Mobility & Stretching', format: 'bodyweight', muscleGroup: 'mobility' },
];

export const BUILT_IN_TEMPLATES: WorkoutTemplate[] = [
  {
    id: 'tpl-upper-strength',
    name: 'Upper Body Strength',
    primaryFormat: 'strength',
    defaultDurationMinutes: 45,
    isBuiltIn: true,
    exercises: [
      {
        id: 't-bench',
        name: 'Bench Press',
        format: 'strength',
        muscleGroup: 'chest',
        sets: [
          { reps: 8, weight: 40, unit: 'kg' },
          { reps: 8, weight: 40, unit: 'kg' },
          { reps: 8, weight: 40, unit: 'kg' },
        ],
      },
      {
        id: 't-row',
        name: 'Barbell Row',
        format: 'strength',
        muscleGroup: 'back',
        sets: [
          { reps: 10, weight: 35, unit: 'kg' },
          { reps: 10, weight: 35, unit: 'kg' },
          { reps: 10, weight: 35, unit: 'kg' },
        ],
      },
      {
        id: 't-ohp',
        name: 'Overhead Press',
        format: 'strength',
        muscleGroup: 'shoulders',
        sets: [
          { reps: 8, weight: 25, unit: 'kg' },
          { reps: 8, weight: 25, unit: 'kg' },
        ],
      },
    ],
  },
  {
    id: 'tpl-cardio-run',
    name: 'Easy 5K Run',
    primaryFormat: 'cardio',
    defaultDurationMinutes: 30,
    isBuiltIn: true,
    exercises: [
      {
        id: 't-run',
        name: 'Running',
        format: 'cardio',
        muscleGroup: 'cardio',
        distance: 5,
        distanceUnit: 'km',
        durationMinutes: 30,
        intensity: 'moderate',
      },
    ],
  },
  {
    id: 'tpl-dorm-bodyweight',
    name: '20m Bodyweight & Core',
    primaryFormat: 'bodyweight',
    defaultDurationMinutes: 20,
    isBuiltIn: true,
    exercises: [
      {
        id: 't-pushups',
        name: 'Pushups',
        format: 'bodyweight',
        muscleGroup: 'chest',
        setCount: 3,
        reps: 15,
      },
      {
        id: 't-plank',
        name: 'Plank Hold',
        format: 'bodyweight',
        muscleGroup: 'core',
        setCount: 3,
        holdSeconds: 60,
      },
      {
        id: 't-stretch',
        name: 'Desk Mobility & Stretching',
        format: 'bodyweight',
        muscleGroup: 'mobility',
        setCount: 1,
        holdSeconds: 300,
      },
    ],
  },
];

// ---------- DETERMINISTIC ANALYTICS ----------

export interface PersonalRecordItem {
  key: string;
  exerciseName: string;
  format: WorkoutFormat;
  metricLabel: string;
  detail: string;
  dateIso: string;
}

export interface WeeklyBarPoint {
  dateKey: string;
  dayLabel: string;
  durationMinutes: number;
  workoutCount: number;
  isToday: boolean;
}

export interface CategorySlice {
  group: MuscleGroup;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

export interface ExerciseProgressionPoint {
  dateIso: string;
  label: string;
  value: number;
  secondaryValue?: number;
  unitLabel: string;
}

export interface FitnessAnalyticsSummary {
  totalWorkouts: number;
  weeklyWorkoutCount: number;
  weeklyDurationMinutes: number;
  weeklyStrengthVolumeKg: number;
  weeklyCardioKm: number;
  activeStreakDays: number;
  weeklyBars: WeeklyBarPoint[];
  categoryBreakdown: CategorySlice[];
  personalRecords: PersonalRecordItem[];
  trackableExercises: Array<{ name: string; format: WorkoutFormat; sessionsCount: number }>;
  lastWorkoutDateIso: string | null;
}

const DONUT_PALETTE: Record<MuscleGroup, string> = {
  chest: '#38BDF8', // sky-400
  back: '#22D3EE', // cyan-400
  legs: '#818CF8', // indigo-400
  shoulders: '#F59E0B', // amber-500
  arms: '#34D399', // emerald-400
  core: '#FB7185', // rose-400
  full_body: '#A78BFA', // violet-400
  cardio: '#2DD4BF', // teal-400
  mobility: '#94A3B8', // slate-400
};

function dateKeyOffset(base: Date, daysAgo: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - daysAgo);
  return getTodayIso(d);
}

export function computeFitnessAnalytics(
  workouts: WorkoutRecord[],
  now = new Date()
): FitnessAnalyticsSummary {
  const sortedDesc = [...workouts].sort((a, b) =>
    b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
  );

  // Build 7-day rolling window
  const last7Keys = new Set<string>();
  const weeklyBars: WeeklyBarPoint[] = [];
  const durationByDate = new Map<string, number>();
  const countByDate = new Map<string, number>();
  const activeDates = new Set<string>();

  for (const w of sortedDesc) {
    activeDates.add(w.dateIso);
    durationByDate.set(w.dateIso, (durationByDate.get(w.dateIso) || 0) + (w.durationMinutes || 0));
    countByDate.set(w.dateIso, (countByDate.get(w.dateIso) || 0) + 1);
  }

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    const key = getTodayIso(d);
    last7Keys.add(key);
    weeklyBars.push({
      dateKey: key,
      dayLabel: d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2),
      durationMinutes: durationByDate.get(key) || 0,
      workoutCount: countByDate.get(key) || 0,
      isToday: offset === 0,
    });
  }

  let weeklyWorkoutCount = 0;
  let weeklyDurationMinutes = 0;
  let weeklyStrengthVolumeKg = 0;
  let weeklyCardioKm = 0;

  for (const w of sortedDesc) {
    if (!last7Keys.has(w.dateIso)) continue;
    weeklyWorkoutCount++;
    weeklyDurationMinutes += w.durationMinutes || 0;
    for (const ex of w.exercises) {
      if (ex.format === 'strength' && Array.isArray(ex.sets)) {
        for (const s of ex.sets) {
          weeklyStrengthVolumeKg += toKg(s.weight || 0, s.unit || 'kg') * (s.reps || 0);
        }
      } else if (ex.format === 'cardio' && typeof ex.distance === 'number' && ex.distance > 0) {
        weeklyCardioKm += toKm(ex.distance, ex.distanceUnit || 'km');
      }
    }
  }

  // Active streak: consecutive days ending today (or yesterday if not yet worked out today)
  let activeStreakDays = 0;
  const todayKey = dateKeyOffset(now, 0);
  const yesterdayKey = dateKeyOffset(now, 1);
  const startOffset = activeDates.has(todayKey) ? 0 : activeDates.has(yesterdayKey) ? 1 : -1;
  if (startOffset !== -1) {
    for (let offset = startOffset; offset < 365; offset++) {
      if (activeDates.has(dateKeyOffset(now, offset))) {
        activeStreakDays++;
      } else {
        break;
      }
    }
  }

  // Muscle group / category distribution (based on real logged exercises)
  const groupCounts = new Map<MuscleGroup, number>();
  let totalExerciseEntries = 0;
  for (const w of sortedDesc) {
    for (const ex of w.exercises) {
      const grp = ex.muscleGroup || (ex.format === 'cardio' ? 'cardio' : 'full_body');
      groupCounts.set(grp, (groupCounts.get(grp) || 0) + 1);
      totalExerciseEntries++;
    }
  }

  const categoryBreakdown: CategorySlice[] = Array.from(groupCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([group, count]) => ({
      group,
      label: MUSCLE_GROUP_LABELS[group] || group,
      count,
      percentage: totalExerciseEntries > 0 ? Math.round((count / totalExerciseEntries) * 100) : 0,
      color: DONUT_PALETTE[group] || '#38BDF8',
    }));

  // Personal Records & Trackable Exercise Index (strictly unit-compatible per format!)
  const strengthPRs = new Map<
    string,
    { name: string; maxKg: number; repsAtMax: number; dateIso: string }
  >();
  const cardioPRs = new Map<string, { name: string; maxKm: number; durationMin: number; dateIso: string }>();
  const bodyweightPRs = new Map<
    string,
    { name: string; maxReps: number; maxHoldSec: number; dateIso: string }
  >();
  const exerciseMeta = new Map<string, { name: string; format: WorkoutFormat; sessionsCount: number }>();

  for (const w of sortedDesc) {
    const seenInWorkout = new Set<string>();
    for (const ex of w.exercises) {
      const normName = ex.name.trim();
      if (!normName) continue;
      const key = `${ex.format}:${normName.toLowerCase()}`;

      if (!seenInWorkout.has(key)) {
        seenInWorkout.add(key);
        const existingMeta = exerciseMeta.get(key);
        exerciseMeta.set(key, {
          name: existingMeta?.name || normName,
          format: ex.format,
          sessionsCount: (existingMeta?.sessionsCount || 0) + 1,
        });
      }

      if (ex.format === 'strength' && Array.isArray(ex.sets)) {
        for (const set of ex.sets) {
          const weightKg = toKg(set.weight || 0, set.unit || 'kg');
          if (weightKg <= 0 || set.reps <= 0) continue;
          const prev = strengthPRs.get(key);
          if (!prev || weightKg > prev.maxKg || (weightKg === prev.maxKg && set.reps > prev.repsAtMax)) {
            strengthPRs.set(key, {
              name: normName,
              maxKg: Math.round(weightKg * 10) / 10,
              repsAtMax: set.reps,
              dateIso: w.dateIso,
            });
          }
        }
      } else if (ex.format === 'cardio' && typeof ex.distance === 'number' && ex.distance > 0) {
        const km = Math.round(toKm(ex.distance, ex.distanceUnit || 'km') * 100) / 100;
        const prev = cardioPRs.get(key);
        if (!prev || km > prev.maxKm) {
          cardioPRs.set(key, {
            name: normName,
            maxKm: km,
            durationMin: ex.durationMinutes || w.durationMinutes || 0,
            dateIso: w.dateIso,
          });
        }
      } else if (ex.format === 'bodyweight') {
        const reps = ex.reps || 0;
        const hold = ex.holdSeconds || 0;
        if (reps > 0 || hold > 0) {
          const prev = bodyweightPRs.get(key);
          if (!prev || reps > prev.maxReps || hold > prev.maxHoldSec) {
            bodyweightPRs.set(key, {
              name: normName,
              maxReps: Math.max(prev?.maxReps || 0, reps),
              maxHoldSec: Math.max(prev?.maxHoldSec || 0, hold),
              dateIso: w.dateIso,
            });
          }
        }
      }
    }
  }

  const personalRecords: PersonalRecordItem[] = [
    ...Array.from(strengthPRs.entries()).map(([key, pr]) => ({
      key,
      exerciseName: pr.name,
      format: 'strength' as const,
      metricLabel: `${pr.maxKg} kg`,
      detail: `${pr.repsAtMax} reps`,
      dateIso: pr.dateIso,
    })),
    ...Array.from(cardioPRs.entries()).map(([key, pr]) => ({
      key,
      exerciseName: pr.name,
      format: 'cardio' as const,
      metricLabel: `${pr.maxKm} km`,
      detail: pr.durationMin > 0 ? `${pr.durationMin}m` : 'Distance PR',
      dateIso: pr.dateIso,
    })),
    ...Array.from(bodyweightPRs.entries()).map(([key, pr]) => ({
      key,
      exerciseName: pr.name,
      format: 'bodyweight' as const,
      metricLabel: pr.maxReps > 0 ? `${pr.maxReps} reps` : `${pr.maxHoldSec}s hold`,
      detail: pr.maxReps > 0 && pr.maxHoldSec > 0 ? `${pr.maxHoldSec}s hold` : 'Best set',
      dateIso: pr.dateIso,
    })),
  ].slice(0, 8);

  const trackableExercises = Array.from(exerciseMeta.values()).sort(
    (a, b) => b.sessionsCount - a.sessionsCount
  );

  return {
    totalWorkouts: sortedDesc.length,
    weeklyWorkoutCount,
    weeklyDurationMinutes,
    weeklyStrengthVolumeKg: Math.round(weeklyStrengthVolumeKg),
    weeklyCardioKm: Math.round(weeklyCardioKm * 10) / 10,
    activeStreakDays,
    weeklyBars,
    categoryBreakdown,
    personalRecords,
    trackableExercises,
    lastWorkoutDateIso: sortedDesc[0]?.dateIso || null,
  };
}

/**
 * Computes chronological progression series for ONE specific exercise & format,
 * ensuring we never mix incompatible units (kg vs km vs reps) on the same axis.
 */
export function buildExerciseProgressionSeries(
  workouts: WorkoutRecord[],
  exerciseName: string,
  format: WorkoutFormat
): ExerciseProgressionPoint[] {
  const targetLower = exerciseName.trim().toLowerCase();
  const sortedAsc = [...workouts].sort((a, b) =>
    a.dateIso.localeCompare(b.dateIso) || a.createdAtIso.localeCompare(b.createdAtIso)
  );

  const points: ExerciseProgressionPoint[] = [];

  for (const w of sortedAsc) {
    const matches = w.exercises.filter(
      (ex) => ex.format === format && ex.name.trim().toLowerCase() === targetLower
    );
    if (matches.length === 0) continue;

    const shortDate = w.dateIso.slice(5); // MM-DD
    if (format === 'strength') {
      let maxKg = 0;
      let totalVolKg = 0;
      for (const ex of matches) {
        for (const s of ex.sets || []) {
          const wKg = toKg(s.weight || 0, s.unit || 'kg');
          if (wKg > maxKg) maxKg = wKg;
          totalVolKg += wKg * (s.reps || 0);
        }
      }
      if (maxKg > 0) {
        points.push({
          dateIso: w.dateIso,
          label: shortDate,
          value: Math.round(maxKg * 10) / 10,
          secondaryValue: Math.round(totalVolKg),
          unitLabel: 'kg max',
        });
      }
    } else if (format === 'cardio') {
      let totalKm = 0;
      let totalMin = 0;
      for (const ex of matches) {
        totalKm += toKm(ex.distance || 0, ex.distanceUnit || 'km');
        totalMin += ex.durationMinutes || w.durationMinutes || 0;
      }
      if (totalKm > 0) {
        points.push({
          dateIso: w.dateIso,
          label: shortDate,
          value: Math.round(totalKm * 100) / 100,
          secondaryValue: totalMin,
          unitLabel: 'km',
        });
      } else if (totalMin > 0) {
        points.push({
          dateIso: w.dateIso,
          label: shortDate,
          value: totalMin,
          unitLabel: 'min',
        });
      }
    } else {
      let totalReps = 0;
      let maxHold = 0;
      for (const ex of matches) {
        const sets = Math.max(1, ex.setCount || 1);
        totalReps += (ex.reps || 0) * sets;
        if ((ex.holdSeconds || 0) > maxHold) maxHold = ex.holdSeconds || 0;
      }
      if (totalReps > 0) {
        points.push({
          dateIso: w.dateIso,
          label: shortDate,
          value: totalReps,
          unitLabel: 'total reps',
        });
      } else if (maxHold > 0) {
        points.push({
          dateIso: w.dateIso,
          label: shortDate,
          value: maxHold,
          unitLabel: 'sec hold',
        });
      }
    }
  }

  return points.slice(-12);
}

export function getLatestMeasurement(
  entries: BodyMeasurementEntry[]
): BodyMeasurementEntry | null {
  if (entries.length === 0) return null;
  return [...entries].sort(
    (a, b) => b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso)
  )[0];
}
