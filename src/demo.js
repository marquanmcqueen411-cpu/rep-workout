// v2.10.0 investor demo: a sandbox profile with ~10 weeks of realistic history.
// It lives under its own storage key (store.js DEMO_KEY) and never syncs, so real data is never read, changed or sent.
import { state, save, ymd, addDays, mondayOf, DEMO, DEMO_FLAG, DEMO_KEY } from './store.js';
import { exercise } from './exercises.js';
import { logKind } from './progression.js';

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

/** Fill the (empty) demo state. Safe to call only in demo mode. */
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
  for (let ago = DAYS; ago >= 1; ago--) {
    const dt = addDays(t0, -ago); const k = ymd(dt);
    const sch = state.settings.schedule[dt.getDay()];
    // bodyweight: 262 → ~248 over 10 weeks, with daily water-weight noise
    const lb = +(262 - (DAYS - ago) * 0.2 + (rnd() - 0.5) * 2.2).toFixed(1);
    state.bodyweight.push({ date: k, lb });
    state.daily[k] = { protein: 185 + Math.round(rnd() * 35), kcal: 1720 + Math.round(rnd() * 180), waterOz: 80 + Math.round(rnd() * 30), sleep: +(6.2 + rnd() * 1.8).toFixed(1), steps: 6200 + Math.round(rnd() * 4200), dizzy: false, dizzyNote: '', cls: sch && sch.type === 'class' };
    if (!sch || sch.type !== 'lift' || rnd() < 0.08) continue; // the odd missed day looks real
    const w = state.program.workouts.find(x => x.id === (sch.workout || order[li % order.length])) || state.program.workouts[li % order.length]; li++;
    const week = Math.floor((DAYS - ago) / 7);
    const st = new Date(dt); st.setHours(17, 40, 0, 0); const en = new Date(st.getTime() + (48 + Math.round(rnd() * 14)) * 60000);
    const exercises = w.exercises.map(slot => {
      const ex = exercise(slot.ex); const kind = logKind(ex); const [lo, hi] = slot.reps || [8, 10];
      n[slot.ex] = (n[slot.ex] || 0) + 1;
      const base = kind === 'assisted' ? 90 : kind === 'weight' ? (START[ex.equip] || 60) : 0;
      const step = ex.equip === 'barbell' ? 5 : ex.equip === 'db' ? 2.5 : 5;
      const weight = kind === 'assisted' ? Math.max(20, base - step * Math.floor(n[slot.ex] / 2)) : kind === 'weight' ? base + step * Math.floor(n[slot.ex] / 2) : 0;
      const sets = Array.from({ length: slot.sets || 3 }, (_, i) => ({ weight, reps: kind === 'timed' ? 30 + 5 * Math.min(4, week >> 1) : Math.max(lo, hi - i - (rnd() < 0.3 ? 1 : 0)) }));
      return { exId: slot.ex, reps: slot.reps, sets };
    });
    state.sessions.push({ id: 'demo' + k, workoutId: w.id, workoutName: w.name, start: st.toISOString(), end: en.toISOString(), date: k, week: (week % 6) + 1, deload: false, badDay: false, status: 'done', exercises });
  }
  save();
  return true;
}
