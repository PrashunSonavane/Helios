import { GATE_SYLLABUS, addDaysIso, getTodayIso } from '../data/gateSyllabus';
import type {
  FocusSessionRecord,
  QuickAcademicTask,
  QuickCaptureDraftItem,
  QuickCaptureModule,
} from '../types/focus';
import type { Assignment, RegisteredEvent } from '../types/workspace';

import type { WorkoutRecord } from '../types/fitness';
import type { FinanceTransaction } from '../types/finance';
import type { GoalAutoLinkMetric, GoalCadence, GoalDomain, GoalRecord } from '../types/goals';
import type { ChessGameRecord, ChessTimeClass } from '../types/chess';
import type { BookRecord } from '../types/library';
import type { JournalEntryRecord, JournalMood } from '../types/journal';
import { countJournalWords } from './journalStore';
import {
  inferFinanceCategory,
  normalizeCategoryForType,
  normalizePaymentMethod,
} from './financeAnalytics';

export const UPCOMING_CAPTURE_MODULES: Record<string, string> = {};

function makeDraftId(idx: number): string {
  return `qc_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
}

function parseDurationMinutes(clause: string): number | undefined {
  const hrMinMatch = clause.match(/\b(\d+(?:\.\d+)?)\s*(?:hrs?|hours?|h)\b/i);
  if (hrMinMatch) {
    const mins = Math.round(parseFloat(hrMinMatch[1]) * 60);
    if (mins >= 5 && mins <= 240) return mins;
  }
  const minMatch = clause.match(/\b(\d{1,3})\s*(?:mins?|minutes?|m)\b/i);
  if (minMatch) {
    const mins = parseInt(minMatch[1], 10);
    if (mins >= 5 && mins <= 240) return mins;
  }
  return undefined;
}

function parseDateAndTime(
  clause: string,
  now: Date
): { dueDateIso?: string; dueTime?: string } {
  const lower = clause.toLowerCase();
  let dueDateIso: string | undefined;

  const explicitIso = clause.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (explicitIso) {
    dueDateIso = explicitIso[1];
  } else if (/\btoday\b|\btonight\b/.test(lower)) {
    dueDateIso = getTodayIso(now);
  } else if (/\btomorrow\b|\btmrw\b/.test(lower)) {
    dueDateIso = addDaysIso(now, 1);
  } else if (/\bnext week\b/.test(lower)) {
    dueDateIso = addDaysIso(now, 7);
  } else {
    const monthNames: Record<string, number> = {
      jan: 0, january: 0,
      feb: 1, february: 1,
      mar: 2, march: 2,
      apr: 3, april: 3,
      may: 4,
      jun: 5, june: 5,
      jul: 6, july: 6,
      aug: 7, august: 7,
      sep: 8, sept: 8, september: 8,
      oct: 9, october: 9,
      nov: 10, november: 10,
      dec: 11, december: 11,
    };
    const monthDayMatch = clause.match(
      /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(20\d{2}))?\b/i
    );
    if (monthDayMatch) {
      const mIdx = monthNames[monthDayMatch[1].toLowerCase()];
      const dayNum = parseInt(monthDayMatch[2], 10);
      let yearNum = monthDayMatch[3] ? parseInt(monthDayMatch[3], 10) : now.getFullYear();
      if (mIdx !== undefined && dayNum >= 1 && dayNum <= 31) {
        const candidate = new Date(yearNum, mIdx, dayNum);
        if (!monthDayMatch[3] && candidate.getTime() < now.getTime() - 24 * 60 * 60 * 1000) {
          yearNum += 1;
        }
        dueDateIso = `${yearNum}-${String(mIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
      }
    }
    if (!dueDateIso) {
      const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      for (let i = 0; i < weekdays.length; i++) {
        if (new RegExp(`\\b${weekdays[i]}\\b`, 'i').test(lower)) {
          const diff = (i - now.getDay() + 7) % 7 || 7;
          dueDateIso = addDaysIso(now, diff);
          break;
        }
      }
    }
  }

  let dueTime: string | undefined;
  const ampmMatch = clause.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (ampmMatch) {
    let hour = parseInt(ampmMatch[1], 10);
    const minute = ampmMatch[2] ? parseInt(ampmMatch[2], 10) : 0;
    const meridiem = ampmMatch[3].toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      dueTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    }
  } else {
    const h24Match = clause.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (h24Match) {
      dueTime = `${h24Match[1].padStart(2, '0')}:${h24Match[2]}`;
    }
  }

  return { dueDateIso, dueTime };
}

export function matchGateTopic(text: string): { id: string; subject: string } | undefined {
  const lower = text.toLowerCase();
  for (const topic of GATE_SYLLABUS) {
    if (
      lower.includes(topic.subject.toLowerCase()) ||
      lower.includes(topic.title.toLowerCase())
    ) {
      return { id: topic.id, subject: topic.subject };
    }
    for (const sub of topic.subtopicsList) {
      const cleanSub = sub.toLowerCase().trim();
      if (cleanSub.length >= 5 && lower.includes(cleanSub)) {
        return { id: topic.id, subject: topic.subject };
      }
    }
  }
  return undefined;
}

function classifyClause(clause: string): {
  module: QuickCaptureModule;
  gateTopicId?: string;
} {
  const lower = clause.toLowerCase();

  // Explicit hashtags / prefixes override
  if (/#goal\b|#habit\b|#milestone\b/i.test(lower) || /^(?:goal|habit|target)\s*:/i.test(clause.trim())) {
    return { module: 'goals' };
  }
  if (/#focus\b|#pomodoro\b|#sprint\b/.test(lower)) return { module: 'focus' };
  if (/#gate\b/.test(lower)) {
    const matched = matchGateTopic(clause);
    return { module: 'gate', gateTopicId: matched?.id };
  }
  if (/#opp\b|#hackathon\b|#internship\b/.test(lower)) return { module: 'opportunities' };
  if (/#fitness\b|#workout\b|#gym\b/.test(lower)) return { module: 'fitness' };
  if (/#finance\b|#expense\b|#budget\b/.test(lower)) return { module: 'finance' };
  if (/#chess\b|#pgn\b/.test(lower)) return { module: 'chess' };
  if (/#book\b|#reading\b|#library\b/i.test(lower) || /^(?:book|read|reading)\s*:/i.test(clause.trim())) {
    return { module: 'library' };
  }
  if (
    /#journal\b|#reflect\b|#reflection\b|#diary\b/i.test(lower) ||
    /^(?:journal|reflection|diary|note to self)\s*:/i.test(clause.trim())
  ) {
    return { module: 'journal' };
  }
  if (/#task\b|#academic\b|#study\b/.test(lower)) return { module: 'academics' };

  // Reading Library intent (e.g. "Read 25 pages of Linear Algebra", "Finished Atomic Habits")
  if (
    /\b(read\s+\d+\s*(?:p|pg|pages?)|pages?\s+of|finished\s+reading|started\s+reading|reading\s+book)\b/i.test(
      lower
    ) &&
    !/\b(goal|target|habit)\b/i.test(lower)
  ) {
    return { module: 'library' };
  }

  // Chess activity log intent (e.g. "Played 3 rapid chess games")
  if (
    /\b(chess|rapid game|blitz game|bullet game|otb game|chess\.com|lichess)\b/i.test(lower) &&
    !/\b(goal|target|reach|hit)\b/i.test(lower)
  ) {
    return { module: 'chess' };
  }

  // Focus intent
  if (
    /\b(focus|pomodoro|sprint|deep work|timer)\b/i.test(lower) &&
    !/\b(assignment|homework|lab|submit)\b/i.test(lower)
  ) {
    return { module: 'focus' };
  }

  // GATE intent
  const matchedGate = matchGateTopic(clause);
  if (/\b(gate|pyq|spaced revision|revise|revision|mistake log|error log)\b/i.test(lower) || matchedGate) {
    if (
      /\b(gate|pyq|revise|revision|mistake|graph theory|eigen|dbms|operating system|algorithms|probability|discrete math|toc|compiler)\b/i.test(
        lower
      )
    ) {
      return { module: 'gate', gateTopicId: matchedGate?.id };
    }
  }

  // Opportunities intent
  if (/\b(hackathon|internship|devpost|unstop|register for|apply to|competition|fellowship)\b/i.test(lower)) {
    return { module: 'opportunities' };
  }

  // Fitness & Finance domains (live)
  if (/\b(workout|gym|pushups|pullups|squats|bench press|cardio|jog|5k|run \d|bmi)\b/i.test(lower)) {
    return { module: 'fitness' };
  }
  if (
    /\b(spent|spend|expense|paid|rs\.?|inr|budget|bought|income|received|earned|salary|allowance|freelance)\b/i.test(
      lower
    ) ||
    /[₹$€£]\s*\d/.test(clause)
  ) {
    return { module: 'finance' };
  }

  return { module: 'academics' };
}

function parseFinanceClause(clause: string): {
  amount?: number;
  transactionType: 'expense' | 'income';
  financeCategory: string;
} {
  const lower = clause.toLowerCase();
  const isIncome = /\b(income|received|earned|got paid|salary|allowance|stipend|freelance|gift|refund|cashback)\b/i.test(
    lower
  );
  const transactionType: 'expense' | 'income' = isIncome ? 'income' : 'expense';

  let amount: number | undefined;
  const currencyMatch = clause.match(/(?:₹|rs\.?|inr|\$|€|£)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  const verbAmountMatch = clause.match(
    /\b(?:spent|paid|cost|bought|received|earned|got|for)\s+(?:₹|rs\.?|inr|\$|€|£)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i
  );
  const rawNum = currencyMatch?.[1] || verbAmountMatch?.[1];
  if (rawNum) {
    const val = parseFloat(rawNum.replace(/,/g, ''));
    if (Number.isFinite(val) && val > 0 && val <= 100_000_000) {
      amount = Math.round(val * 100) / 100;
    }
  }

  const financeCategory = inferFinanceCategory(clause, transactionType);
  return { amount, transactionType, financeCategory };
}

export function inferGoalDomain(text: string): GoalDomain {
  const lower = text.toLowerCase();
  if (/\b(gate|pyq|dsa|algorithms|dbms|os|toc|compiler|discrete math|linear algebra|probability)\b/i.test(lower)) {
    return 'gate';
  }
  if (/\b(workout|gym|fitness|run|running|cardio|pushup|weight|steps|exercise)\b/i.test(lower)) {
    return 'fitness';
  }
  if (/\b(budget|spend|spending|save|saving|expense|finance|₹|rs\.?|inr|\$)\b/i.test(lower)) {
    return 'finance';
  }
  if (/\b(focus|pomodoro|deep work|sprint|study hour)\b/i.test(lower)) {
    return 'focus';
  }
  if (/\b(hackathon|internship|competition|fellowship|devpost|unstop)\b/i.test(lower)) {
    return 'opportunities';
  }
  if (/\b(chess|elo|puzzle|opening|tactic)\b/i.test(lower)) {
    return 'chess';
  }
  if (/\b(book|read|reading|chapter|pages)\b/i.test(lower)) {
    return 'reading';
  }
  if (/\b(assignment|course|college|semester|exam|cgpa|lab|project|homework)\b/i.test(lower)) {
    return 'academics';
  }
  return 'personal';
}

function parseGoalClause(clause: string): {
  goalDomain: GoalDomain;
  targetValue?: number;
  goalUnit: string;
} {
  const goalDomain = inferGoalDomain(clause);
  const currencyMatch = clause.match(/(?:₹|rs\.?|inr|\$|€|£)\s*([0-9][0-9,]*)/i);
  if (currencyMatch && goalDomain === 'finance') {
    const val = parseInt(currencyMatch[1].replace(/,/g, ''), 10);
    if (Number.isFinite(val) && val > 0) {
      return { goalDomain, targetValue: val, goalUnit: '₹' };
    }
  }
  const numUnitMatch = clause.match(
    /\b(\d{1,5})\s+(workouts?|sessions?|chapters?|subtopics?|topics?|books?|pages?|tasks?|assignments?|hackathons?|events?|puzzles?|days?|hours?|hrs?|mins?|minutes?)\b/i
  );
  if (numUnitMatch) {
    return {
      goalDomain,
      targetValue: Math.max(1, parseInt(numUnitMatch[1], 10)),
      goalUnit: numUnitMatch[2].toLowerCase(),
    };
  }
  return { goalDomain, targetValue: undefined, goalUnit: 'steps' };
}

function parseChessClause(clause: string): {
  chessGameCount: number;
  chessTimeClass: ChessTimeClass;
} {
  const lower = clause.toLowerCase();
  const countMatch = clause.match(/\b(\d{1,2})\s*(?:rapid|blitz|bullet|daily|classical|otb)?\s*(?:chess\s*)?(?:games?|matches?|rounds?)\b/i);
  const chessGameCount = countMatch
    ? Math.max(1, Math.min(50, parseInt(countMatch[1], 10)))
    : 1;
  const chessTimeClass: ChessTimeClass = /\bbullet\b/i.test(lower)
    ? 'bullet'
    : /\bblitz\b/i.test(lower)
    ? 'blitz'
    : /\bdaily\b/i.test(lower)
    ? 'daily'
    : /\b(classical|otb|tournament)\b/i.test(lower)
    ? 'classical'
    : /\brapid\b/i.test(lower)
    ? 'rapid'
    : 'rapid';
  return { chessGameCount, chessTimeClass };
}

function parseLibraryClause(clause: string): {
  bookTitle: string;
  bookPagesDelta?: number;
} {
  const cleaned = clause
    .replace(/#[a-zA-Z0-9_-]+/g, '')
    .replace(/^(?:book|read|reading)\s*:\s*/i, '')
    .trim();

  const pagesOfMatch = cleaned.match(
    /(?:read|logged|completed|finished)?\s*(\d{1,4})\s*(?:pages?|pgs?|pp\.?|p)\s*(?:of|in|from)?\s*(.+)?/i
  );
  if (pagesOfMatch) {
    const pages = Math.max(1, Math.min(5000, parseInt(pagesOfMatch[1], 10)));
    const rawBook = (pagesOfMatch[2] || '')
      .replace(/\b(today|yesterday|tonight)\b/gi, '')
      .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
      .trim();
    return {
      bookTitle: rawBook ? rawBook.slice(0, 140) : 'Reading Session',
      bookPagesDelta: pages,
    };
  }

  const finishedMatch = cleaned.match(/^(?:finished|completed|started|reading)\s+(?:reading\s+)?(.+)/i);
  const bookTitle = (finishedMatch ? finishedMatch[1] : cleaned)
    .replace(/\b(today|yesterday|tonight)\b/gi, '')
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
    .trim();

  return {
    bookTitle: bookTitle ? bookTitle.slice(0, 140) : 'Untitled Book',
    bookPagesDelta: undefined,
  };
}

function parseJournalClause(clause: string): {
  content: string;
  journalMood?: JournalMood;
} {
  const cleaned = clause
    .replace(/#[a-zA-Z0-9_-]+/g, '')
    .replace(/^(?:journal|reflection|diary|note to self)\s*:\s*/i, '')
    .trim();
  const lower = cleaned.toLowerCase();
  let journalMood: JournalMood | undefined;
  if (/\b(grateful|thankful|blessed|appreciate)\b/i.test(lower)) journalMood = 'grateful';
  else if (/\b(deep work|focused|productive|locked in|flow state)\b/i.test(lower)) journalMood = 'focused';
  else if (/\b(energized|excited|pumped|great|awesome|win)\b/i.test(lower)) journalMood = 'energized';
  else if (/\b(calm|peaceful|relaxed|quiet)\b/i.test(lower)) journalMood = 'calm';
  else if (/\b(tired|exhausted|sleepy|drained)\b/i.test(lower)) journalMood = 'tired';
  else if (/\b(stressed|overwhelmed|anxious|tough)\b/i.test(lower)) journalMood = 'stressed';
  else if (/\b(reflect|thinking|learned|realized)\b/i.test(lower)) journalMood = 'reflective';

  return {
    content: cleaned || clause.trim(),
    journalMood,
  };
}

function cleanClauseTitle(clause: string): string {
  const cleaned = clause
    .replace(/#[a-zA-Z0-9_-]+/g, '')
    .replace(/\b(today|tomorrow|tmrw|tonight)\b/gi, '')
    .replace(/\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/gi, '')
    .replace(/\b(?:for\s+)?\d{1,3}\s*(?:mins?|minutes?|m|hrs?|hours?|h)\b/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
    .trim();

  if (!cleaned) return clause.trim().slice(0, 140);
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).slice(0, 139);
}

/**
 * Deterministic multi-intent parser that runs 100% offline with zero Gemini calls.
 * Supports multi-item lines like:
 * "Finish OS assignment tomorrow 5pm, revise GATE Graph Theory, focus 45m"
 */
export function parseQuickCaptureDeterministic(
  rawInput: string,
  now = new Date()
): QuickCaptureDraftItem[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  const clauses = trimmed
    .split(/\n|;|,(?=\s*[a-zA-Z#])|\s+\band\s+then\s+|\s+\balso\s+/i)
    .map((c) => c.trim())
    .filter((c) => c.length >= 2)
    .slice(0, 8);

  return clauses.map((clause, idx) => {
    const { module, gateTopicId } = classifyClause(clause);
    const { dueDateIso, dueTime } = parseDateAndTime(clause, now);
    const durationMinutes = parseDurationMinutes(clause);
    const finParsed = module === 'finance' ? parseFinanceClause(clause) : null;
    const goalParsed = module === 'goals' ? parseGoalClause(clause) : null;
    const chessParsed = module === 'chess' ? parseChessClause(clause) : null;
    const libParsed = module === 'library' ? parseLibraryClause(clause) : null;
    const journalParsed = module === 'journal' ? parseJournalClause(clause) : null;
    const strippedClause =
      module === 'goals'
        ? clause.replace(/^(?:goal|habit|target)\s*:\s*/i, '').trim()
        : module === 'journal'
        ? journalParsed?.content || clause
        : clause;
    const title =
      module === 'focus' && !cleanClauseTitle(clause).replace(/\b(focus|sprint|pomodoro|timer)\b/gi, '').trim()
        ? `Deep Focus Sprint${durationMinutes ? ` (${durationMinutes}m)` : ''}`
        : module === 'library' && libParsed
        ? libParsed.bookPagesDelta
          ? `Read ${libParsed.bookPagesDelta} pages of ${libParsed.bookTitle}`
          : cleanClauseTitle(strippedClause)
        : module === 'journal' && journalParsed
        ? journalParsed.content.slice(0, 140)
        : cleanClauseTitle(strippedClause);

    const missingFields: string[] = [];
    if (module === 'academics' && !dueDateIso) {
      missingFields.push('Optional due date');
    }
    if (module === 'focus' && !durationMinutes) {
      missingFields.push('Duration defaulted to 25m');
    }
    if (module === 'opportunities' && !dueDateIso) {
      missingFields.push('Target date defaulted (+14d)');
    }
    if (module === 'finance' && !finParsed?.amount) {
      missingFields.push('Enter amount before saving');
    }
    if (module === 'goals' && !dueDateIso) {
      missingFields.push('Optional target date');
    }
    if (module === 'library' && !libParsed?.bookPagesDelta) {
      missingFields.push('Optional page count');
    }

    const confidence: QuickCaptureDraftItem['confidence'] =
      module === 'finance'
        ? finParsed?.amount
          ? 'high'
          : 'low'
        : module === 'chess' || module === 'journal'
        ? 'high'
        : module === 'library'
        ? libParsed?.bookPagesDelta
          ? 'high'
          : 'medium'
        : module === 'goals'
        ? goalParsed?.targetValue || dueDateIso
          ? 'high'
          : 'medium'
        : module === 'focus' && durationMinutes
        ? 'high'
        : module === 'gate' && gateTopicId
        ? 'high'
        : dueDateIso || durationMinutes
        ? 'high'
        : 'medium';

    return {
      id: makeDraftId(idx),
      title,
      module,
      dueDateIso:
        module === 'finance' || module === 'chess' || module === 'journal'
          ? dueDateIso || getTodayIso(now)
          : dueDateIso,
      dueTime,
      durationMinutes: module === 'focus' ? durationMinutes || 25 : durationMinutes,
      gateTopicId,
      amount: finParsed?.amount,
      transactionType: finParsed?.transactionType,
      financeCategory: finParsed?.financeCategory,
      goalDomain: goalParsed?.goalDomain,
      targetValue: goalParsed?.targetValue,
      goalUnit: goalParsed?.goalUnit,
      chessGameCount: chessParsed?.chessGameCount,
      chessTimeClass: chessParsed?.chessTimeClass,
      bookTitle: libParsed?.bookTitle,
      bookPagesDelta: libParsed?.bookPagesDelta,
      journalMood: journalParsed?.journalMood,
      notes: module === 'journal' ? journalParsed?.content || '' : '',
      confidence,
      missingFields,
      source: 'deterministic',
      selected: true,
    };
  });
}

function normalizeTokens(str: string): Set<string> {
  return new Set(
    str
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
}

function similarityRatio(a: string, b: string): number {
  const ta = normalizeTokens(a);
  const tb = normalizeTokens(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let overlap = 0;
  for (const token of ta) {
    if (tb.has(token)) overlap++;
  }
  return overlap / Math.min(ta.size, tb.size);
}

/**
 * Checks parsed Quick Capture items against existing Classroom assignments,
 * Quick Tasks, Registered Events, and today's Focus Sessions to warn on likely duplicates.
 */
export function attachDuplicateWarnings(
  items: QuickCaptureDraftItem[],
  context: {
    assignments: Assignment[];
    quickTasks: QuickAcademicTask[];
    registeredEvents: RegisteredEvent[];
    focusSessions: FocusSessionRecord[];
    transactions?: FinanceTransaction[];
    goals?: GoalRecord[];
  }
): QuickCaptureDraftItem[] {
  const todayKey = getTodayIso();

  return items.map((item) => {
    let warning: string | undefined;

    if (item.module === 'academics') {
      const existingAssign = context.assignments.find(
        (a) => similarityRatio(a.title, item.title) >= 0.72
      );
      if (existingAssign) {
        warning = `Similar Classroom assignment already exists: "${existingAssign.title}"`;
      } else {
        const existingTask = context.quickTasks.find(
          (t) => !t.completed && similarityRatio(t.title, item.title) >= 0.75
        );
        if (existingTask) {
          warning = `Similar Quick Task already saved: "${existingTask.title}"`;
        }
      }
    } else if (item.module === 'opportunities') {
      const existingReg = context.registeredEvents.find(
        (ev) => similarityRatio(ev.title, item.title) >= 0.72
      );
      if (existingReg) {
        warning = `Already pinned in Registered Countdowns: "${existingReg.title}"`;
      }
    } else if (item.module === 'focus') {
      const todayMatch = context.focusSessions.find(
        (s) => s.dateKey === todayKey && similarityRatio(s.targetLabel, item.title) >= 0.8
      );
      if (todayMatch) {
        warning = `You already logged a focus session for "${todayMatch.targetLabel}" today.`;
      }
    } else if (item.module === 'finance' && item.amount && context.transactions) {
      const txDate = item.dueDateIso || todayKey;
      const existingTx = context.transactions.find(
        (t) =>
          t.dateIso === txDate &&
          Math.abs(t.amount - item.amount!) < 0.01 &&
          t.type === (item.transactionType || 'expense')
      );
      if (existingTx) {
        warning = `Matching ${existingTx.type} (${existingTx.category}, ${existingTx.amount}) already logged on ${txDate}.`;
      }
    } else if (item.module === 'goals' && context.goals) {
      const existingGoal = context.goals.find(
        (g) => g.status !== 'archived' && similarityRatio(g.title, item.title) >= 0.75
      );
      if (existingGoal) {
        warning = `Similar goal already exists: "${existingGoal.title}"`;
      }
    }

    return {
      ...item,
      duplicateWarning: warning,
    };
  });
}

/**
 * Converts a confirmed Fitness Quick Capture draft into a structured WorkoutRecord
 * using deterministic regex parsing for distance (km/mi), reps, and duration.
 */
export function buildWorkoutFromQuickCapture(item: QuickCaptureDraftItem): WorkoutRecord {
  const raw = `${item.title} ${item.notes || ''}`.trim();
  const lower = raw.toLowerCase();
  const distMatch = raw.match(/\b(\d+(?:\.\d+)?)\s*(km|mi|miles|k)\b/i);
  const repsMatch = raw.match(/\b(\d{1,3})\s*(?:reps?|pushups|pullups|squats|situps)\b/i);
  const isCardio =
    Boolean(distMatch) || /\b(run|running|jog|walk|cycling|cycle|cardio|swim|5k|10k)\b/i.test(lower);
  const isBodyweight =
    !isCardio &&
    (Boolean(repsMatch) ||
      /\b(pushup|pullup|plank|core|stretch|mobility|yoga|bodyweight|burpee)\b/i.test(lower));

  const primaryFormat: WorkoutRecord['primaryFormat'] = isCardio
    ? 'cardio'
    : isBodyweight
    ? 'bodyweight'
    : 'strength';

  const durationMinutes = item.durationMinutes || (isCardio ? 30 : isBodyweight ? 20 : 40);
  const distanceVal = distMatch
    ? parseFloat(distMatch[1])
    : /\b5k\b/i.test(lower)
    ? 5
    : /\b10k\b/i.test(lower)
    ? 10
    : undefined;
  const distanceUnit =
    distMatch && /^mi/i.test(distMatch[2]) ? ('mi' as const) : ('km' as const);

  return {
    id: `wk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    dateIso: item.dueDateIso || getTodayIso(),
    title: item.title.trim().slice(0, 140) || 'Quick Workout',
    primaryFormat,
    durationMinutes,
    notes: item.notes?.trim() || 'Logged via Universal Quick Capture',
    createdAtIso: new Date().toISOString(),
    exercises: [
      primaryFormat === 'cardio'
        ? {
            id: `ex_${Date.now()}_0`,
            name: item.title.trim().slice(0, 80) || 'Cardio Session',
            format: 'cardio',
            muscleGroup: 'cardio',
            distance: distanceVal,
            distanceUnit,
            durationMinutes,
            intensity: 'moderate',
          }
        : primaryFormat === 'bodyweight'
        ? {
            id: `ex_${Date.now()}_0`,
            name: item.title.trim().slice(0, 80) || 'Bodyweight Session',
            format: 'bodyweight',
            muscleGroup: /\b(plank|core)\b/i.test(lower)
              ? 'core'
              : /\b(stretch|mobility|yoga)\b/i.test(lower)
              ? 'mobility'
              : 'full_body',
            setCount: 1,
            reps: repsMatch ? parseInt(repsMatch[1], 10) : undefined,
          }
        : {
            id: `ex_${Date.now()}_0`,
            name: item.title.trim().slice(0, 80) || 'Strength Training',
            format: 'strength',
            muscleGroup: 'full_body',
            sets: [{ reps: repsMatch ? parseInt(repsMatch[1], 10) : 10, weight: 0, unit: 'kg' }],
          },
    ],
  };
}

/**
 * Converts a confirmed Finance Quick Capture draft into a FinanceTransaction.
 * Returns null if no valid positive amount was provided.
 */
export function buildTransactionFromQuickCapture(
  item: QuickCaptureDraftItem
): FinanceTransaction | null {
  const parsed = parseFinanceClause(`${item.title} ${item.notes || ''}`);
  const amount =
    typeof item.amount === 'number' && Number.isFinite(item.amount) && item.amount > 0
      ? Math.round(item.amount * 100) / 100
      : parsed.amount;
  if (!amount || amount <= 0) return null;

  const type = item.transactionType || parsed.transactionType;
  const category = normalizeCategoryForType(
    item.financeCategory || parsed.financeCategory,
    type
  );
  const paymentMethod = normalizePaymentMethod(`${item.title} ${item.notes || ''}`);

  const cleanDesc = item.title
    .replace(/\b(?:spent|paid|received|earned)\b/gi, '')
    .replace(/(?:₹|rs\.?|inr|\$|€|£)\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?/gi, '')
    .replace(/\b(?:on|for|via|by)\b\s*$/i, '')
    .replace(/^\s*(?:on|for)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    amount,
    type,
    category,
    dateIso: item.dueDateIso || getTodayIso(),
    description: (cleanDesc || item.title).slice(0, 180),
    paymentMethod,
    isRecurring: /\b(monthly|recurring|subscription|rent|every month)\b/i.test(
      `${item.title} ${item.notes || ''}`
    ),
    createdAtIso: new Date().toISOString(),
  };
}

/**
 * Converts a confirmed Goal Quick Capture draft into a GoalRecord,
 * automatically wiring deterministic auto-link metrics when clearly matched.
 */
export function buildGoalFromQuickCapture(item: QuickCaptureDraftItem): GoalRecord {
  const combined = `${item.title} ${item.notes || ''}`.trim();
  const lower = combined.toLowerCase();
  const parsed = parseGoalClause(combined);
  const domain = (item.goalDomain as GoalDomain) || parsed.goalDomain;
  const targetValue = Math.max(1, Number(item.targetValue || parsed.targetValue || 1));
  const unit = (item.goalUnit || parsed.goalUnit || 'steps').slice(0, 32);

  let autoMetric: GoalAutoLinkMetric | undefined;
  let cadence: GoalCadence = item.dueDateIso ? 'deadline' : 'ongoing';

  if (domain === 'fitness' && /\b(week|weekly|per week)\b/i.test(lower)) {
    autoMetric = 'workouts_weekly';
    cadence = 'weekly';
  } else if (domain === 'fitness' && /\b(month|monthly)\b/i.test(lower)) {
    autoMetric = 'workouts_monthly';
    cadence = 'monthly';
  } else if (domain === 'focus' && /\b(min|minute)\b/i.test(lower)) {
    autoMetric = 'focus_minutes_weekly';
    cadence = 'weekly';
  } else if (domain === 'focus' && /\b(month|monthly)\b/i.test(lower)) {
    autoMetric = 'focus_sessions_monthly';
    cadence = 'monthly';
  } else if (domain === 'focus') {
    autoMetric = 'focus_sessions_weekly';
    cadence = 'weekly';
  } else if (domain === 'gate' && /\bsubtopic/i.test(lower)) {
    autoMetric = 'gate_subtopics_completed';
  } else if (domain === 'gate' && /\bchapter/i.test(lower)) {
    autoMetric = 'gate_chapters_completed';
  } else if (domain === 'finance' && /\b(under|cap|limit|budget)\b/i.test(lower)) {
    autoMetric = 'finance_monthly_spend_cap';
    cadence = 'monthly';
  } else if (domain === 'chess' && /\b(rating|elo|rapid)\b/i.test(lower) && targetValue >= 400) {
    autoMetric = 'chess_rapid_rating';
    cadence = 'ongoing';
  } else if (domain === 'chess' && /\b(game|games|match|week)\b/i.test(lower)) {
    autoMetric = 'chess_games_played';
    cadence = 'weekly';
  } else if (domain === 'reading' && /\b(page|pages)\b/i.test(lower)) {
    autoMetric = 'pages_read';
  } else if (domain === 'reading' && /\b(book|books|read)\b/i.test(lower)) {
    autoMetric = 'books_completed';
    if (/\b(month|monthly)\b/i.test(lower)) cadence = 'monthly';
  }

  const nowIso = new Date().toISOString();
  return {
    id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: item.title.trim().slice(0, 160) || 'New Goal',
    domain,
    status: 'active',
    cadence,
    trackingMode: autoMetric ? 'auto_linked' : targetValue > 1 ? 'manual_count' : 'milestones',
    autoMetric,
    targetValue,
    currentValue: 0,
    unit,
    targetDateIso: item.dueDateIso,
    milestones: [],
    notes: item.notes?.trim() || 'Created via Universal Quick Capture',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

/**
 * Converts a confirmed Chess Quick Capture draft (e.g. "Played 3 rapid chess games")
 * into a structured ChessGameRecord with source: 'quick_log'.
 */
export function buildChessLogFromQuickCapture(
  item: QuickCaptureDraftItem,
  username?: string
): ChessGameRecord {
  const combined = `${item.title} ${item.notes || ''}`;
  const parsed = parseChessClause(combined);
  const lower = combined.toLowerCase();
  const gameCount = Math.max(1, Math.min(50, Math.round(item.chessGameCount || parsed.chessGameCount)));
  const timeClass: ChessTimeClass = item.chessTimeClass || parsed.chessTimeClass;
  const result = /\b(won|win|wins)\b/i.test(lower)
    ? 'win'
    : /\b(lost|loss|losses)\b/i.test(lower)
    ? 'loss'
    : 'draw';
  const dateIso = item.dueDateIso || getTodayIso();
  const nowIso = new Date().toISOString();

  return {
    id: `qchess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    source: 'quick_log',
    playedAtIso: `${dateIso}T${nowIso.slice(11, 19)}.000Z`,
    dateIso,
    timeClass,
    rated: false,
    userColor: 'white',
    whitePlayer: username || 'You',
    blackPlayer: `${gameCount} ${timeClass} session${gameCount === 1 ? '' : 's'}`,
    result,
    openingName: item.title.trim().slice(0, 100) || `Played ${gameCount} ${timeClass} chess games`,
    pgn: '',
    moveCount: 0,
    gameCount,
    notes: item.notes?.trim() || 'Logged via Universal Quick Capture (no PGN attached)',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

/**
 * Applies a confirmed Reading Library Quick Capture item (e.g. "Read 25 pages of Linear Algebra")
 * by advancing an existing matching book or creating a new Currently Reading book.
 * Returns both the updated book and the previous snapshot (if any) for clean Undo rollback.
 */
export function applyReadingQuickCapture(
  item: QuickCaptureDraftItem,
  existingBooks: BookRecord[]
): { book: BookRecord; previousBook: BookRecord | null } {
  const parsed = parseLibraryClause(`${item.title} ${item.notes || ''}`);
  const targetTitle =
    (item.bookTitle || parsed.bookTitle || item.title).trim().slice(0, 180) || 'Untitled Book';
  const pagesDelta =
    typeof item.bookPagesDelta === 'number' &&
    Number.isFinite(item.bookPagesDelta) &&
    item.bookPagesDelta > 0
      ? Math.round(item.bookPagesDelta)
      : parsed.bookPagesDelta || 0;
  const isFinished = /\b(finished|completed)\b/i.test(item.title) && pagesDelta === 0;
  const todayIso = item.dueDateIso || getTodayIso();
  const nowIso = new Date().toISOString();

  const lowerTarget = targetTitle.toLowerCase();
  const matched = existingBooks.find((b) => {
    const bt = b.title.toLowerCase();
    return (
      bt === lowerTarget ||
      bt.includes(lowerTarget) ||
      lowerTarget.includes(bt) ||
      similarityRatio(b.title, targetTitle) >= 0.6
    );
  });

  if (matched) {
    const nextCurrentPage = isFinished
      ? matched.totalPages
      : Math.min(matched.totalPages, matched.currentPage + pagesDelta);
    const nextStatus: BookRecord['status'] =
      isFinished || nextCurrentPage >= matched.totalPages ? 'completed' : 'reading';
    const updated: BookRecord = {
      ...matched,
      currentPage: nextCurrentPage,
      status: nextStatus,
      startedDateIso: matched.startedDateIso || todayIso,
      completedDateIso:
        nextStatus === 'completed' ? matched.completedDateIso || todayIso : matched.completedDateIso,
      notes: item.notes?.trim()
        ? [matched.notes, item.notes.trim()].filter(Boolean).join('\n').slice(0, 4000)
        : matched.notes,
      updatedAtIso: nowIso,
    };
    return { book: updated, previousBook: matched };
  }

  const totalPages = Math.max(pagesDelta > 0 ? pagesDelta : 250, 250);
  const currentPage = isFinished ? totalPages : Math.min(totalPages, pagesDelta);
  const status: BookRecord['status'] = isFinished
    ? 'completed'
    : pagesDelta > 0
    ? 'reading'
    : 'want_to_read';

  const created: BookRecord = {
    id: `book_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: targetTitle,
    author: 'Unknown Author',
    totalPages,
    currentPage,
    status,
    startedDateIso: status === 'reading' || status === 'completed' ? todayIso : undefined,
    completedDateIso: status === 'completed' ? todayIso : undefined,
    notes: item.notes?.trim() || 'Added via Universal Quick Capture',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
  return { book: created, previousBook: null };
}

/**
 * Converts a confirmed Private Journal Quick Capture draft into a JournalEntryRecord.
 */
export function buildJournalEntryFromQuickCapture(item: QuickCaptureDraftItem): JournalEntryRecord {
  const parsed = parseJournalClause(item.notes?.trim() || item.title);
  const dateIso = item.dueDateIso || getTodayIso();
  const nowIso = new Date().toISOString();
  const content = (item.notes?.trim() || parsed.content || item.title).slice(0, 20000);
  const rawTitle = item.title
    .replace(/^(?:journal|reflection|diary|note to self)\s*:\s*/i, '')
    .trim()
    .slice(0, 80);

  return {
    id: `jrnl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    dateIso,
    title: rawTitle.length < content.length ? `${rawTitle}…` : rawTitle,
    content,
    mood: item.journalMood || parsed.journalMood,
    tags: ['quick-capture'],
    wordCount: countJournalWords({ content }),
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}



