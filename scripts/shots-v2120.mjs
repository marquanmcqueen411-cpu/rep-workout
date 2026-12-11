// Before/after screenshots for v2.12.0 with the SAMPLE profile (scripts/seed-v2120.mjs). Usage: node scripts/shots-v2120.mjs before|after [url]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { seedV2120 } from './seed-v2120.mjs';
const PFX = process.argv[2] || 'after'; const URL = process.argv[3] || 'http://localhost:5173/';
const OUT = '/workspace/forge-v2120-shots/'; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', isMobile: true, hasTouch: true });
const p = await ctx.newPage(); p.on('dialog', d => d.accept());
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.clock.install({ time: new Date('2026-12-11T10:00:00-08:00') }); await p.clock.resume();
await p.goto(URL); await p.waitForSelector('.hero');
await p.evaluate(seedV2120, { today: '2026-12-11', stages: true });
await p.reload(); await p.waitForSelector('.hero'); await p.waitForTimeout(700);
const shot = async (name, full = false) => { await p.waitForTimeout(450); await p.screenshot({ path: `${OUT}${PFX}-${name}.png`, fullPage: full }); };
const go = async t => { await p.evaluate(t => { location.hash = t; }, t); await p.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange'))); await p.waitForTimeout(300); };
await shot('today'); await shot('today-full', true);
await go('food'); await p.click('.tabbar [data-tab=food]'); await shot('food'); await shot('food-full', true);
await p.click('.tabbar [data-tab=daily]'); await shot('daily-sleep-garmin', true);
if (await p.locator('.tabbar [data-tab=progress]').count()) { await p.click('.tabbar [data-tab=progress]'); await shot('progress', true); }
await p.click('[data-act=go][data-tab=recovery]'); await shot('recovery', true);
if (PFX === 'after') {
  await p.click('.tabbar [data-tab=daily]'); if (await p.locator('[data-act=go][data-tab=sleep]').count()) { await p.locator('[data-act=go][data-tab=sleep]').first().click(); await shot('sleep'); await shot('sleep-full', true); }
}
await p.click('.tabbar [data-tab=today]'); await p.waitForTimeout(300);
await shot('workout-overview');
await p.click('[data-act=precheck]'); await p.waitForTimeout(300);
for (const sel of ['[data-act=pq][data-k=ate][data-v="1"]', '[data-act=pq][data-k=water][data-v="1"]', '[data-act=pq][data-k=ok][data-v="1"]']) if (await p.locator(sel).count()) await p.click(sel);
await p.click('[data-act=start]'); await p.waitForSelector('section.card.ex'); await p.waitForTimeout(500);
await shot('active-exercise'); await shot('active-workout-full', true);
console.log('errors:', errs);
await b.close();
