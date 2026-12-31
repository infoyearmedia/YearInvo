import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('auto print: default off, per store/device, settings toggle, prints once', () => {
  const util = read('src/utils/autoPrint.ts');
  assert.match(util, /biz_auto_print_/);
  assert.match(util, /=== '1'/); // default off unless explicitly on
  const settings = read('src/components/settings/SettingsView.tsx');
  assert.match(settings, /Auto Print/);
  assert.match(settings, /setAutoPrintEnabled\(storeOwnerId/);
  const modal = read('src/components/sales/QuickReceiptModal.tsx');
  assert.match(modal, /isAutoPrintEnabled\(storeOwnerId\)/);
  assert.match(modal, /printThermalReceipt\(sale/);
  assert.match(modal, /autoPrintedFor\.current === sale\.id/); // once only
  // Sales history receipt view must not auto-print
  const receipt = read('src/components/pos/ReceiptModal.tsx');
  assert.doesNotMatch(receipt, /isAutoPrintEnabled/);
});
