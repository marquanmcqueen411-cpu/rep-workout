// Garmin file import: parsers (FIT/CSV/JSON/GPX/TCX/ZIP), dedupe, conflict-safe merge, and sync through the gist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { state as baseState, clone } from '../src/store.js';
import { track, syncOnce, flatten } from '../src/sync.js';
import {
  parseFit, fitToResult, parseGarminFile, parseGarminFiles, parseActivitiesCsv, parseWeightCsv, parseSummarizedActivities, parseUds, parseSleepData, parseJsonDoc,
  parseGpx, parseTcx, kindOf, dedupeActivities, planImport, applyImport, filterSince, zipEntries, localStamp, wallStamp, activityLine,
} from '../src/garmin.js';

const FX = new URL('./fixtures/garmin/', import.meta.url);
const bytes = n => new Uint8Array(readFileSync(new URL(n, FX)));
const text = n => readFileSync(new URL(n, FX), 'utf8');
const file = (n, name = n) => new File([readFileSync(new URL(n, FX))], name);
const blankState = () => { const s = clone(baseState); s.activities = []; s.garminDays = []; s.daily = {}; s.bodyweight = []; s.sessions = []; return s; };

test('FIT: real Garmin fenix 5 walk decodes to the same values python-fitparse reads', () => {
  const fit = parseFit(bytes('walk-fenix5.fit'));
  assert.equal(fit.type, 'activity'); assert.equal(fit.truncated, false); assert.equal(fit.sessions.length, 1);
  const r = fitToResult(fit, 'walk');
  assert.equal(r.activities.length, 1);
  const a = r.activities[0];
  // session start 2017-06-11 14:32:51 UTC; the file's local_timestamp says UTC-7 → 07:32:51 on the wall clock
  assert.equal(a.start, '2017-06-11T07:32:51'); assert.equal(a.date, '2017-06-11');
  assert.equal(a.kind, 'walk'); assert.equal(a.avgHr, 75); assert.equal(a.maxHr, 82); assert.equal(a.kcal, 4);
  assert.equal(a.mins, 0.8); assert.equal(a.mi, 0.04); assert.equal(a.id, 'g20170611T073251');
});
test('FIT: weight-scale file → lb with body fat; garbage and truncated files do not throw past the parser', () => {
  const r = fitToResult(parseFit(bytes('weight-scale.fit')));
  assert.equal(r.weights.length, 2); assert.equal(r.weights[0].lb, 167.1); assert.equal(r.weights[0].bf, 22.3);
  assert.throws(() => parseFit(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])), /Not a FIT/);
  const cut = bytes('walk-fenix5.fit').slice(0, 900); const t = parseFit(cut); assert.equal(t.truncated, true);
});

test('kindOf maps Garmin activity names', () => {
  for (const [raw, k] of [['Strength Training', 'strength'], ['strength_training', 'strength'], ['Walking', 'walk'], ['running', 'run'], ['Treadmill Running', 'run'], ['Cycling', 'ride'], ['Indoor Cycling', 'ride'], ['Pool Swim', 'swim'], ['Hiking', 'hike'], ['Cardio', 'other'], ['Yoga', 'other'], ['HIIT', 'other']]) assert.equal(kindOf(raw), k, raw);
});

test('Activities.csv: real header, quoted comma numbers, "--" blanks, durations', () => {
  const r = parseActivitiesCsv(text('Activities.csv'), 'Activities.csv');
  assert.equal(r.activities.length, 4);
  const [s, w, run, ride] = r.activities;
  assert.equal(s.start, '2026-12-02T06:30:12'); assert.equal(s.kind, 'strength'); assert.equal(s.mins, 62.2); assert.equal(s.avgHr, 118); assert.equal(s.kcal, 412); assert.equal(s.title, 'Upper A');
  assert.equal(w.kind, 'walk'); assert.equal(w.mins, 52.7);
  assert.equal(run.kcal, 1234); assert.equal(run.maxHr, 171);
  assert.equal(ride.kind, 'ride'); assert.equal(ride.mins, undefined); assert.equal(ride.avgHr, undefined); assert.equal(ride.title, undefined);
  assert.ok(r.activities.every(a => a.mi === undefined), 'distance unit is unknown in the CSV, so it is never guessed');
  assert.ok(parseActivitiesCsv('a,b\n1,2').error);
});

test('weight CSV: date-on-its-own-line layout, earliest reading per day, kg and lb, body fat', () => {
  const r = parseWeightCsv(text('weight-garmin.csv'), 'weight');
  assert.deepEqual(r.weights.map(w => [w.date, w.lb, w.bf]), [['2026-12-04', 242.6, undefined], ['2026-12-03', 243, 31.5], ['2026-11-30', 242.9, undefined]]); // 110.2 kg = 242.9 lb
  const tidy = parseWeightCsv('Date,Time,Weight,BMI\n2026-12-01,7:00 AM,"80.0 kg",24\n2026-12-01,6:00 AM,"79.5 kg",24\n');
  assert.equal(tidy.weights.length, 1); assert.equal(tidy.weights[0].lb, +(79.5 * 2.2046226218).toFixed(1));
  assert.ok(parseWeightCsv('Date,Steps\n1,2').error);
});

test('account-export JSON: summarizedActivities (local time, ms durations), UDSFile steps/RHR, sleepData stage hours', () => {
  const a = parseSummarizedActivities(JSON.parse(text('summarizedActivities.json'))).activities;
  assert.equal(a.length, 3, 'row with no timestamps is skipped');
  assert.equal(a[0].start, '2026-12-02T06:30:12'); assert.equal(a[0].mins, 62.2); assert.equal(a[0].kind, 'strength'); assert.equal(a[0].title, 'Upper A');
  assert.equal(a[1].kind, 'walk'); assert.equal(a[2].kind, 'ride'); assert.equal(a[2].start, '2026-12-04T12:00:00');
  const u = parseUds(JSON.parse(text('UDSFile_20261201_20261204_1234.json'))).days;
  assert.deepEqual(u, { '2026-12-01': { steps: 8412, rhr: 58 }, '2026-12-02': { steps: 7233, rhr: 57 }, '2026-12-03': { steps: 10990 } });
  const sl = parseSleepData(JSON.parse(text('2026-12-01_2026-12-04_1234_sleepData.json'))).days;
  assert.deepEqual(sl, { '2026-12-01': { sleepH: 7.2, sleepScore: 81, deepS: 4200, lightS: 16200, remS: 5400, awakeS: 600 }, '2026-12-02': { sleepH: 5.8, deepS: 3000, lightS: 14400, remS: 3600, awakeS: 900 } }, 'awake time excluded from hours; unconfirmed night skipped');
  // v2.12.0: stage totals are kept, but awake never counts toward sleep hours
  assert.equal(sl['2026-12-01'].sleepH, Math.round((4200 + 16200 + 5400) / 360) / 10, 'hours = deep + light + REM only');
  assert.notEqual(sl['2026-12-01'].sleepH, Math.round((4200 + 16200 + 5400 + 600) / 360) / 10);
  assert.equal(parseJsonDoc([{ nope: 1 }], 'x.json').kind, 'unknown');
});

test('GPX and TCX: start, duration, distance, heart rate', () => {
  const gpx = `<?xml version="1.0"?><gpx xmlns:gpxtpx="x"><trk><name>Lunch walk</name><type>walking</type><trkseg>
    <trkpt lat="37.0000" lon="-122.0000"><time>2026-12-04T20:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>100</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
    <trkpt lat="37.0090" lon="-122.0000"><time>2026-12-04T20:10:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>120</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>
    </trkseg></trk></gpx>`;
  const g = parseGpx(gpx, 'w.gpx').activities[0];
  assert.equal(g.kind, 'walk'); assert.equal(g.title, 'Lunch walk'); assert.equal(g.mins, 10); assert.equal(g.avgHr, 110); assert.equal(g.maxHr, 120);
  assert.equal(g.start, localStamp(Date.parse('2026-12-04T20:00:00Z'))); assert.equal(g.start, '2026-12-04T12:00:00');
  assert.ok(g.mi > 0.6 && g.mi < 0.65, `mi ${g.mi}`);
  const tcx = `<TrainingCenterDatabase><Activities><Activity Sport="Running"><Id>2026-12-04T15:00:00Z</Id>
    <Lap StartTime="2026-12-04T15:00:00Z"><TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>1609.344</DistanceMeters><Calories>100</Calories><AverageHeartRateBpm><Value>140</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>160</Value></MaximumHeartRateBpm></Lap>
    <Lap StartTime="2026-12-04T15:10:00Z"><TotalTimeSeconds>600</TotalTimeSeconds><DistanceMeters>1609.344</DistanceMeters><Calories>110</Calories><AverageHeartRateBpm><Value>150</Value></AverageHeartRateBpm><MaximumHeartRateBpm><Value>170</Value></MaximumHeartRateBpm></Lap>
    </Activity></Activities></TrainingCenterDatabase>`;
  const t = parseTcx(tcx, 'r.tcx').activities[0];
  assert.equal(t.kind, 'run'); assert.equal(t.mins, 20); assert.equal(t.mi, 2); assert.equal(t.kcal, 210); assert.equal(t.avgHr, 145); assert.equal(t.maxHr, 170); assert.equal(t.start, '2026-12-04T07:00:00');
});

test('ZIP: Garmin account export (deflate, folders, nested zip) and a ZIP64 activity archive', async () => {
  const r = await parseGarminFile(file('account-export.zip'));
  assert.equal(r.error, undefined);
  assert.equal(r.activities.length, 3); assert.equal(Object.keys(r.days).length, 3);
  assert.equal(r.days['2026-12-01'].steps, 8412); assert.equal(r.days['2026-12-01'].sleepH, 7.2); assert.equal(r.days['2026-12-02'].rhr, 57);
  assert.ok(r.notes.some(n => /zip file.*skipped/.test(n)), 'nested raw-file zips are reported, not silently ignored');
  const e = await zipEntries(file('zip64-activity.zip')); assert.deepEqual(e.map(x => x.name), ['2026-12-03_walk.fit', 'weight.fit']);
  const z = await parseGarminFile(file('zip64-activity.zip'));
  assert.equal(z.activities.length, 1); assert.equal(z.weights.length, 2); assert.equal(z.activities[0].start, '2017-06-11T07:32:51');
  const bad = await parseGarminFile(new File([new Uint8Array(40)], 'x.zip')); assert.match(bad.error, /ZIP/);
});

test('router: wrong files give a plain reason instead of silently importing nothing', async () => {
  const steps = await parseGarminFile(new File(['Date,Steps\nWed,8000\n'], 'Steps.csv'));
  assert.match(steps.error, /Wed|no year/i);
  assert.match((await parseGarminFile(new File(['{"a":1}'], 'x.json'))).error, /isn.t one Forge knows/);
  assert.match((await parseGarminFile(new File(['x'], 'x.pdf'))).error, /unsupported/);
  assert.ok((await parseGarminFile(new File(['not json'], 'x.json'))).error);
  const mon = await parseGarminFile(file('walk-fenix5.fit', 'a.fit')); assert.equal(mon.activities.length, 1);
});

test('dedupe: the same workout in Activities.csv, the account export and a FIT file becomes one record, richest data wins', async () => {
  const csv = parseActivitiesCsv(text('Activities.csv')).activities;
  const exp = parseSummarizedActivities(JSON.parse(text('summarizedActivities.json'))).activities;
  const fit = { id: 'x', date: '2026-12-02', start: '2026-12-02T06:30:40', kind: 'strength', from: 'fit', mins: 62.5, avgHr: 119, src: 'garmin' }; // 28 s later: same session
  const out = dedupeActivities([...csv, ...exp, fit]);
  assert.equal(out.length, 4, 'strength, walk, run, ride');
  const s = out.find(a => a.date === '2026-12-02');
  assert.equal(s.id, 'g20261202T063012', 'identity = first-seen start, stable across later files'); assert.equal(s.kcal, 412, 'filled from the CSV'); assert.equal(s.avgHr, 119, 'FIT beats CSV'); assert.equal(s.title, 'Upper A');
  assert.equal(dedupeActivities([{ ...csv[0] }, { ...csv[0], start: '2026-12-02T08:30:12', id: 'other' }]).length, 2, 'two hours apart is two workouts');
});

test('plan/apply: new data lands; your typed values are never overwritten without a choice; re-import is a no-op', async () => {
  const st = blankState();
  st.daily['2026-12-01'] = { protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: 6, steps: 8000, dizzy: null, dizzyNote: '', cls: false }; // typed by hand
  st.bodyweight = [{ date: '2026-12-03', lb: 250.0 }, { date: '2026-12-04', lb: 242.6 }]; // Dec 3 typed, Dec 4 equal to Garmin
  const parsed = await parseGarminFiles([file('account-export.zip'), file('Activities.csv'), file('weight-garmin.csv')]);
  const plan = planImport(st, parsed);
  assert.equal(plan.counts.activities, 4); assert.equal(plan.counts.steps, 2); assert.equal(plan.counts.sleep, 1); assert.equal(plan.counts.weights, 1); // Nov 30 new
  const keys = plan.conflicts.map(c => c.key).sort();
  assert.deepEqual(keys, ['sleep|2026-12-01', 'steps|2026-12-01', 'weight|2026-12-03']);
  const c = plan.conflicts.find(x => x.key === 'steps|2026-12-01'); assert.equal(c.mine, '8,000'); assert.equal(c.garmin, '8,412');

  const done = applyImport(st, plan, ['steps|2026-12-01']);   // choose Garmin for steps only
  assert.equal(st.daily['2026-12-01'].steps, 8412, 'chosen');
  assert.equal(st.daily['2026-12-01'].sleep, 6, 'not chosen → still yours');
  assert.equal(st.bodyweight.find(b => b.date === '2026-12-03').lb, 250, 'weight kept');
  assert.equal(st.bodyweight.find(b => b.date === '2026-11-30').source, 'garmin');
  assert.equal(st.daily['2026-12-02'].steps, 7233); assert.equal(st.daily['2026-12-02'].sleep, 5.8);
  assert.equal(st.daily['2026-12-03'].steps, 10990);
  assert.equal(done.keptMine, 2); assert.equal(st.activities.length, 4); assert.equal(st.garminDays.length, 3);
  assert.equal(st.garminDays.find(d => d.date === '2026-12-01').sleepH, 7.2, 'Garmin’s own value is remembered next to yours');

  const again = planImport(st, parsed);
  assert.equal(again.counts.activities, 0); assert.equal(again.counts.steps, 0);
  assert.equal(again.counts.conflicts, 2, 'the two values you kept are still shown, never silently flipped');
  assert.equal(planImport(st, parsed).activities.same, 4);
});

test('plan/apply: a later Garmin value silently replaces an earlier Garmin value, but not one you edited after', async () => {
  const st = blankState();
  const p1 = { activities: [], weights: [], days: { '2026-12-05': { steps: 3000 } } };
  applyImport(st, planImport(st, p1));
  assert.equal(st.daily['2026-12-05'].steps, 3000);
  const p2 = { activities: [], weights: [], days: { '2026-12-05': { steps: 9000 } } };
  const pl = planImport(st, p2); assert.equal(pl.conflicts.length, 0); assert.equal(pl.days[0].steps.status, 'update');
  applyImport(st, pl); assert.equal(st.daily['2026-12-05'].steps, 9000);
  st.daily['2026-12-05'].steps = 9500; // you correct it by hand
  const p3 = { activities: [], weights: [], days: { '2026-12-05': { steps: 10000 } } };
  const p3plan = planImport(st, p3); assert.equal(p3plan.conflicts.length, 1);
  applyImport(st, p3plan); assert.equal(st.daily['2026-12-05'].steps, 9500);
});

test('filterSince trims by date; zero-valued manual entries count as empty; tester/personal share the same module', () => {
  const parsed = { activities: [{ id: 'a', date: '2026-01-01', start: '2026-01-01T10:00:00' }, { id: 'b', date: '2026-12-01', start: '2026-12-01T10:00:00' }], weights: [{ date: '2026-01-01', lb: 200 }], days: { '2026-01-01': { steps: 1 }, '2026-12-02': { steps: 2 } } };
  const f = filterSince(parsed, '2026-06-01'); assert.equal(f.activities.length, 1); assert.equal(f.weights.length, 0); assert.deepEqual(Object.keys(f.days), ['2026-12-02']);
  const st = blankState(); st.daily['2026-12-02'] = { steps: 0, sleep: null };
  assert.equal(planImport(st, f).days[0].steps.status, 'new');
  assert.equal(activityLine({ kind: 'walk', mins: 52.7, avgHr: 102, kcal: 311 }), 'Walk · 53 min · avg 102 bpm · 311 kcal');
});

// ---- sync
let clock = 40_000_000; const realNow = Date.now;
test.before(() => { Date.now = () => clock; }); test.after(() => { Date.now = realNow; });
const tick = (ms = 1000) => { clock += ms; };
function fakeGist() {
  const g = { text: '', n: 1 };
  g.api = {
    async read(id, etag) { if (etag && etag === `"e${g.n}"`) return { unchanged: true, etag }; return { text: g.text, etag: `"e${g.n}"`, updatedAt: `u${g.n}` }; },
    async write(id, content) { g.text = content; g.n++; return { etag: `"e${g.n}"`, updatedAt: `u${g.n}` }; },
  };
  return g;
}
const phone = name => { const st = blankState(); st.settings.cycleStart = '2026-11-23'; const dev = { name, st, meta: { gistId: 'g1' } }; track(dev.meta, dev.st); return dev; };
const sync = (dev, g) => syncOnce({ api: g.api, meta: dev.meta, getState: () => dev.st, apply: n => { dev.st = n; }, device: dev.name });

test('sync: imported workouts, Garmin days, steps, sleep and weigh-ins reach the other phone; removing them propagates', async () => {
  const g = fakeGist(); const a = phone('iPhone'), b = phone('Android');
  tick(); await sync(a, g); tick(); await sync(b, g);
  const parsed = await parseGarminFiles([file('account-export.zip'), file('weight-garmin.csv')]);
  tick(); applyImport(a.st, planImport(a.st, parsed)); track(a.meta, a.st);
  tick(); await sync(a, g); tick(); const r = await sync(b, g);
  assert.ok(r.applied);
  assert.equal(b.st.activities.length, 3); assert.equal(b.st.garminDays.length, 3);
  assert.equal(b.st.daily['2026-12-01'].steps, 8412); assert.equal(b.st.daily['2026-12-01'].sleep, 7.2);
  assert.equal(b.st.bodyweight.filter(x => x.source === 'garmin').length, 3);
  assert.ok(Object.keys(flatten(b.st)).some(k => k.startsWith('act:')) && Object.keys(flatten(b.st)).some(k => k.startsWith('gd:')));
  // last-write-wins per record: Android edits steps by hand later; iPhone re-imports older data; Android's edit survives
  tick(); b.st.daily['2026-12-01'].steps = 8600; track(b.meta, b.st); tick(); await sync(b, g);
  tick(); await sync(a, g);
  assert.equal(a.st.daily['2026-12-01'].steps, 8600);
  const pl = planImport(a.st, parsed); assert.ok(pl.conflicts.some(c => c.key === 'steps|2026-12-01'), 'the hand-edited value is shown as a conflict, not overwritten');
  // remove imported activities on Android → tombstones → gone on iPhone
  tick(); b.st.activities = []; b.st.garminDays = []; track(b.meta, b.st); tick(); await sync(b, g); tick(); await sync(a, g);
  assert.equal(a.st.activities.length, 0); assert.equal(a.st.garminDays.length, 0);
  assert.equal(a.st.daily['2026-12-01'].steps, 8600, 'values you accepted stay');
});

test('both editions: new module and UI contain nothing the tester bundle bans', () => {
  const banned = /\b(tirzepatide|trizepitde|trizep|medication|shots?|dose)\b|\b(Marquan|Brooke|Fernholt)\b|prescriber/i;
  for (const f of ['../src/garmin.js', '../src/garmin-ui.js']) assert.ok(!banned.test(readFileSync(new URL(f, import.meta.url), 'utf8')), f);
});
