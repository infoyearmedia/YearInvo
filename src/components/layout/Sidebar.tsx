import React, { useRef, useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { getEffectivePermissions, isPlatformOwnerUser } from '../common/permissions';
import { MainWebsiteLogo } from '../common/MainWebsiteLogo';
import {
  LayoutDashboard,
  Zap,
  ShoppingCart,
  Package,
  Tags,
  Boxes,
  History,
  ShoppingBag,
  Users,
  Truck,
  CreditCard,
  Receipt,
  TrendingUp,
  AlertTriangle,
  QrCode,
  RefreshCw,
  Lightbulb,
  Lock,
  Crown,
  Settings,
  HelpCircle,
  Info,
  X,
  Store,
  Calendar,
  Award,
  ShieldCheck,
  Banknote,
  Coins,
  Activity,
  ChevronDown,
  ChevronRight,
  BookOpen,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { activeTab, setActiveTab, t, user, settings, updateSettings, dashboardPreferences, language } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const plan = user?.subscriptionPlan || 'Free';
  // Exact role + customPermissions (audit 7), not broad role groups:
  // effective permission = role defaults merged with custom overrides.
  const perm = getEffectivePermissions(user as any);
  const canAccessTeam = perm.teamManagement;
  const canAccessPayroll = perm.payroll;

  const isPlatformSuperAdmin = isPlatformOwnerUser(user as any);

  // Feature locking based on exact 3 plans (11 features require Premium).
  // Legacy 'Business' plan is the old Premium name (getPlanLimits maps it to
  // Premium, and PremiumFeatureGuard also accepts it), so it unlocks here too.
  const isPremiumUnlocked = plan === 'Premium' || plan === 'Lifetime' || plan === 'Business' || isPlatformSuperAdmin;
  const isPosLocked = !isPremiumUnlocked;
  const isPersonalLedgerLocked = !isPremiumUnlocked;
  const isBarcodeLocked = !isPremiumUnlocked;
  const isTeamLocked = !isPremiumUnlocked;
  const isPayrollLocked = !isPremiumUnlocked;
  const isSmartReorderLocked = !isPremiumUnlocked;
  const isAiLocked = !isPremiumUnlocked;
  const isLoyaltyLocked = !isPremiumUnlocked;
  const isAuditLogLocked = !isPremiumUnlocked;
  // NOTE: the other two Premium-only flags have no sidebar item and are
  // intentionally not defined here. isAdvancedPermissionsAllowed is the
  // granular toggles inside Team Management, whose sidebar item is already
  // locked by isTeamLocked (the identical flag); isMultiBranchAllowed has
  // no in-app branches screen yet. Both remain listed in
  // PremiumFeatureGuard's ALL_PREMIUM_FEATURES overview.

  // Team Management & Payroll Grouped Children
  const teamChildren = [
    ...(dashboardPreferences?.teamManagement !== false && canAccessTeam
      ? [
          {
            id: 'team',
            label: t('modTeamManagement') || 'Team Management',
            icon: ShieldCheck,
            locked: isTeamLocked,
            badge: isTeamLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined,
          },
        ]
      : []),
    ...(dashboardPreferences?.payroll !== false && canAccessPayroll
      ? [
          {
            id: 'payroll',
            label: t('modPayroll') || 'Employee Payroll',
            icon: Banknote,
            locked: isPayrollLocked,
            badge: isPayrollLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined,
          },
        ]
      : []),
    ...(dashboardPreferences?.auditLog !== false && perm.auditLog
      ? [
          {
            id: 'audit-log',
            label: t('modAuditLog') || 'Audit Log',
            icon: Activity,
            locked: isAuditLogLocked,
            badge: isAuditLogLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined,
          },
        ]
      : []),
  ];

  const hasTeamGroup = teamChildren.length > 0;
  const isTeamActive =
    activeTab === 'team' ||
    activeTab === 'teamManagement' ||
    activeTab === 'payroll' ||
    activeTab === 'salary' ||
    activeTab === 'audit' ||
    activeTab === 'audit-log' ||
    activeTab === 'auditLog';

  const [isTeamExpanded, setIsTeamExpanded] = useState<boolean>(true);

  // Automatically keep expanded when an active tab in the group is selected
  useEffect(() => {
    if (isTeamActive) {
      setIsTeamExpanded(true);
    }
  }, [isTeamActive]);

  // Online Business (অনলাইন বিজনেস) is ALWAYS visible to sales users so
  // everyone can discover it; when the mode is OFF, clicking opens the
  // explainer/enable page instead of the module children.
  const isOnlineVisible = perm.sales;
  const isOnlineModeEnabled = Boolean(settings.onlineBusiness?.enabled) && perm.sales;
  const isOnlineActive = activeTab.startsWith('online');
  const [isOnlineExpanded, setIsOnlineExpanded] = useState<boolean>(true);

  useEffect(() => {
    if (isOnlineActive) {
      setIsOnlineExpanded(true);
    }
  }, [isOnlineActive]);

  const onlineChildren = [
    { id: 'online-dashboard', label: t('onlineDashboard') || 'Online Dashboard', icon: LayoutDashboard },
    { id: 'online-orders', label: t('onlineOrders') || 'Online Orders', icon: ShoppingBag },
    { id: 'online-status', label: t('orderStatus') || 'Order Status', icon: Truck },
    { id: 'online-customers', label: t('onlineCustomers') || 'Online Customers', icon: Users },
    { id: 'online-delivery', label: t('deliveryAndRates') || 'Delivery & Rates', icon: Settings },
    { id: 'online-cod', label: t('codManagement') || 'COD Management', icon: Banknote },
    { id: 'online-reports', label: t('onlineReports') || 'Online Reports', icon: TrendingUp },
  ];

  // Primary menu items before the Team & Payroll group
  const primaryMenuItems = [
    ...(isPlatformSuperAdmin
      ? [{ id: 'owner', label: t('navOwnerPanel') || 'Owner Panel', icon: Crown, highlight: true }]
      : []),
    ...(dashboardPreferences?.dashboard !== false && perm.dashboard ? [{ id: 'dashboard', label: t('navDashboard') || 'Dashboard', icon: LayoutDashboard }] : []),
    ...(dashboardPreferences?.quickSale !== false && perm.quickSale ? [{ id: 'quicksale', label: t('navQuickSale') || 'Quick Sale', icon: Zap, highlight: true }] : []),
    ...(dashboardPreferences?.pos !== false && perm.pos ? [{ 
      id: 'pos', 
      label: t('navPos') || 'POS & Sell', 
      icon: ShoppingCart, 
      locked: isPosLocked,
      badge: isPosLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined 
    }] : []),
    ...(dashboardPreferences?.products !== false && perm.products ? [{ id: 'products', label: t('navProducts') || 'Products', icon: Package }] : []),
    ...(dashboardPreferences?.products !== false && dashboardPreferences?.categories !== false && perm.categories ? [{ id: 'categories', label: t('navCategories') || 'Categories', icon: Tags }] : []),
    ...(dashboardPreferences?.products !== false && dashboardPreferences?.stockManagement !== false && perm.inventory ? [{ id: 'stock', label: t('navStock') || 'Stock Management', icon: Boxes }] : []),
    ...(dashboardPreferences?.smartReorder !== false && perm.inventory ? [{ 
      id: 'smart-reorder', 
      label: t('modSmartReorder') || 'Smart Reorder', 
      icon: RefreshCw,
      locked: isSmartReorderLocked,
      badge: isSmartReorderLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined
    }] : []),
    ...(dashboardPreferences?.salesHistory !== false && perm.salesHistory ? [{ id: 'saleshistory', label: t('navSales') || 'Sales History', icon: History }] : []),
    ...(dashboardPreferences?.salesCalendar !== false && perm.salesHistory ? [{ id: 'sales-calendar', label: t('modSalesCalendar') || 'Sales Calendar', icon: Calendar }] : []),
    ...(dashboardPreferences?.customers !== false && perm.customers ? [{ id: 'customers', label: t('navCustomers') || 'Customers', icon: Users }] : []),
    ...(dashboardPreferences?.customerLoyalty !== false && perm.customers ? [{ 
      id: 'loyalty', 
      label: t('modCustomerLoyalty') || 'Customer Loyalty', 
      icon: Award,
      locked: isLoyaltyLocked,
      badge: isLoyaltyLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined
    }] : []),
    ...(dashboardPreferences?.dueManagement !== false && perm.customerDue ? [{ id: 'due', label: t('navDue') || 'Due Management', icon: CreditCard }] : []),
    ...(dashboardPreferences?.reports !== false && perm.reports ? [{ id: 'reports', label: t('navProfit') || 'Profit & Loss', icon: TrendingUp }] : []),
    ...(dashboardPreferences?.expiryManagement !== false && perm.inventory ? [{ id: 'expired', label: t('navExpired') || 'Expired Products', icon: AlertTriangle }] : []),
  ];

  // Secondary menu items after the Team & Payroll group
  const secondaryMenuItems = [
    ...(dashboardPreferences?.barcode !== false && perm.products ? [{ 
      id: 'barcode', 
      label: t('navBarcode') || 'Barcode & QR Code', 
      icon: QrCode,
      locked: isBarcodeLocked,
      badge: isBarcodeLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined,
    }] : []),
    ...(dashboardPreferences?.aiAssistant !== false ? [{ 
      id: 'ai', 
      label: t('navAiInsights') || 'AI Business Assistant', 
      icon: Lightbulb,
      locked: isAiLocked,
      badge: isAiLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined,
    }] : []),
    ...(perm.storeBranding && dashboardPreferences?.storeSettings !== false ? [{ id: 'branding', label: t('branding') || 'Store Branding', icon: Store }] : []),
    ...(perm.settings && dashboardPreferences?.storeSettings !== false ? [{ id: 'settings', label: t('navSettings') || t('settings') || 'Settings', icon: Settings }] : []),
    ...(dashboardPreferences?.support !== false ? [{ id: 'help', label: t('navHelp') || 'Help & Support', icon: HelpCircle }] : []),
    { id: 'about', label: t('navAbout') || 'About', icon: Info },
  ];


  // Boss order 2026-12-31: these sit at the very bottom of the menu,
  // below Settings/Help/About. Profit & Loss + Expired stay prominent above.
  const bottomMenuItems = [
    ...(dashboardPreferences?.capitalInvestment !== false && perm.capitalInvestment ? [{ id: 'capital-investment', label: t('navCapitalInvestment') || 'Capital & Investment', icon: Coins }] : []),
    ...(dashboardPreferences?.expenses !== false && perm.expenses ? [{ id: 'expenses', label: t('navExpenses') || 'Expenses', icon: Receipt }] : []),
    ...(dashboardPreferences?.personalLedger !== false ? [{ 
      id: 'personal-ledger', 
      label: t('navPersonalLedger') || (language === 'bn' ? 'পার্সোনাল লেজার' : 'Personal Ledger'), 
      icon: BookOpen,
      locked: isPersonalLedgerLocked,
      badge: isPersonalLedgerLocked ? (language === 'bn' ? 'প্রিমিয়াম' : 'PREMIUM') : undefined
    }] : []),
    ...(dashboardPreferences?.suppliers !== false && perm.suppliers ? [{ id: 'suppliers', label: t('navSuppliers') || 'Suppliers', icon: Truck }] : []),
    ...(dashboardPreferences?.purchases !== false && perm.purchases ? [{ id: 'purchases', label: t('navPurchases') || 'Purchases', icon: ShoppingBag }] : []),
  ];

  return (
    <>
      {/* Hidden Logo File Input */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleLogoUpload}
        className="hidden"
      />

      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-xs lg:hidden transition-opacity"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed lg:static top-0 left-0 z-50 h-full w-60 bg-gradient-to-b from-[#111c33] via-[#0d1628] to-[#0a1020] border-r border-white/10 text-slate-200 flex flex-col transform transition-transform duration-200 ease-in-out shadow-xl shadow-slate-900/10 dark:shadow-black/20 ${
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Mobile Logo Drawer Header (Hidden on Desktop) */}
        <div className="p-4 lg:hidden flex items-center justify-between border-b border-white/10 bg-white/5">
          <div className="flex items-center gap-2.5">
            <div className="p-0.5 bg-white/10 rounded-xl border border-white/15 flex items-center justify-center shadow-xs">
              <MainWebsiteLogo
                size={32}
                customUrl={settings.logoUrl}
                siteName={settings.brandName || user?.brandName || (language === 'bn' ? 'আমার দোকান' : 'My Store')}
              />
            </div>
            <div>
              <span className="font-black text-base tracking-tight text-white block leading-tight">
                {settings.brandName || user?.brandName || (language === 'bn' ? 'আমার দোকান' : 'My Store')}
              </span>
            </div>
          </div>

          <button aria-label={language === 'bn' ? 'বন্ধ করুন' : 'Close'}
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Menu Navigation Items */}
        <nav aria-label={language === 'bn' ? 'প্রধান মেনু' : 'Main navigation'} className="flex-1 px-3 py-3 space-y-1 overflow-y-auto custom-scrollbar">
          {/* Primary items */}
          {primaryMenuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer group ${
                  isActive
                    ? 'bg-gradient-to-r from-[#ff5c01] to-amber-500 text-white shadow-md shadow-[#ff5c01]/25 font-bold'
                    : item.highlight
                    ? 'bg-[#ff5c01]/15 text-[#ff7a2e] hover:bg-[#ff5c01]/25 font-bold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-white' : item.highlight ? 'text-[#ff7a2e]' : 'text-slate-400 group-hover:text-white'}`} />
                  <span>{item.label}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {item.locked && (
                    <Lock className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-amber-400'}`} />
                  )}
                  {item.badge && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                      isActive ? 'bg-white text-[#ff5c01]' : 'bg-[#ff5c01] text-white'
                    }`}>
                      {item.badge}
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {/* Online Business / অনলাইন বিজনেস — always visible */}
          {isOnlineVisible && (
            <div className="pt-0.5 pb-0.5">
              <button
                type="button"
                onClick={() => {
                  if (!isOnlineModeEnabled) {
                    setActiveTab('online-business');
                    onClose();
                  } else {
                    setIsOnlineExpanded((prev) => !prev);
                  }
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer group ${
                  isOnlineActive
                    ? 'bg-indigo-600 dark:bg-indigo-600/30 text-white font-bold border border-indigo-500/40 shadow-sm'
                    : 'text-indigo-200 hover:bg-indigo-500/15 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ShoppingBag className={`w-4 h-4 shrink-0 transition-colors ${isOnlineActive ? 'text-white dark:text-indigo-400' : 'text-indigo-300 group-hover:text-white'}`} />
                  <span className="truncate">{language === 'bn' ? 'অনলাইন বিজনেস' : 'Online Business'}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 pl-1">
                  <span className="text-[9px] px-1.5 py-0.5 rounded-md font-bold bg-indigo-500 text-white uppercase tracking-wider">
                    {isOnlineModeEnabled ? (language === 'bn' ? 'চালু' : 'ONLINE') : (language === 'bn' ? 'বন্ধ' : 'OFF')}
                  </span>
                  {!isOnlineModeEnabled ? (
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-white transition-transform" />
                  ) : isOnlineExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-white transition-transform" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-white transition-transform" />
                  )}
                </div>
              </button>

              {/* Indented Online Business Child Items */}
              {isOnlineModeEnabled && isOnlineExpanded && (
                <div className="pl-3 pr-1 py-1 space-y-1 border-l-2 border-indigo-500/30 ml-4 my-1">
                  {onlineChildren.map((child) => {
                    const ChildIcon = child.icon;
                    const isChildActive =
                      activeTab === child.id ||
                      (child.id === 'online-dashboard' && (activeTab === 'online-business' || activeTab === 'online' || activeTab === 'onlineDashboard' || activeTab === 'online_dashboard')) ||
                      (child.id === 'online-orders' && (activeTab === 'online-order' || activeTab === 'onlineOrders' || activeTab === 'onlineOrder' || activeTab === 'online_orders' || activeTab === 'online_order')) ||
                      (child.id === 'online-status' && (activeTab === 'onlineStatus' || activeTab === 'online_status' || activeTab === 'order-status' || activeTab === 'orderStatus')) ||
                      (child.id === 'online-customers' && (activeTab === 'online-customer' || activeTab === 'onlineCustomers' || activeTab === 'onlineCustomer' || activeTab === 'online_customers')) ||
                      (child.id === 'online-delivery' && (activeTab === 'onlineDelivery' || activeTab === 'online_delivery' || activeTab === 'online-delivery-review' || activeTab === 'onlineDeliveryReview' || activeTab === 'delivery' || activeTab === 'delivery-settings' || activeTab === 'deliverySettings')) ||
                      (child.id === 'online-cod' && (activeTab === 'onlineCod' || activeTab === 'online_cod' || activeTab === 'cod' || activeTab === 'cod-management' || activeTab === 'codManagement')) ||
                      (child.id === 'online-reports' && (activeTab === 'online-report' || activeTab === 'onlineReports' || activeTab === 'onlineReport' || activeTab === 'online_reports' || activeTab === 'online_report'));
                    return (
                      <button
                        key={child.id}
                        type="button"
                        aria-label={child.label}
                        aria-current={isChildActive ? 'page' : undefined}
                        onClick={() => {
                          setActiveTab(child.id);
                          onClose();
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer group ${
                          isChildActive
                            ? 'bg-gradient-to-r from-indigo-600 to-indigo-500 text-white shadow-sm shadow-indigo-600/30 font-bold'
                            : 'text-slate-400 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <ChildIcon className={`w-3.5 h-3.5 shrink-0 ${isChildActive ? 'text-white' : 'text-slate-400 group-hover:text-white'}`} />
                        <span className="truncate">{child.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Grouped Parent Menu: Team Management & Payroll */}
          {hasTeamGroup && (
            <div className="pt-0.5 pb-0.5">
              <button
                type="button"
                onClick={() => setIsTeamExpanded((prev) => !prev)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer group ${
                  isTeamActive
                    ? 'bg-white/10 text-white font-bold border border-white/15'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Users className={`w-4 h-4 shrink-0 transition-colors ${isTeamActive ? 'text-[#ff5c01]' : 'text-slate-400 group-hover:text-white'}`} />
                  <span className="truncate">{t('navTeamAndPayroll') || 'Team Management & Payroll'}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 pl-1">
                  {isTeamExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 group-hover:text-white transition-transform" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-white transition-transform" />
                  )}
                </div>
              </button>

              {/* Indented Child Items */}
              {isTeamExpanded && (
                <div className="pl-3 pr-1 py-1 space-y-1 border-l-2 border-white/15 ml-4 my-1">
                  {teamChildren.map((child) => {
                    const ChildIcon = child.icon;
                    const isChildActive = activeTab === child.id;
                    return (
                      <button
                        key={child.id}
                        type="button"
                        aria-label={child.label}
                        aria-current={isChildActive ? 'page' : undefined}
                        onClick={() => {
                          setActiveTab(child.id);
                          onClose();
                        }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer group ${
                          isChildActive
                            ? 'bg-gradient-to-r from-[#ff5c01] to-amber-500 text-white shadow-sm shadow-[#ff5c01]/25 font-bold'
                            : 'text-slate-400 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <ChildIcon className={`w-3.5 h-3.5 shrink-0 ${isChildActive ? 'text-white' : 'text-slate-400 group-hover:text-white'}`} />
                        <span className="truncate">{child.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Secondary items */}
          {secondaryMenuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer group ${
                  isActive
                    ? 'bg-gradient-to-r from-[#ff5c01] to-amber-500 text-white shadow-md shadow-[#ff5c01]/25 font-bold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'}`} />
                  <span>{item.label}</span>
                </div>
              </button>
            );
          })}

          {/* Very bottom items (Boss order) */}
          {bottomMenuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => { setActiveTab(item.id); onClose(); }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer group ${
                  isActive ? 'bg-gradient-to-r from-[#ff5c01] to-amber-500 text-white shadow-md shadow-[#ff5c01]/25 font-bold' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'}`} />
                  <span>{item.label}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {item.locked && <Lock className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-amber-400'}`} />}
                  {item.badge && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${isActive ? 'bg-white text-[#ff5c01]' : 'bg-[#ff5c01] text-white'}`}>{item.badge}</span>
                  )}
                </div>
              </button>
            );
          })}
        </nav>

        {/* Subscription Footer Card */}
        {perm.subscription && (
        <div className="p-3 border-t border-white/10 bg-[#0a1020]/70">
          <button
            type="button"
            onClick={() => setActiveTab('subscription')}
            className={`w-full text-left bg-[#131f3a] hover:bg-[#1a2a4d] border transition-all rounded-xl p-2.5 cursor-pointer ${
              activeTab === 'subscription' ? 'border-[#ff5c01] ring-1 ring-[#ff5c01]' : 'border-white/10'
            }`}
          >
            <p className="text-[10px] text-slate-400 uppercase font-bold tracking-wider mb-0.5 flex items-center justify-between">
              <span>{t('subscription') || 'Subscription'}</span>
              <Crown className="w-3 h-3 text-[#ff5c01]" />
            </p>
            <p className="text-xs font-semibold text-white">
              {language === 'bn' && (!user?.subscriptionPlan || user.subscriptionPlan === 'Free') ? 'ফ্রি প্ল্যান' : user?.subscriptionPlan || 'Free Plan'}
            </p>
          </button>
        </div>
        )}
      </aside>
    </>
  );
};
