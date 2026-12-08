// v2.9.0 declutter: Today is workout-first with slim due rows and one daily row; Settings in five collapsible groups.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../src/store.js';
import { injectionTodayCard } from '../src/injection.js';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const fn = name => { const i = app.indexOf(`function ${name}(`); return app.slice(i, app.indexOf('\n}\n', i)); };
const d = s => new Date(s + 'T09:00:00');

test('tirzepatide row on Today: only inside the due window (or overdue), slim, never once logged', () => {
  const st = store.state; const saved = { inj: st.injections, day: st.settings.injectionDay, win: st.settings.injectionWindowDays };
  try {
    st.settings.injectionDay = 6; st.settings.injectionWindowDays = 2; st.injections = [];
    assert.equal(injectionTodayCard(d('2026-12-04')), '', 'Fri, never logged → hidden');
    assert.equal(injectionTodayCard(d('2026-12-08')), '', 'Tue, never logged → hidden');
    const sat = injectionTodayCard(d('2026-12-05'));
    assert.match(sat, /class="card slim inj duerow/); assert.match(sat, /Due now/); assert.match(sat, /data-act="logInj"/);
    assert.doesNotMatch(sat, /injSite|<ul class="mini">/, 'no site picker or history on Today');
    assert.match(injectionTodayCard(d('2026-12-06')), /Took it Sat 5/, 'Sun → back-date button');
    st.injections = [{ id: 'a', ts: '2026-11-28T17:00:00.000Z', date: '2026-11-28' }];
    assert.match(injectionTodayCard(d('2026-12-07')), /Overdue/, 'Mon after a missed Sat → overdue row');
    st.injections.push({ id: 'b', ts: '2026-12-05T17:00:00.000Z', date: '2026-12-05' });
    assert.equal(injectionTodayCard(d('2026-12-05')), '', 'logged → hidden');
  } finally { st.injections = saved.inj; st.settings.injectionDay = saved.day; st.settings.injectionWindowDays = saved.win; }
});

test('Today: Start before the exercise list, one daily row, slim weigh-in/check-in, class link under the week strip', () => {
  const wp = fn('workoutPreview');
  assert.ok(wp.indexOf('data-act="precheck"') < wp.indexOf('<ol class="exlist">'), 'Start sits above the list');
  const vt = fn('viewToday');
  assert.doesNotMatch(vt, /Daily snapshot/); assert.match(vt, /dailyRow\(d, t\)/); assert.match(vt, /weekStrip\(sch\.type !== 'class' \? classLink\(d\) : ''\)/);
  assert.ok(vt.indexOf('workoutPreview(') < vt.indexOf('weighInCard()'), 'workout card renders before the due rows');
  assert.doesNotMatch(vt, /h \+= `<p class="muted sm plan-note">/, 'plan note is no longer its own paragraph under the card');
  assert.match(fn('dailyRow'), /scan-today/); assert.match(fn('dailyRow'), /snap-food/); assert.match(fn('dailyRow'), /data-tab="\$\{tab\}"/);
  assert.match(fn('weighInCard'), /card slim weigh duerow/); assert.match(fn('weighInCard'), /id="wiVal"/);
  assert.match(fn('checkInCard'), /card slim checkin duerow/); assert.match(fn('checkInCard'), /COPY\.checkinEyebrow/);
  assert.match(css, /\.duerow \.btn,\.dayrow \.btn\{min-height:44px/, 'slim rows keep 44 px tap targets');
});

test('Settings: five groups in order, collapsed by default, remembered for the session; nothing removed', () => {
  assert.match(app, /\['profile', '🎯', 'Profile & goals'[\s\S]*?\['plan', '🏋️', 'Plan & workouts'[\s\S]*?\['sync', '🔄', 'Sync & Garmin'[\s\S]*?\['backup', '💾', 'Backup & data'[\s\S]*?\['about', 'ℹ️', 'About'/);
  assert.match(app, /sessionStorage\.setItem\('forge\.setOpen'/);
  const vs = fn('viewSettings');
  for (const h of ['Weekly schedule', 'Program cycle', 'Rest timer', 'Barbell / trap bar', 'Daily targets', 'Weight steps', 'Supplements', 'Protein quick foods', 'Import from Renpho', 'Backup &amp; data', 'Safety', 'Check for updates'])
    assert.ok(vs.includes(h), 'still in Settings: ' + h);
  for (const f of ['planSettingsCard()', 'injectionSettings()', 'celebrationsCard()', 'garminSettingsCard(', 'syncCard()', 'testerSettingsCards()']) assert.ok(vs.includes(f), 'still in Settings: ' + f);
  assert.doesNotMatch(vs, /^\s+h \+= `<section/m, 'every card lives in a group');
});

test('Progress: protein 7-day chart only on Daily; one Renpho button at a time', () => {
  const vp = fn('viewProgress');
  assert.doesNotMatch(vp, /Protein · last 7 days/); assert.match(fn('viewDaily'), /Protein · last 7 days/);
  assert.match(vp, /bw\.some\(b => b\.bf != null\) \? '<button class="btn ghost wide" data-act="renphoPick">/);
  assert.match(vp, /<small>@ \$\{goal\}<\/small>/, 'goal stat uses the real goal weight');
});
