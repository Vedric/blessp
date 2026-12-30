'use strict';

// Recette uniquement. Aucune lecture des commandes ou des adresses de la boutique.
const sample = {
  address_from: { name: 'Test boutique', street1: '275 rue Notre-Dame Est', city: 'Montreal', state: 'QC', zip: 'H2Y 1C6', country: 'CA', phone: '5145550123', email: 'test@example.com' },
  address_to: { name: 'Test livraison', street1: '100 Queen St W', city: 'Toronto', state: 'ON', zip: 'M5H 2N2', country: 'CA', phone: '4165550123', email: 'parcel@example.com' },
  parcels: [{ length: '35', width: '25', height: '10', distance_unit: 'cm', weight: '1', mass_unit: 'kg' }],
  async: false,
};

async function sandbox(orderNumber, key, send = fetch) {
  if (!/^BLP-[A-Z0-9-]{2,36}$/.test(orderNumber ?? '')) throw new Error('Indique le numéro de la commande de test.');
  if (!/^shippo_test_[a-zA-Z0-9_-]+$/.test(key ?? '')) throw new Error('Une clé de test Shippo est requise.');
  async function post(path, body) {
    const response = await send('https://api.goshippo.com/' + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'ShippoToken ' + key, 'Content-Type': 'application/json', 'SHIPPO-API-VERSION': '2018-02-08' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Échec de la requête de test Shippo.');
    const data = await response.json();
    if (data?.test !== true || data.status !== 'SUCCESS') throw new Error('Réponse de test non confirmée.');
    return data;
  }
  const shipment = await post('shipments/', sample);
  const quotes = [];
  for (const rate of shipment.rates ?? []) {
    const price = rate.currency === 'CAD' ? rate.amount : rate.currency_local === 'CAD' ? rate.amount_local : null;
    if (rate.test !== true || !/^\d+(\.\d{1,2})?$/.test(price ?? '') || !/^[a-f0-9]{32}$/.test(rate.object_id)) continue;
    quotes.push({ carrier: rate.provider, service: rate.servicelevel?.name, cad: price, id: rate.object_id });
  }
  quotes.sort((a, b) => Number(a.cad) - Number(b.cad));
  if (!quotes.length) throw new Error('Aucun tarif de test canadien.');
  const label = await post('transactions', { rate: quotes[0].id, metadata: orderNumber, async: false, label_file_type: 'PDF' });
  if (label.metadata !== orderNumber || !/^[a-f0-9]{32}$/.test(label.object_id) || !label.tracking_number) {
    throw new Error('Étiquette de test incomplète.');
  }
  return { test: true, orderNumber, quotes, transactionId: label.object_id };
}

if (require.main === module) {
  sandbox(process.argv[2], process.env.SHIPPO_API_KEY)
    .then(result => console.log(JSON.stringify(result, null, 2)))
    .catch(() => {
      console.error('Échec de la recette. Vérifie le numéro de commande, la clé de test et les transporteurs canadiens activés dans Shippo.');
      process.exitCode = 1;
    });
}
module.exports = { sandbox };
