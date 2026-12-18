// v2.14.0 e2e: Built-inspired anatomical Strength Gains/Loss body map + Recovery intact
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = (process.argv[2] || 'http://127.0.0.1:4174/').replace(/\/?$/, '/');
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SHOTS = process.env.SHOTS || '/workspace/forge-gains-shots/';
mkdirSync(SHOTS, { recursive: true });
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); log('ok -', m); };

let server = null;
try { await fetch(BASE); } catch {
  server = spawn('python3', ['-m', 'http.server', '4174', '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true });
  server.unref();
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 150));
    try { if ((await fetch(BASE)).ok) break; } catch { }
  }
}

const NOW = new Date('2026-12-17T18:00:00-08:00');
const mkSess = (id, date, exercises, extra = {}) => ({
  id, workoutId: 'U1', workoutName: 'Upper A',
  start: date + 'T17:00:00.000Z', end: date + 'T17:50:00.000Z',
  date, status: 'done', week: 1, deload: false, badDay: false,
  exercises, ...extra,
});

const SAMPLE_SESSIONS = [
  mkSess('g1', '2026-11-22', [
    { exId: 'incline_db_press', sets: [{ weight: 55, reps: 10 }, { weight: 55, reps: 10 }] },
    { exId: 'chest_supported_row', sets: [{ weight: 110, reps: 10 }, { weight: 110, reps: 10 }] },
    { exId: 'leg_press', sets: [{ weight: 220, reps: 10 }, { weight: 220, reps: 10 }] },
    { exId: 'seated_db_shoulder_press', sets: [{ weight: 40, reps: 10 }] },
    { exId: 'db_curl', sets: [{ weight: 35, reps: 10 }] },
    { exId: 'overhead_cable_extension', sets: [{ weight: 40, reps: 12 }] },
    { exId: 'standing_db_press', sets: [{ weight: 35, reps: 10 }] },
  ]),
  mkSess('g2', '2026-12-01', [
    { exId: 'incline_db_press', sets: [{ weight: 60, reps: 10 }, { weight: 60, reps: 10 }] },
    { exId: 'chest_supported_row', sets: [{ weight: 120, reps: 10 }, { weight: 120, reps: 10 }] },
    { exId: 'leg_press', sets: [{ weight: 240, reps: 10 }, { weight: 240, reps: 10 }] },
    { exId: 'seated_db_shoulder_press', sets: [{ weight: 40, reps: 10 }] },
    { exId: 'db_curl', sets: [{ weight: 32.5, reps: 10 }] },
  ]),
  mkSess('g3', '2026-12-15', [
    { exId: 'incline_db_press', sets: [{ weight: 65, reps: 10 }, { weight: 65, reps: 10 }] },
    { exId: 'chest_supported_row', sets: [{ weight: 130, reps: 10 }, { weight: 130, reps: 10 }] },
    { exId: 'leg_press', sets: [{ weight: 260, reps: 10 }, { weight: 260, reps: 10 }] },
    { exId: 'seated_db_shoulder_press', sets: [{ weight: 40, reps: 10 }] },
    { exId: 'db_curl', sets: [{ weight: 30, reps: 10 }] },
    { exId: 'standing_calf_raise', sets: [{ weight: 120, reps: 12 }] }, // 1 session only -> nodata
    { exId: 'overhead_cable_extension', sets: [{ weight: 45, reps: 12 }] },
    { exId: 'standing_db_press', sets: [{ weight: 35, reps: 10 }] },
  ]),
  // Deload session should be excluded so it never drags gains into loss
  mkSess('g4', '2026-12-16', [
    { exId: 'incline_db_press', sets: [{ weight: 40, reps: 6 }] },
  ], { deload: true }),
];

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];

async function makePage(url = BASE) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    timezoneId: 'America/Los_Angeles',
    serviceWorkers: 'block',
    colorScheme: 'dark',
  });
  const page = await ctx.newPage();
  await page.clock.install({ time: NOW });
  await page.clock.resume();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/compute-pressure|401|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('.hero');
  return { ctx, page };
}

try {
  // 1. Empty state: honest neutral "Not enough data"
  {
    const { ctx, page } = await makePage();
    await page.click('.tabbar [data-tab=progress]');
    await page.waitForSelector('.prog-seg [data-tab=gains]');
    await page.click('.prog-seg [data-tab=gains]');
    await page.waitForSelector('.gains-svg');
    const note = await page.locator('.gain-empty-note').innerText();
    assert(/No muscle has 2\+ qualifying sessions/i.test(note), 'empty state shows honest no-data message');
    const chestFill = await page.locator('.gains-svg [data-m=chest]').getAttribute('fill');
    assert(chestFill === '#2e2e38', 'empty state chest is neutral #2e2e38 — got ' + chestFill);
    await page.locator('.gains-svg [data-m=chest] path').first().click();
    await page.waitForSelector('#gainDetail');
    const det = await page.locator('#gainDetail').innerText();
    assert(/Not enough data/i.test(det), 'empty state detail says Not enough data');
    await page.locator('#gainDetail').scrollIntoViewIfNeeded(); await page.screenshot({ path: SHOTS + '04-gains-empty-nodata.png' });
    await ctx.close();
  }

  // 2. Seeded real-data state: Gains Front, Back, Muscle Detail, Lift tap, Period switch, Recovery intact
  {
    const { ctx, page } = await makePage();
    await page.evaluate(sessions => {
      const R = window.__rep;
      R.state.sessions = sessions;
      R.state.bodyweight = [{ date: '2026-11-22', lb: 252 }, { date: '2026-12-15', lb: 245 }];
      R.save();
    }, SAMPLE_SESSIONS);
    await page.reload();
    await page.waitForSelector('.hero');
    await page.click('.tabbar [data-tab=progress]');
    await page.waitForSelector('.prog-seg [data-tab=gains]');
    await page.click('.prog-seg [data-tab=gains]');
    await page.waitForSelector('.gains-svg');

    const chestFill = await page.locator('.gains-svg [data-m=chest]').getAttribute('fill');
    const bicepsFill = await page.locator('.gains-svg [data-m=biceps]').getAttribute('fill');
    const calvesFill = await page.locator('.gains-svg [data-m=calves]').getAttribute('fill');
    assert(chestFill === '#00e676' || chestFill === '#30d158', 'chest colored green for gain — got ' + chestFill);
    assert(bicepsFill === '#ff3b30' || bicepsFill === '#ff6b4a', 'biceps colored red for loss — got ' + bicepsFill);
    assert(calvesFill === '#2e2e38', 'calves (1 session) stays neutral #2e2e38 — got ' + calvesFill);

    // Tap chest on the SVG
    await page.locator('.gains-svg [data-m=chest] path').first().click();
    await page.waitForSelector('#gainDetail');
    const chestDet = await page.locator('#gainDetail').innerText();
    // v2.14.1: lift detail reads cleanly — "sessions" spelled out, dates and session count on their own tidy line, nothing stranded or overflowing
    const layout = await page.evaluate(() => {
      const out = [];
      for (const li of document.querySelectorAll('#gainDetail .gain-lifts li')) {
        const txt = li.innerText;
        const lines = [...li.querySelectorAll('.gl-line')];
        const when = li.querySelector('.gl-when');
        const spans = when ? [...when.querySelectorAll('.nowrap')] : [];
        const oneLine = el => el.getClientRects().length <= 1;
        out.push({
          txt,
          hasAbbrev: /\bsess\b/.test(txt),
          spelled: /\b\d+ sessions?\b/.test(when ? when.innerText : ''),
          lineCount: lines.length,
          whenOneLine: when ? oneLine(when) : false,
          spansOneLine: spans.length === 2 && spans.every(oneLine),
          below: lines.length === 2 && lines[1].getBoundingClientRect().top >= lines[0].getBoundingClientRect().bottom - 1,
          overflow: li.scrollWidth > li.clientWidth + 1,
          nameOverflow: li.querySelector('.grow').scrollWidth > li.querySelector('.grow').clientWidth + 1,
        });
      }
      return { out, docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    assert(layout.out.length >= 1, 'chest detail lists its lifts');
    for (const o of layout.out) {
      assert(!o.hasAbbrev && o.spelled, 'lift detail spells out sessions, no "sess" — ' + JSON.stringify(o.txt));
      assert(o.lineCount === 2 && o.below, 'dates + session count sit on their own second line — ' + JSON.stringify(o.txt));
      assert(o.whenOneLine && o.spansOneLine, 'second line is tidy: dates and session count each stay together — ' + JSON.stringify(o.txt));
      assert(!o.overflow && !o.nameOverflow, 'lift row does not overflow — ' + JSON.stringify(o.txt));
    }
    assert(!layout.docOverflow, 'no horizontal page overflow on the Gains detail');
    assert(/Chest/.test(chestDet) && /Gained/.test(chestDet) && /Incline/i.test(chestDet), 'chest detail shows gain + lift behind it');
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + '01-gains-front.png' });
    await page.locator('#gainDetail').scrollIntoViewIfNeeded(); await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + '02-gains-muscle-detail.png' });

    // Switch to Back view and tap Lats
    await page.click('.gain-side [data-v=back]');
    await page.waitForSelector('.gains-svg [data-m=lats]');
    const latsFill = await page.locator('.gains-svg [data-m=lats]').getAttribute('fill');
    assert(latsFill === '#00e676' || latsFill === '#30d158', 'lats colored green on back view — got ' + latsFill);
    await page.locator('.gains-svg [data-m=lats] path').first().click();
    await page.waitForSelector('#gainDetail');
    const latsDet = await page.locator('#gainDetail').innerText();
    assert(/Lats/.test(latsDet) && /Chest-Supported Row/i.test(latsDet), 'lats detail shows Chest-Supported Row');
    await page.evaluate(() => window.scrollTo(0, 175)); await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + '03-gains-back.png' });

    // v2.14.1: long exercise names — pick Triceps from the list (Overhead Cable Triceps Extension, Standing Dumbbell Shoulder Press)
    await page.locator('#gainList li[data-m="triceps"]').click();
    await page.waitForSelector('#gainDetail');
    const triNames = await page.locator('#gainDetail .gain-lifts li .grow b').allInnerTexts();
    assert(triNames.some(n => /Overhead Cable Triceps Extension/.test(n)), 'triceps detail includes the long name Overhead Cable Triceps Extension — ' + triNames.join(' | '));
    const longLayout = await page.evaluate(() => [...document.querySelectorAll('#gainDetail .gain-lifts li')].map(li => {
      const when = li.querySelector('.gl-when');
      const oneLine = el => el.getClientRects().length <= 1;
      const grow = li.querySelector('.grow');
      return { txt: li.innerText, abbrev: /\bsess\b/.test(li.innerText), whenOk: !!when && oneLine(when) && /\b\d+ sessions?\b/.test(when.innerText), overflow: li.scrollWidth > li.clientWidth + 1 || grow.scrollWidth > grow.clientWidth + 1 };
    }));
    for (const o of longLayout) assert(!o.abbrev && o.whenOk && !o.overflow, 'long-name lift row is tidy at iPhone width — ' + JSON.stringify(o.txt));
    await page.locator('#gainDetail').scrollIntoViewIfNeeded(); await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + '06-gains-long-name-detail.png' });

    // Tap lift inside detail -> opens exercise history sheet
    await page.locator('#gainDetail .gain-lifts li').first().click();
    await page.waitForSelector('#sheet.open');
    await page.click('#sheet button[data-act=closeSheet]');

    // Switch periods (90d, all)
    await page.click('.gain-periods [data-p="90d"]');
    await page.waitForSelector('.gain-periods [data-p="90d"].on');
    await page.click('.gain-periods [data-p="all"]');
    await page.waitForSelector('.gain-periods [data-p="all"].on');

    // Verify Recovery map still works with upgraded anatomical SVG
    await page.click('.prog-seg [data-tab=recovery]');
    await page.waitForSelector('.bodies');
    const recSvgs = await page.locator('.bodies svg').count();
    assert(recSvgs === 2, 'recovery view still renders front & back SVGs — got ' + recSvgs);
    assert(await page.locator('.wsets').count() === 1, 'recovery weekly sets card intact');
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150); await page.screenshot({ path: SHOTS + '05-recovery-map.png' });

    await ctx.close();
  }

  // 3. Investor demo mode: Gains view lights up with demo data and has no Brooke/Marquan/tirzepatide
  {
    const { ctx, page } = await makePage(BASE);
    await page.evaluate(() => { localStorage.setItem('forge.demo', '1'); });
    await page.reload();
    await page.waitForSelector('.hero');
    await page.click('.tabbar [data-tab=progress]');
    await page.waitForSelector('.prog-seg [data-tab=gains]');
    await page.click('.prog-seg [data-tab=gains]');
    await page.waitForSelector('.gains-svg');
    const bodyTxt = await page.locator('#view').innerText();
    assert(!/Brooke|Marquan|tirzepatide/i.test(bodyTxt), 'demo mode hides Brooke/Marquan/tirzepatide on Gains view');
    assert(await page.locator('.gain-summary').count() === 1, 'demo mode populates Gains summary from demo history');
    await ctx.close();
  }

  assert(errors.length === 0, 'zero console/page errors: ' + errors.join('; '));
  console.log('ALL v2.14.0 E2E CHECKS PASSED');
} finally {
  await browser.close();
  if (server) { try { process.kill(-server.pid); } catch { } }
}
