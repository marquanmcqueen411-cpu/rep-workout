// v2.12.0 sample profile (NOT Marquan's real data). Runs inside the page via page.evaluate(seedV2120, { today }).
// Lifting history before the restart + this week, a food log with meals, 8 nights of Garmin-style sleep (some with stages),
// manual sleep, steps, bodyweight trend. Clock is pinned by the caller.
export function seedV2120({ today = '2026-12-11', stages = true } = {}) {
  const s = window.__rep.state;
  const p = n => String(n).padStart(2, '0');
  const add = (k, n) => { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const W = { U1: 'Upper A', L1: 'Lower A', U2: 'Upper B', L2: 'Lower B' };
  const mk = (id, date, wid, exs) => ({ id, workoutId: wid, workoutName: W[wid], date, start: date + 'T18:00:00.000Z', end: date + 'T18:58:00.000Z', week: 1, deload: false, badDay: false, status: 'done',
    exercises: exs.map(([exId, w, reps]) => ({ exId, sets: reps.map(r => ({ weight: w, reps: r, done: true })) })) });
  s.sessions = [
    mk('sd1', '2026-11-16', 'U1', [['bench_press', 175, [8, 7, 7, 6]], ['chest_supported_row', 140, [10, 9, 9]], ['seated_db_shoulder_press', 50, [9, 8, 8]], ['lat_pulldown', 150, [12, 11, 10]], ['cable_triceps_pushdown', 50, [15, 14, 13]], ['db_curl', 30, [12, 11, 10]]]),
    mk('sd2', '2026-11-18', 'L1', [['box_squat', 185, [8, 7, 7]], ['romanian_deadlift', 155, [10, 9, 9]], ['leg_press', 270, [12, 11, 11]], ['seated_leg_curl', 100, [12, 11, 10]], ['calf_raise', 140, [15, 14, 13]]]),
    mk('sd3', '2026-11-30', 'U1', [['bench_press', 180, [8, 8, 7, 7]], ['chest_supported_row', 145, [10, 10, 9]], ['seated_db_shoulder_press', 50, [10, 9, 9]], ['lat_pulldown', 155, [12, 12, 11]], ['cable_triceps_pushdown', 55, [15, 14, 14]], ['db_curl', 30, [12, 12, 11]]]),
    mk('sd4', '2026-12-02', 'L1', [['box_squat', 195, [8, 8, 7]], ['romanian_deadlift', 165, [10, 10, 9]], ['leg_press', 290, [12, 12, 11]], ['seated_leg_curl', 105, [12, 11, 11]], ['calf_raise', 150, [15, 15, 14]]]),
    mk('sd5', '2026-12-04', 'U2', [['incline_db_press', 60, [10, 10, 9]], ['assisted_pullup', 70, [10, 9, 8]], ['cable_fly', 30, [15, 14, 13]]]),
    mk('sd6', '2026-12-09', 'L1', [['box_squat', 200, [8, 7, 7]], ['romanian_deadlift', 170, [10, 9, 9]], ['leg_press', 300, [12, 11, 11]], ['seated_leg_curl', 110, [12, 11, 10]], ['calf_raise', 150, [15, 14, 14]]]),
  ].filter(x => x.date <= today);
  // bodyweight trend
  s.bodyweight = [];
  const bw = [256.0, 255.4, 254.8, 254.9, 254.1, 253.6, 253.2, 252.9, 252.2, 251.8, 251.5, 250.9, 250.6, 250.1];
  bw.forEach((lb, i) => s.bodyweight.push({ date: add(today, -(bw.length - 1 - i) * 3), lb }));
  // food log today + macro totals the last 7 days
  const F = (meal, name, kcal, protein, fat, carbs, hh, label = '1 serving') => ({ id: 'f' + Math.random().toString(36).slice(2, 9), ts: `${today}T${hh}:00:00`, meal, name, qty: 1, grams: 0, servingGrams: 0, servingLabel: label, kcal, protein, fat, carbs, source: 'builtin' });
  s.daily ||= {};
  const blank = () => ({ protein: 0, kcal: 0, fat: 0, carbs: 0, waterOz: 0, sleep: null, steps: 0, dizzy: false, dizzyNote: '', cls: false, supps: {} });
  const d0 = s.daily[today] = { ...blank(), ...(s.daily[today] || {}), waterOz: 48, steps: 4210 };
  d0.foodLog = [
    F('breakfast', 'Egg whites (1 cup)', 126, 26, 0, 2, '07'), F('breakfast', 'Oatmeal, 1/2 cup dry', 150, 5, 3, 27, '07'),
    F('breakfast', 'Whey protein shake', 120, 25, 1.5, 3, '08', '1 scoop'),
    F('lunch', 'Grilled chicken breast, 8 oz', 374, 70, 8, 0, '12', '8 oz'), F('lunch', 'Jasmine rice, 1 cup', 205, 4, 0.4, 45, '12', '1 cup'),
    F('lunch', 'Broccoli, 1 cup', 31, 2.6, 0.3, 6, '12', '1 cup'),
  ];
  d0.proteinLog = [];
  s.recentFoods = d0.foodLog.slice(0, 5).map(e => ({ ...e, id: 'r' + e.id, foodId: 'r' + e.id }));
  const pv = [212, 168, 190, 225, 150, 205, 198], kv = [1790, 1620, 1850, 1760, 1540, 1810, 1700];
  pv.forEach((g, i) => { const k = add(today, -(i + 1)); const d = s.daily[k] = { ...blank(), ...(s.daily[k] || {}) };
    d.protein = g; d.kcal = kv[i]; d.fat = 50 + i; d.carbs = 120 + i * 3; d.steps = [7400, 9100, 6200, 8800, 5400, 10200, 7700][i]; d.waterOz = 90;
    d.proteinLog = [{ id: 'sp' + i, ts: `${k}T13:00:00`, g, label: 'Logged protein' }]; });
  // sleep: Garmin nights (score, hours, RHR, optional stages) + one manual-only night
  const nights = [[7.6, 84, 61, [92, 255, 98, 11]], [6.1, 62, 64, [55, 213, 80, 18]], [7.1, 78, 62, [80, 240, 92, 14]], [5.6, 48, 66, [40, 200, 70, 26]], [7.9, 88, 60, [101, 262, 111, 8]], [6.8, 73, 63, [70, 232, 106, 20]], [7.3, 81, 61, [88, 248, 102, 12]]];
  s.garminDays = nights.map(([h, sc, rhr, st], i) => { const o = { date: add(today, -i), sleepH: h, sleepScore: sc, rhr, steps: i ? 7000 + i * 300 : 4210 };
    if (stages && st) { o.deepS = st[0] * 60; o.lightS = st[1] * 60; o.remS = st[2] * 60; o.awakeS = st[3] * 60; } return o; });
  nights.forEach(([h], i) => { const k = add(today, -i); (s.daily[k] ||= blank()).sleep = h; });
  (s.daily[add(today, -8)] ||= blank()).sleep = 6.5; // manual only
  window.__rep.save();
}
