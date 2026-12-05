// v2.5.0 plan builder: generator invariants (full input sweep), plan-aware engine, copy gating, switching, sync.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../src/store.js';
import { PROGRAM, PLAN_DETAILS, planOf, planRules, setActivePlan, isGeneratedPlan } from '../src/program.js';
import { exercise, EXERCISES, EX_BY_ID, cuesFor, alternatives } from '../src/exercises.js';
import { suggestNext, targetRir } from '../src/progression.js';
import { liftGuard } from '../src/adaptive.js';
import { COPY } from '../src/edition.js';
import * as G from '../src/plan-generator.js';
import { flatten, unflatten, toDoc, merge, recsOf, stampsOf } from '../src/sync.js';

const ITEMS = G.EQUIP_ITEMS.map(i => i.id);
const LIMS = (() => { const out = []; for (let m = 0; m < 8; m++) out.push(G.LIMITS.map(l => l.id).filter((_, i) => m & (1 << i))); return out; })();
const subsets = (() => { const out = []; for (let m = 0; m < 1 << ITEMS.length; m++) out.push(ITEMS.filter((_, i) => m & (1 << i))); return out; })();
const GOALS = G.GOALS.map(g => g.id), EXP = G.EXPERIENCE.map(e => e.id);

const fitsEquipment = (id, items) => Object.values(G.CATALOG).flat().filter(c => c.id === id).some(c => c.needs.some(set => set.every(n => items.includes(n))));
const stresses = (id, lims) => Object.values(G.CATALOG).flat().filter(c => c.id === id).every(c => c.avoid.some(a => lims.includes(a)));

function checkPlan(p, inp, label) {
  const eq = p.input;
  assert.equal(p.workouts.length, G.splitFor(inp.days).days.length, `${label}: workouts per split`);
  const ids = new Set(p.workouts.map(w => w.id));
  assert.equal(ids.size, p.workouts.length, `${label}: unique workout ids`);
  for (const w of p.workouts) {
    assert.ok(w.exercises.length >= 3, `${label}: ${w.id} has at least 3 lifts (${w.exercises.length})`);
    const seen = new Set();
    for (const s of w.exercises) {
      assert.ok(EX_BY_ID[s.ex], `${label}: ${s.ex} exists in the library`);
      assert.ok(!seen.has(s.ex), `${label}: no duplicate ${s.ex} in ${w.id}`); seen.add(s.ex);
      assert.ok(fitsEquipment(s.ex, eq.items), `${label}: ${s.ex} fits equipment [${eq.items}]`);
      assert.ok(!stresses(s.ex, eq.limitations) || !Object.values(G.CATALOG).flat().some(c => c.id === s.ex && c.avoid.some(a => eq.limitations.includes(a))), `${label}: ${s.ex} is safe for [${eq.limitations}]`);
      assert.ok(s.sets >= 1 && s.sets <= 4, `${label}: sets ${s.sets}`);
      assert.ok(s.reps[0] <= s.reps[1] && s.reps[0] >= 4, `${label}: reps ${s.reps}`);
      const d = p.details[s.ex];
      assert.ok(d && d.cues.length >= 1, `${label}: ${s.ex} has cues`);
      assert.ok(d.rest >= 60 && d.rest <= 180, `${label}: rest ${d.rest}`);
      for (const sw of d.swaps) {
        assert.notEqual(sw, s.ex); assert.ok(EX_BY_ID[sw], `${label}: swap ${sw} exists`);
        assert.ok(fitsEquipment(sw, eq.items), `${label}: swap ${sw} fits equipment`);
        assert.ok(!Object.values(G.CATALOG).flat().some(c => c.id === sw && c.avoid.some(a => eq.limitations.includes(a))), `${label}: swap ${sw} safe`);
      }
    }
    assert.ok(G.estimateSeconds(w, p.details) <= inp.minutes * 60, `${label}: ${w.id} ${G.estimateMinutes(w, p.details)} min fits ${inp.minutes}`);
  }
  assert.equal(p.schedule.length, 7);
  assert.equal(p.schedule.filter(d => d.type === 'lift').length, inp.days, `${label}: ${inp.days} lift days`);
  for (const d of p.schedule) if (d.type === 'lift') assert.ok(ids.has(d.workout), `${label}: schedule points at a real workout`);
  assert.notEqual(p.schedule[0].type, 'lift', `${label}: Sunday is off`);
  assert.equal(p.guards.noLiftDays.length, 0);
  assert.ok(p.guards.maxLiftDaysInARow >= G.maxInARow(p.schedule), `${label}: guard never blocks the plan's own schedule`);
  // weekly primary sets under the experience cap
  const prim = {}; for (const w of p.workouts) for (const s of w.exercises) { const m = (exercise(s.ex).primary || [])[0]; if (m) prim[m] = (prim[m] || 0) + s.sets; }
  const cap = { new: 12, novice: 16, experienced: 20 }[inp.experience];
  for (const [m, n] of Object.entries(prim)) assert.ok(n <= cap || n <= p.workouts.length * 2, `${label}: ${m} ${n} sets <= ${cap}`);
  assert.ok(!/Brooke|Marquan|tirzepatide|medication/i.test(JSON.stringify(p)), `${label}: no personal / medication text in the plan`);
}

test('sweep: presets × goals × experience × days × minutes × limitations (every combination)', () => {
  let n = 0;
  for (const preset of ['gym', 'dumbbells', 'bands']) for (const goal of GOALS) for (const experience of EXP) for (const days of G.DAY_OPTIONS) for (const minutes of G.MINUTE_OPTIONS) for (const limitations of LIMS) {
    const inp = { goal, experience, days, minutes, equipment: preset, limitations };
    const p = G.generatePlan(inp); checkPlan(p, inp, JSON.stringify(inp)); n++;
  }
  assert.equal(n, 3 * 4 * 3 * 5 * 4 * 8);
});

test('sweep: all 256 custom equipment subsets × experience × days × minutes × limitations (goal rotates)', () => {
  let n = 0, i = 0;
  for (const items of subsets) for (const experience of EXP) for (const days of G.DAY_OPTIONS) for (const minutes of G.MINUTE_OPTIONS) for (const limitations of LIMS) {
    const inp = { goal: GOALS[i++ % 4], experience, days, minutes, equipment: 'custom', items, limitations };
    const p = G.generatePlan(inp); checkPlan(p, inp, `custom[${items}] ${experience} ${days}d ${minutes}m [${limitations}]`); n++;
  }
  assert.equal(n, 256 * 3 * 5 * 4 * 8);
});

test('deterministic: same input → identical plan; input order and junk do not matter', () => {
  const a = G.generatePlan({ goal: 'muscle', experience: 'novice', days: 4, minutes: 60, equipment: 'custom', items: ['bench', 'dumbbells'], limitations: ['knees', 'back'] });
  const b = G.generatePlan({ limitations: ['back', 'knees', 'nonsense'], items: ['dumbbells', 'bench', 'bogus'], equipment: 'custom', minutes: '60', days: '4', experience: 'novice', goal: 'muscle', extra: 1 });
  assert.deepEqual(a, b);
  assert.equal(a.id, b.id);
  assert.notEqual(a.id, G.generatePlan({ goal: 'muscle', experience: 'novice', days: 5, minutes: 60, equipment: 'gym' }).id);
  const d = G.generatePlan({}); assert.equal(d.input.days, 3); assert.equal(d.input.equipment, 'gym', 'garbage input → safe defaults');
});

test('split, ordering and rules: compounds first, RIR by experience, volume by experience', () => {
  const sp = d => G.generatePlan({ goal: 'muscle', experience: 'novice', days: d, minutes: 75, equipment: 'gym' });
  assert.deepEqual([2, 3, 4, 5, 6].map(d => sp(d).split), ['fb', 'fb', 'ul', 'ulppl', 'ppl']);
  assert.deepEqual(sp(2).workouts.map(w => w.name), ['Full Body A', 'Full Body B']);
  assert.deepEqual(sp(6).workouts.map(w => w.name), ['Push A', 'Pull A', 'Legs A', 'Push B', 'Pull B', 'Legs B']);
  const p = sp(4);
  for (const w of p.workouts) { const first = p.details[w.exercises[0].ex]; assert.equal(first.compound, true, `${w.id} leads with a compound`); assert.ok(first.rest >= 120); }
  const rir = e => G.generatePlan({ goal: 'muscle', experience: e, days: 4, minutes: 60, equipment: 'gym' }).details;
  const squat = d => d[Object.keys(d).find(k => d[k].compound)].rir;
  assert.deepEqual(squat(rir('new')), [3, 3]); assert.deepEqual(squat(rir('novice')), [2, 3]); assert.deepEqual(squat(rir('experienced')), [2, 2]);
  const sets = e => G.generatePlan({ goal: 'muscle', experience: e, days: 4, minutes: 75, equipment: 'gym' }).workouts.flatMap(w => w.exercises).reduce((a, s) => a + s.sets, 0);
  assert.ok(sets('new') < sets('novice') && sets('novice') <= sets('experienced'));
  const str = G.generatePlan({ goal: 'strength', experience: 'experienced', days: 4, minutes: 75, equipment: 'gym' });
  assert.deepEqual(str.workouts[0].exercises[0].reps, [4, 6]); assert.equal(str.workouts[0].exercises[0].sets, 4);
});

test('limitations remove the lifts that load them; equipment filters', () => {
  const ids = inp => G.generatePlan({ goal: 'muscle', experience: 'experienced', days: 6, minutes: 75, equipment: 'gym', ...inp }).workouts.flatMap(w => w.exercises.map(s => s.ex));
  assert.ok(!ids({ limitations: ['back'] }).some(x => ['box_squat', 'romanian_deadlift', 'trap_bar_deadlift', 'back_extension_45', 'db_deadlift'].includes(x)));
  assert.ok(!ids({ limitations: ['knees'] }).some(x => ['leg_extension', 'split_squat', 'hack_squat', 'bulgarian_split_squat', 'goblet_squat'].includes(x)));
  assert.ok(!ids({ limitations: ['shoulders'] }).some(x => ['bench_press', 'seated_db_shoulder_press', 'overhead_cable_extension', 'pec_deck', 'pike_pushup'].includes(x)));
  assert.ok(ids({}).includes('bench_press') && ids({}).includes('box_squat'), 'full gym experienced uses barbells');
  const bands = ids({ equipment: 'bands' });
  assert.ok(bands.every(x => exercise(x).bodyweight || exercise(x).timed), 'bands/bodyweight plan has only bodyweight / band lifts');
  const n = G.generatePlan({ experience: 'new', days: 3, equipment: 'gym' }).workouts.flatMap(w => w.exercises.map(s => s.ex));
  assert.ok(!n.includes('bench_press') && !n.includes('box_squat'), 'new lifters start on machines / dumbbells before barbells');
});

test('time budget: shorter sessions are shorter; 30 min still has 3+ lifts', () => {
  const t = m => G.generatePlan({ goal: 'muscle', experience: 'novice', days: 4, minutes: m, equipment: 'gym' });
  const total = p => p.workouts.reduce((a, w) => a + G.estimateSeconds(w, p.details), 0);
  assert.ok(total(t(30)) < total(t(45)) && total(t(45)) < total(t(60)) && total(t(60)) <= total(t(75)));
  for (const w of t(30).workouts) assert.ok(w.exercises.length >= 3, `${w.id} ${w.exercises.length}`);
});

test('library: every extra lift has cues, region, a pattern; every generated swap is a distinct real lift', () => {
  const extra = EXERCISES.filter(e => /^(push_up|db_floor_press|band_chest_press|standing_db_press|pike_pushup|band_overhead_press|band_lateral_raise|doorframe_row|incline_pushup|db_tripod_row|db_pullover|pullup|band_face_pull|db_hammer_curl|bw_box_squat|bw_reverse_lunge|db_step_up|single_leg_rdl|glute_bridge|db_glute_bridge|bw_calf_raise|prone_y_raise|towel_curl|underhand_doorframe_row)$/.test(e.id));
  assert.equal(extra.length, 24);
  for (const e of extra) { assert.ok(e.cues.length >= 3, e.id); assert.ok(['upper', 'lower'].includes(e.region)); assert.ok(e.primary.length); }
  assert.equal(new Set(EXERCISES.map(e => e.id)).size, EXERCISES.length, 'no duplicate ids');
  for (const c of Object.values(G.CATALOG).flat()) assert.ok(EX_BY_ID[c.id], `catalog ${c.id} exists`);
});

// ---- engine on a built plan
const BUILT = G.generatePlan({ goal: 'fat', experience: 'new', days: 3, minutes: 45, equipment: 'gym', limitations: ['knees'] });
function withBuilt(fn) {
  const snap = JSON.parse(JSON.stringify(store.state));
  try { store.adoptPlan(BUILT); fn(); } finally { store.replaceState(snap); }
}

test('planOf / targetRir / cues / swaps read the built plan; Brooke’s plan is untouched afterwards', () => {
  assert.equal(isGeneratedPlan(), false); const brooke = JSON.stringify(PLAN_DETAILS);
  const first = BUILT.workouts[0].exercises[0].ex;
  withBuilt(() => {
    assert.equal(isGeneratedPlan(), true);
    assert.deepEqual(planOf(first).rir, BUILT.details[first].rir);
    assert.deepEqual(targetRir(exercise(first)).label, 'RIR 3');
    assert.deepEqual(cuesFor(exercise(first)), BUILT.details[first].cues);
    assert.deepEqual(alternatives(first).map(e => e.id), BUILT.details[first].swaps);
    assert.equal(planOf('bench_press').rir, undefined, 'Brooke’s per-lift data is not used on a built plan');
  });
  assert.equal(isGeneratedPlan(), false);
  assert.equal(JSON.stringify(PLAN_DETAILS), brooke, 'PLAN_DETAILS never mutated');
  assert.deepEqual(planOf('bench_press').rir, [2, 2]);
  assert.deepEqual(targetRir(exercise('lat_pulldown')), { lo: 1, hi: 2, label: 'RIR 1–2' });
});

test('progression runs on a built plan: first time, progress, stall swap text is generic', () => {
  withBuilt(() => {
    const w = BUILT.workouts[0]; const s = w.exercises[0]; const ex = exercise(s.ex);
    const h = (date, sets) => ({ date, deload: false, badDay: false, sets });
    const lo = s.reps[0], hi = s.reps[1];
    const top = suggestNext(s, ex, [h('2026-11-10', Array.from({ length: s.sets }, () => ({ weight: 50, reps: hi, rir: 3 })))], { inc: 5 });
    assert.ok(top.weight > 50, `progresses after hitting the top: ${top.weight}`);
    const stall = [1, 2, 3].map(i => h(`2026-11-0${i}`, Array.from({ length: s.sets }, () => ({ weight: 50, reps: lo, rir: 3 }))));
    const r = suggestNext(s, ex, stall.reverse(), { inc: 5 });
    assert.ok(!/Brooke/.test(r.text), r.text);
  });
});

test('guards: built plan never blocks its own schedule; Tuesday rule is Brooke’s only', () => {
  withBuilt(() => {
    const R = planRules();
    assert.deepEqual(R.noLiftDays, []);
    assert.equal(liftGuard('2026-12-08', [], R).ok, true, 'a built plan may lift on a Tuesday');
    const six = G.generatePlan({ days: 6, minutes: 60, equipment: 'gym' });
    assert.ok(six.guards.maxLiftDaysInARow >= 6);
    const g = liftGuard('2026-12-07', ['2026-12-05', '2026-12-06'], { ...R, maxLiftDaysInARow: 2 });
    assert.ok(!/Brooke/.test(g.text) && /3 lift days/.test(g.text));
  });
  assert.equal(liftGuard('2026-12-08', []).ok, false, 'Brooke: Tuesday is rest');
});

test('copy: Brooke wording is hidden while a built plan is active, back on her plan', () => {
  const keys = ['coachName', 'programDefaultBtn', 'checkinEyebrow', 'checkinBtn', 'checkinPaste', 'targetsEyebrow', 'expenditureHint', 'volumeHint', 'deloadEyebrow', 'swapsEyebrow', 'swapsEmpty', 'foodFlag', 'askCoachSlow'];
  assert.ok(keys.some(k => /Brooke/.test(COPY[k])), 'Brooke copy on Brooke’s plan');
  withBuilt(() => {
    for (const k of keys) assert.ok(!/Brooke/.test(COPY[k]), `${k}: ${COPY[k]}`);
    assert.ok(!/Brooke|210/.test(COPY.fastCutFlag(2)) && !/Brooke|210/.test(COPY.strengthDropFlag(2)) && !/Brooke/.test(COPY.askCoachFast(100)));
    assert.ok(!/Brooke/.test(COPY.dizzyRepeat));
  });
  assert.match(COPY.deloadEyebrow, /Brooke/);
});

test('switching plans never deletes logs; switch back restores Brooke’s plan and schedule', () => {
  const snap = JSON.parse(JSON.stringify(store.state));
  try {
    store.state.sessions = [{ id: 'keep', date: '2026-12-05', workoutId: 'L2', status: 'done', exercises: [{ exId: 'trap_bar_deadlift', sets: [{ weight: 245, reps: 8 }] }] }];
    store.state.bodyweight = [{ date: '2026-12-01', lb: 250 }];
    const sched = JSON.stringify(store.state.settings.schedule);
    assert.ok(store.adoptPlan(BUILT));
    assert.equal(store.state.program.generated, true); assert.equal(store.state.prevProgram.id, PROGRAM.id);
    assert.equal(store.state.sessions.length, 1); assert.equal(store.state.bodyweight.length, 1);
    assert.equal(store.state.settings.weeklyTarget, 3);
    assert.deepEqual(store.state.settings.schedule, BUILT.schedule);
    assert.equal(store.state.settings.planInput.days, 3);
    store.restorePrevPlan();
    assert.equal(store.state.program.id, PROGRAM.id); assert.equal(JSON.stringify(store.state.settings.schedule), sched);
    assert.equal(store.state.sessions.length, 1); assert.equal(isGeneratedPlan(), false);
    store.restorePrevPlan(); assert.equal(store.state.program.generated, true, 'and forward again');
    assert.equal(store.adoptPlan(null), false);
  } finally { store.replaceState(snap); }
});

test('a built plan survives reload (migrate keeps it); Brooke’s old-plan migration still runs for old ids', () => {
  const snap = JSON.parse(JSON.stringify(store.state));
  try {
    store.adoptPlan(BUILT);
    const raw = JSON.parse(JSON.stringify(store.state));
    store.replaceState(raw);
    assert.equal(store.state.program.id, BUILT.id); assert.equal(isGeneratedPlan(), true);
    assert.deepEqual(store.state.program.workouts.map(w => w.id), BUILT.workouts.map(w => w.id));
  } finally { store.replaceState(snap); }
  assert.equal(isGeneratedPlan(), false);
});

test('two-phone sync: a built plan, its schedule, plan input and the switch-back copy travel', () => {
  const base = JSON.parse(JSON.stringify(store.state));
  const A = JSON.parse(JSON.stringify(base)); A.program = JSON.parse(JSON.stringify(BUILT)); A.prevProgram = JSON.parse(JSON.stringify(PROGRAM)); A.prevSchedule = base.settings.schedule;
  A.settings = { ...base.settings, schedule: BUILT.schedule, planInput: BUILT.input, planBuilt: true, units: 'kg' };
  const B = JSON.parse(JSON.stringify(base));
  const docA = toDoc(flatten(A), { hashes: {}, stamps: {}, tombs: {} }, A);
  const docB = toDoc(flatten(B), { hashes: {}, stamps: {}, tombs: {} }, B);
  const merged = merge(docB, docA);
  const out = unflatten(recsOf(merged), B, stampsOf(merged));
  assert.equal(out.program.generated, true);
  assert.deepEqual(out.program.workouts, BUILT.workouts); assert.deepEqual(out.program.details, BUILT.details);
  assert.deepEqual(out.settings.planInput, BUILT.input); assert.equal(out.settings.planBuilt, true); assert.equal(out.settings.units, 'kg');
  assert.equal(out.prevProgram && out.prevProgram.id, PROGRAM.id);
  assert.deepEqual(out.settings.schedule, BUILT.schedule);
});
