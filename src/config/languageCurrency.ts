import { Language } from '../types';

export interface LanguageCurrencyPair {
  language: Language;
  languageName: string;
  languageNative: string;
  flag: string;
  currency: string; // Symbol: '৳', '$', '₹', '﷼', '€', '£'
  currencyCode: string; // 3-letter ISO: 'BDT', 'USD', 'INR', 'SAR', 'EUR', 'GBP'
  currencyLabel: string; // Display label: '৳ BDT', '$ USD', '₹ INR', '﷼ SAR', '€ EUR', '£ GBP'
}

/**
 * Language and currency are INDEPENDENT user settings.
 *
 * Changing the language must never change the currency, and changing the
 * currency must never change the language. The tables below are only:
 *  (a) the option catalogue for the language/currency dropdowns
 *      (SUPPORTED_LANGUAGE_CURRENCY_PAIRS), and
 *  (b) a way to derive INITIAL defaults for a brand-new signup
 *      (currency from country, language from browser) — see AppContext.
 * They must NOT be used inside any user-initiated change handler.
 * The two getMapped* helpers are kept only so existing call sites keep
 * compiling until their handlers are decoupled; they are deprecated and
 * no change handler should call them.
 */
export const SUPPORTED_LANGUAGE_CURRENCY_PAIRS: LanguageCurrencyPair[] = [
  {
    language: 'bn',
    languageName: 'Bengali',
    languageNative: 'বাংলা',
    flag: '🇧🇩',
    currency: '৳',
    currencyCode: 'BDT',
    currencyLabel: '৳ BDT',
  },
  {
    language: 'en',
    languageName: 'English',
    languageNative: 'English',
    flag: '🇬🇧',
    currency: '$',
    currencyCode: 'USD',
    currencyLabel: '$ USD',
  },
  {
    language: 'hi',
    languageName: 'Hindi',
    languageNative: 'हिन्दी',
    flag: '🇮🇳',
    currency: '₹',
    currencyCode: 'INR',
    currencyLabel: '₹ INR',
  },
  {
    language: 'ur',
    languageName: 'Urdu',
    languageNative: 'اردو',
    flag: '🇵🇰',
    currency: 'Rs',
    currencyCode: 'PKR',
    currencyLabel: 'Rs PKR',
  },
  {
    language: 'ar',
    languageName: 'Arabic',
    languageNative: 'العربية',
    flag: '🇸🇦',
    currency: '﷼',
    currencyCode: 'SAR',
    currencyLabel: '﷼ SAR',
  },
  {
    language: 'fr',
    languageName: 'French',
    languageNative: 'Français',
    flag: '🇫🇷',
    currency: '€',
    currencyCode: 'EUR',
    currencyLabel: '€ EUR',
  },
  {
    language: 'es',
    languageName: 'Spanish',
    languageNative: 'Español',
    flag: '🇪🇸',
    currency: '£',
    currencyCode: 'GBP',
    currencyLabel: '£ GBP',
  },
];

/**
 * 1:1 Map from Language to Currency Symbol
 */
export const LANGUAGE_TO_CURRENCY_MAP: Record<Language, string> = {
  bn: '৳',
  en: '$',
  hi: '₹',
  ur: 'Rs',
  ar: '﷼',
  fr: '€',
  es: '£',
};

/**
 * 1:1 Map from Currency Symbol/Code to Language
 */
export const CURRENCY_TO_LANGUAGE_MAP: Record<string, Language> = {
  // Bengali / BDT
  '৳': 'bn',
  'BDT': 'bn',
  
  // English / USD
  '$': 'en',
  'USD': 'en',
  
  // Hindi / INR
  '₹': 'hi',
  'INR': 'hi',

  // Urdu / PKR
  'Rs': 'ur',
  'PKR': 'ur',
  '₨': 'ur',
  
  // Arabic / SAR (and legacy AED alias)
  '﷼': 'ar',
  'SAR': 'ar',
  'د.إ': 'ar',
  'AED': 'ar',
  
  // French / EUR
  '€': 'fr',
  'EUR': 'fr',
  
  // Spanish / GBP
  '£': 'es',
  'GBP': 'es',
};

/**
 * @deprecated Do NOT call from a language-change handler. Language and
 * currency are independent: selecting a language must never rewrite the
 * currency. Kept only for initial-default derivation and so existing
 * imports keep compiling until their handlers are decoupled.
 */
export function getMappedCurrencyForLanguage(lang: Language): string {
  return LANGUAGE_TO_CURRENCY_MAP[lang] || '৳';
}

/**
 * @deprecated Do NOT call from a currency-change handler. Language and
 * currency are independent: selecting a currency must never rewrite the
 * language. Kept only for initial-default derivation and so existing
 * imports keep compiling until their handlers are decoupled.
 */
export function getMappedLanguageForCurrency(curr: string): Language {
  const clean = (curr || '').trim();
  return CURRENCY_TO_LANGUAGE_MAP[clean] || 'bn';
}

/* ------------------------------------------------------------------ */
/* Country defaults from the device locale (Boss, 2026-12-27 item 3)  */
/*                                                                    */
/* Default language/currency follow the visitor's country:            */
/* Bangladesh -> Bangla + BDT, United States -> English + USD,        */
/* anything unknown -> English + USD. Detection uses ONLY the         */
/* browser's Intl locale + IANA time zone — no external IP service.   */
/* These are defaults for people who have not chosen yet; the user    */
/* can change language/currency later in the app (Settings / header   */
/* selectors) and that saved choice always wins over detection.       */
/* ------------------------------------------------------------------ */

export interface CountryDefaults {
  countryCode: string; // ISO 3166-1 alpha-2, '' when unknown
  countryName: string;
  language: Language;
  currency: string; // symbol stored in settings, e.g. '৳', '$'
  currencyCode: string; // 'BDT', 'USD', ...
  timeZone: string;
}

const COUNTRY_DEFAULTS: Record<string, Omit<CountryDefaults, 'timeZone'>> = {
  BD: { countryCode: 'BD', countryName: 'Bangladesh', language: 'bn', currency: '৳', currencyCode: 'BDT' },
  US: { countryCode: 'US', countryName: 'United States', language: 'en', currency: '$', currencyCode: 'USD' },
  GB: { countryCode: 'GB', countryName: 'United Kingdom', language: 'en', currency: '£', currencyCode: 'GBP' },
  CA: { countryCode: 'CA', countryName: 'Canada', language: 'en', currency: '$', currencyCode: 'CAD' },
  AU: { countryCode: 'AU', countryName: 'Australia', language: 'en', currency: '$', currencyCode: 'AUD' },
  IN: { countryCode: 'IN', countryName: 'India', language: 'hi', currency: '₹', currencyCode: 'INR' },
  PK: { countryCode: 'PK', countryName: 'Pakistan', language: 'ur', currency: 'Rs', currencyCode: 'PKR' },
  SA: { countryCode: 'SA', countryName: 'Saudi Arabia', language: 'ar', currency: '﷼', currencyCode: 'SAR' },
  AE: { countryCode: 'AE', countryName: 'United Arab Emirates', language: 'ar', currency: 'د.إ', currencyCode: 'AED' },
  QA: { countryCode: 'QA', countryName: 'Qatar', language: 'ar', currency: '﷼', currencyCode: 'QAR' },
  KW: { countryCode: 'KW', countryName: 'Kuwait', language: 'ar', currency: 'د.ك', currencyCode: 'KWD' },
  OM: { countryCode: 'OM', countryName: 'Oman', language: 'ar', currency: '﷼', currencyCode: 'OMR' },
  EG: { countryCode: 'EG', countryName: 'Egypt', language: 'ar', currency: '£', currencyCode: 'EGP' },
  FR: { countryCode: 'FR', countryName: 'France', language: 'fr', currency: '€', currencyCode: 'EUR' },
  ES: { countryCode: 'ES', countryName: 'Spain', language: 'es', currency: '€', currencyCode: 'EUR' },
  MX: { countryCode: 'MX', countryName: 'Mexico', language: 'es', currency: '$', currencyCode: 'MXN' },
};

const FALLBACK_DEFAULTS: Omit<CountryDefaults, 'timeZone'> = {
  countryCode: '',
  countryName: 'Other International',
  language: 'en',
  currency: '$',
  currencyCode: 'USD',
};

/** IANA time zone -> country. Only zones we can map confidently. */
const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'Asia/Dhaka': 'BD',
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN',
  'Asia/Karachi': 'PK',
  'Asia/Riyadh': 'SA',
  'Asia/Dubai': 'AE',
  'Asia/Qatar': 'QA',
  'Asia/Kuwait': 'KW',
  'Asia/Muscat': 'OM',
  'Africa/Cairo': 'EG',
  'Europe/London': 'GB',
  'Europe/Paris': 'FR',
  'Europe/Madrid': 'ES',
  'America/Mexico_City': 'MX',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Winnipeg': 'CA',
  'America/Edmonton': 'CA', 'America/Halifax': 'CA', 'America/St_Johns': 'CA',
  'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU', 'Australia/Hobart': 'AU',
  // United States zones
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US',
  'America/Phoenix': 'US', 'America/Los_Angeles': 'US', 'America/Anchorage': 'US',
  'Pacific/Honolulu': 'US', 'America/Detroit': 'US', 'America/Indiana/Indianapolis': 'US',
  'America/Kentucky/Louisville': 'US', 'America/Boise': 'US', 'America/Juneau': 'US',
  'America/Nome': 'US', 'America/Sitka': 'US', 'America/Yakutat': 'US',
  'America/Menominee': 'US', 'America/North_Dakota/Center': 'US',
};

/** Country name (as stored on the profile / picked at signup) -> defaults. */
export function getDefaultsForCountry(country?: string | null): CountryDefaults {
  const raw = (country || '').trim();
  if (!raw) return { ...FALLBACK_DEFAULTS, timeZone: 'UTC' };
  const byCode = COUNTRY_DEFAULTS[raw.toUpperCase()];
  if (byCode) return { ...byCode, timeZone: defaultTimeZoneFor(byCode.countryCode) };
  const lower = raw.toLowerCase();
  for (const entry of Object.values(COUNTRY_DEFAULTS)) {
    if (entry.countryName.toLowerCase() === lower) {
      return { ...entry, timeZone: defaultTimeZoneFor(entry.countryCode) };
    }
  }
  if (lower.includes('bangladesh')) return { ...COUNTRY_DEFAULTS.BD, timeZone: 'Asia/Dhaka' };
  if (lower.includes('united states') || lower === 'usa' || lower.includes('america')) {
    return { ...COUNTRY_DEFAULTS.US, timeZone: 'America/New_York' };
  }
  if (lower.includes('emirates') || lower.includes('dubai')) {
    return { ...COUNTRY_DEFAULTS.AE, timeZone: 'Asia/Dubai' };
  }
  return { ...FALLBACK_DEFAULTS, countryName: raw, timeZone: 'UTC' };
}

function defaultTimeZoneFor(countryCode: string): string {
  switch (countryCode) {
    case 'BD': return 'Asia/Dhaka';
    case 'IN': return 'Asia/Kolkata';
    case 'PK': return 'Asia/Karachi';
    case 'SA': return 'Asia/Riyadh';
    case 'AE': return 'Asia/Dubai';
    case 'GB': return 'Europe/London';
    case 'FR': return 'Europe/Paris';
    case 'ES': return 'Europe/Madrid';
    case 'CA': return 'America/Toronto';
    case 'AU': return 'Australia/Sydney';
    case 'US': return 'America/New_York';
    default: return 'UTC';
  }
}

let cachedDetected: CountryDefaults | null = null;

/**
 * Detect the visitor's country defaults from the device only:
 * IANA time zone first (Asia/Dhaka -> Bangladesh), then the Intl
 * locale region (bn-BD / en-US), then a Bangla locale language.
 * Falls back to English + USD. Never calls an external IP service.
 */
export function detectCountryDefaults(): CountryDefaults {
  if (cachedDetected) return cachedDetected;
  let timeZone = 'UTC';
  let locales: string[] = [];
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (e) { /* keep UTC */ }
  try {
    locales = [
      ...(typeof navigator !== 'undefined' ? navigator.languages || [] : []),
      ...(typeof navigator !== 'undefined' && navigator.language ? [navigator.language] : []),
      Intl.DateTimeFormat().resolvedOptions().locale || '',
    ].filter(Boolean);
  } catch (e) { /* keep empty */ }

  const fromZone = TIMEZONE_TO_COUNTRY[timeZone];
  if (fromZone && COUNTRY_DEFAULTS[fromZone]) {
    cachedDetected = { ...COUNTRY_DEFAULTS[fromZone], timeZone };
    return cachedDetected;
  }

  for (const locale of locales) {
    try {
      const region = new Intl.Locale(locale).region;
      if (region && COUNTRY_DEFAULTS[region]) {
        cachedDetected = { ...COUNTRY_DEFAULTS[region], timeZone };
        return cachedDetected;
      }
    } catch (e) { /* try next locale */ }
    const match = /[-_]([A-Za-z]{2})\b/.exec(locale);
    const region = match?.[1]?.toUpperCase();
    if (region && COUNTRY_DEFAULTS[region]) {
      cachedDetected = { ...COUNTRY_DEFAULTS[region], timeZone };
      return cachedDetected;
    }
  }

  // A Bangla device language with no region still means Bangladesh.
  if (locales.some((l) => l.toLowerCase().startsWith('bn'))) {
    cachedDetected = { ...COUNTRY_DEFAULTS.BD, timeZone };
    return cachedDetected;
  }

  cachedDetected = { ...FALLBACK_DEFAULTS, timeZone };
  return cachedDetected;
}

/* ------------------------------------------------------------------ */
/* Store types by country (Boss, 2026-12-27 item 5)                   */
/*                                                                    */
/* The signup store-type list and the business-type setup modal show  */
/* the types that fit the user's country: Bangladesh shop types for   */
/* BD, general/US types elsewhere. `value` stays one of the canonical */
/* BusinessType values so module recommendations keep working.        */
/* ------------------------------------------------------------------ */

export interface StoreTypeOption {
  value: string;
  label: string;
  labelBn: string;
  description: string;
  descriptionBn: string;
}

const BD_STORE_TYPES: StoreTypeOption[] = [
  { value: 'Grocery', label: 'Grocery & Mudi Dokan', labelBn: 'মুদি দোকান ও গ্রোসারি', description: 'Daily food items, staples, expiry tracking & fast POS.', descriptionBn: 'নিত্যপ্রয়োজনীয় খাবার, মেয়াদ ট্র্যাকিং ও দ্রুত POS।' },
  { value: 'Retail Shop', label: 'Retail & Departmental Store', labelBn: 'খুচরা ও ডিপার্টমেন্টাল স্টোর', description: 'General merchandise, stationery, departmental stores, and mini marts.', descriptionBn: 'সাধারণ প্রোডাক্ট, স্টেশনারি, ডিপার্টমেন্টাল স্টোর ও মিনি মার্ট।' },
  { value: 'Pharmacy', label: 'Pharmacy & Medicine Shop', labelBn: 'ফার্মেসি ও ঔষধের দোকান', description: 'Medicine batches, strict expiry date management & quick search.', descriptionBn: 'ঔষধের ব্যাচ, মেয়াদের তারিখ ম্যানেজমেন্ট ও দ্রুত খোঁজ।' },
  { value: 'Clothing', label: 'Clothing & Fashion Shop', labelBn: 'পোশাক ও ফ্যাশন শপ', description: 'Apparel, shoes, fabrics, barcode tags & size varieties.', descriptionBn: 'পোশাক, জুতা, কাপড়, বারকোড ট্যাগ ও সাইজের ভ্যারাইটি।' },
  { value: 'Hardware', label: 'Hardware & Sanitary Shop', labelBn: 'হার্ডওয়্যার ও স্যানিটারি দোকান', description: 'Construction tools, sanitary ware, supplier ledgers & customer dues.', descriptionBn: 'নির্মাণ সরঞ্জাম, স্যানিটারি প্রোডাক্ট, সাপ্লায়ার খাতা ও বাকি।' },
  { value: 'Electronics', label: 'Electronics & Mobile Shop', labelBn: 'ইলেকট্রনিক্স ও মোবাইল শপ', description: 'Mobile phones, appliances, accessories & serial tracking.', descriptionBn: 'মোবাইল ফোন, ইলেকট্রনিক্স, অ্যাক্সেসরিজ ও সিরিয়াল ট্র্যাকিং।' },
  { value: 'Restaurant / Food', label: 'Restaurant, Hotel & Cafe', labelBn: 'রেস্টুরেন্ট, হোটেল ও ক্যাফে', description: 'Fast kitchen orders, table billing, recipe stock & instant receipts.', descriptionBn: 'দ্রুত কিচেন অর্ডার, টেবিল বিলিং, রেসিপি স্টক ও রসিদ।' },
  { value: 'Beauty / Salon', label: 'Beauty Parlour & Salon', labelBn: 'বিউটি পার্লার ও সেলুন', description: 'Service packages, appointment billing & loyalty points.', descriptionBn: 'সার্ভিস প্যাকেজ, অ্যাপয়েন্টমেন্ট বিলিং ও লয়ালটি পয়েন্ট।' },
  { value: 'Service Business', label: 'Service & Repair Business', labelBn: 'সার্ভিস ও মেরামত ব্যবসা', description: 'Agencies, consultants, repair shops, invoices & dues.', descriptionBn: 'এজেন্সি, কনসালট্যান্ট, মেরামত দোকান, ইনভয়েস ও বাকি।' },
  { value: 'Other', label: 'Other Business Type', labelBn: 'অন্যান্য ব্যবসা', description: 'Custom configuration with all modules ready to tune as you grow.', descriptionBn: 'সব মডিউলসহ কাস্টম সেটআপ, ব্যবসা বাড়লে সাজিয়ে নিন।' },
];

const GENERAL_STORE_TYPES: StoreTypeOption[] = [
  { value: 'Retail Shop', label: 'Retail Store', labelBn: 'খুচরা দোকান / রিটেইল শপ', description: 'General merchandise, convenience stores, and mini marts.', descriptionBn: 'সাধারণ প্রোডাক্ট, কনভেনিয়েন্স স্টোর ও মিনি মার্ট।' },
  { value: 'Grocery', label: 'Grocery & Supermarket', labelBn: 'মুদি দোকান ও সুপারশপ', description: 'Daily food items, staples, perishable goods, expiry tracking & fast POS.', descriptionBn: 'নিত্যপ্রয়োজনীয় খাবার, মেয়াদ ট্র্যাকিং ও দ্রুত POS।' },
  { value: 'Clothing', label: 'Clothing & Fashion', labelBn: 'পোশাক ও ফ্যাশন শপ', description: 'Apparel, shoes, fabrics, barcode tags, customer loyalty & size varieties.', descriptionBn: 'পোশাক, জুতা, কাপড়, বারকোড ট্যাগ ও সাইজের ভ্যারাইটি।' },
  { value: 'Electronics', label: 'Electronics & Gadgets', labelBn: 'ইলেকট্রনিক্স ও গ্যাজেট', description: 'Mobile phones, appliances, accessories, serial tracking & supplier dues.', descriptionBn: 'মোবাইল ফোন, ইলেকট্রনিক্স, অ্যাক্সেসরিজ ও সিরিয়াল ট্র্যাকিং।' },
  { value: 'Pharmacy', label: 'Pharmacy & Healthcare', labelBn: 'ফার্মেসি ও ঔষধের দোকান', description: 'Medicine batches, strict expiry date management & quick search.', descriptionBn: 'ঔষধের ব্যাচ, মেয়াদের তারিখ ম্যানেজমেন্ট ও দ্রুত খোঁজ।' },
  { value: 'Restaurant / Food', label: 'Restaurant / Cafe / Food Court', labelBn: 'রেস্টুরেন্ট ও ক্যাফে', description: 'Fast kitchen orders, table billing, recipe stock & instant receipts.', descriptionBn: 'দ্রুত কিচেন অর্ডার, টেবিল বিলিং, রেসিপি স্টক ও রসিদ।' },
  { value: 'Hardware', label: 'Hardware & Building Supplies', labelBn: 'হার্ডওয়্যার ও স্যানিটারি', description: 'Construction tools, building supplies, supplier ledgers & customer dues.', descriptionBn: 'নির্মাণ সরঞ্জাম, সাপ্লায়ার খাতা ও বাকি।' },
  { value: 'Beauty / Salon', label: 'Beauty / Salon / Spa', labelBn: 'বিউটি পার্লার ও সেলুন', description: 'Service packages, appointment billing, loyalty points & staff commissions.', descriptionBn: 'সার্ভিস প্যাকেজ, অ্যাপয়েন্টমেন্ট বিলিং ও লয়ালটি পয়েন্ট।' },
  { value: 'Service Business', label: 'Service Business', labelBn: 'সার্ভিস ও সেবা ব্যবসা', description: 'Agencies, consultants, repair shops, invoices, dues & expense tracking.', descriptionBn: 'এজেন্সি, কনসালট্যান্ট, মেরামত দোকান, ইনভয়েস ও বাকি।' },
  { value: 'Other', label: 'Other Business Type', labelBn: 'অন্যান্য ব্যবসা', description: 'Custom configuration with all modules ready to tune as you grow.', descriptionBn: 'সব মডিউলসহ কাস্টম সেটআপ, ব্যবসা বাড়লে সাজিয়ে নিন।' },
];

/**
 * Store types for a country name/code. Bangladesh gets the BD list;
 * every other country gets the general list. With no country given,
 * the detected device country decides.
 */
export function getStoreTypesForCountry(country?: string | null): StoreTypeOption[] {
  const defaults = country ? getDefaultsForCountry(country) : detectCountryDefaults();
  return defaults.countryCode === 'BD' ? BD_STORE_TYPES : GENERAL_STORE_TYPES;
}

export function isBangladeshDefaults(country?: string | null): boolean {
  const defaults = country ? getDefaultsForCountry(country) : detectCountryDefaults();
  return defaults.countryCode === 'BD';
}
