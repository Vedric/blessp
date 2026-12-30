import { Env } from '../../core/config/env';
import { detachLabel, syncLabel } from './shippo';
import { trackingLink } from './tracking';
import { reserveItems, returnItems } from '../inventory/reservations';
import { notifyOrderUpdate } from './order.notifications';
import crypto from 'node:crypto';
import type { TaxLine } from '../../core/config/commerce.schema';
import { quoteShipping, quoteTaxes } from '../commerce/commerce.service';
import { Prisma, type Order, type OrderItem } from '@prisma/client';
import { NotFoundError, ForbiddenError, ValidationError, ConflictError } from '../../core/errors/http.errors';
import { OrdersRepository, generateOrderNumber } from './orders.repository';
import { OrderResponse, OrderItemResponse, CreateOrderDto, OrderQueryParams } from './orders.types';
import { transaction, lockResource } from '../../core/database/transaction';
import { MAX_AMOUNT_CENTS } from '../../core/types/money';

interface GuestOrderDto extends CreateOrderDto {
  email: string;
  items: Array<{ productId: string; quantity: number; size?: string; color?: string }>;
}

export const VALID_STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ['cancelled'], paid: ['confirmed'], confirmed: ['processing'],
  processing: ['shipped'], shipped: ['delivered'], delivered: [], cancelled: [], refunded: [],
};

/** Caller holds the order lock. A reservation is returned at most once. */
export async function releaseReservation(tx: Prisma.TransactionClient, order: Order & { items: OrderItem[] }): Promise<void> {
  if (order.stockReleasedAt || order.paymentStatus !== 'pending') return;
  if (!order.checkoutKey || !order.expiresAt) throw new ValidationError('Legacy order inventory must be reconciled manually before cancellation.');
  await returnItems(tx, order.items);
  if (order.couponReserved && order.couponCode) await tx.coupon.updateMany({ where: { code: order.couponCode, currentUses: { gt: 0 } }, data: { currentUses: { decrement: 1 } } });
  await tx.order.update({ where: { id: order.id }, data: { stockReleasedAt: new Date(), couponReserved: false, status: 'cancelled' } });
}

export class OrdersService {
  constructor(private readonly ordersRepository: OrdersRepository) {}

  async createOrder(userId: string, dto: CreateOrderDto): Promise<OrderResponse> {
    return this.placeOrder(userId, dto);
  }

  async createGuestOrder(dto: GuestOrderDto): Promise<OrderResponse> {
    return this.placeOrder(null, dto);
  }

  private async placeOrder(userId: string | null, dto: CreateOrderDto | GuestOrderDto): Promise<OrderResponse> {
    const checkoutKey = dto.checkoutKey ?? crypto.randomUUID();
    const requestHash = crypto.createHash('sha256').update(JSON.stringify({ userId, ...dto })).digest('hex');
    const order = await transaction(async (tx) => {
      await lockResource(tx, `checkout:${checkoutKey}`);
      const prior = await tx.order.findUnique({ where: { checkoutKey }, include: { items: true } });
      if (prior) {
        if (prior.userId !== userId || prior.requestHash !== requestHash) throw new ConflictError('Checkout key already used for different details.');
        if (prior.status === 'cancelled') throw new ConflictError('Reservation expired. Start a new checkout.');
        return prior;
      }
      // Validate the destination before reserving stock or consuming a coupon.
      quoteShipping(dto.country, 0);
      const cart = userId
        ? await tx.cartItem.findMany({ where: { userId } })
        : (dto as GuestOrderDto).items;
      if (!cart?.length) throw new ValidationError('Cannot create an order with an empty cart.');
      // Aggregate duplicates before checking or decrementing stock.
      const lines = new Map<string, { productId: string; quantity: number; size: string; color: string }>();
      for (const item of cart) {
        if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) throw new ValidationError('Invalid item quantity.');
        const line = { productId: item.productId, quantity: item.quantity, size: item.size ?? '', color: item.color ?? '' };
        const key = JSON.stringify([line.productId, line.size, line.color]);
        const previous = lines.get(key);
        line.quantity += previous?.quantity ?? 0;
        if (line.quantity > 100) throw new ValidationError('Maximum quantity is 100 per variant.');
        lines.set(key, line);
      }
      const items = await reserveItems(tx, [...lines.values()]);
      const subtotal = items.reduce((sum, i) => sum + i.quantity * i.unitPriceCents, 0);
      if (!Number.isSafeInteger(subtotal) || subtotal > MAX_AMOUNT_CENTS) throw new ValidationError('Order subtotal exceeds the supported amount.');
      let discountCents = 0;
      let couponCode: string | null = null;
      if (dto.couponCode) {
        couponCode = dto.couponCode.toUpperCase();
        await lockResource(tx, `coupon:${couponCode}`);
        const coupon = await tx.coupon.findUnique({ where: { code: couponCode } });
        if (!coupon || !coupon.isActive || (coupon.userId && coupon.userId !== userId) || (coupon.expiresAt && coupon.expiresAt <= new Date()) || (coupon.maxUses !== null && coupon.currentUses >= coupon.maxUses) || (coupon.minOrderCents !== null && subtotal < coupon.minOrderCents)) throw new ValidationError('Coupon is unavailable for this order.');
        discountCents = Math.min(subtotal, coupon.discountType === 'percentage' ? Math.round(subtotal * coupon.discountValue / 100) : coupon.discountValue);
        await tx.coupon.update({ where: { id: coupon.id }, data: { currentUses: { increment: 1 } } });
      }
      const shippingCents = quoteShipping(dto.country, subtotal - discountCents);
      const taxLines = quoteTaxes(dto.province, subtotal - discountCents, shippingCents);
      const taxCents = taxLines.reduce((sum, line) => sum + line.amountCents, 0);
      const totalCents = subtotal - discountCents + shippingCents + taxCents;
      if (!Number.isSafeInteger(totalCents) || totalCents > MAX_AMOUNT_CENTS) throw new ValidationError('Order total exceeds the supported amount.');
      const { firstName, lastName, phone, addressLine1, addressLine2, city, postalCode, province, country } = dto;
      return tx.order.create({ data: {
        locale: dto.locale ?? 'en',
        userId, guestEmail: userId ? null : (dto as GuestOrderDto).email.toLowerCase(),
        checkoutKey, requestHash, orderNumber: generateOrderNumber(), totalCents,
        discountCents, shippingCents, taxCents, taxLines, couponCode, couponReserved: !!couponCode, expiresAt: new Date(Date.now() + 30 * 60000),
        shippingAddress: { firstName, lastName, phone, addressLine1, addressLine2, city, postalCode, province, country },
        billingAddress: dto.billingAddress ?? Prisma.JsonNull,
        items: { create: items }, statusHistory: { create: { status: 'pending', note: 'Inventory reserved for 30 minutes; payment pending.' } },
      }, include: { items: true } });
    });
    return this.toOrderResponse(order);
  }

  /**
   * Public endpoint for guests to retrieve their order using the order
   * number printed on their receipt plus the email they used at checkout.
   * Returns 404 to avoid leaking which of the two fields is wrong.
   */
  async lookupGuestOrder(orderNumber: string, email: string): Promise<OrderResponse> {
    const order = await this.ordersRepository.findGuestByOrderNumberAndEmail(orderNumber, email);
    if (!order) {
      throw new NotFoundError('Order', orderNumber);
    }
    return this.toOrderResponse(order);
  }

  async getOrder(userId: string, orderId: string, isAdmin: boolean): Promise<OrderResponse> {
    const order = await this.ordersRepository.findById(orderId);

    if (!order) {
      throw new NotFoundError('Order', orderId);
    }

    // Ownership check: only the order owner or an admin can access
    if (order.userId !== userId && !isAdmin) {
      throw new ForbiddenError('You do not have access to this order.');
    }

    return this.toOrderResponse(order, isAdmin);
  }

  async getUserOrders(userId: string, params: OrderQueryParams) {
    const result = await this.ordersRepository.findByUserId(userId, params);

    return {
      data: result.items.map(order => this.toOrderResponse(order)),
      pagination: {
        page: result.page,
        perPage: result.perPage,
        totalItems: result.totalItems,
        totalPages: result.totalPages,
      },
    };
  }

  async getAllOrders(params: OrderQueryParams) {
    const result = await this.ordersRepository.findAll(params);

    return {
      data: result.items.map(order => this.toOrderResponse(order, true)),
      pagination: {
        page: result.page,
        perPage: result.perPage,
        totalItems: result.totalItems,
        totalPages: result.totalPages,
      },
    };
  }

  async shippingLabel(orderId: string, id: string, action: 'attach' | 'detach'): Promise<OrderResponse> {
    if (action === 'attach') await syncLabel(orderId, id, true);
    else await detachLabel(orderId, id);
    const order = await this.ordersRepository.findById(orderId);
    if (!order) throw new NotFoundError('Order', orderId);
    return this.toOrderResponse(order, true);
  }

  async updateOrderStatus(orderId: string, status: string, note?: string, shipment?: { carrier: string; trackingNumber: string }): Promise<OrderResponse> {
    if (['paid', 'refunded', 'pending'].includes(status)) throw new ValidationError('Payment states can only be changed by verified payment events.');
    const updated = await transaction(async (tx) => {
      await lockResource(tx, `order:${orderId}`);
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
      if (!order) throw new NotFoundError('Order', orderId);
      if (order.shippoId) throw new ConflictError('Disconnect automatic tracking before updating the shipment manually.');
      if (!VALID_STATUS_TRANSITIONS[order.status]?.includes(status)) throw new ValidationError(`Cannot transition order from '${order.status}' to '${status}'.`);
      if (status === 'cancelled') {
        if (order.paymentStatus !== 'pending' || order.transactionKey) throw new ValidationError('Cancel the payment through the payments cancellation endpoint before releasing stock. Paid orders must be refunded.');
        await releaseReservation(tx, order);
      } else if (!['paid', 'partially_refunded'].includes(order.paymentStatus)) {
        throw new ValidationError('Only paid orders can enter fulfillment.');
      }
      await tx.orderStatusHistory.create({ data: { orderId, status, note } });
      const result = await tx.order.update({ where: { id: orderId }, data: { status, ...shipment }, include: { items: true } });
      if (status === 'shipped' || status === 'delivered') await notifyOrderUpdate(tx, result, status);
      return result;
    });
    return this.toOrderResponse(updated, true);
  }

  async getOrderTimeline(userId: string, orderId: string, isAdmin: boolean) {
    const order = await this.ordersRepository.findById(orderId);

    if (!order) {
      throw new NotFoundError('Order', orderId);
    }

    if (order.userId !== userId && !isAdmin) {
      throw new ForbiddenError('You do not have access to this order.');
    }

    return this.ordersRepository.findStatusHistory(orderId);
  }

  private toOrderResponse(order: {
    id: string;
    orderNumber?: string | null;
    userId: string | null;
    guestEmail?: string | null;
    totalCents: number;
    shippingCents: number;
    taxCents: number;
    taxLines: Prisma.JsonValue;
    discountCents: number;
    couponCode: string | null;
    status: string;
    paymentStatus?: string;
    paymentProvider?: string;
    refundedCents?: number;
    expiresAt?: Date | null;
    transactionKey: string | null;
    carrier?: string | null;
    trackingNumber?: string | null;
    shippoId?: string | null;
    shippoState?: string | null;
    locale?: string;
    shippingAddress: unknown;
    billingAddress?: unknown;
    items: Array<{
      id: string;
      productId: string | null;
      productKey: string;
      productName: string;
      reservedPartLabels?: string[];
      quantity: number;
      unitPriceCents: number;
      size: string | null;
      color: string | null;
    }>;
    createdAt: Date;
    updatedAt: Date;
  }, forAdmin = false): OrderResponse {
    const visible = forAdmin || order.status === 'shipped' || order.status === 'delivered';
    return {
      id: order.id,
      orderNumber: order.orderNumber ?? null,
      userId: order.userId,
      guestEmail: order.guestEmail ?? null,
      totalCents: order.totalCents,
      shippingCents: order.shippingCents,
      taxCents: order.taxCents,
      taxLines: order.taxLines as TaxLine[],
      discountCents: order.discountCents,
      couponCode: order.couponCode,
      status: order.status,
      paymentStatus: order.paymentStatus ?? 'pending',
      paymentProvider: order.paymentProvider ?? 'stripe',
      refundedCents: order.refundedCents ?? 0,
      expiresAt: order.expiresAt ?? null,
      transactionKey: forAdmin ? order.transactionKey : null,
      carrier: visible ? order.carrier ?? null : null,
      trackingNumber: visible ? order.trackingNumber ?? null : null,
      trackingUrl: visible ? trackingLink(order.carrier, order.trackingNumber, order.locale) : null,
      ...(forAdmin ? { shippo: {
        enabled: !!Env.SHIPPO_API_KEY, id: order.shippoId ?? null, state: order.shippoState ?? null,
      } } : {}),
      shippingAddress: order.shippingAddress as Record<string, unknown> | null,
      billingAddress: (order.billingAddress ?? null) as Record<string, unknown> | null,
      items: order.items.map((item): OrderItemResponse => ({
        id: item.id,
        productId: item.productId,
        productKey: item.productKey,
        productName: item.productName,
        ...(forAdmin && item.reservedPartLabels?.length && { components: item.reservedPartLabels }),
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        size: item.size,
        color: item.color,
      })),
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }
}
