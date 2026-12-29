import React from 'react';
import { useApp } from '../../context/AppContext';
import { Settings, Store, User, SlidersHorizontal } from 'lucide-react';

/**
 * Shared quick-navigation tabs for the Settings family of pages
 * (Store Settings / User Profile / Store Branding / Customize
 * Dashboard). Every page in the family shows the same tabs with
 * itself highlighted, so moving between Settings and Store
 * Branding is one tap — no dead ends, no need to go "back".
 */
export const SettingsQuickNav: React.FC<{
  active: 'settings' | 'profile' | 'branding' | 'customize-dashboard';
}> = ({ active }) => {
  const { t, setActiveTab, language } = useApp();
  const isBn = language === 'bn';
  const tr = (key: string, bn: string, en: string) => {
    const v = t(key);
    return v && v !== key ? v : isBn ? bn : en;
  };

  const tabs = [
    { id: 'settings', label: tr('settings', 'স্টোর সেটিংস', 'Store Settings'), icon: Settings },
    { id: 'profile', label: tr('profile', 'ব্যবহারকারীর প্রোফাইল', 'User Profile'), icon: User },
    { id: 'branding', label: tr('storeBranding', 'স্টোর ব্র্যান্ডিং', 'Store Branding'), icon: Store },
    { id: 'customize-dashboard', label: tr('customizeDashboard', 'ড্যাশবোর্ড কাস্টমাইজ করুন', 'Customize Dashboard'), icon: SlidersHorizontal },
  ] as const;

  return (
    <div className="flex flex-wrap items-center gap-2 p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-700/60">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-current={isActive ? 'page' : undefined}
            onClick={() => setActiveTab(tab.id)}
            className={
              isActive
                ? 'flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 text-[#ff5c01] font-bold text-xs shadow-xs cursor-pointer'
                : 'flex items-center gap-2 px-3.5 py-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium text-xs hover:bg-white/60 dark:hover:bg-slate-900/60 transition-all cursor-pointer'
            }
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
};
