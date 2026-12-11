import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const app = read('../src/app.js');
const sw = read('../sw.js');
const upd = read('../src/update.js');
const edition = read('../src/edition.js');
const pkg = JSON.parse(read('../package.json'));
const ver = JSON.parse(read('../version.json'));

test('v2.3.3 version pins stay in lockstep', () => {
  assert.equal(pkg.version, '2.12.0');
  assert.equal(ver.version, '2.12.0');
  assert.match(app, /APP_VERSION = '2\.12\.0'/);
  assert.match(sw, /rep-v2\.12\.0/);
  assert.match(read('../scripts/e2e.mjs'), /e2e-update\.mjs/);
});

test('v2.3.3 service worker is network-first for the shell and never caches version.json', () => {
  assert.match(sw, /skipWaiting/);
  assert.match(sw, /clients\.claim/);
  assert.match(sw, /SKIP_WAITING/);
  assert.match(sw, /\.\/src\/update\.js/);
  assert.match(sw, /pathname\.endsWith\('\/version\.json'\)/);
  assert.match(sw, /cache: 'no-store'/);
  assert.match(sw, /req\.mode === 'navigate'/);
  assert.match(sw, /p\.endsWith\('\/src\/app\.js'\)/);
  assert.match(sw, /if \(shell\)[\s\S]*fetch\(req, \{ cache: 'no-store' \}\)/);
  const assets = sw.slice(sw.indexOf('const ASSETS'), sw.indexOf('self.addEventListener'));
  assert.doesNotMatch(assets, /version\.json/);
});

test('v2.3.3 in-app update flow: bar, check, auto-apply rules, repair never touches localStorage', () => {
  assert.match(upd, /cache: 'no-store'/);
  assert.match(upd, /version\.json/);
  assert.match(upd, /searchParams\.set\('t'/);
  assert.match(upd, /visibilitychange/);
  assert.match(upd, /pageshow/);
  assert.match(upd, /SKIP_WAITING/);
  assert.match(upd, /Update available/);
  assert.match(upd, /You're on the latest/);
  assert.match(upd, /setTimeout\(\(\) => \{[\s\S]*applyUpdate\(\)[\s\S]*\}, 2000\)/);
  assert.match(upd, /shouldAutoApply/);
  assert.match(upd, /caches\.delete/);
  assert.match(upd, /unregister/);
  assert.doesNotMatch(upd, /localStorage\.(clear|removeItem)/);
  assert.match(app, /data-act="checkUpdates"/);
  assert.match(app, /data-act="repairApp"/);
  assert.match(app, /Check for updates/);
  assert.match(app, /Repair app/);
  assert.match(app, /initUpdates/);
  assert.match(app, /Does not erase your workouts/);
  assert.doesNotMatch(edition, /close Forge fully and reopen/);
  assert.match(edition, /Check for updates/);
});
