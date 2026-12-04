import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareVersions, shouldAutoApply } from '../src/update.js';

test('compareVersions treats missing patches as zero and compares numerically', () => {
  assert.equal(compareVersions('2.3.3', '2.3.2'), 1);
  assert.equal(compareVersions('2.3.2', '2.3.3'), -1);
  assert.equal(compareVersions('2.3.3', '2.3.3'), 0);
  assert.equal(compareVersions('2.3.10', '2.3.3'), 1);
  assert.equal(compareVersions('2.4', '2.3.9'), 1);
  assert.equal(compareVersions('2.3.3', '2.3'), 1);
});

test('shouldAutoApply only when idle — no in-progress workout, typing, or open sheet', () => {
  assert.equal(shouldAutoApply({}), true);
  assert.equal(shouldAutoApply({ active: false, typing: false, sheetOpen: false }), true);
  assert.equal(shouldAutoApply({ active: true }), false);
  assert.equal(shouldAutoApply({ typing: true }), false);
  assert.equal(shouldAutoApply({ sheetOpen: true }), false);
});
