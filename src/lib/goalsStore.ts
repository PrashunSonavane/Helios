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
  GoalAutoLinkMetric,
  GoalCadence,
  GoalDomain,
  GoalMilestone,
  GoalRecord,
  GoalStatus,
  GoalTrackingMode,
  HeliosCommandMessage,
  WeeklyReviewSynthesis,
} from '../types/goals';

const GOALS_LOCAL_KEY = 'helios_goals_v1';
const WEEKLY_REVIEW_LOCAL_KEY = 'helios_weekly_review_v1';
const COMMAND_CHAT_LOCAL_KEY = 'helios_command_chat_v1';

const VALID_DOMAINS = new Set<GoalDomain>([
  'academics',
  'gate',
  'fitness',
  'finance',
  'focus',
  'opportunities',
  'chess',
  'reading',
  'personal',
]);

const VALID_STATUSES = new Set<GoalStatus>(['active', 'paused', 'completed', 'archived']);
const VALID_CADENCES = new Set<GoalCadence>(['weekly', 'monthly', 'deadline', 'ongoing']);
const VALID_MODES = new Set<GoalTrackingMode>(['auto_linked', 'milestones', 'manual_count']);
const VALID_METRICS = new Set<GoalAutoLinkMetric>([
  'workouts_weekly',
  'workouts_monthly',
  'focus_sessions_weekly',
  'focus_sessions_monthly',
  'focus_minutes_weekly',
  'gate_chapters_completed',
  'gate_subtopics_completed',
  'finance_monthly_spend_cap',
  'academic_tasks_completed',
  'registered_events_count',
  'chess_games_played',
  'chess_rapid_rating',
  'books_completed',
  'pages_read',
]);

function normalizeMilestones(raw: unknown): GoalMilestone[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 20)
    .map((m, idx) => {
      if (!m || typeof m !== 'object') return null;
      const obj = m as Partial<GoalMilestone>;
      const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 140) : '';
      if (!title) return null;
      return {
        id: typeof obj.id === 'string' && obj.id ? sanitizeDocId(obj.id) : `ms_${idx}`,
        title,
        done: Boolean(obj.done),
      };
    })
    .filter((m): m is GoalMilestone => Boolean(m));
}

export function readLocalGoals(): GoalRecord[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(GOALS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalGoals(goals: GoalRecord[]): void {
  const trimmed = goals.slice(0, 150);
  mirrorRecordToIdb(GOALS_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(GOALS_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncGoalsFromFirestore(uid: string): Promise<GoalRecord[]> {
  const local = readLocalGoals();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/goals`;
  try {
    const q = query(collection(db, 'users', uid, 'goals'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;

    const remote: GoalRecord[] = snap.docs.map((d) => {
      const data = d.data();
      const domain: GoalDomain = VALID_DOMAINS.has(data.domain) ? data.domain : 'personal';
      const status: GoalStatus = VALID_STATUSES.has(data.status) ? data.status : 'active';
      const cadence: GoalCadence = VALID_CADENCES.has(data.cadence) ? data.cadence : 'ongoing';
      const trackingMode: GoalTrackingMode = VALID_MODES.has(data.trackingMode)
        ? data.trackingMode
        : 'milestones';
      const autoMetric: GoalAutoLinkMetric | undefined = VALID_METRICS.has(data.autoMetric)
        ? data.autoMetric
        : undefined;

      return {
        id: String(data.id || d.id),
        title: String(data.title || 'Untitled Goal').slice(0, 160),
        domain,
        status,
        cadence,
        trackingMode,
        autoMetric,
        targetValue: Math.max(1, Number(data.targetValue || 1)),
        currentValue: Math.max(0, Number(data.currentValue || 0)),
        unit: String(data.unit || 'steps').slice(0, 32),
        targetDateIso:
          typeof data.targetDateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.targetDateIso)
            ? data.targetDateIso
            : undefined,
        milestones: normalizeMilestones(data.milestones),
        notes: typeof data.notes === 'string' && data.notes ? data.notes.slice(0, 600) : undefined,
        createdAtIso:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
        updatedAtIso:
          typeof data.updatedAt?.toDate === 'function'
            ? data.updatedAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });

    const map = new Map<string, GoalRecord>();
    for (const item of [...remote, ...local]) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    const merged = Array.from(map.values())
      .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso))
      .slice(0, 150);
    writeLocalGoals(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveGoal(uid: string, goal: GoalRecord): Promise<void> {
  const safeId = sanitizeDocId(goal.id);
  const ref = doc(db, 'users', uid, 'goals', safeId);
  const existingSnap = await getDoc(ref);
  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    title: goal.title.trim().slice(0, 160) || 'Untitled Goal',
    domain: VALID_DOMAINS.has(goal.domain) ? goal.domain : 'personal',
    status: VALID_STATUSES.has(goal.status) ? goal.status : 'active',
    cadence: VALID_CADENCES.has(goal.cadence) ? goal.cadence : 'ongoing',
    trackingMode: VALID_MODES.has(goal.trackingMode) ? goal.trackingMode : 'milestones',
    targetValue: Math.min(100_000_000, Math.max(1, Math.round(Number(goal.targetValue || 1) * 100) / 100)),
    currentValue: Math.min(100_000_000, Math.max(0, Math.round(Number(goal.currentValue || 0) * 100) / 100)),
    unit: (goal.unit || 'steps').trim().slice(0, 32) || 'steps',
    milestones: normalizeMilestones(goal.milestones),
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (goal.autoMetric && VALID_METRICS.has(goal.autoMetric)) {
    payload.autoMetric = goal.autoMetric;
  }
  if (goal.targetDateIso && /^\d{4}-\d{2}-\d{2}$/.test(goal.targetDateIso)) {
    payload.targetDateIso = goal.targetDateIso;
  }
  if (goal.notes?.trim()) {
    payload.notes = goal.notes.trim().slice(0, 600);
  }
  await setDoc(ref, payload);
}

async function rawDeleteGoal(uid: string, goalId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'goals', sanitizeDocId(goalId)));
}

registerSyncHandler('goals', {
  upsert: (uid, payload) => rawSaveGoal(uid, payload as GoalRecord),
  delete: (uid, docId) => rawDeleteGoal(uid, docId),
});

export async function saveGoalToFirestore(
  uid: string | null | undefined,
  goal: GoalRecord
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'goals',
    docId: sanitizeDocId(goal.id),
    op: 'upsert',
    payload: goal,
  });
}

export async function deleteGoalInFirestore(
  uid: string | null | undefined,
  goalId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'goals',
    docId: sanitizeDocId(goalId),
    op: 'delete',
  });
}

// ---------- LOCAL CACHE FOR WEEKLY REVIEW & AI COMMAND CHAT ----------

export function readLocalWeeklyReview(): WeeklyReviewSynthesis | null {
  try {
    const raw = localStorage.getItem(scopedStorageKey(WEEKLY_REVIEW_LOCAL_KEY));
    if (!raw) return null;
    return JSON.parse(raw) as WeeklyReviewSynthesis;
  } catch {
    return null;
  }
}

export function writeLocalWeeklyReview(review: WeeklyReviewSynthesis): void {
  mirrorRecordToIdb(WEEKLY_REVIEW_LOCAL_KEY, review);
  try {
    localStorage.setItem(scopedStorageKey(WEEKLY_REVIEW_LOCAL_KEY), JSON.stringify(review));
  } catch {
    // Ignore storage quota errors
  }
}

export function readLocalCommandChat(): HeliosCommandMessage[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(COMMAND_CHAT_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(-30) : [];
  } catch {
    return [];
  }
}

export function writeLocalCommandChat(messages: HeliosCommandMessage[]): void {
  const trimmed = messages.slice(-30);
  mirrorRecordToIdb(COMMAND_CHAT_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(COMMAND_CHAT_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}
