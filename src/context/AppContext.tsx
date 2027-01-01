import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { generateUniqueSku, generateUniqueBarcode } from '../utils/scanner';
import { compressImage } from '../utils/imageCompressor';
import { saveViewState, loadViewState, consumePendingRestore, markPendingRestore } from '../utils/viewState';
import { supabase, SUPABASE_URL } from '../lib/supabase';
import { effectiveNow as clockEffectiveNow, verifyServerTime } from '../utils/clockGuard';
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
  isProtectedAccountEmail,
  saveSingleStoreRecord,
  fetchStoreCollection,
} from '../services/supabaseDbService';
import { findMyTeamMembership, upsertTeamMemberByEmail, removeTeamMember } from '../services/teamInvitations';
import {
  buildPlatformOwnerAlerts,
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
import { isRtlLanguage, SUPPORTED_LANGUAGES } from '../i18n/languages';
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
import { isBangladeshCountry, getPlanLimits, PLAN_LIMITS, calculatePlanPricing } from '../config/pricing';
import { detectCountryDefaults } from '../config/languageCurrency';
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
/** Collision-proof record id (crypto, not Date.now/Math.random):
 * two customers created in the same millisecond must never share
 * an id, and ids must not be guessable. */
export const newRecordId = (prefix: string): string => {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : randomToken(24).toLowerCase();
  return `${prefix}-${uuid}`;
};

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
  /** Most recent cloud-save failure, surfaced as a toast by the
   * provider — CRUD must never fail silently. */
  cloudSyncError: string | null;
  dismissCloudSyncError: () => void;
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
  deleteUser: (userId: string, confirmEmail?: string) => void;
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
  // Add due without a sale (old khata / opening balance).
  addOpeningDue: (data: { customerId?: string; newCustomerName?: string; newCustomerPhone?: string; amount: number; date?: string; note?: string; productId?: string; productName?: string; productQty?: number; productUnitPrice?: number }) => Promise<DueCollection | undefined>;

  // Notifications
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Backup
  exportDataJSON: () => string;
  importDataJSON: (jsonStr: string) => boolean;

  // Team, Payroll, Audit & Loyalty
  teamMembers: TeamMember[];
  saveTeamMembers: (updated: TeamMember[]) => Promise<void>;
  devices: EmployeeDevice[];
  saveDevices: (updated: EmployeeDevice[]) => Promise<void>;
  requestDeviceAuthorization: (params?: { deviceName?: string; notes?: string }) => Promise<EmployeeDevice>;
  approveDevice: (deviceId: string) => Promise<void>;
  revokeDevice: (deviceId: string, reason?: string) => Promise<void>;
  deleteDevice: (deviceId: string) => Promise<void>;
  renameDevice: (deviceId: string, newName: string) => Promise<void>;
  refreshDevices: () => Promise<void>;
  currentDeviceId: string;
  currentDevice: EmployeeDevice | null;
  isCurrentDeviceAuthorized: boolean;
  employees: Employee[];
  saveEmployees: (updated: Employee[]) => Promise<void>;
  payrollPayments: PayrollPayment[];
  savePayrollPayments: (updated: PayrollPayment[]) => Promise<void>;
  salaryAdjustments: SalaryAdjustment[];
  saveSalaryAdjustments: (updated: SalaryAdjustment[]) => Promise<void>;
  auditLogs: AuditLogEntry[];
  saveAuditLogs: (updated: AuditLogEntry[]) => Promise<void>;
  loyaltySettings: CustomerLoyaltySettings;
  saveLoyaltySettings: (updated: CustomerLoyaltySettings) => Promise<void>;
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

  // Personal Ledger ("পার্সোনাল লেজার" - Completely Isolated from Business Metrics)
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

  // POS QR account = the STORE's own account, never the platform
  // subscription account. The platform fallback (bKash/Nagad/Rocket
  // 01915181309, enabled) lives in bangladesh.methods for plan
  // payments; it must not leak into the store QR shown to shoppers.
  // Legacy saved settings carry the platform defaults
  // (receiver 'YearInvo Store' + 01915181309) — clear those unless
  // the store explicitly named its own account.
  const PLATFORM_NUMBER = '01915181309';
  const rawAccountName = typeof pData?.accountName === 'string' ? pData.accountName.trim() : '';
  const rawAccountNumber =
    typeof pData?.accountNumber === 'string' ? pData.accountNumber.trim() : '';
  const isPlatformDefaultAccount =
    (!rawAccountName || rawAccountName === 'YearInvo Store' || rawAccountName === 'YearInvo') &&
    (!rawAccountNumber || rawAccountNumber === PLATFORM_NUMBER);
  const storeAccountName = isPlatformDefaultAccount ? '' : rawAccountName;
  const storeAccountNumber = isPlatformDefaultAccount ? '' : rawAccountNumber;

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
    accountName: storeAccountName,
    accountNumber: storeAccountNumber,
    updatedAt: pData?.updatedAt,
  };
}

// Device-country defaults (BD -> Bangla+BDT, US -> English+USD,
// fallback English+USD) via Intl locale/time zone only — no IP service.
// A saved user choice always overrides these (Boss 2026-12-27 item 3).
const detectedDefaults = detectCountryDefaults();

const defaultSettings: BusinessSettings = {
  logoUrl: '/logo.svg',
  brandName: 'Your Store Name',
  siteLogoUrl: '/logo.svg',
  siteBrandName: 'YearInvo',
  siteSubBrandName: 'by Year Media',
  currency: detectedDefaults.currency,
  currencyPosition: 'prefix',
  timeZone: detectedDefaults.timeZone,
  taxRatePercent: 0,
  receiptHeader: 'Thank you for choosing YearInvo by Year Media!',
  receiptFooter: 'Please visit again.',
  language: detectedDefaults.language,
  theme: 'dark',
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
    // Store's own POS QR account — empty until the store sets it.
    // (bangladesh.methods above keep the platform subscription
    // fallback: bKash/Nagad/Rocket enabled on 01915181309.)
    accountName: '',
    accountNumber: '',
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
    // Saved choice wins; a brand-new visitor gets the device-country
    // default (Bangladesh -> Bangla, US/unknown -> English).
    const urlLang = new URLSearchParams(window.location.search).get('lang');
    if (urlLang && SUPPORTED_LANGUAGES.some((l) => l.code === urlLang)) return urlLang as Language;
    const saved = localStorage.getItem('biz_language');
    return SUPPORTED_LANGUAGES.some((l) => l.code === saved)
      ? (saved as Language)
      : detectedDefaults.language;
  });

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    // Default theme is BLACK/dark for new users / no saved preference.
    const saved = localStorage.getItem('biz_theme');
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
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
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const dismissCloudSyncError = () => setCloudSyncError(null);
  /** Tab is chosen only on initial login for an account; token
   * refresh / profile re-sync must not yank the user to Dashboard. */
  const initialTabForUserRef = useRef<string | null>(null);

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

  const requireAnyPermission = (permissions: (keyof TeamPermissions)[], label: string) => {
    if (!permissions.some((perm) => hasPermission(perm))) {
      const msg = `Your team role does not allow ${label}. Ask the store owner for access.`;
      alert(msg);
      throw new Error(msg);
    }
  };

  /** Surface a cloud failure to the user (toast + error state)
   * instead of swallowing it. Local data is kept either way. */
  const reportCloudError = (label: string, err?: unknown) => {
    // Offline saves are queued and auto-sync on reconnect; the
    // sync indicator shows Offline + pending count. A red error
    // banner for the designed offline path would only alarm.
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      console.warn(`[CloudSync] ${label} queued offline:`, err ?? '');
      return;
    }
    const detail =
      err instanceof Error ? err.message : typeof err === 'string' ? err : '';
    console.warn(`[CloudSync] ${label} failed:`, err ?? '');
    setCloudSyncError(
      `${label} could not be saved to the cloud${detail ? `: ${detail}` : ''}. ` +
        'It is kept on this device only — check your connection and try again.'
    );
  };
  /** saveUserCloudCollection with the boolean result checked. */
  const persistCollection = async (
    uid: string,
    collectionKey: string,
    data: Record<string, any>,
    label?: string
  ): Promise<boolean> => {
    try {
      const ok = await saveUserCloudCollection(uid, collectionKey, data);
      if (!ok) reportCloudError(label || `Saving ${collectionKey}`);
      return ok;
    } catch (err) {
      reportCloudError(label || `Saving ${collectionKey}`, err);
      return false;
    }
  };
  const persistBatch = async (
    uid: string,
    collections: Record<string, Record<string, any>>,
    label?: string
  ): Promise<boolean> => {
    try {
      const ok = await saveUserCloudCollectionsBatch(uid, collections);
      if (!ok) reportCloudError(label || 'Saving changes');
      return ok;
    } catch (err) {
      reportCloudError(label || 'Saving changes', err);
      return false;
    }
  };
  const persistRecords = async (
    uid: string,
    collectionKey: string,
    items: any[],
    label?: string
  ): Promise<boolean> => {
    try {
      const ok = await saveUserCloudRecords(uid, collectionKey, items);
      if (!ok) reportCloudError(label || `Saving ${collectionKey}`);
      return ok;
    } catch (err) {
      reportCloudError(label || `Saving ${collectionKey}`, err);
      return false;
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
  // Offline reopen: the last verified profile is cached on this
  // device (cleared on logout with all biz_* keys). It is used
  // ONLY when the profile fetch itself fails (offline) or the
  // stored session cannot refresh offline — never as a substitute
  // for a reachable server check (audit 18 stays intact online).
  const cacheProfile = (profile: UserProfile) => {
    try {
      localStorage.setItem(
        `biz_cached_profile_${profile.id}`,
        JSON.stringify(profile)
      );
    } catch (e) {}
  };
  const readCachedProfile = (userId?: string): UserProfile | null => {
    try {
      if (userId) {
        const raw = localStorage.getItem(`biz_cached_profile_${userId}`);
        return raw ? (JSON.parse(raw) as UserProfile) : null;
      }
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('biz_cached_profile_')) {
          const raw = localStorage.getItem(key);
          if (raw) return JSON.parse(raw) as UserProfile;
        }
      }
    } catch (e) {}
    return null;
  };
  const offlineRestoredRef = useRef(false);
  /** Store whose cache has been painted; local-persist effects
   *  only write for that store, never a previous account's data
   *  into a new account's keys during a switch. */
  const hydratedSidRef = useRef<string | null>(null);

  const syncSupabaseProfile = async (sbUser: any): Promise<UserProfile | null> => {
    try {
      const userEmail = (sbUser.email || '').toLowerCase();
      const isAdmin = isTeamStockAdmin(userEmail);
      const meta = sbUser.user_metadata || {};

      let uData: any = null;
      let profileLoadFailed = false;
      try {
        uData = await getSupabaseUser(sbUser.id);
        if (!uData && userEmail) uData = await getSupabaseUserByEmail(userEmail);
      } catch (e) {
        profileLoadFailed = true;
        console.warn('[Supabase Auth] Profile load notice:', e);
      }
      if (profileLoadFailed) {
        // Offline (or server unreachable): restore the exact last
        // verified profile — plan, brand, team store, role — from
        // this device instead of fabricating Free/'My Store'
        // defaults, and never upsert those defaults over the real
        // cloud profile when the network flickers back.
        const cached = readCachedProfile(sbUser.id);
        if (cached) {
          offlineRestoredRef.current = true;
          setAccountBlocked(null);
          setUser(cached);
          setAuthChecked(true);
          return cached;
        }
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
        return null;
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

      const paidPlan: SubscriptionPlan = isAdmin
        ? 'Lifetime'
        : normalizePlan(storeData?.plan || meta.plan || 'Free');
      const ownedPlansList: SubscriptionPlan[] = Array.isArray(storeSettings.ownedPlans)
        ? Array.from(
            new Set<SubscriptionPlan>([
              ...storeSettings.ownedPlans.map((plan: any) => normalizePlan(plan)),
              paidPlan,
              'Free',
            ])
          )
        : [paidPlan, 'Free'];
      // A plan the owner switched to (incl. Free) is the effective
      // plan; the paid plan column alone would resurrect Premium
      // after a deliberate switch to Free. Switching back to a paid
      // plan is honoured only while it has not expired.
      const paidExpiryRaw =
        storeData?.plan_expires_at || storeData?.subscription_expires_at || undefined;
      const paidExpired =
        paidPlan !== 'Free' &&
        paidPlan !== 'Lifetime' &&
        paidExpiryRaw &&
        new Date(paidExpiryRaw).getTime() < Date.now();
      const storedActivePlan = storeSettings.activePlan
        ? normalizePlan(storeSettings.activePlan)
        : undefined;
      const subPlan: SubscriptionPlan =
        storedActivePlan &&
        ownedPlansList.includes(storedActivePlan) &&
        (storedActivePlan === 'Free' || !paidExpired)
          ? storedActivePlan
          : paidPlan;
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
        ownStoreSettings.profile?.brandName ||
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
        mobile: uData?.phone || ownStoreSettings.profile?.mobile || meta.phone || signupFields.mobile || '',
        email: userEmail,
        businessType:
          storeData?.business_type || ownStoreSettings.profile?.businessType || meta.business_type || signupFields.businessType || 'General Retail & Grocery',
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
        ownedPlans: ownedPlansList,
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
        storeSetupComplete: Boolean(ownStoreSettings.profile?.storeSetupComplete || signupFields.storeSetupComplete),
        affiliateCode: signupFields.affiliateCode || '',
        photoUrl: ownStoreSettings.profile?.photoUrl || undefined,
        avatarUrl: ownStoreSettings.profile?.photoUrl || undefined,
        profilePhotoUrl: ownStoreSettings.profile?.photoUrl || undefined,
        verifiedEmail: Boolean(sbUser.email_confirmed_at || sbUser.confirmed_at || true),
        verifiedPhone: true,
        createdAt: uData?.created_at
          ? new Date(uData.created_at).toISOString().split('T')[0]
          : new Date().toISOString().split('T')[0],
        // Dashboard layout is personal, not the store owner's.
        dashboardPreferences: ownStoreSettings.dashboardPreferences
          ? { ...defaultDashboardPreferences, ...ownStoreSettings.dashboardPreferences }
          : defaultDashboardPreferences,
      };

      setIsEmailVerified(true);

      if (!uData && !profileLoadFailed) {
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
        }).then((ok) => {
          if (!ok) reportCloudError('Saving your store profile');
        }).catch((err) => reportCloudError('Saving your store profile', err));
      }

      setAccountBlocked(null);
      offlineRestoredRef.current = false;
      if (!profileLoadFailed) {
        cacheProfile(profile);
        // Online profile verified: anchor the clock guard to
        // server time so expiry cannot be cheated by rolling the
        // device clock back (and a wrong future clock heals).
        verifyServerTime(profile.storeOwnerId || profile.id, SUPABASE_URL).catch(() => {});
      }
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
      // owner lands on the Owner Panel (audit 33). Only on the
      // initial login for this account — a token refresh or
      // profile re-sync must not reset the tab mid-work.
      if (initialTabForUserRef.current !== sbUser.id) {
        initialTabForUserRef.current = sbUser.id;
        // Reload/update must return to the tab in use, not Dashboard.
        // App's canAccessTab still gates permissions/plan/device.
        const pending = consumePendingRestore();
        const scope = `${profile.storeOwnerId || profile.id}_${profile.id}`;
        const saved = loadViewState(scope);
        const restoreTab = pending?.tab || saved?.tab;
        if (restoreTab && restoreTab !== 'owner') {
          setActiveTabState(restoreTab);
          const y = pending?.scrollY || saved?.scrollY || 0;
          if (y > 0) setTimeout(() => { const m = document.querySelector('main'); if (m) m.scrollTop = y; window.scrollTo(0, y); }, 600);
        } else {
          setActiveTabState(isAdmin ? 'owner' : 'dashboard');
        }
      }
      return profile;
    } catch (err) {
      console.warn('Error syncing Supabase user profile:', err);
      setAuthChecked(true);
      return null;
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
    const restoreOfflineProfile = (): boolean => {
      // Token expired + refresh unreachable offline: getSession
      // can return no session even though this device was signed
      // in. Restore the cached verified profile so the shop can
      // keep selling; a real logout clears the cache, and the
      // 'online' listener below re-verifies with the server.
      if (typeof navigator !== 'undefined' && navigator.onLine) return false;
      if (passwordRecoveryRef.current) return false;
      const cached = readCachedProfile();
      if (!cached) return false;
      offlineRestoredRef.current = true;
      settled = true;
      setUser(cached);
      setAuthChecked(true);
      return true;
    };
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user && !passwordRecoveryRef.current) {
        settled = true;
        syncSupabaseProfile(session.user);
      } else if (!restoreOfflineProfile()) {
        settleNoSession();
      }
    }).catch((err) => {
      console.warn('[Supabase Auth] Session fetch notice:', err);
      if (!restoreOfflineProfile()) settleNoSession();
    });
    // Back online after an offline restore: re-verify session +
    // profile with the server (plan/role/blocked status refresh).
    const onOnlineReverify = () => {
      if (!offlineRestoredRef.current) return;
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) syncSupabaseProfile(session.user);
      }).catch(() => {});
    };
    window.addEventListener('online', onOnlineReverify);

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
        // A refresh failure offline must not log the shop out
        // mid-day; explicit logout clears the cached profile
        // first, so this only fires for involuntary sign-outs.
        if (
          typeof navigator !== 'undefined' &&
          !navigator.onLine &&
          readCachedProfile()
        ) {
          offlineRestoredRef.current = true;
          setAuthChecked(true);
          return;
        }
        setUser(null);
        setAuthChecked(true);
      } else if (event === 'INITIAL_SESSION' && !session?.user) {
        settleNoSession();
      }
    });

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('online', onOnlineReverify);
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

  // Keep the offline-restore profile cache current with local
  // profile edits (name/photo) made while offline.
  useEffect(() => {
    if (user && !isDemoMode && user.id !== 'usr-demo-merchant-01') {
      cacheProfile(user);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isDemoMode]);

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
          isPlatformOwner ? undefined : storeOwnerId || user.id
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
  }, [user?.id, storeOwnerId, isPlatformOwner]);

  // Platform-owner durable notices (DB-trigger rows for new
  // accounts / subscription & payment requests): poll + realtime
  // so the bell and phone notification fire while the app is
  // open, without waiting for a reload. Merged by id; a notice
  // already read locally never resurrects as unread.
  useEffect(() => {
    if (!user || !isPlatformOwner || isDemoMode) return;
    let isMounted = true;
    const loadOwnerNotices = async () => {
      try {
        const remote = await fetchNotificationsFromCloud(user.id, user.id);
        if (!isMounted || !remote.length) return;
        setManualNotifications((prev) => {
          const byId = new Map<string, AppNotification>(prev.map((n) => [n.id, n]));
          let changed = false;
          remote.forEach((n) => {
            const existing = byId.get(n.id);
            const merged = { ...existing, ...n, read: Boolean(existing?.read || n.read) };
            if (!existing || JSON.stringify(existing) !== JSON.stringify(merged)) changed = true;
            byId.set(n.id, merged);
          });
          return changed ? [...byId.values()] : prev;
        });
      } catch { /* synthesized alerts above still cover the owner */ }
    };
    loadOwnerNotices();
    const pollInterval = setInterval(loadOwnerNotices, 20000);
    const channel = supabase
      .channel('owner_notifications_changes')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `owner_id=eq.${user.id}` },
        () => { loadOwnerNotices(); }
      )
      .subscribe();
    return () => {
      isMounted = false;
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isPlatformOwner, isDemoMode]);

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
    if (user && storeOwnerId) saveViewState(`${storeOwnerId}_${user.id}`, tab);
  };
  // Manual reload / browser restart also returns to the same tab.
  useEffect(() => {
    const onBeforeUnload = () => {
      if (user && storeOwnerId) {
        saveViewState(`${storeOwnerId}_${user.id}`, activeTab);
        markPendingRestore();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [user, storeOwnerId, activeTab]);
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
        if (!user?.storeOwnerId) {
          void persistCollection(sid, 'notifications', {
            manual: updated,
            readMap: readNotificationIds,
          }, 'Saving notification');
        }
        saveNotificationsToCloud(sid, [notif]).catch((err) =>
          reportCloudError('Saving notification', err)
        );
      }
      return updated;
    });
  };

  /** Notify a specific user (their device), not just this browser. */
  const notifyUser = (targetUserId: string | undefined, notif: AppNotification) => {
    if (targetUserId && targetUserId !== user?.id) {
      createNotificationForUser(targetUserId, notif).catch((err) =>
        reportCloudError('Sending notification', err)
      );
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
    hydratedSidRef.current = sid;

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
        void persistCollection(scopeId, collectionKey, { items: localItems });
      } else {
        setter([]);
        writeScoped(cacheKey, [], scopeId);
      }
    };

    syncQueueService.addUserId(personalId);
    // Offline edits queued on this device must reach Supabase
    // BEFORE the cloud load below replaces local state/cache —
    // otherwise reconnecting + reloading would clobber them with
    // the older cloud copy. Cache is already painted, so the UI
    // is usable while this flush runs.
    let cancelledLoad = false;
    let unsubscribe: () => void = () => {};
    const startCloudLoad = () => {
      if (cancelledLoad) return;
      unsubscribe = subscribeToUserBusinessData(
      sid,
      {
        onProductsLoaded: handle('products', 'biz_products', setProducts),
        onCategoriesLoaded: handle('categories', 'biz_categories', setCategories),
        onBrandsLoaded: handle('brands', 'biz_brands', setBrands),
        onCustomersLoaded: handle('customers', 'biz_customers', setCustomers),
        onSuppliersLoaded: handle('suppliers', 'biz_suppliers', setSuppliers),
        onExpensesLoaded: handle('expenses', 'biz_expenses', setExpenses),
        onSalesLoaded: (cloudSales, fromCloud) => {
          if (!fromCloud) {
            handle<Sale>('sales', 'biz_sales', setSales)(cloudSales, fromCloud);
            return;
          }
          // Offline sales not yet confirmed by the cloud must stay
          // visible after a reload; authoritative cloud data must
          // not wipe a PENDING_SYNC / FAILED sale from the UI.
          const cached = readScoped<Sale[]>('biz_sales') || [];
          const cloudIds = new Set(cloudSales.map((sale) => sale.id));
          const pendingLocal = cached.filter(
            (sale) =>
              !cloudIds.has(sale.id) &&
              (sale.syncStatus === 'PENDING_SYNC' || sale.syncStatus === 'FAILED')
          );
          const merged = [...pendingLocal, ...cloudSales];
          setSales(merged);
          writeScoped('biz_sales', merged);
        },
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
              void persistCollection(sid, 'payroll', {
                employees: localEmp,
                payments: localPay,
                adjustments: localAdj,
              });
            }
          }
        },

        onLoyaltyLoaded: (cloudLoyalty, fromCloud) => {
          if (fromCloud) {
            setLoyaltySettings(cloudLoyalty);
            writeScoped('biz_loyalty_settings', cloudLoyalty);
          } else if (cachedLoyalty) {
            void persistCollection(sid, 'loyalty', { settings: cachedLoyalty });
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
            void persistCollection(sid, 'settings', { settings: cachedSettings });
          }
        },

        onNotificationsLoaded: (cloudNotifs, fromCloud) => {
          if (fromCloud) {
            setManualNotifications(cloudNotifs.manual);
            writeScoped('biz_manual_notifications', cloudNotifs.manual);
            // Read state is personal: staff never inherit the
            // store owner's read map (and vice versa).
            if (personalId === sid) {
              setReadNotificationIds((prev) => {
                const merged = { ...cloudNotifs.readMap, ...prev };
                writeScoped('biz_read_notifs', merged, personalId);
                return merged;
              });
            }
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
            .catch((err) => reportCloudError('Loading notifications', err));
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
    };
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      syncQueueService
        .triggerSync()
        .catch(() => {})
        .finally(startCloudLoad);
    } else {
      startCloudLoad();
    }

    return () => {
      cancelledLoad = true;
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

  // POS Cart — persisted per store so an in-progress/offline
  // sale survives a reload instead of vanishing from the UI.
  const [cart, setCart] = useState<CartItem[]>([]);
  const cartLoadedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!storeOwnerId || isDemoMode) {
      cartLoadedForRef.current = null;
      return;
    }
    if (cartLoadedForRef.current === storeOwnerId) return;
    cartLoadedForRef.current = storeOwnerId;
    try {
      const saved = localStorage.getItem(`biz_cart_${storeOwnerId}`);
      const parsed = saved ? JSON.parse(saved) : [];
      setCart(Array.isArray(parsed) ? parsed : []);
    } catch (e) {
      setCart([]);
    }
  }, [storeOwnerId, isDemoMode]);
  useEffect(() => {
    if (!storeOwnerId || isDemoMode) return;
    if (cartLoadedForRef.current !== storeOwnerId) return;
    try {
      localStorage.setItem(`biz_cart_${storeOwnerId}`, JSON.stringify(cart));
    } catch (e) {}
  }, [cart, storeOwnerId, isDemoMode]);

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

  // Offline-first local persistence for EVERY collection (not
  // just products/sales/customers/suppliers/expenses): an offline
  // edit to purchases, due, team, payroll, online shop, personal
  // ledger, settings... must still be on screen after an offline
  // reload, before/independent of cloud sync.
  const persistLocal = (key: string, value: unknown, scopeId?: string) => {
    if (isDemoMode) return;
    const sid = getStoreId();
    if (!sid || hydratedSidRef.current !== sid) return;
    try {
      localStorage.setItem(`${key}_${scopeId || sid}`, JSON.stringify(value));
    } catch (e) {}
  };
  useEffect(() => { persistLocal('biz_categories', categories); }, [categories]);
  useEffect(() => { persistLocal('biz_brands', brands); }, [brands]);
  useEffect(() => { persistLocal('biz_purchases', purchases); }, [purchases]);
  useEffect(() => { persistLocal('biz_adjustments', adjustments); }, [adjustments]);
  useEffect(() => { persistLocal('biz_due_collections', dueCollections); }, [dueCollections]);
  useEffect(() => { persistLocal('biz_investments', investments); }, [investments]);
  useEffect(() => { persistLocal('biz_capital_withdrawals', capitalWithdrawals); }, [capitalWithdrawals]);
  useEffect(() => { persistLocal('biz_team_members', teamMembers); }, [teamMembers]);
  useEffect(() => { persistLocal('biz_devices', devices); }, [devices]);
  useEffect(() => { persistLocal('biz_employees', employees); }, [employees]);
  useEffect(() => { persistLocal('biz_payroll_payments', payrollPayments); }, [payrollPayments]);
  useEffect(() => { persistLocal('biz_salary_adjustments', salaryAdjustments); }, [salaryAdjustments]);
  useEffect(() => { persistLocal('biz_audit_logs', auditLogs); }, [auditLogs]);
  useEffect(() => { persistLocal('biz_online_products', onlineProducts); }, [onlineProducts]);
  useEffect(() => { persistLocal('biz_online_orders', onlineOrders); }, [onlineOrders]);
  useEffect(() => { persistLocal('biz_online_customers', onlineCustomers); }, [onlineCustomers]);
  useEffect(() => { persistLocal('biz_manual_notifications', manualNotifications); }, [manualNotifications]);
  useEffect(() => { persistLocal('biz_settings', settings); }, [settings]);
  useEffect(() => { persistLocal('biz_loyalty_settings', loyaltySettings); }, [loyaltySettings]);
  useEffect(() => {
    if (user?.id) persistLocal('biz_personal_contacts', personalContacts, user.id);
  }, [personalContacts]);
  useEffect(() => {
    if (user?.id) persistLocal('biz_personal_transactions', personalTransactions, user.id);
  }, [personalTransactions]);
  useEffect(() => {
    if (user?.id) persistLocal('biz_read_notifs', readNotificationIds, user.id);
  }, [readNotificationIds]);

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
  }, [storeOwnerId]);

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
  }, [storeOwnerId]);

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
      void persistCollection(uid, 'qrTracking', {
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
      void persistCollection(uid, 'qrTracking', {
        generatedCodes: nextCodes,
        productQRCounts: nextCounts,
      });
    }
  };

  // Team, Payroll, Audit & Loyalty Cloud Handlers
  const saveTeamMembers = async (updated: TeamMember[]): Promise<void> => {
    requirePermission('teamManagement', 'managing team members');
    const previous = teamMembers;
    setTeamMembers(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (!uid) return;
    try {
      localStorage.setItem(`biz_team_members_${uid}`, JSON.stringify(updated));
    } catch (e) {}
    await persistCollection(uid, 'team', { items: updated }, 'Saving team members');
    // Member edits must reach public.team_members (audit 7),
    // not only the local list. Invited members are excluded:
    // they gain access only by accepting the invitation.
    if (!user?.storeOwnerId || isPlatformOwner) {
      const results = await Promise.allSettled([
        ...updated
          .filter((m) => m.status === 'Active' || m.status === 'Disabled')
          .map((m) => upsertTeamMemberByEmail(uid, m)),
        ...previous
          .filter(
            (m) =>
              m.id.startsWith('team-supabase-') &&
              !updated.some(
                (u) => (u.email || '').toLowerCase() === (m.email || '').toLowerCase()
              )
          )
          .map((m) => removeTeamMember(m.id.replace('team-supabase-', ''))),
      ]);
      const failed = results.find((r) => r.status === 'rejected');
      if (failed && failed.status === 'rejected') {
        reportCloudError('Syncing team member access', failed.reason);
      }
    }
  };

  // Payroll is one cloud singleton {employees, payments,
  // adjustments}. Saving one slice with stale copies of the other
  // two (e.g. payment + adjustment saved back-to-back) overwrote
  // the first save. Keep the latest triple in a ref, update it
  // synchronously, and serialize cloud writes on one chain.
  const payrollRef = useRef<{
    employees: Employee[];
    payments: PayrollPayment[];
    adjustments: SalaryAdjustment[];
  }>({ employees: [], payments: [], adjustments: [] });
  const payrollSaveChainRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    payrollRef.current = {
      employees,
      payments: payrollPayments,
      adjustments: salaryAdjustments,
    };
  }, [employees, payrollPayments, salaryAdjustments]);

  const persistPayroll = (): Promise<void> => {
    const snapshot = {
      employees: payrollRef.current.employees,
      payments: payrollRef.current.payments,
      adjustments: payrollRef.current.adjustments,
    };
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      try {
        localStorage.setItem(`biz_employees_${uid}`, JSON.stringify(snapshot.employees));
        localStorage.setItem(`biz_payroll_payments_${uid}`, JSON.stringify(snapshot.payments));
        localStorage.setItem(`biz_salary_adjustments_${uid}`, JSON.stringify(snapshot.adjustments));
      } catch (e) {}
    }
    payrollSaveChainRef.current = payrollSaveChainRef.current.then(async () => {
      if (uid) {
        await persistCollection(uid, 'payroll', snapshot, 'Saving payroll');
      }
    });
    return payrollSaveChainRef.current;
  };

  const saveEmployees = async (updated: Employee[]): Promise<void> => {
    requirePermission('payroll', 'payroll changes');
    payrollRef.current = { ...payrollRef.current, employees: updated };
    setEmployees(updated);
    await persistPayroll();
  };

  const savePayrollPayments = async (updated: PayrollPayment[]): Promise<void> => {
    requirePermission('payroll', 'payroll changes');
    payrollRef.current = { ...payrollRef.current, payments: updated };
    setPayrollPayments(updated);
    await persistPayroll();
  };

  const saveSalaryAdjustments = async (updated: SalaryAdjustment[]): Promise<void> => {
    requirePermission('payroll', 'payroll changes');
    payrollRef.current = { ...payrollRef.current, adjustments: updated };
    setSalaryAdjustments(updated);
    await persistPayroll();
  };

  const saveAuditLogs = async (updated: AuditLogEntry[]): Promise<void> => {
    requirePermission('auditLog', 'changing audit logs');
    setAuditLogs(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      try {
        localStorage.setItem(`biz_audit_logs_${uid}`, JSON.stringify(updated));
      } catch (e) {}
      await persistCollection(uid, 'auditLogs', { items: updated }, 'Saving audit logs');
    }
  };

  const saveLoyaltySettings = async (updated: CustomerLoyaltySettings): Promise<void> => {
    requireAnyPermission(['customers', 'settings'], 'changing loyalty settings');
    setLoyaltySettings(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      try {
        localStorage.setItem(`biz_loyalty_settings_${uid}`, JSON.stringify(updated));
      } catch (e) {}
      await persistCollection(uid, 'loyalty', { settings: updated }, 'Saving loyalty settings');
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

  // Landing Page Auto Country-Based Language Detection for
  // unauthenticated visitors. Device Intl locale/time zone ONLY
  // (Asia/Dhaka or bn-BD -> Bangla, en-US -> English, fallback
  // English) — no external IP service. Runs only as a default:
  // a manually chosen or saved language is never overridden, and
  // the user can change language later in the app settings.
  useEffect(() => {
    if (user) return;
    try {
      if (localStorage.getItem('biz_language_manually_set') === 'true') return;
      const savedLang =
        localStorage.getItem('biz_landing_language') ||
        localStorage.getItem('biz_language');
      if (savedLang && SUPPORTED_LANGUAGES.some((l) => l.code === savedLang)) {
        setLanguageState(savedLang as Language);
        return;
      }
    } catch (e) { /* storage unavailable: fall through to detection */ }
    setLanguageState(detectedDefaults.language);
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
      // Platform owner: new-account + subscription/payment
      // request alerts synthesized live from the users and
      // requests already polled above (durable DB-trigger rows
      // carry the same ids and dedupe in the generator).
      manualNotifications: isPlatformOwner
        ? [...manualNotifications, ...buildPlatformOwnerAlerts(allUsers, subscriptionRequests, readNotificationIds)]
        : manualNotifications,
      readMap: readNotificationIds,
      formatCurrency: (amt: number) => formatCurrency(amt),
      language,
      storeId: storeOwnerId || user?.id,
    });
  }, [products, customers, sales, manualNotifications, readNotificationIds, formatCurrency, language, user?.id, storeOwnerId, isPlatformOwner, allUsers, subscriptionRequests]);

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
      id: newRecordId('log'),
      action,
      actionBn,
      userName: user ? user.ownerName : 'System',
      timestamp: new Date().toLocaleString(),
      details,
    };
    setActivityLogs((prev) => [newLog, ...prev]);
  };

  // ---- Plan enforcement (audit 19) ----
  /** Effective now for expiry: never moves backwards on this
   *  device, so rolling the clock back cannot extend a paid plan
   *  offline (clockGuard). Scope = store owner. */
  const planNow = (): number => clockEffectiveNow(storeOwnerId || user?.id || 'device');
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
    return expiry !== null && expiry < planNow();
  };
  /** Boss rule 2026-12-27: while a paid plan is active (not
   * expired/cancelled), it cannot be shifted DOWN (Premium->Pro,
   * Premium/Pro->Free) until its expiry date. Upgrading
   * (Pro->Premium) and same-plan renewal stay allowed; Premium
   * includes everything in Pro. After expiry any plan may be
   * chosen. Platform owner exempt. */
  const planRank = (plan: any): number => {
    const p = normalizePlan(plan);
    return p === 'Lifetime' ? 3 : p === 'Premium' ? 2 : p === 'Pro' ? 1 : 0;
  };
  const hasActivePaidPlan = (): boolean => {
    if (!user || isPlatformOwner || isDemoMode) return false;
    if (planRank(user.subscriptionPlan) < 1) return false;
    if (user.subscriptionStatus === 'cancelled' || user.subscriptionStatus === 'expired' || user.subscriptionStatus === 'suspended' || user.subscriptionStatus === 'blocked') return false;
    return !isPaidPlanExpired();
  };
  const downgradeBlockMessage = (targetPlan: string): string | null => {
    if (!hasActivePaidPlan()) return null;
    if (planRank(targetPlan) >= planRank(user?.subscriptionPlan)) return null;
    const expiry = user?.planExpiresAt || user?.expiryDate || user?.subscriptionExpiresAt;
    const expiryText = expiry ? new Date(expiry).toLocaleDateString() : '';
    return `Your ${normalizePlan(user?.subscriptionPlan)} plan is active${expiryText ? ` until ${expiryText}` : ''}. It cannot be shifted down to ${normalizePlan(targetPlan)} before it expires. Premium already includes all Pro features. / আপনার প্ল্যান মেয়াদ শেষ হওয়ার আগে নিচের প্ল্যানে shift করা যাবে না।`;
  };
  const isTrialExpired = (): boolean => {
    if (!user || isPlatformOwner || isDemoMode) return false;
    if (normalizePlan(user.subscriptionPlan) !== 'Free') return false;
    const startRaw = user.trialStartedAt || user.createdAt;
    if (!startRaw) return false;
    const start = new Date(startRaw).getTime();
    if (isNaN(start)) return false;
    return planNow() > start + PLAN_LIMITS.Free.trialDays * 24 * 60 * 60 * 1000;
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
      const profile = await syncSupabaseProfile(authData.user);
      if (!profile) {
        return {
          success: false,
          message:
            'Sign-in could not be completed. Your account may be suspended/blocked, or your profile could not be loaded. Please try again or contact support.',
        };
      }
      logActivity('User Logged In', 'ইউজার লগইন করেছে', cleanEmail);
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
        // Email confirmation required: Supabase created the account
        // but returned no session. Do NOT enter the app without a
        // real session (audit 17/H2) — tell the user in Bangla to
        // confirm from their inbox, then sign in. Signup fields ride
        // in auth metadata and are persisted on first login.
        setUser(null);
        setIsEmailVerified(false);
        return {
          success: true,
          requiresEmailVerification: true,
          message:
            'ইমেইলে কনফার্মেশন লিংক পাঠানো হয়েছে। দয়া করে আপনার ইমেইল ইনবক্স (স্প্যাম ফোল্ডারসহ) চেক করে লিংকে ক্লিক করে অ্যাকাউন্টটি কনফার্ম করুন, তারপর লগইন করুন।',
        };
      }

      const profileSaved = await upsertSupabaseUser({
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
      if (!profileSaved) {
        return {
          success: false,
          message:
            'Your account was created but your store profile could not be saved. Please sign in again to finish setup.',
        };
      }

      const profile = await syncSupabaseProfile(sbUser);
      if (!profile) {
        return {
          success: false,
          message:
            'Your account was created but sign-in could not be completed. Please sign in with your email and password.',
        };
      }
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
      if (!data.user || !data.session) {
        return { success: false, message: 'Login code verified but no session was created. Please try again.' };
      }
      const profile = await syncSupabaseProfile(data.user);
      if (!profile) {
        return {
          success: false,
          message:
            'Sign-in could not be completed. Your account may be suspended/blocked, or your profile could not be loaded.',
        };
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

  /** Clear every IndexedDB object store + IDB localStorage
   * fallbacks so the next account on this browser inherits
   * nothing (offline collections and the sync queue included). */
  const clearIndexedDb = async (): Promise<void> => {
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('idb_fallback_') || key.startsWith('biz_sync_queue_'))) {
          keys.push(key);
        }
      }
      keys.forEach((key) => localStorage.removeItem(key));
    } catch (e) {}
    if (typeof indexedDB === 'undefined') return;
    await new Promise<void>((resolve) => {
      try {
        const request = indexedDB.open('YearInvo_OfflineDB');
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
        request.onsuccess = () => {
          const db = request.result;
          try {
            const storeNames = Array.from(db.objectStoreNames);
            if (!storeNames.length) {
              db.close();
              resolve();
              return;
            }
            const tx = db.transaction(storeNames, 'readwrite');
            storeNames.forEach((name) => tx.objectStore(name).clear());
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => {
              db.close();
              resolve();
            };
          } catch (e) {
            try { db.close(); } catch (err) {}
            resolve();
          }
        };
      } catch (e) {
        resolve();
      }
    });
  };

  const logout = async (): Promise<void> => {
    // Explicit logout: drop the offline-restore cache first so
    // the SIGNED_OUT offline guard cannot resurrect this session.
    offlineRestoredRef.current = false;
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('biz_cached_profile_')) keys.push(key);
      }
      keys.forEach((key) => localStorage.removeItem(key));
    } catch (e) {}
    try {
      await supabase.auth.signOut();
    } catch (sbErr) {
      console.warn('Supabase signOut notice:', sbErr);
    }
    await clearIndexedDb();
    initialTabForUserRef.current = null;
    setCloudSyncError(null);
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
    setActivityLogs([]);
    setLoyaltySettings({
      enabled: true,
      pointsPerAmount: 1,
      spendingAmountUnit: 100,
      pointRedemptionValue: 1,
      minPointsToRedeem: 50,
    });
    setGlobalSearch('');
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
    logActivity('User Logged Out', 'ইউজার লগআউট করেছে');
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
  const persistOwnedPlans = async (
    targetUserId: string,
    plans: SubscriptionPlan[]
  ): Promise<boolean> => {
    const ok = await updateSupabaseStoreSettings(targetUserId, {
      ownedPlans: plans.map((plan) => normalizePlan(plan)),
    }).catch(() => false);
    if (!ok) reportCloudError('Saving owned plans');
    return ok;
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
    updateSupabaseUserProfile(userId, { role: newRole })
      .then((ok) => {
        if (!ok) reportCloudError('Saving user role');
      })
      .catch((e) => reportCloudError('Saving user role', e));
    logActivity('Updated User Role', 'ইউজারর রোল পরিবর্তন করা হয়েছে', `${userId} -> ${newRole}`);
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
      reportCloudError('Suspending user');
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
    logActivity('Suspended User Account', 'ইউজার স্থগিত করা হয়েছে', userId);
  };

  const activateUser = async (userId: string) => {
    if (!requirePlatform('activateUser')) return;
    const ok = await updateSupabaseUserStatus(userId, 'active');
    if (!ok) {
      reportCloudError('Activating user');
      return;
    }
    setAllUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, status: 'active' } : u))
    );
    if (user && user.id === userId) {
      setAccountBlocked(null);
    }
    logActivity('Activated User Account', 'ইউজার সক্রিয় করা হয়েছে', userId);
  };

  const blockUser = async (userId: string) => {
    if (!requirePlatform('blockUser')) return;
    const ok = await updateSupabaseUserStatus(userId, 'blocked');
    if (!ok) {
      reportCloudError('Blocking user');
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
    logActivity('Blocked User Account', 'ইউজারর অ্যাকাউন্ট ব্লক করা হয়েছে', userId);
  };

  const unblockUser = async (userId: string) => {
    if (!requirePlatform('unblockUser')) return;
    const ok = await updateSupabaseUserStatus(userId, 'active');
    if (!ok) {
      reportCloudError('Unblocking user');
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

  const deleteUser = async (userId: string, confirmEmail?: string) => {
    if (!requirePlatform('deleteUser')) return;
    const target = allUsers.find((u) => u.id === userId);
    // Keeper accounts can never be deleted (Boss, 2027-01-02).
    if (target && (isProtectedAccountEmail(target.email) || target.role === 'PlatformOwner')) {
      reportCloudError('Deleting user', 'Protected account cannot be deleted.');
      return;
    }
    if (user && user.id === userId) return;
    const ok = await deleteSupabaseUserRow(userId, confirmEmail ?? target?.email);
    if (!ok) {
      reportCloudError('Deleting user');
      return;
    }
    setAllUsers((prev) => prev.filter((u) => u.id !== userId));
    if (user && user.id === userId) {
      supabase.auth.signOut().catch(() => {});
      setUser(null);
    }
    // RPC path also deletes the auth.users identity server-side;
    // pre-migration fallback deletes profile + store data only.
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
    })
      .then((ok) => {
        if (!ok) reportCloudError('Saving user profile');
      })
      .catch((e) => reportCloudError('Saving user profile', e));
    logActivity('Updated User Profile', 'ইউজারর তথ্য পরিবর্তন করা হয়েছে', userId);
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
      reportCloudError('Loading users', e);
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
            if (error) reportCloudError('Sending password reset email', error.message);
          },
          (err) => reportCloudError('Sending password reset email', err)
        );
    } else {
      reportCloudError('Sending password reset email', 'No email found for this user.');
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

  // ---- Subscription helpers ----
  /** Expected price for a plan/cycle in the request's currency. */
  const expectedPlanAmount = (
    plan: SubscriptionPlan,
    cycle: BillingCycle,
    region?: string,
    currency?: string
  ): number => {
    const isBd = region === 'bangladesh' || (currency || '').toUpperCase() === 'BDT';
    const pricing = calculatePlanPricing(
      normalizePlan(plan),
      cycle,
      isBd,
      currency || (isBd ? 'BDT' : 'USD'),
      exchangeRates,
      language
    );
    return pricing.displayTotal;
  };
  const amountMatchesPlan = (
    amount: number,
    plan: SubscriptionPlan,
    cycle: BillingCycle,
    region?: string,
    currency?: string
  ): boolean => {
    if (normalizePlan(plan) === 'Free') return true;
    const expected = expectedPlanAmount(plan, cycle, region, currency);
    if (!expected) return amount > 0;
    // Manual mobile-money payments must cover the plan price;
    // allow tiny rounding differences only.
    return amount >= expected - Math.max(1, expected * 0.01);
  };
  const normalizeTrxId = (value?: string) =>
    String(value || '').trim().toUpperCase().replace(/[\s-]/g, '');
  /** Another request already using this TrxID (approved or pending). */
  const duplicateTrxRequest = (trxId: string | undefined, exceptId?: string) => {
    const normalized = normalizeTrxId(trxId);
    if (!normalized) return undefined;
    return subscriptionRequests.find(
      (r) =>
        r.id !== exceptId &&
        normalizeTrxId(r.transactionId) === normalized &&
        (r.status === 'approved' || r.status === 'pending')
    );
  };
  /** Renewal/upgrade expiry: remaining paid days carry over —
   * the new cycle starts from the later of now and current expiry. */
  const renewalExpiry = (
    target: UserProfile | null | undefined,
    plan: SubscriptionPlan,
    cycle: BillingCycle
  ): string | undefined => {
    if (plan === 'Lifetime' || plan === 'Free') return undefined;
    const currentExpiry =
      target?.planExpiresAt || target?.expiryDate || target?.subscriptionExpiresAt;
    const currentPlan = target ? normalizePlan(target.subscriptionPlan) : 'Free';
    const base =
      currentExpiry &&
      currentPlan !== 'Free' &&
      currentPlan !== 'Lifetime' &&
      new Date(currentExpiry).getTime() > Date.now()
        ? currentExpiry
        : new Date().toISOString();
    return calculateSubscriptionExpiry(base, cycle);
  };
  const ownedPlansWith = (
    target: UserProfile | null | undefined,
    plan: SubscriptionPlan
  ): SubscriptionPlan[] => {
    const existing =
      Array.isArray(target?.ownedPlans) && target.ownedPlans.length > 0
        ? target.ownedPlans.map((p) => normalizePlan(p))
        : [target ? normalizePlan(target.subscriptionPlan) : 'Free'];
    const set = new Set<SubscriptionPlan>([...existing, plan, 'Free']);
    if (plan === 'Premium') set.add('Pro');
    return Array.from(set);
  };

  const updateUserPlan = async (userId: string, rawNewPlan: SubscriptionPlan, billingPeriod: BillingCycle = 'monthly') => {
    if (!requirePlatform('updateUserPlan')) return;
    const newPlan = normalizePlan(rawNewPlan);
    const startDate = new Date().toISOString();
    const targetUser = allUsers.find((u) => isMatchingUser(u, userId)) || (isMatchingUser(user, userId) ? user : null);
    const expiryDate = renewalExpiry(targetUser, newPlan, billingPeriod);
    const newOwnedPlans = ownedPlansWith(targetUser, newPlan);

    const ok = await updateSupabaseUserPlan(
      targetUser?.id || userId,
      newPlan,
      'active',
      expiryDate,
      targetUser?.email
    ).catch(() => false);
    if (!ok) {
      reportCloudError('Updating user plan');
      return;
    }
    await persistOwnedPlans(targetUser?.id || userId, newOwnedPlans);

    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, userId)
          ? {
              ...u,
              subscriptionPlan: newPlan,
              subscriptionStatus: 'active',
              startDate,
              expiryDate,
              planExpiresAt: expiryDate,
              subscriptionExpiresAt: expiryDate,
              billingPeriod,
              pendingPlan: undefined,
              ownedPlans: newOwnedPlans,
            }
          : u
      )
    );
    if (user && isMatchingUser(user, userId)) {
      setUser({
        ...user,
        subscriptionPlan: newPlan,
        subscriptionStatus: 'active',
        startDate,
        expiryDate,
        planExpiresAt: expiryDate,
        subscriptionExpiresAt: expiryDate,
        billingPeriod,
        pendingPlan: undefined,
        ownedPlans: newOwnedPlans,
      });
    }
    logActivity('Directly Updated User Plan', 'ইউজারর প্ল্যান রেনু/আপগ্রেড করা হয়েছে', `${userId} -> ${newPlan}`);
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
    const { userId, billingPeriod, paymentMethod, paymentProvider, transactionId } = params;
    const plan = normalizePlan(params.plan);
    const startDate = new Date().toISOString();
    const targetUser = allUsers.find((u) => isMatchingUser(u, userId)) || (isMatchingUser(user, userId) ? user : null);
    const expiryDate = renewalExpiry(targetUser, plan, billingPeriod);
    const newOwnedPlans = ownedPlansWith(targetUser, plan);

    if (
      params.amount !== undefined &&
      !amountMatchesPlan(params.amount, plan, billingPeriod, params.paymentRegion, params.currency)
    ) {
      reportCloudError(
        'Activating subscription',
        `Amount ${params.amount} does not cover the ${plan} ${billingPeriod} price (${expectedPlanAmount(plan, billingPeriod, params.paymentRegion, params.currency)} ${params.currency || ''}).`
      );
      return;
    }
    const dup = duplicateTrxRequest(transactionId);
    if (dup) {
      reportCloudError(
        'Activating subscription',
        `Transaction ID ${transactionId} was already used on request ${dup.id}.`
      );
      return;
    }

    const ok = await updateSupabaseUserPlan(
      targetUser?.id || userId,
      plan,
      'active',
      expiryDate,
      targetUser?.email
    ).catch(() => false);
    if (!ok) {
      reportCloudError('Activating subscription');
      return;
    }
    await persistOwnedPlans(targetUser?.id || userId, newOwnedPlans);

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
    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, userId, targetUser?.email)
          ? {
              ...u,
              subscriptionPlan: plan,
              subscriptionStatus: 'active',
              startDate,
              expiryDate,
              planExpiresAt: expiryDate,
              subscriptionExpiresAt: expiryDate,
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
      setUser({
        ...user,
        subscriptionPlan: plan,
        subscriptionStatus: 'active',
        startDate,
        expiryDate,
        planExpiresAt: expiryDate,
        subscriptionExpiresAt: expiryDate,
        billingPeriod,
        transactionId,
        paymentMethod: paymentMethod || paymentProvider,
        pendingPlan: undefined,
        ownedPlans: newOwnedPlans,
      });
    }
    const notif: AppNotification = {
      id: newRecordId('notif'),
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
    notifyUser(targetUser?.id || userId, notif);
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
    // Staff act for the store: the subscription belongs to the
    // store owner, never to a staff shadow account.
    if (user.storeOwnerId && !isPlatformOwner) {
      requirePermission('subscription', 'requesting a subscription');
    }
    const requestedPlan = normalizePlan(data.requestedPlan || 'Pro');
    const downgradeBlock = downgradeBlockMessage(requestedPlan);
    if (downgradeBlock) {
      throw new Error(downgradeBlock);
    }
    if (requestedPlan === 'Free') {
      throw new Error('Free plan does not need a payment request. Use plan switch instead.');
    }
    const trxId = data.transactionId ? String(data.transactionId).trim() : '';
    if ((data.paymentRegion || 'bangladesh') === 'bangladesh' && !trxId) {
      throw new Error('Please enter the Transaction ID from your payment so it can be verified.');
    }
    if (!amountMatchesPlan(data.amount, requestedPlan, data.billingCycle, data.paymentRegion, data.currency)) {
      throw new Error(
        `Amount does not cover the ${requestedPlan} ${data.billingCycle} price (${expectedPlanAmount(requestedPlan, data.billingCycle, data.paymentRegion, data.currency)} ${data.currency || ''}).`
      );
    }
    const dup = duplicateTrxRequest(trxId);
    if (dup) {
      throw new Error('This Transaction ID has already been submitted. Please check and try again.');
    }
    const targetUid = storeOwnerId || user.id;
    const alreadyPending = subscriptionRequests.find(
      (r) =>
        isMatchingUser({ id: r.userId, email: r.userEmail }, targetUid, user.email) &&
        r.status === 'pending' &&
        normalizePlan(r.requestedPlan) === requestedPlan
    );
    if (alreadyPending) {
      throw new Error(`A ${requestedPlan} request is already pending approval.`);
    }
    const generatedId = newRecordId('sub_req');

    const createdId = await createSupabaseSubscriptionRequest({
      id: generatedId,
      userId: targetUid,
      userEmail: user.email || '',
      userName: user.ownerName || user.fullName || 'Merchant',
      brandName: user.brandName || user.storeName || 'My Store',
      currentPlan: normalizePlan(user.subscriptionPlan),
      requestedPlan,
      billingCycle: data.billingCycle || 'monthly',
      paymentMethod: data.paymentMethod || 'Manual',
      paymentProvider: data.paymentProvider || data.paymentMethod || 'Manual',
      paymentRegion: data.paymentRegion || 'bangladesh',
      transactionId: trxId,
      amount: typeof data.amount === 'number' ? data.amount : 0,
      currency: data.currency || (data.paymentRegion === 'bangladesh' ? 'BDT' : 'USD'),
      status: 'pending',
    }).catch(() => null);
    if (!createdId) {
      throw new Error('Could not submit your payment request. Please check your connection and try again.');
    }

    // Mark the STORE owner's status pending (current plan stays
    // active until approval). Only the owner/platform can write
    // that row from here; staff submissions surface the limit.
    if (targetUid === user.id || isPlatformOwner) {
      const { error } = await supabase
        .from('users')
        .update({ subscription_status: 'pending', updated_at: new Date().toISOString() })
        .eq('id', targetUid);
      if (error) reportCloudError('Marking subscription pending', error.message);
    }

    const updatedUser: UserProfile = {
      ...user,
      pendingPlan: requestedPlan,
      subscriptionStatus: 'pending',
    };
    setUser(updatedUser);
    setAllUsers((prev) => prev.map((u) => (u.id === targetUid ? { ...u, pendingPlan: requestedPlan, subscriptionStatus: 'pending' } : u)));

    const newReq: SubscriptionRequest = {
      id: createdId,
      userId: targetUid,
      userName: user.ownerName || user.fullName || 'Merchant',
      userEmail: user.email || '',
      brandName: user.brandName || user.storeName || 'My Store',
      currentPlan: normalizePlan(user.subscriptionPlan),
      requestedPlan,
      billingCycle: data.billingCycle || 'monthly',
      paymentMethod: data.paymentMethod || 'Manual',
      paymentProvider: data.paymentProvider || data.paymentMethod || 'Manual',
      paymentRegion: data.paymentRegion || 'bangladesh',
      currency: data.currency || (data.paymentRegion === 'bangladesh' ? 'BDT' : 'USD'),
      transactionId: trxId,
      amount: typeof data.amount === 'number' ? data.amount : 0,
      status: 'pending',
      requestDate: new Date().toISOString(),
      billingPeriod: data.billingCycle || 'monthly',
    };
    setSubscriptionRequests((prev) => [newReq, ...prev.filter((r) => r.id !== createdId)]);

    const notif: AppNotification = {
      id: newRecordId('notif'),
      title: 'Subscription Request Pending',
      titleBn: 'সাবস্ক্রিপশন আবেদন পেন্ডিং রয়েছে',
      message: `Your request for the ${requestedPlan} Plan has been submitted and is pending approval by the platform owner.`,
      messageBn: `আপনার ${requestedPlan} প্ল্যানের আবেদনটি সফলভাবে জমা হয়েছে এবং ওনার প্যানেলের অ্যাপ্রুভালের অপেক্ষায় পেন্ডিং রয়েছে।`,
      type: 'subscription',
      priority: 'info',
      date: new Date().toISOString().split('T')[0],
      read: false,
      linkTab: 'subscription',
    };
    addManualNotification(notif);
    logActivity('Requested Subscription Upgrade', 'সাবস্ক্রিপশন আপগ্রেড আবেদন করা হয়েছে', requestedPlan);
    return true;
  };

  const approveSubscriptionRequest = async (requestId: string): Promise<void> => {
    if (!requirePlatform('approveSubscriptionRequest')) return;
    const req = subscriptionRequests.find((r) => r.id === requestId);
    if (!req) return;
    if (req.status !== 'pending') {
      reportCloudError('Approving subscription request', `Request is already ${req.status}.`);
      return;
    }
    const requestedPlan = normalizePlan(req.requestedPlan);
    const billingPeriod = req.billingCycle || req.billingPeriod || 'monthly';
    if (!amountMatchesPlan(Number(req.amount) || 0, requestedPlan, billingPeriod, req.paymentRegion, req.currency)) {
      reportCloudError(
        'Approving subscription request',
        `Paid amount ${req.amount} ${req.currency || ''} does not cover the ${requestedPlan} ${billingPeriod} price (${expectedPlanAmount(requestedPlan, billingPeriod, req.paymentRegion, req.currency)} ${req.currency || ''}). Request left pending.`
      );
      return;
    }
    const dup = duplicateTrxRequest(req.transactionId, req.id);
    if (dup) {
      reportCloudError(
        'Approving subscription request',
        `Transaction ID ${req.transactionId} was already used on request ${dup.id}. Request left pending.`
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const ownerIdentifier = user?.email || user?.ownerName || 'Owner';
    const targetUser = allUsers.find((u) => isMatchingUser(u, req.userId, req.userEmail)) || (isMatchingUser(user, req.userId, req.userEmail) ? user : null);
    const targetId = targetUser?.id || req.userId;
    // Remaining paid days carry over on renewal/upgrade.
    const expiryDate = renewalExpiry(targetUser, requestedPlan, billingPeriod);
    const newOwnedPlans = ownedPlansWith(targetUser, requestedPlan);

    const planOk = await updateSupabaseUserPlan(
      targetId,
      requestedPlan,
      'active',
      expiryDate,
      req.userEmail
    ).catch(() => false);
    if (!planOk) {
      reportCloudError('Approving subscription request', 'Plan update failed in the database. Request left pending.');
      return;
    }
    const statusOk = await updateSupabaseSubscriptionRequestStatus(requestId, 'approved', {
      approvedBy: ownerIdentifier,
      startDate: nowIso,
      ...(expiryDate ? { expiryDate } : {}),
    }).catch(() => false);
    if (!statusOk) {
      reportCloudError('Approving subscription request', 'Plan was updated but the request status could not be saved.');
      return;
    }
    await persistOwnedPlans(targetId, newOwnedPlans);

    setSubscriptionRequests((prev) =>
      prev.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: 'approved',
              reviewedDate: nowIso,
              approvedBy: ownerIdentifier,
              startDate: nowIso,
              expiryDate,
            }
          : r
      )
    );
    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, req.userId, req.userEmail)
          ? {
              ...u,
              subscriptionPlan: requestedPlan,
              subscriptionStatus: 'active',
              startDate: nowIso,
              expiryDate,
              planExpiresAt: expiryDate,
              subscriptionExpiresAt: expiryDate,
              billingPeriod,
              transactionId: req.transactionId || u.transactionId,
              paymentMethod: req.paymentMethod || req.paymentProvider || u.paymentMethod,
              pendingPlan: undefined,
              ownedPlans: newOwnedPlans,
            }
          : u
      )
    );
    if (user && isMatchingUser(user, req.userId, req.userEmail)) {
      setUser({
        ...user,
        subscriptionPlan: requestedPlan,
        subscriptionStatus: 'active',
        startDate: nowIso,
        expiryDate,
        planExpiresAt: expiryDate,
        subscriptionExpiresAt: expiryDate,
        billingPeriod,
        transactionId: req.transactionId || user.transactionId,
        paymentMethod: req.paymentMethod || req.paymentProvider || user.paymentMethod,
        pendingPlan: undefined,
        ownedPlans: newOwnedPlans,
      });
    }
    const notif: AppNotification = {
      id: newRecordId('notif'),
      title: 'Subscription Plan Activated!',
      titleBn: 'সাবস্ক্রিপশন প্ল্যান সক্রিয় হয়েছে!',
      message: `Your request for the ${requestedPlan} Plan has been reviewed and APPROVED by the owner.`,
      messageBn: `আপনার ${requestedPlan} প্ল্যানের আবেদনটি ওনার প্যানেল থেকে অ্যাপ্রুভাল করা হয়েছে এবং ফিচারগুলো সক্রিয় করা হয়েছে!`,
      type: 'subscription',
      priority: 'info',
      date: new Date().toISOString().split('T')[0],
      read: false,
      linkTab: 'subscription',
    };
    notifyUser(targetId, notif);
    logActivity('Approved Subscription Request', 'সাবস্ক্রিপশন আবেদন অ্যাপ্রুভাল করা হয়েছে', req.userEmail || req.userId);
  };

  /** Shared revoke: paid plan removed, back to Free/cancelled,
   * owned paid plans dropped so plan-switch cannot resurrect it. */
  const revokeSubscription = async (
    targetId: string,
    targetEmail: string | undefined,
    ownerIdentifier: string
  ): Promise<boolean> => {
    const ok = await updateSupabaseUserPlan(targetId, 'Free', 'cancelled', undefined, targetEmail).catch(
      () => false
    );
    if (!ok) {
      reportCloudError('Cancelling subscription');
      return false;
    }
    await persistOwnedPlans(targetId, ['Free']);
    const nowIso = new Date().toISOString();
    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, targetId, targetEmail)
          ? {
              ...u,
              subscriptionPlan: 'Free',
              subscriptionStatus: 'cancelled',
              pendingPlan: undefined,
              expiryDate: undefined,
              planExpiresAt: undefined,
              subscriptionExpiresAt: undefined,
              ownedPlans: ['Free'],
              cancelledAt: nowIso,
              cancelledBy: ownerIdentifier,
            }
          : u
      )
    );
    if (user && isMatchingUser(user, targetId, targetEmail)) {
      setUser({
        ...user,
        subscriptionPlan: 'Free',
        subscriptionStatus: 'cancelled',
        pendingPlan: undefined,
        expiryDate: undefined,
        planExpiresAt: undefined,
        subscriptionExpiresAt: undefined,
        ownedPlans: ['Free'],
        cancelledAt: nowIso,
        cancelledBy: ownerIdentifier,
      });
    }
    return true;
  };

  const cancelSubscriptionRequest = async (requestId: string, notes?: string): Promise<void> => {
    if (!requirePlatform('cancelSubscriptionRequest')) return;
    const req = subscriptionRequests.find((r) => r.id === requestId);
    if (!req) return;
    const ownerIdentifier = user?.ownerName || user?.email || 'Owner';
    const targetUser = allUsers.find((u) => isMatchingUser(u, req.userId, req.userEmail));
    const targetId = targetUser?.id || req.userId;

    const statusOk = await updateSupabaseSubscriptionRequestStatus(requestId, 'cancelled', {
      approvedBy: ownerIdentifier,
      notes,
    }).catch(() => false);
    if (!statusOk) {
      reportCloudError('Cancelling subscription request');
      return;
    }
    setSubscriptionRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: 'cancelled', notes } : r))
    );

    if (req.status === 'approved') {
      // Cancelling an approved request revokes the subscription.
      const revoked = await revokeSubscription(targetId, req.userEmail, ownerIdentifier);
      if (!revoked) return;
    } else {
      // Cancelling a pending request must NOT downgrade the
      // merchant: their current plan stays exactly as it was.
      const { error } = await supabase
        .from('users')
        .update({ subscription_status: 'active', updated_at: new Date().toISOString() })
        .eq('id', targetId);
      if (error) reportCloudError('Restoring subscription status', error.message);
      setAllUsers((prev) =>
        prev.map((u) =>
          isMatchingUser(u, req.userId, req.userEmail)
            ? { ...u, subscriptionStatus: 'active', pendingPlan: undefined }
            : u
        )
      );
      if (user && isMatchingUser(user, req.userId, req.userEmail)) {
        setUser({ ...user, subscriptionStatus: 'active', pendingPlan: undefined });
      }
    }
    const notif: AppNotification = {
      id: newRecordId('notif'),
      title: req.status === 'approved' ? 'Subscription Plan Cancelled' : 'Subscription Request Cancelled',
      titleBn: 'সাবস্ক্রিপশন বাতিল করা হয়েছে',
      message:
        req.status === 'approved'
          ? `Your ${req.requestedPlan || req.currentPlan} Plan subscription has been cancelled.`
          : `Your pending ${req.requestedPlan} Plan request has been cancelled. Your current plan is unchanged.`,
      messageBn: `আপনার ${req.requestedPlan || req.currentPlan} প্ল্যানটি বাতিল করা হয়েছে।`,
      type: 'subscription',
      priority: 'info',
      date: new Date().toISOString().split('T')[0],
      read: false,
      linkTab: 'subscription',
    };
    notifyUser(targetId, notif);
  };

  const cancelUserSubscription = async (userId: string, notes?: string): Promise<void> => {
    if (!requirePlatform('cancelUserSubscription')) return;
    const targetUser = allUsers.find((u) => isMatchingUser(u, userId)) || (isMatchingUser(user, userId) ? user : null);
    if (!targetUser) return;
    const ownerIdentifier = user?.ownerName || user?.email || 'Owner';
    const targetId = targetUser.id || userId;

    const userReqs = subscriptionRequests.filter(
      (r) =>
        isMatchingUser({ id: r.userId, email: r.userEmail }, userId, targetUser.email) &&
        (r.status === 'approved' || r.status === 'pending')
    );
    for (const req of userReqs) {
      const ok = await updateSupabaseSubscriptionRequestStatus(req.id, 'cancelled', {
        approvedBy: ownerIdentifier,
        notes,
      }).catch(() => false);
      if (!ok) {
        reportCloudError('Cancelling subscription', `Request ${req.id} could not be cancelled.`);
        return;
      }
    }
    setSubscriptionRequests((prev) =>
      prev.map((r) =>
        userReqs.some((req) => req.id === r.id) ? { ...r, status: 'cancelled', notes } : r
      )
    );
    await revokeSubscription(targetId, targetUser.email, ownerIdentifier);
  };

  const rejectSubscriptionRequest = async (requestId: string, notes?: string): Promise<void> => {
    if (!requirePlatform('rejectSubscriptionRequest')) return;
    const req = subscriptionRequests.find((r) => r.id === requestId);
    if (!req) return;
    if (req.status !== 'pending') {
      reportCloudError('Rejecting subscription request', `Request is already ${req.status}.`);
      return;
    }
    const statusOk = await updateSupabaseSubscriptionRequestStatus(requestId, 'rejected', {
      approvedBy: user?.email || user?.ownerName || 'Owner',
      notes,
    }).catch(() => false);
    if (!statusOk) {
      reportCloudError('Rejecting subscription request');
      return;
    }
    const targetUser = allUsers.find((u) => isMatchingUser(u, req.userId, req.userEmail));
    const targetId = targetUser?.id || req.userId;
    // Current plan stays; only the pending marker clears (unless
    // another request is still pending for this merchant).
    const otherPending = subscriptionRequests.some(
      (r) =>
        r.id !== requestId &&
        r.status === 'pending' &&
        isMatchingUser({ id: r.userId, email: r.userEmail }, req.userId, req.userEmail)
    );
    if (!otherPending) {
      const { error } = await supabase
        .from('users')
        .update({ subscription_status: 'active', updated_at: new Date().toISOString() })
        .eq('id', targetId);
      if (error) reportCloudError('Restoring subscription status', error.message);
    }
    setSubscriptionRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: 'rejected', notes } : r))
    );
    if (!otherPending) {
      setAllUsers((prev) =>
        prev.map((u) =>
          isMatchingUser(u, req.userId, req.userEmail)
            ? { ...u, subscriptionStatus: 'active', pendingPlan: undefined }
            : u
        )
      );
      if (user && isMatchingUser(user, req.userId, req.userEmail)) {
        setUser({ ...user, subscriptionStatus: 'active', pendingPlan: undefined });
      }
    }
    const notif: AppNotification = {
      id: newRecordId('notif'),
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
    notifyUser(targetId, notif);
    logActivity('Rejected Subscription Request', 'সাবস্ক্রিপশন আবেদন প্রত্যাখ্যান করা হয়েছে', req.userEmail || req.userId);
  };

  const switchActivePlan = async (rawTargetPlan: SubscriptionPlan): Promise<boolean> => {
    if (!user) return false;
    if (user.storeOwnerId && !isPlatformOwner) {
      requirePermission('subscription', 'switching the store plan');
    }
    const targetPlan = normalizePlan(rawTargetPlan);
    const downgradeBlock = downgradeBlockMessage(targetPlan);
    if (downgradeBlock) {
      reportCloudError('Switching plan', downgradeBlock);
      return false;
    }
    const owned = ownedPlansWith(user, normalizePlan(user.subscriptionPlan));
    if (!isPlatformOwner && targetPlan !== 'Free' && !owned.includes(targetPlan)) {
      reportCloudError('Switching plan', `The ${targetPlan} plan is not owned by this store.`);
      return false;
    }
    // An expired/cancelled paid plan cannot be switched back on;
    // it must be renewed through a new payment request.
    if (
      !isPlatformOwner &&
      targetPlan !== 'Free' &&
      targetPlan !== 'Lifetime' &&
      (isPaidPlanExpired() ||
        // Currently on Free after a switch: the paid expiry still
        // governs whether the paid plan can be switched back on.
        (planExpiryTime() !== null && planExpiryTime()! < planNow()) ||
        user.subscriptionStatus === 'cancelled' ||
        user.subscriptionStatus === 'expired')
    ) {
      reportCloudError(
        'Switching plan',
        `The ${targetPlan} plan has expired or was cancelled. Please renew to reactivate it.`
      );
      return false;
    }
    const newOwnedPlans = ownedPlansWith(user, targetPlan);
    const targetId = storeOwnerId || user.id;

    // Persist first (store owner's settings); on failure keep
    // the current plan instead of showing a phantom switch.
    if (!isDemoMode) {
      const ok = await updateSupabaseStoreSettings(targetId, {
        activePlan: targetPlan,
      }).catch(() => false);
      if (!ok) {
        reportCloudError('Switching plan');
        return false;
      }
      if (isPlatformOwner) {
        const planOk = await updateSupabaseUserPlan(
          targetId,
          targetPlan,
          'active',
          targetPlan === 'Free' || targetPlan === 'Lifetime'
            ? undefined
            : user.planExpiresAt || user.expiryDate,
          user.email
        ).catch(() => false);
        if (!planOk) reportCloudError('Switching plan');
      }
    }

    const updatedUser: UserProfile = {
      ...user,
      subscriptionPlan: targetPlan,
      subscriptionStatus: 'active',
      pendingPlan: undefined,
      ownedPlans: newOwnedPlans,
      // Switching to Free keeps the paid expiry so switching back
      // within the paid period still works.
    };
    setUser(updatedUser);
    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, targetId, user.email)
          ? { ...u, subscriptionPlan: targetPlan, subscriptionStatus: 'active', pendingPlan: undefined, ownedPlans: newOwnedPlans }
          : u
      )
    );
    logActivity('Switched Active Subscription Plan', 'অ্যাক্টিভ সাবস্ক্রিপশন প্ল্যান পরিবর্তন করা হয়েছে', `${user.subscriptionPlan} -> ${targetPlan}`);
    const notif: AppNotification = {
      id: newRecordId('notif'),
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
    if (user.storeOwnerId && !isPlatformOwner) {
      requirePermission('subscription', 'cancelling a subscription request');
    }
    const targetId = storeOwnerId || user.id;
    const userPendingReqs = subscriptionRequests.filter(
      (r) =>
        isMatchingUser({ id: r.userId, email: r.userEmail }, targetId, user.email) &&
        r.status === 'pending'
    );
    if (!userPendingReqs.length) return false;
    for (const req of userPendingReqs) {
      const ok = await updateSupabaseSubscriptionRequestStatus(req.id, 'cancelled', {
        notes: 'Cancelled by user',
      }).catch(() => false);
      if (!ok) {
        reportCloudError('Cancelling pending request');
        return false;
      }
    }
    setSubscriptionRequests((prev) =>
      prev.map((r) =>
        userPendingReqs.some((req) => req.id === r.id) ? { ...r, status: 'cancelled' } : r
      )
    );
    // Current plan is unchanged; status returns to active (or
    // expired if the paid period already ran out).
    const restoredStatus = isPaidPlanExpired() ? 'expired' : 'active';
    if (targetId === user.id || isPlatformOwner) {
      const { error } = await supabase
        .from('users')
        .update({ subscription_status: restoredStatus, updated_at: new Date().toISOString() })
        .eq('id', targetId);
      if (error) reportCloudError('Restoring subscription status', error.message);
    }
    setUser({ ...user, subscriptionStatus: restoredStatus as UserProfile['subscriptionStatus'], pendingPlan: undefined });
    setAllUsers((prev) =>
      prev.map((u) =>
        isMatchingUser(u, targetId, user.email)
          ? { ...u, subscriptionStatus: restoredStatus as UserProfile['subscriptionStatus'], pendingPlan: undefined }
          : u
      )
    );
    return true;
  };

  const updateProfile = async (data: Partial<UserProfile>) => {
    if (!user) return;
    if (
      data.subscriptionPlan &&
      normalizePlan(data.subscriptionPlan) === 'Free' &&
      normalizePlan(user.subscriptionPlan) !== 'Free' &&
      Object.keys(data).length === 1
    ) {
      await switchActivePlan('Free');
      return;
    }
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
    // Persist profile fields to Supabase. A staff member's brand
    // name is the store's, so it is never written to their own
    // (shadow) users row — it goes through store settings below.
    const setupComplete = Boolean(
      updated.brandName?.trim() && !['my store','your store name'].includes(updated.brandName.trim().toLowerCase()) &&
      updated.businessType?.trim() && updated.businessType.trim().toLowerCase() !== 'general retail & grocery' &&
      updated.mobile?.trim() && updated.storeAddress?.trim()
    );
    if (setupComplete) updated.storeSetupComplete = true;
    setUser({ ...updated });
    cacheProfile(updated);
    const profileOk = await updateSupabaseUserProfile(user.id, {
      ownerName: data.ownerName,
      brandName: user.storeOwnerId ? undefined : data.brandName,
      mobile: data.mobile,
      email: data.email,
      businessType: data.businessType,
    }).catch(() => false);
    if (!profileOk) reportCloudError('Saving profile');
    if (data.brandName && user.storeOwnerId) {
      updateSettings({ brandName: data.brandName });
    }
    // Awaited + mirrored: refresh/relogin must never re-ask Store
    // Setup after it was completed once (Boss 2026-12-31). The
    // mirror also survives a column write landing late.
    const settingsOk = await updateSupabaseStoreSettings(user.id, {
      profile: {
        ...(data.ownerName ? { ownerName: data.ownerName } : {}),
        ...(data.brandName ? { brandName: data.brandName } : {}),
        ...(data.businessType ? { businessType: data.businessType } : {}),
        ...(data.mobile ? { mobile: data.mobile } : {}),
        ...(data.country ? { country: data.country } : {}),
        ...(data.timeZone ? { timeZone: data.timeZone } : {}),
        ...(data.storeAddress !== undefined ? { storeAddress: data.storeAddress } : {}),
        ...(data.preferredLanguage ? { preferredLanguage: data.preferredLanguage } : {}),
        ...(setupComplete ? { storeSetupComplete: true } : {}),
        ...(processedData.photoUrl && processedData.photoUrl.length < 200000
          ? { photoUrl: processedData.photoUrl }
          : {}),
      },
    }).catch(() => false);
    if (!settingsOk) reportCloudError('Saving profile settings');
    if (!profileOk && !settingsOk) throw new Error('Could not save profile');
    logActivity('Updated Profile', 'প্রোফাইল আপডেট করা হয়েছে');
  };

  const updateUser = async (data: Partial<UserProfile>) => {
    if (!user) return;
    if (
      data.subscriptionPlan &&
      normalizePlan(data.subscriptionPlan) === 'Free' &&
      normalizePlan(user.subscriptionPlan) !== 'Free' &&
      Object.keys(data).length === 1
    ) {
      await switchActivePlan('Free');
      return;
    }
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
    const setupComplete = Boolean(
      updated.brandName?.trim() && !['my store','your store name'].includes(updated.brandName.trim().toLowerCase()) &&
      updated.businessType?.trim() && updated.businessType.trim().toLowerCase() !== 'general retail & grocery' &&
      updated.mobile?.trim() && updated.storeAddress?.trim()
    );
    if (setupComplete) updated.storeSetupComplete = true;
    setUser({ ...updated });
    cacheProfile(updated);
    const profileOk = await updateSupabaseUserProfile(user.id, {
      ownerName: data.ownerName,
      brandName: user.storeOwnerId ? undefined : data.brandName,
      mobile: data.mobile,
      email: data.email,
      businessType: data.businessType,
    }).catch(() => false);
    if (!profileOk) reportCloudError('Saving profile');
    if (data.brandName && user.storeOwnerId) {
      updateSettings({ brandName: data.brandName });
    }
    // Awaited + mirrored: refresh/relogin must never re-ask Store
    // Setup after it was completed once (Boss 2026-12-31). The
    // mirror also survives a column write landing late.
    const settingsOk = await updateSupabaseStoreSettings(user.id, {
      profile: {
        ...(data.ownerName ? { ownerName: data.ownerName } : {}),
        ...(data.brandName ? { brandName: data.brandName } : {}),
        ...(data.businessType ? { businessType: data.businessType } : {}),
        ...(data.mobile ? { mobile: data.mobile } : {}),
        ...(data.country ? { country: data.country } : {}),
        ...(data.timeZone ? { timeZone: data.timeZone } : {}),
        ...(data.storeAddress !== undefined ? { storeAddress: data.storeAddress } : {}),
        ...(data.preferredLanguage ? { preferredLanguage: data.preferredLanguage } : {}),
        ...(setupComplete ? { storeSetupComplete: true } : {}),
        ...(processedData.photoUrl && processedData.photoUrl.length < 200000
          ? { photoUrl: processedData.photoUrl }
          : {}),
      },
    }).catch(() => false);
    if (!settingsOk) reportCloudError('Saving profile settings');
    if (!profileOk && !settingsOk) throw new Error('Could not save profile');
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
      const ok = await updateSupabaseStoreSettings(user.id, {
        profile: { photoUrl: compressedPhoto },
      }).catch(() => false);
      if (!ok) reportCloudError('Saving profile photo');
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
    const ok = await updateSupabaseStoreSettings(user.id, {
      profile: { photoUrl: '' },
    }).catch(() => false);
    if (!ok) reportCloudError('Removing profile photo');
    logActivity('Removed Profile Photo', 'প্রোফাইল ছবি মুছে ফেলা হয়েছে');
  };

  const updateSettings = (newSettings: Partial<BusinessSettings>) => {
    // Granular staff permissions: branding-only saves need
    // storeBranding, payment/QR saves need paymentSettings,
    // everything else needs settings. A currency-only change is a
    // display preference any signed-in user may make locally.
    const keys = Object.keys(newSettings);
    const brandingKeys = ['brandName', 'logoUrl', 'siteLogoUrl', 'siteBrandName', 'siteSubBrandName'];
    const isCurrencyOnly = keys.length > 0 && keys.every((k) => k === 'currency');
    const isBrandingOnly = keys.length > 0 && keys.every((k) => brandingKeys.includes(k));
    const isPaymentSave =
      keys.length > 0 &&
      keys.every((k) => brandingKeys.includes(k) || k === 'paymentSettings');
    let localOnly = false;
    if (user && user.storeOwnerId && !isPlatformOwner) {
      if (hasPermission('settings')) {
        // full access
      } else if (isCurrencyOnly) {
        localOnly = true;
      } else if (isBrandingOnly) {
        requirePermission('storeBranding', 'changing store branding');
      } else if (isPaymentSave) {
        requireAnyPermission(['paymentSettings', 'storeBranding'], 'changing payment settings');
      } else {
        requirePermission('settings', 'changing store settings');
      }
    }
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
    if (sid && nextSettings && !localOnly) {
      // Settings/branding persist to the STORE OWNER's
      // store_settings (sid = storeOwnerId for staff), never to a
      // staff member's shadow store. If the cloud write is
      // rejected the failure is surfaced, not swallowed.
      void persistCollection(sid, 'settings', { settings: nextSettings }, 'Saving store settings');
      if (newSettings.brandName && !user?.storeOwnerId) {
        updateSupabaseUserProfile(sid, { brandName: newSettings.brandName })
          .then((ok) => {
            if (!ok) reportCloudError('Saving store name');
          })
          .catch((err) => reportCloudError('Saving store name', err));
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
    // Revalidate against CURRENT stock/expiry from the live products
    // state, never the cart's stale snapshot (audit H8): another sale
    // or device may have taken the last units after this cart was
    // built. Duplicate cart lines for one product are aggregated.
    // Oversell is BLOCKED with a Bangla warning — never clamped.
    const currentById = new Map<string, Product>(
      products.map((prod): [string, Product] => [prod.id, prod])
    );
    const cartQtyById = new Map<string, number>();
    cart.forEach((item) => {
      cartQtyById.set(
        item.product.id,
        (cartQtyById.get(item.product.id) || 0) + (Number(item.quantity) || 0)
      );
    });
    for (const item of cart) {
      const current = currentById.get(item.product.id);
      const expiryDate = current?.expiryDate ?? item.product.expiryDate;
      if (expiryDate && expiryDate <= todayStr) {
        const name = current?.name || item.product.name;
        alert(`এক্সপায়ার্ড প্রোডাক্ট (${name}) বিক্রি করা যাবে না।`);
        throw new Error('This product has expired and cannot be sold.');
      }
      const wanted = cartQtyById.get(item.product.id) || 0;
      const available = current ? Number(current.currentStock) || 0 : 0;
      if (wanted > available) {
        const name = current?.name || item.product.name;
        const msg = `স্টক যথেষ্ট নয়: "${name}"-এর বর্তমান স্টক ${available}টি, কিন্তু কার্টে ${wanted}টি আছে। অ্যামাউন্ট কমিয়ে আবার চেষ্টা করুন। বিক্রি বন্ধ করা হয়েছে।`;
        alert(msg);
        throw new Error(msg);
      }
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
      id: newRecordId('sale'),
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
      // Record the actual seller: team member name (matched by email)
      // when a staff account sells, otherwise the logged-in user.
      cashierName: (() => {
        const member = user?.email
          ? teamMembers.find((m) => m.email?.trim().toLowerCase() === user.email.trim().toLowerCase())
          : undefined;
        if (member?.name?.trim()) return member.name.trim();
        const own = (user?.fullName || user?.ownerName || '').trim();
        if (own && own !== 'Store Owner' && own !== 'Admin Owner') return own;
        return user?.email ? user.email.split('@')[0] : 'Cashier';
      })(),
      date: new Date().toISOString(),
      note: saleData.note || '',
      // Honest sync state (audit 21): PENDING until the queue
      // confirms the cloud write, FAILED if it cannot.
      syncStatus: isDemoMode ? 'SYNCED' : 'PENDING_SYNC',
    };

    const changedProducts: Product[] = [];
    const nextProducts = products.map((prod) => {
      const soldQty = cartQtyById.get(prod.id);
      if (!soldQty) return prod;
      // Validated above against current stock, so this never goes
      // negative; no Math.max clamp hiding an oversell (audit H8).
      const newStock = (Number(prod.currentStock) || 0) - soldQty;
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
      // Loyalty points are earned on checkout when enabled:
      // pointsPerAmount points per spendingAmountUnit spent.
      const loyaltyUnit = Number(loyaltySettings.spendingAmountUnit) || 0;
      const loyaltyRate = Number(loyaltySettings.pointsPerAmount) || 0;
      const earnedPoints =
        loyaltySettings.enabled && loyaltyUnit > 0 && loyaltyRate > 0
          ? Math.floor(grandTotal / loyaltyUnit) * loyaltyRate
          : 0;
      nextCustomers = customers.map((c) => {
        if (c.id !== saleData.customerId) return c;
        const updated = {
          ...c,
          totalSpent: (Number(c.totalSpent) || 0) + grandTotal,
          dueAmount: (Number(c.dueAmount) || 0) + dueAmount,
          lifetimePurchasesCount: (Number(c.lifetimePurchasesCount) || 0) + 1,
          lastPurchaseDate: new Date().toISOString(),
          ...(earnedPoints > 0
            ? {
                loyaltyPoints: (Number(c.loyaltyPoints) || 0) + earnedPoints,
                totalPointsEarned: (Number(c.totalPointsEarned) || 0) + earnedPoints,
                lastLoyaltyAdjustmentReason: `Earned on invoice ${invoiceNo}`,
                lastLoyaltyAdjustmentAt: new Date().toISOString(),
              }
            : {}),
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
    logActivity('Completed POS Sale', 'নতুন বিক্রি ইনভয়েস কমপ্লিট', `${invoiceNo} - Total: ${formatCurrency(grandTotal)}`);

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
        // Persist the pending sale (with opId) locally so it is
        // still in the UI after an offline reload.
        const pendingSales = nextSales.map((sale) =>
          sale.id === newSale.id ? { ...sale, opId } : sale
        );
        setSales(pendingSales);
        scopedSet('biz_sales', JSON.stringify(pendingSales));
        offlineDb.setCollection(uid, 'sales', pendingSales).catch(() => {});
        // If already online the queue flushes immediately; the
        // onResult listener flips the sale to SYNCED/FAILED.
        syncQueueService.triggerSync().catch((err) =>
          reportCloudError('Syncing sale', err)
        );
      } catch (err) {
        reportCloudError('Queueing sale for sync', err);
        setLastCheckoutSyncStatus('FAILED');
        setSales((prev) => {
          const next = prev.map((sale) =>
            sale.id === newSale.id ? { ...sale, syncStatus: 'FAILED' as const } : sale
          );
          scopedSet('biz_sales', JSON.stringify(next));
          offlineDb.setCollection(uid, 'sales', next).catch(() => {});
          return next;
        });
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
      id: newRecordId('cat'),
      name: trimmed,
      description: description || '',
      productCount: 0,
    };
    const next = [...categories, newCat];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'categories', { items: next });
    }
    setCategories(next);
  };

  const deleteCategory = async (id: string): Promise<void> => {
    requirePermission('categories', 'managing categories');
    const next = categories.filter((c) => c.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'categories', { items: next });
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
      id: newRecordId('brand'),
      name: trimmed,
      description: description || '',
    };
    const next = [...brands, newBrand];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'brands', { items: next });
    }
    setBrands(next);
  };

  const deleteBrand = async (id: string): Promise<void> => {
    requirePermission('categories', 'managing brands');
    const next = brands.filter((b) => b.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'brands', { items: next });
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
      id: newRecordId('prod'),
      status,
      createdAt: new Date().toISOString().split('T')[0],
    };
    const nextProducts = [newProd, ...products];

    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      console.log(`[CloudSync] Persisting product ${newProd.name} to Supabase...`);
      await persistCollection(uid, 'products', { items: nextProducts });
      console.log(`[CloudSync] Product ${newProd.name} persisted.`);
    }

    setProducts(nextProducts);
    try {
      scopedSet('biz_products', JSON.stringify(nextProducts));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify(nextProducts));
    } catch (e) {}

    logActivity('Added New Product', 'নতুন প্রোডাক্ট যোগ করা হয়েছে', data.name);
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
      await persistCollection(uid, 'products', { items: nextProducts });
      console.log(`[CloudSync] Product ${id} updated.`);
    }

    setProducts(nextProducts);
    try {
      scopedSet('biz_products', JSON.stringify(nextProducts));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify(nextProducts));
    } catch (e) {}

    logActivity('Updated Product', 'প্রোডাক্ট এডিট করা হয়েছে', `ID: ${id}`);
  };

  const deleteProduct = async (id: string): Promise<void> => {
    requirePermission('deleteProduct', 'deleting products');
    const nextProducts = products.filter((p) => p.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      console.log(`[CloudSync] Persisting deleted product ${id} to Supabase...`);
      await persistCollection(uid, 'products', { items: nextProducts });
      console.log(`[CloudSync] Product ${id} deleted.`);
    }

    setProducts(nextProducts);
    try {
      scopedSet('biz_products', JSON.stringify(nextProducts));
      if (uid) localStorage.setItem(`biz_products_${uid}`, JSON.stringify(nextProducts));
    } catch (e) {}

    logActivity('Deleted Product', 'প্রোডাক্ট মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  const clearAllProducts = async (): Promise<void> => {
    requirePermission('deleteProduct', 'deleting products');
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'products', { items: [] });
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
      id: newRecordId('adj'),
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
      await persistBatch(uid, {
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
      id: newRecordId('cust'),
      dueAmount: 0,
      totalSpent: 0,
      lifetimePurchasesCount: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };
    const nextCustomers = [newCust, ...customers];

    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'customers', { items: nextCustomers });
    }

    setCustomers(nextCustomers);
    try {
      scopedSet('biz_customers', JSON.stringify(nextCustomers));
      if (uid) localStorage.setItem(`biz_customers_${uid}`, JSON.stringify(nextCustomers));
    } catch (e) {}

    logActivity('Added Customer', 'নতুন কাস্টমার যোগ করা হয়েছে', custData.name);
    return newCust;
  };

  const updateCustomer = async (id: string, custData: Partial<Customer>): Promise<void> => {
    requirePermission('customers', 'managing customers');
    const nextCustomers = customers.map((c) => (c.id === id ? { ...c, ...custData } : c));
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'customers', { items: nextCustomers });
    }

    setCustomers(nextCustomers);
    try {
      scopedSet('biz_customers', JSON.stringify(nextCustomers));
      if (uid) localStorage.setItem(`biz_customers_${uid}`, JSON.stringify(nextCustomers));
    } catch (e) {}

    logActivity('Updated Customer', 'কাস্টমারের তথ্য আপডেট করা হয়েছে', `ID: ${id}`);
  };

  const deleteCustomer = async (id: string): Promise<void> => {
    requirePermission('customers', 'managing customers');
    const nextCustomers = customers.filter((c) => c.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'customers', { items: nextCustomers });
    }

    setCustomers(nextCustomers);
    try {
      scopedSet('biz_customers', JSON.stringify(nextCustomers));
      if (uid) localStorage.setItem(`biz_customers_${uid}`, JSON.stringify(nextCustomers));
    } catch (e) {}

    logActivity('Deleted Customer', 'কাস্টমার মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  const addSupplier = async (suppData: Omit<Supplier, 'id' | 'createdAt' | 'dueAmount' | 'totalPurchasesCount'>): Promise<Supplier> => {
    requirePermission('suppliers', 'managing suppliers');
    const newSupp: Supplier = {
      ...suppData,
      id: newRecordId('supp'),
      dueAmount: 0,
      totalPurchasesCount: 0,
      createdAt: new Date().toISOString().split('T')[0],
    };
    const nextSuppliers = [newSupp, ...suppliers];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'suppliers', { items: nextSuppliers });
    }

    setSuppliers(nextSuppliers);
    try {
      scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
      if (uid) localStorage.setItem(`biz_suppliers_${uid}`, JSON.stringify(nextSuppliers));
    } catch (e) {}

    logActivity('Added Supplier', 'নতুন সাপ্লায়ার যোগ করা হয়েছে', suppData.name);
    return newSupp;
  };

  const updateSupplier = async (id: string, suppData: Partial<Supplier>): Promise<void> => {
    requirePermission('suppliers', 'managing suppliers');
    const nextSuppliers = suppliers.map((s) => (s.id === id ? { ...s, ...suppData } : s));
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'suppliers', { items: nextSuppliers });
    }

    setSuppliers(nextSuppliers);
    try {
      scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
      if (uid) localStorage.setItem(`biz_suppliers_${uid}`, JSON.stringify(nextSuppliers));
    } catch (e) {}

    logActivity('Updated Supplier', 'সাপ্লায়ার তথ্য আপডেট করা হয়েছে', `ID: ${id}`);
  };

  const deleteSupplier = async (id: string): Promise<void> => {
    requirePermission('suppliers', 'managing suppliers');
    const nextSuppliers = suppliers.filter((s) => s.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'suppliers', { items: nextSuppliers });
    }

    setSuppliers(nextSuppliers);
    try {
      scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
      if (uid) localStorage.setItem(`biz_suppliers_${uid}`, JSON.stringify(nextSuppliers));
    } catch (e) {}

    logActivity('Deleted Supplier', 'সাপ্লায়ার মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  const resetAllDataToZero = async (): Promise<void> => {
    requirePermission('settings', 'resetting all store data');
    setProducts([]);
    setCategories([]);
    setBrands([]);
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
    setDevices([]);
    setEmployees([]);
    setPayrollPayments([]);
    setSalaryAdjustments([]);
    setAuditLogs([]);
    setActivityLogs([]);
    setManualNotifications([]);
    setReadNotificationIds({});
    setOnlineProducts([]);
    setOnlineOrders([]);
    setOnlineCustomers([]);
    setGeneratedProductCodes([]);
    setProductQRCounts({});
    payrollRef.current = { employees: [], payments: [], adjustments: [] };
    const emptyKeys = [
      'biz_products', 'biz_categories', 'biz_brands', 'biz_customers',
      'biz_suppliers', 'biz_sales', 'biz_expenses', 'biz_purchases',
      'biz_investments', 'biz_capital_withdrawals', 'biz_adjustments',
      'biz_due_collections', 'biz_team_members', 'biz_devices',
      'biz_employees', 'biz_payroll_payments', 'biz_salary_adjustments',
      'biz_audit_logs', 'biz_manual_notifications', 'biz_online_products',
      'biz_online_orders', 'biz_online_customers', 'biz_generated_codes',
      'biz_cart',
    ];
    emptyKeys.forEach((key) => scopedSet(key, JSON.stringify([])));
    scopedSet('biz_product_qr_counts', JSON.stringify({}));
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistBatch(
        uid,
        {
          products: { items: [] },
          categories: { items: [] },
          brands: { items: [] },
          sales: { items: [] },
          customers: { items: [] },
          suppliers: { items: [] },
          expenses: { items: [] },
          purchases: { items: [] },
          investments: { items: [] },
          capitalWithdrawals: { items: [] },
          adjustments: { items: [] },
          dueCollections: { items: [] },
          team: { items: [] },
          devices: { items: [] },
          auditLogs: { items: [] },
          onlineProducts: { items: [] },
          onlineOrders: { items: [] },
          onlineCustomers: { items: [] },
          notifications: { manual: [], readMap: {} },
          payroll: { employees: [], payments: [], adjustments: [] },
          qrTracking: { generatedCodes: [], productQRCounts: {} },
        },
        'Resetting store data'
      );
      // IndexedDB mirrors must not resurrect reset data offline.
      await Promise.all(
        [
          'products', 'categories', 'sales', 'customers', 'suppliers',
          'expenses', 'purchases', 'onlineProducts', 'onlineOrders',
          'onlineCustomers',
        ].map((name) => offlineDb.setCollection(uid, name, []).catch(() => {}))
      );
    }
    logActivity('Reset All Data', 'সকল ডাটা ০ তে রিসেট করা হয়েছে');
  };

  const loadSampleDemoData = async (): Promise<void> => {
    requirePermission('settings', 'loading sample data');
    setProducts(initialProducts);
    setCategories(initialCategories);
    setBrands(initialBrands);
    setCustomers(initialCustomers);
    setSuppliers(initialSuppliers);
    setSales(initialSales);
    setExpenses(initialExpenses);
    setPurchases(initialPurchases);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistBatch(
        uid,
        {
          products: { items: initialProducts },
          categories: { items: initialCategories },
          brands: { items: initialBrands },
          sales: { items: initialSales },
          customers: { items: initialCustomers },
          suppliers: { items: initialSuppliers },
          expenses: { items: initialExpenses },
          purchases: { items: initialPurchases },
        },
        'Loading sample data'
      );
    }
    logActivity('Loaded Demo Data', 'স্যাম্পল ডেমো ডাটা লোড করা হয়েছে');
  };

  // Expenses & Purchases
  const addExpense = async (expData: Omit<Expense, 'id'>): Promise<Expense> => {
    requirePermission('expenses', 'managing expenses');
    const newExp: Expense = {
      ...expData,
      id: newRecordId('exp'),
    };
    const next = [newExp, ...expenses];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'expenses', { items: next });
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
      await persistCollection(uid, 'expenses', { items: next });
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
      await persistCollection(uid, 'expenses', { items: next });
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
    // Supplier guard: a named supplier must exist in this store,
    // and a due balance cannot be owed to nobody. (Smart reorder
    // orders with no linked supplier must be recorded as paid.)
    if (!pData.items || pData.items.length === 0) {
      throw new Error('Purchase has no items.');
    }
    const linkedSupplier = pData.supplierId
      ? suppliers.find((sup) => sup.id === pData.supplierId)
      : undefined;
    if (pData.supplierId && !linkedSupplier) {
      const msg = 'Selected supplier was not found in this store. Please choose a supplier first.';
      alert(msg);
      throw new Error(msg);
    }
    // Totals are recomputed from items so caller arithmetic
    // (smart reorder included) cannot diverge from the record.
    const recomputedItems = pData.items.map((item) => ({
      ...item,
      quantity: Math.max(0, Number(item.quantity) || 0),
      buyingPrice: Math.max(0, Number(item.buyingPrice) || 0),
      total: roundMoney(
        Math.max(0, Number(item.quantity) || 0) * Math.max(0, Number(item.buyingPrice) || 0)
      ),
    }));
    const recomputedTotal = roundMoney(
      recomputedItems.reduce((sum, item) => sum + item.total, 0)
    );
    const recomputedPaid = roundMoney(
      Math.min(Math.max(0, Number(pData.paidAmount) || 0), recomputedTotal)
    );
    const recomputedDue = roundMoney(Math.max(0, recomputedTotal - recomputedPaid));
    if (recomputedDue > 0 && !linkedSupplier) {
      const msg =
        'This purchase has a due amount but no linked supplier. Link a supplier or record it as fully paid.';
      alert(msg);
      throw new Error(msg);
    }
    pData = {
      ...pData,
      items: recomputedItems,
      totalAmount: recomputedTotal,
      paidAmount: recomputedPaid,
      dueAmount: recomputedDue,
      supplierName: linkedSupplier ? linkedSupplier.name : pData.supplierName,
    };
    assertStockCapacity(
      totalStockUnits() +
        pData.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
    );
    const purchaseNo = generateDocumentNumber('PUR');
    const newPurchase: Purchase = {
      ...pData,
      id: newRecordId('pur'),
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
      await persistRecords(uid, 'purchases', [newPurchase]);
      await persistRecords(
        uid,
        'products',
        nextProducts.filter((prod) => changedProductIds.has(prod.id))
      );
      await persistRecords(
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

  // Due Collection — the entity aggregate AND the underlying
  // sale/purchase records move together (oldest open record
  // first), otherwise invoice due and customer due diverge.

  // Opening / khata due: increases a customer's due balance WITHOUT a
  // sale or invoice (e.g. old due carried from a paper khata). The
  // record has kind 'opening' and amountPaid 0, so reports/P&L never
  // count it as income or collected cash; collectDue works on the
  // increased balance normally (allocation to open sales simply finds
  // none for the opening part).
  const addOpeningDue = async (data: {
    customerId?: string;
    newCustomerName?: string;
    newCustomerPhone?: string;
    amount: number;
    date?: string;
    note?: string;
    productId?: string;
    productName?: string;
    productQty?: number;
    productUnitPrice?: number;
  }): Promise<DueCollection | undefined> => {
    requirePermission('customerDue', 'adding due');
    const amount = roundMoney(Math.max(0, Number(data.amount) || 0));
    if (amount <= 0) return undefined;
    const uid = isDemoMode ? undefined : getStoreId();

    let target = data.customerId ? customers.find((c) => c.id === data.customerId) : undefined;
    let nextCustomers: Customer[];
    if (target) {
      nextCustomers = customers.map((c) =>
        c.id === target!.id ? { ...c, dueAmount: roundMoney((Number(c.dueAmount) || 0) + amount) } : c
      );
    } else {
      const name = (data.newCustomerName || '').trim();
      if (!name) return undefined;
      target = {
        id: newRecordId('cust'),
        name,
        phone: (data.newCustomerPhone || '').trim(),
        dueAmount: amount,
        totalSpent: 0,
        lifetimePurchasesCount: 0,
        createdAt: new Date().toISOString().split('T')[0],
      };
      nextCustomers = [target, ...customers];
    }

    const record: DueCollection = {
      id: newRecordId('due-rec'),
      type: 'customer',
      entityId: target.id,
      entityName: target.name,
      kind: 'opening',
      originalAmount: amount,
      amountPaid: 0,
      previousDue: data.customerId ? roundMoney(Number(target.dueAmount) || 0) : 0,
      remainingDue: roundMoney((data.customerId ? Number(target.dueAmount) || 0 : 0) + amount),
      date: data.date ? new Date(data.date).toISOString() : new Date().toISOString(),
      paymentMethod: 'Opening Due',
      note: data.note || 'আগের বাকি (Opening due)',
      // Optional product reference only — stock is NOT deducted for a
      // manual/old due entry.
      productId: data.productId || undefined,
      productName: data.productName || undefined,
      productQty: data.productQty && data.productQty > 0 ? data.productQty : undefined,
      productUnitPrice:
        data.productUnitPrice && data.productUnitPrice > 0 ? roundMoney(data.productUnitPrice) : undefined,
      collectedBy: user ? user.ownerName : 'Admin',
    };
    const nextDueCollections = [record, ...dueCollections];
    if (uid) {
      await persistBatch(
        uid,
        {
          customers: { items: nextCustomers },
          dueCollections: { items: nextDueCollections },
        },
        'Saving opening due'
      );
    }
    setCustomers(nextCustomers);
    setDueCollections(nextDueCollections);
    scopedSet('biz_customers', JSON.stringify(nextCustomers));
    scopedSet('biz_due_collections', JSON.stringify(nextDueCollections));
    logActivity('Added Opening Due', 'বাকি যোগ করা হয়েছে', `${target.name}: ${formatCurrency(amount)}${data.productName ? ` (${data.productName}${data.productQty ? ` × ${data.productQty}` : ''})` : ''}`);
    return record;
  };

  const collectDue = async (data: {
    type: 'customer' | 'supplier';
    entityId: string;
    amountPaid: number;
    paymentMethod: string;
    note?: string;
  }): Promise<DueCollection | undefined> => {
    if (data.type === 'customer') {
      requirePermission('customerDue', 'collecting due payments');
    } else {
      requireAnyPermission(['customerDue', 'suppliers', 'purchases'], 'paying supplier due');
    }
    const uid = isDemoMode ? undefined : getStoreId();
    if (data.type === 'customer') {
      const target = customers.find((c) => c.id === data.entityId);
      if (!target) return;

      const previousDue = Math.max(0, Number(target.dueAmount) || 0);
      const appliedAmount = roundMoney(
        Math.min(Math.max(0, Number(data.amountPaid) || 0), previousDue)
      );
      const remainingDue = roundMoney(Math.max(0, previousDue - appliedAmount));
      const nextCustomers = customers.map((c) =>
        c.id === data.entityId ? { ...c, dueAmount: remainingDue } : c
      );

      let toAllocate = appliedAmount;
      const openSales = [...sales]
        .filter((sale) => sale.customerId === data.entityId && (Number(sale.dueAmount) || 0) > 0)
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const allocations = new Map<string, number>();
      for (const sale of openSales) {
        if (toAllocate <= 0) break;
        const cut = Math.min(Number(sale.dueAmount) || 0, toAllocate);
        allocations.set(sale.id, cut);
        toAllocate = roundMoney(toAllocate - cut);
      }
      const nextSales = sales.map((sale) => {
        const cut = allocations.get(sale.id);
        if (!cut) return sale;
        return {
          ...sale,
          dueAmount: roundMoney(Math.max(0, (Number(sale.dueAmount) || 0) - cut)),
          paidAmount: roundMoney((Number(sale.paidAmount) || 0) + cut),
        };
      });

      const record: DueCollection = {
        id: newRecordId('due-rec'),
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
        await persistBatch(
          uid,
          {
            customers: { items: nextCustomers },
            sales: { items: nextSales },
            dueCollections: { items: nextDueCollections },
          },
          'Saving due collection'
        );
      }
      setCustomers(nextCustomers);
      setSales(nextSales);
      setDueCollections(nextDueCollections);
      scopedSet('biz_customers', JSON.stringify(nextCustomers));
      scopedSet('biz_sales', JSON.stringify(nextSales));
      scopedSet('biz_due_collections', JSON.stringify(nextDueCollections));
      logActivity('Collected Customer Due', 'কাস্টমারের বাকি আদায় করা হয়েছে', `${target.name}: ${formatCurrency(appliedAmount)}`);
      return record;
    } else {
      const target = suppliers.find((sup) => sup.id === data.entityId);
      if (!target) return;

      const previousDue = Math.max(0, Number(target.dueAmount) || 0);
      const appliedAmount = roundMoney(
        Math.min(Math.max(0, Number(data.amountPaid) || 0), previousDue)
      );
      const remainingDue = roundMoney(Math.max(0, previousDue - appliedAmount));
      const nextSuppliers = suppliers.map((sup) =>
        sup.id === data.entityId ? { ...sup, dueAmount: remainingDue } : sup
      );

      let toAllocate = appliedAmount;
      const openPurchases = [...purchases]
        .filter((pur) => pur.supplierId === data.entityId && (Number(pur.dueAmount) || 0) > 0)
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const allocations = new Map<string, number>();
      for (const pur of openPurchases) {
        if (toAllocate <= 0) break;
        const cut = Math.min(Number(pur.dueAmount) || 0, toAllocate);
        allocations.set(pur.id, cut);
        toAllocate = roundMoney(toAllocate - cut);
      }
      const nextPurchases = purchases.map((pur) => {
        const cut = allocations.get(pur.id);
        if (!cut) return pur;
        return {
          ...pur,
          dueAmount: roundMoney(Math.max(0, (Number(pur.dueAmount) || 0) - cut)),
          paidAmount: roundMoney((Number(pur.paidAmount) || 0) + cut),
        };
      });

      const record: DueCollection = {
        id: newRecordId('due-rec'),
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
        await persistBatch(
          uid,
          {
            suppliers: { items: nextSuppliers },
            purchases: { items: nextPurchases },
            dueCollections: { items: nextDueCollections },
          },
          'Saving supplier due payment'
        );
      }
      setSuppliers(nextSuppliers);
      setPurchases(nextPurchases);
      setDueCollections(nextDueCollections);
      scopedSet('biz_suppliers', JSON.stringify(nextSuppliers));
      scopedSet('biz_purchases', JSON.stringify(nextPurchases));
      scopedSet('biz_due_collections', JSON.stringify(nextDueCollections));
      logActivity('Paid Supplier Due', 'সাপ্লায়ারকে বাকি পরিশোধ', `${target.name}: ${formatCurrency(appliedAmount)}`);
      return record;
    }
  };

  // Capital & Investment Management
  const addInvestment = async (invData: Omit<Investment, 'id' | 'createdAt' | 'updatedAt'>): Promise<Investment> => {
    requirePermission('capitalInvestment', 'capital changes');
    const newInv: Investment = {
      ...invData,
      id: newRecordId('inv'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const next = [newInv, ...investments];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'investments', { items: next });
    }

    setInvestments(next);
    try {
      scopedSet('biz_investments', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_investments_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Added Investment', 'নতুন ইনভেস্টমেন্ট যোগ করা হয়েছে', `${invData.investorName}: ${formatCurrency(invData.amount)}`);
    return newInv;
  };

  const updateInvestment = async (id: string, invData: Partial<Investment>): Promise<void> => {
    requirePermission('capitalInvestment', 'capital changes');
    const next = investments.map((item) =>
      item.id === id ? { ...item, ...invData, updatedAt: new Date().toISOString() } : item
    );
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'investments', { items: next });
    }

    setInvestments(next);
    try {
      scopedSet('biz_investments', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_investments_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Updated Investment', 'ইনভেস্টমেন্ট তথ্য আপডেট করা হয়েছে', `ID: ${id}`);
  };

  const deleteInvestment = async (id: string): Promise<void> => {
    requirePermission('capitalInvestment', 'capital changes');
    const next = investments.filter((item) => item.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'investments', { items: next });
    }

    setInvestments(next);
    try {
      scopedSet('biz_investments', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_investments_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Deleted Investment', 'ইনভেস্টমেন্ট রেকর্ড মুছে ফেলা হয়েছে', `ID: ${id}`);
  };

  const addCapitalWithdrawal = async (
    wData: Omit<CapitalWithdrawal, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<CapitalWithdrawal> => {
    requirePermission('capitalInvestment', 'capital changes');
    const newWithdrawal: CapitalWithdrawal = {
      ...wData,
      id: newRecordId('cap-wth'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const next = [newWithdrawal, ...capitalWithdrawals];
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'capitalWithdrawals', { items: next });
    }

    setCapitalWithdrawals(next);
    try {
      scopedSet('biz_capital_withdrawals', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_capital_withdrawals_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Withdrew Capital', 'ক্যাপিটাল উত্তোলন রেকর্ড করা হয়েছে', `${formatCurrency(wData.amount)} - ${wData.reason}`);
    return newWithdrawal;
  };

  const updateCapitalWithdrawal = async (id: string, wData: Partial<CapitalWithdrawal>): Promise<void> => {
    requirePermission('capitalInvestment', 'capital changes');
    const next = capitalWithdrawals.map((item) =>
      item.id === id ? { ...item, ...wData, updatedAt: new Date().toISOString() } : item
    );
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'capitalWithdrawals', { items: next });
    }

    setCapitalWithdrawals(next);
    try {
      scopedSet('biz_capital_withdrawals', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_capital_withdrawals_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Updated Capital Withdrawal', 'ক্যাপিটাল উত্তোলন তথ্য আপডেট করা হয়েছে', `ID: ${id}`);
  };

  const deleteCapitalWithdrawal = async (id: string): Promise<void> => {
    requirePermission('capitalInvestment', 'capital changes');
    const next = capitalWithdrawals.filter((item) => item.id !== id);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      await persistCollection(uid, 'capitalWithdrawals', { items: next });
    }

    setCapitalWithdrawals(next);
    try {
      scopedSet('biz_capital_withdrawals', JSON.stringify(next));
      if (uid) localStorage.setItem(`biz_capital_withdrawals_${uid}`, JSON.stringify(next));
    } catch (e) {}

    logActivity('Deleted Capital Withdrawal', 'ক্যাপিটাল উত্তোলন রেকর্ড মুছে ফেলা হয়েছে', `ID: ${id}`);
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
      if (!user?.storeOwnerId) {
        void persistCollection(uid, 'notifications', {
          manual: updatedManual,
          readMap: nextReadMap,
        }, 'Saving notification read state');
      }
      markNotificationReadInCloud(uid, id).catch((err) =>
        reportCloudError('Saving notification read state', err)
      );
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
    if (uid && !user?.storeOwnerId) {
      void persistCollection(uid, 'notifications', {
        manual: updatedManual,
        readMap: nextReadMap,
      }, 'Saving notification read state');
    }
  };

  // Backup & Export — complete store backup (no credentials),
  // restore persists to cloud + local cache, with per-collection
  // permission checks (import is also the void-sale/purchase path).
  const exportDataJSON = () => {
    const { password: _pw, ...safeUser } = (user || {}) as UserProfile & {
      password?: string;
    };
    const backupObj = {
      exportDate: new Date().toISOString(),
      storeOwnerId,
      user: user ? safeUser : null,
      settings,
      products,
      categories,
      brands,
      customers,
      suppliers,
      expenses,
      sales,
      purchases,
      adjustments,
      dueCollections,
      investments,
      capitalWithdrawals,
      teamMembers,
      devices,
      employees,
      payrollPayments,
      salaryAdjustments,
      auditLogs,
      loyaltySettings,
      onlineProducts,
      onlineOrders,
      onlineCustomers,
      generatedProductCodes,
      productQRCounts,
    };
    return JSON.stringify(backupObj, null, 2);
  };

  const importDataJSON = (jsonStr: string): boolean => {
    try {
      const parsed = JSON.parse(jsonStr);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;

      const collectionKeys = [
        'products', 'categories', 'brands', 'customers', 'suppliers',
        'expenses', 'sales', 'purchases', 'adjustments', 'dueCollections',
        'investments', 'capitalWithdrawals', 'teamMembers', 'devices',
        'employees', 'payrollPayments', 'salaryAdjustments', 'auditLogs',
        'onlineProducts', 'onlineOrders', 'onlineCustomers',
      ] as const;
      const present = collectionKeys.filter((key) => Array.isArray(parsed[key]));
      const hasSettings = parsed.settings && typeof parsed.settings === 'object';
      if (!present.length && !hasSettings) return false;
      for (const key of present) {
        if (!parsed[key].every((item: any) => item && typeof item === 'object')) {
          reportCloudError(`Importing ${key}`, 'Backup contains invalid records.');
          return false;
        }
      }

      // Permission checks: a full backup restore needs settings;
      // targeted collection replaces (void sale/purchase, payroll
      // expense shrink) need the matching module permission.
      if (user?.storeOwnerId && !isPlatformOwner) {
        if (present.length >= 4 || hasSettings) {
          requirePermission('settings', 'restoring a backup');
        } else {
          const permFor: Record<string, (keyof TeamPermissions)[]> = {
            sales: ['refund'],
            purchases: ['purchases'],
            products: ['editProduct', 'refund', 'purchases'],
            customers: ['customers', 'refund'],
            suppliers: ['suppliers', 'purchases'],
            expenses: ['expenses', 'payroll'],
            categories: ['categories'],
            brands: ['categories'],
            dueCollections: ['customerDue'],
            investments: ['capitalInvestment'],
            capitalWithdrawals: ['capitalInvestment'],
            teamMembers: ['teamManagement'],
            devices: ['teamManagement'],
            employees: ['payroll'],
            payrollPayments: ['payroll'],
            salaryAdjustments: ['payroll'],
            auditLogs: ['auditLog'],
            onlineProducts: ['editProduct'],
            onlineOrders: ['sales', 'refund'],
            onlineCustomers: ['customers'],
            adjustments: ['stockAdjustment'],
          };
          for (const key of present) {
            requireAnyPermission(permFor[key] || ['settings'], `importing ${key}`);
          }
        }
      }

      const setters: Record<string, (items: any[]) => void> = {
        products: setProducts,
        categories: setCategories,
        brands: setBrands,
        customers: setCustomers,
        suppliers: setSuppliers,
        expenses: setExpenses,
        sales: setSales,
        purchases: setPurchases,
        adjustments: setAdjustments,
        dueCollections: setDueCollections,
        investments: setInvestments,
        capitalWithdrawals: setCapitalWithdrawals,
        teamMembers: setTeamMembers,
        devices: setDevices,
        employees: setEmployees,
        payrollPayments: setPayrollPayments,
        salaryAdjustments: setSalaryAdjustments,
        auditLogs: setAuditLogs,
        onlineProducts: setOnlineProducts,
        onlineOrders: setOnlineOrders,
        onlineCustomers: setOnlineCustomers,
      };
      const cacheKeys: Record<string, string> = {
        products: 'biz_products', categories: 'biz_categories', brands: 'biz_brands',
        customers: 'biz_customers', suppliers: 'biz_suppliers', expenses: 'biz_expenses',
        sales: 'biz_sales', purchases: 'biz_purchases', adjustments: 'biz_adjustments',
        dueCollections: 'biz_due_collections', investments: 'biz_investments',
        capitalWithdrawals: 'biz_capital_withdrawals', teamMembers: 'biz_team_members',
        devices: 'biz_devices', employees: 'biz_employees',
        payrollPayments: 'biz_payroll_payments', salaryAdjustments: 'biz_salary_adjustments',
        auditLogs: 'biz_audit_logs', onlineProducts: 'biz_online_products',
        onlineOrders: 'biz_online_orders', onlineCustomers: 'biz_online_customers',
      };
      const cloudKeys: Record<string, string> = {
        teamMembers: 'team',
      };

      const cloudBatch: Record<string, Record<string, any>> = {};
      for (const key of present) {
        setters[key](parsed[key]);
        scopedSet(cacheKeys[key], JSON.stringify(parsed[key]));
        if (key === 'employees' || key === 'payrollPayments' || key === 'salaryAdjustments') {
          payrollRef.current = {
            employees: Array.isArray(parsed.employees) ? parsed.employees : payrollRef.current.employees,
            payments: Array.isArray(parsed.payrollPayments) ? parsed.payrollPayments : payrollRef.current.payments,
            adjustments: Array.isArray(parsed.salaryAdjustments) ? parsed.salaryAdjustments : payrollRef.current.adjustments,
          };
        } else {
          cloudBatch[cloudKeys[key] || key] = { items: parsed[key] };
        }
      }
      if (
        present.includes('employees') ||
        present.includes('payrollPayments') ||
        present.includes('salaryAdjustments')
      ) {
        cloudBatch.payroll = { ...payrollRef.current };
      }
      if (parsed.loyaltySettings && typeof parsed.loyaltySettings === 'object') {
        setLoyaltySettings(parsed.loyaltySettings);
        scopedSet('biz_loyalty_settings', JSON.stringify(parsed.loyaltySettings));
        cloudBatch.loyalty = { settings: parsed.loyaltySettings };
      }
      if (Array.isArray(parsed.generatedProductCodes) || parsed.productQRCounts) {
        const codes = Array.isArray(parsed.generatedProductCodes)
          ? parsed.generatedProductCodes
          : generatedProductCodes;
        const counts =
          parsed.productQRCounts && typeof parsed.productQRCounts === 'object'
            ? parsed.productQRCounts
            : productQRCounts;
        setGeneratedProductCodes(codes);
        setProductQRCounts(counts);
        cloudBatch.qrTracking = { generatedCodes: codes, productQRCounts: counts };
      }
      if (hasSettings) {
        // Never restore another store's identity/payment account
        // blindly: parse strips platform-default QR accounts.
        const restored: BusinessSettings = {
          ...defaultSettings,
          ...parsed.settings,
          paymentSettings: parseOwnerPaymentSettings(parsed.settings.paymentSettings),
        };
        setSettings(restored);
        scopedSet('biz_settings', JSON.stringify(restored));
        cloudBatch.settings = { settings: restored };
      }

      const uid = isDemoMode ? undefined : getStoreId();
      if (uid && Object.keys(cloudBatch).length) {
        void persistBatch(uid, cloudBatch, 'Restoring backup to the cloud');
        // IndexedDB mirrors for the main collections.
        for (const key of present) {
          void offlineDb.setCollection(uid, key, parsed[key]).catch(() => {});
        }
      }
      logActivity('Imported Database Backup', 'ডাটাবেজ ব্যাকআপ ইমপোর্ট করা হয়েছে');
      return true;
    } catch (e) {
      // Permission errors already alerted; parse errors surface too.
      if (e instanceof SyntaxError) {
        reportCloudError('Importing backup', 'The backup file is not valid JSON.');
      }
      console.error(e);
      return false;
    }
  };

  const saveDevices = async (updated: EmployeeDevice[]) => {
    requirePermission('teamManagement', 'managing devices');
    setDevices(updated);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(updated));
      await persistCollection(uid, 'devices', { items: updated });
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
      id: existingIndex >= 0 ? devices[existingIndex].id : newRecordId('dev'),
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
      // Single-row upsert: staff RLS allows only their own Pending
      // device row; a whole-array save would be denied / could
      // clobber other devices. Owner keeps the array path.
      const ok = isOwner
        ? await persistCollection(uid, 'devices', { items: nextDevices }, 'Saving device authorization')
        : await saveSingleStoreRecord(uid, 'devices', newDevice).catch(() => false);
      if (!ok) {
        reportCloudError('Sending device authorization request', 'Request could not reach the store owner. Check your connection and try again.');
        throw new Error('Device authorization request could not be sent. Please try again.');
      }
    }
    return newDevice;
  };

  const refreshDevices = async (): Promise<void> => {
    const uid = isDemoMode ? undefined : getStoreId();
    if (!uid) return;
    try {
      const result = await fetchStoreCollection(uid, 'devices');
      if (result.authoritative || result.items.length) {
        const list = result.items as EmployeeDevice[];
        setDevices(list);
        try { localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(list)); } catch (e) {}
      }
    } catch (e) {
      console.warn('[Devices] refresh failed', e);
    }
  };

  const approveDevice = async (deviceIdToApprove: string): Promise<void> => {
    requirePermission('teamManagement', 'approving devices');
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
      await persistCollection(uid, 'devices', { items: nextDevices });
    }
    logActivity('Approved Device Access', 'ডিভাইস অ্যাক্সেস অ্যাপ্রুভাল করা হয়েছে', deviceIdToApprove);
  };

  const revokeDevice = async (deviceIdToRevoke: string, reason?: string): Promise<void> => {
    requirePermission('teamManagement', 'revoking devices');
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
      await persistCollection(uid, 'devices', { items: nextDevices });
    }
    logActivity('Revoked Device Access', 'ডিভাইস অ্যাক্সেস বাতিল করা হয়েছে', deviceIdToRevoke);
  };

  const deleteDevice = async (deviceIdToDelete: string): Promise<void> => {
    requirePermission('teamManagement', 'deleting devices');
    const nextDevices = devices.filter((d) => d.deviceId !== deviceIdToDelete && d.id !== deviceIdToDelete);
    setDevices(nextDevices);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(nextDevices));
      await persistCollection(uid, 'devices', { items: nextDevices });
    }
    logActivity('Deleted Device Record', 'ডিভাইস রেকর্ড মুছে ফেলা হয়েছে', deviceIdToDelete);
  };

  const renameDevice = async (deviceIdToRename: string, newName: string): Promise<void> => {
    if (deviceIdToRename !== currentDeviceId) {
      requirePermission('teamManagement', 'renaming devices');
    }
    const nextDevices = devices.map((d) =>
      d.deviceId === deviceIdToRename || d.id === deviceIdToRename
        ? { ...d, deviceName: newName.trim() }
        : d
    );
    setDevices(nextDevices);
    const uid = isDemoMode ? undefined : getStoreId();
    if (uid) {
      localStorage.setItem(`biz_devices_${uid}`, JSON.stringify(nextDevices));
      await persistCollection(uid, 'devices', { items: nextDevices });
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
    // Personal preference: keyed to the signed-in person, not the
    // store owner (staff must not overwrite the owner's layout,
    // and their own save must not fail against the owner's row).
    const personalId = isDemoMode ? undefined : user?.id;
    if (personalId) {
      try {
        localStorage.setItem(
          `biz_dashboard_preferences_${personalId}`,
          JSON.stringify(updated)
        );
      } catch (e) {}
      setUser((prev) => (prev ? { ...prev, dashboardPreferences: updated } : prev));
      const ok = await updateSupabaseStoreSettings(personalId, {
        dashboardPreferences: updated,
      }).catch(() => false);
      if (!ok) reportCloudError('Saving dashboard preferences');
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
    if (user?.storeOwnerId && !isPlatformOwner && !hasPermission('settings')) {
      return {
        success: false,
        reason: 'unauthorized',
        error: 'Your team role does not allow changing online business settings.',
      };
    }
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
    const updatedSettings = { ...settings, onlineBusiness: updatedOnlineSettings };
    setSettings(updatedSettings);
    scopedSet('biz_settings', JSON.stringify(updatedSettings));
    const currentUserId = isDemoMode ? undefined : getStoreId();
    if (currentUserId) {
      const ok = await persistCollection(
        currentUserId,
        'onlineSettings',
        updatedOnlineSettings as unknown as Record<string, any>,
        'Saving online business settings'
      );
      if (!ok) {
        await syncQueueService.enqueue('UPDATE_ONLINE_SETTINGS', updatedOnlineSettings);
        return {
          success: false,
          error: 'Online settings saved on this device only; cloud sync failed and was queued.',
        };
      }
    }
    return { success: true };
  };

  const updateOnlineSettings = async (newSettings: Partial<OnlineBusinessSettings>) => {
    requirePermission('settings', 'changing online business settings');
    if (newSettings.enabled) {
      const eligibility = isOnlineBusinessEligible(user);
      if (!eligibility.eligible) {
        const msg = 'Online Business Mode requires an active Pro or Premium subscription plan.';
        alert(msg);
        throw new Error(msg);
      }
    }
    const updatedOnlineSettings: OnlineBusinessSettings = {
      ...onlineSettings,
      ...newSettings,
    };
    const updatedSettings = { ...settings, onlineBusiness: updatedOnlineSettings };
    setSettings(updatedSettings);
    scopedSet('biz_settings', JSON.stringify(updatedSettings));
    const currentUserId = isDemoMode ? undefined : getStoreId();
    if (currentUserId) {
      const ok = await persistCollection(
        currentUserId,
        'onlineSettings',
        updatedOnlineSettings as unknown as Record<string, any>,
        'Saving online business settings'
      );
      if (!ok) {
        await syncQueueService.enqueue('UPDATE_ONLINE_SETTINGS', updatedOnlineSettings);
      }
    }
  };

  const createOnlineCustomer = async (
    customerData: Partial<OnlineCustomer>,
    internal = false
  ): Promise<OnlineCustomer> => {
    if (!internal) requirePermission('customers', 'managing online customers');
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    // Same phone = same online customer; never duplicate.
    const phone = (customerData.phone || '').trim();
    if (phone) {
      const existing = onlineCustomers.find((c) => (c.phone || '').trim() === phone);
      if (existing) return existing;
    }
    const newCustomer: OnlineCustomer = {
      id: newRecordId('cust'),
      name: customerData.name || 'Unnamed Customer',
      phone,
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
    await offlineDb.setCollection(currentUserId, 'onlineCustomers', updated).catch(() => {});
    if (currentUserId !== 'default') {
      const ok = await persistCollection(
        currentUserId,
        'onlineCustomers',
        { items: updated },
        'Saving online customer'
      );
      if (!ok) await syncQueueService.enqueue('CREATE_ONLINE_CUSTOMER', newCustomer);
    }
    return newCustomer;
  };

  const updateOnlineCustomer = async (
    customerId: string,
    updates: Partial<OnlineCustomer>,
    internal = false
  ) => {
    if (!internal) requirePermission('customers', 'managing online customers');
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const updated = onlineCustomers.map((c) =>
      c.id === customerId ? { ...c, ...updates } : c
    );
    setOnlineCustomers(updated);
    localStorage.setItem(`biz_online_customers_${currentUserId}`, JSON.stringify(updated));
    await offlineDb.setCollection(currentUserId, 'onlineCustomers', updated).catch(() => {});
    if (currentUserId !== 'default') {
      await persistCollection(
        currentUserId,
        'onlineCustomers',
        { items: updated },
        'Saving online customer'
      );
    }
  };

  /** Aggregate item quantities per product (duplicate lines). */
  const aggregateOrderQty = (items: OnlineOrderItem[]) => {
    const map = new Map<string, number>();
    items.forEach((item) => {
      map.set(item.productId, (map.get(item.productId) || 0) + (Number(item.quantity) || 0));
    });
    return map;
  };
  /** Apply signed stock deltas (productId -> +restore / -deduct) to
   * both catalogs in ONE state update and ONE persist call, computed
   * from a single snapshot (audit H7: per-item calls closed over
   * stale products/onlineProducts, so all but the last delta were
   * lost, and a mid-loop failure double-deducted on retry).
   * Returns false — applying nothing — when any deduction exceeds
   * current stock. */
  const applyOnlineStockDeltaMap = async (
    deltaByProduct: Map<string, number>,
    currentUserId: string
  ): Promise<boolean> => {
    const deltas = new Map(
      [...deltaByProduct].filter(([, delta]) => delta !== 0)
    );
    if (deltas.size === 0) return true;
    for (const [productId, delta] of deltas) {
      if (delta >= 0) continue;
      const online = onlineProducts.find((prod) => prod.id === productId);
      const pos = products.find((prod) => prod.id === productId);
      // POS currentStock is the single shared stock truth.
      const available = pos
        ? Number(pos.currentStock) || 0
        : online
          ? Number(online.stock) || 0
          : null;
      if (available !== null && -delta > available) return false;
    }
    const updatedOnlineProducts = onlineProducts.map((prod) => {
      const delta = deltas.get(prod.id);
      if (!delta) return prod;
      return { ...prod, stock: Math.max(0, (Number(prod.stock) || 0) + delta) };
    });
    const updatedProducts = products.map((prod) => {
      const delta = deltas.get(prod.id);
      if (!delta) return prod;
      const newStock = Math.max(0, (Number(prod.currentStock) || 0) + delta);
      return {
        ...prod,
        currentStock: newStock,
        status: (newStock === 0
          ? 'out_of_stock'
          : newStock <= (Number(prod.minStockAlert) || 5)
            ? 'low'
            : 'active') as Product['status'],
      };
    });
    setOnlineProducts(updatedOnlineProducts);
    setProducts(updatedProducts);
    localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updatedOnlineProducts));
    localStorage.setItem(`biz_products_${currentUserId}`, JSON.stringify(updatedProducts));
    scopedSet('biz_products', JSON.stringify(updatedProducts));
    if (currentUserId !== 'default') {
      await persistBatch(
        currentUserId,
        {
          onlineProducts: { items: updatedOnlineProducts },
          products: { items: updatedProducts },
        },
        'Updating stock for online order'
      );
    }
    return true;
  };
  /** Whole-order stock move: aggregate item quantities, then one
   * aggregate delta call (create / cancel / reactivate / delete). */
  const applyOnlineStockDelta = async (
    items: OnlineOrderItem[],
    sign: 1 | -1,
    currentUserId: string
  ): Promise<boolean> => {
    const deltaByProduct = new Map<string, number>();
    aggregateOrderQty(items).forEach((qty, productId) => {
      deltaByProduct.set(productId, sign * qty);
    });
    return applyOnlineStockDeltaMap(deltaByProduct, currentUserId);
  };
  /** Customer order stats follow order lifecycle (+1 / -1). */
  const adjustOnlineCustomerStats = async (order: OnlineOrder, sign: 1 | -1) => {
    if (!order.customerId) return;
    const existing = onlineCustomers.find((c) => c.id === order.customerId);
    if (!existing) return;
    await updateOnlineCustomer(
      existing.id,
      {
        totalOrders: Math.max(0, (Number(existing.totalOrders) || 0) + sign),
        totalSpent: Math.max(
          0,
          roundMoney((Number(existing.totalSpent) || 0) + sign * (Number(order.grandTotal) || 0))
        ),
        ...(sign === 1 ? { lastOrderDate: new Date().toISOString() } : {}),
      },
      true
    );
  };

  const createOnlineOrder = async (
    orderData: Partial<OnlineOrder>
  ): Promise<OnlineOrder> => {
    requirePermission('sales', 'creating online orders');
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    if (!orderData.items || orderData.items.length === 0) {
      throw new Error('Online order has no items.');
    }

    // Item totals and buying prices are recomputed/filled from
    // the catalog so profit is never based on caller arithmetic
    // or a missing (0) buying price.
    const items: OnlineOrderItem[] = orderData.items.map((item) => {
      const online = onlineProducts.find((prod) => prod.id === item.productId);
      const pos = products.find((prod) => prod.id === item.productId);
      const buyingPrice =
        Number(item.buyingPrice) ||
        Number(online?.buyingPrice) ||
        Number(pos?.buyingPrice) ||
        0;
      const sellingPrice =
        Number(item.sellingPrice) || Number(online?.sellingPrice) || Number(pos?.sellingPrice) || 0;
      const quantity = Math.max(1, Number(item.quantity) || 1);
      return {
        ...item,
        productName: item.productName || online?.name || pos?.name || 'Item',
        buyingPrice,
        sellingPrice,
        quantity,
        total: roundMoney(sellingPrice * quantity),
      };
    });
    const subtotal = roundMoney(items.reduce((sum, item) => sum + item.total, 0));
    const deliveryCharge = Math.max(0, Number(orderData.deliveryCharge) || 0);
    const deliveryPayer = orderData.deliveryPayer || 'Customer';
    const discount = roundMoney(
      Math.min(
        Math.max(0, Number(orderData.discount) || 0),
        subtotal + (deliveryPayer === 'Customer' ? deliveryCharge : 0)
      )
    );
    const grandTotal = roundMoney(
      deliveryPayer === 'Customer'
        ? Math.max(0, subtotal + deliveryCharge - discount)
        : Math.max(0, subtotal - discount)
    );
    const courierCost =
      orderData.courierCost !== undefined
        ? Math.max(0, Number(orderData.courierCost) || 0)
        : deliveryCharge;
    const paymentMethod = orderData.paymentMethod || 'COD';
    const initialStatus = orderData.status || 'Pending';
    const isInactive = initialStatus === 'Cancelled' || initialStatus === 'Returned';

    const newOrder: OnlineOrder = {
      id: newRecordId('ord'),
      orderNo: orderData.orderNo || generateDocumentNumber('ONL'),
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
      // Owner absorbs the actual courier cost when delivery is free.
      ownerDeliveryExpense: deliveryPayer === 'Owner' ? courierCost : 0,
      paymentMethod,
      paymentStatus: orderData.paymentStatus || 'Pending',
      status: initialStatus,
      courierName: orderData.courierName,
      trackingNumber: orderData.trackingNumber,
      notes: orderData.notes,
      codAmount: paymentMethod === 'COD' ? grandTotal : 0,
      codCollected: false,
      codCollectedAmount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Stock is deducted once, in aggregate, and only when the
    // order is live; insufficient stock blocks the order.
    if (!isInactive) {
      const deducted = await applyOnlineStockDelta(items, -1, currentUserId);
      if (!deducted) {
        const msg = 'Not enough stock for one or more items in this online order.';
        alert(msg);
        throw new Error(msg);
      }
    }

    const existingCustomer = orderData.customerId
      ? onlineCustomers.find((c) => c.id === orderData.customerId)
      : onlineCustomers.find(
          (c) => c.phone && c.phone === newOrder.customerPhone
        );
    if (existingCustomer) {
      newOrder.customerId = existingCustomer.id;
      if (!isInactive) {
        await updateOnlineCustomer(
          existingCustomer.id,
          {
            totalOrders: (Number(existingCustomer.totalOrders) || 0) + 1,
            totalSpent: roundMoney(
              (Number(existingCustomer.totalSpent) || 0) + grandTotal
            ),
            lastOrderDate: new Date().toISOString(),
            address: newOrder.deliveryAddress || existingCustomer.address,
            city: newOrder.deliveryCity || existingCustomer.city,
          },
          true
        );
      }
    } else if (newOrder.customerName && newOrder.customerPhone) {
      const createdCust = await createOnlineCustomer(
        {
          name: newOrder.customerName,
          phone: newOrder.customerPhone,
          email: newOrder.customerEmail,
          address: newOrder.deliveryAddress,
          city: newOrder.deliveryCity,
          totalOrders: isInactive ? 0 : 1,
          totalSpent: isInactive ? 0 : grandTotal,
          lastOrderDate: new Date().toISOString(),
        },
        true
      );
      newOrder.customerId = createdCust.id;
    }

    const updatedOrders = [newOrder, ...onlineOrders];
    setOnlineOrders(updatedOrders);
    localStorage.setItem(`biz_online_orders_${currentUserId}`, JSON.stringify(updatedOrders));
    await offlineDb.setCollection(currentUserId, 'onlineOrders', updatedOrders).catch(() => {});
    if (currentUserId !== 'default') {
      const saved = await persistCollection(
        currentUserId,
        'onlineOrders',
        { items: updatedOrders },
        'Saving online order'
      );
      if (!saved) {
        // Kept locally + queued; the toast already surfaced it.
        await syncQueueService.enqueue('CREATE_ONLINE_ORDER', newOrder);
      }
    }
    return newOrder;
  };

  const updateOnlineOrder = async (
    orderId: string,
    updates: Partial<OnlineOrder>,
    internal = false
  ) => {
    if (!internal) requirePermission('sales', 'updating online orders');
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const existing = onlineOrders.find((o) => o.id === orderId);
    if (!existing) return;

    const merged: OnlineOrder = {
      ...existing,
      ...updates,
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };
    // Financial fields are recomputed together so grandTotal /
    // codAmount can never diverge from items+delivery-discount.
    const financialTouched =
      updates.items !== undefined ||
      updates.subtotal !== undefined ||
      updates.deliveryCharge !== undefined ||
      updates.deliveryPayer !== undefined ||
      updates.discount !== undefined ||
      updates.grandTotal !== undefined;
    if (financialTouched) {
      merged.items = (merged.items || []).map((item) => ({
        ...item,
        quantity: Math.max(1, Number(item.quantity) || 1),
        sellingPrice: Number(item.sellingPrice) || 0,
        buyingPrice: Number(item.buyingPrice) || 0,
        total: roundMoney(
          (Number(item.sellingPrice) || 0) * Math.max(1, Number(item.quantity) || 1)
        ),
      }));
      merged.subtotal = roundMoney(
        merged.items.reduce((sum, item) => sum + item.total, 0)
      );
      merged.deliveryCharge = Math.max(0, Number(merged.deliveryCharge) || 0);
      merged.discount = roundMoney(
        Math.min(
          Math.max(0, Number(merged.discount) || 0),
          merged.subtotal +
            (merged.deliveryPayer === 'Customer' ? merged.deliveryCharge : 0)
        )
      );
      merged.grandTotal = roundMoney(
        merged.deliveryPayer === 'Customer'
          ? Math.max(0, merged.subtotal + merged.deliveryCharge - merged.discount)
          : Math.max(0, merged.subtotal - merged.discount)
      );
      merged.ownerDeliveryExpense =
        merged.deliveryPayer === 'Owner'
          ? Math.max(0, Number(merged.courierCost ?? merged.deliveryCharge) || 0)
          : 0;
      if (merged.paymentMethod === 'COD') {
        merged.codAmount = merged.grandTotal;
        const collected = Number(merged.codCollectedAmount) || 0;
        merged.codCollected = collected >= merged.codAmount && merged.codAmount > 0;
        if (merged.status !== 'Cancelled' && merged.status !== 'Returned') {
          merged.paymentStatus = merged.codCollected
            ? 'Paid'
            : collected > 0
              ? 'Partially Paid'
              : 'Pending';
        }
      }
    }
    // Item changes on a live order move stock by the delta.
    const wasInactive = existing.status === 'Cancelled' || existing.status === 'Returned';
    const isInactive = merged.status === 'Cancelled' || merged.status === 'Returned';
    if (updates.items !== undefined && !wasInactive && !isInactive) {
      // Aggregate EVERY item's stock delta first, then apply them in
      // ONE call / ONE persist (audit H7). Quantity up = deduct more
      // (negative stock delta), quantity down / item removed =
      // restore (positive). Validation happens for all items before
      // anything is applied, so a failure changes no stock at all
      // and a retry cannot double-deduct.
      const before = aggregateOrderQty(existing.items || []);
      const after = aggregateOrderQty(merged.items || []);
      const deltaByProduct = new Map<string, number>();
      new Set([...before.keys(), ...after.keys()]).forEach((productId) => {
        const qtyDelta = (after.get(productId) || 0) - (before.get(productId) || 0);
        if (qtyDelta !== 0) deltaByProduct.set(productId, -qtyDelta);
      });
      const ok = await applyOnlineStockDeltaMap(deltaByProduct, currentUserId);
      if (!ok) {
        const msg = 'Not enough stock for the updated online order items.';
        alert(msg);
        throw new Error(msg);
      }
    }

    const updated = onlineOrders.map((o) => (o.id === orderId ? merged : o));
    setOnlineOrders(updated);
    localStorage.setItem(`biz_online_orders_${currentUserId}`, JSON.stringify(updated));
    await offlineDb.setCollection(currentUserId, 'onlineOrders', updated).catch(() => {});
    if (currentUserId !== 'default') {
      const ok = await persistCollection(
        currentUserId,
        'onlineOrders',
        { items: updated },
        'Saving online order'
      );
      if (!ok) await syncQueueService.enqueue('UPDATE_ONLINE_ORDER', merged);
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
    if (status === 'Cancelled' || status === 'Returned') {
      requireAnyPermission(['sales', 'refund'], 'cancelling/returning online orders');
    } else {
      requirePermission('sales', 'updating online order status');
    }
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const existing = onlineOrders.find((o) => o.id === orderId);
    if (!existing || existing.status === status) return;
    const previousStatus = existing.status;
    const wasInactive = previousStatus === 'Cancelled' || previousStatus === 'Returned';
    const isInactive = status === 'Cancelled' || status === 'Returned';
    const opts =
      typeof optionsOrReason === 'string'
        ? { reason: optionsOrReason, notes: optionsOrReason }
        : optionsOrReason || {};
    const updates: Partial<OnlineOrder> = {
      status,
      updatedAt: new Date().toISOString(),
      ...(opts.notes ? { notes: opts.notes } : {}),
    };

    if (status === 'Confirmed') {
      updates.confirmedAt = existing.confirmedAt || new Date().toISOString();
    } else if (status === 'Processing') {
      updates.packagedAt = existing.packagedAt || new Date().toISOString();
    } else if (status === 'Shipped') {
      updates.shippedAt = existing.shippedAt || new Date().toISOString();
    } else if (status === 'Delivered') {
      updates.deliveredAt = new Date().toISOString();
      if (existing.paymentMethod !== 'COD') updates.paymentStatus = 'Paid';
    } else if (status === 'Cancelled') {
      updates.cancelledAt = new Date().toISOString();
      updates.cancellationReason =
        opts.cancellationReason || opts.reason || existing.cancellationReason || 'Order Cancelled';
      updates.cancelledBy = opts.cancelledBy || user?.ownerName || user?.name || user?.email || 'Admin';
      updates.cancellationStage = opts.cancellationStage || previousStatus;
      // Paid orders are refunded; unpaid COD is simply cancelled.
      const wasPaid =
        existing.paymentStatus === 'Paid' ||
        existing.codCollected ||
        (Number(existing.codCollectedAmount) || 0) > 0;
      updates.paymentStatus = wasPaid ? 'Refunded' : 'Cancelled';
      const isAfterCourier =
        previousStatus === 'Shipped' ||
        previousStatus === 'Processing' ||
        opts.cancellationStage === 'Shipped' ||
        opts.cancellationStage === 'Processing';
      const courierFee =
        opts.courierCost !== undefined
          ? Math.max(0, Number(opts.courierCost) || 0)
          : isAfterCourier
            ? Math.max(0, Number(existing.courierCost ?? existing.deliveryCharge) || 0)
            : 0;
      const cancelFee =
        opts.cancellationCost !== undefined
          ? Math.max(0, Number(opts.cancellationCost) || 0)
          : courierFee;
      const totalLost =
        opts.totalLoss !== undefined ? Math.max(0, Number(opts.totalLoss) || 0) : cancelFee;
      updates.courierCost = courierFee;
      updates.cancellationCost = cancelFee;
      updates.totalLoss = totalLost;
      updates.financialImpact = totalLost > 0 ? -totalLost : 0;
    } else if (status === 'Returned') {
      updates.returnedAt = new Date().toISOString();
      updates.returnReason =
        opts.returnReason || opts.reason || existing.returnReason || 'Parcel returned by customer';
      updates.returnedBy = opts.returnedBy || user?.ownerName || user?.name || user?.email || 'Admin';
      updates.paymentStatus = 'Refunded';
      const courierReturnCost = Math.max(
        0,
        Number(
          opts.returnCourierCost ??
            opts.courierCost ??
            existing.courierCost ??
            existing.deliveryCharge ??
            0
        ) || 0
      );
      const totalReturnLoss = Math.max(
        0,
        Number(opts.totalReturnLoss ?? opts.totalLoss ?? courierReturnCost) || 0
      );
      updates.courierCost = courierReturnCost;
      updates.returnCourierCost = courierReturnCost;
      updates.totalReturnLoss = totalReturnLoss;
      updates.totalLoss = totalReturnLoss;
      updates.financialImpact = totalReturnLoss > 0 ? -totalReturnLoss : 0;
    }

    // Stock + customer stats move exactly once per lifecycle
    // transition: live -> inactive restores, inactive -> live
    // re-deducts (and can fail on insufficient stock).
    if (!wasInactive && isInactive) {
      await applyOnlineStockDelta(existing.items || [], 1, currentUserId);
      await adjustOnlineCustomerStats(existing, -1);
    } else if (wasInactive && !isInactive) {
      const deducted = await applyOnlineStockDelta(existing.items || [], -1, currentUserId);
      if (!deducted) {
        const msg = 'Not enough stock to reactivate this online order.';
        alert(msg);
        throw new Error(msg);
      }
      await adjustOnlineCustomerStats(existing, 1);
      updates.financialImpact = 0;
      updates.totalLoss = 0;
      updates.cancellationCost = 0;
      updates.totalReturnLoss = 0;
      if (existing.paymentMethod === 'COD') {
        const collected = Number(existing.codCollectedAmount) || 0;
        updates.paymentStatus =
          collected >= (Number(existing.codAmount) || existing.grandTotal)
            ? 'Paid'
            : collected > 0
              ? 'Partially Paid'
              : 'Pending';
      } else if (status !== 'Delivered') {
        updates.paymentStatus = 'Pending';
      }
    }

    await updateOnlineOrder(orderId, updates, true);
  };

  const deleteOnlineOrder = async (orderId: string) => {
    requireAnyPermission(['sales', 'refund'], 'deleting online orders');
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const existing = onlineOrders.find((o) => o.id === orderId);
    if (!existing) return;
    const wasInactive = existing.status === 'Cancelled' || existing.status === 'Returned';
    if (!wasInactive) {
      await applyOnlineStockDelta(existing.items || [], 1, currentUserId);
      await adjustOnlineCustomerStats(existing, -1);
    }
    const updated = onlineOrders.filter((o) => o.id !== orderId);
    setOnlineOrders(updated);
    localStorage.setItem(`biz_online_orders_${currentUserId}`, JSON.stringify(updated));
    await offlineDb.setCollection(currentUserId, 'onlineOrders', updated).catch(() => {});
    if (currentUserId !== 'default') {
      await persistCollection(
        currentUserId,
        'onlineOrders',
        { items: updated },
        'Deleting online order'
      );
    }
  };

  const recordCodCollection = async (
    orderId: string,
    amount: number,
    courierNote?: string
  ) => {
    requireAnyPermission(['customerDue', 'sales'], 'recording COD collection');
    const existing = onlineOrders.find((o) => o.id === orderId);
    if (!existing) return;
    if (existing.status === 'Cancelled' || existing.status === 'Returned') {
      const msg = 'COD cannot be collected on a cancelled/returned order.';
      alert(msg);
      throw new Error(msg);
    }
    // codAmount is the amount due and never overwritten by a
    // collection; collections accumulate in codCollectedAmount.
    // Partial collection stays Partially Paid, not Paid.
    const codDue = Math.max(
      0,
      Number(existing.codAmount) || Number(existing.grandTotal) || 0
    );
    const previouslyCollected = Math.max(0, Number(existing.codCollectedAmount) || 0);
    const applied = roundMoney(
      Math.min(Math.max(0, Number(amount) || 0), Math.max(0, codDue - previouslyCollected))
    );
    const collectedTotal = roundMoney(previouslyCollected + applied);
    const fullyCollected = codDue > 0 && collectedTotal >= codDue;
    await updateOnlineOrder(
      orderId,
      {
        codAmount: codDue,
        codCollectedAmount: collectedTotal,
        codCollected: fullyCollected,
        codCollectedAt: new Date().toISOString(),
        paymentStatus: fullyCollected ? 'Paid' : collectedTotal > 0 ? 'Partially Paid' : 'Pending',
        ...(courierNote
          ? {
              notes: existing.notes
                ? `${existing.notes}\n${courierNote}`
                : courierNote,
            }
          : {}),
      },
      true
    );
  };

  const createOnlineProduct = async (
    productData: Partial<OnlineProduct> & { name: string; sellingPrice: number }
  ): Promise<OnlineProduct> => {
    requirePermission('createProduct', 'adding online products');
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const newProduct: OnlineProduct = {
      id: productData.id || newRecordId('onl_prod'),
      name: productData.name,
      sku: productData.sku || `ONL-${randomToken(8)}`,
      barcode: productData.barcode,
      category: productData.category || 'General',
      buyingPrice: Number(productData.buyingPrice) || 0,
      sellingPrice: Number(productData.sellingPrice) || 0,
      stock: Math.max(0, Number(productData.stock) || 0),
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
    await offlineDb.setCollection(currentUserId, 'onlineProducts', updated).catch(() => {});
    if (currentUserId !== 'default') {
      await persistCollection(
        currentUserId,
        'onlineProducts',
        { items: updated },
        'Saving online product'
      );
    }
    return newProduct;
  };

  const updateOnlineProduct = async (
    productIdOrData: string | OnlineProduct,
    updates?: Partial<OnlineProduct>
  ) => {
    requirePermission('editProduct', 'editing online products');
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const targetId = typeof productIdOrData === 'string' ? productIdOrData : productIdOrData.id;
    const targetUpdates = typeof productIdOrData === 'string' ? updates || {} : productIdOrData;
    const updated = onlineProducts.map((prod) =>
      prod.id === targetId
        ? {
            ...prod,
            ...targetUpdates,
            id: prod.id,
            stock: Math.max(0, Number(targetUpdates.stock ?? prod.stock) || 0),
            updatedAt: new Date().toISOString(),
          }
        : prod
    );
    setOnlineProducts(updated);
    localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updated));
    await offlineDb.setCollection(currentUserId, 'onlineProducts', updated).catch(() => {});
    if (currentUserId !== 'default') {
      await persistCollection(
        currentUserId,
        'onlineProducts',
        { items: updated },
        'Saving online product'
      );
    }
  };

  const deleteOnlineProduct = async (productId: string) => {
    requirePermission('deleteProduct', 'deleting online products');
    const currentUserId = (!isDemoMode && getStoreId()) || 'default';
    const updated = onlineProducts.filter((prod) => prod.id !== productId);
    setOnlineProducts(updated);
    localStorage.setItem(`biz_online_products_${currentUserId}`, JSON.stringify(updated));
    await offlineDb.setCollection(currentUserId, 'onlineProducts', updated).catch(() => {});
    if (currentUserId !== 'default') {
      await persistCollection(
        currentUserId,
        'onlineProducts',
        { items: updated },
        'Deleting online product'
      );
    }
  };

  // ==============================================================

  const addPersonalContact = async (contactData: Omit<PersonalContact, 'id' | 'createdAt'>): Promise<PersonalContact> => {
    const currentUserId = (!isDemoMode && user?.id) || 'default';
    const newContact: PersonalContact = {
      id: newRecordId('pcon'),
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
        await persistCollection(currentUserId, 'personalLedgerContacts', { items: updated });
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
        await persistCollection(currentUserId, 'personalLedgerContacts', { items: updated });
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
        await persistCollection(currentUserId, 'personalLedgerContacts', { items: updatedContacts });
        await persistCollection(currentUserId, 'personalLedgerTransactions', { items: updatedTxs });
      } catch (e) {}
    }
  };

  const addPersonalTransaction = async (
    txData: Omit<PersonalTransaction, 'id' | 'createdAt'>
  ): Promise<PersonalTransaction> => {
    const currentUserId = (!isDemoMode && user?.id) || 'default';
    const newTx: PersonalTransaction = {
      id: newRecordId('ptx'),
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
        await persistCollection(currentUserId, 'personalLedgerTransactions', { items: updated });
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
        await persistCollection(currentUserId, 'personalLedgerTransactions', { items: updated });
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
        await persistCollection(currentUserId, 'personalLedgerTransactions', { items: updated });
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
        cloudSyncError,
        dismissCloudSyncError,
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
        addOpeningDue,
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
        refreshDevices,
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
      {cloudSyncError && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 24,
            transform: 'translateX(-50%)',
            zIndex: 9999,
            maxWidth: 'min(92vw, 560px)',
            background: '#7f1d1d',
            color: '#fff',
            borderRadius: 12,
            padding: '12px 16px',
            boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
            display: 'flex',
            gap: 12,
            alignItems: 'flex-start',
            fontSize: 13,
            lineHeight: 1.45,
          }}
        >
          <span style={{ flex: 1 }}>{cloudSyncError}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={dismissCloudSyncError}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#fff',
              cursor: 'pointer',
              fontWeight: 800,
              fontSize: 16,
              lineHeight: 1,
              padding: 2,
            }}
          >
            ×
          </button>
        </div>
      )}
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
