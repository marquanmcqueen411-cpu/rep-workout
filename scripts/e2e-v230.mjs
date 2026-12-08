// v2.3.0 full journey: iPhone (WebKit if installed, else Chromium iPhone 15) + Android Chromium,
// one mocked secret gist, workout rotation, photo barcode, manual add, shot sync, gist reuse, screenshots.
import { chromium, webkit, devices } from 'playwright-core';
import { existsSync } from 'node:fs';
import { ean13Modules } from '../tests/helpers/ean13.mjs';

const APP_URL = process.argv[2] || process.env.URL || 'http://localhost:5173/';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };
const TOKEN = 'ghp_e2eTestToken1234567890abcdefABCDEF';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';

const IOS = devices['iPhone 15'];
const AND_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

async function barcodePng(page, code) {
  const mods = ean13Modules(code);
  const b64 = await page.evaluate((mods) => {
    const scale = 3, quiet = 20, h = 160;
    const w = (mods.length + quiet * 2) * scale;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#000000';
    for (let i = 0; i < mods.length; i++) if (mods[i] === '1') ctx.fillRect((quiet + i) * scale, 20, scale, h - 40);
    return c.toDataURL('image/png').split(',')[1];
  }, mods);
  return Buffer.from(b64, 'base64');
}

function gistMock() {
  const gh = { gists: {}, n: 0, calls: [], creates: 0 };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, X-OAuth-Scopes, X-RateLimit-Remaining', 'content-type': 'application/json' };
  const handler = async route => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': 'Authorization, Content-Type, If-None-Match, Accept', 'access-control-allow-methods': 'GET, POST, PATCH' } });
    const auth = req.headers()['authorization'] || '';
    gh.calls.push(`${m} ${url.pathname}`);
    if (auth !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, headers: cors, body: '{"message":"Bad credentials"}' });
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    const view = g => ({ id: g.id, description: g.description, public: g.public, updated_at: `2026-12-02T00:00:${String(g.v).padStart(2, '0')}Z`, files: { 'rep-sync.json': { filename: 'rep-sync.json', truncated: false, content: g.content, raw_url: `https://gist.githubusercontent.com/raw/${g.id}` } } });
    const etag = g => `W/"${g.id}-${g.v}"`;
    if (url.pathname === '/user') return route.fulfill({ status: 200, headers: { ...cors, 'x-oauth-scopes': 'gist' }, body: '{"login":"marquanmcqueen411-cpu"}' });
    if (url.pathname === '/gists' && m === 'GET') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(Object.values(gh.gists).map(view)) });
    if (url.pathname === '/gists' && m === 'POST') { gh.creates++; const id = 'gist' + (++gh.n); gh.gists[id] = { id, description: body.description, public: body.public, content: body.files['rep-sync.json'].content, v: 1 }; return route.fulfill({ status: 201, headers: { ...cors, etag: etag(gh.gists[id]) }, body: JSON.stringify(view(gh.gists[id])) }); }
    const g = gh.gists[url.pathname.split('/')[2]];
    if (!g) return route.fulfill({ status: 404, headers: cors, body: '{}' });
    if (m === 'GET') { // WebKit Playwright cannot fulfill a 304; always return the body
      return route.fulfill({ status: 200, headers: { ...cors, etag: etag(g) }, body: JSON.stringify(view(g)) }); }
    if (m === 'PATCH') { g.content = body.files['rep-sync.json'].content; g.v++; return route.fulfill({ status: 200, headers: { ...cors, etag: etag(g) }, body: JSON.stringify(view(g)) }); }
    return route.fulfill({ status: 400, headers: cors, body: '{}' });
  };
  return { gh, handler };
}

async function launchIos() {
  if (existsSync(webkit.executablePath())) {
    const b = await webkit.launch();
    return { b, kind: 'webkit' };
  }
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  return { b, kind: 'chromium-iphone' };
}

async function phone(browser, kind, uaOrDevice, handler) {
  const opts = kind === 'webkit' || kind === 'chromium-iphone'
    ? { ...IOS, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' }
    : { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', userAgent: uaOrDevice };
  const c = await browser.newContext(opts);
  await c.route('**/api.github.com/**', handler);
  const pg = await c.newPage();
  // v2.9.0: fixed Friday clock so the run never lands on a rest-day guard (Tuesdays have no lifting)
  await pg.clock.install({ time: new Date(process.env.E2E_V230_NOW || '2026-12-04T12:00:00-08:00') }); await pg.clock.resume();
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  pg.on('console', msg => { if (msg.type() === 'error' && !/compute-pressure|401|Failed to load resource|not implemented/.test(msg.text())) errs.push(msg.text()); });
  pg.on('dialog', d => d.accept().catch(() => {}));
  await pg.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('.hero');
  return { c, pg, errs };
}

async function connect(pg) {
  await pg.click('.tabbar [data-tab=settings]');
  await pg.waitForSelector('#syncToken');
  await pg.fill('#syncToken', TOKEN);
  await pg.click('[data-act=syncConnect]');
  await pg.waitForFunction(() => /Synced|Syncing/.test(document.querySelector('#syncStatus')?.textContent || ''), null, { timeout: 15000 });
  await pg.waitForFunction(() => /Synced/.test(document.querySelector('#syncStatus')?.textContent || ''), null, { timeout: 20000 });
}

async function hidePop(pg) {
  await pg.evaluate(() => {
    const t = document.querySelector('#toast'); if (t) { t.classList.remove('show'); t.style.visibility = 'hidden'; }
    const p = document.getElementById('pr'); if (p) p.classList.remove('show');
  });
  await pg.waitForTimeout(200);
}

async function walkTabs(pg, label) {
  const tabs = ['today', 'food', 'daily', 'progress', 'settings'];
  const missing = [];
  for (const t of tabs) {
    await pg.click(`.tabbar [data-tab=${t}]`);
    await pg.waitForSelector('.hero, #appVer, .food-hero, .seg.prog-seg');
    const text = await pg.locator('main').innerText();
    if (!text.trim()) missing.push(t);
    if (/lorem ipsum|TODO:|FIXME|placeholder text|sample only|test data only/i.test(text)) missing.push(t + ':placeholder');
  }
  assert(!missing.length, `${label}: every tab rendered cleanly` + (missing.length ? ' issues: ' + missing.join(',') : ''));
}

const { gh, handler } = gistMock();
const iosLaunch = await launchIos();
const andBrowser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });

const A = await phone(iosLaunch.b, iosLaunch.kind, null, handler);
log('iPhone engine:', iosLaunch.kind);

// ---- Pass 1: fresh install, every tab
const freshTitle = await A.pg.textContent('#todayTitle');
assert(/Today: Upper A/.test(freshTitle || ''), 'fresh install Today header is Today: Upper A — ' + freshTitle);
assert(await A.pg.locator('#syncPill').count(), 'sync status pill on Today');
assert(await A.pg.locator('#workoutPreview, .workout-card').count(), 'next workout card visible');
assert(await A.pg.locator('[data-act=precheck]').count(), 'Start Upper A button visible');
await hidePop(A.pg);
await A.pg.screenshot({ path: SHOTS + '58-today-next-workout.png' });
await A.pg.screenshot({ path: SHOTS + '68-forge-today.png' });
await walkTabs(A.pg, 'fresh iPhone');
await A.pg.click('.tabbar [data-tab=food]');
assert(await A.pg.locator('.scan-cta').count(), 'Scan barcode on Food tab');
assert(await A.pg.locator('[data-act=foodSearch]').count() && await A.pg.locator('[data-act=foodManual]').count() && await A.pg.locator('[data-act=foodQuick]').count(), 'Search, Manual entry, and Quick add are all on the Food tab');
await A.pg.click('.scan-cta');
await A.pg.waitForSelector('#barcodeIn');
assert(await A.pg.locator('label[for=scanPhotoCam]').count(), 'Take a photo of the barcode is on the scan sheet');
assert(await A.pg.locator('#barcodeIn').count(), 'manual barcode box is on the scan sheet');
await hidePop(A.pg);
await A.pg.screenshot({ path: SHOTS + '61-food-scan-options.png' });
await A.pg.click('.panel [data-act=closeSheet]');
await A.pg.click('.tabbar [data-tab=settings]');
assert(await A.pg.locator('#syncDiag').count(), 'Sync diagnostics card on a fresh phone');
assert(/Token on this phone/.test(await A.pg.textContent('#syncDiag')), 'diagnostics lists token status');

// ---- Connect iPhone, then finish a real (short) workout
await connect(A.pg);
assert(gh.creates === 1, 'first phone creates exactly one sync file');
await A.pg.click('.tabbar [data-tab=today]');
await A.pg.click('[data-act=precheck]');
await A.pg.click('[data-act=pq][data-k=ate][data-v="1"]');
await A.pg.click('[data-act=pq][data-k=water][data-v="1"]');
await A.pg.click('[data-act=pq][data-k=ok][data-v="1"]');
await A.pg.click('[data-act=start]');
await A.pg.waitForSelector('#finishBtn');
const wSel = 'input[data-i="0"][data-j="0"][data-f="weight"]';
const rSel = 'input[data-i="0"][data-j="0"][data-f="reps"]';
if (!(await A.pg.inputValue(wSel))) await A.pg.fill(wSel, '135');
if (!(await A.pg.inputValue(rSel))) await A.pg.fill(rSel, '8');
await A.pg.click('[data-act=toggleSet][data-i="0"][data-j="0"]');
await hidePop(A.pg);
await A.pg.evaluate(() => document.getElementById('finishBar')?.scrollIntoView({ block: 'end' }));
await A.pg.waitForTimeout(300);
await A.pg.screenshot({ path: SHOTS + '59-finish-workout.png' });
await A.pg.click('#finishBtn');
await A.pg.waitForSelector('text=Workout complete');
await A.pg.click('.panel [data-act=closeSheet]');
const after = await A.pg.evaluate(() => ({ title: document.querySelector('#todayTitle')?.textContent, next: document.querySelector('#wpName')?.textContent, sessions: window.__rep.state.sessions.map(s => s.workoutName), streak: document.querySelector('.weekstrip, .card.streak')?.textContent }));
assert(after.sessions.includes('Upper A'), 'Upper A saved in history');
assert(/Lower A/.test(after.next || '') || /Lower A/.test(after.title || ''), 'after Upper A, Next up is Lower A — ' + JSON.stringify(after));
assert(/done/i.test(await A.pg.locator('.done-card').textContent()), 'Today shows the completed workout');

// Next day: the completed session is yesterday → header is Today: Lower A
await A.pg.evaluate(() => {
  const s = window.__rep.state.sessions[0];
  const d = new Date(); d.setDate(d.getDate() - 1);
  const z = n => String(n).padStart(2, '0');
  const y = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  s.date = y; s.start = y + 'T18:00:00.000Z'; s.end = y + 'T19:00:00.000Z';
  window.__rep.save(); window.__rep.render();
});
assert(/Today: Lower A/.test(await A.pg.textContent('#todayTitle')), 'the next day, Today: Lower A');
await A.pg.click('.tabbar [data-tab=progress]');
await A.pg.waitForSelector('.hist, .streak');
assert(/Upper A/.test(await A.pg.textContent('main')), 'Progress lists Upper A');
await hidePop(A.pg);
await A.pg.evaluate(() => { const el = document.querySelector('.hist') || document.querySelector('.streak'); el?.scrollIntoView({ block: 'center' }); });
await A.pg.waitForTimeout(300);
await A.pg.screenshot({ path: SHOTS + '60-history-streak.png' });

// Shot + manual food on iPhone
await A.pg.evaluate(() => { const d = new Date(); const z = n => String(n).padStart(2, '0'); window.__rep.goDaily(`${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`); });
if (await A.pg.locator('[data-act=logInj]').count()) {
  await A.pg.click('[data-act=logInj]');
  await A.pg.waitForFunction(() => window.__rep.state.injections.length >= 1);
}
await A.pg.click('.tabbar [data-tab=food]');
await A.pg.click('[data-act=foodManual]');
await A.pg.waitForSelector('#mName');
await A.pg.fill('#mName', 'Greek yogurt');
await A.pg.fill('#mKcal', '120');
await A.pg.fill('#mP', '15');
await A.pg.click('[data-act=foodManualLog]');
await A.pg.waitForFunction(() => Object.values(window.__rep.state.daily).some(d => (d.foodLog || []).some(e => /yogurt/i.test(e.name))));
assert(await A.pg.evaluate(() => Object.values(window.__rep.state.daily).some(d => (d.foodLog || []).some(e => /yogurt/i.test(e.name) && e.kcal === 120 && e.protein === 15))), 'manual entry saved with kcal + protein');
assert(/Greek yogurt/.test(await A.pg.textContent('main')), 'manual entry is visible on the Food tab');

// Photo of a barcode (Fairlife 811620020398) — may hit live APIs; accept result sheet or a visible error, never silence
await A.pg.click('.scan-cta');
await A.pg.waitForSelector('#scanPhotoLib', { state: 'attached' });
const png = await barcodePng(A.pg, '811620020398');
await A.pg.setInputFiles('#scanPhotoLib', { name: 'barcode.png', mimeType: 'image/png', buffer: png });
await A.pg.waitForFunction(() => !!(document.querySelector('#fPer') || document.querySelector('[data-act=foodManualBarcode]') || document.querySelector('#lookupMsg.warn') || (document.querySelector('#barcodeIn')?.value || '').length >= 8), null, { timeout: 40000 });
await A.pg.waitForFunction(() => !document.querySelector('#lookupMsg.busy') && !document.querySelector('#lookupBtn:disabled'), null, { timeout: 40000 }).catch(() => {});
const photoState = await A.pg.evaluate(() => ({
  code: document.querySelector('#barcodeIn')?.value || '',
  title: document.querySelector('.panel h2')?.textContent || '',
  warn: document.querySelector('#lookupMsg')?.textContent || '',
  per: !!document.querySelector('#fPer'),
}));
assert(photoState.per || photoState.warn.length > 8 || photoState.code.length >= 8 || /Fairlife|milk|Manual|Not found/i.test(photoState.title), 'photo scan produced a result or a visible message: ' + JSON.stringify(photoState));
log('photo scan result', JSON.stringify(photoState));
if (await A.pg.locator('.panel [data-act=closeSheet]').count()) await A.pg.click('.panel [data-act=closeSheet]');

if (await A.pg.locator('.panel [data-act=closeSheet]').count()) await A.pg.click('.panel [data-act=closeSheet]');
await A.pg.click('.tabbar [data-tab=settings]');
await A.pg.click('[data-act=syncNow]');
await A.pg.waitForFunction(() => /Synced/.test(document.querySelector('#syncStatus')?.textContent || ''), null, { timeout: 20000 });
await hidePop(A.pg);
await A.pg.evaluate(() => { const el = document.querySelector('#syncDiag'); el?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -12); });
await A.pg.waitForTimeout(300);
await A.pg.screenshot({ path: SHOTS + '62-sync-diagnostics.png' });
assert(/workouts/.test(await A.pg.textContent('#syncDiagList')), 'diagnostics shows record counts');

// ---- Android: connect, should FIND the gist, show Lower A, yogurt, shot
const B = await phone(andBrowser, 'android', AND_UA, handler);
await walkTabs(B.pg, 'fresh Android');
await connect(B.pg);
assert(gh.creates === 1, 'Android found the existing gist — did not create a second file');
await B.pg.click('.tabbar [data-tab=today]');
const bTitle = await B.pg.textContent('#todayTitle');
assert(/Today: Lower A/.test(bTitle || ''), 'Android Today: Lower A after sync — ' + bTitle);
assert(await B.pg.evaluate(() => window.__rep.state.sessions.some(s => s.workoutName === 'Upper A')), 'Android has the iPhone workout');
assert(await B.pg.evaluate(() => Object.values(window.__rep.state.daily).some(d => (d.foodLog || []).some(e => /yogurt/i.test(e.name)))), 'Android has the manual yogurt');
assert(await B.pg.evaluate(() => window.__rep.state.injections.length >= 1), 'Android has the tirzepatide shot');

// Edit on Android (quick add) → iPhone
await B.pg.click('.tabbar [data-tab=food]');
await B.pg.click('[data-act=foodQuick]');
await B.pg.fill('#qKcal', '200');
await B.pg.fill('#qP', '25');
await B.pg.fill('#qName', 'Shake');
await B.pg.click('[data-act=foodQuickLog]');
await B.pg.waitForTimeout(500);
await B.pg.click('.tabbar [data-tab=settings]');
await B.pg.click('[data-act=syncNow]');
await B.pg.waitForFunction(() => /Synced/.test(document.querySelector('#syncStatus')?.textContent || ''), null, { timeout: 15000 });
await A.pg.click('[data-act=syncNow]');
await A.pg.waitForFunction(() => Object.values(window.__rep.state.daily).some(d => (d.foodLog || []).some(e => e.name === 'Shake' && e.kcal === 200)), null, { timeout: 20000 });
log('ok - Android edit reached the iPhone');

// ---- Fresh third device finds the existing gist
const C = await phone(andBrowser, 'android', AND_UA, handler);
await connect(C.pg);
assert(gh.creates === 1, 'a third fresh phone finds the existing gist and does not create another');
assert(await C.pg.evaluate(() => window.__rep.state.sessions.some(s => s.workoutName === 'Upper A')), 'third phone received Upper A');

// ---- Pass 2/3: realistic-data tab walk, no console errors
await walkTabs(A.pg, 'iPhone with data');
await walkTabs(B.pg, 'Android with data');

const errs = [...A.errs, ...B.errs, ...C.errs].filter(e => e);
assert(errs.length === 0, 'no page/console errors on either phone: ' + errs.join(' | '));

await A.c.close(); await B.c.close(); await C.c.close();
await iosLaunch.b.close(); await andBrowser.close();
console.log('V230 JOURNEY PASSED');
