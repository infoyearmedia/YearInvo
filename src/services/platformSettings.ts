import { supabase } from '../lib/supabase';

/**
 * Global platform payment settings (audit items 9 + 10).
 *
 * Single source of truth for the numbers customers pay the
 * PLATFORM owner for subscriptions. Stored in
 * public.platform_settings (id = 'payment'); the row is
 * publicly readable, writes are platform-owner-only (RLS).
 * The Owner Panel edits via savePlatformPaymentSettings();
 * checkout reads via fetchPlatformPaymentSettings().
 *
 * Boss confirmed 2026-12-27: bKash, Nagad and Rocket are ALL
 * enabled on the same number, 01915181309.
 * Bank stays disabled until real bank details are given.
 */

export interface PlatformPaymentMethod {
  enabled: boolean;
  number: string;
  type?: string;
  accountName?: string;
  bankName?: string;
  branchName?: string;
  routingNumber?: string;
  instructions?: string;
  /**
   * Set only when the platform owner deliberately disables a
   * mobile method AND clears its number in the Owner Panel.
   * Without it, a stored disabled/empty mobile method is treated
   * as the old pre-confirmation seed and the enabled default
   * (01915181309) is restored by sanitize — see below.
   */
  explicitlyDisabled?: boolean;
}

export interface PlatformPaymentSettings {
  bkash: PlatformPaymentMethod;
  nagad: PlatformPaymentMethod;
  rocket: PlatformPaymentMethod;
  bank: PlatformPaymentMethod;
  receiverName: string;
  storeName: string;
  transactionIdInstruction: string;
  updatedAt?: string;
}

/** Placeholder numbers that shipped in code before the audit. */
const PLACEHOLDER_NUMBERS = new Set([
  '01800000000',
  '01900000000-1',
  '019000000001',
  '01700000000',
  '1501203948501001',
]);

export const DEFAULT_PLATFORM_PAYMENT_SETTINGS: PlatformPaymentSettings = {
  bkash: {
    enabled: true,
    number: '01915181309',
    type: 'Personal',
    accountName: 'YearInvo',
    instructions:
      '1. Open bKash App or dial *247#\n2. Select "Send Money"\n3. Enter the Number & Amount\n4. Add Store Name as Reference\n5. Copy TrxID and submit below',
  },
  nagad: { enabled: true, number: '01915181309', type: 'Personal', accountName: 'YearInvo', instructions: 'Send Money to 01915181309, then enter TrxID below.' },
  rocket: { enabled: true, number: '01915181309', type: 'Personal', accountName: 'YearInvo', instructions: 'Send Money to 01915181309, then enter TrxID below.' },
  bank: {
    enabled: false,
    number: '',
    type: 'Bank Account',
    accountName: '',
    bankName: '',
    branchName: '',
    routingNumber: '',
    instructions: '',
  },
  receiverName: 'YearInvo',
  storeName: 'YearInvo',
  transactionIdInstruction:
    'Copy your transaction ID (TrxID) or Bank Reference Number and enter it below.',
};

const sanitizeMethod = (
  raw: any,
  fallback: PlatformPaymentMethod,
  restoreDefaultWhenEmpty = false
): PlatformPaymentMethod => {
  const number = typeof raw?.number === 'string' ? raw.number.trim() : '';
  const isPlaceholder = PLACEHOLDER_NUMBERS.has(number.replace(/[\s-]/g, '')) ||
    PLACEHOLDER_NUMBERS.has(number);
  const cleanNumber = isPlaceholder ? '' : number;
  // Mobile methods (bKash/Nagad/Rocket): a missing, empty or
  // placeholder stored value is the old seed from before Boss
  // confirmed all three on 01915181309 — restore the enabled
  // default instead of showing "coming soon". The owner can
  // still turn a method off: disabling it while keeping its
  // number, or explicitlyDisabled, is respected below.
  if (restoreDefaultWhenEmpty && !cleanNumber && raw?.explicitlyDisabled !== true) {
    return { ...fallback };
  }
  return {
    ...fallback,
    ...(raw && typeof raw === 'object' ? raw : {}),
    number: cleanNumber,
    // A method without a real number can never be enabled.
    enabled: Boolean(raw?.enabled ?? fallback.enabled) && cleanNumber.length > 0,
  };
};

/** Merge a stored/partial payload over the safe defaults. */
export const sanitizePlatformPaymentSettings = (
  raw: any
): PlatformPaymentSettings => {
  const d = DEFAULT_PLATFORM_PAYMENT_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d };
  // Accept both the flat shape and { methods: {...} }.
  const methods = raw.methods && typeof raw.methods === 'object' ? raw.methods : raw;
  return {
    bkash: sanitizeMethod(methods.bkash, d.bkash, true),
    nagad: sanitizeMethod(methods.nagad, d.nagad, true),
    rocket: sanitizeMethod(methods.rocket, d.rocket, true),
    bank: sanitizeMethod(methods.bank, d.bank),
    receiverName: raw.receiverName || d.receiverName,
    storeName: raw.storeName || d.storeName,
    transactionIdInstruction:
      raw.transactionIdInstruction || d.transactionIdInstruction,
    updatedAt: raw.updatedAt,
  };
};

/**
 * Read the global payment settings. Falls back to the safe
 * defaults when the table/row does not exist yet (migration
 * not applied) so checkout still shows bKash, Nagad and Rocket
 * enabled on 01915181309.
 */
export async function fetchPlatformPaymentSettings(): Promise<PlatformPaymentSettings> {
  try {
    const { data, error } = await supabase
      .from('platform_settings')
      .select('data, updated_at')
      .eq('id', 'payment')
      .maybeSingle();
    if (error || !data) return { ...DEFAULT_PLATFORM_PAYMENT_SETTINGS };
    return sanitizePlatformPaymentSettings({
      ...(data.data || {}),
      updatedAt: data.updated_at,
    });
  } catch {
    return { ...DEFAULT_PLATFORM_PAYMENT_SETTINGS };
  }
}

/**
 * Save the global payment settings (Owner Panel only — RLS
 * rejects anyone else). Throws on failure so the panel can
 * show the real error instead of pretending it saved.
 */
export async function savePlatformPaymentSettings(
  settings: PlatformPaymentSettings
): Promise<PlatformPaymentSettings> {
  const clean = sanitizePlatformPaymentSettings(settings);
  const { updatedAt: _ignored, ...data } = clean;
  const { data: row, error } = await supabase
    .from('platform_settings')
    .upsert({ id: 'payment', data, updated_at: new Date().toISOString() })
    .select('data, updated_at')
    .single();
  if (error) {
    throw new Error(
      error.message ||
        'Could not save payment settings. Only the platform owner can change them.'
    );
  }
  return sanitizePlatformPaymentSettings({
    ...(row?.data || data),
    updatedAt: row?.updated_at,
  });
}

// ========================================================
// Platform branding (Owner Panel -> platform_settings).
// Stored as the id='branding' row so it is global, not one
// store's local settings. NOTE: the current RLS select policy
// only exposes id='payment' publicly, so anonymous visitors
// cannot read this row until the policy also allows
// id='branding'; fetch returns null then and the landing page
// keeps its built-in defaults.
// ========================================================

export interface PlatformBrandingSettings {
  siteBrandName: string;
  siteSubBrandName: string;
  siteLogoUrl: string;
  updatedAt?: string;
}

export const DEFAULT_PLATFORM_BRANDING: PlatformBrandingSettings = {
  siteBrandName: 'YearInvo',
  siteSubBrandName: 'by Year Media',
  siteLogoUrl: '',
};

export const sanitizePlatformBranding = (
  raw: any
): PlatformBrandingSettings => ({
  siteBrandName:
    typeof raw?.siteBrandName === 'string' && raw.siteBrandName.trim()
      ? raw.siteBrandName.trim()
      : DEFAULT_PLATFORM_BRANDING.siteBrandName,
  siteSubBrandName:
    typeof raw?.siteSubBrandName === 'string'
      ? raw.siteSubBrandName.trim()
      : DEFAULT_PLATFORM_BRANDING.siteSubBrandName,
  siteLogoUrl:
    typeof raw?.siteLogoUrl === 'string' ? raw.siteLogoUrl.trim() : '',
  updatedAt: raw?.updatedAt,
});

/** Saved global branding, or null when none is readable/saved. */
export async function fetchPlatformBrandingSettings(): Promise<PlatformBrandingSettings | null> {
  try {
    const { data, error } = await supabase
      .from('platform_settings')
      .select('data, updated_at')
      .eq('id', 'branding')
      .maybeSingle();
    if (error || !data) return null;
    return sanitizePlatformBranding({
      ...(data.data || {}),
      updatedAt: data.updated_at,
    });
  } catch {
    return null;
  }
}

/**
 * Save the global branding (Owner Panel only — RLS rejects
 * anyone else). Throws on failure so the panel shows the real
 * error instead of pretending it saved.
 */
export async function savePlatformBrandingSettings(
  branding: PlatformBrandingSettings
): Promise<PlatformBrandingSettings> {
  const clean = sanitizePlatformBranding(branding);
  const { updatedAt: _ignored, ...data } = clean;
  const { data: row, error } = await supabase
    .from('platform_settings')
    .upsert({ id: 'branding', data, updated_at: new Date().toISOString() })
    .select('data, updated_at')
    .single();
  if (error) {
    throw new Error(
      error.message ||
        'Could not save platform branding. Only the platform owner can change it.'
    );
  }
  return sanitizePlatformBranding({
    ...(row?.data || data),
    updatedAt: row?.updated_at,
  });
}
