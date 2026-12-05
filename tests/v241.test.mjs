// v2.6.0: Coach Brooke's confirmed miss-drop and body-part increments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROGRAM } from '../src/program.js';
import { exercise } from '../src/exercises.js';
import { suggestNext, defaultIncrement, ruleJump, jumpFor, equipOf } from '../src/progression.js';

const S = (w, reps, rir = null) => reps.map(r => ({ weight: w, reps: r, rir }));
const H = (sets, o = {}) => ({ date: '2026-11-10', deload: false, badDay: false, sets, ...o });
const slot = ex => PROGRAM.workouts.flatMap(w => w.exercises).find(x => x.ex === ex) || { sets: 3, reps: [6, 8], ex };
const up = (ex, w, reps, inc) => suggestNext(slot(ex) || { sets: reps.length, reps: [reps[0], reps[0]], ex }, exercise(ex), [H(S(w, reps))], inc ? { inc } : {});

test('v2.6.0 increments: lower machine compounds +10 (leg press, hack squat)', () => {
  for (const id of ['leg_press', 'hack_squat']) {
    assert.equal(ruleJump(exercise(id)), 10, id);
    assert.equal(defaultIncrement(exercise(id)), 10, id);
  }
  assert.equal(up('leg_press', 300, [12, 12, 12]).weight, 310);
  const hack = suggestNext({ sets: 3, reps: [8, 10], ex: 'hack_squat' }, exercise('hack_squat'), [H(S(200, [10, 10, 10]))]);
  assert.equal(hack.weight, 210);
});

test('v2.6.0 increments: upper machine compounds +5 (chest press, shoulder press, rows, Smith upper)', () => {
  const ids = ['machine_chest_press', 'machine_shoulder_press', 'chest_supported_row', 'machine_row', 'seated_cable_row', 'incline_smith_press', 'smith_shoulder_press', 'lat_pulldown'];
  for (const id of ids) {
    assert.equal(ruleJump(exercise(id)), 5, id + ' rule');
    assert.equal(defaultIncrement(exercise(id)), 5, id + ' step');
  }
  assert.equal(up('chest_supported_row', 100, [10, 10, 10]).weight, 105);
  const press = suggestNext({ sets: 3, reps: [8, 10], ex: 'machine_chest_press' }, exercise('machine_chest_press'), [H(S(90, [10, 10, 10]))]);
  assert.equal(press.weight, 95);
  const smith = suggestNext({ sets: 3, reps: [8, 10], ex: 'incline_smith_press' }, exercise('incline_smith_press'), [H(S(135, [10, 10, 10]))]);
  assert.equal(smith.weight, 140);
});

test('v2.6.0 increments: isolation and cable lifts +5 or the smallest jump; per-lift override wins', () => {
  for (const id of ['leg_extension', 'seated_leg_curl', 'lying_leg_curl', 'calf_raise', 'cable_fly', 'face_pull', 'cable_triceps_pushdown']) {
    assert.equal(ruleJump(exercise(id)), 5, id);
    assert.equal(defaultIncrement(exercise(id)), 5, id);
  }
  assert.equal(up('leg_extension', 100, [15, 15, 15]).weight, 105);
  assert.equal(up('leg_extension', 100, [15, 15, 15], 10).weight, 110, 'per-lift override still wins');
  assert.equal(up('cable_fly', 30, [15, 15, 15]).weight, 35);
});

test('v2.6.0 miss-drop: 5% bigger than the increment → drop 5%, rounded down to a loadable weight', () => {
  // bench 200, inc 5, 5% = 10 > 5 → 190
  const r = suggestNext(slot('bench_press'), exercise('bench_press'), [
    H(S(200, [6, 6, 5]), { date: '2026-11-12' }),
    H(S(200, [6, 5, 6]), { date: '2026-11-05' }),
  ]);
  assert.equal(r.kind, 'reduce');
  assert.equal(r.weight, 190);
  assert.match(r.text, /Under 6 reps two full sessions in a row/);
  assert.match(r.text, /drop to 190 \(−10 lb; 5% is bigger than a 5 lb increment\)/);
});

test('v2.6.0 miss-drop: increment bigger than 5% → drop one increment', () => {
  // light cable 40, inc 5, 5% = 2 → drop 5 to 35
  const r = suggestNext(slot('cable_fly'), exercise('cable_fly'), [
    H(S(40, [11, 12, 12])),
    H(S(40, [11, 11, 12])),
  ]);
  assert.equal(r.weight, 35);
  assert.match(r.text, /one 5 lb increment is at least 5%/);
});

test('v2.6.0 miss-drop: 5% that is not a plate jump rounds down to a loadable weight', () => {
  // squat 225, rule jump 10, inc 5, 5% = 11.25 > 10 → 225-11.25=213.75, down to 210
  const r = suggestNext(slot('box_squat'), exercise('box_squat'), [
    H(S(225, [5, 6, 6])),
    H(S(225, [5, 5, 6])),
  ], { inc: 5 });
  assert.equal(r.weight, 210);
  assert.match(r.text, /drop to 210 \(−15 lb; 5% is bigger than a 10 lb increment\)/);
});

test('v2.6.0 miss-drop: only green full sessions count (yellow/light, bad-day, deload ignored)', () => {
  const miss = (date, extra = {}) => H(S(200, [5, 6, 6, 6]), { date, ...extra });
  const hit = (date, extra = {}) => H(S(200, [8, 8, 8, 8]), { date, ...extra });
  const bench = slot('bench_press');
  const X = exercise('bench_press');
  // latest is a yellow/light miss, then two older green misses — the light session is skipped, so the two greens still trigger
  const skipLight = suggestNext(bench, X, [
    miss('2026-11-20', { light: true }),
    miss('2026-11-13'),
    miss('2026-11-06'),
  ]);
  assert.equal(skipLight.kind, 'reduce'); assert.equal(skipLight.weight, 190);

  // latest is a green hit after a light miss and a green miss — no drop (not two green misses in a row)
  const afterHit = suggestNext(bench, X, [
    hit('2026-11-20'),
    miss('2026-11-13', { light: true }),
    miss('2026-11-06'),
  ]);
  assert.notEqual(afterHit.kind, 'reduce');

  // bad-day and deload misses in between two green hits do not start a drop
  const skipped = suggestNext(bench, X, [
    miss('2026-11-20', { badDay: true }),
    miss('2026-11-18', { deload: true }),
    hit('2026-11-13'),
  ]);
  assert.notEqual(skipped.kind, 'reduce');

  // a short (not full) green session does not count as one of the two misses
  const short = suggestNext(bench, X, [
    H(S(200, [5]), { date: '2026-11-20' }), // only 1 set
    miss('2026-11-13'),
  ]);
  assert.notEqual(short.kind, 'reduce', 'a 1-set session is not a full session');
});
