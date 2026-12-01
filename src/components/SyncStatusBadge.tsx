import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Database,
  Loader2,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import {
  flushSyncQueue,
  getSyncTelemetrySnapshot,
  subscribeSyncTelemetry,
  type SyncTelemetrySnapshot,
} from '../lib/syncQueue';

interface SyncStatusBadgeProps {
  uid?: string | null;
  isDemoMode?: boolean;
  onOpenDataSettings?: () => void;
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not yet synced this session';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not yet synced this session';
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function SyncStatusBadge({
  uid,
  isDemoMode = false,
  onOpenDataSettings,
}: SyncStatusBadgeProps) {
  const [snap, setSnap] = useState<SyncTelemetrySnapshot>(() => getSyncTelemetrySnapshot());
  const [open, setOpen] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeSyncTelemetry(setSnap);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const totalQueued = snap.pendingCount + snap.failedCount;

  const handleManualFlush = async () => {
    setIsRetrying(true);
    try {
      await flushSyncQueue(uid, true);
    } finally {
      setIsRetrying(false);
    }
  };

  if (isDemoMode) {
    return (
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Isolated Demo Sandbox storage info"
          className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-amber-400/40 dark:border-amber-400/30 bg-amber-50/90 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 transition-colors whitespace-nowrap shrink-0"
        >
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">Demo Sandbox</span>
        </button>

        {open && (
          <div
            role="dialog"
            aria-label="Demo Sandbox isolation details"
            className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] shadow-xl p-4 z-50 space-y-2.5"
          >
            <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>Isolated Demo Sandbox</span>
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Changes you make here are stored strictly under temporary{' '}
              <span className="font-mono text-amber-700 dark:text-amber-300">helios_demo_*</span>{' '}
              keys. Real Firebase Auth, Firestore, and IndexedDB accounts are never touched.
            </p>
          </div>
        )}
      </div>
    );
  }

  let label = 'Synced';
  let toneClass =
    'border-slate-200 dark:border-sky-400/20 bg-slate-50/90 dark:bg-[#10192B] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-sky-400/40';
  let icon = <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;

  if (snap.state === 'offline') {
    label = totalQueued > 0 ? `Offline (${totalQueued})` : 'Offline';
    toneClass =
      'border-amber-300/80 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300';
    icon = <WifiOff className="w-3.5 h-3.5 shrink-0" />;
  } else if (snap.state === 'failed') {
    label = `Sync Failed (${snap.failedCount})`;
    toneClass =
      'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300';
    icon = <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
  } else if (snap.state === 'syncing') {
    label = 'Syncing...';
    toneClass =
      'border-sky-300/80 dark:border-cyan-400/35 bg-sky-50 dark:bg-cyan-500/10 text-sky-700 dark:text-cyan-300';
    icon = <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />;
  } else if (snap.state === 'pending') {
    label = `Pending (${snap.pendingCount})`;
    toneClass =
      'border-amber-300/80 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300';
    icon = <CloudUpload className="w-3.5 h-3.5 shrink-0" />;
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Cloud sync status: ${label}`}
        className={`inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 tabular-nums ${toneClass}`}
      >
        {icon}
        <span className="hidden md:inline">{label}</span>
        {snap.state !== 'synced' && snap.state !== 'syncing' && totalQueued > 0 && (
          <span className="md:hidden font-mono text-[11px]">{totalQueued}</span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Cloud sync details"
          className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] shadow-xl p-4 z-50 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                {icon}
                <span>
                  {snap.state === 'offline'
                    ? 'Offline Mode'
                    : snap.state === 'failed'
                    ? 'Cloud Sync Needs Retry'
                    : snap.state === 'syncing'
                    ? 'Syncing Changes...'
                    : snap.state === 'pending'
                    ? `${snap.pendingCount} Change${snap.pendingCount === 1 ? '' : 's'} Queued`
                    : 'Cloud Sync Confirmed'}
                </span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Last cloud sync: {formatSyncTime(snap.lastSyncedAtIso)}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-100 dark:border-sky-400/12 bg-slate-50/80 dark:bg-[#0B111E] px-3 py-2.5 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Database className="w-3 h-3 text-sky-600 dark:text-cyan-400" />
                Local Offline Store
              </span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400">IndexedDB</span>
            </div>
            <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
              <span>Queued Writes</span>
              <span className="font-mono tabular-nums">{snap.pendingCount}</span>
            </div>
            {snap.failedCount > 0 && (
              <div className="flex items-center justify-between text-rose-600 dark:text-rose-400">
                <span>Failed Writes</span>
                <span className="font-mono tabular-nums">{snap.failedCount}</span>
              </div>
            )}
          </div>

          {snap.lastError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 leading-relaxed">
              {snap.lastError}
            </p>
          )}

          {!snap.isOnline && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
              Edits are saved locally in IndexedDB and will sync automatically when you reconnect.
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-sky-400/12">
            {totalQueued > 0 && snap.isOnline ? (
              <button
                type="button"
                disabled={isRetrying}
                onClick={() => void handleManualFlush()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white disabled:opacity-50 transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isRetrying ? 'animate-spin' : ''}`} />
                <span>{snap.failedCount > 0 ? 'Retry Failed' : 'Sync Now'}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Owner-scoped Firestore
              </span>
            )}

            {onOpenDataSettings && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenDataSettings();
                }}
                className="text-xs font-medium text-sky-600 dark:text-cyan-400 hover:underline whitespace-nowrap"
              >
                Data &amp; Privacy
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
