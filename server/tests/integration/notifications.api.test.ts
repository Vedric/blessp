import request from 'supertest';
import crypto from 'node:crypto';
import webPush from 'web-push';
import { app, prisma, setupTestDatabase, cleanDatabase, teardownTestDatabase } from '../helpers/test.setup';
import { registerTestUser, createAdminUser } from '../helpers/auth.helper';
import { Env } from '../../src/core/config/env';
import { drainPushQueue } from '../../src/core/push/push';

beforeAll(setupTestDatabase);
afterAll(teardownTestDatabase);
beforeEach(() => {
  const keys = webPush.generateVAPIDKeys();
  Env.WEB_PUSH_PUBLIC_KEY = keys.publicKey;
  Env.WEB_PUSH_PRIVATE_KEY = keys.privateKey;
  Env.WEB_PUSH_SUBJECT = 'mailto:local@example.invalid';
});
afterEach(async () => {
  Env.WEB_PUSH_PUBLIC_KEY = Env.WEB_PUSH_PRIVATE_KEY = Env.WEB_PUSH_SUBJECT = undefined;
  jest.restoreAllMocks();
  await cleanDatabase();
});

type User = Awaited<ReturnType<typeof registerTestUser>>;
const headers = (user: User) => ({ Authorization: 'Bearer ' + user.accessToken, Cookie: 'refreshToken=' + user.refreshToken });
const pushPath = '/api/v1/auth/push';
const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/isolated-test',
  keys: { p256dh: webPush.generateVAPIDKeys().publicKey, auth: crypto.randomBytes(16).toString('base64url') },
};
const subscribe = (user: User) => request(app).put(pushPath).set(headers(user)).send({ subscription, locale: 'fr' });
async function orderFor(user: User) {
  return prisma.order.create({ data: {
    userId: user.id, status: 'processing', paymentStatus: 'paid', totalCents: 5000,
    orderNumber: 'BLP-TEST-ORDER', locale: 'fr',
  } });
}
const shipment = { carrier: 'Postes Canada', trackingNumber: 'TEST123456' };

it('binds opt-in to a live session and rejects unsupported destinations and cross-account changes', async () => {
  const [user, other] = await Promise.all([registerTestUser(), registerTestUser()]);
  await request(app).get(pushPath).expect(401);
  for (const endpoint of ['http://fcm.googleapis.com/test', 'https://example.com/test', 'https://web.push.apple.com.example.org/test']) {
    await request(app).put(pushPath).set(headers(user)).send({ subscription: { ...subscription, endpoint }, locale: 'en' }).expect(422);
  }
  await request(app).put(pushPath).set({ ...headers(user), Cookie: headers(other).Cookie }).send({ subscription, locale: 'en' }).expect(401);
  await subscribe(user).expect(204);
  await subscribe(other).expect(409);
  await request(app).delete(pushPath).set(headers(other)).expect(204);
  const config = await request(app).get(pushPath).set(headers(user)).expect(200);
  expect(config.body.data).toEqual({ publicKey: Env.WEB_PUSH_PUBLIC_KEY, endpointHash: expect.any(String) });
  expect(JSON.stringify(await prisma.pushSubscription.findMany())).not.toContain(subscription.endpoint);
  await request(app).delete(pushPath).set(headers(user)).expect(204);
  expect(await prisma.pushSubscription.count()).toBe(0);
  Env.WEB_PUSH_PUBLIC_KEY = undefined;
  await subscribe(user).expect(422);
});

it('dispatches once, keeps tracking private, retries transient failures and removes expired subscriptions', async () => {
  const user = await registerTestUser();
  const admin = await createAdminUser();
  const order = await orderFor(user);
  const path = '/api/v1/orders/' + order.id + '/status';
  await subscribe(user).expect(204);
  const dispatch = () => request(app).patch(path).set(headers(admin)).send({ status: 'shipped', shipment });
  await request(app).patch(path).set(headers(user)).send({ status: 'shipped', shipment }).expect(403);
  await request(app).patch(path).set(headers(admin)).send({ status: 'shipped', shipment: { carrier: 'Post' } }).expect(422);
  const responses = await Promise.all([dispatch(), dispatch()]);
  expect(responses.map(r => r.status).sort()).toEqual([200, 422]);
  const details = await request(app).get(path.replace('/status', '')).set(headers(user)).expect(200);
  expect(details.body.data).toMatchObject(shipment);
  const email = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: 'order:' + order.id + ':shipped' } });
  expect(email.payload).toMatchObject({ to: user.email, subject: expect.stringContaining('expédiée'), html: expect.stringContaining(shipment.trackingNumber) });
  await subscribe(user).expect(204);
  expect(await prisma.pushDelivery.count()).toBe(1);
  const send = jest.spyOn(webPush, 'sendNotification').mockRejectedValueOnce({ statusCode: 503 }).mockRejectedValueOnce({ statusCode: 410 });
  await Promise.all([drainPushQueue(), drainPushQueue()]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toEqual(subscription);
  expect(JSON.parse(String(send.mock.calls[0][1]))).toEqual({ locale: 'fr' });
  expect((await prisma.pushDelivery.findFirstOrThrow()).attempts).toBe(1);
  await prisma.pushDelivery.updateMany({ data: { availableAt: new Date(0) } });
  await drainPushQueue();
  expect(await prisma.pushSubscription.count()).toBe(0);
  expect(await prisma.pushDelivery.count()).toBe(0);
  await request(app).patch(path).set(headers(admin)).send({ status: 'delivered', shipment }).expect(422);
  await request(app).patch(path).set(headers(admin)).send({ status: 'delivered' }).expect(200);
  expect(await prisma.emailOutbox.count({ where: { id: 'order:' + order.id + ':delivered' } })).toBe(1);
});

it('honours email preferences and cancels pending push when signing out', async () => {
  const user = await registerTestUser();
  const admin = await createAdminUser();
  const order = await orderFor(user);
  await subscribe(user).expect(204);
  await request(app).patch('/api/v1/users/email-preferences').set(headers(user)).send({ orderUpdates: false }).expect(200);
  await request(app).patch('/api/v1/orders/' + order.id + '/status').set(headers(admin)).send({ status: 'shipped' }).expect(200);
  expect(await prisma.emailOutbox.count({ where: { id: 'order:' + order.id + ':shipped' } })).toBe(0);
  expect(await prisma.pushDelivery.count()).toBe(1);
  await request(app).post('/api/v1/auth/logout').set(headers(user)).expect(204);
  expect(await prisma.pushDelivery.count()).toBe(0);
  await subscribe(user).expect(401);
});

it('keeps subscriptions across refresh rotation and clears successfully delivered jobs', async () => {
  const [user, admin] = await Promise.all([registerTestUser(), createAdminUser()]);
  const order = await orderFor(user);
  await subscribe(user).expect(204);
  await request(app).post('/api/v1/auth/refresh').set(headers(user)).expect(200);
  const send = jest.spyOn(webPush, 'sendNotification').mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  await request(app).patch('/api/v1/orders/' + order.id + '/status').set(headers(admin)).send({ status: 'shipped' }).expect(200);
  await drainPushQueue();
  await drainPushQueue();
  expect(send).toHaveBeenCalledTimes(1);
  const [destination, payload, options] = send.mock.calls[0];
  const wire = webPush.generateRequestDetails(destination, payload, options);
  expect(wire.endpoint).toBe(subscription.endpoint);
  expect(wire.body).toBeInstanceOf(Buffer);
  expect(wire.body?.toString()).not.toContain('locale');
  expect(await prisma.pushDelivery.count()).toBe(0);
  expect(await prisma.pushSubscription.count()).toBe(1);
});

it('includes tracking in a guest order lookup and sends updates to the checkout mailbox', async () => {
  const admin = await createAdminUser();
  const email = 'anonymous@example.com';
  const order = await prisma.order.create({ data: {
    guestEmail: email, status: 'processing', paymentStatus: 'paid', totalCents: 5000,
    orderNumber: 'BLP-GUEST-PARCEL', locale: 'en',
  } });
  await request(app).patch('/api/v1/orders/' + order.id + '/status').set(headers(admin)).send({ status: 'shipped', shipment }).expect(200);
  const lookup = (address: string) => request(app).post('/api/v1/orders/guest/lookup').send({ email: address, orderNumber: order.orderNumber });
  await lookup('another@example.com').expect(404);
  expect((await lookup(email).expect(200)).body.data).toMatchObject(shipment);
  const message = await prisma.emailOutbox.findUniqueOrThrow({ where: { id: 'order:' + order.id + ':shipped' } });
  expect(message.payload).toMatchObject({ to: email, subject: expect.stringContaining('Order shipped'), html: expect.stringContaining('/order-status') });
  expect(await prisma.pushDelivery.count()).toBe(0);
});

it('removes all push subscriptions as soon as the password changes', async () => {
  const user = await registerTestUser();
  await subscribe(user).expect(204);
  await request(app).post('/api/v1/users/change-password').set(headers(user))
    .send({ currentPassword: 'TestPassword1', newPassword: 'ChangedPassword123' }).expect(204);
  expect(await prisma.pushSubscription.count({ where: { userId: user.id } })).toBe(0);
});

it('does not send to an expired session even if its job was already queued', async () => {
  const [user, admin] = await Promise.all([registerTestUser(), createAdminUser()]);
  const order = await orderFor(user);
  await subscribe(user).expect(204);
  await request(app).patch('/api/v1/orders/' + order.id + '/status').set(headers(admin)).send({ status: 'shipped' }).expect(200);
  expect(await prisma.pushDelivery.count()).toBe(1);
  await prisma.refreshToken.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } });
  const send = jest.spyOn(webPush, 'sendNotification').mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  await drainPushQueue();
  expect(send).not.toHaveBeenCalled();
  expect(await prisma.pushDelivery.count()).toBe(0);
});

it('rejects a non-string session cookie and still allows local sign-out', async () => {
  const user = await registerTestUser();
  const malformed = { ...headers(user), Cookie: 'refreshToken=' + encodeURIComponent('j:{}') };
  await request(app).get(pushPath).set(malformed).expect(401);
  await request(app).post('/api/v1/auth/refresh').set(malformed).expect(401);
  const logout = await request(app).post('/api/v1/auth/logout').set(malformed).expect(204);
  expect(logout.get('Set-Cookie')?.[0]).toMatch(/^refreshToken=;/);
  await request(app).get(pushPath).set(headers(user)).expect(200);
});
