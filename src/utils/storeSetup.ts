// Store setup completeness (Boss 2026-12-31): a new Google sign-in
// must answer the same questions as normal signup (store name,
// store type/category, mobile, address) before the store is fully
// usable. Until then a prominent "Store Setup" banner stays on top.
// Existing completed stores (all answers present) are unaffected;
// team members work in the owner's already-set-up store.

export const PLACEHOLDER_BRAND_NAMES = ['', 'my store', 'your store name'];
export const PLACEHOLDER_BUSINESS_TYPES = ['', 'general retail & grocery'];

export interface StoreSetupFields {
  brandName?: string | null;
  businessType?: string | null;
  mobile?: string | null;
  storeAddress?: string | null;
  storeOwnerId?: string | null;
  role?: string | null;
  storeSetupComplete?: boolean | null;
}

export function isStoreSetupComplete(user: StoreSetupFields | null | undefined): boolean {
  if (!user) return true;
  if (user.storeOwnerId) return true; // team member of a set-up store
  if (user.role === 'PlatformOwner') return true;
  if (user.storeSetupComplete) return true; // saved once, never re-ask
  const brand = (user.brandName || '').trim().toLowerCase();
  const type = (user.businessType || '').trim().toLowerCase();
  return (
    !PLACEHOLDER_BRAND_NAMES.includes(brand) &&
    !PLACEHOLDER_BUSINESS_TYPES.includes(type) &&
    Boolean((user.mobile || '').trim()) &&
    Boolean((user.storeAddress || '').trim())
  );
}

export function needsStoreSetup(
  user: StoreSetupFields | null | undefined,
  isDemoMode = false
): boolean {
  if (!user || isDemoMode) return false;
  return !isStoreSetupComplete(user);
}
