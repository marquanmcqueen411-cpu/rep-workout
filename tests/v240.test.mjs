// v2.7.0: Coach Brooke's FINAL locked plan (Dec 4 2026) + adaptive mode. One test per rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../src/store.js';
import { PROGRAM, PLAN_DETAILS, PLAN_RULES, DEFAULT_SCHEDULE, DEFAULT_TARGETS, planOf } from '../src/program.js';
import { exercise, alternatives, homeAlternatives, cuesFor } from '../src/exercises.js';
import { suggestNext, targetRir, jumpFor, warmups } from '../src/progression.js';
import { readiness, layoffReturn, rampBack, rxRamp, dayAdjust, liftGuard, dizzyPromptDue, adaptiveOn, withEffort, fixedPlan, EFFORT } from '../src/adaptive.js';
import { deloadTriggers, firstLiftDrops } from '../src/deload.js';
import { rxChangeDate } from '../src/injection.js';
import * as L from '../src/logic.js';

const S = (w, reps, rir = null) => reps.map(r => ({ weight: w, reps: r, rir }));
const H = (sets, o = {}) => ({ date: '2026-11-10', deload: false, badDay: false, sets, ...o });
const W = id => PROGRAM.workouts.find(w => w.id === id);
const slot = ex => PROGRAM.workouts.flatMap(w => w.exercises).find(x => x.ex === ex);
const row = (ex, sets, lo, hi, swaps, rir, rest) => ({ ex, sets, lo, hi, swaps, rir, rest });

// ---- the plan text, exercise by exercise
const PLAN = {
  U1: [row('bench_press', 4, 6, 8, ['db_bench_press', 'machine_chest_press'], [2, 2], 150), row('chest_supported_row', 3, 8, 10, ['seated_cable_row', 'one_arm_db_row'], [2, 2], 90),
    row('seated_db_shoulder_press', 3, 8, 10, ['machine_shoulder_press', 'smith_shoulder_press'], [2, 2], 90), row('lat_pulldown', 3, 10, 12, ['single_arm_cable_pulldown', 'assisted_pullup_machine'], [1, 2], 90),
    row('cable_triceps_pushdown', 3, 12, 15, ['rope_pushdown', 'overhead_cable_extension'], [1, 2], null), row('db_curl', 3, 10, 12, ['cable_curl', 'ez_bar_curl'], [1, 2], 60)],
  L1: [row('box_squat', 3, 6, 8, ['smith_box_squat', 'goblet_box_squat'], [2, 2], 150), row('romanian_deadlift', 3, 8, 10, ['db_romanian_deadlift', 'back_extension_45'], [2, 2], 90),
    row('leg_press', 3, 10, 12, ['hack_squat', 'goblet_squat'], [2, 2], 90), row('seated_leg_curl', 3, 10, 12, ['lying_leg_curl', 'stability_ball_leg_curl'], [1, 2], 75),
    row('calf_raise', 3, 12, 15, ['leg_press_calf_raise', 'smith_calf_raise'], [1, 2], 60)],
  U2: [row('incline_db_press', 3, 8, 10, ['incline_machine_press', 'incline_smith_press'], [2, 2], 150), row('assisted_pullup', 3, 6, 10, ['assisted_pullup_machine', 'lat_pulldown'], [2, 2], 90),
    row('cable_fly', 3, 12, 15, ['pec_deck', 'flat_db_fly'], [1, 2], 75), row('cable_lateral_raise', 3, 12, 15, ['db_lateral_raise', 'machine_lateral_raise'], [1, 2], null),
    row('face_pull', 3, 12, 15, ['reverse_pec_deck', 'band_pull_apart'], [1, 2], 60), row('overhead_cable_extension', 3, 10, 12, ['db_overhead_extension', 'ez_skull_crusher'], [1, 2], null),
    row('cable_curl', 3, 10, 12, ['ez_bar_curl', 'db_curl'], [1, 2], 60)],
  L2: [row('trap_bar_deadlift', 3, 6, 8, ['db_deadlift', 'bb_deadlift_blocks'], [2, 2], 150), row('split_squat', 3, 8, 10, ['db_reverse_lunge', 'smith_split_squat'], [2, 2], 90),
    row('lying_leg_curl', 3, 10, 12, ['seated_leg_curl', 'stability_ball_leg_curl'], [1, 2], 75), row('leg_extension', 3, 12, 15, ['spanish_squat', 'heels_elevated_goblet_squat'], [1, 2], 60),
    row('seated_calf_raise', 3, 12, 15, ['leg_press_calf_raise', 'single_leg_db_calf_raise'], [1, 2], null), row('plank', 3, 30, 45, ['dead_bug', 'side_plank'], null, 60)],
};

test('plan: every exercise, order, sets × reps, RIR, rest and swaps match Brooke’s text', () => {
  for (const [wid, rows] of Object.entries(PLAN)) {
    const w = W(wid);
    assert.deepEqual(w.exercises.map(x => x.ex), rows.map(r => r.ex), `${wid} order`);
    rows.forEach((r, i) => {
      const s = w.exercises[i]; const p = planOf(r.ex);
      assert.equal(s.sets, r.sets, r.ex); assert.deepEqual(s.reps, [r.lo, r.hi], r.ex);
      assert.deepEqual(p.rir, r.rir, `${r.ex} rir`); assert.equal(p.rest, r.rest, `${r.ex} rest`);
      assert.deepEqual(alternatives(r.ex).map(a => a.id), r.swaps, `${r.ex} swaps`);
      assert.ok(p.cues && p.cues.length >= 2, `${r.ex} cues`); assert.deepEqual(cuesFor(exercise(r.ex)), p.cues);
      for (const id of r.swaps) assert.ok(exercise(id) && exercise(id).name && !/Unknown/.test(exercise(id).name), `${id} exists`);
    });
  }
  assert.deepEqual(homeAlternatives('bench_press').map(e => e.id), ['banded_pushup']);
  assert.equal(slot('split_squat').note, 'per leg'); assert.equal(slot('plank').note, 'seconds');
  // supersets: 5a/5b Upper A, 4a/4b + 5a/5b Upper B, 5a/5b Lower B
  const ss = wid => W(wid).exercises.filter(x => x.ss).map(x => x.ex);
  assert.deepEqual(ss('U1'), ['cable_triceps_pushdown', 'db_curl']);
  assert.deepEqual(ss('U2'), ['cable_lateral_raise', 'face_pull', 'overhead_cable_extension', 'cable_curl']);
  assert.deepEqual(ss('L2'), ['seated_calf_raise', 'plank']); assert.deepEqual(ss('L1'), []);
  assert.equal(Object.keys(PLAN_DETAILS).length, 24);
});

test('split: Mon UA, Tue rest, Wed LA, Thu walk, Fri UB, Sat LB, Sun walk 6–8k', () => {
  assert.deepEqual(DEFAULT_SCHEDULE.map(d => d.type === 'lift' ? d.workout : d.type), ['steps', 'U1', 'rest', 'L1', 'steps', 'U2', 'L2']);
  assert.deepEqual(PLAN_RULES.walkSteps, [6000, 8000]);
  assert.equal(DEFAULT_TARGETS.stepsMin, 6000); assert.equal(DEFAULT_TARGETS.stepsMax, 8000);
});

test('guard: never lift on Tuesday', () => {
  const g = liftGuard('2026-12-08', []); assert.equal(g.ok, false); assert.equal(g.key, 'tuesday');
  assert.equal(liftGuard('2026-12-07', []).ok, true);
});
test('guard: never 3 lift days in a row (walk instead)', () => {
  const g = liftGuard('2026-12-06', ['2026-12-04', '2026-12-05']); assert.equal(g.ok, false); assert.equal(g.key, 'three'); assert.match(g.text, /walk/i);
  assert.equal(liftGuard('2026-12-06', ['2026-12-03', '2026-12-05']).ok, true);
});
test('rotation: a missed lift day pushes the rotation forward (based on last finished workout)', () => {
  store.resetAll();
  store.state.sessions.push({ id: 'a', date: '2026-11-30', start: '2026-11-30T17:00:00Z', status: 'done', workoutId: 'U1', workoutName: 'Upper A', exercises: [{ exId: 'bench_press', reps: [6, 8], sets: S(185, [8, 8, 8, 8]) }] });
  assert.equal(L.nextInRotation(new Date(2026, 11, 4)).id, 'L1', 'missed Wed → Lower A is still next on Fri');
});

test('global: compounds RIR 2, isolation RIR 1–2, never below 1', () => {
  assert.equal(targetRir(exercise('bench_press')).label, 'RIR 2');
  assert.equal(targetRir(exercise('cable_fly')).label, 'RIR 1–2');
  assert.equal(targetRir(exercise('lat_pulldown')).label, 'RIR 1–2', 'lat pulldown is 1–2 in the plan');
  for (const id of Object.keys(PLAN_DETAILS)) { const t = targetRir(exercise(id)); assert.ok(t.lo >= 1, id); }
});
test('global: rest 2–3 min first lift, 90 s compounds, 60 s superset, 60–75 s isolation', () => {
  assert.deepEqual(PLAN_RULES.rest, { first: 150, compound: 90, superset: 60, isolation: 75 });
  for (const w of PROGRAM.workouts) assert.equal(planOf(w.exercises[0].ex).rest, 150, w.id);
  for (const [id, p] of Object.entries(PLAN_DETAILS)) if (exercise(id).isolation && p.rest) assert.ok(p.rest >= 60 && p.rest <= 75, id);
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /exercise\(e\.exId\)\.isolation \? \(planOf\(e\.exId\)\.rest/);
});
test('global: 1–2 ramp-up warm-up sets on the first lift', () => {
  const w = warmups(exercise('bench_press'), 225); assert.ok(w.length >= 1 && w.length <= 2); assert.ok(w.every(x => x.w < 225));
});
test('global: pre-lift gate wording, 45–60 min snack delay, bad-day option, lightheaded → walk', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /Ate carbs \+ protein 1–2 h ago\?/); assert.match(app, /Electrolytes\?/);
  assert.deepEqual(PLAN_RULES.gate.snackDelayMin, [45, 60]);
  assert.match(app, /data-act="startBadDay"/); assert.match(app, /data-act="walkInstead"/);
  assert.doesNotMatch(app, /Start anyway \(not advised\)/);
});
test('global: lifts 1–2 are never skipped for later ones (warning when logging out of order)', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /lifts 1 and 2 come first/); assert.equal(PLAN_RULES.mainLifts, 2);
});
test('dizziness: 2 logs in 14 days → prompt; 1 log or older logs → no prompt', () => {
  const now = new Date('2026-12-04T20:00:00Z');
  assert.equal(dizzyPromptDue([{ ts: '2026-12-01T18:00:00Z' }, { ts: '2026-11-25T18:00:00Z' }], now), true);
  assert.equal(dizzyPromptDue([{ ts: '2026-12-01T18:00:00Z' }], now), false);
  assert.equal(dizzyPromptDue([{ ts: '2026-12-01T18:00:00Z' }, { ts: '2026-11-10T18:00:00Z' }], now), false);
  const personal = readFileSync(new URL('../src/edition.js', import.meta.url), 'utf8');
  const tester = readFileSync(new URL('../scripts/tester/edition.js', import.meta.url), 'utf8');
  assert.match(personal, /dizzyRepeat: '2 dizziness logs in 14 days: tell your prescriber/);
  assert.match(tester, /dizzyRepeat: '2 dizziness logs in 14 days: talk to your doctor/);
});

test('increments: +5 upper compounds/machines, +5/hand DB press, +10 squat/deadlift/RDL/leg press, +5 small', () => {
  const up = (ex, w, reps, inc) => suggestNext(slot(ex), exercise(ex), [H(S(w, reps))], inc ? { inc } : {});
  assert.equal(up('bench_press', 185, [8, 8, 8, 8]).weight, 190);
  assert.equal(up('chest_supported_row', 100, [10, 10, 10], 5).weight, 105, '+5 when the machine has 5 lb steps');
  assert.equal(up('chest_supported_row', 100, [10, 10, 10]).weight, 105, 'v2.7.0: upper machine compounds default to +5');
  assert.equal(up('chest_supported_row', 100, [10, 10, 10], 10).weight, 110, 'per-lift 10 lb override still wins');
  assert.equal(up('seated_db_shoulder_press', 50, [10, 10, 10]).weight, 55, '+5 per hand');
  assert.equal(up('incline_db_press', 60, [10, 10, 10]).weight, 65, '+5 per hand');
  for (const ex of ['box_squat', 'trap_bar_deadlift']) assert.equal(up(ex, 225, [8, 8, 8]).weight, 235, ex);
  assert.equal(up('romanian_deadlift', 185, [10, 10, 10]).weight, 195);
  assert.equal(up('leg_press', 300, [12, 12, 12]).weight, 310);
  assert.equal(up('split_squat', 40, [10, 10, 10]).weight, 45);
  assert.equal(up('leg_extension', 100, [15, 15, 15], 5).weight, 105); assert.equal(up('leg_extension', 100, [15, 15, 15]).weight, 105, 'isolation machines default to a 5 lb step');
  assert.equal(up('leg_extension', 100, [15, 15, 15], 10).weight, 110, 'per-lift override kept');
  assert.equal(up('seated_leg_curl', 80, [12, 12, 12]).weight, 85); assert.equal(up('lying_leg_curl', 80, [12, 12, 12]).weight, 85);
  assert.equal(up('leg_press', 300, [12, 12, 12]).weight, 310);
  assert.equal(up('cable_fly', 30, [15, 15, 15]).weight, 35);
});
test('increments: only at the top of the range on all sets at the target RIR', () => {
  const r = suggestNext(slot('bench_press'), exercise('bench_press'), [H(S(185, [8, 8, 8, 7]))]);
  assert.equal(r.weight, 185); assert.notEqual(r.kind, 'up');
  const r0 = suggestNext(slot('bench_press'), exercise('bench_press'), [H(S(185, [8, 8, 8, 8], 0))]);
  assert.equal(r0.weight, 185);
});
test('increments: next weight dropped reps below range → smallest jump instead', () => {
  const hist = [H(S(235, [7, 6, 5]), { date: '2026-11-12' }), H(S(225, [8, 8, 8]), { date: '2026-11-10' })];
  const r = suggestNext(slot('box_squat'), exercise('box_squat'), hist, { inc: 5 });
  assert.equal(r.weight, 230); assert.match(r.text, /smallest jump/);
});
test('increments: pull-up −5 to −10 lb assistance; plank +5 s', () => {
  const p = suggestNext(slot('assisted_pullup'), exercise('assisted_pullup'), [H(S(50, [10, 10, 10]))]);
  assert.ok(50 - p.weight >= 5 && 50 - p.weight <= 10, `assist ${p.weight}`);
  const pl = suggestNext(slot('plank'), exercise('plank'), [H([{ weight: 0, reps: 30 }, { weight: 0, reps: 30 }, { weight: 0, reps: 30 }])]);
  assert.deepEqual(pl.targets, [35, 35, 35]);
});

test('deload: scheduled week 6; 7 days; 2 sets, same weight, RIR 3', () => {
  assert.equal(PROGRAM.cycleWeeks, 6); assert.equal(PROGRAM.deloadWeek, 6);
  assert.deepEqual([PLAN_RULES.deload.days, PLAN_RULES.deload.sets, PLAN_RULES.deload.rir, PLAN_RULES.deload.weightPct], [7, 2, 3, 1]);
  const r = suggestNext(slot('bench_press'), exercise('bench_press'), [H(S(200, [8, 8, 7, 7]))], { deload: true });
  assert.equal(r.sets, 2); assert.equal(r.weight, 200); assert.match(r.text, /RIR 3/);
});
const sess = (id, date, wid, exId, w, reps, o = {}) => ({ id, date, start: `${date}T17:00:00Z`, status: 'done', workoutId: wid, workoutName: wid, exercises: [{ exId, reps: [6, 8], sets: S(w, reps) }], ...o });
test('deload early: the SECOND lift of the day dropping 2 sessions in a row triggers it', () => {
  store.resetAll(); const st = store.state;
  st.sessions.push(sess('a', '2026-11-02', 'U1', 'chest_supported_row', 120, [10, 10, 10]), sess('b', '2026-11-09', 'U1', 'chest_supported_row', 120, [9, 9, 9]), sess('c', '2026-11-16', 'U1', 'chest_supported_row', 120, [8, 8, 8]));
  const d = firstLiftDrops(st); assert.equal(d.length, 1); assert.equal(d[0].pos, 1);
  assert.ok(deloadTriggers(st, new Date(2026, 10, 17)).some(r => /second lift/.test(r.text)));
});
test('deload early: any dizziness log (last 7 days) or the sleep trigger', () => {
  store.resetAll(); const st = store.state; const now = new Date(2026, 11, 4, 12);
  st.dizzyEvents.push({ ts: new Date(2026, 11, 0, 12).toISOString() });
  assert.ok(deloadTriggers(st, now).some(r => r.key === 'dizzy'));
  store.resetAll(); const s2 = store.state;
  s2.daily['2026-12-04'] = { sleep: 4.5 };
  assert.ok(deloadTriggers(s2, now).some(r => r.key === 'sleep'), 'under 5 h last night');
  store.resetAll(); const s3 = store.state;
  s3.daily['2026-12-03'] = { sleep: 5.5 }; s3.daily['2026-12-02'] = { sleep: 5.5 }; s3.daily['2026-12-04'] = { sleep: 7.5 };
  assert.ok(deloadTriggers(s3, now).some(r => r.key === 'sleep'), 'under 6 h on 2 of the last 3 nights');
  s3.daily['2026-12-02'] = { sleep: 6.5 };
  assert.ok(!deloadTriggers(s3, now).some(r => r.key === 'sleep'));
});
test('deload: stalls alone do NOT trigger a deload (Brooke lists only drops, dizziness, sleep)', () => {
  const src = readFileSync(new URL('../src/deload.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /key: 'stall'/);
});

test('readiness: green (all 3+) = full session', () => {
  assert.equal(readiness({ energy: 3, sleep: 4, soreness: 5, sleepHours: 7.5 }).level, 'green');
  assert.equal(readiness({}), null, 'skippable');
});
test('readiness: yellow (one item ≤2 or slept <6 h) = 2 sets, same weights, RIR 3, no increases', () => {
  const y = readiness({ energy: 2, sleep: 4, soreness: 4 });
  assert.equal(y.level, 'yellow'); assert.equal(y.sets, 2); assert.equal(y.rir, 3); assert.equal(y.noIncrease, true);
  assert.equal(readiness({ energy: 4, sleep: 4, soreness: 4, sleepHours: 5.5 }).level, 'yellow');
  const sg = suggestNext(slot('bench_press'), exercise('bench_press'), [H(S(185, [8, 8, 8, 8]))]);
  assert.equal(sg.weight, 190);
  const a = dayAdjust(sg, [y]);
  assert.equal(a.weight, 185, 'no increase on a yellow day'); assert.equal(a.sets, 2); assert.equal(a.rir, 3); assert.equal(a.weights.length, 2); assert.equal(a.light, true);
});
test('readiness: red (2+ items at 1–2, or didn’t eat) = bad-day mode; lightheaded = walk', () => {
  const r = readiness({ energy: 1, sleep: 2, soreness: 4 }); assert.equal(r.level, 'red'); assert.equal(r.badDay, true);
  assert.equal(readiness({ energy: 5, sleep: 5, soreness: 5, ate: false }).level, 'red');
  const lh = readiness({ energy: 5, sleep: 5, soreness: 5, lightheaded: true }); assert.equal(lh.walk, true);
  assert.deepEqual([PLAN_RULES.readiness.redLifts, PLAN_RULES.readiness.redSets], [2, 2]);
});

test('ramp-back: ≤7 days off = same weights', () => {
  assert.equal(layoffReturn(['2026-11-25'], '2026-12-02'), null);
});
test('ramp-back: 8–14 days off = first session per workout at 2 sets, ~90%', () => {
  const ret = layoffReturn(['2026-11-20'], '2026-12-02'); assert.equal(ret.gap, 12);
  const rb = rampBack(ret, false); assert.equal(rb.sets, 2); assert.equal(rb.pct, 0.9);
  assert.equal(rampBack(ret, true), null, 'that workout already done since the return → full');
  const sg = suggestNext(slot('box_squat'), exercise('box_squat'), [H(S(225, [7, 7, 7]))]);
  const a = dayAdjust(sg, [rb], { inc: 5 }); assert.equal(a.weight, 200); assert.equal(a.sets, 2);
});
test('ramp-back: 15+ days off = first full week at 2–3 sets, ~85%, RIR 3', () => {
  const ret = layoffReturn(['2026-11-01', '2026-11-20'], '2026-11-24'); assert.equal(ret.gap, 19); assert.equal(ret.returnYmd, '2026-11-20'); assert.equal(ret.sinceReturn, 4);
  const rb = rampBack(ret, true); assert.equal(rb.pct, 0.85); assert.equal(rb.rir, 3); assert.ok(rb.sets >= 2 && rb.sets <= 3);
  assert.equal(rampBack({ gap: 19, returnYmd: '2026-11-10', sinceReturn: 8 }, false), null, 'after the first week → normal');
});
test('ramp-back: dose change (personal build) — conservative week, no auto-increase; tester never', () => {
  assert.equal(PLAN_RULES.rxChangeDate, '2026-11-29');
  const hold = rxRamp('2026-11-29', '2026-12-04', '2026-12-01'); assert.equal(hold.noIncrease, true); assert.equal(hold.pct, undefined);
  const old = rxRamp('2026-11-29', '2026-12-01', '2026-11-20'); assert.equal(old.pct, 0.85); assert.equal(old.rir, 3);
  assert.equal(rxRamp('2026-11-29', '2026-12-06', '2026-12-01'), null, 'week over');
  assert.equal(rxChangeDate([{ date: '2026-11-01', dose: '25 u' }, { date: '2026-11-08', dose: '30 u' }], null), '2026-11-08');
  const tester = readFileSync(new URL('../scripts/tester/injection.js', import.meta.url), 'utf8');
  assert.match(tester, /export function rxChangeDate\(\) \{ return null; \}/);
});

test('phases: weeks 1–5 build, week 6 deload, week 1 = Sun Nov 29 2026; no auto-added sets', () => {
  assert.deepEqual(PLAN_RULES.phases, { buildWeeks: 5, deloadWeek: 6, week1: '2026-11-29' });
  const sg = suggestNext(slot('bench_press'), exercise('bench_press'), [H(S(185, [8, 8, 8, 8]))]);
  for (const m of [{ sets: 9 }, { pct: 1.2 }]) assert.ok(dayAdjust(sg, [m]).sets <= sg.sets && dayAdjust(sg, [m]).weight <= sg.weight);
});
test('autonomy: food targets stay 1,800 kcal / 210 g; the app flags (not changes) the 2,000 rule', () => {
  assert.equal(DEFAULT_TARGETS.kcal, 1800); assert.equal(DEFAULT_TARGETS.protein, 210);
  assert.deepEqual(PLAN_RULES.food, { kcalFloor: 1800, protein: 210, kcalIfDizzyOrStall: 2000 });
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /targets\.kcal\s*=\s*2000/);
  assert.match(readFileSync(new URL('../src/edition.js', import.meta.url), 'utf8'), /Flag for Coach Brooke/);
});

test('adaptive: on by default, toggle off = fixed plan; effort taps fill RIR; overrides kept', () => {
  assert.equal(adaptiveOn({}), true); assert.equal(adaptiveOn({ adaptive: false }), false);
  assert.deepEqual(Object.keys(EFFORT), ['easy', 'good', 'hard']);
  assert.deepEqual(withEffort([{ weight: 100, reps: 8, rir: null }, { weight: 100, reps: 8, rir: 0 }], 'hard').map(s => s.rir), [1, 0]);
  const f = fixedPlan({ kind: 'up', weight: 190, lastWeight: 185, weights: [190, 190], targets: [6, 6], lo: 6, text: 'x', last: '185 × 8,8' });
  assert.equal(f.weight, 185); assert.equal(f.kind, 'fixed');
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /data-change="adaptive"/); assert.match(app, /data-act="effort"/);
});
test('adaptive: every adapted target carries a plain reason', () => {
  const sg = suggestNext(slot('bench_press'), exercise('bench_press'), [H(S(185, [8, 8, 8, 8]))]);
  assert.match(sg.text, /Hit 8,8,8,8 at 185.*190/);
  const a = dayAdjust(sg, [readiness({ energy: 2, sleep: 4, soreness: 4 })]);
  assert.match(a.text, /^Yellow day/);
});
test('sync: new fields are per-record and optional (old records still load)', () => {
  store.resetAll();
  const s = sess('z', '2026-12-01', 'U1', 'bench_press', 185, [8, 8, 8, 8], { light: true, readiness: { energy: 2, level: 'yellow' } });
  store.state.sessions.push(s);
  const h = L.engineHistory('bench_press'); assert.equal(h[0].badDay, true, 'light sessions do not count for progression');
});

// ---- two-phone sync of the new fields (per-record, backward compatible)
import { flatten, unflatten, toDoc, merge, recsOf, stampsOf } from '../src/sync.js';
test('two-phone sync: readiness, effort, light and adaptive toggle travel; old sessions untouched', () => {
  const base = JSON.parse(JSON.stringify(store.state));
  const phoneA = JSON.parse(JSON.stringify(base)); phoneA.sessions = []; phoneA.settings = { ...base.settings };
  const old = sess('old', '2026-11-30', 'U1', 'bench_press', 180, [8, 8, 8, 8]);
  const fresh = sess('new', '2026-12-04', 'L1', 'box_squat', 200, [7, 7, 7], { light: true, readiness: { energy: 2, sleep: 4, soreness: 4, sleepHours: 5.5, level: 'yellow', text: 'Yellow' } });
  fresh.exercises[0].effort = 'hard';
  phoneA.sessions.push(old, fresh); phoneA.settings.adaptive = false;
  const phoneB = JSON.parse(JSON.stringify(base)); phoneB.sessions = []; phoneB.settings = { ...base.settings };
  phoneB.sessions.push(old);
  const meta = { hashes: {}, stamps: {}, tombs: {} };
  const docA = toDoc(flatten(phoneA), meta, phoneA);
  const docB = toDoc(flatten(phoneB), { hashes: {}, stamps: {}, tombs: {} }, phoneB);
  const merged = merge(docB, docA);
  const out = unflatten(recsOf(merged), phoneB, stampsOf(merged));
  const got = out.sessions.find(s => s.id === 'new');
  assert.ok(got, 'new session reached phone B');
  assert.equal(got.light, true); assert.equal(got.readiness.level, 'yellow'); assert.equal(got.readiness.sleepHours, 5.5);
  assert.equal(got.exercises[0].effort, 'hard');
  assert.equal(out.settings.adaptive, false, 'adaptive toggle syncs');
  assert.equal(out.sessions.find(s => s.id === 'old').light, undefined, 'old records unchanged');
  assert.equal(out.sessions.length, 2);
});
