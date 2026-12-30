'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sandbox } = require('../shippo-sandbox.cjs');

const order = 'BLP-TEST-ORDER';
const key = 'shippo_test_example';
const rate = { provider: 'Test', servicelevel: { name: 'Standard' }, object_id: 'a'.repeat(32), test: true, currency: 'CAD', amount: '11.00' };
const label = { object_id: 'b'.repeat(32), metadata: order, tracking_number: 'CA123456' };
const ok = data => Response.json({ test: true, status: 'SUCCESS', ...data });

test('only accepts test credentials and a synthetic order reference before network access', async () => {
  let calls = 0;
  for (const [number, token] of [[order, 'shippo_live_example'], [order, ''], ['email@example.com', key], [order, key + ' invalid']]) {
    await assert.rejects(() => sandbox(number, token, () => { calls++; }));
  }
  assert.equal(calls, 0);
});

test('quotes a Canadian parcel and labels the cheapest valid test rate in CAD', async () => {
  const calls = [];
  const result = await sandbox(order, key, async (url, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'ShippoToken ' + key);
    calls.push([url, JSON.parse(options.body)]);
    if (calls.length === 2) return ok({ ...label, label_url: 'private' });
    return ok({ rates: [
      rate, { ...rate, test: false, amount: '1' }, { ...rate, currency: 'USD', amount: '1.00' },
      { ...rate, object_id: 'c'.repeat(32), currency: 'USD', currency_local: 'CAD', amount_local: '9.25' },
    ] });
  });
  assert.equal(calls[0][0], 'https://api.goshippo.com/shipments/');
  assert.equal(calls[0][1].address_from.country, 'CA');
  assert.equal(calls[0][1].address_to.country, 'CA');
  assert.deepEqual(calls[1], ['https://api.goshippo.com/transactions', { rate: 'c'.repeat(32), metadata: order, async: false, label_file_type: 'PDF' }]);
  assert.equal(result.transactionId, label.object_id);
  assert.deepEqual(result.quotes.map(item => item.cad), ['9.25', '11.00']);
  assert.ok(!JSON.stringify(result).includes('private'));
});

test('does not request a label for failed, unconfirmed or empty quotes', async () => {
  for (const response of [ok({ rates: [] }), ok({ test: false, rates: [rate] }), ok({ status: 'ERROR', rates: [rate] }), new Response(null, { status: 500 })]) {
    let calls = 0;
    await assert.rejects(() => sandbox(order, key, () => { calls++; return response; }));
    assert.equal(calls, 1);
  }
  let calls = 0;
  await assert.rejects(() => sandbox(order, key, () => ++calls === 1 ? ok({ rates: [rate] }) : ok({ ...label, metadata: 'other' })));
  assert.equal(calls, 2);
});
