import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  Clock,
  Command,
  CornerDownLeft,
  Info,
  Loader2,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { GATE_SYLLABUS } from '../data/gateSyllabus';
import { parseQuickCaptureWithAi } from '../lib/aiClient';
import {
  UPCOMING_CAPTURE_MODULES,
  attachDuplicateWarnings,
  matchGateTopic,
  parseQuickCaptureDeterministic,
} from '../lib/quickCaptureParser';
import type {
  FocusSessionRecord,
  QuickAcademicTask,
  QuickCaptureDraftItem,
  QuickCaptureModule,
} from '../types/focus';
import type { Assignment, RegisteredEvent } from '../types/workspace';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type FinanceTransaction,
} from '../types/finance';
import type { GoalRecord } from '../types/goals';
import { GOAL_DOMAINS } from '../lib/goalProgress';
import { JOURNAL_MOODS, type JournalMood } from '../types/journal';

interface QuickCaptureModalProps {
  open: boolean;
  onClose: () => void;
  assignments: Assignment[];
  quickTasks: QuickAcademicTask[];
  registeredEvents: RegisteredEvent[];
  focusSessions: FocusSessionRecord[];
  transactions?: FinanceTransaction[];
  goals?: GoalRecord[];
  currencySymbol?: string;
  onConfirmItems: (items: QuickCaptureDraftItem[]) => void;
}

const MODULE_OPTIONS: Array<{ value: QuickCaptureModule; label: string; upcoming?: boolean }> = [
  { value: 'academics', label: 'Academics / Tasks' },
  { value: 'gate', label: 'GATE CS & DA' },
  { value: 'goals', label: 'Goals & Habits' },
  { value: 'focus', label: 'Focus Queue' },
  { value: 'opportunities', label: 'Opportunity Radar' },
  { value: 'fitness', label: 'Fitness & Workouts' },
  { value: 'finance', label: 'Personal Finance' },
  { value: 'chess', label: 'Chess Intelligence' },
  { value: 'library', label: 'Reading Library' },
  { value: 'journal', label: 'Private Journal' },
];

const EXAMPLE_PROMPTS = [
  'Read 25 pages of Linear Algebra',
  'Journal: Great deep work session on GATE OS today',
  'Played 3 rapid chess games',
  'Spent ₹120 on lunch, revise GATE Graph Theory, focus 45m',
];

export function QuickCaptureModal({
  open,
  onClose,
  assignments,
  quickTasks,
  registeredEvents,
  focusSessions,
  transactions = [],
  goals = [],
  currencySymbol = '₹',
  onConfirmItems,
}: QuickCaptureModalProps) {
  const [input, setInput] = useState('');
  const [drafts, setDrafts] = useState<QuickCaptureDraftItem[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [parseSourceNote, setParseSourceNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleParse = async (overrideInput?: string) => {
    const query = (overrideInput ?? input).trim();
    if (!query) return;

    setIsParsing(true);
    setParseSourceNote(null);

    const dupCtx = { assignments, quickTasks, registeredEvents, focusSessions, transactions, goals };

    // Always try AI first when online, seamlessly falling back to deterministic parser
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (isOnline) {
      try {
        const aiItems = await parseQuickCaptureWithAi(query);
        if (aiItems.length > 0) {
          const mapped: QuickCaptureDraftItem[] = aiItems.map((item, idx) => {
            const matchedGate = item.module === 'gate' ? matchGateTopic(item.title) : undefined;
            return {
              id: `qc_ai_${Date.now()}_${idx}`,
              title: item.title,
              module: item.module,
              dueDateIso: item.dueDateIso,
              dueTime: item.dueTime,
              durationMinutes:
                item.module === 'focus' ? item.durationMinutes || 25 : item.durationMinutes,
              amount: item.amount,
              transactionType: item.transactionType,
              financeCategory: item.financeCategory,
              goalDomain: item.goalDomain,
              targetValue: item.targetValue,
              goalUnit: item.goalUnit,
              chessGameCount: item.chessGameCount,
              chessTimeClass: item.chessTimeClass,
              bookTitle: item.bookTitle,
              bookPagesDelta: item.bookPagesDelta,
              journalMood: item.journalMood,
              notes: item.notes || '',
              gateTopicId: matchedGate?.id,
              confidence: item.confidence,
              missingFields: item.missingFields || [],
              source: 'ai',
              selected: true,
            };
          });
          setDrafts(attachDuplicateWarnings(mapped, dupCtx));
          setParseSourceNote('Parsed with Gemini AI — review & edit before saving.');
          setIsParsing(false);
          return;
        }
      } catch {
        // Silent graceful fallback to deterministic local parser below
      }
    }

    const fallbackItems = parseQuickCaptureDeterministic(query);
    setDrafts(attachDuplicateWarnings(fallbackItems, dupCtx));
    setParseSourceNote(
      isOnline
        ? 'Parsed locally (offline/fallback engine) — review & edit before saving.'
        : 'Offline mode — parsed locally with deterministic rules.'
    );
    setIsParsing(false);
  };

  const updateDraft = (id: string, patch: Partial<QuickCaptureDraftItem>) => {
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...patch };
        if (patch.module === 'gate' && !next.gateTopicId) {
          next.gateTopicId = matchGateTopic(next.title)?.id;
        }
        return next;
      })
    );
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((item) => item.id !== id));
  };

  const selectedReadyItems = drafts.filter((d) => d.selected && d.title.trim().length > 0);
  const actionableCount = selectedReadyItems.filter(
    (d) => !(d.module in UPCOMING_CAPTURE_MODULES)
  ).length;

  const handleConfirm = () => {
    if (selectedReadyItems.length === 0) return;
    onConfirmItems(selectedReadyItems);
    setInput('');
    setDrafts([]);
    setParseSourceNote(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] sm:pt-[11vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Universal Quick Capture"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-2xl rounded-2xl border border-slate-200/90 dark:border-sky-400/25 bg-white dark:bg-[#10192B] shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
          >
            {/* Command Input Header */}
            <div className="p-4 border-b border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E]">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <Command className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Universal Quick Capture
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                    Zero Silent Writes
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Quick Capture"
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleParse();
                }}
                className="flex items-center gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder='e.g. "Finish OS assignment tomorrow 5pm, revise GATE Graph Theory, focus 45m"'
                  maxLength={600}
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#10192B] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={isParsing || !input.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {isParsing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CornerDownLeft className="w-3.5 h-3.5" />
                  )}
                  <span>{isParsing ? 'Parsing...' : 'Preview'}</span>
                </button>
              </form>

              {/* Example quick chips when empty */}
              {drafts.length === 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">Try:</span>
                  {EXAMPLE_PROMPTS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        setInput(example);
                        void handleParse(example);
                      }}
                      className="text-[11px] px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#10192B] text-slate-600 dark:text-slate-300 hover:border-sky-400/50 transition-colors truncate max-w-full"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Extracted Editable Preview Cards */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {parseSourceNote && (
                <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 px-1">
                  {parseSourceNote.includes('Gemini') ? (
                    <Sparkles className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  ) : (
                    <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  )}
                  <span>{parseSourceNote}</span>
                </div>
              )}

              {drafts.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    Capture one or multiple actions in plain English.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Helios splits multi-intent lines, checks for duplicates, and lets you edit every
                    card before anything is saved.
                  </p>
                </div>
              ) : (
                drafts.map((item) => {
                  const upcomingMsg = UPCOMING_CAPTURE_MODULES[item.module];
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                        !item.selected
                          ? 'opacity-50 border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B111E]/40'
                          : upcomingMsg
                          ? 'border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/8'
                          : 'border-slate-200/90 dark:border-sky-400/20 bg-slate-50/60 dark:bg-[#0B111E]/90'
                      }`}
                    >
                      {/* Top Row: Select Checkbox + Editable Title + Confidence + Remove */}
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => updateDraft(item.id, { selected: !item.selected })}
                          aria-label={item.selected ? 'Deselect item' : 'Select item'}
                          className={`mt-1 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                            item.selected
                              ? 'bg-sky-600 dark:bg-sky-500 border-sky-600 dark:border-sky-500 text-white dark:text-slate-950'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {item.selected && <Check className="w-3 h-3" />}
                        </button>

                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) => updateDraft(item.id, { title: e.target.value })}
                          maxLength={180}
                          className="flex-1 min-w-0 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#10192B] text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                        />

                        <span
                          className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded shrink-0 ${
                            item.confidence === 'high'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : item.confidence === 'medium'
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {item.confidence}
                        </span>

                        <button
                          type="button"
                          onClick={() => removeDraft(item.id)}
                          aria-label="Remove parsed item"
                          className="p-1 text-slate-400 hover:text-rose-500 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Controls Row: Module, Date, Time / Duration, GATE Chapter */}
                      <div className="pl-6 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <select
                          value={item.module}
                          onChange={(e) =>
                            updateDraft(item.id, {
                              module: e.target.value as QuickCaptureModule,
                            })
                          }
                          aria-label="Target module"
                          className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-400"
                        >
                          {MODULE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>

                        {item.module === 'focus' ? (
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B]">
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <input
                              type="number"
                              min={5}
                              max={180}
                              value={item.durationMinutes || 25}
                              onChange={(e) =>
                                updateDraft(item.id, {
                                  durationMinutes: Math.max(5, Math.min(180, Number(e.target.value) || 25)),
                                })
                              }
                              aria-label="Duration in minutes"
                              className="w-14 bg-transparent text-slate-900 dark:text-white font-mono focus:outline-none"
                            />
                            <span className="text-slate-400 text-[11px]">min</span>
                          </div>
                        ) : item.module === 'gate' ? (
                          <select
                            value={item.gateTopicId || ''}
                            onChange={(e) =>
                              updateDraft(item.id, { gateTopicId: e.target.value || undefined })
                            }
                            aria-label="GATE chapter"
                            className="sm:col-span-2 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-400"
                          >
                            <option value="">Log to GATE Mistake / Study Note</option>
                            {GATE_SYLLABUS.map((t) => (
                              <option key={t.id} value={t.id}>
                                Schedule revision: {t.subject}
                              </option>
                            ))}
                          </select>
                        ) : item.module === 'finance' ? (
                          <>
                            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B]">
                              <span className="font-mono text-slate-400">{currencySymbol}</span>
                              <input
                                type="number"
                                step="0.01"
                                min={0.01}
                                value={item.amount ?? ''}
                                onChange={(e) =>
                                  updateDraft(item.id, {
                                    amount: e.target.value ? Number(e.target.value) : undefined,
                                  })
                                }
                                placeholder="Amount"
                                aria-label="Transaction amount"
                                className="w-full min-w-0 bg-transparent text-slate-900 dark:text-white font-mono focus:outline-none"
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <select
                                value={item.transactionType || 'expense'}
                                onChange={(e) => {
                                  const nextType = e.target.value as 'expense' | 'income';
                                  updateDraft(item.id, {
                                    transactionType: nextType,
                                    financeCategory: nextType === 'income' ? 'Allowance' : 'Food',
                                  });
                                }}
                                aria-label="Transaction type"
                                className="px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200"
                              >
                                <option value="expense">Expense</option>
                                <option value="income">Income</option>
                              </select>
                              <select
                                value={
                                  item.financeCategory ||
                                  (item.transactionType === 'income' ? 'Allowance' : 'Food')
                                }
                                onChange={(e) =>
                                  updateDraft(item.id, { financeCategory: e.target.value })
                                }
                                aria-label="Finance category"
                                className="flex-1 min-w-0 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200"
                              >
                                {(item.transactionType === 'income'
                                  ? INCOME_CATEGORIES
                                  : EXPENSE_CATEGORIES
                                ).map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </>
                        ) : item.module === 'goals' ? (
                          <>
                            <div className="flex items-center gap-1.5">
                              <select
                                value={item.goalDomain || 'personal'}
                                onChange={(e) =>
                                  updateDraft(item.id, { goalDomain: e.target.value })
                                }
                                aria-label="Goal domain"
                                className="flex-1 min-w-0 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200"
                              >
                                {GOAL_DOMAINS.map((d) => (
                                  <option key={d.id} value={d.id}>
                                    {d.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min={1}
                                max={1000000}
                                value={item.targetValue ?? 1}
                                onChange={(e) =>
                                  updateDraft(item.id, {
                                    targetValue: Math.max(1, Number(e.target.value) || 1),
                                  })
                                }
                                aria-label="Goal target value"
                                className="w-16 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-900 dark:text-white font-mono"
                              />
                            </div>
                            <input
                              type="date"
                              value={item.dueDateIso || ''}
                              onChange={(e) =>
                                updateDraft(item.id, { dueDateIso: e.target.value || undefined })
                              }
                              aria-label="Goal target date"
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono focus:outline-none focus:border-sky-400"
                            />
                          </>
                        ) : item.module === 'chess' ? (
                          <>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                max={50}
                                value={item.chessGameCount ?? 1}
                                onChange={(e) =>
                                  updateDraft(item.id, {
                                    chessGameCount: Math.max(
                                      1,
                                      Math.min(50, Number(e.target.value) || 1)
                                    ),
                                  })
                                }
                                aria-label="Chess games played"
                                className="w-16 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-900 dark:text-white font-mono"
                              />
                              <select
                                value={item.chessTimeClass || 'rapid'}
                                onChange={(e) =>
                                  updateDraft(item.id, {
                                    chessTimeClass: e.target
                                      .value as QuickCaptureDraftItem['chessTimeClass'],
                                  })
                                }
                                aria-label="Chess time control"
                                className="flex-1 min-w-0 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200"
                              >
                                <option value="rapid">Rapid</option>
                                <option value="blitz">Blitz</option>
                                <option value="bullet">Bullet</option>
                                <option value="daily">Daily</option>
                                <option value="classical">Classical</option>
                                <option value="other">Other</option>
                              </select>
                            </div>
                            <input
                              type="date"
                              value={item.dueDateIso || ''}
                              onChange={(e) =>
                                updateDraft(item.id, { dueDateIso: e.target.value || undefined })
                              }
                              aria-label="Chess session date"
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono focus:outline-none focus:border-sky-400"
                            />
                          </>
                        ) : item.module === 'library' ? (
                          <>
                            <input
                              type="text"
                              value={item.bookTitle || ''}
                              onChange={(e) =>
                                updateDraft(item.id, { bookTitle: e.target.value })
                              }
                              placeholder="Book title"
                              aria-label="Book title"
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-400"
                            />
                            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B]">
                              <span className="text-slate-400 text-[11px]">+</span>
                              <input
                                type="number"
                                min={0}
                                max={5000}
                                value={item.bookPagesDelta ?? ''}
                                onChange={(e) =>
                                  updateDraft(item.id, {
                                    bookPagesDelta: e.target.value
                                      ? Math.max(0, Math.min(5000, Number(e.target.value) || 0))
                                      : undefined,
                                  })
                                }
                                placeholder="Pages"
                                aria-label="Pages read"
                                className="w-full min-w-0 bg-transparent text-slate-900 dark:text-white font-mono focus:outline-none"
                              />
                              <span className="text-slate-400 text-[11px]">pages</span>
                            </div>
                          </>
                        ) : item.module === 'journal' ? (
                          <>
                            <select
                              value={item.journalMood || ''}
                              onChange={(e) =>
                                updateDraft(item.id, {
                                  journalMood: (e.target.value || undefined) as
                                    | JournalMood
                                    | undefined,
                                })
                              }
                              aria-label="Journal mood"
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200"
                            >
                              <option value="">No mood tag</option>
                              {JOURNAL_MOODS.map((m) => (
                                <option key={m.id} value={m.id}>
                                  Mood: {m.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="date"
                              value={item.dueDateIso || ''}
                              onChange={(e) =>
                                updateDraft(item.id, { dueDateIso: e.target.value || undefined })
                              }
                              aria-label="Journal date"
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono focus:outline-none focus:border-sky-400"
                            />
                          </>
                        ) : (
                          <>
                            <input
                              type="date"
                              value={item.dueDateIso || ''}
                              onChange={(e) =>
                                updateDraft(item.id, { dueDateIso: e.target.value || undefined })
                              }
                              aria-label="Date"
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono focus:outline-none focus:border-sky-400"
                            />
                            <input
                              type="time"
                              value={item.dueTime || ''}
                              onChange={(e) =>
                                updateDraft(item.id, { dueTime: e.target.value || undefined })
                              }
                              aria-label="Time"
                              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono focus:outline-none focus:border-sky-400"
                            />
                          </>
                        )}
                      </div>

                      {/* Warnings / Honest Scope Notices */}
                      {(item.duplicateWarning || upcomingMsg || item.missingFields.length > 0) && (
                        <div className="pl-6 space-y-1 text-[11px]">
                          {upcomingMsg && (
                            <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                              <Info className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {upcomingMsg} — switch module above to save now, or confirm to keep
                                noted in upcoming queue.
                              </span>
                            </p>
                          )}
                          {item.duplicateWarning && (
                            <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>{item.duplicateWarning}</span>
                            </p>
                          )}
                          {item.missingFields.length > 0 && !upcomingMsg && (
                            <p className="text-slate-500 dark:text-slate-400">
                              Note: {item.missingFields.join(' · ')}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-3 border-t border-slate-200/80 dark:border-sky-400/15 bg-slate-50/70 dark:bg-[#0B111E] flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Cmd/Ctrl + K · Esc to close
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedReadyItems.length === 0}
                  onClick={handleConfirm}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white disabled:opacity-40 transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    Confirm &amp; Save ({actionableCount}
                    {selectedReadyItems.length > actionableCount
                      ? ` + ${selectedReadyItems.length - actionableCount} queued`
                      : ''}
                    )
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
