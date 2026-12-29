import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { UserProfile, DashboardPreferences, defaultDashboardPreferences } from '../../types';
import { supabase } from '../../lib/supabase';
import { updateSupabaseStoreSettings } from '../../services/supabaseDbService';
import {
  SlidersHorizontal,
  Search,
  Check,
  RotateCcw,
  RefreshCw,
  Lightbulb,
  LayoutDashboard,
  Zap,
  ShoppingCart,
  Package,
  Tags,
  Boxes,
  History,
  ShoppingBag,
  Truck,
  Users,
  CreditCard,
  Award,
  Receipt,
  TrendingUp,
  BarChart3,
  Calendar,
  Bell,
  UserCheck,
  Coins,
  QrCode,
  ShieldCheck,
  Store,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Building,
  Mail,
  User,
  Shield,
  ToggleLeft,
  ToggleRight,
  Filter,
} from 'lucide-react';

interface FeatureDefinition {
  key: keyof DashboardPreferences;
  name: string;
  nameBn?: string;
  description: string;
  descriptionBn?: string;
  category: 'core' | 'sales' | 'inventory' | 'finance' | 'management' | 'system';
  icon: any;
}

export const FEATURE_DEFINITIONS: FeatureDefinition[] = [
  {
    key: 'dashboard',
    name: 'Dashboard',
    nameBn: 'ড্যাশবোর্ড',
    description: 'Main overview dashboard, analytics & KPI metrics summary',
    descriptionBn: 'মূল সারসংক্ষেপ ড্যাশবোর্ড, বিশ্লেষণ ও প্রধান সূচকের হিসাব',
    category: 'core',
    icon: LayoutDashboard,
  },
  {
    key: 'quickSale',
    name: 'Quick Sale',
    nameBn: 'দ্রুত বিক্রয়',
    description: 'Instant barcode counter checkout and accelerated fast billing',
    descriptionBn: 'বারকোড কাউন্টারে তাৎক্ষণিক চেকআউট ও দ্রুত বিল',
    category: 'sales',
    icon: Zap,
  },
  {
    key: 'pos',
    name: 'POS & Sell',
    nameBn: 'পিওএস ও বিক্রয়',
    description: 'Full POS counter terminal with carts, discount, receipts & search',
    descriptionBn: 'কার্ট, ছাড়, রসিদ ও অনুসন্ধানসহ সম্পূর্ণ পিওএস কাউন্টার',
    category: 'sales',
    icon: ShoppingCart,
  },
  {
    key: 'products',
    name: 'Products',
    nameBn: 'পণ্য তালিকা',
    description: 'Product catalog, pricing, buying rates, stock alerts & details',
    descriptionBn: 'পণ্যের তালিকা, দাম, ক্রয়দর, মজুদ সতর্কতা ও বিবরণ',
    category: 'inventory',
    icon: Package,
  },
  {
    key: 'categories',
    name: 'Categories',
    nameBn: 'শ্রেণি',
    description: 'Product category classification, grouping & brands organization',
    descriptionBn: 'পণ্যের শ্রেণিবিভাগ, দলবদ্ধকরণ ও ব্র্যান্ড সাজানো',
    category: 'inventory',
    icon: Tags,
  },
  {
    key: 'stockManagement',
    name: 'Stock Management',
    nameBn: 'মজুদ ব্যবস্থাপনা',
    description: 'Inventory audit, physical stock adjustments & low-stock warnings',
    descriptionBn: 'মজুদ নিরীক্ষা, প্রকৃত মজুদ সমন্বয় ও কম মজুদের সতর্কতা',
    category: 'inventory',
    icon: Boxes,
  },
  {
    key: 'smartReorder',
    name: 'Smart Reorder',
    nameBn: 'স্মার্ট পুনঃক্রয়',
    description: 'Intelligent inventory depletion forecasting & reorder recommendations',
    descriptionBn: 'মজুদ শেষ হওয়ার পূর্বাভাস ও পুনঃক্রয়ের সুপারিশ',
    category: 'inventory',
    icon: RefreshCw,
  },
  {
    key: 'salesManagement',
    name: 'Sales Management',
    nameBn: 'বিক্রয় ব্যবস্থাপনা',
    description: 'Invoice lookup, return authorizations, discount audits & slips',
    descriptionBn: 'ইনভয়েস খোঁজা, ফেরত অনুমোদন, ছাড় নিরীক্ষা ও স্লিপ',
    category: 'sales',
    icon: ShoppingBag,
  },
  {
    key: 'salesHistory',
    name: 'Sales History',
    nameBn: 'বিক্রয় ইতিহাস',
    description: 'Complete sales transaction log, receipt printing & customer invoices',
    descriptionBn: 'বিক্রয় লেনদেনের সম্পূর্ণ লগ, রসিদ ছাপা ও কাস্টমার ইনভয়েস',
    category: 'sales',
    icon: History,
  },
  {
    key: 'purchases',
    name: 'Purchases',
    nameBn: 'ক্রয় হিসাব',
    description: 'Supplier purchase orders, inbound goods receiving & invoices',
    descriptionBn: 'সরবরাহকারীর ক্রয় আদেশ, পণ্য গ্রহণ ও ইনভয়েস',
    category: 'inventory',
    icon: ShoppingBag,
  },
  {
    key: 'suppliers',
    name: 'Suppliers',
    nameBn: 'সরবরাহকারী',
    description: 'Vendor contact directory, supplier ledger & purchase records',
    descriptionBn: 'সরবরাহকারীর যোগাযোগ তালিকা, খাতা ও ক্রয়ের রেকর্ড',
    category: 'inventory',
    icon: Truck,
  },
  {
    key: 'customers',
    name: 'Customers',
    nameBn: 'কাস্টমার',
    description: 'Customer contact directory, purchase profiles & phone list',
    descriptionBn: 'কাস্টমারের যোগাযোগ তালিকা, ক্রয় প্রোফাইল ও ফোন তালিকা',
    category: 'sales',
    icon: Users,
  },
  {
    key: 'dueManagement',
    name: 'Customer Due',
    nameBn: 'বাকি খাতা',
    description: 'Customer credit ledger, due collection tracker & reminder logs',
    descriptionBn: 'কাস্টমারের বাকি খাতা, আদায় অনুসরণ ও মনে করিয়ে দেওয়ার লগ',
    category: 'sales',
    icon: CreditCard,
  },
  {
    key: 'customerLoyalty',
    name: 'Customer Loyalty',
    nameBn: 'কাস্টমার লয়্যালটি',
    description: 'Customer loyalty points, adjusted manually by the store (no automatic earning or checkout redemption)',
    descriptionBn: 'কাস্টমার লয়্যালটি পয়েন্ট, স্টোর নিজে হাতে সমন্বয় করে (স্বয়ংক্রিয় অর্জন বা চেকআউটে ব্যবহার নয়)',
    category: 'sales',
    icon: Award,
  },
  {
    key: 'expenses',
    name: 'Expenses',
    nameBn: 'দৈনিক খরচ',
    description: 'Daily operational expenses, utility bills, rent & petty cash',
    descriptionBn: 'দৈনিক পরিচালন খরচ, সেবা বিল, ভাড়া ও খুচরা নগদ',
    category: 'finance',
    icon: Receipt,
  },
  {
    key: 'reports',
    name: 'Profit & Loss / Reports',
    nameBn: 'লাভ-ক্ষতি ও রিপোর্ট',
    description: 'Comprehensive P&L analysis, revenue summaries & exportable reports',
    descriptionBn: 'সম্পূর্ণ লাভ-ক্ষতি বিশ্লেষণ, আয়ের সারসংক্ষেপ ও রপ্তানিযোগ্য রিপোর্ট',
    category: 'finance',
    icon: TrendingUp,
  },
  {
    key: 'salesCalendar',
    name: 'Sales Calendar',
    nameBn: 'বিক্রয় ক্যালেন্ডার',
    description: 'Interactive day-by-day sales activity view & revenue spikes',
    descriptionBn: 'দিন অনুযায়ী বিক্রয় কার্যকলাপ ও আয়ের ওঠানামা দেখা',
    category: 'sales',
    icon: Calendar,
  },
  {
    key: 'notifications',
    name: 'Notifications',
    nameBn: 'বিজ্ঞপ্তি',
    description: 'In-app alerts for low stock, dues & activity (not email)',
    descriptionBn: 'কম মজুদ, বকেয়া ও কার্যকলাপের অ্যাপের ভিতরের সতর্কতা (ইমেইল নয়)',
    category: 'system',
    icon: Bell,
  },
  {
    key: 'teamManagement',
    name: 'Team Management',
    nameBn: 'টিম ব্যবস্থাপনা',
    description: 'Staff accounts, role permissions, activity logs & access limits',
    descriptionBn: 'কর্মীদের অ্যাকাউন্ট, ভূমিকার অনুমতি, কার্যকলাপ লগ ও প্রবেশ সীমা',
    category: 'management',
    icon: UserCheck,
  },
  {
    key: 'payroll',
    name: 'Employee Payroll',
    nameBn: 'কর্মচারী বেতন',
    description: 'Staff payroll, monthly salary vouchers, advances & attendance records',
    descriptionBn: 'কর্মীদের বেতন, মাসিক বেতনের ভাউচার, অগ্রিম ও উপস্থিতির রেকর্ড',
    category: 'management',
    icon: Coins,
  },
  {
    key: 'capitalInvestment',
    name: 'Capital & Investment',
    nameBn: 'মূলধন ও বিনিয়োগ',
    description: 'Owner capital injections, partner shares & pure equity tracking',
    descriptionBn: 'মালিকের মূলধন জমা, অংশীদারের অংশ ও মালিকানা অনুসরণ',
    category: 'finance',
    icon: Coins,
  },
  {
    key: 'barcode',
    name: 'Barcode & QR',
    nameBn: 'বারকোড ও কিউআর',
    description: 'Barcode sticker generator, printable labels & product QR codes',
    descriptionBn: 'বারকোড স্টিকার তৈরি, ছাপার লেবেল ও পণ্যের কিউআর কোড',
    category: 'inventory',
    icon: QrCode,
  },
  {
    key: 'aiAssistant',
    name: 'AI Business Assistant (coming soon)',
    nameBn: 'এআই ব্যবসা সহকারী (শীঘ্রই আসছে)',
    description: 'Smart automated business recommendations, restocking insights & tips',
    descriptionBn: 'স্মার্ট স্বয়ংক্রিয় ব্যবসায়িক সুপারিশ, মজুদ পূরণের ধারণা ও পরামর্শ',
    category: 'core',
    icon: Lightbulb,
  },
  {
    key: 'auditLog',
    name: 'Audit Log',
    nameBn: 'অডিট লগ',
    description: 'Security operation trails, user logins, edits & deletion archives',
    descriptionBn: 'নিরাপত্তা কার্যকলাপের ইতিহাস, ব্যবহারকারীর লগইন, সম্পাদনা ও মুছে ফেলার সংরক্ষণ',
    category: 'system',
    icon: ShieldCheck,
  },
  {
    key: 'storeSettings',
    name: 'Store Settings',
    nameBn: 'স্টোর সেটিং',
    description: 'Business profile, branding logo, receipt config & printer setup',
    descriptionBn: 'ব্যবসার প্রোফাইল, ব্র্যান্ডিং লোগো, রসিদের বিন্যাস ও প্রিন্টার সাজানো',
    category: 'system',
    icon: Store,
  },
  {
    key: 'dashboardCustomization',
    name: 'Dashboard Customization',
    nameBn: 'ড্যাশবোর্ড সাজানো',
    description: 'Merchant dashboard layout customizer, module toggles & cards ordering',
    descriptionBn: 'ব্যবসায়ীর ড্যাশবোর্ড সাজানো, মডিউল চালু-বন্ধ ও কার্ডের ক্রম',
    category: 'system',
    icon: Sliders,
  },
];

interface AccountFeatureControlProps {
  selectedUserFromParent?: UserProfile | null;
  onSelectUserFromParent?: (user: UserProfile | null) => void;
}

export const AccountFeatureControl: React.FC<AccountFeatureControlProps> = ({
  selectedUserFromParent,
  onSelectUserFromParent,
}) => {
  const { allUsers, updateUserData, logActivity, language } = useApp();
  const isBn = language === 'bn';
  const planLabel = (plan?: string) =>
    isBn ? ({ Free: 'ফ্রি', Pro: 'প্রো', Premium: 'প্রিমিয়াম', Lifetime: 'আজীবন', Business: 'ব্যবসা', Starter: 'শুরু' } as Record<string, string>)[plan || ''] || plan || '' : plan || '';
  const statusLabel = (status?: string) =>
    isBn ? ({ active: 'সক্রিয়', blocked: 'অবরুদ্ধ', suspended: 'স্থগিত', pending: 'অপেক্ষমাণ' } as Record<string, string>)[status || 'active'] || status || 'সক্রিয়' : status || 'active';

  // Search & Filter state
  const [userSearch, setUserSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'core' | 'sales' | 'inventory' | 'finance' | 'management' | 'system'>('all');
  const [featureSearch, setFeatureSearch] = useState('');
  
  // Selected user for feature management
  const [selectedUserId, setSelectedUserId] = useState<string>(
    selectedUserFromParent?.id || (allUsers.length > 0 ? allUsers[0].id : '')
  );

  // Local feature toggles state for active user
  const selectedUser = useMemo(() => {
    return allUsers.find((u) => u.id === selectedUserId) || allUsers[0] || null;
  }, [allUsers, selectedUserId]);

  const [featuresState, setFeaturesState] = useState<DashboardPreferences>(
    selectedUser?.dashboardPreferences
      ? { ...defaultDashboardPreferences, ...selectedUser.dashboardPreferences }
      : defaultDashboardPreferences
  );

  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingFeatures, setIsLoadingFeatures] = useState(false);
  const [saveNotification, setSaveNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Sync state whenever selected user changes. The user list
  // does not carry dashboardPreferences, so load the target
  // account's saved value from users.store_settings — otherwise
  // the panel would show defaults and overwrite real settings.
  React.useEffect(() => {
    if (!selectedUser) return;
    let cancelled = false;
    setFeaturesState(
      selectedUser.dashboardPreferences
        ? { ...defaultDashboardPreferences, ...selectedUser.dashboardPreferences }
        : defaultDashboardPreferences
    );
    setIsLoadingFeatures(true);
    Promise.resolve(supabase
      .from('users')
      .select('store_settings')
      .eq('id', selectedUser.id)
      .maybeSingle())
      .then(({ data, error }) => {
        if (cancelled) return;
        const saved = !error && data?.store_settings?.dashboardPreferences;
        if (saved && typeof saved === 'object') {
          setFeaturesState({ ...defaultDashboardPreferences, ...saved });
        }
      })
      .catch(() => { /* keep the fallback state above */ })
      .finally(() => { if (!cancelled) setIsLoadingFeatures(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedUser?.id]);

  // Sync with parent prop if provided
  React.useEffect(() => {
    if (selectedUserFromParent) {
      setSelectedUserId(selectedUserFromParent.id);
    }
  }, [selectedUserFromParent]);

  // Filtered users for user picker
  const filteredUsers = useMemo(() => {
    return allUsers.filter((u) => {
      const q = userSearch.toLowerCase();
      return (
        (u.ownerName || '').toLowerCase().includes(q) ||
        (u.brandName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.mobile || '').toLowerCase().includes(q) ||
        (u.subscriptionPlan || '').toLowerCase().includes(q)
      );
    });
  }, [allUsers, userSearch]);

  // Filtered features list
  const filteredFeatures = useMemo(() => {
    return FEATURE_DEFINITIONS.filter((feat) => {
      const matchesCategory = selectedCategory === 'all' || feat.category === selectedCategory;
      const q = featureSearch.toLowerCase();
      const matchesSearch =
        feat.name.toLowerCase().includes(q) ||
        (feat.nameBn || '').toLowerCase().includes(q) ||
        feat.description.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [selectedCategory, featureSearch]);

  // Toggle single feature
  const handleToggle = (key: keyof DashboardPreferences) => {
    setFeaturesState((prev) => ({
      ...prev,
      [key]: prev[key] === false ? true : false,
    }));
  };

  // Bulk Enable All
  const handleEnableAll = () => {
    const updated: Partial<DashboardPreferences> = {};
    FEATURE_DEFINITIONS.forEach((f) => {
      (updated as any)[f.key] = true;
    });
    setFeaturesState((prev) => ({ ...prev, ...updated }));
  };

  // Bulk Disable All (keeps dashboard on for safety)
  const handleDisableAll = () => {
    const updated: Partial<DashboardPreferences> = {};
    FEATURE_DEFINITIONS.forEach((f) => {
      (updated as any)[f.key] = false;
    });
    // Keep dashboard enabled as absolute minimum
    updated.dashboard = true;
    setFeaturesState((prev) => ({ ...prev, ...updated }));
  };

  // Reset to default
  const handleResetToDefault = () => {
    setFeaturesState(defaultDashboardPreferences);
  };

  // Save changes: persist to the TARGET account's
  // users.store_settings.dashboardPreferences (what their app
  // loads at sign-in). updateUserData alone only wrote
  // localStorage when editing yourself, so another merchant's
  // feature control never actually saved.
  const handleSaveChanges = async () => {
    if (!selectedUser || isLoadingFeatures) return;
    setIsSaving(true);
    setSaveNotification(null);

    try {
      const persisted = await updateSupabaseStoreSettings(selectedUser.id, {
        dashboardPreferences: featuresState,
      });
      if (!persisted) {
        throw new Error(isBn ? 'Supabase-এ অ্যাকাউন্টে সংরক্ষণ করা যায়নি। কিছু বদলানো হয়নি — আবার চেষ্টা করুন।' : 'Could not save to the account in Supabase. Nothing was changed — please retry.');
      }
      await updateUserData(selectedUser.id, {
        dashboardPreferences: featuresState,
      });

      logActivity(
        isBn ? 'অ্যাকাউন্ট সুবিধা নিয়ন্ত্রণ আপডেট' : 'Updated Account Feature Control',
        isBn
          ? `অ্যাকাউন্ট সুবিধা নিয়ন্ত্রণ আপডেট করা হয়েছে (${selectedUser.brandName})`
          : `Account feature control updated (${selectedUser.brandName})`,
        selectedUser.id
      );

      setSaveNotification({
        type: 'success',
        message: isBn
          ? `"${selectedUser.brandName || selectedUser.ownerName}"-এর সুবিধার অনুমতি সংরক্ষিত হয়েছে। ওই অ্যাকাউন্ট পরের বার অ্যাপ খুললে এগুলো কার্যকর হবে।`
          : `Feature permissions saved for "${selectedUser.brandName || selectedUser.ownerName}". They apply the next time that account loads the app.`,
      });

      setTimeout(() => {
        setSaveNotification(null);
      }, 4000);
    } catch (err: any) {
      setSaveNotification({
        type: 'error',
        message: isBn ? (err?.message?.includes('Supabase') ? err.message : 'সুবিধার অনুমতি সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।') : err.message || 'Failed to save feature permissions. Please retry.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Enabled counts
  const enabledCount = useMemo(() => {
    // Count only the features this panel controls (the state
    // object also carries other preference keys).
    return FEATURE_DEFINITIONS.filter(
      (f) => (featuresState as any)[f.key] !== false
    ).length;
  }, [featuresState]);

  const totalCount = FEATURE_DEFINITIONS.length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 relative overflow-hidden shadow-xl">
        <div className="absolute -top-24 -right-24 w-72 h-72 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-md bg-purple-500/20 border border-purple-500/30 text-purple-300 font-extrabold text-[11px] uppercase tracking-wider flex items-center gap-1.5 shadow-sm">
                <SlidersHorizontal className="w-3.5 h-3.5 text-purple-400" />
                {isBn ? 'সুবিধা প্রবেশ ব্যবস্থাপনা' : 'Feature Access Management'}
              </span>
              <span className="text-xs text-slate-400 font-medium">
                {isBn ? 'প্রশাসক নিয়ন্ত্রণের স্তর' : 'Admin Control Level'}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
              <span>{isBn ? 'অ্যাকাউন্ট সুবিধা নিয়ন্ত্রণ' : 'Account Feature Control'}</span>
            </h2>
            <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
              {isBn ? 'নিবন্ধিত প্রতিটি ব্যবসায়ী অ্যাকাউন্টের জন্য মডিউল অনুমোদন বা সীমিত করুন। বন্ধ সুবিধা ওই অ্যাকাউন্টের নেভিগেশন ও ড্যাশবোর্ড থেকে লুকানো থাকবে; পরিবর্তন তাদের অ্যাকাউন্টে সংরক্ষিত হবে এবং পরের বার অ্যাপ খুললে কার্যকর হবে।' : "Grant or restrict modules for individual registered merchant accounts. Disabled features are hidden from that account's navigation and dashboard; the change is saved to their account and applies when they next load the app."}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <button
              onClick={handleSaveChanges}
              disabled={isSaving || isLoadingFeatures || !selectedUser}
              className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white rounded-xl font-extrabold text-xs flex items-center gap-2 shadow-lg shadow-purple-600/25 transition-all cursor-pointer"
            >
              {isSaving ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>{isBn ? 'ক্লাউডে সংরক্ষণ হচ্ছে...' : 'Saving to Cloud...'}</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>{isBn ? 'অনুমতি সংরক্ষণ করুন' : 'Save Permissions'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Notification message */}
        {saveNotification && (
          <div
            className={`mt-4 p-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-bold transition-all animate-fadeIn ${
              saveNotification.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
            }`}
          >
            {saveNotification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{saveNotification.message}</span>
          </div>
        )}
      </div>

      {/* Main Grid: User Selector Column + Features Control Column */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Account Selector (4 cols on lg) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-md">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-300 flex items-center gap-2">
                <Building className="w-4 h-4 text-purple-400" />
                <span>{isBn ? 'ব্যবসায়িক অ্যাকাউন্ট বেছে নিন' : 'Select Business Account'}</span>
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-purple-950 border border-purple-800/60 text-purple-300 font-mono text-[11px] font-bold">
                {allUsers.length} {isBn ? 'ব্যবহারকারী' : 'Users'}
              </span>
            </div>

            {/* Search Account input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder={isBn ? 'স্টোর, মালিক, ইমেইল দিয়ে খুঁজুন...' : 'Search by store, owner, email...'}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-purple-500 transition-colors"
              />
              {userSearch && (
                <button
                  onClick={() => setUserSearch('')}
                  className="text-slate-400 hover:text-white text-xs absolute right-3 top-1/2 -translate-y-1/2"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Account List */}
            <div className="space-y-2 max-h-[550px] overflow-y-auto custom-scrollbar pr-1">
              {filteredUsers.length === 0 ? (
                <div className="p-6 text-center text-slate-500 text-xs">
                  {isBn ? `"${userSearch}"-এর সঙ্গে মেলে এমন কোনো অ্যাকাউন্ট পাওয়া যায়নি` : `No accounts found matching "${userSearch}"`}
                </div>
              ) : (
                filteredUsers.map((u) => {
                  const isSelected = u.id === selectedUserId;
                  return (
                    <button
                      key={u.id}
                      onClick={() => {
                        setSelectedUserId(u.id);
                        if (onSelectUserFromParent) {
                          onSelectUserFromParent(u);
                        }
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-purple-950/60 border-purple-500/60 shadow-md shadow-purple-950/40 ring-1 ring-purple-500/30'
                          : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl font-black text-xs flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? 'bg-purple-600 text-white border-purple-400'
                              : 'bg-slate-800 text-purple-300 border-slate-700'
                          }`}
                        >
                          {u.ownerName ? u.ownerName.charAt(0).toUpperCase() : isBn ? 'ব' : 'U'}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-extrabold text-xs text-white truncate">
                            {u.brandName || u.ownerName || (isBn ? 'নামহীন স্টোর' : 'Unnamed Store')}
                          </h4>
                          <p className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                            <span>{u.ownerName}</span>
                            <span className="text-slate-600">•</span>
                            <span className="text-purple-400 font-semibold">{planLabel(u.subscriptionPlan)}</span>
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                        </div>
                      </div>

                      {isSelected && (
                        <div className="w-6 h-6 rounded-full bg-purple-600 text-white flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Features Management for Selected Account (8 cols on lg) */}
        <div className="lg:col-span-8 space-y-4">
          {selectedUser ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5 shadow-md">
              {/* Selected Account Profile Card */}
              <div className="bg-slate-950 border border-slate-800/90 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-purple-950 border border-purple-800/80 text-purple-300 font-black text-base flex items-center justify-center shrink-0 shadow-inner">
                    {selectedUser.ownerName ? selectedUser.ownerName.charAt(0).toUpperCase() : isBn ? 'ব' : 'U'}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-black text-base text-white">
                        {selectedUser.brandName || selectedUser.ownerName}
                      </h3>
                      <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[11px] font-extrabold uppercase border border-purple-500/30">
                        {isBn ? `${planLabel(selectedUser.subscriptionPlan)} প্ল্যান` : `${selectedUser.subscriptionPlan} Plan`}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-extrabold uppercase ${
                          selectedUser.status === 'blocked'
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : selectedUser.status === 'suspended'
                            ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                            : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        }`}
                      >
                        {statusLabel(selectedUser.status)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                      <span>{isBn ? 'মালিক:' : 'Owner:'} <strong className="text-slate-200">{selectedUser.ownerName}</strong></span>
                      <span className="text-slate-600">•</span>
                      <span>{isBn ? 'ইমেইল:' : 'Email:'} <span className="font-mono text-slate-300">{selectedUser.email}</span></span>
                      {selectedUser.mobile && (
                        <>
                          <span className="text-slate-600">•</span>
                          <span>{isBn ? 'ফোন:' : 'Phone:'} <span className="font-mono text-slate-300">{selectedUser.mobile}</span></span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Feature stats counter badge */}
                <div className="bg-slate-900 px-3.5 py-2 rounded-xl border border-slate-800 text-right shrink-0">
                  <div className="text-[11px] font-bold uppercase text-slate-400 tracking-wider">
                    {isBn ? 'সক্রিয় সুবিধা' : 'Active Features'}
                  </div>
                  <div className="text-base font-black text-purple-400 flex items-center justify-end gap-1">
                    <span>{enabledCount}</span>
                    <span className="text-xs text-slate-500 font-normal">/ {totalCount}</span>
                  </div>
                </div>
              </div>

              {/* Action Bar: Filter by Category + Search + Quick Bulk Actions */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                  {/* Category Filter Pills */}
                  <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1 text-xs">
                    {[
                      { id: 'all', label: isBn ? 'সব সুবিধা' : 'All Features' },
                      { id: 'core', label: isBn ? 'মূল ও এআই' : 'Core & AI' },
                      { id: 'sales', label: isBn ? 'পিওএস ও বিক্রয়' : 'POS & Sales' },
                      { id: 'inventory', label: isBn ? 'মজুদ' : 'Inventory' },
                      { id: 'finance', label: isBn ? 'অর্থ' : 'Finance' },
                      { id: 'management', label: isBn ? 'টিম ও বেতন' : 'Team & Payroll' },
                      { id: 'system', label: isBn ? 'স্টোর ও ব্যবস্থা' : 'Store & System' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => setSelectedCategory(cat.id as any)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                          selectedCategory === cat.id
                            ? 'bg-purple-600 text-white shadow-sm shadow-purple-600/30'
                            : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {/* Bulk Quick Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={handleEnableAll}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-400 hover:text-emerald-300 border border-slate-700 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                      title={isBn ? 'এই ব্যবসায়ীর সব মডিউল চালু করুন' : 'Enable all modules for this merchant'} aria-label={isBn ? 'এই ব্যবসায়ীর সব মডিউল চালু করুন' : 'Enable all modules for this merchant'}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{isBn ? 'সব চালু করুন' : 'Enable All'}</span>
                    </button>

                    <button
                      onClick={handleDisableAll}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-400 hover:text-rose-300 border border-slate-700 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                      title={isBn ? 'অপ্রয়োজনীয় মডিউল বন্ধ করুন' : 'Disable non-essential modules'} aria-label={isBn ? 'অপ্রয়োজনীয় মডিউল বন্ধ করুন' : 'Disable non-essential modules'}
                    >
                      <span>{isBn ? 'সব বন্ধ করুন' : 'Disable All'}</span>
                    </button>

                    <button
                      onClick={handleResetToDefault}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                      title={isBn ? 'মূল ব্যবস্থার অনুমতিতে ফেরত যান' : 'Reset to default system permissions'} aria-label={isBn ? 'মূল ব্যবস্থার অনুমতিতে ফেরত যান' : 'Reset to default system permissions'}
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-purple-400" />
                      <span>{isBn ? 'রিসেট' : 'Reset'}</span>
                    </button>
                  </div>
                </div>

                {/* Feature Keyword Search */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={featureSearch}
                    onChange={(e) => setFeatureSearch(e.target.value)}
                    placeholder={isBn ? 'নাম বা মূল শব্দ দিয়ে সুবিধার তালিকা ছাঁকুন...' : 'Filter features list by name, keyword...'}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              {/* Features List Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[600px] overflow-y-auto custom-scrollbar pr-1">
                {filteredFeatures.map((feat) => {
                  const Icon = feat.icon;
                  const isEnabled = (featuresState as any)[feat.key] !== false;

                  return (
                    <div
                      key={feat.key}
                      onClick={() => handleToggle(feat.key)}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 select-none ${
                        isEnabled
                          ? 'bg-slate-950/90 border-purple-500/40 hover:border-purple-500/70 shadow-sm'
                          : 'bg-slate-950/40 border-slate-800/60 opacity-60 hover:opacity-90'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-all ${
                            isEnabled
                              ? 'bg-purple-950 border-purple-700/60 text-purple-300'
                              : 'bg-slate-900 border-slate-800 text-slate-500'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className={`font-extrabold text-xs ${isEnabled ? 'text-white' : 'text-slate-400'}`}>
                              {isBn ? feat.nameBn || feat.name : feat.name}
                            </h4>
                          </div>
                          <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5 leading-relaxed">
                            {isBn ? feat.descriptionBn || feat.description : feat.description}
                          </p>
                        </div>
                      </div>

                      {/* Toggle switch switch button */}
                      <button
                        type="button"
                        aria-label={isBn ? `${feat.nameBn || feat.name} ${isEnabled ? 'বন্ধ করুন' : 'চালু করুন'}` : `${isEnabled ? 'Disable' : 'Enable'} ${feat.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggle(feat.key);
                        }}
                        className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1 border ${
                          isEnabled
                            ? 'bg-purple-600 border-purple-500'
                            : 'bg-slate-800 border-slate-700'
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white transition-transform transform shadow-md ${
                            isEnabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Sticky Action Footer */}
              <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                <div className="text-slate-400 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-purple-400" />
                  <span>
                    {isBn ? (
                      <>নিয়ম: <strong className="text-slate-200">অ্যাকাউন্টে সুবিধা চালু</strong> ∧ <strong className="text-slate-200">প্ল্যানে অনুমোদিত</strong> ∧ <strong className="text-slate-200">ভূমিকার অনুমতি</strong></>
                    ) : (
                      <>Rule: <strong className="text-slate-200">Account Feature Enabled</strong> ∧ <strong className="text-slate-200">Plan Allows</strong> ∧ <strong className="text-slate-200">Role Permission</strong></>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleSaveChanges}
                    disabled={isSaving || isLoadingFeatures}
                    className="px-5 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl font-extrabold text-xs flex items-center gap-2 shadow-lg shadow-purple-600/20 transition-all cursor-pointer"
                  >
                    {isSaving ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>{isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...'}</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{isBn ? 'অনুমতি সংরক্ষণ করুন' : 'Save Permissions'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center text-slate-500 space-y-3">
              <Building className="w-12 h-12 mx-auto opacity-30 text-purple-400" />
              <p className="font-bold text-slate-300">{isBn ? 'কোনো ব্যবসায়িক অ্যাকাউন্ট বাছাই করা হয়নি' : 'No Business Account Selected'}</p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {isBn ? 'অ্যাকাউন্টের সুবিধার অনুমতি দেখতে ও সাজাতে বাম তালিকা থেকে একজন নিবন্ধিত ব্যবসায়ী বেছে নিন।' : 'Please select a registered merchant from the left list to view and configure their account feature permissions.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
export default AccountFeatureControl;
