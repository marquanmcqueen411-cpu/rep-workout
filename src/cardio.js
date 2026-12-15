// v2.13.0 — Monday cardio (Zone 2). Pure helpers: the plan numbers, what counts as done, how a session is stored.
// Where it lives: state.daily[date].cardio = { type, min, avgHr, bad, sauna, deload, at } (one session a day; it syncs and backs up with the day).
// Heart rate: Forge has no live heart rate. The numbers below are cues to check on the watch, not readings.

export const CARDIO = {
  doneMin: 20,                   // 20 min or more counts as a completed cardio day
  maxHr: 188,                    // estimated max (age 32)
  normal: { minLo: 35, minHi: 45, hrLo: 113, hrHi: 132, alertAbove: 135, effort: 'Zone 2' },
  deload: { minLo: 25, minHi: 30, hrUnder: 125, effort: 'Easy' },
  bad: { min: 20, hrUnder: 125, effort: 'Easy' },
  types: [
    { id: 'incline_walk', label: 'Incline walk', hint: 'Treadmill' },
    { id: 'bike', label: 'Bike', hint: 'Stationary' },
    { id: 'elliptical', label: 'Elliptical', hint: 'Low impact' },
  ],
};
export const CARDIO_TYPE_LABEL = { incline_walk: 'Incline treadmill walk', bike: 'Bike', elliptical: 'Elliptical', walk: 'Easy walk' };

/** What today's cardio asks for. */
export function cardioPlan({ deload = false, bad = false } = {}) {
  const C = CARDIO;
  if (bad) return { kind: 'bad', minLo: C.bad.min, minHi: C.bad.min, minText: '20 min', effort: C.bad.effort, hrText: `Under ${C.bad.hrUnder} bpm`, hrCap: C.bad.hrUnder, target: C.bad.min, label: '20-minute easy walk' };
  if (deload) return { kind: 'deload', minLo: C.deload.minLo, minHi: C.deload.minHi, minText: `${C.deload.minLo}–${C.deload.minHi} min`, effort: C.deload.effort, hrText: `Under ${C.deload.hrUnder} bpm`, hrCap: C.deload.hrUnder, target: C.deload.minLo, label: 'Deload week: short and easy' };
  return { kind: 'normal', minLo: C.normal.minLo, minHi: C.normal.minHi, minText: `${C.normal.minLo}–${C.normal.minHi} min`, effort: C.normal.effort, hrText: `${C.normal.hrLo}–${C.normal.hrHi} bpm`, hrCap: C.normal.alertAbove, target: 40, label: 'Zone 2 steady state' };
}

/** A logged session counts when it has 20 minutes or more. */
export const cardioDone = c => !!c && typeof c === 'object' && +c.min >= CARDIO.doneMin;

const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);
/** Build the record to store. Minutes are whole numbers 0–300; average heart rate is optional (40–220). */
export function cardioRecord({ type = 'incline_walk', min, avgHr = null, bad = false, sauna = false, deload = false } = {}, at = new Date()) {
  const m = Math.max(0, Math.min(300, Math.round(num(min) || 0)));
  let hr = num(avgHr); hr = hr != null && hr >= 40 && hr <= 220 ? Math.round(hr) : null;
  const t = bad ? 'walk' : (CARDIO.types.some(x => x.id === type) ? type : 'incline_walk');
  return { type: t, min: m, avgHr: hr, bad: !!bad, sauna: !!sauna, deload: !!deload, at: at instanceof Date ? at.toISOString() : String(at) };
}

/** Plain-language read on a logged average heart rate (no live readings are shown anywhere). */
export function hrNote(avgHr, { deload = false, bad = false } = {}) {
  const hr = num(avgHr); if (hr == null) return '';
  if (deload || bad) return hr < CARDIO.deload.hrUnder ? 'Easy, as planned.' : 'A bit high for an easy day. Slow down next time.';
  if (hr > CARDIO.normal.alertAbove) return 'Above the 135 cap. Ease off a little next time.';
  if (hr >= CARDIO.normal.hrLo && hr <= CARDIO.normal.hrHi) return 'Right in Zone 2.';
  return hr < CARDIO.normal.hrLo ? 'A touch under Zone 2. Fine for an easy day.' : 'Just over Zone 2. Ease off slightly.';
}

/** Cardio totals for a date range (inclusive ymd strings): completed sessions and minutes. */
export function cardioStats(daily = {}, from, to) {
  let sessions = 0, minutes = 0;
  for (const [k, v] of Object.entries(daily || {})) {
    if (k < from || k > to || !v || !cardioDone(v.cardio)) continue;
    sessions++; minutes += Math.round(+v.cardio.min || 0);
  }
  return { sessions, minutes };
}

/** Streak target for a week (Monday ymd). Weeks before the cardio layout keep the target they were earned under. */
export function weekTarget(settings = {}, mondayYmd = '9999-12-31') {
  const b = settings.weeklyTargetBefore;
  if (b && b.date && mondayYmd < b.date && +b.target > 0) return Math.max(1, Math.min(7, +b.target));
  return Math.max(1, Math.min(7, +settings.weeklyTarget || 4));
}
