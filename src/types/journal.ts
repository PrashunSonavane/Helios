export type JournalMood =
  | 'calm'
  | 'focused'
  | 'energized'
  | 'grateful'
  | 'reflective'
  | 'tired'
  | 'stressed';

export interface JournalMoodMeta {
  id: JournalMood;
  label: string;
}

export const JOURNAL_MOODS: readonly JournalMoodMeta[] = [
  { id: 'calm', label: 'Calm' },
  { id: 'focused', label: 'Focused' },
  { id: 'energized', label: 'Energized' },
  { id: 'grateful', label: 'Grateful' },
  { id: 'reflective', label: 'Reflective' },
  { id: 'tired', label: 'Tired' },
  { id: 'stressed', label: 'Stressed' },
] as const;

export const JOURNAL_MOOD_LABELS: Record<JournalMood, string> = {
  calm: 'Calm',
  focused: 'Focused',
  energized: 'Energized',
  grateful: 'Grateful',
  reflective: 'Reflective',
  tired: 'Tired',
  stressed: 'Stressed',
};

export interface JournalEntryRecord {
  id: string;
  dateIso: string; // YYYY-MM-DD
  title: string;
  content: string;
  mood?: JournalMood;
  highlight?: string;
  gratitude?: string;
  challenge?: string;
  tags: string[];
  wordCount: number;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface JournalReflectionResponse {
  summary: string;
  themes: string[];
  notedWins: string[];
  reflectionPrompts: string[];
  disclaimer: string;
  entryCount: number;
  generatedAtIso: string;
}
