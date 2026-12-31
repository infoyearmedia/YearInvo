import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const idx = (s, id) => s.indexOf(`id: '${id}'`);

for (const file of ['src/components/layout/Sidebar.tsx', 'src/components/layout/MobileNav.tsx']) {
  test(`${file}: profit/expired prominent, capital..purchase at very bottom`, () => {
    const s = read(file);
    // Profit & Loss + Expired above the bottom group and above settings/about
    assert.ok(idx(s, 'reports') > -1 && idx(s, 'reports') < idx(s, 'settings'));
    assert.ok(idx(s, 'expired') > idx(s, 'reports') && idx(s, 'expired') < idx(s, 'settings'));
    // Bottom group order, after about (very bottom)
    const bottom = ['capital-investment', 'expenses', 'personal-ledger', 'suppliers', 'purchases'];
    assert.ok(idx(s, bottom[0]) > idx(s, 'about'), 'bottom group after about');
    for (let i = 1; i < bottom.length; i++) {
      assert.ok(idx(s, bottom[i]) > idx(s, bottom[i - 1]), `${bottom[i]} after ${bottom[i - 1]}`);
    }
    assert.match(s, /bottomMenuItems/);
  });
}
