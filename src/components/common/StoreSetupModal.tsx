import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { BusinessType, businessTypeRecommendedModules } from '../../types';
import { getStoreTypesForCountry, getDefaultsForCountry } from '../../config/languageCurrency';
import { Store, X, ArrowRight } from 'lucide-react';
import { PLACEHOLDER_BRAND_NAMES, PLACEHOLDER_BUSINESS_TYPES } from '../../utils/storeSetup';

const COUNTRIES = [
  'Bangladesh', 'India', 'Saudi Arabia', 'United Arab Emirates',
  'United Kingdom', 'United States', 'France', 'Spain', 'Canada',
  'Australia', 'Other International',
];

/**
 * Store Setup popup (Boss 2026-12-31): the same questions as normal
 * signup, asked after a new Google sign-in (and any incomplete
 * store). Saving writes name/category/etc. through the normal
 * profile + Store Branding path; the top banner then disappears.
 */
export const StoreSetupModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { user, updateProfile, updateDashboardPreferences, language } = useApp();
  const isBn = language === 'bn';
  const blankBrand = PLACEHOLDER_BRAND_NAMES.includes((user?.brandName || '').trim().toLowerCase());
  const blankType = PLACEHOLDER_BUSINESS_TYPES.includes((user?.businessType || '').trim().toLowerCase());
  const [yourName, setYourName] = useState(user?.ownerName && user.ownerName !== 'Store Owner' ? user.ownerName : '');
  const [storeName, setStoreName] = useState(blankBrand ? '' : user?.brandName || '');
  const [country, setCountry] = useState(user?.country && COUNTRIES.includes(user.country) ? user.country : 'Bangladesh');
  const [storeType, setStoreType] = useState(blankType ? '' : user?.businessType || '');
  const [storePhone, setStorePhone] = useState(user?.mobile || '');
  const [storeAddress, setStoreAddress] = useState(user?.storeAddress || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const inputCls =
    'w-full bg-[#fbf9f4] dark:bg-slate-950 border border-slate-300 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#ff5c01] focus:ring-2 focus:ring-[#ff5c01]/20 font-medium';
  const labelCls = 'block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!yourName.trim() || !storeName.trim() || !storeType || !storePhone.trim() || !storeAddress.trim()) {
      setError(isBn ? 'অনুগ্রহ করে সকল তারকাচিহ্নিত (*) ঘরগুলো পূরণ করুন' : 'Please fill in all required fields marked with *');
      return;
    }
    setSaving(true);
    try {
      const defaults = getDefaultsForCountry(country);
      await updateProfile({
        ownerName: yourName.trim(),
        brandName: storeName.trim(),
        businessType: storeType,
        mobile: storePhone.trim(),
        storeAddress: storeAddress.trim(),
        country,
        currency: defaults.currency,
        timeZone: defaults.timeZone,
        preferredLanguage: defaults.language,
      });
      const recommended = businessTypeRecommendedModules[storeType as BusinessType] || {};
      await updateDashboardPreferences(recommended);
      onClose();
    } catch (err) {
      console.error(err);
      setError(isBn ? 'সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।' : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
      <div className="modal-flex-card flex max-h-full flex-col bg-[#f7f5ef] dark:bg-slate-900 border border-[#d9d4c7] dark:border-slate-800 rounded-2xl w-full max-w-xl overflow-hidden shadow-2xl my-auto">
        <div className="p-6 shrink-0 border-b border-[#d9d4c7] dark:border-slate-800 flex items-start justify-between bg-[#101c36]">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#ff5c01] bg-[#ff5c01]/10 px-2 py-0.5 rounded-full">
              Store Setup
            </span>
            <h2 className="text-xl font-bold text-white mt-2 flex items-center gap-2">
              <Store className="w-5 h-5 text-[#ff5c01]" />
              {isBn ? 'আপনার দোকানের তথ্য দিন' : 'Set up your store'}
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              {isBn
                ? 'দোকানের নাম, ধরন ও পরিচয় দিলেই সব ফিচার পুরোপুরি ব্যবহার করতে পারবেন।'
                : 'Add your store name, category and details to use every feature fully.'}
            </p>
          </div>
          <button
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-6 custom-scrollbar">
          {error && (
            <div className="text-xs font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3.5 py-2.5">{error}</div>
          )}
          <div>
            <label className={labelCls}>{isBn ? 'আপনার নাম *' : 'Your Name *'}</label>
            <input className={inputCls} value={yourName} onChange={(e) => setYourName(e.target.value)} placeholder={isBn ? 'যেমন: রহিম উদ্দিন' : 'e.g. John Doe'} required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>{isBn ? 'দোকানের নাম *' : 'Store Name *'}</label>
              <input className={inputCls} value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder={isBn ? 'যেমন: রহিম স্টোর' : 'e.g. Downtown Mart'} required />
            </div>
            <div>
              <label className={labelCls}>{isBn ? 'দেশ *' : 'Country *'}</label>
              <select
                className={`${inputCls} cursor-pointer`}
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setStoreType((prev) => (getStoreTypesForCountry(e.target.value).some((o) => o.value === prev) ? prev : ''));
                }}
                required
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>{isBn ? 'আপনার দোকানের ধরন বেছে নিন *' : 'Select Your Store Type *'}</label>
            <select className={`${inputCls} cursor-pointer`} value={storeType} onChange={(e) => setStoreType(e.target.value)} required>
              <option value="" disabled>{isBn ? 'দোকানের ধরন বেছে নিন' : 'Select store type'}</option>
              {getStoreTypesForCountry(country).map((opt) => (
                <option key={opt.value} value={opt.value}>{isBn ? opt.labelBn : opt.label}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>{isBn ? 'দোকানের মোবাইল নম্বর *' : 'Store Mobile Number *'}</label>
              <input className={inputCls} value={storePhone} onChange={(e) => setStorePhone(e.target.value)} placeholder={country === 'Bangladesh' ? '+880 1XXX-XXXXXX' : '+00 0000-000000'} required />
            </div>
            <div>
              <label className={labelCls}>{isBn ? 'দোকানের ঠিকানা *' : 'Store Address *'}</label>
              <input className={inputCls} value={storeAddress} onChange={(e) => setStoreAddress(e.target.value)} placeholder={isBn ? 'যেমন: মিরপুর ১০, ঢাকা' : 'e.g. 12 Main Street'} required />
            </div>
          </div>
          </div>
          <div className="shrink-0 border-t border-[#d9d4c7] px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] dark:border-slate-800">
          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-[#ff5c01] hover:bg-[#e05100] text-sm font-bold text-white shadow-md shadow-[#ff5c01]/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <span>{saving ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : isBn ? 'Store Setup সম্পন্ন করুন' : 'Complete Store Setup'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          </div>
        </form>
      </div>
    </div>
  );
};
