import { adaptiveOn, withEffort, fixedPlan } from './adaptive.js';
import { state, ymd, parseYmd, mondayOf, addDays, loggedSetCount } from './store.js';
import { exercise, MUSCLES } from './exercises.js';
import { PROGRESSION, isGeneratedPlan, planOf, setRirContext, PROGRAM, DEFAULT_SCHEDULE, LEGACY_SCHEDULE, CARDIO_START, WEEK2_SKIP, scheduleSig } from './program.js';
import { cardioDone, weekTarget } from './cardio.js';
import { FEATURES, IS_TESTER, DEMO_EDITION } from './edition.js';
import { visibleSupplements } from './supp-schedule.js';
import { RESTART_FIRST, sundayOf, planPosition, earlyStarts, workoutsFor, phase2Gate, waveRir, techWeek, PLAN_START } from './periodization.js';
import { suggestNext, defaultIncrement, e1rm, weekOf, dayIndex, bwOn, relStrength, setScore, logKind } from './progression.js';
import { earlyDeloadOn, deloadTriggers, settleEarlyDeload } from './deload.js';
import { injLine, injectionStatus } from './injection.js';
export { injDueDay, injectionOn, injLine, injectionStatus } from './injection.js';

export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WD_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---- v2.11.0: the program's 12-month plan (personal edition, her plan only — a built plan or the tester keeps the old cycle)
export const periodized = (date = null) => !!(FEATURES && FEATURES.periodized) && !isGeneratedPlan() && (!date || ymd(date) >= PLAN_START);
// Derive the calendar from saved lifts so deletion, sync and restore all use the same rule.
// Sessions before the coach's restart belong to the previous program.
function planCalendar(date) {
  const today = ymd(date);
  let first = null;
  for (const { date: day } of doneSessions()) {
    if (day >= PLAN_START && day <= today && (!first || day < first)) first = day;
  }
  const anchor = sundayOf(first || today);
  const early = first ? earlyStarts(state.settings).filter(day => day >= first) : [];
  return { first, anchor, early };
}
export function planPos(date = new Date()) {
  const calendar = planCalendar(date);
  return { ...planPosition(date, calendar.early, calendar.anchor), calendar };
}
/** Sleep hours for a day: what he typed, else Garmin. */
export function sleepFor(k) {
  const d = state.daily && state.daily[k];
  if (d && d.sleep != null && d.sleep !== '') return +d.sleep;
  const g = (state.garminDays || []).find(x => x && x.date === k);
  return g && g.sleepH != null ? +g.sleepH : null;
}
export function gateNow(date = new Date()) {
  return phase2Gate({ sessions: doneSessions(), sleepOf: sleepFor, kindOf: id => logKind(exercise(id)), ...planCalendar(date), date });
}
/** v2.11.1: permanent swaps (logged per phase) + P1 program edits vs your coach's P1 (count as phase-1 swaps). */
export function programSwaps() {
  const out = [...(state.program.phaseSwaps || [])];
  const logged = new Set(out.filter(x => x.phase === 1).map(x => x.from));
  for (const w of PROGRAM.workouts) {
    const saved = (state.program.workouts || []).find(x => x.id === w.id); if (!saved) continue;
    w.exercises.forEach((x, i) => { const sv = saved.exercises && saved.exercises[i]; if (sv && sv.ex !== x.ex && !logged.has(x.ex)) out.push({ phase: 1, from: x.ex, to: sv.ex, at: '' }); });
  }
  return out;
}
/** Workouts for a day: today's phase template on your coach's plan, else the saved program. */
export function currentWorkouts(date = new Date()) {
  if (!periodized(date)) return state.program.workouts;
  const pos = planPos(date);
  const gateOpen = pos.phase === 2 && pos.wave === 2 ? gateNow(date).open : false;
  return workoutsFor(pos, state.program.workouts, { gateOpen, phaseSwaps: programSwaps() });
}
/** Point target RIR at today's wave (or clear it). Called before rendering/suggesting. */
export function applyPhaseCtx(date = new Date()) {
  if (!periodized(date)) { setRirContext(null); return null; }
  const pw = programWeek(date); const pos = { ...pw.pos, deload: pw.deload };
  setRirContext(ex => waveRir(pos, !!ex.isolation, planOf(ex.id).rir || null));
  return pos;
}
export { techWeek };
export const workoutById = (id, date = new Date()) => currentWorkouts(date).find(w => w.id === id);
export const loggedSets = loggedSetCount;
// v2.0.2 / v2.3.0: only sessions with real logged sets count as done (Today card, streak, rotation, progression)
export const doneSessions = () => state.sessions.filter(s => (s.status === 'done' || s.status === 'ended') && loggedSets(s) > 0);

export function round(w) {
  if (w == null) return null;
  const step = w < 25 ? 2.5 : 5;
  return Math.round(w / step) * step;
}

// ---- Program week / deload (DST-safe)
export function programWeek(date = new Date()) {
  settleEarlyDeload(state.settings, date);
  if (periodized(date)) {
    const pos = planPos(date); const e = state.settings.earlyDeload;
    const first = pos.calendar.first;
    const earlyOn = !!first && earlyDeloadOn(e, date) && e.from >= first;
    const planned = pos.deload && !pos.earlyDeload && state.settings.deloadEnabled !== false;
    const deload = earlyOn || !!pos.earlyDeload || planned;
    const reason = earlyOn ? e.reason : pos.earlyDeload ? 'Early deload (logged)' : planned ? `Planned deload · ${pos.phaseKey} wave ${pos.wave}, week 6` : '';
    return { week: pos.planWeek, of: pos.of, cycle: pos.waveIdx + 1, deload, early: earlyOn || !!pos.earlyDeload, reason, notStarted: !first, waitingFirst: !first, startsOn: first, periodized: true, pos: { ...pos, deload } };
  }
  const weeks = state.program.cycleWeeks || 6, deloadWeek = state.program.deloadWeek || 6, on = state.settings.deloadEnabled;
  // v2.0.3: with zero logged sets the cycle has not started — no missed weeks, no deload from a stale date.
  if (!doneSessions().length) {
    const start = state.settings.cycleStart;
    if (start && dayIndex(date) < dayIndex(parseYmd(start))) {
      const pw = weekOf(start, date, weeks, deloadWeek, on);
      return { ...pw, early: false, reason: '', waitingFirst: true };
    }
    return { week: 1, cycle: 1, deload: false, of: weeks, notStarted: true, waitingFirst: true, startsOn: null, daysToStart: 0, early: false, reason: '' };
  }
  const pw = weekOf(state.settings.cycleStart, date, weeks, deloadWeek, on);
  const e = state.settings.earlyDeload;
  if (earlyDeloadOn(e, date)) return { ...pw, deload: true, early: true, reason: e.reason };
  return { ...pw, early: false, reason: pw.deload ? `Planned week ${pw.week} deload` : '' };
}
/** Reasons to start an early deload today (not shown while a deload is on or after he dismissed these exact reasons today). */
export function deloadPrompt(date = new Date()) {
  const pw = programWeek(date);
  if (pw.notStarted && !pw.early) return null; // plan hasn't started yet — no deload prompts
  const reasons = deloadTriggers(state, date, { plannedDeload: pw.deload, workouts: currentWorkouts(date) });
  if (!reasons.length) return null;
  const key = reasons.map(r => r.key).sort().join('|');
  const dis = state.settings.deloadDismissed;
  if (dis && dis.key === key && dis.date === ymd(date)) return null;
  return { reasons, key };
}

// ---- Rotation / schedule
/**
 * The plan for a date. v2.13.0: the new week (Sun Upper A, Mon cardio) applies from Mon Dec 14 2026; earlier dates keep the old week,
 * so past check-in counts stay right. Only the untouched default week gets this; a custom schedule is used as saved.
 */
export function scheduleFor(date = new Date()) {
  const sch = state.settings.schedule;
  if (FEATURES.cardio && ymd(date) < CARDIO_START && scheduleSig(sch) === scheduleSig(DEFAULT_SCHEDULE)) return LEGACY_SCHEDULE[date.getDay()];
  return sch[date.getDay()] || { type: 'rest' };
}
export function nextInRotation(date = new Date()) {
  const ws = state.program.workouts || [];
  if (!ws.length) return null;
  const today = typeof date === 'string' ? date : ymd(date);
  const doneToday = new Set(doneSessions().filter(s => s.date === today).map(s => s.workoutId));
  const last = doneSessions().filter(s => s.workoutId).sort((a, b) => String(b.start || b.date || '').localeCompare(String(a.start || a.date || '')))[0];
  // v2.19.0: the Dec 9 restart override is retired. A fresh Sunday follows the rotation, which starts at Upper A.
  let i = last ? (ws.findIndex(w => w.id === last.workoutId) + 1) % ws.length : 0;
  if (i < 0) i = 0;
  // v2.13.0 (your coach): Monday Dec 14 became cardio. If Upper A wasn't done that day, week 2 has 3 lifts and nothing is made up (no Upper A until Sun Dec 20).
  const skip = FEATURES.cardio && periodized() && today >= WEEK2_SKIP.from && today <= WEEK2_SKIP.to && !doneSessions().some(s => s.workoutId === WEEK2_SKIP.workout && s.date >= WEEK2_SKIP.since);
  for (let n = 0; n < ws.length; n++) {
    const w = ws[(i + n) % ws.length];
    if (skip && w.id === WEEK2_SKIP.workout) continue;
    if (!doneToday.has(w.id)) return w;
  }
  return ws[i];
}
/** Alias: the next workout in Upper A → Lower A → Upper B → Lower B, based on the last completed session. */
export const nextUp = nextInRotation;

// ---- History & progression
export function historyFor(exId) {
  const out = [];
  for (const s of doneSessions()) {
    const e = s.exercises.find(x => x.exId === exId);
    if (e && e.sets.length) out.push({ session: s, ex: e });
  }
  return out.sort((a, b) => b.session.start.localeCompare(a.session.start));
}

export { e1rm };
export function incFor(exId) { const v = state.settings.increments && state.settings.increments[exId]; return v > 0 ? +v : defaultIncrement(exercise(exId)); }
/** Engine history for an exercise, newest first. */
export function engineHistory(exId) {
  return historyFor(exId).map(h => ({ date: h.session.date, start: h.session.start, deload: !!h.session.deload, badDay: !!(h.session.badDay || h.session.light), sets: withEffort(h.ex.sets, h.ex.effort) }));
}
/** Date (YYYY-MM-DD) of the most recent completed lift of any workout, or null. */
export function lastLiftDate(before = null) {
  const ds = doneSessions().map(s => s.date).filter(d => d && (!before || d < before)).sort();
  return ds.length ? ds[ds.length - 1] : null;
}
/**
 * Suggest weight/reps for a program slot.
 * v2.4.1: adaptive (default) = progression engine + your coach miss-drop and body-part jumps; off = fixed plan (last weight, plan reps).
 */
export function suggest(slot, { deload = false, badDay = false, now = new Date() } = {}) {
  const ex = exercise(slot.ex); const hist = engineHistory(slot.ex); const inc = incFor(slot.ex);
  const pos = applyPhaseCtx(now);
  const sg = suggestNext(slot, ex, hist, { inc, deload, badDay, belt: !!(pos && pos.phase >= 3) });
  if (!adaptiveOn(state.settings)) {
    const h0 = hist.find(h => h.sets && h.sets.length);
    return fixedPlan({ ...sg, lastWeight: h0 ? Math.max(0, ...h0.sets.map(s => +s.weight || 0)) : null, lo: slot.reps[0] });
  }
  void now; return sg; // day-level changes (readiness, ramp-back) are applied by adaptive.dayAdjust
}
/** All prior working sets for PR detection. */
export function priorSets(exId) { return historyFor(exId).flatMap(h => h.ex.sets); }
export function exStats(exId) {
  const hist = historyFor(exId).slice().reverse();
  const ex = exercise(exId); const kind = logKind(ex);
  // "top" = heaviest weight; for assisted = least assistance; for timed/reps = most seconds/reps
  const topOf = s => (kind === 'timed' || kind === 'reps' ? +s.reps || 0 : +s.weight || 0);
  const better = (a, b) => (kind === 'assisted' ? a < b : a > b);
  let bestE = 0, heaviest = null, bestSet = null;
  const pts = hist.map(h => {
    const bw = bwOn(state.bodyweight, h.session.date);
    const e = Math.max(...h.ex.sets.map(s => setScore(ex, s, bw)));
    const tops = h.ex.sets.map(topOf); const top = kind === 'assisted' ? Math.min(...tops) : Math.max(...tops);
    for (const s of h.ex.sets) { const v = setScore(ex, s, bw); if (v > bestE) { bestE = v; bestSet = s; } if (heaviest == null || better(topOf(s), heaviest)) heaviest = topOf(s); }
    return { t: new Date(h.session.start).getTime(), date: h.session.date, e1rm: e, top, bw, rel: kind === 'timed' || kind === 'reps' ? null : relStrength(e, bw), session: h.session, ex: h.ex };
  });
  return { pts, bestE, heaviest: heaviest ?? 0, bestSet, kind };
}

export const fmtW = w => (w == null || w === '' ? '—' : `${+w % 1 ? (+w).toFixed(1) : +w} lb`);

// ---- Recovery
export function recovery(now = Date.now()) {
  const res = {}; // muscle -> {pct, hours, ts}
  const cutoff = now - 8 * 86400000;
  for (const s of doneSessions()) {
    const t = new Date(s.end || s.start).getTime();
    if (t < cutoff) continue;
    for (const e of s.exercises) {
      if (!e.sets.length) continue;
      const ex = exercise(e.exId);
      const hits = [...ex.primary.map(m => [m, ex.isolation ? 48 : 72]), ...ex.secondary.map(m => [m, 48])];
      for (const [m, recH] of hits) {
        const hours = (now - t) / 3600000;
        const pct = Math.max(0, Math.min(1, hours / recH));
        if (!res[m] || pct < res[m].pct) res[m] = { pct, hours, recH, ts: t };
      }
    }
  }
  return res;
}
export function recColor(pct) {
  if (pct == null) return '#30d158';
  if (pct >= 1) return '#30d158';
  if (pct >= 0.66) return '#ffd60a';
  if (pct >= 0.33) return '#ff8a00';
  return '#ff3b30';
}

// ---- Streak / training days
export function trainingDays() {
  const set = new Set();
  for (const s of doneSessions()) set.add(s.date);
  for (const [d, v] of Object.entries(state.daily)) if (v.cls || cardioDone(v.cardio)) set.add(d); // class days and completed cardio (20+ min) count
  return set;
}
export function weekCount(monday, days = trainingDays()) {
  let n = 0;
  for (let i = 0; i < 7; i++) if (days.has(ymd(addDays(monday, i)))) n++;
  return n;
}
export function streak() {
  const days = trainingDays();
  const thisMon = mondayOf(new Date());
  const target = FEATURES.cardio ? weekTarget(state.settings, ymd(thisMon)) : state.settings.weeklyTarget; // v2.13.0: weeks before the cardio week keep their old target
  const thisWeek = weekCount(thisMon, days);
  let n = 0;
  let mon = addDays(thisMon, -7);
  while (weekCount(mon, days) >= (FEATURES.cardio ? weekTarget(state.settings, ymd(mon)) : target)) { n++; mon = addDays(mon, -7); if (n > 520) break; }
  if (thisWeek >= target) n++;
  return { weeks: n, thisWeek, target };
}

// ---- Supplements
export function suppAdherence(dateKey) {
  // Personal schedule: pre-lift items only count on lift days (the day's plan decides).
  const personalSched = !IS_TESTER && !DEMO_EDITION;
  const list = personalSched ? visibleSupplements(state.supplements, (scheduleFor(parseYmd(dateKey)) || {}).type === 'lift') : state.supplements;
  const taken = (state.daily[dateKey] && state.daily[dateKey].supps) || {};
  let n = list.filter(s => taken[s.id]).length, total = list.length;
  const inj = injLine(dateKey);
  if (inj && inj.counts) { total++; if (inj.done) n++; }
  if (!total) return null;
  return { n, total, pct: n / total };
}
export function suppStreak() {
  // consecutive 100% days ending today (or yesterday if today isn't complete yet)
  let n = 0; let d = new Date();
  const full = dt => { const a = suppAdherence(ymd(dt)); return a && a.n === a.total; };
  if (!full(d)) d = addDays(d, -1);
  while (full(d) && n < 3650) { n++; d = addDays(d, -1); }
  return n;
}



// ---- v2.19.0 Pure upgrade helpers
/** Resolve the source weight & reps for a one-tap "Same as last" fill on set j. */
export function sameAsLastSource(sets = [], j = 0, prev = null) {
  if (j > 0) {
    for (let k = j - 1; k >= 0; k--) {
      const s = sets[k];
      if (s && ((s.weight !== '' && s.weight != null) || (s.reps !== '' && s.reps != null))) {
        return { weight: s.weight ?? '', reps: s.reps ?? '', from: 'set' };
      }
    }
  }
  if (j === 0 && Array.isArray(prev) && prev.length) {
    const p = prev[0];
    if (p && ((p.weight !== '' && p.weight != null) || (p.reps !== '' && p.reps != null))) {
      return { weight: p.weight ?? '', reps: p.reps ?? '', from: 'last' };
    }
  }
  return null;
}

/** Plain status label for a recovery fraction (0..1 or null for fresh). */
export function recoveryStatusLabel(pct) {
  if (pct == null || pct >= 0.95) return 'Fresh';
  if (pct >= 0.75) return 'Almost';
  if (pct >= 0.40) return 'Recovering';
  return 'Fatigued';
}

/** Structured detail for a tapped muscle on the Recovery body map. */
export function muscleRecoveryDetail(muscleId, { rec = {}, weekDone = {}, weekPlanned = {}, exercises = [], libOf = {} } = {}) {
  const name = MUSCLES[muscleId];
  if (!name) return null;
  const r = rec[muscleId] || null;
  const pct = r ? Math.round(r.pct * 100) : 100;
  const status = recoveryStatusLabel(r ? r.pct : null);
  const color = recColor(r ? r.pct : null);
  const hoursText = r ? `${Math.round(r.hours)} h ago` : 'Not trained recently';
  const done = +(weekDone[muscleId] || 0);
  const planned = +(weekPlanned[muscleId] || 0);
  const primary = exercises.filter(e => (e.primary || []).includes(muscleId));
  const secondary = exercises.filter(e => !(e.primary || []).includes(muscleId) && (e.secondary || []).includes(muscleId));
  const matching = [...primary, ...secondary];
  let libGroup = '';
  for (const [gk, ms] of Object.entries(libOf || {})) {
    if (ms.includes(muscleId)) { libGroup = gk; break; }
  }
  return { id: muscleId, name, pct, status, color, hoursText, done, planned, exercises: matching, libGroup };
}

/** Find the most recent PR set across completed sessions. */
export function latestPR(sessions = doneSessions()) {
  const ordered = [...(sessions || [])]
    .filter(s => s && s.status !== 'active')
    .sort((a, b) => String(b.start || b.date || '').localeCompare(String(a.start || a.date || '')));
  for (const s of ordered) {
    const exs = Array.isArray(s.exercises) ? s.exercises : [];
    for (let ei = exs.length - 1; ei >= 0; ei--) {
      const e = exs[ei];
      const sets = Array.isArray(e && e.sets) ? e.sets : [];
      for (let si = sets.length - 1; si >= 0; si--) {
        const set = sets[si];
        if (set && Array.isArray(set.pr) && set.pr.length) {
          const ex = exercise(e.exId);
          const w = +set.weight || 0, reps = +set.reps || 0;
          const est = w > 0 && reps > 0 ? Math.round(e1rm(w, reps)) : null;
          return {
            exId: e.exId,
            name: ex.name,
            date: s.date,
            weight: w,
            reps,
            e1rm: est,
            pr: [...set.pr],
          };
        }
      }
    }
  }
  return null;
}

/** Compact Today banner data: weekly consistency + latest PR highlight. */
export function todayStreakPrBanner(sessions = doneSessions(), st = streak()) {
  return {
    streakWeeks: st.weeks || 0,
    weekDone: st.thisWeek || 0,
    weekGoal: st.target || 4,
    pr: latestPR(sessions),
  };
}
