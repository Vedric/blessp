import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell } from 'lucide-react';
import { api } from '@/lib/api';

type PushConfig = { publicKey: string | null; endpointHash: string | null };

async function hashEndpoint(endpoint: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function decodeKey(key: string) {
  const value = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(value, char => char.charCodeAt(0));
}

export function PushPreferences() {
  const { t, i18n } = useTranslation();
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [reading, setReading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [denied, setDenied] = useState(false);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    let active = true;
    async function read() {
      const config = await api.get<PushConfig>('/auth/push');
      if (!active || !config.publicKey) return;
      setPublicKey(config.publicKey);
      if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext)) {
        setUnsupported(true);
        return;
      }
      setDenied(Notification.permission === 'denied');
      if (!config.endpointHash) return;
      const registration = await navigator.serviceWorker.getRegistration('/');
      const sub = await registration?.pushManager.getSubscription();
      const current = sub && await hashEndpoint(sub.endpoint);
      if (active) setEnabled(current === config.endpointHash);
    }
    read().catch(() => { if (active) setError(true); }).finally(() => { if (active) setReading(false); });
    return () => { active = false; };
  }, []);

  if (!publicKey && !error) return null;

  async function toggle() {
    if (!publicKey || busy) return;
    setBusy(true);
    setError(false);
    try {
      if (enabled) {
        await api.delete('/auth/push');
        setEnabled(false);
        const registration = await navigator.serviceWorker.getRegistration('/');
        const subscription = await registration?.pushManager.getSubscription();
        await subscription?.unsubscribe();
        return;
      }
      const permission = await Notification.requestPermission();
      setDenied(permission === 'denied');
      if (permission !== 'granted') return;
      await navigator.serviceWorker.register('/push-sw.js', { updateViaCache: 'none' });
      const registration = await navigator.serviceWorker.ready;
      const previous = await registration.pushManager.getSubscription();
      if (previous) await previous.unsubscribe();
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) });
      const { endpoint, keys } = subscription.toJSON();
      try {
        await api.put('/auth/push', { subscription: { endpoint, keys }, locale: i18n.resolvedLanguage === 'fr' ? 'fr' : 'en' });
        setEnabled(true);
      } catch (reason) {
        await subscription.unsubscribe();
        throw reason;
      }
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return (
    <section className="mt-10 border-t border-neutral-200 pt-8" aria-labelledby="push-heading">
      <h2 id="push-heading" className="flex items-center gap-3 text-lg font-medium">
        <Bell size={20} aria-hidden="true" />{t('push.title')}
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-neutral-700">
        {t(unsupported ? 'push.unsupported' : denied ? 'push.denied' : 'push.description')}
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{t('push.error')}</p>}
      {publicKey && !unsupported && (!denied || enabled) && (
        <button type="button" className="mt-4 min-h-12 border border-neutral-900 px-5 py-3 text-sm font-medium hover:bg-neutral-100 disabled:opacity-60"
          disabled={reading || busy} onClick={toggle}>
          {t(enabled ? 'push.disable' : 'push.enable')}
        </button>
      )}
    </section>
  );
}
