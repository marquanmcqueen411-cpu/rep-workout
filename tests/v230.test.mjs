// v2.3.0 — workout completion + rotation, stale-session repair, gist combine, photo-scan hook.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state as baseState, clone, finalizeStaleActive, isStaleActive, materializeActive, loggedSetCount, repairSessions230, STALE_ACTIVE_MS, lastFinalize } from '../src/store.js';
import * as store from '../src/store.js';
import * as L from '../src/logic.js';
import { track, syncOnce, flatten, merge, toDoc, github, combineGists, SYNC_FILE } from '../src/sync.js';

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = ymd(new Date());
const yesterday = ymd(new Date(Date.now() - 86400000));

const activeOf = (overrides = {}) => ({
  id: 's-active', workoutId: 'U1', workoutName: 'Upper A', date: yesterday,
  start: new Date(Date.now() - 20 * 3600000).toISOString(),
  week: 1, cycle: 1, deload: false, badDay: false, paused: false, dizzy: false, precheck: {},
  exercises: [{ exId: 'bench_press', reps: [6, 8], sets: [
    { weight: 185, reps: 8, done: true, rir: 2 },
    { weight: 185, reps: 7, done: true, rir: 2 },
    { weight: 185, reps: '', done: false, rir: null },
  ] }],
  ...overrides,
});

test('loggedSetCount counts only checked-off sets on an in-progress workout, all sets once saved', () => {
  assert.equal(loggedSetCount(activeOf()), 2);
  assert.equal(loggedSetCount({ exercises: [{ sets: [{ weight: 100, reps: 8 }] }] }), 1);
  assert.equal(loggedSetCount({ exercises: [{ sets: [] }] }), 0);
});

test('a stale in-progress workout with logged sets is saved as completed; an empty one is discarded', () => {
  const st = clone(baseState); st.sessions = []; st.active = activeOf(); st.timer = { left: 10 };
  finalizeStaleActive(st, new Date());
  assert.equal(st.active, null);
  assert.equal(st.sessions.length, 1);
  assert.equal(st.sessions[0].status, 'done');
  assert.equal(st.sessions[0].workoutName, 'Upper A');
  assert.equal(st.sessions[0].exercises[0].sets.length, 2, 'only checked-off sets are kept');
  assert.equal(st.sessions[0].date, yesterday);
  assert.ok(!isStaleActive(null));

  const empty = clone(baseState); empty.sessions = []; empty.active = activeOf({ exercises: [{ exId: 'bench_press', reps: [6, 8], sets: [{ weight: 185, reps: 8, done: false }] }] });
  finalizeStaleActive(empty, new Date());
  assert.equal(empty.active, null);
  assert.equal(empty.sessions.length, 0, 'empty leftover is discarded, not saved as a done workout');
});

test('a workout started less than 6 hours ago today is left alone', () => {
  const st = clone(baseState); st.sessions = [];
  st.active = activeOf({ date: today, start: new Date(Date.now() - 30 * 60000).toISOString() });
  finalizeStaleActive(st, new Date());
  assert.ok(st.active, 'still in progress');
  assert.equal(st.sessions.length, 0);
  assert.ok(STALE_ACTIVE_MS >= 6 * 3600e3);
});

test('sessions with logged sets but no done/ended status are repaired once', () => {
  const st = clone(baseState);
  st.sessions = [{ id: 's1', workoutId: 'U1', workoutName: 'Upper A', date: yesterday, start: yesterday + 'T18:00:00.000Z', status: 'active', exercises: [{ exId: 'bench_press', sets: [{ weight: 185, reps: 8 }] }] }];
  st.oneTime = { ...(st.oneTime || {}) }; delete st.oneTime.repairSessions230;
  repairSessions230(st);
  assert.equal(st.sessions[0].status, 'done');
  assert.ok(st.sessions[0].end);
  const again = st.sessions[0].end;
  repairSessions230(st); // flag-guarded
  assert.equal(st.sessions[0].end, again);
});

test('Today’s next workout follows Upper A → Lower A → Upper B → Lower B, not the weekday', () => {
  store.resetAll();
  const names = [];
  const wk = store.state.program.workouts;
  assert.deepEqual(wk.map(w => w.name), ['Upper A', 'Lower A', 'Upper B', 'Lower B']);
  assert.equal(L.nextInRotation(new Date(2026, 11, 8, 10)).name, 'Upper A');
  // He finished Upper A on Sunday. Next day is Monday (which the old weekday plan also called Upper A).
  store.state.sessions = [{ id: 's-u1', workoutId: 'U1', workoutName: 'Upper A', date: '2026-11-29', start: '2026-11-29T18:00:00.000Z', status: 'done', exercises: [{ exId: 'bench_press', sets: [{ weight: 185, reps: 8 }] }] }];
  assert.equal(L.nextInRotation(new Date(2026, 10, 30, 10)).name, 'Lower A', 'Monday after a Sunday Upper A is Lower A, not Upper A again');
  store.state.sessions.push({ id: 's-l1', workoutId: 'L1', workoutName: 'Lower A', date: '2026-12-01', start: '2026-12-01T18:00:00.000Z', status: 'done', exercises: [{ exId: 'box_squat', sets: [{ weight: 225, reps: 8 }] }] });
  assert.equal(L.nextInRotation(new Date(2026, 11, 2, 10)).name, 'Upper B');
  store.state.sessions.push({ id: 's-u2', workoutId: 'U2', workoutName: 'Upper B', date: '2026-12-03', start: '2026-12-03T18:00:00.000Z', status: 'done', exercises: [{ exId: 'incline_db_press', sets: [{ weight: 60, reps: 10 }] }] });
  assert.equal(L.nextInRotation(new Date(2026, 11, 8, 10)).name, 'Lower B');
  store.state.sessions.push({ id: 's-l2', workoutId: 'L2', workoutName: 'Lower B', date: '2026-12-04', start: '2026-12-04T18:00:00.000Z', status: 'done', exercises: [{ exId: 'trap_bar_deadlift', sets: [{ weight: 275, reps: 6 }] }] });
  assert.equal(L.nextInRotation(new Date(2026, 11, 8, 10)).name, 'Upper A', 'wraps the cycle');
  store.resetAll();
});

test('done sessions count toward streak and history, and materializeActive drops unchecked sets', () => {
  store.resetAll();
  const rec = materializeActive(activeOf({ date: today, start: new Date().toISOString() }), new Date());
  store.state.sessions = [rec];
  assert.equal(L.doneSessions().length, 1);
  assert.equal(L.streak().thisWeek, 1);
  assert.equal(L.historyFor('bench_press').length, 1);
  assert.equal(rec.exercises[0].sets.every(s => s.done === undefined), true);
  store.resetAll();
});

function fakeGistApi(gists) {
  const storeG = new Map(gists.map(g => [g.id, { ...g }]));
  return {
    async read(id) { const g = storeG.get(id); if (!g) throw new Error('gone'); return { text: g.content, updatedAt: g.updated_at, etag: '"e"' }; },
    async write(id, content) { const g = storeG.get(id) || { id, updated_at: '' }; g.content = content; g.updated_at = 'u-new'; storeG.set(id, g); return { etag: '"e2"', updatedAt: g.updated_at }; },
    _get: id => storeG.get(id),
  };
}
const recDoc = (records) => JSON.stringify({ app: 'rep-workout', v: 1, records, tombs: {} });

test('two Rep sync gists are combined (newest wins ties) and a phone with a token finds the existing one instead of creating a new file', async () => {
  const older = recDoc({ 'inj:shot-a': { t: 100, d: { id: 'shot-a', date: '2026-11-29', dose: '7.5 mg' } } });
  const newer = recDoc({ 'inj:shot-b': { t: 200, d: { id: 'shot-b', date: '2026-12-01', dose: '7.5 mg' } } });
  const api = fakeGistApi([
    { id: 'gist-old', updated_at: '2026-11-29T00:00:00Z', content: older },
    { id: 'gist-new', updated_at: '2026-12-01T00:00:00Z', content: newer },
  ]);
  const comb = await combineGists(api, [{ id: 'gist-old', updated_at: '2026-11-29T00:00:00Z' }, { id: 'gist-new', updated_at: '2026-12-01T00:00:00Z' }]);
  assert.ok(comb.doc.records['inj:shot-a'] && comb.doc.records['inj:shot-b'], 'both shots survive the merge');
  assert.equal(comb.ids.length, 2);

  // Client findAll: existing "Rep sync" gist is returned, create is never called
  let created = 0;
  const list = [{ id: 'existing', description: 'Rep sync', updated_at: 'u', files: { [SYNC_FILE]: { filename: SYNC_FILE, content: '{}' } } }];
  const gh = github('ghp_x', async (url, init = {}) => {
    if (/\/gists\?per_page/.test(url)) return { status: 200, ok: true, headers: { get: () => null }, json: async () => list };
    if (/\/gists$/.test(url) && (init.method || 'GET') === 'POST') { created++; return { status: 201, ok: true, headers: { get: () => null }, json: async () => ({ id: 'nope' }) }; }
    return { status: 200, ok: true, headers: { get: () => null }, json: async () => ({}) };
  });
  const found = await gh.find();
  const all = await gh.findAll();
  assert.equal(found.id, 'existing');
  assert.equal(all.length, 1);
  assert.equal(created, 0, 'does not create a second gist when one already exists');
});

test('v2.3.3 source pins: auto-finish, photo scan, diagnostics, rotation header', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../src/sync-client.js', import.meta.url), 'utf8');
  const scan = readFileSync(new URL('../src/scanner.js', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(app, /Today: \$\{nextW\.name\}/);
  assert.match(app, /finishSession\('done'\)/);
  assert.match(app, /Take a photo of the barcode/);
  assert.doesNotMatch(app, /Sync diagnostics/);
  assert.doesNotMatch(app, /id="syncPill"/);
  assert.match(scan, /export async function decodeBarcodeImage/);
  assert.match(client, /findAll/);
  assert.match(client, /combineGists/);
  assert.match(sw, /rep-v2\.18\.0/);
  assert.match(app, /APP_VERSION = '2\.18\.0'/);
  assert.ok(!/TODO|FIXME|lorem ipsum|placeholder text|test data only/i.test(app), 'no placeholder copy in the app');
});
