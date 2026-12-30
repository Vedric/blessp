// Read-only launch review: never print credential values or contact providers.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const configAt = args.indexOf('--config');
const file = configAt >= 0 ? path.resolve(args[configAt + 1] || '') : path.join(root, 'config/launch.json');
const staticOnly = args.includes('--static');
const staging = args.includes('--staging');
const blockers = [];
const reject = message => blockers.push(message);
const provinces = 'AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' ');
function realUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && [u.origin, u.origin + '/'].includes(value)
      && !/(^|\.)(localhost|example\.(com|org|net))$|\.(invalid|test|local|example)$/.test(u.hostname)
      && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(u.hostname);
  } catch { return false; }
}
let config;
try { config = JSON.parse(fs.readFileSync(file, 'utf8')); }
catch { reject('Create and complete config/launch.json from config/launch.example.json.'); }
if (!config || typeof config !== 'object' || Array.isArray(config)) {
  if (!blockers.length) reject('Invalid launch.json configuration.');
} else {
  for (const field of ['country', 'province', 'legalName', 'registration', 'address', 'supportEmail']) {
    if (typeof config.company?.[field] !== 'string' || !config.company[field].trim()) reject(`Company information missing: ${field}.`);
  }
  if (config.company?.country !== 'CA' || !provinces.includes(config.company?.province)) reject('Confirm the Canadian business location.');
  const email = config.company?.supportEmail;
  if (typeof email !== 'string' || !/^[^@\s]+@[a-z0-9.-]+$/i.test(email) || !realUrl('https://' + email.split('@')[1])) reject('Set a real support address.');
  if (!realUrl(config.publicUrl)) reject('Set the real HTTPS publicUrl.');
  const required = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'config/launch.example.json'), 'utf8')).reviews);
  for (const item of required) if (config.reviews?.[item] !== true) reject(`Review not completed: ${item}.`);
}
for (const lang of ['en', 'fr']) {
  const content = fs.readFileSync(path.join(root, `client/src/i18n/locales/${lang}.json`), 'utf8');
  if (/\[(?:À compléter|To be completed)|avant l[’']ouverture|before (?:the (?:store|shop) opens|opening)/i.test(content)) reject(`Unfinished public legal information in ${lang}.`);
}
if (!staticOnly) {
  const env = process.env;
  const required = ['DATABASE_URL', 'JWT_PRIVATE_KEY_BASE64', 'JWT_PUBLIC_KEY_BASE64', 'MFA_ENCRYPTION_KEY', 'METRICS_TOKEN', 'CLIENT_URL', 'CORS_ALLOWED_ORIGINS', 'SUPPORT_EMAIL', 'EMAIL_FROM', 'SHIPPING_RATES_JSON', 'TAX_RULES_JSON', 'WEB_PUSH_PUBLIC_KEY', 'WEB_PUSH_PRIVATE_KEY', 'WEB_PUSH_SUBJECT', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'VITE_STRIPE_PUBLISHABLE_KEY'];
  for (const name of required) if (!env[name]?.trim()) reject(`Environment value missing: ${name}.`);
  if (!env.RESEND_API_KEY && !env.POSTMARK_API_KEY) reject('Configure an outbound email provider.');
  if (!realUrl(env.CLIENT_URL)) reject('CLIENT_URL must identify the real HTTPS storefront.');
  if (typeof config?.publicUrl === 'string' && env.CLIENT_URL && config.publicUrl.replace(/\/$/, '') !== env.CLIENT_URL.replace(/\/$/, '')) reject('CLIENT_URL differs from the reviewed publicUrl.');
  if (config?.company?.supportEmail && env.SUPPORT_EMAIL !== config.company.supportEmail) reject('SUPPORT_EMAIL differs from the reviewed mailbox.');
  const origins = (env.CORS_ALLOWED_ORIGINS || '').split(',').map(origin => origin.trim());
  if (!origins.includes(env.CLIENT_URL?.replace(/\/$/, '')) || origins.some(origin => !realUrl(origin) || origin.endsWith('/'))) reject('CORS must include the exact HTTPS storefront origin.');
  const mode = staging ? 'test' : 'live';
  const shippingKey = env.SHIPPO_API_KEY?.trim();
  const shippingPrefix = `shippo_${mode}_`;
  if (shippingKey && (!shippingKey.startsWith(shippingPrefix) || shippingKey === shippingPrefix)) reject('Shippo environment does not match the release environment.');
  const paypal = ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID'];
  for (const name of paypal) if (!env[name]?.trim()) reject(`PayPal value missing: ${name}.`);
  if ((env.PAYPAL_ENVIRONMENT || 'sandbox') !== (staging ? 'sandbox' : 'live')) reject('PayPal environment does not match the release environment.');
  for (const provider of ['GOOGLE', 'APPLE']) {
    const publicId = env[`VITE_${provider}_CLIENT_ID`];
    const serverId = env[`${provider}_CLIENT_ID`];
    if (!publicId?.trim() || !serverId?.trim()) reject(provider + '_CLIENT_ID must be set on the client and server.');
    if (publicId !== serverId) reject(`${provider} client and server audiences must match.`);
  }
  try {
    const pair = crypto.createECDH('prime256v1');
    pair.setPrivateKey(Buffer.from(env.WEB_PUSH_PRIVATE_KEY || '', 'base64url'));
    if (!/^[\w-]{43}$/.test(env.WEB_PUSH_PRIVATE_KEY) || pair.getPublicKey().toString('base64url') !== env.WEB_PUSH_PUBLIC_KEY
      || !/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.WEB_PUSH_SUBJECT)) throw new Error();
  } catch { reject('Web Push requires matching VAPID keys and a contact.'); }
  if (!env.STRIPE_SECRET_KEY?.startsWith(`sk_${mode}_`) || !env.VITE_STRIPE_PUBLISHABLE_KEY?.startsWith(`pk_${mode}_`)) reject(`Use matching Stripe ${mode} secret/public key modes.`);
  try {
    const privateKey = crypto.createPrivateKey(Buffer.from(env.JWT_PRIVATE_KEY_BASE64 || '', 'base64'));
    const actualPublic = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'pem' });
    const configuredPublic = crypto.createPublicKey(Buffer.from(env.JWT_PUBLIC_KEY_BASE64 || '', 'base64')).export({ type: 'spki', format: 'pem' });
    if (privateKey.asymmetricKeyType !== 'rsa' || actualPublic !== configuredPublic) reject('JWT RSA keys do not form a matching pair.');
  } catch { reject('JWT RSA keys could not be validated.'); }
  if (Buffer.from(env.MFA_ENCRYPTION_KEY || '', 'base64').length !== 32) reject('MFA encryption key must encode 32 bytes.');
  if ((env.METRICS_TOKEN || '').length < 32) reject('Metrics token is too short.');
  try {
    const rates = JSON.parse(env.SHIPPING_RATES_JSON);
    if (!Array.isArray(rates) || rates.length !== 1 || rates[0]?.country !== 'CA') throw new Error();
    for (const rate of rates) {
      if (Object.keys(rate).length !== 3 || !Number.isInteger(rate.feeCents) || rate.feeCents < 0 || rate.feeCents > 1000000 || (rate.freeThresholdCents !== null && (!Number.isInteger(rate.freeThresholdCents) || rate.freeThresholdCents < 0 || rate.freeThresholdCents > 100000000))) throw new Error();
    }
  } catch { reject('Shipping rates must cover Canada only.'); }
  try {
    const table = JSON.parse(env.TAX_RULES_JSON);
    if (Object.keys(table).length !== provinces.length) throw new Error();
    for (const province of provinces) {
      const rows = table[province];
      if (!Array.isArray(rows) || rows.length > 2) throw new Error();
      const codes = new Set(rows.map(row => row.code));
      if (codes.size !== rows.length || (rows.length === 2 && (!codes.has('GST') || codes.has('HST')))) throw new Error();
      for (const row of rows) {
        if (Object.keys(row).length !== 3 || !['GST', 'HST', 'PST', 'RST', 'QST'].includes(row.code)
          || !Number.isInteger(row.rateMilliPercent) || row.rateMilliPercent <= 0 || row.rateMilliPercent > 100000
          || typeof row.taxShipping !== 'boolean') throw new Error();
      }
    }
  } catch { reject('Tax rules must be explicit for each Canadian province and territory.'); }
}
console.log(JSON.stringify({ ready: blockers.length === 0, scope: staticOnly ? 'repository-review' : staging ? 'staging-config' : 'live-config', blockers, note: 'This check does not prove provider delivery, tax correctness, infrastructure security or production availability.' }, null, 2));
process.exitCode = blockers.length ? 1 : 0;
