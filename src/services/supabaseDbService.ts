import { supabase, PLATFORM_OWNER_EMAIL, isPlatformOwnerEmail, isProtectedAccountEmail } from '../lib/supabase';
import { Tombstone } from './syncMerge';
import {
  Product,
  Sale,
  Customer,
  Supplier,
  Expense,
  Purchase,
  OnlineOrder,
  UserProfile,
  Category,
  SubscriptionRequest,
  normalizePlanName,
} from '../types';

/**
 * Supabase Database Service.
 *
 * Security model (audit 1-4, 16, 27): RLS is strict — a client
 * only ever sees its own store (owner or accepted team member)
 * and only the platform owner sees all users / subscription
 * requests. This service mirrors that in the action layer:
 * all-users and plan/status writes refuse non-platform callers
 * before touching the network, and getters THROW on error so
 * "cloud failed" is never confused with "cloud is empty"
 * (an empty success clears the local cache; an error keeps it).
 *
 * Fields with no dedicated column round-trip through a
 * `metadata` jsonb column (brand/expiry have real columns).
 * Writes retry without the new columns so the app keeps
 * working before migration-2026-12-27-security.sql is applied.
 */

export { PLATFORM_OWNER_EMAIL, isPlatformOwnerEmail, isProtectedAccountEmail };

async function currentSessionUser(): Promise<{ id: string; email: string } | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const u = data.session?.user;
    return u ? { id: u.id, email: (u.email || '').toLowerCase() } : null;
  } catch {
    return null;
  }
}

export async function isCurrentUserPlatformOwner(): Promise<boolean> {
  const me = await currentSessionUser();
  return Boolean(me && isPlatformOwnerEmail(me.email));
}

/** True when an error just means "migration not applied yet". */
export const isMissingTableError = (error: any): boolean => {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function')
  );
};

/**
 * True when RLS / a guard trigger refused the write because of
 * the caller's role (reaudit slice A). This is an expected
 * outcome for role-restricted collections (e.g. a cashier
 * touching payroll), NOT a sync outage: callers must surface
 * "not saved" to their own caller without pinning the global
 * sync-error banner or retrying the op forever.
 */
export const isPermissionDeniedError = (error: any): boolean => {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('row-level security') ||
    msg.includes('permission denied') ||
    msg.includes('not allowed to adjust stock') ||
    msg.includes('can only be changed by the platform owner')
  );
};

/** Throw a typed permission error so cloudSync / the sync queue
 *  can tell a role refusal apart from a transient failure. */
const throwIfPermissionDenied = (error: any): void => {
  if (error && isPermissionDeniedError(error)) {
    throw Object.assign(new Error(error.message || 'Permission denied'), {
      code: '42501',
    });
  }
};

const OPTIONAL_COLUMNS = ['brand', 'expiry_date', 'metadata', 'loyalty_points', 'note'];

/** True only for "column does not exist yet" (pre-migration),
 *  so we never silently strip metadata to mask a real error. */
const isMissingColumnError = (error: any): boolean => {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && (msg.includes('does not exist') || msg.includes('could not find')))
  );
};

/** Upsert, retrying without post-migration columns if needed.
 *  Throws on permission-denied (see isPermissionDeniedError). */
async function upsertRow(table: string, payload: Record<string, any>): Promise<boolean> {
  const { error } = await supabase.from(table).upsert(payload);
  if (!error) return true;
  throwIfPermissionDenied(error);
  if (!isMissingColumnError(error)) {
    console.warn(`[Supabase DB] Error saving ${table}:`, error.message);
    return false;
  }
  const stripped: Record<string, any> = { ...payload };
  let removed = false;
  for (const key of OPTIONAL_COLUMNS) {
    if (key in stripped) {
      delete stripped[key];
      removed = true;
    }
  }
  if (!removed) {
    console.warn(`[Supabase DB] Error saving ${table}:`, error.message);
    return false;
  }
  const retry = await supabase.from(table).upsert(stripped);
  if (retry.error) {
    throwIfPermissionDenied(retry.error);
    console.warn(`[Supabase DB] Error saving ${table}:`, retry.error.message);
    return false;
  }
  return true;
}

async function deleteRow(table: string, id: string, ownerId?: string): Promise<boolean> {
  let query = supabase.from(table).delete().eq('id', id);
  if (ownerId) query = query.eq('user_id', ownerId);
  const { error } = await query;
  throwIfPermissionDenied(error);
  return !error;
}

/** Delete rows of `table` belonging to owner whose ids are in `ids`.
 *  Chunked so a large delete-diff never builds an over-long URL.
 *  Throws on permission-denied. */
export async function deleteSupabaseRows(
  table: string,
  ownerId: string,
  ids: string[]
): Promise<boolean> {
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq('user_id', ownerId)
      .in('id', ids.slice(i, i + 200));
    if (error) {
      throwIfPermissionDenied(error);
      console.warn(`[Supabase DB] Error deleting ${table} rows:`, error.message);
      return false;
    }
  }
  return true;
}

/**
 * Page through a PostgREST query until a short page comes back.
 * PostgREST caps a response at 1000 rows by default, so a plain
 * select silently truncated every collection past 1000 rows
 * (reaudit slice A). `build` must return a fresh query each call
 * with a deterministic ORDER BY (callers add an id tiebreaker).
 */
export const SUPABASE_PAGE_SIZE = 1000;
async function fetchAllRows(build: () => any, label: string): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += SUPABASE_PAGE_SIZE) {
    const { data, error } = await build().range(from, from + SUPABASE_PAGE_SIZE - 1);
    if (error) {
      // Keep the PostgREST code: isMissingTableError /
      // isPermissionDeniedError classify by it.
      throw Object.assign(new Error(error.message || `Could not load ${label}`), {
        code: error.code,
      });
    }
    const page = data || [];
    rows.push(...page);
    if (page.length < SUPABASE_PAGE_SIZE) return rows;
  }
}

/** Existing row ids for one store table (delete-diff source). */
export async function listSupabaseRowIds(
  table: string,
  ownerId: string
): Promise<string[]> {
  const data = await fetchAllRows(
    () => supabase.from(table).select('id').eq('user_id', ownerId).order('id', { ascending: true }),
    table
  );
  return data.map((r: any) => String(r.id));
}

const meta = (row: any): Record<string, any> =>
  row?.metadata && typeof row.metadata === 'object' ? row.metadata : {};

/**
 * Per-record update timestamp (audit H5). The sync layer stamps
 * `updatedAt` at edit/queue time; savers must persist THAT time
 * (not save/replay time) so a stale snapshot or queued retry
 * never looks newer than edits made after it. Records without
 * a valid stamp (legacy data) fall back to now on write, and
 * getters expose the row's updated_at so merges can compare.
 */
const recordUpdatedAt = (record: any): string => {
  const value = record?.updatedAt;
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : new Date().toISOString();
};

const attachUpdatedAt = (item: any, row: any): any => {
  const ts = row?.updated_at || meta(row).updatedAt;
  if (item && typeof item === 'object' && ts && !item.updatedAt) item.updatedAt = ts;
  return item;
};

/**
 * Cloud updated_at (ms) for one mapped-table row, or null when
 * the row does not exist. Throws on real errors so callers can
 * classify permission / missing-table / network failures.
 * Used to stop a queued CREATE_SALE / CREATE_PURCHASE retry
 * from overwriting a newer cloud copy (audit H6).
 */
export async function fetchMappedRecordTs(
  table: string,
  ownerId: string,
  recordId: string
): Promise<number | null> {
  let { data, error }: { data: any; error: any } = await supabase
    .from(table)
    .select('updated_at, metadata')
    .eq('id', recordId)
    .eq('user_id', ownerId)
    .maybeSingle();
  if (error && isMissingColumnError(error)) {
    // Pre-migration table without metadata: retry with just
    // updated_at; if even that is missing, report ts 0 so the
    // caller proceeds with the write as before.
    const retry = await supabase
      .from(table)
      .select('updated_at')
      .eq('id', recordId)
      .eq('user_id', ownerId)
      .maybeSingle();
    if (retry.error && isMissingColumnError(retry.error)) return 0;
    data = retry.data;
    error = retry.error;
  }
  if (error) {
    throw Object.assign(new Error(error.message || `Could not read ${table}`), {
      code: error.code,
    });
  }
  if (!data) return null;
  const ms = Date.parse(data.updated_at || meta(data).updatedAt || '');
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

// ==================== USER & SETTINGS ====================

/** Own profile row (or the store owner's, for team members).
 * Returns null when no row exists; throws on real errors. */
export async function getSupabaseUser(userId: string): Promise<any | null> {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message || 'Could not load user profile');
  return data;
}

export async function getSupabaseUserByEmail(email: string): Promise<any | null> {
  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('email', cleanEmail)
    .maybeSingle();
  if (error) throw new Error(error.message || 'Could not load user profile');
  return data;
}

const mapUserRow = (row: any): UserProfile => {
  const email = (row.email || '').toLowerCase();
  const isPlatform = isPlatformOwnerEmail(email) ||
    (row.role || '').toString().toLowerCase() === 'platformowner';
  const roleRaw = (row.role || 'owner').toString().toLowerCase();
  const normalizedRole: UserProfile['role'] = isPlatform
    ? 'PlatformOwner'
    : roleRaw === 'owner'
    ? 'Owner'
    : roleRaw === 'staff'
    ? 'Staff'
    : roleRaw === 'accountant'
    ? 'Accountant'
    : roleRaw === 'cashier'
    ? 'Cashier'
    : roleRaw === 'inventory manager' || roleRaw === 'inventory_manager'
    ? 'Inventory Manager'
    : 'Manager';
  const expiry = row.plan_expires_at || row.subscription_expires_at || undefined;
  const storeSettings = row.store_settings && typeof row.store_settings === 'object'
    ? row.store_settings
    : {};
  return {
    id: row.id,
    brandName: row.brand_name || 'My Store',
    ownerName: row.full_name || 'Store Owner',
    fullName: row.full_name || 'Store Owner',
    name: row.full_name || 'Store Owner',
    mobile: row.phone || '',
    email: row.email || '',
    businessType: row.business_type || 'General Retail & Grocery',
    country: storeSettings.profile?.country || 'Bangladesh',
    currency: row.currency || '৳',
    timeZone: storeSettings.profile?.timeZone || 'Asia/Dhaka',
    role: normalizedRole,
    subscriptionPlan: isPlatform ? 'Lifetime' : normalizePlanName(row.plan),
    ownedPlans: Array.isArray(storeSettings.ownedPlans)
      ? storeSettings.ownedPlans.map((p: any) => normalizePlanName(p))
      : undefined,
    subscriptionStatus: row.subscription_status || 'active',
    status: row.status || 'active',
    startDate: row.created_at || undefined,
    expiryDate: expiry,
    subscriptionExpiresAt: expiry,
    planExpiresAt: expiry,
    trialStartedAt: row.trial_started_at || row.created_at || undefined,
    billingPeriod: (row.billing_duration || 'monthly') as any,
    storeAddress: storeSettings.profile?.storeAddress || '',
    verifiedEmail: true,
    verifiedPhone: true,
    createdAt: row.created_at
      ? new Date(row.created_at).toISOString().split('T')[0]
      : new Date().toISOString().split('T')[0],
    notes: '',
  } as UserProfile;
};

/**
 * All registered users — PLATFORM OWNER ONLY. Returns [] for
 * anyone else without querying (audit 2); RLS enforces it too.
 */
export async function getSupabaseAllUsers(): Promise<UserProfile[]> {
  if (!(await isCurrentUserPlatformOwner())) return [];
  const data = await fetchAllRows(
    () =>
      supabase
        .from('users')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
    'users'
  );
  return data.map(mapUserRow);
}

/** Platform-only account status change. */
export async function updateSupabaseUserStatus(
  userId: string,
  status: 'active' | 'suspended' | 'blocked'
): Promise<boolean> {
  if (!(await isCurrentUserPlatformOwner())) return false;
  const { error } = await supabase
    .from('users')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) {
    console.warn('[Supabase DB] Error updating user status:', error.message);
    return false;
  }
  return true;
}

/**
 * Profile columns update. Self-service profile fields are
 * allowed for the account owner; role/plan/status are
 * platform-only and are stripped for anyone else (the DB
 * guard trigger rejects them as well).
 */
export async function updateSupabaseUserProfile(
  userId: string,
  fields: {
    ownerName?: string;
    brandName?: string;
    mobile?: string;
    email?: string;
    businessType?: string;
    role?: string;
    subscriptionPlan?: string;
    status?: string;
  }
): Promise<boolean> {
  const me = await currentSessionUser();
  if (!me) return false;
  const isPlatform = isPlatformOwnerEmail(me.email);
  if (!isPlatform && me.id !== userId) return false;
  const payload: Record<string, any> = { updated_at: new Date().toISOString() };
  if (fields.ownerName !== undefined) payload.full_name = fields.ownerName;
  if (fields.brandName !== undefined) payload.brand_name = fields.brandName;
  if (fields.mobile !== undefined) payload.phone = fields.mobile;
  if (fields.businessType !== undefined) payload.business_type = fields.businessType;
  if (isPlatform) {
    if (fields.email !== undefined) payload.email = fields.email;
    if (fields.role !== undefined) payload.role = fields.role.toLowerCase();
    if (fields.subscriptionPlan !== undefined) {
      payload.plan = normalizePlanName(fields.subscriptionPlan).toLowerCase();
    }
    if (fields.status !== undefined) payload.status = fields.status;
  }
  const { error } = await supabase.from('users').update(payload).eq('id', userId);
  if (error) {
    console.warn('[Supabase DB] Error updating user profile:', error.message);
    return false;
  }
  return true;
}

/** Merge a patch into users.store_settings (settings, profile
 * extras, ownedPlans, signup fields). Own row, platform, or a
 * team member holding the settings/storeBranding permission —
 * RLS + the guard trigger decide (a member may change ONLY
 * store_settings on the owner's row); no client-side id gate,
 * which used to make every manager settings save fail. */
export async function updateSupabaseStoreSettings(
  userId: string,
  patch: Record<string, any>
): Promise<boolean> {
  const me = await currentSessionUser();
  if (!me) return false;
  let existing: Record<string, any> = {};
  try {
    const row = await getSupabaseUser(userId);
    if (row?.store_settings && typeof row.store_settings === 'object') {
      existing = row.store_settings;
    }
  } catch {
    return false;
  }
  const merged: Record<string, any> = { ...existing };
  for (const [key, value] of Object.entries(patch)) {
    if (
      value && typeof value === 'object' && !Array.isArray(value) &&
      existing[key] && typeof existing[key] === 'object' && !Array.isArray(existing[key])
    ) {
      merged[key] = { ...existing[key], ...value };
    } else {
      merged[key] = value;
    }
  }
  const { error } = await supabase
    .from('users')
    .update({ store_settings: merged, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) {
    console.warn('[Supabase DB] Error saving store settings:', error.message);
    return false;
  }
  return true;
}

/**
 * Platform-only permanent account delete.
 * Protected keeper accounts (yearinvo@gmail.com,
 * info.yearmedia@gmail.com) and the caller themself are refused
 * here, in AppContext, in the UI, and again inside the SQL RPC.
 * Preferred path: owner_delete_user RPC (migration-2027-01-02-
 * owner-delete-user.sql) — SECURITY DEFINER, re-checks caller +
 * typed confirm email server-side, wipes non-FK tables
 * (store_records/notifications/subscription_requests), deletes
 * public.users (FK tables cascade) and the auth.users identity.
 * Fallback before that migration is applied: client cleanup of
 * the non-FK tables + users row delete. In fallback the Auth
 * identity remains (cannot delete from client without
 * service_role) but with no profile row it cannot use the app;
 * re-signup with same email would recreate a fresh profile.
 */
export async function deleteSupabaseUserRow(userId: string, confirmEmail?: string): Promise<boolean> {
  const me = await currentSessionUser();
  if (!me || !isPlatformOwnerEmail(me.email)) return false;
  if (me.id === userId) return false;
  let target: any = null;
  try { target = await getSupabaseUser(userId); } catch { return false; }
  if (!target) return false;
  const targetEmail = String(target.email || '').trim().toLowerCase();
  if (isProtectedAccountEmail(targetEmail)) return false;
  if (String(target.role || '').toLowerCase() === 'platformowner') return false;
  if (confirmEmail !== undefined && confirmEmail.trim().toLowerCase() !== targetEmail) return false;

  const rpc = await supabase.rpc('owner_delete_user', {
    target_user_id: userId,
    confirm_email: targetEmail,
  });
  if (!rpc.error) return true;
  if (!isMissingTableError(rpc.error)) {
    console.warn('[Supabase DB] owner_delete_user RPC refused:', rpc.error.message);
    return false;
  }
  // Migration not applied yet: best-effort client cleanup.
  await supabase.from('store_records').delete().eq('owner_id', userId);
  await supabase.from('notifications').delete().eq('owner_id', userId);
  await supabase.from('subscription_requests').delete().eq('user_id', userId);
  const { error } = await supabase.from('users').delete().eq('id', userId);
  if (error) {
    console.warn('[Supabase DB] Error deleting user row:', error.message);
    return false;
  }
  return true;
}

/**
 * Create the profile row on first login/signup, or refresh
 * self-service fields on later logins. Never writes plan/role
 * for an existing row unless the caller is the platform
 * owner — a plain upsert would trip the DB guard trigger and
 * was the old self-escalation path.
 */
export async function upsertSupabaseUser(
  user: Partial<UserProfile> & { id: string; email: string }
): Promise<boolean> {
  const me = await currentSessionUser();
  if (!me) return false; // no session (email confirmation pending): nothing to write yet
  const isPlatform = isPlatformOwnerEmail(me.email);
  if (!isPlatform && me.id !== user.id) return false;

  let existing: any = null;
  try {
    existing = await getSupabaseUser(user.id);
  } catch {
    existing = null;
  }

  const base: Record<string, any> = {
    id: user.id,
    email: user.email.trim().toLowerCase(),
    full_name: user.ownerName || (user as any).fullName || '',
    brand_name: user.brandName || (user as any).storeName || '',
    business_type: user.businessType || '',
    phone: user.mobile || (user as any).phone || '',
    currency: user.currency || 'BDT',
    updated_at: new Date().toISOString(),
  };
  const storeSettingsPatch: Record<string, any> = {};
  if ((user as any).storeSettings) Object.assign(storeSettingsPatch, (user as any).storeSettings);
  if (user.country || user.timeZone || user.storeAddress || user.preferredLanguage) {
    storeSettingsPatch.profile = {
      ...(existing?.store_settings?.profile || {}),
      ...(user.country ? { country: user.country } : {}),
      ...(user.timeZone ? { timeZone: user.timeZone } : {}),
      ...(user.storeAddress ? { storeAddress: user.storeAddress } : {}),
      ...(user.preferredLanguage ? { preferredLanguage: user.preferredLanguage } : {}),
    };
  }
  if (Object.keys(storeSettingsPatch).length) {
    base.store_settings = { ...(existing?.store_settings || {}), ...storeSettingsPatch };
  }

  if (!existing) {
    const insertPayload: Record<string, any> = {
      ...base,
      role: isPlatform ? 'platformowner' : 'owner',
      plan: isPlatform ? 'lifetime' : 'free',
      subscription_status: 'active',
      trial_started_at: user.trialStartedAt || new Date().toISOString(),
    };
    const { error } = await supabase.from('users').insert(insertPayload);
    if (!error) return true;
    // Pre-migration DB may lack trial_started_at / store_settings.
    delete insertPayload.trial_started_at;
    delete insertPayload.store_settings;
    const retry = await supabase.from('users').insert(insertPayload);
    if (retry.error) {
      console.warn('[Supabase DB] Error creating user:', retry.error.message);
      return false;
    }
    return true;
  }

  if (isPlatform) {
    if (user.role) base.role = user.role.toString().toLowerCase();
    if (user.subscriptionPlan) {
      base.plan = normalizePlanName(user.subscriptionPlan).toLowerCase();
    }
    if (user.subscriptionStatus) base.subscription_status = user.subscriptionStatus;
  }
  const { error } = await supabase.from('users').update(base).eq('id', user.id);
  if (error) {
    console.warn('[Supabase DB] Error updating user:', error.message);
    return false;
  }
  return true;
}

// ==================== CATEGORIES ====================

export async function getSupabaseCategories(userId: string): Promise<Category[]> {
  const data = await fetchAllRows(
    () =>
      supabase
        .from('categories')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true }),
    'categories'
  );
  return data.map((row: any) => ({
    id: row.id,
    name: row.name,
    description: row.description || meta(row).description || '',
    productCount: Number(row.product_count ?? meta(row).productCount) || 0,
  })).map((item: any, idx: number) => attachUpdatedAt(item, data[idx]));
}

export async function saveSupabaseCategory(userId: string, category: Category): Promise<boolean> {
  return upsertRow('categories', {
    id: category.id,
    user_id: userId,
    name: category.name,
    metadata: { updatedAt: recordUpdatedAt(category), description: category.description || '', productCount: category.productCount || 0 },
    updated_at: recordUpdatedAt(category),
  });
}

export async function deleteSupabaseCategory(categoryId: string, ownerId?: string): Promise<boolean> {
  return deleteRow('categories', categoryId, ownerId);
}

// ==================== PRODUCTS ====================

export async function getSupabaseProducts(userId: string): Promise<Product[]> {
  const data = await fetchAllRows(
    () =>
      supabase
        .from('products')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
    'products'
  );
  return data.map((row: any) => {
    const stock = Number(row.stock) || 0;
    const minStock = Number(row.min_stock) || 5;
    const expiryDate = row.expiry_date || meta(row).expiryDate || undefined;
    let status: Product['status'] = (meta(row).status as Product['status']) || 'active';
    if (status !== 'expired' && status !== 'damaged') {
      status = stock <= 0 ? 'out_of_stock' : stock <= minStock ? 'low' : 'active';
    }
    if (expiryDate && expiryDate <= new Date().toISOString().split('T')[0]) {
      status = 'expired';
    }
    return {
      id: row.id,
      name: row.name,
      sku: row.sku || '',
      barcode: row.barcode || '',
      category: row.category || 'General',
      brand: row.brand || meta(row).brand || '',
      buyingPrice: Number(row.buy_price) || 0,
      sellingPrice: Number(row.sell_price) || 0,
      currentStock: stock,
      minStockAlert: minStock,
      unit: row.unit || 'pcs',
      expiryDate,
      imageUrl: row.image_url || '',
      description: row.notes || '',
      status,
      createdAt: row.created_at || new Date().toISOString(),
    };
  }).map((item: any, idx: number) => attachUpdatedAt(item, data[idx]));
}

export async function saveSupabaseProduct(userId: string, product: Product): Promise<boolean> {
  return upsertRow('products', {
    id: product.id,
    user_id: userId,
    name: product.name,
    sku: product.sku || '',
    barcode: product.barcode || '',
    category: product.category || 'General',
    brand: product.brand || '',
    expiry_date: product.expiryDate ? String(product.expiryDate).split('T')[0] : null,
    buy_price: product.buyingPrice || (product as any).buyPrice || 0,
    sell_price: product.sellingPrice || (product as any).sellPrice || (product as any).price || 0,
    stock: product.currentStock ?? (product as any).stock ?? 0,
    unit: product.unit || 'pcs',
    min_stock: product.minStockAlert ?? (product as any).minStock ?? 5,
    image_url: product.imageUrl || '',
    notes: product.description || (product as any).notes || '',
    metadata: { updatedAt: recordUpdatedAt(product),
      brand: product.brand || '',
      expiryDate: product.expiryDate || null,
      status: product.status || 'active',
    },
    updated_at: recordUpdatedAt(product),
  });
}

export async function deleteSupabaseProduct(productId: string, ownerId?: string): Promise<boolean> {
  return deleteRow('products', productId, ownerId);
}

/**
 * Atomic stock delta via RPC (multi-device safe). Returns the
 * new stock, or null when the RPC does not exist yet
 * (migration not applied) so callers can fall back to an
 * absolute product upsert.
 *
 * With `opId` (the sync queue's stable operation id) this calls
 * adjust_product_stock_once: the delta is applied at most once
 * per (store, op, product), so retrying a partially-synced
 * CREATE_SALE / CREATE_PURCHASE can never decrement/increment
 * the same line twice (reaudit slice A). The op id MUST be
 * stable across retries — never regenerate it per attempt.
 */
export async function adjustSupabaseProductStock(
  ownerId: string,
  productId: string,
  delta: number,
  opId?: string
): Promise<number | null> {
  const { data, error } = opId
    ? await supabase.rpc('adjust_product_stock_once', {
        p_owner_id: ownerId,
        p_product_id: productId,
        p_delta: delta,
        p_op_id: opId,
      })
    : await supabase.rpc('adjust_product_stock', {
        p_owner_id: ownerId,
        p_product_id: productId,
        p_delta: delta,
      });
  if (error) {
    if (isMissingTableError(error)) return null;
    throwIfPermissionDenied(error);
    throw new Error(error.message || 'Stock adjustment failed');
  }
  return Number(data);
}

// ==================== SALES ====================

export async function getSupabaseSales(userId: string): Promise<Sale[]> {
  const data = await fetchAllRows(
    () =>
      supabase
        .from('sales')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
    'sales'
  );
  return data.map((row: any) => {
    const subtotal = Number(row.subtotal) || 0;
    const discount = Number(row.discount) || 0;
    const vat = Number(row.vat) || 0;
    const grandTotal = Number(row.grand_total) || subtotal - discount + vat;
    const paid = Number(row.paid_amount) || 0;
    const due = Number(row.due_amount) || Math.max(0, grandTotal - paid);
    return {
      id: row.id,
      invoiceNo: row.invoice_no,
      customerId: row.customer_id,
      customerName: row.customer_name || 'Walk-in Customer',
      customerPhone: row.customer_phone || '',
      items: row.items || [],
      subtotal,
      discount,
      tax: vat,
      total: grandTotal,
      paidAmount: paid,
      dueAmount: due,
      changeAmount: Number(meta(row).changeAmount) || Math.max(0, paid - grandTotal),
      paymentMethod: (meta(row).paymentMethod || row.payment_method || 'Cash') as any,
      cashierName: row.cashier_name || 'Staff',
      note: row.notes || '',
      date: meta(row).date || row.created_at || new Date().toISOString(),
      syncStatus: 'SYNCED' as const,
      opId: meta(row).opId,
    };
  }).map((item: any, idx: number) => attachUpdatedAt(item, data[idx]));
}

export async function saveSupabaseSale(userId: string, sale: Sale): Promise<boolean> {
  const grandTotal = sale.total ?? (sale as any).grandTotal ?? 0;
  const vat = sale.tax ?? (sale as any).vat ?? 0;
  return upsertRow('sales', {
    id: sale.id,
    user_id: userId,
    invoice_no: sale.invoiceNo,
    customer_id: sale.customerId || null,
    customer_name: sale.customerName || 'Walk-in Customer',
    customer_phone: sale.customerPhone || '',
    items: sale.items || [],
    subtotal: sale.subtotal || 0,
    discount: sale.discount || 0,
    vat,
    grand_total: grandTotal,
    paid_amount: sale.paidAmount || 0,
    due_amount: sale.dueAmount || 0,
    payment_method: (sale.paymentMethod || 'cash').toString().toLowerCase(),
    cashier_name: sale.cashierName || 'Staff',
    notes: sale.note || '',
    created_at: sale.date || new Date().toISOString(),
    metadata: { updatedAt: recordUpdatedAt(sale),
      changeAmount: sale.changeAmount || 0,
      paymentMethod: sale.paymentMethod || 'Cash',
      date: sale.date || null,
      opId: sale.opId || null,
    },
    updated_at: recordUpdatedAt(sale),
  });
}

export async function deleteSupabaseSale(saleId: string, ownerId?: string): Promise<boolean> {
  return deleteRow('sales', saleId, ownerId);
}

// ==================== CUSTOMERS ====================

export async function getSupabaseCustomers(userId: string): Promise<Customer[]> {
  const data = await fetchAllRows(
    () =>
      supabase
        .from('customers')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
    'customers'
  );
  return data.map((row: any) => {
    const m = meta(row);
    return {
      id: row.id,
      name: row.name,
      phone: row.phone || '',
      email: row.email || '',
      address: row.address || '',
      totalSpent: Number(row.total_purchases) || 0,
      dueAmount: Number(row.total_due) || 0,
      lifetimePurchasesCount: Number(m.lifetimePurchasesCount ?? row.total_orders) || 0,
      loyaltyPoints: Number(row.loyalty_points ?? m.loyaltyPoints) || 0,
      totalPointsEarned: Number(m.totalPointsEarned) || 0,
      totalPointsRedeemed: Number(m.totalPointsRedeemed) || 0,
      lastLoyaltyAdjustmentReason: m.lastLoyaltyAdjustmentReason,
      lastLoyaltyAdjustmentAt: m.lastLoyaltyAdjustmentAt,
      favoriteProducts: Array.isArray(m.favoriteProducts) ? m.favoriteProducts : undefined,
      lastPurchaseDate: m.lastPurchaseDate,
      orderCount: Number(m.orderCount) || 0,
      createdAt: row.created_at || new Date().toISOString(),
    };
  }).map((item: any, idx: number) => attachUpdatedAt(item, data[idx]));
}

export async function saveSupabaseCustomer(userId: string, customer: Customer): Promise<boolean> {
  return upsertRow('customers', {
    id: customer.id,
    user_id: userId,
    name: customer.name,
    phone: customer.phone || '',
    email: customer.email || '',
    address: customer.address || '',
    total_purchases: customer.totalSpent ?? (customer as any).totalPurchases ?? 0,
    total_due: customer.dueAmount ?? (customer as any).totalDue ?? 0,
    loyalty_points: customer.loyaltyPoints || 0,
    metadata: { updatedAt: recordUpdatedAt(customer),
      lifetimePurchasesCount: customer.lifetimePurchasesCount || 0,
      loyaltyPoints: customer.loyaltyPoints || 0,
      totalPointsEarned: customer.totalPointsEarned || 0,
      totalPointsRedeemed: customer.totalPointsRedeemed || 0,
      lastLoyaltyAdjustmentReason: customer.lastLoyaltyAdjustmentReason || null,
      lastLoyaltyAdjustmentAt: customer.lastLoyaltyAdjustmentAt || null,
      favoriteProducts: customer.favoriteProducts || [],
      lastPurchaseDate: customer.lastPurchaseDate || null,
      orderCount: customer.orderCount || 0,
    },
    updated_at: recordUpdatedAt(customer),
  });
}

export async function deleteSupabaseCustomer(customerId: string, ownerId?: string): Promise<boolean> {
  return deleteRow('customers', customerId, ownerId);
}

// ==================== SUPPLIERS ====================

export async function getSupabaseSuppliers(userId: string): Promise<Supplier[]> {
  const data = await fetchAllRows(
    () =>
      supabase
        .from('suppliers')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
    'suppliers'
  );
  return data.map((row: any) => ({
    id: row.id,
    name: row.name,
    company: row.company || '',
    mobile: row.phone || '',
    email: row.email || '',
    address: row.address || '',
    dueAmount: Number(row.total_due) || 0,
    totalPurchasesCount: Number(meta(row).totalPurchasesCount ?? row.total_supplied) || 0,
    createdAt: row.created_at || new Date().toISOString(),
  })).map((item: any, idx: number) => attachUpdatedAt(item, data[idx]));
}

export async function saveSupabaseSupplier(userId: string, supplier: Supplier): Promise<boolean> {
  return upsertRow('suppliers', {
    id: supplier.id,
    user_id: userId,
    name: supplier.name,
    company: supplier.company || '',
    phone: supplier.mobile || '',
    email: supplier.email || '',
    address: supplier.address || '',
    total_due: supplier.dueAmount || 0,
    total_supplied: supplier.totalPurchasesCount || 0,
    metadata: { updatedAt: recordUpdatedAt(supplier), totalPurchasesCount: supplier.totalPurchasesCount || 0 },
    updated_at: recordUpdatedAt(supplier),
  });
}

export async function deleteSupabaseSupplier(supplierId: string, ownerId?: string): Promise<boolean> {
  return deleteRow('suppliers', supplierId, ownerId);
}

// ==================== EXPENSES ====================

export async function getSupabaseExpenses(userId: string): Promise<Expense[]> {
  const data = await fetchAllRows(
    () =>
      supabase
        .from('expenses')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
    'expenses'
  );
  return data.map((row: any) => {
    const m = meta(row);
    return {
      id: row.id,
      title: row.title,
      category: row.category || 'General',
      amount: Number(row.amount) || 0,
      currency: m.currency,
      paymentMethod: m.paymentMethod || row.payment_method || 'Cash',
      date: m.date || row.date || row.created_at || new Date().toISOString(),
      note: row.note || '',
      description: m.description || '',
      attachmentName: m.attachmentName,
      expenseReferenceId: m.expenseReferenceId,
    } as Expense;
  }).map((item: any, idx: number) => attachUpdatedAt(item, data[idx]));
}

export async function saveSupabaseExpense(userId: string, expense: Expense): Promise<boolean> {
  return upsertRow('expenses', {
    id: expense.id,
    user_id: userId,
    title: expense.title,
    category: expense.category || 'General',
    amount: expense.amount || 0,
    payment_method: expense.paymentMethod || 'cash',
    date: expense.date || new Date().toISOString(),
    note: expense.note || expense.description || '',
    metadata: { updatedAt: recordUpdatedAt(expense),
      currency: expense.currency || null,
      paymentMethod: expense.paymentMethod || 'Cash',
      date: expense.date || null,
      description: expense.description || '',
      attachmentName: expense.attachmentName || null,
      expenseReferenceId: expense.expenseReferenceId || null,
    },
    updated_at: recordUpdatedAt(expense),
  });
}

export async function deleteSupabaseExpense(expenseId: string, ownerId?: string): Promise<boolean> {
  return deleteRow('expenses', expenseId, ownerId);
}

// ==================== PURCHASES ====================

export async function getSupabasePurchases(userId: string): Promise<Purchase[]> {
  const data = await fetchAllRows(
    () =>
      supabase
        .from('purchases')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
    'purchases'
  );
  return data.map((row: any) => ({
    id: row.id,
    purchaseNo: row.invoice_no,
    supplierId: row.supplier_id || '',
    supplierName: row.supplier_name || 'General Supplier',
    items: row.items || [],
    totalAmount: Number(row.total_amount) || 0,
    paidAmount: Number(row.paid_amount) || 0,
    dueAmount: Number(row.due_amount) || 0,
    paymentMethod: (meta(row).paymentMethod || row.payment_method || 'Cash') as any,
    date: meta(row).date || row.created_at || new Date().toISOString(),
    note: row.note || meta(row).note || '',
    opId: meta(row).opId,
  } as Purchase)).map((item: any, idx: number) => attachUpdatedAt(item, data[idx]));
}

export async function saveSupabasePurchase(userId: string, purchase: Purchase): Promise<boolean> {
  return upsertRow('purchases', {
    id: purchase.id,
    user_id: userId,
    invoice_no: purchase.purchaseNo,
    supplier_id: purchase.supplierId || null,
    supplier_name: purchase.supplierName || 'General Supplier',
    items: purchase.items || [],
    total_amount: purchase.totalAmount || 0,
    paid_amount: purchase.paidAmount || 0,
    due_amount: purchase.dueAmount || 0,
    payment_method: purchase.paymentMethod || 'cash',
    note: purchase.note || '',
    created_at: purchase.date || new Date().toISOString(),
    metadata: { updatedAt: recordUpdatedAt(purchase),
      note: purchase.note || '',
      paymentMethod: purchase.paymentMethod || 'Cash',
      date: purchase.date || null,
      opId: (purchase as any).opId || null,
    },
    updated_at: recordUpdatedAt(purchase),
  });
}

export async function deleteSupabasePurchase(purchaseId: string, ownerId?: string): Promise<boolean> {
  return deleteRow('purchases', purchaseId, ownerId);
}

// ==================== ONLINE ORDERS ====================

export async function getSupabaseOnlineOrders(userId: string): Promise<OnlineOrder[]> {
  const data = await fetchAllRows(
    () =>
      supabase
        .from('online_orders')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true }),
    'online_orders'
  );
  return data.map((row: any) => {
    const m = meta(row);
    const total = Number(row.total_amount) || 0;
    return {
      id: row.id,
      orderNo: row.order_no,
      userId: row.user_id,
      customerId: row.customer_id,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      customerEmail: m.customerEmail || row.customer_email || '',
      deliveryAddress: row.customer_address || '',
      deliveryCity: m.deliveryCity,
      items: row.items || [],
      subtotal: Number(row.subtotal) || 0,
      deliveryCharge: Number(row.delivery_charge) || 0,
      deliveryPayer: m.deliveryPayer || 'Customer',
      courierCost: m.courierCost,
      discount: Number(row.discount) || 0,
      grandTotal: total,
      ownerDeliveryExpense: Number(m.ownerDeliveryExpense) || 0,
      paymentMethod: row.payment_method || 'COD',
      paymentStatus:
        m.paymentStatus ||
        (Number(row.paid_amount) >= total && total > 0 ? 'Paid' : 'Pending'),
      status: (row.order_status || 'Pending') as OnlineOrder['status'],
      courierName: row.courier_name || '',
      trackingNumber: row.tracking_code || '',
      courierTrackingUrl: m.courierTrackingUrl,
      codAmount: m.codAmount ?? (Number(row.due_amount) || total),
      codCollected: Boolean(m.codCollected),
      codCollectedAmount: m.codCollectedAmount,
      codCollectedAt: m.codCollectedAt,
      notes: row.notes || '',
      cancellationReason: m.cancellationReason,
      cancelledBy: m.cancelledBy,
      cancellationStage: m.cancellationStage,
      cancellationCost: m.cancellationCost,
      totalLoss: m.totalLoss,
      financialImpact: m.financialImpact,
      returnReason: m.returnReason,
      returnedBy: m.returnedBy,
      returnCourierCost: m.returnCourierCost,
      totalReturnLoss: m.totalReturnLoss,
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || m.updatedAt || row.created_at || '',
      confirmedAt: m.confirmedAt,
      packagedAt: m.packagedAt,
      shippedAt: m.shippedAt,
      deliveredAt: m.deliveredAt,
      cancelledAt: m.cancelledAt,
      returnedAt: m.returnedAt,
    } as OnlineOrder;
  });
}

export async function saveSupabaseOnlineOrder(userId: string, order: OnlineOrder): Promise<boolean> {
  const {
    id, orderNo, userId: _uid, customerId, customerName, customerPhone,
    deliveryAddress, items, subtotal, deliveryCharge, discount, grandTotal,
    paymentMethod, status, courierName, trackingNumber, notes,
    createdAt: _createdAt, updatedAt: _updatedAt, ...rest
  } = order as any;
  return upsertRow('online_orders', {
    id: order.id,
    user_id: userId,
    order_no: order.orderNo,
    customer_id: order.customerId || null,
    customer_name: order.customerName,
    customer_phone: order.customerPhone,
    customer_address: order.deliveryAddress || '',
    items: order.items || [],
    subtotal: order.subtotal || 0,
    delivery_charge: order.deliveryCharge || 0,
    discount: order.discount || 0,
    total_amount: order.grandTotal || 0,
    paid_amount: order.paymentStatus === 'Paid' ? order.grandTotal : 0,
    due_amount: order.codAmount || (order.paymentStatus === 'Paid' ? 0 : order.grandTotal),
    payment_method: order.paymentMethod || 'COD',
    order_status: order.status || 'Pending',
    tracking_code: order.trackingNumber || '',
    courier_name: order.courierName || '',
    notes: order.notes || '',
    metadata: { ...rest, updatedAt: recordUpdatedAt(order) },
    updated_at: recordUpdatedAt(order),
  });
}

export async function deleteSupabaseOnlineOrder(orderId: string, ownerId?: string): Promise<boolean> {
  return deleteRow('online_orders', orderId, ownerId);
}

// ==================== STORE RECORDS (local-only collections) ====================

export interface StoreCollectionResult {
  /** Record payloads (excluding __meta / __singleton rows). */
  items: any[];
  /** Object-shaped payload when the collection is a singleton. */
  singleton: any | null;
  /** True when the cloud has any row for this collection,
   * i.e. the cloud copy is authoritative even if empty. */
  authoritative: boolean;
}

export async function fetchStoreCollection(
  ownerId: string,
  collection: string
): Promise<StoreCollectionResult> {
  // Paginated: audit logs / due history pass 1000 rows quickly.
  // RLS filters role-restricted collections to just the __meta
  // row, which still marks the (empty) cloud copy authoritative.
  const rows = await fetchAllRows(
    () =>
      supabase
        .from('store_records')
        .select('record_id, data, updated_at')
        .eq('owner_id', ownerId)
        .eq('collection', collection)
        .order('record_id', { ascending: true }),
    `store_records/${collection}`
  );
  const items = rows
    .filter((r: any) => r.record_id !== '__meta' && r.record_id !== '__singleton')
    .map((r: any) =>
      r.data && typeof r.data === 'object' && !r.data.updatedAt && r.updated_at
        ? { ...r.data, updatedAt: r.updated_at }
        : r.data
    );
  const singletonRow = rows.find((r: any) => r.record_id === '__singleton');
  return {
    items,
    singleton: singletonRow ? singletonRow.data : null,
    authoritative: rows.length > 0,
  };
}

/**
 * Upsert every record + the __meta marker, and delete records
 * that were previously known (knownIds) but are gone now.
 * Records created on another device after our last load are
 * not in knownIds, so a stale whole-array save cannot delete
 * them (audit 4 + 20).
 */
export async function saveStoreCollection(
  ownerId: string,
  collection: string,
  items: any[],
  knownIds?: Set<string>
): Promise<boolean> {
  const now = new Date().toISOString();
  const rows = items
    .filter((item) => item && item.id !== undefined && item.id !== null)
    .map((item) => ({
      owner_id: ownerId,
      collection,
      record_id: String(item.id),
      data: item,
      updated_at: recordUpdatedAt(item),
    }));
  rows.push({
    owner_id: ownerId,
    collection,
    record_id: '__meta',
    data: { count: rows.length, updatedAt: now },
    updated_at: now,
  });
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('store_records').upsert(rows.slice(i, i + 500));
    if (error) {
      if (isMissingTableError(error)) throw error;
      throwIfPermissionDenied(error);
      console.warn(`[Supabase DB] Error saving store_records/${collection}:`, error.message);
      return false;
    }
  }
  if (knownIds && knownIds.size) {
    const keep = new Set(rows.map((r) => r.record_id));
    const removed = [...knownIds].filter((id) => !keep.has(id));
    for (let i = 0; i < removed.length; i += 200) {
      const del = await supabase
        .from('store_records')
        .delete()
        .eq('owner_id', ownerId)
        .eq('collection', collection)
        .in('record_id', removed.slice(i, i + 200));
      if (del.error) {
        throwIfPermissionDenied(del.error);
        console.warn(`[Supabase DB] Error deleting store_records/${collection}:`, del.error.message);
        return false;
      }
    }
  }
  return true;
}

/** Upsert ONE store_records row without delete-diff or __meta.
 * Device-authorization requests use this: a cashier may write only
 * their own Pending device row (RLS), never the whole array. */
export async function saveSingleStoreRecord(
  ownerId: string,
  collection: string,
  record: any
): Promise<boolean> {
  if (!record || record.id === undefined || record.id === null) return false;
  const { error } = await supabase.from('store_records').upsert({
    owner_id: ownerId,
    collection,
    record_id: String(record.id),
    data: record,
    updated_at: recordUpdatedAt(record),
  });
  if (error) {
    if (isMissingTableError(error)) throw error;
    throwIfPermissionDenied(error);
    console.warn(`[Supabase DB] Error saving single store_records/${collection}:`, error.message);
    return false;
  }
  return true;
}

/** Delete specific store_records rows (no __meta rewrite). */
export async function deleteStoreRecords(
  ownerId: string,
  collection: string,
  recordIds: string[]
): Promise<boolean> {
  for (let i = 0; i < recordIds.length; i += 200) {
    const { error } = await supabase
      .from('store_records')
      .delete()
      .eq('owner_id', ownerId)
      .eq('collection', collection)
      .in('record_id', recordIds.slice(i, i + 200));
    if (error) {
      if (isMissingTableError(error)) throw error;
      throwIfPermissionDenied(error);
      console.warn(`[Supabase DB] Error deleting store_records/${collection}:`, error.message);
      return false;
    }
  }
  return true;
}

/**
 * Deletion tombstones in the cloud (audit H5/H6), stored as
 * store_records collection '__tombstones', one row per deleted
 * record. Owner/platform pass RLS; team members may be refused
 * by store_record_access (unknown collection) — callers treat
 * tombstone persistence as best-effort and always keep the
 * local copy in IndexedDB as well.
 */
export async function fetchCloudTombstones(ownerId: string): Promise<Tombstone[]> {
  const result = await fetchStoreCollection(ownerId, '__tombstones');
  return (result.items || [])
    .filter((t: any) => t && t.collection && t.recordId !== undefined && t.deletedAt)
    .map((t: any) => ({
      collection: String(t.collection),
      recordId: String(t.recordId),
      deletedAt: String(t.deletedAt),
    }));
}

export async function saveCloudTombstones(
  ownerId: string,
  tombstones: Tombstone[]
): Promise<boolean> {
  let ok = true;
  for (const t of tombstones) {
    const saved = await saveSingleStoreRecord(ownerId, '__tombstones', {
      id: `${t.collection}:${t.recordId}`,
      collection: t.collection,
      recordId: String(t.recordId),
      deletedAt: t.deletedAt,
      updatedAt: t.deletedAt,
    });
    if (!saved) ok = false;
  }
  return ok;
}

export async function saveStoreSingleton(
  ownerId: string,
  collection: string,
  data: any
): Promise<boolean> {
  const now = new Date().toISOString();
  const { error } = await supabase.from('store_records').upsert([
    { owner_id: ownerId, collection, record_id: '__singleton', data, updated_at: now },
    { owner_id: ownerId, collection, record_id: '__meta', data: { count: 1, updatedAt: now }, updated_at: now },
  ]);
  if (error) {
    if (isMissingTableError(error)) throw error;
    throwIfPermissionDenied(error);
    console.warn(`[Supabase DB] Error saving store_records/${collection}:`, error.message);
    return false;
  }
  return true;
}

/** __meta marker for mapped tables, so an empty table can be
 * told apart from a never-migrated one. Returns the real
 * outcome: for an EMPTY collection this marker is the only
 * thing that makes the cloud copy authoritative, so callers
 * must not report success when it failed. */
export async function touchStoreCollectionMeta(
  ownerId: string,
  collection: string,
  count: number
): Promise<boolean> {
  const { error } = await supabase.from('store_records').upsert({
    owner_id: ownerId,
    collection,
    record_id: '__meta',
    data: { count, updatedAt: new Date().toISOString() },
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.warn(`[Supabase DB] Error saving store_records/${collection} __meta:`, error.message);
    return false;
  }
  return true;
}

export async function hasStoreCollectionMeta(
  ownerId: string,
  collection: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('store_records')
    .select('record_id')
    .eq('owner_id', ownerId)
    .eq('collection', collection)
    .eq('record_id', '__meta')
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

// ==================== SUBSCRIPTION REQUESTS ====================

const mapSubscriptionRequest = (row: any): SubscriptionRequest => ({
  id: row.id,
  userId: row.user_id,
  userName: row.user_name || 'Merchant',
  userEmail: row.email || '',
  brandName: row.brand_name || '',
  currentPlan: normalizePlanName(row.current_plan),
  requestedPlan: normalizePlanName(row.requested_plan || 'Pro'),
  billingCycle: (row.billing_cycle || 'monthly') as any,
  paymentMethod: row.payment_method || 'bKash',
  paymentProvider: row.payment_provider || row.payment_method || 'bKash',
  paymentRegion: (row.payment_region || 'bangladesh') as any,
  currency: row.currency || 'BDT',
  transactionId: row.transaction_id || '',
  amount: Number(row.amount) || 0,
  status: (row.status || 'pending') as any,
  requestDate: row.created_at || new Date().toISOString(),
  reviewedDate: row.updated_at || '',
  approvedBy: row.approved_by || '',
  startDate: row.start_date || undefined,
  expiryDate: row.expiry_date || undefined,
  billingPeriod: (row.billing_cycle || 'monthly') as any,
  notes: row.notes || '',
});

/**
 * Subscription requests. Platform owner: all. Anyone else:
 * only their own (pass userId; without it a non-platform
 * caller gets [] and no query is made — audit 2).
 */
export async function getSupabaseSubscriptionRequests(
  userId?: string
): Promise<SubscriptionRequest[]> {
  const me = await currentSessionUser();
  if (!me) return [];
  const isPlatform = isPlatformOwnerEmail(me.email);
  if (!isPlatform && !userId) return [];
  const data = await fetchAllRows(() => {
    let query = supabase
      .from('subscription_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true });
    if (!isPlatform) query = query.eq('user_id', userId || me.id);
    else if (userId) query = query.eq('user_id', userId);
    return query;
  }, 'subscription_requests');
  return data.map(mapSubscriptionRequest);
}

export async function createSupabaseSubscriptionRequest(
  req: Partial<SubscriptionRequest>
): Promise<string | null> {
  const me = await currentSessionUser();
  if (!me) return null;
  const payload: Record<string, any> = {
    id: req.id || undefined,
    // Store owner target (staff request for their store); RLS verifies membership.
    user_id: (req as any).userId || me.id,
    email: me.email,
    user_name: req.userName || '',
    brand_name: req.brandName || '',
    current_plan: normalizePlanName(req.currentPlan),
    requested_plan: normalizePlanName(req.requestedPlan || 'Pro'),
    billing_cycle: req.billingCycle || 'monthly',
    payment_method: req.paymentMethod || 'Manual',
    payment_provider: req.paymentProvider || req.paymentMethod || 'Manual',
    payment_region: req.paymentRegion || 'bangladesh',
    transaction_id: req.transactionId || '',
    amount: req.amount || 0,
    currency: req.currency || 'BDT',
    status: 'pending',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase
    .from('subscription_requests')
    .insert(payload)
    .select()
    .maybeSingle();
  if (error) {
    console.warn('[Supabase DB] Error creating subscription request:', error.message);
    return null;
  }
  return data?.id || payload.id || null;
}

/**
 * Review a request. Platform owner: any status. Requester:
 * cancel own pending request only (DB trigger enforces).
 */
export async function updateSupabaseSubscriptionRequestStatus(
  requestId: string,
  status: 'pending' | 'approved' | 'rejected' | 'cancelled',
  meta?: { approvedBy?: string; notes?: string; startDate?: string; expiryDate?: string }
): Promise<boolean> {
  const me = await currentSessionUser();
  if (!me) return false;
  const isPlatform = isPlatformOwnerEmail(me.email);
  if (!isPlatform && status !== 'cancelled') return false;
  const payload: any = { status, updated_at: new Date().toISOString() };
  if (isPlatform) {
    if (meta?.approvedBy) payload.approved_by = meta.approvedBy;
    if (meta?.startDate) payload.start_date = meta.startDate;
    if (meta?.expiryDate) payload.expiry_date = meta.expiryDate;
  }
  if (meta?.notes !== undefined) payload.notes = meta.notes;
  const { error } = await supabase
    .from('subscription_requests')
    .update(payload)
    .eq('id', requestId);
  if (error) {
    console.warn('[Supabase DB] Error updating subscription request status:', error.message);
    return false;
  }
  return true;
}

/** Platform-only plan change (approve / direct update). */
export async function updateSupabaseUserPlan(
  userId: string,
  plan: string,
  subscriptionStatus: string,
  expiryDate?: string,
  userEmail?: string
): Promise<boolean> {
  if (!(await isCurrentUserPlatformOwner())) return false;
  const canonical = normalizePlanName(plan);
  const payload: any = {
    plan: canonical.toLowerCase(),
    subscription_status: subscriptionStatus,
    updated_at: new Date().toISOString(),
  };
  if (expiryDate) {
    payload.subscription_expires_at = expiryDate;
    payload.plan_expires_at = expiryDate;
  } else if (canonical === 'Free' || canonical === 'Lifetime') {
    payload.subscription_expires_at = null;
    payload.plan_expires_at = null;
  }
  let ok = true;
  if (userId) {
    const { error } = await supabase.from('users').update(payload).eq('id', userId);
    if (error) {
      // Pre-migration: plan_expires_at may not exist yet.
      delete payload.plan_expires_at;
      const retry = await supabase.from('users').update(payload).eq('id', userId);
      ok = !retry.error;
    }
  }
  if (ok && userEmail && !userId) {
    const { error } = await supabase
      .from('users')
      .update(payload)
      .eq('email', userEmail.toLowerCase().trim());
    ok = !error;
  }
  return ok;
}
