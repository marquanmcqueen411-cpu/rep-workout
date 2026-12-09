// v2.8.0: milestone celebrations — the engine (what counts as a win), the seen-once / first-rollout rules, sync of seen ids, copy rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../src/milestones.js';
import * as store from '../src/store.js';
import { flatten, unflatten, toDoc, merge, recsOf, stampsOf } from '../src/sync.js';

const TODAY = '2026-12-05'; // a Saturday
const O = { name: 'Marquan', today: TODAY };
const sess = (id, date, extra = {}) => ({ id, date, start: date + 'T17:00:00.000Z', status: 'done', workoutId: 'U1', exercises: [{ exId: 'bench_press', sets: [{ weight: 135, reps: 8 }] }], ...extra });
const bw = rows => rows.map(([date, lb]) => ({ date, lb }));
const base = (o = {}) => ({ sessions: [], bodyweight: [], daily: {}, settings: { weeklyTarget: 4, goalWeight: 200, targets: { protein: 210, steps: 7000 } }, milestonesSeen: [], ...o });
const ids = wins => wins.map(w => w.id);
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

test('weight: 5 lb steps from the earliest weigh-in, dated at the first weigh-in that reached each step', () => {
  const st = base({ bodyweight: bw([['2026-10-23', 255], ['2026-11-13', 256], ['2026-11-20', 249.8], ['2026-12-01', 244]]) });
  const w = M.computeWins(st, O).filter(x => x.kind === 'weightLoss');
  assert.deepEqual(ids(w), ['wl:5', 'wl:10']);
  assert.equal(w[0].date, '2026-11-20'); assert.equal(w[1].date, '2026-12-01');
  assert.equal(w[1].stat, '−10 lb'); assert.match(w[1].sub, /255 → 244 lb/);
});
test('weight: 3 lb down is not a win yet, and one weigh-in is not enough', () => {
  assert.deepEqual(M.computeWins(base({ bodyweight: bw([['2026-10-23', 255], ['2026-11-13', 256], ['2026-11-30', 252]]) }), O), []);
  assert.deepEqual(M.computeWins(base({ bodyweight: bw([['2026-10-23', 255]]) }), O), []);
});
test('weight: first time under each 10 lb mark, and goal weight at 200', () => {
  const st = base({ bodyweight: bw([['2026-10-01', 255], ['2026-10-20', 249], ['2026-11-10', 239.9], ['2026-12-01', 199.5]]) });
  const w = M.computeWins(st, O);
  const under = w.filter(x => x.kind === 'weightUnder').map(x => x.id);
  assert.deepEqual([...under].sort().reverse(), ['wu:250', 'wu:240', 'wu:230', 'wu:220', 'wu:210']);
  const goal = w.find(x => x.kind === 'weightGoal');
  assert.ok(goal && goal.id === 'wg:200' && goal.date === '2026-12-01' && goal.stat === '200 lb');
  assert.equal(w.filter(x => x.kind === 'weightLoss').length, 11, '5…55 lb down');
  assert.equal(w.find(x => x.id === 'wu:250').date, '2026-10-20');
});
test('weight: a later rebound never takes a win away, and a goal at/above the start is ignored', () => {
  const st = base({ bodyweight: bw([['2026-10-01', 255], ['2026-10-20', 249], ['2026-11-01', 254]]) });
  assert.ok(ids(M.computeWins(st, O)).includes('wl:5'));
  const gain = base({ settings: { ...base().settings, goalWeight: 260 }, bodyweight: bw([['2026-10-01', 255], ['2026-10-20', 249]]) });
  assert.ok(!M.computeWins(gain, O).some(x => x.kind === 'weightGoal'));
});
test('weight: sample and nonsense weigh-ins are ignored', () => {
  const st = base({ bodyweight: [{ date: '2026-10-01', lb: 255 }, { date: '2026-10-02', lb: 12 }, { date: '2026-10-03', lb: 200, source: 'sample' }, { date: '2026-10-04', lb: 'x' }] });
  assert.deepEqual(M.computeWins(st, O), []);
});

test('workout counts: 1, 10, 25… only sessions with logged sets that are done', () => {
  const sessions = Array.from({ length: 26 }, (_, i) => sess('s' + i, addDays('2026-09-01', i * 2)));
  sessions.push(sess('empty', '2026-11-01', { exercises: [{ exId: 'bench_press', sets: [] }] }), sess('open', '2026-11-02', { status: 'active' }), sess('sample-1', '2026-11-03'));
  const w = M.computeWins(base({ sessions }), O).filter(x => x.kind === 'workouts');
  assert.deepEqual(ids(w), ['wk:1', 'wk:10', 'wk:25']);
  assert.equal(w[0].title, 'First workout logged'); assert.equal(w[1].date, addDays('2026-09-01', 18)); assert.equal(w[2].title, '25 workouts');
});

test('first full week + weekly streaks: weeks are Mon–Sun, need the weekly target, and a missed week resets the run', () => {
  const week = mon => ['Mon', 'Wed', 'Fri', 'Sat'].map((_, i) => addDays(mon, [0, 2, 4, 5][i]));
  const mons = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26']; // 4 full weeks
  const sessions = []; mons.forEach(m => week(m).forEach((d, i) => sessions.push(sess(`${m}-${i}`, d))));
  const st = base({ sessions });
  const w = M.computeWins(st, O).filter(x => x.kind === 'streak');
  assert.deepEqual(ids(w), ['wst:1', 'wst:2', 'wst:4']);
  assert.equal(w[0].title, 'First full week'); assert.equal(w[0].date, '2026-10-10', 'dated on the 4th training day'); assert.equal(w[2].title, '4-week streak');
  // skip a week (Nov 2), then 2 more full weeks: run restarts, 4-week mark is not earned twice, 2 is not re-added
  ['2026-11-09', '2026-11-16'].forEach(m => week(m).forEach((d, i) => sessions.push(sess(`${m}-${i}`, d))));
  const again = M.computeWins(base({ sessions }), O).filter(x => x.kind === 'streak');
  assert.deepEqual(ids(again), ['wst:1', 'wst:2', 'wst:4']);
});
test('streak: 3 lifts + a logged class makes a full week; this week counts the moment it is complete; a half week does not break the run', () => {
  const sessions = [sess('a', '2026-11-16'), sess('b', '2026-11-18'), sess('c', '2026-11-20')];
  const daily = { '2026-11-21': { cls: true } };
  const st = base({ sessions, daily });
  assert.deepEqual(ids(M.computeWins(st, O).filter(x => x.kind === 'streak')), ['wst:1']);
  // current week (Nov 30 – Dec 6) with 2 of 4 days so far: the run from last week is still alive
  const wk2 = [...sessions, sess('d', '2026-11-23'), sess('e', '2026-11-25'), sess('f', '2026-11-27'), sess('g', '2026-11-28'), sess('h', '2026-11-30'), sess('i', '2026-12-02')];
  const r = M.weekRuns(base({ sessions: wk2, daily }), TODAY);
  assert.equal(r.weeks.at(-1).done, false); assert.equal(r.weeks.at(-1).run, 2);
  assert.deepEqual(M.nextUp(base({ sessions: wk2, daily }), O).find(x => x.kind === 'streak'), { kind: 'streak', label: '4-week streak', left: '2 more weeks' });
  const done = [...wk2, sess('j', '2026-12-03'), sess('k', '2026-12-04')];
  assert.ok(ids(M.computeWins(base({ sessions: done, daily }), O)).includes('wst:2'));
});
test('streak weeks are DST-safe (clocks change Nov 1 2026)', () => {
  const sessions = ['2026-10-26', '2026-10-27', '2026-10-29', '2026-10-30', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06'].map((d, i) => sess('x' + i, d));
  assert.deepEqual(ids(M.computeWins(base({ sessions }), O).filter(x => x.kind === 'streak')), ['wst:1', 'wst:2']);
});

test('PRs: lead lift only, needs a prior best, one batched win per session', () => {
  const ex = (exId, w, r) => ({ exId, sets: [{ weight: w, reps: r }] });
  const sessions = [
    sess('p1', '2026-11-02', { exercises: [ex('bench_press', 135, 8), ex('lat_pulldown', 100, 10)] }),
    sess('p2', '2026-11-09', { exercises: [ex('bench_press', 135, 8), ex('lat_pulldown', 110, 10)] }),   // no PR on the lead lift; lat pulldown is not the lead
    sess('p3', '2026-11-16', { exercises: [ex('bench_press', 145, 8)] }),                                // e1RM up
    sess('p4', '2026-11-23', { exercises: [ex('bench_press', 140, 8)] }),                                // lower: no PR
    sess('p5', '2026-11-30', { exercises: [ex('bench_press', 145, 10), ex('lat_pulldown', 120, 10)] }), // reps PR (e1RM up)
  ];
  const w = M.computeWins(base({ sessions }), O).filter(x => x.kind === 'pr');
  assert.deepEqual(ids(w), ['pr:p3', 'pr:p5']);
  assert.equal(w[0].title, 'New personal record'); assert.equal(w[0].stat, '145 lb × 8'); assert.match(w[0].line, /up \d+ lb/);
});
test('PRs: deload sessions and timed/bodyweight lifts never count', () => {
  const sessions = [sess('d1', '2026-11-02', { exercises: [{ exId: 'plank', sets: [{ weight: 0, reps: 30 }] }] }), sess('d2', '2026-11-09', { exercises: [{ exId: 'plank', sets: [{ weight: 0, reps: 60 }] }] })];
  assert.deepEqual(M.computeWins(base({ sessions }), O).filter(x => x.kind === 'pr'), []);
});

test('protein goal 7 days in a row (and 14, 30); a miss resets; sample days ignored', () => {
  const daily = {};
  for (let i = 0; i < 7; i++) daily[addDays('2026-11-10', i)] = { protein: 210 + i };
  daily['2026-11-17'] = { protein: 150 };
  for (let i = 0; i < 6; i++) daily[addDays('2026-11-18', i)] = { protein: 215 };
  let w = M.computeWins(base({ daily }), O).filter(x => x.kind === 'protein');
  assert.deepEqual(ids(w), ['pro:7']); assert.equal(w[0].date, '2026-11-16'); assert.equal(w[0].title, '7 days of protein');
  daily['2026-11-24'] = { protein: 210 }; // run of 7 again — already earned, not duplicated
  assert.deepEqual(ids(M.computeWins(base({ daily }), O).filter(x => x.kind === 'protein')), ['pro:7']);
  const sample = {}; for (let i = 0; i < 8; i++) sample[addDays('2026-11-10', i)] = { protein: 300, foodLog: [{ source: 'sample' }] };
  assert.deepEqual(M.computeWins(base({ daily: sample }), O), []);
});
test('step goal streak uses the steps goal from settings', () => {
  const daily = {}; for (let i = 0; i < 7; i++) daily[addDays('2026-11-20', i)] = { steps: 7000 + i };
  const w = M.computeWins(base({ daily }), O).filter(x => x.kind === 'steps');
  assert.deepEqual(ids(w), ['steps:7']); assert.equal(w[0].date, '2026-11-26'); assert.match(w[0].line, /7,000\+ steps/);
  const st = base({ daily }); st.settings.targets.steps = 9000;
  assert.deepEqual(M.computeWins(st, O).filter(x => x.kind === 'steps'), []);
});

test('first rollout: everything earned is filed away silently, only the most impressive win is celebrated, once', () => {
  const sessions = Array.from({ length: 12 }, (_, i) => sess('s' + i, addDays('2026-10-20', i * 2)));
  const st = base({ sessions, bodyweight: bw([['2026-10-23', 255], ['2026-11-20', 244]]) });
  const plan = M.planCelebration(st, O);
  assert.equal(plan.rollout, true);
  assert.equal(plan.show.length, 1); assert.equal(plan.show[0].id, 'wl:10', 'total weight lost so far is the headline');
  assert.ok(plan.silent.length >= 3 && !plan.silent.includes('wl:10') && plan.silent.includes('wl:5') && plan.silent.includes('wk:10'));
  M.markSeen(st, [M.INIT_ID, ...plan.silent]);
  // still unseen until he taps Let's go: the headline would show again if the app were closed
  assert.deepEqual(ids(M.planCelebration(st, O).show), ['wl:10']);
  M.markSeen(st, ['wl:10']);
  const after = M.planCelebration(st, O);
  assert.equal(after.rollout, false); assert.deepEqual(after.show, []);
});
test('after rollout: new wins show together, most impressive first, and only once', () => {
  const st = base({ bodyweight: bw([['2026-10-23', 255], ['2026-11-20', 244]]), sessions: [sess('a', '2026-11-01')] });
  M.markSeen(st, [M.INIT_ID, ...M.planCelebration(st, O).silent, 'wl:10']);
  assert.deepEqual(M.planCelebration(st, O).show, []);
  st.bodyweight.push(...bw([['2026-12-02', 239.5]]));
  for (let i = 1; i < 10; i++) st.sessions.push(sess('n' + i, addDays('2026-11-02', i)));
  const p = M.planCelebration(st, O);
  assert.deepEqual(ids(p.show), ['wl:15', 'wu:240', 'wst:1', 'wk:10'], 'ranked: weight first, then the full week, then the count');
  M.markSeen(st, ids(p.show)); M.markSeen(st, ids(p.show));
  assert.deepEqual(M.planCelebration(st, O).show, []);
  assert.equal(new Set(st.milestonesSeen.map(x => x.id)).size, st.milestonesSeen.length, 'no duplicate seen records');
});
test('rollout with no win yet: a welcome card that names the next goal (needs some data); nothing for a brand-new install', () => {
  const st = base({ bodyweight: bw([['2026-10-23', 255], ['2026-11-13', 256], ['2026-11-30', 252]]) });
  const p = M.planCelebration(st, O);
  assert.equal(p.show.length, 0); assert.equal(p.welcome.kind, 'welcome'); assert.match(p.welcome.sub, /Next: 5 lb down · 2 lb to go/); assert.match(p.welcome.line, /^Marquan, big wins will pop up/);
  assert.equal(M.planCelebration(base(), O).welcome, null);
});
test('no sample data wins in the tester; named only when a name is given', () => {
  const st = base({ sessions: [sess('sample-U1-3', '2026-11-20')], bodyweight: [{ date: '2026-11-01', lb: 190, source: 'sample' }, { date: '2026-11-20', lb: 170, source: 'sample' }] });
  assert.deepEqual(M.computeWins(st, O), []);
  const w = M.computeWins(base({ bodyweight: bw([['2026-10-01', 255], ['2026-11-01', 239]]) }), { today: TODAY });
  for (const x of w) assert.ok(!/Marquan|undefined|null|NaN/.test(JSON.stringify(x)), x.id);
});

test('copy rules: no medical words, no "Boss", every win has a title, stat and line; previews never claim a date', () => {
  const wins = [];
  const sessions = Array.from({ length: 30 }, (_, i) => sess('s' + i, addDays('2026-09-01', i)));
  const daily = {}; for (let i = 0; i < 31; i++) { daily[addDays('2026-10-01', i)] = { protein: 220, steps: 8000 }; }
  wins.push(...M.computeWins(base({ sessions, daily, bodyweight: bw([['2026-09-01', 255], ['2026-12-01', 199]]) }), O));
  wins.push(...M.previewSets('Marquan').flat());
  assert.ok(wins.length > 25);
  for (const w of wins) {
    const t = [w.title, w.stat, w.sub, w.line, w.kicker].join(' | ');
    assert.ok(w.title && w.stat && w.icon, w.id);
    assert.ok(!/\b(tirzepatide|medication|shots?|dose|prescriber|doctor|cure|treat|diagnos|Boss)\b/i.test(t), t);
  }
  assert.ok(M.previewSets('').flat().every(w => w.preview === true && w.date === ''));
});

test('seen ids sync through the gist: stored as a list, merged per id, nothing lost between two phones', () => {
  const A = base({ milestonesSeen: [{ id: M.INIT_ID, at: 'a' }, { id: 'wl:5', at: 'a' }] });
  const B = base({ milestonesSeen: [{ id: M.INIT_ID, at: 'b' }, { id: 'wk:1', at: 'b' }] });
  for (const s of [A, B]) { s.settings = { ...store.state.settings, ...s.settings }; s.program = store.state.program; s.exNotes = {}; for (const k of ['activities', 'garminDays', 'dizzyEvents', 'injections', 'supplements', 'quickFoods', 'favorites', 'savedMeals', 'recentFoods', 'myFoods']) s[k] = []; }
  const keys = Object.keys(flatten(A)).filter(k => k.startsWith('ms:'));
  assert.deepEqual(keys.sort(), ['ms:%5Finit'.replace('%5F', '_'), 'ms:wl%3A5'].sort());
  const m = { hashes: {}, stamps: {}, tombs: {} };
  const out = unflatten(recsOf(merge(toDoc(flatten(B), m, B), toDoc(flatten(A), m, A))), B, stampsOf(merge(toDoc(flatten(B), m, B), toDoc(flatten(A), m, A))));
  assert.deepEqual(out.milestonesSeen.map(x => x.id).sort(), [M.INIT_ID, 'wk:1', 'wl:5'].sort());
});
test('state keeps the seen list and the setting through the same normalisation as an import', () => {
  const s = store.state;
  assert.ok(Array.isArray(s.milestonesSeen)); assert.equal(s.settings.celebrations, true);
});

test('v2.10.1 ships: version pins, cache lists the new files, plan and targets untouched', async () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.version, '2.11.0');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /rep-v2\.11\.0/); assert.match(sw, /src\/milestones\.js/); assert.match(sw, /src\/milestones-ui\.js/);
  const { PROGRAM, DEFAULT_TARGETS } = await import('../src/program.js');
  assert.equal(PROGRAM.id, 'brooke-ul4-v3'); assert.equal(DEFAULT_TARGETS.kcal, 1800); assert.equal(DEFAULT_TARGETS.protein, 210);
});

test('PRs from several workouts that are new at once collapse into one row, and every id is marked seen', () => {
  const ex = (exId, w, r) => ({ exId, sets: [{ weight: w, reps: r }] });
  const st = base({ sessions: [
    sess('q1', '2026-11-02', { exercises: [ex('bench_press', 135, 8)] }), sess('q2', '2026-11-09', { exercises: [ex('bench_press', 140, 8)] }),
    sess('q3', '2026-11-16', { exercises: [ex('bench_press', 145, 8)] }), sess('q4', '2026-11-23', { workoutId: 'L1', exercises: [ex('box_squat', 185, 8)] }), sess('q5', '2026-11-30', { workoutId: 'L1', exercises: [ex('box_squat', 195, 8)] }),
  ] });
  M.markSeen(st, [M.INIT_ID, 'wk:1']);
  const p = M.planCelebration(st, O);
  const prs = p.show.filter(w => w.kind === 'pr');
  assert.equal(prs.length, 1); assert.equal(prs[0].title, '2 new PRs'); assert.match(prs[0].sub, /Bench Press/); assert.match(prs[0].sub, /Box Squat/);
  assert.deepEqual(prs[0].ids.sort(), ['pr:q2', 'pr:q3', 'pr:q5']);
  M.markSeen(st, M.idsOf(p.show));
  assert.ok(!M.planCelebration(st, O).show.some(w => w.kind === 'pr'), 'all PR sessions seen after one tap');
});
