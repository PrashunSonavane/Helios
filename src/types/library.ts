export type BookStatus = 'want_to_read' | 'reading' | 'completed' | 'paused' | 'abandoned';

export interface BookStatusMeta {
  id: BookStatus;
  label: string;
  shortLabel: string;
  order: number;
}

export const BOOK_STATUS_LIST: readonly BookStatusMeta[] = [
  { id: 'reading', label: 'Currently Reading', shortLabel: 'Reading', order: 0 },
  { id: 'want_to_read', label: 'Want to Read', shortLabel: 'Want to Read', order: 1 },
  { id: 'completed', label: 'Completed', shortLabel: 'Completed', order: 2 },
  { id: 'paused', label: 'Paused', shortLabel: 'Paused', order: 3 },
  { id: 'abandoned', label: 'Abandoned', shortLabel: 'Abandoned', order: 4 },
] as const;

export const BOOK_STATUS_LABELS: Record<BookStatus, string> = {
  reading: 'Currently Reading',
  want_to_read: 'Want to Read',
  completed: 'Completed',
  paused: 'Paused',
  abandoned: 'Abandoned',
};

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  coverUrl?: string;
  isbn?: string;
  categories?: string[];
  totalPages: number;
  currentPage: number;
  status: BookStatus;
  startedDateIso?: string; // YYYY-MM-DD
  completedDateIso?: string; // YYYY-MM-DD
  rating?: number; // 1..5
  notes?: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface GoogleBookCandidate {
  volumeId: string;
  title: string;
  author: string;
  coverUrl?: string;
  totalPages: number;
  isbn?: string;
  categories: string[];
  publishedYear?: string;
  description?: string;
}

export interface ReadingGoalProgressSummary {
  goalId: string;
  title: string;
  currentValue: number;
  targetValue: number;
  unit: string;
  percent: number;
  cadence: string;
}

export interface LibraryAnalyticsSummary {
  totalBooks: number;
  booksCompleted: number;
  currentlyReading: number;
  wantToRead: number;
  pausedCount: number;
  abandonedCount: number;
  totalPagesRead: number;
  booksCompletedThisYear: number;
  booksCompletedThisMonth: number;
  averageProgressPct: number;
  activeReadingGoal: ReadingGoalProgressSummary | null;
}
