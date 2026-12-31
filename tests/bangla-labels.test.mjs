import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Boss: Bangla UI must not be too pure — common English terms people use
// (Category, Stock, POS, Quick Sale, Customer, Supplier...) stay.
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
const all = walk('src').map((f) => readFileSync(f, 'utf8')).join('\n');

test('awkward pure-Bangla labels are gone from UI source', () => {
  for (const bad of ['শ্রেণি','শ্রেণী','গ্রাহক','সরবরাহকারী','মজুদ','মজুত','বকেয়া','পণ্য','বিজ্ঞপ্তি','ব্যবস্থাপনা','পিওএস','কিউআর','ব্যক্তিগত খাতা','অনলাইন সেবা','মেয়াদোত্তীর্ণ','চেহারা','বিপারচেজ']) {
    assert.ok(!all.includes(bad), `still contains ${bad}`);
  }
});

test('common terms are used in Bangla nav', () => {
  const tr = readFileSync('src/i18n/translations.ts', 'utf8');
  for (const good of ["navCategories: 'ক্যাটাগরি'","navProducts: 'প্রোডাক্ট'","navCustomers: 'কাস্টমার'","navSuppliers: 'সাপ্লায়ার'","navStock: 'স্টক ম্যানেজমেন্ট'","navPos: 'POS ও সেল'","navQuickSale: 'কুইক সেল'","navBarcode: 'বারকোড ও QR কোড'","navDue: 'বাকি খাতা'","navSettings: 'সেটিংস'","navDashboard: 'ড্যাশবোর্ড'"]) {
    assert.ok(tr.includes(good), `missing ${good}`);
  }
});
