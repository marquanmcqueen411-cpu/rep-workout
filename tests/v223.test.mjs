// v2.2.3 — one-time fix of the bad Nov 29 drink scan (Spylt ×3 protein, Clearly Canadian as 100 g), sync-safe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state as baseState, clone, fixDrinks20261129 } from '../src/store.js';
import { track, syncOnce, merge, toDoc, flatten } from '../src/sync.js';
import { syncedTotals, FIX_IDS_20261129 } from '../src/foods.js';

let clock = 5_000_000;
const realNow = Date.now;
test.before(() => { Date.now = () => clock; });
test.after(() => { Date.now = realNow; });
const tick = (ms = 1000) => { clock += ms; };

function fakeGist() {
  const g = { text: '', n: 1 };
  g.api = {
    async read(id, etag) { if (etag && etag === `"e${g.n}"`) return { unchanged: true, etag }; return { text: g.text, etag: `"e${g.n}"`, updatedAt: `u${g.n}` }; },
    async write(id, content) { g.text = content; g.n++; return { etag: `"e${g.n}"`, updatedAt: `u${g.n}` }; },
  };
  return g;
}
const D = '2026-11-29';
const badSpylt = () => ({ id: 'ios-spylt', ts: '2026-11-30T03:10:00.000Z', meal: 'dinner', name: 'Spylt · Cookies and cream', foodId: 'off-850045887124', source: 'off', barcode: '850045887124', servingLabel: '1 serving (326 ml)', servingGrams: 326, grams: 652, qty: 2, kcal: 586, protein: 130.4, fat: 0, carbs: 6.6 });
const badCC = () => ({ id: 'ios-cc', ts: '2026-11-30T03:11:00.000Z', meal: 'dinner', name: 'Orchard Peach Sparkling Water Beverage · Clearly Canadian', foodId: 'off-066479001153', source: 'off', barcode: '066479001153', servingLabel: '100 g', servingGrams: 100, grams: 100, qty: 1, kcal: 28, protein: 0, fat: 0, carbs: 7 });
const dayWith = foods => ({ protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: null, steps: 0, dizzy: null, dizzyNote: '', cls: false, supps: {},
  foodLog: foods, proteinLog: foods.filter(f => f.protein > 0).map(f => ({ id: f.id, ts: f.ts, g: f.protein, label: f.name, fromFood: true })) });

/** A phone on v2.2.2 with the synced bad entries (same ids on both phones). */
function phone(name, extra = []) {
  const st = clone(baseState); st.sessions = []; st.settings.cycleStart = '2026-11-23';
  st.daily = { [D]: dayWith([badSpylt(), badCC(), ...extra]), '2026-11-28': dayWith([{ id: 'x1', ts: null, meal: 'lunch', name: 'Chicken', qty: 1, grams: 200, servingGrams: 200, kcal: 330, protein: 62, fat: 7, carbs: 0, source: 'builtin' }]) };
  st.daily[D].kcal = 614; st.daily[D].protein = 130.4;
  st.recentFoods = [{ id: 'off-850045887124', foodId: 'off-850045887124', name: 'Spylt · Cookies and cream', source: 'off', barcode: '850045887124', servingLabel: '1 serving (326 ml)', servingGrams: 326, kcal: 293, protein: 65.2, fat: 0, carbs: 3.3 },
    { id: 'b-egg', foodId: 'b-egg', name: 'Egg', source: 'builtin', barcode: '', servingLabel: '1 large', servingGrams: 50, kcal: 72, protein: 6.3, fat: 4.8, carbs: 0.4 }];
  st.oneTime = { ...(st.oneTime || {}) }; delete st.oneTime.fixDrinks20261129;
  const dev = { name, st, meta: { gistId: 'g1' } };
  track(dev.meta, dev.st);
  return dev;
}
const open223 = dev => { fixDrinks20261129(dev.st); }; // Rep opened on v2.2.3 (runs inside load → migrate)
const sync = (dev, g) => syncOnce({ api: g.api, meta: dev.meta, getState: () => dev.st, apply: n => { dev.st = n; fixDrinks20261129(n); }, device: dev.name });

function assertFixed(dev, label) {
  const day = dev.st.daily[D];
  const ids = day.foodLog.map(e => e.id);
  assert.deepEqual(ids.slice().sort(), [FIX_IDS_20261129.cc, FIX_IDS_20261129.spylt], label + ': only the two corrected drinks, no duplicates');
  const s = day.foodLog.find(e => e.id === FIX_IDS_20261129.spylt), c = day.foodLog.find(e => e.id === FIX_IDS_20261129.cc);
  assert.deepEqual([s.qty, s.kcal, s.protein, s.carbs, s.fat, s.meal], [2, 180, 40, 2, 0, 'dinner'], label + ' Spylt');
  assert.deepEqual([c.qty, c.grams, c.kcal, c.protein, c.carbs, c.fat, c.meal], [1, 355, 90, 0, 24, 0, 'dinner'], label + ' Clearly Canadian');
  assert.equal(day.kcal, 270, label + ' day kcal'); assert.equal(day.protein, 40, label + ' day protein');
  assert.deepEqual(day.proteinLog.map(p => [p.id, p.g]), [[FIX_IDS_20261129.spylt, 40]], label + ' protein tracker');
  assert.equal(syncedTotals(day).protein, 40);
  assert.equal(dev.st.daily['2026-11-28'].foodLog[0].kcal, 330, label + ': other days untouched');
  const r = dev.st.recentFoods.find(f => f.barcode === '850045887124');
  assert.deepEqual([r.kcal, r.protein, r.servingGrams], [90, 20, 325], label + ' recent Spylt repointed');
  assert.equal(dev.st.recentFoods.find(f => f.id === 'b-egg').kcal, 72, label + ' other recents untouched');
}

test('case 1: one phone migrates, the other syncs (still on v2.2.2 data) — both converge', async () => {
  const g = fakeGist();
  const iphone = phone('iPhone'), android = phone('Android');
  tick(); open223(iphone); assert.ok(iphone.st.oneTime.fixDrinks20261129.added.length === 2);
  tick(); await sync(iphone, g);
  tick(); await sync(android, g); // Android pulls before ever running the fix
  assertFixed(iphone, 'iPhone'); assertFixed(android, 'Android');
  tick(); open223(android); assertFixed(android, 'Android after its own open'); // flag set by apply, nothing doubled
  tick(); await sync(android, g); tick(); await sync(iphone, g);
  assertFixed(iphone, 'iPhone again'); assertFixed(android, 'Android again');
});

test('case 2: both phones migrate before syncing — same ids, no duplicates', async () => {
  const g = fakeGist();
  const iphone = phone('iPhone'), android = phone('Android');
  tick(); open223(iphone); tick(); open223(android);
  tick(); await sync(android, g); tick(); await sync(iphone, g); tick(); await sync(android, g);
  assertFixed(iphone, 'iPhone'); assertFixed(android, 'Android');
});

test('case 3: already fixed by hand (quick add ~270 / 40, or corrected entry) — nothing added twice', () => {
  const quick = { id: 'q1', ts: null, meal: 'snacks', name: 'Quick add', foodId: '', source: 'quick', barcode: '', servingLabel: 'quick add', servingGrams: 0, grams: 0, qty: 1, kcal: 270, protein: 40, fat: 0, carbs: 26 };
  const a = phone('iPhone'); a.st.daily[D] = dayWith([quick]); open223(a);
  assert.deepEqual(a.st.daily[D].foodLog.map(e => e.id), ['q1']); assert.match(a.st.oneTime.fixDrinks20261129.skipped, /quick add/);
  const b = phone('iPhone'); const good = { ...badSpylt(), id: 'mine', kcal: 180, protein: 40, carbs: 2, servingGrams: 325, grams: 650 };
  b.st.daily[D] = dayWith([good, { ...badCC(), id: 'cc2', kcal: 90, grams: 355, servingGrams: 355, carbs: 24 }]); open223(b);
  assert.deepEqual(b.st.daily[D].foodLog.map(e => e.id), ['mine', 'cc2'], 'his own corrected entries stay, nothing added');
  const c = phone('iPhone'); c.st.daily[D] = dayWith([quick, badSpylt(), badCC()]); open223(c);
  assert.deepEqual(c.st.daily[D].foodLog.map(e => e.id), ['q1'], 'quick add kept; the still-bad entries go, no corrected ones added on top');
  assert.equal(c.st.daily[D].protein, 40);
  const d = phone('iPhone'); open223(d); const once = JSON.stringify(d.st.daily[D]);
  fixDrinks20261129(d.st); assert.equal(JSON.stringify(d.st.daily[D]), once, 'flag-guarded: runs once');
});

test('a stale phone that edits the bad entry later still cannot bring it back', async () => {
  const g = fakeGist();
  const iphone = phone('iPhone'), android = phone('Android');
  tick(); open223(iphone); tick(); await sync(iphone, g);
  // Android (not updated, old merge) touches the bad entry after the fix: newest stamp
  tick(5000); android.st.daily[D].foodLog[0].meal = 'snacks'; track(android.meta, android.st);
  const rdoc = JSON.parse(g.text); const ldoc = toDoc(flatten(android.st), android.meta, android.st);
  const m = merge(ldoc, { records: rdoc.records, tombs: rdoc.tombs }, clock);
  assert.ok(!m.records[`fl:${D}:ios-spylt`] && m.tombs[`fl:${D}:ios-spylt`], 'merge drops it and keeps a tombstone');
  assert.ok(!m.records[`pl:${D}:ios-spylt`], 'its 130 g protein line too');
  tick(); await sync(android, g); tick(); await sync(iphone, g);
  assertFixed(iphone, 'iPhone'); assertFixed(android, 'Android');
});

test('without a corrected entry anywhere, the merge leaves the old entries to normal sync', () => {
  const a = phone('A'); const doc = toDoc(flatten(a.st), a.meta, a.st);
  const m = merge(doc, { records: {}, tombs: {} }, clock);
  assert.ok(m.records[`fl:${D}:ios-spylt`]);
});

test('v2.2.3 version pins', () => {
  assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /rep-v2\.10\.0/);
  assert.match(readFileSync(new URL('../src/app.js', import.meta.url), 'utf8'), /APP_VERSION = '2\.10\.0'/);
});
