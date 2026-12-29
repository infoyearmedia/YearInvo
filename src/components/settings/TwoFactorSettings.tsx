import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { ShieldCheck, ShieldAlert, Copy, CheckCircle2, RefreshCw } from 'lucide-react';
import { isPlatformOwnerEmail } from '../../lib/supabase';
import {
  getMfaStatus,
  startMfaEnrollment,
  verifyMfaCode,
  cancelMfaEnrollment,
  disableMfa,
  type MfaEnrollment,
  type MfaStatus,
} from '../../services/mfaService';
import { friendlyMfaError, isValidTotpCode, normalizeTotpCode } from '../../utils/mfa';

/**
 * Settings card: optional two-factor authentication (Supabase MFA
 * TOTP). Rendered outside the settings <form> so Enter in the code
 * field never submits store settings. Talks to Supabase directly via
 * mfaService — AppContext is not involved.
 */
export const TwoFactorSettings: React.FC<{
  isBn: boolean;
  userEmail?: string | null;
}> = ({ isBn, userEmail }) => {
  const isOwner = isPlatformOwnerEmail(userEmail);
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [loadError, setLoadError] = useState('');
  const [enrollment, setEnrollment] = useState<(MfaEnrollment & { qrDataUrl: string }) | null>(null);
  const [code, setCode] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [showDisable, setShowDisable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    setLoadError('');
    try {
      setStatus(await getMfaStatus());
    } catch (err: any) {
      setStatus(null);
      setLoadError(friendlyMfaError(err?.message, isBn));
    }
  }, [isBn]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleStart = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    const res = await startMfaEnrollment(isBn);
    if (!res.success || !res.data) {
      setBusy(false);
      setError(res.message || (isBn ? 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Something went wrong. Please try again.'));
      void refresh();
      return;
    }
    // Render the otpauth URI with the app's existing qrcode library;
    // fall back to Supabase's own QR SVG if local rendering fails.
    let qrDataUrl = '';
    try {
      qrDataUrl = await QRCode.toDataURL(res.data.uri, { width: 240, margin: 2 });
    } catch {
      qrDataUrl = res.data.qrCodeSvg.startsWith('data:')
        ? res.data.qrCodeSvg
        : `data:image/svg+xml;utf-8,${encodeURIComponent(res.data.qrCodeSvg)}`;
    }
    setBusy(false);
    setCode('');
    setEnrollment({ ...res.data, qrDataUrl });
  };

  const handleVerifyEnrollment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollment) return;
    setError('');
    if (!isValidTotpCode(code)) {
      setError(isBn ? 'অথেনটিকেটর অ্যাপের ৬-সংখ্যার কোডটি দিন।' : 'Enter the 6-digit code from your authenticator app.');
      return;
    }
    setBusy(true);
    const res = await verifyMfaCode(enrollment.factorId, code, isBn);
    setBusy(false);
    if (res.success) {
      setEnrollment(null);
      setCode('');
      setNotice(
        isBn
          ? '✓ দুই-ধাপ যাচাই চালু হয়েছে। পরের বার লগইনের সময় অথেনটিকেটর কোড লাগবে।'
          : '✓ 2FA is now enabled. You will be asked for an authenticator code at your next sign-in.'
      );
      void refresh();
    } else {
      setError(res.message || (isBn ? 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Something went wrong. Please try again.'));
      setCode('');
    }
  };

  const handleCancelEnrollment = async () => {
    if (!enrollment) return;
    setBusy(true);
    await cancelMfaEnrollment(enrollment.factorId);
    setBusy(false);
    setEnrollment(null);
    setCode('');
    setError('');
    void refresh();
  };

  const handleDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    const factor = status?.verifiedFactors[0];
    if (!factor) return;
    setError('');
    setNotice('');
    if (!isValidTotpCode(disableCode)) {
      setError(isBn ? 'বন্ধ করতে বর্তমান ৬-সংখ্যার অথেনটিকেটর কোডটি দিন।' : 'Enter a current 6-digit authenticator code to disable 2FA.');
      return;
    }
    if (
      !confirm(
        isBn
          ? 'দুই-ধাপ যাচাই বন্ধ করবেন? এরপর শুধু পাসওয়ার্ড দিয়েই লগইন করা যাবে।'
          : 'Disable 2FA? After this, your password alone will be enough to sign in.'
      )
    ) {
      return;
    }
    setBusy(true);
    const res = await disableMfa(factor.id, disableCode, isBn);
    setBusy(false);
    if (res.success) {
      setShowDisable(false);
      setDisableCode('');
      setNotice(isBn ? 'দুই-ধাপ যাচাই বন্ধ করা হয়েছে।' : '2FA has been disabled.');
      void refresh();
    } else {
      setError(res.message || (isBn ? 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Something went wrong. Please try again.'));
      setDisableCode('');
    }
  };

  const copySecret = async () => {
    if (!enrollment) return;
    try {
      await navigator.clipboard.writeText(enrollment.secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(isBn ? 'কপি করা যায়নি — কোডটি নিজে লিখে নিন।' : 'Copy failed — please type the secret manually.');
    }
  };

  const verified = status?.verifiedFactors[0];

  return (
    <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
      <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
        <ShieldCheck className="w-4 h-4 text-indigo-600" />
        <span>
          {isBn
            ? 'দুই-ধাপ যাচাই (অথেনটিকেটর অ্যাপ)'
            : 'Two-Factor Authentication — 2FA (Authenticator App)'}
        </span>
        {verified && (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            {isBn ? 'চালু আছে' : 'ENABLED'}
          </span>
        )}
      </h3>

      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
        {isBn
          ? 'দুই-ধাপ যাচাই সবার জন্য ঐচ্ছিক। চালু করলে পাসওয়ার্ডের পর অথেনটিকেটর অ্যাপের (Google Authenticator / Authy) ৬-সংখ্যার কোড লাগবে — পাসওয়ার্ড চুরি হলেও অন্য কেউ ঢুকতে পারবে না।'
          : '2FA is optional for everyone. When enabled, signing in also needs a 6-digit code from an authenticator app (Google Authenticator / Authy), so a stolen password alone cannot open your account.'}
      </p>

      {isOwner && !verified && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
            <span className="font-bold">{isBn ? 'প্ল্যাটফর্ম মালিক:' : 'Platform Owner:'}</span>{' '}
            {isBn
              ? 'আপনার অ্যাকাউন্টের জন্য দুই-ধাপ যাচাই চালু করা জোরালোভাবে সুপারিশ করা হচ্ছে।'
              : 'Enabling 2FA is strongly recommended for the platform owner account.'}
          </p>
        </div>
      )}

      {notice && (
        <p role="status" className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {status === null && !loadError && (
        <p className="text-xs text-slate-500" role="status">
          {isBn ? 'দুই-ধাপ যাচাইয়ের অবস্থা দেখা হচ্ছে...' : 'Checking 2FA status...'}
        </p>
      )}

      {loadError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {isBn ? 'আবার চেষ্টা করুন' : 'Retry'}
          </button>
        </div>
      )}

      {status && !status.hasSession && (
        <p className="text-xs text-slate-500">
          {isBn
            ? 'ডেমো মোডে দুই-ধাপ যাচাই নেই। নিজের অ্যাকাউন্টে লগইন করে এখান থেকে চালু করুন।'
            : '2FA is not available in Demo mode. Sign in with your own account to enable it here.'}
        </p>
      )}

      {status?.hasSession && verified && !enrollment && (
        <div className="space-y-3">
          <div className="flex items-center gap-2.5 text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="text-slate-600 dark:text-slate-300">
              <span className="font-bold text-slate-900 dark:text-white">{verified.friendlyName}</span>
              {' — '}
              {isBn ? 'যোগ করা হয়েছে' : 'added'}{' '}
              {new Date(verified.createdAt).toLocaleDateString(isBn ? 'bn-BD' : 'en-GB')}
              {status.currentLevel === 'aal2' &&
                (isBn ? ' • এই সেশন যাচাই করা' : ' • this session is verified')}
            </span>
          </div>

          {!showDisable ? (
            <button
              type="button"
              onClick={() => {
                setError('');
                setShowDisable(true);
              }}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer"
            >
              {isBn ? 'দুই-ধাপ যাচাই বন্ধ করুন' : 'Disable 2FA'}
            </button>
          ) : (
            <form onSubmit={handleDisable} className="space-y-3 max-w-sm">
              <p className="text-[11px] text-slate-500 leading-relaxed">
                {isBn
                  ? 'নিরাপত্তার জন্য বন্ধ করতে বর্তমান অথেনটিকেটর কোড লাগবে (শুধু পাসওয়ার্ডে হবে না)।'
                  : 'For security, disabling needs a current authenticator code (password alone is not enough).'}
              </p>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={7}
                value={disableCode}
                onChange={(e) => setDisableCode(normalizeTotpCode(e.target.value))}
                placeholder="123456"
                aria-label={isBn ? '৬-সংখ্যার কোড' : '6-digit code'}
                className="w-full px-3.5 py-2.5 text-sm text-center tracking-[0.5em] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                required
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {busy ? (isBn ? 'বন্ধ হচ্ছে...' : 'Disabling...') : isBn ? 'কোড দিয়ে বন্ধ করুন' : 'Verify & Disable'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDisable(false);
                    setDisableCode('');
                  }}
                  className="px-4 py-2 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {status?.hasSession && !verified && !enrollment && (
        <button
          type="button"
          onClick={() => void handleStart()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>
            {busy
              ? isBn
                ? 'তৈরি হচ্ছে...'
                : 'Preparing...'
              : isBn
                ? 'দুই-ধাপ যাচাই চালু করুন'
                : 'Enable 2FA'}
          </span>
        </button>
      )}

      {enrollment && (
        <form onSubmit={handleVerifyEnrollment} className="space-y-4">
          <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
            <li>
              {isBn
                ? 'ফোনে Google Authenticator বা Authy অ্যাপ খুলুন।'
                : 'Open Google Authenticator or Authy on your phone.'}
            </li>
            <li>
              {isBn
                ? 'নিচের কিউআর কোডটি স্ক্যান করুন (না পারলে গোপন চাবিটি হাতে লিখুন)।'
                : 'Scan the QR code below (or type the secret key manually).'}
            </li>
            <li>
              {isBn
                ? 'অ্যাপে দেখানো ৬-সংখ্যার কোডটি দিয়ে যাচাই করুন — তবেই দুই-ধাপ যাচাই চালু হবে।'
                : 'Enter the 6-digit code from the app to verify — 2FA turns on only after this step.'}
            </li>
          </ol>

          <div className="flex flex-col sm:flex-row gap-4 sm:items-start">
            {enrollment.qrDataUrl && (
              <img
                src={enrollment.qrDataUrl}
                alt={isBn ? 'দুই-ধাপ যাচাইয়ের কিউআর কোড' : '2FA QR code'}
                className="w-44 h-44 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-2 shrink-0"
              />
            )}
            <div className="space-y-2 min-w-0">
              <p className="text-[11px] font-bold text-slate-500">
                {isBn ? 'গোপন চাবি (কিউআর স্ক্যান না হলে)' : 'Secret key (if you cannot scan)'}
              </p>
              <div className="flex items-center gap-2">
                <code className="text-xs font-bold break-all bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
                  {enrollment.secret}
                </code>
                <button
                  type="button"
                  onClick={() => void copySecret()}
                  className="shrink-0 inline-flex items-center gap-1 px-3 py-2 text-xs font-bold rounded-xl border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? (isBn ? 'কপি হয়েছে' : 'Copied') : isBn ? 'কপি' : 'Copy'}
                </button>
              </div>
              <p className="text-[11px] text-rose-600 dark:text-rose-400 leading-relaxed">
                {isBn
                  ? '⚠️ এই গোপন চাবি কারো সঙ্গে শেয়ার করবেন না। ফোন বা অথেনটিকেটর হারালে মালিক বা সাপোর্টের মাধ্যমে দুই-ধাপ যাচাই রিসেট করতে হবে — অথেনটিকেটর অ্যাপের ব্যাকআপ চালু রাখুন।'
                  : '⚠️ Never share this secret. If you lose your phone/authenticator, 2FA must be reset by the owner/support — keep your authenticator app backup on.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2 max-w-md">
            <div className="flex-1 min-w-40">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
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
                className="w-full px-3.5 py-2.5 text-sm text-center tracking-[0.5em] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                required
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer disabled:opacity-50"
            >
              {busy ? (isBn ? 'যাচাই হচ্ছে...' : 'Verifying...') : isBn ? 'যাচাই করে চালু করুন' : 'Verify & Enable'}
            </button>
            <button
              type="button"
              onClick={() => void handleCancelEnrollment()}
              disabled={busy}
              className="px-4 py-2.5 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-bold text-xs rounded-xl cursor-pointer disabled:opacity-50"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
