import { useMemo, useState } from 'react';
import {
  BookOpen,
  BookPlus,
  ChevronDown,
  ChevronUp,
  Edit3,
  PauseCircle,
  Search,
  SlidersHorizontal,
  Star,
  Target,
  Trash2,
} from 'lucide-react';
import { getTodayIso } from '../data/gateSyllabus';
import { computeLibraryAnalytics, getBookCompletionPercent } from '../lib/booksApi';
import type { GoalRecord } from '../types/goals';
import {
  BOOK_STATUS_LABELS,
  BOOK_STATUS_LIST,
  type BookRecord,
  type BookStatus,
} from '../types/library';
import { BookCoverArt } from './BookCoverArt';
import { BookModal } from './BookModal';

interface LibraryModuleProps {
  books: BookRecord[];
  readingGoals: GoalRecord[];
  isPaused: boolean;
  onSaveBook: (book: BookRecord) => void;
  onDeleteBook: (bookId: string) => void;
  onOpenGoals: () => void;
  onOpenControls: () => void;
}

export function LibraryModule({
  books,
  readingGoals,
  isPaused,
  onSaveBook,
  onDeleteBook,
  onOpenGoals,
  onOpenControls,
}: LibraryModuleProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | BookStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null);
  const [expandedNotesIds, setExpandedNotesIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const analytics = useMemo(
    () => computeLibraryAnalytics(books, readingGoals),
    [books, readingGoals]
  );

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        (b.notes || '').toLowerCase().includes(q) ||
        (b.categories || []).some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [books, statusFilter, searchQuery]);

  const groupedBooks = useMemo(() => {
    const groups = new Map<BookStatus, BookRecord[]>();
    for (const meta of BOOK_STATUS_LIST) {
      groups.set(meta.id, []);
    }
    for (const book of filteredBooks) {
      const bucket = groups.get(book.status) || [];
      bucket.push(book);
      groups.set(book.status, bucket);
    }
    return BOOK_STATUS_LIST.map((meta) => ({
      meta,
      items: (groups.get(meta.id) || []).sort((a, b) =>
        b.updatedAtIso.localeCompare(a.updatedAtIso)
      ),
    })).filter((g) => g.items.length > 0);
  }, [filteredBooks]);

  const updateBookProgress = (book: BookRecord, nextPageRaw: number) => {
    const clamped = Math.max(0, Math.min(book.totalPages, Math.round(nextPageRaw)));
    const todayIso = getTodayIso();
    let nextStatus = book.status;
    let startedDateIso = book.startedDateIso;
    let completedDateIso = book.completedDateIso;

    if (clamped >= book.totalPages && book.status !== 'completed') {
      nextStatus = 'completed';
      completedDateIso = completedDateIso || todayIso;
      startedDateIso = startedDateIso || todayIso;
    } else if (clamped > 0 && book.status === 'want_to_read') {
      nextStatus = 'reading';
      startedDateIso = startedDateIso || todayIso;
    } else if (clamped < book.totalPages && book.status === 'completed') {
      nextStatus = 'reading';
    }

    onSaveBook({
      ...book,
      currentPage: clamped,
      status: nextStatus,
      startedDateIso,
      completedDateIso,
      updatedAtIso: new Date().toISOString(),
    });
  };

  const updateBookStatus = (book: BookRecord, nextStatus: BookStatus) => {
    const todayIso = getTodayIso();
    const currentPage = nextStatus === 'completed' ? book.totalPages : book.currentPage;
    onSaveBook({
      ...book,
      status: nextStatus,
      currentPage,
      startedDateIso:
        nextStatus === 'reading' || nextStatus === 'completed'
          ? book.startedDateIso || todayIso
          : book.startedDateIso,
      completedDateIso:
        nextStatus === 'completed' ? book.completedDateIso || todayIso : book.completedDateIso,
      updatedAtIso: new Date().toISOString(),
    });
  };

  const updateBookRating = (book: BookRecord, nextRating: number) => {
    onSaveBook({
      ...book,
      rating: book.rating === nextRating ? undefined : nextRating,
      updatedAtIso: new Date().toISOString(),
    });
  };

  const toggleNotes = (id: string) => {
    setExpandedNotesIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-sky-600 dark:text-sky-400">
            Growth &amp; Knowledge
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Reading Library
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Visual bookshelf with instant page sliders, Google Books public lookup, and auto-linked
            reading goals.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenControls}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-sky-500/10 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>AI &amp; Priorities</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingBook(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
          >
            <BookPlus className="w-3.5 h-3.5" />
            <span>Add Book</span>
          </button>
        </div>
      </div>

      {/* Calm Paused Banner */}
      {isPaused && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#10192B] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <PauseCircle className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Reading Library is paused — omitted from AI briefings without penalty. You can still
              browse or log pages anytime.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenControls}
            className="font-medium text-sky-600 dark:text-sky-400 hover:underline"
          >
            Resume in AI &amp; Priorities
          </button>
        </div>
      )}

      {/* Deterministic Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Books Completed
          </p>
          <p className="font-display text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {analytics.booksCompleted}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {analytics.booksCompletedThisYear} this year · {analytics.booksCompletedThisMonth} this
            month
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Currently Reading
          </p>
          <p className="font-display text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {analytics.currentlyReading}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {analytics.currentlyReading > 0
              ? `Avg ${analytics.averageProgressPct}% complete · ${analytics.wantToRead} queued`
              : `${analytics.wantToRead} in Want to Read`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Pages Read
          </p>
          <p className="font-display text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
            {analytics.totalPagesRead.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            Across {analytics.totalBooks} tracked {analytics.totalBooks === 1 ? 'book' : 'books'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Reading Goal
            </p>
            <button
              type="button"
              onClick={onOpenGoals}
              className="text-[11px] text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
            >
              <Target className="w-3 h-3" />
              <span>Goals</span>
            </button>
          </div>
          {analytics.activeReadingGoal ? (
            <>
              <p className="font-display text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                {analytics.activeReadingGoal.percent}%
              </p>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-teal-500 dark:bg-teal-400 rounded-full transition-all"
                  style={{ width: `${analytics.activeReadingGoal.percent}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate tabular-nums">
                {analytics.activeReadingGoal.currentValue.toLocaleString()} /{' '}
                {analytics.activeReadingGoal.targetValue.toLocaleString()}{' '}
                {analytics.activeReadingGoal.unit}
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-2xl font-semibold text-slate-900 dark:text-white mt-1 tabular-nums">
                {analytics.booksCompletedThisYear}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                No active reading goal ·{' '}
                <button
                  type="button"
                  onClick={onOpenGoals}
                  className="text-sky-600 dark:text-sky-400 hover:underline"
                >
                  Link one
                </button>
              </p>
            </>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      {books.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
              }`}
            >
              All ({books.length})
            </button>
            {BOOK_STATUS_LIST.map((st) => {
              const count = books.filter((b) => b.status === st.id).length;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    statusFilter === st.id
                      ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {st.shortLabel} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter books, authors, notes..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>
      )}

      {/* Visual Bookshelf or Empty State */}
      {books.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-sky-400/25 bg-white/70 dark:bg-[#10192B]/60 p-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 mx-auto flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Your digital bookshelf is ready
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Add textbooks, GATE references, or leisure reads using Google Books lookup or manual
            entry — or type <span className="font-mono text-xs">"Read 25 pages of Linear Algebra"</span>{' '}
            in Quick Capture (Cmd/Ctrl+K).
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                setEditingBook(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
            >
              <BookPlus className="w-3.5 h-3.5" />
              <span>Add Your First Book</span>
            </button>
          </div>
        </div>
      ) : groupedBooks.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10192B] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No books match the current filter.
        </div>
      ) : (
        <div className="space-y-7">
          {groupedBooks.map(({ meta, items }) => (
            <section key={meta.id} className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-slate-200/80 dark:border-sky-400/15 pb-2">
                <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  {meta.label}
                </h2>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {items.length} {items.length === 1 ? 'book' : 'books'}
                </span>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {items.map((book) => {
                  const pct = getBookCompletionPercent(book);
                  const notesOpen = expandedNotesIds.has(book.id);
                  return (
                    <article
                      key={book.id}
                      className="rounded-xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 flex flex-col gap-3.5 hover:border-sky-400/40 transition-colors"
                    >
                      <div className="flex items-start gap-4">
                        <BookCoverArt
                          title={book.title}
                          author={book.author}
                          coverUrl={book.coverUrl}
                          percent={pct}
                        />

                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2">
                                {book.title}
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {book.author}
                                {book.startedDateIso ? ` · Started ${book.startedDateIso}` : ''}
                                {book.completedDateIso
                                  ? ` · Finished ${book.completedDateIso}`
                                  : ''}
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBook(book);
                                  setModalOpen(true);
                                }}
                                aria-label={`Edit ${book.title}`}
                                className="p-1.5 rounded-md text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteId === book.id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteBook(book.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2 py-1 text-[11px] font-semibold rounded bg-rose-600 text-white hover:bg-rose-500"
                                >
                                  Delete
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(book.id)}
                                  aria-label={`Delete ${book.title}`}
                                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Status Selector + Rating Row */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <select
                              value={book.status}
                              onChange={(e) =>
                                updateBookStatus(book, e.target.value as BookStatus)
                              }
                              aria-label={`Status for ${book.title}`}
                              className="text-xs px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-500"
                            >
                              {BOOK_STATUS_LIST.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {BOOK_STATUS_LABELS[st.id]}
                                </option>
                              ))}
                            </select>

                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => updateBookRating(book, star)}
                                  aria-label={`Set rating ${star} for ${book.title}`}
                                  className="p-0.5"
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      star <= (book.rating || 0)
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-slate-300 dark:text-slate-700 hover:text-amber-300'
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Quick Page Progress Slider + Quick Increment Buttons */}
                          <div className="space-y-1.5 pt-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                                {book.currentPage} / {book.totalPages} pages
                              </span>
                              <span className="font-mono font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                                {pct}%
                              </span>
                            </div>

                            <input
                              type="range"
                              min={0}
                              max={book.totalPages}
                              value={book.currentPage}
                              onChange={(e) => updateBookProgress(book, Number(e.target.value))}
                              aria-label={`Reading progress for ${book.title}`}
                              className="w-full h-1.5 accent-sky-500 cursor-pointer"
                            />

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={book.currentPage >= book.totalPages}
                                  onClick={() => updateBookProgress(book, book.currentPage + 10)}
                                  className="px-2 py-0.5 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-400 disabled:opacity-40"
                                >
                                  +10p
                                </button>
                                <button
                                  type="button"
                                  disabled={book.currentPage >= book.totalPages}
                                  onClick={() => updateBookProgress(book, book.currentPage + 25)}
                                  className="px-2 py-0.5 text-[11px] font-mono rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-400 disabled:opacity-40"
                                >
                                  +25p
                                </button>
                                {book.status !== 'completed' && (
                                  <button
                                    type="button"
                                    onClick={() => updateBookStatus(book, 'completed')}
                                    className="px-2 py-0.5 text-[11px] font-medium rounded text-teal-700 dark:text-teal-300 hover:bg-teal-500/10"
                                  >
                                    Mark Done
                                  </button>
                                )}
                              </div>

                              {book.notes && (
                                <button
                                  type="button"
                                  onClick={() => toggleNotes(book.id)}
                                  className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
                                >
                                  <span>Notes</span>
                                  {notesOpen ? (
                                    <ChevronUp className="w-3 h-3" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {book.notes && notesOpen && (
                        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {book.notes}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <BookModal
        open={modalOpen}
        editingBook={editingBook}
        onClose={() => {
          setModalOpen(false);
          setEditingBook(null);
        }}
        onSave={onSaveBook}
      />
    </div>
  );
}
