import { BillingCycle } from '../types';
import { PRICING_CONFIG, calculatePlanPricing } from './pricing';
import { PADDLE_CONFIG } from './paddle';
import type { PlatformPaymentSettings } from '../services/platformSettings';

export type PaymentRegionId = 'international' | 'bangladesh';

export interface PlanPricingPeriod {
  monthly: number;
  sixMonths: number;
  six_months?: number;
  yearly: number;
  fiveYear: number;
  five_year?: number;
}

export interface PaymentProviderConfig {
  id: string;
  name: string;
  region: PaymentRegionId;
  enabled: boolean;
  currency: string; // 'USD' | 'BDT'
  currencySymbol: string; // '$' | '৳'
  description: string;
  badge?: string;
  logoType?: 'paddle' | 'paypal' | 'stripe' | 'card' | 'bkash' | 'nagad' | 'rocket' | 'bank';
  instructions?: {
    accountName?: string;
    accountNumber?: string;
    branch?: string;
    note?: string;
  };
  supportedPlans: {
    Pro: PlanPricingPeriod;
    Premium: PlanPricingPeriod;
    Business?: PlanPricingPeriod; // Alias for Premium
  };
}

export interface PaymentRegionConfig {
  id: PaymentRegionId;
  title: string;
  subtitle: string;
  currency: string;
  currencySymbol: string;
}

export const PAYMENT_REGIONS: PaymentRegionConfig[] = [
  {
    id: 'bangladesh',
    title: 'Bangladesh',
    subtitle: 'Local mobile & bank payment (৳)',
    currency: 'BDT',
    currencySymbol: '৳',
  },
  {
    id: 'international',
    title: 'International',
    subtitle: 'Card / PayPal (USD)',
    currency: 'USD',
    currencySymbol: '$',
  },
];

// Calculated plan pricing for both regions
const bdProMo = calculatePlanPricing('Pro', 'monthly', true).finalTotal;
const bdPro6Mo = calculatePlanPricing('Pro', 'six_months', true).finalTotal;
const bdProYr = calculatePlanPricing('Pro', 'yearly', true).finalTotal;
const bdPro5Yr = calculatePlanPricing('Pro', 'five_year', true).finalTotal;

const bdPremMo = calculatePlanPricing('Premium', 'monthly', true).finalTotal;
const bdPrem6Mo = calculatePlanPricing('Premium', 'six_months', true).finalTotal;
const bdPremYr = calculatePlanPricing('Premium', 'yearly', true).finalTotal;
const bdPrem5Yr = calculatePlanPricing('Premium', 'five_year', true).finalTotal;

const intlProMo = calculatePlanPricing('Pro', 'monthly', false).finalTotal;
const intlPro6Mo = calculatePlanPricing('Pro', 'six_months', false).finalTotal;
const intlProYr = calculatePlanPricing('Pro', 'yearly', false).finalTotal;
const intlPro5Yr = calculatePlanPricing('Pro', 'five_year', false).finalTotal;

const intlPremMo = calculatePlanPricing('Premium', 'monthly', false).finalTotal;
const intlPrem6Mo = calculatePlanPricing('Premium', 'six_months', false).finalTotal;
const intlPremYr = calculatePlanPricing('Premium', 'yearly', false).finalTotal;
const intlPrem5Yr = calculatePlanPricing('Premium', 'five_year', false).finalTotal;

const bdSupportedPlans = {
  Pro: { monthly: bdProMo, sixMonths: bdPro6Mo, six_months: bdPro6Mo, yearly: bdProYr, fiveYear: bdPro5Yr },
  Premium: { monthly: bdPremMo, sixMonths: bdPrem6Mo, six_months: bdPrem6Mo, yearly: bdPremYr, fiveYear: bdPrem5Yr },
  Business: { monthly: bdPremMo, sixMonths: bdPrem6Mo, six_months: bdPrem6Mo, yearly: bdPremYr, fiveYear: bdPrem5Yr },
};

const intlSupportedPlans = {
  Pro: { monthly: intlProMo, sixMonths: intlPro6Mo, six_months: intlPro6Mo, yearly: intlProYr, fiveYear: intlPro5Yr },
  Premium: { monthly: intlPremMo, sixMonths: intlPrem6Mo, six_months: intlPrem6Mo, yearly: intlPremYr, fiveYear: intlPrem5Yr },
  Business: { monthly: intlPremMo, sixMonths: intlPrem6Mo, six_months: intlPrem6Mo, yearly: intlPremYr, fiveYear: intlPrem5Yr },
};

export const PAYMENT_PROVIDERS: PaymentProviderConfig[] = [
  // --- International Payment Providers (Processed through official Paddle Checkout) ---
  {
    id: 'paddle_checkout',
    name: 'Paddle Checkout',
    region: 'international',
    enabled: PADDLE_CONFIG.checkoutEnabled,
    currency: 'USD',
    currencySymbol: '$',
    description: 'Official secure global checkout with Card, PayPal, Google Pay & local methods',
    badge: 'Official Gateway',
    logoType: 'card',
    supportedPlans: intlSupportedPlans,
  },
  {
    id: 'paypal',
    name: 'PayPal',
    region: 'international',
    enabled: PADDLE_CONFIG.checkoutEnabled,
    currency: 'USD',
    currencySymbol: '$',
    description: 'Fast & secure checkout with PayPal via Paddle Checkout',
    logoType: 'paypal',
    supportedPlans: intlSupportedPlans,
  },
  {
    id: 'card',
    name: 'Credit / Debit Card',
    region: 'international',
    enabled: PADDLE_CONFIG.checkoutEnabled,
    currency: 'USD',
    currencySymbol: '$',
    description: 'Visa, Mastercard, American Express & major cards via Paddle',
    logoType: 'card',
    supportedPlans: intlSupportedPlans,
  },

  // --- Bangladesh Payment Providers (Manual / Direct Local Mobile & Bank Transfer) ---
  {
    id: 'bkash',
    name: 'bKash',
    region: 'bangladesh',
    enabled: true,
    currency: 'BDT',
    currencySymbol: '৳',
    description: 'Send Money or Payment via bKash App or USSD *247#',
    badge: 'Most Popular',
    logoType: 'bkash',
    instructions: {
      accountName: 'YearInvo POS Ltd',
      accountNumber: '01880769909',
      note: '1. Go to bKash App -> Send Money\n2. Enter Number: 01880769909\n3. Enter Amount & Reference (Store Name)\n4. Copy TrxID and enter below.',
    },
    supportedPlans: bdSupportedPlans,
  },
  {
    id: 'nagad',
    name: 'Nagad',
    region: 'bangladesh',
    enabled: true,
    currency: 'BDT',
    currencySymbol: '৳',
    description: 'Send Money or Payment using Nagad App or USSD *167#',
    logoType: 'nagad',
    instructions: {
      accountName: 'YearInvo',
      accountNumber: '01880769909',
      note: 'Send Money to 01880769909, then enter TrxID below.',
    },
    supportedPlans: bdSupportedPlans,
  },
  {
    id: 'rocket',
    name: 'Rocket',
    region: 'bangladesh',
    enabled: true,
    currency: 'BDT',
    currencySymbol: '৳',
    description: 'Dutch-Bangla Bank Rocket mobile banking transfer (*322#)',
    logoType: 'rocket',
    instructions: {
      accountName: 'YearInvo',
      accountNumber: '01880769909',
      note: 'Send Money to 01880769909, then enter TrxID below.',
    },
    supportedPlans: bdSupportedPlans,
  },
  {
    id: 'bank_transfer',
    name: 'Bank Transfer',
    region: 'bangladesh',
    enabled: false,
    currency: 'BDT',
    currencySymbol: '৳',
    description: 'Direct EFT / NPSB / BEFTN bank transfer to company account',
    logoType: 'bank',
    instructions: {
      accountName: '',
      accountNumber: '',
      branch: '',
      note: '',
    },
    supportedPlans: bdSupportedPlans,
  },
];

export const getEnabledProviders = (region?: PaymentRegionId): PaymentProviderConfig[] => {
  return PAYMENT_PROVIDERS.filter(
    (p) =>
      p.enabled &&
      (!region || p.region === region) &&
      // A Bangladesh method with no number is a placeholder, never show it.
      (p.region !== 'bangladesh' || Boolean(p.instructions?.accountNumber))
  );
};

/**
 * Overlay the Owner Panel's global payment settings
 * (platform_settings) onto the static provider list, so what
 * Boss edits is what customers see (audit 10).
 */
export const withPlatformPaymentSettings = (
  settings: PlatformPaymentSettings
): PaymentProviderConfig[] => {
  const byId: Record<string, { enabled: boolean; number: string; accountName?: string; bankName?: string; branchName?: string; instructions?: string }> = {
    bkash: settings.bkash,
    nagad: settings.nagad,
    rocket: settings.rocket,
    bank_transfer: settings.bank,
  };
  return PAYMENT_PROVIDERS.map((p) => {
    const m = byId[p.id];
    if (!m) return p;
    return {
      ...p,
      enabled: Boolean(m.enabled && m.number),
      instructions: {
        accountName: m.accountName || settings.receiverName || '',
        accountNumber: m.number || '',
        branch: m.branchName || m.bankName || '',
        note: m.instructions || settings.transactionIdInstruction || '',
      },
    };
  });
};

export const getProviderById = (id: string): PaymentProviderConfig | undefined => {
  return PAYMENT_PROVIDERS.find((p) => p.id === id);
};


// Subscription money always goes to the platform owner. These values are
// deliberately NOT read from a customer's store settings.
export const PLATFORM_BANGLADESH_PAYMENT: Record<string, any> = {
  bkash: { enabled: true, number: '01880769909', type: 'Personal' },
  nagad: { enabled: true, number: '01880769909', type: 'Personal' },
  rocket: { enabled: true, number: '01880769909', type: 'Personal' },
  bank: {
    enabled: false,
    number: '',
    type: 'Bank Account',
    bankName: '',
    branchName: '',
    accountName: '',
    routingNumber: '',
  },
};
