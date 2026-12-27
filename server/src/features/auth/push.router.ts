import type { Prisma } from '@prisma/client';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { Env } from '../../core/config/env';
import { transaction, lockResource } from '../../core/database/transaction';
import { ConflictError, UnauthorizedError, ValidationError } from '../../core/errors/http.errors';
import { authenticate } from '../../core/middleware/authenticate';
import { subscriptionSchema } from '../../core/push/push';
import { encryptSecret, hashToken } from '../../core/security/secrets';
import type { AuthenticatedRequest } from '../../core/types/request.context';
import { sendNoContent, sendSuccess } from '../../core/types/response';

const input = z.strictObject({ subscription: subscriptionSchema, locale: z.enum(['fr', 'en']) });
const router = Router();
router.use(authenticate);

function withSession<T>(req: Request, action: (tx: Prisma.TransactionClient, userId: string, familyId: string) => Promise<T>) {
  const { userId } = (req as AuthenticatedRequest).user;
  const refreshToken = req.cookies?.refreshToken;
  if (typeof refreshToken !== 'string' || !refreshToken) throw new UnauthorizedError('Sign in again to manage notifications.');
  return transaction(async tx => {
    await lockResource(tx, 'session:' + userId);
    const session = await tx.refreshToken.findUnique({
      where: { userId, token: hashToken(refreshToken), usedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!session) throw new UnauthorizedError('Sign in again to manage notifications.');
    return action(tx, userId, session.familyId);
  });
}

router.get('/', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const publicKey = Env.WEB_PUSH_PUBLIC_KEY ?? null;
  const endpointHash = publicKey ? await withSession(req, async (tx, userId, familyId) =>
    (await tx.pushSubscription.findUnique({ where: { familyId, userId } }))?.endpointHash ?? null) : null;
  sendSuccess(res, req, { publicKey, endpointHash });
});

router.put('/', async (req, res) => {
  if (!Env.WEB_PUSH_PUBLIC_KEY) throw new ValidationError('Notifications are unavailable.');
  const { subscription, locale } = input.parse(req.body);
  const endpointHash = hashToken(subscription.endpoint);
  await withSession(req, async (tx, userId, familyId) => {
    await lockResource(tx, 'push:' + endpointHash);
    const owner = await tx.pushSubscription.findUnique({ where: { endpointHash } });
    if (owner && owner.userId !== userId) throw new ConflictError('Subscription unavailable.');
    const encrypted = encryptSecret(JSON.stringify(subscription));
    if (owner?.familyId === familyId) {
      await tx.pushSubscription.update({ where: { id: owner.id }, data: { locale, encrypted } });
      return;
    }
    await tx.pushSubscription.deleteMany({ where: { userId, OR: [{ familyId }, { endpointHash }] } });
    if (await tx.pushSubscription.count({ where: { userId } }) >= 10) throw new ValidationError('Too many subscriptions.');
    await tx.pushSubscription.create({ data: {
      userId, familyId, locale, endpointHash, encrypted,
    } });
  });
  sendNoContent(res);
});

router.delete('/', async (req, res) => {
  await withSession(req, async (tx, userId, familyId) => tx.pushSubscription.deleteMany({ where: { userId, familyId } }));
  sendNoContent(res);
});

export { router as pushRouter };
