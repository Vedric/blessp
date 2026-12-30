import { useTranslation } from 'react-i18next';

export function Shipment({ order }: { order: { carrier?: string | null; trackingNumber?: string | null; trackingUrl?: string | null } }) {
  const { t } = useTranslation();
  if (!order.carrier || !order.trackingNumber) return null;
  return (
    <div className="mt-5 min-w-0 break-words border-l-2 border-brand-500 bg-neutral-50 p-4 text-sm">
      <p className="font-medium">{t('shipment.carrier')} · {order.carrier}</p>
      <p className="mt-1 text-neutral-700">{t('shipment.number')}</p>
      <p className="mt-1 select-all break-all font-mono">{order.trackingNumber}</p>
      {order.trackingUrl && (
        <a className="mt-2 inline-flex min-h-11 items-center font-medium underline underline-offset-4" href={order.trackingUrl}
          target="_blank" rel="noopener noreferrer">{t('shipment.track')}</a>
      )}
    </div>
  );
}
