// v2.12.0 — Sleep screen data (Garmin-style). Pure: reads state.daily (hours you typed or imported) and
// state.garminDays (what Garmin sent: hours, sleep score, resting HR, and stage totals when Garmin provides them).
// Never invents numbers: a night with no score shows no score, a night with no stages shows no stages bar.

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const p2 = n => String(n).padStart(2, '0');
const ymdOf = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export function addDaysYmd(k, n) { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return ymdOf(d); }

export const STAGES = [ // order = deepest first, like Garmin's legend
  ['deep', 'Deep', '#1f5bd8'],
  ['light', 'Light', '#56a8ff'],
  ['rem', 'REM', '#c34fd6'],
  ['awake', 'Awake', '#f472a8'],
];
export const SLEEP_GOAL = { lo: 7, hi: 9 };

/** Garmin's published sleep-score bands. */
export function scoreQuality(score) {
  if (!isNum(score)) return null;
  if (score >= 90) return { key: 'excellent', label: 'Excellent', color: '#3aa0ff' };
  if (score >= 80) return { key: 'good', label: 'Good', color: '#30d158' };
  if (score >= 60) return { key: 'fair', label: 'Fair', color: '#ffb020' };
  return { key: 'poor', label: 'Poor', color: '#ff5a4f' };
}

/** Stage minutes from a Garmin day ({deepS, lightS, remS, awakeS} in seconds) or null when Garmin sent none. */
export function stagesOf(g) {
  if (!g) return null;
  const m = {}; let sleep = 0;
  for (const [k] of STAGES) { const v = g[k + 'S']; m[k] = isNum(v) && v >= 0 ? Math.round(v / 60) : 0; if (k !== 'awake') sleep += m[k]; }
  if (sleep < 30) return null;
  const total = sleep + m.awake;
  return { ...m, sleepMin: sleep, totalMin: total, pct: Object.fromEntries(STAGES.map(([k]) => [k, total ? m[k] / total : 0])) };
}

/** One night (keyed by the date you woke up, like Garmin and the Daily tab). */
export function night(state, date) {
  const d = (state && state.daily && state.daily[date]) || null;
  const g = ((state && state.garminDays) || []).find(x => x && x.date === date) || null;
  const typed = d && isNum(d.sleep) && d.sleep > 0 ? d.sleep : null;
  const gh = g && isNum(g.sleepH) && g.sleepH > 0 ? g.sleepH : null;
  const hours = typed != null ? typed : gh;
  const score = g && isNum(g.sleepScore) ? g.sleepScore : null;
  const rhr = g && isNum(g.rhr) ? g.rhr : null;
  const stages = stagesOf(g);
  const source = hours == null && score == null ? null : typed != null && (gh == null || Math.abs(typed - gh) >= 0.05) ? 'typed' : 'garmin';
  return { date, hours, score, rhr, stages, quality: scoreQuality(score), source, garminHours: gh };
}

/** n nights ending at endDate, oldest first. */
export function nights(state, endDate, n = 7) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(night(state, addDaysYmd(endDate, -i)));
  return out;
}

const avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** Averages over nights that actually have data. */
export function sleepSummary(list) {
  const hrs = list.map(x => x.hours).filter(isNum), sc = list.map(x => x.score).filter(isNum), rh = list.map(x => x.rhr).filter(isNum);
  return {
    nights: hrs.length,
    avgHours: hrs.length ? Math.round(avg(hrs) * 10) / 10 : null,
    avgScore: sc.length ? Math.round(avg(sc)) : null,
    avgRhr: rh.length ? Math.round(avg(rh)) : null,
    under6: hrs.filter(h => h < 6).length,
    inGoal: hrs.filter(h => h >= SLEEP_GOAL.lo && h <= SLEEP_GOAL.hi).length,
  };
}

/** "7h 36m" from hours. */
export function fmtHours(h) {
  if (!isNum(h)) return '—';
  const m = Math.round(h * 60); const hh = Math.floor(m / 60), mm = m % 60;
  return mm ? `${hh}h ${mm}m` : `${hh}h`;
}
export function fmtMin(min) { return isNum(min) ? fmtHours(min / 60) : '—'; }
