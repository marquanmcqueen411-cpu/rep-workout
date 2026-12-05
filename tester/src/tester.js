// Tester edition: first-run setup, sample data, reset, and feedback. No personal data.
import { state, save, ymd, parseYmd, mondayOf, addDays, uid, resetAll, clone } from './store.js';
import { PROGRAM, DEFAULT_SCHEDULE } from './program.js';
import { TOKEN_KEY, META_KEY, SNAP_KEY, COPY, DEFAULT_NAME } from './edition.js';
import { openPlanBuilder } from './plan-builder.js';
import { exercise } from './exercises.js';
import { logKind } from './progression.js';

const LS = typeof localStorage !== 'undefined' ? localStorage : null;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LIFT_ORDER = ['U1', 'L1', 'U2', 'L2'];

export function testerBadge() {
  return `<span class="tester-badge" title="Tester edition">Tester</span>`;
}

export function testerGreeting() {
  const name = (state.settings.displayName || DEFAULT_NAME || '').trim();
  if (!name) return '';
  return `<p class="tester-hello" id="testerHello">Hey ${esc(name)}</p>`;
}

export function testerSettingsCards() {
  return `<section class="card" id="testerTools">
    <div class="row between"><h3>Tester tools</h3>${testerBadge()}</div>
    <p class="muted sm">This is a separate app for trying Forge. It does not use or change the personal app on this phone. Sync between phones is optional and off until you connect it.</p>
    <button class="btn primary wide" data-act="loadSample">Load sample data</button>
    <button class="btn wide" data-act="resetTester">Reset tester data</button>
    <button class="btn wide" data-act="sendFeedback">Send feedback</button>
  </section>`;
}

export function testerBoot() {
  if (typeof document === 'undefined') return;
  // v2.5.0: first run starts with the plan builder, then food targets / sample data.
  if (!state.settings.planBuilt) openPlanBuilder({ mode: 'first', onDone: () => { if (!state.settings.testerOnboarded) showOnboarding(); } });
  else if (!state.settings.testerOnboarded) showOnboarding();
}

export const testerActs = {
  loadSample: () => {
    if (!confirm('Replace the workouts, food, and weigh-ins in this tester app with a few weeks of sample data? Your name and targets are kept.')) return;
    loadSampleData();
    save();
    if (typeof window !== 'undefined' && window.__rep && window.__rep.render) window.__rep.render();
    toast('Sample data loaded');
  },
  resetTester: () => {
    if (!confirm('Erase all tester data on this phone and start over? This does not touch the personal app.')) return;
    if (LS) {
      LS.removeItem(TOKEN_KEY);
      LS.removeItem(META_KEY);
      LS.removeItem(SNAP_KEY);
    }
    resetAll();
    state.settings.testerOnboarded = false;
    save();
    if (typeof window !== 'undefined' && window.__rep && window.__rep.render) window.__rep.render();
    testerBoot();
    toast('Tester data reset');
  },
  sendFeedback: () => { sendFeedback(); },
  onboardSave: () => { saveOnboarding(); },
  onboardSample: () => { saveOnboarding({ thenSample: true }); },
};

export const testerChanges = {};

function toast(msg) {
  const el = typeof document !== 'undefined' && document.getElementById('toast');
  if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function showOnboarding() {
  const s = state.settings;
  const t = s.targets || {};
  const gym = (s.schedule || DEFAULT_SCHEDULE).map((d, i) => d && d.type === 'lift');
  const name = (s.displayName || DEFAULT_NAME || '').trim();
  const built = !!(state.program && state.program.generated);
  const host = document.getElementById('sheet') || document.body;
  let root = document.getElementById('onboard');
  if (!root) {
    root = document.createElement('div');
    root.id = 'onboard';
    host.parentNode ? host.parentNode.appendChild(root) : document.body.appendChild(root);
  }
  root.innerHTML = `<div class="onboard-card">
    <div class="row between"><div class="eyebrow accent">Welcome</div>${testerBadge()}</div>
    <h1>${built ? 'Food targets' : 'Set up Forge'}</h1>
    <p class="muted">${built ? 'Your plan is ready. Last step: daily targets. ' : ''}You can change these later in Settings. Nothing here is sent anywhere.</p>
    ${built ? '' : `<div class="frow"><label for="obName">Name <span class="muted">(optional)</span></label>
      <input id="obName" class="inp wide" type="text" maxlength="40" value="${esc(name)}" placeholder="Your name" autocomplete="name"></div>`}
    <div class="frow"><label for="obGoal">Goal weight (lb)</label>
      <input id="obGoal" class="inp num" type="number" inputmode="decimal" min="80" max="500" value="${s.goalWeight || 170}"></div>
    <div class="frow"><label for="obKcal">Daily calorie target</label>
      <input id="obKcal" class="inp num" type="number" inputmode="numeric" min="800" max="5000" value="${t.kcal || 2000}"></div>
    <div class="frow"><label for="obP">Daily protein target (g)</label>
      <input id="obP" class="inp num" type="number" inputmode="numeric" min="40" max="400" value="${t.protein || 160}"></div>
    ${built ? '' : `<div class="lbl">Gym days</div>
    <div class="onboard-days">${DAYS.map((n, i) => `<label class="day-chip"><input type="checkbox" data-day="${i}" ${gym[i] ? 'checked' : ''}>${n.slice(0, 3)}</label>`).join('')}</div>`}
    <div class="onboard-actions">
      <button class="btn primary xl" data-act="onboardSample">Save and load sample data</button>
      <button class="btn ghost wide" data-act="onboardSave">Save and start empty</button>
    </div>
  </div>`;
  root.hidden = false;
  root.classList.add('show');
  document.body.classList.add('onboarding');
}

function hideOnboarding() {
  const root = document.getElementById('onboard');
  if (root) { root.classList.remove('show'); root.hidden = true; root.innerHTML = ''; }
  document.body.classList.remove('onboarding');
}

function saveOnboarding({ thenSample = false } = {}) {
  const built = !!(state.program && state.program.generated);
  const name = built ? (state.settings.displayName || '') : ($('#obName')?.value || '').trim();
  const goal = clamp(+$('#obGoal')?.value, 80, 500, 170);
  const kcal = clamp(+$('#obKcal')?.value, 800, 5000, 2000);
  const protein = clamp(+$('#obP')?.value, 40, 400, 160);
  const days = [...document.querySelectorAll('#onboard [data-day]')].map(el => el.checked);
  const liftDays = days.map((on, i) => on ? i : -1).filter(i => i >= 0);
  const schedule = (state.settings.schedule || clone(DEFAULT_SCHEDULE)).map((row, i) => {
    if (!days[i]) return (i === 0 || i === 4) ? { type: 'steps' } : { type: 'rest' };
    const n = liftDays.indexOf(i);
    return { type: 'lift', workout: LIFT_ORDER[n % LIFT_ORDER.length] };
  });
  const fat = Math.round((kcal * 0.28) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  state.settings.displayName = name;
  state.settings.goalWeight = goal;
  state.settings.targets = { ...state.settings.targets, kcal, protein, fat, carbs };
  if (!built) { // a built plan already set the schedule
    state.settings.schedule = schedule;
    state.settings.weeklyTarget = Math.max(1, liftDays.length || 4);
  }
  state.settings.testerOnboarded = true;
  if (thenSample) loadSampleData();
  save();
  hideOnboarding();
  if (typeof window !== 'undefined' && window.__rep && window.__rep.render) window.__rep.render();
  toast(thenSample ? 'All set — sample week is ready' : 'All set');
}

export function loadSampleData() {
  const today = new Date();
  const iso = (daysAgo, h = 18, m = 0) => {
    const x = new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m, 0, 0);
    x.setDate(x.getDate() - daysAgo);
    return x;
  };
  const key = d => ymd(d);
  const widName = { U1: 'Upper A', L1: 'Lower A', U2: 'Upper B', L2: 'Lower B' };
  const templates = {
    U1: [['bench_press', [6, 8], 135, 5], ['chest_supported_row', [8, 10], 120, 5], ['seated_db_shoulder_press', [8, 10], 40, 5], ['lat_pulldown', [10, 12], 110, 5]],
    L1: [['box_squat', [6, 8], 185, 10], ['romanian_deadlift', [8, 10], 155, 10], ['leg_press', [10, 12], 270, 20], ['seated_leg_curl', [10, 12], 70, 5]],
    U2: [['incline_db_press', [8, 10], 45, 5], ['assisted_pullup', [6, 10], 0, 0], ['cable_fly', [12, 15], 20, 5], ['cable_lateral_raise', [12, 15], 12.5, 2.5]],
    L2: [['trap_bar_deadlift', [6, 8], 225, 10], ['split_squat', [8, 10], 30, 5], ['lying_leg_curl', [10, 12], 70, 5], ['leg_extension', [12, 15], 80, 5]],
  };
  // ~4 weeks of completed workouts, rotating, with a little progression
  const plan = [];
  let li = 0;
  for (let ago = 26; ago >= 1; ago--) {
    const dt = iso(ago, 18);
    const dow = dt.getDay();
    const sched = state.settings.schedule[dow];
    if (!sched || sched.type !== 'lift') continue;
    const id = sched.workout || LIFT_ORDER[li % 4];
    plan.push({ id, ago, weekBump: Math.floor((26 - ago) / 7) });
    li++;
  }
  const sessions = plan.map((p, idx) => {
    const st = iso(p.ago, 17, 30);
    const en = new Date(st.getTime() + (50 + (idx % 3) * 8) * 60000);
    const tmpl = templates[p.id] || builtTemplate(p.id) || templates.U1;
    const exercises = tmpl.map(([exId, reps, w0, inc]) => ({
      exId,
      sets: repsToSets(reps, w0 + p.weekBump * inc),
    }));
    return {
      id: 'sample-' + p.id + '-' + p.ago,
      workoutId: p.id,
      workoutName: widName[p.id] || (state.program.workouts.find(w => w.id === p.id) || {}).name || p.id,
      start: st.toISOString(),
      end: en.toISOString(),
      startedAt: st.toISOString(),
      endedAt: en.toISOString(),
      date: key(st),
      week: Math.min(6, p.weekBump + 1),
      deload: false,
      badDay: false,
      status: 'done',
      exercises,
    };
  });
  state.sessions = sessions;
  state.active = null;

  const startLb = Math.max(120, (state.settings.goalWeight || 170) + 15);
  const goal = state.settings.goalWeight || 170;
  const bw = [];
  for (let ago = 28; ago >= 0; ago--) {
    const dt = iso(ago, 8);
    if (dt.getDay() !== 1 && ago !== 0) continue; // Mondays + today
    const t = 1 - ago / 28;
    const wobble = ((ago * 7) % 5 - 2) * 0.2;
    const lb = +(startLb + (goal - startLb + 3) * t + wobble).toFixed(1);
    bw.push({ date: key(dt), lb, source: 'sample' });
  }
  state.bodyweight = bw;

  const meals = [
    { meal: 'breakfast', name: 'Greek yogurt and berries', kcal: 280, protein: 24, carbs: 28, fat: 6 },
    { meal: 'lunch', name: 'Chicken, rice and vegetables', kcal: 620, protein: 52, carbs: 60, fat: 16 },
    { meal: 'dinner', name: 'Salmon and potatoes', kcal: 580, protein: 42, carbs: 45, fat: 22 },
    { meal: 'snacks', name: 'Protein shake', kcal: 200, protein: 42, carbs: 6, fat: 2 },
  ];
  const proteinGoal = state.settings.targets.protein || 160;
  const kcalGoal = state.settings.targets.kcal || 2000;
  state.daily = state.daily || {};
  for (let ago = 14; ago >= 0; ago--) {
    const dt = iso(ago, 12);
    const k = key(dt);
    const skip = ago === 11; // one lighter day
    const scale = skip ? 0.75 : 1;
    const foodLog = meals.map((m, i) => ({
      id: 'sf-' + ago + '-' + i,
      ts: iso(ago, 8 + i * 4).toISOString(),
      meal: m.meal,
      name: m.name,
      qty: 1,
      kcal: Math.round(m.kcal * scale),
      protein: Math.round(m.protein * scale),
      carbs: Math.round(m.carbs * scale),
      fat: Math.round(m.fat * scale),
      source: 'sample',
    }));
    const protein = foodLog.reduce((n, e) => n + e.protein, 0);
    const kcal = foodLog.reduce((n, e) => n + e.kcal, 0);
    const d = state.daily[k] || (state.daily[k] = {});
    d.date = k;
    d.foodLog = foodLog;
    d.proteinLog = foodLog.map(e => ({ id: e.id, ts: e.ts, g: e.protein, label: e.name, fromFood: true }));
    d.protein = protein;
    d.kcal = kcal;
    d.waterOz = 70 + (ago % 5) * 8;
    d.sleep = 7 + (ago % 3) * 0.5;
    d.steps = 6500 + (ago % 6) * 400;
    d.dizzy = false;
    d.dizzyNote = '';
    d.cls = false;
    d.supps = {};
    (state.supplements || []).forEach((x, j) => {
      if (ago === 11 && j > 0) return;
      d.supps[x.id] = iso(ago, 8).toISOString();
    });
    void proteinGoal; void kcalGoal;
  }

  if (!state.settings.cycleStart) state.settings.cycleStart = ymd(mondayOf(iso(26)));
  else {
    // keep a cycle start that makes "week 4-ish" look real
    const first = sessions[0] && sessions[0].date;
    if (first) state.settings.cycleStart = first;
  }
  state.settings.testerOnboarded = true;
  state.settings.testerSampleAt = new Date().toISOString();
}

/** Sample lifts for a built plan's workout: first 4 lifts, a believable start weight by equipment. */
function builtTemplate(wid) {
  const w = state.program && state.program.generated && state.program.workouts.find(x => x.id === wid);
  if (!w) return null;
  const START = { barbell: [95, 135, 5, 10], smith: [65, 95, 5, 10], db: [25, 30, 5, 5], machine: [90, 140, 10, 10], cable: [40, 40, 5, 5], bodyweight: [0, 0, 0, 0] };
  return w.exercises.slice(0, 4).map(x => {
    const ex = exercise(x.ex); const k = logKind(ex);
    if (k === 'timed' || k === 'reps' || k === 'assisted') return [x.ex, x.reps, 0, 0];
    const eq = ex.equip || (ex.perHand ? 'db' : 'machine');
    const [up, lo, iu, il] = START[eq] || START.machine;
    const lower = ex.region === 'lower';
    return [x.ex, x.reps, ex.isolation ? Math.round((lower ? lo : up) * 0.4 / 5) * 5 || 10 : lower ? lo : up, lower ? il : iu];
  });
}

function repsToSets(range, weight) {
  const [lo, hi] = range;
  const mid = Math.round((lo + hi) / 2);
  const reps = [hi, mid, lo];
  return reps.map(r => ({ weight, reps: r, done: true }));
}

function sendFeedback() {
  const ver = (typeof document !== 'undefined' && document.getElementById('appVer')?.textContent) || 'Forge tester';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const standalone = typeof window !== 'undefined' && !!(window.navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
  const screen = typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : '';
  const subject = 'Forge Tester feedback';
  const body = `${ver}
Device: ${ua}
Screen: ${screen}
Home Screen app: ${standalone ? 'yes' : 'no'}

Write your feedback below:
`;
  const href = 'mailto:marquanmcqueen411@gmail.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  if (typeof window !== 'undefined') window.location.href = href;
}

function clamp(n, lo, hi, fallback) {
  n = +n;
  if (!Number.isFinite(n)) return fallback;
  return Math.max(lo, Math.min(hi, n));
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function $(sel) { return typeof document !== 'undefined' ? document.querySelector(sel) : null; }
