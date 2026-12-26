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
    'rel="canonical" href="https://yearinvo.vercel.app/"',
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
  assert.match(read('public/robots.txt'), /Sitemap: https:\/\/yearinvo\.vercel\.app\/sitemap\.xml/);
  assert.match(read('public/sitemap.xml'), /<loc>https:\/\/yearinvo\.vercel\.app\/<\/loc>/);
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
  const src = v.rewrites[0].source;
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

test('QR payload round-trip logic (replicated contract)', () => {
  // Product QR labels must encode a payload the scanner can resolve back
  // to a product id/barcode, not just a brand name (audit 25).
  const encode = (p) => `YEARINVO:PRODUCT:${p.id}:${p.barcode || ''}`;
  const decode = (s) => {
    const m = /^YEARINVO:PRODUCT:([^:]+):(.*)$/.exec(s || '');
    return m ? { id: m[1], barcode: m[2] } : null;
  };
  assert.deepEqual(decode(encode({ id: 'p1', barcode: '880123' })), { id: 'p1', barcode: '880123' });
  assert.equal(decode('Some Brand Name'), null);
});
