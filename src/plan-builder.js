// v2.5.0 plan builder UI: a short step-by-step setup → preview → "Use this plan".
// Shared by both editions. The plan itself comes from src/plan-generator.js (pure, tested).
// Switching plans never deletes logs: store.adoptPlan keeps the old plan to switch back to.
import { state, save, ymd, adoptPlan, restorePrevPlan } from './store.js';
import { exercise } from './exercises.js';
import { isGeneratedPlan } from './program.js';
import { GOALS, EXPERIENCE, DAY_OPTIONS, MINUTE_OPTIONS, EQUIP_ITEMS, EQUIP_PRESETS, LIMITS, generatePlan, estimateMinutes, normalizeInput } from './plan-generator.js';
import * as EDITION from './edition.js';
const DEFAULT_NAME = EDITION.DEFAULT_NAME || (EDITION.IS_TESTER ? '' : (EDITION.COPY && EDITION.COPY.userName) || '');

const STEPS = ['goal', 'experience', 'days', 'minutes', 'equipment', 'limits', 'about', 'preview'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const B = { step: 0, mode: 'first', input: {}, onDone: null, items: new Set(), customOpen: false };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rerenderApp = () => { if (typeof window !== 'undefined' && window.__rep && window.__rep.render) window.__rep.render(); };
function toast(msg) {
  const el = typeof document !== 'undefined' && document.getElementById('toast');
  if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

/** "compounds RIR 2, isolation RIR 1–2" for the active plan (Coach Brooke's text on her plan). */
export function planRirText() {
  return isGeneratedPlan() && state.program.rirText ? state.program.rirText : 'compounds RIR 2, isolation RIR 1–2';
}
export function planRirShort() {
  if (!isGeneratedPlan()) return 'RIR 2 · iso 1–2';
  const t = state.program.rirText || '';
  const m = t.match(/compounds RIR ([\d–]+), isolation RIR ([\d–]+)/);
  return m ? `RIR ${m[1]} · iso ${m[2]}` : `RIR ${state.program.rir || 2}`;
}

/** Open the builder. mode 'first' (first run) or 'switch' (from Settings). */
export function openPlanBuilder({ mode = 'first', onDone = null } = {}) {
  if (typeof document === 'undefined') return;
  const prev = state.settings.planInput || {};
  B.mode = mode; B.onDone = onDone; B.step = 0; B.customOpen = false;
  B.input = { goal: prev.goal, experience: prev.experience, days: prev.days, minutes: prev.minutes, equipment: prev.equipment, limitations: (prev.limitations || []).slice(),
    limitsSet: !!state.settings.planInput, name: (state.settings.displayName || DEFAULT_NAME || '').trim(), units: state.settings.units === 'kg' ? 'kg' : 'lb', bodyweight: '' };
  B.items = new Set(prev.equipment === 'custom' ? prev.items || [] : []);
  draw();
}
export function closePlanBuilder() {
  const root = document.getElementById('planBuilder');
  if (root) { root.classList.remove('show'); root.hidden = true; root.innerHTML = ''; }
  document.body.classList.remove('onboarding');
}
export const planBuilderOpen = () => typeof document !== 'undefined' && !!document.querySelector('#planBuilder.show');

function opt(act, val, label, sub, on) {
  return `<button type="button" class="pb-opt${on ? ' on' : ''}" data-act="${act}" data-v="${esc(val)}" aria-pressed="${on ? 'true' : 'false'}"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
}
const SUB = {
  fat: 'Cut body fat while keeping strength', muscle: 'More size, steady progress', strength: 'Heavier main lifts, lower reps', general: 'Feel fit, balanced training',
  new: 'Simple lifts, more reps in the tank', novice: 'Some experience', experienced: 'Comfortable with the main lifts',
  gym: 'Barbells, dumbbells, cables, machines', dumbbells: 'Dumbbells and your bodyweight', bands: 'Bands and your bodyweight', custom: 'Check what you have',
};

function stepHtml() {
  const s = STEPS[B.step]; const I = B.input;
  if (s === 'goal') return `<h1>What's your goal?</h1><div class="pb-opts">${GOALS.map(g => opt('pbPick', g.id, g.label, SUB[g.id], I.goal === g.id)).join('')}</div>`;
  if (s === 'experience') return `<h1>How long have you been lifting?</h1><div class="pb-opts">${EXPERIENCE.map(g => opt('pbPick', g.id, g.label, SUB[g.id], I.experience === g.id)).join('')}</div>`;
  if (s === 'days') return `<h1>Days per week?</h1><p class="muted">Rest days are spread out for you.</p><div class="pb-grid">${DAY_OPTIONS.map(d => opt('pbPick', d, `${d}`, 'days', I.days === d)).join('')}</div>`;
  if (s === 'minutes') return `<h1>How long per session?</h1><p class="muted">Includes warm-up and rest.</p><div class="pb-grid">${MINUTE_OPTIONS.map(m => opt('pbPick', m, `${m}`, 'min', I.minutes === m)).join('')}</div>`;
  if (s === 'equipment') {
    const custom = B.customOpen || I.equipment === 'custom';
    return `<h1>What equipment do you have?</h1><div class="pb-opts">${EQUIP_PRESETS.map(p => opt('pbPick', p.id, p.label, SUB[p.id], I.equipment === p.id)).join('')}</div>
      ${custom ? `<div class="pb-checks" id="pbItems">${EQUIP_ITEMS.map(i => `<label class="pb-check"><input type="checkbox" data-pb-item="${i.id}" ${B.items.has(i.id) ? 'checked' : ''}><span>${esc(i.label)}</span></label>`).join('')}
        <p class="muted sm">Bodyweight moves are always included.</p></div>` : ''}`;
  }
  if (s === 'limits') {
    const L = I.limitations || [];
    return `<h1>Anything to go easy on?</h1><p class="muted">Lifts that load these areas are left out. Pick any that apply.</p>
      <div class="pb-opts">${LIMITS.map(l => opt('pbLimit', l.id, l.label, '', L.includes(l.id))).join('')}${opt('pbLimit', 'none', 'None', '', !L.length && I.limitsSet)}</div>`;
  }
  if (s === 'about') {
    return `<h1>About you <span class="muted">(optional)</span></h1>
      <div class="frow"><label for="pbName">Name</label><input id="pbName" class="inp wide" type="text" maxlength="40" value="${esc(I.name)}" placeholder="Your name" autocomplete="name"></div>
      <div class="frow"><label for="pbBw">Bodyweight</label><input id="pbBw" class="inp num" type="number" inputmode="decimal" min="60" max="700" step="any" value="${esc(I.bodyweight)}" placeholder="—">
        <div class="pb-units" role="group" aria-label="Units">${['lb', 'kg'].map(u => `<button type="button" class="pb-unit${I.units === u ? ' on' : ''}" data-act="pbUnits" data-v="${u}" aria-pressed="${I.units === u}">${u}</button>`).join('')}</div></div>
      <p class="muted sm">Bodyweight starts your weigh-in chart. Lifts are logged in lb.</p>`;
  }
  return previewHtml();
}

export function currentInput() {
  const I = B.input;
  return normalizeInput({ ...I, items: [...B.items] });
}

function previewHtml() {
  const plan = generatePlan(currentInput());
  B.plan = plan;
  const week = plan.schedule.map((d, i) => {
    const w = d.type === 'lift' ? plan.workouts.find(x => x.id === d.workout) : null;
    return `<div class="pb-wd${w ? ' lift' : ''}"><span>${WD[i]}</span><b>${w ? esc(w.short) : d.type === 'steps' ? '👟' : '–'}</b></div>`;
  }).join('');
  const cards = plan.workouts.map(w => `<section class="pb-w"><div class="row between"><h3>${esc(w.name)}</h3><span class="muted sm">~${estimateMinutes(w, plan.details)} min</span></div>
      <ol class="pb-ex">${w.exercises.map(x => `<li><span>${esc(exercise(x.ex).name)}</span><b>${x.sets} × ${x.reps[0] === x.reps[1] ? x.reps[0] : `${x.reps[0]}–${x.reps[1]}`}${x.note ? ` <small>${esc(x.note)}</small>` : ''}</b></li>`).join('')}</ol></section>`).join('');
  return `<div class="eyebrow accent">Your plan</div><h1 id="pbPlanName">${esc(plan.name)}</h1>
    <p class="muted sm">${esc(plan.rirText)} · adapts each session from your logged reps and effort · deload every 6th week or sooner if needed.</p>
    <div class="pb-week">${week}</div>${cards}`;
}

function draw() {
  let root = document.getElementById('planBuilder');
  if (!root) { root = document.createElement('div'); root.id = 'planBuilder'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Build your plan'); document.body.appendChild(root); }
  const s = STEPS[B.step]; const last = s === 'preview';
  const needsNext = ['equipment', 'limits', 'about'].includes(s);
  const canNext = s === 'equipment' ? !!B.input.equipment : s === 'limits' ? !!B.input.limitsSet : true;
  const dots = STEPS.map((x, i) => `<i class="${i < B.step ? 'done' : i === B.step ? 'cur' : ''}"></i>`).join('');
  root.innerHTML = `<div class="pb-card" data-step="${s}">
    <div class="row between pb-top">${B.step > 0 ? '<button type="button" class="icon" data-act="pbBack" aria-label="Back">‹</button>' : '<span class="pb-sp"></span>'}
      <div class="pb-dots" aria-label="Step ${B.step + 1} of ${STEPS.length}">${dots}</div>
      ${B.mode === 'switch' ? '<button type="button" class="icon" data-act="pbClose" aria-label="Close">✕</button>' : '<span class="pb-sp"></span>'}</div>
    ${B.step === 0 ? `<div class="eyebrow accent">${B.mode === 'switch' ? 'New plan' : 'Welcome to Forge'}</div>` : ''}
    <div class="pb-body">${stepHtml()}</div>
    <div class="pb-actions">
      ${last ? '<button type="button" class="btn primary xl wide" data-act="pbAccept" id="pbAccept">Use this plan</button><button type="button" class="btn ghost wide" data-act="pbRestart">Change answers</button>' : ''}
      ${needsNext ? `<button type="button" class="btn primary xl wide" data-act="pbNext" id="pbNext" ${canNext ? '' : 'disabled'}>${s === 'about' ? 'See my plan' : 'Next'}</button>` : ''}
      ${B.mode === 'first' && B.step === 0 ? `<button type="button" class="btn ghost wide" data-act="pbSkip" id="pbSkip">${state.settings.testerOnboarded || (state.sessions || []).length ? 'Skip — keep my current plan' : 'Skip — use the default 4-day plan'}</button>` : ''}
    </div></div>`;
  root.hidden = false; root.classList.add('show');
  document.body.classList.add('onboarding');
  root.scrollTop = 0;
  root.querySelectorAll('[data-pb-item]').forEach(el => el.addEventListener('change', () => { el.checked ? B.items.add(el.dataset.pbItem) : B.items.delete(el.dataset.pbItem); }));
  const nm = root.querySelector('#pbName'); if (nm) nm.addEventListener('input', () => { B.input.name = nm.value; });
  const bw = root.querySelector('#pbBw'); if (bw) bw.addEventListener('input', () => { B.input.bodyweight = bw.value; });
}

function next() { B.step = Math.min(STEPS.length - 1, B.step + 1); draw(); }

function accept() {
  const inp = currentInput();
  const plan = B.plan || generatePlan(inp);
  adoptPlan(plan);
  const name = (B.input.name || '').trim();
  if (name) state.settings.displayName = name;
  state.settings.units = inp.units;
  if (inp.bodyweight) {
    const lb = inp.units === 'kg' ? Math.round(inp.bodyweight * 2.20462 * 10) / 10 : inp.bodyweight;
    if (lb >= 60 && lb <= 700) {
      const today = ymd();
      state.bodyweight = (state.bodyweight || []).filter(b => !(b.date === today && b.source === 'plan-builder'));
      if (!state.bodyweight.some(b => b.date === today)) state.bodyweight.push({ date: today, lb, source: 'plan-builder' });
      state.bodyweight.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    }
  }
  state.settings.planBuilt = true;
  save();
  closePlanBuilder();
  rerenderApp();
  toast('Plan ready');
  const done = B.onDone; B.onDone = null;
  if (done) done(plan);
}

export const planBuilderActs = {
  pbPick: el => {
    const s = STEPS[B.step]; const v = el.dataset.v;
    if (s === 'days' || s === 'minutes') B.input[s] = +v; else if (s === 'equipment') B.input.equipment = v; else B.input[s] = v;
    if (s === 'equipment' && v === 'custom') { B.customOpen = true; draw(); return; }
    if (s === 'equipment') B.customOpen = false;
    next();
  },
  pbLimit: el => {
    const v = el.dataset.v; const L = new Set(B.input.limitations || []);
    if (v === 'none') L.clear(); else L.has(v) ? L.delete(v) : L.add(v);
    B.input.limitations = [...L]; B.input.limitsSet = true; draw();
  },
  pbUnits: el => { B.input.units = el.dataset.v === 'kg' ? 'kg' : 'lb'; draw(); },
  pbNext: () => next(),
  pbBack: () => { B.step = Math.max(0, B.step - 1); draw(); },
  pbRestart: () => { B.step = 0; draw(); },
  pbClose: () => closePlanBuilder(),
  pbAccept: () => accept(),
  pbSkip: () => {
    state.settings.planBuilt = true; save(); closePlanBuilder(); rerenderApp();
    const done = B.onDone; B.onDone = null; if (done) done(null);
  },
  pbOpen: () => {
    const onDefault = !isGeneratedPlan();
    const msg = `Build a new plan? It replaces ${onDefault ? `${state.program.name}` : 'your current plan'} as your active plan. Your workouts, PRs, food and weigh-ins are kept, and you can switch back any time in Settings.`;
    if (!confirm(msg)) return;
    openPlanBuilder({ mode: 'switch' });
  },
  pbRestore: () => {
    const name = state.prevProgram && state.prevProgram.name ? state.prevProgram.name : 'the default plan';
    if (!confirm(`Switch back to ${name}? Your logs are kept, and this plan is saved so you can switch again.`)) return;
    restorePrevPlan(); rerenderApp(); toast('Plan switched');
  },
};

/** Settings card: build a new plan / switch back. */
export function planSettingsCard() {
  const gen = isGeneratedPlan();
  const prev = state.prevProgram && Array.isArray(state.prevProgram.workouts) ? state.prevProgram : null;
  const I = gen ? state.program.input || {} : null;
  const summary = gen ? [GOALS.find(g => g.id === I.goal)?.label, `${I.days} days`, `${I.minutes} min`, EQUIP_PRESETS.find(p => p.id === I.equipment)?.label, (I.limitations || []).length ? `easy on ${I.limitations.map(l => LIMITS.find(x => x.id === l)?.label.toLowerCase()).join(', ')}` : ''].filter(Boolean).join(' · ') : '';
  return `<section class="card" id="planCard"><h3>Plan builder</h3>
    <p class="muted sm">Active: <b>${esc(state.program.name)}</b>${summary ? `<br>${esc(summary)}` : ''}</p>
    <p class="muted sm">A new plan is built from your goal, days, time, equipment and anything to go easy on. Switching plans never deletes your logs.</p>
    <button class="btn primary wide" data-act="pbOpen" id="pbOpenBtn">Build a new plan</button>
    ${prev ? `<button class="btn ghost wide" data-act="pbRestore" id="pbRestoreBtn">Switch back to ${esc(prev.name)}</button>` : ''}
  </section>`;
}
