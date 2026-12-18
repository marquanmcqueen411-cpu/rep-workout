// v2.8.0 — milestone engine. Pure functions: logged data in, earned wins out. No DOM, no storage.
//
// A "win" is derived from the log every time, so it has a stable id (e.g. "wl:10", "wk:25", "pr:<sessionId>").
// Which wins have already been shown lives in state.milestonesSeen: [{ id, at }] — a synced list (one record per id),
// so celebrating on one phone does not repeat on the other. Nothing here changes the plan, targets or logs.
import { exercise } from './exercises.js';
import { logKind, e1rm } from './progression.js';
import { cardioDone, weekTarget } from './cardio.js';

export const WEIGHT_STEP = 5;                                  // lb lost, in steps
export const WORKOUT_MARKS = [1, 10, 25, 50, 100, 200, 500];
export const STREAK_MARKS = [1, 2, 4, 8, 12, 26, 52];          // weeks in a row (1 = the first full week)
export const DAY_STREAK_MARKS = [7, 14, 30];                   // protein-goal days / step-goal days in a row
export const INIT_ID = '_init';                                // marks that the first-rollout pass already ran

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const r1 = n => Math.round(n * 10) / 10;
const fmtLb = n => (Math.abs(n % 1) < 0.05 ? String(Math.round(n)) : r1(n).toFixed(1));
const fmtInt = n => Number(n).toLocaleString('en-US');

// --- date helpers (string "YYYY-MM-DD" in, string out; UTC arithmetic so DST can never skew a week)
const toDays = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); };
const fromDays = n => new Date(n * 86400000).toISOString().slice(0, 10);
const mondayOfStr = s => { const n = toDays(s); const wd = (new Date(n * 86400000).getUTCDay() + 6) % 7; return n - wd; }; // day number of that Monday

// --- what counts as real data (sample/demo data never earns a win)
export const isSample = x => !!x && (x.source === 'sample' || /^sample-/.test(String(x.id || '')));
const setsIn = s => (Array.isArray(s && s.exercises) ? s.exercises : []).reduce((n, e) => n + (Array.isArray(e && e.sets) ? e.sets.length : 0), 0);
export function realSessions(st) {
  return (Array.isArray(st.sessions) ? st.sessions : [])
    .filter(s => s && DATE.test(s.date || '') && (s.status === 'done' || s.status === 'ended') && setsIn(s) > 0 && !isSample(s))
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.start || '').localeCompare(String(b.start || '')) || String(a.id).localeCompare(String(b.id)));
}
export function realWeighIns(st) {
  return (Array.isArray(st.bodyweight) ? st.bodyweight : [])
    .filter(b => b && DATE.test(b.date || '') && isNum(+b.lb) && +b.lb > 50 && +b.lb < 800 && !isSample(b))
    .map(b => ({ date: b.date, lb: +b.lb })).sort((a, b) => a.date.localeCompare(b.date));
}
const sampleDay = d => !!d && Array.isArray(d.foodLog) && d.foodLog.length > 0 && d.foodLog.every(e => e && e.source === 'sample');

const nameOf = o => String((o && o.name) || '').trim();
const pick = (arr, id) => arr[[...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % arr.length];
const addName = (name, s, tail = '') => (name ? `${s}, ${name}${tail}` : `${s}${tail}`);

// ============================================================ the wins
function weightWins(st, name) {
  const bw = realWeighIns(st);
  if (bw.length < 2) return [];
  const start = bw[0]; const goal = +(st.settings && st.settings.goalWeight);
  const out = [];
  const firstAtOrBelow = lb => bw.find(b => b.lb <= lb + 1e-9);
  const lowest = bw.reduce((m, b) => (b.lb < m ? b.lb : m), start.lb);
  for (let k = WEIGHT_STEP; k <= 200 && start.lb - lowest >= k - 1e-9; k += WEIGHT_STEP) {
    const hit = firstAtOrBelow(start.lb - k);
    if (!hit) break;
    out.push({
      id: `wl:${k}`, kind: 'weightLoss', icon: '⚡', kicker: 'Weight', date: hit.date, rank: 100 + k,
      title: `${k} lb down`, stat: `−${k} lb`, sub: `${fmtLb(start.lb)} → ${fmtLb(hit.lb)} lb`,
      line: pick([addName(name, 'That is real change', '. Keep it rolling.'), 'Every weigh-in is moving you closer. Keep going.', addName(name, 'This is what steady work looks like', '.')], `wl:${k}`),
      data: { lost: k, from: start.lb, to: hit.lb },
    });
  }
  const goalOn = goal > 0 && goal < start.lb;
  for (let t = Math.floor((start.lb - 0.001) / 10) * 10; t > (goalOn ? goal : 0) && t > 80; t -= 10) {
    if (!(t < start.lb)) continue;
    const hit = bw.find(b => b.lb < t);
    if (!hit) break;
    out.push({
      id: `wu:${t}`, kind: 'weightUnder', icon: '📉', kicker: 'New low', date: hit.date, rank: 90 + (start.lb - t),
      title: `Under ${t} lb`, stat: `${fmtLb(hit.lb)} lb`, sub: `First time below ${t}`,
      line: pick(['A new low on the scale. Nice work.', addName(name, 'First time under ' + t, '. That is a milestone.')], `wu:${t}`),
      data: { under: t, lb: hit.lb },
    });
  }
  if (goalOn) {
    const hit = firstAtOrBelow(goal);
    if (hit) out.push({
      id: `wg:${fmtLb(goal)}`, kind: 'weightGoal', icon: '🎯', kicker: 'Goal reached', date: hit.date, rank: 1000,
      title: 'Goal weight', stat: `${fmtLb(goal)} lb`, sub: `${fmtLb(start.lb - hit.lb)} lb down in total`,
      line: name ? `You did it, ${name}. This is what the work was for.` : 'You did it. This is what the work was for.',
      data: { goal, lb: hit.lb },
    });
  }
  return out;
}

function workoutWins(sessions, name) {
  const out = [];
  for (const n of WORKOUT_MARKS) {
    const s = sessions[n - 1]; if (!s) break;
    out.push({
      id: `wk:${n}`, kind: 'workouts', icon: '💪', kicker: 'Workouts', date: s.date, rank: 40 + n / 10,
      title: n === 1 ? 'First workout logged' : `${n} workouts`, stat: String(n), sub: n === 1 ? 'The hardest one is done' : 'logged in Forge',
      line: n === 1 ? addName(name, 'That is how it starts', '. Now keep showing up.') : pick(['Every one of these counts. Keep stacking them.', addName(name, 'You keep showing up', '. That is the whole game.')], `wk:${n}`),
      data: { n },
    });
  }
  return out;
}

/** Weeks (Mon–Sun) with at least `target` training days (lifts + classes + completed cardio — the same rule as the streak flame). */
export function weekRuns(st, today) {
  const target = Math.max(1, Math.min(7, +(st.settings && st.settings.weeklyTarget) || 4));
  const days = new Set(realSessions(st).map(s => s.date));
  for (const [d, v] of Object.entries(st.daily || {})) if (v && (v.cls || cardioDone(v.cardio)) && DATE.test(d) && !sampleDay(v)) days.add(d);
  const sorted = [...days].filter(d => d <= today).sort();
  if (!sorted.length) return { target, weeks: [] };
  const byWeek = new Map();
  for (const d of sorted) { const w = mondayOfStr(d); (byWeek.get(w) || byWeek.set(w, []).get(w)).push(d); }
  const weeks = []; let run = 0;
  for (let w = mondayOfStr(sorted[0]); w <= mondayOfStr(today); w += 7) {
    const ds = byWeek.get(w) || []; const wt = weekTarget(st.settings, fromDays(w)); // weeks before the cardio week keep their old target
    if (ds.length >= wt) { run++; weeks.push({ monday: fromDays(w), done: true, run, date: ds[wt - 1] }); }
    else { if (w < mondayOfStr(today)) run = 0; weeks.push({ monday: fromDays(w), done: false, run, date: null }); } // an unfinished current week doesn't break the run yet
  }
  return { target, weeks };
}
function streakWins(st, name, today) {
  const { target, weeks } = weekRuns(st, today); const out = [];
  for (const n of STREAK_MARKS) {
    const w = weeks.find(x => x.done && x.run === n); if (!w) continue;
    out.push({
      id: `wst:${n}`, kind: 'streak', icon: n === 1 ? '🏁' : '🔥', kicker: 'Consistency', date: w.date, rank: 50 + n,
      title: n === 1 ? 'First full week' : `${n}-week streak`, stat: n === 1 ? '1 week' : `${n} weeks`,
      sub: n === 1 ? `All ${target} training days done` : `${target}+ training days, every week`,
      line: n === 1 ? 'Every planned day, done. This is how a habit starts.' : pick([`${n} weeks in a row. Showing up is the whole game.`, addName(name, `${n} straight weeks`, '. That is who you are now.')], `wst:${n}`),
      data: { weeks: n, target },
    });
  }
  return out;
}

function prWins(sessions) {
  const best = {}; const top = {}; const out = [];
  for (const s of sessions) {
    const lead = (s.exercises || [])[0];
    const here = [];
    for (const e of s.exercises || []) {
      const ex = exercise(e.exId); if (!ex || logKind(ex) !== 'weight') continue;
      const sets = (e.sets || []).filter(x => +x.weight > 0 && +x.reps > 0); if (!sets.length) continue;
      let bs = sets[0]; for (const x of sets) if (e1rm(+x.weight, +x.reps) > e1rm(+bs.weight, +bs.reps)) bs = x;
      const be = e1rm(+bs.weight, +bs.reps); const heavy = Math.max(...sets.map(x => +x.weight));
      const pe = best[e.exId], ph = top[e.exId];
      if (pe != null && !s.deload && e === lead && (be > pe + 0.5 || heavy > ph)) here.push({ exId: e.exId, name: ex.name, weight: +bs.weight, reps: +bs.reps, e1rm: Math.round(be), gain: Math.max(0, Math.round(be - pe)) });
      if (pe == null || be > pe) best[e.exId] = be;
      if (ph == null || heavy > ph) top[e.exId] = heavy;
    }
    if (here.length) {
      const f = here[0];
      out.push({
        id: `pr:${s.id}`, kind: 'pr', icon: '🏆', kicker: 'Strength', date: s.date, rank: 30 + here.length,
        title: here.length === 1 ? 'New personal record' : `${here.length} new PRs`, stat: here.length === 1 ? `${fmtLb(f.weight)} lb × ${f.reps}` : `${here.length} PRs`,
        sub: here.map(x => x.name).join(' · '),
        line: here.length === 1 ? (f.gain ? `Your estimated max is up ${f.gain} lb.` : 'The heaviest you have lifted it. Strong.') : 'A strong session. Every one is a new best.',
        data: { items: here },
      });
    }
  }
  return out;
}

function dayStreakWins(st, today, { id, kind, icon, kicker, rank, ok, title, line, sub }) {
  const days = Object.entries(st.daily || {}).filter(([d, v]) => DATE.test(d) && d <= today && v && !sampleDay(v) && ok(v)).map(([d]) => d).sort();
  const out = []; let run = 0; let prev = null; const got = new Set();
  for (const d of days) {
    run = prev != null && toDays(d) - prev === 1 ? run + 1 : 1; prev = toDays(d);
    for (const n of DAY_STREAK_MARKS) if (run === n && !got.has(n)) { got.add(n); out.push({ id: `${id}:${n}`, kind, icon, kicker, date: d, rank: rank + n / 10, title: title(n), stat: `${n} days`, sub: sub(n), line: line(n), data: { days: n } }); }
  }
  return out;
}

/**
 * Every win earned so far, oldest first. st = the app state (or any object with sessions, bodyweight, daily, settings).
 * opts: { name, today: 'YYYY-MM-DD' }
 */
export function computeWins(st, opts = {}) {
  const name = nameOf(opts); const today = opts.today && DATE.test(opts.today) ? opts.today : fromDays(Math.floor(Date.now() / 86400000));
  const sessions = realSessions(st); const t = (st.settings && st.settings.targets) || {};
  const out = [
    ...weightWins(st, name), ...workoutWins(sessions, name), ...streakWins(st, name, today), ...prWins(sessions),
    ...(+t.protein > 0 ? dayStreakWins(st, today, {
      id: 'pro', kind: 'protein', icon: '🥩', kicker: 'Nutrition', rank: 20, ok: v => (+v.protein || 0) >= +t.protein,
      title: n => `${n} days of protein`, sub: () => `${fmtInt(t.protein)} g goal`, line: n => `Hit your protein goal ${n} days in a row. That is steady fuel for the work.`,
    }) : []),
    ...(+t.steps > 0 ? dayStreakWins(st, today, {
      id: 'steps', kind: 'steps', icon: '👟', kicker: 'Movement', rank: 20, ok: v => (+v.steps || 0) >= +t.steps,
      title: n => `${n}-day step streak`, sub: () => `${fmtInt(t.steps)}+ steps a day`, line: n => `${fmtInt(t.steps)}+ steps every day for ${n} days. Keep walking.`,
    }) : []),
  ];
  return out.sort((a, b) => a.date.localeCompare(b.date) || b.rank - a.rank || (a.id < b.id ? -1 : 1));
}

/** PR wins from several sessions that are all new at once become ONE win (latest best per lift), keeping every id so each is marked seen. */
export function batchPRs(wins) {
  const prs = wins.filter(w => w.kind === 'pr');
  if (prs.length < 2) return wins;
  const byLift = new Map();
  for (const w of prs) for (const it of w.data.items) byLift.set(it.exId, it);
  const items = [...byLift.values()]; const f = items[0];
  const merged = {
    ...prs[prs.length - 1], id: 'pr:batch', ids: prs.map(w => w.id), rank: 30 + items.length,
    title: items.length === 1 ? 'New personal record' : `${items.length} new PRs`, stat: items.length === 1 ? `${fmtLb(f.weight)} lb × ${f.reps}` : `${items.length} PRs`,
    sub: items.map(x => x.name).join(' · '), line: items.length === 1 ? 'The heaviest you have lifted it. Strong.' : 'A strong stretch. Every one is a new best.', data: { items },
  };
  return [...wins.filter(w => w.kind !== 'pr'), merged];
}
/** Every win id a list of (possibly batched) wins stands for. */
export const idsOf = wins => wins.flatMap(w => (w.ids ? w.ids : [w.id]));

export const byImportance = wins => [...wins].sort((a, b) => b.rank - a.rank || b.date.localeCompare(a.date) || (a.id < b.id ? -1 : 1));

// ============================================================ seen / rollout
export const seenSet = st => new Set((Array.isArray(st.milestonesSeen) ? st.milestonesSeen : []).filter(x => x && x.id).map(x => x.id));
export function markSeen(st, ids, at = new Date().toISOString()) {
  if (!Array.isArray(st.milestonesSeen)) st.milestonesSeen = [];
  const have = seenSet(st); let n = 0;
  for (const id of ids) if (id && !have.has(id)) { st.milestonesSeen.push({ id, at }); have.add(id); n++; }
  return n;
}

/** What is next: the nearest weight step, workout count and streak. Used by the welcome card and the Trophies list. */
export function nextUp(st, opts = {}) {
  const today = opts.today && DATE.test(opts.today) ? opts.today : fromDays(Math.floor(Date.now() / 86400000)); const out = [];
  const bw = realWeighIns(st);
  if (bw.length >= 2) {
    const start = bw[0].lb, cur = bw[bw.length - 1].lb; const lost = start - Math.min(...bw.map(b => b.lb));
    const next = (Math.floor(lost / WEIGHT_STEP + 1e-9) + 1) * WEIGHT_STEP;
    const goal = +(st.settings && st.settings.goalWeight);
    if (!(goal > 0 && goal < start && start - lost <= goal)) out.push({ kind: 'weightLoss', label: `${next} lb down`, left: `${fmtLb(Math.max(0, cur - (start - next)))} lb to go` });
  }
  const n = realSessions(st).length; const mark = WORKOUT_MARKS.find(m => m > n);
  if (mark) out.push({ kind: 'workouts', label: `${mark} workouts`, left: `${mark - n} to go` });
  const { weeks } = weekRuns(st, today); const cur = weeks.length ? weeks[weeks.length - 1].run : 0;
  const sm = STREAK_MARKS.find(m => m > cur);
  if (sm) out.push({ kind: 'streak', label: sm === 1 ? 'First full week' : `${sm}-week streak`, left: sm === 1 ? 'finish every training day in a week' : `${sm - cur} more week${sm - cur === 1 ? '' : 's'}` });
  return out;
}

/**
 * Decide what to show. Pure: returns what to show and what to mark, and the caller applies it.
 *  - First rollout (no INIT marker): every existing win is filed away silently (v2.13.1: nothing pops up for old wins,
 *    and no welcome card). With no win yet and some data, `welcome` is still computed for callers that want it.
 *  - After that: every unseen win is shown together on one card.
 * Returns { show: [wins], silent: [ids], welcome: obj|null, rollout: bool }
 */
export function planCelebration(st, opts = {}) {
  const wins = computeWins(st, opts); const seen = seenSet(st);
  if (!seen.has(INIT_ID)) {
    const ranked = byImportance(wins);
    const hero = ranked[0] || null;
    const hasData = realWeighIns(st).length > 0 || realSessions(st).length > 0;
    let welcome = null;
    if (!hero && hasData) {
      const nx = nextUp(st, opts); const nm = nameOf(opts); const first = nx[0];
      welcome = { id: 'welcome', kind: 'welcome', icon: '🏆', kicker: 'Milestones', title: 'Milestones are on', stat: 'Wins live here', sub: first ? `Next: ${first.label} · ${first.left}` : 'Your first win is coming',
        line: nm ? `${nm}, big wins will pop up when you open Forge. Weight, streaks, PRs and more.` : 'Big wins will pop up when you open Forge. Weight, streaks, PRs and more.', data: {} };
    }
    return { rollout: true, show: [], silent: wins.map(w => w.id), welcome };
  }
  const fresh = byImportance(batchPRs(wins.filter(w => !seen.has(w.id))));
  return { rollout: false, show: fresh, silent: [], welcome: null };
}

/**
 * v2.13.1 baseline: wins that were already earned before today and never marked seen are filed away quietly, so a phone
 * that gets its history from sync (new phone) or never tapped "Let's go" doesn't pop up old milestones. Wins dated today
 * (or later) are left alone: they were reached today and still show once.
 */
export function baselineOldWins(st, opts = {}) {
  const today = opts.today && DATE.test(opts.today) ? opts.today : fromDays(Math.floor(Date.now() / 86400000));
  const seen = seenSet(st);
  const old = computeWins(st, { ...opts, today }).filter(w => !seen.has(w.id) && DATE.test(w.date || '') && w.date < today).map(w => w.id);
  const ids = seen.has(INIT_ID) ? old : [INIT_ID, ...old];
  markSeen(st, ids);
  return old.length;
}

/** Sample wins for "Preview a celebration" — clearly demo content, never saved as seen. */
export function previewSets(name = '') {
  const one = { id: 'preview:1', kind: 'weightLoss', icon: '⚡', kicker: 'Weight', date: '', rank: 110, title: '10 lb down', stat: '−10 lb', sub: '255 → 245 lb',
    line: addName(name, 'That is real change', '. Keep it rolling.'), data: {}, preview: true };
  const many = [
    { ...one, id: 'preview:2', title: '15 lb down', stat: '−15 lb', sub: '255 → 240 lb', rank: 115 },
    { id: 'preview:3', kind: 'streak', icon: '🔥', kicker: 'Consistency', date: '', rank: 54, title: '4-week streak', stat: '4 weeks', sub: '', line: '', data: {}, preview: true },
    { id: 'preview:4', kind: 'workouts', icon: '💪', kicker: 'Workouts', date: '', rank: 42, title: '25 workouts', stat: '25', sub: '', line: '', data: {}, preview: true },
    { id: 'preview:5', kind: 'pr', icon: '🏆', kicker: 'Strength', date: '', rank: 31, title: 'New PR: Bench Press', stat: '195 lb × 6', sub: '', line: '', data: {}, preview: true },
    { id: 'preview:6', kind: 'protein', icon: '🥩', kicker: 'Nutrition', date: '', rank: 20.7, title: '7 days of protein', stat: '7 days', sub: '', line: '', data: {}, preview: true },
  ];
  const goal = { id: 'preview:7', kind: 'weightGoal', icon: '🎯', kicker: 'Goal reached', date: '', rank: 1000, title: 'Goal weight', stat: '200 lb', sub: '55 lb down in total',
    line: name ? `You did it, ${name}. This is what the work was for.` : 'You did it. This is what the work was for.', data: {}, preview: true };
  return [[one], many, [goal]];
}
