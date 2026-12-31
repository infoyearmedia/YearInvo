import React, { useState, useEffect } from 'react';
import { effectiveNow } from '../../utils/clockGuard';
import { useApp } from '../../context/AppContext';
import { Language } from '../../types';
import { fetchPlatformPaymentSettings } from '../../services/platformSettings';
import { calculatePlanPricing, BillingCycle, getPlanPriceFormatted, isBangladeshCountry } from '../../config/pricing';
import {
  getExchangeRate,
  convertCurrency,
  formatCurrencyAmount,
  normalizeCurrencyCode,
} from '../../services/currencyService';
import {
  CheckCircle,
  XCircle,
  ShieldCheck,
  Crown,
  Zap,
  Lock,
  Loader2,
  Globe,
  CreditCard,
  Building,
  Smartphone,
  Wallet,
  Send,
  Check,
  Info,
  AlertCircle,
  Clock,
} from 'lucide-react';
import {
  PAYMENT_REGIONS,
  PAYMENT_PROVIDERS,
  PaymentRegionId,
  PaymentProviderConfig,
  PLATFORM_BANGLADESH_PAYMENT,
} from '../../config/paymentProviders';
import {
  YearInvoLogo,
  YearInvoBrandHeader,
  BkashLogo,
  NagadLogo,
  RocketLogo,
  BankPaymentLogo,
  BankTransferLogo,
  PayPalLogoComponent,
  CardLogosComponent,
  BangladeshPaymentMethodsBar,
} from '../common/PaymentLogos';

interface SubDict {
  badge: string;
  title: string;
  subtitle: string;
  monthly: string;
  sixMonths: string;
  yearly: string;
  fiveYear: string;
  discountBadge: string;
  sixMonthsDiscount: string;
  fiveYearDiscount: string;
  freePlanTitle: string;
  freePlanSub: string;
  freePlanDesc: string;
  freeLifetime: string;
  proPlanTitle: string;
  proPlanSub: string;
  proPlanDesc: string;
  proSpecialOffer: string;
  proFirstMonth: string;
  proSecondMonth: string;
  proPopularBadge: string;
  premiumPlanTitle: string;
  premiumPlanSub: string;
  premiumPlanDesc: string;
  recommended: string;
  currentPlanTag: string;
  activePlanBtn: string;
  switchToFreeBtn: string;
  upgradeProBtn: string;
  upgradePremiumBtn: string;
  everythingInFreePlus: string;
  everythingInProPlus: string;
  perMonth: string;
  perSixMonths: string;
  perYear: string;
  perFiveYear: string;
  saveYearlyTag: string;
  saveFiveYearTag: string;

  // Features
  upTo5Products: string;
  upTo500Stock: string;
  upTo50SalesDay: string;
  upTo10Products: string;
  upTo25Products: string;
  unlimitedProducts: string;
  unlimitedStock: string;
  unlimitedSales: string;
  upTo500Posts: string;
  unlimitedPosts: string;
  basicProductMgmt: string;
  basicStockView: string;
  customerDirectory: string;
  orderHistory: string;
  basicReportAnalysis: string;
  mobileAppAccess: string;
  basicNotifications: string;
  standardSupport: string;

  advancedStockMgmt: string;
  pdfInvoices: string;
  detailedSalesReports: string;
  advancedAnalytics: string;
  mobileAppSync: string;
  onlineOrderTracking: string;
  payrollIncluded: string;
  aiInsightsIncluded: string;

  sellSystemEnabled: string;
  sellSystemLocked: string;
  posSystemLocked: string;
  posSystemUnlocked: string;
  teamLocked: string;
  teamUnlocked: string;
  qrCodeLocked: string;
  qrCodeUnlocked: string;

  barcodePrinting: string;
  purchaseSupplierMgmt: string;
  multiStoreMultiUser: string;
  cloudBackupExport: string;
  profitLossReporting: string;
  apiPrioritySupport: string;

  personalLedgerIncluded: string;
  smartReorderIncluded: string;
  customerLoyaltyIncluded: string;
  auditLogIncluded: string;

  // Feature Matrix Header
  matrixTitle: string;
  matrixSubtitle: string;
}

const subTranslations: Record<string, SubDict> = {
  en: {
    badge: 'Subscription Plans & Pricing',
    title: 'Choose the Right Plan for Your Store',
    subtitle: 'Unlock features to manage inventory, point-of-sale, team roles, and business reports.',
    monthly: '1 Month',
    sixMonths: '6 Months',
    yearly: '1 Year',
    fiveYear: '5 Years',
    discountBadge: 'Save 15%',
    sixMonthsDiscount: 'Save 10%',
    fiveYearDiscount: 'Save 25%',
    freePlanTitle: 'Free',
    freePlanSub: '30-Day Free Trial',
    freePlanDesc: 'Explore core inventory and store management with a 30-day free trial.',
    freeLifetime: '30-Day Free Trial',
    proPlanTitle: 'Pro Plan',
    proPlanSub: 'Unlimited Inventory',
    proPlanDesc: 'Unlimited products, inventory, and sales.',
    proSpecialOffer: 'Special offer, standard rate applies',
    proFirstMonth: 'Special Rate',
    proSecondMonth: 'Regular',
    proPopularBadge: 'MOST POPULAR',
    premiumPlanTitle: 'Premium Plan',
    premiumPlanSub: 'Complete POS & Team System',
    premiumPlanDesc: 'Full POS register, Team Management, and QR Generator.',
    recommended: 'RECOMMENDED',
    currentPlanTag: 'CURRENT PLAN',
    activePlanBtn: 'Current Active Plan',
    switchToFreeBtn: 'Switch to Free',
    upgradeProBtn: 'Upgrade to Pro',
    upgradePremiumBtn: 'Upgrade to Premium',
    everythingInFreePlus: 'Everything in Free, plus:',
    everythingInProPlus: 'Everything in Pro Plan, plus:',
    perMonth: '/ month',
    perSixMonths: '/ 6 months',
    perYear: '/ year',
    perFiveYear: '/ 5 years',
    saveYearlyTag: 'Save with 1-year billing',
    saveFiveYearTag: 'Save 25% with 5-year billing',

    upTo5Products: 'Max 5 Products in Catalog',
    upTo500Stock: 'Max 500 Total Stock Units',
    upTo50SalesDay: 'Max 50 Sales Transactions / Day',
    upTo10Products: 'Up to 10 Products Catalog',
    upTo25Products: 'Up to 25 Products Catalog',
    unlimitedProducts: 'Unlimited Products & Catalog',
    unlimitedStock: 'Unlimited Inventory Stock',
    unlimitedSales: 'Unlimited Daily Sales Transactions',
    upTo500Posts: 'Up to 500 Sales Transactions / mo',
    unlimitedPosts: 'Unlimited Daily Sales Entries',
    basicProductMgmt: 'Basic Product Catalog Management',
    basicStockView: 'Basic Inventory & Stock Overview',
    customerDirectory: 'Customer & Supplier Directory',
    orderHistory: 'Order & Transaction History',
    basicReportAnalysis: 'Basic Sales Performance Summary',
    mobileAppAccess: 'Mobile Web App Access',
    basicNotifications: 'In-App Stock & Due Notifications',
    standardSupport: 'Standard Customer Support',

    advancedStockMgmt: 'Advanced Stock & Batch Tracking',
    pdfInvoices: 'Printable Invoices & Receipts',
    detailedSalesReports: 'Detailed Sales & Profit Reports',
    advancedAnalytics: 'Advanced Sales Analytics Dashboard',
    mobileAppSync: 'Cloud Sync Across Devices',
    onlineOrderTracking: 'Online Order Status Tracking',
    payrollIncluded: 'Employee Payroll & Salary Tracking',
    aiInsightsIncluded: 'AI Business Advisor (coming soon)',

    sellSystemEnabled: 'Sell System Included',
    sellSystemLocked: 'Sell System Not Included',
    posSystemLocked: 'POS Counter Locked (Requires Premium)',
    posSystemUnlocked: 'Full POS Register & Cash Counter',
    teamLocked: 'Team Management Locked (Requires Premium)',
    teamUnlocked: 'Team Staff Management & Roles',
    qrCodeLocked: 'QR Code Generator Locked',
    qrCodeUnlocked: 'QR Code Generator & Payments',

    barcodePrinting: 'Barcode Generator & Label Printing',
    purchaseSupplierMgmt: 'Purchase Orders & Supplier Management',
    multiStoreMultiUser: 'Staff Permissions & Roles',
    cloudBackupExport: 'Cloud Backup & CSV Data Export',
    profitLossReporting: 'Profit & Loss Financial Reporting',
    apiPrioritySupport: 'Email Support',

    personalLedgerIncluded: 'Personal Ledger',
    smartReorderIncluded: 'Smart Reorder System & Stock Alerts',
    customerLoyaltyIncluded: 'Customer Loyalty Points (manual adjustment)',
    auditLogIncluded: 'Audit Log & Security Activity Trail',

    matrixTitle: 'Feature Matrix Comparison',
    matrixSubtitle: 'Detailed comparison of capabilities across Free, Pro, and Premium plans.',
  },
  bn: {
    badge: 'সাবস্ক্রিপশন প্ল্যান ও দাম',
    title: 'আপনার দোকানের জন্য সঠিক প্ল্যান বেছে নিন',
    subtitle: 'স্টক, পয়েন্ট অব সেল, টিম মেম্বার, সেলস হিস্ট্রি ও রিপোর্ট ব্যবস্থার সব সুবিধা খুলুন।',
    monthly: '১ মাস',
    sixMonths: '৬ মাস',
    yearly: '১ বছর',
    fiveYear: '৫ বছর',
    discountBadge: '১৫% ছাড়',
    sixMonthsDiscount: '১০% সাশ্রয়',
    fiveYearDiscount: '২৫% ছাড়',
    freePlanTitle: 'ফ্রি',
    freePlanSub: '৩০ দিনের ফ্রি ট্রায়াল',
    freePlanDesc: '৩০ দিনের ফ্রি ট্রায়ালে স্টোর ও স্টক পরীক্ষা করুন।',
    freeLifetime: '৩০ দিনের ফ্রি ট্রায়াল',
    proPlanTitle: 'প্রো প্ল্যান',
    proPlanSub: 'সীমাহীন স্টক ও বিক্রি',
    proPlanDesc: 'সীমাহীন প্রোডাক্ট, স্টক ও বিক্রি।',
    proSpecialOffer: 'বিশেষ সাশ্রয়ী অফার',
    proFirstMonth: 'বিশেষ হার',
    proSecondMonth: 'নিয়মিত',
    proPopularBadge: 'সর্বাধিক জনপ্রিয়',
    premiumPlanTitle: 'প্রিমিয়াম প্ল্যান',
    premiumPlanSub: 'সম্পূর্ণ POS ও টিম ব্যবস্থা',
    premiumPlanDesc: 'সম্পূর্ণ POS নগদ কাউন্টার, টিম মেম্বার ম্যানেজমেন্ট ও QR।',
    recommended: 'সুপারিশকৃত',
    currentPlanTag: 'বর্তমান প্ল্যান',
    activePlanBtn: 'বর্তমান অ্যাক্টিভ প্ল্যান',
    switchToFreeBtn: 'ফ্রি প্ল্যানে যান',
    upgradeProBtn: 'প্রো প্ল্যানে আপগ্রেড করুন',
    upgradePremiumBtn: 'প্রিমিয়ামে আপগ্রেড করুন',
    everythingInFreePlus: 'ফ্রি প্ল্যানের সব সুবিধার সঙ্গে:',
    everythingInProPlus: 'প্রো প্ল্যানের সব সুবিধার সঙ্গে:',
    perMonth: '/ মাস',
    perSixMonths: '/ ৬ মাস',
    perYear: '/ বছর',
    perFiveYear: '/ ৫ বছর',
    saveYearlyTag: 'বার্ষিক বিলে বিশাল সাশ্রয় করুন',
    saveFiveYearTag: '৫ বছরের বিলে ২৫% অতিরিক্ত সাশ্রয়',

    upTo5Products: 'ম্যাক্সিমাম ৫টি প্রোডাক্টের লিস্ট',
    upTo500Stock: 'ম্যাক্সিমাম ৫০০ ইউনিট মোট স্টক',
    upTo50SalesDay: 'দৈনিক ম্যাক্সিমাম ৫০টি বিক্রি',
    upTo10Products: 'ম্যাক্সিমাম ১০টি প্রোডাক্টের লিস্ট',
    upTo25Products: 'ম্যাক্সিমাম ২৫টি প্রোডাক্টের লিস্ট',
    unlimitedProducts: 'সীমাহীন প্রোডাক্ট ও লিস্ট',
    unlimitedStock: 'সীমাহীন স্টক',
    unlimitedSales: 'সীমাহীন দৈনিক বিক্রি',
    upTo500Posts: 'মাসিক ৫০০টি বিক্রি নথি',
    unlimitedPosts: 'সীমাহীন বিক্রি নথি',
    basicProductMgmt: 'প্রাথমিক প্রোডাক্ট ম্যানেজমেন্ট',
    basicStockView: 'প্রাথমিক স্টক দৃশ্য',
    customerDirectory: 'কাস্টমার ও সাপ্লায়ারের লিস্ট',
    orderHistory: 'অর্ডার ও লেনদেনের ইতিহাস',
    basicReportAnalysis: 'প্রাথমিক বিক্রি রিপোর্টের সারসংক্ষেপ',
    mobileAppAccess: 'মোবাইল ওয়েব অ্যাপে প্রবেশ',
    basicNotifications: 'অ্যাপের ভিতরে স্টক ও বাকি নোটিফিকেশন',
    standardSupport: 'সাধারণ কাস্টমার সাপোর্ট',

    advancedStockMgmt: 'উন্নত স্টক ও ব্যাচ অনুসরণ',
    pdfInvoices: 'ইনভয়েস ও রসিদ ছাপা',
    detailedSalesReports: 'বিস্তারিত বিক্রি ও লাভ রিপোর্ট',
    advancedAnalytics: 'উন্নত বিক্রি অ্যানালাইসিস ড্যাশবোর্ড',
    mobileAppSync: 'ডিভাইসজুড়ে ক্লাউড সমলয়',
    onlineOrderTracking: 'অনলাইন অর্ডার অনুসরণ',
    payrollIncluded: 'এমপ্লয়ি বেতন অনুসরণ',
    aiInsightsIncluded: 'AI ব্যবসা উপদেষ্টা (শীঘ্রই আসছে)',

    sellSystemEnabled: 'বিক্রি ব্যবস্থার সুবিধা অন্তর্ভুক্ত',
    sellSystemLocked: 'বিক্রি ব্যবস্থা অ্যাভেইলেবল নয়',
    posSystemLocked: 'POS কাউন্টার বন্ধ (প্রিমিয়াম প্রয়োজন)',
    posSystemUnlocked: 'সম্পূর্ণ POS কাউন্টার খোলা',
    teamLocked: 'টিম ম্যানেজমেন্ট বন্ধ (প্রিমিয়াম প্রয়োজন)',
    teamUnlocked: 'টিম মেম্বার ও রোল ম্যানেজমেন্ট',
    qrCodeLocked: 'QR কোড পেমেন্ট বন্ধ',
    qrCodeUnlocked: 'QR কোড তৈরি ও পেমেন্ট',

    barcodePrinting: 'বারকোড তৈরি ও লেবেল ছাপা',
    purchaseSupplierMgmt: 'পারচেজ আদেশ ও সাপ্লায়ার ম্যানেজমেন্ট',
    multiStoreMultiUser: 'স্টাফদের পারমিশন ও রোল',
    cloudBackupExport: 'ক্লাউড ব্যাকআপ ও সিএসভি তথ্য রপ্তানি',
    profitLossReporting: 'সম্পূর্ণ প্রফিট-লস আর্থিক রিপোর্ট',
    apiPrioritySupport: 'ইমেইল সাপোর্ট',

    personalLedgerIncluded: 'পার্সোনাল লেজার',
    smartReorderIncluded: 'স্মার্ট পুনঃপারচেজ ব্যবস্থা ও স্টক অ্যালার্ট',
    customerLoyaltyIncluded: 'কাস্টমার লয়্যালটি পয়েন্ট (হাতে সমন্বয়)',
    auditLogIncluded: 'অডিট লগ ও নিরাপত্তা অ্যাক্টিভিটিের ইতিহাস',

    matrixTitle: 'প্ল্যান তুলনামূলক লিস্ট',
    matrixSubtitle: 'ফ্রি, প্রো এবং প্রিমিয়াম প্ল্যানের বৈশিষ্ট্যের তুলনা দেখুন।',
  },
  ar: {
    badge: 'خطط الاشتراك والأسعار',
    title: 'اختر الخطة المناسبة لمتجرك',
    subtitle: 'إدارة المخزون والمبيعات والتقارير المالية بسهولة.',
    monthly: 'شهر واحد',
    sixMonths: '6 أشهر',
    yearly: 'سنة واحدة',
    fiveYear: '5 سنوات',
    discountBadge: 'وفر 15%',
    sixMonthsDiscount: 'وفّر 10%',
    fiveYearDiscount: 'وفر 25%',
    freePlanTitle: 'Free',
    freePlanSub: 'تجربة مجانية لمدة 30 يوماً',
    freePlanDesc: 'أدوات أساسية مع تجربة مجانية لمدة 30 يوماً.',
    freeLifetime: 'تجربة مجانية لمدة 30 يوماً',
    proPlanTitle: 'الخطة الاحترافية Pro',
    proPlanSub: 'مخزون ومبيعات غير محدودة',
    proPlanDesc: 'منتجات ومخزون ومبيعات غير محدودة.',
    proSpecialOffer: 'عرض التوفير',
    proFirstMonth: 'السعر المخفض',
    proSecondMonth: 'عادي',
    proPopularBadge: 'الأكثر شعبية',
    premiumPlanTitle: 'الخطة الممتازة Premium',
    premiumPlanSub: 'نقاط بيع وفريق عمل متكامل',
    premiumPlanDesc: 'نظام نقاط البيع الكامل وإدارة الفريق.',
    recommended: 'موصى به',
    currentPlanTag: 'الخطة الحالية',
    activePlanBtn: 'الخطة النشطة حالياً',
    switchToFreeBtn: 'التحويل للتجربة المجانية',
    upgradeProBtn: 'الترقية إلى Pro',
    upgradePremiumBtn: 'الترقية إلى Premium',
    everythingInFreePlus: 'كل شيء في التجربة المجانية بالإضافة إلى:',
    everythingInProPlus: 'كل شيء في خطة Pro بالإضافة إلى:',
    perMonth: '/ شهر',
    perSixMonths: '/ 6 أشهر',
    perYear: '/ سنة',
    perFiveYear: '/ 5 سنوات',
    saveYearlyTag: 'وفر مع الاشتراك السنوي',
    saveFiveYearTag: 'وفر 25% مع اشتراك 5 سنوات',

    upTo5Products: 'حتى 5 منتجات',
    upTo500Stock: 'حتى 500 وحدة مخزون',
    upTo50SalesDay: 'حتى 50 عملية بيع يومياً',
    upTo10Products: 'حتى 10 منتجات',
    upTo25Products: 'حتى 25 منتجاً',
    unlimitedProducts: 'منتجات غير محدودة',
    unlimitedStock: 'مخزون غير محدود',
    unlimitedSales: 'مبيعات يومية غير محدودة',
    upTo500Posts: 'حتى 500 عملية شهرياً',
    unlimitedPosts: 'عمليات غير محدودة',
    basicProductMgmt: 'إدارة المنتجات الأساسية',
    basicStockView: 'عرض المخزون الأساسي',
    customerDirectory: 'دليل العملاء والموردين',
    orderHistory: 'سجل الطلبات',
    basicReportAnalysis: 'ملخص التقارير',
    mobileAppAccess: 'وصول عبر تطبيق الجوال',
    basicNotifications: 'إشعارات المخزون والمستحقات داخل التطبيق',
    standardSupport: 'دعم العملاء',

    advancedStockMgmt: 'تتبع المخزون المتقدم',
    pdfInvoices: 'طباعة الفواتير والإيصالات',
    detailedSalesReports: 'تقارير المبيعات والأرباح',
    advancedAnalytics: 'لوحة التحليلات المتقدمة',
    mobileAppSync: 'مزامنة التطبيق',
    onlineOrderTracking: 'تتبع الطلبات',
    payrollIncluded: 'إدارة رواتب الموظفين',
    aiInsightsIncluded: 'مساعد الأعمال بالذكاء الاصطناعي (قريباً)',

    sellSystemEnabled: 'نظام المبيعات مفعّل',
    sellSystemLocked: 'نظام المبيعات غير متوفر',
    posSystemLocked: 'نظام POS مغلق (يتطلب Premium)',
    posSystemUnlocked: 'نظام نقاط البيع كامل مفعّل',
    teamLocked: 'إدارة الفريق مغلقة (تتطلب Premium)',
    teamUnlocked: 'إدارة فريق العمل والأدوار',
    qrCodeLocked: 'رمز QR مغلق',
    qrCodeUnlocked: 'مولد رمز QR والدفع',

    barcodePrinting: 'طباعة الباركود والملصقات',
    purchaseSupplierMgmt: 'إدارة المشتريات والموردين',
    multiStoreMultiUser: 'صلاحيات وأدوار الموظفين',
    cloudBackupExport: 'نسخ احتياطي وتصدير البيانات CSV',
    profitLossReporting: 'تقارير الأرباح والخسائر',
    apiPrioritySupport: 'دعم عبر البريد الإلكتروني',

    personalLedgerIncluded: 'دفتر الحسابات الشخصي (Personal Ledger)',
    smartReorderIncluded: 'نظام إعادة الطلب الذكي وتنبيهات المخزون',
    customerLoyaltyIncluded: 'نقاط ولاء العملاء (تعديل يدوي)',
    auditLogIncluded: 'سجل تدقيق الأنشطة والأمان',

    matrixTitle: 'مقارنة خطط الاشتراك',
    matrixSubtitle: 'مقارنة بين التجربة المجانية و Pro و Premium.',
  },
  hi: {
    badge: 'सदस्यता योजनाएं और मूल्य निर्धारण',
    title: 'अपनी दुकान के लिए सही प्लान चुनें',
    subtitle: 'इन्वेंट्री, पॉइंट-ऑफ-सेल, टीम प्रबंधन और वित्तीय रिपोर्टिंग के लिए सभी सुविधाओं को अनलॉक करें।',
    monthly: '1 माह',
    sixMonths: '6 माह',
    yearly: '1 वर्ष',
    fiveYear: '5 वर्ष',
    discountBadge: '15% छूट',
    sixMonthsDiscount: '10% छूट',
    fiveYearDiscount: '25% छूट',
    freePlanTitle: 'Free',
    freePlanSub: '30-दिन का फ्री ट्रायल',
    freePlanDesc: '30-दिन के फ्री ट्रायल के साथ बुनियादी इन्वेंट्री और स्टोर टूल्स।',
    freeLifetime: '30-दिन का फ्री ट्रायल',
    proPlanTitle: 'प्रो प्लान',
    proPlanSub: 'असीमित स्टॉक और बिक्री',
    proPlanDesc: 'असीमित उत्पाद, इन्वेंट्री और असीमित बिक्री।',
    proSpecialOffer: 'विशेष ऑफर',
    proFirstMonth: 'विशेष दर',
    proSecondMonth: 'नियमित',
    proPopularBadge: 'सर्वाधिक लोकप्रिय',
    premiumPlanTitle: 'प्रीमियम प्लान',
    premiumPlanSub: 'संपूर्ण POS और टीम सिस्टम',
    premiumPlanDesc: 'पूर्ण POS काउंटर, टीम प्रबंधन और QR जनरेटर।',
    recommended: 'अनुशंसित',
    currentPlanTag: 'वर्तमान प्लान',
    activePlanBtn: 'सक्रिय प्लान',
    switchToFreeBtn: 'Free प्लान पर जाएं',
    upgradeProBtn: 'प्रो में अपग्रेड करें',
    upgradePremiumBtn: 'प्रीमियम में अपग्रेड करें',
    everythingInFreePlus: 'Free प्लान की सभी सुविधाओं के साथ:',
    everythingInProPlus: 'प्रो प्लान की सभी सुविधाओं के साथ:',
    perMonth: '/ माह',
    perSixMonths: '/ 6 माह',
    perYear: '/ वर्ष',
    perFiveYear: '/ 5 वर्ष',
    saveYearlyTag: 'वार्षिक बिलिंग पर बचत करें',
    saveFiveYearTag: '5-वर्षीय बिलिंग पर 25% अतिरिक्त बचत',

    upTo5Products: 'अधिकतम 5 उत्पाद',
    upTo500Stock: 'अधिकतम 500 यूनिट कुल स्टॉक',
    upTo50SalesDay: 'प्रतिदिन अधिकतम 50 बिक्री',
    upTo10Products: '10 उत्पादों तक',
    upTo25Products: '25 उत्पादों तक',
    unlimitedProducts: 'असीमित उत्पाद',
    unlimitedStock: 'असीमित इन्वेंट्री स्टॉक',
    unlimitedSales: 'असीमित दैनिक लेनदेन',
    upTo500Posts: '500 मासिक लेनदेन',
    unlimitedPosts: 'असीमित लेनदेन',
    basicProductMgmt: 'बुनियादी उत्पाद प्रबंधन',
    basicStockView: 'बुनियादी स्टॉक दृश्य',
    customerDirectory: 'ग्राहक और आपूर्तिकर्ता सूची',
    orderHistory: 'ऑर्डर इतिहास',
    basicReportAnalysis: 'बिक्री रिपोर्ट सारांश',
    mobileAppAccess: 'मोबाइल ऐप एक्सेस',
    basicNotifications: 'ऐप में स्टॉक व बकाया सूचनाएं',
    standardSupport: 'मानक सहायता',

    advancedStockMgmt: 'उन्नत स्टॉक ट्रैकिंग',
    pdfInvoices: 'इनवॉइस व रसीद प्रिंटिंग',
    detailedSalesReports: 'विस्तृत लाभ रिपोर्ट',
    advancedAnalytics: 'उन्नत विश्लेषिकी डैशबोर्ड',
    mobileAppSync: 'मोबाइल ऐप सिंक',
    onlineOrderTracking: 'ऑनलाइन ऑर्डर ट्रैकिंग',
    payrollIncluded: 'कर्मचारी वेतन व पे-रोल',
    aiInsightsIncluded: 'AI बिज़नेस एडवाइज़र (जल्द आ रहा है)',

    sellSystemEnabled: 'बिक्री प्रणाली शामिल',
    sellSystemLocked: 'बिक्री प्रणाली उपलब्ध नहीं',
    posSystemLocked: 'POS काउंटर लॉक (प्रीमियम आवश्यक)',
    posSystemUnlocked: 'संपूर्ण POS काउंटर अनलॉक',
    teamLocked: 'टीम प्रबंधन लॉक (प्रीमियम आवश्यक)',
    teamUnlocked: 'टीम सदस्य व भूमिका प्रबंधन',
    qrCodeLocked: 'QR कोड लॉक है',
    qrCodeUnlocked: 'QR कोड और बारकोड जनरेटर',

    barcodePrinting: 'बारकोड जनरेटर',
    purchaseSupplierMgmt: 'आपूर्तिकर्ता प्रबंधन',
    multiStoreMultiUser: 'स्टाफ अनुमतियां और भूमिकाएं',
    cloudBackupExport: 'डेटा बैकअप व CSV निर्यात',
    profitLossReporting: 'लाभ-हानि वित्तीय रिपोर्ट',
    apiPrioritySupport: 'ईमेल सहायता',

    personalLedgerIncluded: 'व्यक्तिगत खाता (Personal Ledger)',
    smartReorderIncluded: 'स्मार्ट री-ऑर्डर सिस्टम व स्टॉक अलर्ट',
    customerLoyaltyIncluded: 'ग्राहक लॉयल्टी पॉइंट (मैनुअल समायोजन)',
    auditLogIncluded: 'ऑडिट लॉग और सुरक्षा गतिविधि रिकॉर्ड',

    matrixTitle: 'फीचर तुलना तालिका',
    matrixSubtitle: 'Free, Pro और Premium प्लान की विशेषताओं की तुलना करें।',
  },
};

export const SubscriptionView: React.FC = () => {
  const { user, updateUser, language, settings, requestSubscription, exchangeRates } = useApp();
  const currentPlan = user?.subscriptionPlan || 'Free';
  const displayCurrency = settings.currency || '৳';
  const normCurrency = normalizeCurrencyCode(displayCurrency);
  const isBDT = normCurrency === 'BDT';
  const isBn = language === 'bn';
  const isPendingStatus = user?.subscriptionStatus === 'pending';
  const pendingPlan = user?.pendingPlan;

  const isFreeActive = currentPlan === 'Free';
  const isProActive = currentPlan === 'Pro' || currentPlan === 'Tier2';
  const isPremiumActive = currentPlan === 'Premium' || currentPlan === 'Business' || currentPlan === 'Lifetime';

  // Boss rule 2026-12-27: active paid plan cannot shift down
  // before expiry; Premium includes all Pro.
  const planExpiryRaw = (user as any)?.planExpiresAt || (user as any)?.expiryDate || (user as any)?.subscriptionExpiresAt;
  const planExpiryDate = planExpiryRaw ? new Date(planExpiryRaw) : null;
  const paidPlanActive = (isProActive || isPremiumActive) && currentPlan !== 'Lifetime'
    && user?.subscriptionStatus !== 'cancelled' && user?.subscriptionStatus !== 'expired'
    && (!planExpiryDate || planExpiryDate.getTime() > effectiveNow((user as any)?.storeOwnerId || user?.id || 'device'));
  const expiryText = planExpiryDate && !isNaN(planExpiryDate.getTime()) ? planExpiryDate.toLocaleDateString(isBn ? 'bn-BD' : 'en-US') : '';
  const downgradeNote = paidPlanActive
    ? (isBn
        ? `আপনার ${isPremiumActive ? 'প্রিমিয়াম' : 'প্রো'} প্ল্যান${expiryText ? ` ${expiryText} পর্যন্ত` : ''} অ্যাক্টিভ আছে। মেয়াদ শেষ হওয়ার আগে নিচের প্ল্যানে যাওয়া যাবে না। প্রিমিয়ামে প্রো-এর সব সুবিধা অন্তর্ভুক্ত।`
        : `Your ${isPremiumActive ? 'Premium' : 'Pro'} plan is active${expiryText ? ` until ${expiryText}` : ''}. You cannot shift down before it expires. Premium includes all Pro features.`)
    : '';

  const isProPending = isPendingStatus && pendingPlan === 'Pro';
  const isPremiumPending = isPendingStatus && (pendingPlan === 'Business' || pendingPlan === 'Premium');

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [showAllFeatures, setShowAllFeatures] = useState(false);

  // Dual Payment System Selection State
  const [requestPlan, setRequestPlan] = useState<'Pro' | 'Business' | null>(null);
  const [activeRegion, setActiveRegion] = useState<PaymentRegionId>('bangladesh');
  const [selectedProviderId, setSelectedProviderId] = useState<string>('bkash');
  const [transactionId, setTransactionId] = useState('');
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Global platform payment settings (set by the platform owner). Checkout
  // never reads a customer's own store settings for subscription payment.
  type PlatformMethod = {
    enabled: boolean;
    number: string;
    type?: string;
    instructions?: string;
    accountName?: string;
    bankName?: string;
    branchName?: string;
    routingNumber?: string;
  };
  const BD_METHOD_IDS = ['bkash', 'nagad', 'rocket', 'bank'] as const;
  const isPlaceholderNumber = (value: string) => {
    const digits = value.replace(/\D/g, '');
    return !digits || /^01[3-9]0+$/.test(digits) || /0{8,}$/.test(digits);
  };
  const normalizeMethod = (raw: any): PlatformMethod | null => {
    if (!raw) return null;
    const m = typeof raw === 'string' ? { number: raw } : raw;
    const number = String(m.number || m.accountNumber || '').trim();
    if (!number || isPlaceholderNumber(number) || m.enabled === false) return null;
    return {
      enabled: true,
      number,
      type: m.type,
      instructions: m.instructions,
      accountName: m.accountName,
      bankName: m.bankName,
      branchName: m.branchName,
      routingNumber: m.routingNumber,
    };
  };
  const normalizePlatformSettings = (raw: any): Record<string, PlatformMethod | null> => {
    const root = raw?.data ?? raw;
    if (root?.bangladesh?.enabled === false || root?.localPaymentEnabled === false) {
      return { bkash: null, nagad: null, rocket: null, bank: null };
    }
    const methods =
      root?.bangladesh?.methods ||
      root?.paymentSettings?.bangladesh?.methods ||
      root?.methods ||
      root;
    const out: Record<string, PlatformMethod | null> = {};
    for (const id of BD_METHOD_IDS) {
      out[id] = normalizeMethod(methods?.[id] ?? (id === 'bank' ? methods?.bank_transfer : undefined));
    }
    return out;
  };
  // Fallback when global settings cannot be loaded: bKash,
  // Nagad and Rocket, all enabled on 01915181309 (confirmed).
  const fallbackMethods = (): Record<string, PlatformMethod | null> => ({
    bkash: normalizeMethod((PLATFORM_BANGLADESH_PAYMENT as any)?.bkash),
    nagad: normalizeMethod((PLATFORM_BANGLADESH_PAYMENT as any)?.nagad),
    rocket: normalizeMethod((PLATFORM_BANGLADESH_PAYMENT as any)?.rocket),
    bank: null,
  });
  const [platformMethods, setPlatformMethods] = useState<Record<string, PlatformMethod | null>>(fallbackMethods);
  const [platformLoading, setPlatformLoading] = useState(false);

  const loadPlatformMethods = async () => {
    setPlatformLoading(true);
    try {
      const data: any = await fetchPlatformPaymentSettings();
      const root = data?.data ?? data;
      const hasGlobalRecord = !!(
        root?.bangladesh || root?.methods || root?.paymentSettings?.bangladesh ||
        root?.bkash || root?.nagad || root?.rocket || root?.bank
      );
      // A saved global record is authoritative (sanitize already
      // restores the enabled bKash/Nagad/Rocket defaults over an
      // old disabled/empty seed). Fall back only if nothing saved.
      setPlatformMethods(hasGlobalRecord ? normalizePlatformSettings(data) : fallbackMethods());
    } catch {
      setPlatformMethods(fallbackMethods());
    } finally {
      setPlatformLoading(false);
    }
  };

  useEffect(() => {
    loadPlatformMethods();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const langDict = subTranslations[language] || subTranslations['en'];

  // Calculate prices using the single source of truth with live exchange rates
  const proPricing = calculatePlanPricing('Pro', billingCycle, isBDT, displayCurrency, exchangeRates, language);
  const premiumPricing = calculatePlanPricing('Premium', billingCycle, isBDT, displayCurrency, exchangeRates, language);
  const freePricing = calculatePlanPricing('Free', billingCycle, isBDT, displayCurrency, exchangeRates, language);

  const displayPlanName = (plan?: string | null) => {
    const normalized =
      plan === 'Business' || plan === 'Lifetime' ? 'Premium' : plan === 'Tier2' ? 'Pro' : plan || '';
    return isBn
      ? ({ Free: 'ফ্রি', Pro: 'প্রো', Premium: 'প্রিমিয়াম' } as Record<string, string>)[normalized] || normalized
      : normalized;
  };
  const cycleLabel = (cycle: string) =>
    isBn
      ? ({ monthly: 'মাসিক', six_months: '৬ মাস', yearly: 'বার্ষিক', five_year: '৫ বছর' } as Record<string, string>)[cycle] || cycle
      : cycle === 'five_year'
        ? '5-Year'
        : cycle;
  const providerLabel = (name: string) =>
    isBn
      ? ({ 'Bank Transfer': 'ব্যাংক ট্রান্সফার', 'Credit / Debit Card': 'ক্রেডিট / ডেবিট কার্ড', 'Paddle Checkout': 'Paddle চেকআউট' } as Record<string, string>)[name] || name
      : name;
  const methodTypeLabel = (type?: string) =>
    isBn
      ? ({ Personal: 'পার্সোনাল', Merchant: 'মার্চেন্ট', Agent: 'এজেন্ট', 'Send Money': 'সেন্ড মানি' } as Record<string, string>)[type || ''] || type || ''
      : type || '';

  // Provider cards: Bangladesh methods come from global platform
  // settings (bKash/Nagad/Rocket enabled on 01915181309 by
  // default); a method the owner disabled shows as coming soon.
  // International card/PayPal checkout is not live yet: always coming soon.
  const providerCard = (id: string, name: string, region: PaymentRegionId, logoType: PaymentProviderConfig['logoType']): PaymentProviderConfig => {
    const found = PAYMENT_PROVIDERS.find((p) => p.id === id || (id === 'bank' && p.id === 'bank_transfer'));
    if (found) return { ...found, id, name };
    const base = PAYMENT_PROVIDERS.find((p) => p.id === 'bkash');
    return {
      id, name, region, enabled: false,
      currency: region === 'bangladesh' ? 'BDT' : 'USD',
      currencySymbol: region === 'bangladesh' ? '৳' : '$',
      description: '', logoType,
      supportedPlans: base?.supportedPlans as PaymentProviderConfig['supportedPlans'],
    };
  };
  const bangladeshProviders = [
    providerCard('bkash', 'bKash', 'bangladesh', 'bkash'),
    providerCard('nagad', 'Nagad', 'bangladesh', 'nagad'),
    providerCard('rocket', 'Rocket', 'bangladesh', 'rocket'),
    providerCard('bank', 'Bank Transfer', 'bangladesh', 'bank'),
  ];
  const internationalProviders = [
    providerCard('card', 'Credit / Debit Card', 'international', 'card'),
    providerCard('paypal', 'PayPal', 'international', 'paypal'),
    providerCard('paddle_checkout', 'Paddle Checkout', 'international', 'card'),
  ];
  const regionProviders = activeRegion === 'bangladesh' ? bangladeshProviders : internationalProviders;
  const isProviderAvailable = (provider: PaymentProviderConfig) =>
    provider.region === 'bangladesh' && !!platformMethods[provider.id]?.enabled;
  const availableProviders = bangladeshProviders.filter(isProviderAvailable);
  const selectedProvider =
    availableProviders.find((p) => p.id === selectedProviderId) || availableProviders[0];

  const getBangladeshMethodConfig = (providerId: string) => platformMethods[providerId] || null;

  const getPlanAmount = (
    provider: PaymentProviderConfig | undefined,
    plan: 'Pro' | 'Business' | null,
    cycle: BillingCycle
  ) => {
    if (!provider || !plan) return 0;
    const costs = provider.supportedPlans[plan] || provider.supportedPlans.Premium;
    if (!costs) return 0;
    if (cycle === 'five_year') return costs.fiveYear || costs.five_year || costs.yearly * 4;
    if (cycle === 'yearly') return costs.yearly;
    if (cycle === 'six_months') return costs.sixMonths || costs.six_months || costs.monthly * 6;
    return costs.monthly;
  };

  const handleSelectPlan = (planName: 'Free' | 'Pro' | 'Business' | 'Premium') => {
    if (planName === 'Free') {
      updateUser({ subscriptionPlan: 'Free' });
      return;
    }
    setRequestPlan(planName === 'Premium' ? 'Business' : planName);
    setActiveRegion('bangladesh');
    setSelectedProviderId('bkash');
    setTransactionId('');
    setSubmitError(null);
    loadPlatformMethods();
  };

  const handleRegionChange = (region: PaymentRegionId) => {
    setActiveRegion(region);
    setSubmitError(null);
  };

  const handleFormSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestPlan || isSubmitting) return;
    if (!selectedProvider) {
      setSubmitError(isBn ? 'এখন বাংলাদেশের কোনো পেমেন্ট মাধ্যম অ্যাভেইলেবল নেই। yearinvo@gmail.com-এ ইমেইল করে সাপোর্টে যোগাযোগ করুন।' : 'No Bangladesh payment method is available right now. Please contact support by email at yearinvo@gmail.com.');
      return;
    }
    const trxId = transactionId.trim();
    if (!trxId) {
      setSubmitError(isBn ? 'হাতে যাচাই করার জন্য আপনার পেমেন্টের লেনদেন আইডি দিন।' : 'Please enter the Transaction ID from your payment so we can verify it manually.');
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await requestSubscription({
        requestedPlan: requestPlan,
        billingCycle,
        paymentMethod: selectedProvider.name,
        paymentRegion: 'bangladesh',
        paymentProvider: selectedProvider.name,
        currency: selectedProvider.currency,
        transactionId: trxId,
        amount: getPlanAmount(selectedProvider, requestPlan, billingCycle),
      });
      setRequestPlan(null);
      setSubmittedSuccess(true);
      setTimeout(() => setSubmittedSuccess(false), 8000);
    } catch (err: any) {
      setSubmitError(isBn ? 'পেমেন্টের আবেদন জমা দেওয়া যায়নি। আবার চেষ্টা করুন, অথবা লেনদেন আইডিসহ yearinvo@gmail.com-এ ইমেইল করুন।' : err?.message || 'Could not submit your payment request. Please try again, or email yearinvo@gmail.com with your Transaction ID.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 pb-8 max-w-6xl mx-auto">
      {/* Header Section */}
      <div className="text-center max-w-2xl mx-auto space-y-2.5">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ff5c01]/10 text-[#ff5c01] border border-[#ff5c01]/20 text-xs font-bold uppercase tracking-wide">
          <Crown className="w-3.5 h-3.5 text-[#ff5c01]" />
          <span>{langDict.badge}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
          {langDict.title}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          {langDict.subtitle}
        </p>

        {/* Status Banners */}
        {user?.subscriptionStatus === 'pending' && (
          <div className="mt-4 p-4 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-2">
            <Crown className="w-4 h-4 text-amber-400 animate-pulse" />
            <span>
              {isBn ? (
                <><strong>{displayPlanName(user.pendingPlan)} প্ল্যানে</strong> আপগ্রেডের আপনার আবেদন এখন প্ল্যাটফর্ম মালিকের হাতে যাচাইয়ের অপেক্ষায় আছে।</>
              ) : (
                <>Your request to upgrade to the <strong>{displayPlanName(user.pendingPlan)} Plan</strong> is currently pending manual verification by the platform owner.</>
              )}
            </span>
          </div>
        )}

        {user?.subscriptionStatus === 'cancelled' && (
          <div className="mt-4 p-4 bg-rose-500/10 border border-rose-500/30 text-rose-400 rounded-2xl text-xs text-center space-y-1">
            <p className="font-bold flex items-center justify-center gap-2">
              <XCircle className="w-4 h-4 text-rose-400" />
              <span>{isBn ? 'আপনার আগের সাবস্ক্রিপশন প্ল্যান প্ল্যাটফর্ম মালিক প্রত্যাহার / বাতিল করেছেন।' : 'Your previous subscription plan was revoked / cancelled by the platform owner.'}</span>
            </p>
            <p className="text-[11px] text-slate-400">
              {isBn ? 'আপনি এখন ফ্রি প্ল্যানে আছেন। আপনার স্টোরের সব প্রোডাক্ট, স্টক, সেলস হিস্ট্রি ও ব্যবসায়িক তথ্য নিরাপদে সংরক্ষিত আছে।' : 'You are currently on the Free Plan. All your store products, inventory, sales history, and business data remain safely preserved.'}
            </p>
          </div>
        )}

        {submittedSuccess && (
          <div className="mt-4 p-4 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-2xl text-xs font-bold text-center flex items-center justify-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
            <span>
              {isBn ? 'পেমেন্টের আবেদন জমা হয়েছে। প্ল্যাটফর্ম মালিক আপনার লেনদেন আইডি হাতে যাচাই করে অ্যাপ্রুভালের পর প্ল্যান চালু করবেন।' : 'Payment request submitted. The platform owner will verify your Transaction ID manually and activate your plan after approval.'}
            </span>
          </div>
        )}

        {/* Billing Cycle Toggle (1 Month / 6 Months / 1 Year / 5 Years) */}
        <div className="pt-3 flex items-center justify-center">
          <div className="bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700/80 inline-flex flex-wrap items-center justify-center gap-1">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {langDict.monthly}
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('six_months')}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                billingCycle === 'six_months'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>{langDict.sixMonths}</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-black uppercase ${
                billingCycle === 'six_months' ? 'bg-white text-amber-700' : 'bg-amber-500/10 text-amber-500'
              }`}>
                {langDict.sixMonthsDiscount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                billingCycle === 'yearly'
                  ? 'bg-[#ff5c01] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>{langDict.yearly}</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-black uppercase ${
                billingCycle === 'yearly' ? 'bg-white text-[#ff5c01]' : 'bg-[#ff5c01]/10 text-[#ff5c01]'
              }`}>
                {langDict.discountBadge}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('five_year')}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                billingCycle === 'five_year'
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span>{langDict.fiveYear}</span>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-black uppercase ${
                billingCycle === 'five_year' ? 'bg-white text-purple-700' : 'bg-purple-500/10 text-purple-500'
              }`}>
                {langDict.fiveYearDiscount}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Pricing Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        {/* 1. FREE PLAN CARD */}
        <div
          className={`relative rounded-3xl p-5 transition-all flex flex-col justify-between bg-white dark:bg-slate-900 border ${
            currentPlan === 'Free'
              ? 'border-2 border-slate-700 dark:border-slate-500 shadow-md'
              : 'border-slate-200 dark:border-slate-800 shadow-xs hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          {currentPlan === 'Free' && (
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-extrabold uppercase tracking-wider shadow-xs">
              {langDict.currentPlanTag}
            </div>
          )}

          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-slate-500" />
              <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                {langDict.freePlanTitle}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {langDict.freePlanDesc}
            </p>

            <div className="my-3">
              <div className="text-3xl font-black text-slate-900 dark:text-slate-100">
                {freePricing.totalFormatted}
              </div>
              <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-0.5">
                {langDict.freeLifetime}
              </p>
            </div>

            <div className={`space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 ${showAllFeatures ? '' : '[&>*:nth-child(n+6)]:hidden'}`}>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.sellSystemEnabled}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.upTo5Products}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.upTo500Stock}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.upTo50SalesDay}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicProductMgmt}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicStockView}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.customerDirectory}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.orderHistory}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicReportAnalysis}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.mobileAppAccess}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicNotifications}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.standardSupport}</span>
              </div>
            </div>
          </div>

          <div className="pt-4">
            <button
              type="button"
              disabled={currentPlan === 'Free' || paidPlanActive}
              title={paidPlanActive ? downgradeNote : undefined}
              onClick={() => handleSelectPlan('Free')}
              className={`w-full py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${
                currentPlan === 'Free'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-200 dark:border-slate-700/60'
                  : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800'
              }`}
            >
              {currentPlan === 'Free' ? langDict.activePlanBtn : paidPlanActive ? (isBn ? `মেয়াদ শেষ হলে (${expiryText})` : `Available after expiry (${expiryText})`) : langDict.switchToFreeBtn}
            </button>
            {paidPlanActive && <p className="mt-2 text-[11px] text-amber-500 font-semibold">{downgradeNote}</p>}
          </div>
        </div>

        {/* 2. PRO PLAN CARD */}
        <div
          className={`relative rounded-3xl p-5 transition-all flex flex-col justify-between bg-white dark:bg-slate-900 border-2 ${
            isProActive
              ? 'border-emerald-500 ring-2 ring-emerald-500/20'
              : isProPending
              ? 'border-amber-500 ring-2 ring-amber-500/30'
              : 'border-[#ff5c01] shadow-lg ring-2 ring-[#ff5c01]/10'
          }`}
        >
          <div className={`absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider shadow-xs ${
            isProActive
              ? 'bg-emerald-600 text-white'
              : isProPending
              ? 'bg-amber-500 text-slate-950 font-black ring-2 ring-amber-400'
              : 'bg-[#ff5c01] text-white'
          }`}>
            {isProActive
              ? langDict.currentPlanTag
              : isProPending
              ? (isBn ? 'আবেদন অপেক্ষমাণ' : 'PENDING REQUEST')
              : langDict.proPopularBadge}
          </div>

          <div>
            <div className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-[#ff5c01]" />
              <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                {langDict.proPlanTitle}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {langDict.proPlanDesc}
            </p>

            <div className="my-3">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black text-[#ff5c01]">
                  {proPricing.totalFormatted}
                </span>
                <span className="text-xs text-slate-500 font-bold">
                  {billingCycle === 'monthly'
                    ? langDict.perMonth
                    : billingCycle === 'six_months'
                    ? langDict.perSixMonths
                    : billingCycle === 'yearly'
                    ? langDict.perYear
                    : langDict.perFiveYear}
                </span>
              </div>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400 mt-0.5">
                {billingCycle === 'monthly'
                  ? (<>{proPricing.effectiveMonthlyFormatted}{isBn ? '/মাস' : '/mo'} • {isBn ? 'প্রতি মাসে একই দাম' : 'same price every month'}</>)
                  : `${proPricing.effectiveMonthlyFormatted}${isBn ? '/মাস' : '/mo'} • ${proPricing.discountPercent}% ${isBn ? 'ছাড়' : 'OFF'}`}
              </p>
            </div>

            <div className={`space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 ${showAllFeatures ? '' : '[&>*:nth-child(n+6)]:hidden'}`}>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.unlimitedProducts}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.unlimitedStock}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.unlimitedSales}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.sellSystemEnabled}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicProductMgmt}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicStockView}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.advancedStockMgmt}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.customerDirectory}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.orderHistory}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.purchaseSupplierMgmt}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.pdfInvoices}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.detailedSalesReports}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.profitLossReporting}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.cloudBackupExport}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.mobileAppAccess}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicNotifications}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.standardSupport}</span>
              </div>
            </div>
          </div>

          <div className="pt-4">
            <button
              type="button"
              disabled={isProPending || (isPremiumActive && paidPlanActive)}
              title={isPremiumActive && paidPlanActive ? downgradeNote : undefined}
              onClick={() => handleSelectPlan('Pro')}
              className={`w-full py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                isProActive
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 cursor-not-allowed font-extrabold'
                  : isProPending
                  ? 'bg-amber-500/20 text-amber-500 dark:text-amber-400 border border-amber-500/50 cursor-not-allowed font-extrabold'
                  : 'bg-[#ff5c01] hover:bg-[#e05100] text-white shadow-md shadow-[#ff5c01]/25'
              }`}
            >
              {isPremiumActive && paidPlanActive ? (
                <span>{isBn ? 'প্রিমিয়ামে অন্তর্ভুক্ত ✓' : 'Included in Premium ✓'}</span>
              ) : isProActive ? (
                <span>{isBn ? 'প্রো নবায়ন / বাড়ান' : 'Renew / Extend Pro'}</span>
              ) : isProPending ? (
                <>
                  <Clock className="w-3.5 h-3.5 animate-spin text-amber-500" />
                  <span>{isBn ? 'অপেক্ষমাণ (অ্যাপ্রুভালের অপেক্ষায়)' : 'Pending Approval'}</span>
                </>
              ) : (
                <span>{langDict.upgradeProBtn}</span>
              )}
            </button>
          </div>
        </div>

        {/* 3. PREMIUM PLAN CARD */}
        <div
          className={`relative rounded-3xl p-5 transition-all flex flex-col justify-between bg-white dark:bg-slate-900 border ${
            isPremiumActive
              ? 'border-2 border-emerald-500 ring-2 ring-emerald-500/20 shadow-md'
              : isPremiumPending
              ? 'border-2 border-amber-500 ring-2 ring-amber-500/30 shadow-md'
              : 'border-slate-200 dark:border-slate-800 shadow-xs hover:border-[#ff5c01]/60'
          }`}
        >
          {isPremiumActive ? (
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-extrabold uppercase tracking-wider shadow-xs">
              {isBn ? 'বর্তমান অ্যাক্টিভ প্ল্যান' : langDict.currentPlanTag}
            </div>
          ) : isPremiumPending ? (
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-black uppercase tracking-wider ring-2 ring-amber-400">
              {isBn ? 'আবেদন অপেক্ষমাণ' : 'PENDING REQUEST'}
            </div>
          ) : (
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-slate-900 text-white text-[11px] font-extrabold uppercase tracking-wider border border-[#ff5c01]/30">
              {langDict.recommended}
            </div>
          )}

          <div>
            <div className="flex items-center gap-2">
              <Crown className="w-5 h-5 text-[#ff5c01]" />
              <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                {langDict.premiumPlanTitle}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {langDict.premiumPlanDesc}
            </p>

            <div className="my-3">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black text-slate-900 dark:text-slate-100">
                  {premiumPricing.totalFormatted}
                </span>
                <span className="text-xs text-slate-500 font-bold">
                  {billingCycle === 'monthly'
                    ? langDict.perMonth
                    : billingCycle === 'six_months'
                    ? langDict.perSixMonths
                    : billingCycle === 'yearly'
                    ? langDict.perYear
                    : langDict.perFiveYear}
                </span>
              </div>
              <p className="text-[11px] font-bold text-[#ff5c01] mt-0.5">
                {billingCycle === 'monthly'
                  ? (<>{premiumPricing.effectiveMonthlyFormatted}{isBn ? '/মাস' : '/mo'} • {isBn ? 'সম্পূর্ণ সীমাহীন' : 'Full POS & Team Access'}</>)
                  : `${premiumPricing.effectiveMonthlyFormatted}${isBn ? '/মাস' : '/mo'} • ${premiumPricing.discountPercent}% ${isBn ? 'ছাড়' : 'OFF'}`}
              </p>
            </div>

            <div className={`space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 ${showAllFeatures ? '' : '[&>*:nth-child(n+6)]:hidden'}`}>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.unlimitedProducts}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.unlimitedStock}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.unlimitedSales}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.sellSystemEnabled}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicProductMgmt}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicStockView}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.advancedStockMgmt}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.customerDirectory}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.orderHistory}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.purchaseSupplierMgmt}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.pdfInvoices}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.detailedSalesReports}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.profitLossReporting}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.cloudBackupExport}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.mobileAppAccess}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.basicNotifications}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.standardSupport}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.posSystemUnlocked}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.personalLedgerIncluded}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.barcodePrinting}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.qrCodeUnlocked}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.teamUnlocked}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.payrollIncluded}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.smartReorderIncluded}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.aiInsightsIncluded}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.customerLoyaltyIncluded}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.auditLogIncluded}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.multiStoreMultiUser}</span>
              </div>
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>{langDict.apiPrioritySupport}</span>
              </div>
            </div>
          </div>

          <div className="pt-4">
            <button
              type="button"
              disabled={isPremiumPending || currentPlan === 'Lifetime'}
              onClick={() => handleSelectPlan('Premium')}
              className={`w-full py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                isPremiumActive
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 cursor-not-allowed font-extrabold'
                  : isPremiumPending
                  ? 'bg-amber-500/20 text-amber-500 dark:text-amber-400 border border-amber-500/50 cursor-not-allowed font-extrabold'
                  : 'bg-[#ff5c01] hover:bg-[#e05100] text-white shadow-md shadow-[#ff5c01]/20'
              }`}
            >
              {currentPlan === 'Lifetime' ? (
                <span>{langDict.activePlanBtn}</span>
              ) : isPremiumActive ? (
                <span>{isBn ? 'প্রিমিয়াম নবায়ন / বাড়ান' : 'Renew / Extend Premium'}</span>
              ) : isPremiumPending ? (
                <>
                  <Clock className="w-3.5 h-3.5 animate-spin text-amber-500" />
                  <span>{isBn ? 'অপেক্ষমাণ (অ্যাপ্রুভালের অপেক্ষায়)' : 'Pending Approval'}</span>
                </>
              ) : (
                <span>{langDict.upgradePremiumBtn}</span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Feature Matrix Table */}
      <div className="pt-4">
        <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-5">
          <div className="text-center space-y-1">
            <h2 className="text-lg font-black text-slate-900 dark:text-slate-100">
              {langDict.matrixTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {langDict.matrixSubtitle}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-bold uppercase">
                <tr>
                  <th className="p-3.5 min-w-[200px]">{isBn ? 'ব্যবস্থার সুবিধা' : 'System Features'}</th>
                  <th className="p-3.5 text-center min-w-[100px]">{isBn ? 'ফ্রি (৩০ দিনের ট্রায়াল)' : 'Free (30-Day Trial)'}</th>
                  <th className="p-3.5 text-center min-w-[120px] text-[#ff5c01]">
                    {isBn ? 'প্রো' : 'Pro'} ({proPricing.effectiveMonthlyFormatted}{isBn ? '/মাস' : '/mo'})
                  </th>
                  <th className="p-3.5 text-center min-w-[120px] text-[#ff5c01]">
                    {isBn ? 'প্রিমিয়াম' : 'Premium'} ({premiumPricing.effectiveMonthlyFormatted}{isBn ? '/মাস' : '/mo'})
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-medium text-slate-700 dark:text-slate-300">
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'লিস্টের প্রোডাক্টের সীমা' : 'Catalog Product Limit'}</td>
                  <td className="p-3.5 text-center text-slate-500 font-bold">{isBn ? 'ম্যাক্সিমাম ৫টি প্রোডাক্ট' : '5 Products Max'}</td>
                  <td className="p-3.5 text-center font-bold text-[#ff5c01]">{isBn ? 'সীমাহীন' : 'Unlimited'}</td>
                  <td className="p-3.5 text-center font-bold text-[#ff5c01]">{isBn ? 'সীমাহীন' : 'Unlimited'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'মোট স্টক ধারণক্ষমতা' : 'Total Inventory Stock Capacity'}</td>
                  <td className="p-3.5 text-center text-slate-500 font-bold">{isBn ? 'ম্যাক্সিমাম ৫০০টি' : '500 Pieces Max'}</td>
                  <td className="p-3.5 text-center font-bold text-[#ff5c01]">{isBn ? 'সীমাহীন' : 'Unlimited'}</td>
                  <td className="p-3.5 text-center font-bold text-[#ff5c01]">{isBn ? 'সীমাহীন' : 'Unlimited'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'দৈনিক বিক্রি লেনদেন' : 'Daily Sales Transactions'}</td>
                  <td className="p-3.5 text-center text-slate-500 font-bold">{isBn ? 'দিনে ৫০টি বিক্রি' : '50 Sales / Day'}</td>
                  <td className="p-3.5 text-center font-bold text-[#ff5c01]">{isBn ? 'সীমাহীন' : 'Unlimited'}</td>
                  <td className="p-3.5 text-center font-bold text-[#ff5c01]">{isBn ? 'সীমাহীন' : 'Unlimited'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'কুইক সেল কাউন্টার ও অর্ডার ইতিহাস' : 'Quick Sale Counter & Order History'}</td>
                  <td className="p-3.5 text-center text-emerald-600 dark:text-emerald-400 font-bold">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                  <td className="p-3.5 text-center text-emerald-600 dark:text-emerald-400 font-bold">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                  <td className="p-3.5 text-center text-emerald-600 dark:text-emerald-400 font-bold">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'পয়েন্ট অব সেল (POS) কাউন্টার' : 'Point of Sale (POS) Counter'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ' : 'Locked'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ (শুধু প্রিমিয়াম)' : 'Locked (Premium Only)'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'পার্সোনাল লেজার' : 'Personal Ledger'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ' : 'Locked'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ (শুধু প্রিমিয়াম)' : 'Locked (Premium Only)'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'বারকোড ও QR কোড তৈরি ও ছাপা' : 'Barcode & QR Code Generator & Printing'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ' : 'Locked'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ (শুধু প্রিমিয়াম)' : 'Locked (Premium Only)'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'টিম মেম্বার ম্যানেজমেন্ট ও পারমিশন' : 'Team Member Management & Permissions'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ' : 'Locked'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ (শুধু প্রিমিয়াম)' : 'Locked (Premium Only)'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'সম্পূর্ণ প্রবেশ' : 'Full Access'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'এমপ্লয়ি বেতন ম্যানেজমেন্ট' : 'Employee Payroll & Salary Management'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ' : 'Locked'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ (শুধু প্রিমিয়াম)' : 'Locked (Premium Only)'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'স্মার্ট পুনঃপারচেজ ব্যবস্থা' : 'Smart Reorder System'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ' : 'Locked'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ (শুধু প্রিমিয়াম)' : 'Locked (Premium Only)'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'AI ব্যবসা উপদেষ্টা' : 'AI Business Advisor'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'শীঘ্রই আসছে' : 'Coming soon'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'শীঘ্রই আসছে' : 'Coming soon'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'শীঘ্রই আসছে' : 'Coming soon'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'কাস্টমার লয়্যালটি পয়েন্ট (হাতে সমন্বয়)' : 'Customer Loyalty Points (manual adjustment)'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ' : 'Locked'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ (শুধু প্রিমিয়াম)' : 'Locked (Premium Only)'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'অডিট লগ ও নিরাপত্তা ইতিহাস' : 'Audit Log & Security Trail'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ' : 'Locked'}</td>
                  <td className="p-3.5 text-center text-slate-400">{isBn ? 'বন্ধ (শুধু প্রিমিয়াম)' : 'Locked (Premium Only)'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'অন্তর্ভুক্ত' : 'Included'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'পারচেজ, সাপ্লায়ার ও বাকি ম্যানেজমেন্ট' : 'Purchases, Suppliers & Due Management'}</td>
                  <td className="p-3.5 text-center text-slate-500 font-bold">{isBn ? 'প্রাথমিক' : 'Basic'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'সম্পূর্ণ প্রবেশ' : 'Full Access'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'সম্পূর্ণ প্রবেশ' : 'Full Access'}</td>
                </tr>
                <tr>
                  <td className="p-3.5 font-bold">{isBn ? 'রিপোর্ট ও প্রফিট-লস অ্যানালাইসিস' : 'Reports & Profit & Loss Analytics'}</td>
                  <td className="p-3.5 text-center text-slate-500">{isBn ? 'প্রাথমিক' : 'Basic'}</td>
                  <td className="p-3.5 text-center text-emerald-600 dark:text-emerald-400 font-bold">{isBn ? 'সাধারণ প্রফিট-লস' : 'Standard P&L'}</td>
                  <td className="p-3.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{isBn ? 'উন্নত অ্যানালাইসিস' : 'Advanced Analytics'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* PLAN UPGRADE PAYMENT SELECTION MODAL */}
      {requestPlan && (
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/85 backdrop-blur-md p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="mx-auto my-auto bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 max-w-2xl w-full space-y-4 shadow-2xl text-slate-100 overflow-y-auto" style={{ maxHeight: 'calc(100dvh - 24px)' }}>
            {/* YearInvo Brand Top Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <YearInvoLogo size={38} />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-black text-lg text-white tracking-tight">
                      YearInvo
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20">
                      {isBn ? 'চেকআউট' : 'Checkout'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 font-medium">
                    {isBn ? `${displayPlanName(requestPlan)} প্ল্যানে আপগ্রেড (${cycleLabel(billingCycle)} বিল)` : `Upgrade to ${displayPlanName(requestPlan)} Plan (${cycleLabel(billingCycle)} Billing)`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setRequestPlan(null)}
                className="text-slate-400 hover:text-white p-2 rounded-xl bg-slate-800/60 hover:bg-slate-800 transition-colors"
                aria-label={isBn ? 'মডাল বন্ধ করুন' : 'Close modal'}
              >
                ✕
              </button>
            </div>

            {/* Bangladesh manual payment is live; international checkout is coming soon */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex rounded-2xl border border-slate-800 bg-slate-950 p-1" role="tablist" aria-label={isBn ? 'পেমেন্ট অঞ্চল' : 'Payment region'}>
                {PAYMENT_REGIONS.map((region) => (
                  <button key={region.id} type="button" role="tab" aria-selected={activeRegion === region.id} onClick={() => handleRegionChange(region.id)} className={`rounded-xl px-4 py-2 text-xs font-extrabold transition-colors ${activeRegion === region.id ? 'bg-[#ff5c01] text-white' : 'text-slate-400 hover:text-white'}`}>
                    {isBn ? (region.id === 'bangladesh' ? 'বাংলাদেশ' : 'আন্তর্জাতিক') : region.title}{region.id === 'international' ? (isBn ? ' (শীঘ্রই আসছে)' : ' (Coming soon)') : ''}
                  </button>
                ))}
              </div>
              <span className="hidden text-[11px] font-semibold text-slate-500 sm:block">{activeRegion === 'bangladesh' ? (isBn ? 'হাতে পেমেন্ট — প্ল্যাটফর্ম মালিক যাচাই করেন' : 'Manual payment — verified by the platform owner') : (isBn ? 'কার্ড / PayPal — শীঘ্রই আসছে' : 'Card / PayPal — coming soon')}</span>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-400">{isBn ? 'পেমেন্ট মাধ্যম বেছে নিন' : 'Select Payment Method'}</span>
              <div className="grid grid-cols-2 gap-3">
                {regionProviders.map((provider) => {
                  const available = isProviderAvailable(provider);
                  const isSelected = available && selectedProvider?.id === provider.id;
                  const providerCost = getPlanAmount(provider, requestPlan, billingCycle);
                  return (
                    <button key={provider.id} type="button" disabled={!available} aria-pressed={isSelected} aria-label={available ? (isBn ? `${providerLabel(provider.name)} দিয়ে পেমেন্ট করুন` : `Pay with ${provider.name}`) : (isBn ? `${providerLabel(provider.name)} — শীঘ্রই আসছে, সাপোর্টে যোগাযোগ করুন` : `${provider.name} — coming soon, contact support`)} onClick={() => setSelectedProviderId(provider.id)} className={`relative flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-2xl border p-3 text-center transition-all ${isSelected ? 'border-[#ff5c01] bg-slate-900 ring-2 ring-[#ff5c01]/30' : 'border-slate-800 bg-slate-950/80'} ${available ? 'hover:border-slate-700 cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
                      {isSelected && <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#ff5c01] text-[11px] font-black text-white">✓</span>}
                      {provider.logoType === 'bkash' ? <BkashLogo /> : provider.logoType === 'nagad' ? <NagadLogo /> : provider.logoType === 'rocket' ? <RocketLogo /> : provider.logoType === 'bank' ? <BankTransferLogo /> : provider.logoType === 'paypal' ? <PayPalLogoComponent /> : <CardLogosComponent />}
                      <span className="text-xs font-extrabold text-white">{providerLabel(provider.name)}</span>
                      {available ? (
                        <span className="text-xs font-black text-emerald-400">{provider.currencySymbol}{providerCost}<span className="text-[11px] font-semibold text-slate-400">/{isBn ? (billingCycle === 'five_year' ? '৫ বছর' : billingCycle === 'yearly' ? 'বছর' : billingCycle === 'six_months' ? '৬ মাস' : 'মাস') : (billingCycle === 'five_year' ? '5yr' : billingCycle === 'yearly' ? 'yr' : billingCycle === 'six_months' ? '6mo' : 'mo')}</span></span>
                      ) : (
                        <span className="text-[11px] font-bold text-amber-400">{isBn ? 'শীঘ্রই আসছে / সাপোর্টে যোগাযোগ করুন' : 'Coming soon / contact support'}</span>
                      )}
                    </button>
                  );
                })}
              </div>
              {platformLoading && activeRegion === 'bangladesh' && (
                <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {isBn ? 'পেমেন্টের ডিটেইলস লোড হচ্ছে…' : 'Loading payment details…'}</p>
              )}
            </div>

            {activeRegion === 'international' ? (
              <div className="space-y-4">
                <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-200 text-xs flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold">{isBn ? 'আন্তর্জাতিক চেকআউট শীঘ্রই আসছে' : 'International checkout is coming soon'}</p>
                    <p className="leading-relaxed text-amber-300/90">
                      {isBn ? 'কার্ড, PayPal ও Paddle পেমেন্ট এখনও অ্যাভেইলেবল নয়। বাংলাদেশের পেমেন্ট মাধ্যমে হাতে পেমেন্ট করুন, অথবা ইমেইলে সাপোর্টে যোগাযোগ করুন' : 'Card, PayPal and Paddle payments are not available yet. Please pay manually using a Bangladesh payment method, or contact support by email at'}{' '}
                      <a href="mailto:yearinvo@gmail.com" className="underline font-bold">yearinvo@gmail.com</a>{' '}
                      {isBn ? '— আমরা আপগ্রেডে সাহায্য করব।' : 'and we will help you upgrade.'}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-3">
                  <button type="button" onClick={() => setRequestPlan(null)} className="px-4 py-2.5 bg-slate-800 text-slate-300 rounded-xl text-xs font-bold cursor-pointer hover:bg-slate-700 transition-colors">{isBn ? 'বাতিল' : 'Cancel'}</button>
                  <button type="button" onClick={() => handleRegionChange('bangladesh')} className="px-5 py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white rounded-xl text-xs font-extrabold cursor-pointer transition-colors">{isBn ? 'বাংলাদেশের মাধ্যমে পেমেন্ট করুন' : 'Pay with Bangladesh method'}</button>
                </div>
              </div>
            ) : !selectedProvider ? (
              <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-amber-200 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {isBn ? 'এখন বাংলাদেশের কোনো পেমেন্ট মাধ্যম অ্যাভেইলেবল নেই। ইমেইলে সাপোর্টে যোগাযোগ করুন' : 'No Bangladesh payment method is available right now. Please contact support by email at'}{' '}
                  <a href="mailto:yearinvo@gmail.com" className="underline font-bold">yearinvo@gmail.com</a>{' '}
                  {isBn ? '— প্ল্যান আপগ্রেড করতে।' : 'to upgrade your plan.'}
                </p>
              </div>
            ) : (
              <>
                {(() => {
                  const methodCfg = getBangladeshMethodConfig(selectedProvider.id);
                  const isBank = selectedProvider.id === 'bank';
                  const number = methodCfg?.number || '';
                  const amount = getPlanAmount(selectedProvider, requestPlan, billingCycle);
                  return (
                    <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-950 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-bold text-slate-400">{isBank ? (isBn ? 'ব্যাংক অ্যাকাউন্ট নম্বর' : 'Bank Account Number') : (isBn ? 'পেমেন্ট নম্বর' : 'Payment Number')}{methodCfg?.type ? ` (${methodTypeLabel(methodCfg.type)})` : ''}</span>
                        <button type="button" aria-label={isBn ? `${providerLabel(selectedProvider.name)} পেমেন্ট নম্বর কপি করুন` : `Copy ${selectedProvider.name} payment number`} onClick={() => navigator.clipboard?.writeText(number)} className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-700">{isBn ? 'কপি করুন' : 'Copy'}</button>
                      </div>
                      <div className="break-all font-mono text-xl font-black tracking-wide text-amber-400">{number}</div>
                      {methodCfg?.accountName && <div className="text-xs font-semibold text-slate-300">{methodCfg.accountName}</div>}
                      {isBank && (methodCfg?.bankName || methodCfg?.branchName || methodCfg?.routingNumber) && (
                        <div className="text-xs font-semibold text-slate-300">{[methodCfg?.bankName, methodCfg?.branchName, methodCfg?.routingNumber ? `${isBn ? 'রাউটিং' : 'Routing'}: ${methodCfg.routingNumber}` : ''].filter(Boolean).join(' • ')}</div>
                      )}
                      {methodCfg?.instructions && <p className="whitespace-pre-line text-[11px] font-medium text-slate-400">{methodCfg.instructions}</p>}
                      <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-sm">
                        <span className="font-bold text-slate-400">{isBn ? 'অ্যামাউন্ট' : 'Amount'}</span>
                        <span className="font-black text-emerald-400">৳{amount}</span>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500">{isBn ? 'এই নম্বরে পেমেন্ট করে নিচে লেনদেন আইডি দিন।' : 'Pay to this number, then enter the Transaction ID below.'}</p>
                    </div>
                  );
                })()}

                <form onSubmit={handleFormSubmitRequest} className="space-y-4">
                  {submitError && (
                    <div role="alert" className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs font-medium">
                      {submitError}
                    </div>
                  )}

                  <div>
                    <label htmlFor="subscription-trxid" className="block text-xs font-bold text-slate-300 mb-1.5 flex items-center justify-between">
                      <span>{isBn ? 'লেনদেন আইডি / পেমেন্ট তথ্যসূত্র দিন' : 'Enter Transaction ID / Payment Reference'}</span>
                      <span className="text-[11px] text-slate-500 font-normal">{isBn ? 'হাতে যাচাইয়ের জন্য প্রয়োজন' : 'Required for manual verification'}</span>
                    </label>
                    <input
                      id="subscription-trxid"
                      type="text"
                      required
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder={isBn ? 'যেমন: আপনার bKash / Nagad / Rocket পেমেন্টের লেনদেন আইডি' : 'e.g. TrxID from your bKash / Nagad / Rocket payment'}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white focus:outline-none focus:border-[#ff5c01] focus:ring-1 focus:ring-[#ff5c01]"
                    />
                  </div>

                  <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 flex justify-between items-center text-xs">
                    <div>
                      <span className="text-slate-400 font-bold block">{isBn ? 'মোট আপগ্রেড অ্যামাউন্ট:' : 'Total Upgrade Amount:'}</span>
                      <span className="text-[11px] text-slate-500">
                        {isBn ? `${displayPlanName(requestPlan)} প্ল্যান (${cycleLabel(billingCycle)}) • ${providerLabel(selectedProvider.name)}` : `${displayPlanName(requestPlan)} Plan (${cycleLabel(billingCycle)}) • ${selectedProvider.name}`}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-black text-base text-emerald-400 block">
                        {selectedProvider.currencySymbol}
                        {getPlanAmount(selectedProvider, requestPlan, billingCycle)}{' '}
                        <span className="text-xs font-bold text-slate-400">{selectedProvider.currency}</span>
                      </span>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-400 flex items-start gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>
                      {isBn ? (<><strong>হাতে যাচাই:</strong> এটি অটো চেকআউট নয়। জমা দেওয়ার পর প্ল্যাটফর্ম মালিক আপনার লেনদেন আইডি যাচাই করে অ্যাপ্রুভালের পর প্ল্যান চালু করবেন। আপনার bKash/Nagad পিন বা ওটিপি কখনও কারও সঙ্গে ভাগ করবেন না।</>) : (<><strong>Manual verification:</strong> this is not an automatic checkout. After you submit, the platform owner checks your Transaction ID and activates your plan after approval. Never share your bKash/Nagad PIN or OTP with anyone.</>)}
                    </span>
                  </p>

                  <div className="flex justify-end gap-3 pt-2">
                    <button type="button" disabled={isSubmitting} onClick={() => setRequestPlan(null)} className="px-4 py-2.5 bg-slate-800 text-slate-300 rounded-xl text-xs font-bold cursor-pointer hover:bg-slate-700 disabled:opacity-50 transition-colors">
                      {isBn ? 'বাতিল' : 'Cancel'}
                    </button>
                    <button type="submit" disabled={isSubmitting} className="px-5 py-2.5 bg-[#ff5c01] hover:bg-[#e05100] text-white rounded-xl text-xs font-extrabold cursor-pointer shadow-lg shadow-[#ff5c01]/20 disabled:opacity-50 flex items-center gap-2 transition-colors">
                      {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{isSubmitting ? (isBn ? 'আবেদন জমা হচ্ছে...' : 'Submitting Request...') : (isBn ? 'যাচাইয়ের জন্য পেমেন্ট জমা দিন' : 'Submit Payment for Verification')}</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
