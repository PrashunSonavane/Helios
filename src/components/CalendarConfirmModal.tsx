import { useEffect, useState } from 'react';
import { CalendarPlus, Trash2, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type { CalendarDraft, PendingCalendarMutation } from '../types/workspace';
import { formatCalendarTimeRange } from '../lib/dateUtils';

interface CalendarConfirmModalProps {
  mutation: PendingCalendarMutation | null;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirmCreate: (draft: CalendarDraft) => void;
  onConfirmDelete: (eventId: string) => void;
}

export function CalendarConfirmModal({
  mutation,
  isSubmitting,
  onCancel,
  onConfirmCreate,
  onConfirmDelete,
}: CalendarConfirmModalProps) {
  const [draft, setDraft] = useState<CalendarDraft | null>(null);

  useEffect(() => {
    if (mutation?.mode === 'create') {
      setDraft({ ...mutation.draft });
    } else {
      setDraft(null);
    }
  }, [mutation]);

  return (
    <AnimatePresence>
      {mutation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="calendar-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                {mutation.mode === 'create' ? (
                  <CalendarPlus className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Trash2 className="w-5 h-5 text-red-600 dark:text-red-400" />
                )}
                <h2
                  id="calendar-confirm-title"
                  className="font-display text-lg font-semibold text-slate-900 dark:text-white"
                >
                  {mutation.mode === 'create'
                    ? 'Confirm Google Calendar Event'
                    : 'Delete Calendar Event?'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onCancel}
                disabled={isSubmitting}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {mutation.mode === 'create' && draft ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.title.trim()) return;
                  onConfirmCreate(draft);
                }}
              >
                <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
                  {draft.sourceLabel && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Source: <span className="font-medium text-slate-700 dark:text-slate-300">{draft.sourceLabel}</span>
                    </p>
                  )}

                  <div>
                    <label
                      htmlFor="cal-title"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Event Title
                    </label>
                    <input
                      id="cal-title"
                      type="text"
                      required
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      placeholder="e.g., CS101 Problem Set 4 Due"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.isAllDay}
                        onChange={(e) => setDraft({ ...draft, isAllDay: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                      />
                      All-day event
                    </label>

                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="cal-reminder"
                        className="text-xs text-slate-500 dark:text-slate-400"
                      >
                        Calendar popup
                      </label>
                      <select
                        id="cal-reminder"
                        value={draft.reminderMinutes}
                        onChange={(e) =>
                          setDraft({ ...draft, reminderMinutes: Number(e.target.value) })
                        }
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      >
                        <option value={15}>15 min before</option>
                        <option value={30}>30 min before</option>
                        <option value={60}>1 hour before</option>
                        <option value={180}>3 hours before</option>
                        <option value={1440}>1 day before</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="cal-start-date"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        Start Date
                      </label>
                      <input
                        id="cal-start-date"
                        type="date"
                        required
                        value={draft.startDate}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            startDate: e.target.value,
                            endDate: e.target.value > draft.endDate ? e.target.value : draft.endDate,
                          })
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                    </div>
                    {!draft.isAllDay && (
                      <div>
                        <label
                          htmlFor="cal-start-time"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          Start Time
                        </label>
                        <input
                          id="cal-start-time"
                          type="time"
                          required
                          value={draft.startTime}
                          onChange={(e) => setDraft({ ...draft, startTime: e.target.value })}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                    <div>
                      <label
                        htmlFor="cal-end-date"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                      >
                        End Date
                      </label>
                      <input
                        id="cal-end-date"
                        type="date"
                        required
                        value={draft.endDate}
                        onChange={(e) => setDraft({ ...draft, endDate: e.target.value })}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      />
                    </div>
                    {!draft.isAllDay && (
                      <div>
                        <label
                          htmlFor="cal-end-time"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          End Time
                        </label>
                        <input
                          id="cal-end-time"
                          type="time"
                          required
                          value={draft.endTime}
                          onChange={(e) => setDraft({ ...draft, endTime: e.target.value })}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="cal-desc"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Notes / Description
                    </label>
                    <textarea
                      id="cal-desc"
                      rows={3}
                      value={draft.description}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>

                <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={onCancel}
                    disabled={isSubmitting}
                    className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !draft.title.trim()}
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {isSubmitting ? 'Adding...' : 'Confirm & Add to Calendar'}
                  </button>
                </div>
              </form>
            ) : mutation.mode === 'delete' ? (
              <div>
                <div className="p-6 space-y-3">
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    This will permanently remove the following event from your primary Google Calendar:
                  </p>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {mutation.event.summary}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                      {formatCalendarTimeRange(
                        mutation.event.startIso,
                        mutation.event.endIso,
                        mutation.event.isAllDay
                      )}
                    </p>
                  </div>
                </div>
                <div className="px-6 py-4 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={onCancel}
                    disabled={isSubmitting}
                    className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => onConfirmDelete(mutation.event.id)}
                    className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {isSubmitting ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                </div>
              </div>
            ) : null}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
