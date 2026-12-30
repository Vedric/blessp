import request from 'supertest';
import { app, prisma, setupTestDatabase, cleanDatabase, teardownTestDatabase } from '../helpers/test.setup';
import { registerTestUser, createAdminUser } from '../helpers/auth.helper';
import { Env } from '../../src/core/config/env';
import { detachLabel, pollShipment, syncLabel } from '../../src/features/orders/shippo';
import { trackingLink } from '../../src/features/orders/tracking';

const id = 'a'.repeat(32);
const label = {
  status: 'SUCCESS', object_id: id, test: true, metadata: 'BLP-TEST-ORDER',
  tracking_number: 'CA123456789', rate: { provider: 'Canada Post' }, tracking_status: 'PRE_TRANSIT',
  tracking_url_provider: 'https://example.invalid/',
};
const guest = { email: 'parcel@example.invalid', orderNumber: label.metadata };
const parcel = (status = 'processing', paymentStatus = 'paid') => prisma.order.create({ data: {
  orderNumber: guest.orderNumber, guestEmail: guest.email, status, paymentStatus,
  totalCents: 5000, locale: 'fr', transactionKey: 'pi_order',
} });
const due = () => prisma.order.updateMany({ data: { shippoNextCheck: new Date(0) } });
const reply = (data = {}) => Response.json({ ...label, ...data });
const lookup = () => request(app).post('/api/v1/orders/guest/lookup').send(guest).expect(200).expect('Cache-Control', /no-store/);
const headers = (user: Awaited<ReturnType<typeof registerTestUser>>) => ({ Authorization: 'Bearer ' + user.accessToken, Cookie: 'refreshToken=' + user.refreshToken });
let remote: jest.SpiedFunction<typeof fetch>;

beforeAll(setupTestDatabase);
afterAll(teardownTestDatabase);
beforeEach(() => {
  Env.SHIPPO_API_KEY = 'shippo_test_fixture';
  remote = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Offline'));
});
afterEach(async () => {
  Env.SHIPPO_API_KEY = undefined;
  jest.restoreAllMocks();
  await cleanDatabase();
});

it('limits attachment to an admin, hides unscanned labels and reconciles exactly once across workers', async () => {
  const admin = headers(await createAdminUser());
  const user = headers(await registerTestUser());
  const order = await parcel();
  const url = '/api/v1/orders/' + order.id;
  const attach = () => request(app).post(url + '/shipping-label');
  const body = { action: 'attach', id };
  await attach().send(body).expect(401);
  await attach().set(user).send(body).expect(403);
  await attach().set(admin).send({ ...body, tracking_status: 'DELIVERED' }).expect(422);
  await attach().set(admin).send({ ...body, id: '../' }).expect(422);
  expect(remote).not.toHaveBeenCalled();
  remote.mockResolvedValueOnce(reply());
  const result = await attach().set(admin).send(body).expect(200);
  expect(result.body.data).toMatchObject({ transactionKey: 'pi_order', status: 'processing', shippo: { enabled: true, id, state: 'PRE_TRANSIT' } });
  expect(remote).toHaveBeenCalledWith('https://api.goshippo.com/transactions/' + id, expect.objectContaining({
    redirect: 'error', headers: { Authorization: 'ShippoToken shippo_test_fixture', 'SHIPPO-API-VERSION': '2018-02-08' },
  }));
  const unscanned = (await lookup()).body.data;
  expect(unscanned).toMatchObject({ transactionKey: null, trackingNumber: null, trackingUrl: null, carrier: null });
  expect(unscanned).not.toHaveProperty('shippo');
  await request(app).patch(url + '/status').set(admin).send({ status: 'shipped' }).expect(409);
  await attach().set(admin).send(body).expect(409);
  await pollShipment();
  expect(remote).toHaveBeenCalledTimes(1);
  const event = (name: string) => ({ id: 'order:' + order.id + ':' + name });
  expect(await prisma.emailOutbox.count({ where: event('shipped') })).toBe(0);
  await due();
  remote.mockResolvedValueOnce(reply({ tracking_status: 'TRANSIT' }));
  await Promise.all([pollShipment(), pollShipment()]);
  expect(remote).toHaveBeenCalledTimes(2);
  const link = 'https://www.canadapost-postescanada.ca/track-reperage/fr#/details/CA123456789';
  expect((await lookup()).body.data).toMatchObject({ status: 'shipped', trackingNumber: label.tracking_number, trackingUrl: link });
  expect((await prisma.emailOutbox.findUniqueOrThrow({ where: event('shipped') })).payload).toMatchObject({ html: expect.stringContaining(link) });
  for (const tracking_status of ['TRANSIT', 'PRE_TRANSIT', 'DELIVERED']) {
    await due();
    remote.mockResolvedValueOnce(reply({ tracking_status }));
    await pollShipment();
    if (tracking_status === 'PRE_TRANSIT') {
      expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: 'shipped', shippoState: 'TRANSIT' });
    }
  }
  expect((await lookup()).body.data.status).toBe('delivered');
  await pollShipment();
  expect(remote).toHaveBeenCalledTimes(5);
  expect(await prisma.orderStatusHistory.count({ where: { orderId: order.id } })).toBe(2);
  expect(await prisma.emailOutbox.count({ where: event('delivered') })).toBe(1);
  await attach().set(admin).send({ action: 'detach', id }).expect(409);
});

it.each([
  { status: 'ERROR' }, { metadata: 'other' }, { object_id: 'b'.repeat(32) }, { test: false },
  { tracking_number: '' }, { tracking_number: 'evil/path' }, { rate: { provider: '<img>' } },
  { tracking_status: 'RETURNED' }, { tracking_status: 'FAILURE' }, { tracking_status: 'INVALID' },
])('leaves the order untouched when the label is not usable %j', async override => {
  const order = await parcel();
  remote.mockResolvedValueOnce(reply(override));
  await expect(syncLabel(order.id, id, true)).rejects.toThrow();
  expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ shippoId: null, status: 'processing', trackingNumber: null });
  expect(await prisma.emailOutbox.count()).toBe(0);
});

it('can read a separate rate reference and checks its owner environment', async () => {
  const order = await parcel();
  const rate = 'b'.repeat(32);
  remote.mockResolvedValueOnce(reply({ rate })).mockResolvedValueOnce(Response.json({ object_id: rate, test: false, provider: 'UPS' }));
  await expect(syncLabel(order.id, id, true)).rejects.toMatchObject({ statusCode: 422 });
  expect(remote).toHaveBeenLastCalledWith('https://api.goshippo.com/rates/' + rate, expect.objectContaining({ redirect: 'error' }));
  remote.mockResolvedValueOnce(reply({ rate })).mockResolvedValueOnce(Response.json({ object_id: rate, test: true, provider: 'UPS' }));
  await syncLabel(order.id, id, true);
  expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ carrier: 'UPS', status: 'processing' });
});

it('handles outages, an invalid reply, a changed identity and a missed dispatch scan', async () => {
  const order = await parcel();
  const attach = () => syncLabel(order.id, id, true);
  remote.mockResolvedValueOnce(new Response(null, { status: 429 }));
  await expect(attach()).rejects.toMatchObject({ statusCode: 503 });
  remote.mockResolvedValueOnce(reply({ tracking_status: null }));
  await attach();
  for (const failure of [null, { tracking_number: 'WRONG' }, { rate: { provider: 'UPS' } }]) {
    await due();
    if (failure) remote.mockResolvedValueOnce(reply({ ...failure, tracking_status: 'DELIVERED' }));
    await pollShipment();
    const saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved).toMatchObject({ shippoState: 'UNAVAILABLE', status: 'processing', trackingNumber: label.tracking_number });
    expect(saved.shippoNextCheck!.getTime()).toBeGreaterThan(Date.now());
  }
  await due();
  remote.mockResolvedValueOnce(reply({ tracking_status: 'DELIVERED' }));
  await pollShipment();
  expect((await lookup()).body.data.status).toBe('delivered');
  expect(await prisma.emailOutbox.count()).toBe(1);
  expect(await prisma.emailOutbox.findFirstOrThrow()).toMatchObject({ id: 'order:' + order.id + ':delivered' });
});

it.each([['pending', 'pending'], ['processing', 'refunded'], ['cancelled', 'paid'], ['delivered', 'paid']])('rejects %s / %s without provider access', async (status, payment) => {
  const order = await parcel(status, payment);
  await expect(syncLabel(order.id, id, true)).rejects.toMatchObject({ statusCode: 409 });
  expect(remote).not.toHaveBeenCalled();
});

it('checks the payment again if a refund arrives during provider I/O', async () => {
  const order = await parcel();
  remote.mockImplementationOnce(async () => {
    await prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'refunded' } });
    return reply({ tracking_status: 'TRANSIT' });
  });
  await expect(syncLabel(order.id, id, true)).rejects.toMatchObject({ statusCode: 409 });
  expect(await prisma.emailOutbox.count()).toBe(0);
});

it('does not auto-refund or restock a returned parcel and supports manual fallback if disconnected', async () => {
  const order = await parcel();
  const admin = headers(await createAdminUser());
  const url = '/api/v1/orders/' + order.id;
  remote.mockResolvedValueOnce(reply({ tracking_status: 'TRANSIT' }));
  await syncLabel(order.id, id, true);
  remote.mockResolvedValueOnce(reply({ tracking_status: 'RETURNED' }));
  await due();
  await pollShipment();
  expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
    shippoNextCheck: null, shippoState: 'RETURNED', paymentStatus: 'paid', status: 'shipped', stockReleasedAt: null,
  });
  Env.SHIPPO_API_KEY = undefined;
  await pollShipment();
  const detached = await request(app).post(url + '/shipping-label').set(admin).send({ action: 'detach', id }).expect(200);
  expect(detached.body.data).toMatchObject({ shippo: { enabled: false, id: null }, trackingNumber: label.tracking_number });
  await request(app).patch(url + '/status').set(admin).send({ status: 'delivered' }).expect(200);
});

it('rejects unavailable integration and never applies a stale scan after disconnection', async () => {
  const order = await parcel();
  Env.SHIPPO_API_KEY = undefined;
  await expect(syncLabel(order.id, id, true)).rejects.toMatchObject({ statusCode: 503 });
  expect(remote).not.toHaveBeenCalled();
  Env.SHIPPO_API_KEY = 'shippo_test_fixture';
  remote.mockResolvedValueOnce(reply());
  await syncLabel(order.id, id, true);
  remote.mockImplementationOnce(async () => {
    await detachLabel(order.id, id);
    return reply({ tracking_status: 'TRANSIT' });
  });
  await due();
  await pollShipment();
  expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
    status: 'processing', shippoId: null, shippoState: null, trackingNumber: null, carrier: null,
  });
});

it('only builds links to known carriers from validated numbers', () => {
  expect(trackingLink('UPS', '1Z1111')).toBe('https://www.ups.com/track?tracknum=1Z1111');
  expect(trackingLink('FedEx', '1111')).toBe('https://www.fedex.com/fedextrack/?trknbr=1111');
  expect(trackingLink('Postes Canada', '1111')).toContain('/en#/details/1111');
  expect(trackingLink('UPS', 'evil&url=abc')).toBeNull();
  expect(trackingLink('unknown', '1111')).toBeNull();
});
