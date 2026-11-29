import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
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
  GateTrack,
} from '../types/workspace';
import {
  GATE_SYLLABUS,
  GATE_TARGET_EXAMS,
  GATE_TRACK_META,
  getDaysUntilDate,
  getTopicsDueForRevision,
} from '../data/gateSyllabus';

interface GatePrepViewProps {
  topicProgress: Record<string, GateTopicProgress>;
  mistakes: GateMistakeEntry[];
  dailyDrill: GateDailyDrill | null;
  isLoadingDrill: boolean;
  drillError: string | null;
  onUpdateTopicStatus: (topicId: string, status: GateTopicStatus) => void;
  onMarkTopicRevised: (topicId: string) => void;
  onLoadDailyDrill: (forceRefresh?: boolean) => void;
  onAddMistake: (entry: Omit<GateMistakeEntry, 'id' | 'createdAtIso'>) => void;
  onDeleteMistake: (id: string) => void;
}

const STATUS_OPTIONS: Array<{ value: GateTopicStatus; label: string }> = [
  { value: 'todo', label: 'To Do' },
  { value: 'studying', label: 'Studying' },
  { value: 'pyqs_solved', label: 'PYQs Solved' },
  { value: 'mastered', label: 'Mastered' },
];

function getStatusPillStyle(status: GateTopicStatus, active: boolean): string {
  if (!active) {
    return 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700';
  }
  switch (status) {
    case 'mastered':
      return 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold';
    case 'pyqs_solved':
      return 'border-sky-500/60 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold';
    case 'studying':
      return 'border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold';
    default:
      return 'border-slate-400 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold';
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
  onMarkTopicRevised,
  onLoadDailyDrill,
  onAddMistake,
  onDeleteMistake,
}: GatePrepViewProps) {
  const [activeTrack, setActiveTrack] = useState<'all' | GateTrack>('all');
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
      let score = 0;
      let mastered = 0;
      let pyqs = 0;
      let studying = 0;
      for (const item of items) {
        const st = topicProgress[item.id]?.status || 'todo';
        if (st === 'mastered') {
          score += 1;
          mastered++;
        } else if (st === 'pyqs_solved') {
          score += 0.7;
          pyqs++;
        } else if (st === 'studying') {
          score += 0.3;
          studying++;
        }
      }
      return {
        total,
        mastered,
        pyqs,
        studying,
        pct: total > 0 ? Math.round((score / total) * 100) : 0,
      };
    };

    return {
      overall: calc(GATE_SYLLABUS),
      shared: calc(GATE_SYLLABUS.filter((t) => t.track === 'shared')),
      cs: calc(GATE_SYLLABUS.filter((t) => t.track === 'cs')),
      da: calc(GATE_SYLLABUS.filter((t) => t.track === 'da')),
    };
  }, [topicProgress]);

  const visibleTopics = useMemo(
    () =>
      activeTrack === 'all'
        ? GATE_SYLLABUS
        : GATE_SYLLABUS.filter((t) => t.track === activeTrack),
    [activeTrack]
  );

  const filteredMistakes = useMemo(() => {
    const q = mistakeSearch.trim().toLowerCase();
    if (!q) return mistakes;
    return mistakes.filter((m) =>
      `${m.subject} ${m.topic} ${m.mistake} ${m.formulaOrFix} ${m.sourceTag}`
        .toLowerCase()
        .includes(q)
    );
  }, [mistakes, mistakeSearch]);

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
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-sky-600 dark:text-sky-400 mb-1">
            <GraduationCap className="w-4 h-4" />
            <span>TWO-PAPER COMBINATION · CS + DATA SCIENCE & AI</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            GATE CS &amp; DA Prep Hub
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Long-horizon mastery deck for 1st-year B.Tech AI &amp; DS — synced across devices via
            Firestore.
          </p>
        </div>

        <div className="text-left sm:text-right">
          <p className="text-xs text-slate-500 dark:text-slate-400">Overall Syllabus Readiness</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-sky-600 dark:text-sky-400">
            {progressStats.overall.pct}%
          </p>
        </div>
      </div>

      {/* Target Exam Countdowns: GATE 2029 & GATE 2030 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {GATE_TARGET_EXAMS.map((exam, idx) => {
          const daysLeft = getDaysUntilDate(exam.targetDateIso);
          const weeksLeft = Math.max(0, Math.floor(daysLeft / 7));
          return (
            <div
              key={exam.id}
              className="hud-panel rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B1221] p-5 flex items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <p className="text-xs font-mono uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  {idx === 0 ? 'Primary Milestone' : 'Final Milestone'}
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  {exam.label}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{exam.subtitle}</p>
                <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-1.5">
                  Target: Feb {exam.targetDateIso.slice(0, 4)} · ~{weeksLeft} weeks remaining
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono tabular-nums text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
                  {daysLeft.toLocaleString()}
                </p>
                <p className="text-xs font-mono text-sky-600 dark:text-sky-400">days left</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Due for Revision Today Alert Strip (Spaced Repetition Engine) */}
      {dueRevisions.length > 0 && (
        <section className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-amber-200 dark:border-amber-500/25 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
              <Clock className="w-4 h-4 shrink-0" />
              <h2 className="font-display text-sm sm:text-base font-semibold">
                Due for Revision Today ({dueRevisions.length})
              </h2>
            </div>
            <span className="text-xs font-mono text-amber-700 dark:text-amber-400">
              Spaced Repetition (+3d / +7d / +21d)
            </span>
          </div>
          <div className="divide-y divide-amber-200/70 dark:divide-amber-500/15">
            {dueRevisions.map(({ topic, progress, daysOverdue }) => (
              <div
                key={topic.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {topic.subject} — {topic.title}
                  </p>
                  <p className="text-xs text-amber-800/80 dark:text-amber-300/80 font-mono tabular-nums mt-0.5">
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
                  <span>Mark Revised Today</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Track Completion Progress Bars */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(['shared', 'cs', 'da'] as const).map((trackKey) => {
          const meta = GATE_TRACK_META[trackKey];
          const st = progressStats[trackKey];
          const barColor =
            trackKey === 'shared'
              ? 'bg-emerald-500'
              : trackKey === 'cs'
              ? 'bg-sky-500'
              : 'bg-indigo-500';
          return (
            <button
              key={trackKey}
              type="button"
              onClick={() => setActiveTrack(activeTrack === trackKey ? 'all' : trackKey)}
              className={`text-left rounded-xl border p-4 transition-colors ${
                activeTrack === trackKey
                  ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-400/10'
                  : 'border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] hover:border-sky-400/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{meta.label}</p>
                <span className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                  {st.pct}%
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                  style={{ width: `${st.pct}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {st.mastered} mastered · {st.pyqs} PYQs · {st.studying} studying / {st.total} subjects
              </p>
            </button>
          );
        })}
      </div>

      {/* Unified CS + DA Syllabus Tracker */}
      <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-sky-400/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Unified CS + DA Syllabus Tracker
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Marking Studying (+3d) or PYQs Solved (+7d) automatically schedules spaced repetition.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start sm:self-auto overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: `All (${GATE_SYLLABUS.length})` },
                { id: 'shared', label: 'Shared High-ROI' },
                { id: 'cs', label: 'GATE CS' },
                { id: 'da', label: 'GATE DA' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTrack(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTrack === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
          {visibleTopics.map((topic) => {
            const prog = topicProgress[topic.id];
            const status: GateTopicStatus = prog?.status || 'todo';
            const trackLabel = GATE_TRACK_META[topic.track].shortLabel;

            return (
              <div
                key={topic.id}
                className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-sky-400/5 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold text-sky-700 dark:text-sky-400">
                      {trackLabel}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      {topic.weightageTag}
                    </span>
                    {prog?.nextRevisionIso && status !== 'todo' && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                          Next Rev: {prog.nextRevisionIso}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {topic.subject}:{' '}
                    <span className="font-normal text-slate-700 dark:text-slate-300">
                      {topic.title}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {topic.subtopics}
                  </p>
                </div>

                {/* Status Pills */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {STATUS_OPTIONS.map((opt) => {
                    const active = status === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onUpdateTopicStatus(topic.id, opt.value)}
                        className={`px-2.5 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${getStatusPillStyle(
                          opt.value,
                          active
                        )}`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom 2-Column Section: Daily 3-Question GATE Warmup + Personal Mistake Notebook */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Daily 3-Question GATE Warmup */}
        <section className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B1221] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-sky-400/15 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isLoadingDrill ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isLoadingDrill
                  ? 'Generating Drill...'
                  : dailyDrill
                  ? 'Force Refresh Drill'
                  : 'Generate Today’s 3-Q Drill'}
              </span>
            </button>
          </div>

          <div className="p-5 space-y-5">
            {drillError && (
              <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                {drillError}
              </div>
            )}

            {!dailyDrill && !isLoadingDrill ? (
              <div className="py-8 text-center space-y-2.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Ready for today’s 3-question GATE reps, Boss?
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  On-demand drill uses 1 compact Gemini Flash-Lite request and caches the set all day
                  in Firestore and localStorage so zero quota is wasted on reload.
                </p>
              </div>
            ) : isLoadingDrill && !dailyDrill ? (
              <div className="space-y-4 animate-pulse">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-4 w-1/3 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-12 w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
                  </div>
                ))}
              </div>
            ) : dailyDrill ? (
              <div className="space-y-5">
                <p className="text-xs text-sky-700 dark:text-sky-300 font-medium">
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
                    <div
                      key={q.id}
                      className="rounded-lg border border-slate-200 dark:border-sky-400/15 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-sky-700 dark:text-sky-400">
                          Q{idx + 1} · {q.section} · {q.questionType} ({q.marks}M)
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {q.subject} · {q.topic}
                        </span>
                      </div>

                      <p className="text-sm text-slate-900 dark:text-white leading-relaxed whitespace-pre-line">
                        {q.prompt}
                      </p>

                      {q.questionType === 'NAT' ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={ans}
                            disabled={isChecked}
                            onChange={(e) =>
                              setUserAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                            placeholder="Enter exact numerical answer..."
                            className="w-56 px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          />
                        </div>
                      ) : (
                        <div className="space-y-1.5">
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
                                className={`w-full text-left px-3 py-2 rounded-lg border text-sm flex items-start gap-2.5 transition-colors ${
                                  selected
                                    ? 'border-sky-500 bg-sky-50 dark:bg-sky-500/15 text-slate-900 dark:text-white'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 hover:border-sky-400/50'
                                }`}
                              >
                                <span className="font-mono font-bold text-xs mt-0.5 text-sky-600 dark:text-sky-400 shrink-0">
                                  {opt.label}.
                                </span>
                                <span>{opt.text}</span>
                              </button>
                            );
                          })}
                          {q.questionType === 'MSQ' && !isChecked && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              MSQ: Select all options that apply.
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {!isChecked ? (
                          <button
                            type="button"
                            disabled={!ans.trim()}
                            onClick={() =>
                              setCheckedQuestions((prev) => ({ ...prev, [q.id]: true }))
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 dark:bg-sky-600 text-white disabled:opacity-40 transition-colors"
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
                            className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            <BookMarked className="w-3.5 h-3.5" />
                            <span>Save to Error Log</span>
                          </button>
                        )}
                      </div>

                      {isChecked && (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                            <strong className="text-slate-900 dark:text-white">Solution: </strong>
                            {q.explanation}
                          </p>
                          <p className="font-mono text-sky-700 dark:text-sky-300">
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

        {/* Right 5 cols: Personal Mistake Notebook (Error Log) */}
        <section className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B1221] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-sky-400/15 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Mistake Notebook
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tricky formulas &amp; PYQ error log ({mistakes.length})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowMistakeForm((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/25 text-slate-700 dark:text-sky-200 hover:border-sky-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showMistakeForm ? 'Close' : 'Add Entry'}</span>
            </button>
          </div>

          {showMistakeForm && (
            <form
              onSubmit={handleSaveMistakeForm}
              className="p-4 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-200 dark:border-sky-400/15 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Subject
                  </label>
                  <select
                    value={mSubject}
                    onChange={(e) => setMSubject(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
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
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                </div>
              </div>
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
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Formula / Correct Takeaway
                </label>
                <input
                  type="text"
                  value={mFormula}
                  onChange={(e) => setMFormula(e.target.value)}
                  placeholder="e.g., P(A|B) = P(B|A)P(A)/P(B)"
                  className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <input
                  type="text"
                  value={mTag}
                  onChange={(e) => setMTag(e.target.value)}
                  placeholder="Tag (e.g., GATE 2024 PYQ)"
                  className="w-40 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  Save to Log
                </button>
              </div>
            </form>
          )}

          <div className="p-4 space-y-3">
            {mistakes.length > 0 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={mistakeSearch}
                  onChange={(e) => setMistakeSearch(e.target.value)}
                  placeholder="Filter formulas or mistakes..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            )}

            {filteredMistakes.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {mistakes.length === 0
                  ? 'No error log entries yet. Log tricky formulas or save questions from your Daily Warmup.'
                  : 'No mistake entries match your search.'}
              </div>
            ) : (
              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {filteredMistakes.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono text-sky-600 dark:text-sky-400">
                          {entry.subject} · {entry.sourceTag}
                        </p>
                        <h3 className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                          {entry.topic}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteMistake(entry.id)}
                        aria-label={`Delete ${entry.topic} mistake`}
                        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {entry.mistake}
                    </p>
                    {entry.formulaOrFix && (
                      <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                        Fix: {entry.formulaOrFix}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
