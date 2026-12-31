import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
test('modals fit below banners/header, never under them', () => {
  const app = read('src/App.tsx');
  assert.match(app, /--app-top-offset/);
  assert.match(app, /topStackRef/);
  assert.match(app, /ResizeObserver/);
  const css = read('src/index.css');
  assert.match(css, /top: var\(--app-top-offset, 0px\) !important/);
  assert.match(css, /height: calc\(100dvh - var\(--app-top-offset, 0px\) - var\(--app-bottom-offset, 0px\)\) !important/);
  assert.match(css, /\.fixed\.inset-0\.z-50/);
  assert.match(css, /max-height: 100% !important/);
  assert.match(css, /overflow-y: auto !important/);
});
test('product modal Save footer pinned, placeholder professional', () => {
  const pm = read('src/components/products/ProductModal.tsx');
  assert.match(pm, /modal-flex-card/);
  assert.match(pm, /min-h-0 flex-1 space-y-5 overflow-y-auto/);
  assert.match(pm, /shrink-0 items-center justify-end[\s\S]*safe-area-inset-bottom/);
  assert.doesNotMatch(pm, /max-h-\[80vh\]/);
  assert.match(pm, /প্রোডাক্টের নাম লিখুন/);
  assert.doesNotMatch(pm, /খাঁটি মধুর জার/);
  const ss = read('src/components/common/StoreSetupModal.tsx');
  assert.match(ss, /modal-flex-card/);
  assert.doesNotMatch(ss, /max-h-\[70vh\]/);
  const css = read('src/index.css');
  assert.match(css, /\.modal-flex-card/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
});
test('all modals stay inside mobile frame', () => {
  const css = read('src/index.css');
  assert.match(css, /max-height: calc\(100dvh - var\(--app-top-offset, 0px\) - var\(--app-bottom-offset, 0px\) - 9rem\) !important/);
  assert.match(css, /max-width: calc\(100vw - 1rem\)/);
});
test('product image: no URL input, brand hidden on mobile', () => {
  const pm = read('src/components/products/ProductModal.tsx');
  assert.doesNotMatch(pm, /isUrlInputOpen|customUrlInput|ছবি \/ ড্রাইভ লিংক/);
  assert.match(pm, /uploadFromDevice/);
  assert.match(pm, /My Image Drive/);
  assert.match(pm, /hidden p-4 rounded-2xl sm:block/);
});

test('modals end above mobile bottom Home nav', () => {
  const nav = read('src/components/layout/MobileNav.tsx');
  assert.match(nav, /--app-bottom-offset/);
  assert.match(nav, /bottomBarRef/);
  assert.match(nav, /offsetHeight/);
  assert.match(nav, /window\.innerWidth < 1024/);
  const css = read('src/index.css');
  assert.match(css, /bottom: var\(--app-bottom-offset, 0px\) !important/);
});
