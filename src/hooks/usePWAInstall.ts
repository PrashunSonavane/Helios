import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface PWAInstallSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isInIframe: boolean;
  canNativeShare: boolean;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function detectPlatform(): Omit<PWAInstallSnapshot, 'deferredPrompt' | 'isInstalled'> {
  if (typeof window === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isMobile: false,
      isInIframe: false,
      canNativeShare: false,
    };
  }
  const ua = window.navigator.userAgent || '';
  const lower = ua.toLowerCase();
  // Detect iPhone, iPod, iPad, and modern iPadOS (reports Macintosh with touch points)
  const isIOS =
    /iphone|ipad|ipod/.test(lower) ||
    (lower.includes('macintosh') && (window.navigator.maxTouchPoints || 0) > 1);
  const isAndroid = /android/.test(lower);
  const isMobile = isIOS || isAndroid || /mobile|tablet/.test(lower);
  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }
  const canNativeShare = typeof window.navigator.share === 'function';

  return { isIOS, isAndroid, isMobile, isInIframe, canNativeShare };
}

// Module-level store so `beforeinstallprompt` is captured immediately on app boot,
// even before React mounts or before mobile drawers open.
const listeners = new Set<() => void>();
let snapshot: PWAInstallSnapshot = {
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  ...detectPlatform(),
};
let globalBound = false;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function initPWAInstallListener(): void {
  if (globalBound || typeof window === 'undefined') return;
  globalBound = true;

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    snapshot = {
      ...snapshot,
      deferredPrompt: e as BeforeInstallPromptEvent,
    };
    emitChange();
  };

  const handleAppInstalled = () => {
    snapshot = {
      ...snapshot,
      isInstalled: true,
      deferredPrompt: null,
    };
    emitChange();
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);

  const mq = window.matchMedia('(display-mode: standalone)');
  const handleDisplayModeChange = () => {
    const installed = detectStandalone();
    if (installed !== snapshot.isInstalled) {
      snapshot = {
        ...snapshot,
        isInstalled: installed,
        ...(installed ? { deferredPrompt: null } : {}),
      };
      emitChange();
    }
  };
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', handleDisplayModeChange);
  }
}

// Bind immediately as soon as module is evaluated
initPWAInstallListener();

export function usePWAInstall() {
  const [state, setState] = useState<PWAInstallSnapshot>(() => snapshot);

  useEffect(() => {
    initPWAInstallListener();
    setState(snapshot);
    const onUpdate = () => setState(snapshot);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    const promptEvent = snapshot.deferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        snapshot = {
          ...snapshot,
          isInstalled: true,
          deferredPrompt: null,
        };
        emitChange();
        return true;
      }
      // Clear consumed event (Chrome only allows prompt() once per event)
      snapshot = {
        ...snapshot,
        deferredPrompt: null,
      };
      emitChange();
      return false;
    } catch {
      return false;
    }
  };

  return {
    isInstallable: Boolean(state.deferredPrompt),
    isInstalled: state.isInstalled,
    isIOS: state.isIOS,
    isAndroid: state.isAndroid,
    isMobile: state.isMobile,
    isInIframe: state.isInIframe,
    canNativeShare: state.canNativeShare,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
