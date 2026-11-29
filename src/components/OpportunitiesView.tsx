import { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Bookmark,
  BookmarkCheck,
  CalendarCheck2,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  CalendarDraft,
  GroundingSource,
  Opportunity,
  OpportunityCategory,
  RegisteredEvent,
  StudentProfile,
} from '../types/workspace';
import { buildDraftFromOpportunity } from '../lib/dateUtils';
import { playSoftChime } from '../lib/notifications';
import { RegisteredCountdownsStrip } from './RegisteredCountdownsStrip';

type CategoryFilter = 'all' | OpportunityCategory | 'linkedin_email' | 'tracked';

interface OpportunitiesViewProps {
  profile: StudentProfile;
  opportunities: Opportunity[];
  groundingSources: GroundingSource[];
  registeredEvents: RegisteredEvent[];
  trackedIds: Set<string>;
  syncedSourceIds: Set<string>;
  isLoading: boolean;
  isExtractingPaste: boolean;
  error: string | null;
  lastFetchedIso: string | null;
  soundEnabled: boolean;
  onUpdateProfile: (next: StudentProfile) => void;
  onRefreshOpportunities: (focusTrack?: string) => void;
  onQuickPasteExtract: (text: string, url: string) => Promise<boolean>;
  onToggleTrack: (opp: Opportunity) => void;
  onToggleRegistered: (opp: Opportunity) => void;
  onAddCustomRegisteredEvent: (ev: Omit<RegisteredEvent, 'id' | 'isCustom'>) => void;
  onRemoveRegisteredEvent: (eventId: string) => void;
  onSendOpportunityAlert: (opp: Opportunity) => void;
  onRequestCalendarCreate: (draft: CalendarDraft) => void;
}

const CATEGORY_LABELS: Record<OpportunityCategory, string> = {
  tech_hackathon: 'Tech Hackathon',
  business_hackathon: 'Business & Case',
  ai_ds_challenge: 'AI & DS Challenge',
  internship: 'Internship / Fellowship',
};

const SKILL_CHECKS_KEY = 'kairo_opp_skill_checks_v1';

function loadSkillChecks(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SKILL_CHECKS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function OpportunitiesView({
  profile,
  opportunities,
  groundingSources,
  registeredEvents,
  trackedIds,
  syncedSourceIds,
  isLoading,
  isExtractingPaste,
  error,
  lastFetchedIso,
  soundEnabled,
  onUpdateProfile,
  onRefreshOpportunities,
  onQuickPasteExtract,
  onToggleTrack,
  onToggleRegistered,
  onAddCustomRegisteredEvent,
  onRemoveRegisteredEvent,
  onSendOpportunityAlert,
  onRequestCalendarCreate,
}: OpportunitiesViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [beginnerOnly, setBeginnerOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileDraft, setProfileDraft] = useState<StudentProfile>(profile);
  const [skillChecks, setSkillChecks] = useState<Record<string, boolean>>(loadSkillChecks);

  // Quick-Paste LinkedIn Post / URL Drawer state
  const [showQuickPaste, setShowQuickPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteUrl, setPasteUrl] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);

  const registeredIdSet = useMemo(
    () => new Set(registeredEvents.map((e) => e.id)),
    [registeredEvents]
  );

  const toggleSkillCheck = (oppId: string, skillIndex: number) => {
    const key = `${oppId}:${skillIndex}`;
    setSkillChecks((prev) => {
      const nextVal = !prev[key];
      if (nextVal && soundEnabled) {
        playSoftChime('complete');
      }
      const next = { ...prev, [key]: nextVal };
      try {
        localStorage.setItem(SKILL_CHECKS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const counts = useMemo(() => {
    const c = {
      all: opportunities.length,
      tech_hackathon: 0,
      business_hackathon: 0,
      ai_ds_challenge: 0,
      internship: 0,
      linkedin_email: 0,
      tracked: 0,
    };
    for (const opp of opportunities) {
      if (opp.category in c) {
        c[opp.category]++;
      }
      if (opp.sourceType === 'linkedin_email' || opp.sourceType === 'quick_paste') {
        c.linkedin_email++;
      }
      if (trackedIds.has(opp.id)) {
        c.tracked++;
      }
    }
    return c;
  }, [opportunities, trackedIds]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return opportunities.filter((opp) => {
      if (categoryFilter === 'tracked' && !trackedIds.has(opp.id)) return false;
      if (
        categoryFilter === 'linkedin_email' &&
        opp.sourceType !== 'linkedin_email' &&
        opp.sourceType !== 'quick_paste'
      ) {
        return false;
      }
      if (
        categoryFilter !== 'all' &&
        categoryFilter !== 'tracked' &&
        categoryFilter !== 'linkedin_email' &&
        opp.category !== categoryFilter
      ) {
        return false;
      }
      if (beginnerOnly && opp.prerequisites.firstYearReadiness !== 'Beginner Friendly') {
        return false;
      }
      if (q) {
        const hay = [
          opp.title,
          opp.organizer,
          opp.tier,
          opp.roleOrTrack || '',
          opp.summary,
          opp.eligibility,
          ...(opp.relevanceTags || []),
          ...opp.prerequisites.mustHaveSkills,
          ...opp.prerequisites.goodToKnow,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [opportunities, categoryFilter, trackedIds, beginnerOnly, searchQuery]);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile(profileDraft);
    setEditingProfile(false);
  };

  const handleQuickPasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasteError(null);
    if (!pasteText.trim() && !pasteUrl.trim()) {
      setPasteError('Paste a LinkedIn post snippet or registration URL first.');
      return;
    }
    const ok = await onQuickPasteExtract(pasteText.trim(), pasteUrl.trim());
    if (ok) {
      setPasteText('');
      setPasteUrl('');
      setShowQuickPaste(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
            Live Opportunities Radar
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Zero-cost public feeds + LinkedIn Mail extractions · Ranked for {profile.year}{' '}
            {profile.branch}
            {lastFetchedIso && (
              <span className="font-mono tabular-nums text-xs text-slate-400 dark:text-slate-500 ml-2">
                · Cached{' '}
                {new Date(lastFetchedIso).toLocaleTimeString(undefined, {
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowQuickPaste((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              showQuickPaste
                ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-sky-400/25 bg-white dark:bg-[#0B1221] text-slate-700 dark:text-sky-200 hover:border-sky-500'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Quick-Paste LinkedIn Post / URL</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setProfileDraft(profile);
              setEditingProfile((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Profile</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onRefreshOpportunities(
                categoryFilter === 'all' ||
                  categoryFilter === 'tracked' ||
                  categoryFilter === 'linkedin_email'
                  ? 'all'
                  : categoryFilter
              )
            }
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Refreshing Feeds...' : 'Force Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Pinned Registered Event Live Countdowns Strip */}
      <RegisteredCountdownsStrip
        events={registeredEvents}
        syncedSourceIds={syncedSourceIds}
        onAddCustomEvent={onAddCustomRegisteredEvent}
        onRemoveEvent={onRemoveRegisteredEvent}
        onSyncToCalendar={onRequestCalendarCreate}
      />

      {/* Quick-Paste LinkedIn Post / URL Extraction Drawer */}
      <AnimatePresence initial={false}>
        {showQuickPaste && (
          <motion.form
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleQuickPasteSubmit}
            className="hud-panel rounded-xl border border-sky-400/35 bg-white dark:bg-[#0B1221] p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-sky-500" />
                  <span>Quick-Paste LinkedIn Post or Hackathon URL</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Copy any LinkedIn hackathon/internship post or registration link while browsing —
                  Kairo extracts deadlines, prerequisites, and the direct link into your radar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickPaste(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Registration / LinkedIn Post URL (optional if pasting text)
                </label>
                <input
                  type="url"
                  value={pasteUrl}
                  onChange={(e) => setPasteUrl(e.target.value)}
                  placeholder="https://www.linkedin.com/posts/... or https://unstop.com/..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  LinkedIn Post Text / Opportunity Details
                </label>
                <textarea
                  rows={4}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="Paste the full LinkedIn post about a hackathon, IIT summer research internship, or competition..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {pasteError && <p className="text-xs text-rose-600 dark:text-rose-400">{pasteError}</p>}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowQuickPaste(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isExtractingPaste}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white transition-colors"
              >
                <Sparkles className={`w-3.5 h-3.5 ${isExtractingPaste ? 'animate-spin' : ''}`} />
                <span>
                  {isExtractingPaste ? 'Extracting with Flash-Lite...' : 'Auto-Extract & Add to Radar'}
                </span>
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Collapsible Student Profile Editor */}
      <AnimatePresence initial={false}>
        {editingProfile && (
          <motion.form
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Student Profile for Prerequisite Matching
              </p>
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Year &amp; Degree
                </label>
                <input
                  type="text"
                  value={profileDraft.year}
                  onChange={(e) => setProfileDraft({ ...profileDraft, year: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Specialization / Branch
                </label>
                <input
                  type="text"
                  value={profileDraft.branch}
                  onChange={(e) => setProfileDraft({ ...profileDraft, branch: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  University / Institute
                </label>
                <input
                  type="text"
                  value={profileDraft.university}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, university: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  City
                </label>
                <input
                  type="text"
                  value={profileDraft.city}
                  onChange={(e) => setProfileDraft({ ...profileDraft, city: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
              >
                Save &amp; Sync Profile
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 flex items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => onRefreshOpportunities('all')}
            className="text-xs font-semibold underline shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 w-fit max-w-full overflow-x-auto">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'ai_ds_challenge', label: `AI & DS (${counts.ai_ds_challenge})` },
              { id: 'tech_hackathon', label: `Tech Hackathons (${counts.tech_hackathon})` },
              { id: 'business_hackathon', label: `Business & Case (${counts.business_hackathon})` },
              { id: 'internship', label: `Internships (${counts.internship})` },
              { id: 'linkedin_email', label: `LinkedIn & Pasted (${counts.linkedin_email})` },
              { id: 'tracked', label: `Tracked (${counts.tracked})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                categoryFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Devpost, IIT, LinkedIn, AI/DS, Unstop, internship..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setBeginnerOnly((b) => !b)}
            className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              beginnerOnly
                ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                : 'border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Check className={`w-3.5 h-3.5 ${beginnerOnly ? 'opacity-100' : 'opacity-30'}`} />
            <span>1st-Year Beginner Friendly</span>
          </button>
        </div>
      </div>

      {/* Opportunities List */}
      <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] overflow-hidden">
        {isLoading && opportunities.length === 0 ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="px-6 py-5 animate-pulse space-y-2.5">
                <div className="h-4 w-2/5 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-3.5 w-3/4 bg-slate-100 dark:bg-slate-800/80 rounded" />
                <div className="h-3 w-1/2 bg-slate-100 dark:bg-slate-800/60 rounded" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              {opportunities.length === 0
                ? 'Load zero-cost public hackathon & internship feeds'
                : 'No opportunities match your filter'}
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {opportunities.length === 0
                ? 'Pull live Devpost hackathons, open-source internship feeds, LinkedIn extractions, and India top-institute portals with zero AI quota cost.'
                : 'Try clearing your search or switching back to All categories.'}
            </p>
            <button
              type="button"
              onClick={
                opportunities.length === 0
                  ? () => onRefreshOpportunities('all')
                  : () => {
                      setCategoryFilter('all');
                      setSearchQuery('');
                      setBeginnerOnly(false);
                    }
              }
              className="px-4 py-2 text-sm font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors"
            >
              {opportunities.length === 0 ? 'Load Live Public Feeds' : 'Reset Filters'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-sky-400/10">
            {filtered.map((opp) => {
              const isExpanded = expandedId === opp.id;
              const isTracked = trackedIds.has(opp.id);
              const isRegistered = registeredIdSet.has(opp.id);
              const isSynced = syncedSourceIds.has(`opportunity:${opp.id}`);

              const mustCount = opp.prerequisites.mustHaveSkills.length;
              const readyCount = opp.prerequisites.mustHaveSkills.filter(
                (_, idx) => skillChecks[`${opp.id}:${idx}`]
              ).length;

              const readinessColor =
                opp.prerequisites.firstYearReadiness === 'Beginner Friendly'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : opp.prerequisites.firstYearReadiness === 'Team Recommended'
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-amber-700 dark:text-amber-400';

              const sourceOriginLabel =
                opp.sourceType === 'linkedin_email'
                  ? 'LinkedIn Mail'
                  : opp.sourceType === 'quick_paste'
                  ? 'Quick-Paste'
                  : opp.sourceName || 'Public Feed';

              return (
                <div key={opp.id} className="transition-colors">
                  <div className="px-5 sm:px-6 py-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-sky-400/5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : opp.id)}
                      className="text-left flex-1 min-w-0 space-y-1.5 focus-visible:outline-2 focus-visible:outline-sky-600 rounded"
                    >
                      {/* Unboxed Metadata Line */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {opp.organizer}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{CATEGORY_LABELS[opp.category] || opp.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-sky-700 dark:text-sky-400 font-medium">
                          {sourceOriginLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{opp.locationMode}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium ${readinessColor}`}>
                          {opp.prerequisites.firstYearReadiness}
                        </span>
                      </div>

                      <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                        {opp.title}
                      </h3>

                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
                        {opp.summary}
                      </p>

                      {/* Deadline + Key Prerequisites Inline Preview */}
                      <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                          Deadline: {opp.deadlineDisplay}
                        </span>
                        {opp.eventDateDisplay && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-sky-700 dark:text-sky-300">
                              Event: {opp.eventDateDisplay}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="text-slate-600 dark:text-slate-400">
                          Prerequisites:{' '}
                          <span className="text-slate-800 dark:text-slate-200">
                            {opp.prerequisites.mustHaveSkills.slice(0, 3).join(', ')}
                          </span>
                        </span>
                        {mustCount > 0 && readyCount > 0 && (
                          <>
                            <span
                              aria-hidden="true"
                              className="text-slate-300 dark:text-slate-700"
                            >
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-medium">
                              {readyCount}/{mustCount} skills checked
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {/* Open Form / Website External Link Button */}
                      {opp.sourceUrl && (
                        <a
                          href={opp.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/25 bg-white dark:bg-slate-900 text-slate-800 dark:text-sky-200 hover:border-sky-500 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>Open Form / Website</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}

                      {/* Mark as Registered Toggle (pins to Registered Countdowns strip) */}
                      <button
                        type="button"
                        onClick={() => onToggleRegistered(opp)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          isRegistered
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500/60'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isRegistered ? 'Registered' : 'Mark as Registered'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleTrack(opp)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          isTracked
                            ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                        title="Enable deadline push alerts"
                      >
                        {isTracked ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        <span>{isTracked ? 'Alerts On' : 'Alert'}</span>
                      </button>

                      {isSynced ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 px-2 py-1.5 whitespace-nowrap shrink-0">
                          <CalendarCheck2 className="w-3.5 h-3.5" />
                          On Calendar
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRequestCalendarCreate(buildDraftFromOpportunity(opp))}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors whitespace-nowrap shrink-0"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>Calendar</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : opp.id)}
                        aria-label={isExpanded ? 'Collapse prerequisites' : 'Expand prerequisites'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Prerequisites & Readiness Checklist */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="px-5 sm:px-6 pb-6 pt-4 bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800/80 space-y-5"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          {/* Must-Have Knowledge Checklist */}
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                                What You Need to Know Before Participating
                              </p>
                              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {readyCount}/{mustCount} ready
                              </span>
                            </div>
                            <ul className="space-y-2">
                              {opp.prerequisites.mustHaveSkills.map((skill, idx) => {
                                const checked = Boolean(skillChecks[`${opp.id}:${idx}`]);
                                return (
                                  <li key={idx}>
                                    <button
                                      type="button"
                                      onClick={() => toggleSkillCheck(opp.id, idx)}
                                      className="flex items-start gap-2.5 text-left text-sm group w-full"
                                    >
                                      <span
                                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                          checked
                                            ? 'bg-emerald-600 border-emerald-600 text-white'
                                            : 'border-slate-300 dark:border-slate-600 group-hover:border-sky-600'
                                        }`}
                                      >
                                        {checked && <Check className="w-3 h-3" />}
                                      </span>
                                      <span
                                        className={
                                          checked
                                            ? 'line-through text-slate-400 dark:text-slate-500'
                                            : 'text-slate-700 dark:text-slate-300'
                                        }
                                      >
                                        {skill}
                                      </span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>

                          {/* Good to Know + 1st-Year Tip */}
                          <div className="space-y-3">
                            <div>
                              <p className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                                Helpful Bonus Skills
                              </p>
                              <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-400">
                                {opp.prerequisites.goodToKnow.map((bonus, idx) => (
                                  <li key={idx} className="flex items-start gap-2">
                                    <span className="text-slate-400 select-none">–</span>
                                    <span>{bonus}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 space-y-1 text-xs">
                              <p className="text-slate-600 dark:text-slate-400">
                                Eligibility:{' '}
                                <span className="text-slate-800 dark:text-slate-200 font-medium">
                                  {opp.eligibility}
                                </span>
                              </p>
                              <p className="text-slate-600 dark:text-slate-400">
                                Suggested prep:{' '}
                                <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 font-medium">
                                  {opp.prerequisites.prepTimeHint}
                                </span>
                              </p>
                              <p className="text-slate-700 dark:text-slate-300 pt-1 leading-relaxed">
                                1st-year tip: {opp.prerequisites.quickPrepTip}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Footer Actions inside Expanded Drawer */}
                        <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => onSendOpportunityAlert(opp)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            <BellRing className="w-3.5 h-3.5" />
                            <span>Send push alert with prerequisites now</span>
                          </button>

                          {opp.sourceUrl && (
                            <a
                              href={opp.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400"
                            >
                              <span>Open Form / Official Website</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Public Zero-Cost Feed Sources */}
      {groundingSources.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-sky-400/15 bg-white dark:bg-[#0B1221] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
            <Globe className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Zero-Cost Live Public Feeds</span>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
            {groundingSources.map((src) => (
              <a
                key={src.uri}
                href={src.uri}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:underline max-w-[260px]"
              >
                <span className="truncate">{src.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Subtle Reminder Note */}
      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Bell className="w-3.5 h-3.5 shrink-0" />
        <span>
          Mark any event as Registered to pin live countdowns at the top of Kairo and sync to Google
          Calendar in one click.
        </span>
      </div>
    </div>
  );
}
