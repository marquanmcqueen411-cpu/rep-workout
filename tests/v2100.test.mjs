// v2.10.0: investor demo sandbox, exercise library, share image card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../src/store.js';
import { seedDemo, isDemo, demoBanner } from '../src/demo.js';

const R = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const app = R('src/app.js'), sc = R('src/sync-client.js'), st = R('src/store.js'), sw = R('sw.js');

test('demo uses its own storage key and is off unless the flag is set', () => {
  assert.equal(store.DEMO, false); assert.equal(isDemo(), false); assert.equal(demoBanner(), '');
  assert.equal(seedDemo(), false, 'never seeds real data');
  assert.equal(store.DEMO_KEY, 'rep-workout.v1.demo');
  assert.match(st, /const KEY = DEMO \? DEMO_KEY : STORAGE_KEY;/);
});

test('demo never syncs: no token, no meta writes, no connect, initSync returns early', () => {
  assert.match(sc, /const token = \(\) => \(DEMO \? '' :/);
  assert.match(sc, /const persist = \(\) => \{ if \(LS && !DEMO\)/);
  assert.match(sc, /if \(DEMO\) return; \/\/ v2\.10\.0: demo sandbox/);
  assert.match(sc, /if \(DEMO\) \{ status\.error = 'Sync is off in demo mode/);
  assert.match(sc, /export function disconnect\(\) \{\n  if \(DEMO\) return;/);
});

test('demo is labelled on every screen with an exit, and lives in Settings › About', () => {
  assert.match(app, /view\.innerHTML = demoText\(demoBanner\(\) \+/);
  assert.match(R('src/demo.js'), /data-act="exitDemo">Exit demo</);
  assert.match(app, /id="demoCard"><h3>Investor demo<\/h3>/);
  assert.match(R('src/demo.js'), /state\.injections = \[\]/, 'demo has no medication logs');
});

test('library: tab under Progress, search + muscle groups, records, demo badges', () => {
  assert.match(app, /'recovery', 'library', 'settings'/);
  assert.match(app, /data-tab="library">Library<\/button>/);
  assert.match(app, /id="libQ"/); assert.match(app, /data-act="libMuscle"/); assert.match(app, /id="libRecords"/);
  assert.doesNotMatch(app.slice(app.indexOf('function viewToday('), app.indexOf('function dailyRow(')), /viewLibrary|libQ|enterDemo/, 'nothing new on Today');
});

test('share image + cache list + plan untouched', () => {
  assert.match(app, /data-act="summaryImage"/);
  assert.match(sw, /\.\/src\/demo\.js/); assert.match(sw, /\.\/src\/share-card\.js/); assert.match(sw, /rep-v2\.10\.1/);
  // Brooke's plan file is not touched by v2.10.0 (her split/sets are pinned by the v2.4 tests)
  assert.doesNotMatch(R('src/program.js'), /demo|library/i);
  assert.equal(store.state.settings.targets.kcal, 1800); assert.equal(store.state.settings.targets.protein, 210);
});
