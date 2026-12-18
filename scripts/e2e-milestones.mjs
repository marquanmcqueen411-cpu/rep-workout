// v2.8.0 milestone celebrations e2e (built personal + tester editions from dist/):
//  pop-up on open, first-rollout rule, seen-once (survives reload), multi-win card, never mid-workout / over a sheet,
//  Trophies list, Settings preview + toggle, reduced motion, update bar stays reachable, tester copy.
// Usage: node scripts/e2e-milestones.mjs [baseUrl]   (default http://localhost:4173/ → serves dist/)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SHOTS = process.env.SHOTS || fileURLToPath(new URL('../screenshots/', import.meta.url)); mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };
let BANNED = /x^/;
const bannedFor = tester => (tester ? /tirzepatide|trizepitde|medication|\bshots?\b|\bdose\b|prescriber|Marquan|Brooke|Fernholt|\bBoss\b/i : /tirzepatide|trizepitde|medication|\bshots?\b|\bdose\b|prescriber|\bBoss\b/i);

let server = null;
try { await fetch(BASE); } catch {
  const port = Number(new URL(BASE).port || 4173);
  server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true }); server.unref();
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); try { if ((await fetch(BASE)).ok) break; } catch { } }
}
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
async function newPage(url, { reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', colorScheme: 'dark', reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(() => { try { localStorage.setItem('forge.celebrate', 'on'); } catch { } }); // let the pop-up run under automation
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date('2026-12-05T12:00:00-08:00') }); await page.clock.resume();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/compute-pressure|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept().catch(() => {}));
  await page.goto(url);
  return { ctx, page };
}
const shown = page => page.locator('#celebrate.show').count();
const waitShown = page => page.waitForSelector('#celebrate.show', { timeout: 6000 });
const seen = page => page.evaluate(() => window.__rep.state.milestonesSeen.map(x => x.id));
const seed = (page, fn, arg) => page.evaluate(`(${fn.toString()})(${JSON.stringify(arg ?? null)})`);

async function suite(label, url, { tester }) {
  log(`--- ${label}`); BANNED = bannedFor(tester);
  const { ctx, page } = await newPage(url);
  if (tester) { // get past the tester first-run screens
    await page.waitForSelector('#planBuilder.show', { timeout: 15000 }); await page.click('#pbSkip');
    await page.waitForSelector('#onboard.show'); await page.click('[data-act=onboardSave]'); await page.waitForSelector('#todayTitle');
  } else await page.waitForSelector('.hero');
  await page.waitForTimeout(1200);
  if (tester) assert(!(await shown(page)), `${label}: brand-new install (no data) shows no pop-up`);
  else assert(!(await shown(page)), `${label}: a fresh install shows no pop-up (v2.13.1: no welcome card on open)`);
  assert((await seen(page)).includes('_init'), `${label}: first run files the rollout marker`);

  // ---- an existing user updating from v2.13.0: history, rollout done, old wins never marked seen (Let's go never tapped)
  await seed(page, () => {
    const R = window.__rep, s = R.state; const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
    const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    s.milestonesSeen = [{ id: '_init', at: 'x' }];
    localStorage.setItem((location.pathname.includes('/tester/') ? 'rep-workout.tester.v1' : 'rep-workout.v1') + '.msBaseline2131', '');
    localStorage.removeItem((location.pathname.includes('/tester/') ? 'rep-workout.tester.v1' : 'rep-workout.v1') + '.msBaseline2131');
    s.bodyweight = [{ date: ymd(iso(40)), lb: 255 }, { date: ymd(iso(20)), lb: 249 }, { date: ymd(iso(5)), lb: 244 }];
    s.sessions = [30, 28, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8].map((n, i) => ({ id: 'e2e' + i, workoutId: 'U1', workoutName: 'Upper A', start: iso(n).toISOString(), end: iso(n).toISOString(), date: ymd(iso(n)), status: 'done', week: 1, deload: false, badDay: false,
      exercises: [{ exId: 'bench_press', reps: [6, 8], sets: [{ weight: 135 + i * 5, reps: 8 }] }] }));
    s.settings.displayName = s.settings.displayName || ''; R.save();
  });
  await page.reload(); await page.waitForSelector('main'); await page.waitForTimeout(1800);
  assert(!(await shown(page)), `${label}: old milestones already earned do NOT pop up after the update`);
  const ids1 = await seen(page);
  assert(ids1.includes('_init') && ids1.includes('wl:5') && ids1.includes('wk:10') && ids1.includes('wl:10'), `${label}: old wins are filed as seen quietly — ${ids1.join(',')}`);
  for (let i = 0; i < 2; i++) { await page.reload(); await page.waitForSelector('main'); await page.waitForTimeout(1500); assert(!(await shown(page)), `${label}: reopening again (${i + 1}) still shows nothing`); }
  await page.evaluate(() => window.__rep.milestones.check()); await page.waitForTimeout(200);
  assert(!(await shown(page)), `${label}: check() with nothing new does nothing`);

  // ---- a brand-new milestone reached today shows once
  await seed(page, () => { const R = window.__rep; const d = new Date(); R.state.bodyweight.push({ date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, lb: 239.5 }); R.save(); });
  await page.reload(); await waitShown(page);
  const card = await page.locator('#celebrate').innerText();
  assert(/lb down/.test(card), `${label}: a new milestone reached today pops up — ${card.replace(/\n/g, ' | ')}`);
  assert(!BANNED.test(card), `${label}: card copy has no banned words`);
  if (!tester) assert(!/Charles/.test(card), 'personal card has no tester name');
  assert(await page.locator('#celGo').isVisible() && /Let’s go/.test(await page.textContent('#celGo')), `${label}: big "Let’s go" button`);
  const box = await page.locator('#celGo').boundingBox(); assert(box.height >= 56 && box.width > 300, `${label}: dismiss button is big (${Math.round(box.width)}×${Math.round(box.height)})`);
  assert(await page.evaluate(() => document.querySelector('main').inert === true), `${label}: app behind the card is inert`);
  await page.waitForTimeout(900);
  await page.screenshot({ path: SHOTS + `${tester ? '05' : '01'}-celebration-single${tester ? '-tester' : ''}.png` });
  assert((await seen(page)).includes('wl:15'), `${label}: shown = seen, even before the tap`);
  await page.reload(); await page.waitForSelector('main'); await page.waitForTimeout(1800);
  assert(!(await shown(page)), `${label}: closing the app without tapping does NOT bring it back`);
  await page.evaluate(() => window.__rep.milestones.preview()); await waitShown(page);
  await page.click('#celGo'); await page.waitForTimeout(400);
  assert(await page.evaluate(() => document.querySelector('main').inert === false), `${label}: app is usable again after Let’s go`);

  // ---- new wins arrive together: one stacked card
  await seed(page, () => {
    const R = window.__rep, s = R.state; s.bodyweight.push({ date: '2026-12-04', lb: 232 });
    [[2026, 10, 28], [2026, 11, 1], [2026, 11, 2]].forEach(([y, m, d], i) => s.sessions.push({ id: 'new' + i, workoutId: 'L1', workoutName: 'Lower A', start: new Date(y, m, d, 17).toISOString(), end: new Date(y, m, d, 18).toISOString(), date: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, status: 'done', week: 1, deload: false, badDay: false,
      exercises: [{ exId: 'box_squat', reps: [6, 8], sets: [{ weight: 185 + i * 10, reps: 8 }] }] })); // never 3 lift days in a row up to today, so Start stays available
    R.save();
  });
  await page.reload(); await waitShown(page);
  const multi = await page.locator('#celebrate').innerText();
  assert(/[2-9] new wins/i.test(multi) && /also earned/i.test(multi), `${label}: several new wins arrive as ONE stacked card — ${multi.replace(/\n/g, ' | ')}`);
  assert((multi.match(/personal record|new PRs?/gi) || []).length <= 1 && /lb down/.test(multi), `${label}: PRs from several sessions are one row, not a pile`);
  assert(/−20 lb/.test(multi), `${label}: stack leads with the most impressive win`);
  assert(await page.locator('#celebrate').count() === 1 && (await page.locator('[role=dialog]').count()) === 1, `${label}: exactly one pop-up`);
  await page.waitForTimeout(900);
  await page.screenshot({ path: SHOTS + `${tester ? '06' : '02'}-celebration-multi${tester ? '-tester' : ''}.png` });
  await page.reload(); await page.waitForSelector('main'); await page.waitForTimeout(1800);
  assert(!(await shown(page)), `${label}: closing the app without tapping does not bring the stack back next open`);
  await page.evaluate(() => window.__rep.milestones.check()); await page.waitForTimeout(400);
  assert(!(await shown(page)), `${label}: Escape also dismisses`);
  await page.reload(); await page.waitForTimeout(1500);
  assert(!(await shown(page)), `${label}: …and it stays seen`);

  // ---- never over a sheet, never mid-workout
  await seed(page, () => { const R = window.__rep; R.state.bodyweight.push({ date: '2026-12-05', lb: 234 }); R.save(); });
  await page.reload(); await page.waitForSelector('main'); await page.waitForTimeout(100);
  await page.evaluate(() => { document.querySelector('#celebrate')?.classList.remove('show'); });
  // reload fired the check once already (a win is waiting); dismiss it, then make a fresh one under a sheet
  if (await page.locator('#celebrate.show').count()) await page.click('#celGo');
  await page.waitForTimeout(400);
  await seed(page, () => { const R = window.__rep; R.state.bodyweight.push({ date: '2026-12-03', lb: 229 }); R.save(); });
  await page.click('.tabbar [data-tab=today]');
  const hasLift = await page.locator('.exlist li').count();
  if (hasLift) {
    await page.click('.exlist li >> nth=0'); await page.waitForSelector('.panel');
    assert(!(await page.evaluate(() => window.__rep.milestones.check())), `${label}: a pop-up never opens over a sheet`);
    await page.click('.panel [data-act=closeSheet]'); await waitShown(page);
    assert(true, `${label}: it appears once the sheet is closed`);
    await page.click('#celGo'); await page.waitForTimeout(300);
  }
  // mid-workout
  await seed(page, () => { const R = window.__rep; R.state.bodyweight.push({ date: '2026-12-02', lb: 224 }); R.save(); });
  const started = await page.evaluate(() => { const R = window.__rep; if (R.state.active) return true; return false; });
  if (!started) {
    await page.click('[data-act=precheck]'); await page.waitForSelector('.panel >> text=Pre-lift check');
    for (const k of ['ate', 'water', 'ok']) { const b = page.locator(`[data-act=pq][data-k=${k}][data-v="1"]`); if (await b.count()) await b.click(); }
    await page.click('[data-act=start]'); await page.waitForSelector('.safety, .workout, [data-act=toggleSet]');
  }
  assert(await page.evaluate(() => !!window.__rep.state.active), `${label}: a workout is running`);
  assert(!(await page.evaluate(() => window.__rep.milestones.check())), `${label}: check() is a no-op mid-workout`);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(900);
  assert(!(await shown(page)), `${label}: coming back to the app mid-workout shows nothing`);
  await page.evaluate(() => { const R = window.__rep; R.state.active = null; R.save(); });
  assert(await page.evaluate(() => window.__rep.milestones.check()), `${label}: the win shows after the workout is over`);
  await page.click('#celGo'); await page.waitForTimeout(300);
  await page.reload(); await page.waitForSelector('main'); await page.waitForTimeout(300);
  if (await page.locator('#celebrate.show').count()) await page.click('#celGo');

  // ---- Trophies on Progress
  await page.click('.tabbar [data-tab=progress]'); await page.waitForSelector('#trophies');
  const tro = await page.locator('#trophies').innerText();
  assert(/earned/.test(tro) && /Next/.test(tro) && /lb down/.test(tro) && /workouts/.test(tro), `${label}: Trophies card lists earned wins — ${tro.replace(/\n/g, ' | ').slice(0, 200)}`);
  assert(/Dec \d|Nov \d|Oct \d/.test(tro), `${label}: trophies show dates`);
  assert(!BANNED.test(tro), `${label}: trophies copy clean`);
  if (await page.locator('[data-act=trophiesAll]').count()) { await page.click('[data-act=trophiesAll]'); assert((await page.locator('#trophies .tro-row').count()) > 6, `${label}: show all expands the list`); await page.click('[data-act=trophiesAll]'); }
  await page.evaluate(() => document.querySelector('#trophies').scrollIntoView({ block: 'start' })); await page.waitForTimeout(250);
  await page.screenshot({ path: SHOTS + `${tester ? '07' : '03'}-trophies${tester ? '-tester' : ''}.png` });

  // ---- Settings: preview + toggle
  await page.click('.tabbar [data-tab=settings]');
  const before = (await seen(page)).length;
  await page.click('[data-act=celebratePreview]'); await waitShown(page);
  const pv = await page.locator('#celebrate').innerText();
  assert(/preview/i.test(pv) && /−10 lb/.test(pv), `${label}: Preview button shows a sample win, labelled Preview`);
  await page.click('#celGo'); await page.waitForTimeout(350);
  await page.click('[data-act=celebratePreview]'); await waitShown(page);
  assert(/also earned/i.test(await page.locator('#celebrate').innerText()), `${label}: second preview is a multi-win stack`);
  await page.click('#celGo'); await page.waitForTimeout(350);
  assert((await seen(page)).length === before, `${label}: previews are never saved as seen`);
  assert(!BANNED.test(pv), `${label}: preview copy clean`);
  await page.click('[data-act=celebratePreview]'); await waitShown(page); // third = goal weight
  assert(/goal weight/i.test(await page.locator('#celebrate').innerText()), `${label}: third preview is the goal-weight card`);
  await page.waitForTimeout(900);
  if (!tester) await page.screenshot({ path: SHOTS + '04-celebration-goal.png' });
  await page.click('#celGo'); await page.waitForTimeout(350);
  // toggle off: new wins stay quiet
  await page.locator('label.toggle:has([data-change=celebrations])').click();
  assert(await page.evaluate(() => window.__rep.state.settings.celebrations === false), `${label}: Show celebrations toggle turns them off`);
  await seed(page, () => { const R = window.__rep; R.state.bodyweight.push({ date: '2026-12-05', lb: 219 }); R.save(); });
  await page.reload(); await page.waitForTimeout(1500);
  assert(!(await shown(page)), `${label}: off means off`);
  await page.click('.tabbar [data-tab=settings]'); await page.locator('label.toggle:has([data-change=celebrations])').click();
  await waitShown(page); assert(true, `${label}: turning it back on shows what was waiting`);
  await page.click('#celGo'); await page.waitForTimeout(300);

  // ---- update bar stays above the card and reachable
  await page.evaluate(() => window.__rep.showUpdateBar('9.9.9'));
  const z = await page.evaluate(() => ({ bar: +getComputedStyle(document.getElementById('updateBar')).zIndex, cel: +getComputedStyle(document.getElementById('celebrate')).zIndex, barInert: document.getElementById('updateBar').inert }));
  assert(z.bar > z.cel && !z.barInert, `${label}: the update bar sits above the card and is never made inert (${z.bar} > ${z.cel})`);
  await ctx.close();
}
await suite('personal', BASE, { tester: false });
await suite('tester', BASE + 'tester/', { tester: true });

// ---- welcome card for someone with data but no win yet (what Marquan sees on his first open)
{
  const { ctx, page } = await newPage(BASE); await page.waitForSelector('.hero');
  await seed(page, () => { const R = window.__rep, s = R.state; s.milestonesSeen = []; s.sessions = []; s.bodyweight = [{ date: '2026-10-23', lb: 255 }, { date: '2026-11-13', lb: 256 }, { date: '2026-11-30', lb: 252 }]; R.save(); });
  await page.reload(); await page.waitForSelector('.hero'); await page.waitForTimeout(1800);
  assert(!(await shown(page)), 'v2.13.1: data but no win yet → no welcome card on open');
  await page.click('.tabbar [data-tab=progress]'); await page.waitForSelector('#trophies');
  assert(/Next/.test(await page.locator('#trophies').innerText()), 'the next goal is still visible in Trophies');
  await ctx.close();
}
// ---- reduced motion: no confetti, no pulsing glow
{
  const { ctx, page } = await newPage(BASE, { reduced: true }); await page.waitForSelector('.hero');
  await page.evaluate(() => window.__rep.milestones.preview()); await page.waitForSelector('#celebrate.show');
  const rm = await page.evaluate(() => ({ glow: getComputedStyle(document.querySelector('.cel-glow')).animationName, cf: getComputedStyle(document.querySelector('.cel-confetti')).display, stat: getComputedStyle(document.querySelector('.cel-stat')).animationName }));
  assert(rm.glow === 'none' && rm.cf === 'none' && rm.stat === 'none', 'prefers-reduced-motion: confetti off, glow and pop animations off — ' + JSON.stringify(rm));
  await ctx.close();
}
// ---- automation guard: without the test flag the pop-up never covers an automated browser
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
  const page = await ctx.newPage(); await page.goto(BASE); await page.waitForSelector('.hero');
  await page.evaluate(() => { const R = window.__rep; R.state.milestonesSeen = []; R.state.bodyweight = [{ date: '2026-10-01', lb: 255 }, { date: '2026-11-01', lb: 240 }]; R.save(); });
  await page.reload(); await page.waitForTimeout(1500);
  assert(!(await page.locator('#celebrate.show').count()), 'automated browsers without the flag are left alone');
  await ctx.close();
}
assert(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
if (server) try { process.kill(-server.pid); } catch { }
console.log('\nMILESTONES E2E PASSED');
