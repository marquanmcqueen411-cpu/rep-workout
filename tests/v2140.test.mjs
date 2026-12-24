// v2.15.0: Built-inspired anatomical Strength Gains/Loss body map
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { muscleGains, gainColor, gainPctText, gainStatusLabel, GAIN_PERIODS } from '../src/gains.js';
import { bodySvg, FRONT_MUSCLES, BACK_MUSCLES } from '../src/body.js';
import { MUSCLES } from '../src/exercises.js';

const sess = (id, date, exercises, extra = {}) => ({
  id,
  date,
  start: `${date}T10:00:00.000Z`,
  end: `${date}T10:45:00.000Z`,
  status: 'done',
  exercises,
  ...extra,
});

const NOW = new Date('2026-12-17T18:00:00-08:00');

test('empty sessions: every muscle is nodata, never invents a gain or loss', () => {
  const g = muscleGains([], [], { period: '30d', now: NOW });
  assert.equal(g.summary.measured, 0);
  assert.equal(g.summary.gained, 0);
  assert.equal(g.summary.lost, 0);
  assert.equal(g.summary.steady, 0);
  assert.equal(g.summary.nodata, Object.keys(MUSCLES).length);
  for (const m of Object.keys(MUSCLES)) {
    assert.equal(g.muscles[m].status, 'nodata');
    assert.equal(g.muscles[m].pct, null);
    assert.equal(gainColor(g.muscles[m]), '#2e2e38');
  }
});

test('single session for a lift stays nodata and records singleSessions', () => {
  const s = [sess('s1', '2026-12-10', [{ exId: 'incline_db_press', sets: [{ weight: 60, reps: 10 }] }])];
  const g = muscleGains(s, [], { period: '30d', now: NOW });
  assert.equal(g.muscles.chest.status, 'nodata');
  assert.equal(g.muscles.chest.singleSessions, 1);
  assert.equal(g.summary.measured, 0);
});

test('gain, steady, and loss classification from real logged sets', () => {
  const s = [
    // Chest + front_delts + triceps: incline_db_press goes 60x10 (e1RM 80) -> 70x10 (e1RM 93.3) => +16.7% gain
    sess('s1', '2026-11-25', [
      { exId: 'incline_db_press', sets: [{ weight: 60, reps: 10 }] },
      // Quads/glutes: leg_press stays 200x10 -> 200x10 => 0% steady
      { exId: 'leg_press', sets: [{ weight: 200, reps: 10 }] },
      // Biceps: db_curl drops 35x10 (46.7) -> 30x10 (40) => -14.3% loss
      { exId: 'db_curl', sets: [{ weight: 35, reps: 10 }] },
    ]),
    sess('s2', '2026-12-15', [
      { exId: 'incline_db_press', sets: [{ weight: 70, reps: 10 }] },
      { exId: 'leg_press', sets: [{ weight: 200, reps: 10 }] },
      { exId: 'db_curl', sets: [{ weight: 30, reps: 10 }] },
    ]),
  ];
  const g = muscleGains(s, [], { period: '30d', now: NOW });
  assert.equal(g.muscles.chest.status, 'gain');
  assert.ok(g.muscles.chest.pct > 15);
  assert.equal(gainColor(g.muscles.chest), '#00e676');

  assert.equal(g.muscles.quads.status, 'steady');
  assert.equal(g.muscles.quads.pct, 0);
  assert.equal(gainColor(g.muscles.quads), '#5b8def');

  assert.equal(g.muscles.biceps.status, 'loss');
  assert.ok(g.muscles.biceps.pct < -10);
  assert.equal(gainColor(g.muscles.biceps), '#ff3b30');

  // Untrained muscles remain nodata
  assert.equal(g.muscles.calves.status, 'nodata');
});

test('4+ sessions uses avg(first 2) vs avg(last 2) to smooth noise', () => {
  const s = [
    sess('s1', '2026-11-20', [{ exId: 'leg_press', sets: [{ weight: 200, reps: 10 }] }]), // 266.67
    sess('s2', '2026-11-27', [{ exId: 'leg_press', sets: [{ weight: 210, reps: 10 }] }]), // 280.00 -> base avg 273.33
    sess('s3', '2026-12-04', [{ exId: 'leg_press', sets: [{ weight: 220, reps: 10 }] }]), // 293.33
    sess('s4', '2026-12-11', [{ exId: 'leg_press', sets: [{ weight: 230, reps: 10 }] }]), // 306.67 -> cur avg 300.00
  ];
  const g = muscleGains(s, [], { period: '30d', now: NOW });
  assert.equal(g.muscles.quads.lifts[0].method, 'avg2');
  assert.equal(g.muscles.quads.status, 'gain');
  // (300 - 273.333) / 273.333 = +9.756% -> +9.8%
  assert.ok(Math.abs(g.muscles.quads.pct - 9.8) <= 0.1, `got ${g.muscles.quads.pct}`);
});

test('deload and bad-day sessions are excluded so pullbacks never look like losses', () => {
  const s = [
    sess('s1', '2026-11-25', [{ exId: 'incline_db_press', sets: [{ weight: 60, reps: 10 }] }]),
    sess('s2', '2026-12-05', [{ exId: 'incline_db_press', sets: [{ weight: 65, reps: 10 }] }]),
    sess('s3', '2026-12-12', [{ exId: 'incline_db_press', sets: [{ weight: 40, reps: 6 }] }], { deload: true }),
    sess('s4', '2026-12-16', [{ exId: 'incline_db_press', sets: [{ weight: 35, reps: 6 }] }], { badDay: true }),
  ];
  const g = muscleGains(s, [], { period: '30d', now: NOW });
  assert.equal(g.qualifyingSessions, 2);
  assert.equal(g.muscles.chest.status, 'gain');
  assert.ok(g.muscles.chest.pct > 7);
});

test('period filtering: 30d vs 90d vs all time', () => {
  const s = [
    sess('s0', '2026-09-01', [{ exId: 'incline_db_press', sets: [{ weight: 50, reps: 10 }] }]),
    sess('s1', '2026-10-15', [{ exId: 'incline_db_press', sets: [{ weight: 60, reps: 10 }] }]),
    sess('s2', '2026-12-15', [{ exId: 'incline_db_press', sets: [{ weight: 70, reps: 10 }] }]),
  ];
  const g30 = muscleGains(s, [], { period: '30d', now: NOW });
  assert.equal(g30.muscles.chest.status, 'nodata'); // only 1 session in last 30d
  const g90 = muscleGains(s, [], { period: '90d', now: NOW });
  assert.equal(g90.muscles.chest.status, 'gain'); // Oct 15 -> Dec 15 (+16.7%)
  const gAll = muscleGains(s, [], { period: 'all', now: NOW });
  assert.equal(gAll.muscles.chest.status, 'gain'); // Sep 1 -> Dec 15 (+40%)
  assert.ok(gAll.muscles.chest.pct > g90.muscles.chest.pct);
});

test('primary (1.0) vs secondary (0.5) weighting per muscle', () => {
  // bench_press: primary chest, secondary triceps (+20%)
  // cable_triceps_pushdown: primary triceps (0%)
  const s = [
    sess('s1', '2026-11-25', [
      { exId: 'bench_press', sets: [{ weight: 100, reps: 10 }] },
      { exId: 'cable_triceps_pushdown', sets: [{ weight: 50, reps: 10 }] },
    ]),
    sess('s2', '2026-12-15', [
      { exId: 'bench_press', sets: [{ weight: 120, reps: 10 }] }, // +20%
      { exId: 'cable_triceps_pushdown', sets: [{ weight: 50, reps: 10 }] }, // 0%
    ]),
  ];
  const g = muscleGains(s, [], { period: '30d', now: NOW });
  // triceps: primary 0% (w=1) + secondary +20% (w=0.5) => 10 / 1.5 = +6.7%
  assert.ok(Math.abs(g.muscles.triceps.pct - 6.7) <= 0.1, `triceps got ${g.muscles.triceps.pct}`);
  assert.equal(g.muscles.triceps.lifts[0].role, 'primary');
  assert.equal(g.muscles.triceps.lifts[1].role, 'secondary');
});

test('bodySvg renders anatomical front/back with all 18 muscles and interactive attributes', () => {
  const all = new Set([...FRONT_MUSCLES, ...BACK_MUSCLES]);
  for (const m of Object.keys(MUSCLES)) {
    assert.ok(all.has(m), `missing muscle ${m} from bodySvg`);
  }
  const svgFront = bodySvg('front', () => '#30d158', { interactive: true, selected: 'chest', labelFor: m => `Muscle ${m}` });
  assert.ok(svgFront.includes('data-act="gainMuscle"'));
  assert.ok(svgFront.includes('data-m="chest"'));
  assert.ok(svgFront.includes('class="m-hit sel"'));
  assert.ok(svgFront.includes('aria-label="Muscle chest"'));

  const svgBack = bodySvg('back', () => '#ff6b4a', { interactive: true, selected: 'lats' });
  assert.ok(svgBack.includes('data-m="lats"'));
  assert.ok(svgBack.includes('class="m-hit sel"'));
});

test('helpers & v2.17.1 version pins + sw cache', () => {
  assert.equal(GAIN_PERIODS.length, 3);
  assert.equal(gainPctText(5.24), '+5.2%');
  assert.equal(gainPctText(-3.1), '−3.1%');
  assert.equal(gainPctText(null), '—');
  assert.equal(gainStatusLabel('gain'), 'Gained');
  assert.equal(gainStatusLabel('loss'), 'Lost');
  assert.equal(gainStatusLabel('steady'), 'Steady');
  assert.equal(gainStatusLabel('nodata'), 'Not enough data');

  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const ver = JSON.parse(readFileSync(new URL('../version.json', import.meta.url), 'utf8'));
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.equal(pkg.version, '2.17.1');
  assert.equal(ver.version, '2.17.1');
  assert.ok(sw.includes("const VERSION = 'rep-v2.17.1';"));
  assert.ok(sw.includes("'./src/gains.js'"));
});

test('v2.17.1: lift detail spells out sessions and puts dates + session count on their own tidy line', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  assert.ok(!/\$\{l\.sessions\} sess\b/.test(app), 'no "sess" abbreviation in the lift detail');
  assert.ok(app.includes("l.sessions === 1 ? 'session' : 'sessions'"));
  assert.ok(app.includes('class="muted gl-line gl-when"'));
  assert.match(css, /\.gain-lifts \.nowrap\{white-space:nowrap\}/);
  assert.match(css, /\.gain-lifts \.gl-line\{display:block/);
});
