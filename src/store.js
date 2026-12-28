// Local-only persistence (localStorage). Export/Import lives in Settings.
import { exercise } from './exercises.js';
import { FIX_DATE_20261129, FIX_IDS_20261129, isBadSpylt, isBadCC, fixedDrinks20261129, isBadSavedDrink, proteinEntriesFromFood, applySyncedTotals } from './foods.js';
import { PROGRAM, LEGACY_PROGRAM_V1, LEGACY_PROGRAM_V2, DEFAULT_SCHEDULE, LEGACY_SCHEDULE, CARDIO_START, scheduleSig, DEFAULT_TARGETS, DEFAULT_REST, BODYWEIGHT, DEFAULT_SUPPLEMENTS, DEFAULT_QUICK_FOODS, setActivePlan } from './program.js';
import { STORAGE_KEY, EXTRA_SETTINGS, FEATURES, migrateState } from './edition.js';

// v2.10.0 investor demo: a flag switches the whole app to a separate sandbox key. The real key is never read or written in demo.
export const DEMO_FLAG = 'forge.demo';
export const DEMO_KEY = STORAGE_KEY + '.demo';
export const DEMO = (() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem(DEMO_FLAG) === '1'; } catch { return false; } })();
const KEY = DEMO ? DEMO_KEY : STORAGE_KEY;
export const clone = o => JSON.parse(JSON.stringify(o));

export function ymd(d = new Date()) {
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function mondayOf(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); return x;
}
export function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

function defaults() {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    program: clone(PROGRAM),
    settings: {
      schedule: clone(FEATURES.cardio ? DEFAULT_SCHEDULE : LEGACY_SCHEDULE), // v2.13.0: the tester keeps the old week
      targets: clone(DEFAULT_TARGETS),
      rest: clone(DEFAULT_REST),
      sound: true,
      restChime: true,
      vibrate: true,
      weeklyTarget: FEATURES.cardio ? 5 : 4, // v2.13.0: 4 lifts + the cardio day
      ...(FEATURES.cardio ? { cardioWeek: true } : {}), // fresh installs start on the cardio week (no migration needed)
      cycleStart: ymd(mondayOf(new Date())),
      deloadEnabled: true,
      goalWeight: BODYWEIGHT.goal,
      ...EXTRA_SETTINGS,
      increments: {},        // per-exercise weight step overrides (lb)
      voice: true,           // speak "Rest over, next set" when timer ends
      voiceWarn: true,       // speak "10 seconds" with 10 s left
      barWeight: 45,         // Olympic barbell (lb)
      trapBarWeight: 45,     // trap/hex bar (lb)
      lastBackupAt: null,    // ISO timestamp of last successful backup share/download
      restNotify: false,     // phone notification when rest ends while the app is in the background
      earlyDeload: null,     // { from, reason } — early deload (7 days), see deload.js
      deloadDismissed: null, // { date, key } — 'Not now' on the deload prompt
      deloadLog: [],         // finished early deloads
      celebrations: true,    // v2.8.0: milestone pop-ups when the app opens
    },
    supplements: clone(DEFAULT_SUPPLEMENTS),
    quickFoods: clone(DEFAULT_QUICK_FOODS),
    injections: [],
    sessions: [],
    active: null,
    daily: {},
    bodyweight: BODYWEIGHT.start ? [clone(BODYWEIGHT.start)] : [],
    dizzyEvents: [],
    activities: [],        // Garmin import: walks, runs, rides, strength sessions (never counted as Forge workouts)
    milestonesSeen: [],    // v2.8.0: [{ id, at }] wins already celebrated (synced, one record per id; see milestones.js)
    garminDays: [],        // Garmin import: one record per day { date, steps, sleepH, rhr, sleepScore } — what Garmin said, kept apart from what you typed
    timer: null,
    favorites: [],
    savedMeals: [],
    recentFoods: [],
    myFoods: [],           // his own corrected numbers per barcode — used before any database
    exNotes: {},           // sticky per-exercise setup notes (seat height, pins, grip)
    oneTime: { cleanupEmpty20261113: { skipped: 'fresh install' } }, // baseline seed still runs on a fresh install (see applyOneTime)
  };
}

function migrate(s) {
  const d = defaults();
  const out = { ...d, ...s };
  out.settings = { ...d.settings, ...(s.settings || {}) };
  if (s.settings && s.settings.restChime === undefined && s.settings.sound !== undefined) out.settings.restChime = !!s.settings.sound;
  out.settings.targets = { ...d.settings.targets, ...((s.settings || {}).targets || {}) };
  out.settings.rest = { ...d.settings.rest, ...((s.settings || {}).rest || {}) };
  if (!out.settings.increments || typeof out.settings.increments !== 'object') out.settings.increments = {};
  if (!Array.isArray(out.settings.schedule) || out.settings.schedule.length !== 7) out.settings.schedule = d.settings.schedule;
  for (const k of ['sessions', 'bodyweight', 'dizzyEvents', 'activities', 'garminDays', 'milestonesSeen', 'supplements', 'quickFoods', 'injections', 'favorites', 'savedMeals', 'recentFoods', 'myFoods']) if (!Array.isArray(out[k])) out[k] = d[k];
  if (!out.program || !Array.isArray(out.program.workouts)) out.program = d.program;
  else if (out.program.id !== PROGRAM.id && !out.program.generated) migratePlan(out, d); // v2.5.0: a built plan is kept as is
  if (!out.daily || typeof out.daily !== 'object') out.daily = {};
  if (!Array.isArray(out.settings.deloadLog)) out.settings.deloadLog = [];
  out.oneTime = s.oneTime && typeof s.oneTime === 'object' && !Array.isArray(s.oneTime) ? { ...s.oneTime } : {}; // saved data only — never the fresh-install default
  migrateCardioWeek(out, s);
  migrateThuCardio(out);
  applyOneTime(out);
  if (!out.exNotes || typeof out.exNotes !== 'object' || Array.isArray(out.exNotes)) out.exNotes = {};
  // v1.1 shipped placeholder "example" supplements — swap them for the real defaults
  if (out.supplements.length && out.supplements.every(x => x.example)) out.supplements = d.supplements;
  setActivePlan(out.program);
  return out;
}

/**
 * v2.13.0 cardio week (personal edition only). A saved schedule that still equals the old default (Sun steps, Mon Upper A, Tue rest, Wed Lower A,
 * Thu steps, Fri Upper B, Sat Lower B) becomes the new default (Sun Upper A, Mon cardio, …). A custom schedule is never touched.
 * Runs once (settings.cardioWeek) so a schedule he sets back by hand is left alone. The streak target goes 4 → 5 (4 lifts + cardio) only when it
 * was the old default 4; weeks before the first cardio day keep their old target (weeklyTargetBefore) so the streak he already earned stays.
 */
export function migrateCardioWeek(out, saved = out) {
  if (!FEATURES.cardio || !out || !out.settings || (saved && saved.settings && saved.settings.cardioWeek)) return out;
  const st = out.settings;
  if (Array.isArray(st.schedule) && st.schedule.length === 7 && scheduleSig(st.schedule) === scheduleSig(LEGACY_SCHEDULE) && !(out.program && out.program.generated)) {
    st.schedule = clone(DEFAULT_SCHEDULE);
    if (+st.weeklyTarget === 4) { st.weeklyTarget = 5; st.weeklyTargetBefore = { date: CARDIO_START, target: 4 }; }
  }
  st.cardioWeek = true;
  return out;
}


/**
 * v2.19.0: Thursday becomes Zone 2 cardio, so Mon and Thu are both cardio days.
 * Upgrades phones still on a previous default week (Thursday = step walk), including the
 * synced variant where Tuesday was steps. A schedule he changed himself is left alone.
 * Runs once (oneTime.thuCardio). Sessions, daily logs, supplements and settings stay.
 */
const THU_CARDIO_FROM = [
  'lift:U1,cardio,rest,lift:L1,steps,lift:U2,lift:L2',
  'lift:U1,cardio,steps,lift:L1,steps,lift:U2,lift:L2',
  'steps,lift:U1,rest,lift:L1,steps,lift:U2,lift:L2',
  'steps,lift:U1,steps,lift:L1,steps,lift:U2,lift:L2',
];
export function migrateThuCardio(out) {
  if (!FEATURES.cardio || !out || !out.settings) return out;
  if (out.oneTime && out.oneTime.thuCardio) return out;
  const st = out.settings;
  if (Array.isArray(st.schedule) && st.schedule.length === 7 && THU_CARDIO_FROM.includes(scheduleSig(st.schedule)) && !(out.program && out.program.generated)) {
    st.schedule = clone(DEFAULT_SCHEDULE);
  }
  out.oneTime = out.oneTime && typeof out.oneTime === 'object' ? out.oneTime : {};
  out.oneTime.thuCardio = { at: new Date().toISOString() };
  return out;
}

/**
 * Plan upgrades (v1 3-lift → v1.9 5-lift → v2.0 final plan with supersets).
 * Keeps every logged session, weight, rest setting and the cycle start (same workout + exercise ids).
 * A permanent swap is carried onto the new slot that has the same default lift
 * (lifts removed from the plan — seated cable row, hip thrust — keep their history; their swap is listed in droppedSwaps).
 * Tuesday is always rest; an untouched old schedule becomes the new default.
 */
const LEGACY = { 'dre-ul4-v1': LEGACY_PROGRAM_V1, 'dre-ul4-v2': LEGACY_PROGRAM_V2 };
export function migratePlan(out, d = defaults()) {
  const old = out.program; const fromId = old.id || 'unknown';
  const longDays = (old.workouts || []).some(w => (w.exercises || []).length > 3);
  const legacyPlan = LEGACY[fromId] || (longDays ? LEGACY_PROGRAM_V2 : LEGACY_PROGRAM_V1);
  const prog = clone(PROGRAM); const kept = []; const dropped = [];
  for (const w of old.workouts || []) {
    const legacy = legacyPlan.workouts[w.id] || [];
    (w.exercises || []).forEach((slot, i) => {
      const def = legacy[i];
      if (!def || !slot || !slot.ex || slot.ex === def) return;
      let hit = false;
      for (const nw of prog.workouts) for (const ns of nw.exercises) if (ns.ex === def) {
        ns.ex = slot.ex; hit = true; kept.push({ from: def, to: slot.ex });
        const sx = exercise(slot.ex);
        if (sx && sx.swapReps) { ns.reps = [...sx.swapReps]; ns.note = sx.swapNote || ''; }
      }
      if (!hit) dropped.push({ from: def, to: slot.ex });
    });
  }
  out.program = prog;
  const sig = (out.settings.schedule || []).map(x => (x && x.type === 'lift' ? `lift:${x.workout}` : x && x.type)).join();
  if (sig === LEGACY_PROGRAM_V1.schedule.join() || sig === LEGACY_PROGRAM_V2.schedule.join()) out.settings.schedule = clone(d.settings.schedule);
  else if (Array.isArray(out.settings.schedule) && out.settings.schedule.length === 7) out.settings.schedule[2] = { type: 'rest' }; // Tuesday: always rest
  const rec = { from: fromId, to: PROGRAM.id, at: new Date().toISOString(), keptSwaps: kept, droppedSwaps: dropped };
  out.planMigrations = [...(Array.isArray(out.planMigrations) ? out.planMigrations : out.planMigration ? [out.planMigration] : []), rec];
  out.planMigration = rec;
  return out;
}

/**
 * One-time setups, each guarded by a flag in state.oneTime so it runs once and never overwrites data.
 * baseline20261113 (Marquan asked, v2.0.1): log the Nov 13 Renpho scan as the baseline.
 * v2.0.3 no longer forces cycleStart to Nov 23 — week 1 starts on the first logged lift.
 */
export const BASELINE_20261113 = {
  date: '2026-11-13', lb: 256.0, bf: 39.6, visceral: 21, skeletalMuscleLb: 99.4, fatFreeLb: 154.6, muscleLb: 147.0, bmr: 1872,
  source: 'renpho', baseline: true,
};
export const PLAN_START_20261123 = '2026-11-23';
/** A session counts only with at least one logged set. */
const setCount = x => (x && Array.isArray(x.exercises) ? x.exercises : []).reduce((n, e) => n + (Array.isArray(e && e.sets) ? e.sets.length : 0), 0);
const MACHINE_MADE = x => !!x && (['migration', 'setup', 'seed', 'sample', 'onetime'].includes(x.source) || x.migrated === true || x.setup === true || x.seeded === true || /^(seed|mig|setup|onetime)/.test(String(x.id || '')));
/**
 * cleanupEmpty20261113 (v2.0.2, once): drop sessions that have ZERO logged sets AND were made by
 * migration/setup/sample code. A session with any logged set is never touched; nor is one the user made.
 */
export function cleanupEmptySessions(out) {
  if (out.oneTime.cleanupEmpty20261113) return out;
  const removed = [];
  out.sessions = (Array.isArray(out.sessions) ? out.sessions : []).filter(x => {
    if (setCount(x) === 0 && MACHINE_MADE(x)) { removed.push(String(x.id)); return false; }
    return true;
  });
  out.oneTime.cleanupEmpty20261113 = { at: new Date().toISOString(), removed };
  return out;
}
/** A session counts only with at least one logged set. In-progress sets use a `done` flag; finished sessions store only the sets that were logged. */
export function loggedSetCount(session) {
  if (!session || !Array.isArray(session.exercises)) return 0;
  return session.exercises.reduce((n, e) => {
    const sets = Array.isArray(e && e.sets) ? e.sets : [];
    const flagged = sets.some(x => x && typeof x.done === 'boolean');
    return n + (flagged ? sets.filter(x => x && x.done).length : sets.length);
  }, 0);
}
/** Bad-day view of an in-progress session (first 2 lifts × 2 sets). */
export function visibleExercises(a) {
  const all = Array.isArray(a && a.exercises) ? a.exercises : [];
  const exs = a && a.badDay ? all.slice(0, 2) : all;
  return exs.map(e => ({ e, sets: a && a.badDay ? (e.sets || []).slice(0, 2) : (e.sets || []) }));
}
/** Turn an in-progress session into a saved record (only checked-off sets). */
export function materializeActive(a, end = new Date()) {
  const exercises = visibleExercises(a).map(({ e, sets }) => ({
    exId: e.exId, reps: e.reps,
    sets: (sets || []).filter(s => s && s.done).map(s => {
      const o = { weight: +s.weight || 0, reps: +s.reps, rir: s.rir ?? null };
      if (s.pr && s.pr.length) o.pr = s.pr;
      return o;
    }),
    ...(e.ss ? { ss: e.ss, ssPos: e.ssPos } : {}),
    ...(e.swappedFrom ? { swappedFrom: e.swappedFrom } : {}),
    ...(e.note ? { note: e.note } : {}),
    ...(e.effort ? { effort: e.effort } : {}),
  }));
  const rec = { ...a, end: end instanceof Date ? end.toISOString() : String(end), status: 'done', exercises };
  delete rec.paused;
  return rec;
}
export const STALE_ACTIVE_MS = 6 * 3600e3;
export function isStaleActive(a, now = new Date(), maxAgeMs = STALE_ACTIVE_MS) {
  if (!a) return false;
  const today = ymd(now);
  const dateKey = a.date || (a.start ? String(a.start).slice(0, 10) : '');
  if (dateKey && dateKey < today) return true;
  const start = Date.parse(a.start || '') || 0;
  return start > 0 && (now.getTime() - start) >= maxAgeMs;
}
/** Last auto-save of a leftover in-progress workout (for a one-time toast). Not persisted. */
export let lastFinalize = null;
/**
 * If a workout was left open from a previous day (or for 6+ hours) and has logged sets,
 * save it as completed so Today is never stuck on yesterday's screen. Empty leftovers are discarded.
 * Runs on every launch (idempotent when there is no stale active session).
 */
export function finalizeStaleActive(out, now = new Date()) {
  const a = out && out.active;
  if (!a || !isStaleActive(a, now)) return out;
  const rec = materializeActive(a, now);
  const n = loggedSetCount(rec);
  lastFinalize = { at: (now instanceof Date ? now : new Date()).toISOString(), id: a.id, date: rec.date, workout: rec.workoutName || rec.workoutId, sets: n, saved: n > 0 };
  if (n > 0) {
    out.sessions = Array.isArray(out.sessions) ? out.sessions : [];
    if (!out.sessions.some(s => s && s.id === rec.id)) out.sessions.push(rec);
    maybeStartCycle(out, rec.date || ymd(now));
  }
  out.active = null;
  out.timer = null;
  return out;
}
/**
 * v2.3.0 one-time: mark leftover sessions that have real sets but were never flagged done/ended.
 * Stale in-progress workouts are handled every launch by finalizeStaleActive.
 */
export function repairSessions230(out) {
  if (out.oneTime.repairSessions230) return out;
  const marked = [];
  for (const s of out.sessions || []) {
    if (!s) continue;
    if (loggedSetCount(s) > 0 && s.status !== 'done' && s.status !== 'ended') {
      marked.push(s.id);
      s.status = 'done';
      if (!s.end) s.end = s.start || new Date().toISOString();
    }
  }
  out.oneTime.repairSessions230 = { at: new Date().toISOString(), marked };
  return out;
}

export function applyOneTime(out) {
  if (!out.oneTime || typeof out.oneTime !== 'object' || Array.isArray(out.oneTime)) out.oneTime = {};
  cleanupEmptySessions(out);
  if (FEATURES.personalMigrations) {
    fixDrinks20261129(out);
    stableIds224(out);
    restartPlan20261206(out);
  }
  repairSessions230(out);
  finalizeStaleActive(out);
  migrateState(out);
  if (!FEATURES.personalMigrations) return out;
  if (out.oneTime.baseline20261113) return out;
  // v2.0.3: seed the Nov 13 baseline on a fresh phone too, but do NOT force cycleStart to
  // Nov 23 — that date has passed, and week 1 now starts on the first logged lift.
  const done = { at: new Date().toISOString(), addedBaseline: false, cycleStart: { from: out.settings.cycleStart, kept: true } };
  if (!out.bodyweight.some(b => b && b.date === BASELINE_20261113.date)) {
    out.bodyweight.push(clone(BASELINE_20261113));
    out.bodyweight.sort((a, b) => a.date.localeCompare(b.date));
    done.addedBaseline = true;
  }
  out.oneTime.baseline20261113 = done;
  return out;
}

/**
 * v2.2.3 one-time: replace the two bad Nov 29 drink entries (bad Open Food Facts scan) with label numbers.
 * Runs once per phone (the flag is local), and is safe on both: the corrected entries have fixed ids,
 * so both phones write the same records; the removed entries get tombstones through the sync tracker,
 * and sync.merge() also drops the bad entries if a not-yet-updated phone pushes them again.
 * Only touches entries that still have the bad numbers; skips if he already fixed the day by hand.
 */
export function fixDrinks20261129(out) {
  if (out.oneTime.fixDrinks20261129) return out;
  const done = { at: new Date().toISOString(), removed: [], added: [], recents: 0, skipped: null };
  const day = out.daily && out.daily[FIX_DATE_20261129];
  const log = day && Array.isArray(day.foodLog) ? day.foodLog : null;
  if (log) {
    const badS = log.filter(isBadSpylt), badC = log.filter(isBadCC);
    const has = id => log.some(e => e && e.id === id);
    const quick = log.some(e => e && e.source === 'quick' && Math.abs((+e.kcal || 0) - 270) <= 20 && Math.abs((+e.protein || 0) - 40) <= 5);
    const goodS = has(FIX_IDS_20261129.spylt) || log.some(e => e && /spylt/i.test(e.name || '') && !isBadSpylt(e));
    const goodC = has(FIX_IDS_20261129.cc) || log.some(e => e && /orchard peach|clearly canadian/i.test(e.name || '') && !isBadCC(e));
    const first = badS[0] || badC[0];
    const fixed = fixedDrinks20261129(first?.meal || 'dinner', first?.ts || null);
    const next = [];
    for (const e of log) {
      if (badS.includes(e)) {
        done.removed.push(e.id);
        if (!quick && !goodS && !next.some(x => x.id === fixed.spylt.id)) { next.push(fixed.spylt); done.added.push(fixed.spylt.id); }
      } else if (badC.includes(e)) {
        done.removed.push(e.id);
        if (!quick && !goodC && !next.some(x => x.id === fixed.cc.id)) { next.push(fixed.cc); done.added.push(fixed.cc.id); }
      } else next.push(e);
    }
    if (done.removed.length) {
      day.foodLog = next;
      day.proteinLog = proteinEntriesFromFood(day);
      applySyncedTotals(day);
    }
    if (quick) done.skipped = 'quick add of about 270 kcal / 40 g already logged';
    else if (!done.removed.length) done.skipped = (goodS || goodC) ? 'already corrected' : 'bad entries not found';
  } else done.skipped = 'no Nov 29 food log';
  // saved recents / favorites: swap the bad per-serving numbers for the label's
  const ver = fixedDrinks20261129();
  for (const k of ['recentFoods', 'favorites']) {
    if (!Array.isArray(out[k])) continue;
    out[k] = out[k].map(f => {
      if (!isBadSavedDrink(f)) return f;
      const v = /spylt/i.test(f.name || '') || /^0*85004588/.test(String(f.barcode || '')) ? ver.spylt : ver.cc;
      done.recents++;
      return { ...f, name: v.name, barcode: f.barcode || v.barcode, servingLabel: v.servingLabel, servingGrams: v.servingGrams, unit: 'ml', kcal: v.kcal / v.qty, protein: v.protein / v.qty, fat: 0, carbs: v.carbs / v.qty, source: 'verified' };
    });
  }
  out.oneTime.fixDrinks20261129 = done;
  return out;
}

/**
 * v2.2.4 one-time: give old weekly / dizziness records without an id a stable id made from their own
 * date + time, so both phones derive the SAME id (no duplicates) and the records sync under one key.
 */
const idHash = str => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
export function stableIds224(out) {
  if (out.oneTime.stableIds224) return out;
  const done = { at: new Date().toISOString(), injections: 0, dizzyEvents: 0 };
  for (const [k, pre] of [['injections', 'inj'], ['dizzyEvents', 'dz']]) {
    if (!Array.isArray(out[k])) continue;
    const seen = new Set(out[k].map(x => x && x.id).filter(Boolean));
    out[k] = out[k].map(x => {
      if (!x || typeof x !== 'object' || x.id) return x;
      let id = `${pre}-${x.date || String(x.ts || '').slice(0, 10)}-${idHash(`${x.date || ''}|${x.ts || ''}|${x.sessionId || ''}`)}`;
      for (let n = 2; seen.has(id); n++) id = id.replace(/~\d+$/, '') + '~' + n;
      seen.add(id); done[k]++;
      return { id, ...x };
    });
  }
  out.oneTime.stableIds224 = done;
  return out;
}

/** True when any saved session has at least one logged set. */
export function hasLoggedLifts(st = state) {
  return (st.sessions || []).some(s => loggedSetCount(s) > 0);
}
/**
 * If he has no real lifts yet, set week 1 to `when` (local YYYY-MM-DD or Date).
 * Never overwrites cycleStart once a session with logged sets exists. Settings stays editable.
 * Returns true when the date changed.
 */
export function maybeStartCycle(st = state, when = new Date()) {
  if (hasLoggedLifts(st)) return false;
  const day = typeof when === 'string' ? when : ymd(when);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  if (st.settings.cycleStart === day) return false;
  st.settings.cycleStart = day;
  return true;
}

function freshState() { const d = defaults(); applyOneTime(d); migrateThuCardio(d); setActivePlan(d.program); return d; }
function load() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) { console.warn('load failed', e); }
  return freshState();
}

export let state = load();
let saveHook = null;
/** v2.2.0: sync watches saves (change tracker + debounced auto sync). */
export function onSave(fn) { saveHook = fn; }
export function save() { setActivePlan(state.program); if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(state)); if (saveHook) try { saveHook(); } catch (e) { /* sync must never break saving */ } }
/** v2.2.0: replace state with a merged copy from sync (same normalisation as an import). */
let syncApplyHook = null;
/** v2.13.1: called synchronously right after synced data replaces the state, before sync awaits the network again. */
export function onSyncApply(fn) { syncApplyHook = fn; }
export function applySynced(obj) { state = migrate(obj); save(); if (syncApplyHook) try { syncApplyHook(); } catch (e) { /* milestones must never break sync */ } }
try { if (typeof localStorage !== 'undefined' && localStorage.getItem(KEY)) save(); } catch (e) { /* persist one-time setups right away */ }
export function replaceState(obj) { state = migrate(obj); save(); }
export function resetAll() { if (typeof localStorage !== 'undefined') localStorage.removeItem(KEY); state = freshState(); save(); }
export function resetProgram() { state.program = clone(PROGRAM); save(); }

/**
 * v2.5.0 plan builder: switch to a built plan. Logs, food, weigh-ins and settings are never touched.
 * The plan it replaces (and its schedule) is kept in prevProgram / prevSchedule so you can switch back.
 */
export function adoptPlan(plan) {
  if (!plan || !Array.isArray(plan.workouts)) return false;
  if (state.program && state.program.id !== plan.id) { state.prevProgram = clone(state.program); state.prevSchedule = clone(state.settings.schedule); }
  state.program = clone(plan);
  if (Array.isArray(plan.schedule) && plan.schedule.length === 7) state.settings.schedule = clone(plan.schedule);
  state.settings.weeklyTarget = (plan.schedule || []).filter(x => x && x.type === 'lift').length || state.settings.weeklyTarget;
  state.settings.planInput = clone(plan.input || null);
  save();
  return true;
}
/** Switch back to the plan before the last adoptPlan (or the default plan). Logs are kept. */
export function restorePrevPlan() {
  const prev = state.prevProgram && Array.isArray(state.prevProgram.workouts) ? state.prevProgram : clone(PROGRAM);
  const prevSched = Array.isArray(state.prevSchedule) && state.prevSchedule.length === 7 ? state.prevSchedule : clone(FEATURES.cardio ? DEFAULT_SCHEDULE : LEGACY_SCHEDULE);
  const cur = state.program; const curSched = state.settings.schedule;
  state.program = clone(prev); state.settings.schedule = clone(prevSched);
  state.prevProgram = clone(cur); state.prevSchedule = clone(curSched);
  state.settings.weeklyTarget = state.settings.schedule.filter(x => x && x.type === 'lift').length || state.settings.weeklyTarget;
  save();
  return state.program;
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function day(date = ymd()) {
  if (!state.daily[date]) state.daily[date] = { protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: null, steps: 0, dizzy: null, dizzyNote: '', cls: false };
  const d = state.daily[date];
  if (!Array.isArray(d.proteinLog)) d.proteinLog = d.protein ? [{ id: uid(), ts: null, g: d.protein, label: 'earlier' }] : [];
  if (!Array.isArray(d.foodLog)) d.foodLog = [];
  if (!d.supps || typeof d.supps !== 'object') d.supps = {};
  return d;
}
export function recalcProtein(d) { d.protein = d.proteinLog.reduce((a, e) => a + (+e.g || 0), 0); }

/**
 * v2.11.1 (Brooke, Dec 8): the 12-month plan restarts with week 1 = Sun Dec 6 2026. Runs once (state.oneTime flag).
 * Only records the plan start in settings (settings.planRestart); sessions, logs, weights and cycleStart are untouched.
 */
export function restartPlan20261206(out) {
  if (out.oneTime.restartPlan20261206) return out;
  out.settings.planRestart = { week1: '2026-12-06', firstLift: '2026-12-09', firstWorkout: 'L1' };
  out.oneTime.restartPlan20261206 = { at: new Date().toISOString(), cycleStartKept: out.settings.cycleStart || null };
  return out;
}
