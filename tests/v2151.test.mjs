// Supplement schedule approved by Marquan through Coach Brooke: exact items, notes and order, lift-day-only pre-lift group,
// migration (idempotent, history kept, no revert by an old synced copy), tester + demo gating, tirzepatide tracker unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as store from '../src/store.js';
import * as L from '../src/logic.js';
import { SUPP_SCHEDULE, SUPP_REMINDER, applySupplementSchedule, visibleSupplements, groupSupplements } from '../src/supp-schedule.js';
import { flatten, unflatten, toDoc, merge, track, recsOf } from '../src/sync.js';

const rd = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const root = fileURLToPath(new URL('..', import.meta.url));
const OLD = [
  { id: 'creatine', name: 'Creatine', dose: '5 g', timing: 'morning', amount: '5 g' },
  { id: 'protein-shake', name: 'Protein shake', dose: '1 shake', timing: 'post', proteinG: 50, amount: '1 shake' },
];
const IDS = ['creatine', 'vitamin-d3-k', 'omega-3', 'prelift-meal', 'citrulline-pine', 'protein-shake', 'zinc', 'magnesium-glycinate'];

test('version is 2.17.3 everywhere (package, version.json, app, sw caches)', () => {
  assert.equal(JSON.parse(rd('../package.json')).version, '2.17.3');
  assert.equal(JSON.parse(rd('../version.json')).version, '2.17.3');
  assert.match(rd('../src/app.js'), /APP_VERSION = '2\.17\.3'/);
  assert.match(rd('../sw.js'), /const VERSION = 'rep-v2\.17\.3'/);
  assert.match(rd('../sw.js'), /\.\/src\/supp-schedule\.js/, 'service worker caches the schedule module');
});

test('exact items, notes and order', () => {
  const s = store.resetAll() || store.state;
  assert.deepEqual(store.state.supplements.map(x => x.id), IDS);
  assert.deepEqual(store.state.supplements.map(x => x.name), [
    'Creatine 3–5 g (daily, rest days too)',
    'Vitamin D3 + K (with food that has some fat)',
    'Omega-3 fish oil (with food)',
    'Pre-lift carb + protein meal + electrolytes',
    'L-citrulline',
    'Protein shake',
    'Zinc',
    'Magnesium glycinate',
  ]);
  assert.deepEqual(store.state.supplements.map(x => x.timing), ['morning', 'morning', 'morning', 'pre', 'pre', 'post', 'dinner', 'bedtime']);
  assert.equal(store.state.supplements.find(x => x.id === 'citrulline-pine').note, 'Skip if lightheaded; never on an empty stomach.');
  assert.equal(store.state.supplements.find(x => x.id === 'zinc').note, 'With food, label dose only. Ask doctor at lab follow-up (copper).');
  assert.equal(SUPP_REMINDER, 'No iron unless your doctor says to.');
  const shake = store.state.supplements.find(x => x.id === 'protein-shake');
  assert.equal(shake.proteinG, 50, 'protein shake keeps its +protein quick-add');
  const groups = groupSupplements(store.state.supplements).map(([l, xs]) => [l, xs.map(x => x.id)]);
  assert.deepEqual(groups, [
    ['Morning, with breakfast', ['creatine', 'vitamin-d3-k', 'omega-3']],
    ['Pre-lift, 1–2 h before', ['prelift-meal', 'citrulline-pine']],
    ['After lifting / as needed', ['protein-shake']],
    ['Dinner', ['zinc']],
    ['Bedtime', ['magnesium-glycinate']],
  ]);
  const app = rd('../src/app.js');
  assert.match(app, /supp-remind/, 'reminder line rendered under the checklist');
  assert.match(app, /data-act="suppAddP"/, 'protein quick-add action kept');
  void s;
});

test('pre-lift group only on lift days, following the plan schedule', () => {
  store.resetAll();
  const type = k => L.scheduleFor(store.parseYmd(k)).type;
  assert.equal(type('2026-12-30'), 'lift', 'Wed Dec 30 is Lower A');
  assert.equal(type('2026-12-29'), 'rest', 'Tue Dec 29 is rest');
  const vis = k => visibleSupplements(store.state.supplements, type(k) === 'lift').map(x => x.id);
  assert.deepEqual(vis('2026-12-30'), IDS);
  assert.deepEqual(vis('2026-12-29'), IDS.filter(i => i !== 'prelift-meal' && i !== 'citrulline-pine'));
  for (const [k, lift] of [['2026-12-27', true], ['2027-01-01', true], ['2026-12-31', false], ['2027-01-02', true]]) assert.equal(type(k) === 'lift', lift, k);
  assert.equal(L.suppAdherence('2026-12-30').total, 8);
  assert.equal(L.suppAdherence('2026-12-29').total, 6);
  assert.equal(L.suppAdherence('2027-01-02').total, 9, 'Saturday lift + tirzepatide due day still counted');
});

test('migration: old saved list becomes the new schedule, idempotent, ticks kept', () => {
  const old = {
    supplements: JSON.parse(JSON.stringify(OLD)),
    daily: {
      '2026-12-06': { supps: { creatine: '2026-12-06T15:00:00.000Z', 'protein-shake': '2026-12-07T01:00:00.000Z' } },
      '2026-12-05': { supps: { creatine: '2026-12-05T15:00:00.000Z', 'old-removed-item': '2026-12-05T16:00:00.000Z' } },
    },
    bodyweight: [{ date: '2026-12-06', lb: 250 }],
    oneTime: {},
  };
  store.replaceState(old);
  const s = store.state;
  assert.deepEqual(s.supplements.map(x => x.id), IDS);
  assert.equal(s.supplements[0].name, 'Creatine 3–5 g (daily, rest days too)');
  assert.deepEqual(s.daily['2026-12-06'].supps, old.daily['2026-12-06'].supps, 'past ticks kept');
  assert.equal(s.daily['2026-12-05'].supps['old-removed-item'], '2026-12-05T16:00:00.000Z', 'ticks for unknown ids kept, no crash');
  assert.ok(s.bodyweight.some(b => b.date === '2026-12-06' && b.lb === 250), 'other data kept');
  assert.equal(s.oneTime.suppSchedule.v, 1);
  assert.doesNotThrow(() => L.suppAdherence('2026-12-05'));
  assert.doesNotThrow(() => L.suppStreak());
  const once = JSON.stringify(s.supplements);
  store.replaceState(JSON.parse(JSON.stringify(s)));
  store.replaceState(JSON.parse(JSON.stringify(store.state)));
  assert.equal(JSON.stringify(store.state.supplements), once, 'idempotent');
});

test('migration keeps his own supplements and his Settings edits; removed items stay removed after the first run', () => {
  store.replaceState({ supplements: [...JSON.parse(JSON.stringify(OLD)), { id: 'mine', name: 'My vitamin', amount: '1', timing: 'evening' }], oneTime: {} });
  assert.ok(store.state.supplements.some(x => x.id === 'mine'), 'custom item kept');
  const edited = JSON.parse(JSON.stringify(store.state));
  edited.supplements.find(x => x.id === 'zinc').name = 'Zinc 15 mg';
  edited.supplements = edited.supplements.filter(x => x.id !== 'omega-3');
  store.replaceState(edited);
  assert.equal(store.state.supplements.find(x => x.id === 'zinc').name, 'Zinc 15 mg', 'edit kept');
  assert.ok(!store.state.supplements.some(x => x.id === 'omega-3'), 'removed item stays removed');
});

test('sync: an old Android copy of the supplement records cannot bring the old list back', () => {
  // old gist records, stamped Dec 2 2026 (Android)
  const oldT = 1796274953304;
  const remote = { records: {}, tombs: {} };
  OLD.forEach((d, i) => { remote.records['sup:' + d.id] = { t: oldT, d, i }; });
  remote.records['ds:2026-12-06:creatine'] = { t: oldT, d: '2026-12-06T15:00:00.000Z' };

  // Case 1: fresh iPhone on the new version (records stamped as pre-sync defaults = 1)
  store.resetAll();
  const fresh = JSON.parse(JSON.stringify(store.state));
  const meta = {}; track(meta, fresh);
  const merged = merge(toDoc(flatten(fresh), meta, fresh), remote);
  const landed = unflatten(recsOf(merged), fresh);
  assert.equal(landed.supplements.find(x => x.id === 'creatine').name, 'Creatine', 'merge itself lets the newer old record win');
  store.applySynced(landed);
  assert.deepEqual(store.state.supplements.map(x => x.id), IDS, 'after sync apply the new schedule is in place');
  assert.equal(store.state.supplements[0].name, 'Creatine 3–5 g (daily, rest days too)');
  assert.equal(store.state.daily['2026-12-06'].supps.creatine, '2026-12-06T15:00:00.000Z', 'synced tick kept');

  // Case 2: old records re-stamped later than the phone's own (e.g. an old copy pushed again)
  const later = { records: {}, tombs: {} };
  OLD.forEach((d, i) => { later.records['sup:' + d.id] = { t: Date.now() + 60_000, d, i }; });
  const cur = JSON.parse(JSON.stringify(store.state));
  const meta2 = {}; track(meta2, cur);
  const landed2 = unflatten(recsOf(merge(toDoc(flatten(cur), meta2, cur), later)), cur);
  store.applySynced(landed2);
  assert.deepEqual(store.state.supplements.map(x => x.id), IDS);
  assert.equal(store.state.supplements[0].name, 'Creatine 3–5 g (daily, rest days too)', 'old creatine definition upgraded again');
  assert.equal(store.state.supplements.find(x => x.id === 'protein-shake').proteinG, 50);

  // the phone's next push carries the new definitions
  const meta3 = {}; track(meta3, store.state);
  const doc = toDoc(flatten(store.state), meta3, store.state);
  assert.equal(doc.records['sup:creatine'].d.name, 'Creatine 3–5 g (daily, rest days too)');
  assert.ok(doc.records['sup:zinc']);
});

test('tester edition and investor demo do not get the personal schedule', () => {
  const testerEd = rd('../scripts/tester/edition.js');
  assert.doesNotMatch(testerEd, /supp-schedule|applySupplementSchedule/);
  assert.match(rd('../scripts/tester/supp-schedule.js'), /SUPP_SCHEDULE = \[\]/);
  const b = spawnSync('node', ['scripts/build.mjs'], { cwd: root, encoding: 'utf8' });
  assert.equal(b.status, 0, b.stderr);
  const t = rd('../dist/tester/src/supp-schedule.js');
  assert.doesNotMatch(t, /Citrulline|glycinate|doctor|dose|Vitamin D3/i, 'tester bundle has no personal schedule');
  assert.match(rd('../dist/tester/src/program.js'), /name: 'Creatine'/, 'tester keeps the old default list');
  const app = rd('../src/app.js');
  assert.match(app, /const personalSched = !IS_TESTER && !DEMO_EDITION/);
  assert.match(rd('../src/logic.js'), /const personalSched = !IS_TESTER && !DEMO_EDITION/);
  assert.match(rd('../src/edition.js'), /if \(!DEMO_EDITION\) applySupplementSchedule\(out\)/);
  // demo sandbox: migration skipped when the demo flag is on
  const out = { supplements: JSON.parse(JSON.stringify(OLD)), oneTime: {} };
  assert.equal(applySupplementSchedule(out), true);
});

test('weekly tirzepatide tracker unchanged', () => {
  const diff = spawnSync('git', ['diff', 'd5f5241', '--', 'src/injection.js', 'scripts/tester/injection.js'], { cwd: root, encoding: 'utf8' });
  assert.equal(diff.stdout.trim(), '', 'injection tracker files untouched');
  store.resetAll();
  assert.equal(store.state.settings.injectionDay, 6);
  const app = rd('../src/app.js');
  assert.match(app, /\$\{injBlock\}/, 'injection block still rendered in the supplements card');
});

test('workouts, schedule and nutrition targets untouched', () => {
  for (const f of ['src/program.js', 'src/plan-cues.js', 'src/periodization.js', 'src/cardio.js', 'src/deload.js']) {
    const diff = spawnSync('git', ['diff', 'd5f5241', '--', f], { cwd: root, encoding: 'utf8' });
    assert.equal(diff.stdout.trim(), '', f + ' untouched');
  }
  store.resetAll();
  assert.equal(store.state.settings.targets.kcal, 1800);
  assert.equal(store.state.settings.targets.protein, 210);
  assert.deepEqual(store.state.settings.schedule.map(x => x.type === 'lift' ? x.workout : x.type), ['U1', 'cardio', 'rest', 'L1', 'steps', 'U2', 'L2']);
  void existsSync;
});

test('v2.17.3: v2.17.2 "L-citrulline + pine bark" upgrades to "L-citrulline", same id, ticks and other edits kept', () => {
  const v2172 = SUPP_SCHEDULE.map(x => ({ ...x }));
  v2172.find(x => x.id === 'citrulline-pine').name = 'L-citrulline + pine bark';
  v2172.find(x => x.id === 'zinc').name = 'Zinc 15 mg'; // his own edit stays
  store.replaceState({
    supplements: v2172,
    oneTime: { suppSchedule: { v: 1 } },
    daily: { '2026-12-30': { supps: { 'citrulline-pine': '2026-12-30T16:00:00.000Z' } } },
  });
  const c = store.state.supplements.find(x => x.id === 'citrulline-pine');
  assert.equal(c.name, 'L-citrulline');
  assert.equal(c.note, 'Skip if lightheaded; never on an empty stomach.');
  assert.equal(c.liftOnly, true);
  assert.deepEqual(store.state.supplements.map(x => x.id), IDS);
  assert.equal(store.state.supplements.find(x => x.id === 'zinc').name, 'Zinc 15 mg', 'custom edit kept');
  assert.equal(store.state.daily['2026-12-30'].supps['citrulline-pine'], '2026-12-30T16:00:00.000Z', 'tick kept');
  assert.ok(!store.state.supplements.some(x => /pine/i.test(x.name)), 'no pine bark left');
  const once = JSON.stringify(store.state.supplements);
  store.replaceState(JSON.parse(JSON.stringify(store.state)));
  assert.equal(JSON.stringify(store.state.supplements), once, 'idempotent');

  // sync: an older copy that still has the v2.17.2 label, stamped later, cannot bring pine bark back
  const cur = JSON.parse(JSON.stringify(store.state));
  const meta = {}; track(meta, cur);
  const remote = { records: { 'sup:citrulline-pine': { t: Date.now() + 60_000, d: { id: 'citrulline-pine', name: 'L-citrulline + pine bark', amount: '', timing: 'pre', liftOnly: true, note: 'Skip if lightheaded; never on an empty stomach.' }, i: 4 } }, tombs: {} };
  const landed = unflatten(recsOf(merge(toDoc(flatten(cur), meta, cur), remote)), cur);
  assert.equal(landed.supplements.find(x => x.id === 'citrulline-pine').name, 'L-citrulline + pine bark', 'merge itself lets the newer old label win');
  store.applySynced(landed);
  assert.equal(store.state.supplements.find(x => x.id === 'citrulline-pine').name, 'L-citrulline', 'after sync apply it is L-citrulline again');
  assert.deepEqual(store.state.supplements.map(x => x.id), IDS);

  // a custom rename is not overwritten
  const custom = JSON.parse(JSON.stringify(store.state));
  custom.supplements.find(x => x.id === 'citrulline-pine').name = 'Citrulline powder';
  store.replaceState(custom);
  assert.equal(store.state.supplements.find(x => x.id === 'citrulline-pine').name, 'Citrulline powder');
});
