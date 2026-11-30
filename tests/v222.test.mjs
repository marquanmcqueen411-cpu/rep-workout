// v2.2.2: accurate food numbers — the Spylt / Clearly Canadian case, sanity checks, OFF ↔ USDA cross-check, his own numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeOff, normalizeUsdaBranded, checkFood, sameNumbers, lookupBarcode, verifiedFood, unitOf } from '../src/food-api.js';
import { flatten, unflatten } from '../src/sync.js';
import { scaleFood, rememberRecent } from '../src/foods.js';

// Real Open Food Facts record 850045887124 (Nov 29 2026): the per-can label was typed into the per-100 g boxes.
const SPYLT_BAD = { code: '0850045887124', product_name: 'Spyit', brands: 'Cookies and cream', serving_size: '1 portion (326 ml)', serving_quantity: 326, nutrition_data_per: '100g',
  nutriments: { 'energy-kcal_100g': 90, proteins_100g: 20, carbohydrates_100g: 1, fat_100g: 0, 'energy-kcal_serving': 293, proteins_serving: 65.2, carbohydrates_serving: 3.26, fat_serving: 0 } };
// Real record 066479001153: carbs live under "carbohydrates-total", serving 355 ml.
const CLEARLY = { code: '0066479001153', product_name: 'Orchard Peach', brands: 'Clearly Canadian', serving_size: '355 ml', serving_quantity: 355, quantity: '355 ml', product_quantity: 355, product_quantity_unit: 'ml',
  nutriments: { 'energy-kcal_100g': 25.35, 'energy-kcal_serving': 90, energy_100g: 106, energy_serving: 376, 'carbohydrates-total_100g': 6.76, 'carbohydrates-total_serving': 24, proteins_100g: 0, proteins_serving: 0, fat_100g: 0, fat_serving: 0 } };
const noNet = async () => { throw new TypeError('Load failed'); };

test('Spylt: the bad public record is caught (65 g protein in a 326 ml can is impossible)', () => {
  const f = normalizeOff(SPYLT_BAD);
  assert.equal(f.kcal, 293); assert.equal(f.protein, 65.2); assert.equal(f.unit, 'ml');
  const codes = checkFood(f).map(i => i.code);
  assert.ok(codes.includes('drink'), codes.join());
  assert.match(checkFood(f).find(i => i.code === 'drink').text, /per-100 ml/);
});

test('Spylt + Clearly Canadian: built-in label numbers win, even offline', async () => {
  const s = await lookupBarcode('850045887124', { fetchJson: noNet });
  assert.deepEqual([s.kcal, s.protein, s.carbs, s.fat, s.servingGrams, s.unit], [90, 20, 1, 0, 325, 'ml']);
  assert.equal(s.source, 'verified'); assert.equal(s.issues.length, 0); assert.match(s.servingLabel, /11 fl oz/);
  const c = await lookupBarcode('066479001153', { fetchJson: noNet });
  assert.deepEqual([c.kcal, c.protein, c.carbs, c.fat, c.servingGrams], [90, 0, 24, 0, 355]);
  assert.ok(verifiedFood('0066479001153') && verifiedFood('66479001153'), 'every barcode form');
  // two cans of Spylt + one Clearly Canadian = 270 kcal, 40 g protein, 26 g carbs (what he really drank)
  const day = [scaleFood(s, { qty: 2 }), scaleFood(c, { qty: 1 })];
  assert.deepEqual(['kcal', 'protein', 'carbs', 'fat'].map(k => day.reduce((a, e) => a + e[k], 0)), [270, 40, 26, 0]);
});

test('Clearly Canadian from Open Food Facts: 1 can (355 ml), carbs from carbohydrates-total — never 100 g', () => {
  const f = normalizeOff(CLEARLY);
  assert.deepEqual([f.kcal, f.carbs, f.protein, f.servingGrams, f.unit, f.basis], [90, 24, 0, 355, 'ml', 'serving']);
  assert.equal(checkFood(f).length, 0);
});

test('serving rules: label serving → per-100 × serving → whole can/bar → 100 g last; kJ converted', () => {
  // only per-100 values, can size known → one can
  const can = normalizeOff({ code: '1', product_name: 'Soda', quantity: '12 fl oz (355 mL)', product_quantity: 355, product_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': 39.4, carbohydrates_100g: 11 } });
  assert.deepEqual([can.servingGrams, can.kcal, can.carbs, can.basis, can.unit], [355, 140, 39.1, 'container', 'ml']);
  assert.match(can.servingLabel, /1 can\/bottle \(355 ml\)/);
  // per-100 + a serving size
  const bar = normalizeOff({ code: '2', product_name: 'Bar', serving_size: '1 bar (60 g)', nutriments: { 'energy-kcal_100g': 316.7, proteins_100g: 35, carbohydrates_100g: 36.7, fat_100g: 15 } });
  assert.deepEqual([bar.servingGrams, bar.kcal, bar.protein], [60, 190, 21]);
  // a family-size bag with nothing else → 100 g (nothing better known)
  const bag = normalizeOff({ code: '3', product_name: 'Chips', quantity: '283 g', nutriments: { 'energy-kcal_100g': 536 } });
  assert.deepEqual([bag.servingGrams, bag.basis], [100, '100']);
  // energy only in kJ
  const kj = normalizeOff({ code: '4', product_name: 'Juice', serving_size: '250 ml', nutriments: { energy_100g: 180, carbohydrates_100g: 10.5 } });
  assert.equal(kj.kcal, Math.round(180 / 4.184 * 2.5));
  // "11 fl oz" is ml, not ounces of weight
  const fl = normalizeOff({ code: '5', product_name: 'Shake', serving_size: '1 can (11 fl oz)', nutriments: { 'energy-kcal_100g': 27.7, proteins_100g: 6.15 } });
  assert.equal(fl.servingGrams, 325.3); assert.equal(fl.unit, 'ml'); assert.equal(fl.protein, 20);
});

test('sanity check: real labels pass; impossible numbers are flagged', () => {
  const ok = [
    { kcal: 190, protein: 21, carbs: 22, fat: 9, fiber: 12, polyols: 6, servingGrams: 60 }, // Quest bar (fiber + sugar alcohols)
    { kcal: 160, protein: 30, carbs: 3, fat: 3, servingGrams: 325, unit: 'ml' }, // Premier shake
    { kcal: 230, protein: 42, carbs: 9, fat: 3.5, servingGrams: 414, unit: 'ml' }, // Core Power Elite
    { kcal: 140, protein: 0, carbs: 39, fat: 0, servingGrams: 355, unit: 'ml' }, // Coke
    { kcal: 160, protein: 2, carbs: 15, fat: 10, servingGrams: 28 }, // Lay's
    { kcal: 10, protein: 0, carbs: 2, fat: 0, servingGrams: 355, unit: 'ml' }, // Celsius
    { kcal: 0, protein: 0, carbs: 0, fat: 0, servingGrams: 355, unit: 'ml' }, // Diet Coke
    { kcal: 250, protein: 23, carbs: 22, fat: 8, servingGrams: 414, unit: 'ml' }, // Fairlife chocolate
  ];
  for (const f of ok) assert.deepEqual(checkFood(f), [], JSON.stringify(f));
  assert.ok(checkFood({ kcal: 293, protein: 65, carbs: 3, fat: 0, servingGrams: 326, unit: 'ml' }).some(i => i.code === 'drink'));
  assert.ok(checkFood({ kcal: 90, protein: 20, carbs: 24, fat: 9, servingGrams: 100 }).some(i => i.code === 'macros'), 'calories don’t add up');
  assert.ok(checkFood({ kcal: 50, protein: 30, carbs: 0, fat: 0, servingGrams: 100 }).some(i => i.code === 'protein'), 'protein > calories');
  assert.ok(checkFood({ kcal: 952, protein: 174, carbs: 37, fat: 14.5, servingGrams: 414, unit: 'ml' }).length >= 2, 'Core Power bad OFF record');
  assert.equal(unitOf({ servingLabel: '1 can (11 fl oz)' }), 'ml'); assert.equal(unitOf({ servingLabel: '1 can (142 g)' }), 'g');
});

const offHit = (code, nutr, extra = {}) => ({ status: 1, product: { code, product_name: 'Thing', brands: 'B', serving_size: '1 bottle (414 ml)', serving_quantity: 414, serving_quantity_unit: 'ml', nutriments: nutr, ...extra } });
const usdaHit = (code, n, extra = {}) => ({ foods: [{ fdcId: 9, description: 'THING', brandName: 'B', gtinUpc: code, servingSize: 414, servingSizeUnit: 'MLT', householdServingFullText: '1 Bottle', publishedDate: '2023-08-31',
  foodNutrients: [{ nutrientId: 1008, value: n.kcal }, { nutrientId: 1003, value: n.p }, { nutrientId: 1005, value: n.c }, { nutrientId: 1004, value: n.f }].filter(x => x.value != null), ...extra }] });
const route = (off, usda, food = {}) => async u => (u.includes('openfoodfacts') ? off : u.includes('/foods/search') ? usda : food);

test('cross-check: agree → Open Food Facts “matches USDA”; disagree → USDA label, other kept, warning', async () => {
  const off = offHit('0811620020633', { 'energy-kcal_serving': 230, proteins_serving: 42, carbohydrates_serving: 9, fat_serving: 3.5 });
  const agree = await lookupBarcode('811620020633', { fetchJson: route(off, usdaHit('00811620020633', { kcal: 56, p: 10.14, c: 2.17, f: 0.85 })) });
  assert.match(agree.sourceNote, /matches USDA/); assert.equal(agree.issues.length, 0); assert.equal(agree.kcal, 230);
  // the real bad OFF Core Power record (per-bottle numbers × 4) vs USDA
  const bad = offHit('0811620020633', { 'energy-kcal_100g': 230, proteins_100g: 42, carbohydrates_100g: 9, fat_100g: 3.5 });
  const fixed = await lookupBarcode('811620020633', { fetchJson: route(bad, usdaHit('00811620020633', { kcal: 56, p: 10.14, c: 2.17, f: 0.85 }), { labelNutrients: { calories: { value: 230 }, protein: { value: 42 }, carbohydrates: { value: 9 }, fat: { value: 3.5 } } }) });
  assert.equal(fixed.source, 'usda'); assert.deepEqual([fixed.kcal, fixed.protein, fixed.carbs, fixed.fat], [230, 42, 9, 3.5]);
  assert.match(fixed.sourceNote, /USDA FoodData Central \(label\)/); assert.equal(fixed.alt.source, 'off');
  assert.ok(fixed.issues.some(i => i.code === 'disagree'), 'never silently picks between two different answers');
  // both look sane but differ: the newer record wins (USDA's 2023 Fairlife record is an old formula)
  const offNew = offHit('0811620020398', { 'energy-kcal_serving': 250, proteins_serving: 23, carbohydrates_serving: 22, fat_serving: 8 }, { last_modified_t: Date.parse('2025-10-17') / 1000 });
  const fl = await lookupBarcode('811620020398', { fetchJson: route(offNew, usdaHit('0811620020398', { kcal: 53, p: 3.86, c: 5.07, f: 1.93 })) });
  assert.equal(fl.kcal, 250); assert.equal(fl.protein, 23); assert.match(fl.sourceNote, /Open Food Facts \(newer\)/); assert.ok(fl.issues.some(i => i.code === 'disagree'));
});

test('USDA: label numbers preferred; missing nutrients aren’t treated as 0; one search covers 12/13/14-digit forms; 429 retried once', async () => {
  const u = normalizeUsdaBranded({ fdcId: 1, description: 'YOGURT', gtinUpc: '00036632008343', servingSize: 150.25, servingSizeUnit: 'g', foodNutrients: [{ nutrientId: 1008, value: 59.9 }, { nutrientId: 1003, value: 9.98 }, { nutrientId: 1004, value: 0 }] });
  assert.deepEqual(u.missing, ['carbs']); assert.deepEqual(checkFood(u), [], 'no false "doesn’t add up" when carbs are simply missing');
  assert.ok(sameNumbers(u, { kcal: 80, protein: 15, carbs: 6, fat: 0, servingGrams: 150 }));
  const urls = []; let n = 0;
  await lookupBarcode('036632008343', { fetchJson: async x => { urls.push(x); if (x.includes('openfoodfacts')) return { status: 0 }; if (x.includes('/foods/search') && n++ === 0) throw new Error('HTTP 429'); return { foods: [] }; } }).catch(() => {});
  const searches = urls.filter(x => x.includes('/foods/search'));
  assert.equal(searches.length, 2, 'one retry after a rate-limit');
  assert.match(decodeURIComponent(searches[0]), /query=036632008343 0036632008343 00036632008343/);
});

test('his own numbers: saved per barcode, sync between phones, used before any database', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  for (const s of ['These numbers look off — check the label', 'data-act="foodEditNutri"', 'foodNutriSave', 'I checked the label — log these numbers', 'data-confirm="1"', "el?.dataset?.confirm !== '1'", 'findLocalBarcode(code, state.myFoods)', 'verifiedFood(code)', '!checkFood(local).length', 'Fixed — totals updated', 'syncDay(d); save(); render(); closeSheet();', 'Source: ']) assert.ok(app.includes(s), s);
  // myFoods sync as their own records
  const st = { myFoods: [{ id: 'my-850045887124', barcode: '850045887124', name: 'Spylt', kcal: 90, protein: 20, carbs: 1, fat: 0, servingGrams: 325, unit: 'ml' }], daily: {}, settings: {} };
  const flat = flatten(st);
  assert.ok(flat['my:my-850045887124']);
  assert.equal(unflatten(flat).myFoods[0].kcal, 90);
  // units survive logging + recents
  const e = scaleFood({ name: 'x', kcal: 90, protein: 20, carbs: 1, fat: 0, servingGrams: 325, unit: 'ml' }, { qty: 2 });
  assert.equal(e.unit, 'ml'); assert.equal(rememberRecent([], e)[0].unit, 'ml');
  const store = readFileSync(new URL('../src/store.js', import.meta.url), 'utf8');
  assert.match(store, /myFoods: \[\]/);
});
