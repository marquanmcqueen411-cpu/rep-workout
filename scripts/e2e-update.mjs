// v2.3.3: a cached old client upgrades without a manual double-close, and a
// running 2.3.3 client picks up a newer version.json on its own.
// Usage: node scripts/e2e-update.mjs
// Serves a writable copy of dist/ on a temp port (does not use :5173).
import { chromium, webkit, devices } from 'playwright-core';
import http from 'node:http';
import { createReadStream, existsSync, statSync, cpSync, rmSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const DIST = join(ROOT, 'dist');
const LEGACY = join(ROOT, 'scripts/fixtures/legacy-sw');
const SHOTS = join(ROOT, 'screenshots') + '/';
mkdirSync(SHOTS, { recursive: true });

const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

function startServer(initialRoot) {
  let root = initialRoot;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    let p = decodeURIComponent(u.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = join(root, p);
    if (!normalize(file).startsWith(normalize(root))) { res.writeHead(403); return res.end(); }
    if (!existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/`,
        setRoot(d) { root = d; },
        close() { return new Promise(r => server.close(r)); }
      });
    });
    server.on('error', reject);
  });
}

function copyDist() {
  if (!existsSync(join(DIST, 'sw.js'))) throw new Error('dist/ is missing — run npm run build first');
  const dir = mkdtempSync(join(tmpdir(), 'forge-upd-'));
  cpSync(DIST, dir, { recursive: true });
  return dir;
}

function bump(dir, from, to) {
  const app = join(dir, 'src/app.js');
  const nextApp = readFileSync(app, 'utf8').replaceAll(`APP_VERSION = '${from}'`, `APP_VERSION = '${to}'`);
  if (nextApp === readFileSync(app, 'utf8')) throw new Error('failed to bump APP_VERSION in ' + app);
  writeFileSync(app, nextApp);
  writeFileSync(join(dir, 'version.json'), JSON.stringify({ version: to }) + '\n');
  const sw = join(dir, 'sw.js');
  const nextSw = readFileSync(sw, 'utf8').replaceAll(`rep-v${from}`, `rep-v${to}`);
  if (nextSw === readFileSync(sw, 'utf8')) throw new Error('failed to bump sw VERSION');
  writeFileSync(sw, nextSw);
}

async function waitControlled(page, { reloadOnce = false } = {}) {
  // WebKit sometimes installs the worker a beat late on first visit: wait, then reload (up to 3 times) until it controls the page.
  await page.waitForFunction(async () => {
    if (navigator.serviceWorker.controller) return true;
    const r = await navigator.serviceWorker.getRegistration();
    return !!(r && r.active);
  }, { timeout: 20000 });
  for (let i = 0; i < 3; i++) {
    if (!reloadOnce && i === 0 && (await page.evaluate(() => !!navigator.serviceWorker.controller))) return;
    if (i > 0 && (await page.evaluate(() => !!navigator.serviceWorker.controller))) return;
    await page.reload({ waitUntil: 'domcontentloaded' });
    try { await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 12000 }); return; } catch { /* retry */ }
  }
  throw new Error('page never became service-worker controlled');
}

async function launch(kind) {
  if (kind === 'webkit') {
    if (!existsSync(webkit.executablePath())) throw new Error('WebKit is not installed (npx playwright-core install webkit)');
    const b = await webkit.launch();
    const ctx = await b.newContext({ ...devices['iPhone 15'], timezoneId: 'America/Los_Angeles' });
    return { b, ctx };
  }
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles' });
  return { b, ctx };
}

async function runLegacyUpgrade(kind, srv, dest) {
  rmSync(dest, { recursive: true, force: true });
  cpSync(DIST, dest, { recursive: true });
  const { b, ctx } = await launch(kind);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  srv.setRoot(LEGACY);
  await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#appVer');
  assert(await page.textContent('#appVer') === 'Forge v2.3.2', `${kind} legacy starts on v2.3.2`);
  await waitControlled(page, { reloadOnce: true });
  await page.evaluate(() => localStorage.setItem('rep-e2e-marker', 'keep-me'));
  // Swap the server to the new app. The old cache-first SW is still in control until update().
  srv.setRoot(dest);
  await page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    if (!r) throw new Error('no SW registration');
    await r.update();
  });
  // New app shows #appVer only on Settings — wait for the module hook after the SW reloads the page.
  try {
    await page.waitForFunction(() => window.__rep && window.__rep.APP_VERSION === '2.17.1', { timeout: 25000 });
  } catch (err) {
    const debug = await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      return {
        href: location.href,
        title: document.title,
        ver: window.__rep && window.__rep.APP_VERSION,
        marker: localStorage.getItem('rep-e2e-marker'),
        controlling: navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL,
        waiting: !!(r && r.waiting),
        installing: !!(r && r.installing),
        active: r && r.active && r.active.scriptURL,
        caches: await caches.keys()
      };
    }).catch(e => ({ evalError: String(e) }));
    throw new Error(`${kind} did not reach v2.17.1 after reg.update(): ${JSON.stringify(debug)}\n${err}`);
  }
  const marker = await page.evaluate(() => localStorage.getItem('rep-e2e-marker'));
  assert(marker === 'keep-me', `${kind} legacy upgrade kept localStorage without a manual close`);
  assert(await page.evaluate(() => window.__rep.APP_VERSION) === '2.17.1', `${kind} landed on v2.17.1 after reg.update() only`);
  if (errs.length) log('warnings', kind, 'legacy', errs.join(' | '));
  await b.close();
}

async function runInAppUpdate(kind, srv, dest, { shots = false } = {}) {
  rmSync(dest, { recursive: true, force: true });
  cpSync(DIST, dest, { recursive: true });
  srv.setRoot(dest);
  const { b, ctx } = await launch(kind);
  const page = await ctx.newPage();
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.hero, .tabbar');
  await waitControlled(page);
  await page.click('.tabbar [data-tab=settings]');
  await page.waitForSelector('#appVer');
  assert(/v2\.17\.1/.test(await page.textContent('#appVer')), `${kind} running v2.17.1`);

  if (shots && kind === 'chromium') {
    await page.click('#checkUpdatesBtn');
    await page.waitForFunction(() => /You.?re on the latest, v2\.17\.1/.test(document.querySelector('#updateStatus')?.textContent || '') || /You.?re on the latest, v2\.17\.1/.test(document.querySelector('#toast')?.textContent || ''), { timeout: 15000 });
    // Dismiss toast if it covers the status line
    await page.waitForTimeout(2000);
    await page.evaluate(() => document.getElementById('toast')?.classList.remove('show'));
    await page.screenshot({ path: SHOTS + '75-update-check.png' });
    log('ok - wrote screenshots/75-update-check.png');
    await page.click('.tabbar [data-tab=today]');
    await page.waitForSelector('.hero');
    await page.evaluate(() => window.__rep.showUpdateBar('2.17.1'));
    await page.waitForSelector('#updateBarBtn');
    await page.screenshot({ path: SHOTS + '74-update-bar.png' });
    log('ok - wrote screenshots/74-update-bar.png');
    await page.evaluate(() => { const b = document.getElementById('updateBar'); if (b) { b.hidden = true; b.innerHTML = ''; } document.documentElement.classList.remove('has-update-bar'); });
  }

  // Mid-workout: bar should show, auto-apply must wait.
  await page.evaluate(() => {
    const R = window.__rep;
    const now = new Date();
    const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, '0'), d = String(now.getDate()).padStart(2, '0');
    R.state.active = {
      id: 'e2e-active', workoutId: 'U1', workoutName: 'Upper A',
      start: now.toISOString(), date: `${y}-${m}-${d}`,
      week: 1, cycle: 1, deload: false, badDay: false, paused: false, dizzy: false,
      precheck: { ate: true, water: true, ok: true },
      exercises: [{ exId: 'bench_press', reps: [6, 8], suggestion: { sets: 1, weights: [135], targets: [8] },
        sets: [{ weight: 135, reps: 8, done: true, rir: 2 }] }]
    };
    R.save(); R.render();
  });
  assert(await page.evaluate(() => window.__rep.state.active && window.__rep.state.active.id === 'e2e-active'), `${kind} in-progress workout planted`);

  bump(dest, '2.17.1', '2.17.2');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForSelector('#updateBarBtn', { timeout: 15000 });
  const barText = await page.textContent('#updateBarBtn');
  assert(/Update available/.test(barText), `${kind} shows update bar while a workout is in progress: ${barText}`);
  const verBefore = await page.evaluate(() => window.__rep.APP_VERSION);
  await page.waitForTimeout(3200);
  const verStill = await page.evaluate(() => window.__rep.APP_VERSION);
  assert(verBefore === '2.17.1' && verStill === '2.17.1', `${kind} did not auto-apply mid-workout`);
  await page.click('#updateBarBtn');
  await page.waitForFunction(() => window.__rep && window.__rep.APP_VERSION === '2.17.2', { timeout: 25000 });
  const kept = await page.evaluate(() => window.__rep.state.active && window.__rep.state.active.id === 'e2e-active' && window.__rep.state.active.exercises[0].sets[0].done);
  assert(kept, `${kind} in-progress workout survived the update reload`);
  assert(await page.evaluate(() => window.__rep.APP_VERSION) === '2.17.2', `${kind} landed on v2.17.2 after tap`);

  await b.close();
}

async function runAutoApply(kind, srv, dest) {
  rmSync(dest, { recursive: true, force: true });
  cpSync(DIST, dest, { recursive: true });
  srv.setRoot(dest);
  const { b, ctx } = await launch(kind);
  const page = await ctx.newPage();
  await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.hero, #appVer');
  await waitControlled(page);
  await page.evaluate(() => document.getElementById('sheet').classList.add('open'));
  bump(dest, '2.17.1', '2.17.2');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForSelector('#updateBarBtn');
  await page.waitForTimeout(3200);
  assert(await page.evaluate(() => document.querySelector('#sheet.open') && window.__rep.APP_VERSION === '2.17.1'), `${kind} waits while a sheet is open`);
  await page.evaluate(() => {
    document.getElementById('sheet').classList.remove('open');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => window.__rep && window.__rep.APP_VERSION === '2.17.2', { timeout: 25000 });
  assert(true, `${kind} auto-applied a newer version.json without closing the app`);
  await b.close();
}

const kinds = ['chromium'];
if (existsSync(webkit.executablePath())) kinds.push('webkit');
else log('skip - WebKit not installed (npx playwright-core install webkit)');

const dest = copyDist();
const srv = await startServer(dest);
let failed = 0;
try {
  for (const kind of kinds) {
    log(`--- ${kind} ---`);
    await runLegacyUpgrade(kind, srv, dest);
    await runInAppUpdate(kind, srv, dest, { shots: kind === 'chromium' });
    await runAutoApply(kind, srv, dest);
  }
} catch (e) {
  failed = 1;
  console.error(e);
} finally {
  await srv.close();
  rmSync(dest, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log('E2E UPDATE PASSED');
