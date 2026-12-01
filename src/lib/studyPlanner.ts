import { addDaysIso, getTodayIso } from '../data/gateSyllabus';
import type { QuickAcademicTask, StudyBlockProposal, StudySlotOption } from '../types/focus';
import type { Assignment, CalendarDraft, CalendarEventItem, GateTopicDef } from '../types/workspace';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatMinutesAsHHmm(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

function parseEventRangeMs(ev: CalendarEventItem): { startMs: number; endMs: number } | null {
  if (ev.isAllDay) return null; // All-day banners don't block specific hourly study windows
  const startMs = new Date(ev.startIso).getTime();
  const endMs = new Date(ev.endIso).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return null;
  return { startMs, endMs };
}

function findAvailableStudySlots(
  calendarEvents: CalendarEventItem[],
  durationMinutes: number,
  now = new Date()
): StudySlotOption[] {
  const busyRanges = calendarEvents
    .map(parseEventRangeMs)
    .filter((r): r is { startMs: number; endMs: number } => Boolean(r));

  const results: StudySlotOption[] = [];
  const todayIso = getTodayIso(now);
  const tomorrowIso = addDaysIso(now, 1);

  // Scan today and tomorrow from 08:00 to 22:00 in 30-min increments
  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    const baseDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, 0, 0, 0, 0);
    const dateIso = dayOffset === 0 ? todayIso : tomorrowIso;
    const dayPrefix = dayOffset === 0 ? 'Today' : 'Tomorrow';

    // Start at next 15-min mark (+10 min buffer) if scanning today, else 09:00
    let startMin = dayOffset === 0 ? Math.max(8 * 60, Math.ceil((now.getHours() * 60 + now.getMinutes() + 10) / 15) * 15) : 9 * 60;
    const endWindowMin = 22 * 60;

    while (startMin + durationMinutes <= endWindowMin && results.length < 4) {
      const slotStartMs = baseDate.getTime() + startMin * 60 * 1000;
      const slotEndMs = slotStartMs + durationMinutes * 60 * 1000;

      const overlaps = busyRanges.some(
        (busy) => slotStartMs < busy.endMs && slotEndMs > busy.startMs
      );

      if (!overlaps) {
        const startTime = formatMinutesAsHHmm(startMin);
        const endTime = formatMinutesAsHHmm(startMin + durationMinutes);
        results.push({
          dateIso,
          startTime,
          endTime,
          label: `${dayPrefix} · ${startTime} – ${endTime}`,
          conflictFree: true,
        });
        // Jump ahead by 90m so alternate slots offer genuinely distinct times of day
        startMin += Math.max(durationMinutes + 30, 90);
      } else {
        startMin += 30;
      }
    }
  }

  // Fallback if calendar is completely packed
  if (results.length === 0) {
    const fallbackStart = 19 * 60;
    const startTime = formatMinutesAsHHmm(fallbackStart);
    const endTime = formatMinutesAsHHmm(fallbackStart + durationMinutes);
    results.push({
      dateIso: tomorrowIso,
      startTime,
      endTime,
      label: `Tomorrow · ${startTime} – ${endTime}`,
      conflictFree: false,
    });
  }

  return results;
}

export function buildStudyProposalFromAssignment(
  assignment: Assignment,
  calendarEvents: CalendarEventItem[],
  recommendedMinutes = 45,
  now = new Date()
): StudyBlockProposal {
  const slots = findAvailableStudySlots(calendarEvents, recommendedMinutes, now);
  return {
    sourceId: `study-assignment:${assignment.id}`,
    sourceKind: 'assignment',
    title: `Study: ${assignment.title}`,
    subtitle: assignment.courseName,
    recommendedMinutes,
    calendarAware: calendarEvents.length > 0,
    suggestedSlot: slots[0],
    alternateSlots: slots.slice(1),
    target: {
      kind: 'assignment',
      id: assignment.id,
      label: assignment.title,
      courseOrTrack: assignment.courseName,
    },
  };
}

export function buildStudyProposalFromGateTopic(
  topic: GateTopicDef,
  calendarEvents: CalendarEventItem[],
  recommendedMinutes = 45,
  now = new Date()
): StudyBlockProposal {
  const slots = findAvailableStudySlots(calendarEvents, recommendedMinutes, now);
  return {
    sourceId: `study-gate:${topic.id}`,
    sourceKind: 'gate',
    title: `GATE Revision: ${topic.subject}`,
    subtitle: topic.title,
    recommendedMinutes,
    calendarAware: calendarEvents.length > 0,
    suggestedSlot: slots[0],
    alternateSlots: slots.slice(1),
    target: {
      kind: 'gate',
      id: topic.id,
      label: `GATE · ${topic.subject}`,
      courseOrTrack: topic.track.toUpperCase(),
    },
  };
}

export function buildStudyProposalFromBriefingItem(
  item: { title: string; reason: string; suggestedBlock: string },
  calendarEvents: CalendarEventItem[],
  now = new Date()
): StudyBlockProposal {
  const minMatch = item.suggestedBlock.match(/(\d{2,3})\s*(?:m|min)/i);
  const parsedMin = minMatch ? Math.min(120, Math.max(15, parseInt(minMatch[1], 10))) : 45;
  const slots = findAvailableStudySlots(calendarEvents, parsedMin, now);

  return {
    sourceId: `study-briefing:${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
    sourceKind: 'briefing',
    title: `Focus: ${item.title}`,
    subtitle: item.reason,
    recommendedMinutes: parsedMin,
    calendarAware: calendarEvents.length > 0,
    suggestedSlot: slots[0],
    alternateSlots: slots.slice(1),
    target: {
      kind: 'custom',
      label: item.title,
      courseOrTrack: 'Daily Briefing',
    },
  };
}

export function buildStudyProposalFromQuickTask(
  task: QuickAcademicTask,
  calendarEvents: CalendarEventItem[],
  recommendedMinutes = 45,
  now = new Date()
): StudyBlockProposal {
  const slots = findAvailableStudySlots(calendarEvents, recommendedMinutes, now);
  return {
    sourceId: `study-quicktask:${task.id}`,
    sourceKind: 'assignment',
    title: `Study: ${task.title}`,
    subtitle: task.dueDateIso
      ? `${task.courseName || 'Quick Task'} · Target ${task.dueDateIso.replace('T', ' ').slice(0, 16)}`
      : 'Quick Capture Study Task',
    recommendedMinutes,
    calendarAware: calendarEvents.length > 0,
    suggestedSlot: slots[0],
    alternateSlots: slots.slice(1),
    target: {
      kind: 'custom',
      id: task.id,
      label: task.title,
      courseOrTrack: 'Quick Task',
    },
  };
}

export function studyProposalToCalendarDraft(
  proposal: StudyBlockProposal,
  slot: StudySlotOption,
  durationMinutes: number
): CalendarDraft {
  const [sh, sm] = slot.startTime.split(':').map(Number);
  const endTotalMin = (sh || 0) * 60 + (sm || 0) + durationMinutes;
  const endTime = formatMinutesAsHHmm(endTotalMin);

  return {
    sourceId: proposal.sourceId,
    sourceLabel:
      proposal.sourceKind === 'gate'
        ? 'GATE Study Block'
        : proposal.sourceKind === 'assignment'
        ? 'Academic Study Block'
        : 'Briefing Study Block',
    title: proposal.title,
    startDate: slot.dateIso,
    startTime: slot.startTime,
    endDate: slot.dateIso,
    endTime,
    isAllDay: false,
    description: `${proposal.subtitle}\nPlanned via Helios Closed-Loop Study Planner (${durationMinutes}m).`,
    reminderMinutes: 15,
  };
}
