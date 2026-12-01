import type { GoalRecord } from '../types/goals';
import type {
  BookRecord,
  GoogleBookCandidate,
  LibraryAnalyticsSummary,
  ReadingGoalProgressSummary,
} from '../types/library';

interface GoogleBooksVolumeItem {
  id?: string;
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    pageCount?: number;
    categories?: string[];
    publishedDate?: string;
    description?: string;
    imageLinks?: {
      thumbnail?: string;
      smallThumbnail?: string;
    };
    industryIdentifiers?: Array<{
      type?: string;
      identifier?: string;
    }>;
  };
}

export interface GoogleBooksSearchResult {
  results: GoogleBookCandidate[];
  warning?: string;
}

export function normalizeBookCoverUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  const upgraded = trimmed.replace(/^http:\/\//i, 'https://').replace(/&edge=curl/gi, '');
  try {
    const parsed = new URL(upgraded);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString().slice(0, 500);
  } catch {
    return undefined;
  }
}

export async function searchGoogleBooks(query: string): Promise<GoogleBooksSearchResult> {
  const cleaned = query.trim();
  if (cleaned.length < 2) {
    return { results: [] };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      results: [],
      warning: 'You appear to be offline. You can still add books manually below.',
    };
  }

  try {
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(
      cleaned
    )}&maxResults=8&printType=books`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (res.status === 429) {
      return {
        results: [],
        warning:
          'Google Books public lookup is temporarily rate-limited. Add the book manually or retry in a moment.',
      };
    }

    if (!res.ok) {
      return {
        results: [],
        warning: `Google Books lookup returned HTTP ${res.status}. You can still enter book details manually.`,
      };
    }

    const data = (await res.json()) as { items?: GoogleBooksVolumeItem[] };
    const items = Array.isArray(data.items) ? data.items : [];

    const results: GoogleBookCandidate[] = items
      .map((item, idx): GoogleBookCandidate | null => {
        const info = item.volumeInfo;
        if (!info?.title) return null;
        const title = info.title.trim().slice(0, 180);
        const author =
          Array.isArray(info.authors) && info.authors.length > 0
            ? info.authors.slice(0, 3).join(', ').slice(0, 140)
            : 'Unknown Author';
        const coverUrl = normalizeBookCoverUrl(
          info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail
        );
        const rawPages = Number(info.pageCount);
        const totalPages =
          Number.isFinite(rawPages) && rawPages >= 10 && rawPages <= 20000
            ? Math.round(rawPages)
            : 250;
        const isbnObj = Array.isArray(info.industryIdentifiers)
          ? info.industryIdentifiers.find((x) => x.type === 'ISBN_13') ||
            info.industryIdentifiers[0]
          : undefined;
        const categories = Array.isArray(info.categories)
          ? info.categories
              .map((c) => String(c || '').trim().slice(0, 40))
              .filter(Boolean)
              .slice(0, 4)
          : [];
        const publishedYear =
          typeof info.publishedDate === 'string'
            ? info.publishedDate.slice(0, 4)
            : undefined;

        return {
          volumeId: String(item.id || `gb_${idx}`),
          title,
          author,
          coverUrl,
          totalPages,
          isbn: isbnObj?.identifier ? String(isbnObj.identifier).slice(0, 32) : undefined,
          categories,
          publishedYear:
            publishedYear && /^\d{4}$/.test(publishedYear) ? publishedYear : undefined,
          description:
            typeof info.description === 'string'
              ? info.description.replace(/<[^>]+>/g, '').trim().slice(0, 260)
              : undefined,
        };
      })
      .filter((x): x is GoogleBookCandidate => Boolean(x));

    if (results.length === 0) {
      return {
        results: [],
        warning: 'No matching books found on Google Books. You can add it manually below.',
      };
    }

    return { results };
  } catch {
    return {
      results: [],
      warning:
        'Could not reach Google Books right now (network or browser restriction). Manual entry works offline.',
    };
  }
}

export function getBookCompletionPercent(book: BookRecord): number {
  if (book.status === 'completed') return 100;
  const total = Math.max(1, Number(book.totalPages) || 1);
  const current = Math.max(0, Math.min(total, Number(book.currentPage) || 0));
  return Math.round((current / total) * 100);
}

export function getBookPagesRead(book: BookRecord): number {
  const total = Math.max(1, Number(book.totalPages) || 1);
  if (book.status === 'completed') {
    return Math.max(total, Math.round(Number(book.currentPage) || total));
  }
  return Math.max(0, Math.min(total, Math.round(Number(book.currentPage) || 0)));
}

export function computeLibraryAnalytics(
  books: BookRecord[],
  readingGoals: GoalRecord[] = [],
  now: Date = new Date()
): LibraryAnalyticsSummary {
  const currentYear = String(now.getFullYear());
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  let booksCompleted = 0;
  let currentlyReading = 0;
  let wantToRead = 0;
  let pausedCount = 0;
  let abandonedCount = 0;
  let totalPagesRead = 0;
  let booksCompletedThisYear = 0;
  let booksCompletedThisMonth = 0;
  let readingProgressSum = 0;

  for (const book of books) {
    const pagesRead = getBookPagesRead(book);
    totalPagesRead += pagesRead;

    if (book.status === 'completed') {
      booksCompleted += 1;
      const completedRef = book.completedDateIso || book.updatedAtIso.slice(0, 10);
      if (completedRef.startsWith(currentYear)) booksCompletedThisYear += 1;
      if (completedRef.startsWith(currentMonth)) booksCompletedThisMonth += 1;
    } else if (book.status === 'reading') {
      currentlyReading += 1;
      readingProgressSum += getBookCompletionPercent(book);
    } else if (book.status === 'want_to_read') {
      wantToRead += 1;
    } else if (book.status === 'paused') {
      pausedCount += 1;
    } else if (book.status === 'abandoned') {
      abandonedCount += 1;
    }
  }

  const averageProgressPct =
    currentlyReading > 0 ? Math.round(readingProgressSum / currentlyReading) : 0;

  let activeReadingGoal: ReadingGoalProgressSummary | null = null;
  const candidateGoal = readingGoals.find(
    (g) => g.status === 'active' && g.domain === 'reading'
  );
  if (candidateGoal) {
    let currentValue = candidateGoal.currentValue;
    if (candidateGoal.trackingMode === 'auto_linked') {
      if (candidateGoal.autoMetric === 'books_completed') {
        currentValue =
          candidateGoal.cadence === 'monthly'
            ? booksCompletedThisMonth
            : booksCompleted;
      } else if (candidateGoal.autoMetric === 'pages_read') {
        currentValue = totalPagesRead;
      }
    } else if (candidateGoal.trackingMode === 'milestones' && candidateGoal.milestones.length > 0) {
      currentValue = candidateGoal.milestones.filter((m) => m.done).length;
    }
    const targetValue =
      candidateGoal.trackingMode === 'milestones' && candidateGoal.milestones.length > 0
        ? candidateGoal.milestones.length
        : Math.max(1, candidateGoal.targetValue);
    const percent = Math.min(100, Math.round((currentValue / targetValue) * 100));
    activeReadingGoal = {
      goalId: candidateGoal.id,
      title: candidateGoal.title,
      currentValue,
      targetValue,
      unit: candidateGoal.unit || (candidateGoal.autoMetric === 'pages_read' ? 'pages' : 'books'),
      percent,
      cadence: candidateGoal.cadence,
    };
  }

  return {
    totalBooks: books.length,
    booksCompleted,
    currentlyReading,
    wantToRead,
    pausedCount,
    abandonedCount,
    totalPagesRead,
    booksCompletedThisYear,
    booksCompletedThisMonth,
    averageProgressPct,
    activeReadingGoal,
  };
}
