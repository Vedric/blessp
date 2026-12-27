import { useTranslation } from 'react-i18next';
import type { TaxLine } from '@/lib/types';
import { formatCad } from '@/context/CurrencyContext';

const labels = { GST: 'TPS', HST: 'TVH', QST: 'TVQ', PST: 'TVP', RST: 'TVD' };

export function TaxBreakdown({ lines }: { lines?: TaxLine[] }) {
  const { i18n } = useTranslation();
  const french = i18n.resolvedLanguage?.startsWith('fr');
  if (!lines?.length) return null;
  return (
    <dl className="space-y-2 text-sm text-neutral-700">
      {lines.map(line => (
        <div key={line.code} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
          <dt>{french ? labels[line.code] : line.code} ({(line.rateMilliPercent / 1000).toLocaleString(french ? 'fr-CA' : 'en-CA')} %)</dt>
          <dd className="tabular-nums">{formatCad(line.amountCents)}</dd>
        </div>
      ))}
    </dl>
  );
}
