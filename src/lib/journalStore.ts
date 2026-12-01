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
import type { JournalEntryRecord, JournalMood } from '../types/journal';

const JOURNAL_LOCAL_KEY = 'helios_journal_entries_v1';

const VALID_MOODS = new Set<JournalMood>([
  'calm',
  'focused',
  'energized',
  'grateful',
  'reflective',
  'tired',
  'stressed',
]);

export function countJournalWords(entry: {
  content?: string;
  highlight?: string;
  gratitude?: string;
  challenge?: string;
}): number {
  const combined = [entry.content, entry.highlight, entry.gratitude, entry.challenge]
    .filter(Boolean)
    .join(' ')
    .trim();
  if (!combined) return 0;
  return combined.split(/\s+/).filter(Boolean).length;
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().toLowerCase().replace(/^#+/, '').slice(0, 32);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 12) break;
  }
  return out;
}

export function readLocalJournalEntries(): JournalEntryRecord[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(JOURNAL_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalJournalEntries(entries: JournalEntryRecord[]): void {
  const sorted = [...entries]
    .sort((a, b) =>
      b.dateIso !== a.dateIso
        ? b.dateIso.localeCompare(a.dateIso)
        : b.updatedAtIso.localeCompare(a.updatedAtIso)
    )
    .slice(0, 500);
  mirrorRecordToIdb(JOURNAL_LOCAL_KEY, sorted);
  try {
    localStorage.setItem(scopedStorageKey(JOURNAL_LOCAL_KEY), JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncJournalFromFirestore(uid: string): Promise<JournalEntryRecord[]> {
  const local = readLocalJournalEntries();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/journal`;
  try {
    const q = query(collection(db, 'users', uid, 'journal'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;

    const remote: JournalEntryRecord[] = snap.docs.map((d) => {
      const data = d.data();
      const content = typeof data.content === 'string' ? data.content.slice(0, 20000) : '';
      const highlight =
        typeof data.highlight === 'string' && data.highlight
          ? data.highlight.slice(0, 600)
          : undefined;
      const gratitude =
        typeof data.gratitude === 'string' && data.gratitude
          ? data.gratitude.slice(0, 600)
          : undefined;
      const challenge =
        typeof data.challenge === 'string' && data.challenge
          ? data.challenge.slice(0, 600)
          : undefined;
      const mood: JournalMood | undefined = VALID_MOODS.has(data.mood) ? data.mood : undefined;

      return {
        id: String(data.id || d.id),
        dateIso:
          typeof data.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.dateIso)
            ? data.dateIso
            : new Date().toISOString().slice(0, 10),
        title: typeof data.title === 'string' ? data.title.slice(0, 180) : '',
        content,
        mood,
        highlight,
        gratitude,
        challenge,
        tags: normalizeTags(data.tags),
        wordCount:
          typeof data.wordCount === 'number' && data.wordCount >= 0
            ? Math.round(data.wordCount)
            : countJournalWords({ content, highlight, gratitude, challenge }),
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

    const map = new Map<string, JournalEntryRecord>();
    for (const item of [...remote, ...local]) {
      const existing = map.get(item.id);
      if (!existing || item.updatedAtIso > existing.updatedAtIso) {
        map.set(item.id, item);
      }
    }
    const merged = Array.from(map.values())
      .sort((a, b) =>
        b.dateIso !== a.dateIso
          ? b.dateIso.localeCompare(a.dateIso)
          : b.updatedAtIso.localeCompare(a.updatedAtIso)
      )
      .slice(0, 500);
    writeLocalJournalEntries(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawUpsertJournalEntry(uid: string, entry: JournalEntryRecord): Promise<void> {
  const safeId = sanitizeDocId(entry.id);
  const ref = doc(db, 'users', uid, 'journal', safeId);
  const existingSnap = await getDoc(ref);

  const content = (entry.content || '').slice(0, 20000);
  const highlight = entry.highlight?.trim().slice(0, 600) || undefined;
  const gratitude = entry.gratitude?.trim().slice(0, 600) || undefined;
  const challenge = entry.challenge?.trim().slice(0, 600) || undefined;
  const wordCount = Math.min(
    20000,
    Math.max(0, countJournalWords({ content, highlight, gratitude, challenge }))
  );

  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    dateIso: /^\d{4}-\d{2}-\d{2}$/.test(entry.dateIso)
      ? entry.dateIso
      : new Date().toISOString().slice(0, 10),
    title: (entry.title || '').trim().slice(0, 180),
    content,
    tags: normalizeTags(entry.tags),
    wordCount,
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (entry.mood && VALID_MOODS.has(entry.mood)) {
    payload.mood = entry.mood;
  }
  if (highlight) payload.highlight = highlight;
  if (gratitude) payload.gratitude = gratitude;
  if (challenge) payload.challenge = challenge;

  await setDoc(ref, payload);
}

async function rawDeleteJournalEntry(uid: string, entryId: string): Promise<void> {
  const safeId = sanitizeDocId(entryId);
  await deleteDoc(doc(db, 'users', uid, 'journal', safeId));
}

registerSyncHandler('journal', {
  upsert: (uid, payload) => rawUpsertJournalEntry(uid, payload as JournalEntryRecord),
  delete: (uid, docId) => rawDeleteJournalEntry(uid, docId),
});

export async function saveJournalEntryToFirestore(
  uid: string | null | undefined,
  entry: JournalEntryRecord
): Promise<boolean> {
  return enqueueFirestoreMutation({
    uid,
    collection: 'journal',
    docId: sanitizeDocId(entry.id),
    op: 'upsert',
    payload: entry,
  });
}

export async function deleteJournalEntryInFirestore(
  uid: string | null | undefined,
  entryId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'journal',
    docId: sanitizeDocId(entryId),
    op: 'delete',
  });
}
