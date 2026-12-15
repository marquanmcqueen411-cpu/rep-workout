import { chromium } from 'playwright-core';
const BASE = 'https://marquanmcqueen411-cpu.github.io/rep-workout/';
const OUT = '/workspace/forge-v2111-shots/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', isMobile: true, hasTouch: true });
const p = await ctx.newPage(); p.on('dialog', d => d.accept());
await p.clock.install({ time: new Date('2026-12-09T10:00:00-08:00') }); await p.clock.resume();
await p.goto(BASE); await p.waitForSelector('.hero');
// sample history: a week before the missed week (not his real logs)
await p.evaluate(() => {
  const s = window.__rep.state; const mk = (id, date, wid, exs) => ({ id, workoutId: wid, workoutName: { U1: 'Upper A', L1: 'Lower A', U2: 'Upper B', L2: 'Lower B' }[wid], date, start: date + 'T18:00:00', status: 'done', exercises: exs.map(([exId, w, r, n]) => ({ exId, sets: Array.from({ length: n }, () => ({ weight: w, reps: r })) })) });
  s.sessions = [
    mk('h1', '2026-11-30', 'U1', [['bench_press', 185, 8, 4]]),
    mk('h2', '2026-12-02', 'L1', [['box_squat', 185, 7, 3], ['romanian_deadlift', 155, 9, 3], ['leg_press', 270, 11, 3], ['seated_leg_curl', 100, 11, 3], ['calf_raise', 140, 14, 3]]),
    mk('h3', '2026-12-04', 'U2', [['incline_db_press', 60, 10, 3]]),
  ];
  window.__rep.save();
});
await p.reload(); await p.waitForSelector('.hero'); await p.waitForTimeout(800);
await p.screenshot({ path: OUT + 'dec09-today.png' });
console.log('TODAY:', await p.evaluate(() => document.getElementById('view').innerText.slice(0, 700)));
await p.click('[data-act=precheck]');
for (const k of ['ate', 'water']) await p.click(`[data-act=pq][data-k=${k}][data-v="1"]`);
await p.click('[data-act=pq][data-k=ok][data-v="1"]'); await p.click('[data-act=start]');
await p.waitForSelector('section.card.ex'); await p.waitForTimeout(500);
await p.screenshot({ path: OUT + 'dec09-lowerA-workout.png' });
console.log('WORKOUT:', await p.evaluate(() => document.getElementById('view').innerText.slice(0, 1200)));
await b.close();
