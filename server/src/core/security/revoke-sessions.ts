import type { Prisma } from '@prisma/client';

export async function revokeSessions(tx: Prisma.TransactionClient, where: { userId: string } | { familyId: string }) {
  await tx.pushSubscription.deleteMany({ where });
  return tx.refreshToken.deleteMany({ where });
}
