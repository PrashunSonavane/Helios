import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  CalendarDraft,
  ClassroomEmail,
  EmailAnalysis,
  LinkedInEmail,
  Opportunity,
} from '../types/workspace';
import { buildDraftFromEmailAnalysis, buildDraftFromOpportunity } from '../lib/dateUtils';

type MailChannel = 'classroom' | 'linkedin';
type EmailFilter = 'all' | 'dates' | 'action';

interface InboxDigestViewProps {
  emails: ClassroomEmail[];
  linkedinEmails: LinkedInEmail[];
  linkedinOpportunities: Opportunity[];
  analyses: Record<string, EmailAnalysis>;
  syncedSourceIds: Set<string>;
  isLoadingEmails: boolean;
  isAnalyzingEmails: boolean;
  isExtractingLinkedIn: boolean;
  analysisError: string | null;
  linkedinError: string | null;
  onAnalyzeEmails: () => void;
  onExtractLinkedIn: () => void;
  onRequestCalendarCreate: (draft: CalendarDraft) => void;
  onRefresh: () => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  assignment: 'Assignment',
  deadline_change: 'Deadline Update',
  announcement: 'Announcement',
  material: 'Course Material',
  grade: 'Grade Returned',
  other: 'Update',
};

export function InboxDigestView({
  emails,
  linkedinEmails,
  linkedinOpportunities,
  analyses,
  syncedSourceIds,
  isLoadingEmails,
  isAnalyzingEmails,
  isExtractingLinkedIn,
  analysisError,
  linkedinError,
  onAnalyzeEmails,
  onExtractLinkedIn,
  onRequestCalendarCreate,
  onRefresh,
}: InboxDigestViewProps) {
  const [channel, setChannel] = useState<MailChannel>('classroom');
  const [filter, setFilter] = useState<EmailFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedEmailId, setExpandedEmailId] = useState<string | null>(null);

  const datesCount = useMemo(
    () => emails.filter((e) => Boolean(analyses[e.id]?.hasEvent)).length,
    [emails, analyses]
  );

  const actionCount = useMemo(
    () => emails.filter((e) => Boolean(analyses[e.id]?.actionRequired)).length,
    [emails, analyses]
  );

  const filteredClassroomEmails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return emails.filter((email) => {
      const a = analyses[email.id];
      if (filter === 'dates' && !a?.hasEvent) return false;
      if (filter === 'action' && !a?.actionRequired) return false;
      if (q) {
        const hay = `${email.subject} ${email.snippet} ${a?.summary || ''} ${a?.courseName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [emails, analyses, filter, searchQuery]);

  const filteredLinkedInEmails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return linkedinEmails;
    return linkedinEmails.filter((e) =>
      `${e.subject} ${e.snippet} ${e.from}`.toLowerCase().includes(q)
    );
  }, [linkedinEmails, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Dual-Source Mail Digest
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>
              Strictly scoped to{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">
                classroom.google.com
              </span>{' '}
              and{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">linkedin.com</span>{' '}
              (last 14 days) — isolated cleanly so LinkedIn never mixes into college assignments.
            </span>
          </p>
        </div>

        {channel === 'classroom' ? (
          <button
            type="button"
            onClick={onAnalyzeEmails}
            disabled={isAnalyzingEmails || isLoadingEmails || emails.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isAnalyzingEmails ? 'animate-spin' : ''}`} />
            <span>
              {isAnalyzingEmails ? 'Batch Summarizing...' : 'Force Refresh Classroom Digest'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onExtractLinkedIn}
            disabled={isExtractingLinkedIn || isLoadingEmails || linkedinEmails.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isExtractingLinkedIn ? 'animate-spin' : ''}`} />
            <span>
              {isExtractingLinkedIn
                ? 'Filtering & Extracting...'
                : 'Force Extract LinkedIn Opportunities'}
            </span>
          </button>
        )}
      </div>

      {/* Isolated Channel Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setChannel('classroom')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap tabular-nums ${
              channel === 'classroom'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Google Classroom ({emails.length})
          </button>
          <button
            type="button"
            onClick={() => setChannel('linkedin')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap tabular-nums ${
              channel === 'linkedin'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            LinkedIn Opportunity Alerts ({linkedinEmails.length})
          </button>
        </div>

        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              channel === 'classroom'
                ? 'Search Classroom notifications...'
                : 'Search LinkedIn alerts...'
            }
            className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
        </div>
      </div>

      {/* CHANNEL 1: GOOGLE CLASSROOM ONLY */}
      {channel === 'classroom' && (
        <>
          {analysisError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300"
            >
              {analysisError}
            </div>
          )}

          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(
              [
                { id: 'all', label: `All (${emails.length})` },
                { id: 'dates', label: `With Dates (${datesCount})` },
                { id: 'action', label: `Action Needed (${actionCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  filter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
            {isLoadingEmails ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="px-6 py-5 animate-pulse space-y-2.5">
                    <div className="h-4 w-2/3 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-3.5 w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
                  </div>
                ))}
              </div>
            ) : filteredClassroomEmails.length === 0 ? (
              <div className="px-6 py-14 text-center space-y-3">
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  {emails.length === 0
                    ? 'No Google Classroom emails in the last 14 days'
                    : 'No Classroom emails match this filter'}
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  This view shows exclusively messages from classroom.google.com.
                </p>
                <button
                  type="button"
                  onClick={emails.length === 0 ? onRefresh : () => setFilter('all')}
                  className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {emails.length === 0 ? 'Check Again' : 'Show All Classroom Emails'}
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredClassroomEmails.map((email) => {
                  const analysis = analyses[email.id];
                  const isExpanded = expandedEmailId === email.id;
                  const isSynced = syncedSourceIds.has(`email:${email.id}`);

                  return (
                    <div key={email.id} className="px-5 sm:px-6 py-5 space-y-3">
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {analysis?.courseName || 'Google Classroom'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {analysis
                                ? CATEGORY_LABELS[analysis.category] || 'Update'
                                : 'Notification'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{email.dateDisplay}</span>
                            {analysis?.actionRequired && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-amber-600 dark:text-amber-400">
                                  Action Required
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                            {email.subject}
                          </h3>

                          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                            {analysis?.summary || email.snippet}
                          </p>

                          {analysis?.hasEvent && (
                            <p className="text-xs text-sky-700 dark:text-sky-400 font-medium pt-0.5">
                              Detected date:{' '}
                              <span className="font-mono tabular-nums">
                                {analysis.startIso || 'Scheduled'}
                              </span>
                              {analysis.eventTitle ? ` · ${analysis.eventTitle}` : ''}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isSynced ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 px-2.5 py-1.5 whitespace-nowrap shrink-0">
                              <CalendarCheck2 className="w-3.5 h-3.5" />
                              On Calendar
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                onRequestCalendarCreate(
                                  buildDraftFromEmailAnalysis(email, analysis)
                                )
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                                analysis?.hasEvent
                                  ? 'bg-sky-600 hover:bg-sky-500 text-white'
                                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              <CalendarPlus className="w-3.5 h-3.5" />
                              <span>
                                {analysis?.hasEvent ? 'Add Date to Calendar' : 'Schedule'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setExpandedEmailId(isExpanded ? null : email.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                          >
                            <span>{isExpanded ? 'Hide' : 'Full Text'}</span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-2">
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            From: {email.from}
                          </p>
                          <div className="whitespace-pre-line leading-relaxed max-w-3xl max-h-72 overflow-y-auto pr-2">
                            {email.body || email.snippet}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* CHANNEL 2: LINKEDIN OPPORTUNITY ALERTS */}
      {channel === 'linkedin' && (
        <div className="space-y-6">
          {linkedinError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300"
            >
              {linkedinError}
            </div>
          )}

          {/* Extracted Clean Opportunities from LinkedIn Mail */}
          <section className="rounded-xl border border-slate-200 dark:border-sky-400/20 bg-white dark:bg-[#0B1221] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-sky-400/15 flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Extracted Hackathons &amp; Internships ({linkedinOpportunities.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Noise-filtered in a single batched Flash-Lite pass and automatically synced to
                  your Opportunities Radar.
                </p>
              </div>
            </div>

            {linkedinOpportunities.length === 0 ? (
              <div className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {linkedinEmails.length === 0
                  ? 'No @linkedin.com emails found in the last 14 days.'
                  : 'No hackathons or internships extracted yet (social noise is filtered out automatically). Click Force Extract LinkedIn Opportunities to scan again.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
                {linkedinOpportunities.map((opp) => (
                  <div
                    key={opp.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-mono text-sky-600 dark:text-sky-400">
                        {opp.organizer} · {opp.roleOrTrack || opp.category} · Deadline:{' '}
                        {opp.deadlineDisplay}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {opp.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400">{opp.summary}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {opp.sourceUrl && (
                        <a
                          href={opp.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/25 text-slate-700 dark:text-sky-200 hover:border-sky-500 whitespace-nowrap"
                        >
                          <span>Open Link</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onRequestCalendarCreate(buildDraftFromOpportunity(opp))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white whitespace-nowrap"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        <span>Calendar</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Raw LinkedIn Emails Received (14d) */}
          <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-sky-400/15">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Recent @linkedin.com Emails ({filteredLinkedInEmails.length})
              </h2>
            </div>

            {filteredLinkedInEmails.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No LinkedIn alert emails found in the last 14 days.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLinkedInEmails.map((email) => (
                  <div key={email.id} className="px-6 py-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="truncate">{email.from}</span>
                      <span className="font-mono tabular-nums shrink-0">{email.dateDisplay}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {email.subject}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {email.snippet}
                    </p>
                    {email.links.length > 0 && (
                      <div className="pt-1 flex flex-wrap gap-3">
                        {email.links.slice(0, 2).map((link) => (
                          <a
                            key={link}
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 hover:underline max-w-xs truncate"
                          >
                            <span className="truncate">{link}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
