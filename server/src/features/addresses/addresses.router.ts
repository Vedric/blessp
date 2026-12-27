import { Router } from 'express';
import { addressFields, normalizeAddress } from './address.schema';
import { z } from 'zod';
import { authenticate } from '../../core/middleware/authenticate';
import { prisma } from '../../core/database/client';
import { transaction, lockResource } from '../../core/database/transaction';
import { NotFoundError } from '../../core/errors/http.errors';
import type { AuthenticatedRequest } from '../../core/types/request.context';
import { sendSuccess, sendCreated, sendNoContent } from '../../core/types/response';

const savedAddress = z.strictObject({ ...addressFields, isDefault: z.boolean().optional() });
const validatedAddress = savedAddress.transform(normalizeAddress);

function writableAddress(address: z.infer<typeof validatedAddress>) {
  return {
    ...address,
    addressLine2: address.addressLine2 || null,
    phone: address.phone || null,
    province: address.province || null,
  };
}

const router = Router();
router.use(authenticate);
router.get('/', async (req, res) => {
  sendSuccess(res, req, await prisma.address.findMany({ where: { userId: (req as unknown as AuthenticatedRequest).user.userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }));
});
router.post('/', async (req, res) => {
  const data = writableAddress(validatedAddress.parse(req.body));
  const userId = (req as unknown as AuthenticatedRequest).user.userId;
  const address = await transaction(async (tx) => {
    await lockResource(tx, `addresses:${userId}`);
    const isDefault = data.isDefault || await tx.address.count({ where: { userId } }) === 0;
    if (isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.address.create({ data: { ...data, userId, isDefault } });
  });
  sendCreated(res, req, address);
});
router.patch('/:id', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const userId = (req as unknown as AuthenticatedRequest).user.userId;
  const patch = savedAddress.partial().parse(req.body);
  const address = await transaction(async (tx) => {
    await lockResource(tx, `addresses:${userId}`);
    const current = await tx.address.findUnique({ where: { id, userId } });
    if (!current) throw new NotFoundError('Address', id);
    const data = writableAddress(validatedAddress.parse({
      firstName: current.firstName, lastName: current.lastName, city: current.city,
      addressLine1: current.addressLine1, addressLine2: current.addressLine2 ?? undefined,
      province: current.province ?? undefined, phone: current.phone ?? undefined,
      country: current.country, postalCode: current.postalCode, ...patch,
    }));
    if (data.isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.address.update({ where: { id, userId }, data });
  });
  sendSuccess(res, req, address);
});
router.delete('/:id', async (req, res) => {
  const id = z.string().uuid().parse(req.params.id);
  const userId = (req as unknown as AuthenticatedRequest).user.userId;
  await transaction(async (tx) => {
    await lockResource(tx, `addresses:${userId}`);
    const address = await tx.address.findUnique({ where: { id, userId } });
    if (!address) throw new NotFoundError('Address', id);
    await tx.address.delete({ where: { id, userId } });
    if (address.isDefault) {
      const next = await tx.address.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
  sendNoContent(res);
});
export { router as addressesRouter };
