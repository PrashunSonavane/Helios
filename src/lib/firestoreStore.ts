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
import type { HeliosCommandPreferences } from '../types/helios';
import type { FocusSessionRecord, QuickAcademicTask } from '../types/focus';
import { normalizeHeliosPreferences } from './contextEngine';
import { mirrorRecordToIdb } from './offlineStore';
import { enqueueFirestoreMutation, registerSyncHandler } from './syncQueue';
import { isDemoModeActive, scopedStorageKey } from './demoMode';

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
  return scopedStorageKey(`kairo_cache_v2_${key}`);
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
    if (key === 'daily_briefing' && !validateDailyBriefing(parsed.data).valid) {
      clearLocalCache('daily_briefing');
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalCache(key: CacheKey): void {
  try {
    localStorage.removeItem(localCacheKey(key));
  } catch {
    // Ignore storage error
  }
}

export function validateDailyBriefing(
  data: unknown
): { valid: true } | { valid: false; reason: string } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, reason: 'Malformed JSON field: daily briefing must be an object.' };
  }
  const obj = data as Record<string, unknown>;
  const errorSignatureRe =
    /ACCESS_TOKEN_TYPE_UNSUPPORTED|UNAUTHENTICATED|API_KEY_INVALID|google\.rpc/i;

  if (typeof obj.headline !== 'string' || !obj.headline.trim()) {
    return { valid: false, reason: 'Malformed JSON field: headline (missing or empty).' };
  }
  if (obj.headline.trim().startsWith('{') || errorSignatureRe.test(obj.headline)) {
    return { valid: false, reason: 'Malformed JSON field: headline (contains raw error text).' };
  }

  if (typeof obj.focusSummary !== 'string' || !obj.focusSummary.trim()) {
    return { valid: false, reason: 'Malformed JSON field: focusSummary (missing or empty).' };
  }
  if (errorSignatureRe.test(obj.focusSummary)) {
    return {
      valid: false,
      reason: 'Malformed JSON field: focusSummary (contains raw error text).',
    };
  }

  if (!Array.isArray(obj.topPriorities)) {
    return {
      valid: false,
      reason: 'Malformed JSON field: topPriorities (expected array).',
    };
  }
  if (obj.topPriorities.length === 0) {
    return {
      valid: false,
      reason: 'Malformed JSON field: topPriorities (empty list).',
    };
  }

  for (let i = 0; i < obj.topPriorities.length; i++) {
    const entry = obj.topPriorities[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return {
        valid: false,
        reason: `Malformed JSON field: topPriorities[${i}] (expected object).`,
      };
    }
    const item = entry as Record<string, unknown>;
    if (typeof item.title !== 'string' || !item.title.trim()) {
      return {
        valid: false,
        reason: `Malformed JSON field: topPriorities[${i}].title (missing or empty).`,
      };
    }
    if (typeof item.reason !== 'string' || !item.reason.trim()) {
      return {
        valid: false,
        reason: `Malformed JSON field: topPriorities[${i}].reason (missing or empty).`,
      };
    }
    if (typeof item.suggestedBlock !== 'string' || !item.suggestedBlock.trim()) {
      return {
        valid: false,
        reason: `Malformed JSON field: topPriorities[${i}].suggestedBlock (missing or empty).`,
      };
    }
  }

  if (typeof obj.tip !== 'string' || !obj.tip.trim()) {
    return { valid: false, reason: 'Malformed JSON field: tip (missing or empty).' };
  }

  return { valid: true };
}

export function isValidDailyBriefing(data: unknown): boolean {
  return validateDailyBriefing(data).valid;
}

/**
 * Removes any stale/corrupted briefing error payloads from localStorage so a fresh
 * Daily Briefing can load cleanly once Gemini authentication is working.
 */
export function purgeCorruptedBriefingCaches(): void {
  try {
    const legacyKeys = [
      'kairo_daily_briefing_error',
      'helios_daily_briefing_error',
      'daily_briefing_error',
      'kairo_cache_v1_daily_briefing',
    ];
    for (const k of legacyKeys) {
      localStorage.removeItem(k);
    }

    const raw = localStorage.getItem(localCacheKey('daily_briefing'));
    if (!raw) return;
    if (/ACCESS_TOKEN_TYPE_UNSUPPORTED|UNAUTHENTICATED|API_KEY_INVALID|google\.rpc/i.test(raw)) {
      localStorage.removeItem(localCacheKey('daily_briefing'));
      return;
    }
    const parsed = JSON.parse(raw) as CachedPayload<unknown>;
    if (!parsed || !isValidDailyBriefing(parsed.data)) {
      localStorage.removeItem(localCacheKey('daily_briefing'));
    }
  } catch {
    clearLocalCache('daily_briefing');
  }
}

export function writeLocalCache<T>(key: CacheKey, data: T, dateKey?: string): CachedPayload<T> {
  const entry: CachedPayload<T> = {
    fetchedAtMs: Date.now(),
    ...(dateKey ? { dateKey } : {}),
    data,
  };
  if (key === 'daily_briefing') {
    const check = validateDailyBriefing(data);
    if (!check.valid) {
      console.error('[Helios][cache] Refusing to cache invalid daily_briefing:', check.reason);
      clearLocalCache('daily_briefing');
      return entry;
    }
  }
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
  if (isDemoModeActive() || !uid || !auth.currentUser?.emailVerified) return null;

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
    if (key === 'daily_briefing') {
      const check = validateDailyBriefing(entry.data);
      if (!check.valid) {
        console.error(
          '[Helios][cache] Discarding invalid cached daily_briefing from Firestore:',
          check.reason
        );
        clearLocalCache('daily_briefing');
        return null;
      }
    }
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
  if (key === 'daily_briefing') {
    const check = validateDailyBriefing(data);
    if (!check.valid) {
      console.error(
        '[Helios][cache] Refusing to save invalid daily_briefing to 6-hour cache:',
        check.reason
      );
      clearLocalCache('daily_briefing');
      return {
        fetchedAtMs: Date.now(),
        ...(dateKey ? { dateKey } : {}),
        data,
      };
    }
  }
  const entry = writeLocalCache(key, data, dateKey);
  if (isDemoModeActive() || !uid || !auth.currentUser?.emailVerified) return entry;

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
    const raw = localStorage.getItem(scopedStorageKey(REG_EVENTS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalRegisteredEvents(events: RegisteredEvent[]): void {
  mirrorRecordToIdb(REG_EVENTS_LOCAL_KEY, events);
  try {
    localStorage.setItem(scopedStorageKey(REG_EVENTS_LOCAL_KEY), JSON.stringify(events));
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

async function rawUpsertRegisteredEvent(uid: string, event: RegisteredEvent): Promise<void> {
  const safeId = sanitizeDocId(event.id);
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
}

async function rawDeleteRegisteredEvent(uid: string, eventId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'registeredEvents', sanitizeDocId(eventId)));
}

registerSyncHandler('registeredEvents', {
  upsert: (uid, payload) => rawUpsertRegisteredEvent(uid, payload as RegisteredEvent),
  delete: (uid, docId) => rawDeleteRegisteredEvent(uid, docId),
});

export async function upsertRegisteredEventInFirestore(
  uid: string | null | undefined,
  event: RegisteredEvent
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'registeredEvents',
    docId: sanitizeDocId(event.id),
    op: 'upsert',
    payload: event,
  });
}

export async function removeRegisteredEventInFirestore(
  uid: string | null | undefined,
  eventId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'registeredEvents',
    docId: sanitizeDocId(eventId),
    op: 'delete',
  });
}

// ---------- CUSTOM / QUICK-PASTED OPPORTUNITIES ----------

const CUSTOM_OPPS_LOCAL_KEY = 'kairo_custom_opps_v2';

export function readLocalCustomOpportunities(): Opportunity[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(CUSTOM_OPPS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalCustomOpportunities(items: Opportunity[]): void {
  mirrorRecordToIdb(CUSTOM_OPPS_LOCAL_KEY, items);
  try {
    localStorage.setItem(scopedStorageKey(CUSTOM_OPPS_LOCAL_KEY), JSON.stringify(items));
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

async function rawSaveCustomOpportunity(uid: string, opp: Opportunity): Promise<void> {
  const safeId = sanitizeDocId(opp.id);
  const ref = doc(db, 'users', uid, 'customOpportunities', safeId);
  const existingSnap = await getDoc(ref);
  await setDoc(ref, {
    userId: uid,
    id: safeId,
    data: stripUndefined({ ...opp, id: safeId }),
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

registerSyncHandler('customOpportunities', {
  upsert: (uid, payload) => rawSaveCustomOpportunity(uid, payload as Opportunity),
});

export async function saveCustomOpportunityToFirestore(
  uid: string | null | undefined,
  opp: Opportunity
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'customOpportunities',
    docId: sanitizeDocId(opp.id),
    op: 'upsert',
    payload: opp,
  });
}

// ---------- GATE CS & DA SYLLABUS PROGRESS ----------

const GATE_TOPICS_LOCAL_KEY = 'kairo_gate_topics_v1';

export function readLocalGateTopics(): Record<string, GateTopicProgress> {
  try {
    const raw = localStorage.getItem(scopedStorageKey(GATE_TOPICS_LOCAL_KEY));
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function writeLocalGateTopics(map: Record<string, GateTopicProgress>): void {
  mirrorRecordToIdb(GATE_TOPICS_LOCAL_KEY, map);
  try {
    localStorage.setItem(scopedStorageKey(GATE_TOPICS_LOCAL_KEY), JSON.stringify(map));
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

async function rawSaveGateTopic(uid: string, progress: GateTopicProgress): Promise<void> {
  const safeId = sanitizeDocId(progress.topicId);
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
}

registerSyncHandler('gateTopics', {
  upsert: (uid, payload) => rawSaveGateTopic(uid, payload as GateTopicProgress),
});

export async function saveGateTopicToFirestore(
  uid: string | null | undefined,
  progress: GateTopicProgress
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'gateTopics',
    docId: sanitizeDocId(progress.topicId),
    op: 'upsert',
    payload: progress,
  });
}

// ---------- GATE MISTAKE NOTEBOOK (ERROR LOG) ----------

const GATE_MISTAKES_LOCAL_KEY = 'kairo_gate_mistakes_v1';

export function readLocalGateMistakes(): GateMistakeEntry[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(GATE_MISTAKES_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalGateMistakes(items: GateMistakeEntry[]): void {
  mirrorRecordToIdb(GATE_MISTAKES_LOCAL_KEY, items);
  try {
    localStorage.setItem(scopedStorageKey(GATE_MISTAKES_LOCAL_KEY), JSON.stringify(items));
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

async function rawSaveGateMistake(uid: string, entry: GateMistakeEntry): Promise<void> {
  const safeId = sanitizeDocId(entry.id);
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
}

async function rawDeleteGateMistake(uid: string, mistakeId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'gateMistakes', sanitizeDocId(mistakeId)));
}

registerSyncHandler('gateMistakes', {
  upsert: (uid, payload) => rawSaveGateMistake(uid, payload as GateMistakeEntry),
  delete: (uid, docId) => rawDeleteGateMistake(uid, docId),
});

export async function saveGateMistakeToFirestore(
  uid: string | null | undefined,
  entry: GateMistakeEntry
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'gateMistakes',
    docId: sanitizeDocId(entry.id),
    op: 'upsert',
    payload: entry,
  });
}

export async function deleteGateMistakeInFirestore(
  uid: string | null | undefined,
  mistakeId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'gateMistakes',
    docId: sanitizeDocId(mistakeId),
    op: 'delete',
  });
}

// ---------- USER PROFILE SETTINGS ----------

async function rawSaveStudentProfile(uid: string, profile: StudentProfile): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'profile', 'settings'), {
    userId: uid,
    year: profile.year.slice(0, 80),
    branch: profile.branch.slice(0, 120),
    university: profile.university.slice(0, 120),
    city: profile.city.slice(0, 80),
    interests: profile.interests.slice(0, 12).map((i) => String(i).slice(0, 60)),
    updatedAt: serverTimestamp(),
  });
}

registerSyncHandler('studentProfile', {
  upsert: (uid, payload) => rawSaveStudentProfile(uid, payload as StudentProfile),
});

export async function saveStudentProfileToFirestore(
  uid: string | null | undefined,
  profile: StudentProfile
): Promise<void> {
  mirrorRecordToIdb('kairo_student_profile_v1', profile);
  await enqueueFirestoreMutation({
    uid,
    collection: 'studentProfile',
    docId: 'settings',
    op: 'upsert',
    payload: profile,
  });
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

// ---------- HELIOS AI PERMISSIONS & MODULE PRIORITIES ----------

const HELIOS_PREFS_LOCAL_KEY = 'helios_command_prefs_v1';

export function readLocalHeliosPrefs(): HeliosCommandPreferences {
  try {
    const raw = localStorage.getItem(scopedStorageKey(HELIOS_PREFS_LOCAL_KEY));
    return normalizeHeliosPreferences(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeHeliosPreferences(null);
  }
}

export function writeLocalHeliosPrefs(prefs: HeliosCommandPreferences): void {
  mirrorRecordToIdb(HELIOS_PREFS_LOCAL_KEY, prefs);
  try {
    localStorage.setItem(scopedStorageKey(HELIOS_PREFS_LOCAL_KEY), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export async function loadHeliosPrefsFromFirestore(
  uid: string
): Promise<HeliosCommandPreferences | null> {
  if (!auth.currentUser?.emailVerified) return null;
  const docPath = `users/${uid}/profile/helios`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'profile', 'helios'));
    if (!snap.exists()) return null;
    const data = snap.data();
    const normalized = normalizeHeliosPreferences({
      modules: data.modules,
      defaultFocusWindowMinutes: data.defaultFocusWindowMinutes,
      updatedAtIso:
        typeof data.updatedAt?.toDate === 'function'
          ? data.updatedAt.toDate().toISOString()
          : new Date().toISOString(),
    });
    writeLocalHeliosPrefs(normalized);
    return normalized;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.GET, docPath);
    } catch {
      return null;
    }
  }
}

async function rawSaveHeliosPrefs(uid: string, prefs: HeliosCommandPreferences): Promise<void> {
  const clean = normalizeHeliosPreferences(prefs);
  await setDoc(doc(db, 'users', uid, 'profile', 'helios'), {
    userId: uid,
    modules: clean.modules,
    defaultFocusWindowMinutes: clean.defaultFocusWindowMinutes,
    updatedAt: serverTimestamp(),
  });
}

registerSyncHandler('heliosPrefs', {
  upsert: (uid, payload) => rawSaveHeliosPrefs(uid, payload as HeliosCommandPreferences),
});

export async function saveHeliosPrefsToFirestore(
  uid: string | null | undefined,
  prefs: HeliosCommandPreferences
): Promise<void> {
  writeLocalHeliosPrefs(prefs);
  await enqueueFirestoreMutation({
    uid,
    collection: 'heliosPrefs',
    docId: 'helios',
    op: 'upsert',
    payload: prefs,
  });
}

// ---------- FOCUS SESSIONS (TIMESTAMP-VERIFIED HISTORY) ----------

const FOCUS_SESSIONS_LOCAL_KEY = 'helios_focus_sessions_v1';

export function readLocalFocusSessions(): FocusSessionRecord[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(FOCUS_SESSIONS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalFocusSessions(sessions: FocusSessionRecord[]): void {
  const trimmed = sessions.slice(0, 120);
  mirrorRecordToIdb(FOCUS_SESSIONS_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(FOCUS_SESSIONS_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncFocusSessionsFromFirestore(uid: string): Promise<FocusSessionRecord[]> {
  const local = readLocalFocusSessions();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/focusSessions`;
  try {
    const q = query(collection(db, 'users', uid, 'focusSessions'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const remote: FocusSessionRecord[] = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          startedAtIso: String(data.startedAtIso || ''),
          completedAtIso: String(data.completedAtIso || ''),
          durationMinutes: Number(data.durationMinutes || 25),
          targetKind:
            data.targetKind === 'assignment' ||
            data.targetKind === 'gate' ||
            data.targetKind === 'custom'
              ? data.targetKind
              : 'untethered',
          targetId: data.targetId ? String(data.targetId) : undefined,
          targetLabel: String(data.targetLabel || 'Deep Focus'),
          dateKey: String(data.dateKey || ''),
        };
      })
      .sort((a, b) => b.completedAtIso.localeCompare(a.completedAtIso));

    const map = new Map<string, FocusSessionRecord>();
    for (const item of [...remote, ...local]) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    const merged = Array.from(map.values())
      .sort((a, b) => b.completedAtIso.localeCompare(a.completedAtIso))
      .slice(0, 120);
    writeLocalFocusSessions(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveFocusSession(uid: string, session: FocusSessionRecord): Promise<void> {
  const safeId = sanitizeDocId(session.id);
  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    startedAtIso: session.startedAtIso.slice(0, 40),
    completedAtIso: session.completedAtIso.slice(0, 40),
    durationMinutes: Math.min(240, Math.max(1, Math.round(session.durationMinutes))),
    targetKind: session.targetKind,
    targetLabel: session.targetLabel.slice(0, 180) || 'Deep Focus',
    dateKey: /^\d{4}-\d{2}-\d{2}$/.test(session.dateKey)
      ? session.dateKey
      : new Date().toISOString().slice(0, 10),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (session.targetId) {
    payload.targetId = session.targetId.slice(0, 128);
  }
  await setDoc(doc(db, 'users', uid, 'focusSessions', safeId), payload);
}

async function rawDeleteFocusSession(uid: string, sessionId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'focusSessions', sanitizeDocId(sessionId)));
}

registerSyncHandler('focusSessions', {
  upsert: (uid, payload) => rawSaveFocusSession(uid, payload as FocusSessionRecord),
  delete: (uid, docId) => rawDeleteFocusSession(uid, docId),
});

export async function saveFocusSessionToFirestore(
  uid: string | null | undefined,
  session: FocusSessionRecord
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'focusSessions',
    docId: sanitizeDocId(session.id),
    op: 'upsert',
    payload: session,
  });
}

export async function deleteFocusSessionInFirestore(
  uid: string | null | undefined,
  sessionId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'focusSessions',
    docId: sanitizeDocId(sessionId),
    op: 'delete',
  });
}

// ---------- QUICK ACADEMIC TASKS (UNIVERSAL QUICK CAPTURE) ----------

const QUICK_TASKS_LOCAL_KEY = 'helios_quick_tasks_v1';

export function readLocalQuickTasks(): QuickAcademicTask[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(QUICK_TASKS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalQuickTasks(tasks: QuickAcademicTask[]): void {
  const trimmed = tasks.slice(0, 100);
  mirrorRecordToIdb(QUICK_TASKS_LOCAL_KEY, trimmed);
  try {
    localStorage.setItem(scopedStorageKey(QUICK_TASKS_LOCAL_KEY), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncQuickTasksFromFirestore(uid: string): Promise<QuickAcademicTask[]> {
  const local = readLocalQuickTasks();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/quickTasks`;
  try {
    const q = query(collection(db, 'users', uid, 'quickTasks'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;
    const remote: QuickAcademicTask[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        title: String(data.title || ''),
        courseName: String(data.courseName || 'Quick Capture'),
        dueDateIso: data.dueDateIso ? String(data.dueDateIso) : null,
        hasDueTime: Boolean(data.hasDueTime),
        notes: data.notes ? String(data.notes) : undefined,
        completed: Boolean(data.completed),
        createdAtIso:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
      };
    });

    const map = new Map<string, QuickAcademicTask>();
    for (const item of [...remote, ...local]) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    const merged = Array.from(map.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
    writeLocalQuickTasks(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawSaveQuickTask(uid: string, task: QuickAcademicTask): Promise<void> {
  const safeId = sanitizeDocId(task.id);
  const ref = doc(db, 'users', uid, 'quickTasks', safeId);
  const existingSnap = await getDoc(ref);
  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    title: task.title.slice(0, 200),
    courseName: (task.courseName || 'Quick Capture').slice(0, 120),
    hasDueTime: Boolean(task.hasDueTime),
    completed: Boolean(task.completed),
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (task.dueDateIso) {
    payload.dueDateIso = task.dueDateIso.slice(0, 40);
  }
  if (task.notes) {
    payload.notes = task.notes.slice(0, 1000);
  }
  await setDoc(ref, payload);
}

async function rawDeleteQuickTask(uid: string, taskId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'quickTasks', sanitizeDocId(taskId)));
}

registerSyncHandler('quickTasks', {
  upsert: (uid, payload) => rawSaveQuickTask(uid, payload as QuickAcademicTask),
  delete: (uid, docId) => rawDeleteQuickTask(uid, docId),
});

export async function saveQuickTaskToFirestore(
  uid: string | null | undefined,
  task: QuickAcademicTask
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'quickTasks',
    docId: sanitizeDocId(task.id),
    op: 'upsert',
    payload: task,
  });
}

export async function deleteQuickTaskInFirestore(
  uid: string | null | undefined,
  taskId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'quickTasks',
    docId: sanitizeDocId(taskId),
    op: 'delete',
  });
}

