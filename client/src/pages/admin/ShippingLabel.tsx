import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Order } from '@/lib/types';
import { api } from '@/lib/api';

type Props = {
  order: Order;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onUpdated: (order: Order) => void;
};

export function ShippingLabel({ order, busy, setBusy, onUpdated }: Props) {
  const { t } = useTranslation();
  const [reference, setReference] = useState('');
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { shippo } = order;
  if (!shippo || !order.orderNumber || !['processing', 'shipped'].includes(order.status)) return null;
  const linked = Boolean(shippo.id);
  if (!linked && (!shippo.enabled || order.status !== 'processing' || order.paymentStatus === 'refunded')) return null;
  const submit = async () => {
    if (busy) return;
    if (linked && !confirming) { setConfirming(true); return; }
    setBusy(true);
    setFailed(false);
    try {
      const updated = await api.post<Order>('/orders/' + order.id + '/shipping-label', {
        id: shippo.id || reference.trim(), action: linked ? 'detach' : 'attach',
      });
      setReference('');
      setConfirming(false);
      onUpdated(updated);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  };
  const stopped = !shippo.enabled || order.paymentStatus === 'refunded';
  const state = stopped ? 'STOPPED' : shippo.state;
  return (
    <fieldset className="mt-6 min-w-0 space-y-3 rounded border border-neutral-200 p-4 text-sm">
      <legend className="px-1 font-medium">{t('shipment.automatic')}</legend>
      {linked ? (
        <>
          <p role="status">{t(`shipment.states.${state}`)}</p>
          <p className="select-all break-all font-mono text-xs">{shippo.id}</p>
          {confirming && <p>{t('shipment.keepLabel')}</p>}
        </>
      ) : (
        <>
          <p className="break-words">{t('shipment.metadata', { number: order.orderNumber })}</p>
          <label className="block">
            {t('shipment.reference')}
            <input maxLength={32} autoComplete="off" autoCapitalize="off" spellCheck={false}
              className="mt-1 block min-h-11 w-full min-w-0 border p-2 font-mono"
              value={reference} onChange={event => { setReference(event.target.value); setFailed(false); }} />
          </label>
        </>
      )}
      {failed && <p role="alert" className="text-red-800">{t('shipment.failed')}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="min-h-11 border border-neutral-700 px-4 py-2 font-medium disabled:opacity-50"
          disabled={busy || (!linked && !/^[a-f0-9]{32}$/.test(reference.trim()))} onClick={submit}>
          {t(confirming ? 'shipment.confirmDetach' : linked ? 'shipment.detach' : 'shipment.attach')}
        </button>
        {confirming && <button type="button" className="min-h-11 underline" disabled={busy} onClick={() => setConfirming(false)}>{t('common.cancel')}</button>}
      </div>
    </fieldset>
  );
}
