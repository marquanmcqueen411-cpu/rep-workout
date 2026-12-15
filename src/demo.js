// v2.10.0 investor demo: a sandbox profile with ~10 weeks of realistic history.
// It lives under its own storage key (store.js DEMO_KEY) and never syncs, so real data is never read, changed or sent.
import { state, save, ymd, addDays, mondayOf, DEMO, DEMO_FLAG, DEMO_KEY } from './store.js';
import { exercise } from './exercises.js';
import { demoNeutral } from './edition.js';
import { CARDIO, cardioRecord } from './cardio.js';

/** v2.10.1: in the demo, neutral wording (no coach / user names). Outside the demo, unchanged. */
export const demoText = html => demoNeutral(html);
import { logKind } from './progression.js';
import { applySyncedTotals, proteinEntriesFromFood } from './foods.js';

// Demo meals: realistic high-protein day, ~1,750–1,900 kcal and ~200–225 g protein
const MEALS_DEMO = [
  ['breakfast', [['Greek yogurt + berries', 230, 30, 4, 22], ['Eggs (3) + toast', 330, 24, 16, 20]]],
  ['lunch', [['Chicken breast, rice + broccoli', 560, 58, 9, 62]]],
  ['dinner', [['Lean beef, potatoes + salad', 540, 52, 14, 50]]],
  ['snacks', [['Protein shake', 160, 40, 2, 6], ['Cottage cheese', 110, 14, 2, 5]]],
];
function demoMeals(dt, k, prog, nMeals) {
  const out = []; let n = 0;
  for (const [meal, items] of MEALS_DEMO.slice(0, nMeals)) for (const [name, kcal, protein, fat, carbs] of items) {
    const bump = Math.round(prog * 6);
    const h = { breakfast: 8, lunch: 12, dinner: 19, snacks: 15 }[meal];
    const ts = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), h, 10 * n, 0).toISOString();
    out.push({ id: `demo-f-${k}-${n++}`, ts, meal, name, qty: 1, grams: 0, servingGrams: 0, servingLabel: '1 serving', kcal: kcal + bump * 4, protein: protein + bump, fat, carbs, source: 'quick' });
  }
  return out;
}
// v2.10.1: store the time taken (the checklist shows it); morning supps ~7:15 AM, later ones after training
let suppDay = new Date();
function suppTime(id, i) {
  const x = state.supplements.find(y => y.id === id) || {};
  const morning = !x.timing || /morning/i.test(x.timing) || i === 0;
  return new Date(suppDay.getFullYear(), suppDay.getMonth(), suppDay.getDate(), morning ? 7 : 19, morning ? 15 : 5).toISOString();
}
function demoSupps(prog) {
  const ids = state.supplements.map(x => x.id); const o = {};
  ids.forEach((id, i) => { if (rnd() < 0.85 + prog * 0.1 || i === 0) o[id] = suppTime(id, i); });
  return o;
}

export const isDemo = () => DEMO;
const LS = () => (typeof localStorage !== 'undefined' ? localStorage : null);

export function enterDemo() { const ls = LS(); if (!ls) return; ls.removeItem(DEMO_KEY); ls.setItem(DEMO_FLAG, '1'); location.reload(); }
export function exitDemo() { const ls = LS(); if (!ls) return; ls.removeItem(DEMO_FLAG); ls.removeItem(DEMO_KEY); location.reload(); }

export function demoBanner() {
  return DEMO ? `<div class="demo-bar" id="demoBar" role="status"><span><b>DEMO</b> · sample profile. Your real data is safe and not shown.</span><button class="btn sm" data-act="exitDemo">Exit demo</button></div>` : '';
}

// Small deterministic noise so the demo looks the same on every open
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const START = { barbell: 135, smith: 115, db: 40, machine: 110, cable: 40 };

/**
 * v2.10.1: demo data follows the plan's weekly schedule exactly.
 *  - Lifts only on days the schedule lists as a lift (the scheduled workout), so no Tuesday lifts and never 3 lift days in a row.
 *  - Class days are logged as classes; walk / rest days stay walk / rest.
 *  - Every demo lift day is logged, so the streak is real (9+ weeks) and the current week is in progress.
 *  - Today is never logged and still has its scheduled workout / rest ahead.
 */
export function seedDemo(today = new Date()) {
  if (!DEMO || state.settings.demoSeeded) return false;
  seed = 7;
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const DAYS = 70;
  const start = mondayOf(addDays(t0, -DAYS));
  state.settings.cycleStart = ymd(start);
  state.settings.displayName = 'Jordan';
  state.settings.testerOnboarded = true; state.settings.planBuilt = true; // skip first-run setup screens (tester)
  state.settings.demoSeeded = true;
  state.sessions = []; state.bodyweight = []; state.daily = {}; state.injections = [];
  const order = state.program.workouts.map(w => w.id); let li = 0; const n = {};
  const ws = state.program.workouts;
  for (let ago = DAYS; ago >= 1; ago--) {
    const dt = addDays(t0, -ago); const k = ymd(dt);
    const sch = state.settings.schedule[dt.getDay()];
    const i = DAYS - ago;
    // bodyweight: 262 → ~248 over 10 weeks, with daily water-weight noise
    const lb = +(262 - i * 0.2 + (rnd() - 0.5) * 2.2).toFixed(1);
    state.bodyweight.push({ date: k, lb });
    // daily habits improve over the 10 weeks; protein hits the 210 g goal most days
    const prog = i / DAYS;
    const d = { protein: 0, kcal: 0, waterOz: 96 + Math.round(rnd() * 24),
      sleep: +(6.6 + rnd() * 1.5).toFixed(1), steps: 6500 + Math.round(prog * 1500) + Math.round(rnd() * 3500), dizzy: false, dizzyNote: '', cls: !!sch && sch.type === 'class' };
    d.foodLog = demoMeals(dt, k, prog, 4);
    suppDay = dt; d.supps = demoSupps(prog);
    d.proteinLog = proteinEntriesFromFood(d); applySyncedTotals(d);
    if (sch && sch.type === 'cardio') d.cardio = cardioRecord({ type: CARDIO.types[Math.floor(i / 7) % 3].id, min: 36 + (i * 7) % 10, avgHr: 118 + (i * 5) % 13 }, new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 7, 30)); // v2.13.0: demo cardio days (no rnd draws, so the rest of the demo data is unchanged)
    state.daily[k] = d;
    if (!sch || sch.type !== 'lift') continue;
    const w = (sch.workout && ws.find(x => x.id === sch.workout)) || ws[li % ws.length]; li++;
    const week = Math.floor(i / 7);
    const st = new Date(dt); st.setHours(17, 40, 0, 0); const en = new Date(st.getTime() + (48 + Math.round(rnd() * 14)) * 60000);
    const exercises = w.exercises.map(slot => {
      const ex = exercise(slot.ex); const kind = logKind(ex); const [lo, hi] = slot.reps || [8, 10];
      n[slot.ex] = (n[slot.ex] || 0) + 1;
      const base = kind === 'assisted' ? 90 : kind === 'weight' ? (START[ex.equip] || 60) : 0;
      const step = ex.equip === 'barbell' ? 5 : ex.equip === 'db' ? 2.5 : 5;
      const weight = kind === 'assisted' ? Math.max(20, base - step * Math.floor(n[slot.ex] / 2)) : kind === 'weight' ? base + step * Math.floor(n[slot.ex] / 2) : 0;
      const sets = Array.from({ length: slot.sets || 3 }, (_, j) => ({ weight, reps: kind === 'timed' ? 30 + 5 * Math.min(4, week >> 1) : Math.max(lo, hi - j - (rnd() < 0.3 ? 1 : 0)) }));
      return { exId: slot.ex, reps: slot.reps, sets };
    });
    state.sessions.push({ id: 'demo' + k, workoutId: w.id, workoutName: w.name, start: st.toISOString(), end: en.toISOString(), date: k, week: (week % 6) + 1, deload: false, badDay: false, status: 'done', exercises });
  }
  // Weigh in this morning too, so Progress isn't missing the latest point.
  state.bodyweight.push({ date: ymd(t0), lb: +(248 - rnd() * 0.6).toFixed(1), baseline: false });
  // Today: breakfast + a snack logged so far, one supplement taken.
  const tk = ymd(t0);
  const td = { protein: 0, kcal: 0, waterOz: 40, sleep: 7.4, steps: 3100, dizzy: false, dizzyNote: '', cls: false };
  td.foodLog = demoMeals(t0, tk, 1, 1);
  suppDay = t0; td.supps = { [state.supplements[0]?.id || 'x']: new Date(t0.getFullYear(), t0.getMonth(), t0.getDate(), 7, 15).toISOString() };
  td.proteinLog = proteinEntriesFromFood(td); applySyncedTotals(td);
  state.daily[tk] = td;
  // v2.12.0: demo-only Garmin-style sleep (score, resting HR, stage totals) built from the demo's own hours. Never in a real profile.
  state.garminDays = [];
  for (let ago = 13; ago >= 0; ago--) {
    const k = ymd(addDays(t0, -ago)); const dd = state.daily[k]; if (!dd || !(dd.sleep > 0)) continue;
    const mins = Math.round(dd.sleep * 60); const deep = Math.round(mins * (0.15 + rnd() * 0.06)); const rem = Math.round(mins * (0.19 + rnd() * 0.05));
    state.garminDays.push({ date: k, sleepH: dd.sleep, sleepScore: Math.max(45, Math.min(95, Math.round(50 + (dd.sleep - 5.6) * 15 + rnd() * 8))), rhr: 57 + Math.round(rnd() * 6),
      deepS: deep * 60, lightS: (mins - deep - rem) * 60, remS: rem * 60, awakeS: Math.round(8 + rnd() * 22) * 60 });
  }
  if (state.program && typeof state.program.name === 'string') state.program.name = state.program.name.replace(/^(Coach Brooke|your coach|the program) — /, '');
  save();
  return true;
}
