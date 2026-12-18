// Strength gains & loss per muscle (pure, unit-tested).
// Compares recent logged strength vs earlier baseline in a chosen window.
// Never invents a gain or loss: a muscle needs at least one lift with 2+ qualifying sessions.
import { MUSCLES, exercise } from './exercises.js';
import { setScore, bwOn, logKind } from './progression.js';
import { ymd, addDays } from './store.js';

export const GAIN_PERIODS = [
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
  { id: 'all', label: 'All time', days: null },
];

export const GAIN_DEADBAND = 2; // +/- 2% counts as steady

export function gainColor(entry) {
  if (!entry || entry.status === 'nodata') return '#2e2e38';
  if (entry.status === 'gain') return entry.pct >= 6 ? '#00e676' : '#30d158';
  if (entry.status === 'loss') return entry.pct <= -6 ? '#ff3b30' : '#ff6b4a';
  return '#5b8def';
}

export function gainPctText(pct) {
  if (pct == null || Number.isNaN(pct)) return '—';
  const r = Math.round(pct * 10) / 10;
  if (r > 0) return `+${r.toFixed(1)}%`;
  if (r < 0) return `−${Math.abs(r).toFixed(1)}%`;
  return '0.0%';
}

export function gainStatusLabel(status) {
  if (status === 'gain') return 'Gained';
  if (status === 'loss') return 'Lost';
  if (status === 'steady') return 'Steady';
  return 'Not enough data';
}

/**
 * Compute per-muscle strength gains/losses from completed sessions.
 * Excludes deload and bad-day sessions so planned pullbacks never read as strength loss.
 * Per lift: 2-3 sessions compares earliest vs latest; 4+ compares avg(first 2) vs avg(last 2).
 * Per muscle: weighted average across lifts (primary 1.0, secondary 0.5).
 */
export function muscleGains(sessions = [], bodyweight = [], { period = '30d', now = new Date(), deadband = GAIN_DEADBAND } = {}) {
  const p = GAIN_PERIODS.find(x => x.id === period) || GAIN_PERIODS[0];
  const cutoff = p.days != null ? ymd(addDays(now, -p.days)) : null;

  const qualifying = (sessions || [])
    .filter(s => s && (s.status === 'done' || s.status === 'ended') && !s.deload && !s.badDay && Array.isArray(s.exercises))
    .filter(s => !cutoff || (s.date && s.date >= cutoff))
    .slice()
    .sort((a, b) => (a.date || '').localeCompare(b.date || '') || String(a.start || '').localeCompare(String(b.start || '')));

  // exId -> [{ date, start, sessionId, score, bestSet, kind }]
  const byEx = new Map();
  for (const s of qualifying) {
    const bw = bwOn(bodyweight || [], s.date);
    for (const e of s.exercises) {
      if (!e || !e.exId || !Array.isArray(e.sets) || !e.sets.length) continue;
      const ex = exercise(e.exId);
      if (!ex) continue;
      const kind = logKind(ex);
      let bestScore = 0;
      let bestSet = null;
      for (const st of e.sets) {
        const sc = setScore(ex, st, bw);
        if (sc > bestScore) { bestScore = sc; bestSet = st; }
      }
      if (bestScore <= 0) continue;
      if (!byEx.has(e.exId)) byEx.set(e.exId, []);
      byEx.get(e.exId).push({ date: s.date, start: s.start || s.date, sessionId: s.id || s.date, score: bestScore, bestSet, kind });
    }
  }

  // Evaluate each exercise with 2+ sessions, and track 1-session lifts separately
  const exTrends = new Map();
  const singleByEx = new Map();
  for (const [exId, pts] of byEx.entries()) {
    const ex = exercise(exId);
    if (pts.length < 2) {
      singleByEx.set(exId, { exId, name: ex.name, sessions: pts.length, lastDate: pts[0].date, lastScore: pts[0].score, lastSet: pts[0].bestSet, kind: pts[0].kind });
      continue;
    }
    const base = pts.length >= 4 ? (pts[0].score + pts[1].score) / 2 : pts[0].score;
    const cur = pts.length >= 4 ? (pts[pts.length - 2].score + pts[pts.length - 1].score) / 2 : pts[pts.length - 1].score;
    if (!(base > 0)) continue;
    const pct = ((cur - base) / base) * 100;
    const status = pct >= deadband ? 'gain' : pct <= -deadband ? 'loss' : 'steady';
    exTrends.set(exId, {
      exId,
      name: ex.name,
      kind: pts[0].kind,
      sessions: pts.length,
      method: pts.length >= 4 ? 'avg2' : 'firstLast',
      baseScore: Math.round(base * 10) / 10,
      curScore: Math.round(cur * 10) / 10,
      pct: Math.round(pct * 10) / 10,
      status,
      firstDate: pts[0].date,
      lastDate: pts[pts.length - 1].date,
      firstSet: pts[0].bestSet,
      lastSet: pts[pts.length - 1].bestSet,
      sessionIds: pts.map(x => x.sessionId),
    });
  }

  const muscles = {};
  const summary = { gained: 0, steady: 0, lost: 0, nodata: 0, measured: 0 };

  for (const m of Object.keys(MUSCLES)) {
    const lifts = [];
    const singleLifts = [];

    for (const [exId, tr] of exTrends.entries()) {
      const ex = exercise(exId);
      const isPrimary = (ex.primary || []).includes(m);
      const isSecondary = !isPrimary && (ex.secondary || []).includes(m);
      if (!isPrimary && !isSecondary) continue;
      lifts.push({ ...tr, role: isPrimary ? 'primary' : 'secondary', weight: isPrimary ? 1 : 0.5 });
    }
    for (const [exId, sg] of singleByEx.entries()) {
      const ex = exercise(exId);
      const isPrimary = (ex.primary || []).includes(m);
      const isSecondary = !isPrimary && (ex.secondary || []).includes(m);
      if (!isPrimary && !isSecondary) continue;
      singleLifts.push({ ...sg, role: isPrimary ? 'primary' : 'secondary' });
    }

    if (!lifts.length) {
      muscles[m] = {
        muscle: m,
        name: MUSCLES[m],
        status: 'nodata',
        pct: null,
        lifts: [],
        singleSessions: singleLifts.length,
        singleLifts,
        primaryCount: 0,
        secondaryCount: 0,
        sessions: 0,
      };
      summary.nodata++;
      continue;
    }

    const wSum = lifts.reduce((a, l) => a + l.weight, 0);
    const rawPct = lifts.reduce((a, l) => a + l.pct * l.weight, 0) / wSum;
    const pct = Math.round(rawPct * 10) / 10;
    const status = pct >= deadband ? 'gain' : pct <= -deadband ? 'loss' : 'steady';
    const uniqSess = new Set(lifts.flatMap(l => l.sessionIds)).size;

    lifts.sort((a, b) => (a.role === b.role ? Math.abs(b.pct) - Math.abs(a.pct) : a.role === 'primary' ? -1 : 1));

    muscles[m] = {
      muscle: m,
      name: MUSCLES[m],
      status,
      pct,
      lifts,
      singleSessions: singleLifts.length,
      singleLifts,
      primaryCount: lifts.filter(l => l.role === 'primary').length,
      secondaryCount: lifts.filter(l => l.role === 'secondary').length,
      sessions: uniqSess,
    };

    summary.measured++;
    if (status === 'gain') summary.gained++;
    else if (status === 'loss') summary.lost++;
    else summary.steady++;
  }

  return { period: p.id, label: p.label, cutoff, deadband, qualifyingSessions: qualifying.length, muscles, summary };
}
