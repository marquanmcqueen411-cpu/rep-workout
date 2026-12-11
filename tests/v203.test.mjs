// v2.0.3: week 1 starts with the first logged lift if nothing has been recorded yet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../src/store.js';
import { FEATURES } from '../src/edition.js';
FEATURES.periodized = false; // these tests cover the pre-v2.11 cycle logic
import * as L from '../src/logic.js';
import { weekOf } from '../src/progression.js';
import { nextRescan } from '../src/renpho.js';
import { buildCheckIn } from '../src/checkin.js';

const sess = (date, o = {}) => ({
  id: 's' + date, workoutId: 'U1', workoutName: 'Upper A', date, start: date + 'T18:00:00.000Z', status: 'done',
  exercises: [{ exId: 'bench_press', reps: [6, 8], sets: [{ weight: 185, reps: 8 }] }], ...o,
});

test('no lifts + a past cycleStart (Nov 23): treated as not started, week 1, Upper A, no deload', () => {
  store.resetAll();
  store.state.settings.cycleStart = '2026-11-23';
  store.state.settings.earlyDeload = { from: '2026-11-24', reason: 'stale' };
  store.state.sessions = [];
  store.state.daily['2026-11-26'] = { sleep: 4, dizzy: true };
  for (const day of [27, 28]) {
    const pw = L.programWeek(new Date(2026, 10, day, 18));
    assert.equal(pw.notStarted, true, `Nov ${day} notStarted`);
    assert.equal(pw.waitingFirst, true);
    assert.equal(pw.week, 1);
    assert.equal(pw.deload, false);
    assert.equal(pw.early, false);
    assert.equal(L.deloadPrompt(new Date(2026, 10, day, 18)), null);
  }
  assert.equal(L.nextInRotation().name, 'Upper A');
  const c = buildCheckIn(new Date(2026, 10, 27, 9));
  assert.match(c.text, /week 1 starts with your first workout/);
  assert.doesNotMatch(c.text, /Plan starts Mon Nov 23|plan starts 2026-11-23|week 0|Deload check/);
  store.resetAll();
});

test('future cycleStart is still shown as a countdown until the first lift', () => {
  store.resetAll();
  store.state.settings.cycleStart = '2026-12-07';
  store.state.sessions = [];
  const pw = L.programWeek(new Date(2026, 10, 27, 10));
  assert.equal(pw.notStarted, true);
  assert.equal(pw.startsOn, '2026-12-07');
  assert.ok(pw.daysToStart > 0);
  assert.equal(pw.deload, false);
  store.resetAll();
});

test('first logged set sets cycleStart to that local day; later lifts never change it', () => {
  store.resetAll();
  store.state.settings.cycleStart = '2026-11-23';
  assert.equal(store.maybeStartCycle(store.state, '2026-11-28'), true);
  assert.equal(store.state.settings.cycleStart, '2026-11-28');
  assert.equal(store.maybeStartCycle(store.state, '2026-11-28'), false, 'idempotent');
  store.state.sessions.push(sess('2026-11-28'));
  store.state.settings.cycleStart = '2026-11-28';
  assert.equal(store.hasLoggedLifts(), true);
  assert.equal(store.maybeStartCycle(store.state, '2026-11-30'), false, 'real lifts: never auto-change');
  assert.equal(store.state.settings.cycleStart, '2026-11-28');
  const pw = L.programWeek(new Date(2026, 10, 28, 18));
  assert.equal(pw.notStarted, false);
  assert.equal(pw.waitingFirst, undefined);
  assert.deepEqual([pw.week, pw.cycle, pw.deload], [1, 1, false]);
  // week 6 deload + cycle 2 follow from Nov 28 (Monday-aligned: week 6 starts Dec 28)
  const w6 = weekOf('2026-11-28', new Date(2026, 11, 28), 6, 6, true);
  assert.deepEqual([w6.week, w6.deload], [6, true]);
  assert.equal(weekOf('2026-11-28', new Date(2027, 0, 4), 6, 6, true).week, 1);
  const bw = [{ date: '2026-11-13', lb: 256, bf: 39.6, baseline: true }];
  assert.equal(nextRescan(bw, '2026-11-28').next, '2026-12-28');
  store.resetAll();
});

test('a manually set past cycleStart is overridden the same way when nothing is logged', () => {
  store.resetAll();
  store.state.settings.cycleStart = '2026-10-05';
  assert.equal(store.maybeStartCycle(store.state, new Date(2026, 10, 28, 10)), true);
  assert.equal(store.state.settings.cycleStart, '2026-11-28');
  store.resetAll();
});

test('empty sessions (no sets) do not start the cycle or count as lifts', () => {
  store.resetAll();
  store.state.settings.cycleStart = '2026-11-23';
  store.state.sessions = [sess('2026-11-27', { exercises: [{ exId: 'bench_press', reps: [6, 8], sets: [] }] })];
  assert.equal(store.hasLoggedLifts(), false);
  assert.equal(L.programWeek(new Date(2026, 10, 27, 18)).notStarted, true);
  assert.equal(store.maybeStartCycle(store.state, '2026-11-28'), true);
  store.resetAll();
});

test('fresh iPhone install: baseline is seeded, cycleStart is not stuck on Nov 23', () => {
  store.resetAll();
  const s = store.state;
  const b = s.bodyweight.find(x => x.date === '2026-11-13');
  assert.ok(b && b.baseline && b.lb === 256 && b.bf === 39.6 && b.visceral === 21);
  assert.equal(L.programWeek(new Date(2026, 10, 27)).notStarted, true);
  assert.equal(L.nextInRotation().name, 'Upper A');
  assert.equal(store.maybeStartCycle(s, '2026-11-28'), true, 'a default of this week\'s Monday still yields to the first lift');
  assert.equal(s.settings.cycleStart, '2026-11-28');
  store.resetAll();
});

test('copy, iOS PWA tags, and cache version', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(app, /Week 1 starts with your first workout/);
  assert.match(app, /maybeStartCycle\(state, a\.date/);
  assert.match(app, /APP_VERSION = .2\.12\.0./);
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.match(html, /apple-mobile-web-app-title" content="Forge"/);
  assert.match(html, /apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(html, /apple-touch-icon" sizes="180x180" href="icons\/icon-180-v232\.png"/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(css, /safe-area-inset-top/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(sw, /rep-v2\.12\.0/);
  assert.match(sw, /icon-180-v232\.png/);
});
