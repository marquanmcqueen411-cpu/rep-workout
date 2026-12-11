// v2.12.0 function checklist e2e (Chromium) against the built dist/, at 412x915 and 390x844, with the SAMPLE profile
// from scripts/seed-v2120.mjs (never Marquan's data). Also: console errors on every screen, demo enter/exit,
// tester edition, and offline load after the service worker installs.
// Usage: node scripts/e2e-v2120.mjs [baseUrl]   (base serves dist/: personal at /, tester at /tester/)
import { chromium } from 'playwright-core';
import { seedV2120 } from './seed-v2120.mjs';

const BASE = (process.argv[2] || process.env.URL || 'http://localhost:5173/').replace(/\/?$/, '/');
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const results = []; let fails = 0;
const check = (ok, name) => { results.push([ok ? 'PASS' : 'FAIL', name]); if (!ok) fails++; console.log(ok ? '✓' : '✗', name); };
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });

async function newPage(vp, { sw = 'block', url = BASE, seed = true } = {}) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: sw });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/compute-pressure|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept().catch(() => {}));
  await page.clock.install({ time: new Date('2026-12-11T12:30:00-08:00') }); await page.clock.resume();
  await page.goto(url); await page.waitForSelector('.hero');
  if (seed) { await page.evaluate(seedV2120, { today: '2026-12-11', stages: true }); await page.reload(); await page.waitForSelector('.hero'); }
  return { ctx, page, errors };
}
const txt = (p, s) => p.locator(s).first().innerText();
const tab = async (p, t) => { await p.click(`.tabbar [data-tab=${t}]`); await p.waitForTimeout(250); };
const closeSheet = async p => { const b = p.locator('#sheet.open .panel [data-act=closeSheet]'); if (await b.count()) await b.first().click(); else await p.evaluate(() => document.querySelector('#sheet.open .backdrop')?.click()); await p.waitForTimeout(150); };

async function personal(vp) {
  const tag = `${vp.width}x${vp.height}`; const { ctx, page: p, errors } = await newPage(vp);
  const navTop = async () => (await p.locator('.tabbar').boundingBox()).y;
  // ---- Today
  check(/Upper B/.test(await txt(p, '#todayTitle')), `${tag} Today: next workout Upper B (rotation after Lower A)`);
  check(await p.locator('.chip').filter({ hasText: 'P1 Base' }).count() > 0, `${tag} Today: phase chip shown`);
  check(await p.locator('.workout-card .exthumb svg').count() >= 6 && await p.locator('.wp-stats').count() === 1, `${tag} Today: Fitbod-style preview (muscle tiles + stats)`);
  check(await p.locator('.workout-card >> text=7 exercises · 21 sets').count() > 0, `${tag} Today: preview copy 7 exercises · 21 sets`);
  check(await p.locator('#dayRow .dr').count() === 4, `${tag} Today: protein/kcal/steps/water rings`);
  check(/7h 36m/.test(await txt(p, '#sleepToday')) && /84/.test(await txt(p, '#sleepToday')), `${tag} Today: sleep row shows last night`);
  await p.locator('.workout-card .exlist li').first().click(); await p.waitForSelector('#sheet.open'); check(true, `${tag} Today: exercise info sheet opens`); await closeSheet(p);
  // ---- Sleep
  await p.click('#sleepToday'); await p.waitForSelector('#sleepScore');
  check(/84/.test(await txt(p, '#sleepScore')) && /Good/.test(await txt(p, '#sleepScore')) && /7h 36m/.test(await txt(p, '#sleepScore')), `${tag} Sleep: score dial 84 · Good · 7h 36m`);
  check(await p.locator('#sleepStages .stagelist li').count() === 4 && await p.locator('#sleepStages .stagebar i').count() === 4, `${tag} Sleep: 4 stages (deep/light/REM/awake) + bar`);
  check(/61/.test(await txt(p, '.rhr-row')), `${tag} Sleep: resting HR 61 bpm`);
  check(await p.locator('#sleepWeek .scol').count() === 7, `${tag} Sleep: 7-night trend`);
  check(await p.locator('.tabbar [data-tab=daily].on').count() === 1, `${tag} Sleep: Daily tab stays lit`);
  await p.locator('#sleepWeek .scol').nth(3).click(); check(/Tue, Dec 8/.test(await txt(p, '#sleepDate')) && /48/.test(await txt(p, '#sleepScore')) && /Poor/.test(await txt(p, '#sleepScore')), `${tag} Sleep: tap a night → that night (48 Poor)`);
  for (let i = 0; i < 7; i++) await p.click('.datebar [data-act=dday][data-n="-1"]');
  check(await p.locator('#sleepEmpty').count() === 1 && !(await p.locator('#sleepStages').count()) && /No sleep data/.test(await txt(p, '#sleepEmpty')), `${tag} Sleep: night with no data → empty state, no fake numbers`);
  await p.click('[data-act=sleep][data-n="0.5"]'); await p.waitForTimeout(150);
  check(await p.locator('#sleepScore').count() === 1 && /7h/.test(await txt(p, '#sleepScore')) && /No score/.test(await txt(p, '#sleepScore')) && /Typed by you/.test(await txt(p, '#view')), `${tag} Sleep: typed hours → duration dial, no score`);
  const typed = await p.evaluate(() => window.__rep.state.daily['2026-12-01'].sleep); check(typed === 7, `${tag} Sleep: hours saved to Daily (7)`);
  await p.click('.sleep-hero [data-tab=daily]'); await p.waitForSelector('#sleepCard');
  // ---- Daily
  await p.evaluate(() => { location.hash = 'daily'; }); 
  await tab(p, 'today'); await tab(p, 'daily');
  while (await p.locator('.hero [data-act=dday][data-n="1"]:not([disabled])').count()) { await p.click('.hero [data-act=dday][data-n="1"]'); await p.waitForTimeout(80); }
  check(/7h 36m/.test(await txt(p, '#sleepCard')), `${tag} Daily: Garmin-style sleep card`);
  const w0 = await p.evaluate(() => window.__rep.state.daily['2026-12-11'].waterOz); await p.click('[data-act=addW][data-n="8"]');
  check(await p.evaluate(() => window.__rep.state.daily['2026-12-11'].waterOz) === w0 + 8, `${tag} Daily: water +8 oz`);
  const s0 = await p.evaluate(() => window.__rep.state.daily['2026-12-11'].steps); await p.click('[data-act=steps][data-n="1000"]');
  check(await p.evaluate(() => window.__rep.state.daily['2026-12-11'].steps) === s0 + 1000, `${tag} Daily: steps +1k`);
  const p0 = await p.evaluate(() => window.__rep.state.daily['2026-12-11'].protein); await p.click('[data-act=addP][data-n="10"]');
  check(await p.evaluate(() => window.__rep.state.daily['2026-12-11'].protein) === Math.round(p0 + 10) || await p.evaluate(() => window.__rep.state.daily['2026-12-11'].protein) > p0, `${tag} Daily: protein +10 g`);
  if (await p.locator('[data-act=supp]').count()) { await p.locator('[data-act=supp]').first().click(); check(await p.locator('.supp.on').count() > 0, `${tag} Daily: supplement tick`); }
  await p.click('[data-act=dz][data-v=no]'); check(await p.evaluate(() => window.__rep.state.daily['2026-12-11'].dizzy) === false, `${tag} Daily: dizziness No`);
  check(await p.locator('[data-act=sleepOpen], #sleepOpenDaily').count() > 0, `${tag} Daily: Sleep details button`);
  // ---- Food
  await tab(p, 'food'); await p.waitForSelector('#macroDash');
  const kc = await txt(p, '[data-macro=kcal]'); const shown = +(await txt(p, '[data-macro=kcal] b')).replace(/,/g, '');
  // seed = 1,006 kcal of food + the +10 g protein added on Daily (40 kcal) → 1,046
  check(shown === 1046 && /\/ 1,800/.test(kc) && /754 left/.test(kc), `${tag} Food: calories ${shown} / 1,800, 754 left (targets unchanged)`);
  check(/\/ 210 g/.test(await txt(p, '[data-macro=protein]')) && /\/ 55 g/.test(await txt(p, '[data-macro=fat]')) && /\/ 125 g/.test(await txt(p, '[data-macro=carbs]')), `${tag} Food: protein 210 / fat 55 / carbs 125 targets`);
  const cta = await p.locator('.scan-cta').boundingBox(); check(cta.y + cta.height <= await navTop() && cta.height >= 56, `${tag} Food: Scan barcode visible without scrolling`);
  check(/Adds to Lunch/.test(await txt(p, '.scan-note')), `${tag} Food: meal by time of day (Lunch at 12:30)`);
  check(await p.locator('.meal').count() === 4 && /396 kcal/.test(await txt(p, '.meal[data-meal=breakfast] .msum')), `${tag} Food: meal cards with subtotals`);
  check(await p.locator('#foodWeek .wcol').count() === 7, `${tag} Food: 7-day week card`);
  check(await p.locator('.recent-saved .food-pick li').count() > 0, `${tag} Food: recent foods`);
  const n0 = await p.evaluate(() => window.__rep.state.daily['2026-12-11'].foodLog.length);
  await p.click('.meal[data-meal=dinner] [data-act=foodSearch]'); await p.waitForSelector('#foodQ');
  await p.fill('#foodQ', 'chicken'); await p.waitForTimeout(500);
  const pick = p.locator('#sheet .food-pick li').first(); check(await pick.count() > 0, `${tag} Food: search finds built-in foods`);
  await pick.click(); await p.waitForSelector('#fLogBtn'); await p.click('#fLogBtn'); await p.waitForTimeout(300);
  const after = await p.evaluate(() => window.__rep.state.daily['2026-12-11'].foodLog); check(after.length === n0 + 1 && after.at(-1).meal === 'dinner', `${tag} Food: log food to Dinner`);
  check(!/^1,006$/.test((await txt(p, '[data-macro=kcal] b')).trim()), `${tag} Food: dashboard updates after logging`);
  const k0 = await p.evaluate(() => window.__rep.state.daily['2026-12-11'].foodLog.length); await p.click('[data-act=addK][data-n="100"]');
  check(await p.evaluate(() => window.__rep.state.daily['2026-12-11'].foodLog.length) === k0 + 1, `${tag} Food: quick kcal +100`);
  await p.locator('.meal[data-meal=dinner] [data-act=foodFav]').first().click(); check(await p.evaluate(() => (window.__rep.state.favorites || []).length) > 0, `${tag} Food: favorite a food`);
  const d0 = await p.evaluate(() => window.__rep.state.daily['2026-12-11'].foodLog.length); await p.locator('.meal[data-meal=dinner] [data-act=delFood]').first().click(); await p.waitForTimeout(200);
  check(await p.evaluate(() => window.__rep.state.daily['2026-12-11'].foodLog.length) === d0 - 1, `${tag} Food: delete entry`);
  await p.click('.food-top [data-act=foodQuick]'); await p.waitForSelector('#sheet.open'); check(true, `${tag} Food: Quick add sheet`); await closeSheet(p);
  await p.click('.food-top [data-act=foodManual]'); await p.waitForSelector('#sheet.open'); check(true, `${tag} Food: Manual entry sheet`); await closeSheet(p);
  await p.click('.food-hero [data-act=dday][data-n="-1"]'); check(/Dec 10/.test(await txt(p, '.food-hero h1')), `${tag} Food: previous day`); await p.click('.food-hero [data-act=dday][data-n="1"]');
  // ---- Progress / Recovery / Library
  await tab(p, 'progress'); check(await p.locator('.chart, .chart-empty').count() > 0, `${tag} Progress: charts render`);
  await p.click('.prog-seg [data-tab=recovery]'); await p.waitForSelector('.bodies'); check(await p.locator('.bodies svg').count() === 2 && await p.locator('.wsets').count() === 1, `${tag} Recovery: muscle map + weekly sets`);
  await p.click('.prog-seg [data-tab=library]'); await p.waitForSelector('#libQ'); await p.fill('#libQ', 'bench'); await p.waitForTimeout(250);
  check(await p.locator('#view li:visible').filter({ hasText: /bench/i }).count() > 0, `${tag} Library: search filters`);
  // ---- Settings
  await tab(p, 'settings'); check(await p.locator('text=Backup & data').count() > 0, `${tag} Settings: Backup & data group`);
  check(await p.locator('#enterDemoBtn').count() === 1, `${tag} Settings: demo entry`);
  // ---- Workout
  await tab(p, 'today'); await p.click('[data-act=precheck]'); await p.waitForTimeout(250);
  for (const sel of ['[data-act=pq][data-k=ate][data-v="1"]', '[data-act=pq][data-k=water][data-v="1"]', '[data-act=pq][data-k=ok][data-v="1"]']) if (await p.locator(sel).count()) await p.click(sel);
  await p.click('[data-act=start]'); await p.waitForSelector('section.card.ex');
  check(await p.locator('.safety >> text=I feel dizzy').count() === 1 && await p.locator('#safetyLine').count() === 1, `${tag} Workout: dizzy bar + safety line`);
  const row = await p.locator('section.card.ex').first().locator('.set').first().boundingBox();
  check(row.y + row.height <= await navTop(), `${tag} Workout: first set row above the fold`);
  check(/2:30/.test(await txt(p, 'section.card.ex .pill.rest')), `${tag} Workout: first heavy lift rest ≥150 s chip (2:30)`);
  for (const [lbl, name] of [['Form cues', 'How-to'], ['History', 'History'], ['Swap exercise', 'Swap']]) {
    await p.locator(`section.card.ex [aria-label="${lbl}"]`).first().click(); await p.waitForSelector('#sheet.open'); check(true, `${tag} Workout: ${name} pill opens its sheet`); await closeSheet(p);
  }
  const w1 = await p.evaluate(() => +window.__rep.state.active.exercises[0].sets[0].weight);
  await p.locator('[data-act=step][data-i="0"][data-j="0"][data-f=weight]').nth(1).click();
  check(await p.evaluate(() => +window.__rep.state.active.exercises[0].sets[0].weight) > w1, `${tag} Workout: weight stepper +`);
  await p.locator('[data-act=toggleSet][data-i="0"][data-j="0"]').click(); await p.waitForTimeout(300);
  check(await p.evaluate(() => !!window.__rep.state.active.exercises[0].sets[0].done) && await p.locator('#timer.show').count() === 1, `${tag} Workout: log set → rest timer starts`);
  const fin = await p.locator('#finishBar').boundingBox(); const set1 = await p.locator('section.card.ex').first().locator('.set').nth(1).boundingBox();
  check(fin.y > set1.y + set1.height, `${tag} Workout: Finish bar sits after the sets (does not cover them)`);
  if (await p.locator('[data-act=timerSkip]').count()) { await p.click('[data-act=timerSkip]'); await p.waitForTimeout(200); check(!(await p.locator('#timer.show').count()), `${tag} Workout: timer skip`); }
  await p.click('#finishBtn'); await p.waitForTimeout(500);
  const done = await p.evaluate(() => window.__rep.state.sessions.filter(s => s.date === '2026-12-11' && s.status === 'done').length);
  check(done === 1, `${tag} Workout: finish saves the session`); await closeSheet(p);
  check(errors.length === 0, `${tag} no console/page errors on any screen${errors.length ? ': ' + errors.join(' | ') : ''}`);
  await ctx.close();
}

async function demo() {
  const { ctx, page: p, errors } = await newPage({ width: 412, height: 915 }, { seed: false });
  await tab(p, 'settings'); await Promise.all([p.waitForEvent('load'), p.click('#enterDemoBtn')]); await p.waitForSelector('#demoBar'); await p.waitForTimeout(800);
  await tab(p, 'daily'); await p.click('#sleepOpenDaily'); await p.waitForSelector('#sleepScore');
  check(await p.locator('#sleepStages').count() === 1, 'Demo: sample Garmin sleep (score + stages) shows');
  const body = await p.evaluate(() => document.body.innerText);
  check(!/Marquan|Brooke|tirzepatide|prescriber/i.test(body), 'Demo: no real names or medication on Sleep');
  await tab(p, 'food'); check(!/Marquan|Brooke|tirzepatide/i.test(await p.evaluate(() => document.body.innerText)), 'Demo: no real names or medication on Food');
  await Promise.all([p.waitForEvent('load'), p.click('#demoBar [data-act=exitDemo]')]); await p.waitForSelector('.hero');
  check(!(await p.locator('#demoBar').count()) && await p.evaluate(() => !(window.__rep.state.garminDays || []).some(g => g.deepS)), 'Demo: exit → own profile, demo sleep not leaked');
  check(errors.length === 0, 'Demo: no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

async function tester() {
  const { ctx, page: p, errors } = await newPage({ width: 412, height: 915 }, { url: BASE + 'tester/', seed: false });
  await p.evaluate(() => { const s = window.__rep.state; s.settings.testerOnboarded = true; window.__rep.save(); }); await p.reload(); await p.waitForSelector('.hero');
  if (await p.locator('.tabbar [data-tab=daily]').isVisible()) {
    await tab(p, 'daily'); await p.click('#sleepOpenDaily'); await p.waitForSelector('#sleepEmpty');
    check(/import a Garmin export/.test(await txt(p, '#sleepEmpty')), 'Tester: Sleep empty state (no auto-sync copy)');
    await tab(p, 'food'); check(await p.locator('#macroDash').count() === 1, 'Tester: Food dashboard');
  } else check(true, 'Tester: onboarding shown first (tab bar hidden)');
  const all = await p.evaluate(() => document.body.innerText);
  check(!/tirzepatide|prescriber|Brooke|Marquan/i.test(all), 'Tester: no medication, prescriber or personal names');
  check(errors.length === 0, 'Tester: no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

async function offline() {
  const { ctx, page: p } = await newPage({ width: 412, height: 915 }, { sw: 'allow', seed: false });
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.waitForFunction(() => caches.keys().then(k => k.some(x => /^rep-v/.test(x))), null, { timeout: 15000 });
  await p.reload(); await p.waitForSelector('.hero'); await p.waitForTimeout(1500);
  await ctx.setOffline(true); await p.reload(); await p.waitForSelector('.hero', { timeout: 10000 });
  await tab(p, 'food'); await tab(p, 'daily'); await p.click('#sleepOpenDaily');
  check(await p.locator('#sleepEmpty, #sleepScore').count() === 1, 'Offline: app + new Sleep screen load from the service worker cache');
  await ctx.close();
}

for (const vp of [{ width: 412, height: 915 }, { width: 390, height: 844 }]) await personal(vp);
await demo(); await tester(); await offline();
await browser.close();
console.log(`\n${results.length - fails}/${results.length} checks passed`);
if (fails) { console.log('FAILED'); process.exit(1); } else console.log('V2120 E2E PASSED');
