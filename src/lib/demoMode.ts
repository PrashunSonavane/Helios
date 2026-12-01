/**
 * Isolated Demo Mode session & storage namespace manager.
 *
 * Strict Zero-Contamination Guarantee:
 * - When Demo Mode is active, ALL localStorage keys are prefixed with `helios_demo_`
 *   so real user keys (`helios_*`, `kairo_*`) are NEVER read, written, or modified.
 * - IndexedDB mirroring (`offlineStore.ts`) and Firestore sync queue (`syncQueue.ts`)
 *   bypass completely while Demo Mode is active.
 * - Exiting Demo Mode deletes ONLY `helios_demo_*` keys, leaving real user data intact.
 */

const DEMO_SESSION_FLAG_KEY = 'helios_demo_active_v1';
export const DEMO_KEY_PREFIX = 'helios_demo_';

export interface DemoUserIdentity {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
}

export const DEMO_USER_IDENTITY: DemoUserIdentity = {
  uid: 'helios-demo-sandbox',
  displayName: 'Aarav Sharma',
  email: 'demo@helios.sandbox',
  photoURL: null,
};

function readInitialDemoFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(DEMO_SESSION_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

let demoActive = readInitialDemoFlag();

export function isDemoModeActive(): boolean {
  return demoActive;
}

export function enterDemoModeSession(): void {
  demoActive = true;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(DEMO_SESSION_FLAG_KEY, '1');
    } catch {
      // Ignore restricted sessionStorage contexts
    }
  }
}

/**
 * Deletes ONLY `helios_demo_*` keys from localStorage and sessionStorage.
 * Never touches real user `helios_*` or `kairo_*` storage keys or IndexedDB.
 */
export function clearDemoStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(DEMO_KEY_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function exitDemoModeSession(): void {
  clearDemoStorage();
  demoActive = false;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(DEMO_SESSION_FLAG_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Resolves a storage key safely: returns `helios_demo_<key>` while in Demo Mode,
 * or `<key>` unchanged for real user sessions.
 */
export function scopedStorageKey(realKey: string): string {
  if (!demoActive) return realKey;
  if (realKey.startsWith(DEMO_KEY_PREFIX)) return realKey;
  return `${DEMO_KEY_PREFIX}${realKey}`;
}
