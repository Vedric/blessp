const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { parseCsv, validateCatalogue } = require('../check-catalogue.cjs');
const { inventoryMargins } = require('../inventory-margins.cjs');

const template = fs.readFileSync(require.resolve('../../config/catalogue.example.csv'), 'utf8');
const names = [...new Set(parseCsv(template).slice(1).map(row => row[0]))];
const hoodie = 'Classic Black Hoodie';
const black = 'Black Hoodie & Pants Set';
const blue = 'Blue Hoodie & Pants Set';
const pink = 'Pink Hoodie & Pants Set';

function catalogue() {
  return names.map(name => ({
    name, price: name.endsWith(' Set') ? '119' : '79', cost: name.endsWith('Pants') ? '19.05' : name.endsWith(' Set') ? '' : '32,95',
  }));
}

test('marge brute par pièce, en cents et en centièmes de pourcentage du prix de vente', () => {
  for (const [price, cost, amount, rate] of [
    ['79', '32,95', 4605, 5829], ['1,30', '1.29', 1, 77], ['65', '65.00', 0, 0],
    ['42.90', ' 0,00 ', 4290, 10000], ['80', '120', -4000, -5000], ['10', '30', -2000, -20000],
    ['0.32', '0,31', 1, 313], ['0.32', '0.33', -1, -313], ['1000', '1000.01', -1, 0],
    ['0.01', '21474836,47', -2147483646, -21474836460000],
  ]) {
    const [row] = inventoryMargins([{ name: hoodie, price, cost }]);
    assert.equal(row.marginCents, amount, cost);
    assert.equal(row.marginBasisPoints, rate, cost);
  }
});

test('un prix positif et un coût explicite sont nécessaires, même pendant la saisie', () => {
  for (const bad of [undefined, null, false, 14, '', '  ', '2,', '-2', '1e2', '21.222', '1 234', 'NaN', '21474836,48', '$40']) {
    for (const row of [{ price: bad, cost: '0' }, { price: '21', cost: bad }]) {
      const [m] = inventoryMargins([{ name: hoodie, ...row }]);
      assert.equal(m.marginCents, null);
      assert.equal(m.marginBasisPoints, null);
    }
  }
  assert.equal(inventoryMargins([{ name: hoodie, price: '0.00', cost: '2' }])[0].marginCents, null);
});

test('les trois ensembles additionnent leurs propres pièces, indépendamment du stock et de l’ordre', () => {
  const groups = catalogue().reverse();
  const product = name => groups.find(row => row.name === name);
  product(black).pantsCost = '17,05';
  product('Rose Pink Hoodie').cost = '39';
  product('Essential Blue Pants').price = '420';
  product(blue).policy = 'partage';
  product(pink).policy = 'separe';
  const original = structuredClone(groups);
  const rows = inventoryMargins(groups);
  assert.deepEqual(groups, original);
  assert.equal(rows.length, 8);
  for (const [name, cost] of [[black, 5000], [pink, 5805], [blue, 5200]]) {
    const result = rows[groups.indexOf(product(name))];
    assert.equal(result.source, 'parts');
    assert.equal(result.costCents, cost);
    assert.equal(result.marginCents, 11900 - cost);
  }
  product('Ocean Blue Hoodie').cost = '0';
  assert.equal(inventoryMargins(groups)[groups.indexOf(product(blue))].costCents, 1905);
});

test('une pièce manquante ou invalide bloque la somme, un lot saisi remplace les deux coûts', () => {
  const groups = catalogue();
  const set = groups.find(g => g.name === black);
  const result = () => inventoryMargins(groups)[groups.indexOf(set)];
  assert.equal(result().costCents, null);
  set.pantsCost = '20';
  set.cost = '60,01';
  assert.equal(result().source, 'lot');
  assert.equal(result().costCents, 6001);
  assert.equal(result().marginCents, 5899);
  set.cost = '0';
  assert.equal(result().marginBasisPoints, 10000);
  set.cost = '60,';
  assert.equal(result().marginCents, null);
  set.cost = '';
  assert.equal(result().costCents, 5295);
  groups.find(g => g.name === hoodie).cost = '3.1.1';
  assert.equal(result().marginCents, null);
  groups.splice(groups.findIndex(g => g.name === hoodie), 1);
  assert.equal(result().costCents, null);
});

test('la composition utilisée pour le calcul reste indépendante du résultat du contrôle CSV', () => {
  const rows = parseCsv(template).map((row, i) => i ? [
    ...row.slice(0, 3), 'oui', '79', row[0] === blue ? '' : '1',
    row[0] === blue ? 'partage' : row[0].endsWith(' Set') ? 'separe' : '', '',
  ] : row);
  const csv = rows.map(row => row.join(';')).join('\n');
  const checked = validateCatalogue(csv);
  assert.deepEqual(checked.errors, []);
  const sets = checked.variants.filter(v => v.referenceName === blue);
  assert.equal(sets.length, 4);
  sets[0].components.pop();
  assert.deepEqual(sets[1].components, ['Ocean Blue Hoodie', 'Essential Blue Pants']);
  const groups = catalogue();
  const index = groups.findIndex(g => g.name === blue);
  assert.equal(inventoryMargins(groups)[index].costCents, 5200);
  assert.equal(validateCatalogue(csv).valid, true);
});

test('un lot sans coût explicite gère les deux bornes du coût total', () => {
  for (const [amount, total] of [['0', 0], ['21474836,47', 4294967294]]) {
    const rows = inventoryMargins([
      { name: black, price: '0,01', pantsCost: amount },
      { name: hoodie, price: '1', cost: amount },
    ]);
    assert.equal(rows[0].costCents, total);
    assert.equal(rows[0].marginBasisPoints, (1 - total) * 10000);
  }
});
