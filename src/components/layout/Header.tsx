import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { Language, AppNotification } from '../../types';
import { MainWebsiteLogo } from '../common/MainWebsiteLogo';
import { getNotificationContent, ownerSectionForNotification } from '../../services/notificationService';
import { getUserDisplayName } from '../../utils/user';
import {
  Search,
  Bell,
  Sun,
  Moon,
  User,
  LogOut,
  CheckCircle2,
  Crown,
  Palette,
  Megaphone,
  ShoppingBag,
  Wallet,
  Users,
  BarChart3,
  Banknote,
  CalendarX,
  Truck,
  Store,
  Settings,
  SlidersHorizontal,
  MoreVertical,
  Monitor,
  X,
  ChevronRight,
  AlertTriangle,
  Clock,
  CreditCard,
  Package,
  PackageX,
  Download,
} from 'lucide-react';
import { SyncStatusIndicator } from '../common/SyncStatusIndicator';
import {
  deviceNotificationPermission,
  requestDeviceNotificationPermission,
  selectDeviceAlerts,
  loadSeenDeviceNotifIds,
  rememberDeviceNotifIds,
  showDeviceNotification,
  type DeviceNotifPermission,
} from '../../utils/deviceNotifications';

/**
 * Notification icon by source (Boss, 2026-12-27): a subscription notice
 * gets the subscription/premium icon, low stock the stock icon, a sale
 * the sale icon, and so on — never a generic AI icon. The known
 * `type` values win; manual/cloud notices with an unknown type are
 * inferred from entityType/linkTab/title/message (English + Bangla).
 */
function getNotificationVisual(
  n: AppNotification,
  title: string,
  message: string,
  language: string
): { iconElement: React.ReactNode; iconBg: string; priorityBadge: React.ReactNode } {
  const isBn = language === 'bn';
  const badge = (en: string, bn: string, cls: string) => (
    <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider shrink-0 ${cls}`}>
      {isBn ? bn : en}
    </span>
  );
  const critical = badge('Critical', 'জরুরি', 'bg-rose-500 text-white');
  const warning = badge('Warning', 'অ্যালার্ট', 'bg-amber-500 text-white');
  const dueBadge = badge('Due', 'বাকি', 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300');

  const rose = 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/60';
  const amber = 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/60';
  const orange = 'bg-orange-50 dark:bg-orange-950/60 border-orange-200 dark:border-orange-800/60';
  const emerald = 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/60';
  const indigo = 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800/60';
  const violet = 'bg-violet-50 dark:bg-violet-950/60 border-violet-200 dark:border-violet-800/60';
  const slate = 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10';
  const cls = 'w-4 h-4';

  switch (n.type) {
    case 'out_of_stock':
      return { iconElement: <PackageX className={`${cls} text-rose-600 dark:text-rose-400`} />, iconBg: rose, priorityBadge: critical };
    case 'low_stock':
      return { iconElement: <Package className={`${cls} text-amber-600 dark:text-amber-400`} />, iconBg: amber, priorityBadge: warning };
    case 'expired':
      return { iconElement: <CalendarX className={`${cls} text-rose-600 dark:text-rose-400`} />, iconBg: rose, priorityBadge: badge('Expired', 'মেয়াদ শেষ', 'bg-rose-500 text-white') };
    case 'expiring_soon':
      return { iconElement: <Clock className={`${cls} text-amber-600 dark:text-amber-400`} />, iconBg: amber, priorityBadge: warning };
    case 'overdue_due':
      return { iconElement: <Wallet className={`${cls} text-rose-600 dark:text-rose-400`} />, iconBg: rose, priorityBadge: badge('Overdue', 'জরুরি', 'bg-rose-500 text-white') };
    case 'pending_due':
    case 'due':
      return { iconElement: <Wallet className={`${cls} text-[#ff5c01]`} />, iconBg: orange, priorityBadge: dueBadge };
    case 'subscription':
      return { iconElement: <Crown className={`${cls} text-amber-600 dark:text-amber-400`} />, iconBg: amber, priorityBadge: null };
    case 'important_sale':
      return { iconElement: <ShoppingBag className={`${cls} text-emerald-600 dark:text-emerald-400`} />, iconBg: emerald, priorityBadge: null };
    case 'salary_paid':
      return { iconElement: <Banknote className={`${cls} text-emerald-600 dark:text-emerald-400`} />, iconBg: emerald, priorityBadge: null };
    case 'salary_due':
    case 'salary_pending':
      return { iconElement: <Banknote className={`${cls} text-amber-600 dark:text-amber-400`} />, iconBg: amber, priorityBadge: badge('Salary', 'বেতন', 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300') };
    case 'report':
      return { iconElement: <BarChart3 className={`${cls} text-indigo-600 dark:text-indigo-400`} />, iconBg: indigo, priorityBadge: null };
    case 'system':
      // Owner broadcasts are stored as type 'system' with a broadcast_ id.
      if (String(n.id || '').startsWith('broadcast_')) {
        return { iconElement: <Megaphone className={`${cls} text-violet-600 dark:text-violet-400`} />, iconBg: violet, priorityBadge: null };
      }
      break;
    default:
      break;
  }

  // Unknown/manual type: infer the source from its fields and text.
  const hay = `${n.id || ''} ${n.entityType || ''} ${n.linkTab || ''} ${title} ${message} ${n.title || ''} ${n.titleBn || ''} ${n.messageBn || ''}`.toLowerCase();
  const has = (...words: string[]) => words.some((w) => hay.includes(w));

  if (has('broadcast', 'announcement', 'ঘোষণা')) {
    return { iconElement: <Megaphone className={`${cls} text-violet-600 dark:text-violet-400`} />, iconBg: violet, priorityBadge: null };
  }
  if (has('subscription', 'premium', 'Subscription', 'প্রিমিয়াম')) {
    return { iconElement: <Crown className={`${cls} text-amber-600 dark:text-amber-400`} />, iconBg: amber, priorityBadge: null };
  }
  if (has('salary', 'payroll', 'বেতন')) {
    return { iconElement: <Banknote className={`${cls} text-amber-600 dark:text-amber-400`} />, iconBg: amber, priorityBadge: null };
  }
  if (has('team', 'invitation', 'staff', 'employee', 'টিম', 'এমপ্লয়ি')) {
    return { iconElement: <Users className={`${cls} text-indigo-600 dark:text-indigo-400`} />, iconBg: indigo, priorityBadge: null };
  }
  if (has('deliver', 'shipped', 'courier', 'ডেলিভারি')) {
    return { iconElement: <Truck className={`${cls} text-indigo-600 dark:text-indigo-400`} />, iconBg: indigo, priorityBadge: null };
  }
  if (has('order', 'sale', 'sold', 'অর্ডার', 'বিক্রি')) {
    return { iconElement: <ShoppingBag className={`${cls} text-emerald-600 dark:text-emerald-400`} />, iconBg: emerald, priorityBadge: null };
  }
  if (has('due', 'বাকি', 'বাকি')) {
    return { iconElement: <Wallet className={`${cls} text-[#ff5c01]`} />, iconBg: orange, priorityBadge: dueBadge };
  }
  if (has('payment', 'paid', 'transaction', 'পেমেন্ট')) {
    return { iconElement: <CreditCard className={`${cls} text-[#ff5c01]`} />, iconBg: orange, priorityBadge: null };
  }
  if (has('stock', 'inventory', 'product', 'স্টক', 'Products')) {
    return { iconElement: <Package className={`${cls} text-amber-600 dark:text-amber-400`} />, iconBg: amber, priorityBadge: null };
  }
  if (has('report', 'analytics', 'রিপোর্ট')) {
    return { iconElement: <BarChart3 className={`${cls} text-indigo-600 dark:text-indigo-400`} />, iconBg: indigo, priorityBadge: null };
  }
  if (has('approved', 'success', 'completed', 'সফল', 'অ্যাপ্রুভড')) {
    return { iconElement: <CheckCircle2 className={`${cls} text-emerald-600 dark:text-emerald-400`} />, iconBg: emerald, priorityBadge: null };
  }
  if (has('warning', 'alert', 'সতর্ক')) {
    return { iconElement: <AlertTriangle className={`${cls} text-amber-600 dark:text-amber-400`} />, iconBg: amber, priorityBadge: warning };
  }
  return { iconElement: <Bell className={`${cls} text-slate-500 dark:text-slate-400`} />, iconBg: slate, priorityBadge: null };
}

export const Header: React.FC<{ onToggleSidebar?: () => void }> = ({ onToggleSidebar }) => {
  const {
    user,
    settings,
    updateSettings,
    language,
    theme,
    setTheme,
    toggleTheme,
    notifications,
    markAllNotificationsRead,
    markNotificationRead,
    globalSearch,
    setGlobalSearch,
    logout,
    activeTab,
    setActiveTab,
    formatCurrency,
    t,
  } = useApp();

  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMobileAccountModal, setShowMobileAccountModal] = useState(false);
  const [showMobileThreeDotModal, setShowMobileThreeDotModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isBn = language === 'bn';
  const planLabel = (plan?: string) =>
    isBn && (!plan || plan === 'Free') ? 'ফ্রি' : plan || 'Free';
  const roleLabel = (role?: string) => {
    if (!isBn) return role || 'Owner';
    const roles: Record<string, string> = {
      Owner: 'মালিক', Manager: 'ম্যানেজার', Staff: 'স্টাফ',
      Accountant: 'অ্যাকাউন্ট্যান্ট', PlatformOwner: 'প্ল্যাটফর্ম মালিক',
    };
    return (role && roles[role]) || role || 'মালিক';
  };
  const unreadCount = notifications.filter((n) => !n.read).length;
  const [deviceNotifPermission, setDeviceNotifPermission] = useState<DeviceNotifPermission>(() => deviceNotificationPermission());
  const [installHint, setInstallHint] = useState<string | null>(null);

  // Real phone/browser notifications for new stock/expiry/due alerts.
  useEffect(() => {
    if (deviceNotifPermission !== 'granted') return;
    const alerts = selectDeviceAlerts(notifications, loadSeenDeviceNotifIds());
    if (!alerts.length) return;
    rememberDeviceNotifIds(alerts.map((n) => n.id));
    alerts.forEach((n) => {
      const content = getNotificationContent(n, language, (amt) => formatCurrency(amt));
      void showDeviceNotification(`YearInvo — ${content.title}`, content.message, n.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications, deviceNotifPermission]);

  const enableDeviceNotifications = async () => {
    const result = await requestDeviceNotificationPermission();
    setDeviceNotifPermission(result);
    if (result === 'granted') {
      // Mark current backlog seen so enabling does not buzz old alerts;
      // only alerts arriving from now on will notify.
      rememberDeviceNotifIds(notifications.map((n) => n.id));
      void showDeviceNotification(
        isBn ? 'YearInvo নোটিফিকেশন চালু হয়েছে' : 'YearInvo notifications are on',
        isBn ? 'স্টক কমলে, মেয়াদ শেষ হলে বা বাকি জমলে এখানে জানানো হবে।' : 'Low stock, expiry and due alerts will appear here.',
        'yearinvo-notifications-enabled',
      );
    }
  };

  const deviceNotifButton = deviceNotifPermission === 'default' ? (
    <button
      type="button"
      onClick={enableDeviceNotifications}
      className="mx-3 mt-2 mb-1 w-[calc(100%-1.5rem)] py-2.5 px-3 rounded-2xl bg-[#ff5c01] text-white font-bold text-xs hover:opacity-90 transition-opacity flex items-center justify-center gap-2 cursor-pointer"
    >
      <Bell className="w-4 h-4" />
      <span>{isBn ? 'ফোনে নোটিফিকেশন চালু করুন' : 'Turn on phone notifications'}</span>
    </button>
  ) : deviceNotifPermission === 'denied' ? (
    <p className="mx-3 mt-2 mb-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
      {isBn ? 'ফোনের নোটিফিকেশন বন্ধ আছে — ব্রাউজারের সেটিংস থেকে YearInvo-র নোটিফিকেশন পারমিশন দিন।' : 'Phone notifications are blocked — allow notifications for YearInvo in browser settings.'}
    </p>
  ) : null;

  // অ্যাপস ডাউনলোড করুন: real PWA install prompt when the browser
  // offers one; otherwise honest add-to-home-screen instructions.
  const downloadApp = async () => {
    const promptEvent = (window as any).__yearinvoInstallPrompt;
    if (promptEvent) {
      try {
        promptEvent.prompt();
        await promptEvent.userChoice.catch(() => null);
        (window as any).__yearinvoInstallPrompt = null;
        setShowMobileThreeDotModal(false);
        return;
      } catch { /* fall through to instructions */ }
    }
    const ua = navigator.userAgent || '';
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
    setInstallHint(
      standalone
        ? (isBn ? 'অ্যাপটি ইতিমধ্যে ইনস্টল করা আছে।' : 'The app is already installed.')
        : isIos
          ? (isBn ? 'Safari-র Share বাটনে চাপ দিয়ে “Add to Home Screen” বেছে নিন — YearInvo অ্যাপ হয়ে যাবে।' : 'Tap Share in Safari, then “Add to Home Screen” to install YearInvo.')
          : (isBn ? 'ব্রাউজারের থ্রি-ডট মেনু থেকে “Install app” / “Add to Home screen” বেছে নিন — YearInvo অ্যাপ হয়ে যাবে।' : 'Choose “Install app” / “Add to Home screen” from the browser menu to install YearInvo.'),
    );
  };
  const storeDisplayName = settings.brandName || user?.brandName || (isBn ? 'আমার দোকান' : 'My Store');
  const userDisplayName = getUserDisplayName(user);
  const userAvatar = user?.photoUrl || user?.avatarUrl || user?.profilePhotoUrl;

  const handleSetTheme = (selectedTheme: 'light' | 'dark' | 'system') => {
    if (selectedTheme === 'system') {
      const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (setTheme) {
        setTheme(systemPrefersDark ? 'dark' : 'light');
      } else {
        if ((systemPrefersDark && theme === 'light') || (!systemPrefersDark && theme === 'dark')) {
          toggleTheme();
        }
      }
    } else {
      if (setTheme) {
        setTheme(selectedTheme);
      } else {
        if ((selectedTheme === 'dark' && theme === 'light') || (selectedTheme === 'light' && theme === 'dark')) {
          toggleTheme();
        }
      }
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          updateSettings({ logoUrl: reader.result });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 shrink-0 border-b border-[#d9d4c7] dark:border-white/10 flex items-center justify-between px-3 sm:px-6 lg:px-8 bg-[#e9e7e0]/95 dark:bg-[#0a0e1a]/95 backdrop-blur-xl transition-colors select-none text-slate-900 dark:text-white shadow-[0_8px_30px_rgba(16,28,54,0.08)] dark:shadow-black/10">
      {/* Hidden File Input for Logo Upload */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleLogoUpload}
        className="hidden"
      />

      {/* Left Side: Store Logo, Store Name & Permanent Platform Branding */}
      <div className="flex items-center gap-2 min-w-0 shrink">
        <div
          className="flex items-center gap-2 select-none cursor-pointer group min-w-0"
          onClick={() => setActiveTab('dashboard')}
          aria-label={isBn ? 'ড্যাশবোর্ডে যান' : 'Go to Dashboard'} title={isBn ? 'ড্যাশবোর্ডে যান' : 'Go to Dashboard'}
        >
          {/* Main Store Logo Badge */}
          <div className="relative p-1 bg-[#0f172a] rounded-2xl border border-slate-900/10 dark:border-white/15 shadow-md shadow-slate-900/15 flex items-center justify-center shadow-xs group-hover:border-[#ff5c01] transition-colors shrink-0">
            <MainWebsiteLogo
              size={28}
              customUrl={settings.logoUrl}
              siteName={storeDisplayName}
            />
          </div>

          <div className="flex flex-col justify-center min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="font-black text-slate-900 dark:text-white text-xs sm:text-base leading-tight group-hover:text-[#ff5c01] transition-colors truncate max-w-[100px] xs:max-w-[150px] sm:max-w-xs">
                {storeDisplayName}
              </h1>
              <span className="hidden sm:inline-block text-[9px] font-extrabold px-1.5 py-0.5 rounded-md bg-[#ff5c01]/10 text-[#ff5c01] border border-[#ff5c01]/20 uppercase shrink-0">
                {planLabel(user?.subscriptionPlan)}
              </span>
            </div>
            {/* Permanent Platform Branding */}
            <span className="text-[9px] font-semibold text-slate-500 dark:text-slate-400 leading-none truncate mt-0.5">
              {isBn ? 'ম্যানেজমেন্টয়' : 'Powered by'} <span className="font-bold text-[#ff5c01]">YearInvo</span>
            </span>
          </div>
        </div>

        {/* Real-time Sync Status Indicator */}
        <div className="ml-1 sm:ml-2">
          <SyncStatusIndicator variant="header" />
        </div>
      </div>

      {/* Global Search Bar - Desktop Only */}
      {['products', 'categories', 'stock'].includes(activeTab) ? (
        <div className="flex-1 max-w-xs sm:max-w-md mx-4 hidden sm:block">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="bg-[#fbf9f4] dark:bg-[#121829] border border-[#d9d4c7] dark:border-white/15 rounded-xl pl-10 pr-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 w-full focus:outline-hidden focus:border-[#ff5c01] transition-colors"
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 hidden sm:block" />
      )}

      {/* ========================================================================= */}
      {/* DESKTOP / TABLET RIGHT SIDE ACTION CONTROLS (sm:flex)                     */}
      {/* ========================================================================= */}
      <div className="hidden sm:flex items-center gap-1 sm:gap-2 shrink-0">
        {/* Language & currency live in Settings only (Boss 2026-12-31) */}
        {/* Theme Toggle Button */}
        <button
          onClick={toggleTheme}
          className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          aria-label={theme === 'light' ? t('darkMode') : t('lightMode')} title={theme === 'light' ? t('darkMode') : t('lightMode')}
        >
          {theme === 'light' ? <Moon className="w-5 h-5 text-slate-700 dark:text-slate-200" /> : <Sun className="w-5 h-5 text-amber-400" />}
        </button>

        {/* Desktop Notifications Dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowUserMenu(false);
            }}
            className="relative p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            aria-label={t('notifications') || 'Notifications'} title={t('notifications') || 'Notifications'}
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[10px] font-black rounded-full border-2 border-white dark:border-[#0a0e1a] flex items-center justify-center animate-in zoom-in-50">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-[#0c101c] rounded-2xl shadow-2xl border border-slate-200 dark:border-white/15 py-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-2">
                  <div className="p-1 bg-[#ff5c01]/15 rounded-lg text-[#ff5c01]">
                    <Bell className="w-4 h-4" />
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">
                    {t('notifications')}
                  </h3>
                  {unreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white">
                      {unreadCount} {t('unread') || 'unread'}
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllNotificationsRead}
                    className="text-xs text-[#ff5c01] font-bold hover:underline cursor-pointer"
                  >
                    {t('markAllRead')}
                  </button>
                )}
              </div>

              {deviceNotifButton}
              <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/10 custom-scrollbar">
                {notifications.length === 0 ? (
                  <div className="px-4 py-10 text-center flex flex-col items-center justify-center">
                    <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-400 mb-2">
                      <Bell className="w-5 h-5 opacity-40" />
                    </div>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {t('noNotifications')}
                    </p>
                  </div>
                ) : (
                  notifications.map((n) => {
                    const content = getNotificationContent(n, language, (amt) => formatCurrency(amt));
                    const { iconElement, iconBg, priorityBadge } = getNotificationVisual(n, content.title, content.message, language);

                    return (
                      <div
                        key={n.id}
                        onClick={() => {
                          markNotificationRead(n.id);
                          const ownerSection = ownerSectionForNotification(n);
                          if (ownerSection) {
                            try { sessionStorage.setItem('yearinvo_owner_section', ownerSection); } catch {}
                            window.dispatchEvent(new CustomEvent('yearinvo-owner-section', { detail: ownerSection }));
                          }
                          if (n.linkTab) setActiveTab(n.linkTab);
                          setShowNotifications(false);
                        }}
                        className={`p-3.5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer transition-all flex items-start gap-3 relative group ${
                          !n.read ? 'bg-[#ff5c01]/10' : 'opacity-85'
                        }`}
                      >
                        <div className={`p-2 rounded-xl shrink-0 mt-0.5 border ${iconBg}`}>
                          {iconElement}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {content.title}
                            </p>
                            <div className="flex items-center gap-1.5">
                              {priorityBadge}
                              {!n.read && (
                                <span className="w-2 h-2 rounded-full bg-[#ff5c01] shrink-0" aria-label={isBn ? 'অপঠিত' : 'Unread'} title={isBn ? 'অপঠিত' : 'Unread'} />
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                            {content.message}
                          </p>
                          <div className="flex items-center justify-between mt-2 pt-1 border-t border-slate-100 dark:border-white/10">
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                              {n.date}
                            </span>
                            {n.linkTab && (
                              <span className="text-[10px] text-[#ff5c01] font-bold group-hover:underline flex items-center gap-0.5">
                                {language === 'bn' ? 'দেখুন' : 'View'}
                                <ChevronRight className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Desktop Profile / Account Icon */}
        <div className="relative ml-1 pl-3 border-l border-slate-200 dark:border-white/10">
          <button
            onClick={() => {
              setShowNotifications(false);
              setShowUserMenu(!showUserMenu);
            }}
            className="flex items-center gap-2.5 text-left hover:opacity-90 transition-opacity cursor-pointer p-0.5 group"
            aria-label={isBn ? 'Profile & Settings' : 'Profile & Settings'} title={isBn ? 'Profile & Settings' : 'Profile & Settings'}
          >
            <div className="text-right hidden md:block">
              <p className="text-xs font-semibold leading-tight text-slate-900 dark:text-white group-hover:text-[#ff5c01] transition-colors">{userDisplayName}</p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest font-semibold">{roleLabel(user?.role)}</p>
            </div>
            {userAvatar ? (
              <img
                src={userAvatar}
                alt={userDisplayName}
                className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-white/20 shadow-sm shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#ff5c01] to-amber-500 text-white border border-slate-200 dark:border-white/20 flex items-center justify-center font-bold text-sm shadow-sm shrink-0">
                <User className="w-4.5 h-4.5 text-white" />
              </div>
            )}
          </button>

          {/* Desktop User Menu Dropdown */}
          {showUserMenu && (
            <div className="absolute right-0 mt-2 w-[270px] bg-white/95 dark:bg-[#0c101c]/95 backdrop-blur-2xl rounded-2xl shadow-2xl border border-slate-200 dark:border-white/15 py-2 z-50 animate-in fade-in zoom-in-95 duration-150">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-white/10">
                <div className="flex items-center gap-2.5">
                  {userAvatar ? (
                    <img src={userAvatar} alt={userDisplayName} className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-white/20" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{userDisplayName}</p>
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-400 font-bold border border-amber-500/20 uppercase shrink-0">
                        {planLabel(user?.subscriptionPlan)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
                  </div>
                </div>
                {storeDisplayName && (
                  <p className="text-[10px] font-extrabold text-[#ff5c01] mt-1.5 truncate uppercase">
                    {isBn ? 'দোকান:' : 'Store:'} {storeDisplayName}
                  </p>
                )}
              </div>

              {/* 1. Profile */}
              <button
                onClick={() => {
                  setActiveTab('profile');
                  setShowUserMenu(false);
                }}
                className="w-full text-left px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 group transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-[#ff5c01]/15 text-[#ff5c01] flex items-center justify-center shrink-0">
                  <User className="w-3.5 h-3.5" />
                </div>
                <span className="flex-1">{t('profile') || 'Profile'}</span>
              </button>

              {/* 2. Store Branding */}
              <button
                onClick={() => {
                  setActiveTab('branding');
                  setShowUserMenu(false);
                }}
                className="w-full text-left px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 group transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-[#ff5c01]/15 text-[#ff5c01] flex items-center justify-center shrink-0">
                  <Store className="w-3.5 h-3.5" />
                </div>
                <span className="flex-1">{t('storeBranding') || 'Store Branding'}</span>
              </button>

              {/* 3. Settings */}
              <button
                onClick={() => {
                  setActiveTab('settings');
                  setShowUserMenu(false);
                }}
                className="w-full text-left px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 group transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-[#ff5c01]/15 text-[#ff5c01] flex items-center justify-center shrink-0">
                  <Settings className="w-3.5 h-3.5" />
                </div>
                <span className="flex-1">{t('settings') || 'Settings'}</span>
              </button>

              {/* 4. Customize Dashboard */}
              <button
                onClick={() => {
                  setActiveTab('customize-dashboard');
                  setShowUserMenu(false);
                }}
                className="w-full text-left px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2.5 group transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-[#ff5c01]/15 text-[#ff5c01] flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </div>
                <span className="flex-1">{t('customizeDashboard') || 'Customize Dashboard'}</span>
              </button>

              {/* 5. Logout */}
              <div className="border-t border-slate-100 dark:border-white/10 mt-1 pt-1">
                <button
                  onClick={() => {
                    logout();
                    setShowUserMenu(false);
                  }}
                  className="w-full text-left px-4 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <LogOut className="w-3.5 h-3.5" />
                  </div>
                  <span>{t('logout') || 'Logout'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MOBILE RIGHT SIDE ACTION CONTROLS (sm:hidden)                             */}
      {/* Contains ONLY: 1. Notification Icon, 2. Account Icon, 3. Three-Dot Icon   */}
      {/* ========================================================================= */}
      <div className="flex sm:hidden items-center gap-1 shrink-0">
        {/* 1. Notification Icon */}
        <button
          onClick={() => {
            setShowNotifications(!showNotifications);
            setShowMobileAccountModal(false);
            setShowMobileThreeDotModal(false);
          }}
          className="relative p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 active:scale-95 cursor-pointer shrink-0"
          aria-label={t('notifications') || 'Notifications'} title={t('notifications') || 'Notifications'}
        >
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[10px] font-black rounded-full border-2 border-white dark:border-[#0a0e1a] flex items-center justify-center animate-in zoom-in-50">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {/* 2. Account / Profile Icon */}
        <button
          onClick={() => {
            setShowMobileAccountModal(true);
            setShowNotifications(false);
            setShowMobileThreeDotModal(false);
          }}
          className="p-1 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors rounded-xl active:scale-95 cursor-pointer shrink-0"
          aria-label={isBn ? 'Account Profile' : 'Account Profile'} title={isBn ? 'Account Profile' : 'Account Profile'}
        >
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#ff5c01] to-amber-500 text-white border border-slate-200 dark:border-white/20 flex items-center justify-center shadow-xs shrink-0">
            <User className="w-4 h-4 text-white" />
          </div>
        </button>

        {/* 3. Three-Dot Menu Icon */}
        <button
          onClick={() => {
            setShowMobileThreeDotModal(true);
            setShowNotifications(false);
            setShowMobileAccountModal(false);
          }}
          className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 active:scale-95 cursor-pointer shrink-0"
          aria-label={isBn ? 'Settings & Preferences' : 'Settings & Preferences'} title={isBn ? 'Settings & Preferences' : 'Settings & Preferences'}
        >
          <MoreVertical className="w-5 h-5" />
        </button>
      </div>

      {/* ========================================================================= */}
      {/* MOBILE PORTAL OVERLAYS                                                    */}
      {/* ========================================================================= */}

      {/* MOBILE NOTIFICATION OVERLAY PORTAL */}
      {showNotifications && createPortal(
        <div className="fixed inset-0 z-[9999] sm:hidden flex flex-col justify-start pt-16 px-3">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-2xs transition-opacity"
            onClick={() => setShowNotifications(false)}
          />

          {/* Notification Overlay Card */}
          <div className="relative z-10 w-full max-w-md mx-auto bg-white dark:bg-[#0c0c0e] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 py-2 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <div className="p-1 bg-[#ff5c01]/10 rounded-lg text-[#ff5c01]">
                  <Bell className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                  {t('notifications')}
                </h3>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white">
                    {unreadCount} {t('unread') || 'unread'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    onClick={markAllNotificationsRead}
                    className="text-xs text-[#ff5c01] font-bold hover:underline cursor-pointer"
                  >
                    {t('markAllRead')}
                  </button>
                )}
                <button aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                  type="button"
                  onClick={() => setShowNotifications(false)}
                  className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {deviceNotifButton}
            <div className="max-h-[65vh] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 custom-scrollbar">
              {notifications.length === 0 ? (
                <div className="px-4 py-10 text-center flex flex-col items-center justify-center">
                  <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-400 mb-2">
                    <Bell className="w-5 h-5 opacity-40" />
                  </div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {t('noNotifications')}
                  </p>
                </div>
              ) : (
                notifications.map((n) => {
                  const content = getNotificationContent(n, language, (amt) => formatCurrency(amt));
                  const { iconElement, iconBg, priorityBadge } = getNotificationVisual(n, content.title, content.message, language);

                  return (
                    <div
                      key={n.id}
                      onClick={() => {
                        markNotificationRead(n.id);
                        const ownerSection = ownerSectionForNotification(n);
                        if (ownerSection) {
                          try { sessionStorage.setItem('yearinvo_owner_section', ownerSection); } catch {}
                          window.dispatchEvent(new CustomEvent('yearinvo-owner-section', { detail: ownerSection }));
                        }
                        if (n.linkTab) setActiveTab(n.linkTab);
                        setShowNotifications(false);
                      }}
                      className={`p-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-all flex items-start gap-3 relative group ${
                        !n.read ? 'bg-[#ff5c01]/5 dark:bg-[#ff5c01]/10' : 'opacity-85'
                      }`}
                    >
                      <div className={`p-2 rounded-xl shrink-0 mt-0.5 border ${iconBg}`}>
                        {iconElement}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {content.title}
                          </p>
                          <div className="flex items-center gap-1.5">
                            {priorityBadge}
                            {!n.read && (
                              <span className="w-2 h-2 rounded-full bg-[#ff5c01] shrink-0" aria-label={isBn ? 'অপঠিত' : 'Unread'} title={isBn ? 'অপঠিত' : 'Unread'} />
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                          {content.message}
                        </p>
                        <div className="flex items-center justify-between mt-2 pt-1 border-t border-slate-100 dark:border-slate-800/60">
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                            {n.date}
                          </span>
                          {n.linkTab && (
                            <span className="text-[10px] text-[#ff5c01] font-bold group-hover:underline flex items-center gap-0.5">
                              {language === 'bn' ? 'দেখুন' : 'View'}
                              <ChevronRight className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MOBILE ACCOUNT OVERLAY PORTAL */}
      {showMobileAccountModal && createPortal(
        <div className="fixed inset-0 z-[9999] sm:hidden flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity duration-200"
            onClick={() => setShowMobileAccountModal(false)}
          />

          {/* Account Drawer Panel */}
          <div className="relative z-10 w-[310px] max-w-[85vw] h-full bg-white/95 dark:bg-[#0f172a]/95 backdrop-blur-2xl border-l border-slate-200/80 dark:border-white/10 shadow-2xl flex flex-col p-4 space-y-4 overflow-y-auto animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4 text-[#ff5c01]" />
                <span>{isBn ? 'Account Profile' : 'Account Profile'}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowMobileAccountModal(false)}
                className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                aria-label={isBn ? 'অ্যাকাউন্ট মেনু বন্ধ করুন' : 'Close Account Menu'} title={isBn ? 'অ্যাকাউন্ট মেনু বন্ধ করুন' : 'Close Account Menu'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Profile Avatar & Details */}
            <div className="p-3.5 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 text-white border border-slate-800 flex items-center gap-3 shadow-md">
              {userAvatar ? (
                <img
                  src={userAvatar}
                  alt={userDisplayName}
                  className="w-11 h-11 rounded-2xl object-cover shadow-lg shrink-0 border border-slate-200 dark:border-white/20"
                />
              ) : (
                <div className="w-11 h-11 rounded-2xl bg-[#ff5c01] text-white flex items-center justify-center shadow-lg shrink-0 border border-slate-200 dark:border-white/20">
                  <User className="w-5 h-5 text-white" />
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-extrabold text-xs sm:text-sm text-white truncate">
                    {userDisplayName}
                  </h3>
                  <span className="text-[8px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-extrabold border border-amber-500/30 uppercase shrink-0">
                    {planLabel(user?.subscriptionPlan)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{user?.email || ''}</p>
                {storeDisplayName && (
                  <p className="text-[10px] font-bold text-[#ff5c01] uppercase tracking-wide truncate">
                    {isBn ? 'দোকান:' : 'Store:'} {storeDisplayName}
                  </p>
                )}
              </div>
            </div>

            {/* Menu Links */}
            <div className="space-y-1.5 flex-1">
              {/* 1. Profile */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('profile');
                  setShowMobileAccountModal(false);
                }}
                className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 hover:border-[#ff5c01]/50 text-slate-800 dark:text-slate-200 font-bold text-xs transition-all active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#ff5c01]/10 text-[#ff5c01] flex items-center justify-center shrink-0">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="text-left truncate">
                    <span className="block font-bold text-slate-900 dark:text-white text-xs truncate">{t('profile') || 'Profile'}</span>
                    <span className="block text-[9px] text-slate-500 dark:text-slate-400 font-normal truncate">{isBn ? 'পার্সোনাল তথ্য দেখুন ও বদলান' : 'View and edit personal info'}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {/* 2. Store Branding */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('branding');
                  setShowMobileAccountModal(false);
                }}
                className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 hover:border-[#ff5c01]/50 text-slate-800 dark:text-slate-200 font-bold text-xs transition-all active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#ff5c01]/10 text-[#ff5c01] flex items-center justify-center shrink-0">
                    <Store className="w-4 h-4" />
                  </div>
                  <div className="text-left truncate">
                    <span className="block font-bold text-slate-900 dark:text-white text-xs truncate">{t('storeBranding') || 'Store Branding'}</span>
                    <span className="block text-[9px] text-slate-500 dark:text-slate-400 font-normal truncate">{isBn ? 'লোগো ও দোকানের তথ্য সাজান' : 'Customize logo & store details'}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {/* 3. Settings */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('settings');
                  setShowMobileAccountModal(false);
                }}
                className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 hover:border-[#ff5c01]/50 text-slate-800 dark:text-slate-200 font-bold text-xs transition-all active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#ff5c01]/10 text-[#ff5c01] flex items-center justify-center shrink-0">
                    <Settings className="w-4 h-4" />
                  </div>
                  <div className="text-left truncate">
                    <span className="block font-bold text-slate-900 dark:text-white text-xs truncate">{t('settings') || 'Settings'}</span>
                    <span className="block text-[9px] text-slate-500 dark:text-slate-400 font-normal truncate">{isBn ? 'পছন্দ, ইনভয়েস ও করের নিয়ম' : 'Preferences, invoice & tax rules'}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {/* 4. Customize Dashboard */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('customize-dashboard');
                  setShowMobileAccountModal(false);
                }}
                className="w-full flex items-center justify-between p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 hover:border-[#ff5c01]/50 text-slate-800 dark:text-slate-200 font-bold text-xs transition-all active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#ff5c01]/10 text-[#ff5c01] flex items-center justify-center shrink-0">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div className="text-left truncate">
                    <span className="block font-bold text-slate-900 dark:text-white text-xs truncate">{t('customizeDashboard') || 'Customize Dashboard'}</span>
                    <span className="block text-[9px] text-slate-500 dark:text-slate-400 font-normal truncate">{isBn ? 'ড্যাশবোর্ডের মডিউল চালু বা বন্ধ করুন' : 'Toggle dashboard modules'}</span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </div>

            {/* Logout Button */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 mt-auto">
              <button
                type="button"
                onClick={() => {
                  setShowMobileAccountModal(false);
                  logout();
                }}
                className="w-full py-2.5 px-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 font-bold text-xs hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
              >
                <LogOut className="w-4 h-4" />
                <span>{t('logout') || 'Logout Account'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MOBILE THREE-DOT MENU OVERLAY PORTAL (Language, Currency, Appearance) */}
      {showMobileThreeDotModal && createPortal(
        <div className="fixed inset-0 z-[9999] sm:hidden flex justify-end">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity duration-200"
            onClick={() => setShowMobileThreeDotModal(false)}
          />

          {/* Three-Dot Menu Drawer Panel */}
          <div className="relative z-10 w-[310px] max-w-[85vw] h-full bg-white dark:bg-[#0c0c0e] border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col p-4 space-y-4 overflow-y-auto animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <MoreVertical className="w-4 h-4 text-[#ff5c01]" />
                <span>{isBn ? 'Settings & Preferences' : 'Settings & Preferences'}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowMobileThreeDotModal(false)}
                className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                aria-label={isBn ? 'মেনু বন্ধ করুন' : 'Close Menu'} title={isBn ? 'মেনু বন্ধ করুন' : 'Close Menu'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Language & currency: Settings only (Boss 2026-12-31) */}
            {/* Appearance Selection */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-2">
                <Palette className="w-3.5 h-3.5 text-[#ff5c01]" />
                <span>{isBn ? 'থিম' : 'Appearance'}</span>
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSetTheme('light')}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border transition-all cursor-pointer ${
                    theme === 'light'
                      ? 'bg-[#ff5c01] text-white border-[#ff5c01] shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 shrink-0" />
                  <span>{isBn ? 'লাইট' : 'Light'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSetTheme('dark')}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border transition-all cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-[#ff5c01] text-white border-[#ff5c01] shadow-2xs'
                      : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 shrink-0" />
                  <span>{isBn ? 'ডার্ক' : 'Dark'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSetTheme('system')}
                  className="py-2 px-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 border transition-all bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 cursor-pointer"
                >
                  <Monitor className="w-3.5 h-3.5 shrink-0" />
                  <span>{isBn ? 'সিস্টেম' : 'System'}</span>
                </button>
              </div>
            </div>

            {/* 4. Download app — always at the very bottom (Boss) */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 mt-auto">
              <button
                type="button"
                onClick={downloadApp}
                className="w-full py-3 px-3 rounded-2xl bg-[#ff5c01] text-white font-bold text-sm hover:opacity-90 transition-opacity flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
              >
                <Download className="w-4.5 h-4.5" />
                <span>{isBn ? 'অ্যাপস ডাউনলোড করুন' : 'Download the app'}</span>
              </button>
              {installHint && (
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{installHint}</p>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </header>
  );
};


