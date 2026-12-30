import { lockComposition } from './composition';
import type { OrderItem, Prisma } from '@prisma/client';
import { InsufficientStockError } from '../../core/errors/domain.errors';
import { ConflictError, ValidationError } from '../../core/errors/http.errors';

type Line = { productId: string; size: string; color: string; quantity: number };
type Allocation = { reservedVariantIds: string[]; quantity: number };

// Toutes les transactions prennent les verrous des pièces dans le même ordre.
function totals(lines: Allocation[]) {
  const sums = new Map<string, number>();
  for (const { reservedVariantIds, quantity } of lines) {
    for (const id of reservedVariantIds) sums.set(id, (sums.get(id) ?? 0) + quantity);
  }
  return [...sums].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

export async function reserveItems(tx: Prisma.TransactionClient, lines: Line[]) {
  // Les achats sont concurrents. Seule la reconfiguration d'un ensemble est exclusive.
  await lockComposition(tx, 'read');
  const variants = await tx.variantAvailability.findMany({
    where: { OR: lines.map(({ productId, size, color }) => ({ productId, size, color })),
      product: { isActive: true, deletedAt: null } },
    include: { product: { select: { name: true, price: true, sizes: true, colors: true } } },
  });
  const key = (v: Omit<Line, 'quantity'>) => JSON.stringify([v.productId, v.size, v.color]);
  const byKey = new Map(variants.map(v => [key(v), v]));
  const items = lines.map(line => {
    const variant = byKey.get(key(line));
    if (!variant) throw new ValidationError('One or more products or variants are unavailable.');
    const { product, hoodieId, pantsId } = variant;
    if (!(product.sizes.length ? product.sizes : ['']).includes(line.size)
      || !(product.colors.length ? product.colors : ['']).includes(line.color)) {
      throw new ValidationError('Select a valid size and color.');
    }
    if (variant.stock < line.quantity) throw new InsufficientStockError(line.productId);
    return { ...line, productKey: line.productId, productName: product.name, unitPriceCents: product.price,
      reservedPartLabels: variant.partLabels,
      reservedVariantIds: hoodieId && pantsId ? [hoodieId, pantsId] : [variant.id] };
  });
  for (const [id, quantity] of totals(items)) {
    const result = await tx.productVariant.updateMany({
      where: { id, hoodieId: null, stock: { gte: quantity } },
      data: { stock: { decrement: quantity } },
    });
    if (result.count !== 1) throw new InsufficientStockError(items.find(i => i.reservedVariantIds.includes(id))!.productId);
  }
  return items;
}

export async function returnItems(tx: Prisma.TransactionClient, items: OrderItem[]) {
  const allocations: Allocation[] = [];
  for (const item of items) {
    if (item.reservedVariantIds.length) {
      allocations.push(item);
      continue;
    }
    // Réservations antérieures à la migration, toujours en stock séparé.
    const variant = item.productId && await tx.productVariant.findUnique({
      where: { productId_size_color: { productId: item.productId, size: item.size ?? '', color: item.color ?? '' } },
    });
    if (!variant) throw new ConflictError('Missing original stock. Reconcile this reservation manually.');
    allocations.push({ reservedVariantIds: [variant.id], quantity: item.quantity });
  }
  for (const [id, quantity] of totals(allocations)) {
    const result = await tx.productVariant.updateMany({
      where: { id, hoodieId: null }, data: { stock: { increment: quantity } },
    });
    if (result.count !== 1) throw new ConflictError('Missing original stock. Reconcile this reservation manually.');
  }
}
