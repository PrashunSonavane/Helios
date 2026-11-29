import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  MessageSquareText,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  GateDailyDrill,
  GateDrillQuestion,
  GateMistakeEntry,
  GateTopicProgress,
  GateTopicStatus,
} from '../types/workspace';
import {
  GATE_SYLLABUS,
  GATE_TARGET_EXAMS,
  GATE_TRACK_META,
  type GatePaperListFilter,
  getChaptersForPaperList,
  getDaysUntilDate,
  getTopicsDueForRevision,
  isTopicCompleted,
} from '../data/gateSyllabus';

interface GatePrepViewProps {
  topicProgress: Record<string, GateTopicProgress>;
  mistakes: GateMistakeEntry[];
  dailyDrill: GateDailyDrill | null;
  isLoadingDrill: boolean;
  drillError: string | null;
  onUpdateTopicStatus: (topicId: string, status: GateTopicStatus) => void;
  onToggleTopicCompleted: (topicId: string) => void;
  onToggleSubtopic: (topicId: string, subtopic: string) => void;
  onSetAllSubtopics: (topicId: string, subtopics: string[]) => void;
  onUpdateTopicNotes: (topicId: string, notes: string) => void;
  onMarkTopicRevised: (topicId: string) => void;
  onLoadDailyDrill: (forceRefresh?: boolean) => void;
  onAddMistake: (entry: Omit<GateMistakeEntry, 'id' | 'createdAtIso'>) => void;
  onDeleteMistake: (id: string) => void;
}

type GateHubTab = 'syllabus' | 'warmup' | 'mistakes';
type CompletionFilter = 'all' | 'remaining' | 'completed';

const STATUS_OPTIONS: Array<{ value: GateTopicStatus; label: string }> = [
  { value: 'todo', label: 'To Do' },
  { value: 'studying', label: 'Studying' },
  { value: 'pyqs_solved', label: 'PYQs' },
  { value: 'mastered', label: 'Mastered' },
];

const PAPER_LIST_TABS: Array<{ id: GatePaperListFilter; label: string; shortLabel: string }> = [
  { id: 'shared', label: 'Overlapping (CS + DA)', shortLabel: 'Overlapping' },
  { id: 'cs', label: 'GATE CS Chapters', shortLabel: 'GATE CS' },
  { id: 'da', label: 'GATE DA Chapters', shortLabel: 'GATE DA' },
];

function getStatusSegmentStyle(status: GateTopicStatus, active: boolean): string {
  if (!active) {
    return 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white';
  }
  switch (status) {
    case 'mastered':
      return 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold shadow-xs';
    case 'pyqs_solved':
      return 'bg-sky-500/20 dark:bg-cyan-400/20 text-sky-700 dark:text-cyan-200 font-semibold shadow-xs';
    case 'studying':
      return 'bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold shadow-xs';
    default:
      return 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold shadow-xs';
  }
}

function normalizeAnswer(raw: string, type: GateDrillQuestion['questionType']): string {
  if (type === 'MSQ') {
    return raw
      .toUpperCase()
      .split(/[^A-D]+/)
      .filter(Boolean)
      .sort()
      .join(',');
  }
  if (type === 'NAT') {
    const num = Number(raw.trim());
    return isNaN(num) ? raw.trim().toLowerCase() : String(num);
  }
  return raw.trim().toUpperCase();
}

export function GatePrepView({
  topicProgress,
  mistakes,
  dailyDrill,
  isLoadingDrill,
  drillError,
  onUpdateTopicStatus,
  onToggleTopicCompleted,
  onToggleSubtopic,
  onSetAllSubtopics,
  onUpdateTopicNotes,
  onMarkTopicRevised,
  onLoadDailyDrill,
  onAddMistake,
  onDeleteMistake,
}: GatePrepViewProps) {
  const [hubTab, setHubTab] = useState<GateHubTab>('syllabus');
  const [activePaperList, setActivePaperList] = useState<GatePaperListFilter>('shared');
  const [completionFilter, setCompletionFilter] = useState<CompletionFilter>('all');
  const [syllabusSearch, setSyllabusSearch] = useState('');
  const [expandedChapterId, setExpandedChapterId] = useState<string | null>(null);

  // Local draft comments per chapter + transient saved badge
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savedNoteIds, setSavedNoteIds] = useState<Record<string, boolean>>({});

  // Daily warmup state
  const [userAnswers, setUserAnswers] = useState<Record<string, string>>({});
  const [checkedQuestions, setCheckedQuestions] = useState<Record<string, boolean>>({});

  // Mistake notebook form state
  const [showMistakeForm, setShowMistakeForm] = useState(false);
  const [mSubject, setMSubject] = useState(GATE_SYLLABUS[0].subject);
  const [mTopic, setMTopic] = useState('');
  const [mMistake, setMMistake] = useState('');
  const [mFormula, setMFormula] = useState('');
  const [mTag, setMTag] = useState('PYQ Mistake');
  const [mistakeSearch, setMistakeSearch] = useState('');

  const dueRevisions = useMemo(() => getTopicsDueForRevision(topicProgress), [topicProgress]);

  const progressStats = useMemo(() => {
    const calc = (items: typeof GATE_SYLLABUS) => {
      const total = items.length;
      let completed = 0;
      let pyqs = 0;
      let studying = 0;
      for (const item of items) {
        const prog = topicProgress[item.id];
        if (isTopicCompleted(prog)) {
          completed++;
        } else if (prog?.status === 'pyqs_solved') {
          pyqs++;
        } else if (prog?.status === 'studying') {
          studying++;
        }
      }
      return {
        total,
        completed,
        pyqs,
        studying,
        pct: total > 0 ? Math.round((completed / total) * 100) : 0,
      };
    };

    return {
      overall: calc(GATE_SYLLABUS),
      shared: calc(getChaptersForPaperList('shared')),
      cs: calc(getChaptersForPaperList('cs')),
      da: calc(getChaptersForPaperList('da')),
    };
  }, [topicProgress]);

  const listChapters = useMemo(
    () => getChaptersForPaperList(activePaperList),
    [activePaperList]
  );

  const completedInCurrentList = useMemo(
    () => listChapters.filter((ch) => isTopicCompleted(topicProgress[ch.id])),
    [listChapters, topicProgress]
  );

  const visibleChapters = useMemo(() => {
    const q = syllabusSearch.trim().toLowerCase();
    return listChapters.filter((chapter) => {
      const done = isTopicCompleted(topicProgress[chapter.id]);
      if (completionFilter === 'completed' && !done) return false;
      if (completionFilter === 'remaining' && done) return false;
      if (!q) return true;
      const notes = topicProgress[chapter.id]?.notes || '';
      const haystack = `${chapter.subject} ${chapter.title} ${chapter.subtopicsList.join(' ')} ${notes}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [listChapters, topicProgress, completionFilter, syllabusSearch]);

  const filteredMistakes = useMemo(() => {
    const q = mistakeSearch.trim().toLowerCase();
    if (!q) return mistakes;
    return mistakes.filter((m) =>
      `${m.subject} ${m.topic} ${m.mistake} ${m.formulaOrFix} ${m.sourceTag}`
        .toLowerCase()
        .includes(q)
    );
  }, [mistakes, mistakeSearch]);

  const handleSaveChapterNote = (topicId: string) => {
    const value =
      topicId in noteDrafts ? noteDrafts[topicId] : topicProgress[topicId]?.notes || '';
    onUpdateTopicNotes(topicId, value);
    setSavedNoteIds((prev) => ({ ...prev, [topicId]: true }));
    window.setTimeout(() => {
      setSavedNoteIds((prev) => ({ ...prev, [topicId]: false }));
    }, 1800);
  };

  const toggleMsqOption = (qId: string, label: string) => {
    const current = (userAnswers[qId] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const set = new Set(current);
    if (set.has(label)) set.delete(label);
    else set.add(label);
    const next = Array.from(set).sort().join(',');
    setUserAnswers((prev) => ({ ...prev, [qId]: next }));
  };

  const handleSaveMistakeForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTopic.trim() || !mMistake.trim()) return;
    onAddMistake({
      subject: mSubject,
      topic: mTopic.trim(),
      mistake: mMistake.trim(),
      formulaOrFix: mFormula.trim(),
      sourceTag: mTag.trim() || 'PYQ Mistake',
    });
    setMTopic('');
    setMMistake('');
    setMFormula('');
    setShowMistakeForm(false);
  };

  const handleSaveQuestionToMistakes = (q: GateDrillQuestion) => {
    onAddMistake({
      subject: q.subject,
      topic: `${q.topic} (${q.questionType})`,
      mistake: q.prompt.slice(0, 400),
      formulaOrFix: `${q.keyFormula} — Correct: ${q.correctAnswer}`,
      sourceTag: `Daily Warmup · ${dailyDrill?.dateKey || 'GATE'}`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            GATE CS &amp; DA Prep Hub
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Chapter-by-chapter roadmap for GATE CS, GATE DA &amp; overlapping core · Synced to cloud
          </p>
        </div>

        {/* Clean 3-Tab Sub-Navigation */}
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/70 dark:border-cyan-400/15 self-start sm:self-auto overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setHubTab('syllabus')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              hubTab === 'syllabus'
                ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Syllabus Tracker
          </button>
          <button
            type="button"
            onClick={() => setHubTab('warmup')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              hubTab === 'warmup'
                ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Daily 3-Q Warmup
          </button>
          <button
            type="button"
            onClick={() => setHubTab('mistakes')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              hubTab === 'mistakes'
                ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Mistake Notebook ({mistakes.length})
          </button>
        </div>
      </div>

      {/* Unified Target Exam Countdowns + Chapters Completed Strip */}
      <div className="hud-panel hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-cyan-400/15 overflow-hidden">
        {GATE_TARGET_EXAMS.map((exam) => {
          const daysLeft = getDaysUntilDate(exam.targetDateIso);
          const weeksLeft = Math.max(0, Math.floor(daysLeft / 7));
          return (
            <div key={exam.id} className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {exam.label}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {exam.subtitle}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-1">
                  ~{weeksLeft} weeks left
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-sky-600 dark:text-cyan-300">
                  {daysLeft.toLocaleString()}
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">days</p>
              </div>
            </div>
          );
        })}

        {/* Overall Chapters Completed Summary */}
        <div className="px-5 py-4 flex flex-col justify-center">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Chapters Completed (CS + DA)
            </span>
            <span className="font-mono tabular-nums text-base font-bold text-emerald-600 dark:text-emerald-400">
              {progressStats.overall.completed}/{progressStats.overall.total}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 dark:bg-cyan-400 transition-all duration-300"
              style={{ width: `${progressStats.overall.pct}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {progressStats.overall.pct}% done · {progressStats.overall.pyqs} PYQs ·{' '}
            {progressStats.overall.studying} studying
          </p>
        </div>
      </div>

      {/* Compact Spaced-Repetition Due Revisions Alert (Only when due) */}
      {dueRevisions.length > 0 && (
        <section className="rounded-xl border border-amber-300/80 dark:border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/20 overflow-hidden">
          <div className="px-5 py-3 border-b border-amber-200/80 dark:border-amber-500/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <Clock className="w-4 h-4 shrink-0" />
              <h2 className="font-display text-sm font-semibold">
                Due for Revision Today ({dueRevisions.length})
              </h2>
            </div>
            <span className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
              Spaced Repetition · +3d / +7d / +21d
            </span>
          </div>
          <div className="divide-y divide-amber-200/70 dark:divide-amber-500/15">
            {dueRevisions.map(({ topic, progress, daysOverdue }) => (
              <div
                key={topic.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {topic.subject} — {topic.title}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-amber-800/80 dark:text-amber-300/80">
                    {daysOverdue > 0
                      ? `${daysOverdue}d overdue · Stage ${progress.revisionStage}/3`
                      : `Scheduled today · Stage ${progress.revisionStage}/3`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onMarkTopicRevised(topic.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-500 text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Mark Revised</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 1: UNIFIED CS + DA SYLLABUS TRACKER */}
      {hubTab === 'syllabus' && (
        <div className="space-y-4">
          {/* 3 Dedicated Chapter List Switchers (Overlapping | GATE CS | GATE DA) */}
          <div className="hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200/80 dark:divide-cyan-400/15 overflow-hidden">
            {PAPER_LIST_TABS.map((tab) => {
              const meta = GATE_TRACK_META[tab.id];
              const st = progressStats[tab.id];
              const selected = activePaperList === tab.id;
              const barColor =
                tab.id === 'shared'
                  ? 'bg-emerald-500'
                  : tab.id === 'cs'
                  ? 'bg-sky-500 dark:bg-cyan-400'
                  : 'bg-indigo-500 dark:bg-sky-400';

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActivePaperList(tab.id);
                    setExpandedChapterId(null);
                  }}
                  className={`px-5 py-4 text-left transition-colors relative ${
                    selected
                      ? 'bg-sky-50/90 dark:bg-cyan-400/12'
                      : 'hover:bg-slate-50/70 dark:hover:bg-cyan-400/5'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        selected
                          ? 'text-sky-700 dark:text-cyan-300'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {tab.label}
                    </span>
                    <span className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-white">
                      {st.completed}/{st.total}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                    {meta.description}
                  </p>
                  <div className="mt-2.5 flex items-center gap-2.5">
                    <div className="h-1.5 flex-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${st.pct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {st.pct}%
                    </span>
                  </div>
                  {selected && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-sky-600 dark:bg-cyan-400" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Chapter List Container */}
          <section className="hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 overflow-hidden">
            {/* Toolbar: Active List Summary + Completion Filter + Search */}
            <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-cyan-400/15 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">
                  {GATE_TRACK_META[activePaperList].label}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400 font-medium">
                  {completedInCurrentList.length} of {listChapters.length} completed
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:inline">
                  — Click any chapter to view subtopics &amp; progress comments
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Completion Filter */}
                <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/60 dark:border-cyan-400/15">
                  {(
                    [
                      { id: 'all', label: `All (${listChapters.length})` },
                      {
                        id: 'remaining',
                        label: `Remaining (${listChapters.length - completedInCurrentList.length})`,
                      },
                      { id: 'completed', label: `Completed (${completedInCurrentList.length})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setCompletionFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                        completionFilter === f.id
                          ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Search Chapters & Subtopics */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={syllabusSearch}
                    onChange={(e) => setSyllabusSearch(e.target.value)}
                    placeholder="Search chapters or subtopics..."
                    className="w-48 sm:w-56 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-cyan-400/20 bg-white dark:bg-[#091224] text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>
            </div>

            {/* Completed Chapters Quick Summary Bar (when any are completed) */}
            {completedInCurrentList.length > 0 && completionFilter !== 'completed' && (
              <div className="px-5 py-2.5 bg-emerald-50/60 dark:bg-emerald-950/20 border-b border-emerald-200/60 dark:border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Completed:
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 truncate">
                    {completedInCurrentList.map((c) => c.subject).join(' · ')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCompletionFilter('completed')}
                  className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                >
                  View Completed Only
                </button>
              </div>
            )}

            {/* Chapters Accordion List */}
            {visibleChapters.length === 0 ? (
              <div className="px-6 py-12 text-center space-y-2">
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  {completionFilter === 'completed'
                    ? 'No chapters ticked as completed in this list yet.'
                    : completionFilter === 'remaining'
                    ? 'Every chapter in this list is completed, Boss!'
                    : 'No chapters or subtopics match your search.'}
                </p>
                {completionFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCompletionFilter('all');
                      setSyllabusSearch('');
                    }}
                    className="text-xs font-medium text-sky-600 dark:text-cyan-400 hover:underline"
                  >
                    Show all chapters
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-cyan-400/10">
                {visibleChapters.map((chapter, idx) => {
                  const prog = topicProgress[chapter.id];
                  const status: GateTopicStatus = prog?.status || 'todo';
                  const completed = isTopicCompleted(prog);
                  const isExpanded = expandedChapterId === chapter.id;
                  const doneSubtopics = prog?.completedSubtopics || [];
                  const totalSubtopics = chapter.subtopicsList.length;
                  const doneSubtopicsCount = chapter.subtopicsList.filter((s) =>
                    doneSubtopics.includes(s)
                  ).length;
                  const noteValue =
                    chapter.id in noteDrafts ? noteDrafts[chapter.id] : prog?.notes || '';
                  const hasSavedNote = Boolean((prog?.notes || '').trim());
                  const isNoteDirty = noteValue !== (prog?.notes || '');
                  const trackLabel = GATE_TRACK_META[chapter.track].shortLabel;

                  return (
                    <div
                      key={chapter.id}
                      className={`transition-colors ${
                        completed
                          ? 'bg-emerald-50/25 dark:bg-emerald-950/10'
                          : 'hover:bg-slate-50/70 dark:hover:bg-cyan-400/5'
                      }`}
                    >
                      {/* Main Chapter Row */}
                      <div className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                          {/* Chapter Completion Tick Box */}
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={completed}
                            aria-label={`Mark ${chapter.subject} as ${
                              completed ? 'incomplete' : 'completed'
                            }`}
                            onClick={() => onToggleTopicCompleted(chapter.id)}
                            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${
                              completed
                                ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-600 dark:border-emerald-400 text-white shadow-xs'
                                : 'border-slate-300 dark:border-cyan-400/35 bg-white dark:bg-[#091224] hover:border-sky-500 dark:hover:border-cyan-300'
                            }`}
                          >
                            {completed && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                          </button>

                          {/* Chapter Header Info (Click to expand subtopics & comments) */}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedChapterId((prev) =>
                                prev === chapter.id ? null : chapter.id
                              )
                            }
                            className="min-w-0 flex-1 text-left space-y-0.5 group"
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span
                                className={`font-semibold ${
                                  chapter.track === 'shared'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-sky-700 dark:text-cyan-400'
                                }`}
                              >
                                {trackLabel}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                ·
                              </span>
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                {chapter.weightageTag}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {doneSubtopicsCount}/{totalSubtopics} subtopics
                              </span>
                              {hasSavedNote && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-700"
                                  >
                                    ·
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-sky-600 dark:text-cyan-400">
                                    <MessageSquareText className="w-3 h-3" />
                                    Notes
                                  </span>
                                </>
                              )}
                              {prog?.nextRevisionIso && status !== 'todo' && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-700"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                                    Rev {prog.nextRevisionIso}
                                  </span>
                                </>
                              )}
                            </div>

                            <h3
                              className={`text-sm font-semibold transition-colors ${
                                completed
                                  ? 'text-emerald-800 dark:text-emerald-300'
                                  : 'text-slate-900 dark:text-white group-hover:text-sky-700 dark:group-hover:text-cyan-300'
                              }`}
                            >
                              {chapter.subject}{' '}
                              <span className="font-normal text-slate-600 dark:text-slate-400">
                                — {chapter.title}
                              </span>
                            </h3>
                          </button>
                        </div>

                        {/* Right Controls: 4-State Status + Expand Chevron */}
                        <div className="flex items-center justify-between lg:justify-end gap-2 pl-8 lg:pl-0 shrink-0">
                          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/70 dark:border-cyan-400/15">
                            {STATUS_OPTIONS.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => onUpdateTopicStatus(chapter.id, opt.value)}
                                className={`px-2 py-1 text-[11px] rounded-md transition-colors whitespace-nowrap shrink-0 ${getStatusSegmentStyle(
                                  opt.value,
                                  status === opt.value
                                )}`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedChapterId((prev) =>
                                prev === chapter.id ? null : chapter.id
                              )
                            }
                            aria-expanded={isExpanded}
                            aria-label={`${isExpanded ? 'Hide' : 'Show'} subtopics and comments for ${
                              chapter.subject
                            }`}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                              isExpanded
                                ? 'border-sky-300 dark:border-cyan-400/40 bg-sky-50 dark:bg-cyan-400/15 text-sky-700 dark:text-cyan-200'
                                : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            <span className="hidden sm:inline">
                              {isExpanded ? 'Close' : 'Subtopics & Notes'}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Expanded Chapter Workspace: Subtopics Checklist + Progress Comments */}
                      {isExpanded && (
                        <div className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-cyan-400/10 bg-slate-50/70 dark:bg-[#050B16]/75">
                          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
                            {/* Left 7 cols: Subtopics Checklist */}
                            <div className="lg:col-span-7 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <h4 className="text-xs font-semibold text-slate-700 dark:text-cyan-300">
                                  Subtopics Checklist ({doneSubtopicsCount}/{totalSubtopics})
                                </h4>
                                <div className="flex items-center gap-3 text-[11px]">
                                  {doneSubtopicsCount < totalSubtopics && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSetAllSubtopics(chapter.id, chapter.subtopicsList)
                                      }
                                      className="font-medium text-sky-600 dark:text-cyan-400 hover:underline"
                                    >
                                      Tick all
                                    </button>
                                  )}
                                  {doneSubtopicsCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => onSetAllSubtopics(chapter.id, [])}
                                      className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                                    >
                                      Clear
                                    </button>
                                  )}
                                </div>
                              </div>

                              <ul className="space-y-1.5">
                                {chapter.subtopicsList.map((sub) => {
                                  const subDone = doneSubtopics.includes(sub);
                                  return (
                                    <li key={sub}>
                                      <button
                                        type="button"
                                        onClick={() => onToggleSubtopic(chapter.id, sub)}
                                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs flex items-start gap-2.5 transition-colors ${
                                          subDone
                                            ? 'border-emerald-200/80 dark:border-emerald-500/25 bg-emerald-50/60 dark:bg-emerald-950/20 text-slate-700 dark:text-emerald-200'
                                            : 'border-slate-200/80 dark:border-slate-800/90 bg-white/80 dark:bg-[#091224]/70 text-slate-700 dark:text-slate-300 hover:border-sky-300 dark:hover:border-cyan-400/35'
                                        }`}
                                      >
                                        <span
                                          className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                            subDone
                                              ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-600 dark:border-emerald-400 text-white'
                                              : 'border-slate-300 dark:border-slate-600'
                                          }`}
                                        >
                                          {subDone && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                        </span>
                                        <span className={subDone ? 'line-through opacity-80' : ''}>
                                          {sub}
                                        </span>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>

                            {/* Right 5 cols: Personal Progress Comments */}
                            <div className="lg:col-span-5 flex flex-col">
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <label
                                  htmlFor={`gate-note-${chapter.id}`}
                                  className="text-xs font-semibold text-slate-700 dark:text-cyan-300 flex items-center gap-1.5"
                                >
                                  <MessageSquareText className="w-3.5 h-3.5" />
                                  <span>Progress Comments</span>
                                </label>
                                {savedNoteIds[chapter.id] ? (
                                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                    Saved to cloud
                                  </span>
                                ) : isNoteDirty ? (
                                  <span className="text-[11px] text-amber-600 dark:text-amber-400">
                                    Unsaved changes
                                  </span>
                                ) : null}
                              </div>

                              <textarea
                                id={`gate-note-${chapter.id}`}
                                rows={6}
                                maxLength={2000}
                                value={noteValue}
                                onChange={(e) =>
                                  setNoteDrafts((prev) => ({
                                    ...prev,
                                    [chapter.id]: e.target.value,
                                  }))
                                }
                                onBlur={() => {
                                  if (isNoteDirty) {
                                    handleSaveChapterNote(chapter.id);
                                  }
                                }}
                                placeholder="Log your lecture progress, weak subtopics, PYQ accuracy, book chapters, or revision reminders..."
                                className="w-full flex-1 px-3 py-2.5 text-xs leading-relaxed rounded-lg border border-slate-200 dark:border-cyan-400/20 bg-white dark:bg-[#091224] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 resize-y"
                              />

                              <div className="mt-2.5 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                                  {noteValue.length}/2000
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleSaveChapterNote(chapter.id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white transition-colors"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Save Comment</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: DAILY 3-QUESTION GATE WARMUP */}
      {hubTab === 'warmup' && (
        <section className="hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 dark:border-cyan-400/15 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Daily 3-Question GATE Warmup
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                1 General Aptitude (MCQ) · 1 Eng. Math (NAT) · 1 Core CS/DA (MSQ) — cached daily
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setUserAnswers({});
                setCheckedQuestions({});
                onLoadDailyDrill(Boolean(dailyDrill));
              }}
              disabled={isLoadingDrill}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isLoadingDrill ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isLoadingDrill
                  ? 'Generating...'
                  : dailyDrill
                  ? 'Force Refresh Drill'
                  : 'Generate Today’s Drill'}
              </span>
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {drillError && (
              <div className="p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
                {drillError}
              </div>
            )}

            {!dailyDrill && !isLoadingDrill ? (
              <div className="py-10 text-center space-y-2.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Ready for today’s 3-question GATE reps, Boss?
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Generated in one compact Flash-Lite call and cached all day across devices.
                </p>
              </div>
            ) : isLoadingDrill && !dailyDrill ? (
              <div className="space-y-4 animate-pulse">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-4 w-1/3 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-14 w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
                  </div>
                ))}
              </div>
            ) : dailyDrill ? (
              <div className="divide-y divide-slate-200/80 dark:divide-cyan-400/15">
                <p className="pb-4 text-xs font-mono text-sky-700 dark:text-cyan-300">
                  {dailyDrill.dateKey} · {dailyDrill.dailyNote}
                </p>

                {dailyDrill.questions.map((q, idx) => {
                  const ans = userAnswers[q.id] || '';
                  const isChecked = Boolean(checkedQuestions[q.id]);
                  const isCorrect =
                    isChecked &&
                    normalizeAnswer(ans, q.questionType) ===
                      normalizeAnswer(q.correctAnswer, q.questionType);

                  return (
                    <div key={q.id} className="py-5 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-sky-700 dark:text-cyan-400">
                          0{idx + 1}. {q.section} · {q.questionType} ({q.marks}M)
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {q.subject} · {q.topic}
                        </span>
                      </div>

                      <p className="text-sm text-slate-900 dark:text-white leading-relaxed whitespace-pre-line max-w-3xl">
                        {q.prompt}
                      </p>

                      {q.questionType === 'NAT' ? (
                        <input
                          type="text"
                          value={ans}
                          disabled={isChecked}
                          onChange={(e) =>
                            setUserAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Enter exact numerical answer..."
                          className="w-60 px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#091224] text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
                        />
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-3xl">
                          {q.options.map((opt) => {
                            const selected =
                              q.questionType === 'MSQ'
                                ? ans.split(',').includes(opt.label)
                                : ans === opt.label;
                            return (
                              <button
                                key={opt.label}
                                type="button"
                                disabled={isChecked}
                                onClick={() =>
                                  q.questionType === 'MSQ'
                                    ? toggleMsqOption(q.id, opt.label)
                                    : setUserAnswers((prev) => ({ ...prev, [q.id]: opt.label }))
                                }
                                className={`text-left px-3.5 py-2.5 rounded-lg border text-sm flex items-start gap-2.5 transition-colors ${
                                  selected
                                    ? 'border-sky-500 dark:border-cyan-400 bg-sky-50 dark:bg-cyan-400/15 text-slate-900 dark:text-white'
                                    : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-[#091224]/70 text-slate-700 dark:text-slate-300 hover:border-sky-400/60 dark:hover:border-cyan-400/40'
                                }`}
                              >
                                <span className="font-mono font-bold text-xs mt-0.5 text-sky-600 dark:text-cyan-400 shrink-0">
                                  {opt.label}.
                                </span>
                                <span>{opt.text}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        {!isChecked ? (
                          <button
                            type="button"
                            disabled={!ans.trim()}
                            onClick={() =>
                              setCheckedQuestions((prev) => ({ ...prev, [q.id]: true }))
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 disabled:opacity-40 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Check Answer</span>
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                              isCorrect
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isCorrect ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <AlertCircle className="w-4 h-4" />
                            )}
                            <span>
                              {isCorrect
                                ? `Spot on, Boss! (${q.correctAnswer})`
                                : `Correct Answer: ${q.correctAnswer}`}
                            </span>
                          </span>
                        )}

                        {isChecked && (
                          <button
                            type="button"
                            onClick={() => handleSaveQuestionToMistakes(q)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-cyan-400 hover:underline"
                          >
                            <BookMarked className="w-3.5 h-3.5" />
                            <span>Save to Mistake Notebook</span>
                          </button>
                        )}
                      </div>

                      {isChecked && (
                        <div className="pt-3 border-t border-slate-100 dark:border-cyan-400/10 space-y-1.5 text-xs max-w-3xl">
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                            <strong className="text-slate-900 dark:text-white">Solution: </strong>
                            {q.explanation}
                          </p>
                          <p className="font-mono text-sky-700 dark:text-cyan-300">
                            Key Formula: {q.keyFormula}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </section>
      )}

      {/* TAB 3: PERSONAL MISTAKE NOTEBOOK */}
      {hubTab === 'mistakes' && (
        <section className="hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200/80 dark:border-cyan-400/15 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Mistake Notebook
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tricky formulas, conceptual traps &amp; PYQ error log
              </p>
            </div>

            <div className="flex items-center gap-2">
              {mistakes.length > 0 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={mistakeSearch}
                    onChange={(e) => setMistakeSearch(e.target.value)}
                    placeholder="Filter errors..."
                    className="w-44 sm:w-56 pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-cyan-400/20 bg-white dark:bg-[#091224] text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowMistakeForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showMistakeForm ? 'Close' : 'Add Entry'}</span>
              </button>
            </div>
          </div>

          {showMistakeForm && (
            <form
              onSubmit={handleSaveMistakeForm}
              className="p-5 bg-slate-50/80 dark:bg-[#050B16]/80 border-b border-slate-200 dark:border-cyan-400/15 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Chapter / Subject
                  </label>
                  <select
                    value={mSubject}
                    onChange={(e) => setMSubject(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#091224] text-slate-900 dark:text-white"
                  >
                    {GATE_SYLLABUS.map((s) => (
                      <option key={s.id} value={s.subject}>
                        {s.subject}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Topic *
                  </label>
                  <input
                    type="text"
                    required
                    value={mTopic}
                    onChange={(e) => setMTopic(e.target.value)}
                    placeholder="e.g., Bayes Theorem, Master Theorem"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#091224] text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Source Tag
                  </label>
                  <input
                    type="text"
                    value={mTag}
                    onChange={(e) => setMTag(e.target.value)}
                    placeholder="e.g., GATE 2024 PYQ"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#091224] text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    What went wrong / Trap *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={mMistake}
                    onChange={(e) => setMMistake(e.target.value)}
                    placeholder="Describe the conceptual trap or silly mistake..."
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#091224] text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Formula / Correct Takeaway
                  </label>
                  <textarea
                    rows={2}
                    value={mFormula}
                    onChange={(e) => setMFormula(e.target.value)}
                    placeholder="e.g., P(A|B) = P(B|A)P(A)/P(B)"
                    className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#091224] text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white transition-colors"
                >
                  Save Entry
                </button>
              </div>
            </form>
          )}

          {filteredMistakes.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {mistakes.length === 0
                ? 'No error log entries yet. Add tricky formulas or save questions straight from your Daily 3-Q Warmup.'
                : 'No mistake entries match your search.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-cyan-400/10">
              {filteredMistakes.map((entry) => (
                <div
                  key={entry.id}
                  className="px-5 py-4 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-cyan-400/5 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-mono text-sky-600 dark:text-cyan-400">
                      {entry.subject} · {entry.sourceTag}
                    </p>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {entry.topic}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                      {entry.mistake}
                    </p>
                    {entry.formulaOrFix && (
                      <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 pt-1">
                        Fix: {entry.formulaOrFix}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteMistake(entry.id)}
                    aria-label={`Delete ${entry.topic} mistake`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
