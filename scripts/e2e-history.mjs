// Run against a local server with npm start. Use only isolated sample data.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';
import { seedSample } from './sample-data.mjs';

const safari = process.argv.includes('--webkit');
const browser = safari ? await webkit.launch() : await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox']
});
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.env.URL || 'http://localhost:5173/');
  await page.waitForSelector('.hero');
  await page.evaluate(seedSample);
  await page.evaluate(() => {
    const key = 'rep-workout.v1';
    const data = JSON.parse(localStorage.getItem(key));
    const first = data.sessions[0];
    for (let i = 0; i < 8; i++) data.sessions.push({ ...first, id: 'copy' + i });
    data.sessions.push({ ...first, id: 'older', workoutName: 'Archive <test>', date: '2020-01-01',
      start: '2020-01-01T12:00:00Z', end: '2020-01-01T12:30:00Z', status: 'ended',
      exercises: [{ ...first.exercises[0], sets: [{ reps: 5, weight: 100, done: true }, { done: false }] }] });
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  await page.click('.tabbar [data-tab=progress]');
  const rows = page.locator('.sessionOpen');
  await rows.first().waitFor();
  assert.equal(await rows.count(), 12);
  await page.click('[data-act=moreSessions]');
  assert.equal(await rows.count(), 15);
  assert.match(await rows.last().innerText(), /1 set · 30 min/);
  const search = page.locator('#sessionSearch');
  await search.fill(' NOT FOUND ');
  assert.equal(await rows.count(), 0);
  await search.fill('bench press');
  assert.ok(await rows.count() > 1);
  for (const query of ['2020-01', 'ARCHIVE']) {
    await search.fill(query);
    assert.equal(await rows.count(), 1);
    assert.match(await rows.first().innerText(), /Archive <test>/);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await rows.first().click();
  await page.waitForSelector('.panel .sumlifts');
  assert.equal(await page.locator('.panel .stats b').first().innerText(), '1');
  for (const accept of [false, true]) {
    page.once('dialog', d => accept ? d.accept() : d.dismiss());
    await page.click('.panel [data-act=delSession]');
    assert.equal(await rows.count(), accept ? 0 : 1);
  }
  await search.fill('');
  assert.match(await page.locator('#sessionResults [role=status]').innerText(), /12 of 14/);
  assert.deepEqual(errors, []);
  console.log('Workout history passed', browser.browserType().name());
} finally {
  await browser.close();
}
