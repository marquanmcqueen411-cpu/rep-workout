// Tester edition — no personal names, no health-tracker features, separate storage.
export const IS_TESTER = true;
export const EDITION_ID = 'tester';
export const EDITION_LABEL = 'Forge (Tester)';
export const DEFAULT_NAME = 'Charles';
export const STORAGE_KEY = 'rep-workout.tester.v1';
export const TOKEN_KEY = 'rep-sync.tester.token';
export const META_KEY = 'rep-sync.tester.meta';
export const SNAP_KEY = 'rep-sync.tester.presync-backup';
export const GIST_DESC = 'Rep tester sync';
export const FEATURES = { injections: false, personalMigrations: false, garminAuto: false };
export const EXTRA_SETTINGS = {};
export const suppAmount = s => (s && s.amount) || '';
export function migrateState(out) { return out; }
export const COPY = {
  userName: '',
  niceWork: 'Nice work.',
  coachName: 'your coach',
  programDefaultBtn: 'Reset program to default',
  programDefaultConfirm: 'Reset program to the default plan? Your logs are kept.',
  checkinEyebrow: 'Weekly check-in',
  checkinBtn: '📋 Weekly check-in',
  checkinSheetEyebrow: 'Check-in',
  checkinSheetTitle: 'Weekly check-in',
  checkinPaste: 'Copy this summary to share your week. Numbers come from your last week of logs.',
  checkinCopied: 'Copied',
  targetsEyebrow: 'Daily targets',
  appetiteHint: 'If appetite is low, use shakes / Greek yogurt and smaller, more frequent meals.',
  expenditureHint: 'Suggestion only — you set your targets in Settings. Early cut weeks include water weight.',
  volumeHint: 'Working sets done vs the full week (secondary muscles count ½).',
  deloadEyebrow: 'Deload rule',
  swapsEyebrow: 'Swap this lift',
  swapsEmpty: "No listed swaps for this lift — pick a close machine if yours is taken.",
  foodFlag: 'Dizziness or stalled lifts can mean food is too low. Forge never changes your targets on its own.',
  dizzyRepeat: '2 dizziness logs in 14 days: talk to your doctor.',
  dizzyKeeps: 'If dizziness keeps happening, talk to your doctor.',
  safetyTell: 'Talk to your doctor about repeated dizziness.',
  safetyLine: 'Carbs + protein 1–2 h before lifting, plus electrolytes. Dizzy = stop; if it happens again, see a doctor.',
  dizzyAdvice: 'Tell your doctor about this episode if it happens again.',
  settingsFoot: 'tester edition · nothing here is saved to the personal app on this phone.',
  suppBlurb: 'Daily checklist on the Daily tab. Reorder with ↑ ↓.',
  amtPlaceholder: 'Amount',
  amtLabel: 'Amount',
  askCoachFast: add => `Consider about +${Math.abs(add)} kcal/day (mostly carbs around training) if you want a slower cut.`,
  askCoachSlow: 'Check logging (oils, sauces, drinks) for a week before changing anything.',
  underTargetNote: under => ` You're averaging ${Math.round(under)} kcal under target — eating up to target (and hitting your protein goal) helps protect muscle.`,
  fastCutFlag: pct => `Losing ~${pct}% bodyweight/week for 2+ weeks (faster than ~1.5%). Check protein and recovery — fast cuts can cost muscle.`,
  strengthDropFlag: n => `${n} lifts have dropped ~3%+ e1RM while cutting. Hit your protein target and check recovery.`,
  proteinFloorCue: '180 g low-appetite floor',
};
export function formatSyncCounts(c) {
  return `${c.workouts} workouts · ${c.foods} foods · ${c.weighIns} weigh-ins`;
}
export function dataStatsLine(state) {
  return `${state.sessions.length} sessions · ${state.bodyweight.length} weigh-ins · ${state.dizzyEvents.length} dizziness events · ${state.supplements.length} supplements`;
}
export function checkinWho(state) {
  return (state.settings && state.settings.displayName) || DEFAULT_NAME;
}

// v2.10.1 investor demo (tester): tester copy is already neutral; keep the same export as the personal edition.
export const DEMO_EDITION = (() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem('forge.demo') === '1'; } catch { return false; } })();
const A = "(?:'|&#39;|’)";
export const demoNeutral = txt => DEMO_EDITION ? String(txt).replace(new RegExp(`the program${A}s plan`, 'g'), 'the plan').replace(new RegExp(`the program${A}s split`, 'g'), 'the plan split') : txt;
