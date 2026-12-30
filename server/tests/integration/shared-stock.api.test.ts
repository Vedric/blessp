import Stripe from 'stripe';
import { PaymentsService } from '../../src/features/payments/payments.service';
import { OrdersRepository } from '../../src/features/orders/orders.repository';
import request from 'supertest';
import crypto from 'node:crypto';
import { app, prisma, setupTestDatabase, cleanDatabase, teardownTestDatabase } from '../helpers/test.setup';
import { createAdminUser, registerTestUser } from '../helpers/auth.helper';

beforeAll(setupTestDatabase);
afterEach(cleanDatabase);
afterAll(teardownTestDatabase);

const root = '/api/v1/admin/inventory';
const address = { firstName: 'Test', lastName: 'Client', addressLine1: '1 Test Street', city: 'Montreal', province: 'QC', postalCode: 'H2X 1Y4', country: 'CA' };
const email = 'sets@example.com';
const line = (productId: string, quantity = 1) => ({ productId, size: 'M', color: 'Black', quantity });
const buy = (items: ReturnType<typeof line>[], checkoutKey = crypto.randomUUID()) =>
  request(app).post('/api/v1/orders/guest').send({ ...address, email, checkoutKey, items });
const cancel = (orderId: string) => request(app).post('/api/v1/payments/cancel').send({ orderId, email });
const stock = async (id: string) => (await prisma.productVariant.findUniqueOrThrow({ where: { id } })).stock;
async function variant(category: string, stock: number, isActive = true, size = 'M', color = 'Black') {
  const product = await prisma.product.create({ data: {
    name: category + ' example', price: category === 'sets' ? 11900 : 7900,
    category, isActive, sizes: [size], colors: [color], variants: { create: { size, color, stock } },
  }, include: { variants: true } });
  return product.variants[0];
}
async function fixture(a = 3, b = 2, separate = 0) {
  const admin = await createAdminUser();
  const auth = { Authorization: 'Bearer ' + admin.accessToken };
  const top = await variant('hoodies', a);
  const pants = await variant('pants', b, false);
  const set = await variant('sets', separate);
  const path = root + '/' + set.id + '/components';
  const components = { hoodieId: top.id, pantsId: pants.id };
  const link = () => request(app).put(path).set(auth).send({ expected: null, components });
  const units = () => Promise.all([stock(top.id), stock(pants.id), stock(set.id)]);
  return { auth, top, pants, set, path, components, link, units };
}

it('shares the physical pieces without duplicating inventory, prices or order lines', async () => {
  const { top, pants, set, auth, link, units } = await fixture();
  await link().expect(200);
  const list = await request(app).get(root + '?status=low').set(auth).expect(200);
  expect(list.body.data).toMatchObject({ available: 5, pagination: { totalItems: 3 } });
  expect(list.body.data.items).toContainEqual(expect.objectContaining({ id: set.id, stock: 2 }));
  const url = '/api/v1/products/' + set.productId;
  expect((await request(app).get(url).expect(200)).body.data.hasLowStock).toBe(true);
  const variants = (await request(app).get(url + '/variants').expect(200)).body.data;
  expect(variants[0].stock).toBe(2);
  expect(JSON.stringify(variants)).not.toContain(pants.id);
  await buy([line(pants.productId)]).expect(422);
  const key = crypto.randomUUID();
  const cart = [line(set.productId), line(top.productId), line(set.productId)];
  const order = (await buy(cart, key).expect(201)).body.data;
  expect(order.totalCents).toBe(31700);
  expect(order.items).toHaveLength(2);
  expect(JSON.stringify(order)).not.toContain(pants.id);
  expect(order.items.every((item: object) => !('components' in item))).toBe(true);
  await prisma.product.update({ where: { id: pants.productId }, data: { name: 'New name' } });
  const adminOrder = (await request(app).get('/api/v1/orders/' + order.id).set(auth).expect(200)).body.data;
  expect(adminOrder.items).toContainEqual(expect.objectContaining({ components: ['hoodies example', 'pants example'] }));
  const guest = (await request(app).post('/api/v1/orders/guest/lookup').send({ email, orderNumber: order.orderNumber }).expect(200)).body.data;
  expect(guest).toEqual(order);
  expect((await buy(cart, key).expect(201)).body.data.id).toBe(order.id);
  expect(await units()).toEqual([0, 0, 0]);
  expect((await request(app).get(url + '/variants')).body.data[0].stock).toBe(0);
  await Promise.all([cancel(order.id).expect(204), cancel(order.id).expect(204)]);
  expect(await units()).toEqual([3, 2, 0]);
});

it('allows exactly one of 32 buyers to take the last hoodie, separately or in a set', async () => {
  const { top, set, link, units } = await fixture(1, 1);
  await link().expect(200);
  const responses = await Promise.all(Array.from({ length: 32 }, (_, i) => buy([line(i % 2 ? top.productId : set.productId)])));
  const winners = responses.filter(r => r.status === 201);
  expect(winners).toHaveLength(1);
  expect(responses.filter(r => r.status === 422 && r.body.error.code === 'INSUFFICIENT_STOCK')).toHaveLength(31);
  const winner = winners[0].body.data;
  expect(await units()).toEqual([0, winner.items[0].productId === set.productId ? 0 : 1, 0]);
  expect(await prisma.order.count()).toBe(1);
  await cancel(winner.id).expect(204);
  expect(await units()).toEqual([1, 1, 0]);
});

it('aggregates overlapping demand across two sets and a single, preserving the member cart on failure', async () => {
  const { auth, top, set, components, link, units } = await fixture(2, 3);
  await link().expect(200);
  const other = await variant('sets', 0);
  await request(app).put(root + '/' + other.id + '/components').set(auth).send({ expected: null, components }).expect(200);
  const user = await registerTestUser();
  const items = [line(top.productId), line(set.productId), line(other.productId)];
  const member = { Authorization: 'Bearer ' + user.accessToken };
  for (const item of items) await request(app).post('/api/v1/cart').set(member).send(item).expect(201);
  const payload = { ...address, checkoutKey: crypto.randomUUID() };
  const submit = () => request(app).post('/api/v1/orders').set(member).send(payload);
  const failure = await submit().expect(422);
  expect(failure.body.error.code).toBe('INSUFFICIENT_STOCK');
  expect(await units()).toEqual([2, 3, 0]);
  expect(await prisma.order.count()).toBe(0);
  expect(await prisma.cartItem.count()).toBe(3);
  await prisma.cartItem.deleteMany({ where: { userId: user.id, productId: top.productId } });
  const result = await submit().expect(201);
  expect(result.body.data.totalCents).toBe(23800);
  expect(await units()).toEqual([0, 1, 0]);
  const exported = (await request(app).get('/api/v1/users/export').set(member).expect(200)).body.data;
  expect(exported.orders[0].items).toHaveLength(2);
  expect(exported.orders[0].items[0]).toMatchObject({ productName: 'sets example', quantity: 1 });
  expect(JSON.stringify(exported)).not.toContain('reservedVariantIds');
  expect(JSON.stringify(exported)).not.toContain('reservedPartLabels');
  expect(JSON.stringify(exported)).not.toContain(components.pantsId);
  await request(app).patch('/api/v1/orders/' + result.body.data.id + '/status').set(auth).send({ status: 'cancelled' }).expect(200);
  expect(await units()).toEqual([2, 3, 0]);
});

it('keeps the original reservation when an admin replaces or removes a component before expiry', async () => {
  const { link, components, auth, path, set, units } = await fixture();
  await link().expect(200);
  const order = (await buy([line(set.productId)]).expect(201)).body.data;
  const replacement = await variant('pants', 12);
  const next = { ...components, pantsId: replacement.id };
  await request(app).put(path).set(auth).send({ expected: components, components: next }).expect(200);
  await request(app).put(path).set(auth).send({ expected: components, components: null }).expect(409);
  expect((await request(app).get('/api/v1/products/' + set.productId + '/variants')).body.data[0].stock).toBe(2);
  await request(app).put(path).set(auth).send({ expected: next, components: null }).expect(200);
  expect(await units()).toEqual([2, 1, 0]);
  await prisma.order.update({ where: { id: order.id }, data: { expiresAt: new Date(0) } });
  const payments = new PaymentsService(new OrdersRepository());
  await Promise.all([payments.expireReservations(), cancel(order.id).expect(204)]);
  expect(await units()).toEqual([3, 2, 0]);
  expect(await stock(replacement.id)).toBe(12);
  expect(await prisma.orderStatusHistory.count({ where: { status: 'cancelled' } })).toBe(1);
  await buy([line(set.productId)]).expect(422);
});

it.each([true, false])('protects separate quantities and reservations during conversion, legacy=%s', async legacy => {
  const { set, link, units } = await fixture(1, 1, 1);
  await link().expect(409);
  const order = (await buy([line(set.productId)]).expect(201)).body.data;
  if (legacy) await prisma.orderItem.updateMany({ where: { orderId: order.id }, data: { reservedVariantIds: [] } });
  expect(await units()).toEqual([1, 1, 0]);
  await link().expect(409);
  await cancel(order.id).expect(204);
  expect(await units()).toEqual([1, 1, 1]);
  expect(await prisma.stockAdjustment.count()).toBe(0);
});

it('blocks direct stock changes, mismatched parts, nested sets and unauthorized composition requests', async () => {
  const { auth, path, components, link, set, units, top } = await fixture();
  const user = await registerTestUser();
  for (const headers of [{}, { Authorization: 'Bearer ' + user.accessToken }]) {
    const status = headers.Authorization ? 403 : 401;
    await request(app).get(path).set(headers).expect(status);
    await request(app).put(path).set(headers).send({ expected: null, components }).expect(status);
  }
  await request(app).put(path).set(auth).send({ components }).expect(422);
  const invalid = [set, top, await variant('sets', 0), await variant('pants', 1, true, 'L'), await variant('pants', 1, true, 'M', 'Pink')];
  for (const part of invalid) {
    await request(app).put(path).set(auth).send({ expected: null, components: { ...components, pantsId: part.id } }).expect(422);
  }
  expect((await request(app).get(path).set(auth).expect(200)).body.data).toHaveLength(2);
  await request(app).put(root + '/' + top.id + '/components').set(auth).send({ expected: null, components }).expect(422);
  const results = await Promise.all([link(), link()]);
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  const adjustment = { stock: 7, expectedStock: 0, reason: 'restock', requestId: crypto.randomUUID() };
  await request(app).post(root + '/' + set.id + '/adjustments').set(auth).send(adjustment).expect(409);
  await request(app).put('/api/v1/admin/products/' + set.productId + '/variants').set(auth)
    .send({ variants: [{ stock: 7, expectedStock: 0, size: 'M', color: 'Black' }] }).expect(409);
  expect(await units()).toEqual([3, 2, 0]);
  const change = await prisma.stockAdjustment.findFirstOrThrow();
  expect(change.reason).toBe('composition');
  expect(change.note).toContain(components.hoodieId);
});

it('fails closed if a component disappears and recovers after a valid relink', async () => {
  const { auth, path, components, link, set, units, pants } = await fixture();
  await link().expect(200);
  await prisma.product.update({ where: { id: pants.productId }, data: { deletedAt: new Date() } });
  const url = '/api/v1/products/' + set.productId + '/variants';
  expect((await request(app).get(url).expect(200)).body.data[0].stock).toBe(0);
  await buy([line(set.productId)]).expect(422);
  expect(await units()).toEqual([3, 2, 0]);
  const replacement = await variant('pants', 10);
  await request(app).put(path).set(auth).send({ expected: components, components: { ...components, pantsId: replacement.id } }).expect(200);
  expect((await request(app).get(url).expect(200)).body.data[0].stock).toBe(3);
  await buy([line(set.productId)]).expect(201);
  expect(await units()).toEqual([2, 2, 0]);
  expect(await stock(replacement.id)).toBe(9);
});

it('keeps a refunded set out of stock until both inspected pieces are recorded', async () => {
  const { top, pants, set, auth, units, link } = await fixture(1, 1);
  await link().expect(200);
  const { id, totalCents } = (await buy([line(set.productId)]).expect(201)).body.data;
  const transactionKey = 'pi_shared';
  await prisma.order.update({ where: { id }, data: { transactionKey } });
  for (const type of ['payment_intent.succeeded', 'charge.refunded']) {
    const payload = JSON.stringify({ id: 'evt_' + type, type, livemode: false, data: { object: {
      id: type === 'charge.refunded' ? 'ch_shared' : transactionKey, payment_intent: transactionKey,
      amount: totalCents, amount_received: totalCents, amount_refunded: type === 'charge.refunded' ? totalCents : 0,
      currency: 'cad', metadata: { orderId: id },
    } } });
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET! });
    const event = () => request(app).post('/api/v1/payments/webhook').set('Content-Type', 'application/json').set('stripe-signature', signature).send(payload).expect(200);
    await Promise.all([event(), event()]);
    expect(await units()).toEqual([0, 0, 0]);
  }
  expect((await prisma.order.findUniqueOrThrow({ where: { id } })).paymentStatus).toBe('refunded');
  for (const piece of [pants, top]) {
    const adjustment = { stock: 1, expectedStock: 0, reason: 'return', requestId: crypto.randomUUID() };
    await request(app).post(root + '/' + piece.id + '/adjustments').set(auth).send(adjustment).expect(200);
    const variants = await request(app).get('/api/v1/products/' + set.productId + '/variants').expect(200);
    expect(variants.body.data[0].stock).toBe(piece === top ? 1 : 0);
  }
  expect(await units()).toEqual([1, 1, 0]);
});

it('protects linked variants during product edits and deletion, but allows hiding a piece from single sales', async () => {
  const { top, pants, set, auth, link, path, components } = await fixture();
  await link().expect(200);
  const api = '/api/v1/admin/products/';
  await request(app).delete(api + pants.productId).set(auth).expect(409);
  await request(app).patch(api + top.productId).set(auth).send({ sizes: ['L'] }).expect(409);
  await request(app).patch(api + set.productId).set(auth).send({ category: 'pants' }).expect(409);
  await request(app).patch(api + pants.productId).set(auth).send({ colors: [] }).expect(409);
  await request(app).patch(api + top.productId).set(auth).send({ isActive: false, sizes: ['M', 'XL'] }).expect(200);
  await buy([line(top.productId)]).expect(422);
  await buy([line(set.productId)]).expect(201);
  await request(app).put(path).set(auth).send({ expected: components, components: null }).expect(200);
  await request(app).delete(api + pants.productId).set(auth).expect(204);
});

it('can retry a failed checkout without spending any parts or coupon quota', async () => {
  const { set, link, units } = await fixture(1, 1);
  await link().expect(200);
  const checkoutKey = crypto.randomUUID();
  await prisma.coupon.create({ data: { code: 'EMPTY', discountType: 'fixed', discountValue: 500, maxUses: 1, currentUses: 1 } });
  const checkout = () => request(app).post('/api/v1/orders/guest').send({ ...address, email, checkoutKey, couponCode: 'EMPTY', items: [line(set.productId)] });
  await checkout().expect(422);
  expect(await units()).toEqual([1, 1, 0]);
  expect(await prisma.order.count()).toBe(0);
  await prisma.coupon.update({ where: { code: 'EMPTY' }, data: { currentUses: 0 } });
  const results = await Promise.all(Array.from({ length: 10 }, () => checkout().expect(201)));
  expect(new Set(results.map(r => r.body.data.id)).size).toBe(1);
  expect(await units()).toEqual([0, 0, 0]);
  expect((await prisma.coupon.findUniqueOrThrow({ where: { code: 'EMPTY' } })).currentUses).toBe(1);
  await cancel(results[0].body.data.id).expect(204);
  expect(await units()).toEqual([1, 1, 0]);
  expect((await prisma.coupon.findUniqueOrThrow({ where: { code: 'EMPTY' } })).currentUses).toBe(0);
});
