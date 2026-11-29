import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { playSoftChime } from '../lib/notifications';

interface FocusTimerCardProps {
  soundEnabled: boolean;
  onSprintComplete: (minutes: number) => void;
}

const PRESETS = [
  { label: '25m Focus', minutes: 25 },
  { label: '15m Sprint', minutes: 15 },
  { label: '5m Break', minutes: 5 },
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

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);

  return (
    <section className="hud-panel rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B1221] p-5">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Focus Sprint
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Deep work timer, Boss
          </p>
        </div>
      </div>

      {/* Mode selector */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-transparent dark:border-sky-400/10 mb-5">
        {PRESETS.map((preset) => (
          <button
            key={preset.minutes}
            type="button"
            onClick={() => handleSelectPreset(preset.minutes)}
            className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedMinutes === preset.minutes
                ? 'bg-white dark:bg-sky-500/20 text-slate-900 dark:text-sky-200 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Circular HUD Arc Dial */}
      <div className="relative flex items-center justify-center py-2">
        <svg width="144" height="144" viewBox="0 0 144 144" className="transform -rotate-90">
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            strokeWidth="5"
            className="stroke-slate-100 dark:stroke-slate-800/90"
          />
          <circle
            cx="72"
            cy="72"
            r={radius + 8}
            fill="none"
            strokeWidth="1"
            strokeDasharray="6 6"
            className={`stroke-sky-500/35 ${isRunning ? 'kairo-ring-cw' : ''}`}
          />
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="stroke-sky-600 dark:stroke-sky-400 transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono tabular-nums text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </span>
          <span className="text-[11px] font-mono text-slate-400 dark:text-sky-300/70 mt-0.5">
            {isRunning ? 'In Focus' : secondsLeft === 0 ? 'Complete' : 'Ready'}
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
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap shrink-0"
        >
          {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          <span>{isRunning ? 'Pause' : secondsLeft === 0 ? 'Restart' : 'Start Focus'}</span>
        </button>
        <button
          type="button"
          onClick={handleReset}
          aria-label="Reset timer"
          className="p-2.5 rounded-lg border border-slate-200 dark:border-sky-400/20 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
}
