import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { OnlineDashboardView } from './OnlineDashboardView';
import { OnlineOrdersView } from './OnlineOrdersView';
import { OnlineOrderStatusView } from './OnlineOrderStatusView';
import { OnlineProductsView } from './OnlineProductsView';
import { OnlineCustomersView } from './OnlineCustomersView';
import { DeliverySettingsView } from './DeliverySettingsView';
import { CodManagementView } from './CodManagementView';
import { OnlineReportsView } from './OnlineReportsView';
import { OnlineUpgradeModal } from './OnlineUpgradeModal';
import { isOnlineBusinessEligible } from '../../types';
import {
  ShoppingBag,
  LayoutDashboard,
  Truck,
  Users,
  DollarSign,
  BarChart3,
  Settings,
  Package,
} from 'lucide-react';

interface OnlineBusinessModuleProps {
  initialSubTab?: string;
  initialTab?: string;
}

const normalizeSubTab = (tabName?: string): string => {
  if (!tabName) return 'dashboard';
  const clean = tabName.toLowerCase().replace(/[-_]/g, '');
  if (clean.includes('status')) return 'status';
  if (clean.includes('order')) return 'orders';
  if (clean.includes('product')) return 'products';
  if (clean.includes('customer')) return 'customers';
  if (clean.includes('delivery') || clean.includes('rate') || clean.includes('review')) return 'delivery';
  if (clean.includes('cod')) return 'cod';
  if (clean.includes('report')) return 'reports';
  return 'dashboard';
};

export const OnlineBusinessModule: React.FC<OnlineBusinessModuleProps> = ({
  initialSubTab,
  initialTab,
}) => {
  const { t, activeTab, setActiveTab, user, settings, language, toggleOnlineBusinessMode } = useApp();
  const isBn = language === 'bn';
  const [enabling, setEnabling] = useState(false);
  const [enableError, setEnableError] = useState<string | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<string>(() =>
    normalizeSubTab(initialTab || initialSubTab || activeTab)
  );

  // Synchronize active sub-tab when user navigates via Sidebar, MobileNav, or direct tab trigger
  useEffect(() => {
    const target = initialTab || initialSubTab || activeTab;
    if (target) {
      const normalized = normalizeSubTab(target);
      setActiveSubTab(normalized);
    }
  }, [initialTab, initialSubTab, activeTab]);

  const handleSubTabChange = (tabId: string) => {
    setActiveSubTab(tabId);
    // Keep sidebar and active tab in sync
    const correspondingGlobalTab = `online-${tabId === 'orders' ? 'orders' : tabId === 'status' ? 'status' : tabId === 'customers' ? 'customers' : tabId === 'delivery' ? 'delivery' : tabId === 'cod' ? 'cod' : tabId === 'reports' ? 'reports' : tabId === 'products' ? 'products' : 'dashboard'}`;
    if (activeTab !== correspondingGlobalTab) {
      setActiveTab(correspondingGlobalTab);
    }
  };

  // Honest plan gate + discovery page: Online Business (অনলাইন বিজনেস)
  // is visible to everyone; this page explains the service and lets
  // eligible stores switch it on right here. Module views never render
  // unless the plan is eligible AND the mode is enabled.
  const eligibility = isOnlineBusinessEligible(user || null);
  if (!eligibility.eligible || !settings.onlineBusiness?.enabled) {
    const expired = eligibility.reason === 'expired';
    const handleEnable = async () => {
      if (!eligibility.eligible) {
        setShowUpgradeModal(true);
        return;
      }
      setEnabling(true);
      setEnableError(null);
      const result = await toggleOnlineBusinessMode(true);
      setEnabling(false);
      if (!result.success) {
        if (result.reason === 'free' || result.reason === 'expired') {
          setShowUpgradeModal(true);
        } else {
          setEnableError(isBn ? 'চালু করা যায়নি। আবার চেষ্টা করুন।' : (result.error || 'Could not enable. Please try again.'));
        }
      }
    };
    const features = isBn
      ? ['অনলাইন অর্ডার নেওয়া ও ম্যানেজ করা', 'পার্সেল / কুরিয়ার ডেলিভারি ট্র্যাকিং', 'ক্যাশ অন ডেলিভারি (COD) হিসাব', 'ডেলিভারি চার্জ ও অনলাইন কাস্টমার ম্যানেজমেন্ট']
      : ['Take and manage online orders', 'Parcel / courier delivery tracking', 'Cash on Delivery (COD) receivables', 'Delivery charges and online customer management'];
    return (
      <div className="max-w-xl mx-auto text-center space-y-4 py-12 px-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
        <ShoppingBag className="w-10 h-10 mx-auto text-indigo-600 dark:text-indigo-400" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          {isBn ? 'অনলাইন বিজনেস' : 'Online Business'}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {expired
            ? (isBn ? 'আপনার সাবস্ক্রিপশনের মেয়াদ শেষ, তাই অনলাইন বিজনেস বন্ধ আছে। রিনিউ করলেই আবার চালু হবে, আগের অর্ডার ও ডাটা মুছে যায়নি।' : 'Your subscription has expired, so Online Business is locked until you renew. Your existing orders and data are not deleted.')
            : !eligibility.eligible
            ? (isBn ? `যাদের অনলাইনে দোকান আছে, তাদের জন্য এই সেবা। এটি প্রো / প্রিমিয়াম প্ল্যানে পাওয়া যায় (আপনার বর্তমান প্ল্যান: ${({ Pro: 'প্রো', Premium: 'প্রিমিয়াম', Free: 'ফ্রি', Lifetime: 'লাইফটাইম' } as Record<string,string>)[user?.subscriptionPlan || 'Free'] || user?.subscriptionPlan})।` : `For shops that sell online. This service is included in Pro / Premium plans (your current plan: ${user?.subscriptionPlan || 'Free'}).`)
            : (isBn ? 'যাদের অনলাইনে দোকান আছে, তাদের জন্য এই সেবা। আপনার প্ল্যানে এটি আছে, শুধু চালু করলেই অনলাইন অর্ডার, ডেলিভারি ও COD সুবিধা খুলে যাবে।' : 'For shops that sell online. Your plan includes it — switch it on to open online orders, delivery and COD tools.')}
        </p>
        <ul className="text-left text-sm text-slate-600 dark:text-slate-300 space-y-1.5 max-w-sm mx-auto">
          {features.map((f) => (
            <li key={f} className="flex items-start gap-2">
              <span className="text-indigo-500 font-bold">✓</span>
              <span>{f}</span>
            </li>
          ))}
        </ul>
        {enableError && (
          <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{enableError}</p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={enabling}
            onClick={handleEnable}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
          >
            {enabling
              ? (isBn ? 'চালু হচ্ছে…' : 'Enabling…')
              : expired
              ? (isBn ? 'সাবস্ক্রিপশন রিনিউ করুন' : 'Renew Subscription')
              : !eligibility.eligible
              ? (isBn ? 'প্রো / প্রিমিয়ামে আপগ্রেড করুন' : 'Upgrade to Pro / Premium')
              : (isBn ? 'অনলাইন বিজনেস চালু করুন' : 'Enable Online Business')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="px-5 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
          >
            {isBn ? 'সেটিংসে যান' : 'Open Settings'}
          </button>
        </div>
        <OnlineUpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
          reason={eligibility.reason || 'free'}
        />
      </div>
    );
  }

  const navItems = [
    { id: 'dashboard', label: t('onlineDashboard') || 'Online Dashboard', icon: LayoutDashboard },
    { id: 'orders', label: t('onlineOrders') || 'Online Orders', icon: ShoppingBag },
    { id: 'products', label: t('onlineProducts') || (isBn ? 'অনলাইন প্রোডাক্ট' : 'Online Products'), icon: Package },
    { id: 'status', label: t('orderStatus') || 'Order Status', icon: Truck },
    { id: 'customers', label: t('onlineCustomers') || 'Online Customers', icon: Users },
    { id: 'delivery', label: t('deliveryAndRates') || 'Delivery & Rates', icon: Settings },
    { id: 'cod', label: isBn ? 'COD ম্যানেজমেন্ট' : (t('codManagement') || 'COD Management'), icon: DollarSign },
    { id: 'reports', label: t('onlineReports') || 'Online Reports', icon: BarChart3 },
  ];

  return (
    <div className="space-y-6">
      {/* Sub-Navigation Tabs Bar */}
      <div className="flex items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-2xl overflow-x-auto scrollbar-none border border-slate-200/60 dark:border-slate-800">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSubTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleSubTabChange(item.id)}
              className={`whitespace-nowrap inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                isActive
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm border border-slate-200/60 dark:border-slate-800'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-white/50 dark:hover:bg-slate-700/50'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Sub-View Content */}
      <div>
        {activeSubTab === 'dashboard' && (
          <OnlineDashboardView onNavigateToTab={(tab) => handleSubTabChange(tab)} />
        )}
        {activeSubTab === 'orders' && (
          <OnlineOrdersView onNavigateToTab={(tab) => handleSubTabChange(tab)} />
        )}
        {activeSubTab === 'products' && <OnlineProductsView />}
        {activeSubTab === 'status' && <OnlineOrderStatusView />}
        {activeSubTab === 'customers' && <OnlineCustomersView />}
        {activeSubTab === 'delivery' && <DeliverySettingsView />}
        {activeSubTab === 'cod' && <CodManagementView />}
        {activeSubTab === 'reports' && <OnlineReportsView />}
      </div>
    </div>
  );
};

