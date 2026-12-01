export type FocusTargetKind = 'untethered' | 'assignment' | 'gate' | 'custom';

export interface FocusTarget {
  kind: FocusTargetKind;
  id?: string;
  label: string;
  courseOrTrack?: string;
}

export interface ActiveTimerSnapshot {
  status: 'idle' | 'running' | 'paused' | 'completed';
  durationMinutes: number;
  startedAtMs: number | null;
  endTimeMs: number | null;
  pausedRemainingMs: number;
  target: FocusTarget;
  sessionId: string | null;
}

export interface FocusSessionRecord {
  id: string;
  startedAtIso: string;
  completedAtIso: string;
  durationMinutes: number;
  targetKind: FocusTargetKind;
  targetId?: string;
  targetLabel: string;
  dateKey: string; // YYYY-MM-DD local date
}

export interface FocusPlaylistLink {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  isCustom?: boolean;
}

export interface QuickAcademicTask {
  id: string;
  title: string;
  courseName: string;
  dueDateIso: string | null;
  hasDueTime: boolean;
  notes?: string;
  completed: boolean;
  createdAtIso: string;
}

export type QuickCaptureModule =
  | 'academics'
  | 'gate'
  | 'opportunities'
  | 'focus'
  | 'fitness'
  | 'finance'
  | 'goals'
  | 'chess'
  | 'library'
  | 'journal';

export interface QuickCaptureDraftItem {
  id: string;
  title: string;
  module: QuickCaptureModule;
  dueDateIso?: string; // YYYY-MM-DD
  dueTime?: string; // HH:mm
  durationMinutes?: number;
  notes?: string;
  gateTopicId?: string;
  amount?: number;
  transactionType?: 'expense' | 'income';
  financeCategory?: string;
  goalDomain?: string;
  targetValue?: number;
  goalUnit?: string;
  chessGameCount?: number;
  chessTimeClass?: 'rapid' | 'blitz' | 'bullet' | 'daily' | 'classical' | 'other';
  bookTitle?: string;
  bookPagesDelta?: number;
  journalMood?: 'calm' | 'focused' | 'energized' | 'grateful' | 'reflective' | 'tired' | 'stressed';
  confidence: 'high' | 'medium' | 'low';
  missingFields: string[];
  source: 'ai' | 'deterministic';
  duplicateWarning?: string;
  selected: boolean;
}

export interface StudySlotOption {
  dateIso: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  label: string;
  conflictFree: boolean;
}

export interface StudyBlockProposal {
  sourceId: string;
  sourceKind: 'assignment' | 'gate' | 'briefing';
  title: string;
  subtitle: string;
  recommendedMinutes: number;
  calendarAware: boolean;
  suggestedSlot: StudySlotOption;
  alternateSlots: StudySlotOption[];
  target: FocusTarget;
}
