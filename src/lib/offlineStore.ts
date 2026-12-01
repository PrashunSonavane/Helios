import type { HeliosCommandPreferences } from '../types/helios';
import type {
  GateMistakeEntry,
  GateTopicProgress,
  Opportunity,
  RegisteredEvent,
  StudentProfile,
} from '../types/workspace';
import type { FocusSessionRecord, QuickAcademicTask } from '../types/focus';
import type {
  BodyMeasurementEntry,
  CustomExerciseDef,
  WorkoutRecord,
  WorkoutTemplate,
} from '../types/fitness';
import type { FinanceBudgetConfig, FinanceTransaction } from '../types/finance';
import type { GoalRecord } from '../types/goals';
import type { ChessGameRecord, ChessProfileConfig } from '../types/chess';
import type { BookRecord } from '../types/library';
import type { JournalEntryRecord } from '../types/journal';
import { isDemoModeActive } from './demoMode';

const DB_NAME = 'helios_offline_db_v1';
const DB_VERSION = 1;
const STORE_RECORDS = 'records';
const STORE_SYNC_QUEUE = 'sync_queue';
const STORE_META = 'meta';

export const SYNC_QUEUE_FALLBACK_KEY = 'helios_sync_queue_v1';

/**
 * All Helios / legacy Kairo data keys stored in localStorage that are migrated
 * into IndexedDB on first run and cleared on explicit shared-device cleanup.
 * OAuth session tokens (`kairo_google_oauth_session_v2`) are explicitly excluded
 * from migration/export and only wiped on sign-out / cache clear.
 */
export const HELIOS_MIGRATABLE_KEYS = [
  'helios_command_prefs_v1',
  'helios_focus_sessions_v1',
  'helios_focus_timer_state_v1',
  'helios_quick_tasks_v1',
  'helios_fitness_workouts_v1',
  'helios_fitness_templates_v1',
  'helios_fitness_measurements_v1',
  'helios_fitness_custom_exercises_v1',
  'helios_finance_transactions_v1',
  'helios_finance_budgets_v1',
  'helios_goals_v1',
  'helios_weekly_review_v1',
  'helios_command_chat_v1',
  'helios_chess_profile_v1',
  'helios_chess_games_v1',
  'helios_chess_coach_cache_v1',
  'helios_books_v1',
  'helios_journal_entries_v1',
  'kairo_registered_events_v2',
  'kairo_custom_opps_v2',
  'kairo_gate_topics_v1',
  'kairo_gate_mistakes_v1',
  'kairo_student_profile_v1',
] as const;

export interface IdbRecordEntry {
  key: string;
  value: unknown;
  updatedAtMs: number;
}

export interface OfflineStorageDiagnostics {
  indexedDbAvailable: boolean;
  migrated: boolean;
  migratedAtIso: string | null;
  recordCount: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function isIndexedDbSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

export function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbSupported()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_RECORDS)) {
          db.createObjectStore(STORE_RECORDS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
          db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };

      request.onblocked = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function runTx<T>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = executor(store);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbPutRecord(key: string, value: unknown): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  const entry: IdbRecordEntry = {
    key,
    value,
    updatedAtMs: Date.now(),
  };
  const res = await runTx(db, STORE_RECORDS, 'readwrite', (store) => store.put(entry));
  return res !== null;
}

export async function idbDeleteRecord(key: string): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  const res = await runTx(db, STORE_RECORDS, 'readwrite', (store) => store.delete(key));
  return res !== null;
}

export async function idbGetRecord<T>(key: string): Promise<T | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  const entry = await runTx<IdbRecordEntry>(db, STORE_RECORDS, 'readonly', (store) =>
    store.get(key)
  );
  return entry ? (entry.value as T) : null;
}

export function mirrorRecordToIdb(key: string, value: unknown): void {
  if (isDemoModeActive() || !isIndexedDbSupported()) return;
  if (value === null || value === undefined) {
    void idbDeleteRecord(key);
  } else {
    void idbPutRecord(key, value);
  }
}

export async function idbPutMeta(key: string, value: unknown): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await runTx(db, STORE_META, 'readwrite', (store) => store.put({ key, value }));
}

export async function idbGetMeta<T>(key: string): Promise<T | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  const row = await runTx<{ key: string; value: T }>(db, STORE_META, 'readonly', (store) =>
    store.get(key)
  );
  return row ? row.value : null;
}

export async function idbGetAllQueueItems<T>(): Promise<T[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  const items = await runTx<T[]>(db, STORE_SYNC_QUEUE, 'readonly', (store) => store.getAll());
  return Array.isArray(items) ? items : [];
}

export async function idbPutQueueItem<T extends { id: string }>(item: T): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  const res = await runTx(db, STORE_SYNC_QUEUE, 'readwrite', (store) => store.put(item));
  return res !== null;
}

export async function idbDeleteQueueItem(id: string): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  const res = await runTx(db, STORE_SYNC_QUEUE, 'readwrite', (store) => store.delete(id));
  return res !== null;
}

export async function idbClearQueueStore(): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await runTx(db, STORE_SYNC_QUEUE, 'readwrite', (store) => store.clear());
}

/**
 * Safe, idempotent one-time migration from localStorage into IndexedDB.
 * - Copies existing Helios/Kairo domain keys into IndexedDB without deleting localStorage.
 * - If IndexedDB already has a record and localStorage is missing it (e.g., cleared),
 *   hydrates localStorage back from IndexedDB so synchronous UI boots cleanly.
 */
export async function migrateLocalStorageToIndexedDb(): Promise<OfflineStorageDiagnostics> {
  const db = await openOfflineDb();
  if (!db) {
    return {
      indexedDbAvailable: false,
      migrated: false,
      migratedAtIso: null,
      recordCount: 0,
    };
  }

  let migratedAtIso = await idbGetMeta<string>('migrated_v1_iso');

  try {
    for (const key of HELIOS_MIGRATABLE_KEYS) {
      const rawLs = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      const existingIdb = await idbGetRecord<unknown>(key);

      if (rawLs !== null) {
        if (!migratedAtIso || existingIdb === null) {
          try {
            const parsed = JSON.parse(rawLs);
            await idbPutRecord(key, parsed);
          } catch {
            // Skip malformed legacy string
          }
        }
      } else if (existingIdb !== null && typeof localStorage !== 'undefined') {
        // Hydrate back into localStorage if IDB retained data
        try {
          localStorage.setItem(key, JSON.stringify(existingIdb));
        } catch {
          // Ignore storage quota errors
        }
      }
    }

    if (!migratedAtIso) {
      migratedAtIso = new Date().toISOString();
      await idbPutMeta('migrated_v1_iso', migratedAtIso);
    }
  } catch {
    // Non-fatal; localStorage continues operating normally
  }

  const allRecords = await runTx<IdbRecordEntry[]>(db, STORE_RECORDS, 'readonly', (store) =>
    store.getAll()
  );

  return {
    indexedDbAvailable: true,
    migrated: Boolean(migratedAtIso),
    migratedAtIso,
    recordCount: Array.isArray(allRecords) ? allRecords.length : 0,
  };
}

export async function getOfflineStorageDiagnostics(): Promise<OfflineStorageDiagnostics> {
  const db = await openOfflineDb();
  if (!db) {
    return {
      indexedDbAvailable: false,
      migrated: false,
      migratedAtIso: null,
      recordCount: 0,
    };
  }
  const migratedAtIso = await idbGetMeta<string>('migrated_v1_iso');
  const allRecords = await runTx<IdbRecordEntry[]>(db, STORE_RECORDS, 'readonly', (store) =>
    store.getAll()
  );
  return {
    indexedDbAvailable: true,
    migrated: Boolean(migratedAtIso),
    migratedAtIso,
    recordCount: Array.isArray(allRecords) ? allRecords.length : 0,
  };
}

/**
 * Shared-device cleanup: wipes IndexedDB stores, removes all Helios/Kairo keys
 * from localStorage (including cached Workspace OAuth tokens), and purges
 * non-app-shell browser CacheStorage entries. Preserves cloud Firestore data.
 */
export async function clearAllLocalHeliosData(): Promise<void> {
  // 1. Wipe IndexedDB stores
  const db = await openOfflineDb();
  if (db) {
    await runTx(db, STORE_RECORDS, 'readwrite', (store) => store.clear());
    await runTx(db, STORE_SYNC_QUEUE, 'readwrite', (store) => store.clear());
    await runTx(db, STORE_META, 'readwrite', (store) => store.clear());
  }

  // 2. Remove all Helios / Kairo localStorage keys (preserve dark/light theme preference only)
  if (typeof localStorage !== 'undefined') {
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith('helios_') ||
        k.startsWith('kairo_') ||
        k === 'daily_briefing_error' ||
        k === SYNC_QUEUE_FALLBACK_KEY
      ) {
        if (k === 'helios_theme_v1' || k === 'kairo_theme_v1') continue;
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      try {
        localStorage.removeItem(k);
      } catch {
        // Ignore storage error
      }
    }
  }

  // 3. Purge dynamic CacheStorage caches while keeping Google Fonts / Workbox precache intact
  if (typeof caches !== 'undefined') {
    try {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter(
            (name) =>
              !name.includes('workbox-precache') &&
              !name.includes('google-fonts') &&
              !name.includes('gstatic-fonts')
          )
          .map((name) => caches.delete(name))
      );
    } catch {
      // Ignore CacheStorage errors in restricted contexts
    }
  }
}

export interface HeliosExportInput {
  userEmail?: string | null;
  studentProfile: StudentProfile;
  heliosPrefs: HeliosCommandPreferences;
  quickTasks: QuickAcademicTask[];
  gateTopics: Record<string, GateTopicProgress>;
  gateMistakes: GateMistakeEntry[];
  registeredEvents: RegisteredEvent[];
  customOpportunities: Opportunity[];
  focusSessions: FocusSessionRecord[];
  workouts: WorkoutRecord[];
  workoutTemplates: WorkoutTemplate[];
  bodyMeasurements: BodyMeasurementEntry[];
  customExercises: CustomExerciseDef[];
  transactions: FinanceTransaction[];
  financeBudgets: FinanceBudgetConfig;
  goals: GoalRecord[];
  chessProfile: ChessProfileConfig | null;
  chessGames: ChessGameRecord[];
  books: BookRecord[];
  journalEntries: JournalEntryRecord[];
}

/**
 * Generates a structured JSON archive of all Helios domain records.
 * Explicitly excludes all Firebase Auth credentials and Google Workspace OAuth tokens.
 */
export function buildHeliosExportPayload(input: HeliosExportInput) {
  return {
    exportFormat: 'helios-personal-backup',
    schemaVersion: 1,
    exportedAtIso: new Date().toISOString(),
    account: {
      email: input.userEmail || null,
      note: 'Auth tokens and Google OAuth credentials are never included in exports.',
    },
    preferences: {
      studentProfile: input.studentProfile,
      heliosCommandPreferences: input.heliosPrefs,
    },
    modules: {
      academics: {
        quickTasks: input.quickTasks,
      },
      gate: {
        syllabusProgress: input.gateTopics,
        mistakeNotebook: input.gateMistakes,
      },
      opportunities: {
        registeredEvents: input.registeredEvents,
        customOpportunities: input.customOpportunities,
      },
      focus: {
        sessions: input.focusSessions,
      },
      fitness: {
        workouts: input.workouts,
        customTemplates: input.workoutTemplates,
        bodyMeasurements: input.bodyMeasurements,
        customExercises: input.customExercises,
      },
      finance: {
        transactions: input.transactions,
        budgets: input.financeBudgets,
      },
      goals: {
        goals: input.goals,
      },
      chess: {
        profile: input.chessProfile,
        games: input.chessGames,
      },
      reading: {
        books: input.books,
      },
      journal: {
        entries: input.journalEntries,
      },
    },
  };
}

export function downloadHeliosExportJson(input: HeliosExportInput): string {
  const payload = buildHeliosExportPayload(input);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `helios-backup-${dateStamp}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
