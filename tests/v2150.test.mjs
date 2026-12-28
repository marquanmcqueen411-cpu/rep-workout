// v2.15.0: four small plan notes — small-isolation progression cue, gradual aerobic ramp, bad-day dizziness safety, nutrition cues + weekly waist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../src/store.js';
import * as P from '../src/periodization.js';
import { PROGRAM, DEFAULT_SCHEDULE, DEFAULT_TARGETS } from '../src/program.js';
import { suggestNext } from '../src/progression.js';
import { exercise } from '../src/exercises.js';
import { flatten, unflatten, toDoc, merge, track, recsOf } from '../src/sync.js';
import { backupPayload } from '../src/backup.js';
import { isSmallIsolation, SMALL_ISO_CUE, AEROBIC_RAMP, AEROBIC_HOLD, aerobicTier, BAD_DAY_SAFETY, NUTRITION_CUES, waistEntries, parseWaist, waistSummary } from '../src/plan-cues.js';

const rd = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const app = rd('../src/app.js');

test('version is 2.19.0 everywhere (package, version.json, app, sw caches)', () => {
  assert.equal(JSON.parse(rd('../package.json')).version, '2.19.0');
  assert.equal(JSON.parse(rd('../version.json')).version, '2.19.0');
  assert.match(app, /APP_VERSION = '2\.19\.0'/);
  const sw = rd('../sw.js');
  assert.match(sw, /const VERSION = 'rep-v2\.19\.0'/);
  assert.match(sw, /\.\/src\/plan-cues\.js/, 'service worker caches the new module');
});

// ---- 1. small isolation
test('small isolation: upper isolation lifts by weight only', () => {
  for (const id of ['cable_lateral_raise', 'db_lateral_raise', 'cable_curl', 'db_curl', 'cable_triceps_pushdown', 'rope_pushdown', 'overhead_cable_extension', 'ez_bar_curl', 'face_pull']) assert.ok(isSmallIsolation(exercise(id)), id);
  for (const id of ['bench_press', 'leg_press', 'leg_extension', 'seated_leg_curl', 'split_squat', 'plank', 'band_curl', 'lat_pulldown']) assert.ok(!isSmallIsolation(exercise(id)), id);
  assert.ok(!isSmallIsolation(null));
  assert.match(SMALL_ISO_CUE, /smallest jump/); assert.match(SMALL_ISO_CUE, /add reps first/); assert.match(SMALL_ISO_CUE, /\+5 lb/);
});

test('small isolation: suggested weights unchanged (lateral raise 15 → 20 still), cue shown in UI + plan rules', () => {
  const H = (w, reps) => ({ date: '2026-12-20', sets: reps.map(r => ({ weight: w, reps: r })) });
  const r = suggestNext({ ex: 'cable_lateral_raise', sets: 3, reps: [12, 15] }, exercise('cable_lateral_raise'), [H(15, [15, 15, 15])]);
  assert.equal(r.weight, 20);
  assert.ok(app.includes('smallIsoCue(ex, sg)'));
  assert.ok(app.includes('iso-cue-sm'));
  assert.ok(app.includes('id="planIsoRule"'));
  assert.ok(app.includes('micro-jump) or add reps first (rep-first), instead of forcing +5 lb'));
});

// ---- 2. aerobic ramp
test('aerobic ramp tiers by plan week', () => {
  assert.deepEqual(AEROBIC_RAMP.map(t => t.label), ['Weeks 3–4', 'Weeks 5–6', 'Weeks 7–10', 'Weeks 11+']);
  assert.deepEqual(AEROBIC_RAMP.map(t => t.total), ['55–75 min/wk', '80–105 min/wk', '110–135 min/wk', '150 min/wk']);
  assert.equal(aerobicTier(1).upcoming, true);
  assert.equal(aerobicTier(2).tier.id, 'w3');
  for (const w of [3, 4]) assert.equal(aerobicTier(w).tier.id, 'w3');
  for (const w of [5, 6]) assert.equal(aerobicTier(w).tier.id, 'w5');
  for (const w of [7, 8, 9, 10]) assert.equal(aerobicTier(w).tier.id, 'w7');
  for (const w of [11, 20, 54]) assert.equal(aerobicTier(w).tier.id, 'w11');
  assert.equal(aerobicTier(3).upcoming, false);
  assert.match(AEROBIC_RAMP[0].mon, /35–45/); assert.match(AEROBIC_RAMP[0].thu, /20–30/);
  assert.match(AEROBIC_RAMP[3].extra, /~55 min/);
  assert.match(AEROBIC_HOLD, /Hold or reduce/); assert.match(AEROBIC_HOLD, /separate from lifting/);
});

test('aerobic ramp: plan week 3 on Wed Dec 23 2026; ramp only where the cardio week applies', () => {
  assert.equal(P.planPosition(new Date(2026, 11, 23, 12)).planWeek, 3);
  assert.equal(P.planPosition(new Date(2027, 0, 10, 12)).planWeek, 6, 'deload week Jan 10–16 is week 6');
  assert.ok(app.includes("if (!FEATURES.cardio || !pw || !pw.periodized || !pw.pos) return null;"));
  assert.ok(app.includes('aerobicRampCard(pw)'));
  assert.ok(app.includes("sch.type === 'steps') h += aerobicRampCard"));
  assert.ok(app.includes('id="weekRampNote"'));
  const tester = rd('../scripts/tester/edition.js');
  assert.doesNotMatch(tester, /cardio: true/);
});

test('program untouched: week layout, targets, Jan 10–16 deload calendar', () => {
  assert.deepEqual(DEFAULT_SCHEDULE.map(x => (x.type === 'lift' ? x.workout : x.type)), ['U1', 'cardio', 'rest', 'L1', 'cardio', 'U2', 'L2']);
  assert.equal(DEFAULT_TARGETS.kcal, 1800); assert.equal(DEFAULT_TARGETS.protein, 210);
  assert.equal(PROGRAM.workouts.length, 4);
  const w6 = P.planWaves()[0];
  assert.equal(w6.deloadFrom, '2027-01-10'); assert.equal(w6.deloadTo, '2027-01-16');
});

// ---- 3. bad-day safety
test('bad-day safety note: low energy/time only, dizzy = stop immediately, on all bad-day places + plan', () => {
  assert.match(BAD_DAY_SAFETY, /low energy or low time only/);
  assert.match(BAD_DAY_SAFETY, /dizzy = stop immediately/);
  assert.equal(app.split('badDaySafetyNote()}').length - 1, 3, 'preview, active workout, pre-lift check');
  assert.ok(app.includes('id="planBadDaySafety"'));
});

// ---- 4. nutrition cues + waist
test('nutrition cues: 180 g floor wording gated per edition/demo, fiber, calorie bump', () => {
  assert.equal(NUTRITION_CUES.proteinFloor, 180);
  const personal = rd('../src/edition.js'), tester = rd('../scripts/tester/edition.js');
  assert.ok(personal.includes("proteinFloorCue: '180 g low-appetite floor on tirzepatide'"));
  assert.ok(personal.includes("proteinFloorCue: '180 g low-appetite floor',"));
  assert.ok(tester.includes("proteinFloorCue: '180 g low-appetite floor'"));
  assert.doesNotMatch(tester, /tirzepatide|prescriber|medication/i);
  assert.ok(app.includes('COPY.proteinFloorCue'));
  assert.ok(app.includes('id="nutritionCues"'));
  assert.ok(rd('../src/plan-cues.js').includes('25–30 g/day') && app.includes('NUTRITION_CUES.fiber'));
  assert.ok(rd('../src/plan-cues.js').includes('2,000–2,200 kcal') && app.includes('NUTRITION_CUES.bump'));
  assert.ok(app.includes('more than 2 lb a week for 2 weeks'));
});

test('waist: parse, entries, summary', () => {
  assert.equal(parseWaist('41.46'), 41.5);
  assert.equal(parseWaist('41,5'), 41.5);
  assert.equal(parseWaist('5'), null); assert.equal(parseWaist('abc'), null); assert.equal(parseWaist(''), null);
  const daily = { '2026-12-23': { waist: 41.5 }, '2026-12-09': { waist: 42.5 }, '2026-12-16': { waist: 42 }, '2026-12-10': { steps: 5 }, '2026-12-11': { waist: 'x' } };
  const e = waistEntries(daily);
  assert.deepEqual(e.map(x => x.date), ['2026-12-09', '2026-12-16', '2026-12-23']);
  const s = waistSummary(e);
  assert.equal(s.latest.inches, 41.5); assert.equal(s.vsPrev, -0.5); assert.equal(s.vsBase, -1);
  assert.equal(waistSummary([]), null);
  assert.equal(waistSummary([e[0]]).vsPrev, null);
});

test('waist: stored on the daily record, survives backup and import', () => {
  store.resetAll();
  store.day('2026-12-23').waist = 41.5;
  store.save();
  const saved = JSON.parse(JSON.stringify(backupPayload(store.state).data));
  assert.equal(saved.daily['2026-12-23'].waist, 41.5);
  store.replaceState(saved);
  assert.equal(store.state.daily['2026-12-23'].waist, 41.5);
  assert.equal(store.state.daily['2026-12-23'].steps, 0, 'other day fields kept');
});

test('waist: per-record sync (one record per day field), merge keeps both phones, deletion tombstones, old records untouched', () => {
  const a = { sessions: [], bodyweight: [{ date: '2026-12-21', lb: 250 }], daily: { '2026-12-23': { steps: 7000, waist: 41.5 }, '2026-12-22': { protein: 200 } }, settings: {} };
  const flat = flatten(a);
  assert.equal(flat['d:2026-12-23:waist'].d, 41.5);
  const b = { sessions: [], bodyweight: [], daily: { '2026-12-16': { waist: 42 } }, settings: {} };
  const metaA = {}, metaB = {};
  track(metaA, a, 1000); track(metaB, b, 2000);
  const merged = merge(toDoc(flatten(a), metaA, a), toDoc(flatten(b), metaB, b), 3000);
  const st = unflatten(recsOf(merged), {});
  assert.equal(st.daily['2026-12-23'].waist, 41.5);
  assert.equal(st.daily['2026-12-16'].waist, 42);
  assert.equal(st.daily['2026-12-23'].steps, 7000);
  assert.equal(st.daily['2026-12-22'].protein, 200);
  assert.equal(st.bodyweight[0].lb, 250);
  const back = unflatten(flatten(st), {});
  assert.equal(back.daily['2026-12-16'].waist, 42);
  const a2 = JSON.parse(JSON.stringify(a)); delete a2.daily['2026-12-23'].waist;
  track(metaA, a2, 5000);
  const m2 = merge(toDoc(flatten(a2), metaA, a2), merged, 6000);
  assert.equal(unflatten(recsOf(m2), {}).daily['2026-12-23'].waist, undefined);
  assert.equal(unflatten(recsOf(m2), {}).daily['2026-12-16'].waist, 42);
});

test('waist UI sits in the Bodyweight card with add/delete actions', () => {
  assert.ok(app.includes('id="waistCheck"'));
  assert.ok(app.includes('addWaist: () =>'));
  assert.ok(app.includes('delWaist: el =>'));
  const bw = app.indexOf('<h3>Bodyweight</h3>');
  const waist = app.indexOf('waistBlock()}');
  const strength = app.indexOf('<h3>Strength</h3>');
  assert.ok(bw > 0 && waist > bw && waist < strength);
});
