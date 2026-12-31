import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=(p)=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('device notifications: real alerts, dedupe, permission gate',()=>{
  const util=read('src/utils/deviceNotifications.ts');
  assert.match(util,/requestPermission/);
  assert.match(util,/showNotification/);
  assert.match(util,/priority === 'critical' \|\| n\.priority === 'warning'/);
  assert.match(util,/MAX_DEVICE_NOTIFICATIONS_PER_BATCH = 3/);
  const header=read('src/components/layout/Header.tsx');
  assert.match(header,/ফোনে নোটিফিকেশন চালু করুন/);
  assert.match(header,/selectDeviceAlerts\(notifications, loadSeenDeviceNotifIds\(\)\)/);
  assert.match(read('public/sw.js'),/notificationclick/);
});

test('three-dot bottom download app + no language/currency easy access',()=>{
  const header=read('src/components/layout/Header.tsx');
  assert.match(header,/অ্যাপস ডাউনলোড করুন/);
  assert.match(header,/__yearinvoInstallPrompt/);
  assert.doesNotMatch(header,/LanguageSelector/);
  assert.doesNotMatch(header,/SUPPORTED_LANGUAGE_CURRENCY_PAIRS/);
  // Settings keeps both selectors
  const settings=read('src/components/settings/SettingsView.tsx');
  assert.match(settings,/formData\.language/);
  assert.match(settings,/formData\.currency/);
  assert.match(read('src/App.tsx'),/__yearinvoInstallPrompt = e/);
});
