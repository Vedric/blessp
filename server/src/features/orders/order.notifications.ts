import { trackingLink } from './tracking';
import type { Order, Prisma } from '@prisma/client';
import { Env } from '../../core/config/env';
import { escapeHtml } from '../../core/email/html';
import { enqueueEmail } from '../../core/email/outbox';
import { queuePush } from '../../core/push/push';

export async function notifyOrderUpdate(
  tx: Prisma.TransactionClient, order: Order, event: 'shipped' | 'delivered' | 'refund',
) {
  const account = order.userId ? await tx.user.findUnique({
    where: { id: order.userId, deletedAt: null },
    select: { email: true, emailVerifiedAt: true, emailPreference: { select: { orderUpdates: true } } },
  }) : null;
  const key = ['order', order.id, event, ...(event === 'refund' ? [order.refundedCents] : [])].join(':');
  if (account) await queuePush(tx, order.userId, key);
  if (event !== 'refund' && account?.emailPreference?.orderUpdates === false) return;
  const to = order.userId ? (account?.emailVerifiedAt ? account.email : null) : order.guestEmail;
  if (!to) return;
  const french = order.locale === 'fr';
  const subject = french
    ? { shipped: 'Commande expédiée', delivered: 'Commande livrée', refund: 'Remboursement confirmé' }[event]
    : { shipped: 'Order shipped', delivered: 'Order delivered', refund: 'Refund confirmed' }[event];
  const reference = order.orderNumber ?? order.id;
  const total = new Intl.NumberFormat(french ? 'fr-CA' : 'en-CA', {
    style: 'currency', currency: 'CAD', currencyDisplay: 'code',
  }).format(order.refundedCents / 100);
  const url = trackingLink(order.carrier, order.trackingNumber, order.locale);
  const parcel = url ? '<p><a href="' + escapeHtml(url) + '">' + (french ? 'Suivre mon colis' : 'Track my parcel') + '</a></p>' : '';
  const tracking = order.carrier && order.trackingNumber
    ? '<p>' + escapeHtml(order.carrier) + ' · ' + escapeHtml(order.trackingNumber) + '</p>' : '';
  const details = event === 'refund' ? '<p>' + (french ? 'Total remboursé' : 'Total refunded') + ' ' + total + '</p>' : tracking + parcel;
  const link = new URL(order.userId ? '/profile/orders/' + order.id : '/order-status', Env.CLIENT_URL);
  const html = '<h1>' + subject + '</h1><p>BLE$$ P #' + escapeHtml(reference) + '</p>' + details
    + '<p><a href="' + escapeHtml(link.href) + '">' + (french ? 'Voir ma commande' : 'View my order') + '</a></p>';
  await enqueueEmail(tx, { to, subject: subject + ' #' + reference, html }, key);
}
