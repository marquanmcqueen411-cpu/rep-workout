// v2.13.1 e2e: milestones only pop up when a new one is reached.
//  - existing phone updated from v2.13.0 with old wins never marked seen → no pop-up on open / reload
//  - new iPhone that syncs existing history (gist has only _init seen, like the real gist) → no pop-up, also after reloads
//  - a milestone reached today → shows once; closing without tapping → not shown again
//  - a win earned on the other phone on an earlier day and synced over later → shown once on this phone
// GitHub is mocked in the browser; nothing touches the real gist.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { flatten, toDoc, encodeDoc } from '../src/sync.js';

const BASE = (process.argv[2] || 'http://localhost:4173/').replace(/\/?$/, '/');
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SHOTS = process.env.SHOTS || '/workspace/forge-v2131-shots/'; mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };
let server = null;
try { await fetch(BASE); } catch {
  server = spawn('python3', ['-m', 'http.server', '4173', '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true }); server.unref();
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); try { if ((await fetch(BASE)).ok) break; } catch { } }
}

const NOW = new Date('2026-12-17T10:00:00-08:00');
const TODAY = '2026-12-17';
const TOKEN = 'ghp_e2e_fake_token_not_real';
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const sess = (id, date, w, exId = 'bench_press') => ({ id, workoutId: 'U1', workoutName: 'Upper A', start: date + 'T17:00:00.000Z', end: date + 'T18:00:00.000Z', date, status: 'done', week: 1, deload: false, badDay: false, exercises: [{ exId, reps: [6, 8], sets: [{ weight: w, reps: 8 }] }] });
// Marquan's kind of history: 255 → 244 lb, 12 workouts with PRs
const history = () => ({
  bodyweight: [{ date: '2026-10-23', lb: 255 }, { date: '2026-11-20', lb: 249 }, { date: '2026-12-10', lb: 244 }],
  sessions: Array.from({ length: 12 }, (_, i) => sess('h' + i, `2026-11-${String(2 + i * 2).padStart(2, '0')}`, 135 + i * 5)),
});

// ---- mocked GitHub gist
const gh = { content: null, v: 1, calls: [] };
const cors = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, x-oauth-scopes' };
const handler = async route => {
  const req = route.request(); const url = new URL(req.url()); const m = req.method();
  if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': 'Authorization, Content-Type, If-None-Match, Accept', 'access-control-allow-methods': 'GET, POST, PATCH' } });
  gh.calls.push(`${m} ${url.pathname}`);
  if ((req.headers()['authorization'] || '') !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, headers: cors, body: '{"message":"Bad credentials"}' });
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  const view = () => ({ id: 'gistv2131', description: 'Rep sync', public: false, updated_at: `2026-12-17T00:00:${String(gh.v % 60).padStart(2, '0')}Z`, files: { 'rep-sync.json': { filename: 'rep-sync.json', truncated: false, content: gh.content } } });
  if (url.pathname === '/user') return route.fulfill({ status: 200, headers: { ...cors, 'x-oauth-scopes': 'gist' }, body: '{"login":"e2e"}' });
  if (url.pathname === '/gists' && m === 'GET') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(gh.content ? [view()] : []) });
  if (url.pathname === '/gists' && m === 'POST') { gh.content = body.files['rep-sync.json'].content; gh.v++; return route.fulfill({ status: 201, headers: cors, body: JSON.stringify(view()) }); }
  if (url.pathname !== '/gists/gistv2131' || !gh.content) return route.fulfill({ status: 404, headers: cors, body: '{}' });
  if (m === 'GET') return route.fulfill({ status: 200, headers: { ...cors, etag: `W/"g${gh.v}"` }, body: JSON.stringify(view()) });
  if (m === 'PATCH') { gh.content = body.files['rep-sync.json'].content; gh.v++; return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(view()) }); }
  return route.fulfill({ status: 400, headers: cors, body: '{}' });
};

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
async function phone({ ua } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', colorScheme: 'dark', ...(ua ? { userAgent: ua } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('forge.celebrate', 'on'); } catch { } });
  await ctx.route('**/api.github.com/**', handler);
  const page = await ctx.newPage();
  await page.clock.install({ time: NOW }); await page.clock.resume();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/compute-pressure|401|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept().catch(() => {}));
  await page.goto(BASE); await page.waitForSelector('.hero');
  return { ctx, page };
}
const shown = page => page.locator('#celebrate.show').count();
const seen = page => page.evaluate(() => window.__rep.state.milestonesSeen.map(x => x.id));
const baseline = page => page.evaluate(() => localStorage.getItem('rep-workout.v1.msBaseline2131'));
async function reopen(page, n = 1) { for (let i = 0; i < n; i++) { await page.reload(); await page.waitForSelector('.hero'); await page.waitForTimeout(1800); } }

// ===== 1. existing phone updated from v2.13.0: history, rollout marker, old wins never marked seen (Let's go never tapped)
{
  const { ctx, page } = await phone();
  await page.waitForTimeout(1200);
  await page.evaluate(h => {
    const R = window.__rep, s = R.state;
    s.bodyweight = h.bodyweight; s.sessions = h.sessions; s.milestonesSeen = [{ id: '_init', at: 'x' }];
    localStorage.removeItem('rep-workout.v1.msBaseline2131'); R.save();
  }, history());
  await reopen(page);
  assert(!(await shown(page)), 'updated phone: old milestones do not pop up on open');
  const s1 = await seen(page);
  assert(s1.includes('wl:10') && s1.includes('wl:5') && s1.includes('wk:10'), 'updated phone: old wins filed as seen quietly — ' + s1.join(','));
  assert(['done', 'wait'].includes(await baseline(page)), 'updated phone: baseline ran — ' + await baseline(page));
  await reopen(page, 2);
  assert(!(await shown(page)), 'updated phone: reopening twice still shows nothing');
  await page.screenshot({ path: SHOTS + '01-updated-phone-no-popup.png' });

  // a milestone reached today shows once
  await page.evaluate(t => { const R = window.__rep; R.state.bodyweight.push({ date: t, lb: 239.5 }); R.save(); }, TODAY);
  await reopen(page);
  assert(await shown(page), 'updated phone: a milestone reached today pops up');
  const card = await page.locator('#celebrate').innerText();
  assert(/15 lb down/.test(card), 'updated phone: it is the 15 lb win — ' + card.replace(/\n/g, ' | '));
  await page.waitForTimeout(800);
  await page.screenshot({ path: SHOTS + '02-new-milestone-today.png' });
  await reopen(page); // closed without tapping
  assert(!(await shown(page)), 'updated phone: closed without tapping → not shown again');
  await reopen(page);
  assert(!(await shown(page)), 'updated phone: and not on the next open either');
  await page.screenshot({ path: SHOTS + '03-after-reopen-no-repeat.png' });

  // Trophies still lists everything
  await page.click('.tabbar [data-tab=progress]'); await page.waitForSelector('#trophies');
  const tro = await page.locator('#trophies').innerText();
  assert(/earned/.test(tro) && /15 lb down/.test(tro) && /10 lb down/.test(tro), 'Trophies still lists earned wins');
  await ctx.close();
}

// ===== 2. new iPhone syncs existing history; the gist only has _init as seen (like the real gist)
{
  const remote = { sessions: history().sessions, bodyweight: history().bodyweight, daily: {}, settings: { goalWeight: 200, weeklyTarget: 5, targets: { protein: 210, steps: 7000 } }, milestonesSeen: [{ id: '_init', at: '2026-12-05T11:57:27.516Z' }], activities: [], garminDays: [], supplements: [] };
  gh.content = encodeDoc(toDoc(flatten(remote), { stamps: {} }), 'Android'); gh.v++;
  const msKeys = Object.keys(JSON.parse(gh.content).records).filter(k => k.startsWith('ms:'));
  assert(msKeys.length === 1 && msKeys[0] === 'ms:_init', 'mock gist mirrors the real one: only ms:_init is seen');

  const { ctx, page } = await phone({ ua: IOS });
  await page.waitForTimeout(1500);
  assert(!(await shown(page)), 'new iPhone: fresh install shows no pop-up');
  await page.click('.tabbar [data-tab=settings]'); await page.waitForSelector('#syncToken');
  await page.fill('#syncToken', TOKEN); await page.click('[data-act=syncConnect]');
  await page.waitForFunction(() => window.__rep.state.sessions.length >= 12, null, { timeout: 20000 });
  await page.waitForTimeout(2500);
  const st = await page.evaluate(() => ({ s: window.__rep.state.sessions.length, bw: window.__rep.state.bodyweight.length }));
  assert(st.s === 12 && st.bw >= 3, 'new iPhone: history arrived from sync ' + JSON.stringify(st));
  assert(!(await shown(page)), 'new iPhone: synced old milestones do NOT pop up after syncing');
  const s2 = await seen(page);
  assert(s2.includes('wl:10') && s2.includes('wk:10'), 'new iPhone: synced old wins filed as seen — ' + s2.join(','));
  assert((await baseline(page)) === 'done', 'new iPhone: baseline finished after the first sync');
  await page.click('.tabbar [data-tab=today]'); await page.waitForTimeout(300);
  await page.screenshot({ path: SHOTS + '04-new-iphone-after-sync-no-popup.png' });
  await reopen(page, 2);
  assert(!(await shown(page)), 'new iPhone: reopening twice after sync shows nothing');

  // the filed-away ids were uploaded, so the other phone will not repeat them either
  const up = Object.keys(JSON.parse(gh.content).records).filter(k => k.startsWith('ms:'));
  assert(up.some(k => /wl/.test(k)) && up.some(k => /wk/.test(k)), 'new iPhone: seen ids uploaded to the gist — ' + up.join(','));

  // a milestone reached today on the new iPhone shows once
  await page.evaluate(t => { const R = window.__rep; R.state.bodyweight.push({ date: t, lb: 239 }); R.save(); }, TODAY);
  await reopen(page);
  assert(await shown(page) && /15 lb down/.test(await page.locator('#celebrate').innerText()), 'new iPhone: a milestone reached today pops up once');
  if (await shown(page)) await page.click('#celGo');
  await reopen(page);
  assert(!(await shown(page)), 'new iPhone: not shown again after reload');

  // a win reached on the other phone yesterday and synced over later still shows once here
  const doc = JSON.parse(gh.content);
  doc.records['bw:2026-12-16'] = { t: Date.now(), d: { date: '2026-12-16', lb: 234 } };
  gh.content = JSON.stringify(doc); gh.v++;
  await page.evaluate(() => window.__rep.state && document.dispatchEvent(new Event('visibilitychange')));
  await page.evaluate(async () => { /* pull now */ });
  await page.click('.tabbar [data-tab=settings]');
  const syncBtn = page.locator('[data-act=syncNow]');
  if (await syncBtn.count()) await syncBtn.first().click();
  await page.waitForFunction(() => window.__rep.state.bodyweight.some(b => b.date === '2026-12-16'), null, { timeout: 20000 });
  await page.click('.tabbar [data-tab=today]');
  await page.waitForTimeout(2000);
  const later = await shown(page);
  assert(later, 'new iPhone: a win synced from the other phone after the baseline still pops up once');
  await reopen(page);
  assert(!(await shown(page)), 'new iPhone: that synced win is not repeated on the next open');
  await ctx.close();
}

assert(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
if (server) try { process.kill(-server.pid); } catch { }
console.log('\nV2.13.1 E2E PASSED');
