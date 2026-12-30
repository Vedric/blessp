import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';

type Part = {
  id: string;
  sku: string | null;
  stock: number;
  product: { name: string; category: string; isActive: boolean };
};
export type SetRow = { id: string; stock: number; hoodieId: string | null; pantsId: string | null };

export function SetComposition({ row, onSaved, onSaving }: {
  row: SetRow;
  onSaved: () => void;
  onSaving: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  const [parts, setParts] = useState<Part[] | null>(null);
  const [hoodieId, setHoodie] = useState(row.hoodieId ?? '');
  const [pantsId, setPants] = useState(row.pantsId ?? '');
  const [shared, setShared] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const path = '/admin/inventory/' + row.id + '/components';

  useEffect(() => {
    const controller = new AbortController();
    api.get<Part[]>(path, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setParts(data); })
      .catch(() => { if (!controller.signal.aborted) setError('inventory.failedLoad'); });
    return () => controller.abort();
  }, [path]);

  if (!row.hoodieId && row.stock > 0) return <p className="mt-5 text-sm">{t('inventory.separateFirst')}</p>;

  const hoodie = parts?.find(p => p.id === hoodieId && p.product.category === 'hoodies');
  const pants = parts?.find(p => p.id === pantsId && p.product.category === 'pants');
  const ready = shared ? hoodie && pants && (hoodieId !== row.hoodieId || pantsId !== row.pantsId) : !!row.hoodieId && !!parts;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !ready) return;
    pending.current = true;
    setSaving(true);
    onSaving(true);
    setError('');
    try {
      await api.put(path, {
        expected: row.hoodieId ? { hoodieId: row.hoodieId, pantsId: row.pantsId } : null,
        components: shared ? { hoodieId, pantsId } : null,
      });
      onSaved();
    } catch (err) {
      setError((err as { code?: string }).code === 'CONFLICT' ? 'inventory.compositionConflict' : 'inventory.compositionError');
    } finally {
      pending.current = false;
      setSaving(false);
      onSaving(false);
    }
  }

  function picker(category: 'hoodies' | 'pants', value: string, change: (value: string) => void) {
    return <label className="block min-w-0 text-sm font-medium">
      {t(category === 'hoodies' ? 'inventory.hoodie' : 'inventory.pants')}
      <select className="mt-2 min-h-11 w-full min-w-0 border border-neutral-300 bg-white px-2 text-base" required
        value={value} onChange={event => change(event.target.value)} disabled={saving}>
        <option value="">{t('inventory.choosePart')}</option>
        {parts?.filter(p => p.product.category === category).map(p =>
          <option value={p.id} key={p.id}>{p.product.name} · {p.sku || p.id.slice(0, 8)} · {p.stock}{!p.product.isActive && ' · ' + t('inventory.internal')}</option>)}
      </select>
    </label>;
  }
  return <form className="mt-5 space-y-4 text-sm leading-relaxed" onSubmit={submit}>
    {error && <p role="alert" className="text-red-800">{t(error)}</p>}
    {row.hoodieId && <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="size-5 shrink-0" checked={shared} onChange={e => setShared(e.target.checked)} disabled={saving || !parts} />
      {t('inventory.useParts')}
    </label>}
    {!shared ? <p className="bg-amber-50 p-4 text-amber-950">{t('inventory.unlinkHelp')}</p> : <>
      <p>{t('inventory.compositionHelp')}</p>
      {!parts && !error && <p role="status">{t('common.loading')}</p>}
      {parts && <>
        {picker('hoodies', hoodie?.id ?? '', setHoodie)}
        {picker('pants', pants?.id ?? '', setPants)}
        <p role="status" className="break-words bg-[#f3f1eb] p-4">
          {hoodie && pants
            ? t('inventory.preview', { count: Math.min(hoodie.stock, pants.stock), top: hoodie.product.name, bottom: pants.product.name })
            : t('inventory.missingParts')}
        </p>
      </>}
    </>}
    <button className="min-h-11 w-full bg-neutral-900 px-4 py-3 text-white disabled:opacity-50" disabled={saving || !ready}>
      {t(saving ? 'common.loading' : shared ? 'inventory.saveComposition' : 'inventory.unlink')}
    </button>
  </form>;
}
