// v2.6 — Garmin file import. Everything runs on the device; nothing is uploaded.
//
// Reads what Garmin Connect lets you export, with no sign-up and no API key:
//   • account export ZIP (Garmin Account Data Management → Export Your Data): summarizedActivities, UDSFile (daily steps /
//     resting heart rate) and sleepData JSON
//   • Activities.csv (Connect → Activities → All Activities → Export CSV)
//   • weight CSV (Connect → Health Stats → Weight → Export)
//   • single-activity FIT / GPX / TCX (also inside a ZIP), and weight-scale FIT files
// Pure module (no DOM) so it is unit tested in tests/garmin.test.mjs. The same normalised shapes are what an automatic
// Garmin sync would produce later, so the merge/conflict code below is shared by both routes.
import { parseCSV, parseDate, KG_TO_LB } from './renpho.js';

const pad = n => String(n).padStart(2, '0');
const KM_TO_MI = 0.621371192;
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const toNum = v => { if (v == null) return null; const m = String(v).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : null; };

/** Wall-clock 'YYYY-MM-DDTHH:MM:SS' from epoch ms using the device's time zone. */
export function localStamp(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
/** Wall-clock stamp from an epoch that already encodes local time as if it were UTC (Garmin's startTimeLocal). */
export function wallStamp(msAsUtc) {
  const d = new Date(msAsUtc);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}
const stampMs = s => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(s); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN; };
const idOf = stamp => 'g' + stamp.replace(/[-:]/g, '');

/** Garmin activity-type text (CSV title, FIT sport, TCX Sport, export activityType) → one of our kinds. */
export function kindOf(raw, sub) {
  const s = `${raw || ''} ${sub || ''}`.toLowerCase().replace(/_/g, ' ');
  if (/strength|weight lifting|weightlifting|gym/.test(s) && !/cardio|walk|run|cycl|swim/.test(s)) return 'strength';
  if (/hik/.test(s)) return 'hike';
  if (/walk/.test(s)) return 'walk';
  if (/run|treadmill|trail/.test(s)) return 'run';
  if (/cycl|bik|ride|spin/.test(s)) return 'ride';
  if (/swim/.test(s)) return 'swim';
  return 'other';
}
export const KIND_LABEL = { walk: 'Walk', run: 'Run', ride: 'Ride', strength: 'Strength', swim: 'Swim', hike: 'Hike', other: 'Activity' };

export function makeActivity(o) {
  if (!o.start || !/^\d{4}-\d{2}-\d{2}T/.test(o.start)) return null;
  const a = { id: idOf(o.start), date: o.start.slice(0, 10), start: o.start, kind: o.kind || 'other', src: 'garmin', from: o.from };
  if (o.label) a.label = String(o.label).slice(0, 60);
  if (o.title) a.title = String(o.title).slice(0, 100);
  if (isNum(o.mins) && o.mins > 0) a.mins = Math.round(o.mins * 10) / 10;
  if (isNum(o.kcal) && o.kcal > 0) a.kcal = Math.round(o.kcal);
  if (isNum(o.avgHr) && o.avgHr > 20 && o.avgHr < 255) a.avgHr = Math.round(o.avgHr);
  if (isNum(o.maxHr) && o.maxHr > 20 && o.maxHr < 255) a.maxHr = Math.round(o.maxHr);
  if (isNum(o.mi) && o.mi > 0) a.mi = Math.round(o.mi * 100) / 100;
  return a;
}

// ------------------------------------------------------------------ ZIP (central directory; stored + deflate; ZIP64)
export async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser can’t unzip files. Update iOS/Android, or unzip the file first and choose the files inside.');
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter(); w.write(bytes); w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}
const u8 = async (blob, a, b) => new Uint8Array(await blob.slice(a, b).arrayBuffer());

/** List entries of a ZIP (Blob/File). Returns [{ name, method, csize, usize, offset }]. */
export async function zipEntries(blob) {
  const size = blob.size; if (size < 22) throw new Error('Not a ZIP file');
  const tailLen = Math.min(size, 65557); const tail = await u8(blob, size - tailLen, size); const tv = new DataView(tail.buffer);
  let e = -1; for (let i = tail.length - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Not a ZIP file (no directory found)');
  let total = tv.getUint16(e + 10, true), cdSize = tv.getUint32(e + 12, true), cdOff = tv.getUint32(e + 16, true);
  if ((total === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) && e >= 20 && tv.getUint32(e - 20, true) === 0x07064b50) {
    const off64 = Number(tv.getBigUint64(e - 20 + 8, true)); const h = new DataView((await u8(blob, off64, off64 + 56)).buffer);
    if (h.getUint32(0, true) === 0x06064b50) { total = Number(h.getBigUint64(32, true)); cdSize = Number(h.getBigUint64(40, true)); cdOff = Number(h.getBigUint64(48, true)); }
  }
  const cd = await u8(blob, cdOff, cdOff + cdSize); const v = new DataView(cd.buffer); const dec = new TextDecoder();
  const out = []; let p = 0;
  while (p + 46 <= cd.length && v.getUint32(p, true) === 0x02014b50) {
    const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true);
    let csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true), offset = v.getUint32(p + 42, true);
    const nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nl));
    let q = p + 46 + nl; const qe = q + el;
    while (q + 4 <= qe) { // ZIP64 extra field: only the fields that were 0xFFFFFFFF are present, in this order
      const id = v.getUint16(q, true), len = v.getUint16(q + 2, true);
      if (id === 1) { let r = q + 4; if (usize === 0xffffffff) { usize = Number(v.getBigUint64(r, true)); r += 8; } if (csize === 0xffffffff) { csize = Number(v.getBigUint64(r, true)); r += 8; } if (offset === 0xffffffff) { offset = Number(v.getBigUint64(r, true)); } }
      q += 4 + len;
    }
    if (!name.endsWith('/')) out.push({ name, method, csize, usize, offset, encrypted: !!(flags & 1) });
    p += 46 + nl + el + cl;
  }
  return out;
}
export async function zipRead(blob, entry) {
  if (entry.encrypted) throw new Error(`${entry.name} is password-protected`);
  const lh = new DataView((await u8(blob, entry.offset, entry.offset + 30)).buffer);
  if (lh.getUint32(0, true) !== 0x04034b50) throw new Error('Damaged ZIP entry');
  const start = entry.offset + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
  const data = await u8(blob, start, start + entry.csize);
  if (entry.method === 0) return data;
  if (entry.method === 8) return inflateRaw(data);
  throw new Error(`Unsupported ZIP compression (${entry.method})`);
}

// ------------------------------------------------------------------ FIT (minimal decoder: session, weight_scale, file_id, activity)
const FIT_EPOCH = 631065600; // 1989-12-31T00:00:00Z in unix seconds
const FIT_TYPES = { 0: [1, 'u', 0xff], 1: [1, 'i', 0x7f], 2: [1, 'u', 0xff], 3: [2, 'i', 0x7fff], 4: [2, 'u', 0xffff], 5: [4, 'i', 0x7fffffff], 6: [4, 'u', 0xffffffff], 8: [4, 'f'], 9: [8, 'f'], 10: [1, 'u', 0, 1], 11: [2, 'u', 0, 1], 12: [4, 'u', 0, 1], 13: [1, 'u', 0xff] };
const FIT_FILE_TYPE = { 4: 'activity', 9: 'weight', 15: 'monitoring', 28: 'monitoring', 32: 'monitoring' };

function fitField(v, off, size, btype, le) {
  const t = FIT_TYPES[btype & 0x1f];
  if (!t || size < t[0]) return undefined;
  let x;
  if (t[1] === 'f') x = t[0] === 4 ? v.getFloat32(off, le) : v.getFloat64(off, le);
  else if (t[1] === 'i') x = t[0] === 1 ? v.getInt8(off) : t[0] === 2 ? v.getInt16(off, le) : v.getInt32(off, le);
  else x = t[0] === 1 ? v.getUint8(off) : t[0] === 2 ? v.getUint16(off, le) : v.getUint32(off, le);
  if (t[1] === 'f') return Number.isFinite(x) ? x : undefined;
  if (t[3]) return x === 0 ? undefined : x;       // 'z' types: zero is invalid
  return x === t[2] ? undefined : x;              // invalid sentinel
}

/** Decode one FIT file (Uint8Array). Returns { type, sessions[], weights[], localOffset, truncated }. */
export function parseFit(bytes) {
  const out = { type: null, sessions: [], weights: [], localOffset: null, truncated: false, monitoring: false };
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let base = 0, any = false;
  while (base + 12 <= bytes.length) {
    const hs = bytes[base]; const sig = String.fromCharCode(...bytes.subarray(base + 8, base + 12));
    if (hs < 12 || sig !== '.FIT') { if (!any) throw new Error('Not a FIT file'); break; }
    any = true;
    const dataEnd = Math.min(bytes.length, base + hs + v.getUint32(base + 4, true));
    if (base + hs + v.getUint32(base + 4, true) > bytes.length) out.truncated = true;
    const defs = {}; let p = base + hs;
    try {
      while (p < dataEnd) {
        const hdr = bytes[p++]; let local, def;
        if (hdr & 0x80) { local = (hdr >> 5) & 3; def = defs[local]; }
        else if (hdr & 0x40) {
          local = hdr & 0x0f; const dev = !!(hdr & 0x20); p++; const le = bytes[p++] === 0; const global = v.getUint16(p, le); p += 2;
          const nf = bytes[p++]; const fields = []; let total = 0;
          for (let i = 0; i < nf; i++) { fields.push({ num: bytes[p], size: bytes[p + 1], bt: bytes[p + 2], off: total }); total += bytes[p + 1]; p += 3; }
          let devSize = 0; if (dev) { const nd = bytes[p++]; for (let i = 0; i < nd; i++) { devSize += bytes[p + 1]; p += 3; } }
          defs[local] = { global, le, fields, total, devSize }; continue;
        } else { local = hdr & 0x0f; def = defs[local]; }
        if (!def) throw new Error('data before definition');
        const want = def.global === 18 || def.global === 30 || def.global === 0 || def.global === 34;
        if (want) {
          const m = {}; for (const f of def.fields) { const x = fitField(v, p + f.off, f.size, f.bt, def.le); if (x !== undefined) m[f.num] = x; }
          if (def.global === 0 && m[0] != null) out.type = FIT_FILE_TYPE[m[0]] || `type${m[0]}`;
          else if (def.global === 34 && m[253] != null && m[5] != null) out.localOffset = m[5] - m[253];
          else if (def.global === 18) out.sessions.push(m);
          else if (def.global === 30) out.weights.push(m);
        }
        p += def.total + def.devSize;
      }
    } catch (e) { out.truncated = true; break; }
    base = dataEnd + 2; // trailing CRC
  }
  return out;
}

const FIT_SPORT = { 1: 'running', 2: 'cycling', 5: 'swimming', 10: 'training', 11: 'walking', 17: 'hiking', 4: 'fitness equipment', 15: 'rowing' };
export function fitToResult(fit, name = '') {
  const res = { activities: [], weights: [], days: {}, notes: [] };
  const off = fit.localOffset;
  const stamp = (secs) => off != null ? wallStamp((secs + off + FIT_EPOCH) * 1000) : localStamp((secs + FIT_EPOCH) * 1000);
  for (const s of fit.sessions) {
    const t = s[2] ?? (s[253] != null && s[7] != null ? s[253] - s[7] / 1000 : null); if (t == null) continue;
    const sub = s[6] === 20 ? 'strength training' : '';
    const sport = FIT_SPORT[s[5]] || 'other';
    const secs = (s[8] ?? s[7]) / 1000; // timer time if present
    const a = makeActivity({ start: stamp(t), kind: kindOf(sport, sub), label: sub || sport, mins: secs / 60, kcal: s[11], avgHr: s[16], maxHr: s[17], mi: isNum(s[9]) ? (s[9] / 100) / 1609.344 : null, from: 'fit' });
    if (a) res.activities.push(a);
  }
  for (const w of fit.weights) {
    if (!(w[0] > 0) || w[253] == null) continue;
    const lb = +((w[0] / 100) * KG_TO_LB).toFixed(1); const st = stamp(w[253]);
    const row = { date: st.slice(0, 10), minutes: +st.slice(11, 13) * 60 + +st.slice(14, 16), lb, from: 'fit' };
    if (w[1] > 2 && w[1] < 75 * 100) row.bf = +(w[1] / 100).toFixed(1);
    res.weights.push(row);
  }
  if (fit.type === 'monitoring') res.notes.push(`${name || 'This FIT file'} is a daily wellness file. Forge reads steps and sleep from the account export (sleepData / UDSFile JSON) instead.`);
  else if (!res.activities.length && !res.weights.length) res.notes.push(`${name || 'This FIT file'} has no activity or weigh-in in it.`);
  return res;
}

// ------------------------------------------------------------------ GPX / TCX (regex based: no DOM needed, works in tests)
const unxml = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, name) => { const m = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml); return m ? unxml(m[1].trim()) : null; };
const isoMs = s => { const t = Date.parse(s); return Number.isFinite(t) ? t : null; };
function hav(a, b) { const R = 6371000, r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r; const x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }

export function parseGpx(xml, name = '') {
  const res = { activities: [], weights: [], days: {}, notes: [] };
  for (const trk of xml.match(/<trk[\s>][\s\S]*?<\/trk>/gi) || []) {
    const pts = []; const hrs = [];
    for (const m of trk.matchAll(/<trkpt\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/gi)) {
      const lat = /lat="([^"]+)"/.exec(m[1]), lon = /lon="([^"]+)"/.exec(m[1]); const body = m[2] || '';
      const t = isoMs(tag(body, 'time')); const hr = toNum(tag(body, 'hr'));
      pts.push({ ll: lat && lon ? [+lat[1], +lon[1]] : null, t }); if (hr > 20) hrs.push(hr);
    }
    const ts = pts.map(p => p.t).filter(x => x != null); if (!ts.length) continue;
    let dist = 0, prev = null; for (const p of pts) { if (p.ll) { if (prev) dist += hav(prev, p.ll); prev = p.ll; } }
    const type = tag(trk.replace(/<trkseg[\s\S]*<\/trkseg>/i, ''), 'type');
    const a = makeActivity({ start: localStamp(Math.min(...ts)), kind: kindOf(type || tag(trk.replace(/<trkseg[\s\S]*<\/trkseg>/i, ''), 'name')), label: type, title: tag(trk.replace(/<trkseg[\s\S]*<\/trkseg>/i, ''), 'name'),
      mins: (Math.max(...ts) - Math.min(...ts)) / 60000, avgHr: hrs.length ? hrs.reduce((x, y) => x + y, 0) / hrs.length : null, maxHr: hrs.length ? Math.max(...hrs) : null, mi: dist / 1609.344, from: 'gpx' });
    if (a) res.activities.push(a);
  }
  if (!res.activities.length) res.notes.push(`${name || 'This GPX file'} has no timed track points.`);
  return res;
}

export function parseTcx(xml, name = '') {
  const res = { activities: [], weights: [], days: {}, notes: [] };
  for (const act of xml.match(/<Activity\s[\s\S]*?<\/Activity>/gi) || []) {
    const sport = (/Sport="([^"]*)"/i.exec(act) || [])[1] || '';
    const laps = act.match(/<Lap\s[\s\S]*?<\/Lap>/gi) || [];
    let secs = 0, dist = 0, kcal = 0, hrW = 0, hrT = 0, maxHr = 0; let start = isoMs(tag(act, 'Id'));
    for (const lap of laps) {
      const ls = isoMs((/StartTime="([^"]*)"/i.exec(lap) || [])[1]); if (ls != null && (start == null || ls < start)) start = ls;
      const t = toNum(tag(lap, 'TotalTimeSeconds')) || 0; secs += t; dist += toNum(tag(lap, 'DistanceMeters')) || 0; kcal += toNum(tag(lap, 'Calories')) || 0;
      const ah = toNum(tag(tag(lap, 'AverageHeartRateBpm') || '', 'Value')); if (ah > 20) { hrW += ah * (t || 1); hrT += t || 1; }
      const mh = toNum(tag(tag(lap, 'MaximumHeartRateBpm') || '', 'Value')); if (mh > maxHr) maxHr = mh;
    }
    if (start == null) continue;
    const a = makeActivity({ start: localStamp(start), kind: kindOf(sport), label: sport, mins: secs / 60, kcal, avgHr: hrT ? hrW / hrT : null, maxHr: maxHr || null, mi: dist / 1609.344, from: 'tcx' });
    if (a) res.activities.push(a);
  }
  if (!res.activities.length) res.notes.push(`${name || 'This TCX file'} has no timed activity.`);
  return res;
}

// ------------------------------------------------------------------ CSV: Activities.csv and the weight export
const hnorm = h => String(h || '').toLowerCase().replace(/[®™]/g, '').replace(/\s+/g, ' ').trim();
function durSecs(s) {
  const m = String(s || '').trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2}(?:\.\d+)?)$/); if (!m) return null;
  return (+(m[1] || 0)) * 3600 + +m[2] * 60 + parseFloat(m[3]);
}
export function isActivitiesCsv(header) { const H = header.map(hnorm); return H.includes('activity type') && H.includes('date') && (H.includes('title') || H.includes('time')); }

export function parseActivitiesCsv(text, name = '') {
  const res = { activities: [], weights: [], days: {}, notes: [] };
  const { rows } = parseCSV(text); const hi = rows.findIndex(r => isActivitiesCsv(r));
  if (hi < 0) { res.error = 'Not a Garmin Activities.csv (no “Activity Type” and “Date” columns).'; return res; }
  const H = rows[hi].map(hnorm); const col = n => H.indexOf(n); const c = { type: col('activity type'), date: col('date'), title: col('title'), cal: col('calories'), time: col('time'), avg: col('avg hr'), max: col('max hr') };
  if (c.time < 0) c.time = col('elapsed time');
  let bad = 0;
  for (const r of rows.slice(hi + 1)) {
    const d = String(r[c.date] || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!d) { bad++; continue; }
    const raw = r[c.type]; const hr = i => (i >= 0 ? toNum(r[i]) : null);
    const a = makeActivity({ start: `${d[1]}-${d[2]}-${d[3]}T${d[4]}:${d[5]}:${d[6] || '00'}`, kind: kindOf(raw), label: raw, title: c.title >= 0 && r[c.title] !== '--' ? r[c.title] : '', mins: c.time >= 0 ? (durSecs(r[c.time]) || 0) / 60 : null, kcal: c.cal >= 0 ? toNum(r[c.cal]) : null, avgHr: hr(c.avg), maxHr: hr(c.max), from: 'csv' });
    if (a) res.activities.push(a); else bad++;
  }
  if (bad) res.notes.push(`${bad} row${bad > 1 ? 's' : ''} in ${name || 'the CSV'} had no readable date.`);
  res.notes.push('Distances are skipped from CSV: Garmin writes them in your account’s unit (miles or km) without saying which.');
  return res;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const wUnit = s => (/\bkg\b/i.test(s) ? 'kg' : /\blbs?\b|pounds?/i.test(s) ? 'lb' : /\bst\b/i.test(s) ? 'st' : null);
export function isWeightCsv(header) { const H = header.map(hnorm); return H.some(h => h === 'weight' || h.startsWith('weight')) && H.some(h => h === 'time' || h === 'date') && !H.includes('activity type'); }

/** Garmin Connect weight export. Real files put the date on its own line and the readings under it ("5:17 AM,86.3 kg,…"); a one-row-per-reading "Date,Time,Weight" layout also works. */
export function parseWeightCsv(text, name = '') {
  const res = { activities: [], weights: [], days: {}, notes: [] };
  const { rows } = parseCSV(text); const hi = rows.findIndex(r => isWeightCsv(r));
  if (hi < 0) { res.error = 'Not a Garmin weight export (no “Weight” column).'; return res; }
  const H = rows[hi].map(hnorm); const wi = H.findIndex(h => h.startsWith('weight')); const fi = H.findIndex(h => /body fat/.test(h)); const di = H.indexOf('date'); const ti = H.indexOf('time');
  let curDate = null; let bad = 0; const byDay = new Map();
  for (const r of rows.slice(hi + 1)) {
    const first = String(r[0] || '').trim();
    let date = null, minutes = null;
    if (di >= 0) { const d = parseDate(r[di], 'mdy'); date = d && d.date; const t = ti >= 0 ? String(r[ti] || '').match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i) : null; if (t) { let h = +t[1]; if (/pm/i.test(t[3] || '') && h < 12) h += 12; if (/am/i.test(t[3] || '') && h === 12) h = 0; minutes = h * 60 + +t[2]; } }
    else {
      const wcell = String(r[wi] || '').trim();
      if (!wcell && first) { const dm = first.match(/^([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})$/); if (dm && MONTHS[dm[1].toLowerCase().slice(0, 3)]) curDate = `${dm[3]}-${pad(MONTHS[dm[1].toLowerCase().slice(0, 3)])}-${pad(+dm[2])}`; continue; }
      const t = first.match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i); date = curDate;
      if (t) { let h = +t[1]; if (/pm/i.test(t[3] || '') && h < 12) h += 12; if (/am/i.test(t[3] || '') && h === 12) h = 0; minutes = h * 60 + +t[2]; }
    }
    const cell = String(r[wi] || ''); const w = toNum(cell);
    if (!date || !(w > 0)) { if (cell.trim() && cell.trim() !== '--') bad++; continue; }
    const unit = wUnit(cell) || (w < 150 ? 'kg' : 'lb'); const lb = +(unit === 'kg' ? w * KG_TO_LB : unit === 'st' ? w * 14 : w).toFixed(1);
    if (lb < 50 || lb > 800) { bad++; continue; }
    const row = { date, minutes, lb, from: 'csv' }; const bf = fi >= 0 ? toNum(r[fi]) : null; if (bf > 2 && bf < 75) row.bf = +bf.toFixed(1);
    const prev = byDay.get(date); if (!prev || (minutes ?? 9999) < (prev.minutes ?? 9999)) byDay.set(date, row);
  }
  res.weights = [...byDay.values()].map(({ minutes, ...w }) => w);
  if (bad) res.notes.push(`${bad} weight row${bad > 1 ? 's' : ''} in ${name || 'the CSV'} were unreadable and skipped.`);
  if (!res.weights.length && !res.error) res.error = 'No readable weigh-ins in this file.';
  return res;
}

// ------------------------------------------------------------------ account export JSON
const GARMIN_EXPORT_ACT = 'summarizedActivitiesExport';
export function parseSummarizedActivities(json) {
  const res = { activities: [], weights: [], days: {}, notes: [] };
  const items = []; for (const w of Array.isArray(json) ? json : [json]) { if (w && Array.isArray(w[GARMIN_EXPORT_ACT])) items.push(...w[GARMIN_EXPORT_ACT]); else if (w && w.activityId != null) items.push(w); }
  for (const x of items) {
    if (!x || typeof x !== 'object') continue;
    const start = isNum(x.startTimeLocal) ? wallStamp(x.startTimeLocal) : isNum(x.startTimeGmt) ? localStamp(x.startTimeGmt) : isNum(x.beginTimestamp) ? localStamp(x.beginTimestamp) : null;
    const dur = isNum(x.movingDuration) && x.movingDuration > 0 && !isNum(x.duration) ? x.movingDuration : x.duration;
    const a = makeActivity({ start, kind: kindOf(x.activityType, x.sportType), label: String(x.activityType || '').replace(/_/g, ' '), title: x.name, mins: isNum(dur) ? dur / 60000 : null, avgHr: x.avgHr, maxHr: x.maxHr, from: 'export' });
    if (a) res.activities.push(a);
  }
  res.notes.push('Distance and calories are not read from the account export (Garmin’s units there are undocumented).');
  return res;
}
const okDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
export function parseUds(json) {
  const res = { activities: [], weights: [], days: {}, notes: [] };
  for (const x of Array.isArray(json) ? json : []) {
    const date = x && okDate(x.calendarDate); if (!date) continue;
    const d = {}; if (isNum(x.totalSteps) && x.totalSteps >= 0) d.steps = Math.round(x.totalSteps);
    if (isNum(x.restingHeartRate) && x.restingHeartRate > 20 && x.restingHeartRate < 200) d.rhr = Math.round(x.restingHeartRate);
    if (Object.keys(d).length) res.days[date] = { ...(res.days[date] || {}), ...d };
  }
  return res;
}
/** v2.12.0: Garmin sleep-stage totals (seconds) → { deepS, lightS, remS, awakeS } with only the valid numbers. */
export const STAGE_KEYS = ['deepS', 'lightS', 'remS', 'awakeS'];
export function sleepStageFields(x) {
  const o = {}; if (!x) return o;
  const src = { deepS: x.deepSleepSeconds, lightS: x.lightSleepSeconds, remS: x.remSleepSeconds, awakeS: x.awakeSleepSeconds };
  for (const k of STAGE_KEYS) { const v = src[k]; if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 86400) o[k] = Math.round(v); }
  return (o.deepS || 0) + (o.lightS || 0) + (o.remS || 0) >= 30 * 60 ? o : {};
}
export function parseSleepData(json) {
  const res = { activities: [], weights: [], days: {}, notes: [] };
  for (const x of Array.isArray(json) ? json : []) {
    const date = x && okDate(x.calendarDate); if (!date) continue;
    const secs = (+x.deepSleepSeconds || 0) + (+x.lightSleepSeconds || 0) + (+x.remSleepSeconds || 0); if (secs < 30 * 60) continue; // unconfirmed / no stages
    const h = Math.round((secs / 3600) * 10) / 10; const cur = res.days[date];
    if (!cur || h > cur.sleepH) { res.days[date] = { ...(cur || {}), sleepH: h, ...sleepStageFields(x) }; const sc = x.sleepScores && (x.sleepScores.overallScore ?? (x.sleepScores.overall && x.sleepScores.overall.value)); if (isNum(sc)) res.days[date].sleepScore = Math.round(sc); }
  }
  return res;
}

// ------------------------------------------------------------------ file router
const empty = () => ({ activities: [], weights: [], days: {}, notes: [] });
const extOf = n => (/\.([a-z0-9]+)$/i.exec(n) || [])[1]?.toLowerCase() || '';
const baseName = n => String(n).split('/').pop();
const dec = new TextDecoder('utf-8');

/** Parse one JSON export document by sniffing its shape. */
export function parseJsonDoc(json, name = '') {
  const first = Array.isArray(json) ? json.find(x => x && typeof x === 'object') : json;
  if (first && (Array.isArray(first[GARMIN_EXPORT_ACT]) || (first.activityId != null && first.activityType != null))) return { kind: 'activities', ...parseSummarizedActivities(json) };
  if (first && ('deepSleepSeconds' in first || 'sleepStartTimestampGMT' in first)) return { kind: 'sleep', ...parseSleepData(json) };
  if (first && 'calendarDate' in first && ('totalSteps' in first || 'restingHeartRate' in first || 'totalKilocalories' in first)) return { kind: 'daily', ...parseUds(json) };
  return { kind: 'unknown', ...empty(), error: `${name || 'This JSON file'} isn’t one Forge knows (expected summarizedActivities, UDSFile or sleepData from a Garmin export).` };
}

/**
 * Parse one picked file (File/Blob with .name). Returns { name, kind, activities, weights, days, notes, error? }.
 * ZIPs are opened: a Garmin account export is read for its summaries, an activity/wellness ZIP for the files inside.
 */
export async function parseGarminFile(file, { maxFitInZip = 400 } = {}) {
  const name = file.name || 'file'; const ext = extOf(name);
  const done = (r, kind) => ({ name, kind, ...empty(), ...r });
  try {
    if (ext === 'zip') {
      const entries = await zipEntries(file); const total = empty(); let used = 0, fits = 0, nested = 0, skippedFit = 0; const parts = [];
      for (const e of entries) {
        const bn = baseName(e.name); if (bn.startsWith('.') || /^__MACOSX/.test(e.name)) continue; const x = extOf(bn);
        let r = null;
        if (x === 'zip') { nested++; continue; }
        if (x === 'json' && /(summarizedActivities|UDSFile|sleepData)/i.test(bn)) { r = parseJsonDoc(JSON.parse(dec.decode(await zipRead(file, e))), bn); }
        else if (x === 'fit') { if (fits >= maxFitInZip) { skippedFit++; continue; } fits++; r = fitToResult(parseFit(await zipRead(file, e)), bn); }
        else if (x === 'gpx') r = parseGpx(dec.decode(await zipRead(file, e)), bn);
        else if (x === 'tcx') r = parseTcx(dec.decode(await zipRead(file, e)), bn);
        else if (x === 'csv') { const t = dec.decode(await zipRead(file, e)); const head = parseCSV(t).rows.find(r2 => isActivitiesCsv(r2) || isWeightCsv(r2)); r = head ? (isActivitiesCsv(head) ? parseActivitiesCsv(t, bn) : parseWeightCsv(t, bn)) : null; }
        if (!r) continue;
        used++; total.activities.push(...r.activities); total.weights.push(...r.weights); total.notes.push(...(r.notes || []));
        for (const [d, v] of Object.entries(r.days || {})) total.days[d] = { ...(total.days[d] || {}), ...v };
        if (r.kind && !parts.includes(r.kind)) parts.push(r.kind);
      }
      if (nested) total.notes.push(`${nested} zip file${nested > 1 ? 's' : ''} inside the archive ${nested > 1 ? 'were' : 'was'} skipped (raw device files; the summaries already cover them).`);
      if (skippedFit) total.notes.push(`${skippedFit} more FIT files were skipped (limit ${maxFitInZip} per ZIP).`);
      if (!used) return done({ ...total, error: 'Nothing Forge can read in this ZIP (looking for summarizedActivities, UDSFile and sleepData JSON, or FIT/GPX/TCX/CSV files).' }, 'zip');
      return done({ ...total, notes: [...new Set(total.notes)] }, 'zip');
    }
    if (ext === 'fit') return done(fitToResult(parseFit(new Uint8Array(await file.arrayBuffer())), name), 'fit');
    const text = dec.decode(new Uint8Array(await file.arrayBuffer()));
    if (ext === 'gpx') return done(parseGpx(text, name), 'gpx');
    if (ext === 'tcx') return done(parseTcx(text, name), 'tcx');
    if (ext === 'json') return done(parseJsonDoc(JSON.parse(text), name), 'json');
    if (ext === 'csv' || ext === 'txt' || !ext) {
      const rows = parseCSV(text).rows;
      if (rows.some(r => isActivitiesCsv(r))) return done(parseActivitiesCsv(text, name), 'activities');
      if (rows.some(r => isWeightCsv(r))) return done(parseWeightCsv(text, name), 'weight');
      const head = (rows[0] || []).slice(0, 6).join(' | ');
      return done({ error: `${name} isn’t a Garmin Activities or weight export.${head ? ` First columns: ${head}.` : ''} Garmin’s steps and sleep report CSVs can’t be used: they show dates like “Wed” or “16-Jun” with no year. Use the account export instead.` }, 'csv');
    }
    return done({ error: `${name}: unsupported file type (.${ext}).` }, ext);
  } catch (e) {
    return done({ error: `${name}: ${e && e.message ? e.message : 'could not be read'}` }, ext);
  }
}

/** Parse many files and combine. Returns { files:[{name,kind,counts,error,notes}], activities, weights, days }. */
export async function parseGarminFiles(files) {
  const out = { files: [], activities: [], weights: [], days: {} };
  for (const f of Array.from(files)) {
    const r = await parseGarminFile(f);
    out.files.push({ name: r.name, kind: r.kind, error: r.error || null, notes: r.notes || [], counts: { activities: r.activities.length, days: Object.keys(r.days).length, weights: r.weights.length } });
    out.activities.push(...r.activities); out.weights.push(...r.weights);
    for (const [d, v] of Object.entries(r.days)) out.days[d] = { ...(out.days[d] || {}), ...v };
  }
  return out;
}

// ------------------------------------------------------------------ merge: dedupe + conflict-aware plan/apply
const RANK = { fit: 4, api: 4, export: 3, tcx: 3, gpx: 2, csv: 2 };
const GAP_MS = 120000; // same start within 2 minutes = same activity (CSV / FIT / GPX / export all round differently)

/** Collapse activities that are the same workout seen in several files; the richest record keeps its id, gaps are filled from the others. */
export function dedupeActivities(list) {
  const sorted = [...list].sort((a, b) => stampMs(a.start) - stampMs(b.start) || (RANK[b.from] || 0) - (RANK[a.from] || 0));
  const out = [];
  for (const a of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(stampMs(a.start) - stampMs(last.start)) <= GAP_MS) { out[out.length - 1] = mergeActivity(last, a); continue; }
    out.push({ ...a });
  }
  return out;
}
function mergeActivity(keep, other) {
  const [hi, lo] = (RANK[other.from] || 0) > (RANK[keep.from] || 0) ? [other, keep] : [keep, other];
  const m = { ...lo, ...Object.fromEntries(Object.entries(hi).filter(([, v]) => v !== undefined && v !== '')) };
  m.id = keep.id; m.start = keep.start; m.date = keep.date; // the first-seen start is the identity; later files never rename it
  if (!m.title && lo.title) m.title = lo.title;
  return m;
}

const rec = (state) => (Array.isArray(state.activities) ? state.activities : []);
export const garminDay = (state, date) => (Array.isArray(state.garminDays) ? state.garminDays.find(x => x.date === date) : null) || null;
const emptyNum = v => v == null || v === '' || +v === 0;
const sameNum = (a, b, eps = 0.0001) => Math.abs(+a - +b) <= eps;
const fmtDay = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };

/**
 * Compare parsed Garmin data with the app state. Nothing is changed here.
 * Returns { activities:{add[],update[],same}, days:[{date,steps?,sleep?}], weights:[…], conflicts:[…], counts }.
 * A conflict is a day where you typed a value yourself and Garmin disagrees; those are never overwritten unless chosen.
 */
export function planImport(state, parsed) {
  const plan = { activities: { add: [], update: [], same: 0 }, days: [], weights: [], conflicts: [], counts: {} };
  const incoming = dedupeActivities(parsed.activities || []); const mine = rec(state);
  for (const a of incoming) {
    const cur = mine.find(x => x.id === a.id || Math.abs(stampMs(x.start) - stampMs(a.start)) <= GAP_MS);
    if (!cur) { plan.activities.add.push(a); continue; }
    const merged = mergeActivity(cur, a); merged.id = cur.id; merged.start = cur.start; merged.date = cur.date;
    if (JSON.stringify(merged) === JSON.stringify(cur)) plan.activities.same++; else plan.activities.update.push(merged);
  }
  for (const [date, g] of Object.entries(parsed.days || {})) {
    const d = (state.daily && state.daily[date]) || {}; const prev = garminDay(state, date) || {}; const row = { date, g, steps: null, sleep: null };
    if (g.steps != null) {
      const cur = d.steps;
      const status = emptyNum(cur) ? 'new' : sameNum(cur, g.steps) ? 'same' : prev.steps != null && sameNum(cur, prev.steps) ? 'update' : 'conflict';
      row.steps = { status, cur: emptyNum(cur) ? null : +cur, garmin: g.steps };
      if (status === 'conflict') plan.conflicts.push({ key: `steps|${date}`, date, field: 'steps', label: `Steps · ${fmtDay(date)}`, mine: `${(+cur).toLocaleString()}`, garmin: g.steps.toLocaleString() });
    }
    if (g.sleepH != null) {
      const cur = d.sleep;
      const status = emptyNum(cur) ? 'new' : sameNum(cur, g.sleepH, 0.05) ? 'same' : prev.sleepH != null && sameNum(cur, prev.sleepH, 0.05) ? 'update' : 'conflict';
      row.sleep = { status, cur: emptyNum(cur) ? null : +cur, garmin: g.sleepH };
      if (status === 'conflict') plan.conflicts.push({ key: `sleep|${date}`, date, field: 'sleep', label: `Sleep · ${fmtDay(date)}`, mine: `${+cur} h`, garmin: `${g.sleepH} h` });
    }
    plan.days.push(row);
  }
  const bw = Array.isArray(state.bodyweight) ? state.bodyweight : [];
  for (const w of parsed.weights || []) {
    const cur = bw.find(b => b.date === w.date);
    const status = !cur ? 'new' : sameNum(cur.lb, w.lb, 0.15) ? 'same' : cur.source === 'garmin' ? 'update' : 'conflict';
    plan.weights.push({ date: w.date, lb: w.lb, bf: w.bf, status, cur: cur ? cur.lb : null });
    if (status === 'conflict') plan.conflicts.push({ key: `weight|${w.date}`, date: w.date, field: 'weight', label: `Weight · ${fmtDay(w.date)}`, mine: `${cur.lb} lb${cur.source && cur.source !== 'garmin' ? ` (${cur.source})` : ''}`, garmin: `${w.lb} lb` });
  }
  plan.conflicts.sort((a, b) => b.date.localeCompare(a.date) || a.field.localeCompare(b.field));
  const n = (arr, st) => arr.filter(x => x.status === st).length;
  const stepRows = plan.days.map(r => r.steps).filter(Boolean), sleepRows = plan.days.map(r => r.sleep).filter(Boolean);
  plan.counts = {
    activities: plan.activities.add.length, activitiesUpdated: plan.activities.update.length, activitiesSame: plan.activities.same,
    steps: stepRows.filter(r => r.status === 'new' || r.status === 'update').length, sleep: sleepRows.filter(r => r.status === 'new' || r.status === 'update').length,
    weights: plan.weights.filter(r => r.status === 'new' || r.status === 'update').length,
    same: n(stepRows, 'same') + n(sleepRows, 'same') + n(plan.weights, 'same') + plan.activities.same, conflicts: plan.conflicts.length,
  };
  return plan;
}

/** Apply a plan to the state (mutates). useGarmin = Set/array of conflict keys the user chose to overwrite. Returns counts applied. */
export function applyImport(state, plan, useGarmin = []) {
  const use = new Set(useGarmin); const done = { activities: 0, steps: 0, sleep: 0, weights: 0, keptMine: 0 };
  if (!Array.isArray(state.activities)) state.activities = [];
  const byId = new Map(state.activities.map(a => [a.id, a]));
  for (const a of [...plan.activities.add, ...plan.activities.update]) { const had = byId.has(a.id); byId.set(a.id, a); if (!had) done.activities++; }
  state.activities = [...byId.values()].sort((a, b) => String(a.start).localeCompare(String(b.start)));
  state.daily ||= {}; if (!Array.isArray(state.garminDays)) state.garminDays = [];
  const gmap = new Map(state.garminDays.map(x => [x.date, x]));
  // same blank day the app's day() creates, so a day made here behaves like any other
  const dayOf = date => (state.daily[date] ||= { protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: null, steps: 0, dizzy: null, dizzyNote: '', cls: false });
  for (const r of plan.days) {
    gmap.set(r.date, { ...(gmap.get(r.date) || {}), date: r.date, ...Object.fromEntries(['steps', 'sleepH', 'rhr', 'sleepScore', ...STAGE_KEYS].filter(k => r.g[k] != null).map(k => [k, r.g[k]])) });
    if (r.steps) {
      if (r.steps.status === 'new' || r.steps.status === 'update' || (r.steps.status === 'conflict' && use.has(`steps|${r.date}`))) { dayOf(r.date).steps = r.steps.garmin; done.steps++; }
      else if (r.steps.status === 'conflict') done.keptMine++;
    }
    if (r.sleep) {
      if (r.sleep.status === 'new' || r.sleep.status === 'update' || (r.sleep.status === 'conflict' && use.has(`sleep|${r.date}`))) { dayOf(r.date).sleep = r.sleep.garmin; done.sleep++; }
      else if (r.sleep.status === 'conflict') done.keptMine++;
    }
  }
  state.garminDays = [...gmap.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (plan.weights.length) {
    state.bodyweight ||= []; const map = new Map(state.bodyweight.map(b => [b.date, b]));
    for (const w of plan.weights) {
      const ok = w.status === 'new' || w.status === 'update' || (w.status === 'conflict' && use.has(`weight|${w.date}`));
      if (!ok) { if (w.status === 'conflict') done.keptMine++; continue; }
      const prev = map.get(w.date) || {}; const e = { ...prev, date: w.date, lb: w.lb, source: 'garmin' }; if (w.bf != null && prev.bf == null) e.bf = w.bf;
      map.set(w.date, e); done.weights++;
    }
    state.bodyweight = [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  return done;
}

/** Keep only data from `since` (a 'YYYY-MM-DD') onward. */
export function filterSince(parsed, since) {
  if (!since) return parsed;
  return { ...parsed, activities: (parsed.activities || []).filter(a => a.date >= since), weights: (parsed.weights || []).filter(w => w.date >= since), days: Object.fromEntries(Object.entries(parsed.days || {}).filter(([d]) => d >= since)) };
}
export const activitiesOn = (state, date) => rec(state).filter(a => a.date === date);
export function activityLine(a) {
  const bits = [KIND_LABEL[a.kind] || 'Activity'];
  if (a.mins) bits.push(`${Math.round(a.mins)} min`);
  if (a.mi) bits.push(`${a.mi} mi`);
  if (a.avgHr) bits.push(`avg ${a.avgHr} bpm`);
  if (a.kcal) bits.push(`${a.kcal} kcal`);
  return bits.join(' · ');
}
