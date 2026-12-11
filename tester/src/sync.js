// v2.2.0 — free sync between phones through a private (secret) GitHub Gist.
//
// How it works:
//  - The app state is split into small records with stable keys (one per session, weigh-in, food entry,
//    protein entry, daily field, setting, saved food/meal, …). See flatten().
//  - A change tracker diffs records on every save and stamps each changed record with updatedAt; a record
//    that disappears gets a tombstone (deleted-at). So no write site in the app has to remember to stamp.
//  - Sync = pull the gist → merge per record (newest wins, tombstones delete) → apply → push.
//  - The token lives in its own localStorage key (never in state, backups or exports).
import { applySyncedTotals, isBadDrink20261129, FIX_DATE_20261129 } from './foods.js';
import { TOKEN_KEY, META_KEY, SNAP_KEY, GIST_DESC } from './edition.js';

export const SYNC_FILE = 'rep-sync.json';
export const SYNC_DESC = GIST_DESC;
export { TOKEN_KEY, META_KEY, SNAP_KEY };
export const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=Rep%20sync';
const API = 'https://api.github.com';
const TOMB_DAYS = 120;
const MIGRATION_STAMP = 1; // records that existed before sync was installed: oldest possible, so a real edit always wins

// top-level keys that stay on one device (in-progress workout, timers, one-time flags)
const LOCAL_TOP = new Set(['active', 'timer', 'oneTime', 'planMigrations', 'planMigration', 'version', 'createdAt']);
// settings that stay on one device
export const DEVICE_SETTINGS = new Set(['lastBackupAt', 'theme']);
const DAY_LISTS = new Set(['proteinLog', 'foodLog', 'supps']);

const COLLECTIONS = [
  ['s', 'sessions', x => x.id],
  ['bw', 'bodyweight', x => x.date],
  ['act', 'activities', x => x.id],
  ['gd', 'garminDays', x => x.date],
  ['ms', 'milestonesSeen', x => x.id],
  ['dz', 'dizzyEvents', x => x.id || `${x.ts}|${x.sessionId || ''}`],
  ['inj', 'injections', x => x.id || `${x.date}|${x.ts}`],
  ['sup', 'supplements', x => x.id],
  ['qf', 'quickFoods', x => x.id],
  ['fav', 'favorites', x => x.id || x.foodId],
  ['rec', 'recentFoods', x => x.id || x.foodId],
  ['meal', 'savedMeals', x => x.id],
  ['my', 'myFoods', x => x.id || x.barcode],
];
const HANDLED = new Set([...COLLECTIONS.map(c => c[1]), 'daily', 'settings', 'program', 'exNotes']);

export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ':' + str.length.toString(36);
}
const enc = s => String(s).replace(/%/g, '%25').replace(/:/g, '%3A');
const dec = s => String(s).replace(/%3A/g, ':').replace(/%25/g, '%');

/** state → { key: { d: data, i?: order } } */
export function flatten(st) {
  const out = {};
  const put = (k, d, i) => { let key = k, n = 2; while (out[key]) key = `${k}#${n++}`; out[key] = i === undefined ? { d } : { d, i }; };
  for (const [p, name, keyOf] of COLLECTIONS) {
    (Array.isArray(st[name]) ? st[name] : []).forEach((x, i) => {
      if (!x || typeof x !== 'object') return;
      const id = keyOf(x); put(`${p}:${enc(id == null || id === '' ? hash(JSON.stringify(x)) : id)}`, x, i);
    });
  }
  for (const [date, d] of Object.entries(st.daily || {})) {
    if (!d || typeof d !== 'object') continue;
    const D = enc(date);
    for (const [f, v] of Object.entries(d)) if (!DAY_LISTS.has(f) && v !== undefined) put(`d:${D}:${enc(f)}`, v);
    for (const [sid, v] of Object.entries(d.supps || {})) put(`ds:${D}:${enc(sid)}`, v);
    (d.proteinLog || []).forEach((e, i) => e && put(`pl:${D}:${enc(e.id || hash(JSON.stringify(e)))}`, e, i));
    (d.foodLog || []).forEach((e, i) => e && put(`fl:${D}:${enc(e.id || hash(JSON.stringify(e)))}`, e, i));
  }
  for (const [k, v] of Object.entries(st.settings || {})) if (!DEVICE_SETTINGS.has(k) && v !== undefined) put(`set:${enc(k)}`, v);
  for (const [k, v] of Object.entries(st.exNotes || {})) put(`ex:${enc(k)}`, v);
  if (st.program) put('prog', st.program);
  for (const [k, v] of Object.entries(st)) if (!HANDLED.has(k) && !LOCAL_TOP.has(k) && v !== undefined) put(`top:${enc(k)}`, v);
  return out;
}

/** Earliest local date of a session with at least one logged set. */
export function earliestLift(sessions) {
  let min = null;
  for (const s of sessions || []) {
    const n = (s && Array.isArray(s.exercises) ? s.exercises : []).reduce((a, e) => a + (Array.isArray(e && e.sets) ? e.sets.length : 0), 0);
    if (n > 0 && s.date && (!min || s.date < min)) min = s.date;
  }
  return min;
}

/** records (+ local-only parts of `base`) → state. `stamps` lets the cycleStart rule see where the value came from. */
export function unflatten(recs, base = {}, stamps = {}) {
  const st = {};
  for (const k of LOCAL_TOP) if (base[k] !== undefined) st[k] = base[k];
  const lists = {}; const daily = {};
  const sortIns = (arr) => arr.sort((a, b) => (a.i ?? 1e9) - (b.i ?? 1e9) || (a.k < b.k ? -1 : 1)).map(x => x.d);
  st.settings = {}; st.exNotes = {};
  for (const [key, r] of Object.entries(recs)) {
    const parts = key.split(':'); const p = parts[0];
    const dayOf = () => { const date = dec(parts[1]); return (daily[date] ||= { _pl: [], _fl: [], supps: {} }); };
    if (p === 'd') dayOf()[dec(parts[2]).replace(/#\d+$/, '')] = r.d;
    else if (p === 'ds') dayOf().supps[dec(parts[2])] = r.d;
    else if (p === 'pl') dayOf()._pl.push({ ...r, k: key });
    else if (p === 'fl') dayOf()._fl.push({ ...r, k: key });
    else if (p === 'set') st.settings[dec(parts.slice(1).join(':'))] = r.d;
    else if (p === 'ex') st.exNotes[dec(parts.slice(1).join(':'))] = r.d;
    else if (p === 'prog') st.program = r.d;
    else if (p === 'top') st[dec(parts.slice(1).join(':'))] = r.d;
    else { const c = COLLECTIONS.find(x => x[0] === p); if (c) (lists[c[1]] ||= []).push({ ...r, k: key }); }
  }
  for (const [, name] of COLLECTIONS) st[name] = sortIns(lists[name] || []);
  st.bodyweight.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  st.garminDays.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  st.activities.sort((a, b) => String(a.start || '').localeCompare(String(b.start || '')));
  st.sessions.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.start || '').localeCompare(String(b.start || '')));
  st.daily = {};
  for (const [date, d] of Object.entries(daily)) {
    const { _pl, _fl, ...rest } = d;
    const foodLog = sortIns(_fl), ids = new Set(foodLog.map(e => e && e.id));
    // a protein line made from a food entry goes when that food entry is gone (else it would count as extra protein)
    const day = { ...rest, proteinLog: sortIns(_pl).filter(e => !(e && e.fromFood && !ids.has(e.id))), foodLog };
    if (day.proteinLog.length || day.foodLog.length) applySyncedTotals(day); // totals are derived — recompute after a merge
    st.daily[date] = day;
  }
  for (const k of DEVICE_SETTINGS) if (base.settings && base.settings[k] !== undefined) st.settings[k] = base.settings[k];
  // Week 1 = the earliest real logged session across both phones (v2.0.3 rule), unless it was set by hand later on.
  // (A phone with no lifts never wins cycleStart — see toDoc — and a real lift only ever moves week 1 earlier.)
  const first = earliestLift(st.sessions);
  if (first && st.settings.cycleStart && st.settings.cycleStart > first) st.settings.cycleStart = first;
  return st;
}

/** Diff the current state against the last known record hashes; stamp changes and tombstone removals. Returns true when something changed. */
export function track(meta, st, now = Date.now()) {
  const recs = flatten(st);
  const first = !meta.hashes;
  meta.hashes ||= {}; meta.stamps ||= {}; meta.tombs ||= {};
  let changed = false;
  for (const [k, r] of Object.entries(recs)) {
    const h = hash(JSON.stringify(r));
    if (meta.hashes[k] !== h) { meta.hashes[k] = h; meta.stamps[k] = first ? MIGRATION_STAMP : now; delete meta.tombs[k]; changed = true; }
  }
  for (const k of Object.keys(meta.hashes)) if (!recs[k]) { delete meta.hashes[k]; delete meta.stamps[k]; meta.tombs[k] = now; changed = true; }
  if (changed && !first) meta.dirty = true;
  return { changed: changed && !first, recs };
}

/** Local records + meta → a sync document. */
export function toDoc(recs, meta, st = null) {
  const records = {};
  for (const [k, r] of Object.entries(recs)) records[k] = { t: meta.stamps[k] ?? MIGRATION_STAMP, ...r };
  // A phone with no logged lifts only has a placeholder week-1 date: let the phone with real lifts win it.
  if (st && records['set:cycleStart'] && records['set:cycleStart'].t <= MIGRATION_STAMP && !earliestLift(st.sessions)) records['set:cycleStart'].t = 0;
  return { records, tombs: { ...(meta.tombs || {}) } };
}

/** v2.2.3: entries known to be wrong (the bad Nov 29 drink scan). Never kept by a merge, whatever their stamp. */
const FIX_DAY = enc(FIX_DATE_20261129);
export function retired(k, rec) {
  const d = rec && rec.d;
  if (!d || typeof d !== 'object') return false;
  if (k.startsWith(`fl:${FIX_DAY}:`)) return isBadDrink20261129(d);
  if (k.startsWith(`pl:${FIX_DAY}:`)) return !!d.fromFood && /spylt/i.test(String(d.label || '')) && (+d.g || 0) >= 60;
  return false;
}

/** Per-record last-write-wins merge. Ties go to `b` (the copy already in the gist), so the first phone's data is kept. */
export function merge(a, b, now = Date.now()) {
  const out = { records: {}, tombs: {} };
  const A = a || { records: {}, tombs: {} }, B = b || { records: {}, tombs: {} };
  const keys = new Set([...Object.keys(A.records || {}), ...Object.keys(A.tombs || {}), ...Object.keys(B.records || {}), ...Object.keys(B.tombs || {})]);
  const best = (doc, k) => {
    const r = doc.records?.[k], t = doc.tombs?.[k];
    if (r && (t == null || r.t >= t)) return { at: r.t, rec: r };
    if (t != null) return { at: t, tomb: t };
    return null;
  };
  const cutoff = now - TOMB_DAYS * 864e5;
  // only once a phone has written the corrected entries (so the drinks are never just lost)
  const fixed = [A, B].some(d => Object.keys(d.records || {}).some(k => k.startsWith(`fl:${FIX_DAY}:fix20261129-`)));
  for (const k of keys) {
    const x = best(A, k), y = best(B, k);
    const win = !x ? y : !y ? x : (y.at >= x.at ? y : x);
    if (win.rec && fixed && retired(k, win.rec)) out.tombs[k] = Math.max(win.at + 1, now); // v2.2.3: a phone that hasn't updated can't bring them back
    else if (win.rec) out.records[k] = win.rec;
    else if (win.tomb >= cutoff) out.tombs[k] = win.tomb;
  }
  return out;
}
export const recsOf = doc => Object.fromEntries(Object.entries(doc.records).map(([k, { t, ...r }]) => [k, r]));
export const stampsOf = doc => Object.fromEntries(Object.entries(doc.records).map(([k, r]) => [k, r.t]));
export const docHash = doc => hash(JSON.stringify(Object.keys(doc.records).sort().map(k => [k, doc.records[k].t, doc.records[k].i ?? null, hash(JSON.stringify(doc.records[k].d))])) + JSON.stringify(Object.keys(doc.tombs).sort().map(k => [k, doc.tombs[k]])));

export function encodeDoc(doc, device) { return JSON.stringify({ app: 'rep-workout', v: 1, device, savedAt: new Date().toISOString(), records: doc.records, tombs: doc.tombs }); }
export function decodeDoc(text) {
  if (!text || !text.trim()) return { records: {}, tombs: {} };
  const j = JSON.parse(text);
  if (!j || j.app !== 'rep-workout' || typeof j.records !== 'object') throw Object.assign(new Error('The sync file in the gist isn\u2019t a Forge file.'), { code: 'badfile' });
  return { records: j.records || {}, tombs: j.tombs || {} };
}

// ------------------------------------------------------------------ GitHub
export class SyncError extends Error { constructor(code, msg, status) { super(msg); this.code = code; this.status = status; } }
export function syncMessage(err) {
  const c = err && err.code;
  if (c === 'offline') return 'No connection. Changes are saved on this phone and will sync when you\u2019re back online.';
  if (c === 'badtoken') return 'GitHub didn\u2019t accept that token. Tap Create token, make a new one, and paste it again.';
  if (c === 'scope') return 'That token can\u2019t use gists. Make a new token with the \u201cgist\u201d box checked.';
  if (c === 'rate') return 'GitHub says too many requests. Forge will try again in a bit.';
  if (c === 'toobig') return 'Sync data is too big for one gist file. Ask Forge\u2019s builder to trim old data.';
  if (c === 'badfile') return err.message;
  if (c === 'gone') return 'The sync gist was deleted. Tap Connect to make a new one.';
  return `Sync failed${err && err.status ? ` (GitHub error ${err.status})` : ''}. Tap Sync now to try again.`;
}

export function github(token, fetchImpl = (...a) => fetch(...a)) {
  async function req(method, path, body, extra = {}) {
    let res;
    try {
      res = await fetchImpl(API + path, {
        method, cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch { throw new SyncError('offline', 'offline'); }
    if (res.status === 304) return { status: 304, headers: res.headers };
    if (res.status === 401) throw new SyncError('badtoken', 'bad token', 401);
    if (res.status === 403 || res.status === 429) {
      if (res.headers.get('x-ratelimit-remaining') === '0' || res.status === 429) throw new SyncError('rate', 'rate limited', res.status);
      throw new SyncError('scope', 'no gist scope', 403);
    }
    if (res.status === 404) throw new SyncError(path.startsWith('/gists/') ? 'gone' : 'scope', 'not found', 404);
    if (!res.ok) throw new SyncError('http', 'http', res.status);
    return { status: res.status, headers: res.headers, json: await res.json() };
  }
  const fileOf = g => g && g.files && g.files[SYNC_FILE];
  async function contentOf(g) {
    const f = fileOf(g);
    if (!f) return '';
    if (!f.truncated && typeof f.content === 'string') return f.content;
    let r; try { r = await fetchImpl(f.raw_url, { cache: 'no-store' }); } catch { throw new SyncError('offline', 'offline'); }
    if (!r.ok) throw new SyncError('http', 'raw', r.status);
    return r.text();
  }
  return {
    async user() {
      const r = await req('GET', '/user');
      const scopes = r.headers.get('x-oauth-scopes');
      if (scopes != null && scopes !== '' && !scopes.split(',').map(s => s.trim()).includes('gist')) throw new SyncError('scope', 'no gist scope', 403);
      return r.json;
    },
    isRepGist(g) {
      if (!fileOf(g)) return false;
      const d = String(g.description || '').trim().toLowerCase();
      return d === SYNC_DESC.toLowerCase();
    },
    /** Every secret gist on this token that looks like a Rep sync file (paginated). Description match first. */
    async findAll() {
      const hits = [], seen = new Set();
      for (let page = 1; page <= 10; page++) {
        const r = await req('GET', `/gists?per_page=100&page=${page}`);
        const list = r.json || [];
        for (const g of list) {
          if (!g || !g.id || seen.has(g.id)) continue;
          if (this.isRepGist(g) || fileOf(g)) { seen.add(g.id); hits.push(g); }
        }
        if (list.length < 100) break;
      }
      hits.sort((a, b) => {
        const ad = this.isRepGist(a) ? 0 : 1, bd = this.isRepGist(b) ? 0 : 1;
        if (ad !== bd) return ad - bd;
        return String(b.updated_at || '').localeCompare(String(a.updated_at || ''));
      });
      return hits;
    },
    async find() { const all = await this.findAll(); return all[0] || null; },
    async create(content) {
      const r = await req('POST', '/gists', { description: SYNC_DESC, public: false, files: { [SYNC_FILE]: { content } } });
      return { id: r.json.id, etag: r.headers.get('etag'), updatedAt: r.json.updated_at };
    },
    async read(id, etag) {
      const r = await req('GET', `/gists/${id}`, null, etag ? { 'If-None-Match': etag } : {});
      if (r.status === 304) return { unchanged: true, etag };
      return { text: await contentOf(r.json), etag: r.headers.get('etag'), updatedAt: r.json.updated_at };
    },
    async write(id, content) {
      const r = await req('PATCH', `/gists/${id}`, { files: { [SYNC_FILE]: { content } } });
      return { etag: r.headers.get('etag'), updatedAt: r.json.updated_at };
    },
  };
}

/**
 * One sync round: pull → merge → (apply) → push. Pure of the DOM; the app passes in hooks.
 * opts: { api, meta, getState, apply(newState), device, now }
 * Returns { pulled, pushed, applied }.
 */

/** Count of real records in a sync document (for picking which of two gists to keep). */
export function recordCount(doc) { return doc && doc.records ? Object.keys(doc.records).length : 0; }

/**
 * Read every matching gist, last-write-wins merge them (newer file wins ties), and pick a primary id.
 * Existing phones that still point at an extra gist will pick up the same records on the next reconcile.
 */
export async function combineGists(api, gists, { preferId = null, now = Date.now() } = {}) {
  const rows = [];
  for (const g of gists || []) {
    const id = g.id || g;
    const r = await api.read(id, null);
    rows.push({ id, updatedAt: r.updatedAt || g.updated_at || '', doc: decodeDoc(r.text) });
  }
  if (!rows.length) return { doc: { records: {}, tombs: {} }, primaryId: null, ids: [] };
  rows.sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)));
  let acc = { records: {}, tombs: {} };
  for (const row of rows) acc = merge(acc, row.doc, now);
  const byCount = [...rows].sort((a, b) => recordCount(b.doc) - recordCount(a.doc) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const primaryId = (preferId && rows.some(r => r.id === preferId)) ? preferId : byCount[0].id;
  return { doc: acc, primaryId, ids: rows.map(r => r.id), counts: Object.fromEntries(rows.map(r => [r.id, recordCount(r.doc)])) };
}

export async function syncOnce({ api, meta, getState, apply, device = 'phone', maxBytes = 900000, pushOnly = false }) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const remote = await api.read(meta.gistId, null);
    const rdoc = decodeDoc(remote.text);
    const { recs } = track(meta, getState());
    const ldoc = toDoc(recs, meta, getState());
    const merged = merge(ldoc, rdoc);
    if (pushOnly) {
      // v2.2.4: busy (sheet open) — upload the merge so the other phone gets this phone's changes now,
      // but leave this phone's data and stamps alone; the next normal sync merges the same docs again and applies.
      const pending = docHash(merged) !== docHash(ldoc);
      if (docHash(merged) === docHash(rdoc)) { meta.dirty = false; return { pushed: false, applied: false, pending }; }
      const content = encodeDoc(merged, device);
      if (content.length > maxBytes) throw new SyncError('toobig', 'too big');
      const check = await api.read(meta.gistId, remote.etag);
      if (!check.unchanged && attempt === 0 && check.updatedAt !== remote.updatedAt) continue;
      await api.write(meta.gistId, content);
      meta.dirty = false; meta.etag = null;
      return { pushed: true, applied: false, pending };
    }
    let applied = false;
    if (docHash(merged) !== docHash(ldoc)) {
      const next = unflatten(recsOf(merged), getState(), stampsOf(merged));
      apply(next);
      // adopt merged stamps, then re-diff (derived totals / migration tweaks get fresh stamps)
      meta.stamps = stampsOf(merged); meta.tombs = { ...merged.tombs }; meta.hashes = {};
      for (const [k, r] of Object.entries(recsOf(merged))) meta.hashes[k] = hash(JSON.stringify(r));
      track(meta, getState());
      applied = true;
    }
    const finalDoc = toDoc(flatten(getState()), meta, getState());
    if (docHash(finalDoc) === docHash(rdoc)) { meta.dirty = false; meta.etag = remote.etag; meta.lastSync = Date.now(); meta.lastPull = Date.now(); return { pushed: false, applied }; }
    const content = encodeDoc(finalDoc, device);
    if (content.length > maxBytes) throw new SyncError('toobig', 'too big');
    // someone else pushed while we merged? re-pull and merge once more
    const check = await api.read(meta.gistId, remote.etag);
    if (!check.unchanged && attempt === 0 && check.updatedAt !== remote.updatedAt) continue;
    const w = await api.write(meta.gistId, content);
    meta.etag = w.etag; meta.dirty = false; meta.lastSync = Date.now(); meta.lastPush = Date.now();
    return { pushed: true, applied };
  }
  throw new SyncError('http', 'conflict', 409);
}

export function ago(ts, now = Date.now()) {
  if (!ts) return 'never';
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
