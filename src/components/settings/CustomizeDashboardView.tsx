import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { DashboardPreferences } from '../../types';
import { BusinessTypeSetupModal } from '../common/BusinessTypeSetupModal';
import {
  SlidersHorizontal,
  Zap,
  ShoppingBag,
  Package,
  FolderTree,
  Boxes,
  Receipt,
  History,
  Truck,
  Users,
  Building2,
  CreditCard,
  TrendingDown,
  Coins,
  BarChart3,
  QrCode,
  CalendarX,
  UserCheck,
  HelpCircle,
  Search,
  CheckCircle2,
  RotateCcw,
  RefreshCw,
  Award,
  Lightbulb,
  Loader2,
  Info,
  AlertTriangle,
  Layers,
  ArrowRight,
  Eye,
  EyeOff,
  Store,
  BookOpen,
} from 'lucide-react';

interface ModuleItem {
  key: keyof DashboardPreferences;
  nameKey: string;
  descKey: string;
  defaultName: string;
  defaultDesc: string;
  bnName: string;
  bnDesc: string;
  icon: React.ElementType;
  category: 'sales' | 'inventory' | 'finance' | 'operations' | 'support';
  dependsOn?: keyof DashboardPreferences;
}

export const CustomizeDashboardView: React.FC = () => {
  const { dashboardPreferences, updateDashboardPreferences, user, t, language, setActiveTab } = useApp();
  const isBn = language === 'bn';
  // t() returns the key itself when a translation is missing, and the
  // bn table still carries a Latin 'POS' label — prefer the local bn
  // name/description in bn mode so nothing mixed is shown.
  const tr = (key: string, bn: string, en: string) => {
    if (isBn) return bn;
    const v = t(key);
    return v && v !== key ? v : en;
  };
  const moduleName = (m: ModuleItem) => tr(m.nameKey, m.bnName, m.defaultName);
  const moduleDesc = (m: ModuleItem) => tr(m.descKey, m.bnDesc, m.defaultDesc);
  const categoryLabel = (c: ModuleItem['category']) =>
    isBn
      ? ({ sales: 'বিক্রি', inventory: 'স্টক', finance: 'অর্থ', operations: 'ম্যানেজমেন্ট', support: 'সাপোর্ট' } as Record<string, string>)[c]
      : c;

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [isBusinessTypeModalOpen, setIsBusinessTypeModalOpen] = useState(false);

  const modulesList: ModuleItem[] = [
    {
      key: 'dashboard',
      nameKey: 'navDashboard',
      descKey: 'modDashboardDesc',
      defaultName: 'Dashboard',
      defaultDesc: 'Business overview, real-time analytics & key performance metrics',
      bnName: 'ড্যাশবোর্ড',
      bnDesc: 'ব্যবসার সারসংক্ষেপ, তাৎক্ষণিক অ্যানালাইসিস ও মূল কর্মদক্ষতার হিসাব',
      icon: Layers,
      category: 'operations',
    },
    {
      key: 'quickSale',
      nameKey: 'modQuickSale',
      descKey: 'modQuickSaleDesc',
      defaultName: 'Quick Sale',
      defaultDesc: 'Fast counter checkout and instant sales',
      bnName: 'কুইক সেল',
      bnDesc: 'দ্রুত কাউন্টার চেকআউট ও তাৎক্ষণিক বিক্রি',
      icon: Zap,
      category: 'sales',
    },
    {
      key: 'pos',
      nameKey: 'modPos',
      descKey: 'modPosDesc',
      defaultName: 'POS & Sell',
      defaultDesc: 'Full point-of-sale counter register with receipts and scanning',
      bnName: 'POS ও বিক্রি',
      bnDesc: 'রসিদ ও স্ক্যানসহ পূর্ণ পয়েন্ট-অব-সেল কাউন্টার',
      icon: ShoppingBag,
      category: 'sales',
    },
    {
      key: 'products',
      nameKey: 'modProducts',
      descKey: 'modProductsDesc',
      defaultName: 'Products',
      defaultDesc: 'Manage items, prices, barcodes & stock catalog',
      bnName: 'প্রোডাক্ট',
      bnDesc: 'প্রোডাক্ট, দাম, বারকোড ও স্টক লিস্ট ম্যানেজ করুন',
      icon: Package,
      category: 'inventory',
    },
    {
      key: 'categories',
      nameKey: 'modCategories',
      descKey: 'modCategoriesDesc',
      defaultName: 'Categories',
      defaultDesc: 'Product categories and brand classification',
      bnName: 'ক্যাটাগরি',
      bnDesc: 'প্রোডাক্টের ক্যাটাগরি ও ব্র্যান্ডের ক্যাটাগরি',
      icon: FolderTree,
      category: 'inventory',
      dependsOn: 'products',
    },
    {
      key: 'stockManagement',
      nameKey: 'modStockManagement',
      descKey: 'modStockManagementDesc',
      defaultName: 'Stock Management',
      defaultDesc: 'Inventory audit, adjustments & low-stock alerts',
      bnName: 'স্টক ম্যানেজমেন্ট',
      bnDesc: 'স্টক যাচাই, সমন্বয় ও কম স্টকের অ্যালার্ট',
      icon: Boxes,
      category: 'inventory',
      dependsOn: 'products',
    },
    {
      key: 'salesManagement',
      nameKey: 'modSalesManagement',
      descKey: 'modSalesManagementDesc',
      defaultName: 'Sales Management',
      defaultDesc: 'Invoice generation and counter sales operations',
      bnName: 'বিক্রি ম্যানেজমেন্ট',
      bnDesc: 'ইনভয়েস তৈরি ও কাউন্টার বিক্রির কাজ',
      icon: Receipt,
      category: 'sales',
    },
    {
      key: 'salesHistory',
      nameKey: 'modSalesHistory',
      descKey: 'modSalesHistoryDesc',
      defaultName: 'Sales History',
      defaultDesc: 'Past transactions, receipt records & invoice archive',
      bnName: 'সেলস হিস্ট্রি',
      bnDesc: 'আগের লেনদেন, রসিদের রেকর্ড ও ইনভয়েস সেভ',
      icon: History,
      category: 'sales',
    },
    {
      key: 'purchases',
      nameKey: 'modPurchases',
      descKey: 'modPurchasesDesc',
      defaultName: 'Purchases',
      defaultDesc: 'Supplier purchase orders and incoming inventory',
      bnName: 'পারচেজ',
      bnDesc: 'সাপ্লায়ারের পারচেজ আদেশ ও আসা স্টক',
      icon: Truck,
      category: 'inventory',
    },
    {
      key: 'customers',
      nameKey: 'modCustomers',
      descKey: 'modCustomersDesc',
      defaultName: 'Customers',
      defaultDesc: 'Customer directory, purchase history & ledgers',
      bnName: 'কাস্টমার',
      bnDesc: 'কাস্টমার লিস্ট, কেনাকাটার ইতিহাস ও খতিয়ান',
      icon: Users,
      category: 'finance',
    },
    {
      key: 'suppliers',
      nameKey: 'modSuppliers',
      descKey: 'modSuppliersDesc',
      defaultName: 'Suppliers',
      defaultDesc: 'Vendor directory and supplier ledger tracking',
      bnName: 'সাপ্লায়ার',
      bnDesc: 'বিক্রেতা লিস্ট ও সাপ্লায়ারের খতিয়ান অনুসরণ',
      icon: Building2,
      category: 'finance',
    },
    {
      key: 'dueManagement',
      nameKey: 'modDueManagement',
      descKey: 'modDueManagementDesc',
      defaultName: 'Due Management',
      defaultDesc: 'Customer and supplier balances & credit collection',
      bnName: 'বাকি ম্যানেজমেন্ট',
      bnDesc: 'কাস্টমার ও সাপ্লায়ারের বাকি ও আদায়',
      icon: CreditCard,
      category: 'finance',
    },
    {
      key: 'personalLedger',
      nameKey: 'modPersonalLedger',
      descKey: 'modPersonalLedgerDesc',
      defaultName: 'Personal Ledger',
      defaultDesc: 'Personal lending & borrowing ledger completely isolated from business records',
      bnName: 'পার্সোনাল লেজার',
      bnDesc: 'ব্যবসার রেকর্ড থেকে সম্পূর্ণ আলাদা পার্সোনাল ধার-দেনার খাতা',
      icon: BookOpen,
      category: 'finance',
    },
    {
      key: 'expenses',
      nameKey: 'modExpenses',
      descKey: 'modExpensesDesc',
      defaultName: 'Expenses',
      defaultDesc: 'Daily operational costs and business expenditure',
      bnName: 'খরচ',
      bnDesc: 'দৈনিক পরিচালন খরচ ও ব্যবসায়িক খরচ',
      icon: TrendingDown,
      category: 'finance',
    },
    {
      key: 'capitalInvestment',
      nameKey: 'modCapitalInvestment',
      descKey: 'modCapitalInvestmentDesc',
      defaultName: 'Capital & Investment',
      defaultDesc: 'Track owner investments and capital withdrawals separately from sales & profit',
      bnName: 'ক্যাপিটাল ও ইনভেস্টমেন্ট',
      bnDesc: 'বিক্রি ও লাভ থেকে আলাদাভাবে মালিকের ইনভেস্টমেন্ট ও ক্যাপিটাল উত্তোলন অনুসরণ করুন',
      icon: Coins,
      category: 'finance',
    },
    {
      key: 'reports',
      nameKey: 'modReports',
      descKey: 'modReportsDesc',
      defaultName: 'Profit & Loss',
      defaultDesc: 'Profit analytics, sales insights & report exports',
      bnName: 'প্রফিট-লস',
      bnDesc: 'লাভের অ্যানালাইসিস, বিক্রির ধারণা ও রিপোর্ট রপ্তানি',
      icon: BarChart3,
      category: 'finance',
    },
    {
      key: 'barcode',
      nameKey: 'modBarcode',
      descKey: 'modBarcodeDesc',
      defaultName: 'Barcode & QR',
      defaultDesc: 'Barcode generator, label printing & code generator',
      bnName: 'বারকোড ও QR',
      bnDesc: 'বারকোড তৈরি, লেবেল ছাপা ও কোড তৈরি',
      icon: QrCode,
      category: 'operations',
    },
    {
      key: 'expiryManagement',
      nameKey: 'modExpiryManagement',
      descKey: 'modExpiryManagementDesc',
      defaultName: 'Expiry Management',
      defaultDesc: 'Track product expiration dates and alerts',
      bnName: 'মেয়াদ ম্যানেজমেন্ট',
      bnDesc: 'প্রোডাক্টের মেয়াদ শেষের তারিখ ও অ্যালার্ট অনুসরণ করুন',
      icon: CalendarX,
      category: 'operations',
    },
    {
      key: 'teamManagement',
      nameKey: 'modTeamManagement',
      descKey: 'modTeamManagementDesc',
      defaultName: 'Team Management',
      defaultDesc: 'Staff members, cashier accounts and role permissions',
      bnName: 'টিম ম্যানেজমেন্ট',
      bnDesc: 'স্টাফ, ক্যাশিয়ার অ্যাকাউন্ট ও রোলের পারমিশন',
      icon: UserCheck,
      category: 'operations',
    },
    {
      key: 'payroll',
      nameKey: 'modPayroll',
      descKey: 'modPayrollDesc',
      defaultName: 'Employee Payroll',
      defaultDesc: 'Staff salary structures, disbursements, overtime & advances',
      bnName: 'এমপ্লয়ি বেতন',
      bnDesc: 'স্টাফদের বেতন কাঠামো, পরিশোধ, অতিরিক্ত কাজের মজুরি ও অগ্রিম',
      icon: CreditCard,
      category: 'finance',
    },
    {
      key: 'smartReorder',
      nameKey: 'modSmartReorder',
      descKey: 'modSmartReorderDesc',
      defaultName: 'Smart Reorder',
      defaultDesc: 'Automated inventory replenishment advisor based on sales velocity',
      bnName: 'স্মার্ট পুনঃপারচেজ',
      bnDesc: 'বিক্রির গতির ভিত্তিতে অটো স্টক পূরণের পরামর্শ',
      icon: RefreshCw,
      category: 'inventory',
      dependsOn: 'products',
    },
    {
      key: 'customerLoyalty',
      nameKey: 'modCustomerLoyalty',
      descKey: 'modCustomerLoyaltyDesc',
      defaultName: 'Customer Loyalty',
      defaultDesc: 'Reward repeat shoppers with points and checkout discounts',
      bnName: 'কাস্টমার লয়্যালটি',
      bnDesc: 'পয়েন্ট ও চেকআউট ছাড় দিয়ে নিয়মিত ক্রেতাদের পুরস্কৃত করুন',
      icon: Award,
      category: 'sales',
      dependsOn: 'customers',
    },
    {
      key: 'salesCalendar',
      nameKey: 'modSalesCalendar',
      descKey: 'modSalesCalendarDesc',
      defaultName: 'Sales Calendar',
      defaultDesc: 'Visual daily transaction timeline, order spikes & receipts',
      bnName: 'বিক্রি ক্যালেন্ডার',
      bnDesc: 'দৈনিক লেনদেনের সময়রেখা, অর্ডারের উত্থান ও রসিদ',
      icon: CalendarX,
      category: 'sales',
    },
    {
      key: 'aiAssistant',
      nameKey: 'modAiAssistant',
      descKey: 'modAiAssistantDesc',
      defaultName: 'AI Business Assistant (coming soon)',
      defaultDesc: 'Smart business advice, peak hour analytics & restocking tips',
      bnName: 'AI ব্যবসা সহকারী (শীঘ্রই আসছে)',
      bnDesc: 'স্মার্ট ব্যবসায়িক পরামর্শ, ব্যস্ত সময়ের অ্যানালাইসিস ও স্টক পূরণের টিপস',
      icon: Lightbulb,
      category: 'support',
    },
    {
      key: 'auditLog',
      nameKey: 'modAuditLog',
      descKey: 'modAuditLogDesc',
      defaultName: 'Audit Log',
      defaultDesc: 'Security audit trail of payroll, team & stock operations',
      bnName: 'অডিট লগ',
      bnDesc: 'বেতন, টিম ও স্টক কাজের নিরাপত্তা যাচাইয়ের ইতিহাস',
      icon: History,
      category: 'operations',
    },
    {
      key: 'storeSettings',
      nameKey: 'storeSettings',
      descKey: 'modStoreSettingsDesc',
      defaultName: 'Store Settings',
      defaultDesc: 'Business profile, branding logo, receipt config & printer setup',
      bnName: 'স্টোর সেটিংস',
      bnDesc: 'ব্যবসা প্রোফাইল, ব্র্যান্ডিং লোগো, রসিদের সাজানো ও প্রিন্টার সেটআপ',
      icon: Store,
      category: 'operations',
    },
    {
      key: 'dashboardCustomization',
      nameKey: 'customizeDashboard',
      descKey: 'modDashboardCustomizationDesc',
      defaultName: 'Dashboard Customization',
      defaultDesc: 'Configure visible features, modules, quick sales & UI layout',
      bnName: 'ড্যাশবোর্ড কাস্টমাইজেশন',
      bnDesc: 'দৃশ্যমান সুবিধা, মডিউল, কুইক সেল ও পর্দার সাজানো ঠিক করুন',
      icon: SlidersHorizontal,
      category: 'operations',
    },
    {
      key: 'support',
      nameKey: 'modSupport',
      descKey: 'modSupportDesc',
      defaultName: 'Help & Support',
      defaultDesc: 'User manuals, FAQs and customer support center',
      bnName: 'সাহায্য ও সাপোর্ট',
      bnDesc: 'ব্যবহার গাইড, সাধারণ প্রশ্ন ও কাস্টমার সাপোর্ট কেন্দ্র',
      icon: HelpCircle,
      category: 'support',
    },
  ];

  const handleToggle = async (key: keyof DashboardPreferences) => {
    setSaveStatus('saving');
    const currentValue = dashboardPreferences[key];
    const newValue = !currentValue;

    await updateDashboardPreferences({ [key]: newValue });
    setSaveStatus('saved');
    setTimeout(() => {
      setSaveStatus('idle');
    }, 2000);
  };

  const handleEnableAll = async () => {
    setSaveStatus('saving');
    const allEnabled: Partial<DashboardPreferences> = {};
    modulesList.forEach((m) => {
      allEnabled[m.key] = true;
    });
    await updateDashboardPreferences(allEnabled);
    setSaveStatus('saved');
    setTimeout(() => {
      setSaveStatus('idle');
    }, 2000);
  };

  const handleResetDefaults = async () => {
    setSaveStatus('saving');
    const allDefaults: Partial<DashboardPreferences> = {};
    modulesList.forEach((m) => {
      allDefaults[m.key] = true;
    });
    await updateDashboardPreferences(allDefaults);
    setSaveStatus('saved');
    setTimeout(() => {
      setSaveStatus('idle');
    }, 2000);
  };

  // Filter modules
  const filteredModules = modulesList.filter((m) => {
    const isEnabled = dashboardPreferences[m.key];
    if (activeFilter === 'enabled' && !isEnabled) return false;
    if (activeFilter === 'disabled' && isEnabled) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const name = moduleName(m).toLowerCase();
      const desc = moduleDesc(m).toLowerCase();
      return name.includes(q) || desc.includes(q);
    }
    return true;
  });

  const enabledCount = modulesList.filter((m) => dashboardPreferences[m.key]).length;
  const isProductsDisabled = !dashboardPreferences.products;

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header Banner */}
      <div className="p-5 sm:p-7 bg-white dark:bg-[#0c0c0e] rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-2xl bg-[#ff5c01]/10 text-[#ff5c01]">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                {tr('customizeDashboardTitle', 'ড্যাশবোর্ড কাস্টমাইজ করুন', 'Customize Dashboard')}
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
              {isBn ? 'আপনার ড্যাশবোর্ড, পাশের লিস্ট ও মোবাইল মেনুতে কোন সুবিধাগুলো দেখা যাবে তা বেছে নিন। মডিউল বন্ধ করলে কোনো তথ্য না মুছেই নিরাপদে লুকিয়ে যাবে।' : 'Choose which features appear in your dashboard, sidebar, and mobile menu. Turning modules OFF safely hides them without deleting any data.'}
            </p>
          </div>

          {/* Quick Stats & Live Indicator */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setIsBusinessTypeModalOpen(true)}
              className="px-3.5 py-2 rounded-2xl bg-purple-500/10 hover:bg-purple-500/20 text-purple-600 dark:text-purple-400 border border-purple-500/20 flex items-center gap-2 text-xs font-bold transition-colors cursor-pointer"
            >
              <Store className="w-4 h-4" />
              <span>{language === 'bn' ? 'ব্যবসার টাইপ অনুযায়ী সেটআপ' : 'Setup by Business Type'}</span>
            </button>

            <div className="px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
              <Layers className="w-4 h-4 text-[#ff5c01]" />
              <span>
                {enabledCount} / {modulesList.length} {language === 'bn' ? 'মডিউল অ্যাক্টিভ' : 'Active Modules'}
              </span>
            </div>

            {saveStatus === 'saving' && (
              <div className="px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-bold flex items-center gap-1.5 animate-pulse">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{tr('saving', 'সেভ করা হচ্ছে...', 'Saving...')}</span>
              </div>
            )}

            {saveStatus === 'saved' && (
              <div className="px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{tr('saved', 'সংরক্ষিত', 'Saved')}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Dependency Alert if Products is OFF */}
      {isProductsDisabled && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 flex items-start gap-3 text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed space-y-1">
            <span className="font-extrabold block">
              {tr('dependencyWarning', 'নির্ভরশীলতার অ্যালার্ট', 'Dependency Warning')}
            </span>
            <p>
              {tr('dependencyProductsWarning', 'স্টক ম্যানেজমেন্ট ও ক্যাটাগরি প্রোডাক্টের উপর নির্ভরশীল। প্রোডাক্ট বন্ধ করলে নির্ভরশীল মডিউলগুলোও লুকিয়ে যাবে।', 'Stock Management and Categories depend on Products. Turning off Products will also hide dependent modules.')}
            </p>
          </div>
        </div>
      )}

      {/* Controls & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search Box */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr('searchModules', 'মডিউল খুঁজুন...', 'Search modules...')}
            className="w-full pl-9 pr-4 py-2.5 bg-white dark:bg-[#0c0c0e] border border-slate-200/80 dark:border-slate-800 rounded-2xl text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#ff5c01] transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              ✕
            </button>
          )}
        </div>

        {/* Filters & Bulk Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 text-xs font-bold">
            <button
              onClick={() => setActiveFilter('all')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                activeFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tr('filterAll', 'সব', 'All')} ({modulesList.length})
            </button>
            <button
              onClick={() => setActiveFilter('enabled')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                activeFilter === 'enabled'
                  ? 'bg-white dark:bg-slate-900 text-[#ff5c01] shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tr('filterEnabled', 'চালু', 'Active')} ({enabledCount})
            </button>
            <button
              onClick={() => setActiveFilter('disabled')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                activeFilter === 'disabled'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tr('filterDisabled', 'লুকানো', 'Hidden')} ({modulesList.length - enabledCount})
            </button>
          </div>

          <button
            onClick={handleEnableAll}
            className="px-3.5 py-2 rounded-2xl bg-[#ff5c01]/10 hover:bg-[#ff5c01]/20 text-[#ff5c01] text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            title={isBn ? 'সব মডিউল চালু করুন' : 'Enable all modules'} aria-label={isBn ? 'সব মডিউল চালু করুন' : 'Enable all modules'}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{tr('enableAll', 'সব চালু করুন', 'Enable All')}</span>
          </button>

          <button
            onClick={handleResetDefaults}
            className="px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            title={isBn ? 'ডিফল্ট সেটিংসে ফিরিয়ে নিন' : 'Reset to default settings'} aria-label={isBn ? 'ডিফল্ট সেটিংসে ফিরিয়ে নিন' : 'Reset to default settings'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{tr('resetDefaults', 'ডিফল্টে ফিরিয়ে নিন', 'Reset')}</span>
          </button>
        </div>
      </div>

      {/* Modules Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredModules.map((module) => {
          const isEnabled = dashboardPreferences[module.key];
          const Icon = module.icon;
          const isDependentOnProducts = module.dependsOn === 'products' && isProductsDisabled;

          return (
            <div
              key={module.key}
              className={`p-4.5 rounded-3xl border transition-all duration-200 flex flex-col justify-between ${
                isEnabled
                  ? 'bg-white dark:bg-[#0c0c0e] border-slate-200/90 dark:border-slate-800 shadow-xs hover:border-[#ff5c01]/40'
                  : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/50 dark:border-slate-800/50 opacity-75'
              }`}
            >
              <div>
                {/* Top Bar: Icon + Toggle */}
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center transition-colors ${
                      isEnabled
                        ? 'bg-[#ff5c01]/10 text-[#ff5c01]'
                        : 'bg-slate-200/60 dark:bg-slate-800 text-slate-400'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>

                  {/* Toggle Switch */}
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      onChange={() => handleToggle(module.key)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-[#ff5c01]"></div>
                  </label>
                </div>

                {/* Module Title & Description */}
                <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span>{moduleName(module)}</span>
                  {!isEnabled && (
                    <span className="text-[11px] px-1.5 py-0.2 rounded bg-slate-200 dark:bg-slate-800 text-slate-500 font-semibold uppercase">
                      {tr('filterDisabled', 'লুকানো', 'Hidden')}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed line-clamp-2">
                  {moduleDesc(module)}
                </p>

                {/* Dependency Warning Tag */}
                {isDependentOnProducts && (
                  <div className="mt-2.5 px-2.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[11px] font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{isBn ? 'প্রোডাক্ট মডিউল চালু থাকা প্রয়োজন' : 'Requires Products to be turned ON'}</span>
                  </div>
                )}
              </div>

              {/* Status Badge footer */}
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-400 dark:text-slate-500 capitalize">
                  {categoryLabel(module.category)}
                </span>
                <span
                  className={`font-bold flex items-center gap-1 ${
                    isEnabled
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {isEnabled ? (
                    <>
                      <Eye className="w-3 h-3" />
                      <span>{tr('filterEnabled', 'দৃশ্যমান', 'Visible')}</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3 h-3" />
                      <span>{tr('filterDisabled', 'লুকানো', 'Hidden')}</span>
                    </>
                  )}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Information Card */}
      <div className="p-4 sm:p-5 rounded-3xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex items-start gap-3.5">
        <Info className="w-5 h-5 text-[#ff5c01] shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          <p className="font-bold text-slate-800 dark:text-slate-200">
            {language === 'bn' ? 'নিরাপদ কাস্টমাইজেশন গ্যারান্টি' : 'Safe Customization & Data Preservation'}
          </p>
          <p>
            {language === 'bn'
              ? 'যেকোনো মডিউল বন্ধ করলেও আপনার পূর্বে সংরক্ষিত কোনো তথ্য, প্রোডাক্ট, বিক্রি বা কাস্টমার রেকর্ড মুছে যাবে না। পুনরায় মডিউল চালু করলে সবকিছু আগের মতোই পাবেন।'
              : 'Disabling any module simply hides it from your navigation and dashboard cards. None of your products, sales history, customer records, dues, or transaction data will ever be deleted.'}
          </p>
        </div>
      </div>
      {/* Business Type Setup Modal */}
      {isBusinessTypeModalOpen && (
        <BusinessTypeSetupModal
          isOpen={isBusinessTypeModalOpen}
          onClose={() => setIsBusinessTypeModalOpen(false)}
        />
      )}
    </div>
  );
};
