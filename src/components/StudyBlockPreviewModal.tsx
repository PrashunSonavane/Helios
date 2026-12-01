import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarPlus, CheckCircle2, Clock, Play, ShieldCheck, X } from 'lucide-react';
import { studyProposalToCalendarDraft } from '../lib/studyPlanner';
import type { StudyBlockProposal, StudySlotOption } from '../types/focus';
import type { CalendarDraft } from '../types/workspace';

interface StudyBlockPreviewModalProps {
  proposal: StudyBlockProposal | null;
  onClose: () => void;
  onQueueFocusSprint: (proposal: StudyBlockProposal, durationMinutes: number, autoStart: boolean) => void;
  onPreviewCalendarCreate: (draft: CalendarDraft) => void;
}

const DURATION_CHOICES = [25, 45, 60, 90] as const;

export function StudyBlockPreviewModal({
  proposal,
  onClose,
  onQueueFocusSprint,
  onPreviewCalendarCreate,
}: StudyBlockPreviewModalProps) {
  const [selectedSlot, setSelectedSlot] = useState<StudySlotOption | null>(null);
  const [durationMinutes, setDurationMinutes] = useState<number>(45);

  useEffect(() => {
    if (!proposal) return;
    setSelectedSlot(proposal.suggestedSlot);
    setDurationMinutes(proposal.recommendedMinutes);
  }, [proposal]);

  const allSlots = proposal ? [proposal.suggestedSlot, ...proposal.alternateSlots] : [];

  return (
    <AnimatePresence>
      {proposal && selectedSlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Study Block Confirmation Preview"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200/90 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-sky-600 dark:text-sky-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Closed-Loop Study Block Preview</span>
                </div>
                <h2 className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                  {proposal.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {proposal.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close study block preview"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              {/* Duration Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    Study Block Length
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {durationMinutes} minutes
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {DURATION_CHOICES.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMinutes(mins)}
                      className={`py-1.5 text-xs font-mono font-medium rounded-lg border transition-colors ${
                        durationMinutes === mins
                          ? 'border-sky-400/60 bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-200'
                          : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-sky-400/40'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              {/* Calendar-Aware Available Slots */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    Recommended Slot
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>
                      {proposal.calendarAware
                        ? 'Google Calendar conflict-checked'
                        : 'Local open window'}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {allSlots.map((slot) => {
                    const isSelected =
                      selectedSlot.dateIso === slot.dateIso &&
                      selectedSlot.startTime === slot.startTime;
                    return (
                      <button
                        key={`${slot.dateIso}-${slot.startTime}`}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                          isSelected
                            ? 'border-sky-500 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-500/15 text-sky-900 dark:text-sky-100'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B111E] text-slate-700 dark:text-slate-300 hover:border-sky-400/40'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-mono font-medium">
                          <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                          <span>{slot.label}</span>
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 pl-5">
                          {slot.conflictFree ? 'Open window' : 'Fallback slot'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Explicit Action Footer (No Silent Writes) */}
            <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  onQueueFocusSprint(proposal, durationMinutes, true);
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-sky-300 dark:border-sky-400/40 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-500/25 transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start Linked Focus ({durationMinutes}m)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const draft = studyProposalToCalendarDraft(
                    proposal,
                    selectedSlot,
                    durationMinutes
                  );
                  onClose();
                  onPreviewCalendarCreate(draft);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white transition-colors"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                <span>Review &amp; Add to Calendar</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
