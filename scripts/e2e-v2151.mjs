// Supplement schedule e2e: lift day vs rest day, ticking, protein quick-add, old synced list upgrade,
// tester + investor demo gating, widths 320/375/390/430, zero console errors. Fresh browser profiles only.
// Usage: node scripts/e2e-v2151.mjs [personalBase] [testerBase]   (serves dist/ locally if not given)
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const LIVE = args.length > 0;
const BASE = (args[0] || 'http://127.0.0.1:4176/').replace(/\/?$/, '/');
const TBASE = (args[1] || (LIVE ? BASE + 'tester/' : 'http://127.0.0.1:4176/tester/')).replace(/\/?$/, '/');
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let pass = 0;
const log = (...a) => console.log('•', ...a);
const assert = (c, m) => { if (!c) throw new Error('ASSERT: ' + m); pass++; log('ok -', m); };

let server = null;
if (!LIVE) {
  try { await fetch(BASE); } catch {
    server = spawn('python3', ['-m', 'http.server', '4176', '--bind', '127.0.0.1'], { cwd: DIST, stdio: 'ignore', detached: true });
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
  if (url.includes('/tester/')) {
    if (await page.locator('#planBuilder.show').count()) await page.click('#pbSkip');
    if (await page.locator('[data-act=onboardSave]').count()) await page.click('[data-act=onboardSave]');
  }
  await page.waitForSelector('.hero');
  return { ctx, page };
}
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
async function openDaily(page) {
  await page.click('.tabbar [data-tab=daily]');
  await page.waitForSelector('#suppCard, .card');
}
const card = page => page.evaluate(() => {
  const c = document.querySelector('#suppCard');
  if (!c) return null;
  return {
    groups: [...c.querySelectorAll('.sgroup')].map(g => ({ label: g.querySelector('.lbl')?.textContent.trim(), items: [...g.querySelectorAll('.supp[data-act=supp]')].map(b => ({ id: b.dataset.id, name: b.querySelector('b').textContent.trim(), note: b.querySelector('.snote')?.textContent.trim() || '', on: b.classList.contains('on'), h: b.getBoundingClientRect().height })) })),
    reminder: c.querySelector('.supp-remind')?.textContent.trim() || '',
    head: c.querySelector('h2')?.textContent.trim(),
    text: c.innerText,
  };
});
async function shotCard(page, name) {
  if (!SHOTS) return;
  await page.locator('#suppCard').scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const c = document.querySelector('#suppCard'); const r = c.getBoundingClientRect();
    window.scrollBy(0, r.top - 8);
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: SHOTS + name });
}
const NAMES = ['Creatine 3–5 g (daily, rest days too)', 'Vitamin D3 + K (with food that has some fat)', 'Omega-3 fish oil (with food)', 'Beet root powder', 'Pre-lift carb + protein meal + electrolytes', 'L-citrulline', 'Protein shake', 'Zinc', 'Magnesium glycinate'];
const LABELS = ['Morning, with breakfast', 'Cardio / optional', 'Pre-lift, 1–2 h before', 'After lifting / as needed', 'Dinner', 'Bedtime'];

async function layoutCheck(page, tag) {
  const o = await overflow(page);
  assert(o <= 0, `${tag}: no horizontal overflow (${o})`);
  const bad = await page.evaluate(() => {
    const out = [];
    for (const b of document.querySelectorAll('#suppCard .supp')) {
      const r = b.getBoundingClientRect();
      if (r.right > window.innerWidth + 0.5 || r.left < -0.5) out.push('offscreen ' + b.dataset.id);
      if (r.height < 56) out.push('small tap target ' + b.dataset.id + ' ' + Math.round(r.height));
      const t = b.querySelector('.stime'); if (t) { const tr = t.getBoundingClientRect(); const br = b.querySelector('b').getBoundingClientRect(); if (tr.left < br.right - 0.5 && tr.top < br.bottom - 0.5 && tr.bottom > br.top + 0.5) out.push('time overlaps name ' + b.dataset.id); }
      for (const el of b.querySelectorAll('b, small')) if (el.scrollWidth > el.clientWidth + 1) out.push('clipped ' + b.dataset.id);
    }
    return out;
  });
  assert(bad.length === 0, `${tag}: rows fit, tap targets big, nothing clipped — ${bad.join('; ')}`);
}

try {
  const ver = await (await fetch(BASE + 'version.json')).json();
  assert(ver.version === '2.17.4', 'personal version.json 2.17.4 — ' + ver.version);

  // ---------- Lift day: Wed Dec 30 2026
  {
    const { ctx, page } = await makePage(BASE, '2026-12-30T12:00:00-08:00');
    await openDaily(page);
    const c = await card(page);
    assert(c, 'lift day: supplements card shown');
    assert(JSON.stringify(c.groups.map(g => g.label)) === JSON.stringify(LABELS), 'lift day: groups in order — ' + c.groups.map(g => g.label).join(' | '));
    assert(JSON.stringify(c.groups.flatMap(g => g.items.map(i => i.name))) === JSON.stringify(NAMES), 'lift day: exact items in order');
    const beet = c.groups[1].items[0], cit = c.groups[2].items[1], zinc = c.groups[4].items[0];
    assert(c.groups[1].label === 'Cardio / optional' && c.groups[1].items.length === 1 && beet.id === 'beet-root' && beet.name === 'Beet root powder', 'Beet root powder is its own separate slot');
    assert(beet.note === "Best on Mon/Thu cardio days; don't stack with L-citrulline pre-lift; skip if lightheaded.", 'beet root note word for word');
    assert(c.groups[2].label === 'Pre-lift, 1–2 h before' && !c.groups[2].items.some(i => i.id === 'beet-root'), 'Beet root is not inside the Pre-lift group');
    assert(cit.note === 'Skip if lightheaded; never on an empty stomach.', 'citrulline note word for word');
    assert(cit.name === 'L-citrulline' && !/pine/i.test(await page.locator('#suppCard').innerText()), 'pre-lift item is L-citrulline, no pine bark on the checklist');
    assert(zinc.note === 'With food, label dose only. Ask doctor at lab follow-up (copper).', 'zinc note word for word');
    assert(c.reminder === 'No iron unless your doctor says to.', 'reminder line word for word');
    assert(/0\/9 taken/.test(c.head), 'lift day counts 9 items — ' + c.head);
    await shotCard(page, '01-supplements-liftday.png');

    // tick creatine
    await page.click('#suppCard .supp[data-id=creatine]');
    let st = await page.evaluate(() => window.__rep.state.daily['2026-12-30']?.supps || {});
    assert(!!st.creatine, 'tick creatine saved');
    assert(await page.locator('#suppCard .supp[data-id=creatine].on').count() === 1, 'creatine shows checked');
    await page.click('#suppCard .supp[data-id=zinc]');
    await page.click('#suppCard .supp[data-id=citrulline-pine]');
    st = await page.evaluate(() => window.__rep.state.daily['2026-12-30']?.supps || {});
    assert(st.zinc && st['citrulline-pine'], 'tick zinc + citrulline saved');
    await page.click('#suppCard .supp[data-id=zinc]');
    st = await page.evaluate(() => window.__rep.state.daily['2026-12-30']?.supps || {});
    assert(!st.zinc, 'untick zinc works');

    // protein shake quick-add
    const before = await page.evaluate(() => (window.__rep.state.daily['2026-12-30']?.foodLog || []).length);
    await page.click('#suppCard .supp[data-id="protein-shake"]');
    await page.waitForSelector('[data-act=suppAddP]');
    const g = await page.inputValue('#spG');
    assert(g === '50', 'protein sheet prefilled with 50 g — ' + g);
    await page.click('[data-act=suppAddP]');
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => ({ log: window.__rep.state.daily['2026-12-30']?.foodLog || [], p: window.__rep.state.daily['2026-12-30']?.protein }));
    assert(after.log.length === before + 1 && after.log.some(e => e.fromSupp === 'protein-shake'), 'protein quick-add adds one shake entry');
    assert(after.p >= 50, 'protein total includes the shake — ' + after.p);
    const c2 = await card(page);
    assert(/3\/9 taken/.test(c2.head), 'count after ticks (creatine, citrulline, shake) — ' + c2.head);

    // persisted across reload
    await page.reload(); await page.waitForSelector('.hero'); await openDaily(page);
    st = await page.evaluate(() => window.__rep.state.daily['2026-12-30']?.supps || {});
    assert(st.creatine && st['protein-shake'], 'ticks persist after reload');

    for (const w of [320, 375, 390, 430]) {
      await page.setViewportSize({ width: w, height: 844 });
      await page.waitForTimeout(150);
      await layoutCheck(page, `lift day ${w}px`);
    }
    await page.setViewportSize({ width: 390, height: 844 });

    // Settings editor shows the new list with Dinner / Bedtime options
    await page.click('.tabbar [data-tab=settings]');
    const ed = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#suppEditor .sedit')];
      return { ids: rows.map(r => r.dataset.id), opts: rows.length ? [...rows[0].querySelectorAll('select option')].map(o => o.value) : [], zincTiming: rows.find(r => r.dataset.id === 'zinc')?.querySelector('select')?.value };
    });
    if (!ed.ids.length) {
      // editor may live in a collapsed settings group; open groups
      await page.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
    }
    const ed2 = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#suppEditor .sedit')];
      return { ids: rows.map(r => r.dataset.id), opts: rows.length ? [...rows[0].querySelectorAll('select option')].map(o => o.value) : [], zincTiming: rows.find(r => r.dataset.id === 'zinc')?.querySelector('select')?.value };
    });
    assert(JSON.stringify(ed2.ids) === JSON.stringify(['creatine', 'vitamin-d3-k', 'omega-3', 'beet-root', 'prelift-meal', 'citrulline-pine', 'protein-shake', 'zinc', 'magnesium-glycinate']), 'Settings editor lists the new schedule — ' + ed2.ids.join(','));
    assert(ed2.opts.includes('cardio'), 'editor offers Cardio / optional');
    assert(ed2.opts.includes('dinner') && ed2.opts.includes('bedtime') && ed2.zincTiming === 'dinner', 'editor offers Dinner / Bedtime and keeps Zinc on Dinner');
    // edit a name in the editor, reload: edit sticks
    await page.evaluate(() => { const i = document.querySelector('#suppEditor .sedit[data-id=zinc] input[data-change=suppName]'); i.value = 'Zinc (dinner)'; i.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.reload(); await page.waitForSelector('.hero');
    assert(await page.evaluate(() => window.__rep.state.supplements.find(x => x.id === 'zinc').name) === 'Zinc (dinner)', 'editor rename survives reload (migration does not undo edits)');
    await ctx.close();
  }

  // ---------- Rest day: Tue Dec 29 2026
  {
    const { ctx, page } = await makePage(BASE, '2026-12-29T12:00:00-08:00');
    await openDaily(page);
    const c = await card(page);
    assert(JSON.stringify(c.groups.map(g => g.label)) === JSON.stringify(LABELS.filter(l => !l.startsWith('Pre-lift'))), 'rest day: no pre-lift group — ' + c.groups.map(g => g.label).join(' | '));
    assert(!c.groups.some(g => g.items.some(i => i.id === 'prelift-meal' || i.id === 'citrulline-pine')), 'rest day: no pre-lift items');
    assert(/0\/7 taken/.test(c.head), 'rest day counts 7 items — ' + c.head);
    assert(c.reminder === 'No iron unless your doctor says to.', 'rest day reminder line');
    await shotCard(page, '02-supplements-restday.png');
    for (const w of [320, 375, 390, 430]) {
      await page.setViewportSize({ width: w, height: 844 });
      await page.waitForTimeout(150);
      await layoutCheck(page, `rest day ${w}px`);
    }
    // go forward a day to Wed Dec 30 → lift day shows the group
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('[data-act=dday][data-n="-1"]');
    const c3 = await card(page);
    assert(!c3.groups.some(g => g.label === 'Pre-lift, 1–2 h before'), 'previous day (Mon cardio) has no pre-lift group');
    await page.click('[data-act=dday][data-n="-1"]');
    const c4 = await card(page);
    assert(c4.groups.some(g => g.label === 'Pre-lift, 1–2 h before'), 'Sun Dec 27 (Upper A) shows the pre-lift group');
    await ctx.close();
  }

  // ---------- Old saved list (Android defaults) upgrades on open, ticks kept
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
      localStorage.setItem('rep-workout.v1', JSON.stringify({ supplements: [{ id: 'creatine', name: 'Creatine', dose: '5 g', timing: 'morning', amount: '5 g' }, { id: 'protein-shake', name: 'Protein shake', dose: '1 shake', timing: 'post', proteinG: 50, amount: '1 shake' }], daily: { '2026-12-27': { supps: { creatine: '2026-12-27T15:00:00.000Z' } } } }));
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('old ' + e.message));
    await page.clock.install({ time: new Date('2026-12-30T12:00:00-08:00') });
    await page.goto(BASE); await page.waitForSelector('.hero');
    const ids = await page.evaluate(() => window.__rep.state.supplements.map(x => x.id));
    assert(ids.length === 9 && ids[0] === 'creatine' && ids.includes('beet-root'), 'old saved list upgraded on open — ' + ids.join(','));
    assert(await page.evaluate(() => window.__rep.state.daily['2026-12-27'].supps.creatine) === '2026-12-27T15:00:00.000Z', 'old tick kept');
    await ctx.close();
  }

  // ---------- v2.17.2 saved list with "L-citrulline + pine bark" upgrades to L-citrulline, tick kept
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('seeded2172')) return; sessionStorage.setItem('seeded2172', '1');
      localStorage.setItem('rep-workout.v1', JSON.stringify({ supplements: [
        { id: 'creatine', name: 'Creatine 3–5 g (daily, rest days too)', amount: '', timing: 'morning' },
        { id: 'vitamin-d3-k', name: 'Vitamin D3 + K (with food that has some fat)', amount: '', timing: 'morning' },
        { id: 'omega-3', name: 'Omega-3 fish oil (with food)', amount: '', timing: 'morning' },
        { id: 'prelift-meal', name: 'Pre-lift carb + protein meal + electrolytes', amount: '', timing: 'pre', liftOnly: true },
        { id: 'citrulline-pine', name: 'L-citrulline + pine bark', amount: '', timing: 'pre', liftOnly: true, note: 'Skip if lightheaded; never on an empty stomach.' },
        { id: 'protein-shake', name: 'Protein shake', amount: '1 shake', timing: 'post', proteinG: 50 },
        { id: 'zinc', name: 'Zinc', amount: '', timing: 'dinner', note: 'With food, label dose only. Ask doctor at lab follow-up (copper).' },
        { id: 'magnesium-glycinate', name: 'Magnesium glycinate', amount: '', timing: 'bedtime' }],
        oneTime: { suppSchedule: { v: 1 } }, daily: { '2026-12-30': { supps: { 'citrulline-pine': '2026-12-30T16:00:00.000Z' } } } }));
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('v2172 ' + e.message));
    await page.clock.install({ time: new Date('2026-12-30T12:00:00-08:00') });
    await page.goto(BASE); await page.waitForSelector('.hero');
    const c = await page.evaluate(() => window.__rep.state.supplements.find(x => x.id === 'citrulline-pine'));
    assert(c && c.name === 'L-citrulline', 'v2.17.2 "L-citrulline + pine bark" upgraded to L-citrulline on open — ' + (c && c.name));
    assert(await page.evaluate(() => window.__rep.state.daily['2026-12-30'].supps['citrulline-pine']) === '2026-12-30T16:00:00.000Z', 'citrulline tick kept');
    await openDaily(page);
    const txt = await page.locator('#suppCard').innerText();
    assert(/L-citrulline/.test(txt) && !/pine/i.test(txt), 'checklist shows L-citrulline, no pine bark');
    assert(await page.locator('#suppCard .supp[data-id=citrulline-pine].on').count() === 1, 'citrulline still checked from earlier tick');
    await ctx.close();
  }

  // ---------- Phone upgrading from v2.17.3 (schedule v1) gets Beet root powder once
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('seeded2173')) return; sessionStorage.setItem('seeded2173', '1');
      localStorage.setItem('rep-workout.v1', JSON.stringify({ supplements: [
        { id: 'creatine', name: 'Creatine 3–5 g (daily, rest days too)', amount: '', timing: 'morning' },
        { id: 'vitamin-d3-k', name: 'Vitamin D3 + K (with food that has some fat)', amount: '', timing: 'morning' },
        { id: 'omega-3', name: 'Omega-3 fish oil (with food)', amount: '', timing: 'morning' },
        { id: 'prelift-meal', name: 'Pre-lift carb + protein meal + electrolytes', amount: '', timing: 'pre', liftOnly: true },
        { id: 'citrulline-pine', name: 'L-citrulline', amount: '', timing: 'pre', liftOnly: true, note: 'Skip if lightheaded; never on an empty stomach.' },
        { id: 'protein-shake', name: 'Protein shake', amount: '1 shake', timing: 'post', proteinG: 50 },
        { id: 'zinc', name: 'Zinc (dinner)', amount: '', timing: 'dinner', note: 'With food, label dose only. Ask doctor at lab follow-up (copper).' },
        { id: 'magnesium-glycinate', name: 'Magnesium glycinate', amount: '', timing: 'bedtime' }],
        oneTime: { suppSchedule: { v: 1 } }, daily: { '2026-12-28': { supps: { creatine: '2026-12-28T15:00:00.000Z' } } } }));
    });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push('v2173 ' + e.message));
    await page.clock.install({ time: new Date('2026-12-28T12:00:00-08:00') }); // Mon Dec 28, cardio day
    await page.goto(BASE); await page.waitForSelector('.hero');
    let ids = await page.evaluate(() => window.__rep.state.supplements.map(x => x.id));
    assert(JSON.stringify(ids) === JSON.stringify(['creatine', 'vitamin-d3-k', 'omega-3', 'beet-root', 'prelift-meal', 'citrulline-pine', 'protein-shake', 'zinc', 'magnesium-glycinate']), 'v2.17.3 phone gets Beet root powder added in its own slot — ' + ids.join(','));
    assert(await page.evaluate(() => window.__rep.state.supplements.find(x => x.id === 'zinc').name) === 'Zinc (dinner)', 'his edit kept on upgrade');
    assert(await page.evaluate(() => window.__rep.state.daily['2026-12-28'].supps.creatine) === '2026-12-28T15:00:00.000Z', 'ticks kept on upgrade');
    assert(await page.evaluate(() => window.__rep.state.oneTime.suppSchedule.v) === 2, 'schedule migration flag now v2');
    await openDaily(page);
    const c = await card(page);
    assert(c.groups.some(g => g.label === 'Cardio / optional' && g.items.length === 1 && g.items[0].name === 'Beet root powder'), 'cardio day shows Beet root powder in its own group');
    assert(!c.groups.some(g => g.label.startsWith('Pre-lift')), 'cardio day (Mon) has no pre-lift group');
    // delete beet root in Settings, reload: stays deleted
    await page.evaluate(() => { window.__rep.state.supplements = window.__rep.state.supplements.filter(x => x.id !== 'beet-root'); window.__rep.save(); });
    await page.reload(); await page.waitForSelector('.hero');
    ids = await page.evaluate(() => window.__rep.state.supplements.map(x => x.id));
    assert(!ids.includes('beet-root'), 'after v2 ran, a deleted Beet root powder stays deleted — ' + ids.join(','));
    await ctx.close();
  }

  // ---------- Investor demo
  {
    const { ctx, page } = await makePage(BASE, '2026-12-30T12:00:00-08:00', 390, () => localStorage.setItem('forge.demo', '1'));
    await openDaily(page);
    const txt = await page.evaluate(() => document.body.innerText);
    assert(!/Citrulline|Beet root|glycinate|Ask doctor|No iron unless|Morning, with breakfast/i.test(txt), 'demo: personal schedule not shown');
    assert(!/Marquan|Brooke/.test(txt), 'demo: no Marquan / Brooke');
    assert(!/tirzepatide/i.test(txt), 'demo: no tirzepatide');
    await ctx.close();
  }

  // ---------- Tester
  {
    const tv = await (await fetch(TBASE + 'version.json')).json();
    assert(tv.version === '2.17.4', 'tester version.json 2.17.4 — ' + tv.version);
    const { ctx, page } = await makePage(TBASE, '2026-12-30T12:00:00-08:00');
    await openDaily(page);
    const txt = await page.evaluate(() => document.body.innerText);
    assert(!/Citrulline|glycinate|Ask doctor|No iron unless|Morning, with breakfast|Vitamin D3/i.test(txt), 'tester: personal schedule not shown');
    assert(!/tirzepatide|prescriber|medication/i.test(txt), 'tester: no medication text');
    const ids = await page.evaluate(() => window.__rep.state.supplements.map(x => x.id));
    assert(JSON.stringify(ids) === JSON.stringify(['creatine', 'protein-shake']), 'tester keeps old default supplements — ' + ids.join(','));
    await ctx.close();
  }

  assert(errors.length === 0, 'zero console errors — ' + errors.join(' | '));
  console.log(`ALL SUPPLEMENT E2E CHECKS PASSED (${pass})`);
} catch (e) {
  console.error(e);
  console.error('console errors:', errors);
  process.exitCode = 1;
} finally {
  await browser.close();
  if (server) try { process.kill(-server.pid); } catch { }
}
