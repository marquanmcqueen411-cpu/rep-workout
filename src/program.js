// ============================================================================
//  PROGRAM FILE — Coach Brooke's locked program for Marquan.
//  Edit this file to change the default program, schedule, targets, and rules.
//  (Exercise ids refer to entries in src/exercises.js.)
//  In-app edits (Settings → Program / Schedule / Targets) are saved on the
//  device and override these defaults; "Reset program to default" restores this.
// ============================================================================

export const PROGRAM = {
  id: 'brooke-ul4-v3',
  name: "Coach Brooke — Upper/Lower 4-day (final v2)",
  rir: 2,                 // compounds: 2 reps in reserve; isolation: 1–2 (see rirFor)
  cycleWeeks: 6,          // program weeks per cycle
  deloadWeek: 6,          // week 6 is a planned deload (or earlier — see src/deload.js)
  // Workout ids stay U1/L1/U2/L2 so logged history and the rotation carry over.
  // ss: superset group (A1/A2 alternate sets, 60 s rest between moves).
  workouts: [
    {
      id: 'U1', name: 'Upper A', short: 'UA',
      exercises: [
        { ex: 'bench_press',              sets: 4, reps: [6, 8] },
        { ex: 'chest_supported_row',      sets: 3, reps: [8, 10] },
        { ex: 'seated_db_shoulder_press', sets: 3, reps: [8, 10] },
        { ex: 'lat_pulldown',             sets: 3, reps: [10, 12] },
        { ex: 'cable_triceps_pushdown',   sets: 3, reps: [12, 15], ss: 'A', ssPos: 1 },
        { ex: 'db_curl',                  sets: 3, reps: [10, 12], ss: 'A', ssPos: 2 },
      ],
    },
    {
      id: 'L1', name: 'Lower A', short: 'LA',
      exercises: [
        { ex: 'box_squat',          sets: 3, reps: [6, 8] },
        { ex: 'romanian_deadlift',  sets: 3, reps: [8, 10] },
        { ex: 'leg_press',          sets: 3, reps: [10, 12] },
        { ex: 'seated_leg_curl',    sets: 3, reps: [10, 12] },
        { ex: 'calf_raise',         sets: 3, reps: [12, 15] },
      ],
    },
    {
      id: 'U2', name: 'Upper B', short: 'UB',
      exercises: [
        { ex: 'incline_db_press',         sets: 3, reps: [8, 10] },
        { ex: 'assisted_pullup',          sets: 3, reps: [6, 10] },
        { ex: 'cable_fly',                sets: 3, reps: [12, 15] },
        { ex: 'cable_lateral_raise',      sets: 3, reps: [12, 15], ss: 'A', ssPos: 1 },
        { ex: 'face_pull',                sets: 3, reps: [12, 15], ss: 'A', ssPos: 2 },
        { ex: 'overhead_cable_extension', sets: 3, reps: [10, 12], ss: 'B', ssPos: 1 },
        { ex: 'cable_curl',               sets: 3, reps: [10, 12], ss: 'B', ssPos: 2 },
      ],
    },
    {
      id: 'L2', name: 'Lower B', short: 'LB',
      exercises: [
        { ex: 'trap_bar_deadlift', sets: 3, reps: [6, 8] },
        { ex: 'split_squat',       sets: 3, reps: [8, 10], note: 'per leg' },
        { ex: 'lying_leg_curl',    sets: 3, reps: [10, 12] },
        { ex: 'leg_extension',     sets: 3, reps: [12, 15] },
        { ex: 'seated_calf_raise', sets: 3, reps: [12, 15], ss: 'A', ssPos: 1 },
        { ex: 'plank',             sets: 3, reps: [30, 45], note: 'seconds', ss: 'A', ssPos: 2 },
      ],
    },
  ],
};

/** Target RIR: compounds 2, isolation 1–2. Deload: 3. */
export function rirFor(ex, deload = false) { // mirrors progression.targetRir
  if (deload) return { lo: 3, hi: 3, label: 'RIR 3' };
  return ex && ex.isolation ? { lo: 1, hi: 2, label: 'RIR 1–2' } : { lo: 2, hi: 2, label: 'RIR 2' };
}

/** v1.9 plan (5 lifts/day, all 3×, no supersets) — only used to migrate saved plans. */
export const LEGACY_PROGRAM_V2 = {
  id: 'dre-ul4-v2',
  workouts: {
    U1: ['bench_press', 'chest_supported_row', 'seated_db_shoulder_press', 'lat_pulldown', 'cable_triceps_pushdown'],
    L1: ['box_squat', 'romanian_deadlift', 'leg_press', 'seated_leg_curl', 'calf_raise'],
    U2: ['incline_db_press', 'assisted_pullup', 'seated_cable_row', 'cable_lateral_raise', 'db_curl'],
    L2: ['trap_bar_deadlift', 'split_squat', 'hip_thrust', 'leg_extension', 'plank'],
  },
  schedule: ['steps', 'lift:U1', 'rest', 'lift:L1', 'steps', 'lift:U2', 'lift:L2'],
};

/** The plan before v1.9 (3 lifts per day) — only used to migrate saved plans. */
export const LEGACY_PROGRAM_V1 = {
  id: 'dre-ul4-v1',
  workouts: {
    U1: ['bench_press', 'chest_supported_row', 'seated_db_shoulder_press'],
    L1: ['box_squat', 'romanian_deadlift', 'leg_press'],
    U2: ['lat_pulldown', 'incline_db_press', 'cable_lateral_raise'],
    L2: ['trap_bar_deadlift', 'split_squat', 'hip_thrust'],
  },
  schedule: ['steps', 'lift:U1', 'steps', 'lift:L1', 'steps', 'lift:U2', 'lift:L2'],
};

// Weekly schedule, indexed by JS weekday (0 = Sunday … 6 = Saturday).
// type: 'lift' (with workout id) | 'steps' | 'class' (class / other training) | 'cardio' (Zone 2, see src/cardio.js) | 'rest'
/** Through v2.12.x: the old default week. Still the tester edition's week, and what a saved untouched schedule is migrated from. */
export const LEGACY_SCHEDULE = [
  { type: 'steps' },                    // Sun — 6–8k step walk
  { type: 'lift', workout: 'U1' },      // Mon — Upper A
  { type: 'rest' },                     // Tue — always rest
  { type: 'lift', workout: 'L1' },      // Wed — Lower A
  { type: 'steps' },                    // Thu — 6–8k step walk
  { type: 'lift', workout: 'U2' },      // Fri — Upper B
  { type: 'lift', workout: 'L2' },      // Sat — Lower B
];
/** v2.13.0 (Coach Brooke, Dec 14 2026): Monday is cardio, Upper A moves to Sunday. Same 4 lift days. */
export const DEFAULT_SCHEDULE = [
  { type: 'lift', workout: 'U1' },      // Sun — Upper A
  { type: 'cardio' },                   // Mon — Zone 2 cardio (35–45 min; deload 25–30)
  { type: 'rest' },                     // Tue — always rest
  { type: 'lift', workout: 'L1' },      // Wed — Lower A
  { type: 'cardio' },                   // Thu — Zone 2 cardio (Mon/Thu cardio plan)
  { type: 'lift', workout: 'U2' },      // Fri — Upper B
  { type: 'lift', workout: 'L2' },      // Sat — Lower B
];
/** Today (Mon Dec 14 2026) is the first cardio day; the new week proper starts Sun Dec 20 with Upper A. Dates before Dec 14 keep the old week. */
export const CARDIO_START = '2026-12-14';
export const LAYOUT_START = '2026-12-20';
/** Brooke: if Upper A wasn't done on Dec 14, week 2 has 3 lifts and nothing is made up. The rotation skips Upper A through this window. */
export const WEEK2_SKIP = { workout: 'U1', from: '2026-12-15', to: '2026-12-19', since: '2026-12-14' };
/** 'lift:U1,cardio,…' — a comparable signature of a schedule. */
export const scheduleSig = sch => (sch || []).map(x => (x && x.type === 'lift' ? `lift:${x.workout}` : x && x.type)).join();

// Daily targets from Coach Brooke (editable in Settings).
export const DEFAULT_TARGETS = {
  kcal: 1800,
  protein: 210,   // g
  fat: 55,        // g (approx.)
  carbs: 125,     // g (approx.)
  steps: 7000,    // default shown; steps-day range below
  stepsMin: 6000,
  stepsMax: 8000,
  waterOz: 100,
};

// Progression rules.
export const PROGRESSION = {
  upperIncrementLb: 5,    // double progression: all sets at top of range at target RIR → +5 lb (upper)
  lowerIncrementLb: 10,   // +10 lb on box squat, trap-bar deadlift, RDL, leg press
  smallIncrementLb: 5,    // +5 lb (or the smallest jump) on split squat and all isolation lifts
  deloadSets: 2,          // deload: 2 sets each…
  deloadWeightPct: 1,     // …same weights, 3 RIR
  badDayLifts: 2,         // "Bad day": only first 2 lifts…
  badDaySets: 2,          // …2 sets each
};

// Rest timers (seconds).
export const DEFAULT_REST = {
  first: 150,     // first lift of each workout (range 2–3 min)
  other: 90,      // other lifts
  superset: 60,   // between superset moves (A1 → A2 → A1 …)
};

// Bodyweight
export const BODYWEIGHT = {
  start: { date: '2026-10-23', lb: 255 },
  goal: 200,
  weighInDay: 1, // Monday-morning weigh-in prompt
};

// Marquan's daily supplements (edit in Settings → Supplements).
// timing: 'morning' | 'pre' | 'post' | 'evening'
// proteinG: checking it off offers to add that many grams to the protein tracker.
// Tirzepatide is NOT listed here: it's the weekly injection (settings.injectionDay) and is
// added to the checklist automatically on due days only. Electrolytes live in the pre-workout check.
export const DEFAULT_SUPPLEMENTS = [
  { id: 'creatine', name: 'Creatine', dose: '5 g', timing: 'morning' },
  { id: 'protein-shake', name: 'Protein shake', dose: '1 shake', timing: 'post', proteinG: 50 },
];
export const SUPP_TIMINGS = [['morning', 'Morning'], ['pre', 'Pre-workout'], ['post', 'Post-workout'], ['evening', 'Evening']];

// Saved quick foods for the protein tracker (editable in Settings → Quick foods).
export const DEFAULT_QUICK_FOODS = [
  { id: 'qf-shake', name: 'Protein shake', g: 50 },
  { id: 'qf-chicken', name: 'Chicken breast (6 oz)', g: 50 },
  { id: 'qf-yogurt', name: 'Greek yogurt cup', g: 18 },
  { id: 'qf-eggs', name: '3 eggs', g: 18 },
];

// ============================================================================
//  Coach Brooke's final locked plan (Dec 4 2026). Data-driven: the adaptive engine,
//  rest timers, swaps and cues all read from here, so a new plan drops in without code changes.
//  Keyed by exercise id (saved programs on the phone keep working).
//  rir: [lo, hi] · rest: seconds (null = superset A1, rest comes after the pair) · swaps: ranked, #1 first.
// ============================================================================
export const PLAN_DETAILS = {
  // MON UPPER A
  bench_press: { rir: [2, 2], rest: 150, restLabel: '2–3 min', cues: ['Shoulder blades pinned.', 'Feet planted.', 'Bar to lower chest.', 'Press up and slightly back.'], swaps: ['machine_chest_press', 'db_bench_press'], home: ['banded_pushup'] },
  chest_supported_row: { rir: [2, 2], rest: 90, cues: ['Chest stays on the pad.', 'Pull elbows to hips.', 'Squeeze 1 s.'], swaps: ['machine_row', 'one_arm_db_row'] },
  seated_db_shoulder_press: { rir: [2, 2], rest: 90, cues: ['Back on the pad.', 'Ribs down.', 'DBs to ear level.', "Don't clank at the top."], swaps: ['machine_shoulder_press'] },
  lat_pulldown: { rir: [1, 2], rest: 90, cues: ['Slight lean back.', 'Pull to upper chest.', 'Elbows down.', 'No swinging.'], swaps: ['machine_pulldown', 'single_arm_cable_pulldown'] },
  cable_triceps_pushdown: { rir: [1, 2], rest: null, cues: ['Elbows pinned at the sides.', 'Full lockout.'], swaps: ['rope_pushdown', 'overhead_cable_extension'] },
  db_curl: { rir: [1, 2], rest: 60, restLabel: '60 s after the pair', cues: ['Elbows still.', 'No swing.', 'Slow 2 s lowering.'], swaps: ['ez_bar_curl', 'cable_curl'] },
  // WED LOWER A
  box_squat: { rir: [2, 2], rest: 150, restLabel: '2–3 min', cues: ['Brace.', 'Sit back to the box.', "Touch, don't rest.", 'Drive up through mid-foot.'], swaps: ['smith_squat', 'leg_press'] },
  romanian_deadlift: { rir: [2, 2], rest: 90, cues: ['Soft knees.', 'Hips back.', 'Bar close to the legs.', 'Stop at mid-shin or when the back would round.'], swaps: ['db_romanian_deadlift', 'smith_rdl'] },
  leg_press: { rir: [2, 2], rest: 90, cues: ['Feet mid-platform.', 'Lower until the hips start to curl.', "Don't lock the knees."], swaps: ['hack_squat', 'goblet_squat'] },
  seated_leg_curl: { rir: [1, 2], rest: 75, restLabel: '60–75 s', cues: ['Hips down.', 'Curl fully.', 'Slow 2 s on the way back.'], swaps: ['lying_leg_curl', 'stability_ball_leg_curl'] },
  calf_raise: { rir: [1, 2], rest: 60, cues: ['Full stretch with a 1 s pause at the bottom.', 'Full squeeze at the top.'], swaps: ['seated_calf_raise', 'leg_press_calf_raise'] },
  // FRI UPPER B
  incline_db_press: { rir: [2, 2], rest: 150, restLabel: '2–3 min', cues: ['Bench at 30 degrees.', 'Shoulder blades back.', 'DBs over the upper chest.'], swaps: ['incline_machine_press', 'incline_smith_press'] },
  assisted_pullup: { rir: [2, 2], rest: 90, cues: ['Log assistance — less assistance counts as progress.', 'Full hang.', 'Chest to the bar.', 'No kipping.'], swaps: ['lat_pulldown', 'band_assisted_pullup'] },
  cable_fly: { rir: [1, 2], rest: 75, restLabel: '60–75 s', cues: ['Slight bend in the elbows.', 'Hug a tree.', 'Squeeze in the middle.'], swaps: ['pec_deck', 'flat_db_fly'] },
  cable_lateral_raise: { rir: [1, 2], rest: null, cues: ['Lead with the elbow.', 'Raise to shoulder height.', 'No shrug.'], swaps: ['db_lateral_raise', 'machine_lateral_raise'] },
  face_pull: { rir: [1, 2], rest: 60, restLabel: '60 s after the pair', cues: ['Rope to the forehead.', 'Elbows high.', 'Pull the rope apart.'], swaps: ['reverse_pec_deck', 'band_pull_apart'] },
  overhead_cable_extension: { rir: [1, 2], rest: null, cues: ['Elbows forward and in.', 'Full stretch.'], swaps: ['db_overhead_extension', 'ez_skull_crusher'] },
  cable_curl: { rir: [1, 2], rest: 60, restLabel: '60 s after the pair', cues: ['Elbows pinned.', 'Squeeze at the top.'], swaps: ['ez_bar_curl', 'db_curl'] },
  // SAT LOWER B
  trap_bar_deadlift: { rir: [2, 2], rest: 150, restLabel: '2–3 min', cues: ['Stand centered.', 'Brace.', 'Push the floor away.', 'Hips and shoulders rise together.'], swaps: ['db_deadlift', 'smith_rdl'] },
  split_squat: { rir: [2, 2], rest: 90, cues: ['Long stance.', 'Torso tall.', 'Back knee to just above the floor.'], swaps: ['db_reverse_lunge', 'smith_split_squat'] },
  lying_leg_curl: { rir: [1, 2], rest: 75, restLabel: '60–75 s', cues: ['Hips pressed into the pad.', 'Slow 2 s on the way back.'], swaps: ['seated_leg_curl', 'stability_ball_leg_curl'] },
  leg_extension: { rir: [1, 2], rest: 60, cues: ['1 s squeeze at the top.', 'Slow on the way down.'], swaps: ['spanish_squat', 'heels_elevated_goblet_squat'] },
  seated_calf_raise: { rir: [1, 2], rest: null, cues: ['Pause at the stretch.', 'Full squeeze.'], swaps: ['leg_press_calf_raise'] },
  plank: { rir: null, rest: 60, restLabel: '60 s after the pair', cues: ['Log seconds; progress by +5 s.', 'Squeeze the glutes.', 'Ribs down.', 'Straight line.'], swaps: ['dead_bug', 'cable_crunch'] },
};

/** Every rule number from Brooke's plan in one place (the engine reads these). */
export const PLAN_RULES = {
  noLiftDays: [2],              // Tuesday = always rest
  maxLiftDaysInARow: 2,         // never 3 lift days in a row
  walkSteps: [6000, 8000],
  rest: { first: 150, compound: 90, superset: 60, isolation: 75 },
  warmupSets: [1, 2],           // ramp-up sets on the first lift only
  mainLifts: 2,                 // first 2 lifts: never skipped for later ones; drops trigger deload
  gate: { snackDelayMin: [45, 60] },
  dizzy: { promptCount: 2, promptDays: 14, deloadDays: 7 },
  increments: { upperCompound: 5, dbPressPerHand: 5, lowerCompound: 10, small: 5, assistedStep: [5, 10], plankSec: 5 },
  deload: { everyWeeks: 6, days: 7, sets: 2, rir: 3, weightPct: 1, mainLiftDrops: 2, sleepUnder: 6, sleepUnderNights: 2, sleepWindow: 3, sleepLastNightUnder: 5 },
  readiness: { scale: [1, 5], greenMin: 3, lowMax: 2, sleepHoursUnder: 6, yellowSets: 2, yellowRir: 3, redLifts: 2, redSets: 2 },
  rampBack: [
    { minDays: 8, maxDays: 14, sets: 2, pct: 0.9, rir: null, scope: 'firstSessionPerWorkout' },
    { minDays: 15, maxDays: Infinity, sets: 2, pct: 0.85, rir: 3, scope: 'firstWeek' },
  ],
  rxChange: { days: 7, sets: 2, pct: 0.85, rir: 3 },  // personal build only: treated like 15+ days off
  rxChangeDate: '2026-11-29',  // restart on Nov 29 — keep auto-increases conservative that week
  phases: { buildWeeks: 5, deloadWeek: 6, week1: '2026-11-29' },
  stallSwapSessions: 3,          // stall 3 sessions → offer swap #1 for that lift only
  food: { kcalFloor: 1800, protein: 210, kcalIfDizzyOrStall: 2000 },
  // Changes the app must NOT make on its own — it flags them for Coach Brooke instead.
  notAutonomous: ['changing the split', 'moving Tuesday', 'adding exercises, sets or days', 'lowering RIR below 1', 'changing food targets'],
};

// ============================================================================
//  v2.11.0 — Coach Brooke's 12-month plan (approved by Marquan Dec 8 2026).
//  P1 = the plan above, unchanged. P2–P5 templates below; the calendar, wave RIR,
//  Phase 2 gate, techniques and early-deload restarts live in src/periodization.js.
//  Slot extras: w2 = sets in P2 wave 2 when the gate opens · tech = P5 technique on the
//  last set (wave weeks 3–5) · rest = P3 rest override (s).
// ============================================================================
/** Plan details for lifts that only appear in P2–P5 (same shape as PLAN_DETAILS). */
export const PHASE_LIFT_DETAILS = {
  incline_db_curl: { rir: [1, 2], rest: 60, cues: ['Arms hang straight down behind you.', 'Elbows stay back.', 'Slow 2–3 s lowering into the stretch.'], swaps: ['ez_bar_curl', 'cable_curl'] },
  cable_curl_behind_body: { rir: [1, 2], rest: 60, cues: ['Face away from the low pulley.', 'Elbow stays behind the body.', 'Full stretch at the bottom.'], swaps: ['ez_bar_curl', 'db_curl'] },
  hammer_curl: { rir: [1, 2], rest: 60, cues: ['Palms face each other.', 'Elbows pinned.', 'No swing.'], swaps: ['ez_bar_curl', 'cable_curl'] },
  ez_bar_curl: { rir: [1, 2], rest: 60, cues: ['Grip the angled part.', 'Elbows at your sides.', 'Slow lowering.'], swaps: ['cable_curl', 'db_curl'] },
  rope_pushdown: { rir: [1, 2], rest: 60, cues: ['Elbows pinned at the sides.', 'Split the rope at the bottom.', 'Full lockout.'], swaps: ['cable_triceps_pushdown', 'overhead_cable_extension'] },
  v_bar_pushdown: { rir: [1, 2], rest: 60, cues: ['Elbows pinned at the sides.', 'Full lockout, squeeze 1 s.'], swaps: ['rope_pushdown', 'overhead_cable_extension'] },
  cable_pulldown_neutral: { rir: [2, 2], rest: 90, cues: ['Neutral (palms-in) grip.', 'Pull to the upper chest.', 'Elbows down and back.', 'Full stretch each rep.'], swaps: ['machine_pulldown', 'single_arm_cable_pulldown'] },
  low_to_high_cable_fly: { rir: [1, 2], rest: 75, restLabel: '60–75 s', cues: ['Pulleys low.', 'Sweep up to upper-chest height.', 'Squeeze 1 s; slow stretch back.'], swaps: ['pec_deck', 'flat_db_fly'] },
  back_extension_45: { rir: [2, 2], rest: 90, cues: ['Pad at the hip crease.', 'Hinge with a flat back.', "Squeeze the glutes to rise; don't hyperextend."], swaps: ['cable_pull_through', 'db_romanian_deadlift'] },
};

const S = (ex, sets, lo, hi, x = {}) => ({ ex, sets, reps: [lo, hi], ...x });
const A1 = { ss: 'A', ssPos: 1 }, A2 = { ss: 'A', ssPos: 2 }, B1 = { ss: 'B', ssPos: 1 }, B2 = { ss: 'B', ssPos: 2 };
const PERLEG = { note: 'per leg' }, SEC = { note: 'seconds' };
const W = (id, name, short, exercises) => ({ id, name, short, exercises });
/** P2–P5 workouts (ids stay U1/L1/U2/L2 so the rotation and history carry over). P1 = PROGRAM.workouts. */
export const PHASE_WORKOUTS = {
  2: [
    W('U1', 'Upper A', 'UA', [S('bench_press', 4, 6, 8), S('chest_supported_row', 4, 8, 10), S('seated_db_shoulder_press', 3, 8, 10), S('lat_pulldown', 3, 10, 12, { w2: 4 }),
      S('cable_triceps_pushdown', 3, 12, 15, A1), S('incline_db_curl', 3, 10, 12, A2), S('cable_lateral_raise', 3, 12, 15)]),
    W('L1', 'Lower A', 'LA', [S('box_squat', 3, 6, 8, { w2: 4 }), S('romanian_deadlift', 3, 8, 10), S('leg_press', 3, 10, 12), S('seated_leg_curl', 3, 10, 12, { w2: 4 }),
      S('calf_raise', 4, 12, 15, { note: '· 2 s stretch pause' })]),
    W('U2', 'Upper B', 'UB', [S('incline_db_press', 4, 8, 10), S('assisted_pullup', 3, 6, 10, { w2: 4 }), S('cable_fly', 3, 12, 15, { w2: 4 }),
      S('cable_lateral_raise', 3, 12, 15, A1), S('face_pull', 3, 12, 15, A2), S('overhead_cable_extension', 3, 10, 12, B1), S('cable_curl_behind_body', 3, 10, 12, B2)]),
    W('L2', 'Lower B', 'LB', [S('trap_bar_deadlift', 3, 6, 8), S('split_squat', 3, 8, 10, PERLEG), S('lying_leg_curl', 3, 10, 12), S('leg_extension', 3, 12, 15, { w2: 4 }),
      S('back_extension_45', 3, 10, 12), S('seated_calf_raise', 3, 12, 15, A1), S('plank', 3, 30, 45, { ...SEC, ...A2 })]),
  ],
  3: [
    W('U1', 'Upper A', 'UA', [S('bench_press', 4, 4, 6, { rest: 180 }), S('chest_supported_row', 4, 6, 8, { rest: 120 }), S('seated_db_shoulder_press', 3, 6, 8, { rest: 120 }),
      S('cable_pulldown_neutral', 3, 8, 10, { rest: 120 }), S('rope_pushdown', 3, 10, 12, A1), S('ez_bar_curl', 3, 8, 10, A2), S('cable_lateral_raise', 3, 12, 15)]),
    W('L1', 'Lower A', 'LA', [S('box_squat', 4, 4, 6, { rest: 180 }), S('romanian_deadlift', 3, 6, 8, { rest: 120 }), S('leg_press', 3, 8, 10, { rest: 120 }), S('seated_leg_curl', 3, 8, 12),
      S('calf_raise', 4, 10, 15)]),
    W('U2', 'Upper B', 'UB', [S('incline_db_press', 3, 6, 8, { rest: 150 }), S('assisted_pullup', 4, 5, 8, { rest: 180 }), S('cable_fly', 3, 10, 12),
      S('cable_lateral_raise', 3, 12, 15, A1), S('face_pull', 3, 12, 15, A2), S('overhead_cable_extension', 3, 10, 12, B1), S('cable_curl', 3, 10, 12, B2)]),
    W('L2', 'Lower B', 'LB', [S('trap_bar_deadlift', 3, 4, 6, { rest: 180 }), S('split_squat', 3, 6, 8, { ...PERLEG, rest: 120 }), S('lying_leg_curl', 3, 8, 12), S('leg_extension', 3, 12, 15),
      S('back_extension_45', 3, 10, 12, { rest: 120 }), S('seated_calf_raise', 3, 12, 15, A1), S('plank', 3, 30, 45, { ...SEC, ...A2 })]),
  ],
  4: [
    W('U1', 'Upper A', 'UA', [S('incline_db_press', 4, 8, 10, { note: '· 30° bench' }), S('bench_press', 3, 6, 8), S('chest_supported_row', 3, 8, 10),
      S('cable_lateral_raise', 4, 12, 15, A1), S('overhead_cable_extension', 4, 10, 12, A2), S('incline_db_curl', 4, 10, 12, B1), S('rope_pushdown', 3, 12, 15, B2)]),
    W('L1', 'Lower A', 'LA', [S('box_squat', 3, 6, 8), S('romanian_deadlift', 3, 8, 10), S('leg_press', 2, 10, 12), S('seated_leg_curl', 3, 10, 12), S('calf_raise', 3, 12, 15),
      S('cable_lateral_raise', 3, 15, 20, A1), S('ez_bar_curl', 3, 8, 12, A2)]),
    W('U2', 'Upper B', 'UB', [S('seated_db_shoulder_press', 4, 8, 10), S('assisted_pullup', 3, 6, 10), S('lat_pulldown', 3, 10, 12), S('low_to_high_cable_fly', 3, 12, 15),
      S('cable_lateral_raise', 4, 12, 15, A1), S('face_pull', 3, 12, 15, A2), S('cable_curl_behind_body', 4, 10, 12, B1), S('v_bar_pushdown', 3, 10, 12, B2)]),
    W('L2', 'Lower B', 'LB', [S('trap_bar_deadlift', 3, 6, 8), S('split_squat', 2, 8, 10, PERLEG), S('lying_leg_curl', 3, 10, 12), S('leg_extension', 3, 12, 15),
      S('seated_calf_raise', 3, 12, 15, A1), S('plank', 3, 30, 45, { ...SEC, ...A2 }), S('overhead_cable_extension', 3, 10, 12, B1), S('hammer_curl', 3, 10, 12, B2)]),
  ],
  5: [
    W('U1', 'Upper A', 'UA', [S('bench_press', 4, 6, 8), S('chest_supported_row', 4, 8, 10), S('seated_db_shoulder_press', 3, 8, 10), S('lat_pulldown', 3, 10, 12, { tech: 'drop' }),
      S('rope_pushdown', 3, 12, 15, { ...A1, tech: 'myo' }), S('incline_db_curl', 3, 10, 12, { ...A2, tech: 'lp' }), S('cable_lateral_raise', 3, 12, 15, { tech: 'drop' })]),
    W('L1', 'Lower A', 'LA', [S('box_squat', 4, 6, 8), S('romanian_deadlift', 3, 8, 10), S('leg_press', 3, 10, 12), S('seated_leg_curl', 4, 10, 12, { tech: 'lp' }),
      S('calf_raise', 4, 12, 15, { tech: 'lp' })]),
    W('U2', 'Upper B', 'UB', [S('incline_db_press', 4, 8, 10), S('assisted_pullup', 4, 6, 10), S('cable_fly', 3, 12, 15, { tech: 'lp' }),
      S('cable_lateral_raise', 4, 12, 15, { ...A1, tech: 'myo' }), S('face_pull', 3, 12, 15, A2), S('overhead_cable_extension', 3, 10, 12, { ...B1, tech: 'drop' }), S('cable_curl_behind_body', 3, 10, 12, { ...B2, tech: 'myo' })]),
    W('L2', 'Lower B', 'LB', [S('trap_bar_deadlift', 3, 6, 8), S('split_squat', 3, 8, 10, PERLEG), S('lying_leg_curl', 3, 10, 12, { tech: 'lp' }), S('leg_extension', 4, 12, 15, { tech: 'drop' }),
      S('seated_calf_raise', 3, 12, 15, A1), S('plank', 3, 30, 45, { ...SEC, ...A2 })]),
  ],
};

/** Plan details for an exercise id (or {} for off-plan lifts). */
// v2.5.0: the active plan. Coach Brooke's plan uses PLAN_DETAILS / PLAN_RULES unchanged;
// a plan from the plan builder (generated: true) carries its own per-lift details and guards.
let ACTIVE_PLAN = null;
export function setActivePlan(p) { ACTIVE_PLAN = p && p.generated ? p : null; }
export const isGeneratedPlan = () => !!ACTIVE_PLAN;
/** v2.11.0: target-RIR override for today's plan day (wave RIR). Set by logic.applyPhaseCtx; null = per-lift plan RIR. */
let RIR_CTX = null;
export function setRirContext(fn) { RIR_CTX = typeof fn === 'function' ? fn : null; }
export const rirContext = () => (ACTIVE_PLAN ? null : RIR_CTX);
export const activePlan = () => ACTIVE_PLAN;
export const planOf = exId => (ACTIVE_PLAN ? (ACTIVE_PLAN.details && ACTIVE_PLAN.details[exId]) || {} : PLAN_DETAILS[exId] || PHASE_LIFT_DETAILS[exId] || {});
/** Split guards for the active plan (generated plans: no fixed rest weekday, max run = its own schedule). */
export function planRules(cardio = false) {
  // v2.13.0: with the cardio week (Fri Upper B, Sat Lower B, Sun Upper A) three lift days run in a row; never four. Tuesday stays rest.
  if (!ACTIVE_PLAN) return cardio ? { ...PLAN_RULES, maxLiftDaysInARow: 3 } : PLAN_RULES;
  const g = ACTIVE_PLAN.guards || {};
  return { ...PLAN_RULES, noLiftDays: g.noLiftDays || [], maxLiftDaysInARow: g.maxLiftDaysInARow || PLAN_RULES.maxLiftDaysInARow };
}
