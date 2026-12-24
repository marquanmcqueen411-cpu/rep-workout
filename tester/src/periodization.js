// v2.11.0 — the program's 12-month plan (approved by you Dec 8 2026). Pure, unit tested.
//  • Weeks run Sun–Sat. Week 1 = Sun 2026-11-29. 9 waves of 6 weeks (P1 ×1, P2–P5 ×2) = 54 weeks.
//  • Week 6 of every wave is a deload (2 sets, same weight, RIR 3, no techniques).
//  • Early deload (7 days) ends the current wave; a new 6-week wave starts the Sunday of the
//    week the deload ends in, so every later date moves (the calendar below is the on-time plan).
//  • Wave RIR (P2–P5, weeks 1–5): compounds 3,3,2,2,2 · isolation 3,2,2,1,1. P1: compounds 2, isolation 1–2.
//  • Phase 2 gate: wave-2 "(w2)" extra sets only if every main lift progressed in wave 1 and sleep was OK.
//  • P5 techniques: weeks 3–5 of each wave, last set only, the tagged lifts only, never on a deload.
import { PHASE_WORKOUTS, PLAN_RULES, PROGRAM } from './program.js';

export const PLAN_START = '2026-12-06'; // v2.11.1: your coach Dec 8 — restart, week 1 = Sun Dec 6 2026 (+7 days); first lift Wed Dec 9 Lower A
/** Early deloads that start on/after this day move the calendar (the plan was written on Dec 8 with the history before it). */
export const SHIFT_FROM = '2026-12-09'; // early deloads from Wed Dec 9 (the restart's first lift) on move the calendar
export const WAVE_WEEKS = 6;
export const PHASES = [
  { n: 1, key: 'P1', name: 'Base', waves: 1, focus: 'Base strength and technique' },
  { n: 2, key: 'P2', name: 'Volume', waves: 2, focus: 'More sets, more muscle' },
  { n: 3, key: 'P3', name: 'Strength + Size', waves: 2, focus: 'Heavier, lower reps, longer rest' },
  { n: 4, key: 'P4', name: 'Arms · Delts · Upper chest', short: 'Arms/Delts', waves: 2, focus: 'Arms, delts and upper chest first; legs on maintenance' },
  { n: 5, key: 'P5', name: 'Peak', waves: 2, focus: 'Full volume plus intensity techniques' },
];
export const WAVES = PHASES.flatMap(p => Array.from({ length: p.waves }, (_, i) => ({ phase: p.n, wave: i + 1 })));
export const TOTAL_WEEKS = WAVES.length * WAVE_WEEKS; // 54
export const WAVE_RIR = { compound: [3, 3, 2, 2, 2], isolation: [3, 2, 2, 1, 1] };
export const TECH = {
  drop: { label: 'Drop set', short: 'drop', text: 'After the last set: drop the load 20–25% and go again to RIR 0–1.' },
  myo: { label: 'Myo-reps', short: 'myo', text: '12–15 reps to RIR 1, rest 15–20 s, then mini-sets of 3–5 reps (up to 4). Stop when you get fewer than 3.' },
  lp: { label: 'Lengthened partials', short: 'lp', text: 'After the last full rep, do 3–6 partial reps in the stretched half of the movement.' },
};
export const SAFETY_LINE = 'Carbs + protein 1–2 h before, plus electrolytes. Dizzy = stop.';

const pad = n => String(n).padStart(2, '0');
export const ymdOf = d => (typeof d === 'string' ? d.slice(0, 10) : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addYmd = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymdOf(d); };
const sundayOnOrAfter = s => { const d = parse(s); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return ymdOf(d); };
export const sundayOf = s => { const d = parse(s); d.setDate(d.getDate() - d.getDay()); return ymdOf(d); };
const daysBetween = (a, b) => Math.round((Date.UTC(...b.split('-').map((v, i) => (i === 1 ? v - 1 : +v))) - Date.UTC(...a.split('-').map((v, i) => (i === 1 ? v - 1 : +v)))) / 86400000);
export const phaseInfo = n => PHASES[n - 1];

/** Early-deload start days that move the calendar (from settings.earlyDeload + settings.deloadLog). */
export function earlyStarts(settings = {}) {
  const out = [...(settings.deloadLog || []), settings.earlyDeload].filter(e => e && e.from && e.from >= SHIFT_FROM).map(e => e.from);
  return [...new Set(out)].sort();
}

/** Wave list with real dates (early deloads end a wave and start the next one). */
export function planWaves(early = [], count = WAVES.length, anchor = PLAN_START) {
  const ev = [...new Set(early)].filter(f => f >= SHIFT_FROM).sort();
  const out = []; let start = anchor;
  for (let idx = 0; idx < count; idx++) {
    const accEnd = addYmd(start, 35);
    const e = ev.find(f => f >= start && f < accEnd) || null;
    const next = e ? sundayOnOrAfter(addYmd(e, 7)) : addYmd(start, 42); // early: 7 days off, then the next Sunday starts the new wave
    const w = WAVES[Math.min(idx, WAVES.length - 1)];
    out.push({ idx, phase: w.phase, wave: w.wave, start, deloadFrom: e || accEnd, deloadTo: e ? addYmd(e, 6) : addYmd(start, 41), next, end: addYmd(next, -1), early: !!e, extra: idx >= WAVES.length });
    start = next;
  }
  return out;
}

/**
 * Where a date sits in the plan.
 * → { phase, phaseName, wave, waveIdx, week (1–6 in the wave), planWeek (1–54), of: 54, deload, early,
 *     deloadFrom, deloadTo, waveStart, phaseStart, phaseEnd, complete, before }
 */
export function planPosition(date = new Date(), early = [], anchor = PLAN_START) {
  const k = ymdOf(date);
  if (k < anchor) {
    const ws = planWaves(early, 1, anchor)[0];
    return decorate({ ...ws, waveIdx: 0, week: 0, planWeek: 0, deload: false, before: true, daysToStart: daysBetween(k, anchor) }, early, anchor);
  }
  let n = WAVES.length; let waves = planWaves(early, n, anchor);
  for (let i = 0; i < 2000; i++) {
    if (i >= waves.length) { n += 9; waves = planWaves(early, n, anchor); }
    const w = waves[i];
    const inEarly = w.early && k >= w.deloadFrom && k <= w.deloadTo;
    if (k < w.next || inEarly) {
      const week = Math.min(WAVE_WEEKS, Math.floor(daysBetween(w.start, k) / 7) + 1);
      const deload = inEarly || (!w.early && week === WAVE_WEEKS);
      return decorate({ ...w, waveIdx: i, week, planWeek: Math.min(i, WAVES.length - 1) * WAVE_WEEKS + week + (i >= WAVES.length ? (i - WAVES.length + 1) * WAVE_WEEKS : 0), deload, earlyDeload: inEarly }, early, anchor);
    }
  }
  throw new Error('planPosition: date too far out');
}
function decorate(p, early, anchor) {
  const ph = phaseInfo(p.phase);
  const all = planWaves(early, Math.max(p.waveIdx + 1, WAVES.length), anchor);
  const same = all.filter(w => w.phase === p.phase && !w.extra);
  const phaseStart = (same[0] || p).start;
  const last = same[same.length - 1] || p;
  return { ...p, phaseName: ph.name, phaseShort: ph.short || ph.name, phaseKey: ph.key, focus: ph.focus, of: TOTAL_WEEKS, waveStart: p.start,
    phaseStart, phaseEnd: last.end, complete: p.waveIdx >= WAVES.length, wavesInPhase: ph.waves };
}

/** Target RIR for a lift on this plan day: { lo, hi, label }. */
export function waveRir(pos, isolation, p1Rir = null) {
  if (pos.deload) return { lo: 3, hi: 3, label: 'RIR 3' };
  let lo, hi;
  if (pos.phase === 1 || pos.before) [lo, hi] = p1Rir || (isolation ? [1, 2] : [2, 2]);
  else { const i = Math.max(1, Math.min(5, pos.week)) - 1; lo = hi = (isolation ? WAVE_RIR.isolation : WAVE_RIR.compound)[i]; }
  lo = Math.max(1, lo); hi = Math.max(1, hi);
  return { lo, hi, label: lo === hi ? `RIR ${lo}` : `RIR ${lo}–${hi}` };
}
/** "RIR 3 · iso 2" chip text for the day. */
export function waveRirShort(pos) {
  if (pos.deload) return 'RIR 3';
  if (pos.phase === 1 || pos.before) return 'RIR 2 · iso 1–2';
  const c = waveRir(pos, false), i = waveRir(pos, true);
  return c.lo === i.lo ? `RIR ${c.lo}` : `RIR ${c.lo} · iso ${i.lo}`;
}

/** Is a P5 technique on today? (weeks 3–5 of a wave, not a deload) */
export const techWeek = pos => pos.phase === 5 && !pos.deload && pos.week >= 3 && pos.week <= 5;

/**
 * Workouts for a plan day: P1 = his saved program (keeps permanent swaps); P2–P5 = your coach's templates.
 * Sets: P2 wave 2 uses the (w2) sets when the gate is open. Each slot gets tech only when it applies today.
 */
export function workoutsFor(pos, p1Workouts, { gateOpen = false, phaseSwaps = [] } = {}) {
  const p1Phase = pos.phase === 1 || pos.before;
  const src = p1Phase ? p1Workouts : PHASE_WORKOUTS[pos.phase];
  const tech = techWeek(pos);
  // v2.11.1: the plan's own exercise for each slot (permanent swaps are keyed by it)
  const planIds = (p1Phase ? PROGRAM.workouts : src).reduce((m, w) => ({ ...m, [w.id]: w.exercises.map(x => x.ex) }), {});
  const swaps = (phaseSwaps || []).filter(s => s && s.from && s.to && s.phase <= Math.max(1, pos.phase));
  return JSON.parse(JSON.stringify(src)).map(w => ({ ...w, exercises: w.exercises.map((x, xi) => {
    const o = { ...x };
    o.planEx = (planIds[w.id] && planIds[w.id][xi]) || x.ex;
    if (!p1Phase) { const sw = latestSwap(swaps, o.planEx); if (sw && sw.to !== o.planEx) o.ex = sw.to; }
    if (pos.phase === 2 && pos.wave === 2 && gateOpen && x.w2) o.sets = x.w2;
    delete o.w2;
    if (!tech || !x.tech) delete o.tech;
    return o;
  }) }));
}

const score = (sets, kind) => {
  const top = kind === 'assisted' ? Math.min(...sets.map(s => +s.weight || 0)) : Math.max(...sets.map(s => +s.weight || 0));
  const reps = sets.filter(s => (+s.weight || 0) === top).reduce((a, s) => a + (+s.reps || 0), 0);
  return { top, reps };
};
/** Did a lift progress across a date window? Compares the first and last normal session (load first, then reps at that load). */
export function liftProgressed(sessions, exId, from, to, kind = 'weight') {
  const ss = (sessions || []).filter(s => (s.status === 'done' || s.status === 'ended') && s.date >= from && s.date <= to && !s.deload && !s.badDay && !s.light)
    .map(s => ({ date: s.date, start: s.start || s.date, e: (s.exercises || []).find(e => e.exId === exId) }))
    .filter(x => x.e && (x.e.sets || []).some(t => +t.reps > 0)).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  if (ss.length < 2) return { progressed: false, sessions: ss.length, why: 'not enough sessions logged' };
  const done = x => x.e.sets.filter(t => +t.reps > 0);
  const a = score(done(ss[0]), kind), b = score(done(ss[ss.length - 1]), kind);
  const timed = kind === 'timed' || kind === 'reps';
  const better = timed ? b.reps > a.reps : kind === 'assisted' ? (b.top < a.top || (b.top === a.top && b.reps > a.reps)) : (b.top > a.top || (b.top === a.top && b.reps > a.reps));
  return { progressed: better, sessions: ss.length, why: better ? 'progressed' : 'no progress' };
}
/** Sleep OK for the gate: no night under 5 h, and not 2+ nights under 6 h, in the last 7 days of wave 1 (unlogged nights don't count against him). */
export function sleepOk(sleepOf, endYmd) {
  const nights = Array.from({ length: 7 }, (_, i) => sleepOf(addYmd(endYmd, -i))).filter(v => v != null && v !== '' && !isNaN(+v)).map(Number);
  const bad = nights.some(v => v < PLAN_RULES.deload.sleepLastNightUnder) || nights.filter(v => v < PLAN_RULES.deload.sleepUnder).length >= 2;
  return { ok: !bad, nights };
}
/**
 * Phase 2 gate (judged with data from P2 wave 1 only, so it can't flip later).
 * → { applies, open, pending, lifts:[{exId, progressed}], sleep, text }
 */
export function phase2Gate({ sessions = [], sleepOf = () => null, kindOf = () => 'weight', early = [], anchor = PLAN_START, date = new Date() } = {}) {
  const waves = planWaves(early, WAVES.length, anchor);
  const w1 = waves.find(w => w.phase === 2 && w.wave === 1), w2 = waves.find(w => w.phase === 2 && w.wave === 2);
  const main = [...new Set(PHASE_WORKOUTS[2].flatMap(w => w.exercises.slice(0, PLAN_RULES.mainLifts).map(x => x.ex)))];
  const to = addYmd(w1.deloadFrom, -1);
  const lifts = main.map(exId => ({ exId, ...liftProgressed(sessions, exId, w1.start, to, kindOf(exId)) }));
  const sleep = sleepOk(sleepOf, to);
  const open = lifts.every(l => l.progressed) && sleep.ok;
  const pending = ymdOf(date) < w2.start;
  const miss = lifts.filter(l => !l.progressed).length;
  const text = open ? 'Wave 2: every main lift progressed in wave 1 and sleep was OK → the (w2) extra sets are on.'
    : `Wave 2 holds wave-1 sets: ${[miss ? `${miss} of ${lifts.length} main lifts didn't progress in wave 1` : '', sleep.ok ? '' : 'sleep was short at the end of wave 1'].filter(Boolean).join('; ')}.`;
  return { applies: true, open, pending, lifts, sleep, from: w1.start, to, wave2Start: w2.start, text };
}

/** Rescans every 4 weeks from Mon Dec 21 2026. Next = the latest due date with no scan since, else the next one. */
export const RESCAN_FROM = '2026-12-21';
export function rescanDue(bodyweight, date = new Date()) {
  const k = ymdOf(date);
  if (k < RESCAN_FROM) return { next: RESCAN_FROM, due: false };
  const n = Math.floor(daysBetween(RESCAN_FROM, k) / 28);
  const last = addYmd(RESCAN_FROM, n * 28);
  const scanned = (bodyweight || []).some(b => b && b.bf != null && b.date >= addYmd(last, -3));
  return scanned ? { next: addYmd(last, 28), due: false } : { next: last, due: true };
}
/** Monthly progress photos: first Saturday of each month from Sat Jan 2 2027. */
export const PHOTOS_FROM = '2027-01-02';
export function firstSaturday(y, m) { const d = new Date(y, m, 1); d.setDate(1 + ((6 - d.getDay() + 7) % 7)); return ymdOf(d); }
export function photoDay(date = new Date()) {
  const k = ymdOf(date); const d = parse(k);
  return k >= PHOTOS_FROM && firstSaturday(d.getFullYear(), d.getMonth()) === k;
}
/** Monthly best-set lifts. */
export const MONTHLY_BEST = ['bench_press', 'box_squat', 'trap_bar_deadlift', 'chest_supported_row', 'assisted_pullup'];

/** v2.11.1: the newest permanent swap recorded for a plan exercise (later phase wins, then later time). */
export function latestSwap(swaps, from) {
  const list = (swaps || []).filter(s => s.from === from).sort((a, b) => (a.phase - b.phase) || String(a.at || '').localeCompare(String(b.at || '')));
  return list[list.length - 1] || null;
}
/** Record a permanent swap made in `phase` for the plan exercise `from` → `to` (to === from removes it from here on). */
export function recordPhaseSwap(program, phase, from, to, at = new Date().toISOString()) {
  program.phaseSwaps = [...(program.phaseSwaps || []), { phase: Math.max(1, phase), from, to, at }];
  return program.phaseSwaps;
}

/** v2.11.1 restart: the first lift of the restarted plan is Wed Dec 9 — Lower A (the normal Wednesday in the schedule). */
export const RESTART_FIRST = { date: '2026-12-09', workout: 'L1' };
