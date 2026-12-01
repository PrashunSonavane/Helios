import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import {
  getSyncTelemetrySnapshot,
  subscribeSyncTelemetry,
  type SyncTelemetrySnapshot,
} from '../lib/syncQueue';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const [syncSnap, setSyncSnap] = useState<SyncTelemetrySnapshot>(() => getSyncTelemetrySnapshot());

  useEffect(() => {
    return subscribeSyncTelemetry(setSyncSnap);
  }, []);

  if (isOnline) return null;

  const queued = syncSnap.pendingCount + syncSnap.failedCount;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg tabular-nums"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {queued > 0
          ? `Offline Mode — ${queued} change${queued === 1 ? '' : 's'} queued in IndexedDB for sync.`
          : 'Offline Mode — Showing local Helios data, Boss.'}
      </span>
    </div>
  );
}
