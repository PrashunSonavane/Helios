import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Database,
  Download,
  Lock,
  LogOut,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  HELIOS_MODULES,
  type HeliosCommandPreferences,
  type HeliosModuleId,
  type ModulePriority,
} from '../types/helios';
import { getDefaultHeliosPreferences } from '../lib/contextEngine';
import {
  getOfflineStorageDiagnostics,
  type OfflineStorageDiagnostics,
} from '../lib/offlineStore';
import {
  getSyncTelemetrySnapshot,
  subscribeSyncTelemetry,
  type SyncTelemetrySnapshot,
} from '../lib/syncQueue';

export type ControlDrawerTab = 'controls' | 'data';

interface HeliosControlDrawerProps {
  open: boolean;
  initialTab?: ControlDrawerTab;
  prefs: HeliosCommandPreferences;
  moduleRecordCounts?: Partial<Record<HeliosModuleId, number>>;
  onClose: () => void;
  onChangePrefs: (next: HeliosCommandPreferences) => void;
  onExportAllData?: () => string | void;
  onClearLocalCache?: () => Promise<void>;
  onSignOutAndWipe?: () => Promise<void>;
  onFlushSyncQueue?: () => Promise<void>;
}

const PRIORITY_LEVELS: Array<{ value: ModulePriority; label: string }> = [
  { value: 'high', label: 'High' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Low' },
];

const FOCUS_WINDOW_PRESETS = [45, 60, 90, 120] as const;

export function HeliosControlDrawer({
  open,
  initialTab = 'controls',
  prefs,
  moduleRecordCounts,
  onClose,
  onChangePrefs,
  onExportAllData,
  onClearLocalCache,
  onSignOutAndWipe,
  onFlushSyncQueue,
}: HeliosControlDrawerProps) {
  const [activeTab, setActiveTab] = useState<ControlDrawerTab>(initialTab);
  const [syncSnap, setSyncSnap] = useState<SyncTelemetrySnapshot>(() => getSyncTelemetrySnapshot());
  const [storageDiag, setStorageDiag] = useState<OfflineStorageDiagnostics | null>(null);
  const [isFlushing, setIsFlushing] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [confirmSignOutWipe, setConfirmSignOutWipe] = useState(false);
  const [exportConfirmation, setExportConfirmation] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setConfirmClearCache(false);
      setConfirmSignOutWipe(false);
      setExportConfirmation(null);
      void getOfflineStorageDiagnostics().then(setStorageDiag);
    }
  }, [open, initialTab]);

  useEffect(() => {
    return subscribeSyncTelemetry(setSyncSnap);
  }, []);

  const updateModule = (
    moduleId: HeliosModuleId,
    patch: Partial<HeliosCommandPreferences['modules'][HeliosModuleId]>
  ) => {
    const next: HeliosCommandPreferences = {
      ...prefs,
      modules: {
        ...prefs.modules,
        [moduleId]: {
          ...prefs.modules[moduleId],
          ...patch,
        },
      },
      updatedAtIso: new Date().toISOString(),
    };
    onChangePrefs(next);
  };

  const liveModules = HELIOS_MODULES.filter((m) => m.implemented);
  const upcomingModules = HELIOS_MODULES.filter((m) => !m.implemented);

  const handleExport = () => {
    if (!onExportAllData) return;
    const filename = onExportAllData();
    setExportConfirmation(
      filename ? `Downloaded ${filename}` : 'Downloaded full Helios JSON archive.'
    );
  };

  const handleFlush = async () => {
    if (!onFlushSyncQueue) return;
    setIsFlushing(true);
    try {
      await onFlushSyncQueue();
      const diag = await getOfflineStorageDiagnostics();
      setStorageDiag(diag);
    } finally {
      setIsFlushing(false);
    }
  };

  const handleClearCache = async () => {
    if (!onClearLocalCache) return;
    setIsClearingCache(true);
    try {
      await onClearLocalCache();
      setConfirmClearCache(false);
      const diag = await getOfflineStorageDiagnostics();
      setStorageDiag(diag);
    } finally {
      setIsClearingCache(false);
    }
  };

  const handleSignOutWipe = async () => {
    if (!onSignOutAndWipe) return;
    setIsClearingCache(true);
    try {
      await onSignOutAndWipe();
      setConfirmSignOutWipe(false);
      onClose();
    } finally {
      setIsClearingCache(false);
    }
  };

  const renderModuleRow = (def: (typeof HELIOS_MODULES)[number]) => {
    const state = prefs.modules[def.id];
    const isPaused = state.status === 'paused';

    return (
      <div
        key={def.id}
        className={`py-4 first:pt-2 space-y-3 transition-opacity ${
          isPaused ? 'opacity-70' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {def.label}
              </p>
              <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                · {def.phaseLabel}
              </span>
              {def.isSensitive && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  <Lock className="w-3 h-3" />
                  Sensitive
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {def.description}
            </p>
          </div>

          {/* Guilt-Free Pause / Active Toggle */}
          <button
            type="button"
            onClick={() =>
              updateModule(def.id, { status: isPaused ? 'active' : 'paused' })
            }
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              isPaused
                ? 'border-amber-300/80 dark:border-amber-500/35 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 dark:border-sky-400/20 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isPaused ? (
              <>
                <PauseCircle className="w-3.5 h-3.5" />
                <span>Paused</span>
              </>
            ) : (
              <>
                <PlayCircle className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-400" />
                <span>Active</span>
              </>
            )}
          </button>
        </div>

        {/* Priority Weight + Explicit AI Data Permission */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Priority</span>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B111E] border border-slate-200/70 dark:border-sky-400/15">
              {PRIORITY_LEVELS.map((lvl) => (
                <button
                  key={lvl.value}
                  type="button"
                  disabled={isPaused}
                  onClick={() => updateModule(def.id, { priority: lvl.value })}
                  className={`px-2 py-0.5 text-[11px] rounded-md transition-colors whitespace-nowrap disabled:opacity-40 ${
                    state.priority === lvl.value
                      ? lvl.value === 'high'
                        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold'
                        : 'bg-white dark:bg-[#162238] text-slate-900 dark:text-cyan-200 font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={state.allowAiAccess}
            disabled={isPaused}
            onClick={() => updateModule(def.id, { allowAiAccess: !state.allowAiAccess })}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 disabled:opacity-40"
          >
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              AI Context Access
            </span>
            <span
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                state.allowAiAccess
                  ? 'bg-sky-600 dark:bg-cyan-500'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  state.allowAiAccess ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </span>
          </button>
        </div>
      </div>
    );
  };

  const totalQueued = syncSnap.pendingCount + syncSnap.failedCount;

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="helios-controls-title"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: 420 }}
            animate={{ x: 0 }}
            exit={{ x: 420 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg bg-white dark:bg-[#10192B] border-l border-slate-200 dark:border-sky-400/20 shadow-2xl flex flex-col h-full"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 dark:border-sky-400/15 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-sky-600 dark:text-cyan-400 shrink-0" />
                  <div className="min-w-0">
                    <h2
                      id="helios-controls-title"
                      className="font-display text-base font-semibold text-slate-900 dark:text-white truncate"
                    >
                      Helios Command Settings
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      AI permissions, offline sync telemetry, and data portability
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Helios settings panel"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#162238]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Tab Switcher */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B111E] border border-slate-200/70 dark:border-sky-400/15">
                <button
                  type="button"
                  onClick={() => setActiveTab('controls')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    activeTab === 'controls'
                      ? 'bg-white dark:bg-[#162238] text-slate-900 dark:text-cyan-200 font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  AI &amp; Priorities
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('data')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 ${
                    activeTab === 'data'
                      ? 'bg-white dark:bg-[#162238] text-slate-900 dark:text-cyan-200 font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>Data &amp; Privacy</span>
                  {totalQueued > 0 && (
                    <span className="font-mono text-[10px] text-amber-600 dark:text-amber-400 tabular-nums">
                      ({totalQueued})
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
              {activeTab === 'controls' ? (
                <>
                  {/* Privacy Guarantee Summary */}
                  <div className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-slate-50/80 dark:bg-[#0B111E] p-4 flex items-start gap-3">
                    <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Helios Context Engine only sends records from <strong>Active</strong> modules
                      with <strong>AI Context Access</strong> switched on. Paused modules are
                      excluded without guilt-nagging, and sensitive domains default to private.
                    </p>
                  </div>

                  {/* Study Window Budget */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-900 dark:text-white">
                        Default Daily Focus Window
                      </label>
                      <span className="text-xs font-mono tabular-nums text-sky-600 dark:text-cyan-400">
                        {prefs.defaultFocusWindowMinutes} min
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Used by Daily Briefing to size realistic study blocks.
                    </p>
                    <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B111E] border border-slate-200/70 dark:border-sky-400/15">
                      {FOCUS_WINDOW_PRESETS.map((mins) => (
                        <button
                          key={mins}
                          type="button"
                          onClick={() =>
                            onChangePrefs({
                              ...prefs,
                              defaultFocusWindowMinutes: mins,
                              updatedAtIso: new Date().toISOString(),
                            })
                          }
                          className={`px-3 py-1 text-xs font-mono rounded-md transition-colors whitespace-nowrap ${
                            prefs.defaultFocusWindowMinutes === mins
                              ? 'bg-white dark:bg-[#162238] text-slate-900 dark:text-cyan-200 font-semibold shadow-xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {mins}m
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Active / Live Modules */}
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-cyan-300/80">
                      Command Modules ({liveModules.length})
                    </h3>
                    <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
                      {liveModules.map(renderModuleRow)}
                    </div>
                  </div>

                  {upcomingModules.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-sky-400/15">
                      <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Upcoming Roadmap Modules
                      </h3>
                      <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
                        {upcomingModules.map(renderModuleRow)}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Offline Storage & Cloud Sync Queue */}
                  <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-slate-50/80 dark:bg-[#0B111E] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Database className="w-4 h-4 text-sky-600 dark:text-cyan-400" />
                        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                          Offline Storage &amp; Sync Queue
                        </h3>
                      </div>
                      <span
                        className={`text-[11px] font-mono ${
                          syncSnap.state === 'synced'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : syncSnap.state === 'failed'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {syncSnap.state === 'synced'
                          ? 'Synced'
                          : syncSnap.state === 'syncing'
                          ? 'Syncing...'
                          : syncSnap.state === 'offline'
                          ? 'Offline'
                          : syncSnap.state === 'failed'
                          ? `Failed (${syncSnap.failedCount})`
                          : `Pending (${syncSnap.pendingCount})`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Local Persistence
                        </p>
                        <p className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 tabular-nums">
                          {storageDiag?.indexedDbAvailable
                            ? `IndexedDB (${storageDiag.recordCount} stores)`
                            : 'localStorage fallback'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Queued Mutations
                        </p>
                        <p className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 tabular-nums">
                          {syncSnap.pendingCount} pending · {syncSnap.failedCount} failed
                        </p>
                      </div>
                    </div>

                    {syncSnap.lastError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">
                        {syncSnap.lastError}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {syncSnap.lastSyncedAtIso
                          ? `Confirmed ${new Date(syncSnap.lastSyncedAtIso).toLocaleTimeString(
                              undefined,
                              { hour: 'numeric', minute: '2-digit' }
                            )}`
                          : 'Waiting for first cloud sync'}
                      </span>
                      {onFlushSyncQueue && (
                        <button
                          type="button"
                          disabled={isFlushing || !syncSnap.isOnline}
                          onClick={() => void handleFlush()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-sky-400/50 disabled:opacity-50 transition-colors"
                        >
                          <RefreshCw className={`w-3 h-3 ${isFlushing ? 'animate-spin' : ''}`} />
                          <span>{syncSnap.failedCount > 0 ? 'Retry Failed' : 'Flush Queue'}</span>
                        </button>
                      )}
                    </div>
                  </section>

                  {/* Full JSON Backup Export */}
                  <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                          Export All Helios Data (JSON)
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                          Downloads your full archive across all 10 modules (tasks, GATE, workouts,
                          transactions, goals, chess, books, and journal). Auth tokens are never
                          included.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleExport}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export JSON Backup</span>
                      </button>
                      {exportConfirmation && (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {exportConfirmation}
                        </span>
                      )}
                    </div>
                  </section>

                  {/* Per-Module Data & AI Privacy Inventory */}
                  <section className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-cyan-300/80">
                      Module Data &amp; AI Privacy Overview
                    </h3>
                    <div className="rounded-xl border border-slate-200 dark:border-sky-400/15 overflow-x-auto">
                      <table className="w-full min-w-[320px] text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-sky-400/15 bg-slate-50/80 dark:bg-[#0B111E] text-[11px] text-slate-500 dark:text-slate-400">
                            <th className="py-2 px-3 font-medium">Module</th>
                            <th className="py-2 px-3 font-medium text-right">Records</th>
                            <th className="py-2 px-3 font-medium text-right">Status</th>
                            <th className="py-2 px-3 font-medium text-right">AI Context</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-sky-400/10 text-xs">
                          {liveModules.map((def) => {
                            const modState = prefs.modules[def.id];
                            const count = moduleRecordCounts?.[def.id] ?? 0;
                            return (
                              <tr key={def.id} className="text-slate-700 dark:text-slate-300">
                                <td className="py-2 px-3 font-medium text-slate-900 dark:text-white">
                                  <span className="inline-flex items-center gap-1">
                                    {def.label}
                                    {def.isSensitive && (
                                      <Lock className="w-3 h-3 text-amber-500 shrink-0" />
                                    )}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                                  {count}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  <span
                                    className={
                                      modState.status === 'paused'
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }
                                  >
                                    {modState.status === 'paused' ? 'Paused' : 'Active'}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-right font-mono">
                                  <span
                                    className={
                                      modState.status === 'active' && modState.allowAiAccess
                                        ? 'text-sky-600 dark:text-cyan-400'
                                        : 'text-slate-400 dark:text-slate-500'
                                    }
                                  >
                                    {modState.status === 'active' && modState.allowAiAccess
                                      ? 'On'
                                      : 'Private'}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Shared-Device Cleanup */}
                  <section className="rounded-xl border border-rose-200/80 dark:border-rose-500/25 bg-rose-50/40 dark:bg-rose-950/15 p-4 space-y-3">
                    <div>
                      <h3 className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                        Local Cache &amp; Shared-Device Cleanup
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                        Wipe IndexedDB, local storage caches, and OAuth tokens on this browser. Your
                        synced cloud records in Firestore remain safely stored under your account.
                      </p>
                    </div>

                    <div className="space-y-2">
                      {!confirmClearCache ? (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmClearCache(true);
                            setConfirmSignOutWipe(false);
                          }}
                          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#10192B] text-slate-700 dark:text-slate-200 hover:border-rose-300 dark:hover:border-rose-500/40 transition-colors"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                            <span>Clear Local Cache (Keep Cloud Data)</span>
                          </span>
                        </button>
                      ) : (
                        <div className="rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-[#10192B] p-3 space-y-2">
                          <p className="text-xs text-slate-700 dark:text-slate-200">
                            Clear all IndexedDB and localStorage caches on this device? Unsynced
                            pending items ({totalQueued}) will be discarded locally.
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isClearingCache}
                              onClick={() => void handleClearCache()}
                              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
                            >
                              {isClearingCache ? 'Clearing...' : 'Confirm Clear Cache'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmClearCache(false)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {!confirmSignOutWipe ? (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmSignOutWipe(true);
                            setConfirmClearCache(false);
                          }}
                          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#10192B] text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                        >
                          <span className="inline-flex items-center gap-2">
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Sign Out &amp; Wipe This Device</span>
                          </span>
                        </button>
                      ) : (
                        <div className="rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-[#10192B] p-3 space-y-2">
                          <p className="text-xs text-slate-700 dark:text-slate-200">
                            Sign out of Helios and erase all local data &amp; tokens from this
                            browser? Recommended on shared or lab computers.
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isClearingCache}
                              onClick={() => void handleSignOutWipe()}
                              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
                            >
                              {isClearingCache ? 'Wiping...' : 'Sign Out & Wipe'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSignOutWipe(false)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-sky-400/15 bg-slate-50/80 dark:bg-[#0B111E] flex items-center justify-between gap-3">
              {activeTab === 'controls' ? (
                <button
                  type="button"
                  onClick={() => onChangePrefs(getDefaultHeliosPreferences())}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Defaults</span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  API traffic is never cached in SW HTTP caches
                </span>
              )}

              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 hover:bg-sky-500 dark:bg-cyan-500 dark:hover:bg-cyan-400 dark:text-slate-950 text-white transition-colors"
              >
                Done
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
