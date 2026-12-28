/**
 * Offline Synchronization Queue & Sync Status Service for YearInvo
 *
 * Manages:
 * - Online/Offline lifecycle detection & automatic reconnect triggers
 * - Idempotent sync queue processing (FIFO) against Supabase PostgreSQL
 * - Deduplication of sales, stock adjustments, customers, and expenses
 *   (Supabase row upserts are idempotent by id)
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
  saveSupabaseCustomer,
  saveSupabaseSupplier,
  saveSupabaseExpense,
  saveSupabasePurchase,
  saveSupabaseOnlineOrder,
  adjustSupabaseProductStock,
  saveStoreCollection,
  saveStoreSingleton,
  updateSupabaseStoreSettings,
  isMissingTableError,
  isPermissionDeniedError,
} from './supabaseDbService';

export type SyncStatus = 'online' | 'offline' | 'syncing' | 'synced' | 'error';

export interface SyncState {
  status: SyncStatus;
  isOnline: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncedAt: string | null;
  errorMessage: string | null;
}

export interface SyncOperationResult {
  opId: string;
  operationType: string;
  ok: boolean;
  payload: any;
  error?: string;
}

// 14-day maximum offline grace period for authenticated cached subscriptions
export const MAX_OFFLINE_GRACE_PERIOD_MS = 14 * 24 * 60 * 60 * 1000;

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
    const opId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `op_${crypto.randomUUID()}`
        : `op_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    if (!this.currentUserId) {
      // Never queue under a shared placeholder account: that was
      // a cross-account contamination path (audit 6).
      throw new Error('Cannot queue a sync operation without a signed-in store.');
    }
    const userId = this.currentUserId;

    const item: SyncQueueItem = {
      opId,
      userId,
      operationType,
      localTimestamp: new Date().toISOString(),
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
   * Queue a whole-collection (or record-batch) save that could not
   * reach Supabase (offline / network failure). Deduped per
   * user+collection+kind in offlineDb, latest snapshot wins, and
   * auto-flushed on reconnect like every other op. This is what
   * makes product/customer/expense/due/settings edits made offline
   * survive a reload and sync later, not just POS sales.
   */
  public async enqueueCollectionSave(
    userId: string,
    payload: {
      kind: 'collection' | 'records';
      collectionKey: string;
      data?: Record<string, any>;
      items?: any[];
      knownIds?: string[];
    }
  ): Promise<void> {
    if (!userId) return;
    const opId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `op_${crypto.randomUUID()}`
        : `op_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    await offlineDb.replaceCollectionOperation({
      opId,
      userId,
      operationType: 'COLLECTION_SAVE',
      localTimestamp: new Date().toISOString(),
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
      return await run;
    } finally {
      if (this.syncPromise === run) this.syncPromise = null;
    }
  }

  private async runSync(): Promise<boolean> {
    if (this.isSyncing) return false;
    if (!this.currentUserId) return false;
    if (!this.isOnline) {
      this.notifyState();
      return false;
    }

    const userId = this.currentUserId;
    // Personal-ledger scope (team member) flushes in the same pass.
    for (const extraId of this.extraUserIds) {
      const extraOps = await offlineDb.getPendingOperations(extraId);
      for (const op of extraOps) {
        try {
          await offlineDb.updateOperationStatus(op.opId, 'SYNCING');
          const outcome = await this.processSingleOperation(extraId, op);
          await offlineDb.removeOperation(op.opId);
          this.emitResult({
            opId: op.opId,
            operationType: op.operationType,
            ok: outcome !== 'dropped',
            payload: op.payload,
          });
        } catch (err: any) {
          if (isPermissionDeniedError(err)) {
            await offlineDb.removeOperation(op.opId);
          } else {
            await offlineDb.updateOperationStatus(
              op.opId,
              'FAILED',
              err?.message || 'Sync failed'
            );
          }
        }
      }
    }
    const pendingOps = await offlineDb.getPendingOperations(userId);

    if (pendingOps.length === 0) {
      // Nothing queued. A previous real Supabase error stays visible until
      // a save / load succeeds; otherwise we are synced.
      if (this.cloudStatus !== 'error') {
        this.cloudStatus = 'ok';
        this.errorMessage = null;
      }
      this.lastSyncedAt = new Date().toISOString();
      this.notifyState();
      return true;
    }

    this.isSyncing = true;
    this.errorMessage = null;
    this.notifyState();

    console.log(`[SyncQueue] Starting sync for ${pendingOps.length} pending operations...`);

    let anyFailed = false;

    for (const op of pendingOps) {
      try {
        await offlineDb.updateOperationStatus(op.opId, 'SYNCING');
        const outcome = await this.processSingleOperation(userId, op);
        await offlineDb.removeOperation(op.opId);
        if (outcome === 'dropped') {
          // Permanently refused (role-restricted collection, missing
          // table, unknown op): the data stays in local storage, the
          // op leaves the queue instead of retrying forever, and the
          // result is reported honestly as NOT synced — without
          // pinning the sync-error banner for an expected refusal.
          console.warn(`[SyncQueue] Operation ${op.opId} (${op.operationType}) dropped (not synced).`);
          this.emitResult({
            opId: op.opId,
            operationType: op.operationType,
            ok: false,
            payload: op.payload,
            error: 'Not permitted for this account role, or cloud table missing; kept locally.',
          });
        } else {
          console.log(`[SyncQueue] Operation ${op.opId} (${op.operationType}) synced successfully.`);
          this.emitResult({ opId: op.opId, operationType: op.operationType, ok: true, payload: op.payload });
        }
      } catch (err: any) {
        if (isPermissionDeniedError(err)) {
          // Role refusal on a record-level op (e.g. a cashier's
          // CREATE_EXPENSE): retrying can never succeed, so drop it
          // like above instead of poisoning the queue.
          await offlineDb.removeOperation(op.opId);
          console.warn(`[SyncQueue] Operation ${op.opId} (${op.operationType}) dropped: permission denied.`);
          this.emitResult({
            opId: op.opId,
            operationType: op.operationType,
            ok: false,
            payload: op.payload,
            error: err?.message || 'Permission denied',
          });
          continue;
        }
        console.warn(`[SyncQueue] Operation ${op.opId} failed:`, err);
        anyFailed = true;
        const errMsg = err?.message || 'Sync failed';
        await offlineDb.updateOperationStatus(op.opId, 'FAILED', errMsg);
        this.emitResult({ opId: op.opId, operationType: op.operationType, ok: false, payload: op.payload, error: errMsg });
      }
    }

    this.isSyncing = false;
    this.lastSyncedAt = new Date().toISOString();
    await this.refreshPendingCount();

    if (anyFailed) {
      // Real Supabase failure only — this is what shows the error banner.
      this.cloudStatus = 'error';
      this.errorMessage = 'Some changes could not be synced. Will retry automatically.';
    } else {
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
      await this.saveAll(userId, products, saveSupabaseProduct, 'products');
    }
  }

  /** Returns 'dropped' for permanently-refused ops (see triggerSync). */
  private async processSingleOperation(
    userId: string,
    op: SyncQueueItem
  ): Promise<'synced' | 'dropped'> {
    switch (op.operationType) {
      case 'CREATE_SALE': {
        const sale = op.payload?.sale;
        if (!sale) throw new Error('CREATE_SALE payload has no sale');
        // Stamp the stable queue op id onto the sale row too, so the
        // cloud record can be traced back to this exact operation.
        if (!sale.opId) sale.opId = op.opId;
        if (!(await saveSupabaseSale(userId, sale))) {
          throw new Error('Supabase write failed (sale)');
        }
        await this.applyStockOnce(userId, op, sale.items || [], -1);
        await this.saveAll(userId, this.toArray(op.payload?.customers), saveSupabaseCustomer, 'customers');
        break;
      }

      case 'BATCH_UPDATE_PRODUCTS':
      case 'UPDATE_PRODUCT': {
        const products = this.toArray(op.payload?.products ?? op.payload);
        await this.saveAll(userId, products, saveSupabaseProduct, 'products');
        break;
      }

      case 'CREATE_EXPENSE': {
        const expense = op.payload?.expense;
        if (!expense) throw new Error('CREATE_EXPENSE payload has no expense');
        if (!(await saveSupabaseExpense(userId, expense))) {
          throw new Error('Supabase write failed (expense)');
        }
        break;
      }

      case 'CREATE_CUSTOMER':
      case 'UPDATE_CUSTOMER': {
        const customers = this.toArray(op.payload?.customers ?? op.payload);
        await this.saveAll(userId, customers, saveSupabaseCustomer, 'customers');
        break;
      }

      case 'CREATE_SUPPLIER':
      case 'UPDATE_SUPPLIER': {
        const suppliers = this.toArray(op.payload?.suppliers ?? op.payload);
        await this.saveAll(userId, suppliers, saveSupabaseSupplier, 'suppliers');
        break;
      }

      case 'CREATE_PURCHASE': {
        const purchase = op.payload?.purchase;
        if (!purchase) throw new Error('CREATE_PURCHASE payload has no purchase');
        if (!purchase.opId) purchase.opId = op.opId;
        if (!(await saveSupabasePurchase(userId, purchase))) {
          throw new Error('Supabase write failed (purchase)');
        }
        await this.applyStockOnce(userId, op, purchase.items || [], 1);
        await this.saveAll(userId, this.toArray(op.payload?.suppliers), saveSupabaseSupplier, 'suppliers');
        break;
      }

      case 'CREATE_ONLINE_ORDER':
      case 'UPDATE_ONLINE_ORDER': {
        // Payload is a single order object (AppContext enqueues newOrder /
        // targetOrder); the old Firestore code also accepted { orders: [] }.
        const orders = this.toArray(op.payload?.orders ?? op.payload?.order ?? op.payload);
        await this.saveAll(userId, orders, saveSupabaseOnlineOrder, 'onlineOrders');
        // op.payload.updatedOnlineProducts has no Supabase table mapping
        // (saveUserCloudCollection doesn't persist onlineProducts either);
        // it already lives in localStorage / IndexedDB via AppContext.
        break;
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
        if (outcome.permissionDenied || outcome.migrationPending) return 'dropped';
        if (!outcome.ok) {
          throw new Error(`Supabase write failed (${op.payload?.collectionKey})`);
        }
        break;
      }

      default: {
        console.warn(`[SyncQueue] Unknown operation type: ${(op as any).operationType}`);
        return 'dropped';
      }
    }
    return 'synced';
  }

  /**
   * Persist ops for collections that live in store_records /
   * users.store_settings. Payloads are either a whole
   * collection ({items:[...]} / singleton object) or a single
   * record; single records upsert without delete-diff.
   * Pre-migration (table missing) or role-restricted
   * (permission denied, e.g. a cashier's PAYROLL_PAYMENT) the op
   * is 'dropped': data stays in local storage and migrates on a
   * later permitted save, instead of retrying forever.
   */
  private async processStoreRecordOperation(
    userId: string,
    op: SyncQueueItem
  ): Promise<'synced' | 'dropped'> {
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
        return 'synced';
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
        return 'synced';
      }
      const collection = op.payload?.collectionKey || collectionByOp[op.operationType];
      if (!collection) return 'dropped';
      const items = Array.isArray(op.payload?.items)
        ? op.payload.items
        : op.payload && op.payload.id
        ? [op.payload]
        : null;
      const ok = items
        ? await saveStoreCollection(userId, collection, items, undefined)
        : await saveStoreSingleton(userId, collection, op.payload);
      if (!ok) throw new Error(`Supabase write failed (${collection})`);
      return 'synced';
    } catch (err: any) {
      if (isMissingTableError(err) || isPermissionDeniedError(err)) {
        console.log(
          `[SyncQueue] Operation ${op.opId} (${op.operationType}): ${
            isMissingTableError(err)
              ? 'cloud table missing (migration pending)'
              : 'not permitted for this role'
          }; kept locally.`
        );
        return 'dropped';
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
