const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const script = fs.readFileSync(path.join(__dirname, '../../client/public/push-sw.js'), 'utf8');

function worker() {
  const events = {};
  const notifications = [];
  const opened = [];
  const self = {
    location: { origin: 'https://store.example.com' },
    addEventListener(name, callback) { events[name] = callback; },
    registration: { showNotification(title, options) { notifications.push({ title, options }); } },
    clients: { matchAll: async () => [], openWindow(url) { opened.push(url); } },
  };
  vm.runInNewContext(script, { self, URL });
  const trigger = (name, data) => new Promise(resolve => events[name]({ ...data, waitUntil: resolve }));
  return { self, trigger, notifications, opened };
}

test('push content stays generic in both languages and opens only the order list', async () => {
  const { trigger, notifications, opened } = worker();
  for (const locale of ['fr', 'en']) {
    await trigger('push', { data: { json: () => ({ locale, body: 'Private order', url: 'https://example.org' }) } });
  }
  await trigger('push', {});
  assert.deepEqual(notifications.map(n => n.options.lang), ['fr-CA', 'en-CA', 'fr-CA']);
  assert.doesNotMatch(JSON.stringify(notifications), /Private order|example.org/);
  let closed = false;
  await trigger('notificationclick', { notification: { close() { closed = true; } } });
  assert.equal(closed, true);
  assert.deepEqual(opened, ['https://store.example.com/profile/orders']);
});

test('push click reuses an open order list without interrupting an active checkout', async () => {
  const { self, trigger, opened } = worker();
  const url = self.location.origin + '/profile/orders';
  const actions = [];
  self.clients.matchAll = async () => [
    { url: self.location.origin + '/checkout' },
    { url, navigate: async target => actions.push(target), focus: async () => actions.push('focused') },
  ];
  await trigger('notificationclick', { notification: { close() {} } });
  assert.deepEqual(actions, [url, 'focused']);
  assert.deepEqual(opened, []);
});
