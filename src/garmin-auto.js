// v2.7.0 — automatic Garmin data. A daily GitHub Action (scripts/garmin-sync.mjs) writes garmin.json into the same private
// "Rep sync" gist the app syncs through; this module pulls that file after a normal sync and merges it with the SAME
// import path as the manual Garmin file import (planImport/applyImport): typed values always win, differences become
// conflicts you review in Settings. Personal build only (FEATURES.garminAuto).
import { planImport, applyImport } from './garmin.js';
import { FEATURES } from './edition.js';

export const AUTO_FILE = 'garmin.json';
export const AUTO_KEY = 'rep-garmin-auto.v1';   // this phone only: when we last looked, what the file said, conflicts waiting
export const CHECK_MS = 10 * 60 * 1000;
export const STALE_MS = 36 * 3600 * 1000;       // two scheduled runs a day → a day and a half without a good one is worth a warning
const API = 'https://api.github.com';

const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);
export function readRec(ls = store()) { try { return JSON.parse(ls && ls.getItem(AUTO_KEY)) || {}; } catch { return {}; } }
function writeRec(rec, ls = store()) { try { if (ls) ls.setItem(AUTO_KEY, JSON.stringify(rec)); } catch { /* full storage: skip */ } }

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** garmin.json → { ok, parsed } with every field re-validated (the file lives in a gist, so don't trust its shape). */
export function parseAutoDoc(doc) {
  if (!doc || typeof doc !== 'object' || doc.v !== 1) return null;
  const days = {};
  for (const [d, g] of Object.entries(doc.days || {})) {
    if (!DATE.test(d) || !g || typeof g !== 'object') continue;
    const o = {};
    if (isNum(g.steps) && g.steps >= 0 && g.steps < 200000) o.steps = Math.round(g.steps);
    if (isNum(g.sleepH) && g.sleepH > 0 && g.sleepH < 24) o.sleepH = g.sleepH;
    if (isNum(g.rhr) && g.rhr > 20 && g.rhr < 200) o.rhr = Math.round(g.rhr);
    if (isNum(g.sleepScore) && g.sleepScore >= 0 && g.sleepScore <= 100) o.sleepScore = Math.round(g.sleepScore);
    for (const k of ['deepS', 'lightS', 'remS', 'awakeS']) if (isNum(g[k]) && g[k] >= 0 && g[k] <= 86400) o[k] = Math.round(g[k]); // v2.12.0 sleep stages
    if (Object.keys(o).length) days[d] = o;
  }
  const weights = (Array.isArray(doc.weights) ? doc.weights : []).filter(w => w && DATE.test(w.date) && isNum(w.lb) && w.lb > 50 && w.lb < 800).map(w => ({ date: w.date, lb: w.lb, ...(isNum(w.bf) && w.bf > 2 && w.bf < 75 ? { bf: w.bf } : {}), from: 'api' }));
  const activities = (Array.isArray(doc.activities) ? doc.activities : []).filter(a => a && typeof a.id === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(a.start || '') && DATE.test(a.date) && typeof a.kind === 'string').map(a => {
    const o = { id: a.id.slice(0, 40), date: a.date, start: a.start, kind: a.kind.slice(0, 20), src: 'garmin', from: 'api' };
    if (typeof a.label === 'string') o.label = a.label.slice(0, 60);
    if (typeof a.title === 'string') o.title = a.title.slice(0, 100);
    for (const k of ['mins', 'kcal', 'avgHr', 'maxHr', 'mi']) if (isNum(a[k]) && a[k] > 0) o[k] = a[k];
    return o;
  });
  const counts = { activities: activities.length, days: Object.keys(days).length, weights: weights.length };
  return { status: doc.status === 'error' ? 'error' : 'ok', syncedAt: typeof doc.syncedAt === 'string' ? doc.syncedAt : null, error: doc.error && typeof doc.error.code === 'string' ? { code: doc.error.code.slice(0, 40), at: doc.error.at || null } : null,
    parsed: { files: [{ name: 'Garmin auto-sync', counts, notes: [] }], activities, weights, days } };
}

async function fetchDoc(token, gistId, fetchImpl) {
  const r = await fetchImpl(`${API}/gists/${encodeURIComponent(gistId)}`, { cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`gist ${r.status}`);
  const g = await r.json(); const f = g.files && g.files[AUTO_FILE];
  if (!f) return { missing: true };
  let text = f.content; if (f.truncated || typeof text !== 'string') text = await (await fetchImpl(f.raw_url, { cache: 'no-store' })).text();
  return { doc: JSON.parse(text) };
}

/** Pull garmin.json and merge it. Never throws. Returns { changed, applied, conflicts, checked }. */
export async function pullGarminAuto({ token, gistId, state, save, fetchImpl = (...a) => fetch(...a), now = Date.now(), force = false, ls = store(), enabled = FEATURES.garminAuto } = {}) {
  const out = { changed: false, applied: null, conflicts: 0, checked: false };
  if (!enabled || !token || !gistId) return out;
  const rec = readRec(ls);
  if (!force && rec.checkedAt && now - rec.checkedAt < CHECK_MS && rec.gistId === gistId) return out;
  out.checked = true;
  let got;
  try { got = await fetchDoc(token, gistId, fetchImpl); } catch { writeRec({ ...rec, checkedAt: now, gistId, fetchFailed: true }, ls); return out; }
  const next = { ...rec, checkedAt: now, gistId, fetchFailed: false };
  if (got.missing) { next.none = true; writeRec(next, ls); return out; }
  const auto = parseAutoDoc(got.doc);
  if (!auto) { next.none = false; next.bad = true; writeRec(next, ls); return out; }
  next.none = false; next.bad = false; next.status = auto.status; next.syncedAt = auto.syncedAt; next.error = auto.error;
  const sig = `${auto.syncedAt}|${auto.status}`;
  if (auto.status === 'ok' || auto.parsed.activities.length || Object.keys(auto.parsed.days).length || auto.parsed.weights.length) {
    // An unchanged file merges to nothing, but re-running keeps conflicts honest if he since edited a number by hand.
    const plan = planImport(state, auto.parsed);
    const before = JSON.stringify([state.activities, state.garminDays, state.daily, state.bodyweight]);
    const done = applyImport(state, plan, []);   // [] = keep every typed value; only new/unchanged-garmin values are written
    const changed = JSON.stringify([state.activities, state.garminDays, state.daily, state.bodyweight]) !== before;
    if (changed && typeof save === 'function') save();
    next.conflicts = plan.conflicts.length; next.payload = plan.conflicts.length ? auto.parsed : null;
    if (changed) { next.lastMergeAt = now; next.lastMerge = { activities: done.activities, steps: done.steps, sleep: done.sleep, weights: done.weights }; }
    out.changed = changed; out.applied = done; out.conflicts = plan.conflicts.length;
  }
  next.sig = sig; writeRec(next, ls);
  return out;
}

const ERR = {
  key_rejected: 'Garmin turned the key down. It has most likely expired or been deleted. Make a new Garmin Personal API key and put it in the GARMIN_PERSONAL_API_KEY secret.',
  rate: 'Garmin asked us to slow down. It will try again at the next scheduled run.',
  garmin_unavailable: 'Garmin’s servers didn’t answer. It will try again at the next scheduled run.',
  bad_data: 'Garmin sent something the sync didn’t expect. Your data from the last good sync is still here.',
};
const agoText = (ms, now) => { const m = Math.max(0, Math.round((now - ms) / 60000)); if (m < 2) return 'just now'; if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); if (h < 24) return `${h} h ago`; return `${Math.round(h / 24)} d ago`; };

/** Plain-words status for Settings. level: waiting | ok | stale | error | off. */
export function describeAuto(rec = {}, now = Date.now(), enabled = FEATURES.garminAuto) {
  if (!enabled) return { level: 'off', lines: [] };
  if (!rec.checkedAt) return { level: 'waiting', headline: 'Not checked yet', lines: ['Opens after your next sync.'], conflicts: 0 };
  const lines = []; let level = 'ok', headline;
  const t = rec.syncedAt ? Date.parse(rec.syncedAt) : NaN;
  if (rec.none || (rec.bad && !rec.syncedAt)) { level = 'waiting'; headline = rec.bad ? 'Unreadable data from the Garmin job' : 'Waiting for the first sync'; lines.push(rec.bad ? 'The Garmin job wrote a file this version of Forge can’t read. Update Forge, then run the job again.' : 'The Garmin job runs every morning and evening. Nothing has arrived yet. If you just set it up, run “Garmin sync” once from the Actions tab on GitHub.'); }
  else {
    if (rec.status === 'error') { level = 'error'; headline = 'Last Garmin sync failed'; lines.push((rec.error && ERR[rec.error.code]) || 'The Garmin job reported a problem. Open the “Garmin sync” run on GitHub to see which step failed.'); }
    else if (Number.isFinite(t) && now - t > STALE_MS) { level = 'stale'; headline = 'Garmin hasn’t synced in a while'; lines.push('The last good sync was ' + agoText(t, now) + '. Check the “Garmin sync” runs on GitHub; Actions switches itself off after 60 quiet days.'); }
    else headline = 'Syncing automatically';
    if (Number.isFinite(t)) lines.push('Last good sync: ' + agoText(t, now) + '.');
    if (rec.status === 'error' && rec.error && rec.error.at) lines.push('Last try: ' + agoText(Date.parse(rec.error.at), now) + '. Older data is untouched.');
    if (rec.lastMergeAt) { const m = rec.lastMerge || {}; const bits = [m.activities && `${m.activities} workout${m.activities > 1 ? 's' : ''}`, m.steps && `${m.steps} day${m.steps > 1 ? 's' : ''} of steps`, m.sleep && `${m.sleep} night${m.sleep > 1 ? 's' : ''} of sleep`, m.weights && `${m.weights} weigh-in${m.weights > 1 ? 's' : ''}`].filter(Boolean); lines.push(`Last added to Forge ${agoText(rec.lastMergeAt, now)}${bits.length ? ': ' + bits.join(', ') : ''}.`); }
  }
  if (rec.fetchFailed) lines.push('Couldn’t reach GitHub on the last check (offline?).');
  return { level, headline, lines, conflicts: rec.conflicts || 0 };
}
export const autoStatus = (now = Date.now()) => describeAuto(readRec(), now);
/** Parsed Garmin data that still disagrees with typed values (for the existing review sheet), or null. */
export const pendingReview = () => { const r = readRec(); return r.conflicts && r.payload ? r.payload : null; };
