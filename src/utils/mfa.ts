// Pure helpers for in-app two-factor authentication (Supabase MFA TOTP).
// No Supabase import here so the decision logic stays unit-testable;
// src/services/mfaService.ts wires these to the live client.

/** A TOTP code is exactly 6 digits (spaces the user typed are ignored). */
export const normalizeTotpCode = (raw: string): string =>
  (raw || '').replace(/[^0-9]/g, '').slice(0, 6);

export const isValidTotpCode = (raw: string): boolean =>
  /^[0-9]{6}$/.test(normalizeTotpCode(raw)) && (raw || '').replace(/[\s-]/g, '').length === 6;

export interface MfaAssurance {
  /** Assurance level of the current session: 'aal1' | 'aal2' | null. */
  currentLevel: string | null;
  /** Level the session could reach: 'aal2' when a verified factor exists. */
  nextLevel: string | null;
  /** Whether the user has at least one verified TOTP factor. */
  hasVerifiedFactor: boolean;
}

/**
 * Step-up is required only when we positively know the user enrolled a
 * verified factor but this session has not proved it yet (aal1).
 * Unknown/error states are handled by the caller (fail open so the
 * offline-first app keeps working without a network).
 */
export const needsMfaStepUp = (a: MfaAssurance): boolean =>
  a.hasVerifiedFactor && a.currentLevel !== 'aal2' && a.nextLevel === 'aal2';

/**
 * Turn a raw Supabase MFA error into a message a shop owner can act on.
 * The most important case: MFA/TOTP not enabled in the Supabase
 * dashboard yet (Authentication -> Multi-Factor Auth), which otherwise
 * surfaces as a cryptic server error during enrollment.
 */
export const friendlyMfaError = (rawMessage: string | undefined | null, isBn: boolean): string => {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (
    /mfa.*(not|isn'?t).*(enabled|available)|totp.*(disabled|not enabled)|factor.*(disabled|not enabled)|multi.factor.*disabled/.test(lower)
  ) {
    return isBn
      ? 'সার্ভারে এখনো 2FA (TOTP) চালু করা হয়নি। Supabase Dashboard → Authentication → Multi-Factor Auth থেকে TOTP চালু করতে হবে, তারপর আবার চেষ্টা করুন।'
      : 'Two-factor authentication (TOTP) is not enabled on the server yet. Enable it in the Supabase Dashboard under Authentication → Multi-Factor Auth, then try again.';
  }
  if (/invalid.*(code|totp)|code.*(invalid|expired)|verification failed/.test(lower)) {
    return isBn
      ? 'কোডটি সঠিক নয় বা মেয়াদ শেষ। Authenticator অ্যাপের নতুন ৬-সংখ্যার কোডটি দিন। ফোনের সময় (time) ঠিক আছে কিনা দেখুন।'
      : 'That code is incorrect or expired. Enter the current 6-digit code from your authenticator app, and check your phone clock is set automatically.';
  }
  if (/aal2|assurance|step.?up/.test(lower)) {
    return isBn
      ? 'এই কাজের জন্য আগে Authenticator কোড দিয়ে যাচাই করতে হবে।'
      : 'This action needs authenticator verification first. Enter a current code and try again.';
  }
  if (/already exists|friendly.?name/.test(lower)) {
    return isBn
      ? 'এই নামে আগেই একটি Authenticator যোগ করা আছে। আগেরটি বন্ধ করে আবার চেষ্টা করুন।'
      : 'An authenticator with this name already exists. Remove the existing one first, then try again.';
  }
  if (/fetch|network|offline|failed to fetch/.test(lower)) {
    return isBn
      ? 'ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। অনলাইনে এসে আবার চেষ্টা করুন।'
      : 'No internet connection. Come online and try again.';
  }
  if (/rate|too many/.test(lower)) {
    return isBn
      ? 'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।'
      : 'Too many attempts. Wait a little and try again.';
  }
  return msg || (isBn ? 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Something went wrong. Please try again.');
};
