import { Bell, BellRing, Check, Compass, Volume2, VolumeX } from 'lucide-react';
import type { AlertLogItem, Assignment, NotificationPrefs, Opportunity } from '../types/workspace';
import { formatDueDateDisplay, formatRelativeCountdown, isAssignmentDone } from '../lib/dateUtils';
import { formatLeadTimeLabel } from '../lib/notifications';

interface AlertsViewProps {
  permission: NotificationPermission | 'unsupported';
  prefs: NotificationPrefs;
  assignments: Assignment[];
  trackedOpportunities: Opportunity[];
  alertLog: AlertLogItem[];
  onRequestPermission: () => void;
  onUpdatePrefs: (next: NotificationPrefs) => void;
  onSendTestNotification: () => void;
  onSendTestOpportunityAlert: () => void;
  onClearLog: () => void;
}

const LEAD_TIME_OPTIONS = [
  { minutes: 2880, label: '2 days before' },
  { minutes: 1440, label: '24 hours before' },
  { minutes: 180, label: '3 hours before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 30, label: '30 minutes before' },
];

export function AlertsView({
  permission,
  prefs,
  assignments,
  trackedOpportunities,
  alertLog,
  onRequestPermission,
  onUpdatePrefs,
  onSendTestNotification,
  onSendTestOpportunityAlert,
  onClearLog,
}: AlertsViewProps) {
  const now = new Date();

  const toggleLeadTime = (mins: number) => {
    const exists = prefs.leadTimesMinutes.includes(mins);
    const next = exists
      ? prefs.leadTimesMinutes.filter((m) => m !== mins)
      : [...prefs.leadTimesMinutes, mins].sort((a, b) => b - a);
    onUpdatePrefs({ ...prefs, leadTimesMinutes: next });
  };

  const upcomingWatched = assignments
    .filter((a) => !isAssignmentDone(a) && a.dueDateIso && new Date(a.dueDateIso).getTime() > now.getTime())
    .slice(0, 6);

  const permissionDescription =
    permission === 'granted'
      ? 'Browser push notifications are enabled. Helios watches your Classroom deadlines and tracked hackathons & internships automatically.'
      : permission === 'denied'
      ? 'Notifications are blocked in your browser settings. Enable notifications for this site in your browser permissions, or rely on Helios in-app alerts.'
      : permission === 'unsupported'
      ? 'This browser does not support native push notifications. In-app deadline banners and chimes remain active.'
      : 'Allow browser push notifications so Helios can alert you before assignments and hackathons come due, including prerequisites.';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Deadline & Opportunity Alerts
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Push alerts for Google Classroom due dates and upcoming hackathons & internships with
            prerequisites
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onSendTestOpportunityAlert}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Test Opportunity Alert</span>
          </button>

          <button
            type="button"
            onClick={onSendTestNotification}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <BellRing className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Test Deadline Alert</span>
          </button>
        </div>
      </div>

      {/* Browser Push Permission Banner */}
      <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Browser Push Notifications ·{' '}
              <span
                className={
                  permission === 'granted'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : permission === 'denied'
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-amber-600 dark:text-amber-400'
                }
              >
                {permission === 'granted'
                  ? 'Active'
                  : permission === 'denied'
                  ? 'Blocked'
                  : permission === 'unsupported'
                  ? 'In-App Only'
                  : 'Not Enabled'}
              </span>
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">{permissionDescription}</p>
        </div>

        {permission === 'default' && (
          <button
            type="button"
            onClick={onRequestPermission}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Enable Push Notifications
          </button>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 6 Columns: Reminder Timing Controls */}
        <section className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] p-6 space-y-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Automatic Deadline Watcher
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Monitor pending Classroom assignments every minute
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.enabled}
              onClick={() => onUpdatePrefs({ ...prefs, enabled: !prefs.enabled })}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ${
                prefs.enabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  prefs.enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Hackathon & Internship Alerts
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Alert on upcoming opportunities and include must-have prerequisites
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.opportunityAlertsEnabled}
              onClick={() =>
                onUpdatePrefs({
                  ...prefs,
                  opportunityAlertsEnabled: !prefs.opportunityAlertsEnabled,
                })
              }
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ${
                prefs.opportunityAlertsEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  prefs.opportunityAlertsEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notify me before a deadline:
            </p>
            <div className="space-y-2">
              {LEAD_TIME_OPTIONS.map((opt) => {
                const active = prefs.leadTimesMinutes.includes(opt.minutes);
                return (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => toggleLeadTime(opt.minutes)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-lg border text-sm transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30 text-slate-900 dark:text-white font-medium'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={`w-5 h-5 rounded flex items-center justify-center ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              {prefs.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" />
              )}
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">Gentle Chime</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Soft sound on deadline alerts and focus completions
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.soundEnabled}
              onClick={() => onUpdatePrefs({ ...prefs, soundEnabled: !prefs.soundEnabled })}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors shrink-0 ${
                prefs.soundEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  prefs.soundEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </section>

        {/* Right 6 Columns: Watched Queue + Recent Alerts Log */}
        <div className="lg:col-span-6 space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Watched Opportunities ({trackedOpportunities.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Hackathons & internships monitored with prerequisite alerts
              </p>
            </div>

            {trackedOpportunities.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                Click Track & Alert on any hackathon or internship in Opportunities to receive
                prerequisite reminders before registration closes.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {trackedOpportunities.map((opp) => (
                  <div key={opp.id} className="px-6 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {opp.title}
                      </p>
                      <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                        {opp.deadlineDisplay}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {opp.organizer} · Needs:{' '}
                      {opp.prerequisites.mustHaveSkills.slice(0, 3).join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Watched Classroom Deadlines
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {prefs.enabled && prefs.leadTimesMinutes.length > 0
                  ? `Alerting ${prefs.leadTimesMinutes.map(formatLeadTimeLabel).join(', ')}`
                  : 'Watcher paused or no lead times selected'}
              </p>
            </div>

            {upcomingWatched.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                No upcoming pending assignments with due dates to monitor.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingWatched.map((a) => (
                  <div key={a.id} className="px-6 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {a.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {a.courseName} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatDueDateDisplay(a.dueDateIso, a.hasDueTime)}
                        </span>
                      </p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                      {formatRelativeCountdown(a.dueDateIso, now)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Recent Alert History
              </h3>
              {alertLog.length > 0 && (
                <button
                  type="button"
                  onClick={onClearLog}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>

            {alertLog.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-slate-400">
                No alerts sent yet. Click Test Opportunity Alert or Test Deadline Alert above.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                {alertLog.map((item) => (
                  <div key={item.id} className="px-6 py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {item.title}
                      </p>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                        {new Date(item.timestampIso).toLocaleTimeString(undefined, {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
