import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

// Boss crash 2026-12-31: rapid deploys (v15->v18 in minutes) left his
// open tab on stale lazy chunks; one-reload-per-2-min guard + SW cache
// purge + once-per-session update guard threw him to the error boundary.
test('stale-chunk recovery survives rapid successive deploys', () => {
  const util = read('src/utils/chunkRecovery.ts');
  assert.match(util, /RELOAD_MAX_IN_WINDOW = 3/);
  assert.doesNotMatch(util, /RELOAD_WINDOW_MS = 2 \* 60 \* 1000/);
  assert.match(util, /element type is invalid/);
  assert.match(util, /unexpected token/);
  const main = read('src/main.tsx');
  assert.doesNotMatch(main, /setItem\('yearinvo_sw_reload', '1'\)/);
  assert.match(main, /yearinvo_sw_reload', String\(Date\.now\(\)\)/);
  const sw = read('public/sw.js');
  assert.match(sw, /\.slice\(0, 2\)/); // keep current + previous cache
  assert.match(sw, /versionOf/);
  const boundary = read('src/components/common/ErrorBoundary.tsx');
  assert.match(boundary, /this\.state\.error\.name/); // diagnostic line
});
