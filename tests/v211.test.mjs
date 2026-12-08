// v2.1.1: big Scan barcode button on the food card, Scan food on Today, home-screen shortcut, version visible.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mealForTime } from '../src/foods.js';

const at = (h, m) => new Date(2026, 10, 29, h, m);
test('meal by time of day: breakfast <10:30, lunch <3, dinner <9, else snacks', () => {
  assert.equal(mealForTime(at(6, 0)), 'breakfast');
  assert.equal(mealForTime(at(10, 29)), 'breakfast');
  assert.equal(mealForTime(at(10, 30)), 'lunch');
  assert.equal(mealForTime(at(14, 59)), 'lunch');
  assert.equal(mealForTime(at(15, 0)), 'dinner');
  assert.equal(mealForTime(at(20, 59)), 'dinner');
  assert.equal(mealForTime(at(21, 0)), 'snacks');
  assert.equal(mealForTime(at(1, 0)), 'breakfast');
});

test('scan entry points: food card CTA, Today shortcut, manifest shortcut, version chip', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /scan-cta/); assert.match(app, /Scan barcode/); assert.match(app, /scanToday/); assert.match(app, /Scan food/);
  assert.match(app, /h \+= scanCta\(meal\);/); assert.match(app, /data-tab="food"/); assert.match(app, /function viewFood/);
  assert.match(app, /shortcut === 'scan'/); assert.match(app, /id="appVer"/);
  assert.match(app, /APP_VERSION = '2\.10\.0'/);
  const man = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.equal(man.shortcuts[0].url, './?go=scan'); assert.equal(man.shortcuts[0].name, 'Scan food');
  assert.match(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /rep-v2\.10\.0/);
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, '2.10.0');
});
