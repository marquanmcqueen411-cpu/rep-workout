// Personal (default) edition. The tester build overwrites this file in dist/tester/src/.
export const IS_TESTER = false;
export const EDITION_ID = 'personal';
export const EDITION_LABEL = 'Forge';
export const STORAGE_KEY = 'rep-workout.v1';
export const TOKEN_KEY = 'rep-sync.token';
export const META_KEY = 'rep-sync.meta';
export const SNAP_KEY = 'rep-sync.presync-backup';
export const GIST_DESC = 'Rep sync';
export const FEATURES = { injections: true, personalMigrations: true };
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
  return out;
}
export const COPY = {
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
};
export function formatSyncCounts(c) {
  return `${c.workouts} workouts · ${c.inj || 0} shots · ${c.foods} foods · ${c.weighIns} weigh-ins`;
}
export function dataStatsLine(state) {
  return `${state.sessions.length} sessions · ${state.bodyweight.length} weigh-ins · ${state.dizzyEvents.length} dizziness events · ${state.injections.length} injections · ${state.supplements.length} supplements`;
}
export function checkinWho(state) {
  return COPY.userName;
}
