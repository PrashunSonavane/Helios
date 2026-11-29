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
import type {
  GateMistakeEntry,
  GateTopicProgress,
  Opportunity,
  RegisteredEvent,
  StudentProfile,
} from '../types/workspace';

export const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type CacheKey =
  | 'daily_briefing'
  | 'email_analyses'
  | 'linkedin_extractions'
  | 'public_opportunities'
  | 'gate_daily_drill'
  | 'assignment_summaries';

export interface CachedPayload<T> {
  fetchedAtMs: number;
  dateKey?: string;
  data: T;
}

function localCacheKey(key: CacheKey): string {
  return `kairo_cache_v2_${key}`;
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

/**
 * Strips undefined values recursively because Firestore rejects `undefined` in maps.
 */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

// ---------- 6-HOUR COOLDOWN AI & FEED CACHE (localStorage + Firestore) ----------

export function readLocalCache<T>(
  key: CacheKey,
  maxAgeMs = SIX_HOURS_MS,
  requiredDateKey?: string
): CachedPayload<T> | null {
  try {
    const raw = localStorage.getItem(localCacheKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPayload<T>;
    if (!parsed || typeof parsed.fetchedAtMs !== 'number') return null;
    if (requiredDateKey && parsed.dateKey !== requiredDateKey) return null;
    if (maxAgeMs > 0 && Date.now() - parsed.fetchedAtMs > maxAgeMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeLocalCache<T>(key: CacheKey, data: T, dateKey?: string): CachedPayload<T> {
  const entry: CachedPayload<T> = {
    fetchedAtMs: Date.now(),
    ...(dateKey ? { dateKey } : {}),
    data,
  };
  try {
    localStorage.setItem(localCacheKey(key), JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
  return entry;
}

export async function loadCacheFromFirestoreOrLocal<T>(
  uid: string | null | undefined,
  key: CacheKey,
  maxAgeMs = SIX_HOURS_MS,
  requiredDateKey?: string
): Promise<CachedPayload<T> | null> {
  const local = readLocalCache<T>(key, maxAgeMs, requiredDateKey);
  if (local) return local;
  if (!uid || !auth.currentUser?.emailVerified) return null;

  const docPath = `users/${uid}/cache/${key}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'cache', key));
    if (!snap.exists()) return null;
    const raw = snap.data() as {
      fetchedAtMs?: number;
      dateKey?: string;
      payload?: { value?: T };
    };
    if (typeof raw.fetchedAtMs !== 'number' || !raw.payload || !('value' in raw.payload)) {
      return null;
    }
    if (requiredDateKey && raw.dateKey !== requiredDateKey) return null;
    if (maxAgeMs > 0 && Date.now() - raw.fetchedAtMs > maxAgeMs) return null;

    const entry: CachedPayload<T> = {
      fetchedAtMs: raw.fetchedAtMs,
      ...(raw.dateKey ? { dateKey: raw.dateKey } : {}),
      data: raw.payload.value as T,
    };
    try {
      localStorage.setItem(localCacheKey(key), JSON.stringify(entry));
    } catch {
      // Ignore storage error
    }
    return entry;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, docPath);
    } catch {
      return null;
    }
  }
}

export async function saveCacheToLocalAndFirestore<T>(
  uid: string | null | undefined,
  key: CacheKey,
  data: T,
  dateKey?: string
): Promise<CachedPayload<T>> {
  const entry = writeLocalCache(key, data, dateKey);
  if (!uid || !auth.currentUser?.emailVerified) return entry;

  const docPath = `users/${uid}/cache/${key}`;
  try {
    const payloadDoc: Record<string, unknown> = {
      userId: uid,
      cacheKey: key,
      fetchedAtMs: entry.fetchedAtMs,
      payload: stripUndefined({ value: data }),
      updatedAt: serverTimestamp(),
    };
    if (dateKey) {
      payloadDoc.dateKey = dateKey.slice(0, 20);
    }
    await setDoc(doc(db, 'users', uid, 'cache', key), payloadDoc);
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Local cache remains intact
    }
  }
  return entry;
}

// ---------- REGISTERED EVENTS COUNTDOWNS ----------

const REG_EVENTS_LOCAL_KEY = 'kairo_registered_events_v2';

export function readLocalRegisteredEvents(): RegisteredEvent[] {
  try {
    const raw = localStorage.getItem(REG_EVENTS_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalRegisteredEvents(events: RegisteredEvent[]): void {
  try {
    localStorage.setItem(REG_EVENTS_LOCAL_KEY, JSON.stringify(events));
  } catch {
    // Ignore storage error
  }
}

export async function syncRegisteredEventsFromFirestore(uid: string): Promise<RegisteredEvent[]> {
  const local = readLocalRegisteredEvents();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/registeredEvents`;
  try {
    const q = query(collection(db, 'users', uid, 'registeredEvents'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const remote: RegisteredEvent[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        title: String(data.title || 'Registered Event'),
        organizer: String(data.organizer || ''),
        targetDateIso: String(data.targetDateIso || ''),
        category: String(data.category || 'event'),
        sourceUrl: typeof data.sourceUrl === 'string' && data.sourceUrl ? data.sourceUrl : undefined,
        notes: typeof data.notes === 'string' && data.notes ? data.notes : undefined,
        isCustom: Boolean(data.isCustom),
      };
    });
    const mergedMap = new Map<string, RegisteredEvent>();
    for (const ev of local) mergedMap.set(ev.id, ev);
    for (const ev of remote) mergedMap.set(ev.id, ev);
    const merged = Array.from(mergedMap.values());
    writeLocalRegisteredEvents(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

export async function upsertRegisteredEventInFirestore(
  uid: string | null | undefined,
  event: RegisteredEvent
): Promise<void> {
  if (!uid || !auth.currentUser?.emailVerified) return;
  const safeId = sanitizeDocId(event.id);
  const docPath = `users/${uid}/registeredEvents/${safeId}`;
  try {
    const ref = doc(db, 'users', uid, 'registeredEvents', safeId);
    const existingSnap = await getDoc(ref);
    const baseData: Record<string, unknown> = {
      userId: uid,
      id: safeId,
      title: event.title.slice(0, 200),
      organizer: event.organizer.slice(0, 160),
      targetDateIso: /^\d{4}-\d{2}-\d{2}$/.test(event.targetDateIso)
        ? event.targetDateIso
        : new Date().toISOString().slice(0, 10),
      category: event.category.slice(0, 60),
      isCustom: Boolean(event.isCustom),
      updatedAt: serverTimestamp(),
      createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    };
    if (event.sourceUrl) baseData.sourceUrl = event.sourceUrl.slice(0, 500);
    if (event.notes) baseData.notes = event.notes.slice(0, 1000);
    await setDoc(ref, baseData);
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Local storage keeps state safe
    }
  }
}

export async function removeRegisteredEventInFirestore(
  uid: string | null | undefined,
  eventId: string
): Promise<void> {
  if (!uid || !auth.currentUser?.emailVerified) return;
  const safeId = sanitizeDocId(eventId);
  const docPath = `users/${uid}/registeredEvents/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'registeredEvents', safeId));
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    } catch {
      // Ignore fallback
    }
  }
}

// ---------- CUSTOM / QUICK-PASTED OPPORTUNITIES ----------

const CUSTOM_OPPS_LOCAL_KEY = 'kairo_custom_opps_v2';

export function readLocalCustomOpportunities(): Opportunity[] {
  try {
    const raw = localStorage.getItem(CUSTOM_OPPS_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalCustomOpportunities(items: Opportunity[]): void {
  try {
    localStorage.setItem(CUSTOM_OPPS_LOCAL_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage error
  }
}

export async function syncCustomOpportunitiesFromFirestore(uid: string): Promise<Opportunity[]> {
  const local = readLocalCustomOpportunities();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/customOpportunities`;
  try {
    const q = query(collection(db, 'users', uid, 'customOpportunities'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const remote: Opportunity[] = snap.docs
      .map((d) => d.data().data as Opportunity | undefined)
      .filter((x): x is Opportunity => Boolean(x?.id && x?.title));
    const map = new Map<string, Opportunity>();
    for (const item of local) map.set(item.id, item);
    for (const item of remote) map.set(item.id, item);
    const merged = Array.from(map.values());
    writeLocalCustomOpportunities(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

export async function saveCustomOpportunityToFirestore(
  uid: string | null | undefined,
  opp: Opportunity
): Promise<void> {
  if (!uid || !auth.currentUser?.emailVerified) return;
  const safeId = sanitizeDocId(opp.id);
  const docPath = `users/${uid}/customOpportunities/${safeId}`;
  try {
    const ref = doc(db, 'users', uid, 'customOpportunities', safeId);
    const existingSnap = await getDoc(ref);
    await setDoc(ref, {
      userId: uid,
      id: safeId,
      data: stripUndefined({ ...opp, id: safeId }),
      createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Local fallback active
    }
  }
}

// ---------- GATE CS & DA SYLLABUS PROGRESS ----------

const GATE_TOPICS_LOCAL_KEY = 'kairo_gate_topics_v1';

export function readLocalGateTopics(): Record<string, GateTopicProgress> {
  try {
    const raw = localStorage.getItem(GATE_TOPICS_LOCAL_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function writeLocalGateTopics(map: Record<string, GateTopicProgress>): void {
  try {
    localStorage.setItem(GATE_TOPICS_LOCAL_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage error
  }
}

export async function syncGateTopicsFromFirestore(
  uid: string
): Promise<Record<string, GateTopicProgress>> {
  const local = readLocalGateTopics();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/gateTopics`;
  try {
    const q = query(collection(db, 'users', uid, 'gateTopics'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const merged: Record<string, GateTopicProgress> = { ...local };
    for (const d of snap.docs) {
      const data = d.data();
      const topicId = String(data.topicId || d.id);
      merged[topicId] = {
        topicId,
        status: data.status || 'todo',
        revisionStage: typeof data.revisionStage === 'number' ? data.revisionStage : 0,
        completed:
          typeof data.completed === 'boolean'
            ? data.completed
            : data.status === 'mastered',
        completedSubtopics: Array.isArray(data.completedSubtopics)
          ? data.completedSubtopics.filter((s): s is string => typeof s === 'string').slice(0, 30)
          : undefined,
        notes: typeof data.notes === 'string' ? data.notes.slice(0, 2000) : undefined,
        nextRevisionIso:
          typeof data.nextRevisionIso === 'string' && data.nextRevisionIso
            ? data.nextRevisionIso
            : undefined,
        lastStudiedIso:
          typeof data.lastStudiedIso === 'string' && data.lastStudiedIso
            ? data.lastStudiedIso
            : undefined,
      };
    }
    writeLocalGateTopics(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

export async function saveGateTopicToFirestore(
  uid: string | null | undefined,
  progress: GateTopicProgress
): Promise<void> {
  if (!uid || !auth.currentUser?.emailVerified) return;
  const safeId = sanitizeDocId(progress.topicId);
  const docPath = `users/${uid}/gateTopics/${safeId}`;
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      topicId: safeId,
      status: progress.status,
      revisionStage: Math.max(0, Math.min(3, Math.round(progress.revisionStage))),
      completed: Boolean(progress.completed ?? progress.status === 'mastered'),
      updatedAt: serverTimestamp(),
    };
    if (Array.isArray(progress.completedSubtopics)) {
      payload.completedSubtopics = progress.completedSubtopics
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 30)
        .map((s) => s.slice(0, 160));
    }
    if (typeof progress.notes === 'string') {
      payload.notes = progress.notes.slice(0, 2000);
    }
    if (progress.nextRevisionIso) {
      payload.nextRevisionIso = progress.nextRevisionIso.slice(0, 20);
    }
    if (progress.lastStudiedIso) {
      payload.lastStudiedIso = progress.lastStudiedIso.slice(0, 40);
    }
    await setDoc(doc(db, 'users', uid, 'gateTopics', safeId), payload);
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Local fallback active
    }
  }
}

// ---------- GATE MISTAKE NOTEBOOK (ERROR LOG) ----------

const GATE_MISTAKES_LOCAL_KEY = 'kairo_gate_mistakes_v1';

export function readLocalGateMistakes(): GateMistakeEntry[] {
  try {
    const raw = localStorage.getItem(GATE_MISTAKES_LOCAL_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalGateMistakes(items: GateMistakeEntry[]): void {
  try {
    localStorage.setItem(GATE_MISTAKES_LOCAL_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage error
  }
}

export async function syncGateMistakesFromFirestore(uid: string): Promise<GateMistakeEntry[]> {
  const local = readLocalGateMistakes();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/gateMistakes`;
  try {
    const q = query(collection(db, 'users', uid, 'gateMistakes'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const remote: GateMistakeEntry[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        subject: String(data.subject || 'General'),
        topic: String(data.topic || 'Concept'),
        mistake: String(data.mistake || ''),
        formulaOrFix: String(data.formulaOrFix || ''),
        sourceTag: String(data.sourceTag || 'PYQ / Practice'),
        createdAtIso:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });
    const map = new Map<string, GateMistakeEntry>();
    for (const m of local) map.set(m.id, m);
    for (const m of remote) map.set(m.id, m);
    const merged = Array.from(map.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
    writeLocalGateMistakes(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

export async function saveGateMistakeToFirestore(
  uid: string | null | undefined,
  entry: GateMistakeEntry
): Promise<void> {
  if (!uid || !auth.currentUser?.emailVerified) return;
  const safeId = sanitizeDocId(entry.id);
  const docPath = `users/${uid}/gateMistakes/${safeId}`;
  try {
    const ref = doc(db, 'users', uid, 'gateMistakes', safeId);
    const existingSnap = await getDoc(ref);
    await setDoc(ref, {
      userId: uid,
      id: safeId,
      subject: entry.subject.slice(0, 120),
      topic: entry.topic.slice(0, 160),
      mistake: entry.mistake.slice(0, 1200),
      formulaOrFix: entry.formulaOrFix.slice(0, 1200),
      sourceTag: entry.sourceTag.slice(0, 80),
      createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Local fallback active
    }
  }
}

export async function deleteGateMistakeInFirestore(
  uid: string | null | undefined,
  mistakeId: string
): Promise<void> {
  if (!uid || !auth.currentUser?.emailVerified) return;
  const safeId = sanitizeDocId(mistakeId);
  const docPath = `users/${uid}/gateMistakes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'gateMistakes', safeId));
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    } catch {
      // Ignore fallback
    }
  }
}

// ---------- USER PROFILE SETTINGS ----------

export async function saveStudentProfileToFirestore(
  uid: string | null | undefined,
  profile: StudentProfile
): Promise<void> {
  if (!uid || !auth.currentUser?.emailVerified) return;
  const docPath = `users/${uid}/profile/settings`;
  try {
    await setDoc(doc(db, 'users', uid, 'profile', 'settings'), {
      userId: uid,
      year: profile.year.slice(0, 80),
      branch: profile.branch.slice(0, 120),
      university: profile.university.slice(0, 120),
      city: profile.city.slice(0, 80),
      interests: profile.interests.slice(0, 12).map((i) => String(i).slice(0, 60)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } catch {
      // Local storage preserves profile
    }
  }
}

export async function loadStudentProfileFromFirestore(
  uid: string
): Promise<StudentProfile | null> {
  if (!auth.currentUser?.emailVerified) return null;
  const docPath = `users/${uid}/profile/settings`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'profile', 'settings'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      year: String(data.year || '1st Year B.Tech'),
      branch: String(data.branch || 'AI & Data Science'),
      university: String(data.university || 'University of Mumbai'),
      city: String(data.city || 'Mumbai, India'),
      interests: Array.isArray(data.interests) ? data.interests.map(String) : [],
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, docPath);
    } catch {
      return null;
    }
  }
}
