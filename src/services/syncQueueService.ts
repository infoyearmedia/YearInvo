/**
 * Offline Synchronization Queue & Sync Status Service for YearInvo
 *
 * Manages:
 * - Online/Offline lifecycle detection & automatic reconnect triggers
 * - Strict FIFO sync queue processing against Supabase PostgreSQL:
 *   the first retryable failure blocks every later op in that
 *   scope, so a void/delete queued behind its create can never
 *   land first and then be undone by the create's retry (H6)
 * - No dedupe across record ids: queued record batches (e.g.
 *   two offline purchases) each replay in order (H4); whole-
 *   collection snapshots coalesce by union (see syncMerge)
 * - Void tombstones stop a CREATE_SALE / CREATE_PURCHASE retry
 *   from recreating a voided record (H6)
 * - Safe offline authorization grace period validation
 * - Real-time sync status broadcasting to UI components
 *
 * HISTORY / WHY THIS IS SUPABASE-ONLY:
 * The queue previously flushed every operation to Firestore
 * (users/{uid}/businessData/*). That Firestore project is gone, so every
 * flush failed forever: failed ops stayed in the IndexedDB queue, the
 * error flag stuck, and the UI showed "Sync issue — Retrying..." on every
 * account even though data saved fine. The queue now flushes to Supabase
 * via the per-row upserts in supabaseDbService, and the indicator state
 * is driven only by real Supabase outcomes (reported here by
 * cloudSyncService after each save / initial load). No Firestore code
 * remains in this file.
 *
 * Collections without a dedicated table (adjustments,
 * dueCollections, investments, withdrawals, payroll, online
 * products/customers, personal ledger...) persist in
 * public.store_records; settings in users.store_settings.
 * CREATE_SALE / CREATE_PURCHASE adjust stock through the
 * idempotent adjust_product_stock_once RPC keyed by the stable
 * queue op id (reaudit slice A), so a retried op can never
 * apply the same stock delta twice; checkout sync stays
 * record-level, never whole-array overwrite.
 */

import { offlineDb, SyncQueueItem } from './offlineDb';
import {
  saveSupabaseProduct,
  saveSupabaseSale,
  saveSupabasePurchase,
  adjustSupabaseProductStock,
  saveStoreSingleton,
  updateSupabaseStoreSettings,
  deleteStoreRecords,
  fetchCloudTombstones,
  saveCloudTombstones,
  fetchMappedRecordTs,
  isMissingTableError,
  isPermissionDeniedError,
} from './supabaseDbService';
import {
  PayloadBase,
  Tombstone,
  isTombstoned,
  mergeTombstones,
  recordTs,
  runStrictFifo,
  stampIfMissing,
} from './syncMerge';

export type SyncStatus = 'online' | 'offline' | 'syncing' | 'synced' | 'error';

export interface SyncState {
  status: SyncStatus;
  isOnline: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  errorMessage: string | null;
}

type ProcessOutcome = { status: 'synced' | 'dropped'; error?: string };

export interface SyncOperationResult {
  opId: string;
  operationType: string;
  ok: boolean;
  payload: any;
  error?: string;
}

// 14-day maximum offline grace period for authenticated cached subscriptions
export const MAX_OFFLINE_GRACE_PERIOD_MS = 14 * 24 * 60 * 60 * 1000;

/** Monotonic FIFO sort key: ISO timestamp + per-session
 *  sequence, so ops enqueued within the same millisecond
 *  still replay in enqueue order (H6). */
let sortKeyCounter = 0;
const nextSortKey = (iso: string): string =>
  `${iso}#${String(sortKeyCounter++).padStart(8, '0')}`;

const newOpId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `op_${crypto.randomUUID()}`
    : `op_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

/** Outcome of the most recent real Supabase operation. 'unknown' until the
 *  first save / load reports in (the initial Supabase load at login reports
 *  immediately, so this is only the pre-login state). */
type CloudStatus = 'unknown' | 'ok' | 'error';

class SyncQueueService {
  private isOnline: boolean = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private isSyncing: boolean = false;
  private syncPromise: Promise<boolean> | null = null;
  private currentUserId: string | null = null;
  /** Extra scopes whose queues also flush (personal ledger of a
   *  team member is keyed by their own id, not the store id). */
  private extraUserIds: Set<string> = new Set();
  private listeners: Set<(state: SyncState) => void> = new Set();
  private pendingCount: number = 0;
  private failedCount: number = 0;
  private resultListeners: Set<(result: SyncOperationResult) => void> = new Set();
  private lastSyncedAt: string | null = null;
  private errorMessage: string | null = null;
  private cloudStatus: CloudStatus = 'unknown';
  private syncTimer: any = null;
  private lastNotifiedKey: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        console.log('[SyncQueue] Network connection restored: ONLINE');
        this.isOnline = true;
        this.notifyState();
        this.triggerSync();
      });

      window.addEventListener('offline', () => {
        console.log('[SyncQueue] Network connection lost: OFFLINE');
        this.isOnline = false;
        this.notifyState();
      });

      // Periodic retry every 30 seconds when online
      this.syncTimer = setInterval(() => {
        if (this.isOnline && !this.isSyncing && this.currentUserId) {
          this.triggerSync();
        }
      }, 30000);
    }
  }

  public setUserId(userId: string | null) {
    this.currentUserId = userId;
    this.extraUserIds.clear();
    if (userId) {
      this.refreshPendingCount();
    } else {
      this.pendingCount = 0;
      this.notifyState();
    }
  }

  public addUserId(userId: string | null) {
    if (userId && userId !== this.currentUserId) {
      this.extraUserIds.add(userId);
      this.refreshPendingCount();
    }
  }

  private allUserIds(): string[] {
    return [
      ...(this.currentUserId ? [this.currentUserId] : []),
      ...this.extraUserIds,
    ];
  }

  public subscribe(listener: (state: SyncState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getState(): SyncState {
    let computedStatus: SyncStatus = 'online';
    if (!this.isOnline) {
      computedStatus = 'offline';
    } else if (this.isSyncing) {
      computedStatus = 'syncing';
    } else if (this.cloudStatus === 'error') {
      // Only a real Supabase failure reaches this state — never the old
      // dead Firestore queue.
      computedStatus = 'error';
    } else if (this.pendingCount === 0) {
      computedStatus = 'synced';
    }

    return {
      status: computedStatus,
      isOnline: this.isOnline,
      pendingCount: this.pendingCount,
      failedCount: this.failedCount,
      lastSyncedAt: this.lastSyncedAt,
      errorMessage: this.errorMessage,
    };
  }

  /**
   * Report the outcome of a real Supabase operation (save or initial load).
   * Called by cloudSyncService.saveUserCloudCollection /
   * subscribeToUserBusinessData. This is the ONLY thing that sets or clears
   * the error state shown by SyncStatusIndicator.
   */
  public reportCloudResult(ok: boolean, errorMessage?: string): void {
    if (ok) {
      this.cloudStatus = 'ok';
      this.errorMessage = null;
      this.lastSyncedAt = new Date().toISOString();
    } else {
      this.cloudStatus = 'error';
      this.errorMessage =
        errorMessage || 'Could not reach the cloud database. Will retry automatically.';
    }
    this.notifyState();
  }

  /**
   * Subscribe to per-operation outcomes (checkout uses this to
   * flip a sale PENDING_SYNC -> SYNCED/FAILED, audit 21).
   */
  public onResult(listener: (result: SyncOperationResult) => void): () => void {
    this.resultListeners.add(listener);
    return () => {
      this.resultListeners.delete(listener);
    };
  }

  private emitResult(result: SyncOperationResult) {
    this.resultListeners.forEach((fn) => {
      try {
        fn(result);
      } catch (e) {}
    });
  }

  private notifyState() {
    const state = this.getState();
    // Saves report in very frequently (every cloud write); skip notifying
    // when nothing the UI shows actually changed.
    const key = [
      state.status,
      state.isOnline,
      state.pendingCount,
      state.failedCount,
      state.lastSyncedAt,
      state.errorMessage,
    ].join('|');
    if (key === this.lastNotifiedKey) return;
    this.lastNotifiedKey = key;
    this.listeners.forEach((fn) => {
      try {
        fn(state);
      } catch (e) {}
    });
  }

  public async refreshPendingCount(): Promise<number> {
    if (!this.currentUserId) {
      this.pendingCount = 0;
      this.notifyState();
      return 0;
    }

    try {
      const lists = await Promise.all(
        this.allUserIds().map((id) => offlineDb.getPendingOperations(id))
      );
      const items = lists.flat();
      this.pendingCount = items.length;
      this.failedCount = items.filter((i: any) => i.syncStatus === 'FAILED').length;
      this.notifyState();
      return this.pendingCount;
    } catch (e) {
      return 0;
    }
  }

  /**
   * Enqueue a local business operation
   */
  public async enqueue(
    operationType: SyncQueueItem['operationType'],
    payload: any
  ): Promise<string> {
    // The opId is the stock-idempotency key (adjust_product_stock_once
    // applies a delta at most once per op), so it must be unique and
    // stable: generated once here, persisted with the queued item,
    // and reused verbatim on every retry.
    const opId = newOpId();
    if (!this.currentUserId) {
      // Never queue under a shared placeholder account: that was
      // a cross-account contamination path (audit 6).
      throw new Error('Cannot queue a sync operation without a signed-in store.');
    }
    const userId = this.currentUserId;

    const nowIso = new Date().toISOString();
    const item: SyncQueueItem = {
      opId,
      userId,
      operationType,
      localTimestamp: nowIso,
      sortKey: nextSortKey(nowIso),
      payload,
      syncStatus: 'PENDING_SYNC',
      retryCount: 0,
      error: null,
    };

    console.log(`[SyncQueue] Enqueueing operation: ${operationType} (id=${opId})`);
    await offlineDb.enqueueOperation(item);
    await this.refreshPendingCount();

    // If online, immediately attempt background sync
    if (this.isOnline && !this.isSyncing && this.currentUserId) {
      this.triggerSync().catch(() => {});
    }

    return opId;
  }

  /**
   * Queue a whole-collection (or record-batch) save that could
   * not reach Supabase (offline / network failure), auto-flushed
   * on reconnect like every other op. Record batches are never
   * deduped across ids (H4: two offline purchases both sync);
   * whole-collection snapshots coalesce by unioning records,
   * knownIds, deletions and tombstones (see syncMerge). This is
   * what makes product/customer/expense/due/settings edits made
   * offline survive a reload and sync later, not just POS sales.
   */
  public async enqueueCollectionSave(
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
  ): Promise<void> {
    if (!userId) return;
    const nowIso = new Date().toISOString();
    await offlineDb.replaceCollectionOperation({
      opId: newOpId(),
      userId,
      operationType: 'COLLECTION_SAVE',
      localTimestamp: nowIso,
      sortKey: nextSortKey(nowIso),
      payload,
      syncStatus: 'PENDING_SYNC',
      retryCount: 0,
      error: null,
    });
    await this.refreshPendingCount();
    if (this.isOnline && !this.isSyncing) {
      this.triggerSync().catch(() => {});
    }
  }

  /**
   * Process all queued operations against Supabase
   */
  public async triggerSync(): Promise<boolean> {
    // Callers that must not read cloud state until queued offline
    // edits have flushed (AppContext initial load) await this;
    // joining the in-flight pass instead of returning early is
    // what makes that ordering guarantee real.
    if (this.isSyncing && this.syncPromise) return this.syncPromise;
    const run = this.runSync();
    this.syncPromise = run;
    try {
      const ok = await run;
      // Ops enqueued while this flush was running were not in
      // its snapshot; drain them now instead of waiting for
      // the periodic retry. A failed flush does not re-drain:
      // strict FIFO keeps later ops blocked behind the failure.
      if (ok && this.isOnline && this.currentUserId) {
        const remaining = await offlineDb
          .getPendingOperations(this.currentUserId)
          .catch(() => []);
        if (remaining.length) {
          setTimeout(() => this.triggerSync().catch(() => {}), 0);
        }
      }
      return ok;
    } finally {
      if (this.syncPromise === run) this.syncPromise = null;
    }
  }

  /**
   * Flush one scope's queue strictly FIFO (H6): the first
   * retryable failure blocks every later op — they are not
   * attempted at all this pass — so dependent ops (void after
   * create, due collection after sale, purchase after product)
   * can never land out of order and then be undone by a retry
   * of the earlier op. Permanently-refused ops (permission /
   * missing table / unknown type / tombstoned create) are
   * dropped from the queue and do not block the rest: retrying
   * them could never succeed, and their data stays local.
   * Returns true when an op failed retryably.
   */
  private async flushScope(userId: string): Promise<boolean> {
    const pendingOps = await offlineDb.getPendingOperations(userId);
    if (!pendingOps.length) return false;
    const result = await runStrictFifo(pendingOps, async (op) => {
      await offlineDb.updateOperationStatus(op.opId, 'SYNCING');
      try {
        const outcome = await this.processSingleOperation(userId, op);
        await offlineDb.removeOperation(op.opId);
        if (outcome.status === 'dropped') {
          console.warn(
            `[SyncQueue] Operation ${op.opId} (${op.operationType}) dropped (not synced): ${outcome.error || ''}`
          );
          this.emitResult({
            opId: op.opId,
            operationType: op.operationType,
            ok: false,
            payload: op.payload,
            error:
              outcome.error ||
              'Not permitted for this account role, or cloud table missing; kept locally.',
          });
          return 'dropped' as const;
        }
        console.log(`[SyncQueue] Operation ${op.opId} (${op.operationType}) synced successfully.`);
        this.emitResult({
          opId: op.opId,
          operationType: op.operationType,
          ok: true,
          payload: op.payload,
        });
        return 'synced' as const;
      } catch (err: any) {
        if (isPermissionDeniedError(err) || isMissingTableError(err)) {
          // Role refusal / pre-migration table on a record-level
          // op: retrying can never succeed, so drop it instead
          // of poisoning the queue for everything behind it.
          await offlineDb.removeOperation(op.opId);
          console.warn(
            `[SyncQueue] Operation ${op.opId} (${op.operationType}) dropped: ${err?.message || err}`
          );
          this.emitResult({
            opId: op.opId,
            operationType: op.operationType,
            ok: false,
            payload: op.payload,
            error: err?.message || 'Permission denied',
          });
          return 'dropped' as const;
        }
        console.warn(`[SyncQueue] Operation ${op.opId} failed; later ops blocked (strict FIFO):`, err);
        const errMsg = err?.message || 'Sync failed';
        await offlineDb.updateOperationStatus(op.opId, 'FAILED', errMsg);
        this.emitResult({
          opId: op.opId,
          operationType: op.operationType,
          ok: false,
          payload: op.payload,
          error: errMsg,
        });
        throw err;
      }
    });
    if (result.failedOp && result.blocked.length) {
      console.warn(
        `[SyncQueue] ${result.blocked.length} op(s) blocked behind failed ${result.failedOp.opId} (${result.failedOp.operationType}); will retry in order.`
      );
    }
    return Boolean(result.failedOp);
  }

  private async runSync(): Promise<boolean> {
    if (this.isSyncing) return false;
    if (!this.currentUserId) return false;
    if (!this.isOnline) {
      this.notifyState();
      return false;
    }

    const userId = this.currentUserId;
    this.isSyncing = true;
    this.errorMessage = null;
    this.notifyState();

    let anyFailed = false;
    let hadOps = false;
    try {
      // Personal-ledger scope (team member) flushes in the same
      // pass, strictly FIFO within its own scope.
      for (const extraId of this.extraUserIds) {
        if ((await offlineDb.getPendingOperations(extraId)).length) hadOps = true;
        if (await this.flushScope(extraId)) anyFailed = true;
      }
      const pendingCount = (await offlineDb.getPendingOperations(userId)).length;
      if (pendingCount > 0) {
        hadOps = true;
        console.log(`[SyncQueue] Starting sync for ${pendingCount} pending operations...`);
      }
      if (await this.flushScope(userId)) anyFailed = true;
    } finally {
      this.isSyncing = false;
      this.lastSyncedAt = new Date().toISOString();
      await this.refreshPendingCount();
    }

    if (anyFailed) {
      // Real Supabase failure only — this is what shows the error banner.
      this.cloudStatus = 'error';
      this.errorMessage = 'Some changes could not be synced. Will retry automatically.';
    } else if (hadOps || this.cloudStatus !== 'error') {
      // Queue drained successfully, or there was nothing to do
      // and no prior error. A previous real Supabase error from
      // a direct save/load with an empty queue stays visible
      // until a save/load succeeds (original behaviour).
      this.cloudStatus = 'ok';
      this.errorMessage = null;
    }

    this.notifyState();
    return !anyFailed;
  }

  /** Normalize a payload that may be a single object, an array, or undefined. */
  private toArray<T>(value: any): T[] {
    if (Array.isArray(value)) return value as T[];
    if (value === undefined || value === null) return [];
    return [value as T];
  }

  /** Upsert every row; throws on the first failed write so the op stays queued. */
  private async saveAll<T>(
    userId: string,
    items: T[] | undefined,
    saver: (userId: string, item: T) => Promise<boolean>,
    label: string
  ): Promise<void> {
    if (!items || items.length === 0) return;
    for (const item of items) {
      const ok = await saver(userId, item);
      if (!ok) throw new Error(`Supabase write failed (${label})`);
    }
  }

  /**
   * Push a single queued operation to Supabase with idempotent row upserts.
   * Throws when a Supabase write fails so the op stays FAILED and retries.
   *
   * This matters for CREATE_SALE: checkoutPOS (used by both POS and Quick
   * Sale) never calls saveUserCloudCollection — the queue is its ONLY cloud
   * path. Before this fix its sale/product/customer rows went to the dead
   * Firestore queue and never reached Supabase at all.
   */
  /**
   * Apply a sale/purchase stock delta exactly once per queued op.
   * Line items are aggregated per product first (the guard table
   * keys on store+op+product), then each product goes through
   * adjust_product_stock_once with the STABLE op id: if the op
   * partially synced and retries, already-applied products are
   * no-ops instead of double-decrementing (reaudit slice A).
   * Only when the RPC does not exist yet (migration b pending)
   * do we fall back to upserting the changed product rows with
   * their absolute new stock, which is itself retry-idempotent.
   */
  private async applyStockOnce(
    userId: string,
    op: SyncQueueItem,
    items: any[],
    sign: 1 | -1
  ): Promise<void> {
    const deltaByProduct = new Map<string, number>();
    for (const item of items || []) {
      const qty = Math.abs(Number(item?.quantity) || 0);
      if (!item?.productId || !qty || !Number.isFinite(qty)) continue;
      const id = String(item.productId);
      deltaByProduct.set(id, (deltaByProduct.get(id) || 0) + sign * qty);
    }
    let rpcMissing = false;
    for (const [productId, delta] of deltaByProduct) {
      if (!delta) continue;
      const next = await adjustSupabaseProductStock(userId, productId, delta, op.opId);
      if (next === null) {
        rpcMissing = true;
        break;
      }
    }
    if (rpcMissing) {
      const products = this.toArray(op.payload?.products);
      if (deltaByProduct.size && !products.length) {
        // No absolute-stock payload to fall back to: stay queued
        // (retryable) rather than silently losing the stock change.
        throw new Error('Stock RPC unavailable and no product payload to fall back to');
      }
      await this.saveAll(
        userId,
        products.map((prod: any) => stampIfMissing(prod, op.localTimestamp)),
        saveSupabaseProduct,
        'products'
      );
    }
  }

  /**
   * Local + cloud tombstones for a scope. Missing cloud table
   * (pre-migration) degrades to local-only; other errors throw
   * so the op retries (strict FIFO) instead of risking a
   * resurrection on a flaky read.
   */
  private async tombstonesFor(userId: string): Promise<Tombstone[]> {
    const local = await offlineDb.getTombstones(userId).catch(() => [] as Tombstone[]);
    try {
      const cloud = await fetchCloudTombstones(userId);
      return mergeTombstones([local, cloud]);
    } catch (err) {
      if (isMissingTableError(err)) return local;
      throw err;
    }
  }

  /**
   * Replay a record batch through cloudSyncService's per-record
   * merge (H5) instead of blind absolute upserts. Records are
   * stamped with the op's origin time when they carry no
   * timestamp, so a retry never looks newer than edits made
   * after the op was queued.
   */
  private async saveRecordsViaMerge(
    userId: string,
    op: SyncQueueItem,
    collectionKey: string,
    items: any[]
  ): Promise<ProcessOutcome> {
    if (!items.length) return { status: 'synced' };
    const stamped = items.map((item) =>
      item && typeof item === 'object' ? stampIfMissing(item, op.localTimestamp) : item
    );
    const { saveCollectionForQueue } = await import('./cloudSyncService');
    const outcome = await saveCollectionForQueue(userId, {
      kind: 'records',
      collectionKey,
      items: stamped,
    });
    if (outcome.permissionDenied || outcome.migrationPending) {
      return {
        status: 'dropped',
        error: outcome.permissionDenied
          ? 'Not permitted for this account role; kept locally.'
          : 'Cloud table missing (migration pending); kept locally.',
      };
    }
    if (!outcome.ok) throw new Error(`Supabase write failed (${collectionKey})`);
    return { status: 'synced' };
  }

  /**
   * CREATE_SALE / CREATE_PURCHASE guard (H6): if the record was
   * voided/deleted after this op was queued, its tombstone
   * blocks recreation entirely — no sale row, no stock delta,
   * no customer/supplier due re-added. The void's own
   * whole-collection save already restored stock/due.
   */
  private async isCreateTombstoned(
    userId: string,
    op: SyncQueueItem,
    collection: string,
    record: any
  ): Promise<boolean> {
    const tombstones = await this.tombstonesFor(userId);
    const ts = recordTs(record) || Date.parse(op.localTimestamp) || 0;
    return isTombstoned(tombstones, collection, String(record.id), ts);
  }

  /**
   * Push a single queued operation to Supabase. Throws when a
   * Supabase write fails retryably so strict FIFO blocks later
   * ops and this op retries in place; returns 'dropped' for
   * permanently-refused ops (see flushScope).
   */
  private async processSingleOperation(
    userId: string,
    op: SyncQueueItem
  ): Promise<ProcessOutcome> {
    switch (op.operationType) {
      case 'CREATE_SALE': {
        const rawSale = op.payload?.sale;
        if (!rawSale) throw new Error('CREATE_SALE payload has no sale');
        if (await this.isCreateTombstoned(userId, op, 'sales', rawSale)) {
          return {
            status: 'dropped',
            error: 'Sale was voided/deleted after checkout; not recreated.',
          };
        }
        // Stamp the stable queue op id onto the sale row too, so
        // the cloud record can be traced back to this operation.
        // updatedAt is the op origin time, not retry time.
        const sale = stampIfMissing(
          rawSale.opId ? rawSale : { ...rawSale, opId: op.opId },
          op.localTimestamp
        );
        // If the cloud copy is newer than this op (e.g. due was
        // collected against it after a partial sync), do not
        // overwrite it with the checkout-time snapshot. The
        // stock delta below is still once-guarded by op id.
        const cloudTs = await fetchMappedRecordTs('sales', userId, String(sale.id));
        if (cloudTs === null || cloudTs <= Date.parse(op.localTimestamp)) {
          if (!(await saveSupabaseSale(userId, sale))) {
            throw new Error('Supabase write failed (sale)');
          }
        }
        await this.applyStockOnce(userId, op, sale.items || [], -1);
        return this.saveRecordsViaMerge(
          userId,
          op,
          'customers',
          this.toArray(op.payload?.customers)
        );
      }

      case 'CREATE_PURCHASE': {
        const rawPurchase = op.payload?.purchase;
        if (!rawPurchase) throw new Error('CREATE_PURCHASE payload has no purchase');
        if (await this.isCreateTombstoned(userId, op, 'purchases', rawPurchase)) {
          return {
            status: 'dropped',
            error: 'Purchase was voided/deleted after entry; not recreated.',
          };
        }
        const purchase = stampIfMissing(
          rawPurchase.opId ? rawPurchase : { ...rawPurchase, opId: op.opId },
          op.localTimestamp
        );
        const cloudTs = await fetchMappedRecordTs('purchases', userId, String(purchase.id));
        if (cloudTs === null || cloudTs <= Date.parse(op.localTimestamp)) {
          if (!(await saveSupabasePurchase(userId, purchase))) {
            throw new Error('Supabase write failed (purchase)');
          }
        }
        await this.applyStockOnce(userId, op, purchase.items || [], 1);
        return this.saveRecordsViaMerge(
          userId,
          op,
          'suppliers',
          this.toArray(op.payload?.suppliers)
        );
      }

      case 'BATCH_UPDATE_PRODUCTS':
      case 'UPDATE_PRODUCT':
        return this.saveRecordsViaMerge(
          userId,
          op,
          'products',
          this.toArray(op.payload?.products ?? op.payload)
        );

      case 'CREATE_EXPENSE': {
        const expense = op.payload?.expense;
        if (!expense) throw new Error('CREATE_EXPENSE payload has no expense');
        return this.saveRecordsViaMerge(userId, op, 'expenses', [expense]);
      }

      case 'CREATE_CUSTOMER':
      case 'UPDATE_CUSTOMER':
        return this.saveRecordsViaMerge(
          userId,
          op,
          'customers',
          this.toArray(op.payload?.customers ?? op.payload)
        );

      case 'CREATE_SUPPLIER':
      case 'UPDATE_SUPPLIER':
        return this.saveRecordsViaMerge(
          userId,
          op,
          'suppliers',
          this.toArray(op.payload?.suppliers ?? op.payload)
        );

      case 'CREATE_ONLINE_ORDER':
      case 'UPDATE_ONLINE_ORDER': {
        // Payload is a single order object (AppContext enqueues
        // newOrder / targetOrder); the old code also accepted
        // { orders: [] }.
        const orders = this.toArray(op.payload?.orders ?? op.payload?.order ?? op.payload);
        return this.saveRecordsViaMerge(userId, op, 'onlineOrders', orders);
      }

      case 'CREATE_ONLINE_CUSTOMER':
      case 'UPDATE_ONLINE_CUSTOMER':
      case 'CREATE_ONLINE_PRODUCT':
      case 'UPDATE_ONLINE_PRODUCT':
      case 'DELETE_ONLINE_PRODUCT':
      case 'STOCK_ADJUSTMENT':
      case 'DUE_COLLECTION':
      case 'CREATE_INVESTMENT':
      case 'CREATE_CAPITAL_WITHDRAWAL':
      case 'PAYROLL_PAYMENT':
      case 'SALARY_ADJUSTMENT':
      case 'UPDATE_SETTINGS':
      case 'UPDATE_ONLINE_SETTINGS': {
        return this.processStoreRecordOperation(userId, op);
      }

      case 'COLLECTION_SAVE': {
        // Dynamic import: cloudSyncService imports this service.
        const { saveCollectionForQueue } = await import('./cloudSyncService');
        const outcome = await saveCollectionForQueue(userId, op.payload);
        if (outcome.permissionDenied || outcome.migrationPending) {
          return {
            status: 'dropped',
            error: outcome.permissionDenied
              ? 'Not permitted for this account role; kept locally.'
              : 'Cloud table missing (migration pending); kept locally.',
          };
        }
        if (!outcome.ok) {
          throw new Error(`Supabase write failed (${op.payload?.collectionKey})`);
        }
        break;
      }

      default: {
        console.warn(`[SyncQueue] Unknown operation type: ${(op as any).operationType}`);
        return { status: 'dropped', error: 'Unknown operation type; kept locally.' };
      }
    }
    return { status: 'synced' };
  }

  /**
   * Persist ops for collections that live in store_records /
   * users.store_settings. Record payloads replay through the
   * per-record merge; payroll singletons through the payroll
   * union merge; deletions write tombstones. Pre-migration
   * (table missing) or role-restricted (permission denied,
   * e.g. a cashier's PAYROLL_PAYMENT) the op is 'dropped':
   * data stays in local storage instead of retrying forever.
   */
  private async processStoreRecordOperation(
    userId: string,
    op: SyncQueueItem
  ): Promise<ProcessOutcome> {
    const collectionByOp: Record<string, string> = {
      CREATE_ONLINE_CUSTOMER: 'onlineCustomers',
      UPDATE_ONLINE_CUSTOMER: 'onlineCustomers',
      CREATE_ONLINE_PRODUCT: 'onlineProducts',
      UPDATE_ONLINE_PRODUCT: 'onlineProducts',
      DELETE_ONLINE_PRODUCT: 'onlineProducts',
      STOCK_ADJUSTMENT: 'adjustments',
      DUE_COLLECTION: 'dueCollections',
      CREATE_INVESTMENT: 'investments',
      CREATE_CAPITAL_WITHDRAWAL: 'capitalWithdrawals',
      PAYROLL_PAYMENT: 'payroll',
      SALARY_ADJUSTMENT: 'payroll',
    };
    try {
      if (op.operationType === 'UPDATE_SETTINGS') {
        const settings = op.payload?.settings || op.payload;
        if (!(await updateSupabaseStoreSettings(userId, { settings }))) {
          throw new Error('Supabase write failed (settings)');
        }
        return { status: 'synced' };
      }
      if (op.operationType === 'UPDATE_ONLINE_SETTINGS') {
        const settings = op.payload?.settings || op.payload;
        const okSingleton = await saveStoreSingleton(userId, 'onlineSettings', settings);
        const okSettings = await updateSupabaseStoreSettings(userId, {
          onlineBusiness: settings,
        });
        if (!okSingleton && !okSettings) {
          throw new Error('Supabase write failed (onlineSettings)');
        }
        return { status: 'synced' };
      }
      const collection = op.payload?.collectionKey || collectionByOp[op.operationType];
      if (!collection) return { status: 'dropped', error: 'Unknown collection; kept locally.' };

      if (op.operationType === 'DELETE_ONLINE_PRODUCT') {
        const recordId = op.payload?.id ?? op.payload?.productId;
        if (recordId === undefined || recordId === null) {
          return { status: 'dropped', error: 'Delete payload has no id; kept locally.' };
        }
        const tombstone: Tombstone = {
          collection,
          recordId: String(recordId),
          deletedAt: op.localTimestamp,
        };
        await offlineDb.putTombstones(userId, [tombstone]).catch(() => {});
        if (!(await deleteStoreRecords(userId, collection, [String(recordId)]))) {
          throw new Error(`Supabase write failed (${collection})`);
        }
        await saveCloudTombstones(userId, [tombstone]).catch(() => {});
        return { status: 'synced' };
      }

      const items = Array.isArray(op.payload?.items)
        ? op.payload.items
        : op.payload && op.payload.id
        ? [op.payload]
        : null;
      if (items) {
        return this.saveRecordsViaMerge(userId, op, collection, items);
      }
      // Singleton payload (payroll, settings-like objects):
      // route through cloudSyncService so payroll gets its
      // payments/adjustments union merge.
      const { saveCollectionForQueue } = await import('./cloudSyncService');
      const outcome = await saveCollectionForQueue(userId, {
        kind: 'collection',
        collectionKey: collection,
        data: op.payload,
      });
      if (outcome.permissionDenied || outcome.migrationPending) {
        return {
          status: 'dropped',
          error: outcome.permissionDenied
            ? 'Not permitted for this account role; kept locally.'
            : 'Cloud table missing (migration pending); kept locally.',
        };
      }
      if (!outcome.ok) throw new Error(`Supabase write failed (${collection})`);
      return { status: 'synced' };
    } catch (err: any) {
      if (isMissingTableError(err) || isPermissionDeniedError(err)) {
        console.log(
          `[SyncQueue] Operation ${op.opId} (${op.operationType}): ${
            isMissingTableError(err)
              ? 'cloud table missing (migration pending)'
              : 'not permitted for this role'
          }; kept locally.`
        );
        return {
          status: 'dropped',
          error: isMissingTableError(err)
            ? 'Cloud table missing (migration pending); kept locally.'
            : 'Not permitted for this account role; kept locally.',
        };
      }
      throw err;
    }
  }

  /**
   * Validate if cached offline authorization is still valid
   */
  public isOfflineAuthorized(lastOnlineAuthTime?: string): boolean {
    if (!lastOnlineAuthTime) return true; // Graceful default
    const lastTime = new Date(lastOnlineAuthTime).getTime();
    if (isNaN(lastTime)) return true;
    const now = Date.now();
    return now - lastTime <= MAX_OFFLINE_GRACE_PERIOD_MS;
  }
}

export const syncQueueService = new SyncQueueService();
