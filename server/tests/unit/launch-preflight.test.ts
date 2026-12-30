import fs from 'node:fs';
import crypto from 'node:crypto';
import webPush from 'web-push';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const repository = path.resolve(__dirname, '../../..');
let temp: string;
beforeEach(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'blessp-launch-check-'));
  for (const dir of ['scripts', 'config', 'client/src/i18n/locales']) fs.mkdirSync(path.join(temp, dir), { recursive: true });
  fs.copyFileSync(path.join(repository, 'scripts/check-launch.cjs'), path.join(temp, 'scripts/check-launch.cjs'));
  fs.copyFileSync(path.join(repository, 'config/launch.example.json'), path.join(temp, 'config/launch.example.json'));
  for (const lang of ['fr', 'en']) fs.writeFileSync(path.join(temp, `client/src/i18n/locales/${lang}.json`), '{}');
});
afterEach(() => fs.rmSync(temp, { recursive: true, force: true }));
function run(extra: string[] = [], variables: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, [path.join(temp, 'scripts/check-launch.cjs'), ...extra], { encoding: 'utf8', env: { PATH: process.env.PATH, STRIPE_SECRET_KEY: 'super-secret-value-never-print', SUPPORT_EMAIL: 'private-support@example.com', ...variables } });
  return { code: result.status, output: result.stdout, data: JSON.parse(result.stdout) };
}
function reviewed() {
  const config = JSON.parse(fs.readFileSync(path.join(temp, 'config/launch.example.json'), 'utf8'));
  for (const field of Object.keys(config.company)) config.company[field] = 'Synthetic review';
  Object.assign(config.company, { country: 'CA', province: 'QC', supportEmail: 'support@synthetic-shop.ca' });
  config.publicUrl = 'https://synthetic-shop.ca';
  for (const item of Object.keys(config.reviews)) config.reviews[item] = true;
  fs.writeFileSync(path.join(temp, 'config/launch.json'), JSON.stringify(config));
}
it('blocks a release until a launch review is actually present', () => {
  const result = run(['--static']); expect(result.code).toBe(1); expect(result.data.ready).toBe(false); expect(result.data.blockers.join(' ')).toContain('launch.json');
});
it('does not mistake a repository review for working provider configuration', () => {
  reviewed(); expect(run(['--static']).code).toBe(0);
  const full = run(); expect(full.code).toBe(1); expect(full.data.ready).toBe(false);
  expect(full.output).not.toContain('super-secret-value-never-print'); expect(full.output).not.toContain('private-support@example.com');
});
it('rejects unfinished public legal content even with review flags set', () => {
  reviewed(); fs.writeFileSync(path.join(temp, 'client/src/i18n/locales/fr.json'), JSON.stringify({ company: '[À compléter]' }));
  const result = run(['--static']); expect(result.code).toBe(1); expect(result.data.blockers.join(' ')).toContain('Unfinished public legal');
});
it('does not accept missing review items or a placeholder public domain', () => {
  reviewed(); const file = path.join(temp, 'config/launch.json'); const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete config.reviews.backupRestorationTested; config.publicUrl = 'https://shop.example.com'; fs.writeFileSync(file, JSON.stringify(config));
  const result = run(['--static']); expect(result.code).toBe(1); expect(result.data.blockers.join(' ')).toContain('backupRestorationTested'); expect(result.data.blockers.join(' ')).toContain('publicUrl');
});

it.each([
  ['publicUrl', 'https://synthetic-shop.ca/path'], ['publicUrl', 'https://127.0.0.1'],
  ['publicUrl', 'https://synthetic-shop.ca?'], ['country', 'US'], ['province', 'XX'],
  ['supportEmail', 'no-mailbox'], ['supportEmail', 'sender@example.com'],
])('rejects invalid public details for %s', (field, value) => {
  reviewed();
  const file = path.join(temp, 'config/launch.json');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (field === 'publicUrl') config.publicUrl = value;
  else config.company[field] = value;
  fs.writeFileSync(file, JSON.stringify(config));
  expect(run(['--static']).code).toBe(1);
});

it('does not silently approve additional destinations, missing tax decisions or omitted providers', () => {
  reviewed();
  const us = { country: 'US', feeCents: 500, freeThresholdCents: null };
  const full = run([], { SHIPPING_RATES_JSON: JSON.stringify([us, { ...us, country: 'CA' }]), TAX_RULES_JSON: '{"QC":[]}' });
  expect(full.output).toContain('Shipping rates');
  expect(full.output).toContain('Tax rules');
  for (const key of ['WEB_PUSH_PUBLIC_KEY', 'PAYPAL_CLIENT_ID', 'GOOGLE_CLIENT_ID', 'APPLE_CLIENT_ID']) {
    expect(full.output).toContain(key);
  }
});

it('checks coherent staging and live configurations in isolation without leaking secrets', () => {
  reviewed();
  const keys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const vapid = webPush.generateVAPIDKeys();
  const url = 'https://synthetic-shop.ca';
  const env = {
    DATABASE_URL: 'postgresql://localhost/test', CLIENT_URL: url, CORS_ALLOWED_ORIGINS: url,
    SUPPORT_EMAIL: 'support@synthetic-shop.ca', EMAIL_FROM: 'orders@synthetic-shop.ca', RESEND_API_KEY: 'synthetic-mail',
    GOOGLE_CLIENT_ID: 'google', VITE_GOOGLE_CLIENT_ID: 'google', APPLE_CLIENT_ID: 'apple', VITE_APPLE_CLIENT_ID: 'apple',
    PAYPAL_ENVIRONMENT: 'sandbox', PAYPAL_CLIENT_ID: 'id', PAYPAL_CLIENT_SECRET: 'secret', PAYPAL_WEBHOOK_ID: 'webhook',
    WEB_PUSH_PUBLIC_KEY: vapid.publicKey, WEB_PUSH_PRIVATE_KEY: vapid.privateKey, WEB_PUSH_SUBJECT: 'mailto:help@synthetic-shop.ca',
    STRIPE_SECRET_KEY: 'sk_test_local', STRIPE_WEBHOOK_SECRET: 'whsec_local', VITE_STRIPE_PUBLISHABLE_KEY: 'pk_test_local',
    SHIPPING_RATES_JSON: JSON.stringify([{ country: 'CA', feeCents: 500, freeThresholdCents: null }]),
    TAX_RULES_JSON: JSON.stringify(Object.fromEntries('AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' ').map(code => [code, []]))),
    MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64'), METRICS_TOKEN: crypto.randomBytes(32).toString('hex'),
    JWT_PRIVATE_KEY_BASE64: Buffer.from(keys.privateKey.export({ format: 'pem', type: 'pkcs8' })).toString('base64'),
    JWT_PUBLIC_KEY_BASE64: Buffer.from(keys.publicKey.export({ format: 'pem', type: 'spki' })).toString('base64'),
  };
  const staging = run(['--staging'], env);
  expect(staging.data.blockers).toEqual([]);
  expect(staging.code).toBe(0);
  expect(staging.output).not.toContain(vapid.privateKey);
  expect(run([], env).code).toBe(1);
  const live = { ...env, PAYPAL_ENVIRONMENT: 'live', STRIPE_SECRET_KEY: 'sk_live_local', VITE_STRIPE_PUBLISHABLE_KEY: 'pk_live_local' };
  expect(run([], live).code).toBe(0);
  expect(run(['--staging'], { ...env, SHIPPO_API_KEY: 'shippo_test_synthetic' }).code).toBe(0);
  expect(run([], { ...live, SHIPPO_API_KEY: 'shippo_live_synthetic' }).code).toBe(0);
  const wrongMode = run([], { ...live, SHIPPO_API_KEY: 'shippo_test_private' });
  expect(wrongMode.code).toBe(1);
  expect(wrongMode.output).toContain('Shippo environment');
  expect(wrongMode.output).not.toContain('shippo_test_private');
  expect(run([], { ...live, CORS_ALLOWED_ORIGINS: 'https://other-shop.ca' }).code).toBe(1);
  expect(run([], { ...live, WEB_PUSH_PUBLIC_KEY: webPush.generateVAPIDKeys().publicKey }).code).toBe(1);
});

it('never accepts a null release review', () => {
  fs.writeFileSync(path.join(temp, 'config/launch.json'), 'null');
  expect(run(['--static']).code).toBe(1);
});

it('blocks pre-opening shipping and returns copy even after business details are filled in', () => {
  reviewed();
  for (const [lang, text] of [['fr', 'avant l’ouverture'], ['en', 'before the store opens']]) {
    const file = path.join(temp, 'client/src/i18n/locales/' + lang + '.json');
    fs.writeFileSync(file, JSON.stringify({ shipping: text }));
    expect(run(['--static']).code).toBe(1);
    fs.writeFileSync(file, '{}');
  }
});
