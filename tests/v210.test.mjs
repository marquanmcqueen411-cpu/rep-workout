// v2.1.0: barcode food scanner (native BarcodeDetector or vendored zxing-js), OFF lookup, protein sync, backup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { validGtin, cleanBarcode, cameraError, pickEngine, zxingDecoder, toLuma, isIos } from '../src/scanner.js';
import { lookupBarcode, normalizeOff, barcodeVariants, findLocalBarcode } from '../src/food-api.js';
import { scaleFood, syncedTotals, proteinEntriesFromFood } from '../src/foods.js';
import { ean13Luma } from './helpers/ean13.mjs';
import * as store from '../src/store.js';

globalThis.self = globalThis.self || globalThis;
await import('../vendor/zxing.min.js'); // UMD → sets globalThis.ZXing (same as the browser <script>)
const Z = globalThis.ZXing;

const FAIRLIFE = { code: '811620020398', product_name: 'Chocolate Reduced Fat Ultra-Filtered Milk', brands: 'fairlife', serving_size: '1 bottle (396.893 g)',
  nutriments: { 'energy-kcal_serving': 250, proteins_serving: 23, carbohydrates_serving: 13, fat_serving: 9, 'energy-kcal_100g': 63, proteins_100g: 5.8, carbohydrates_100g: 3.3, fat_100g: 2.3 } };

test('GTIN check digits: real UPC/EAN pass, typos fail', () => {
  for (const c of ['811620020398', '0722252100900', '0041570054161', '96385074']) assert.ok(validGtin(c), c);
  for (const c of ['811620020399', '0722252100901', '12']) assert.equal(validGtin(c), false, c);
  assert.equal(cleanBarcode(' 8 11620-020398 '), '811620020398');
});

test('vendored zxing decodes EAN-13 and UPC-A bars (the iPhone path)', () => {
  const dec = zxingDecoder(Z);
  for (const code of ['0722252100900', '811620020398', '0041570054161']) {
    const { lum, width, height } = ean13Luma(code);
    const got = dec(lum, width, height);
    assert.ok(got && cleanBarcode(got).endsWith(code.replace(/^0/, '')), `${code} → ${got}`);
  }
  // toLuma: RGBA → 1 byte/pixel
  assert.deepEqual([...toLuma(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2, 1)], [255, 0]);
  assert.equal(dec(new Uint8ClampedArray(200 * 50).fill(255), 200, 50), null, 'blank frame → null');
});

test('engine: native BarcodeDetector when it reads retail codes, else zxing (iPhone Safari)', async () => {
  class BD { static async getSupportedFormats() { return ['qr_code', 'ean_13'] } }
  class QrOnly { static async getSupportedFormats() { return ['qr_code'] } }
  assert.equal(await pickEngine({ BarcodeDetector: BD }), 'native');
  assert.equal(await pickEngine({ BarcodeDetector: QrOnly }), 'zxing');
  assert.equal(await pickEngine({}), 'zxing');
  assert.ok(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15'));
});

test('camera errors are plain and never dead-end (denied → iPhone settings path + type it)', () => {
  const d = cameraError({ name: 'NotAllowedError' }, { ios: true });
  assert.equal(d.kind, 'denied'); assert.match(d.text, /Settings → Apps → Safari → Camera/); assert.match(d.text, /type the barcode/);
  assert.equal(cameraError({ name: 'NotFoundError' }).kind, 'nocamera');
  assert.equal(cameraError({ name: 'NotReadableError' }).kind, 'busy');
  assert.equal(cameraError({}, { secure: false }).kind, 'insecure');
});

test('OFF lookup prefers label per-serving numbers; servings scale them', async () => {
  const f = normalizeOff(FAIRLIFE);
  assert.equal(f.kcal, 250); assert.equal(f.protein, 23); assert.equal(f.carbs, 13); assert.equal(f.fat, 9);
  assert.equal(f.servingLabel, '1 bottle (396.893 g)'); assert.equal(f.barcode, '811620020398');
  const two = scaleFood(f, { qty: 2 });
  assert.equal(two.kcal, 500); assert.equal(two.protein, 46);
  const half = scaleFood(f, { grams: f.servingGrams / 2 });
  assert.equal(half.kcal, 125);
  // per-100 g fallback still works
  const g = normalizeOff({ code: '1', product_name: 'X', serving_size: '50 g', nutriments: { 'energy-kcal_100g': 400, proteins_100g: 20 } });
  assert.equal(g.kcal, 200); assert.equal(g.protein, 10);
});

test('lookupBarcode: UPC-A ↔ EAN-13 variants, not-found / no-nutrition / network codes', async () => {
  assert.deepEqual(barcodeVariants('811620020398'), ['811620020398', '0811620020398']);
  const orig = globalThis.fetch; const seen = [];
  try {
    globalThis.fetch = async url => { seen.push(String(url)); return { ok: true, json: async () => (String(url).includes('/0811620020398') ? { status: 1, product: FAIRLIFE } : { status: 0 }) }; };
    const f = await lookupBarcode('811620020398');
    assert.equal(f.protein, 23); assert.equal(seen.length, 3); assert.match(seen[0], /fields=/); assert.match(seen[2], /api\.nal\.usda\.gov/, 'v2.2.2: every hit is cross-checked with USDA');
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ status: 0 }) });
    await assert.rejects(() => lookupBarcode('811620020398'), e => e.code === 'notfound');
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ status: 1, product: { code: '5', product_name: 'Mystery', nutriments: {} } }) });
    await assert.rejects(() => lookupBarcode('811620020398'), e => e.code === 'nonutrition');
    globalThis.fetch = async () => { throw new Error('offline'); };
    await assert.rejects(() => lookupBarcode('811620020398'), e => e.code === 'network');
  } finally { globalThis.fetch = orig; }
});

test('a barcode he already logged or saved is found offline', () => {
  const recent = [{ name: 'Fairlife choc', barcode: '0811620020398', kcal: 250, protein: 23, servingGrams: 397 }];
  assert.equal(findLocalBarcode('811620020398', [], recent).name, 'Fairlife choc');
  assert.equal(findLocalBarcode('0722252100900', [], recent), null);
});

test('protein sync: scanned food feeds the protein tracker once; manual protein adds only its grams', () => {
  const day = { foodLog: [{ id: 'f1', meal: 'breakfast', name: 'Fairlife', kcal: 250, protein: 23, fat: 9, carbs: 13, grams: 397, servingGrams: 397 }],
    proteinLog: [{ id: 'm1', g: 30, label: 'shake (manual)' }] };
  day.proteinLog = proteinEntriesFromFood(day);
  assert.deepEqual(day.proteinLog.map(e => [e.id, e.g, !!e.fromFood]), [['f1', 23, true], ['m1', 30, false]]);
  const tot = syncedTotals(day);
  assert.equal(tot.protein, 53, 'no double count'); assert.equal(tot.kcal, 250 + 120);
  // run sync again — still no duplicates
  day.proteinLog = proteinEntriesFromFood(day);
  assert.equal(syncedTotals(day).protein, 53);
});

test('food log, recents, favorites, saved meals are in localStorage state (backup/export)', () => {
  store.resetAll();
  const s = store.state;
  s.daily['2026-11-29'] = { foodLog: [{ id: 'f1', meal: 'lunch', name: 'Fairlife', kcal: 250, protein: 23, fat: 9, carbs: 13, barcode: '811620020398' }], proteinLog: [] };
  s.recentFoods = [{ name: 'Fairlife', barcode: '811620020398' }]; s.favorites = [{ name: 'Clif', barcode: '0722252100900' }]; s.savedMeals = [{ id: 'm', name: 'Breakfast', items: [] }];
  const dump = JSON.parse(JSON.stringify(s));
  store.replaceState(dump);
  assert.equal(store.state.daily['2026-11-29'].foodLog[0].barcode, '811620020398');
  assert.equal(store.state.recentFoods[0].barcode, '811620020398');
  assert.equal(store.state.favorites[0].barcode, '0722252100900');
  assert.equal(store.state.savedMeals[0].name, 'Breakfast');
  store.resetAll();
});

test('packaging: zxing vendored + licensed, precached, built, v2.1.0', () => {
  assert.ok(existsSync(new URL('../vendor/zxing.min.js', import.meta.url)));
  assert.match(readFileSync(new URL('../vendor/ZXING-LICENSE.txt', import.meta.url), 'utf8'), /Apache License/);
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /rep-v2\.10\.1/); assert.match(sw, /\.\/vendor\/zxing\.min\.js/); assert.match(sw, /\.\/src\/scanner\.js/);
  assert.match(readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8'), /'vendor'/);
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /foodNotFoundSheet/); assert.match(app, /kcal is your floor/); assert.match(app, /APP_VERSION = .2\.10\.1./);
});
