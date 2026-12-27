import React, { useState, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { getDisplayBrandName } from '../../utils/brand';
import { MainWebsiteLogo } from '../common/MainWebsiteLogo';
import { compressImage } from '../../utils/imageCompressor';
import { SUPPORTED_LANGUAGE_CURRENCY_PAIRS } from '../../config/languageCurrency';
import { Settings, Save, Shield, Download, Upload, Store, DollarSign, Receipt, Users, Camera, Trash2, Image, User, SlidersHorizontal, ShoppingBag, Truck, Lock, Crown, ArrowRight, CheckCircle2 } from 'lucide-react';
import { isOnlineBusinessEligible, defaultOnlineBusinessSettings } from '../../types';
import { OnlineUpgradeModal } from '../online/OnlineUpgradeModal';

export const SettingsView: React.FC = () => {
  const { settings, updateSettings, resetAllDataToZero, t, setActiveTab, user, storeOwnerId, toggleOnlineBusinessMode, isOnlineBusinessActive } = useApp();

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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const siteFileInputRef = useRef<HTMLInputElement>(null);

  const isEligible = isOnlineBusinessEligible(user?.subscriptionPlan);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressed = await compressImage(file, {
          maxWidth: 400,
          maxHeight: 400,
          quality: 0.85,
          outputFormat: 'image/png',
        });
        if (compressed) {
          setFormData((prev) => ({ ...prev, logoUrl: compressed }));
        }
      } catch (err) {
        console.warn('Logo upload error:', err);
      }
    }
  };

  const handleSiteLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressed = await compressImage(file, {
          maxWidth: 400,
          maxHeight: 400,
          quality: 0.85,
          outputFormat: 'image/png',
        });
        if (compressed) {
          setFormData((prev) => ({ ...prev, siteLogoUrl: compressed }));
        }
      } catch (err) {
        console.warn('Site logo upload error:', err);
      }
    }
  };

  const handleRemoveLogo = () => {
    setFormData({ ...formData, logoUrl: '' });
  };

  const handleRemoveSiteLogo = () => {
    setFormData({ ...formData, siteLogoUrl: '' });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Merge, never overwrite payment settings from this (possibly stale) form.
    updateSettings({
      ...formData,
      receiptFooter: stripFakeSupportNumber(formData.receiptFooter),
      paymentSettings: settings.paymentSettings,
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
      setBackupError('You must be signed in to export a backup for your store.');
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
        note: 'Current-account local data only. Not encrypted — keep this file private.',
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
    setBackupStatus(`Backup exported: ${Object.keys(data).length} collection(s) for your store only.`);
  };

  const handleImportDatabase = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setBackupStatus(null);
    setBackupError(null);
    if (!file) return;
    if (!storeOwnerId) {
      setBackupError('You must be signed in to restore a backup into your store.');
      return;
    }
    let parsed: any;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setBackupError('That file is not valid JSON. Choose a YearInvo backup file exported from Settings.');
      return;
    }
    // Schema validation before anything is written.
    const manifest = parsed?.manifest;
    if (!manifest || manifest.kind !== BACKUP_KIND || typeof manifest.version !== 'number') {
      setBackupError('That file is not a YearInvo account backup (missing or invalid manifest). Nothing was changed.');
      return;
    }
    if (manifest.version > BACKUP_VERSION) {
      setBackupError(`This backup uses format version ${manifest.version}, which this app version cannot restore yet. Nothing was changed.`);
      return;
    }
    if (!parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
      setBackupError('Backup data section is missing or invalid. Nothing was changed.');
      return;
    }
    const entries = Object.entries(parsed.data).filter(([name]) =>
      (BACKUP_COLLECTIONS as readonly string[]).includes(name)
    );
    const rejected = Object.keys(parsed.data).filter(
      (name) => !(BACKUP_COLLECTIONS as readonly string[]).includes(name)
    );
    if (entries.length === 0 && !parsed.settings) {
      setBackupError('Backup contains no restorable collections for this app. Nothing was changed.');
      return;
    }
    for (const [name, value] of entries) {
      if (value === null || (typeof value !== 'object')) {
        setBackupError(`Backup collection "${name}" has an invalid shape. Nothing was changed.`);
        return;
      }
    }
    const backupStoreId = manifest.storeOwnerId || manifest.accountId;
    const otherAccount = backupStoreId && backupStoreId !== storeOwnerId;
    const summary = entries
      .map(([name, value]) => `${name}: ${Array.isArray(value) ? value.length : 1}`)
      .join(', ');
    const confirmed = confirm(
      `Restore this backup into your current account?\n\n` +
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
    setBackupStatus('Backup restored. Reloading…');
    setTimeout(() => window.location.reload(), 600);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Settings className="w-6 h-6 text-blue-600" />
            {t('settingsTitle')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure store profile, currency, receipt headers, tax percentages, and staff permissions.
          </p>
        </div>

        {savedSuccess && (
          <span className="px-3 py-1.5 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-xs">
            ✓ Settings saved successfully!
          </span>
        )}
      </div>

      {/* Quick Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 text-[#ff5c01] font-bold text-xs shadow-xs"
        >
          <Settings className="w-3.5 h-3.5" />
          <span>{t('settings') || 'Store Settings'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium text-xs hover:bg-white/60 dark:hover:bg-slate-900/60 transition-all cursor-pointer"
        >
          <User className="w-3.5 h-3.5" />
          <span>{t('profile') || 'User Profile'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('branding')}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium text-xs hover:bg-white/60 dark:hover:bg-slate-900/60 transition-all cursor-pointer"
        >
          <Store className="w-3.5 h-3.5" />
          <span>{t('storeBranding') || 'Store Branding'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('customize-dashboard')}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium text-xs hover:bg-white/60 dark:hover:bg-slate-900/60 transition-all cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{t('customizeDashboard') || 'Customize Dashboard'}</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Store Profile Card */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Store className="w-4 h-4 text-blue-600" />
            Store Profile & Branding
          </h3>

          {/* Logo Photo Upload Section */}
          <div className="flex items-center gap-4 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200/60 dark:border-slate-800">
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              onChange={handleLogoUpload}
              className="hidden"
            />
            <div className="relative group w-16 h-16 rounded-2xl bg-[#ff5c01] text-white flex items-center justify-center font-black text-2xl overflow-hidden shadow-md shadow-[#ff5c01]/20">
              {formData.logoUrl ? (
                <img src={formData.logoUrl} alt="Store Logo" className="w-full h-full object-cover" />
              ) : (
                <Store className="w-8 h-8 text-white" />
              )}
              <div
                onClick={() => fileInputRef.current?.click()}
                className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer text-white"
                title="Upload Photo" aria-label="Upload Photo"
              >
                <Camera className="w-5 h-5" />
              </div>
            </div>

            <div className="flex-1">
              <h4 className="font-bold text-xs text-slate-800 dark:text-slate-100">Store Brand Logo Photo</h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Upload your shop logo to appear on receipts, invoices, headers, and sidebar.
              </p>
              <div className="flex items-center gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1 bg-[#ff5c01] hover:bg-[#e05100] text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Photo</span>
                </button>
                {formData.logoUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="px-3 py-1 bg-slate-200 dark:bg-slate-700 hover:bg-rose-100 dark:hover:bg-rose-950 text-slate-700 dark:text-slate-200 hover:text-rose-600 text-xs font-bold rounded-xl transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Hidden File Input for Main Site Logo */}
          <input
            type="file"
            ref={siteFileInputRef}
            onChange={handleSiteLogoUpload}
            accept="image/*"
            className="hidden"
          />

          {/* Branding Options (Main Site Brand vs Personal Store Account) */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-4">
            <h4 className="font-bold text-xs text-slate-800 dark:text-slate-100 flex items-center justify-between">
              <span>Brand Configuration Options</span>
              <span className="text-[11px] text-[#ff5c01] font-extrabold uppercase">Primary: YearInvo by Year Media</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* Option 1: Primary Website Logo & Main Brand (Fixed / Non-Editable) */}
              <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                    Option 1: Main Website Logo & Brand
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-extrabold">
                    Fixed System Default
                  </span>
                </div>

                <div className="flex items-center gap-3 p-3 bg-slate-900 rounded-xl border border-slate-800 shadow-sm">
                  <MainWebsiteLogo size={42} />
                  <div>
                    <div className="font-black text-sm text-white leading-tight">YearInvo</div>
                    <div className="text-[11px] font-extrabold text-[#ff5c01] uppercase tracking-wider">by Year Media</div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Official main platform brand and website logo (fixed system default - cannot be changed).
                </p>
              </div>

              {/* Option 2: Personal Store / Business Name (Editable) */}
              <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-extrabold text-[#ff5c01] uppercase tracking-wider block">
                    Option 2: Personal Store / Account Name *
                  </label>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-[#ff5c01]/10 text-[#ff5c01] font-extrabold uppercase">
                    Editable Store Title
                  </span>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase block mb-1">Store / Business Name</label>
                  <input
                    type="text"
                    required
                    value={formData.brandName}
                    onChange={(e) => setFormData({ ...formData, brandName: e.target.value })}
                    placeholder="Your Store Name"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#ff5c01]"
                  />
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Your customized store or business name (defaults to <strong>"Your Store Name"</strong>). Appears after Option 1 on invoices & headers.
                </p>
              </div>
            </div>

            {/* Live Combined Preview */}
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/60 dark:border-emerald-800/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-800 dark:text-emerald-300">Live Header & Report Title Preview:</span>
              <span className="font-black text-sm text-[#ff5c01]">
                {getDisplayBrandName(formData.brandName)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('ownerName')}</label>
              <input
                type="text"
                value={formData.ownerName}
                onChange={(e) => setFormData({ ...formData, ownerName: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('mobileNumber')}</label>
              <input
                type="text"
                value={formData.mobileNumber}
                onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('emailAddress')}</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('address')}</label>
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
            Financial & Localization Settings
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">System Language</label>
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
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('currencySymbol')}</label>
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
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('taxRatePercent')} (%)</label>
              <input
                type="number"
                min="0"
                value={formData.taxRatePercent}
                onChange={(e) => setFormData({ ...formData, taxRatePercent: Number(e.target.value) })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('businessType')}</label>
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
            Thermal POS Receipt Branding
          </h3>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('receiptHeader')}</label>
              <input
                type="text"
                value={formData.receiptHeader}
                onChange={(e) => setFormData({ ...formData, receiptHeader: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">{t('receiptFooter')}</label>
              <input
                type="text"
                value={formData.receiptFooter}
                onChange={(e) => setFormData({ ...formData, receiptFooter: e.target.value })}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
              />
            </div>
          </div>
        </div>

        {/* Online Business Mode Configuration Card */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-indigo-600" />
              <span>Online Business Mode</span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                PRO & PREMIUM
              </span>
            </h3>

            {/* Toggle Switch */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-500">
                {formData.onlineBusiness?.enabled ? 'ENABLED' : 'DISABLED'}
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
            Enables full online commerce capabilities alongside your existing in-store POS. Includes order fulfillment pipelines, courier tracking, cash-on-delivery (COD) receivables, and delivery rate rules.
          </p>

          {formData.onlineBusiness?.enabled ? (
            <div className="space-y-4 pt-2">
              <div className="p-3.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-indigo-600" />
                  <div className="text-xs">
                    <span className="font-bold text-slate-900 dark:text-white">Online Business Layer Active: </span>
                    <span className="text-slate-600 dark:text-slate-300">
                      Normal business POS & inventory remain 100% active, with online sales synced seamlessly.
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('online-business')}
                  className="whitespace-nowrap inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors shadow-xs"
                >
                  <span>Open Hub</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Quick Delivery Rates Configuration in Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Inside City Delivery Fee ({formData.currency || '৳'})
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
                    Outside City Delivery Fee ({formData.currency || '৳'})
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
              <span>Online Business mode is currently OFF. The app operates in Normal Business POS Mode.</span>
              {!isEligible && (
                <button
                  type="button"
                  onClick={() => setShowUpgradeModal(true)}
                  className="inline-flex items-center gap-1.5 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  <Crown className="w-3.5 h-3.5 text-amber-500" />
                  <span>Upgrade to unlock</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Database Backup & Export Card */}
        <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4">
          <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Shield className="w-4 h-4 text-amber-600" />
            Database Backup & System Security
          </h3>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-bold text-xs text-slate-800 dark:text-slate-200">Export My Account Backup</p>
              <p className="text-[11px] text-slate-500">Download a JSON backup of your current account's data on this device only (with a manifest and version). Not encrypted — keep the file private.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportDatabase}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all"
              >
                <Download className="w-4 h-4" />
                <span>Download Backup</span>
              </button>
              <button
                type="button"
                onClick={() => importFileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-bold text-xs rounded-xl shadow-xs transition-all"
              >
                <Upload className="w-4 h-4" />
                <span>Restore Backup</span>
              </button>
              <input
                ref={importFileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                aria-label="Choose a YearInvo backup file to restore"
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
              <p className="font-bold text-xs text-slate-800 dark:text-slate-200">Reset System Metrics & Data to 00</p>
              <p className="text-[11px] text-slate-500">Reset all sales, expenses, and totals to 00 for a fresh start.</p>
            </div>

            <button
              type="button"
              onClick={() => {
                if (confirm('Are you sure you want to reset all metrics, sales, and totals to 00?')) {
                  resetAllDataToZero();
                }
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Reset All to 00</span>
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
            <span>{t('saveSettings')}</span>
          </button>
        </div>
      </form>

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
