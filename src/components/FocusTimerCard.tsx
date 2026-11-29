import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { playSoftChime } from '../lib/notifications';

interface FocusTimerCardProps {
  soundEnabled: boolean;
  onSprintComplete: (minutes: number) => void;
}

const PRESETS = [
  { label: '25m', minutes: 25 },
  { label: '15m', minutes: 15 },
  { label: '5m', minutes: 5 },
];

export function FocusTimerCard({ soundEnabled, onSprintComplete }: FocusTimerCardProps) {
  const [selectedMinutes, setSelectedMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          if (soundEnabled) {
            playSoftChime('complete');
          }
          onSprintComplete(selectedMinutes);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning, selectedMinutes, soundEnabled, onSprintComplete]);

  const handleSelectPreset = (mins: number) => {
    setIsRunning(false);
    setSelectedMinutes(mins);
    setSecondsLeft(mins * 60);
  };

  const handleReset = () => {
    setIsRunning(false);
    setSecondsLeft(selectedMinutes * 60);
  };

  const totalSeconds = selectedMinutes * 60;
  const progressRatio = totalSeconds > 0 ? (totalSeconds - secondsLeft) / totalSeconds : 0;
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);

  return (
    <section className="hud-panel hud-surface rounded-xl border border-slate-200/90 dark:border-cyan-400/20 p-5">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Focus Sprint
        </h3>

        {/* Compact inline mode selector */}
        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900/90 border border-slate-200/70 dark:border-cyan-400/15">
          {PRESETS.map((preset) => (
            <button
              key={preset.minutes}
              type="button"
              onClick={() => handleSelectPreset(preset.minutes)}
              className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedMinutes === preset.minutes
                  ? 'bg-white dark:bg-cyan-400/20 text-slate-900 dark:text-cyan-200 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Circular Stark Arc Dial */}
      <div className="relative flex items-center justify-center py-1">
        <svg
          width="152"
          height="152"
          viewBox="0 0 152 152"
          className="transform -rotate-90 kairo-core-halo"
        >
          {/* Outer precision degree ring */}
          <circle
            cx="76"
            cy="76"
            r={radius + 11}
            fill="none"
            strokeWidth="1"
            strokeDasharray="2 7"
            className={`stroke-sky-500/35 dark:stroke-cyan-400/35 ${
              isRunning ? 'kairo-ring-cw' : ''
            }`}
          />
          {/* Segmented telemetry arc */}
          <circle
            cx="76"
            cy="76"
            r={radius + 6}
            fill="none"
            strokeWidth="1"
            strokeDasharray="18 14"
            className={`stroke-sky-500/25 dark:stroke-cyan-300/30 ${
              isRunning ? 'kairo-ring-ccw' : ''
            }`}
          />
          {/* Base track */}
          <circle
            cx="76"
            cy="76"
            r={radius}
            fill="none"
            strokeWidth="4.5"
            className="stroke-slate-100 dark:stroke-slate-800/90"
          />
          {/* Luminous progress arc */}
          <circle
            cx="76"
            cy="76"
            r={radius}
            fill="none"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="stroke-sky-600 dark:stroke-cyan-400 transition-[stroke-dashoffset] duration-300"
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono tabular-nums text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </span>
          <span className="text-[11px] font-mono text-slate-500 dark:text-cyan-300/75 mt-0.5">
            {isRunning ? 'Active Sprint' : secondsLeft === 0 ? 'Complete' : 'Standby'}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (secondsLeft === 0) {
              setSecondsLeft(selectedMinutes * 60);
            }
            setIsRunning((prev) => !prev);
          }}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white transition-colors whitespace-nowrap shrink-0"
        >
          {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isRunning ? 'Pause' : secondsLeft === 0 ? 'Restart' : 'Start Focus'}</span>
        </button>
        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset focus timer"
          className="p-2 rounded-lg border border-slate-200 dark:border-cyan-400/20 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-cyan-400/10 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
}
