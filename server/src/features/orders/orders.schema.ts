import { z } from 'zod';
import { addressFields, addressSchema, normalizeAddress } from '../addresses/address.schema';

const orderFields = z.strictObject({
  locale: z.enum(['en', 'fr']).optional(),
  checkoutKey: z.string().uuid().optional(),
  ...addressFields,
  couponCode: z.string().trim().min(1).max(50).toUpperCase().optional(),
  billingAddress: addressSchema.optional(),
});

export const CreateOrderSchema = orderFields.transform(normalizeAddress);

export const CreateGuestOrderSchema = orderFields.extend({
  email: z.string().trim().email('A valid email is required.').toLowerCase().max(254),
  items: z.array(
    z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().positive().max(100),
      size: z.string().max(20).trim().optional(),
      color: z.string().max(40).trim().optional(),
    }),
  ).min(1, 'Cart cannot be empty.').max(50),
}).transform(normalizeAddress);

export const OrderQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  perPage: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(['pending', 'paid', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded']).optional(),
});

export const ShipmentSchema = z.strictObject({
  carrier: z.string().trim().min(2).max(60).regex(/^[\p{L}\d .'-]+$/u),
  trackingNumber: z.string().trim().min(4).max(64).regex(/^[A-Za-z0-9-]+$/),
});

export const ShippoIdSchema = z.string().trim().regex(/^[0-9a-f]{32}$/);
export const ShippingLabelSchema = z.strictObject({
  id: ShippoIdSchema,
  action: z.enum(['attach', 'detach']),
});

export const UpdateOrderStatusSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded'], {
    error: 'A valid order status is required.',
  }),
  note: z.string().max(500).trim().optional(),
  shipment: ShipmentSchema.optional(),
}).strict().refine(data => !data.shipment || data.status === 'shipped', {
  path: ['shipment'], message: 'Tracking details are only accepted at dispatch.',
});

export const OrderParamsSchema = z.object({
  id: z.string().uuid('A valid order ID is required.'),
});

export const GuestOrderLookupSchema = z.object({
  orderNumber: z.string().trim().min(6).max(40).toUpperCase(),
  email: z.string().trim().email().toLowerCase().max(254),
}).strict();
