// Garmin import e2e (both editions): pick real fixture files in Settings, see the preview with conflicts, import, check Daily + sync-ready state.
// Usage: node scripts/e2e-garmin.mjs [baseUrl]   (default http://localhost:4173/ → serves dist/, personal at /, tester at /tester/)
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const SHOTS = fileURLToPath(new URL('../screenshots/', import.meta.url)); mkdirSync(SHOTS, { recursive: true });
const FX = fileURLToPath(new URL('../tests/fixtures/garmin/', import.meta.url));
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };

let server = null;
try { await fetch(BASE); } catch {
  const port = Number(new URL(BASE).port || 4173);
  server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true }); server.unref();
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); try { if ((await fetch(BASE)).ok) break; } catch { } }
}
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

async function run(edition, url, prefix, plan = 'brooke') {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles' });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/compute-pressure/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept().catch(() => {}));
  await page.clock.install({ time: new Date('2026-12-05T12:00:00-08:00') }); await page.clock.resume();
  await page.goto(url); await page.waitForSelector('.hero');
  // tester edition: plan builder first (skip → default plan), then the welcome sheet
  if (await page.locator('#planBuilder.show').count()) { await page.click('#pbSkip'); await page.waitForSelector('#onboard.show'); }
  if (await page.locator('#onboard.show').count()) { await page.locator('[data-act=onboardSave]').scrollIntoViewIfNeeded(); await page.click('[data-act=onboardSave]'); await page.waitForSelector('#todayTitle'); }
  const key = /\/tester\//.test(url) ? 'rep-workout.tester.v1' : 'rep-workout.v1';
  // what the user typed by hand before importing (these must survive unless chosen)
  await page.evaluate(async ([k, built]) => {
    const s = window.__rep.state; s.daily ||= {};
    if (built) { // a plan from the plan builder, with its own schedule
      const G = await import('./src/plan-generator.js');
      const p = G.generatePlan({ goal: 'muscle', experience: 'novice', days: 4, minutes: 60, equipment: 'gym' });
      s.program = p; s.settings.schedule = p.schedule;
    }
    const w = (s.program.workouts)[0];
    // one finished workout from this plan on Dec 3 — a Garmin strength/walk the same week must not change what is next
    s.sessions = [{ id: 'seed-1', date: '2026-12-03', start: '2026-12-03T18:00:00.000Z', end: '2026-12-03T19:00:00.000Z', status: 'done', workoutId: w.id, workoutName: w.name, week: 1, cycle: 1, deload: false, badDay: false,
      exercises: [{ exId: w.exercises[0].ex, reps: w.exercises[0].reps, sets: [{ weight: 100, reps: w.exercises[0].reps[1], rir: 2 }, { weight: 100, reps: w.exercises[0].reps[1], rir: 2 }] }] }];
    s.daily['2026-12-01'] = { protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: 6, steps: 8000, dizzy: null, dizzyNote: '', cls: false };
    s.bodyweight = [...(s.bodyweight || []), { date: '2026-12-03', lb: 250 }];
    window.__rep.save();
  }, [key, plan === 'built']);
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.hero');
  const engine = () => page.evaluate(() => { const R = window.__rep, s = R.state; const n = R.nextInRotation('2026-12-05'); const slot = n.exercises[0];
    return { next: n.id, sug: JSON.stringify(R.suggest(slot)), pw: JSON.stringify(R.programWeek(new Date('2026-12-05T12:00:00-08:00'))), sessions: JSON.stringify(s.sessions), prog: s.program.id, generated: !!s.program.generated, sched: JSON.stringify(s.settings.schedule) }; });
  const before = await engine();
  assert((plan === 'built') === before.generated, `${edition}/${plan}: running ${plan === 'built' ? 'a built plan' : 'the default plan'} (${before.prog})`);
  await page.click('[data-tab=settings]');
  await page.locator('[data-act=garminPick]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: SHOTS + `${prefix}-1-settings-card.png` });
  const pick = n => ({ name: n, mimeType: 'application/octet-stream', buffer: readFileSync(FX + n) });
  const files = ['account-export.zip', 'Activities.csv', 'weight-garmin.csv', 'walk-fenix5.fit'].map(pick);
  // a deliberately wrong file (Garmin's steps report has no year in its dates) to see the plain-language error
  await page.setInputFiles('#garminFile', [...files, { name: 'Steps.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Steps\nWed,8000\n') }]);
  await page.waitForSelector('#sheet.open [data-act=garminImport]');
  const sheetTxt = await page.locator('#sheet').innerText();
  assert(/Ready to import/.test(sheetTxt), `${edition}: preview opens`);
  assert(/Steps\.csv/.test(sheetTxt) && /no year|Wed/.test(sheetTxt), `${edition}: unusable file explained`);
  assert(/differ from what you entered/.test(sheetTxt), `${edition}: conflicts called out`);
  assert(await page.locator('#sheet tr', { hasText: 'Steps' }).count() >= 1 && /8,000/.test(sheetTxt) && /8,412/.test(sheetTxt), `${edition}: both values shown`);
  await page.waitForTimeout(500); await page.screenshot({ path: SHOTS + `${prefix}-2-preview.png` });
  await page.locator('#sheet [data-act=garminUse][data-k="steps|2026-12-01"][data-v=garmin]').click();
  await page.waitForTimeout(100);
  await page.locator('#sheet').evaluate(el => el.scrollTo(0, el.scrollHeight)); await page.waitForTimeout(150);
  await page.screenshot({ path: SHOTS + `${prefix}-3-preview-choice.png` });
  await page.locator('[data-act=garminImport]').click();
  await page.waitForTimeout(400);
  const st = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  assert(st.activities.length === 4, `${edition}: 4 workouts imported (export + CSV merged; the 2017 FIT is outside 'last 90 days') → ${st.activities.length}`);
  assert(st.daily['2026-12-01'].steps === 8412, `${edition}: chosen Garmin steps applied`);
  assert(st.daily['2026-12-01'].sleep === 6, `${edition}: sleep you typed kept`);
  assert(st.bodyweight.find(b => b.date === '2026-12-03').lb === 250, `${edition}: typed weight kept`);
  assert(st.daily['2026-12-03'].steps === 10990 && st.daily['2026-12-02'].sleep === 5.8, `${edition}: new days filled`);
  assert(st.garminDays.length === 3, `${edition}: Garmin day records stored`);
  assert(!/Garmin|garmin/.test(JSON.stringify(Object.keys(st.settings))), `${edition}: no settings pollution`);
  const after = await engine();
  assert(st.activities.some(a => a.kind === 'strength' && a.date === '2026-12-02'), `${edition}/${plan}: Garmin 'Upper A' strength session is stored as an activity`);
  for (const k of Object.keys(before)) assert(before[k] === after[k], `${edition}/${plan}: Garmin import left ${k} unchanged (rotation, targets, week, sessions, plan, schedule)`);
  assert(st.sessions.length === 1 && st.sessions[0].id === 'seed-1', `${edition}/${plan}: no Garmin activity became a Forge workout`);
  // Daily tab for a day with a workout
  await page.click('[data-tab=daily]');
  for (let i = 0; i < 2; i++) await page.click('[data-act=dday][data-n="-1"]');   // Dec 3
  await page.waitForSelector('text=Garmin');
  const daily = await page.locator('main').innerText();
  assert(/Walk · 53 min/.test(daily) && /Evening Walk/.test(daily), `${edition}: Daily shows the imported walk`);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(200);
  await page.screenshot({ path: SHOTS + `${prefix}-4-daily.png` });
  // re-import is a no-op (idempotent)
  await page.click('[data-tab=settings]'); await page.waitForSelector('[data-act=garminPick]');
  await page.setInputFiles('#garminFile', files.slice(0, 3)); await page.waitForSelector('#sheet.open [data-act=garminSince]');
  const again = await page.locator('#sheet').innerText();
  assert(!/new workouts/.test(again) && /already in Forge/.test(again), `${edition}: second import adds nothing new`);
  assert(/2 values differ/.test(again) || /differ from what you entered/.test(again), `${edition}: kept values still shown, not flipped`);
  await page.click('#sheet .panel [data-act=closeSheet]');
  const tester = /\/tester\//.test(url);
  const html = await page.content();
  if (tester) assert(!/tirzepatide|medication|\bshots?\b|prescriber/i.test(html), 'tester: no medication wording on the Settings page');
  assert(errors.length === 0, `${edition}: no console/page errors ${JSON.stringify(errors).slice(0, 200)}`);
  await ctx.close();
}
try {
  await run('personal', BASE, 'g-personal');
  await run('tester', BASE + 'tester/', 'g-tester');
  await run('personal', BASE, 'g-personal-built', 'built');
  await run('tester', BASE + 'tester/', 'g-tester-built', 'built');
  log('GARMIN E2E PASSED');
} finally { await browser.close(); if (server) try { process.kill(-server.pid); } catch { } }
