// ============================================================================
//  v2.5.0 PLAN BUILDER — pure, deterministic plan generator (unit tested).
//  Same input → same plan. Output has the same shape as PROGRAM in program.js
//  (workouts → exercises {ex, sets, reps}), plus per-lift details (RIR, rest,
//  cues, swaps) that planOf() reads when this plan is active, a weekly
//  schedule, and split guards. The adaptive engine runs on it unchanged.
// ============================================================================
import { exercise } from './exercises.js';
import { PLAN_DETAILS, PLAN_RULES } from './program.js';

export const GOALS = [
  { id: 'fat', label: 'Lose fat, keep muscle' },
  { id: 'muscle', label: 'Build muscle' },
  { id: 'strength', label: 'Get stronger' },
  { id: 'general', label: 'General fitness' },
];
export const EXPERIENCE = [
  { id: 'new', label: 'New to lifting' },
  { id: 'novice', label: 'Under 1 year' },
  { id: 'experienced', label: '1 year or more' },
];
export const DAY_OPTIONS = [2, 3, 4, 5, 6];
export const MINUTE_OPTIONS = [30, 45, 60, 75];
export const EQUIP_ITEMS = [
  { id: 'barbell', label: 'Barbell + rack' },
  { id: 'dumbbells', label: 'Dumbbells' },
  { id: 'bench', label: 'Bench' },
  { id: 'cable', label: 'Cable station' },
  { id: 'machines', label: 'Weight machines' },
  { id: 'smith', label: 'Smith machine' },
  { id: 'pullupBar', label: 'Pull-up bar' },
  { id: 'bands', label: 'Resistance bands' },
];
export const EQUIP_PRESETS = [
  { id: 'gym', label: 'Full gym', items: EQUIP_ITEMS.map(i => i.id) },
  { id: 'dumbbells', label: 'Home: dumbbells', items: ['dumbbells'] },
  { id: 'bands', label: 'Home: bands / bodyweight', items: ['bands'] },
  { id: 'custom', label: 'Pick my equipment', items: null },
];
export const LIMITS = [
  { id: 'back', label: 'Lower back' },
  { id: 'knees', label: 'Knees' },
  { id: 'shoulders', label: 'Shoulders' },
];

// ---- Catalog: pattern → candidates in preference order.
// needs: 'a+b' = all of these; 'a+b|c' = either set. '' = bodyweight only.
// avoid: limitations this lift stresses.
const C = (id, needs = '', avoid = '') => ({ id, needs: needs ? needs.split('|').map(s => s.split('+')) : [[]], avoid: avoid ? avoid.split(' ') : [] });
export const CATALOG = {
  squat: [C('box_squat', 'barbell', 'back'), C('leg_press', 'machines'), C('hack_squat', 'machines', 'knees'), C('smith_box_squat', 'smith+bench', 'back'),
    C('goblet_box_squat', 'dumbbells'), C('goblet_squat', 'dumbbells', 'knees'), C('heels_elevated_goblet_squat', 'dumbbells', 'knees'), C('bw_box_squat'), C('spanish_squat', 'bands')],
  hinge: [C('romanian_deadlift', 'barbell', 'back'), C('trap_bar_deadlift', 'barbell', 'back'), C('smith_rdl', 'smith', 'back'), C('db_romanian_deadlift', 'dumbbells', 'back'),
    C('back_extension_45', 'machines', 'back'), C('db_deadlift', 'dumbbells', 'back'), C('single_leg_rdl', '', 'back')],
  glute: [C('hip_thrust', 'barbell+bench'), C('glute_drive_machine', 'machines'), C('smith_hip_thrust', 'smith+bench'), C('single_leg_db_hip_thrust', 'dumbbells+bench'),
    C('db_glute_bridge', 'dumbbells'), C('glute_bridge')],
  lunge: [C('split_squat', 'dumbbells', 'knees'), C('smith_split_squat', 'smith', 'knees'), C('db_reverse_lunge', 'dumbbells', 'knees'), C('bulgarian_split_squat', 'dumbbells+bench', 'knees'),
    C('db_step_up', 'dumbbells+bench', 'knees'), C('bw_reverse_lunge', '', 'knees')],
  ham_iso: [C('seated_leg_curl', 'machines'), C('lying_leg_curl', 'machines'), C('band_leg_curl', 'bands')],
  quad_iso: [C('leg_extension', 'machines', 'knees'), C('band_leg_extension', 'bands', 'knees')],
  calf: [C('calf_raise', 'machines'), C('seated_calf_raise', 'machines'), C('smith_calf_raise', 'smith'), C('single_leg_db_calf_raise', 'dumbbells'), C('bw_calf_raise')],
  h_push: [C('bench_press', 'barbell+bench', 'shoulders'), C('machine_chest_press', 'machines'), C('db_bench_press', 'dumbbells+bench'), C('smith_bench_press', 'smith+bench', 'shoulders'),
    C('db_floor_press', 'dumbbells'), C('push_up'), C('band_chest_press', 'bands'), C('banded_pushup', 'bands'), C('incline_pushup')],
  incline: [C('incline_db_press', 'dumbbells+bench'), C('incline_machine_press', 'machines'), C('incline_smith_press', 'smith+bench', 'shoulders'), C('incline_bb_press', 'barbell+bench', 'shoulders')],
  v_push: [C('seated_db_shoulder_press', 'dumbbells+bench', 'shoulders'), C('machine_shoulder_press', 'machines', 'shoulders'), C('smith_shoulder_press', 'smith+bench', 'shoulders'),
    C('landmine_press', 'barbell'), C('standing_db_press', 'dumbbells', 'shoulders'), C('pike_pushup', '', 'shoulders'), C('band_overhead_press', 'bands', 'shoulders')],
  h_pull: [C('chest_supported_row', 'machines'), C('seated_cable_row', 'cable'), C('machine_row', 'machines'), C('incline_db_row', 'dumbbells+bench'), C('one_arm_db_row', 'dumbbells+bench'),
    C('db_tripod_row', 'dumbbells'), C('band_row', 'bands'), C('doorframe_row'), C('underhand_doorframe_row')],
  v_pull: [C('lat_pulldown', 'machines|cable'), C('assisted_pullup', 'pullupBar|machines'), C('cable_pulldown_neutral', 'cable'), C('single_arm_cable_pulldown', 'cable'),
    C('pullup', 'pullupBar'), C('band_assisted_pullup', 'pullupBar+bands'), C('band_pulldown', 'bands'), C('db_pullover', 'dumbbells', 'shoulders')],
  lat_raise: [C('cable_lateral_raise', 'cable'), C('db_lateral_raise', 'dumbbells'), C('machine_lateral_raise', 'machines'), C('band_lateral_raise', 'bands')],
  rear_delt: [C('face_pull', 'cable'), C('reverse_pec_deck', 'machines'), C('rear_delt_db_raise', 'dumbbells'), C('band_face_pull', 'bands'), C('band_pull_apart', 'bands'), C('prone_y_raise')],
  chest_iso: [C('cable_fly', 'cable'), C('pec_deck', 'machines', 'shoulders'), C('flat_db_fly', 'dumbbells+bench', 'shoulders'), C('banded_fly', 'bands')],
  triceps: [C('cable_triceps_pushdown', 'cable'), C('overhead_cable_extension', 'cable', 'shoulders'), C('rope_pushdown', 'cable'), C('db_overhead_extension', 'dumbbells', 'shoulders'),
    C('ez_skull_crusher', 'barbell+bench'), C('band_overhead_extension', 'bands', 'shoulders'), C('close_grip_pushup')],
  biceps: [C('db_curl', 'dumbbells'), C('cable_curl', 'cable'), C('ez_bar_curl', 'barbell'), C('db_hammer_curl', 'dumbbells'), C('band_curl', 'bands'), C('towel_curl')],
  core: [C('plank'), C('dead_bug'), C('pallof_press', 'cable|bands'), C('side_plank')],
};
// If a pattern has nothing safe for this user, try these instead (in order).
const FALLBACK = { hinge: ['glute', 'ham_iso'], lunge: ['glute', 'squat'], incline: ['h_push'], v_pull: ['h_pull', 'rear_delt'], ham_iso: ['hinge', 'glute'],
  squat: ['glute'], glute: ['hinge'], v_push: ['lat_raise'], chest_iso: ['h_push'], quad_iso: [], h_pull: ['rear_delt'] };
// Main lifts that may take heavy first-slot reps (others keep their normal range).
const NOT_HEAVY = new Set(['db_pullover', 'single_leg_rdl', 'landmine_press', 'goblet_box_squat', 'goblet_squat', 'heels_elevated_goblet_squat', 'back_extension_45']);
const COMPOUND = new Set(['squat', 'hinge', 'glute', 'lunge', 'h_push', 'incline', 'v_push', 'h_pull', 'v_pull']);
const heavyOk = (id, pattern) => COMPOUND.has(pattern) && pattern !== 'glute' && pattern !== 'lunge' && !NOT_HEAVY.has(id) && !exercise(id).bodyweight && !exercise(id).isolation;

// ---- Day templates: slots in priority order (compounds first). Time cuts drop from the end.
const T = {
  FA: ['squat', 'h_push', 'v_pull', 'hinge', 'lat_raise', 'biceps', 'triceps', 'core'],
  FB: ['hinge', 'incline', 'h_pull', 'lunge', 'v_push', 'rear_delt', 'calf', 'core'],
  FC: ['squat', 'h_push', 'h_pull', 'glute', 'v_pull', 'lat_raise', 'triceps', 'biceps'],
  UA: ['h_push', 'h_pull', 'v_push', 'v_pull', 'triceps', 'biceps', 'lat_raise'],
  LA: ['squat', 'hinge', 'lunge', 'ham_iso', 'calf', 'core'],
  UB: ['incline', 'v_pull', 'h_pull', 'chest_iso', 'lat_raise', 'rear_delt', 'triceps', 'biceps'],
  LB: ['hinge', 'squat', 'glute', 'ham_iso', 'quad_iso', 'calf', 'core'],
  PU: ['h_push', 'v_push', 'incline', 'chest_iso', 'lat_raise', 'triceps'],
  PL: ['v_pull', 'h_pull', 'h_pull', 'rear_delt', 'biceps', 'biceps'],
  LG: ['squat', 'hinge', 'lunge', 'ham_iso', 'quad_iso', 'calf', 'core'],
};
const NAMES = { FA: 'Full Body A', FB: 'Full Body B', FC: 'Full Body C', UA: 'Upper A', LA: 'Lower A', UB: 'Upper B', LB: 'Lower B', PU: 'Push', PL: 'Pull', LG: 'Legs' };
/** Split per days/week. 5–6 days: upper/lower + push/pull/legs, or push/pull/legs twice. */
export function splitFor(days) {
  if (days <= 2) return { id: 'fb', name: 'Full Body', days: ['FA', 'FB'] };
  if (days === 3) return { id: 'fb', name: 'Full Body', days: ['FA', 'FB', 'FC'] };
  if (days === 4) return { id: 'ul', name: 'Upper/Lower', days: ['UA', 'LA', 'UB', 'LB'] };
  if (days === 5) return { id: 'ulppl', name: 'Upper/Lower + Push/Pull/Legs', days: ['UA', 'LA', 'PU', 'PL', 'LG'] };
  return { id: 'ppl', name: 'Push/Pull/Legs', days: ['PU', 'PL', 'LG', 'PU', 'PL', 'LG'] };
}
/** Lift days by weekday (0 = Sunday). Rest days spread out; Sunday is always off. */
export const LIFT_WEEKDAYS = { 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] };

export function normalizeInput(raw = {}) {
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const preset = EQUIP_PRESETS.find(p => p.id === raw.equipment) ? raw.equipment : 'gym';
  const items = preset === 'custom'
    ? [...new Set((Array.isArray(raw.items) ? raw.items : []).filter(i => EQUIP_ITEMS.some(e => e.id === i)))].sort()
    : EQUIP_PRESETS.find(p => p.id === preset).items.slice().sort();
  const limitations = [...new Set((Array.isArray(raw.limitations) ? raw.limitations : []).filter(l => LIMITS.some(x => x.id === l)))].sort();
  const out = {
    goal: pick(raw.goal, GOALS.map(g => g.id), 'muscle'),
    experience: pick(raw.experience, EXPERIENCE.map(g => g.id), 'new'),
    days: pick(+raw.days, DAY_OPTIONS, 3),
    minutes: pick(+raw.minutes, MINUTE_OPTIONS, 60),
    equipment: preset, items, limitations,
  };
  const bw = +raw.bodyweight;
  if (bw > 0) out.bodyweight = Math.round(bw * 10) / 10;
  out.units = raw.units === 'kg' ? 'kg' : 'lb';
  if (typeof raw.name === 'string' && raw.name.trim()) out.name = raw.name.trim().slice(0, 40);
  return out;
}

const has = (items, c) => c.needs.some(set => set.every(n => items.includes(n)));
const safe = (lims, c) => !c.avoid.some(a => lims.includes(a));
/** Allowed candidates for a pattern, in preference order. New lifters: machines/DBs before barbells. */
export function candidates(pattern, inp) {
  let list = (CATALOG[pattern] || []).filter(c => has(inp.items, c) && safe(inp.limitations, c));
  if (inp.experience === 'new') {
    const free = c => c.needs[0].some(n => n === 'barbell' || n === 'smith');
    list = [...list.filter(c => !free(c)), ...list.filter(free)];
  }
  return list.map(c => c.id);
}

const BW = id => !!exercise(id).bodyweight;
const TIMED = id => !!exercise(id).timed;
function repsFor(id, pattern, first, inp) {
  const ex = exercise(id);
  if (TIMED(id)) return { reps: id === 'side_plank' ? [20, 30] : [30, 45], note: 'seconds' };
  if (id === 'dead_bug') return { reps: [8, 8], note: 'per side' };
  if (id === 'pallof_press') return { reps: [10, 12], note: 'per side' };
  const perLeg = pattern === 'lunge' || id === 'single_leg_rdl' || id === 'single_leg_db_hip_thrust' || id === 'bw_calf_raise' || id === 'single_leg_db_calf_raise';
  const note = perLeg ? 'per leg' : undefined;
  if (id === 'pullup' || id === 'band_assisted_pullup') return { reps: [5, 10], note };
  if (BW(id)) return { reps: COMPOUND.has(pattern) ? [8, 15] : [12, 20], note };
  if (ex.isolation || !COMPOUND.has(pattern)) return { reps: pattern === 'biceps' || pattern === 'triceps' ? [10, 12] : [12, 15], note };
  if (id === 'db_pullover') return { reps: [10, 12], note };
  if (first && heavyOk(id, pattern)) {
    if (inp.goal === 'strength') return { reps: inp.experience === 'new' ? [6, 8] : [4, 6], note };
    if (inp.goal === 'general') return { reps: [8, 10], note };
    return { reps: inp.experience === 'new' ? [8, 10] : [6, 8], note };
  }
  if (pattern === 'glute') return { reps: [8, 12], note };
  return { reps: inp.goal === 'general' ? [10, 12] : [8, 10], note };
}
function rirFor(compound, inp) {
  if (inp.experience === 'new') return compound ? [3, 3] : [2, 3];
  if (inp.experience === 'novice') return compound ? [2, 3] : [1, 2];
  return compound ? [2, 2] : [1, 2];
}
function restFor(id, pattern, compound, first, lower, inp) {
  if (BW(id) || TIMED(id)) return compound ? 90 : 60;
  if (first && heavyOk(id, pattern)) return inp.goal === 'strength' ? 180 : inp.experience === 'new' ? 120 : 150;
  if (compound) return lower ? 120 : 90;
  return inp.experience === 'new' ? 60 : 75;
}
function setsFor(compound, first, inp) {
  if (inp.experience === 'new') return compound ? 3 : 2;
  if (inp.experience === 'novice') return 3;
  return first ? 4 : 3;
}
export const WORK_SEC = 40;      // one working set
export const SWITCH_SEC = 60;    // set up the next exercise
export const WARMUP_SEC = 180;   // 1–2 ramp-up sets on the first lift
/** Estimated session time in seconds: warm-up + Σ sets × (work + rest) + setup per exercise. */
export function estimateSeconds(workout, details) {
  if (!workout.exercises.length) return 0;
  return WARMUP_SEC + workout.exercises.reduce((t, s) => t + s.sets * (WORK_SEC + ((details[s.ex] || {}).rest || 90)) + SWITCH_SEC, 0);
}
const restLabel = s => (s >= 120 ? `${s / 60 === Math.floor(s / 60) ? s / 60 : (s / 60).toFixed(1)} min` : `${s} s`);
const VOL_CAP = { new: 12, novice: 16, experienced: 20 };

/** Build a plan. Pure: no Date, no random — same input, same plan. */
export function generatePlan(raw) {
  const inp = normalizeInput(raw);
  const split = splitFor(inp.days);
  const uses = {}; // pattern → how many times picked this week (rotates variants)
  const details = {};
  const workouts = split.days.map((tid, wi) => {
    const used = new Set();
    const slots = [];
    T[tid].forEach(pattern => {
      const tryPatterns = [pattern, ...(FALLBACK[pattern] || [])];
      for (const p of tryPatterns) {
        const list = candidates(p, inp).filter(id => !used.has(id));
        if (!list.length) continue;
        const id = list[(uses[p] || 0) % list.length];
        uses[p] = (uses[p] || 0) + 1;
        used.add(id);
        slots.push({ id, pattern: p });
        return;
      }
    });
    // Lead with a main lift: if slot 1 can't be loaded heavy, move the first one that can to the front.
    if (slots.length && !heavyOk(slots[0].id, slots[0].pattern)) {
      const k = slots.findIndex(s => heavyOk(s.id, s.pattern));
      if (k > 0) slots.unshift(slots.splice(k, 1)[0]);
    }
    const exercises = slots.map((s, i) => {
      const first = i === 0;
      const compound = COMPOUND.has(s.pattern) && !exercise(s.id).isolation;
      const lower = exercise(s.id).region === 'lower';
      const { reps, note } = repsFor(s.id, s.pattern, first, inp);
      const rest = restFor(s.id, s.pattern, compound, first, lower, inp);
      const prev = details[s.id];
      if (!prev || rest > prev.rest) {
        const b = PLAN_DETAILS[s.id] || {};
        details[s.id] = { rir: TIMED(s.id) ? null : rirFor(compound, inp), rest, restLabel: restLabel(rest), cues: (b.cues || exercise(s.id).cues || []).slice(), swaps: [], pattern: s.pattern, compound };
      }
      const slot = { ex: s.id, sets: setsFor(compound, first, inp), reps };
      if (note) slot.note = note;
      return slot;
    });
    const n = split.days.slice(0, wi).filter(x => x === tid).length;
    const twice = split.days.filter(x => x === tid).length > 1;
    return { id: `G${tid}${twice ? n + 1 : ''}`, name: twice ? `${NAMES[tid]} ${'AB'[n]}` : NAMES[tid], short: tid, exercises };
  });

  capVolume(workouts, inp);
  const budget = inp.minutes * 60;
  workouts.forEach(w => fitTime(w, details, budget));

  // Swaps: up to 3 other safe lifts from the same pattern (then its fallbacks), equipment-matched.
  const inPlan = new Set(workouts.flatMap(w => w.exercises.map(s => s.ex)));
  for (const id of Object.keys(details)) {
    if (!inPlan.has(id)) { delete details[id]; continue; }
    const d = details[id];
    const pool = [d.pattern, ...(FALLBACK[d.pattern] || [])].flatMap(p => candidates(p, inp));
    d.swaps = [...new Set(pool)].filter(x => x !== id).slice(0, 3);
  }

  const wd = LIFT_WEEKDAYS[inp.days];
  const schedule = Array.from({ length: 7 }, (_, i) => {
    const k = wd.indexOf(i);
    if (k >= 0) return { type: 'lift', workout: workouts[k % workouts.length].id };
    return i === 0 && inp.goal !== 'strength' ? { type: 'steps' } : { type: 'rest' };
  });
  const goal = GOALS.find(g => g.id === inp.goal).label;
  const rir = rirFor(true, inp);
  return {
    id: `gen-${planKey(inp)}`,
    name: `${split.name} · ${inp.days} days · ${goal}`,
    generated: true,
    split: split.id,
    rir: rir[0],
    rirText: `compounds RIR ${rir[0] === rir[1] ? rir[0] : `${rir[0]}–${rir[1]}`}, isolation RIR ${rirFor(false, inp).join('–')}`,
    cycleWeeks: 6, deloadWeek: 6,
    workouts, schedule, details,
    guards: { noLiftDays: [], maxLiftDaysInARow: Math.max(2, maxInARow(schedule)) }, // never block the plan's own schedule
    increments: { ...PLAN_RULES.increments },
    minutes: inp.minutes,
    input: inp,
  };
}

/** Stable short key for an input (same input → same id). */
export function planKey(inp) {
  const s = [inp.goal, inp.experience, inp.days, inp.minutes, inp.equipment, inp.items.join('.'), inp.limitations.join('.')].join('|');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
export function maxInARow(schedule) {
  let best = 0;
  for (let s = 0; s < 7; s++) {
    let n = 0;
    while (n < 7 && schedule[(s + n) % 7].type === 'lift') n++;
    best = Math.max(best, n);
  }
  return best;
}
/** Weekly direct sets per muscle (primary muscles count 1, secondary ½). */
export function weeklySets(workouts) {
  const v = {};
  for (const w of workouts) for (const s of w.exercises) {
    const ex = exercise(s.ex);
    for (const m of ex.primary || []) v[m] = (v[m] || 0) + s.sets;
    for (const m of ex.secondary || []) v[m] = (v[m] || 0) + s.sets / 2;
  }
  return v;
}
/** Keep primary weekly sets per muscle under the experience cap: trim isolation sets (≥2), then compounds. */
function capVolume(workouts, inp) {
  const cap = VOL_CAP[inp.experience];
  const primary = () => {
    const v = {};
    for (const w of workouts) for (const s of w.exercises) { const m = (exercise(s.ex).primary || [])[0]; if (m) v[m] = (v[m] || 0) + s.sets; }
    return v;
  };
  for (let guard = 0; guard < 200; guard++) {
    const v = primary();
    const over = Object.keys(v).filter(m => v[m] > cap).sort();
    if (!over.length) return;
    const m = over[0];
    const slots = workouts.flatMap(w => w.exercises.map((s, i) => ({ s, i }))).filter(({ s }) => (exercise(s.ex).primary || [])[0] === m && s.sets > 2);
    if (!slots.length) return;
    const iso = slots.filter(({ s }) => exercise(s.ex).isolation);
    const pickFrom = iso.length ? iso : slots;
    pickFrom.sort((a, b) => b.i - a.i || b.s.sets - a.s.sets);
    pickFrom[0].s.sets -= 1;
  }
}
/** Fit the time budget, keeping at least 3 lifts where possible: trim isolation sets to 2, then other lifts to 2 sets,
 *  then the first lift to 2, then drop accessories from the end. Never empties a day. */
function fitTime(w, details, budget) {
  const over = () => estimateSeconds(w, details) > budget;
  const iso = s => !(details[s.ex] || {}).compound;
  const E = w.exercises;
  for (let i = E.length - 1; i >= 0 && over(); i--) if (iso(E[i]) && E[i].sets > 2) E[i].sets = 2;
  for (let i = E.length - 1; i >= 1 && over(); i--) if (E[i].sets > 2) E[i].sets = 2;
  if (over() && E[0].sets > 2) E[0].sets = 2;
  while (over() && E.length > 3) E.pop();
  while (over() && E.length > 1) E.pop();
  while (over() && E[0].sets > 1) E[0].sets--;
}
export const estimateMinutes = (w, details) => Math.round(estimateSeconds(w, details) / 60);
