// Personal (default) edition. The tester build overwrites this file in dist/tester/src/.
import { isGeneratedPlan } from './program.js';
import { applySupplementSchedule } from './supp-schedule.js';
export const IS_TESTER = false;
export const EDITION_ID = 'personal';
export const EDITION_LABEL = 'Forge';
export const STORAGE_KEY = 'rep-workout.v1';
export const TOKEN_KEY = 'rep-sync.token';
export const META_KEY = 'rep-sync.meta';
export const SNAP_KEY = 'rep-sync.presync-backup';
export const GIST_DESC = 'Rep sync';
export const FEATURES = { injections: true, personalMigrations: true, garminAuto: true, periodized: true, cardio: true }; // cardio: Monday Zone 2 cardio + Sunday Upper A (v2.13.0, personal only; the tester keeps the old week). periodized: Coach Brooke's 12-month plan (v2.11.0)
export const EXTRA_SETTINGS = {
  injectionDay: 6,
  injectionWindowDays: 2,
  injectionDose: '',
};
export const suppAmount = s => (s && (s.amount || s.dose)) || '';
export function migrateState(out) {
  if (out.program && typeof out.program.name === 'string') out.program.name = out.program.name.replace(/Coach Dre\b/g, 'Coach Brooke');
  if (Array.isArray(out.supplements)) {
    for (const s of out.supplements) {
      if (s && s.dose && !s.amount) s.amount = s.dose;
    }
  }
  // Approved supplement schedule: personal profile only, never the investor demo sandbox.
  if (!DEMO_EDITION) applySupplementSchedule(out);
  return out;
}
const BASE_COPY = {
  userName: 'Marquan',
  niceWork: 'Nice work, Marquan.',
  coachName: 'Coach Brooke',
  programDefaultBtn: 'Reset program to Coach Brooke default',
  programDefaultConfirm: 'Reset program to Coach Brooke default? Your logs are kept.',
  checkinEyebrow: 'Coach Brooke check-in',
  checkinBtn: '📋 Weekly check-in for Coach Brooke',
  checkinSheetEyebrow: 'Coach Brooke',
  checkinSheetTitle: 'Weekly check-in',
  checkinPaste: 'Paste this into a text to Coach Brooke. Numbers come from your last week of logs.',
  checkinCopied: 'Copied — paste to Coach Brooke',
  targetsEyebrow: 'Coach Brooke targets',
  appetiteHint: 'If appetite is low on tirzepatide, use shakes / Greek yogurt and smaller, more frequent meals.',
  expenditureHint: 'Suggestion only — Coach Brooke sets your targets. Early cut weeks include water weight.',
  volumeHint: "Working sets done vs Coach Brooke's full week (secondary muscles count ½).",
  deloadEyebrow: 'Coach Brooke deload rule',
  swapsEyebrow: 'Coach Brooke swaps',
  swapsEmpty: "Coach Brooke hasn't listed swaps for this lift — ask Brooke if the machine is taken.",
  foodFlag: "Flag for Coach Brooke: her rule is food back to 2,000 kcal if you're dizzy or lifts stall. Forge won't change your targets on its own, so tell her.",
  dizzyRepeat: '2 dizziness logs in 14 days: tell your prescriber (Coach Brooke\'s rule).',
  dizzyKeeps: 'If dizziness keeps happening, tell your prescriber/doctor.',
  safetyTell: 'Tell your prescriber about repeated dizziness.',
  safetyLine: 'Carbs + protein 1–2 h before lifting, plus electrolytes. Dizzy = stop; if it happens again, tell your prescriber.',
  dizzyAdvice: "Tell your prescriber about this episode (you're on tirzepatide).",
  settingsFoot: 'personal use · updates install on their own. If one is waiting, tap Update, or Settings → Check for updates.',
  suppBlurb: 'Daily checklist on the Daily tab. Reorder with ↑ ↓. Tirzepatide is added automatically on injection due days (see below).',
  amtPlaceholder: 'Dose',
  amtLabel: 'Dose',
  askCoachFast: add => `Ask Coach Brooke about ~+${Math.abs(add)} kcal/day (mostly carbs around training).`,
  askCoachSlow: 'Check logging (oils, sauces, drinks) for a week before changing anything, then ask Coach Brooke.',
  underTargetNote: under => ` You're averaging ${Math.round(under)} kcal under target — on tirzepatide, eating up to target (and 210 g protein) protects muscle.`,
  fastCutFlag: pct => `Losing ~${pct}% bodyweight/week for 2+ weeks (faster than ~1.5%). Check protein (210 g) and tell Coach Brooke — fast cuts can cost muscle on tirzepatide.`,
  strengthDropFlag: n => `${n} lifts have dropped ~3%+ e1RM while cutting. Hit 210 g protein and tell Coach Brooke.`,
  proteinFloorCue: '180 g low-appetite floor on tirzepatide',
};
// v2.5.0: plan wording when a plan from the plan builder is active (Coach Brooke's wording stays on her plan).
const BUILT_PLAN_COPY = {
  volumeHint: 'Working sets done vs your plan\'s full week (secondary muscles count ½).',
  deloadEyebrow: 'Deload rule',
  swapsEyebrow: 'Swaps',
  swapsEmpty: 'No swaps listed for this lift with your equipment.',
  foodFlag: "Dizzy or lifts stalling? Eat more before training. Forge won't change your targets on its own.",
  dizzyRepeat: '2 dizziness logs in 14 days: tell your prescriber.',
  coachName: 'Your plan',
  programDefaultBtn: 'Reset program',
  programDefaultConfirm: 'Reset program? Your logs are kept.',
  checkinEyebrow: 'Weekly check-in',
  checkinBtn: '📋 Weekly check-in',
  checkinSheetEyebrow: 'Check-in',
  checkinPaste: 'Copy this summary to share your week. Numbers come from your last week of logs.',
  checkinCopied: 'Copied',
  targetsEyebrow: 'Daily targets',
  expenditureHint: 'Suggestion only — you set your targets in Settings. Early cut weeks include water weight.',
  askCoachFast: add => `Consider about +${Math.abs(add)} kcal/day (mostly carbs around training) if you want a slower cut.`,
  askCoachSlow: 'Check logging (oils, sauces, drinks) for a week before changing anything.',
  fastCutFlag: pct => `Losing ~${pct}% bodyweight/week for 2+ weeks (faster than ~1.5%). Check protein and recovery — fast cuts can cost muscle.`,
  strengthDropFlag: n => `${n} lifts have dropped ~3%+ e1RM while cutting. Hit your protein target and check recovery.`,
};
// v2.10.1 investor demo: neutral wording, nothing personal (no coach or user names, no medication).
const DEMO_COPY = {
  userName: '', niceWork: 'Nice work!', coachName: 'Your plan',
  programDefaultBtn: 'Reset program', programDefaultConfirm: 'Reset program? Your logs are kept.',
  checkinEyebrow: 'Weekly check-in', checkinBtn: '📋 Weekly check-in', checkinSheetEyebrow: 'Check-in',
  checkinPaste: 'Copy this summary to share your week. Numbers come from your last week of logs.', checkinCopied: 'Copied',
  targetsEyebrow: 'Daily targets',
  appetiteHint: 'If appetite is low, use shakes / Greek yogurt and smaller, more frequent meals.',
  expenditureHint: 'Suggestion only. Early cut weeks include water weight.',
  volumeHint: "Working sets done vs the plan's full week (secondary muscles count ½).",
  deloadEyebrow: 'Deload rule', swapsEyebrow: 'Swaps', swapsEmpty: 'No swaps listed for this lift.',
  foodFlag: "Dizzy or lifts stalling? Eat more before training. Forge won't change your targets on its own.",
  dizzyRepeat: '2 dizziness logs in 14 days: check in with your doctor.',
  safetyLine: 'Carbs + protein 1–2 h before lifting, plus electrolytes. Dizzy = stop; if it happens again, see a doctor.',
  askCoachFast: add => `Consider about +${Math.abs(add)} kcal/day (mostly carbs around training) if you want a slower cut.`,
  askCoachSlow: 'Check logging (oils, sauces, drinks) for a week before changing anything.',
  underTargetNote: under => ` You're averaging ${Math.round(under)} kcal under target. Aim for target calories and your protein goal.`,
  fastCutFlag: pct => `Losing ~${pct}% bodyweight/week for 2+ weeks (faster than ~1.5%). Check protein and recovery — fast cuts can cost muscle.`,
  strengthDropFlag: n => `${n} lifts have dropped ~3%+ e1RM while cutting. Hit your protein target and check recovery.`,
  suppBlurb: 'Daily checklist on the Daily tab. Reorder with ↑ ↓.',
  proteinFloorCue: '180 g low-appetite floor',
};
export const DEMO_EDITION = (() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem('forge.demo') === '1'; } catch { return false; } })();
export const COPY = new Proxy(BASE_COPY, { get: (t, k) => (DEMO_EDITION && Object.prototype.hasOwnProperty.call(DEMO_COPY, k) ? DEMO_COPY[k] : isGeneratedPlan() && Object.prototype.hasOwnProperty.call(BUILT_PLAN_COPY, k) ? BUILT_PLAN_COPY[k] : t[k]) });
/** v2.10.1: in the investor demo, strip personal names from any text built outside COPY. */
const A = "(?:'|&#39;|’)"; // apostrophe as typed, HTML-escaped, or curly
export const demoNeutral = txt => DEMO_EDITION ? String(txt).replace(new RegExp(`(Coach Brooke${A}s|the program${A}s|your coach${A}s) plan`, 'g'), 'the plan').replace(/(Coach Brooke's|the program's|your coach's) plan/g, 'the plan').replace(/Coach Brooke's/g, 'the plan\'s').replace(/Coach Brooke/g, 'your coach').replace(/\byour prescriber\/doctor/g, 'your doctor').replace(/\byour prescriber\b/gi, 'your doctor').replace(/\bprescriber\b/gi, 'doctor').replace(/\bBrooke\b/g, 'your coach').replace(/\bMarquan\b/g, 'Jordan') : txt;
export function formatSyncCounts(c) {
  return `${c.workouts} workouts${DEMO_EDITION ? '' : ` · ${c.inj || 0} shots`} · ${c.foods} foods · ${c.weighIns} weigh-ins`;
}
export function dataStatsLine(state) {
  return `${state.sessions.length} sessions · ${state.bodyweight.length} weigh-ins · ${state.dizzyEvents.length} dizziness events · ${DEMO_EDITION ? '' : `${state.injections.length} injections · `}${state.supplements.length} supplements`;
}
export function checkinWho(state) {
  return COPY.userName;
}
