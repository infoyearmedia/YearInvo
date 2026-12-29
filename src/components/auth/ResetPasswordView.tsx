import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const ResetPasswordView: React.FC = () => {
  const { completePasswordReset, cancelPasswordRecovery, language } = useApp();
  const isBn = language === 'bn';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (password.length < 8) {
      setError(isBn ? 'পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।' : 'Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError(isBn ? 'দুইটি পাসওয়ার্ড এক নয়। আবার লিখুন।' : 'The two passwords do not match.');
      return;
    }

    setLoading(true);
    const result = await completePasswordReset(password);
    setLoading(false);

    if (!result.success) {
      setError(result.message || (isBn ? 'পাসওয়ার্ড বদলানো যায়নি। নতুন রিসেট লিংক নিন।' : 'Could not update the password. Request a new reset link.'));
      return;
    }
    setDone(true);
  };

  return (
    <div className="min-h-screen bg-[#0b1020] text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-900/90 p-7 shadow-2xl shadow-black/40">
        <img src="/logo.svg" alt="YearInvo" className="mx-auto mb-4 h-[72px] w-[72px] rounded-[20px] object-cover shadow-lg shadow-black/30" />
        {done && <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[#ff5c01]/15 text-[#ff7a1a]"><CheckCircle2 className="h-5 w-5" /></div>}

        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#ff7a1a]">YearInvo</p>
          <h1 className="mt-2 text-2xl font-black text-white">
            {done
              ? (isBn ? 'পাসওয়ার্ড বদলে গেছে' : 'Password updated')
              : (isBn ? 'নতুন পাসওয়ার্ড দিন' : 'Set a new password')}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            {done
              ? (isBn ? 'এখন নতুন পাসওয়ার্ড দিয়ে আবার লগইন করুন।' : 'Please sign in again with your new password.')
              : (isBn ? 'আপনার অ্যাকাউন্টের জন্য একটি নতুন ও নিরাপদ পাসওয়ার্ড তৈরি করুন।' : 'Create a new, secure password for your account.')}
          </p>
        </div>

        {done ? (
          <button
            type="button"
            onClick={() => window.location.assign(window.location.pathname)}
            className="mt-7 w-full rounded-xl bg-[#ff5c01] px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-[#e05100]"
          >
            {isBn ? 'লগইন পেজে যান' : 'Go to sign in'}
          </button>
        ) : (
          <form onSubmit={submit} className="mt-7 space-y-4">
            {error && (
              <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-slate-200">
                {isBn ? 'নতুন পাসওয়ার্ড' : 'New password'}
              </span>
              <span className="relative block">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                  className="w-full rounded-xl border border-white/10 bg-slate-950/70 py-3 pl-10 pr-11 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-[#ff5c01]/70"
                  placeholder={isBn ? 'কমপক্ষে ৮ অক্ষর' : 'At least 8 characters'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                  aria-label={showPassword ? (isBn ? 'পাসওয়ার্ড লুকান' : 'Hide password') : (isBn ? 'পাসওয়ার্ড দেখান' : 'Show password')}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-slate-200">
                {isBn ? 'পাসওয়ার্ড আবার লিখুন' : 'Confirm new password'}
              </span>
              <span className="relative block">
                <ShieldCheck className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                  className="w-full rounded-xl border border-white/10 bg-slate-950/70 py-3 pl-10 pr-4 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-[#ff5c01]/70"
                  placeholder={isBn ? 'একই পাসওয়ার্ড আবার দিন' : 'Enter the same password again'}
                />
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#ff5c01] px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-[#e05100] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? (isBn ? 'সেভ হচ্ছে...' : 'Saving...')
                : (isBn ? 'নতুন পাসওয়ার্ড সেভ করুন' : 'Save new password')}
            </button>

            <button
              type="button"
              onClick={cancelPasswordRecovery}
              className="w-full py-1 text-sm font-semibold text-slate-400 transition hover:text-white"
            >
              {isBn ? 'বাতিল করে লগইনে ফিরুন' : 'Cancel and return to sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
