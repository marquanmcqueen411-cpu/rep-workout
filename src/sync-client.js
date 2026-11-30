// v2.2.0 — the sync controller: token + gist id on this phone, auto sync triggers, status for Settings.
import { state, save, onSave, applySynced } from './store.js';
import { TOKEN_KEY, META_KEY, SNAP_KEY, github, syncOnce, track, toDoc, flatten, encodeDoc, syncMessage, SyncError } from './sync.js';

const LS = typeof localStorage !== 'undefined' ? localStorage : null;
const readJSON = (k, d) => { try { return JSON.parse(LS.getItem(k)) || d; } catch { return d; } };
let meta = LS ? readJSON(META_KEY, {}) : {};
let fetchImpl = (...a) => fetch(...a);
let hooks = { busy: () => false, onStatus: () => {}, onApplied: () => {} };
let syncing = false, again = false, timer = null, trackTimer = null;
const status = { error: null, errorCode: null };

const persist = () => { if (LS) LS.setItem(META_KEY, JSON.stringify(meta)); };
const token = () => (LS && LS.getItem(TOKEN_KEY)) || '';
export const device = () => { const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''; return /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : 'phone'; };
export function isConnected() { return !!(token() && meta.gistId); }
export function syncStatus() { return { connected: isConnected(), syncing, lastSync: meta.lastSync || null, error: status.error, errorCode: status.errorCode, dirty: !!meta.dirty }; }
const emit = () => hooks.onStatus(syncStatus());

function trackNow() {
  clearTimeout(trackTimer); trackTimer = null;
  const { changed } = track(meta, state); persist();
  if (changed && isConnected()) schedule(5000);
}

/** Wire up: called once by the app. */
export function initSync(h = {}, opts = {}) {
  hooks = { ...hooks, ...h };
  if (opts.fetch) fetchImpl = opts.fetch;
  if (!meta.hashes) { track(meta, state); persist(); } // first run: existing records get the "old" stamp, so real edits win
  onSave(() => { clearTimeout(trackTimer); trackTimer = setTimeout(trackNow, 400); });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') schedule(300);
      else if (isConnected()) { trackNow(); if (meta.dirty) syncNow(); } // leaving the app: push now
    });
  }
  if (typeof window !== 'undefined') window.addEventListener('online', () => schedule(500));
  if (isConnected()) schedule(800); // app open
}

export function schedule(ms = 5000) {
  if (!isConnected()) return;
  clearTimeout(timer); timer = setTimeout(() => syncNow(), ms);
}

export async function syncNow({ force = false } = {}) {
  if (!isConnected()) return syncStatus();
  if (syncing) { again = true; return syncStatus(); }
  if (!force && hooks.busy()) { schedule(5000); return syncStatus(); } // mid-workout or a sheet is open: try later
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { setError(new SyncError('offline', 'offline')); return syncStatus(); }
  clearTimeout(trackTimer); trackTimer = null;
  syncing = true; emit();
  try {
    const api = github(token(), fetchImpl);
    const r = await syncOnce({ api, meta, getState: () => state, apply: next => applySynced(next), device: device() });
    persist(); status.error = null; status.errorCode = null;
    if (r.applied) hooks.onApplied(r);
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
  const tok = String(raw || '').trim().replace(/\s+/g, '');
  if (!tok) { setError(Object.assign(new SyncError('badtoken', 'empty'), {})); status.error = 'Paste your token first.'; emit(); return syncStatus(); }
  syncing = true; status.error = null; emit();
  try {
    const api = github(tok, fetchImpl);
    await api.user();
    const found = await api.find();
    trackNow();
    // local safety copy before the first merge on this phone
    if (LS) LS.setItem(SNAP_KEY, JSON.stringify({ at: new Date().toISOString(), device: device(), data: state }));
    let gistId;
    if (found) gistId = found.id;
    else { const c = await api.create(encodeDoc(toDoc(flatten(state), meta, state), device())); gistId = c.id; }
    LS.setItem(TOKEN_KEY, tok);
    meta.gistId = gistId; meta.etag = null; meta.connectedAt = Date.now(); persist();
    syncing = false;
    return await syncNow({ force: true });
  } catch (e) {
    syncing = false; setError(e); return syncStatus();
  } finally { syncing = false; emit(); }
}

export function disconnect() {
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
