import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PrismaClient } = require('../../../server/node_modules/@prisma/client');
const database = new URL(process.env.DATABASE_URL!);
if (!/_(test|audit|ci)$/.test(database.pathname)) throw new Error('Provider tests require an isolated database.');
database.searchParams.set('schema', 'e2e');
const db = new PrismaClient({ datasources: { db: { url: database.toString() } } });
const ownProducts: string[] = [];
test.afterAll(async () => { await db.product.deleteMany({ where: { id: { in: ownProducts } } }); await db.$disconnect(); });

// Real browser + app + database, simulated SDK/provider boundaries. This does
// not certify a Google/Apple/PayPal account, wallet device or external charge.
async function sdk(page: Page, mode = 'named') {
  const subject = crypto.randomUUID();
  const token = `fixture:${subject}:${mode === 'profile' ? 'profile' : 'named'}`;
  await page.route('https://accounts.google.com/gsi/client', route => mode === 'offline' ? route.abort() : route.fulfill({ contentType: 'application/javascript', body: `window.google = {accounts:{oauth2:{initTokenClient: function(o) {return {requestAccessToken: function() {${mode === 'cancel' ? "o.error_callback({type:'popup_closed'})" : mode === 'blocked' ? "o.error_callback({type:'popup_failed_to_open'})" : `o.callback({access_token:${JSON.stringify(token)}})`}}}}}}};` }));
  const appleResponse = { authorization: { id_token: token }, ...(mode === 'profile' ? {} : { user: { name: { firstName: 'Apple', lastName: 'Browser' } } }) };
  const appleScript = `window.AppleID = { auth: { init: function(o) { window.__appleOptions = o; }, signIn: async function() { ${mode === 'cancel' ? "throw {error:'popup_closed_by_user'};" : `return ${JSON.stringify(appleResponse)};`} } } };`;
  await page.route('https://appleid.cdn-apple.com/**', route => mode === 'offline' ? route.abort() : route.fulfill({ contentType: 'application/javascript', body: appleScript }));
  return subject;
}
// The browser uses a local SDK stand-in. Only the signed webhook can settle an order.
const stripeScript = `
  window.Stripe = () => ({
    createToken() {}, createPaymentMethod() {}, confirmCardPayment() {},
    elements: options => ({
      create(type, fields) {
        window.paymentFields = fields;
        return { mount(el) { el.textContent = 'Test card'; }, on() {}, off() {}, destroy() {}, update() {} };
      }, update() {}
    }),
    retrievePaymentIntent: async () => ({paymentIntent: { status: 'requires_payment_method' }}),
    async confirmPayment({confirmParams}) {
      window.attempts = (window.attempts || 0) + 1;
      window.confirmedBilling = confirmParams.payment_method_data.billing_details;
      if (window.attempts === 1) return { error: { message: 'Test card declined' } };
      return { paymentIntent: { status: 'succeeded' } };
    },
  });
`;
test.beforeEach(async ({ page }) => {
  await page.route('https://js.stripe.com/**', route => route.fulfill({ contentType: 'application/javascript', body: stripeScript }));
  test.info().annotations.push({ type: 'provider-boundary', description: 'SDKs and provider responses are synthetic; app routes, persistence and browser navigation are real.' });
  await page.addInitScript(() => { if (!localStorage.getItem('preferred_language')) localStorage.setItem('preferred_language', 'en'); localStorage.setItem('blessp_cookie_consent', 'rejected'); localStorage.setItem('blessp_mfa_reminded_at', String(Date.now())); });
});
for (const provider of ['Google', 'Apple']) {
  test(`${provider}: creates account and preserves protected destination`, async ({ page }) => {
    await sdk(page); await page.goto('/profile/orders'); await expect(page).toHaveURL(/signin/);
    await page.getByRole('button', { name: `Continue with ${provider}`, exact: true }).click();
    await expect(page).toHaveURL(/\/profile\/orders$/);
    await expect(page.getByRole('heading', { name: 'My Orders', exact: true })).toBeVisible();
    await page.reload({ waitUntil: 'domcontentloaded' }); await expect(page.getByRole('heading', { name: 'My Orders', exact: true })).toBeVisible();
  });
  test(`${provider}: missing names can be completed on a mobile screen`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 }); await sdk(page, 'profile'); await page.goto('/signin');
    await page.getByRole('button', { name: `Continue with ${provider}`, exact: true }).click();
    await expect(page.getByText('Complete your name to create your account.')).toBeVisible();
    await page.getByLabel('First Name', { exact: true }).fill('Mobile'); await page.getByLabel('Last Name', { exact: true }).fill('Tester');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([]);
    await page.getByRole('button', { name: 'Confirm', exact: true }).click(); await expect(page).toHaveURL(/\/$/);
  });
  test(`${provider}: popup cancellation releases the button without an error`, async ({ page }) => {
    await sdk(page, 'cancel'); await page.goto('/signin'); const button = page.getByRole('button', { name: `Continue with ${provider}`, exact: true });
    await button.click(); await expect(button).toBeEnabled(); await expect(page).toHaveURL(/signin/); await expect(page.getByRole('alert')).toHaveCount(0);
  });
  test(`${provider}: profile completion can be cancelled and retried`, async ({ page }) => {
    await sdk(page, 'profile'); await page.goto('/signin'); const button = page.getByRole('button', { name: `Continue with ${provider}`, exact: true });
    await button.click(); await page.getByLabel('First Name', { exact: true }).fill('Cancelled'); await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(button).toBeEnabled(); await button.click(); await expect(page.getByLabel('First Name', { exact: true })).toHaveValue('');
  });
}
test('SDK failures leave password login usable and allow retry', async ({ page }) => {
  await sdk(page, 'offline'); await page.goto('/signin'); await expect(page.getByRole('alert')).toContainText('Social sign-in is unavailable');
  await expect(page.locator('#email')).toBeEnabled(); await expect(page.locator('#password')).toBeEnabled();
  await page.unroute('https://accounts.google.com/gsi/client'); await page.unroute('https://appleid.cdn-apple.com/**'); await sdk(page);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue with Google', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Continue with Apple', exact: true })).toBeEnabled();
});
test('blocked Google popup shows an actionable error and allows another attempt', async ({ page }) => {
  await sdk(page, 'blocked'); await page.goto('/signin'); const button = page.getByRole('button', { name: 'Continue with Google', exact: true });
  await button.click(); await expect(button).toBeEnabled(); await expect(page.getByText(/Google sign-in failed/i)).toBeVisible();
});

async function settleTwice(page: Page, order: { id: string; transactionKey: string; totalCents: number }) {
  const Stripe = require('../../../server/node_modules/stripe');
  const data = JSON.stringify({ id: 'evt_' + crypto.randomUUID(), type: 'payment_intent.succeeded', livemode: false,
    data: { object: { id: order.transactionKey, currency: 'cad', amount: order.totalCents, amount_received: order.totalCents, metadata: { orderId: order.id } } } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload: data, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const notify = () => page.request.post('/api/v1/payments/webhook', { data, headers: { 'Content-Type': 'application/json', 'stripe-signature': signature } });
  expect((await notify()).status()).toBe(200);
  expect((await notify()).status()).toBe(200);
}

async function addMedium(page: Page, product: { id: string }) {
  await page.goto(`/products/${product.id}`); await page.getByRole('button', { name: 'M', exact: true }).click();
  await page.getByRole('button', { name: 'Add to Cart', exact: true }).first().click(); await expect(page.getByText(/added to cart/i).first()).toBeVisible();
}

async function fillShipping(page: Page) {
  for (const [key, value] of Object.entries({ firstName: 'PayPal', lastName: 'Browser', addressLine1: '1 Test St', city: 'Ottawa', province: 'ON', postalCode: 'K1A 0B1' })) await page.locator(`#shipping-${key}`).fill(value);
}

async function sharedSet() {
  const product = { sizes: ['M'], colors: ['Black'], price: 6000, picture: '/img/black_hoody_1.jpeg' };
  const part = async (category: string, isActive: boolean) => {
    const row = await db.product.create({ data: {
      ...product, name: category + ' ' + crypto.randomUUID(), category, isActive,
      variants: { create: { size: 'M', color: 'Black', stock: 1 } },
    }, include: { variants: true } });
    ownProducts.push(row.id);
    return row.variants[0];
  };
  const hoodie = await part('hoodies', true);
  const pants = await part('pants', false);
  const set = await db.product.create({ data: {
    ...product, category: 'sets', name: 'Duo ' + crypto.randomUUID(), price: 11900,
    variants: { create: { size: 'M', color: 'Black', stock: 0, hoodieId: hoodie.id, pantsId: pants.id } },
  } });
  ownProducts.push(set.id);
  const stock = () => Promise.all([hoodie, pants].map(async ({ id }) =>
    (await db.productVariant.findUniqueOrThrow({ where: { id } })).stock));
  return { set, hoodie, pants, stock };
}

async function prepareCheckout(page: Page, product?: { id: string }) {
  await sdk(page);
  if (!product) {
    // Share neither reservations nor stock with another browser or a previous run.
    const fixture = await db.product.create({ data: {
      name: 'Checkout Hoodie ' + crypto.randomUUID(), category: 'hoodies', price: 8999,
      sizes: ['M', 'L'], colors: ['Black'], picture: '/img/black_hoody_1.jpeg',
      variants: { create: ['M', 'L'].map(size => ({ size, color: 'Black', stock: 1 })) },
    } });
    ownProducts.push(fixture.id);
    product = fixture;
  }
  await addMedium(page, product);
  await page.goto('/checkout'); await page.locator('#guest-email').fill(`paypal-browser-${crypto.randomUUID()}@example.com`);
  await fillShipping(page);
  const paypal = page.getByRole('radio', { name: 'PayPal', exact: true });
  await paypal.evaluate(input => input.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await expect.poll(() => paypal.evaluate(input => {
    const rect = input.getBoundingClientRect();
    return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === input;
  })).toBe(true);
  await paypal.check();
  await expect(paypal).toBeChecked();
}
async function checkout(page: Page) {
  await prepareCheckout(page);
  await page.getByRole('button', { name: 'Continue to Payment', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue with PayPal', exact: true })).toBeVisible();
}
test('a set and a single hoodie compete for the same unit before payment and release all units on Back', async ({ page }) => {
  const { set, hoodie, stock } = await sharedSet();
  await page.setViewportSize({ width: 375, height: 812 });
  await addMedium(page, { id: hoodie.productId });
  await prepareCheckout(page, set);
  const email = await page.locator('#guest-email').inputValue();
  const payments: string[] = [];
  page.on('request', req => { if (req.method() === 'POST' && req.url().includes('/payments/')) payments.push(req.url()); });
  const submit = page.getByRole('button', { name: 'Continue to Payment', exact: true });
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Not enough stock');
  expect(payments).toHaveLength(0);
  expect(await db.order.count({ where: { guestEmail: email } })).toBe(0);
  expect(await stock()).toEqual([1, 1]);
  await db.productVariant.update({ where: { id: hoodie.id }, data: { stock: 2 } });
  await submit.click();
  await expect(page.getByRole('button', { name: 'Continue with PayPal', exact: true })).toBeVisible();
  expect(await stock()).toEqual([0, 0]);
  expect(await db.order.count({ where: { guestEmail: email } })).toBe(1);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('#shipping-firstName')).toBeVisible();
  expect(await stock()).toEqual([2, 1]);
});

test('a member returns from a simulated card challenge and sees the set only confirmed after settlement', async ({ page }) => {
  test.setTimeout(60000);
  await page.route('https://js.stripe.com/**', route => route.fulfill({
    contentType: 'application/javascript', body: stripeScript.replace('requires_payment_method', 'processing'),
  }));
  const { set, hoodie, pants, stock } = await sharedSet();
  await sdk(page);
  await page.goto('/profile/orders');
  await page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Orders', exact: true })).toBeVisible();
  await addMedium(page, set);
  await page.goto('/checkout');
  await fillShipping(page);
  await page.getByRole('radio', { name: /Card, Apple Pay or Google Pay/ }).check();
  await page.getByRole('button', { name: 'Continue to Payment' }).click();
  await expect(page.getByRole('button', { name: 'Place Order' })).toBeEnabled();
  const pending = await page.evaluate(() => JSON.parse(sessionStorage.getItem('blessp_checkout_pending')!));
  const order = await db.order.findUniqueOrThrow({ where: { id: pending.orderId }, include: { items: true } });
  expect(order.userId).toBeTruthy();
  expect(order.items).toMatchObject([{ productId: set.id, reservedVariantIds: [hoodie.id, pants.id] }]);
  expect(await stock()).toEqual([0, 0]);
  expect(pending).not.toHaveProperty('clientSecret');
  const redirect = await page.goto('/checkout?payment_intent_client_secret=' + encodeURIComponent(order.transactionKey + '_secret_isolated') + '&redirect_status=succeeded');
  expect(redirect?.headers()['cache-control']).toContain('no-store');
  expect(redirect?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole('button', { name: 'Check my payment' })).toBeVisible();
  await expect(page.getByText(/order confirmed/i)).toHaveCount(0);
  expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).paymentStatus).toBe('pending');
  await settleTwice(page, order);
  await expect(page.getByText(/order confirmed/i).first()).toBeVisible();
  await page.goto('/profile/orders/' + order.id);
  await expect(page.locator('main')).toContainText(order.orderNumber);
  await expect(page.locator('main')).toContainText(set.name);
  expect(await db.orderStatusHistory.count({ where: { orderId: order.id, status: 'paid' } })).toBe(1);
  expect(await stock()).toEqual([0, 0]);
});

test('a guest retries a lost card status check, then recovers the cart after a cancellation', async ({ page }) => {
  const { set, stock } = await sharedSet();
  await page.route('https://js.stripe.com/**', route => route.fulfill({
    contentType: 'application/javascript', body: stripeScript.replace('requires_payment_method', 'processing'),
  }));
  await prepareCheckout(page, set);
  const email = await page.locator('#guest-email').inputValue();
  await page.getByRole('radio', { name: /Card, Apple Pay or Google Pay/ }).check();
  await page.getByRole('button', { name: 'Continue to Payment' }).click();
  await expect(page.getByRole('button', { name: 'Place Order' })).toBeEnabled();
  const order = await db.order.findFirstOrThrow({ where: { guestEmail: email } });
  let checks = 0;
  await page.route('**/orders/guest/lookup', route => ++checks === 2 ? route.abort() : route.continue());
  await page.reload();
  const retry = page.getByRole('button', { name: 'Check my payment' });
  await expect(retry).toBeEnabled();
  expect(checks).toBe(2);
  expect(await stock()).toEqual([0, 0]);
  const cancelled = await page.request.post('/api/v1/payments/cancel', { data: { orderId: order.id, email } });
  expect(cancelled.status()).toBe(204);
  await retry.click();
  await expect(page.getByRole('alert')).toContainText('reservation expired');
  await expect(page.locator('#guest-email')).toHaveValue(email);
  await expect(page.getByRole('button', { name: 'Continue to Payment' })).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem('blessp_checkout_pending'))).toBeNull();
  expect(await stock()).toEqual([1, 1]);
  expect(await db.order.count({ where: { guestEmail: email } })).toBe(1);
});

test('PayPal guest checkout approves, captures, confirms and restores the real order', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await prepareCheckout(page);
  const submissions: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/api/v1/orders/guest')) {
      submissions.push(request.postDataJSON().province);
    }
  });
  const province = page.locator('#shipping-province');
  const submit = page.getByRole('button', { name: 'Continue to Payment', exact: true });
  await province.fill('QC');
  await submit.click();
  await expect(page.locator('#shipping-postalCode')).toBeFocused();
  await expect(page.locator('#shipping-postalCode-error')).toBeInViewport();
  expect(submissions).toEqual([]);
  await province.fill('ON');
  await submit.click();
  await expect(page.getByRole('button', { name: 'Continue with PayPal', exact: true })).toBeVisible();
  expect(submissions).toEqual(['ON']);
  const due = page.getByRole('region', { name: 'Amount due' });
  await expect(due).toContainText('HST (13 %)');
  await expect(due).toContainText('$112.93 CAD');
  await page.evaluate(() => {
    const [item] = JSON.parse(localStorage.getItem('blessp_guest_cart')!);
    localStorage.setItem('blessp_guest_cart', JSON.stringify([{ ...item, id: crypto.randomUUID() }]));
  });
  await page.route('https://www.sandbox.paypal.com/**', async route => {
    const remoteId = new URL(route.request().url()).searchParams.get('token');
    const approved = await page.request.post(`/__e2e/paypal/approve/${remoteId}`); expect(approved.status()).toBe(204);
    await route.fulfill({ contentType: 'text/html', body: '<a href="http://127.0.0.1:3107/checkout?paypal=return">Return to the shop</a>' });
  });
  await page.getByRole('button', { name: 'Continue with PayPal', exact: true }).click(); await page.getByRole('link', { name: 'Return to the shop' }).click();
  await expect(page.getByText(/order confirmed/i).first()).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('blessp_checkout_pending'))).toBeNull();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('blessp_guest_cart') ?? '[]'))).toMatchObject([
    { size: 'M', quantity: 1 },
  ]);
});
test('PayPal cancellation on mobile preserves the order and permits releasing its reservation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 }); await checkout(page);
  await page.goto('/checkout?paypal=cancel'); await expect(page.getByRole('alert')).toContainText('PayPal was closed');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('#shipping-firstName')).toBeVisible(); expect(await page.evaluate(() => sessionStorage.getItem('blessp_checkout_pending'))).toBeNull();
});
test('a forged PayPal return does not mark an unapproved order paid', async ({ page }) => {
  await checkout(page); await page.goto('/checkout?paypal=return&token=forged&PayerID=forged');
  await expect(page.getByRole('alert')).toBeVisible(); await expect(page.getByText(/order confirmed/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check my payment', exact: true })).toBeEnabled();
});

for (const boundary of ['order', 'provider']) test(`lost ${boundary} response retries one checkout and cancellation restores stock`, async ({ page }) => {
  const product = await db.product.create({ data: { name: `Recovery ${crypto.randomUUID()}`, price: 5000, sizes: ['M'], colors: ['Black'], variants: { create: { size: 'M', color: 'Black', stock: 10 } } } });
  ownProducts.push(product.id);
  await page.setViewportSize({ width: 390, height: 844 });
  await prepareCheckout(page, product);
  const email = await page.locator('#guest-email').inputValue();
  const keys: string[] = [];
  page.on('request', req => { if (req.url().endsWith('/api/v1/orders/guest') && req.method() === 'POST') keys.push(req.postDataJSON().checkoutKey); });
  let dropped = false;
  await page.route(boundary === 'order' ? '**/api/v1/orders/guest' : '**/api/v1/payments/paypal/create', async route => {
    if (dropped) return route.continue();
    // Let the real application commit, then lose only the response to the browser.
    const response = await route.fetch(); expect(response.ok()).toBe(true);
    dropped = true; await route.abort('failed');
  });
  const proceed = page.getByRole('button', { name: 'Continue to Payment', exact: true });
  await proceed.click(); await expect.poll(() => dropped).toBe(true); await expect(proceed).toBeEnabled();
  expect(await db.order.count({ where: { guestEmail: email } })).toBe(1);
  await proceed.click(); await expect(page.getByRole('button', { name: 'Continue with PayPal', exact: true })).toBeVisible();
  expect(keys).toHaveLength(2); expect(new Set(keys).size).toBe(1);
  expect(await db.order.count({ where: { guestEmail: email } })).toBe(1);
  const variant = await db.productVariant.findFirstOrThrow({ where: { productId: product.id } }); expect(variant.stock).toBe(9);
  const pending = await page.evaluate(() => JSON.parse(sessionStorage.getItem('blessp_checkout_pending')!));
  const order = await db.order.findFirstOrThrow({ where: { guestEmail: email } }); expect(pending.orderId).toBe(order.id);
  await page.getByRole('button', { name: 'Back', exact: true }).click(); await expect(page.locator('#shipping-firstName')).toBeVisible();
  expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock).toBe(10);
  expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('cancelled');
  expect(await db.orderStatusHistory.count({ where: { orderId: order.id, status: 'cancelled' } })).toBe(1);
});

test('card checkout keeps distinct billing after reload, retries a decline and waits for a verified event', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem('preferred_currency', 'EUR'));
  await prepareCheckout(page);
  await expect(page.getByText('Estimate before tax')).toBeVisible();
  await page.getByRole('radio', { name: /Card, Apple Pay or Google Pay/ }).check();
  await page.getByRole('checkbox', { name: /billing.*same/i }).click();
  await page.locator('#billing-country').selectOption('FR');
  for (const [field, value] of Object.entries({ firstName: 'Camille', lastName: 'Test', addressLine1: '1 rue Test', city: 'Paris', postalCode: '75001' })) {
    await page.locator('#billing-' + field).fill(value);
  }
  await page.getByRole('button', { name: 'Continue to Payment' }).click();
  const pay = page.getByRole('button', { name: 'Place Order' });
  await expect(pay).toBeEnabled();
  const due = page.getByRole('region', { name: 'Amount due' });
  await expect(due).toContainText('HST (13 %)');
  await expect(due).toContainText('$12.99 CAD');
  await expect(due).toContainText('$112.93 CAD');
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('_secret_');
  expect(await page.evaluate(() => (window as any).paymentFields.wallets)).toEqual({ applePay: 'auto', googlePay: 'auto' });
  // Another tab adds one unit and a second variant after the reservation.
  await page.evaluate(() => {
    const [item] = JSON.parse(localStorage.getItem('blessp_guest_cart')!);
    const pending = JSON.parse(sessionStorage.getItem('blessp_checkout_pending')!);
    sessionStorage.setItem('blessp_checkout_pending', JSON.stringify({ ...pending, clientSecret: 'pi_stale_secret_old',
      shipping: { ...pending.shipping, addressLine1: 'Stale delivery address' },
      billing: { ...pending.billing, addressLine1: 'Stale billing address' },
      total: 1, taxLines: [], discount: 1 }));
    localStorage.setItem('blessp_guest_cart', JSON.stringify([
      { ...item, quantity: 2 }, { ...item, size: 'L', id: crypto.randomUUID() },
    ]));
  });
  await page.route('**/orders/guest/lookup', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Could not verify the order');
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('_secret_');
  expect(await page.evaluate(() => (window as any).paymentFields)).toBeUndefined();
  await expect(pay).toBeDisabled();
  const resumed = page.waitForResponse('**/payments/guest-create-intent');
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  expect((await resumed).headers()['cache-control']).toContain('no-store');
  await expect(due).toContainText('$112.93 CAD');
  await expect(due).toContainText('HST (13 %)');
  await expect(page.locator('main')).not.toContainText('$0.01 CAD');
  await expect(page.locator('main')).not.toContainText('Stale delivery address');
  await expect(page.locator('main')).toContainText('1 Test St');
  await expect(page.locator('main').getByText(/^Checkout Hoodie [0-9a-f-]{36}$/)).toHaveCount(1);
  await expect(page.locator('main')).toContainText('$89.99 CAD');
  await expect(page.locator('main')).not.toContainText('$179.98 CAD');
  await expect(pay).toBeEnabled();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await pay.click();
  await expect(page.getByRole('alert')).toContainText('Test card declined');
  await expect(pay).toBeEnabled();
  expect(await page.evaluate(() => Reflect.get(window, 'confirmedBilling'))).toMatchObject({
    name: 'Camille Test', address: { country: 'FR', postal_code: '75001', city: 'Paris', line1: '1 rue Test' },
  });
  const pending = await page.evaluate(() => JSON.parse(sessionStorage.getItem('blessp_checkout_pending')!));
  const order = await db.order.findUniqueOrThrow({ where: { id: pending.orderId } });
  expect(order.paymentStatus).toBe('pending');
  expect(order).toMatchObject({ taxCents: 1299, shippingCents: 995, totalCents: 11293 });
  expect(order.shippingAddress.country).toBe('CA');
  expect(order.billingAddress.country).toBe('FR');
  const lookup = page.waitForResponse('**/orders/guest/lookup');
  await pay.click();
  expect((await (await lookup).json()).data.paymentStatus).toBe('pending');
  await expect(pay).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check my payment' })).toBeDisabled();
  await expect(page.getByText(/order confirmed/i)).toHaveCount(0);
  await settleTwice(page, order);
  await expect(page.getByText(/order confirmed/i).first()).toBeVisible();
  expect(await db.orderStatusHistory.count({ where: { orderId: order.id, status: 'paid' } })).toBe(1);
  expect(await db.emailOutbox.count({ where: { id: 'order-confirmation-' + order.id } })).toBe(1);
  const receipt = await db.emailOutbox.findUniqueOrThrow({ where: { id: 'order-confirmation-' + order.id } });
  expect(receipt.payload.html).toContain('HST (13 %)');
  for (const amount of ['89.99', '9.95', '12.99', '112.93']) expect(receipt.payload.html).toContain(amount);
  await expect(page.getByText('$112.93 CAD')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('blessp_guest_cart') ?? '[]'))).toMatchObject([
    { size: 'M', quantity: 1 }, { size: 'L', quantity: 1 },
  ]);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => sessionStorage.getItem('blessp_checkout_pending'))).toBeNull();
});

test('admin checks payment and label, then returns to manual shipping on a narrow phone', async ({ page }, testInfo) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/signin');
  await page.locator('#email').fill(process.env.ADMIN_EMAIL!);
  await page.locator('#password').fill(process.env.ADMIN_PASSWORD!);
  await page.locator('main form button[type=submit]').click();
  await expect(page).not.toHaveURL(/\/signin/);
  await page.evaluate(() => localStorage.setItem('preferred_language', 'fr'));
  const id = crypto.randomBytes(16).toString('hex');
  const orderNumber = 'BLP-' + id.toUpperCase();
  const order = await db.order.create({ data: {
    orderNumber, status: 'processing', paymentStatus: 'paid', totalCents: 5000,
    items: { create: { productKey: 'label-check', productName: 'Hoodie', quantity: 2, unitPriceCents: 2500 } },
    paymentProvider: 'paypal', transactionKey: 'PP' + id, guestEmail: id + '@example.invalid',
    shippingAddress: { firstName: 'Test', lastName: 'Colis', addressLine1: '1 rue Test', addressLine2: 'Appartement 123', city: 'Montréal', province: 'QC', postalCode: 'H2X 1Y4' },
  } });
  try {
    await page.goto('/admin/orders');
    const toggle = page.getByRole('button', { name: new RegExp(orderNumber) });
    await expect(toggle).toContainText('2 articles');
    await expect(toggle).toContainText('CAD');
    await toggle.click();
    await expect(page.locator('main')).toContainText('Appartement 123');
    await expect(page.locator('main')).toContainText('PayPal · PP' + id);
    const reference = page.getByRole('textbox', { name: 'Identifiant de transaction Shippo' });
    const attach = page.getByRole('button', { name: 'Associer l’étiquette' });
    await reference.fill('incorrect');
    await expect(attach).toBeDisabled();
    await reference.fill('0'.repeat(32));
    await attach.click();
    await expect(page.getByRole('alert')).toContainText('Mise à jour impossible');
    await reference.fill(id);
    await attach.click();
    await expect(page.locator('main')).toContainText('En attente du premier scan');
    const select = page.getByRole('combobox', { name: /Mettre à jour le statut/ });
    await expect(select).toBeDisabled();
    await expect(select).toHaveValue('processing');
    await expect(page.getByRole('link', { name: 'Suivre mon colis' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.getByText('En attente du premier scan', { exact: false }).evaluate(node => node.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: testInfo.outputPath('admin-tracking.png') });
    await page.reload();
    await toggle.click();
    await page.getByRole('button', { name: 'Passer au suivi manuel' }).click();
    await page.getByRole('button', { name: 'Confirmer le suivi manuel' }).click();
    await expect(select).toBeEnabled();
    await expect(page.locator('main')).not.toContainText('CA123456789');
    await page.getByRole('textbox', { name: 'Transporteur', exact: true }).fill('UPS');
    await page.getByRole('textbox', { name: 'Numéro de suivi', exact: true }).fill('1Z1234567');
    await select.selectOption('shipped');
    await expect(page.getByRole('link', { name: 'Suivre mon colis' })).toHaveAttribute('href', 'https://www.ups.com/track?tracknum=1Z1234567');
    expect(await db.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: 'shipped', shippoId: null });
  } finally {
    await db.emailOutbox.deleteMany({ where: { id: 'order:' + order.id + ':shipped' } });
    await db.order.delete({ where: { id: order.id } });
  }
});
