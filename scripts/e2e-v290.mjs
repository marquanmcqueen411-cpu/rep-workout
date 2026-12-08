// v2.9.0 declutter e2e (built personal + tester editions from dist/):
//  Today = workout first (Start above the fold), one daily row, slim due rows only when due, class link,
//  compact week strip; Settings in five collapsible groups (closed by default, remembered); Progress has no duplicates.
// Usage: node scripts/e2e-v290.mjs [baseUrl]   (default http://localhost:4173/ → serves dist/)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { seedSample } from './sample-data.mjs';

const BASE = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SHOTS = process.env.SHOTS || fileURLToPath(new URL('../screenshots/', import.meta.url)); mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };
let server = null;
try { await fetch(BASE); } catch {
  const port = Number(new URL(BASE).port || 4173);
  server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true }); server.unref();
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); try { if ((await fetch(BASE)).ok) break; } catch { } }
}
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
async function newPage(when) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', colorScheme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('forge.settingsView', 'collapsed'); } catch { } }); // test the real (collapsed) Settings
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(when) }); await page.clock.resume();
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept().catch(() => {}));
  return { ctx, page };
}
const order = page => page.evaluate(() => [...document.querySelectorAll('#view > section, #view > div.banner, #view > button')].map(e => (e.id ? '#' + e.id + ' ' : '') + e.className.replace(/\s+/g, '.')));

async function todayChecks(page, ed) {
  await page.click('.tabbar [data-tab=today]'); await page.waitForSelector('#todayTitle');
  const o = (await order(page)).filter(x => !/deload/.test(x)); // a deload banner / decision prompt may sit above it
  assert(/workout-card|guard-card|done-card/.test(o[0]) || o[0] === 'card', `${ed}: the workout card comes first on Today (${o.slice(0, 3).join(', ')})`);
  const start = await page.locator('[data-act=precheck]').boundingBox();
  const vh = await page.evaluate(() => innerHeight - document.querySelector('.tabbar').getBoundingClientRect().height);
  assert(start && start.y + start.height < vh, `${ed}: big Start button is above the fold without scrolling (${start && Math.round(start.y)} < ${vh})`);
  assert((await page.locator('#dayRow').count()) === 1 && (await page.locator('#dayRow .dr').count()) === 4, `${ed}: one compact daily row with 4 rings (protein, kcal, steps, water)`);
  assert(!(await page.locator('text=Daily snapshot').count()), `${ed}: old Daily snapshot card is gone`);
  assert(!(await page.locator('.plan-note').count()) || (await page.locator('.workout-card .plan-note').count()) === (await page.locator('.plan-note').count()), `${ed}: plan hint lives inside the workout card`);
  assert(await page.locator('.weekcard .weekstrip').count() && await page.locator('.weekcard [data-act=cls]').count(), `${ed}: compact week strip with the class link`);
  const fs = await page.evaluate(() => ({ pre: document.querySelector('.workout-card [data-act=precheck]').compareDocumentPosition(document.querySelector('.workout-card .exlist')) & 4 }));
  assert(fs.pre, `${ed}: Start sits above the exercise list`);
  // ring taps
  await page.click('#dayRow .dr[data-tab=daily] >> nth=0'); await page.waitForFunction(() => location.hash === '#daily');
  await page.click('.tabbar [data-tab=today]'); await page.click('#dayRow .snap-food'); await page.waitForFunction(() => location.hash === '#food');
  await page.click('.tabbar [data-tab=today]'); await page.click('#dayRow .scan-today'); await page.waitForSelector('#scanMsg'); await page.click('.panel [data-act=closeSheet]');
  assert(true, `${ed}: daily row → Daily, kcal → Food, Scan food opens the scanner`);
  // class link toggles
  await page.click('.weekcard [data-act=cls]'); await page.waitForSelector('.cls-row >> text=Undo');
  assert(await page.evaluate(() => !!Object.values(window.__rep.state.daily).find(d => d.cls)), `${ed}: class link logs a class`);
  await page.click('.cls-row [data-act=cls]'); await page.waitForSelector('.cls-link');
}
async function settingsChecks(page, ed) {
  await page.click('.tabbar [data-tab=settings]'); await page.waitForSelector('details.sgroup');
  const g = await page.evaluate(() => [...document.querySelectorAll('details.sgroup')].map(d => [d.dataset.sec, d.open]));
  assert(JSON.stringify(g.map(x => x[0])) === JSON.stringify(['profile', 'plan', 'sync', 'backup', 'about']) && g.every(x => !x[1]), `${ed}: Settings shows 5 closed groups ${JSON.stringify(g)}`);
  const vis = await page.locator('[data-act=resetAll]').isVisible();
  assert(!vis, `${ed}: Erase all data is tucked inside Backup & data`);
  await page.click('details.sgroup[data-sec=backup] summary');
  assert(await page.locator('[data-act=backupShare]').isVisible() && await page.locator('[data-act=resetAll]').isVisible(), `${ed}: Backup & data opens with backup + erase`);
  await page.click('details.sgroup[data-sec=plan] summary');
  const before = await page.evaluate(() => window.__rep.state.settings.sound);
  await page.locator('label.toggle:has([data-change=sound])').click(); // re-renders
  await page.waitForFunction(b => window.__rep.state.settings.sound !== b, before);
  await page.locator('label.toggle:has([data-change=sound])').click();
  assert(await page.evaluate(() => document.querySelector('details.sgroup[data-sec=plan]').open && document.querySelector('details.sgroup[data-sec=backup]').open), `${ed}: open groups stay open after a setting re-renders the page`);
  await page.click('.tabbar [data-tab=today]'); await page.click('.tabbar [data-tab=settings]');
  assert(await page.evaluate(() => document.querySelector('details.sgroup[data-sec=plan]').open), `${ed}: open groups remembered when coming back to Settings`);
  await page.click('details.sgroup[data-sec=about] summary');
  assert(await page.locator('#checkUpdatesBtn').isVisible() && await page.locator('#appVer').isVisible(), `${ed}: About has Check for updates; version chip stays in the header`);
}

// ---- personal: Monday Dec 7 (weigh-in + check-in due), Saturday Dec 5 (shot due), Friday Dec 4 (nothing due)
{
  const { ctx, page } = await newPage('2026-12-07T09:00:00-08:00');
  await page.goto(BASE); await page.waitForSelector('.hero'); await page.evaluate(seedSample); await page.reload(); await page.waitForSelector('.hero');
  assert(await page.locator('.weigh.duerow #wiVal').count() && await page.locator('.checkin.duerow [data-act=checkIn]').count(), 'personal Mon: slim weigh-in + check-in rows');
  const injMon = await page.evaluate(() => window.__rep.injectionStatus().status);
  assert((await page.locator('.inj').count() > 0) === (injMon === 'overdue'), `personal Mon: tirzepatide row only if overdue (status ${injMon})`);
  await page.screenshot({ path: SHOTS + '90-v290-today.png' });
  await todayChecks(page, 'personal');
  await page.fill('#wiVal', '251.6'); await page.click('[data-act=weighIn]');
  await page.waitForFunction(() => !document.querySelector('.weigh.duerow'));
  assert(true, 'personal: weigh-in row disappears once logged');
  await page.click('.checkin [data-act=checkIn]'); await page.waitForSelector('.panel'); await page.click('.panel [data-act=closeSheet]');
  // Progress: no duplicate protein chart, a single Renpho import button
  await page.click('.tabbar [data-tab=progress]'); await page.waitForSelector('.streak');
  assert(!(await page.locator('#view h3 >> text=Protein · last 7 days').count()), 'Progress: protein 7-day chart lives on Daily only');
  assert((await page.locator('#view [data-act=renphoPick]').count()) === 1, 'Progress: one Renpho import button');
  await page.click('.tabbar [data-tab=daily]'); await page.waitForSelector('#view h3 >> text=Protein · last 7 days');
  await settingsChecks(page, 'personal');
  await page.screenshot({ path: SHOTS + '91-v290-settings.png' });
  // Saturday: shot due → slim row on Today, Log works
  await page.clock.setSystemTime(new Date('2026-12-05T09:00:00-08:00'));
  await page.evaluate(() => { window.__rep.state.injections = []; window.__rep.render(); }); await page.click('.tabbar [data-tab=today]');
  assert(await page.locator('.inj.duerow >> text=Due now').count(), 'personal Sat: slim tirzepatide row "Due now"');
  await page.click('.inj.duerow [data-act=logInj] >> nth=0');
  await page.waitForFunction(() => !document.querySelector('.inj.duerow'));
  assert((await page.evaluate(() => window.__rep.state.injections.length)) === 1, 'personal Sat: Log hides the row and records the shot');
  await page.clock.setSystemTime(new Date('2026-12-04T09:00:00-08:00')); await page.evaluate(() => { window.__rep.state.injections = []; window.__rep.render(); });
  assert(!(await page.locator('.duerow').count()), 'personal Fri: no due rows at all (no weigh-in, check-in or shot)');
  await ctx.close();
}
// ---- tester: same layout, no tirzepatide anywhere
{
  const { ctx, page } = await newPage('2026-12-07T09:00:00-08:00');
  await page.goto(BASE + 'tester/'); await page.waitForSelector('#planBuilder.show', { timeout: 15000 }); await page.click('#pbSkip');
  await page.waitForSelector('#onboard.show'); await page.click('[data-act=onboardSample]'); await page.waitForSelector('#todayTitle'); await page.waitForTimeout(2300);
  assert(!(await page.locator('.inj').count()), 'tester: no tirzepatide row');
  await todayChecks(page, 'tester');
  await settingsChecks(page, 'tester');
  assert(await page.locator('#testerTools').isVisible(), 'tester: Tester tools stay at the top of Settings');
  const txt = await page.evaluate(() => document.body.innerText);
  assert(!/tirzepatide|medication|prescriber|Brooke|Marquan/i.test(txt), 'tester: no medication or personal words');
  await page.screenshot({ path: SHOTS + '92-v290-tester-settings.png' });
  await ctx.close();
}
assert(errors.length === 0, 'no page errors ' + errors.join(' | '));
await browser.close();
if (server) try { process.kill(-server.pid); } catch { }
console.log('\nE2E v2.9.0 PASSED');
