// Garmin auto-sync: the Action script (transform, Garmin calls, gist write, secrets never logged) and the app side (pull + merge).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state as baseState, clone } from '../src/store.js';
import { transform, run, pacificDay, garminData, github, AUTO_FILE, describeShape } from '../scripts/garmin-sync.mjs';
import { parseAutoDoc, pullGarminAuto, describeAuto, readRec, AUTO_KEY, CHECK_MS, STALE_MS } from '../src/garmin-auto.js';
import { planImport } from '../src/garmin.js';
import { garminSettingsCard } from '../src/garmin-ui.js';

const KEY = 'KEY-super-secret-garmin-0123456789';
const GTOKEN = 'ghp_SECRETgisttoken0123456789abcdef';
const BEARER = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.signaturesignature1234567890';
const NOW = new Date('2026-12-05T14:00:00Z'); // 06:00 PST on Dec 5
const RANGE = { from: '2026-11-29', to: '2026-12-05' };

// ---- mocked Garmin Personal API payloads (shapes from Garmin's published Swagger spec)
const GARMIN = {
  summaries: { data: [
    { calendarDate: '2026-12-04', movement: { steps: { value: 9120 } }, heartRate: { restingValue: 55 } },
    { calendarDate: '2026-12-05', movement: { steps: { value: 1500 } }, heartRate: { restingValue: 57 } },
    { calendarDate: '2026-12-03', movement: {}, heartRate: {} },
  ] },
  sleeps: [
    { calendarDate: '2026-12-05', deepSleepSeconds: 5400, lightSleepSeconds: 14400, remSleepSeconds: 5400, awakeSleepSeconds: 1800, sleepTimeSeconds: 27000, sleepScores: { overallScore: 81 } },
    { calendarDate: '2026-12-04', sleepTimeSeconds: 600 },
  ],
  weights: { dailyWeightSummaries: [
    { summaryDate: '2026-12-04', allWeightMetrics: [
      { calendarDate: '2026-12-04', timestampGMT: 2000, weight: 82.0, bodyFat: 20.1 },
      { calendarDate: '2026-12-04', timestampGMT: 1000, weight: 81.6, bodyFat: 19.5 },
    ] },
    { summaryDate: '2026-12-02', latestWeight: [{ calendarDate: '2026-12-02', weight: 81500, bodyFat: null }] }, // grams
  ] },
  activities: [
    { activityName: 'Morning Walk', startTimeLocal: '2026-12-05 06:30:00', duration: 1800.5, distance: 3218.688, calories: 150, averageHR: 98, maxHR: 120, activityType: { typeKey: 'walking' } },
    { activityName: 'Legs', startTimeLocal: '2026-12-04 17:00:00', duration: 3600, calories: 400, averageHR: 110, activityType: { typeKey: 'strength_training' } },
    { activityName: 'old', startTimeLocal: '2026-11-01 17:00:00', duration: 60, activityType: { typeKey: 'running' } },
    { activityName: 'broken', activityType: { typeKey: 'running' } },
  ],
};

test('pacificDay: Pacific calendar day, not UTC', () => {
  assert.equal(pacificDay(new Date('2026-12-05T03:00:00Z')), '2026-12-04'); // 7 PM PST Dec 4
  assert.equal(pacificDay(NOW, 6), '2026-11-29');
  assert.equal(pacificDay(new Date('2026-07-01T06:30:00Z')), '2026-06-30'); // PDT
});

test('transform: steps, resting HR, sleep (stages, no awake), weight (earliest, kg→lb, grams), activities (miles, minutes, kinds)', () => {
  const t = transform(GARMIN, RANGE);
  assert.deepEqual(t.days['2026-12-04'], { steps: 9120, rhr: 55 });
  assert.deepEqual(t.days['2026-12-05'], { steps: 1500, rhr: 57, sleepH: 7.0, sleepScore: 81, deepS: 5400, lightS: 14400, remS: 5400, awakeS: 1800 }); // 25200 s of stages = 7.0 h; the 1800 s awake is kept as a stage but NOT counted in sleepH
  assert.equal(t.days['2026-12-03'], undefined);                         // empty day → nothing
  assert.equal(t.days['2026-12-04'].sleepH, undefined);                  // 10-minute "night" ignored
  assert.deepEqual(t.weights.map(w => [w.date, w.lb, w.bf, w.from]), [['2026-12-04', 179.9, 19.5, 'api'], ['2026-12-02', 179.7, undefined, 'api']]);
  assert.equal(t.activities.length, 2);
  const walk = t.activities.find(a => a.kind === 'walk');
  assert.equal(walk.start, '2026-12-05T06:30:00'); assert.equal(walk.mi, 2); assert.equal(walk.mins, 30); assert.equal(walk.kcal, 150); assert.equal(walk.avgHr, 98); assert.equal(walk.from, 'api'); assert.equal(walk.src, 'garmin');
  assert.equal(t.activities.find(a => a.kind === 'strength').title, 'Legs');
});
test('transform: empty / odd responses never throw', () => {
  assert.deepEqual(transform({ summaries: null, sleeps: null, weights: null, activities: null }, RANGE), { days: {}, weights: [], activities: [] });
  assert.doesNotThrow(() => transform({ summaries: { data: [null, 5, { calendarDate: 'x' }] }, sleeps: [null, {}], weights: { dailyWeightSummaries: [{}] }, activities: [null, {}] }, RANGE));
});

// ---- fakes: Garmin + GitHub in one fetch
function fakeWorld({ garmin = {}, gists, failToken = 0, failData = 0 } = {}) {
  const calls = [];
  const world = { calls, gists: gists || { g1: { description: 'Rep sync', updated_at: '2026-12-01T00:00:00Z', files: { 'rep-sync.json': { content: '{"v":2,"orig":true}' } } } } };
  const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => structuredClone(body), text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  world.fetch = async (url, opts = {}) => {
    const u = new URL(url); const method = opts.method || 'GET'; const auth = (opts.headers || {}).Authorization;
    calls.push({ method, host: u.host, path: u.pathname, auth, body: opts.body });
    if (u.host === 'personal.connectapi.garmin.com') {
      if (u.pathname.endsWith('/personal-api-key/token')) { assert.equal(method, 'POST'); assert.equal(auth, `ApiKey ${KEY}`); return failToken ? json('no', failToken) : json(BEARER); }
      assert.equal(auth, `Bearer ${BEARER}`);
      if (failData) return json('x', failData);
      const m = u.pathname; const g = { ...GARMIN, ...garmin };
      if (m.includes('dailysummaries')) { assert.equal(u.searchParams.get('startDate'), RANGE.from); assert.equal(u.searchParams.get('endDate'), RANGE.to); return json(g.summaries); }
      if (m.includes('dailySleepSummariesByDate')) return json(g.sleeps);
      if (m.includes('/weight-service/weight/range/')) return json(g.weights);
      if (m.includes('activities/search/activities')) return json(g.activities);
      return json('nope', 404);
    }
    assert.equal(u.host, 'api.github.com'); assert.equal(auth, `Bearer ${GTOKEN}`);
    if (u.pathname === '/gists' && method === 'GET') return json(Object.entries(world.gists).map(([id, g]) => ({ id, description: g.description, updated_at: g.updated_at, files: Object.fromEntries(Object.keys(g.files).map(n => [n, { filename: n }])) })));
    const m = /^\/gists\/(\w+)$/.exec(u.pathname); const g = m && world.gists[m[1]];
    if (!g) return json({}, 404);
    if (method === 'GET') return json({ id: m[1], files: g.files });
    if (method === 'PATCH') { const files = JSON.parse(opts.body).files; for (const [n, f] of Object.entries(files)) g.files[n] = { content: f.content }; return json({ id: m[1] }); }
    return json({}, 405);
  };
  return world;
}
const env = (extra = {}) => ({ GARMIN_PERSONAL_API_KEY: KEY, FORGE_GIST_TOKEN: GTOKEN, ...extra });
const runWith = (world, e = env()) => { const logs = []; return run(e, { fetchImpl: world.fetch, now: NOW, log: s => logs.push(s) }).then(r => ({ r, logs })); };

test('run: pulls from Garmin and writes ONLY garmin.json to the Rep sync gist; rep-sync.json untouched', async () => {
  const w = fakeWorld(); const { r } = await runWith(w);
  assert.equal(r.ok, true);
  const patches = w.calls.filter(c => c.method === 'PATCH');
  assert.equal(patches.length, 1);
  assert.deepEqual(Object.keys(JSON.parse(patches[0].body).files), [AUTO_FILE]);
  assert.equal(w.gists.g1.files['rep-sync.json'].content, '{"v":2,"orig":true}');
  const doc = JSON.parse(w.gists.g1.files[AUTO_FILE].content);
  assert.equal(doc.v, 1); assert.equal(doc.status, 'ok'); assert.equal(doc.syncedAt, NOW.toISOString()); assert.deepEqual(doc.range, RANGE);
  assert.equal(doc.days['2026-12-04'].steps, 9120); assert.equal(doc.activities.length, 2);
});
test('run: nothing from Garmin and neither secret ever reaches the log (public repo)', async () => {
  const w = fakeWorld(); const { logs } = await runWith(w);
  const text = logs.join('\n');
  for (const secret of [KEY, GTOKEN, '9120', 'Morning Walk', '179.9', '2026-12-04']) assert.ok(!text.includes(secret), `log leaked ${secret}`);
  assert.ok(logs.some(l => /Garmin sync ok/.test(l)));
  // the only ::add-mask:: lines are masks, never values
  const w2 = fakeWorld({ failData: 401 }); const bad = await runWith(w2);
  for (const secret of [KEY, GTOKEN, BEARER]) assert.ok(!bad.logs.join('\n').replace(`::add-mask::${BEARER}`, '').includes(secret));
});
test('run: only GARMIN key goes to Garmin, only gist token goes to GitHub', async () => {
  const w = fakeWorld(); await runWith(w);
  for (const c of w.calls) { if (c.host === 'api.github.com') assert.equal(c.auth, `Bearer ${GTOKEN}`); else assert.ok(c.auth.endsWith(KEY) || c.auth === `Bearer ${BEARER}`); }
});
test('run: Garmin rejects the key → old data kept, error recorded in plain code, run reports failure', async () => {
  const good = fakeWorld(); await runWith(good);
  const w = fakeWorld({ failToken: 401, gists: good.gists });
  const { r, logs } = await runWith(w);
  assert.equal(r.ok, false); assert.equal(r.code, 'key_rejected');
  const doc = JSON.parse(w.gists.g1.files[AUTO_FILE].content);
  assert.equal(doc.status, 'error'); assert.equal(doc.error.code, 'key_rejected'); assert.equal(doc.syncedAt, NOW.toISOString()); assert.equal(doc.days['2026-12-04'].steps, 9120); // last good data still there
  assert.equal(w.gists.g1.files['rep-sync.json'].content, '{"v":2,"orig":true}');
  assert.ok(logs.some(l => /key_rejected/.test(l)));
});
test('run: Garmin 500 / 429 / garbage map to codes', async () => {
  assert.equal((await runWith(fakeWorld({ failData: 503 }))).r.code, 'garmin_unavailable');
  assert.equal((await runWith(fakeWorld({ failData: 429 }))).r.code, 'rate');
  const w = fakeWorld(); const f = w.fetch; w.fetch = async (u, o) => (String(u).includes('dailysummaries') ? { ok: true, status: 200, json: async () => { throw new Error('html'); } } : f(u, o));
  assert.equal((await runWith(w)).r.code, 'bad_data');
});
test('run: missing secrets stop before any network call', async () => {
  const w = fakeWorld(); const a = await runWith(w, env({ GARMIN_PERSONAL_API_KEY: '' })); const b = await runWith(w, env({ FORGE_GIST_TOKEN: '' }));
  assert.equal(a.r.code, 'no_key'); assert.equal(b.r.code, 'no_gist_token'); assert.equal(w.calls.length, 0);
});
test('run: gist discovery — ignores other gists, handles duplicates, honours FORGE_GIST_ID', async () => {
  const files = { 'rep-sync.json': { content: '{}' } };
  const gists = { a: { description: 'Rep sync', updated_at: '2026-12-02T00:00:00Z', files: { ...files } }, b: { description: 'Rep sync', updated_at: '2026-12-03T00:00:00Z', files: { ...files } }, c: { description: 'notes', updated_at: '2026-12-04T00:00:00Z', files: { 'x.md': { content: 'hi' } } }, d: { description: 'Rep sync (tester)', updated_at: '2026-12-04T00:00:00Z', files: { ...files } } };
  const w = fakeWorld({ gists }); await runWith(w);
  assert.ok(gists.a.files[AUTO_FILE] && gists.b.files[AUTO_FILE]); assert.ok(!gists.c.files[AUTO_FILE] && !gists.d.files[AUTO_FILE]);
  const w2 = fakeWorld({ gists: { a: { description: 'Rep sync', updated_at: 'x', files: { ...files } }, b: { description: 'Rep sync', updated_at: 'y', files: { ...files } } } });
  await runWith(w2, env({ FORGE_GIST_ID: 'a' })); assert.ok(w2.gists.a.files[AUTO_FILE] && !w2.gists.b.files[AUTO_FILE]);
  const none = await runWith(fakeWorld({ gists: { z: { description: 'other', files: {} } } })); assert.equal(none.r.code, 'gist_missing');
});

// ---- app side
const blankState = () => { const s = clone(baseState); s.activities = []; s.garminDays = []; s.daily = {}; s.bodyweight = []; s.sessions = []; return s; };
const memLS = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const appPull = async (world, state, ls, extra = {}) => { let saves = 0; const r = await pullGarminAuto({ token: GTOKEN, gistId: 'g1', state, save: () => { saves++; }, fetchImpl: world.fetch, now: NOW.getTime(), ls, enabled: true, ...extra }); return { r, saves }; };
const appWorld = async () => { const w = fakeWorld(); await runWith(w); w.calls.length = 0; return w; };

test('app: end to end — Action output merges into a fresh Forge; second pull changes nothing', async () => {
  const w = await appWorld(); const s = blankState(); const ls = memLS();
  const { r, saves } = await appPull(w, s, ls);
  assert.equal(r.changed, true); assert.equal(saves, 1); assert.equal(r.conflicts, 0);
  assert.equal(s.daily['2026-12-04'].steps, 9120); assert.equal(s.daily['2026-12-05'].sleep, 7);
  assert.equal(s.activities.length, 2); assert.equal(s.bodyweight.find(b => b.date === '2026-12-04').lb, 179.9);
  assert.equal(s.garminDays.find(d => d.date === '2026-12-05').rhr, 57);
  const again = await appPull(w, s, ls, { force: true });
  assert.equal(again.r.changed, false); assert.equal(again.saves, 0); assert.equal(s.activities.length, 2);
});
test('app: typed values win — conflicts are kept as typed, counted, and reviewable', async () => {
  const w = await appWorld(); const s = blankState(); const ls = memLS();
  s.daily['2026-12-04'] = { protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: null, steps: 7000, dizzy: null, dizzyNote: '', cls: false };
  s.bodyweight = [{ date: '2026-12-04', lb: 185 }];
  const { r } = await appPull(w, s, ls);
  assert.equal(s.daily['2026-12-04'].steps, 7000); const mine = s.bodyweight.find(b => b.date === '2026-12-04'); assert.equal(mine.lb, 185); assert.equal(mine.source, undefined);
  assert.equal(r.conflicts, 2);
  const rec = readRec(ls); assert.equal(rec.conflicts, 2); assert.ok(rec.payload);
  assert.equal(planImport(s, rec.payload).conflicts.length, 2); // the review sheet gets the same plan
  assert.equal(s.daily['2026-12-05'].steps, 1500); // non-conflicting data still arrived
});
test('app: a duplicate workout he already imported from a file is merged, not doubled', async () => {
  const w = await appWorld(); const s = blankState();
  s.activities = [{ id: 'g20261205T063015', date: '2026-12-05', start: '2026-12-05T06:30:15', kind: 'walk', src: 'garmin', from: 'fit', mins: 30 }]; // 15 s apart
  await appPull(w, s, memLS());
  assert.equal(s.activities.filter(a => a.kind === 'walk').length, 1);
});
test('app: checks at most every 10 minutes, off when disabled (tester), quiet when offline or file missing', async () => {
  const w = await appWorld(); const s = blankState(); const ls = memLS();
  await appPull(w, s, ls); const n = w.calls.length;
  const soon = await appPull(w, s, ls, { now: NOW.getTime() + 60000 }); assert.equal(soon.r.checked, false); assert.equal(w.calls.length, n);
  const later = await appPull(w, s, ls, { now: NOW.getTime() + CHECK_MS + 1 }); assert.equal(later.r.checked, true);
  const tester = await appPull(w, blankState(), memLS(), { enabled: false }); assert.equal(tester.r.checked, false); assert.equal(w.calls.length, n + 1);
  const offline = await appPull({ fetch: async () => { throw new Error('offline'); } }, blankState(), memLS(), {}); assert.equal(offline.r.changed, false);
  const empty = fakeWorld(); const l2 = memLS(); await appPull(empty, blankState(), l2); assert.equal(readRec(l2).none, true);
});
test('app: hostile or malformed garmin.json is ignored field by field', () => {
  assert.equal(parseAutoDoc({ v: 2 }), null); assert.equal(parseAutoDoc(null), null);
  const a = parseAutoDoc({ v: 1, status: 'ok', days: { '2026-12-01': { steps: -5, rhr: 'x' }, bad: { steps: 1 }, '2026-12-02': { steps: 5000, sleepH: 99 } }, weights: [{ date: '2026-12-01', lb: 1 }, { date: '2026-12-02', lb: 180 }], activities: [{ id: 1 }, { id: 'a', date: '2026-12-02', start: '2026-12-02T10:00:00', kind: 'run', mins: 20, evil: '<script>' }] });
  assert.deepEqual(a.parsed.days, { '2026-12-02': { steps: 5000 } }); assert.equal(a.parsed.weights.length, 1); assert.equal(a.parsed.activities.length, 1); assert.equal(a.parsed.activities[0].evil, undefined);
});
test('app: sync data stays sane — activities sync through rep-sync.json flatten like any imported Garmin data', async () => {
  const w = await appWorld(); const s = blankState(); await appPull(w, s, memLS());
  const { flatten } = await import('../src/sync.js'); const flat = flatten(s);
  assert.ok(Object.keys(flat).some(k => k.startsWith('act:')) && Object.keys(flat).some(k => k.startsWith('gd:')));
});

test('status: plain words for waiting, ok, stale, error, off; conflicts button', () => {
  const T = NOW.getTime(); const ok = { checkedAt: T, status: 'ok', syncedAt: new Date(T - 3 * 3600e3).toISOString(), lastMergeAt: T - 1000, lastMerge: { steps: 2, activities: 1 } };
  assert.equal(describeAuto({}, T, true).level, 'waiting');
  assert.equal(describeAuto({ checkedAt: T, none: true }, T, true).headline, 'Waiting for the first sync');
  const a = describeAuto(ok, T, true); assert.equal(a.level, 'ok'); assert.match(a.lines.join(' '), /Last good sync: 3 h ago/); assert.match(a.lines.join(' '), /1 workout, 2 days of steps/);
  assert.equal(describeAuto({ ...ok, syncedAt: new Date(T - STALE_MS - 3600e3).toISOString() }, T, true).level, 'stale');
  const e = describeAuto({ ...ok, status: 'error', error: { code: 'key_rejected', at: new Date(T - 600e3).toISOString() } }, T, true);
  assert.equal(e.level, 'error'); assert.match(e.lines[0], /expired or been deleted/); assert.match(e.lines.join(' '), /Older data is untouched/);
  assert.equal(describeAuto(ok, T, false).level, 'off');
  const html = garminSettingsCard(blankState(), { ...a, conflicts: 3 }); assert.match(html, /garminAutoReview/); assert.match(html, /3 values differ/);
  assert.ok(!/garminAuto"/.test(garminSettingsCard(blankState(), { level: 'off', lines: [] })));
});


test('run --dry-run: fetches Garmin, prints counts, never writes to the gist', async () => {
  const w = fakeWorld(); const logs = [];
  const r = await run(env(), { fetchImpl: w.fetch, now: NOW, log: s => logs.push(s), dryRun: true });
  assert.equal(r.ok, true); assert.equal(r.wrote, false);
  assert.equal(r.counts.days, 2); assert.equal(r.counts.activities, 2); assert.equal(r.counts.weights, 2);
  assert.equal(w.calls.filter(c => c.method === 'PATCH').length, 0);
  assert.ok(!w.gists.g1.files[AUTO_FILE]);
  assert.ok(logs.some(l => /dry-run ok/.test(l)) && logs.some(l => /days: 2/.test(l)));
  const text = logs.join('\n');
  for (const secret of [KEY, GTOKEN, '9120', 'Morning Walk', '179.9']) assert.ok(!text.includes(secret), `dry-run log leaked ${secret}`);
});
test('describeShape reports types and lengths, never values', () => {
  const s = describeShape({ data: [{ calendarDate: '2026-12-04', movement: { steps: { value: 9120 } } }] });
  assert.match(s, /array\(len=1\)/); assert.match(s, /steps:\{value:number\}/);
  assert.ok(!s.includes('2026') && !s.includes('9120'));
});

test('editions: auto-sync on for the personal build, off in the tester build', () => {
  assert.match(readFileSync(new URL('../src/edition.js', import.meta.url), 'utf8'), /garminAuto: true/);
  assert.match(readFileSync(new URL('../scripts/tester/edition.js', import.meta.url), 'utf8'), /garminAuto: false/);
});
test('workflow: schedule + manual, no token permissions, pinned action, secrets only as env, forks skipped', () => {
  const y = readFileSync(new URL('../.github/workflows/garmin-sync.yml', import.meta.url), 'utf8');
  assert.match(y, /schedule:/); assert.match(y, /workflow_dispatch/); assert.match(y, /^permissions: \{\}/m);
  assert.match(y, /uses: actions\/checkout@[0-9a-f]{40}/); assert.ok(!/pull_request/.test(y));
  for (const n of ['GARMIN_PERSONAL_API_KEY', 'FORGE_GIST_TOKEN', 'FORGE_GIST_ID']) assert.match(y, new RegExp(`${n}: \\$\\{\\{ secrets\\.${n} \\}\\}`));
  assert.match(y, /github\.repository == 'marquanmcqueen411-cpu\/rep-workout'/);
  assert.ok(!/set -x|ACTIONS_STEP_DEBUG|echo /.test(y));
  assert.equal((y.match(/\$\{\{/g) || []).length, 3); // only the three secrets are interpolated
});
test('script source never prints responses (guard against a future console.log(data))', () => {
  const src = readFileSync(new URL('../scripts/garmin-sync.mjs', import.meta.url), 'utf8');
  const logs = src.split('\n').filter(l => /console\.|log\(/.test(l) && !l.trim().startsWith('//'));
  for (const l of logs) assert.ok(!/(raw|doc|data|bearer\b(?!\)\} \/\/)|key\b|gtoken|token)\b/.test(l.replace(/GARMIN_PERSONAL_API_KEY|FORGE_GIST_TOKEN/g, '').replace('::add-mask::${bearer}', '')) || /add-mask|e\.code|failure\.code|set\b|no "Rep|describeShape|dry-run/.test(l), `suspicious log line: ${l.trim()}`);
});
