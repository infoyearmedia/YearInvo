import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('protected keeper accounts defined and guarded everywhere', () => {
  const lib = read('src/lib/supabase.ts');
  assert.match(lib, /PROTECTED_ACCOUNT_EMAILS = \['yearinvo@gmail\.com', 'info\.yearmedia@gmail\.com'\]/);
  assert.match(lib, /isProtectedAccountEmail/);

  const svc = read('src/services/supabaseDbService.ts');
  assert.match(svc, /isProtectedAccountEmail\(targetEmail\)/);
  assert.match(svc, /owner_delete_user/);
  assert.match(svc, /store_records'\)\.delete\(\)\.eq\('owner_id', userId\)/);
  assert.match(svc, /subscription_requests'\)\.delete\(\)\.eq\('user_id', userId\)/);

  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /isProtectedAccountEmail\(target\.email\)/);

  const ui = read('src/components/owner/OwnerDashboard.tsx');
  assert.match(ui, /!isProtectedAccountEmail\(u\.email\)/);
  assert.match(ui, /deleteConfirmEmail\.trim\(\)\.toLowerCase\(\) !== confirmActionModal\.user\.email/);
});

test('RPC migration re-checks owner, keepers, confirm email, auth delete', () => {
  const sql = read('supabase/migration-2027-01-02-owner-delete-user.sql');
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /caller_email <> 'yearinvo@gmail\.com'/);
  assert.match(sql, /\('yearinvo@gmail\.com', 'info\.yearmedia@gmail\.com'\)/);
  assert.match(sql, /confirm email does not match/);
  assert.match(sql, /DELETE FROM auth\.users/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.owner_delete_user\(TEXT, TEXT\) FROM PUBLIC, anon/);
});
