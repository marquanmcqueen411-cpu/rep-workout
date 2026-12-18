// v2.10.0 e2e (built dist/): investor demo sandbox (labelled, exit, never touches real data or sync),
// exercise library (search, groups, records, info sheet), share image from a workout summary. Personal + tester.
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
  server = spawn('python3', ['-m', 'http.server', String(new URL(BASE).port || 4173), '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true }); server.unref();
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); try { if ((await fetch(BASE)).ok) break; } catch { } }
}
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = []; let gistCalls = 0;
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', colorScheme: 'dark', acceptDownloads: true });
  await ctx.route('**/api.github.com/**', r => { gistCalls++; r.fulfill({ status: 404, body: '{}' }); });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date('2026-12-07T09:00:00-08:00') }); await page.clock.resume();
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept().catch(() => {}));
  return { ctx, page };
}
async function library(page, ed) {
  await page.click('.tabbar [data-tab=progress]'); await page.click('.prog-seg [data-tab=library]'); await page.waitForSelector('#libList');
  assert(await page.locator('.tabbar [data-tab=progress].on').count(), `${ed}: Library lives under Progress (tab stays lit)`);
  const all = await page.locator('#libList li').count(); assert(all > 100, `${ed}: library lists ${all} exercises`);
  await page.fill('#libQ', 'curl'); await page.waitForTimeout(150);
  const vis = await page.$$eval('#libList li:not([hidden]) b', bs => bs.map(b => b.textContent));
  assert(vis.length > 0 && vis.length < all && vis.every(t => /curl/i.test(t)), `${ed}: search "curl" → ${vis.length} curls ${JSON.stringify(vis)}`);
  await page.fill('#libQ', 'zzzz'); await page.waitForTimeout(150); assert(await page.locator('#libEmpty').isVisible(), `${ed}: no-match message`);
  await page.fill('#libQ', '');
  await page.click('.lib-groups [data-m=legs]'); await page.waitForSelector('.lib-groups [data-m=legs].accent');
  const legs = await page.locator('#libList li').count(); assert(legs > 5 && legs < all, `${ed}: Legs filter → ${legs}`);
  await page.click('#libList li >> nth=0'); await page.waitForSelector('.panel >> text=Form cues'); await page.click('.panel [data-act=closeSheet]');
  assert(true, `${ed}: tapping a library row opens cues + demo`);
  await page.click('.lib-groups [data-m=""]');
}
// ---- personal: real data + sync token present → enter demo → nothing real changes, no gist calls → exit
{
  const { ctx, page } = await newPage();
  await page.goto(BASE); await page.waitForSelector('.hero'); await page.evaluate(seedSample); await page.reload(); await page.waitForSelector('.hero');
  await page.evaluate(() => { localStorage.setItem('rep-sync.token', 'ghp_fake_for_test'); localStorage.setItem('rep-sync.meta', JSON.stringify({ gistId: 'g1', lastSync: 1 })); });
  await page.waitForFunction(() => ['done', 'wait'].includes(localStorage.getItem('rep-workout.v1.msBaseline2131')), null, { timeout: 10000 }); await page.waitForTimeout(500); // v2.13.1: let the one-time milestone baseline finish before the snapshot
  const before = await page.evaluate(() => ({ s: localStorage.getItem('rep-workout.v1'), m: localStorage.getItem('rep-sync.meta'), t: localStorage.getItem('rep-sync.token') }));
  await library(page, 'personal');
  assert(await page.locator('#libRecords li').count() >= 3, 'personal: "Your records" shows best lifts');
  await page.screenshot({ path: SHOTS + '93-v2100-library.png' });
  await page.click('#libRecords li >> nth=0'); await page.waitForSelector('.panel >> text=History & PRs'); await page.click('.panel [data-act=closeSheet]');
  // share image from a summary
  await page.evaluate(() => { location.hash = '#progress'; });
  const sid = await page.evaluate(() => window.__rep.state.sessions.at(-1).id);
  await page.evaluate(id => document.body.insertAdjacentHTML('beforeend', `<button id="t-sum" data-act="summary" data-id="${id}">s</button>`), sid);
  await page.click('#t-sum'); await page.waitForSelector('.panel [data-act=summaryImage]');
  await page.screenshot({ path: SHOTS + '94-v2100-summary-share.png' });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.panel [data-act=summaryImage]')]);
  const p = await dl.path(); const { statSync, readFileSync, copyFileSync } = await import('node:fs');
  assert(dl.suggestedFilename().endsWith('.png') && statSync(p).size > 20000 && readFileSync(p).subarray(1, 4).toString() === 'PNG', `share image is a real PNG (${statSync(p).size} bytes)`);
  copyFileSync(p, SHOTS + '95-v2100-share-card.png');
  await page.click('.panel [data-act=closeSheet]');
  // enter demo from Settings › About
  await page.click('.tabbar [data-tab=settings]');
  gistCalls = 0;
  await Promise.all([page.waitForEvent('load'), page.click('#enterDemoBtn')]); await page.waitForSelector('#demoBar');
  await page.waitForTimeout(1500);
  const demo = await page.evaluate(() => ({ n: window.__rep.state.sessions.length, bw: window.__rep.state.bodyweight.length, inj: window.__rep.state.injections.length, real: localStorage.getItem('rep-workout.v1'), m: localStorage.getItem('rep-sync.meta'), t: localStorage.getItem('rep-sync.token'), dk: !!localStorage.getItem('rep-workout.v1.demo') }));
  assert(demo.n >= 25 && demo.bw >= 60 && demo.inj === 0 && demo.dk, `demo profile: ${demo.n} workouts, ${demo.bw} weigh-ins, no medication logs, own key`);
  assert(demo.real === before.s && demo.m === before.m && demo.t === before.t, 'demo: real data, sync meta and token untouched');
  for (const t of ['today', 'daily', 'progress', 'settings']) { await page.click(`.tabbar [data-tab=${t}]`); assert(await page.locator('#demoBar >> text=Exit demo').isVisible(), `demo: labelled with Exit on ${t}`); }
  await page.click('.tabbar [data-tab=progress]'); await page.screenshot({ path: SHOTS + '96-v2100-demo-progress.png' });
  await page.click('.tabbar [data-tab=today]'); await page.screenshot({ path: SHOTS + '97-v2100-demo-today.png' });
  await page.evaluate(() => window.__rep.state.sessions.push({ id: 'x', date: '2026-12-07', status: 'done', exercises: [] })); await page.evaluate(() => window.__rep.save());
  await page.waitForTimeout(2500);
  assert(gistCalls === 0, 'demo: zero GitHub/gist calls while in demo');
  await Promise.all([page.waitForEvent('load'), page.click('#demoBar [data-act=exitDemo]')]); await page.waitForSelector('.hero');
  const after = await page.evaluate(() => ({ s: localStorage.getItem('rep-workout.v1'), f: localStorage.getItem('forge.demo'), dk: localStorage.getItem('rep-workout.v1.demo'), bar: !!document.getElementById('demoBar') }));
  assert(!after.f && !after.dk && !after.bar, 'exit demo: flag + sandbox removed, banner gone');
  assert(JSON.parse(after.s).sessions.length === JSON.parse(before.s).sessions.length, 'exit demo: real workouts back, unchanged');
  await ctx.close();
}
// ---- tester: library + demo with no medication words
{
  const { ctx, page } = await newPage();
  await page.goto(BASE + 'tester/'); await page.waitForSelector('#planBuilder.show', { timeout: 15000 }); await page.click('#pbSkip');
  await page.waitForSelector('#onboard.show'); await page.click('[data-act=onboardSample]'); await page.waitForSelector('#todayTitle'); await page.waitForTimeout(2300);
  await library(page, 'tester');
  await page.click('.tabbar [data-tab=settings]');
  await Promise.all([page.waitForEvent('load'), page.click('#enterDemoBtn')]); await page.waitForSelector('#demoBar'); await page.waitForTimeout(1200);
  assert(!(await page.locator('#planBuilder.show, #onboard.show').count()), 'tester demo opens straight to the app (no setup screens)');
  const txt = await page.evaluate(() => document.body.innerText + (localStorage.getItem('rep-workout.tester.v1.demo') || ''));
  assert(!/tirzepatide|medication|prescriber|Brooke|Marquan/i.test(txt), 'tester demo: no medication or personal words');
  await Promise.all([page.waitForEvent('load'), page.click('#demoBar [data-act=exitDemo]')]); await page.waitForSelector('.hero');
  assert(!(await page.locator('#demoBar').count()), 'tester: exit demo');
  await ctx.close();
}
assert(errors.length === 0, 'no page errors ' + errors.join(' | '));
await browser.close();
if (server) try { process.kill(-server.pid); } catch { }
console.log('\nE2E v2.10.0 PASSED');
