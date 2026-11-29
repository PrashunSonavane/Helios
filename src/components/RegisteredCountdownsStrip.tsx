import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarPlus,
  ExternalLink,
  Plus,
  Timer,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { CalendarDraft, RegisteredEvent } from '../types/workspace';
import { getDaysUntilDate } from '../data/gateSyllabus';

interface RegisteredCountdownsStripProps {
  events: RegisteredEvent[];
  syncedSourceIds: Set<string>;
  onAddCustomEvent: (event: Omit<RegisteredEvent, 'id' | 'isCustom'>) => void;
  onRemoveEvent: (eventId: string) => void;
  onSyncToCalendar: (draft: CalendarDraft) => void;
}

function buildCalendarDraft(ev: RegisteredEvent): CalendarDraft {
  return {
    sourceId: `registered:${ev.id}`,
    sourceLabel: `Registered Countdown · ${ev.organizer || 'Kairo'}`,
    title: ev.organizer ? `${ev.title} (${ev.organizer})` : ev.title,
    startDate: ev.targetDateIso,
    startTime: '09:00',
    endDate: ev.targetDateIso,
    endTime: '10:00',
    isAllDay: true,
    description: [
      ev.organizer ? `Organizer: ${ev.organizer}` : '',
      ev.notes ? `Notes: ${ev.notes}` : '',
      ev.sourceUrl ? `Link: ${ev.sourceUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    reminderMinutes: 1440,
  };
}

function formatCountdownHeading(days: number, title: string): {
  daysPart: string;
  restPart: string;
  urgency: 'critical' | 'soon' | 'calm' | 'past';
} {
  if (days < 0) {
    const abs = Math.abs(days);
    return {
      daysPart: `${abs}d ago`,
      restPart: title,
      urgency: 'past',
    };
  }
  if (days === 0) {
    return {
      daysPart: 'Today',
      restPart: title,
      urgency: 'critical',
    };
  }
  if (days === 1) {
    return {
      daysPart: '1 day till',
      restPart: title,
      urgency: 'critical',
    };
  }
  return {
    daysPart: `${days} days till`,
    restPart: title,
    urgency: days <= 3 ? 'critical' : days <= 14 ? 'soon' : 'calm',
  };
}

export function RegisteredCountdownsStrip({
  events,
  syncedSourceIds,
  onAddCustomEvent,
  onRemoveEvent,
  onSyncToCalendar,
}: RegisteredCountdownsStripProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [organizer, setOrganizer] = useState('');
  const [targetDateIso, setTargetDateIso] = useState(() => {
    const dt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
  });
  const [sourceUrl, setSourceUrl] = useState('');
  const [notes, setNotes] = useState('');

  const sortedEvents = useMemo(() => {
    return [...events]
      .map((ev) => ({
        event: ev,
        daysRemaining: getDaysUntilDate(ev.targetDateIso),
      }))
      .sort((a, b) => {
        // Put upcoming events before past events, soonest first
        if (a.daysRemaining >= 0 && b.daysRemaining < 0) return -1;
        if (a.daysRemaining < 0 && b.daysRemaining >= 0) return 1;
        return a.daysRemaining - b.daysRemaining;
      });
  }, [events]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !/^\d{4}-\d{2}-\d{2}$/.test(targetDateIso)) return;
    let cleanUrl: string | undefined;
    if (sourceUrl.trim()) {
      try {
        const parsed = new URL(sourceUrl.trim());
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          cleanUrl = parsed.toString();
        }
      } catch {
        // Ignore invalid URL
      }
    }
    onAddCustomEvent({
      title: cleanTitle,
      organizer: organizer.trim() || 'Custom Event',
      targetDateIso,
      category: 'custom',
      sourceUrl: cleanUrl,
      notes: notes.trim() || undefined,
    });
    setTitle('');
    setOrganizer('');
    setSourceUrl('');
    setNotes('');
    setShowAddForm(false);
  };

  return (
    <section className="rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B1221] overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-sky-400/15 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Timer className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
              My Registered Countdowns
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-sky-300/70">
            ({sortedEvents.length})
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/25 bg-slate-50 dark:bg-sky-400/10 text-slate-700 dark:text-sky-200 hover:border-sky-500 transition-colors whitespace-nowrap shrink-0"
        >
          {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{showAddForm ? 'Close' : '+ Add Custom Event'}</span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {showAddForm && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleSubmit}
            className="px-5 py-4 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200 dark:border-sky-400/15 space-y-3 overflow-hidden"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Event Name *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., IIT Dhanbad Business Hackathon"
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Institute / Organizer
                </label>
                <input
                  type="text"
                  value={organizer}
                  onChange={(e) => setOrganizer(e.target.value)}
                  placeholder="e.g., IIT ISM Dhanbad"
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Event / Deadline Date *
                </label>
                <input
                  type="date"
                  required
                  value={targetDateIso}
                  onChange={(e) => setTargetDateIso(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Website / Registration URL
                </label>
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional prep note or team reminder..."
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap shrink-0 self-end sm:self-auto"
              >
                Pin Countdown
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {sortedEvents.length === 0 ? (
        <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Click <strong className="text-slate-700 dark:text-slate-200">Mark as Registered</strong>{' '}
            on any hackathon/internship or add a custom event to lock live countdowns here, Boss.
          </span>
        </div>
      ) : (
        <div className="p-3.5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {sortedEvents.map(({ event, daysRemaining }) => {
            const { daysPart, restPart, urgency } = formatCountdownHeading(
              daysRemaining,
              event.title
            );
            const isSynced =
              syncedSourceIds.has(`registered:${event.id}`) ||
              syncedSourceIds.has(`opportunity:${event.id}`);

            const urgencyColors =
              urgency === 'critical'
                ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/50 dark:bg-rose-950/20'
                : urgency === 'soon'
                ? 'border-amber-300 dark:border-amber-500/35 bg-amber-50/50 dark:bg-amber-950/20'
                : urgency === 'past'
                ? 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 opacity-75'
                : 'border-slate-200 dark:border-sky-400/20 bg-slate-50/60 dark:bg-slate-900/60';

            const numberColor =
              urgency === 'critical'
                ? 'text-rose-600 dark:text-rose-400'
                : urgency === 'soon'
                ? 'text-amber-600 dark:text-amber-400'
                : urgency === 'past'
                ? 'text-slate-500 dark:text-slate-400'
                : 'text-sky-600 dark:text-sky-400';

            return (
              <div
                key={event.id}
                className={`rounded-lg border p-3.5 flex flex-col justify-between gap-3 transition-colors ${urgencyColors}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                      <span className={`font-mono tabular-nums font-bold ${numberColor}`}>
                        {daysPart}
                      </span>{' '}
                      <span>{restPart}</span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {event.organizer ? `${event.organizer} · ` : ''}
                      <span className="font-mono tabular-nums">{event.targetDateIso}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveEvent(event.id)}
                    aria-label={`Remove ${event.title} countdown`}
                    className="p-1 rounded text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white/60 dark:hover:bg-slate-800 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-sky-400/10">
                  {isSynced ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      <CalendarCheck2 className="w-3.5 h-3.5" />
                      Synced to Calendar
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSyncToCalendar(buildCalendarDraft(event))}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:underline"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      Sync to Google Calendar
                    </button>
                  )}

                  {event.sourceUrl && (
                    <a
                      href={event.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      <span>Link</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
