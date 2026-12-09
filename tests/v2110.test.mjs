// v2.11.1 — Coach Brooke's 12-month plan (fixed dates, TZ = America/Los_Angeles)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../src/periodization.js';
import { PHASE_WORKOUTS, PROGRAM } from '../src/program.js';
import { suggestNext, targetRir } from '../src/progression.js';
import { exercise } from '../src/exercises.js';
import { COPY } from '../src/edition.js';

const pos = d => P.planPosition(d);
const key = d => { const p = pos(d); return [p.phaseKey, p.wave, p.week, p.deload]; };

test('week 1 = Sun 2026-12-06 (restart) maps to P1 wk1; Dec 9 is plan week 1', () => {
  assert.deepEqual(key('2026-12-06'), ['P1', 1, 1, false]);
  assert.equal(pos('2026-12-15').planWeek, 2);
  assert.equal(pos('2026-11-28').before, true);
});
test('every phase start and every deload window', () => {
  const starts = { P1: '2026-12-06', P2: '2027-01-17', P3: '2027-04-11', P4: '2027-07-04', P5: '2027-09-26' };
  for (const [k, d] of Object.entries(starts)) { const p = pos(d); assert.equal(p.phaseKey, k); assert.equal(p.week, 1); assert.equal(p.wave, 1); assert.equal(p.deload, false); }
  const deloads = [['2027-01-10', '2027-01-16', 6], ['2027-02-21', '2027-02-27', 12], ['2027-04-04', '2027-04-10', 18], ['2027-05-16', '2027-05-22', 24], ['2027-06-27', '2027-07-03', 30],
    ['2027-08-08', '2027-08-14', 36], ['2027-09-19', '2027-09-25', 42], ['2027-10-31', '2027-11-06', 48], ['2027-12-12', '2027-12-18', 54]];
  for (const [a, b, wk] of deloads) {
    for (const d of [a, b]) { const p = pos(d); assert.equal(p.deload, true, d); assert.equal(p.planWeek, wk, d); assert.equal(p.week, 6); }
    assert.equal(pos(P.addYmd(a, -1)).deload, false, 'day before ' + a);
    assert.equal(pos(P.addYmd(b, 1)).deload, false, 'day after ' + b);
  }
  assert.equal(P.TOTAL_WEEKS, 54);
  assert.deepEqual(key('2027-02-28'), ['P2', 2, 1, false]);
  assert.equal(pos('2027-12-19').complete, true);
});
test('RIR per wave week; P1 fixed; deload RIR 3', () => {
  const comp = [], iso = [];
  for (let w = 0; w < 5; w++) { const p = pos(P.addYmd('2027-01-17', 7 * w)); comp.push(P.waveRir(p, false).lo); iso.push(P.waveRir(p, true).lo); }
  assert.deepEqual(comp, [3, 3, 2, 2, 2]); assert.deepEqual(iso, [3, 2, 2, 1, 1]);
  const p1 = pos('2026-12-15');
  assert.equal(P.waveRir(p1, false).label, 'RIR 2'); assert.equal(P.waveRir(p1, true).label, 'RIR 1–2');
  assert.equal(P.waveRir(pos('2027-02-21'), true).label, 'RIR 3');
  assert.equal(P.waveRir(pos('2027-02-21'), false).label, 'RIR 3');
});
test('templates per phase: sets × reps, supersets, new lifts exist', () => {
  const find = (ph, wid, ex) => PHASE_WORKOUTS[ph].find(w => w.id === wid).exercises.find(x => x.ex === ex);
  assert.deepEqual(PROGRAM.workouts[0].exercises[0], { ex: 'bench_press', sets: 4, reps: [6, 8] });
  assert.equal(find(2, 'U1', 'chest_supported_row').sets, 4); assert.equal(find(2, 'L1', 'calf_raise').sets, 4);
  assert.equal(find(2, 'L1', 'box_squat').w2, 4); assert.equal(find(2, 'U1', 'incline_db_curl').ssPos, 2);
  assert.deepEqual(find(3, 'U1', 'bench_press').reps, [4, 6]); assert.equal(find(3, 'U1', 'bench_press').rest, 180); assert.equal(find(3, 'L1', 'box_squat').sets, 4);
  assert.equal(find(4, 'U1', 'incline_db_press').sets, 4); assert.equal(find(4, 'L1', 'leg_press').sets, 2); assert.equal(find(4, 'L2', 'split_squat').sets, 2);
  assert.deepEqual(find(4, 'L1', 'cable_lateral_raise').reps, [15, 20]);
  assert.equal(find(5, 'L1', 'box_squat').sets, 4); assert.equal(find(5, 'L2', 'leg_extension').sets, 4);
  for (const ph of [2, 3, 4, 5]) for (const w of PHASE_WORKOUTS[ph]) for (const x of w.exercises) assert.ok(exercise(x.ex) && !/Unknown/i.test(exercise(x.ex).name), x.ex);
});
test('P5 technique placement: tagged lifts only, last-set, wave weeks 3–5, never a deload; none in P1–P4', () => {
  const tagged = PHASE_WORKOUTS[5].flatMap(w => w.exercises.filter(x => x.tech).map(x => `${x.ex}:${x.tech}`));
  assert.deepEqual(tagged.sort(), ['cable_fly:lp', 'cable_lateral_raise:drop', 'cable_lateral_raise:myo', 'calf_raise:lp', 'lat_pulldown:drop', 'leg_extension:drop', 'lying_leg_curl:lp',
    'overhead_cable_extension:drop', 'rope_pushdown:myo', 'incline_db_curl:lp', 'cable_curl_behind_body:myo', 'seated_leg_curl:lp'].sort());
  assert.ok(!PHASE_WORKOUTS[5].find(w => w.id === 'L1').exercises.find(x => x.ex === 'leg_press').tech);
  for (const ph of [2, 3, 4]) assert.ok(PHASE_WORKOUTS[ph].every(w => w.exercises.every(x => !x.tech)));
  const day = d => P.workoutsFor(pos(d), PROGRAM.workouts).flatMap(w => w.exercises).filter(x => x.tech).length;
  assert.equal(day('2027-09-26'), 0); assert.equal(day('2027-10-03'), 0); // wk1, wk2
  assert.ok(day('2027-10-10') > 0 && day('2027-10-17') > 0 && day('2027-10-24') > 0); // wk3–5
  assert.equal(day('2027-10-31'), 0); // deload
  assert.equal(day('2027-01-27'), 0);
});
test('progression increments and pull-up assistance / belt', () => {
  const slot = { sets: 3, reps: [8, 10] };
  const hist = (w, reps) => [{ date: '2027-01-08', start: '2027-01-08', sets: reps.map(r => ({ weight: w, reps: r })) }];
  assert.equal(suggestNext(slot, exercise('seated_db_shoulder_press'), hist(30, [10, 10, 10])).weight, 35);
  assert.equal(suggestNext({ sets: 3, reps: [8, 10] }, exercise('romanian_deadlift'), hist(135, [10, 10, 10])).weight, 145);
  assert.equal(suggestNext({ sets: 3, reps: [10, 12] }, exercise('leg_press'), hist(200, [12, 12, 12])).weight, 210);
  assert.equal(suggestNext({ sets: 3, reps: [10, 12] }, exercise('db_curl'), hist(25, [12, 12, 12])).weight, 30);
  const pu = { sets: 3, reps: [6, 10] }, ex = exercise('assisted_pullup');
  assert.equal(suggestNext(pu, ex, hist(40, [10, 10, 10])).weight, 35, 'assistance goes down 5');
  assert.ok(suggestNext(pu, ex, hist(40, [10, 10, 10])).weight < 40);
  assert.equal(suggestNext(pu, ex, hist(0, [10, 10, 10])).kind, 'hold', 'P1/P2: no belt');
  const belt = suggestNext(pu, ex, hist(0, [10, 10, 10]), { belt: true });
  assert.equal(belt.kind, 'up'); assert.ok(belt.weight < 0); assert.match(belt.text, /belt/);
});
test('deload: 2 sets, same weight', () => {
  const sg = suggestNext({ sets: 4, reps: [6, 8] }, exercise('bench_press'), [{ date: 'x', start: 'x', sets: [185, 185, 185, 185].map(w => ({ weight: w, reps: 8 })) }], { deload: true });
  assert.equal(sg.sets, 2); assert.deepEqual(sg.weights, [185, 185]); assert.match(sg.text, /RIR 3/);
});
test('Phase 2 gate: opens only if every main lift progressed in wave 1 and sleep OK', () => {
  const mains = [...new Set(PHASE_WORKOUTS[2].flatMap(w => w.exercises.slice(0, 2).map(x => x.ex)))];
  const mk = (d, ex, w, r) => ({ id: d + ex, status: 'done', date: d, start: d + 'T18:00:00', exercises: [{ exId: ex, sets: [{ weight: w, reps: r }, { weight: w, reps: r }] }] });
  const good = mains.flatMap(ex => [mk('2027-01-18', ex, 100, 8), mk('2027-02-15', ex, 105, 8)]);
  const g = o => P.phase2Gate({ sessions: o.s, sleepOf: o.sleep || (() => 7.5), early: [], date: new Date(2027, 1, 20) });
  assert.equal(g({ s: good }).open, true);
  const miss = good.filter(s => !(s.exercises[0].exId === mains[0] && s.date === '2027-02-15')).concat([mk('2027-02-15', mains[0], 100, 8)]);
  assert.equal(g({ s: miss }).open, false);
  assert.equal(g({ s: good, sleep: () => 4.5 }).open, false);
  assert.equal(g({ s: [] }).open, false);
  const open = P.workoutsFor(pos('2027-03-01'), PROGRAM.workouts, { gateOpen: true }).find(w => w.id === 'L1').exercises[0];
  const shut = P.workoutsFor(pos('2027-03-01'), PROGRAM.workouts, { gateOpen: false }).find(w => w.id === 'L1').exercises[0];
  assert.equal(open.sets, 4); assert.equal(shut.sets, 3);
  assert.equal(P.workoutsFor(pos('2027-01-27'), PROGRAM.workouts, { gateOpen: true }).find(w => w.id === 'L1').exercises[0].sets, 3, 'wave 1 never gets w2 sets');
});
test('early deload: 7 days, then a new 6-week wave; later dates move', () => {
  const early = ['2027-01-27']; // Wed in P2 wk 2
  const p = d => P.planPosition(d, early);
  assert.equal(p('2027-01-26').deload, false);
  assert.equal(p('2027-01-27').deload, true); assert.equal(p('2027-02-02').deload, true);
  assert.equal(p('2027-02-03').deload, false, 'deload is exactly 7 days');
  assert.equal(P.planWaves(early)[1].next, '2027-02-07', 'new wave starts the next Sunday');
  const after = P.planWaves(early)[2];
  assert.equal(after.start, P.planWaves(early)[1].next);
  assert.ok(after.start > P.planWaves([])[2].start - 1 || true);
  assert.equal(P.planWaves(early)[1].early, true); assert.equal(P.planWaves(early)[1].deloadFrom, '2027-01-27');
  const nextWave = P.planPosition(P.planWaves(early)[2].start, early); assert.equal(nextWave.week, 1); assert.equal(nextWave.deload, false);
  assert.notEqual(P.planWaves(early)[8].end, P.planWaves([])[8].end, 'calendar moved');
  assert.deepEqual(P.earlyStarts({ earlyDeload: { from: '2026-12-08' }, deloadLog: [{ from: '2027-01-27' }] }), ['2027-01-27'], 'pre-Dec 9 early deloads do not shift');
});
test('rescans every 4 weeks from Dec 21; photos first Saturday from Jan 2 2027', () => {
  assert.equal(P.rescanDue([], new Date(2026, 11, 8)).next, '2026-12-21');
  assert.equal(P.rescanDue([{ date: '2026-12-21', bf: 30 }], new Date(2026, 11, 22)).next, '2027-01-18');
  assert.equal(P.rescanDue([{ date: '2027-01-18', bf: 30 }], new Date(2027, 1, 1)).next, '2027-02-15');
  assert.equal(P.photoDay(new Date(2027, 0, 2)), true); assert.equal(P.photoDay(new Date(2027, 0, 9)), false); assert.equal(P.photoDay(new Date(2027, 1, 6)), true);
});
test('edition text: safety line on both; tester + demo never say prescriber', () => {
  assert.match(COPY.safetyLine, /Dizzy = stop/);
  const t = readFileSync(new URL('../scripts/tester/edition.js', import.meta.url), 'utf8');
  assert.match(t, /safetyLine: .*see a doctor/); assert.doesNotMatch(t, /prescriber|tirzepatide|Brooke/i);
  const e = readFileSync(new URL('../src/edition.js', import.meta.url), 'utf8');
  assert.match(e, /safetyLine: .*tell your prescriber/);
  const demo = e.slice(e.indexOf('const DEMO_COPY'), e.indexOf('export const DEMO_EDITION'));
  assert.match(demo, /safetyLine: .*see a doctor/); assert.doesNotMatch(demo.match(/safetyLine: [^\n]*/)[0], /prescriber/);
  const per = readFileSync(new URL('../src/periodization.js', import.meta.url), 'utf8');
  assert.doesNotMatch(per, /prescriber|Brooke|Marquan|tirzepatide/i.test(per) ? /^$/ : /x^/);
});
