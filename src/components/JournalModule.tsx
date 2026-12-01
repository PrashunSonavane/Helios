import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  Feather,
  Loader2,
  Lock,
  PauseCircle,
  PenLine,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { getTodayIso } from '../data/gateSyllabus';
import { fetchJournalReflection, sanitizeAiErrorMessage } from '../lib/aiClient';
import { countJournalWords } from '../lib/journalStore';
import {
  JOURNAL_MOODS,
  JOURNAL_MOOD_LABELS,
  type JournalEntryRecord,
  type JournalMood,
  type JournalReflectionResponse,
} from '../types/journal';

interface JournalModuleProps {
  entries: JournalEntryRecord[];
  isPaused: boolean;
  isAiAllowed: boolean;
  isCloudSignedIn: boolean;
  onSaveEntry: (entry: JournalEntryRecord) => Promise<void> | void;
  onDeleteEntry: (entryId: string) => void;
  onEnableAiAccess: () => void;
  onOpenControls: () => void;
}

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function makeNewEntry(dateIso: string): JournalEntryRecord {
  const nowIso = new Date().toISOString();
  return {
    id: `jrnl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    dateIso,
    title: '',
    content: '',
    tags: [],
    wordCount: 0,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

function formatReadableDate(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3) return dateIso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((segment, idx) => {
    if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    if (segment.startsWith('*') && segment.endsWith('*') && segment.length > 2) {
      return (
        <em key={idx} className="italic">
          {segment.slice(1, -1)}
        </em>
      );
    }
    if (segment.startsWith('`') && segment.endsWith('`') && segment.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[12px]"
        >
          {segment.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{segment}</span>;
  });
}

function SafeMarkdownPreview({ content }: { content: string }) {
  const lines = content.split('\n');
  if (!content.trim()) {
    return (
      <p className="text-sm text-slate-400 italic py-4">
        Nothing written yet. Switch back to Write mode to start your entry.
      </p>
    );
  }
  return (
    <div className="space-y-2.5 text-sm leading-7 text-slate-700 dark:text-slate-200 min-h-[240px]">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-2" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={idx} className="font-display text-sm font-semibold text-slate-900 dark:text-white pt-2">
              {renderInlineMarkdown(trimmed.slice(4))}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={idx} className="font-display text-base font-semibold text-slate-900 dark:text-white pt-2">
              {renderInlineMarkdown(trimmed.slice(3))}
            </h3>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h2 key={idx} className="font-display text-lg font-semibold text-slate-900 dark:text-white pt-2">
              {renderInlineMarkdown(trimmed.slice(2))}
            </h2>
          );
        }
        if (trimmed.startsWith('> ')) {
          return (
            <blockquote
              key={idx}
              className="pl-3.5 border-l-2 border-slate-300 dark:border-sky-400/40 italic text-slate-600 dark:text-slate-300"
            >
              {renderInlineMarkdown(trimmed.slice(2))}
            </blockquote>
          );
        }
        if (/^[-*]\s+/.test(trimmed)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <span className="text-sky-500 mt-1.5 text-xs">•</span>
              <span>{renderInlineMarkdown(trimmed.replace(/^[-*]\s+/, ''))}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

export function JournalModule({
  entries,
  isPaused,
  isAiAllowed,
  isCloudSignedIn,
  onSaveEntry,
  onDeleteEntry,
  onEnableAiAccess,
  onOpenControls,
}: JournalModuleProps) {
  const todayIso = getTodayIso();
  const [selectedId, setSelectedId] = useState<string | null>(() => entries[0]?.id || null);
  const [draft, setDraft] = useState<JournalEntryRecord>(
    () => entries[0] || makeNewEntry(todayIso)
  );
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write');
  const [showPrompts, setShowPrompts] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTagFilter, setActiveTagFilter] = useState<string>('all');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Calendar view month
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  // Opt-in AI reflection panel state
  const [showReflectPanel, setShowReflectPanel] = useState(false);
  const [reflectSelectedIds, setReflectSelectedIds] = useState<Set<string>>(() => new Set());
  const [reflection, setReflection] = useState<JournalReflectionResponse | null>(null);
  const [isReflecting, setIsReflecting] = useState(false);
  const [reflectError, setReflectError] = useState<string | null>(null);

  const autosaveTimerRef = useRef<number | null>(null);
  const isDirtyRef = useRef(false);
  const lastDraftRef = useRef<JournalEntryRecord>(draft);
  lastDraftRef.current = draft;

  // Keep draft synced if an entry was added via Quick Capture while empty
  useEffect(() => {
    if (!selectedId && entries.length > 0 && !isDirtyRef.current && !draft.content.trim()) {
      setSelectedId(entries[0].id);
      setDraft(entries[0]);
    }
  }, [entries, selectedId, draft.content]);

  // Flush pending autosave on unmount
  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      if (isDirtyRef.current) {
        const d = lastDraftRef.current;
        if (d.title.trim() || d.content.trim() || d.highlight?.trim() || d.gratitude?.trim() || d.challenge?.trim()) {
          void onSaveEntry(d);
        }
      }
    };
  }, [onSaveEntry]);

  const scheduleAutosave = (nextDraft: JournalEntryRecord) => {
    const hasContent = Boolean(
      nextDraft.title.trim() ||
        nextDraft.content.trim() ||
        nextDraft.highlight?.trim() ||
        nextDraft.gratitude?.trim() ||
        nextDraft.challenge?.trim() ||
        nextDraft.mood ||
        nextDraft.tags.length > 0
    );
    if (!hasContent) {
      setSaveState('idle');
      isDirtyRef.current = false;
      return;
    }

    isDirtyRef.current = true;
    setSaveState('saving');
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(async () => {
      const toPersist: JournalEntryRecord = {
        ...nextDraft,
        wordCount: countJournalWords(nextDraft),
        updatedAtIso: new Date().toISOString(),
      };
      await onSaveEntry(toPersist);
      setSelectedId(toPersist.id);
      isDirtyRef.current = false;
      setSaveState('saved');
    }, 650);
  };

  const patchDraft = (patch: Partial<JournalEntryRecord>) => {
    setConfirmDelete(false);
    setDraft((prev) => {
      const next: JournalEntryRecord = {
        ...prev,
        ...patch,
        updatedAtIso: new Date().toISOString(),
      };
      next.wordCount = countJournalWords(next);
      scheduleAutosave(next);
      return next;
    });
  };

  const flushAndSwitch = (target: JournalEntryRecord) => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (isDirtyRef.current) {
      void onSaveEntry(lastDraftRef.current);
      isDirtyRef.current = false;
    }
    setSelectedId(target.id);
    setDraft(target);
    setConfirmDelete(false);
    setSaveState('idle');
    setShowPrompts(Boolean(target.highlight || target.gratitude || target.challenge));
  };

  const handleCreateNew = (dateIso = todayIso) => {
    const fresh = makeNewEntry(dateIso);
    flushAndSwitch(fresh);
    setSelectedId(null);
    setEditorMode('write');
  };

  const handleSelectDateFromCalendar = (dateIso: string) => {
    const existing = entries.find((e) => e.dateIso === dateIso);
    if (existing) {
      flushAndSwitch(existing);
    } else {
      handleCreateNew(dateIso);
    }
  };

  const handleAddTag = () => {
    const cleaned = tagInput.trim().toLowerCase().replace(/^#+/, '').slice(0, 32);
    if (!cleaned) return;
    if (!draft.tags.includes(cleaned) && draft.tags.length < 12) {
      patchDraft({ tags: [...draft.tags, cleaned] });
    }
    setTagInput('');
  };

  const handleRemoveTag = (tag: string) => {
    patchDraft({ tags: draft.tags.filter((t) => t !== tag) });
  };

  const handleDeleteCurrent = () => {
    const idToDelete = draft.id;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    isDirtyRef.current = false;
    onDeleteEntry(idToDelete);
    const remaining = entries.filter((e) => e.id !== idToDelete);
    if (remaining.length > 0) {
      setSelectedId(remaining[0].id);
      setDraft(remaining[0]);
    } else {
      const fresh = makeNewEntry(todayIso);
      setSelectedId(null);
      setDraft(fresh);
    }
    setConfirmDelete(false);
    setSaveState('idle');
  };

  // Calendar grid computation
  const entryDatesMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) {
      map.set(e.dateIso, (map.get(e.dateIso) || 0) + 1);
    }
    return map;
  }, [entries]);

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateIso?: string }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null });
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ day, dateIso: iso });
    }
    return cells;
  }, [calendarMonth]);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of entries) {
      for (const t of e.tags) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([tag]) => tag);
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (activeTagFilter !== 'all' && !e.tags.includes(activeTagFilter)) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        e.dateIso.includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [entries, searchQuery, activeTagFilter]);

  const toggleReflectEntry = (id: string) => {
    setReflectSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < 5) {
        next.add(id);
      }
      return next;
    });
  };

  const handleRunReflection = async () => {
    if (!isAiAllowed) return;
    const chosen =
      reflectSelectedIds.size > 0
        ? entries.filter((e) => reflectSelectedIds.has(e.id))
        : draft.content.trim() || draft.highlight?.trim() || draft.gratitude?.trim()
        ? [draft]
        : [];
    if (chosen.length === 0) {
      setReflectError('Write or select at least one entry first.');
      return;
    }

    setIsReflecting(true);
    setReflectError(null);
    try {
      const res = await fetchJournalReflection(chosen, true);
      setReflection(res);
    } catch (err) {
      setReflectError(
        sanitizeAiErrorMessage(err instanceof Error ? err.message : 'Reflection unavailable')
      );
    } finally {
      setIsReflecting(false);
    }
  };

  const isExistingEntry = entries.some((e) => e.id === draft.id);

  return (
    <div className="space-y-5">
      {/* Calm Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-sky-600 dark:text-sky-400">
            Private Space · Owner-Only
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Private Journal
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Distraction-free daily writing with automatic saving.{' '}
            <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
              <Lock className="w-3 h-3 inline" />
              {isAiAllowed
                ? 'Opt-in AI reflection enabled (manual trigger only)'
                : 'AI access is OFF by default'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowReflectPanel((v) => !v);
              if (!showReflectPanel && isExistingEntry && reflectSelectedIds.size === 0) {
                setReflectSelectedIds(new Set([draft.id]));
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-sky-500/10 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-500" />
            <span>Opt-In Reflection</span>
          </button>
          <button
            type="button"
            onClick={onOpenControls}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-sky-500/10 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Privacy Controls</span>
          </button>
          <button
            type="button"
            onClick={() => handleCreateNew(todayIso)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Entry</span>
          </button>
        </div>
      </div>

      {/* Paused Banner */}
      {isPaused && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#10192B] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2">
            <PauseCircle className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Private Journal is paused — you can still write freely anytime without streaks or
              reminders.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenControls}
            className="font-medium text-sky-600 dark:text-sky-400 hover:underline"
          >
            Resume in AI &amp; Priorities
          </button>
        </div>
      )}

      {/* Opt-In AI Reflection Drawer (Strictly Non-Diagnostic & Explicit Consent) */}
      {showReflectPanel && (
        <div className="rounded-2xl border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Opt-In AI Journal Reflection
                </h2>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Entries are never sent automatically to Daily Briefings or Weekly Reviews. Only the
                specific entries you select here are summarized, strictly without medical or
                psychological diagnosis.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowReflectPanel(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
            >
              Close
            </button>
          </div>

          {!isAiAllowed ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B111E] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 mt-0.5 shrink-0" />
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                  <p className="font-medium text-slate-900 dark:text-white">
                    Journal AI access is currently OFF
                  </p>
                  <p>
                    Enable explicit Journal AI access to summarize selected entries or generate
                    open-ended journaling prompts on demand.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onEnableAiAccess}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 whitespace-nowrap"
              >
                Enable Opt-In AI Reflection
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Select up to 5 entries to reflect on ({reflectSelectedIds.size} selected):
                </p>
                {entries.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Write an entry below first, then click Reflect.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                    {entries.slice(0, 12).map((entry) => {
                      const checked = reflectSelectedIds.has(entry.id);
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={() => toggleReflectEntry(entry.id)}
                          className={`flex items-start gap-2 p-2.5 rounded-lg border text-left transition-colors ${
                            checked
                              ? 'border-sky-500 bg-sky-500/10'
                              : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-sky-600 border-sky-600 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {checked && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                              {entry.title || formatReadableDate(entry.dateIso)}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {entry.dateIso} · {entry.wordCount}w
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={isReflecting}
                  onClick={() => void handleRunReflection()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 disabled:opacity-50"
                >
                  {isReflecting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isReflecting ? 'Generating Reflection...' : 'Reflect on Selected'}
                  </span>
                </button>
                {reflectError && (
                  <span className="text-xs text-amber-700 dark:text-amber-300">{reflectError}</span>
                )}
              </div>

              {reflection && (
                <div className="rounded-xl border border-slate-200 dark:border-sky-400/20 bg-slate-50/70 dark:bg-[#0B111E] p-4 space-y-3 text-xs">
                  <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                    {reflection.summary}
                  </p>

                  {reflection.themes.length > 0 && (
                    <div>
                      <p className="font-mono uppercase tracking-wider text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                        Themes You Wrote About
                      </p>
                      <p className="text-slate-700 dark:text-slate-300">
                        {reflection.themes.join(' · ')}
                      </p>
                    </div>
                  )}

                  {reflection.notedWins.length > 0 && (
                    <div>
                      <p className="font-mono uppercase tracking-wider text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                        Moments &amp; Wins Noted
                      </p>
                      <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                        {reflection.notedWins.map((win, idx) => (
                          <li key={idx}>• {win}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {reflection.reflectionPrompts.length > 0 && (
                    <div>
                      <p className="font-mono uppercase tracking-wider text-[10px] text-slate-500 dark:text-slate-400 mb-1">
                        Optional Prompts for Next Time
                      </p>
                      <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                        {reflection.reflectionPrompts.map((prompt, idx) => (
                          <li key={idx}>— {prompt}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    {reflection.disclaimer}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Split Workspace: Calendar + Entry Index (Left) | Distraction-Free Canvas (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Navigation Rail */}
        <aside className="lg:col-span-4 space-y-4">
          {/* Month Calendar Navigator */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {calendarMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                    )
                  }
                  aria-label="Previous month"
                  className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                  className="px-2 py-0.5 text-[11px] font-mono text-slate-500 hover:text-sky-600 dark:hover:text-sky-400"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                    )
                  }
                  aria-label="Next month"
                  className="p-1 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAY_HEADERS.map((wd) => (
                <div
                  key={wd}
                  className="text-[10px] font-mono uppercase text-slate-400 py-1"
                >
                  {wd}
                </div>
              ))}
              {calendarCells.map((cell, idx) => {
                if (!cell.day || !cell.dateIso) {
                  return <div key={`empty_${idx}`} className="h-8" />;
                }
                const hasEntry = entryDatesMap.has(cell.dateIso);
                const isSelected = draft.dateIso === cell.dateIso;
                const isToday = cell.dateIso === todayIso;
                return (
                  <button
                    key={cell.dateIso}
                    type="button"
                    onClick={() => handleSelectDateFromCalendar(cell.dateIso!)}
                    className={`h-8 rounded-lg text-xs font-mono tabular-nums relative flex flex-col items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 font-semibold'
                        : isToday
                        ? 'border border-sky-500/50 text-sky-700 dark:text-sky-300 font-semibold hover:bg-sky-500/10'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <span>{cell.day}</span>
                    {hasEntry && (
                      <span
                        className={`w-1 h-1 rounded-full absolute bottom-1 ${
                          isSelected ? 'bg-white dark:bg-slate-950' : 'bg-sky-500 dark:bg-sky-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search, Tag Filter & Chronological Entry List */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search entries or tags..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B111E] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />
            </div>

            {allTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTagFilter('all')}
                  className={`text-[11px] px-2 py-0.5 rounded transition-colors ${
                    activeTagFilter === 'all'
                      ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 font-medium'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  All
                </button>
                {allTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTagFilter(activeTagFilter === tag ? 'all' : tag)}
                    className={`text-[11px] font-mono px-2 py-0.5 rounded transition-colors ${
                      activeTagFilter === tag
                        ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 font-medium'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                    }`}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[380px] overflow-y-auto -mx-1 px-1">
              {filteredEntries.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                  <Feather className="w-4 h-4 mx-auto text-slate-400" />
                  <p>{entries.length === 0 ? 'Your first entry starts on the right.' : 'No matching entries.'}</p>
                </div>
              ) : (
                filteredEntries.map((entry) => {
                  const active = entry.id === draft.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => flushAndSwitch(entry)}
                      className={`w-full text-left py-2.5 px-2.5 rounded-lg transition-colors my-0.5 ${
                        active
                          ? 'bg-sky-500/10 dark:bg-sky-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {entry.dateIso}
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {entry.mood ? `${JOURNAL_MOOD_LABELS[entry.mood]} · ` : ''}
                          {entry.wordCount}w
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                        {entry.title || 'Untitled Reflection'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                        {entry.content || entry.highlight || entry.gratitude || 'Empty draft'}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* Right Calm Distraction-Free Writing Surface */}
        <section className="lg:col-span-8 rounded-2xl border border-slate-200/90 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-5 sm:p-7 space-y-5">
          {/* Top Status & Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3.5">
            <div className="flex items-center gap-2.5">
              <input
                type="date"
                value={draft.dateIso}
                onChange={(e) => {
                  if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                    patchDraft({ dateIso: e.target.value });
                  }
                }}
                aria-label="Journal entry date"
                className="text-xs font-mono px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-500"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
                {formatReadableDate(draft.dateIso)}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Subtle Autosave Status */}
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                {saveState === 'saving' ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin text-sky-500" />
                    <span>Saving...</span>
                  </>
                ) : saveState === 'saved' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-500" />
                    <span>{isCloudSignedIn ? 'Saved' : 'Saved locally'}</span>
                  </>
                ) : (
                  <span className="tabular-nums">{draft.wordCount} words</span>
                )}
              </span>

              {/* Write / Preview Toggle */}
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-[#0B111E]">
                <button
                  type="button"
                  onClick={() => setEditorMode('write')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    editorMode === 'write'
                      ? 'bg-white dark:bg-[#10192B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <PenLine className="w-3 h-3" />
                  <span>Write</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('preview')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    editorMode === 'preview'
                      ? 'bg-white dark:bg-[#10192B] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  <span>Preview</span>
                </button>
              </div>

              {isExistingEntry &&
                (confirmDelete ? (
                  <button
                    type="button"
                    onClick={handleDeleteCurrent}
                    className="px-2.5 py-1 rounded-md bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500"
                  >
                    Confirm Delete
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    aria-label="Delete journal entry"
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                ))}
            </div>
          </div>

          {/* Optional Entry Title */}
          <input
            type="text"
            value={draft.title}
            maxLength={180}
            onChange={(e) => patchDraft({ title: e.target.value })}
            placeholder="Optional title..."
            className="w-full bg-transparent font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:outline-none"
          />

          {/* Optional Mood Selector */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mr-1">
              Mood:
            </span>
            {JOURNAL_MOODS.map((m) => {
              const active = draft.mood === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    patchDraft({ mood: active ? undefined : (m.id as JournalMood) })
                  }
                  className={`px-2.5 py-1 rounded-md text-xs transition-colors ${
                    active
                      ? 'bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Free-Form Writing Canvas or Safe Markdown Preview */}
          {editorMode === 'write' ? (
            <textarea
              value={draft.content}
              maxLength={20000}
              onChange={(e) => patchDraft({ content: e.target.value })}
              placeholder="Write freely — plain text or lightweight Markdown (# headings, **bold**, *italic*, - lists, > quotes). Autosaves quietly as you type."
              rows={12}
              className="w-full bg-transparent text-sm sm:text-[15px] leading-7 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-y min-h-[260px]"
            />
          ) : (
            <SafeMarkdownPreview content={draft.content} />
          )}

          {/* Optional Guided Prompts (Collapsed by default — never forced) */}
          <div className="border-t border-slate-100 dark:border-slate-800/80 pt-4 space-y-3">
            <button
              type="button"
              onClick={() => setShowPrompts((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400"
            >
              {showPrompts ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>Optional Prompts (Highlight · Gratitude · Challenge)</span>
            </button>

            {showPrompts && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Today&apos;s Highlight
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={draft.highlight || ''}
                    onChange={(e) => patchDraft({ highlight: e.target.value })}
                    placeholder="One moment or win worth remembering..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B111E] text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 resize-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Gratitude
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={draft.gratitude || ''}
                    onChange={(e) => patchDraft({ gratitude: e.target.value })}
                    placeholder="Something you appreciated today..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B111E] text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 resize-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Challenge / Lesson
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={draft.challenge || ''}
                    onChange={(e) => patchDraft({ challenge: e.target.value })}
                    placeholder="What felt tricky or what you'd adjust..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B111E] text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 resize-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Tags & Word Count Footer */}
          <div className="border-t border-slate-100 dark:border-slate-800/80 pt-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-slate-400" />
              {draft.tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  title="Remove tag"
                  className="text-xs font-mono text-sky-700 dark:text-sky-300 hover:text-rose-500 transition-colors"
                >
                  #{tag} ×
                </button>
              ))}
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddTag();
                  }
                }}
                onBlur={handleAddTag}
                placeholder="Add tag + Enter"
                maxLength={32}
                className="w-28 bg-transparent text-xs text-slate-700 dark:text-slate-300 placeholder:text-slate-400 focus:outline-none"
              />
            </div>

            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {draft.wordCount} {draft.wordCount === 1 ? 'word' : 'words'} · Owner-only Firestore
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
