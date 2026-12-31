import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('owner alerts: new account + subscription/payment request synthesized for platform owner', () => {
  const svc = read('src/services/notificationService.ts');
  assert.match(svc, /buildPlatformOwnerAlerts/);
  assert.match(svc, /owner_new_user_\$\{u\.id\}/);
  assert.match(svc, /owner_sub_req_\$\{r\.id\}/);
  assert.match(svc, /নতুন অ্যাকাউন্ট খুলেছে/);
  assert.match(svc, /সাবস্ক্রিপশন পেমেন্ট রিকোয়েস্ট এসেছে/);
  assert.match(svc, /সাবস্ক্রিপশন রিকোয়েস্ট এসেছে/);
  assert.match(svc, /yearinvo@gmail\.com/); // owner never alerts about self
  assert.match(svc, /r\.status === 'pending'/);
  assert.match(svc, /priority: 'warning'/); // device-notification eligible
  assert.match(svc, /linkTab: 'owner'/);
  // dedupe by id when durable row + live alert both arrive
  assert.match(svc, /const byId = new Map<string, AppNotification>\(\)/);
});

test('owner alerts wired: bell, live poll/realtime, owner panel tab, section click', () => {
  const ctx = read('src/context/AppContext.tsx');
  assert.match(ctx, /buildPlatformOwnerAlerts\(allUsers, subscriptionRequests, readNotificationIds\)/);
  assert.match(ctx, /owner_notifications_changes/);
  assert.match(ctx, /fetchNotificationsFromCloud\(user\.id, user\.id\)/);
  const header = read('src/components/layout/Header.tsx');
  assert.match(header, /ownerSectionForNotification/);
  assert.match(header, /yearinvo-owner-section/);
  const owner = read('src/components/owner/OwnerDashboard.tsx');
  assert.match(owner, /'notifications'/);
  assert.match(owner, /ওনার নোটিফিকেশন/);
  assert.match(owner, /unreadOwnerAlerts/);
  assert.match(read('src/types/index.ts'), /\| 'platform'/);
});

test('owner alerts: durable DB trigger migration with same dedupe ids', () => {
  const sql = read('supabase/migration-2026-12-31-owner-notifications.sql');
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /AFTER INSERT ON public\.users/);
  assert.match(sql, /AFTER INSERT ON public\.subscription_requests/);
  assert.match(sql, /'owner_new_user_' \|\| NEW\.id/);
  assert.match(sql, /'owner_sub_req_' \|\| NEW\.id/);
  assert.match(sql, /ON CONFLICT \(owner_id, id\) DO NOTHING/);
  assert.match(sql, /lower\(email\) = 'yearinvo@gmail\.com'/);
});
