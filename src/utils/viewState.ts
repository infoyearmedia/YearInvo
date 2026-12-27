/**
 * View-state persistence (2026-12-27): a reload (stale-chunk recovery,
 * service-worker update, manual refresh) must return the user to the
 * tab they were on — not dump them on the Dashboard mid-work.
 * Cart already persists per store (biz_cart_<storeId>) in AppContext.
 */

export interface SavedViewState {
  tab: string;
  scrollY: number;
  savedAt: number;
}

const RESTORE_FLAG = 'yearinvo_restore_view';
const LAST_TAB_KEY = 'yearinvo_last_tab';

const keyFor = (scope: string) => `biz_view_state_${scope}`;

export function saveViewState(scope: string | null | undefined, tab: string): void {
  if (!scope || !tab) return;
  try {
    const state: SavedViewState = { tab, scrollY: document.querySelector('main')?.scrollTop || window.scrollY || 0, savedAt: Date.now() };
    localStorage.setItem(keyFor(scope), JSON.stringify(state));
    localStorage.setItem(LAST_TAB_KEY, tab);
  } catch { /* storage unavailable */ }
}

export function loadViewState(scope: string | null | undefined): SavedViewState | null {
  if (!scope) return null;
  try {
    const raw = localStorage.getItem(keyFor(scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedViewState;
    if (!parsed || typeof parsed.tab !== 'string' || !parsed.tab) return null;
    // Stale saves (>12h) are not a reload — start fresh on Dashboard.
    if (Date.now() - (parsed.savedAt || 0) > 12 * 60 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Mark that the next load is a reload/update and should restore the tab. */
export function markPendingRestore(): void {
  try {
    sessionStorage.setItem(RESTORE_FLAG, '1');
    const tab = localStorage.getItem(LAST_TAB_KEY);
    if (tab) sessionStorage.setItem('yearinvo_restore_tab', tab);
    sessionStorage.setItem('yearinvo_restore_scroll', String(document.querySelector('main')?.scrollTop || window.scrollY || 0));
  } catch { /* ignore */ }
}

export function consumePendingRestore(): { tab: string | null; scrollY: number } | null {
  try {
    if (!sessionStorage.getItem(RESTORE_FLAG)) return null;
    const tab = sessionStorage.getItem('yearinvo_restore_tab');
    const scrollY = Number(sessionStorage.getItem('yearinvo_restore_scroll') || 0);
    sessionStorage.removeItem(RESTORE_FLAG);
    sessionStorage.removeItem('yearinvo_restore_tab');
    sessionStorage.removeItem('yearinvo_restore_scroll');
    return { tab, scrollY };
  } catch {
    return null;
  }
}
