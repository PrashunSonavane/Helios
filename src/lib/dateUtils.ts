import type {
  Assignment,
  CalendarDraft,
  ClassroomEmail,
  EmailAnalysis,
  Opportunity,
  RegisteredEvent,
} from '../types/workspace';

export type DeadlineUrgency = 'overdue' | 'urgent' | 'soon' | 'upcoming' | 'none' | 'done';

export function isAssignmentDone(a: Assignment): boolean {
  return a.submissionState === 'TURNED_IN' || a.submissionState === 'RETURNED';
}

export function getAssignmentUrgency(a: Assignment, now = new Date()): DeadlineUrgency {
  if (isAssignmentDone(a)) return 'done';
  if (!a.dueDateIso) return 'none';
  const diffMs = new Date(a.dueDateIso).getTime() - now.getTime();
  if (diffMs < 0) return 'overdue';
  if (diffMs <= 48 * 60 * 60 * 1000) return 'urgent';
  if (diffMs <= 7 * 24 * 60 * 60 * 1000) return 'soon';
  return 'upcoming';
}

export function formatRelativeCountdown(iso: string | null, now = new Date()): string {
  if (!iso) return 'No due date';
  const target = new Date(iso);
  if (isNaN(target.getTime())) return 'No due date';
  const diffMs = target.getTime() - now.getTime();
  const absMs = Math.abs(diffMs);

  const mins = Math.floor(absMs / (60 * 1000));
  const hours = Math.floor(absMs / (60 * 60 * 1000));
  const days = Math.floor(absMs / (24 * 60 * 60 * 1000));

  if (diffMs < 0) {
    if (mins < 60) return `${Math.max(1, mins)}m overdue`;
    if (hours < 24) return `${hours}h overdue`;
    return `${days}d overdue`;
  }

  if (mins < 60) return `In ${Math.max(1, mins)}m`;
  if (hours < 24) return `In ${hours}h ${mins % 60}m`;
  if (days < 14) return `In ${days}d`;
  return target.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDueDateDisplay(iso: string | null, hasTime = true): string {
  if (!iso) return 'No due date';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'No due date';
  const datePart = d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  if (!hasTime) return datePart;
  const timePart = d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

export function formatCalendarTimeRange(startIso: string, endIso: string, isAllDay: boolean): string {
  if (!startIso) return '';
  if (isAllDay) {
    const [y, m, d] = startIso.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return `${dt.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    })} · All day`;
  }
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (isNaN(s.getTime())) return startIso;
  const dayStr = s.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const startStr = s.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const endStr = !isNaN(e.getTime())
    ? e.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : '';
  return endStr ? `${dayStr} · ${startStr} – ${endStr}` : `${dayStr} · ${startStr}`;
}

function toLocalDateString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function toLocalTimeString(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function buildDraftFromAssignment(a: Assignment): CalendarDraft {
  const baseDate = a.dueDateIso ? new Date(a.dueDateIso) : new Date(Date.now() + 24 * 60 * 60 * 1000);
  const valid = isNaN(baseDate.getTime()) ? new Date(Date.now() + 24 * 60 * 60 * 1000) : baseDate;

  if (!a.hasDueTime && a.dueDateIso) {
    const dateStr = toLocalDateString(valid);
    return {
      sourceId: `assignment:${a.id}`,
      sourceLabel: `Google Classroom · ${a.courseName}`,
      title: `[${a.courseName}] ${a.title}`,
      startDate: dateStr,
      startTime: '09:00',
      endDate: dateStr,
      endTime: '10:00',
      isAllDay: true,
      description: [
        `Course: ${a.courseName}`,
        a.maxPoints != null ? `Points: ${a.maxPoints}` : '',
        a.description ? `\nInstructions:\n${a.description.slice(0, 600)}` : '',
        a.alternateLink ? `\nClassroom link: ${a.alternateLink}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      reminderMinutes: 60,
    };
  }

  // Schedule a 1-hour block ending at the due time
  const startDt = new Date(valid.getTime() - 60 * 60 * 1000);
  return {
    sourceId: `assignment:${a.id}`,
    sourceLabel: `Google Classroom · ${a.courseName}`,
    title: `[${a.courseName}] ${a.title}`,
    startDate: toLocalDateString(startDt),
    startTime: toLocalTimeString(startDt),
    endDate: toLocalDateString(valid),
    endTime: toLocalTimeString(valid),
    isAllDay: false,
    description: [
      `Course: ${a.courseName}`,
      a.maxPoints != null ? `Points: ${a.maxPoints}` : '',
      a.description ? `\nInstructions:\n${a.description.slice(0, 600)}` : '',
      a.alternateLink ? `\nClassroom link: ${a.alternateLink}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    reminderMinutes: 60,
  };
}

export function buildDraftFromEmailAnalysis(
  email: ClassroomEmail,
  analysis?: EmailAnalysis
): CalendarDraft {
  const defaultDt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  defaultDt.setHours(17, 0, 0, 0);

  let startDate = toLocalDateString(defaultDt);
  let startTime = '17:00';
  let endDate = startDate;
  let endTime = '18:00';
  let isAllDay = Boolean(analysis?.isAllDay);

  if (analysis?.startIso) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(analysis.startIso)) {
      startDate = analysis.startIso;
      endDate = analysis.endIso && /^\d{4}-\d{2}-\d{2}$/.test(analysis.endIso) ? analysis.endIso : startDate;
      isAllDay = true;
    } else {
      const parsedStart = new Date(analysis.startIso);
      if (!isNaN(parsedStart.getTime())) {
        startDate = toLocalDateString(parsedStart);
        startTime = toLocalTimeString(parsedStart);
        const parsedEnd = analysis.endIso ? new Date(analysis.endIso) : null;
        if (parsedEnd && !isNaN(parsedEnd.getTime()) && parsedEnd > parsedStart) {
          endDate = toLocalDateString(parsedEnd);
          endTime = toLocalTimeString(parsedEnd);
        } else {
          const fallbackEnd = new Date(parsedStart.getTime() + 60 * 60 * 1000);
          endDate = toLocalDateString(fallbackEnd);
          endTime = toLocalTimeString(fallbackEnd);
        }
      }
    }
  }

  return {
    sourceId: `email:${email.id}`,
    sourceLabel: 'Google Classroom Email',
    title: analysis?.eventTitle || email.subject,
    startDate,
    startTime,
    endDate,
    endTime,
    isAllDay,
    description: [
      analysis?.summary || email.snippet,
      analysis?.eventNotes ? `\nNotes: ${analysis.eventNotes}` : '',
      `\nSource: Google Classroom email (${email.dateDisplay})`,
    ]
      .filter(Boolean)
      .join('\n'),
    reminderMinutes: 60,
  };
}

export function buildBlankCalendarDraft(): CalendarDraft {
  const start = new Date();
  start.setHours(start.getHours() + 1, 0, 0, 0);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return {
    title: '',
    startDate: toLocalDateString(start),
    startTime: toLocalTimeString(start),
    endDate: toLocalDateString(end),
    endTime: toLocalTimeString(end),
    isAllDay: false,
    description: '',
    reminderMinutes: 30,
  };
}

export function buildDraftFromOpportunity(opp: Opportunity): CalendarDraft {
  const fallbackDt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const startDate =
    opp.deadlineIso && /^\d{4}-\d{2}-\d{2}$/.test(opp.deadlineIso)
      ? opp.deadlineIso
      : toLocalDateString(fallbackDt);

  const prereqBlock = [
    opp.prerequisites.mustHaveSkills.length > 0
      ? `Must-have prerequisites:\n- ${opp.prerequisites.mustHaveSkills.join('\n- ')}`
      : '',
    opp.prerequisites.goodToKnow.length > 0
      ? `Good to know:\n- ${opp.prerequisites.goodToKnow.join('\n- ')}`
      : '',
    `Prep estimate: ${opp.prerequisites.prepTimeHint} (${opp.prerequisites.firstYearReadiness})`,
    opp.prerequisites.quickPrepTip ? `Tip: ${opp.prerequisites.quickPrepTip}` : '',
    opp.sourceUrl ? `Link: ${opp.sourceUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    sourceId: `opportunity:${opp.id}`,
    sourceLabel: `${opp.organizer} · ${opp.tier}`,
    title: `Deadline: ${opp.title} (${opp.organizer})`,
    startDate,
    startTime: '18:00',
    endDate: startDate,
    endTime: '19:00',
    isAllDay: true,
    description: `${opp.summary}\n\n${prereqBlock}`,
    reminderMinutes: 1440,
  };
}

export function buildDraftFromRegisteredEvent(ev: RegisteredEvent): CalendarDraft {
  return {
    sourceId: `registered:${ev.id}`,
    sourceLabel: `Registered Countdown · ${ev.organizer}`,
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

