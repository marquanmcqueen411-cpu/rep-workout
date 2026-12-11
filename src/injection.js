// Personal-only weekly injection tracker. The tester build replaces this file with a stub.
import { state, save, ymd, parseYmd, addDays, uid, DEMO } from './store.js';

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WD_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

let helpers = {
  render: () => {},
  toast: () => {},
  esc: s => String(s ?? ''),
  shortDate: dt => dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
  fmtTime: ts => ts ? new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '—',
  nowFor: k => (k === ymd() ? new Date() : parseYmd(k)).toISOString(),
  ui: { dailyDate: ymd() },
  $: sel => (typeof document !== 'undefined' ? document.querySelector(sel) : null),
  WD, WD_LONG,
};

export function initInjection(h) { helpers = { ...helpers, ...h }; }

export function injDueDay(dt) {
  const wd = state.settings.injectionDay, win = Math.max(1, state.settings.injectionWindowDays || 2);
  return (dt.getDay() - wd + 7) % 7 < win;
}
export const injectionOn = dateKey => (state.injections || []).find(i => i.date === dateKey) || null;

/** Checklist line for a date: shown on due-window days (or the day it was logged). */
export function injLine(dateKey) {
  if (DEMO) return null; // v2.10.1: no medication content in the investor demo
  const dt = parseYmd(dateKey); const due = injDueDay(dt); const logged = injectionOn(dateKey);
  if (!due && !logged) return null;
  const done = !!logged || (due && injectionStatus(dt).status === 'done');
  return { due, done, logged, counts: due };
}

export function injectionStatus(today = new Date()) {
  const wd = state.settings.injectionDay, win = Math.max(1, state.settings.injectionWindowDays || 2);
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const lastDue = addDays(t0, -((t0.getDay() - wd + 7) % 7));
  const nextDue = addDays(lastDue, 7);
  const sorted = [...(state.injections || [])].sort((a, b) => b.ts.localeCompare(a.ts));
  const last = sorted[0] || null;
  const earliestOk = ymd(addDays(lastDue, -2));
  const done = sorted.some(i => i.date >= earliestOk && i.date <= ymd(t0));
  const daysSinceDue = Math.round((t0 - lastDue) / 86400000);
  let status;
  if (!(state.injections || []).length) status = 'unknown';
  else if (done) status = 'done';
  else if (daysSinceDue < win) status = 'due';
  else status = 'overdue';
  return { status, lastDue, nextDue: done ? nextDue : lastDue, last, daysSinceDue, windowEnd: addDays(lastDue, win - 1) };
}

// v2.9.0: Today shows a slim row only inside the due window (or when overdue). Full card lives on Daily.
export function injectionTodayCard(today = new Date()) {
  if (DEMO) return ''; // v2.10.1: no medication content in the investor demo
  const st = injectionStatus(today); const s = state.settings;
  const win = Math.max(1, s.injectionWindowDays || 2);
  const inWindow = st.daysSinceDue < win;
  if (st.status === 'done' || (st.status === 'unknown' && !inWindow)) return '';
  const { shortDate, WD: W, WD_LONG: WL } = helpers;
  const overdue = st.status === 'overdue';
  const sub = overdue ? `Was due ${shortDate(st.lastDue)}. Missed it? Follow your prescriber's missed-dose instructions.`
    : `Window ${WL[s.injectionDay]}–${WL[(s.injectionDay + win - 1) % 7]}`;
  return `<section class="card slim inj duerow ${st.status}"><span class="ico" aria-hidden="true">💉</span><div class="grow"><b>Tirzepatide · ${overdue ? 'Overdue' : 'Due now'}</b><small>${sub}</small></div>
    <button class="btn primary sm" data-act="logInj">Log</button>${st.daysSinceDue > 0 ? `<button class="btn sm" data-act="logInj" data-back="1">Took it ${W[st.lastDue.getDay()]} ${st.lastDue.getDate()}</button>` : ''}</section>`;
}
export function injectionDailyCard() { return injectionCard(false); }

function injectionCard(onToday) { // onToday kept for older callers; Today now uses the slim row
  if (DEMO) return ''; // v2.10.1: no medication content in the investor demo
  const { esc, shortDate, WD: W, WD_LONG: WL } = helpers;
  const st = injectionStatus(); const s = state.settings;
  const dayName = WL[s.injectionDay]; const winEnd = WL[(s.injectionDay + (s.injectionWindowDays || 2) - 1) % 7];
  const head = { done: ['ok', '✓ Done this week'], due: ['warn', 'Due now'], overdue: ['danger', 'Overdue'], unknown: ['', 'Not logged yet'] }[st.status];
  let msg;
  if (st.status === 'done') msg = `Logged ${shortDate(new Date(st.last.ts))}${st.last.site ? ' · ' + esc(st.last.site) : ''}. Next due <b>${shortDate(st.nextDue)}</b>.`;
  else if (st.status === 'due') msg = `Weekly tirzepatide due <b>${shortDate(st.lastDue)}</b> (window ${dayName}–${winEnd}).`;
  else if (st.status === 'overdue') msg = `Was due <b>${shortDate(st.lastDue)}</b> (${dayName}–${winEnd} window). If you missed it, follow your prescriber's missed-dose instructions.`;
  else msg = `Injection day is ${dayName} (due ${dayName}–${winEnd}). Log this week's shot to start tracking.`;
  const sites = ['Abdomen L', 'Abdomen R', 'Thigh L', 'Thigh R', 'Arm L', 'Arm R'];
  const hist = [...(state.injections || [])].sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 4);
  return `<section class="card inj ${st.status}"><div class="row between"><div><div class="eyebrow accent">💉 Tirzepatide</div><h2>${head[1]}</h2></div><span class="chip ${head[0]}">${dayName}</span></div>
    <p class="muted">${msg}</p>
    ${st.status !== 'done' ? `${onToday ? '' : `<select id="injSite" class="inp" aria-label="Injection site"><option value="">Site (optional)</option>${sites.map(x => `<option>${x}</option>`).join('')}</select>`}
      <div class="quick"><button class="btn primary" data-act="logInj">Log injection now</button>${st.daysSinceDue > 0 ? `<button class="btn" data-act="logInj" data-back="1">Took it ${W[st.lastDue.getDay()]} ${st.lastDue.getDate()}</button>` : ''}</div>` : ''}
    ${!onToday && hist.length ? `<ul class="mini">${hist.map(i => `<li><span>${shortDate(new Date(i.ts))}</span><b>${esc([i.dose, i.site].filter(Boolean).join(' · ') || 'logged')}</b><button class="link" data-act="delInj" data-id="${i.id}">✕</button></li>`).join('')}</ul>` : ''}
    ${st.last && st.last.site && !onToday ? `<p class="muted sm">Last site: ${esc(st.last.site)} — rotate sites.</p>` : ''}</section>`;
}

export function injectionSuppBlock(k, d) {
  if (DEMO) return ''; // v2.10.1: no medication content in the investor demo
  const inj = injLine(k);
  if (!inj) return '';
  const { esc, fmtTime, WD_LONG: WL } = helpers;
  const s = state.settings;
  return `<div class="sgroup"><div class="lbl">Weekly injection</div><button class="supp inj-line ${inj.done ? 'on' : ''}" data-act="suppInj">
      <span class="tick">${inj.done ? '✓' : ''}</span><span class="grow"><b>💉 Tirzepatide</b><small>${inj.done ? (inj.logged ? 'logged' : 'done this week') : `due ${WL[s.injectionDay]}–${WL[(s.injectionDay + (s.injectionWindowDays || 2) - 1) % 7]}`}${s.injectionDose ? ' · ' + esc(s.injectionDose) : ''}</small></span>
      <small class="stime">${inj.logged ? fmtTime(inj.logged.ts) : inj.done ? 'done' : 'tap when taken'}</small></button></div>`;
}

export function injectionSettings() {
  if (DEMO) return ''; // v2.10.1: no medication content in the investor demo
  const { esc } = helpers;
  const s = state.settings;
  const days = helpers.WD_LONG;
  return `<section class="card"><h3>Tirzepatide injection</h3><p class="muted sm">Weekly reminder on Today/Daily. Due on the injection day, still "due" the next day, then overdue.</p>
    <div class="frow"><label>Injection day</label><select class="inp" data-change="injDay" aria-label="Injection day">${days.map((n, i) => `<option value="${i}" ${i === s.injectionDay ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="frow"><label>Due window (days)</label><input class="inp num" type="number" min="1" max="4" data-change="injWin" aria-label="Due window days" value="${s.injectionWindowDays}"></div>
    <div class="frow"><label>Dose label (optional)</label><input class="inp num wide2" data-change="injDose" aria-label="Dose label" value="${esc(s.injectionDose || '')}" placeholder="e.g. 5 mg"></div></section>`;
}

export function injectionCheckinLines(st, from, to) {
  if (DEMO) return [];
  const inj = injectionStatus(parseYmd(to));
  const injLogged = (st.injections || []).filter(i => i.date >= from && i.date <= to);
  return [`  Tirzepatide: ${injLogged.length ? `logged ${injLogged.map(i => i.date).join(', ')}` : inj.status}`];
}

export const injectionActs = {
  suppInj: () => {
    const { toast, render, nowFor, ui } = helpers;
    const k = ui.dailyDate; const inj = injLine(k);
    if (inj && inj.logged) { if (confirm('Remove the tirzepatide injection logged for this day?')) { state.injections = state.injections.filter(i => i !== inj.logged); save(); render(); } return; }
    if (inj && inj.done) return toast('Already logged this week');
    const ts = nowFor(k); state.injections.push({ id: uid(), ts, date: k, dose: state.settings.injectionDose || '', site: '' });
    save(); render(); toast('Injection logged');
  },
  logInj: el => {
    const { toast, render, $ } = helpers;
    const st = injectionStatus(); const back = el.dataset.back === '1';
    const dt = back ? new Date(st.lastDue.getFullYear(), st.lastDue.getMonth(), st.lastDue.getDate(), 9) : new Date();
    state.injections.push({ id: uid(), ts: dt.toISOString(), date: ymd(dt), dose: state.settings.injectionDose || '', site: $?.('#injSite')?.value || '' });
    save(); render(); toast('Injection logged');
  },
  delInj: el => {
    const { render } = helpers;
    if (confirm('Delete this injection log?')) { state.injections = state.injections.filter(i => i.id !== el.dataset.id); save(); render(); }
  },
};

export const injectionChanges = {
  injDay: el => { state.settings.injectionDay = +el.value; save(); helpers.toast('Injection day saved'); },
  injWin: el => { state.settings.injectionWindowDays = Math.max(1, Math.min(4, +el.value || 2)); save(); },
  injDose: el => { state.settings.injectionDose = el.value; save(); },
};

/** Latest change date from injection records (dose differs from the one before, or a restart after 14+ days). */
export function rxChangeDate(records = [], fallback = null) {
  const xs = [...records].filter(x => x && x.date).sort((a, b) => a.date.localeCompare(b.date));
  let found = null;
  for (let i = 1; i < xs.length; i++) {
    const a = xs[i - 1], b = xs[i];
    if ((a.dose && b.dose && a.dose !== b.dose) || Math.round((new Date(b.date) - new Date(a.date)) / 86400000) >= 14) found = b.date;
  }
  return [found, fallback].filter(Boolean).sort().pop() || null;
}

