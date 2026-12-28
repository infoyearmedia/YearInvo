/**
 * Clock-tamper guard for subscription expiry (Boss rule 2026-12-28).
 *
 * Problem: offline, plan expiry was judged by the device clock, so
 * setting the phone/PC date back kept a paid plan alive after it
 * expired.
 *
 * Defence, in layers:
 * 1. Per user/store we persist the maximum wall-clock time ever
 *    observed on this device (`biz_clock_guard_<scope>`, cleared
 *    with all biz_* keys on explicit logout — a fresh login needs
 *    internet, so the server re-verifies the plan then anyway).
 * 2. Effective "now" for expiry = max(device now, max-observed +
 *    real elapsed time since this session started, measured with
 *    the monotonic performance clock). Rolling the clock back
 *    therefore never moves effective time back, and time keeps
 *    advancing during the session even with a wrong clock.
 * 3. When online we fetch server time (Date header from Supabase,
 *    already allowed by CSP). Server time is truth: it raises the
 *    stored maximum if the clock was behind, and heals it if a
 *    legit user's clock was accidentally set far into the future.
 *    For the rest of that session effective time follows the
 *    server anchor + monotonic elapsed, ignoring the device clock.
 *
 * Only paid-plan gating uses this. Free-plan basics and data
 * access are never locked by the clock.
 */

export const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

export interface ClockGuardState {
  /** Highest wall-clock time ever observed (or server-verified). */
  maxObserved: number;
  /** Last server time verified online, if any. */
  lastServerTime?: number;
  updatedAt: number;
}

/** Pure: effective now given persisted state. */
export function effectiveNowFrom(
  state: ClockGuardState | null,
  deviceNow: number,
  sessionElapsedMs = 0,
  sessionFloor = 0
): number {
  const floor = Math.max(state?.maxObserved || 0, sessionFloor);
  return Math.max(deviceNow, floor + Math.max(0, sessionElapsedMs));
}

/** Pure: is the device clock significantly behind what we have seen? */
export function isClockRolledBack(
  state: ClockGuardState | null,
  deviceNow: number,
  toleranceMs = CLOCK_TOLERANCE_MS
): boolean {
  if (!state?.maxObserved) return false;
  return deviceNow < state.maxObserved - toleranceMs;
}

/** Pure: fold a verified server time into the state. Server wins:
 *  a future-poisoned maximum (clock set ahead) is healed down to
 *  server time; a behind clock is raised up to it. Small excess
 *  (elapsed time since the server stamp) is kept. */
export function applyServerTime(
  state: ClockGuardState | null,
  serverNow: number,
  toleranceMs = CLOCK_TOLERANCE_MS
): ClockGuardState {
  const prevMax = state?.maxObserved || 0;
  const healed =
    prevMax > serverNow + toleranceMs ? serverNow : Math.max(prevMax, serverNow);
  return { maxObserved: healed, lastServerTime: serverNow, updatedAt: serverNow };
}

/** Pure: would this expiry be passed at effective now? */
export function isExpiredAt(expiryMs: number | null, effectiveNow: number): boolean {
  return expiryMs !== null && expiryMs < effectiveNow;
}

// ---- Device-side storage + session anchors ----

const keyFor = (scope: string) => `biz_clock_guard_${scope || 'device'}`;

interface SessionAnchor {
  floor: number;
  monoStart: number;
  /** Set once server time is verified this session. */
  serverTime?: number;
  serverMonoStart?: number;
  lastPersist: number;
}
const anchors = new Map<string, SessionAnchor>();

const mono = (): number =>
  typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();

export function readClockGuard(scope: string): ClockGuardState | null {
  try {
    const raw = localStorage.getItem(keyFor(scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ClockGuardState;
    return typeof parsed?.maxObserved === 'number' ? parsed : null;
  } catch (e) {
    return null;
  }
}

function persist(scope: string, state: ClockGuardState): void {
  try {
    localStorage.setItem(keyFor(scope), JSON.stringify(state));
  } catch (e) {}
}

function anchorFor(scope: string, state: ClockGuardState | null): SessionAnchor {
  let anchor = anchors.get(scope);
  if (!anchor) {
    anchor = { floor: state?.maxObserved || 0, monoStart: mono(), lastPersist: 0 };
    anchors.set(scope, anchor);
  }
  return anchor;
}

/**
 * Effective now for subscription decisions for this user/store.
 * Never goes backwards across sessions on this device, and keeps
 * advancing in-session via the monotonic clock.
 */
export function effectiveNow(scope: string): number {
  const deviceNow = Date.now();
  const state = readClockGuard(scope);
  const anchor = anchorFor(scope, state);

  let eff: number;
  if (anchor.serverTime && anchor.serverMonoStart !== undefined) {
    // Server-verified this session: follow server + real elapsed,
    // whatever the device clock says.
    eff = anchor.serverTime + Math.max(0, mono() - anchor.serverMonoStart);
  } else {
    eff = effectiveNowFrom(state, deviceNow, mono() - anchor.monoStart, anchor.floor);
  }

  // Persist the advancing maximum (throttled) so a later rollback
  // in a new session still cannot go below it.
  const prevMax = state?.maxObserved || 0;
  if (eff > prevMax && (prevMax === 0 || eff - prevMax >= 30_000 || mono() - anchor.lastPersist >= 30_000)) {
    persist(scope, {
      maxObserved: eff,
      lastServerTime: state?.lastServerTime,
      updatedAt: eff,
    });
    anchor.lastPersist = mono();
    if (eff > anchor.floor) {
      // Re-anchor: floor already includes elapsed time, so the
      // monotonic start must reset or elapsed gets counted twice
      // and maxObserved races into the future (false rollback
      // banner on a correct clock).
      anchor.floor = eff;
      anchor.monoStart = mono();
    }
  }
  return eff;
}

/** True when the device clock is > tolerance behind observed time. */
export function clockRolledBack(scope: string): boolean {
  const state = readClockGuard(scope);
  const anchor = anchors.get(scope);
  if (anchor?.serverTime) {
    return Date.now() < anchor.serverTime - CLOCK_TOLERANCE_MS;
  }
  return isClockRolledBack(state, Date.now());
}

/**
 * Verify server time online (Supabase Date header; CORS-safelisted
 * and already in connect-src). Updates the persisted maximum and
 * anchors this session to server time. Returns server ms or null.
 */
export async function verifyServerTime(
  scope: string,
  supabaseUrl: string
): Promise<number | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    // Primary: Supabase Date header. Fallback: same-origin Date
    // header (always readable, no CORS) so a poisoned maximum
    // heals on any online load even if Supabase is unreachable.
    let serverNow = NaN;
    const sources = [
      `${supabaseUrl}/auth/v1/health`,
      ...(typeof window !== 'undefined' && window.location?.origin
        ? [`${window.location.origin}/?clock-verify=${Date.now()}`]
        : []),
    ];
    for (const url of sources) {
      try {
        const res = await fetch(url, { method: 'GET', cache: 'no-store' });
        const dateHeader = res.headers.get('date');
        if (dateHeader) serverNow = new Date(dateHeader).getTime();
      } catch (e) {}
      if (!isNaN(serverNow)) break;
    }
    if (isNaN(serverNow)) return null;
    const next = applyServerTime(readClockGuard(scope), serverNow);
    persist(scope, next);
    const anchor = anchorFor(scope, next);
    anchor.floor = next.maxObserved;
    anchor.monoStart = mono();
    anchor.serverTime = serverNow;
    anchor.serverMonoStart = mono();
    anchor.lastPersist = mono();
    return serverNow;
  } catch (e) {
    return null;
  }
}
