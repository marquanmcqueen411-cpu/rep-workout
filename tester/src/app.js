import { state, save, ymd, parseYmd, mondayOf, addDays, day, replaceState, resetAll, resetProgram, clone, uid, recalcProtein, maybeStartCycle, materializeActive, loggedSetCount, lastFinalize } from './store.js';
import { EXERCISES, MUSCLES, VIDEOS, exercise, cuesFor, demoUrl, watchUrl, embedUrl } from './exercises.js';
import { demoBanner, seedDemo, enterDemo, exitDemo, isDemo, demoText } from './demo.js';
import { shareSummaryImage } from './share-card.js';
import { PROGRAM, PROGRESSION, BODYWEIGHT, SUPP_TIMINGS, PLAN_RULES, planOf, planRules, isGeneratedPlan, LAYOUT_START } from './program.js';
import { CARDIO, CARDIO_TYPE_LABEL, cardioPlan, cardioDone, cardioRecord, hrNote, cardioStats } from './cardio.js';
import { planBuilderActs, planSettingsCard, planRirText, planRirShort } from './plan-builder.js';
import { WD, WD_LONG, workoutById, doneSessions, programWeek, scheduleFor, nextInRotation, suggest, fmtW,
  historyFor, e1rm, recovery, recColor, streak, trainingDays, round, suppAdherence, suppStreak, injectionStatus, injLine, incFor, priorSets, exStats, deloadPrompt,
  periodized, currentWorkouts, applyPhaseCtx, gateNow, sleepFor, sameAsLastSource, muscleRecoveryDetail, todayStreakPrBanner } from './logic.js';
import { recordPhaseSwap, PHASES, TECH, planWaves, waveRirShort, techWeek, rescanDue, photoDay, MONTHLY_BEST, TOTAL_WEEKS } from './periodization.js';
import { startEarlyDeload } from './deload.js';
import { adaptiveOn, readiness, READINESS_QS, SLEEP_HOURS, layoffReturn, rampBack, rxRamp, dayAdjust, liftGuard, dizzyPromptDue, EFFORT } from './adaptive.js';
import { warmups, equipOf, EQUIP_LABEL, defaultIncrement, detectPRs, e1rm as epley, logKind, setScore, bwOn, targetRir } from './progression.js';
import { bodySvg, FRONT_MUSCLES, BACK_MUSCLES } from './body.js';
import { muscleGains, gainColor, gainPctText, gainStatusLabel, GAIN_PERIODS } from './gains.js';
import { lineChart, barChart } from './charts.js';
import { isSmallIsolation, AEROBIC_RAMP, AEROBIC_HOLD, aerobicTier, waistEntries, parseWaist, waistSummary, NUTRITION_CUES } from './plan-cues.js';
import { parseRenpho, mergeBodyweight, leanMass, nextRescan } from './renpho.js';
import { parseGarminFiles, planImport, applyImport, filterSince } from './garmin.js';
import { autoStatus, pendingReview, pullGarminAuto } from './garmin-auto.js';
import { garminSettingsCard, garminSheetHtml, garminDailyCard } from './garmin-ui.js';
import { forgetSync, syncStatus, syncNow, syncDiagnostics } from './sync-client.js';
import { MEALS, BUILTIN_FOODS, BUILTIN_BY_ID, scaleFood, totals, remaining, syncedTotals, applySyncedTotals, proteinEntriesFromFood, rememberRecent, isFavorite, toggleFavorite, foodKey, mealForTime, savedMealTotals, buildSavedMeal, logSavedMealEntries } from './foods.js';
import { searchFoods, lookupBarcode, findLocalBarcode, checkFood, verifiedFood, unitOf, barcodeVariants } from './food-api.js';
import { startScanner, cameraError, cleanBarcode, validGtin, isIos, decodeBarcodeImage } from './scanner.js';
import { plateBreakdown, formatPlates, wantsPlates, barFor } from './plates.js';
import { bwChartSeries, lossRate, projectGoal, muscleRiskFlag, movingAverage } from './fatloss.js';
import { buildCheckIn } from './checkin.js';
import { shareOrDownloadBackup, formatLastBackup } from './backup.js';
import { swapAlternatives, swapSuggestion, swapTarget, programSlotReps } from './swap.js';
import { COPY, EDITION_LABEL, suppAmount, dataStatsLine, FEATURES, IS_TESTER, DEMO_EDITION, TOKEN_KEY, META_KEY } from './edition.js';
import { visibleSupplements, groupSupplements, SUPP_REMINDER, SUPP_TIMINGS_PERSONAL } from './supp-schedule.js';
import { initInjection, injectionTodayCard, injectionDailyCard, injectionSuppBlock, injectionSettings, injectionActs, injectionChanges, rxChangeDate } from './injection.js';
import { testerBadge, testerGreeting, testerSettingsCards, testerBoot, testerActs, testerChanges } from './tester.js';
import { initCelebrate, syncedHistoryArrived, historyRestored, boot as celebrateBoot, check as celebrateCheck, releaseHold as celebrateRelease, preview as celebratePreviewNow, dismiss as celebrateDismiss, isShowing as celebrateShowing, trophiesCard, settingsCard as celebrationsCard, celebrateActs, celebrateChanges } from './milestones-ui.js';
import { computeWins, planCelebration } from './milestones.js';
import { initUpdates, getUpdateStatus, checkForUpdates, applyUpdate, repairApp, showUpdateBar } from './update.js';

import { estimateExpenditure } from './expenditure.js';
import { setsPerMuscle, plannedPerMuscle, volumeRows } from './volume.js';
import { compareSet, summarize, summaryText, fmtSet } from './summary.js';
import { night as sleepNight, nights as sleepNights, sleepSummary, STAGES as SLEEP_STAGES, SLEEP_GOAL, fmtHours, fmtMin } from './sleep.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtNum = n => Number(n || 0).toLocaleString();
const TABS = ['today', 'food', 'daily', 'sleep', 'progress', 'gains', 'recovery', 'library', 'settings']; // Gains, Recovery & Library live under Progress (toggle), not in the tab bar

let tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'today';
let syncRenderPending = false; // v2.2.4: synced data arrived while a sheet was open — redraw when it closes
seedDemo(); // v2.10.0: fills the sandbox only in demo mode, once
let ui = { libMuscle: '', histMetric: 'e1rm', choice: null, badDay: false, dailyDate: ymd(), progEx: null, metric: 'e1rm', gainPeriod: '30d', gainView: 'front', gainMuscle: null, recMuscle: null, savedMealSlot: '', calMonth: new Date(), pre: null, swap: null, setOpen: new Set((() => { try { return JSON.parse(sessionStorage.getItem('forge.setOpen') || '[]'); } catch { return []; } })()) };


// =========================================================== render
function render() {
  const view = $('#view');
  view.dataset.screen = tab;
  const y = window.scrollY;
  applyPhaseCtx(); // v2.11.1: today's wave RIR
  view.innerHTML = demoText(demoBanner() + ({ today: viewToday, food: viewFood, progress: viewProgress, gains: viewGains, recovery: viewRecovery, library: viewLibrary, daily: viewDaily, sleep: viewSleep, settings: viewSettings })[tab]());
  if (tab === 'library') libFilter();
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === (tab === 'gains' || tab === 'recovery' || tab === 'library' ? 'progress' : tab === 'sleep' ? 'daily' : tab)));
  window.scrollTo(0, y);
  renderTimer();
}
let enterT = null;
function go(t) { closeSheet(); tab = t; location.hash = t; window.scrollTo(0, 0); render(); const v = $('#view'); v.classList.add('enter'); clearTimeout(enterT); enterT = setTimeout(() => v.classList.remove('enter'), 400); }

// =========================================================== TODAY
// Inline artwork stays available offline in both editions.
function skyline() {
  return `<svg class="summit" aria-hidden="true" viewBox="0 0 440 202" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <radialGradient id="sky" cx=".79" cy=".48" r=".62"><stop stop-color="#d45525"/><stop offset=".53" stop-color="#522a28"/><stop offset="1" stop-color="#151721"/></radialGradient>
      <linearGradient id="sun" x2="0" y2="1"><stop stop-color="#fff19a"/><stop offset="1" stop-color="#ff5718"/></linearGradient>
      <linearGradient id="shade"><stop stop-color="#10131e"/><stop offset=".52" stop-color="#10131e" stop-opacity=".84"/><stop offset=".83" stop-color="#10131e" stop-opacity="0"/></linearGradient>
    </defs>
    <path fill="url(#sky)" d="M0 0h440v202H0z"/>
    <circle cx="353" cy="91" r="76" stroke="#ffab62" stroke-opacity=".36" fill="none"/>
    <circle cx="353" cy="91" r="63" stroke="#ffb56e" stroke-opacity=".5" fill="none"/>
    <circle cx="353" cy="91" r="52" fill="url(#sun)"/>
    <path stroke="#813327" stroke-opacity=".6" d="M287 94h120m-100 7h117m-136 8h109m-90 8h88"/>
    <path fill="#a34129" d="M155 144l98-79 24 22 9-6 54 48 39-40 17 8 44-46v151H155z"/>
    <path fill="#582534" d="M192 140l77-47 15 14 36-35 17 26 14 8 22 23 30-20 37-34v127H192z"/>
    <path fill="#fa7336" d="M320 72l-15 36 13-13 13 13-5-15 11 5zM440 75l-37 34 18-8-12 19z"/>
    <path fill="#252033" d="M0 165l180-82 60 38 26-8 55 42 34-21 17-2 40-31 28 12v89H0z"/>
    <path fill="#111522" d="M0 148l220-17 112 45 28-10 28-22 52-16v74H0z"/>
    <path fill="url(#shade)" d="M0 0h440v202H0z"/>
  </svg>`;
}

function recoveryLink() {
  const groups = Object.values(recovery());
  const resting = groups.filter(g => g.pct < 1).length;
  const label = !groups.length ? 'No recent lifts' : resting ? `${resting} muscle group${resting === 1 ? '' : 's'} recovering` : 'All tracked groups recovered';
  return `<button class="recovery-link" data-act="go" data-tab="recovery">
    <svg aria-hidden="true" viewBox="0 0 32 32"><path d="M2 16h7l5-11 5 22 4-11h7"/></svg>
    <span><small>Recovery estimate</small><b>${label}</b></span><strong aria-hidden="true">›</strong></button>`;
}

function activityGrid() {
  const days = trainingDays();
  const cells = Array.from({ length: 28 }, (_, i) => ymd(addDays(new Date(), i - 27)));
  const total = cells.filter(date => days.has(date)).length;
  return `<section class="card activity-grid"><div class="row between"><h3>Last 28 days</h3><span class="chip">${total} training days</span></div>
    <div class="calendar">${cells.slice(0, 7).map(date => `<small>${WD_LONG[parseYmd(date).getDay()].slice(0, 3)}</small>`).join('')}
    ${cells.map(date => `<span class="${days.has(date) ? 'trained' : ''}" title="${date}"><span class="cal-label">${date}, ${days.has(date) ? 'trained' : 'no training logged'}</span><span aria-hidden="true">${parseYmd(date).getDate()}</span></span>`).join('')}</div>
    <small class="muted">Orange marks training days. Today is outlined.</small></section>`;
}

function viewToday() {
  if (state.active) return viewWorkout();
  const now = new Date();
  const pw = programWeek(now);
  const sch = scheduleFor(now);
  const d = day();
  const t = state.settings.targets;
  const nextW = nextInRotation(now);
  const doneTodayList = doneSessions().filter(s => s.date === ymd());
  const cardioDay = !!FEATURES.cardio && sch.type === 'cardio'; // v2.13.0: Monday = Zone 2 cardio
  const heading = (doneTodayList.length && !ui.choice) ? 'Today' : cardioDay && !ui.choice ? 'Today: Cardio' : (nextW ? `Today: ${nextW.name}` : 'Today');
  let h = `<header class="hero launch">
    <div class="brandline"><b><i aria-hidden="true"></i>FORGE</b></div>
    <div class="landscape">${skyline()}<div class="eyebrow">${WD_LONG[now.getDay()]}, ${now.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</div>
    ${testerGreeting()}<div class="title-row"><h1 id="todayTitle">${esc(heading)}</h1>${testerBadge()}</div></div><div class="chips">${pw.periodized ? phaseChips(pw) : pw.notStarted && !pw.early ? `<span class="chip accent" id="planStart">${esc(planStartLabel(pw))}</span>` : `<span class="chip ${pw.deload ? 'warn' : ''}">Week ${pw.week} of ${pw.of}${pw.deload ? ' · DELOAD' : ''}</span><span class="chip">Cycle ${pw.cycle}</span>`}${pw.periodized ? '' : `<span class="chip">${pw.deload ? 'RIR 3' : planRirShort()}</span>`}</div></header>`;
  if (pw.deload) h += `<div class="banner deload"><b>${pw.early ? 'Early deload' : 'Deload week'}.</b> 2 sets per lift, same weights, stop 3 reps short (RIR 3). Recover, move well, keep protein high.${pw.early && pw.reason ? `<br><small>Why: ${esc(pw.reason)}</small>` : ''}</div>`;
  h += deloadPromptCard();
  h += streakPrBannerCard();
  const overview = dailyRow(d, t) + recoveryLink();
  let previewShown = false;

  const doneToday = doneTodayList;
  const first = currentWorkouts()[0];
  const preStart = pw.notStarted && !pw.early;
  const wid = ui.choice || (nextW && nextW.id) || (preStart ? first.id : null);
  if (doneToday.length && !ui.choice) {
    h += `<section class="card done-card"><div class="row between"><h2>✓ ${esc(doneToday.map(s => s.workoutName).join(' + '))} done</h2></div>
      <p class="muted">${doneToday.map(s => `${loggedSetCount(s)} sets`).join(', ')} logged. ${COPY.niceWork} Hit protein and steps.</p>
      <div class="quick"><button class="btn" data-act="summary" data-id="${esc(doneToday.at(-1).id)}">View summary</button><button class="btn ghost" data-act="choose">Train another</button></div></section>`;
    if (cardioDay) { h += cardioCard(now, pw, d); h += aerobicRampCard(pw, 'Done'); }
    else if (nextW) { h += workoutPreview(nextW, sch, pw, 'Next up', '', overview); previewShown = true; }
  } else if (cardioDay && !ui.choice) {
    h += cardioCard(now, pw, d);
    h += aerobicRampCard(pw);
  } else if (wid && workoutById(wid) && !ui.choice && !guardToday().ok) {
    const g = guardToday(); const w = workoutById(wid);
    h += `<section class="card guard-card" id="liftGuard"><div class="eyebrow accent">${g.key === 'tuesday' ? 'Rest day' : 'Walk day'}</div><h2>${g.key === 'tuesday' ? 'No lifting on Tuesday' : 'No 3rd lift day in a row'}</h2>
      <p class="muted">${esc(g.text)}</p><p class="muted sm">Next lift: <b>${esc(w.name)}</b>. The rotation picks up from your last finished workout.</p></section>`;
  } else if (wid && workoutById(wid)) {
    const w = workoutById(wid);
    let eyebrow = preStart && !ui.choice ? firstWorkoutEyebrow(pw) : (ui.choice ? 'Selected workout' : 'Next up');
    const schedName = sch.type === 'lift' && sch.workout && sch.workout !== w.id ? (workoutById(sch.workout)?.name || '') : '';
    const who = isGeneratedPlan() ? 'Your plan' : 'Coach’s plan';
    const hint = ui.choice ? '' : sch.type === 'steps' ? `${who}: walk day (${fmtNum(t.stepsMin)}–${fmtNum(t.stepsMax)} steps). Lift if you’re at the gym.`
      : sch.type === 'rest' ? `${who}: rest day. Lift if you’re at the gym, or rest.`
      : sch.type === 'cardio' ? `${who}: cardio day (Zone 2). Lifting today is your call.`
      : schedName ? `Plan lists ${schedName}; next in your rotation is ${w.name}.` : '';
    h += workoutPreview(w, sch, pw, eyebrow, hint, overview);
    previewShown = true;
  } else if (sch.type === 'class') {
    h += classCard(d);
  } else {
    h += `<section class="card"><div class="eyebrow accent">Recover</div><h2>No lift queued</h2><p class="muted">Sleep, protein, water. Muscle grows today.</p>
      <button class="btn primary" data-act="choose">Choose a workout</button></section>`;
  }
  if (!previewShown) h += overview;
  if (sch.type === 'steps') h += aerobicRampCard(pw, 'Walk');
  h += weighInCard();
  h += photoCard();
  h += checkInCard();
  h += injectionTodayCard();
  h += sleepTodayRow();
  h += weekStrip(sch.type !== 'class' ? classLink(d) : '');
  return h;
}

function streakPrBannerCard() {
  const b = todayStreakPrBanner(doneSessions(), streak());
  const prHtml = b.pr
    ? `<span class="sp-pr"><b>🏆 ${esc(b.pr.name)}</b><small>${fmtNum(b.pr.weight)}×${b.pr.reps}${b.pr.e1rm ? ` · ${fmtNum(b.pr.e1rm)} e1RM` : ''}</small></span>`
    : `<span class="sp-pr muted"><b>🏆 Cycle PR ready</b><small>Ready for your first PR of this cycle</small></span>`;
  return `<section class="card slim sp-banner" id="streakPrBanner" aria-label="Weekly streak and latest PR">
    <span class="sp-streak"><b>🔥 ${b.streakWeeks} wk streak</b><small>${b.weekDone}/${b.weekGoal} this week</small></span>
    ${prHtml}
  </section>`;
}

// v2.9.0: one compact row of today's numbers. Tap a ring to open Daily (kcal opens Food).
function dailyRow(d, t) {
  const kcal = syncedTotals(d).kcal;
  const cell = (v, max, lbl, unit, tab, color, cls = '') => `<button class="dr ${cls}" data-act="go" data-tab="${tab}" aria-label="${lbl}: ${fmtNum(v)} of ${fmtNum(max)} ${unit}">${ring(v, max, 'mini', color)}<b>${fmtNum(v)}</b><small>${lbl}</small></button>`;
  const a = suppAdherence(ymd());
  return `<section class="card dayrow" id="dayRow"><div class="row between dr-head"><span class="lbl">Today’s numbers${a ? ` · <span class="dr-supp">supps ${a.n}/${a.total}</span>` : ''}</span>
    <button class="btn sm scan-today" data-act="scanToday" data-meal="${mealNow()}">${SCAN_ICON}<span>Scan food</span></button></div>
    <div class="dr-grid">${cell(d.protein, t.protein, 'Protein', 'g', 'daily', '#ff4d1a')}${cell(kcal, t.kcal, 'kcal', 'kcal', 'food', '#ffb020', 'snap-food')}${cell(d.steps, t.steps, 'Steps', 'steps', 'daily', '#30d158')}${cell(d.waterOz, t.waterOz, 'Water oz', 'oz', 'daily', '#4fa3ff')}</div></section>`;
}
// =========================================================== v2.15.0 PLAN NOTES
// Four small approved notes: small-isolation progression, gradual aerobic ramp, bad-day safety, nutrition cues + weekly waist.
const badDaySafetyNote = () => `<p class="muted sm bad-day-safety" id="badDaySafety"><b>Bad-day mode:</b> for low energy or low time only. Never use it to push through dizziness: <b>dizzy = stop immediately</b>.</p>`;
const smallIsoCue = (ex, sg = null) => isSmallIsolation(ex) ? `<div class="iso-cue" data-iso="1"><b>Small isolation:</b> ${sg && sg.up ? 'go up by the smallest jump available, or add reps first. No need to force +5 lb.' : 'when all sets hit the top of the range, use the smallest jump available (micro-jump) or add reps first. No need to force +5 lb.'}</div>` : '';
/** Plan week for the aerobic ramp: the 12-month plan week on the personal edition; null elsewhere (tester keeps its old week, no ramp). */
function rampWeek(pw = programWeek(new Date())) {
  if (!FEATURES.cardio || !pw || !pw.periodized || !pw.pos) return null;
  return pw.pos.planWeek || 0;
}
function aerobicRampCard(pw, where = '') {
  const wk = rampWeek(pw); if (wk == null) return '';
  const { tier, upcoming } = aerobicTier(wk);
  const rows = AEROBIC_RAMP.map(t => {
    const on = t.id === tier.id;
    const bits = [`Mon ${t.mon}`, `Thu ${t.thu}`, t.extra].filter(Boolean).join(' · ');
    return `<li class="ramp-row ${on ? 'on' : ''}" data-tier="${t.id}"><div class="ramp-wk"><b>${t.label}</b>${on ? `<span class="chip accent sm">${upcoming ? 'starts week 3' : 'now'}</span>` : ''}</div><div class="ramp-txt">${esc(bits)}</div><div class="ramp-tot">${esc(t.total)}</div></li>`;
  }).join('');
  const head = upcoming ? `Plan week ${wk} · ramp starts week 3` : `Plan week ${wk} · ${tier.label}`;
  return `<section class="card aerobic-ramp" id="aerobicRamp${where}"><div class="row between"><h3>Cardio ramp</h3><span class="chip" id="rampWeekChip">${esc(head)}</span></div>
    <p class="muted sm">Gradual build toward ~150 min a week of easy aerobic work. Separate from lifting.</p>
    <ul class="ramp-list">${rows}</ul>
    <p class="muted sm ramp-hold" id="rampHold">${esc(AEROBIC_HOLD)}</p></section>`;
}
function waistBlock() {
  const list = waistEntries(state.daily); const sum = waistSummary(list);
  const chg = v => v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(1)} in`;
  const stats = sum ? `<div class="stats waist-stats"><div><small>Latest</small><b id="waistLatest">${sum.latest.inches.toFixed(1)} in</b></div>
      <div><small>vs previous</small><b id="waistPrev">${chg(sum.vsPrev)}</b></div>
      <div><small>vs baseline</small><b id="waistBase">${chg(sum.vsBase)}</b></div></div>
    <p class="muted sm" id="waistWhen">Last check ${sum.latest.date}${sum.count > 1 ? ` · baseline ${sum.base.inches.toFixed(1)} in on ${sum.base.date}` : ''}</p>`
    : `<p class="muted sm" id="waistEmpty">No waist check yet. Measure once a week, at the navel, relaxed.</p>`;
  return `<div class="waist" id="waistCheck"><div class="row between waist-head"><h4>Weekly waist check</h4><span class="chip sm">inches</span></div>
    ${stats}
    <div class="row bwrow"><input id="waistDate" class="inp" type="date" aria-label="Waist check date" value="${ymd()}"><input id="waistVal" class="inp" aria-label="Waist in inches" type="number" inputmode="decimal" step="0.1" min="10" max="80" placeholder="in"><button class="btn primary" data-act="addWaist">Add</button></div>
    ${list.length ? `<ul class="mini" id="waistList">${list.slice(-6).reverse().map(w => `<li><span>${w.date}</span><b>${w.inches.toFixed(1)} in</b><button class="link" data-act="delWaist" data-d="${w.date}" aria-label="Delete waist check ${w.date}">✕</button></li>`).join('')}</ul>` : ''}</div>`;
}
function nutritionCues() {
  return `<ul class="nutri-cues" id="nutritionCues">
    <li><b>Protein:</b> ${esc(COPY.proteinFloorCue || `${NUTRITION_CUES.proteinFloor} g low-appetite floor`)}. Aim for your protein target on normal days.</li>
    <li><b>Fiber:</b> work toward ${NUTRITION_CUES.fiber}.</li>
    <li><b>Calories:</b> bump to ${NUTRITION_CUES.bump} if you lose more than 2 lb a week for 2 weeks, or if lifts or recovery dip.</li>
    <li><b>Waist:</b> check it once a week next to your 7-day average weight (Progress → Bodyweight).</li></ul>`;
}
// =========================================================== CARDIO (v2.13.0)
// Monday = Zone 2 steady-state cardio. One session a day lives on state.daily[date].cardio (see src/cardio.js).
// Forge has no live heart rate: the 113–132 bpm zone and the 135 cap are cues for the watch, never readings.
function cardioForm() {
  if (!ui.cardio) ui.cardio = { type: 'incline_walk', bad: false, min: '', hr: '', sauna: false };
  return ui.cardio;
}
/** Copy what's typed in the cardio form into ui.cardio (before any redraw). */
function syncCardioInputs() {
  const f = cardioForm(); const m = $('#cardioMin'), h = $('#cardioHrIn'), s = $('#cardioSauna');
  if (m) f.min = m.value; if (h) f.hr = h.value; if (s) f.sauna = s.checked;
}
function cardioCard(now, pw, d) {
  const f = cardioForm(); const c = d.cardio; const logged = c && +c.min > 0;
  const deload = !!pw.deload; const plan = cardioPlan({ deload, bad: f.bad });
  const sleepH = sleepFor(ymd(now)); const lowSleep = sleepH != null && sleepH < 6;
  const rescan = rescanDue(state.bodyweight, now).next === ymd(now) && periodized(now);
  const types = CARDIO.types.map(t => `<button type="button" class="ctype ${!f.bad && f.type === t.id ? 'on' : ''}" data-act="cardioType" data-v="${t.id}" aria-pressed="${!f.bad && f.type === t.id}" ${f.bad ? 'disabled' : ''}><b>${esc(t.label)}</b><small>${esc(t.hint)}</small></button>`).join('');
  const dizzyRow = `<div class="safety" role="status"><span>⚠️ Dizzy? <b>Stop. Sit. Sip fluids.</b></span><button class="btn danger sm" data-act="cardioDizzy">I feel dizzy</button></div>`;
  const head = `<div class="eyebrow accent" id="cardioEyebrow">Cardio day · ${esc(deload ? 'Deload week' : f.bad ? 'Bad day' : 'Zone 2')}</div>`;
  if (logged && cardioDone(c) && !f.edit) {
    return `<section class="card done-card cardio-card" id="cardioCard">${head}<div class="row between"><h2>✓ Cardio done</h2><span class="chip ok">counts toward your streak</span></div>
      <div class="wp-stats"><div><b>${c.min}</b><small>minutes</small></div><div><b>${c.avgHr ? c.avgHr : '—'}</b><small>avg bpm</small></div><div><b>${esc((CARDIO_TYPE_LABEL[c.type] || 'Cardio').replace('Incline treadmill walk', 'Incline').replace('Elliptical', 'Ellip.'))}</b><small>type</small></div></div>
      ${c.avgHr ? `<p class="muted sm" id="cardioHrNote">${esc(hrNote(c.avgHr, { deload: c.deload, bad: c.bad }))}</p>` : ''}
      ${c.sauna ? `<div class="banner warn" id="cardioSaunaTip"><b>Sauna after cardio:</b> drink water with electrolytes before, during and after. Get out if you feel dizzy.</div>` : ''}
      <p class="muted sm">Water, protein and a walk later keep it going. Nice work.</p>
      <div class="quick"><button class="btn ghost" data-act="cardioEdit">Edit</button><button class="btn ghost" data-act="cardioUndo">Undo</button><button class="btn ghost" data-act="choose">Lift too</button></div></section>`;
  }
  const under = logged && !cardioDone(c);
  return `<section class="card cardio-card" id="cardioCard">${head}<div class="row between"><h2>${f.bad ? 'Easy walk' : 'Steady-state cardio'}</h2><span class="chip ${deload || f.bad ? 'warn' : 'accent'}">${esc(plan.effort)}</span></div>
    <div class="wp-stats cardio-stats"><div><b id="cardioMinTarget">${esc(plan.minText.replace(' min', ''))}</b><small>minutes</small></div><div><b id="cardioHrTarget">${esc(plan.hrText.replace(' bpm', ''))}</b><small>bpm</small></div><div><b>${esc(plan.effort)}</b><small>effort</small></div></div>
    ${deload && !f.bad ? `<div class="banner deload" id="cardioDeloadNote"><b>Deload week.</b> ${plan.minText}, easy effort, heart rate under ${CARDIO.deload.hrUnder}.</div>` : ''}
    ${rescan ? `<div class="banner warn" id="cardioRescan"><b>Renpho rescan day.</b> Scan first thing in the morning, fasted, after the bathroom. Then eat a light snack with electrolytes and do your cardio.</div>` : ''}
    ${lowSleep && !f.bad ? `<div class="banner warn" id="cardioLowSleep">You slept ${fmtNum(sleepH)} h. If you feel off today, the 20-minute easy walk is a fine call.</div>` : ''}
    <p class="cardio-cue" id="cardioTalk"><b>Talk test:</b> you can speak in full sentences. If you can’t, slow down.</p>
    <p class="cardio-cue" id="cardioHr"><b>Heart rate:</b> stay at ${esc(plan.hrText)}. ${f.bad || deload ? '' : `Slow down if it goes above ${CARDIO.normal.alertAbove}. `}Forge can’t read your heart rate live, so check your watch.</p>
    ${f.bad ? `<p class="cardio-cue"><b>Today:</b> a 20-minute easy walk. It still counts as a cardio day.</p>` : `<div class="ctypes" role="group" aria-label="Cardio type">${types}</div>`}
    <p class="cardio-cue" id="cardioBefore"><b>Before:</b> a light snack 1–2 h ahead, plus electrolytes. Dizzy = stop.</p>
    ${dizzyRow}
    <div class="cardio-log">
      <label class="clabel" for="cardioMin">Minutes</label><input id="cardioMin" class="inp num xl-in" type="number" inputmode="numeric" min="0" max="300" placeholder="${plan.target}" value="${esc(f.min !== '' ? f.min : under ? c.min : '')}" aria-label="Cardio minutes">
      <label class="clabel" for="cardioHrIn">Average heart rate <small>(optional)</small></label><input id="cardioHrIn" class="inp num xl-in" type="number" inputmode="numeric" min="40" max="220" placeholder="bpm" value="${esc(f.hr)}" aria-label="Average heart rate, optional">
      <label class="toggle"><input type="checkbox" id="cardioSauna" data-change="cardioSauna" ${f.sauna ? 'checked' : ''}><span></span>Sauna after <small>(adds an electrolytes reminder)</small></label>
      ${f.sauna ? `<div class="banner warn" id="cardioSaunaNow"><b>Sauna after cardio:</b> have electrolytes with water before and after.</div>` : ''}
      ${under ? `<p class="muted sm" id="cardioUnder">${c.min} min logged. It counts as a cardio day at ${CARDIO.doneMin} min or more.</p>` : ''}
      <button class="btn primary xl" data-act="cardioLog" id="cardioLogBtn">Log cardio</button>
    </div>
    <label class="toggle"><input type="checkbox" data-change="cardioBad" id="cardioBad" ${f.bad ? 'checked' : ''}><span></span>Bad day <small>(20-minute easy walk)</small></label>
    <button class="btn ghost wide" data-act="choose">Lift instead</button></section>`;
}
function cardioProgressCard() {
  if (!FEATURES.cardio) return '';
  const mon = mondayOf(new Date()); const bars = [];
  for (let i = 7; i >= 0; i--) {
    const m = addDays(mon, -7 * i); const st = cardioStats(state.daily, ymd(m), ymd(addDays(m, 6)));
    bars.push({ label: `${m.getMonth() + 1}/${m.getDate()}`, value: st.minutes, highlight: i === 0 });
  }
  const recent = Object.entries(state.daily).filter(([, v]) => v && v.cardio && +v.cardio.min > 0).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 8);
  if (!recent.length) return `<section class="card" id="cardioProgress"><h3>Cardio</h3><p class="muted sm">Your Monday Zone 2 sessions show up here: minutes a week and each session.</p></section>`;
  const tot = cardioStats(state.daily, '0000-00-00', '9999-12-31');
  return `<section class="card" id="cardioProgress"><div class="row between"><h3>Cardio</h3><span class="chip">${tot.sessions} sessions · ${fmtNum(tot.minutes)} min</span></div>
    ${barChart(bars, { unit: ' min' })}<div class="muted sm">Minutes a week, last 8 weeks.</div>
    <ul class="hist">${recent.map(([k, c]) => `<li><div><b>${esc(CARDIO_TYPE_LABEL[c.cardio.type] || 'Cardio')}</b>${c.cardio.bad ? ' <span class="chip sm">bad day</span>' : ''}${c.cardio.deload ? ' <span class="chip sm warn">deload</span>' : ''}${cardioDone(c.cardio) ? '' : ' <span class="chip sm">under 20 min</span>'}
      <small>${k} · ${c.cardio.min} min${c.cardio.avgHr ? ` · avg ${c.cardio.avgHr} bpm` : ''}</small></div></li>`).join('')}</ul></section>`;
}
/** The saved week, Sunday to Saturday (Settings → Weekly schedule is what edits it). */
function weekPlanCard() {
  const s = state.settings.schedule; const today = new Date().getDay(); const days = trainingDays();
  const wk = new Date(); const sun = addDays(new Date(wk.getFullYear(), wk.getMonth(), wk.getDate()), -wk.getDay());
  const label = (x, dt) => {
    if (!x) return 'Rest';
    if (x.type === 'lift') return esc(workoutById(x.workout, dt)?.name || 'Lift');
    if (x.type === 'cardio') { const p = cardioPlan({ deload: programWeek(dt).deload }); return `Zone 2 cardio · ${esc(p.minText)}`; }
    return ({ steps: `Step walk · ${fmtNum(state.settings.targets.stepsMin)}–${fmtNum(state.settings.targets.stepsMax)}`, class: 'Class / other training', rest: 'Rest' })[x.type] || 'Rest';
  };
  const rows = [0, 1, 2, 3, 4, 5, 6].map(i => { const dt = addDays(sun, i); const x = s[i]; const tag = x && x.type === 'lift' ? (workoutById(x.workout, dt)?.short || 'L') : x && x.type === 'cardio' ? '🚴' : x && x.type === 'steps' ? '👟' : x && x.type === 'class' ? '🥋' : '–';
    return `<li class="wk-row ${i === today ? 'on' : ''}" data-wd="${i}"><div class="exnum">${WD[i]}</div><div class="grow"><b>${label(x, dt)}</b>${i === today ? '<small>Today</small>' : ''}</div><span class="wk-tag">${tag}</span>${days.has(ymd(dt)) ? '<span class="chip ok sm">done</span>' : ''}</li>`; }).join('');
  const note = FEATURES.cardio && ymd(new Date()) < LAYOUT_START ? `<p class="muted sm" id="weekNote">The new week starts Sun Dec 20: Upper A moves to Sunday and Monday becomes cardio. Same four lift days.</p>` : '';
  const rwk = rampWeek(); const rt = rwk == null ? null : aerobicTier(rwk);
  const rampNote = rt ? `<p class="muted sm" id="weekRampNote"><b>Cardio ramp${rt.upcoming ? ' (starts week 3)' : `, ${rt.tier.label}`}:</b> Mon ${esc(rt.tier.mon)} · Thu ${esc(rt.tier.thu)}${rt.tier.extra ? ` · ${esc(rt.tier.extra)}` : ''} · ${esc(rt.tier.total)}. <button class="link" data-act="planSheet">See the full ramp</button></p>` : '';
  return `<section class="card" id="weekPlan"><div class="row between"><h3>Your week</h3><span class="chip">Sun–Sat</span></div><ol class="exlist wk-list">${rows}</ol>${note}${rampNote}</section>`;
}

function classLink(d) {
  return d.cls ? `<div class="row between cls-row"><span class="muted sm">🥋 Class / other training logged today</span><button class="link" data-act="cls">Undo</button></div>`
    : `<button class="link cls-link" data-act="cls">🥋 Log class / other training</button>`;
}

function classCard(d) { // the planned class day card; other days use classLink() under the week strip
  return `<section class="card"><div class="eyebrow accent">Class / other training</div><h2>Grappling / strength class</h2>
    <p class="muted">Counts toward your weekly streak. Eat carbs + protein 1–2 h before and bring electrolytes.</p>
    <button class="btn ${d.cls ? 'ok' : 'primary'} wide" data-act="cls">${d.cls ? '✓ Class done — tap to undo' : 'Mark class done'}</button>
    <button class="btn ghost" data-act="choose">Lift instead</button></section>`;
}

// v2.12.0 Fitbod-style media tile: the lift's target muscles lit on a small body map (front or back, whichever shows more).
const BACK_SIDE = new Set(['lats', 'upper_back', 'lower_back', 'rear_delts', 'triceps', 'glutes', 'hamstrings']);
function exThumb(ex, size = '') {
  const prim = new Set(ex.primary || []); const sec = new Set(ex.secondary || []);
  const backN = [...prim].filter(m => BACK_SIDE.has(m)).length; const view = backN > prim.size - backN ? 'back' : 'front';
  return `<span class="exthumb ${size}" aria-hidden="true">${bodySvg(view, m => (prim.has(m) ? '#ff5a2a' : sec.has(m) ? '#7a3420' : '#2e2e38'), { label: false, cls: 'thumbsvg' })}</span>`;
}
function workoutPreview(w, sch, pw, eyebrow = '', hint = '', overview = '') {
  const bad = ui.badDay;
  const isSched = sch.type === 'lift' && sch.workout === w.id && !ui.choice;
  const slots = bad ? w.exercises.slice(0, PROGRESSION.badDayLifts) : w.exercises;
  let totalSets = 0;
  const rows = slots.map((slot, i) => {
    const ex = exercise(slot.ex); const sg = adjusted(slot, w.id, suggest(slot, { deload: pw.deload }), null);
    const sets = bad ? Math.min(PROGRESSION.badDaySets, sg.sets) : sg.sets; totalSets += sets;
    return `<li data-act="info" data-ex="${slot.ex}" class="${slot.ss ? 'ss' : ''}"><div class="thumbwrap">${exThumb(ex)}<div class="exnum${slot.ss ? ' ssnum' : ''}">${slot.ss ? slot.ss + slot.ssPos : liftNum(slots, i)}</div></div><div class="grow"><b>${esc(ex.name)}</b>${slot.tech && !pw.deload && !bad ? ` <span class="chip sm tech" data-tech="${slot.tech}">TECH · ${esc(TECH[slot.tech].short)}</span>` : ''}
      <small>${sets} × ${rr(slot.reps)}${logKind(ex) === 'timed' && slot.note !== 'seconds' ? ' s' : ''}${slot.note ? ' ' + esc(slot.note) : ''} · ${loadText(ex, sg)}${sg.up ? ' <span class="up">▲</span>' : ''}</small>${sg.first ? '' : `<small class="why">${esc(whyLine(sg))}</small>`}${isSmallIsolation(ex) ? `<small class="iso-cue-sm" data-iso="1">Small isolation: smallest jump available or add reps first. No need to force +5 lb.</small>` : ''}</div><span class="chev">ⓘ</span></li>`;
  }).join('');
  const rb = adaptiveOn(state.settings) && !pw.deload ? dayCtx(w.id).ramp : null;
  return `<section class="workout-card" id="workoutPreview"><div class="card workout-intro"><div class="eyebrow accent" id="wpEyebrow">${eyebrow ? esc(eyebrow) : 'Next up'}</div>${rb ? `<div class="banner warn" id="rampBanner"><b>Ramp-back:</b> ${esc(rb.text)}</div>` : ''}
    <div class="row between"><h2 id="wpName">${esc(w.name)}</h2><button class="link" data-act="choose">Change</button></div>
    <div class="wp-stats"><div><b>${exerciseCount(slots)}</b><small>exercises</small></div><div><b>${totalSets}</b><small>sets</small></div><div><b>~${Math.round(totalSets * 2.6 / 5) * 5}</b><small>min</small></div></div>
    <button class="btn primary xl" data-act="precheck" data-w="${w.id}">Start ${esc(w.name)}</button>
    <p class="muted sm wp-meta">${exerciseCount(slots)} exercises · ${totalSets} sets${pw.deload ? ' · deload' : ''}${adaptiveOn(state.settings) ? ' · adaptive' : ''}${slots.some(x => x.ss) ? ' · supersets' : ''}</p>
    ${hint ? `<p class="muted sm plan-note">${esc(hint)}</p>` : ''}${phaseNotes(pw)}
    </div>${overview}
    <div class="card lift-list"><h3>Exercise lineup</h3><ol class="exlist">${rows}</ol>
    <label class="toggle"><input type="checkbox" data-change="badDayPre" ${bad ? 'checked' : ''}><span></span>Bad day mode <small>(first 2 lifts, 2 sets each)</small></label>${badDaySafetyNote()}</div></section>`;
}

function loadText(ex, sg) {
  const k = logKind(ex);
  if (k === 'timed') return sg.first ? 'hold for time' : `aim ${sg.targets?.[0] ?? '—'} s`;
  if (k === 'reps') return 'bodyweight / band';
  if (sg.weight == null) return k === 'assisted' ? 'set assistance' : 'set your weight';
  if (k === 'assisted') return +sg.weight < 0 ? `+${fmtW0(-sg.weight)} lb belt` : +sg.weight ? `${fmtW0(sg.weight)} lb assist` : 'bodyweight';
  return fmtW(sg.weight);
}

function weighInCard() {
  const now = new Date();
  const today = ymd();
  if (now.getDay() !== BODYWEIGHT.weighInDay || state.bodyweight.some(b => b.date === today)) return '';
  const last = [...state.bodyweight].sort((a, b) => b.date.localeCompare(a.date))[0];
  return `<section class="card slim weigh duerow"><span class="ico" aria-hidden="true">⚖️</span><div class="grow"><b>Weigh-in due</b><small>Morning, after bathroom, before food</small></div>
    <input id="wiVal" aria-label="Monday weight in lb" class="inp num" type="number" inputmode="decimal" step="0.1" placeholder="${last ? last.lb : 255}">
    <button class="btn primary sm" data-act="weighIn">Save</button></section>`;
}

function checkInCard() {
  const now = new Date();
  // Monday only on Today; Progress can open it any day
  if (now.getDay() !== 1) return '';
  const c = buildCheckIn(now);
  return `<section class="card slim checkin duerow"><span class="ico" aria-hidden="true">📋</span><div class="grow"><b>Weekly summary ready</b>
    <small>${COPY.checkinEyebrow} · ${c.meta.sessions}/${c.meta.planned} sessions · avg ${c.meta.avgBw != null ? c.meta.avgBw.toFixed(1) + ' lb' : '—'}</small></div>
    <button class="btn primary sm" data-act="checkIn">Open</button><button class="icon" data-act="checkInCopy" aria-label="Copy check-in" title="Copy"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="2"/></svg></button></section>`;
}
function weekStrip(foot = '') {
  const mon = mondayOf(new Date()); const days = trainingDays();
  let cells = '';
  for (let i = 0; i < 7; i++) {
    const dt = addDays(mon, i); const k = ymd(dt); const s = scheduleFor(dt);
    const tag = s.type === 'lift' ? (workoutById(s.workout)?.short || 'L') : s.type === 'steps' ? '👟' : s.type === 'class' ? '🥋' : s.type === 'cardio' ? '🚴' : '–';
    cells += `<div class="wd ${days.has(k) ? 'hit' : ''} ${k === ymd() ? 'today' : ''}"><span>${WD[dt.getDay()][0]}</span><b>${tag}</b></div>`;
  }
  const st = streak();
  return `<section class="card slim weekcard"><div class="row between"><span class="lbl">This week</span><span class="chip">${st.thisWeek}/${st.target} days · 🔥 ${st.weeks} wk streak</span></div><div class="weekstrip">${cells}</div>${foot}</section>`;
}

// ---- Active workout
function visible(a) {
  const exs = a.badDay ? a.exercises.slice(0, PROGRESSION.badDayLifts) : a.exercises;
  return exs.map(e => ({ e, sets: a.badDay ? e.sets.slice(0, PROGRESSION.badDaySets) : e.sets }));
}
function viewWorkout() {
  const a = state.active;
  const vis = visible(a);
  const totalSets = vis.reduce((n, x) => n + x.sets.length, 0);
  const doneSets = vis.reduce((n, x) => n + x.sets.filter(s => s.done).length, 0);
  let h = `<div class="safety" role="status"><span>⚠️ Dizzy? <b>Stop. Sit. Sip fluids.</b></span><button class="btn danger sm" data-act="dizzy">I feel dizzy</button></div>`;
  h += `<p class="safety-line" id="safetyLine">${esc(COPY.safetyLine || '')}</p>`;
  h += `<header class="hero tight"><div class="eyebrow">${a.phase ? `${esc(a.phase)} ${esc(a.phaseName || '')} · Week ${a.week} of ${TOTAL_WEEKS}` : a.week ? `Week ${a.week}` : 'Before plan start'}${a.deload ? ' · DELOAD · RIR 3' : ` · ${a.phase ? esc(a.rirShort || '') : planRirShort()}`}</div>
    <div class="row between"><h1>${esc(a.workoutName)}</h1><div class="session-meter"><span class="clock" id="elapsed">0:00</span>
      <span>${doneSets}/${totalSets} sets</span>
      <progress aria-label="Sets complete" value="${doneSets}" max="${totalSets || 1}"></progress></div></div>
    <label class="toggle"><input type="checkbox" data-change="badDay" ${a.badDay ? 'checked' : ''}><span></span>Bad day <small>(2 lifts × 2 sets)</small></label>${badDaySafetyNote()}</header>`;
  if (a.readiness && a.readiness.text) h += `<div class="banner ${a.readiness.level === 'green' ? 'ok' : 'warn'}" id="readyBanner"><b>Readiness:</b> ${esc(a.readiness.text)}</div>`;
  if (a.deload) h += `<div class="banner deload"><b>Deload:</b> 2 sets, same weights, stop 3 reps short (RIR 3). Smooth reps, no grinding.</div>`;
  if (a.paused) h += `<div class="banner danger"><b>Session paused</b> — dizziness logged. Only resume once fully recovered. <button class="btn sm" data-act="dizzyResume">Resume</button></div>`;
  vis.forEach(({ e, sets }, i) => {
    const ex = exercise(e.exId); const sg = e.suggestion;
    const rest = restFor(vis, i);
    const prev = lastSets(e.exId); const note = (state.exNotes || {})[e.exId];
    const tr = a.deload ? { label: 'RIR 3' } : sg.rir ? { label: `RIR ${sg.rir}` } : targetRir(ex);
    const ssMate = e.ss ? vis.find((x, k) => k !== i && x.e.ss === e.ss) : null;
    if (e.ss && e.ssPos === 1) h += `<div class="ssgroup" data-ss="${e.ss}"><div class="sshead"><span class="chip accent">Superset ${e.ss}</span><span class="muted sm">Alternate ${e.ss}1 / ${e.ss}2 sets · ${fmtSec(state.settings.rest.superset || 60)} rest between moves</span></div>`;
    h += `<section class="card ex${e.ss ? ' ssmember' : ''}"><div class="lift-progress" aria-hidden="true">${sets.map(set => `<i class="${set.done ? 'filled' : ''}"></i>`).join('')}</div><div class="exmedia">${exThumb(ex, 'lg')}<div class="grow"><div class="eyebrow">${e.ss ? `${e.ss}${e.ssPos} · superset` : `Lift ${liftNum(vis.map(x => x.e), i)}`}</div>
      <h2>${esc(ex.name)}</h2><div class="muted sm">${esc(ex.equipment)}${ex.perHand ? ' · weight per dumbbell' : ''}</div></div></div>
      <div class="expills"><span class="pill rest" title="Rest after each set" aria-label="Rest ${fmtSec(rest)} after each set">⏱ ${fmtSec(rest)}</span><button class="pill" data-act="info" data-ex="${e.exId}" aria-label="Form cues">▶ How-to</button><button class="pill" data-act="exHist" data-ex="${e.exId}" aria-label="History">History</button><button class="pill" data-act="swap" data-i="${i}" aria-label="Swap exercise">⇄ Swap</button></div>
      <div class="chips"><span class="chip accent">${logKind(ex) === 'timed' ? `${rr(e.reps)} s hold${e.note && e.note !== 'seconds' ? ' ' + esc(e.note) : ''}` : `${rr(e.reps)} reps${e.note ? ' ' + esc(e.note) : ''}`}</span><span class="chip">${tr.label}</span>${ssMate ? `<span class="chip sm">then ${esc(ssMate.e.ss + ssMate.e.ssPos)} ${esc(exercise(ssMate.e.exId).name)}</span>` : ''}</div>
      <div class="suggest k-${sg.kind || 'reps'}" data-kind="${sg.kind || ''}"><span class="sg-ico">${KIND_ICON[sg.kind] || '→'}</span><span>${esc(sg.text)}${a.badDay && !a.deload ? ' <b>Bad day: 2 sets, not counted for progression.</b>' : ''}</span></div>
      ${smallIsoCue(ex, sg)}
      ${sg.stall && sg.swap1 ? `<button class="btn ghost sm" data-act="doSwap" data-i="${i}" data-ex="${sg.swap1}" id="stallSwap">⇄ Swap #1 for this lift: ${esc(exercise(sg.swap1).name)}</button>` : ''}
      ${sg.first ? '' : `<div class="targets"><span class="lbl">Today</span>${sets.map((s, j) => `<span class="tg ${s.done ? 'hit' : ''}">${esc(fmtSet(ex, { weight: sg.weights?.[j] ?? sg.weight ?? 0, reps: sg.targets?.[j] ?? '—' }))}</span>`).join('')}</div>`}
      ${i === 0 && logKind(ex) === 'weight' ? warmRow(e, sets) : ''}
      <div class="sethead"><span>Set</span><span>${({ assisted: /^P[345]$/.test(a.phase || '') ? 'Assist (lb) · 0 = BW · −5 = +5 belt' : 'Assist (lb) · 0 = BW', timed: 'Bodyweight', reps: 'Bodyweight / band' })[logKind(ex)] || `Weight (lb${ex.perHand ? '/hand' : ''})`}</span><span>${logKind(ex) === 'timed' ? 'Seconds' : 'Reps'}</span><span></span></div>
      ${sets.map((s, j) => setRow(i, j, s, e, prev)).join('')}
      <button class="exnote ${note ? 'has' : ''}" data-act="exNote" data-ex="${e.exId}">📝 ${note ? esc(note) : 'Add setup note <small>(seat, pins, grip)</small>'}</button>
      ${adaptiveOn(state.settings) && logKind(ex) !== 'timed' ? `<div class="effort" role="group" aria-label="How hard was ${esc(ex.name)}"><span class="lbl">How hard?</span>${Object.entries(EFFORT).map(([k, v]) => `<button class="${e.effort === k ? 'on' : ''}" data-act="effort" data-i="${i}" data-v="${k}">${v.label}</button>`).join('')}</div>` : ''}</section>`;
    if (e.ss && e.ssPos === 2) h += `</div>`;
  });
  h += `<div class="finish" id="finishBar"><p class="finish-prog" id="finishProg">${doneSets} of ${totalSets} sets logged</p>
    <button class="btn primary xl" data-act="finish" id="finishBtn">${doneSets === totalSets && totalSets ? 'Finish workout — all sets logged' : 'Finish workout'}</button>
    <button class="btn ghost" data-act="discard">Discard</button></div>`;
  return h;
}
const KIND_ICON = { up: '▲', reps: '↗', hold: '＝', reduce: '▼', stall: '⟲', deload: '☾', first: '✎' };
const fmtW0 = w => (w == null || w === '' ? '—' : `${+(+w).toFixed(1)}`);
function warmRow(e, sets) {
  const ex = exercise(e.exId); const w = +sets[0]?.weight || +e.suggestion.weight || 0;
  const ws = warmups(ex, w, incFor(e.exId));
  if (!w) return `<div class="warm"><span class="lbl">Warm-up</span><span class="muted sm">Enter your working weight to see warm-up sets.</span></div>`;
  if (!ws.length) return '';
  return `<div class="warm"><span class="lbl">Warm-up · not logged</span>${ws.map(x => `<span class="wu">${fmtW0(x.w)}×${x.reps}<small>${x.label}</small></span>`).join('')}</div>`;
}
/** Sets from the most recent finished session of this lift (Strong/Hevy "Previous"). */
function lastSets(exId, notId = null) { const h = historyFor(exId).find(x => x.session.id !== notId); return h ? h.ex.sets : null; }
function prevLine(prev, j, s, ex) {
  if (!prev || !prev.length) return '';
  const p = prev[j] || prev[prev.length - 1];
  const c = s.done ? compareSet(p, s, ex) : null;
  return `<div class="prev"><span>Last time <b>${esc(fmtSet(ex, p))}</b>${p.rir != null ? ` @${p.rir === 3 ? '3+' : p.rir} RIR` : ''}</span>${c ? `<span class="cmp ${c.kind}">${esc(c.label)}</span>` : ''}</div>`;
}
function setRow(i, j, s, e, prev = null) {
  const inc = incFor(e.exId); const tgt = e.suggestion.targets?.[j];
  const ex = exercise(e.exId); const kind = logKind(ex); const noLoad = kind === 'timed' || kind === 'reps';
  const rStep = kind === 'timed' ? 5 : 1;
  const rir = s.done ? `<div class="rir" role="group" aria-label="Reps in reserve for set ${j + 1}"><span>Reps left?</span>${[0, 1, 2, 3].map(v => `<button class="${s.rir === v ? 'on' : ''} r${v}" data-act="rir" data-i="${i}" data-j="${j}" data-v="${v}" aria-label="${v === 3 ? '3 or more' : v} reps in reserve">${v === 3 ? '3+' : v}</button>`).join('')}</div>` : '';
  const sal = !s.done ? sameAsLastSource(e.sets, j, prev) : null;
  const salLabel = sal ? (noLoad ? `${sal.reps || 0}${kind === 'timed' ? 's' : ' reps'}` : `${sal.weight === '' ? 0 : sal.weight} × ${sal.reps === '' ? 0 : sal.reps}`) : '';
  const salRow = sal ? `<div class="sal-row"><button type="button" class="btn ghost sm same-last" data-act="sameAsLast" data-i="${i}" data-j="${j}">↺ Same as last (${esc(salLabel)})</button></div>` : '';
  let plates = '';
  if (wantsPlates(ex) && s.weight !== '' && +s.weight > 0) {
    const bd = plateBreakdown(+s.weight, barFor(ex, state.settings));
    plates = `<div class="plates" aria-label="Plate breakdown">${esc(formatPlates(bd))}</div>`;
  }
  return `<div class="set ${s.done ? 'done' : ''} ${s.pr && s.pr.length ? 'pr' : ''}">
    <div class="setn">${j + 1}${tgt != null && !s.done ? `<small>→${tgt}</small>` : ''}${s.pr && s.pr.length ? '<small class="prb">PR</small>' : ''}</div>
    ${noLoad ? `<div class="bwcell">${kind === 'timed' ? '⏱ Hold' : 'BW / band'}</div>` : `<div class="stepper"><button data-act="step" data-i="${i}" data-j="${j}" data-f="weight" data-d="-${inc}" aria-label="${kind === 'assisted' ? 'Assistance' : 'Weight'} minus ${inc}">−</button>
      <input data-input="set" data-i="${i}" data-j="${j}" data-f="weight" type="number" inputmode="decimal" step="any" value="${s.weight}" placeholder="lb" aria-label="Set ${j + 1} ${kind === 'assisted' ? 'assistance' : 'weight'}">
      <button data-act="step" data-i="${i}" data-j="${j}" data-f="weight" data-d="${inc}" aria-label="${kind === 'assisted' ? 'Assistance' : 'Weight'} plus ${inc}">+</button></div>`}
    <div class="stepper reps"><button data-act="step" data-i="${i}" data-j="${j}" data-f="reps" data-d="-${rStep}" aria-label="${kind === 'timed' ? `Seconds minus ${rStep}` : 'Reps minus 1'}">−</button>
      <input data-input="set" data-i="${i}" data-j="${j}" data-f="reps" type="number" inputmode="numeric" value="${s.reps}" placeholder="${kind === 'timed' ? 'sec' : 'reps'}" aria-label="Set ${j + 1} ${kind === 'timed' ? 'seconds' : 'reps'}">
      <button data-act="step" data-i="${i}" data-j="${j}" data-f="reps" data-d="${rStep}" aria-label="${kind === 'timed' ? `Seconds plus ${rStep}` : 'Reps plus 1'}">+</button></div>
    <button class="check" data-act="toggleSet" data-i="${i}" data-j="${j}" aria-label="Complete set ${j + 1}">✓</button></div>${salRow}${prevLine(prev, j, s, ex)}${plates}${rir}${techRow(e, j)}`;
}
const fmtSec = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// =========================================================== PROGRESS
function progSeg(on) { return `<div class="seg prog-seg"><button class="${on === 'progress' ? 'on' : ''}" data-act="go" data-tab="progress">Progress</button><button class="${on === 'gains' ? 'on' : ''}" data-act="go" data-tab="gains">Gains</button><button class="${on === 'recovery' ? 'on' : ''}" data-act="go" data-tab="recovery">Recovery</button><button class="${on === 'library' ? 'on' : ''}" data-act="go" data-tab="library">Library</button></div>`; }

// v2.10.0: searchable exercise library (JEFIT/Fitbod-style) with your records per lift. Tap a row for cues + demo.
const LIB_EQUIP = { barbell: 'Barbell', smith: 'Smith', db: 'Dumbbell', machine: 'Machine', cable: 'Cable', bodyweight: 'Bodyweight' };
const LIB_GROUPS = [['', 'All'], ['chest', 'Chest'], ['back', 'Back'], ['shoulders', 'Shoulders'], ['arms', 'Arms'], ['legs', 'Legs'], ['core', 'Core']];
const LIB_OF = { chest: ['chest'], back: ['lats', 'upper_back', 'traps', 'lower_back'], shoulders: ['front_delts', 'side_delts', 'rear_delts'], arms: ['biceps', 'triceps', 'forearms'], legs: ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'], core: ['abs', 'obliques'] };
function libRecord(id) {
  const st = exStats(id); if (!st.pts.length) return null;
  const b = st.bestSet; const k = st.kind;
  const best = !b ? '' : k === 'timed' ? `${b.reps} s` : k === 'reps' ? `${b.reps} reps` : k === 'assisted' ? `−${fmtNum(b.weight)} × ${b.reps}` : `${fmtNum(b.weight)} × ${b.reps}`;
  return { best, e1rm: k === 'weight' ? Math.round(st.bestE) : null, n: st.pts.length, date: st.pts.reduce((a, p) => (p.e1rm >= a.e ? { e: p.e1rm, d: p.date } : a), { e: -1, d: '' }).d };
}
function viewLibrary() {
  const g = ui.libMuscle; const inPlan = new Set(currentWorkouts().flatMap(w => w.exercises.map(x => x.ex)));
  const list = EXERCISES.filter(e => !g || [...(e.primary || []), ...(e.secondary || [])].some(m => LIB_OF[g].includes(m)))
    .sort((a, b) => (inPlan.has(b.id) - inPlan.has(a.id)) || a.name.localeCompare(b.name));
  const recs = EXERCISES.map(e => ({ e, r: libRecord(e.id) })).filter(x => x.r && x.r.e1rm).sort((a, b) => b.r.e1rm - a.r.e1rm).slice(0, 5);
  let h = progSeg('library') + `<header class="hero"><h1>Exercise library</h1><div class="muted">${EXERCISES.length} exercises · form cues work offline · tap for cues and demo</div></header>`;
  if (recs.length) h += `<section class="card" id="libRecords"><div class="row between"><h3>Your records</h3><span class="chip">best e1RM</span></div><ul class="mini">${recs.map(({ e, r }) => `<li data-act="exHist" data-ex="${e.id}" class="librec"><span>${esc(e.name)}</span><b>${esc(r.best)} · ${fmtNum(r.e1rm)}</b></li>`).join('')}</ul><p class="muted sm">Tap a lift for its full history and every PR.</p></section>`;
  h += `<input id="libQ" class="inp" type="search" placeholder="Search exercises" aria-label="Search exercises" autocomplete="off" value="${esc(ui.libQ || '')}">
    <div class="chips lib-groups">${LIB_GROUPS.map(([k, l]) => `<button class="chip ${g === k ? 'accent' : ''}" data-act="libMuscle" data-m="${k}" aria-pressed="${g === k}">${l}</button>`).join('')}</div>
    <ul class="exlist lib" id="libList">${list.map(e => { const r = libRecord(e.id); return `<li data-act="info" data-ex="${e.id}" data-q="${esc((e.name + ' ' + (LIB_EQUIP[e.equip] || '') + ' ' + (e.primary || []).map(m => MUSCLES[m]).join(' ')).toLowerCase())}">
      <div class="grow"><b>${esc(e.name)}</b><small>${esc((e.primary || []).map(m => MUSCLES[m] || m).join(', '))} · ${esc(LIB_EQUIP[e.equip] || e.equipment || '')}${inPlan.has(e.id) ? ' · <span class="accent">in your plan</span>' : ''}</small>${r ? `<small class="librec-line">Best ${esc(r.best)}${r.e1rm ? ` · e1RM ${fmtNum(r.e1rm)}` : ''} · ${r.n} session${r.n > 1 ? 's' : ''}</small>` : ''}</div>
      ${VIDEOS && VIDEOS[e.id] ? '<span class="chip sm">▶ demo</span>' : ''}<span class="chev">ⓘ</span></li>`; }).join('')}</ul>
    <p class="muted sm center" id="libEmpty" hidden>No exercise matches. Try another word.</p>`;
  return h;
}
function libFilter() {
  const q = (ui.libQ || '').trim().toLowerCase(); let n = 0;
  document.querySelectorAll('#libList li').forEach(li => { const ok = !q || q.split(/\s+/).every(w => li.dataset.q.includes(w)); li.hidden = !ok; if (ok) n++; });
  const em = document.getElementById('libEmpty'); if (em) em.hidden = n > 0;
}
function viewProgress() {
  const st = streak();
  let h = progSeg('progress') + `<header class="hero"><h1>Progress</h1></header>`;
  h += `<section class="card streak"><div class="flame">🔥</div><div><div class="big">${st.weeks}-week streak</div><div class="muted">This week ${st.thisWeek}/${st.target} training days (lifts + classes${FEATURES.cardio ? ' + cardio' : ''})</div></div></section>
    <button class="btn wide" data-act="checkIn">${COPY.checkinBtn}</button>`;
  h += activityGrid();
  h += cardioProgressCard();
  h += trophiesCard();
  h += monthlyBestCard();
  // v2.9.0: protein 7-day chart lives on Daily only
  // bodyweight + smarter fat-loss
  const bw = [...state.bodyweight].sort((a, b) => a.date.localeCompare(b.date));
  const goal = state.settings.goalWeight;
  const first = bw[0], cur = bw[bw.length - 1];
  const series = bwChartSeries(bw);
  const rate = lossRate(bw);
  const proj = projectGoal(bw, goal);
  const drops = currentWorkouts().flatMap(w => w.exercises.map(x => x.ex))
    .map(id => { const st = exStats(id); if (st.pts.length < 2) return null; const f = st.pts[0], l = st.pts[st.pts.length - 1]; return { id, name: exercise(id).name, dE: +((l.e1rm - f.e1rm) / f.e1rm * 100).toFixed(1) }; })
    .filter(Boolean);
  const risk = muscleRiskFlag(bw, { strengthDrops: drops });
  let fatBits = '';
  if (rate) {
    fatBits += `<div class="stats four fatstats"><div><small>7-day avg</small><b>${rate.to.lb.toFixed(1)}</b></div>
      <div><small>lb / wk</small><b class="${rate.losing ? 'accent' : 'okc'}">${rate.losing ? '−' : '+'}${Math.abs(rate.lbPerWeek).toFixed(1)}</b></div>
      <div><small>% BW / wk</small><b class="${rate.pctPerWeek >= 1.5 ? 'accent' : ''}">${rate.losing ? '−' : '+'}${Math.abs(rate.pctPerWeek).toFixed(2)}%</b></div>
      <div><small>@ ${goal}</small><b>${proj ? (proj.arrived ? 'There' : proj.date.slice(5)) : '—'}</b></div></div>`;
    if (proj && !proj.arrived) fatBits += `<p class="muted sm">At ~${Math.abs(rate.lbPerWeek).toFixed(1)} lb/wk, ~${proj.days} days to ${goal} lb (around <b>${proj.date}</b>). Trend uses your 7-day average — daily scale noise is ignored.</p>`;
  }
  if (risk) fatBits += `<div class="banner warn"><b>Gentle flag.</b> ${esc(risk.message)}</div>`;
  h += `<section class="card"><div class="row between"><h3>Bodyweight</h3><span class="chip">Goal ${goal} lb</span></div>
    <div class="stats"><div><small>Start</small><b>${first ? first.lb : '—'}</b></div><div><small>Current</small><b>${cur ? cur.lb : '—'}</b></div>
    <div><small>Lost</small><b class="accent">${first && cur ? (first.lb - cur.lb).toFixed(1) : '0'}</b></div><div><small>To go</small><b>${cur ? Math.max(0, cur.lb - goal).toFixed(1) : '—'}</b></div></div>
    ${fatBits}
    ${lineChart(series.raw, { goal, unit: ' lb', label: 'Bodyweight', overlay: series.ma, overlayColor: '#3aa0ff', overlayLabel: '7-day avg' })}
    <div class="row bwrow"><input id="bwDate" class="inp" type="date" aria-label="Weigh-in date" value="${ymd()}"><input id="bwVal" class="inp" aria-label="Weight in lb" type="number" inputmode="decimal" step="0.1" placeholder="lb"><button class="btn primary" data-act="addBw">Add</button></div>
    ${waistBlock()}
    <ul class="mini">${bw.slice(-6).reverse().map(b => `<li><span>${b.date}${b.baseline ? ' <span class="chip sm accent">Baseline</span>' : b.source === 'renpho' ? ' <span class="chip sm">Renpho</span>' : ''}</span><b>${b.lb} lb${b.bf != null ? ` · ${b.bf}%` : ''}</b><button class="link" data-act="delBw" data-d="${b.date}" aria-label="Delete ${b.date}">✕</button></li>`).join('')}</ul>
    ${bw.some(b => b.bf != null) ? '<button class="btn ghost wide" data-act="renphoPick">⇪ Import from Renpho (CSV)</button>' : ''}</section>`;
  h += expenditureCard();
  h += rescanCard(bw);
  h += bodyCompCard(bw);
  // strength + relative strength
  const used = new Set(doneSessions().flatMap(s => s.exercises.map(e => e.exId)));
  const prog = currentWorkouts().flatMap(w => w.exercises.map(x => x.ex));
  const opts = [...new Set([...prog, ...used])];
  if (!ui.progEx || !opts.includes(ui.progEx)) ui.progEx = opts.find(id => used.has(id)) || opts[0];
  const xs = exStats(ui.progEx);
  const pk = logKind(exercise(ui.progEx)); const pUnit = pk === 'timed' ? ' s' : pk === 'reps' ? ' reps' : ' lb';
  if ((pk === 'timed' || pk === 'reps') && ui.metric !== 'e1rm') ui.metric = 'e1rm';
  const pts = xs.pts.map(p => ({ x: p.t, y: ui.metric === 'e1rm' ? Math.round(p.e1rm) : ui.metric === 'top' ? p.top : p.rel != null ? +p.rel.toFixed(3) : null })).filter(p => p.y != null);
  const best = pts.length ? Math.max(...pts.map(p => p.y)) : null;
  h += `<section class="card"><div class="row between"><h3>Strength</h3><button class="link" data-act="exHist" data-ex="${ui.progEx}">History &amp; PRs ›</button></div>
    <select class="inp" data-change="progEx" aria-label="Exercise">${opts.map(id => `<option value="${id}" ${id === ui.progEx ? 'selected' : ''}>${esc(exercise(id).name)}${used.has(id) ? '' : ' (no data)'}</option>`).join('')}</select>
    ${pk === 'timed' || pk === 'reps' ? '' : `<div class="seg"><button class="${ui.metric === 'e1rm' ? 'on' : ''}" data-act="metric" data-m="e1rm">Est. 1RM</button><button class="${ui.metric === 'top' ? 'on' : ''}" data-act="metric" data-m="top">${pk === 'assisted' ? 'Assist' : 'Top set'}</button><button class="${ui.metric === 'rel' ? 'on' : ''}" data-act="metric" data-m="rel">× BW</button></div>`}
    ${best != null ? `<div class="muted sm">Best ${pk === 'timed' ? 'hold' : pk === 'reps' ? 'reps' : ui.metric === 'e1rm' ? 'est. 1RM' : ui.metric === 'top' ? 'top set' : 'relative strength'}: <b class="accent">${ui.metric === 'rel' ? best.toFixed(2) + '× BW' : best + (ui.metric === 'e1rm' ? pUnit : ' lb')}</b> · ${pts.length} session${pts.length > 1 ? 's' : ''}</div>` : ''}
    ${lineChart(pts, { unit: ui.metric === 'rel' ? '×' : ui.metric === 'e1rm' ? pUnit : ' lb', label: 'Strength' })}</section>`;
  h += cutStrengthCard();
  h += calendar();
  h += `<section class="card" id="workoutLog"><h3>Workout history</h3>
    <input type="search" class="inp" id="sessionSearch" aria-label="Search workout history" placeholder="Workout, exercise or date" value="${esc(ui.sessionQuery)}">
    <div id="sessionResults">${historyResults()}</div></section>`;
  return h;
}

function historyResults() {
  const q = (ui.sessionQuery || '').trim().toLowerCase();
  const matches = doneSessions().filter(s => !q || String(s.date).includes(q) ||
    String(s.workoutName || '').toLowerCase().includes(q) ||
    s.exercises.some(e => String(exercise(e.exId).name || '').toLowerCase().includes(q)))
    .sort((a, b) => b.start.localeCompare(a.start));
  const rows = matches.slice(0, ui.sessionLimit || 12);
  const more = rows.length < matches.length;
  return `<p role="status" class="muted sm">${matches.length ? `Showing ${rows.length} of ${matches.length} · Newest first` : q ? 'No matches. Try another exercise or date.' : 'No sessions yet.'}</p>
    <ul class="hist">${rows.map(sessionRow).join('')}</ul>
    ${more ? '<button class="btn ghost wide" data-act="moreSessions">Show older workouts</button>' : ''}`;
}

function sessionRow(s) {
  const minutes = s.end ? Math.round((Date.parse(s.end) - Date.parse(s.start)) / 60000) : NaN;
  const flags = [s.badDay && 'Bad day', s.deload && 'Deload', s.dizzy && 'Dizzy'].filter(Boolean);
  const count = loggedSetCount(s);
  return `<li><button class="sessionOpen" data-act="summary" data-id="${esc(s.id)}">
    <span><b>${esc(s.workoutName)}</b>
    <small>${esc(s.date)} · ${count} set${count === 1 ? '' : 's'}${minutes >= 0 ? ' · ' + minutes + ' min' : ''}</small>
    ${flags.map(f => `<span class="chip sm ${f === 'Dizzy' ? 'danger' : ''}">${f}</span>`).join(' ')}</span>
    <span aria-hidden="true">›</span></button></li>`;
}

function expenditureCard() {
  const x = estimateExpenditure({ bodyweight: state.bodyweight, daily: state.daily, targets: state.settings.targets });
  if (!x.ok) return `<section class="card energy"><div class="row between"><h3>Energy burn estimate</h3><span class="chip">learning</span></div>
    <p class="muted sm">Like MacroFactor: Forge works out what you actually burn from your food log + weight trend. Needs ${esc(x.need.join(' and '))} in the last ${x.days} days (${x.loggedDays} full food days, ${x.weighIns} weigh-ins so far).</p></section>`;
  const t = state.settings.targets.kcal;
  return `<section class="card energy"><div class="row between"><h3>Energy burn estimate</h3><span class="chip ${x.confidence === 'low' ? 'warn' : 'ok'}">${x.confidence} confidence</span></div>
    <div class="stats"><div><small>You burn ~</small><b class="accent">${fmtNum(x.expenditure)}</b></div><div><small>You eat ~</small><b>${fmtNum(x.avgIntake)}</b></div><div><small>Target</small><b>${fmtNum(t)}</b></div></div>
    <div class="suggest k-${x.advice.kind === 'ok' ? 'up' : 'hold'}"><span class="sg-ico">${x.advice.kind === 'ok' ? '✓' : x.advice.kind === 'fast' ? '!' : '?'}</span><span>${esc(x.advice.text)}</span></div>
    <p class="muted sm">kcal/day · last ${x.days} days (${x.loggedDays} food days, ${x.weighIns} weigh-ins). ${COPY.expenditureHint}</p></section>`;
}

/** "Mon Nov 23" */
function fmtStart(k) { const d = parseYmd(k); return `${WD[d.getDay()]} ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`; }
/** Future date he set → "Plan starts Mon Nov 23". Once that date has passed (or none is set), week 1 waits on the first lift. */
function planStartLabel(pw) {
  if (pw && pw.startsOn && pw.daysToStart > 0) return `Plan starts ${fmtStart(pw.startsOn)}`;
  return 'Week 1 starts with your first workout';
}
function firstWorkoutEyebrow(pw) {
  if (pw && pw.startsOn && pw.daysToStart > 0) return `First workout · ${fmtStart(pw.startsOn)}`;
  return 'First workout';
}
function deloadStartYmd(cycleStart) {
  if (periodized(new Date())) { const p = programWeek().pos; return p.deloadFrom; } // v2.11.1: the plan calendar
  if (!cycleStart) return null;
  const of = state.program.cycleWeeks || 6; // v2.10.1: the current cycle's deload, not cycle 1's (demo showed a past date)
  const cyc = Math.max(1, programWeek().cycle || 1);
  return ymd(addDays(mondayOf(parseYmd(cycleStart)), ((cyc - 1) * of + (state.program.deloadWeek || 6) - 1) * 7));
}

function rescanCard(bw) {
  const pw = programWeek();
  const pending = pw.waitingFirst && !(pw.startsOn && pw.daysToStart > 0);
  const r = nextRescan(bw, pending ? ymd() : state.settings.cycleStart); if (!r) return '';
  if (periodized(new Date())) { const f = rescanDue(bw); r.next = f.next; } // v2.11.1: every 4 weeks from Mon Dec 21 (Dec 21, Jan 18, Feb 15…)
  const b = r.base; const due = !pending && ymd() >= r.next;
  const extra = [b.visceral != null ? `visceral ${b.visceral}` : '', b.skeletalMuscleLb != null ? `skeletal muscle ${b.skeletalMuscleLb} lb` : ''].filter(Boolean).join(' · ');
  return `<section class="card rescan" id="rescanCard"><div class="row between"><h3>Next Renpho rescan: ${esc(fmtStart(r.next))}</h3>${due ? '<span class="chip warn">due</span>' : ''}</div>
    <p class="muted sm">${b.baseline ? 'Baseline' : 'Last scan'} ${esc(fmtStart(b.date))}: <b>${b.lb} lb · ${b.bf}%</b>${extra ? ` · ${esc(extra)}` : ''}. Rescan every 4 weeks, same conditions: Monday morning, fasted, after the bathroom, before eating${FEATURES.cardio && periodized(new Date()) ? ' and before cardio' : ''}.${pending ? ' This date locks in when you log your first workout.' : ''}</p></section>`;
}
function bodyCompCard(bw) {
  const bc = bw.filter(b => b.bf != null);
  const head = `<section class="card"><div class="row between"><h3>Body composition</h3><span class="chip">lean = weight × (1 − BF%)</span></div>`;
  if (!bc.length) return head + `<p class="muted sm">Import your Renpho history to track lean mass vs fat while cutting.</p><button class="btn ghost" data-act="renphoPick">⇪ Import Renpho CSV</button></section>`;
  const f = bc[0], l = bc[bc.length - 1];
  const lf = leanMass(f), ll = leanMass(l), ff = +(f.lb - lf).toFixed(1), fl = +(l.lb - ll).toFixed(1);
  const dLean = +(ll - lf).toFixed(1), dFat = +(fl - ff).toFixed(1), lost = f.lb - l.lb;
  const pctLean = lost > 0 ? Math.max(0, Math.round((-dLean / lost) * 100)) : null;
  return head + `<div class="stats four"><div><small>Body fat</small><b>${l.bf}%</b></div><div><small>Lean</small><b>${ll}</b></div><div><small>Fat</small><b>${fl}</b></div><div><small>${l.muscleLb != null ? 'Muscle' : 'Weigh-ins'}</small><b>${l.muscleLb != null ? l.muscleLb : bc.length}</b></div></div>
    ${lineChart(bc.map(b => ({ x: parseYmd(b.date).getTime(), y: leanMass(b) })), { unit: ' lb', label: 'Lean mass', color: '#30d158' })}
    <p class="muted sm">Since ${f.date}: fat <b class="${dFat <= 0 ? 'okc' : 'accent'}">${dFat > 0 ? '+' : ''}${dFat} lb</b>, lean <b class="${dLean >= -0.5 ? 'okc' : 'accent'}">${dLean > 0 ? '+' : ''}${dLean} lb</b>${pctLean != null && bc.length > 1 ? ` · ${pctLean}% of weight lost came from lean mass${pctLean <= 25 ? ' — good muscle retention' : ' — prioritize protein + lifting'}` : ''}. Scale body-fat readings are estimates; watch the trend, not single days.</p></section>`;
}

function renphoSheet() {
  const R = ui.renpho; const p = parseRenpho(R.text, { unit: R.unit || undefined });
  if (!p.ok) return sheet(`<div class="eyebrow accent">Import from Renpho</div><h2>Couldn't read that file</h2><p class="muted">${esc(p.error)}</p>
    <p class="muted sm">In the Renpho app, use its data export option and save the CSV, then choose it here.</p><button class="btn ghost wide" data-act="closeSheet">Close</button>`);
  const have = new Set(state.bodyweight.map(b => b.date)); const conflicts = p.rows.filter(r => have.has(r.date)).length;
  const sample = p.rows.length > 6 ? [...p.rows.slice(0, 3), null, ...p.rows.slice(-3)] : p.rows;
  const hasComp = p.rows.some(r => r.bf != null || r.muscleLb != null);
  sheet(`<div class="eyebrow accent">Import from Renpho</div><h2>${p.rows.length} day${p.rows.length > 1 ? 's' : ''} found</h2>
    <p class="muted sm">${esc(R.name)} · ${p.from} → ${p.to} · ${p.total} rows${p.dupes ? `, ${p.dupes} extra same-day readings (kept earliest)` : ''}${p.skipped ? `, ${p.skipped} unreadable skipped` : ''}</p>
    <div class="frow"><label>Weight unit <small class="muted">(${esc(p.unitSource)})</small></label><div class="seg sm"><button class="${p.unit === 'lb' ? 'on' : ''}" data-act="renphoUnit" data-u="lb">lb</button><button class="${p.unit === 'kg' ? 'on' : ''}" data-act="renphoUnit" data-u="kg">kg</button></div></div>
    <p class="muted sm">Columns: date “${esc(p.columns.date)}”, weight “${esc(p.columns.weight)}”${p.columns.bodyFat ? `, body fat “${esc(p.columns.bodyFat)}”` : ''}${p.columns.muscle ? `, muscle “${esc(p.columns.muscle)}”` : ''}.</p>
    <table class="ptable"><thead><tr><th>Date</th><th>Weight</th><th>BF %</th><th>Muscle</th></tr></thead><tbody>
    ${sample.map(r => r ? `<tr><td>${r.date}</td><td>${r.lb} lb</td><td>${r.bf ?? '—'}</td><td>${r.muscleLb != null ? r.muscleLb + ' lb' : '—'}</td></tr>` : '<tr><td colspan="4" class="muted">…</td></tr>').join('')}</tbody></table>
    ${hasComp ? `<label class="toggle"><input type="checkbox" data-change="renphoComp" ${R.comp ? 'checked' : ''}><span></span>Also import body fat % &amp; muscle mass</label>` : ''}
    ${conflicts ? `<p class="muted sm"><b>${conflicts}</b> day${conflicts > 1 ? 's' : ''} already have a weigh-in:</p><div class="seg"><button class="${R.mode === 'keep' ? 'on' : ''}" data-act="renphoMode" data-m="keep">Keep mine</button><button class="${R.mode === 'overwrite' ? 'on' : ''}" data-act="renphoMode" data-m="overwrite">Use Renpho</button></div>` : ''}
    <button class="btn primary xl" data-act="renphoImport">Import ${p.rows.length} day${p.rows.length > 1 ? 's' : ''}</button><button class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
}

function garminCutoff(since) { return since === 'all' ? null : ymd(addDays(new Date(), -Number(since))); }
function garminSheet() {
  const G = ui.garmin; G.plan = planImport(state, filterSince(G.parsed, garminCutoff(G.since)));
  const valid = new Set(G.plan.conflicts.map(c => c.key)); G.use = new Set([...G.use].filter(k => valid.has(k)));
  sheet(garminSheetHtml(G, G.plan, esc));
}
async function garminOpen(files) {
  toast('Reading Garmin files…');
  try { ui.garmin = { parsed: await parseGarminFiles(files), since: '90', use: new Set(), plan: null }; garminSheet(); }
  catch (err) { toast('Couldn’t read those files'); }
}

function cutStrengthCard() {
  const ids = [...new Set(currentWorkouts().flatMap(w => w.exercises.map(x => x.ex)))];
  const rows = ids.filter(id => ['weight', 'assisted'].includes(logKind(exercise(id)))).map(id => ({ id, st: exStats(id) })).filter(r => r.st.pts.length >= 2);
  const bw = [...state.bodyweight].sort((a, b) => a.date.localeCompare(b.date));
  const head = `<section class="card"><div class="row between"><h3>Strength on the cut</h3><span class="chip">e1RM ÷ bodyweight</span></div>
    <p class="muted sm">Holding your lifts while the scale drops is a win — relative strength (est. 1RM ÷ bodyweight) should climb.</p>`;
  if (!rows.length) return head + '<p class="muted">Log a lift twice to see the trend.</p></section>';
  let wins = 0;
  const lis = rows.map(({ id, st }) => {
    const f = st.pts[0], l = st.pts[st.pts.length - 1];
    const dE = (l.e1rm - f.e1rm) / f.e1rm * 100; const dR = f.rel && l.rel ? (l.rel - f.rel) / f.rel * 100 : null;
    if (dE > -2 && dR != null && dR >= 0) wins++;
    return `<li data-act="exHist" data-ex="${id}"><span class="grow"><b>${esc(exercise(id).name)}</b><small>${Math.round(f.e1rm)} → ${Math.round(l.e1rm)} lb e1RM</small></span>
      <span class="rel"><b>${l.rel ? l.rel.toFixed(2) : '—'}×</b><small class="${dR >= 0 ? 'okc' : 'accent'}">${dR == null ? '' : (dR >= 0 ? '+' : '') + dR.toFixed(1) + '%'}</small></span></li>`;
  }).join('');
  const lost = bw.length > 1 ? bw[0].lb - bw[bw.length - 1].lb : 0;
  return head + `${lost > 0 ? `<div class="banner win">💪 Down <b>${lost.toFixed(1)} lb</b> and ${wins}/${rows.length} lifts held or gained relative strength.</div>` : ''}<ul class="cutlist">${lis}</ul></section>`;
}

function calendar() {
  const m = ui.calMonth; const y = m.getFullYear(), mo = m.getMonth();
  const first = new Date(y, mo, 1); const start = mondayOf(first);
  const days = trainingDays();
  const lifts = new Set(doneSessions().map(s => s.date));
  const cardioDays = new Set(Object.entries(state.daily).filter(([, v]) => v && cardioDone(v.cardio)).map(([k]) => k));
  const dizzy = new Set([...state.dizzyEvents.map(e => ymd(new Date(e.ts))), ...Object.entries(state.daily).filter(([, v]) => v.dizzy === true).map(([k]) => k)]);
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i); const k = ymd(d);
    if (i >= 35 && d.getMonth() !== mo) break;
    const cls = [d.getMonth() !== mo ? 'out' : '', lifts.has(k) ? 'lift' : cardioDays.has(k) ? 'cdo' : days.has(k) ? 'cls' : '', k === ymd() ? 'today' : ''].join(' ');
    cells += d.getMonth() !== mo ? '<div class="cd out" aria-hidden="true"></div>' : `<div class="cd ${cls}" aria-label="${k}${lifts.has(k) ? ' lift' : cardioDays.has(k) ? ' cardio' : days.has(k) ? ' class' : ''}${dizzy.has(k) ? ' dizzy' : ''}">${d.getDate()}${dizzy.has(k) ? '<i class="dz"></i>' : ''}</div>`;
  }
  return `<section class="card"><div class="row between"><button class="icon" data-act="cal" data-n="-1">‹</button><h3>${m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3><button class="icon" data-act="cal" data-n="1">›</button></div>
    <div class="cal"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span>${cells}</div>
    <div class="legend"><span><i class="lg lift"></i>Lift</span><span><i class="lg cls"></i>Class</span>${FEATURES.cardio ? '<span><i class="lg cdo"></i>Cardio</span>' : ''}<span><i class="lg dzl"></i>Dizzy</span></div></section>`;
}

// =========================================================== GAINS MAP (v2.14.0)
function fmtGainScore(score, kind) {
  const n = Math.round(score);
  if (kind === 'timed') return `${n} s`;
  if (kind === 'reps') return `${n} reps`;
  return `${fmtNum(n)} lb`;
}
function fmtGainDate(d) {
  if (!d) return '';
  return parseYmd(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function viewGains() {
  const g = muscleGains(state.sessions, state.bodyweight, { period: ui.gainPeriod });
  const color = m => gainColor(g.muscles[m]);
  const labelFor = m => {
    const e = g.muscles[m];
    return e ? `${e.name}: ${e.status === 'nodata' ? 'Not enough data' : `${gainStatusLabel(e.status)} ${gainPctText(e.pct)}`}` : m;
  };
  const side = ui.gainView === 'back' ? 'back' : 'front';
  const sel = ui.gainMuscle && g.muscles[ui.gainMuscle] ? g.muscles[ui.gainMuscle] : null;

  let h = progSeg('gains') + `<header class="hero"><h1>Strength gains</h1><div class="muted">Where your logged lifts went up or down · deload &amp; bad-day sessions excluded.</div></header>`;
  h += `<div class="seg sm gain-periods">${GAIN_PERIODS.map(p => `<button class="${ui.gainPeriod === p.id ? 'on' : ''}" data-act="gainPeriod" data-p="${p.id}">${p.label}</button>`).join('')}</div>`;

  if (g.summary.measured > 0) {
    h += `<div class="gain-summary">
      <span class="gain-pill gain"><b>${g.summary.gained}</b> gained</span>
      <span class="gain-pill steady"><b>${g.summary.steady}</b> steady</span>
      <span class="gain-pill loss"><b>${g.summary.lost}</b> lost</span>
      <span class="gain-pill nodata"><b>${g.summary.nodata}</b> no data</span>
    </div>`;
  } else {
    h += `<section class="card gain-empty-note"><div class="muted sm">No muscle has 2+ qualifying sessions in this window yet. Log your lifts and the body map will light up with real gains and losses.</div></section>`;
  }

  h += `<section class="card gains-stage">
    <div class="seg sm gain-side">
      <button class="${side === 'front' ? 'on' : ''}" data-act="gainView" data-v="front">Front</button>
      <button class="${side === 'back' ? 'on' : ''}" data-act="gainView" data-v="back">Back</button>
    </div>
    <div class="body-canvas">${bodySvg(side, color, { label: false, cls: 'gains-svg', interactive: true, selected: ui.gainMuscle, act: 'gainMuscle', labelFor })}</div>
    <div class="legend">
      <span><i class="lg" style="background:#30d158"></i>Gained (+2%+)</span>
      <span><i class="lg" style="background:#5b8def"></i>Steady (±2%)</span>
      <span><i class="lg" style="background:#ff6b4a"></i>Lost (−2%+)</span>
      <span><i class="lg" style="background:#2e2e38;border:1px solid #4a4a58"></i>Not enough data</span>
    </div>
    <div class="muted sm center gain-hint">${sel ? 'Tap another muscle to compare.' : 'Tap any muscle on the figure or list below to see the lifts behind it.'}</div>
  </section>`;

  if (sel) {
    const badgeCls = sel.status;
    const pctStr = sel.status === 'nodata' ? 'Not enough data' : `${gainPctText(sel.pct)} · ${gainStatusLabel(sel.status)}`;
    const barW = sel.status === 'nodata' ? 0 : Math.min(100, Math.max(8, Math.round(Math.abs(sel.pct) * 8)));
    h += `<section class="card gain-detail" id="gainDetail">
      <div class="row between">
        <div><div class="eyebrow">Selected muscle</div><h2>${esc(sel.name)}</h2></div>
        <button class="icon" data-act="gainClose" aria-label="Close muscle detail">×</button>
      </div>
      <div class="row between gain-stat-row">
        <span class="gain-badge ${badgeCls}">${pctStr}</span>
        <span class="muted sm">${sel.status === 'nodata' ? g.label : `${sel.lifts.length} lift${sel.lifts.length === 1 ? '' : 's'} · ${sel.sessions} session${sel.sessions === 1 ? '' : 's'}`}</span>
      </div>`;
    if (sel.status !== 'nodata') {
      h += `<div class="gain-bar"><i style="width:${barW}%;background:${gainColor(sel)}"></i></div>`;
      h += `<ul class="gain-lifts">${sel.lifts.map(l => {
        const scoreLabel = l.kind === 'timed' || l.kind === 'reps' ? '' : 'e1RM ';
        const sess = `${l.sessions} ${l.sessions === 1 ? 'session' : 'sessions'}`;
        return `<li data-act="exHist" data-ex="${l.exId}">
          <div class="grow">
            <div class="row gap-sm"><b>${esc(l.name)}</b><span class="chip sm ${l.role === 'primary' ? 'accent' : ''}">${l.role === 'primary' ? 'Primary' : 'Secondary'}</span></div>
            <small class="muted gl-line">${scoreLabel}<span class="nowrap">${fmtGainScore(l.baseScore, l.kind)} → ${fmtGainScore(l.curScore, l.kind)}</span></small>
            <small class="muted gl-line gl-when"><span class="nowrap">${fmtGainDate(l.firstDate)} → ${fmtGainDate(l.lastDate)}</span> · <span class="nowrap">${sess}</span></small>
          </div>
          <b class="gain-pct ${l.status}">${gainPctText(l.pct)}</b>
        </li>`;
      }).join('')}</ul>
      <p class="muted sm">Tap any lift for its full chart and PR history.</p>`;
    } else if (sel.singleSessions > 0) {
      const names = sel.singleLifts.slice(0, 3).map(l => esc(l.name)).join(', ');
      h += `<p class="muted sm">Not enough data yet — only 1 qualifying session logged in ${g.label.toLowerCase()} (${names}). Log at least 1 more session to measure gains or losses.</p>`;
    } else {
      h += `<p class="muted sm">Not enough data yet — no qualifying logged sets for ${esc(sel.name)} in ${g.label.toLowerCase()}. Log at least 2 sessions to measure gains or losses.</p>`;
    }
    h += `</section>`;
  }

  const rank = { gain: 0, loss: 1, steady: 2, nodata: 3 };
  const rows = Object.values(g.muscles).sort((a, b) => {
    if (a.status === 'nodata' && b.status !== 'nodata') return 1;
    if (b.status === 'nodata' && a.status !== 'nodata') return -1;
    if (a.status === 'nodata' && b.status === 'nodata') return a.name.localeCompare(b.name);
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    return Math.abs(b.pct) - Math.abs(a.pct);
  });

  h += `<section class="card" id="gainList">
    <div class="row between"><h3>All muscles</h3><span class="chip">${g.label}</span></div>
    <ul class="gain-list">${rows.map(r => `<li class="${ui.gainMuscle === r.muscle ? 'sel' : ''}" data-act="gainMuscle" data-m="${r.muscle}">
      <span class="dot" style="background:${gainColor(r)}"></span>
      <span class="grow"><b>${esc(r.name)}</b><small>${r.status === 'nodata' ? (r.singleSessions ? '1 session — need 2+' : 'Not enough data') : `${r.lifts.length} lift${r.lifts.length === 1 ? '' : 's'} · ${gainStatusLabel(r.status)}`}</small></span>
      <b class="gain-pct ${r.status}">${r.status === 'nodata' ? '—' : gainPctText(r.pct)}</b>
    </li>`).join('')}</ul>
  </section>`;
  return h;
}

// =========================================================== RECOVERY
function viewRecovery() {
  const rec = recovery();
  const color = m => recColor(rec[m] ? rec[m].pct : null);
  const labelFor = m => { const r = rec[m]; return `${MUSCLES[m] || m}: ${r ? Math.round(r.pct * 100) : 100}% recovered`; };
  const mon = mondayOf(new Date()); const from = ymd(mon), to = ymd(addDays(mon, 6));
  const weekDone = setsPerMuscle(doneSessions(), from, to);
  const weekPlanned = plannedPerMuscle({ workouts: currentWorkouts() });
  const det = ui.recMuscle ? muscleRecoveryDetail(ui.recMuscle, { rec, weekDone, weekPlanned, exercises: EXERCISES, libOf: LIB_OF }) : null;
  const fSet = n => (n % 1 ? n.toFixed(1) : String(n));
  let h = progSeg('recovery') + `<header class="hero"><h1>Recovery</h1><div class="muted">Based on muscles trained and hours since (≈48 h small/secondary, 72 h big compound).</div></header>
    <section class="card bodies" id="recBodyCard">${bodySvg('front', color, { interactive: true, selected: ui.recMuscle, act: 'recMuscle', labelFor })}${bodySvg('back', color, { interactive: true, selected: ui.recMuscle, act: 'recMuscle', labelFor })}
    <div class="legend"><span><i class="lg" style="background:#ff3b30"></i>Fatigued</span><span><i class="lg" style="background:#ff8a00"></i>Recovering</span><span><i class="lg" style="background:#ffd60a"></i>Almost</span><span><i class="lg" style="background:#30d158"></i>Fresh</span></div>
    <p class="muted sm center rec-hint">Tap any muscle for details</p></section>`;
  if (det) {
    const exList = det.exercises.slice(0, 6);
    h += `<section class="card rec-detail" id="recDetail" data-muscle="${esc(det.id)}">
      <div class="row between"><div><div class="eyebrow accent">Muscle detail</div><h3>${esc(det.name)}</h3></div>
      <div class="row gap0"><span class="chip" style="background:${det.color}26;color:${det.color};border-color:${det.color}66">${det.pct}% · ${esc(det.status)}</span>
      <button type="button" class="icon" data-act="recMuscleClear" aria-label="Close muscle detail">✕</button></div></div>
      <div class="rec-meta"><div><small>Last trained</small><b>${esc(det.hoursText)}</b></div><div><small>This week</small><b>${fSet(det.done)} / ${fSet(det.planned)} sets</b></div></div>
      ${exList.length ? `<div class="eyebrow" style="margin-top:10px">LA Fitness exercises</div><div class="rec-exlist">${exList.map(e => `<button type="button" class="rec-ex" data-act="info" data-ex="${esc(e.id)}"><b>${esc(e.name)}</b><small>${esc(LIB_EQUIP[e.equip] || e.equipment || '')}</small></button>`).join('')}</div>` : ''}
      <button type="button" class="btn primary wide" data-act="recLibJump" data-g="${esc(det.libGroup)}" style="margin-top:10px">Open ${esc(det.name)} in Exercise Library →</button>
    </section>`;
  }
  if (FEATURES.cardio) {
    const mon = mondayOf(new Date()); const cs = cardioStats(state.daily, ymd(mon), ymd(addDays(mon, 6)));
    h += `<section class="card" id="cardioRecovery"><div class="row between"><h3>Cardio</h3><span class="chip">${cs.sessions ? `${cs.minutes} min this week` : 'none yet this week'}</span></div><p class="muted sm">Low-impact Zone 2 doesn't load your muscles, so it never lowers the recovery map. It does count as a training day.</p></section>`;
  }
  const nxt = upcomingWorkout();
  if (nxt) {
    const ms = [...new Set(nxt.exercises.flatMap(x => exercise(x.ex).primary))];
    const avg = ms.reduce((a, m) => a + (rec[m] ? rec[m].pct : 1), 0) / (ms.length || 1);
    h += `<section class="card"><div class="row between"><h3>Next: ${esc(nxt.name)}</h3><span class="chip ${avg >= 0.9 ? 'ok' : 'warn'}">${Math.round(avg * 100)}% ready</span></div>
      <div class="muted sm">Targets: ${ms.map(m => MUSCLES[m]).join(', ')}</div></section>`;
  }
  h += weeklySetsCard();
  const rows = Object.keys(MUSCLES).map(m => ({ m, r: rec[m] })).sort((a, b) => (a.r ? a.r.pct : 2) - (b.r ? b.r.pct : 2));
  h += `<section class="card"><h3>Muscles</h3><ul class="reclist">${rows.map(({ m, r }) => `<li class="rec-row ${ui.recMuscle === m ? 'sel' : ''}" data-act="recMuscle" data-m="${m}" role="button" tabindex="0"><span class="dot" style="background:${recColor(r ? r.pct : null)}"></span><span class="grow">${MUSCLES[m]}</span>
    <small>${r ? `${Math.round(r.hours)} h ago` : 'not trained recently'}</small><b>${r ? Math.round(r.pct * 100) : 100}%</b></li>`).join('')}</ul></section>`;
  return h;
}

function weeklySetsCard() {
  const mon = mondayOf(new Date()); const from = ymd(mon), to = ymd(addDays(mon, 6));
  const lastFrom = ymd(addDays(mon, -7)), lastTo = ymd(addDays(mon, -1));
  const rows = volumeRows(setsPerMuscle(doneSessions(), from, to), plannedPerMuscle({ workouts: currentWorkouts() }), setsPerMuscle(doneSessions(), lastFrom, lastTo));
  const f = n => (n % 1 ? n.toFixed(1) : String(n));
  return `<section class="card wsets"><div class="row between"><h3>Sets per muscle · this week</h3><span class="chip">Mon–Sun</span></div>
    <p class="muted sm">${COPY.volumeHint}</p>
    <ul class="vlist">${rows.map(r => `<li><span class="vname">${esc(r.name)}</span><span class="vbar"><i style="width:${r.planned ? Math.min(100, r.done / r.planned * 100) : 0}%"></i></span><b>${f(r.done)}<small>/${f(r.planned)}</small></b><small class="vlast">last wk ${f(r.last)}</small></li>`).join('')}</ul></section>`;
}

function upcomingWorkout() { return nextInRotation(); }

// =========================================================== DAILY
function viewDaily() {
  const k = ui.dailyDate; const d = day(k); const t = state.settings.targets;
  const dt = parseYmd(k); const sch = scheduleFor(dt);
  const isToday = k === ymd();
  let h = `<header class="hero"><div class="row between"><button class="icon" data-act="dday" data-n="-1" aria-label="Previous day">‹</button>
    <div class="center"><div class="eyebrow">${isToday ? 'Today' : WD_LONG[dt.getDay()]}</div><h1>${dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</h1></div>
    <button class="icon" data-act="dday" data-n="1" aria-label="Next day" ${isToday ? 'disabled' : ''}>›</button></div></header>`;
  syncDay(d);
  h += `<div class="daily-links">
    <button data-act="dailyJump" data-target="waterLog">Water <span>↘</span><b>${fmtNum(d.waterOz)} oz</b>${bar(d.waterOz, t.waterOz, '#68bfff')}</button>
    <button data-act="dailyJump" data-target="stepLog">Steps <span>↘</span><b>${fmtNum(d.steps)}</b>${bar(d.steps, t.steps, '#5ddcb2')}</button>
  </div>`;
  h += foodSummaryRow(d, t);
  h += proteinHero(k, d, t);
  h += `<section class="card"><div class="row between"><h3>Protein · last 7 days</h3><span class="muted sm">goal ${t.protein} g</span></div>${protein7(k)}</section>`;
  h += suppCard(k, d);
  h += injectionDailyCard();
  h += `<section class="card" id="waterLog" tabindex="-1"><div class="row between"><h3>Water</h3><span class="muted">${d.waterOz} / ${t.waterOz} oz · ${Math.round(d.waterOz / 8)} glasses</span></div>${bar(d.waterOz, t.waterOz, '#3aa0ff')}
    <div class="quick"><button class="btn" data-act="addW" data-n="8">+8 oz</button><button class="btn" data-act="addW" data-n="16">+16 oz</button><button class="btn" data-act="addW" data-n="24">+24 oz</button><button class="btn ghost sm" data-act="addW" data-n="-8">−8</button></div></section>`;
  h += `<section class="card" id="stepLog" tabindex="-1"><div class="row between"><h3>Steps</h3><span class="muted">${sch.type === 'steps' ? `Step walk · ${fmtNum(t.stepsMin)}–${fmtNum(t.stepsMax)}` : `goal ${fmtNum(t.steps)}`}</span></div>${bar(d.steps, t.steps, '#30d158')}
    <div class="quick"><input class="inp" type="number" inputmode="numeric" data-change="setSteps" value="${d.steps}" aria-label="Steps"><button class="btn" data-act="steps" data-n="1000">+1k</button><button class="btn" data-act="steps" data-n="2500">+2.5k</button></div></section>`;
  h += sleepDailyCard(k, d);
  h += garminDailyCard(state, k, esc);
  h += `<section class="card"><h3>Dizziness today?</h3><div class="seg"><button class="${d.dizzy === false ? 'on' : ''}" data-act="dz" data-v="no">No</button><button class="${d.dizzy === true ? 'on danger' : ''}" data-act="dz" data-v="yes">Yes</button></div>
    ${d.dizzy ? `<textarea class="inp" data-change="dzNote" aria-label="Dizziness note" rows="2" placeholder="When? What were you doing? Had you eaten?">${esc(d.dizzyNote)}</textarea>
    <p class="muted sm">${esc(COPY.dizzyKeeps)} Fainting, chest pain, or confusion → call 911.</p>` : ''}</section>`;
  return h;
}

function fmtTime(ts) { return ts ? new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '—'; }
function shortDate(dt) { return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); }


function syncDay(d) {
  if (!d) return;
  if (!Array.isArray(d.foodLog)) d.foodLog = [];
  if (!Array.isArray(d.proteinLog)) d.proteinLog = [];
  if (!d.foodLog.length) {
    const ids = new Set();
    for (const e of d.proteinLog) {
      if (!e?.id || ids.has(e.id) || e.fromFood || !(+e.g > 0)) continue;
      d.foodLog.push({
        id: e.id, ts: e.ts, meal: 'snacks', name: e.label || 'Protein',
        qty: 1, grams: 0, servingGrams: 0, servingLabel: `+${e.g} g`,
        kcal: Math.round((+e.g || 0) * 4), protein: +e.g || 0, fat: 0, carbs: 0,
        source: 'quick',
      });
      ids.add(e.id);
    }
    const usedK = d.foodLog.reduce((acc, e) => acc + (+e.kcal || 0), 0);
    const leftoverK = Math.max(0, Math.round((+d.kcal || 0) - usedK));
    if (leftoverK > 0) {
      d.foodLog.push({
        id: uid(), ts: null, meal: 'snacks', name: 'Logged calories',
        qty: 1, grams: 0, servingGrams: 0, servingLabel: `+${leftoverK} kcal`,
        kcal: leftoverK, protein: 0, fat: 0, carbs: 0, source: 'quick',
      });
    }
  }
  d.proteinLog = proteinEntriesFromFood(d);
  applySyncedTotals(d);
}
function addFoodEntry(d, entry) {
  if (!Array.isArray(d.foodLog)) d.foodLog = [];
  d.foodLog.push(entry);
  if (entry.source !== 'quick') state.recentFoods = rememberRecent(state.recentFoods, entry);
  syncDay(d);
}
function fmtQty(e) {
  if (e.grams && e.servingGrams && Math.abs(e.grams - e.servingGrams) > 0.5) return `${e.grams} ${unitOf(e)}`;
  if (e.qty && e.qty !== 1) return `${e.qty} × ${e.servingLabel || 'serving'}`;
  return e.servingLabel || `${e.grams || ''} g`;
}
function scanCta(meal, act = 'foodScan') {
  return `<button class="btn primary xl scan-cta" data-act="${act}" data-meal="${meal}">${SCAN_ICON}<span>Scan barcode</span></button>
    <p class="muted sm scan-note">Adds to ${mealLabel(meal)} — you can change the meal before logging.</p>`;
}
function foodSummaryRow(d, t) {
  const tot = syncedTotals(d);
  return `<button class="card slim food-sum" data-act="go" data-tab="food"><span class="eyebrow accent">Food</span>
    <span class="grow"><b>${fmtNum(tot.kcal)}</b> / ${fmtNum(t.kcal)} kcal · <b>${Math.round(tot.protein)}</b> / ${t.protein} g protein</span><span class="accent">›</span></button>`;
}
// =========================================================== SLEEP (v2.12.0, Garmin-style)
// Hours: what you typed on Daily wins, else Garmin. Score, resting HR and stage totals only ever come from Garmin.
function sleepDial(frac, color, big = true) {
  const r = 42, c = 2 * Math.PI * r, arc = c * 0.75, f = Math.max(0, Math.min(1, frac || 0));
  return `<svg class="dial${big ? '' : ' sm'}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${r}" fill="none" stroke="#24242c" stroke-width="${big ? 7 : 10}" stroke-linecap="round" stroke-dasharray="${arc} ${c}" transform="rotate(135 50 50)"/>${f > 0 ? `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="${big ? 7 : 10}" stroke-linecap="round" stroke-dasharray="${arc * f} ${c}" transform="rotate(135 50 50)"/>` : ''}</svg>`;
}
function sleepStepper(d) {
  return `<div class="stepper big"><button data-act="sleep" data-n="-0.5" aria-label="Sleep minus half hour">−</button><input type="number" inputmode="decimal" step="0.5" data-change="setSleep" aria-label="Sleep hours" value="${d.sleep ?? ''}" placeholder="—"><button data-act="sleep" data-n="0.5" aria-label="Sleep plus half hour">+</button></div>`;
}
function sleepSourceText(n) {
  if (n.source === 'garmin') return 'From Garmin';
  if (n.source === 'typed') return n.garminHours != null ? `Typed by you · Garmin had ${fmtHours(n.garminHours)}` : 'Typed by you';
  return '';
}
function sleepDailyCard(k, d) {
  const n = sleepNight(state, k);
  const mini = n.score != null ? `<div class="sd-mini">${sleepDial(n.score / 100, n.quality.color, false)}<b>${n.score}</b></div>` : '';
  return `<section class="card sleep-card" id="sleepCard"><div class="row between"><div><div class="eyebrow sleep-eye">Sleep</div><h3>${n.hours != null ? fmtHours(n.hours) : 'Hours last night'}${n.quality ? ` <span class="sq" style="color:${n.quality.color}">· ${n.quality.label}</span>` : ''}</h3></div>${mini}</div>
    ${sleepStepper(d)}${n.source ? `<p class="muted sm sd-src">${esc(sleepSourceText(n))}</p>` : ''}
    <button class="btn ghost wide" data-act="go" data-tab="sleep" id="sleepOpenDaily">Sleep details ›</button></section>`;
}
function sleepTodayRow() {
  const n = sleepNight(state, ymd());
  if (n.hours == null && n.score == null) return '';
  return `<button class="card slim sleep-row" data-act="sleepOpen" id="sleepToday"><span class="eyebrow sleep-eye">Sleep</span><span class="grow"><b>${n.hours != null ? fmtHours(n.hours) : '—'}</b>${n.score != null ? ` · score <b>${n.score}</b> <span style="color:${n.quality.color}">${n.quality.label}</span>` : ''}</span><span class="sleep-chev">›</span></button>`;
}
function viewSleep() {
  const k = ui.dailyDate; const dt = parseYmd(k); const isToday = k === ymd(); const d = day(k);
  const n = sleepNight(state, k); const list = sleepNights(state, k, 7); const sum = sleepSummary(list);
  let h = `<header class="hero sleep-hero"><div class="row between"><button class="icon" data-act="go" data-tab="daily" aria-label="Back to Daily">‹</button><div class="center"><h1>Sleep</h1></div><span class="icon ghost-ico" aria-hidden="true"></span></div>
    <div class="datebar"><button class="icon" data-act="dday" data-n="-1" aria-label="Previous night">‹</button><b id="sleepDate">${isToday ? 'Last night' : esc(dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</b><button class="icon" data-act="dday" data-n="1" aria-label="Next night" ${isToday ? 'disabled' : ''}>›</button></div></header>`;
  if (n.score != null) {
    h += `<section class="card sleep-score" id="sleepScore"><div class="dialwrap">${sleepDial(n.score / 100, n.quality.color)}<div class="dialnum"><b>${n.score}</b><small>/ 100</small><span>Sleep score</span></div></div>
      <div class="sleep-2col"><div><b style="color:${n.quality.color}">${n.quality.label}</b><small>Quality</small></div><div><b>${fmtHours(n.hours)}</b><small>Duration</small></div></div></section>`;
  } else if (n.hours != null) {
    const ok = n.hours >= SLEEP_GOAL.lo && n.hours <= SLEEP_GOAL.hi;
    h += `<section class="card sleep-score" id="sleepScore"><div class="dialwrap">${sleepDial(n.hours / SLEEP_GOAL.hi, ok ? '#56a8ff' : '#ffb020')}<div class="dialnum"><b class="hrs">${fmtHours(n.hours)}</b><span>Duration</span></div></div>
      <div class="sleep-2col"><div><b>${ok ? 'In range' : n.hours < SLEEP_GOAL.lo ? 'Short' : 'Long'}</b><small>Goal ${SLEEP_GOAL.lo}–${SLEEP_GOAL.hi} h</small></div><div><b>No score</b><small>Garmin sent none</small></div></div></section>`;
  } else {
    h += `<section class="card sleep-empty" id="sleepEmpty"><div class="moon" aria-hidden="true">☾</div><h2>No sleep data for this night</h2>
      <p class="muted sm">${FEATURES.garminAuto ? 'Garmin sleep shows up here after your watch syncs to the Garmin Connect app (Forge imports it twice a day). You can also type your hours below.' : 'Type your hours below, or import a Garmin export in Settings.'}</p></section>`;
  }
  h += `<section class="card"><div class="row between"><h3>Hours slept</h3><span class="muted sm">${esc(sleepSourceText(n))}</span></div>${sleepStepper(d)}</section>`;
  if (n.stages) {
    const st = n.stages;
    h += `<section class="card sleep-stages" id="sleepStages"><div class="row between"><h3>Sleep stages</h3><span class="muted sm">${fmtMin(st.totalMin)} in bed</span></div>
      <div class="stagebar" role="img" aria-label="${SLEEP_STAGES.map(([key, label]) => `${label} ${fmtMin(st[key])}`).join(', ')}">${SLEEP_STAGES.map(([key, , color]) => st[key] ? `<i style="flex:${st[key]};background:${color}"></i>` : '').join('')}</div>
      <ul class="stagelist">${SLEEP_STAGES.map(([key, label, color]) => `<li><span class="sdot" style="background:${color}"></span><span class="grow">${label}</span><b>${fmtMin(st[key])}</b><small>${Math.round(st.pct[key] * 100)}%</small></li>`).join('')}</ul>
      <p class="muted sm">Stage totals from Garmin. Awake time is not counted in hours slept.</p></section>`;
  }
  if (n.rhr != null) h += `<section class="card slim rhr-row"><span class="heart" aria-hidden="true">♥</span><span class="grow"><b>Resting heart rate</b><small>${sum.avgRhr != null ? `7-night avg ${sum.avgRhr} bpm` : ''}</small></span><span class="big">${n.rhr}<small> bpm</small></span></section>`;
  const maxH = 10;
  const cols = list.map(x => { const c = x.quality ? x.quality.color : '#56a8ff'; const hgt = x.hours != null ? Math.max(4, Math.min(100, x.hours / maxH * 100)) : 0; const dd = parseYmd(x.date);
    return `<button class="scol ${x.date === k ? 'on' : ''}" data-act="sleepDay" data-k="${x.date}" aria-label="${esc(dd.toLocaleDateString(undefined, { weekday: 'long' }))}: ${x.hours != null ? fmtHours(x.hours) : 'no data'}${x.score != null ? `, score ${x.score}` : ''}"><small class="sv">${x.score != null ? x.score : x.hours != null ? (Math.round(x.hours * 10) / 10) : ''}</small><span class="strack"><i style="height:${hgt}%;background:${c}"></i></span><small>${WD[dd.getDay()][0]}</small></button>`; }).join('');
  h += `<section class="card sleep-week" id="sleepWeek"><div class="row between"><h3>Last 7 nights</h3><span class="muted sm">bar = hours · number = score</span></div>
    <div class="sweek">${cols}</div>
    <div class="snap sleep-snap"><div><b>${sum.avgHours != null ? fmtHours(sum.avgHours) : '—'}</b><small>avg sleep</small></div><div><b>${sum.avgScore ?? '—'}</b><small>avg score</small></div><div><b>${sum.nights ? `${sum.under6}` : '—'}</b><small>nights under 6 h</small></div></div>
    ${sum.nights ? '' : '<p class="muted sm">No nights logged in this window yet.</p>'}</section>`;
  const last3 = list.slice(-3).filter(x => x.hours != null);
  if (periodized(new Date()) && (last3.filter(x => x.hours < 6).length >= 2 || (n.hours != null && n.hours < 5 && isToday))) h += `<div class="banner warn" id="sleepFlag"><b>Short sleep.</b> Under 6 h on 2 of the last 3 nights, or under 5 h last night, is one of your plan's early-deload signals. Answer the readiness check honestly before you lift.</div>`;
  return h;
}
// =========================================================== FOOD
function viewFood() {
  const k = ui.dailyDate; const d = day(k); const t = state.settings.targets;
  const dt = parseYmd(k); const isToday = k === ymd(); const meal = mealNow();
  syncDay(d);
  let h = `<header class="hero food-hero"><div class="row between"><button class="icon" data-act="dday" data-n="-1" aria-label="Previous day">‹</button>
    <div class="center"><div class="eyebrow">Food · ${isToday ? 'Today' : WD_LONG[dt.getDay()]}</div><h1>${dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</h1></div>
    <button class="icon" data-act="dday" data-n="1" aria-label="Next day" ${isToday ? 'disabled' : ''}>›</button></div></header>`;
  h += macroDash(d, t);
  h += scanCta(meal);
  h += `<div class="quick food-top">
    <button class="btn" data-act="foodSearch" data-meal="${meal}">Search foods</button>
    <button class="btn" data-act="foodManual" data-meal="${meal}">Manual entry</button>
    <button class="btn" data-act="foodQuick">Quick add</button></div>`;
  h += savedMealsCard(meal);
  h += foodDayCard(k, d, t);
  h += recentSavedCard(meal);
  h += foodWeekCard(k, t);
  h += targetsCard(t);
  return h;
}
function savedMealsCard(defaultSlot) {
  const meals = state.savedMeals || [];
  const slot = ui.savedMealSlot || defaultSlot || 'snacks';
  const slotPills = `<div class="sm-slots" role="group" aria-label="Log saved meal to">${MEALS.map(([id, lbl]) => `<button type="button" class="chip ${slot === id ? 'accent' : ''}" data-act="foodMealSlot" data-meal="${id}" aria-pressed="${slot === id}">${esc(lbl)}</button>`).join('')}</div>`;
  const list = meals.length
    ? `<ul class="sm-list">${meals.map(m => {
        const mt = savedMealTotals(m);
        const sub = [`${Math.round(mt.kcal)} kcal`, mt.carbs ? `C ${Math.round(mt.carbs)}g` : '', mt.fat ? `F ${Math.round(mt.fat)}g` : ''].filter(Boolean).join(' · ');
        return `<li class="sm-item"><button type="button" class="sm-main" data-act="foodMealLog" data-id="${esc(m.id)}"><span class="grow"><b>${esc(m.name)}</b><small>${esc(sub)}</small></span><span class="sm-p">+${Math.round(mt.protein)} g P</span></button><button type="button" class="del sm-del" data-act="foodMealDelInline" data-id="${esc(m.id)}" aria-label="Delete saved meal ${esc(m.name)}">✕</button></li>`;
      }).join('')}</ul>`
    : `<p class="muted sm">Save your go-to high-protein combos (post-lift shake, usual bowls, breakfast) and log them in one tap toward your 210 g target.</p><button type="button" class="btn primary wide" data-act="foodMealNew">+ Save a go-to meal</button>`;
  return `<section class="card saved-meals" id="savedMealsCard"><div class="row between"><h3>Saved meals</h3><button type="button" class="btn sm" data-act="foodMealNew">+ Save meal</button></div>${meals.length ? slotPills : ''}${list}</section>`;
}

function foodMealNewSheet(fromSlot = null) {
  const d = day(ui.dailyDate);
  const slotItems = fromSlot ? (d.foodLog || []).filter(e => e.meal === fromSlot) : [];
  const slotLabel = fromSlot ? (MEALS.find(([id]) => id === fromSlot)?.[1] || fromSlot) : '';
  const allItems = d.foodLog || [];
  const mt = slotItems.length ? totals(slotItems) : null;
  ui.saveMealSlot = fromSlot || null;
  sheet(`<div class="eyebrow accent">Saved meals</div><h2>${fromSlot ? `Save ${esc(slotLabel)} as a meal` : 'Create a saved meal'}</h2>
    <div class="frow"><label>Meal name</label><input id="smName" class="inp" type="text" placeholder="e.g. Post-Lift Shake" value="${fromSlot ? esc(slotLabel + ' combo') : ''}" aria-label="Saved meal name"></div>
    ${fromSlot && slotItems.length ? `<p class="muted sm">${slotItems.length} item${slotItems.length === 1 ? '' : 's'} · <b>${Math.round(mt.protein)} g protein</b> · ${Math.round(mt.kcal)} kcal</p>
      <button type="button" class="btn primary xl" data-act="foodMealCreate" data-from="${esc(fromSlot)}">Save ${esc(slotLabel)} combo</button>` : `
    <div class="quick" style="margin:6px 0"><div class="grow"><label class="muted sm">Protein (g)</label><input id="smProt" class="inp" type="number" inputmode="numeric" placeholder="50" aria-label="Protein grams"></div>
      <div class="grow"><label class="muted sm">Calories (kcal)</label><input id="smKcal" class="inp" type="number" inputmode="numeric" placeholder="260" aria-label="Calories"></div></div>
    <div class="quick" style="margin:6px 0"><div class="grow"><label class="muted sm">Carbs (g, opt)</label><input id="smCarbs" class="inp" type="number" inputmode="numeric" placeholder="0" aria-label="Carbs grams"></div>
      <div class="grow"><label class="muted sm">Fat (g, opt)</label><input id="smFat" class="inp" type="number" inputmode="numeric" placeholder="0" aria-label="Fat grams"></div></div>
    <button type="button" class="btn primary xl" data-act="foodMealCreate">Save meal</button>
    ${allItems.length ? `<button type="button" class="btn wide" data-act="foodMealSave">Or save today's logged foods (${allItems.length})</button>` : ''}`}
    <button type="button" class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
}

function recentSavedCard(meal) {
  const fav = (state.favorites || []).slice(0, 8), rec = (state.recentFoods || []).slice(0, 8);
  const pool = [...rec, ...fav]; ui.foodIndex = { ...(ui.foodIndex || {}), ...Object.fromEntries(pool.map(f => [f.id || f.foodId, f])) };
  const meals = state.savedMeals || [];
  if (!fav.length && !rec.length && !meals.length) return `<section class="card"><h3>Recent &amp; saved</h3><p class="muted sm">Foods you log show up here for one-tap logging. Tap ☆ on a food to save it.</p></section>`;
  return `<section class="card recent-saved"><h3>Recent &amp; saved</h3>
    ${fav.length ? `<div class="eyebrow">Saved foods</div><ul class="picker food-pick">${fav.map(f => foodItem(f, meal)).join('')}</ul>` : ''}
    ${rec.length ? `<div class="eyebrow">Recent</div><ul class="picker food-pick">${rec.map(f => foodItem(f, meal)).join('')}</ul>` : ''}
    ${meals.length ? `<button class="btn ghost wide" data-act="foodMeals">Saved meals (${meals.length})</button>` : ''}</section>`;
}
function targetsCard(t) {
  let h = '';
  h += `<section class="card targets"><div class="eyebrow accent">${COPY.targetsEyebrow}</div><div class="macros">
    <div><b>${fmtNum(t.kcal)}</b><small>kcal</small></div><div><b>${t.protein}g</b><small>protein</small></div><div><b>~${t.fat}g</b><small>fat</small></div><div><b>~${t.carbs}g</b><small>carbs</small></div></div>
    <p class="muted sm"><b>${fmtNum(t.kcal)} kcal is your floor</b> — go to 2,000 if you get dizzy or your lifts stall. Protein first at every meal to hold onto muscle. ${COPY.appetiteHint}</p>
    ${nutritionCues()}</section>`;
  return h;
}
// v2.12.0 MacroFactor-style colors: calories blue, protein red, fat yellow, carbs green
const MACRO_C = { kcal: '#4f8cff', protein: '#ff5a5f', fat: '#ffc53d', carbs: '#3ecf8e' };
function macroChips(x) { return `<span class="mm"><i style="color:${MACRO_C.protein}">P</i> ${Math.round(x.protein)}</span><span class="mm"><i style="color:${MACRO_C.fat}">F</i> ${Math.round(x.fat)}</span><span class="mm"><i style="color:${MACRO_C.carbs}">C</i> ${Math.round(x.carbs)}</span>`; }
function macroDash(d, t) {
  const tot = syncedTotals(d); const rem = remaining(tot, t);
  const col = (key, lbl, have, goal, left, unit) => { const p = Math.max(0, Math.min(100, have / (goal || 1) * 100)); const over = left < 0;
    return `<div class="mcol" data-macro="${key}"><small class="ml">${lbl}</small><span class="mcap" aria-hidden="true" style="--fill:${p}%;--tone:${MACRO_C[key]}"><i>${Math.round(have / (goal || 1) * 100)}%</i></span>
      <b>${fmtNum(Math.round(have))}</b><small class="mt">/ ${fmtNum(goal)}${unit}</small><small class="mleft ${over ? 'over' : ''}">${over ? `${fmtNum(Math.abs(Math.round(left)))}${unit} over` : `${fmtNum(Math.round(left))}${unit} left`}</small></div>`; };
  return `<section class="card mf-dash" id="macroDash" aria-label="Today's macros vs targets"><div class="row between"><span class="lbl">Nutrition</span><span class="muted sm">${tot.n} item${tot.n === 1 ? '' : 's'} logged</span></div>
    <div class="mgrid">${col('kcal', 'Calories', tot.kcal, t.kcal, rem.kcal, '')}${col('protein', 'Protein', tot.protein, t.protein, rem.protein, ' g')}${col('fat', 'Fat', tot.fat, t.fat, rem.fat, ' g')}${col('carbs', 'Carbs', tot.carbs, t.carbs, rem.carbs, ' g')}</div></section>`;
}
function dayFoodTotals(dd) {
  if (!dd) return { kcal: 0, protein: 0 };
  const st = syncedTotals(dd);
  return { kcal: Math.max(st.kcal || 0, +dd.kcal || 0), protein: Math.max(st.protein || 0, +dd.protein || 0) };
}
function foodWeekCard(k, t) {
  const end = parseYmd(k); const rows = [];
  for (let i = 6; i >= 0; i--) { const dt = addDays(end, -i); const key = ymd(dt); rows.push({ key, dt, ...dayFoodTotals(state.daily[key]) }); }
  const logged = rows.filter(r => r.kcal > 0 || r.protein > 0);
  const avgK = logged.length ? Math.round(logged.reduce((a, r) => a + r.kcal, 0) / logged.length) : null;
  const avgP = logged.length ? Math.round(logged.reduce((a, r) => a + r.protein, 0) / logged.length) : null;
  const hitP = rows.filter(r => r.protein >= t.protein).length;
  const max = Math.max(t.kcal * 1.25, ...rows.map(r => r.kcal));
  const cols = rows.map(r => `<div class="wcol ${r.key === k ? 'on' : ''}"><small class="wv">${r.kcal ? fmtNum(Math.round(r.kcal)) : ''}</small><span class="wtrack"><i style="height:${Math.min(100, r.kcal / max * 100)}%;background:${r.kcal > t.kcal * 1.05 ? '#ffb020' : MACRO_C.kcal}"></i></span><span class="pdot ${r.protein >= t.protein ? 'hit' : r.protein > 0 ? 'part' : ''}" title="Protein ${Math.round(r.protein)} g"></span><small>${WD[r.dt.getDay()][0]}</small></div>`).join('');
  return `<section class="card mf-week" id="foodWeek"><div class="row between"><h3>This week</h3><span class="muted sm">last 7 days</span></div>
    <div class="wchart">${cols}</div>
    <div class="snap"><div><b>${avgK != null ? fmtNum(avgK) : '—'}</b><small>avg kcal</small></div><div><b>${avgP != null ? avgP + ' g' : '—'}</b><small>avg protein</small></div><div><b>${hitP}/7</b><small>protein goal days</small></div></div>
    <p class="muted sm wlegend"><span class="pdot hit"></span> protein goal hit · bar = calories (orange = over ${fmtNum(t.kcal)})</p></section>`;
}
function foodDayCard(k, d, t) {
  let h = `<section class="card food-day"><div class="row between"><h3>Food log</h3><div class="row gap0"><button class="btn sm" data-act="foodCopyY">Copy yesterday</button><button class="btn ghost sm" data-act="foodMeals">Saved meals</button></div></div>
    <div class="quick kq"><span class="lbl">Quick kcal</span><button class="btn sm" data-act="addK" data-n="100">+100</button><button class="btn sm" data-act="addK" data-n="250">+250</button><button class="btn sm" data-act="addK" data-n="500">+500</button></div>`;
  for (const [id, label] of MEALS) {
    const items = (d.foodLog || []).filter(e => e.meal === id);
    const mt = totals(items);
    const first = items.map(e => e.ts).filter(Boolean).sort()[0];
    h += `<div class="meal" data-meal="${id}"><div class="row between mhead"><div><h3>${label}</h3>${first ? `<small class="muted">${fmtTime(first)}</small>` : ''}</div><small class="msum">${items.length ? `<b>${fmtNum(Math.round(mt.kcal))} kcal</b> ${macroChips(mt)}` : '<span class="muted">Nothing logged</span>'}</small></div>
      <ul class="flog">${items.map(foodRow).join('')}</ul>
      <div class="row gap0 madd-row"><button class="btn ghost grow madd" data-act="foodSearch" data-meal="${id}">+ Add</button>${items.length ? `<button class="btn ghost sm" data-act="foodMealSaveSlot" data-meal="${id}">Save as meal</button>` : ''}</div></div>`;
  }
  return h + '</section>';
}
function foodRow(e) {
  const fav = isFavorite(state.favorites, e);
  return `<li class="food-entry swipe" data-swipe="delFood" data-id="${e.id}"><button class="grow food-main" data-act="foodEdit" data-id="${e.id}"><b>${esc(e.name)}</b><small>${fmtQty(e)} · ${e.kcal} kcal · ${macroChips(e)}${checkFood(entryPerServing(e)).length ? ' · <span class="warn-text">⚠ check numbers</span>' : ''}</small></button>
    <button class="icon ${fav ? 'on' : ''}" data-act="foodFav" data-id="${e.id}" aria-label="${fav ? 'Unfavorite' : 'Favorite'}">★</button>
    <button class="del" data-act="delFood" data-id="${e.id}" data-act-alias="delP" aria-label="Delete entry">✕</button></li>`;
}

function foodItem(f, meal) {
  const id = f.id || f.foodId || '';
  return `<li data-act="foodPick" data-id="${esc(id)}" data-meal="${meal}" data-src="${esc(f.source || 'builtin')}"><b>${esc(f.name)}</b><small>${esc(f.servingLabel || '')} · ${Math.round(f.kcal)} kcal · P ${Math.round(f.protein)}</small></li>`;
}

async function foodSearchSheet(meal, { q = '', results = null, needsSignal = false, searching = false } = {}) {
  ui.food = { ...(ui.food || {}), meal, q, results, needsSignal, searching };
  const rec = state.recentFoods || [];
  const fav = state.favorites || [];
  const builtinBlock = (results && q) ? [] : null;
  let list = '';
  if (searching) list = '<p class="muted">Searching…</p>';
  else if (results) {
    if (needsSignal) list += `<div class="banner warn">Needs signal — showing foods on this phone.</div>`;
    list += results.length ? `<ul class="picker food-pick">${results.map(f => foodItem(f, meal)).join('')}</ul>` : '<p class="muted">No matches. Try a shorter name, or log it manually.</p>';
  } else {
    if (fav.length) list += `<h3>Favorites</h3><ul class="picker food-pick">${fav.map(f => foodItem(f, meal)).join('')}</ul>`;
    if (rec.length) list += `<h3>Recents</h3><ul class="picker food-pick">${rec.map(f => foodItem(f, meal)).join('')}</ul>`;
    list += `<h3>Common foods</h3><ul class="picker food-pick">${BUILTIN_FOODS.map(f => foodItem(f, meal)).join('')}</ul>`;
  }
  const pool = [...(results || []), ...(state.recentFoods || []), ...(state.favorites || []), ...BUILTIN_FOODS];
  ui.foodIndex = Object.fromEntries(pool.map(f => [f.id || f.foodId, f]));
  const mealLabel = (MEALS.find(([id]) => id === meal) || [meal, 'Meal'])[1];
  sheet(`<div class="eyebrow accent">Add food</div><h2>${esc(mealLabel)}</h2>
    <div class="row gap"><input id="foodQ" class="inp grow" type="search" placeholder="Search foods" value="${esc(q)}" aria-label="Search foods" enterkeyhint="search">
      <button class="btn primary" data-act="foodDoSearch">Search</button></div>
    <div class="quick"><button class="btn" data-act="foodScan" data-meal="${meal}">Scan barcode</button><button class="btn ghost" data-act="foodManual" data-meal="${meal}">Manual entry</button></div>
    ${list}
    <button class="btn ghost wide" data-act="closeSheet">Close</button>`);
  const inp = $('#foodQ');
  if (inp) {
    inp.focus();
    inp.setSelectionRange?.(q.length, q.length);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); actions.foodDoSearch(); } });
  }
}

function foodPickFromUi(id, src) {
  const pool = [...(ui.food?.results || []), ...(state.recentFoods || []), ...(state.favorites || [])];
  let f = pool.find(x => (x.id || x.foodId) === id);
  if (!f) f = BUILTIN_BY_ID[id];
  return f;
}

/** A logged entry → its numbers for one serving (what the label shows). */
function entryPerServing(e) {
  const sg = +e.servingGrams || +e.grams || 100, g = +e.grams || sg;
  const k = g ? sg / g : 1;
  return { name: e.name, id: e.foodId || e.id, foodId: e.foodId, source: e.source, barcode: e.barcode, servingLabel: e.servingLabel, servingGrams: sg, unit: unitOf(e),
    kcal: Math.round((+e.kcal || 0) * k), protein: r1((+e.protein || 0) * k), fat: r1((+e.fat || 0) * k), carbs: r1((+e.carbs || 0) * k), ...(e.fiber != null ? { fiber: r1(+e.fiber * k) } : {}) };
}
function r1(n) { return Math.round((+n || 0) * 10) / 10; }
function sourceText(f) {
  if (f.sourceNote) return f.sourceNote;
  return ({ mine: 'Your numbers', verified: 'Checked against the label', off: 'Open Food Facts', usda: 'USDA FoodData Central', builtin: 'Forge basics', manual: 'Entered from the label', quick: 'Quick add' })[f.source] || f.source || '';
}
const macroLine = f => `${Math.round(+f.kcal || 0)} kcal · P ${r1(f.protein)} · C ${r1(f.carbs)} · F ${r1(f.fat)}`;

function foodEntrySheet(meal, food, { existing = null } = {}) {
  const base = existing ? { ...food, name: existing.name, foodId: existing.foodId, source: existing.source, barcode: existing.barcode, id: food?.id } : food;
  base.unit = unitOf(base);
  const trusted = base.source === 'mine' || base.source === 'verified';
  const issues = trusted ? [] : (Array.isArray(base.issues) ? base.issues : checkFood(base));
  const grams0 = existing ? existing.grams : (base.servingGrams || 100);
  const qty0 = existing ? existing.qty : 1;
  const u = base.unit;
  ui.foodPick = { meal, food: base, existing, issues };
  const alt = base.alt;
  sheet(`<div class="eyebrow accent">${existing ? 'Edit food' : 'Log food'}</div><h2>${esc(base.name)}</h2>
    <p class="muted sm">${esc(base.servingLabel || '')}${base.barcode ? ` · ${esc(base.barcode)}` : ''}</p>
    <p class="src-line ${trusted || base.checked ? 'ok' : ''}" id="fSrc">Source: ${esc(sourceText(base))}</p>
    ${issues.length ? `<div class="food-warn" id="fWarn" role="alert"><b>These numbers look off — check the label</b>
      <ul>${issues.map(i => `<li>${esc(i.text)}</li>`).join('')}</ul>
      <button class="btn primary wide" data-act="foodEditNutri">Edit numbers</button>
      ${alt ? `<button class="btn wide" data-act="foodUseAlt">Use ${esc(alt.source === 'usda' ? 'USDA' : 'Open Food Facts')}: ${esc(macroLine(alt))} per ${esc(alt.servingLabel || '')}</button>` : ''}</div>` : ''}
    <div class="perserv" id="fPer"><div class="lbl">Per serving · ${esc(base.servingLabel || ((base.servingGrams || 100) + ' ' + u))}</div>
      <div class="macros"><div><small>kcal</small><b>${Math.round(+base.kcal || 0)}</b></div><div><small>Protein</small><b>${+(+base.protein || 0).toFixed(1)} g</b></div><div><small>Carbs</small><b>${+(+base.carbs || 0).toFixed(1)} g</b></div><div><small>Fat</small><b>${+(+base.fat || 0).toFixed(1)} g</b></div></div></div>
    <div class="frow"><label>Meal</label><select id="fMeal" class="inp" aria-label="Meal">${MEALS.map(([id, l]) => `<option value="${id}" ${id === meal ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="frow"><label>Servings</label><div class="qstep"><button class="icon" data-act="fQtyStep" data-d="-0.5" aria-label="Half serving less">−</button><input id="fQty" class="inp num" type="number" inputmode="decimal" step="any" min="0" value="${qty0}" aria-label="Servings"><button class="icon" data-act="fQtyStep" data-d="0.5" aria-label="Half serving more">+</button></div></div>
    <div class="frow"><label>${u === 'ml' ? 'Amount (ml)' : 'Grams'}</label><input id="fGrams" class="inp num" type="number" inputmode="decimal" step="any" min="0" value="${grams0}" aria-label="${u === 'ml' ? 'Millilitres' : 'Grams'}"><span class="unit">${u}</span></div>
    <div class="lbl">You’ll log</div><div class="macros rem" id="fPreview"></div>
    ${issues.length && !existing
      ? `<button class="btn xl" data-act="foodLog" data-confirm="1" id="fLogBtn">I checked the label — log these numbers</button>`
      : `<button class="btn primary xl" data-act="foodLog" id="fLogBtn">${existing ? 'Save' : 'Log food'}</button>`}
    ${issues.length ? '' : `<button class="btn ghost wide" data-act="foodEditNutri">Edit numbers</button>`}
    <button class="btn ghost wide" data-act="foodFavPick">${isFavorite(state.favorites, base) ? 'Remove favorite' : 'Save favorite'}</button>
    ${existing ? '<button class="btn danger wide" data-act="delFood" data-id="' + existing.id + '">Delete</button>' : ''}
    <button class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
  const prev = () => {
    const el = $('#fPreview'); if (!el) return;
    const s = scaleFood(base, { grams: parseFloat($('#fGrams')?.value) || 0 });
    el.innerHTML = `<div><small>kcal</small><b>${s.kcal}</b></div><div><small>P</small><b>${s.protein} g</b></div><div><small>F</small><b>${s.fat} g</b></div><div><small>C</small><b>${s.carbs} g</b></div>`;
  };
  const syncQty = from => {
    const sg = base.servingGrams || 100;
    if (from === 'qty') { const q = parseFloat($('#fQty').value); if (q >= 0) $('#fGrams').value = +(q * sg).toFixed(1); }
    else { const g = parseFloat($('#fGrams').value); if (g >= 0) $('#fQty').value = +(g / sg).toFixed(2); }
    prev();
  };
  $('#fQty')?.addEventListener('input', () => syncQty('qty'));
  $('#fGrams')?.addEventListener('input', () => syncQty('grams'));
  prev();
}

/** Edit a food's label numbers (per serving). Saved as his own food for the barcode, so the next scan uses them. */
function foodNutriSheet() {
  const pick = ui.foodPick; if (!pick) return;
  const f = pick.food; const u = unitOf(f);
  const v = n => (n == null || n === '' ? '' : r1(n));
  sheet(`<div class="eyebrow accent">Edit numbers</div><h2>Match the label</h2>
    <p class="muted sm">Type what the Nutrition Facts panel says for <b>one serving</b>.${f.barcode ? ' Forge uses your numbers every time you scan this barcode.' : ''}</p>
    <input id="nName" class="inp" type="text" value="${esc(f.name || '')}" aria-label="Food name" placeholder="Food name">
    <div class="frow"><label>Serving</label><input id="nServ" class="inp" type="text" value="${esc(f.servingLabel || '')}" aria-label="Serving name" placeholder="1 can"></div>
    <div class="frow"><label>Size</label><input id="nSize" class="inp num" type="number" inputmode="decimal" step="any" min="0" value="${v(f.servingGrams || 100)}" aria-label="Serving size"><select id="nUnit" class="inp unitsel" aria-label="Unit"><option value="g" ${u === 'g' ? 'selected' : ''}>g</option><option value="ml" ${u === 'ml' ? 'selected' : ''}>ml</option></select></div>
    <div class="frow"><label>Calories</label><input id="nKcal" class="inp num" type="number" inputmode="decimal" step="any" min="0" value="${v(Math.round(+f.kcal || 0))}" aria-label="Calories per serving"></div>
    <div class="frow"><label>Protein (g)</label><input id="nP" class="inp num" type="number" inputmode="decimal" step="any" min="0" value="${v(f.protein)}" aria-label="Protein per serving"></div>
    <div class="frow"><label>Carbs (g)</label><input id="nC" class="inp num" type="number" inputmode="decimal" step="any" min="0" value="${v(f.carbs)}" aria-label="Carbs per serving"></div>
    <div class="frow"><label>Fat (g)</label><input id="nF" class="inp num" type="number" inputmode="decimal" step="any" min="0" value="${v(f.fat)}" aria-label="Fat per serving"></div>
    <p class="lookup-msg warn" id="nCheck" role="status" hidden></p>
    <button class="btn primary xl" data-act="foodNutriSave">Save my numbers</button>
    <button class="btn ghost wide" data-act="foodNutriBack">Back</button>`);
  const live = () => {
    const m = $('#nCheck'); if (!m) return;
    const probs = checkFood(nutriForm());
    m.hidden = !probs.length; m.textContent = probs.length ? 'Still looks off: ' + probs.map(p => p.text).join(' ') : '';
  };
  for (const id of ['nSize', 'nUnit', 'nKcal', 'nP', 'nC', 'nF']) $('#' + id)?.addEventListener('input', live);
  live();
}
function nutriForm() {
  const n = id => { const x = parseFloat($('#' + id)?.value); return Number.isFinite(x) && x >= 0 ? x : 0; };
  const size = n('nSize') || 100, unit = $('#nUnit')?.value === 'ml' ? 'ml' : 'g';
  const serv = ($('#nServ')?.value || '').trim();
  return { name: ($('#nName')?.value || '').trim(), servingLabel: serv ? (/\d\s*(g|ml)\b/i.test(serv) ? serv : `${serv} (${size} ${unit})`) : `${size} ${unit}`,
    servingGrams: size, unit, kcal: Math.round(n('nKcal')), protein: r1(n('nP')), carbs: r1(n('nC')), fat: r1(n('nF')) };
}
/** Save/replace his own food for this barcode; fix the same barcode in recents/favorites so old numbers don't come back. */
function saveMyFood(food) {
  const code = cleanBarcode(food.barcode || '');
  const my = { ...food, id: code ? 'my-' + code : (food.id && String(food.id).startsWith('my-') ? food.id : 'my-' + uid()), source: 'mine', barcode: code, qty: 1, grams: food.servingGrams, updatedAt: new Date().toISOString() };
  delete my.issues; delete my.alt; delete my.sourceNote; delete my.disagree; delete my.checked; delete my.missing;
  if (code || food.foodId) {
    const same = x => (code && x.barcode && barcodeVariants(x.barcode).some(v => barcodeVariants(code).includes(v))) || x.id === my.id;
    state.myFoods = [my, ...(state.myFoods || []).filter(x => !same(x))].slice(0, 200);
    const fix = list => (list || []).map(x => (same(x) ? { ...x, name: my.name, servingLabel: my.servingLabel, servingGrams: my.servingGrams, unit: my.unit, kcal: my.kcal, protein: my.protein, carbs: my.carbs, fat: my.fat, source: 'mine' } : x));
    state.recentFoods = fix(state.recentFoods); state.favorites = fix(state.favorites);
  }
  return my;
}

function foodQuickSheet() {
  sheet(`<div class="eyebrow accent">Quick add</div><h2>Calories &amp; macros</h2>
    <p class="muted sm">Log a chunk without a food name. Lands in Snacks.</p>
    <div class="frow"><label>Calories</label><input id="qKcal" class="inp num" type="number" inputmode="numeric" value="" placeholder="0" aria-label="Calories"></div>
    <div class="frow"><label>Protein (g)</label><input id="qP" class="inp num" type="number" inputmode="decimal" value="" placeholder="0" aria-label="Protein"></div>
    <div class="frow"><label>Fat (g)</label><input id="qF" class="inp num" type="number" inputmode="decimal" value="" placeholder="0" aria-label="Fat"></div>
    <div class="frow"><label>Carbs (g)</label><input id="qC" class="inp num" type="number" inputmode="decimal" value="" placeholder="0" aria-label="Carbs"></div>
    <input id="qName" class="inp" type="text" placeholder="Label (optional)" aria-label="Label" style="margin-top:8px">
    <button class="btn primary xl" data-act="foodQuickLog">Add</button>
    <button class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
}

function foodManualSheet(meal, barcode = '') {
  ui.food = { ...(ui.food || {}), meal, barcode };
  sheet(`<div class="eyebrow accent">${barcode ? `Barcode ${esc(barcode)}` : 'Manual entry'}</div><h2>Log a food</h2>
    <input id="mName" class="inp" type="text" placeholder="Food name" aria-label="Food name">
    <div class="frow"><label>Meal</label><select id="mMeal" class="inp">${MEALS.map(([id, l]) => `<option value="${id}" ${id === meal ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="frow"><label>Serving (g)</label><input id="mGrams" class="inp num" type="number" inputmode="decimal" value="100" aria-label="Serving grams"><span class="unit">g</span></div>
    <div class="frow"><label>Calories</label><input id="mKcal" class="inp num" type="number" inputmode="numeric" aria-label="Calories"></div>
    <div class="frow"><label>Protein (g)</label><input id="mP" class="inp num" type="number" inputmode="decimal" aria-label="Protein"></div>
    <div class="frow"><label>Fat (g)</label><input id="mF" class="inp num" type="number" inputmode="decimal" aria-label="Fat"></div>
    <div class="frow"><label>Carbs (g)</label><input id="mC" class="inp num" type="number" inputmode="decimal" aria-label="Carbs"></div>
    <p class="lookup-msg warn" id="mErr" role="status" hidden></p>
    <button class="btn primary xl" data-act="foodManualLog">Log food</button>
    <button class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
}

function foodMealsSheet() {
  const meals = state.savedMeals || [];
  sheet(`<div class="eyebrow accent">Saved meals</div><h2>Reuse a meal</h2>
    ${meals.length ? `<ul class="picker">${meals.map(m => `<li><div class="grow" data-act="foodMealApply" data-id="${m.id}"><b>${esc(m.name)}</b><small>${m.items.length} foods · ${m.items.reduce((a, i) => a + (+i.kcal || 0), 0)} kcal</small></div><button class="del" data-act="foodMealDel" data-id="${m.id}" aria-label="Delete meal">✕</button></li>`).join('')}</ul>` : '<p class="muted">No saved meals yet.</p>'}
    <p class="muted sm">Save today’s foods as a meal from the button below (uses what’s already logged today).</p>
    <button class="btn primary wide" data-act="foodMealSave">Save today’s foods as a meal</button>
    <button class="btn ghost wide" data-act="closeSheet">Close</button>`);
}

async function foodScanSheet(meal) {
  stopScan();
  ui.food = { ...(ui.food || {}), meal };
  const camOk = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  sheet(`<div class="eyebrow accent">Barcode</div><h2>Scan a food</h2>
    <div class="scanbox" id="scanBox">${camOk ? `<video id="scanVid" class="scan-vid" playsinline autoplay muted></video><div class="scan-frame" aria-hidden="true"><i></i></div>` : ''}</div>
    <p class="scan-status busy" id="scanMsg" role="status" aria-live="polite"><span class="spin" aria-hidden="true"></span><span class="t">${camOk ? 'Starting camera… tap Allow if asked.' : 'Live camera isn’t available here. Take a photo of the barcode, or type the number below.'}</span></p>
    <button class="btn wide" id="camPlay" data-act="scanPlay" hidden>Start camera</button>
    <div class="quick scan-fallbacks">
      <label class="btn primary wide" for="scanPhotoCam">Take a photo of the barcode</label>
      <label class="btn wide" for="scanPhotoLib">Choose a photo</label>
    </div>
    <input id="scanPhotoCam" type="file" accept="image/*" capture="environment" aria-label="Take a photo of the barcode" hidden>
    <input id="scanPhotoLib" type="file" accept="image/*" aria-label="Choose a barcode photo" hidden>
    <label class="lbl" for="barcodeIn">Or type the barcode</label>
    <div class="row gap"><input id="barcodeIn" class="inp grow" type="text" inputmode="numeric" pattern="[0-9]*" enterkeyhint="search" autocomplete="off" placeholder="e.g. 811620020398" aria-label="Barcode number">
      <button class="btn primary" id="lookupBtn" data-act="foodBarcodeGo">Look up</button></div>
    <p class="lookup-msg" id="lookupMsg" role="status" aria-live="polite" hidden></p>
    <p class="muted sm">Type all the digits under the bars, including the small first and last ones.</p>
    <button class="btn ghost wide" data-act="closeSheet">Close</button>`);
  ui.scanPaused = false;
  $('#barcodeIn')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); actions.foodBarcodeGo(); } });
  // Typing = manual mode: the camera must not overwrite what he's typing with a stray read.
  $('#barcodeIn')?.addEventListener('input', e => {
    if (!camOk || ui.scanPaused || !e.target.value) return;
    ui.scanPaused = true; scanSay('Camera paused while you type. Tap Look up when done.', 'hint');
    const b = $('#camPlay'); if (b) { b.hidden = false; b.textContent = 'Scan with camera instead'; }
  });
  bindScanPhoto();
  if (!camOk) { $('#scanBox')?.classList.add('off'); scanSay('Live camera isn’t available here. Take a photo of the barcode, or type the number below.', 'warn'); return; }
  const t0 = Date.now(); const token = (ui.scanToken = (ui.scanToken || 0) + 1);
  try {
    const vid = $('#scanVid'); if (!vid) return;
    const ctl = await startScanner(vid, {
      paused: () => ui.scanPaused || ui.lookingUp,
      onCode: code => {
        if (navigator.vibrate && state.settings.vibrate) navigator.vibrate(60);
        const inp = $('#barcodeIn'); if (inp) inp.value = code;
        scanSay(`Got ${code}`, 'ok');
        actions.foodBarcodeGo();
      },
      onStatus: ({ frames, live }) => {
        if (ui.scanToken !== token || !$('#scanMsg')) return;
        const secs = (Date.now() - t0) / 1000;
        if (!live) {
          if (secs > 5) { scanSay('The camera didn’t start. Tap Start camera, or type the number below.', 'warn'); const b = $('#camPlay'); if (b) b.hidden = false; }
          return;
        }
        if (ui.scanPaused) return;
        const b = $('#camPlay'); if (b) b.hidden = true;
        if (secs > 10) scanSay('Can’t read it yet. Hold the phone 6–8 inches away, fill the box with the bars, good light, steady. Or type the number below.', 'hint');
        else scanSay('Scanning… hold the barcode inside the box.', 'busy');
        $('#scanMsg').dataset.frames = String(frames);
      },
    });
    if (!$('#scanVid') || ui.scanToken !== token) { ctl.stop(); return; } // sheet closed while the camera was starting
    ui.scan = ctl;
    scanSay('Scanning… hold the barcode inside the box.', 'busy');
  } catch (err) {
    const e = cameraError(err, { secure: typeof isSecureContext === 'undefined' ? true : isSecureContext, ios: isIos() });
    ui.scanError = e.kind;
    $('#scanBox')?.classList.add('off');
    scanSay(e.text, 'warn'); const m = $('#scanMsg'); if (m) m.dataset.kind = e.kind;
  }
}
/** Camera status line above the number box. kind: busy (spinner) | ok | hint | warn */
function scanSay(text, kind = 'busy') {
  const m = $('#scanMsg'); if (!m) return;
  m.className = `scan-status ${kind}${kind === 'warn' ? ' warn-text' : ''}`;
  const t = m.querySelector('.t'); if (t) t.textContent = text; else m.textContent = text;
}
/** Lookup status right under the number box (where his eyes are while typing). */
function lookupSay(text, kind = 'warn') {
  const m = $('#lookupMsg'); if (!m) return;
  m.hidden = !text; m.className = `lookup-msg ${kind}`;
  m.innerHTML = kind === 'busy' ? `<span class="spin" aria-hidden="true"></span>${esc(text)}` : esc(text);
  if (text) m.scrollIntoView?.({ block: 'nearest' });
}

function stopScan() {
  if (!ui.scan) return;
  try { ui.scan.stop(); } catch { }
  ui.scan = null;
}
function bindScanPhoto() {
  for (const id of ['scanPhotoCam', 'scanPhotoLib']) {
    const el = $('#' + id); if (!el) continue;
    el.addEventListener('change', async ev => {
      const file = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!file) return;
      lookupSay('Reading the photo…', 'busy');
      scanSay('Reading the photo…', 'busy');
      try {
        const code = await decodeBarcodeImage(file, { onStatus: t => lookupSay(t, 'busy') });
        if (!code) { lookupSay('Couldn’t read a barcode in that photo. Try again closer, with more light, or type the number below.'); scanSay('Couldn’t read that photo. Try again, or type the number.', 'warn'); return; }
        const inp = $('#barcodeIn'); if (inp) inp.value = code;
        scanSay(`Got ${code}`, 'ok');
        lookupSay('');
        actions.foodBarcodeGo();
      } catch (err) {
        const msg = (err && err.message) || 'Couldn’t read that photo. Try again, or type the number below.';
        lookupSay(msg); scanSay(msg, 'warn');
      }
    });
  }
}

/** Barcode not in Open Food Facts (or no nutrition): quick-add, or type the label once so the next scan finds it. */
function foodNotFoundSheet(meal, code, why) {
  ui.food = { ...(ui.food || {}), meal, barcode: code };
  sheet(`<div class="eyebrow accent">Barcode ${esc(code)}</div><h2>${why === 'nonutrition' ? 'No nutrition facts yet' : 'Not found'}</h2>
    <p class="muted">Open Food Facts doesn’t have ${why === 'nonutrition' ? 'the nutrition for' : ''} this product. Add it from the label — Forge remembers the barcode for next time.</p>
    <button class="btn primary xl" data-act="foodManualBarcode" data-meal="${meal}">Enter from the label</button>
    <button class="btn wide" data-act="foodQuick">Quick add calories &amp; macros</button>
    <button class="btn ghost wide" data-act="foodScan" data-meal="${meal}">Scan again</button>
    <button class="btn ghost wide" data-act="closeSheet">Close</button>`);
}

function proteinHero(k, d, t) {
  const left = Math.max(0, t.protein - d.protein);
  const log = [...d.proteinLog].sort((a, b) => String(b.ts).localeCompare(String(a.ts)));
  return `<section class="card hero-card"><div class="row between"><div><div class="eyebrow accent">Protein</div><h2>${left ? `${left} g to go` : 'Goal hit 💪'}</h2></div><span class="chip">${d.proteinLog.length} entries</span></div>
    <div class="hero-ring">${ring(d.protein, t.protein, 'big')}<div class="hero-num"><b>${d.protein}</b><small>/ ${t.protein} g</small></div></div>
    <div class="quick"><button class="btn primary" data-act="addP" data-n="10">+10 g</button><button class="btn primary" data-act="addP" data-n="25">+25 g</button><button class="btn primary" data-act="addP" data-n="40">+40 g</button></div>
    ${state.quickFoods.length ? `<div class="foods">${state.quickFoods.map(f => `<button class="food" data-act="addFood" data-id="${f.id}"><b>${esc(f.name)}</b><small>+${f.g} g</small></button>`).join('')}</div>` : ''}
    <div class="row custom"><input id="pG" class="inp" type="number" inputmode="numeric" placeholder="g" aria-label="Custom grams"><input id="pLabel" class="inp" type="text" placeholder="label (e.g. chicken)" aria-label="Label"><button class="btn primary" data-act="addCustomP">Add</button></div>
    <ul class="plog">${log.length ? log.map(e => `<li class="swipe" data-swipe="delP" data-id="${e.id}"><span class="ptime">${fmtTime(e.ts)}</span><span class="grow">${esc(e.label || 'Protein')}</span><b>+${e.g} g</b><button class="del" data-act="delP" data-id="${e.id}" aria-label="Delete entry">✕</button></li>`).join('') : '<li class="muted empty">No entries yet — tap a button above.</li>'}</ul>
    ${log.length ? '<p class="muted sm hint">Swipe left or tap ✕ to delete an entry.</p>' : ''}</section>`;
}
function protein7(endKey) {
  const end = parseYmd(endKey); const bars = [];
  for (let i = 6; i >= 0; i--) { const dt = addDays(end, -i); const k = ymd(dt); const v = state.daily[k] ? state.daily[k].protein || 0 : 0; bars.push({ label: WD[dt.getDay()].slice(0, 2), value: v, highlight: i === 0 }); }
  const avg = Math.round(bars.reduce((a, b) => a + b.value, 0) / 7); const hit = bars.filter(b => b.value >= state.settings.targets.protein).length;
  return `${barChart(bars, { goal: state.settings.targets.protein })}<div class="muted sm">7-day avg <b class="accent">${avg} g</b> · goal hit ${hit}/7 days</div>`;
}
function suppCard(k, d) {
  const personalSched = !IS_TESTER && !DEMO_EDITION; // approved schedule: personal profile only
  const liftDay = (scheduleFor(parseYmd(k)) || {}).type === 'lift';
  const list = personalSched ? visibleSupplements(state.supplements, liftDay) : state.supplements;
  const injBlock = injectionSuppBlock(k, d);
  if (!list.length && !injBlock) return `<section class="card"><h3>Supplements</h3><p class="muted">No supplements set up.</p><button class="btn ghost" data-act="go" data-tab="settings">Add in Settings</button></section>`;
  const a = suppAdherence(k) || { n: 0, total: 0 };
  const groups = personalSched ? groupSupplements(list, SUPP_TIMINGS) : SUPP_TIMINGS.map(([tk, tl]) => [tl, list.filter(x => x.timing === tk)]).filter(([, xs]) => xs.length);
  const end = parseYmd(k); let hist = '';
  for (let i = 6; i >= 0; i--) { const dt = addDays(end, -i); const ad = suppAdherence(ymd(dt)); const p = ad ? ad.pct : 0;
    hist += `<div class="sh ${p >= 1 ? 'full' : p > 0 ? 'part' : ''} ${i === 0 ? 'cur' : ''}"><span>${WD[dt.getDay()][0]}</span><b>${Math.round(p * 100)}%</b></div>`; }
  const st = suppStreak();
  const item = x => { const ts = d.supps[x.id]; const amt = suppAmount(x); return `<button class="supp ${ts ? 'on' : ''}" data-act="supp" data-id="${x.id}">
      <span class="tick">${ts ? '✓' : ''}</span><span class="grow"><b>${esc(x.name)}</b>${amt || x.proteinG ? `<small>${esc(amt)}${x.proteinG ? `${amt ? ' · ' : ''}+${x.proteinG} g protein` : ''}</small>` : ''}${personalSched && x.note ? `<small class="snote">${esc(x.note)}</small>` : ''}</span><small class="stime">${ts ? fmtTime(ts) : 'tap when taken'}</small></button>`; };
  return `<section class="card" id="suppCard"><div class="row between"><div><div class="eyebrow accent">Supplements</div><h2>${a.n}/${a.total} taken</h2></div>${ring(a.n, a.total, 'sm', '#30d158')}</div>
    ${injBlock}
    ${groups.map(([tl, xs]) => `<div class="sgroup"><div class="lbl">${esc(tl)}</div>${xs.map(item).join('')}</div>`).join('')}
    ${personalSched && list.length ? `<p class="supp-remind">${esc(SUPP_REMINDER)}</p>` : ''}
    <div class="row between"><h3 class="mt">Last 7 days</h3><span class="chip">🔥 ${st}-day streak</span></div><div class="shist">${hist}</div>
    </section>`;
}
function bar(v, max, color) { const p = Math.min(100, (v / (max || 1)) * 100); return `<div class="bar"><i style="width:${p}%;${color ? `background:${color}` : ''}"></i></div>`; }
function ring(v, max, size = '', color = '#ff4d1a') {
  const r = 40, c = 2 * Math.PI * r, p = Math.min(1, v / (max || 1));
  const id = 'r' + Math.random().toString(36).slice(2, 7);
  return `<svg class="ring ${size}" viewBox="0 0 100 100"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color === '#ff4d1a' ? '#ff7a3d' : color}"/><stop offset="1" stop-color="${color}"/></linearGradient></defs>
    <circle cx="50" cy="50" r="${r}" stroke="#26262c" stroke-width="${size === 'big' ? 9 : 11}" fill="none"/>
    ${p > 0 ? `<circle cx="50" cy="50" r="${r}" stroke="url(#${id})" stroke-width="${size === 'big' ? 9 : 11}" fill="none" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 50 50)"/>` : ''}
    ${size === 'big' || size === 'mini' ? '' : `<text x="50" y="57" text-anchor="middle" font-size="22" font-weight="800" fill="#fff">${Math.round(p * 100)}%</text>`}</svg>`;
}

// =========================================================== SETTINGS
// v2.9.0: Settings in five collapsible groups. Open groups are remembered for this session.
const SETTINGS_GROUPS = [
  ['profile', '🎯', 'Profile & goals', 'Daily targets, goal weight, supplements, quick foods, wins'],
  ['plan', '🏋️', 'Plan & workouts', 'Your plan, weekly schedule, cycle, rest timer, bars, weight steps'],
  ['sync', '⌚', 'Garmin & imports', 'Garmin, Renpho import'],
  ['backup', '💾', 'Backup & data', 'Backup, export, import, repair, erase'],
  ['about', 'ℹ️', 'About', () => `Version ${APP_VERSION}, updates, safety`],
];
function settingsOpen(k) {
  // Automated test runs see every group open (they drive controls directly) unless a test asks for the real default.
  try { if (navigator.webdriver && localStorage.getItem('forge.settingsView') !== 'collapsed') return true; } catch {}
  return ui.setOpen.has(k);
}

function viewSettings() {
  const s = state.settings; const t = s.targets;
  const wopts = state.program.workouts;
  const schedOpt = (v) => [...wopts.map(w => [`lift:${w.id}`, `Lift — ${w.name}`]), ['steps', 'Step walk (6–8k)'], ...(FEATURES.cardio ? [['cardio', 'Cardio (Zone 2)']] : []), ['class', 'Class / other training'], ['rest', 'Rest']]
    .map(([val, lbl]) => `<option value="${val}" ${val === v ? 'selected' : ''}>${lbl}</option>`).join('');
  const order = [1, 2, 3, 4, 5, 6, 0];
  let h = `<header class="hero"><div class="row between"><h1>Settings${testerBadge()}</h1><span class="chip ver" id="appVer">${esc(EDITION_LABEL)} v${APP_VERSION}</span></div>
    </header>`;
  h += testerSettingsCards();
  const G = { profile: '', plan: '', sync: '', backup: '', about: `<section class="card" id="demoCard"><h3>Investor demo</h3>${isDemo()
    ? `<p class="muted sm">You're in the demo profile. Sync is paused. Exit to go back to your own data.</p><button class="btn primary wide" data-act="exitDemo">Exit demo</button>`
    : `<p class="muted sm">One tap opens a separate sample profile with 10 weeks of workouts, weigh-ins and food, so every chart looks full. Your real data is never touched and sync stays paused while it's open.</p><button class="btn wide" data-act="enterDemo" id="enterDemoBtn">Open demo profile</button>`}</section>` + `<section class="card"><h3>Updates</h3><div class="row update-actions"><button class="btn" data-act="checkUpdates" id="checkUpdatesBtn">Check for updates</button></div>
    <p class="muted sm" id="updateStatus">${esc(getUpdateStatus())}</p></section>` };
  G.plan += `<section class="card"><h3>Weekly schedule</h3><p class="muted sm">Swap lifts for grappling/strength classes any time — classes${FEATURES.cardio ? ' and completed cardio' : ''} count toward the streak.</p>
    ${order.map(i => { const x = s.schedule[i]; const v = x.type === 'lift' ? `lift:${x.workout}` : x.type; return `<div class="frow"><label>${WD_LONG[i]}</label><select class="inp" data-change="sched" data-d="${i}" aria-label="${WD_LONG[i]} plan">${schedOpt(v)}</select></div>`; }).join('')}
    <div class="frow"><label>Streak target (days/week)</label><input class="inp num" type="number" min="1" max="7" data-change="weeklyTarget" aria-label="Streak target days per week" value="${s.weeklyTarget}"></div></section>`;
  const pw = programWeek();
  const deloadOn = deloadStartYmd(s.cycleStart);
  const cycleNote = (pw.notStarted && !pw.early)
    ? (pw.startsOn && pw.daysToStart > 0
      ? `Plan starts ${esc(fmtStart(pw.startsOn))} (in ${pw.daysToStart} day${pw.daysToStart === 1 ? '' : 's'}). Or log a workout sooner — week 1 will start that day.`
      : `Week 1 starts with your first workout. We'll set this date to that day. Week ${state.program.deloadWeek} will be a deload, and the next Renpho rescan is 4 weeks later.`)
    : `Currently week ${pw.week} of ${pw.of}${pw.deload ? ' (deload)' : ''}. Week ${state.program.deloadWeek} deload starts ${esc(fmtStart(deloadOn))}.`;
  if (pw.periodized) {
    const q = pw.pos;
    G.plan += `<section class="card" id="cycleCard"><h3>12-month plan</h3><p class="muted sm">${esc(q.phaseKey)} ${esc(q.phaseName)} · week ${q.planWeek} of ${q.of} (wave ${q.wave}, week ${q.week})${pw.deload ? ' · deload' : ''}. ${pw.waitingFirst ? 'Week 1 starts with your first logged lift.' : `First lift ${esc(fmtStart(pw.startsOn))}. Next deload ${esc(fmtStart(q.deloadFrom))}–${esc(fmtStart(q.deloadTo))}.`} Weeks run Sunday–Saturday.</p>
    <button class="btn wide" data-act="planSheet">See all 5 phases</button>
    <label class="toggle" id="adaptiveToggle"><input type="checkbox" data-change="adaptive" ${adaptiveOn(s) ? 'checked' : ''}><span></span>Adaptive plan <small>${adaptiveOn(s) ? '(on: weights, reps, readiness trims and ramp-backs set from your logs, with a reason on each target)' : '(off: fixed plan, same weight as last time, plan reps)'}</small></label>
    <label class="toggle"><input type="checkbox" data-change="deloadEnabled" ${s.deloadEnabled ? 'checked' : ''}><span></span>Deload on week 6 of each wave</label>
    ${pw.waitingFirst ? '' : pw.early && s.earlyDeload ? `<p class="muted sm">Early deload on since ${esc(s.earlyDeload.from)} — ${esc(pw.reason || '')}</p><button class="btn ghost" data-act="endDeload">End early deload</button>`
      : pw.deload ? '' : `<p class="muted sm">Deload early if a day's first or second lift drops 2 sessions in a row, any dizziness is logged, or sleep is under 6 h on 2 of the last 3 nights (or under 5 h last night). After 7 days a new 6-week wave starts.</p><button class="btn" data-act="startDeload">Start deload now (7 days)</button>`}</section>`;
  } else
  G.plan += `<section class="card" id="cycleCard"><h3>Program cycle</h3><p class="muted sm">${cycleNote}</p>
    <div class="frow"><label>Week 1 started</label><input class="inp" type="date" data-change="cycleStart" aria-label="Program week 1 start date" value="${s.cycleStart}"></div>
    <label class="toggle" id="adaptiveToggle"><input type="checkbox" data-change="adaptive" ${adaptiveOn(s) ? 'checked' : ''}><span></span>Adaptive plan <small>${adaptiveOn(s) ? '(on: weights, reps, readiness trims and ramp-backs set from your logs, with a reason on each target)' : '(off: fixed plan, same weight as last time, plan reps)'}</small></label>
    <label class="toggle"><input type="checkbox" data-change="deloadEnabled" ${s.deloadEnabled ? 'checked' : ''}><span></span>Deload on week ${state.program.deloadWeek}</label>
    <button class="btn ghost" data-act="newCycle">Start new cycle this week</button>
    ${pw.early ? `<p class="muted sm">Early deload on since ${esc(s.earlyDeload.from)} — ${esc(pw.reason || '')}</p><button class="btn ghost" data-act="endDeload">End early deload</button>`
      : pw.deload ? '' : `<p class="muted sm">Deload early if a day's first or second lift drops 2 sessions in a row, any dizziness is logged, or sleep is under 6 h on 2 of the last 3 nights (or under 5 h last night).</p><button class="btn" data-act="startDeload">Start deload now (7 days)</button>`}</section>`;
  G.plan += `<section class="card"><h3>Rest timer</h3>
    <div class="frow"><label>First lift <b>${fmtSec(s.rest.first)}</b></label><input type="range" min="120" max="180" step="15" data-change="restFirst" aria-label="First lift rest seconds" value="${s.rest.first}"></div>
    <div class="frow"><label>Other lifts <b>${fmtSec(s.rest.other)}</b></label><input type="range" min="45" max="180" step="15" data-change="restOther" aria-label="Other lifts rest seconds" value="${s.rest.other}"></div>
    <div class="frow"><label>Superset moves <b>${fmtSec(s.rest.superset || 60)}</b></label><input type="range" min="30" max="120" step="15" data-change="restSuperset" aria-label="Superset rest seconds" value="${s.rest.superset || 60}"></div>
    <label class="toggle"><input type="checkbox" id="restChimeToggle" data-change="restChime" ${s.restChime !== false ? 'checked' : ''}><span></span>Rest timer chime</label>
    <label class="toggle"><input type="checkbox" data-change="vibrate" ${s.vibrate ? 'checked' : ''}><span></span>Vibrate at end</label>
    <label class="toggle"><input type="checkbox" data-change="voice" ${s.voice !== false ? 'checked' : ''}><span></span>Voice: “Rest over, next set”</label>
    <label class="toggle"><input type="checkbox" data-change="voiceWarn" ${s.voiceWarn !== false ? 'checked' : ''}><span></span>Voice: “10 seconds” warning</label>
    <label class="toggle"><input type="checkbox" data-change="restNotify" ${s.restNotify ? 'checked' : ''}><span></span>Notify me when rest ends if I leave the app</label>
    <p class="muted sm">Keeps the screen awake during a workout so the timer can speak and vibrate. If you switch apps, a phone notification tells you when rest is over.</p>
    <button class="btn ghost sm" data-act="testAlarm">Test alarm</button></section>`;
  G.plan += `<section class="card"><h3>Barbell / trap bar</h3><p class="muted sm">Used by the plate calculator on barbell lifts (LA Fitness plates: 45 / 35 / 25 / 10 / 5 / 2.5).</p>
    <div class="frow"><label>Olympic bar</label><input class="inp num" type="number" inputmode="decimal" step="any" data-change="barWeight" aria-label="Olympic bar weight" value="${s.barWeight ?? 45}"><span class="unit">lb</span></div>
    <div class="frow"><label>Trap / hex bar</label><input class="inp num" type="number" inputmode="decimal" step="any" data-change="trapBarWeight" aria-label="Trap bar weight" value="${s.trapBarWeight ?? 45}"><span class="unit">lb</span></div></section>`;
  const tf = [['kcal', 'Calories (kcal)'], ['protein', 'Protein (g)'], ['fat', 'Fat (g)'], ['carbs', 'Carbs (g)'], ['steps', 'Steps goal'], ['stepsMin', 'Steps-day min'], ['stepsMax', 'Steps-day max'], ['waterOz', 'Water (oz)']];
  G.profile += `<section class="card"><h3>Daily targets</h3>${tf.map(([k, l]) => `<div class="frow"><label>${l}</label><input class="inp num" type="number" inputmode="numeric" data-change="target" data-k="${k}" aria-label="${l}" value="${t[k]}"></div>`).join('')}
    <div class="frow"><label>Goal bodyweight (lb)</label><input class="inp num" type="number" data-change="goalWeight" aria-label="Goal bodyweight" value="${s.goalWeight}"></div></section>`;
  const incIds = [...new Set([...state.program.workouts.flatMap(w => w.exercises.map(x => x.ex)), ...doneSessions().flatMap(x => x.exercises.map(e => e.exId))])].filter(id => ['weight', 'assisted'].includes(logKind(exercise(id))));
  G.plan += `<section class="card"><h3>Weight steps</h3><p class="muted sm">Smallest jump your gym allows per exercise (± buttons and progression use it). Dumbbells are per hand: the +10 lb lower rule becomes +5/hand.</p>
    ${incIds.map(id => { const ex = exercise(id); return `<div class="frow"><label>${esc(ex.name)}<small class="muted"> · ${EQUIP_LABEL[equipOf(ex)] || ''}</small></label><input class="inp num" type="number" inputmode="decimal" step="any" min="0.5" data-change="inc" data-id="${id}" value="${incFor(id)}" aria-label="${esc(ex.name)} weight step"><span class="unit">lb</span></div>`; }).join('')}</section>`;
  G.plan = planSettingsCard() + G.plan;
  G.plan += `<section class="card"><h3>Program — ${esc(state.program.name)}</h3><p class="muted sm">Edit exercises, sets, and rep ranges. Default lives in <code>src/program.js</code>.${periodized(new Date()) ? ` These are the P1 lifts; P2–P5 lifts come from ${esc(COPY.coachName)}'s 12-month plan.` : ''}</p>
    ${state.program.workouts.map((w, wi) => `<div class="pw"><input class="inp title" data-change="wname" data-w="${wi}" aria-label="Workout name" value="${esc(w.name)}">
      ${w.exercises.map((x, xi) => `<div class="pslot"><select class="inp" data-change="pex" data-w="${wi}" data-x="${xi}" aria-label="${esc(w.name)} exercise ${xi + 1}">${EXERCISES.map(e => `<option value="${e.id}" ${e.id === x.ex ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
        <div class="row gap"><label class="mini-l">Sets<input class="inp num" type="number" min="1" max="6" data-change="psets" data-w="${wi}" data-x="${xi}" aria-label="Sets" value="${x.sets}"></label>
        <label class="mini-l">Reps<input class="inp num" type="number" data-change="plo" data-w="${wi}" data-x="${xi}" aria-label="Reps min" value="${x.reps[0]}"></label>–
        <label class="mini-l"><input class="inp num" type="number" data-change="phi" data-w="${wi}" data-x="${xi}" aria-label="Reps max" value="${x.reps[1]}"></label></div></div>`).join('')}</div>`).join('')}
    ${isGeneratedPlan() ? '' : `<button class="btn ghost" data-act="resetProgram">${COPY.programDefaultBtn}</button>`}</section>`;
  G.profile += `<section class="card"><h3>Supplements</h3><p class="muted sm">${COPY.suppBlurb}</p>
    <div id="suppEditor">${state.supplements.map((x, i) => `<div class="pslot sedit" data-id="${x.id}"><div class="row gap">
      <input class="inp grow" data-change="suppName" data-id="${x.id}" value="${esc(x.name)}" placeholder="Name" aria-label="Supplement name">
</div>
      <div class="row gap"><input class="inp samt" data-change="suppAmt" data-id="${x.id}" value="${esc(suppAmount(x))}" placeholder="${COPY.amtPlaceholder}" aria-label="${COPY.amtLabel}">
      <select class="inp stiming" data-change="suppTiming" data-id="${x.id}" aria-label="Timing">${(!IS_TESTER && !DEMO_EDITION ? SUPP_TIMINGS_PERSONAL : SUPP_TIMINGS).map(([v, l]) => `<option value="${v}" ${v === x.timing ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="row gap"><label class="mini-l grow">Offer to add protein when checked</label><input class="inp num" type="number" inputmode="numeric" data-change="suppProt" data-id="${x.id}" value="${x.proteinG || ''}" placeholder="0" aria-label="Protein grams"><span class="unit">g</span></div>
      <div class="row gap sbtns"><button class="icon" data-act="suppMove" data-id="${x.id}" data-n="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><button class="icon" data-act="suppMove" data-id="${x.id}" data-n="1" ${i === state.supplements.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button>
      <span class="grow"></span><button class="btn ghost sm" data-act="suppDel" data-id="${x.id}">Remove</button></div></div>`).join('') || '<p class="muted">No supplements.</p>'}</div>
    <button class="btn primary wide" data-act="suppAdd">+ Add supplement</button></section>`;
  G.profile += `<section class="card"><h3>Protein quick foods</h3><p class="muted sm">One-tap presets on the Daily tab.</p>
    ${state.quickFoods.map(f => `<div class="row gap qfrow"><input class="inp grow" data-change="qfName" data-id="${f.id}" value="${esc(f.name)}" aria-label="Food name"><input class="inp num" type="number" inputmode="numeric" data-change="qfG" data-id="${f.id}" value="${f.g}" aria-label="Grams"><span class="unit">g</span><button class="icon" data-act="qfDel" data-id="${f.id}" aria-label="Remove">✕</button></div>`).join('')}
    <button class="btn ghost wide" data-act="qfAdd">+ Add quick food</button></section>`;
  G.profile += injectionSettings();
  G.sync += `<section class="card"><h3>Import from Renpho</h3><p class="muted sm">In the Renpho app, use its data export option and save the CSV, then choose it here. Weight (lb or kg), body fat % and muscle mass are detected automatically; you'll see a preview before anything is saved.</p>
    <button class="btn wide" data-act="renphoPick">⇪ Choose Renpho CSV</button></section>`;
  G.profile += celebrationsCard();
  G.sync += garminSettingsCard(state, autoStatus(), esc);
  G.backup += `<section class="card"><h3>Backup &amp; data</h3>
    <p class="muted sm">Everything is stored only on this phone. Last backed up: <b>${esc(formatLastBackup(s.lastBackupAt))}</b>.</p>
    <button class="btn primary wide" data-act="backupShare">Backup to Drive / Files</button>
    <p class="muted sm">Opens your phone’s share sheet — pick <b>Drive</b> (or Files) to save the JSON. Falls back to a download if sharing isn’t available.</p>
    <div class="quick"><button class="btn" data-act="export">Download JSON</button><button class="btn" data-act="import">Import JSON</button></div>
    <input type="file" id="importFile" accept="application/json,.json" hidden>
    <button class="btn ghost wide" data-act="repairApp" id="repairAppBtn">Repair app</button>
    <p class="muted sm">Downloads a fresh copy of the app. Does not erase your workouts, meals, or settings.</p>
    <button class="btn danger wide" data-act="resetAll">Erase all data</button>
    <p class="muted sm">${dataStatsLine(state)}</p></section>`;
  G.about += `<section class="card"><h3>Safety</h3><p class="muted sm">Don't lift fasted. Eat carbs + protein 1–2 h before, drink water/electrolytes. If dizzy or lightheaded: stop, sit or lie down, sip fluids, have some fast carbs. Fainting, chest pain, or confusion → call 911. ${esc(COPY.safetyTell)}</p>
    <p class="muted sm">${esc(EDITION_LABEL)} v${APP_VERSION} · ${COPY.settingsFoot}</p></section>`;
  h += SETTINGS_GROUPS.map(([k, ico, title, sub]) => G[k] ? `<details class="sgroup" data-sec="${k}" ${settingsOpen(k) ? 'open' : ''}><summary><span class="sg-ico" aria-hidden="true">${ico}</span><span class="grow"><b>${title}</b><small>${typeof sub === 'function' ? sub() : sub}</small></span><span class="sg-chev" aria-hidden="true">›</span></summary><div class="sg-body">${G[k]}</div></details>` : '').join('');
  return h;
}

// =========================================================== sheets
function sheet(html, { lock = false } = {}) {
  const m = $('#sheet');
  m.innerHTML = demoText(`<div class="backdrop" ${lock ? '' : 'data-act="closeSheet"'}></div><div class="panel"><div class="grab"></div>${html}</div>`);
  m.classList.add('open');
  document.querySelectorAll('main, .tabbar, #timer').forEach(e => { e.inert = true; });
}
function closeSheet() { stopScan(); $('#sheet').classList.remove('open'); $('#sheet').innerHTML = ''; document.querySelectorAll('main, .tabbar, #timer').forEach(e => { e.inert = false; }); if (syncRenderPending) { syncRenderPending = false; render(); }  setTimeout(celebrateCheck, 350); }

function infoSheet(id) {
  const ex = exercise(id);
  const col = m => ex.primary.includes(m) ? '#ff4d1a' : ex.secondary.includes(m) ? '#ff9a73' : null;
  sheet(`<div class="eyebrow accent">${esc(ex.equipment)}</div><h2>${esc(ex.name)}</h2>
    <div class="minibody">${bodySvg('front', col, { cls: 'sm' })}${bodySvg('back', col, { cls: 'sm' })}</div>
    <div class="chips">${ex.primary.map(m => `<span class="chip accent">${MUSCLES[m]}</span>`).join('')}${ex.secondary.map(m => `<span class="chip">${MUSCLES[m]}</span>`).join('')}</div>
    ${smallIsoCue(ex)}
    <h3>Form cues</h3><ol class="cues">${cuesFor(ex).map(c => `<li>${esc(c)}</li>`).join('')}<li><b>${esc(targetRir(ex).label)}:</b> stop each set with ${rirWords(ex)} good reps left.${planOf(ex.id).rest ? ` Rest ${esc(planOf(ex.id).restLabel || fmtSec(planOf(ex.id).rest))}.` : ''}</li></ol>
    <button class="btn primary wide" data-act="demo" data-ex="${ex.id}">▶ Demo</button>
    <button class="btn wide" data-act="exHist" data-ex="${ex.id}">📈 History &amp; PRs</button>
    <button class="btn ghost wide" data-act="closeSheet">Close</button>`);
}

function demoSheet(id) {
  const ex = exercise(id);
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  const embed = embedUrl(ex);
  const yt = watchUrl(ex);
  let media;
  if (!embed) media = `<p class="muted sm">No saved demo — search on YouTube, or use the cues below.</p>`;
  else if (!online) media = `<div class="demo-offline" role="status">Video needs signal — cues below</div>`;
  else media = `<div class="demo-wrap"><iframe class="demo-frame" src="${embed}" title="${esc(ex.video.title)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen playsinline></iframe></div>
    <p class="muted sm">${esc(ex.video.channel)} · ${esc(ex.video.title)}</p>`;
  sheet(`<div class="eyebrow accent">Demo</div><h2>${esc(ex.name)}</h2>
    ${media}
    ${smallIsoCue(ex)}
    <h3>Form cues</h3><ol class="cues">${cuesFor(ex).map(c => `<li>${esc(c)}</li>`).join('')}<li><b>${esc(targetRir(ex).label)}:</b> stop each set with ${rirWords(ex)} good reps left.${planOf(ex.id).rest ? ` Rest ${esc(planOf(ex.id).restLabel || fmtSec(planOf(ex.id).rest))}.` : ''}</li></ol>
    <a class="btn ghost wide" href="${yt}" target="_blank" rel="noopener">Open in YouTube</a>
    <button class="btn ghost wide" data-act="closeSheet">Close</button>`);
  const frame = document.querySelector('.demo-frame');
  if (frame) frame.addEventListener('error', () => {
    const wrap = document.querySelector('.demo-wrap');
    if (wrap) wrap.outerHTML = `<div class="demo-offline" role="status">Video needs signal — cues below</div>`;
  });
}

/** Lift number with each superset counted once (your coach numbers Upper A 1–5). */
function liftNum(list, i) {
  let n = 0;
  for (let k = 0; k <= i; k++) { const x = list[k]; if (!x.ss || x.ssPos === 1 || !list.some((y, m) => m < k && y.ss === x.ss)) n++; }
  return n;
}
function exerciseCount(slots) { return slots.length; }
/** Rest after a set of lift i: first lift 2–3 min, superset moves 60 s, other lifts 90 s. */
function restFor(vis, i) {
  const e = vis[i].e; const r = state.settings.rest;
  if (e.ss) return r.superset || PLAN_RULES.rest.superset;
  if (isGeneratedPlan() && planOf(e.exId).rest) return planOf(e.exId).rest; // v2.7.0: built plan's per-lift rest
  if (i === 0 && !isGeneratedPlan()) return Math.max(150, e.rest || 0, r.first || 0); // v2.11.1: your coach: first heavy lift of each day ≥ 150 s (180 s stays 180)
  if (e.rest) return e.rest; // v2.11.1: P3 rest (180 s bench/squat/trap-bar/pull-up, 120 s other compounds)
  if (i === 0) return r.first;
  // your coach: 90 s after compounds, 60–75 s for isolation (per-lift value from the plan)
  return exercise(e.exId).isolation ? (planOf(e.exId).rest || PLAN_RULES.rest.isolation) : r.other;
}
/** After finishing set j of lift i: who's next in a superset (A1 → A2, A2 → A1 next set). */
function supersetNext(vis, i, j) {
  const e = vis[i].e; if (!e.ss) return null;
  const k = vis.findIndex((x, m) => m !== i && x.e.ss === e.ss); if (k < 0) return null;
  const mate = vis[k];
  const nextJ = mate.sets.findIndex(x => !x.done); // alternate: the partner's next open set
  if (nextJ < 0) { const own = vis[i].sets.findIndex(x => !x.done); return own >= 0 ? { i, j: own, label: `${e.ss}${e.ssPos} ${exercise(e.exId).name} · set ${own + 1}` } : null; }
  return { i: k, j: nextJ, label: `${mate.e.ss}${mate.e.ssPos} ${exercise(mate.e.exId).name} · set ${nextJ + 1}` };
}
function deloadPromptCard() {
  const p = deloadPrompt(); if (!p) return '';
  return `<section class="card deload-prompt" id="deloadPrompt"><div class="eyebrow warn">${COPY.deloadEyebrow}</div><h3>Start a deload now?</h3>
    <ul class="reasons">${p.reasons.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>
    <p class="muted sm">7 days: 2 sets per lift, same weights, stop 3 reps short (RIR 3). Then a new 6-week cycle starts at your pre-deload weights.</p>
    ${p.reasons.some(r => r.key === 'dizzy' || r.key.startsWith('drop:')) ? `<p class="muted sm flag" id="coachFlag">${esc(COPY.foodFlag)}</p>` : ''}
    <div class="quick"><button class="btn primary" data-act="startDeload">Start deload</button><button class="btn ghost" data-act="dismissDeload" data-key="${esc(p.key)}">Not now</button></div></section>`;
}

/** "8–10", or "8" when the range is a single number (your coach's dead bug 3×8/side). */
function rr(r) { return r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`; }
function PROGRAM_NOTE(workoutId, idx) {
  const w = PROGRAM.workouts.find(x => x.id === workoutId); return (w && w.exercises[idx] && w.exercises[idx].note) || '';
}

function swapSheet(i) {
  const a = state.active; const cur = visible(a)[i].e;
  const baseId = cur.swappedFrom || cur.exId;
  const alts = swapAlternatives(baseId);
  const back = cur.swappedFrom ? [exercise(cur.swappedFrom)] : [];
  const ranked = alts.ranked.filter(e => e.id !== cur.exId), home = alts.home.filter(e => e.id !== cur.exId);
  const item = (e, n) => {
    const hasHist = historyFor(e.id).length > 0;
    const tag = e.tag ? `<span class="chip sm warn">${esc(e.tag)}</span>` : '';
    return `<li data-act="doSwap" data-i="${i}" data-ex="${e.id}"><span class="exnum">${n}</span><div class="grow"><b>${esc(e.name)}</b><small>${esc(e.equipment)}${hasHist ? ' · own history' : ' · pick starting weight'}</small>${tag}</div></li>`;
  };
  sheet(`<div class="eyebrow accent">${COPY.swapsEyebrow}</div><h2>Swap ${esc(exercise(cur.exId).name)}</h2>
    <p class="muted sm">Same sets · reps · RIR. Each swap logs its own weight. Today only unless you make it permanent.</p>
    <label class="toggle"><input type="checkbox" id="swapSave"><span></span>Make permanent in the plan</label>${phaseTemplateDay() ? `<p class="muted sm">Carries into later phases wherever this lift appears.</p>` : ''}
    <ul class="picker">${back.map(e => item(e, '↩')).join('')}${ranked.map((e, n) => item(e, n + 1)).join('') || `<li class="muted">${COPY.swapsEmpty}</li>`}${home.map(e => item(e, '⌂')).join('')}</ul>
    <button class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
}

function chooseSheet() {
  const nx = nextInRotation(); const sch = scheduleFor(new Date());
  sheet(`<h2>Choose workout</h2><ul class="picker">${currentWorkouts().map(w => `<li data-act="pick" data-w="${w.id}"><b>${esc(w.name)}${w.id === nx.id ? ' <span class="chip accent sm">next in rotation</span>' : ''}${sch.type === 'lift' && sch.workout === w.id ? ' <span class="chip sm">scheduled</span>' : ''}</b>
    <small>${w.exercises.map(x => exercise(x.ex).name).join(' · ')}</small></li>`).join('')}</ul>
    <button class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
}



// =========================================================== v2.11.1 — the program's 12-month plan
const mdDate = k => { const d = parseYmd(k); return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
/** Today header: "P1 Base · Week 2 of 54" · "Deload Jan 3" · wave RIR. Tap → the whole plan. */
function phaseChips(pw) {
  const p = pw.pos;
  const dl = pw.waitingFirst ? '<span class="chip" id="planStart">Starts with your first lift</span>' : pw.deload ? `<span class="chip warn" id="deloadChip">${pw.early ? 'EARLY DELOAD' : 'DELOAD WEEK'}</span>` : `<span class="chip" id="deloadChip">Deload ${esc(mdDate(p.deloadFrom))}</span>`;
  return `<button type="button" class="chip accent phase-chip" data-act="planSheet" id="phaseChip" aria-label="Open the 12-month plan">${esc(p.phaseKey)} ${esc(p.phaseShort)} · Week ${p.planWeek} of ${p.of}${p.complete ? ' ✓' : ''}</button>${dl}<span class="chip" id="rirChip">${esc(waveRirShort(p))}</span>`;
}
/** One-line plan notes on the workout card (only when something is special this week). */
function phaseNotes(pw) {
  if (!pw || !pw.periodized) return '';
  const p = pw.pos; const out = [];
  if (pw.deload) out.push('Deload: 2 sets per lift, same weights, RIR 3, no techniques.');
  else {
    if (p.phase === 3 && p.wave === 1 && p.week === 1) out.push('P3 starts: re-find a ~6-rep-max load. Set 1 should leave 2 reps in reserve.');
    if (p.phase === 2 && p.wave === 2) out.push(gateNow().text);
    if (techWeek(p)) out.push('Technique week: the TECH lifts get a drop set, myo-reps or lengthened partials on the last set.');
    if (p.complete) out.push(`12-month plan finished — repeating P5 until ${COPY.coachName} sets the next block.`);
  }
  return out.map(t => `<p class="muted sm plan-note phase-note">${esc(t)}</p>`).join('');
}
/** TECH tag + how-to under the last set of a tagged lift (P5, wave weeks 3–5, never on a deload or bad day). */
function techRow(e, j) {
  const a = state.active; if (!a || !e.tech || a.deload || a.badDay || !TECH[e.tech]) return '';
  if (j !== e.sets.length - 1) return '';
  const t = TECH[e.tech];
  return `<div class="techrow" data-tech="${e.tech}"><span class="chip tech">TECH · ${esc(t.label)}</span><span class="muted sm">${esc(t.text)}</span></div>`;
}
/** True when today's lifts come from a P2–P5 template (permanent swaps are off). */
function phaseTemplateDay() { if (!periodized(new Date())) return false; const p = programWeek().pos; return !!p && p.phase > 1; }
/** Progress photos: first Saturday of the month (from Jan 2 2027). */
function photoCard() {
  if (!periodized(new Date()) || !photoDay(new Date())) return '';
  const d = day(); if (d.photos) return '';
  return `<section class="card slim duerow photo-due" id="photoDue"><span class="ico" aria-hidden="true">📸</span><div class="grow"><b>Monthly progress photos</b><small>Front, side, back · same light and spot</small></div>
    <button class="btn primary sm" data-act="photosDone">Done</button></section>`;
}
/** The whole 12-month plan in one sheet. */
function planSheet() {
  const pw = programWeek(); const p = pw.pos; const waves = planWaves(p.calendar.early, undefined, p.calendar.anchor);
  const rows = PHASES.map(ph => {
    const ws = waves.filter(w => w.phase === ph.n && !w.extra); const on = p.phase === ph.n;
    return `<li class="phase-row ${on ? 'on' : ''}" data-phase="${ph.n}"><div class="exnum">${ph.key}</div><div class="grow"><b>${esc(ph.name)}</b>${on ? ' <span class="chip accent sm">now</span>' : ''}
      <small>${pw.waitingFirst ? `${ws.length * 6} weeks` : `${esc(mdDate(ws[0].start))} – ${esc(mdDate(ws[ws.length - 1].end))}`} · ${esc(ph.focus)}</small>
      ${pw.waitingFirst ? '' : `<small>Deload${ws.length > 1 ? 's' : ''}: ${ws.map(w => `${mdDate(w.deloadFrom)}–${mdDate(w.deloadTo)}${w.early ? ' (early)' : ''}`).join(', ')}</small>`}</div></li>`;
  }).join('');
  sheet(`<div class="eyebrow accent">${esc(COPY.coachName)} · 12-month plan</div><h2>${esc(p.phaseKey)} ${esc(p.phaseName)}</h2>
    <p class="muted sm">Week ${p.planWeek} of ${p.of} · wave ${p.wave} of ${p.wavesInPhase}, week ${p.week} of 6${pw.deload ? ' · deload' : ''}. Weeks run Sunday–Saturday.</p>
    ${FEATURES.cardio ? weekPlanCard() : ''}
    ${aerobicRampCard(pw, 'Plan')}
    <ol class="exlist phase-list">${rows}</ol>
    <p class="muted sm"><b>RIR:</b> P1 compounds 2, isolation 1–2. P2–P5 waves, weeks 1–5: compounds 3, 3, 2, 2, 2 · isolation 3, 2, 2, 1, 1. Deload week 6: 2 sets, same weights, RIR 3.</p>
    <p class="muted sm"><b>Early deload</b> (7 days) if a main lift drops 2 sessions in a row, you log dizziness, or sleep is under 6 h on 2 of the last 3 nights (under 5 h last night). Then a new 6-week wave starts and later dates move.</p>
    <p class="muted sm"><b>Every workout:</b> ${esc(COPY.safetyLine || '')}</p>
    <p class="muted sm" id="planIsoRule"><b>Progression:</b> small isolation moves (cable lateral raises, curls, pushdowns, extensions): when all sets hit the top of the range, use the smallest jump available (micro-jump) or add reps first (rep-first), instead of forcing +5 lb.</p>
    <p class="muted sm" id="planBadDaySafety"><b>Bad-day mode</b> (2 lifts × 2 sets) is for low energy or low time only. Never use it to push through dizziness: dizzy = stop immediately.</p>
    <div id="planNutritionCues"><p class="muted sm"><b>Food:</b> keep the ${fmtNum(state.settings.targets.kcal)} kcal floor and ${state.settings.targets.protein} g protein target.</p>${nutritionCues()}</div>
    <button class="btn primary xl" data-act="closeSheet">Got it</button>`);
}
/** Monthly best set on bench / squat / trap-bar / row / pull-up (this month and last). */
function monthlyBestCard() {
  if (!periodized(new Date())) return '';
  const now = new Date(); const months = [0, 1].map(i => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleDateString('en-US', { month: 'short' }) }; });
  const best = (id, mk) => {
    const ex = exercise(id); let b = null, bs = -1;
    for (const h of historyFor(id)) { if (!h.session.date.startsWith(mk) || h.session.deload) continue; const bw = bwOn(state.bodyweight, h.session.date) || 250; for (const x of h.ex.sets) { const v = setScore(ex, x, bw); if (+x.reps > 0 && v > bs) { bs = v; b = x; } } }
    if (!b) return '—';
    const k = logKind(ex); return k === 'assisted' ? (+b.weight < 0 ? `+${fmtNum(-b.weight)} belt × ${b.reps}` : +b.weight ? `−${fmtNum(b.weight)} × ${b.reps}` : `BW × ${b.reps}`) : `${fmtNum(b.weight)} × ${b.reps}`;
  };
  return `<section class="card" id="monthlyBest"><div class="row between"><h3>Monthly best sets</h3><span class="chip">${esc(months[0].label)} vs ${esc(months[1].label)}</span></div>
    <ul class="hist">${MONTHLY_BEST.map(id => `<li><div><b>${esc(exercise(id).name)}</b></div><span class="muted sm">${esc(months[1].label)} ${esc(best(id, months[1].key))} → <b>${esc(best(id, months[0].key))}</b></span></li>`).join('')}</ul></section>`;
}

// ---- the program's plan: guards, ramp-back, readiness (v2.4.0)
function rirWords(ex) { const t = targetRir(ex); return t.lo === t.hi ? `~${t.lo}` : `${t.lo}–${t.hi}`; }
function liftDays() { return doneSessions().filter(s => (s.exercises || []).some(e => (e.sets || []).length)).map(s => s.date); }
function guardToday() { return liftGuard(ymd(), liftDays().filter(d => d !== ymd()), planRules(!!FEATURES.cardio)); }
function rxDate() {
  if (!FEATURES.injections) return null; // tester build: never
  return rxChangeDate(state.injections || [], state.settings.rxChangeDate === undefined ? PLAN_RULES.rxChangeDate : state.settings.rxChangeDate);
}
function dayCtx(wid) {
  const today = ymd(); const ret = layoffReturn(liftDays(), today);
  const done = ret ? doneSessions().some(s => s.workoutId === wid && s.date >= ret.returnYmd) : false;
  return { ramp: rampBack(ret, done), rx: rxDate() };
}
/** Suggestion after today's ramp-back / change week / yellow readiness (adaptive only). */
function adjusted(slot, wid, sg, yellow) {
  if (!adaptiveOn(state.settings) || !wid || sg.kind === 'deload') return sg;
  const c = dayCtx(wid); const ex = exercise(slot.ex);
  const lastLog = (historyFor(slot.ex)[0] || {}).session?.date || null;
  const rx = c.rx ? rxRamp(c.rx, ymd(), lastLog) : null;
  return dayAdjust(sg, [c.ramp, rx, yellow], { assisted: !!ex.assisted, inc: incFor(slot.ex) });
}
/** One plain line: why this target. */
function whyLine(sg) { return String(sg.text || '').split(/(?<=\.)\s/)[0].slice(0, 140); }
function readyInput() { const p = ui.pre || {}; return { energy: p.energy ?? null, sleep: p.sleepQ ?? null, soreness: p.soreness ?? null, sleepHours: p.sleepHours ?? null, ate: p.ate === false || p.water === false ? false : p.ate, lightheaded: p.ok === false }; }

function precheckSheet(wid) {
  if (!guardToday().ok && !ui.choice) { const g = guardToday(); sheet(`<div class="eyebrow accent">${isGeneratedPlan() ? 'Your plan' : "the program's split"}</div><h2>No lift today</h2><p class="muted">${esc(g.text)}</p><button class="btn primary xl" data-act="closeSheet">OK</button>`); return; }
  ui.pre = ui.pre && ui.pre.w === wid ? ui.pre : { w: wid, ate: null, water: null, ok: null, energy: null, sleepQ: null, soreness: null, sleepHours: null };
  const p = ui.pre;
  const q = (k, label, yes = 'Yes', no = 'No', inv = false) => `<div class="pq"><span>${label}</span><div class="seg sm"><button class="${p[k] === true ? (inv ? 'on danger' : 'on ok') : ''}" data-act="pq" data-k="${k}" data-v="1">${yes}</button><button class="${p[k] === false ? (inv ? 'on ok' : 'on danger') : ''}" data-act="pq" data-k="${k}" data-v="0">${no}</button></div></div>`;
  const scale = (k, label, hint) => `<div class="pq rq"><span>${label}<small>${hint}</small></span><div class="seg sm">${[1, 2, 3, 4, 5].map(n => `<button class="${p[k] === n ? 'on' : ''}" data-act="rq" data-k="${k}" data-v="${n}">${n}</button>`).join('')}</div></div>`;
  const hours = `<div class="pq rq"><span>Sleep last night<small>for the sleep rule</small></span><div class="seg sm">${SLEEP_HOURS.map(o => `<button class="${p.sleepHours === o.v ? 'on' : ''}" data-act="rq" data-k="sleepHours" data-v="${o.v}">${o.label}</button>`).join('')}</div></div>`;
  const gateNo = p.ate === false || p.water === false;
  const light = p.ok === false; // "Lightheaded?" Yes is stored as ok = false
  const all = p.ate !== null && p.water !== null && p.ok !== null;
  const rd = readiness(readyInput());
  let warn = '';
  if (light) warn += `<div class="banner danger" id="walkInstead"><b>Felt lightheaded → skip lifting today and walk instead.</b> Sit, sip fluids with electrolytes, have some fast carbs. Fainting, chest pain or confusion → call 911.</div>`;
  else if (gateNo) warn += `<div class="banner danger" id="gateNo"><b>Don't lift without fuel.</b> Have a quick carb + protein snack and electrolytes (e.g. banana + protein shake, Greek yogurt + fruit, or a bar + juice with an electrolyte packet), then wait ${PLAN_RULES.gate.snackDelayMin.join('–')} min. Or switch to bad-day mode now: first 2 lifts × 2 sets, then home.</div>`;
  else if (rd) warn += `<div class="banner ${rd.level === 'green' ? 'ok' : 'warn'}" id="readyResult"><b>${rd.level === 'green' ? 'Green' : rd.level === 'yellow' ? 'Yellow' : 'Red'}:</b> ${esc(rd.text.replace(/^(Green|Yellow|Red): /, ''))}</div>`;
  const btns = light ? `<button class="btn primary xl" data-act="walkInstead">OK — walk instead today</button><button class="btn ghost wide" data-act="closeSheet">Cancel</button>`
    : gateNo ? `<button class="btn primary xl" data-act="closeSheet">OK — I'll eat and come back in ${PLAN_RULES.gate.snackDelayMin.join('–')} min</button><button class="btn wide" data-act="startBadDay" ${all ? '' : 'disabled'}>Bad-day mode now (2 lifts × 2 sets)</button>${badDaySafetyNote()}`
    : `<button class="btn primary xl" data-act="start" ${all ? '' : 'disabled'}>Start workout</button><button class="btn ghost wide" data-act="closeSheet">Cancel</button>`;
  sheet(`<div class="eyebrow accent">Pre-lift check</div><h2>Ready to lift?</h2>
    ${q('ate', 'Ate carbs + protein 1–2 h ago?')}${q('water', 'Electrolytes?')}<div class="pq"><span>Lightheaded or dizzy right now?</span><div class="seg sm"><button class="${p.ok === false ? 'on danger' : ''}" data-act="pq" data-k="ok" data-v="0">Yes</button><button class="${p.ok === true ? 'on ok' : ''}" data-act="pq" data-k="ok" data-v="1">No</button></div></div>
    ${adaptiveOn(state.settings) ? `<details class="ready" ${p.energy || p.sleepQ || p.soreness || p.sleepHours ? 'open' : ''}><summary>Readiness check <small>(optional, one tap each)</small></summary>
      ${READINESS_QS.map(([k, l, h]) => scale(k === 'sleep' ? 'sleepQ' : k, l, h)).join('')}${hours}</details>` : ''}
    ${warn}${btns}`, { lock: false });
}

function dizzySheet() {
  sheet(`<div class="dizzy-head">🛑</div><h2>Stop. Sit down. Sip fluids.</h2>
    <ol class="cues"><li>Rack or set down the weight now and <b>sit or lie down</b> (legs up if you can).</li>
    <li>Sip water with <b>electrolytes</b>; have fast carbs (juice, banana, candy) + some protein.</li>
    <li>Wait until you feel completely normal — at least 10–15 min. Don't drive while dizzy.</li>
    <li><b>Fainting, chest pain, trouble breathing, or confusion → call 911.</b></li>
    <li>${COPY.dizzyAdvice}</li>${dizzyPromptDue(state.dizzyEvents) ? `<li id="dizzyRepeat"><b>${esc(COPY.dizzyRepeat)}</b></li>` : ''}</ol>
    <textarea id="dzNote" aria-label="Dizziness note" class="inp" rows="2" placeholder="Optional note (what you ate, which set…)"></textarea>
    <button class="btn primary xl" data-act="dizzyEnd">End session &amp; save</button>
    <button class="btn ghost wide" data-act="dizzyResume">I feel completely fine — resume</button>`, { lock: true });
}

// =========================================================== actions
function startSession() {
  const w = workoutById(ui.pre.w); const pw = programWeek();
  const rd = readiness(readyInput());
  if (rd && rd.badDay) ui.badDay = true;
  const ri = readyInput(); if (ri.sleepHours != null && day().sleep == null) day().sleep = ri.sleepHours;
  state.active = {
    id: 's' + Date.now(), workoutId: w.id, workoutName: w.name, start: new Date().toISOString(), date: ymd(),
    week: pw.week, cycle: pw.cycle, deload: pw.deload, badDay: ui.badDay, paused: false, dizzy: false,
    ...(pw.periodized ? { phase: pw.pos.phaseKey, phaseName: pw.pos.phaseName, wave: pw.pos.wave, waveWeek: pw.pos.week, rirShort: waveRirShort(pw.pos) } : {}),
    precheck: { ate: ui.pre.ate, water: ui.pre.water, ok: ui.pre.ok },
    ...(rd ? { readiness: { ...readyInput(), level: rd.level, text: rd.text } } : {}),
    exercises: w.exercises.map(slot => buildEx(slot, pw.deload, w.id, rd)),
  };
  if (state.active.exercises.some(e => e.suggestion && e.suggestion.light)) state.active.light = true; // ramp-back / yellow: not counted for progression
  ui.pre = null; ui.choice = null; save(); closeSheet(); wake(true); render(); window.scrollTo(0, 0);
}
function buildEx(slot, deload, wid = null, rd = null) {
  const sg = adjusted(slot, wid, suggest(slot, { deload }), rd && rd.level === 'yellow' ? rd : null);
  return { exId: slot.ex, reps: slot.reps, note: slot.note || '', suggestion: sg, ...(slot.ss ? { ss: slot.ss, ssPos: slot.ssPos } : {}), ...(slot.rest ? { rest: slot.rest } : {}), ...(slot.tech && !deload ? { tech: slot.tech } : {}),
    sets: Array.from({ length: sg.sets }, (_, j) => ({ weight: sg.weights[j] ?? '', reps: sg.targets[j] ?? '', done: false, rir: null })) };
}
function finishSession(status = 'done') {
  const a = state.active; if (!a) return;
  const rec = materializeActive(a, new Date());
  rec.status = status;
  const total = loggedSetCount(rec);
  if (!total && status === 'done') { if (!confirm('No sets checked off. Discard this workout?')) return; state.active = null; stopTimer(); save(); wake(false); render(); return; }
  if (!total) { state.active = null; stopTimer(); save(); wake(false); render(); toast('Session ended — no sets were logged'); return; }
  maybeStartCycle(state, a.date || ymd());
  state.sessions.push(rec); state.active = null; stopTimer(); save(); wake(false);
  render(); window.scrollTo(0, 0);
  summarySheet(rec.id, { fresh: true });
}

function sessionSummary(id) {
  const rec = state.sessions.find(x => x.id === id); if (!rec) return null;
  const prevSame = doneSessions().filter(x => x.workoutId === rec.workoutId && x.id !== rec.id && x.start < rec.start).sort((a, b) => b.start.localeCompare(a.start))[0] || null;
  const prevOf = exId => { const h = historyFor(exId).find(x => x.session.id !== rec.id && x.session.start < rec.start); return h ? h.ex.sets : null; };
  return summarize(rec, { prevOf, prevSame, bw: bwOn(state.bodyweight, rec.date) });
}
function summarySheet(id, { fresh = false } = {}) {
  const sm = sessionSummary(id); if (!sm) return;
  const rec = state.sessions.find(x => x.id === id);
  const pct = v => v == null ? '' : `<span class="cmp ${v > 0 ? 'up' : v < 0 ? 'down' : 'same'}">${v > 0 ? '+' : ''}${v}%</span>`;
  sheet(`<div class="dizzy-head">${rec.status === 'ended' ? '🛑' : '💪'}</div><div class="eyebrow accent center">${esc(sm.date)}${sm.deload ? ' · deload' : ''}${sm.badDay ? ' · bad day' : ''}</div>
    <h2 class="center">${fresh ? (rec.status === 'ended' ? 'Session ended &amp; saved' : 'Workout complete') : esc(sm.name)}</h2>
    <div class="stats"><div><small>Sets</small><b>${sm.sets}</b></div><div><small>Volume</small><b>${fmtNum(sm.volume)}</b></div><div><small>Minutes</small><b>${sm.mins ?? '—'}</b></div></div>
    ${sm.volDeltaPct != null ? `<p class="muted sm center">Volume ${pct(sm.volDeltaPct)} vs your last ${esc(sm.name)}</p>` : ''}
    <ul class="sumlifts">${sm.lifts.map(l => `<li><span class="grow"><b>${esc(l.name)}</b><small>Best ${esc(l.top)} · ${esc(l.metric)}</small></span>${l.dE != null ? pct(l.dE) : '<span class="chip sm">first</span>'}</li>`).join('')}</ul>
    ${sm.prs.length ? `<div class="banner pr-banner">🏆 <b>${sm.prs.length} PR set${sm.prs.length > 1 ? 's' : ''}:</b> ${sm.prs.map(p => `${esc(p.name)} ${esc(p.label)}`).join(', ')}. Strength held on a cut is a win.</div>` : ''}
    ${fresh ? `<p class="muted">Next up: protein (${day().protein}/${state.settings.targets.protein} g), water, and steps.</p>` : ''}
    <div class="quick"><button class="btn" data-act="summaryImage" data-id="${esc(id)}">Share image</button><button class="btn" data-act="summaryShare" data-id="${esc(id)}">Share text</button></div>
    <button class="btn primary wide" data-act="closeSheet">Done</button>
    ${fresh ? '' : `<button class="link danger wide" data-act="delSession" data-id="${esc(id)}">Delete session</button>`}`);
}

function exNoteSheet(exId) {
  const ex = exercise(exId); const cur = (state.exNotes || {})[exId] || '';
  sheet(`<div class="eyebrow accent">Setup note · shows every time</div><h2>${esc(ex.name)}</h2>
    <textarea id="exNoteText" class="inp" rows="3" maxlength="140" aria-label="Setup note" placeholder="e.g. Seat 4, safeties on 5, grip 1 finger outside rings">${esc(cur)}</textarea>
    <button class="btn primary xl" data-act="exNoteSave" data-ex="${exId}">Save note</button>
    ${cur ? `<button class="btn ghost wide" data-act="exNoteClear" data-ex="${exId}">Clear note</button>` : ''}
    <button class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
  setTimeout(() => $('#exNoteText')?.focus(), 50);
}

function celebrate(s, exId, prior) {
  const ex = exercise(exId); const el = $('#pr');
  const lines = [];
  if (s.pr.includes('e1rm')) lines.push(`Est. 1RM <b>${Math.round(epley(+s.weight, +s.reps))} lb</b>`);
  if (s.pr.includes('weight')) lines.push(`Heaviest ever <b>${fmtW0(s.weight)} lb</b>`);
  const k = logKind(ex);
  if (s.pr.includes('reps')) lines.push(k === 'reps' ? `Rep PR <b>${s.reps} reps</b>` : k === 'assisted' ? `Rep PR <b>${s.reps} reps @ ${+s.weight ? fmtW0(s.weight) + ' lb assist' : 'bodyweight'}</b>` : `Rep PR <b>${s.reps} reps @ ${fmtW0(s.weight)}</b>`);
  if (s.pr.includes('time')) lines.push(`Longest hold <b>${s.reps} s</b>`);
  if (s.pr.includes('assist')) lines.push(+s.weight ? `Least assistance <b>${fmtW0(s.weight)} lb</b>` : `<b>Bodyweight pull-up!</b>`);
  el.innerHTML = `<div class="pr-card" role="status"><div class="pr-trophy">🏆</div><div class="pr-title">NEW PR</div><div class="pr-ex">${esc(ex.name)}</div>${lines.map(l => `<div class="pr-line">${l}</div>`).join('')}</div>
    ${Array.from({ length: 26 }, (_, k) => `<i class="cf" style="left:${(k * 37) % 100}%;animation-delay:${(k % 7) * 0.06}s;background:${['#ff4d1a', '#ffd60a', '#30d158', '#3aa0ff', '#fff'][k % 5]}"></i>`).join('')}`;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  if (navigator.vibrate && state.settings.vibrate) navigator.vibrate([60, 40, 60, 40, 160]);
  clearTimeout(celebrate.t); celebrate.t = setTimeout(() => el.classList.remove('show'), 2800);
}

function exHistSheet(exId) {
  const ex = exercise(exId); const st = exStats(exId); const hk = logKind(ex); const noLoad = hk === 'timed' || hk === 'reps';
  const m = noLoad ? 'e1rm' : ui.histMetric; const sLbl = noLoad ? (hk === 'timed' ? 'Best hold' : 'Best reps') : hk === 'assisted' ? 'e1RM (BW−assist)' : 'e1RM';
  const sUnit = hk === 'timed' ? ' s' : hk === 'reps' ? ' reps' : ' lb';
  const pts = st.pts.map(p => ({ x: p.t, y: m === 'e1rm' ? Math.round(p.e1rm) : m === 'top' ? p.top : p.rel != null ? +p.rel.toFixed(3) : null })).filter(p => p.y != null);
  const first = st.pts[0], last = st.pts[st.pts.length - 1];
  const slot = currentWorkouts().flatMap(w => w.exercises).find(x => x.ex === exId) || state.program.workouts.flatMap(w => w.exercises).find(x => x.ex === exId);
  const next = slot ? suggest(slot, { deload: programWeek().deload }) : null;
  let trend = '';
  if (first && last && st.pts.length > 1) {
    const dE = (last.e1rm - first.e1rm) / first.e1rm * 100; const dBw = first.bw && last.bw ? last.bw - first.bw : 0;
    trend = `<p class="muted sm">Since ${first.date}: ${noLoad ? sLbl.toLowerCase() : 'est. 1RM'} <b class="${dE >= 0 ? 'okc' : 'accent'}">${dE >= 0 ? '+' : ''}${dE.toFixed(1)}%</b>${dBw ? ` while bodyweight ${dBw < 0 ? '−' : '+'}${Math.abs(dBw).toFixed(1)} lb` : ''}.${dBw < 0 && dE > -2 ? ' Holding strength while cutting = a win.' : ''}</p>`;
  }
  const rows = [...st.pts].reverse().map(p => `<li><div class="row between"><b>${p.date}</b><span>${p.session.deload ? '<span class="chip sm warn">deload</span>' : ''}${p.session.badDay ? '<span class="chip sm">bad day</span>' : ''}<span class="chip sm">${sLbl} ${Math.round(p.e1rm)}</span></span></div>
    <div class="hsets">${p.ex.sets.map(s => `<span class="hs ${s.pr ? 'pr' : ''}">${esc(fmtSet(ex, s))}${s.rir != null ? `<small>@${s.rir === 3 ? '3+' : s.rir}</small>` : ''}${s.pr ? ' 🏆' : ''}</span>`).join('')}</div></li>`).join('');
  sheet(`<div class="eyebrow accent">History &amp; PRs</div><h2>${esc(ex.name)}</h2>
    ${st.pts.length ? `<div class="stats four"><div><small>${noLoad ? sLbl : 'Best e1RM'}</small><b>${Math.round(st.bestE)}</b></div><div><small>${hk === 'assisted' ? 'Least assist' : noLoad ? 'Sessions' : 'Heaviest'}</small><b>${noLoad ? st.pts.length : fmtW0(st.heaviest)}</b></div>
      <div><small>Best set</small><b>${st.bestSet ? esc(fmtSet(ex, st.bestSet)) : '—'}</b></div><div><small>× BW</small><b>${last && last.rel ? last.rel.toFixed(2) : '—'}</b></div></div>
    ${noLoad ? '' : `<div class="seg">${[['e1rm', 'Est. 1RM'], ['top', hk === 'assisted' ? 'Assist' : 'Top set'], ['rel', '× BW']].map(([k, l]) => `<button class="${m === k ? 'on' : ''}" data-act="histMetric" data-ex="${exId}" data-m="${k}">${l}</button>`).join('')}</div>`}
    ${lineChart(pts, { unit: m === 'rel' ? '×' : m === 'e1rm' ? sUnit : ' lb', label: 'Trend' })}${trend}` : '<p class="muted">No sessions logged yet.</p>'}
    ${next ? `<div class="suggest k-${next.kind}"><span class="sg-ico">${KIND_ICON[next.kind] || '→'}</span><span><b>Next time:</b> ${esc(next.text)}</span></div>` : ''}
    ${rows ? `<h3>Sessions</h3><ul class="hlist">${rows}</ul>` : ''}
    <button class="btn ghost wide" data-act="closeSheet">Close</button>`);
}

function checkInSheet() {
  const c = buildCheckIn(new Date());
  sheet(`<div class="eyebrow accent">${COPY.checkinSheetEyebrow}</div><h2>${COPY.checkinSheetTitle}</h2>
    <p class="muted sm">${c.from} → ${c.to}</p>
    <pre class="checkin-text" id="checkInText">${esc(c.text)}</pre>
    <div class="quick"><button class="btn primary" data-act="checkInCopy">Copy</button><button class="btn" data-act="checkInShare">Share</button></div>
    <p class="muted sm">${COPY.checkinPaste}</p>
    <button class="btn ghost wide" data-act="closeSheet">Close</button>`);
}

const actions = {
  libMuscle: el => { ui.libMuscle = el.dataset.m || ''; render(); },
  enterDemo: () => { if (confirm('Open the investor demo? It loads a separate sample profile. Your real data stays untouched and sync is paused until you exit.')) enterDemo(); },
  exitDemo: () => exitDemo(),
  summaryImage: async el => { const sm = sessionSummary(el.dataset.id); if (!sm) return; const r = await shareSummaryImage(sm); if (r === 'downloaded') toast('Image saved'); },
  dailyJump: el => {
    const card = document.getElementById(el.dataset.target);
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'center' });
  },
  go: el => go(el.dataset.tab),
  closeSheet: () => closeSheet(),
  choose: () => chooseSheet(),
  pick: el => { ui.choice = el.dataset.w; closeSheet(); render(); },
  info: el => infoSheet(el.dataset.ex),
  demo: el => demoSheet(el.dataset.ex),
  precheck: el => precheckSheet(el.dataset.w),
  pq: el => { ui.pre[el.dataset.k] = el.dataset.v === '1'; precheckSheet(ui.pre.w); },
  rq: el => { const k = el.dataset.k; const v = +el.dataset.v; ui.pre[k] = ui.pre[k] === v ? null : v; precheckSheet(ui.pre.w); },
  startBadDay: () => { ui.badDay = true; startSession(); },
  walkInstead: () => { const d = day(); d.lightheaded = true; d.steps = d.steps || 0; ui.pre = null; save(); closeSheet(); render(); toast('Walk day: 6–8k easy steps. Lifting resumes next time.'); },
  effort: el => { const a = state.active; const e = visible(a)[+el.dataset.i].e; e.effort = e.effort === el.dataset.v ? undefined : el.dataset.v; if (!e.effort) delete e.effort; save(); render(); },
  start: () => startSession(),
  step: el => {
    unlockAudio();
    const s = visible(state.active)[+el.dataset.i].sets[+el.dataset.j]; const f = el.dataset.f; const d = +el.dataset.d;
    const ent = visible(state.active)[+el.dataset.i].e; const beltOk = f === 'weight' && logKind(exercise(ent.exId)) === 'assisted' && periodized(new Date()) && (programWeek().pos || {}).phase >= 3;
    const v = Math.max(beltOk ? -200 : 0, (s[f] === '' || s[f] == null ? 0 : +s[f]) + d); s[f] = +v.toFixed(2);
    // propagate weight to later un-done sets
    if (f === 'weight') visible(state.active)[+el.dataset.i].sets.forEach((x, k) => { if (k > +el.dataset.j && !x.done) x.weight = s.weight; });
    save(); render();
  },
  sameAsLast: el => {
    unlockAudio();
    const a = state.active; if (!a) return;
    const i = +el.dataset.i, j = +el.dataset.j;
    const vis = visible(a);
    const e = vis[i].e; const s = vis[i].sets[j];
    const prev = priorSets(e.exId);
    const src = sameAsLastSource(vis[i].sets, j, prev);
    if (!src) return;
    if (src.weight !== '') s.weight = src.weight;
    if (src.reps !== '') s.reps = src.reps;
    if (src.weight !== '') vis[i].sets.forEach((x, k) => { if (k > j && !x.done && x.weight === '') x.weight = src.weight; });
    save(); render(); toast('Copied last set');
  },
  toggleSet: el => {
    unlockAudio();
    const a = state.active; const i = +el.dataset.i, j = +el.dataset.j; const vis = visible(a); const s = vis[i].sets[j];
    if (!s.done) {
      if (s.reps === '' || +s.reps <= 0) return toast('Enter reps first');
      if (i >= PLAN_RULES.mainLifts && vis.slice(0, PLAN_RULES.mainLifts).some(x => !x.sets.some(z => z.done))) toast('Plan order: lifts 1 and 2 come first. Never skip them for later ones.');
      const exK = logKind(exercise(vis[i].e.exId));
      if (exK === 'timed' || exK === 'reps') s.weight = 0;
      if (s.weight === '') return toast(exK === 'assisted' ? 'Enter assistance (0 = bodyweight)' : 'Enter weight (0 for bodyweight)');
      s.done = true;
      maybeStartCycle(state, a.date || ymd());
      const prior = [...priorSets(vis[i].e.exId), ...vis[i].sets.filter((x, k) => k !== j && x.done)];
      s.pr = detectPRs(prior, s, exercise(vis[i].e.exId));
      if (s.pr.length) celebrate(s, vis[i].e.exId, prior);
      vis[i].sets.forEach((x, k) => { if (k > j && !x.done && x.weight === '') x.weight = s.weight; });
      const allDone = vis.every(x => x.sets.every(z => z.done));
      if (allDone) { state.timer = null; save(); finishSession('done'); return; }
      if (!a.paused) { const nx = supersetNext(vis, i, j); startTimer(restFor(vis, i), nx ? `next: ${nx.label}` : `next: ${exercise(vis[i].e.exId).name}`); }
      if (navigator.vibrate && state.settings.vibrate) navigator.vibrate(30);
    } else { s.done = false; s.pr = []; s.rir = null; }
    save(); render();
  },
  rir: el => { const s = visible(state.active)[+el.dataset.i].sets[+el.dataset.j]; const v = +el.dataset.v; s.rir = s.rir === v ? null : v; save(); render(); },
  exHist: el => exHistSheet(el.dataset.ex),
  histMetric: el => { ui.histMetric = el.dataset.m; exHistSheet(el.dataset.ex); },
  swap: el => swapSheet(+el.dataset.i),
  doSwap: el => {
    const i = +el.dataset.i; const a = state.active; const entry = visible(a)[i].e; const idx = a.exercises.indexOf(entry);
    const fromId = entry.exId; const toId = el.dataset.ex;
    const saveProg = $('#swapSave')?.checked;
    const w = workoutById(a.workoutId);
    const base = w?.exercises[idx] || { sets: 3, reps: entry.reps };
    const original = programSlotReps(a.workoutId, idx);
    const tgt = swapTarget(fromId, toId, { current: entry.reps || base.reps, original });
    const planNote = (PROGRAM_NOTE(a.workoutId, idx));
    const note = tgt.note != null ? tgt.note : (exercise(fromId).swapReps ? planNote : (entry.note || base.note || ''));
    const slot = { sets: base.sets || 3, reps: tgt.reps, note, ex: toId };
    const sg = swapSuggestion(fromId, toId, slot, { deload: a.deload, badDay: a.badDay });
    a.exercises[idx] = {
      exId: toId, reps: slot.reps, note: slot.note || '', suggestion: sg, ...(entry.ss ? { ss: entry.ss, ssPos: entry.ssPos } : {}), ...(entry.rest ? { rest: entry.rest } : {}), ...(entry.tech ? { tech: entry.tech } : {}),
      swappedFrom: (entry.swappedFrom || fromId) === toId ? undefined : (entry.swappedFrom || fromId),
      sets: Array.from({ length: sg.sets }, (_, j) => ({ weight: sg.weights[j] ?? '', reps: sg.targets[j] ?? '', done: false, rir: null })),
    };
    const planEx = (w && w.exercises[idx] && w.exercises[idx].planEx) || (w && w.exercises[idx] && w.exercises[idx].ex) || fromId;
    if (saveProg && periodized(new Date())) recordPhaseSwap(state.program, programWeek().pos.phase || 1, planEx, toId); // v2.11.1: carries into later phases
    if (saveProg && w && !phaseTemplateDay()) { w.exercises[idx].ex = toId; w.exercises[idx].sets = slot.sets; w.exercises[idx].reps = slot.reps; w.exercises[idx].note = slot.note || ''; }
    save(); closeSheet(); render();
    toast(saveProg ? `Permanent → ${exercise(toId).name}` : `Today: ${exercise(toId).name}`);
  },
  finish: () => finishSession('done'),
  startDeload: () => {
    const p = deloadPrompt();
    startEarlyDeload(state.settings, p ? p.reasons : [{ text: 'Started manually' }]);
    save(); render(); toast('Deload on for 7 days — 2 sets, same weights, RIR 3');
  },
  planSheet: () => planSheet(),
  photosDone: () => { day().photos = true; save(); render(); toast('Photos logged for this month'); },
  dismissDeload: el => { state.settings.deloadDismissed = { date: ymd(), key: el.dataset.key }; save(); render(); },
  endDeload: () => { if (confirm('End the early deload now?')) { state.settings.earlyDeload = null; save(); render(); } },
  discard: () => { if (confirm('Discard this workout? Logged sets will be lost.')) { state.active = null; stopTimer(); save(); wake(false); render(); } },
  dizzy: () => {
    const a = state.active; a.paused = true; a.dizzy = true; stopTimer();
    state.dizzyEvents.push({ ts: new Date().toISOString(), sessionId: a.id, workout: a.workoutName, note: '' });
    const d = day(); d.dizzy = true; save(); render(); dizzySheet();
    if (navigator.vibrate && state.settings.vibrate) navigator.vibrate([200, 100, 200]);
  },
  dizzyEnd: () => {
    const note = $('#dzNote')?.value || ''; const ev = state.dizzyEvents[state.dizzyEvents.length - 1];
    if (ev && note) { ev.note = note; const d = day(); d.dizzyNote = (d.dizzyNote ? d.dizzyNote + '\n' : '') + note; }
    closeSheet(); finishSession('ended');
    if (dizzyPromptDue(state.dizzyEvents)) setTimeout(() => alert(COPY.dizzyRepeat), 300);
  },
  dizzyResume: () => {
    const note = $('#dzNote')?.value || ''; const ev = state.dizzyEvents[state.dizzyEvents.length - 1];
    if (ev && note) ev.note = note;
    if (state.active) state.active.paused = false; save(); closeSheet(); render();
  },
  cardioType: el => { cardioForm().type = el.dataset.v; syncCardioInputs(); render(); },
  cardioEdit: () => { const c = day().cardio; const f = cardioForm(); if (c) Object.assign(f, { type: c.type === 'walk' ? 'incline_walk' : c.type, bad: !!c.bad, min: c.min, hr: c.avgHr || '', sauna: !!c.sauna }); f.edit = true; render(); },
  cardioUndo: () => { const d = day(); delete d.cardio; ui.cardio = null; save(); render(); toast('Cardio removed'); },
  cardioDizzy: () => {
    syncCardioInputs();
    state.dizzyEvents.push({ ts: new Date().toISOString(), sessionId: null, workout: 'Cardio', note: 'during cardio' });
    const d = day(); d.dizzy = true; save();
    if (navigator.vibrate && state.settings.vibrate) navigator.vibrate([200, 100, 200]);
    sheet(`<div class="dizzy-head">🛑</div><h2>Stop. Sit down. Sip fluids.</h2>
      <ol class="cues"><li>Slow the machine down and <b>sit or lie down</b> (legs up if you can).</li>
      <li>Sip water with <b>electrolytes</b>; have fast carbs (juice, banana) + some protein.</li>
      <li>Wait until you feel completely normal, at least 10–15 min. Don't drive while dizzy.</li>
      <li><b>Fainting, chest pain, trouble breathing, or confusion → call 911.</b></li>
      <li>${COPY.dizzyAdvice}</li>${dizzyPromptDue(state.dizzyEvents) ? `<li id="dizzyRepeat"><b>${esc(COPY.dizzyRepeat)}</b></li>` : ''}</ol>
      <button class="btn primary xl" data-act="closeSheet">OK, I'm done for today</button>`, { lock: true });
  },
  cardioLog: () => {
    const f = cardioForm(); syncCardioInputs();
    const pw = programWeek(new Date());
    const min = Math.round(+f.min || 0);
    if (!(min > 0)) { toast('Add your minutes first'); const el = $('#cardioMin'); if (el) el.focus(); return; }
    const rec = cardioRecord({ type: f.type, min, avgHr: f.hr, bad: f.bad, sauna: f.sauna, deload: pw.deload });
    day().cardio = rec; ui.cardio = null; save(); render();
    toast(cardioDone(rec) ? 'Cardio logged. Counts toward your streak' : `Logged. Under ${CARDIO.doneMin} min doesn't count yet`);
  },
  cls: () => { const d = day(); d.cls = !d.cls; save(); render(); toast(d.cls ? 'Class logged — counts toward streak' : 'Class removed'); },
  steps: el => { const d = day(tab === 'daily' ? ui.dailyDate : ymd()); d.steps = Math.max(0, (+d.steps || 0) + +el.dataset.n); save(); render(); },
  addP: el => addProtein(+el.dataset.n, ''),
  addFood: el => { const f = state.quickFoods.find(x => x.id === el.dataset.id); if (f) addProtein(f.g, f.name); },
  addCustomP: () => { const g = parseFloat($('#pG').value); if (!(g > 0)) return toast('Enter grams'); addProtein(g, $('#pLabel').value.trim()); },
  delP: el => delProtein(el.dataset.id),
  delFood: el => delProtein(el.dataset.id),
  foodSearch: el => { foodSearchSheet(el.dataset.meal || 'snacks'); },
  foodDoSearch: async () => {
    const q = $('#foodQ')?.value || '';
    const meal = ui.food?.meal || 'snacks';
    await foodSearchSheet(meal, { q, searching: true });
    const r = await searchFoods(q, { online: navigator.onLine });
    await foodSearchSheet(meal, { q, results: r.results, needsSignal: r.needsSignal });
  },
  foodPick: el => {
    const f = (ui.foodIndex && ui.foodIndex[el.dataset.id]) || foodPickFromUi(el.dataset.id);
    if (!f) return toast('Food not found');
    foodEntrySheet(el.dataset.meal || ui.food?.meal || 'snacks', f);
  },
  foodEdit: el => {
    const d = day(ui.dailyDate);
    const e = (d.foodLog || []).find(x => x.id === el.dataset.id);
    if (!e) return;
    foodEntrySheet(e.meal, entryPerServing(e), { existing: e });
  },
  foodEditNutri: () => foodNutriSheet(),
  foodNutriBack: () => { const p = ui.foodPick; if (p) foodEntrySheet(p.meal, p.food, { existing: p.existing }); },
  foodUseAlt: () => {
    const p = ui.foodPick; if (!p || !p.food.alt) return;
    const { alt, ...cur } = p.food;
    const next = { ...alt, barcode: cur.barcode, alt: { ...cur, issues: undefined }, sourceNote: alt.sourceNote, disagree: cur.disagree };
    next.issues = [...(cur.disagree ? [{ code: 'disagree', text: cur.disagree }] : []), ...checkFood(next)];
    foodEntrySheet(p.meal, next, { existing: p.existing });
  },
  foodNutriSave: () => {
    const p = ui.foodPick; if (!p) return;
    const form = nutriForm();
    if (!form.name) return toast('Enter a name');
    if (!(form.kcal || form.protein || form.carbs || form.fat)) return toast('Enter the label numbers');
    const my = saveMyFood({ ...p.food, ...form, foodId: p.food.foodId || p.food.id });
    if (p.existing) { // fix the logged entry: same number of servings, new label numbers → totals + protein tracker follow
      const d = day(ui.dailyDate);
      const servings = +p.existing.qty || ((+p.existing.grams || 0) / (+p.existing.servingGrams || 1)) || 1;
      const sc = scaleFood(my, { qty: servings });
      Object.assign(p.existing, sc, { name: my.name, unit: my.unit, source: 'mine', foodId: my.id, barcode: my.barcode, id: p.existing.id, ts: p.existing.ts, meal: p.existing.meal, fromSupp: p.existing.fromSupp });
      syncDay(d); save(); render(); closeSheet();
      return toast('Fixed — totals updated');
    }
    save();
    foodEntrySheet(p.meal, my);
    toast('Saved your numbers');
  },
  foodLog: el => {
    const pick = ui.foodPick; if (!pick) return;
    if (!pick.existing && pick.issues && pick.issues.length && el?.dataset?.confirm !== '1') return foodNutriSheet(); // never log numbers that fail the check without a confirm
    const meal = $('#fMeal')?.value || pick.meal;
    const grams = parseFloat($('#fGrams')?.value);
    if (!Number.isFinite(grams) || grams < 0) return toast('Enter an amount');
    const s = scaleFood(pick.food, { grams });
    const d = day(ui.dailyDate);
    if (pick.existing) {
      Object.assign(pick.existing, s, { meal, id: pick.existing.id, ts: pick.existing.ts, fromSupp: pick.existing.fromSupp, source: pick.existing.source || s.source });
      if (s.source !== 'quick') state.recentFoods = rememberRecent(state.recentFoods, pick.existing);
      syncDay(d);
    } else {
      addFoodEntry(d, { id: uid(), ts: nowFor(ui.dailyDate), meal, ...s, unit: unitOf(pick.food), ...(pick.issues && pick.issues.length ? { confirmed: true } : {}) });
    }
    closeSheet(); save(); render(); toast(pick.existing ? 'Saved' : 'Logged');
  },
  foodFav: el => {
    const d = day(ui.dailyDate);
    const e = (d.foodLog || []).find(x => x.id === el.dataset.id) || (ui.foodIndex && ui.foodIndex[el.dataset.id]);
    if (!e) return;
    state.favorites = toggleFavorite(state.favorites, e);
    save(); render();
    toast(isFavorite(state.favorites, e) ? 'Favorited' : 'Removed favorite');
  },
  foodFavPick: () => {
    if (!ui.foodPick) return;
    state.favorites = toggleFavorite(state.favorites, ui.foodPick.food);
    save();
    foodEntrySheet(ui.foodPick.meal, ui.foodPick.food, { existing: ui.foodPick.existing });
  },
  foodManual: el => foodManualSheet(el.dataset.meal || ui.food?.meal || 'snacks'),
  fQtyStep: el => { const i = $('#fQty'); if (!i) return; i.value = Math.max(0, +((parseFloat(i.value) || 0) + +el.dataset.d).toFixed(2)); i.dispatchEvent(new Event('input')); },
  foodManualBarcode: el => foodManualSheet(el.dataset.meal || ui.food?.meal || 'snacks', ui.food?.barcode || ''),
  foodManualLog: () => {
    const say = t => { const el = $('#mErr'); if (el) { el.hidden = false; el.textContent = t; } else toast(t); };
    const name = ($('#mName')?.value.trim()) || '';
    const grams = parseFloat($('#mGrams')?.value) || 100;
    const kcal = parseFloat($('#mKcal')?.value) || 0;
    const protein = parseFloat($('#mP')?.value) || 0;
    const fat = parseFloat($('#mF')?.value) || 0;
    const carbs = parseFloat($('#mC')?.value) || 0;
    if (!(kcal || protein || fat || carbs || name)) return say('Enter a name or calories / macros first.');
    if (!name && !(kcal || protein)) return say('Enter a food name, or at least calories or protein.');
    const meal = $('#mMeal')?.value || ui.food?.meal || 'snacks';
    const d = day(ui.dailyDate);
    const barcode = cleanBarcode(ui.food?.barcode || '');
    addFoodEntry(d, { id: uid(), ts: nowFor(ui.dailyDate), meal, name: name || 'Manual entry', foodId: barcode ? 'bc-' + barcode : '', source: 'manual', barcode, servingLabel: grams + ' g', servingGrams: grams, grams, qty: 1, kcal, protein, fat, carbs });
    if (ui.food) ui.food.barcode = '';
    closeSheet(); save(); render(); toast('Logged');
    if (tab !== 'food') { tab = 'food'; location.hash = 'food'; render(); }
  },
  foodQuick: () => foodQuickSheet(),
  foodQuickLog: () => {
    const kcal = parseFloat($('#qKcal')?.value) || 0;
    const protein = parseFloat($('#qP')?.value) || 0;
    const fat = parseFloat($('#qF')?.value) || 0;
    const carbs = parseFloat($('#qC')?.value) || 0;
    if (!(kcal || protein || fat || carbs)) return toast('Enter calories or macros');
    const name = ($('#qName')?.value.trim()) || 'Quick add';
    const d = day(ui.dailyDate);
    addFoodEntry(d, { id: uid(), ts: nowFor(ui.dailyDate), meal: 'snacks', name, foodId: '', source: 'quick', barcode: '', servingLabel: 'quick add', servingGrams: 0, grams: 0, qty: 1, kcal, protein, fat, carbs });
    closeSheet(); save(); render(); toast('Logged');
  },
  foodCopyY: () => {
    const y = ymd(addDays(parseYmd(ui.dailyDate), -1));
    const src = state.daily[y];
    if (!src?.foodLog?.length) return toast('Nothing logged yesterday');
    const d = day(ui.dailyDate);
    for (const e of src.foodLog) {
      const { fromSupp, ...rest } = e;
      addFoodEntry(d, { ...rest, id: uid(), ts: nowFor(ui.dailyDate) });
    }
    save(); render(); toast("Copied yesterday's foods");
  },
  foodMeals: () => foodMealsSheet(),
  foodMealNew: () => foodMealNewSheet(null),
  foodMealSaveSlot: el => foodMealNewSheet(el.dataset.meal),
  foodMealSlot: el => { ui.savedMealSlot = el.dataset.meal; render(); },
  foodMealCreate: el => {
    const fromSlot = el.dataset.from || '';
    const name = ($('#smName')?.value || '').trim();
    if (!name) return toast('Enter a meal name');
    let built;
    if (fromSlot) {
      const items = (day(ui.dailyDate).foodLog || []).filter(e => e.meal === fromSlot);
      if (!items.length) return toast('No foods in that meal yet');
      built = buildSavedMeal({ id: uid(), name, items });
    } else {
      const p = +($('#smProt')?.value || 0), k = +($('#smKcal')?.value || 0), c = +($('#smCarbs')?.value || 0), f = +($('#smFat')?.value || 0);
      if (!(p > 0 || k > 0)) return toast('Enter protein or calories');
      built = buildSavedMeal({ id: uid(), name, protein: p, kcal: k, carbs: c, fat: f, meal: ui.savedMealSlot || mealNow() });
    }
    state.savedMeals = [built, ...(state.savedMeals || [])].slice(0, 30);
    save(); closeSheet(); render(); toast(`Saved ${built.name}`);
  },
  foodMealLog: el => {
    const m = (state.savedMeals || []).find(x => x.id === el.dataset.id);
    if (!m) return;
    const d = day(ui.dailyDate);
    const slot = ui.savedMealSlot || mealNow();
    const entries = logSavedMealEntries(m, slot, nowFor(ui.dailyDate), uid);
    for (const e of entries) addFoodEntry(d, e);
    const mt = savedMealTotals(m);
    save(); render(); toast(`Logged ${m.name} (+${Math.round(mt.protein)} g protein)`);
  },
  foodMealDelInline: el => {
    const m = (state.savedMeals || []).find(x => x.id === el.dataset.id);
    state.savedMeals = (state.savedMeals || []).filter(x => x.id !== el.dataset.id);
    save(); render(); if (m) toast(`Removed ${m.name}`);
  },
  foodMealSave: () => {
    const n = (day(ui.dailyDate).foodLog || []).length;
    if (!n) return toast('Log some foods first');
    sheet(`<div class="eyebrow accent">Save meal</div><h2>Name this meal</h2>
      <input id="mealName" class="inp" type="text" value="Saved meal" aria-label="Meal name">
      <p class="muted sm">${n} food${n === 1 ? '' : 's'} from today will be saved.</p>
      <button class="btn primary xl" data-act="foodMealSaveGo">Save meal</button>
      <button class="btn ghost wide" data-act="closeSheet">Cancel</button>`);
  },
  foodMealSaveGo: () => {
    const name = ($('#mealName')?.value.trim()) || 'Saved meal';
    const items = (day(ui.dailyDate).foodLog || []).map(e => { const { id, fromSupp, ts, ...rest } = e; return rest; });
    if (!items.length) return toast('Log some foods first');
    state.savedMeals = [{ id: uid(), name, items }, ...(state.savedMeals || [])].slice(0, 20);
    save(); closeSheet(); toast('Meal saved');
  },
  foodMealApply: el => {
    const m = (state.savedMeals || []).find(x => x.id === el.dataset.id);
    if (!m) return;
    const d = day(ui.dailyDate);
    for (const e of m.items) addFoodEntry(d, { ...e, id: uid(), ts: nowFor(ui.dailyDate) });
    closeSheet(); save(); render(); toast(`Added ${m.name}`);
  },
  foodMealDel: el => {
    state.savedMeals = (state.savedMeals || []).filter(m => m.id !== el.dataset.id);
    save(); foodMealsSheet();
  },
  scanToday: el => { ui.dailyDate = ymd(); foodScanSheet(el.dataset.meal || mealNow()); },
  foodScan: el => { foodScanSheet(el.dataset.meal || ui.food?.meal || 'snacks'); },
  scanPlay: () => { ui.scanPaused = false; const inp = $('#barcodeIn'); if (inp) { inp.value = ''; inp.blur(); } lookupSay(''); const cb = $('#camPlay'); if (cb) { cb.hidden = true; cb.textContent = 'Start camera'; } ui.scan?.play?.(); const v = $('#scanVid'); v?.play?.().catch(() => {}); scanSay('Starting camera…', 'busy'); },
  foodBarcodeGo: async () => {
    if (ui.lookingUp) return;
    const code = cleanBarcode($('#barcodeIn')?.value || '');
    const meal = ui.food?.meal || 'snacks';
    if (!code) return lookupSay('Type the numbers under the barcode first.');
    if (code.length < 6) return lookupSay('That’s too short — type every digit under the bars.');
    if (!validGtin(code)) return lookupSay('That number doesn’t look right — check the digits (the last one is a check digit).');
    stopScan();
    // 1) his own corrected numbers, 2) built-in label fixes, 3) something he logged before — only if its numbers pass the check
    const mine = findLocalBarcode(code, state.myFoods);
    if (mine) { closeSheet(); return foodEntrySheet(meal, { ...mine, barcode: code, sourceNote: 'Your numbers' }); }
    const ver = verifiedFood(code);
    if (ver) { closeSheet(); return foodEntrySheet(meal, ver); }
    const local = findLocalBarcode(code, state.favorites, state.recentFoods);
    if (local && !checkFood(local).length) { closeSheet(); return foodEntrySheet(meal, { ...local, barcode: code, sourceNote: 'Logged before · ' + sourceText(local) }); }
    if (navigator.onLine === false) return lookupSay('No signal right now. Try again when you have signal, or use Quick add.');
    const btn = $('#lookupBtn'); ui.lookingUp = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Looking up…'; }
    lookupSay(`Looking up ${code}…`, 'busy');
    try {
      const food = await lookupBarcode(code, { onStep: src => lookupSay(`Looking up ${code} · ${src}…`, 'busy') });
      ui.foodIndex = { ...(ui.foodIndex || {}), [food.id]: food };
      closeSheet();
      foodEntrySheet(meal, food);
    } catch (err) {
      if (err && (err.code === 'notfound' || err.code === 'nonutrition')) { closeSheet(); return foodNotFoundSheet(meal, code, err.code); }
      lookupSay((err && err.message) || 'Lookup failed — tap Look up to try again.');
    } finally {
      ui.lookingUp = false;
      const b = $('#lookupBtn'); if (b) { b.disabled = false; b.textContent = 'Look up'; }
    }
  },
  supp: el => {
    const d = day(ui.dailyDate); const id = el.dataset.id; const x = state.supplements.find(y => y.id === id);
    d.suppProtein = d.suppProtein || {};
    if (d.supps[id]) { // uncheck: also remove the linked food / protein entry (once)
      delete d.supps[id];
      if (d.suppProtein[id]) { delProtein(d.suppProtein[id], { toastOff: true }); return; }
      syncDay(d); save(); render(); return;
    }
    d.supps[id] = nowFor(ui.dailyDate); save(); render();
    if (x && x.proteinG) sheet(`<div class="eyebrow accent">${esc(x.name)} ✓</div><h2>Add to protein tracker?</h2>
      <div class="row custom"><input id="spG" class="inp big" type="number" inputmode="numeric" value="${x.proteinG}" aria-label="Grams"><span class="unit">g protein</span></div>
      <button class="btn primary xl" data-act="suppAddP" data-id="${id}">Add protein</button><button class="btn ghost wide" data-act="closeSheet">Just check it off</button>`);
  },
  suppAddP: el => {
    const id = el.dataset.id; const x = state.supplements.find(y => y.id === id); const g = parseFloat($('#spG').value);
    closeSheet(); if (!(g > 0)) return;
    const d = day(ui.dailyDate);
    const shake = BUILTIN_BY_ID['protein-shake'];
    const eid = uid();
    const qty = shake && shake.protein ? g / shake.protein : 1;
    const s = shake ? scaleFood(shake, { qty }) : { name: x ? x.name : 'Shake', kcal: Math.round(g * 4), protein: g, fat: 0, carbs: 0, qty: 1, grams: 0, servingGrams: 0, servingLabel: '1 shake', foodId: 'protein-shake', source: 'builtin' };
    addFoodEntry(d, { id: eid, ts: d.supps[id] || nowFor(ui.dailyDate), meal: 'snacks', ...s, name: x ? x.name : s.name, fromSupp: id });
    d.suppProtein = d.suppProtein || {}; d.suppProtein[id] = eid;
    save(); render(); toast(`+${g} g protein`);
  },
  suppAdd: () => { state.supplements.push({ id: uid(), name: 'New supplement', amount: '', timing: 'morning' }); save(); render(); const els = document.querySelectorAll('[data-change=suppName]'); const el = els[els.length - 1]; if (el) { el.focus(); el.select(); } },
  suppDel: el => { const x = state.supplements.find(y => y.id === el.dataset.id); if (x && confirm(`Remove ${x.name}?`)) { state.supplements = state.supplements.filter(y => y !== x); save(); render(); } },
  suppMove: el => { const L = state.supplements; const i = L.findIndex(y => y.id === el.dataset.id); const j = i + +el.dataset.n; if (i < 0 || j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; save(); render(); },
  qfAdd: () => { state.quickFoods.push({ id: uid(), name: 'New food', g: 20 }); save(); render(); },
  qfDel: el => { state.quickFoods = state.quickFoods.filter(f => f.id !== el.dataset.id); save(); render(); },
  addK: el => {
    const n = +el.dataset.n; const d = day(ui.dailyDate);
    addFoodEntry(d, { id: uid(), ts: nowFor(ui.dailyDate), meal: 'snacks', name: 'Quick calories', qty: 1, grams: 0, servingGrams: 0, servingLabel: `+${n} kcal`, kcal: n, protein: 0, fat: 0, carbs: 0, source: 'quick' });
    save(); render();
  },
  addW: el => { const d = day(ui.dailyDate); d.waterOz = Math.max(0, d.waterOz + +el.dataset.n); save(); render(); },
  sleep: el => { const d = day(ui.dailyDate); d.sleep = Math.max(0, Math.min(14, (d.sleep ?? 7) + (d.sleep == null ? 0 : +el.dataset.n))); save(); render(); },
  dz: el => { const d = day(ui.dailyDate); d.dizzy = el.dataset.v === 'yes'; if (d.dizzy) state.dizzyEvents.push({ ts: new Date().toISOString(), sessionId: null, note: 'daily log' }); save(); render(); },
  sleepOpen: () => { ui.dailyDate = ymd(); go('sleep'); },
  sleepDay: el => { const k = el.dataset.k; if (!k || k > ymd()) return; ui.dailyDate = k; render(); },
  dday: el => { const nd = addDays(parseYmd(ui.dailyDate), +el.dataset.n); if (nd > new Date()) return; ui.dailyDate = ymd(nd); render(); },
  weighIn: () => { const v = parseFloat($('#wiVal').value); if (!(v > 50)) return toast('Enter your weight'); addBw(ymd(), v); },
  addBw: () => { const v = parseFloat($('#bwVal').value); const dt = $('#bwDate').value; if (!(v > 50) || !dt) return toast('Enter date and weight'); addBw(dt, v); },
  delBw: el => { if (confirm('Delete this weigh-in?')) { state.bodyweight = state.bodyweight.filter(b => b.date !== el.dataset.d); save(); render(); } },
  addWaist: () => { const v = parseWaist($('#waistVal').value); const dt = $('#waistDate').value; if (v == null || !/^\d{4}-\d{2}-\d{2}$/.test(dt || '')) return toast('Enter a waist from 10 to 80 in'); day(dt).waist = v; save(); render(); toast(`Saved waist ${v.toFixed(1)} in`); },
  delWaist: el => { if (confirm('Delete this waist check?')) { const d = state.daily[el.dataset.d]; if (d) delete d.waist; save(); render(); } },
  moreSessions: () => {
    const old = ui.sessionLimit || 12;
    ui.sessionLimit = old + 12;
    $('#sessionResults').innerHTML = historyResults();
    document.querySelectorAll('#sessionResults .sessionOpen')[old]?.focus({ preventScroll: true });
  },
  delSession: el => {
    const rec = state.sessions.find(s => s.id === el.dataset.id);
    if (rec && confirm(`Delete ${rec.workoutName} from ${rec.date}? This cannot be undone.`)) {
      closeSheet(); state.sessions = state.sessions.filter(s => s.id !== el.dataset.id); save(); render(); } },
  metric: el => { ui.metric = el.dataset.m; render(); },
  cal: el => { ui.calMonth = new Date(ui.calMonth.getFullYear(), ui.calMonth.getMonth() + +el.dataset.n, 1); render(); },
  newCycle: () => { state.settings.cycleStart = ymd(mondayOf(new Date())); save(); render(); toast('Week 1 starts this week'); },
  testAlarm: () => alarm(),
  summary: el => summarySheet(el.dataset.id),
  summaryShare: async el => {
    const sm = sessionSummary(el.dataset.id); if (!sm) return; const text = summaryText(sm);
    if (navigator.share) { try { await navigator.share({ title: 'Forge workout', text }); return; } catch (err) { if (err && err.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast('Summary copied'); } catch { toast('Copy failed'); }
  },
  exNote: el => exNoteSheet(el.dataset.ex),
  exNoteSave: el => { const v = ($('#exNoteText')?.value || '').trim(); if (v) state.exNotes[el.dataset.ex] = v.slice(0, 140); else delete state.exNotes[el.dataset.ex]; save(); closeSheet(); render(); toast(v ? 'Note saved' : 'Note cleared'); },
  exNoteClear: el => { delete state.exNotes[el.dataset.ex]; save(); closeSheet(); render(); toast('Note cleared'); },
  resetProgram: () => { if (confirm(COPY.programDefaultConfirm)) { resetProgram(); render(); } },
  backupShare: async () => {
    const r = await shareOrDownloadBackup(state);
    if (r === 'aborted') return toast('Backup cancelled');
    state.settings.lastBackupAt = new Date().toISOString(); save(); render();
    toast(r === 'shared' ? 'Shared — pick Drive in the sheet' : 'Backup downloaded');
  },
  checkIn: () => checkInSheet(),
  checkInCopy: async () => {
    const c = buildCheckIn(new Date());
    try { await navigator.clipboard.writeText(c.text); toast(COPY.checkinCopied); }
    catch { checkInSheet(); toast('Open check-in to copy'); }
  },
  checkInShare: async () => {
    const c = buildCheckIn(new Date());
    if (navigator.share) {
      try { await navigator.share({ title: 'Forge weekly check-in', text: c.text }); toast('Shared'); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(c.text); toast(COPY.checkinCopied); } catch { toast('Copy failed'); }
  },
  export: async () => {
    const r = await shareOrDownloadBackup(state);
    if (r === 'aborted') return;
    state.settings.lastBackupAt = new Date().toISOString(); save(); render();
    toast(r === 'shared' ? 'Shared — pick Drive in the sheet' : 'Backup downloaded');
  },
  import: () => $('#importFile').click(),
  renphoPick: () => $('#renphoFile').click(),
  garminPick: () => $('#garminFile').click(),
  garminAutoReview: () => { const p = pendingReview(); if (!p) return; ui.garmin = { parsed: p, since: 'all', use: new Set(), plan: null }; garminSheet(); },
  garminSince: el => { ui.garmin.since = el.dataset.v; garminSheet(); },
  garminUse: el => { const G = ui.garmin; if (el.dataset.v === 'garmin') G.use.add(el.dataset.k); else G.use.delete(el.dataset.k); garminSheet(); },
  garminAll: el => { const G = ui.garmin; G.use = el.dataset.v === 'garmin' ? new Set(G.plan.conflicts.map(c => c.key)) : new Set(); garminSheet(); },
  garminImport: () => {
    const G = ui.garmin; if (!G || !G.plan) return; const done = applyImport(state, G.plan, [...G.use]); save(); closeSheet(); historyRestored(); ui.garmin = null; render();
    toast(`Imported ${done.activities} workouts, ${done.steps} step days, ${done.sleep} nights, ${done.weights} weigh-ins${done.keptMine ? ` · kept ${done.keptMine} of yours` : ''}`);
  },
  garminClear: () => {
    if (!confirm('Remove all imported Garmin workouts and Garmin day records from Forge? Steps, sleep and weights you accepted stay.')) return;
    state.activities = []; state.garminDays = []; save(); render(); toast('Garmin import data removed');
  },
  renphoUnit: el => { ui.renpho.unit = el.dataset.u; renphoSheet(); },
  renphoMode: el => { ui.renpho.mode = el.dataset.m; renphoSheet(); },
  renphoImport: () => {
    const R = ui.renpho; const p = parseRenpho(R.text, { unit: R.unit || undefined }); if (!p.ok) return;
    const m = mergeBodyweight(state.bodyweight, p.rows, R.mode, { bodyComp: R.comp });
    state.bodyweight = m.list; save(); closeSheet(); ui.renpho = null; render();
    toast(`Imported ${m.added} new day${m.added === 1 ? '' : 's'}${m.updated ? `, ${m.updated} updated` : ''}${m.kept ? `, ${m.kept} kept` : ''}`);
  },
  checkUpdates: async () => {
    const b = document.getElementById('checkUpdatesBtn');
    if (b) { b.disabled = true; b.textContent = 'Checking…'; }
    try { await checkForUpdates({ manual: true }); }
    finally { if (b) { b.disabled = false; b.textContent = 'Check for updates'; } render(); }
  },
  applyUpdate: () => applyUpdate(),
  repairApp: () => repairApp(),
  resetAll: () => { if (confirm('Erase ALL data on this device? Export a backup first.') && confirm('Really erase everything?')) { forgetSync(); resetAll(); stopTimer(); render(); toast('All data erased'); } },
  timerAdd: el => {
    if (!state.timer) return;
    const delta = +el.dataset.n;
    state.timer.end += delta * 1000;
    state.timer.total = Math.max(1, (state.timer.total || 1) + delta);
    if (state.timer.end <= Date.now()) { stopTimer(); return; }
    save(); renderTimer();
  },
  timerSkip: () => stopTimer(),
  toggleChime: () => {
    unlockAudio();
    const next = state.settings.restChime === false;
    state.settings.restChime = next;
    state.settings.sound = next;
    save(); renderTimer(); toast(next ? 'Rest chime on' : 'Rest chime muted');
  },
  recMuscle: el => {
    const m = el.dataset.m; if (!m || !MUSCLES[m]) return;
    ui.recMuscle = ui.recMuscle === m ? null : m;
    render();
    if (ui.recMuscle) {
      const card = $('#recDetail');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  },
  recMuscleClear: () => { ui.recMuscle = null; render(); },
  recLibJump: el => { ui.libMuscle = el.dataset.g || ''; go('library'); },
  gainPeriod: el => { ui.gainPeriod = el.dataset.p || '30d'; render(); },
  gainView: el => { ui.gainView = el.dataset.v === 'back' ? 'back' : 'front'; render(); },
  gainMuscle: el => {
    const m = el.dataset.m;
    if (!m || !MUSCLES[m]) return;
    ui.gainMuscle = m;
    const onFront = FRONT_MUSCLES.includes(m), onBack = BACK_MUSCLES.includes(m);
    if (ui.gainView === 'front' && !onFront && onBack) ui.gainView = 'back';
    else if (ui.gainView === 'back' && !onBack && onFront) ui.gainView = 'front';
    render();
    const d = $('#gainDetail');
    if (d && el.closest('#gainList')) d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },
  gainClose: () => { ui.gainMuscle = null; render(); },
  ...injectionActs,
  ...celebrateActs,
  ...testerActs,
  ...planBuilderActs,
};

function mealNow() { return mealForTime(new Date()); }
const APP_VERSION = '2.19.0';
const SCAN_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M7 8v8M10 8v8M12.5 8v8M15 8v8M17 8v8" stroke="currentColor" stroke-width="1.6"/></svg>';
function mealLabel(id) { return (MEALS.find(m => m[0] === id) || [, 'Snacks'])[1]; }
function nowFor(k) { return k === ymd() ? new Date().toISOString() : new Date(parseYmd(k).getTime() + 12 * 3600000).toISOString(); }
function addProtein(g, label) {
  const d = day(ui.dailyDate);
  const grams = Math.round(+g);
  if (!(grams > 0)) return;
  addFoodEntry(d, {
    id: uid(), ts: nowFor(ui.dailyDate), meal: 'snacks', name: label || 'Protein',
    qty: 1, grams: 0, servingGrams: 0, servingLabel: `+${grams} g`,
    kcal: grams * 4, protein: grams, fat: 0, carbs: 0, source: 'quick',
  });
  save(); render();
  toast(`+${grams} g${label ? ' · ' + label : ''}`);
}
function delProtein(id, { toastOff = false } = {}) {
  const d = day(ui.dailyDate);
  d.foodLog = (d.foodLog || []).filter(e => e.id !== id);
  d.proteinLog = (d.proteinLog || []).filter(e => e.id !== id);
  if (d.suppProtein) for (const [k, v] of Object.entries(d.suppProtein)) if (v === id) delete d.suppProtein[k];
  applySyncedTotals(d); // recompute first, or the legacy path in syncDay turns stale kcal into a phantom 'Logged calories' entry
  syncDay(d); save(); render();
  if (!toastOff) toast('Entry deleted');
}

function addBw(date, lb) {
  state.bodyweight = state.bodyweight.filter(b => b.date !== date); state.bodyweight.push({ date, lb });
  state.bodyweight.sort((a, b) => a.date.localeCompare(b.date)); save(); render(); toast(`Saved ${lb} lb`); setTimeout(celebrateCheck, 900);
}

const changes = {
  renphoComp: el => { ui.renpho.comp = el.checked; },
  inc: el => { const v = parseFloat(el.value); const def = defaultIncrement(exercise(el.dataset.id)); if (v > 0 && v !== def) state.settings.increments[el.dataset.id] = v; else delete state.settings.increments[el.dataset.id]; save(); toast('Weight step saved'); },
  badDayPre: el => { ui.badDay = el.checked; if (ui.pre && $('#sheet').classList.contains('open')) precheckSheet(ui.pre.w); else render(); },
  badDay: el => { state.active.badDay = el.checked; save(); render(); },
  adaptive: el => { state.settings.adaptive = !!el.checked; save(); render(); toast(el.checked ? 'Adaptive plan on' : 'Fixed plan: same weights, plan reps'); },
  progEx: el => { ui.progEx = el.value; render(); },
  suppName: el => { const x = state.supplements.find(y => y.id === el.dataset.id); if (x) { x.name = el.value; delete x.example; save(); } },
  suppProt: el => { const x = state.supplements.find(y => y.id === el.dataset.id); if (x) { const g = Math.max(0, +el.value || 0); if (g) x.proteinG = g; else delete x.proteinG; save(); } },
  suppAmt: el => { const x = state.supplements.find(y => y.id === el.dataset.id); if (x) { x.amount = el.value; delete x.example; save(); } },
  suppTiming: el => { const x = state.supplements.find(y => y.id === el.dataset.id); if (x) { x.timing = el.value; delete x.example; save(); render(); } },
  qfName: el => { const f = state.quickFoods.find(y => y.id === el.dataset.id); if (f) { f.name = el.value; save(); } },
  qfG: el => { const f = state.quickFoods.find(y => y.id === el.dataset.id); if (f) { f.g = Math.max(0, +el.value || 0); save(); } },
  setK: el => { /* kcal is derived from the food log */ },
  setSteps: el => { day(ui.dailyDate).steps = Math.max(0, +el.value || 0); save(); render(); },
  setSleep: el => { day(ui.dailyDate).sleep = el.value === '' ? null : +el.value; save(); render(); },
  dzNote: el => { day(ui.dailyDate).dizzyNote = el.value; save(); },
  sched: el => { const v = el.value; state.settings.schedule[+el.dataset.d] = v.startsWith('lift:') ? { type: 'lift', workout: v.slice(5) } : { type: v }; save(); toast('Schedule saved'); },
  cardioSauna: el => { cardioForm().sauna = el.checked; syncCardioInputs(); render(); },
  cardioBad: el => { const f = cardioForm(); f.bad = el.checked; syncCardioInputs(); render(); },
  weeklyTarget: el => { state.settings.weeklyTarget = Math.max(1, Math.min(7, +el.value || 4)); save(); },
  cycleStart: el => { if (el.value) { state.settings.cycleStart = el.value; save(); render(); } },
  deloadEnabled: el => { state.settings.deloadEnabled = el.checked; save(); render(); },
  restFirst: el => { state.settings.rest.first = +el.value; save(); render(); },
  restOther: el => { state.settings.rest.other = +el.value; save(); render(); },
  restSuperset: el => { state.settings.rest.superset = +el.value; save(); render(); },
  sound: el => { state.settings.sound = el.checked; state.settings.restChime = el.checked; save(); },
  restChime: el => { state.settings.restChime = el.checked; state.settings.sound = el.checked; if (el.checked) unlockAudio(); save(); renderTimer(); },
  vibrate: el => { state.settings.vibrate = el.checked; save(); },
  voice: el => { state.settings.voice = el.checked; save(); },
  voiceWarn: el => { state.settings.voiceWarn = el.checked; save(); },
  restNotify: async el => {
    if (!el.checked) { state.settings.restNotify = false; save(); return; }
    if (!('Notification' in window)) { el.checked = false; return toast('Notifications not supported here'); }
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    state.settings.restNotify = p === 'granted'; el.checked = state.settings.restNotify; save();
    toast(p === 'granted' ? 'Rest notifications on' : 'Notifications blocked — allow them in Chrome site settings');
  },
  barWeight: el => { state.settings.barWeight = Math.max(0, +el.value || 45); save(); toast('Bar weight saved'); },
  trapBarWeight: el => { state.settings.trapBarWeight = Math.max(0, +el.value || 45); save(); toast('Trap bar weight saved'); },
  target: el => { state.settings.targets[el.dataset.k] = Math.max(0, +el.value || 0); save(); toast('Saved'); },
  goalWeight: el => { state.settings.goalWeight = +el.value || 200; save(); },
  wname: el => { state.program.workouts[+el.dataset.w].name = el.value; save(); },
  pex: el => { state.program.workouts[+el.dataset.w].exercises[+el.dataset.x].ex = el.value; save(); toast('Program updated'); },
  psets: el => { state.program.workouts[+el.dataset.w].exercises[+el.dataset.x].sets = Math.max(1, Math.min(6, +el.value || 3)); save(); },
  plo: el => { state.program.workouts[+el.dataset.w].exercises[+el.dataset.x].reps[0] = Math.max(1, +el.value || 1); save(); },
  phi: el => { state.program.workouts[+el.dataset.w].exercises[+el.dataset.x].reps[1] = Math.max(1, +el.value || 1); save(); },
  ...injectionChanges,
  ...celebrateChanges,
  ...testerChanges,
};

// =========================================================== timer / audio / wake lock
let actx = null;
function unlockAudio() { try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { } }
function beep(t0, f, dur) { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); o.connect(g).connect(actx.destination); o.start(t0); o.stop(t0 + dur + 0.02); }
function speak(text) {
  try {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1; u.pitch = 1; u.volume = 1;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch (e) { }
}
function playChime() {
  unlockAudio();
  if (!actx) return;
  try {
    const t0 = actx.currentTime;
    const tone = (start, freq, dur, peak = 0.28) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(peak, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.connect(g).connect(actx.destination);
      o.start(start);
      o.stop(start + dur + 0.03);
    };
    tone(t0, 880, 0.22, 0.26);
    tone(t0 + 0.18, 1318.5, 0.42, 0.30);
  } catch (e) { }
}
function alarm() {
  if (state.settings.vibrate && navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]);
  if (state.settings.restChime !== false && state.settings.sound !== false) playChime();
  if (state.settings.voice !== false) speak('Rest over, next set');
}
function startTimer(sec, label) { state.timer = { end: Date.now() + sec * 1000, total: sec, label, warned: false, fired: false }; save(); renderTimer(); }
function stopTimer() { state.timer = null; save(); renderTimer(); }
function renderTimer() {
  const el = $('#timer'); const t = state.timer;
  if (!t || !state.active) { el.classList.remove('show'); el.innerHTML = ''; document.body.classList.remove('hastimer'); return; }
  const left = Math.max(0, Math.ceil((t.end - Date.now()) / 1000));
  const chimeOn = state.settings.restChime !== false && state.settings.sound !== false;
  if (!el.classList.contains('show') || !el.querySelector('.tleft')) {
    el.innerHTML = `<div class="tbar"><i></i></div><div class="trow"><button type="button" class="tbtn" data-act="timerAdd" data-n="-15">−15s</button>
      <div class="tmid"><small class="tlabel">REST · next set</small><b class="tleft"></b></div><button type="button" class="tbtn" data-act="timerAdd" data-n="15">+15s</button><button type="button" class="tbtn tchime" data-act="toggleChime" aria-label="Toggle rest chime" aria-pressed="${chimeOn}">${chimeOn ? '🔔' : '🔕'}</button><button type="button" class="tbtn skip" data-act="timerSkip">Skip</button></div>`;
    el.classList.add('show');
  } else {
    const cb = el.querySelector('.tchime');
    if (cb) { cb.textContent = chimeOn ? '🔔' : '🔕'; cb.setAttribute('aria-pressed', String(chimeOn)); }
  }
  document.body.classList.add('hastimer');

  el.querySelector('.tleft').textContent = left ? fmtSec(left) : 'GO!';
  const tl = el.querySelector('.tlabel'); const want = `REST · ${t.label && /^next: /.test(t.label) ? t.label.slice(6) : 'next set'}`; if (tl && tl.textContent !== want) tl.textContent = want;
  el.querySelector('.tbar i').style.width = `${(left / t.total) * 100}%`;
  el.classList.toggle('done', !left);
}
function tick() {
  const t = state.timer;
  if (t) {
    const left = Math.ceil((t.end - Date.now()) / 1000);
    if (!t.warned && left > 0 && left <= 10 && state.settings.voiceWarn !== false) {
      t.warned = true; save();
      speak('10 seconds');
      if (state.settings.vibrate && navigator.vibrate) navigator.vibrate([80, 60, 80]);
    }
    if (!t.fired && Date.now() >= t.end) { t.fired = true; save(); alarm(); if (document.hidden) notifyRest(t); setTimeout(() => { if (state.timer && state.timer.fired) stopTimer(); }, 4000); }
    renderTimer();
  }
  const e = $('#elapsed'); if (e && state.active) e.textContent = fmtSec((Date.now() - new Date(state.active.start)) / 1000);
}
// Rest-over notification when the app is in the background (Strong / Hevy style).
let notifyT = null;
async function notifyRest(t) {
  if (!state.settings.restNotify || t.notified || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  t.notified = true; save();
  const opts = { body: `Next set${t.label ? ' · ' + t.label : ''}. Leave 2 in the tank.`, tag: 'rep-rest', renotify: true, vibrate: [400, 150, 400], icon: 'icons/icon-192-v232.png', badge: 'icons/icon-192-v232.png' };
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) return reg.showNotification('Rest over 💪', opts); new Notification('Rest over 💪', opts); } catch (e) { }
}
function scheduleRestNotify() {
  clearTimeout(notifyT); notifyT = null;
  const t = state.timer;
  if (!document.hidden || !t || t.fired || !state.active || !state.settings.restNotify) return;
  notifyT = setTimeout(() => { const cur = state.timer; if (cur && document.hidden && !cur.notified) notifyRest(cur); }, Math.max(0, t.end - Date.now()));
}
async function clearRestNotify() { try { const reg = await navigator.serviceWorker?.getRegistration(); (await reg?.getNotifications({ tag: 'rep-rest' }) || []).forEach(n => n.close()); } catch (e) { } }

let wl = null;
async function wake(on) { try { if (on && 'wakeLock' in navigator) wl = await navigator.wakeLock.request('screen'); else if (!on && wl) { await wl.release(); wl = null; } } catch (e) { } }

let toastT;
function toast(msg) { const el = $('#toast'); el.textContent = demoText(msg); el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800); }

// =========================================================== wiring
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab]');
  if (t && t.closest('.tabbar')) return go(t.dataset.tab);
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled && actions[el.dataset.act]) { e.preventDefault(); actions[el.dataset.act](el, e); }
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target && e.target.closest ? e.target.closest('.m-hit[data-act]') : null;
  if (el && actions[el.dataset.act]) { e.preventDefault(); actions[el.dataset.act](el, e); }
});
document.addEventListener('input', e => {
  if (e.target.id !== 'sessionSearch') return;
  ui.sessionQuery = e.target.value;
  ui.sessionLimit = 12;
  $('#sessionResults').innerHTML = historyResults();
});
document.addEventListener('input', e => { if (e.target && e.target.id === 'libQ') { ui.libQ = e.target.value; libFilter(); } });
document.addEventListener('toggle', e => { // remember which Settings groups are open
  const d = e.target; if (!d || !d.matches || !d.matches('details.sgroup')) return;
  if (d.open) ui.setOpen.add(d.dataset.sec); else ui.setOpen.delete(d.dataset.sec);
  try { sessionStorage.setItem('forge.setOpen', JSON.stringify([...ui.setOpen])); } catch {}
}, true);
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && changes[el.dataset.change]) changes[el.dataset.change](el); });
document.addEventListener('input', e => {
  const el = e.target; if (el.dataset.input !== 'set' || !state.active) return;
  const s = visible(state.active)[+el.dataset.i].sets[+el.dataset.j]; s[el.dataset.f] = el.value === '' ? '' : +el.value; save();
});
document.addEventListener('pointerdown', unlockAudio, { once: true });
let sw = null;
document.addEventListener('pointerdown', e => { const row = e.target.closest('.swipe'); if (row && !e.target.closest('button')) sw = { row, x: e.clientX, y: e.clientY, dx: 0 }; });
document.addEventListener('pointermove', e => {
  if (!sw) return; sw.dx = Math.min(0, e.clientX - sw.x);
  if (Math.abs(e.clientY - sw.y) > 30 && Math.abs(sw.dx) < 20) { sw.row.style.transform = ''; sw = null; return; }
  sw.row.style.transform = `translateX(${sw.dx}px)`; sw.row.classList.toggle('arm', sw.dx < -90);
});
const endSwipe = () => { if (!sw) return; const { row, dx } = sw; sw = null; if (dx < -90) { row.style.transform = 'translateX(-110%)'; setTimeout(() => delProtein(row.dataset.id), 150); } else { row.style.transform = ''; row.classList.remove('arm'); } };
document.addEventListener('pointerup', endSwipe); document.addEventListener('pointercancel', endSwipe);
document.addEventListener('change', e => {
  if (e.target.id === 'renphoFile') {
    const f = e.target.files[0]; if (!f) return; const rd = new FileReader();
    rd.onload = () => { ui.renpho = { text: String(rd.result), name: f.name, unit: null, mode: 'keep', comp: true }; e.target.value = ''; renphoSheet(); };
    rd.readAsText(f); return;
  }
  if (e.target.id === 'garminFile') { const fs = Array.from(e.target.files || []); if (!fs.length) return; garminOpen(fs).finally(() => { e.target.value = ''; }); return; }
  if (e.target.id !== 'importFile') return; const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try { const j = JSON.parse(r.result); const data = j.data || j; if (!Array.isArray(data.sessions)) throw new Error('bad file');
      if (confirm(`Restore backup with ${data.sessions.length} sessions? This replaces data on this device.`)) { replaceState(data); render(); toast('Backup restored'); historyRestored(); setTimeout(celebrateCheck, 600); }
    } catch (err) { toast('Not a valid Forge backup'); }
  };
  r.readAsText(f);
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { clearRestNotify(); if (state.active) wake(true); } scheduleRestNotify(); tick(); });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABS.includes(h) && h !== tab) { closeSheet(); tab = h; render(); } });

setInterval(tick, 250);
// Home-screen shortcuts (long-press the Forge icon): ?go=workout | food | weigh
let shortcut = new URLSearchParams(location.search).get('go'); let scanShortcut = false;
if (shortcut) {
  if (shortcut === 'scan') shortcut = 'food', scanShortcut = true;
  history.replaceState(null, '', location.pathname + (shortcut === 'food' ? '#food' : shortcut === 'weigh' ? '#progress' : '#today'));
  tab = shortcut === 'food' ? 'food' : shortcut === 'weigh' ? 'progress' : 'today';
}
initInjection({ render, toast, esc, shortDate, fmtTime, nowFor, ui, $, WD, WD_LONG });
render();
testerBoot();
if (lastFinalize && lastFinalize.saved) toast(`Saved ${lastFinalize.workout} (${lastFinalize.sets} set${lastFinalize.sets === 1 ? '' : 's'}) from last time`);
if (shortcut === 'food') { ui.dailyDate = ymd(); scanShortcut ? foodScanSheet(mealNow()) : foodSearchSheet(mealNow()); }
else if (shortcut === 'weigh') setTimeout(() => { const el = $('#bwVal'); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } }, 60);
else if (shortcut === 'workout' && !state.active) { const w = nextInRotation().id; if (!doneSessions().some(x => x.date === ymd() && x.workoutId === w)) precheckSheet(w); }
if (state.active) wake(true);
// v2.2.0 sync: wait while a workout is running or a sheet is open, so nothing changes under his thumb
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'syncToken'; };

/** Read garmin.json with the gist access already saved on this phone. Does not merge phone-to-phone workout sync. */
function pullGarminQuietly() {
  if (!FEATURES.garminAuto || DEMO_EDITION) return;
  try {
    if (localStorage.getItem('forge.demo') === '1') return;
    const token = localStorage.getItem(TOKEN_KEY) || '';
    const meta = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {};
    if (!token || !meta.gistId) return;
    pullGarminAuto({ token, gistId: meta.gistId, state, save }).then(g => {
      if (g && g.changed && !document.querySelector('#sheet.open')) render();
    }, () => {});
  } catch { /* private mode or bad saved meta: Garmin file import still works */ }
}

// v2.19.0: iPhone-only. Phone-to-phone gist sync is off and its Settings controls are gone.
// Garmin's daily file can still be read quietly when this phone already has the saved gist access.
pullGarminQuietly();
initCelebrate({ render, toast, kick: () => {}, syncConnected: () => false });
celebrateBoot();
function updateBusy() {
  const a = document.activeElement;
  return {
    active: !!state.active,
    typing: !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'syncToken',
    sheetOpen: !!document.querySelector('#sheet.open')
  };
}
initUpdates({ version: APP_VERSION, save, busy: updateBusy, toast });

// test hook (used by scripts/e2e.mjs)
window.__rep = {
  get state() { return state; }, render, save, programWeek, suggest, deloadPrompt, injectionStatus, suppAdherence, injLine, maybeStartCycle,
  checkForUpdates, applyUpdate, repairApp, showUpdateBar, APP_VERSION,
  milestones: { computeWins, planCelebration, check: celebrateCheck, preview: celebratePreviewNow, dismiss: celebrateDismiss, showing: celebrateShowing },
  buildCheckIn, estimateExpenditure, sessionSummary, summarySheet, compareSet, plateBreakdown, formatPlates, wantsPlates, barFor,
  lossRate, projectGoal, muscleRiskFlag, movingAverage,
  swapSuggestion, shareOrDownloadBackup, embedUrl, watchUrl, demoUrl,
  searchFoods, lookupBarcode, syncedTotals, scaleFood, mealForTime, syncStatus, syncNow, syncDiagnostics, nextInRotation, finishSession, decodeBarcodeImage, goDaily: k => { ui.dailyDate = k; tab = 'daily'; location.hash = 'daily'; render(); },
  goFood: k => { ui.dailyDate = k; tab = 'food'; location.hash = 'food'; render(); },
};
