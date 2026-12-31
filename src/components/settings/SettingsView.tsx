import React, { useState, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { SUPPORTED_LANGUAGE_CURRENCY_PAIRS } from '../../config/languageCurrency';
import { Settings, Save, Shield, Download, Upload, Store, DollarSign, Receipt, Users, Trash2, ShoppingBag, Truck, Lock, Crown, ArrowRight, CheckCircle2 } from 'lucide-react';
import { SettingsQuickNav } from './SettingsQuickNav';
import { TwoFactorSettings } from './TwoFactorSettings';
import { isOnlineBusinessEligible, defaultOnlineBusinessSettings } from '../../types';
import { OnlineUpgradeModal } from '../online/OnlineUpgradeModal';
import { isAutoPrintEnabled, setAutoPrintEnabled } from '../../utils/autoPrint';

export const SettingsView: React.FC = () => {
  const { settings, updateSettings, resetAllDataToZero, t, setActiveTab, user, storeOwnerId, toggleOnlineBusinessMode, isOnlineBusinessActive, language } = useApp();
  const isBn = language === 'bn';
  const tr = (key: string, bn: string, en: string) => {
    const v = t(key);
    return v && v !== key ? v : isBn ? bn : en;
  };
  const collectionLabel = (name: string) =>
    isBn
      ? ({ products: 'প্রোডাক্ট', categories: 'ক্যাটাগরি', brands: 'ব্র্যান্ড', customers: 'কাস্টমার', suppliers: 'সাপ্লায়ার', expenses: 'খরচ', sales: 'বিক্রি', purchases: 'পারচেজ', investments: 'ইনভেস্টমেন্ট', capital_withdrawals: 'ক্যাপিটাল উত্তোলন', team_members: 'টিম মেম্বার', devices: 'ডিভাইস', employees: 'এমপ্লয়ি', payroll_payments: 'বেতন পরিশোধ', salary_adjustments: 'বেতন সমন্বয়', audit_logs: 'অডিট লগ', loyalty_settings: 'লয়্যালটি সেটিংস', online_products: 'অনলাইন প্রোডাক্ট', online_orders: 'অনলাইন অর্ডার', online_customers: 'অনলাইন কাস্টমার', personal_contacts: 'পার্সোনাল কন্টাক্ট', personal_transactions: 'পার্সোনাল লেনদেন', read_notifs: 'পড়া নোটিফিকেশন' } as Record<string, string>)[name] || name
      : name;

  // The old default receipt footer carried a fake support number
  // (+880 1700 000000). Strip it wherever it is still stored so it is
  // never shown on a receipt or re-saved; a real number the owner
  // typed themselves is untouched.
  const stripFakeSupportNumber = (footer?: string): string =>
    (footer || '')
      .replace(/\s*For support:\s*\+?880[\s-]?1700[\s-]?000000\.?/i, '')
      .replace(/\+?880[\s-]?1700[\s-]?000000/g, '')
      .trim();
  const [formData, setFormData] = useState(() => ({
    ...settings,
    receiptFooter: stripFakeSupportNumber(settings.receiptFooter),
  }));
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [autoPrint, setAutoPrint] = useState(() => isAutoPrintEnabled(storeOwnerId));

  const isEligible = isOnlineBusinessEligible(user || null).eligible;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Merge, never overwrite payment settings from this (possibly stale) form.
    updateSettings({
      ...formData,
      receiptFooter: stripFakeSupportNumber(formData.receiptFooter),
      paymentSettings: settings.paymentSettings,
      // Store name/logo are edited only on the Store Branding page;
      // never overwrite them from this (possibly stale) form.
      brandName: settings.brandName,
      logoUrl: settings.logoUrl,
      siteLogoUrl: settings.siteLogoUrl,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  // Backup scope: ONLY the current STORE's scoped local data
  // (keys saved as biz_<collection>_<storeOwnerId> — for a team member
  // that is the inviting owner's id, not their own). Never dump all of
  // localStorage, which can contain other accounts' data on this device.
  const BACKUP_COLLECTIONS = [
    'products', 'categories', 'brands', 'customers', 'suppliers', 'expenses',
    'sales', 'purchases', 'investments', 'capital_withdrawals',
    'team_members', 'devices', 'employees', 'payroll_payments',
    'salary_adjustments', 'audit_logs', 'loyalty_settings',
    'online_products', 'online_orders', 'online_customers',
    'personal_contacts', 'personal_transactions', 'read_notifs',
  ] as const;
  const BACKUP_KIND = 'yearinvo-account-backup';
  const BACKUP_VERSION = 1;
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const handleExportDatabase = () => {
    setBackupError(null);
    if (!storeOwnerId) {
      setBackupError(isBn ? 'স্টোরের ব্যাকআপ রপ্তানি করতে লগইন করতে হবে।' : 'You must be signed in to export a backup for your store.');
      return;
    }
    const data: Record<string, unknown> = {};
    const counts: Record<string, number> = {};
    for (const name of BACKUP_COLLECTIONS) {
      const raw = localStorage.getItem(`biz_${name}_${storeOwnerId}`);
      if (raw === null) continue;
      try {
        const parsed = JSON.parse(raw);
        data[name] = parsed;
        counts[name] = Array.isArray(parsed) ? parsed.length : 1;
      } catch {
        // Skip unreadable entries rather than exporting corrupt data.
      }
    }
    const backup = {
      manifest: {
        app: 'YearInvo',
        kind: BACKUP_KIND,
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        accountId: storeOwnerId,
        storeOwnerId,
        accountEmail: user?.email || null,
        collections: Object.keys(data),
        counts,
        note: isBn ? 'শুধু বর্তমান অ্যাকাউন্টের স্থানীয় তথ্য। এনক্রিপ্ট করা নয় — ফাইলটি গোপন রাখুন।' : 'Current-account local data only. Not encrypted — keep this file private.',
      },
      settings: {
        ...settings,
        receiptFooter: stripFakeSupportNumber(settings.receiptFooter),
        paymentSettings: undefined,
      },
      data,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', url);
    downloadAnchor.setAttribute('download', `yearinvo_backup_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    URL.revokeObjectURL(url);
    setBackupStatus(isBn ? `ব্যাকআপ রপ্তানি হয়েছে: শুধু আপনার স্টোরের ${Object.keys(data).length}টি সংগ্রহ।` : `Backup exported: ${Object.keys(data).length} collection(s) for your store only.`);
  };

  const handleImportDatabase = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setBackupStatus(null);
    setBackupError(null);
    if (!file) return;
    if (!storeOwnerId) {
      setBackupError(isBn ? 'স্টোরে ব্যাকআপ ফিরিয়ে আনতে লগইন করতে হবে।' : 'You must be signed in to restore a backup into your store.');
      return;
    }
    let parsed: any;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setBackupError(isBn ? 'ফাইলটি সঠিক জেসন নয়। সেটিংস থেকে রপ্তানি করা YearInvo ব্যাকআপ ফাইল বেছে নিন।' : 'That file is not valid JSON. Choose a YearInvo backup file exported from Settings.');
      return;
    }
    // Schema validation before anything is written.
    const manifest = parsed?.manifest;
    if (!manifest || manifest.kind !== BACKUP_KIND || typeof manifest.version !== 'number') {
      setBackupError(isBn ? 'ফাইলটি YearInvo অ্যাকাউন্টের ব্যাকআপ নয় (লিস্ট নেই বা ভুল)। কিছুই বদলানো হয়নি।' : 'That file is not a YearInvo account backup (missing or invalid manifest). Nothing was changed.');
      return;
    }
    if (manifest.version > BACKUP_VERSION) {
      setBackupError(isBn ? `এই ব্যাকআপের টাইপের ভার্সন ${manifest.version}, যা এই অ্যাপ ভার্সন এখনো ফিরিয়ে আনতে পারে না। কিছুই বদলানো হয়নি।` : `This backup uses format version ${manifest.version}, which this app version cannot restore yet. Nothing was changed.`);
      return;
    }
    if (!parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
      setBackupError(isBn ? 'ব্যাকআপের তথ্যের অংশ নেই বা ভুল। কিছুই বদলানো হয়নি।' : 'Backup data section is missing or invalid. Nothing was changed.');
      return;
    }
    const entries = Object.entries(parsed.data).filter(([name]) =>
      (BACKUP_COLLECTIONS as readonly string[]).includes(name)
    );
    const rejected = Object.keys(parsed.data).filter(
      (name) => !(BACKUP_COLLECTIONS as readonly string[]).includes(name)
    );
    if (entries.length === 0 && !parsed.settings) {
      setBackupError(isBn ? 'ব্যাকআপে এই অ্যাপের ফিরিয়ে আনার মতো কোনো সংগ্রহ নেই। কিছুই বদলানো হয়নি।' : 'Backup contains no restorable collections for this app. Nothing was changed.');
      return;
    }
    for (const [name, value] of entries) {
      if (value === null || (typeof value !== 'object')) {
        setBackupError(isBn ? `ব্যাকআপের "${collectionLabel(name)}" সংগ্রহের গঠন ভুল। কিছুই বদলানো হয়নি।` : `Backup collection "${name}" has an invalid shape. Nothing was changed.`);
        return;
      }
    }
    const backupStoreId = manifest.storeOwnerId || manifest.accountId;
    const otherAccount = backupStoreId && backupStoreId !== storeOwnerId;
    const summary = entries
      .map(([name, value]) => `${collectionLabel(name)}: ${Array.isArray(value) ? value.length : 1}`)
      .join(', ');
    const confirmed = confirm(
      isBn
        ? `এই ব্যাকআপটি আপনার বর্তমান অ্যাকাউন্টে ফিরিয়ে আনবেন?\n\n` +
          `রপ্তানির সময়: ${manifest.exportedAt || 'অজানা তারিখ'}\n` +
          (otherAccount ? `অ্যালার্ট: এই ব্যাকআপটি অন্য স্টোর থেকে রপ্তানি করা (${manifest.accountEmail || backupStoreId})।\n` : '') +
          `সংগ্রহ: ${summary || 'শুধু সেটিংস'}\n` +
          (rejected.length ? `বাদ দেওয়া হয়েছে (ফিরিয়ে আনা যাবে না): ${rejected.map(collectionLabel).join(', ')}\n` : '') +
          `\nএতে এই ডিভাইসে আপনার স্টোরের মিল থাকা স্থানীয় তথ্য বদলে যাবে। ফিরিয়ে আনার পর অ্যাপ আবার লোড হবে।`
        : `Restore this backup into your current account?\n\n` +
          `Exported: ${manifest.exportedAt || 'unknown date'}\n` +
          (otherAccount ? `WARNING: this backup was exported from a different store (${manifest.accountEmail || backupStoreId}).\n` : '') +
          `Collections: ${summary || 'settings only'}\n` +
          (rejected.length ? `Ignored (not restorable): ${rejected.join(', ')}\n` : '') +
          `\nThis overwrites the matching local data for your store on this device. The app will reload after restoring.`
    );
    if (!confirmed) return;

    for (const [name, value] of entries) {
      localStorage.setItem(`biz_${name}_${storeOwnerId}`, JSON.stringify(value));
    }
    if (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) {
      // Merge settings; never let a backup overwrite payment settings.
      const { paymentSettings: _ignored, ...restoredSettings } = parsed.settings;
      updateSettings({
        ...restoredSettings,
        receiptFooter: stripFakeSupportNumber(restoredSettings.receiptFooter),
        paymentSettings: settings.paymentSettings,
      });
    }
    setBackupStatus(isBn ? 'ব্যাকআপ ফিরিয়ে আনা হয়েছে। আবার লোড হচ্ছে…' : 'Backup restored. Reloading…');
    setTimeout(() => window.location.reload(), 600);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Settings className="w-6 h-6 text-blue-600" />
            {tr('settingsTitle', 'ব্যবসা ও সিস্টেম সেটিংস', 'Business & System Settings')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn ? 'স্টোর প্রোফাইল, মুদ্রা, রসিদের শিরোনাম, করের হার ও স্টাফদের পারমিশন সাজান।' : 'Configure store profile, currency, receipt headers, tax percentages, and staff permissions.'}
          </p>
        </div>

        {savedSuccess && (
          <span className="px-3 py-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-xs">
            {isBn ? '✓ সেটিংস সফলভাবে সংরক্ষিত হয়েছে!' : '✓ Settings saved successfully!'}
          </span>
        )}
      </div>

      <SettingsQuickNav active="settings" />

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Online Business Mode Configuration Card */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-indigo-600" />
              <span>{isBn ? 'অনলাইন ব্যবসা মোড' : 'Online Business Mode'}</span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                {isBn ? 'প্রো ও প্রিমিয়াম' : 'PRO & PREMIUM'}
              </span>
            </h3>

            {/* Toggle Switch */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-500">
                {formData.onlineBusiness?.enabled ? (isBn ? 'চালু' : 'ENABLED') : isBn ? 'বন্ধ' : 'DISABLED'}
              </span>
              <button
                type="button"
                onClick={async () => {
                  const targetState = !formData.onlineBusiness?.enabled;
                  if (targetState && !isEligible) {
                    setShowUpgradeModal(true);
                    return;
                  }

                  const updatedOnline = {
                    ...(formData.onlineBusiness || defaultOnlineBusinessSettings),
                    enabled: targetState,
                  };
                  setFormData({
                    ...formData,
                    onlineBusiness: updatedOnline,
                  });
                  await toggleOnlineBusinessMode(targetState);
                }}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                  formData.onlineBusiness?.enabled
                    ? 'bg-indigo-600'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    formData.onlineBusiness?.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isBn ? 'দোকানের POSের পাশাপাশি পূর্ণ অনলাইন বাণিজ্যের সুবিধা চালু করে। এতে অর্ডার কমপ্লিটের ধাপ, কুরিয়ার অনুসরণ, ক্যাশ অন ডেলিভারির পাওনা ও ডেলিভারি ভাড়ার নিয়ম আছে।' : 'Enables full online commerce capabilities alongside your existing in-store POS. Includes order fulfillment pipelines, courier tracking, cash-on-delivery (COD) receivables, and delivery rate rules.'}
          </p>

          {formData.onlineBusiness?.enabled ? (
            <div className="space-y-4 pt-2">
              <div className="p-3.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                  <div className="text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">{isBn ? 'অনলাইন ব্যবসা স্তর অ্যাক্টিভ: ' : 'Online Business Layer Active: '}</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {isBn ? 'সাধারণ ব্যবসার POS ও স্টক শতভাগ অ্যাক্টিভ থাকবে, অনলাইন বিক্রি নির্বিঘ্নে মিলে যাবে।' : 'Normal business POS & inventory remain 100% active, with online sales synced seamlessly.'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('online-business')}
                  className="whitespace-nowrap inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-xs"
                >
                  <span>{isBn ? 'কেন্দ্র খুলুন' : 'Open Hub'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Quick Delivery Rates Configuration in Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'শহরের ভিতরে ডেলিভারি ভাড়া' : 'Inside City Delivery Fee'} ({formData.currency || '৳'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.onlineBusiness?.insideCityRate ?? 60}
                    onChange={(e) => {
                      const rate = Number(e.target.value) || 0;
                      setFormData({
                        ...formData,
                        onlineBusiness: {
                          ...(formData.onlineBusiness || defaultOnlineBusinessSettings),
                          insideCityRate: rate,
                        },
                      });
                    }}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'শহরের বাইরে ডেলিভারি ভাড়া' : 'Outside City Delivery Fee'} ({formData.currency || '৳'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formData.onlineBusiness?.outsideCityRate ?? 120}
                    onChange={(e) => {
                      const rate = Number(e.target.value) || 0;
                      setFormData({
                        ...formData,
                        onlineBusiness: {
                          ...(formData.onlineBusiness || defaultOnlineBusinessSettings),
                          outsideCityRate: rate,
                        },
                      });
                    }}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3 text-xs text-slate-500">
              <span>{isBn ? 'অনলাইন ব্যবসা মোড এখন বন্ধ আছে। চালু করতে উপরের সুইচটি চালু করুন।' : 'Online Business mode is currently OFF. Turn on the switch above to enable it.'}</span>
              {!isEligible && (
                <button
                  type="button"
                  onClick={() => setShowUpgradeModal(true)}
                  className="inline-flex items-center gap-1.5 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isBn ? 'খুলতে আপগ্রেড করুন' : 'Upgrade to unlock'}</span>
                </button>
              )}
            </div>
          )}
        </div>


        {/* Store Profile Card */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Store className="w-4 h-4 text-blue-600" />
            {isBn ? 'স্টোর প্রোফাইল' : 'Store Profile'}
          </h3>

          {/* Store name & logo live in ONE place: the Store Branding page.
              Show them read-only here with a direct link, no duplicate editor. */}
          <div className="flex items-center gap-4 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200/60 dark:border-slate-800">
            <div className="w-14 h-14 rounded-2xl bg-[#ff5c01] text-white flex items-center justify-center overflow-hidden shrink-0 shadow-md shadow-[#ff5c01]/20">
              {settings.logoUrl ? (
                <img src={settings.logoUrl} alt={isBn ? 'স্টোর লোগো' : 'Store Logo'} className="w-full h-full object-cover" />
              ) : (
                <Store className="w-7 h-7 text-white" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="font-bold text-xs text-slate-800 dark:text-slate-100 truncate">
                {settings.brandName || user?.brandName || (isBn ? 'আপনার দোকানের নাম' : 'Your Store Name')}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isBn
                  ? 'দোকানের নাম ও লোগো বদলাতে স্টোর ব্র্যান্ডিং পেজে যান।'
                  : 'Change your store name and logo on the Store Branding page.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('branding')}
              className="shrink-0 px-3 py-1.5 bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1 cursor-pointer"
            >
              <Store className="w-3.5 h-3.5" />
              <span>{tr('storeBranding', 'স্টোর ব্র্যান্ডিং', 'Store Branding')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('ownerName', 'মালিকের নাম', 'Owner Name')}</label>
              <input
                type="text"
                value={formData.ownerName}
                onChange={(e) => setFormData({ ...formData, ownerName: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('mobileNumber', 'মোবাইল নম্বর', 'Mobile Number')}</label>
              <input
                type="text"
                value={formData.mobileNumber}
                onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('emailAddress', 'ইমেইল ঠিকানা', 'Email Address')}</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('address', 'ঠিকানা', 'Address')}</label>
              <input
                type="text"
                value={formData.address}
                onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Currency & Tax Config */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <DollarSign className="w-4 h-4 text-emerald-600" />
            {isBn ? 'আর্থিক ও ভাষা-অঞ্চল সেটিংস' : 'Financial & Localization Settings'}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{isBn ? 'সিস্টেমের ভাষা' : 'System Language'}</label>
              <select
                value={formData.language}
                onChange={(e) => {
                  const newLang = e.target.value as any;
                  setFormData({ ...formData, language: newLang });
                }}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold cursor-pointer"
              >
                {SUPPORTED_LANGUAGE_CURRENCY_PAIRS.map((pair) => (
                  <option key={pair.language} value={pair.language}>
                    {pair.flag} {pair.languageNative} ({pair.languageName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('currencySymbol', 'মুদ্রার চিহ্ন', 'Currency Symbol')}</label>
              <select
                value={formData.currency || '৳'}
                onChange={(e) => {
                  const newCurr = e.target.value;
                  setFormData({ ...formData, currency: newCurr });
                }}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold cursor-pointer"
              >
                {SUPPORTED_LANGUAGE_CURRENCY_PAIRS.map((pair) => (
                  <option key={pair.currency} value={pair.currency}>
                    {pair.currencyLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('taxRatePercent', 'কর হার', 'Tax Rate')} (%)</label>
              <input
                type="number"
                min="0"
                value={formData.taxRatePercent}
                onChange={(e) => setFormData({ ...formData, taxRatePercent: Number(e.target.value) })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('businessType', 'ব্যবসার টাইপ', 'Business Type')}</label>
              <input
                type="text"
                value={formData.businessType}
                onChange={(e) => setFormData({ ...formData, businessType: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Receipt Branding Config */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Receipt className="w-4 h-4 text-purple-600" />
            {isBn ? 'থার্মাল POS রসিদ ব্র্যান্ডিং' : 'Thermal POS Receipt Branding'}
          </h3>

          {/* Auto Print toggle: per store/device, saved immediately */}
          <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60">
            <div>
              <p className="font-bold text-xs text-slate-800 dark:text-slate-200">{isBn ? 'অটো প্রিন্ট (Auto Print)' : 'Auto Print'}</p>
              <p className="text-[11px] text-slate-500">{isBn ? 'চালু থাকলে POS / কুইক সেলের পর ইনভয়েস নিজে নিজে থার্মাল প্রিন্টারে ছাপা হবে। এই ডিভাইসের জন্যই সংরক্ষিত।' : 'When on, the invoice prints automatically on the thermal printer after POS / Quick Sale. Saved for this device only.'}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs font-bold text-slate-500">{autoPrint ? (isBn ? 'চালু' : 'ON') : isBn ? 'বন্ধ' : 'OFF'}</span>
              <button
                type="button"
                aria-label={isBn ? 'অটো প্রিন্ট চালু/বন্ধ' : 'Toggle Auto Print'}
                onClick={() => { const next = !autoPrint; setAutoPrint(next); setAutoPrintEnabled(storeOwnerId, next); }}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${autoPrint ? 'bg-[#ff5c01]' : 'bg-slate-300 dark:bg-slate-700'}`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${autoPrint ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('receiptHeader', 'রসিদের শিরোনাম', 'Receipt Header')}</label>
              <input
                type="text"
                value={formData.receiptHeader}
                onChange={(e) => setFormData({ ...formData, receiptHeader: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{tr('receiptFooter', 'রসিদের পাদটীকা', 'Receipt Footer')}</label>
              <input
                type="text"
                value={formData.receiptFooter}
                onChange={(e) => setFormData({ ...formData, receiptFooter: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Database Backup & Export Card */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Shield className="w-4 h-4 text-amber-600" />
            {isBn ? 'তথ্যভাণ্ডার ব্যাকআপ ও সিস্টেম নিরাপত্তা' : 'Database Backup & System Security'}
          </h3>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-bold text-xs text-slate-800 dark:text-slate-200">{isBn ? 'আমার অ্যাকাউন্টের ব্যাকআপ রপ্তানি করুন' : 'Export My Account Backup'}</p>
              <p className="text-[11px] text-slate-500">{isBn ? 'শুধু এই ডিভাইসে থাকা বর্তমান অ্যাকাউন্টের তথ্যের জেসন ব্যাকআপ নামান (লিস্ট ও ভার্সনসহ)। এনক্রিপ্ট করা নয় — ফাইলটি গোপন রাখুন।' : "Download a JSON backup of your current account's data on this device only (with a manifest and version). Not encrypted — keep the file private."}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportDatabase}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all"
              >
                <Download className="w-4 h-4" />
                <span>{isBn ? 'ব্যাকআপ নামান' : 'Download Backup'}</span>
              </button>
              <button
                type="button"
                onClick={() => importFileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-xl shadow-xs transition-all"
              >
                <Upload className="w-4 h-4" />
                <span>{isBn ? 'ব্যাকআপ ফিরিয়ে আনুন' : 'Restore Backup'}</span>
              </button>
              <input
                ref={importFileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                aria-label={isBn ? 'ফিরিয়ে আনতে YearInvo ব্যাকআপ ফাইল বেছে নিন' : 'Choose a YearInvo backup file to restore'}
                onChange={handleImportDatabase}
              />
            </div>
          </div>

          {backupStatus && (
            <p role="status" className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{backupStatus}</p>
          )}
          {backupError && (
            <p role="alert" className="text-xs font-bold text-rose-600 dark:text-rose-400">{backupError}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div>
              <p className="font-bold text-xs text-slate-800 dark:text-slate-200">{isBn ? 'সিস্টেমের হিসাব ও তথ্য ০০-তে ফিরিয়ে নিন' : 'Reset System Metrics & Data to 00'}</p>
              <p className="text-[11px] text-slate-500">{isBn ? 'নতুন করে শুরু করতে সব বিক্রি, খরচ ও মোট হিসাব ০০-তে ফিরিয়ে নিন।' : 'Reset all sales, expenses, and totals to 00 for a fresh start.'}</p>
            </div>

            <button
              type="button"
              onClick={() => {
                if (confirm(isBn ? 'আপনি কি নিশ্চিত যে সব হিসাব, বিক্রি ও মোট ০০-তে ফিরিয়ে নিতে চান?' : 'Are you sure you want to reset all metrics, sales, and totals to 00?')) {
                  resetAllDataToZero();
                }
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>{isBn ? 'সব ০০-তে ফিরিয়ে নিন' : 'Reset All to 00'}</span>
            </button>
          </div>
        </div>

        {/* Submit Bar */}
        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-lg shadow-blue-600/30 transition-all"
          >
            <Save className="w-4 h-4" />
            <span>{tr('saveSettings', 'সেটিংস সেভ করুন', 'Save Settings')}</span>
          </button>
        </div>
      </form>

      {/* Optional 2FA (Supabase MFA TOTP) — outside the settings form
          so its code field never submits store settings. */}
      <TwoFactorSettings isBn={isBn} userEmail={user?.email} />

      {/* Online Business Upgrade Modal */}
      {showUpgradeModal && (
        <OnlineUpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
        />
      )}
    </div>
  );
};
