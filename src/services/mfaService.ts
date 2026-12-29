// In-app two-factor authentication via Supabase MFA (TOTP).
//
// Optional for every user; recommended for the platform owner (UI text
// in TwoFactorSettings). Uses the shared Supabase client directly so
// AppContext stays untouched.
//
// Server prerequisite: TOTP must be enabled in the Supabase Dashboard
// (Authentication -> Multi-Factor Auth -> TOTP). Until then enroll()
// fails and friendlyMfaError explains why instead of a raw server error.
//
// Security scope: this is a client-side step-up gate. It stops a stolen
// password from opening the app UI, but Row Level Security does not yet
// require aal2, so a stolen aal1 token could still call the API
// directly. Enforcing aal2 in RLS is a separate, carefully-tested step.

import { supabase } from '../lib/supabase';
import { friendlyMfaError, needsMfaStepUp, normalizeTotpCode } from '../utils/mfa';

export interface MfaFactorInfo {
  id: string;
  friendlyName: string;
  status: 'verified' | 'unverified';
  createdAt: string;
}

export interface MfaStatus {
  /** False when there is no Supabase session (demo mode / signed out). */
  hasSession: boolean;
  currentLevel: string | null;
  nextLevel: string | null;
  verifiedFactors: MfaFactorInfo[];
  unverifiedFactors: MfaFactorInfo[];
  /** True when a verified factor exists but this session is only aal1. */
  needsStepUp: boolean;
}

export interface MfaResult<T = undefined> {
  success: boolean;
  data?: T;
  message?: string;
}

const EMPTY_STATUS: MfaStatus = {
  hasSession: false,
  currentLevel: null,
  nextLevel: null,
  verifiedFactors: [],
  unverifiedFactors: [],
  needsStepUp: false,
};

/**
 * Read the current MFA state. Throws on network/server errors so the
 * caller can decide (the login gate fails open offline; Settings shows
 * the error). Returns hasSession:false when signed out / demo.
 */
export const getMfaStatus = async (): Promise<MfaStatus> => {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return EMPTY_STATUS;

  const [{ data: aal, error: aalError }, { data: factors, error: factorsError }] =
    await Promise.all([
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      supabase.auth.mfa.listFactors(),
    ]);
  if (aalError) throw aalError;
  if (factorsError) throw factorsError;

  const totp = (factors?.totp || []).map((f) => ({
    id: f.id,
    friendlyName: f.friendly_name || 'Authenticator',
    status: f.status,
    createdAt: f.created_at,
  }));
  const verifiedFactors = totp.filter((f) => f.status === 'verified');
  const unverifiedFactors = totp.filter((f) => f.status !== 'verified');
  const currentLevel = aal?.currentLevel ?? null;
  const nextLevel = aal?.nextLevel ?? null;

  return {
    hasSession: true,
    currentLevel,
    nextLevel,
    verifiedFactors,
    unverifiedFactors,
    needsStepUp: needsMfaStepUp({
      currentLevel,
      nextLevel,
      hasVerifiedFactor: verifiedFactors.length > 0,
    }),
  };
};

export interface MfaEnrollment {
  factorId: string;
  /** otpauth:// URI to render as a QR code. Treat like a password. */
  uri: string;
  /** Manual-entry secret. Treat like a password; never log it. */
  secret: string;
  /** Supabase-provided QR SVG, fallback if local QR rendering fails. */
  qrCodeSvg: string;
}

export const MFA_FACTOR_NAME = 'YearInvo Authenticator';

/**
 * Start enrollment: remove any leftover unverified TOTP factors first
 * (abandoned attempts would otherwise pile up / clash on friendly
 * name), then enroll a fresh factor. The factor only becomes active
 * after verifyMfaCode() succeeds with a code from the authenticator.
 */
export const startMfaEnrollment = async (isBn: boolean): Promise<MfaResult<MfaEnrollment>> => {
  try {
    const status = await getMfaStatus();
    if (!status.hasSession) {
      return {
        success: false,
        message: isBn
          ? '2FA চালু করতে আগে নিজের অ্যাকাউন্টে লগইন করুন (Demo মোডে হবে না)।'
          : 'Sign in with your own account first to enable 2FA (not available in Demo mode).',
      };
    }
    if (status.verifiedFactors.length > 0) {
      return {
        success: false,
        message: isBn
          ? 'আপনার অ্যাকাউন্টে আগেই 2FA চালু আছে। নতুন Authenticator যোগ করতে আগে বর্তমানটি বন্ধ করুন।'
          : '2FA is already enabled on your account. Disable the current authenticator before adding a new one.',
      };
    }
    for (const stale of status.unverifiedFactors) {
      // Unverified factors can be removed at aal1; ignore failures and
      // let enroll() surface any real problem.
      await supabase.auth.mfa.unenroll({ factorId: stale.id }).catch(() => null);
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: MFA_FACTOR_NAME,
      issuer: 'YearInvo',
    });
    if (error || !data) {
      return { success: false, message: friendlyMfaError(error?.message, isBn) };
    }
    return {
      success: true,
      data: {
        factorId: data.id,
        uri: data.totp.uri,
        secret: data.totp.secret,
        qrCodeSvg: data.totp.qr_code,
      },
    };
  } catch (err: any) {
    return { success: false, message: friendlyMfaError(err?.message, isBn) };
  }
};

/**
 * Prove possession of the authenticator: used both to finish
 * enrollment and for the login step-up. On success Supabase upgrades
 * the session to aal2.
 */
export const verifyMfaCode = async (
  factorId: string,
  code: string,
  isBn: boolean
): Promise<MfaResult> => {
  try {
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code: normalizeTotpCode(code),
    });
    if (error) return { success: false, message: friendlyMfaError(error.message, isBn) };
    return { success: true, data: undefined };
  } catch (err: any) {
    return { success: false, message: friendlyMfaError(err?.message, isBn) };
  }
};

/** Abandon an in-progress (unverified) enrollment. Best-effort. */
export const cancelMfaEnrollment = async (factorId: string): Promise<void> => {
  await supabase.auth.mfa.unenroll({ factorId }).catch(() => null);
};

/**
 * Disable 2FA. Supabase only unenrolls a verified factor from an aal2
 * session, so a current authenticator code is required (a password
 * alone cannot do it — Google sign-in users may not even have one).
 * If the session is already aal2 the code is still checked first, so
 * a borrowed unlocked device cannot silently turn 2FA off.
 */
export const disableMfa = async (
  factorId: string,
  code: string,
  isBn: boolean
): Promise<MfaResult> => {
  const verified = await verifyMfaCode(factorId, code, isBn);
  if (!verified.success) return verified;
  try {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) return { success: false, message: friendlyMfaError(error.message, isBn) };
    return { success: true, data: undefined };
  } catch (err: any) {
    return { success: false, message: friendlyMfaError(err?.message, isBn) };
  }
};
