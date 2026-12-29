import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

// Load the real syncMerge.ts (pure logic, no browser/Supabase deps).
const { transformSync } = await import('esbuild');
const src = read('src/services/syncMerge.ts');
const { code } = transformSync(src, { loader: 'ts', format: 'esm' });
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
);
const {
  recordTs,
  prepareItemsForSave,
  baseEntryFor,
  serializeBase,
  mergeRecordsForSave,
  planDeletions,
  isTombstoned,
  mergeTombstones,
  mergePayrollSingleton,
  coalesceCollectionPayload,
  mergeQueuedCollectionOp,
  runStrictFifo,
  refreshPayloadBase,
} = mod;

const T0 = '2026-12-29T10:00:00.000Z';
const T1 = '2026-12-29T11:00:00.000Z';
const T2 = '2026-12-29T12:00:00.000Z';
const T3 = '2026-12-29T13:00:00.000Z';

// ---------- H4: queue dedupe must not lose distinct records ----------

test('H4: two offline purchases (records ops) are never deduped', () => {
  const opA = {
    opId: 'op_a',
    operationType: 'COLLECTION_SAVE',
    payload: { kind: 'records', collectionKey: 'purchases', items: [{ id: 'pur_a' }] },
  };
  const opB = {
    opId: 'op_b',
    operationType: 'COLLECTION_SAVE',
    payload: { kind: 'records', collectionKey: 'purchases', items: [{ id: 'pur_b' }] },
  };
  // Purchase B enqueued while A is still pending: A must survive.
  const { removeOpIds, opToEnqueue } = mergeQueuedCollectionOp([opA], opB);
  assert.deepEqual(removeOpIds, []);
  assert.equal(opToEnqueue, opB);
  // Same for the changed-products / changed-supplier batches.
  const prodA = {
    opId: 'op_pa',
    operationType: 'COLLECTION_SAVE',
    payload: { kind: 'records', collectionKey: 'products', items: [{ id: 'p1', currentStock: 15 }] },
  };
  const prodB = {
    opId: 'op_pb',
    operationType: 'COLLECTION_SAVE',
    payload: { kind: 'records', collectionKey: 'products', items: [{ id: 'p1', currentStock: 19 }] },
  };
  assert.deepEqual(mergeQueuedCollectionOp([prodA], prodB).removeOpIds, []);
});

test('H4: whole-collection snapshots coalesce by union, no record dropped', () => {
  const oldPayload = {
    kind: 'collection',
    collectionKey: 'products',
    data: { items: [{ id: 'p1', name: 'Old', updatedAt: T0 }, { id: 'p2', name: 'OnlyOld', updatedAt: T0 }] },
    knownIds: ['p1'],
    deletedIds: [],
    tombstones: [],
    base: { p1: { ts: Date.parse(T0), guards: { currentStock: 10 } } },
  };
  const newPayload = {
    kind: 'collection',
    collectionKey: 'products',
    data: { items: [{ id: 'p1', name: 'New', updatedAt: T1 }, { id: 'p3', name: 'OnlyNew', updatedAt: T1 }] },
    knownIds: ['p1', 'p3'],
    deletedIds: [],
    tombstones: [],
    base: { p1: { ts: Date.parse(T0), guards: { currentStock: 10 } } },
  };
  const merged = coalesceCollectionPayload(oldPayload, newPayload);
  const ids = merged.data.items.map((i) => i.id).sort();
  assert.deepEqual(ids, ['p1', 'p2', 'p3'], 'p2 from the earlier snapshot survives');
  assert.equal(merged.data.items.find((i) => i.id === 'p1').name, 'New', 'newer snapshot wins per id');
  assert.deepEqual([...merged.knownIds].sort(), ['p1', 'p3']);
});

test('H4/H5: coalescing keeps deletions and tombstones', () => {
  const oldPayload = {
    kind: 'collection',
    collectionKey: 'sales',
    data: { items: [{ id: 'sale1', updatedAt: T0 }, { id: 'sale2', updatedAt: T0 }] },
    knownIds: ['sale1', 'sale2'],
    deletedIds: [],
    tombstones: [],
  };
  // Void sale1 in the newer snapshot.
  const newPayload = {
    kind: 'collection',
    collectionKey: 'sales',
    data: { items: [{ id: 'sale2', updatedAt: T0 }] },
    knownIds: ['sale1', 'sale2'],
    deletedIds: ['sale1'],
    deletedAt: T1,
    tombstones: [{ collection: 'sales', recordId: 'sale1', deletedAt: T1 }],
  };
  const merged = coalesceCollectionPayload(oldPayload, newPayload);
  assert.deepEqual(merged.data.items.map((i) => i.id), ['sale2']);
  assert.deepEqual(merged.deletedIds, ['sale1']);
  assert.equal(merged.tombstones.length, 1);
  assert.equal(merged.tombstones[0].recordId, 'sale1');
});

test('H4: collection op coalesces only with same collection, takes end position', () => {
  const pending = [
    { opId: 'op1', operationType: 'COLLECTION_SAVE', payload: { kind: 'collection', collectionKey: 'products', data: { items: [{ id: 'p1' }] } } },
    { opId: 'op2', operationType: 'CREATE_SALE', payload: { sale: { id: 's1' } } },
    { opId: 'op3', operationType: 'COLLECTION_SAVE', payload: { kind: 'collection', collectionKey: 'customers', data: { items: [{ id: 'c1' }] } } },
  ];
  const newOp = {
    opId: 'op4',
    operationType: 'COLLECTION_SAVE',
    payload: { kind: 'collection', collectionKey: 'products', data: { items: [{ id: 'p1' }, { id: 'p2' }] } },
  };
  const { removeOpIds, opToEnqueue } = mergeQueuedCollectionOp(pending, newOp);
  assert.deepEqual(removeOpIds, ['op1'], 'only the same-collection snapshot is replaced');
  assert.equal(opToEnqueue.opId, 'op4', 'merged op keeps the new (end-of-queue) position');
  assert.deepEqual(opToEnqueue.payload.data.items.map((i) => i.id), ['p1', 'p2']);
});

// ---------- H5: per-record merge, stock/due protection ----------

test('H5: stale snapshot cannot revert stock decreased by another device sale', () => {
  // Base at load: stock 10 @T0. This device edits price offline
  // (stock unchanged in snapshot). Other device sells 3 -> cloud
  // stock 7 @T2. Our snapshot (stamped T1 for the price edit)
  // must keep cloud stock 7 while applying the price.
  const baseRecord = { id: 'p1', sellingPrice: 100, currentStock: 10, updatedAt: T0 };
  const base = serializeBase(new Map([['p1', baseEntryFor('products', baseRecord)]]), ['p1']);
  const local = [{ id: 'p1', sellingPrice: 120, currentStock: 10, updatedAt: T1 }];
  const cloud = [{ id: 'p1', sellingPrice: 100, currentStock: 7, updatedAt: T2 }];
  const { toWrite, mergedById } = mergeRecordsForSave('products', local, cloud, base, []);
  assert.equal(mergedById.get('p1').currentStock, 7, 'stock not reverted to 10');
  assert.equal(mergedById.get('p1').sellingPrice, 120, 'offline price edit still applies');
  assert.equal(toWrite.length, 1);
  assert.equal(toWrite[0].currentStock, 7);
});

test('H5: purchase stock delta applies on top of cloud sale', () => {
  // Base stock 10. Offline purchase +5 (local 15 @T1). Other
  // device sale -3 (cloud 7 @T2). Merged stock = 7 + 5 = 12.
  const base = { p1: { ts: Date.parse(T0), guards: { currentStock: 10 } } };
  const local = [{ id: 'p1', currentStock: 15, updatedAt: T1 }];
  const cloud = [{ id: 'p1', currentStock: 7, updatedAt: T2 }];
  const { mergedById } = mergeRecordsForSave('products', local, cloud, base, []);
  assert.equal(mergedById.get('p1').currentStock, 12);
});

test('H5: stale snapshot cannot revert collected customer due', () => {
  // Base due 500. This device edits phone offline (due still
  // 500 in snapshot @T1). Other device collects 500 -> cloud
  // due 0 @T2. Merged due stays 0.
  const baseRecord = { id: 'c1', phone: '016', dueAmount: 500, totalSpent: 2000, updatedAt: T0 };
  const base = serializeBase(new Map([['c1', baseEntryFor('customers', baseRecord)]]), ['c1']);
  const local = [{ id: 'c1', phone: '017', dueAmount: 500, totalSpent: 2000, updatedAt: T1 }];
  const cloud = [{ id: 'c1', phone: '016', dueAmount: 0, totalSpent: 2000, updatedAt: T2 }];
  const { mergedById } = mergeRecordsForSave('customers', local, cloud, base, []);
  assert.equal(mergedById.get('c1').dueAmount, 0, 'collected due not resurrected');
  assert.equal(mergedById.get('c1').phone, '017', 'offline phone edit still applies');
});

test('H5: newer local record wins; older local is skipped for cloud', () => {
  const localNewer = [{ id: 'p1', name: 'Local', updatedAt: T2 }];
  const cloudOlder = [{ id: 'p1', name: 'Cloud', updatedAt: T1 }];
  let r = mergeRecordsForSave('products', localNewer, cloudOlder, undefined, []);
  assert.equal(r.toWrite[0].name, 'Local');
  assert.deepEqual(r.skippedIds, []);

  const localOlder = [{ id: 'p1', name: 'Local', updatedAt: T0 }];
  const cloudNewer = [{ id: 'p1', name: 'Cloud', updatedAt: T1 }];
  r = mergeRecordsForSave('products', localOlder, cloudNewer, undefined, []);
  assert.equal(r.toWrite.length, 0, 'stale local record not written');
  assert.deepEqual(r.skippedIds, ['p1']);
  assert.equal(r.mergedById.get('p1').name, 'Cloud');
});

test('H5: missing updatedAt counts as old; both missing keeps legacy local-wins', () => {
  assert.equal(recordTs({ id: 'x' }), 0);
  assert.equal(recordTs({ id: 'x', updatedAt: 'not-a-date' }), 0);
  // Legacy local snapshot (no stamp) vs stamped cloud: cloud wins.
  let r = mergeRecordsForSave(
    'products',
    [{ id: 'p1', currentStock: 10 }],
    [{ id: 'p1', currentStock: 7, updatedAt: T1 }],
    undefined,
    []
  );
  assert.equal(r.toWrite.length, 0);
  assert.equal(r.mergedById.get('p1').currentStock, 7);
  // Both legacy: local wins (pre-merge behaviour preserved).
  r = mergeRecordsForSave(
    'products',
    [{ id: 'p1', currentStock: 10 }],
    [{ id: 'p1', currentStock: 7 }],
    undefined,
    []
  );
  assert.equal(r.toWrite.length, 1);
  assert.equal(r.toWrite[0].currentStock, 10);
  // New record absent from cloud is written.
  r = mergeRecordsForSave('purchases', [{ id: 'pur_new', updatedAt: T1 }], [], undefined, []);
  assert.equal(r.toWrite.length, 1);
});

test('H5: tombstone blocks stale record, allows recreation after deletion', () => {
  const tombstones = [{ collection: 'sales', recordId: 'sale1', deletedAt: T2 }];
  assert.equal(isTombstoned(tombstones, 'sales', 'sale1', Date.parse(T1)), true);
  assert.equal(isTombstoned(tombstones, 'sales', 'sale1', Date.parse(T3)), false);
  const r = mergeRecordsForSave(
    'sales',
    [{ id: 'sale1', total: 100, updatedAt: T1 }],
    [],
    undefined,
    tombstones
  );
  assert.equal(r.toWrite.length, 0, 'voided sale not recreated by stale snapshot');
  assert.deepEqual(r.skippedIds, ['sale1']);
  assert.equal(r.mergedById.has('sale1'), false);
});

test('H5: deletion loses to a cloud edit made after the deletion', () => {
  const cloud = [
    { id: 'p1', updatedAt: T1 }, // edited before deletion @T2 -> deleted
    { id: 'p2', updatedAt: T3 }, // edited after deletion @T2 -> survives
  ];
  const plan = planDeletions(['p1', 'p2', 'p3'], Date.parse(T2), cloud);
  assert.deepEqual(plan.deleteIds.sort(), ['p1', 'p3']);
  assert.deepEqual(plan.keepIds, ['p2']);
  // Legacy payload without deletedAt: unconditional (old behaviour).
  const legacy = planDeletions(['p2'], 0, cloud);
  assert.deepEqual(legacy.deleteIds, ['p2']);
});

test('H5: payroll payments union by id, employees stay local-wins', () => {
  const local = {
    employees: [{ id: 'e1', name: 'Local' }],
    payments: [{ id: 'pay1', amount: 100, date: T0 }],
    adjustments: [],
  };
  const cloud = {
    employees: [{ id: 'e1', name: 'Cloud' }, { id: 'e2', name: 'DeletedLocally' }],
    payments: [
      { id: 'pay1', amount: 100, date: T0 },
      { id: 'pay2', amount: 200, date: T1 },
    ],
    adjustments: [{ id: 'adj1', amount: 50, date: T1 }],
  };
  const merged = mergePayrollSingleton(local, cloud);
  assert.deepEqual(merged.payments.map((p) => p.id).sort(), ['pay1', 'pay2'],
    'payment from other device not erased');
  assert.deepEqual(merged.adjustments.map((a) => a.id), ['adj1']);
  assert.deepEqual(merged.employees.map((e) => e.id), ['e1'], 'employee deletion sticks');
});

test('H5: prepare stamps only changed records, keeps base ts for unchanged', () => {
  const baseItems = [
    { id: 'p1', name: 'A', currentStock: 10, updatedAt: T0 },
    { id: 'p2', name: 'B', currentStock: 5, updatedAt: T0 },
  ];
  const base = new Map(baseItems.map((i) => [i.id, baseEntryFor('products', i)]));
  const snapshot = [
    { id: 'p1', name: 'A2', currentStock: 10, updatedAt: T0 }, // changed
    { id: 'p2', name: 'B', currentStock: 5 }, // unchanged, stamp lost in cache
    { id: 'p3', name: 'C', currentStock: 1 }, // new, whole-collection mode
  ];
  const prepared = prepareItemsForSave(snapshot, base, T1, 'collection');
  assert.equal(prepared[0].updatedAt, T1, 'changed record stamped at edit time');
  assert.equal(prepared[1].updatedAt, T0, 'unchanged record keeps base ts, cannot outrank cloud edits');
  assert.equal(prepared[2].updatedAt, undefined, 'unknown snapshot record left old (missing = old)');

  // Record-batch mode: explicitly changed legacy record gets stamped.
  const batch = prepareItemsForSave([{ id: 'pur1', totalAmount: 500 }], undefined, T1, 'records');
  assert.equal(batch[0].updatedAt, T1);
  // ...but an existing older stamp is kept so newer cloud edits win.
  const batch2 = prepareItemsForSave(
    [{ id: 'p1', currentStock: 15, updatedAt: T0 }],
    undefined,
    T1,
    'records'
  );
  assert.equal(batch2[0].updatedAt, T0);

  // serializeBase carries guard values for queued replay.
  const payloadBase = serializeBase(base, ['p1', 'missing']);
  assert.equal(payloadBase.p1.ts, Date.parse(T0));
  assert.deepEqual(payloadBase.p1.guards, { currentStock: 10 });
  assert.ok(payloadBase.p1.fields.name, 'per-field base hashes carried for field merge');
  assert.equal(payloadBase.missing, undefined);
});

test('H5: mergeTombstones dedupes keeping latest deletion', () => {
  const merged = mergeTombstones([
    [{ collection: 'sales', recordId: 's1', deletedAt: T1 }],
    [
      { collection: 'sales', recordId: 's1', deletedAt: T2 },
      { collection: 'products', recordId: 'p1', deletedAt: T0 },
    ],
  ]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((t) => t.recordId === 's1').deletedAt, T2);
});

test('H4/H5: two queued purchases replay without double-applying stock delta', () => {
  // Base stock 10 @T0. Offline purchase A +5 (local 15), then
  // purchase B +4 (local 19). Both queued with base @T0.
  const baseRecord = { id: 'p1', currentStock: 10, updatedAt: T0 };
  const payloadBase = serializeBase(
    new Map([['p1', baseEntryFor('products', baseRecord)]]),
    ['p1']
  );
  // A replays first against cloud stock 10 -> 15, base updates.
  const cloudAfterA = [{ id: 'p1', currentStock: 10, updatedAt: T0 }];
  const mergeA = mergeRecordsForSave(
    'products',
    [{ id: 'p1', currentStock: 15, updatedAt: T1 }],
    cloudAfterA,
    payloadBase,
    []
  );
  assert.equal(mergeA.mergedById.get('p1').currentStock, 15);
  // Device base now reflects A. B's stale payload base (@T0)
  // must be refreshed from it, or B would add A+B again (24).
  const currentBase = serializeBase(
    new Map([['p1', baseEntryFor('products', mergeA.mergedById.get('p1'))]]),
    ['p1']
  );
  const refreshed = refreshPayloadBase(payloadBase, currentBase);
  const mergeB = mergeRecordsForSave(
    'products',
    [{ id: 'p1', currentStock: 19, updatedAt: T2 }],
    [{ id: 'p1', currentStock: 15, updatedAt: T1 }],
    refreshed,
    []
  );
  assert.equal(mergeB.mergedById.get('p1').currentStock, 19, 'A delta applied exactly once');
  // An empty current base leaves the payload base untouched.
  assert.deepEqual(refreshPayloadBase(payloadBase, {}), payloadBase);
});

// ---------- H6: strict FIFO + void tombstone ----------

test('H6: failed op blocks all later ops (void cannot jump its create)', async () => {
  const ops = [
    { opId: 'create_sale', operationType: 'CREATE_SALE' },
    { opId: 'void_sale', operationType: 'COLLECTION_SAVE' },
    { opId: 'next_sale', operationType: 'CREATE_SALE' },
  ];
  const attempted = [];
  const result = await runStrictFifo(ops, async (op) => {
    attempted.push(op.opId);
    if (op.opId === 'create_sale') throw new Error('network down');
    return 'synced';
  });
  assert.deepEqual(attempted, ['create_sale'], 'later ops not attempted after failure');
  assert.equal(result.failedOp.opId, 'create_sale');
  assert.deepEqual(result.blocked.map((o) => o.opId), ['void_sale', 'next_sale']);
  assert.deepEqual(result.completed, []);
});

test('H6: dropped (permanent refusal) ops do not block the queue', async () => {
  const ops = [{ opId: 'a' }, { opId: 'b' }, { opId: 'c' }];
  const attempted = [];
  const result = await runStrictFifo(ops, async (op) => {
    attempted.push(op.opId);
    return op.opId === 'a' ? 'dropped' : 'synced';
  });
  assert.deepEqual(attempted, ['a', 'b', 'c']);
  assert.equal(result.failedOp, null);
  assert.equal(result.completed.length, 3);
});

test('H6: void tombstone blocks CREATE_SALE retry recreating the sale', () => {
  // Sale created offline @T0, CREATE_SALE queued. Voided @T1
  // (tombstone). Retry of the create must be recognised as
  // tombstoned using the sale/op origin time.
  const tombstones = [{ collection: 'sales', recordId: 'sale1', deletedAt: T1 }];
  const sale = { id: 'sale1', total: 100, date: T0 };
  const opTs = recordTs(sale) || Date.parse(T0);
  assert.equal(isTombstoned(tombstones, 'sales', sale.id, opTs), true);
  // A different sale is unaffected.
  assert.equal(isTombstoned(tombstones, 'sales', 'sale2', opTs), false);
});

// ---------- Wiring: the services actually use these rules ----------

test('H4-H6 wiring in sync services', () => {
  const offline = read('src/services/offlineDb.ts');
  assert.match(offline, /mergeQueuedCollectionOp/);
  assert.match(offline, /putTombstones/);
  assert.match(offline, /DB_VERSION = 5/);
  const queue = read('src/services/syncQueueService.ts');
  assert.match(queue, /runStrictFifo/);
  assert.match(queue, /isCreateTombstoned/);
  assert.match(queue, /sortKey/);
  // The old skip-past-failure loop must be gone.
  assert.doesNotMatch(queue, /anyFailed = true;\s*\n\s*const errMsg/);
  const cloud = read('src/services/cloudSyncService.ts');
  assert.match(cloud, /mergeRecordsForSave/);
  assert.match(cloud, /prepareOriginSave/);
  assert.match(cloud, /planDeletions/);
  assert.match(cloud, /filterTombstoned/);
  const db = read('src/services/supabaseDbService.ts');
  assert.match(db, /recordUpdatedAt/);
  assert.match(db, /fetchCloudTombstones/);
  assert.match(db, /'__tombstones'/);
  // Payment number untouched (standing guard).
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});
