// End-to-end smoke test in a mobile viewport (412x915). Usage:
//   npm start   (in another shell; serves http://localhost:5173)
//   CHROME=/usr/bin/google-chrome npm run e2e
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { seedSample } from './sample-data.mjs';

const APP_URL = process.env.URL || 'http://localhost:5173/';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, timezoneId: 'America/Los_Angeles' });
const page = await ctx.newPage();
// Pin the main run to a Friday (mid-week, not a tirzepatide day) so results don't depend on what day e2e runs; time still flows.
await page.clock.install({ time: new Date(process.env.E2E_NOW || '2026-11-27T12:00:00-08:00') }); await page.clock.resume();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/^Permissions policy violation: compute-pressure/.test(m.text())) errors.push(m.text()); }); // Chrome-internal noise, not the app

await page.goto(APP_URL);
await page.waitForSelector('.hero');
assert(await page.locator('#planStart, .hero >> text=Week 1').count(), 'program week shown');

// ---- seed some past history (sample data) so charts/recovery have shape
await page.evaluate(seedSample); await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForSelector('.hero');
page.on('dialog', d => d.accept().catch(() => {}));
// v2.9.0: Today shows the tirzepatide row only inside its due window (Sat–Sun by default), as a slim row
assert(!(await page.locator('.inj').count()), 'no tirzepatide row on Today outside the due window (Fri)');
await page.clock.setSystemTime(new Date('2026-11-28T09:00:00-08:00')); await page.evaluate(() => window.__rep.render());
assert(await page.locator('.card.slim.inj.duerow >> text=Tirzepatide').count() && await page.locator('.inj [data-act=logInj]').count(), 'Sat: slim tirzepatide row with Log button on Today');
assert(!(await page.locator('#view section.card.inj:not(.duerow)').count()), 'no full injection card on Today');
await page.clock.setSystemTime(new Date('2026-11-27T12:00:00-08:00')); await page.evaluate(() => { delete window.__rep.state.daily['2026-11-28']; window.__rep.save(); window.__rep.render(); }); // drop the empty Sat day the peek created
assert(!(await page.locator('.inj').count()), 'row hides again on Fri');

// Keep progression assertions weekday-stable (Wed = L1, etc.)
if (!(await page.locator('.workout-card >> text=Upper A').count())) {
  await page.click('[data-act=choose]');
  await page.click('[data-act=pick][data-w=U1]');
  await page.waitForSelector('.workout-card >> text=Upper A');
}
// ---- v2.0: Coach Brooke final plan — Upper A: bench 4×, then A1/A2 pushdown + curl superset
assert((await page.locator('.workout-card .exlist li').count()) === 6, 'Upper A preview lists 6 exercises');
assert(await page.locator('.workout-card >> text=6 exercises · 19 sets').count(), 'preview copy: 6 exercises · 19 sets');
assert(await page.locator('.hero .chip >> text=RIR 2').count(), 'RIR rule shown once, in the Today chips');
for (const n of ['Lat Pulldown', 'Cable Triceps Pushdown', 'Dumbbell Curl']) assert(await page.locator(`.workout-card >> text=${n}`).count(), `Upper A includes ${n}`);
assert(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.workout-card .exlist .exnum')].map(e => e.textContent))) === JSON.stringify(['1', '2', '3', '4', 'A1', 'A2']), 'superset numbered A1/A2');
assert(await page.locator('.workout-card li[data-ex=bench_press] >> text=4 × 6–8').count(), 'bench 4 × 6–8');
await page.evaluate(() => { document.querySelector('.workout-card').scrollIntoView({ block: 'start' }); window.scrollBy(0, -8); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '32-upper-a-preview.png' });
await page.evaluate(() => window.scrollTo(0, 0));

// ---- injection due-window logic (default Saturday, due Sat–Sun, overdue Mon)
const inj = await page.evaluate(() => {
  const R = window.__rep, s = R.state, saved = s.injections;
  s.injections = [{ id: 't', ts: new Date(2026, 9, 31, 9).toISOString(), date: '2026-10-31' }];
  const r = { fri: R.injectionStatus(new Date(2026, 10, 6)).status, sat: R.injectionStatus(new Date(2026, 10, 7)).status, sun: R.injectionStatus(new Date(2026, 10, 8)).status, mon: R.injectionStatus(new Date(2026, 10, 9)).status };
  s.injections.push({ id: 't2', ts: new Date(2026, 10, 8, 9).toISOString(), date: '2026-11-08' });
  r.monAfter = R.injectionStatus(new Date(2026, 10, 9)).status;
  s.injections = saved; return r;
});
assert(inj.fri === 'done' && inj.sat === 'due' && inj.sun === 'due' && inj.mon === 'overdue' && inj.monAfter === 'done', 'injection window: Sat due, Sun due, Mon overdue, Sun-logged = done ' + JSON.stringify(inj));

// ---- Monday weigh-in prompt (only shows on Mondays)
if (await page.evaluate(() => new Date().getDay() === 1)) {
  assert(await page.locator('.weigh.duerow >> text=Weigh-in due').count(), 'Monday weigh-in slim row visible');
  await page.fill('#wiVal', '252.4'); await page.click('[data-act=weighIn]');
}

// ---- workout preview: progression suggestion for bench (hit 8/8/8 @180 → +5 = 185)
assert(await page.locator('.workout-card >> text=185 lb').count(), 'bench suggestion +5 lb (185)');

// Built-in demo (lazy iframe, youtube-nocookie)
await page.click('.exlist [data-act=info][data-ex=bench_press]');
await page.waitForSelector('.panel >> text=Form cues');
await page.click('.panel [data-act=demo]');
await page.waitForSelector('.panel .demo-frame, .panel .demo-offline');
assert(await page.locator('.panel iframe.demo-frame').count(), 'demo sheet renders an iframe');
assert((await page.locator('.panel iframe.demo-frame').getAttribute('src') || '').includes('youtube-nocookie.com/embed/BYKScL2sgCs'), 'embed uses verified nocookie URL');
await page.waitForTimeout(400);
await page.screenshot({ path: SHOTS + '24-demo-video.png' });
await page.click('.panel [data-act=closeSheet]');

await page.click('[data-act=precheck]');
await page.click('[data-act=pq][data-k=ate][data-v="0"]');
assert(await page.locator("text=Don't lift without fuel").count() && await page.locator('[data-act=startBadDay]').count(), 'gate: no fuel → snack + 45–60 min or bad-day mode');
await page.screenshot({ path: SHOTS + '05-precheck-warning.png' });
await page.click('[data-act=pq][data-k=ate][data-v="1"]');
await page.click('[data-act=pq][data-k=water][data-v="1"]');
await page.click('[data-act=pq][data-k=ok][data-v="1"]');
await page.click('[data-act=start]');
await page.waitForSelector('.safety');
assert(await page.locator('.safety >> text=Dizzy?').count() && await page.locator('.safety >> text=I feel dizzy').count(), 'persistent dizzy reminder');

// lift 1: bench — check prefilled values
const w0 = await page.inputValue('input[data-i="0"][data-j="0"][data-f="weight"]');
assert(w0 === '185', 'bench weight prefilled 185');
const sgText = i => page.textContent(`section.card.ex:nth-of-type(${i}) .suggest`);
const cards = page.locator('section.card.ex');
assert((await cards.nth(0).locator('.suggest').textContent()).includes('Hit 8,8,8 at 180 last time → 185 today (+5 lb).'), 'bench explanation: Hit 8,8,8 at 180 → 185 (+5 lb)');
assert((await cards.nth(0).locator('.targets').textContent()).includes('185×6'), 'per-set targets shown (185×6)');
assert((await cards.nth(0).locator('.warm').textContent()).includes('110×5'), 'warm-up: 1–2 ramp-up sets on the first lift (110×5, 150×3)');
assert((await cards.nth(1).locator('.suggest').textContent()).includes('Hit 10,10,9 at 145 → stay at 145, aim 10,10,10.'), 'row double progression per set (10,10,10)');
assert((await cards.nth(2).locator('.suggest').textContent()).includes('→ 55 today (+5 lb/hand (next DB up))'), 'DB shoulder press +5/hand');
// bump reps on set 1 via stepper, then check off → PR (185×7 beats 180×8 e1RM; heaviest ever)
await page.click('[data-act=step][data-i="0"][data-j="0"][data-f="reps"][data-d="1"]');
await page.click('[data-act=toggleSet][data-i="0"][data-j="0"]');
await page.waitForSelector('#pr.show >> text=NEW PR');
log('ok - PR celebration shown');
await page.waitForTimeout(450);
await page.screenshot({ path: SHOTS + '11-pr-celebration.png' });
await page.waitForSelector('#timer.show');
const t = await page.textContent('.tleft');
assert(/^2:(2|3)\d$/.test(t), `first-lift rest timer ~150 s (${t})`);
await page.click('[data-act=rir][data-i="0"][data-j="0"][data-v="2"]');
await page.click('[data-act=toggleSet][data-i="0"][data-j="1"]');
await page.click('[data-act=rir][data-i="0"][data-j="1"][data-v="1"]');
assert((await page.evaluate(() => window.__rep.state.active.exercises[0].sets.map(s => s.rir))).join() === '2,1,,', 'RIR chips saved per set (4 bench sets)');
await page.waitForTimeout(2600);
await page.evaluate(() => { document.querySelector('section.card.ex').scrollIntoView({ block: 'start' }); window.scrollBy(0, -50); });
await page.screenshot({ path: SHOTS + '01-today-workout-logging.png' });
await page.screenshot({ path: SHOTS + '68-forge-today.png' });

// ---- v1.8: last time per set + comparison, sticky setup note
assert((await cards.nth(0).locator('.prev').count()) === 4, 'last-time line under every bench set (4 sets)');
assert((await cards.nth(0).locator('.prev').first().textContent()).includes('Last time 180×8'), 'last time shows 180×8');
assert(await cards.nth(0).locator('.prev .cmp').count() >= 1, 'completed set shows comparison vs last time');
await page.click('[data-act=exNote][data-ex=bench_press]');
await page.fill('#exNoteText', 'Safeties on 5 · grip pinky on rings');
await page.click('[data-act=exNoteSave]');
assert((await page.evaluate(() => window.__rep.state.exNotes.bench_press)) === 'Safeties on 5 · grip pinky on rings', 'setup note saved');
assert((await cards.nth(0).locator('.exnote.has').textContent()).includes('Safeties on 5'), 'setup note shown on the lift');
await page.waitForTimeout(2000);
await page.evaluate(() => { document.querySelector('section.card.ex').scrollIntoView({ block: 'start' }); window.scrollBy(0, -60); });
await page.screenshot({ path: SHOTS + '28-last-time-and-setup-note.png' });
// v1.9: banded push-up home swap for bench (after Brooke's ranked 3)
await page.click('[data-act=swap][data-i="0"]');
await page.waitForSelector('.panel >> text=Coach Brooke swaps');
const benchSwaps = await page.evaluate(() => [...document.querySelectorAll('.panel [data-act=doSwap]')].map(e => e.dataset.ex));
assert(JSON.stringify(benchSwaps) === JSON.stringify(['machine_chest_press', 'db_bench_press', 'banded_pushup']), 'bench swaps: Brooke 12-month plan (machine press, banded push-up) ' + JSON.stringify(benchSwaps));
assert(await page.locator('.panel >> text=Home').count(), 'banded push-up tagged Home');
await page.click('.panel [data-act=closeSheet]');

// timer end → GO!
await page.evaluate(() => { window.__rep.state.timer.end = Date.now() + 600; });
await page.waitForFunction(() => document.querySelector('.tleft')?.textContent === 'GO!', null, { timeout: 4000 });
log('ok - rest timer fires at end (GO!)');

// dizzy button → pause → resume
await page.click('[data-act=dizzy]');
assert(await page.locator('text=Stop. Sit down. Sip fluids.').count(), 'dizzy guidance sheet');
await page.click('.panel [data-act=dizzyResume]');
assert((await page.evaluate(() => window.__rep.state.dizzyEvents.length)) === 1, 'dizziness event logged');

// finish remaining sets
await page.click('[data-act=toggleSet][data-i="0"][data-j="2"]');
await page.click('[data-act=toggleSet][data-i="0"][data-j="3"]');
// v2.0 superset: A1 set → 60 s rest, next = A2 (alternate sets)
for (const [i, j] of [[4, 0]]) {
  const wSel = `input[data-i="${i}"][data-j="${j}"][data-f="weight"]`, rSel = `input[data-i="${i}"][data-j="${j}"][data-f="reps"]`;
  if (!(await page.inputValue(wSel))) await page.fill(wSel, '50');
  if (!(await page.inputValue(rSel))) await page.fill(rSel, '12');
  await page.click(`[data-act=toggleSet][data-i="${i}"][data-j="${j}"]`);
}
await page.waitForSelector('#timer.show');
const ssT = await page.evaluate(() => ({ total: window.__rep.state.timer.total, label: document.querySelector('#timer .tlabel').textContent }));
assert(ssT.total === 60 && /A2 Dumbbell Curl · set 1/.test(ssT.label), 'superset A1 → 60 s rest, next A2 set 1: ' + JSON.stringify(ssT));
assert(await page.locator('.ssgroup[data-ss=A] section.card.ex').count() === 2 && await page.locator('.ssgroup .sshead >> text=Superset A').count(), 'A1/A2 grouped in the workout');
for (const i of [1, 2, 3, 4, 5]) for (const j of [0, 1, 2]) {
  if (await page.locator(`[data-act=toggleSet][data-i="${i}"][data-j="${j}"].on, [data-act=toggleSet][data-i="${i}"][data-j="${j}"][aria-pressed=true]`).count()) continue;
  if (await page.evaluate(([i, j]) => { const a = window.__rep.state.active; if (!a) return true; return a.exercises[i].sets[j].done; }, [i, j])) continue;
  // first-ever lifts (no history) need a starting weight + reps
  const wSel = `input[data-i="${i}"][data-j="${j}"][data-f="weight"]`, rSel = `input[data-i="${i}"][data-j="${j}"][data-f="reps"]`;
  if (await page.locator(wSel).count() && !(await page.inputValue(wSel))) await page.fill(wSel, '50');
  if (!(await page.inputValue(rSel))) await page.fill(rSel, '12');
  await page.click(`[data-act=toggleSet][data-i="${i}"][data-j="${j}"]`);
}
const lastTimer = await page.evaluate(() => window.__rep.state.timer);
assert(lastTimer === null, 'no rest timer after final set');
if (await page.locator('.panel >> text=Workout complete').count()) log('ok - last set auto-finished the workout');
else { await page.click('[data-act=finish]'); await page.waitForSelector('text=Workout complete'); }
assert((await page.locator('.panel .sumlifts li').count()) === 6, 'summary lists all 6 exercises');
assert(await page.locator('.panel .sumlifts .cmp').count() >= 1, 'summary shows e1RM change vs last time');
assert(await page.locator('.panel .pr-banner >> text=Barbell Bench Press').count(), 'summary names the PR lift');
await page.evaluate(() => { document.getElementById('pr').classList.remove('show'); document.getElementById('toast').classList.remove('show'); });
await page.waitForTimeout(600);
await page.screenshot({ path: SHOTS + '29-workout-summary.png' });
await page.evaluate(() => { window.__shared = null; navigator.share = async d => { window.__shared = d; }; });
await page.click('.panel [data-act=summaryShare]');
await page.waitForFunction(() => window.__shared);
assert((await page.evaluate(() => window.__shared.text)).includes('Upper A') , 'summary share text built');
await page.click('.panel [data-act=closeSheet]');
await page.click('[data-act=summary]');
await page.waitForSelector('.panel .sumlifts');
log('ok - summary reopens from Today');
await page.click('.panel [data-act=closeSheet]');
const sess = await page.evaluate(() => window.__rep.state.sessions.at(-1));
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: SHOTS + '07-today-done.png' });
assert(sess.exercises.length === 6 && sess.exercises[0].sets.length === 4 && sess.exercises.slice(1).every(e => e.sets.length === 3), 'session saved: bench 4 sets + 5 × 3');
assert(sess.exercises[0].sets[0].reps === 7 && sess.exercises[0].sets[0].weight === 185, 'stepper edit saved (185×7)');
assert(sess.exercises[0].sets[0].rir === 2 && sess.exercises[0].sets[0].pr.includes('e1rm') && sess.exercises[0].sets[0].pr.includes('weight'), 'saved set keeps RIR + PR flags');

// ---- Recovery
await page.waitForTimeout(2000); // let toast clear
await page.click('.tabbar [data-tab=progress]'); await page.click('.prog-seg [data-tab=recovery]');
await page.waitForSelector('svg.body');
await page.screenshot({ path: SHOTS + '02-recovery-map.png' });
assert(await page.locator('.wsets .vlist li').count() >= 6, 'sets-per-muscle card lists trained muscles');
assert(parseFloat(await page.locator('.wsets li:has-text("Chest") b').textContent()) >= 3, 'chest: today\'s 3 bench sets counted this week');
await page.evaluate(() => { document.querySelector('.wsets').scrollIntoView({ block: 'start' }); window.scrollBy(0, -10); });
await page.screenshot({ path: SHOTS + '30-sets-per-muscle.png' });

// ---- Progress
await page.click('.tabbar [data-tab=progress]');
assert(await page.locator('.energy >> text=learning').count(), 'energy card asks for more data first');
// v1.8: 3 weeks of full food days + weigh-ins → MacroFactor-style estimate (restored afterwards)
await page.evaluate(() => {
  const s = window.__rep.state; window.__stash = JSON.stringify({ daily: s.daily, bw: s.bodyweight });
  const k = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  s.bodyweight = [];
  for (let i = 21; i >= 1; i--) { const d = new Date(); d.setDate(d.getDate() - i); const key = k(d);
    s.daily[key] = { ...(s.daily[key] || {}), foodLog: [{ id: 'e' + i, meal: 'lunch', name: 'seed', kcal: 1650 + (i % 3) * 100, protein: 200, fat: 50, carbs: 120 }], kcal: 1650 + (i % 3) * 100 };
    s.bodyweight.push({ date: key, lb: +(255 - (21 - i) * 0.33 + ((i % 4) - 1.5) * 0.4).toFixed(1) }); }
  window.__rep.render();
});
assert(await page.locator('.energy >> text=You burn').count(), 'energy estimate shown with enough data');
const en = await page.evaluate(() => { const s = window.__rep.state; return window.__rep.estimateExpenditure({ bodyweight: s.bodyweight, daily: s.daily, targets: s.settings.targets }); });
assert(en.ok && en.expenditure > 2500 && en.expenditure < 3200, 'expenditure ≈ intake + trend (' + en.expenditure + ')');
assert((await page.evaluate(() => window.__rep.state.settings.targets.kcal)) === 1800, 'targets untouched (suggestion only)');
await page.evaluate(() => { document.querySelector('.energy').scrollIntoView({ block: 'start' }); window.scrollBy(0, -10); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '31-energy-estimate.png' });
await page.evaluate(() => { const s = window.__rep.state; const o = JSON.parse(window.__stash); s.daily = o.daily; s.bodyweight = o.bw; window.__rep.render(); });
await page.selectOption('select[data-change=progEx]', 'bench_press');
assert(await page.locator('svg.chart').count() >= 2, 'bodyweight + strength charts render');
await page.screenshot({ path: SHOTS + '03-progress.png', fullPage: false });
await page.evaluate(() => document.querySelector('.cal').scrollIntoView({ block: 'center' }));
await page.screenshot({ path: SHOTS + '06-progress-calendar.png' });
// relative strength + strength-on-the-cut
await page.click('[data-act=metric][data-m=rel]');
assert(await page.locator('text=Strength on the cut').count(), 'strength-on-the-cut card');
assert(/× BW/.test(await page.textContent('.seg >> text=× BW')), 'relative strength metric');
await page.evaluate(() => { const h = [...document.querySelectorAll('.card h3')].find(x => x.textContent === 'Strength'); h.closest('.card').scrollIntoView({ block: 'start' }); window.scrollBy(0, -10); });
await page.screenshot({ path: SHOTS + '13-progress-relative-strength.png' });
// Renpho import (kg export → lb) with preview, keep-mine default, body comp card
await page.click('[data-act=renphoPick] >> nth=0');
await page.setInputFiles('#renphoFile', new URL('../tests/fixtures/renpho-kg.csv', import.meta.url).pathname);
await page.waitForSelector('.panel >> text=8 days found');
assert((await page.textContent('.panel')).includes('2026-10-23 → 2026-11-08'), 'Renpho preview shows date range');
assert(await page.locator('.panel [data-act=renphoUnit].on[data-u=kg]').count(), 'Renpho kg detected');
assert(await page.locator('.panel >> text=Keep mine').count(), 'conflict choice offered');
await page.waitForTimeout(400);
await page.screenshot({ path: SHOTS + '14-renpho-preview.png' });
const bwBefore = await page.evaluate(() => window.__rep.state.bodyweight.find(b => b.date === '2026-10-23').lb);
await page.click('[data-act=renphoImport]');
const bwAfter = await page.evaluate(() => window.__rep.state.bodyweight);
assert(bwAfter.find(b => b.date === '2026-10-23').lb === bwBefore && bwAfter.find(b => b.date === '2026-10-23').bf === 34.1, 'keep-mine preserves manual weight, adds body fat');
assert(bwAfter.find(b => b.date === '2026-11-08').source === 'renpho' && new Set(bwAfter.map(b => b.date)).size === bwAfter.length, 'Renpho rows imported, one per day');
assert(await page.locator('text=Body composition').count() && await page.locator('text=/lean mass|Scale body-fat readings are estimates/').count(), 'body composition card with lean-mass trend');
await page.evaluate(() => { const h = [...document.querySelectorAll('.card h3')].find(x => x.textContent === 'Body composition'); h.closest('.card').scrollIntoView({ block: 'start' }); window.scrollBy(0, -16); });
await page.waitForTimeout(3000); // let toast clear
await page.screenshot({ path: SHOTS + '15-body-composition.png' });
// exercise history / trend sheet
await page.click('[data-act=exHist][data-ex=bench_press]');
await page.waitForSelector('.panel >> text=History & PRs');
assert(await page.locator('.panel .hs.pr').count() >= 1, 'history marks PR sets');
assert((await page.textContent('.panel')).includes('Next time:'), 'history shows next-time suggestion');
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '12-exercise-history.png' });
await page.click('.panel [data-act=histMetric][data-m=rel]');
await page.click('.panel [data-act=closeSheet]');
await page.click('[data-act=metric][data-m=e1rm]');

// ---- Daily: protein hero
await page.click('.tabbar [data-tab=daily]');
const P = () => page.evaluate(() => { const d = window.__rep.state.daily[Object.keys(window.__rep.state.daily).sort().at(-1)]; return { g: d.protein, n: d.proteinLog.length }; });
await page.click('[data-act=addP][data-n="40"]');
await page.click('.food:has-text("Protein shake")');
await page.fill('#pG', '32'); await page.fill('#pLabel', 'chicken'); await page.click('[data-act=addCustomP]');
let pr = await P(); assert(pr.g === 122 && pr.n === 3, `protein log 40 + shake 50 + chicken 32 = 122 g (${pr.g})`);
assert(await page.locator('.plog >> text=chicken').count(), 'labelled entry shows in today log');
await page.click('.plog li:has-text("+40 g") [data-act=delP]');
pr = await P(); assert(pr.g === 82 && pr.n === 2, 'tap ✕ deletes entry (82 g)');
// swipe left on the chicken row
const row = page.locator('.plog li:has-text("chicken")'); const bb = await row.boundingBox();
await page.mouse.move(bb.x + bb.width - 80, bb.y + bb.height / 2); await page.mouse.down();
for (let k = 1; k <= 8; k++) await page.mouse.move(bb.x + bb.width - 80 - k * 25, bb.y + bb.height / 2);
await page.mouse.up(); await page.waitForTimeout(400);
pr = await P(); assert(pr.g === 50 && pr.n === 1, 'swipe-left deletes entry (50 g)');
// rebuild a realistic day for the screenshot
await page.click('.food:has-text("Greek yogurt")');
await page.fill('#pG', '45'); await page.fill('#pLabel', 'chicken'); await page.click('[data-act=addCustomP]');
await page.click('[data-act=addP][data-n="25"]');
pr = await P(); assert(pr.g === 138, 'protein total 138 g');
assert(await page.locator('svg.chart').count() >= 1, '7-day protein chart renders');
// supplements (Mon = not an injection day → only Creatine + Protein shake count)
assert(!(await page.locator('.inj-line').count()), 'no tirzepatide line on non-due day');
await page.click('.supp:has-text("Creatine")');
let ad = await page.evaluate(() => window.__rep.suppAdherence(Object.keys(window.__rep.state.daily).sort().at(-1)));
assert(ad.n === 1 && ad.total === 9, 'adherence 1/9 on non-due lift day (approved schedule + beet root)');
await page.click('.supp:has-text("Protein shake")');
await page.waitForSelector('text=Add to protein tracker?');
assert((await page.inputValue('#spG')) === '50', 'shake offers 50 g (editable)');
await page.fill('#spG', '45'); await page.click('[data-act=suppAddP]');
pr = await P(); assert(pr.g === 183, 'shake check-off added 45 g (183 g)');
await page.click('.supp:has-text("Protein shake")'); // uncheck removes linked entry
pr = await P(); assert(pr.g === 138, 'unchecking shake removes its protein entry');
await page.click('.supp:has-text("Protein shake")'); await page.click('[data-act=suppAddP]');
pr = await P(); assert(pr.g === 188, 'shake re-checked with default 50 g (188 g)');
ad = await page.evaluate(() => window.__rep.suppAdherence(Object.keys(window.__rep.state.daily).sort().at(-1)));
assert(ad.n === 2 && ad.total === 9, 'adherence 2/9');
assert(await page.locator('.supp.on .stime').first().textContent() !== 'tap when taken', 'taken time recorded');
// other daily fields
await page.click('[data-act=addW][data-n="16"]'); await page.click('[data-act=addW][data-n="8"]');
await page.click('.tabbar [data-tab=food]'); await page.click('[data-act=addK][data-n="500"]'); await page.click('.tabbar [data-tab=daily]');
await page.fill('input[data-change=setSteps]', '5400'); await page.press('input[data-change=setSteps]', 'Enter'); await page.locator('h1').click();
await page.click('[data-act=sleep][data-n="0.5"]');
await page.waitForTimeout(1900);
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: SHOTS + '04-daily-protein-hero.png' });
await page.evaluate(() => document.querySelector('.plog').scrollIntoView({ block: 'start' }));
await page.evaluate(() => window.scrollBy(0, -12));
await page.screenshot({ path: SHOTS + '08-daily-protein-log-7day.png' });
// go back to Saturday (injection due day): tirzepatide line appears, linked to the injection log
const satBack = await page.evaluate(() => (new Date().getDay() + 1) % 7); // days back to last Saturday
for (let k = 0; k < satBack; k++) await page.click('[data-act=dday][data-n="-1"]');
assert(await page.locator('.inj-line').count(), 'tirzepatide line shown on due day (Sat)');
let satAd = await page.evaluate(() => { const R = window.__rep; const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return { k, a: R.suppAdherence(k) }; });
assert(satAd.a.total === 10 && satAd.a.n === 2, 'Sat adherence counts tirzepatide (2/10 before logging, schedule + beet root on a lift day)');
await page.click('.inj-line');
assert((await page.evaluate(() => window.__rep.state.injections.map(i => i.date))).includes(satAd.k), 'checking tirzepatide line logs the injection for Sat');
assert((await page.evaluate(() => window.__rep.injectionStatus().status)) === 'done', 'injection card now done (same log)');
await page.waitForTimeout(1900);
await page.evaluate(() => { const el = [...document.querySelectorAll('.card')].find(c => c.querySelector('.supp')); el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -12); });
await page.screenshot({ path: SHOTS + '09-daily-supplements.png' });
for (let k = 0; k < satBack; k++) await page.click('[data-act=dday][data-n="1"]');

// ---- Settings: supplement editor (add / edit / reorder / remove)
await page.click('.tabbar [data-tab=settings]');
await page.click('[data-act=suppAdd]');
const nm = page.locator('[data-change=suppName]').last();
await nm.fill('Fish oil'); await nm.press('Tab');
await page.locator('[data-change=suppAmt]').last().fill('2 caps'); await page.locator('[data-change=suppAmt]').last().press('Tab');
await page.locator('[data-change=suppTiming]').last().selectOption('evening');
const fid = await page.evaluate(() => window.__rep.state.supplements.at(-1).id);
await page.click(`[data-act=suppMove][data-id="${fid}"][data-n="-1"]`);
let sl = await page.evaluate(() => window.__rep.state.supplements.map(x => `${x.name}|${x.amount || x.dose}|${x.timing}`));
assert(JSON.stringify(sl) === JSON.stringify(['Creatine 3–5 g (daily, rest days too)|undefined|morning', 'Vitamin D3 + K (with food that has some fat)|undefined|morning', 'Omega-3 fish oil (with food)|undefined|morning', 'Beet root powder|undefined|cardio', 'Pre-lift carb + protein meal + electrolytes|undefined|pre', 'L-citrulline|undefined|pre', 'Protein shake|1 shake|post', 'Zinc|undefined|dinner', 'Fish oil|2 caps|evening', 'Magnesium glycinate|undefined|bedtime']), 'supplement add/edit/reorder ' + JSON.stringify(sl));
await page.evaluate(() => { const h = [...document.querySelectorAll('.card h3')].find(x => x.textContent === 'Supplements'); h.scrollIntoView({ block: 'start' }); window.scrollBy(0, -12); });
await page.waitForTimeout(2000);
await page.screenshot({ path: SHOTS + '10-settings-supplements.png' });
await page.click(`[data-act=suppDel][data-id="${fid}"]`);
sl = await page.evaluate(() => window.__rep.state.supplements.map(x => x.name));
assert(JSON.stringify(sl) === JSON.stringify(['Creatine 3–5 g (daily, rest days too)', 'Vitamin D3 + K (with food that has some fat)', 'Omega-3 fish oil (with food)', 'Beet root powder', 'Pre-lift carb + protein meal + electrolytes', 'L-citrulline', 'Protein shake', 'Zinc', 'Magnesium glycinate']), 'supplement remove');

// ---- Settings: per-exercise weight step
await page.fill('input[data-change=inc][data-id=lat_pulldown]', '10'); await page.press('input[data-change=inc][data-id=lat_pulldown]', 'Tab');
assert((await page.evaluate(() => window.__rep.state.settings.increments.lat_pulldown)) === 10, 'per-exercise weight step editable');

// ---- Settings: schedule edit + export/import round trip
await page.click('.tabbar [data-tab=settings]');
await page.selectOption('select[data-change=sched][data-d="3"]', 'class');
assert((await page.evaluate(() => window.__rep.state.settings.schedule[3].type)) === 'class', 'schedule editable (Wed → class)');
await page.selectOption('select[data-change=sched][data-d="3"]', 'lift:L1');
// week plan (unchanged in v2.0): Mon UA · Tue rest · Wed LA · Thu steps · Fri UB · Sat LB · Sun steps
assert(JSON.stringify(await page.evaluate(() => window.__rep.state.settings.schedule.map(x => x.type === 'lift' ? x.workout : x.type))) === JSON.stringify(['U1', 'cardio', 'rest', 'L1', 'steps', 'U2', 'L2']), 'week plan (v2.17.4): Sun UA, Mon cardio, Tue rest, Thu steps');
await page.evaluate(() => { const h = [...document.querySelectorAll('section.card h3')].find(x => x.textContent.includes('Weekly schedule')); h.closest('section').scrollIntoView({ block: 'start' }); window.scrollBy(0, -8); });
await page.evaluate(() => document.getElementById('toast').classList.remove('show'));
await page.waitForTimeout(400);
await page.screenshot({ path: SHOTS + '34-week-plan.png' });
// v2.0 week plan on Today (weekly strip) + per-day lifts in Choose
await page.click('.tabbar [data-tab=today]');
await page.waitForSelector('.weekstrip');
assert(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.weekstrip .wd b')].map(b => b.textContent))) === JSON.stringify(['UA', '–', 'LA', '👟', 'UB', 'LB', '👟']), 'week strip: Mon UA, Tue rest, Wed LA, Thu walk, Fri UB, Sat LB, Sun walk');
await page.click('[data-act=choose]');
await page.waitForSelector('.panel .picker');
const pickTxt = await page.evaluate(() => [...document.querySelectorAll('.panel .picker li')].map(li => li.textContent));
assert(pickTxt.length === 4 && /Cable Fly/.test(pickTxt[2]) && /Face Pull/.test(pickTxt[2]) && /Lying Leg Curl/.test(pickTxt[3]) && !pickTxt.join().includes('Hip Thrust') && !pickTxt.join().includes('Seated Cable Row'), 'choose sheet shows the v2 lifts');
await page.evaluate(() => { document.querySelector('.panel').scrollTop = 0; document.getElementById('toast')?.classList.remove('show'); });
await page.waitForTimeout(400);
await page.screenshot({ path: SHOTS + '37-week-plan-v2.png' });
await page.click('.panel [data-act=closeSheet]');
await page.click('.tabbar [data-tab=settings]');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
const path = SHOTS + '../.e2e-backup.json'; await dl.saveAs(path);
const backup = JSON.parse(readFileSync(path, 'utf8'));
assert(backup.data.sessions.length === 7, 'export contains sessions');
assert(backup.data.bodyweight.some(b => b.bf != null) && backup.data.supplements.length === 9 && backup.data.injections.length === 1 && backup.data.quickFoods.length === 4, 'export contains supplements, injections, quick foods');
await page.evaluate(() => localStorage.clear());
await page.setInputFiles('#importFile', path);
await page.waitForFunction(() => window.__rep.state.sessions.length === 7 && window.__rep.state.supplements.length === 9);
log('ok - import restored backup');

// ---- v1.5: backup reminder, check-in, fat-loss, plates, swap, voice settings
await page.click('.tabbar [data-tab=today]');
await page.waitForSelector('.hero');
// Monday card only shows on Mondays; other days open the same sheet from Progress
const isMon = await page.evaluate(() => new Date().getDay() === 1);
if (isMon) {
  assert(await page.locator('.card.checkin >> text=Coach Brooke check-in').count(), 'Monday check-in card');
  await page.evaluate(() => { const el = document.querySelector('.card.checkin'); el?.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: SHOTS + '16-monday-checkin-card.png' });
  await page.click('[data-act=checkIn]');
} else {
  log('ok - skip Monday check-in card (not Monday)');
  await page.click('.tabbar [data-tab=progress]');
  await page.click('[data-act=checkIn]');
}
await page.waitForSelector('.panel >> text=Weekly check-in');
assert(await page.locator('#checkInText').count(), 'check-in plain-text block');
const checkTxt = await page.textContent('#checkInText');
assert(/SESSIONS:/.test(checkTxt) && /Protein avg:/.test(checkTxt) && /sent from Forge/.test(checkTxt), 'check-in text has sections');
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '17-checkin-sheet.png' });
await page.click('.panel [data-act=closeSheet]');

// Progress: fat-loss stats + 7-day avg overlay + check-in button
await page.click('.tabbar [data-tab=progress]');
assert(await page.locator('text=Weekly check-in for Coach Brooke').count(), 'Progress check-in button');
assert(await page.locator('text=7-day avg').count(), '7-day avg fat-loss stat');
assert(await page.locator('text=lb / wk').count(), 'lb/wk rate');
const fatOk = await page.evaluate(() => {
  const r = window.__rep.lossRate(window.__rep.state.bodyweight);
  const p = window.__rep.projectGoal(window.__rep.state.bodyweight, window.__rep.state.settings.goalWeight);
  return !!(r && r.lbPerWeek != null && p);
});
assert(fatOk, 'lossRate + projectGoal available on seeded data');
await page.evaluate(() => { const h = [...document.querySelectorAll('.card h3')].find(x => x.textContent === 'Bodyweight'); h.closest('.card').scrollIntoView({ block: 'start' }); window.scrollBy(0, -12); });
await page.waitForTimeout(400);
await page.screenshot({ path: SHOTS + '18-fatloss-trend.png' });

// v2.8.2: the Today backup reminder is gone completely. Settings still has Backup to Drive / Files.
await page.click('.tabbar [data-tab=today]');
assert(!(await page.locator('section.card.backup').count()), 'Today never shows a backup reminder card');
assert(!(await page.locator('main >> text=No backup yet').count()) && !(await page.locator('main >> text=Sunday backup day').count()), 'Today has no backup-reminder copy');

// Settings: voice toggles, bar weights, backup
await page.click('.tabbar [data-tab=settings]');
assert(await page.locator('text=Voice: “Rest over, next set”').count(), 'voice toggle');
assert(await page.locator('text=Voice: “10 seconds” warning').count(), '10s warning toggle');
assert(await page.locator('input[data-change=barWeight]').count() && await page.locator('input[data-change=trapBarWeight]').count(), 'bar weight inputs');
await page.fill('input[data-change=barWeight]', '45');
await page.fill('input[data-change=trapBarWeight]', '55');
await page.locator('input[data-change=trapBarWeight]').press('Tab');
assert((await page.evaluate(() => window.__rep.state.settings.trapBarWeight)) === 55, 'trap bar weight saved');
await page.evaluate(() => { const h = [...document.querySelectorAll('.card h3')].find(x => x.textContent === 'Rest timer'); h.scrollIntoView({ block: 'start' }); window.scrollBy(0, -12); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '19-settings-voice-bars.png' });
await page.evaluate(() => { const h = [...document.querySelectorAll('.card h3')].find(x => /Backup/.test(x.textContent)); h.scrollIntoView({ block: 'start' }); window.scrollBy(0, -12); });
assert(await page.getByRole('button', { name: 'Backup to Drive / Files' }).count(), 'Backup to Drive / Files button still in Settings');
assert(await page.locator('text=Last backed up').count(), 'last backed up label');
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '20-settings-backup.png' });
const ver = (await page.locator('#appVer').innerText()).trim();
assert(/^Forge v2\.17\.4$/.test(ver), 'Settings version is Forge v2.17.4 — ' + ver);
await page.evaluate(() => {
  document.querySelector('header.hero')?.scrollIntoView({ block: 'start' });
  document.getElementById('toast')?.classList.remove('show');
});
await page.waitForTimeout(200);
await page.screenshot({ path: SHOTS + '70-forge-settings.png' });
// Mark backup done via download path
const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=backupShare]')]);
await dl2.saveAs(SHOTS + '../.e2e-backup2.json');
assert((await page.evaluate(() => !!window.__rep.state.settings.lastBackupAt)), 'lastBackupAt stamped after backup');

// Plate calculator + swap during a fresh workout
await page.click('.tabbar [data-tab=today]');
// If done-card from earlier session, choose another workout
if (await page.locator('[data-act=choose]').count()) {
  await page.click('[data-act=choose]');
  await page.click('.picker [data-act=pick][data-w=L2]');
}
await page.click('[data-act=precheck]');
await page.click('[data-act=pq][data-k=ate][data-v="1"]');
await page.click('[data-act=pq][data-k=water][data-v="1"]');
await page.click('[data-act=pq][data-k=ok][data-v="1"]');
await page.click('[data-act=start]');
await page.waitForSelector('.safety');
// Trap-bar deadlift is lift 1 on L2 — should show plates
const plateTxt = await page.evaluate(() => {
  const el = document.querySelector('.plates');
  return el ? el.textContent : '';
});
assert(/Each side:/.test(plateTxt) || /Bar only/.test(plateTxt), 'plate breakdown shown on trap-bar set: ' + plateTxt);
await page.evaluate(() => { document.querySelector('.plates')?.scrollIntoView({ block: 'center' }); window.scrollBy(0, -40); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '21-plate-calculator.png' });
// v2.0: Lower B = 6 exercises (A1 seated calf raise / A2 plank); plank is time-based
assert((await page.locator('section.card.ex').count()) === 6, 'Lower B workout shows 6 exercises');
assert(await page.locator('.ssgroup[data-ss=A] >> text=Seated Calf Raise').count() && await page.locator('.ssgroup[data-ss=A] >> text=Plank').count(), 'Lower B superset: seated calf raise + plank');
assert(!(await page.locator('section.card.ex >> text=Barbell Hip Thrust').count()), 'hip thrust removed from Lower B');
const plankCard = page.locator('section.card.ex').filter({ has: page.locator('h2', { hasText: /^Plank$/ }) });
assert(await plankCard.locator('.bwcell').count() === 3 && await plankCard.locator('.sethead >> text=Seconds').count(), 'plank logs seconds (no weight stepper)');
assert((await plankCard.locator('input[data-f=reps]').first().inputValue()) === '30', 'plank first time: aim 30 s');
await page.click('[data-act=step][data-i="5"][data-j="0"][data-f=reps][data-d="5"]');
assert((await plankCard.locator('input[data-f=reps]').first().inputValue()) === '35', 'plank ± steps by 5 s');
await page.evaluate(() => { const c = [...document.querySelectorAll('section.card.ex')]; c[5].scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '33-lower-b-plank-seconds.png' });
await page.evaluate(() => window.scrollTo(0, 0));
// Dizzy stop always visible (compact)
assert(await page.locator('.safety >> text=I feel dizzy').count(), 'dizzy stop on every workout');
assert(await page.locator('.safety >> text=Dizzy?').count(), 'compact dizzy rule line');

// Swap sheet — Brooke's ranked 3 only (trap-bar → blocks / DB / Smith)
await page.click('[data-act=swap][data-i="0"]');
await page.waitForSelector('.panel >> text=Coach Brooke swaps');
assert(await page.locator('.panel >> text=Make permanent in the plan').count(), 'permanent swap toggle');
assert(!(await page.locator('.panel >> text=All LA Fitness exercises').count()), 'no all-exercises fluff');
const swapIds = await page.evaluate(() => [...document.querySelectorAll('.panel [data-act=doSwap]')].map(e => e.dataset.ex));
assert(JSON.stringify(swapIds) === JSON.stringify(['db_deadlift', 'smith_rdl']), 'Brooke final swaps for trap-bar: ' + JSON.stringify(swapIds));
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '22-exercise-swap.png' });
await page.click('.panel [data-act=doSwap][data-ex=smith_rdl]');
const swapped = await page.evaluate(() => window.__rep.state.active.exercises[0]);
assert(swapped.exId === 'smith_rdl' && swapped.swappedFrom === 'trap_bar_deadlift', 'swap applied for today with from-id');
assert(swapped.suggestion && swapped.suggestion.source === 'fresh', 'no history → first-session guidance, no weight carry');
assert(swapped.suggestion.weight == null && /RIR 2/i.test(swapped.suggestion.text), 'empty weight + RIR 2 first-session text');
assert(JSON.stringify(swapped.reps) === JSON.stringify([6, 8]) && swapped.sets.length === 3, 'same rep range, 3 sets');
await page.waitForTimeout(400);
await page.screenshot({ path: SHOTS + '23-swap-applied.png' });
// v1.9: Brooke's swaps for the new lifts — leg extension (home item tagged), plank (own targets)
await page.click('[data-act=swap][data-i="3"]');
await page.waitForSelector('.panel >> text=Coach Brooke swaps');
const legExtSwaps = await page.evaluate(() => [...document.querySelectorAll('.panel [data-act=doSwap]')].map(e => e.dataset.ex));
assert(JSON.stringify(legExtSwaps) === JSON.stringify(['spanish_squat', 'heels_elevated_goblet_squat']), 'Brooke leg-extension swaps: ' + JSON.stringify(legExtSwaps));
assert(!(await page.locator('.panel [data-ex=band_leg_extension]').count()), "leg extension: only Brooke's 2 swaps (no band item)");
await page.click('.panel [data-act=closeSheet]');
await page.waitForTimeout(250);
await page.click('[data-act=swap][data-i="5"]');
await page.waitForSelector('.panel >> text=Coach Brooke swaps');
const plankSwaps = await page.evaluate(() => [...document.querySelectorAll('.panel [data-act=doSwap]')].map(e => e.dataset.ex));
assert(JSON.stringify(plankSwaps) === JSON.stringify(['dead_bug', 'cable_crunch']), 'Brooke plank swaps: ' + JSON.stringify(plankSwaps));
await page.click('.panel [data-act=doSwap][data-ex=dead_bug]');
const sp = await page.evaluate(() => window.__rep.state.active.exercises[5]);
assert(sp.exId === 'dead_bug' && JSON.stringify(sp.reps) === '[8,8]' && sp.note === 'per side', 'dead bug keeps its own 8/side target: ' + JSON.stringify(sp.reps) + sp.note);
await page.waitForTimeout(300);
await page.evaluate(() => { const c = [...document.querySelectorAll('section.card.ex')]; c[5].scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); document.querySelector('#toast')?.classList.remove('show'); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '35-side-plank-swap.png' });
await page.click('[data-act=swap][data-i="5"]');
await page.waitForSelector('.panel >> text=Coach Brooke swaps');
const back = await page.evaluate(() => [...document.querySelectorAll('.panel [data-act=doSwap]')].map(e => e.dataset.ex));
assert(JSON.stringify(back) === JSON.stringify(['plank', 'cable_crunch']), 'swap sheet offers the way back to plank + other Brooke swaps: ' + JSON.stringify(back));
await page.click('.panel [data-act=doSwap][data-ex=plank]');
const pk = await page.evaluate(() => window.__rep.state.active.exercises[5]);
assert(pk.exId === 'plank' && JSON.stringify(pk.reps) === '[30,45]' && !pk.swappedFrom, 'back to plank restores 30–45 s');
await page.evaluate(() => window.scrollTo(0, 0));
await page.click('[data-act=discard]');
// dialog auto-accepted by page.on('dialog')

// ---- v2.0: Upper B — two supersets (A1 lateral raise / A2 face pull, B1 overhead ext / B2 cable curl)
await page.waitForSelector('[data-act=choose]');
await page.click('[data-act=choose]');
await page.click('.picker [data-act=pick][data-w=U2]');
assert(JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.workout-card .exlist .exnum')].map(e => e.textContent))) === JSON.stringify(['1', '2', '3', 'A1', 'A2', 'B1', 'B2']), 'Upper B numbered 1–3 + A1/A2 + B1/B2');
await page.click('[data-act=precheck]');
await page.click('[data-act=pq][data-k=ate][data-v="1"]');
await page.click('[data-act=pq][data-k=water][data-v="1"]');
await page.click('[data-act=pq][data-k=ok][data-v="1"]');
await page.click('[data-act=start]');
await page.waitForSelector('.ssgroup[data-ss=B]');
assert((await page.locator('section.card.ex').count()) === 7, 'Upper B: 7 exercise cards');
assert(await page.locator('.ssgroup[data-ss=A] >> text=Cable Lateral Raise').count() && await page.locator('.ssgroup[data-ss=A] >> text=Cable Face Pull').count(), 'superset A = lateral raise + face pull');
assert(await page.locator('.ssgroup[data-ss=B] >> text=Overhead Cable Triceps Extension').count() && await page.locator('.ssgroup[data-ss=B] >> text=Cable Curl').count(), 'superset B = overhead ext + cable curl');
assert(await page.locator('section.card.ex').filter({ has: page.locator('h2', { hasText: /^Cable Fly$/ }) }).locator('.chip >> text=RIR 1–2').count(), 'isolation shows RIR 1–2');
assert(await page.locator('section.card.ex').filter({ has: page.locator('h2', { hasText: /^Incline Dumbbell Press$/ }) }).locator('.chip >> text=RIR 2').count(), 'compound shows RIR 2');
assert(await page.locator('.safety >> text=I feel dizzy').count(), 'dizzy stop on Upper B');
// A2 → back to A1 next set
await page.fill('input[data-i="4"][data-j="0"][data-f="weight"]', '40'); await page.fill('input[data-i="4"][data-j="0"][data-f="reps"]', '15');
await page.click('[data-act=toggleSet][data-i="4"][data-j="0"]');
await page.waitForSelector('#timer.show');
const ssB = await page.evaluate(() => ({ total: window.__rep.state.timer.total, label: document.querySelector('#timer .tlabel').textContent }));
assert(ssB.total === 60 && /A1 Cable Lateral Raise · set 1/.test(ssB.label), 'A2 face pull → 60 s → A1 lateral raise: ' + JSON.stringify(ssB));
await page.evaluate(() => { window.__rep.state.timer = null; window.__rep.render(); const g = document.querySelector('.ssgroup[data-ss=A]'); g.scrollIntoView({ block: 'start' }); window.scrollBy(0, -60); document.getElementById('toast')?.classList.remove('show'); document.getElementById('pr')?.classList.remove('show'); });
await page.waitForTimeout(400);
await page.screenshot({ path: SHOTS + '36-upper-b-supersets.png' });
await page.evaluate(() => window.scrollTo(0, 0));
await page.click('[data-act=discard]');

// ---- v2.0: deload prompt (bad sleep) → Start deload → early deload banner, 2 sets / same weight / RIR 3
await page.waitForSelector('.hero');
await page.evaluate(() => {
  const s = window.__rep.state; const k = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  window.__sleepStash = JSON.stringify({ t: s.daily[k(new Date())]?.sleep ?? null, dz: s.dizzyEvents });
  s.dizzyEvents = [];
  const d = new Date(); s.daily[k(d)] = { ...(s.daily[k(d)] || {}), sleep: 4.5 };
  s.settings.earlyDeload = null; s.settings.deloadDismissed = null; window.__rep.save(); window.__rep.render();
});
await page.waitForSelector('#deloadPrompt');
assert(await page.locator('#deloadPrompt >> text=Sleep has tanked').count(), 'deload prompt names the reason');
assert(await page.locator('#deloadPrompt [data-act=startDeload]').count() && await page.locator('#deloadPrompt [data-act=dismissDeload]').count(), 'Start deload + Not now');
await page.evaluate(() => { document.getElementById('deloadPrompt').scrollIntoView({ block: 'start' }); window.scrollBy(0, -12); });
await page.waitForTimeout(400);
await page.screenshot({ path: SHOTS + '38-deload-prompt.png' });
await page.click('#deloadPrompt [data-act=startDeload]');
await page.waitForSelector('.banner.deload >> text=Early deload');
assert(!(await page.locator('#deloadPrompt').count()), 'prompt hidden once the deload is on');
assert(await page.locator('.hero .chip >> text=DELOAD').count(), 'Today shows DELOAD week chip');
const dl0 = await page.evaluate(() => { const R = window.__rep; const w = R.state.program.workouts[0]; return { pw: R.programWeek(), sg: R.suggest(w.exercises[0], { deload: true }) }; });
assert(dl0.pw.early && dl0.sg.sets === 2 && /RIR 3/.test(dl0.sg.text), 'deload suggestion: 2 sets, RIR 3 ' + JSON.stringify(dl0.sg.text));
await page.evaluate(() => { document.querySelector('.banner.deload').scrollIntoView({ block: 'start' }); window.scrollBy(0, -80); document.getElementById('toast')?.classList.remove('show'); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '39-early-deload-on.png' });
// restore
await page.evaluate(() => {
  const s = window.__rep.state; const st = JSON.parse(window.__sleepStash); const k = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  s.daily[k(new Date())].sleep = st.t; s.dizzyEvents = st.dz; s.settings.earlyDeload = null; window.__rep.save(); window.__rep.render();
});

// Voice warn flag on timer
await page.evaluate(() => {
  window.__rep.state.timer = { end: Date.now() + 9500, total: 90, label: 'test', warned: false, fired: false };
  window.__rep.render();
});
await page.waitForTimeout(1200);
const warned = await page.evaluate(() => window.__rep.state.timer && window.__rep.state.timer.warned === true);
assert(warned, '10-second voice warning flag set on timer');
await page.evaluate(() => { window.__rep.state.timer = null; window.__rep.state.active = null; });


log('ok - v1.5 features covered');

// ---- v1.7 food tracker (past day, mocked network — do not touch today's protein totals)
await page.route(/(world|search)\.openfoodfacts\.org/, async route => {
  const url = route.request().url();
  if (/\/api\/v[02]\/product\//.test(url)) {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      status: 1,
      product: {
        code: '0041500112343',
        product_name: 'Chunk Light Tuna',
        brands: 'Test Brand',
        serving_size: '85 g',
        nutriments: { 'energy-kcal_100g': 116, proteins_100g: 26, fat_100g: 1, carbohydrates_100g: 0 },
      },
    }) });
    return;
  }
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    [url.includes('search.openfoodfacts.org') ? 'hits' : 'products']: [{
      code: '0123456789012',
      product_name: 'Quest Protein Bar',
      brands: 'Quest',
      serving_size: '60 g',
      nutriments: { 'energy-kcal_100g': 300, proteins_100g: 33, fat_100g: 12, carbohydrates_100g: 25 },
    }],
  }) });
});
await page.route('**/api.nal.usda.gov/**', async route => {
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    foods: [{ fdcId: 171077, description: 'Chicken, broiler, breast, meat only, cooked, roasted', foodNutrients: [
      { nutrientId: 1008, value: 165 }, { nutrientId: 1003, value: 31 }, { nutrientId: 1004, value: 3.6 }, { nutrientId: 1005, value: 0 },
    ] }],
  }) });
});

await page.click('.tabbar [data-tab=food]');
await page.evaluate(() => window.__rep.goFood('2026-11-01'));
await page.waitForSelector('.food-day');

// Log breakfast chicken from built-in list
await page.click('.meal[data-meal=breakfast] [data-act=foodSearch]');
await page.waitForSelector('#foodQ');
await page.click('.food-pick [data-act=foodPick][data-id=chicken-breast]');
await page.waitForSelector('[data-act=foodLog]');
await page.click('[data-act=foodLog]');
await page.waitForSelector('.meal[data-meal=breakfast] .food-entry:has-text("Chicken breast")');

// Search (mocked OFF + USDA)
await page.click('.meal[data-meal=lunch] [data-act=foodSearch]');
await page.waitForSelector('#foodQ');
await page.fill('#foodQ', 'quest');
await page.click('[data-act=foodDoSearch]');
await page.waitForSelector('.food-pick >> text=Quest Protein Bar');
assert(await page.locator('.food-pick >> text=Quest Protein Bar').count(), 'mocked OFF result appears');
assert(await page.locator('.food-pick >> text=Chicken, broiler').count(), 'mocked USDA result appears');
await page.waitForTimeout(2000);
await page.evaluate(() => document.querySelector('.panel')?.scrollTo?.(0, 0));
await page.screenshot({ path: SHOTS + '26-food-search.png' });
await page.click('.food-pick [data-act=foodPick]:has-text("Quest Protein Bar")');
await page.waitForSelector('[data-act=foodLog]');
await page.click('[data-act=foodLog]');

// Barcode type-in (camera is unavailable in this environment)
await page.click('.meal[data-meal=dinner] [data-act=foodSearch]');
await page.click('.panel [data-act=foodScan]');
await page.waitForSelector('#barcodeIn');
await page.fill('#barcodeIn', '0041500112343');
await page.click('[data-act=foodBarcodeGo]');
await page.waitForSelector('text=Chunk Light Tuna');
assert(await page.locator('#fGrams').count(), 'barcode lookup opens amount sheet');
await page.waitForTimeout(2000);
await page.screenshot({ path: SHOTS + '27-food-barcode-or-entry.png' });
await page.click('[data-act=foodLog]');

// Offline search shows Needs signal + builtin
await ctx.setOffline(true);
await page.click('.meal[data-meal=snacks] [data-act=foodSearch]');
await page.fill('#foodQ', 'rice');
await page.click('[data-act=foodDoSearch]');
await page.waitForSelector('text=Needs signal');
assert(await page.locator('.food-pick >> text=White rice').count(), 'builtin rice still shown offline');
await page.click('.panel [data-act=closeSheet]');
await ctx.setOffline(false);

// Fill a realistic cut day for the day screenshot (meals already have chicken / quest / tuna)
await page.evaluate(() => {
  const S = window.__rep.state;
  const k = '2026-11-01';
  const d = S.daily[k];
  const add = (meal, id, qty = 1) => {
    // already logged items stay; add extras by id if missing that meal+food
    const foods = {
      'eggs': { id: 'eggs', name: 'Eggs (3 large)', servingLabel: '3 large', servingGrams: 150, kcal: 210, protein: 18, fat: 15, carbs: 1 },
      'oats': { id: 'oats', name: 'Oats, dry', servingLabel: '½ cup', servingGrams: 40, kcal: 150, protein: 5, fat: 3, carbs: 27 },
      'rice': { id: 'rice', name: 'White rice, cooked', servingLabel: '1 cup', servingGrams: 158, kcal: 205, protein: 4, fat: 0, carbs: 45 },
      'broccoli': { id: 'broccoli', name: 'Broccoli, cooked', servingLabel: '1 cup', servingGrams: 156, kcal: 55, protein: 4, fat: 0, carbs: 11 },
      'salmon': { id: 'salmon', name: 'Salmon', servingLabel: '6 oz cooked', servingGrams: 170, kcal: 280, protein: 39, fat: 14, carbs: 0 },
      'potato': { id: 'potato', name: 'Potato, baked', servingLabel: '1 medium', servingGrams: 173, kcal: 160, protein: 4, fat: 0, carbs: 37 },
      'greek-yogurt': { id: 'greek-yogurt', name: 'Greek yogurt, nonfat', servingLabel: '1 cup', servingGrams: 170, kcal: 100, protein: 18, fat: 0, carbs: 6 },
    };
    const f = foods[id];
    d.foodLog.push({ id: id + '-' + meal, ts: Date.now(), meal, foodId: id, source: 'builtin', barcode: '', qty, grams: f.servingGrams * qty, servingGrams: f.servingGrams, servingLabel: f.servingLabel, name: f.name, kcal: f.kcal * qty, protein: f.protein * qty, fat: f.fat * qty, carbs: f.carbs * qty });
  };
  add('breakfast', 'eggs'); add('breakfast', 'oats');
  add('lunch', 'rice'); add('lunch', 'broccoli');
  add('dinner', 'salmon'); add('dinner', 'potato');
  add('snacks', 'greek-yogurt');
  window.__rep.render();
});
const foodDay = await page.evaluate(() => {
  const d = window.__rep.state.daily['2026-11-01'];
  return window.__rep.syncedTotals(d);
});
assert(foodDay.n >= 8, 'full day has many food items: ' + foodDay.n);
assert(foodDay.protein > 100, 'logged protein feeds daily total');
// protein on this past day should not have emptied today's log
const todayP = await page.evaluate(() => {
  const keys = Object.keys(window.__rep.state.daily).sort();
  const today = keys.filter(k => k !== '2026-11-01').at(-1);
  return window.__rep.state.daily[today].protein;
});
assert(todayP === 188, 'food logging on a past day did not change today protein (' + todayP + ')');

await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('.food-day')?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8); });
await page.waitForTimeout(2000);
await page.screenshot({ path: SHOTS + '25-food-day.png' });

// Saved meal + copy yesterday smoke
await page.click('[data-act=foodMeals]');
await page.click('[data-act=foodMealSave]');
await page.fill('#mealName', 'Cut day');
await page.click('[data-act=foodMealSaveGo]');
assert((await page.evaluate(() => window.__rep.state.savedMeals[0].name)) === 'Cut day', 'saved meal stored');

log('ok - v1.7 food tracker');

// ---- v1.8 home-screen shortcuts
await page.goto(APP_URL + '?go=weigh'); await page.waitForSelector('.hero');
assert((await page.evaluate(() => location.search + location.hash)) === '#progress', 'weigh shortcut opens Progress and cleans URL');
await page.goto(APP_URL + '?go=food'); await page.waitForSelector('.panel');
assert((await page.evaluate(() => location.hash)) === '#food' && await page.locator('.panel input').count(), 'food shortcut opens Food tab + search');
await page.click('.panel [data-act=closeSheet] >> nth=0').catch(() => {});
await page.goto(APP_URL + '?go=scan'); await page.waitForSelector('#scanMsg');
assert((await page.evaluate(() => location.search + location.hash)) === '#food', 'Scan food home-screen shortcut opens the scanner on the Food tab');
await page.click('.panel [data-act=closeSheet] >> nth=0').catch(() => {});
const man = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
assert(man.shortcuts.length === 4 && man.shortcuts[0].url === './?go=scan', 'manifest has 4 shortcuts (Scan food first)');

// ---- offline: service worker serves app shell
// reload once so the freshly-installed SW controls the page (fallback to goto if the reload stalls)
try { await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 }); }
catch { log('note - reload stalled, retrying via goto'); await page.goto(APP_URL, { waitUntil: 'domcontentloaded' }); }
await page.waitForFunction(() => navigator.serviceWorker.controller);
await ctx.setOffline(true); await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.tabbar');
log('ok - loads offline via service worker'); await ctx.setOffline(false);

// ---- v2.0.1: one-time setup on his phone (v2.0 data, no flag) -> Nov 13 baseline + plan starts Mon Nov 23
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('rep-workout.v1')); delete s.oneTime; s.settings.cycleStart = '2026-11-02'; s.active = null; const t = new Date(), k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; s.sessions = [{ id: 'mig-empty', source: 'migration', workoutId: 'U1', workoutName: 'Upper A', date: k, start: t.toISOString(), status: 'done', exercises: [] }]; Object.keys(s.daily).forEach(d => { s.daily[d].cls = false; }); s.daily[k] = { ...(s.daily[k] || {}), weight: 256 }; s.settings.earlyDeload = null; s.bodyweight = s.bodyweight.filter(b => b.date !== '2026-11-13' && b.date < '2026-11-13'); localStorage.setItem('rep-workout.v1', JSON.stringify(s)); });
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.hero');
const one = await page.evaluate(() => { const s = window.__rep.state, b = s.bodyweight.filter(x => x.date === '2026-11-13'); return { n: b.length, b: b[0], cs: s.settings.cycleStart, flag: !!s.oneTime.baseline20261113, saved: !!JSON.parse(localStorage.getItem('rep-workout.v1')).oneTime?.baseline20261113 }; });
assert(one.n === 1 && one.b.lb === 256 && one.b.bf === 39.6 && one.b.visceral === 21 && one.b.bmr === 1872 && one.b.baseline && one.cs === '2026-11-02' && one.flag && one.saved, 'one-time baseline applied; stale Nov 23 start not forced ' + JSON.stringify(one));
await page.click('.tabbar [data-tab=today]'); await page.waitForSelector('#planStart');
await page.evaluate(() => window.scrollTo(0, 0));
assert(await page.locator('#planStart >> text=Week 1 starts with your first workout').count(), 'Today: Week 1 starts with your first workout');
assert(!(await page.locator('text=/Week -/').count()), 'no negative week');
assert(!(await page.locator('#deloadPrompt, .deload-prompt').count()), 'no deload prompt before plan start');
assert((await page.evaluate(() => { const R = window.__rep, pw = R.programWeek(); return R.suggest(R.state.program.workouts[0].exercises[0], { deload: pw.deload }).sets; })) === 4, 'before plan start: workouts still suggested normally (bench 4 sets)');
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '40-today-plan-starts.png' });
// ---- v2.0.2: weigh-in only → Upper A is next and NOT done, no streak credit, no fake session
const v202 = await page.evaluate(() => ({ n: window.__rep.state.sessions.length, removed: window.__rep.state.oneTime.cleanupEmpty20261113?.removed, done: !!document.querySelector('.done-card'), w: document.querySelector('.workout-card h2')?.textContent, eb: document.querySelector('#wpEyebrow')?.textContent, chip: document.querySelector('.weekstrip')?.closest('section')?.querySelector('.chip')?.textContent, hits: document.querySelectorAll('.weekstrip .hit').length }));
assert(v202.n === 0 && JSON.stringify(v202.removed) === '["mig-empty"]', 'empty migration-made session cleaned up ' + JSON.stringify(v202));
assert(!v202.done && v202.w === 'Upper A' && v202.eb === 'First workout', 'Today: Upper A next, not done ' + JSON.stringify(v202));
assert(v202.hits === 0 && /^0\/\d+ days · 🔥 0 wk streak$/.test(v202.chip), 'weigh-in gives no streak credit ' + JSON.stringify(v202));
await page.evaluate(() => { document.querySelector('.workout-card').scrollIntoView({ block: 'start' }); window.scrollBy(0, -150); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '42-today-upper-a-not-done.png' });
await page.evaluate(() => window.scrollTo(0, 0));
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.hero');
assert((await page.evaluate(() => window.__rep.state.bodyweight.filter(x => x.date === '2026-11-13').length)) === 1, 'reload does not add a second baseline');
await page.click('.tabbar [data-tab=progress]');
await page.waitForSelector('#rescanCard');
const expectRescan = await page.evaluate(() => { const pad = n => String(n).padStart(2,'0'); const t = new Date(); const dt = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 28); dt.setDate(dt.getDate() + ((8 - dt.getDay()) % 7)); const WD = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']; return `${WD[dt.getDay()]} ${dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`; });
assert(await page.locator('#rescanCard >> text=Next Renpho rescan: ' + expectRescan).count(), 'Progress: next rescan ' + expectRescan + ' (4 weeks after week 1, preview)');
assert(await page.locator('#rescanCard >> text=/Baseline Fri Nov 13: 256 lb/').count(), 'Progress: baseline line');
await page.evaluate(() => { document.querySelector('#rescanCard').scrollIntoView({ block: 'start' }); window.scrollBy(0, -8); });
await page.waitForTimeout(300);
await page.screenshot({ path: SHOTS + '41-progress-baseline-rescan.png' });
log('ok - v2.0.1 one-time setup, plan-start chip, rescan card');
await page.click('.tabbar [data-tab=today]');


// ---- v2.0.3: week 1 starts with the first lift. Use a fixed clock so screenshots stay on Nov 27 / Nov 28.
{
  const ctx2 = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
  const p2 = await ctx2.newPage();
  await p2.clock.install({ time: new Date('2026-11-27T20:37:00-08:00') });
  await p2.goto(APP_URL, { waitUntil: 'domcontentloaded' });
  await p2.waitForSelector('.hero');
  await p2.evaluate(() => {
    const s = JSON.parse(JSON.stringify(window.__rep.state));
    s.sessions = []; s.active = null; s.settings.cycleStart = '2026-11-23'; s.settings.earlyDeload = null;
    s.daily = {}; s.bodyweight = s.bodyweight.filter(b => b.date === '2026-10-23' || b.date === '2026-11-13');
    if (!s.bodyweight.some(b => b.date === '2026-11-13')) s.bodyweight.push({ date: '2026-11-13', lb: 256, bf: 39.6, visceral: 21, skeletalMuscleLb: 99.4, fatFreeLb: 154.6, muscleLb: 147, bmr: 1872, source: 'renpho', baseline: true });
    localStorage.setItem('rep-workout.v1', JSON.stringify(s));
  });
  await p2.reload({ waitUntil: 'domcontentloaded' });
  await p2.waitForSelector('.hero');
  await p2.click('.tabbar [data-tab=today]');
  const before = await p2.evaluate(() => ({ chip: document.querySelector('#planStart')?.textContent, w: document.querySelector('.workout-card h2')?.textContent, eb: document.querySelector('#wpEyebrow')?.textContent, done: !!document.querySelector('.done-card'), cs: window.__rep.state.settings.cycleStart, n: window.__rep.state.sessions.length, pw: window.__rep.programWeek() }));
  assert(before.n === 0 && before.cs === '2026-11-23' && !before.done && before.w === 'Upper A' && before.chip === 'Week 1 starts with your first workout' && before.eb === 'First workout' && before.pw.week === 1 && before.pw.deload === false, 'Nov 27, no lifts: Week 1 + Upper A, not done ' + JSON.stringify(before));
  await p2.evaluate(() => window.scrollTo(0, 0));
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: SHOTS + '43-today-week1-upper-a.png' });
  // First set logged on Sat Nov 28 → cycleStart becomes Nov 28, week 1, rescan/deload follow
  await p2.clock.setFixedTime(new Date('2026-11-28T10:00:00-08:00'));
  await p2.evaluate(() => {
    const R = window.__rep;
    // Same order as the app: set cycleStart on the first logged set, then save the session.
    const started = R.maybeStartCycle(R.state, '2026-11-28');
    R.state.sessions = [{ id: 's-first', workoutId: 'U1', workoutName: 'Upper A', date: '2026-11-28', start: '2026-11-28T18:00:00.000Z', status: 'done', week: 1, cycle: 1, deload: false, exercises: [{ exId: 'bench_press', reps: [6, 8], sets: [{ weight: 185, reps: 8 }] }] }];
    R.save(); R.render();
    window.__started = started;
  });
  await p2.waitForSelector('.hero');
  const after = await p2.evaluate(() => ({ cs: window.__rep.state.settings.cycleStart, chip: [...document.querySelectorAll('.hero .chip')].map(e => e.textContent), done: document.querySelector('.done-card h2')?.textContent, pw: window.__rep.programWeek() }));
  assert(after.cs === '2026-11-28' && after.pw.week === 1 && after.pw.cycle === 1 && after.pw.deload === false && after.pw.notStarted !== true && after.chip.some(t => t.includes('Week 1 of 6')) && after.done && after.done.includes('Upper A'), 'Nov 28 first lift: week 1 starts that day ' + JSON.stringify(after));
  await p2.evaluate(() => window.scrollTo(0, 0));
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: SHOTS + '44-today-week1-started-nov28.png' });
  await p2.click('.tabbar [data-tab=progress]');
  await p2.waitForSelector('#rescanCard');
  assert(await p2.locator('#rescanCard >> text=Next Renpho rescan: Mon Dec 28').count(), 'Progress: rescan Mon Dec 28 (4 weeks after Nov 28)');
  await p2.evaluate(() => { document.querySelector('#rescanCard').scrollIntoView({ block: 'start' }); window.scrollBy(0, -8); });
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: SHOTS + '45-progress-rescan-dec28.png' });
  await p2.click('.tabbar [data-tab=settings]');
  await p2.waitForSelector('#cycleCard');
  const set = await p2.evaluate(() => ({ note: document.querySelector('#cycleCard p')?.textContent, val: document.querySelector('[data-change=cycleStart]')?.value }));
  assert(set.val === '2026-11-28' && /Week 6 deload starts Mon Dec 28/.test(set.note), 'Settings: Week 1 started Nov 28, deload Dec 28 ' + JSON.stringify(set));
  await p2.evaluate(() => { document.querySelector('#cycleCard').scrollIntoView({ block: 'start' }); window.scrollBy(0, -8); });
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: SHOTS + '46-settings-week1-nov28.png' });
  log('ok - v2.0.3 week 1 starts with the first lift, dates follow Nov 28');
  await ctx2.close();
}


// ---- v2.1.0: barcode food scanner — fake camera shows a Fairlife barcode; zxing (iPhone path) reads it.
{
  const { execFileSync } = await import('node:child_process');
  const clip = execFileSync('node', [new URL('./make-barcode-video.mjs', import.meta.url).pathname, '811620020398', '/tmp/rep-barcode.y4m']).toString().trim();
  const b2 = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${clip}`] });
  const c2 = await b2.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', permissions: ['camera'] });
  const q = await c2.newPage();
  const errs2 = []; q.on('pageerror', e => errs2.push(e.message));
  const FAIRLIFE = { code: '0811620020398', product_name: 'Chocolate Reduced Fat Ultra-Filtered Milk', brands: 'fairlife', serving_size: '1 bottle (396.893 g)', nutriments: { 'energy-kcal_serving': 250, proteins_serving: 23, carbohydrates_serving: 13, fat_serving: 9 } };
  let offLive = false;
  await q.route(/(world|search)\.openfoodfacts\.org/, async route => {
    const url = route.request().url();
    if (/\/api\/v[02]\/product\//.test(url)) {
      try { const r = await route.fetch({ timeout: 12000 }); const j = await r.json(); if (j && (j.status === 1 || /\/0?811620020398/.test(url) === false)) { offLive = offLive || j.status === 1; return route.fulfill({ response: r, json: j }); } } catch { }
      if (/\/0?811620020398\.json/.test(url)) return route.fulfill({ json: { status: 1, product: FAIRLIFE } });
      if (/\/0722252100900\.json/.test(url)) return route.fulfill({ json: { status: 1, product: { code: '0722252100900', product_name: 'Chocolate Chip Energy Bar', brands: 'CLIF', serving_size: '1 bar (68 g)', nutriments: { 'energy-kcal_serving': 250, proteins_serving: 10, carbohydrates_serving: 45, fat_serving: 5 } } } });
      return route.fulfill({ json: { status: 0 } });
    }
    return route.fulfill({ json: { products: [] } });
  });
  await q.route('**/api.nal.usda.gov/**', r => r.fulfill({ json: { foods: [] } }));
  await q.clock.install({ time: new Date('2026-11-29T12:30:00-08:00') });
  await q.goto(APP_URL, { waitUntil: 'domcontentloaded' }); await q.waitForSelector('.hero');
  await q.click('.tabbar [data-tab=food]'); await q.waitForSelector('.food-day');
  // 1) Scan with the camera (BarcodeDetector is missing on desktop Linux Chrome, like iPhone Safari → zxing)
  const hasBD = await q.evaluate(() => typeof BarcodeDetector !== 'undefined');
  await q.click('.meal[data-meal=breakfast] [data-act=foodSearch]'); await q.waitForSelector('.panel [data-act=foodScan]');
  await q.click('.panel [data-act=foodScan]');
  await q.waitForSelector('#scanVid');
  await q.waitForFunction(() => /Scanning|Got /.test(document.querySelector('#scanMsg')?.textContent || '') || !!document.querySelector('#fPer'), null, { timeout: 15000 });
  if (await q.locator('#scanVid').count()) { await q.waitForTimeout(150); await q.screenshot({ path: SHOTS + '48-scan-camera.png' }).catch(() => { }); }
  await q.waitForSelector('#fPer', { timeout: 20000 });
  const scanned = await q.evaluate(() => ({ name: document.querySelector('.panel h2')?.textContent, per: document.querySelector('#fPer')?.textContent, code: window.__rep && document.querySelector('.panel .muted.sm')?.textContent }));
  assert(/fairlife/i.test(scanned.name) && /250/.test(scanned.per) && /23/.test(scanned.per), `camera scan (${hasBD ? 'native' : 'zxing'}) → Fairlife lookup ` + JSON.stringify(scanned) + (offLive ? ' [live OFF]' : ' [fixture]'));
  // servings stepper: 2 bottles → 500 kcal, 46 g protein
  await q.click('[data-act=fQtyStep][data-d="0.5"]'); await q.click('[data-act=fQtyStep][data-d="0.5"]');
  const prev = await q.textContent('#fPreview');
  assert(/500/.test(prev) && /46/.test(prev), 'servings stepper scales the log ' + prev);
  await q.click('[data-act=fQtyStep][data-d="-0.5"]'); await q.click('[data-act=fQtyStep][data-d="-0.5"]');
  await q.waitForTimeout(250);
  await q.screenshot({ path: SHOTS + '49-product-result-fairlife.png' });
  await q.click('[data-act=foodLog]');
  await q.waitForSelector('.meal[data-meal=breakfast] .food-entry');
  // 2) Manual number entry: Clif bar
  await q.click('.meal[data-meal=snacks] [data-act=foodSearch]'); await q.click('.panel [data-act=foodScan]'); await q.waitForSelector('#barcodeIn');
  await q.fill('#barcodeIn', '0722252100901'); await q.click('[data-act=foodBarcodeGo]');
  assert(/doesn’t look right/.test(await q.textContent('#lookupMsg')) && await q.locator('#lookupMsg').isVisible(), 'typo barcode caught by check digit, message shown right under the box');
  await q.fill('#barcodeIn', '0722252100900'); await q.click('[data-act=foodBarcodeGo]');
  await q.waitForSelector('#fPer'); assert(/clif/i.test(await q.textContent('.panel h2')), 'manual barcode → Clif bar');
  await q.click('[data-act=foodLog]');
  // 3) Not found → quick add / label entry offered; label entry remembers the barcode
  await q.click('.meal[data-meal=lunch] [data-act=foodSearch]'); await q.click('.panel [data-act=foodScan]'); await q.waitForSelector('#barcodeIn');
  await q.fill('#barcodeIn', '96385074'); await q.click('[data-act=foodBarcodeGo]');
  await q.waitForSelector('[data-act=foodManualBarcode]');
  assert(await q.locator('.panel >> text=Quick add calories').count(), 'not found → quick add offered');
  await q.screenshot({ path: SHOTS + '50-barcode-not-found.png' });
  await q.click('[data-act=foodManualBarcode]');
  await q.fill('#mName', 'Deli turkey wrap'); await q.fill('#mGrams', '220'); await q.fill('#mKcal', '410'); await q.fill('#mP', '32'); await q.fill('#mF', '12'); await q.fill('#mC', '40');
  await q.click('[data-act=foodManualLog]');
  await q.click('.meal[data-meal=dinner] [data-act=foodSearch]'); await q.click('.panel [data-act=foodScan]'); await q.waitForSelector('#barcodeIn');
  await q.fill('#barcodeIn', '96385074'); await q.click('[data-act=foodBarcodeGo]');
  await q.waitForSelector('#fPer'); assert(/Deli turkey wrap/.test(await q.textContent('.panel h2')), 'label-entered barcode found next time (offline-capable)');
  await q.click('.panel [data-act=closeSheet]');
  // 4) Totals + protein tracker in sync (no double count with a manual protein entry)
  const tot = await q.evaluate(() => { const d = window.__rep.state.daily['2026-11-29']; const pIds = d.proteinLog.map(e => e.id); return { protein: d.protein, kcal: d.kcal, foods: d.foodLog.length, mirrored: d.foodLog.every(f => !(f.protein > 0) || pIds.includes(f.id)), saved: !!JSON.parse(localStorage.getItem('rep-workout.v1')).daily['2026-11-29'].foodLog.length }; });
  assert(tot.foods === 3 && tot.protein === 65 && tot.kcal === 910 && tot.mirrored && tot.saved, 'daily totals + protein tracker synced and saved ' + JSON.stringify(tot));
  await q.evaluate(() => window.scrollTo(0, 0));
  await q.waitForFunction(() => !document.querySelector('#toast.show'), null, { timeout: 5000 }).catch(() => { });
  await q.evaluate(() => { const el = document.querySelector('.food-day'); el?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8); });
  await q.waitForTimeout(300);
  await q.screenshot({ path: SHOTS + '47-food-day-totals.png' });
  // ---- v2.1.1: Food has its own tab; big Scan barcode at the top (no scrolling), meal by time of day
  await q.evaluate(() => window.scrollTo(0, 0)); await q.waitForTimeout(200);
  const cta = await q.locator('.scan-cta').boundingBox(); const nav = await q.locator('.tabbar').boundingBox();
  assert(cta && cta.y >= 0 && cta.y + cta.height <= nav.y && cta.height >= 56 && cta.width >= 340, 'big Scan barcode button visible at top of Food tab without scrolling ' + JSON.stringify(cta));
  const order = await q.evaluate(() => [...document.querySelectorAll('#view .scan-cta, #view .food-top, #view .food-day, #view .food-day .meal, #view .recent-saved')].map(e => e.className.split(' ').find(c => ['scan-cta', 'food-top', 'food-day', 'meal', 'recent-saved'].includes(c))));
  assert(JSON.stringify([...new Set(order)]) === JSON.stringify(['scan-cta', 'food-top', 'food-day', 'meal', 'recent-saved']), 'Food tab order: Scan → Search/Quick add → totals → meals → recent & saved ' + order.join(','));
  assert(await q.locator('.recent-saved >> text=Chocolate Reduced Fat').count(), 'recent foods listed on the Food tab');
  assert(/Adds to Lunch/.test(await q.textContent('.scan-note')), 'scan targets lunch at 12:30 PM');
  await q.screenshot({ path: SHOTS + '52-food-tab-scan.png' });
  await q.click('.scan-cta'); await q.waitForSelector('#fPer', { timeout: 20000 });
  assert((await q.inputValue('#fMeal')) === 'lunch', 'big Scan button → camera read → meal preset to Lunch (changeable)');
  await q.selectOption('#fMeal', 'snacks'); await q.click('.panel [data-act=closeSheet]');
  // Daily keeps a small summary row that taps through to Food; Recovery sits under Progress
  await q.click('.tabbar [data-tab=daily]'); await q.waitForSelector('.food-sum');
  assert(!(await q.locator('#view .food-day').count()) && /910/.test(await q.textContent('.food-sum')), 'Daily shows a food summary row, not the full food card');
  await q.click('.food-sum'); await q.waitForSelector('.scan-cta'); assert((await q.evaluate(() => location.hash)) === '#food', 'summary row → Food tab');
  assert((await q.locator('.tabbar button').count()) === 5 && JSON.stringify(await q.$$eval('.tabbar button', bs => bs.map(b => b.dataset.tab))) === JSON.stringify(['today', 'food', 'daily', 'progress', 'settings']), 'tab bar: Today · Food · Daily · Progress · Settings');
  await q.click('.tabbar [data-tab=progress]'); await q.click('.prog-seg [data-tab=recovery]'); await q.waitForSelector('.bodies');
  assert(await q.locator('.tabbar [data-tab=progress].on').count(), 'Recovery opens from Progress (tab stays lit)');
  // Today: small Scan food shortcut + food line
  await q.click('.tabbar [data-tab=today]'); await q.waitForSelector('.scan-today');
  await q.evaluate(() => { document.querySelector('#dayRow')?.scrollIntoView({ block: 'center' }); });
  await q.waitForTimeout(250);
  await q.screenshot({ path: SHOTS + '53-today-tabbar-scan-food.png' });
  await q.click('.scan-today'); await q.waitForSelector('#scanMsg'); await q.click('.panel [data-act=closeSheet]');
  log('ok - v2.1.1 Food tab + scan entry points');
  assert(errs2.length === 0, 'no page errors in scanner run ' + errs2.join(' | '));
  await b2.close();
  // 5) Camera denied → plain iPhone instructions + type-in still works
  const c3 = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
  await c3.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { const e = new Error('Permission denied'); e.name = 'NotAllowedError'; throw e; }; });
  const r3 = await c3.newPage();
  await r3.goto(APP_URL, { waitUntil: 'domcontentloaded' }); await r3.waitForSelector('.hero');
  await r3.click('.tabbar [data-tab=food]'); await r3.waitForSelector('.food-day');
  await r3.click('.meal[data-meal=breakfast] [data-act=foodSearch]'); await r3.click('.panel [data-act=foodScan]');
  await r3.waitForSelector('#scanMsg[data-kind=denied]');
  const denied = await r3.textContent('#scanMsg');
  assert(/Settings → Apps → Safari → Camera/.test(denied) && await r3.locator('#barcodeIn').isVisible(), 'camera denied → iPhone settings tip + type-in field');
  await r3.waitForTimeout(250);
  await r3.screenshot({ path: SHOTS + '51-camera-denied-iphone.png' });
  await c3.close();
  log('ok - v2.1.0 barcode scanner: camera scan, manual entry, not found, denied, totals');
}


// ---- v2.2.0: sync between phones via a secret GitHub gist (GitHub API mocked in-process, two phones = two contexts)
{
  const TOKEN = 'ghp_e2eTestToken1234567890abcdefABCDEF';
  const gh = { gists: {}, n: 0, calls: [] };
  const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, X-OAuth-Scopes, X-RateLimit-Remaining', 'content-type': 'application/json' };
  const handler = async route => {
    const req = route.request(); const url = new URL(req.url()); const m = req.method();
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': 'Authorization, Content-Type, If-None-Match, Accept', 'access-control-allow-methods': 'GET, POST, PATCH' } });
    const auth = req.headers()['authorization'] || '';
    gh.calls.push(`${m} ${url.pathname}`);
    if (auth !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, headers: cors, body: '{"message":"Bad credentials"}' });
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    const view = g => ({ id: g.id, description: g.description, public: g.public, updated_at: `2026-11-29T00:00:${String(g.v).padStart(2, '0')}Z`, files: { 'rep-sync.json': { filename: 'rep-sync.json', truncated: false, content: g.content, raw_url: `https://gist.githubusercontent.com/raw/${g.id}` } } });
    const etag = g => `W/"${g.id}-${g.v}"`;
    if (url.pathname === '/user') return route.fulfill({ status: 200, headers: { ...cors, 'x-oauth-scopes': 'gist' }, body: '{"login":"marquanmcqueen411-cpu"}' });
    if (url.pathname === '/gists' && m === 'GET') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(Object.values(gh.gists).map(view)) });
    if (url.pathname === '/gists' && m === 'POST') { const id = 'gist' + (++gh.n); gh.gists[id] = { id, description: body.description, public: body.public, content: body.files['rep-sync.json'].content, v: 1 }; return route.fulfill({ status: 201, headers: { ...cors, etag: etag(gh.gists[id]) }, body: JSON.stringify(view(gh.gists[id])) }); }
    const g = gh.gists[url.pathname.split('/')[2]];
    if (!g) return route.fulfill({ status: 404, headers: cors, body: '{}' });
    if (m === 'GET') { if (req.headers()['if-none-match'] === etag(g)) return route.fulfill({ status: 304, headers: { ...cors, etag: etag(g) } }); return route.fulfill({ status: 200, headers: { ...cors, etag: etag(g) }, body: JSON.stringify(view(g)) }); }
    if (m === 'PATCH') { g.content = body.files['rep-sync.json'].content; g.v++; return route.fulfill({ status: 200, headers: { ...cors, etag: etag(g) }, body: JSON.stringify(view(g)) }); }
    return route.fulfill({ status: 400, headers: cors, body: '{}' });
  };
  const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  const AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  async function phoneCtx(ua) {
    const c = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', userAgent: ua });
    await c.route('**/api.github.com/**', handler);
    const pg = await c.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    pg.on('console', msg => { if (msg.type() === 'error' && !/compute-pressure|401|Failed to load resource/.test(msg.text())) errs.push(msg.text()); });
    pg.on('dialog', d => d.accept().catch(() => {}));
    await pg.goto(APP_URL, { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('.hero');
    return { c, pg, errs };
  }
  // Keep the in-memory state aligned with storage if the startup milestone check saves before reload.
  const seed = async (pg, fn) => {
    await pg.evaluate(`${fn}; Object.assign(window.__rep.state, JSON.parse(localStorage.getItem('rep-workout.v1')))`);
    await pg.reload({ waitUntil: 'domcontentloaded' });
    await pg.waitForSelector('.hero');
  };
  const sess = (id, date, w) => ({ id, workoutId: 'upperA', workoutName: 'Upper A', date, start: `${date}T17:00:00.000Z`, end: `${date}T18:05:00.000Z`, status: 'done', exercises: [{ exId: 'bench', reps: [6, 8], sets: [{ weight: w, reps: 8, rir: 2 }, { weight: w, reps: 7, rir: 2 }] }] });
  // iPhone: today's workout is only here
  const A = await phoneCtx(IOS);
  await seed(A.pg, `(() => { const s = JSON.parse(localStorage.getItem('rep-workout.v1')) || JSON.parse(JSON.stringify(window.__rep.state)); s.sessions = [${JSON.stringify(sess('ios-upperA', '2026-11-29', 185))}]; s.settings.cycleStart = '2026-11-29'; localStorage.setItem('rep-workout.v1', JSON.stringify(s)); })()`);
  await A.pg.click('.tabbar [data-tab=settings]'); await A.pg.waitForSelector('#syncCard');
  assert(/Not connected/.test(await A.pg.textContent('#syncStatus')) && (await A.pg.getAttribute('#syncToken', 'type')) === 'password', 'Sync card: off, masked token field');
  assert((await A.pg.getAttribute('#syncTokenLink', 'href')) === 'https://github.com/settings/tokens/new?scopes=gist&description=Rep%20sync', 'Create token opens GitHub with only the gist scope');
  await A.pg.evaluate(() => document.querySelector('#syncCard').scrollIntoView({ block: 'start' })); await A.pg.evaluate(() => window.scrollBy(0, -10)); await A.pg.waitForTimeout(200);
  await A.pg.screenshot({ path: SHOTS + '54-sync-card-off.png' });
  // wrong token → plain words
  await A.pg.fill('#syncToken', 'ghp_wrong'); await A.pg.click('[data-act=syncConnect]');
  await A.pg.waitForFunction(() => /didn’t accept that token/.test(document.querySelector('#syncStatus')?.textContent || ''));
  assert(!Object.keys(gh.gists).length, 'bad token → clear error, nothing created');
  // connect for real
  await A.pg.fill('#syncToken', TOKEN); await A.pg.click('[data-act=syncConnect]');
  await A.pg.waitForFunction(() => /Synced/.test(document.querySelector('#syncStatus')?.textContent || ''), null, { timeout: 15000 });
  const g1 = Object.values(gh.gists);
  assert(g1.length === 1 && g1[0].public === false && g1[0].description === 'Rep sync' && JSON.parse(g1[0].content).records['s:ios-upperA'], 'Connect creates ONE secret "Rep sync" gist and uploads today\'s iPhone workout');
  const leak = await A.pg.evaluate(t => { const s = localStorage.getItem('rep-workout.v1'); return { inState: s.includes(t), snap: !!localStorage.getItem('rep-sync.presync-backup'), field: document.querySelector('#syncToken')?.value || '' }; }, TOKEN);
  assert(!leak.inState && !g1[0].content.includes(TOKEN) && leak.snap && !leak.field, 'token not in app data/backups/gist, pre-sync safety copy saved');
  // Android: has a weigh-in and a food the iPhone doesn't
  const B = await phoneCtx(AND);
  await seed(B.pg, `(() => { const s = JSON.parse(localStorage.getItem('rep-workout.v1')) || JSON.parse(JSON.stringify(window.__rep.state)); s.bodyweight.push({ date: '2026-11-28', lb: 254.6 }); s.daily['2026-11-28'] = { protein: 30, kcal: 400, fat: 5, carbs: 20, waterOz: 32, sleep: 7, steps: 6200, dizzy: null, dizzyNote: '', cls: false, supps: {}, foodLog: [{ id: 'and-f1', ts: '2026-11-28T20:00:00.000Z', meal: 'dinner', name: 'Chicken bowl', qty: 1, grams: 300, servingGrams: 300, kcal: 400, protein: 30, fat: 5, carbs: 20, source: 'manual' }], proteinLog: [{ id: 'and-f1', ts: '2026-11-28T20:00:00.000Z', g: 30, label: 'Chicken bowl', fromFood: true }] }; localStorage.setItem('rep-workout.v1', JSON.stringify(s)); })()`);
  await B.pg.click('.tabbar [data-tab=settings]'); await B.pg.fill('#syncToken', TOKEN); await B.pg.click('[data-act=syncConnect]');
  await B.pg.waitForFunction(() => /Synced/.test(document.querySelector('#syncStatus')?.textContent || ''), null, { timeout: 15000 });
  const bState = await B.pg.evaluate(() => { const s = window.__rep.state; return { sessions: s.sessions.map(x => x.id), bw: s.bodyweight.some(b => b.date === '2026-11-28'), food: s.daily['2026-11-28']?.foodLog.length, cycle: s.settings.cycleStart }; });
  assert(Object.keys(gh.gists).length === 1 && bState.sessions.includes('ios-upperA') && bState.bw && bState.food === 1 && bState.cycle === '2026-11-29', 'Android connect finds the same gist and merges (keeps its own data + gets the iPhone workout, week 1 = Nov 29) ' + JSON.stringify(bState));
  // iPhone picks up the Android data
  await A.pg.click('[data-act=syncNow]');
  await A.pg.waitForFunction(() => window.__rep.state.daily['2026-11-28']?.foodLog?.length === 1, null, { timeout: 15000 });
  const aState = await A.pg.evaluate(() => ({ bw: window.__rep.state.bodyweight.some(b => b.date === '2026-11-28' && b.lb === 254.6), p: window.__rep.state.daily['2026-11-28'].protein, s: window.__rep.state.sessions.length }));
  assert(aState.bw && aState.p === 30 && aState.s === 1, 'iPhone gets the Android weigh-in + food (protein 30 g, not doubled) ' + JSON.stringify(aState));
  await A.pg.evaluate(() => window.scrollTo(0, 0)); await A.pg.click('.tabbar [data-tab=settings]');
  await A.pg.evaluate(() => document.querySelector('#syncCard').scrollIntoView({ block: 'start' })); await A.pg.evaluate(() => window.scrollBy(0, -10)); await A.pg.waitForTimeout(400);
  await A.pg.waitForFunction(() => !document.querySelector('#toast.show'), null, { timeout: 5000 }).catch(() => {}); await A.pg.waitForTimeout(300);
  await A.pg.evaluate(() => { const t = document.querySelector('#toast'); t.classList.remove('show'); t.style.visibility = 'hidden'; }); await A.pg.waitForTimeout(350);
  await A.pg.screenshot({ path: SHOTS + '55-sync-card-synced.png' });
  await A.pg.evaluate(() => { document.querySelector('#toast').style.visibility = ''; });
  // delete on Android (auto sync after ~5 s), iPhone sees it gone
  await B.pg.evaluate(() => window.__rep.goFood('2026-11-28')); await B.pg.waitForSelector('.food-entry');
  const n0 = gh.calls.filter(c => c.startsWith('PATCH')).length;
  await B.pg.click('.food-entry [data-act=delFood]');
  await B.pg.waitForFunction(() => !window.__rep.state.daily['2026-11-28'].foodLog.length);
  const t0 = Date.now(); while (gh.calls.filter(c => c.startsWith('PATCH')).length === n0 && Date.now() - t0 < 15000) await B.pg.waitForTimeout(250);
  assert(gh.calls.filter(c => c.startsWith('PATCH')).length > n0, `auto sync pushed the delete ~${Math.round((Date.now() - t0) / 1000)} s after logging`);
  await A.pg.click('[data-act=syncNow]');
  await A.pg.waitForFunction(() => !window.__rep.state.daily['2026-11-28'].foodLog.length, null, { timeout: 15000 });
  assert(JSON.parse(Object.values(gh.gists)[0].content).tombs['fl:2026-11-28:and-f1'], 'delete synced as a tombstone (does not come back)');
  // v2.2.4: tirzepatide shot logged on the iPhone mid-workout auto-syncs (no Sync now tap) → Android; delete comes back
  {
    const patches = () => gh.calls.filter(c => c.startsWith('PATCH')).length;
    await A.pg.evaluate(() => { const s = window.__rep.state; const d = new Date(); const z = n => String(n).padStart(2, '0'); const today = `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`; s.active = { id: 'sAct', workoutId: 'upperA', workoutName: 'Upper A', start: new Date().toISOString(), date: today, week: 1, cycle: 1, deload: false, badDay: false, paused: false, dizzy: false, precheck: {}, exercises: [] }; window.__rep.save(); });
    await A.pg.evaluate(() => window.__rep.goDaily('2026-11-29')); await A.pg.waitForSelector('.inj [data-act=logInj]');
    const p0 = patches();
    await A.pg.click('.inj [data-act=logInj]');
    await A.pg.waitForFunction(() => window.__rep.state.injections.length === 1);
    const t0 = Date.now(); while (patches() === p0 && Date.now() - t0 < 15000) await A.pg.waitForTimeout(200);
    assert(patches() > p0, `iPhone pushed the shot by itself during a workout (~${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    const shotId = await A.pg.evaluate(() => window.__rep.state.injections[0].id);
    assert(JSON.parse(Object.values(gh.gists)[0].content).records['inj:' + shotId], 'shot record in the sync file');
    // Android: app comes back to the front (no Sync now tap)
    await B.pg.evaluate(() => window.__rep.goDaily('2026-11-29'));
    await B.pg.evaluate(() => window.dispatchEvent(new Event('focus')));
    await B.pg.waitForFunction(id => window.__rep.state.injections.some(i => i.id === id), shotId, { timeout: 15000 });
    await B.pg.waitForFunction(() => /Done this week/.test(document.querySelector('.inj')?.textContent || ''), null, { timeout: 5000 });
    // delete on Android → iPhone (still mid-workout) loses it, workout untouched
    const p1 = patches();
    await B.pg.click('.inj [data-act=delInj]');
    await B.pg.waitForFunction(() => !window.__rep.state.injections.length);
    const t1 = Date.now(); while (patches() === p1 && Date.now() - t1 < 15000) await B.pg.waitForTimeout(200);
    assert(patches() > p1, 'Android pushed the delete by itself');
    await A.pg.evaluate(() => window.dispatchEvent(new Event('focus')));
    await A.pg.waitForFunction(() => !window.__rep.state.injections.length, null, { timeout: 15000 });
    const act = await A.pg.evaluate(() => window.__rep.state.active?.id);
    assert(act === 'sAct', 'in-progress workout kept through the sync');
    assert(JSON.parse(Object.values(gh.gists)[0].content).tombs['inj:' + shotId], 'shot delete is a tombstone');
    await A.pg.evaluate(() => { window.__rep.state.active = null; window.__rep.save(); window.__rep.render(); });
    log('ok - v2.2.4 shot log syncs both ways on its own (mid-workout, no Sync now), delete propagates');
  }
  // disconnect keeps the data
  await B.pg.click('.tabbar [data-tab=settings]'); await B.pg.click('[data-act=syncDisconnect]'); await B.pg.waitForSelector('#syncToken');
  assert(await B.pg.evaluate(() => window.__rep.state.sessions.length === 1 && !localStorage.getItem('rep-sync.token')), 'Disconnect forgets the token, keeps the data');
  assert(A.errs.length === 0 && B.errs.length === 0, 'no page errors in sync run ' + [...A.errs, ...B.errs].join(' | '));
  await A.c.close(); await B.c.close();
  log('ok - v2.2.0 sync: connect, merge both phones, delete tombstones, errors, disconnect');
}

// ---- clear sample data
await page.evaluate(() => { localStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.hero');
const fresh = await page.evaluate(() => ({ s: window.__rep.state.sessions.length, bw: window.__rep.state.bodyweight, sup: window.__rep.state.supplements, inj: window.__rep.state.injections.length }));
assert(JSON.stringify(fresh.sup.map(x => x.name)) === JSON.stringify(['Creatine 3–5 g (daily, rest days too)', 'Vitamin D3 + K (with food that has some fat)', 'Omega-3 fish oil (with food)', 'Beet root powder', 'Pre-lift carb + protein meal + electrolytes', 'L-citrulline', 'Protein shake', 'Zinc', 'Magnesium glycinate']) && !fresh.sup.some(x => x.example) && fresh.inj === 0, 'fresh state: approved 8-item supplement schedule (no examples), no injections');
assert(fresh.s === 0 && fresh.bw.some(b => b.lb === 255 && b.date === '2026-10-23') && fresh.bw.some(b => b.date === '2026-11-13' && b.baseline && b.lb === 256), 'fresh state after clear: seed weigh-in + Nov 13 baseline');
await page.evaluate(() => localStorage.clear());

assert(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
// v2.3.0 two-phone journey (iPhone WebKit + Android Chromium, mocked gist) + iPhone WebKit regressions
{
  const { execFileSync } = await import('node:child_process');
  const { webkit } = await import('playwright-core');
  const { existsSync } = await import('node:fs');
  execFileSync('node', [new URL('./e2e-adaptive.mjs', import.meta.url).pathname, APP_URL], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-v230.mjs', import.meta.url).pathname, APP_URL], { stdio: 'inherit' });
  if (existsSync(webkit.executablePath())) execFileSync('node', [new URL('./e2e-webkit.mjs', import.meta.url).pathname, APP_URL], { stdio: 'inherit' });
  else log('skip - WebKit not installed (npx playwright-core install webkit)');
  execFileSync('node', [new URL('./build.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-plan-builder.mjs', import.meta.url).pathname, APP_URL], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-garmin.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-garmin-auto.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-milestones.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-v290.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-v2100.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-v2101.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-v2120.mjs', import.meta.url).pathname, APP_URL], { stdio: 'inherit' }); // v2.12.0 function checklist (needs dist/ at APP_URL)
  execFileSync('node', [new URL('./e2e-tester.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-update.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-v2130.mjs', import.meta.url).pathname], { stdio: 'inherit' });
  execFileSync('node', [new URL('./e2e-v2131.mjs', import.meta.url).pathname], { stdio: 'inherit' });
}
console.log('\nE2E PASSED');
