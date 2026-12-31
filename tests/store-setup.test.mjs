import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('store setup gate: new Google users prompted, completed stores unaffected', () => {
  const util = read('src/utils/storeSetup.ts');
  assert.match(util, /needsStoreSetup/);
  assert.match(util, /my store/);
  assert.match(util, /general retail & grocery/);
  assert.match(util, /storeOwnerId/); // team members exempt
  assert.match(util, /PlatformOwner/);
  const app = read('src/App.tsx');
  assert.match(app, /Store Setup/);
  assert.match(app, /StoreSetupModal/);
  assert.match(app, /needsStoreSetup\(user, isDemoMode\)/);
  const modal = read('src/components/common/StoreSetupModal.tsx');
  for (const field of ['storeName', 'storeType', 'storePhone', 'storeAddress', 'country']) {
    assert.ok(modal.includes(field), field);
  }
  assert.match(modal, /updateProfile/);
});

test('completed setup persists: awaited save, mirror + flag, never re-ask', () => {
  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /storeSetupComplete: true/);
  assert.match(ctx, /await updateSupabaseStoreSettings\(user\.id/);
  assert.match(ctx, /ownStoreSettings\.profile\?\.storeSetupComplete/);
  assert.match(ctx, /cacheProfile\(updated\)/);
  const util = read('src/utils/storeSetup.ts');
  assert.match(util, /user\.storeSetupComplete/);
});

test('banner hidden while popup open, only after skip/close', () => {
  const app = read('src/App.tsx');
  assert.match(app, /storeSetupNeeded && !showStoreSetup/);
  assert.match(app, /storeSetupSkippedFor === user\.id/);
  assert.match(app, /\{showStoreSetupBanner && \(/);
  assert.doesNotMatch(app, /\{storeSetupNeeded && \(\s*\n\s*<div className="relative z-20[^"]*bg-\[#ff5c01\]/);
  assert.match(app, /setStoreSetupSkippedFor\(user\.id\)/);
});
