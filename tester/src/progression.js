import { planOf, isGeneratedPlan, rirContext } from './program.js';
// ============================================================================
//  PROGRESSIVE OVERLOAD ENGINE (pure functions — unit tested in tests/)
//
//  Base rules (your coach, final v2): compounds RIR 2, isolation RIR 1–2.
//  Double progression: all sets at the top of the range AT the target RIR → add load:
//  +5 lb upper; +10 lb box squat / trap-bar DL / RDL / leg press (lower compounds);
//  +5 lb (or the smallest jump) on split squat and every isolation lift.
//  Deload (week 6 or early, see deload.js) = 2 sets, same weights, RIR 3. Bad day = 2 lifts × 2 sets.
//  On top of that:
//   • Double progression per set: sets below the top of range aim +1 rep.
//   • Equipment-aware jumps (barbell 5, DB per hand 5, stacks 10, cable 5;
//     editable per exercise). DB lower +10 = +5/hand.
//   • Effort (RIR) aware: all top sets at RIR 3+ → double jump;
//     all top sets at RIR 0 → hold; RIR 0 set below top → repeat reps.
//   • Missed bottom of range once → hold; twice in a row (green full sessions only) → drop one increment or 5%, whichever is bigger.
//   • Stall (no weight or rep gain across 3 sessions) → ~10 % reset or swap.
//   • Deload sessions and bad-day sessions never count for progression/stalls.
//   • After a deload, return to the previous working weight.
// ============================================================================

export const RULES = { upperJump: 5, lowerJump: 10, smallJump: 5, deloadSets: 2, deloadPct: 1, badDayLifts: 2, badDaySets: 2, stallSessions: 3, resetPct: 0.9 };

/** Target RIR: compounds 2, isolation 1–2 (your coach). */
/** Target RIR from your coach's plan (e.g. lat pulldown RIR 1–2), else compounds 2 / isolation 1–2. Never below 1. */
export function targetRir(ex) {
  const ctx = ex && rirContext(); // v2.11.0: wave RIR on the program's 12-month plan
  if (ctx) { const r = ctx(ex); if (r) return r; }
  const p = ex && planOf(ex.id).rir;
  const [lo, hi] = p ? [Math.max(1, p[0]), Math.max(1, p[1])] : ex && ex.isolation ? [1, 2] : [2, 2];
  return { lo, hi, label: lo === hi ? `RIR ${lo}` : `RIR ${lo}–${hi}` };
}

export const e1rm = (w, r) => (w > 0 && r > 0 ? w * (1 + r / 30) : 0); // Epley

export function equipOf(ex) {
  if (ex.equip) return ex.equip;
  const t = `${ex.name} ${ex.equipment}`.toLowerCase();
  if (ex.perHand) return 'db';
  if (t.includes('smith')) return 'smith';
  if (t.includes('cable')) return 'cable';
  if (t.includes('machine') || t.includes('leg press') || t.includes('pulldown')) return 'machine';
  if (t.includes('barbell') || t.includes('trap') || t.includes('hex')) return 'barbell';
  if (t.includes('dumbbell')) return 'db';
  return 'machine';
}
export const EQUIP_LABEL = { barbell: 'Barbell', smith: 'Smith', db: 'Dumbbells (per hand)', machine: 'Machine / stack', cable: 'Cable stack', bodyweight: 'Bodyweight' };
const DEFAULT_INC = { barbell: 5, smith: 5, db: 5, machine: 10, cable: 5, bodyweight: 5 };

/** 'weight' | 'assisted' (assistance lb — less is better) | 'timed' (reps field = seconds) | 'reps' (bodyweight/band). */
export function logKind(ex) { return !ex ? 'weight' : ex.timed ? 'timed' : ex.bodyweight ? 'reps' : ex.assisted ? 'assisted' : 'weight'; }
/**
 * One comparable "strength score" per set:
 * weight → Epley e1RM; assisted → e1RM of the load you actually lift (bodyweight − assistance);
 * timed → seconds held; reps → reps.
 */
export function setScore(ex, set, bw = 250) {
  const k = logKind(ex); const w = +set.weight || 0, r = +set.reps || 0;
  if (k === 'timed' || k === 'reps') return r;
  if (k === 'assisted') return r > 0 ? e1rm(Math.max(1, (+bw || 250) - w), r) : 0;
  return e1rm(w, r);
}
export const scoreLabel = ex => ({ timed: 'Best hold', reps: 'Best reps', assisted: 'e1RM (BW − assist)', weight: 'e1RM' })[logKind(ex)];
/**
 * Loadable step (your coach v2.4.1). A per-lift override (ex.inc / settings) still wins.
 * Isolation and cable lifts: 5 lb. Upper-body machine compounds (chest press, shoulder
 * press, machine/cable rows, pulldowns, Smith upper presses): 5 lb. Lower-body machine
 * compounds (leg press, hack squat): 10 lb. Everything else uses the equipment default.
 */
export function defaultIncrement(ex) {
  if (ex && ex.inc) return ex.inc;
  if (ex && ex.isolation) return 5;
  const eq = equipOf(ex);
  if (eq === 'cable') return 5;
  if (eq === 'machine' && ex && ex.region !== 'lower') return 5;
  return DEFAULT_INC[eq] || 5;
}

export function roundTo(w, inc, mode = 'nearest') {
  if (w == null || !inc) return w;
  const f = mode === 'down' ? Math.floor : mode === 'up' ? Math.ceil : Math.round;
  return +(f(w / inc - 1e-9 * (mode === 'up' ? 1 : 0)) * inc).toFixed(2);
}
const fmt = w => `${+(+w).toFixed(1)}`;
const joinReps = sets => sets.map(s => s.reps).join(',');

/** Weight jump for "all sets at top". mult = 2 for an easy (RIR 3+) session. */
/** your coach's jump rule: +10 only on lower-body compounds (squat/hinge/leg press); split squats and isolation lifts +5. */
export function ruleJump(ex) {
  if (ex.region !== 'lower') return RULES.upperJump;
  if (ex.isolation || ex.smallJump || ex.pattern === 'lunge') return RULES.smallJump;
  return RULES.lowerJump;
}
export function jumpFor(ex, inc, mult = 1) {
  const eq = equipOf(ex);
  const rule = ruleJump(ex) * mult;
  if (eq === 'db' && ex.perHand) {
    const perHand = Math.max(inc, roundTo(rule / 2, inc, 'nearest'));
    const note = perHand * 2 === rule ? `+${perHand} lb/hand = +${rule} total` : `+${perHand} lb/hand (next DB up)`;
    return { jump: perHand, note };
  }
  const jump = Math.max(inc, roundTo(rule, inc, 'up'));
  const note = jump === rule ? `+${jump} lb` : `+${jump} lb (+${rule} rule → next ${eq === 'barbell' || eq === 'smith' ? 'plate' : 'stack'} step)`;
  return { jump, note };
}

const workingSets = (h, n) => h.sets.slice(0, n);
const topW = sets => Math.max(0, ...sets.map(s => +s.weight || 0));
const total = sets => sets.reduce((a, s) => a + (+s.reps || 0), 0);
const hasRir = s => s.rir !== null && s.rir !== undefined && s.rir !== '';

/**
 * @param slot   { sets, reps:[lo,hi] }
 * @param ex     exercise meta (region, perHand, equip…)
 * @param history newest-first [{ date, deload, badDay, sets:[{weight,reps,rir}] }]
 * @param opts   { inc, deload, badDay }
 */
export function suggestNext(slot, ex, history = [], opts = {}) {
  const [lo, hi] = slot.reps; const N = slot.sets;
  const inc = opts.inc || defaultIncrement(ex);
  const assisted = !!ex.assisted;
  const nSets = opts.deload ? Math.min(RULES.deloadSets, N) : opts.badDay ? Math.min(RULES.badDaySets, N) : N;
  const out = (o) => {
    const targets = (o.targets || Array(N).fill(o.rep ?? null)).slice(0, nSets);
    const weights = Array(nSets).fill(o.weight ?? null);
    let text = o.text;
    if (opts.badDay && !opts.deload && !o.first) text += ' Bad day: 2 sets, won’t count toward progression.';
    return { kind: o.kind, first: !!o.first, weight: o.weight ?? null, targets, weights, sets: nSets, text, jumpNote: o.jumpNote || '', stall: o.kind === 'stall', reduce: o.kind === 'reduce', up: o.kind === 'up', last: o.last || null, inc, lastW: o.lastW ?? lastW, ...(o.swap1 ? { swap1: o.swap1 } : {}) };
  };

  let lastW = null;
  const H = history.filter(h => !h.deload && !h.badDay && !h.light && h.sets && h.sets.length);
  const any = history.filter(h => h.sets && h.sets.length);
  const kind = logKind(ex);
  if (kind === 'timed' || kind === 'reps') return suggestNoLoad(slot, kind, H, any, opts, out);
  if (!any.length) {
    return out({ kind: 'first', first: true, weight: null, targets: Array(N).fill(null),
      text: assisted ? `First time: enter the assistance weight (0 = bodyweight) that lets you do ${lo}–${hi} reps with ~2 left. Less assistance = progress.`
        : `First time: enter your starting weight — pick a weight you can do for ${lo}–${hi} reps with ~2 reps left.` });
  }
  const base = H[0] || any[0];
  const ls = workingSets(base, N); const W = topW(ls); lastW = W;
  // Plan went from 3 → 4 sets (bench, v2.0): a full 3-set session still counts as "all sets".
  const full = ls.length >= Math.min(N, 3);
  const lastStr = `${fmt(W)} × ${joinReps(ls)}`;
  const backFromDeload = !opts.deload && history[0] && history[0].deload && H[0];
  const pre = backFromDeload ? `Back from deload → return to ${fmt(W)}. ` : '';

  if (opts.deload) {
    return out({ kind: 'deload', weight: W, targets: Array(N).fill(lo), last: lastStr,
      text: `Deload: ${nSets} × ${lo} at the same ${assisted ? 'assistance' : 'weight'} (${fmt(W)}${assisted ? ' lb assist' : ''}), stop with 3 reps left (RIR 3).` });
  }
  if (!H.length) {
    return out({ kind: 'hold', weight: W, targets: ls.map(s => Math.max(lo, Math.min(hi, +s.reps))), last: lastStr,
      text: `Last time was a bad day/deload at ${fmt(W)} → repeat ${fmt(W)} and aim ${lo}–${hi}.` });
  }
  const down = pct => { let w = assisted ? roundTo(W / pct, inc, 'up') : roundTo(W * pct, inc, 'down'); if (!assisted && w >= W) w = Math.max(0, W - inc); return w; };

  // 1) Missed the bottom of the range two green full sessions in a row
  //    → drop one increment, or 5% if that's bigger, rounded to a loadable weight.
  //    Yellow, red, bad-day, deload and ramp-back (light) sessions do not count.
  const missed = h => workingSets(h, N).some(s => +s.reps < lo);
  const isFull = h => workingSets(h, N).length >= Math.min(N, 3);
  const G = H.filter(isFull);
  if (G.length >= 2 && missed(G[0]) && missed(G[1])) {
    const gSets = workingSets(G[0], N); const gW = topW(gSets);
    const one = jumpFor(ex, inc, 1).jump;
    const five = gW * 0.05;
    const raw = Math.max(one, five);
    let w;
    if (assisted) { w = roundTo(gW + raw, inc, 'up'); if (w <= gW) w = gW + inc; }
    else { w = roundTo(gW - raw, inc, 'down'); if (w >= gW) w = Math.max(0, gW - inc); }
    const delta = Math.abs(gW - w);
    const why = five > one ? `5% is bigger than a ${fmt(one)} lb increment` : `one ${fmt(one)} lb increment is at least 5%`;
    const lastG = `${fmt(gW)} × ${joinReps(gSets)}`;
    return out({ kind: 'reduce', weight: w, targets: Array(N).fill(lo), last: lastG, lastW: gW, jumpNote: `−${fmt(delta)} lb`,
      text: `${pre}Under ${lo} reps two full sessions in a row (${lastG}) → drop to ${fmt(w)} (−${fmt(delta)} lb; ${why}) and rebuild to ${hi}.` });
  }
  // 2) Stall: same weight 3 sessions, no rep gain
  const S = RULES.stallSessions;
  if (H.length >= S) {
    const win = H.slice(0, S); const w0 = topW(workingSets(win[S - 1], N));
    const sameW = win.every(h => topW(workingSets(h, N)) === w0);
    const firstTotal = total(workingSets(win[S - 1], N));
    const noGain = win.slice(0, S - 1).every(h => total(workingSets(h, N)) <= firstTotal);
    const allTopNow = full && ls.every(s => +s.reps >= hi);
    if (sameW && noGain && !allTopNow) {
      // your coach: no auto reset — hold the weight and offer swap #1 for this lift only.
      const t = ls.map(s => Math.max(lo, Math.min(hi, +s.reps))); while (t.length < N) t.push(lo);
      const sw = (planOf(ex.id).swaps || [])[0] || null;
      return out({ kind: 'stall', weight: W, targets: t, last: lastStr, swap1: sw,
        text: `${pre}No progress in ${S} sessions at ${fmt(W)} (${joinReps(ls)}) → hold ${fmt(W)}${sw ? `; ${isGeneratedPlan() ? 'your plan allows' : 'your coach allows'} swap #1 for this lift (tap ⇄)` : ''}.` });
    }
  }
  // 3) All sets at top of range → add weight (RIR-aware)
  const allTop = full && ls.every(s => +s.reps >= hi);
  const rirs = ls.filter(hasRir).map(s => +s.rir);
  const allRirLogged = rirs.length === ls.length && rirs.length > 0;
  const tgt = targetRir(ex);
  if (allTop) {
    if (rirs.length && rirs.some(r => r < tgt.lo)) {
      const why = rirs.every(r => r === 0) ? 'at failure (RIR 0)' : `below the target ${tgt.label}`;
      return out({ kind: 'hold', weight: W, targets: Array(N).fill(hi), last: lastStr,
        text: `${pre}Hit ${joinReps(ls)} at ${fmt(W)} but ${why} → hold ${fmt(W)} and own it at ${tgt.label}.` });
    }
    if (assisted && W <= 0 && !opts.belt) {
      return out({ kind: 'hold', weight: 0, targets: Array(N).fill(hi), last: lastStr,
        text: `${pre}Bodyweight pull-ups: hit ${joinReps(ls)} with no assistance → own the top of the range; ask your coach before adding weight.` });
    }
    const easy = false; void allRirLogged; // your coach: fixed jumps only (no double jump when it felt easy)
    const { jump, note } = jumpFor(ex, inc, 1);
    // v2.11.0 (P3+): at 0 assistance, add belt weight. Logged as negative assistance: −5 = +5 lb on the belt.
    const w = assisted ? (opts.belt && W <= 0 ? W - jump : Math.max(0, W - jump)) : W + jump;
    if (assisted && w < 0) return out({ kind: 'up', weight: w, targets: Array(N).fill(lo), last: lastStr, jumpNote: `+${fmt(-w)} lb belt`,
      text: `${pre}Hit ${joinReps(ls)} ${W < 0 ? `with +${fmt(-W)} lb on the belt` : 'at bodyweight'} → +${fmt(-w)} lb on the belt today (log it as −${fmt(-w)} assistance).` });
    if (assisted) return out({ kind: 'up', weight: w, targets: Array(N).fill(lo), last: lastStr, jumpNote: `−${fmt(W - w)} lb assistance`,
      text: `${pre}Hit ${joinReps(ls)} with ${fmt(W)} lb assistance → ${fmt(w)} lb assistance today (−${fmt(W - w)} lb${w === 0 ? ', bodyweight!' : ''}).` });
    return out({ kind: 'up', weight: w, targets: Array(N).fill(lo), last: lastStr, jumpNote: note,
      text: `${pre}Hit ${joinReps(ls)} at ${fmt(W)} last time → ${fmt(w)} today (${note}${easy ? ', RIR 3+ felt easy → bigger jump' : ''}).` });
  }
  // 4) Missed bottom once → hold, aim for bottom on every set
  if (missed(H[0])) {
    // your coach: if the new weight dropped reps below the range, use the smallest jump available instead.
    if (H[1] && !assisted) {
      const W1 = topW(workingSets(H[1], N));
      if (W1 > 0 && W > W1 && W - W1 > inc) {
        const w = W1 + inc;
        return out({ kind: 'reduce', weight: w, targets: Array(N).fill(lo), last: lastStr, jumpNote: `smallest jump +${fmt(inc)} lb`,
          text: `${pre}The jump to ${fmt(W)} dropped reps below ${lo} (${joinReps(ls)}) → use the smallest jump instead: ${fmt(w)} (+${fmt(inc)} from ${fmt(W1)}).` });
      }
    }
    const t = ls.map(s => Math.max(lo, Math.min(hi, +s.reps)));
    while (t.length < N) t.push(lo);
    return out({ kind: 'hold', weight: W, targets: t, last: lastStr,
      text: `${pre}Got ${joinReps(ls)} at ${fmt(W)} (below ${lo}) → hold ${fmt(W)}, aim ${t.join(',')}.` });
  }
  // 5) Double progression: +1 rep on each set below top (RIR 0 sets repeat)
  const t = ls.map(s => (+s.reps >= hi ? hi : hasRir(s) && +s.rir === 0 ? +s.reps : Math.min(hi, +s.reps + 1)));
  while (t.length < N) t.push(t[t.length - 1] ?? lo);
  const held = ls.some(s => +s.reps < hi && hasRir(s) && +s.rir === 0);
  return out({ kind: 'reps', weight: W, targets: t, last: lastStr,
    text: `${pre}Hit ${joinReps(ls)} at ${fmt(W)} → stay at ${fmt(W)}, aim ${t.join(',')}${held ? ' (repeat reps on sets taken to failure)' : ''}.` });
}

/** Time-based (plank: seconds) and reps-only (banded push-up) lifts: progress by time / reps, never weight. */
function suggestNoLoad(slot, kind, H, any, opts, out) {
  const [lo, hi] = slot.reps; const N = slot.sets;
  const u = kind === 'timed' ? ' s' : '';
  const step = kind === 'timed' ? 5 : 1;
  if (!any.length) return out({ kind: 'first', first: true, weight: 0, targets: Array(N).fill(lo),
    text: kind === 'timed' ? `First time: hold ${lo}–${hi} s per set with good form. Log the seconds.` : `First time: ${lo}–${hi} reps per set, ~2 reps left. Log reps.` });
  const base = H[0] || any[0];
  const ls = base.sets.slice(0, N); const reps = ls.map(s => +s.reps || 0);
  const last = reps.map(r => r + u).join(',');
  if (opts.deload) return out({ kind: 'deload', weight: 0, targets: Array(N).fill(lo), last, text: `Deload: 2 × ${lo}${u}, easy (RIR 3).` });
  if (ls.length >= N && reps.every(r => r >= hi)) {
    return out({ kind: 'hold', weight: 0, targets: Array(N).fill(hi), last,
      text: kind === 'timed' ? `Held ${last} — top of the ${lo}–${hi} s range. Keep ${hi} s with a harder brace (${isGeneratedPlan() ? 'this progresses' : 'your coach progresses this'} by time, not weight).`
        : `Hit ${last} — top of range. Use a heavier band or a slower lowering, and keep ${lo}–${hi} reps.` });
  }
  const t = reps.map(r => Math.max(lo, Math.min(hi, r + step)));
  while (t.length < N) t.push(t[t.length - 1] ?? lo);
  return out({ kind: 'reps', weight: 0, targets: t, last,
    text: kind === 'timed' ? `Held ${last} → aim ${t.join(',')} s today (+5 s per set).` : `Hit ${last} → aim ${t.join(',')} today (+1 rep per set).` });
}

/** Warm-up ramp for the first lift (not working sets). */
export function warmups(ex, work, inc = defaultIncrement(ex)) {
  if (!(work > 0)) return [];
  const eq = equipOf(ex); const out = [];
  const bar = eq === 'barbell' ? 45 : eq === 'smith' ? 15 : 0;
  // your coach: 1–2 ramp-up sets on the first lift (no long warm-up pyramid).
  for (const [p, r] of [[0.6, 5], [0.8, 3]]) {
    let w = roundTo(work * p, inc, 'nearest');
    if (bar) w = Math.max(bar, w);
    if (w <= 0 || w >= work) continue;
    if (out.length && out[out.length - 1].w >= w) continue;
    out.push({ w, reps: r, label: `${Math.round(p * 100)}%` });
  }
  return out;
}

/** PRs for a new set vs all prior sets of the same exercise. */
export function detectPRs(prior, set, ex = null) {
  const w = +set.weight, r = +set.reps;
  const valid = prior.filter(s => +s.reps > 0);
  if (!valid.length || !(r > 0)) return [];
  const out = [];
  const k = logKind(ex);
  if (k === 'timed' || k === 'reps') { if (r > Math.max(...valid.map(s => +s.reps))) out.push(k === 'timed' ? 'time' : 'reps'); return out; }
  if (k === 'assisted') {
    if (w < Math.min(...valid.map(s => +s.weight || 0))) out.push('assist');
    const atOrBelow = valid.filter(s => (+s.weight || 0) <= w);
    if (atOrBelow.length && r > Math.max(...atOrBelow.map(s => +s.reps))) out.push('reps');
    return out;
  }
  if (w > Math.max(...valid.map(s => +s.weight || 0))) out.push('weight');
  const atOrAbove = valid.filter(s => +s.weight >= w);
  if (atOrAbove.length && r > Math.max(...atOrAbove.map(s => +s.reps))) out.push('reps');
  const best = Math.max(...valid.map(s => e1rm(+s.weight, +s.reps)));
  if (e1rm(w, r) > best + 0.05) out.push('e1rm');
  return out;
}

/** Relative strength = best e1RM ÷ bodyweight (nearest weigh-in on/before date). */
export function bwOn(bodyweight, date) {
  const s = [...bodyweight].sort((a, b) => a.date.localeCompare(b.date));
  let v = s.length ? s[0].lb : null;
  for (const b of s) if (b.date <= date) v = b.lb;
  return v;
}
export function relStrength(e, bw) { return e > 0 && bw > 0 ? e / bw : null; }

// ---- Dates (DST-safe week math)
export function dayIndex(d) { return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); }
export function weekOf(cycleStartYmd, date, cycleWeeks = 6, deloadWeek = 6, deloadEnabled = true) {
  const [y, m, dd] = cycleStartYmd.split('-').map(Number);
  const start = new Date(y, m - 1, dd);
  const mon = d => dayIndex(d) - ((d.getDay() + 6) % 7);
  const wk = Math.floor((mon(date) - mon(start)) / 7);
  // Future start (e.g. "plan starts Mon Nov 23"): no negative weeks, never a deload.
  if (dayIndex(date) < dayIndex(start)) return { week: 0, cycle: 0, deload: false, of: cycleWeeks, notStarted: true, startsOn: cycleStartYmd, daysToStart: dayIndex(start) - dayIndex(date) };
  const week = ((wk % cycleWeeks) + cycleWeeks) % cycleWeeks + 1;
  return { week, cycle: Math.floor(wk / cycleWeeks) + 1, deload: !!deloadEnabled && week === deloadWeek, of: cycleWeeks, notStarted: false };
}
