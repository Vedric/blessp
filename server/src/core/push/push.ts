import type { Prisma } from '@prisma/client';
import webPush from 'web-push';
import { z } from 'zod';
import { Env } from '../config/env';
import { prisma } from '../database/client';
import { logger } from '../observability/logger';
import { decryptSecret } from '../security/secrets';

export const pushEndpoint = z.string().max(2048).refine(value => {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || url.pathname === '/') return false;
    return url.hostname === 'fcm.googleapis.com' || url.hostname === 'updates.push.services.mozilla.com'
      || url.hostname === 'web.push.apple.com' || /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname);
  } catch { return false; }
}, 'Unsupported push endpoint.');

export const subscriptionSchema = z.strictObject({
  endpoint: pushEndpoint,
  keys: z.strictObject({
    p256dh: z.string().regex(/^[\w-]{87}$/).refine(key => Buffer.from(key, 'base64url')[0] === 4),
    auth: z.string().regex(/^[\w-]{22}$/),
  }),
});

export async function queuePush(tx: Prisma.TransactionClient, userId: string | null, event: string) {
  if (!userId || !Env.WEB_PUSH_PUBLIC_KEY) return;
  await tx.$executeRaw`
    INSERT INTO push_deliveries (id, subscription_id, event)
    SELECT gen_random_uuid()::text, id, ${event} FROM (
      SELECT id FROM push_subscriptions WHERE user_id = ${userId} FOR KEY SHARE
    ) AS devices ON CONFLICT (subscription_id, event) DO NOTHING`;
}

export async function purgeExpiredDevices() {
  // A refresh rotates the token but keeps the family. Logout, expiry and
  // account deletion must also stop deliveries already waiting in the queue.
  await prisma.$executeRaw`
    DELETE FROM push_subscriptions s WHERE NOT EXISTS (
      SELECT 1 FROM refresh_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.family_id = s.family_id AND t.user_id = s.user_id AND t.used_at IS NULL
        AND t.expires_at > NOW() AND u.deleted_at IS NULL
    )`;
}

export async function drainPushQueue(): Promise<void> {
  const { WEB_PUSH_PUBLIC_KEY: publicKey, WEB_PUSH_PRIVATE_KEY: privateKey, WEB_PUSH_SUBJECT: subject } = Env;
  if (!publicKey || !privateKey || !subject) return;
  const jobs = await prisma.$queryRaw<Array<{ id: string; attempts: number }>>`
    UPDATE push_deliveries SET available_at = NOW() + INTERVAL '2 minutes', attempts = attempts + 1
    WHERE id IN (SELECT id FROM push_deliveries WHERE available_at <= NOW()
      ORDER BY available_at LIMIT 10 FOR UPDATE SKIP LOCKED)
    RETURNING id, attempts`;
  await Promise.all(jobs.map(async job => {
    const delivery = await prisma.pushDelivery.findUnique({ where: { id: job.id }, include: { subscription: true } });
    if (!delivery) return;
    const sub = delivery.subscription;
    const session = await prisma.refreshToken.findFirst({
      where: { familyId: sub.familyId, userId: sub.userId, usedAt: null, expiresAt: { gt: new Date() }, user: { deletedAt: null } },
      select: { id: true },
    });
    if (!session) {
      await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
      return;
    }
    const where = { id: job.id, attempts: job.attempts };
    try {
      if (Date.now() - delivery.createdAt.getTime() < 86400000) {
        const subscription = subscriptionSchema.parse(JSON.parse(decryptSecret(sub.encrypted)));
        // No customer, order or parcel details on the lock screen.
        await webPush.sendNotification(subscription, JSON.stringify({ locale: sub.locale }), {
          vapidDetails: { publicKey, privateKey, subject }, TTL: 3600, timeout: 5000,
        });
      }
      await prisma.pushDelivery.deleteMany({ where });
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await prisma.pushSubscription.deleteMany({ where: { id: sub.id, encrypted: sub.encrypted } });
        return;
      }
      logger.warn({ attempts: job.attempts, status }, 'Push delivery failed');
      if (job.attempts >= 8) await prisma.pushDelivery.deleteMany({ where });
      else await prisma.pushDelivery.updateMany({ where, data: { availableAt: new Date(Date.now() + 30000 * 2 ** job.attempts) } });
    }
  }));
}
