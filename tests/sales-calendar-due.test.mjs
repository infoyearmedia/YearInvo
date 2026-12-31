import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
test('sales calendar shows per-day due given and collected', () => {
  const v = read('src/components/sales/SalesCalendarView.tsx');
  assert.match(v, /dueCollections/);
  assert.match(v, /dueGiven \+= Number\(s\.dueAmount\)/); // due from sales
  assert.match(v, /c\.kind === 'opening'/); // manual due
  assert.match(v, /dueCollected \+= Number\(c\.amountPaid\)/); // collections
  assert.match(v, /c\.type !== 'customer'/); // supplier excluded
  assert.match(v, /মাসে বাকি দেওয়া/);
  assert.match(v, /মাসে বাকি আদায়/);
  assert.match(v, /বাকি:/);
  assert.match(v, /আদায়:/);
});
test('sales history shows paid and due per sale', () => {
  const v = read('src/components/sales/SalesHistoryView.tsx');
  assert.match(v, /পরিশোধিত/);
  assert.match(v, /sale\.paidAmount/);
  assert.match(v, /sale\.dueAmount/);
  assert.match(v, /colSpan=\{9\}/);
});
