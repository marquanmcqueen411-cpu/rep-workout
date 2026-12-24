import { chromium, webkit } from 'playwright-core';
import assert from 'node:assert/strict';
const base = process.env.URL || 'http://localhost:5173/';
const engine = process.argv.includes('--webkit') ? webkit : chromium;
const browser = await engine.launch(engine === chromium ? { executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] } : {});
try {
  for (const width of [390, 320, 800]) {
    const page = await browser.newPage({ viewport: { width, height: width === 320 ? 568 : 844 }, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-11-29T12:00:00-08:00'));
    await page.goto(base);
    await page.waitForSelector('.summit');
    const check = async name => {
      await page.waitForTimeout(400);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow at ' + width);
      if (process.env.SHOTS && width === 390) await page.screenshot({path: process.env.SHOTS + '/' + name + '.png'});
    };
    await check('Today');
    await page.click('.recovery-link');
    await page.waitForSelector('.reclist');
    for (const tab of ['progress', 'food', 'daily', 'settings']) {
      await page.click('.tabbar [data-tab=' + tab + ']');
      await check(tab);
      if (tab === 'progress') assert.equal(await page.locator('.calendar > span').count(), 28);
      if (tab === 'food') assert.equal(await page.locator('.mcap').count(), 4);
      if (tab === 'daily') for (const id of ['waterLog','stepLog']) {
        await page.click('[data-target=' + id + ']');
        assert.equal(await page.evaluate(() => document.activeElement.id), id);
      }
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), width, 'passed');
    await page.close();
  }
} finally { await browser.close(); }
