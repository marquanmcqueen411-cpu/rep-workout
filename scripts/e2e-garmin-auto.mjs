// Garmin auto-sync e2e: the personal build pulls garmin.json from the (mocked) secret gist after a normal sync, merges it,
// shows status in Settings, keeps typed values and offers review; the tester build shows and does nothing.
// Usage: node scripts/e2e-garmin-auto.mjs [baseUrl]   (default http://localhost:4173/ → serves dist/)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { transform } from './garmin-sync.mjs';

const BASE = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const SHOTS = fileURLToPath(new URL('../screenshots/', import.meta.url)); mkdirSync(SHOTS, { recursive: true });
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };
const TOKEN = 'ghp_e2eTestToken1234567890abcdefABCDEF';
const TODAY = '2026-12-05';

let server = null;
try { await fetch(BASE); } catch {
  const port = Number(new URL(BASE).port || 4173);
  server = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true }); server.unref();
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); try { if ((await fetch(BASE)).ok) break; } catch { } }
}

// one secret gist with rep-sync.json + (later) garmin.json, shaped like GitHub's responses
const gh = { gist: null, calls: [], v: 1, extra: {} };
const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, X-OAuth-Scopes, X-RateLimit-Remaining', 'content-type': 'application/json' };
const handler = async route => {
  const req = route.request(); const url = new URL(req.url()); const m = req.method();
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': 'Authorization, Content-Type, If-None-Match, Accept', 'access-control-allow-methods': 'GET, POST, PATCH' } });
  if ((req.headers()['authorization'] || '') !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, headers: cors, body: '{"message":"Bad credentials"}' });
  gh.calls.push(`${m} ${url.pathname}`);
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  const view = g => ({ id: g.id, description: g.description, public: false, updated_at: `2026-12-02T00:00:${String(gh.v % 60).padStart(2, '0')}Z`, files: { 'rep-sync.json': { filename: 'rep-sync.json', truncated: false, content: g.content }, ...Object.fromEntries(Object.entries(gh.extra).map(([n, c]) => [n, { filename: n, truncated: false, content: c }])) } });
  if (url.pathname === '/user') return route.fulfill({ status: 200, headers: { ...cors, 'x-oauth-scopes': 'gist' }, body: '{"login":"marquanmcqueen411-cpu"}' });
  if (url.pathname === '/gists' && m === 'GET') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(gh.gist ? [view(gh.gist)] : []) });
  if (url.pathname === '/gists' && m === 'POST') { gh.gist = { id: 'gist1', description: body.description, content: body.files['rep-sync.json'].content }; return route.fulfill({ status: 201, headers: cors, body: JSON.stringify(view(gh.gist)) }); }
  if (!gh.gist || url.pathname !== '/gists/gist1') return route.fulfill({ status: 404, headers: cors, body: '{}' });
  if (m === 'GET') return route.fulfill({ status: 200, headers: { ...cors, etag: `W/"g${gh.v}"` }, body: JSON.stringify(view(gh.gist)) });
  if (m === 'PATCH') { gh.gist.content = body.files['rep-sync.json'].content; gh.v++; return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(view(gh.gist)) }); }
  return route.fulfill({ status: 400, headers: cors, body: '{}' });
};

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
await ctx.route('**/api.github.com/**', handler);
const page = await ctx.newPage(); const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/compute-pressure|401|Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on('dialog', d => d.accept().catch(() => {}));
await page.goto(BASE); await page.waitForSelector('.hero');
const settingsText = async () => { await page.click('.tabbar [data-tab=settings]'); await page.waitForSelector('[data-act=garminPick]'); await page.locator('#garminAuto').scrollIntoViewIfNeeded(); return page.locator('main').innerText(); };

// connect sync (first sync creates the gist; no garmin.json yet)
await page.click('.tabbar [data-tab=settings]'); await page.waitForSelector('#syncToken');
await page.fill('#syncToken', TOKEN); await page.click('[data-act=syncConnect]');
await page.waitForFunction(() => /Synced/.test(document.querySelector('#syncStatus')?.textContent || ''), null, { timeout: 20000 });
await page.waitForTimeout(1500);
let t = await settingsText();
assert(/Automatic sync/.test(t) && /Waiting for the first sync/.test(t), 'status says waiting for the first sync when garmin.json does not exist');
await page.screenshot({ path: SHOTS + 'auto-1-waiting.png' });

// what he typed by hand: steps for Dec 4 (Garmin will say 9,120)
await page.evaluate(() => { const k = 'rep-workout.v1'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.daily ||= {}; s.daily['2026-12-04'] = { protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: null, steps: 7000, dizzy: null, dizzyNote: '', cls: false }; localStorage.setItem(k, JSON.stringify(s)); });

// the Action runs: garmin.json appears in the gist
const RANGE = { from: '2026-11-29', to: TODAY };
const data = transform({
  summaries: { data: [{ calendarDate: '2026-12-04', movement: { steps: { value: 9120 } }, heartRate: { restingValue: 55 } }, { calendarDate: TODAY, movement: { steps: { value: 1500 } }, heartRate: { restingValue: 57 } }] },
  sleeps: [{ calendarDate: TODAY, deepSleepSeconds: 5400, lightSleepSeconds: 14400, remSleepSeconds: 5400, sleepScores: { overallScore: 81 } }],
  weights: { dailyWeightSummaries: [{ summaryDate: '2026-12-03', allWeightMetrics: [{ calendarDate: '2026-12-03', timestampGMT: 1, weight: 81.6, bodyFat: 19.5 }] }] },
  activities: [{ activityName: 'Morning Walk', startTimeLocal: `${TODAY} 06:30:00`, duration: 1800, distance: 3218.688, calories: 150, averageHR: 98, activityType: { typeKey: 'walking' } }],
}, RANGE);
const doc = { v: 1, status: 'ok', syncedAt: new Date().toISOString(), range: RANGE, ...data };
gh.extra['garmin.json'] = JSON.stringify(doc);
await page.evaluate(() => localStorage.removeItem('rep-garmin-auto.v1')); // skip the 10-minute pause
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.hero');
await page.waitForFunction(() => { try { return !!JSON.parse(localStorage.getItem('rep-garmin-auto.v1') || '{}').syncedAt; } catch { return false; } }, null, { timeout: 20000 });
const state = await page.evaluate(() => JSON.parse(localStorage.getItem('rep-workout.v1')));
assert(state.daily['2026-12-04'].steps === 7000, 'typed steps kept (Garmin said 9,120)');
assert(state.daily[TODAY].steps === 1500 && state.daily[TODAY].sleep === 7, 'today’s steps and sleep arrived');
assert((state.activities || []).length === 1 && state.activities[0].kind === 'walk', 'the workout arrived');
assert(state.bodyweight.some(b => b.date === '2026-12-03' && b.lb === 179.9 && b.source === 'garmin'), 'weigh-in arrived');
t = await settingsText();
assert(/Syncing automatically/.test(t) && /Last good sync: /.test(t) && /1 value differs|1 values? differ/.test(t), 'status: syncing automatically, last sync time, one value differs');
await page.screenshot({ path: SHOTS + 'auto-2-synced-conflict.png' });
await page.click('[data-act=garminAutoReview]'); await page.waitForSelector('#sheet.open [data-act=garminImport]');
const sheet = await page.locator('#sheet').innerText();
assert(/Steps/.test(sheet) && /7,000/.test(sheet) && /9,120/.test(sheet), 'review sheet shows both values');
await page.waitForTimeout(400); await page.screenshot({ path: SHOTS + 'auto-3-review.png' });
await page.click('#sheet .panel [data-act=closeSheet]');

// the gist keeps rep-sync.json for the app and garmin.json for the Action; the app never writes garmin.json
assert(JSON.parse(gh.gist.content).v != null, 'rep-sync.json still the app’s own document');

// a failed run: error recorded, old data kept
gh.extra['garmin.json'] = JSON.stringify({ ...doc, status: 'error', error: { code: 'key_rejected', at: new Date().toISOString() } });
await page.evaluate(() => localStorage.removeItem('rep-garmin-auto.v1'));
await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('.hero');
await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('rep-garmin-auto.v1') || '{}').status === 'error'; } catch { return false; } }, null, { timeout: 20000 });
t = await settingsText();
assert(/Last Garmin sync failed/.test(t) && /expired or been deleted/.test(t) && /Older data is untouched/.test(t), 'failure explained in plain words');
await page.screenshot({ path: SHOTS + 'auto-4-error.png' });
assert((await page.evaluate(() => JSON.parse(localStorage.getItem('rep-workout.v1')).activities.length)) === 1, 'earlier Garmin data still in the app');

// tester build: nothing
const tctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
await tctx.route('**/api.github.com/**', handler);
const tp = await tctx.newPage(); await tp.goto(BASE + 'tester/'); await tp.waitForSelector('.hero, #planBuilder.show');
if (await tp.locator('#planBuilder.show').count()) { await tp.click('#pbSkip'); await tp.waitForSelector('#onboard.show'); }
if (await tp.locator('#onboard.show').count()) { await tp.locator('[data-act=onboardSave]').scrollIntoViewIfNeeded(); await tp.click('[data-act=onboardSave]'); await tp.waitForSelector('#todayTitle'); }
await tp.click('.tabbar [data-tab=settings]'); await tp.waitForSelector('[data-act=garminPick]');
const tt = await tp.locator('main').innerText();
assert(!/Automatic sync/.test(tt) && (await tp.locator('[data-act=garminAutoReview]').count()) === 0, 'tester build: no automatic-sync section');
assert(await tp.evaluate(() => localStorage.getItem('rep-garmin-auto.v1')) === null, 'tester build: never checks for garmin.json');
assert(!errors.length, 'no console or page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close(); if (server) try { process.kill(-server.pid); } catch { }
log('DONE');
