// v2.14.0: milestones pop up only when a new one is reached — never again just because the app was opened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../src/milestones.js';
import { flatten, unflatten, toDoc, merge, recsOf, encodeDoc, decodeDoc } from '../src/sync.js';

const TODAY = '2026-12-17';
const O = { name: 'Marquan', today: TODAY };
const sess = (id, date, w = 135) => ({ id, date, start: date + 'T17:00:00.000Z', status: 'done', workoutId: 'U1', exercises: [{ exId: 'bench_press', sets: [{ weight: w, reps: 8 }] }] });
const bw = rows => rows.map(([date, lb]) => ({ date, lb }));
const base = (o = {}) => ({ sessions: [], bodyweight: [], daily: {}, settings: { weeklyTarget: 4, goalWeight: 200, targets: { protein: 210, steps: 7000 } }, milestonesSeen: [], ...o });
const ids = ws => ws.map(w => w.id);
const history = () => base({
  bodyweight: bw([['2026-10-23', 255], ['2026-11-20', 249], ['2026-12-10', 244]]),
  sessions: Array.from({ length: 12 }, (_, i) => sess('s' + i, `2026-11-${String(2 + i * 2).padStart(2, '0')}`, 135 + i * 5)),
  milestonesSeen: [{ id: M.INIT_ID, at: 'x' }],
});

test('baseline: old unseen wins (dated before today) are filed away quietly', () => {
  const st = history();
  const before = M.computeWins(st, O);
  assert.ok(before.length >= 4, 'history has several wins');
  assert.ok(M.planCelebration(st, O).show.length >= 4, 'without the baseline they would all pop up');
  const n = M.baselineOldWins(st, O);
  assert.equal(n, before.filter(w => w.date < TODAY).length);
  assert.deepEqual(M.planCelebration(st, O).show, []);
  assert.ok(st.milestonesSeen.some(x => x.id === 'wl:10'));
});

test('baseline: a win reached today is left alone and still shows (once)', () => {
  const st = history();
  st.bodyweight.push({ date: TODAY, lb: 239 });
  M.baselineOldWins(st, O);
  const show = ids(M.planCelebration(st, O).show);
  assert.ok(show.includes('wl:15'), 'today\'s new win still shows: ' + show.join(','));
  assert.ok(show.every(id => M.computeWins(st, O).find(w => w.id === id).date >= TODAY), 'only wins dated today show');
  M.markSeen(st, M.idsOf(M.planCelebration(st, O).show));
  assert.deepEqual(M.planCelebration(st, O).show, [], 'shown once = never again');
});

test('baseline: sets the rollout marker and never duplicates seen records', () => {
  const st = history(); st.milestonesSeen = [];
  M.baselineOldWins(st, O); M.baselineOldWins(st, O);
  const all = st.milestonesSeen.map(x => x.id);
  assert.ok(all.includes(M.INIT_ID));
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(M.planCelebration(st, O).show, []);
});

test('first rollout (v2.14.0) shows nothing, not even the best old win', () => {
  const st = history(); st.milestonesSeen = [];
  const p = M.planCelebration(st, O);
  assert.equal(p.rollout, true); assert.deepEqual(p.show, []);
});

test('new phone: history synced from the gist with only _init seen → baseline files it, nothing pops; later new win shows once', () => {
  // Android-side state as uploaded: history + only the rollout marker
  const remoteState = history();
  const rdoc = toDoc(flatten(remoteState), { stamps: {} });
  assert.deepEqual(Object.keys(rdoc.records).filter(k => k.startsWith('ms:')), ['ms:_init']);
  const wire = decodeDoc(encodeDoc(rdoc, 'Android'));
  // fresh iPhone: seed weigh-in only, nothing seen
  const fresh = base({ bodyweight: bw([['2026-10-23', 255]]) });
  const ldoc = toDoc(flatten(fresh), { stamps: {} });
  const merged = merge(ldoc, wire);
  const phone = { ...fresh, ...unflatten(recsOf(merged), fresh, {}) };
  assert.ok(phone.sessions.length === 12 && phone.bodyweight.length === 3, 'history arrived');
  assert.ok(M.planCelebration(phone, O).show.length >= 4, 'old bug: synced old wins would pop up');
  M.baselineOldWins(phone, O);
  assert.deepEqual(M.planCelebration(phone, O).show, [], 'after the baseline nothing pops');
  // the baseline is uploaded, so the other phone gets the seen ids too
  const up = toDoc(flatten(phone), { stamps: {} });
  assert.ok(Object.keys(up.records).includes('ms:wl%3A10') || Object.keys(up.records).includes('ms:wl:10'));
  // a new milestone reached today on the new phone shows once
  phone.bodyweight.push({ date: TODAY, lb: 239 });
  const show = M.planCelebration(phone, O).show;
  assert.ok(ids(show).includes('wl:15'));
  M.markSeen(phone, M.idsOf(show));
  assert.deepEqual(M.planCelebration(phone, O).show, []);
  // reopening = recomputing from saved state: still nothing
  const reopened = JSON.parse(JSON.stringify(phone));
  assert.deepEqual(M.planCelebration(reopened, O).show, []);
});

test('v2.14.0 ships: version pins and the per-device baseline key', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.version, '2.14.0');
  const ui = readFileSync(new URL('../src/milestones-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /msBaseline2131/);
  assert.match(ui, /if \(opened\) \{ markSeen\(state, idsOf\(plan\.show\)\); save\(\);/);
});
