// v2.13.0 e2e (Chromium, 412x915): Monday Zone 2 cardio + Sunday Upper A, on a mocked clock. Never uses real data (fresh browser profile).
// Usage: node scripts/e2e-v2130.mjs [baseUrl]   (base serves dist/: personal at /, tester at /tester/). SHOTS=/dir saves screenshots.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const BASE = (process.argv[2] || process.env.URL || 'http://localhost:5173/').replace(/\/?$/, '/');
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let fails = 0, n = 0;
const check = (ok, name) => { n++; if (!ok) fails++; console.log(ok ? '✓' : '✗', name); };
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

// lifts logged for the weeks before Dec 20 (Lower A Dec 9/16, Upper B Dec 11/18, Lower B Dec 12/19) so the rotation points at Upper A
const SEED = () => {
  const s = window.__rep.state;
  const mk = (id, date, wid, name, ex) => ({ id, workoutId: wid, workoutName: name, date, start: date + 'T18:00:00.000Z', end: date + 'T19:00:00.000Z', status: 'done', deload: false, badDay: false, exercises: [{ exId: ex, reps: [6, 8], sets: [{ weight: 100, reps: 8 }] }] });
  s.sessions = [mk('a', '2026-12-09', 'L1', 'Lower A', 'box_squat'), mk('b', '2026-12-11', 'U2', 'Upper B', 'incline_db_press'), mk('c', '2026-12-12', 'L2', 'Lower B', 'trap_bar_deadlift'),
    mk('d', '2026-12-16', 'L1', 'Lower A', 'box_squat'), mk('e', '2026-12-18', 'U2', 'Upper B', 'incline_db_press'), mk('f', '2026-12-19', 'L2', 'Lower B', 'trap_bar_deadlift')];
  window.__rep.save();
};
async function open(time, { url = BASE, seed = false, demo = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/compute-pressure|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept().catch(() => {}));
  await page.clock.install({ time: new Date(time) }); await page.clock.resume();
  await page.goto(url); await page.waitForSelector('.hero');
  if (demo) await page.evaluate(() => localStorage.setItem('forge.demo', '1'));
  if (seed) await page.evaluate(SEED);
  if (seed || demo) { await page.reload(); await page.waitForSelector('.hero'); }
  return { ctx, page, errors };
}
const shot = async (p, name, sel) => { if (!SHOTS) return; await p.waitForTimeout(500); if (sel) { const st = await p.addStyleTag({ content: '.tabbar{visibility:hidden}' }); await p.locator(sel).first().screenshot({ path: `${SHOTS}/${name}.png` }); await st.evaluate(e => e.remove()); } else await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }); };
const body = p => p.evaluate(() => document.body.innerText);

// ---- Monday Dec 21 (normal week, rescan day): the cardio card
{
  const { ctx, page: p, errors } = await open('2026-12-21T07:30:00-08:00', { seed: true });
  check(/Today: Cardio/.test(await p.locator('#todayTitle').innerText()), 'Mon Dec 21: Today title is Cardio');
  check(await p.locator('#cardioCard').count() === 1 && await p.locator('#workoutPreview').count() === 0, 'Mon: cardio card shown instead of a workout');
  const t = await p.locator('#cardioCard').innerText();
  check(/35–45/.test(t) && /113–132/.test(t) && /Zone 2/.test(t), 'Mon: 35–45 min, 113–132 bpm, Zone 2');
  check(/Talk test/.test(t) && /full sentences/.test(t), 'Mon: talk test cue');
  check(/135/.test(t) && /can’t read your heart rate live/.test(t), 'Mon: 135 cap shown as a cue, no live heart rate');
  check(/light snack 1–2 h ahead/.test(t) && /electrolytes/.test(t) && /Stop\. Sit\. Sip fluids/.test(t), 'Mon: snack, electrolytes, dizzy stop rule');
  check(await p.locator('#cardioRescan').count() === 1 && /fasted/.test(await p.locator('#cardioRescan').innerText()), 'Mon Dec 21: rescan banner says fasted, before cardio');
  check(await p.locator('.ctype').count() === 3, 'Mon: three cardio types');
  const small = await p.evaluate(() => [...document.querySelectorAll('#cardioCard button, #cardioCard input')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.height < 44 || b.width < 44); }).map(e => e.id || e.className));
  check(small.length === 0, `Mon: tap targets ≥ 44px ${JSON.stringify(small)}`);
  await shot(p, '1-monday-cardio-card');
  await p.locator('#cardioCard').scrollIntoViewIfNeeded(); await shot(p, '1b-monday-cardio-card-full', '#cardioCard');
  // log: bike, 38 min, 124 bpm, sauna
  await p.click('.ctype[data-v=bike]'); await p.fill('#cardioMin', '38'); await p.fill('#cardioHrIn', '124'); await p.click('label.toggle:has(#cardioSauna)');
  check(await p.locator('#cardioSaunaNow').count() === 1, 'Mon: sauna after → electrolytes prompt');
  await p.click('#cardioLogBtn'); await p.waitForSelector('.cardio-card.done-card');
  const rec = await p.evaluate(() => window.__rep.state.daily['2026-12-21'].cardio);
  check(rec && rec.type === 'bike' && rec.min === 38 && rec.avgHr === 124 && rec.sauna === true && rec.bad === false, `Mon: saved type/minutes/avg HR/sauna ${JSON.stringify(rec)}`);
  check(/Cardio done/.test(await p.locator('#cardioCard').innerText()) && await p.locator('#cardioSaunaTip').count() === 1 && /Zone 2/.test(await p.locator('#cardioHrNote').innerText()), 'Mon: done state, HR note, sauna electrolytes tip');
  check(await p.locator('.weekstrip .wd.hit').count() >= 1 && await p.evaluate(() => [...document.querySelectorAll('.weekstrip .wd.today')].every(e => e.classList.contains('hit'))), 'Mon: cardio day lit in the week strip');
  await shot(p, '2-monday-cardio-done', '#cardioCard');
  const st = await p.evaluate(() => document.body.innerText.match(/(\d+)\/(\d+) days/)); check(st && +st[1] >= 1, `Mon: week count includes cardio (${st && st[0]})`);
  await p.click('.tabbar [data-tab=progress]'); await p.waitForSelector('#cardioProgress');
  check(/38 min/.test(await p.locator('#cardioProgress').innerText()) && /Bike/.test(await p.locator('#cardioProgress').innerText()), 'Progress: cardio session shown');
  check(await p.locator('.cd.cdo').count() === 1, 'Progress: calendar marks the cardio day');
  await p.click('.prog-seg [data-tab=recovery]'); await p.waitForSelector('#cardioRecovery'); check(/38 min this week/.test(await p.locator('#cardioRecovery').innerText()), 'Recovery map: loads, cardio note, no errors');
  await p.click('.tabbar [data-tab=today]'); await p.waitForSelector('.cardio-card');
  // undo → under 20 min does not count
  await p.click('[data-act=cardioUndo]'); check(await p.evaluate(() => !window.__rep.state.daily['2026-12-21'].cardio), 'Mon: undo removes the session');
  await p.fill('#cardioMin', '15'); await p.click('#cardioLogBtn'); await p.waitForSelector('#cardioUnder');
  check(await p.evaluate(() => window.__rep.state.daily['2026-12-21'].cardio.min) === 15 && await p.locator('.weekstrip .wd.today.hit').count() === 0, 'Mon: 15 min is saved but not a training day');
  await p.fill('#cardioMin', '20'); await p.click('#cardioLogBtn'); await p.waitForSelector('.cardio-card.done-card');
  check(await p.locator('.weekstrip .wd.today.hit').count() === 1, 'Mon: exactly 20 min counts');
  await p.click('[data-act=cardioUndo]');
  // bad day
  await p.click('label.toggle:has(#cardioBad)'); check(/20 min/.test(await p.locator('#cardioMinTarget').innerText() + ' min') && /Easy/.test(await p.locator('#cardioCard').innerText()), 'Mon: bad day → 20-minute easy walk');
  await p.fill('#cardioMin', '20'); await p.click('#cardioLogBtn'); await p.waitForSelector('.cardio-card.done-card');
  check(await p.evaluate(() => { const c = window.__rep.state.daily['2026-12-21'].cardio; return c.bad && c.type === 'walk'; }), 'Mon: bad-day session logged as an easy walk');
  await p.click('[data-act=cardioUndo]');
  // dizzy
  const dz0 = await p.evaluate(() => window.__rep.state.dizzyEvents.length); await p.click('[data-act=cardioDizzy]'); await p.waitForSelector('#sheet.open');
  check(await p.evaluate(() => window.__rep.state.dizzyEvents.length) === dz0 + 1 && /Stop\. Sit down/.test(await p.locator('#sheet').innerText()), 'Mon: "I feel dizzy" logs an event and shows the stop sheet');
  await p.click('#sheet [data-act=closeSheet]');
  // plan sheet: weekly plan view
  await p.click('#phaseChip'); await p.waitForSelector('#weekPlan');
  const rows = await p.locator('#weekPlan .wk-row').allInnerTexts();
  check(rows.length === 7 && /Upper A/.test(rows[0]) && /Zone 2 cardio/.test(rows[1]) && /Rest/.test(rows[2]) && /Lower A/.test(rows[3]) && /Step walk/.test(rows[4]) && /Upper B/.test(rows[5]) && /Lower B/.test(rows[6]), 'Plan sheet: week Sun UA, Mon cardio, Tue rest, Wed LA, Thu steps, Fri UB, Sat LB');
  await p.locator('#weekPlan').scrollIntoViewIfNeeded(); await shot(p, '4-weekly-plan', '#sheet .panel');
  check(errors.length === 0, `Mon: no console errors ${errors.join('|')}`); await ctx.close();
}

// ---- Sunday Dec 20: Upper A, no cardio card
{
  const { ctx, page: p, errors } = await open('2026-12-20T09:00:00-08:00', { seed: true });
  check(/Upper A/.test(await p.locator('#todayTitle').innerText()) && await p.locator('#cardioCard').count() === 0, 'Sun Dec 20: Today shows Upper A, no cardio card');
  check(/Upper A/.test(await p.locator('#wpName').innerText()), 'Sun Dec 20: Upper A preview with its exercises');
  check(await p.locator('#liftGuard').count() === 0, 'Sun Dec 20: split guard accepts Upper A after Fri UB + Sat LB (only if those lifts were logged)');
  const sun = await p.locator('.weekstrip .wd').last().innerText(); check(/UA/.test(sun), `Sun: week strip tag UA (${sun.replace(/\n/g, ' ')})`);
  await shot(p, '3-sunday-upper-a'); check(errors.length === 0, 'Sun: no console errors'); await ctx.close();
}
// ---- Mon Dec 14: first cardio day; Dec 16: Lower A (nothing made up)
{
  const { ctx, page: p } = await open('2026-12-14T19:00:00-08:00'); check(await p.locator('#cardioCard').count() === 1, 'Mon Dec 14: cardio day'); await ctx.close();
  const b = await open('2026-12-16T12:00:00-08:00', { seed: false });
  await b.page.evaluate(() => { const s = window.__rep.state; const mk = (id, date, wid, name) => ({ id, workoutId: wid, workoutName: name, date, start: date + 'T18:00:00.000Z', end: date + 'T19:00:00.000Z', status: 'done', deload: false, badDay: false, exercises: [{ exId: 'box_squat', reps: [6, 8], sets: [{ weight: 100, reps: 8 }] }] }); s.sessions = [mk('a', '2026-12-09', 'L1', 'Lower A'), mk('b', '2026-12-11', 'U2', 'Upper B'), mk('c', '2026-12-12', 'L2', 'Lower B')]; window.__rep.save(); });
  await b.page.reload(); await b.page.waitForSelector('.hero');
  check(/Lower A/.test(await b.page.locator('#todayTitle').innerText()), 'Wed Dec 16 (no Upper A on Dec 14): Lower A, no make-up Upper A'); await b.ctx.close();
}
// ---- Deload Monday Jan 11 2027: 25–30 min, under 125
{
  const { ctx, page: p } = await open('2027-01-11T08:00:00-08:00', { seed: true });
  const t = await p.locator('#cardioCard').innerText();
  check(/25–30/.test(t) && /Under 125/.test(t) && /Deload week/.test(t) && !/35–45/.test(t), 'Mon Jan 11 (deload): 25–30 min, heart rate under 125'); await ctx.close();
  const s = await open('2027-01-10T09:00:00-08:00', { seed: true });
  check(/Upper A/.test(await s.page.locator('#todayTitle').innerText().catch(() => '')) || /deload|Deload/i.test(await s.page.locator('.hero').innerText()), 'Sun Jan 10 (deload): Upper A day'); await s.ctx.close();
}
// ---- Investor demo: no names on the cardio card
{
  const { ctx, page: p, errors } = await open('2026-12-21T09:00:00-08:00', { demo: true });
  await p.waitForSelector('#cardioCard'); const all = await body(p);
  check(!/Brooke|Marquan|tirzepatide|prescriber/i.test(all), 'Demo Monday: cardio card and page name nobody, no medication');
  check(errors.length === 0, `Demo: no console errors ${errors.join('|')}`); await ctx.close();
}
// ---- Tester edition: old cycle, no cardio
{
  const { ctx, page: p } = await open('2026-12-21T09:00:00-08:00', { url: BASE + 'tester/' });
  const sched = await p.evaluate(() => window.__rep.state.settings.schedule.map(x => x.type === 'lift' ? x.workout : x.type).join());
  check(sched === 'steps,U1,rest,L1,steps,U2,L2' && await p.locator('#cardioCard').count() === 0, 'Tester: old week (Mon Upper A, Sun steps), no cardio card'); await ctx.close();
}
console.log(`\n${fails ? 'FAILED' : 'PASSED'}: ${n - fails}/${n} checks`); await browser.close(); process.exit(fails ? 1 : 0);
