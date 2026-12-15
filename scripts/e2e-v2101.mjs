// v2.11.1 e2e (built dist/): investor demo streak + schedule rules, hidden medication, neutral names;
// and the real (non-demo) personal app still shows Coach Brooke + the tirzepatide card. Personal + tester, Tue + Sat.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const BASE = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };
let server = null;
try { await fetch(BASE); } catch {
  server = spawn('python3', ['-m', 'http.server', String(new URL(BASE).port || 4173), '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true }); server.unref();
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); try { if ((await fetch(BASE)).ok) break; } catch { } }
}
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const TUE = '2026-12-08T10:00:00-08:00', SAT = '2026-12-12T10:00:00-08:00';
async function open(ed, when, demo) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('forge.celebrate', 'on'); } catch { } });
  const p = await ctx.newPage(); p.on('dialog', d => d.accept()); p.on('pageerror', e => errors.push(e.message));
  await p.clock.install({ time: new Date(when) }); await p.clock.resume();
  await p.goto(BASE + ed);
  if (ed) { if (await p.locator('#planBuilder.show').count()) await p.click('#pbSkip'); if (await p.locator('#onboard.show').count()) await p.click('[data-act=onboardSample]'); }
  await p.waitForSelector('.hero');
  if (demo) { await p.evaluate(() => localStorage.setItem('forge.demo', '1')); await p.reload(); await p.waitForSelector('#demoBar'); await p.waitForTimeout(1500); }
  return { ctx, p };
}
const tabText = async (p, t) => {
  await p.evaluate(t => location.hash = '#' + t, t); await p.waitForTimeout(250);
  if (t === 'settings') for (const g of await p.$$('details.sgroup')) await g.evaluate(e => e.open = true);
  return p.evaluate(() => document.getElementById('view').innerText);
};
const MED = /tirz|trizep|medication|prescriber|injection|\bshots?\b/i;
const NAMES = /bro+ke|marquan|coach's plan|program's plan/i;

for (const ed of ['', 'tester/']) for (const [day, when] of [['Tue', TUE], ['Sat', SAT]]) {
  const tag = `${ed ? 'tester' : 'personal'} demo ${day}`;
  const { ctx, p } = await open(ed, when, true);
  // 1. streak + schedule
  const r = await p.evaluate(() => {
    const s = window.__rep.state; const sched = s.settings.schedule;
    const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = ymd(new Date());
    const lifts = s.sessions.filter(x => x.status === 'done').map(x => x.date).sort();
    const liftDays = new Set(lifts);
    const wrongDay = lifts.filter(k => { const t = sched[new Date(k + 'T12:00').getDay()].type; return t !== 'lift'; });
    // never 3 lift days in a row
    let run = 0, maxRun = 0; const start = new Date(lifts[0] + 'T12:00');
    for (let d = new Date(start); ymd(d) <= today; d.setDate(d.getDate() + 1)) { run = liftDays.has(ymd(d)) ? run + 1 : 0; maxRun = Math.max(maxRun, run); }
    // weekly training days (lifts + classes) for completed weeks
    const mon = new Date(); mon.setHours(12, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const train = new Set([...lifts, ...Object.entries(s.daily).filter(([, v]) => v.cls).map(([k]) => k)]);
    const weeks = [];
    for (let w = 1; w <= 9; w++) { let n = 0; for (let i = 0; i < 7; i++) { const d = new Date(mon); d.setDate(d.getDate() - 7 * w + i); if (train.has(ymd(d))) n++; } weeks.push(n); }
    const st = window.__rep.streak ? window.__rep.streak() : null;
    return { n: lifts.length, wrongDay, maxRun, weeks, todayLogged: liftDays.has(today), inj: (s.injections || []).length };
  });
  const streakTxt = await p.evaluate(() => document.body.innerText);
  const m = streakTxt.match(/(\d+) wk streak/);
  assert(m && +m[1] >= 8, `${tag}: streak is ${m && m[1]} weeks (≥ 8)`);
  assert(r.wrongDay.length === 0, `${tag}: every demo lift is on a day the plan schedules a lift`);
  const maxAllowed = /personal/.test(tag) ? 3 : 2; // v2.13.0: personal week is Fri UB, Sat LB, Sun UA (three in a row, never four); the tester keeps 2
  assert(r.maxRun <= maxAllowed, `${tag}: never more than ${maxAllowed} lift days in a row (max run ${r.maxRun})`);
  assert(r.weeks.every(n => n >= 4), `${tag}: each of the last 9 full weeks has ≥ 4 training days ${JSON.stringify(r.weeks)}`);
  assert(!r.todayLogged, `${tag}: today is not pre-logged`);
  if (day === 'Tue') assert(await p.locator('#liftGuard').count() === 1, `${tag}: Today shows the Tuesday rest-day card`);
  else assert(await p.locator('[data-act=precheck]').count() >= 1, `${tag}: Saturday Today shows the workout with Start`);
  // 2 + 3. medication hidden, neutral names
  for (const t of ['today', 'food', 'daily', 'progress', 'recovery', 'library', 'settings']) {
    const txt = await tabText(p, t);
    assert(!MED.test(txt), `${tag}: no medication wording on ${t} ${(txt.match(MED) || [''])[0]}`);
    assert(!NAMES.test(txt), `${tag}: no Brooke/Marquan on ${t} ${(txt.match(NAMES) || [''])[0]}`);
  }
  assert(r.inj === 0, `${tag}: demo has no injection logs`);
  // 4. celebrations don't auto-fire
  await p.waitForTimeout(1500);
  assert(!(await p.locator('#celebrate.show, #celebrate.open').count()), `${tag}: no automatic celebration`);
  await ctx.close();
}
// non-demo personal: unchanged personal wording
{
  const { ctx, p } = await open('', SAT, false);
  const today = await tabText(p, 'today');
  assert(/Tirzepatide/.test(today), 'real personal Sat: tirzepatide row on Today when due');
  const prog = await tabText(p, 'progress');
  assert(/Weekly check-in for Coach Brooke/.test(prog), 'real personal: Progress still says "Weekly check-in for Coach Brooke"');
  const set = await tabText(p, 'settings');
  assert(/Active: Coach Brooke/.test(set), 'real personal: plan builder still says "Active: Coach Brooke …"');
  await ctx.close();
}
{
  const { ctx, p } = await open('', TUE, false);
  const today = await tabText(p, 'today');
  assert(/Coach Brooke's plan/.test(today), 'real personal Tue: rest-day card still says "Coach Brooke\'s plan"');
  await ctx.close();
}
assert(errors.length === 0, 'no page errors ' + errors.join(' | '));
await browser.close();
if (server) try { process.kill(-server.pid); } catch { }
console.log('\nE2E v2.11.1 PASSED');
