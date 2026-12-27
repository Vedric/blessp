import request from 'supertest';
import crypto from 'node:crypto';
import { app, prisma, setupTestDatabase, cleanDatabase, teardownTestDatabase } from '../helpers/test.setup';
import { createAdminUser, registerTestUser } from '../helpers/auth.helper';
import { Env } from '../../src/core/config/env';
import * as outbox from '../../src/core/email/outbox';
import { emailService } from '../../src/core/email/email.service';
import { purgeDeletedAccounts } from '../../src/core/maintenance';
import { provinces, TaxRulesJsonSchema } from '../../src/core/config/commerce.schema';
const originalRates = Env.SHIPPING_RATES_JSON;
const originalTaxes = Env.TAX_RULES_JSON;
const destinations = Object.fromEntries(provinces.map(province => [province, []]));
const originalSupport = Env.SUPPORT_EMAIL;
beforeAll(setupTestDatabase);
afterEach(async () => { Env.TAX_RULES_JSON = originalTaxes; Env.SHIPPING_RATES_JSON = originalRates; Env.SUPPORT_EMAIL = originalSupport; jest.restoreAllMocks(); await cleanDatabase(); });
afterAll(teardownTestDatabase);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const contact = { name: 'Launch Contact', email: 'contact@example.com', subject: 'Order support', message: 'Please help with my delivery and order.' };
async function product() { return prisma.product.create({ data: { name: 'Shipping Test', price: 5000, category: 'hoodies', sizes: ['M'], colors: ['Black'], variants: { create: { size: 'M', color: 'Black', stock: 20 } } }, include: { variants: true } }); }
const address = { firstName: 'Test', lastName: 'Customer', addressLine1: '1 Test Street', city: 'Montreal', postalCode: 'H2X1Y4', province: 'QC', country: 'CA' };
function orderBody(productId: string) { return { ...address, email: 'buyer@example.com', checkoutKey: crypto.randomUUID(), items: [{ productId, size: 'M', color: 'Black', quantity: 2 }] }; }

it('exposes only public shipping configuration, with no server secrets', async () => {
  Env.SHIPPING_RATES_JSON = [{ country: 'CA', feeCents: 750, freeThresholdCents: null }];
  const response = await request(app).get('/api/v1/commerce/config').expect(200);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body.data).toEqual({ currency: 'CAD', shippingRates: Env.SHIPPING_RATES_JSON, payments: { paypal: false } });
});
it('rejects non-shipping countries without reserving stock or consuming a coupon', async () => {
  Env.SHIPPING_RATES_JSON = [{ country: 'CA', feeCents: 750, freeThresholdCents: 10000 }];
  const p = await product();
  await prisma.coupon.create({ data: { code: 'LAUNCH', discountType: 'fixed', discountValue: 100, maxUses: 1 } });
  await request(app).post('/api/v1/orders/guest').send({ ...orderBody(p.id), country: 'FR', couponCode: 'LAUNCH' }).expect(422);
  expect(await prisma.order.count()).toBe(0);
  expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(20);
  expect((await prisma.coupon.findUniqueOrThrow({ where: { code: 'LAUNCH' } })).currentUses).toBe(0);
});
it('calculates shipping after discounts and permits a separate foreign billing country', async () => {
  Env.SHIPPING_RATES_JSON = [{ country: 'CA', feeCents: 750, freeThresholdCents: 10000 }];
  const p = await product();
  await prisma.coupon.create({ data: { code: 'LAUNCH', discountType: 'fixed', discountValue: 100 } });
  const body = { ...orderBody(p.id), couponCode: 'LAUNCH', locale: 'fr', billingAddress: { ...address, city: 'Paris', country: 'FR' } };
  const response = await request(app).post('/api/v1/orders/guest').send(body).expect(201);
  expect(response.body.data).toMatchObject({ shippingCents: 750, discountCents: 100, totalCents: 10650, billingAddress: { country: 'FR' } });
  expect((await prisma.order.findUniqueOrThrow({ where: { id: response.body.data.id } })).locale).toBe('fr');
  // Configuration changes do not rewrite an already-created order on idempotent replay.
  Env.SHIPPING_RATES_JSON = [{ country: 'US', feeCents: 2000, freeThresholdCents: null }];
  const replay = await request(app).post('/api/v1/orders/guest').send(body).expect(201);
  expect(replay.body.data).toMatchObject({ id: response.body.data.id, shippingCents: 750, totalCents: 10650 });
});
it('queues a contact notification to the configured inbox and retries transport failures', async () => {
  Env.SUPPORT_EMAIL = 'new-support@example.com';
  const send = jest.spyOn(emailService, 'send').mockRejectedValueOnce(new Error('Temporary provider failure')).mockResolvedValue(undefined);
  const response = await request(app).post('/api/v1/contact').send(contact).expect(201);
  expect(send).not.toHaveBeenCalled();
  const id = `contact:${response.body.data.id}`;
  const queued = await prisma.emailOutbox.findUniqueOrThrow({ where: { id } });
  expect(queued.payload).toMatchObject({ to: 'new-support@example.com' });
  await outbox.drainEmailOutbox();
  const failed = await prisma.emailOutbox.findUniqueOrThrow({ where: { id } });
  expect(failed.processedAt).toBeNull(); expect(failed.attempts).toBe(1);
  await prisma.emailOutbox.update({ where: { id }, data: { availableAt: new Date(0) } });
  await outbox.drainEmailOutbox();
  const delivered = await prisma.emailOutbox.findUniqueOrThrow({ where: { id } }); expect(delivered.processedAt).not.toBeNull(); expect(delivered.payload).toEqual({});
  expect(send.mock.calls.map(call => call[0].idempotencyKey)).toEqual([id, id]);
});
it('rolls back a contact message if its notification cannot be persisted', async () => {
  jest.spyOn(outbox, 'enqueueEmail').mockRejectedValue(new Error('Outbox unavailable'));
  await request(app).post('/api/v1/contact').send(contact).expect(500);
  expect(await prisma.contactMessage.count()).toBe(0); expect(await prisma.emailOutbox.count()).toBe(0);
});
it('protects customer messages and read flags from ordinary and anonymous users', async () => {
  const user = await registerTestUser(); const message = await prisma.contactMessage.create({ data: contact });
  for (const auth of [undefined, bearer(user.accessToken)]) {
    await request(app).get('/api/v1/admin/contact').set(auth ?? {}).expect(auth ? 403 : 401);
    await request(app).patch(`/api/v1/admin/contact/${message.id}`).set(auth ?? {}).send({ read: true }).expect(auth ? 403 : 401);
  }
});
it('filters, paginates and marks messages read without sending a reply', async () => {
  const admin = await createAdminUser(); const auth = bearer(admin.accessToken);
  const a = await prisma.contactMessage.create({ data: contact });
  await prisma.contactMessage.create({ data: { ...contact, subject: 'Second question' } });
  const list = await request(app).get('/api/v1/admin/contact?perPage=1').set(auth).expect(200);
  expect(list.headers['cache-control']).toBe('no-store'); expect(list.body.data).toMatchObject({ unread: 2, pagination: { totalItems: 2, totalPages: 2 } });
  const first = await request(app).patch(`/api/v1/admin/contact/${a.id}`).set(auth).send({ read: true }).expect(200);
  const again = await request(app).patch(`/api/v1/admin/contact/${a.id}`).set(auth).send({ read: true }).expect(200);
  expect(again.body.data.readAt).toBe(first.body.data.readAt);
  const read = await request(app).get('/api/v1/admin/contact?status=read&search=order').set(auth).expect(200);
  expect(read.body.data.items).toHaveLength(1); expect(read.body.data.items[0].id).toBe(a.id);
  const sentBefore = await prisma.emailOutbox.count();
  await request(app).patch(`/api/v1/admin/contact/${a.id}`).set(auth).send({ read: false }).expect(200);
  expect(await prisma.emailOutbox.count()).toBe(sentBefore);
  await request(app).get('/api/v1/admin/contact?perPage=101').set(auth).expect(422);
  await request(app).patch(`/api/v1/admin/contact/${a.id}`).set(auth).send({ read: true, email: 'other@example.com' }).expect(422);
  await request(app).patch(`/api/v1/admin/contact/${crypto.randomUUID()}`).set(auth).send({ read: true }).expect(404);
});
it('removes the queued support copy when the customer account is anonymized', async () => {
  const user = await registerTestUser();
  const response = await request(app).post('/api/v1/contact').send({ ...contact, email: user.email }).expect(201);
  await prisma.user.update({ where: { id: user.id }, data: { deletedAt: new Date(Date.now() - 31 * 86400000) } });
  await purgeDeletedAccounts();
  expect(await prisma.contactMessage.findUnique({ where: { id: response.body.data.id } })).toBeNull();
  expect(await prisma.emailOutbox.findUnique({ where: { id: `contact:${response.body.data.id}` } })).toBeNull();
});

it.each([
  { province: undefined }, { province: 'ZZ' }, { postalCode: '00000' },
  { postalCode: 'D1D1D1' }, { firstName: '   ' }, { city: '  ' },
  { billingAddress: { ...address, province: '' } },
  { postalCode: 'K1A 0B1' }, { province: 'ON' }, { province: 'NT', postalCode: 'X0A 0H0' },
  { province: 'NU', postalCode: 'X1A 2P7' }, { province: 'NU', postalCode: 'X9Z 1A1' },
  { billingAddress: { ...address, province: 'BC' } },
])('rejects invalid Canadian addresses before reserving stock: %j', async patch => {
  const p = await product();
  await request(app).post('/api/v1/orders/guest').send({ ...orderBody(p.id), ...patch }).expect(422);
  expect(await prisma.order.count()).toBe(0);
  expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(20);
});

it('rejects a conflicting province for members before touching the cart, stock or coupon', async () => {
  const { accessToken, id: userId } = await registerTestUser();
  const p = await product();
  const cart = await prisma.cartItem.create({ data: { userId, productId: p.id, size: 'M', color: 'Black', quantity: 2 } });
  await prisma.coupon.create({ data: { code: 'REGION', discountType: 'fixed', discountValue: 100 } });
  const result = await request(app).post('/api/v1/orders').set(bearer(accessToken))
    .send({ ...address, couponCode: 'REGION', city: 'Ottawa', postalCode: 'K1A 0B1' }).expect(422);
  expect(result.body.error.fields.postalCode).toHaveLength(1);
  expect(await prisma.order.count()).toBe(0);
  expect(await prisma.cartItem.findUnique({ where: { id: cart.id } })).toEqual(cart);
  expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(20);
  expect((await prisma.coupon.findUniqueOrThrow({ where: { code: 'REGION' } })).currentUses).toBe(0);
});

it('uses the corrected shipping region on retry without applying the billing region taxes', async () => {
  const p = await product();
  const rule = { code: 'HST', rateMilliPercent: 13000, taxShipping: false };
  Env.TAX_RULES_JSON = TaxRulesJsonSchema.parse(JSON.stringify({ ...destinations, ON: [rule] }));
  const body = { ...orderBody(p.id), city: 'Ottawa', postalCode: 'K1A 0B1', billingAddress: address };
  const submit = (province: string) => request(app).post('/api/v1/orders/guest').send({ ...body, province });
  const result = await submit('QC').expect(422);
  expect(result.body.error.fields.postalCode).toHaveLength(1);
  const created = await submit('on').expect(201);
  expect(created.body.data).toMatchObject({ taxCents: 1300, taxLines: [{ ...rule, amountCents: 1300 }] });
  await submit('QC').expect(422);
  expect((await submit('ON').expect(201)).body.data.id).toBe(created.body.data.id);
  expect(await prisma.order.count()).toBe(1);
  expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(18);
});

it('reports both malformed Canadian fields on a billing address', async () => {
  const p = await product();
  const response = await request(app).post('/api/v1/orders/guest')
    .send({ ...orderBody(p.id), billingAddress: { ...address, province: 'ZZ', postalCode: '00000' } }).expect(422);
  expect(response.body.error.fields).toEqual({
    'billingAddress.province': [expect.any(String)],
    'billingAddress.postalCode': [expect.any(String)],
  });
  expect(await prisma.order.count()).toBe(0);
});

it('canonicalizes Canadian addresses and reuses the reservation on retry', async () => {
  const p = await product();
  const body = orderBody(p.id);
  const first = await request(app).post('/api/v1/orders/guest')
    .send({ ...body, postalCode: ' h2x1y4 ', province: ' qc ' }).expect(201);
  expect(first.body.data.shippingAddress).toMatchObject({ postalCode: 'H2X 1Y4', province: 'QC' });
  const replay = await request(app).post('/api/v1/orders/guest').send({ ...body, postalCode: 'H2X 1Y4' }).expect(201);
  expect(replay.body.data.id).toBe(first.body.data.id);
  expect(await prisma.order.count()).toBe(1);
});

it('checks the complete address when moving to Canada and allows clearing optional fields', async () => {
  const { accessToken } = await registerTestUser();
  const headers = bearer(accessToken);
  const created = await request(app).post('/api/v1/addresses').set(headers)
    .send({ ...address, country: 'FR', province: '', city: 'Paris', postalCode: '75001', phone: '123' }).expect(201);
  const path = '/api/v1/addresses/' + created.body.data.id;
  await request(app).patch(path).set(headers).send({ country: 'CA' }).expect(422);
  const updated = await request(app).patch(path).set(headers)
    .send({ country: 'CA', province: 'qc', postalCode: 'h2x1y4', city: 'Montréal', phone: '' }).expect(200);
  expect(updated.body.data).toMatchObject({ province: 'QC', postalCode: 'H2X 1Y4', phone: null });
  await request(app).patch(path).set(headers).send({ province: '' }).expect(422);
  await request(app).patch(path).set(headers).send({ province: 'ON' }).expect(422);
  await request(app).patch(path).set(headers).send({ postalCode: 'K1A 0B1' }).expect(422);
  expect(await prisma.address.findUniqueOrThrow({ where: { id: created.body.data.id } }))
    .toMatchObject({ province: 'QC', postalCode: 'H2X 1Y4' });
  await request(app).patch(path).set(headers)
    .send({ city: 'Ottawa', province: 'on', postalCode: 'k1a0b1' }).expect(200);
});

it('rejects blank support requests after trimming', async () => {
  await request(app).post('/api/v1/contact').send({ ...contact, message: ' '.repeat(20) }).expect(422);
  expect(await prisma.contactMessage.count()).toBe(0);
});

it('applies each configured tax once after discounts and preserves it when rates or billing differ', async () => {
  Env.SHIPPING_RATES_JSON = [{ country: 'CA', feeCents: 750, freeThresholdCents: 10000 }];
  const rules = [
    { code: 'GST', rateMilliPercent: 5000, taxShipping: true },
    { code: 'QST', rateMilliPercent: 9975, taxShipping: false },
  ];
  Env.TAX_RULES_JSON = TaxRulesJsonSchema.parse(JSON.stringify({ ...destinations, QC: rules }));
  const p = await product();
  await prisma.coupon.create({ data: { code: 'TAXTEST', discountType: 'fixed', discountValue: 100 } });
  const body = { ...orderBody(p.id), province: 'qc', couponCode: 'TAXTEST', billingAddress: { ...address, country: 'FR' } };
  const submit = () => request(app).post('/api/v1/orders/guest').send(body).expect(201);
  const created = (await submit()).body.data;
  const snapshot = { shippingCents: 750, discountCents: 100, taxCents: 1521, totalCents: 12171,
    taxLines: [{ ...rules[0], amountCents: 533 }, { ...rules[1], amountCents: 988 }] };
  expect(created).toMatchObject(snapshot);
  Env.TAX_RULES_JSON = TaxRulesJsonSchema.parse(JSON.stringify(destinations));
  expect((await submit()).body.data).toMatchObject({ ...snapshot, id: created.id });
  const lookup = await request(app).post('/api/v1/orders/guest/lookup').send({ email: body.email, orderNumber: created.orderNumber }).expect(200);
  expect(lookup.body.data).toMatchObject(snapshot);
  expect(await prisma.order.count()).toBe(1);
});

it('rejects client tax overrides and missing rules without consuming inventory or a coupon', async () => {
  const p = await product();
  await prisma.coupon.create({ data: { code: 'NOCHARGE', discountType: 'fixed', discountValue: 100 } });
  const body = { ...orderBody(p.id), couponCode: 'NOCHARGE' };
  await request(app).post('/api/v1/orders/guest').send({ ...body, taxCents: 0 }).expect(422);
  Env.TAX_RULES_JSON = TaxRulesJsonSchema.parse(JSON.stringify(destinations));
  Reflect.deleteProperty(Env.TAX_RULES_JSON, 'QC');
  await request(app).post('/api/v1/orders/guest').send(body).expect(422);
  expect((await prisma.productVariant.findUniqueOrThrow({ where: { id: p.variants[0].id } })).stock).toBe(20);
  expect((await prisma.coupon.findUniqueOrThrow({ where: { code: 'NOCHARGE' } })).currentUses).toBe(0);
  expect(await prisma.order.count()).toBe(0);
});
