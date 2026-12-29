import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, ArrowRight, LogOut } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getMfaStatus, verifyMfaCode, type MfaFactorInfo } from '../../services/mfaService';
import { isValidTotpCode, normalizeTotpCode } from '../../utils/mfa';

/**
 * Login step-up gate (Supabase MFA TOTP).
 *
 * Wraps the signed-in app in App.tsx, so it applies after every sign-in
 * method (password, Google, email code) and on session restore — the
 * LoginView itself unmounts as soon as login succeeds, so the prompt
 * cannot live there. Users without a verified factor pass straight
 * through (2FA is optional); users with one must enter a current
 * authenticator code while their session is still aal1.
 *
 * Fail-open cases, deliberately: demo mode, no Supabase session,
 * offline, or the status check erroring/timing out. YearInvo is
 * offline-first — a shop must keep selling without internet — and a
 * fresh password login is online by definition, so the check runs
 * exactly when it matters. This is a UI gate; RLS does not yet
 * require aal2 (see mfaService.ts).
 */
export const MfaGate: React.FC<{
  enabled: boolean;
  userId?: string | null;
  isBn: boolean;
  onSignOut: () => void | Promise<void>;
  children: React.ReactNode;
}> = ({ enabled, userId, isBn, onSignOut, children }) => {
  const [phase, setPhase] = useState<'checking' | 'pass' | 'challenge'>(
    enabled ? 'checking' : 'pass'
  );
  const [factors, setFactors] = useState<MfaFactorInfo[]>([]);
  const [factorId, setFactorId] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const checkSeq = useRef(0);

  const check = useCallback(async () => {
    if (!enabled) {
      setPhase('pass');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setPhase('pass'); // offline-first: never block the shop offline
      return;
    }
    const seq = ++checkSeq.current;
    try {
      const status = await Promise.race([
        getMfaStatus(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('mfa-check-timeout')), 4000)
        ),
      ]);
      if (seq !== checkSeq.current) return;
      if (status.needsStepUp && status.verifiedFactors.length > 0) {
        setFactors(status.verifiedFactors);
        setFactorId(status.verifiedFactors[0].id);
        setCode('');
        setError('');
        setPhase('challenge');
      } else {
        setPhase('pass');
      }
    } catch {
      if (seq === checkSeq.current) setPhase('pass'); // fail open, see header
    }
  }, [enabled]);

  useEffect(() => {
    setPhase(enabled ? 'checking' : 'pass');
    void check();
  }, [enabled, userId, check]);

  // Account switch / fresh sign-in without unmounting the app shell.
  useEffect(() => {
    if (!enabled) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') void check();
    });
    return () => data.subscription.unsubscribe();
  }, [enabled, check]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidTotpCode(code)) {
      setError(
        isBn
          ? 'অথেনটিকেটর অ্যাপের ৬-সংখ্যার কোডটি দিন।'
          : 'Enter the 6-digit code from your authenticator app.'
      );
      return;
    }
    setBusy(true);
    const res = await verifyMfaCode(factorId, code, isBn);
    setBusy(false);
    if (res.success) {
      setCode('');
      setPhase('pass'); // session is now aal2
    } else {
      setError(res.message || (isBn ? 'কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।' : 'Something went wrong. Please try again.'));
      setCode('');
    }
  };

  if (phase === 'pass') return <>{children}</>;

  if (phase === 'checking') {
    return (
      <div
        className="min-h-screen flex items-center justify-center bg-[#0b0f19]"
        role="status"
        aria-busy="true"
        aria-label={isBn ? 'নিরাপত্তা যাচাই হচ্ছে' : 'Checking security'}
      >
        <div className="w-10 h-10 rounded-full border-2 border-slate-700 border-t-[#ff5c01] animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-slate-200 p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
        <div className="text-center mb-6">
          <div className="mx-auto mb-3 h-14 w-14 rounded-2xl bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center">
            <ShieldCheck className="w-7 h-7 text-indigo-400" />
          </div>
          <h2 className="text-xl font-black text-white">
            {isBn ? 'দুই-ধাপ যাচাই (2FA)' : 'Two-Step Verification (2FA)'}
          </h2>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
            {isBn
              ? 'আপনার অ্যাকাউন্টে 2FA চালু আছে। অথেনটিকেটর অ্যাপ (Google Authenticator / Authy) থেকে বর্তমান ৬-সংখ্যার কোডটি দিন।'
              : '2FA is enabled on your account. Enter the current 6-digit code from your authenticator app (Google Authenticator / Authy).'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-medium"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4">
          {factors.length > 1 && (
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                {isBn ? 'অথেনটিকেটর বেছে নিন' : 'Choose authenticator'}
              </label>
              <select
                value={factorId}
                onChange={(e) => setFactorId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                {factors.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.friendlyName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-300 mb-1">
              {isBn ? '৬-সংখ্যার কোড *' : '6-digit code *'}
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={7}
              value={code}
              onChange={(e) => setCode(normalizeTotpCode(e.target.value))}
              placeholder="123456"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-lg text-center tracking-[0.5em] text-slate-100 placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              required
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 cursor-pointer disabled:opacity-50"
          >
            <span>
              {busy
                ? isBn
                  ? 'যাচাই হচ্ছে...'
                  : 'Verifying...'
                : isBn
                  ? 'যাচাই করে প্রবেশ করুন'
                  : 'Verify & Continue'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="mt-4 text-[11px] text-slate-500 leading-relaxed text-center">
          {isBn
            ? 'অথেনটিকেটর হারিয়ে ফেললে অ্যাকাউন্টের মালিক বা সাপোর্টের মাধ্যমে 2FA রিসেট করতে হবে। কোড কারো সাথে শেয়ার করবেন না।'
            : 'If you lost your authenticator, 2FA must be reset by the account owner/support. Never share your code with anyone.'}
        </p>

        <button
          type="button"
          onClick={() => void onSignOut()}
          className="mt-5 w-full py-2.5 rounded-xl border border-slate-700 text-slate-300 text-xs font-bold hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>{isBn ? 'লগআউট করে ফিরে যান' : 'Sign out and go back'}</span>
        </button>
      </div>
    </div>
  );
};
