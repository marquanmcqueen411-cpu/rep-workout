import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { state, replaceState, resetAll, uid } from '../src/store.js';
import { EXERCISES } from '../src/exercises.js';
import { sameAsLastSource, recoveryStatusLabel, muscleRecoveryDetail, latestPR, todayStreakPrBanner } from '../src/logic.js';
import { savedMealTotals, buildSavedMeal, logSavedMealEntries } from '../src/foods.js';

const ROOT = new URL('..', import.meta.url).pathname;

test('v2.19.0: version bumped consistently across app, sw, version.json, package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(ROOT + 'package.json', 'utf8'));
  const ver = JSON.parse(fs.readFileSync(ROOT + 'version.json', 'utf8'));
  const sw = fs.readFileSync(ROOT + 'sw.js', 'utf8');
  const app = fs.readFileSync(ROOT + 'src/app.js', 'utf8');
  assert.equal(pkg.version, '2.19.0');
  assert.equal(ver.version, '2.19.0');
  assert.match(sw, /const VERSION = 'rep-v2\.19\.0'/);
  assert.match(app, /const APP_VERSION = '2\.19\.0'/);
});

test('v2.19.0: restChime defaults to true and migrates cleanly from sound setting', () => {
  resetAll();
  assert.equal(state.settings.restChime, true);
  assert.equal(state.settings.sound, true);

  replaceState({ settings: { sound: false } });
  assert.equal(state.settings.restChime, false);

  replaceState({ settings: { sound: false, restChime: true } });
  assert.equal(state.settings.restChime, true);
  resetAll();
});

test('v2.19.0: sameAsLastSource copies previous set or prior session for set 1', () => {
  const prev = [{ weight: 185, reps: 8, done: true }];
  assert.deepEqual(
    sameAsLastSource([{ weight: '', reps: '', done: false }], 0, prev),
    { weight: 185, reps: 8, from: 'last' }
  );
  assert.equal(
    sameAsLastSource([{ weight: '', reps: '', done: false }], 0, []),
    null
  );
  assert.deepEqual(
    sameAsLastSource(
      [{ weight: 190, reps: 9, done: true }, { weight: '', reps: '', done: false }],
      1,
      prev
    ),
    { weight: 190, reps: 9, from: 'set' }
  );
});

test('v2.19.0: Saved Meals build, totals, one-tap logging, and backup persistence', () => {
  resetAll();
  const m = buildSavedMeal({ id: 'sm1', name: 'Post-Lift Shake', protein: 50, kcal: 260, carbs: 8, fat: 3 });
  assert.equal(m.name, 'Post-Lift Shake');
  assert.equal(m.items.length, 1);
  const t = savedMealTotals(m);
  assert.equal(t.protein, 50);
  assert.equal(t.kcal, 260);

  // Auto-calculated calories when kcal omitted
  const auto = buildSavedMeal({ id: 'sm2', name: 'Pure Whey', protein: 40 });
  assert.equal(savedMealTotals(auto).kcal, 160);

  // One-tap log into target meal slot
  const entries = logSavedMealEntries(m, 'dinner', 1700000000000, () => 'e1');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].meal, 'dinner');
  assert.equal(entries[0].protein, 50);
  assert.equal(entries[0].kcal, 260);

  // Persists through replaceState (JSON backup roundtrip)
  state.savedMeals = [m];
  const dump = JSON.parse(JSON.stringify(state));
  resetAll();
  assert.equal(state.savedMeals.length, 0);
  replaceState(dump);
  assert.equal(state.savedMeals.length, 1);
  assert.equal(state.savedMeals[0].name, 'Post-Lift Shake');
});

test('v2.19.0: Recovery muscle detail lookup & status labels', () => {
  assert.equal(recoveryStatusLabel(1.0), 'Fresh');
  assert.equal(recoveryStatusLabel(0.75), 'Almost');
  assert.equal(recoveryStatusLabel(0.5), 'Recovering');
  assert.equal(recoveryStatusLabel(0.2), 'Fatigued');

  const det = muscleRecoveryDetail('chest', {
    rec: { chest: { pct: 0.25, hours: 6.2 } },
    weekDone: { chest: 8 },
    weekPlanned: { chest: 12 },
    exercises: EXERCISES,
    libOf: { Chest: ['chest'] },
  });
  assert.equal(det.id, 'chest');
  assert.equal(det.name, 'Chest');
  assert.equal(det.pct, 25);
  assert.equal(det.status, 'Fatigued');
  assert.equal(det.hoursText, '6 h ago');
  assert.equal(det.done, 8);
  assert.equal(det.planned, 12);
  assert.equal(det.libGroup, 'Chest');
  assert.ok(det.exercises.length > 0);
  assert.ok(det.exercises[0].primary.includes('chest'));

  const fresh = muscleRecoveryDetail('calves', { rec: {}, weekDone: {}, weekPlanned: {}, exercises: EXERCISES, libOf: {} });
  assert.equal(fresh.pct, 100);
  assert.equal(fresh.status, 'Fresh');
  assert.equal(fresh.hoursText, 'Not trained recently');
});

test('v2.19.0: Today streak & latest PR banner calculation', () => {
  const empty = todayStreakPrBanner([], { weeks: 0, thisWeek: 0, goal: 4 });
  assert.equal(empty.streakWeeks, 0);
  assert.equal(empty.weekDone, 0);
  assert.equal(empty.weekGoal, 4);
  assert.equal(empty.pr, null);

  const sessions = [
    {
      date: '2026-12-20',
      finishedAt: 1000,
      exercises: [{ exId: 'incline_db_press', sets: [{ weight: 70, reps: 10, done: true, pr: ['Weight'] }] }],
    },
    {
      date: '2026-12-27',
      finishedAt: 2000,
      exercises: [{ exId: 'lat_pulldown', sets: [{ weight: 160, reps: 10, done: true, pr: ['e1RM'] }] }],
    },
  ];
  const latest = latestPR(sessions);
  assert.ok(latest);
  assert.equal(latest.exId, 'lat_pulldown');
  assert.equal(latest.weight, 160);
  assert.equal(latest.reps, 10);
  assert.ok(latest.e1rm > 200);

  const banner = todayStreakPrBanner(sessions, { weeks: 3, thisWeek: 2, goal: 4 });
  assert.equal(banner.streakWeeks, 3);
  assert.equal(banner.weekDone, 2);
  assert.equal(banner.pr.exId, 'lat_pulldown');
});

test('v2.19.0: UI wiring present in src/app.js for all 4 upgrades', () => {
  const app = fs.readFileSync(ROOT + 'src/app.js', 'utf8');
  assert.match(app, /id="streakPrBanner"/);
  assert.match(app, /data-act="sameAsLast"/);
  assert.match(app, /data-act="toggleChime"/);
  assert.match(app, /id="restChimeToggle"/);
  assert.match(app, /Tap any muscle for details/);
  assert.match(app, /id="recDetail"/);
  assert.match(app, /id="savedMealsCard"/);
  assert.match(app, /data-act="foodMealLog"/);
});
