// v2.15.0 e2e: small-isolation cue, aerobic ramp, bad-day safety, nutrition cues + weekly waist.
// Personal + tester + investor demo, mobile widths 320/375/390/430. Fresh browser profiles only (never real data).
// Usage: node scripts/e2e-v2150.mjs [personalBase] [testerBase]   (starts local servers on dist/ if not given)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const LIVE = args.length > 0;
const BASE = (args[0] || 'http://127.0.0.1:4175/').replace(/\/?$/, '/');
const TBASE = (args[1] || (LIVE ? BASE.replace(/\/?$/, '/') + 'tester/' : 'http://127.0.0.1:4175/tester/')).replace(/\/?$/, '/');
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let pass = 0;
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); pass++; log('ok -', m); };

let server = null;
if (!LIVE) {
  try { await fetch(BASE); } catch {
    server = spawn('python3', ['-m', 'http.server', '4175', '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true });
    server.unref();
    for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 150)); try { if ((await fetch(BASE)).ok) break; } catch { } }
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
async function makePage(url, when, width = 390, init = null) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block', colorScheme: 'dark' });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(when) });
  await page.clock.resume();
  page.on('pageerror', e => errors.push(url + ' ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/compute-pressure|401|Failed to load resource/.test(m.text())) errors.push(url + ' ' + m.text()); });
  await page.goto(url);
  if (url.includes('/tester/')) { // fresh tester opens the plan builder, then first-run setup
    await page.waitForSelector('#planBuilder.show', { timeout: 15000 });
    await page.click('#pbSkip');
    await page.waitForSelector('[data-act=onboardSave]', { timeout: 15000 });
    await page.click('[data-act=onboardSave]');
  }
  await page.waitForSelector('.hero');
  // The week 3 and ramp fixtures need a completed lift in the opening week.
  if (url === BASE && !init) await page.evaluate(() => {
    const app = window.__rep;
    app.state.sessions.push({ id: 'opening', workoutId: 'U1', workoutName: 'Upper A',
      date: '2026-12-06', start: '2026-12-06T18:00:00Z', end: '2026-12-06T18:30:00Z',
      status: 'done', exercises: [{ exId: 'bench_press', sets: [{ weight: 100, reps: 8 }] }] });
    app.save();
    app.render();
  });
  return { ctx, page };
}
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const MED = /tirzepatide|prescriber|medication/i;
const shot = async (page, name, sel) => { if (!SHOTS) return; if (sel) await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await page.screenshot({ path: SHOTS + name }); };
async function pickWorkout(page, id) {
  await page.click('[data-act=choose] >> visible=true >> nth=0');
  await page.waitForSelector('.picker [data-act=pick][data-w=' + id + ']');
  await page.click('.picker [data-act=pick][data-w=' + id + ']');
  await page.waitForSelector('#workoutPreview');
}

try {
  // ---------- Personal: Wednesday Dec 23 (Lower A), plan week 3
  {
    const { ctx, page } = await makePage(BASE, '2026-12-23T12:00:00-08:00');
    const ver = await (await fetch(BASE + 'version.json')).json();
    assert(ver.version === '2.17.2', 'personal version.json 2.17.2');
    const chips = await page.locator('.chips').first().innerText();
    assert(/Week 3 of 54/.test(chips), 'personal still on plan week 3 — ' + chips.replace(/\n/g, ' '));

    // Bad-day safety on the preview
    const prev = await page.locator('#workoutPreview').innerText();
    assert(/Bad day mode/.test(prev) && /low energy or low time only/.test(prev) && /dizzy = stop immediately/.test(prev), 'preview: bad-day safety note');
    await shot(page, '03-badday-safety.png', '#badDaySafety');

    // Pre-lift check: bad-day button only shows when no fuel; answer "No" to ate
    await page.click('[data-act=precheck]');
    await page.waitForSelector('.pq');
    await page.click('.pq [data-act=pq][data-k=ate][data-v="0"]');
    await page.waitForSelector('[data-act=startBadDay]');
    const sheetTxt = await page.locator('#sheet').innerText();
    assert(/low energy or low time only/.test(sheetTxt) && /dizzy = stop immediately/.test(sheetTxt), 'pre-lift check: bad-day safety note');
    await page.click('#sheet .backdrop', { position: { x: 5, y: 5 } });
    await page.waitForFunction(() => !document.getElementById('sheet').classList.contains('open'));

    // Small isolation cue on Upper B preview (cable lateral raise, curls, extensions)
    await pickWorkout(page, 'U2');
    const iso = await page.locator('#workoutPreview .iso-cue-sm').count();
    assert(iso >= 3, 'Upper B preview shows small-isolation cue on isolation lifts — ' + iso);
    const lat = await page.locator('#workoutPreview li', { hasText: 'Cable Lateral Raise' }).first().innerText();
    assert(/smallest jump available or add reps first/.test(lat) && /No need to force \+5 lb/.test(lat), 'cable lateral raise row has the micro-jump / rep-first cue');
    const bench = await page.locator('#workoutPreview li', { hasText: 'Incline Dumbbell Press' }).first().innerText();
    assert(!/Small isolation/.test(bench), 'compound lift has no isolation cue');

    // Start Upper B → active workout cues + bad-day safety
    await page.click('[data-act=precheck]');
    await page.waitForSelector('.pq');
    for (const k of ['ate', 'water']) await page.click('.pq [data-act=pq][data-k=' + k + '][data-v="1"]');
    await page.click('.pq [data-act=pq][data-k=ok][data-v="1"]');
    await page.click('[data-act=start]');
    await page.waitForSelector('.suggest');
    const actIso = await page.locator('.card.ex .iso-cue').count();
    assert(actIso >= 3, 'active workout shows small-isolation cue — ' + actIso);
    const actTxt = await page.locator('#view').innerText();
    assert(/low energy or low time only/.test(actTxt) && /dizzy = stop immediately/.test(actTxt), 'active workout: bad-day safety note under the toggle');
    const latCard = page.locator('.card.ex', { hasText: 'Cable Lateral Raise' }).first();
    await latCard.scrollIntoViewIfNeeded();
    await shot(page, '01-isolation-progression.png');
    // info sheet cue
    await latCard.locator('[data-act=info]').first().click();
    await page.waitForSelector('#sheet .iso-cue');
    assert(/micro-jump/.test(await page.locator('#sheet .iso-cue').innerText()), 'exercise info sheet shows the small-isolation cue');
    await ctx.close();
  }

  // ---------- Personal: plan sheet notes + ramp
  {
    const { ctx, page } = await makePage(BASE, '2026-12-23T12:00:00-08:00');
    await page.click('#phaseChip');
    await page.waitForSelector('#planIsoRule');
    const t = await page.locator('#sheet').innerText();
    assert(/micro-jump/.test(t) && /rep-first/.test(t), 'plan sheet: small-isolation progression rule');
    assert(/low energy or low time only/.test(t) && /dizzy = stop immediately/.test(t), 'plan sheet: bad-day safety');
    assert(/1,800 kcal floor and 210 g protein/.test(t), 'plan sheet: keeps 1,800 kcal floor / 210 g protein');
    assert(/180 g low-appetite floor on tirzepatide/.test(t) && /25–30 g\/day/.test(t) && /2,000–2,200 kcal/.test(t), 'plan sheet: nutrition cues');
    assert(await page.locator('#aerobicRampPlan .ramp-row').count() === 4, 'plan sheet: full 4-tier ramp');
    assert(await page.locator('#weekRampNote').count() === 1, 'plan sheet week card: ramp line');
    await ctx.close();
  }

  // ---------- Personal: Monday Dec 21 cardio + ramp; Thursday Dec 24 walk + ramp
  {
    const { ctx, page } = await makePage(BASE, '2026-12-21T10:00:00-08:00');
    const c = await page.locator('#cardioCard').innerText();
    assert(/35–45/.test(c) && /113–132/.test(c), 'Monday still straight Zone 2, 35–45 min, 113–132 bpm');
    assert(await page.locator('.aerobic-ramp').count() === 1, 'Monday: ramp card shown');
    const on = await page.locator('.aerobic-ramp .ramp-row.on').getAttribute('data-tier');
    assert(on === 'w3', 'Monday week 3: Weeks 3–4 tier highlighted — ' + on);
    const rt = await page.locator('.aerobic-ramp').innerText();
    for (const s of ['Weeks 3–4', 'Weeks 5–6', 'Weeks 7–10', 'Weeks 11+', '55–75', '80–105', '110–135', '150 min/wk', 'Hold or reduce', 'Separate from lifting']) assert(rt.includes(s), 'ramp card includes ' + s);
    await shot(page, '02-aerobic-ramp.png', '.aerobic-ramp');
    await ctx.close();
  }
  {
    const { ctx, page } = await makePage(BASE, '2026-12-24T10:00:00-08:00');
    assert(await page.locator('#aerobicRampWalk').count() === 1, 'Thursday walk day: ramp card shown');
    assert(await page.locator('#aerobicRampWalk .ramp-row.on').getAttribute('data-tier') === 'w3', 'Thursday week 3 tier highlighted');
    await ctx.close();
  }
  for (const [when, tier] of [['2026-12-28T10:00:00-08:00', 'w3'], ['2027-01-04T10:00:00-08:00', 'w5'], ['2027-01-18T10:00:00-08:00', 'w7'], ['2027-02-15T10:00:00-08:00', 'w11']]) {
    const { ctx, page } = await makePage(BASE, when);
    const on = await page.locator('.aerobic-ramp .ramp-row.on').getAttribute('data-tier');
    assert(on === tier, when.slice(0, 10) + ' Monday highlights ' + tier + ' — ' + on);
    await ctx.close();
  }

  // ---------- Personal: nutrition cues + weekly waist
  {
    const { ctx, page } = await makePage(BASE, '2026-12-23T12:00:00-08:00');
    await page.click('.tabbar [data-tab=food]');
    await page.waitForSelector('#nutritionCues');
    const f = await page.locator('.targets').innerText();
    assert(/1,?800/.test(f) && /210g/.test(f), 'Food targets unchanged: 1,800 kcal / 210 g protein');
    assert(/180 g low-appetite floor on tirzepatide/.test(f) && /25–30 g\/day/.test(f) && /2,000–2,200 kcal/.test(f) && /more than 2 lb a week for 2 weeks/.test(f), 'Food: nutrition cues');
    await shot(page, '04-nutrition-cues.png', '#nutritionCues');

    await page.click('.tabbar [data-tab=progress]');
    await page.waitForSelector('#waistCheck');
    const card = page.locator('section.card', { has: page.locator('#waistCheck') }).first();
    assert(/Bodyweight/.test(await card.innerText()), 'waist check is inside the Bodyweight card');
    assert(/No waist check yet/.test(await page.locator('#waistCheck').innerText()), 'waist empty state');
    // invalid
    await page.fill('#waistVal', '3');
    await page.click('[data-act=addWaist]');
    assert(await page.evaluate(() => !(window.__rep.state.daily['2026-12-23'] || {}).waist), 'invalid waist (3 in) is rejected');
    // sample test data
    await page.fill('#waistDate', '2026-12-09'); await page.fill('#waistVal', '42.5'); await page.click('[data-act=addWaist]');
    await page.fill('#waistDate', '2026-12-16'); await page.fill('#waistVal', '42'); await page.click('[data-act=addWaist]');
    await page.fill('#waistDate', '2026-12-23'); await page.fill('#waistVal', '41.5'); await page.click('[data-act=addWaist]');
    await page.waitForSelector('#waistLatest');
    assert((await page.locator('#waistLatest').innerText()).trim() === '41.5 in', 'latest waist 41.5 in');
    assert(/−0\.5 in/.test(await page.locator('#waistPrev').innerText()), 'vs previous −0.5 in');
    assert(/−1\.0 in/.test(await page.locator('#waistBase').innerText()), 'vs baseline −1.0 in');
    assert(await page.locator('#waistList li').count() === 3, 'three waist checks listed');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('rep-workout.v1')).daily['2026-12-23'].waist);
    assert(stored === 41.5, 'waist saved on state.daily[date].waist');
    await page.reload(); await page.waitForSelector('.hero');
    await page.click('.tabbar [data-tab=progress]'); await page.waitForSelector('#waistLatest');
    assert((await page.locator('#waistLatest').innerText()).trim() === '41.5 in', 'waist persists after reload');
    await shot(page, '05-weekly-waist.png', '#waistCheck');
    page.once('dialog', d => d.accept());
    await page.click('#waistList [data-act=delWaist][data-d="2026-12-23"]');
    await page.waitForFunction(() => document.querySelector('#waistLatest')?.textContent.trim() === '42.0 in');
    assert(true, 'delete waist check works (latest falls back to 42.0 in)');
    await ctx.close();
  }

  // ---------- Investor demo: no tirzepatide / Brooke / Marquan
  {
    const { ctx, page } = await makePage(BASE, '2026-12-23T12:00:00-08:00', 390, () => localStorage.setItem('forge.demo', '1'));
    const texts = [];
    texts.push(await page.locator('body').innerText());
    await pickWorkout(page, 'U2'); texts.push(await page.locator('body').innerText());
    await page.click('.tabbar [data-tab=food]'); await page.waitForSelector('#nutritionCues'); texts.push(await page.locator('body').innerText());
    await page.click('.tabbar [data-tab=progress]'); await page.waitForSelector('#waistCheck'); texts.push(await page.locator('body').innerText());
    if (await page.locator('#phaseChip').count()) { await page.click('.tabbar [data-tab=today]'); await page.click('#phaseChip'); await page.waitForSelector('#planIsoRule'); texts.push(await page.locator('#sheet').innerText()); }
    const all = texts.join('\n');
    assert(!MED.test(all), 'demo: no medication text');
    assert(!/Brooke|Marquan/.test(all), 'demo: no Brooke / Marquan');
    assert(/180 g low-appetite floor/.test(all), 'demo: nutrition cue shown without medication');
    await ctx.close();
  }

  // ---------- Tester: old week, no medication, features that apply
  {
    const { ctx, page } = await makePage(TBASE, '2026-12-23T12:00:00-08:00');
    const ver = await (await fetch(TBASE + 'version.json')).json();
    assert(ver.version === '2.17.2', 'tester version.json 2.17.2');
    assert(await page.locator('.aerobic-ramp').count() === 0, 'tester: no aerobic ramp (old week kept)');
    const sched = await page.evaluate(() => window.__rep.state.settings.schedule.map(x => x.type === 'lift' ? x.workout : x.type));
    assert(JSON.stringify(sched) !== JSON.stringify(['U1', 'cardio', 'rest', 'L1', 'steps', 'U2', 'L2']), 'tester keeps the old week — ' + sched.join(','));
    const texts = [await page.locator('body').innerText()];
    assert(/low energy or low time only/.test(texts[0]) && /dizzy = stop immediately/.test(texts[0]), 'tester: bad-day safety note');
    await pickWorkout(page, 'U2'); texts.push(await page.locator('body').innerText());
    assert(await page.locator('#workoutPreview .iso-cue-sm').count() >= 3, 'tester: small-isolation cue');
    await page.click('.tabbar [data-tab=food]'); await page.waitForSelector('#nutritionCues'); texts.push(await page.locator('body').innerText());
    assert(/180 g low-appetite floor/.test(texts[2]), 'tester: nutrition cues');
    await page.click('.tabbar [data-tab=progress]'); await page.waitForSelector('#waistCheck'); texts.push(await page.locator('body').innerText());
    await page.click('.tabbar [data-tab=settings]'); await page.waitForTimeout(300); texts.push(await page.locator('body').innerText());
    assert(!MED.test(texts.join('\n')), 'tester: zero tirzepatide / medication / prescriber text');
    assert(!/Brooke|Marquan/.test(texts.join('\n')), 'tester: no Brooke / Marquan');
    await ctx.close();
  }

  // ---------- Layout at 320 / 375 / 390 / 430
  for (const w of [320, 375, 390, 430]) {
    for (const [url, name] of [[BASE, 'personal'], [TBASE, 'tester']]) {
      const { ctx, page } = await makePage(url, name === 'personal' ? '2026-12-21T10:00:00-08:00' : '2026-12-23T12:00:00-08:00', w);
      let o = await overflow(page); assert(o <= 1, name + ' Today ' + w + 'px no horizontal overflow (' + o + ')');
      if (name === 'personal') {
        const rows = await page.locator('.aerobic-ramp .ramp-row').evaluateAll(els => els.map(e => { const tot = e.querySelector('.ramp-tot').getBoundingClientRect(); const txt = e.querySelector('.ramp-txt').getBoundingClientRect(); return tot.right <= e.getBoundingClientRect().right + 1 && txt.width > 80; }));
        assert(rows.length === 4 && rows.every(Boolean), 'personal ramp rows fit at ' + w + 'px');
      }
      await pickWorkout(page, 'U2');
      o = await overflow(page); assert(o <= 1, name + ' Upper B preview ' + w + 'px no overflow (' + o + ')');
      await page.click('.tabbar [data-tab=food]'); await page.waitForSelector('#nutritionCues');
      o = await overflow(page); assert(o <= 1, name + ' Food ' + w + 'px no overflow (' + o + ')');
      await page.click('.tabbar [data-tab=progress]'); await page.waitForSelector('#waistCheck');
      const fit = await page.evaluate(() => { const r = document.querySelector('#waistCheck .bwrow').getBoundingClientRect(); const b = document.querySelector('[data-act=addWaist]').getBoundingClientRect(); return b.right <= r.right + 1 && b.height >= 40; });
      o = await overflow(page); assert(o <= 1 && fit, name + ' Progress waist ' + w + 'px no overflow (' + o + ') and Add button fits');
      await ctx.close();
    }
  }

  assert(errors.length === 0, 'zero console/page errors: ' + errors.join('; '));
  console.log('ALL v2.17.2 E2E CHECKS PASSED (' + pass + ')');
} catch (e) {
  console.error(e); console.log('passed before failure: ' + pass); process.exitCode = 1;
} finally {
  await browser.close();
  if (server) { try { process.kill(-server.pid); } catch { } }
}
