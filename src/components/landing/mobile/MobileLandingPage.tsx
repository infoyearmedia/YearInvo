import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../../../context/AppContext';
import { MainWebsiteLogo } from '../../common/MainWebsiteLogo';
import { usePlatformBranding } from '../usePlatformBranding';
import { getDisplayBrandName } from '../../../utils/brand';
import { Language } from '../../../types';
import { calculatePlanPricing, BillingCycle } from '../../../config/pricing';
import { getCurrencySymbol, normalizeCurrencyCode } from '../../../services/currencyService';
import {
  Bell,
  User,
  Menu,
  X,
  Zap,
  Home,
  ArrowRight,
  ShieldCheck,
  TrendingUp,
  Package,
  CreditCard,
  BarChart3,
  ShoppingCart,
  QrCode,
  CheckCircle2,
  Globe,
  DollarSign,
  Moon,
  Sun,
  Check,
  HelpCircle,
  ChevronDown,
  Mail,
  Phone,
  Building2,
  Lock,
  Award,
  BookOpen,
  Printer,
  Heart,
  ChevronRight,
  Activity,
  Layers,
  Boxes,
  Users,
  Truck,
  Smartphone,
  FileSpreadsheet,
} from 'lucide-react';

interface MobileLandingPageProps {
  onOpenLogin: () => void;
  onOpenSignup: (plan?: 'free' | 'pro' | 'premium') => void;
  onOpenDemo: () => void;
  onNavigateSection?: (sectionId: string) => void;
}

export const MobileLandingPage: React.FC<MobileLandingPageProps> = ({
  onOpenLogin,
  onOpenSignup,
  onOpenDemo,
}) => {
  const { settings, updateSettings, language, setLanguage, theme, toggleTheme, exchangeRates, convertMoney, displayCurrencySymbol } = useApp();
  const { siteBrandName, siteSubBrandName, siteLogoUrl } = usePlatformBranding();
  const isBn = language === 'bn';
  const displayCurrency = settings.currency || '৳';
  const isBDT = normalizeCurrencyCode(displayCurrency) === 'BDT';
  const symbol = getCurrencySymbol(displayCurrency);
  // Convert a BDT amount to the selected display currency using the same
  // live exchange rates as the pricing section (not just the symbol).
  const money = (bdtAmount: number) =>
    `${displayCurrencySymbol}${convertMoney(bdtAmount, 'BDT').toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

  // Mobile Drawer State
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('home');

  // Pricing State
  const [selectedPlanTab, setSelectedPlanTab] = useState<'free' | 'pro' | 'premium'>('pro');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');

  // FAQ State
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // Notification Toast State
  const [showNotificationToast, setShowNotificationToast] = useState(false);

  // Legal (Privacy / Terms) Modal State
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);


  // Smooth scroll handler for mobile section links
  const scrollToSection = (sectionId: string) => {
    setActiveSection(sectionId);
    setDrawerOpen(false);
    const element = document.getElementById(`mobile-${sectionId}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };


  const getPrice = (monthlyAmount: number) => {
    if (monthlyAmount === 0) return '0';
    const amount = billingCycle === 'yearly' ? Math.round(monthlyAmount * 10) : monthlyAmount;
    return amount.toLocaleString();
  };

  // Mobile Feature Items
  const features = [
    {
      id: 'quicksale',
      title: isBn ? 'কুইক সেল ও ক্যাশ কাউন্টার' : 'Quick Sale & Cash Register',
      desc: isBn
        ? 'মাত্র ৩ ক্লিকে ক্যাশ, কার্ড বা মোবাইল ব্যাংকিংয়ে সেল সম্পন্ন করুন। দ্রুততম ডিজিটাল কাস্টমার রসিদ।'
        : 'Process cash, card, or mobile wallet sales in 3 clicks with digital receipt generation.',
      icon: Zap,
      gradient: 'from-indigo-500 to-violet-500',
      badge: isBn ? 'ইনস্ট্যান্ট' : 'Instant',
    },
    {
      id: 'pos',
      title: isBn ? 'হাই-স্পীড POS বারকোড সিস্টেম' : 'High-Speed POS Terminal',
      desc: isBn
        ? 'বারকোড স্ক্যানার দিয়ে স্ক্যান করুন, ডিসকাউন্ট যুক্ত করুন এবং থার্মাল মেমো প্রিন্ট করুন।'
        : 'Scan barcodes with handheld hardware scanners and print thermal invoices instantly.',
      icon: ShoppingCart,
      gradient: 'from-sky-500 to-blue-600',
      badge: isBn ? 'POS প্রস্তুত' : 'POS Ready',
    },
    {
      id: 'product',
      title: isBn ? 'প্রোডাক্ট ও ভ্যারিয়েন্ট ক্যাটালগ' : 'Product & Variant Catalog',
      desc: isBn
        ? 'সাইজ, কালার, ক্যাটাগরি ও ব্র্যান্ড অনুযায়ী প্রোডাক্ট যুক্ত ও ট্র্যাক করুন।'
        : 'Manage items with custom SKU, category, brand, cost price, and selling price.',
      icon: Package,
      gradient: 'from-indigo-500 to-purple-600',
    },
    {
      id: 'stock',
      title: isBn ? 'স্মার্ট স্টক ও লো-স্টক অ্যালার্ট' : 'Smart Stock Reorder Alert',
      desc: isBn
        ? 'স্টক কমে গেলে বা শূন্য হলে সিস্টেম আপনাকে সতর্ক করবে।'
        : 'Automatic alerts when inventory reaches minimum reorder threshold.',
      icon: Boxes,
      gradient: 'from-amber-500 to-orange-600',
    },
    {
      id: 'barcode',
      title: isBn ? 'বারকোড ও QR স্টিকার প্রিন্টার' : 'Barcode Sticker Generator',
      desc: isBn
        ? 'Code128 স্টিকারে প্রোডাক্টের নাম ও প্রাইস জেনারেট করে থার্মাল প্রিন্টারে প্রিন্ট করুন।'
        : 'Generate Code128 barcodes with store name & price for thermal sticker rolls.',
      icon: QrCode,
      gradient: 'from-purple-500 to-pink-600',
      badge: isBn ? 'থার্মাল প্রিন্ট' : 'Thermal Print',
    },
    {
      id: 'reports',
      title: isBn ? 'সেলস ও প্রফিট রিপোর্ট' : 'Sales & Profit Reports',
      desc: isBn
        ? 'দৈনিক ও মাসিক অটোম্যাটিক বিক্রি, খরচ এবং নিট লাভের বিস্তারিত হিসাব।'
        : 'Sales summaries, cost of goods sold, and net profit analytics, with CSV export.',
      icon: FileSpreadsheet,
      gradient: 'from-emerald-500 to-teal-600',
    },
    {
      id: 'customers',
      title: isBn ? 'কাস্টমার ডিরেক্টরি ও বাকি খাতা' : 'Customer Due Khata Ledger',
      desc: isBn
        ? 'গ্রাহকদের বকেয়ার হিসাব ও ডিজিটাল পেমেন্ট ট্র্যাকিং।'
        : 'Track customer ledger, pending due balance, and partial payment history.',
      icon: Users,
      gradient: 'from-teal-500 to-[#10B981]',
    },
    {
      id: 'mobile',
      title: isBn ? '১০০% মোবাইল সাশ ড্যাশবোর্ড' : '100% Mobile SaaS App',
      desc: isBn
        ? 'স্মার্টফোন থেকে এক হাতেই পুরো দোকান পরিচালনা ও ক্লাউড সিঙ্ক।'
        : 'Optimized touch interface designed for mobile phones on the go.',
      icon: Smartphone,
      gradient: 'from-violet-500 to-indigo-500',
      badge: isBn ? 'মোবাইলের জন্য উপযোগী' : 'Mobile Optimized',
    },
  ];

  const getPlanPricing = (planId: string) => {
    if (planId === 'free') {
      return {
        amount: isBDT ? (isBn ? '৳০' : '৳0') : `${symbol}0`,
        note: isBn ? '৩০ দিনের জন্য ফ্রি' : 'Free for 30 Days',
        subtext: isBn ? 'ফ্রি ট্রায়াল' : '30-Day Free Trial',
      };
    }

    const plan = planId === 'pro' ? 'Pro' : 'Premium';
    const calculated = calculatePlanPricing(
      plan,
      billingCycle,
      isBDT,
      displayCurrency,
      exchangeRates,
      language
    );

    let note = '';
    let subtext = '';

    if (billingCycle === 'monthly') {
      note = isBn ? '/মাস' : '/month';
      subtext = isBDT
        ? (planId === 'pro' ? (isBn ? 'নিয়মিত মাসিক প্ল্যান' : 'Standard Monthly Plan') : (isBn ? 'সম্পূর্ণ POS ও টিম সুবিধা' : 'Full POS & Team Power'))
        : (isBn ? 'স্ট্যান্ডার্ড মাসিক বিলিং' : 'Standard monthly billing');
    } else if (billingCycle === 'six_months') {
      note = isBn ? '/৬ মাস' : '/6 months';
      subtext = isBn
        ? `${calculated.effectiveMonthlyFormatted}/মাস হিসেবে গণনা`
        : `Equivalent to ${calculated.effectiveMonthlyFormatted}/mo`;
    } else if (billingCycle === 'yearly') {
      note = isBn ? '/বছর' : '/year';
      subtext = isBn
        ? `${calculated.effectiveMonthlyFormatted}/মাস হিসেবে গণনা`
        : `Equivalent to ${calculated.effectiveMonthlyFormatted}/mo`;
    } else if (billingCycle === 'five_year') {
      note = isBn ? '/৫ বছর' : '/5 years';
      subtext = isBn
        ? `${calculated.effectiveMonthlyFormatted}/মাস (৬০ মাসের মোট প্যাকেজ)`
        : `Equivalent to ${calculated.effectiveMonthlyFormatted}/mo (60-mo bundle)`;
    }

    return {
      amount: calculated.totalFormatted,
      note,
      subtext,
    };
  };

  // Mobile Pricing Tiers
  const pricingPlans = [
    {
      id: 'free',
      name: isBn ? 'ফ্রি' : 'Free',
      badge: isBn ? '৩০ দিন ফ্রি' : '30-Day Free Trial',
      desc: isBn ? 'ছোট ব্যবসার জন্য ৩০ দিনের ফ্রি ট্রায়াল' : 'Perfect for small retail shops with 30-day free trial',
      features: [
        isBn ? '১টি দোকান' : '1 Store',
        isBn ? 'সর্বোচ্চ ৫টি প্রোডাক্ট' : 'Up to 5 Products',
        isBn ? 'কাস্টমার বাকি খাতা' : 'Customer Due Ledger',
        isBn ? 'ক্লাউড সিঙ্ক' : 'Cloud Sync',
      ],
      buttonText: isBn ? 'ফ্রি শুরু করুন' : 'Start Free',
      popular: false,
    },
    {
      id: 'pro',
      name: 'Pro',
      badge: isBn ? 'সবচেয়ে জনপ্রিয়' : 'MOST POPULAR',
      desc: isBn ? 'আনলিমিটেড প্রোডাক্ট ও অ্যাডভান্সড রিপোর্ট' : 'Best for growing retail stores with unlimited inventory',
      features: [
        isBn ? '১টি দোকান' : '1 Store',
        isBn ? 'আনলিমিটেড প্রোডাক্ট ও ভ্যারিয়েন্ট' : 'Unlimited Products & Variants',
        isBn ? 'কাস্টমার বাকি খাতা' : 'Customer Due Ledger',
        isBn ? 'ক্লাউড সিঙ্ক' : 'Cloud Sync',
        isBn ? 'থার্মাল মেমো ইনভয়েস প্রিন্ট' : 'Thermal Invoice Printing',
        isBn ? 'কাস্টমার ও সাপ্লায়ার বাকি খাতা' : 'Customer & Supplier Ledger',
        isBn ? 'স্টক ও মেয়াদোত্তীর্ণ অ্যালার্ট' : 'Stock & Expiry Alerts',
      ],
      buttonText: isBn ? 'প্রো প্ল্যানে যোগ দিন' : 'Get Started Pro',
      popular: true,
    },
    {
      id: 'premium',
      name: 'Premium',
      badge: isBn ? 'সুপারস্টার' : 'PREMIUM',
      desc: isBn ? 'বড় দোকান ও সুপারমার্কেটের জন্য' : 'For high-volume supermarkets & large stores',
      features: [
        isBn ? 'সম্পূর্ণ POS কাউন্টার ও টিম রোল' : 'Full POS Counter & Team Roles',
        isBn ? 'আনলিমিটেড প্রোডাক্ট ও ভ্যারিয়েন্ট' : 'Unlimited Products & Variants',
        isBn ? 'স্ট্যান্ডার্ড POS ক্যাশ কাউন্টার' : 'Standard POS Checkout Terminal',
        isBn ? 'কাস্টমার বাকি খাতা' : 'Customer Due Ledger',
        isBn ? 'ক্লাউড সিঙ্ক' : 'Cloud Sync',
        isBn ? 'হাই-স্পীড বারকোড স্টিকার প্রিন্ট' : 'High-Speed Barcode Label Printing',
        isBn ? 'থার্মাল মেমো ইনভয়েস প্রিন্ট' : 'Thermal Invoice Printing',
        isBn ? 'কাস্টমার ও সাপ্লায়ার বাকি খাতা' : 'Customer & Supplier Ledger',
        isBn ? 'স্টক ও মেয়াদোত্তীর্ণ অ্যালার্ট' : 'Stock & Expiry Alerts',
        isBn ? 'মাল্টি-স্টাফ ম্যানেজার রোলস' : 'Multi-Staff Manager Roles',
        isBn ? 'এআই স্মার্ট লাভ ও ইনভেন্টরি প্রিডিক্টর (শীঘ্রই আসছে)' : 'AI Profit & Sales Predictor (coming soon)',
        isBn ? 'কাস্টম লোগো ও ইনভয়েস ব্র্যান্ডিং' : 'Custom Logo & Invoice Branding',
        isBn ? 'ইমেইল সাপোর্ট' : 'Email Support',
      ],
      buttonText: isBn ? 'প্রিমিয়াম প্ল্যান বেছে নিন' : 'Get Started Premium',
      popular: false,
    },
  ];

  // Mobile FAQs
  const faqs = [
    {
      q: isBn ? 'YearInvo কি ফোনে ভালো কাজ করে?' : 'Does YearInvo work on smartphones?',
      a: isBn
        ? 'হ্যাঁ! এটি ১০০% মোবাইল ফ্রেন্ডলি। আপনি যেকোনো অ্যানড্রয়েড বা আইফোনের ব্রাউজার থেকে অ্যাপের মতো চালাতে পারবেন।'
        : 'Yes! YearInvo is fully optimized for mobile devices with a touch-friendly interface for one-handed operation.',
    },
    {
      q: isBn ? 'বারকোড স্ক্যান করা কি ফোনে সম্ভব?' : 'Can I print barcodes from my mobile phone?',
      a: isBn
        ? 'হ্যাঁ, মোবাইল বা ল্যাপটপে থার্মাল প্রিন্টার কানেক্ট করে সহজেই Code128 বারকোড ও ইনভয়েস প্রিন্ট করতে পারবেন।'
        : 'Yes, you can generate Code128 thermal sticker labels and print directly to thermal receipt printers.',
    },
    {
      q: isBn ? 'ডাটা কি হারিয়ে যাবে?' : 'Is my store data safe in the cloud?',
      a: isBn
        ? 'না, আপনার হিসাব সুপাবেস ক্লাউড ডাটাবেসে আপনার অ্যাকাউন্টের সাইন-ইনের পেছনে সংরক্ষিত থাকে, ডিভাইসে লোকাল ক্যাশও থাকে।'
        : 'Your store data is saved to Supabase cloud storage behind your account sign-in, with a local cache on your device.',
    },
    {
      q: isBn ? 'ফ্রি ট্রায়ালের জন্য কি ক্রেডিট কার্ড লাগবে?' : 'Do I need a credit card for the free trial?',
      a: isBn
        ? 'না, ৩০ দিনের ফ্রি ট্রায়াল শুরু করতে কোনো ক্রেডিট কার্ড বা পেমেন্ট তথ্য লাগে না।'
        : 'No. You can start the 30-day free trial without any credit card or payment details.',
    },
    {
      q: isBn ? 'পরে কি প্ল্যান পরিবর্তন করা যাবে?' : 'Can I change my plan later?',
      a: isBn
        ? 'হ্যাঁ, যেকোনো সময় আপনার স্টোর ড্যাশবোর্ড থেকে ফ্রি থেকে Pro বা Premium প্ল্যানে উন্নীত হতে পারবেন।'
        : 'Yes, you can upgrade or change your plan at any time directly from your store dashboard.',
    },
    {
      q: isBn ? 'কোন কোন পেমেন্ট মাধ্যম সমর্থিত?' : 'Which payment methods are supported?',
      a: isBn
        ? 'বাংলাদেশে বিকাশ, নগদ বা রকেটে — তিনটিই 01915181309 নম্বরে — ম্যানুয়াল পেমেন্ট করে লেনদেন আইডি জমা দিন; যাচাইয়ের পর প্ল্যান চালু হবে। ব্যাংক ও আন্তর্জাতিক কার্ড চেকআউট শীঘ্রই আসছে — সাহায্যের জন্য yearinvo@gmail.com এ ইমেইল করুন।'
        : 'In Bangladesh you can pay manually via bKash, Nagad or Rocket — all on 01915181309 — and submit your Transaction ID; we verify it and activate your plan. Bank transfer and international card checkout are coming soon — email yearinvo@gmail.com for help.',
    },
  ];

  return (
    <div className="w-full min-h-screen bg-[#e9e7e0] dark:bg-[#09090b] text-slate-900 dark:text-slate-100 font-sans relative overflow-x-clip pb-12 selection:bg-indigo-500 selection:text-white">
      
      {/* ========================================================= */}
      {/* 1. NEW CLEAN MOBILE HEADER                                 */}
      {/* ========================================================= */}
      <header className="sticky top-0 z-40 w-full bg-[#101c36]/95 dark:bg-[#09090b]/90 backdrop-blur-md border-b border-white/10 dark:border-slate-800/90 px-4 h-14 flex items-center justify-between shadow-2xs">
        
        {/* Left Side: Brand Logo & Name */}
        <div
          onClick={() => scrollToSection('home')}
          className="flex items-center gap-2 cursor-pointer shrink-0 active:scale-95 transition-transform"
        >
          <MainWebsiteLogo
            size={28}
            customUrl={siteLogoUrl}
            siteName={siteBrandName}
            subName={siteSubBrandName}
          />
          <div className="flex flex-col">
            <div className="flex items-center gap-1">
              <span className="font-black text-sm text-white tracking-tight leading-none">
                {siteBrandName}
              </span>
              <span className="text-[8px] font-extrabold px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-200 border border-indigo-400/40">
                POS
              </span>
            </div>
            <span className="text-[11px] font-bold text-slate-300 leading-tight">
              {siteSubBrandName}
            </span>
          </div>
        </div>

        {/* Right Side: Notification Icon + Profile/Login Icon + Menu Icon */}
        <div className="flex items-center gap-2 shrink-0">
          
          {/* Notification Icon */}
          <button
            onClick={() => setShowNotificationToast(!showNotificationToast)}
            className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-slate-200 relative active:scale-90 transition-transform cursor-pointer"
            title={isBn ? 'নোটিফিকেশন' : 'Notifications'} aria-label={isBn ? 'নোটিফিকেশন' : 'Notifications'}
          >
            <Bell className="w-4 h-4" />
          </button>

          {/* Profile / Login Quick Icon */}
          <button
            onClick={onOpenLogin}
            className="w-9 h-9 rounded-xl bg-indigo-500/20 text-indigo-200 border border-indigo-400/40 flex items-center justify-center font-bold active:scale-90 transition-transform cursor-pointer"
            title={isBn ? 'স্টোরে লগইন করুন' : 'Login to Store'} aria-label={isBn ? 'স্টোরে লগইন করুন' : 'Login to Store'}
          >
            <User className="w-4 h-4" />
          </button>

          {/* Menu Icon (☰) */}
          <button
            onClick={() => setDrawerOpen(true)}
            className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center active:scale-90 transition-transform shadow-md shadow-indigo-600/30 cursor-pointer"
            title={isBn ? 'মেনু খুলুন' : 'Open Menu'} aria-label={isBn ? 'মেনু খুলুন' : 'Open Menu'}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Notification Panel — honest empty state: no account is signed in,
          so there are no notifications yet (no fake alerts invented) */}
      <AnimatePresence>
        {showNotificationToast && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="fixed top-16 right-4 left-4 z-50 p-3.5 bg-slate-900 text-white rounded-2xl border border-slate-800 shadow-2xl flex items-center justify-between text-xs backdrop-blur-md"
          >
            <div className="flex items-center gap-2.5">
              <Bell className="w-4 h-4 text-slate-400 shrink-0" />
              <div>
                <p className="font-bold text-white">{isBn ? 'নোটিফিকেশন' : 'Notifications'}</p>
                <p className="text-[11px] text-slate-400">
                  {isBn
                    ? 'কোনো নতুন নোটিফিকেশন নেই। স্টোরে লগইন করলে স্টক ও বকেয়া অ্যালার্ট এখানে দেখাবে।'
                    : 'No new notifications. Sign in to your store to see stock and due alerts here.'}
                </p>
              </div>
            </div>
            <button
              onClick={() => setShowNotificationToast(false)}
              className="p-1 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* 2. MOBILE DRAWER MENU                                     */}
      {/* ========================================================= */}
      <AnimatePresence>
        {drawerOpen && (
          <>
            {/* Backdrop Overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm"
            />

            {/* Slide-In Side Drawer */}
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="fixed top-0 right-0 bottom-0 z-50 w-full max-w-[320px] bg-white dark:bg-[#0c0c0e] border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between overflow-y-auto p-5"
            >
              <div className="space-y-6">
                
                {/* Drawer Top Header */}
                <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <MainWebsiteLogo
                      size={28}
                      customUrl={siteLogoUrl}
                      siteName={siteBrandName}
                      subName={siteSubBrandName}
                    />
                    <div>
                      <h3 className="font-black text-sm text-slate-900 dark:text-white">
                        {siteBrandName}
                      </h3>
                      <p className="text-[11px] font-bold text-slate-400">
                        {siteSubBrandName}
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => setDrawerOpen(false)}
                    className="p-2 rounded-xl bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Navigation Links */}
                <div className="space-y-1">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 px-2 mb-2">
                    {isBn ? 'মেনু লিংক' : 'NAVIGATION'}
                  </p>

                  {[
                    { id: 'home', label: isBn ? 'হোম' : 'Home', icon: Home },
                    { id: 'features', label: isBn ? 'ফিচারসমূহ' : 'Features', icon: Zap },
                    { id: 'pricing', label: isBn ? 'সাবস্ক্রিপশন প্ল্যান' : 'Subscription', icon: DollarSign },
                    { id: 'about', label: isBn ? 'আমাদের কথা' : 'About', icon: Building2 },
                    { id: 'support', label: isBn ? 'সাপোর্ট ও সাহায্য' : 'Support', icon: HelpCircle },
                    { id: 'contact', label: isBn ? 'যোগাযোগ' : 'Contact', icon: Mail },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => scrollToSection(item.id)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          activeSection === item.id
                            ? 'bg-indigo-500/10 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400 border border-indigo-500/20'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Icon className="w-4 h-4 text-indigo-500" />
                          <span>{item.label}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      </button>
                    );
                  })}
                </div>

                {/* Organized Settings & Controls Section */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 px-2">
                    {isBn ? 'সেটিংস ও প্রেফারেন্স' : 'SETTINGS & PREFERENCES'}
                  </p>

                  {/* Language Selector */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-bold">
                      <Globe className="w-4 h-4 text-indigo-500" />
                      <span>{isBn ? 'ভাষা' : 'Language'}</span>
                    </div>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as Language)}
                      className="bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs font-extrabold py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-800 focus:outline-none cursor-pointer"
                    >
                      <option value="bn">BN (বাংলা)</option>
                      <option value="en">EN (English)</option>
                      <option value="ar">AR (عربي)</option>
                      <option value="hi">HI (हिंदी)</option>
                      <option value="ur">UR (اردو)</option>
                    </select>
                  </div>

                  {/* Currency Selector */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-bold">
                      <DollarSign className="w-4 h-4 text-emerald-500" />
                      <span>{isBn ? 'মুদ্রা' : 'Currency'}</span>
                    </div>
                    <select
                      value={settings.currency || '৳'}
                      onChange={(e) => updateSettings({ currency: e.target.value })}
                      className="bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-xs font-extrabold py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-800 focus:outline-none cursor-pointer"
                    >
                      <option value="৳">৳ BDT</option>
                      <option value="$">$ USD</option>
                      <option value="€">€ EUR</option>
                      <option value="د.إ">د.إ AED</option>
                      <option value="₹">₹ INR</option>
                      <option value="Rs">Rs PKR</option>
                      <option value="¥">¥ JPY</option>
                      <option value="£">£ GBP</option>
                      <option value="﷼">﷼ SAR</option>
                    </select>
                  </div>

                  {/* Light / Dark Mode Toggle */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                    <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 font-bold">
                      {theme === 'light' ? (
                        <Moon className="w-4 h-4 text-slate-700" />
                      ) : (
                        <Sun className="w-4 h-4 text-amber-400" />
                      )}
                      <span>{theme === 'light' ? (isBn ? 'হালকা থিম' : 'Light Theme') : (isBn ? 'গাঢ় থিম' : 'Dark Theme')}</span>
                    </div>

                    <button
                      onClick={toggleTheme}
                      className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-black uppercase cursor-pointer"
                    >
                      {theme === 'light' ? (isBn ? 'গাঢ় করুন' : 'Switch Dark') : (isBn ? 'হালকা করুন' : 'Switch Light')}
                    </button>
                  </div>

                </div>

              </div>

              {/* Bottom Action Buttons inside Drawer */}
              <div className="pt-6 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <button
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenLogin();
                  }}
                  className="w-full py-3 rounded-2xl bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 text-slate-900 dark:text-white font-bold text-xs border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{isBn ? 'লগইন' : 'Login'}</span>
                </button>

                <button
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenSignup();
                  }}
                  className="w-full py-3.5 rounded-2xl bg-indigo-600 text-white font-black text-xs shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{isBn ? 'ফ্রি শুরু করুন' : 'Start Free'}</span>
                </button>
              </div>

            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ========================================================= */}
      {/* 3. HERO SECTION (Mobile First)                             */}
      {/* ========================================================= */}
      <section id="mobile-home" className="pt-6 pb-10 px-4 space-y-6 relative overflow-hidden">
        
        {/* Background Subtle Gradient Blobs */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-72 bg-gradient-to-b from-indigo-500/15 via-violet-500/5 to-transparent blur-2xl pointer-events-none -z-10 rounded-full" />

        {/* Top Highlight Badge */}
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 text-[11px] font-black border border-indigo-500/20 shadow-2xs">
          <Zap className="w-3 h-3 text-amber-500 fill-amber-500 animate-pulse shrink-0" />
          <span>{isBn ? '৩০ দিনের ফ্রি ট্রায়াল • ক্লাউড ইনভেন্টরি' : '30-DAY FREE TRIAL • CLOUD POS'}</span>
        </div>

        {/* Small Illustration Graphic */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xl relative overflow-hidden space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="flex items-center gap-1.5 text-slate-900 dark:text-white">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping inline-block" />
              {isBn ? 'লাইভ POS ক্যাশ কাউন্টার' : 'Live POS Cash Terminal'}
            </span>
            <span className="text-indigo-600 dark:text-indigo-400 font-extrabold">{money(2450)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px] font-extrabold">
            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-400 uppercase text-[8px] block">{isBn ? 'আজকের বিক্রি' : 'Today Sales'}</span>
              <span className="text-slate-900 dark:text-white text-xs">{money(48500)}</span>
            </div>

            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="text-slate-400 uppercase text-[8px] block">{isBn ? 'নিট লাভ' : 'Net Profit'}</span>
              <span className="text-indigo-600 dark:text-indigo-400 text-xs">{money(9350)}</span>
            </div>
          </div>
        </div>

        {/* Headline */}
        <div className="space-y-2.5 text-left">
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight leading-snug">
            {isBn ? (
              <>
                আধুনিক খুচরা দোকানের <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-violet-600">
                  স্মার্ট POS ও ইনভেন্টরি
                </span>
              </>
            ) : (
              <>
                Modern Retail POS &amp; <br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-violet-600">
                  Smart Inventory
                </span>
              </>
            )}
          </h1>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
            {isBn
              ? 'দ্রুত বিলিং, অটো স্টক অ্যালার্ট, বকেয়া খাতা ট্র্যাকিং ও থার্মাল বারকোড প্রিন্ট — এক হাত দিয়েই মোবাইল থেকে পরিচালনা করুন।'
              : 'Fast POS billing, automatic stock alerts, customer due khata, and thermal barcode stickers — accessible from any smartphone.'}
          </p>
        </div>

        {/* CTA Buttons (Vertical Stack for Mobile Thumbs) */}
        <div className="space-y-2.5 pt-1">
          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={onOpenSignup}
            className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl text-xs shadow-lg shadow-indigo-600/30 flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{isBn ? 'ফ্রি শুরু করুন' : 'Start Free'}</span>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={onOpenDemo}
            className="w-full py-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-bold rounded-2xl text-xs flex items-center justify-center gap-2 cursor-pointer shadow-2xs"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>{isBn ? 'লাইভ ডেমো ও লগইন' : 'Explore Live Demo'}</span>
          </motion.button>
        </div>

        {/* Quick Stats Grid — honest highlights (no unverifiable claims) */}
        <div className="grid grid-cols-3 gap-2 pt-2">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 text-center">
            <p className="text-base font-black text-slate-900 dark:text-white">{isBn ? '৩০ দিন' : '30 Days'}</p>
            <p className="text-[11px] font-bold text-slate-400 uppercase">{isBn ? 'ফ্রি ট্রায়াল' : 'Free Trial'}</p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 text-center">
            <p className="text-base font-black text-indigo-600 dark:text-indigo-400">5</p>
            <p className="text-[11px] font-bold text-slate-400 uppercase">{isBn ? 'ফ্রি প্রোডাক্ট' : 'Free Products'}</p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 text-center">
            <p className="text-base font-black text-emerald-500">3</p>
            <p className="text-[11px] font-bold text-slate-400 uppercase">{isBn ? 'প্ল্যান' : 'Plans'}</p>
          </div>
        </div>

        {/* Works with your hardware */}
        <p className="text-center text-[11px] font-bold text-slate-400 pt-1">
          {isBn
            ? 'চলে যার সাথে: থার্মাল প্রিন্টার • A4 • বারকোড স্ক্যানার • লেবেল প্রিন্টার'
            : 'Works with: Thermal printers • A4 • Barcode scanners • Label printers'}
        </p>

      </section>

      {/* ========================================================= */}
      {/* 4. FEATURES (Mobile Vertical Scroll)                      */}
      {/* ========================================================= */}
      <section id="mobile-features" className="py-8 px-4 bg-slate-100/70 dark:bg-slate-950/80 border-y border-slate-200 dark:border-slate-800/80 space-y-5">
        
        <div className="space-y-1 text-center">
          <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 text-[11px] font-black uppercase tracking-wider border border-indigo-500/20">
            {isBn ? 'স্মার্ট ফিচারসমূহ' : 'MOBILE FEATURES'}
          </span>
          <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
            {isBn ? 'দোকানের সবকিছু এক জায়গায়' : 'Everything Needed for Your Store'}
          </h2>
        </div>

        {/* Vertical Stack of Feature Cards */}
        <div className="space-y-3">
          {features.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.id}
                className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 flex items-start gap-3.5 shadow-xs"
              >
                <div
                  className={`w-11 h-11 rounded-xl bg-gradient-to-tr ${feat.gradient} text-white flex items-center justify-center shrink-0 shadow-sm`}
                >
                  <Icon className="w-5 h-5" />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      {feat.title}
                    </h3>
                    {feat.badge && (
                      <span className="px-2 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-[8px] font-black uppercase text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        {feat.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    {feat.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

      </section>

      {/* ========================================================= */}
      {/* 5. PRICING (Mobile Focused Card View)                      */}
      {/* ========================================================= */}
      <section id="mobile-pricing" className="py-8 px-4 space-y-5">
        
        <div className="space-y-2 text-center">
          <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 text-[11px] font-black uppercase tracking-wider border border-indigo-500/20">
            {isBn ? 'প্রাইসিং প্ল্যান' : 'PRICING TIERS'}
          </span>
          <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
            {isBn ? 'সাশ্রয়ী সাবস্ক্রিপশন প্ল্যান' : 'Affordable SaaS Plans'}
          </h2>

          {/* Billing Cycle Toggle */}
          <div className="inline-flex items-center bg-slate-200 dark:bg-slate-900 p-1 rounded-xl border border-slate-300 dark:border-slate-800 text-[11px] gap-0.5">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`px-2.5 py-1 font-black rounded-lg cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {isBn ? 'মাসিক' : 'Monthly'}
            </button>
            <button
              onClick={() => setBillingCycle('six_months')}
              className={`px-2.5 py-1 font-black rounded-lg cursor-pointer flex items-center gap-1 ${
                billingCycle === 'six_months'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <span>{isBn ? '৬ মাস' : '6-Mo'}</span>
              <span className="px-1 py-0.2 rounded bg-amber-400 text-slate-950 text-[8px] font-black">
                {isBn ? '১০% ছাড়' : '10%'}
              </span>
            </button>
            <button
              onClick={() => setBillingCycle('yearly')}
              className={`px-2.5 py-1 font-black rounded-lg cursor-pointer flex items-center gap-1 ${
                billingCycle === 'yearly'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <span>{isBn ? '১ বছর' : '1-Yr'}</span>
              <span className="px-1 py-0.2 rounded bg-amber-400 text-slate-950 text-[8px] font-black">
                {isBn ? '১৫% ছাড়' : '15%'}
              </span>
            </button>
            <button
              onClick={() => setBillingCycle('five_year')}
              className={`px-2.5 py-1 font-black rounded-lg cursor-pointer flex items-center gap-1 ${
                billingCycle === 'five_year'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <span>{isBn ? '৫ বছর' : '5-Yr'}</span>
              <span className="px-1 py-0.2 rounded bg-amber-400 text-slate-950 text-[8px] font-black">
                {isBn ? '২৫% ছাড়' : '25%'}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Plan Tab Buttons */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs font-black">
          <button
            onClick={() => setSelectedPlanTab('free')}
            className={`py-2 rounded-xl transition-all cursor-pointer text-center ${
              selectedPlanTab === 'free'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {isBn ? 'ফ্রি' : 'Free'}
          </button>
          <button
            onClick={() => setSelectedPlanTab('pro')}
            className={`py-2 rounded-xl transition-all cursor-pointer text-center relative ${
              selectedPlanTab === 'pro'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Pro 🔥
          </button>
          <button
            onClick={() => setSelectedPlanTab('premium')}
            className={`py-2 rounded-xl transition-all cursor-pointer text-center ${
              selectedPlanTab === 'premium'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Premium
          </button>
        </div>

        {/* Display Single Active Mobile Plan Card */}
        {pricingPlans
          .filter((p) => p.id === selectedPlanTab)
          .map((plan) => {
            const pricingInfo = getPlanPricing(plan.id);
            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.25 }}
                className={`bg-white dark:bg-slate-900 rounded-3xl p-5 border-2 ${
                  plan.popular ? 'border-indigo-600 shadow-xl' : 'border-slate-200 dark:border-slate-800'
                } space-y-4`}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-black uppercase text-indigo-600 dark:text-indigo-400 block">
                      {plan.badge}
                    </span>
                    <h3 className="text-lg font-black text-slate-900 dark:text-white">{plan.name}</h3>
                  </div>

                  <div className="text-right">
                    <span className="text-2xl font-black text-slate-900 dark:text-white">
                      {pricingInfo.amount}
                    </span>
                    <span className="text-[11px] font-bold text-slate-400 block">{pricingInfo.note}</span>
                    {pricingInfo.subtext && (
                      <span className="text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400 block mt-0.5">
                        {pricingInfo.subtext}
                      </span>
                    )}
                  </div>
                </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-normal">{plan.desc}</p>

              {/* Checklist */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-[11px] font-black uppercase text-slate-400">{isBn ? 'প্ল্যানের সুবিধাসমূহ:' : 'Included Features:'}</p>
                {plan.features.map((feat, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>

              <button
                onClick={() => onOpenSignup(plan.id as 'free' | 'pro' | 'premium')}
                className={`w-full py-3.5 rounded-2xl font-black text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  plan.popular
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
                    : 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                }`}
              >
                <span>{plan.buttonText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}

      </section>

      {/* ========================================================= */}
      {/* 6. ABOUT (Compact Mobile Section)                          */}
      {/* ========================================================= */}
      <section id="mobile-about" className="py-8 px-4 bg-slate-100/70 dark:bg-slate-950/80 border-y border-slate-200 dark:border-slate-800/80 space-y-4">
        <div className="space-y-1">
          <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 text-[11px] font-black uppercase tracking-wider border border-indigo-500/20">
            {isBn ? 'পরিচিতি' : 'ABOUT US'}
          </span>
          <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
            {isBn ? 'Year Media-এর YearInvo' : 'YearInvo by Year Media'}
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed font-normal">
            {isBn
              ? 'YearInvo হলো খুচরা দোকানদার ও মার্চেন্টদের জন্য একটি আধুনিক ক্লাউড সফটওয়্যার, যা কেনাবেচা, ইনভেন্টরি, বারকোড স্টিকার প্রিন্ট ও বকেয়া খাতাকে শতভাগ সহজ করে দেয়।'
              : 'YearInvo by Year Media is a cloud POS and inventory management platform designed for retail merchants.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
            <Lock className="w-4 h-4 text-indigo-500" />
            <h4 className="font-bold text-slate-900 dark:text-white">{isBn ? 'ক্লাউডে সুরক্ষিত' : 'Cloud Encrypted'}</h4>
            <p className="text-[11px] text-slate-400">{isBn ? 'সুপাবেস দ্বারা পরিচালিত' : 'Supabase Powered'}</p>
          </div>

          <div className="bg-white dark:bg-slate-900 p-3 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-1">
            <Award className="w-4 h-4 text-amber-500" />
            <h4 className="font-bold text-slate-900 dark:text-white">{isBn ? 'আলাদা যন্ত্র লাগে না' : 'Zero Hardware'}</h4>
            <p className="text-[11px] text-slate-400">{isBn ? 'যেকোনো ফোনে চলে' : 'Runs on any Phone'}</p>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* 7. SUPPORT (Compact FAQ & Contact Mobile Section)           */}
      {/* ========================================================= */}
      <section id="mobile-support" className="py-8 px-4 space-y-5">
        
        <div className="space-y-1">
          <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 text-[11px] font-black uppercase tracking-wider border border-indigo-500/20">
            {isBn ? 'সাহায্য কেন্দ্র' : 'HELP & FAQ'}
          </span>
          <h2 className="text-xl font-black text-slate-900 dark:text-white tracking-tight">
            {isBn ? 'সাধারণ প্রশ্ন ও কন্টাক্ট' : 'Frequently Asked Questions'}
          </h2>
        </div>

        {/* FAQs */}
        <div className="space-y-2">
          {faqs.map((faq, i) => {
            const isOpen = openFaqIndex === i;
            return (
              <div
                key={i}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden text-xs"
              >
                <button
                  onClick={() => setOpenFaqIndex(isOpen ? null : i)}
                  className="w-full p-3.5 text-left font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span>{faq.q}</span>
                  <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="px-3.5 pb-3.5 pt-1 text-slate-600 dark:text-slate-400 text-[11px] border-t border-slate-100 dark:border-slate-800">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Contact — email only (no in-app form; messages go by email) */}
        <div id="mobile-contact" className="bg-slate-100/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <h3 className="text-xs font-black text-slate-900 dark:text-white">
            {isBn ? 'মেসেজ পাঠান' : 'Quick Message Support'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {isBn
              ? 'আপনার প্রশ্ন ইমেইলে লিখুন — আপনার মেইল অ্যাপটি খুলে যাবে।'
              : 'Write to us by email — this opens your mail app with our support address filled in.'}
          </p>
          <a
            href="mailto:yearinvo@gmail.com?subject=YearInvo%20Support%20Request"
            className="w-full py-2.5 bg-indigo-600 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{isBn ? 'ইমেইল করুন — yearinvo@gmail.com' : 'Email Us — yearinvo@gmail.com'}</span>
          </a>
        </div>

      </section>

      {/* ========================================================= */}
      {/* 8. MOBILE FOOTER                                          */}
      {/* ========================================================= */}
      <footer className="mt-8 pt-6 pb-8 border-t border-slate-200 dark:border-slate-800 px-4 space-y-4 text-center text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center justify-center gap-2">
          <MainWebsiteLogo
            size={24}
            customUrl={siteLogoUrl}
            siteName={siteBrandName}
            subName={siteSubBrandName}
          />
          <span className="font-black text-slate-900 dark:text-white text-sm">
            {siteBrandName}
          </span>
        </div>

        <p className="text-[11px] leading-relaxed">
          {siteBrandName} {siteSubBrandName} • {isBn ? 'স্মার্ট POS ও ইনভেন্টরি সফটওয়্যার' : 'Smart POS & Inventory Software'}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-bold text-slate-700 dark:text-slate-300">
          <button onClick={onOpenLogin} className="hover:underline cursor-pointer">{isBn ? 'লগইন' : 'Login'}</button>
          <span>•</span>
          <button onClick={onOpenSignup} className="hover:underline cursor-pointer">{isBn ? 'ফ্রি শুরু করুন' : 'Start Free'}</button>
          <span>•</span>
          <button onClick={() => setLegalModal('privacy')} className="hover:underline cursor-pointer">
            {isBn ? 'প্রাইভেসি পলিসি' : 'Privacy Policy'}
          </button>
          <span>•</span>
          <button onClick={() => setLegalModal('terms')} className="hover:underline cursor-pointer">
            {isBn ? 'শর্তাবলী' : 'Terms'}
          </button>
          <span>•</span>
          <button onClick={() => scrollToSection('contact')} className="hover:underline cursor-pointer">{isBn ? 'যোগাযোগ' : 'Contact'}</button>
        </div>

        <p className="text-[11px] text-slate-400 pt-2 border-t border-slate-200/60 dark:border-slate-800/60">
          © {new Date().getFullYear()} {siteBrandName}. {isBn ? 'সর্বস্বত্ব সংরক্ষিত।' : 'All rights reserved.'}
        </p>
      </footer>

      {/* Legal Modal Overlay (Privacy / Terms) */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-xl w-full max-h-[85vh] overflow-y-auto relative space-y-4 text-slate-600 dark:text-slate-300">
            <button
              onClick={() => setLegalModal(null)}
              className="absolute top-5 right-5 p-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <h3 className="text-xl font-black text-slate-900 dark:text-white">
              {legalModal === 'privacy' ? (isBn ? 'প্রাইভেসি পলিসি' : 'Privacy Policy') : (isBn ? 'ব্যবহারের শর্তাবলী' : 'Terms & Conditions')}
            </h3>

            {legalModal === 'privacy' ? (
              <div className="space-y-3 text-xs leading-relaxed font-normal">
                {isBn ? (
                  <>
                    <p>Year Media-এর YearInvo-তে আমরা আপনার গোপনীয়তাকে সম্মান করি এবং আপনার ব্যবসার তথ্য, প্রোডাক্টের স্টক ও বিক্রির হিসাব সুরক্ষিত রাখতে প্রতিশ্রুতিবদ্ধ।</p>
                    <p><strong>১. তথ্য সংগ্রহ:</strong> শুধু সফটওয়্যারের সেবা দেওয়ার জন্য আমরা ব্যবসার প্রোফাইলের তথ্য, ব্যবহারকারীর অ্যাকাউন্টের তথ্য, প্রোডাক্টের তালিকা ও বিক্রির লেনদেনের রেকর্ড সংগ্রহ করি।</p>
                    <p><strong>২. নিরাপত্তা:</strong> আপনার তথ্য সুপাবেস ক্লাউড ডাটাবেসের নিয়ম ও সুরক্ষিত সংযোগের মাধ্যমে নিরাপদে সংরক্ষিত থাকে।</p>
                    <p><strong>৩. তথ্যের মালিকানা:</strong> YearInvo-তে দেওয়া সব গ্রাহকের তথ্য, স্টকের তালিকা ও বিক্রির রেকর্ডের সম্পূর্ণ মালিকানা আপনারই থাকে।</p>
                  </>
                ) : (
                  <>
                    <p>At YearInvo by Year Media, we respect your privacy and are committed to protecting your business data, product inventories, and sales ledger.</p>
                    <p><strong>1. Data Collection:</strong> We collect business profile information, user account credentials, product listings, and sales transaction logs solely to provide software functionality.</p>
                    <p><strong>2. Security:</strong> Your data is stored securely using Supabase cloud database rules and encrypted connections.</p>
                    <p><strong>3. Data Ownership:</strong> You retain complete ownership of all customer data, inventory listings, and sales records entered into YearInvo.</p>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-3 text-xs leading-relaxed font-normal">
                {isBn ? (
                  <>
                    <p>Year Media-এর YearInvo-তে স্বাগতম। আমাদের ক্লাউড POS ও ইনভেন্টরি প্ল্যাটফর্ম ব্যবহার করলে আপনি এই শর্তাবলীতে সম্মত হচ্ছেন:</p>
                    <p><strong>১. ন্যায্য ব্যবহার:</strong> ফ্রি প্ল্যানে ক্যাটালগের সীমাসহ ৩০ দিনের ট্রায়াল থাকে। Pro ও Premium সাবস্ক্রিপশনে বাড়তি ক্যাটালগ সুবিধা ও ইমেইল সাপোর্ট পাওয়া যায়।</p>
                    <p><strong>২. সেবার প্রাপ্যতা:</strong> আপনার দৈনন্দিন ব্যবসার জন্য সেবাটি চালু রাখতে আমরা চেষ্টা করি, তবে সফটওয়্যার হালনাগাদ ও ক্লাউড রক্ষণাবেক্ষণের কারণে মাঝে মাঝে সেবা বন্ধ থাকতে পারে।</p>
                    <p><strong>৩. নিয়ম মেনে চলা:</strong> ইনভয়েসের নিয়ম মেনে চলা ও প্রোডাক্টের সঠিক দাম দেওয়ার দায়িত্ব ব্যবসায়ীর নিজের।</p>
                  </>
                ) : (
                  <>
                    <p>Welcome to YearInvo by Year Media. By using our SaaS POS &amp; Inventory platform, you agree to these terms:</p>
                    <p><strong>1. Fair Usage:</strong> The Free plan includes a 30-day trial with catalog limits. Pro and Premium subscriptions grant extended catalog limits and email support.</p>
                    <p><strong>2. Service Availability:</strong> We aim to keep the service available for your daily business, but software updates and cloud maintenance may cause occasional downtime.</p>
                    <p><strong>3. Compliance:</strong> Merchants are responsible for ensuring invoice compliance and accurate product pricing.</p>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
