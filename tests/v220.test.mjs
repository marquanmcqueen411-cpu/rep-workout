// v2.2.0: sync between phones through a secret GitHub gist — merge per record, tombstones, conflicts, cycleStart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state as baseState, clone } from '../src/store.js';
import { flatten, unflatten, track, toDoc, merge, syncOnce, github, decodeDoc, earliestLift, DEVICE_SETTINGS, SYNC_FILE, SYNC_DESC, TOKEN_URL, ago } from '../src/sync.js';
import { syncedTotals } from '../src/foods.js';

let clock = 1_000_000;
const realNow = Date.now;
test.before(() => { Date.now = () => clock; });
test.after(() => { Date.now = realNow; });
const tickClock = (ms = 1000) => { clock += ms; };

function fakeGist() {
  const g = { text: '', n: 1, writes: 0, interleave: null };
  g.api = {
    async read(id, etag) {
      if (etag && g.interleave) { const f = g.interleave; g.interleave = null; await f(); }
      if (etag && etag === `"e${g.n}"`) return { unchanged: true, etag };
      return { text: g.text, etag: `"e${g.n}"`, updatedAt: `u${g.n}` };
    },
    async write(id, content) { g.text = content; g.n++; g.writes++; return { etag: `"e${g.n}"`, updatedAt: `u${g.n}` }; },
  };
  return g;
}
function phone(name, mutate) {
  const st = clone(baseState); st.sessions = []; st.daily = {}; st.settings.cycleStart = '2026-11-23';
  mutate && mutate(st);
  const dev = { name, st, meta: { gistId: 'g1' } };
  track(dev.meta, dev.st); // install: existing records get the "old" stamp
  return dev;
}
const sync = (dev, g) => syncOnce({ api: g.api, meta: dev.meta, getState: () => dev.st, apply: n => { dev.st = n; }, device: dev.name });
const session = (id, date, weight = 135) => ({ id, workoutId: 'upperA', workoutName: 'Upper A', date, start: `${date}T17:00:00.000Z`, end: `${date}T18:00:00.000Z`, status: 'done', exercises: [{ exId: 'bench', reps: [6, 8], sets: [{ weight, reps: 8, rir: 2 }, { weight, reps: 7, rir: 2 }] }] });
const food = (id, protein, kcal) => ({ id, ts: '2026-11-29T20:00:00.000Z', meal: 'lunch', name: 'food ' + id, qty: 1, grams: 100, servingGrams: 100, kcal, protein, fat: 1, carbs: 1, source: 'off' });
const dayWith = (foods, manual = []) => ({ protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: null, steps: 0, dizzy: null, dizzyNote: '', cls: false, supps: {},
  foodLog: foods, proteinLog: [...foods.map(f => ({ id: f.id, ts: f.ts, g: f.protein, label: f.name, fromFood: true })), ...manual] });

test('flatten → unflatten round-trips and is stable (no churn)', () => {
  const st = clone(baseState);
  st.sessions = [session('s1', '2026-11-29')];
  st.daily = { '2026-11-29': dayWith([food('f1', 23, 250)], [{ id: 'm1', ts: null, g: 40, label: 'shake' }]) };
  st.dizzyEvents = [{ ts: '2026-11-29T18:00:00Z', sessionId: 's1', note: 'x' }];
  const r1 = flatten(st);
  const back = unflatten(r1, st);
  assert.deepEqual(back.sessions, st.sessions);
  assert.deepEqual(back.dizzyEvents, st.dizzyEvents);
  assert.deepEqual(back.bodyweight, st.bodyweight);
  assert.equal(back.daily['2026-11-29'].foodLog.length, 1);
  assert.deepEqual(flatten(back), flatten(unflatten(flatten(back), back)));
  for (const k of Object.keys(r1)) assert.ok(!/token/i.test(k));
  for (const k of DEVICE_SETTINGS) assert.ok(!r1[`set:${k}`], `${k} stays on the device`);
  assert.ok(!r1['top:active'] && !r1['top:oneTime'], 'in-progress workout and one-time flags stay local');
});

test('two phones with different sessions combine (iPhone first, then Android) — nothing overwritten', async () => {
  const g = fakeGist();
  const iphone = phone('iPhone', st => { st.sessions = [session('ios-1', '2026-11-29')]; st.settings.cycleStart = '2026-11-29'; st.bodyweight.push({ date: '2026-11-29', lb: 254.2 }); });
  const android = phone('Android', st => { st.sessions = [session('and-1', '2026-11-20')]; st.sessions[0].status = 'done'; st.daily['2026-11-28'] = dayWith([food('a-f1', 30, 400)]); });
  android.st.sessions[0].exercises[0].sets = []; // an Android session with no logged sets (does not count as a lift)
  android.st.sessions.push(session('and-2', '2026-11-30'));
  tickClock(); await sync(iphone, g);
  tickClock(); const r = await sync(android, g);
  assert.ok(r.applied && r.pushed);
  tickClock(); await sync(iphone, g);
  for (const dev of [iphone, android]) {
    assert.deepEqual(dev.st.sessions.map(s => s.id).sort(), ['and-1', 'and-2', 'ios-1'], dev.name);
    assert.ok(dev.st.bodyweight.some(b => b.date === '2026-11-29' && b.lb === 254.2), dev.name + ' weigh-in');
    assert.equal(dev.st.daily['2026-11-28'].foodLog.length, 1, dev.name + ' food');
    assert.equal(dev.st.settings.cycleStart, '2026-11-29', dev.name + ': week 1 = earliest real lift across phones');
  }
  assert.equal(earliestLift(iphone.st.sessions), '2026-11-29');
});

test('a phone with no lifts never wins week 1, even if it connects first', async () => {
  const g = fakeGist();
  const android = phone('Android'); // cycleStart placeholder 2026-11-23, no lifts
  const iphone = phone('iPhone', st => { st.sessions = [session('ios-1', '2026-11-29')]; st.settings.cycleStart = '2026-11-29'; });
  tickClock(); await sync(android, g);
  tickClock(); await sync(iphone, g);
  tickClock(); await sync(android, g);
  assert.equal(iphone.st.settings.cycleStart, '2026-11-29');
  assert.equal(android.st.settings.cycleStart, '2026-11-29');
  // an earlier real lift from the other phone moves week 1 earlier
  android.st.sessions.push(session('and-0', '2026-11-27')); tickClock();
  await sync(android, g); tickClock(); await sync(iphone, g);
  assert.equal(iphone.st.settings.cycleStart, '2026-11-27');
});

test('edits travel; deletes travel as tombstones and do not come back', async () => {
  const g = fakeGist();
  const a = phone('iPhone', st => { st.sessions = [session('s1', '2026-11-29')]; st.daily['2026-11-29'] = dayWith([food('f1', 23, 250), food('f2', 10, 250)]); });
  const b = phone('Android');
  tickClock(); await sync(a, g); tickClock(); await sync(b, g);
  // edit on Android: heavier bench; delete a food on the iPhone
  b.st.sessions[0].exercises[0].sets[0].weight = 145; tickClock(); track(b.meta, b.st);
  const d = a.st.daily['2026-11-29']; d.foodLog = d.foodLog.filter(f => f.id !== 'f2'); d.proteinLog = d.proteinLog.filter(p => p.id !== 'f2'); tickClock(); track(a.meta, a.st);
  tickClock(); await sync(b, g); tickClock(); await sync(a, g); tickClock(); await sync(b, g);
  for (const dev of [a, b]) {
    assert.equal(dev.st.sessions[0].exercises[0].sets[0].weight, 145, dev.name + ' edit');
    assert.deepEqual(dev.st.daily['2026-11-29'].foodLog.map(f => f.id), ['f1'], dev.name + ' delete');
    assert.equal(dev.st.daily['2026-11-29'].protein, 23, dev.name + ' totals recomputed, no double count');
  }
  assert.ok(decodeDoc(g.text).tombs['fl:2026-11-29:f2'], 'tombstone stored in the gist');
  // a stale copy that still has f2 cannot bring it back
  const stale = phone('old', st => { st.daily['2026-11-29'] = dayWith([food('f1', 23, 250), food('f2', 10, 250)]); });
  tickClock(); await sync(stale, g);
  assert.deepEqual(stale.st.daily['2026-11-29'].foodLog.map(f => f.id), ['f1']);
});

test('same record edited on both phones: the later edit wins; newer edit beats an older delete', async () => {
  const g = fakeGist();
  const a = phone('iPhone', st => { st.bodyweight.push({ date: '2026-11-29', lb: 255 }); });
  const b = phone('Android');
  tickClock(); await sync(a, g); tickClock(); await sync(b, g);
  a.st.bodyweight.find(x => x.date === '2026-11-29').lb = 254.0; tickClock(); track(a.meta, a.st);
  b.st.bodyweight.find(x => x.date === '2026-11-29').lb = 253.6; tickClock(5000); track(b.meta, b.st); // later
  tickClock(); await sync(a, g); tickClock(); await sync(b, g); tickClock(); await sync(a, g);
  assert.equal(a.st.bodyweight.find(x => x.date === '2026-11-29').lb, 253.6);
  assert.equal(b.st.bodyweight.find(x => x.date === '2026-11-29').lb, 253.6);
  // pure merge: delete at t=10 vs edit at t=20 → edit wins; delete at t=30 → delete wins
  const rec = { records: { 'bw:x': { t: 20, d: { date: 'x', lb: 1 } } }, tombs: {} };
  assert.ok(merge({ records: {}, tombs: { 'bw:x': 10 } }, rec, 100).records['bw:x']);
  assert.ok(!merge({ records: {}, tombs: { 'bw:x': 30 } }, rec, 100).records['bw:x']);
});

test('first connect on a phone with data merges, never wipes; protein is not double counted', async () => {
  const g = fakeGist();
  const a = phone('iPhone', st => { st.daily['2026-11-29'] = dayWith([food('f1', 23, 250)], [{ id: 'm1', ts: null, g: 40, label: 'shake' }]); });
  const b = phone('Android', st => { st.daily['2026-11-29'] = dayWith([food('f9', 30, 300)]); st.sessions = [session('b1', '2026-11-28')]; });
  tickClock(); await sync(a, g); tickClock(); await sync(b, g); tickClock(); await sync(a, g);
  const d = a.st.daily['2026-11-29'];
  assert.deepEqual(d.foodLog.map(f => f.id).sort(), ['f1', 'f9']);
  assert.equal(syncedTotals(d).protein, 93); assert.equal(d.protein, 93); // 23 + 30 food + 40 manual
  assert.equal(b.st.sessions.length, 1);
});

test('push conflict: another phone wrote mid-sync → re-pull, merge and retry once', async () => {
  const g = fakeGist();
  const a = phone('iPhone', st => { st.sessions = [session('a1', '2026-11-29')]; });
  const b = phone('Android', st => { st.sessions = [session('b1', '2026-11-29')]; });
  tickClock(); await sync(a, g);
  b.st.sessions.push(session('b2', '2026-11-30'));
  a.st.sessions.push(session('a2', '2026-11-30')); tickClock(); track(a.meta, a.st);
  g.interleave = async () => { tickClock(); await sync(b, g); }; // Android pushes while the iPhone is merging
  tickClock(); await sync(a, g);
  const ids = decodeDoc(g.text);
  for (const id of ['a1', 'a2', 'b1', 'b2']) assert.ok(ids.records['s:' + id], id + ' kept in gist');
});

test('GitHub client: token checks, plain-word errors, secret gist, truncated file via raw_url', async () => {
  const calls = [];
  const mk = (routes) => async (url, init = {}) => {
    calls.push({ url, init });
    for (const [re, fn] of routes) if (re.test(url) && (!fn.method || fn.method === (init.method || 'GET'))) return fn(url, init);
    throw new TypeError('Failed to fetch');
  };
  const res = (status, body, headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Map(Object.entries(headers)), json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  res.h = m => ({ get: k => m[k.toLowerCase()] ?? null });
  const R = (status, body, headers = {}) => ({ ...res(status, body), headers: res.h(headers) });
  await assert.rejects(github('bad', mk([[/\/user$/, () => R(401, {})]])).user(), e => e.code === 'badtoken');
  await assert.rejects(github('t', mk([[/\/user$/, () => R(200, {}, { 'x-oauth-scopes': 'repo' })]])).user(), e => e.code === 'scope');
  await assert.rejects(github('t', mk([])).user(), e => e.code === 'offline');
  await assert.rejects(github('t', mk([[/\/gists\/x$/, () => R(404, {})]])).read('x'), e => e.code === 'gone');
  await assert.rejects(github('t', mk([[/\/user$/, () => R(403, {}, { 'x-ratelimit-remaining': '0' })]])).user(), e => e.code === 'rate');
  let created;
  const api = github('ghp_test', mk([
    [/\/gists\?per_page/, () => R(200, [{ id: 'other', description: 'notes', files: { 'a.md': {} } }])],
    [/\/gists$/, (u, i) => { created = JSON.parse(i.body); return R(201, { id: 'new1', updated_at: 'u1' }, { etag: '"e1"' }); }],
    [/\/gists\/big$/, () => R(200, { id: 'big', updated_at: 'u2', files: { [SYNC_FILE]: { truncated: true, content: '{"app":"rep', raw_url: 'https://gist.githubusercontent.com/raw/big' } } }, { etag: '"e2"' })],
    [/gist\.githubusercontent\.com\/raw\/big/, () => R(200, '{"app":"rep-workout","records":{},"tombs":{}}')],
  ]));
  assert.equal(await api.find(), null);
  const c = await api.create('{}');
  assert.equal(c.id, 'new1'); assert.equal(created.public, false); assert.equal(created.description, SYNC_DESC); assert.ok(created.files[SYNC_FILE]);
  const big = await api.read('big');
  assert.equal(JSON.parse(big.text).app, 'rep-workout');
  const rawCall = calls.find(x => /githubusercontent/.test(x.url));
  assert.ok(!rawCall.init.headers, 'raw fetch sends no token');
  assert.equal(calls.find(x => /\/gists$/.test(x.url)).init.headers.Authorization, 'Bearer ghp_test');
});

test('token stays out of state, backups and logs; Settings has the sync card', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../src/sync-client.js', import.meta.url), 'utf8');
  const sync = readFileSync(new URL('../src/sync.js', import.meta.url), 'utf8');
  assert.ok(!/console\./.test(client) && !/console\./.test(sync), 'no console logging in sync code');
  assert.match(client, /TOKEN_KEY/); assert.ok(!/state\.[a-zA-Z.]*token/i.test(app + client), 'token never stored in app state');
  assert.match(app, /type="password"/); assert.match(app, /Sync between phones/); assert.match(app, /data-act="syncNow"/); assert.match(app, /data-act="syncDisconnect"/); assert.match(app, /data-act="syncConnect"/);
  assert.equal(TOKEN_URL, 'https://github.com/settings/tokens/new?scopes=gist&description=Rep%20sync');
  assert.match(app, /forgetSync\(\); resetAll\(\)/, 'erase-all disconnects first so it never deletes the other phone');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /rep-v2\.12\.0/); assert.match(sw, /\.\/src\/sync\.js/); assert.match(sw, /\.\/src\/sync-client\.js/);
  assert.equal(ago(clock - 120000, clock), '2 min ago');
});
