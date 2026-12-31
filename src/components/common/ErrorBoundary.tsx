import React from 'react';
import { isChunkLoadError, reloadOnceForChunkError } from '../../utils/chunkRecovery';

interface ErrorBoundaryState {
  error: Error | null;
}

/** Top-level crash guard: a render error shows a reload screen instead of a blank page. */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  declare props: { children: React.ReactNode };
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[YearInvo] Unhandled UI error:', error, info.componentStack);
    // Stale lazy chunk after a deploy: reload once for the fresh build
    // instead of leaving the user on this screen (guard prevents loops).
    if (isChunkLoadError(error)) reloadOnceForChunkError();
  }

  render() {
    const isBn = (() => { try { return localStorage.getItem('biz_language') === 'bn'; } catch { return false; } })();
    if (!this.state.error) return this.props.children;
    if (isChunkLoadError(this.state.error)) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-slate-200 p-6" role="status">
          <div className="max-w-md w-full text-center bg-slate-900 border border-slate-800 rounded-2xl p-8">
            <div className="mx-auto mb-4 w-8 h-8 rounded-full border-2 border-slate-700 border-t-[#ff5c01] animate-spin" />
            <h1 className="text-xl font-black text-white">{isBn ? 'YearInvo হালনাগাদ হচ্ছে…' : 'Updating YearInvo…'}</h1>
            <p className="mt-2 text-sm text-slate-400">
              {isBn ? 'নতুন সংস্করণ প্রকাশিত হয়েছে। সেটি চালু করতে আবার লোড করা হচ্ছে — আপনার সংরক্ষিত তথ্য নিরাপদ আছে।' : 'A new version was released. Reloading to load it — your saved data is safe.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-5 py-2.5 rounded-xl bg-[#ff5c01] text-white text-sm font-bold hover:bg-[#e65200] transition-colors cursor-pointer"
            >
              {isBn ? 'YearInvo আবার লোড করুন' : 'Reload YearInvo'}
            </button>
          </div>
        </div>
      );
    }
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-slate-200 p-6" role="alert">
        <div className="max-w-md w-full text-center bg-slate-900 border border-slate-800 rounded-2xl p-8">
          <h1 className="text-xl font-black text-white">{isBn ? 'কিছু একটা ভুল হয়েছে' : 'Something went wrong'}</h1>
          <p className="mt-2 text-sm text-slate-400">
            {isBn ? 'YearInvo-তে অপ্রত্যাশিত ত্রুটি হয়েছে। আপনার সংরক্ষিত তথ্যের কোনো ক্ষতি হয়নি — চালিয়ে যেতে অ্যাপটি আবার লোড করুন।' : 'YearInvo hit an unexpected error. Your saved data is not affected — reload the app to continue.'}
          </p>
          {/* Small diagnostic line: a screenshot of this screen then
              shows the actual cause instead of only the generic text. */}
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500 break-words">
            {this.state.error.name}: {String(this.state.error.message || '').slice(0, 180)}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 px-5 py-2.5 rounded-xl bg-[#ff5c01] text-white text-sm font-bold hover:bg-[#e65200] transition-colors cursor-pointer"
          >
            {isBn ? 'YearInvo আবার লোড করুন' : 'Reload YearInvo'}
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
