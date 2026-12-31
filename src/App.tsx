import React, { Suspense, useState } from 'react';
import { markPendingRestore } from './utils/viewState';
import { effectiveNow, verifyServerTime } from './utils/clockGuard';
import { SUPABASE_URL } from './lib/supabase';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { MobileNav } from './components/layout/MobileNav';

import { StoreSetupModal } from './components/common/StoreSetupModal';
import { needsStoreSetup } from './utils/storeSetup';
import { MfaGate } from './components/auth/MfaGate';
import { PremiumFeatureGuard } from './components/common/PremiumFeatureGuard';
import { ShoppingCart, BookOpen, QrCode, ShieldCheck, ShieldAlert, Banknote, RefreshCw, Award, Activity } from 'lucide-react';

import { getDisplayBrandName } from './utils/brand';
import { importWithChunkRecovery } from './utils/chunkRecovery';
import { canAccessTab } from './components/common/permissions';

// Code-split every major view (audit 24): each becomes its own chunk,
// loaded on first navigation instead of in the initial bundle.
const lazyNamed = <T extends Record<string, React.ComponentType<any>>>(
  load: () => Promise<T>,
  name: keyof T,
) =>
  React.lazy(async () => ({
    default: (await importWithChunkRecovery(load))[name],
  }));

const ViewFallback: React.FC = () => {
  const { language } = useApp();
  return (
    <div className="min-h-[40vh] flex items-center justify-center" role="status" aria-busy="true" aria-label={language === 'bn' ? 'লোড হচ্ছে' : 'Loading'}>
      <div className="w-8 h-8 rounded-full border-2 border-slate-300 border-t-[#ff5c01] animate-spin" />
    </div>
  );
};

const DashboardView = lazyNamed(() => import('./components/dashboard/DashboardView'), 'DashboardView');
const PosSystem = lazyNamed(() => import('./components/pos/PosSystem'), 'PosSystem');
const ProductList = lazyNamed(() => import('./components/products/ProductList'), 'ProductList');
const CategoryBrandView = lazyNamed(() => import('./components/category/CategoryBrandView'), 'CategoryBrandView');
const StockManagement = lazyNamed(() => import('./components/stock/StockManagement'), 'StockManagement');
const PurchasesView = lazyNamed(() => import('./components/purchases/PurchasesView'), 'PurchasesView');
const ExpiredProductsView = lazyNamed(() => import('./components/stock/ExpiredProductsView'), 'ExpiredProductsView');
const SalesModule = lazyNamed(() => import('./components/sales/SalesModule'), 'SalesModule');
const SalesHistoryView = lazyNamed(() => import('./components/sales/SalesHistoryView'), 'SalesHistoryView');
const DueManagement = lazyNamed(() => import('./components/due/DueManagement'), 'DueManagement');
const ExpenseList = lazyNamed(() => import('./components/expenses/ExpenseList'), 'ExpenseList');
const CustomerDirectoryView = lazyNamed(() => import('./components/customers/CustomerDirectoryView'), 'CustomerDirectoryView');
const SupplierDirectoryView = lazyNamed(() => import('./components/suppliers/SupplierDirectoryView'), 'SupplierDirectoryView');
const ReportsView = lazyNamed(() => import('./components/reports/ReportsView'), 'ReportsView');
const BarcodeGeneratorView = lazyNamed(() => import('./components/barcode/BarcodeGeneratorView'), 'BarcodeGeneratorView');
const AiInsightsView = lazyNamed(() => import('./components/ai/AiInsightsView'), 'AiInsightsView');
const SettingsView = lazyNamed(() => import('./components/settings/SettingsView'), 'SettingsView');
const BrandingView = lazyNamed(() => import('./components/settings/BrandingView'), 'BrandingView');
const CustomizeDashboardView = lazyNamed(() => import('./components/settings/CustomizeDashboardView'), 'CustomizeDashboardView');
const ProfileView = lazyNamed(() => import('./components/profile/ProfileView'), 'ProfileView');
const SubscriptionView = lazyNamed(() => import('./components/subscription/SubscriptionView'), 'SubscriptionView');
const HelpSupportView = lazyNamed(() => import('./components/help/HelpSupportView'), 'HelpSupportView');
const AboutView = lazyNamed(() => import('./components/about/AboutView'), 'AboutView');
const OwnerDashboard = lazyNamed(() => import('./components/owner/OwnerDashboard'), 'OwnerDashboard');
const LoginView = lazyNamed(() => import('./components/auth/LoginView'), 'LoginView');
const ResetPasswordView = lazyNamed(() => import('./components/auth/ResetPasswordView'), 'ResetPasswordView');
const LivePublicView = lazyNamed(() => import('./components/public/LivePublicView'), 'LivePublicView');
const TeamManagementView = lazyNamed(() => import('./components/team/TeamManagementView'), 'TeamManagementView');
const PayrollView = lazyNamed(() => import('./components/payroll/PayrollView'), 'PayrollView');
const SmartReorderView = lazyNamed(() => import('./components/stock/SmartReorderView'), 'SmartReorderView');
const CustomerLoyaltyView = lazyNamed(() => import('./components/customers/CustomerLoyaltyView'), 'CustomerLoyaltyView');
const SalesCalendarView = lazyNamed(() => import('./components/sales/SalesCalendarView'), 'SalesCalendarView');
const AuditLogView = lazyNamed(() => import('./components/audit/AuditLogView'), 'AuditLogView');
const CapitalInvestmentView = lazyNamed(() => import('./components/capital/CapitalInvestmentView'), 'CapitalInvestmentView');
const OnlineBusinessModule = lazyNamed(() => import('./components/online/OnlineBusinessModule'), 'OnlineBusinessModule');
const PersonalLedgerModule = lazyNamed(() => import('./components/personalLedger/PersonalLedgerModule'), 'PersonalLedgerModule');
const AcceptInvitationView = lazyNamed(() => import('./components/team/AcceptInvitationView'), 'AcceptInvitationView');

const MainLayout: React.FC = () => {
  const ctx = useApp() as ReturnType<typeof useApp> & {
    authChecked?: boolean;
    currentUser?: ReturnType<typeof useApp>['user'];
  };
  const { activeTab, setActiveTab, theme, settings, isDemoMode, exitDemoMode, accountBlocked, clearAccountBlocked, passwordRecoveryRequired, language, logout } = ctx;
  // Auth gate (audit 18): once the context reports authChecked/currentUser,
  // trust only the server-verified user; until then fall back to `user`.
  const user = ctx.currentUser ?? ctx.user;
  const authChecked = ctx.authChecked;
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installDismissed, setInstallDismissed] = useState(
    () => localStorage.getItem('biz_install_dismissed') === '1'
  );
  React.useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e);
      (window as any).__yearinvoInstallPrompt = e;
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);
  // Silent clock-rollback anti-cheat (Boss 2026-12-28: never show
  // a device-date warning banner). Paid-plan expiry follows
  // effective time so rolling the clock back cannot extend a
  // subscription; online, server time heals any poisoned maximum.
  React.useEffect(() => {
    if (!user) return;
    const scope = (user as any).storeOwnerId || user.id;
    const tick = () => { effectiveNow(scope); };
    const verify = () => { verifyServerTime(scope, SUPABASE_URL).catch(() => {}); };
    tick();
    verify();
    const t = setInterval(tick, 60_000);
    window.addEventListener('online', verify);
    return () => { clearInterval(t); window.removeEventListener('online', verify); };
  }, [user?.id]);
  React.useEffect(() => {
    const onUpdate = () => setUpdateAvailable(true);
    window.addEventListener('yearinvo:update-available', onUpdate);
    return () => window.removeEventListener('yearinvo:update-available', onUpdate);
  }, []);
  // Store Setup (Boss 2026-12-31): new Google sign-ins must answer
  // the normal signup questions. Popup opens first, so NO top banner
  // while it is open (or before it opens). Only if the user skips /
  // closes the popup does the prominent banner stay on top, and its
  // button reopens the setup popup. Completed stores: no banner.
  const storeSetupNeeded = needsStoreSetup(user, isDemoMode);
  const [showStoreSetup, setShowStoreSetup] = useState(false);
  const [storeSetupSkippedFor, setStoreSetupSkippedFor] = useState<string | null>(null);
  const showStoreSetupBanner =
    storeSetupNeeded && !showStoreSetup && !!user && storeSetupSkippedFor === user.id;
  const storeSetupPromptedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (storeSetupNeeded && user && storeSetupPromptedRef.current !== user.id) {
      storeSetupPromptedRef.current = user.id;
      setShowStoreSetup(true);
    }
    if (!storeSetupNeeded) setShowStoreSetup(false);
  }, [storeSetupNeeded, user?.id]);

  // Modal viewport guard (Boss 2026-12-31): banners + header height is
  // published as --app-top-offset so every fixed modal overlay (see
  // index.css) starts BELOW them and fits the remaining viewport with
  // internal scroll, instead of sliding under the header.
  const topStackObserverRef = React.useRef<ResizeObserver | null>(null);
  const topStackRef = React.useCallback((el: HTMLDivElement | null) => {
    topStackObserverRef.current?.disconnect();
    topStackObserverRef.current = null;
    if (!el) {
      document.documentElement.style.setProperty('--app-top-offset', '0px');
      return;
    }
    const publish = () =>
      document.documentElement.style.setProperty('--app-top-offset', `${el.offsetHeight}px`);
    publish();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(publish);
      ro.observe(el);
      topStackObserverRef.current = ro;
    }
  }, []);

  // Check URL parameters for Live Customer Due or Live Invoice View
  const [urlParams, setUrlParams] = useState(() => new URLSearchParams(window.location.search));

  React.useEffect(() => {
    document.title = getDisplayBrandName(settings.brandName);
  }, [settings.brandName]);

  const dueCustomerId = urlParams.get('dueCustomerId') || urlParams.get('dueId') || urlParams.get('customer');
  const invoiceNo = urlParams.get('invoice') || urlParams.get('invoiceNo');
  const invitationToken = urlParams.get('token') || urlParams.get('inviteToken') || urlParams.get('invitationToken');

  const handleClearLiveView = () => {
    window.history.pushState({}, '', window.location.pathname);
    setUrlParams(new URLSearchParams(''));
  };

  // If team invitation token is present in URL, present AcceptInvitationView directly
  if (invitationToken) {
    return (
      <Suspense fallback={<ViewFallback />}>
      <AcceptInvitationView
        token={invitationToken}
        onSuccess={handleClearLiveView}
      />
      </Suspense>
    );
  }

  // If live statement parameter is present in URL, present LivePublicView directly
  if (dueCustomerId || invoiceNo) {
    return (
      <Suspense fallback={<ViewFallback />}>
      <LivePublicView
        dueCustomerId={dueCustomerId}
        invoiceNo={invoiceNo}
        onExitLiveView={handleClearLiveView}
      />
      </Suspense>
    );
  }

  if (authChecked === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f19]" role="status" aria-busy="true" aria-label={language === 'bn' ? 'লগইন যাচাই হচ্ছে' : 'Checking sign-in'}>
        <div className="w-10 h-10 rounded-full border-2 border-slate-700 border-t-[#ff5c01] animate-spin" />
      </div>
    );
  }

  if (passwordRecoveryRequired) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <ResetPasswordView />
      </Suspense>
    );
  }

  // Suspended/blocked account: show a notice instead of the app or login.
  // Set by syncSupabaseProfile/login when public.users.status is
  // 'suspended' or 'blocked'. Never set for the super-admin or demo user.
  if (accountBlocked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0b0f19] text-slate-200 p-6">
        <div className="max-w-md w-full text-center bg-slate-900 border border-slate-800 rounded-2xl p-8">
          <ShieldAlert className="w-12 h-12 mx-auto text-red-400" />
          <h1 className="mt-4 text-xl font-black text-white">
            {accountBlocked.status === 'blocked' ? (language === 'bn' ? 'অ্যাকাউন্ট বন্ধ করা হয়েছে' : 'Account Blocked') : (language === 'bn' ? 'অ্যাকাউন্ট স্থগিত করা হয়েছে' : 'Account Suspended')}
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {accountBlocked.status === 'blocked'
              ? (language === 'bn' ? 'প্ল্যাটফর্ম প্রশাসক এই অ্যাকাউন্টটি বন্ধ করে দিয়েছেন।' : 'This account has been blocked by the platform administrator.')
              : (language === 'bn' ? 'প্ল্যাটফর্ম প্রশাসক এই অ্যাকাউন্টটি স্থগিত করেছেন।' : 'This account has been suspended by the platform administrator.')}
          </p>
          <p className="mt-1 text-sm text-slate-500">{accountBlocked.email}</p>
          <p className="mt-3 text-xs text-slate-500">
            {language === 'bn' ? 'অ্যাক্সেস ফিরে পেতে yearinvo@gmail.com ঠিকানায় প্ল্যাটফর্ম মালিকের সাথে যোগাযোগ করুন।' : 'Please contact the platform owner at yearinvo@gmail.com to restore access.'}
          </p>
          <button
            onClick={clearAccountBlocked}
            className="mt-6 px-5 py-2.5 rounded-xl bg-slate-100 text-slate-900 text-sm font-bold hover:bg-white transition-colors cursor-pointer"
          >
            {language === 'bn' ? 'লগইনে ফিরুন' : 'Back to Sign In'}
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <LoginView />
      </Suspense>
    );
  }

  // Email verification gate removed (audit b.3): the old /api/auth/* Resend
  // verification flow never ran live, and Supabase "Confirm email" is OFF,
  // so new signups never need a verification screen. Users pass through.

  const renderActiveView = () => {
    // Exact role + customPermissions (audit 7): a tab the staff member
    // may not open falls back to the dashboard even if set directly.
    if (!canAccessTab(user, activeTab)) return <DashboardView />;
    switch (activeTab) {
      case 'dashboard':
        return <DashboardView />;
      case 'quicksale':
      case 'sales':
        return <SalesModule initialSubTab="quicksale" />;
      case 'pos':
        return (
          <PremiumFeatureGuard
            featureKey="isPosAllowed"
            featureNameEn="Point of Sale (POS) Register"
            featureNameBn="পয়েন্ট অব সেল (POS) কাউন্টার"
            descriptionEn="Full counter POS terminal with barcode scanning, custom discounts, cash register, and receipt printing."
            descriptionBn="বারকোড স্ক্যানিং, কাস্টম ডিসকাউন্ট ও ক্যাশ রসিদ প্রিন্টিংসহ সম্পূর্ণ পিওএস ক্যাশ কাউন্টার।"
            icon={ShoppingCart}
          >
            <SalesModule initialSubTab="pos" />
          </PremiumFeatureGuard>
        );
      case 'products':
        return <ProductList />;
      case 'categories':
        return <CategoryBrandView />;
      case 'stock':
        return <StockManagement />;
      case 'smart-reorder':
      case 'smartReorder':
        return (
          <PremiumFeatureGuard
            featureKey="isSmartReorderAllowed"
            featureNameEn="Smart Reorder System"
            featureNameBn="স্মার্ট রি-অর্ডার সিস্টেম"
            descriptionEn="Predictive inventory intelligence with automatic supplier reordering and stock depletion forecasts."
            descriptionBn="স্বয়ংক্রিয় রি-অর্ডার অ্যালার্ট, স্টক পূর্বাভাস ও সাপ্লায়ার রিকমেন্ডেশন সিস্টেম।"
            icon={RefreshCw}
          >
            <SmartReorderView />
          </PremiumFeatureGuard>
        );
      case 'saleshistory':
        return <SalesModule initialSubTab="history" />;
      case 'sales-calendar':
      case 'salesCalendar':
        return <SalesCalendarView />;
      case 'purchases':
        return <PurchasesView />;
      case 'customers':
        return <CustomerDirectoryView />;
      case 'loyalty':
      case 'customerLoyalty':
        return (
          <PremiumFeatureGuard
            featureKey="isCustomerLoyaltyAllowed"
            featureNameEn="Customer Loyalty & Rewards"
            featureNameBn="কাস্টমার লয়ালটি ও পয়েন্ট প্রোগ্রাম"
            descriptionEn="Build customer retention with automatic points accumulation, redemption rules, and tier rewards."
            descriptionBn="গ্রাহকদের জন্য পয়েন্ট রিওয়ার্ড প্রোগ্রাম, ক্যাশব্যাক ও বিশেষ মেম্বারশিপ সুবিধা।"
            icon={Award}
          >
            <CustomerLoyaltyView />
          </PremiumFeatureGuard>
        );
      case 'suppliers':
        return <SupplierDirectoryView onNavigateToPurchases={() => setActiveTab('purchases')} />;
      case 'due':
        return <DueManagement />;
      case 'personal-ledger':
      case 'personalLedger':
      case 'personal':
      case 'personal_ledger':
        return (
          <PremiumFeatureGuard
            featureKey="isPersonalLedgerAllowed"
            featureNameEn="Personal Ledger"
            featureNameBn="ব্যক্তিগত খাতা"
            descriptionEn="Isolated digital ledger for managing personal loans, borrowing, and friends/family dues."
            descriptionBn="ব্যবসায়িক হিসাবের বাইরে ব্যক্তিগত ধার-দেনা ও ঋণের সম্পূর্ণ পৃথক হিসাব খাতা।"
            icon={BookOpen}
          >
            <PersonalLedgerModule />
          </PremiumFeatureGuard>
        );
      case 'expenses':
        return <ExpenseList />;
      case 'capital-investment':
      case 'capitalInvestment':
      case 'capital':
      case 'investment':
        return <CapitalInvestmentView />;
      case 'online-business':
      case 'onlineBusiness':
      case 'online':
      case 'online-dashboard':
      case 'onlineDashboard':
      case 'online_dashboard':
      case 'onlinedashboard':
      case 'online-orders':
      case 'online-order':
      case 'onlineOrders':
      case 'onlineOrder':
      case 'online_orders':
      case 'online_order':
      case 'onlineorders':
      case 'onlineorder':
      case 'online-status':
      case 'onlineStatus':
      case 'online_status':
      case 'onlinestatus':
      case 'order-status':
      case 'orderStatus':
      case 'online-products':
      case 'online-product':
      case 'onlineProducts':
      case 'onlineProduct':
      case 'online_products':
      case 'onlineproducts':
      case 'online-customers':
      case 'online-customer':
      case 'onlineCustomers':
      case 'onlineCustomer':
      case 'online_customers':
      case 'onlinecustomers':
      case 'online-delivery':
      case 'onlineDelivery':
      case 'online_delivery':
      case 'online-delivery-review':
      case 'online-delivery-and-review':
      case 'onlineDeliveryReview':
      case 'onlineDeliveryAndReview':
      case 'onlinedelivery':
      case 'delivery-and-review':
      case 'deliveryAndReview':
      case 'delivery-rates':
      case 'deliveryRates':
      case 'delivery-settings':
      case 'deliverySettings':
      case 'online-cod':
      case 'onlineCod':
      case 'online_cod':
      case 'onlinecod':
      case 'cod-management':
      case 'codManagement':
      case 'online-reports':
      case 'online-report':
      case 'onlineReports':
      case 'onlineReport':
      case 'online_reports':
      case 'online_report':
      case 'onlinereports':
      case 'onlinereport':
        return <OnlineBusinessModule initialTab={activeTab} initialSubTab={activeTab} />;
      case 'team':
      case 'teamManagement':
      case 'team-management':
      case 'team_management':
      case 'teammanagement':
      case 'ceo':
      case 'ceo-team':
      case 'ceoTeam':
      case 'ceoteam':
      case 'ceo-team-management':
      case 'ceoTeamManagement':
      case 'ceo_team_management':
      case 'ceoteammanagement':
      case 'staff':
      case 'employees':
        return (
          <PremiumFeatureGuard
            featureKey="isTeamManagementAllowed"
            featureNameEn="Team Member Management & Roles"
            featureNameBn="টিম ম্যানেজমেন্ট ও রোলস"
            descriptionEn="Invite staff members, create custom roles, assign branches, and manage permissions."
            descriptionBn="কর্মী নিয়োগ, কাস্টম রোল তৈরি, ব্রাঞ্চ অ্যাসাইন ও সিকিউরিটি পারমিশন নিয়ন্ত্রণ।"
            icon={ShieldCheck}
          >
            <TeamManagementView />
          </PremiumFeatureGuard>
        );
      case 'payroll':
      case 'salary':
        return (
          <PremiumFeatureGuard
            featureKey="isPayrollAllowed"
            featureNameEn="Employee Payroll & Salaries"
            featureNameBn="কর্মচারী বেতন ও পে-রোল"
            descriptionEn="Manage staff salaries, overtime, bonuses, advance pay adjustments, and print salary slips."
            descriptionBn="কর্মচারীদের মাসিক বেতন, বোনাস, অগ্রিম কর্তন ও পে-স্লিপ জেনারেট করার সুবিধা।"
            icon={Banknote}
          >
            <PayrollView />
          </PremiumFeatureGuard>
        );
      case 'audit':
      case 'audit-log':
      case 'auditLog':
        return (
          <PremiumFeatureGuard
            featureKey="isAuditLogAllowed"
            featureNameEn="Audit Log & Security Tracking"
            featureNameBn="অডিট লগ ও সিস্টেম অ্যাক্টিভিটি"
            descriptionEn="Real-time activity audit trail tracking every staff action, stock modification, and financial edit."
            descriptionBn="স্টাফদের প্রতিটি কার্যকলাপ, স্টক পরিবর্তন ও আর্থিক লেনদেন পরিবর্তনের বিস্তারিত লগ।"
            icon={Activity}
          >
            <AuditLogView />
          </PremiumFeatureGuard>
        );
      case 'reports':
      case 'profit':
        return <ReportsView />;
      case 'expired':
        return <ExpiredProductsView />;
      case 'barcode':
        return (
          <PremiumFeatureGuard
            featureKey="isQrBarcodeAllowed"
            featureNameEn="Barcode & QR Code Generator"
            featureNameBn="বারকোড ও কিউআর কোড জেনারেটর"
            descriptionEn="Design custom barcode and QR code stickers, configure layout sizes, and print in multi-label thermal or A4 sheets."
            descriptionBn="কাস্টম বারকোড ও কিউআর লেবেল জেনারেটর এবং থার্মাল রোল ও A4 পেপারে প্রিন্টিং।"
            icon={QrCode}
          >
            <BarcodeGeneratorView />
          </PremiumFeatureGuard>
        );
      case 'ai':
        // Ungated (audit b.5): AI Insights is a "Coming soon" page, not a
        // working Premium feature — it is no longer presented as a Premium
        // benefit behind a paywall.
        return <AiInsightsView />;
      case 'settings':
        return <SettingsView />;
      case 'branding':
        return <BrandingView />;
      case 'profile':
        return <ProfileView />;
      case 'customize-dashboard':
        return <CustomizeDashboardView />;
      case 'subscription':
        return <SubscriptionView />;
      case 'help':
        return <HelpSupportView />;
      case 'about':
        return <AboutView />;
      case 'owner':
        if (user?.email?.toLowerCase().trim() === 'yearinvo@gmail.com' || user?.role === 'PlatformOwner') {
          return <OwnerDashboard />;
        }
        return <DashboardView />;
      default:
        return <DashboardView />;
    }
  };

  // 2FA step-up: a signed-in user with a verified TOTP factor must
  // prove it (aal1 -> aal2) before the app shows, whichever sign-in
  // method they used. Optional for everyone; demo mode skips it.
  return (
    <MfaGate enabled={!isDemoMode} userId={user.id} isBn={language === 'bn'} onSignOut={logout}>
    <div className={`h-screen overflow-hidden font-sans ${theme === 'dark' ? 'dark bg-[#0b0f19] text-slate-200' : 'bg-[#e9e7e0] text-slate-900'} bg-grid-pattern antialiased flex flex-col relative`}>
      {/* Subtle Ambient Radial Highlights */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[350px] bg-gradient-to-b from-orange-500/5 via-amber-500/3 to-transparent blur-3xl rounded-full" />

      <div ref={topStackRef} className="shrink-0 relative z-20">
      {/* Demo Mode Banner — sample data only, nothing here is a real store */}
      {isDemoMode && (
        <div className="relative z-20 flex flex-wrap items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-center text-xs font-bold text-slate-950">
          <span>{language === 'bn' ? '👀 ডেমো মোড — আপনি একটি ডেমো দোকানের নমুনা তথ্য দেখছেন। এখানে কিছুই আসল অ্যাকাউন্টে সংরক্ষিত হয় না।' : '👀 Demo Mode — you are viewing sample data from a demo store. Nothing here is saved to a real account.'}</span>
          <button
            onClick={exitDemoMode}
            className="px-3 py-1 rounded-lg bg-slate-950 text-white text-[11px] font-black hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {language === 'bn' ? 'ডেমো থেকে বের হোন' : 'Exit Demo'}
          </button>
        </div>
      )}

      {updateAvailable && (
        <div className="relative z-20 flex flex-wrap items-center justify-center gap-2 bg-emerald-600 px-4 py-2 text-center text-xs font-bold text-white">
          <span>{language === 'bn' ? 'নতুন সংস্করণ এসেছে — আপনার কাজ ও কার্ট ঠিক থাকবে, একই পেজে ফিরবেন।' : 'A new version is available — your work and cart will stay, and you will return to the same page.'}</span>
          <button
            onClick={() => { markPendingRestore(); window.location.reload(); }}
            className="px-3 py-1 rounded-lg bg-white text-emerald-700 text-[11px] font-black hover:bg-emerald-50 transition-colors cursor-pointer"
          >
            {language === 'bn' ? 'হালনাগাদ করুন' : 'Update'}
          </button>
          <button onClick={() => setUpdateAvailable(false)} className="px-2 py-1 text-[11px] font-bold text-emerald-100 hover:text-white cursor-pointer">{language === 'bn' ? 'পরে' : 'Later'}</button>
        </div>
      )}

      {installPrompt && !installDismissed && user && (
        <div className="relative z-20 flex flex-wrap items-center justify-center gap-2 bg-[#12233f] px-4 py-2 text-center text-xs font-bold text-white">
          <span>{language === 'bn' ? 'YearInvo অ্যাপ হিসেবে ইনস্টল করুন — ইন্টারনেট ছাড়াও চলবে, পরে নিজে নিজে সিঙ্ক হবে।' : 'Install YearInvo as an app — it works without internet and syncs automatically later.'}</span>
          <button
            onClick={async () => {
              installPrompt.prompt();
              await installPrompt.userChoice.catch(() => null);
              setInstallPrompt(null);
            }}
            className="px-3 py-1 rounded-lg bg-[#ff5c01] text-white text-[11px] font-black hover:opacity-90 transition-opacity cursor-pointer"
          >
            {language === 'bn' ? 'ইনস্টল করুন' : 'Install'}
          </button>
          <button
            onClick={() => {
              setInstallDismissed(true);
              try { localStorage.setItem('biz_install_dismissed', '1'); } catch (e) {}
            }}
            className="px-2 py-1 text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
          >
            {language === 'bn' ? 'পরে' : 'Later'}
          </button>
        </div>
      )}

      {showStoreSetupBanner && (
        <div className="relative z-20 flex flex-wrap items-center justify-center gap-2 bg-[#ff5c01] px-4 py-2.5 text-center text-xs font-bold text-white">
          <span>{language === 'bn' ? '⚠️ Store Setup বাকি আছে — দোকানের নাম ও ধরন দিলেই সব ফিচার পুরোপুরি চালু হবে।' : '⚠️ Store Setup is incomplete — add your store name and category to unlock everything fully.'}</span>
          <button
            onClick={() => setShowStoreSetup(true)}
            className="px-4 py-1.5 rounded-lg bg-white text-[#e05100] text-[11px] font-black hover:bg-orange-50 transition-colors cursor-pointer"
          >
            Store Setup
          </button>
        </div>
      )}

      {/* Top Header Navigation */}
      <Header onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} />
      </div>

      {/* Main Body Workspace */}
      <div className="flex-1 flex overflow-hidden relative z-10">
        {/* Responsive Locked Left Sidebar */}
        <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

        {/* Scrollable Content Container */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full custom-scrollbar pb-24 lg:pb-8">
          <Suspense fallback={<ViewFallback />}>{renderActiveView()}</Suspense>
        </main>
      </div>

      {showStoreSetup && storeSetupNeeded && (
        <StoreSetupModal
          isOpen={showStoreSetup}
          onClose={() => {
            setShowStoreSetup(false);
            if (user) setStoreSetupSkippedFor(user.id);
          }}
        />
      )}

      {/* Mobile Bottom Navigation */}
      <MobileNav onOpenSidebar={() => setIsSidebarOpen(true)} />
    </div>
    </MfaGate>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainLayout />
    </AppProvider>
  );
}
