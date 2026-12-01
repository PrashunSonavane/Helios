import { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  Clock,
  Pencil,
  Play,
  Target,
  X,
} from 'lucide-react';
import { addDaysIso, getTodayIso } from '../data/gateSyllabus';
import { GOAL_DOMAINS } from '../lib/goalProgress';
import type { GoalDomain, ProposedAction } from '../types/goals';

interface ActionPreviewCardProps {
  action: ProposedAction;
  onApprove: (edited: ProposedAction) => void;
  onDismiss: (actionId: string) => void;
  executed?: boolean;
}

const KIND_META: Record<
  ProposedAction['kind'],
  { label: string; buttonLabel: string; icon: typeof Target; accent: string }
> = {
  create_goal: {
    label: 'Create Goal',
    buttonLabel: 'Approve & Create Goal',
    icon: Target,
    accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
  },
  schedule_calendar_block: {
    label: 'Schedule Calendar Block',
    buttonLabel: 'Preview & Schedule',
    icon: Calendar,
    accent: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
  },
  queue_focus_session: {
    label: 'Queue Focus Session',
    buttonLabel: 'Approve & Queue Focus',
    icon: Play,
    accent: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
  },
  create_academic_task: {
    label: 'Add Study Task',
    buttonLabel: 'Approve & Save Task',
    icon: BookOpen,
    accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  },
};

export function ActionPreviewCard({
  action,
  onApprove,
  onDismiss,
  executed = false,
}: ActionPreviewCardProps) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(action.title);
  const [domain, setDomain] = useState<GoalDomain>(action.domain || 'personal');
  const [dateIso, setDateIso] = useState(action.dateIso || addDaysIso(new Date(), 1));
  const [startTime, setStartTime] = useState(action.startTime || '18:00');
  const [durationMinutes, setDurationMinutes] = useState(action.durationMinutes || 45);
  const [targetValue, setTargetValue] = useState(action.targetValue || 5);
  const [unit, setUnit] = useState(action.unit || 'steps');

  const meta = KIND_META[action.kind];
  const Icon = meta.icon;

  const handleConfirm = () => {
    if (!title.trim()) return;
    onApprove({
      ...action,
      title: title.trim().slice(0, 140),
      domain: action.kind === 'create_goal' ? domain : action.domain,
      dateIso:
        action.kind === 'schedule_calendar_block' ||
        action.kind === 'create_academic_task' ||
        action.kind === 'create_goal'
          ? dateIso || getTodayIso()
          : undefined,
      startTime: action.kind === 'schedule_calendar_block' ? startTime || '18:00' : undefined,
      durationMinutes:
        action.kind === 'schedule_calendar_block' || action.kind === 'queue_focus_session'
          ? Math.max(10, Math.min(180, Number(durationMinutes) || 45))
          : undefined,
      targetValue:
        action.kind === 'create_goal' ? Math.max(1, Number(targetValue) || 1) : undefined,
      unit: action.kind === 'create_goal' ? unit.trim().slice(0, 28) || 'steps' : undefined,
    });
  };

  return (
    <div
      className={`rounded-xl border p-3.5 transition-colors ${
        executed
          ? 'border-emerald-500/30 bg-emerald-500/8'
          : 'border-slate-200/90 dark:border-sky-400/20 bg-slate-50/75 dark:bg-[#0B111E]/90'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className={`mt-0.5 p-1.5 rounded-lg border shrink-0 ${meta.accent}`}>
            <Icon className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {meta.label}
              </span>
              {action.kind === 'schedule_calendar_block' && (
                <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400">
                  · Opens Calendar Confirm
                </span>
              )}
            </div>
            {editing && !executed ? (
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={140}
                aria-label="Action title"
                className="mt-1 w-full px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
              />
            ) : (
              <p className="text-sm font-semibold text-slate-900 dark:text-white leading-snug mt-0.5">
                {title}
              </p>
            )}
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {action.reason}
            </p>
          </div>
        </div>

        {!executed && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              aria-label={editing ? 'Done editing' : 'Edit action details'}
              className="p-1.5 rounded-md text-slate-400 hover:text-sky-500 dark:hover:text-sky-300 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDismiss(action.id)}
              aria-label="Dismiss proposed action"
              className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Inline Editable Fields or Compact Summary */}
      {!executed && editing && (
        <div className="mt-3 pl-9 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          {action.kind === 'create_goal' && (
            <>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value as GoalDomain)}
                aria-label="Goal domain"
                className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200"
              >
                {GOAL_DOMAINS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  value={targetValue}
                  onChange={(e) => setTargetValue(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="Target value"
                  className="w-20 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-900 dark:text-white font-mono"
                />
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  maxLength={28}
                  aria-label="Unit"
                  className="flex-1 min-w-0 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-900 dark:text-white"
                />
              </div>
              <input
                type="date"
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                aria-label="Target date"
                className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono"
              />
            </>
          )}

          {action.kind === 'schedule_calendar_block' && (
            <>
              <input
                type="date"
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                aria-label="Schedule date"
                className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono"
              />
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                aria-label="Start time"
                className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono"
              />
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B]">
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="number"
                  min={15}
                  max={180}
                  value={durationMinutes}
                  onChange={(e) =>
                    setDurationMinutes(Math.max(15, Math.min(180, Number(e.target.value) || 45)))
                  }
                  aria-label="Duration minutes"
                  className="w-14 bg-transparent text-slate-900 dark:text-white font-mono focus:outline-none"
                />
                <span className="text-slate-400">min</span>
              </div>
            </>
          )}

          {action.kind === 'queue_focus_session' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B]">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="number"
                min={10}
                max={180}
                value={durationMinutes}
                onChange={(e) =>
                  setDurationMinutes(Math.max(10, Math.min(180, Number(e.target.value) || 45)))
                }
                aria-label="Focus duration minutes"
                className="w-16 bg-transparent text-slate-900 dark:text-white font-mono focus:outline-none"
              />
              <span className="text-slate-400">min sprint</span>
            </div>
          )}

          {action.kind === 'create_academic_task' && (
            <input
              type="date"
              value={dateIso}
              onChange={(e) => setDateIso(e.target.value)}
              aria-label="Due date"
              className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-800 dark:text-slate-200 font-mono"
            />
          )}
        </div>
      )}

      {/* Footer Metadata + Approve Button */}
      <div className="mt-3 pl-9 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {action.kind === 'schedule_calendar_block' && (
            <span>
              {dateIso} · {startTime} ({durationMinutes}m)
            </span>
          )}
          {action.kind === 'queue_focus_session' && <span>{durationMinutes}m focus block</span>}
          {action.kind === 'create_goal' && (
            <span>
              {domain} · Target {targetValue} {unit}
              {dateIso ? ` · by ${dateIso}` : ''}
            </span>
          )}
          {action.kind === 'create_academic_task' && <span>Due {dateIso || 'Flexible'}</span>}
        </div>

        {executed ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <Check className="w-3.5 h-3.5" />
            <span>
              {action.kind === 'schedule_calendar_block'
                ? 'Sent to Calendar Preview'
                : 'Approved & Executed'}
            </span>
          </span>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onDismiss(action.id)}
              className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!title.trim()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white disabled:opacity-40 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{meta.buttonLabel}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
