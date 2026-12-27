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
/** At most one auto-reload per window; a later deploy can recover again. */
const RELOAD_WINDOW_MS = 2 * 60 * 1000;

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
    /expected a javascript.*module script/i.test(message)
  );
}

/**
 * Reload once to fetch the new build. Returns true when a reload was
 * triggered (caller should keep showing a loading state, not an error).
 */
export function reloadOnceForChunkError(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < RELOAD_WINDOW_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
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
