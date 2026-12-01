import { useState } from 'react';
import { Check, Copy, Download, Share2, Smartphone, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  iconOnlyOnXs?: boolean;
}

export function PWAInstallButton({
  compact = false,
  iconOnlyOnXs = false,
}: PWAInstallButtonProps) {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    canNativeShare,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  // Suppress when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleShareUrl = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: 'Helios — Personal Command Deck',
        text: 'Open Helios in your phone browser and install it to your Home Screen.',
        url: window.location.origin,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const buttonLabel = isInstallable
    ? compact
      ? 'Install'
      : 'Install Helios App'
    : isIOS
    ? compact
      ? 'Install'
      : 'Install on iPhone'
    : compact
    ? 'Install'
    : 'Install on Phone';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={isInstallable ? 'Install Helios App' : 'Install Helios on your phone'}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-500/35 dark:border-sky-400/30 bg-sky-500/10 dark:bg-sky-500/15 text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 hover:border-sky-500 transition-colors whitespace-nowrap shrink-0'
            : 'w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition-colors whitespace-nowrap shrink-0'
        }
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={iconOnlyOnXs ? 'hidden sm:inline' : ''}>{buttonLabel}</span>
      </button>

      <AnimatePresence>
        {showGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="hud-panel w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1221] border border-slate-200 dark:border-sky-400/25 shadow-xl overflow-hidden max-h-[90dvh] flex flex-col"
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-sky-400/15 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <h3
                    id="pwa-guide-title"
                    className="font-display text-base font-semibold text-slate-900 dark:text-white"
                  >
                    Install Helios on Your Phone
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install guide"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-sm text-slate-600 dark:text-slate-300 overflow-y-auto">
                <p className="leading-relaxed text-xs sm:text-sm">
                  Helios is a Progressive Web App that installs directly onto your Home Screen with
                  full-screen launch, offline IndexedDB access, and zero app-store friction.
                </p>

                {isInIframe && (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/8 p-3 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                    <strong>Embedded preview detected:</strong> Browsers only allow app installation
                    from a direct tab. Copy the link below and open it directly in Chrome (Android)
                    or Safari (iPhone).
                  </div>
                )}

                <div className="space-y-3 pt-1">
                  {/* Prioritize iPhone instructions first when on iOS, otherwise Android first */}
                  {isIOS ? (
                    <>
                      <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 space-y-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          iPhone / iPad (Safari) — Detected
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          1. Open this link in <strong>Safari</strong> on your iPhone/iPad.
                          <br />
                          2. Tap the <strong>Share</strong> button (square with up arrow) at the
                          bottom of Safari.
                          <br />
                          3. Scroll down and tap <strong>Add to Home Screen</strong>, then{' '}
                          <strong>Add</strong>.
                        </p>
                      </div>

                      <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-sky-400/10">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Android (Chrome / Edge / Samsung Internet)
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          1. Open this link in <strong>Chrome</strong> on your phone.
                          <br />
                          2. Tap <strong>Install</strong> in the header or tap the browser menu
                          (&#8942;) &rarr; <strong>Install app</strong> /{' '}
                          <strong>Add to Home screen</strong>.
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div
                        className={`space-y-1 ${
                          isAndroid
                            ? 'rounded-lg border border-sky-500/30 bg-sky-500/5 p-3'
                            : ''
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Android (Chrome / Edge / Samsung Internet)
                          {isAndroid ? ' — Detected' : ''}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          1. Open this link directly in <strong>Chrome</strong> on your phone.
                          <br />
                          2. Tap <strong>Install</strong> in Helios, or tap Chrome&apos;s menu
                          (&#8942;) &rarr; <strong>Install app</strong> /{' '}
                          <strong>Add to Home screen</strong>.
                        </p>
                      </div>

                      <div className="space-y-1 pt-2 border-t border-slate-100 dark:border-sky-400/10">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          iPhone / iPad (Safari)
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          1. Open this link in <strong>Safari</strong> on your iPhone/iPad.
                          <br />
                          2. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                          <br />
                          3. Scroll down and tap <strong>Add to Home Screen</strong>, then{' '}
                          <strong>Add</strong>.
                        </p>
                      </div>
                    </>
                  )}
                </div>

                <div className="pt-2 flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-sky-400/20 text-slate-700 dark:text-sky-200 hover:bg-slate-50 dark:hover:bg-sky-400/10 transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy App Link</span>
                      </>
                    )}
                  </button>

                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={() => void handleShareUrl()}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-200 hover:bg-sky-500/20 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share to Phone</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="px-6 py-3.5 bg-slate-50 dark:bg-slate-950/60 border-t border-slate-200 dark:border-sky-400/15 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-600 hover:bg-sky-500 text-white transition-colors"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
