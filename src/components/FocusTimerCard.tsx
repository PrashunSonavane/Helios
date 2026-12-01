import { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Link2,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { GATE_SYLLABUS } from '../data/gateSyllabus';
import { isAssignmentDone } from '../lib/dateUtils';
import {
  DEFAULT_FOCUS_TARGET,
  getSpotifyEmbedUrl,
  type useFocusTimer,
} from '../hooks/useFocusTimer';
import type { FocusTarget } from '../types/focus';
import type { Assignment } from '../types/workspace';

type FocusController = ReturnType<typeof useFocusTimer>;
type FocusCardTab = 'timer' | 'stats' | 'audio';

interface FocusTimerCardProps {
  focus: FocusController;
  assignments: Assignment[];
}

const PRESETS = [
  { label: '15m', minutes: 15 },
  { label: '25m', minutes: 25 },
  { label: '45m', minutes: 45 },
  { label: '50m', minutes: 50 },
];

export function FocusTimerCard({ focus, assignments }: FocusTimerCardProps) {
  const [activeTab, setActiveTab] = useState<FocusCardTab>('timer');
  const [showTargetPicker, setShowTargetPicker] = useState(false);
  const [customLabelInput, setCustomLabelInput] = useState('');

  // External Spotify launcher state
  const [showAddPlaylist, setShowAddPlaylist] = useState(false);
  const [playlistTitle, setPlaylistTitle] = useState('');
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [embeddedPlaylistId, setEmbeddedPlaylistId] = useState<string | null>(null);

  const pendingAssignments = assignments.filter((a) => !isAssignmentDone(a)).slice(0, 8);

  const { snapshot, secondsLeft, progressRatio, isRunning, analytics, playlists } = focus;
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);

  const handleApplyTarget = (target: FocusTarget) => {
    focus.setTarget(target);
    setShowTargetPicker(false);
  };

  const handleAddPlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    const err = focus.addCustomPlaylist(playlistTitle, playlistUrl);
    if (err) {
      setPlaylistError(err);
      return;
    }
    setPlaylistTitle('');
    setPlaylistUrl('');
    setPlaylistError(null);
    setShowAddPlaylist(false);
  };

  const embeddedPlaylist = playlists.find((p) => p.id === embeddedPlaylistId);
  const embedSrc = embeddedPlaylist ? getSpotifyEmbedUrl(embeddedPlaylist.url) : null;

  return (
    <section className="hud-panel hud-surface rounded-xl border border-slate-200/90 dark:border-sky-400/20 p-5">
      {/* Header + Compact Mode Switcher */}
      <div className="flex items-center justify-between gap-2 mb-3.5">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Focus Engine
          </h3>
          <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Today: {analytics.todayMinutes}m · {analytics.todayCount} sprint
            {analytics.todayCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B111E] border border-slate-200/70 dark:border-sky-400/15">
          <button
            type="button"
            onClick={() => setActiveTab('timer')}
            aria-label="Timer view"
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
              activeTab === 'timer'
                ? 'bg-white dark:bg-sky-500/20 text-slate-900 dark:text-sky-200 shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Timer className="w-3 h-3" />
            <span>Dial</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            aria-label="Focus stats and history"
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
              activeTab === 'stats'
                ? 'bg-white dark:bg-sky-500/20 text-slate-900 dark:text-sky-200 shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="w-3 h-3" />
            <span>Stats</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audio')}
            aria-label="Focus soundscapes and Spotify launcher"
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors ${
              activeTab === 'audio'
                ? 'bg-white dark:bg-sky-500/20 text-slate-900 dark:text-sky-200 shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Music2 className="w-3 h-3" />
            <span>Audio</span>
          </button>
        </div>
      </div>

      {/* TAB 1: TIMESTAMP-ACCURATE ARC DIAL */}
      {activeTab === 'timer' && (
        <div>
          {/* Linked Task / GATE Chapter Selector Row */}
          <div className="mb-3">
            <button
              type="button"
              onClick={() => setShowTargetPicker((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-slate-200/90 dark:border-sky-400/18 bg-slate-50/80 dark:bg-[#0B111E]/85 text-left hover:border-sky-400/50 transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                  {snapshot.target.label}
                </span>
              </span>
              <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400 shrink-0">
                {snapshot.target.kind === 'untethered'
                  ? 'Link'
                  : snapshot.target.kind === 'gate'
                  ? 'GATE'
                  : snapshot.target.kind === 'assignment'
                  ? 'Task'
                  : 'Custom'}
              </span>
            </button>

            {showTargetPicker && (
              <div className="mt-2 p-3 rounded-lg border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B111E] space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    Link session target
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTargetPicker(false)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    aria-label="Close target selector"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Custom label input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!customLabelInput.trim()) return;
                    handleApplyTarget({ kind: 'custom', label: customLabelInput.trim() });
                    setCustomLabelInput('');
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={customLabelInput}
                    onChange={(e) => setCustomLabelInput(e.target.value)}
                    placeholder="Custom focus label..."
                    maxLength={120}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#10192B] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 rounded-md bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 font-medium text-[11px]"
                  >
                    Set
                  </button>
                </form>

                {/* Untethered option */}
                <button
                  type="button"
                  onClick={() => handleApplyTarget(DEFAULT_FOCUS_TARGET)}
                  className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-600 dark:text-slate-300"
                >
                  Untethered — Deep Focus
                </button>

                {/* Pending Assignments */}
                {pendingAssignments.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      Assignments
                    </p>
                    <div className="max-h-24 overflow-y-auto space-y-0.5">
                      {pendingAssignments.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() =>
                            handleApplyTarget({
                              kind: 'assignment',
                              id: a.id,
                              label: a.title,
                              courseOrTrack: a.courseName,
                            })
                          }
                          className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 truncate"
                        >
                          {a.title}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* GATE CS & DA Chapters */}
                <div className="space-y-1">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    GATE CS &amp; DA Chapters
                  </p>
                  <div className="max-h-24 overflow-y-auto space-y-0.5">
                    {GATE_SYLLABUS.map((topic) => (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() =>
                          handleApplyTarget({
                            kind: 'gate',
                            id: topic.id,
                            label: `GATE · ${topic.subject}`,
                            courseOrTrack: topic.track.toUpperCase(),
                          })
                        }
                        className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800/80 text-slate-800 dark:text-slate-200 truncate"
                      >
                        {topic.subject}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Preset duration strip */}
          <div className="flex items-center justify-center gap-1 mb-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.minutes}
                type="button"
                onClick={() => focus.selectDuration(preset.minutes)}
                className={`px-2.5 py-1 text-[11px] font-mono font-medium rounded-md transition-colors ${
                  snapshot.durationMinutes === preset.minutes
                    ? 'bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-200 ring-1 ring-inset ring-sky-300/60 dark:ring-sky-400/35'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Circular Arc Dial */}
          <div className="relative flex items-center justify-center py-1">
            <svg
              width="152"
              height="152"
              viewBox="0 0 152 152"
              className="transform -rotate-90 kairo-core-halo"
            >
              <circle
                cx="76"
                cy="76"
                r={radius + 11}
                fill="none"
                strokeWidth="1"
                strokeDasharray="2 7"
                className={`stroke-sky-500/30 dark:stroke-sky-400/30 ${
                  isRunning ? 'kairo-ring-cw' : ''
                }`}
              />
              <circle
                cx="76"
                cy="76"
                r={radius + 6}
                fill="none"
                strokeWidth="1"
                strokeDasharray="18 14"
                className={`stroke-sky-500/20 dark:stroke-cyan-300/25 ${
                  isRunning ? 'kairo-ring-ccw' : ''
                }`}
              />
              <circle
                cx="76"
                cy="76"
                r={radius}
                fill="none"
                strokeWidth="4.5"
                className="stroke-slate-100 dark:stroke-slate-800/90"
              />
              <circle
                cx="76"
                cy="76"
                r={radius}
                fill="none"
                strokeWidth="4.5"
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
              <span className="text-[11px] font-mono text-slate-500 dark:text-sky-300/80 mt-0.5">
                {isRunning
                  ? 'Synced · Active'
                  : snapshot.status === 'paused'
                  ? 'Paused'
                  : snapshot.status === 'completed'
                  ? 'Sprint Logged'
                  : 'Ready'}
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="mt-3.5 flex items-center gap-2">
            <button
              type="button"
              onClick={focus.toggleStartPause}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 text-white transition-colors whitespace-nowrap shrink-0"
            >
              {isRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>
                {isRunning
                  ? 'Pause'
                  : snapshot.status === 'paused'
                  ? 'Resume'
                  : snapshot.status === 'completed'
                  ? 'Start Another'
                  : 'Start Focus'}
              </span>
            </button>
            <button
              type="button"
              onClick={focus.reset}
              aria-label="Reset focus timer"
              className="p-2 rounded-lg border border-slate-200 dark:border-sky-400/20 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-sky-400/10 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: DETERMINISTIC FOCUS ANALYTICS & RECENT SESSIONS */}
      {activeTab === 'stats' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B111E] p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Today</p>
              <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-white">
                {analytics.todayMinutes}m
              </p>
            </div>
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B111E] p-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">7-Day Total</p>
              <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-sky-600 dark:text-sky-400">
                {analytics.weeklyTotalMinutes}m
              </p>
            </div>
          </div>

          {/* 7-Day Trend Bars */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Weekly Focus Trend
            </p>
            <div className="grid grid-cols-7 gap-1.5 items-end h-20 pt-2 px-1">
              {analytics.weekDays.map((day) => {
                const heightPct =
                  day.minutes > 0
                    ? Math.max(14, Math.round((day.minutes / analytics.maxDayMinutes) * 100))
                    : 6;
                return (
                  <div key={day.dateKey} className="flex flex-col items-center gap-1 h-full justify-end">
                    <div
                      title={`${day.dateKey}: ${day.minutes}m`}
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-sm transition-all ${
                        day.minutes === 0
                          ? 'bg-slate-200 dark:bg-slate-800'
                          : day.isToday
                          ? 'bg-sky-500 dark:bg-sky-400'
                          : 'bg-sky-500/55 dark:bg-sky-400/45'
                      }`}
                    />
                    <span
                      className={`text-[10px] font-mono ${
                        day.isToday
                          ? 'text-sky-600 dark:text-sky-300 font-semibold'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {day.dayLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Recent Sessions */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Recent Completed Sessions
            </p>
            {analytics.recentSessions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                Complete your first focus sprint to log verified study history.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-40 overflow-y-auto">
                {analytics.recentSessions.map((s) => (
                  <div key={s.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {s.targetLabel}
                        </p>
                        <p className="text-[10px] font-mono text-slate-400">{s.dateKey}</p>
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-sky-600 dark:text-sky-300 shrink-0">
                      {s.durationMinutes}m
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: HONEST FOCUS SOUNDSCAPES / EXTERNAL SPOTIFY LAUNCHER */}
      {activeTab === 'audio' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              External Spotify launcher &amp; embed preview (no account link required).
            </p>
            <button
              type="button"
              onClick={() => setShowAddPlaylist((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Add URL</span>
            </button>
          </div>

          {showAddPlaylist && (
            <form
              onSubmit={handleAddPlaylist}
              className="p-3 rounded-lg border border-slate-200 dark:border-sky-400/20 bg-slate-50/80 dark:bg-[#0B111E] space-y-2 text-xs"
            >
              <input
                type="text"
                value={playlistTitle}
                onChange={(e) => setPlaylistTitle(e.target.value)}
                placeholder="Playlist name (e.g., Late Night Coding)"
                maxLength={60}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
              />
              <input
                type="url"
                value={playlistUrl}
                onChange={(e) => setPlaylistUrl(e.target.value)}
                placeholder="https://open.spotify.com/playlist/..."
                required
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#10192B] text-slate-900 dark:text-white focus:outline-none focus:border-sky-400"
              />
              {playlistError && <p className="text-[11px] text-rose-500">{playlistError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddPlaylist(false);
                    setPlaylistError(null);
                  }}
                  className="px-2.5 py-1 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-md bg-sky-600 dark:bg-sky-500 text-white dark:text-slate-950 font-medium text-[11px]"
                >
                  Save Link
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {playlists.map((pl) => {
              const isEmbedded = embeddedPlaylistId === pl.id;
              return (
                <div key={pl.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {pl.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {pl.subtitle}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEmbeddedPlaylistId(isEmbedded ? null : pl.id)}
                      className={`px-2 py-1 text-[10px] font-mono rounded border transition-colors ${
                        isEmbedded
                          ? 'border-sky-400/50 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-200'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-400/50'
                      }`}
                    >
                      {isEmbedded ? 'Hide' : 'Embed'}
                    </button>
                    <a
                      href={pl.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${pl.title} on Spotify`}
                      className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    {pl.isCustom && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isEmbedded) setEmbeddedPlaylistId(null);
                          focus.removeCustomPlaylist(pl.id);
                        }}
                        aria-label={`Remove ${pl.title}`}
                        className="p-1.5 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {embedSrc && (
            <div className="pt-1">
              <iframe
                title={`Spotify preview: ${embeddedPlaylist?.title}`}
                src={embedSrc}
                width="100%"
                height="152"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
                className="rounded-lg border border-slate-200 dark:border-slate-800"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
