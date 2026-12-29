import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

const loadMfaUtils = async () => {
  const { transformSync } = await import('esbuild');
  const { code } = transformSync(read('src/utils/mfa.ts'), { loader: 'ts', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};

test('2FA step-up decision: only verified factor + aal1 session is challenged', async () => {
  const { needsMfaStepUp } = await loadMfaUtils();
  // Enrolled user, fresh password login (aal1, can reach aal2): challenge.
  assert.equal(needsMfaStepUp({ currentLevel: 'aal1', nextLevel: 'aal2', hasVerifiedFactor: true }), true);
  // Already verified this session: pass.
  assert.equal(needsMfaStepUp({ currentLevel: 'aal2', nextLevel: 'aal2', hasVerifiedFactor: true }), false);
  // No factor enrolled (2FA optional): never challenge.
  assert.equal(needsMfaStepUp({ currentLevel: 'aal1', nextLevel: 'aal1', hasVerifiedFactor: false }), false);
  assert.equal(needsMfaStepUp({ currentLevel: null, nextLevel: null, hasVerifiedFactor: false }), false);
  // Inconsistent/unknown states do not lock the user out.
  assert.equal(needsMfaStepUp({ currentLevel: 'aal1', nextLevel: 'aal1', hasVerifiedFactor: true }), false);
});

test('2FA TOTP code validation: exactly 6 digits', async () => {
  const { isValidTotpCode, normalizeTotpCode } = await loadMfaUtils();
  assert.equal(isValidTotpCode('123456'), true);
  assert.equal(isValidTotpCode('123 456'), true);
  assert.equal(isValidTotpCode('12345'), false);
  assert.equal(isValidTotpCode('1234567'), false);
  assert.equal(isValidTotpCode('12345a'), false);
  assert.equal(isValidTotpCode(''), false);
  assert.equal(normalizeTotpCode('12-34 56'), '123456');
});

test('2FA error mapping: dashboard-disabled and bad code are explained in Bangla + English', async () => {
  const { friendlyMfaError } = await loadMfaUtils();
  const disabledEn = friendlyMfaError('MFA TOTP is not enabled', false);
  assert.match(disabledEn, /Authentication → Multi-Factor Auth/);
  const disabledBn = friendlyMfaError('totp disabled', true);
  assert.match(disabledBn, /Multi-Factor Auth/);
  assert.match(friendlyMfaError('Invalid TOTP code', false), /authenticator app/);
  assert.match(friendlyMfaError('Failed to fetch', true), /ইন্টারনেট/);
  // Unknown errors pass through instead of being swallowed.
  assert.equal(friendlyMfaError('some server detail', false), 'some server detail');
});

test('2FA wiring: Settings enrollment + App gate, AppContext untouched', () => {
  const svc = read('src/services/mfaService.ts');
  assert.match(svc, /supabase\.auth\.mfa\.enroll\(\{\s*factorType: 'totp'/);
  assert.match(svc, /challengeAndVerify/);
  assert.match(svc, /getAuthenticatorAssuranceLevel/);
  assert.match(svc, /listFactors/);
  assert.match(svc, /unenroll/);
  // The TOTP secret must never be logged.
  assert.doesNotMatch(svc, /console\.(log|info|warn|error)/);

  const card = read('src/components/settings/TwoFactorSettings.tsx');
  assert.match(card, /QRCode\.toDataURL\(res\.data\.uri/); // otpauth URI -> existing qrcode lib
  assert.match(card, /isPlatformOwnerEmail/);
  assert.match(card, /strongly recommended for the platform/);
  assert.match(card, /জোরালোভাবে সুপারিশ/);

  const settings = read('src/components/settings/SettingsView.tsx');
  assert.match(settings, /<TwoFactorSettings isBn=\{isBn\} userEmail=\{user\?\.email\} \/>/);

  const app = read('src/App.tsx');
  assert.match(app, /<MfaGate enabled=\{!isDemoMode\}/);
  assert.match(app, /onSignOut=\{logout\}/);

  const gate = read('src/components/auth/MfaGate.tsx');
  assert.match(gate, /navigator\.onLine/); // offline-first: never block offline
  assert.match(gate, /needsStepUp/);

  // No MFA logic leaked into the giant context.
  assert.doesNotMatch(read('src/context/AppContext.tsx'), /auth\.mfa/);
});
