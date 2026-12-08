// Phone screenshots of Today, Daily and Settings for personal + tester (sample data, dark). Usage:
//   node scripts/shots.mjs <outDir> <prefix> [baseUrl]   (baseUrl default http://localhost:4173/ = dist)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { seedSample } from './sample-data.mjs';
const [OUT, PREFIX, BASE = 'http://localhost:4173/'] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function ctxPage() {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(process.env.SHOT_NOW || '2026-12-07T09:00:00-08:00') }); await page.clock.resume(); // a Monday: weigh-in + check-in due
  page.on('dialog', d => d.accept().catch(() => {}));
  return { ctx, page };
}
async function snap(page, name, full = true) { await page.waitForTimeout(500); await page.evaluate(() => document.getElementById('toast')?.classList.remove('show')); await page.screenshot({ path: `${OUT}/${PREFIX}-${name}.png`, fullPage: full }); console.log('wrote', `${OUT}/${PREFIX}-${name}.png`); }
async function tabs(page, ed) {
  await page.click('.tabbar [data-tab=today]'); await page.evaluate(() => window.scrollTo(0, 0)); await snap(page, `${ed}-today`);
  await page.screenshot({ path: `${OUT}/${PREFIX}-${ed}-today-fold.png` });
  await page.click('.tabbar [data-tab=daily]'); await page.evaluate(() => window.scrollTo(0, 0)); await snap(page, `${ed}-daily`);
  await page.evaluate(() => localStorage.setItem('forge.settingsView', 'collapsed'));
  await page.click('.tabbar [data-tab=settings]'); await page.evaluate(() => window.scrollTo(0, 0)); await snap(page, `${ed}-settings`);
  if (await page.locator('details.sgroup').count()) { await page.click('details.sgroup[data-sec=plan] summary'); await snap(page, `${ed}-settings-plan-open`, false); }
}
{ const { ctx, page } = await ctxPage();
  await page.goto(BASE); await page.waitForSelector('.hero');
  await page.evaluate(seedSample); await page.reload(); await page.waitForSelector('.hero');
  await tabs(page, 'personal'); await ctx.close(); }
{ const { ctx, page } = await ctxPage();
  await page.goto(BASE + 'tester/'); await page.waitForSelector('#planBuilder.show', { timeout: 15000 }); await page.click('#pbSkip');
  await page.waitForSelector('#onboard.show'); await page.click('[data-act=onboardSample]'); await page.waitForSelector('#todayTitle'); await page.waitForTimeout(2300);
  await tabs(page, 'tester'); await ctx.close(); }
await browser.close();
