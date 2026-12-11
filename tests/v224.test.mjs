// v2.2.4 — shot (tirzepatide) logs sync both ways; nothing user-entered is left out of sync; busy no longer blocks pushes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state as baseState, clone, stableIds224 } from '../src/store.js';
import { track, syncOnce, flatten, unflatten, DEVICE_SETTINGS } from '../src/sync.js';

let clock = 9_000_000;
const realNow = Date.now;
test.before(() => { Date.now = () => clock; });
test.after(() => { Date.now = realNow; });
const tick = (ms = 1000) => { clock += ms; };
function fakeGist() {
  const g = { text: '', n: 1, writes: 0 };
  g.api = {
    async read(id, etag) { if (etag && etag === `"e${g.n}"`) return { unchanged: true, etag }; return { text: g.text, etag: `"e${g.n}"`, updatedAt: `u${g.n}` }; },
    async write(id, content) { g.text = content; g.n++; g.writes++; return { etag: `"e${g.n}"`, updatedAt: `u${g.n}` }; },
  };
  return g;
}
function phone(name, mutate) {
  const st = clone(baseState); st.sessions = []; st.daily = {}; st.injections = []; st.settings.cycleStart = '2026-11-23';
  mutate && mutate(st);
  const dev = { name, st, meta: { gistId: 'g1' } };
  track(dev.meta, dev.st);
  return dev;
}
const sync = (dev, g, o = {}) => syncOnce({ api: g.api, meta: dev.meta, getState: () => dev.st, apply: n => { dev.st = n; }, device: dev.name, ...o });
const shot = (id, date = '2026-11-29') => ({ id, ts: `${date}T04:24:00.000Z`, date, dose: '7.5 mg', site: 'Abdomen L' });

test('shot logged on iPhone shows up on Android; deleting it on Android removes it on iPhone', async () => {
  const g = fakeGist();
  const ios = phone('iPhone'), and = phone('Android');
  tick(); await sync(ios, g); tick(); await sync(and, g);
  tick(); ios.st.injections.push(shot('ios-shot-1')); track(ios.meta, ios.st);
  tick(); await sync(ios, g);
  tick(); const r = await sync(and, g);
  assert.ok(r.applied); assert.deepEqual(and.st.injections.map(i => i.id), ['ios-shot-1']);
  assert.equal(and.st.injections[0].dose, '7.5 mg');
  tick(); and.st.injections = []; track(and.meta, and.st);
  tick(); await sync(and, g); tick(); await sync(ios, g);
  assert.deepEqual(ios.st.injections, [], 'delete propagates as a tombstone');
  assert.ok(JSON.parse(g.text).tombs['inj:ios-shot-1']);
  tick(); await sync(and, g); assert.deepEqual(and.st.injections, [], 'and does not come back');
});

test('shot day / dose settings, supplements check-offs, weigh-ins, steps and protein all sync', async () => {
  const g = fakeGist();
  const ios = phone('iPhone'), and = phone('Android');
  tick(); await sync(ios, g); tick(); await sync(and, g);
  tick();
  ios.st.settings.injectionDay = 0; ios.st.settings.injectionDose = '7.5 mg';
  ios.st.bodyweight.push({ date: '2026-11-29', lb: 252.4 });
  ios.st.daily['2026-11-29'] = { protein: 40, kcal: 160, fat: 0, carbs: 0, waterOz: 64, sleep: 7.5, steps: 9100, dizzy: null, dizzyNote: '', cls: false, supps: { [ios.st.supplements[0].id]: '2026-11-29T16:00:00.000Z' }, foodLog: [], proteinLog: [{ id: 'p1', ts: null, g: 40, label: 'Shake' }] };
  ios.st.supplements.push({ id: 'sup-new', name: 'Fish oil', dose: '2 caps', timing: 'morning' });
  track(ios.meta, ios.st); tick(); await sync(ios, g); tick(); await sync(and, g);
  const d = and.st.daily['2026-11-29'];
  assert.equal(and.st.settings.injectionDay, 0); assert.equal(and.st.settings.injectionDose, '7.5 mg');
  assert.ok(and.st.bodyweight.some(b => b.date === '2026-11-29' && b.lb === 252.4));
  assert.equal(d.steps, 9100); assert.equal(d.waterOz, 64); assert.equal(d.sleep, 7.5); assert.equal(d.protein, 40);
  assert.ok(d.supps[ios.st.supplements[0].id]); assert.ok(and.st.supplements.some(s => s.id === 'sup-new'));
});

test('audit: every user-data key in the saved state is in the sync payload (only device-only keys left out)', () => {
  const st = clone(baseState);
  st.injections = [shot('a')]; st.dizzyEvents = [{ id: 'dz1', ts: 'x' }]; st.myFoods = [{ id: 'm1', barcode: '1' }]; st.savedMeals = [{ id: 'sm' }]; st.favorites = [{ id: 'f' }]; st.recentFoods = [{ id: 'r' }];
  st.exNotes = { bench: 'seat 4' }; st.daily = { '2026-11-29': { steps: 5, supps: { s: 'x' }, foodLog: [], proteinLog: [] } };
  const recs = flatten(st);
  const covered = new Set(Object.keys(recs).map(k => k.split(':')[0]));
  const DEVICE_ONLY = new Set(['active', 'timer', 'oneTime', 'planMigrations', 'planMigration', 'version', 'createdAt']);
  const prefix = { sessions: 's', bodyweight: 'bw', dizzyEvents: 'dz', injections: 'inj', supplements: 'sup', quickFoods: 'qf', favorites: 'fav', recentFoods: 'rec', savedMeals: 'meal', myFoods: 'my', daily: 'd', settings: 'set', program: 'prog', exNotes: 'ex' };
  for (const k of Object.keys(st)) {
    if (DEVICE_ONLY.has(k)) continue;
    const p = prefix[k] || 'top';
    if (Array.isArray(st[k]) && !st[k].length) continue;
    assert.ok(covered.has(p), `${k} syncs`);
  }
  for (const k of Object.keys(st.settings)) if (!DEVICE_SETTINGS.has(k)) assert.ok(recs[`set:${k}`], `setting ${k} syncs`);
  assert.deepEqual([...DEVICE_SETTINGS].sort(), ['lastBackupAt', 'theme']);
  const back = unflatten(recs, st);
  assert.deepEqual(back.injections, st.injections); assert.deepEqual(back.exNotes, st.exNotes); assert.deepEqual(back.myFoods, st.myFoods);
});

test('old shot logs without an id get the same stable id on both phones — synced once, no duplicates', async () => {
  const old = [{ ts: '2026-11-22T17:00:00.000Z', date: '2026-11-22', dose: '5 mg', site: '' }, { ts: '2026-11-15T17:00:00.000Z', date: '2026-11-15', dose: '5 mg', site: '' }];
  const mk = name => { const d = phone(name, st => { st.injections = clone(old); st.dizzyEvents = [{ ts: '2026-11-20T18:00:00Z', sessionId: 's1', note: 'x' }]; delete st.oneTime.stableIds224; }); return d; };
  const g = fakeGist(); const ios = mk('iPhone'), and = mk('Android');
  tick(); await sync(ios, g); tick(); await sync(and, g); // both on v2.2.3
  tick(); stableIds224(ios.st); tick(); await sync(ios, g); // iPhone updates first
  tick(); await sync(and, g); // Android (old code) pulls
  for (const d of [ios, and]) {
    assert.equal(d.st.injections.length, 2, d.name); assert.ok(d.st.injections.every(i => /^inj-2026-11-(22|15)-/.test(i.id)), d.name);
    assert.equal(d.st.dizzyEvents.length, 1, d.name);
  }
  tick(); and.st.oneTime = {}; stableIds224(and.st); assert.equal(and.st.oneTime.stableIds224.injections, 0, 'already has ids: nothing changed');
  tick(); await sync(and, g); tick(); await sync(ios, g);
  assert.equal(ios.st.injections.length, 2); assert.equal(and.st.injections.length, 2);
  const a = phone('x', st => { st.injections = clone(old); delete st.oneTime.stableIds224; }), b = phone('y', st => { st.injections = clone(old); delete st.oneTime.stableIds224; });
  stableIds224(a.st); stableIds224(b.st);
  assert.deepEqual(a.st.injections.map(i => i.id), b.st.injections.map(i => i.id), 'same ids on both phones');
});

test('push-only (a sheet is open): this phone\'s shot reaches the gist without swapping the data under the sheet', async () => {
  const g = fakeGist();
  const ios = phone('iPhone'), and = phone('Android');
  tick(); await sync(ios, g); tick(); await sync(and, g);
  tick(); and.st.bodyweight.push({ date: '2026-11-29', lb: 253 }); track(and.meta, and.st); tick(); await sync(and, g);
  tick(); ios.st.injections.push(shot('ios-shot-2')); track(ios.meta, ios.st);
  const before = ios.st;
  tick(); const r = await sync(ios, g, { pushOnly: true });
  assert.ok(r.pushed && r.pending && ios.st === before, 'pushed, local data untouched, remote changes pending');
  tick(); await sync(and, g); assert.ok(and.st.injections.some(i => i.id === 'ios-shot-2'), 'Android has the shot');
  assert.ok(and.st.bodyweight.some(b => b.date === '2026-11-29' && b.lb === 253), 'Android keeps its own weigh-in');
  tick(); await sync(ios, g); assert.ok(ios.st.bodyweight.some(b => b.date === '2026-11-29' && b.lb === 253), 'iPhone gets it on the next normal sync');
  assert.ok(ios.st.injections.some(i => i.id === 'ios-shot-2'));
});

test('an in-progress workout no longer blocks sync; open phone pulls every minute; version pins', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../src/sync-client.js', import.meta.url), 'utf8');
  const busy = app.match(/initSync\(\{ busy: ([^,]+(?:,[^,]*)?) onStatus/)[1];
  assert.ok(!/state\.active/.test(busy), 'busy hook ignores state.active');
  assert.match(client, /POLL_MS = 60000/); assert.match(client, /pageshow/); assert.match(client, /PUSH_DELAY = 2000/);
  assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /rep-v2\.12\.0/);
  assert.match(app, /APP_VERSION = '2\.12\.0'/);
});
