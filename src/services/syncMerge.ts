/**
 * Per-record sync merge + queue ordering rules (audit H4-H6,
 * 2026-12-29). Pure logic only — no IndexedDB / Supabase /
 * window access — so it is unit-testable from node --test.
 *
 * H4: queued record batches are never deduped across record
 *     ids (two offline purchases both survive). Whole-collection
 *     snapshots may coalesce, but only by UNIONING records per
 *     id, so a record present in an earlier queued snapshot is
 *     never silently dropped by a later one.
 * H5: whole-collection saves merge per record against the
 *     current cloud copy instead of blindly overwriting it.
 *     The newer `updatedAt` wins; a missing `updatedAt` counts
 *     as old (0) for backward compatibility with pre-existing
 *     stored data. For guard fields (product stock, customer /
 *     supplier due, sale / purchase due) the local DELTA from
 *     the last known base is applied on top of the cloud value,
 *     so a price edit on one device cannot revert a sale's
 *     stock decrement (or a due collection) from another.
 *     Deletions carry tombstones: a stale snapshot / queued op
 *     whose record predates the tombstone cannot resurrect it,
 *     and a cloud record edited AFTER the deletion survives it.
 * H6: the queue flushes strictly FIFO — the first retryable
 *     failure blocks every later op in that scope (a void that
 *     is queued behind its CREATE_SALE therefore always lands
 *     after the create, and the void tombstone additionally
 *     stops a CREATE_SALE retry from recreating a voided sale).
 */

export interface Tombstone {
  collection: string;
  recordId: string;
  /** ISO timestamp of the deletion (origin time, not sync time). */
  deletedAt: string;
}

/** Last known cloud/base state of one record on this device. */
export interface BaseEntry {
  /** updatedAt of the base record, ms epoch (0 = unknown/legacy). */
  ts: number;
  /** Content fingerprint, to detect "changed since base". */
  fp: string;
  /** Guard-field values at base, for delta merge. */
  guards: Record<string, number>;
  /** Per-field content hashes at base, for field-level merge:
   *  a field changed only locally applies even when the cloud
   *  record is newer overall (e.g. offline price edit vs a
   *  sale's stock decrement on another device). */
  fields: Record<string, string>;
}

/** Serializable subset of BaseEntry carried in queued payloads. */
export interface PayloadBaseEntry {
  ts: number;
  guards: Record<string, number>;
  fields?: Record<string, string>;
}

export type PayloadBase = Record<string, PayloadBaseEntry>;

/**
 * Numeric fields that must never be reverted by a stale
 * snapshot. These move by delta (sale/purchase/due collection),
 * so they merge as cloud + (local - base) instead of
 * last-writer-wins.
 */
export const GUARD_FIELDS: Record<string, string[]> = {
  products: ['currentStock'],
  customers: ['dueAmount', 'totalSpent'],
  suppliers: ['dueAmount'],
  sales: ['dueAmount', 'paidAmount'],
  purchases: ['dueAmount', 'paidAmount'],
  onlineProducts: ['stock'],
};

const TS_FIELDS = ['updatedAt', '_updatedAt', 'updated_at', 'modifiedAt'];

/** Record update time in ms. Missing/invalid = 0 = "old". */
export function recordTs(record: any): number {
  if (!record || typeof record !== 'object') return 0;
  for (const field of TS_FIELDS) {
    const value = record[field];
    if (value === undefined || value === null || value === '') continue;
    const ms = typeof value === 'number' ? value : Date.parse(String(value));
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}

export function isValidIso(value: any): boolean {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

/** Copy of the record with updatedAt set (original untouched). */
export function withUpdatedAt<T extends Record<string, any>>(record: T, iso: string): T {
  return { ...record, updatedAt: iso };
}

/**
 * Stamp updatedAt=iso only when the record has none yet. Used
 * for queued ops whose origin time is the op's localTimestamp:
 * a retry must keep the ORIGINAL edit time, never "now", or a
 * stale retry would look newer than edits made after it.
 */
export function stampIfMissing<T extends Record<string, any>>(record: T, iso: string): T {
  return recordTs(record) > 0 ? record : withUpdatedAt(record, iso);
}

function stableStringify(value: any): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value)
    .filter(
      (k) =>
        !TS_FIELDS.includes(k) && k !== 'syncStatus' && k !== 'opId' && value[k] !== undefined
    )
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

/** Content fingerprint ignoring timestamps / sync bookkeeping. */
export function fingerprint(record: any): string {
  return stableStringify(record ?? null);
}

function fieldHash(value: any): string {
  const str = stableStringify(value ?? null);
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash + str.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

function fieldHashes(record: any): Record<string, string> {
  const out: Record<string, string> = {};
  if (!record || typeof record !== 'object') return out;
  for (const key of Object.keys(record)) {
    if (TS_FIELDS.includes(key) || key === 'syncStatus' || key === 'opId') continue;
    if (record[key] === undefined) continue;
    out[key] = fieldHash(record[key]);
  }
  return out;
}

export function baseEntryFor(collection: string, record: any): BaseEntry {
  const guards: Record<string, number> = {};
  for (const field of GUARD_FIELDS[collection] || []) {
    const n = Number(record?.[field]);
    if (Number.isFinite(n)) guards[field] = n;
  }
  return { ts: recordTs(record), fp: fingerprint(record), guards, fields: fieldHashes(record) };
}

export function serializeBase(
  base: Map<string, BaseEntry> | undefined,
  ids: string[]
): PayloadBase {
  const out: PayloadBase = {};
  if (!base) return out;
  for (const id of ids) {
    const entry = base.get(String(id));
    if (entry) {
      out[String(id)] = { ts: entry.ts, guards: { ...entry.guards }, fields: { ...entry.fields } };
    }
  }
  return out;
}

/**
 * Decide each record's updatedAt at the ORIGIN of a save (the
 * moment the user made the edit / the save was first attempted
 * or queued). This must never run at queue-replay time: the
 * stamp is persisted in the queued payload.
 *
 * Rules:
 * - Changed since the known base (fingerprint differs) and not
 *   already stamped newer than the base: stamp `nowIso`.
 * - Unchanged since base: keep the base timestamp, so an
 *   untouched record in a whole-collection snapshot cannot
 *   outrank a newer edit from another device.
 * - Unknown record in a record-batch save (explicitly changed
 *   records, e.g. a purchase): stamp `nowIso` only when it has
 *   no timestamp yet (new / legacy record). An existing older
 *   timestamp is kept, so a cloud copy edited after it still
 *   wins the merge instead of being reverted.
 * - Unknown record in a whole-collection snapshot: timestamp
 *   left as-is (missing = old), for the same reason.
 */
export function prepareItemsForSave(
  items: any[],
  base: Map<string, BaseEntry> | undefined,
  nowIso: string,
  mode: 'collection' | 'records'
): any[] {
  return (items || []).map((item) => {
    if (!item || item.id === undefined || item.id === null) return item;
    const ts = recordTs(item);
    const entry = base?.get(String(item.id));
    if (entry) {
      if (fingerprint(item) !== entry.fp) {
        return ts > entry.ts ? item : withUpdatedAt(item, nowIso);
      }
      // Unchanged: carry the base timestamp explicitly so the
      // merge compares against the cloud copy correctly.
      if (entry.ts > 0 && ts < entry.ts) {
        return withUpdatedAt(item, new Date(entry.ts).toISOString());
      }
      return item;
    }
    if (mode === 'records' && ts === 0) return withUpdatedAt(item, nowIso);
    return item;
  });
}

/**
 * Refresh a queued payload's base from the device's current
 * base state at replay time. When several record batches were
 * queued offline (purchase A, then purchase B), B's payload
 * base still predates A; after A lands and updates the base,
 * B's guard delta must be measured from the post-A base or
 * A's stock/due movement would be applied twice. A current
 * base entry only replaces the payload entry when it is
 * strictly newer.
 */
export function refreshPayloadBase(
  payloadBase: PayloadBase | undefined,
  currentBase: PayloadBase
): PayloadBase {
  const out: PayloadBase = { ...(payloadBase || {}) };
  for (const [id, entry] of Object.entries(currentBase || {})) {
    if (!out[id] || entry.ts > out[id].ts) out[id] = entry;
  }
  return out;
}

export function tombstoneKey(collection: string, recordId: string): string {
  return `${collection}:${recordId}`;
}

/** Dedupe tombstones, keeping the latest deletedAt per record. */
export function mergeTombstones(lists: Tombstone[][]): Tombstone[] {
  const byKey = new Map<string, Tombstone>();
  for (const list of lists) {
    for (const t of list || []) {
      if (!t || !t.collection || t.recordId === undefined || t.recordId === null) continue;
      const key = tombstoneKey(t.collection, String(t.recordId));
      const prev = byKey.get(key);
      if (!prev || Date.parse(t.deletedAt) > Date.parse(prev.deletedAt)) {
        byKey.set(key, {
          collection: t.collection,
          recordId: String(t.recordId),
          deletedAt: t.deletedAt,
        });
      }
    }
  }
  return [...byKey.values()];
}

/**
 * True when a tombstone for this record is at least as new as
 * the record itself — the record must not be (re)created. A
 * record genuinely recreated/edited after the deletion has a
 * newer timestamp and passes.
 */
export function isTombstoned(
  tombstones: Tombstone[],
  collection: string,
  recordId: string,
  recordTsMs: number
): boolean {
  for (const t of tombstones || []) {
    if (t.collection !== collection || String(t.recordId) !== String(recordId)) continue;
    const deletedMs = Date.parse(t.deletedAt);
    if (Number.isFinite(deletedMs) && recordTsMs <= deletedMs) return true;
  }
  return false;
}

/**
 * Per-field three-way merge against the base: a field changed
 * only on one side takes that side's value; a field changed
 * on both sides takes the newer record's value. Guard fields
 * are excluded here (delta-merged by the caller).
 */
function mergeFields(
  local: any,
  cloud: any,
  entry: PayloadBaseEntry,
  localTs: number,
  cloudTs: number
): any {
  const merged: any = { ...cloud };
  const baseFields = entry.fields || {};
  const keys = new Set([...Object.keys(local || {}), ...Object.keys(cloud || {})]);
  for (const key of keys) {
    if (TS_FIELDS.includes(key) || key === 'syncStatus' || key === 'opId') continue;
    const baseHash = baseFields[key];
    const localChanged = fieldHash(local?.[key]) !== baseHash;
    const cloudChanged = fieldHash(cloud?.[key]) !== baseHash;
    if (localChanged && !cloudChanged) {
      merged[key] = local[key];
    } else if (localChanged && cloudChanged && localTs >= cloudTs) {
      merged[key] = local[key];
    }
    // cloud-only change, or both changed and cloud newer:
    // keep the cloud value already in `merged`.
  }
  return merged;
}

export interface MergeResult {
  /** Records that actually need writing to the cloud. */
  toWrite: any[];
  /** Local record ids skipped because the cloud copy is newer
   *  or a tombstone blocks them. */
  skippedIds: string[];
  /** Final intended state per local record id (written record,
   *  or the surviving cloud record when skipped). Tombstoned
   *  records are absent. Used to refresh the local base. */
  mergedById: Map<string, any>;
}

const roundMoney = (n: number): number => Math.round(n * 100) / 100;

function clampGuard(collection: string, field: string, value: number): number {
  // Stock and due can never go negative through a merge.
  if (
    field === 'currentStock' ||
    field === 'stock' ||
    field === 'dueAmount' ||
    field === 'paidAmount'
  ) {
    return Math.max(0, value);
  }
  return value;
}

/**
 * Merge local records against the current cloud copy, per id.
 * See the file header for the rules. `base` is the last known
 * state of these records on this device (from load / last
 * successful save, or carried in the queued payload).
 */
export function mergeRecordsForSave(
  collection: string,
  localItems: any[],
  cloudItems: any[],
  base: PayloadBase | undefined,
  tombstones: Tombstone[]
): MergeResult {
  const cloudById = new Map<string, any>();
  for (const item of cloudItems || []) {
    if (item && item.id !== undefined && item.id !== null) {
      cloudById.set(String(item.id), item);
    }
  }
  const guardFields = GUARD_FIELDS[collection] || [];
  const toWrite: any[] = [];
  const skippedIds: string[] = [];
  const mergedById = new Map<string, any>();

  for (const local of localItems || []) {
    if (!local || local.id === undefined || local.id === null) {
      // No id: cannot merge or upsert by id; pass through so
      // existing behaviour (saver decides) is preserved.
      toWrite.push(local);
      continue;
    }
    const id = String(local.id);
    const localTs = recordTs(local);

    if (isTombstoned(tombstones, collection, id, localTs)) {
      skippedIds.push(id);
      continue;
    }

    const cloud = cloudById.get(id);
    if (!cloud) {
      toWrite.push(local);
      mergedById.set(id, local);
      continue;
    }
    const cloudTs = recordTs(cloud);
    const entry = base?.[id];

    // Guard-field delta merge, when we know the base both
    // sides diverged from.
    let deltaMerged: any = null;
    if (entry && guardFields.length) {
      let localMoved = false;
      let cloudMoved = false;
      const deltas: Record<string, number> = {};
      for (const field of guardFields) {
        if (!(field in entry.guards)) continue;
        const baseVal = entry.guards[field];
        const localVal = Number(local[field]);
        const cloudVal = Number(cloud[field]);
        if (!Number.isFinite(localVal) || !Number.isFinite(cloudVal)) continue;
        deltas[field] = roundMoney(localVal - baseVal);
        if (deltas[field] !== 0) localMoved = true;
        if (roundMoney(cloudVal - baseVal) !== 0) cloudMoved = true;
      }
      if (localMoved || cloudMoved) {
        // Guard fields are cloud value + local delta, so neither
        // side's stock/due movement is lost or reverted.
        // Non-guard fields merge per field against the base
        // (below); without base field hashes, the newer record
        // wins them wholesale.
        const winner = localTs >= cloudTs ? local : cloud;
        deltaMerged = entry.fields ? mergeFields(local, cloud, entry, localTs, cloudTs) : { ...winner };
        for (const [field, delta] of Object.entries(deltas)) {
          deltaMerged[field] = clampGuard(
            collection,
            field,
            roundMoney((Number(cloud[field]) || 0) + delta)
          );
        }
        if (collection === 'products' && 'currentStock' in deltas) {
          const stock = Number(deltaMerged.currentStock) || 0;
          if (deltaMerged.status !== 'expired' && deltaMerged.status !== 'damaged') {
            const min = Number(deltaMerged.minStockAlert) || 0;
            deltaMerged.status = stock <= 0 ? 'out_of_stock' : stock <= min ? 'low' : 'active';
          }
        }
        const mergedTs = Math.max(localTs, cloudTs);
        if (mergedTs > 0) deltaMerged.updatedAt = new Date(mergedTs).toISOString();
      }
    }

    if (!deltaMerged && entry?.fields) {
      // No guard movement, but both sides may have edited
      // different fields since the base: merge per field
      // instead of whole-record last-writer-wins.
      const fieldMerged = mergeFields(local, cloud, entry, localTs, cloudTs);
      const mergedTs = Math.max(localTs, cloudTs);
      if (mergedTs > 0) fieldMerged.updatedAt = new Date(mergedTs).toISOString();
      if (fingerprint(fieldMerged) === fingerprint(cloud)) {
        skippedIds.push(id);
        mergedById.set(id, cloud);
      } else {
        toWrite.push(fieldMerged);
        mergedById.set(id, fieldMerged);
      }
      continue;
    }

    if (deltaMerged) {
      const sameAsCloud = fingerprint(deltaMerged) === fingerprint(cloud);
      if (sameAsCloud) {
        // Cloud already holds the merged state; don't touch it.
        skippedIds.push(id);
        mergedById.set(id, cloud);
      } else {
        toWrite.push(deltaMerged);
        mergedById.set(id, deltaMerged);
      }
      continue;
    }

    if (localTs >= cloudTs) {
      // Local newer, or tie (incl. both legacy/missing):
      // local wins, preserving pre-merge behaviour for old data.
      toWrite.push(local);
      mergedById.set(id, local);
    } else {
      skippedIds.push(id);
      mergedById.set(id, cloud);
    }
  }

  return { toWrite, skippedIds, mergedById };
}

export interface DeletionPlan {
  /** Ids to delete from the cloud (and tombstone). */
  deleteIds: string[];
  /** Ids whose cloud copy was edited after the deletion and
   *  therefore survives it. */
  keepIds: string[];
}

/**
 * A deletion only wins over cloud copies that are not newer
 * than the deletion itself. `deletedAtMs = 0` (legacy queued
 * payload without a deletion time) deletes unconditionally,
 * matching the old delete-diff behaviour.
 */
export function planDeletions(
  deletedIds: string[],
  deletedAtMs: number,
  cloudItems: any[]
): DeletionPlan {
  const cloudById = new Map<string, any>();
  for (const item of cloudItems || []) {
    if (item && item.id !== undefined && item.id !== null) {
      cloudById.set(String(item.id), item);
    }
  }
  const deleteIds: string[] = [];
  const keepIds: string[] = [];
  for (const rawId of deletedIds || []) {
    const id = String(rawId);
    const cloud = cloudById.get(id);
    if (cloud && deletedAtMs > 0 && recordTs(cloud) > deletedAtMs) {
      keepIds.push(id);
    } else {
      deleteIds.push(id);
    }
  }
  return { deleteIds, keepIds };
}

/**
 * Payroll is a singleton object, but its payments/adjustments
 * are append-mostly financial records: union them by id so a
 * stale whole-payroll save cannot erase a payment recorded on
 * another device (H5). Employees and other keys stay
 * last-writer-wins (local), so employee deletions still stick.
 */
export function mergePayrollSingleton(local: any, cloud: any): any {
  if (!cloud || typeof cloud !== 'object') return local;
  if (!local || typeof local !== 'object') return local;
  const unionById = (localArr: any, cloudArr: any): any[] => {
    const byId = new Map<string, any>();
    for (const item of Array.isArray(cloudArr) ? cloudArr : []) {
      if (item && item.id !== undefined && item.id !== null) byId.set(String(item.id), item);
    }
    for (const item of Array.isArray(localArr) ? localArr : []) {
      if (!item || item.id === undefined || item.id === null) continue;
      const id = String(item.id);
      const existing = byId.get(id);
      const itemTs = recordTs(item) || Date.parse(item.date || '') || 0;
      const existingTs = existing
        ? recordTs(existing) || Date.parse(existing.date || '') || 0
        : 0;
      if (!existing || itemTs >= existingTs) byId.set(id, item);
    }
    return [...byId.values()];
  };
  return {
    ...local,
    payments: unionById(local.payments, cloud.payments),
    adjustments: unionById(local.adjustments, cloud.adjustments),
  };
}

/** Shape of a queued COLLECTION_SAVE payload (structural). */
export interface CollectionSavePayload {
  kind: 'collection' | 'records';
  collectionKey: string;
  data?: Record<string, any>;
  items?: any[];
  knownIds?: string[];
  deletedIds?: string[];
  deletedAt?: string;
  tombstones?: Tombstone[];
  base?: PayloadBase;
  [key: string]: any;
}

/**
 * Coalesce two queued whole-collection snapshots of the same
 * collection WITHOUT dropping records (H4): records union by
 * id (newer snapshot wins per id, ordered as in the new
 * snapshot with kept older records appended), knownIds /
 * deletedIds / tombstones union, and an id deleted in the new
 * snapshot is removed from the union unless the new snapshot
 * re-adds it with a timestamp newer than its tombstone.
 * Singleton/settings payloads (no items array) are
 * last-writer-wins as before.
 */
export function coalesceCollectionPayload(
  oldPayload: CollectionSavePayload,
  newPayload: CollectionSavePayload
): CollectionSavePayload {
  const knownIds = [
    ...new Set([...(oldPayload.knownIds || []), ...(newPayload.knownIds || [])].map(String)),
  ];
  const tombstones = mergeTombstones([oldPayload.tombstones || [], newPayload.tombstones || []]);
  const oldItems = oldPayload.data?.items;
  const newItems = newPayload.data?.items;
  if (!Array.isArray(oldItems) || !Array.isArray(newItems)) {
    return { ...newPayload, knownIds, tombstones };
  }

  const newById = new Map<string, any>();
  for (const item of newItems) {
    if (item && item.id !== undefined && item.id !== null) newById.set(String(item.id), item);
  }
  const deletedSet = new Set<string>([
    ...(oldPayload.deletedIds || []).map(String),
    ...(newPayload.deletedIds || []).map(String),
  ]);
  // A record re-added in the new snapshot after its deletion
  // is a recreation, not a deletion.
  for (const id of [...deletedSet]) {
    const item = newById.get(id);
    if (item && !isTombstoned(tombstones, newPayload.collectionKey, id, recordTs(item))) {
      deletedSet.delete(id);
    }
  }

  const mergedItems: any[] = [];
  const seen = new Set<string>();
  for (const item of newItems) {
    if (item && item.id !== undefined && item.id !== null) {
      const id = String(item.id);
      if (deletedSet.has(id) && isTombstoned(tombstones, newPayload.collectionKey, id, recordTs(item))) {
        continue;
      }
      seen.add(id);
    }
    mergedItems.push(item);
  }
  for (const item of oldItems) {
    if (!item || item.id === undefined || item.id === null) continue;
    const id = String(item.id);
    if (seen.has(id)) continue;
    // Deleted in the newer snapshot: drop from the union.
    // Present only in the older snapshot and never known to
    // the cloud / never tombstoned: keep it — dropping it is
    // exactly the H4 silent-loss bug.
    if (deletedSet.has(id)) continue;
    seen.add(id);
    mergedItems.push(item);
  }

  const base: PayloadBase = { ...(oldPayload.base || {}) };
  for (const item of newItems) {
    if (item && item.id !== undefined && item.id !== null) {
      const entry = newPayload.base?.[String(item.id)];
      if (entry) base[String(item.id)] = entry;
    }
  }

  return {
    ...newPayload,
    data: { ...(newPayload.data || {}), items: mergedItems },
    knownIds,
    deletedIds: [...deletedSet],
    deletedAt: newPayload.deletedAt || oldPayload.deletedAt,
    tombstones,
    base,
  };
}

export interface QueuedOpLike {
  opId: string;
  operationType: string;
  payload: any;
}

/**
 * Decide how a new COLLECTION_SAVE op joins the pending queue
 * (H4):
 * - kind 'records': NEVER deduped. Each batch is its own FIFO
 *   op, so distinct purchases/sales records cannot replace
 *   each other. (Same-id updates simply replay in order; the
 *   merge layer makes the later state win.)
 * - kind 'collection': coalesces with pending snapshots of
 *   the same collection via coalesceCollectionPayload (union,
 *   no record loss). The merged op takes the NEW op's place
 *   at the end of the queue, preserving FIFO order relative
 *   to ops enqueued after the old snapshot.
 */
export function mergeQueuedCollectionOp<T extends QueuedOpLike>(
  pending: T[],
  newOp: T
): { removeOpIds: string[]; opToEnqueue: T } {
  const payload = newOp.payload as CollectionSavePayload;
  if (!payload || payload.kind !== 'collection') {
    return { removeOpIds: [], opToEnqueue: newOp };
  }
  const same = (pending || []).filter(
    (op) =>
      op.operationType === 'COLLECTION_SAVE' &&
      op.payload?.kind === 'collection' &&
      op.payload?.collectionKey === payload.collectionKey
  );
  if (!same.length) return { removeOpIds: [], opToEnqueue: newOp };
  let mergedPayload = payload;
  // Oldest first so later snapshots win per record.
  for (const op of same) {
    mergedPayload = coalesceCollectionPayload(op.payload, mergedPayload);
  }
  return {
    removeOpIds: same.map((op) => op.opId),
    opToEnqueue: { ...newOp, payload: mergedPayload },
  };
}

export interface FifoFlushResult<T> {
  /** Ops whose handler completed ('synced' or 'dropped'). */
  completed: T[];
  /** First op that failed retryably, if any. */
  failedOp: T | null;
  error: unknown;
  /** Ops never attempted because the failure blocked them. */
  blocked: T[];
}

/**
 * Strict FIFO flush (H6): ops run in order; a handler that
 * throws (retryable failure) stops the flush — later ops are
 * NOT attempted, so e.g. a void/delete can never land before
 * the create it depends on and then be undone by its retry.
 * Handlers return 'dropped' for permanently-refused ops
 * (permission / missing table): those leave the queue and do
 * not block the rest.
 */
export async function runStrictFifo<T>(
  ops: T[],
  handler: (op: T) => Promise<'synced' | 'dropped'>
): Promise<FifoFlushResult<T>> {
  const completed: T[] = [];
  for (let i = 0; i < ops.length; i++) {
    try {
      await handler(ops[i]);
      completed.push(ops[i]);
    } catch (error) {
      return { completed, failedOp: ops[i], error, blocked: ops.slice(i + 1) };
    }
  }
  return { completed, failedOp: null, error: null, blocked: [] };
}
