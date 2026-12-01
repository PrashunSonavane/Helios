import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebaseAuth';
import { OperationType, handleFirestoreError, sanitizeDocId } from './firestoreStore';
import { mirrorRecordToIdb } from './offlineStore';
import { enqueueFirestoreMutation, registerSyncHandler } from './syncQueue';
import { scopedStorageKey } from './demoMode';
import type {
  BodyMeasurementEntry,
  CustomExerciseDef,
  ExerciseLog,
  WorkoutRecord,
  WorkoutTemplate,
} from '../types/fitness';

const WORKOUTS_LOCAL_KEY = 'helios_fitness_workouts_v1';
const TEMPLATES_LOCAL_KEY = 'helios_fitness_templates_v1';
const MEASUREMENTS_LOCAL_KEY = 'helios_fitness_measurements_v1';
const CUSTOM_EXERCISES_LOCAL_KEY = 'helios_fitness_custom_exercises_v1';

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeExerciseLogs(exercises: ExerciseLog[]): ExerciseLog[] {
  return exercises.slice(0, 25).map((ex, idx) => {
    const clean: ExerciseLog = {
      id: sanitizeDocId(ex.id || `ex_${idx}`),
      name: String(ex.name || 'Exercise').trim().slice(0, 100),
      format:
        ex.format === 'cardio' || ex.format === 'bodyweight' ? ex.format : 'strength',
      muscleGroup: ex.muscleGroup || (ex.format === 'cardio' ? 'cardio' : 'full_body'),
    };
    if (clean.format === 'strength' && Array.isArray(ex.sets)) {
      clean.sets = ex.sets.slice(0, 20).map((s) => ({
        reps: Math.min(500, Math.max(0, Math.round(Number(s.reps) || 0))),
        weight: Math.min(1000, Math.max(0, Math.round((Number(s.weight) || 0) * 10) / 10)),
        unit: s.unit === 'lb' ? 'lb' : 'kg',
      }));
    }
    if (clean.format === 'cardio') {
      if (typeof ex.distance === 'number' && Number.isFinite(ex.distance) && ex.distance >= 0) {
        clean.distance = Math.min(500, Math.round(ex.distance * 100) / 100);
        clean.distanceUnit = ex.distanceUnit === 'mi' ? 'mi' : 'km';
      }
      if (typeof ex.durationMinutes === 'number' && Number.isFinite(ex.durationMinutes) && ex.durationMinutes > 0) {
        clean.durationMinutes = Math.min(600, Math.round(ex.durationMinutes));
      }
      if (ex.intensity === 'easy' || ex.intensity === 'moderate' || ex.intensity === 'hard') {
        clean.intensity = ex.intensity;
      }
    }
    if (clean.format === 'bodyweight') {
      if (typeof ex.setCount === 'number' && Number.isFinite(ex.setCount) && ex.setCount > 0) {
        clean.setCount = Math.min(50, Math.round(ex.setCount));
      }
      if (typeof ex.reps === 'number' && Number.isFinite(ex.reps) && ex.reps > 0) {
        clean.reps = Math.min(1000, Math.round(ex.reps));
      }
      if (typeof ex.holdSeconds === 'number' && Number.isFinite(ex.holdSeconds) && ex.holdSeconds > 0) {
        clean.holdSeconds = Math.min(7200, Math.round(ex.holdSeconds));
      }
    }
    return clean;
  });
}

// ---------- WORKOUTS (localStorage + /users/{uid}/workouts/{workoutId}) ----------

export function readLocalWorkouts(): WorkoutRecord[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(WORKOUTS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalWorkouts(workouts: WorkoutRecord[]): void {
  const trimmed = workouts.slice(0, 250);
  mirrorRecordToIdb(WORKOUTS_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(WORKOUTS_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncWorkoutsFromFirestore(uid: string): Promise<WorkoutRecord[]> {
  const local = readLocalWorkouts();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/workouts`;
  try {
    const q = query(collection(db, 'users', uid, 'workouts'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;

    const remote: WorkoutRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        dateIso: String(data.dateIso || new Date().toISOString().slice(0, 10)),
        title: String(data.title || 'Workout'),
        primaryFormat:
          data.primaryFormat === 'cardio' || data.primaryFormat === 'bodyweight'
            ? data.primaryFormat
            : 'strength',
        durationMinutes: Number(data.durationMinutes || 30),
        exercises: Array.isArray(data.exercises) ? (data.exercises as ExerciseLog[]) : [],
        notes: typeof data.notes === 'string' && data.notes ? data.notes : undefined,
        templateId: typeof data.templateId === 'string' && data.templateId ? data.templateId : undefined,
        createdAtIso:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });

    const map = new Map<string, WorkoutRecord>();
    for (const item of [...remote, ...local]) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    const merged = Array.from(map.values())
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso))
      .slice(0, 250);
    writeLocalWorkouts(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveWorkout(uid: string, workout: WorkoutRecord): Promise<void> {
  const safeId = sanitizeDocId(workout.id);
  const ref = doc(db, 'users', uid, 'workouts', safeId);
  const existingSnap = await getDoc(ref);
  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    dateIso: /^\d{4}-\d{2}-\d{2}$/.test(workout.dateIso)
      ? workout.dateIso
      : new Date().toISOString().slice(0, 10),
    title: workout.title.trim().slice(0, 140) || 'Workout',
    primaryFormat: workout.primaryFormat,
    durationMinutes: Math.min(600, Math.max(1, Math.round(workout.durationMinutes || 20))),
    exercises: stripUndefinedDeep(sanitizeExerciseLogs(workout.exercises)),
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (workout.notes?.trim()) {
    payload.notes = workout.notes.trim().slice(0, 1000);
  }
  if (workout.templateId?.trim()) {
    payload.templateId = sanitizeDocId(workout.templateId);
  }
  await setDoc(ref, payload);
}

async function rawDeleteWorkout(uid: string, workoutId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'workouts', sanitizeDocId(workoutId)));
}

registerSyncHandler('workouts', {
  upsert: (uid, payload) => rawSaveWorkout(uid, payload as WorkoutRecord),
  delete: (uid, docId) => rawDeleteWorkout(uid, docId),
});

export async function saveWorkoutToFirestore(
  uid: string | null | undefined,
  workout: WorkoutRecord
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'workouts',
    docId: sanitizeDocId(workout.id),
    op: 'upsert',
    payload: workout,
  });
}

export async function deleteWorkoutInFirestore(
  uid: string | null | undefined,
  workoutId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'workouts',
    docId: sanitizeDocId(workoutId),
    op: 'delete',
  });
}

// ---------- CUSTOM WORKOUT TEMPLATES (localStorage + /users/{uid}/workoutTemplates/{templateId}) ----------

export function readLocalWorkoutTemplates(): WorkoutTemplate[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(TEMPLATES_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalWorkoutTemplates(templates: WorkoutTemplate[]): void {
  const trimmed = templates.slice(0, 40);
  mirrorRecordToIdb(TEMPLATES_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(TEMPLATES_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage error
  }
}

export async function syncWorkoutTemplatesFromFirestore(uid: string): Promise<WorkoutTemplate[]> {
  const local = readLocalWorkoutTemplates();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/workoutTemplates`;
  try {
    const q = query(collection(db, 'users', uid, 'workoutTemplates'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const remote: WorkoutTemplate[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        name: String(data.name || 'Custom Template'),
        primaryFormat:
          data.primaryFormat === 'cardio' || data.primaryFormat === 'bodyweight'
            ? data.primaryFormat
            : 'strength',
        defaultDurationMinutes: Number(data.defaultDurationMinutes || 35),
        exercises: Array.isArray(data.exercises) ? (data.exercises as ExerciseLog[]) : [],
        isBuiltIn: false,
      };
    });
    const map = new Map<string, WorkoutTemplate>();
    for (const t of [...remote, ...local]) {
      if (!map.has(t.id)) map.set(t.id, t);
    }
    const merged = Array.from(map.values()).slice(0, 40);
    writeLocalWorkoutTemplates(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveWorkoutTemplate(uid: string, template: WorkoutTemplate): Promise<void> {
  const safeId = sanitizeDocId(template.id);
  const ref = doc(db, 'users', uid, 'workoutTemplates', safeId);
  const existingSnap = await getDoc(ref);
  await setDoc(ref, {
    userId: uid,
    id: safeId,
    name: template.name.trim().slice(0, 120) || 'Custom Template',
    primaryFormat: template.primaryFormat,
    defaultDurationMinutes: Math.min(360, Math.max(5, Math.round(template.defaultDurationMinutes || 35))),
    exercises: stripUndefinedDeep(sanitizeExerciseLogs(template.exercises)),
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

async function rawDeleteWorkoutTemplate(uid: string, templateId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'workoutTemplates', sanitizeDocId(templateId)));
}

registerSyncHandler('workoutTemplates', {
  upsert: (uid, payload) => rawSaveWorkoutTemplate(uid, payload as WorkoutTemplate),
  delete: (uid, docId) => rawDeleteWorkoutTemplate(uid, docId),
});

export async function saveWorkoutTemplateToFirestore(
  uid: string | null | undefined,
  template: WorkoutTemplate
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'workoutTemplates',
    docId: sanitizeDocId(template.id),
    op: 'upsert',
    payload: template,
  });
}

export async function deleteWorkoutTemplateInFirestore(
  uid: string | null | undefined,
  templateId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'workoutTemplates',
    docId: sanitizeDocId(templateId),
    op: 'delete',
  });
}

// ---------- BODY MEASUREMENTS (localStorage + /users/{uid}/bodyMeasurements/{entryId}) ----------

export function readLocalBodyMeasurements(): BodyMeasurementEntry[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(MEASUREMENTS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalBodyMeasurements(entries: BodyMeasurementEntry[]): void {
  const trimmed = entries.slice(0, 120);
  mirrorRecordToIdb(MEASUREMENTS_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(MEASUREMENTS_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage error
  }
}

export async function syncBodyMeasurementsFromFirestore(
  uid: string
): Promise<BodyMeasurementEntry[]> {
  const local = readLocalBodyMeasurements();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/bodyMeasurements`;
  try {
    const q = query(collection(db, 'users', uid, 'bodyMeasurements'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const remote: BodyMeasurementEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        dateIso: String(data.dateIso || new Date().toISOString().slice(0, 10)),
        weightKg: Number(data.weightKg || 0),
        heightCm: Number(data.heightCm || 0),
        waistCm: typeof data.waistCm === 'number' ? data.waistCm : undefined,
        notes: typeof data.notes === 'string' && data.notes ? data.notes : undefined,
        createdAtIso:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });
    const map = new Map<string, BodyMeasurementEntry>();
    for (const item of [...remote, ...local]) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    const merged = Array.from(map.values())
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso) || b.createdAtIso.localeCompare(a.createdAtIso))
      .slice(0, 120);
    writeLocalBodyMeasurements(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveBodyMeasurement(uid: string, entry: BodyMeasurementEntry): Promise<void> {
  const safeId = sanitizeDocId(entry.id);
  const ref = doc(db, 'users', uid, 'bodyMeasurements', safeId);
  const existingSnap = await getDoc(ref);
  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    dateIso: /^\d{4}-\d{2}-\d{2}$/.test(entry.dateIso)
      ? entry.dateIso
      : new Date().toISOString().slice(0, 10),
    weightKg: Math.min(400, Math.max(15, Math.round(entry.weightKg * 10) / 10)),
    heightCm: Math.min(260, Math.max(80, Math.round(entry.heightCm * 10) / 10)),
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof entry.waistCm === 'number' && entry.waistCm >= 30 && entry.waistCm <= 250) {
    payload.waistCm = Math.round(entry.waistCm * 10) / 10;
  }
  if (entry.notes?.trim()) {
    payload.notes = entry.notes.trim().slice(0, 400);
  }
  await setDoc(ref, payload);
}

async function rawDeleteBodyMeasurement(uid: string, entryId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'bodyMeasurements', sanitizeDocId(entryId)));
}

registerSyncHandler('bodyMeasurements', {
  upsert: (uid, payload) => rawSaveBodyMeasurement(uid, payload as BodyMeasurementEntry),
  delete: (uid, docId) => rawDeleteBodyMeasurement(uid, docId),
});

export async function saveBodyMeasurementToFirestore(
  uid: string | null | undefined,
  entry: BodyMeasurementEntry
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'bodyMeasurements',
    docId: sanitizeDocId(entry.id),
    op: 'upsert',
    payload: entry,
  });
}

export async function deleteBodyMeasurementInFirestore(
  uid: string | null | undefined,
  entryId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'bodyMeasurements',
    docId: sanitizeDocId(entryId),
    op: 'delete',
  });
}

// ---------- CUSTOM EXERCISES (localStorage + IndexedDB) ----------

export function readLocalCustomExercises(): CustomExerciseDef[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(CUSTOM_EXERCISES_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalCustomExercises(items: CustomExerciseDef[]): void {
  const trimmed = items.slice(0, 60);
  mirrorRecordToIdb(CUSTOM_EXERCISES_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(CUSTOM_EXERCISES_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage error
  }
}
