// v2.15.0 — four small plan notes (approved Dec 23 2026). Guidance only: no exercise, rep range, phase,
// weekly layout, deload or food target changes. Pure helpers, unit tested in tests/v2150.test.mjs.
import { logKind } from './progression.js';

// ---------------------------------------------------------------- 1. Small isolation progression
/**
 * Small isolation moves where +5 lb is a big jump: upper-body isolation lifts logged by weight
 * (cable / DB / machine lateral raises, curls, pushdowns, extensions, flies, face pulls, rear-delt raises).
 * Lower-body isolation (leg curl, leg extension, calves) and bodyweight / timed moves are not included.
 */
export function isSmallIsolation(ex) {
  return !!ex && !!ex.isolation && ex.region === 'upper' && logKind(ex) === 'weight';
}
export const SMALL_ISO_CUE = 'Small isolation: when all sets hit the top of the range, use the smallest jump your gym has (a micro-plate or the next small stack pin) or add reps first, then go up. No need to force +5 lb.';
export const SMALL_ISO_RULE = 'Small isolation moves (cable lateral raises, curls, pushdowns, extensions): when all sets hit the top of the range, use the smallest jump available (micro-jump) or add reps first (rep-first), instead of forcing +5 lb.';
/** Short tag for the suggestion line when the engine says "go up" on a small isolation lift. */
export const SMALL_ISO_UP = 'Small isolation: smallest jump available or add reps first is fine. No need to force +5 lb.';

// ---------------------------------------------------------------- 2. Gradual aerobic ramp (separate from lifting)
export const AEROBIC_RAMP = [
  { id: 'w3', from: 3, to: 4, label: 'Weeks 3–4', mon: '35–45 min Zone 2', thu: '20–30 min brisk walk', extra: '', total: '55–75 min/wk' },
  { id: 'w5', from: 5, to: 6, label: 'Weeks 5–6', mon: '40–45 min Zone 2', thu: '30–40 min brisk walk', extra: '10–20 min optional easy walks', total: '80–105 min/wk' },
  { id: 'w7', from: 7, to: 10, label: 'Weeks 7–10', mon: '45–50 min Zone 2', thu: '40–45 min brisk walk', extra: '25–40 min easy walks', total: '110–135 min/wk' },
  { id: 'w11', from: 11, to: Infinity, label: 'Weeks 11+', mon: '50 min Zone 2', thu: '45 min brisk walk', extra: '~55 min easy walks', total: '150 min/wk' },
];
export const AEROBIC_HOLD = 'Hold or reduce cardio if lower-body recovery or adherence dips. Cardio stays separate from lifting.';
/** Ramp tier for a plan week (weeks 1–2 → the first tier, marked upcoming). */
export function aerobicTier(planWeek) {
  const w = +planWeek || 0;
  if (w < 3) return { tier: AEROBIC_RAMP[0], upcoming: true };
  return { tier: AEROBIC_RAMP.find(t => w >= t.from && w <= t.to) || AEROBIC_RAMP[AEROBIC_RAMP.length - 1], upcoming: false };
}

// ---------------------------------------------------------------- 3. Bad-day safety
export const BAD_DAY_SAFETY = 'Bad-day mode (2 lifts × 2 sets) is for low energy or low time only. Never use it to push through dizziness: dizzy = stop immediately.';

// ---------------------------------------------------------------- 4. Nutrition cues + weekly waist
export const NUTRITION_CUES = {
  proteinFloor: 180,
  fiber: '25–30 g/day',
  bump: '2,000–2,200 kcal',
};
/** Waist entries from the daily records: [{ date, inches }] oldest first. Stored as state.daily[date].waist (inches). */
export function waistEntries(daily = {}) {
  return Object.entries(daily || {})
    .filter(([, d]) => d && typeof d === 'object' && d.waist != null && d.waist !== '' && isFinite(+d.waist) && +d.waist > 0)
    .map(([date, d]) => ({ date, inches: +(+d.waist).toFixed(1) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
/** Parse a typed waist value: 10–80 in, rounded to 0.1. Returns null when invalid. */
export function parseWaist(v) {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : +v;
  if (!isFinite(n) || n < 10 || n > 80) return null;
  return Math.round(n * 10) / 10;
}
/** Latest waist with change vs the one before and vs the first (baseline). */
export function waistSummary(entries) {
  const e = entries || [];
  if (!e.length) return null;
  const latest = e[e.length - 1], prev = e.length > 1 ? e[e.length - 2] : null, base = e[0];
  const r1 = x => Math.round(x * 10) / 10;
  return { latest, prev, base, vsPrev: prev ? r1(latest.inches - prev.inches) : null, vsBase: e.length > 1 ? r1(latest.inches - base.inches) : null, count: e.length };
}
