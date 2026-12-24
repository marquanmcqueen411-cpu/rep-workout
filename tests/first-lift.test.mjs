import { test } from 'node:test';
import assert from 'node:assert/strict';
import { state, resetAll, parseYmd } from '../src/store.js';
import { programWeek, gateNow, deloadPrompt } from '../src/logic.js';

const week = day => programWeek(parseYmd(day));
const lift = date => ({ date, id: date, status: 'done', workoutId: 'U1',
  exercises: [{ exId: 'bench_press', sets: [{ weight: 100, reps: 6 }] }] });

test('empty plan stays in week 1 without deload, including after the original end date', () => {
  resetAll();
  state.daily['2027-01-10'] = { cardio: { min: 35 }, steps: 9400 };
  state.sessions = [lift('2026-12-03'), { ...lift('2027-01-03'), exercises: [] },
    { ...lift('2027-01-04'), status: 'active' }, lift('2029-01-02')];
  state.settings.deloadLog = [{ from: '2026-12-24' }];
  for (const day of ['2027-01-10', '2028-01-01']) {
    const p = week(day);
    assert.equal(p.week, 1);
    assert.equal(p.pos.phase, 1);
    assert.equal(p.waitingFirst, true);
    assert.equal(p.deload, false);
    assert.equal(deloadPrompt(parseYmd(day)), null);
  }
});

test('first lift anchors Sunday weeks, phase dates and deload even across missed weeks', () => {
  resetAll();
  state.sessions = [lift('2027-01-23'), { ...lift('2027-01-13'), status: 'ended' }];
  assert.equal(week('2027-01-12').waitingFirst, true);
  const first = week('2027-01-13');
  assert.equal(first.startsOn, '2027-01-13');
  assert.equal(first.pos.phaseStart, '2027-01-10');
  assert.equal(first.pos.deloadFrom, '2027-02-14');
  assert.equal(week('2027-01-16').week, 1);
  assert.equal(week('2027-01-17').week, 2);
  assert.equal(week('2027-02-14').deload, true);
  assert.equal(week('2027-02-21').pos.phase, 2);
  assert.equal(gateNow(parseYmd('2027-03-01')).from, '2027-02-21');
});

test('deleting the only workout resets the plan, then a later lift starts a fresh wave', () => {
  resetAll();
  state.sessions = [lift('2026-12-09')];
  state.settings.deloadLog = [{ from: '2026-12-20' }];
  assert.equal(week('2027-01-03').week, 8);
  state.sessions = [];
  assert.equal(week('2027-01-03').week, 1);
  state.sessions.push(lift('2027-02-03'));
  assert.equal(week('2027-02-03').pos.deloadFrom, '2027-03-07');
  assert.equal(week('2027-03-14').week, 7);
});
