import type { Prisma } from '@prisma/client';
import { prisma } from '../../core/database/client';
import { transaction, lockResource } from '../../core/database/transaction';
import { ConflictError, NotFoundError, ValidationError } from '../../core/errors/http.errors';
import type { Composition } from './inventory.schema';

export async function lockComposition(tx: Prisma.TransactionClient, mode: 'read' | 'write') {
  const key = 'inventory-composition';
  if (mode === 'write') await lockResource(tx, key);
  else await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))::text`;
}

export async function protectComposition(tx: Prisma.TransactionClient, productId: string,
  changes: { category?: string | null; colors?: string[]; sizes?: string[] } | null) {
  await lockComposition(tx, 'write');
  const linked = await tx.productVariant.findMany({
    where: { productId, OR: [{ hoodieId: { not: null } }, { hoodieSets: { some: {} } }, { pantsSets: { some: {} } }] },
    select: { size: true, color: true, product: { select: { category: true } } },
  });
  if (linked.some(v => !changes ||
    (changes.category !== undefined && changes.category !== v.product.category) ||
    (changes.sizes && !changes.sizes.includes(v.size)) ||
    (changes.colors && !changes.colors.includes(v.color)))) {
    throw new ConflictError('Detach the linked set before removing this product or option.');
  }
}

const product = { select: { name: true, category: true, sizes: true, colors: true, isActive: true } };

async function loadSet(tx: Prisma.TransactionClient, id: string) {
  const set = await tx.productVariant.findFirst({ where: { id, product: { deletedAt: null } }, include: { product } });
  if (!set) throw new NotFoundError('Variant', id);
  if (!set.hoodieId && set.product.category !== 'sets') throw new ValidationError('Select a set.');
  return set;
}

function candidates(set: Awaited<ReturnType<typeof loadSet>>): Prisma.ProductVariantWhereInput {
  return {
    size: set.size, color: set.color, hoodieId: null,
    product: {
      deletedAt: null, sizes: { has: set.size }, colors: { has: set.color },
      category: { in: ['hoodies', 'pants'] },
    },
  };
}

export async function componentChoices(id: string) {
  const set = await loadSet(prisma, id);
  return prisma.productVariant.findMany({
    where: { ...candidates(set), id: { not: set.id } },
    select: { id: true, sku: true, stock: true, product },
    orderBy: [{ product: { name: 'asc' } }, { id: 'asc' }],
  });
}

export async function changeComposition(id: string, actorId: string, { components, expected }: Composition) {
  return transaction(async tx => {
    await lockComposition(tx, 'write');
    const set = await loadSet(tx, id);
    if ((expected?.hoodieId ?? null) !== set.hoodieId || (expected?.pantsId ?? null) !== set.pantsId) {
      throw new ConflictError('Composition changed. Reload the inventory.');
    }
    if (components && components.hoodieId === set.hoodieId && components.pantsId === set.pantsId) return { id, components };
    if (!components && !expected) throw new ValidationError('This set already uses separate stock.');
    if (components) {
      if (set.product.category !== 'sets' || !set.size || !set.color ||
          !set.product.sizes.includes(set.size) || !set.product.colors.includes(set.color)) {
        throw new ValidationError('Select a current set size and color.');
      }
      const parts = await tx.productVariant.findMany({
        where: { ...candidates(set), id: { in: [components.hoodieId, components.pantsId], not: id } },
        include: { product },
      });
      if (!parts.some(p => p.id === components.hoodieId && p.product.category === 'hoodies') ||
          !parts.some(p => p.id === components.pantsId && p.product.category === 'pants')) {
        throw new ValidationError('Choose a matching hoodie and pants.');
      }
      if (!expected) {
        const used = await tx.productVariant.findFirst({ where: { OR: [{ hoodieId: id }, { pantsId: id }] } });
        const pending = await tx.orderItem.findFirst({ where: {
          order: { paymentStatus: 'pending', stockReleasedAt: null, status: 'pending' },
          OR: [{ reservedVariantIds: { has: id } },
            { productId: set.productId, size: set.size, color: set.color, reservedVariantIds: { isEmpty: true } }],
        } });
        if (used || pending) throw new ConflictError('This variant is in use or reserved.');
      }
    }
    const result = await tx.productVariant.updateMany({
      where: { id, stock: 0 },
      data: { hoodieId: components?.hoodieId ?? null, pantsId: components?.pantsId ?? null },
    });
    if (result.count !== 1) throw new ConflictError('Reconcile separate stock before sharing.');
    const describe = (pair: Composition['components']) => pair ? pair.hoodieId + ' / ' + pair.pantsId : '0';
    await tx.stockAdjustment.create({ data: {
      actorId, variantId: id, productName: set.product.name, size: set.size, color: set.color,
      before: 0, after: 0, reason: 'composition', note: describe(expected) + ' → ' + describe(components),
    } });
    return { id, components };
  });
}
