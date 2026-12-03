import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { STORAGE_KEY, TOKEN_KEY, IS_TESTER } from '../src/edition.js';
import { checkTesterBundle } from '../scripts/check-tester-bundle.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('personal edition keeps the original storage keys', () => {
  assert.equal(IS_TESTER, false);
  assert.equal(STORAGE_KEY, 'rep-workout.v1');
  assert.equal(TOKEN_KEY, 'rep-sync.token');
});

test('tester edition overlay uses a separate storage namespace', () => {
  const src = readFileSync(new URL('../scripts/tester/edition.js', import.meta.url), 'utf8');
  assert.match(src, /IS_TESTER = true/);
  assert.match(src, /rep-workout\.tester\.v1/);
  assert.match(src, /rep-sync\.tester\.token/);
  assert.match(src, /DEFAULT_NAME = 'Charles'/);
  assert.doesNotMatch(src, /tirzepatide|Marquan|Brooke|Fernholt|\bdose\b|\bshots?\b/i);
  const inj = readFileSync(new URL('../scripts/tester/injection.js', import.meta.url), 'utf8');
  assert.doesNotMatch(inj, /tirzepatide|medication|\bshots?\b|\bdose\b/i);
});

test('built tester bundle (if present, or built now) has no personal or medication strings', () => {
  const dist = fileURLToPath(new URL('../dist/tester', import.meta.url));
  if (!existsSync(dist + '/index.html')) {
    const r = spawnSync('node', ['scripts/build.mjs'], { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  }
  const report = checkTesterBundle(dist);
  assert.equal(report.ok, true, report.hits.join('\n'));
  const man = JSON.parse(readFileSync(dist + '/manifest.json', 'utf8'));
  assert.equal(man.name, 'Forge (Tester)');
  assert.equal(man.short_name, 'Forge Test');
  assert.equal(man.scope, './');
  const sw = readFileSync(dist + '/sw.js', 'utf8');
  assert.match(sw, /rep-tester-v2\.3\.2/);
  assert.match(sw, /!url\.pathname\.includes\('\/tester\/'\)/);
  const mainSw = readFileSync(fileURLToPath(new URL('../dist/sw.js', import.meta.url)), 'utf8');
  assert.match(mainSw, /rep-v2\.3\.2/);
  assert.match(mainSw, /url\.pathname\.includes\('\/tester\/'\)\) return/);
});

test('tester icons are the plate-F mark with a TEST tag, distinct from the personal icons', () => {
  const personal = readFileSync(new URL('../icons/icon-512-v232.png', import.meta.url));
  const tester = readFileSync(new URL('../scripts/tester/icons/icon-512-v232.png', import.meta.url));
  assert.ok(personal.length > 1000 && tester.length > 1000, 'icon PNGs exist');
  assert.notEqual(Buffer.compare(personal, tester), 0, 'tester icon must differ from the personal icon');
  const distTester = fileURLToPath(new URL('../dist/tester/icons/icon-512-v232.png', import.meta.url));
  const distPersonal = fileURLToPath(new URL('../dist/icons/icon-512-v232.png', import.meta.url));
  if (existsSync(distTester) && existsSync(distPersonal)) {
    assert.notEqual(
      Buffer.compare(readFileSync(distPersonal), readFileSync(distTester)),
      0,
      'built tester icon must not be the personal icon',
    );
  }
});
