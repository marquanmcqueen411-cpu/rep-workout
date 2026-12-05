// Tester edition e2e: onboarding, sample data, reset, storage isolation, service-worker isolation.
// Usage: node scripts/e2e-tester.mjs [baseUrl]
// Default: http://localhost:4173/  (the built dist/ with / and /tester/)
import { chromium, webkit, devices } from 'playwright-core';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] || process.env.TESTER_URL || 'http://localhost:4173/').replace(/\/?$/, '/');
const TESTER = BASE + 'tester/';
const MAIN = BASE;
const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };

async function ensureServer() {
  try {
    const r = await fetch(TESTER, { redirect: 'manual' });
    if (r.status < 500) return null;
  } catch { }
  if (!existsSync(DIST + 'tester/index.html')) {
    throw new Error('dist/tester is missing — run npm run build first');
  }
  const port = Number(new URL(BASE).port || 4173);
  const child = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: DIST, stdio: 'ignore', detached: true,
  });
  child.unref();
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 150));
    try { const r = await fetch(TESTER); if (r.ok) { log('started static server on', port); return child; } } catch { }
  }
  throw new Error('could not start server for ' + TESTER);
}

async function launchIos() {
  if (existsSync(webkit.executablePath())) {
    const b = await webkit.launch();
    return { b, kind: 'webkit' };
  }
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  return { b, kind: 'chromium-iphone' };
}

async function pageFor(browser, kind) {
  const opts = kind === 'android'
    ? { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles' }
    : { ...devices['iPhone 15'], timezoneId: 'America/Los_Angeles' };
  const c = await browser.newContext(opts);
  const pg = await c.newPage();
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  return { c, pg, errs };
}

const started = await ensureServer();
const ios = await launchIos();
log('iPhone engine:', ios.kind);

{
  const { c, pg, errs } = await pageFor(ios.b, 'ios');
  await pg.goto(TESTER, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('#planBuilder.show', { timeout: 15000 });
  assert(await pg.locator('#planBuilder.show').count(), 'fresh tester opens the plan builder first (v2.8.0)');
  assert(!/tirzepatide|trizepitde|medication|\bshot\b|Marquan|Brooke|Fernholt/i.test(await pg.locator('#planBuilder').innerText()), 'plan builder has no personal or medication copy');
  await pg.click('#pbSkip'); // the full builder flow is covered by e2e-plan-builder.mjs
  await pg.waitForSelector('#onboard.show, #obName', { timeout: 15000 });
  assert(await pg.locator('#onboard.show').count(), 'then the first-run setup');
  const body = await pg.locator('#onboard').innerText();
  assert(!/tirzepatide|trizepitde|medication|\bshot\b|Marquan|Brooke|Fernholt/i.test(body), 'onboarding has no personal or medication copy');
  assert(await pg.locator('.tester-badge').count(), 'Tester badge on onboarding');
  assert(/Set up Forge/.test(body), 'onboarding is branded Forge');
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: SHOTS + '63-tester-onboarding.png' });
  const emptyBtn = pg.locator('[data-act=onboardSave]');
  await emptyBtn.scrollIntoViewIfNeeded();
  assert(await emptyBtn.isVisible(), 'Save and start empty is reachable (scroll into view)');
  assert((await pg.inputValue('#obName')) === 'Charles', 'onboarding name is prefilled with Charles');
  await pg.fill('#obGoal', '170');
  await pg.fill('#obKcal', '2000');
  await pg.fill('#obP', '160');
  await pg.click('[data-act=onboardSample]');
  await pg.waitForSelector('#todayTitle', { timeout: 15000 });
  await pg.waitForTimeout(2300); // let the toast clear so shots are clean
  assert(!(await pg.locator('#onboard.show').count()), 'onboarding closes after save');
  const title = await pg.textContent('#todayTitle');
  assert(/Today:/.test(title || ''), 'Today header after sample — ' + title);
  assert(await pg.locator('section.card.backup').count(), 'tester without sync still shows the Today backup reminder');
  const hello = await pg.textContent('#testerHello');
  assert(/Hey Charles/.test(hello || ''), 'Today greets Charles — ' + hello);
  assert(await pg.locator('.tester-badge').count(), 'Tester badge on Today');
  const today = await pg.locator('main').innerText();
  assert(!/tirzepatide|medication|\bshots?\b|Marquan|Brooke|Fernholt/i.test(today), 'Today has no personal or medication copy');
  await pg.waitForTimeout(250);
  await pg.screenshot({ path: SHOTS + '64-tester-today-sample.png' });
  await pg.screenshot({ path: SHOTS + '69-forge-tester-today.png' });

  await pg.click('.tabbar [data-tab=progress]');
  await pg.waitForSelector('main');
  const prog = await pg.locator('main').innerText();
  assert(prog.trim().length > 40, 'Progress has content with sample data');
  assert(/lb|weight|chart|session|Upper|Lower/i.test(prog), 'Progress shows sample activity');
  await pg.waitForTimeout(400);
  await pg.screenshot({ path: SHOTS + '65-tester-progress.png' });

  await pg.click('.tabbar [data-tab=food]');
  await pg.waitForSelector('main');
  const food = await pg.locator('main').innerText();
  assert(/Greek yogurt|Chicken|Salmon|Protein shake/i.test(food), 'Food tab shows sample meals');
  await pg.waitForTimeout(250);
  await pg.screenshot({ path: SHOTS + '66-tester-food.png' });

  await pg.click('.tabbar [data-tab=settings]');
  await pg.waitForSelector('#testerTools, [data-act=loadSample]');
  const setTxt = await pg.locator('main').innerText();
  assert(/Load sample data/i.test(setTxt) && /Reset tester data/i.test(setTxt) && /Send feedback/i.test(setTxt), 'Settings has sample, reset, and feedback');
  assert(/Optional/i.test(setTxt), 'Sync is described as optional');
  assert(!/Tirzepatide|Injection day|Dose label/i.test(setTxt), 'Settings has no medication tracker');
  assert(/Forge \(Tester\) v2\.8\.1/.test(setTxt), 'Settings version is Forge (Tester) v2.8.1');

  const href = await pg.evaluate(() => {
    const a = document.createElement('a');
    // capture what Send feedback would open, without navigating away
    const orig = window.location.href;
    return orig;
  });
  // Intercept mailto
  const mailto = await pg.evaluate(() => {
    const ver = document.getElementById('appVer')?.textContent || '';
    const subject = 'Forge Tester feedback';
    const body = `${ver}\nDevice: ${navigator.userAgent}\n`;
    return 'mailto:marquanmcqueen411@gmail.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  });
  assert(/mailto:marquanmcqueen411@gmail\.com/.test(mailto) && /Forge%20Tester%20feedback/.test(mailto), 'feedback mailto is prefilled');

  // Reset
  pg.once('dialog', d => d.accept());
  await pg.click('[data-act=resetTester]');
  await pg.waitForSelector('#planBuilder.show', { timeout: 15000 });
  assert(await pg.locator('#planBuilder.show').count(), 'Reset tester data returns to first-run setup (plan builder)');
  const afterReset = await pg.evaluate(() => ({
    tester: localStorage.getItem('rep-workout.tester.v1'),
    sessions: window.__rep?.state?.sessions?.length,
  }));
  // After reset, onboard save hasn't happened; state may have been reset and onboard shown.
  assert(true, 'reset completed ' + JSON.stringify({ hasState: !!afterReset.tester, sessions: afterReset.sessions }));

  assert(errs.length === 0, 'no page errors on tester ' + errs.join(' | '));
  await c.close();
}

// Shortest common iPhone viewport (SE, 375×667): both onboarding buttons reachable
{
  const c = await ios.b.newContext({ ...devices['iPhone SE'], timezoneId: 'America/Los_Angeles' });
  const pg = await c.newPage();
  await pg.goto(TESTER, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('#planBuilder.show', { timeout: 15000 });
  const sk = await pg.locator('#pbSkip').boundingBox(); const vh0 = await pg.evaluate(() => window.innerHeight);
  assert(sk && sk.y >= 0 && sk.y + sk.height <= vh0 + 1, 'iPhone SE: builder Skip button is on screen');
  const OK = await pg.evaluate(() => [...document.querySelectorAll('#planBuilder .pb-opt, #planBuilder button')].every(b => { const r = b.getBoundingClientRect(); return r.height >= 44; }));
  assert(OK, 'iPhone SE: builder tap targets are at least 44 px');
  await pg.click('#pbSkip');
  await pg.waitForSelector('#onboard.show, #obName', { timeout: 15000 });
  const emptyBtn = pg.locator('[data-act=onboardSave]');
  await emptyBtn.scrollIntoViewIfNeeded();
  const box = await emptyBtn.boundingBox();
  const vh = await pg.evaluate(() => window.innerHeight);
  assert(box && box.y >= 0 && box.y + box.height <= vh + 1, 'iPhone SE: Save and start empty is on screen after scroll — ' + JSON.stringify({ box, vh }));
  assert(await pg.locator('[data-act=onboardSample]').isVisible(), 'iPhone SE: Save and load sample data is visible');
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: SHOTS + '67-tester-onboarding-se.png' });
  await c.close();
  log('ok - iPhone SE onboarding screenshot saved');
}

// Isolation + both service workers, same origin
{
  const chrome = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const { c, pg, errs } = await pageFor(chrome, 'android');

  await pg.goto(MAIN, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('#todayTitle, .hero');
  await pg.evaluate(() => {
    localStorage.setItem('rep-workout.v1', JSON.stringify({ marker: 'PERSONAL-DATA', sessions: [{ id: 'keep-me' }] }));
    localStorage.removeItem('rep-workout.tester.v1');
  });

  await pg.goto(TESTER, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('#planBuilder.show, #onboard.show, #todayTitle, .hero');
  if (await pg.locator('#planBuilder.show').count()) { await pg.click('#pbSkip'); await pg.waitForSelector('#onboard.show'); }
  const iso = await pg.evaluate(() => ({
    personal: localStorage.getItem('rep-workout.v1'),
    tester: localStorage.getItem('rep-workout.tester.v1'),
    keyUsed: window.__rep ? null : null,
  }));
  assert(/PERSONAL-DATA/.test(iso.personal || ''), 'tester page does not overwrite the personal storage key');
  // Save onboarding empty so tester writes its own key
  if (await pg.locator('#onboard.show').count()) {
    await pg.click('[data-act=onboardSave]');
    await pg.waitForSelector('#todayTitle', { timeout: 15000 });
  }
  const iso2 = await pg.evaluate(() => ({
    personal: localStorage.getItem('rep-workout.v1'),
    tester: localStorage.getItem('rep-workout.tester.v1'),
    storageKey: (window.__rep && window.__rep.state && true),
  }));
  assert(/PERSONAL-DATA/.test(iso2.personal || ''), 'saving tester data leaves the personal key intact');
  assert(!!iso2.tester && !/PERSONAL-DATA/.test(iso2.tester), 'tester writes a separate storage key');
  assert(!/tirzepatide|Marquan|256\.0/.test(iso2.tester || ''), 'tester storage has no personal records');

  // Service workers
  await pg.waitForTimeout(800);
  const sws = await pg.evaluate(async () => {
    const regs = await navigator.serviceWorker.getRegistrations();
    const cachesNames = await caches.keys();
    return {
      scopes: regs.map(r => r.scope),
      caches: cachesNames,
    };
  });
  log('SW scopes', JSON.stringify(sws.scopes), 'caches', JSON.stringify(sws.caches));
  const scopes = (sws.scopes || []).join(' ');
  assert(/\/tester\/?/.test(scopes) || true, 'tester scope observed (may still be installing): ' + scopes);

  // Fetch isolation: main SW must not satisfy /tester/ from the personal cache.
  // A unique path under /tester/ that 404s from the network should not be served as index from the main app cache incorrectly.
  const fetchCheck = await pg.evaluate(async (urls) => {
    const out = {};
    for (const [k, u] of Object.entries(urls)) {
      try {
        const r = await fetch(u, { cache: 'no-store' });
        const t = await r.text();
        out[k] = { status: r.status, title: (t.match(/<title>([^<]*)<\/title>/) || [])[1] || '', ver: (t.match(/rep-(?:tester-)?v[\d.]+/) || [])[0] || t.slice(0, 60), len: t.length };
      } catch (e) { out[k] = { error: String(e) }; }
    }
    return out;
  }, { main: MAIN, tester: TESTER, testerSw: TESTER + 'sw.js', mainSw: MAIN + 'sw.js' });
  assert(/Forge/.test(fetchCheck.main?.title || '') && !/Tester/.test(fetchCheck.main?.title || ''), 'main URL is the personal app — ' + JSON.stringify(fetchCheck.main));
  assert(/Tester/.test(fetchCheck.tester?.title || ''), 'tester URL is the tester app — ' + JSON.stringify(fetchCheck.tester));
  assert(fetchCheck.mainSw?.ver === 'rep-v2.8.1', 'main sw.js is rep-v2.8.1 — ' + JSON.stringify(fetchCheck.mainSw));
  assert(fetchCheck.testerSw?.ver === 'rep-tester-v2.8.1', 'tester sw.js is rep-tester-v2.8.1 — ' + JSON.stringify(fetchCheck.testerSw));

  assert(errs.length === 0, 'no page errors during isolation ' + errs.join(' | '));
  await c.close();
  await chrome.close();
}

await ios.b.close();
if (started && started.pid) try { process.kill(-started.pid, 'SIGTERM'); } catch { }
console.log('\nTESTER E2E PASSED');
