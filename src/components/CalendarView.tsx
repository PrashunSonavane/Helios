import { useMemo } from 'react';
import { CalendarPlus, ExternalLink, MapPin, Plus, Trash2 } from 'lucide-react';
import type { Assignment, CalendarDraft, CalendarEventItem } from '../types/workspace';
import {
  buildBlankCalendarDraft,
  buildDraftFromAssignment,
  formatCalendarTimeRange,
  formatDueDateDisplay,
  isAssignmentDone,
} from '../lib/dateUtils';

interface CalendarViewProps {
  events: CalendarEventItem[];
  assignments: Assignment[];
  syncedSourceIds: Set<string>;
  isLoading: boolean;
  onRequestCalendarCreate: (draft: CalendarDraft) => void;
  onRequestCalendarDelete: (event: CalendarEventItem) => void;
}

export function CalendarView({
  events,
  assignments,
  syncedSourceIds,
  isLoading,
  onRequestCalendarCreate,
  onRequestCalendarDelete,
}: CalendarViewProps) {
  const unscheduledAssignments = useMemo(() => {
    const now = Date.now();
    return assignments.filter((a) => {
      if (isAssignmentDone(a) || !a.dueDateIso) return false;
      if (syncedSourceIds.has(`assignment:${a.id}`)) return false;
      // Show upcoming and recently overdue (< 3 days)
      return new Date(a.dueDateIso).getTime() >= now - 3 * 24 * 60 * 60 * 1000;
    });
  }, [assignments, syncedSourceIds]);

  // Group Calendar events by calendar day
  const groupedEvents = useMemo(() => {
    const groups = new Map<string, { label: string; items: CalendarEventItem[] }>();
    for (const ev of events) {
      let dayKey = ev.startIso.slice(0, 10);
      let label = dayKey;
      if (ev.isAllDay) {
        const [y, m, d] = ev.startIso.split('-').map(Number);
        const dt = new Date(y, (m || 1) - 1, d || 1);
        label = dt.toLocaleDateString(undefined, {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
        });
      } else {
        const dt = new Date(ev.startIso);
        if (!isNaN(dt.getTime())) {
          dayKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
            dt.getDate()
          ).padStart(2, '0')}`;
          label = dt.toLocaleDateString(undefined, {
            weekday: 'long',
            month: 'short',
            day: 'numeric',
          });
        }
      }
      const existing = groups.get(dayKey);
      if (existing) {
        existing.items.push(ev);
      } else {
        groups.set(dayKey, { label, items: [ev] });
      }
    }
    return Array.from(groups.entries());
  }, [events]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Calendar Schedule
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            <span className="font-mono tabular-nums">{events.length}</span> upcoming events ·{' '}
            <span className="font-mono tabular-nums">{unscheduledAssignments.length}</span>{' '}
            unscheduled Classroom deadlines
          </p>
        </div>

        <button
          type="button"
          onClick={() => onRequestCalendarCreate(buildBlankCalendarDraft())}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Calendar Event</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Grouped Google Calendar Agenda */}
        <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Primary Google Calendar
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Next 45 days of scheduled events and synced deadlines
            </p>
          </div>

          {isLoading ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="px-6 py-4 animate-pulse space-y-2">
                  <div className="h-3.5 w-32 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-4 w-2/3 bg-slate-100 dark:bg-slate-800/70 rounded" />
                </div>
              ))}
            </div>
          ) : groupedEvents.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Your upcoming calendar is wide open
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Add study blocks or sync your Classroom deadlines from the panel on the right.
              </p>
              <button
                type="button"
                onClick={() => onRequestCalendarCreate(buildBlankCalendarDraft())}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                Create First Event
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {groupedEvents.map(([dayKey, group]) => (
                <div key={dayKey} className="p-5 sm:p-6">
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400 mb-3">
                    {group.label}
                  </p>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {group.items.map((ev) => (
                      <div
                        key={ev.id}
                        className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {ev.summary}
                            </p>
                            {ev.kairoSourceId && (
                              <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                                · Added via Helios
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatCalendarTimeRange(ev.startIso, ev.endIso, ev.isAllDay)}
                          </p>
                          {ev.location && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {ev.htmlLink && (
                            <a
                              href={ev.htmlLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open ${ev.summary} in Google Calendar`}
                              className="p-2 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onRequestCalendarDelete(ev)}
                            aria-label={`Delete ${ev.summary}`}
                            className="p-2 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right 4 Columns: Unscheduled Classroom Deadlines Queue */}
        <section className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Ready to Schedule
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Classroom assignments not yet on your calendar
            </p>
          </div>

          {unscheduledAssignments.length === 0 ? (
            <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
              All upcoming Classroom deadlines with due dates are already scheduled.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {unscheduledAssignments.slice(0, 8).map((a) => (
                <div key={a.id} className="p-4 flex flex-col gap-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {a.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {a.courseName} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatDueDateDisplay(a.dueDateIso, a.hasDueTime)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestCalendarCreate(buildDraftFromAssignment(a))}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-600 hover:text-blue-600 dark:hover:border-blue-400 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span>Schedule on Calendar</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
