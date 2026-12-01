import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getTodayIso } from '../data/gateSyllabus';
import { playSoftChime } from '../lib/notifications';
import { scopedStorageKey } from '../lib/demoMode';
import type {
  ActiveTimerSnapshot,
  FocusPlaylistLink,
  FocusSessionRecord,
  FocusTarget,
} from '../types/focus';

const ACTIVE_TIMER_STORAGE_KEY = 'helios_active_timer_v1';
const PLAYLISTS_STORAGE_KEY = 'helios_focus_playlists_v1';

export const DEFAULT_FOCUS_TARGET: FocusTarget = {
  kind: 'untethered',
  label: 'Deep Focus',
};

export const CURATED_SPOTIFY_PLAYLISTS: FocusPlaylistLink[] = [
  {
    id: 'curated-deep-focus',
    title: 'Deep Focus',
    subtitle: 'Ambient & minimal instrumental',
    url: 'https://open.spotify.com/playlist/37i9dQZF1DWZeKCadgRdKQ',
  },
  {
    id: 'curated-lofi-beats',
    title: 'Lofi Beats',
    subtitle: 'Calm study rhythms (no vocals)',
    url: 'https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn',
  },
  {
    id: 'curated-intense-studying',
    title: 'Intense Studying',
    subtitle: 'Classical piano for GATE & math',
    url: 'https://open.spotify.com/playlist/37i9dQZF1DX8NTLI2TtZa6',
  },
];

export function sanitizeSpotifyUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() !== 'open.spotify.com') return null;
    // Allow playlist, album, track, or episode paths only
    if (!/^\/(playlist|album|track|episode)\/[a-zA-Z0-9]+/.test(parsed.pathname)) {
      return null;
    }
    return `https://open.spotify.com${parsed.pathname}`;
  } catch {
    return null;
  }
}

export function getSpotifyEmbedUrl(cleanSpotifyUrl: string): string | null {
  const safe = sanitizeSpotifyUrl(cleanSpotifyUrl);
  if (!safe) return null;
  return safe.replace('https://open.spotify.com/', 'https://open.spotify.com/embed/');
}

function getDefaultSnapshot(durationMinutes = 25): ActiveTimerSnapshot {
  return {
    status: 'idle',
    durationMinutes,
    startedAtMs: null,
    endTimeMs: null,
    pausedRemainingMs: durationMinutes * 60 * 1000,
    target: DEFAULT_FOCUS_TARGET,
    sessionId: null,
  };
}

function readPersistedSnapshot(): ActiveTimerSnapshot {
  try {
    const raw = localStorage.getItem(scopedStorageKey(ACTIVE_TIMER_STORAGE_KEY));
    if (!raw) return getDefaultSnapshot(25);
    const parsed = JSON.parse(raw) as Partial<ActiveTimerSnapshot>;
    const durationMinutes =
      typeof parsed.durationMinutes === 'number' &&
      parsed.durationMinutes >= 1 &&
      parsed.durationMinutes <= 240
        ? Math.round(parsed.durationMinutes)
        : 25;
    const status =
      parsed.status === 'running' ||
      parsed.status === 'paused' ||
      parsed.status === 'completed'
        ? parsed.status
        : 'idle';
    const target: FocusTarget =
      parsed.target && typeof parsed.target.label === 'string' && parsed.target.label.trim()
        ? {
            kind:
              parsed.target.kind === 'assignment' ||
              parsed.target.kind === 'gate' ||
              parsed.target.kind === 'custom'
                ? parsed.target.kind
                : 'untethered',
            id: typeof parsed.target.id === 'string' ? parsed.target.id : undefined,
            label: parsed.target.label.trim().slice(0, 160),
            courseOrTrack:
              typeof parsed.target.courseOrTrack === 'string'
                ? parsed.target.courseOrTrack.slice(0, 80)
                : undefined,
          }
        : DEFAULT_FOCUS_TARGET;

    return {
      status,
      durationMinutes,
      startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null,
      endTimeMs: typeof parsed.endTimeMs === 'number' ? parsed.endTimeMs : null,
      pausedRemainingMs:
        typeof parsed.pausedRemainingMs === 'number' && parsed.pausedRemainingMs >= 0
          ? parsed.pausedRemainingMs
          : durationMinutes * 60 * 1000,
      target,
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId : null,
    };
  } catch {
    return getDefaultSnapshot(25);
  }
}

function persistSnapshot(snapshot: ActiveTimerSnapshot): void {
  try {
    localStorage.setItem(scopedStorageKey(ACTIVE_TIMER_STORAGE_KEY), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

function readCustomPlaylists(): FocusPlaylistLink[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(PLAYLISTS_STORAGE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.url === 'string' && sanitizeSpotifyUrl(p.url))
      .slice(0, 8) as FocusPlaylistLink[];
  } catch {
    return [];
  }
}

function writeCustomPlaylists(list: FocusPlaylistLink[]): void {
  try {
    localStorage.setItem(scopedStorageKey(PLAYLISTS_STORAGE_KEY), JSON.stringify(list.slice(0, 8)));
  } catch {
    // Ignore storage error
  }
}

export interface UseFocusTimerOptions {
  sessions: FocusSessionRecord[];
  soundEnabled: boolean;
  onSessionCompleted: (session: FocusSessionRecord) => void;
}

export function useFocusTimer({
  sessions,
  soundEnabled,
  onSessionCompleted,
}: UseFocusTimerOptions) {
  const [snapshot, setSnapshot] = useState<ActiveTimerSnapshot>(() => readPersistedSnapshot());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [customPlaylists, setCustomPlaylists] = useState<FocusPlaylistLink[]>(() =>
    readCustomPlaylists()
  );

  const completedSessionIdsRef = useRef<Set<string>>(new Set(sessions.map((s) => s.id)));
  useEffect(() => {
    for (const s of sessions) {
      completedSessionIdsRef.current.add(s.id);
    }
  }, [sessions]);

  const onSessionCompletedRef = useRef(onSessionCompleted);
  onSessionCompletedRef.current = onSessionCompleted;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // Persist snapshot whenever it changes
  useEffect(() => {
    persistSnapshot(snapshot);
  }, [snapshot]);

  const finalizeIfFinished = useCallback((current: ActiveTimerSnapshot, currentNow: number) => {
    if (current.status !== 'running' || !current.endTimeMs) return false;
    if (currentNow < current.endTimeMs) return false;

    const sid = current.sessionId || `focus_${current.startedAtMs || currentNow}`;
    if (!completedSessionIdsRef.current.has(sid)) {
      completedSessionIdsRef.current.add(sid);
      const completedDate = new Date(current.endTimeMs);
      const record: FocusSessionRecord = {
        id: sid,
        startedAtIso: new Date(
          current.startedAtMs || current.endTimeMs - current.durationMinutes * 60 * 1000
        ).toISOString(),
        completedAtIso: completedDate.toISOString(),
        durationMinutes: current.durationMinutes,
        targetKind: current.target.kind,
        targetId: current.target.id,
        targetLabel: current.target.label || 'Deep Focus',
        dateKey: getTodayIso(completedDate),
      };
      if (soundEnabledRef.current) {
        playSoftChime('complete');
      }
      onSessionCompletedRef.current(record);
    }

    setSnapshot((prev) => ({
      ...prev,
      status: 'completed',
      endTimeMs: null,
      pausedRemainingMs: 0,
    }));
    return true;
  }, []);

  // Timestamp-driven tick + tab visibility / focus resync (zero background drift)
  useEffect(() => {
    if (snapshot.status !== 'running') return;

    const syncClock = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      finalizeIfFinished(snapshot, currentNow);
    };

    syncClock();
    const intervalId = window.setInterval(syncClock, 250);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncClock);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncClock);
    };
  }, [snapshot, finalizeIfFinished]);

  const remainingMs = useMemo(() => {
    if (snapshot.status === 'running' && snapshot.endTimeMs) {
      return Math.max(0, snapshot.endTimeMs - nowMs);
    }
    if (snapshot.status === 'completed') return 0;
    return Math.max(0, snapshot.pausedRemainingMs);
  }, [snapshot, nowMs]);

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const totalSeconds = snapshot.durationMinutes * 60;
  const progressRatio =
    totalSeconds > 0 ? Math.min(1, Math.max(0, (totalSeconds * 1000 - remainingMs) / (totalSeconds * 1000))) : 0;

  const start = useCallback(() => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    setSnapshot((prev) => {
      const baseRemaining =
        prev.status === 'completed' || prev.pausedRemainingMs <= 0
          ? prev.durationMinutes * 60 * 1000
          : prev.pausedRemainingMs;
      const isFresh = prev.status === 'idle' || prev.status === 'completed' || !prev.sessionId;
      return {
        ...prev,
        status: 'running',
        startedAtMs: isFresh ? currentNow : prev.startedAtMs || currentNow,
        endTimeMs: currentNow + baseRemaining,
        pausedRemainingMs: baseRemaining,
        sessionId: isFresh ? `focus_${currentNow}_${Math.random().toString(36).slice(2, 6)}` : prev.sessionId,
      };
    });
  }, []);

  const pause = useCallback(() => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    setSnapshot((prev) => {
      if (prev.status !== 'running' || !prev.endTimeMs) return prev;
      const left = Math.max(0, prev.endTimeMs - currentNow);
      return {
        ...prev,
        status: 'paused',
        endTimeMs: null,
        pausedRemainingMs: left,
      };
    });
  }, []);

  const toggleStartPause = useCallback(() => {
    if (snapshot.status === 'running') {
      pause();
    } else {
      start();
    }
  }, [snapshot.status, pause, start]);

  const reset = useCallback(() => {
    setSnapshot((prev) => ({
      ...prev,
      status: 'idle',
      startedAtMs: null,
      endTimeMs: null,
      pausedRemainingMs: prev.durationMinutes * 60 * 1000,
      sessionId: null,
    }));
  }, []);

  const selectDuration = useCallback((minutes: number) => {
    const safeMin = Math.min(180, Math.max(5, Math.round(minutes)));
    setSnapshot((prev) => ({
      ...prev,
      status: 'idle',
      durationMinutes: safeMin,
      startedAtMs: null,
      endTimeMs: null,
      pausedRemainingMs: safeMin * 60 * 1000,
      sessionId: null,
    }));
  }, []);

  const setTarget = useCallback((target: FocusTarget) => {
    setSnapshot((prev) => ({
      ...prev,
      target: {
        ...target,
        label: target.label.trim().slice(0, 160) || 'Deep Focus',
      },
    }));
  }, []);

  const queueSession = useCallback(
    (target: FocusTarget, durationMinutes: number, autoStart = false) => {
      const safeMin = Math.min(180, Math.max(5, Math.round(durationMinutes)));
      const currentNow = Date.now();
      setNowMs(currentNow);
      const next: ActiveTimerSnapshot = {
        status: autoStart ? 'running' : 'idle',
        durationMinutes: safeMin,
        startedAtMs: autoStart ? currentNow : null,
        endTimeMs: autoStart ? currentNow + safeMin * 60 * 1000 : null,
        pausedRemainingMs: safeMin * 60 * 1000,
        target: {
          ...target,
          label: target.label.trim().slice(0, 160) || 'Deep Focus',
        },
        sessionId: autoStart
          ? `focus_${currentNow}_${Math.random().toString(36).slice(2, 6)}`
          : null,
      };
      setSnapshot(next);
    },
    []
  );

  const restoreSnapshot = useCallback((prevSnapshot: ActiveTimerSnapshot) => {
    setNowMs(Date.now());
    setSnapshot(prevSnapshot);
  }, []);

  // Deterministic Focus Analytics (Today's Minutes + 7-Day Weekly Trend)
  const analytics = useMemo(() => {
    const todayKey = getTodayIso();
    let todayMinutes = 0;
    let todayCount = 0;

    const byDate = new Map<string, number>();
    for (const s of sessions) {
      byDate.set(s.dateKey, (byDate.get(s.dateKey) || 0) + s.durationMinutes);
      if (s.dateKey === todayKey) {
        todayMinutes += s.durationMinutes;
        todayCount++;
      }
    }

    const weekDays: Array<{ dateKey: string; dayLabel: string; minutes: number; isToday: boolean }> = [];
    const base = new Date();
    let weeklyTotalMinutes = 0;
    let maxDayMinutes = 30;

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - offset);
      const key = getTodayIso(d);
      const mins = byDate.get(key) || 0;
      weeklyTotalMinutes += mins;
      if (mins > maxDayMinutes) maxDayMinutes = mins;
      weekDays.push({
        dateKey: key,
        dayLabel: d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2),
        minutes: mins,
        isToday: offset === 0,
      });
    }

    return {
      todayMinutes,
      todayCount,
      weeklyTotalMinutes,
      maxDayMinutes,
      weekDays,
      recentSessions: sessions.slice(0, 8),
    };
  }, [sessions]);

  const addCustomPlaylist = useCallback((title: string, rawUrl: string): string | null => {
    const safeUrl = sanitizeSpotifyUrl(rawUrl);
    if (!safeUrl) {
      return 'Enter a valid https://open.spotify.com/playlist/... (or album/track) URL.';
    }
    const cleanTitle = title.trim().slice(0, 60) || 'Saved Focus Playlist';
    const nextItem: FocusPlaylistLink = {
      id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title: cleanTitle,
      subtitle: 'Your saved Spotify link',
      url: safeUrl,
      isCustom: true,
    };
    setCustomPlaylists((prev) => {
      const next = [nextItem, ...prev.filter((p) => p.url !== safeUrl)].slice(0, 8);
      writeCustomPlaylists(next);
      return next;
    });
    return null;
  }, []);

  const removeCustomPlaylist = useCallback((id: string) => {
    setCustomPlaylists((prev) => {
      const next = prev.filter((p) => p.id !== id);
      writeCustomPlaylists(next);
      return next;
    });
  }, []);

  return {
    snapshot,
    secondsLeft,
    progressRatio,
    isRunning: snapshot.status === 'running',
    start,
    pause,
    toggleStartPause,
    reset,
    selectDuration,
    setTarget,
    queueSession,
    restoreSnapshot,
    analytics,
    playlists: [...customPlaylists, ...CURATED_SPOTIFY_PLAYLISTS],
    addCustomPlaylist,
    removeCustomPlaylist,
  };
}
