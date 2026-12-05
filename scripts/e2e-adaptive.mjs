// v2.4.0: Coach Brooke's plan + adaptive mode in the browser (Chromium, mobile viewport).
// Pre-lift gate, readiness check, adapted targets with reasons, effort tap, light session, deload prompt,
// Settings toggle, Tuesday guard. Writes screenshots/80-… to 85-….
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const APP_URL = process.argv[2] || process.env.URL || 'http://localhost:5173/';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname; mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles' });
const page = await ctx.newPage();
await page.clock.install({ time: new Date('2026-12-07T12:00:00-08:00') }); await page.clock.resume(); // Monday
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/compute-pressure/.test(m.text())) errors.push(m.text()); });
page.on('dialog', d => d.accept().catch(() => {}));

await page.goto(APP_URL); await page.waitForSelector('.hero');
// seed: Upper A on Mon Nov 30 (bench 185 × 8,8,8,8), then Lower A Wed, Upper B Fri, Lower B Sat → Upper A is next
await page.evaluate(() => {
  const s = window.__rep.state; s.sessions = []; s.dizzyEvents = []; s.injections = [];
  const mk = (id, date, wid, name, exs) => ({ id, date, start: `${date}T18:00:00.000Z`, end: `${date}T19:00:00.000Z`, status: 'done', workoutId: wid, workoutName: name, week: 1, cycle: 1, deload: false, badDay: false, exercises: exs });
  const ex = (exId, reps, w, r) => ({ exId, reps, sets: r.map(x => ({ weight: w, reps: x, rir: 2 })) });
  s.sessions.push(
    mk('a1', '2026-11-30', 'U1', 'Upper A', [ex('bench_press', [6, 8], 185, [8, 8, 8, 8]), ex('chest_supported_row', [8, 10], 120, [10, 10, 9]), ex('seated_db_shoulder_press', [8, 10], 50, [10, 10, 10])]),
    mk('a2', '2026-12-02', 'L1', 'Lower A', [ex('box_squat', [6, 8], 205, [8, 8, 8])]),
    mk('a3', '2026-12-04', 'U2', 'Upper B', [ex('incline_db_press', [8, 10], 60, [10, 10, 9])]),
    mk('a4', '2026-12-05', 'L2', 'Lower B', [ex('trap_bar_deadlift', [6, 8], 245, [8, 8, 7])]));
  window.__rep.save();
});
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.workout-card');

// ---- adapted targets with plain reasons
assert(await page.locator('.workout-card >> text=Upper A').count(), 'Monday: Upper A is next');
assert(await page.locator('.workout-card li[data-ex=bench_press] >> text=190 lb').count(), 'bench adapted to 190 lb (+5)');
const why = await page.locator('.workout-card li[data-ex=bench_press] .why').textContent();
assert(/Hit 8,8,8,8 at 185/.test(why), 'bench reason line: ' + why);
assert(await page.locator('.workout-card li[data-ex=chest_supported_row] .why').count(), 'every lift shows a reason line');
await page.evaluate(() => { document.querySelector('.workout-card').scrollIntoView({ block: 'start' }); window.scrollBy(0, -8); });
await page.waitForTimeout(300); await page.screenshot({ path: SHOTS + '80-adapted-targets-reasons.png' });

// ---- pre-lift gate
await page.click('[data-act=precheck]'); await page.waitForSelector('.panel >> text=Pre-lift check');
assert(await page.locator('.panel >> text=Ate carbs + protein 1–2 h ago?').count() && await page.locator('.panel >> text=Electrolytes?').count(), 'gate asks about carbs + protein and electrolytes');
await page.click('[data-act=pq][data-k=ate][data-v="0"]');
assert(await page.locator('#gateNo >> text=45–60 min').count(), 'No → snack + 45–60 min delay');
assert(await page.locator('[data-act=startBadDay]').count(), 'No → bad-day mode offered');
await page.waitForTimeout(250); await page.screenshot({ path: SHOTS + '81-pre-lift-gate.png' });
await page.click('[data-act=pq][data-k=ate][data-v="1"]');
await page.click('[data-act=pq][data-k=water][data-v="1"]');
await page.click('[data-act=pq][data-k=ok][data-v="0"]');
assert(await page.locator('#walkInstead').count(), 'lightheaded → skip lifting, walk instead');
await page.click('[data-act=pq][data-k=ok][data-v="1"]');

// ---- readiness check: yellow
await page.click('.panel details.ready summary');
await page.click('[data-act=rq][data-k=energy][data-v="2"]');
await page.click('[data-act=rq][data-k=sleepQ][data-v="4"]');
await page.click('[data-act=rq][data-k=soreness][data-v="4"]');
await page.click('[data-act=rq][data-k=sleepHours][data-v="5.5"]');
assert(await page.locator('#readyResult >> text=Yellow').count(), 'readiness: yellow');
await page.waitForTimeout(250); await page.screenshot({ path: SHOTS + '82-readiness-check.png' });
await page.click('[data-act=start]'); await page.waitForSelector('.safety');
assert(await page.locator('#readyBanner >> text=2 sets').count(), 'workout shows the yellow banner');
const card0 = page.locator('section.card.ex').first();
assert(await card0.locator('input[data-f="weight"]').count() === 2, 'yellow: 2 sets on the first lift');
assert((await card0.locator('input[data-i="0"][data-j="0"][data-f="weight"]').inputValue()) === '185', 'yellow: same weight (185), no increase');
assert(await card0.locator('.chip >> text=RIR 3').count(), 'yellow: RIR 3');
// effort tap, then log both sets
await card0.locator('[data-act=effort][data-v=hard]').click();
for (const j of [0, 1]) await page.click(`[data-act=toggleSet][data-i="0"][data-j="${j}"]`);
await page.click('#finishBtn'); await page.waitForTimeout(500);
const rec = await page.evaluate(() => window.__rep.state.sessions.find(s => s.workoutId === 'U1' && s.date === '2026-12-07'));
assert(rec && rec.light === true && rec.readiness.level === 'yellow' && rec.readiness.sleepHours === 5.5, 'saved session has light + readiness fields');
assert(rec.exercises[0].effort === 'hard', 'saved lift has the effort tap');
await page.evaluate(() => document.querySelector('#sheet .btn, #sheet [data-act=closeSheet]')?.click());
await page.evaluate(() => { document.querySelector('[data-act=closeSheet]')?.click(); });

// ---- Settings toggle
await page.evaluate(() => { location.hash = 'settings'; }); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('#adaptiveToggle');
await page.evaluate(() => document.querySelector('#adaptiveToggle').scrollIntoView({ block: 'center' })); await page.waitForTimeout(250);
assert(await page.locator('#adaptiveToggle input').isChecked(), 'adaptive on by default');
await page.screenshot({ path: SHOTS + '84-settings-adaptive-toggle.png' });
await page.locator('#adaptiveToggle').click();
assert((await page.evaluate(() => window.__rep.state.settings.adaptive)) === false, 'toggle off → fixed plan');
await page.locator('#adaptiveToggle').click();
assert((await page.evaluate(() => window.__rep.state.settings.adaptive)) === true, 'toggle on again');
await page.evaluate(() => { location.hash = 'today'; });

// ---- deload prompt (dizziness logged)
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.hero');
await page.evaluate(() => { const s = window.__rep.state; s.dizzyEvents.push({ ts: new Date().toISOString(), sessionId: null, note: 'e2e' }); window.__rep.save(); window.__rep.render(); });
await page.waitForSelector('#deloadPrompt');
assert(await page.locator('#deloadPrompt >> text=Dizziness logged').count(), 'deload prompt names the dizziness trigger');
assert(await page.locator('#coachFlag').count(), 'prompt flags the food rule for Coach Brooke, no auto change');
assert((await page.evaluate(() => window.__rep.state.settings.targets.kcal)) === 1800, 'food target still 1,800 kcal');
await page.evaluate(() => document.querySelector('#deloadPrompt').scrollIntoView({ block: 'start' })); await page.waitForTimeout(250);
await page.screenshot({ path: SHOTS + '83-deload-prompt.png' });

// ---- Tuesday guard
await page.evaluate(() => { const s = window.__rep.state; s.dizzyEvents = []; window.__rep.save(); });
await page.clock.setSystemTime(new Date('2026-12-08T12:00:00-08:00'));
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('#liftGuard');
assert(await page.locator('#liftGuard >> text=No lifting on Tuesday').count(), 'Tuesday: no lifting');
assert(!(await page.locator('[data-act=precheck]').count()), 'Tuesday: no Start button');
await page.screenshot({ path: SHOTS + '85-tuesday-guard.png' });
// never 3 lift days in a row: Thu Dec 10 after lifts Tue-Wed is impossible, so check Wed after Mon + (fake) Tue
await page.evaluate(() => { const s = window.__rep.state; const base = s.sessions.find(x => x.id === 'a4'); s.sessions.push({ ...base, id: 'x1', date: '2026-12-08', start: '2026-12-08T18:00:00.000Z' }, { ...base, id: 'x2', date: '2026-12-09', start: '2026-12-09T18:00:00.000Z', workoutId: 'U1', workoutName: 'Upper A' }); window.__rep.save(); });
await page.clock.setSystemTime(new Date('2026-12-10T12:00:00-08:00'));
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('#liftGuard');
assert(await page.locator('#liftGuard >> text=No 3rd lift day in a row').count(), 'never 3 lift days in a row → walk day card');

assert(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log('\nE2E ADAPTIVE PASSED');
