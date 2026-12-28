import {
  getSupabaseProducts,
  saveSupabaseProduct,
  getSupabaseSales,
  saveSupabaseSale,
  getSupabaseCustomers,
  saveSupabaseCustomer,
  getSupabaseSuppliers,
  saveSupabaseSupplier,
  getSupabaseExpenses,
  saveSupabaseExpense,
  getSupabasePurchases,
  saveSupabasePurchase,
  getSupabaseCategories,
  saveSupabaseCategory,
  getSupabaseOnlineOrders,
  saveSupabaseOnlineOrder,
  getSupabaseUser,
  updateSupabaseStoreSettings,
  deleteSupabaseRows,
  listSupabaseRowIds,
  fetchStoreCollection,
  saveStoreCollection,
  saveStoreSingleton,
  touchStoreCollectionMeta,
  hasStoreCollectionMeta,
  isMissingTableError,
  isPermissionDeniedError,
} from './supabaseDbService';

/** Role refusal (RLS) vs real sync failure — see CloudSaveOutcome. */
export const isCloudPermissionError = isPermissionDeniedError;

/**
 * Honest save outcome (reaudit slice A). `ok:false` always means
 * "not saved to the cloud". `permissionDenied` / `migrationPending`
 * explain WHY, so the global sync banner is only pinned for real
 * failures — a cashier being refused payroll, or a table that
 * does not exist yet, is not a sync outage. Callers still get
 * the plain boolean from the public save functions.
 */
export interface CloudSaveOutcome {
  ok: boolean;
  collectionKey: string;
  permissionDenied?: boolean;
  migrationPending?: boolean;
  /** Saved into the offline queue; will auto-sync on reconnect. */
  queued?: boolean;
}

const isOfflineNow = (): boolean =>
  typeof navigator !== 'undefined' && !navigator.onLine;

const reportSaveOutcome = (outcome: CloudSaveOutcome): void => {
  // Queued while offline is the designed path, not an error: the
  // indicator already shows Offline + pending count.
  if (outcome.queued && isOfflineNow()) return;
  if (outcome.permissionDenied || outcome.migrationPending) {
    if (!outcome.ok) {
      console.warn(
        `[CloudSync] ${outcome.collectionKey} not saved (${
          outcome.permissionDenied ? 'not permitted for this role' : 'migration pending'
        }); kept locally.`
      );
    }
    return;
  }
  syncQueueService.reportCloudResult(
    outcome.ok,
    outcome.ok ? undefined : `Could not save ${outcome.collectionKey} to the cloud database.`
  );
};
import { offlineDb } from './offlineDb';
import { syncQueueService } from './syncQueueService';
import {
  Product,
  Category,
  Brand,
  Customer,
  Supplier,
  Expense,
  Sale,
  Purchase,
  StockAdjustment,
  DueCollection,
  Investment,
  CapitalWithdrawal,
  TeamMember,
  Employee,
  EmployeeDevice,
  PayrollPayment,
  SalaryAdjustment,
  AuditLogEntry,
  CustomerLoyaltySettings,
  BusinessSettings,
  AppNotification,
  OnlineOrder,
  OnlineCustomer,
  OnlineBusinessSettings,
  OnlineProduct,
  PersonalContact,
  PersonalTransaction,
} from '../types';

export interface CloudBusinessDataCallbacks {
  onProductsLoaded?: (products: Product[], fromCloud: boolean) => void;
  onCategoriesLoaded?: (categories: Category[], fromCloud: boolean) => void;
  onBrandsLoaded?: (brands: Brand[], fromCloud: boolean) => void;
  onCustomersLoaded?: (customers: Customer[], fromCloud: boolean) => void;
  onSuppliersLoaded?: (suppliers: Supplier[], fromCloud: boolean) => void;
  onExpensesLoaded?: (expenses: Expense[], fromCloud: boolean) => void;
  onSalesLoaded?: (sales: Sale[], fromCloud: boolean) => void;
  onPurchasesLoaded?: (purchases: Purchase[], fromCloud: boolean) => void;
  onAdjustmentsLoaded?: (adjustments: StockAdjustment[], fromCloud: boolean) => void;
  onDueCollectionsLoaded?: (dueCollections: DueCollection[], fromCloud: boolean) => void;
  onInvestmentsLoaded?: (investments: Investment[], fromCloud: boolean) => void;
  onCapitalWithdrawalsLoaded?: (withdrawals: CapitalWithdrawal[], fromCloud: boolean) => void;
  onPersonalContactsLoaded?: (contacts: PersonalContact[], fromCloud: boolean) => void;
  onPersonalTransactionsLoaded?: (transactions: PersonalTransaction[], fromCloud: boolean) => void;
  onTeamLoaded?: (team: TeamMember[], fromCloud: boolean) => void;
  onDevicesLoaded?: (devices: EmployeeDevice[], fromCloud: boolean) => void;
  onPayrollLoaded?: (payroll: { employees: Employee[]; payments: PayrollPayment[]; adjustments: SalaryAdjustment[] }, fromCloud: boolean) => void;
  onAuditLogsLoaded?: (logs: AuditLogEntry[], fromCloud: boolean) => void;
  onLoyaltyLoaded?: (loyalty: CustomerLoyaltySettings, fromCloud: boolean) => void;
  onQrTrackingLoaded?: (qr: { generatedCodes: string[]; productQRCounts: Record<string, number> }, fromCloud: boolean) => void;
  onSettingsLoaded?: (settings: Partial<BusinessSettings>, fromCloud: boolean) => void;
  onNotificationsLoaded?: (notifs: { manual: AppNotification[]; readMap: Record<string, boolean> }, fromCloud: boolean) => void;
  onOnlineProductsLoaded?: (products: OnlineProduct[], fromCloud: boolean) => void;
  onOnlineOrdersLoaded?: (orders: OnlineOrder[], fromCloud: boolean) => void;
  onOnlineCustomersLoaded?: (customers: OnlineCustomer[], fromCloud: boolean) => void;
  onOnlineSettingsLoaded?: (settings: OnlineBusinessSettings, fromCloud: boolean) => void;
  onSyncStatusChanged?: (status: 'synced' | 'syncing' | 'offline' | 'error') => void;
  /** A collection failed to load (cache is kept, not cleared). */
  onLoadError?: (collectionKey: string, error: unknown) => void;
}

/**
 * Cloud sync (audit 4, 5, 8, 13, 20, 30).
 *
 * - Mapped collections live in their Supabase tables; saving a
 *   whole array upserts its rows AND deletes rows that were
 *   known at last load/save but are gone now, so deletions
 *   stick. Rows created on another device after our load are
 *   not in the known set and are never deleted by a stale save.
 * - Local-only collections (brands, adjustments, due history,
 *   investments, withdrawals, payroll, audit, loyalty, online
 *   products/customers/settings, personal ledger, devices,
 *   notifications, qr tracking, team list) persist in
 *   public.store_records, one row per record.
 * - Settings persist in users.store_settings.
 * - Load callbacks fire for empty-but-authoritative cloud data
 *   too (fromCloud=true with []), so stale cache is cleared.
 *   fromCloud=false means "never migrated yet" — the caller
 *   may push its account-scoped local copy up once. A load
 *   ERROR fires no data callback at all (cache kept) and is
 *   reported through onLoadError + the sync indicator.
 */

const MAPPED_TABLES: Record<string, { table: string; save: (uid: string, item: any) => Promise<boolean> }> = {
  products: { table: 'products', save: saveSupabaseProduct },
  categories: { table: 'categories', save: saveSupabaseCategory },
  sales: { table: 'sales', save: saveSupabaseSale },
  customers: { table: 'customers', save: saveSupabaseCustomer },
  suppliers: { table: 'suppliers', save: saveSupabaseSupplier },
  expenses: { table: 'expenses', save: saveSupabaseExpense },
  purchases: { table: 'purchases', save: saveSupabasePurchase },
  onlineOrders: { table: 'online_orders', save: saveSupabaseOnlineOrder },
};

/** Collections stored as records in store_records. */
const RECORD_COLLECTIONS = new Set([
  'brands',
  'adjustments',
  'dueCollections',
  'investments',
  'capitalWithdrawals',
  'team',
  'devices',
  'auditLogs',
  'onlineProducts',
  'onlineCustomers',
  'personalLedgerContacts',
  'personalLedgerTransactions',
]);

/** Object-shaped collections stored as one store_records row. */
const SINGLETON_COLLECTIONS = new Set([
  'payroll',
  'loyalty',
  'qrTracking',
  'onlineSettings',
  'notifications',
]);

/** Ids known to exist in the cloud per store+collection. */
const knownIds = new Map<string, Set<string>>();
const knownKey = (userId: string, collection: string) => `${userId}:${collection}`;
const rememberIds = (userId: string, collection: string, ids: string[]) => {
  knownIds.set(knownKey(userId, collection), new Set(ids.map(String)));
};
const getKnownIds = (userId: string, collection: string) =>
  knownIds.get(knownKey(userId, collection));

const itemIds = (items: any[]): string[] =>
  items.filter((i) => i && i.id !== undefined && i.id !== null).map((i) => String(i.id));

async function saveMappedCollection(
  userId: string,
  collectionKey: string,
  items: any[],
  knownIdsOverride?: Set<string>
): Promise<boolean> {
  const { table, save } = MAPPED_TABLES[collectionKey];
  let ok = true;
  for (const item of items) {
    if (!(await save(userId, item))) ok = false;
  }
  // Delete-diff: only ids we knew about, so another device's
  // newer records survive a stale whole-array save.
  const known = knownIdsOverride || getKnownIds(userId, collectionKey);
  if (known && known.size) {
    const keep = new Set(itemIds(items));
    const removed = [...known].filter((id) => !keep.has(id));
    if (removed.length && !(await deleteSupabaseRows(table, userId, removed))) {
      ok = false;
    }
  }
  if (ok) {
    rememberIds(userId, collectionKey, itemIds(items));
    const metaOk = await touchStoreCollectionMeta(userId, collectionKey, items.length);
    // For an empty collection the __meta row is the only proof the
    // cloud copy is authoritative; if it failed, do not claim the
    // save succeeded (a stale cache would resurrect the rows).
    if (!metaOk && items.length === 0) ok = false;
  }
  return ok;
}

/**
 * Record-level upsert WITHOUT delete-diff (audit 20): used by
 * checkout/purchase/stock paths so one sale never rewrites —
 * or deletes from — the whole collection.
 * Unknown / singleton collections are NOT silently reported as
 * saved: they return false (use saveUserCloudCollection).
 */
async function saveRecordsOutcome(
  userId: string,
  collectionKey: string,
  items: any[]
): Promise<CloudSaveOutcome> {
  const outcome: CloudSaveOutcome = { ok: true, collectionKey };
  try {
    const mapped = MAPPED_TABLES[collectionKey];
    if (mapped) {
      for (const item of items) {
        if (!(await mapped.save(userId, item))) outcome.ok = false;
      }
      if (outcome.ok) {
        const known = getKnownIds(userId, collectionKey) || new Set<string>();
        itemIds(items).forEach((id) => known.add(id));
        knownIds.set(knownKey(userId, collectionKey), known);
      }
    } else if (RECORD_COLLECTIONS.has(collectionKey)) {
      // No delete-diff: knownIds is not passed, so records absent
      // from this batch are never deleted.
      outcome.ok = await saveStoreCollection(userId, collectionKey, items, undefined);
      if (outcome.ok) {
        const known = getKnownIds(userId, collectionKey) || new Set<string>();
        itemIds(items).forEach((id) => known.add(id));
        knownIds.set(knownKey(userId, collectionKey), known);
      }
    } else {
      console.warn(
        `[CloudSync] saveUserCloudRecords: '${collectionKey}' is not a record collection; nothing saved.`
      );
      outcome.ok = false;
    }
  } catch (err) {
    outcome.ok = false;
    outcome.permissionDenied = isPermissionDeniedError(err);
    outcome.migrationPending = isMissingTableError(err);
    console.warn(`[CloudSync] Notice saving records ${collectionKey}:`, err);
  }
  return outcome;
}

export async function saveUserCloudRecords(
  userId: string,
  collectionKey: string,
  items: any[]
): Promise<boolean> {
  if (!userId) return false;
  if (!items.length) return true;
  let outcome: CloudSaveOutcome = isOfflineNow()
    ? { ok: false, collectionKey }
    : await saveRecordsOutcome(userId, collectionKey, items);
  outcome = await queueIfRetryable(userId, outcome, {
    kind: 'records',
    collectionKey,
    items,
  });
  reportSaveOutcome(outcome);
  return outcome.ok;
}

async function saveCollectionOutcome(
  userId: string,
  collectionKey: string,
  data: Record<string, any>,
  knownIdsOverride?: Set<string>
): Promise<CloudSaveOutcome> {
  const outcome: CloudSaveOutcome = { ok: true, collectionKey };
  try {
    if (collectionKey === 'settings') {
      const settings = data.settings || data;
      outcome.ok = await updateSupabaseStoreSettings(userId, {
        settings,
        ...(settings?.onlineBusiness ? { onlineBusiness: settings.onlineBusiness } : {}),
      });
    } else if (MAPPED_TABLES[collectionKey]) {
      outcome.ok = await saveMappedCollection(userId, collectionKey, data.items || [], knownIdsOverride);
    } else if (RECORD_COLLECTIONS.has(collectionKey)) {
      const items = data.items || [];
      outcome.ok = await saveStoreCollection(
        userId,
        collectionKey,
        items,
        knownIdsOverride || getKnownIds(userId, collectionKey)
      );
      if (outcome.ok) rememberIds(userId, collectionKey, itemIds(items));
    } else if (SINGLETON_COLLECTIONS.has(collectionKey)) {
      outcome.ok = await saveStoreSingleton(userId, collectionKey, data);
      if (outcome.ok && collectionKey === 'onlineSettings') {
        // Also mirror into store_settings so settings load sees it.
        // A failed mirror is a failed save, not a silent success.
        const settings = data.settings || data;
        const mirrored = await updateSupabaseStoreSettings(userId, {
          onlineBusiness: settings,
        }).catch(() => false);
        if (!mirrored) outcome.ok = false;
      }
    } else {
      // Unknown collection: persist generically rather than drop it.
      const items = data.items;
      outcome.ok = Array.isArray(items)
        ? await saveStoreCollection(userId, collectionKey, items, knownIdsOverride || getKnownIds(userId, collectionKey))
        : await saveStoreSingleton(userId, collectionKey, data);
      if (outcome.ok && Array.isArray(items)) rememberIds(userId, collectionKey, itemIds(items));
    }
  } catch (err) {
    outcome.ok = false;
    outcome.permissionDenied = isPermissionDeniedError(err);
    outcome.migrationPending = isMissingTableError(err);
    console.warn(`[CloudSync] Notice saving ${collectionKey}:`, err);
  }

  try {
    if (Array.isArray(data.items)) {
      offlineDb.setCollection(userId, collectionKey, data.items).catch(() => {});
    }
  } catch (e) {}

  return outcome;
}

/**
 * Queue a failed/offline collection save for auto-sync on
 * reconnect. Permission/migration refusals are NOT queued (they
 * can never succeed by retrying; data stays local as before).
 */
async function queueIfRetryable(
  userId: string,
  outcome: CloudSaveOutcome,
  payload: {
    kind: 'collection' | 'records';
    collectionKey: string;
    data?: Record<string, any>;
    items?: any[];
  }
): Promise<CloudSaveOutcome> {
  if (outcome.ok || outcome.permissionDenied || outcome.migrationPending) {
    return outcome;
  }
  try {
    await syncQueueService.enqueueCollectionSave(userId, {
      ...payload,
      knownIds: [...(getKnownIds(userId, payload.collectionKey) || [])],
    });
    return { ...outcome, queued: true };
  } catch (e) {
    console.warn('[CloudSync] Could not queue offline save:', e);
    return outcome;
  }
}

/**
 * Write a whole business-data collection for a store.
 * Returns the real cloud outcome (false = not synced YET,
 * including role refusals; those just don't pin the sync-error
 * banner). Offline / network failures are queued and auto-sync
 * on reconnect — the local copy is already persisted by caller.
 */
export async function saveUserCloudCollection(
  userId: string,
  collectionKey: string,
  data: Record<string, any>
): Promise<boolean> {
  if (!userId || !userId.trim()) {
    console.warn(`[CloudSync] Cannot save ${collectionKey}: User ID is missing.`);
    return false;
  }
  // Offline: don't burn time on doomed per-row fetches; queue now.
  let outcome: CloudSaveOutcome = isOfflineNow()
    ? { ok: false, collectionKey }
    : await saveCollectionOutcome(userId, collectionKey, data);
  if (isOfflineNow() && Array.isArray(data.items)) {
    offlineDb.setCollection(userId, collectionKey, data.items).catch(() => {});
  }
  outcome = await queueIfRetryable(userId, outcome, {
    kind: 'collection',
    collectionKey,
    data,
  });
  reportSaveOutcome(outcome);
  return outcome.ok;
}

/**
 * Replay a queued COLLECTION_SAVE op (called by syncQueueService
 * only). Bypasses queueing; returns the raw outcome so the queue
 * can drop permission/migration refusals and retry the rest.
 */
export async function saveCollectionForQueue(
  userId: string,
  payload: {
    kind: 'collection' | 'records';
    collectionKey: string;
    data?: Record<string, any>;
    items?: any[];
    knownIds?: string[];
  }
): Promise<CloudSaveOutcome> {
  if (payload.kind === 'records') {
    return saveRecordsOutcome(userId, payload.collectionKey, payload.items || []);
  }
  const known = payload.knownIds?.length
    ? new Set(payload.knownIds.map(String))
    : undefined;
  return saveCollectionOutcome(userId, payload.collectionKey, payload.data || {}, known);
}

export async function saveUserCloudCollectionsBatch(
  userId: string,
  collections: Record<string, Record<string, any>>
): Promise<boolean> {
  if (!userId || !userId.trim()) return false;
  const outcomes: CloudSaveOutcome[] = [];
  for (const [collectionKey, data] of Object.entries(collections)) {
    let outcome: CloudSaveOutcome = isOfflineNow()
      ? { ok: false, collectionKey }
      : await saveCollectionOutcome(userId, collectionKey, data);
    if (isOfflineNow() && Array.isArray(data.items)) {
      offlineDb.setCollection(userId, collectionKey, data.items).catch(() => {});
    }
    outcome = await queueIfRetryable(userId, outcome, {
      kind: 'collection',
      collectionKey,
      data,
    });
    outcomes.push(outcome);
  }
  const ok = outcomes.every((o) => o.ok);
  // Report the AGGREGATE once: per-collection reporting let a
  // later success clear an earlier failure from the indicator.
  const realFailures = outcomes.filter(
    (o) =>
      !o.ok &&
      !o.permissionDenied &&
      !o.migrationPending &&
      !(o.queued && isOfflineNow())
  );
  if (realFailures.length) {
    syncQueueService.reportCloudResult(
      false,
      `Could not save ${realFailures.map((o) => o.collectionKey).join(', ')} to the cloud database.`
    );
  } else if (ok) {
    syncQueueService.reportCloudResult(true);
  } else {
    outcomes.forEach(reportSaveOutcome);
  }
  return ok;
}

/**
 * Load every store collection once (no realtime listeners —
 * polling/reload covers other devices). Returns an
 * unsubscribe no-op kept for call-site compatibility.
 */
export function subscribeToUserBusinessData(
  userId: string,
  callbacks: CloudBusinessDataCallbacks,
  options?: { personalUserId?: string }
): () => void {
  // Personal ledger belongs to the signed-in person, never to
  // the store a team member was invited into.
  const personalUserId = options?.personalUserId || userId;
  if (!userId || !userId.trim()) return () => {};
  let cancelled = false;
  callbacks.onSyncStatusChanged?.('syncing');

  const fail = (collectionKey: string, error: unknown) => {
    if (cancelled) return;
    if (isMissingTableError(error)) {
      // Migration not applied yet: treat as never-migrated so
      // the caller keeps (and tries to push) its local copy,
      // without a permanent sync-error banner.
      console.warn(`[CloudSync] ${collectionKey}: cloud table missing (migration pending)`);
      return 'missing' as const;
    }
    console.warn(`[CloudSync] Load failed for ${collectionKey}:`, error);
    callbacks.onLoadError?.(collectionKey, error);
    return 'error' as const;
  };

  const loadMapped = async (
    collectionKey: string,
    getter: (uid: string) => Promise<any[]>,
    emit: (items: any[], fromCloud: boolean) => void
  ): Promise<boolean> => {
    try {
      const items = await getter(userId);
      if (cancelled) return true;
      let authoritative = items.length > 0;
      if (!authoritative) {
        try {
          authoritative = await hasStoreCollectionMeta(userId, collectionKey);
        } catch {
          authoritative = false; // pre-migration: allow one-time local migration
        }
      }
      if (authoritative) rememberIds(userId, collectionKey, itemIds(items));
      offlineDb.setCollection(userId, collectionKey, items).catch(() => {});
      emit(items, authoritative);
      return true;
    } catch (err) {
      return fail(collectionKey, err) === 'missing';
    }
  };

  const loadRecords = async (
    collectionKey: string,
    emit: (items: any[], fromCloud: boolean) => void,
    ownerId: string = userId
  ): Promise<boolean> => {
    try {
      const result = await fetchStoreCollection(ownerId, collectionKey);
      if (cancelled) return true;
      if (result.authoritative) {
        rememberIds(ownerId, collectionKey, itemIds(result.items));
      }
      offlineDb.setCollection(ownerId, collectionKey, result.items).catch(() => {});
      emit(result.items, result.authoritative);
      return true;
    } catch (err) {
      if (fail(collectionKey, err) === 'missing' && !cancelled) {
        emit([], false);
        return true;
      }
      return false;
    }
  };

  const loadSingleton = async (
    collectionKey: string,
    emit: (data: any, fromCloud: boolean) => void
  ): Promise<boolean> => {
    try {
      const result = await fetchStoreCollection(userId, collectionKey);
      if (cancelled) return true;
      emit(result.singleton, result.authoritative);
      return true;
    } catch (err) {
      if (fail(collectionKey, err) === 'missing' && !cancelled) {
        emit(null, false);
        return true;
      }
      return false;
    }
  };

  (async () => {
    const results = await Promise.all([
      loadMapped('products', getSupabaseProducts, (i, f) => callbacks.onProductsLoaded?.(i, f)),
      loadMapped('categories', getSupabaseCategories, (i, f) => callbacks.onCategoriesLoaded?.(i, f)),
      loadMapped('sales', getSupabaseSales, (i, f) => callbacks.onSalesLoaded?.(i, f)),
      loadMapped('customers', getSupabaseCustomers, (i, f) => callbacks.onCustomersLoaded?.(i, f)),
      loadMapped('suppliers', getSupabaseSuppliers, (i, f) => callbacks.onSuppliersLoaded?.(i, f)),
      loadMapped('expenses', getSupabaseExpenses, (i, f) => callbacks.onExpensesLoaded?.(i, f)),
      loadMapped('purchases', getSupabasePurchases, (i, f) => callbacks.onPurchasesLoaded?.(i, f)),
      loadMapped('onlineOrders', getSupabaseOnlineOrders, (i, f) => callbacks.onOnlineOrdersLoaded?.(i, f)),
      loadRecords('brands', (i, f) => callbacks.onBrandsLoaded?.(i, f)),
      loadRecords('adjustments', (i, f) => callbacks.onAdjustmentsLoaded?.(i, f)),
      loadRecords('dueCollections', (i, f) => callbacks.onDueCollectionsLoaded?.(i, f)),
      loadRecords('investments', (i, f) => callbacks.onInvestmentsLoaded?.(i, f)),
      loadRecords('capitalWithdrawals', (i, f) => callbacks.onCapitalWithdrawalsLoaded?.(i, f)),
      loadRecords('team', (i, f) => callbacks.onTeamLoaded?.(i, f)),
      loadRecords('devices', (i, f) => callbacks.onDevicesLoaded?.(i, f)),
      loadRecords('auditLogs', (i, f) => callbacks.onAuditLogsLoaded?.(i, f)),
      loadRecords('onlineProducts', (i, f) => callbacks.onOnlineProductsLoaded?.(i, f)),
      loadRecords('onlineCustomers', (i, f) => callbacks.onOnlineCustomersLoaded?.(i, f)),
      loadRecords('personalLedgerContacts', (i, f) => callbacks.onPersonalContactsLoaded?.(i, f), personalUserId),
      loadRecords('personalLedgerTransactions', (i, f) => callbacks.onPersonalTransactionsLoaded?.(i, f), personalUserId),
      loadSingleton('payroll', (data, f) =>
        callbacks.onPayrollLoaded?.(
          {
            employees: Array.isArray(data?.employees) ? data.employees : [],
            payments: Array.isArray(data?.payments) ? data.payments : [],
            adjustments: Array.isArray(data?.adjustments) ? data.adjustments : [],
          },
          f
        )
      ),
      loadSingleton('loyalty', (data, f) => {
        const settings = data?.settings || data;
        if (settings && typeof settings === 'object') {
          callbacks.onLoyaltyLoaded?.(settings, f);
        } else {
          callbacks.onLoyaltyLoaded?.(
            {
              enabled: true,
              pointsPerAmount: 1,
              spendingAmountUnit: 100,
              pointRedemptionValue: 1,
              minPointsToRedeem: 50,
            },
            false
          );
        }
      }),
      loadSingleton('qrTracking', (data, f) =>
        callbacks.onQrTrackingLoaded?.(
          {
            generatedCodes: Array.isArray(data?.generatedCodes) ? data.generatedCodes : [],
            productQRCounts:
              data?.productQRCounts && typeof data.productQRCounts === 'object'
                ? data.productQRCounts
                : {},
          },
          f
        )
      ),
      loadSingleton('notifications', (data, f) =>
        callbacks.onNotificationsLoaded?.(
          {
            manual: Array.isArray(data?.manual) ? data.manual : [],
            readMap: data?.readMap && typeof data.readMap === 'object' ? data.readMap : {},
          },
          f
        )
      ),
      loadSingleton('onlineSettings', (data, f) => {
        const settings = data?.settings || data;
        if (settings && typeof settings === 'object' && settings.enabled !== undefined) {
          callbacks.onOnlineSettingsLoaded?.(settings, f);
        }
      }),
      // Settings from users.store_settings (audit 13).
      (async (): Promise<boolean> => {
        try {
          const row = await getSupabaseUser(userId);
          if (cancelled) return true;
          const storeSettings =
            row?.store_settings && typeof row.store_settings === 'object'
              ? row.store_settings
              : {};
          if (storeSettings.settings && typeof storeSettings.settings === 'object') {
            callbacks.onSettingsLoaded?.(
              {
                ...storeSettings.settings,
                ...(storeSettings.onlineBusiness
                  ? { onlineBusiness: storeSettings.onlineBusiness }
                  : {}),
              },
              true
            );
          } else {
            callbacks.onSettingsLoaded?.({}, false);
          }
          return true;
        } catch (err) {
          return fail('settings', err) === 'missing';
        }
      })(),
    ]);

    if (cancelled) return;
    const allOk = results.every(Boolean);
    callbacks.onSyncStatusChanged?.(allOk ? 'synced' : 'error');
    syncQueueService.reportCloudResult(
      allOk,
      allOk ? undefined : 'Could not load data from the cloud database.'
    );
  })();

  return () => {
    cancelled = true;
  };
}
