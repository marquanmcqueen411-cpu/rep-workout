// Reliable in-app updates. Data lives in localStorage and is never cleared here.
// GitHub Pages caches files for ~10 minutes, and iOS standalone often skips
// the service-worker byte-diff check unless the app is cold-launched — so we
// also poll version.json with cache: 'no-store' and a cache-busting query.

export function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '').split('.').map(n => parseInt(n, 10) || 0);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

export function shouldAutoApply({ active, typing, sheetOpen } = {}) {
  return !active && !typing && !sheetOpen;
}

export async function fetchRemoteVersion() {
  const url = new URL('version.json', location.href);
  url.searchParams.set('t', String(Date.now()));
  const r = await fetch(url.href, { cache: 'no-store' });
  if (!r.ok) throw new Error('Could not reach the update check');
  const j = await r.json();
  return String(j.version || '');
}

let appVersion = '';
let hooks = { save: () => {}, busy: () => ({ active: false, typing: false, sheetOpen: false }), toast: () => {} };
let lastStatus = '';
let autoTimer = null;
let applying = false;
let refreshing = false;
let inited = false;

export function getUpdateStatus() { return lastStatus; }

function setStatus(s) {
  lastStatus = s || '';
  const el = typeof document !== 'undefined' && document.getElementById('updateStatus');
  if (el) el.textContent = lastStatus;
}

export function showUpdateBar(remote) {
  if (typeof document === 'undefined') return;
  let bar = document.getElementById('updateBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'updateBar';
    document.body.appendChild(bar);
  }
  const ver = remote ? ` to v${remote}` : '';
  bar.innerHTML = `<button type="button" data-act="applyUpdate" id="updateBarBtn">Update available${ver} — tap to update</button>`;
  bar.hidden = false;
  bar.removeAttribute('hidden');
  document.documentElement.classList.add('has-update-bar');
}

export function hideUpdateBar() {
  const bar = typeof document !== 'undefined' && document.getElementById('updateBar');
  if (bar) { bar.hidden = true; bar.innerHTML = ''; }
  document.documentElement.classList.remove('has-update-bar');
}

export function stripReloadParam() {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has('_r')) return;
    u.searchParams.delete('_r');
    const q = u.searchParams.toString();
    history.replaceState(null, '', u.pathname + (q ? '?' + q : '') + u.hash);
  } catch { /* ignore */ }
}

function reloadFresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const u = new URL(location.href);
    u.searchParams.set('_r', String(Date.now()));
    location.replace(u.pathname + u.search + u.hash);
  } catch {
    location.reload();
  }
}

async function getReg() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.getRegistration(); } catch { return null; }
}

export async function applyUpdate() {
  if (applying) return;
  applying = true;
  clearTimeout(autoTimer);
  setStatus('Updating…');
  try { hooks.save(); } catch { /* never block the update */ }
  try {
    const reg = await getReg();
    if (reg) {
      try { await reg.update(); } catch { /* HTTP cache may still hold sw.js */ }
      const w = reg.waiting || reg.installing;
      if (w) w.postMessage({ type: 'SKIP_WAITING' });
    }
    // Give skipWaiting + controllerchange a moment to reload us.
    await new Promise(r => setTimeout(r, 1200));
    if (refreshing) return;
    // New SW didn't take over (common when GitHub Pages is still serving the old sw.js).
    // Unregister, drop caches only (never localStorage), then cache-bust reload.
    await hardRefresh();
  } catch {
    if (!refreshing) await hardRefresh();
  } finally {
    applying = false;
  }
}

async function hardRefresh() {
  try {
    const regs = (typeof navigator !== 'undefined' && navigator.serviceWorker)
      ? await navigator.serviceWorker.getRegistrations() : [];
    await Promise.all(regs.map(r => r.unregister()));
  } catch { /* keep going */ }
  try {
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
  } catch { /* keep going */ }
  reloadFresh();
}

export async function repairApp() {
  const ok = typeof confirm === 'function'
    ? confirm('Reload a fresh copy of the app? Your workouts, meals, and settings stay on this phone.')
    : true;
  if (!ok) return;
  setStatus('Repairing…');
  try { hooks.save(); } catch { /* ignore */ }
  await hardRefresh();
}

export async function checkForUpdates({ manual = false } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false && !manual) return { ok: false, current: appVersion, remote: '', newer: false, offline: true };
  // Do not call reg.update() during a check — a new worker's skipWaiting would
  // reload the page even in the middle of a workout. update() runs in applyUpdate.
  const reg = await getReg();
  let remote = '';
  try {
    remote = await fetchRemoteVersion();
  } catch (err) {
    if (manual) {
      const msg = (err && err.message) || 'Could not check for updates. Try again when you have signal.';
      setStatus(msg);
      hooks.toast(msg);
    }
    // Even if version.json failed, a waiting SW should still be applied.
    if (reg && reg.waiting) {
      showUpdateBar('');
      if (!manual && shouldAutoApply(hooks.busy())) scheduleAuto();
    }
    return { ok: false, current: appVersion, remote: '', newer: false };
  }
  const newer = compareVersions(remote, appVersion) > 0 || !!(reg && reg.waiting);
  if (!newer) {
    hideUpdateBar();
    const msg = `You're on the latest, v${appVersion}`;
    setStatus(msg);
    if (manual) hooks.toast(msg);
    return { ok: true, current: appVersion, remote, newer: false };
  }
  showUpdateBar(remote);
  setStatus(`v${remote} is available. You’re on v${appVersion}.`);
  if (manual) {
    await applyUpdate();
  } else if (shouldAutoApply(hooks.busy())) {
    scheduleAuto();
  }
  return { ok: true, current: appVersion, remote, newer: true };
}

function scheduleAuto() {
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    if (shouldAutoApply(hooks.busy())) applyUpdate();
    else showUpdateBar(); // stay visible until it's safe, or they tap
  }, 2000);
}

export function initUpdates({ version, save, busy, toast } = {}) {
  if (inited) return;
  inited = true;
  appVersion = version || '';
  hooks = { save: save || hooks.save, busy: busy || hooks.busy, toast: toast || hooks.toast };
  stripReloadParam();
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || (typeof location !== 'undefined' && location.protocol === 'file:')) return;

  // Ignore the first claim (page already has current files from the network).
  // Flip the flag so a later worker taking over on this same visit still reloads.
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    if (refreshing) return;
    // Never yank the page mid-workout / while typing: the update bar offers the reload instead.
    if (!shouldAutoApply(hooks.busy())) return;
    refreshing = true;
    try { hooks.save(); } catch { /* ignore */ }
    location.reload();
  });
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => { });

  const run = () => { checkForUpdates({ manual: false }); };
  setTimeout(run, 400);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) run(); });
  window.addEventListener('pageshow', ev => { if (ev.persisted || !document.hidden) run(); });
  window.addEventListener('focus', run);
  setInterval(() => { if (typeof document === 'undefined' || !document.hidden) run(); }, 60000);
}
