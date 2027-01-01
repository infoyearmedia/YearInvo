import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Laptop,
  CheckCircle2,
  Clock,
  Ban,
  RefreshCw,
  Copy,
  Check,
  Send,
  Lock,
} from 'lucide-react';

interface DeviceAuthorizationGuardProps {
  children: React.ReactNode;
  moduleName?: string;
}

export const DeviceAuthorizationGuard: React.FC<DeviceAuthorizationGuardProps> = ({
  children,
  moduleName = 'POS & Sales',
}) => {
  const {
    user,
    devices,
    currentDeviceId,
    currentDevice,
    isCurrentDeviceAuthorized,
    requestDeviceAuthorization,
    refreshDevices,
    t,
    language,
  } = useApp();
  const isBn = language === 'bn';
  const moduleNameDisplay = isBn ? ({ 'POS & Sales': 'POS ও বিক্রি', POS: 'POS', 'Quick Sale': 'Quick Sale' } as Record<string,string>)[moduleName] || moduleName.replace(/\bPOS\b/g,'POS').replace(/Quick Sale/g,'Quick Sale') : moduleName;
  const roleLabel = (r?: string) => !isBn ? (r || 'Staff') : ({ Owner: 'মালিক', Manager: 'ব্যবস্থাপক', Admin: 'প্রশাসক', Cashier: 'ক্যাশিয়ার', Staff: 'স্টাফ', Accountant: 'অ্যাকাউন্ট্যান্ট', 'Inventory Manager': 'স্টক ব্যবস্থাপক', 'Custom Role': 'কাস্টম রোল' } as Record<string,string>)[r || 'Staff'] || r;
  const statusLabel = (st?: string) => !isBn ? (st || 'Unregistered') : ({ Approved: 'অ্যাপ্রুভড', Pending: 'অ্যাপ্রুভালের অপেক্ষায়', Revoked: 'বাতিল করা হয়েছে', Rejected: 'প্রত্যাখ্যাত', Unregistered: 'নিবন্ধিত নয়' } as Record<string,string>)[st || 'Unregistered'] || st;

  const [deviceNameInput, setDeviceNameInput] = useState(
    currentDevice?.deviceName || ''
  );
  const [requestNotes, setRequestNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [requestSentMessage, setRequestSentMessage] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Store owners and primary account holders always have full bypass access
  // A store owner logged into their store account never needs or sees device authorization
  const isOwner =
    !user ||
    user?.role === 'Owner' ||
    user?.role === 'owner' ||
    user?.role === 'Manager' ||
    user?.role === 'manager' ||
    user?.role === 'Admin' ||
    user?.role === 'admin' ||
    user?.subscriptionPlan === 'Lifetime';

  if (isOwner) {
    return <>{children}</>;
  }

  // If already approved, grant access
  if (isCurrentDeviceAuthorized || currentDevice?.status === 'Approved') {
    return <>{children}</>;
  }

  const blocked = !isOwner && !isCurrentDeviceAuthorized && currentDevice?.status !== 'Approved';
  useEffect(() => {
    if (!blocked) return;
    void refreshDevices?.();
    const iv = setInterval(() => { void refreshDevices?.(); }, 15000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocked]);

  const handleCopyId = () => {
    navigator.clipboard.writeText(currentDeviceId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await requestDeviceAuthorization({
        deviceName: deviceNameInput.trim() || undefined,
        notes: requestNotes.trim() || undefined,
      });
      setRequestSentMessage(true);
      setSendError(null);
    } catch (err: any) {
      setRequestSentMessage(false);
      setSendError(isBn ? 'অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।' : (err?.message || 'Request could not be sent. Please try again.'));
      console.error('Error submitting device authorization request:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isRevoked = currentDevice?.status === 'Revoked';
  const isPending = currentDevice?.status === 'Pending';

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4 sm:p-6">
      <div className="glass-card max-w-xl w-full p-6 sm:p-8 rounded-2xl border border-white/20 dark:border-white/10 shadow-2xl relative overflow-hidden text-center">
        {/* Top Glow Accent */}
        <div
          className={`absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full blur-3xl opacity-20 pointer-events-none ${
            isRevoked ? 'bg-rose-500' : 'bg-amber-500'
          }`}
        />

        {/* Status Icon */}
        <div className="relative mx-auto mb-5 w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center glass-panel border border-white/20 dark:border-white/10 shadow-lg">
          {isRevoked ? (
            <Ban className="w-9 h-9 sm:w-10 sm:h-10 text-rose-500 animate-pulse" />
          ) : isPending ? (
            <Clock className="w-9 h-9 sm:w-10 sm:h-10 text-amber-500 animate-pulse" />
          ) : (
            <ShieldAlert className="w-9 h-9 sm:w-10 sm:h-10 text-amber-500" />
          )}
        </div>

        {/* Title */}
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mb-2 tracking-tight">
          {isRevoked
            ? (isBn ? 'ডিভাইসের প্রবেশ বাতিল করা হয়েছে' : 'Device Access Revoked')
            : isPending
            ? (isBn ? 'ডিভাইসের অ্যাপ্রুভাল অপেক্ষমাণ' : 'Device Authorization Pending')
            : (isBn ? 'ডিভাইসের অ্যাপ্রুভাল প্রয়োজন' : 'Device Authorization Required')}
        </h2>

        {/* Subtitle */}
        <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto mb-6 leading-relaxed">
          {isRevoked ? (
            <>
              {isBn ? 'দোকানের মালিক এই ডিভাইসের প্রবেশ বাতিল করেছেন।' : 'Access for this device has been revoked by the store owner.'}
              {currentDevice?.rejectionReason && (
                <span className="block mt-1 font-medium text-rose-500 dark:text-rose-400">
                  {isBn ? 'কারণ' : 'Reason'}: {currentDevice.rejectionReason}
                </span>
              )}
              {isBn ? 'POSে আবার প্রবেশ পেতে দোকানের প্রশাসকের সঙ্গে যোগাযোগ করুন।' : 'Please contact your store administrator to restore POS access.'}
            </>
          ) : isPending ? (
            <>
              {isBn ? `এই ডিভাইসের অ্যাপ্রুভালের অনুরোধ দোকানের মালিকের অ্যাপ্রুভালের অপেক্ষায় আছে। অ্যাপ্রুভাল হলেই ${moduleNameDisplay} নিজে থেকে খুলে যাবে।` : <>Your authorization request for this device is awaiting approval by the Store Owner. Once approved, {moduleName} will automatically unlock.</>}
            </>
          ) : (
            <>
              {isBn ? <>দোকানের কাজ ও আর্থিক নিরাপত্তা রক্ষার জন্য দলের মেম্বারেরা শুধু দোকানের মালিকের নিবন্ধিত অ্যাপ্রুভড ডিভাইস থেকেই {moduleNameDisplay}-এ প্রবেশ করতে পারবেন।<span className="block mt-2">পারমিশন থাকলেও POS/কুইক সেলের জন্য এই ডিভাইসটি মালিককে অ্যাপ্রুভাল করতে হবে। নিচে অনুরোধ পাঠান; মালিক দল ম্যানেজমেন্ট → ডিভাইস অ্যাপ্রুভাল থেকে অ্যাপ্রুভাল করলেই এই পাতা নিজে খুলে যাবে (প্রতি ১৫ সেকেন্ডে যাচাই হয়)।</span></> : <>To protect store operations and ensure financial security, team members can only access {moduleName} from authorized devices registered by the store owner.</>}
            </>
          )}
        </p>

        {/* Device Information Panel */}
        <div className="glass-panel p-4 rounded-xl border border-white/20 dark:border-white/10 text-left mb-6 space-y-3">
          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-500 dark:text-slate-400">{isBn ? 'বর্তমান ডিভাইসের আইডি:' : 'Current Device ID:'}</span>
            <div className="flex items-center space-x-2">
              <code className="px-2 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800/60 font-mono text-xs text-slate-800 dark:text-slate-200">
                {currentDeviceId.substring(0, 16)}...
              </code>
              <button
                type="button"
                onClick={handleCopyId}
                className="p-1 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800/50 text-slate-600 dark:text-slate-300 transition-colors"
                aria-label={isBn ? 'ডিভাইসের পুরো আইডি অনুলিপি করুন' : 'Copy Full Device ID'} title={isBn ? 'ডিভাইসের পুরো আইডি অনুলিপি করুন' : 'Copy Full Device ID'}
              >
                {copiedId ? (
                  <Check className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-500 dark:text-slate-400">{isBn ? 'নিবন্ধিত স্টাফ:' : 'Registered Staff:'}</span>
            <span className="font-medium text-slate-800 dark:text-slate-200">
              {user?.ownerName || user?.fullName || user?.email || (isBn ? 'বর্তমান ইউজার' : 'Current User')} ({roleLabel(user?.role)})
            </span>
          </div>

          <div className="flex items-center justify-between text-xs sm:text-sm">
            <span className="text-slate-500 dark:text-slate-400">{isBn ? 'ডিভাইসের অবস্থা:' : 'Device Status:'}</span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                isRevoked
                  ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                  : isPending
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                  : 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20'
              }`}
            >
              {statusLabel(currentDevice?.status)}
            </span>
          </div>
        </div>

        {/* Request Form */}
        {!isRevoked && (
          <form onSubmit={handleSendRequest} className="space-y-4 text-left">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'ডিভাইসের নাম / কাউন্টারের নাম' : 'Device Name / Counter Label'}
              </label>
              <input
                type="text"
                value={deviceNameInput}
                onChange={(e) => setDeviceNameInput(e.target.value)}
                placeholder={isBn ? 'যেমন কাউন্টার ১-এর ডেস্কটপ, ক্যাশিয়ারের ট্যাব, POS মোবাইল' : 'e.g. Counter 1 Desktop, Cashier iPad, POS Mobile'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/70 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'দোকানের মালিকের জন্য নোট (ঐচ্ছিক)' : 'Note for Store Owner (Optional)'}
              </label>
              <input
                type="text"
                value={requestNotes}
                onChange={(e) => setRequestNotes(e.target.value)}
                placeholder={isBn ? 'যেমন প্রধান বিলের রেজিস্টারে দেওয়া হয়েছে' : 'e.g. Assigned to main billing register'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-800/70 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
              />
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 inline-flex items-center justify-center space-x-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-medium text-sm shadow-md transition disabled:opacity-50"
              >
                {isSubmitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>
                  {isPending
                    ? (isBn ? 'অ্যাপ্রুভালের অনুরোধ আপডেট করুন' : 'Update Authorization Request')
                    : (isBn ? 'ডিভাইসের অ্যাপ্রুভাল চান' : 'Request Device Authorization')}
                </span>
              </button>
            </div>
          </form>
        )}

        {sendError && (
          <div className="mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs">
            {sendError}
          </div>
        )}
        {requestSentMessage && (
          <div className="mt-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center justify-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {isBn ? 'দোকানের মালিকের কাছে অনুরোধ পাঠানো হয়েছে। দল ও ডিভাইস ম্যানেজমেন্টয় অ্যাপ্রুভাল হলেই প্রবেশ সঙ্গে সঙ্গে খুলে যাবে।' : 'Request sent to Store Owner. Once approved in Team & Device Management, access will unlock immediately.'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
