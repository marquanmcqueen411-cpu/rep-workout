// v2.11.1 — Brooke's answers: first-lift rest ≥ 150 s, permanent swaps carry into later phases, bench swap order
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../src/periodization.js';
import { PROGRAM, PHASE_WORKOUTS } from '../src/program.js';
import { alternatives, homeAlternatives } from '../src/exercises.js';

test('first heavy lift of every day, every phase: rest ≥ 150 s (180 s kept)', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(i === 0 && !isGeneratedPlan\(\)\) return Math\.max\(150, e\.rest \|\| 0, r\.first \|\| 0\)/);
  const rest = (slot, first) => Math.max(150, slot.rest || 0, first || 0);
  for (const [ph, ws] of Object.entries({ 1: PROGRAM.workouts, ...PHASE_WORKOUTS })) for (const w of ws) {
    assert.ok(!w.exercises[0].ss, `${ph} ${w.id} first lift not a superset`);
    assert.ok(rest(w.exercises[0], 150) >= 150, `${ph} ${w.id}`);
    assert.ok(rest(w.exercises[0], 120) >= 150, 'even with the slider at 120');
  }
  const ub3 = PHASE_WORKOUTS[3].find(w => w.id === 'U2').exercises[0];
  assert.equal(ub3.ex, 'incline_db_press'); assert.equal(rest(ub3, 150), 150);
  assert.equal(rest(PHASE_WORKOUTS[3].find(w => w.id === 'U1').exercises[0], 150), 180);
});

test('bench swaps: machine chest press, DB bench, banded push-up (home)', () => {
  assert.deepEqual(alternatives('bench_press').map(e => e.id), ['machine_chest_press', 'db_bench_press']);
  assert.deepEqual(homeAlternatives('bench_press').map(e => [e.id, e.tag]), [['banded_pushup', 'Home']]);
});

const ids = (phase, date, swaps, wid) => P.workoutsFor(P.planPosition(date), PROGRAM.workouts, { phaseSwaps: swaps }).find(w => w.id === wid).exercises.map(x => x.ex);
test('permanent swap in P1 carries into later phases where the lift appears, and drops where it does not', () => {
  const prog = { phaseSwaps: [] };
  P.recordPhaseSwap(prog, 1, 'bench_press', 'machine_chest_press');
  assert.ok(ids(2, '2027-01-18', prog.phaseSwaps, 'U1').includes('machine_chest_press'));
  assert.ok(!ids(2, '2027-01-18', prog.phaseSwaps, 'U1').includes('bench_press'));
  assert.ok(ids(3, '2027-04-12', prog.phaseSwaps, 'U1').includes('machine_chest_press'));
  assert.ok(ids(4, '2027-07-05', prog.phaseSwaps, 'U1').includes('machine_chest_press')); // P4 UA: incline DB, bench, row
  assert.ok(ids(5, '2027-09-27', prog.phaseSwaps, 'U1').includes('machine_chest_press'));
  // a lift not in a phase: the swap has no effect there
  const lat = P.recordPhaseSwap({}, 1, 'db_curl', 'band_curl');
  for (const d of ['2027-01-18', '2027-04-12', '2027-07-05', '2027-09-27']) {
    const all = P.workoutsFor(P.planPosition(d), PROGRAM.workouts, { phaseSwaps: lat }).flatMap(w => w.exercises.map(x => x.ex));
    assert.ok(!all.includes('band_curl'), d);
  }
});
test('a later-phase permanent swap does not change earlier phases; the newest swap wins from its phase on', () => {
  const sw = [];
  P.recordPhaseSwap({ get phaseSwaps() { return sw; }, set phaseSwaps(v) { sw.splice(0, sw.length, ...v); } }, 1, 'bench_press', 'machine_chest_press');
  const prog = { phaseSwaps: sw };
  P.recordPhaseSwap(prog, 3, 'bench_press', 'db_bench_press');
  assert.ok(ids(2, '2027-01-18', prog.phaseSwaps, 'U1').includes('machine_chest_press'));
  assert.ok(ids(3, '2027-04-12', prog.phaseSwaps, 'U1').includes('db_bench_press'));
  assert.ok(ids(5, '2027-09-27', prog.phaseSwaps, 'U1').includes('db_bench_press'));
  P.recordPhaseSwap(prog, 4, 'bench_press', 'bench_press'); // back to the plan lift from P4
  assert.ok(ids(4, '2027-07-05', prog.phaseSwaps, 'U1').includes('bench_press'));
  assert.ok(ids(3, '2027-04-12', prog.phaseSwaps, 'U1').includes('db_bench_press'));
});
test('plan exercise id is kept on slots so a swap of a swapped lift is keyed by the plan lift', () => {
  const w = P.workoutsFor(P.planPosition('2027-04-12'), PROGRAM.workouts, { phaseSwaps: [{ phase: 1, from: 'bench_press', to: 'machine_chest_press' }] }).find(x => x.id === 'U1');
  assert.equal(w.exercises[0].ex, 'machine_chest_press'); assert.equal(w.exercises[0].planEx, 'bench_press');
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /phase's lifts, so swaps here are for today only/);
  assert.match(app, /recordPhaseSwap\(state\.program, programWeek\(\)\.pos\.phase/);
});

test('restart: week 1 = Sun Dec 6 2026; Dec 9 is P1 week 1; +7-day phase/deload dates; rescans unchanged', async () => {
  assert.equal(P.PLAN_START, '2026-12-06');
  const d9 = P.planPosition('2026-12-09');
  assert.equal(d9.phaseKey, 'P1'); assert.equal(d9.planWeek, 1); assert.ok(!d9.before);
  const waves = P.planWaves();
  assert.deepEqual(waves.map(w => [w.start, w.deloadFrom, w.deloadTo]), [
    ['2026-12-06', '2027-01-10', '2027-01-16'], ['2027-01-17', '2027-02-21', '2027-02-27'], ['2027-02-28', '2027-04-04', '2027-04-10'],
    ['2027-04-11', '2027-05-16', '2027-05-22'], ['2027-05-23', '2027-06-27', '2027-07-03'], ['2027-07-04', '2027-08-08', '2027-08-14'],
    ['2027-08-15', '2027-09-19', '2027-09-25'], ['2027-09-26', '2027-10-31', '2027-11-06'], ['2027-11-07', '2027-12-12', '2027-12-18']]);
  assert.equal(waves[8].end, '2027-12-18');
  assert.equal(P.rescanDue([], new Date(2026, 11, 9)).next, '2026-12-21');
  assert.equal(P.RESTART_FIRST.workout, 'L1');
});
test('restart: rotation is not forced to Lower A; no ramp-back for the missed week', async () => {
  const store = await import('../src/store.js'); const L = await import('../src/logic.js'); const A = await import('../src/adaptive.js');
  store.resetAll();
  const sess = (id, date, wid) => ({ id, workoutId: wid, workoutName: wid, date, start: date + 'T18:00:00', status: 'done', exercises: [{ exId: 'bench_press', sets: [{ weight: 185, reps: 8 }] }] });
  store.state.sessions = [sess('a', '2026-11-30', 'U1'), sess('b', '2026-12-02', 'L1'), sess('c', '2026-12-04', 'U2'), sess('d', '2026-12-05', 'L2')];
  assert.equal(L.nextInRotation(new Date(2026, 11, 9, 10)).id, 'U1', 'Dec 9 override retired: rotation continues from the last lift (Lower B → Upper A)');
  store.state.sessions.push(sess('e', '2026-12-09', 'L1'));
  assert.equal(L.nextInRotation(new Date(2026, 11, 11, 10)).id, 'U2', 'after Lower A → Upper B');
  assert.equal(store.state.sessions.length, 5, 'history kept');
  assert.equal(A.rampBack(A.layoffReturn(['2026-12-01'], '2026-12-09')), null, 'no ramp-back on Dec 9 after 8 days off');
  assert.equal(A.rampBack(A.layoffReturn(['2026-11-27'], '2026-12-09')), null, 'nor after 12 days off');
  assert.ok(A.rampBack(A.layoffReturn(['2026-11-20'], '2026-12-09')), 'a 19-day gap still ramps');
  assert.ok(A.rampBack(A.layoffReturn(['2026-12-09'], '2026-12-20')), 'later gaps still ramp');
  store.resetAll();
});
test('restart migration: records the plan start once, never touches sessions or cycleStart', async () => {
  const store = await import('../src/store.js');
  const st = { oneTime: {}, settings: { cycleStart: '2026-11-29' }, sessions: [{ id: 'x' }] };
  store.restartPlan20261206(st);
  assert.equal(st.settings.planRestart.week1, '2026-12-06'); assert.equal(st.settings.cycleStart, '2026-11-29'); assert.equal(st.sessions.length, 1);
  const at = st.oneTime.restartPlan20261206.at; store.restartPlan20261206(st); assert.equal(st.oneTime.restartPlan20261206.at, at);
});
