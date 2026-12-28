// Built-in cut foods + diary math. Works fully offline.

export const MEALS = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['dinner', 'Dinner'],
  ['snacks', 'Snacks'],
];

/** Per-serving macros for common cut foods (cooked / as typically logged). */
export const BUILTIN_FOODS = [
  { id: 'chicken-breast', name: 'Chicken breast', servingLabel: '6 oz cooked', servingGrams: 170, kcal: 190, protein: 50, fat: 4, carbs: 0 },
  { id: 'eggs', name: 'Eggs (3 large)', servingLabel: '3 large', servingGrams: 150, kcal: 210, protein: 18, fat: 15, carbs: 1 },
  { id: 'egg-whites', name: 'Egg whites', servingLabel: '1 cup', servingGrams: 243, kcal: 125, protein: 26, fat: 0, carbs: 2 },
  { id: 'greek-yogurt', name: 'Greek yogurt, nonfat', servingLabel: '1 cup', servingGrams: 170, kcal: 100, protein: 18, fat: 0, carbs: 6 },
  { id: 'cottage-cheese', name: 'Cottage cheese, 1%', servingLabel: '1 cup', servingGrams: 226, kcal: 160, protein: 28, fat: 2, carbs: 6 },
  { id: 'lean-beef', name: 'Lean ground beef (93/7)', servingLabel: '4 oz cooked', servingGrams: 113, kcal: 170, protein: 24, fat: 8, carbs: 0 },
  { id: 'lean-turkey', name: 'Lean ground turkey (99%)', servingLabel: '4 oz cooked', servingGrams: 113, kcal: 150, protein: 28, fat: 3, carbs: 0 },
  { id: 'salmon', name: 'Salmon', servingLabel: '6 oz cooked', servingGrams: 170, kcal: 280, protein: 39, fat: 14, carbs: 0 },
  { id: 'tuna', name: 'Tuna, canned in water', servingLabel: '1 can', servingGrams: 142, kcal: 150, protein: 32, fat: 1, carbs: 0 },
  { id: 'white-fish', name: 'White fish (tilapia)', servingLabel: '6 oz cooked', servingGrams: 170, kcal: 160, protein: 35, fat: 2, carbs: 0 },
  { id: 'protein-shake', name: 'Protein shake', servingLabel: '1 shake', servingGrams: 80, kcal: 220, protein: 50, fat: 2, carbs: 3 },
  { id: 'oats', name: 'Oats, dry', servingLabel: '½ cup', servingGrams: 40, kcal: 150, protein: 5, fat: 3, carbs: 27 },
  { id: 'rice', name: 'White rice, cooked', servingLabel: '1 cup', servingGrams: 158, kcal: 205, protein: 4, fat: 0, carbs: 45 },
  { id: 'potato', name: 'Potato, baked', servingLabel: '1 medium', servingGrams: 173, kcal: 160, protein: 4, fat: 0, carbs: 37 },
  { id: 'broccoli', name: 'Broccoli, cooked', servingLabel: '1 cup', servingGrams: 156, kcal: 55, protein: 4, fat: 0, carbs: 11 },
  { id: 'banana', name: 'Banana', servingLabel: '1 medium', servingGrams: 118, kcal: 105, protein: 1, fat: 0, carbs: 27 },
  { id: 'apple', name: 'Apple', servingLabel: '1 medium', servingGrams: 182, kcal: 95, protein: 0, fat: 0, carbs: 25 },
  { id: 'bread', name: 'Whole-wheat bread', servingLabel: '1 slice', servingGrams: 32, kcal: 80, protein: 4, fat: 1, carbs: 14 },
  { id: 'milk', name: 'Skim milk', servingLabel: '1 cup', servingGrams: 245, kcal: 80, protein: 8, fat: 0, carbs: 12 },
  { id: 'pb', name: 'Peanut butter', servingLabel: '1 tbsp', servingGrams: 16, kcal: 90, protein: 4, fat: 8, carbs: 3 },
];

export const BUILTIN_BY_ID = Object.fromEntries(BUILTIN_FOODS.map(f => [f.id, f]));

const r1 = n => Math.round((+n || 0) * 10) / 10;
const r0 = n => Math.round(+n || 0);

export function scaleFood(food, { qty = null, grams = null } = {}) {
  const baseG = +food.servingGrams || 100;
  const g = grams != null && grams !== '' ? +grams : (qty != null ? +qty * baseG : baseG);
  const factor = baseG ? g / baseG : 0;
  const q = qty != null && qty !== '' ? +qty : (baseG ? g / baseG : 1);
  return {
    name: food.name,
    foodId: food.id || food.foodId || '',
    source: food.source || 'builtin',
    barcode: food.barcode || '',
    servingLabel: food.servingLabel || (baseG + ' g'),
    servingGrams: baseG,
    grams: r1(g),
    qty: r1(q),
    kcal: r0(food.kcal * factor),
    protein: r1(food.protein * factor),
    fat: r1(food.fat * factor),
    carbs: r1(food.carbs * factor),
    ...(food.unit ? { unit: food.unit } : {}),
  };
}

export function searchBuiltin(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return BUILTIN_FOODS.slice();
  return BUILTIN_FOODS.filter(f => f.name.toLowerCase().includes(s) || (f.servingLabel || '').toLowerCase().includes(s));
}

export function mealTotals(log, meal) {
  return totals((log || []).filter(e => e.meal === meal));
}

export function totals(log) {
  const out = { kcal: 0, protein: 0, fat: 0, carbs: 0, n: 0 };
  for (const e of log || []) {
    out.kcal += +e.kcal || 0;
    out.protein += +e.protein || 0;
    out.fat += +e.fat || 0;
    out.carbs += +e.carbs || 0;
    out.n++;
  }
  out.kcal = r0(out.kcal);
  out.protein = r1(out.protein);
  out.fat = r1(out.fat);
  out.carbs = r1(out.carbs);
  return out;
}

export function remaining(tot, targets) {
  return {
    kcal: r0((targets.kcal || 0) - (tot.kcal || 0)),
    protein: r1((targets.protein || 0) - (tot.protein || 0)),
    fat: r1((targets.fat || 0) - (tot.fat || 0)),
    carbs: r1((targets.carbs || 0) - (tot.carbs || 0)),
  };
}

/**
 * One source of truth: foodLog macros + standalone proteinLog entries
 * that are not already represented by a food entry with the same id.
 * Protein-shake supplement check-off should create ONE food entry (same id).
 */
export function syncedTotals(day) {
  const log = day?.foodLog || [];
  const foodIds = new Set(log.map(e => e.id));
  const extra = (day?.proteinLog || []).filter(e => e && e.id && !foodIds.has(e.id));
  const tot = totals(log);
  for (const e of extra) {
    const g = +e.g || 0;
    tot.protein = r1(tot.protein + g);
    tot.kcal += r0(g * 4); // protein-only leftover from older logs
    tot.n++;
  }
  return tot;
}

/** Apply synced totals onto the day record (protein + kcal + fat + carbs). */
export function applySyncedTotals(day) {
  const tot = syncedTotals(day);
  day.protein = tot.protein;
  day.kcal = tot.kcal;
  day.fat = tot.fat;
  day.carbs = tot.carbs;
  return tot;
}

export function proteinEntriesFromFood(day) {
  // Keep proteinLog as a parallel view of food protein + any extras (same ids, no doubles).
  const fromFood = (day.foodLog || []).filter(e => +e.protein > 0).map(e => ({
    id: e.id, ts: e.ts, g: r1(e.protein), label: e.name || 'Food', fromFood: true,
  }));
  const ids = new Set(fromFood.map(e => e.id));
  const extra = (day.proteinLog || []).filter(e => e && !ids.has(e.id) && !e.fromFood);
  return [...fromFood, ...extra];
}

export function rememberRecent(list, food, { max = 16 } = {}) {
  const key = foodKey(food);
  const next = (list || []).filter(f => foodKey(f) !== key);
  const qty = +food.qty || ((food.grams && food.servingGrams) ? food.grams / food.servingGrams : 1) || 1;
  const item = {
    id: food.foodId || food.id || key,
    foodId: food.foodId || food.id || '',
    name: food.name,
    source: food.source || 'builtin',
    barcode: food.barcode || '',
    servingLabel: food.servingLabel,
    servingGrams: food.servingGrams || 100,
    ...(food.unit ? { unit: food.unit } : {}),
    kcal: r0((+food.kcal || 0) / qty),
    protein: r1((+food.protein || 0) / qty),
    fat: r1((+food.fat || 0) / qty),
    carbs: r1((+food.carbs || 0) / qty),
  };
  next.unshift(item);
  return next.slice(0, max);
}

export function foodKey(f) {
  return String(f.foodId || f.id || f.barcode || f.name || '').toLowerCase();
}

export function isFavorite(favs, food) {
  const k = foodKey(food);
  return (favs || []).some(f => foodKey(f) === k);
}

export function toggleFavorite(favs, food) {
  const k = foodKey(food);
  const list = favs || [];
  if (list.some(f => foodKey(f) === k)) return list.filter(f => foodKey(f) !== k);
  const per = scaleFood(food, { grams: food.servingGrams || 100 });
  return [{ ...per, id: food.foodId || food.id || k, foodId: food.foodId || food.id || '', source: food.source || 'builtin', barcode: food.barcode || '' }, ...list].slice(0, 40);
}

// Meal that fits the clock: breakfast before 10:30, lunch before 3 PM, dinner before 9 PM, else snacks.
export function mealForTime(dt = new Date()) {
  const m = dt.getHours() * 60 + dt.getMinutes();
  return m < 10 * 60 + 30 ? 'breakfast' : m < 15 * 60 ? 'lunch' : m < 21 * 60 ? 'dinner' : 'snacks';
}

// ---------------------------------------------------------------- v2.2.3 Nov 29 drink fix
// The bad Open Food Facts scan on 2026-11-29: Spylt logged at ~3× its real protein (65 g a "serving"),
// and Clearly Canadian logged as 100 g / 28 kcal instead of one 355 ml can.
export const FIX_DATE_20261129 = '2026-11-29';
export const FIX_IDS_20261129 = { spylt: 'fix20261129-spylt', cc: 'fix20261129-clearly' };
const isSpylt = e => /spylt/i.test(String(e?.name || ''));
const isCC = e => /orchard peach|clearly canadian/i.test(String(e?.name || ''));
export function isBadSpylt(e) {
  if (!e || !isSpylt(e) || e.id === FIX_IDS_20261129.spylt) return false;
  const p = +e.protein || 0, g = +e.grams || 0, q = +e.qty || 1;
  return p > 0 && (g > 0 ? p / g > 0.13 : p / q > 30); // real Spylt: 20 g per 325 ml (0.06 g/ml)
}
export function isBadCC(e) {
  if (!e || !isCC(e) || e.id === FIX_IDS_20261129.cc) return false;
  return Math.round(+e.kcal || 0) === 28 && Math.round(+e.grams || 0) === 100;
}
export const isBadDrink20261129 = e => isBadSpylt(e) || isBadCC(e);
export function fixedDrinks20261129(meal = 'dinner', ts = null) {
  return {
    spylt: { id: FIX_IDS_20261129.spylt, ts, meal, name: 'Spylt Protein Milk · Cookies & Cream', foodId: 'ver-850045887124', source: 'verified', barcode: '850045887124', servingLabel: '1 can (11 fl oz / 325 ml)', servingGrams: 325, grams: 650, unit: 'ml', qty: 2, kcal: 180, protein: 40, fat: 0, carbs: 2 },
    cc: { id: FIX_IDS_20261129.cc, ts, meal, name: 'Clearly Canadian · Orchard Peach', foodId: 'ver-066479001153', source: 'verified', barcode: '066479001153', servingLabel: '1 can (355 ml)', servingGrams: 355, grams: 355, unit: 'ml', qty: 1, kcal: 90, protein: 0, fat: 0, carbs: 24 },
  };
}
/** A saved recent/favorite that carries the bad per-serving numbers. */
export function isBadSavedDrink(f) {
  if (!f) return false;
  const code = String(f.barcode || '');
  if (isSpylt(f) || /^0*85004588(7124|7292|7032)$/.test(code)) { const p = +f.protein || 0, g = +f.servingGrams || 0; return p > 30 || (g > 0 && p / g > 0.13); }
  if (isCC(f) || /^0*66479001153$/.test(code)) return Math.round(+f.kcal || 0) === 28 && Math.round(+f.servingGrams || 0) === 100;
  return false;
}


// ---- v2.19.0 Saved Meals helpers
/** Aggregate macro totals for a saved meal (supports both multi-item combos and quick-created meals). */
export function savedMealTotals(m) {
  if (!m || !Array.isArray(m.items)) return { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  return totals(m.items);
}

/** Build a persisted savedMeal object from either quick macros or an array of logged food items. */
export function buildSavedMeal({ id, name, protein = 0, kcal = 0, carbs = 0, fat = 0, items = null, meal = 'snacks' } = {}) {
  const cleanName = String(name || '').trim() || 'Saved meal';
  if (Array.isArray(items) && items.length) {
    const cleanItems = items.map(e => {
      const { id: _id, fromSupp: _fs, ts: _ts, ...rest } = e || {};
      return rest;
    });
    return { id, name: cleanName, items: cleanItems };
  }
  const p = Math.max(0, Math.round(+protein || 0));
  const c = Math.max(0, Math.round(+carbs || 0));
  const f = Math.max(0, Math.round(+fat || 0));
  const k = Math.max(0, Math.round(+kcal || (p * 4 + c * 4 + f * 9)));
  return {
    id,
    name: cleanName,
    items: [{
      name: cleanName,
      meal,
      source: 'manual',
      servingLabel: '1 meal',
      servingGrams: 100,
      qty: 1,
      grams: 100,
      kcal: k,
      protein: p,
      carbs: c,
      fat: f,
    }],
  };
}

/** Create fresh foodLog entries for logging a saved meal into a target meal slot. */
export function logSavedMealEntries(savedMeal, targetSlot, ts, uidFn) {
  if (!savedMeal || !Array.isArray(savedMeal.items)) return [];
  const slot = targetSlot || 'snacks';
  return savedMeal.items.map(item => ({
    ...item,
    id: uidFn(),
    meal: slot,
    ts,
  }));
}
