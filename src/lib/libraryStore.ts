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
import { normalizeBookCoverUrl } from './booksApi';
import { mirrorRecordToIdb } from './offlineStore';
import { enqueueFirestoreMutation, registerSyncHandler } from './syncQueue';
import { scopedStorageKey } from './demoMode';
import type { BookRecord, BookStatus } from '../types/library';

const BOOKS_LOCAL_KEY = 'helios_books_v1';

const VALID_BOOK_STATUSES = new Set<BookStatus>([
  'want_to_read',
  'reading',
  'completed',
  'paused',
  'abandoned',
]);

function normalizeCategories(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = raw
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, 40) : ''))
    .filter(Boolean)
    .slice(0, 6);
  return cleaned.length > 0 ? cleaned : undefined;
}

export function readLocalBooks(): BookRecord[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(BOOKS_LOCAL_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalBooks(books: BookRecord[]): void {
  const sorted = [...books]
    .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso))
    .slice(0, 300);
  mirrorRecordToIdb(BOOKS_LOCAL_KEY, sorted);
  try {
    localStorage.setItem(scopedStorageKey(BOOKS_LOCAL_KEY), JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncBooksFromFirestore(uid: string): Promise<BookRecord[]> {
  const local = readLocalBooks();
  if (!auth.currentUser?.emailVerified) return local;
  const colPath = `users/${uid}/books`;
  try {
    const q = query(collection(db, 'users', uid, 'books'), where('userId', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return local;

    const remote: BookRecord[] = snap.docs.map((d) => {
      const data = d.data();
      const totalPages = Math.max(1, Math.min(20000, Math.round(Number(data.totalPages) || 1)));
      const currentPage = Math.max(
        0,
        Math.min(totalPages, Math.round(Number(data.currentPage) || 0))
      );
      const status: BookStatus = VALID_BOOK_STATUSES.has(data.status)
        ? data.status
        : 'want_to_read';
      const ratingNum = Number(data.rating);
      const rating =
        Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 5
          ? ratingNum
          : undefined;

      return {
        id: String(data.id || d.id),
        title: String(data.title || 'Untitled Book').slice(0, 180),
        author: String(data.author || 'Unknown Author').slice(0, 140),
        coverUrl: normalizeBookCoverUrl(data.coverUrl),
        isbn: typeof data.isbn === 'string' && data.isbn ? data.isbn.slice(0, 32) : undefined,
        categories: normalizeCategories(data.categories),
        totalPages,
        currentPage,
        status,
        startedDateIso:
          typeof data.startedDateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.startedDateIso)
            ? data.startedDateIso
            : undefined,
        completedDateIso:
          typeof data.completedDateIso === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(data.completedDateIso)
            ? data.completedDateIso
            : undefined,
        rating,
        notes: typeof data.notes === 'string' && data.notes ? data.notes.slice(0, 4000) : undefined,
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

    const map = new Map<string, BookRecord>();
    for (const item of [...remote, ...local]) {
      const existing = map.get(item.id);
      if (!existing || item.updatedAtIso > existing.updatedAtIso) {
        map.set(item.id, item);
      }
    }
    const merged = Array.from(map.values())
      .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso))
      .slice(0, 300);
    writeLocalBooks(merged);
    return merged;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, colPath);
    } catch {
      return local;
    }
  }
}

async function rawUpsertBook(uid: string, book: BookRecord): Promise<void> {
  const safeId = sanitizeDocId(book.id);
  const ref = doc(db, 'users', uid, 'books', safeId);
  const existingSnap = await getDoc(ref);

  const totalPages = Math.max(1, Math.min(20000, Math.round(Number(book.totalPages) || 1)));
  const status: BookStatus = VALID_BOOK_STATUSES.has(book.status)
    ? book.status
    : 'want_to_read';
  const currentPage =
    status === 'completed'
      ? totalPages
      : Math.max(0, Math.min(totalPages, Math.round(Number(book.currentPage) || 0)));

  const payload: Record<string, unknown> = {
    userId: uid,
    id: safeId,
    title: book.title.trim().slice(0, 180) || 'Untitled Book',
    author: book.author.trim().slice(0, 140) || 'Unknown Author',
    totalPages,
    currentPage,
    status,
    createdAt: existingSnap.exists() ? existingSnap.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const safeCover = normalizeBookCoverUrl(book.coverUrl);
  if (safeCover) payload.coverUrl = safeCover;
  if (book.isbn?.trim()) payload.isbn = book.isbn.trim().slice(0, 32);
  const safeCategories = normalizeCategories(book.categories);
  if (safeCategories) payload.categories = safeCategories;
  if (book.startedDateIso && /^\d{4}-\d{2}-\d{2}$/.test(book.startedDateIso)) {
    payload.startedDateIso = book.startedDateIso;
  }
  if (book.completedDateIso && /^\d{4}-\d{2}-\d{2}$/.test(book.completedDateIso)) {
    payload.completedDateIso = book.completedDateIso;
  }
  if (
    typeof book.rating === 'number' &&
    Number.isInteger(book.rating) &&
    book.rating >= 1 &&
    book.rating <= 5
  ) {
    payload.rating = book.rating;
  }
  if (book.notes?.trim()) {
    payload.notes = book.notes.trim().slice(0, 4000);
  }

  await setDoc(ref, payload);
}

async function rawDeleteBook(uid: string, bookId: string): Promise<void> {
  const safeId = sanitizeDocId(bookId);
  await deleteDoc(doc(db, 'users', uid, 'books', safeId));
}

registerSyncHandler('books', {
  upsert: (uid, payload) => rawUpsertBook(uid, payload as BookRecord),
  delete: (uid, docId) => rawDeleteBook(uid, docId),
});

export async function saveBookToFirestore(
  uid: string | null | undefined,
  book: BookRecord
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'books',
    docId: sanitizeDocId(book.id),
    op: 'upsert',
    payload: book,
  });
}

export async function deleteBookInFirestore(
  uid: string | null | undefined,
  bookId: string
): Promise<void> {
  await enqueueFirestoreMutation({
    uid,
    collection: 'books',
    docId: sanitizeDocId(bookId),
    op: 'delete',
  });
}
