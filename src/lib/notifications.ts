import type { AlertLogItem, NotificationPrefs, Opportunity } from '../types/workspace';
import { scopedStorageKey } from './demoMode';

const PREFS_KEY = 'kairo_notification_prefs_v1';
const FIRED_KEY = 'kairo_fired_alerts_v1';
const LOG_KEY = 'kairo_alert_log_v1';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  enabled: true,
  leadTimesMinutes: [1440, 180, 30], // 24h, 3h, 30m
  soundEnabled: true,
  opportunityAlertsEnabled: true,
};

export function formatOpportunityNotification(opp: Opportunity, prefix?: string): {
  title: string;
  body: string;
} {
  const title = prefix
    ? `${prefix}, Boss — ${opp.title}`
    : `Boss, check ${opp.title} (${opp.organizer})`;
  const prereqs = opp.prerequisites.mustHaveSkills.slice(0, 3).join(', ');
  const body = `Due: ${opp.deadlineDisplay} · Prerequisites: ${prereqs || 'Beginner friendly'}. Prep: ${opp.prerequisites.prepTimeHint}.`;
  return { title, body };
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(scopedStorageKey(PREFS_KEY));
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    const parsed = JSON.parse(raw);
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      leadTimesMinutes: Array.isArray(parsed.leadTimesMinutes)
        ? parsed.leadTimesMinutes
        : DEFAULT_NOTIFICATION_PREFS.leadTimesMinutes,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      opportunityAlertsEnabled:
        typeof parsed.opportunityAlertsEnabled === 'boolean'
          ? parsed.opportunityAlertsEnabled
          : true,
    };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(scopedStorageKey(PREFS_KEY), JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function loadAlertLog(): AlertLogItem[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(LOG_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAlertLog(items: AlertLogItem[]): void {
  try {
    localStorage.setItem(scopedStorageKey(LOG_KEY), JSON.stringify(items.slice(0, 40)));
  } catch {
    // Ignore storage errors
  }
}

export function hasAlertFired(key: string): boolean {
  try {
    const raw = localStorage.getItem(scopedStorageKey(FIRED_KEY));
    const list: string[] = raw ? JSON.parse(raw) : [];
    return list.includes(key);
  } catch {
    return false;
  }
}

export function markAlertFired(key: string): void {
  try {
    const raw = localStorage.getItem(scopedStorageKey(FIRED_KEY));
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(key)) {
      const updated = [key, ...list].slice(0, 200);
      localStorage.setItem(scopedStorageKey(FIRED_KEY), JSON.stringify(updated));
    }
  } catch {
    // Ignore storage errors
  }
}

export function playSoftChime(kind: 'alert' | 'complete' = 'alert'): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = kind === 'complete' ? [523.25, 659.25, 783.99] : [587.33, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.085 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.36);
    });
  } catch {
    // Audio playback may be blocked prior to user interaction
  }
}

export function fireBrowserNotification(
  title: string,
  body: string,
  tag?: string,
  soundEnabled = true
): boolean {
  if (soundEnabled) {
    playSoftChime('alert');
  }

  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        tag,
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function formatLeadTimeLabel(minutes: number): string {
  if (minutes >= 1440) {
    const days = Math.round(minutes / 1440);
    return `${days} day${days === 1 ? '' : 's'} before`;
  }
  if (minutes >= 60) {
    const hours = Math.round(minutes / 60);
    return `${hours} hour${hours === 1 ? '' : 's'} before`;
  }
  return `${minutes} min before`;
}
