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
  assert.match(css, /height: calc\(100dvh - var\(--app-top-offset, 0px\)\) !important/);
  assert.match(css, /\.fixed\.inset-0\.z-50/);
  assert.match(css, /max-height: 100% !important/);
  assert.match(css, /overflow-y: auto !important/);
});
