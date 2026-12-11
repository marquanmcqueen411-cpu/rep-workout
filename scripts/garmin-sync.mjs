// Daily Garmin → Forge sync, run by .github/workflows/garmin-sync.yml (GitHub Actions) — no dependencies, Node 20+.
//
//   Garmin Personal API (personal.connectapi.garmin.com)  →  transform  →  garmin.json inside the "Rep sync" secret gist
//
// Safety rules (the repo is PUBLIC, so Action logs are public):
//   • nothing from Garmin (numbers, names, dates) and neither secret is ever printed — only a short status word;
//   • only the file garmin.json is written; rep-sync.json is never read for content or modified;
//   • on failure the previous data in garmin.json is kept and an error code is added, so the app can say what is wrong.
//
// Env:  GARMIN_PERSONAL_API_KEY (required)   FORGE_GIST_TOKEN (required: classic token with only the "gist" scope, or a fine-grained
//       token with Gists read/write).  FORGE_GIST_ID (required for fine-grained tokens, which cannot list gists;
//       optional for classic tokens).  GARMIN_PERSONAL_API_BASE_URL (tests)
import { makeActivity, kindOf, localStamp, sleepStageFields } from '../src/garmin.js';

export const AUTO_FILE = 'garmin.json';
export const SYNC_FILE = 'rep-sync.json';
export const SYNC_DESC = 'Rep sync';
export const DAYS = 7;
const KG_TO_LB = 2.2046226218;
const BASE = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';

export class SyncFail extends Error { constructor(code, status) { super(code); this.code = code; this.status = status || null; } }

const pad = n => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' in America/Los_Angeles for an instant, minus n days. */
export function pacificDay(now = new Date(), minusDays = 0) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
  const [y, m, d] = f.format(now).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - minusDays));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const dateOnly = s => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const arr = v => (Array.isArray(v) ? v : []);

/** Key/type outline of a Garmin payload for --dry-run. Never includes values. */
export function describeShape(v, depth = 0) {
  if (v == null) return String(v);
  if (Array.isArray(v)) {
    const sample = v.find(x => x && typeof x === 'object');
    return `array(len=${v.length})` + (sample && depth < 6 ? ` of ${describeShape(sample, depth + 1)}` : v.length && depth < 6 && v[0] != null ? ` of ${typeof v[0]}` : '');
  }
  if (typeof v === 'object') {
    const keys = Object.keys(v);
    if (depth >= 6) return `{${keys.length} keys}`;
    return `{${keys.map(k => `${k}:${describeShape(v[k], depth + 1)}`).join(', ')}}`;
  }
  return typeof v;
}


/** Garmin responses → the shapes the app's file import already merges. Pure; unit tested with mocked responses. */
export function transform({ summaries, sleeps, weights, activities }, { from, to }) {
  const days = {};
  const put = (date, o) => { if (date && date >= from && date <= to) days[date] = { ...(days[date] || {}), ...o }; };
  for (const x of arr(summaries && summaries.data)) {
    const date = dateOnly(x && x.calendarDate); if (!date) continue;
    const steps = x.movement && x.movement.steps && x.movement.steps.value;
    const rhr = x.heartRate && x.heartRate.restingValue;
    const o = {};
    if (isNum(steps) && steps >= 0) o.steps = Math.round(steps);
    if (isNum(rhr) && rhr > 20 && rhr < 200) o.rhr = Math.round(rhr);
    if (Object.keys(o).length) put(date, o);
  }
  for (const x of arr(sleeps)) {
    const date = dateOnly(x && x.calendarDate); if (!date) continue;
    const stages = (+x.deepSleepSeconds || 0) + (+x.lightSleepSeconds || 0) + (+x.remSleepSeconds || 0);
    const secs = stages || (isNum(x.sleepTimeSeconds) ? x.sleepTimeSeconds : 0);
    if (secs < 30 * 60) continue; // no stages / unconfirmed night
    const o = { sleepH: Math.round((secs / 3600) * 10) / 10, ...sleepStageFields(x) };
    const sc = x.sleepScores && (x.sleepScores.overallScore ?? (x.sleepScores.overall && x.sleepScores.overall.value));
    if (isNum(sc)) o.sleepScore = Math.round(sc);
    const cur = days[date]; if (!cur || cur.sleepH == null || o.sleepH > cur.sleepH) put(date, o);
  }
  const wrows = [];
  for (const d of arr(weights && weights.dailyWeightSummaries)) {
    const all = arr(d.allWeightMetrics).length ? arr(d.allWeightMetrics) : arr(d.latestWeight);
    const rows = all.map(m => ({ m, date: dateOnly(m.calendarDate) || dateOnly(d.summaryDate), t: isNum(m.timestampGMT) ? m.timestampGMT : Infinity })).filter(r => r.date && isNum(r.m.weight) && r.m.weight > 0);
    if (!rows.length) continue;
    rows.sort((a, b) => a.t - b.t); const { m, date } = rows[0]; // earliest reading of the day, like the file import
    if (date < from || date > to) continue;
    const kg = m.weight > 400 ? m.weight / 1000 : m.weight; // docs say kilograms; tolerate grams
    const lb = Math.round(kg * KG_TO_LB * 10) / 10; if (lb < 50 || lb > 800) continue;
    const w = { date, lb, from: 'api' }; if (isNum(m.bodyFat) && m.bodyFat > 2 && m.bodyFat < 75) w.bf = Math.round(m.bodyFat * 10) / 10;
    wrows.push(w);
  }
  const acts = [];
  for (const x of arr(activities)) {
    const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(x && x.startTimeLocal || ''); if (!m) continue;
    const typeKey = x.activityType && x.activityType.typeKey;
    const a = makeActivity({ start: `${m[1]}T${m[2]}`, kind: kindOf(typeKey), label: String(typeKey || '').replace(/_/g, ' '), title: x.activityName, mins: isNum(x.duration) ? x.duration / 60 : null, kcal: x.calories, avgHr: x.averageHR, maxHr: x.maxHR, mi: isNum(x.distance) ? x.distance / 1609.344 : null, from: 'api' });
    if (a && a.date >= from && a.date <= to) acts.push(a);
  }
  return { days, weights: wrows, activities: acts };
}

// ---- Garmin
function httpFail(status) {
  if (status === 401 || status === 403) return new SyncFail('key_rejected', status);
  if (status === 429) return new SyncFail('rate', status);
  return new SyncFail('garmin_unavailable', status);
}
export async function garminData(key, { from, to }, fetchImpl = fetch, base = BASE) {
  let tokenRes;
  try { tokenRes = await fetchImpl(base + TOKEN_PATH, { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${key}` } }); }
  catch { throw new SyncFail('garmin_unavailable'); }
  if (!tokenRes.ok) throw httpFail(tokenRes.status);
  const bearer = (await tokenRes.text()).trim();
  if (!bearer || bearer.length < 20) throw new SyncFail('bad_data');
  if (process.env.GITHUB_ACTIONS) console.log(`::add-mask::${bearer}`); // belt and braces: GitHub then hides it if it ever reached a log
  const get = async (path, params) => {
    const q = params ? '?' + new URLSearchParams(params).toString() : '';
    let r; try { r = await fetchImpl(base + path + q, { headers: { Accept: 'application/json', Authorization: `Bearer ${bearer}` } }); } catch { throw new SyncFail('garmin_unavailable'); }
    if (r.status === 204) return null;
    if (!r.ok) throw httpFail(r.status);
    try { return await r.json(); } catch { throw new SyncFail('bad_data'); }
  };
  const [summaries, sleeps, weights, activities] = await Promise.all([
    get('/usersummary-service/v2/dailysummaries', { startDate: from, endDate: to }),
    get('/sleep-service/sleep/dailySleepSummariesByDate', { startDate: from, endDate: to }),
    get(`/weight-service/weight/range/${from}/${to}`, { includeAll: 'true' }),
    get('/activitylist-service/activities/search/activities', { start: '0', limit: '50', startDate: from, endDate: to }),
  ]);
  return { summaries, sleeps, weights, activities };
}

// ---- gist
export function github(token, fetchImpl = fetch) {
  const api = 'https://api.github.com';
  const req = async (method, path, body) => {
    let r; try { r = await fetchImpl(api + path, { method, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); }
    catch { throw new SyncFail('gist_unavailable'); }
    if (r.status === 401) throw new SyncFail('gist_token', 401);
    if (r.status === 403 || r.status === 404) throw new SyncFail(path.startsWith('/gists/') ? 'gist_missing' : 'gist_token', r.status);
    if (!r.ok) throw new SyncFail('gist_unavailable', r.status);
    return r.json();
  };
  return {
    /** Every "Rep sync" gist (newest first), or just FORGE_GIST_ID. */
    async targets(onlyId) {
      if (onlyId) return [onlyId];
      const hits = [];
      for (let page = 1; page <= 10; page++) {
        const list = await req('GET', `/gists?per_page=100&page=${page}`);
        for (const g of list) if (g && g.files && g.files[SYNC_FILE] && String(g.description || '').trim().toLowerCase() === SYNC_DESC.toLowerCase()) hits.push(g);
        if (list.length < 100) break;
      }
      hits.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
      return hits.slice(0, 3).map(g => g.id);
    },
    async readAuto(id) {
      const g = await req('GET', `/gists/${id}`); const f = g.files && g.files[AUTO_FILE];
      if (!f) return null;
      let text = f.content; if (f.truncated || typeof text !== 'string') { try { text = await (await fetchImpl(f.raw_url)).text(); } catch { return null; } }
      try { return JSON.parse(text); } catch { return null; }
    },
    // PATCH with only garmin.json: GitHub leaves every other file in the gist (rep-sync.json) untouched.
    async writeAuto(id, doc) { await req('PATCH', `/gists/${id}`, { files: { [AUTO_FILE]: { content: JSON.stringify(doc) } } }); },
  };
}

/** One run. Returns { ok, code?, wrote }. Never throws for expected failures; never logs data.
 *  dryRun: exchange the Garmin key, fetch and transform, print counts only, and never write to the gist. */
export async function run(env, { fetchImpl = fetch, now = new Date(), log = console.log, dryRun = false } = {}) {
  const key = (env.GARMIN_PERSONAL_API_KEY || '').trim(), gtoken = (env.FORGE_GIST_TOKEN || '').trim();
  if (!key) { log('Garmin sync: GARMIN_PERSONAL_API_KEY is not set'); return { ok: false, code: 'no_key', wrote: false }; }
  if (!gtoken) { log('Garmin sync: FORGE_GIST_TOKEN is not set'); return { ok: false, code: 'no_gist_token', wrote: false }; }
  const range = { from: pacificDay(now, DAYS - 1), to: pacificDay(now, 0) };
  const gh = github(gtoken, fetchImpl);
  let ids = [];
  try { ids = await gh.targets((env.FORGE_GIST_ID || '').trim() || null); }
  catch (e) {
    if (!dryRun) { log(`Garmin sync: could not list gists (${e.code})`); return { ok: false, code: e.code, wrote: false }; }
    log(`Garmin sync: could not list gists (${e.code})`);
  }
  if (!ids.length && !dryRun) { log('Garmin sync: no "Rep sync" gist found for this token (set FORGE_GIST_ID if the token cannot list gists)'); return { ok: false, code: 'gist_missing', wrote: false }; }
  let doc, failure = null, counts = { days: 0, activities: 0, weights: 0 };
  try {
    const raw = await garminData(key, range, fetchImpl, env.GARMIN_PERSONAL_API_BASE_URL || BASE);
    const t = transform(raw, range);
    counts = { days: Object.keys(t.days).length, activities: t.activities.length, weights: t.weights.length };
    doc = { v: 1, status: 'ok', syncedAt: now.toISOString(), range, ...t };
    if (dryRun) {
      log('Garmin sync dry-run ok');
      log(`days: ${counts.days}`);
      log(`activities: ${counts.activities}`);
      log(`weigh-ins: ${counts.weights}`);
      log(`gist_targets: ${ids.length}`);
      log(`shape summaries: ${describeShape(raw.summaries)}`);
      log(`shape sleeps: ${describeShape(raw.sleeps)}`);
      log(`shape weights: ${describeShape(raw.weights)}`);
      log(`shape activities: ${describeShape(raw.activities)}`);
      return { ok: true, wrote: false, counts };
    }
  } catch (e) { failure = e instanceof SyncFail ? e : new SyncFail('bad_data'); }
  if (dryRun) { log(`Garmin sync dry-run failed: ${failure.code}`); return { ok: false, code: failure.code, wrote: false, counts }; }
  let wrote = 0;
  for (const id of ids) {
    try {
      if (failure) { // keep whatever data is already there; only record what went wrong
        const prev = await gh.readAuto(id);
        await gh.writeAuto(id, { v: 1, ...(prev && typeof prev === 'object' ? prev : {}), status: 'error', error: { code: failure.code, at: now.toISOString() } });
      } else await gh.writeAuto(id, doc);
      wrote++;
    } catch (e) { log(`Garmin sync: could not write to a gist (${e.code})`); if (!failure) failure = e; }
  }
  if (failure) { log(`Garmin sync failed: ${failure.code}`); return { ok: false, code: failure.code, wrote: wrote > 0 }; }
  log('Garmin sync ok'); // deliberately no counts, dates or values: the repo is public
  return { ok: true, wrote: true };
}

if (process.argv[1] && process.argv[1].endsWith('garmin-sync.mjs')) {
  const r = await run(process.env, { dryRun: process.argv.includes('--dry-run') });
  process.exitCode = r.ok ? 0 : 1; // a red run makes GitHub email Marquan
}
