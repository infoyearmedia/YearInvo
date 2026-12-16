import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'yearinvo-install-dismissed-at';
const DISMISS_DAYS = 7;

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

/**
 * Floating "Install App" button. Uses the browser install prompt on
 * Android/Chrome; falls back to short instructions (iOS Safari etc.).
 * Hidden when the app is already installed (standalone display mode).
 */
export default function InstallAppButton() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 86400000) {
        return;
      }
    } catch {
      // localStorage unavailable — still show the button.
    }
    setVisible(true);

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onAppInstalled = () => {
      setVisible(false);
      setShowHelp(false);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (!visible) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === 'accepted') setVisible(false);
      else setShowHelp(true);
    } else {
      setShowHelp(true);
    }
  };

  const handleDismiss = () => {
    setVisible(false);
    setShowHelp(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  return (
    <>
      <div className="fixed bottom-4 right-4 z-[9999] flex items-center gap-1 rounded-full bg-zinc-950 py-1.5 pl-4 pr-1.5 text-white shadow-2xl ring-1 ring-white/20 sm:bottom-6 sm:right-6">
        <button
          type="button"
          onClick={handleInstall}
          className="flex items-center gap-2 text-sm font-semibold"
          aria-label="Install YearInvo app"
        >
          <Download className="h-4 w-4" />
          Install App
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          aria-label="Dismiss install button"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {showHelp && (
        <div
          className="fixed inset-0 z-[10000] flex items-end justify-center bg-black/60 p-4 sm:items-center"
          onClick={() => setShowHelp(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 text-zinc-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-start justify-between">
              <h2 className="text-base font-bold">Install YearInvo</h2>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="rounded-full p-1 text-zinc-500 hover:bg-zinc-100"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {isIOS() ? (
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-700">
                <li>Tap the Share button in Safari.</li>
                <li>
                  Tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong>Add</strong> — YearInvo will appear on your home
                  screen like an app.
                </li>
              </ol>
            ) : (
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-700">
                <li>
                  Tap the browser menu (<strong>⋮</strong>) in Chrome.
                </li>
                <li>
                  Tap <strong>Install app</strong> (or{' '}
                  <strong>Add to Home screen</strong>).
                </li>
                <li>
                  Tap <strong>Install</strong> — YearInvo will appear on your
                  home screen like an app, with the same login and data.
                </li>
              </ol>
            )}
          </div>
        </div>
      )}
    </>
  );
}
