import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import type {
  Assignment,
  AssignmentSummary,
  CalendarDraft,
  CalendarEventItem,
  Course,
} from '../types/workspace';
import type { QuickAcademicTask, StudyBlockProposal } from '../types/focus';
import {
  buildDraftFromAssignment,
  formatDueDateDisplay,
  formatRelativeCountdown,
  getAssignmentUrgency,
  isAssignmentDone,
} from '../lib/dateUtils';
import {
  buildStudyProposalFromAssignment,
  buildStudyProposalFromQuickTask,
} from '../lib/studyPlanner';
import { playSoftChime } from '../lib/notifications';

type StatusFilter = 'pending' | 'overdue' | 'done' | 'all';

interface AssignmentsViewProps {
  courses: Course[];
  assignments: Assignment[];
  calendarEvents: CalendarEventItem[];
  quickTasks: QuickAcademicTask[];
  syncedSourceIds: Set<string>;
  summaries: Record<string, AssignmentSummary>;
  summarizingIds: Record<string, boolean>;
  summaryErrors: Record<string, string>;
  isLoading: boolean;
  soundEnabled: boolean;
  onSummarizeAssignment: (assignment: Assignment) => void;
  onRequestCalendarCreate: (draft: CalendarDraft) => void;
  onPlanStudyBlock: (proposal: StudyBlockProposal) => void;
  onToggleQuickTask: (id: string) => void;
  onDeleteQuickTask: (id: string) => void;
  onRefresh: () => void;
}

const STEP_STORAGE_KEY = 'kairo_assignment_steps_v1';

function loadStepChecks(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STEP_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function AssignmentsView({
  courses,
  assignments,
  calendarEvents,
  quickTasks,
  syncedSourceIds,
  summaries,
  summarizingIds,
  summaryErrors,
  isLoading,
  soundEnabled,
  onSummarizeAssignment,
  onRequestCalendarCreate,
  onPlanStudyBlock,
  onToggleQuickTask,
  onDeleteQuickTask,
  onRefresh,
}: AssignmentsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [stepChecks, setStepChecks] = useState<Record<string, boolean>>(loadStepChecks);

  const now = new Date();

  const toggleStepCheck = (assignmentId: string, stepIndex: number) => {
    const key = `${assignmentId}:${stepIndex}`;
    setStepChecks((prev) => {
      const nextVal = !prev[key];
      if (nextVal && soundEnabled) {
        playSoftChime('complete');
      }
      const next = { ...prev, [key]: nextVal };
      try {
        localStorage.setItem(STEP_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assignments.filter((a) => {
      if (courseFilter !== 'all' && a.courseId !== courseFilter) return false;

      const urgency = getAssignmentUrgency(a, now);
      if (statusFilter === 'pending' && urgency === 'done') return false;
      if (statusFilter === 'overdue' && urgency !== 'overdue') return false;
      if (statusFilter === 'done' && urgency !== 'done') return false;

      if (q) {
        const hay = `${a.title} ${a.courseName} ${a.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [assignments, courseFilter, statusFilter, searchQuery]);

  const counts = useMemo(() => {
    let pending = 0;
    let overdue = 0;
    let done = 0;
    for (const a of assignments) {
      const u = getAssignmentUrgency(a, now);
      if (u === 'done') done++;
      else {
        pending++;
        if (u === 'overdue') overdue++;
      }
    }
    return { pending, overdue, done, all: assignments.length };
  }, [assignments]);

  const statusLabel = (a: Assignment): { text: string; className: string } => {
    const u = getAssignmentUrgency(a, now);
    if (u === 'done') {
      return {
        text: a.submissionState === 'RETURNED' ? 'Graded / Returned' : 'Turned In',
        className: 'text-emerald-700 dark:text-emerald-400',
      };
    }
    if (u === 'overdue') {
      return { text: 'Overdue', className: 'text-red-600 dark:text-red-400 font-semibold' };
    }
    if (u === 'urgent') {
      return { text: 'Due Soon', className: 'text-amber-600 dark:text-amber-400 font-semibold' };
    }
    return { text: 'Assigned', className: 'text-slate-600 dark:text-slate-400' };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Classroom Assignments
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {courses.length} active course{courses.length === 1 ? '' : 's'} ·{' '}
            <span className="font-mono tabular-nums">{counts.pending}</span> pending ·{' '}
            <span className="font-mono tabular-nums">{counts.done}</span> completed
          </p>
        </div>

        {/* Status Segmented Control */}
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
          {(
            [
              { id: 'pending', label: `Pending (${counts.pending})` },
              { id: 'overdue', label: `Overdue (${counts.overdue})` },
              { id: 'done', label: `Done (${counts.done})` },
              { id: 'all', label: `All (${counts.all})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                statusFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search assignments, courses, or instructions..."
            className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <select
          aria-label="Filter by course"
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600 sm:max-w-[260px]"
        >
          <option value="all">All Courses ({courses.length})</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Assignment Rows */}
      <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
        {isLoading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="px-6 py-4 animate-pulse flex items-center justify-between gap-4">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-2/5 rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
                <div className="h-8 w-28 rounded-lg bg-slate-100 dark:bg-slate-800" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              {assignments.length === 0
                ? 'No Google Classroom assignments found'
                : 'No assignments match your current filter'}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {assignments.length === 0
                ? 'Active courses and published coursework from your Google Classroom account will appear here once synced.'
                : 'Try switching the status tab or clearing your course search.'}
            </p>
            {assignments.length === 0 ? (
              <button
                type="button"
                onClick={onRefresh}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors"
              >
                Sync Classroom Now
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCourseFilter('all');
                  setStatusFilter('all');
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((assignment) => {
              const isExpanded = expandedId === assignment.id;
              const done = isAssignmentDone(assignment);
              const status = statusLabel(assignment);
              const isSynced = syncedSourceIds.has(`assignment:${assignment.id}`);
              const summary = summaries[assignment.id];
              const isSummarizing = Boolean(summarizingIds[assignment.id]);
              const summaryErr = summaryErrors[assignment.id];

              return (
                <div key={assignment.id} className="transition-colors">
                  <div className="px-5 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/35">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : assignment.id)}
                      className="text-left flex-1 min-w-0 focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-semibold truncate ${
                            done
                              ? 'text-slate-500 dark:text-slate-400 line-through'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {assignment.title}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {assignment.courseName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={status.className}>{status.text}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatDueDateDisplay(assignment.dueDateIso, assignment.hasDueTime)}
                        </span>
                        {!done && assignment.dueDateIso && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {formatRelativeCountdown(assignment.dueDateIso, now)}
                            </span>
                          </>
                        )}
                        {assignment.maxPoints != null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {assignment.assignedGrade != null
                                ? `${assignment.assignedGrade}/${assignment.maxPoints} pts`
                                : `${assignment.maxPoints} pts`}
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!done && (
                        <button
                          type="button"
                          onClick={() =>
                            onPlanStudyBlock(
                              buildStudyProposalFromAssignment(assignment, calendarEvents)
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 transition-colors whitespace-nowrap shrink-0"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>Plan Block</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setExpandedId(assignment.id);
                          if (!summary && !isSummarizing) {
                            onSummarizeAssignment(assignment);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>{summary ? 'View Summary' : 'Summarize'}</span>
                      </button>

                      {isSynced ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 px-2.5 py-1.5 whitespace-nowrap shrink-0">
                          <CalendarCheck2 className="w-3.5 h-3.5" />
                          Synced
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onRequestCalendarCreate(buildDraftFromAssignment(assignment))
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>Add to Calendar</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : assignment.id)}
                        aria-label={isExpanded ? 'Collapse details' : 'Expand details'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Inline Details & AI Breakdown */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="px-5 sm:px-6 pb-5 pt-2 bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800/80 space-y-4"
                      >
                        {/* AI Summary Block */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Quick Breakdown
                            </p>
                            {!summary && !isSummarizing && (
                              <button
                                type="button"
                                onClick={() => onSummarizeAssignment(assignment)}
                                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                Generate summary
                              </button>
                            )}
                          </div>

                          {isSummarizing ? (
                            <div className="space-y-2 animate-pulse">
                              <div className="h-3.5 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
                              <div className="h-3.5 w-1/2 bg-slate-200 dark:bg-slate-800 rounded" />
                            </div>
                          ) : summaryErr ? (
                            <p className="text-xs text-red-600 dark:text-red-400">{summaryErr}</p>
                          ) : summary ? (
                            <div className="space-y-3">
                              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                                {summary.tldr}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Deliverable:{' '}
                                <span className="text-slate-800 dark:text-slate-200 font-medium">
                                  {summary.keyDeliverable}
                                </span>{' '}
                                · Estimated time:{' '}
                                <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 font-medium">
                                  ~{summary.estimatedMinutes} min
                                </span>
                              </p>

                              {summary.actionSteps.length > 0 && (
                                <ul className="space-y-2 pt-1">
                                  {summary.actionSteps.map((step, idx) => {
                                    const checked = Boolean(stepChecks[`${assignment.id}:${idx}`]);
                                    return (
                                      <li key={idx}>
                                        <button
                                          type="button"
                                          onClick={() => toggleStepCheck(assignment.id, idx)}
                                          className="flex items-start gap-2.5 text-left text-sm group w-full"
                                        >
                                          <span
                                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                              checked
                                                ? 'bg-blue-600 border-blue-600 text-white'
                                                : 'border-slate-300 dark:border-slate-600 group-hover:border-blue-500'
                                            }`}
                                          >
                                            {checked && <Check className="w-3 h-3" />}
                                          </span>
                                          <span
                                            className={
                                              checked
                                                ? 'line-through text-slate-400 dark:text-slate-500'
                                                : 'text-slate-700 dark:text-slate-300'
                                            }
                                          >
                                            {step}
                                          </span>
                                        </button>
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                            </div>
                          ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Click Summarize to extract key deliverables, estimated study time, and
                              a step-by-step checklist.
                            </p>
                          )}
                        </div>

                        {/* Original Description */}
                        {assignment.description && (
                          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800">
                            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              Original Instructions
                            </p>
                            <p className="text-sm text-slate-600 dark:text-slate-400 whitespace-pre-line leading-relaxed max-w-3xl">
                              {assignment.description}
                            </p>
                          </div>
                        )}

                        {/* Materials & External Link */}
                        <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-4">
                            {assignment.materials.map((m, i) => (
                              <a
                                key={i}
                                href={m.url || '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span className="max-w-[220px] truncate">{m.title}</span>
                              </a>
                            ))}
                          </div>
                          {assignment.alternateLink && (
                            <a
                              href={assignment.alternateLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                            >
                              <span>Open in Google Classroom</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Distinct Section for Quick Capture Academic Tasks (never mixed into verified Classroom records) */}
      {quickTasks.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B1221] overflow-hidden">
          <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200/80 dark:border-sky-400/15 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Quick Capture Study Tasks
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Personal academic tasks captured via Cmd/Ctrl + K (kept separate from synced Google Classroom coursework).
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {quickTasks.filter((t) => !t.completed).length} open
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {quickTasks.map((task) => (
              <div
                key={task.id}
                className="px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleQuickTask(task.id)}
                    aria-label={task.completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
                    className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                      task.completed
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'border-slate-300 dark:border-slate-600 hover:border-sky-500'
                    }`}
                  >
                    {task.completed && <Check className="w-3 h-3" />}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium truncate ${
                        task.completed
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                      {task.dueDateIso
                        ? `Due ${formatDueDateDisplay(task.dueDateIso, task.hasDueTime)}`
                        : 'No deadline set'}
                      {task.notes ? ` · ${task.notes}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pl-7 sm:pl-0 shrink-0">
                  {!task.completed && (
                    <button
                      type="button"
                      onClick={() =>
                        onPlanStudyBlock(buildStudyProposalFromQuickTask(task, calendarEvents))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-500/15 transition-colors whitespace-nowrap"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>Plan Block</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteQuickTask(task.id)}
                    aria-label={`Delete ${task.title}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
