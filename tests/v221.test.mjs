// v2.2.1: barcode lookup that finds real products (OFF v2 → v0 → USDA by UPC), every barcode form, plain-words errors.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { barcodeVariants, upcEtoA, gs1Check, lookupBarcode, normalizeUsdaBranded, normalizeOff } from '../src/food-api.js';
import { validGtin, cameraError } from '../src/scanner.js';

test('barcode forms: UPC-A ↔ EAN-13, missing check digit, UPC-E, GTIN-14', () => {
  assert.deepEqual(barcodeVariants('811620020398'), ['811620020398', '0811620020398']);
  assert.deepEqual(barcodeVariants('0049000006346'), ['0049000006346', '049000006346']);
  assert.equal(barcodeVariants('81162002039')[0], '811620020398', '11 digits → tries the completed code first');
  assert.equal(gs1Check('04900000634'), '6');
  assert.equal(upcEtoA('04252614'), '042100005264'); // classic UPC-E example
  assert.ok(barcodeVariants('04252614').includes('042100005264'));
  assert.ok(barcodeVariants('00049000006346').includes('049000006346'));
});

test('check digits: real UPC-A, EAN-13, UPC-E and 8-digit codes pass; typos fail', () => {
  for (const c of ['811620020398', '049000006346', '0049000006346', '888849000470', '0643843716068', '04252614', '96385074', '0811620020398']) assert.ok(validGtin(c), c);
  for (const c of ['811620020397', '049000006345', '0041500112345']) assert.ok(!validGtin(c), c);
});

const offFound = (code, extra = {}) => ({ status: 1, product: { code, product_name: 'Thing', brands: 'B', serving_size: '1 bar (60 g)', nutriments: { 'energy-kcal_serving': 190, proteins_serving: 20, fat_serving: 8, carbohydrates_serving: 4 }, ...extra } });
test('lookup order: OFF v2 first; network trouble → OFF v0; still missing → USDA by UPC', async () => {
  const calls = [];
  const ok = await lookupBarcode('888849000470', { fetchJson: async u => { calls.push(u); return offFound('0888849000470'); } });
  assert.match(calls[0], /\/api\/v2\/product\/888849000470\.json/); assert.equal(ok.kcal, 190); assert.equal(ok.barcode, '888849000470');
  calls.length = 0;
  const v0 = await lookupBarcode('888849000470', { fetchJson: async u => { calls.push(u); if (u.includes('/api/v2/')) throw new TypeError('Load failed'); return offFound('0888849000470'); } });
  assert.ok(calls.some(u => u.includes('/api/v0/product/')) && v0.protein === 20);
  calls.length = 0;
  const usda = await lookupBarcode('888849000470', { fetchJson: async u => {
    calls.push(u);
    if (u.includes('openfoodfacts')) return { status: 0 };
    return { foods: [{ fdcId: 1, description: 'COCONUT CASHEW PROTEIN BAR', brandName: 'QUEST', gtinUpc: '888849000470', servingSize: 60, servingSizeUnit: 'g', householdServingFullText: '1 BAR', foodNutrients: [{ nutrientId: 1008, value: 317 }, { nutrientId: 1003, value: 33.3 }, { nutrientId: 1004, value: 15 }, { nutrientId: 1005, value: 38 }] }] };
  } });
  assert.ok(calls.some(u => /api\.nal\.usda\.gov.*dataType=Branded/.test(u)));
  assert.equal(usda.kcal, 190); assert.equal(usda.protein, 20); assert.equal(usda.servingLabel, '1 BAR (60 g)'); assert.match(usda.name, /QUEST/);
});

test('errors in plain words: offline vs not found vs no nutrition', async () => {
  await assert.rejects(lookupBarcode('811620020398', { fetchJson: async () => { throw new TypeError('Load failed'); } }), e => e.code === 'network' && /Check your signal/.test(e.message));
  await assert.rejects(lookupBarcode('811620020398', { fetchJson: async u => (u.includes('usda') ? { foods: [] } : { status: 0 }) }), e => e.code === 'notfound');
  await assert.rejects(lookupBarcode('811620020398', { fetchJson: async u => (u.includes('usda') ? { foods: [] } : { status: 1, product: { code: 'x', product_name: 'Water', nutriments: {} } }) }), e => e.code === 'nonutrition');
  await assert.rejects(lookupBarcode(''), e => e.code === 'empty');
  assert.equal(cameraError({ name: 'ScannerLoadError' }).kind, 'noscanner');
  assert.match(cameraError({ name: 'ScannerLoadError' }).text, /didn’t load/);
});

test('search-a-licious hits (brands as a list) normalise', () => {
  const f = normalizeOff({ code: '0643843716068', product_name: 'Peaches and Cream high protein shake', brands: ['premier', 'xx:premier-protein'], serving_size: '325 g', nutriments: { 'energy-kcal_100g': 49, proteins_100g: 9.2 } });
  assert.match(f.name, /premier/); assert.ok(!/xx:/.test(f.name));
  assert.equal(normalizeUsdaBranded({ fdcId: 2, description: 'X', foodNutrients: [{ nutrientId: 1008, value: 100 }] }).servingGrams, 100);
});

test('scan sheet: visible status + spinner, lookup message under the box, Enter submits, 10 s hint, camera-start fallback', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  for (const s of ['id="lookupMsg"', 'class="spin"', "e.key === 'Enter'", 'Can’t read it yet', 'The camera didn’t start', 'data-act="scanPlay"', 'Looking up ${code}']) assert.ok(app.includes(s), s);
  const sc = readFileSync(new URL('../src/scanner.js', import.meta.url), 'utf8');
  assert.match(sc, /onStatus/); assert.match(sc, /ScannerLoadError/); assert.match(sc, /setTransform\(0, 1, -1, 0/);
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /origin !== location\.origin\) return/, 'service worker never touches food-database calls');
});

test('v2.2.1: typing pauses the camera so a stray read never overwrites the typed number', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const sc = readFileSync(new URL('../src/scanner.js', import.meta.url), 'utf8');
  assert.match(app, /Camera paused while you type/);
  assert.match(app, /paused: \(\) => ui\.scanPaused \|\| ui\.lookingUp/);
  assert.match(sc, /validGtin\(c\) && !\(paused && paused\(\)\)/);
});
