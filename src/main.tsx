import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/common/ErrorBoundary';
import './index.css';
import { installChunkRecoveryHandlers } from './utils/chunkRecovery';
import { markPendingRestore } from './utils/viewState';

// Stale lazy chunk after a deploy -> one guarded auto-reload (2026-12-27).
installChunkRecoveryHandlers();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// PWA service worker (public/sw.js, reconciled from the live site).
// Production only so dev/HMR is never served stale code. The worker
// caches same-origin static assets only — never Supabase/API traffic.
// Ask the browser to keep our cache/IndexedDB under storage
// pressure (offline shop data must not be evicted silently).
if (navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {});
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // A new service worker taking control means a new build shipped:
  // reload once so the page never runs old code against new chunks.
  // First install (no previous controller) must not reload.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let swReloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloaded) return;
    try {
      // Per-deploy, not once-per-session (Boss crash 2026-12-31):
      // several deploys in one evening each need their update
      // banner/reload, or the tab silently runs stale code whose
      // lazy chunks no longer exist. 30s gap still prevents loops.
      const last = Number(sessionStorage.getItem('yearinvo_sw_reload') || 0);
      if (Date.now() - last < 30_000) return;
      sessionStorage.setItem('yearinvo_sw_reload', String(Date.now()));
    } catch {
      /* fall through to the in-memory guard */
    }
    swReloaded = true;
    if (document.visibilityState === 'hidden') {
      // Nobody is mid-work in a hidden tab: update quietly.
      markPendingRestore();
      window.location.reload();
    } else {
      // Never yank the screen mid-sale: App shows a small
      // 'new version — tap to update' banner instead.
      window.dispatchEvent(new CustomEvent('yearinvo:update-available'));
    }
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        // Check for a newer worker on load and when the tab refocuses,
        // so long-open tabs pick up deploys instead of going stale.
        registration.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            registration.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        // Offline support is best-effort; the app works without it.
      });
  });
}
