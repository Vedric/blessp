self.addEventListener('push', event => {
  let french = true;
  try { french = event.data.json().locale !== 'en'; } catch { /* Use generic copy. */ }
  event.waitUntil(self.registration.showNotification('BLE$$ P', {
    body: french ? 'Votre commande a été mise à jour.' : 'Your order has been updated.',
    lang: french ? 'fr-CA' : 'en-CA',
    icon: '/img/app-192.png',
    tag: 'blessp-order-update',
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL('/profile/orders', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const orders = windows.find(client => client.url === target);
    if (orders) {
      await orders.navigate(target);
      return orders.focus();
    }
    return self.clients.openWindow(target);
  })());
});
