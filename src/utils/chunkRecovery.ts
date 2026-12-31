/**
 * Stale-chunk recovery (2026-12-27).
 *
 * YearInvo deploys often. A tab left open across a deploy still references
 * the previous build's hashed lazy chunks; navigating to a view then tries
 * to import a chunk file that no longer exists on the server (404), React
 * lazy throws, and the top-level ErrorBoundary showed "Something went
 * wrong" every so often. The fix is one automatic reload to pick up the
 * fresh index.html + chunk hashes — guarded so it can never loop.
 */

import { markPendingRestore } from './viewState';

const RELOAD_KEY = 'yearinvo_chunk_reload_at';
/**
 * Reload guard (Boss crash 2026-12-31): deploys can land a minute
 * apart (v15->v16->v17->v18 in one evening). The old guard allowed
 * ONE auto-reload per 2 minutes, so the second stale-chunk hit in
 * that window threw straight to the "Something went wrong" boundary.
 * Allow a few recoveries per window instead — still loop-proof,
 * because a genuinely broken build exhausts the budget and stops.
 */
const RELOAD_WINDOW_MS = 5 * 60 * 1000;
const RELOAD_MAX_IN_WINDOW = 3;
const RELOAD_MIN_GAP_MS = 8 * 1000;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = (error as { name?: string }).name || '';
  const message = String((error as { message?: string }).message || error);
  return (
    name === 'ChunkLoadError' ||
    /failed to fetch dynamically imported module/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /importing a module script failed/i.test(message) ||
    /loading chunk [\w-]+ failed/i.test(message) ||
    /loading css chunk/i.test(message) ||
    // Deleted hashed asset served as HTML (SPA fallback) -> MIME error.
    /failed to load module script.*mime/i.test(message) ||
    /expected a javascript.*module script/i.test(message) ||
    // HTML error page parsed as JS, and other browsers' fetch failures.
    /unexpected token '<'/i.test(message) ||
    /networkerror when attempting to fetch/i.test(message) ||
    /^load failed$/i.test(message.trim()) ||
    // Stale lazy chunk resolved to a module without the expected
    // export (mixed old/new build): React reports an invalid type.
    /element type is invalid/i.test(message) ||
    /cannot read properties of undefined \(reading 'default'\)/i.test(message)
  );
}

/**
 * Reload once to fetch the new build. Returns true when a reload was
 * triggered (caller should keep showing a loading state, not an error).
 */
export function reloadOnceForChunkError(): boolean {
  try {
    const now = Date.now();
    const parsed = JSON.parse(sessionStorage.getItem(RELOAD_KEY) || '[]');
    const history = (Array.isArray(parsed) ? parsed : [parsed] as number[])
      .filter((t) => typeof t === 'number' && now - t < RELOAD_WINDOW_MS);
    if (history.length >= RELOAD_MAX_IN_WINDOW) return false;
    if (history.length && now - history[history.length - 1] < RELOAD_MIN_GAP_MS) return false;
    history.push(now);
    sessionStorage.setItem(RELOAD_KEY, JSON.stringify(history));
  } catch {
    // sessionStorage unavailable: still reload — a fresh build is the fix,
    // and the error boundary remains as the fallback if it recurs.
  }
  markPendingRestore();
  window.location.reload();
  return true;
}

/**
 * Lazy import with one retry (covers a transient network blip), then
 * stale-chunk auto-reload. While reloading, returns a promise that never
 * settles so Suspense keeps the spinner instead of flashing the boundary.
 */
export async function importWithChunkRecovery<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (firstError) {
    if (!isChunkLoadError(firstError)) throw firstError;
    await new Promise((resolve) => setTimeout(resolve, 800));
    try {
      return await load();
    } catch (secondError) {
      if (isChunkLoadError(secondError) && reloadOnceForChunkError()) {
        return new Promise<T>(() => {});
      }
      throw secondError;
    }
  }
}

/** Global hooks: Vite preload errors + unhandled chunk failures. */
export function installChunkRecoveryHandlers(): void {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadOnceForChunkError();
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) {
      event.preventDefault();
      reloadOnceForChunkError();
    }
  });
}
