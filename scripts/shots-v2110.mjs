// v2.11.0 screenshots with a fixed clock (phone size) → /workspace/forge-v2110-shots/
import { chromium } from 'playwright-core';
const BASE = (process.argv[2] || 'https://marquanmcqueen411-cpu.github.io/rep-workout/').replace(/\/?$/, '/');
const OUT = '/workspace/forge-v2110-shots/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function shot(name, when, { workout = null, today = true, scroll = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); p.on('dialog', d => d.accept());
  await p.clock.install({ time: new Date(when) }); await p.clock.resume();
  await p.goto(BASE); await p.waitForSelector('.hero'); await p.waitForTimeout(800);
  if (today) { await p.screenshot({ path: `${OUT}${name}-today.png` }); }
  if (workout) {
    await p.click('[data-act=precheck]');
    for (const k of ['ate', 'water']) await p.click(`[data-act=pq][data-k=${k}][data-v="1"]`);
    await p.click('[data-act=pq][data-k=ok][data-v="1"]'); await p.click('[data-act=start]');
    await p.waitForSelector('section.card.ex'); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}${name}-workout-top.png` });
    const t = await p.$('.techrow') || (scroll && await p.$(scroll));
    if (t) { await p.evaluate(() => window.scrollTo(0, document.querySelector('.techrow').getBoundingClientRect().top + scrollY - 520)); await p.waitForTimeout(200); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}${name}-workout-tech.png` }); }
  }
  console.log(name, await p.evaluate(() => document.querySelector('.chips')?.innerText.replace(/\n/g, ' | ')));
  await ctx.close();
}
await shot('p1-dec08', '2026-12-08T10:00:00-08:00');
await shot('p1-dec09', '2026-12-09T10:00:00-08:00', { workout: 'L1' });
await shot('p2w2-feb22', '2027-02-22T10:00:00-08:00', { workout: 'U1' });
await shot('p3-apr05', '2027-04-05T10:00:00-07:00', { workout: 'U1' });
await shot('p4-jun28', '2027-06-28T10:00:00-07:00', { workout: 'U1' });
await shot('p5-tech-oct04', '2027-10-04T10:00:00-07:00', { workout: 'U1' });
await shot('deload-jan04', '2027-01-04T10:00:00-08:00', { workout: 'U1' });
await browser.close();
