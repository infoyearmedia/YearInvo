import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCustomerDueLedger } from '../src/utils/dueLedger.ts';

const cust = { id: 'c1', name: 'Rahim', phone: '01700000000', dueAmount: 700 };
const sales = [
  { id: 's1', invoiceNo: 'INV-1', customerId: 'c1', customerName: 'Rahim', total: 1000, paidAmount: 400, dueAmount: 600, date: '2026-12-02T10:00:00Z' },
  { id: 's2', invoiceNo: 'INV-2', customerId: 'c2', customerName: 'Other', total: 500, paidAmount: 0, dueAmount: 500, date: '2026-12-03T10:00:00Z' },
  { id: 's3', invoiceNo: 'INV-3', customerId: 'c1', customerName: 'Rahim', total: 300, paidAmount: 300, dueAmount: 0, date: '2026-12-04T10:00:00Z' },
];
const collections = [
  { id: 'd1', type: 'customer', entityId: 'c1', entityName: 'Rahim', kind: 'opening', originalAmount: 500, amountPaid: 0, previousDue: 0, remainingDue: 500, date: '2026-12-01', paymentMethod: 'Opening', note: 'আগের বাকি' },
  { id: 'd2', type: 'customer', entityId: 'c1', entityName: 'Rahim', kind: 'collection', amountPaid: 400, previousDue: 1100, remainingDue: 700, date: '2026-12-05T10:00:00Z', paymentMethod: 'bKash/Mobile' },
  { id: 'd3', type: 'supplier', entityId: 'c1', entityName: 'Rahim', amountPaid: 999, previousDue: 999, remainingDue: 0, date: '2026-12-06', paymentMethod: 'Cash' },
];

test('ledger is chronological with running balance', () => {
  const l = buildCustomerDueLedger(cust, sales, collections);
  assert.deepEqual(l.entries.map((e) => e.kind), ['opening', 'sale', 'payment']);
  assert.deepEqual(l.entries.map((e) => e.amount), [500, 600, -400]);
  assert.deepEqual(l.entries.map((e) => e.balance), [500, 1100, 700]);
  assert.equal(l.entries[1].invoiceNo, 'INV-1');
  assert.equal(l.entries[2].paymentMethod, 'bKash/Mobile');
  assert.equal(l.totalAdded, 1100);
  assert.equal(l.totalPaid, 400);
  assert.equal(l.ledgerBalance, 700);
  assert.equal(l.difference, 0);
});

test('legacy due without entries shows difference', () => {
  const l = buildCustomerDueLedger({ ...cust, dueAmount: 900 }, [], []);
  assert.equal(l.entries.length, 0);
  assert.equal(l.difference, 900);
});

test('opening due carries product + note into ledger', () => {
  const cols = [
    { id: 'd9', type: 'customer', entityId: 'c1', entityName: 'Rahim', kind: 'opening', originalAmount: 1500, amountPaid: 0, previousDue: 0, remainingDue: 1500, date: '2026-12-10', paymentMethod: 'Opening Due', note: 'ঈদের আগে দেবে', productId: 'p1', productName: 'চাল ২৫ কেজি', productQty: 2, productUnitPrice: 750 },
  ];
  const l = buildCustomerDueLedger({ ...cust, dueAmount: 1500 }, [], cols);
  assert.equal(l.entries.length, 1);
  assert.equal(l.entries[0].productName, 'চাল ২৫ কেজি');
  assert.equal(l.entries[0].productQty, 2);
  assert.equal(l.entries[0].productUnitPrice, 750);
  assert.equal(l.entries[0].note, 'ঈদের আগে দেবে');
  assert.equal(l.entries[0].amount, 1500);
});
