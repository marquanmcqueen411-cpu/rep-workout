import test from 'node:test';
import assert from 'node:assert/strict';
import { night, nights, sleepSummary, scoreQuality, stagesOf, fmtHours, fmtMin, addDaysYmd, STAGES } from '../src/sleep.js';
import { sleepStageFields } from '../src/garmin.js';
import { parseAutoDoc } from '../src/garmin-auto.js';

const st = (daily = {}, garminDays = []) => ({ daily, garminDays });

test('sleep: Garmin score bands', () => {
  assert.equal(scoreQuality(95).label, 'Excellent'); assert.equal(scoreQuality(90).label, 'Excellent');
  assert.equal(scoreQuality(89).label, 'Good'); assert.equal(scoreQuality(80).label, 'Good');
  assert.equal(scoreQuality(79).label, 'Fair'); assert.equal(scoreQuality(60).label, 'Fair');
  assert.equal(scoreQuality(59).label, 'Poor'); assert.equal(scoreQuality(null), null); assert.equal(scoreQuality(NaN), null);
});

test('sleep: no data → no numbers invented', () => {
  const n = night(st(), '2026-12-10');
  assert.deepEqual([n.hours, n.score, n.rhr, n.stages, n.quality, n.source], [null, null, null, null, null, null]);
  const s = sleepSummary(nights(st(), '2026-12-10', 7));
  assert.deepEqual(s, { nights: 0, avgHours: null, avgScore: null, avgRhr: null, under6: 0, inGoal: 0 });
});

test('sleep: typed hours win over Garmin; score/RHR/stages only from Garmin', () => {
  const g = { date: '2026-12-10', sleepH: 7.0, sleepScore: 81, rhr: 58, deepS: 5400, lightS: 14400, remS: 5400, awakeS: 1800 };
  let n = night(st({ '2026-12-10': { sleep: 6.5 } }, [g]), '2026-12-10');
  assert.equal(n.hours, 6.5); assert.equal(n.source, 'typed'); assert.equal(n.garminHours, 7); assert.equal(n.score, 81); assert.equal(n.rhr, 58);
  n = night(st({ '2026-12-10': { sleep: 7.0 } }, [g]), '2026-12-10');
  assert.equal(n.source, 'garmin');
  n = night(st({}, [g]), '2026-12-10');
  assert.equal(n.hours, 7); assert.equal(n.quality.label, 'Good');
  assert.equal(n.stages.deep, 90); assert.equal(n.stages.light, 240); assert.equal(n.stages.rem, 90); assert.equal(n.stages.awake, 30);
  assert.equal(n.stages.sleepMin, 420, 'awake is not sleep'); assert.equal(n.stages.totalMin, 450);
  const pct = Object.values(n.stages.pct).reduce((a, b) => a + b, 0); assert.ok(Math.abs(pct - 1) < 1e-9);
  n = night(st({ '2026-12-10': { sleep: 7.5 } }), '2026-12-10');
  assert.equal(n.score, null); assert.equal(n.stages, null); assert.equal(n.source, 'typed');
});

test('sleep: stages need real data; 7-night window and summary', () => {
  assert.equal(stagesOf(null), null); assert.equal(stagesOf({ sleepH: 7 }), null); assert.equal(stagesOf({ deepS: 60 }), null);
  const daily = {}; [7.5, 5.5, 8, null, 6.2, 9.5, 5.9].forEach((h, i) => { if (h != null) daily[addDaysYmd('2026-12-10', -i)] = { sleep: h }; });
  const list = nights(st(daily, [{ date: '2026-12-10', sleepScore: 80, rhr: 60 }, { date: '2026-12-09', sleepScore: 50, rhr: 64 }]), '2026-12-10', 7);
  assert.equal(list.length, 7); assert.equal(list[0].date, '2026-12-04'); assert.equal(list[6].date, '2026-12-10');
  const s = sleepSummary(list);
  assert.equal(s.nights, 6); assert.equal(s.avgHours, 7.1); assert.equal(s.avgScore, 65); assert.equal(s.avgRhr, 62); assert.equal(s.under6, 2); assert.equal(s.inGoal, 2);
});

test('sleep: formatting and stage order', () => {
  assert.equal(fmtHours(7.6), '7h 36m'); assert.equal(fmtHours(8), '8h'); assert.equal(fmtHours(null), '—'); assert.equal(fmtMin(90), '1h 30m');
  assert.equal(addDaysYmd('2026-12-31', 1), '2027-01-01'); assert.equal(addDaysYmd('2026-03-08', 1), '2026-03-09');
  assert.deepEqual(STAGES.map(s => s[0]), ['deep', 'light', 'rem', 'awake']);
});

test('garmin stages: validated in the file import and in garmin.json', () => {
  assert.deepEqual(sleepStageFields({ deepSleepSeconds: 5400, lightSleepSeconds: 14400, remSleepSeconds: 5400, awakeSleepSeconds: 600 }), { deepS: 5400, lightS: 14400, remS: 5400, awakeS: 600 });
  assert.deepEqual(sleepStageFields({ deepSleepSeconds: 60 }), {}, 'under 30 min of sleep stages → none');
  assert.deepEqual(sleepStageFields({ deepSleepSeconds: 5400, lightSleepSeconds: 'x', remSleepSeconds: -5, awakeSleepSeconds: 1e9 }), { deepS: 5400 });
  const doc = parseAutoDoc({ v: 1, days: { '2026-12-10': { sleepH: 7, deepS: 5400, lightS: 'bad', remS: -1, awakeS: 999999 } } });
  assert.deepEqual(doc.parsed.days['2026-12-10'], { sleepH: 7, deepS: 5400 });
});
