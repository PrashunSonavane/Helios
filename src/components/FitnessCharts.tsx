import { useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, PieChart, TrendingUp } from 'lucide-react';
import {
  WORKOUT_FORMAT_LABELS,
  buildExerciseProgressionSeries,
  type FitnessAnalyticsSummary,
} from '../lib/fitnessAnalytics';
import type { WorkoutRecord } from '../types/fitness';

interface FitnessChartsProps {
  workouts: WorkoutRecord[];
  analytics: FitnessAnalyticsSummary;
}

export function FitnessCharts({ workouts, analytics }: FitnessChartsProps) {
  const trackable = analytics.trackableExercises;
  const [selectedKey, setSelectedKey] = useState<string>(() =>
    trackable[0] ? `${trackable[0].format}:${trackable[0].name}` : ''
  );

  // Keep selection synced if workouts change or first workout is logged
  useEffect(() => {
    if (trackable.length === 0) {
      if (selectedKey !== '') setSelectedKey('');
      return;
    }
    const stillExists = trackable.some((t) => `${t.format}:${t.name}` === selectedKey);
    if (!stillExists) {
      setSelectedKey(`${trackable[0].format}:${trackable[0].name}`);
    }
  }, [trackable, selectedKey]);

  const selectedTrackable = useMemo(() => {
    return trackable.find((t) => `${t.format}:${t.name}` === selectedKey) || trackable[0] || null;
  }, [trackable, selectedKey]);

  const progressionSeries = useMemo(() => {
    if (!selectedTrackable) return [];
    return buildExerciseProgressionSeries(
      workouts,
      selectedTrackable.name,
      selectedTrackable.format
    );
  }, [workouts, selectedTrackable]);

  const maxWeeklyMin = useMemo(() => {
    return Math.max(30, ...analytics.weeklyBars.map((b) => b.durationMinutes));
  }, [analytics.weeklyBars]);

  // SVG Donut geometry
  const donutRadius = 46;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutSegments = useMemo(() => {
    const total = analytics.categoryBreakdown.reduce((sum, s) => sum + s.count, 0);
    if (total === 0) return [];
    let offset = 0;
    return analytics.categoryBreakdown.map((slice) => {
      const length = (slice.count / total) * donutCircumference;
      const seg = {
        ...slice,
        dashArray: `${Math.max(0, length - 1.5)} ${donutCircumference}`,
        dashOffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [analytics.categoryBreakdown, donutCircumference]);

  // SVG Line Chart geometry
  const lineChart = useMemo(() => {
    if (progressionSeries.length < 2) return null;
    const width = 380;
    const height = 148;
    const padX = 24;
    const padTop = 18;
    const padBottom = 26;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;

    const values = progressionSeries.map((p) => p.value);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const range = maxVal - minVal || Math.max(1, maxVal * 0.2);
    const yMin = Math.max(0, minVal - range * 0.15);
    const yMax = maxVal + range * 0.15;
    const ySpan = yMax - yMin || 1;

    const coords = progressionSeries.map((pt, idx) => {
      const x =
        progressionSeries.length === 1
          ? padX + plotW / 2
          : padX + (idx / (progressionSeries.length - 1)) * plotW;
      const y = padTop + plotH - ((pt.value - yMin) / ySpan) * plotH;
      return { x, y, pt };
    });

    const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPath = `M ${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${coords
      .map((c) => `L ${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(' ')} L ${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)} Z`;

    return { width, height, padX, padTop, plotH, coords, polylinePoints, areaPath, minVal, maxVal };
  }, [progressionSeries]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* 1. Weekly Activity Bar Chart */}
      <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              7-Day Activity
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            {analytics.weeklyDurationMinutes}m total
          </span>
        </div>

        {analytics.weeklyWorkoutCount === 0 ? (
          <div className="flex-1 min-h-[164px] flex flex-col items-center justify-center text-center px-3">
            <Activity className="w-6 h-6 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No sessions logged in the past 7 days
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              Log your first workout to populate your rolling weekly cadence.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-end pt-2">
            <div className="grid grid-cols-7 gap-2 items-end h-[142px] px-1">
              {analytics.weeklyBars.map((bar) => {
                const heightPct =
                  bar.durationMinutes > 0
                    ? Math.max(12, Math.round((bar.durationMinutes / maxWeeklyMin) * 100))
                    : 4;
                return (
                  <div
                    key={bar.dateKey}
                    className="flex flex-col items-center justify-end h-full gap-1.5 group"
                    title={`${bar.dateKey}: ${bar.durationMinutes} min (${bar.workoutCount} session${bar.workoutCount === 1 ? '' : 's'})`}
                  >
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {bar.durationMinutes > 0 ? `${bar.durationMinutes}m` : ''}
                    </span>
                    <div className="w-full flex-1 flex items-end justify-center">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className={`w-full max-w-[26px] rounded-t-md transition-all ${
                          bar.durationMinutes === 0
                            ? 'bg-slate-100 dark:bg-slate-800/80'
                            : bar.isToday
                            ? 'bg-sky-500 dark:bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.28)]'
                            : 'bg-sky-500/55 dark:bg-sky-400/50 group-hover:bg-sky-500/80 dark:group-hover:bg-sky-400/80'
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-mono uppercase ${
                        bar.isToday
                          ? 'text-sky-600 dark:text-sky-400 font-semibold'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {bar.dayLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 2. Exercise Progression Line Chart (Unit-Safe) */}
      <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 min-w-0">
            <TrendingUp className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
              Exercise Progression
            </h3>
          </div>
          {trackable.length > 0 && (
            <select
              value={selectedKey}
              onChange={(e) => setSelectedKey(e.target.value)}
              aria-label="Select exercise for progression chart"
              className="text-[11px] max-w-[148px] truncate px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B111E] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-400"
            >
              {trackable.map((item) => (
                <option key={`${item.format}:${item.name}`} value={`${item.format}:${item.name}`}>
                  {item.name} ({item.sessionsCount})
                </option>
              ))}
            </select>
          )}
        </div>

        {trackable.length === 0 ? (
          <div className="flex-1 min-h-[164px] flex flex-col items-center justify-center text-center px-3">
            <TrendingUp className="w-6 h-6 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No exercise history yet
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              Strength weights (kg), cardio distance (km), and bodyweight reps are tracked separately.
            </p>
          </div>
        ) : progressionSeries.length < 2 ? (
          <div className="flex-1 min-h-[164px] flex flex-col items-center justify-center text-center px-3">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              {selectedTrackable?.name}
            </p>
            {progressionSeries[0] ? (
              <p className="mt-1 font-mono text-lg font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                {progressionSeries[0].value} {progressionSeries[0].unitLabel}
              </p>
            ) : null}
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 max-w-[240px]">
              Log this exercise at least twice to view its progression line chart.
            </p>
          </div>
        ) : lineChart ? (
          <div className="flex-1 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
              <span>
                {selectedTrackable ? WORKOUT_FORMAT_LABELS[selectedTrackable.format] : ''}
              </span>
              <span className="text-sky-600 dark:text-sky-400 tabular-nums">
                Latest: {progressionSeries[progressionSeries.length - 1].value}{' '}
                {progressionSeries[progressionSeries.length - 1].unitLabel}
              </span>
            </div>
            <svg
              viewBox={`0 0 ${lineChart.width} ${lineChart.height}`}
              className="w-full h-[144px] overflow-visible"
              role="img"
              aria-label={`Progression chart for ${selectedTrackable?.name || 'exercise'}`}
            >
              <defs>
                <linearGradient id="helios-prog-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {/* Subtle horizontal reference lines */}
              {[0, 0.5, 1].map((frac) => {
                const y = lineChart.padTop + frac * lineChart.plotH;
                return (
                  <line
                    key={frac}
                    x1={lineChart.padX}
                    x2={lineChart.width - lineChart.padX}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                );
              })}
              <path d={lineChart.areaPath} fill="url(#helios-prog-grad)" />
              <polyline
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={lineChart.polylinePoints}
              />
              {lineChart.coords.map((c, idx) => (
                <g key={`${c.pt.dateIso}-${idx}`}>
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r="3.8"
                    className="fill-white dark:fill-[#0B111E] stroke-sky-500 dark:stroke-sky-400"
                    strokeWidth="2"
                  >
                    <title>
                      {`${c.pt.dateIso}: ${c.pt.value} ${c.pt.unitLabel}${
                        c.pt.secondaryValue
                          ? ` (${c.pt.secondaryValue} ${selectedTrackable?.format === 'strength' ? 'kg vol' : 'min'})`
                          : ''
                      }`}
                    </title>
                  </circle>
                  {(idx === 0 ||
                    idx === lineChart.coords.length - 1 ||
                    (lineChart.coords.length <= 5 && idx > 0)) && (
                    <text
                      x={c.x}
                      y={lineChart.height - 6}
                      textAnchor="middle"
                      className="fill-slate-400 dark:fill-slate-500 text-[9px] font-mono"
                    >
                      {c.pt.label}
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
        ) : null}
      </div>

      {/* 3. Muscle Group / Category Donut Chart */}
      <div className="rounded-xl border border-slate-200/80 dark:border-sky-400/15 bg-white dark:bg-[#10192B] p-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <PieChart className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Training Split
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            By logged exercises
          </span>
        </div>

        {donutSegments.length === 0 ? (
          <div className="flex-1 min-h-[164px] flex flex-col items-center justify-center text-center px-3">
            <PieChart className="w-6 h-6 text-slate-300 dark:text-slate-600 mb-2" />
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              No category distribution yet
            </p>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
              Strength muscle groups, cardio, and mobility entries appear here once logged.
            </p>
          </div>
        ) : (
          <div className="flex-1 flex items-center gap-4">
            <div className="relative w-[116px] h-[116px] shrink-0">
              <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r={donutRadius}
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-100 dark:text-slate-800/80"
                  strokeWidth="12"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.group}
                    cx="60"
                    cy="60"
                    r={donutRadius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                    strokeLinecap="butt"
                  >
                    <title>{`${seg.label}: ${seg.count} (${seg.percentage}%)`}</title>
                  </circle>
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                  {analytics.totalWorkouts}
                </span>
                <span className="text-[9px] font-mono uppercase tracking-wider text-slate-400">
                  sessions
                </span>
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
              {analytics.categoryBreakdown.slice(0, 6).map((slice) => (
                <div
                  key={slice.group}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: slice.color }}
                    />
                    <span className="text-slate-700 dark:text-slate-200 truncate">
                      {slice.label}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {slice.percentage}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
