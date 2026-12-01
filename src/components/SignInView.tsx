import { useState } from 'react';
import {
  Bell,
  BookOpen,
  Compass,
  Mail,
  Moon,
  Play,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { motion } from 'motion/react';
import { KairoCoreEmblem } from './KairoCoreEmblem';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface SignInViewProps {
  onSignIn: () => void;
  onEnterDemo: () => void;
  isSigningIn: boolean;
  error: string | null;
  isDark: boolean;
  onToggleTheme: () => void;
}

const HERO_IMAGE_PATH = '/src/assets/images/kairo_hud_workspace_dark_1795949917085.jpg';

export function SignInView({
  onSignIn,
  onEnterDemo,
  isSigningIn,
  error,
  isDark,
  onToggleTheme,
}: SignInViewProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="min-h-screen flex flex-col kairo-hud-backdrop text-slate-900 dark:text-slate-100">
      {/* Clean 3-Zone Top Bar */}
      <header className="w-full border-b border-slate-200/80 dark:border-cyan-400/15 bg-white/88 dark:bg-[#040812]/82 backdrop-blur-xl relative">
        <div className="max-w-7xl mx-auto px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            Helios
          </span>

          <nav
            aria-label="Capabilities"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            <a
              href="#features"
              className="hover:text-sky-600 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              Classroom
            </a>
            <a
              href="#features"
              className="hover:text-sky-600 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              Mail Digest
            </a>
            <a
              href="#features"
              className="hover:text-sky-600 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              Opportunities
            </a>
            <a
              href="#features"
              className="hover:text-sky-600 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              Calendar Sync
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2.5 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors focus-visible:outline-2 focus-visible:outline-sky-500"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Balanced 2-Column Split */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 lg:px-10 py-10 lg:py-16 flex flex-col justify-between gap-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left Column: Precision Greeting + Official Google Sign-In */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 flex flex-col justify-center py-2 lg:py-8"
          >
            <div className="flex items-center gap-3 mb-5">
              <KairoCoreEmblem size="md" active={isSigningIn} />
              <p className="text-sm font-medium text-sky-600 dark:text-sky-400">
                Personal Command Deck · Ready for you, Boss
              </p>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-slate-900 dark:text-white text-balance mb-5">
              Every deadline, Classroom brief, and hackathon—under your control, Boss.
            </h1>

            <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl mb-8">
              Helios syncs your Google Classroom coursework, extracts dates exclusively from Google
              Classroom emails, schedules confirmed Google Calendar blocks, and tracks upcoming
              hackathons and internships with exact prerequisites.
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 mb-4">
              <button
                type="button"
                onClick={onSignIn}
                disabled={isSigningIn}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {isSigningIn ? 'Connecting Google Workspace...' : 'Sign in with Google'}
                  </span>
                  <span style={{ display: 'none' }}>Sign in with Google</span>
                </div>
              </button>

              <button
                type="button"
                onClick={onEnterDemo}
                disabled={isSigningIn}
                className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-sky-500/40 dark:border-cyan-400/35 bg-sky-50 dark:bg-cyan-500/12 text-sky-700 dark:text-cyan-200 hover:bg-sky-100 dark:hover:bg-cyan-500/20 text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                <span>Try Live Demo (No Sign-In Required)</span>
              </button>

              <PWAInstallButton compact />
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 max-w-lg">
              Live Demo opens an isolated B.Tech student sandbox pre-loaded across all 10 Helios
              modules — no Google login required and zero impact on real accounts.
            </p>

            {error && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <div className="flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-200 dark:border-cyan-400/15 max-w-lg">
              <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-cyan-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Strict privacy protocol: Helios isolates{' '}
                <span className="font-mono text-slate-700 dark:text-cyan-200">
                  classroom.google.com
                </span>{' '}
                coursework from{' '}
                <span className="font-mono text-slate-700 dark:text-cyan-200">linkedin.com</span>{' '}
                opportunity alerts. Personal mail is never accessed, and every Calendar write waits
                for your approval.
              </p>
            </div>
          </motion.div>

          {/* Right Column: Full-Bleed Stark-Inspired Workshop Visual */}
          <motion.div
            initial={{ opacity: 0, scale: 0.985 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-sky-400/20 bg-slate-900 min-h-[340px] lg:min-h-[460px] hud-panel"
          >
            {!imgError ? (
              <img
                src={HERO_IMAGE_PATH}
                alt="Minimalist dark engineering studio desk with a notebook, titanium pen, and cool sky-blue geometric wireframe ring"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full lg:h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-10 bg-gradient-to-br from-slate-950 to-slate-900 text-center">
                <KairoCoreEmblem size="lg" />
                <p className="font-display text-lg font-semibold text-white mt-4">
                  Helios Command Deck
                </p>
                <p className="text-sm text-slate-400 mt-1">
                  Classroom deadlines, mail summaries, and opportunity radar
                </p>
              </div>
            )}

            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#040810]/90 via-[#040810]/50 to-transparent p-6 sm:p-8 text-white">
              <p className="font-display text-lg font-semibold tracking-tight">
                Always ahead of the curve, Boss.
              </p>
              <p className="text-xs sm:text-sm text-sky-100/80 mt-1">
                Google Classroom · Classroom Mail Only · Hackathons & Internships · Push Alerts
              </p>
            </div>
          </motion.div>
        </div>

        {/* Full-Width 4-Column Feature Strip Below the Split */}
        <section
          id="features"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-8 border-t border-slate-200 dark:border-sky-400/15"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
              <BookOpen className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Classroom Tracking</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Live assignments, countdowns, and step-by-step AI study breakdowns for every course.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
              <Mail className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Classroom-Only Mail</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Reads strictly classroom.google.com notifications to extract summaries and dates.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
              <Compass className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Opportunity Radar</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Live hackathons & internships from top institutes with tailored 1st-year prerequisites.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-semibold text-sm">
              <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <span>Push Alerts & Calendar</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Confirmed Google Calendar scheduling plus proactive alerts before every deadline.
            </p>
          </div>
        </section>
      </main>
      <OfflineIndicator />
    </div>
  );
}
