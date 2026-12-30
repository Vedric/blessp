import { z } from 'zod';
import type { Order } from '@prisma/client';
import { Env } from '../../core/config/env';
import { prisma } from '../../core/database/client';
import { lockResource, transaction } from '../../core/database/transaction';
import { AppError } from '../../core/errors/app.error';
import { ConflictError, NotFoundError, ValidationError } from '../../core/errors/http.errors';
import { logger } from '../../core/observability/logger';
import { notifyOrderUpdate } from './order.notifications';
import { ShipmentSchema, ShippoIdSchema } from './orders.schema';

const interval = 30 * 60 * 1000;
const rateSchema = z.object({ provider: ShipmentSchema.shape.carrier });
const labelSchema = z.object({
  object_id: ShippoIdSchema,
  test: z.boolean(),
  status: z.literal('SUCCESS'),
  metadata: z.string().min(1),
  rate: z.union([rateSchema, ShippoIdSchema]),
  tracking_number: ShipmentSchema.shape.trackingNumber,
  tracking_status: z.enum(['PRE_TRANSIT', 'TRANSIT', 'DELIVERED', 'RETURNED', 'FAILURE', 'UNKNOWN']).nullish(),
});

class TrackingUnavailable extends AppError {
  readonly statusCode = 503;
  readonly code = 'TRACKING_UNAVAILABLE';
}

// Only read previously purchased labels. Never follow a redirect with the private token.
async function readResource(path: 'transactions' | 'rates', id: string, key: string, signal: AbortSignal): Promise<unknown> {
  const url = 'https://api.goshippo.com/' + path + '/' + ShippoIdSchema.parse(id);
  try {
    const response = await fetch(url, {
      headers: { Authorization: 'ShippoToken ' + key, 'SHIPPO-API-VERSION': '2018-02-08' },
      redirect: 'error', signal,
    });
    if (!response.ok) throw new Error();
    return await response.json();
  } catch {
    throw new TrackingUnavailable('Cannot read the shipping label. Try again later.');
  }
}

async function readLabel(id: string) {
  const key = Env.SHIPPO_API_KEY;
  if (!key) throw new TrackingUnavailable('Shippo is not configured.');
  const signal = AbortSignal.timeout(5000);
  const label = labelSchema.safeParse(await readResource('transactions', id, key, signal));
  if (!label.success || label.data.object_id !== id || label.data.test !== key.startsWith('shippo_test_')) {
    throw new ValidationError('Check the label, its tracking number and the Shippo environment.');
  }
  const rate = label.data.rate;
  if (typeof rate !== 'string') return { ...label.data, carrier: rate.provider };
  const details = rateSchema.extend({ object_id: z.literal(rate), test: z.literal(label.data.test) })
    .safeParse(await readResource('rates', rate, key, signal));
  if (!details.success) throw new ValidationError('Shipping rate does not match the label.');
  return { ...label.data, carrier: details.data.provider };
}

function canShip(order: Order) {
  return ['processing', 'shipped'].includes(order.status) && ['paid', 'partially_refunded'].includes(order.paymentStatus) && !order.stockReleasedAt;
}

export async function syncLabel(orderId: string, id: string, attach = false) {
  const current = await prisma.order.findUnique({ where: { id: orderId } });
  if (!current) throw new NotFoundError('Order', orderId);
  const eligible = (order: Order) => canShip(order) && (attach
    ? order.status === 'processing' && !order.shippoId
    : order.shippoId === id);
  if (!eligible(current)) throw new ConflictError('Check the order and its existing shipment.');
  const label = await readLabel(id);
  return transaction(async tx => {
    await lockResource(tx, 'order:' + orderId);
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (!eligible(order) || label.metadata !== order.orderNumber
      || (!attach && (label.tracking_number !== order.trackingNumber || label.carrier !== order.carrier))) {
      throw new ConflictError('The label does not match this order.');
    }
    if (attach) {
      await lockResource(tx, 'shippo:' + id);
      if (await tx.order.findUnique({ where: { shippoId: id } })) throw new ConflictError('Label already in use.');
    }
    const scan = label.tracking_status ?? 'UNKNOWN';
    const state = order.status === 'shipped' && ['UNKNOWN', 'PRE_TRANSIT'].includes(scan) ? 'TRANSIT' : scan;
    if (attach && ['FAILURE', 'RETURNED'].includes(state)) throw new ValidationError('This parcel cannot be dispatched.');
    const terminal = ['DELIVERED', 'RETURNED', 'FAILURE'].includes(state);
    const dispatched = state === 'TRANSIT' || state === 'DELIVERED';
    const shipped = dispatched && order.status === 'processing';
    const status = state === 'DELIVERED' ? 'delivered' : shipped ? 'shipped' : order.status;
    const updated = await tx.order.update({ where: { id: orderId }, data: {
      shippoId: id, shippoState: state, shippoNextCheck: terminal ? null : new Date(Date.now() + interval),
      carrier: label.carrier, trackingNumber: label.tracking_number, status,
    } });
    if (shipped) await tx.orderStatusHistory.create({ data: { orderId, status: 'shipped' } });
    if (status === 'delivered') await tx.orderStatusHistory.create({ data: { orderId, status } });
    // If both scans arrive together, send only the most recent update.
    if (status !== order.status && (status === 'shipped' || status === 'delivered')) await notifyOrderUpdate(tx, updated, status);
  });
}

export async function detachLabel(orderId: string, id: string) {
  await transaction(async tx => {
    await lockResource(tx, 'order:' + orderId);
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order || order.shippoId !== id || !['processing', 'shipped'].includes(order.status)) throw new ConflictError('Shipment has changed.');
    await tx.order.update({ where: { id: orderId }, data: {
      shippoId: null, shippoState: null, shippoNextCheck: null,
      ...(order.status === 'processing' ? { carrier: null, trackingNumber: null } : {}),
    } });
  });
}

// Claim one due parcel per tick across workers. An interrupted read becomes eligible again.
export async function pollShipment() {
  if (!Env.SHIPPO_API_KEY) return;
  const due = await prisma.order.findFirst({
    where: { shippoNextCheck: { lte: new Date() }, status: { in: ['processing', 'shipped'] }, paymentStatus: { in: ['paid', 'partially_refunded'] } },
    orderBy: { shippoNextCheck: 'asc' }, select: { id: true, shippoId: true, shippoNextCheck: true },
  });
  if (!due?.shippoId) return;
  const retryAt = new Date(Date.now() + interval);
  const claim = await prisma.order.updateMany({ where: due, data: { shippoNextCheck: retryAt } });
  if (!claim.count) return;
  try {
    await syncLabel(due.id, due.shippoId);
  } catch {
    await prisma.order.updateMany({ where: { id: due.id, shippoId: due.shippoId, shippoNextCheck: retryAt }, data: { shippoState: 'UNAVAILABLE' } });
    logger.warn({ orderId: due.id }, 'Shipment update failed. Will retry.');
  }
}
