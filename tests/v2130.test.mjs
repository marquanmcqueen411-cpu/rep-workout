// v2.13.0 — Coach Brooke's cardio week: Sun Upper A, Mon Zone 2 cardio, Tue rest, Wed Lower A, Thu steps, Fri Upper B, Sat Lower B
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../src/store.js';
import * as L from '../src/logic.js';
import * as P from '../src/periodization.js';
import { PROGRAM, DEFAULT_SCHEDULE, LEGACY_SCHEDULE, DEFAULT_TARGETS, DEFAULT_REST, planRules, scheduleSig, PHASE_WORKOUTS } from '../src/program.js';
import { liftGuard } from '../src/adaptive.js';
import { CARDIO, cardioPlan, cardioDone, cardioRecord, cardioStats, hrNote, weekTarget } from '../src/cardio.js';
import { weekRuns } from '../src/milestones.js';
import { buildCheckIn } from '../src/checkin.js';

const clone = o => JSON.parse(JSON.stringify(o));
const reset = () => { store.resetAll(); return store.state; };
const sess = (id, date, wid, o = {}) => ({ id, workoutId: wid, workoutName: wid, date, start: `${date}T18:00:00.000Z`, end: `${date}T19:00:00.000Z`, status: 'done', deload: false, badDay: false,
  exercises: [{ exId: 'bench_press', reps: [6, 8], sets: [{ weight: 100, reps: 8 }] }], ...o });
const typesOf = sch => sch.map(x => (x.type === 'lift' ? x.workout : x.type));
const d = (y, m, dd) => new Date(y, m - 1, dd, 10);

test('default week: Sun UA, Mon cardio, Tue rest, Wed LA, Thu steps, Fri UB, Sat LB (still 4 lift days)', () => {
  assert.deepEqual(typesOf(DEFAULT_SCHEDULE), ['U1', 'cardio', 'rest', 'L1', 'cardio', 'U2', 'L2']);
  assert.equal(DEFAULT_SCHEDULE.filter(x => x.type === 'lift').length, 4);
  assert.equal(DEFAULT_SCHEDULE[2].type, 'rest', 'Tuesday always rest');
  assert.equal(DEFAULT_SCHEDULE[0].type, 'lift', "Sunday's step walk is gone: Sunday is Upper A");
  assert.equal(DEFAULT_SCHEDULE.filter(x => x.type === 'steps').length, 0, 'Thursday is Zone 2 cardio, no step-walk day');
  assert.equal(DEFAULT_SCHEDULE.filter(x => x.type === 'cardio').length, 2, 'Mon and Thu are Zone 2 cardio');
  assert.deepEqual(typesOf(LEGACY_SCHEDULE), ['steps', 'U1', 'rest', 'L1', 'steps', 'U2', 'L2'], 'old week kept for the tester and the migration');
  // no upper body on back-to-back days (Sat→Sun and Sun→Mon included)
  for (let i = 0; i < 7; i++) {
    const a = DEFAULT_SCHEDULE[i], b = DEFAULT_SCHEDULE[(i + 1) % 7];
    assert.ok(!(a.type === 'lift' && b.type === 'lift' && /^U/.test(a.workout) && /^U/.test(b.workout)), `upper on back-to-back days ${i}`);
  }
});

test('Upper A keeps the same exercises, progression and rest times; first-lift rest stays ≥ 150 s', () => {
  const u1 = PROGRAM.workouts.find(w => w.id === 'U1');
  assert.deepEqual(u1.exercises.map(x => [x.ex, x.sets]), [['bench_press', 4], ['chest_supported_row', 3], ['seated_db_shoulder_press', 3], ['lat_pulldown', 3], ['cable_triceps_pushdown', 3], ['db_curl', 3]]);
  assert.ok(DEFAULT_REST.first >= 150);
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(i === 0 && !isGeneratedPlan\(\)\) return Math\.max\(150, e\.rest \|\| 0, r\.first \|\| 0\)/);
  store.resetAll();
  assert.equal(L.workoutById('U1', d(2026, 12, 20)).name, 'Upper A');
});

test('split guards accept Fri UB → Sat LB → Sun UA → Mon cardio; Tuesday stays rest', () => {
  const R = planRules(true);
  assert.equal(R.maxLiftDaysInARow, 3, 'cardio week: three lift days can run in a row, never four');
  assert.deepEqual(R.noLiftDays, [2]);
  // Sun Dec 20 after Fri Dec 18 + Sat Dec 19 lifts
  assert.equal(liftGuard('2026-12-20', ['2026-12-18', '2026-12-19'], R).ok, true, 'Sat Lower B then Sun Upper A is fine');
  // a 4th lift day in a row is blocked (Mon Dec 21 is cardio anyway); Tuesday is blocked
  assert.equal(liftGuard('2026-12-21', ['2026-12-18', '2026-12-19', '2026-12-20'], R).ok, false);
  assert.equal(liftGuard('2026-12-22', [], R).key, 'tuesday');
  assert.equal(liftGuard('2026-12-21', ['2026-12-19', '2026-12-20'], R).ok, true, 'Mon after Sat+Sun lifts: still allowed (cardio day)');
  // the old rule (tester, built plans) is unchanged
  assert.equal(planRules(false).maxLiftDaysInARow, 2);
  assert.equal(liftGuard('2026-12-20', ['2026-12-18', '2026-12-19'], planRules(false)).ok, false);
});

test('migration: an untouched old default becomes the new week (+ streak target 4 → 5); a custom week is left alone', () => {
  const base = reset();
  const old = clone(base); old.settings.schedule = clone(LEGACY_SCHEDULE); delete old.settings.cardioWeek; old.settings.weeklyTarget = 4;
  store.replaceState(old);
  assert.deepEqual(typesOf(store.state.settings.schedule), ['U1', 'cardio', 'rest', 'L1', 'cardio', 'U2', 'L2']);
  assert.equal(store.state.settings.weeklyTarget, 5);
  assert.deepEqual(store.state.settings.weeklyTargetBefore, { date: '2026-12-14', target: 4 });
  assert.equal(store.state.settings.cardioWeek, true);
  // custom week (Wed → class) stays exactly as saved
  const custom = clone(base); custom.settings.schedule = clone(LEGACY_SCHEDULE); custom.settings.schedule[3] = { type: 'class' }; delete custom.settings.cardioWeek; custom.settings.weeklyTarget = 4;
  store.replaceState(custom);
  assert.deepEqual(typesOf(store.state.settings.schedule), ['steps', 'U1', 'rest', 'class', 'steps', 'U2', 'L2']);
  assert.equal(store.state.settings.weeklyTarget, 4); assert.equal(store.state.settings.weeklyTargetBefore, undefined);
  assert.equal(L.scheduleFor(d(2026, 12, 14)).type, 'lift', 'a custom week is never date-shifted');
  // a custom streak target survives the migration
  const t3 = clone(base); t3.settings.schedule = clone(LEGACY_SCHEDULE); delete t3.settings.cardioWeek; t3.settings.weeklyTarget = 3;
  store.replaceState(t3);
  assert.equal(store.state.settings.weeklyTarget, 3); assert.deepEqual(typesOf(store.state.settings.schedule), ['U1', 'cardio', 'rest', 'L1', 'cardio', 'U2', 'L2']);
  // runs once: a week he sets back to the old default by hand is not migrated again
  const again = clone(store.state); again.settings.schedule = clone(LEGACY_SCHEDULE);
  store.replaceState(again);
  assert.deepEqual(typesOf(store.state.settings.schedule), ['steps', 'U1', 'rest', 'L1', 'steps', 'U2', 'L2']);
  // fresh installs start on the new week
  reset();
  assert.deepEqual(typesOf(store.state.settings.schedule), ['U1', 'cardio', 'rest', 'L1', 'cardio', 'U2', 'L2']);
  assert.equal(store.state.settings.weeklyTarget, 5);
  // import round trip keeps it
  const dump = clone(store.state); store.replaceState(clone(dump));
  assert.deepEqual(clone(store.state), dump);
});

test('Dec 14 is cardio; Sun Dec 20 is Upper A; Mon Dec 21 is cardio; before Dec 14 the old week applies', () => {
  reset();
  assert.equal(L.scheduleFor(d(2026, 12, 14)).type, 'cardio');
  assert.equal(L.scheduleFor(d(2026, 12, 13)).type, 'steps', 'Sun Dec 13 was a step walk');
  assert.deepEqual(L.scheduleFor(d(2026, 12, 7)), { type: 'lift', workout: 'U1' }, 'Mon Dec 7 was Upper A (history, check-ins)');
  assert.deepEqual(L.scheduleFor(d(2026, 12, 20)), { type: 'lift', workout: 'U1' });
  assert.equal(L.scheduleFor(d(2026, 12, 21)).type, 'cardio');
  assert.equal(L.scheduleFor(d(2026, 12, 15)).type, 'rest');
  assert.deepEqual(L.scheduleFor(d(2026, 12, 16)), { type: 'lift', workout: 'L1' });
  assert.equal(L.scheduleFor(d(2026, 12, 17)).type, 'cardio');
  assert.deepEqual(L.scheduleFor(d(2026, 12, 18)), { type: 'lift', workout: 'U2' });
  assert.deepEqual(L.scheduleFor(d(2026, 12, 19)), { type: 'lift', workout: 'L2' });
});

const week2 = (extra = []) => {
  const s = reset();
  s.sessions.push(sess('a', '2026-12-09', 'L1'), sess('b', '2026-12-11', 'U2'), sess('c', '2026-12-12', 'L2'), ...extra);
  return s;
};
test('Dec 14 rule: Upper A not logged → week 2 has 3 lifts, nothing made up, no Upper A nag until Sun Dec 20', () => {
  week2();
  assert.equal(L.nextInRotation(d(2026, 12, 16)).id, 'L1', 'Wed shows Lower A, not a make-up Upper A');
  assert.equal(L.nextInRotation(d(2026, 12, 19)).id, 'L1', 'still no Upper A on Sat if Lower A was skipped');
  store.state.sessions.push(sess('d', '2026-12-16', 'L1'));
  assert.equal(L.nextInRotation(d(2026, 12, 18)).id, 'U2');
  store.state.sessions.push(sess('e', '2026-12-18', 'U2'));
  assert.equal(L.nextInRotation(d(2026, 12, 19)).id, 'L2');
  store.state.sessions.push(sess('f', '2026-12-19', 'L2'));
  assert.equal(L.nextInRotation(d(2026, 12, 20)).id, 'U1', 'Sun Dec 20: Upper A is back');
  assert.equal(L.scheduleFor(d(2026, 12, 20)).workout, 'U1');
});
test('Dec 14 rule: Upper A logged on Dec 14 is kept and counts for week 2', () => {
  week2([sess('u', '2026-12-14', 'U1')]);
  assert.equal(L.doneSessions().filter(s => s.date === '2026-12-14').length, 1, 'kept');
  assert.equal(L.nextInRotation(d(2026, 12, 16)).id, 'L1', 'rotation carries on: Upper A done → Lower A');
  const days = L.trainingDays(); assert.ok(days.has('2026-12-14'), 'counts as a training day for the week');
  // and the next Upper A is still Sun Dec 20 (after Lower B)
  store.state.sessions.push(sess('v', '2026-12-16', 'L1'), sess('w', '2026-12-18', 'U2'), sess('x', '2026-12-19', 'L2'));
  assert.equal(L.nextInRotation(d(2026, 12, 20)).id, 'U1');
});

test('12-month plan unchanged: phases, waves, P2 start, week 54, Jan 10–16 deload with Upper A on Sun Jan 10', () => {
  assert.equal(P.PLAN_START, '2026-12-06');
  assert.equal(P.TOTAL_WEEKS, 54);
  const waves = P.planWaves([]);
  assert.equal(waves[0].deloadFrom, '2027-01-10'); assert.equal(waves[0].deloadTo, '2027-01-16'); assert.equal(waves[1].start, '2027-01-17');
  assert.equal(waves[waves.length - 1].end, '2027-12-18');
  assert.equal(waves[1].deloadFrom, '2027-02-21'); assert.equal(waves[2].deloadFrom, '2027-04-04'); assert.equal(waves[3].start, '2027-04-11');
  assert.equal(waves[3].deloadFrom, '2027-05-16'); assert.equal(waves[5].start, '2027-07-04'); assert.equal(waves[7].start, '2027-09-26');
  assert.equal(P.planPosition('2027-01-10').deload, true); assert.equal(P.planPosition('2027-01-09').deload, false);
  assert.equal(P.planPosition('2027-01-17').phase, 2); assert.equal(P.planPosition('2027-12-18').planWeek, 54);
  reset().sessions.push(sess('first', '2026-12-09', 'L1'));
  const jan10 = new Date(2027, 0, 10, 9);
  assert.equal(jan10.getDay(), 0, 'Jan 10 2027 is a Sunday');
  assert.deepEqual(L.scheduleFor(jan10), { type: 'lift', workout: 'U1' }, 'Upper A deload falls on Sun Jan 10');
  assert.equal(L.programWeek(jan10).deload, true);
  assert.equal(L.workoutById('U1', jan10).name, 'Upper A');
  assert.equal(L.scheduleFor(new Date(2027, 0, 11)).type, 'cardio');
  assert.equal(L.programWeek(new Date(2027, 0, 11)).deload, true, 'Mon Jan 11 cardio is a deload cardio');
  // Upper A is on Sunday in every phase
  for (const date of [new Date(2027, 0, 24), new Date(2027, 3, 18), new Date(2027, 6, 11), new Date(2027, 9, 3)]) {
    assert.equal(date.getDay(), 0); assert.equal(L.scheduleFor(date).workout, 'U1');
    assert.equal(L.currentWorkouts(date).find(w => w.id === 'U1').name, 'Upper A');
  }
  assert.ok(PHASE_WORKOUTS[2].some(w => w.id === 'U1'));
});

test('cardio plan: 35–45 min, 113–132 bpm, alert above 135; deload 25–30 min under 125; bad day 20 min', () => {
  const n = cardioPlan({});
  assert.deepEqual([n.minLo, n.minHi, n.minText, n.hrText, n.hrCap, n.effort], [35, 45, '35–45 min', '113–132 bpm', 135, 'Zone 2']);
  assert.equal(CARDIO.maxHr, 188);
  assert.ok(Math.abs(CARDIO.normal.hrLo - 0.6 * 188) < 1 && Math.abs(CARDIO.normal.hrHi - 0.7 * 188) < 1, '60–70% of 188');
  const dl = cardioPlan({ deload: true });
  assert.deepEqual([dl.minLo, dl.minHi, dl.minText, dl.hrText, dl.hrCap, dl.effort], [25, 30, '25–30 min', 'Under 125 bpm', 125, 'Easy']);
  const bad = cardioPlan({ bad: true });
  assert.deepEqual([bad.minText, bad.target, bad.effort], ['20 min', 20, 'Easy']);
  assert.deepEqual(CARDIO.types.map(t => t.id), ['incline_walk', 'bike', 'elliptical']);
});

test('cardio counts as complete at 20 min or more; record keeps type, minutes and optional average heart rate', () => {
  assert.equal(CARDIO.doneMin, 20);
  assert.equal(cardioDone({ min: 19 }), false); assert.equal(cardioDone({ min: 19.9 }), false);
  assert.equal(cardioDone({ min: 20 }), true); assert.equal(cardioDone({ min: 45 }), true);
  assert.equal(cardioDone(null), false); assert.equal(cardioDone(undefined), false); assert.equal(cardioDone({}), false);
  const r = cardioRecord({ type: 'bike', min: '38', avgHr: '124', sauna: true }, new Date(2026, 11, 21, 7));
  assert.deepEqual([r.type, r.min, r.avgHr, r.bad, r.sauna], ['bike', 38, 124, false, true]);
  assert.equal(cardioRecord({ min: 30 }).avgHr, null, 'heart rate is optional');
  assert.equal(cardioRecord({ min: 30, avgHr: 999 }).avgHr, null); assert.equal(cardioRecord({ min: -5 }).min, 0);
  assert.equal(cardioRecord({ type: 'nonsense', min: 30 }).type, 'incline_walk');
  assert.deepEqual([cardioRecord({ bad: true, min: 20 }).type, cardioRecord({ bad: true, min: 20 }).bad], ['walk', true], 'bad day = easy walk');
  assert.match(hrNote(120), /Zone 2/); assert.match(hrNote(140), /135/); assert.match(hrNote(120, { deload: true }), /Easy/); assert.equal(hrNote(''), '');
});

test('a completed cardio day counts toward the weekly streak; under 20 min does not', () => {
  const s = reset(); s.settings.weeklyTarget = 2; delete s.settings.weeklyTargetBefore;
  const ymd = x => store.ymd(x); const lastMon = store.addDays(store.mondayOf(new Date()), -7);
  s.sessions.push(sess('1', ymd(lastMon), 'U1'));
  s.daily[ymd(store.addDays(lastMon, 1))] = { cardio: { type: 'bike', min: 19 } };
  assert.equal(L.streak().weeks, 0, '19 min is not a training day');
  s.daily[ymd(store.addDays(lastMon, 1))] = { cardio: { type: 'bike', min: 20 } };
  assert.equal(L.streak().weeks, 1, '20 min counts');
  assert.ok(L.trainingDays().has(ymd(store.addDays(lastMon, 1))));
  // milestones use the same rule
  const st = { sessions: [sess('1', '2026-12-21', 'L1')], daily: { '2026-12-22': { cardio: { min: 25 } } }, settings: { weeklyTarget: 2 } };
  assert.equal(weekRuns(st, '2026-12-27').weeks[0].done, true);
  st.daily['2026-12-22'].cardio.min = 10;
  assert.equal(weekRuns(st, '2026-12-27').weeks[0].done, false);
});

test('streak target: weeks before the cardio week keep the old target of 4; from Dec 14 it is 5', () => {
  const set = { weeklyTarget: 5, weeklyTargetBefore: { date: '2026-12-14', target: 4 } };
  assert.equal(weekTarget(set, '2026-12-07'), 4); assert.equal(weekTarget(set, '2026-12-14'), 5);
  assert.equal(weekTarget({ weeklyTarget: 3 }, '2026-12-07'), 3);
  const st = { sessions: ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((x, i) => sess('s' + i, x, 'U1')), daily: {}, settings: set };
  assert.equal(weekRuns(st, '2026-12-13').weeks[0].done, true, 'a 4-day week before Dec 14 still earns the streak');
});

test('cardio shows in the weekly check-in', () => {
  const s = reset();
  s.daily['2026-12-21'] = { cardio: { type: 'elliptical', min: 40, avgHr: 125 } };
  const c = buildCheckIn(new Date(2026, 11, 28));
  assert.match(c.text, /CARDIO: 1 done \/ 2 planned · 40 min/);
  assert.match(c.text, /Elliptical · 40 min · avg HR 125/);
  assert.match(c.text, /SESSIONS: 0 done \/ 4 planned/, 'four lifts planned: Sun UA, Wed LA, Fri UB, Sat LB');
  const old = buildCheckIn(new Date(2026, 11, 14)); // week Dec 7–13 used the old week: Mon UA, Wed LA, Fri UB, Sat LB
  assert.match(old.text, /SESSIONS: 0 done \/ 4 planned/);
  assert.doesNotMatch(old.text, /CARDIO:/);
});

test('rescan stays Mon Dec 21 and says: morning, fasted, before cardio', () => {
  assert.equal(P.rescanDue([], new Date(2026, 11, 14)).next, '2026-12-21');
  assert.equal(P.RESCAN_FROM, '2026-12-21');
  assert.equal(new Date(2026, 11, 21).getDay(), 1);
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /Monday morning, fasted, after the bathroom, before eating\$\{FEATURES\.cardio && periodized\(new Date\(\)\) \? ' and before cardio' : ''\}/);
  assert.match(app, /Renpho rescan day\.<\/b> Scan first thing in the morning, fasted/);
});

test('food targets are unchanged', () => {
  assert.deepEqual([DEFAULT_TARGETS.kcal, DEFAULT_TARGETS.protein, DEFAULT_TARGETS.fat, DEFAULT_TARGETS.carbs], [1800, 210, 55, 125]);
});

test('tester edition keeps the old cycle; demo mode names nobody on the cardio card', () => {
  const tester = readFileSync(new URL('../scripts/tester/edition.js', import.meta.url), 'utf8');
  assert.doesNotMatch(tester, /cardio/);
  const store_ = readFileSync(new URL('../src/store.js', import.meta.url), 'utf8');
  assert.match(store_, /FEATURES\.cardio \? DEFAULT_SCHEDULE : LEGACY_SCHEDULE/);
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const a = app.indexOf('function cardioCard'), b = app.indexOf('function classLink');
  const card = app.slice(a, b);
  assert.ok(card.length > 1000);
  assert.doesNotMatch(card, /Brooke|Marquan|tirzepatide|prescriber|COPY\.coachName|COPY\.userName/);
  assert.match(card, /Talk test/); assert.match(card, /full sentences/); assert.match(card, /Stop\. Sit\. Sip fluids/); assert.match(card, /electrolytes/);
  assert.match(card, /can’t read your heart rate live/, "no fake live heart rate");
  // source of the cardio module itself
  assert.doesNotMatch(readFileSync(new URL('../src/cardio.js', import.meta.url), 'utf8'), /Brooke|Marquan|tirzepatide/);
});

test('recovery map ignores cardio (no muscle load) and a cardio day does not break the readiness / deload logic', () => {
  const s = reset();
  s.daily[store.ymd(new Date())] = { cardio: { type: 'bike', min: 40 } };
  assert.deepEqual(L.recovery(), {});
  assert.doesNotThrow(() => L.deloadPrompt(new Date()));
  assert.doesNotThrow(() => L.programWeek(new Date()));
  assert.equal(L.doneSessions().length, 0, 'cardio is never a lift session');
});
