import { roleDefaultPermissions, type TeamPermissions, type TeamRole } from '../../types';

/**
 * Exact-role + customPermissions enforcement (audit 7).
 * The signed-in profile may carry its team role verbatim (e.g.
 * 'Inventory Manager', possibly lowercased from the DB) plus a
 * customPermissions/permissions override map from the team invitation.
 * Effective permission = role defaults merged with those overrides.
 * Store owners and the platform owner keep full access.
 */
type UserLike = {
  role?: string | null;
  email?: string | null;
  customPermissions?: Partial<TeamPermissions> | null;
  permissions?: Partial<TeamPermissions> | null;
} | null | undefined;

const ROLE_BY_LOWER: Record<string, TeamRole> = {
  owner: 'Owner',
  manager: 'Manager',
  cashier: 'Cashier',
  'inventory manager': 'Inventory Manager',
  accountant: 'Accountant',
  'custom role': 'Custom Role',
};

export const normalizeTeamRole = (role?: string | null): TeamRole | null =>
  role ? ROLE_BY_LOWER[role.trim().toLowerCase()] ?? null : null;

export const isPlatformOwnerUser = (user: UserLike): boolean =>
  user?.role === 'PlatformOwner' ||
  user?.email?.toLowerCase().trim() === 'yearinvo@gmail.com';

export const getEffectivePermissions = (user: UserLike): TeamPermissions => {
  if (!user || isPlatformOwnerUser(user) || normalizeTeamRole(user.role) === 'Owner') {
    return { ...roleDefaultPermissions.Owner };
  }
  const role = normalizeTeamRole(user.role) ?? 'Manager';
  return {
    ...roleDefaultPermissions[role],
    ...(user.permissions || {}),
    ...(user.customPermissions || {}),
  };
};

/** Nav tab id -> permission key required to see/open it. */
export const TAB_PERMISSION: Record<string, keyof TeamPermissions> = {
  dashboard: 'dashboard',
  quicksale: 'quickSale',
  sales: 'quickSale',
  pos: 'pos',
  products: 'products',
  categories: 'categories',
  stock: 'inventory',
  'smart-reorder': 'inventory',
  smartReorder: 'inventory',
  saleshistory: 'salesHistory',
  'sales-calendar': 'salesHistory',
  salesCalendar: 'salesHistory',
  purchases: 'purchases',
  customers: 'customers',
  loyalty: 'customers',
  customerLoyalty: 'customers',
  suppliers: 'suppliers',
  due: 'customerDue',
  expenses: 'expenses',
  'capital-investment': 'capitalInvestment',
  capitalInvestment: 'capitalInvestment',
  team: 'teamManagement',
  teamManagement: 'teamManagement',
  payroll: 'payroll',
  salary: 'payroll',
  audit: 'auditLog',
  'audit-log': 'auditLog',
  auditLog: 'auditLog',
  reports: 'reports',
  profit: 'profitLoss',
  expired: 'inventory',
  barcode: 'products',
  branding: 'storeBranding',
  settings: 'settings',
  'customize-dashboard': 'settings',
  subscription: 'subscription',
};

export const canAccessTab = (user: UserLike, tab: string): boolean => {
  if (tab === 'owner') return isPlatformOwnerUser(user);
  if (tab.startsWith('online')) return getEffectivePermissions(user).sales;
  const key = TAB_PERMISSION[tab];
  if (!key) return true; // profile/help/about/ai/personal-ledger etc.
  return getEffectivePermissions(user)[key] === true;
};
