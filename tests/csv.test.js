'use strict';

const assert = require('node:assert');
const CSV = require('../csv.js');

const semicolonCsv = [
  'Date;Description;Montant;Categorie',
  '05/01/2026;Courses siêu marché;42,50;Alimentation',
  '2026-01-07;Restaurant;18,90;Restau',
  '08/01/2026;Ligne invalide;;Divers',
  '09/01/2026;Train;1 234,56;Transport'
].join('\n');

const commaCsv = 'date,label,amount,category\n2026-02-01,"Coffee, milk",3.20,Food\n';

const result = CSV.parse(semicolonCsv);
assert.strictEqual(result.items.length, 3);
assert.strictEqual(result.skipped, 1);
assert.deepStrictEqual(result.items[0], {
  date: '2026-01-05',
  label: 'Courses siêu marché',
  amount: 42.5,
  category: 'Alimentation',
  categories: ['Alimentation']
});
assert.strictEqual(result.items[1].date, '2026-01-07');
assert.strictEqual(result.items[1].amount, 18.9);
assert.strictEqual(result.items[2].amount, 1234.56);

const commaResult = CSV.parse(commaCsv);
assert.strictEqual(commaResult.items.length, 1);
assert.strictEqual(commaResult.items[0].label, 'Coffee, milk');
assert.strictEqual(commaResult.items[0].amount, 3.2);

assert.strictEqual(CSV.parseDate('31/12/2026'), '2026-12-31');
assert.strictEqual(CSV.parseDate('2026-12-31'), '2026-12-31');
assert.strictEqual(CSV.parseDate('pas une date'), null);
assert.strictEqual(CSV.parseAmount('1 234,56 €'), 1234.56);
assert.strictEqual(CSV.parseAmount('1,234.56'), 1234.56);
assert.strictEqual(CSV.parseAmount('-12,30'), 12.3);
assert.strictEqual(CSV.parseAmount(''), null);

const multiCsv = 'date;label;amount;categories\n10/09/2026;Fast-food;12,50;Restaurants|Extra\n';
const multiResult = CSV.parse(multiCsv);
assert.strictEqual(multiResult.items.length, 1);
assert.deepStrictEqual(multiResult.items[0].categories, ['Restaurants', 'Extra']);
assert.strictEqual(multiResult.items[0].category, 'Restaurants');

console.log('Tous les tests du parseur CSV passent.');
