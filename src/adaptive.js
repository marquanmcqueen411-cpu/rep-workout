// v2.11.1 restart rule
const RESTART_FIRST_LIFT = '2026-12-09';
const RESTART_NO_RAMP_MAX_GAP = 14;
// v2.4.0 adaptive plan. Pure helpers (unit tested). Coach Brooke's program stays the base:
// these only change the prescription (load, reps, sets) — never the exercises, split or rotation.
import { roundTo } from './progression.js';
import { PLAN_RULES } from './program.js';

const DAY = 86400000;
const pad = n => String(n).padStart(2, '0');
const ymdOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };

/** Adaptive is on unless the person turned it off (missing = on, so old data keeps working). */
export const adaptiveOn = settings => !settings || settings.adaptive !== false;

// ---- Effort: one tap per exercise → RIR on the checked sets that have none
export const EFFORT = { easy: { rir: 3, label: 'Easy' }, good: { rir: 2, label: 'Good' }, hard: { rir: 1, label: 'Hard' } };
export function effortRir(effort) { return EFFORT[effort] ? EFFORT[effort].rir : null; }
/** Sets with RIR filled in from the exercise's effort tap where the set has no RIR of its own. */
export function withEffort(sets, effort) {
  const r = effortRir(effort);
  if (r == null) return sets || [];
  return (sets || []).map(s => (s && (s.rir === null || s.rir === undefined || s.rir === '') ? { ...s, rir: r } : s));
}

// ---- Readiness (Coach Brooke): energy, sleep, soreness 1–5 each + sleep hours, food gate, lightheaded
export const READINESS_QS = [['energy', 'Energy', '1 drained · 5 great'], ['sleep', 'Sleep quality', '1 awful · 5 great'], ['soreness', 'Soreness', '1 very sore · 5 fresh']];
export const SLEEP_HOURS = [{ v: 4.5, label: '<5 h' }, { v: 5.5, label: '5–6 h' }, { v: 6.5, label: '6–7 h' }, { v: 7.5, label: '7+ h' }];
const okScore = v => Number.isInteger(v) && v >= 1 && v <= 5;
/**
 * @param r { energy, sleep, soreness (1–5), sleepHours, ate (bool), lightheaded (bool) }
 * @returns null (skipped, no flags) | { level: 'green'|'yellow'|'red', walk?, badDay?, sets?, rir?, noIncrease?, text }
 */
export function readiness(r = {}, R = PLAN_RULES.readiness) {
  const vals = READINESS_QS.map(([k]) => r[k]).filter(okScore);
  const lows = vals.filter(v => v <= R.lowMax).length;
  if (r.lightheaded === true) return { level: 'red', walk: true, badDay: true, text: 'Red: felt lightheaded → skip lifting today and walk instead.' };
  const red = [];
  if (r.ate === false) red.push("didn't eat pre-lift");
  if (lows >= 2) red.push(`${lows} items at 1–2`);
  if (red.length) return { level: 'red', badDay: true, text: `Red: ${red.join(', ')} → bad-day mode: first ${R.redLifts} lifts × ${R.redSets} sets, then home.` };
  const yellow = [];
  if (lows === 1) yellow.push('one item at 1–2');
  if (r.sleepHours != null && r.sleepHours !== '' && +r.sleepHours < R.sleepHoursUnder) yellow.push(`slept under ${R.sleepHoursUnder} h`);
  if (yellow.length) return { level: 'yellow', sets: R.yellowSets, rir: R.yellowRir, noIncrease: true, note: `Yellow day (${yellow.join(', ')})`, text: `Yellow: ${yellow.join(', ')} → all lifts at ${R.yellowSets} sets, same weights, RIR ${R.yellowRir}, no weight increases today.` };
  if (vals.length === READINESS_QS.length && vals.every(v => v >= R.greenMin)) return { level: 'green', text: 'Green: all 3 or better → full session.' };
  return null;
}

// ---- Days off → ramp back (Coach Brooke)
export function daysOff(lastYmd, now = new Date()) {
  if (!lastYmd) return null;
  return Math.round((parse(typeof now === 'string' ? now : ymdOf(now)) - parse(lastYmd)) / DAY);
}
/**
 * The latest return from a layoff. liftDates = completed-lift ymd strings; today = ymd.
 * @returns null | { gap, returnYmd, sinceReturn }
 */
export function layoffReturn(liftDates, today) {
  const all = [...new Set([...(liftDates || [])].filter(d => d && d <= today))].sort();
  if (!all.length) return null;
  if (all[all.length - 1] !== today) all.push(today);
  for (let j = all.length - 1; j > 0; j--) {
    const gap = daysOff(all[j - 1], all[j]);
    if (gap >= 8) {
      // v2.11.1 restart: Brooke — the missed week before the restart's first lift (Wed Dec 9) is the "same weights" case, no ramp-back.
      if (gap <= RESTART_NO_RAMP_MAX_GAP && all[j - 1] < RESTART_FIRST_LIFT && all[j] >= RESTART_FIRST_LIFT) return null;
      return { gap, returnYmd: all[j], sinceReturn: daysOff(all[j], today) };
    }
  }
  return null;
}
/** Ramp-back for this workout today, or null. doneSinceReturn = this workout was already done since the return. */
export function rampBack(ret, doneSinceReturn = false, R = PLAN_RULES.rampBack) {
  if (!ret) return null;
  const rule = R.find(x => ret.gap >= x.minDays && ret.gap <= x.maxDays);
  if (!rule) return null;
  if (rule.scope === 'firstSessionPerWorkout' && doneSinceReturn) return null;
  if (rule.scope === 'firstWeek' && ret.sinceReturn >= 7) return null;
  const pct = Math.round(rule.pct * 100);
  return { sets: rule.sets, pct: rule.pct, rir: rule.rir, gap: ret.gap,
    note: `Ramp-back (${ret.gap} days off): ${rule.sets} sets at ~${pct}%${rule.rir ? `, RIR ${rule.rir}` : ''}`,
    text: rule.scope === 'firstWeek' ? `${ret.gap} days off → first week back: ${rule.sets} sets per lift, ~${pct}% weight, RIR ${rule.rir}. Then normal progression.`
      : `${ret.gap} days off → first session of each workout: ${rule.sets} sets per lift at ~${pct}% weight, then full sessions.` };
}
/**
 * Change in the personal build's weekly injection (same handling as 15+ days off) — never used by the tester build.
 * Weights logged before the change: ~85%, 2 sets, RIR 3. Weights set since: hold, no auto-increase that week.
 */
export function rxRamp(changeYmd, today, lastLoggedYmd, R = PLAN_RULES.rxChange) {
  if (!changeYmd) return null;
  const d = daysOff(changeYmd, today);
  if (d == null || d < 0 || d >= R.days) return null;
  if (lastLoggedYmd && lastLoggedYmd < changeYmd) return { sets: R.sets, pct: R.pct, rir: R.rir, noIncrease: true, note: `Change week (since ${changeYmd.slice(5)}): ${R.sets} sets at ~${Math.round(R.pct * 100)}%, RIR ${R.rir}` };
  return { noIncrease: true, note: `Change week (since ${changeYmd.slice(5)}): no weight increases` };
}
/**
 * Apply today's changes (ramp-back, change week, readiness) to a lift's suggestion.
 * Fewest sets, lowest %, highest RIR win. Never adds sets, never raises weight.
 */
export function dayAdjust(sg, mods = [], { assisted = false, inc = 5 } = {}) {
  const ms = (mods || []).filter(Boolean);
  if (!sg || !ms.length || sg.kind === 'deload') return sg;
  let sets = sg.sets, pct = 1, rir = null, noInc = false; const notes = [];
  for (const m of ms) {
    if (m.sets) sets = Math.min(sets, m.sets);
    if (m.pct && m.pct < pct) pct = m.pct;
    if (m.rir) rir = Math.max(rir || 0, m.rir);
    if (m.noIncrease) noInc = true;
    if (m.note) notes.push(m.note);
  }
  const out = { ...sg, sets, adjusted: true, ...(rir ? { rir } : {}), light: sets < sg.sets || pct < 1 || !!rir };
  let W = sg.weight;
  if (!sg.first && W != null) {
    if (noInc && sg.up && sg.lastW != null) { W = sg.lastW; out.kind = 'hold'; out.up = false; }
    if (pct < 1 && +W > 0) W = assisted ? roundTo(W / pct, inc, 'up') : Math.min(+W - inc, roundTo(W * pct, inc, 'down'));
    W = Math.max(0, W);
    if (pct < 1) { out.kind = 'reduce'; out.reduce = true; out.up = false; }
  }
  out.weight = W;
  out.weights = Array(sets).fill(W ?? null);
  out.targets = (sg.targets || []).slice(0, sets);
  const wTxt = sg.first || W == null ? '' : ` → ${+(+W).toFixed(1)} lb${assisted ? ' assist' : ''}`;
  out.text = `${notes.join(' · ')}${wTxt}. ${sg.text}`;
  return out;
}

// ---- Split guards (Coach Brooke): never lift on Tuesday, never 3 lift days in a row
export function liftGuard(today, liftDates, R = PLAN_RULES) {
  const d = parse(today);
  if (R.noLiftDays.includes(d.getDay())) return { ok: false, key: 'tuesday', text: "Tuesday is always a rest day in Coach Brooke's plan. No lifting today. Rest, or walk 6–8k steps." };
  const set = new Set(liftDates || []);
  const prev = Array.from({ length: R.maxLiftDaysInARow }, (_, i) => ymdOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i - 1)));
  if (prev.every(k => set.has(k))) return { ok: false, key: 'three', text: `You lifted the last ${R.maxLiftDaysInARow} days. Never ${R.maxLiftDaysInARow + 1} lift days in a row: walk 6–8k steps today instead.` };
  return { ok: true };
}

// ---- Dizziness: 2 logs in 14 days → show the dizziness prompt
export function dizzyPromptDue(events = [], now = new Date(), R = PLAN_RULES.dizzy) {
  const cut = now.getTime() - R.promptDays * DAY;
  return events.filter(e => e && new Date(e.ts).getTime() >= cut).length >= R.promptCount;
}

// ---- Fixed plan (adaptive off): same weight as last time, plan reps, no automatic changes
export function fixedPlan(sg) {
  if (!sg || sg.first || sg.kind === 'deload') return sg;
  const last = sg.last ? ` Last time: ${sg.last}.` : '';
  const w = sg.lastWeight ?? sg.weight;
  return { ...sg, kind: 'fixed', up: false, reduce: false, stall: false, text: `Fixed plan (adaptive off): same weight as last time, plan reps — change any number yourself.${last}`,
    weight: w, weights: (sg.weights || []).map(() => w), targets: (sg.targets || []).map(t => (sg.lo != null ? sg.lo : t)) };
}

