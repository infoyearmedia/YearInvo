import { roleDefaultPermissions, type TeamPermissions, type TeamRole } from '../../types';

/**
 * Exact-role + customPermissions enforcement, fail-closed.
 *
 * The signed-in profile may carry its team role verbatim (e.g.
 * 'Inventory Manager', possibly lowercased from the DB) plus a
 * customPermissions/permissions override map from the team invitation.
 * Effective permission = role defaults merged with those overrides.
 *
 * Fail-closed rules:
 * - No user, or a team member whose role is missing/unknown, gets NO
 *   permissions (never Owner/Manager defaults).
 * - A user with no storeOwnerId (or storeOwnerId === own id) owns their
 *   store and keeps full access, matching AppContext.hasPermission.
 * - The platform owner keeps full access.
 * - Unknown tabs are denied; only explicitly safe tabs are allowed.
 * - Override values are honoured only when they are real booleans for
 *   known permission keys (a truthy string must not grant access).
 */
type UserLike = {
  id?: string | null;
  role?: string | null;
  teamRole?: string | null;
  storeOwnerId?: string | null;
  email?: string | null;
  customPermissions?: Partial<TeamPermissions> | null;
  permissions?: Partial<TeamPermissions> | null;
} | null | undefined;

const ROLE_BY_LOWER: Record<string, TeamRole> = {
  owner: 'Owner',
  manager: 'Manager',
  cashier: 'Cashier',
  staff: 'Custom Role',
  'inventory manager': 'Inventory Manager',
  inventory_manager: 'Inventory Manager',
  accountant: 'Accountant',
  'custom role': 'Custom Role',
  custom: 'Custom Role',
};

export const normalizeTeamRole = (role?: string | null): TeamRole | null =>
  role ? ROLE_BY_LOWER[role.trim().toLowerCase()] ?? null : null;

export const isPlatformOwnerUser = (user: UserLike): boolean =>
  user?.role === 'PlatformOwner' ||
  user?.email?.toLowerCase().trim() === 'yearinvo@gmail.com';

const NO_PERMISSIONS: TeamPermissions = Object.fromEntries(
  Object.keys(roleDefaultPermissions.Owner).map((key) => [key, false])
) as unknown as TeamPermissions;

const sanitizeOverrides = (
  overrides: Partial<TeamPermissions> | null | undefined
): Partial<TeamPermissions> => {
  if (!overrides || typeof overrides !== 'object') return {};
  const clean: Partial<TeamPermissions> = {};
  for (const key of Object.keys(roleDefaultPermissions.Owner) as (keyof TeamPermissions)[]) {
    const value = (overrides as Record<string, unknown>)[key];
    if (typeof value === 'boolean') clean[key] = value;
  }
  return clean;
};

export const getEffectivePermissions = (user: UserLike): TeamPermissions => {
  if (!user) return { ...NO_PERMISSIONS };
  if (isPlatformOwnerUser(user)) return { ...roleDefaultPermissions.Owner };

  const isTeamMember = Boolean(user.storeOwnerId && user.storeOwnerId !== user.id);
  if (!isTeamMember) {
    // Own store (no inviting owner): full access to their own data.
    // A profile with neither an id nor a recognised role is not trusted.
    if (user.id || normalizeTeamRole(user.teamRole ?? user.role)) {
      return { ...roleDefaultPermissions.Owner };
    }
    return { ...NO_PERMISSIONS };
  }

  const role = normalizeTeamRole(user.teamRole ?? user.role);
  if (!role) return { ...NO_PERMISSIONS };
  return {
    ...roleDefaultPermissions[role],
    ...sanitizeOverrides(user.permissions),
    ...sanitizeOverrides(user.customPermissions),
  };
};

/**
 * Nav tab id -> permission key required to see/open it.
 * Keys are normalised (lowercase, '-'/'_' removed) so every alias the
 * router accepts ('team-management', 'teamManagement', 'teammanagement',
 * 'online_orders', 'onlineOrders', ...) maps to the same permission and
 * cannot bypass the check by spelling.
 */
export const TAB_PERMISSION: Record<string, keyof TeamPermissions> = {
  dashboard: 'dashboard',
  quicksale: 'quickSale',
  sales: 'quickSale',
  pos: 'pos',
  products: 'products',
  categories: 'categories',
  category: 'categories',
  stock: 'inventory',
  inventory: 'inventory',
  smartreorder: 'inventory',
  expired: 'inventory',
  saleshistory: 'salesHistory',
  salescalendar: 'salesHistory',
  purchases: 'purchases',
  customers: 'customers',
  loyalty: 'customers',
  customerloyalty: 'customers',
  suppliers: 'suppliers',
  due: 'customerDue',
  expenses: 'expenses',
  capitalinvestment: 'capitalInvestment',
  capital: 'capitalInvestment',
  investment: 'capitalInvestment',
  team: 'teamManagement',
  teammanagement: 'teamManagement',
  ceo: 'teamManagement',
  ceoteam: 'teamManagement',
  ceoteammanagement: 'teamManagement',
  staff: 'teamManagement',
  employees: 'teamManagement',
  payroll: 'payroll',
  salary: 'payroll',
  audit: 'auditLog',
  auditlog: 'auditLog',
  reports: 'reports',
  profit: 'profitLoss',
  barcode: 'products',
  branding: 'storeBranding',
  settings: 'settings',
  customizedashboard: 'settings',
  subscription: 'subscription',
  // Personal ledger is the owner's private book: owner-level only.
  personalledger: 'settings',
  personal: 'settings',
};

/** Tabs any signed-in user may open (no store data). Everything else denied. */
const SAFE_TABS = new Set(['profile', 'help', 'about', 'ai']);

const normalizeTab = (tab: string): string =>
  tab.trim().toLowerCase().replace(/[-_\s]/g, '');

export const canAccessTab = (user: UserLike, tab: string): boolean => {
  if (!user || !tab) return false;
  const normalized = normalizeTab(tab);
  if (normalized === 'owner') return isPlatformOwnerUser(user);
  if (SAFE_TABS.has(normalized)) return true;
  const permissions = getEffectivePermissions(user);
  // Online-business tabs and their non-'online' aliases.
  if (
    normalized.startsWith('online') ||
    normalized === 'cod' ||
    normalized === 'codmanagement' ||
    normalized === 'delivery' ||
    normalized === 'deliveryandreview' ||
    normalized === 'deliveryrates' ||
    normalized === 'deliverysettings' ||
    normalized === 'orderstatus'
  ) {
    return permissions.sales === true;
  }
  const key = TAB_PERMISSION[normalized];
  if (!key) return false;
  return permissions[key] === true;
};
