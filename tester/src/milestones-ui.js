// v2.8.0 — milestone celebrations: the full-screen win card, the Trophies list (Progress) and the Settings card.
// The rules (what counts as a win, what was already shown) are in milestones.js; this file only draws and wires them.
import { state, save, ymd, DEMO, onSyncApply } from './store.js';
import { COPY } from './edition.js';
import * as ED from './edition.js';
import { computeWins, planCelebration, markSeen, seenSet, nextUp, previewSets, idsOf, INIT_ID, baselineOldWins } from './milestones.js';
import { STORAGE_KEY } from './edition.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KIND_COLOR = { weightLoss: '#ff6a2b', weightUnder: '#ff6a2b', weightGoal: '#ffd60a', streak: '#ff4d1a', workouts: '#3aa0ff', pr: '#ffd60a', protein: '#30d158', steps: '#30d158', welcome: '#ff6a2b' };
const MAX_ALSO = 4;
let H = { render: () => {}, toast: () => {}, kick: () => {}, syncConnected: () => false, shortDate: d => d };
let shown = null;        // { wins, ids, preview } while the card is up
let previewN = 0;
let rolloutHold = false; // wait for the first sync before the one-time baseline, so a new phone files the synced history quietly
let holdTimer = null;

export const nameFor = () => String((state.settings && state.settings.displayName) || ED.DEFAULT_NAME || COPY.userName || '').trim();
const opts = () => ({ name: nameFor(), today: ymd() });
// v2.13.1 — one-time baseline per device. 'wait' = history may still arrive from sync; 'done' = finished.
// Kept in its own localStorage key (per edition), so sync and backups never carry it to another phone.
const BASE_KEY = STORAGE_KEY + '.msBaseline2131';
const baseState = () => { try { return localStorage.getItem(BASE_KEY) || ''; } catch { return 'done'; } };
const setBaseState = v => { try { localStorage.setItem(BASE_KEY, v); } catch { /* ok */ } };
let syncApplied = false; // the gist sync applied its data at least once since this page loaded
function runBaseline() {
  const before = JSON.stringify(state.milestonesSeen || []);
  baselineOldWins(state, opts());
  setBaseState('done');
  if (JSON.stringify(state.milestonesSeen || []) !== before) { save(); H.kick(); }
}
/** The synced history just landed on this phone (first sync after connecting): file its old wins away quietly, once. */
export function syncedHistoryArrived() {
  syncApplied = true;
  if (baseState() === 'done') return;
  rolloutHold = false; clearTimeout(holdTimer);
  runBaseline();
}

export const enabled = () => !state.settings || state.settings.celebrations !== false;
/** Tests drive the app with a headless browser; don't let a pop-up cover their taps unless a test turns it on. */
const automated = () => { try { return !!navigator.webdriver && localStorage.getItem('forge.celebrate') !== 'on'; } catch { return false; } };

function blocked() {
  if (state.active) return true;                                  // never mid-workout
  if (document.querySelector('#sheet.open')) return true;         // a sheet is open
  const vis = id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none'; };
  if (vis('onboard') || vis('planBuilder')) return true;          // first-run setup
  const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  return false;
}

// ----------------------------------------------------------------- the card
function confetti() {
  const cols = ['#ff4d1a', '#ffd60a', '#30d158', '#3aa0ff', '#fff'];
  return Array.from({ length: 34 }, (_, k) => `<i class="cel-cf" style="left:${(k * 29 + 7) % 100}%;animation-delay:${(k % 9) * 0.07}s;animation-duration:${2.2 + (k % 5) * 0.35}s;background:${cols[k % 5]}"></i>`).join('');
}
function cardHtml(wins, { preview = false, welcome = false } = {}) {
  const [hero, ...rest] = wins; const col = KIND_COLOR[hero.kind] || '#ff6a2b';
  const also = rest.slice(0, MAX_ALSO), more = rest.length - also.length;
  const kicker = rest.length ? `${wins.length} new wins` : hero.kicker;
  return `<div class="cel-glow" aria-hidden="true"></div><div class="cel-confetti" aria-hidden="true">${confetti()}</div>
    <div class="cel-inner">
      ${preview ? '<span class="cel-chip">Preview · sample win</span>' : ''}
      <div class="cel-kicker" style="color:${col}">${esc(kicker)}</div>
      <div class="cel-icon" aria-hidden="true">${hero.icon}</div>
      <h2 class="cel-stat" id="celTitle" style="color:${col}">${esc(hero.stat)}</h2>
      <div class="cel-title">${esc(hero.title)}</div>
      ${hero.sub ? `<div class="cel-sub">${esc(hero.sub)}</div>` : ''}
      ${hero.line ? `<p class="cel-line">${esc(hero.line)}</p>` : ''}
      ${rest.length ? `<div class="cel-also"><div class="cel-also-h">Also earned</div>${also.map(w => `<div class="cel-row"><span class="cel-row-i" aria-hidden="true">${w.icon}</span><span class="cel-row-t">${esc(w.title)}</span><span class="cel-row-s">${esc(w.stat)}</span></div>`).join('')}${more > 0 ? `<div class="cel-more">+${more} more in Trophies</div>` : ''}</div>` : ''}
    </div>
    <div class="cel-foot"><button type="button" class="cel-go" id="celGo" data-act="celebrateDone">${welcome ? 'Got it' : 'Let’s go'}</button></div>`;
}

function open(wins, { preview = false, ids = [], welcome = false } = {}) {
  if (shown || !wins.length) return false;
  let el = document.getElementById('celebrate');
  if (!el) { el = document.createElement('div'); el.id = 'celebrate'; document.body.appendChild(el); }
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'celTitle');
  el.className = ''; el.innerHTML = cardHtml(wins, { preview, welcome });
  void el.offsetWidth; el.classList.add('show');
  shown = { wins, ids, preview };
  document.querySelectorAll('main, .tabbar, #timer').forEach(e => { e.inert = true; });
  try { document.getElementById('celGo').focus({ preventScroll: true }); } catch { /* ok */ }
  try { if (navigator.vibrate && state.settings.vibrate && !preview) navigator.vibrate([40, 30, 40, 30, 120]); } catch { /* ok */ }
  return true;
}

export function dismiss() {
  if (!shown) return;
  const { ids, preview } = shown; shown = null;
  const el = document.getElementById('celebrate');
  if (el) { el.classList.remove('show'); el.classList.add('out'); setTimeout(() => { if (!shown && el.parentNode) { el.innerHTML = ''; el.className = ''; } }, 260); }
  document.querySelectorAll('main, .tabbar, #timer').forEach(e => { e.inert = !!document.querySelector('#sheet.open'); });
  if (!preview && ids.length) { markSeen(state, ids); save(); } // already marked when it opened (v2.13.1); kept as a safety net
  H.kick();
  try { document.querySelector('.tabbar button.on')?.focus({ preventScroll: true }); } catch { /* ok */ }
}

/** Show any unseen wins. Safe to call often: it does nothing when it shouldn't. */
export function check({ force = false } = {}) {
  if (DEMO) return false; // v2.10.1: the investor demo never pops up win celebrations on its own (Preview still works)
  if (baseState() === '') {
    if (rolloutHold && !force) return false;          // connected phone: give the first sync a moment to bring the history in
    runBaseline();
    if (!syncApplied) setBaseState('wait');           // sync hasn't landed yet: its first apply files older synced history quietly
  }
  if (shown || !enabled() || (automated() && !force) || blocked()) return false;
  if (document.hidden) return false;
  const plan = planCelebration(state, opts());
  if (plan.rollout) { markSeen(state, [INIT_ID, ...plan.silent]); save(); return false; }
  if (!plan.show.length) return false;
  const opened = open(plan.show, { ids: idsOf(plan.show) });
  // v2.13.1: a win counts as seen the moment it is on screen, so closing the app without tapping never brings it back.
  if (opened) { markSeen(state, idsOf(plan.show)); save(); H.kick(); }
  return opened;
}

/** A backup file was restored: wins earned before today in it are history, so file them away quietly. */
export function historyRestored() {
  if (DEMO) return;
  const before = JSON.stringify(state.milestonesSeen || []);
  baselineOldWins(state, opts());
  if (JSON.stringify(state.milestonesSeen || []) !== before) save();
}

/** Called once at startup: a connected phone waits briefly for its first sync before the one-time baseline. */
export function boot() {
  if (baseState() !== 'done' && H.syncConnected()) { rolloutHold = true; clearTimeout(holdTimer); holdTimer = setTimeout(() => { rolloutHold = false; check(); }, 6000); }
  setTimeout(check, 700);
}
export const releaseHold = () => { if (rolloutHold) { rolloutHold = false; clearTimeout(holdTimer); } };

export function preview() {
  const sets = previewSets(nameFor()); const set = sets[previewN++ % sets.length];
  shown = null; const el = document.getElementById('celebrate'); if (el) { el.innerHTML = ''; el.className = ''; }
  return open(set.map(w => ({ ...w })), { preview: true });
}

// ----------------------------------------------------------------- Progress → Trophies
const fmtDate = d => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');
export const ui = { all: false };
export function trophiesCard() {
  const wins = computeWins(state, opts());
  const prs = wins.filter(w => w.kind === 'pr'), other = wins.filter(w => w.kind !== 'pr');
  const rows = [...other].sort((a, b) => b.date.localeCompare(a.date) || b.rank - a.rank);
  const nx = nextUp(state, opts()).slice(0, 2);
  const list = ui.all ? rows : rows.slice(0, 6);
  const row = w => `<li class="tro-row"><span class="tro-i" aria-hidden="true">${w.icon}</span><div class="grow"><b>${esc(w.title)}</b><small>${esc(w.sub || w.kicker)}</small></div><span class="tro-d">${esc(fmtDate(w.date))}</span></li>`;
  const prRow = prs.length ? `<li class="tro-row"><span class="tro-i" aria-hidden="true">🏆</span><div class="grow"><b>${prs.length} PR session${prs.length === 1 ? '' : 's'}</b><small>Latest: ${esc(prs[prs.length - 1].sub)}</small></div><span class="tro-d">${esc(fmtDate(prs[prs.length - 1].date))}</span></li>` : '';
  return `<section class="card trophies" id="trophies"><div class="row between"><h3>Trophies</h3><span class="chip accent">${wins.length} earned</span></div>
    ${nx.length ? `<div class="tro-next">${nx.map(n => `<span class="chip"><b>Next</b> ${esc(n.label)} · ${esc(n.left)}</span>`).join('')}</div>` : ''}
    ${wins.length ? `<ul class="tro-list">${prRow}${list.map(row).join('')}</ul>${rows.length > 6 ? `<button class="btn ghost wide" data-act="trophiesAll">${ui.all ? 'Show fewer' : `Show all ${rows.length}`}</button>` : ''}`
      : '<p class="muted">No wins yet. Your first one is a workout or a weigh-in away.</p>'}</section>`;
}

// ----------------------------------------------------------------- Settings
export function settingsCard() {
  return `<section class="card"><h3>Celebrations</h3><p class="muted sm">Big wins pop up when you reach a new one: weight milestones, your first full week, streaks, workout counts and new PRs. Each one shows once, and never again just because you opened the app.</p>
    <label class="toggle"><input type="checkbox" data-change="celebrations" ${enabled() ? 'checked' : ''}><span></span>Show celebrations</label>
    <button class="btn wide" data-act="celebratePreview">🎉 Preview a celebration</button></section>`;
}

export const celebrateActs = {
  celebrateDone: () => dismiss(),
  celebratePreview: () => { preview(); },
  trophiesAll: () => { ui.all = !ui.all; H.render(); },
};
export const celebrateChanges = {
  celebrations: el => { state.settings.celebrations = !!el.checked; save(); H.toast(el.checked ? 'Celebrations on' : 'Celebrations off'); if (el.checked) setTimeout(check, 300); },
};

// v2.13.1: sync applies the other phone's data, then awaits the gist write before onApplied fires. A celebration
// timer can run in that gap, so file the synced old wins away the moment the data lands, not after the upload.
onSyncApply(() => syncedHistoryArrived());

export function initCelebrate(helpers) {
  H = { ...H, ...helpers };
  document.addEventListener('keydown', e => { if (shown && e.key === 'Escape') dismiss(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(check, 500); });
}
export const isShowing = () => !!shown;
