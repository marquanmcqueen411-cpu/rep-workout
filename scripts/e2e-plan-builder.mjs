// v2.5.0 plan builder e2e on Chromium (Android size) and WebKit (iPhone 15):
//  - tester first run: step-by-step builder → preview → Use this plan → food targets → Today runs the built plan
//  - personal: Settings → Build a new plan (warning) → plan replaces Coach Brooke's plan, logs kept → switch back
// Screenshots: screenshots/90-… to 99-… (Chromium) and 9x-…-webkit (WebKit).
// Usage: node scripts/e2e-plan-builder.mjs [personalUrl] [testerBaseUrl]   (needs `npm run build` first)
import { chromium, webkit, devices } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../src/plan-generator.js';

const APP_URL = process.argv[2] || process.env.URL || 'http://localhost:5173/';
const TESTER = (process.argv[3] || process.env.TESTER_URL || 'http://localhost:4173/').replace(/\/?$/, '/') + 'tester/';
const SHOTS = new URL('../screenshots/', import.meta.url).pathname; mkdirSync(SHOTS, { recursive: true });
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };
const BANNED = /tirzepatide|trizep|medication|\bshots?\b|\bdose\b|prescriber|Marquan|Brooke|Fernholt/i;

async function newPage(kind) {
  const browser = kind === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const opts = kind === 'webkit' ? { ...devices['iPhone 15'], timezoneId: 'America/Los_Angeles' }
    : { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles' };
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date('2026-12-07T12:00:00-08:00') }); await page.clock.resume(); // Monday
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/compute-pressure|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept().catch(() => {}));
  return { browser, page, errors };
}
const shot = async (page, kind, name) => {
  await page.waitForTimeout(200);
  const q = await page.evaluate(() => {
    const root = document.querySelector('#planBuilder.show'); if (!root) return null;
    const small = [...root.querySelectorAll('button, label.pb-check, input:not([type=checkbox])')].filter(b => { const r = b.getBoundingClientRect(); return r.width && r.height < 44; }).map(b => (b.textContent || b.id).trim().slice(0, 20));
    return { small, overflow: root.scrollWidth > root.clientWidth + 1 };
  });
  if (q) assert(!q.small.length && !q.overflow, `${kind}: ${name} tap targets >= 44 px, no horizontal overflow ${JSON.stringify(q)}`);
 await page.screenshot({ path: `${SHOTS}${name}${kind === 'webkit' ? '-webkit' : ''}.png` }); };
const pick = (page, v) => page.click(`#planBuilder [data-act=pbPick][data-v="${v}"]`);

async function testerRun(kind) {
  const { browser, page, errors } = await newPage(kind);
  await page.goto(TESTER);
  await page.evaluate(async () => { localStorage.clear(); for (const r of (await navigator.serviceWorker?.getRegistrations?.()) || []) await r.unregister(); });
  await page.reload(); await page.waitForSelector('#planBuilder.show');
  assert(true, `${kind}: fresh tester opens the plan builder`);
  const txt = async () => page.locator('#planBuilder').innerText();
  assert(!BANNED.test(await txt()), `${kind}: builder has no personal or medication copy`);
  assert(await page.locator('#pbSkip').count(), `${kind}: first run can skip to the default plan`);
  await shot(page, kind, '90-builder-goal');
  await pick(page, 'muscle');
  assert(/How long have you been lifting/.test(await txt()), `${kind}: goal → experience step`);
  await shot(page, kind, '91-builder-experience');
  await pick(page, 'novice');
  await pick(page, '4');
  await shot(page, kind, '92-builder-minutes');
  await pick(page, '60');
  assert(/What equipment/.test(await txt()), `${kind}: minutes → equipment step`);
  await pick(page, 'custom');
  for (const id of ['dumbbells', 'bench', 'pullupBar']) await page.check(`[data-pb-item=${id}]`);
  await shot(page, kind, '93-builder-equipment');
  await page.click('#pbNext');
  assert(await page.locator('#pbNext[disabled]').count(), `${kind}: limitations need an answer (or None)`);
  await page.click('[data-act=pbLimit][data-v=knees]');
  await shot(page, kind, '94-builder-limits');
  await page.click('#pbNext');
  assert((await page.inputValue('#pbName')) === 'Charles', `${kind}: name is prefilled with Charles`);
  await page.fill('#pbBw', '82');
  await page.click('[data-act=pbUnits][data-v=kg]');
  await page.click('#pbNext');
  await page.waitForSelector('#pbPlanName');
  const name = await page.locator('#pbPlanName').innerText();
  assert(/Upper\/Lower · 4 days · Build muscle/.test(name), `${kind}: preview shows the plan — ${name}`);
  assert(await page.locator('#planBuilder .pb-w').count() === 4, `${kind}: preview lists 4 workouts`);
  assert(await page.locator('#planBuilder .pb-wd.lift').count() === 4, `${kind}: preview week has 4 lift days`);
  assert(!BANNED.test(await txt()), `${kind}: preview has no personal or medication copy`);
  await shot(page, kind, '95-builder-preview');
  await page.click('#pbAccept');
  await page.waitForSelector('#onboard.show');
  const ob = await page.locator('#onboard').innerText();
  assert(/Food targets/.test(ob) && !(await page.locator('#obName').count()) && !(await page.locator('#onboard [data-day]').count()), `${kind}: then food targets only (no name / gym days again)`);
  await page.click('[data-act=onboardSave]');
  await page.waitForSelector('.workout-card');
  const st = await page.evaluate(() => { const s = window.__rep.state; return { prog: s.program, sched: s.settings.schedule, bw: s.bodyweight, name: s.settings.displayName, units: s.settings.units, wt: s.settings.weeklyTarget }; });
  assert(st.prog.generated && st.prog.split === 'ul', `${kind}: built plan is active`);
  const allowed = new Set(['dumbbells', 'bench', 'pullupBar']);
  const ids = st.prog.workouts.flatMap(w => w.exercises.map(x => x.ex));
  assert(!ids.some(id => /hack_squat|split_squat|lunge|leg_extension|step_up|goblet_squat$/.test(id)), `${kind}: no knee-heavy lifts (${ids.join(', ')})`);
  const fits = id => Object.values(CATALOG).flat().filter(c => c.id === id).some(c => c.needs.some(set => set.every(n => allowed.has(n))));
  assert(ids.every(fits), `${kind}: every lift fits dumbbells + bench + pull-up bar (${ids.filter(id => !fits(id)).join(', ') || 'all ok'})`);
  assert(st.sched[1].type === 'lift' && st.sched[0].type !== 'lift' && st.wt === 4, `${kind}: schedule + streak target from the plan`);
  assert(st.bw.some(b => b.source === 'plan-builder' && Math.abs(b.lb - 180.8) < 0.2) && st.units === 'kg', `${kind}: 82 kg bodyweight saved as 180.8 lb`);
  assert(st.name === 'Charles', `${kind}: name kept`);
  const card = await page.locator('.workout-card').innerText();
  const first = st.prog.workouts.find(w => w.id === st.sched[1].workout);
  assert(card.includes(first.name), `${kind}: Today (Monday) runs ${first.name}`);
  const chips = await page.locator('.hero .chips').innerText(); // v2.9.0: RIR shows once, in the Today header chips
  assert(/RIR 2–3 · iso 1–2/.test(chips), `${kind}: Today shows the plan's RIR (${chips})`);
  for (const x of first.exercises.slice(0, 3)) assert(await page.locator(`.workout-card li[data-ex=${x.ex}]`).count(), `${kind}: Today lists ${x.ex}`);
  assert(!BANNED.test(await page.locator('main, body').first().innerText()), `${kind}: Today has no personal or medication copy`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, kind, '96-tester-today-built-plan');
  // start it: pre-lift gate → workout uses the plan's lifts and rest
  await page.click('[data-act=precheck]');
  await page.waitForSelector('.panel >> text=Pre-lift check');
  assert(!BANNED.test(await page.locator('.panel').innerText()), `${kind}: pre-lift check is generic`);
  await page.click('[data-act=pq][data-k=ate][data-v="1"]');
  await page.click('[data-act=pq][data-k=water][data-v="1"]');
  await page.click('[data-act=pq][data-k=ok][data-v="1"]');
  const start = page.locator('.panel [data-act=start], .panel [data-act=startWorkout], .panel button.primary').first();
  await start.click();
  await page.waitForFunction(() => !!window.__rep.state.active);
  const act = await page.evaluate(() => window.__rep.state.active.exercises.map(e => e.exId));
  assert(JSON.stringify(act.slice(0, first.exercises.length)) === JSON.stringify(first.exercises.map(x => x.ex)), `${kind}: workout started with the plan's lifts`);
  await page.waitForTimeout(300);
  await shot(page, kind, '97-tester-workout-built-plan');
  // Settings: plan card + switch back
  await page.evaluate(() => { window.__rep.state.active = null; window.__rep.save(); location.hash = '#settings'; });
  await page.reload(); await page.waitForSelector('#planCard');
  assert(await page.locator('#pbRestoreBtn').count(), `${kind}: Settings can switch back to the default plan`);
  assert(!BANNED.test(await page.locator('#planCard').innerText()), `${kind}: plan card is generic`);
  assert(errors.length === 0, `${kind}: no console/page errors` + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
}

async function personalRun(kind) {
  const { browser, page, errors } = await newPage(kind);
  await page.goto(APP_URL); await page.waitForSelector('.hero');
  await page.evaluate(() => {
    const s = window.__rep.state; s.sessions = []; s.dizzyEvents = []; s.injections = [];
    s.sessions.push({ id: 'keep1', date: '2026-12-05', start: '2026-12-05T18:00:00.000Z', end: '2026-12-05T19:00:00.000Z', status: 'done', workoutId: 'L2', workoutName: 'Lower B', week: 1, cycle: 1, deload: false, badDay: false,
      exercises: [{ exId: 'trap_bar_deadlift', reps: [6, 8], sets: [{ weight: 245, reps: 8, rir: 2 }, { weight: 245, reps: 8, rir: 2 }] }] });
    window.__rep.save(); location.hash = '#settings';
  });
  await page.reload(); await page.waitForSelector('#planCard');
  const brookeId = await page.evaluate(() => window.__rep.state.program.id);
  assert(/brooke/.test(brookeId) && !(await page.locator('#pbRestoreBtn').count()), `${kind}: personal starts on Coach Brooke's plan`);
  let warned = '';
  page.removeAllListeners('dialog');
  page.on('dialog', d => { warned = d.message(); d.accept().catch(() => {}); });
  await page.click('#pbOpenBtn');
  assert(/replaces Coach Brooke/.test(warned) && /kept/.test(warned), `${kind}: clear warning before switching — ${warned.slice(0, 80)}…`);
  await page.waitForSelector('#planBuilder.show');
  assert(await page.locator('#planBuilder [data-act=pbClose]').count() && !(await page.locator('#pbSkip').count()), `${kind}: switch mode can be closed`);
  await pick(page, 'fat'); await pick(page, 'new'); await pick(page, '3'); await pick(page, '45'); await pick(page, 'gym');
  await page.click('[data-act=pbLimit][data-v=none]'); await page.click('#pbNext');
  await page.click('#pbNext');
  await page.waitForSelector('#pbPlanName');
  if (kind === 'chromium') await shot(page, kind, '98-personal-builder-preview');
  await page.click('#pbAccept');
  await page.waitForFunction(() => window.__rep.state.program.generated);
  const after = await page.evaluate(() => ({ s: window.__rep.state.sessions.map(x => x.id), prev: window.__rep.state.prevProgram && window.__rep.state.prevProgram.id, sched: window.__rep.state.settings.schedule.map(d => d.type) }));
  assert(after.s.includes('keep1') && after.prev === brookeId, `${kind}: logs kept, Coach Brooke's plan saved to switch back`);
  assert(after.sched[2] === 'rest' && after.sched.filter(t => t === 'lift').length === 3, `${kind}: 3-day schedule (Mon/Wed/Fri)`);
  await page.evaluate(() => { location.hash = '#today'; });
  await page.waitForSelector('.workout-card');
  const card = await page.locator('.workout-card').innerText();
  const chips2 = await page.locator('.hero .chips').innerText();
  assert(/Full Body A/.test(card) && /RIR 3 · iso 2–3/.test(chips2), `${kind}: Today runs Full Body A with new-lifter RIR (${chips2})`);
  // no Coach Brooke wording or values anywhere while the built plan is active (except the "switch back" card)
  const tabs = ['today', 'food', 'daily', 'progress', 'settings'];
  for (const t of tabs) {
    await page.evaluate(h => { location.hash = '#' + h; }, t); await page.waitForTimeout(250);
    const txt = await page.evaluate(() => { const m = document.querySelector('main').cloneNode(true); m.querySelector('#planCard')?.remove(); return m.innerText; });
    const hit = txt.match(/.{0,60}(Brooke|Coach’s plan|Coach's plan).{0,60}/);
    assert(!hit, `${kind}: ${t} tab has no Coach Brooke wording while a built plan is active${hit ? ' — …' + hit[0] + '…' : ''}`);
  }
  await page.evaluate(() => { location.hash = '#settings'; });
  await page.waitForSelector('#pbRestoreBtn');
  if (kind === 'chromium') { await page.locator('#planCard').scrollIntoViewIfNeeded(); await shot(page, kind, '99-personal-plan-card'); }
  assert(!(await page.locator('[data-act=resetProgram]').count()), `${kind}: Brooke reset button hidden while a built plan is active`);
  await page.click('#pbRestoreBtn');
  await page.waitForFunction(id => window.__rep.state.program.id === id, brookeId);
  const back = await page.evaluate(() => ({ s: window.__rep.state.sessions.length, sched: window.__rep.state.settings.schedule.map(d => d.type === 'lift' ? d.workout : d.type).join(','), gen: !!window.__rep.state.program.generated }));
  assert(!back.gen && back.s === 1 && /U1/.test(back.sched) && back.sched.split(',')[2] === 'rest', `${kind}: switched back to Coach Brooke's plan + schedule, logs intact (${back.sched})`);
  await page.evaluate(() => localStorage.clear());
  assert(errors.length === 0, `${kind}: no console/page errors` + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
}

// v2.12.0 fix: the tester run needs dist/ served at TESTER. Nothing started that server when this script ran from
// `npm run e2e`, so it failed with ERR_CONNECTION_REFUSED unless an old server happened to be up. Start one if needed.
async function ensureTesterServer() {
  try { const r = await fetch(TESTER, { redirect: 'manual' }); if (r.status < 500) return null; } catch { }
  const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
  if (!existsSync(DIST + 'tester/index.html')) throw new Error('dist/tester is missing — run npm run build first');
  const port = Number(new URL(TESTER).port || 4173);
  const child = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 150)); try { const r = await fetch(TESTER); if (r.ok) { log('started tester server on', port); return child; } } catch { } }
  child.kill(); throw new Error('could not start server for ' + TESTER);
}
const testerServer = await ensureTesterServer();
process.on('exit', () => { try { testerServer && testerServer.kill(); } catch { } });
await testerRun('chromium');
await personalRun('chromium');
if (existsSync(webkit.executablePath())) { await testerRun('webkit'); await personalRun('webkit'); }
else log('skip - WebKit not installed');
console.log('PLAN BUILDER E2E PASSED');
if (testerServer) testerServer.kill(); // don't keep the event loop (and npm run e2e) waiting on the server we started
