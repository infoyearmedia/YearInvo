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
  deleteStoreRecords,
  fetchCloudTombstones,
  saveCloudTombstones,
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
  BaseEntry,
  MergeResult,
  PayloadBase,
  Tombstone,
  baseEntryFor,
  isTombstoned,
  mergePayrollSingleton,
  mergeRecordsForSave,
  mergeTombstones,
  planDeletions,
  prepareItemsForSave,
  recordTs,
  refreshPayloadBase,
  serializeBase,
} from './syncMerge';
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
 * Cloud sync (audit 4, 5, 8, 13, 20, 30; H4-H6 2026-12-29).
 *
 * - Mapped collections live in their Supabase tables; local-only
 *   collections persist in public.store_records, one row per
 *   record; settings in users.store_settings.
 * - Per-record merge (H5): before writing, the current cloud
 *   copy is fetched and merged by record id (see syncMerge).
 *   The newer updatedAt wins, missing updatedAt counts as old,
 *   and guard fields (product stock, customer/supplier/sale/
 *   purchase due) merge by delta from the last known base, so
 *   a stale whole-collection snapshot cannot revert another
 *   device's sale or due collection. Records are stamped with
 *   updatedAt at edit/queue time (only when changed since the
 *   known base), never at replay time.
 * - Deletions (H5/H6): ids known at load/last save but absent
 *   from a whole-collection save are deletions. They carry
 *   tombstones (local IndexedDB + cloud store_records
 *   '__tombstones'); a cloud copy edited after the deletion
 *   survives it, and a stale queued create predating the
 *   tombstone cannot resurrect the record. Rows created on
 *   another device after our load are not in the known set
 *   and are never deleted by a stale save.
 * - Offline queue (H4): record batches are never deduped
 *   across ids; whole-collection snapshots coalesce by union.
 *   See offlineDb.replaceCollectionOperation / syncMerge.
 * - Load callbacks fire for empty-but-authoritative cloud data
 *   too (fromCloud=true with []), so stale cache is cleared.
 *   fromCloud=false means "never migrated yet" — the caller
 *   may push its account-scoped local copy up once. A load
 *   ERROR fires no data callback at all (cache kept) and is
 *   reported through onLoadError + the sync indicator.
 *   Tombstoned cloud rows are filtered out of load results.
 */

const MAPPED_TABLES: Record<
  string,
  {
    table: string;
    save: (uid: string, item: any) => Promise<boolean>;
    get: (uid: string) => Promise<any[]>;
  }
> = {
  products: { table: 'products', save: saveSupabaseProduct, get: getSupabaseProducts },
  categories: { table: 'categories', save: saveSupabaseCategory, get: getSupabaseCategories },
  sales: { table: 'sales', save: saveSupabaseSale, get: getSupabaseSales },
  customers: { table: 'customers', save: saveSupabaseCustomer, get: getSupabaseCustomers },
  suppliers: { table: 'suppliers', save: saveSupabaseSupplier, get: getSupabaseSuppliers },
  expenses: { table: 'expenses', save: saveSupabaseExpense, get: getSupabaseExpenses },
  purchases: { table: 'purchases', save: saveSupabasePurchase, get: getSupabasePurchases },
  onlineOrders: {
    table: 'online_orders',
    save: saveSupabaseOnlineOrder,
    get: getSupabaseOnlineOrders,
  },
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

/**
 * Collections merged per record against the cloud before
 * writing. auditLogs is append-only with identical rewrites,
 * so it keeps the cheaper direct path (its delete-diff still
 * only touches ids known on this device).
 */
const isMergeCollection = (collectionKey: string): boolean =>
  Boolean(MAPPED_TABLES[collectionKey]) ||
  (RECORD_COLLECTIONS.has(collectionKey) && collectionKey !== 'auditLogs');

/** Ids known to exist in the cloud per store+collection. */
const knownIds = new Map<string, Set<string>>();
const knownKey = (userId: string, collection: string) => `${userId}:${collection}`;
const rememberIds = (userId: string, collection: string, ids: string[]) => {
  knownIds.set(knownKey(userId, collection), new Set(ids.map(String)));
};
const getKnownIds = (userId: string, collection: string) =>
  knownIds.get(knownKey(userId, collection));

/**
 * Last known base state per record (timestamp, fingerprint,
 * guard values) from load / last successful save. This is
 * what lets prepareItemsForSave stamp only changed records
 * and mergeRecordsForSave apply guard-field deltas.
 */
const baseState = new Map<string, Map<string, BaseEntry>>();
const getBase = (userId: string, collection: string) =>
  baseState.get(knownKey(userId, collection));
const rememberBase = (userId: string, collection: string, items: any[]) => {
  const map = new Map<string, BaseEntry>();
  for (const item of items || []) {
    if (item && item.id !== undefined && item.id !== null) {
      map.set(String(item.id), baseEntryFor(collection, item));
    }
  }
  baseState.set(knownKey(userId, collection), map);
};
const updateBase = (
  userId: string,
  collection: string,
  mergedById: Map<string, any>,
  deletedIds: string[] = []
) => {
  let map = getBase(userId, collection);
  if (!map) {
    map = new Map();
    baseState.set(knownKey(userId, collection), map);
  }
  for (const [id, item] of mergedById) {
    map.set(id, baseEntryFor(collection, item));
  }
  for (const id of deletedIds) map.delete(String(id));
};

const itemIds = (items: any[]): string[] =>
  items.filter((i) => i && i.id !== undefined && i.id !== null).map((i) => String(i.id));

/**
 * Seed knownIds/base from the IndexedDB cache when this
 * session has not loaded the collection from the cloud yet
 * (offline reload). Without this, a void/delete after an
 * offline reload would not be recognised as a deletion (the
 * record would not be in knownIds) and no tombstone would be
 * written. A successful cloud load overwrites the seed.
 */
async function seedFromCache(userId: string, collection: string): Promise<void> {
  if (getBase(userId, collection) && getKnownIds(userId, collection)) return;
  try {
    const cached = await offlineDb.getCollection(userId, collection);
    if (Array.isArray(cached) && cached.length) {
      if (!getBase(userId, collection)) rememberBase(userId, collection, cached);
      if (!getKnownIds(userId, collection)) rememberIds(userId, collection, itemIds(cached));
    } else if (!getBase(userId, collection)) {
      // Marker so we do not re-read the cache on every save.
      baseState.set(knownKey(userId, collection), new Map());
    }
  } catch (e) {}
}

/** Local + cloud tombstones. Missing cloud table (pre-migration)
 *  degrades to local-only; other cloud errors throw so a save
 *  queues instead of risking a resurrection. */
async function fetchMergedTombstones(userId: string): Promise<Tombstone[]> {
  const local = await offlineDb.getTombstones(userId).catch(() => [] as Tombstone[]);
  try {
    const cloud = await fetchCloudTombstones(userId);
    return mergeTombstones([local, cloud]);
  } catch (err) {
    if (isMissingTableError(err)) return local;
    throw err;
  }
}

export interface PreparedSave {
  items: any[];
  base: PayloadBase;
  deletedIds: string[];
  deletedAt?: string;
  tombstones: Tombstone[];
}

/**
 * Origin-time preparation of a save: stamp changed records,
 * detect deletions against knownIds, and persist deletion
 * tombstones locally immediately (even if the cloud save then
 * fails or queues offline). The result travels in the queued
 * payload so replay never restamps or re-detects.
 */
async function prepareOriginSave(
  userId: string,
  collectionKey: string,
  items: any[],
  mode: 'collection' | 'records'
): Promise<PreparedSave> {
  await seedFromCache(userId, collectionKey);
  const nowIso = new Date().toISOString();
  const baseMap = getBase(userId, collectionKey);
  const stamped = prepareItemsForSave(items || [], baseMap, nowIso, mode);
  let deletedIds: string[] = [];
  if (mode === 'collection') {
    const known = getKnownIds(userId, collectionKey);
    if (known && known.size) {
      const keep = new Set(itemIds(stamped));
      deletedIds = [...known].filter((id) => !keep.has(id));
    }
  }
  const tombstones: Tombstone[] = deletedIds.map((recordId) => ({
    collection: collectionKey,
    recordId,
    deletedAt: nowIso,
  }));
  if (tombstones.length) {
    await offlineDb.putTombstones(userId, tombstones).catch(() => {});
  }
  return {
    items: stamped,
    base: serializeBase(baseMap, itemIds(stamped)),
    deletedIds,
    deletedAt: deletedIds.length ? nowIso : undefined,
    tombstones,
  };
}

async function fetchCloudItems(userId: string, collectionKey: string): Promise<any[]> {
  const mapped = MAPPED_TABLES[collectionKey];
  if (mapped) return mapped.get(userId);
  const result = await fetchStoreCollection(userId, collectionKey);
  return result.items || [];
}

/**
 * Merge local items against the cloud and write only what
 * needs writing. Returns the merge result plus per-record
 * write success so the base can be refreshed for records that
 * did land even when the overall save fails (otherwise a
 * retry would apply their guard-field delta twice).
 */
async function mergeAndWriteRecords(
  userId: string,
  collectionKey: string,
  items: any[],
  prepared: PreparedSave | undefined
): Promise<{ ok: boolean; merge: MergeResult; writtenIds: Set<string>; cloudItems: any[] }> {
  const cloudItems = await fetchCloudItems(userId, collectionKey);
  const tombstones = mergeTombstones([
    prepared?.tombstones || [],
    await fetchMergedTombstones(userId),
  ]);
  const merge = mergeRecordsForSave(
    collectionKey,
    items,
    cloudItems,
    prepared?.base,
    tombstones
  );
  const writtenIds = new Set<string>();
  let ok = true;
  const mapped = MAPPED_TABLES[collectionKey];
  if (mapped) {
    for (const item of merge.toWrite) {
      if (await mapped.save(userId, item)) {
        if (item?.id !== undefined && item?.id !== null) writtenIds.add(String(item.id));
      } else {
        ok = false;
      }
    }
  } else if (merge.toWrite.length || items.length === 0) {
    // saveStoreCollection also writes the __meta marker, which
    // is what makes an empty cloud collection authoritative.
    ok = await saveStoreCollection(userId, collectionKey, merge.toWrite, undefined);
    if (ok) itemIds(merge.toWrite).forEach((id) => writtenIds.add(id));
  }
  // Refresh base for records that landed (written) or were
  // already correct in the cloud (skipped as newer).
  const landed = new Map<string, any>();
  for (const [id, item] of merge.mergedById) {
    if (writtenIds.has(id) || merge.skippedIds.includes(id)) landed.set(id, item);
  }
  if (landed.size) updateBase(userId, collectionKey, landed);
  return { ok, merge, writtenIds, cloudItems };
}

/**
 * Record-level upsert WITHOUT delete-diff (audit 20): used by
 * checkout/purchase/stock paths so one sale never rewrites —
 * or deletes from — the whole collection. Merged per record
 * against the cloud (H5). Unknown / singleton collections are
 * NOT silently reported as saved: they return false (use
 * saveUserCloudCollection).
 */
async function saveRecordsOutcome(
  userId: string,
  collectionKey: string,
  items: any[],
  prepared?: PreparedSave
): Promise<CloudSaveOutcome> {
  const outcome: CloudSaveOutcome = { ok: true, collectionKey };
  try {
    if (isMergeCollection(collectionKey)) {
      const { ok, merge } = await mergeAndWriteRecords(userId, collectionKey, items, prepared);
      outcome.ok = ok;
      if (ok) {
        const known = getKnownIds(userId, collectionKey) || new Set<string>();
        [...merge.mergedById.keys()].forEach((id) => known.add(id));
        knownIds.set(knownKey(userId, collectionKey), known);
      }
    } else if (RECORD_COLLECTIONS.has(collectionKey)) {
      outcome.ok = await saveStoreCollection(userId, collectionKey, items, undefined);
      if (outcome.ok) {
        const known = getKnownIds(userId, collectionKey) || new Set<string>();
        itemIds(items).forEach((id) => known.add(id));
        knownIds.set(knownKey(userId, collectionKey), known);
        rememberBase(userId, collectionKey, items);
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
  const prepared = await prepareOriginSave(userId, collectionKey, items, 'records');
  let outcome: CloudSaveOutcome = isOfflineNow()
    ? { ok: false, collectionKey }
    : await saveRecordsOutcome(userId, collectionKey, prepared.items, prepared);
  outcome = await queueIfRetryable(userId, outcome, {
    kind: 'records',
    collectionKey,
    items: prepared.items,
    base: prepared.base,
    tombstones: prepared.tombstones,
  });
  reportSaveOutcome(outcome);
  return outcome.ok;
}

async function saveCollectionOutcome(
  userId: string,
  collectionKey: string,
  data: Record<string, any>,
  prepared?: PreparedSave,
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
    } else if (SINGLETON_COLLECTIONS.has(collectionKey)) {
      let toSave = data;
      if (collectionKey === 'payroll') {
        // Union payments/adjustments by id so a stale payroll
        // snapshot cannot erase another device's payment (H5).
        try {
          const cloud = await fetchStoreCollection(userId, 'payroll');
          if (cloud.singleton) toSave = mergePayrollSingleton(data, cloud.singleton);
        } catch (err) {
          if (!isMissingTableError(err)) throw err;
        }
      }
      outcome.ok = await saveStoreSingleton(userId, collectionKey, toSave);
      if (outcome.ok && collectionKey === 'onlineSettings') {
        // Also mirror into store_settings so settings load sees it.
        // A failed mirror is a failed save, not a silent success.
        const settings = data.settings || data;
        const mirrored = await updateSupabaseStoreSettings(userId, {
          onlineBusiness: settings,
        }).catch(() => false);
        if (!mirrored) outcome.ok = false;
      }
    } else if (Array.isArray(data.items)) {
      const items = prepared?.items || data.items;
      if (isMergeCollection(collectionKey) || !RECORD_COLLECTIONS.has(collectionKey)) {
        // Mapped tables, record collections, and unknown
        // collections persisted generically in store_records.
        const { ok, merge, cloudItems } = await mergeAndWriteRecords(
          userId,
          collectionKey,
          items,
          prepared
        );
        outcome.ok = ok;

        // Deletions: from origin preparation, or (legacy queued
        // payloads) delete-diff against the carried knownIds.
        let deletedIds = prepared?.deletedIds || [];
        let deletedAtMs = prepared?.deletedAt ? Date.parse(prepared.deletedAt) : 0;
        if (!prepared && knownIdsOverride && knownIdsOverride.size) {
          const keep = new Set(itemIds(items));
          deletedIds = [...knownIdsOverride].filter((id) => !keep.has(id));
          deletedAtMs = 0; // legacy: unconditional, as before
        }
        const plan = planDeletions(deletedIds, deletedAtMs, cloudItems);
        if (plan.deleteIds.length) {
          const mapped = MAPPED_TABLES[collectionKey];
          const deletedOk = mapped
            ? await deleteSupabaseRows(mapped.table, userId, plan.deleteIds)
            : await deleteStoreRecords(userId, collectionKey, plan.deleteIds);
          if (!deletedOk) outcome.ok = false;
          // Tombstones make the deletion stick against stale
          // snapshots / queued creates (H5/H6). Best-effort in
          // the cloud (team roles may be refused); the local
          // copy is always kept.
          const deletedAtIso =
            prepared?.deletedAt || new Date().toISOString();
          const tombstones: Tombstone[] = plan.deleteIds.map((recordId) => ({
            collection: collectionKey,
            recordId,
            deletedAt: deletedAtIso,
          }));
          await offlineDb.putTombstones(userId, tombstones).catch(() => {});
          await saveCloudTombstones(userId, tombstones).catch((err) => {
            console.warn('[CloudSync] Could not persist cloud tombstones:', err);
          });
        }
        if (MAPPED_TABLES[collectionKey]) {
          const metaOk = await touchStoreCollectionMeta(
            userId,
            collectionKey,
            merge.mergedById.size
          );
          // For an empty collection the __meta row is the only
          // proof the cloud copy is authoritative; if it failed,
          // do not claim the save succeeded.
          if (!metaOk && items.length === 0) outcome.ok = false;
        }
        if (outcome.ok) {
          rememberIds(userId, collectionKey, [...merge.mergedById.keys()]);
          updateBase(userId, collectionKey, merge.mergedById, plan.deleteIds);
        }
      } else {
        // auditLogs: direct path, delete-diff only against ids
        // known on this device.
        outcome.ok = await saveStoreCollection(
          userId,
          collectionKey,
          items,
          knownIdsOverride || getKnownIds(userId, collectionKey)
        );
        if (outcome.ok) {
          rememberIds(userId, collectionKey, itemIds(items));
          rememberBase(userId, collectionKey, items);
        }
      }
    } else {
      // Unknown object-shaped collection: persist as singleton.
      outcome.ok = await saveStoreSingleton(userId, collectionKey, data);
    }
  } catch (err) {
    outcome.ok = false;
    outcome.permissionDenied = isPermissionDeniedError(err);
    outcome.migrationPending = isMissingTableError(err);
    console.warn(`[CloudSync] Notice saving ${collectionKey}:`, err);
  }

  try {
    if (Array.isArray(data.items)) {
      offlineDb.setCollection(userId, collectionKey, prepared?.items || data.items).catch(() => {});
    }
  } catch (e) {}

  return outcome;
}

/**
 * Queue a failed/offline collection save for auto-sync on
 * reconnect. Permission/migration refusals are NOT queued (they
 * can never succeed by retrying; data stays local as before).
 * The payload base is refreshed from current base state so
 * records that already landed during the failed attempt do
 * not get their guard-field delta applied twice on replay.
 */
async function queueIfRetryable(
  userId: string,
  outcome: CloudSaveOutcome,
  payload: {
    kind: 'collection' | 'records';
    collectionKey: string;
    data?: Record<string, any>;
    items?: any[];
    base?: PayloadBase;
    deletedIds?: string[];
    deletedAt?: string;
    tombstones?: Tombstone[];
  }
): Promise<CloudSaveOutcome> {
  if (outcome.ok || outcome.permissionDenied || outcome.migrationPending) {
    return outcome;
  }
  try {
    const payloadItems = payload.items || payload.data?.items || [];
    const currentBase = serializeBase(
      getBase(userId, payload.collectionKey),
      itemIds(payloadItems)
    );
    await syncQueueService.enqueueCollectionSave(userId, {
      ...payload,
      base: { ...(payload.base || {}), ...currentBase },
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
  const prepared = Array.isArray(data.items)
    ? await prepareOriginSave(userId, collectionKey, data.items, 'collection')
    : undefined;
  const dataForSave = prepared ? { ...data, items: prepared.items } : data;
  // Offline: don't burn time on doomed per-row fetches; queue now.
  let outcome: CloudSaveOutcome = isOfflineNow()
    ? { ok: false, collectionKey }
    : await saveCollectionOutcome(userId, collectionKey, dataForSave, prepared);
  if (isOfflineNow() && Array.isArray(dataForSave.items)) {
    offlineDb.setCollection(userId, collectionKey, dataForSave.items).catch(() => {});
  }
  outcome = await queueIfRetryable(userId, outcome, {
    kind: 'collection',
    collectionKey,
    data: dataForSave,
    base: prepared?.base,
    deletedIds: prepared?.deletedIds,
    deletedAt: prepared?.deletedAt,
    tombstones: prepared?.tombstones,
  });
  reportSaveOutcome(outcome);
  return outcome.ok;
}

/**
 * Replay a queued COLLECTION_SAVE op (called by syncQueueService
 * only). Bypasses queueing and origin preparation — stamps,
 * deletions and base come from the payload, exactly as they
 * were at edit time. Returns the raw outcome so the queue can
 * drop permission/migration refusals and retry the rest.
 */
export async function saveCollectionForQueue(
  userId: string,
  payload: {
    kind: 'collection' | 'records';
    collectionKey: string;
    data?: Record<string, any>;
    items?: any[];
    knownIds?: string[];
    base?: PayloadBase;
    deletedIds?: string[];
    deletedAt?: string;
    tombstones?: Tombstone[];
  }
): Promise<CloudSaveOutcome> {
  const payloadItems = payload.items || payload.data?.items || [];
  // Refresh the base from current device state: earlier queued
  // ops in this flush may already have landed and moved the
  // base, and measuring this op's guard delta from its stale
  // payload base would apply their movement twice. This also
  // supplies a base for ops that never carried one (e.g.
  // CREATE_SALE customer records routed through here).
  const currentBase = serializeBase(getBase(userId, payload.collectionKey), itemIds(payloadItems));
  const prepared: PreparedSave | undefined =
    payload.base || payload.deletedIds || payload.tombstones || Object.keys(currentBase).length
      ? {
          items: payloadItems,
          base: refreshPayloadBase(payload.base, currentBase),
          deletedIds: payload.deletedIds || [],
          deletedAt: payload.deletedAt,
          tombstones: payload.tombstones || [],
        }
      : undefined;
  if (payload.kind === 'records') {
    return saveRecordsOutcome(userId, payload.collectionKey, payload.items || [], prepared);
  }
  const known = payload.knownIds?.length
    ? new Set(payload.knownIds.map(String))
    : undefined;
  return saveCollectionOutcome(
    userId,
    payload.collectionKey,
    payload.data || {},
    prepared,
    known
  );
}

export async function saveUserCloudCollectionsBatch(
  userId: string,
  collections: Record<string, Record<string, any>>
): Promise<boolean> {
  if (!userId || !userId.trim()) return false;
  const outcomes: CloudSaveOutcome[] = [];
  for (const [collectionKey, data] of Object.entries(collections)) {
    const prepared = Array.isArray(data.items)
      ? await prepareOriginSave(userId, collectionKey, data.items, 'collection')
      : undefined;
    const dataForSave = prepared ? { ...data, items: prepared.items } : data;
    let outcome: CloudSaveOutcome = isOfflineNow()
      ? { ok: false, collectionKey }
      : await saveCollectionOutcome(userId, collectionKey, dataForSave, prepared);
    if (isOfflineNow() && Array.isArray(dataForSave.items)) {
      offlineDb.setCollection(userId, collectionKey, dataForSave.items).catch(() => {});
    }
    outcome = await queueIfRetryable(userId, outcome, {
      kind: 'collection',
      collectionKey,
      data: dataForSave,
      base: prepared?.base,
      deletedIds: prepared?.deletedIds,
      deletedAt: prepared?.deletedAt,
      tombstones: prepared?.tombstones,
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

  // Tombstones per owner (store + personal ledger), fetched
  // once per load. Failure degrades to local tombstones only;
  // it must never break the load itself.
  const tombstoneCache = new Map<string, Promise<Tombstone[]>>();
  const tombstonesFor = (ownerId: string): Promise<Tombstone[]> => {
    let cached = tombstoneCache.get(ownerId);
    if (!cached) {
      cached = fetchMergedTombstones(ownerId).catch(async () =>
        offlineDb.getTombstones(ownerId).catch(() => [] as Tombstone[])
      );
      tombstoneCache.set(ownerId, cached);
    }
    return cached;
  };
  const filterTombstoned = async (
    ownerId: string,
    collectionKey: string,
    items: any[]
  ): Promise<any[]> => {
    const tombstones = await tombstonesFor(ownerId);
    if (!tombstones.length) return items;
    return items.filter(
      (item) =>
        !item ||
        item.id === undefined ||
        item.id === null ||
        !isTombstoned(tombstones, collectionKey, String(item.id), recordTs(item))
    );
  };

  const loadMapped = async (
    collectionKey: string,
    getter: (uid: string) => Promise<any[]>,
    emit: (items: any[], fromCloud: boolean) => void
  ): Promise<boolean> => {
    // Seed base/knownIds from cache first: if the cloud load
    // fails (offline reload), deletions made afterwards are
    // still recognised and tombstoned (H6).
    await seedFromCache(userId, collectionKey);
    try {
      const rawItems = await getter(userId);
      const items = await filterTombstoned(userId, collectionKey, rawItems);
      if (cancelled) return true;
      let authoritative = items.length > 0;
      if (!authoritative) {
        try {
          authoritative = await hasStoreCollectionMeta(userId, collectionKey);
        } catch {
          authoritative = false; // pre-migration: allow one-time local migration
        }
      }
      if (authoritative) {
        rememberIds(userId, collectionKey, itemIds(items));
        rememberBase(userId, collectionKey, items);
      }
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
    await seedFromCache(ownerId, collectionKey);
    try {
      const result = await fetchStoreCollection(ownerId, collectionKey);
      if (cancelled) return true;
      const items = await filterTombstoned(ownerId, collectionKey, result.items);
      if (result.authoritative) {
        rememberIds(ownerId, collectionKey, itemIds(items));
        rememberBase(ownerId, collectionKey, items);
      }
      offlineDb.setCollection(ownerId, collectionKey, items).catch(() => {});
      emit(items, result.authoritative);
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
