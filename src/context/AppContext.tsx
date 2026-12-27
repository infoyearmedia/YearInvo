import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { generateUniqueSku, generateUniqueBarcode } from '../utils/scanner';
import { compressImage } from '../utils/imageCompressor';
import { supabase } from '../lib/supabase';
import {
  getSupabaseSubscriptionRequests,
  createSupabaseSubscriptionRequest,
  updateSupabaseSubscriptionRequestStatus,
  updateSupabaseUserPlan,
  updateSupabaseUserProfile,
  getSupabaseUser,
  getSupabaseUserByEmail,
  getSupabaseAllUsers,
  updateSupabaseUserStatus,
  deleteSupabaseUserRow,
  upsertSupabaseUser,
  updateSupabaseStoreSettings,
  isPlatformOwnerEmail,
} from '../services/supabaseDbService';
import { findMyTeamMembership, upsertTeamMemberByEmail, removeTeamMember } from '../services/teamInvitations';
import {
  createNotificationForUser,
  fetchNotificationsFromCloud,
  saveNotificationsToCloud,
  markNotificationReadInCloud,
} from '../services/notificationService';
import {
  UserProfile,
  Product,
  Category,
  Brand,
  Customer,
  Supplier,
  Expense,
  Sale,
  Purchase,
  AppNotification,
  ActivityLog,
  BusinessSettings,
  Language,
  ThemeMode,
  StockAdjustment,
  DueCollection,
  CartItem,
  SubscriptionRequest,
  SubscriptionPlan,
  BillingCycle,
  UserRole,
  OwnerPaymentSettings,
  BangladeshPaymentConfig,
  DashboardPreferences,
  defaultDashboardPreferences,
  TeamMember,
  Employee,
  PayrollPayment,
  SalaryAdjustment,
  AuditLogEntry,
  CustomerLoyaltySettings,
  EmployeeDevice,
  Investment,
  CapitalWithdrawal,
  OnlineOrder,
  OnlineOrderItem,
  OnlineCustomer,
  OnlineBusinessSettings,
  OnlineOrderStatus,
  DeliveryPayer,
  defaultOnlineBusinessSettings,
  isOnlineBusinessEligible,
  OnlineProduct,
  PersonalContact,
  PersonalTransaction,
  PersonalTransactionType,
  TeamPermissions,
  TeamRole,
  roleDefaultPermissions,
  normalizePlanName,
  CanonicalSubscriptionPlan,
} from '../types';
import {
  getCurrentDeviceInfo,
  getOrCreateDeviceId,
  setLocalDeviceName,
} from '../utils/deviceSecurity';
import {
  saveUserCloudCollection,
  saveUserCloudCollectionsBatch,
  saveUserCloudRecords,
  subscribeToUserBusinessData,
} from '../services/cloudSyncService';
import { offlineDb } from '../services/offlineDb';
import { syncQueueService } from '../services/syncQueueService';
import {
  initialCategories,
  initialBrands,
  initialProducts,
  initialCustomers,
  initialSuppliers,
  initialExpenses,
  initialSales,
  initialPurchases,
  initialNotifications,
  initialInvestments,
  initialCapitalWithdrawals,
} from '../data/mockData';
import {
  demoCategories,
  demoBrands,
  demoProducts,
  demoCustomers,
  demoSuppliers,
  demoSales,
  demoPurchases,
  demoExpenses,
} from '../data/demoData';
import { translations } from '../i18n/translations';
import { isRtlLanguage, getDefaultLanguageForCountry, SUPPORTED_LANGUAGES } from '../i18n/languages';
import {
  formatNumber as formatNumberHelper,
  formatCurrency as formatCurrencyHelper,
  formatDate as formatDateHelper,
  formatMoney as formatMoneyHelper,
  roundMoney,
} from '../utils/format';
import {
  useExchangeRates,
  convertCurrency as convertCurrencyHelper,
  getExchangeRate as getExchangeRateHelper,
  normalizeCurrencyCode,
  getCurrencySymbol,
  FormatMoneyOptions,
} from '../services/currencyService';
import { isBangladeshCountry, getPlanLimits, PLAN_LIMITS } from '../config/pricing';
import { generateSystemNotifications } from '../services/notificationService';

/** Canonical plans only: Free / Pro / Premium / Lifetime (audit 29).
 * Legacy Business/Enterprise -> Premium, Tier2 -> Pro, Starter -> Free. */
export const normalizePlan = (rawPlan: any): CanonicalSubscriptionPlan =>
  normalizePlanName(rawPlan);

/** Local calendar date (YYYY-MM-DD) in a timezone — dashboard
 * "today" must follow the store's day, not UTC (audit 32). */
export const localDateString = (date: Date = new Date(), timeZone?: string): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }
};

/** Calendar-day key for a stored date value in the store timezone.
 * Plain YYYY-MM-DD values are already calendar days. */
export const dateKeyInTimeZone = (value: string, timeZone?: string): string => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) return value.slice(0, 10);
  return localDateString(parsed, timeZone);
};

const randomToken = (length: number): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
};

/** High-entropy document number (audit 38): date + 8 random
 * chars, so public invoice links cannot be guessed/enumerated. */
export const generateDocumentNumber = (prefix: string): string =>
  `${prefix}-${localDateString().replace(/-/g, '')}-${randomToken(8)}`;

export const calculateSubscriptionExpiry = (startDate: Date | string, billingPeriod: BillingCycle | string): string => {
  const start = new Date(startDate);
  const expiry = new Date(start);
  if (billingPeriod === 'five_year') {
    expiry.setFullYear(expiry.getFullYear() + 5);
  } else if (billingPeriod === 'yearly') {
    expiry.setFullYear(expiry.getFullYear() + 1);
  } else if (billingPeriod === 'six_months' || billingPeriod === 'six_month') {
    expiry.setMonth(expiry.getMonth() + 6);
  } else {
    // monthly
    expiry.setMonth(expiry.getMonth() + 1);
  }
  return expiry.toISOString();
};

interface AppContextType {
  // Auth & Profile
  user: UserProfile | null;
  /** Alias of `user` (only set after the session is verified). */
  currentUser: UserProfile | null;
  /** False until the Supabase session check finishes; gated UI
   * must not render from a cached profile before this (audit 18). */
  authChecked: boolean;
  isPlatformOwner: boolean;
  /** Store whose data is loaded (own id, or inviting owner's). */
  storeOwnerId: string | null;
  teamPermissions: TeamPermissions;
  hasPermission: (permission: keyof TeamPermissions) => boolean;
  /** Sync state of the most recent checkout (audit 21). */
  lastCheckoutSyncStatus: 'PENDING_SYNC' | 'SYNCED' | 'FAILED' | null;
  isEmailVerified: boolean;
  login: (email: string, pass: string) => Promise<{ success: boolean; message?: string; requiresEmailVerification?: boolean }>;
  signup: (data: Partial<UserProfile> & { password?: string }) => Promise<{ success: boolean; message?: string; requiresEmailVerification?: boolean }>;
  loginWithGoogle: () => Promise<{ success: boolean; message?: string }>;
  sendLoginCode: (email: string) => Promise<{ success: boolean; message?: string }>;
  verifyLoginCode: (email: string, token: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
  // Demo Mode (guest preview with sample data, no account, no cloud writes)
  isDemoMode: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => Promise<void>;
  updateProfile: (data: Partial<UserProfile>) => void;
  updateUser: (data: Partial<UserProfile>) => void;
  uploadProfilePhoto: (photoDataUrl: string) => Promise<void>;
  removeProfilePhoto: () => Promise<void>;

  // Platform Owner & User Management
  allUsers: UserProfile[];
  // Set when a suspended/blocked account tries to sign in; App.tsx
  // renders a blocked notice instead of the app while this is set.
  // Never set for the super-admin or the demo user.
  accountBlocked: { email: string; status: 'suspended' | 'blocked' } | null;
  clearAccountBlocked: () => void;
  updateUserRole: (userId: string, newRole: UserRole) => void;
  sendSupabasePasswordReset: (email: string) => Promise<{ success: boolean; message?: string }>;
  passwordRecoveryRequired: boolean;
  completePasswordReset: (newPassword: string) => Promise<{ success: boolean; message?: string }>;
  cancelPasswordRecovery: () => Promise<void>;
  suspendUser: (userId: string) => void;
  activateUser: (userId: string) => void;
  blockUser: (userId: string) => void;
  unblockUser: (userId: string) => void;
  deleteUser: (userId: string) => void;
  resetUserPassword: (userId: string, newPass?: string) => void;
  updateUserPlan: (userId: string, newPlan: SubscriptionPlan, billingPeriod?: BillingCycle) => void;
  updateUserData: (userId: string, data: Partial<UserProfile>) => void;
  refreshUsers: () => Promise<void>;

  // Subscription Approval & Activation System
  subscriptionRequests: SubscriptionRequest[];
  requestSubscription: (data: {
    requestedPlan: SubscriptionPlan;
    billingCycle: BillingCycle;
    paymentMethod: string;
    paymentRegion?: 'international' | 'bangladesh';
    paymentProvider?: string;
    currency?: string;
    transactionId?: string;
    amount: number;
  }) => Promise<boolean>;
  activateUserSubscription: (params: {
    userId: string;
    plan: SubscriptionPlan;
    billingPeriod: BillingCycle;
    paymentMethod?: string;
    paymentProvider?: string;
    paymentRegion?: 'international' | 'bangladesh';
    transactionId?: string;
    amount?: number;
    currency?: string;
  }) => Promise<void>;
  calculateSubscriptionExpiry: (startDate: Date | string, billingPeriod: BillingCycle | string) => string;
  approveSubscriptionRequest: (requestId: string) => Promise<void>;
  rejectSubscriptionRequest: (requestId: string, notes?: string) => Promise<void>;
  cancelSubscriptionRequest: (requestId: string, notes?: string) => Promise<void>;
  cancelUserSubscription: (userId: string, notes?: string) => Promise<void>;
  switchActivePlan: (targetPlan: SubscriptionPlan) => Promise<boolean>;
  cancelActivePendingRequest: () => Promise<boolean>;

  // Settings & Theme
  settings: BusinessSettings;
  updateSettings: (newSettings: Partial<BusinessSettings>) => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  t: (key: string) => string;
  formatNumber: (val: number | string | undefined | null, options?: { decimals?: number; useGrouping?: boolean }) => string;
  formatCurrency: (
    amount: number | string | undefined | null,
    options?: FormatMoneyOptions & { sourceCurrency?: string; displayCurrency?: string }
  ) => string;
  formatMoney: (
    amount: number | string | undefined | null,
    sourceCurrency?: string,
    displayCurrency?: string,
    locale?: Language | string,
    options?: FormatMoneyOptions
  ) => string;
  convertMoney: (amount: number, fromCurrency?: string, toCurrency?: string) => number;
  getExchangeRate: (fromCurrency: string, toCurrency?: string) => Promise<number>;
  storeBaseCurrency: string;
  displayCurrency: string;
  displayCurrencySymbol: string;
  exchangeRates: Record<string, number>;
  isExchangeRatesLoading: boolean;
  formatDate: (dateStr: string | Date | undefined | null) => string;

  // Dashboard Customization Preferences
  dashboardPreferences: DashboardPreferences;
  updateDashboardPreferences: (newPrefs: Partial<DashboardPreferences>) => Promise<void>;

  // Navigation
  activeTab: string;
  setActiveTab: (tab: string) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;

  // Entities Data
  products: Product[];
  categories: Category[];
  brands: Brand[];
  customers: Customer[];
  suppliers: Supplier[];
  expenses: Expense[];
  sales: Sale[];
  purchases: Purchase[];
  notifications: AppNotification[];
  activityLogs: ActivityLog[];
  adjustments: StockAdjustment[];
  dueCollections: DueCollection[];

  // POS State
  cart: CartItem[];
  addToCart: (product: Product) => void;
  removeFromCart: (productId: string) => void;
  updateCartQuantity: (productId: string, qty: number) => void;
  clearCart: () => void;
  checkoutPOS: (saleData: {
    customerId?: string;
    customerName: string;
    customerPhone?: string;
    discount: number;
    tax: number;
    paymentMethod: 'Cash' | 'Card' | 'bKash/Mobile' | 'Due/Credit' | 'Split';
    cashReceived: number;
    note?: string;
  }, options?: {
    // Quick Sale is free for all plans: pass { skipPosGate: true } so the
    // Premium POS gate does not block Quick Sale checkout. POS Register
    // (PosSystem) never passes this, so it stays Premium-only.
    skipPosGate?: boolean;
  }) => Promise<Sale>;

  // Categories & Brands CRUD
  addCategory: (name: string, description?: string) => Promise<void>;
  deleteCategory: (id: string) => Promise<void>;
  addBrand: (name: string, description?: string) => Promise<void>;
  deleteBrand: (id: string) => Promise<void>;

  // Product CRUD
  addProduct: (product: Omit<Product, 'id' | 'createdAt' | 'status'>) => Promise<Product>;
  updateProduct: (id: string, product: Partial<Product>) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  clearAllProducts: () => Promise<void>;

  // POS / QR Code Limit Helpers
  generatedProductCodes: string[];
  recordGeneratedCode: (productId: string) => boolean;
  isCodeGenerated: (productId: string) => boolean;
  removeGeneratedCode: (productId: string) => void;
  getGeneratedQRCount: (productId: string) => number;
  recordGeneratedQRCodes: (productId: string, requestedCount: number) => { success: boolean; message?: string };

  // Stock Actions
  adjustStock: (productId: string, quantityDelta: number, reason: string, type: 'addition' | 'reduction' | 'damage_writeoff' | 'audit_correction') => Promise<void>;

  // Customers & Suppliers CRUD
  addCustomer: (cust: Omit<Customer, 'id' | 'createdAt' | 'dueAmount' | 'totalSpent' | 'lifetimePurchasesCount'>) => Promise<Customer>;
  updateCustomer: (id: string, cust: Partial<Customer>) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  addSupplier: (supp: Omit<Supplier, 'id' | 'createdAt' | 'dueAmount' | 'totalPurchasesCount'>) => Promise<Supplier>;
  updateSupplier: (id: string, supp: Partial<Supplier>) => Promise<void>;
  deleteSupplier: (id: string) => Promise<void>;
  resetAllDataToZero: () => Promise<void>;
  loadSampleDemoData: () => Promise<void>;

  // Expenses & Purchases
  addExpense: (exp: Omit<Expense, 'id'>) => Promise<Expense>;
  updateExpense: (id: string, exp: Partial<Expense>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  addPurchase: (purchase: Omit<Purchase, 'id' | 'purchaseNo'>) => Promise<Purchase>;

  // Capital & Investment
  investments: Investment[];
  capitalWithdrawals: CapitalWithdrawal[];
  addInvestment: (inv: Omit<Investment, 'id' | 'createdAt' | 'updatedAt'>) => Promise<Investment>;
  updateInvestment: (id: string, inv: Partial<Investment>) => Promise<void>;
  deleteInvestment: (id: string) => Promise<void>;
  addCapitalWithdrawal: (w: Omit<CapitalWithdrawal, 'id' | 'createdAt' | 'updatedAt'>) => Promise<CapitalWithdrawal>;
  updateCapitalWithdrawal: (id: string, w: Partial<CapitalWithdrawal>) => Promise<void>;
  deleteCapitalWithdrawal: (id: string) => Promise<void>;

  // Due Collection
  collectDue: (data: { type: 'customer' | 'supplier'; entityId: string; amountPaid: number; paymentMethod: string; note?: string }) => Promise<DueCollection | undefined>;

  // Notifications
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Backup
  exportDataJSON: () => string;
  importDataJSON: (jsonStr: string) => boolean;

  // Team, Payroll, Audit & Loyalty
  teamMembers: TeamMember[];
  saveTeamMembers: (updated: TeamMember[]) => void;
  devices: EmployeeDevice[];
  saveDevices: (updated: EmployeeDevice[]) => void;
  requestDeviceAuthorization: (params?: { deviceName?: string; notes?: string }) => Promise<EmployeeDevice>;
  approveDevice: (deviceId: string) => Promise<void>;
  revokeDevice: (deviceId: string, reason?: string) => Promise<void>;
  deleteDevice: (deviceId: string) => Promise<void>;
  renameDevice: (deviceId: string, newName: string) => Promise<void>;
  currentDeviceId: string;
  currentDevice: EmployeeDevice | null;
  isCurrentDeviceAuthorized: boolean;
  employees: Employee[];
  saveEmployees: (updated: Employee[]) => void;
  payrollPayments: PayrollPayment[];
  savePayrollPayments: (updated: PayrollPayment[]) => void;
  salaryAdjustments: SalaryAdjustment[];
  saveSalaryAdjustments: (updated: SalaryAdjustment[]) => void;
  auditLogs: AuditLogEntry[];
  saveAuditLogs: (updated: AuditLogEntry[]) => void;
  loyaltySettings: CustomerLoyaltySettings;
  saveLoyaltySettings: (updated: CustomerLoyaltySettings) => void;
  isCloudSynced: boolean;

  // Online Business Mode
  onlineProducts: OnlineProduct[];
  onlineOrders: OnlineOrder[];
  onlineCustomers: OnlineCustomer[];
  onlineSettings: OnlineBusinessSettings;
  isOnlineBusinessActive: boolean;
  toggleOnlineBusinessMode: (enabled: boolean) => Promise<{ success: boolean; error?: string; reason?: 'free' | 'expired' | 'unauthorized' }>;
  updateOnlineSettings: (newSettings: Partial<OnlineBusinessSettings>) => Promise<void>;
  createOnlineProduct: (productData: Partial<OnlineProduct> & { name: string; sellingPrice: number }) => Promise<OnlineProduct>;
  updateOnlineProduct: (productIdOrData: string | OnlineProduct, updates?: Partial<OnlineProduct>) => Promise<void>;
  deleteOnlineProduct: (productId: string) => Promise<void>;
  createOnlineOrder: (orderData: Partial<OnlineOrder>) => Promise<OnlineOrder>;
  updateOnlineOrder: (orderId: string, updates: Partial<OnlineOrder>) => Promise<void>;
  updateOnlineOrderStatus: (
    orderId: string,
    status: OnlineOrderStatus,
    optionsOrReason?: string | {
      reason?: string;
      cancellationReason?: string;
      courierCost?: number;
      cancellationCost?: number;
      totalLoss?: number;
      cancelledBy?: string;
      cancellationStage?: string;
      returnReason?: string;
      returnedBy?: string;
      returnCourierCost?: number;
      totalReturnLoss?: number;
      notes?: string;
    }
  ) => Promise<void>;
  deleteOnlineOrder: (orderId: string) => Promise<void>;
  recordCodCollection: (orderId: string, amount: number, courierNote?: string) => Promise<void>;
  createOnlineCustomer: (customerData: Partial<OnlineCustomer>) => Promise<OnlineCustomer>;
  updateOnlineCustomer: (customerId: string, updates: Partial<OnlineCustomer>) => Promise<void>;

  // Personal Ledger ("ব্যক্তিগত খাতা" - Completely Isolated from Business Metrics)
  personalContacts: PersonalContact[];
  personalTransactions: PersonalTransaction[];
  addPersonalContact: (contact: Omit<PersonalContact, 'id' | 'createdAt'>) => Promise<PersonalContact>;
  updatePersonalContact: (id: string, updates: Partial<PersonalContact>) => Promise<void>;
  deletePersonalContact: (id: string) => Promise<void>;
  addPersonalTransaction: (tx: Omit<PersonalTransaction, 'id' | 'createdAt'>) => Promise<PersonalTransaction>;
  updatePersonalTransaction: (id: string, updates: Partial<PersonalTransaction>) => Promise<void>;
  deletePersonalTransaction: (id: string) => Promise<void>;
  settlePersonalBalance: (params: {
    contactId: string;
    amount: number;
    settlementType: 'RECEIVE_FROM_CONTACT' | 'PAY_TO_CONTACT';
    paymentMethod?: string;
    notes?: string;
    date?: string;
  }) => Promise<PersonalTransaction>;

  // Calculated Business Metrics
  metrics: {
    todaySales: number;
    todayExpense: number;
    todayBuyingCost: number;
    todayGrossProfit: number;
    todayProfit: number;
    todayLoss: number;
    todayDue: number;
    todayDueSuppliers: number;
    totalBalance: number;
    totalStockQty: number;
    totalInventoryCostValue: number;
    totalInventorySellingValue: number;
    totalDueCustomers: number;
    totalDueSuppliers: number;
    monthlySales: number;
    monthlyExpense: number;
    monthBuyingCost: number;
    monthGrossProfit: number;
    monthlyProfit: number;
    monthlyLoss: number;
    lowStockCount: number;
    expiredCount: number;
    totalInvestedCapital: number;
    totalWithdrawnCapital: number;
    currentCapital: number;
    investmentCount: number;
    withdrawalCount: number;
  };
}

function parseOwnerPaymentSettings(pData: any): OwnerPaymentSettings {
  const bdData = pData?.bangladesh || {};
  const bdMethods = bdData?.methods || {};

  // Placeholder numbers from before the audit must never resurface
  // from old saved settings (audit 9): they become empty+disabled.
  const PLACEHOLDERS = new Set(['01800000000', '01900000000-1', '01700000000', '1501203948501001']);
  const cleanNum = (value: any, fallback: string) => {
    const num = typeof value === 'string' ? value.trim() : '';
    return !num || PLACEHOLDERS.has(num) ? fallback : num;
  };
  const defaultBkashNum = cleanNum(bdMethods?.bkash?.number ?? pData?.paymentNumber ?? pData?.accountNumber, '01915181309');
  const defaultNagadNum = cleanNum(bdMethods?.nagad?.number, '01915181309');
  const defaultRocketNum = cleanNum(bdMethods?.rocket?.number, '01915181309');
  const defaultBankNum = cleanNum(bdMethods?.bank?.number ?? bdMethods?.bank?.accountNumber, '');

  const bangladeshConfig: BangladeshPaymentConfig = {
    enabled: bdData?.enabled ?? pData?.localPaymentEnabled ?? true,
    methods: {
      bkash: {
        enabled: bdMethods?.bkash?.enabled ?? true,
        number: defaultBkashNum,
        type: bdMethods?.bkash?.type || 'Personal',
        instructions: bdMethods?.bkash?.instructions || '1. Open bKash App or dial *247#\n2. Select "Send Money"\n3. Enter the Number & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below',
      },
      nagad: {
        enabled: (bdMethods?.nagad?.enabled ?? true) && Boolean(defaultNagadNum),
        number: defaultNagadNum,
        type: bdMethods?.nagad?.type || 'Personal',
        instructions: bdMethods?.nagad?.instructions || '1. Open Nagad App or dial *167#\n2. Select "Send Money"\n3. Enter the Number & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below',
      },
      rocket: {
        enabled: (bdMethods?.rocket?.enabled ?? true) && Boolean(defaultRocketNum),
        number: defaultRocketNum,
        type: bdMethods?.rocket?.type || 'Personal',
        instructions: bdMethods?.rocket?.instructions || '1. Open Rocket App or dial *322#\n2. Select "Send Money"\n3. Enter the Rocket Account & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below',
      },
      bank: {
        enabled: Boolean(bdMethods?.bank?.enabled) && Boolean(defaultBankNum),
        number: defaultBankNum,
        type: bdMethods?.bank?.type || 'Bank Account',
        bankName: defaultBankNum ? bdMethods?.bank?.bankName || '' : '',
        branchName: defaultBankNum ? bdMethods?.bank?.branchName || '' : '',
        accountName: defaultBankNum ? bdMethods?.bank?.accountName || '' : '',
        routingNumber: defaultBankNum ? bdMethods?.bank?.routingNumber || '' : '',
        instructions: bdMethods?.bank?.instructions || '1. Transfer via BEFTN / NPSB / EFT to the company bank account\n2. Mention your Store Name or Email in the transfer note\n3. Enter the transaction reference / slip number below',
      },
    },
    receiverName: bdData?.receiverName || pData?.receiverName || pData?.accountName || 'YearInvo Store',
    storeName: bdData?.storeName || pData?.storeName || 'YearInvo Store',
    transactionIdInstruction: bdData?.transactionIdInstruction || pData?.transactionIdInstruction || 'Copy your transaction ID (TrxID) or Bank Reference Number and enter it below.',
    defaultInstructions: bdData?.defaultInstructions || '',
  };

  return {
    localPaymentEnabled: bangladeshConfig.enabled,
    paymentMethod: pData?.paymentMethod || 'bKash / Nagad / Rocket / Bank',
    paymentNumber: defaultBkashNum,
    receiverName: bangladeshConfig.receiverName,
    storeName: bangladeshConfig.storeName,
    transactionIdInstruction: bangladeshConfig.transactionIdInstruction,
    bangladesh: bangladeshConfig,
    qrEnabled: pData?.qrEnabled ?? true,
    qrProvider: pData?.qrProvider || 'bKash',
    qrImageUrl: pData?.qrImageUrl || '',
    accountName: bangladeshConfig.receiverName,
    accountNumber: defaultBkashNum,
    updatedAt: pData?.updatedAt,
  };
}

const defaultSettings: BusinessSettings = {
  logoUrl: '/logo.svg',
  brandName: 'Your Store Name',
  siteLogoUrl: '/logo.svg',
  siteBrandName: 'YearInvo',
  siteSubBrandName: 'by Year Media',
  currency: '৳',
  currencyPosition: 'prefix',
  timeZone: 'Asia/Dhaka',
  taxRatePercent: 0,
  receiptHeader: 'Thank you for choosing YearInvo by Year Media!',
  receiptFooter: 'Please visit again. For support: +880 1700 000000',
  language: 'en',
  theme: 'light',
  autoBackup: true,
  paymentSettings: {
    localPaymentEnabled: true,
    paymentMethod: 'bKash',
    paymentNumber: '01915181309',
    receiverName: 'YearInvo Store',
    storeName: 'YearInvo Store',
    transactionIdInstruction: 'Copy your transaction ID (TrxID) or Bank Reference Number and enter it below.',
    bangladesh: {
      enabled: true,
      methods: {
        bkash: {
          enabled: true,
          number: '01915181309',
          type: 'Personal',
          instructions: '1. Open bKash App or dial *247#\n2. Select "Send Money"\n3. Enter the Number & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below',
        },
        nagad: {
          enabled: true,
          number: '01915181309',
          type: 'Personal',
          instructions: '1. Open Nagad App or dial *167#\n2. Select "Send Money"\n3. Enter the Number & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below',
        },
        rocket: {
          enabled: true,
          number: '01915181309',
          type: 'Personal',
          instructions: '1. Open Rocket App or dial *322#\n2. Select "Send Money"\n3. Enter the Rocket Account & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below',
        },
        bank: {
          enabled: false,
          number: '',
          type: 'Bank Account',
          bankName: '',
          branchName: '',
          accountName: '',
          routingNumber: '',
          instructions: '1. Transfer via BEFTN / NPSB / EFT to the company bank account\n2. Mention your Store Name or Email in the transfer note\n3. Enter the transaction reference / slip number below',
        },
      },
      receiverName: 'YearInvo Store',
      storeName: 'YearInvo Store',
      transactionIdInstruction: 'Copy your transaction ID (TrxID) or Bank Reference Number and enter it below.',
    },
    qrEnabled: true,
    qrProvider: 'bKash',
    qrImageUrl: '',
    accountName: 'YearInvo Store',
    accountNumber: '01915181309',
  },
  onlineBusiness: defaultOnlineBusinessSettings,
};

const initialRegisteredUsers: UserProfile[] = [
  {
    id: 'usr-demo-merchant-01',
    brandName: 'Demo Retail Shop',
    ownerName: 'Ariful Islam',
    mobile: '+880 1712 345678',
    email: 'owner@omnibiz.com',
    password: '123456',
    businessType: 'General Retail & Grocery',
    country: 'Bangladesh',
    currency: '৳',
    timeZone: 'Asia/Dhaka',
    role: 'Manager',
    subscriptionPlan: 'Premium',
    subscriptionStatus: 'active',
    status: 'active',
    verifiedEmail: true,
    verifiedPhone: true,
    createdAt: '2026-01-01',
  },
];

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Use centralized exchange rates hook
  const {
    rates: exchangeRates,
    isLoading: isExchangeRatesLoading,
    convert: convertCurrencyWithRates,
    format: formatMoneyWithRates,
  } = useExchangeRates();

  // Saved language & theme
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem('biz_language');
    return (saved as Language) || 'en';
  });

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('biz_theme');
    return (saved as ThemeMode) || 'light';
  });

  // Dashboard Preferences (loaded per-account from store_settings
  // after login; never from a global cache — audit 6)
  const [dashboardPreferences, setDashboardPreferences] =
    useState<DashboardPreferences>(defaultDashboardPreferences);

  // Demo Mode: guest preview session with clearly-labelled sample data.
  // While true, no data is written to the cloud and the demo user is
  // never persisted to localStorage, so a page reload ends the demo.
  const [isDemoMode, setIsDemoMode] = useState(false);

  // Never trust a cached profile for the first render (audit 18):
  // user stays null until the Supabase session is verified and
  // syncSupabaseProfile/login completes. authChecked flips true
  // once that check finishes either way.
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [lastCheckoutSyncStatus, setLastCheckoutSyncStatus] =
    useState<'PENDING_SYNC' | 'SYNCED' | 'FAILED' | null>(null);

  // Track Auth emailVerified status
  const [isEmailVerified, setIsEmailVerified] = useState<boolean>(true);

  // Blocked-account notice: set when a suspended/blocked user signs in.
  const [accountBlocked, setAccountBlocked] = useState<{ email: string; status: 'suspended' | 'blocked' } | null>(null);
  const clearAccountBlocked = () => setAccountBlocked(null);

  // A Supabase recovery link creates a temporary session. Keep the app
  // locked on the new-password screen until the password is changed;
  // never treat that temporary session as a normal auto-login.
  const [passwordRecoveryRequired, setPasswordRecoveryRequired] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const query = new URLSearchParams(window.location.search);
    return hash.get('type') === 'recovery' || query.get('type') === 'recovery';
  });
  const passwordRecoveryRef = useRef(passwordRecoveryRequired);
  const setPasswordRecovery = (value: boolean) => {
    passwordRecoveryRef.current = value;
    setPasswordRecoveryRequired(value);
  };

  // Helper to check if user is Platform Admin (yearinvo@gmail.com)
  const isTeamStockAdmin = (emailStr?: string | null) => isPlatformOwnerEmail(emailStr);

  const isPlatformOwner =
    isPlatformOwnerEmail(user?.email) || user?.role === 'PlatformOwner';
  /** Store whose data is loaded: own store, or the inviting
   * owner's store for team members (audit 7). */
  const storeOwnerId: string | null = user ? user.storeOwnerId || user.id : null;
  const getStoreId = (): string | undefined => user?.storeOwnerId || user?.id;

  const teamPermissions: TeamPermissions = (() => {
    if (!user || isPlatformOwner || !user.storeOwnerId) {
      return roleDefaultPermissions.Owner;
    }
    const role = (user.teamRole || user.role || 'Custom Role') as TeamRole;
    const defaults = roleDefaultPermissions[role] || roleDefaultPermissions['Custom Role'];
    return { ...defaults, ...(user.customPermissions || {}) };
  })();
  const hasPermission = (permission: keyof TeamPermissions): boolean =>
    isPlatformOwner || !user?.storeOwnerId || Boolean(teamPermissions[permission]);
  const requirePermission = (permission: keyof TeamPermissions, label: string) => {
    if (!hasPermission(permission)) {
      const msg = `Your team role does not allow ${label}. Ask the store owner for access.`;
      alert(msg);
      throw new Error(msg);
    }
  };

  /** Account-scoped cache write; no global biz_* fallbacks (audit 6). */
  const scopedSet = (key: string, value: string) => {
    const sid = getStoreId();
    if (!sid || isDemoMode) return;
    try {
      localStorage.setItem(`${key}_${sid}`, value);
    } catch (e) {}
  };
  const scopedGet = (key: string, scopeId?: string): string | null => {
    const sid = scopeId || getStoreId();
    if (!sid) return null;
    try {
      return localStorage.getItem(`${key}_${sid}`);
    } catch (e) {
      return null;
    }
  };
  /** Remove every biz_* key (logout / account switch). Language
   * and theme are device UI prefs and are restored after. */
  const clearAllBizStorage = () => {
    try {
      const keep: Record<string, string> = {};
      for (const key of ['biz_language', 'biz_landing_language', 'biz_theme']) {
        const value = localStorage.getItem(key);
        if (value) keep[key] = value;
      }
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('biz_')) keys.push(key);
      }
      keys.forEach((key) => localStorage.removeItem(key));
      Object.entries(keep).forEach(([key, value]) => localStorage.setItem(key, value));
    } catch (e) {}
  };

  /**
   * Build the signed-in profile from the Supabase session:
   * own users row, or — for team members — the inviting
   * store's plan/brand/settings with their exact role and
   * permissions attached (audit 7). Only called with a real
   * verified session, so `user` is never a cached guess.
   */
  const syncSupabaseProfile = async (sbUser: any) => {
    try {
      const userEmail = (sbUser.email || '').toLowerCase();
      const isAdmin = isTeamStockAdmin(userEmail);
      const meta = sbUser.user_metadata || {};

      let uData: any = null;
      try {
        uData = await getSupabaseUser(sbUser.id);
        if (!uData && userEmail) uData = await getSupabaseUserByEmail(userEmail);
      } catch (e) {
        console.warn('[Supabase Auth] Profile load notice:', e);
      }

      const accountStatus = (uData?.status || '').toString().toLowerCase();
      if (
        (accountStatus === 'suspended' || accountStatus === 'blocked') &&
        !isAdmin &&
        sbUser.id !== 'usr-demo-merchant-01'
      ) {
        setAccountBlocked({ email: userEmail, status: accountStatus as 'suspended' | 'blocked' });
        await supabase.auth.signOut();
        setUser(null);
        setAuthChecked(true);
        return;
      }

      // Team membership in someone else's store?
      const membership = isAdmin
        ? null
        : await findMyTeamMembership(userEmail, sbUser.id).catch(() => null);
      let ownerData: any = null;
      if (membership) {
        try {
          ownerData = await getSupabaseUser(membership.ownerId);
        } catch (e) {
          console.warn('[Supabase Auth] Store owner profile notice:', e);
        }
      }
      const storeData = ownerData || uData;
      const storeSettings =
        storeData?.store_settings && typeof storeData.store_settings === 'object'
          ? storeData.store_settings
          : {};
      const ownStoreSettings =
        uData?.store_settings && typeof uData.store_settings === 'object'
          ? uData.store_settings
          : {};
      const signupFields = ownStoreSettings.signup || {};

      const roleRaw = (uData?.role || meta.role || 'owner').toString().toLowerCase();
      const normalizedRole: UserRole = isAdmin
        ? 'PlatformOwner'
        : membership
        ? (membership.role as UserRole)
        : roleRaw === 'manager'
        ? 'Manager'
        : roleRaw === 'staff'
        ? 'Staff'
        : roleRaw === 'accountant'
        ? 'Accountant'
        : roleRaw === 'cashier'
        ? 'Cashier'
        : roleRaw === 'inventory manager' || roleRaw === 'inventory_manager'
        ? 'Inventory Manager'
        : 'Owner';

      const subPlan: SubscriptionPlan = isAdmin
        ? 'Lifetime'
        : normalizePlan(storeData?.plan || meta.plan || 'Free');
      const subExpiryDate =
        storeData?.plan_expires_at ||
        storeData?.subscription_expires_at ||
        undefined;
      const fullName =
        uData?.full_name ||
        meta.full_name ||
        signupFields.fullName ||
        (isAdmin ? 'Admin Owner' : 'Store Owner');
      const effectiveBrandName =
        storeData?.brand_name ||
        meta.brand_name ||
        signupFields.brandName ||
        'My Store';
      const userPreferredLang =
        ownStoreSettings.profile?.preferredLanguage ||
        signupFields.preferredLanguage ||
        meta.preferred_language ||
        meta.preferredLanguage;

      const profile: UserProfile = {
        id: sbUser.id,
        storeOwnerId: membership?.ownerId,
        teamRole: membership?.role,
        customPermissions: membership?.permissions,
        brandName: effectiveBrandName,
        ownerName: fullName,
        fullName,
        name: fullName,
        mobile: uData?.phone || meta.phone || signupFields.mobile || '',
        email: userEmail,
        businessType:
          storeData?.business_type || meta.business_type || signupFields.businessType || 'General Retail & Grocery',
        country:
          ownStoreSettings.profile?.country || signupFields.country || meta.country || 'Bangladesh',
        preferredLanguage:
          userPreferredLang && SUPPORTED_LANGUAGES.some((l) => l.code === userPreferredLang)
            ? (userPreferredLang as Language)
            : undefined,
        currency: storeData?.currency || signupFields.currency || '৳',
        timeZone:
          ownStoreSettings.profile?.timeZone || signupFields.timeZone || 'Asia/Dhaka',
        role: normalizedRole,
        subscriptionPlan: subPlan,
        ownedPlans: Array.isArray(storeSettings.ownedPlans)
          ? storeSettings.ownedPlans.map((plan: any) => normalizePlan(plan))
          : undefined,
        subscriptionStatus: (storeData?.subscription_status || 'active') as any,
        pendingPlan: signupFields.pendingPlan
          ? normalizePlan(signupFields.pendingPlan)
          : undefined,
        startDate: storeData?.created_at || undefined,
        expiryDate: subExpiryDate,
        subscriptionExpiresAt: subExpiryDate,
        planExpiresAt: subExpiryDate,
        trialStartedAt: storeData?.trial_started_at || storeData?.created_at || undefined,
        billingPeriod: (storeData?.billing_duration || 'monthly') as BillingCycle,
        status: uData?.status || 'active',
        storeAddress:
          ownStoreSettings.profile?.storeAddress || signupFields.storeAddress || '',
        affiliateCode: signupFields.affiliateCode || '',
        photoUrl: ownStoreSettings.profile?.photoUrl || undefined,
        avatarUrl: ownStoreSettings.profile?.photoUrl || undefined,
        profilePhotoUrl: ownStoreSettings.profile?.photoUrl || undefined,
        verifiedEmail: Boolean(sbUser.email_confirmed_at || sbUser.confirmed_at || true),
        verifiedPhone: true,
        createdAt: uData?.created_at
          ? new Date(uData.created_at).toISOString().split('T')[0]
          : new Date().toISOString().split('T')[0],
        dashboardPreferences: storeSettings.dashboardPreferences
          ? { ...defaultDashboardPreferences, ...storeSettings.dashboardPreferences }
          : defaultDashboardPreferences,
      };

      setIsEmailVerified(true);

      if (!uData) {
        // First login (incl. after email confirmation): create
        // the profile row from auth metadata / signup fields.
        await upsertSupabaseUser({
          id: sbUser.id,
          email: userEmail,
          ownerName: fullName,
          brandName: membership ? (meta.brand_name || signupFields.brandName || 'My Store') : effectiveBrandName,
          businessType: profile.businessType,
          mobile: profile.mobile,
          role: isAdmin ? 'PlatformOwner' : 'Owner',
          subscriptionPlan: isAdmin ? 'Lifetime' : 'Free',
          subscriptionStatus: 'active',
          currency: profile.currency,
          country: profile.country,
          timeZone: profile.timeZone,
          storeAddress: profile.storeAddress,
          preferredLanguage: profile.preferredLanguage,
          trialStartedAt: new Date().toISOString(),
          ...({
            storeSettings: {
              signup: {
                fullName,
                brandName: meta.brand_name || signupFields.brandName || '',
                businessType: profile.businessType,
                mobile: profile.mobile,
                country: profile.country,
                currency: profile.currency,
                timeZone: profile.timeZone,
                storeAddress: profile.storeAddress,
                preferredLanguage: profile.preferredLanguage,
                pendingPlan: signupFields.pendingPlan || meta.pending_plan,
              },
            },
          } as any),
        }).catch((err) => console.warn('[Supabase Sync User Notice]:', err));
      }

      setAccountBlocked(null);
      setUser(profile);
      setAuthChecked(true);

      if (profile.dashboardPreferences) {
        setDashboardPreferences(profile.dashboardPreferences);
      }
      if (storeSettings.settings && typeof storeSettings.settings === 'object') {
        setSettings((prev) => ({
          ...prev,
          ...storeSettings.settings,
          paymentSettings: parseOwnerPaymentSettings(storeSettings.settings.paymentSettings),
          ...(storeSettings.onlineBusiness
            ? { onlineBusiness: storeSettings.onlineBusiness }
            : {}),
        }));
      } else if (profile.brandName) {
        setSettings((prev) => ({ ...prev, brandName: profile.brandName }));
      }
      if (userPreferredLang && SUPPORTED_LANGUAGES.some((l) => l.code === userPreferredLang)) {
        setLanguageState(userPreferredLang as Language);
        try { localStorage.setItem('biz_language', userPreferredLang); } catch (e) {}
      }
      // Normal owners land on Dashboard; only the platform
      // owner lands on the Owner Panel (audit 33).
      setActiveTabState(isAdmin ? 'owner' : 'dashboard');
    } catch (err) {
      console.warn('Error syncing Supabase user profile:', err);
      setAuthChecked(true);
    }
  };

  // Listen to Supabase Auth state changes & sync session
  useEffect(() => {
    let settled = false;
    const settleNoSession = () => {
      if (!settled) {
        settled = true;
        setAuthChecked(true);
      }
    };
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user && !passwordRecoveryRef.current) {
        settled = true;
        syncSupabaseProfile(session.user);
      } else {
        settleNoSession();
      }
    }).catch((err) => {
      console.warn('[Supabase Auth] Session fetch notice:', err);
      settleNoSession();
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
        setUser(null);
        setAuthChecked(true);
        return;
      }
      if (session?.user && !passwordRecoveryRef.current) {
        syncSupabaseProfile(session.user);
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        setAuthChecked(true);
      } else if (event === 'INITIAL_SESSION' && !session?.user) {
        settleNoSession();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // NOTE (2026-11-28): the old realtime listener on the Firestore
  // settings/payment document was removed with the Firebase cleanup.
  // That document never existed and no Firebase Auth session exists, so
  // it never delivered data. Payment settings now come from the code
  // defaults (src/config/paymentProviders.ts + AppContext defaults);
  // a Supabase settings store is still needed before the Owner Panel can
  // change what customers see.

  // Registered Users Directory
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  // Registered Users Directory — PLATFORM OWNER ONLY (audit 2).
  // Ordinary clients never load or poll other accounts.
  useEffect(() => {
    if (!user || !isPlatformOwner) {
      setAllUsers([]);
      return;
    }
    let isMounted = true;
    const loadSupabaseUsers = async () => {
      try {
        const list = await getSupabaseAllUsers();
        if (isMounted) setAllUsers(list);
      } catch (err) {
        console.warn('Notice loading users from Supabase:', err);
      }
    };
    loadSupabaseUsers();
    const pollInterval = setInterval(loadSupabaseUsers, 15000);
    const channel = supabase
      .channel('users_changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users' },
        () => {
          loadSupabaseUsers();
        }
      )
      .subscribe();
    return () => {
      isMounted = false;
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isPlatformOwner]);

  // Update Offline Sync Queue Service with current user ID & network lifecycle
  useEffect(() => {
    syncQueueService.setUserId(isDemoMode ? null : storeOwnerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeOwnerId, isDemoMode]);

  // Subscription requests: platform owner sees all; everyone
  // else only their own (audit 2). No all-requests polling.
  const [subscriptionRequests, setSubscriptionRequests] = useState<SubscriptionRequest[]>([]);
  useEffect(() => {
    if (!user) {
      setSubscriptionRequests([]);
      return;
    }
    let isMounted = true;
    const loadSubRequests = async () => {
      try {
        const sbReqs = await getSupabaseSubscriptionRequests(
          isPlatformOwner ? undefined : user.id
        );
        if (isMounted) setSubscriptionRequests(sbReqs);
      } catch (err) {
        console.warn('Notice loading subscription requests from Supabase:', err);
      }
    };
    loadSubRequests();
    const pollInterval = setInterval(loadSubRequests, isPlatformOwner ? 12000 : 30000);
    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (isPlatformOwner) {
      channel = supabase
        .channel('subscription_requests_changes')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'subscription_requests' },
          () => {
            loadSubRequests();
          }
        )
        .subscribe();
    }
    return () => {
      isMounted = false;
      clearInterval(pollInterval);
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isPlatformOwner]);

  const [settings, setSettings] = useState<BusinessSettings>(defaultSettings);

  const [activeTab, setActiveTabState] = useState<string>('dashboard');

  const setActiveTab = (tab: string) => {
    // Owner Panel is the platform owner's tab; a normal store
    // owner goes to Dashboard (audit 33).
    if (tab === 'owner' && !isPlatformOwner) {
      setActiveTabState('dashboard');
      return;
    }
    setActiveTabState(tab);
  };
  const [globalSearch, setGlobalSearch] = useState<string>('');

  // Main data repositories start EMPTY. Account-scoped cache
  // is loaded in the cloud-sync effect once the verified user
  // (and store) is known; there is no global fallback that
  // could leak another account's data (audit 5/6).
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);

  const [manualNotifications, setManualNotifications] = useState<AppNotification[]>([]);
  const [readNotificationIds, setReadNotificationIds] = useState<Record<string, boolean>>({});

  const addManualNotification = (notif: AppNotification) => {
    setManualNotifications((prev) => {
      const updated = [notif, ...prev.filter((m) => m.id !== notif.id)];
      const sid = getStoreId();
      if (sid && !isDemoMode) {
        try {
          localStorage.setItem(`biz_manual_notifications_${sid}`, JSON.stringify(updated));
        } catch (e) {}
        saveUserCloudCollection(sid, 'notifications', {
          manual: updated,
          readMap: readNotificationIds,
        }).catch(() => {});
        saveNotificationsToCloud(sid, [notif]).catch(() => {});
      }
      return updated;
    });
  };

  /** Notify a specific user (their device), not just this browser. */
  const notifyUser = (targetUserId: string | undefined, notif: AppNotification) => {
    if (targetUserId && targetUserId !== user?.id) {
      createNotificationForUser(targetUserId, notif).catch(() => {});
    } else {
      addManualNotification(notif);
    }
  };

  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [dueCollections, setDueCollections] = useState<DueCollection[]>([]);
  const [investments, setInvestments] = useState<Investment[]>([]);
  const [capitalWithdrawals, setCapitalWithdrawals] = useState<CapitalWithdrawal[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [devices, setDevices] = useState<EmployeeDevice[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payrollPayments, setPayrollPayments] = useState<PayrollPayment[]>([]);
  const [salaryAdjustments, setSalaryAdjustments] = useState<SalaryAdjustment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loyaltySettings, setLoyaltySettings] = useState<CustomerLoyaltySettings>({
    enabled: true,
    pointsPerAmount: 1,
    spendingAmountUnit: 100,
    pointRedemptionValue: 1,
    minPointsToRedeem: 50,
  });
  const [onlineProducts, setOnlineProducts] = useState<OnlineProduct[]>([]);
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);
  const [onlineCustomers, setOnlineCustomers] = useState<OnlineCustomer[]>([]);
  const [personalContacts, setPersonalContacts] = useState<PersonalContact[]>([]);
  const [personalTransactions, setPersonalTransactions] = useState<PersonalTransaction[]>([]);

  const [isCloudSynced, setIsCloudSynced] = useState<boolean>(false);

  // Cloud synchronization for the verified store.
  // - Scoped cache paints first (offline), then cloud replaces it.
  // - Empty-but-authoritative cloud CLEARS state + cache (audit 5).
  // - Never-migrated collections (fromCloud=false) push the
  //   account-scoped local copy up once.
  // - Load errors fire no callback: cache stays, sync shows error.
  useEffect(() => {
    const sid = storeOwnerId;
    const personalId = user?.id;
    if (!sid || !personalId) {
      setIsCloudSynced(false);
      setProducts([]);
      setCategories([]);
      setBrands([]);
      setCustomers([]);
      setSuppliers([]);
      setExpenses([]);
      setSales([]);
      setPurchases([]);
      setAdjustments([]);
      setDueCollections([]);
      setInvestments([]);
      setCapitalWithdrawals([]);
      setTeamMembers([]);
      setDevices([]);
      setEmployees([]);
      setPayrollPayments([]);
      setSalaryAdjustments([]);
      setAuditLogs([]);
      setOnlineProducts([]);
      setOnlineOrders([]);
      setOnlineCustomers([]);
      setPersonalContacts([]);
      setPersonalTransactions([]);
      setManualNotifications([]);
      setReadNotificationIds({});
      setSettings(defaultSettings);
      return;
    }

    if (isDemoMode) {
      setIsCloudSynced(false);
      setProducts(demoProducts);
      setCategories(demoCategories);
      setBrands(demoBrands);
      setCustomers(demoCustomers);
      setSuppliers(demoSuppliers);
      setExpenses(demoExpenses);
      setSales(demoSales);
      setPurchases(demoPurchases);
      setAdjustments([]);
      setDueCollections([]);
      setTeamMembers([]);
      setDevices([]);
      setEmployees([]);
      setPayrollPayments([]);
      setSalaryAdjustments([]);
      setAuditLogs([]);
      setOnlineProducts([]);
      setOnlineOrders([]);
      setOnlineCustomers([]);
      setPersonalContacts([]);
      setPersonalTransactions([]);
      return;
    }

    const readScoped = <T,>(key: string, scopeId: string = sid): T | null => {
      try {
        const raw = localStorage.getItem(`${key}_${scopeId}`);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch (e) {
        return null;
      }
    };
    const writeScoped = (key: string, value: unknown, scopeId: string = sid) => {
      try {
        localStorage.setItem(`${key}_${scopeId}`, JSON.stringify(value));
      } catch (e) {}
    };

    // Paint account-scoped cache while cloud loads.
    const cachedSettings = readScoped<BusinessSettings>('biz_settings');
    if (cachedSettings) {
      setSettings({
        ...defaultSettings,
        ...cachedSettings,
        paymentSettings: parseOwnerPaymentSettings(cachedSettings.paymentSettings),
      });
    }
    const paint = <T,>(key: string, setter: (items: T[]) => void, scopeId: string = sid) => {
      const cached = readScoped<T[]>(key, scopeId);
      if (Array.isArray(cached)) setter(cached);
    };
    paint<Product>('biz_products', setProducts);
    paint<Category>('biz_categories', setCategories);
    paint<Brand>('biz_brands', setBrands);
    paint<Customer>('biz_customers', setCustomers);
    paint<Supplier>('biz_suppliers', setSuppliers);
    paint<Expense>('biz_expenses', setExpenses);
    paint<Sale>('biz_sales', setSales);
    paint<Purchase>('biz_purchases', setPurchases);
    paint<Investment>('biz_investments', setInvestments);
    paint<CapitalWithdrawal>('biz_capital_withdrawals', setCapitalWithdrawals);
    paint<TeamMember>('biz_team_members', setTeamMembers);
    paint<EmployeeDevice>('biz_devices', setDevices);
    paint<Employee>('biz_employees', setEmployees);
    paint<PayrollPayment>('biz_payroll_payments', setPayrollPayments);
    paint<SalaryAdjustment>('biz_salary_adjustments', setSalaryAdjustments);
    paint<AuditLogEntry>('biz_audit_logs', setAuditLogs);
    paint<OnlineProduct>('biz_online_products', setOnlineProducts);
    paint<OnlineOrder>('biz_online_orders', setOnlineOrders);
    paint<OnlineCustomer>('biz_online_customers', setOnlineCustomers);
    paint<PersonalContact>('biz_personal_contacts', setPersonalContacts, personalId);
    paint<PersonalTransaction>('biz_personal_transactions', setPersonalTransactions, personalId);
    paint<AppNotification>('biz_manual_notifications', setManualNotifications);
    const cachedReadMap = readScoped<Record<string, boolean>>('biz_read_notifs', personalId);
    if (cachedReadMap) setReadNotificationIds(cachedReadMap);
    const cachedLoyalty = readScoped<CustomerLoyaltySettings>('biz_loyalty_settings');
    if (cachedLoyalty) setLoyaltySettings(cachedLoyalty);

    // Generic collection handler.
    const handle = <T,>(
      collectionKey: string,
      cacheKey: string,
      setter: (items: T[]) => void,
      scopeId: string = sid
    ) => (cloudItems: T[], fromCloud: boolean) => {
      if (fromCloud) {
        setter(cloudItems);
        writeScoped(cacheKey, cloudItems, scopeId);
        return;
      }
      // Never migrated: push account-scoped local copy up once.
      const localItems = readScoped<T[]>(cacheKey, scopeId);
      if (Array.isArray(localItems) && localItems.length > 0) {
        setter(localItems);
        saveUserCloudCollection(scopeId, collectionKey, { items: localItems }).catch(() => {});
      } else {
        setter([]);
        writeScoped(cacheKey, [], scopeId);
      }
    };

    const unsubscribe = subscribeToUserBusinessData(
      sid,
      {
        onProductsLoaded: handle('products', 'biz_products', setProducts),
        onCategoriesLoaded: handle('categories', 'biz_categories', setCategories),
        onBrandsLoaded: handle('brands', 'biz_brands', setBrands),
        onCustomersLoaded: handle('customers', 'biz_customers', setCustomers),
        onSuppliersLoaded: handle('suppliers', 'biz_suppliers', setSuppliers),
        onExpensesLoaded: handle('expenses', 'biz_expenses', setExpenses),
        onSalesLoaded: handle('sales', 'biz_sales', setSales),
        onPurchasesLoaded: handle('purchases', 'biz_purchases', setPurchases),
        onAdjustmentsLoaded: handle('adjustments', 'biz_adjustments', setAdjustments),
        onDueCollectionsLoaded: handle('dueCollections', 'biz_due_collections', setDueCollections),
        onInvestmentsLoaded: handle('investments', 'biz_investments', setInvestments),
        onCapitalWithdrawalsLoaded: handle(
          'capitalWithdrawals',
          'biz_capital_withdrawals',
          setCapitalWithdrawals
        ),
        onDevicesLoaded: handle('devices', 'biz_devices', setDevices),
        onAuditLogsLoaded: handle('auditLogs', 'biz_audit_logs', setAuditLogs),
        onOnlineProductsLoaded: handle('onlineProducts', 'biz_online_products', setOnlineProducts),
        onOnlineOrdersLoaded: handle('onlineOrders', 'biz_online_orders', setOnlineOrders),
        onOnlineCustomersLoaded: handle('onlineCustomers', 'biz_online_customers', setOnlineCustomers),
        onPersonalContactsLoaded: handle(
          'personalLedgerContacts',
          'biz_personal_contacts',
          setPersonalContacts,
          personalId
        ),
        onPersonalTransactionsLoaded: handle(
          'personalLedgerTransactions',
          'biz_personal_transactions',
          setPersonalTransactions,
          personalId
        ),

        onTeamLoaded: (cloudTeam, fromCloud) => {
          if (fromCloud) {
            // Cloud list + locally-invited members not yet accepted.
            const localTeam = readScoped<TeamMember[]>('biz_team_members') || [];
            const cloudEmails = new Set(cloudTeam.map((m) => (m.email || '').toLowerCase()));
            const invitedOnly = localTeam.filter(
              (m) => m.status === 'Invited' && !cloudEmails.has((m.email || '').toLowerCase())
            );
            const merged = [...cloudTeam, ...invitedOnly];
            setTeamMembers(merged);
            writeScoped('biz_team_members', merged);
          } else {
            handle<TeamMember>('team', 'biz_team_members', setTeamMembers)(cloudTeam, fromCloud);
          }
        },

        onPayrollLoaded: (cloudPayroll, fromCloud) => {
          if (fromCloud) {
            setEmployees(cloudPayroll.employees);
            setPayrollPayments(cloudPayroll.payments);
            setSalaryAdjustments(cloudPayroll.adjustments);
            writeScoped('biz_employees', cloudPayroll.employees);
            writeScoped('biz_payroll_payments', cloudPayroll.payments);
            writeScoped('biz_salary_adjustments', cloudPayroll.adjustments);
          } else {
            const localEmp = readScoped<Employee[]>('biz_employees') || [];
            const localPay = readScoped<PayrollPayment[]>('biz_payroll_payments') || [];
            const localAdj = readScoped<SalaryAdjustment[]>('biz_salary_adjustments') || [];
            if (localEmp.length || localPay.length || localAdj.length) {
              saveUserCloudCollection(sid, 'payroll', {
                employees: localEmp,
                payments: localPay,
                adjustments: localAdj,
              }).catch(() => {});
            }
          }
        },

        onLoyaltyLoaded: (cloudLoyalty, fromCloud) => {
          if (fromCloud) {
            setLoyaltySettings(cloudLoyalty);
            writeScoped('biz_loyalty_settings', cloudLoyalty);
          } else if (cachedLoyalty) {
            saveUserCloudCollection(sid, 'loyalty', { settings: cachedLoyalty }).catch(() => {});
          }
        },

        onQrTrackingLoaded: (cloudQr, fromCloud) => {
          if (fromCloud) {
            setGeneratedProductCodes(cloudQr.generatedCodes);
            setProductQRCounts(cloudQr.productQRCounts);
            writeScoped('biz_generated_codes', cloudQr.generatedCodes);
            writeScoped('biz_product_qr_counts', cloudQr.productQRCounts);
          }
        },

        onSettingsLoaded: (cloudSettings, fromCloud) => {
          if (fromCloud) {
            setSettings((prev) => {
              const next: BusinessSettings = {
                ...prev,
                ...cloudSettings,
                logoUrl: cloudSettings.logoUrl || prev.logoUrl || '/logo.svg',
                siteLogoUrl: cloudSettings.siteLogoUrl || prev.siteLogoUrl || '/logo.svg',
                paymentSettings: parseOwnerPaymentSettings(
                  cloudSettings.paymentSettings || prev.paymentSettings
                ),
              };
              writeScoped('biz_settings', next);
              return next;
            });
          } else if (cachedSettings) {
            // One-time migration of scoped local settings to cloud.
            saveUserCloudCollection(sid, 'settings', { settings: cachedSettings }).catch(() => {});
          }
        },

        onNotificationsLoaded: (cloudNotifs, fromCloud) => {
          if (fromCloud) {
            setManualNotifications(cloudNotifs.manual);
            writeScoped('biz_manual_notifications', cloudNotifs.manual);
            setReadNotificationIds((prev) => {
              const merged = { ...cloudNotifs.readMap, ...prev };
              writeScoped('biz_read_notifs', merged, personalId);
              return merged;
            });
          }
          // Notices addressed to this user (e.g. approval) live
          // in the notifications table; merge them in.
          fetchNotificationsFromCloud(sid, personalId)
            .then((remote) => {
              if (!remote.length) return;
              setManualNotifications((prev) => {
                const byId = new Map<string, AppNotification>(prev.map((n) => [n.id, n]));
                remote.forEach((n) => byId.set(n.id, { ...byId.get(n.id), ...n }));
                const merged = [...byId.values()].sort((a, b) =>
                  String(b.date || '').localeCompare(String(a.date || ''))
                );
                writeScoped('biz_manual_notifications', merged);
                return merged;
              });
            })
            .catch(() => {});
        },

        onOnlineSettingsLoaded: (cloudOnlineSettings, fromCloud) => {
          if (fromCloud) {
            setSettings((prev) => ({
              ...prev,
              onlineBusiness: {
                ...(prev.onlineBusiness || defaultOnlineBusinessSettings),
                ...cloudOnlineSettings,
              },
            }));
          }
        },

        onSyncStatusChanged: (status) => {
          setIsCloudSynced(status === 'synced');
        },
      },
      { personalUserId: personalId }
    );

    return () => {
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeOwnerId, user?.id, isDemoMode]);

  // Checkout sync outcome -> sale + context status (audit 21).
  useEffect(() => {
    return syncQueueService.onResult((result) => {
      if (result.operationType !== 'CREATE_SALE') return;
      const saleId = result.payload?.sale?.id;
      if (!saleId) return;
      const status = result.ok ? 'SYNCED' : 'FAILED';
      setLastCheckoutSyncStatus(status);
      setSales((prev) => {
        const next = prev.map((sale) =>
          sale.id === saleId ? { ...sale, syncStatus: status as Sale['syncStatus'] } : sale
        );
        scopedSet('biz_sales', JSON.stringify(next));
        return next;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeOwnerId]);

  // POS Cart
  const [cart, setCart] = useState<CartItem[]>([]);

  // Sync LocalStorage
  useEffect(() => {
    localStorage.setItem('biz_language', language);
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    localStorage.setItem('biz_theme', theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    // Demo data must never overwrite a real store's local cache.
    if (isDemoMode) return;
    scopedSet('biz_products', JSON.stringify(products));
  }, [products]);

  useEffect(() => {
    if (isDemoMode) return;
    scopedSet('biz_sales', JSON.stringify(sales));
  }, [sales]);

  useEffect(() => {
    if (isDemoMode) return;
    scopedSet('biz_customers', JSON.stringify(customers));
  }, [customers]);

  useEffect(() => {
    if (isDemoMode) return;
    scopedSet('biz_suppliers', JSON.stringify(suppliers));
  }, [suppliers]);

  useEffect(() => {
    if (isDemoMode) return;
    scopedSet('biz_expenses', JSON.stringify(expenses));
  }, [expenses]);

  // Generated Product POS / QR Code Limit Tracking State (Store Isolated)
  const [generatedProductCodes, setGeneratedProductCodes] = useState<string[]>(() => {
    try {
      const saved = storeOwnerId ? localStorage.getItem(`biz_generated_codes_${storeOwnerId}`) : null;
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Re-sync when store/user changes
  useEffect(() => {
    try {
      const saved = storeOwnerId ? localStorage.getItem(`biz_generated_codes_${storeOwnerId}`) : null;
      setGeneratedProductCodes(saved ? JSON.parse(saved) : []);
    } catch (e) {
      setGeneratedProductCodes([]);
    }
  }, [user?.id]);

  // Persist to LocalStorage per store
  useEffect(() => {
    try {
      scopedSet('biz_generated_codes', JSON.stringify(generatedProductCodes));
    } catch (e) {}
  }, [generatedProductCodes, storeOwnerId]);

  // Real-time cleanup: automatically remove orphaned product codes when a product is deleted
  useEffect(() => {
    setGeneratedProductCodes((prev) => {
      const valid = prev.filter((id) => products.some((p) => p.id === id));
      if (valid.length !== prev.length) {
        return valid;
      }
      return prev;
    });
  }, [products]);

  // Generated Product Unit QR Code Count Tracking (Store Isolated)
  const [productQRCounts, setProductQRCounts] = useState<Record<string, number>>(() => {
    try {
      const saved = storeOwnerId ? localStorage.getItem(`biz_product_qr_counts_${storeOwnerId}`) : null;
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  // Re-sync productQRCounts when store/user changes
  useEffect(() => {
    try {
      const saved = storeOwnerId ? localStorage.getItem(`biz_product_qr_counts_${storeOwnerId}`) : null;
      setProductQRCounts(saved ? JSON.parse(saved) : {});
    } catch (e) {
      setProductQRCounts({});
    }
  }, [user?.id]);

  // Persist productQRCounts to LocalStorage per store
  useEffect(() => {
    try {
      scopedSet('biz_product_qr_counts', JSON.stringify(productQRCounts));
    } catch (e) {}
  }, [productQRCounts, storeOwnerId]);

  // Real-time cleanup for unit QR code counts
  useEffect(() => {
    setProductQRCounts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of Object.keys(next)) {
        if (!products.some((p) => p.id === id)) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [products]);

  const getGeneratedQRCount = (productId: string): number => {
    if (!productId) return 0;
    if (typeof productQRCounts[productId] === 'number') {
      return productQRCounts[productId];
    }
    return generatedProductCodes.includes(productId) ? 1 : 0;
  };

  const recordGeneratedQRCodes = (
    productId: string,
    requestedCount: number
  ): { success: boolean; message?: string } => {
    if (!productId) return { success: false, message: 'Invalid product selected.' };

    const targetProduct = products.find((p) => p.id === productId);
    if (!targetProduct) {
      return { success: false, message: 'Product not found in current store.' };
    }

    const existingQRCount = getGeneratedQRCount(productId);
    const countToAdd = Math.max(1, Number(requestedCount) || 1);
    const newTotal = existingQRCount + countToAdd;
    const nextCounts = {
      ...productQRCounts,
      [productId]: newTotal,
    };
    setProductQRCounts(nextCounts);

    let nextCodes = generatedProductCodes;
    if (!generatedProductCodes.includes(productId)) {
      nextCodes = [...generatedProductCodes, productId];
      setGeneratedProductCodes(nextCodes);
    }

    const uid = getStoreId();
    if (uid && !isDemoMode) {
      saveUserCloudCollection(uid, 'qrTracking', {
        generatedCodes: nextCodes,
        productQRCounts: nextCounts,
      });
    }

    return { success: true };
  };

  const recordGeneratedCode = (productId: string): boolean => {
    if (!productId) return false;
    const res = recordGeneratedQRCodes(productId, 1);
    return res.success;
  };

  const isCodeGenerated = (productId: string): boolean => {
    return generatedProductCodes.includes(productId) || (productQRCounts[productId] || 0) > 0;
  };

  const removeGeneratedCode = (productId: string) => {
    const nextCodes = generatedProductCodes.filter((id) => id !== productId);
    const nextCounts = { ...productQRCounts };
    delete nextCounts[productId];

    setGeneratedProductCodes(nextCodes);
    setProductQRCounts(nextCounts);

    const uid = getStoreId();
    if (uid && !isDemoMode) {
      saveUserCloudCollection(uid, 'qrTracking', {
        generatedCodes: nextCodes,
        productQRCounts: nextCounts,
      });
    }
  };

  // Team, Payroll, Audit & Loyalty Cloud Handlers
  const saveTeamMembers = (updated: TeamMember[]) => {
    requirePermission('teamManagement', 'managing team members');
    const previous = teamMembers;
    setTeamMembers(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      saveUserCloudCollection(uid, 'team', { items: updated });
      try {
        localStorage.setItem(`biz_team_members_${uid}`, JSON.stringify(updated));
      } catch (e) {}
      // Member edits must reach public.team_members (audit 7),
      // not only the local list. Invited members are excluded:
      // they gain access only by accepting the invitation.
      if (!user?.storeOwnerId || isPlatformOwner) {
        updated
          .filter((m) => m.status === 'Active' || m.status === 'Disabled')
          .forEach((m) => {
            upsertTeamMemberByEmail(uid, m).catch((err) =>
              console.warn('[Team] Member sync notice:', err)
            );
          });
        const updatedEmails = new Set(updated.map((m) => (m.email || '').toLowerCase()));
        previous
          .filter(
            (m) =>
              m.id.startsWith('team-supabase-') &&
              !updatedEmails.has((m.email || '').toLowerCase())
          )
          .forEach((m) => {
            removeTeamMember(m.id.replace('team-supabase-', '')).catch((err) =>
              console.warn('[Team] Member removal notice:', err)
            );
          });
      }
    }
  };

  const saveEmployees = (updated: Employee[]) => {
    requirePermission('payroll', 'payroll changes');
    setEmployees(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      saveUserCloudCollection(uid, 'payroll', {
        employees: updated,
        payments: payrollPayments,
        adjustments: salaryAdjustments,
      });
      try {
        localStorage.setItem(`biz_employees_${uid}`, JSON.stringify(updated));
      } catch (e) {}
    }
  };

  const savePayrollPayments = (updated: PayrollPayment[]) => {
    requirePermission('payroll', 'payroll changes');
    setPayrollPayments(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      saveUserCloudCollection(uid, 'payroll', {
        employees,
        payments: updated,
        adjustments: salaryAdjustments,
      });
      try {
        localStorage.setItem(`biz_payroll_payments_${uid}`, JSON.stringify(updated));
      } catch (e) {}
    }
  };

  const saveSalaryAdjustments = (updated: SalaryAdjustment[]) => {
    requirePermission('payroll', 'payroll changes');
    setSalaryAdjustments(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      saveUserCloudCollection(uid, 'payroll', {
        employees,
        payments: payrollPayments,
        adjustments: updated,
      });
      try {
        localStorage.setItem(`biz_salary_adjustments_${uid}`, JSON.stringify(updated));
      } catch (e) {}
    }
  };

  const saveAuditLogs = (updated: AuditLogEntry[]) => {
    setAuditLogs(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      saveUserCloudCollection(uid, 'auditLogs', { items: updated });
      try {
        localStorage.setItem(`biz_audit_logs_${uid}`, JSON.stringify(updated));
      } catch (e) {}
    }
  };

  const saveLoyaltySettings = (updated: CustomerLoyaltySettings) => {
    setLoyaltySettings(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      saveUserCloudCollection(uid, 'loyalty', { settings: updated });
      try {
        localStorage.setItem(`biz_loyalty_settings_${uid}`, JSON.stringify(updated));
      } catch (e) {}
    }
  };

  // Language & Theme helpers with persistence and document direction (RTL)
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = isRtlLanguage(language) ? 'rtl' : 'ltr';
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('biz_language', lang);
      localStorage.setItem('biz_landing_language', lang);
      localStorage.setItem('biz_language_manually_set', 'true');
    } catch (e) {}

    // Language is stored in localStorage only (Supabase has no language column).
  };

  // Landing Page Auto Country-Based Language Detection for unauthenticated visitors
  useEffect(() => {
    // DO NOT run auto-detection if user is authenticated or if language was manually set by visitor
    if (user) return;

    const manuallySet = localStorage.getItem('biz_language_manually_set');
    if (manuallySet === 'true') return;

    const savedLang = localStorage.getItem('biz_landing_language') || localStorage.getItem('biz_language');
    if (savedLang && SUPPORTED_LANGUAGES.some((l) => l.code === savedLang)) {
      setLanguageState(savedLang as Language);
      return;
    }

    let isMounted = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);

    const detectVisitorCountry = async () => {
      try {
        let countryName = '';
        let countryCode = '';

        try {
          const res = await fetch('https://ipapi.co/json/', { signal: controller.signal });
          if (res.ok) {
            const data = await res.json();
            countryName = data.country_name || '';
            countryCode = data.country_code || data.country || '';
          }
        } catch (e) {
          try {
            const res2 = await fetch('https://ipwho.is/', { signal: controller.signal });
            if (res2.ok) {
              const data2 = await res2.json();
              countryName = data2.country || '';
              countryCode = data2.country_code || '';
            }
          } catch (e2) {}
        }

        if (!isMounted) return;

        if (countryName || countryCode) {
          const detected = getDefaultLanguageForCountry(countryName || countryCode);
          setLanguageState(detected);
        } else {
          const browserLang = (navigator.language || '').split('-')[0];
          if (SUPPORTED_LANGUAGES.some((l) => l.code === browserLang)) {
            setLanguageState(browserLang as Language);
          }
        }
      } catch (err) {
        // Silent fallback
      } finally {
        clearTimeout(timer);
      }
    };

    detectVisitorCountry();

    return () => {
      isMounted = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [user]);

  const setTheme = (newTheme: ThemeMode) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem('biz_theme', newTheme);
    } catch (e) {}
  };

  const toggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
  };

  const t = (key: string): string => {
    if (!key) return '';
    let val = translations[language]?.[key] || translations['en']?.[key];
    if (val) return val;

    if (key.includes('.')) {
      const parts = key.split('.');
      let currLang: any = translations[language];
      let currEn: any = translations['en'];
      for (const p of parts) {
        if (currLang && typeof currLang === 'object') currLang = currLang[p];
        else currLang = undefined;
        if (currEn && typeof currEn === 'object') currEn = currEn[p];
        else currEn = undefined;
      }
      if (typeof currLang === 'string') return currLang;
      if (typeof currEn === 'string') return currEn;
    }

    return translations['en']?.[key] || key;
  };

  const formatNumber = (val: number | string | undefined | null, options?: { decimals?: number; useGrouping?: boolean }) => {
    return formatNumberHelper(val, language, options);
  };

  const storeBaseCurrency =
    settings.baseCurrency ||
    (user?.country && isBangladeshCountry(user.country) ? 'BDT' : undefined) ||
    normalizeCurrencyCode(user?.currency) ||
    'BDT';

  const displayCurrency = normalizeCurrencyCode(settings.currency || 'BDT');
  const displayCurrencySymbol = getCurrencySymbol(displayCurrency);

  const formatCurrency = (
    amount: number | string | undefined | null,
    options?: FormatMoneyOptions & { sourceCurrency?: string; displayCurrency?: string }
  ) => {
    const source = options?.sourceCurrency || storeBaseCurrency;
    const target = options?.displayCurrency || displayCurrency;
    return formatMoneyWithRates(amount, source, target, language, options);
  };

  const formatMoney = (
    amount: number | string | undefined | null,
    sourceCurrency: string = storeBaseCurrency,
    displayCurrencyParam: string = displayCurrency,
    localeParam: Language | string = language,
    options?: FormatMoneyOptions
  ) => {
    return formatMoneyWithRates(amount, sourceCurrency, displayCurrencyParam, localeParam, options);
  };

  // Pure, deterministic, deduplicated notification calculation engine
  const notifications = React.useMemo(() => {
    return generateSystemNotifications({
      products,
      customers,
      sales,
      manualNotifications,
      readMap: readNotificationIds,
      formatCurrency: (amt: number) => formatCurrency(amt),
      language,
      storeId: user?.id,
    });
  }, [products, customers, sales, manualNotifications, readNotificationIds, formatCurrency, language, user?.id]);

  const convertMoney = (
    amount: number,
    fromCurrency: string = storeBaseCurrency,
    toCurrency: string = displayCurrency
  ) => {
    return convertCurrencyWithRates(amount, fromCurrency, toCurrency);
  };

  const getExchangeRate = async (fromCurrency: string, toCurrency?: string) => {
    return getExchangeRateHelper(fromCurrency, toCurrency);
  };

  const formatDate = (dateStr: string | Date | undefined | null) => {
    return formatDateHelper(dateStr, language);
  };

  // Log activity helper
  const logActivity = (action: string, actionBn: string, details?: string) => {
    const newLog: ActivityLog = {
      id: `log-${Date.now()}`,
      action,
      actionBn,
      userName: user ? user.ownerName : 'System',
      timestamp: new Date().toLocaleString(),
      details,
    };
    setActivityLogs((prev) => [newLog, ...prev]);
  };

  // ---- Plan enforcement (audit 19) ----
  const planExpiryTime = (): number | null => {
    const expiry = user?.planExpiresAt || user?.expiryDate || user?.subscriptionExpiresAt;
    if (!expiry) return null;
    const t = new Date(expiry).getTime();
    return isNaN(t) ? null : t;
  };
  const isPaidPlanExpired = (): boolean => {
    if (!user || isPlatformOwner || isDemoMode) return false;
    const plan = normalizePlan(user.subscriptionPlan);
    if (plan === 'Free' || plan === 'Lifetime') return false;
    if (user.subscriptionStatus === 'expired') return true;
    const expiry = planExpiryTime();
    return expiry !== null && expiry < Date.now();
  };
  const isTrialExpired = (): boolean => {
    if (!user || isPlatformOwner || isDemoMode) return false;
    if (normalizePlan(user.subscriptionPlan) !== 'Free') return false;
    const startRaw = user.trialStartedAt || user.createdAt;
    if (!startRaw) return false;
    const start = new Date(startRaw).getTime();
    if (isNaN(start)) return false;
    return Date.now() > start + PLAN_LIMITS.Free.trialDays * 24 * 60 * 60 * 1000;
  };
  /** Limits for the effective plan: expired paid -> Free limits. */
  const effectivePlanLimits = () =>
    getPlanLimits(
      isPlatformOwner ? 'Premium' : user?.subscriptionPlan,
      isPaidPlanExpired()
    );
  const assertPlanAllows = (actionLabel: string) => {
    if (!user || isPlatformOwner || isDemoMode) return;
    if (isTrialExpired()) {
      const msg = `Your ${PLAN_LIMITS.Free.trialDays}-day free trial has ended. Please upgrade to Pro or Premium to continue ${actionLabel}.`;
      alert(msg);
      throw new Error(msg);
    }
    if (user.subscriptionStatus === 'suspended' || user.subscriptionStatus === 'blocked') {
      const msg = 'Your account is suspended. Please contact the platform owner.';
      alert(msg);
      throw new Error(msg);
    }
  };
  const assertStockCapacity = (nextTotalStock: number) => {
    if (!user || isPlatformOwner || isDemoMode) return;
    const limits = effectivePlanLimits();
    if (
      limits.maxStockTotal !== Number.POSITIVE_INFINITY &&
      nextTotalStock > limits.maxStockTotal
    ) {
      const msg = `Plan inventory capacity limit reached (${limits.maxStockTotal} total units max). Please upgrade for unlimited stock storage.`;
      alert(msg);
      throw new Error(msg);
    }
  };
  const totalStockUnits = (list: Product[] = products) =>
    list.reduce((sum, prod) => sum + (Number(prod.currentStock) || 0), 0);
  const assertDailySalesLimit = () => {
    if (!user || isPlatformOwner || isDemoMode) return;
    const limits = effectivePlanLimits();
    if (limits.maxSalesPerDay === Number.POSITIVE_INFINITY) return;
    const tz = settings.timeZone || user.timeZone;
    const today = localDateString(new Date(), tz);
    const todayCount = sales.filter((sale) => dateKeyInTimeZone(sale.date, tz) === today).length;
    if (todayCount >= limits.maxSalesPerDay) {
      const msg = `Daily sales limit reached (${limits.maxSalesPerDay} sales/day on your plan). Please upgrade for unlimited sales.`;
      alert(msg);
      throw new Error(msg);
    }
  };

  // Auth methods using Supabase Auth & PostgreSQL
  const login = async (emailInput: string, passInput: string): Promise<{ success: boolean; message?: string; requiresEmailVerification?: boolean }> => {
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail || !passInput) {
      return { success: false, message: 'Please enter both email and password.' };
    }
    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password: passInput,
      });
      if (authError) {
        let message = authError.message;
        if (
          authError.message.includes('Invalid login credentials') ||
          authError.message.includes('invalid_grant')
        ) {
          message = 'ভুল ইমেইল বা পাসওয়ার্ড প্রদান করেছেন। অনুগ্রহ করে সঠিক তথ্য দিন অথবা নতুন অ্যাকাউন্ট তৈরি করুন।';
        } else if (authError.message.includes('Email not confirmed')) {
          return {
            success: false,
            requiresEmailVerification: true,
            message: 'আপনার ইমেইলটি এখনো নিশ্চিত করা হয়নি। দয়া করে ইনবক্স চেক করুন।',
          };
        }
        return { success: false, message };
      }
      if (!authData.session || !authData.user) {
        return { success: false, message: 'Failed to retrieve authenticated user session.' };
      }
      // Shared profile sync: team attachment, exact role,
      // store plan/settings, blocked-account handling.
      await syncSupabaseProfile(authData.user);
      logActivity('User Logged In', 'ব্যবহারকারী লগইন করেছে', cleanEmail);
      return { success: true };
    } catch (error: any) {
      console.warn('[Supabase Auth Notice] Login notice:', error?.message || error);
      return { success: false, message: error?.message || 'Failed to sign in.' };
    }
  };

  const signup = async (data: Partial<UserProfile> & { password?: string }): Promise<{ success: boolean; message?: string; requiresEmailVerification?: boolean }> => {
    const cleanEmail = (data.email || '').trim().toLowerCase();
    const pass = data.password || '';
    if (!cleanEmail || !pass) {
      return { success: false, message: 'Please provide both email and password.' };
    }
    try {
      const fullName = data.ownerName || data.fullName || 'Store Owner';
      const storeName = data.brandName || 'My Store';
      const storeType = data.businessType || 'General Retail & Grocery';
      const phone = data.mobile || '';
      const userCountry = data.country || 'Bangladesh';
      const userPrefLang = data.preferredLanguage || language || 'en';
      const isAdmin = isTeamStockAdmin(cleanEmail);
      const assignedPlan: SubscriptionPlan = isAdmin ? 'Lifetime' : 'Free';
      const currency = data.currency || (userCountry === 'Bangladesh' ? '৳' : '$');
      const timeZone = data.timeZone || (userCountry === 'Bangladesh' ? 'Asia/Dhaka' : 'UTC');
      // Every signup field rides in auth metadata so it survives
      // email confirmation and is persisted on first login
      // (audit 17) — nothing is kept only in this browser.
      const signupFields = {
        fullName,
        brandName: storeName,
        businessType: storeType,
        mobile: phone,
        country: userCountry,
        currency,
        timeZone,
        storeAddress: data.storeAddress || '',
        affiliateCode: data.affiliateCode || '',
        preferredLanguage: userPrefLang,
        pendingPlan: data.pendingPlan ? normalizePlan(data.pendingPlan) : undefined,
      };

      const { data: authData, error: authErr } = await supabase.auth.signUp({
        email: cleanEmail,
        password: pass,
        options: {
          data: {
            full_name: fullName,
            brand_name: storeName,
            business_type: storeType,
            phone,
            country: userCountry,
            currency,
            time_zone: timeZone,
            store_address: data.storeAddress || '',
            preferred_language: userPrefLang,
            pending_plan: signupFields.pendingPlan,
            role: 'Owner',
            plan: assignedPlan,
          },
        },
      });

      if (authErr) {
        let message = authErr.message;
        if (
          authErr.message.includes('User already registered') ||
          authErr.message.includes('already exists')
        ) {
          message = 'An account with this email address already exists. Please log in.';
        } else if (authErr.message.includes('Password should be at least')) {
          message = 'Password should be at least 6 characters.';
        }
        return { success: false, message };
      }

      const sbUser = authData.user;
      // Supabase returns an obfuscated user with no identities
      // when the email is already registered.
      if (sbUser && Array.isArray(sbUser.identities) && sbUser.identities.length === 0) {
        return {
          success: false,
          message: 'An account with this email address already exists. Please log in.',
        };
      }

      setLanguageState(userPrefLang as Language);
      try {
        localStorage.setItem('biz_language', userPrefLang);
        localStorage.setItem('biz_language_manually_set', 'true');
      } catch (e) {}

      if (!authData.session || !sbUser) {
        // Email confirmation is on: do NOT enter the app
        // without a real session (audit 17).
        setUser(null);
        setIsEmailVerified(false);
        return {
          success: true,
          requiresEmailVerification: true,
          message:
            'Account created. Please check your email and confirm your account, then sign in.',
        };
      }

      await upsertSupabaseUser({
        id: sbUser.id,
        email: cleanEmail,
        ownerName: fullName,
        brandName: storeName,
        businessType: storeType,
        mobile: phone,
        role: isAdmin ? 'PlatformOwner' : 'Owner',
        subscriptionPlan: assignedPlan,
        subscriptionStatus: 'active',
        currency,
        country: userCountry,
        timeZone,
        storeAddress: data.storeAddress || '',
        preferredLanguage: userPrefLang as Language,
        trialStartedAt: new Date().toISOString(),
        ...({ storeSettings: { signup: signupFields } } as any),
      });

      await syncSupabaseProfile(sbUser);
      logActivity('User Registered Account', 'নতুন অ্যাকাউন্ট তৈরি করা হয়েছে (Supabase)', cleanEmail);
      return {
        success: true,
        requiresEmailVerification: false,
        message: 'Account created successfully!',
      };
    } catch (error: any) {
      console.warn('[Supabase Auth Notice] Signup notice:', error?.message || error);
      return { success: false, message: error.message || 'Failed to create account.' };
    }
  };

  // Sign in with Google via Supabase OAuth. The Google provider must be
  // enabled in Supabase Auth settings with a Google Cloud OAuth client;
  // until then this returns the provider error. On success the browser
  // redirects to Google and the onAuthStateChange listener completes the
  // session (syncSupabaseProfile) when the user returns.
  const loginWithGoogle = async (): Promise<{ success: boolean; message?: string }> => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) {
        console.warn('[Supabase Auth Google Error]:', error.message);
        return { success: false, message: error.message };
      }
      return { success: true };
    } catch (err: any) {
      console.warn('[Supabase Auth Google Notice]:', err?.message || err);
      return { success: false, message: err?.message || 'Google sign-in failed.' };
    }
  };

  // Send an email OTP login code via Supabase Auth (built-in email
  // OTP — no backend API needed). Only works for existing accounts.
  const sendLoginCode = async (emailInput: string): Promise<{ success: boolean; message?: string }> => {
    const cleanEmail = (emailInput || '').trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, message: 'Please enter your email address.' };
    }
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { shouldCreateUser: false },
      });
      if (error) {
        console.warn('[Supabase Auth OTP Send Error]:', error.message);
        return { success: false, message: error.message };
      }
      return { success: true };
    } catch (err: any) {
      console.warn('[Supabase Auth OTP Send Notice]:', err?.message || err);
      return { success: false, message: err?.message || 'Failed to send login code.' };
    }
  };

  // Verify an email OTP login code and complete the session.
  const verifyLoginCode = async (emailInput: string, token: string): Promise<{ success: boolean; message?: string }> => {
    const cleanEmail = (emailInput || '').trim().toLowerCase();
    const cleanToken = (token || '').trim();
    if (!cleanEmail || !cleanToken) {
      return { success: false, message: 'Email and verification code are required.' };
    }
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });
      if (error) {
        console.warn('[Supabase Auth OTP Verify Error]:', error.message);
        return { success: false, message: error.message };
      }
      if (data.user) {
        await syncSupabaseProfile(data.user);
      }
      return { success: true };
    } catch (err: any) {
      console.warn('[Supabase Auth OTP Verify Notice]:', err?.message || err);
      return { success: false, message: err?.message || 'Failed to verify login code.' };
    }
  };

  // Email-verification OTP removed (audit b.3): the /api/auth/* Resend flow
  // never ran live (static Vercel build) and Supabase "Confirm email" is OFF,
  // so no verification screen or OTP is needed. The working Supabase login
  // OTP (sendLoginCode / verifyLoginCode) is untouched.

  const logout = async (): Promise<void> => {
    try {
      await supabase.auth.signOut();
    } catch (sbErr) {
      console.warn('Supabase signOut notice:', sbErr);
    }
    syncQueueService.setUserId(null);
    setUser(null);
    setAllUsers([]);
    setSubscriptionRequests([]);
    setProducts([]);
    setCategories([]);
    setBrands([]);
    setSales([]);
    setCustomers([]);
    setSuppliers([]);
    setExpenses([]);
    setPurchases([]);
    setAdjustments([]);
    setDueCollections([]);
    setInvestments([]);
    setCapitalWithdrawals([]);
    setTeamMembers([]);
    setDevices([]);
    setEmployees([]);
    setPayrollPayments([]);
    setSalaryAdjustments([]);
    setAuditLogs([]);
    setOnlineProducts([]);
    setOnlineOrders([]);
    setOnlineCustomers([]);
    setPersonalContacts([]);
    setPersonalTransactions([]);
    setManualNotifications([]);
    setReadNotificationIds({});
    setGeneratedProductCodes([]);
    setProductQRCounts({});
    setSettings(defaultSettings);
    setDashboardPreferences(defaultDashboardPreferences);
    setCart([]);
    setIsCloudSynced(false);
    setLastCheckoutSyncStatus(null);
    setActiveTabState('dashboard');
    // Every biz_* key goes (audit 6): the next account on this
    // browser must not inherit anything from this one.
    clearAllBizStorage();
    logActivity('User Logged Out', 'ব্যবহারকারী লগআউট করেছে');
  };

  // Demo Mode: guest preview of the real dashboard with sample data.
  // No account, no password, no cloud writes. The demo user is never
  // persisted, so reloading the page ends the demo.
  const enterDemoMode = () => {
    const demoUser = initialRegisteredUsers[0];
    setIsDemoMode(true);
    setAuthChecked(true);
    setIsEmailVerified(true);
    setUser({ ...demoUser });
    setProducts(demoProducts);
    setCategories(demoCategories);
    setBrands(demoBrands);
    setCustomers(demoCustomers);
    setSuppliers(demoSuppliers);
    setExpenses(demoExpenses);
    setSales(demoSales);
    setPurchases(demoPurchases);
    setActiveTab('dashboard');
  };

  const exitDemoMode = async (): Promise<void> => {
    setIsDemoMode(false);
    await logout();
  };

  // Owner Panel User Management Handlers — platform owner only
  // in the action layer, not just the UI (audit 3).
  const requirePlatform = (action: string): boolean => {
    if (isPlatformOwner) return true;
    console.warn(`[Security] Blocked non-platform attempt: ${action}`);
    return false;
  };
  const persistOwnedPlans = (targetUserId: string, plans: SubscriptionPlan[]) => {
    updateSupabaseStoreSettings(targetUserId, {
      ownedPlans: plans.map((plan) => normalizePlan(plan)),
    }).catch(() => {});
  };

  const updateUserRole = (userId: string, newRole: UserRole) => {
    if (!requirePlatform('updateUserRole')) return;
    setAllUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, role: newRole } : u))
    );
    if (user && user.id === userId) {
      setUser((prev) => (prev ? { ...prev, role: newRole } : prev));
    }
    // Persist to Supabase (the old Firestore write never ran — no Firebase
    // Auth session exists — so the change was lost on the next refresh).
    updateSupabaseUserProfile(userId, { role: newRole }).catch((e) => {
      console.warn('Supabase user role update notice:', e);
    });
    logActivity('Updated User Role', 'ব্যবহারকারীর রোল পরিবর্তন করা হয়েছে', `${userId} -> ${newRole}`);
  };

  const sendSupabasePasswordReset = async (emailInput: string): Promise<{ success: boolean; message?: string }> => {
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, message: 'অনুগ্রহ করে একটি সঠিক ইমেইল এড্রেস প্রদান করুন।' };
    }
    try {
      const redirectOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://yearmedia.xyz';
      const { error: sbError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectOrigin,
      });
      if (sbError) {
        console.warn('[Supabase Auth] Password reset failed:', sbError.message);
        return {
          success: false,
          message: `পাসওয়ার্ড রিসেট ইমেইল পাঠানো যায়নি: ${sbError.message}`,
        };
      }
      return {
        success: true,
        message: `পাসওয়ার্ড রিসেট লিংক (${cleanEmail}) ইমেইলে পাঠানো হয়েছে। আপনার ইনবক্স চেক করুন।`,
      };
    } catch (error: any) {
      console.warn('Password reset failed:', error);
      return {
        success: false,
        message: 'পাসওয়ার্ড রিসেট ইমেইল পাঠানো যায়নি। আবার চেষ্টা করুন।',
      };
    }
  };

  const completePasswordReset = async (newPassword: string): Promise<{ success: boolean; message?: string }> => {
    if (newPassword.length < 8) {
      return { success: false, message: 'Password must be at least 8 characters.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { success: false, message: error.message };
    }
    await supabase.auth.signOut();
    setUser(null);
    setPasswordRecovery(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', window.location.pathname);
    }
    return { success: true, message: 'Password updated. Please sign in with your new password.' };
  };

  const cancelPasswordRecovery = async (): Promise<void> => {
    await supabase.auth.signOut();
    setUser(null);
    setPasswordRecovery(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  const suspendUser = async (userId: string) => {
    if (!requirePlatform('suspendUser')) return;
    const ok = await updateSupabaseUserStatus(userId, 'suspended');
    if (!ok) {
      console.warn('[Supabase DB] suspendUser failed for', userId);
      return;
    }
    setAllUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, status: 'suspended' } : u))
    );
    if (user && user.id === userId) {
      setAccountBlocked({ email: user.email, status: 'suspended' });
      supabase.auth.signOut().catch(() => {});
      setUser(null);
    }
    logActivity('Suspended User Account', 'ব্যবহারকারী স্থগিত করা হয়েছে', userId);
  };

  const activateUser = async (userId: string) => {
    if (!requirePlatform('activateUser')) return;
    const ok = await updateSupabaseUserStatus(userId, 'active');
    if (!ok) {
      console.warn('[Supabase DB] activateUser failed for', userId);
      return;
    }
    setAllUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, status: 'active' } : u))
    );
    if (user && user.id === userId) {
      setAccountBlocked(null);
    }
    logActivity('Activated User Account', 'ব্যবহারকারী সক্রিয় করা হয়েছে', userId);
  };

  const blockUser = async (userId: string) => {
    if (!requirePlatform('blockUser')) return;
    const ok = await updateSupabaseUserStatus(userId, 'blocked');
    if (!ok) {
      console.warn('[Supabase DB] blockUser failed for', userId);
      return;
    }
    setAllUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, status: 'blocked' } : u))
    );
    if (user && user.id === userId) {
      setAccountBlocked({ email: user.email, status: 'blocked' });
      supabase.auth.signOut().catch(() => {});
      setUser(null);
    }
    logActivity('Blocked User Account', 'ব্যবহারকারীর অ্যাকাউন্ট ব্লক করা হয়েছে', userId);
  };

  const unblockUser = async (userId: string) => {
    if (!requirePlatform('unblockUser')) return;
    const ok = await updateSupabaseUserStatus(userId, 'active');
    if (!ok) {
      console.warn('[Supabase DB] unblockUser failed for', userId);
      return;
    }
    setAllUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, status: 'active' } : u))
    );
    if (user && user.id === userId) {
      setAccountBlocked(null);
    }
    logActivity('Unblocked User Account', 'অ্যাকাউন্ট আনব্লক করা হয়েছে', userId);
  };

  const deleteUser = async (userId: string) => {
    if (!requirePlatform('deleteUser')) return;
    const ok = await deleteSupabaseUserRow(userId);
    if (!ok) {
      console.warn('[Supabase DB] deleteUser failed for', userId);
      return;
    }
    setAllUsers((prev) => prev.filter((u) => u.id !== userId));
    if (user && user.id === userId) {
      supabase.auth.signOut().catch(() => {});
      setUser(null);
    }
    // NOTE: only the public.users row is deleted. The Supabase Auth
    // identity cannot be deleted from the frontend (needs service_role);
    // with no profile row the account can no longer use the app.
    logActivity('Deleted User Account', 'অ্যাকোউন্ট ডিঅ্যাক্টিভেট/মুছে ফেলা হয়েছে', userId);
  };

  const updateUserData = async (userId: string, data: Partial<UserProfile>) => {
    // Platform owner edits anyone; a user may edit only their
    // own non-privileged fields (plan/role/status stripped).
    const isSelf = Boolean(user && (user.id === userId || user.email === data.email));
    if (!isPlatformOwner && !isSelf) {
      console.warn('[Security] Blocked non-platform attempt: updateUserData');
      return;
    }
    if (!isPlatformOwner) {
      data = { ...data };
      delete data.subscriptionPlan;
      delete data.role;
      delete data.status;
      delete data.subscriptionStatus;
      delete data.ownedPlans;
    }
    setAllUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, ...data } : u))
    );
    if (user && (user.id === userId || user.email === data.email)) {
      setUser((prev) => (prev ? { ...prev, ...data } : prev));
    }
    // Persist profile fields to Supabase (the old Firestore write never
    // ran — no Firebase Auth session exists). Notes have no Supabase
    // column and dashboard preferences live in localStorage.
    if (data.dashboardPreferences !== undefined) {
      if (user && (user.id === userId || user.email === data.email)) {
        setDashboardPreferences(data.dashboardPreferences);
        scopedSet('biz_dashboard_preferences', JSON.stringify(data.dashboardPreferences));
        localStorage.setItem(`biz_dashboard_preferences_${userId}`, JSON.stringify(data.dashboardPreferences));
      }
    }
    updateSupabaseUserProfile(userId, {
      ownerName: data.ownerName,
      brandName: data.brandName,
      mobile: data.mobile,
      email: data.email,
      businessType: data.businessType,
      role: data.role,
      subscriptionPlan: data.subscriptionPlan,
      status: data.status,
    }).catch((e) => {
      console.warn('Supabase updateUserData notice:', e);
    });
    logActivity('Updated User Profile', 'ব্যবহারকারীর তথ্য পরিবর্তন করা হয়েছে', userId);
  };

  const refreshUsers = async (): Promise<void> => {
    if (!requirePlatform('refreshUsers')) {
      setAllUsers([]);
      return;
    }
    try {
      const list = await getSupabaseAllUsers();
      setAllUsers(list);
    } catch (e) {
      console.warn('refreshUsers error:', e);
    }
  };

  const resetUserPassword = (userId: string, _newPass?: string) => {
    if (!requirePlatform('resetUserPassword')) return;
    // The frontend cannot set an arbitrary password for another user.
    // Send a Supabase password-reset email to the account instead; the
    // typed new password is intentionally never stored anywhere.
    // (Previously this wrote the plaintext password to Firestore.)
    const target = allUsers.find((u) => u.id === userId);
    const targetEmail = (target?.email || '').trim().toLowerCase();
    if (targetEmail) {
      const redirectOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://yearmedia.xyz';
      supabase.auth
        .resetPasswordForEmail(targetEmail, { redirectTo: redirectOrigin })
        .then(
          ({ error }) => {
            if (error) console.warn('[Supabase Auth] Owner password reset notice:', error.message);
          },
          (err) => console.warn('[Supabase Auth] Owner password reset notice:', err)
        );
    } else {
      console.warn('[Supabase Auth] Owner password reset: no email found for user', userId);
    }
    logActivity('Reset User Password', 'পাসওয়ার্ড পরিবর্তন করা হয়েছে', userId);
  };

  const isMatchingUser = (
    userItem: { id?: string; email?: string } | null | undefined,
    targetId?: string,
    targetEmail?: string
  ): boolean => {
    if (!userItem) return false;
    const uId = userItem.id ? String(userItem.id).trim().toLowerCase() : '';
    const uEmail = userItem.email ? String(userItem.email).trim().toLowerCase() : '';
    const tId = targetId ? String(targetId).trim().toLowerCase() : '';
    const tEmail = targetEmail ? String(targetEmail).trim().toLowerCase() : '';

    if (tId && uId && uId === tId) return true;
    if (tEmail && uEmail && uEmail === tEmail) return true;
    if (tId && uEmail && uEmail === tId) return true;
    if (tEmail && uId && uId === tEmail) return true;
    return false;
  };

  const updateUserPlan = async (userId: string, rawNewPlan: SubscriptionPlan, billingPeriod: BillingCycle = 'monthly') => {
    if (!requirePlatform('updateUserPlan')) return;
    const newPlan = normalizePlan(rawNewPlan);
    const startDate = new Date().toISOString();
    const expiryDate = newPlan === 'Lifetime' || newPlan === 'Free' ? undefined : calculateSubscriptionExpiry(startDate, billingPeriod);

    const targetUser = allUsers.find((u) => isMatchingUser(u, userId)) || (isMatchingUser(user, userId) ? user : null);
    const existingOwned = Array.isArray(targetUser?.ownedPlans) && targetUser.ownedPlans.length > 0
      ? targetUser.ownedPlans
      : [targetUser?.subscriptionPlan || 'Free'];
    const newOwnedSet = new Set<SubscriptionPlan>([...existingOwned, newPlan, 'Free']);
    if (newPlan === 'Premium') {
      newOwnedSet.add('Pro');
    }
    const newOwnedPlans = Array.from(newOwnedSet);

    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, userId)
          ? {
              ...u,
              subscriptionPlan: newPlan,
              subscriptionStatus: 'active',
              startDate,
              expiryDate,
              billingPeriod,
              pendingPlan: undefined,
              ownedPlans: newOwnedPlans,
            }
          : u
      )
    );
    if (user && isMatchingUser(user, userId)) {
      const updatedUser: UserProfile = {
        ...user,
        subscriptionPlan: newPlan,
        subscriptionStatus: 'active',
        startDate,
        expiryDate,
        billingPeriod,
        pendingPlan: undefined,
        ownedPlans: newOwnedPlans,
      };
      setUser(updatedUser);
      try {
        localStorage.removeItem('biz_user');
      } catch (e) {}
    }

    try {
      await updateSupabaseUserPlan(userId, newPlan, 'active', expiryDate, targetUser?.email);
      persistOwnedPlans(targetUser?.id || userId, newOwnedPlans);
    } catch (e) {}

    logActivity('Directly Updated User Plan', 'ব্যবহারকারীর প্ল্যান রেনু/আপগ্রেড করা হয়েছে', `${userId} -> ${newPlan}`);
  };

  const activateUserSubscription = async (params: {
    userId: string;
    plan: SubscriptionPlan;
    billingPeriod: BillingCycle;
    paymentMethod?: string;
    paymentProvider?: string;
    paymentRegion?: 'international' | 'bangladesh';
    transactionId?: string;
    amount?: number;
    currency?: string;
  }): Promise<void> => {
    if (!requirePlatform('activateUserSubscription')) return;
    const { userId, billingPeriod, paymentMethod, paymentProvider, paymentRegion, transactionId, amount, currency } = params;
    const plan = normalizePlan(params.plan);
    const startDate = new Date().toISOString();
    const expiryDate = plan === 'Lifetime' || plan === 'Free' ? undefined : calculateSubscriptionExpiry(startDate, billingPeriod);

    console.log(`[AppContext] Activating subscription for user ${userId}: plan=${plan}, cycle=${billingPeriod}, txId=${transactionId}`);

    const targetUser = allUsers.find((u) => isMatchingUser(u, userId)) || (isMatchingUser(user, userId) ? user : null);
    const existingOwned = Array.isArray(targetUser?.ownedPlans) && targetUser.ownedPlans.length > 0
      ? targetUser.ownedPlans
      : [targetUser?.subscriptionPlan || 'Free'];
    const newOwnedSet = new Set<SubscriptionPlan>([...existingOwned, plan, 'Free']);
    if (plan === 'Premium') {
      newOwnedSet.add('Pro');
    }
    const newOwnedPlans = Array.from(newOwnedSet);

    // Update Supabase
    try {
      await updateSupabaseUserPlan(userId, plan, 'active', expiryDate, targetUser?.email);
      persistOwnedPlans(targetUser?.id || userId, newOwnedPlans);
    } catch (e) {}

    // 1. (Removed 2026-11-28 with the Firebase cleanup: the old Firestore
    // user-doc write never ran — no Firebase Auth session exists. The
    // Supabase plan update above is the persistence.)
    // 2. (Removed: the approved-request history record was Firestore-only.
    // The original request is marked approved by the owner's approval flow
    // via updateSupabaseSubscriptionRequestStatus.)

    // Mark any existing pending requests for this user as approved
    setSubscriptionRequests((prev) =>
      prev.map((r) =>
        isMatchingUser({ id: r.userId, email: r.userEmail }, userId, targetUser?.email) && r.status === 'pending'
          ? {
              ...r,
              status: 'approved',
              reviewedDate: startDate,
              approvedBy: 'Instant Activation',
              startDate,
              expiryDate,
            }
          : r
      )
    );

    // 3. Update local state
    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, userId, targetUser?.email)
          ? {
              ...u,
              subscriptionPlan: plan,
              subscriptionStatus: 'active',
              startDate,
              expiryDate,
              billingPeriod,
              transactionId,
              paymentMethod: paymentMethod || paymentProvider,
              pendingPlan: undefined,
              ownedPlans: newOwnedPlans,
            }
          : u
      )
    );

    if (user && isMatchingUser(user, userId, targetUser?.email)) {
      const updatedUser: UserProfile = {
        ...user,
        subscriptionPlan: plan,
        subscriptionStatus: 'active',
        startDate,
        expiryDate,
        billingPeriod,
        transactionId,
        paymentMethod: paymentMethod || paymentProvider,
        pendingPlan: undefined,
        ownedPlans: newOwnedPlans,
      };
      setUser(updatedUser);
      try {
        localStorage.removeItem('biz_user');
      } catch (e) {}
    }

    // 4. Trigger user notification
    const notif: AppNotification = {
      id: `notif-${Date.now()}`,
      title: `${plan} Plan Activated!`,
      titleBn: `${plan} প্ল্যান সক্রিয় হয়েছে!`,
      message: `Your ${plan} subscription is active and ready to use.`,
      messageBn: `আপনার ${plan} প্ল্যান সফলভাবে সক্রিয় করা হয়েছে।`,
      type: 'subscription',
      priority: 'info',
      date: new Date().toISOString().split('T')[0],
      read: false,
      linkTab: 'subscription',
    };
    notifyUser(userId, notif);
    logActivity('Activated Subscription', 'সাবস্ক্রিপশন সক্রিয় করা হয়েছে', `${plan} (${billingPeriod})`);
  };

  // Subscription Approval System Handlers
  const requestSubscription = async (data: {
    requestedPlan: SubscriptionPlan;
    billingCycle: BillingCycle;
    paymentMethod: string;
    paymentRegion?: 'international' | 'bangladesh';
    paymentProvider?: string;
    currency?: string;
    transactionId?: string;
    amount: number;
  }): Promise<boolean> => {
    if (!user) {
      throw new Error('User must be logged in to submit a request.');
    }

    const targetUid = user.id;
    const userEmail = user.email || '';
    const generatedId = `sub_req_${Date.now()}`;

    try {
      // 1. Primary write to Supabase PostgreSQL subscription_requests table
      await createSupabaseSubscriptionRequest({
        id: generatedId,
        userId: targetUid,
        userEmail: userEmail,
        userName: user.ownerName || user.fullName || 'Merchant',
        brandName: user.brandName || user.storeName || 'My Store',
        currentPlan: normalizePlan(user.subscriptionPlan),
        requestedPlan: normalizePlan(data.requestedPlan || 'Pro'),
        billingCycle: data.billingCycle || 'monthly',
        paymentMethod: data.paymentMethod || 'Manual',
        paymentProvider: data.paymentProvider || data.paymentMethod || 'Manual',
        paymentRegion: data.paymentRegion || 'bangladesh',
        transactionId: data.transactionId ? String(data.transactionId).trim() : '',
        amount: typeof data.amount === 'number' ? data.amount : 0,
        currency: data.currency || (data.paymentRegion === 'bangladesh' ? 'BDT' : 'USD'),
        status: 'pending',
      });

      // 2. Mark user subscriptionStatus as 'pending' in Supabase (keeping their current plan active until approved)
      if (targetUid) {
        try {
          await supabase
            .from('users')
            .update({
              subscription_status: 'pending',
              updated_at: new Date().toISOString(),
            })
            .eq('id', targetUid);
        } catch (uErr) {
          console.warn('Notice updating user status in Supabase:', uErr);
        }
      }

      // (Removed 2026-11-28 with the Firebase cleanup: the Firestore
      // fallback write never ran — no Firebase Auth session exists. The
      // Supabase request + status update above are the persistence.)

      // 4. Update local user state: remains on currentPlan, but subscriptionStatus is 'pending' and pendingPlan is set
      const updatedUser: UserProfile = {
        ...user,
        pendingPlan: data.requestedPlan,
        subscriptionStatus: 'pending',
      };
      setUser(updatedUser);
      setAllUsers((prev) => prev.map((u) => (u.id === user.id ? updatedUser : u)));

      // 5. Add to local subscriptionRequests state so Owner Panel and user see it immediately
      const newReq: SubscriptionRequest = {
        id: generatedId,
        userId: targetUid,
        userName: user.ownerName || user.fullName || 'Merchant',
        userEmail: userEmail,
        brandName: user.brandName || user.storeName || 'My Store',
        currentPlan: normalizePlan(user.subscriptionPlan),
        requestedPlan: normalizePlan(data.requestedPlan || 'Pro'),
        billingCycle: data.billingCycle || 'monthly',
        paymentMethod: data.paymentMethod || 'Manual',
        paymentProvider: data.paymentProvider || data.paymentMethod || 'Manual',
        paymentRegion: data.paymentRegion || 'bangladesh',
        currency: data.currency || (data.paymentRegion === 'bangladesh' ? 'BDT' : 'USD'),
        transactionId: data.transactionId ? String(data.transactionId).trim() : '',
        amount: typeof data.amount === 'number' ? data.amount : 0,
        status: 'pending',
        requestDate: new Date().toISOString(),
        billingPeriod: data.billingCycle || 'monthly',
      };
      setSubscriptionRequests((prev) => [newReq, ...prev.filter((r) => r.id !== generatedId)]);

      // 6. User notification
      const notif: AppNotification = {
        id: `notif-${Date.now()}`,
        title: 'Subscription Request Pending',
        titleBn: 'সাবস্ক্রিপশন আবেদন পেন্ডিং রয়েছে',
        message: `Your request for the ${data.requestedPlan} Plan has been submitted and is pending approval by the platform owner.`,
        messageBn: `আপনার ${data.requestedPlan} প্ল্যানের আবেদনটি সফলভাবে জমা হয়েছে এবং ওনার প্যানেলের অনুমোদনের অপেক্ষায় পেন্ডিং রয়েছে।`,
        type: 'subscription',
        priority: 'info',
        date: new Date().toISOString().split('T')[0],
        read: false,
        linkTab: 'subscription',
      };
      addManualNotification(notif);
      logActivity('Requested Subscription Upgrade', 'সাবস্ক্রিপশন আপগ্রেড আবেদন করা হয়েছে', data.requestedPlan);

      return true;
    } catch (error: any) {
      console.error('[Subscription Request Error]:', error);
      throw error;
    }
  };

  const approveSubscriptionRequest = async (requestId: string): Promise<void> => {
    if (!requirePlatform('approveSubscriptionRequest')) return;
    const req = subscriptionRequests.find((r) => r.id === requestId);
    if (!req) return;

    const nowIso = new Date().toISOString();
    const ownerIdentifier = user?.email || user?.ownerName || 'Owner';
    const billingPeriod = req.billingCycle || req.billingPeriod || 'monthly';
    const startDate = nowIso;
    const expiryDate = req.requestedPlan === 'Lifetime' || req.requestedPlan === 'Free' ? undefined : calculateSubscriptionExpiry(startDate, billingPeriod);

    const targetUser = allUsers.find((u) => isMatchingUser(u, req.userId, req.userEmail)) || (isMatchingUser(user, req.userId, req.userEmail) ? user : null);
    const existingOwned = Array.isArray(targetUser?.ownedPlans) && targetUser.ownedPlans.length > 0
      ? targetUser.ownedPlans
      : [targetUser?.subscriptionPlan || 'Free'];
    const newOwnedSet = new Set<SubscriptionPlan>([...existingOwned, req.requestedPlan, 'Free']);
    if (normalizePlan(req.requestedPlan) === 'Premium') {
      newOwnedSet.add('Pro');
    }
    const newOwnedPlans = Array.from(newOwnedSet);

    try {
      console.log('[Supabase DB] Approving request:', requestId, req.userEmail || req.userId);

      // 1. Update status in Supabase subscription_requests (records the
      // approver email, notes, and the approved start/expiry dates)
      await updateSupabaseSubscriptionRequestStatus(requestId, 'approved', {
        approvedBy: ownerIdentifier,
        startDate,
        ...(expiryDate ? { expiryDate } : {}),
      });

      // 2. Update merchant user plan in Supabase users table (by both id and email)
      await updateSupabaseUserPlan(req.userId, normalizePlan(req.requestedPlan), 'active', expiryDate, req.userEmail);
      persistOwnedPlans(req.userId, newOwnedPlans);

      // (Removed 2026-11-28 with the Firebase cleanup: the Firestore
      // fallback never ran — no Firebase Auth session exists. The Supabase
      // status + plan updates above are the persistence.)

      // 4. Update local subscriptionRequests state
      setSubscriptionRequests((prev) =>
        prev.map((r) =>
          r.id === requestId || (isMatchingUser({ id: r.userId, email: r.userEmail }, req.userId, req.userEmail) && r.status === 'pending')
            ? {
                ...r,
                status: 'approved',
                reviewedDate: nowIso,
                approvedBy: ownerIdentifier,
                startDate,
                expiryDate,
              }
            : r
        )
      );

      // 5. Update local allUsers and current user (if affected)
      setAllUsers((prev) =>
        prev.map((u) => {
          if (isMatchingUser(u, req.userId, req.userEmail)) {
            return {
              ...u,
              subscriptionPlan: req.requestedPlan,
              subscriptionStatus: 'active',
              startDate,
              expiryDate,
              billingPeriod,
              transactionId: req.transactionId || u.transactionId,
              paymentMethod: req.paymentMethod || req.paymentProvider || u.paymentMethod,
              pendingPlan: undefined,
              ownedPlans: newOwnedPlans,
            };
          }
          return u;
        })
      );

      if (user && isMatchingUser(user, req.userId, req.userEmail)) {
        const updatedUser: UserProfile = {
          ...user,
          subscriptionPlan: req.requestedPlan,
          subscriptionStatus: 'active',
          startDate,
          expiryDate,
          billingPeriod,
          transactionId: req.transactionId || user.transactionId,
          paymentMethod: req.paymentMethod || req.paymentProvider || user.paymentMethod,
          pendingPlan: undefined,
          ownedPlans: newOwnedPlans,
        };
        setUser(updatedUser);
        try {
          localStorage.removeItem('biz_user');
        } catch (e) {}
      }

      const notif: AppNotification = {
        id: `notif-${Date.now()}`,
        title: 'Subscription Plan Activated!',
        titleBn: 'সাবস্ক্রিপশন প্ল্যান সক্রিয় হয়েছে!',
        message: `Your request for the ${req.requestedPlan} Plan has been reviewed and APPROVED by the owner.`,
        messageBn: `আপনার ${req.requestedPlan} প্ল্যানের আবেদনটি ওনার প্যানেল থেকে অনুমোদন করা হয়েছে এবং ফিচারগুলো সক্রিয় করা হয়েছে!`,
        type: 'subscription',
        priority: 'info',
        date: new Date().toISOString().split('T')[0],
        read: false,
        linkTab: 'subscription',
      };
      notifyUser(req.userId, notif);
      logActivity('Approved Subscription Request', 'সাবস্ক্রিপশন আবেদন অনুমোদন করা হয়েছে', req.userEmail || req.userId);
    } catch (error: any) {
      console.error('[Error approving subscription request]:', error);
    }
  };

  const cancelSubscriptionRequest = async (requestId: string, notes?: string): Promise<void> => {
    if (!requirePlatform('cancelSubscriptionRequest')) return;
    const req = subscriptionRequests.find((r) => r.id === requestId);
    if (!req) return;

    const nowIso = new Date().toISOString();
    const ownerIdentifier = user?.ownerName || user?.email || 'Owner';

    try {
      // 1. Supabase write
      await updateSupabaseSubscriptionRequestStatus(requestId, 'cancelled', { approvedBy: ownerIdentifier, notes });
      if (req.userId) {
        await updateSupabaseUserPlan(req.userId, 'free', 'cancelled', undefined, req.userEmail);
      }

      // (Removed 2026-11-28 with the Firebase cleanup: the Firestore
      // fallback never ran — no Firebase Auth session exists. The Supabase
      // status + plan updates above are the persistence.)

      // 3. Update local user state
      setSubscriptionRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: 'cancelled', notes } : r))
      );

      setAllUsers((prev) =>
        prev.map((u) => {
          if (isMatchingUser(u, req.userId, req.userEmail)) {
            return {
              ...u,
              subscriptionPlan: 'Free',
              subscriptionStatus: 'cancelled',
              pendingPlan: undefined,
              cancelledAt: nowIso,
              cancelledBy: ownerIdentifier,
            };
          }
          return u;
        })
      );

      if (user && isMatchingUser(user, req.userId, req.userEmail)) {
        const updatedUser: UserProfile = {
          ...user,
          subscriptionPlan: 'Free',
          subscriptionStatus: 'cancelled',
          pendingPlan: undefined,
          cancelledAt: nowIso,
          cancelledBy: ownerIdentifier,
        };
        setUser(updatedUser);
        try {
          localStorage.removeItem('biz_user');
        } catch (e) {}
      }

      const notif: AppNotification = {
        id: `notif-${Date.now()}`,
        title: 'Subscription Plan Cancelled',
        titleBn: 'সাবস্ক্রিপশন বাতিল করা হয়েছে',
        message: `Your ${req.requestedPlan || req.currentPlan} Plan subscription has been cancelled.`,
        messageBn: `আপনার ${req.requestedPlan || req.currentPlan} প্ল্যানটি বাতিল করা হয়েছে।`,
        type: 'subscription',
        priority: 'info',
        date: new Date().toISOString().split('T')[0],
        read: false,
        linkTab: 'subscription',
      };
      notifyUser(req.userId, notif);
    } catch (error: any) {
      console.warn('Error cancelling subscription request:', error);
    }
  };

  const cancelUserSubscription = async (userId: string, notes?: string): Promise<void> => {
    if (!requirePlatform('cancelUserSubscription')) return;
    const targetUser = allUsers.find((u) => isMatchingUser(u, userId)) || (isMatchingUser(user, userId) ? user : null);
    if (!targetUser) return;

    const nowIso = new Date().toISOString();
    const ownerIdentifier = user?.ownerName || user?.email || 'Owner';

    try {
      const userReqs = subscriptionRequests.filter(
        (r) => isMatchingUser({ id: r.userId, email: r.userEmail }, userId, targetUser.email) && (r.status === 'approved' || r.status === 'pending')
      );

      for (const req of userReqs) {
        await updateSupabaseSubscriptionRequestStatus(req.id, 'cancelled', { approvedBy: ownerIdentifier, notes });
      }
      await updateSupabaseUserPlan(userId, 'free', 'cancelled', undefined, targetUser.email);

      setAllUsers((prev) =>
        prev.map((u) => {
          if (isMatchingUser(u, userId, targetUser.email)) {
            return {
              ...u,
              subscriptionPlan: 'Free',
              subscriptionStatus: 'cancelled',
              pendingPlan: undefined,
              cancelledAt: nowIso,
              cancelledBy: ownerIdentifier,
            };
          }
          return u;
        })
      );

      if (user && isMatchingUser(user, userId, targetUser.email)) {
        const updatedUser: UserProfile = {
          ...user,
          subscriptionPlan: 'Free',
          subscriptionStatus: 'cancelled',
          pendingPlan: undefined,
          cancelledAt: nowIso,
          cancelledBy: ownerIdentifier,
        };
        setUser(updatedUser);
        try {
          localStorage.removeItem('biz_user');
        } catch (e) {}
      }
    } catch (error: any) {
      console.warn('Error cancelling user subscription:', error);
    }
  };

  const rejectSubscriptionRequest = async (requestId: string, notes?: string): Promise<void> => {
    if (!requirePlatform('rejectSubscriptionRequest')) return;
    const req = subscriptionRequests.find((r) => r.id === requestId);
    if (!req) return;

    try {
      await updateSupabaseSubscriptionRequestStatus(requestId, 'rejected', { approvedBy: user?.email || user?.ownerName || 'Owner', notes });
      if (req.userId) {
        await supabase.from('users').update({
          subscription_status: 'active',
          updated_at: new Date().toISOString(),
        }).eq('id', req.userId);
      }
      if (req.userEmail) {
        await supabase.from('users').update({
          subscription_status: 'active',
          updated_at: new Date().toISOString(),
        }).eq('email', req.userEmail.toLowerCase().trim());
      }

      setSubscriptionRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: 'rejected', notes } : r))
      );

      setAllUsers((prev) =>
        prev.map((u) => {
          if (isMatchingUser(u, req.userId, req.userEmail)) {
            return {
              ...u,
              subscriptionStatus: 'active',
              pendingPlan: undefined,
            };
          }
          return u;
        })
      );

      if (user && isMatchingUser(user, req.userId, req.userEmail)) {
        const updatedUser: UserProfile = {
          ...user,
          subscriptionStatus: 'active',
          pendingPlan: undefined,
        };
        setUser(updatedUser);
        try {
          localStorage.removeItem('biz_user');
        } catch (e) {}
      }

      const notif: AppNotification = {
        id: `notif-${Date.now()}`,
        title: 'Subscription Request Rejected',
        titleBn: 'সাবস্ক্রিপশন আবেদন প্রত্যাখ্যাত হয়েছে',
        message: `Your request for the ${req.requestedPlan} Plan was rejected.${notes ? ` Note: ${notes}` : ''}`,
        messageBn: `আপনার ${req.requestedPlan} প্ল্যানের আবেদন বাতিল করা হয়েছে।`,
        type: 'subscription',
        priority: 'info',
        date: new Date().toISOString().split('T')[0],
        read: false,
        linkTab: 'subscription',
      };
      notifyUser(req.userId, notif);
      logActivity('Rejected Subscription Request', 'সাবস্ক্রিপশন আবেদন প্রত্যাখ্যান করা হয়েছে', req.userEmail || req.userId);
    } catch (error) {
      console.error('Error rejecting subscription request:', error);
    }
  };

  const switchActivePlan = async (rawTargetPlan: SubscriptionPlan): Promise<boolean> => {
    if (!user) return false;
    const targetPlan = normalizePlan(rawTargetPlan);
    const owned = (user.ownedPlans || [user.subscriptionPlan || 'Free']).map((plan) =>
      normalizePlan(plan)
    );
    if (!isPlatformOwner && targetPlan !== 'Free' && !owned.includes(targetPlan)) {
      console.warn('[Security] Blocked switch to unowned plan:', targetPlan);
      return false;
    }

    // Maintain and union all owned plans
    const existingOwned = Array.isArray(user.ownedPlans) && user.ownedPlans.length > 0
      ? user.ownedPlans
      : [user.subscriptionPlan || 'Free'];
    const newOwnedSet = new Set<SubscriptionPlan>([...existingOwned, targetPlan, 'Free']);
    if (targetPlan === 'Premium') {
      newOwnedSet.add('Pro');
    }
    const newOwnedPlans = Array.from(newOwnedSet);

    const updatedUser: UserProfile = {
      ...user,
      subscriptionPlan: targetPlan,
      subscriptionStatus: 'active',
      pendingPlan: undefined,
      ownedPlans: newOwnedPlans,
    };

    setUser(updatedUser);
    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, user.id, user.email)
          ? {
              ...u,
              subscriptionPlan: targetPlan,
              subscriptionStatus: 'active',
              pendingPlan: undefined,
              ownedPlans: newOwnedPlans,
            }
          : u
      )
    );
    try {
      localStorage.removeItem('biz_user');
    } catch (e) {}

    // Persist the active-plan choice in store_settings; the
    // paid plan column itself is platform-controlled.
    try {
      await updateSupabaseStoreSettings(user.id, { activePlan: targetPlan });
      if (isPlatformOwner) {
        await updateSupabaseUserPlan(user.id, targetPlan, 'active', undefined, user.email);
      }
    } catch (sbErr) {
      console.warn('[Supabase DB] Error in switchActivePlan:', sbErr);
    }

    // (Removed 2026-11-28 with the Firebase cleanup: the Firestore write
    // never ran — no Firebase Auth session exists. The Supabase plan
    // update above is the persistence.)

    logActivity('Switched Active Subscription Plan', 'অ্যাক্টিভ সাবস্ক্রিপশন প্ল্যান পরিবর্তন করা হয়েছে', `${user.subscriptionPlan} -> ${targetPlan}`);

    const notif: AppNotification = {
      id: `notif-${Date.now()}`,
      title: 'Active Plan Switched!',
      titleBn: 'প্ল্যান সফলভাবে পরিবর্তন করা হয়েছে!',
      message: `You have successfully switched your active store plan to ${targetPlan}.`,
      messageBn: `আপনার বর্তমান স্টোরের সক্রিয় প্ল্যান ${targetPlan}-এ পরিবর্তন করা হয়েছে।`,
      type: 'subscription',
      priority: 'info',
      date: new Date().toISOString().split('T')[0],
      read: false,
      linkTab: 'subscription',
    };
    addManualNotification(notif);

    return true;
  };

  const cancelActivePendingRequest = async (): Promise<boolean> => {
    if (!user) return false;
    try {
      const userPendingReqs = subscriptionRequests.filter(
        (r) => isMatchingUser({ id: r.userId, email: r.userEmail }, user.id, user.email) && r.status === 'pending'
      );
      for (const req of userPendingReqs) {
        await updateSupabaseSubscriptionRequestStatus(req.id, 'cancelled', { notes: 'Cancelled by user' });
      }
      setSubscriptionRequests((prev) =>
        prev.map((r) =>
          isMatchingUser({ id: r.userId, email: r.userEmail }, user.id, user.email) && r.status === 'pending'
            ? { ...r, status: 'cancelled' }
            : r
        )
      );

      const updatedUser: UserProfile = {
        ...user,
        subscriptionStatus: 'active',
        pendingPlan: undefined,
      };
      setUser(updatedUser);
      setAllUsers((prev) =>
        prev.map((u) =>
          isMatchingUser(u, user.id, user.email)
            ? { ...u, subscriptionStatus: 'active', pendingPlan: undefined }
            : u
        )
      );
      try {
        localStorage.removeItem('biz_user');
      } catch (e) {}

      try {
        await supabase.from('users').update({ subscription_status: 'active' }).eq('id', user.id);
        if (user.email) {
          await supabase.from('users').update({ subscription_status: 'active' }).eq('email', user.email);
        }
      } catch (e) {}
      return true;
    } catch (err) {
      console.warn('Error cancelling active pending request:', err);
      return false;
    }
  };

  const updateProfile = async (data: Partial<UserProfile>) => {
    if (!user) return;
    let processedData = { ...data };
    if (!isPlatformOwner) {
      delete processedData.subscriptionPlan;
      delete processedData.role;
      delete processedData.status;
      delete processedData.subscriptionStatus;
      delete processedData.ownedPlans;
      delete processedData.storeOwnerId;
    }
    if (data.photoUrl && data.photoUrl.startsWith('data:image') && data.photoUrl.length > 50000) {
      try {
        const compressed = await compressImage(data.photoUrl, { maxWidth: 320, maxHeight: 320, quality: 0.82 });
        processedData.photoUrl = compressed;
        processedData.profilePhotoUrl = compressed;
        processedData.avatarUrl = compressed;
      } catch (e) {}
    }
    const updated = { ...user, ...processedData };
    setUser(updated);
    try {
      localStorage.removeItem('biz_user');
    } catch (e) {
      console.warn('Storage quota notice in updateProfile:', e);
    }
    if (data.brandName) {
      setSettings((prev) => {
        const next = { ...prev, brandName: data.brandName! };
        try {
          scopedSet('biz_settings', JSON.stringify(next));
        } catch (e) {}
        return next;
      });
    }
    // Persist profile fields to Supabase (photo has no column — local only).
    updateSupabaseUserProfile(user.id, {
      ownerName: data.ownerName,
      brandName: data.brandName,
      mobile: data.mobile,
      email: data.email,
      businessType: data.businessType,
    }).catch((err) => console.warn('Sync profile error:', err));
    updateSupabaseStoreSettings(user.id, {
      profile: {
        ...(data.country ? { country: data.country } : {}),
        ...(data.timeZone ? { timeZone: data.timeZone } : {}),
        ...(data.storeAddress !== undefined ? { storeAddress: data.storeAddress } : {}),
        ...(data.preferredLanguage ? { preferredLanguage: data.preferredLanguage } : {}),
        ...(processedData.photoUrl && processedData.photoUrl.length < 200000
          ? { photoUrl: processedData.photoUrl }
          : {}),
      },
    }).catch(() => {});
    logActivity('Updated Profile', 'প্রোফাইল আপডেট করা হয়েছে');
  };

  const updateUser = async (data: Partial<UserProfile>) => {
    if (!user) return;
    let processedData = { ...data };
    if (!isPlatformOwner) {
      delete processedData.subscriptionPlan;
      delete processedData.role;
      delete processedData.status;
      delete processedData.subscriptionStatus;
      delete processedData.ownedPlans;
      delete processedData.storeOwnerId;
    }
    if (data.photoUrl && data.photoUrl.startsWith('data:image') && data.photoUrl.length > 50000) {
      try {
        const compressed = await compressImage(data.photoUrl, { maxWidth: 320, maxHeight: 320, quality: 0.82 });
        processedData.photoUrl = compressed;
        processedData.profilePhotoUrl = compressed;
        processedData.avatarUrl = compressed;
      } catch (e) {}
    }
    const updated = { ...user, ...processedData };
    setUser(updated);
    try {
      localStorage.removeItem('biz_user');
    } catch (e) {
      console.warn('Storage quota notice in updateUser:', e);
    }
    if (data.brandName) {
      setSettings((prev) => {
        const next = { ...prev, brandName: data.brandName! };
        try {
          scopedSet('biz_settings', JSON.stringify(next));
        } catch (e) {}
        return next;
      });
    }
    // Persist profile fields to Supabase (photo has no column — local only).
    updateSupabaseUserProfile(user.id, {
      ownerName: data.ownerName,
      brandName: data.brandName,
      mobile: data.mobile,
      email: data.email,
      businessType: data.businessType,
    }).catch((err) => console.warn('Sync user error:', err));
    updateSupabaseStoreSettings(user.id, {
      profile: {
        ...(data.country ? { country: data.country } : {}),
        ...(data.timeZone ? { timeZone: data.timeZone } : {}),
        ...(data.storeAddress !== undefined ? { storeAddress: data.storeAddress } : {}),
        ...(data.preferredLanguage ? { preferredLanguage: data.preferredLanguage } : {}),
        ...(processedData.photoUrl && processedData.photoUrl.length < 200000
          ? { photoUrl: processedData.photoUrl }
          : {}),
      },
    }).catch(() => {});
  };

  const uploadProfilePhoto = async (photoInput: string | File | Blob): Promise<void> => {
    if (!user) return;
    try {
      const compressedPhoto = await compressImage(photoInput, {
        maxWidth: 320,
        maxHeight: 320,
        quality: 0.82,
        outputFormat: 'image/jpeg',
      });

      const updated = {
        ...user,
        photoUrl: compressedPhoto,
        profilePhotoUrl: compressedPhoto,
        avatarUrl: compressedPhoto,
      };
      setUser(updated);
      try {
        localStorage.removeItem('biz_user');
      } catch (e) {
        console.warn('Storage quota notice in uploadProfilePhoto:', e);
      }
      // Profile photo stays local-only (Supabase users table has no photo
      // column; the old Firestore write never ran).
      logActivity('Uploaded Profile Photo', 'প্রোফাইল ছবি পরিবর্তন করা হয়েছে');
    } catch (err) {
      console.error('Error in uploadProfilePhoto:', err);
      throw err;
    }
  };

  const removeProfilePhoto = async (): Promise<void> => {
    if (!user) return;
    const updated = {
      ...user,
      photoUrl: '',
      profilePhotoUrl: '',
      avatarUrl: '',
    };
    setUser(updated);
    try {
      localStorage.removeItem('biz_user');
    } catch (e) {
      console.warn('Storage quota notice in removeProfilePhoto:', e);
    }
    // Profile photo stays local-only (Supabase users table has no photo
    // column; the old Firestore write never ran).
    logActivity('Removed Profile Photo', 'প্রোফাইল ছবি মুছে ফেলা হয়েছে');
  };

  const updateSettings = (newSettings: Partial<BusinessSettings>) => {
    requirePermission('settings', 'changing store settings');
    let nextSettings: BusinessSettings | null = null;
    setSettings((prev) => {
      // Deep-merge payment/online settings so a branding save
      // cannot wipe payment fields and vice versa (audit 13).
      const next: BusinessSettings = {
        ...prev,
        ...newSettings,
        paymentSettings: newSettings.paymentSettings
          ? parseOwnerPaymentSettings({
              ...prev.paymentSettings,
              ...newSettings.paymentSettings,
              bangladesh: {
                ...prev.paymentSettings?.bangladesh,
                ...newSettings.paymentSettings.bangladesh,
                methods: {
                  ...prev.paymentSettings?.bangladesh?.methods,
                  ...newSettings.paymentSettings.bangladesh?.methods,
                },
              },
            })
          : prev.paymentSettings,
        onlineBusiness: newSettings.onlineBusiness
          ? { ...(prev.onlineBusiness || defaultOnlineBusinessSettings), ...newSettings.onlineBusiness }
          : prev.onlineBusiness,
      };
      nextSettings = next;
      scopedSet('biz_settings', JSON.stringify(next));
      return next;
    });

    const sid = isDemoMode ? undefined : getStoreId();
    if (sid && nextSettings) {
      // Settings/branding persist to users.store_settings so a
      // device change keeps them (audit 13).
      saveUserCloudCollection(sid, 'settings', { settings: nextSettings }).catch(() => {});
      if (newSettings.brandName && !user?.storeOwnerId) {
        updateSupabaseUserProfile(sid, { brandName: newSettings.brandName }).catch((err) =>
          console.warn('Sync settings error:', err)
        );
      }
    }
    if (newSettings.brandName) {
      setUser((prev) => (prev ? { ...prev, brandName: newSettings.brandName! } : prev));
    }
    logActivity('Settings Updated', 'সেটিংস সেভ করা হয়েছে');
  };

  // POS Cart management
  const addToCart = (product: Product) => {
    const todayStr = localDateString(new Date(), settings.timeZone || user?.timeZone);
    if (product.expiryDate && product.expiryDate <= todayStr) {
      alert('This product has expired and cannot be sold.');
      return;
    }
    if (product.currentStock <= 0) {
      alert(t('outOfStock'));
      return;
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.currentStock) {
          alert('Cannot add more than available stock!');
          return prev;
        }
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const updateCartQuantity = (productId: string, qty: number) => {
    if (qty <= 0) {
      removeFromCart(productId);
      return;
    }
    const todayStr = localDateString(new Date(), settings.timeZone || user?.timeZone);
    const targetItem = cart.find((i) => i.product.id === productId);
    if (targetItem && targetItem.product.expiryDate && targetItem.product.expiryDate <= todayStr) {
      alert('This product has expired and cannot be sold.');
      removeFromCart(productId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => {
        if (item.product.id === productId) {
          const maxStock = item.product.currentStock;
          const validQty = Math.min(qty, maxStock);
          return { ...item, quantity: validQty };
        }
        return item;
      })
    );
  };

  const clearCart = () => setCart([]);

  // Complete POS sale
  const checkoutPOS = async (saleData: {
    customerId?: string;
    customerName: string;
    customerPhone?: string;
    discount: number;
    tax: number;
    paymentMethod: 'Cash' | 'Card' | 'bKash/Mobile' | 'Due/Credit' | 'Split';
    cashReceived: number;
    note?: string;
  }, options?: { skipPosGate?: boolean }): Promise<Sale> => {
    requirePermission(options?.skipPosGate ? 'quickSale' : 'pos', 'making sales');
    assertPlanAllows('making sales');
    assertDailySalesLimit();

    // Subscription feature enforcement — skipped for Quick Sale,
    // which is free for all plans. POS Register stays Premium.
    const planLimits = effectivePlanLimits();
    if (!options?.skipPosGate && !isPlatformOwner && !planLimits.isPosAllowed) {
      const upgradeMsg =
        normalizePlan(user?.subscriptionPlan) === 'Pro'
          ? 'POS & Sell is a Premium feature. Please upgrade to Premium to use the POS register.'
          : 'POS & Sell is locked on Free Trial. Please upgrade to Pro or Premium to use POS.';
      alert(upgradeMsg);
      throw new Error(upgradeMsg);
    }

    if (!cart || cart.length === 0) {
      throw new Error('Cart is empty. Please add products to complete the sale.');
    }

    const todayStr = localDateString(new Date(), settings.timeZone || user?.timeZone);
    const expiredItem = cart.find(
      (item) => item.product.expiryDate && item.product.expiryDate <= todayStr
    );
    if (expiredItem) {
      alert(`Expired Product (${expiredItem.product.name}). Sale is not allowed.`);
      throw new Error('This product has expired and cannot be sold.');
    }
    const overStockItem = cart.find(
      (item) => (Number(item.quantity) || 0) > (Number(item.product.currentStock) || 0)
    );
    if (overStockItem) {
      const msg = `Not enough stock for ${overStockItem.product.name} (available ${overStockItem.product.currentStock}).`;
      alert(msg);
      throw new Error(msg);
    }

    // Line totals honour per-item custom price and discount
    // (audit 39): unit price = customPrice ?? sellingPrice,
    // minus per-unit discount, floored at 0.
    const lineUnitPrice = (item: CartItem) =>
      Math.max(
        0,
        (item.customPrice !== undefined && item.customPrice !== null
          ? Number(item.customPrice) || 0
          : Number(item.product.sellingPrice) || 0) -
          (Number(item.discount) || 0)
      );
    const subtotal = roundMoney(
      cart.reduce((acc, item) => acc + lineUnitPrice(item) * (Number(item.quantity) || 1), 0)
    );

    const taxPercent = Number(saleData.tax) || 0;
    const taxAmount = Math.round((subtotal * taxPercent) / 100);
    const discountAmount = roundMoney(Math.max(0, Number(saleData.discount) || 0));
    const grandTotal = roundMoney(Math.max(0, subtotal - discountAmount + taxAmount));

    let paidAmount = roundMoney(Number(saleData.cashReceived) || 0);
    if (saleData.paymentMethod !== 'Due/Credit') {
      paidAmount = roundMoney(
        Math.min(
          saleData.cashReceived !== undefined ? Number(saleData.cashReceived) || 0 : grandTotal,
          grandTotal
        )
      );
    }
    const dueAmount = roundMoney(Math.max(0, grandTotal - paidAmount));
    const changeAmount = roundMoney(Math.max(0, (Number(saleData.cashReceived) || 0) - grandTotal));

    const invoiceNo = generateDocumentNumber('ORD');
    const saleItems = cart.map((item) => {
      const quantity = Number(item.quantity) || 1;
      const unitPrice = lineUnitPrice(item);
      return {
        productId: item.product.id,
        productName: item.product.name || 'Item',
        sku: (item.product.sku || '').trim(),
        buyingPrice: Number(item.product.buyingPrice) || 0,
        sellingPrice: unitPrice,
        quantity,
        unit: item.product.unit || 'pcs',
        total: roundMoney(unitPrice * quantity),
        image: item.product.imageUrl || '',
        imageUrl: item.product.imageUrl || '',
      };
    });

    const newSale: Sale = {
      id: `sale-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      invoiceNo,
      customerId: saleData.customerId || '',
      customerName: saleData.customerName || 'Walk-in Customer',
      customerPhone: saleData.customerPhone || '',
      items: saleItems,
      subtotal,
      discount: discountAmount,
      tax: taxAmount,
      total: grandTotal,
      paidAmount,
      dueAmount,
      changeAmount,
      paymentMethod: saleData.paymentMethod,
      cashierName: user ? user.ownerName || user.fullName || 'Cashier' : 'Cashier',
      date: new Date().toISOString(),
      note: saleData.note || '',
      // Honest sync state (audit 21): PENDING until the queue
      // confirms the cloud write, FAILED if it cannot.
      syncStatus: isDemoMode ? 'SYNCED' : 'PENDING_SYNC',
    };

    const changedProducts: Product[] = [];
    const nextProducts = products.map((prod) => {
      const cartMatch = cart.find((c) => c.product.id === prod.id);
      if (!cartMatch) return prod;
      const newStock = Math.max(0, (Number(prod.currentStock) || 0) - (Number(cartMatch.quantity) || 1));
      let newStatus: Product['status'] = 'active';
      if (newStock === 0) newStatus = 'out_of_stock';
      else if (newStock <= (Number(prod.minStockAlert) || 5)) newStatus = 'low';
      const updated = { ...prod, currentStock: newStock, status: newStatus };
      changedProducts.push(updated);
      return updated;
    });

    let nextCustomers = customers;
    const changedCustomers: Customer[] = [];
    if (saleData.customerId) {
      nextCustomers = customers.map((c) => {
        if (c.id !== saleData.customerId) return c;
        const updated = {
          ...c,
          totalSpent: (Number(c.totalSpent) || 0) + grandTotal,
          dueAmount: (Number(c.dueAmount) || 0) + dueAmount,
          lifetimePurchasesCount: (Number(c.lifetimePurchasesCount) || 0) + 1,
          lastPurchaseDate: new Date().toISOString(),
        };
        changedCustomers.push(updated);
        return updated;
      });
    }

    const nextSales = [newSale, ...sales];
    setProducts(nextProducts);
    setCustomers(nextCustomers);
    setSales(nextSales);
    const uid = isDemoMode ? undefined : getStoreId();
    scopedSet('biz_products', JSON.stringify(nextProducts));
    scopedSet('biz_sales', JSON.stringify(nextSales));
    scopedSet('biz_customers', JSON.stringify(nextCustomers));
    if (uid) {
      offlineDb.setCollection(uid, 'sales', nextSales).catch(() => {});
      offlineDb.setCollection(uid, 'products', nextProducts).catch(() => {});
      offlineDb.setCollection(uid, 'customers', nextCustomers).catch(() => {});
    }

    clearCart();
    logActivity('Completed POS Sale', 'নতুন বিক্রয় ইনভয়েস সম্পন্ন', `${invoiceNo} - Total: ${formatCurrency(grandTotal)}`);

    if (uid) {
      setLastCheckoutSyncStatus('PENDING_SYNC');
      try {
        const opId = await syncQueueService.enqueue('CREATE_SALE', {
          sale: newSale,
          // Changed records only — never the whole array (audit 20).
          products: changedProducts,
          customers: changedCustomers,
        });
        newSale.opId = opId;
        // If already online the queue flushes immediately; the
        // onResult listener flips the sale to SYNCED/FAILED.
        syncQueueService.triggerSync().catch(() => {});
      } catch (err) {
        console.warn('[SyncQueue] Notice enqueuing sale:', err);
        setLastCheckoutSyncStatus('FAILED');
        setSales((prev) =>
          prev.map((sale) => (sale.id === newSale.id ? { ...sale, syncStatus: 'FAILED' } : sale))
        );
      }
    }

    return newSale;
  };

  // Sync categories and brands to localStorage
  useEffect(() => {
    scopedSet('biz_categories', JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    scopedSet('biz_brands', JSON.stringify(brands));
  }, [brands]);

  // Categories & Brands CRUD Methods
  const addCategory = async (name: string, description?: string): Promise<void> => {
    requirePermission('categories', 'managing categories');
    if (!name || !name.trim()) return;
    const trimmed = name.trim();
    const exists = categories.find((c) => c.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) return;
    const newCat: Category = {
      id: `cat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: trimmed,
      description: description || '',
      productCount: 0,
    };
    const next = [...categories, newCat];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'categories', { items: next });
    }
    setCategories(next);
  };

  const deleteCategory = async (id: string): Promise<void> => {
    requirePermission('categories', 'managing categories');
    const next = categories.filter((c) => c.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'categories', { items: next });
    }
    setCategories(next);
  };

  const addBrand = async (name: string, description?: string): Promise<void> => {
    requirePermission('categories', 'managing brands');
    if (!name || !name.trim()) return;
    const trimmed = name.trim();
    const exists = brands.find((b) => b.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) return;
    const newBrand: Brand = {
      id: `brand-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: trimmed,
      description: description || '',
    };
    const next = [...brands, newBrand];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'brands', { items: next });
    }
    setBrands(next);
  };

  const deleteBrand = async (id: string): Promise<void> => {
    requirePermission('categories', 'managing brands');
    const next = brands.filter((b) => b.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'brands', { items: next });
    }
    setBrands(next);
  };

  // Product CRUD
  const addProduct = async (data: Omit<Product, 'id' | 'createdAt' | 'status'>): Promise<Product> => {
    requirePermission('createProduct', 'adding products');
    assertPlanAllows('adding products');
    const planLimits = effectivePlanLimits();
    if (!isPlatformOwner && !isDemoMode && planLimits.maxProducts !== Number.POSITIVE_INFINITY) {
      if (products.length >= planLimits.maxProducts) {
        const msg = `Free Trial plan limit reached (Max ${planLimits.maxProducts} products). Please upgrade to Pro or Premium for unlimited product catalogue.`;
        alert(msg);
        throw new Error(msg);
      }
    }
    assertStockCapacity(totalStockUnits() + (Number(data.currentStock) || 0));

    // Auto add category & brand if new
    if (data.category) await addCategory(data.category);
    if (data.brand) await addBrand(data.brand);

    let status: Product['status'] = 'active';
    if (data.currentStock === 0) status = 'out_of_stock';
    else if (data.currentStock <= data.minStockAlert) status = 'low';

    const sku = (data.sku || '').trim() || generateUniqueSku(products);
    const barcode = (data.barcode || '').trim() || sku || generateUniqueBarcode(products);

    const newProd: Product = {
      ...data,
      sku,
      barcode,
      id: `prod-${Date.now()}`,
      status,
      createdAt: new Date().toISOString().split('T')[0],
    };
    const nextProducts = [newProd, ...products];

    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      console.log(`[CloudSync] Persisting product ${newProd.name} to Supabase...`);
      await saveUserCloudCollection(uid, 'products', { items: nextProducts });
      console.log(`[CloudSync] Product ${newProd.name} persisted.`);
    }

    setProducts(nextProducts);
    try {
      scopedSet('biz_products', JSON.stringify(nextProducts));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify(nextProducts));
    } catch (e) {}

    logActivity('Added New Product', 'নতুন পণ্য যোগ করা হয়েছে', data.name);
    return newProd;
  };

  const updateProduct = async (id: string, updatedFields: Partial<Product>): Promise<void> => {
    requirePermission('editProduct', 'editing products');
    const existingProduct = products.find((prod) => prod.id === id);
    if (existingProduct && updatedFields.currentStock !== undefined) {
      assertStockCapacity(
        totalStockUnits() -
          (Number(existingProduct.currentStock) || 0) +
          (Number(updatedFields.currentStock) || 0)
      );
    }
    const nextProducts = products.map((p) => {
      if (p.id === id) {
        const sku = (updatedFields.sku || p.sku || '').trim() || generateUniqueSku(products);
        const barcode = (updatedFields.barcode || p.barcode || '').trim() || sku;

        const merged = { ...p, ...updatedFields, sku, barcode };
        let status = merged.status;
        if (merged.currentStock === 0) status = 'out_of_stock';
        else if (merged.currentStock <= merged.minStockAlert) status = 'low';
        else status = 'active';

        return { ...merged, status };
      }
      return p;
    });

    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      console.log(`[CloudSync] Persisting updated product ${id} to Supabase...`);
      await saveUserCloudCollection(uid, 'products', { items: nextProducts });
      console.log(`[CloudSync] Product ${id} updated.`);
    }

    setProducts(nextProducts);
    try {
      scopedSet('biz_products', JSON.stringify(nextProducts));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify(nextProducts));
    } catch (e) {}

    logActivity('Updated Product', 'পণ্য এডিট করা হয়েছে', `ID: ${id}`);
  };

  const deleteProduct = async (id: string): Promise<void> => {
    requirePermission('deleteProduct', 'deleting products');
    const nextProducts = products.filter((p) => p.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      console.log(`[CloudSync] Persisting deleted product ${id} to Supabase...`);
      await saveUserCloudCollection(uid, 'products', { items: nextProducts });
      console.log(`[CloudSync] Product ${id} deleted.`);
    }

    setProducts(nextProducts);
    try {
      scopedSet('biz_products', JSON.stringify(nextProducts));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify(nextProducts));
    } catch (e) {}

    logActivity('Deleted Product', 'পণ্য মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  const clearAllProducts = async (): Promise<void> => {
    requirePermission('deleteProduct', 'deleting products');
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'products', { items: [] });
    }

    setProducts([]);
    setCart([]);
    try {
      scopedSet('biz_products', JSON.stringify([]));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify([]));
    } catch (e) {}

    logActivity('Cleared All Products', 'সকল টেস্ট প্রোডাক্ট মুছে ফেলা হয়েছে');
  };

  // Stock Adjustment
  const adjustStock = async (
    productId: string,
    quantityDelta: number,
    reason: string,
    type: 'addition' | 'reduction' | 'damage_writeoff' | 'audit_correction'
  ): Promise<void> => {
    requirePermission('stockAdjustment', 'adjusting stock');
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    assertStockCapacity(totalStockUnits() + Math.max(0, quantityDelta));

    const newStock = Math.max(0, prod.currentStock + quantityDelta);
    let newStatus: Product['status'] = 'active';
    if (newStock === 0) newStatus = 'out_of_stock';
    else if (newStock <= prod.minStockAlert) newStatus = 'low';

    const nextProducts = products.map((p) =>
      p.id === productId ? { ...p, currentStock: newStock, status: newStatus } : p
    );

    const newAdj: StockAdjustment = {
      id: `adj-${Date.now()}`,
      productId,
      productName: prod.name,
      type,
      quantity: quantityDelta,
      reason,
      date: new Date().toISOString().split('T')[0],
      adjustedBy: user ? user.ownerName : 'Admin',
    };
    const nextAdjustments = [newAdj, ...adjustments];

    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      console.log(`[CloudSync] Persisting stock adjustment for product ${productId} to Supabase...`);
      await saveUserCloudCollectionsBatch(uid, {
        products: { items: nextProducts },
        adjustments: { items: nextAdjustments },
      });
      console.log(`[CloudSync] Stock adjustment persisted.`);
    }

    setProducts(nextProducts);
    setAdjustments(nextAdjustments);
    try {
      scopedSet('biz_products', JSON.stringify(nextProducts));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify(nextProducts));
    } catch (e) {}

    logActivity('Stock Adjusted', 'স্টক পরিবর্তন করা হয়েছে', `${prod.name} (${quantityDelta > 0 ? '+' : ''}${quantityDelta})`);
  };

  // Customers & Suppliers
  const addCustomer = async (custData: Omit<Customer, 'id' | 'createdAt' | 'dueAmount' | 'totalSpent' | 'lifetimePurchasesCount'>): Promise<Customer> => {
    requirePermission('customers', 'managing customers');
    const newCust: Customer = {
      ...custData,
      id: `cust-${Date.now()}`,
      dueAmount: 0,
      totalSpent: 0,
      lifetimePurchasesCount: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };
    const nextCustomers = [newCust, ...customers];

    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'customers', { items: nextCustomers });
    }

    setCustomers(nextCustomers);
    try {
      scopedSet('biz_customers', JSON.stringify(nextCustomers));
      if (uid) localStorage.setItem(`biz_customers_${uid}`, JSON.stringify(nextCustomers));
    } catch (e) {}

    logActivity('Added Customer', 'নতুন গ্রাহক যোগ করা হয়েছে', custData.name);
    return newCust;
  };

  const updateCustomer = async (id: string, custData: Partial<Customer>): Promise<void> => {
    requirePermission('customers', 'managing customers');
    const nextCustomers = customers.map((c) => (c.id === id ? { ...c, ...custData } : c));
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'customers', { items: nextCustomers });
    }

    setCustomers(nextCustomers);
    try {
      scopedSet('biz_customers', JSON.stringify(nextCustomers));
      if (uid) localStorage.setItem(`biz_customers_${uid}`, JSON.stringify(nextCustomers));
    } catch (e) {}

    logActivity('Updated Customer', 'গ্রাহকের তথ্য আপডেট করা হয়েছে', `ID: ${id}`);
  };

  const deleteCustomer = async (id: string): Promise<void> => {
    requirePermission('customers', 'managing customers');
    const nextCustomers = customers.filter((c) => c.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'customers', { items: nextCustomers });
    }

    setCustomers(nextCustomers);
    try {
      scopedSet('biz_customers', JSON.stringify(nextCustomers));
      if (uid) localStorage.setItem(`biz_customers_${uid}`, JSON.stringify(nextCustomers));
    } catch (e) {}

    logActivity('Deleted Customer', 'গ্রাহক মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  const addSupplier = async (suppData: Omit<Supplier, 'id' | 'createdAt' | 'dueAmount' | 'totalPurchasesCount'>): Promise<Supplier> => {
    requirePermission('suppliers', 'managing suppliers');
    const newSupp: Supplier = {
      ...suppData,
      id: `supp-${Date.now()}`,
      dueAmount: 0,
      totalPurchasesCount: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };
    const nextSuppliers = [newSupp, ...suppliers];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'suppliers', { items: nextSuppliers });
    }

    setSuppliers(nextSuppliers);
    try {
      scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
      if (uid) localStorage.setItem(`biz_suppliers_${uid}`, JSON.stringify(nextSuppliers));
    } catch (e) {}

    logActivity('Added Supplier', 'নতুন সরবরাহকারী যোগ করা হয়েছে', suppData.name);
    return newSupp;
  };

  const updateSupplier = async (id: string, suppData: Partial<Supplier>): Promise<void> => {
    requirePermission('suppliers', 'managing suppliers');
    const nextSuppliers = suppliers.map((s) => (s.id === id ? { ...s, ...suppData } : s));
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'suppliers', { items: nextSuppliers });
    }

    setSuppliers(nextSuppliers);
    try {
      scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
      if (uid) localStorage.setItem(`biz_suppliers_${uid}`, JSON.stringify(nextSuppliers));
    } catch (e) {}

    logActivity('Updated Supplier', 'সরবরাহকারী তথ্য আপডেট করা হয়েছে', `ID: ${id}`);
  };

  const deleteSupplier = async (id: string): Promise<void> => {
    requirePermission('suppliers', 'managing suppliers');
    const nextSuppliers = suppliers.filter((s) => s.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'suppliers', { items: nextSuppliers });
    }

    setSuppliers(nextSuppliers);
    try {
      scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
      if (uid) localStorage.setItem(`biz_suppliers_${uid}`, JSON.stringify(nextSuppliers));
    } catch (e) {}

    logActivity('Deleted Supplier', 'সরবরাহকারী মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  const resetAllDataToZero = async (): Promise<void> => {
    setProducts([]);
    setCustomers([]);
    setSuppliers([]);
    setSales([]);
    setExpenses([]);
    setPurchases([]);
    setCart([]);
    setDueCollections([]);
    setInvestments([]);
    setCapitalWithdrawals([]);
    setAdjustments([]);
    setTeamMembers([]);
    setEmployees([]);
    setPayrollPayments([]);
    setSalaryAdjustments([]);
    setGeneratedProductCodes([]);
    setProductQRCounts({});
    scopedSet('biz_products', JSON.stringify([]));
    scopedSet('biz_customers', JSON.stringify([]));
    scopedSet('biz_suppliers', JSON.stringify([]));
    scopedSet('biz_sales', JSON.stringify([]));
    scopedSet('biz_expenses', JSON.stringify([]));
    scopedSet('biz_purchases', JSON.stringify([]));
    scopedSet('biz_investments', JSON.stringify([]));
    scopedSet('biz_capital_withdrawals', JSON.stringify([]));
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'products', { items: [] });
      await saveUserCloudCollection(uid, 'sales', { items: [] });
      await saveUserCloudCollection(uid, 'customers', { items: [] });
      await saveUserCloudCollection(uid, 'suppliers', { items: [] });
      await saveUserCloudCollection(uid, 'expenses', { items: [] });
      await saveUserCloudCollection(uid, 'purchases', { items: [] });
      await saveUserCloudCollection(uid, 'investments', { items: [] });
      await saveUserCloudCollection(uid, 'capitalWithdrawals', { items: [] });
      await saveUserCloudCollection(uid, 'adjustments', { items: [] });
      await saveUserCloudCollection(uid, 'dueCollections', { items: [] });
      await saveUserCloudCollection(uid, 'team', { items: [] });
      await saveUserCloudCollection(uid, 'payroll', { employees: [], payments: [], adjustments: [] });
      await saveUserCloudCollection(uid, 'qrTracking', { generatedCodes: [], productQRCounts: {} });
    }
    logActivity('Reset All Data', 'সকল ডাটা ০ তে রিসেট করা হয়েছে');
  };

  const loadSampleDemoData = async (): Promise<void> => {
    setProducts(initialProducts);
    setCustomers(initialCustomers);
    setSuppliers(initialSuppliers);
    setSales(initialSales);
    setExpenses(initialExpenses);
    setPurchases(initialPurchases);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'products', { items: initialProducts });
      await saveUserCloudCollection(uid, 'sales', { items: initialSales });
      await saveUserCloudCollection(uid, 'customers', { items: initialCustomers });
      await saveUserCloudCollection(uid, 'suppliers', { items: initialSuppliers });
      await saveUserCloudCollection(uid, 'expenses', { items: initialExpenses });
      await saveUserCloudCollection(uid, 'purchases', { items: initialPurchases });
    }
    logActivity('Loaded Demo Data', 'স্যাম্পল ডেমো ডাটা লোড করা হয়েছে');
  };

  // Expenses & Purchases
  const addExpense = async (expData: Omit<Expense, 'id'>): Promise<Expense> => {
    requirePermission('expenses', 'managing expenses');
    const newExp: Expense = {
      ...expData,
      id: `exp-${Date.now()}`,
    };
    const next = [newExp, ...expenses];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'expenses', { items: next });
    }

    setExpenses(next);
    try {
      scopedSet('biz_expenses', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_expenses_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Added Expense', 'নতুন খরচ এন্ট্রি করা হয়েছে', `${expData.title} (${formatCurrency(expData.amount)})`);
    return newExp;
  };

  const updateExpense = async (id: string, expData: Partial<Expense>): Promise<void> => {
    requirePermission('expenses', 'managing expenses');
    const next = expenses.map((e) => (e.id === id ? { ...e, ...expData } : e));
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'expenses', { items: next });
    }

    setExpenses(next);
    try {
      scopedSet('biz_expenses', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_expenses_${uid}`, JSON.stringify(next));
    } catch (e) {}

    const updated = next.find((e) => e.id === id);
    if (updated) {
      logActivity('Updated Expense', 'খরচ এন্ট্রি আপডেট করা হয়েছে', `${updated.title} (${formatCurrency(updated.amount)})`);
    }
  };

  const deleteExpense = async (id: string): Promise<void> => {
    requirePermission('expenses', 'managing expenses');
    const removed = expenses.find((e) => e.id === id);
    const next = expenses.filter((e) => e.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'expenses', { items: next });
    }

    setExpenses(next);
    try {
      scopedSet('biz_expenses', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_expenses_${uid}`, JSON.stringify(next));
    } catch (e) {}

    if (removed) {
      logActivity('Deleted Expense', 'খরচ এন্ট্রি মুছে ফেলা হয়েছে', `${removed.title} (${formatCurrency(removed.amount)})`);
    }
  };

  const addPurchase = async (pData: Omit<Purchase, 'id' | 'purchaseNo'>): Promise<Purchase> => {
    requirePermission('purchases', 'recording purchases');
    assertPlanAllows('recording purchases');
    assertStockCapacity(
      totalStockUnits() +
        pData.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
    );
    const purchaseNo = generateDocumentNumber('PUR');
    const newPurchase: Purchase = {
      ...pData,
      id: `pur-${Date.now()}`,
      purchaseNo,
    };

    // Auto increase stock for purchased items
    let nextProducts = [...products];
    pData.items.forEach((item) => {
      nextProducts = nextProducts.map((p) => {
        if (p.id === item.productId) {
          const newStock = p.currentStock + item.quantity;
          let status = p.status;
          if (newStock === 0) status = 'out_of_stock';
          else if (newStock <= p.minStockAlert) status = 'low';
          else status = 'active';

          return { ...p, currentStock: newStock, buyingPrice: item.buyingPrice, status };
        }
        return p;
      });
    });

    // Update supplier due
    let nextSuppliers = suppliers;
    if (pData.supplierId) {
      nextSuppliers = suppliers.map((s) => {
        if (s.id === pData.supplierId) {
          return {
            ...s,
            dueAmount: s.dueAmount + pData.dueAmount,
            totalPurchasesCount: s.totalPurchasesCount + 1,
          };
        }
        return s;
      });
    }

    const nextPurchases = [newPurchase, ...purchases];

    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      // Record-level writes only (audit 20): the purchase, the
      // changed products and the changed supplier.
      const changedProductIds = new Set(pData.items.map((item) => item.productId));
      await saveUserCloudRecords(uid, 'purchases', [newPurchase]);
      await saveUserCloudRecords(
        uid,
        'products',
        nextProducts.filter((prod) => changedProductIds.has(prod.id))
      );
      await saveUserCloudRecords(
        uid,
        'suppliers',
        nextSuppliers.filter((sup) => sup.id === pData.supplierId)
      );
    }

    setProducts(nextProducts);
    setSuppliers(nextSuppliers);
    setPurchases(nextPurchases);
    try {
      scopedSet('biz_products', JSON.stringify(nextProducts));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify(nextProducts));
      scopedSet('biz_purchases', JSON.stringify(nextPurchases));
      if (uid) localStorage.setItem(`biz_purchases_${uid}`, JSON.stringify(nextPurchases));
      scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
      if (uid) localStorage.setItem(`biz_suppliers_${uid}`, JSON.stringify(nextSuppliers));
    } catch (e) {}

    logActivity('Recorded Purchase', 'নতুন পারচেজ এন্ট্রি করা হয়েছে', `${purchaseNo} - Supplier: ${pData.supplierName}`);
    return newPurchase;
  };

  // Due Collection
  const collectDue = async (data: {
    type: 'customer' | 'supplier';
    entityId: string;
    amountPaid: number;
    paymentMethod: string;
    note?: string;
  }): Promise<DueCollection | undefined> => {
    requirePermission('customerDue', 'collecting due payments');
    const uid = isDemoMode ? undefined : getStoreId();
    if (data.type === 'customer') {
      const target = customers.find((c) => c.id === data.entityId);
      if (!target) return;

      const previousDue = target.dueAmount;
      const appliedAmount = Math.min(Math.max(0, data.amountPaid), Math.max(0, previousDue));
      const remainingDue = Math.max(0, previousDue - appliedAmount);

      const nextCustomers = customers.map((c) => (c.id === data.entityId ? { ...c, dueAmount: remainingDue } : c));

      const record: DueCollection = {
        id: `due-rec-${Date.now()}`,
        type: 'customer',
        entityId: data.entityId,
        entityName: target.name,
        amountPaid: appliedAmount,
        previousDue,
        remainingDue,
        date: new Date().toISOString(),
        paymentMethod: data.paymentMethod,
        note: data.note,
        collectedBy: user ? user.ownerName : 'Admin',
      };
      const nextDueCollections = [record, ...dueCollections];

      if (uid) {
        await saveUserCloudCollectionsBatch(uid, {
          customers: { items: nextCustomers },
          dueCollections: { items: nextDueCollections },
        });
      }

      setCustomers(nextCustomers);
      setDueCollections(nextDueCollections);
      try {
        scopedSet('biz_customers', JSON.stringify(nextCustomers));
        if (uid) localStorage.setItem(`biz_customers_${uid}`, JSON.stringify(nextCustomers));
      } catch (e) {}

      logActivity('Collected Customer Due', 'গ্রাহকের বকেয়া আদায় করা হয়েছে', `${target.name}: ${formatCurrency(data.amountPaid)}`);
      return record;
    } else {
      const target = suppliers.find((s) => s.id === data.entityId);
      if (!target) return;

      const previousDue = target.dueAmount;
      const appliedAmount = Math.min(Math.max(0, data.amountPaid), Math.max(0, previousDue));
      const remainingDue = Math.max(0, previousDue - appliedAmount);

      const nextSuppliers = suppliers.map((s) => (s.id === data.entityId ? { ...s, dueAmount: remainingDue } : s));

      const record: DueCollection = {
        id: `due-rec-${Date.now()}`,
        type: 'supplier',
        entityId: data.entityId,
        entityName: target.name,
        amountPaid: appliedAmount,
        previousDue,
        remainingDue,
        date: new Date().toISOString(),
        paymentMethod: data.paymentMethod,
        note: data.note,
        collectedBy: user ? user.ownerName : 'Admin',
      };
      const nextDueCollections = [record, ...dueCollections];

      if (uid) {
        await saveUserCloudCollectionsBatch(uid, {
          suppliers: { items: nextSuppliers },
          dueCollections: { items: nextDueCollections },
        });
      }

      setSuppliers(nextSuppliers);
      setDueCollections(nextDueCollections);
      try {
        scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
        if (uid) localStorage.setItem(`biz_suppliers_${uid}`, JSON.stringify(nextSuppliers));
      } catch (e) {}

      logActivity('Paid Supplier Due', 'সরবরাহকারীকে বকেয়া পরিশোধ', `${target.name}: ${formatCurrency(data.amountPaid)}`);
      return record;
    }
  };

  // Capital & Investment Management
  const addInvestment = async (invData: Omit<Investment, 'id' | 'createdAt' | 'updatedAt'>): Promise<Investment> => {
    requirePermission('capitalInvestment', 'capital changes');
    const newInv: Investment = {
      ...invData,
      id: `inv-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const next = [newInv, ...investments];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'investments', { items: next });
    }

    setInvestments(next);
    try {
      scopedSet('biz_investments', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_investments_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Added Investment', 'নতুন বিনিয়োগ যোগ করা হয়েছে', `${invData.investorName}: ${formatCurrency(invData.amount)}`);
    return newInv;
  };

  const updateInvestment = async (id: string, invData: Partial<Investment>): Promise<void> => {
    requirePermission('capitalInvestment', 'capital changes');
    const next = investments.map((item) =>
      item.id === id ? { ...item, ...invData, updatedAt: new Date().toISOString() } : item
    );
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'investments', { items: next });
    }

    setInvestments(next);
    try {
      scopedSet('biz_investments', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_investments_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Updated Investment', 'বিনিয়োগ তথ্য আপডেট করা হয়েছে', `ID: ${id}`);
  };

  const deleteInvestment = async (id: string): Promise<void> => {
    requirePermission('capitalInvestment', 'capital changes');
    const next = investments.filter((item) => item.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'investments', { items: next });
    }

    setInvestments(next);
    try {
      scopedSet('biz_investments', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_investments_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Deleted Investment', 'বিনিয়োগ রেকর্ড মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  const addCapitalWithdrawal = async (
    wData: Omit<CapitalWithdrawal, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<CapitalWithdrawal> => {
    requirePermission('capitalInvestment', 'capital changes');
    const newWithdrawal: CapitalWithdrawal = {
      ...wData,
      id: `cap-wth-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const next = [newWithdrawal, ...capitalWithdrawals];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'capitalWithdrawals', { items: next });
    }

    setCapitalWithdrawals(next);
    try {
      scopedSet('biz_capital_withdrawals', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_capital_withdrawals_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Withdrew Capital', 'মূলধন উত্তোলন রেকর্ড করা হয়েছে', `${formatCurrency(wData.amount)} - ${wData.reason}`);
    return newWithdrawal;
  };

  const updateCapitalWithdrawal = async (id: string, wData: Partial<CapitalWithdrawal>): Promise<void> => {
    requirePermission('capitalInvestment', 'capital changes');
    const next = capitalWithdrawals.map((item) =>
      item.id === id ? { ...item, ...wData, updatedAt: new Date().toISOString() } : item
    );
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'capitalWithdrawals', { items: next });
    }

    setCapitalWithdrawals(next);
    try {
      scopedSet('biz_capital_withdrawals', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_capital_withdrawals_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Updated Capital Withdrawal', 'মূলধন উত্তোলন তথ্য আপডেট করা হয়েছে', `ID: ${id}`);
  };

  const deleteCapitalWithdrawal = async (id: string): Promise<void> => {
    requirePermission('capitalInvestment', 'capital changes');
    const next = capitalWithdrawals.filter((item) => item.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await saveUserCloudCollection(uid, 'capitalWithdrawals', { items: next });
    }

    setCapitalWithdrawals(next);
    try {
      scopedSet('biz_capital_withdrawals', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_capital_withdrawals_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Deleted Capital Withdrawal', 'মূলধন উত্তোলন রেকর্ড মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  // Notifications
  const markNotificationRead = (id: string) => {
    const uid = isDemoMode ? undefined : getStoreId();
    const nextReadMap: Record<string, boolean> = { ...readNotificationIds, [id]: true };
    const updatedManual = manualNotifications.map((n) => (n.id === id ? { ...n, read: true } : n));

    // 1. Immediately update React state for instant UI update & unread count badge reset
    setReadNotificationIds(nextReadMap);
    setManualNotifications(updatedManual);

    // 2. Persist to localStorage for current user
    const storageKey = 'biz_read_notifs_' + (user?.id || 'default');
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextReadMap));
      scopedSet('biz_manual_notifications', JSON.stringify(updatedManual));
    } catch (e) {}

    // 3. Persist to cloud (Supabase via saveUserCloudCollection; the old
    // Firestore users-doc write was removed 2026-11-28 with the Firebase
    // cleanup — it never ran, no Firebase Auth session exists).
    if (uid) {
      saveUserCloudCollection(uid, 'notifications', {
        manual: updatedManual,
        readMap: nextReadMap,
      }).catch((err) => {
        console.warn('[Notification] Cloud sync save notice:', err);
      });
      markNotificationReadInCloud(uid, id).catch(() => {});
    }
  };

  const markAllNotificationsRead = () => {
    const uid = isDemoMode ? undefined : getStoreId();
    const nextReadMap: Record<string, boolean> = { ...readNotificationIds };

    // Mark every active notification as read in the map
    notifications.forEach((n) => {
      nextReadMap[n.id] = true;
    });
    manualNotifications.forEach((n) => {
      nextReadMap[n.id] = true;
    });

    const updatedManual = manualNotifications.map((n) => ({ ...n, read: true }));

    // 1. Immediately update state for instant 0 badge count & instant read styling
    setReadNotificationIds(nextReadMap);
    setManualNotifications(updatedManual);

    // 2. Persist to localStorage for current user
    const storageKey = 'biz_read_notifs_' + (user?.id || 'default');
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextReadMap));
      scopedSet('biz_manual_notifications', JSON.stringify(updatedManual));
    } catch (e) {}

    // 3. Cloud persistence via saveUserCloudCollection (Supabase; the old
    // Firestore users-doc write was removed 2026-11-28 — it never ran).
    if (uid) {
      saveUserCloudCollection(uid, 'notifications', {
        manual: updatedManual,
        readMap: nextReadMap,
      }).then(() => {
        console.log('[Notification] Successfully marked all notifications as read in cloud.');
      }).catch((err) => {
        console.warn('[Notification] Cloud sync save notice:', err);
      });
    }
  };

  // Backup & Export
  const exportDataJSON = () => {
    const backupObj = {
      exportDate: new Date().toISOString(),
      user,
      settings,
      products,
      categories,
      brands,
      customers,
      suppliers,
      expenses,
      sales,
      purchases,
      dueCollections,
      investments,
      capitalWithdrawals,
    };
    return JSON.stringify(backupObj, null, 2);
  };

  const importDataJSON = (jsonStr: string): boolean => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.products && Array.isArray(parsed.products)) setProducts(parsed.products);
      if (parsed.customers && Array.isArray(parsed.customers)) setCustomers(parsed.customers);
      if (parsed.suppliers && Array.isArray(parsed.suppliers)) setSuppliers(parsed.suppliers);
      if (parsed.expenses && Array.isArray(parsed.expenses)) setExpenses(parsed.expenses);
      if (parsed.sales && Array.isArray(parsed.sales)) setSales(parsed.sales);
      if (parsed.purchases && Array.isArray(parsed.purchases)) setPurchases(parsed.purchases);
      if (parsed.investments && Array.isArray(parsed.investments)) setInvestments(parsed.investments);
      if (parsed.capitalWithdrawals && Array.isArray(parsed.capitalWithdrawals)) setCapitalWithdrawals(parsed.capitalWithdrawals);
      logActivity('Imported Database Backup', 'ডাটাবেজ ব্যাকআপ ইমপোর্ট করা হয়েছে');
      return true;
    } catch (e) {
      console.error(e);
      return false;
    }
  };

  const saveDevices = async (updated: EmployeeDevice[]) => {
    setDevices(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(updated));
      await saveUserCloudCollection(uid, 'devices', { items: updated });
    }
  };

  const currentDeviceId = getOrCreateDeviceId();
  const currentDevice = devices.find((d) => d.deviceId === currentDeviceId) || null;

  const isCurrentDeviceAuthorized =
    !user ||
    user?.role === 'Owner' ||
    user?.role === 'owner' ||
    user?.role === 'Manager' ||
    user?.role === 'manager' ||
    user?.role === 'Admin' ||
    user?.role === 'admin' ||
    user?.subscriptionPlan === 'Lifetime' ||
    (currentDevice ? currentDevice.status === 'Approved' : false);

  const requestDeviceAuthorization = async (params?: { deviceName?: string; notes?: string }): Promise<EmployeeDevice> => {
    const devInfo = getCurrentDeviceInfo();
    const customName = params?.deviceName || devInfo.deviceName;
    if (params?.deviceName) {
      setLocalDeviceName(params.deviceName);
    }
    const existingIndex = devices.findIndex((d) => d.deviceId === devInfo.deviceId);
    const isOwner = user?.role === 'Owner' || user?.role === 'owner';
    const newDevice: EmployeeDevice = {
      id: existingIndex >= 0 ? devices[existingIndex].id : `dev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      deviceId: devInfo.deviceId,
      deviceName: customName,
      employeeId: user?.id || 'unknown',
      employeeName: user?.ownerName || user?.fullName || user?.email || 'Employee',
      employeeEmail: user?.email || '',
      employeeRole: user?.role || 'Staff',
      deviceType: devInfo.deviceType,
      browser: devInfo.browser,
      os: devInfo.os,
      screenResolution: devInfo.screenResolution,
      status: isOwner ? 'Approved' : 'Pending',
      requestedAt: existingIndex >= 0 ? devices[existingIndex].requestedAt : new Date().toISOString(),
      approvedAt: isOwner ? new Date().toISOString() : (existingIndex >= 0 ? devices[existingIndex].approvedAt : undefined),
      approvedBy: isOwner ? (user?.ownerName || 'Owner') : undefined,
      lastActiveAt: new Date().toISOString(),
      notes: params?.notes || (existingIndex >= 0 ? devices[existingIndex].notes : ''),
    };

    const nextDevices = existingIndex >= 0
      ? devices.map((d, i) => i === existingIndex ? newDevice : d)
      : [newDevice, ...devices];

    setDevices(nextDevices);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(nextDevices));
      await saveUserCloudCollection(uid, 'devices', { items: nextDevices });
    }
    return newDevice;
  };

  const approveDevice = async (deviceIdToApprove: string): Promise<void> => {
    const approver = user?.ownerName || user?.fullName || user?.email || 'Owner';
    const nextDevices = devices.map((d) =>
      d.deviceId === deviceIdToApprove || d.id === deviceIdToApprove
        ? {
            ...d,
            status: 'Approved' as const,
            approvedAt: new Date().toISOString(),
            approvedBy: approver,
            rejectionReason: undefined,
          }
        : d
    );
    setDevices(nextDevices);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(nextDevices));
      await saveUserCloudCollection(uid, 'devices', { items: nextDevices });
    }
    logActivity('Approved Device Access', 'ডিভাইস অ্যাক্সেস অনুমোদন করা হয়েছে', deviceIdToApprove);
  };

  const revokeDevice = async (deviceIdToRevoke: string, reason?: string): Promise<void> => {
    const nextDevices = devices.map((d) =>
      d.deviceId === deviceIdToRevoke || d.id === deviceIdToRevoke
        ? {
            ...d,
            status: 'Revoked' as const,
            rejectionReason: reason || 'Access revoked by store owner',
          }
        : d
    );
    setDevices(nextDevices);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(nextDevices));
      await saveUserCloudCollection(uid, 'devices', { items: nextDevices });
    }
    logActivity('Revoked Device Access', 'ডিভাইস অ্যাক্সেস বাতিল করা হয়েছে', deviceIdToRevoke);
  };

  const deleteDevice = async (deviceIdToDelete: string): Promise<void> => {
    const nextDevices = devices.filter((d) => d.deviceId !== deviceIdToDelete && d.id !== deviceIdToDelete);
    setDevices(nextDevices);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(nextDevices));
      await saveUserCloudCollection(uid, 'devices', { items: nextDevices });
    }
    logActivity('Deleted Device Record', 'ডিভাইস রেকর্ড মুছে ফেলা হয়েছে', deviceIdToDelete);
  };

  const renameDevice = async (deviceIdToRename: string, newName: string): Promise<void> => {
    const nextDevices = devices.map((d) =>
      d.deviceId === deviceIdToRename || d.id === deviceIdToRename
        ? { ...d, deviceName: newName.trim() }
        : d
    );
    setDevices(nextDevices);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(nextDevices));
      await saveUserCloudCollection(uid, 'devices', { items: nextDevices });
    }
    if (deviceIdToRename === currentDeviceId) {
      setLocalDeviceName(newName.trim());
    }
  };

  // Calculations for Metrics — store-local calendar day (audit 32)
  const metricsTimeZone = settings.timeZone || user?.timeZone;
  const todayStr = localDateString(new Date(), metricsTimeZone);
  const inToday = (value: string) => dateKeyInTimeZone(value, metricsTimeZone) === todayStr;
  const inCurrentMonth = (value: string) =>
    dateKeyInTimeZone(value, metricsTimeZone).startsWith(todayStr.substring(0, 7));

  const todaySalesArr = sales.filter((s) => inToday(s.date));
  const todaySales = todaySalesArr.reduce((acc, s) => acc + s.total, 0);

  // ONLY new due created today from today's sales (previous dues and paid dues excluded)
  const todayDue = todaySalesArr.reduce((acc, s) => acc + (Number(s.dueAmount) || 0), 0);

  const todayPurchasesArr = purchases.filter((p) => inToday(p.date));
  const todayDueSuppliers = todayPurchasesArr.reduce((acc, p) => acc + (Number(p.dueAmount) || 0), 0);

  const todayBuyingCost = todaySalesArr.reduce((acc, s) => {
    const itemsBuyingTotal = s.items.reduce((sum, item) => sum + item.buyingPrice * item.quantity, 0);
    return acc + itemsBuyingTotal;
  }, 0);

  const todayGrossProfit = todaySales - todayBuyingCost;

  const todayExpense = expenses
    .filter((e) => inToday(e.date))
    .reduce((acc, e) => acc + e.amount, 0);

  const todayNetResult = todayGrossProfit - todayExpense;
  const todayProfit = todayNetResult > 0 ? todayNetResult : 0;
  const todayLoss = todayNetResult < 0 ? Math.abs(todayNetResult) : 0;

  const totalStockQty = products.reduce((acc, p) => acc + p.currentStock, 0);
  const totalInventoryCostValue = products.reduce((acc, p) => acc + p.buyingPrice * p.currentStock, 0);
  const totalInventorySellingValue = products.reduce((acc, p) => acc + p.sellingPrice * p.currentStock, 0);

  const totalDueCustomers = customers.reduce((acc, c) => acc + c.dueAmount, 0);
  const totalDueSuppliers = suppliers.reduce((acc, s) => acc + s.dueAmount, 0);

  const monthSalesArr = sales.filter((s) => inCurrentMonth(s.date));
  const monthlySales = monthSalesArr.reduce((acc, s) => acc + s.total, 0);
  const monthlyExpense = expenses
    .filter((e) => inCurrentMonth(e.date))
    .reduce((acc, e) => acc + e.amount, 0);

  const monthBuyingCost = monthSalesArr.reduce((acc, s) => {
    return acc + s.items.reduce((sum, i) => sum + i.buyingPrice * i.quantity, 0);
  }, 0);

  const monthGrossProfit = monthlySales - monthBuyingCost;
  const monthNetResult = monthGrossProfit - monthlyExpense;
  const monthlyProfit = monthNetResult > 0 ? monthNetResult : 0;
  const monthlyLoss = monthNetResult < 0 ? Math.abs(monthNetResult) : 0;

  const totalRevenueAllTime = sales.reduce((acc, s) => acc + s.total, 0);
  const totalExpenseAllTime = expenses.reduce((acc, e) => acc + e.amount, 0);
  const totalBalance = Math.max(0, totalRevenueAllTime - totalExpenseAllTime);

  const lowStockCount = products.filter((p) => p.currentStock <= p.minStockAlert).length;

  const expiredCount = products.filter((p) => {
    if (!p.expiryDate) return false;
    return p.expiryDate <= todayStr;
  }).length;

  // Capital & Investment calculations (kept strictly isolated from sales, expenses, and profit/loss)
  const totalInvestedCapital = investments.reduce((acc, inv) => acc + (Number(inv.amount) || 0), 0);
  const totalWithdrawnCapital = capitalWithdrawals.reduce((acc, w) => acc + (Number(w.amount) || 0), 0);
  const currentCapital = totalInvestedCapital - totalWithdrawnCapital;
  const investmentCount = investments.length;
  const withdrawalCount = capitalWithdrawals.length;

  // Update Dashboard Customization Preferences
  const updateDashboardPreferences = async (newPrefs: Partial<DashboardPreferences>) => {
    const updated: DashboardPreferences = {
      ...dashboardPreferences,
      ...newPrefs,
    };
    setDashboardPreferences(updated);
    scopedSet('biz_dashboard_preferences', JSON.stringify(updated));
    const sid = isDemoMode ? undefined : getStoreId();
    if (sid) {
      setUser((prev) => (prev ? { ...prev, dashboardPreferences: updated } : prev));
      updateSupabaseStoreSettings(sid, { dashboardPreferences: updated }).catch(() => {});
    }
  };

  // ==========================================
  // ONLINE BUSINESS MODE HANDLERS & LOGIC
  // ==========================================
  const onlineSettings = settings.onlineBusiness || defaultOnlineBusinessSettings;
  const isOnlineBusinessActive = Boolean(
    onlineSettings.enabled && isOnlineBusinessEligible(user).eligible
  );

  const toggleOnlineBusinessMode = async (
    enabled: boolean
  ): Promise<{ success: boolean; error?: string; reason?: 'free' | 'expired' | 'unauthorized' }> => {
    if (enabled) {
      const eligibility = isOnlineBusinessEligible(user);
      if (!eligibility.eligible) {
        return {
          success: false,
          reason: eligibility.reason,
          error:
            eligibility.reason === 'free'
              ? 'Online Business Mode requires a Pro or Premium subscription plan.'
              : 'Your active subscription does not permit Online Business Mode.',
        };
      }
    }

    const updatedOnlineSettings: OnlineBusinessSettings = {
      ...onlineSettings,
      enabled,
    };

    const updatedSettings = {
      ...settings,
      onlineBusiness: updatedOnlineSettings,
    };

    setSettings(updatedSettings);
    scopedSet('biz_settings', JSON.stringify(updatedSettings));

    const currentUserId = isDemoMode ? undefined : getStoreId();
    if (currentUserId) {
      localStorage.setItem(`biz_settings_${currentUserId}`, JSON.stringify(updatedSettings));
      try {
        await saveUserCloudCollection(currentUserId, 'onlineSettings', updatedOnlineSettings);
      } catch (err) {
        console.warn('Could not push onlineSettings to cloud immediately, queuing offline sync:', err);
      }

      await syncQueueService.enqueue('UPDATE_ONLINE_SETTINGS', updatedOnlineSettings);
    }

    return { success: true };
  };

  const updateOnlineSettings = async (newSettings: Partial<OnlineBusinessSettings>) => {
    const updatedOnlineSettings: OnlineBusinessSettings = {
      ...onlineSettings,
      ...newSettings,
    };

    const updatedSettings = {
      ...settings,
      onlineBusiness: updatedOnlineSettings,
    };

    setSettings(updatedSettings);
    scopedSet('biz_settings', JSON.stringify(updatedSettings));

    const currentUserId = isDemoMode ? undefined : getStoreId();
    if (currentUserId) {
      localStorage.setItem(`biz_settings_${currentUserId}`, JSON.stringify(updatedSettings));
      try {
        await saveUserCloudCollection(currentUserId, 'onlineSettings', updatedOnlineSettings);
      } catch (err) {
        console.warn('Cloud sync offline queue used for onlineSettings');
      }

      await syncQueueService.enqueue('UPDATE_ONLINE_SETTINGS', updatedOnlineSettings);
    }
  };

  const createOnlineCustomer = async (
    customerData: Partial<OnlineCustomer>
  ): Promise<OnlineCustomer> => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const newCustomer: OnlineCustomer = {
      id: `cust_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      name: customerData.name || 'Unnamed Customer',
      phone: customerData.phone || '',
      email: customerData.email,
      address: customerData.address || '',
      city: customerData.city || 'Inside City',
      totalOrders: customerData.totalOrders || 0,
      totalSpent: customerData.totalSpent || 0,
      lastOrderDate: customerData.lastOrderDate,
      createdAt: new Date().toISOString(),
    };

    const updated = [newCustomer, ...onlineCustomers];
    setOnlineCustomers(updated);
    localStorage.setItem(`biz_online_customers_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'onlineCustomers', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'onlineCustomers', { items: updated });
      } catch (e) {}

      await syncQueueService.enqueue('CREATE_ONLINE_CUSTOMER', newCustomer);
    }

    return newCustomer;
  };

  const updateOnlineCustomer = async (
    customerId: string,
    updates: Partial<OnlineCustomer>
  ) => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const updated = onlineCustomers.map((c) =>
      c.id === customerId ? { ...c, ...updates } : c
    );
    setOnlineCustomers(updated);
    localStorage.setItem(`biz_online_customers_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'onlineCustomers', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'onlineCustomers', { items: updated });
      } catch (e) {}
    }
  };

  const createOnlineOrder = async (
    orderData: Partial<OnlineOrder>
  ): Promise<OnlineOrder> => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const orderNumber = generateDocumentNumber('ONL');

    // Normalize and compute items list with valid numbers
    const items: OnlineOrderItem[] = (orderData.items || []).map((item) => {
      const buyingPrice = Number(item.buyingPrice) || 0;
      const sellingPrice = Number(item.sellingPrice) || 0;
      const quantity = Math.max(1, Number(item.quantity) || 1);
      const total = Number(item.total) > 0 ? Number(item.total) : sellingPrice * quantity;
      return {
        ...item,
        buyingPrice,
        sellingPrice,
        quantity,
        total,
      };
    });

    const itemsSum = items.reduce((sum, item) => sum + item.total, 0);
    const subtotal = orderData.subtotal !== undefined && Number(orderData.subtotal) > 0
      ? Number(orderData.subtotal)
      : itemsSum;

    const deliveryCharge = Number(orderData.deliveryCharge) || 0;
    const deliveryPayer = orderData.deliveryPayer || 'Customer';
    const discount = Number(orderData.discount) || 0;

    // Strict Calculation:
    // When delivery is paid by Customer: Grand Total = Subtotal + Delivery Charge - Discount
    // When delivery is paid by Owner: Grand Total = Subtotal - Discount
    const calculatedGrandTotal = deliveryPayer === 'Customer'
      ? Math.max(0, subtotal + deliveryCharge - discount)
      : Math.max(0, subtotal - discount);

    const grandTotal = calculatedGrandTotal;
    const ownerDeliveryExpense = deliveryPayer === 'Owner' ? deliveryCharge : 0;
    const codAmount = orderData.paymentMethod === 'COD' || !orderData.paymentMethod ? grandTotal : 0;
    const courierCost = orderData.courierCost !== undefined
      ? Number(orderData.courierCost)
      : (deliveryPayer === 'Owner' ? deliveryCharge : (orderData.deliveryCity === 'Outside City' ? 150 : 80));

    const newOrder: OnlineOrder = {
      id: `ord_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      orderNo: orderData.orderNo || orderNumber,
      userId: currentUserId,
      customerId: orderData.customerId,
      customerName: orderData.customerName || 'Customer',
      customerPhone: orderData.customerPhone || '',
      customerEmail: orderData.customerEmail,
      deliveryAddress: orderData.deliveryAddress || '',
      deliveryCity: orderData.deliveryCity || 'Inside City',
      items,
      subtotal,
      deliveryCharge,
      deliveryPayer,
      courierCost,
      discount,
      grandTotal,
      ownerDeliveryExpense,
      paymentMethod: orderData.paymentMethod || 'COD',
      paymentStatus: orderData.paymentStatus || 'Pending',
      status: orderData.status || 'Pending',
      courierName: orderData.courierName,
      trackingNumber: orderData.trackingNumber,
      notes: orderData.notes,
      codAmount: orderData.codAmount !== undefined ? Number(orderData.codAmount) : codAmount,
      codCollected: orderData.codCollected || false,
      codCollectedAmount: orderData.codCollectedAmount,
      codCollectedAt: orderData.codCollectedAt,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 1. Update product inventory stocks for each item sold
    if (newOrder.items && newOrder.items.length > 0) {
      // Deduct from online products catalog
      const updatedOnlineProducts = onlineProducts.map((prod) => {
        const itemSold = newOrder.items.find((it) => it.productId === prod.id);
        if (itemSold) {
          const newStock = Math.max(0, (prod.stock || 0) - itemSold.quantity);
          return { ...prod, stock: newStock };
        }
        return prod;
      });
      setOnlineProducts(updatedOnlineProducts);
      localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updatedOnlineProducts));
      if (currentUserId !== 'default') {
        saveUserCloudCollection(currentUserId, 'onlineProducts', { items: updatedOnlineProducts }).catch(() => {});
      }

      // Deduct from offline POS products if matching ID exists
      const updatedProducts = (products || []).map((prod) => {
        const itemSold = newOrder.items.find((it) => it.productId === prod.id);
        if (itemSold) {
          const curStock = prod.currentStock !== undefined ? (Number(prod.currentStock) || 0) : (Number((prod as any).stock) || 0);
          const newQty = Math.max(0, curStock - itemSold.quantity);
          return { ...prod, currentStock: newQty };
        }
        return prod;
      });
      setProducts(updatedProducts);
      localStorage.setItem(`biz_products_${currentUserId}`, JSON.stringify(updatedProducts));
      if (currentUserId !== 'default') {
        saveUserCloudCollection(currentUserId, 'products', { items: updatedProducts }).catch(() => {});
      }
    }

    // 2. Auto catalog customer in onlineCustomers if not present or update stats
    const existingCustomer = orderData.customerId
      ? (onlineCustomers || []).find((c) => c.id === orderData.customerId)
      : (onlineCustomers || []).find((c) => c.phone === newOrder.customerPhone);

    if (existingCustomer) {
      newOrder.customerId = existingCustomer.id;
      await updateOnlineCustomer(existingCustomer.id, {
        totalOrders: (Number(existingCustomer.totalOrders) || 0) + 1,
        totalSpent: (Number(existingCustomer.totalSpent) || 0) + newOrder.grandTotal,
        lastOrderDate: new Date().toISOString(),
        address: newOrder.deliveryAddress || existingCustomer.address,
        city: newOrder.deliveryCity || existingCustomer.city,
      });
    } else if (newOrder.customerName && newOrder.customerPhone) {
      const createdCust = await createOnlineCustomer({
        name: newOrder.customerName,
        phone: newOrder.customerPhone,
        email: newOrder.customerEmail,
        address: newOrder.deliveryAddress,
        city: newOrder.deliveryCity,
        totalOrders: 1,
        totalSpent: newOrder.grandTotal,
        lastOrderDate: new Date().toISOString(),
      });
      newOrder.customerId = createdCust.id;
    }

    // 3. Save Order in state, IndexedDB, and Cloud Sync
    const updatedOrders = [newOrder, ...(onlineOrders || [])];
    setOnlineOrders(updatedOrders);
    localStorage.setItem(`biz_online_orders_${currentUserId}`, JSON.stringify(updatedOrders));

    try {
      await offlineDb.setCollection(currentUserId, 'onlineOrders', updatedOrders);
    } catch (e) {
      console.warn('[OfflineDB] Could not cache onlineOrders:', e);
    }

    if (currentUserId !== 'default') {
      const saved = await saveUserCloudCollection(currentUserId, 'onlineOrders', {
        items: updatedOrders,
      }).catch(() => false);
      if (!saved) {
        throw new Error('Failed to save order to the cloud database. Please check your connection and try again.');
      }

      await syncQueueService.enqueue('CREATE_ONLINE_ORDER', newOrder);
    }

    return newOrder;
  };

  const updateOnlineOrder = async (
    orderId: string,
    updates: Partial<OnlineOrder>
  ) => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const updated = onlineOrders.map((o) =>
      o.id === orderId ? { ...o, ...updates, updatedAt: new Date().toISOString() } : o
    );
    setOnlineOrders(updated);
    localStorage.setItem(`biz_online_orders_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'onlineOrders', updated);
    } catch (e) {}

    const targetOrder = updated.find((o) => o.id === orderId);
    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'onlineOrders', { items: updated });
      } catch (e) {}

      if (targetOrder) {
        await syncQueueService.enqueue('UPDATE_ONLINE_ORDER', targetOrder);
      }
    }
  };

  const updateOnlineOrderStatus = async (
    orderId: string,
    status: OnlineOrderStatus,
    optionsOrReason?: string | {
      reason?: string;
      cancellationReason?: string;
      courierCost?: number;
      cancellationCost?: number;
      totalLoss?: number;
      cancelledBy?: string;
      cancellationStage?: string;
      returnReason?: string;
      returnedBy?: string;
      returnCourierCost?: number;
      totalReturnLoss?: number;
      notes?: string;
    }
  ) => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const existing = onlineOrders.find((o) => o.id === orderId);
    if (!existing) return;

    const previousStatus = existing.status;
    const isAlreadyCancelledOrReturned = previousStatus === 'Cancelled' || previousStatus === 'Returned';

    const opts = typeof optionsOrReason === 'string'
      ? { reason: optionsOrReason, notes: optionsOrReason }
      : (optionsOrReason || {});

    const updates: Partial<OnlineOrder> = {
      status,
      updatedAt: new Date().toISOString(),
    };

    if (status === 'Confirmed') {
      updates.confirmedAt = existing.confirmedAt || new Date().toISOString();
    } else if (status === 'Processing') {
      updates.packagedAt = existing.packagedAt || new Date().toISOString();
    } else if (status === 'Shipped') {
      updates.shippedAt = existing.shippedAt || new Date().toISOString();
    } else if (status === 'Delivered') {
      updates.deliveredAt = new Date().toISOString();
      if (existing.paymentMethod !== 'COD') {
        updates.paymentStatus = 'Paid';
      }
    } else if (status === 'Cancelled') {
      updates.cancelledAt = new Date().toISOString();
      updates.cancellationReason = opts.cancellationReason || opts.reason || existing.cancellationReason || 'Order Cancelled';
      updates.cancelledBy = opts.cancelledBy || user?.ownerName || user?.name || user?.email || 'Admin';
      updates.cancellationStage = opts.cancellationStage || previousStatus;
      updates.paymentStatus = 'Cancelled';

      // Determine courier and cancellation cost incurred:
      const isAfterCourier = previousStatus === 'Shipped' || previousStatus === 'Processing' || opts.cancellationStage === 'Shipped' || opts.cancellationStage === 'Processing';
      let courierFee = 0;
      if (opts.courierCost !== undefined) {
        courierFee = Number(opts.courierCost);
      } else if (isAfterCourier) {
        courierFee = existing.courierCost !== undefined
          ? Number(existing.courierCost)
          : (existing.deliveryCharge || (existing.deliveryCity === 'Outside City' ? 150 : 80));
      }

      const cancelFee = opts.cancellationCost !== undefined ? Number(opts.cancellationCost) : courierFee;
      const totalLost = opts.totalLoss !== undefined
        ? Number(opts.totalLoss)
        : (cancelFee > 0 ? cancelFee : courierFee);

      updates.courierCost = courierFee;
      updates.cancellationCost = cancelFee;
      updates.totalLoss = totalLost;
      updates.financialImpact = totalLost > 0 ? -Math.abs(totalLost) : 0;

      // Restore inventory back to products if cancelling from an active state
      if (!isAlreadyCancelledOrReturned && existing.items && existing.items.length > 0) {
        const updatedOnlineProducts = onlineProducts.map((prod) => {
          const itemSold = existing.items.find((it) => it.productId === prod.id);
          if (itemSold) {
            return { ...prod, stock: (prod.stock || 0) + itemSold.quantity };
          }
          return prod;
        });
        setOnlineProducts(updatedOnlineProducts);
        localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updatedOnlineProducts));
        if (currentUserId !== 'default') {
          saveUserCloudCollection(currentUserId, 'onlineProducts', { items: updatedOnlineProducts }).catch(() => {});
        }

        const updatedPosProducts = products.map((prod) => {
          const itemSold = existing.items.find((it) => it.productId === prod.id);
          if (itemSold) {
            return { ...prod, currentStock: prod.currentStock + itemSold.quantity };
          }
          return prod;
        });
        setProducts(updatedPosProducts);
        localStorage.setItem(`biz_products_${currentUserId}`, JSON.stringify(updatedPosProducts));
        if (currentUserId !== 'default') {
          saveUserCloudCollection(currentUserId, 'products', { items: updatedPosProducts }).catch(() => {});
        }
      }
    } else if (status === 'Returned') {
      updates.returnedAt = new Date().toISOString();
      updates.returnReason = opts.returnReason || opts.reason || existing.returnReason || 'Parcel returned by customer';
      updates.returnedBy = opts.returnedBy || user?.ownerName || user?.name || user?.email || 'Admin';
      updates.paymentStatus = 'Refunded';

      const courierReturnCost = opts.returnCourierCost !== undefined
        ? Number(opts.returnCourierCost)
        : (opts.courierCost !== undefined
            ? Number(opts.courierCost)
            : (existing.courierCost !== undefined ? Number(existing.courierCost) : (existing.deliveryCharge || (existing.deliveryCity === 'Outside City' ? 150 : 80))));

      const totalReturnLoss = opts.totalReturnLoss !== undefined
        ? Number(opts.totalReturnLoss)
        : (opts.totalLoss !== undefined ? Number(opts.totalLoss) : courierReturnCost);

      updates.courierCost = courierReturnCost;
      updates.returnCourierCost = courierReturnCost;
      updates.totalReturnLoss = totalReturnLoss;
      updates.totalLoss = totalReturnLoss;
      updates.financialImpact = totalReturnLoss > 0 ? -Math.abs(totalReturnLoss) : 0;

      // Restore inventory if returning
      if (!isAlreadyCancelledOrReturned && existing.items && existing.items.length > 0) {
        const updatedOnlineProducts = onlineProducts.map((prod) => {
          const itemSold = existing.items.find((it) => it.productId === prod.id);
          if (itemSold) {
            return { ...prod, stock: (prod.stock || 0) + itemSold.quantity };
          }
          return prod;
        });
        setOnlineProducts(updatedOnlineProducts);
        localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updatedOnlineProducts));
        if (currentUserId !== 'default') {
          saveUserCloudCollection(currentUserId, 'onlineProducts', { items: updatedOnlineProducts }).catch(() => {});
        }

        const updatedPosProducts = products.map((prod) => {
          const itemSold = existing.items.find((it) => it.productId === prod.id);
          if (itemSold) {
            return { ...prod, currentStock: prod.currentStock + itemSold.quantity };
          }
          return prod;
        });
        setProducts(updatedPosProducts);
        localStorage.setItem(`biz_products_${currentUserId}`, JSON.stringify(updatedPosProducts));
        if (currentUserId !== 'default') {
          saveUserCloudCollection(currentUserId, 'products', { items: updatedPosProducts }).catch(() => {});
        }
      }
    }

    await updateOnlineOrder(orderId, updates);
  };

  const deleteOnlineOrder = async (orderId: string) => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const updated = onlineOrders.filter((o) => o.id !== orderId);
    setOnlineOrders(updated);
    localStorage.setItem(`biz_online_orders_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'onlineOrders', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'onlineOrders', { items: updated });
      } catch (e) {}
    }
  };

  const recordCodCollection = async (
    orderId: string,
    amount: number,
    courierNote?: string
  ) => {
    await updateOnlineOrder(orderId, {
      codCollected: true,
      codAmount: amount,
      codCollectedAt: new Date().toISOString(),
      paymentStatus: 'Paid',
      notes: courierNote || undefined,
    });
  };

  const createOnlineProduct = async (
    productData: Partial<OnlineProduct> & { name: string; sellingPrice: number }
  ): Promise<OnlineProduct> => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const newProduct: OnlineProduct = {
      id: `onl_prod_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
      name: productData.name,
      sku: productData.sku || `ONL-${Math.floor(1000 + Math.random() * 9000)}`,
      barcode: productData.barcode,
      category: productData.category || 'General',
      buyingPrice: Number(productData.buyingPrice) || 0,
      sellingPrice: Number(productData.sellingPrice),
      stock: Number(productData.stock) || 0,
      minStockAlert: Number(productData.minStockAlert) || 3,
      unit: productData.unit || 'Piece',
      description: productData.description,
      imageUrl: productData.imageUrl,
      status: productData.status || 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const updated = [newProduct, ...onlineProducts];
    setOnlineProducts(updated);
    localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'onlineProducts', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'onlineProducts', { items: updated });
      } catch (e) {}
    }

    return newProduct;
  };

  const updateOnlineProduct = async (
    productIdOrData: string | OnlineProduct,
    updates?: Partial<OnlineProduct>
  ) => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const targetId = typeof productIdOrData === 'string' ? productIdOrData : productIdOrData.id;
    const targetUpdates = typeof productIdOrData === 'string' ? (updates || {}) : productIdOrData;

    const updated = onlineProducts.map((p) =>
      p.id === targetId ? { ...p, ...targetUpdates, updatedAt: new Date().toISOString() } : p
    );
    setOnlineProducts(updated);
    localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'onlineProducts', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'onlineProducts', { items: updated });
      } catch (e) {}
    }
  };

  const deleteOnlineProduct = async (productId: string) => {
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const updated = onlineProducts.filter((p) => p.id !== productId);
    setOnlineProducts(updated);
    localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'onlineProducts', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'onlineProducts', { items: updated });
      } catch (e) {}
    }
  };

  // ==============================================================
  // PERSONAL LEDGER ("ব্যক্তিগত খাতা") CRUD & SETTLEMENT METHODS
  // 100% Isolated from business sales, metrics, stocks, & accounting
  // ==============================================================

  const addPersonalContact = async (contactData: Omit<PersonalContact, 'id' | 'createdAt'>): Promise<PersonalContact> => {
    const currentUserId = (!isDemoMode && user?.id) || 'default';
    const newContact: PersonalContact = {
      id: `pcon-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      name: contactData.name.trim(),
      phone: contactData.phone?.trim() || '',
      address: contactData.address?.trim() || '',
      photoUrl: contactData.photoUrl || '',
      notes: contactData.notes || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const updated = [newContact, ...personalContacts];
    setPersonalContacts(updated);
    localStorage.setItem(`biz_personal_contacts_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'personalLedgerContacts', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'personalLedgerContacts', { items: updated });
      } catch (e) {}
    }

    return newContact;
  };

  const updatePersonalContact = async (id: string, updates: Partial<PersonalContact>): Promise<void> => {
    const currentUserId = (!isDemoMode && user?.id) || 'default';
    const updated = personalContacts.map((c) =>
      c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c
    );
    setPersonalContacts(updated);
    localStorage.setItem(`biz_personal_contacts_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'personalLedgerContacts', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'personalLedgerContacts', { items: updated });
      } catch (e) {}
    }
  };

  const deletePersonalContact = async (id: string): Promise<void> => {
    const currentUserId = (!isDemoMode && user?.id) || 'default';
    const updatedContacts = personalContacts.filter((c) => c.id !== id);
    const updatedTxs = personalTransactions.filter((tx) => tx.contactId !== id);

    setPersonalContacts(updatedContacts);
    setPersonalTransactions(updatedTxs);

    localStorage.setItem(`biz_personal_contacts_${currentUserId}`, JSON.stringify(updatedContacts));
    localStorage.setItem(`biz_personal_transactions_${currentUserId}`, JSON.stringify(updatedTxs));

    try {
      await offlineDb.setCollection(currentUserId, 'personalLedgerContacts', updatedContacts);
      await offlineDb.setCollection(currentUserId, 'personalLedgerTransactions', updatedTxs);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'personalLedgerContacts', { items: updatedContacts });
        await saveUserCloudCollection(currentUserId, 'personalLedgerTransactions', { items: updatedTxs });
      } catch (e) {}
    }
  };

  const addPersonalTransaction = async (
    txData: Omit<PersonalTransaction, 'id' | 'createdAt'>
  ): Promise<PersonalTransaction> => {
    const currentUserId = (!isDemoMode && user?.id) || 'default';
    const newTx: PersonalTransaction = {
      id: `ptx-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      contactId: txData.contactId,
      contactName: txData.contactName,
      contactPhone: txData.contactPhone || '',
      type: txData.type,
      amount: Number(txData.amount) || 0,
      date: txData.date || new Date().toISOString().split('T')[0],
      dueDate: txData.dueDate || undefined,
      notes: txData.notes || '',
      attachmentUrl: txData.attachmentUrl || '',
      paymentMethod: txData.paymentMethod || 'Cash',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const updated = [newTx, ...personalTransactions];
    setPersonalTransactions(updated);
    localStorage.setItem(`biz_personal_transactions_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'personalLedgerTransactions', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'personalLedgerTransactions', { items: updated });
      } catch (e) {}
    }

    return newTx;
  };

  const updatePersonalTransaction = async (id: string, updates: Partial<PersonalTransaction>): Promise<void> => {
    const currentUserId = (!isDemoMode && user?.id) || 'default';
    const updated = personalTransactions.map((tx) =>
      tx.id === id ? { ...tx, ...updates, updatedAt: new Date().toISOString() } : tx
    );
    setPersonalTransactions(updated);
    localStorage.setItem(`biz_personal_transactions_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'personalLedgerTransactions', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'personalLedgerTransactions', { items: updated });
      } catch (e) {}
    }
  };

  const deletePersonalTransaction = async (id: string): Promise<void> => {
    const currentUserId = (!isDemoMode && user?.id) || 'default';
    const updated = personalTransactions.filter((tx) => tx.id !== id);
    setPersonalTransactions(updated);
    localStorage.setItem(`biz_personal_transactions_${currentUserId}`, JSON.stringify(updated));

    try {
      await offlineDb.setCollection(currentUserId, 'personalLedgerTransactions', updated);
    } catch (e) {}

    if (currentUserId !== 'default') {
      try {
        await saveUserCloudCollection(currentUserId, 'personalLedgerTransactions', { items: updated });
      } catch (e) {}
    }
  };

  const settlePersonalBalance = async (params: {
    contactId: string;
    amount: number;
    settlementType: 'RECEIVE_FROM_CONTACT' | 'PAY_TO_CONTACT';
    paymentMethod?: string;
    notes?: string;
    date?: string;
  }): Promise<PersonalTransaction> => {
    const contact = personalContacts.find((c) => c.id === params.contactId);
    const contactName = contact ? contact.name : 'Unknown';
    const contactPhone = contact ? contact.phone : '';

    const txType: PersonalTransactionType =
      params.settlementType === 'RECEIVE_FROM_CONTACT' ? 'SETTLEMENT_RECEIVED' : 'SETTLEMENT_PAID';

    return await addPersonalTransaction({
      contactId: params.contactId,
      contactName,
      contactPhone,
      type: txType,
      amount: Math.abs(params.amount),
      date: params.date || new Date().toISOString().split('T')[0],
      notes: params.notes || (params.settlementType === 'RECEIVE_FROM_CONTACT' ? 'আদায় গ্রহণ' : 'পরিশোধ প্রদান'),
      paymentMethod: params.paymentMethod || 'Cash',
    });
  };

  return (
    <AppContext.Provider
      value={{
        user,
        currentUser: user,
        authChecked,
        isPlatformOwner,
        storeOwnerId,
        teamPermissions,
        hasPermission,
        lastCheckoutSyncStatus,
        isEmailVerified,
        login,
        signup,
        loginWithGoogle,
        sendLoginCode,
        verifyLoginCode,
        logout,
        isDemoMode,
        enterDemoMode,
        exitDemoMode,
        updateProfile,
        updateUser,
        uploadProfilePhoto,
        removeProfilePhoto,
        allUsers,
        accountBlocked,
        clearAccountBlocked,
        updateUserRole,
        sendSupabasePasswordReset,
        passwordRecoveryRequired,
        completePasswordReset,
        cancelPasswordRecovery,
        suspendUser,
        activateUser,
        blockUser,
        unblockUser,
        deleteUser,
        resetUserPassword,
        updateUserPlan,
        updateUserData,
        refreshUsers,
        subscriptionRequests,
        requestSubscription,
        activateUserSubscription,
        calculateSubscriptionExpiry,
        approveSubscriptionRequest,
        rejectSubscriptionRequest,
        cancelSubscriptionRequest,
        cancelUserSubscription,
        switchActivePlan,
        cancelActivePendingRequest,
        settings,
        updateSettings,
        language,
        setLanguage,
        theme,
        setTheme,
        toggleTheme,
        t,
        formatNumber,
        formatCurrency,
        formatMoney,
        convertMoney,
        getExchangeRate,
        storeBaseCurrency,
        displayCurrency,
        displayCurrencySymbol,
        exchangeRates,
        isExchangeRatesLoading,
        formatDate,
        dashboardPreferences,
        updateDashboardPreferences,
        activeTab,
        setActiveTab,
        globalSearch,
        setGlobalSearch,
        products,
        categories,
        brands,
        addCategory,
        deleteCategory,
        addBrand,
        deleteBrand,
        customers,
        suppliers,
        expenses,
        sales,
        purchases,
        notifications,
        activityLogs,
        adjustments,
        dueCollections,
        cart,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        checkoutPOS,
        addProduct,
        updateProduct,
        deleteProduct,
        clearAllProducts,
        generatedProductCodes,
        recordGeneratedCode,
        isCodeGenerated,
        removeGeneratedCode,
        getGeneratedQRCount,
        recordGeneratedQRCodes,
        adjustStock,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        resetAllDataToZero,
        loadSampleDemoData,
        addExpense,
        updateExpense,
        deleteExpense,
        addPurchase,
        investments,
        capitalWithdrawals,
        addInvestment,
        updateInvestment,
        deleteInvestment,
        addCapitalWithdrawal,
        updateCapitalWithdrawal,
        deleteCapitalWithdrawal,
        collectDue,
        markNotificationRead,
        markAllNotificationsRead,
        exportDataJSON,
        importDataJSON,
        teamMembers,
        saveTeamMembers,
        devices,
        saveDevices,
        requestDeviceAuthorization,
        approveDevice,
        revokeDevice,
        deleteDevice,
        renameDevice,
        currentDeviceId,
        currentDevice,
        isCurrentDeviceAuthorized,
        employees,
        saveEmployees,
        payrollPayments,
        savePayrollPayments,
        salaryAdjustments,
        saveSalaryAdjustments,
        auditLogs,
        saveAuditLogs,
        loyaltySettings,
        saveLoyaltySettings,
        isCloudSynced,
        onlineProducts,
        onlineOrders,
        onlineCustomers,
        onlineSettings,
        isOnlineBusinessActive,
        toggleOnlineBusinessMode,
        updateOnlineSettings,
        createOnlineProduct,
        updateOnlineProduct,
        deleteOnlineProduct,
        createOnlineOrder,
        updateOnlineOrder,
        updateOnlineOrderStatus,
        deleteOnlineOrder,
        recordCodCollection,
        createOnlineCustomer,
        updateOnlineCustomer,
        personalContacts,
        personalTransactions,
        addPersonalContact,
        updatePersonalContact,
        deletePersonalContact,
        addPersonalTransaction,
        updatePersonalTransaction,
        deletePersonalTransaction,
        settlePersonalBalance,
        metrics: {
          todaySales,
          todayExpense,
          todayBuyingCost,
          todayGrossProfit,
          todayProfit,
          todayLoss,
          todayDue,
          todayDueSuppliers,
          totalBalance,
          totalStockQty,
          totalInventoryCostValue,
          totalInventorySellingValue,
          totalDueCustomers,
          totalDueSuppliers,
          monthlySales,
          monthlyExpense,
          monthBuyingCost,
          monthGrossProfit,
          monthlyProfit,
          monthlyLoss,
          lowStockCount,
          expiredCount,
          totalInvestedCapital,
          totalWithdrawnCapital,
          currentCapital,
          investmentCount,
          withdrawalCount,
        },
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
