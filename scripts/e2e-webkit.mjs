// v2.2.1/v2.2.2 WebKit (iPhone 15 profile) regression: typed barcode lookups against the REAL food databases,
// visible errors, and the full camera → zxing pipeline (getUserMedia stubbed with a canvas stream showing a barcode held upright).
// Usage: node scripts/e2e-webkit.mjs [url]   (default http://localhost:5173/)
import { webkit, devices } from 'playwright-core';
import { ean13Modules } from '../tests/helpers/ean13.mjs';
const APP_URL = process.argv[2] || process.env.URL || 'http://localhost:5173/';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };
const b = await webkit.launch();
const ctx = await b.newContext({ ...devices['iPhone 15'], timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', e => errs.push(e.message));
await p.goto(APP_URL); await p.waitForSelector('.hero');
const openScan = async () => { await p.click('.tabbar [data-tab=food]'); await p.click('.scan-cta'); await p.waitForSelector('#barcodeIn'); };
// 1) camera blocked in this headless WebKit → a visible message, never silence
await openScan(); await p.waitForTimeout(1200);
const camMsg = await p.textContent('#scanMsg');
assert(camMsg.trim().length > 10 && await p.locator('#scanMsg').isVisible(), 'camera status is visible on iPhone WebKit: ' + camMsg.trim());
// 2) typo → message right under the box
await p.fill('#barcodeIn', '811620020397'); await p.click('#lookupBtn');
assert(await p.locator('#lookupMsg').isVisible() && /doesn’t look right/.test(await p.textContent('#lookupMsg')), 'typo shows a visible message under the box');
await p.click('.panel [data-act=closeSheet]');
// 3) real lookups (live Open Food Facts / USDA)
const codes = [['811620020398', /fairlife/i, 'Fairlife'], ['049000006346', /coca/i, 'Coca-Cola'], ['888849000470', /protein bar|quest/i, 'Quest bar'], ['0643843716068', /protein shake|premier/i, 'Premier Protein'], ['81162002039', /Ultra-Filtered Milk/i, 'Fairlife typed without the last digit']];
for (const [code, re, name] of codes) {
  await openScan(); await p.fill('#barcodeIn', code);
  if (name === 'Coca-Cola') await p.press('#barcodeIn', 'Enter'); else await p.click('#lookupBtn');
  const busy = await p.locator('#lookupMsg .spin, #lookupBtn:disabled').count().catch(() => 0);
  await p.waitForSelector('#fPer, .panel [data-act=foodManualBarcode], #lookupMsg.warn', { timeout: 40000 });
  const title = await p.evaluate(() => document.querySelector('#fPer') ? document.querySelector('.panel h2').textContent : 'NO RESULT: ' + (document.querySelector('#lookupMsg')?.textContent || document.querySelector('.panel h2')?.textContent));
  assert(re.test(title), `${name} (${code}${name === 'Coca-Cola' ? ', Enter key' : ''}) → ${title}${busy ? ' [busy indicator shown]' : ''}`);
  if (name === 'Fairlife') { await p.waitForTimeout(300); await p.screenshot({ path: SHOTS + '56-webkit-iphone-lookup-fairlife.png' }); }
  await p.click('.panel [data-act=closeSheet]');
}
// 4) offline-ish failure → plain words (route all food APIs to fail)
await p.route(/openfoodfacts|nal\.usda/, r => r.abort('internetdisconnected'));
await openScan(); await p.fill('#barcodeIn', '049000006346'); await p.click('#lookupBtn');
await p.waitForSelector('#lookupMsg.warn', { timeout: 20000 });
assert(/Couldn’t reach the food database/.test(await p.textContent('#lookupMsg')), 'network failure → "Couldn’t reach the food database. Check your signal…"');
await p.click('.panel [data-act=closeSheet]'); await p.unroute(/openfoodfacts|nal\.usda/);
// 5) full camera pipeline in WebKit: canvas stream with a barcode held UPRIGHT (needs the rotated view)
const p2 = await ctx.newPage(); p2.on('pageerror', e => errs.push(e.message));
await p2.addInitScript(mods => {
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => {
    const c = document.createElement('canvas'); c.width = 480; c.height = 640; const g = c.getContext('2d');
    const draw = () => { g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, 480, 640); g.save(); g.translate(240, 320); g.rotate(Math.PI / 2); g.fillStyle = '#fff'; g.fillRect(-170, -60, 340, 120);
      g.fillStyle = '#000'; for (let i = 0; i < mods.length; i++) if (mods[i] === '1') g.fillRect(-142 + i * 3, -50, 3, 100); g.restore(); };
    draw(); setInterval(draw, 100);
    return c.captureStream(15);
  } } });
}, ean13Modules('811620020398'));
await p2.route(/(world|search)\.openfoodfacts\.org/, async r => { try { return await r.continue(); } catch { } });
await p2.goto(APP_URL); await p2.waitForSelector('.hero');
await p2.click('.tabbar [data-tab=food]'); await p2.click('.scan-cta');
await p2.waitForSelector('#fPer', { timeout: 30000 }).catch(() => {});
const camRes = await p2.evaluate(() => document.querySelector('#fPer') ? document.querySelector('.panel h2').textContent : 'NONE: ' + document.querySelector('#scanMsg')?.textContent + ' frames=' + document.querySelector('#scanMsg')?.dataset.frames);
assert(/fairlife/i.test(camRes), 'WebKit camera → zxing reads an upright barcode → Fairlife: ' + camRes);
// 6) v2.2.2 accuracy (mocked with the REAL bad public records so the result never depends on the network)
{
  const p3 = await ctx.newPage(); p3.on('pageerror', e => errs.push(e.message));
  // Spylt Strawberry 850045887063 on Open Food Facts: per-can numbers typed into the per-100 g boxes (same mistake as his Cookies & Cream)
  const BAD = { code: '0850045887063', product_name: 'Strawberry Milk', brands: 'Spylt', serving_size: '1 can (11 fl oz)', serving_quantity: 325.3085, serving_quantity_unit: 'ml',
    nutriments: { 'energy-kcal_100g': 90, proteins_100g: 20, carbohydrates_100g: 1, fat_100g: 0, 'energy-kcal_serving': 293, proteins_serving: 65.1, carbohydrates_serving: 3.25, fat_serving: 0 } };
  const CP_BAD = { code: '0811620020633', product_name: 'Core Power Elite Chocolate', brands: 'fairlife', serving_size: '1 bottle (414 ml)', serving_quantity: 414, serving_quantity_unit: 'ml', nutriments: { 'energy-kcal_100g': 230, proteins_100g: 42, carbohydrates_100g: 9, fat_100g: 3.5 } };
  let offCalls = 0;
  await p3.route(/(world|search)\.openfoodfacts\.org/, r => { const u = r.request().url(); offCalls++;
    if (/0?850045887063\.json/.test(u)) return r.fulfill({ json: { status: 1, product: BAD } });
    if (/0?811620020633\.json/.test(u)) return r.fulfill({ json: { status: 1, product: CP_BAD } });
    return r.fulfill({ json: { status: 0 } }); });
  await p3.route(/nal\.usda\.gov/, r => { const u = decodeURIComponent(r.request().url());
    if (/foods\/search/.test(u) && /00811620020633/.test(u)) return r.fulfill({ json: { foods: [{ fdcId: 2742751, description: 'Core Power Protein Chocolate Elite 42G Bottle, 14 fl oz', brandName: 'Core Power', gtinUpc: '00811620020633', servingSize: 414, servingSizeUnit: 'MLT', householdServingFullText: '1 Bottle', publishedDate: '2025-09-18', foodNutrients: [{ nutrientId: 1008, value: 56 }, { nutrientId: 1003, value: 10.14 }, { nutrientId: 1005, value: 2.17 }, { nutrientId: 1004, value: 0.85 }] }] } });
    if (/food\/2742751/.test(u)) return r.fulfill({ json: { fdcId: 2742751, servingSize: 414, servingSizeUnit: 'MLT', householdServingFullText: '1 Bottle', labelNutrients: { calories: { value: 230 }, protein: { value: 42 }, carbohydrates: { value: 9 }, fat: { value: 3.5 } } } });
    return r.fulfill({ json: { foods: [] } }); });
  // his phone already has the bad Spylt numbers in Recent (from Nov 29) — they must not come back
  await p3.addInitScript(() => { try { const k = 'rep-workout.v1'; const s = JSON.parse(localStorage.getItem(k) || 'null'); if (s && !s.__seeded) { s.recentFoods = [{ id: 'off-0850045887124', name: 'Spylt · Cookies and cream', barcode: '850045887124', source: 'off', servingLabel: '1 portion (326 ml)', servingGrams: 326, kcal: 293, protein: 65.2, carbs: 3.3, fat: 0 }, ...(s.recentFoods || [])]; s.__seeded = 1; localStorage.setItem(k, JSON.stringify(s)); } } catch { } });
  await p3.goto(APP_URL); await p3.waitForSelector('.hero');
  await p3.reload(); await p3.waitForSelector('.hero'); // second load applies the seed on top of a real saved state
  const scan3 = async code => { await p3.click('.tabbar [data-tab=food]'); await p3.click('.scan-cta'); await p3.waitForSelector('#barcodeIn'); await p3.fill('#barcodeIn', code); await p3.click('#lookupBtn'); await p3.waitForSelector('#fPer', { timeout: 20000 }); };
  // a) his Spylt can: label numbers, even though Recent holds the bad ones
  await scan3('850045887124');
  const sp = await p3.evaluate(() => ({ per: document.querySelector('#fPer').textContent.replace(/\s+/g, ' '), src: document.querySelector('#fSrc').textContent, warn: !!document.querySelector('#fWarn') }));
  assert(/kcal ?90/.test(sp.per) && /Protein ?20 g/.test(sp.per) && /Carbs ?1 g/.test(sp.per) && !sp.warn && /label/.test(sp.src), 'Spylt Cookies & Cream → 90 kcal · 20 g protein · 1 g carbs per can, source: ' + sp.src);
  await p3.click('.panel [data-act=closeSheet]');
  await scan3('066479001153');
  const cc = await p3.evaluate(() => ({ per: document.querySelector('#fPer').textContent.replace(/\s+/g, ' '), g: document.querySelector('#fGrams').value, unit: document.querySelector('.frow .unit')?.textContent }));
  assert(/kcal ?90/.test(cc.per) && /Carbs ?24 g/.test(cc.per) && cc.g === '355', 'Clearly Canadian Orchard Peach → 90 kcal · 24 g carbs, defaults to 1 can (355 ml) ' + JSON.stringify(cc));
  await p3.click('.panel [data-act=closeSheet]');
  // b) a bad public record → loud warning, no one-tap logging
  await scan3('850045887063');
  await p3.waitForSelector('#fWarn');
  const w = await p3.evaluate(() => ({ t: document.querySelector('#fWarn').innerText, btn: document.querySelector('#fLogBtn').textContent, src: document.querySelector('#fSrc').textContent }));
  assert(/These numbers look off — check the label/.test(w.t) && /too much for a drink/.test(w.t) && /I checked the label/.test(w.btn), 'bad record (65 g protein per can) → visible warning + confirm-to-log: ' + w.t.split('\n')[0]);
  await p3.waitForTimeout(250); await p3.screenshot({ path: SHOTS + '57a-webkit-iphone-food-warning.png' });
  // c) Edit numbers → save his own → the next scan uses them first
  await p3.click('#fWarn [data-act=foodEditNutri]'); await p3.waitForSelector('#nKcal');
  await p3.fill('#nServ', '1 can'); await p3.fill('#nSize', '325'); await p3.selectOption('#nUnit', 'ml');
  await p3.fill('#nKcal', '90'); await p3.fill('#nP', '20'); await p3.fill('#nC', '1'); await p3.fill('#nF', '0');
  await p3.locator('#nKcal').dispatchEvent('input');
  assert(await p3.locator('#nCheck').isHidden(), 'edit sheet: the corrected numbers pass the check');
  await p3.fill('#nP', '65'); await p3.locator('#nP').dispatchEvent('input');
  assert(/Still looks off/.test(await p3.textContent('#nCheck')), 'edit sheet warns live while numbers are still impossible');
  await p3.fill('#nP', '20'); await p3.locator('#nP').dispatchEvent('input');
  await p3.evaluate(() => document.activeElement && document.activeElement.blur());
  await p3.waitForTimeout(200); await p3.screenshot({ path: SHOTS + '57b-webkit-iphone-food-edit.png' });
  await p3.click('[data-act=foodNutriSave]'); await p3.waitForSelector('#fPer');
  const mine = await p3.evaluate(() => ({ src: document.querySelector('#fSrc').textContent, warn: !!document.querySelector('#fWarn'), per: document.querySelector('#fPer').textContent.replace(/\s+/g, ' '), btn: document.querySelector('#fLogBtn').textContent }));
  assert(/Your numbers/.test(mine.src) && !mine.warn && /kcal ?90/.test(mine.per) && /Log food/.test(mine.btn), 'saved as his own food → no warning, normal Log button');
  await p3.click('#fLogBtn'); await p3.waitForTimeout(300);
  await scan3('850045887063');
  const again = await p3.evaluate(() => ({ src: document.querySelector('#fSrc').textContent, per: document.querySelector('#fPer').textContent.replace(/\s+/g, ' ') }));
  assert(/Your numbers/.test(again.src) && /Protein ?20 g/.test(again.per), 'scanning the same barcode again uses his numbers first');
  await p3.click('.panel [data-act=closeSheet]');
  const synced = await p3.evaluate(() => (window.__rep.state.myFoods || []).map(f => [f.barcode, f.kcal, f.protein]));
  assert(synced.some(([b, k, pr]) => /850045887063/.test(b) && k === 90 && pr === 20), 'his food is stored in myFoods (synced between phones) ' + JSON.stringify(synced));
  // d) edit a LOGGED entry: totals + protein tracker follow
  const before = await p3.evaluate(() => { const s = window.__rep.state; const d = Object.values(s.daily).find(x => (x.foodLog || []).some(e => /Strawberry/.test(e.name))); const e = d.foodLog.find(e => /Strawberry/.test(e.name)); return { id: e.id, kcal: d.kcal, protein: d.protein, pl: (d.proteinLog || []).find(x => x.id === e.id)?.g }; });
  await p3.click(`.food-entry[data-id="${before.id}"] [data-act=foodEdit]`); await p3.waitForSelector('#fPer');
  await p3.click('[data-act=foodEditNutri]'); await p3.waitForSelector('#nP');
  await p3.fill('#nP', '21'); await p3.fill('#nKcal', '95'); await p3.click('[data-act=foodNutriSave]'); await p3.waitForTimeout(300);
  const after = await p3.evaluate(id => { const s = window.__rep.state; const d = Object.values(s.daily).find(x => (x.foodLog || []).some(e => e.id === id)); const e = d.foodLog.find(e => e.id === id); return { kcal: d.kcal, protein: d.protein, pl: (d.proteinLog || []).find(x => x.id === id)?.g, ek: e.kcal, ep: e.protein }; }, before.id);
  assert(after.ek === 95 && after.ep === 21 && after.kcal === before.kcal + 5 && Math.abs(after.protein - before.protein - 1) < 0.01 && after.pl === 21, 'editing a logged entry fixes the day totals and the protein tracker ' + JSON.stringify({ before, after }));
  // e) databases disagree → USDA label numbers, warning, and a one-tap switch to the other
  await scan3('811620020633');
  const cp = await p3.evaluate(() => ({ per: document.querySelector('#fPer').textContent.replace(/\s+/g, ' '), src: document.querySelector('#fSrc').textContent, warn: document.querySelector('#fWarn')?.innerText || '', alt: !!document.querySelector('[data-act=foodUseAlt]') }));
  assert(/kcal ?230/.test(cp.per) && /Protein ?42 g/.test(cp.per) && /USDA/.test(cp.src) && /disagree/.test(cp.warn) && cp.alt, 'Open Food Facts vs USDA disagree → USDA label (230 kcal · 42 g) + warning + switch button; source: ' + cp.src);
  await p3.click('[data-act=foodUseAlt]'); await p3.waitForSelector('#fWarn');
  assert(/kcal ?952/.test((await p3.textContent('#fPer')).replace(/\s+/g, ' ')) && /too much for a drink/.test(await p3.textContent('#fWarn')), 'switching to the other database still shows its problems');
  await p3.click('#fLogBtn'); // first tap on the confirm button is the confirmation itself
  await p3.waitForTimeout(200);
  await p3.close();
}

// v2.3.0: Take a photo of the barcode is visible; a still photo of an EAN-13 is decoded or shows a visible message
{
  const ctx2 = await b.newContext({ ...devices['iPhone 15'], timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
  const p = await ctx2.newPage();
  // Use the opening Sunday before the dated training rotation begins.
  await p.clock.setFixedTime(new Date("2026-11-29T12:00:00-08:00"));
  await p.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#todayTitle');
  assert(/Today: Upper A/.test(await p.textContent('#todayTitle') || ''), 'fresh iPhone WebKit: Today: Upper A');
  for (const t of ['today', 'food', 'daily', 'progress', 'settings']) {
    await p.click(`.tabbar [data-tab=${t}]`);
    await p.waitForSelector('main');
    const txt = await p.locator('main').innerText();
    assert(txt.trim().length > 20, 'WebKit tab ' + t + ' has content');
    assert(!/lorem ipsum|TODO:|FIXME|placeholder text/i.test(txt), 'WebKit tab ' + t + ' has no placeholder copy');
  }
  await p.click('.tabbar [data-tab=food]'); await p.click('.scan-cta'); await p.waitForSelector('#scanPhotoCam', { state: 'attached' });
  assert(await p.locator('label[for=scanPhotoCam]').count(), 'Take a photo of the barcode visible on iPhone WebKit');
  const mods = ean13Modules('811620020398');
  const b64 = await p.evaluate((mods) => {
    const scale = 3, quiet = 20, h = 160; const w = (mods.length + quiet * 2) * scale;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#000';
    for (let i = 0; i < mods.length; i++) if (mods[i] === '1') ctx.fillRect((quiet + i) * scale, 20, scale, h - 40);
    return c.toDataURL('image/png').split(',')[1];
  }, mods);
  await p.setInputFiles('#scanPhotoLib', { name: 'barcode.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
  await p.waitForFunction(() => !!(document.querySelector('#fPer') || document.querySelector('[data-act=foodManualBarcode]') || document.querySelector('#lookupMsg.warn') || (document.querySelector('#barcodeIn')?.value || '').length >= 8), null, { timeout: 40000 });
  await p.waitForFunction(() => !document.querySelector('#lookupMsg.busy') && !document.querySelector('#lookupBtn:disabled'), null, { timeout: 40000 }).catch(() => {});
  const shot = await p.evaluate(() => ({ code: document.querySelector('#barcodeIn')?.value || '', title: document.querySelector('.panel h2')?.textContent || '', msg: document.querySelector('#lookupMsg')?.textContent || document.querySelector('#scanMsg')?.textContent || '', per: !!document.querySelector('#fPer') }));
  assert(shot.per || shot.code.length >= 8 || (shot.msg || '').length > 8 || /Fairlife|milk|Not found|Manual/i.test(shot.title), 'WebKit photo scan: result or visible message — ' + JSON.stringify(shot));
  log('ok - iPhone WebKit photo barcode path', JSON.stringify(shot));
  if (await p.locator('.panel [data-act=closeSheet]').count()) await p.click('.panel [data-act=closeSheet]');
  await ctx2.close();
}
assert(errs.length === 0, 'no page errors in WebKit ' + errs.join(' | '));
await b.close();
console.log('\nWEBKIT PASSED');
