// Supplement schedule approved by Marquan through Coach Brooke (personal edition, non-demo only).
//
// Storage: the checklist definitions live in state.supplements (one sync record per item, key "sup:<id>"),
// and each day's ticks live in state.daily[date].supps[id] (one sync record per tick, key "ds:<date>:<id>").
// Sync merges per record, newest stamp wins. The gist still holds the old Android definitions
// (sup:creatine "Creatine 5 g", sup:protein-shake), so a fresh iPhone that syncs can receive them.
//
// Approach: the schedule is re-applied on every load and every sync apply (store.migrate), but only to
// items that still carry an OLD default definition (or are missing). Anything he edits in Settings no
// longer matches an old default, so his edits stick; an old synced copy can only bring back an old
// default, which is upgraded again straight away. Ids of creatine and protein-shake are kept, so past
// ticks stay attached. Nothing is deleted from daily tick history.

export const SUPP_SCHEDULE_VERSION = 2; // v2: adds Beet root powder once (v2.17.4)

export const SUPP_SCHEDULE = [
  { id: 'creatine', name: 'Creatine 3–5 g (daily, rest days too)', amount: '', timing: 'morning' },
  { id: 'vitamin-d3-k', name: 'Vitamin D3 + K (with food that has some fat)', amount: '', timing: 'morning' },
  { id: 'omega-3', name: 'Omega-3 fish oil (with food)', amount: '', timing: 'morning' },
  { id: 'beet-root', name: 'Beet root powder', amount: '', timing: 'cardio', note: "Best on Mon/Thu cardio days; don't stack with L-citrulline pre-lift; skip if lightheaded." },
  { id: 'prelift-meal', name: 'Pre-lift carb + protein meal + electrolytes', amount: '', timing: 'pre', liftOnly: true },
  { id: 'citrulline-pine', name: 'L-citrulline', amount: '', timing: 'pre', liftOnly: true, note: 'Skip if lightheaded; never on an empty stomach.' },
  { id: 'protein-shake', name: 'Protein shake', amount: '1 shake', timing: 'post', proteinG: 50 },
  { id: 'zinc', name: 'Zinc', amount: '', timing: 'dinner', note: 'With food, label dose only. Ask doctor at lab follow-up (copper).' },
  { id: 'magnesium-glycinate', name: 'Magnesium glycinate', amount: '', timing: 'bedtime' },
];
export const SUPP_REMINDER = 'No iron unless your doctor says to.';

/** Group labels, in display order. Extra timings (e.g. Evening, from the editor) follow after these. */
export const SUPP_GROUPS = [
  ['morning', 'Morning, with breakfast'],
  ['cardio', 'Cardio / optional'],
  ['pre', 'Pre-lift, 1–2 h before'],
  ['post', 'After lifting / as needed'],
  ['dinner', 'Dinner'],
  ['bedtime', 'Bedtime'],
];
export const SUPP_TIMINGS_PERSONAL = [...SUPP_GROUPS, ['evening', 'Evening']];

const clone = o => JSON.parse(JSON.stringify(o));
const amt = s => String((s && (s.amount || s.dose)) || '');

/** Old shipped definitions (v1.x–v2.17.1) that the new schedule replaces. */
function isOldDefault(s) {
  if (!s || typeof s !== 'object') return false;
  if (s.example) return true;
  if (s.id === 'creatine') return s.name === 'Creatine' && (amt(s) === '5 g' || amt(s) === '') && !s.note;
  if (s.id === 'protein-shake') return s.name === 'Protein shake' && (amt(s) === '1 shake' || amt(s) === '') && (s.timing === 'post' || !s.timing) && !s.note;
  // v2.17.4: Marquan takes L-citrulline only. The v2.17.4 label is a previous default.
  if (s.id === 'citrulline-pine') return s.name === 'L-citrulline + pine bark';
  return false;
}

/**
 * Idempotent. Returns true when something changed.
 * - Old default creatine / protein shake → new definition (same id, same position kept).
 * - Missing schedule items → inserted in schedule order next to their neighbours.
 * - Items he added himself are kept.
 */
export function applySupplementSchedule(out) {
  if (!out || typeof out !== 'object') return false;
  if (!Array.isArray(out.supplements)) return false;
  let changed = false;
  let upgraded = false;
  let upgradedLabel = false;
  let list = out.supplements.filter(s => s && typeof s === 'object');
  if (list.length !== out.supplements.length) changed = true;
  // nothing but old shipped defaults (e.g. an old backup restored after the update)
  const onlyOld = list.length > 0 && list.every(s => SUPP_SCHEDULE.some(d => d.id === s.id) && isOldDefault(s));
  list = list.map(s => {
    if (!isOldDefault(s)) return s;
    const def = SUPP_SCHEDULE.find(x => x.id === s.id);
    changed = true;
    if (!def) return s; // example placeholders with other ids: handled below
    if (s.id === 'citrulline-pine') { upgradedLabel = true; return { ...s, name: def.name }; } // rename only; keep his note/timing edits
    const next = { ...clone(def) };
    upgraded = true;
    if (def.id === 'protein-shake' && s.proteinG !== undefined) next.proteinG = s.proteinG; // keep his quick-add grams
    if (def.id === 'protein-shake' && s.proteinG === undefined && 'proteinG' in s) delete next.proteinG;
    return next;
  });
  // v1.1 example placeholders that are not creatine/protein-shake: drop them only if every item was an example
  if (list.length && list.every(s => s.example)) { list = []; changed = true; }
  out.oneTime = out.oneTime && typeof out.oneTime === 'object' ? out.oneTime : {};
  const prevV = Number(out.oneTime.suppSchedule?.v) || 0;
  const first = prevV < 1;
  // v2.17.4: phones already on schedule v1 (v2.17.2 / v2.17.3) get Beet root powder added once.
  const addBeet = prevV < 2 && !first;
  // Fill in schedule items only on the first run on this phone, or when the list is nothing but old defaults
  // (e.g. an old backup restored). After that, an item he removes in Settings stays removed.
  if (first || onlyOld) {
    const have = new Set(list.map(s => s.id));
    SUPP_SCHEDULE.forEach((def, idx) => {
      if (have.has(def.id)) return;
      let at = -1;
      for (let j = idx - 1; j >= 0 && at < 0; j--) { const p = list.findIndex(s => s.id === SUPP_SCHEDULE[j].id); if (p >= 0) at = p + 1; }
      if (at < 0) for (let j = idx + 1; j < SUPP_SCHEDULE.length && at < 0; j++) { const p = list.findIndex(s => s.id === SUPP_SCHEDULE[j].id); if (p >= 0) at = p; }
      if (at < 0) at = list.length;
      list.splice(at, 0, clone(def));
      have.add(def.id);
      changed = true;
    });
  }
  if (addBeet && !list.some(s => s.id === 'beet-root')) {
    const def = SUPP_SCHEDULE.find(d => d.id === 'beet-root');
    const idx = SUPP_SCHEDULE.indexOf(def);
    let at = -1;
    for (let j = idx - 1; j >= 0 && at < 0; j--) { const p = list.findIndex(s => s.id === SUPP_SCHEDULE[j].id); if (p >= 0) at = p + 1; }
    if (at < 0) for (let j = idx + 1; j < SUPP_SCHEDULE.length && at < 0; j++) { const p = list.findIndex(s => s.id === SUPP_SCHEDULE[j].id); if (p >= 0) at = p; }
    if (at < 0) at = list.length;
    list.splice(at, 0, clone(def));
    changed = true;
  }
  // Old synced copies carry the old order numbers (protein shake = 2nd). When old defaults were just
  // upgraded, or on the first run, put the schedule items back in schedule order; items he added keep their spots.
  if (first || upgraded) {
    const slots = [];
    list.forEach((s, i) => { if (SUPP_SCHEDULE.some(d => d.id === s.id)) slots.push(i); });
    const sorted = slots.map(i => list[i]).sort((a, b) => SUPP_SCHEDULE.findIndex(d => d.id === a.id) - SUPP_SCHEDULE.findIndex(d => d.id === b.id));
    slots.forEach((pos, j) => { if (list[pos] !== sorted[j]) changed = true; list[pos] = sorted[j]; });
  }
  if (changed) out.supplements = list;
  if (!(prevV >= SUPP_SCHEDULE_VERSION)) out.oneTime.suppSchedule = { v: SUPP_SCHEDULE_VERSION, at: new Date().toISOString() };
  return changed;
}

/** Items shown on the checklist for a date. Pre-lift items only on lift days (per the app's schedule). */
export function visibleSupplements(list, liftDay) {
  return (Array.isArray(list) ? list : []).filter(s => s && (liftDay || !s.liftOnly));
}

/** Group visible items by timing, schedule order first, then any other timing in first-seen order. */
export function groupSupplements(list, fallbackLabels = []) {
  const labels = new Map([...fallbackLabels, ...SUPP_GROUPS]);
  for (const [k, l] of fallbackLabels) if (!SUPP_GROUPS.some(g => g[0] === k)) labels.set(k, l);
  const order = SUPP_GROUPS.map(g => g[0]);
  const keys = [...order];
  for (const s of list) if (!keys.includes(s.timing)) keys.push(s.timing);
  return keys.map(k => [labels.get(k) || (k ? k[0].toUpperCase() + k.slice(1) : 'Other'), list.filter(s => s.timing === k)]).filter(([, xs]) => xs.length);
}
