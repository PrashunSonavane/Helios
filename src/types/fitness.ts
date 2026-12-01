export type WorkoutFormat = 'strength' | 'cardio' | 'bodyweight';

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'legs'
  | 'shoulders'
  | 'arms'
  | 'core'
  | 'full_body'
  | 'cardio'
  | 'mobility';

export type WeightUnit = 'kg' | 'lb';
export type DistanceUnit = 'km' | 'mi';
export type CardioIntensity = 'easy' | 'moderate' | 'hard';

export interface StrengthSet {
  reps: number;
  weight: number;
  unit: WeightUnit;
}

export interface ExerciseLog {
  id: string;
  name: string;
  format: WorkoutFormat;
  muscleGroup: MuscleGroup;
  /** Strength sets (reps x weight) */
  sets?: StrengthSet[];
  /** Cardio metrics */
  distance?: number;
  distanceUnit?: DistanceUnit;
  durationMinutes?: number;
  intensity?: CardioIntensity;
  /** Bodyweight / Core / Mobility metrics */
  setCount?: number;
  reps?: number;
  holdSeconds?: number;
}

export interface WorkoutRecord {
  id: string;
  dateIso: string; // YYYY-MM-DD
  title: string;
  primaryFormat: WorkoutFormat;
  durationMinutes: number;
  exercises: ExerciseLog[];
  notes?: string;
  templateId?: string;
  createdAtIso: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  primaryFormat: WorkoutFormat;
  defaultDurationMinutes: number;
  exercises: ExerciseLog[];
  isBuiltIn?: boolean;
}

export interface CustomExerciseDef {
  id: string;
  name: string;
  format: WorkoutFormat;
  muscleGroup: MuscleGroup;
}

export interface BodyMeasurementEntry {
  id: string;
  dateIso: string; // YYYY-MM-DD
  /** Always stored canonically in kg & cm so switching units never distorts history */
  weightKg: number;
  heightCm: number;
  waistCm?: number;
  notes?: string;
  createdAtIso: string;
}

export interface FitnessAiInsight {
  headline: string;
  observations: string[];
  nextStepSuggestion: string;
  disclaimer: string;
  generatedAtIso: string;
}
