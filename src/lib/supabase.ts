/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js';

const metaEnv = ((import.meta as unknown) as { env?: Record<string, string> })?.env || {};

export const SUPABASE_URL: string =
  metaEnv.VITE_SUPABASE_URL || 'https://khntourzpzwyshnlpvak.supabase.co';

export const SUPABASE_ANON_KEY: string =
  metaEnv.VITE_SUPABASE_ANON_KEY || 'sb_publishable_aDPenfJvqhRM_R3kFy3_0w_9CyLRJDC';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export default supabase;

/** Platform owner identity (mirrors is_platform_owner() in SQL). */
export const PLATFORM_OWNER_EMAIL = 'yearinvo@gmail.com';
export const isPlatformOwnerEmail = (email?: string | null): boolean =>
  (email || '').trim().toLowerCase() === PLATFORM_OWNER_EMAIL;

/** Accounts that must NEVER be deleted from Owner Panel (Boss, 2027-01-02). */
export const PROTECTED_ACCOUNT_EMAILS = ['yearinvo@gmail.com', 'info.yearmedia@gmail.com'] as const;
export const isProtectedAccountEmail = (email?: string | null): boolean =>
  (PROTECTED_ACCOUNT_EMAILS as readonly string[]).includes((email || '').trim().toLowerCase());
