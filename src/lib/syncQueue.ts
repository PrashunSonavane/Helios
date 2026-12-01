import { auth } from './firebaseAuth';
import { isDemoModeActive } from './demoMode';
import {
  SYNC_QUEUE_FALLBACK_KEY,
  idbClearQueueStore,
  idbDeleteQueueItem,
  idbGetAllQueueItems,
  idbGetMeta,
  idbPutMeta,
  idbPutQueueItem,
} from './offlineStore';

export type SyncCollection =
  | 'registeredEvents'
  | 'customOpportunities'
  | 'gateTopics'
  | 'gateMistakes'
  | 'studentProfile'
  | 'heliosPrefs'
  | 'focusSessions'
  | 'quickTasks'
  | 'workouts'
  | 'workoutTemplates'
  | 'bodyMeasurements'
  | 'transactions'
  | 'financeBudgets'
  | 'goals'
  | 'chessProfile'
  | 'chessGames'
  | 'books'
  | 'journal';

export type SyncOperation = 'upsert' | 'delete';

export interface QueuedSyncMutation {
  /** Idempotent deduplication key: `${collection}:${docId}` */
  id: string;
  uid: string;
  collection: SyncCollection;
  docId: string;
  op: SyncOperation;
  payload?: unknown;
  enqueuedAtMs: number;
  attempts: number;
  nextRetryAtMs: number;
  status: 'pending' | 'failed';
  lastError?: string;
}

export type SyncBadgeState = 'synced' | 'syncing' | 'pending' | 'offline' | 'failed';

export interface SyncTelemetrySnapshot {
  state: SyncBadgeState;
  isOnline: boolean;
  pendingCount: number;
  failedCount: number;
  inFlightCount: number;
  lastSyncedAtIso: string | null;
  lastError: string | null;
}

export interface SyncCollectionHandlers {
  upsert?: (uid: string, payload: unknown) => Promise<void>;
  delete?: (uid: string, docId: string) => Promise<void>;
}

const MAX_AUTO_RETRIES = 5;
const BASE_BACKOFF_MS = 2000;
const MAX_BACKOFF_MS = 32000;

const handlers = new Map<SyncCollection, SyncCollectionHandlers>();
const listeners = new Set<(snapshot: SyncTelemetrySnapshot) => void>();

let queueMap = new Map<string, QueuedSyncMutation>();
let initialized = false;
let isFlushing = false;
let inFlightCount = 0;
let lastSyncedAtIso: string | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function isNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

function readFallbackQueue(): QueuedSyncMutation[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_FALLBACK_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as QueuedSyncMutation[]) : [];
  } catch {
    return [];
  }
}

function writeFallbackQueue(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const arr = Array.from(queueMap.values());
    if (arr.length === 0) {
      localStorage.removeItem(SYNC_QUEUE_FALLBACK_KEY);
    } else {
      localStorage.setItem(SYNC_QUEUE_FALLBACK_KEY, JSON.stringify(arr.slice(0, 200)));
    }
  } catch {
    // Ignore quota errors
  }
}

function formatSyncError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (/permission-denied|PERMISSION_DENIED/i.test(raw)) {
    return 'Permission denied by Firestore rules. Please verify your signed-in account.';
  }
  if (/unavailable|network|offline|Failed to fetch/i.test(raw)) {
    return 'Network unreachable. Changes stay safely queued locally.';
  }
  if (/unauthenticated|UNAUTHENTICATED/i.test(raw)) {
    return 'Session expired. Sign in again to resume cloud sync.';
  }
  return 'Could not reach cloud storage yet. Click Retry to sync.';
}

function isNonTransientError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  return /permission-denied|PERMISSION_DENIED|invalid-argument|INVALID_ARGUMENT/i.test(raw);
}

export function getSyncTelemetrySnapshot(): SyncTelemetrySnapshot {
  const online = isNavigatorOnline();
  let pendingCount = 0;
  let failedCount = 0;
  let latestError: string | null = null;

  for (const item of queueMap.values()) {
    if (item.status === 'failed') {
      failedCount += 1;
      if (!latestError && item.lastError) latestError = item.lastError;
    } else {
      pendingCount += 1;
    }
  }

  let state: SyncBadgeState = 'synced';
  if (!online) {
    state = 'offline';
  } else if (inFlightCount > 0 || isFlushing) {
    state = 'syncing';
  } else if (failedCount > 0) {
    state = 'failed';
  } else if (pendingCount > 0) {
    state = 'pending';
  } else {
    state = 'synced';
  }

  return {
    state,
    isOnline: online,
    pendingCount,
    failedCount,
    inFlightCount,
    lastSyncedAtIso,
    lastError: latestError,
  };
}

function notifyListeners(): void {
  const snap = getSyncTelemetrySnapshot();
  for (const listener of listeners) {
    try {
      listener(snap);
    } catch {
      // Isolate listener errors
    }
  }
}

export function subscribeSyncTelemetry(
  listener: (snapshot: SyncTelemetrySnapshot) => void
): () => void {
  listeners.add(listener);
  listener(getSyncTelemetrySnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function registerSyncHandler(
  collection: SyncCollection,
  collectionHandlers: SyncCollectionHandlers
): void {
  handlers.set(collection, collectionHandlers);
}

function scheduleNextRetry(): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (!isNavigatorOnline()) return;

  let earliestMs = Infinity;
  for (const item of queueMap.values()) {
    if (item.status === 'pending' && item.nextRetryAtMs < earliestMs) {
      earliestMs = item.nextRetryAtMs;
    }
  }
  if (!Number.isFinite(earliestMs)) return;

  const delay = Math.max(250, earliestMs - Date.now());
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushSyncQueue(auth.currentUser?.uid, false);
  }, delay);
}

export async function initSyncQueue(): Promise<void> {
  if (initialized) return;
  initialized = true;

  const [idbItems, savedLastSynced] = await Promise.all([
    idbGetAllQueueItems<QueuedSyncMutation>(),
    idbGetMeta<string>('last_synced_at_iso'),
  ]);

  if (savedLastSynced) {
    lastSyncedAtIso = savedLastSynced;
  }

  const merged = new Map<string, QueuedSyncMutation>();
  for (const item of readFallbackQueue()) {
    if (item?.id) merged.set(item.id, item);
  }
  for (const item of idbItems) {
    if (item?.id) merged.set(item.id, item);
  }
  queueMap = merged;
  writeFallbackQueue();
  notifyListeners();

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
      notifyListeners();
      void flushSyncQueue(auth.currentUser?.uid, false);
    });
    window.addEventListener('offline', () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      notifyListeners();
    });
  }

  if (queueMap.size > 0 && isNavigatorOnline() && auth.currentUser?.emailVerified) {
    void flushSyncQueue(auth.currentUser.uid, false);
  }
}

/**
 * Marks a confirmed cloud hydration/sync timestamp (only call after Firestore succeeds).
 */
export function recordCloudSyncConfirmed(): void {
  if (isDemoModeActive()) return;
  lastSyncedAtIso = new Date().toISOString();
  void idbPutMeta('last_synced_at_iso', lastSyncedAtIso);
  notifyListeners();
}

/**
 * Resets in-memory + persistent sync queue (used on explicit shared-device cache clear).
 */
export async function resetSyncQueueState(): Promise<void> {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  queueMap.clear();
  lastSyncedAtIso = null;
  writeFallbackQueue();
  await idbClearQueueStore();
  notifyListeners();
}

/**
 * Enqueues a Firestore mutation with idempotent deduplication (`${collection}:${docId}`),
 * persists it in IndexedDB immediately, and flushes it if online and signed in.
 */
export async function enqueueFirestoreMutation(input: {
  uid: string | null | undefined;
  collection: SyncCollection;
  docId: string;
  op: SyncOperation;
  payload?: unknown;
}): Promise<boolean> {
  const { uid, collection, docId, op, payload } = input;
  if (isDemoModeActive() || !uid || !auth.currentUser?.emailVerified) {
    // Isolated Demo Mode or local-only mode when unauthenticated/unverified
    return false;
  }

  const dedupeId = `${collection}:${docId}`;
  const item: QueuedSyncMutation = {
    id: dedupeId,
    uid,
    collection,
    docId,
    op,
    payload,
    enqueuedAtMs: Date.now(),
    attempts: 0,
    nextRetryAtMs: Date.now(),
    status: 'pending',
  };

  queueMap.set(dedupeId, item);
  writeFallbackQueue();
  await idbPutQueueItem(item);
  notifyListeners();

  if (!isNavigatorOnline()) {
    return false;
  }

  await flushSyncQueue(uid, false);
  return !queueMap.has(dedupeId);
}

/**
 * Processes pending mutations in FIFO order with exponential backoff on transient failures.
 * When `forceRetryFailed` is true, also resets previously failed items and attempts them now.
 */
export async function flushSyncQueue(
  uid?: string | null,
  forceRetryFailed = false
): Promise<{ flushed: number; remaining: number }> {
  if (isDemoModeActive()) {
    return { flushed: 0, remaining: queueMap.size };
  }
  const activeUid = uid || auth.currentUser?.uid;
  if (!activeUid || !auth.currentUser?.emailVerified || !isNavigatorOnline()) {
    notifyListeners();
    return { flushed: 0, remaining: queueMap.size };
  }

  if (forceRetryFailed) {
    for (const [id, item] of queueMap.entries()) {
      if (item.uid === activeUid && item.status === 'failed') {
        const reset: QueuedSyncMutation = {
          ...item,
          status: 'pending',
          attempts: 0,
          nextRetryAtMs: Date.now(),
          lastError: undefined,
        };
        queueMap.set(id, reset);
        void idbPutQueueItem(reset);
      }
    }
    writeFallbackQueue();
  }

  if (isFlushing) {
    return { flushed: 0, remaining: queueMap.size };
  }

  isFlushing = true;
  notifyListeners();

  let flushed = 0;

  try {
    const candidates = Array.from(queueMap.values())
      .filter(
        (item) =>
          item.uid === activeUid &&
          item.status === 'pending' &&
          (forceRetryFailed || item.nextRetryAtMs <= Date.now())
      )
      .sort((a, b) => a.enqueuedAtMs - b.enqueuedAtMs);

    for (const item of candidates) {
      if (!isNavigatorOnline()) break;

      // Re-fetch latest version in case deduplication updated it mid-flush
      const current = queueMap.get(item.id);
      if (!current || current.status !== 'pending') continue;

      const handler = handlers.get(current.collection);
      if (!handler) continue;

      inFlightCount += 1;
      notifyListeners();

      try {
        if (current.op === 'upsert' && handler.upsert) {
          await handler.upsert(activeUid, current.payload);
        } else if (current.op === 'delete' && handler.delete) {
          await handler.delete(activeUid, current.docId);
        }

        // Only remove if no newer write replaced this item while in-flight
        const latest = queueMap.get(current.id);
        if (latest && latest.enqueuedAtMs === current.enqueuedAtMs) {
          queueMap.delete(current.id);
          await idbDeleteQueueItem(current.id);
          writeFallbackQueue();
        }

        flushed += 1;
        lastSyncedAtIso = new Date().toISOString();
        void idbPutMeta('last_synced_at_iso', lastSyncedAtIso);
      } catch (err) {
        const attempts = current.attempts + 1;
        const fatal = isNonTransientError(err) || attempts >= MAX_AUTO_RETRIES;
        const backoffMs = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (attempts - 1));
        const updated: QueuedSyncMutation = {
          ...current,
          attempts,
          status: fatal ? 'failed' : 'pending',
          nextRetryAtMs: Date.now() + backoffMs,
          lastError: formatSyncError(err),
        };
        queueMap.set(current.id, updated);
        writeFallbackQueue();
        await idbPutQueueItem(updated);
      } finally {
        inFlightCount = Math.max(0, inFlightCount - 1);
        notifyListeners();
      }
    }
  } finally {
    isFlushing = false;
    notifyListeners();
    scheduleNextRetry();
  }

  return { flushed, remaining: queueMap.size };
}
