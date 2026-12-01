import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, BookPlus, Check, Loader2, Search, Star, X } from 'lucide-react';
import { getTodayIso } from '../data/gateSyllabus';
import { normalizeBookCoverUrl, searchGoogleBooks } from '../lib/booksApi';
import { BOOK_STATUS_LIST, type BookRecord, type BookStatus, type GoogleBookCandidate } from '../types/library';
import { BookCoverArt } from './BookCoverArt';

interface BookModalProps {
  open: boolean;
  editingBook: BookRecord | null;
  onClose: () => void;
  onSave: (book: BookRecord) => void;
}

export function BookModal({ open, editingBook, onClose, onSave }: BookModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GoogleBookCandidate[]>([]);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [isbn, setIsbn] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [totalPages, setTotalPages] = useState('250');
  const [currentPage, setCurrentPage] = useState('0');
  const [status, setStatus] = useState<BookStatus>('reading');
  const [startedDateIso, setStartedDateIso] = useState('');
  const [completedDateIso, setCompletedDateIso] = useState('');
  const [rating, setRating] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSearchQuery('');
    setSearchResults([]);
    setSearchWarning(null);
    setFormError(null);

    if (editingBook) {
      setTitle(editingBook.title);
      setAuthor(editingBook.author);
      setCoverUrl(editingBook.coverUrl || '');
      setIsbn(editingBook.isbn || '');
      setCategories(editingBook.categories || []);
      setTotalPages(String(editingBook.totalPages));
      setCurrentPage(String(editingBook.currentPage));
      setStatus(editingBook.status);
      setStartedDateIso(editingBook.startedDateIso || '');
      setCompletedDateIso(editingBook.completedDateIso || '');
      setRating(editingBook.rating || 0);
      setNotes(editingBook.notes || '');
    } else {
      setTitle('');
      setAuthor('');
      setCoverUrl('');
      setIsbn('');
      setCategories([]);
      setTotalPages('250');
      setCurrentPage('0');
      setStatus('reading');
      setStartedDateIso(getTodayIso());
      setCompletedDateIso('');
      setRating(0);
      setNotes('');
    }
  }, [open, editingBook]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleGoogleSearch = async () => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    setIsSearching(true);
    setSearchWarning(null);
    const { results, warning } = await searchGoogleBooks(q);
    setSearchResults(results);
    setSearchWarning(warning || null);
    setIsSearching(false);
  };

  const applyCandidate = (candidate: GoogleBookCandidate) => {
    setTitle(candidate.title);
    setAuthor(candidate.author);
    setCoverUrl(candidate.coverUrl || '');
    setIsbn(candidate.isbn || '');
    setCategories(candidate.categories || []);
    setTotalPages(String(candidate.totalPages));
    setSearchResults([]);
    setSearchWarning(null);
  };

  const handleStatusChange = (nextStatus: BookStatus) => {
    setStatus(nextStatus);
    const today = getTodayIso();
    const total = Math.max(1, parseInt(totalPages, 10) || 250);
    if (nextStatus === 'reading' && !startedDateIso) {
      setStartedDateIso(today);
    }
    if (nextStatus === 'completed') {
      setCurrentPage(String(total));
      if (!completedDateIso) setCompletedDateIso(today);
      if (!startedDateIso) setStartedDateIso(today);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError('Enter a book title first.');
      return;
    }

    const parsedTotal = Math.max(1, Math.min(20000, Math.round(Number(totalPages) || 1)));
    const parsedCurrent =
      status === 'completed'
        ? parsedTotal
        : Math.max(0, Math.min(parsedTotal, Math.round(Number(currentPage) || 0)));

    const nowIso = new Date().toISOString();
    const book: BookRecord = {
      id: editingBook?.id || `book_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle.slice(0, 180),
      author: author.trim().slice(0, 140) || 'Unknown Author',
      coverUrl: normalizeBookCoverUrl(coverUrl),
      isbn: isbn.trim() ? isbn.trim().slice(0, 32) : undefined,
      categories: categories.length > 0 ? categories.slice(0, 6) : undefined,
      totalPages: parsedTotal,
      currentPage: parsedCurrent,
      status,
      startedDateIso: /^\d{4}-\d{2}-\d{2}$/.test(startedDateIso) ? startedDateIso : undefined,
      completedDateIso: /^\d{4}-\d{2}-\d{2}$/.test(completedDateIso) ? completedDateIso : undefined,
      rating: rating >= 1 && rating <= 5 ? rating : undefined,
      notes: notes.trim() ? notes.trim().slice(0, 4000) : undefined,
      createdAtIso: editingBook?.createdAtIso || nowIso,
      updatedAtIso: nowIso,
    };

    onSave(book);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingBook ? 'Edit book' : 'Add book to Reading Library'}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <BookPlus className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {editingBook ? 'Edit Book Details' : 'Add Book to Library'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Search Google Books public catalog or enter metadata manually.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close book modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Public Google Books Search */}
              {!editingBook && (
                <div className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E]/80 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Quick Metadata Lookup (Google Books Public API)
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">No login required</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleGoogleSearch();
                          }
                        }}
                        placeholder="Search by title, author, or ISBN (e.g. Introduction to Linear Algebra)"
                        className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleGoogleSearch()}
                      disabled={isSearching || searchQuery.trim().length < 2}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
                    >
                      {isSearching ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      <span>Search</span>
                    </button>
                  </div>

                  {searchWarning && (
                    <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{searchWarning}</span>
                    </p>
                  )}

                  {searchResults.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pt-1">
                      {searchResults.map((cand) => (
                        <button
                          key={cand.volumeId}
                          type="button"
                          onClick={() => applyCandidate(cand)}
                          className="flex items-start gap-2.5 p-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#10192B] hover:border-sky-400 text-left transition-colors"
                        >
                          <BookCoverArt
                            title={cand.title}
                            author={cand.author}
                            coverUrl={cand.coverUrl}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                              {cand.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                              {cand.author}
                            </p>
                            <p className="text-[10px] font-mono text-slate-400 mt-1 tabular-nums">
                              {cand.totalPages} pages
                              {cand.publishedYear ? ` · ${cand.publishedYear}` : ''}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Manual Form */}
              <form id="book-modal-form" onSubmit={handleSubmit} className="space-y-4">
                {formError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{formError}</span>
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex sm:flex-col items-center gap-3">
                    <BookCoverArt
                      title={title || 'Untitled Book'}
                      author={author || 'Author'}
                      coverUrl={normalizeBookCoverUrl(coverUrl)}
                      percent={
                        Number(totalPages) > 0
                          ? Math.min(100, Math.round((Number(currentPage) / Number(totalPages)) * 100))
                          : 0
                      }
                    />
                    <span className="text-[10px] font-mono text-slate-400 text-center max-w-[96px]">
                      Typographic cover auto-generated if blank
                    </span>
                  </div>

                  <div className="flex-1 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Title <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={180}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Introduction to Linear Algebra"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Author
                        </label>
                        <input
                          type="text"
                          maxLength={140}
                          value={author}
                          onChange={(e) => setAuthor(e.target.value)}
                          placeholder="e.g. Gilbert Strang"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Reading Status
                        </label>
                        <select
                          value={status}
                          onChange={(e) => handleStatusChange(e.target.value as BookStatus)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        >
                          {BOOK_STATUS_LIST.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Current Page
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={20000}
                          value={currentPage}
                          onChange={(e) => setCurrentPage(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Total Pages
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={20000}
                          value={totalPages}
                          onChange={(e) => setTotalPages(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Started
                        </label>
                        <input
                          type="date"
                          value={startedDateIso}
                          onChange={(e) => setStartedDateIso(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Completed
                        </label>
                        <input
                          type="date"
                          value={completedDateIso}
                          onChange={(e) => setCompletedDateIso(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Rating & Optional Cover URL */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Personal Rating (Optional)
                    </label>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(rating === star ? 0 : star)}
                          aria-label={`Rate ${star} out of 5`}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              star <= rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                      {rating > 0 && (
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 ml-1.5 tabular-nums">
                          {rating}/5
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Cover Image URL (HTTPS, Optional)
                    </label>
                    <input
                      type="url"
                      value={coverUrl}
                      onChange={(e) => setCoverUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                {/* Reading Notes */}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Reading Notes & Key Takeaways
                  </label>
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Quotes, chapter summaries, or GATE concepts connected to this book..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B111E] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500 resize-y"
                  />
                </div>
              </form>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="book-modal-form"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{editingBook ? 'Save Changes' : 'Add to Bookshelf'}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
