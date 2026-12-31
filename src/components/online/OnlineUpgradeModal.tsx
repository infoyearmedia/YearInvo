import React from 'react';
import { useApp } from '../../context/AppContext';
import { Crown, ClipboardList, X, CheckCircle2, ArrowRight, ShieldCheck, Zap } from 'lucide-react';

interface OnlineUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  reason?: 'free' | 'expired' | 'unauthorized';
}

export const OnlineUpgradeModal: React.FC<OnlineUpgradeModalProps> = ({
  isOpen,
  onClose,
  reason = 'free',
}) => {
  const { setActiveTab, language } = useApp();
  const isBn = language === 'bn';

  if (!isOpen) return null;

  const handleGoToUpgrade = () => {
    onClose();
    setActiveTab('subscription');
  };

  const isExpired = reason === 'expired';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white rounded-2xl shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Accent Header Banner */}
        <div className="relative p-6 text-white bg-gradient-to-br from-indigo-600 via-blue-600 to-sky-600">
          <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 text-white/80 hover:text-white rounded-full bg-black/10 hover:bg-black/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center space-x-3 mb-2">
            <div className="p-2.5 rounded-xl bg-white/20 backdrop-blur-md">
              <Crown className="w-6 h-6 text-amber-300" />
            </div>
            <div>
              <span className="text-xs font-semibold tracking-wider uppercase text-sky-200">
                {isBn ? 'শুধু প্রো ও প্রিমিয়াম প্ল্যানের সুবিধা' : 'Exclusive Pro & Premium Feature'}
              </span>
              <h3 className="text-xl font-bold">
                {isExpired ? (isBn ? 'সাবস্ক্রিপশনের মেয়াদ শেষ' : 'Subscription Expired') : (isBn ? 'অনলাইন বিজনেস চালু করুন' : 'Unlock Online Business Mode')}
              </h3>
            </div>
          </div>
          <p className="text-sm text-sky-100 mt-1 leading-relaxed">
            {isExpired
              ? (isBn ? 'আপনার প্রো/প্রিমিয়াম সাবস্ক্রিপশনের মেয়াদ শেষ হয়েছে। অনলাইন দোকান, অর্ডার, কুরিয়ার ট্র্যাকিং ও COD ম্যানেজমেন্ট আবার চালু করতে আজই রিনিউ করুন।' : 'Your Pro/Premium subscription has expired. Renew today to re-activate your online storefront, orders, courier tracking, and COD management.')
              : (isBn ? 'অনলাইন বিজনেস চালু করলে আপনার খুচরা দোকান অনলাইন অর্ডার নিতে, কুরিয়ার ম্যানেজমেন্ট করতে, CODর পাওনা হিসাব রাখতে ও ডেলিভারি চার্জ কন্ট্রোল করতে পারবে।' : 'Online Business Mode empowers your retail store to accept online orders, manage couriers, track COD receivables, and control delivery charges.')}
          </p>
        </div>

        {/* Feature Highlights */}
        <div className="p-6 space-y-4">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isBn ? 'অনলাইন বিজনেসে যা যা আছে:' : "What's included with Online Business:"}
          </h4>

          <div className="grid grid-cols-1 gap-3">
            <div className="flex items-start space-x-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <div className="p-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {isBn ? 'অর্ডারের পুরো যাত্রা ও ধাপ' : 'Full Order Lifecycle & Pipeline'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isBn ? 'অপেক্ষমাণ → নিশ্চিত → প্রক্রিয়াকরণ → পাঠানো হয়েছে → ডেলিভারি কমপ্লিট — সব ধাপে অর্ডার দেখুন।' : 'Track orders from Pending → Confirmed → Processing → Shipped → Delivered.'}
                </p>
              </div>
            </div>

            <div className="flex items-start space-x-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {isBn ? 'নমনীয় ডেলিভারি ও চার্জের নিয়ম' : 'Flexible Delivery & Charge Rules'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isBn ? 'শহরের ভেতরে/বাইরে চার্জ সাজান এবং ডেলিভারির খরচ কাস্টমার দেবেন নাকি মালিক দেবেন তা বেছে নিন।' : 'Configure Inside/Outside City charges and choose whether Customer or Owner pays delivery.'}
                </p>
              </div>
            </div>

            <div className="flex items-start space-x-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {isBn ? 'কুরিয়ার ট্র্যাকিং ও COD আদায়' : 'Courier Tracking & COD Collection'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isBn ? 'Pathao, Steadfast, RedX কুরিয়ারে পার্সেল দেওয়ার কাজ ম্যানেজ করুন এবং ক্যাশ অন ডেলিভারির টাকা পাওয়ার হিসাব রাখুন।' : 'Manage Pathao, Steadfast, RedX courier assignments and track cash-on-delivery payouts.'}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-slate-600 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
            >
              {isBn ? 'পরে করব' : 'Maybe Later'}
            </button>
            <button
              type="button"
              onClick={handleGoToUpgrade}
              className="inline-flex items-center space-x-2 px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl shadow-lg shadow-indigo-600/30 transition-all hover:scale-[1.02]"
            >
              <span>{isExpired ? (isBn ? 'সাবস্ক্রিপশন রিনিউ করুন' : 'Renew Subscription') : (isBn ? 'প্রো / প্রিমিয়ামে আপগ্রেড করুন' : 'Upgrade to Pro / Premium')}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
