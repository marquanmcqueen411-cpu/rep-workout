// v2.2.1 WebKit (iPhone 15 profile) regression: typed barcode lookups against the REAL food databases,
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
  navigator.mediaDevices.getUserMedia = async () => {
    const c = document.createElement('canvas'); c.width = 480; c.height = 640; const g = c.getContext('2d');
    const draw = () => { g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, 480, 640); g.save(); g.translate(240, 320); g.rotate(Math.PI / 2); g.fillStyle = '#fff'; g.fillRect(-170, -60, 340, 120);
      g.fillStyle = '#000'; for (let i = 0; i < mods.length; i++) if (mods[i] === '1') g.fillRect(-142 + i * 3, -50, 3, 100); g.restore(); };
    draw(); setInterval(draw, 100);
    return c.captureStream(15);
  };
}, ean13Modules('811620020398'));
await p2.route(/(world|search)\.openfoodfacts\.org/, async r => { try { return await r.continue(); } catch { } });
await p2.goto(APP_URL); await p2.waitForSelector('.hero');
await p2.click('.tabbar [data-tab=food]'); await p2.click('.scan-cta');
await p2.waitForSelector('#fPer', { timeout: 30000 }).catch(() => {});
const camRes = await p2.evaluate(() => document.querySelector('#fPer') ? document.querySelector('.panel h2').textContent : 'NONE: ' + document.querySelector('#scanMsg')?.textContent + ' frames=' + document.querySelector('#scanMsg')?.dataset.frames);
assert(/fairlife/i.test(camRes), 'WebKit camera → zxing reads an upright barcode → Fairlife: ' + camRes);
assert(errs.length === 0, 'no page errors in WebKit ' + errs.join(' | '));
await b.close();
console.log('\nWEBKIT PASSED');
