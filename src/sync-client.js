// v2.2.0 — the sync controller: token + gist id on this phone, auto sync triggers, status for Settings.
import { state, save, onSave, applySynced, DEMO } from './store.js';
import { pullGarminAuto } from './garmin-auto.js';
import { TOKEN_KEY, META_KEY, SNAP_KEY, github, syncOnce, track, toDoc, flatten, encodeDoc, syncMessage, SyncError, combineGists } from './sync.js';

const LS = typeof localStorage !== 'undefined' ? localStorage : null;
const readJSON = (k, d) => { try { return JSON.parse(LS.getItem(k)) || d; } catch { return d; } };
let meta = LS ? readJSON(META_KEY, {}) : {};
let fetchImpl = (...a) => fetch(...a);
let hooks = { busy: () => false, onStatus: () => {}, onApplied: () => {} };
let syncing = false, again = false, timer = null, trackTimer = null, pollTimer = null;
export const PUSH_DELAY = 2000;   // push this long after a change (was 5 s)
export const POLL_MS = 60000;     // while the app is open on screen, pull the other phone's changes every minute
const status = { error: null, errorCode: null };

const persist = () => { if (LS && !DEMO) LS.setItem(META_KEY, JSON.stringify(meta)); };
const token = () => (DEMO ? '' : (LS && LS.getItem(TOKEN_KEY)) || ''); // demo sandbox never syncs
export const device = () => { const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''; return /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : 'phone'; };
export function isConnected() { return !!(token() && meta.gistId); }
export function syncStatus() { return { connected: isConnected(), syncing, lastSync: meta.lastSync || null, lastPush: meta.lastPush || null, lastPull: meta.lastPull || null, error: status.error, errorCode: status.errorCode, dirty: !!meta.dirty, gistCount: meta.gistCount || (meta.gistId ? 1 : 0), combined: !!meta.combinedAt }; }
const emit = () => hooks.onStatus(syncStatus());

function trackNow() {
  clearTimeout(trackTimer); trackTimer = null;
  const { changed } = track(meta, state); persist();
  if (changed && isConnected()) schedule(PUSH_DELAY);
}

/** Wire up: called once by the app. */
export function initSync(h = {}, opts = {}) {
  hooks = { ...hooks, ...h };
  if (DEMO) return; // v2.10.0: demo sandbox — never track, push or pull (the real sync meta stays untouched)
  if (opts.fetch) fetchImpl = opts.fetch;
  if (!meta.hashes) { track(meta, state); persist(); } // first run: existing records get the "old" stamp, so real edits win
  onSave(() => { clearTimeout(trackTimer); trackTimer = setTimeout(trackNow, 400); });
  const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (visible()) schedule(300);
      else if (isConnected()) { trackNow(); if (meta.dirty) syncNow({ leaving: true }); } // leaving the app: push now
    });
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => schedule(500));
    window.addEventListener('pageshow', () => schedule(300)); // resumed from the back/forward cache (Android/iOS)
    window.addEventListener('focus', () => schedule(300));
  }
  // v2.2.4: pull while the app stays open (before, a phone left open on screen never saw the other phone's changes)
  clearInterval(pollTimer);
  pollTimer = setInterval(() => { if (isConnected() && visible() && !syncing && !timer) schedule(0); }, opts.pollMs || POLL_MS);
  if (isConnected()) schedule(800); // app open
}

export function schedule(ms = 5000) {
  if (!isConnected()) return;
  clearTimeout(timer); timer = setTimeout(() => { timer = null; syncNow(); }, ms);
}

export async function syncNow({ force = false, leaving = false } = {}) {
  if (!isConnected()) return syncStatus();
  if (syncing) { again = true; return syncStatus(); }
  // A sheet is open / he is typing: don't swap the data under it. Still push his changes (push-only merge), apply later.
  // (v2.2.4: an in-progress workout no longer blocks a push — mid-workout logs still go out.)
  const pushOnly = !force && hooks.busy();
  if (pushOnly && !leaving && !meta.dirty) { schedule(PUSH_DELAY); return syncStatus(); }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { setError(new SyncError('offline', 'offline')); return syncStatus(); }
  clearTimeout(trackTimer); trackTimer = null;
  syncing = true; emit();
  try {
    const api = github(token(), fetchImpl);
    const r = await syncOnce({ api, meta, getState: () => state, apply: next => applySynced(next), device: device(), pushOnly });
    persist(); status.error = null; status.errorCode = null;
    if (r.applied) hooks.onApplied(r);
    if (r.pending) schedule(PUSH_DELAY); // remote changes waiting until the sheet closes
    if (!pushOnly) pullGarminAuto({ token: token(), gistId: meta.gistId, state, save, fetchImpl }).then(g => { if (g.changed) hooks.onApplied(g); }, () => {}); // v2.7: garmin.json from the daily Action
  } catch (e) {
    persist(); setError(e);
    if (e.code === 'gone') { meta.gistId = null; persist(); }
  } finally { syncing = false; emit(); }
  if (again) { again = false; schedule(1500); }
  return syncStatus();
}
function setError(e) { status.errorCode = e.code || 'http'; status.error = syncMessage(e); emit(); }

/** First connect on this phone: check the token, find or make the secret gist, back up, then merge (never wipes). */
export async function connect(raw) {
  if (DEMO) { status.error = 'Sync is off in demo mode. Exit the demo first.'; emit(); return syncStatus(); }
  const tok = String(raw || '').trim().replace(/\s+/g, '');
  if (!tok) { setError(Object.assign(new SyncError('badtoken', 'empty'), {})); status.error = 'Paste your token first.'; emit(); return syncStatus(); }
  syncing = true; status.error = null; emit();
  try {
    const api = github(tok, fetchImpl);
    await api.user();
    const all = await api.findAll();
    trackNow();
    // local safety copy before the first merge on this phone
    if (LS) LS.setItem(SNAP_KEY, JSON.stringify({ at: new Date().toISOString(), device: device(), data: state }));
    let gistId;
    if (!all.length) {
      const c = await api.create(encodeDoc(toDoc(flatten(state), meta, state), device()));
      gistId = c.id; meta.gistCount = 1; delete meta.combinedAt;
    } else if (all.length === 1) {
      gistId = all[0].id; meta.gistCount = 1; delete meta.combinedAt;
    } else {
      const comb = await combineGists(api, all, { preferId: meta.gistId });
      gistId = comb.primaryId;
      await api.write(gistId, encodeDoc(comb.doc, device()));
      meta.gistCount = all.length; meta.combinedAt = Date.now(); meta.etag = null;
    }
    LS.setItem(TOKEN_KEY, tok);
    meta.gistId = gistId; meta.etag = null; meta.connectedAt = Date.now(); persist();
    syncing = false;
    return await syncNow({ force: true });
  } catch (e) {
    syncing = false; setError(e); return syncStatus();
  } finally { syncing = false; emit(); }
}

/** Sheet closed / app idle again: catch up now. */
export function kick(ms = 300) { schedule(ms); }

export function disconnect() {
  if (DEMO) return;
  if (LS) LS.removeItem(TOKEN_KEY);
  meta.gistId = null; meta.etag = null; meta.lastSync = null; persist();
  status.error = null; status.errorCode = null; clearTimeout(timer); emit();
}
/** Erase-all: forget sync entirely so an empty phone never pushes deletions to the other phone. */
export function forgetSync() { disconnect(); meta = {}; persist(); }
export function rebaseline() { meta.hashes = null; track(meta, state); persist(); }
export const hasPresyncBackup = () => !!(LS && LS.getItem(SNAP_KEY));
export const presyncBackup = () => readJSON(SNAP_KEY, null);
export const _meta = () => meta; // tests

export function isStandalone() {
  if (typeof window === 'undefined') return false;
  try { if (window.navigator && window.navigator.standalone) return true; } catch { }
  try { if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true; } catch { }
  return false;
}

/** Snapshot for the Settings diagnostics card. Never includes the token or the raw gist body. */
export function syncDiagnostics() {
  const recs = flatten(state);
  const counts = { workouts: 0, inj: 0, foods: 0, weighIns: 0, days: 0 };
  const days = new Set();
  for (const k of Object.keys(recs)) {
    if (k.startsWith('s:')) counts.workouts++;
    else if (k.startsWith('inj:')) counts.inj++;
    else if (k.startsWith('fl:')) counts.foods++;
    else if (k.startsWith('bw:')) counts.weighIns++;
    const m = /^(?:fl|pl|d|ds):([^:]+):/.exec(k); if (m) days.add(m[1]);
  }
  counts.days = days.size;
  return {
    ...syncStatus(),
    tokenPresent: !!token(),
    gistPresent: !!meta.gistId,
    gistCount: meta.gistCount || (meta.gistId ? 1 : 0),
    combined: !!meta.combinedAt,
    lastPush: meta.lastPush || null,
    lastPull: meta.lastPull || null,
    lastError: status.error || null,
    lastErrorCode: status.errorCode || null,
    dirty: !!meta.dirty,
    standalone: isStandalone(),
    counts,
    records: Object.keys(recs).length,
    device: device(),
  };
}

/** Scan for extra "Rep sync" gists and combine them. Safe to run from Settings. */
export async function reconcileGistsNow() {
  if (!token()) throw new SyncError('badtoken', 'no token');
  const api = github(token(), fetchImpl);
  const all = await api.findAll();
  meta.gistCount = all.length;
  if (all.length <= 1) {
    if (all.length === 1 && !meta.gistId) meta.gistId = all[0].id;
    persist(); emit();
    return { found: all.length, combined: false };
  }
  const comb = await combineGists(api, all, { preferId: meta.gistId });
  await api.write(comb.primaryId, encodeDoc(comb.doc, device()));
  meta.gistId = comb.primaryId; meta.etag = null; meta.combinedAt = Date.now(); meta.gistCount = all.length; persist();
  return { found: all.length, combined: true, primary: true };
}

