// Garmin import screens (strings only). app.js owns the state, the sheet and the click handlers.
import { activitiesOn, activityLine, garminDay } from './garmin.js';

const SINCE = [['90', '90 days'], ['365', '1 year'], ['all', 'All']];
const KIND_ICON = { walk: '🚶', run: '🏃', ride: '🚴', strength: '🏋️', swim: '🏊', hike: '🥾', other: '⏱' };

/** Auto-sync block inside the Garmin card. `a` = describeAuto(...) (level 'off' on the tester build → nothing). */
export function garminAutoSection(a, esc = x => x) {
  if (!a || a.level === 'off') return '';
  const icon = { ok: '✓', waiting: '…', stale: '⚠', error: '⚠' }[a.level] || '';
  return `<div class="banner${a.level === 'error' ? ' danger' : a.level === 'stale' ? ' warn' : ''}" id="garminAuto" style="margin:.2rem 0 .8rem"><b>Automatic sync · ${icon} ${esc(a.headline)}</b>
    ${(a.lines || []).map(l => `<div class="sm" style="margin-top:.2rem">${esc(l)}</div>`).join('')}
    ${a.conflicts ? `<div class="sm" style="margin:.4rem 0 .2rem"><b>${a.conflicts} value${a.conflicts > 1 ? 's differ' : ' differs'} from what you typed.</b> Yours are kept.</div><button class="btn sm" data-act="garminAutoReview">Review</button>` : ''}</div>`;
}

export function garminSettingsCard(state, auto = null, esc = x => x) {
  const n = (state.activities || []).length, d = (state.garminDays || []).length;
  return `<section class="card"><h3>Import from Garmin</h3>
    ${garminAutoSection(auto, esc)}${auto && auto.level !== 'off' ? '<div class="eyebrow" style="margin-top:.2rem">Or import files by hand</div>' : ''}
    <p class="muted sm">Brings your Garmin steps, sleep, weight and workouts into Forge. Everything is read on this phone; nothing is uploaded and no Garmin login is needed. Choose any of these from Garmin Connect (you can pick several at once):</p>
    <ul class="muted sm" style="margin:.4rem 0 .6rem 1.1rem;line-height:1.45">
      <li><b>Account export ZIP</b> (Garmin Account Data Management → Export Your Data): steps, resting heart rate, sleep and all workouts. Garmin emails the link in about 2 days.</li>
      <li><b>Activities.csv</b> (Connect → Activities → All Activities → Export CSV)</li>
      <li><b>Weight CSV</b> (Connect → Health Stats → Weight → Export)</li>
      <li>Single workouts as <b>FIT, GPX or TCX</b></li>
    </ul>
    <p class="muted sm">Your own entries are never overwritten: if Garmin disagrees with something you typed, you’ll see both and choose.</p>
    <button class="btn wide" data-act="garminPick">⇪ Choose Garmin files</button>
    ${n || d ? `<p class="muted sm" style="margin-top:.6rem">Imported so far: ${n} workout${n === 1 ? '' : 's'} · ${d} day${d === 1 ? '' : 's'} of steps/sleep. <button class="btn ghost sm" data-act="garminClear">Remove imported Garmin data</button></p>` : ''}</section>`;
}

/** Sheet body for the import preview. G = { parsed, since, use:Set }, plan = planImport(...). */
export function garminSheetHtml(G, plan, esc) {
  const c = plan.counts; const ok = G.parsed.files.filter(f => !f.error); const bad = G.parsed.files.filter(f => f.error);
  const total = c.activities + c.activitiesUpdated + c.steps + c.sleep + c.weights;
  const pick = total + [...G.use].length;
  const li = (n, label) => (n ? `<li><b>${n}</b> ${label}</li>` : '');
  const fileLines = G.parsed.files.map(f => f.error
    ? `<li class="muted sm">✗ <b>${esc(f.name)}</b> — ${esc(f.error)}</li>`
    : `<li class="muted sm">✓ <b>${esc(f.name)}</b> — ${[f.counts.activities && `${f.counts.activities} workout${f.counts.activities > 1 ? 's' : ''}`, f.counts.days && `${f.counts.days} day${f.counts.days > 1 ? 's' : ''}`, f.counts.weights && `${f.counts.weights} weigh-in${f.counts.weights > 1 ? 's' : ''}`].filter(Boolean).join(', ') || 'nothing in range'}</li>`).join('');
  const notes = [...new Set(ok.flatMap(f => f.notes))];
  let h = `<div class="eyebrow accent">Import from Garmin</div><h2>${total || c.conflicts ? 'Ready to import' : 'Nothing new to import'}</h2>
    <ul class="muted sm" style="list-style:none;padding:0;margin:.2rem 0 .6rem">${fileLines}</ul>
    <div class="frow"><label>Import last</label><div class="seg sm">${SINCE.map(([v, t]) => `<button class="${G.since === v ? 'on' : ''}" data-act="garminSince" data-v="${v}">${t}</button>`).join('')}</div></div>
    <ul style="margin:.4rem 0 .6rem 1.1rem;line-height:1.5">
      ${li(c.activities, c.activities === 1 ? 'new workout' : 'new workouts')}${li(c.activitiesUpdated, c.activitiesUpdated === 1 ? 'workout updated with more detail' : 'workouts updated with more detail')}${li(c.steps, c.steps === 1 ? 'day of steps' : 'days of steps')}${li(c.sleep, c.sleep === 1 ? 'night of sleep' : 'nights of sleep')}${li(c.weights, c.weights === 1 ? 'weigh-in' : 'weigh-ins')}
      ${c.same ? `<li class="muted sm">${c.same} already in Forge (skipped)</li>` : ''}
    </ul>`;
  if (c.conflicts) {
    const shown = plan.conflicts.slice(0, 40);
    h += `<div class="banner"><b>${c.conflicts} value${c.conflicts > 1 ? 's' : ''} differ from what you entered.</b> They stay as you typed them unless you choose Garmin.</div>
      <div class="seg sm"><button data-act="garminAll" data-v="mine">Keep all mine</button><button data-act="garminAll" data-v="garmin">Use Garmin for all</button></div>
      <table class="ptable"><thead><tr><th>What</th><th>You</th><th>Garmin</th><th></th></tr></thead><tbody>
      ${shown.map(x => `<tr><td>${esc(x.label)}</td><td>${esc(x.mine)}</td><td>${esc(x.garmin)}</td><td><div class="seg sm"><button class="${G.use.has(x.key) ? '' : 'on'}" data-act="garminUse" data-k="${esc(x.key)}" data-v="mine" aria-label="Keep mine">Mine</button><button class="${G.use.has(x.key) ? 'on' : ''}" data-act="garminUse" data-k="${esc(x.key)}" data-v="garmin" aria-label="Use Garmin">Garmin</button></div></td></tr>`).join('')}
      ${plan.conflicts.length > shown.length ? `<tr><td colspan="4" class="muted sm">…and ${plan.conflicts.length - shown.length} more (the buttons above apply to all of them)</td></tr>` : ''}</tbody></table>`;
  }
  if (notes.length) h += `<p class="muted sm">${notes.map(esc).join(' ')}</p>`;
  h += `<button class="btn primary xl" data-act="garminImport" ${pick ? '' : 'disabled'}>${pick ? `Import${total ? ` ${total} item${total > 1 ? 's' : ''}` : ''}${G.use.size ? ` + ${G.use.size} from Garmin` : ''}` : 'Nothing to import'}</button><button class="btn ghost wide" data-act="closeSheet">Cancel</button>`;
  return h;
}

/** Card on the Daily tab: what Garmin recorded that day. Empty string when there is nothing. */
export function garminDailyCard(state, date, esc) {
  const acts = activitiesOn(state, date); const g = garminDay(state, date);
  const bits = [];
  if (g && g.rhr) bits.push(`Resting heart rate ${g.rhr} bpm`);
  if (g && g.sleepScore) bits.push(`Sleep score ${g.sleepScore}`);
  if (!acts.length && !bits.length) return '';
  return `<section class="card"><div class="row between"><h3>Garmin</h3><span class="muted sm">imported</span></div>
    ${acts.map(a => `<p class="sm" style="margin:.3rem 0">${KIND_ICON[a.kind] || '⏱'} ${esc(a.title || '')}${a.title ? ' · ' : ''}${esc(activityLine(a))}</p>`).join('')}
    ${bits.length ? `<p class="muted sm" style="margin:.3rem 0">${bits.map(esc).join(' · ')}</p>` : ''}</section>`;
}
