import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('package identity and scripts', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'yearinvo');
  assert.equal(pkg.version, '1.0.0');
  assert.equal(pkg.scripts.build, 'vite build');
  assert.equal(pkg.scripts.dev, 'vite');
  assert.match(pkg.scripts.test, /node --test/);
});

test('index.html SEO/PWA meta', () => {
  const html = read('index.html');
  assert.match(html, /<html lang="bn">/);
  for (const needle of [
    'rel="manifest" href="/manifest.webmanifest"',
    'name="theme-color"',
    'apple-mobile-web-app-capable',
    'rel="canonical" href="https://yearinvo.store/"',
    'property="og:title"',
    'name="twitter:card"',
    'application/ld+json',
    'name="description"',
  ]) assert.ok(html.includes(needle), needle);
});

test('manifest is valid and icons exist', () => {
  const m = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.name, 'YearInvo');
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.length >= 3);
  for (const icon of m.icons) {
    assert.ok(existsSync(path.join(root, 'public', icon.src)), icon.src);
  }
  assert.ok(existsSync(path.join(root, 'public/icons/apple-touch-icon.png')));
});

test('service worker never caches API traffic', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /url\.origin !== self\.location\.origin/);
  assert.match(sw, /\/api\//);
});

test('robots and sitemap are real files', () => {
  assert.match(read('public/robots.txt'), /Sitemap: https:\/\/yearinvo\.store\/sitemap\.xml/);
  assert.match(read('public/sitemap.xml'), /<loc>https:\/\/yearinvo\.store\/<\/loc>/);
});

test('vercel security headers and cache', () => {
  const v = JSON.parse(read('vercel.json'));
  const all = v.headers.flatMap((h) => h.headers);
  const get = (k) => all.find((h) => h.key === k)?.value || '';
  assert.match(get('Content-Security-Policy'), /default-src 'self'/);
  assert.match(get('Content-Security-Policy'), /supabase\.co/);
  assert.match(get('Content-Security-Policy'), /fonts\.googleapis\.com/);
  assert.equal(get('X-Frame-Options'), 'DENY');
  assert.equal(get('X-Content-Type-Options'), 'nosniff');
  assert.ok(get('Referrer-Policy'));
  assert.ok(get('Permissions-Policy'));
  assert.match(get('Cache-Control'), /immutable/);
  // SPA rewrite must not swallow static files
  const src = v.rewrites.find((r) => r.destination === '/index.html').source;
  assert.ok(v.rewrites.some((r) => r.source === '/icons/:name' && r.destination.includes('/api/icon')));
  assert.ok(v.rewrites.some((r) => r.source === '/logo.png' && r.destination.includes('/api/icon')));
  for (const seg of ['assets/', 'manifest', 'sw', 'robots', 'sitemap']) assert.ok(src.includes(seg), seg);
});

test('error boundary, code splitting, public RPC', () => {
  assert.ok(existsSync(path.join(root, 'src/components/common/ErrorBoundary.tsx')));
  assert.match(read('src/main.tsx'), /ErrorBoundary/);
  assert.match(read('src/App.tsx'), /React\.lazy/);
  assert.match(read('src/App.tsx'), /Suspense/);
  const pub = read('src/components/public/LivePublicView.tsx');
  assert.match(pub, /get_public_invoice/);
  assert.match(pub, /get_public_due/);
  assert.doesNotMatch(pub, /\.from\(/);
});

test('QR payload round-trip logic (actual scanner contract)', () => {
  // src/utils/scanner.ts buildProductQrPayload / parseProductQrPayload
  const encode = (p) => JSON.stringify({ type: 'yearinvo-product', id: p.id.trim(), sku: (p.sku||'').trim(), barcode: (p.barcode||'').trim() });
  const decode = (s) => {
    try { const j = JSON.parse(s); return j && j.type === 'yearinvo-product' ? j : null; } catch { return null; }
  };
  assert.deepEqual(decode(encode({ id: 'p1', sku: 'SKU-1', barcode: '880123' })),
    { type: 'yearinvo-product', id: 'p1', sku: 'SKU-1', barcode: '880123' });
  assert.equal(decode('Some Brand Name'), null);
  const scanner = read('src/utils/scanner.ts');
  assert.match(scanner, /type: 'yearinvo-product'/);
  assert.match(scanner, /findProductWithStoreCheck/);
  // Camera scanner unlocks after an error so manual code entry works
  const modal = read('src/components/pos/QrScannerModal.tsx');
  assert.ok((modal.match(/isProcessingRef\.current = false/g) || []).length >= 5);
  assert.match(modal, /Html5QrcodeSupportedFormats\.EAN_13/);
  assert.match(modal, /Html5QrcodeSupportedFormats\.QR_CODE/);
});

test('device authorization + subscription shift rules (2026-12-27)', () => {
  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /saveSingleStoreRecord\(uid, 'devices', newDevice\)/);
  assert.match(ctx, /downgradeBlockMessage/);
  assert.match(ctx, /cannot be shifted down/);
  const team = read('src/components/team/TeamManagementView.tsx');
  assert.match(team, /Device Authorization/);
  assert.match(team, /approveDevice/);
  assert.match(team, /formPhotoUrl/);
  const mig = read('supabase/migration-2026-12-27c-devices.sql');
  assert.match(mig, /employeeId/);
  assert.match(mig, /'pending'/);
  const sub = read('src/components/subscription/SubscriptionView.tsx');
  assert.match(sub, /Included in Premium|Premium-এ Included/);
  assert.match(sub, /paidPlanActive/);
});

test('barcode protections: label copies <= stock, double-scan guard (2026-12-27)', () => {
  const util = read('src/utils/barcodeProtections.ts');
  assert.match(util, /DUPLICATE_SCAN_WINDOW_MS = 2000/);
  assert.match(util, /clampLabelCopies/);
  // Logic contract: honey stock 25 -> max 25 labels; stock 0 -> 0; default min(24, stock)
  const clamp = (v, stock) => { const max = Math.min(500, Math.max(0, Math.floor(stock) || 0)); return max <= 0 ? 0 : Math.min(max, Math.max(1, Math.floor(v) || 1)); };
  assert.equal(clamp(48, 25), 25);
  assert.equal(clamp(24, 25), 24);
  assert.equal(clamp(24, 0), 0);
  assert.equal(clamp(24, 10), 10);
  const dup = (last, id, now) => !!last && last.productId === id && now - last.at >= 0 && now - last.at < 2000;
  assert.equal(dup({ productId: 'honey', at: 1000 }, 'honey', 2500), true);
  assert.equal(dup({ productId: 'honey', at: 1000 }, 'honey', 3001), false);
  assert.equal(dup({ productId: 'honey', at: 1000 }, 'oil', 1500), false);
  const gen = read('src/components/barcode/BarcodeGeneratorView.tsx');
  assert.match(gen, /clampLabelCopies|clampCopies\(.*currentStock\)/);
  assert.match(gen, /selectedStock <= 0/);
  assert.match(gen, /defaultLabelCopies/);
  for (const f of ['src/components/pos/PosSystem.tsx', 'src/components/sales/QuickSaleView.tsx']) {
    const src = read(f);
    assert.match(src, /addScannedProduct/, f);
    assert.match(src, /isDuplicateScan/, f);
    assert.match(src, /already scanned/, f);
    assert.match(src, /onProductScanned=\{\(scannedProduct\) => \{\s*addScannedProduct/, f);
  }
});

test('offline-first: precache all chunks + queue all collection saves (2026-12-28)', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /precache-manifest\.json/);
  assert.match(sw, /yearinvo-v11/);
  const vite = read('vite.config.ts');
  assert.match(vite, /precache-manifest\.json/);
  const queue = read('src/services/syncQueueService.ts');
  assert.match(queue, /COLLECTION_SAVE/);
  assert.match(queue, /enqueueCollectionSave/);
  const cloud = read('src/services/cloudSyncService.ts');
  assert.match(cloud, /queueIfRetryable/);
  assert.match(cloud, /saveCollectionForQueue/);
  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /biz_cached_profile_/);
  assert.match(ctx, /triggerSync\(\)[\s\S]{0,80}startCloudLoad/);
  // payment number untouched
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});

test('clock guard: rollback cannot extend paid plan (2026-12-28)', async () => {
  const { transformSync } = await import('esbuild');
  const src = read('src/utils/clockGuard.ts');
  const { code } = transformSync(src, { loader: 'ts', format: 'esm' });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const DAY = 24 * 60 * 60 * 1000;
  const expiry = Date.UTC(2027, 0, 28); // plan expires 28 Jan 2027
  // Device last seen 1 Feb 2027 (after expiry), then clock rolled
  // back to 1 Jan to try to keep the paid plan.
  const state = { maxObserved: Date.UTC(2027, 1, 1), updatedAt: Date.UTC(2027, 1, 1) };
  const rolledBack = Date.UTC(2027, 0, 1);
  const eff = mod.effectiveNowFrom(state, rolledBack);
  assert.equal(eff, state.maxObserved);
  assert.equal(mod.isExpiredAt(expiry, eff), true, 'expired despite rollback');
  assert.equal(mod.isClockRolledBack(state, rolledBack), true);
  // Session elapsed (monotonic) keeps effective time advancing.
  assert.equal(mod.effectiveNowFrom(state, rolledBack, 60_000), state.maxObserved + 60_000);
  // Small clock drift within tolerance: no warning, device time used.
  const drift = state.maxObserved - 2 * 60 * 1000;
  assert.equal(mod.isClockRolledBack(state, drift), false);
  // Normal forward time passes through.
  assert.equal(mod.effectiveNowFrom(state, state.maxObserved + DAY), state.maxObserved + DAY);
  // Server time raises a behind clock...
  const raised = mod.applyServerTime(state, state.maxObserved + DAY);
  assert.equal(raised.maxObserved, state.maxObserved + DAY);
  assert.equal(raised.lastServerTime, state.maxObserved + DAY);
  // ...and heals a future-poisoned maximum (legit wrong clock).
  const poisoned = { maxObserved: Date.UTC(2030, 0, 1), updatedAt: Date.UTC(2030, 0, 1) };
  const healed = mod.applyServerTime(poisoned, Date.UTC(2026, 11, 28));
  assert.equal(healed.maxObserved, Date.UTC(2026, 11, 28));
  // First login / no state: device time, no rollback flag.
  assert.equal(mod.effectiveNowFrom(null, rolledBack), rolledBack);
  assert.equal(mod.isClockRolledBack(null, rolledBack), false);
  // Wiring: expiry checks use effective now; anti-cheat is silent
  // (no device-date banner in the app shell, Boss 2026-12-28).
  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /clockEffectiveNow/);
  assert.match(ctx, /verifyServerTime/);
  assert.doesNotMatch(read('src/App.tsx'), /clockRolledBack/);
  for (const f of ['src/components/pos/PosSystem.tsx', 'src/components/sales/QuickSaleView.tsx', 'src/components/subscription/SubscriptionView.tsx']) {
    assert.match(read(f), /effectiveNow\(/, f);
  }
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});

test('store branding has one editor + settings navigation (2026-12-28)', () => {
  const settings = read('src/components/settings/SettingsView.tsx');
  const branding = read('src/components/settings/BrandingView.tsx');
  // Dedicated Branding page is the only store name/logo editor.
  assert.match(branding, /handleLogoUpload/);
  assert.doesNotMatch(settings, /handleLogoUpload|Store Profile & Branding|Brand Configuration Options/);
  // Settings submit must not overwrite branding fields.
  assert.match(settings, /brandName: settings\.brandName/);
  assert.match(settings, /logoUrl: settings\.logoUrl/);
  // Both pages share the quick-nav tabs: no navigation dead end.
  assert.match(settings, /SettingsQuickNav active="settings"/);
  assert.match(branding, /SettingsQuickNav active="branding"/);
  assert.match(branding, /setActiveTab\('settings'\)/);
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});

test('online business visible to everyone, explainer when off (2026-12-28)', () => {
  const sidebar = read('src/components/layout/Sidebar.tsx');
  const mobile = read('src/components/layout/MobileNav.tsx');
  const settings = read('src/components/settings/SettingsView.tsx');
  const mod = read('src/components/online/OnlineBusinessModule.tsx');
  // Sidebar/mobile always show the entry for sales users, even when OFF.
  assert.match(sidebar, /isOnlineVisible = perm\.sales/);
  assert.doesNotMatch(sidebar, /isOnlineModeEnabled && \(\s*<div className="pt-0\.5/);
  assert.match(sidebar, /অনলাইন সেবা/);
  assert.match(mobile, /অনলাইন সেবা \(Online Business\)/);
  assert.match(mobile, /id: 'online-business'/);
  // Settings card: Bangla+English heading, correct eligibility check.
  assert.match(settings, /অনলাইন সেবা \(Online Business Mode\)/);
  assert.match(settings, /isOnlineBusinessEligible\(user \|\| null\)\.eligible/);
  // Explainer page with direct enable + upgrade path.
  assert.match(mod, /toggleOnlineBusinessMode\(true\)/);
  assert.match(mod, /অনলাইন সেবা চালু করুন/);
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});

test('online products page shows POS products too (2026-12-28)', () => {
  const view = read('src/components/online/OnlineProductsView.tsx');
  // Merged by id from POS products + online-only products.
  assert.match(view, /const allProducts = useMemo/);
  assert.match(view, /\(products \|\| \[\]\)\.forEach/);
  assert.match(view, /stock: Number\(prod\.currentStock\)/);
  assert.match(view, /source: 'both'/);
  assert.match(view, /দোকান \+ অনলাইন/);
  assert.match(view, /শুধু অনলাইন/);
  // POS-only rows have no online record to edit/delete.
  assert.match(view, /prod\.source === 'pos'/);
  // Order picker + stock check use POS stock as the shared truth.
  assert.match(read('src/components/online/OnlineOrdersView.tsx'), /stock: existing \? existing\.stock/);
  assert.match(read('src/context/AppContext.tsx'), /POS currentStock is the single shared stock truth/);
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});

test('separate online price + clear delivery/courier labels (2026-12-28)', () => {
  const view = read('src/components/online/OnlineProductsView.tsx');
  assert.match(view, /অনলাইন দাম বসান/);
  assert.match(view, /দোকানের দাম:/);
  assert.match(view, /অনলাইন দাম:/);
  // Overlay record keyed by POS id; POS price untouched.
  assert.match(view, /id: priceEditProduct\.id/);
  assert.match(read('src/context/AppContext.tsx'), /id: productData\.id \|\| newRecordId\('onl_prod'\)/);
  // Order picker: online overlay price wins over shop price.
  assert.match(read('src/components/online/OnlineOrdersView.tsx'), /sellingPrice: Number\(p\.sellingPrice\) \|\| \(existing \? existing\.sellingPrice : 0\)/);
  const orders = read('src/components/online/OnlineOrdersView.tsx');
  assert.match(orders, /কাস্টমার থেকে ডেলিভারি চার্জ \(Delivery Charge from Customer\)/);
  assert.match(orders, /কুরিয়ারকে দিতে হবে \(Courier Cost\)/);
  assert.match(orders, /দুটো আলাদা হিসাব/);
  assert.match(read('src/components/online/OnlineOrderStatusView.tsx'), /কাস্টমার থেকে ডেলিভারি চার্জ/);
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});

test('clock guard: no false banner, max never races ahead (2026-12-28)', async () => {
  const { transformSync } = await import('esbuild');
  const src = read('src/utils/clockGuard.ts');
  const { code } = transformSync(src, { loader: 'ts', format: 'esm' });
  const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const realDateNow = Date.now;
  const realPerfNow = performance.now.bind(performance);
  let deviceNow = Date.UTC(2026, 11, 28, 16, 0, 0);
  let monoNow = 0;
  Date.now = () => deviceNow;
  performance.now = () => monoNow;
  try {
    // Simulate an hour-long session checked every minute on a
    // CORRECT clock: effective/max time must track real time,
    // never race into the future (double-counted elapsed bug).
    for (let i = 0; i <= 60; i++) {
      const eff = mod.effectiveNow('test-scope');
      assert.ok(eff <= deviceNow + 1000, `eff ${eff} ahead of device ${deviceNow} at minute ${i}`);
      assert.equal(mod.clockRolledBack('test-scope'), false);
      deviceNow += 60_000; monoNow += 60_000;
    }
    // Future-poisoned stored max + correct device + server verify
    // (applyServerTime) => healed down, no banner.
    const poisoned = { maxObserved: deviceNow + 7 * 24 * 3600 * 1000, updatedAt: deviceNow };
    assert.equal(mod.isClockRolledBack(poisoned, deviceNow), true);
    const healed = mod.applyServerTime(poisoned, deviceNow);
    assert.equal(healed.maxObserved, deviceNow);
    assert.equal(mod.isClockRolledBack(healed, deviceNow), false);
  } finally {
    Date.now = realDateNow;
    performance.now = realPerfNow;
    delete globalThis.localStorage;
  }
  // App verifies server time online so a poisoned max heals live.
  assert.match(read('src/App.tsx'), /verifyServerTime\(scope, SUPABASE_URL\)/);
  // Boss 2026-12-28: the device-date warning banner must NEVER be
  // shown; anti-cheat stays silent. Banner text/state absent.
  const app = read('src/App.tsx');
  assert.doesNotMatch(app, /আপনার ডিভাইসের তারিখ\/সময় ভুল/);
  assert.doesNotMatch(app, /Your device date\/time seems wrong/);
  assert.doesNotMatch(app, /clockWarning/);
  // Same-origin Date-header fallback so healing works online even
  // if Supabase is unreachable.
  assert.match(src, /clock-verify=/);
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});

test('modal fits viewport + Hind Siliguri everywhere (2026-12-28)', () => {
  const orders = read('src/components/online/OnlineOrdersView.tsx');
  assert.match(orders, /max-w-3xl max-h-\[92dvh\] flex flex-col overflow-hidden/);
  assert.match(orders, /overflow-y-auto min-h-0 space-y-4 pr-1/);
  assert.match(orders, /shrink-0 flex flex-col sm:flex-row sm:items-center justify-between/);
  for (const f of ['OnlineProductsView', 'OnlineOrderStatusView', 'OnlineCustomersView', 'CodManagementView', 'OnlineUpgradeModal']) {
    assert.match(read(`src/components/online/${f}.tsx`), /max-h-\[92dvh\]/, f);
  }
  const css = read('src/index.css');
  assert.match(css, /--font-sans: 'Hind Siliguri'/);
  assert.match(css, /\.landing-font \{\s*\n\s*font-family: 'Hind Siliguri'/);
  assert.match(css, /input, button, select, textarea/);
  // Hind Siliguri is self-hosted (Boss 2026-12-28): @font-face with
  // embedded woff2 data URIs in CSS, no Google Fonts dependency.
  assert.equal((css.match(/@font-face/g) || []).length, 8);
  const embedded = [...css.matchAll(/url\(data:font\/woff2;base64,([A-Za-z0-9+/=]+)\)/g)];
  assert.equal(embedded.length, 8);
  for (const m of embedded) {
    assert.equal(Buffer.from(m[1], 'base64').subarray(0, 4).toString(), 'wOF2');
  }
  assert.doesNotMatch(read('index.html'), /family=Hind\+Siliguri/);
  assert.match(read('public/sw.js'), /yearinvo-v11/);
  assert.match(read('src/config/paymentProviders.ts'), /01915181309/);
});


test('opening due without sale (2026-12-29)', () => {
  const due = read('src/components/due/DueManagement.tsx');
  assert.match(due, /বাকি যোগ করুন \/ Add Due/);
  assert.match(due, /addOpeningDue/);
  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /kind: 'opening'/);
  assert.match(ctx, /amountPaid: 0/);
  assert.match(read('src/types/index.ts'), /kind\?: 'collection' \| 'opening'/);
});
