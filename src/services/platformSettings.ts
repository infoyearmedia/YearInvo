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
 * Boss confirmed 2026-12-27: bKash, Nagad and Rocket bKash 01915181309, Nagad/Rocket 01915181309.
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
  fallback: PlatformPaymentMethod
): PlatformPaymentMethod => {
  const number = typeof raw?.number === 'string' ? raw.number.trim() : '';
  const isPlaceholder = PLACEHOLDER_NUMBERS.has(number.replace(/[\s-]/g, '')) ||
    PLACEHOLDER_NUMBERS.has(number);
  const cleanNumber = isPlaceholder ? '' : number;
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
    bkash: sanitizeMethod(methods.bkash, d.bkash),
    nagad: sanitizeMethod(methods.nagad, d.nagad),
    rocket: sanitizeMethod(methods.rocket, d.rocket),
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
 * not applied) so checkout still shows the confirmed bKash.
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
