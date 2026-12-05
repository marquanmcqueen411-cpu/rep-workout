// v2.7.0: Garmin import × plans. Garmin activities never touch rotation, progression, deload, guards or the plan,
// whether Coach Brooke's plan or a built plan is active; both go through gist sync.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as store from '../src/store.js';
import { isGeneratedPlan } from '../src/program.js';
import * as L from '../src/logic.js';
import { liftGuard } from '../src/adaptive.js';
import { planRules } from '../src/program.js';
import { generatePlan } from '../src/plan-generator.js';
import { parseGarminFiles, planImport, applyImport } from '../src/garmin.js';
import { flatten, unflatten, toDoc, merge, recsOf, stampsOf } from '../src/sync.js';

const FX = new URL('./fixtures/garmin/', import.meta.url);
const file = n => new File([readFileSync(new URL(n, FX))], n);
const BUILT = generatePlan({ goal: 'muscle', experience: 'novice', days: 4, minutes: 60, equipment: 'gym' });

function seed(st) {
  const w = st.program.workouts[0];
  st.sessions = [{ id: 'seed-1', date: '2026-12-01', start: '2026-12-01T18:00:00.000Z', end: '2026-12-01T19:00:00.000Z', status: 'done', workoutId: w.id, workoutName: w.name, week: 1, cycle: 1, deload: false, badDay: false,
    exercises: [{ exId: w.exercises[0].ex, reps: w.exercises[0].reps, sets: Array.from({ length: 3 }, () => ({ weight: 100, reps: w.exercises[0].reps[1], rir: 2 })) }] }];
}
const engine = () => {
  const n = L.nextInRotation('2026-12-05'); const slot = n.exercises[0];
  return JSON.stringify({ next: n.id, sug: L.suggest(slot), hist: L.engineHistory(slot.ex), done: L.doneSessions().map(s => s.id), prog: store.state.program.id, sched: store.state.settings.schedule,
    guard: liftGuard('2026-12-05', L.doneSessions().map(s => s.date), planRules()), pw: L.programWeek(new Date('2026-12-05T12:00:00-08:00')) });
};

for (const which of ['Coach Brooke’s plan', 'a built plan']) {
  test(`Garmin import with ${which}: rotation, targets, history, guards, week and the plan are unchanged; activities are not workouts`, async () => {
    const snap = JSON.parse(JSON.stringify(store.state));
    try {
      if (which === 'a built plan') { store.adoptPlan(BUILT); assert.equal(isGeneratedPlan(), true); } else assert.equal(isGeneratedPlan(), false);
      seed(store.state); store.state.activities = []; store.state.garminDays = [];
      const before = engine();
      const parsed = await parseGarminFiles([file('account-export.zip'), file('Activities.csv'), file('weight-garmin.csv')]);
      const plan = planImport(store.state, parsed);
      const done = applyImport(store.state, plan, []);
      assert.ok(done.activities >= 4);
      const strength = store.state.activities.find(a => a.kind === 'strength');
      assert.ok(strength && strength.date === '2026-12-02', 'a Garmin strength session named "Upper A" is stored as an activity');
      assert.equal(engine(), before, 'engine output identical after import');
      assert.equal(store.state.sessions.length, 1, 'no Forge workout created');
      assert.ok(!store.state.sessions.some(s => s.src === 'garmin' || /^g\d/.test(s.id)));
      assert.equal(isGeneratedPlan(), which === 'a built plan');
      // clearing Garmin data also leaves everything else alone
      store.state.activities = []; store.state.garminDays = [];
      assert.equal(engine(), before);
    } finally { store.replaceState(snap); }
  });

  test(`Garmin data syncs between phones with ${which}; plan and sessions survive the merge`, async () => {
    const snap = JSON.parse(JSON.stringify(store.state));
    try {
      if (which === 'a built plan') store.adoptPlan(BUILT);
      seed(store.state); store.state.activities = []; store.state.garminDays = [];
      const parsed = await parseGarminFiles([file('account-export.zip'), file('Activities.csv')]);
      applyImport(store.state, planImport(store.state, parsed), []);
      const A = JSON.parse(JSON.stringify(store.state));
      const B = JSON.parse(JSON.stringify(store.state)); B.activities = []; B.garminDays = []; B.sessions = [];
      const docA = toDoc(flatten(A), { hashes: {}, stamps: {}, tombs: {} }, A);
      const docB = toDoc(flatten(B), { hashes: {}, stamps: {}, tombs: {} }, B);
      const out = unflatten(recsOf(merge(docB, docA)), B, stampsOf(merge(docB, docA)));
      assert.equal(out.activities.length, A.activities.length); assert.equal(out.garminDays.length, A.garminDays.length);
      assert.equal(out.sessions.length, 1); assert.equal(out.program.id, A.program.id); assert.equal(!!out.program.generated, which === 'a built plan');
    } finally { store.replaceState(snap); }
  });
}

test('tester edition: Garmin code and fixtures add no Brooke / medication wording to the tester bundle', () => {
  for (const f of ['src/garmin.js', 'src/garmin-ui.js', 'src/garmin-auto.js']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /\b(tirzepatide|medication|Marquan|Brooke|Fernholt)\b|prescriber/i, f);
  }
});

test('v2.7.0 auto-sync ships, but no unofficial clients or committed secrets', () => {
  const root = new URL('../', import.meta.url);
  assert.ok(readdirSync(new URL('.github/workflows/', root)).includes('garmin-sync.yml'));
  assert.ok(readdirSync(root).includes('src') && readdirSync(new URL('src/', root)).includes('garmin-auto.js'));
  const app = readFileSync(new URL('src/app.js', root), 'utf8') + readFileSync(new URL('src/sync-client.js', root), 'utf8');
  assert.match(app, /garmin-auto/);
  assert.doesNotMatch(app, /garth/i);
  const wf = readFileSync(new URL('.github/workflows/garmin-sync.yml', root), 'utf8');
  assert.doesNotMatch(wf, /ghp_|github_pat_/);
});
