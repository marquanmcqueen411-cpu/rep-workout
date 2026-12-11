// Open Food Facts (no key) + USDA FDC (free DEMO_KEY). Failures are soft.
import { searchBuiltin, scaleFood } from './foods.js';

export const USDA_DEMO_KEY = 'DEMO_KEY';
const OFF_SEARCH = 'https://world.openfoodfacts.org/cgi/search.pl';
const OFF_PRODUCT = 'https://world.openfoodfacts.org/api/v0/product/';
const OFF_PRODUCT_V2 = 'https://world.openfoodfacts.org/api/v2/product/';
const OFF_SEARCH_V2 = 'https://search.openfoodfacts.org/search';
const USDA_SEARCH = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const USDA_FOOD = 'https://api.nal.usda.gov/fdc/v1/food/';

const timeout = (ms, ctrl) => setTimeout(() => ctrl.abort(), ms);

function num(...vals) {
  for (const v of vals) { const n = parseFloat(v); if (Number.isFinite(n)) return n; }
  return null;
}

function parseServingGrams(s) {
  if (!s) return null;
  const t = String(s).replace(',', '.');
  // "(325 ml)" / "(334 g)" inside the label beats the household measure in front of it
  const inner = t.match(/\((\d+(?:\.\d+)?)\s*(kg|g|ml|cl|l)\)/i);
  const m = inner || t.match(/(\d+(?:\.\d+)?)\s*(kg|g|fl\.?\s*oz|oz|ml|cl|l)\b/i);
  if (!m) { const n = parseFloat(t); return Number.isFinite(n) && n > 0 && n <= 2000 ? n : null; }
  const n = parseFloat(m[1]); const u = m[2].toLowerCase().replace(/[\s.]/g, '');
  if (u === 'kg' || u === 'l') return n * 1000;
  if (u === 'cl') return n * 10;
  if (u === 'floz') return Math.round(n * 29.5735 * 10) / 10;
  if (u === 'oz') return Math.round(n * 28.35 * 10) / 10;
  return n;
}
const LIQUID_RE = /\d\s*(ml|cl|l|fl\.?\s*oz)\b|\bliters?\b|\blitres?\b/i;
/** 'ml' when the label talks in ml / fl oz, else 'g'. */
export function unitOf(f) {
  if (f && (f.unit === 'ml' || f.unit === 'g')) return f.unit;
  return LIQUID_RE.test(String(f?.servingLabel || '')) ? 'ml' : 'g';
}
const r1 = n => Math.round((+n || 0) * 10) / 10;

/** Open Food Facts nutriments for one basis ('_100g' or '_serving'). Energy without "-kcal" is kJ in OFF. */
function offBasis(n, b) {
  const kj = num(n['energy-kj' + b], n['energy' + b]);
  return {
    kcal: num(n['energy-kcal' + b], kj != null ? kj / 4.184 : null),
    protein: num(n['proteins' + b], n['protein' + b]),
    carbs: num(n['carbohydrates' + b], n['carbohydrates-total' + b]),
    fat: num(n['fat' + b]),
    fiber: num(n['fiber' + b]),
    polyols: num(n['polyols' + b], n['erythritol' + b]),
  };
}
const has = v => v.kcal != null && (v.protein != null || v.carbs != null || v.fat != null);

/**
 * Open Food Facts product → one labelled serving (or one can/bottle/package).
 * Order: the label's own per-serving numbers → per-100 scaled to the serving size → per-100 scaled to the
 * whole container for single drinks/snacks → 100 g only when nothing else is known.
 */
export function normalizeOff(p0) {
  const p = Array.isArray(p0.brands) ? { ...p0, brands: p0.brands.filter(b => !/^xx:/.test(b)).map(b => b.replace(/-/g, ' ')).join(', ') } : p0;
  const n = p.nutriments || {};
  const per100 = offBasis(n, '_100g'), serv = offBasis(n, '_serving');
  if (per100.kcal == null && per100.protein == null && !has(serv)) return null;
  const qtyText = [p.serving_size, p.quantity].filter(Boolean).join(' ');
  const liquid = String(p.serving_quantity_unit || p.product_quantity_unit || '').toLowerCase() === 'ml' || LIQUID_RE.test(qtyText);
  const unit = liquid ? 'ml' : 'g';
  const sQty = num(p.serving_quantity) || parseServingGrams(p.serving_size);
  const pq = num(p.product_quantity) || parseServingGrams(p.quantity);
  let size, label, vals, basis;
  if (has(serv)) {
    vals = { ...serv };
    size = sQty || (per100.kcal ? r1(serv.kcal / per100.kcal * 100) : null) || 100;
    for (const k of ['protein', 'carbs', 'fat', 'fiber', 'polyols']) if (vals[k] == null && per100[k] != null) vals[k] = per100[k] * size / 100;
    label = p.serving_size || `${size} ${unit}`; basis = 'serving';
  } else {
    if (sQty) { size = sQty; label = p.serving_size; basis = 'serving size'; }
    else if (pq && ((liquid && pq <= 1000) || (!liquid && pq <= 120))) { size = pq; label = `1 ${liquid ? 'can/bottle' : 'package'} (${pq} ${unit})`; basis = 'container'; }
    else { size = 100; label = `100 ${unit}`; basis = '100'; }
    vals = {}; for (const k of Object.keys(per100)) vals[k] = per100[k] != null ? per100[k] * size / 100 : null;
  }
  size = r1(size);
  return {
    id: 'off-' + (p.code || p._id || p.id || Math.random().toString(36).slice(2, 8)),
    name: [p.product_name, p.brands].filter(Boolean).join(' · ') || 'Untitled food',
    brand: p.brands || '', source: 'off', barcode: String(p.code || ''),
    servingLabel: label, servingGrams: size, unit, qty: 1, grams: size, basis,
    ...(p.last_modified_t ? { updated: +p.last_modified_t * 1000 } : {}),
    kcal: Math.round(vals.kcal || 0), protein: r1(vals.protein), carbs: r1(vals.carbs), fat: r1(vals.fat),
    ...(vals.fiber != null ? { fiber: r1(vals.fiber) } : {}), ...(vals.polyols != null ? { polyols: r1(vals.polyols) } : {}),
  };
}

/**
 * Plain-words problems with a food's numbers (per serving). [] = looks right.
 * - calories don't match protein×4 + carbs×4 + fat×9 (fiber/sugar alcohols allowed for) by >40 kcal or >25 %
 * - more protein calories than total calories
 * - a drink with more than 13 g protein per 100 ml (real shakes top out ~10 g) — the classic "per-can numbers typed into the per-100 boxes" mistake
 * - impossible energy density
 */
export function checkFood(f) {
  const out = [];
  if (!f) return out;
  const k = +f.kcal || 0, p = +f.protein || 0, c = +f.carbs || 0, fat = +f.fat || 0, fib = +f.fiber || 0, pol = +f.polyols || 0;
  const size = +f.servingGrams || 0; const unit = unitOf(f);
  const high = 4 * p + 4 * c + 9 * fat;
  const low = 4 * p + 4 * Math.max(0, c - fib - pol) + 9 * fat;
  const gap = k > high ? k - high : k < low ? low - k : 0;
  if (!(f.missing && f.missing.length) && (gap > 40 || (gap > 10 && gap > 0.25 * Math.max(k, low)))) out.push({ code: 'macros', text: `${Math.round(k)} kcal doesn’t add up with ${r1(p)} g protein, ${r1(c)} g carbs, ${r1(fat)} g fat (that’s about ${Math.round(high)} kcal).` });
  if (p * 4 > k * 1.15 + 8) out.push({ code: 'protein', text: `${r1(p)} g protein alone is ${Math.round(p * 4)} kcal — more than the ${Math.round(k)} kcal listed.` });
  if (size > 0) {
    const p100 = p / size * 100, k100 = k / size * 100;
    if (unit === 'ml' && p100 > 13) out.push({ code: 'drink', text: `${r1(p)} g protein in ${size} ml is too much for a drink (${r1(p100)} g per 100 ml). The per-serving numbers were probably typed in as per-100 ml.` });
    if (k100 > 900 || (unit === 'ml' && k100 > 150)) out.push({ code: 'density', text: `${Math.round(k)} kcal in ${size} ${unit} isn’t possible for this kind of food.` });
  }
  if (p > 100 || k > 2500) out.push({ code: 'big', text: 'That’s far more than one serving usually has.' });
  return out;
}

/** Do two sources agree on the same product? Compared on the first one's serving (labels round per serving). */
export function sameNumbers(a, b) {
  if (!a || !b || !a.servingGrams || !b.servingGrams) return null;
  const k = a.servingGrams / b.servingGrams;
  const near = (x, y, abs, rel) => Math.abs(x - y) <= Math.max(abs, rel * Math.max(Math.abs(x), Math.abs(y)));
  const skip = new Set([...(a.missing || []), ...(b.missing || [])]); // a record without carbs isn't "0 g carbs"
  const ok = (key, abs, rel) => skip.has(key) || near(+a[key] || 0, (+b[key] || 0) * k, abs, rel);
  return ok('kcal', 10, 0.08) && ok('protein', 1.5, 0.1) && ok('carbs', 2, 0.1) && ok('fat', 1.5, 0.15);
}

/**
 * A tiny list of products he uses whose public data is wrong, checked against the printed label.
 * Spylt Cookies & Cream: OFF record 850045887124 has the per-can numbers typed into the per-100 g boxes (so a can
 * read as 293 kcal / 65 g protein). Label (and Spylt's other Cookies & Cream records 850045887292 / 850045887032):
 * 90 kcal, 20 g protein, 1 g carbs, 0 g fat per 11 fl oz can.
 * Clearly Canadian Orchard Peach 066479001153: 90 kcal, 0 g protein, 24 g carbs, 0 g fat per 355 ml can.
 */
export const VERIFIED_FOODS = [
  { barcodes: ['850045887124', '850045887292', '850045887032'], name: 'Spylt Protein Milk · Cookies & Cream', servingLabel: '1 can (11 fl oz / 325 ml)', servingGrams: 325, unit: 'ml', kcal: 90, protein: 20, carbs: 1, fat: 0 },
  { barcodes: ['066479001153'], name: 'Clearly Canadian · Orchard Peach', servingLabel: '1 can (355 ml)', servingGrams: 355, unit: 'ml', kcal: 90, protein: 0, carbs: 24, fat: 0 },
];
export function verifiedFood(code) {
  const want = new Set(barcodeVariants(code).map(v => v.replace(/^0+/, '')));
  const v = VERIFIED_FOODS.find(x => x.barcodes.some(b => want.has(b.replace(/^0+/, ''))));
  if (!v) return null;
  const { barcodes, ...f } = v;
  return { ...f, id: 'ver-' + barcodes[0], source: 'verified', barcode: String(code), qty: 1, grams: f.servingGrams, issues: [], sourceNote: 'Checked against the label' };
}

function usdaNutrient(food, names) {
  const list = food.foodNutrients || [];
  for (const n of list) {
    const nm = (n.nutrientName || n.nutrient?.name || '').toLowerCase();
    const id = n.nutrientId || n.nutrientNumber || n.nutrient?.id;
    if (names.includes(nm) || names.includes(String(id))) return num(n.value, n.amount);
  }
  return null;
}

export function normalizeUsda(f) {
  // Foundation/SR values are typically per 100 g
  const kcal = usdaNutrient(f, ['energy', 'energy (atwater general factors)', '1008', '208']);
  const protein = usdaNutrient(f, ['protein', '1003', '203']);
  const fat = usdaNutrient(f, ['total lipid (fat)', 'fat', '1004', '204']);
  const carbs = usdaNutrient(f, ['carbohydrate, by difference', 'carbohydrate', '1005', '205']);
  if (kcal == null && protein == null) return null;
  const servingG = 100;
  const missing = Object.entries({ kcal, protein, fat, carbs }).filter(([, v]) => v == null).map(([k]) => k);
  return {
    id: 'usda-' + f.fdcId,
    name: f.description || 'USDA food',
    brand: f.brandOwner || f.brandName || '',
    source: 'usda',
    barcode: '',
    servingLabel: '100 g',
    servingGrams: servingG,
    kcal: kcal ?? 0,
    protein: protein ?? 0,
    fat: fat ?? 0,
    carbs: carbs ?? 0,
    ...(missing.length ? { missing } : {}),
  };
}

async function getJson(url, { ms = 15000, headers = {} } = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = ctrl ? timeout(ms, ctrl) : null;
  try {
    const res = await fetch(url, { signal: ctrl?.signal, headers: { Accept: 'application/json', ...headers } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { if (t) clearTimeout(t); }
}

export async function searchOpenFoodFacts(q) {
  // search.openfoodfacts.org first (the old cgi/search.pl often answers 503), then the old endpoint
  let products = [];
  try {
    const data = await getJson(`${OFF_SEARCH_V2}?q=${encodeURIComponent(q)}&page_size=12&fields=${OFF_FIELDS}`);
    products = data.hits || [];
  } catch { /* fall back */ }
  if (!products.length) {
    const data = await getJson(`${OFF_SEARCH}?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=12`);
    products = data.products || data.hits || [];
  }
  return products.map(normalizeOff).filter(Boolean);
}

const mline = f => `${f.kcal} kcal, ${f.protein} g protein, ${f.carbs} g carbs, ${f.fat} g fat`;
const fail = (msg, code) => Object.assign(new Error(msg), { code });
/** GS1 check digit for the given digits (without the check digit). */
export function gs1Check(body) {
  const d = String(body).split('').map(Number).reverse();
  const sum = d.reduce((a, n, i) => a + n * (i % 2 === 0 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}
/** UPC-E (8 digits, number system 0/1) → UPC-A (12 digits). */
export function upcEtoA(e) {
  const c = String(e); if (!/^[01]\d{7}$/.test(c)) return null;
  const ns = c[0], d = c.slice(1, 7), chk = c[7];
  const [a, b, x, y, z, last] = d.split('');
  let body;
  if (last <= '2') body = `${a}${b}${last}0000${x}${y}${z}`;
  else if (last === '3') body = `${a}${b}${x}00000${y}${z}`;
  else if (last === '4') body = `${a}${b}${x}${y}00000${z}`;
  else body = `${a}${b}${x}${y}${z}0000${last}`;
  return ns + body + chk;
}
/** Every form the same product might be stored under (UPC-A ↔ EAN-13 with a leading 0, UPC-E, a missing check digit, GTIN-14). */
export function barcodeVariants(code) {
  const c = String(code || '').replace(/\D/g, '');
  const out = [];
  const add = v => { if (v && !out.includes(v)) out.push(v); };
  if (c.length === 11) { const a = c + gs1Check(c); add(a); add('0' + a); } // typed without the small last digit: real code first
  add(c);
  if (c.length === 12) add('0' + c);
  if (c.length === 13 && c[0] === '0') add(c.slice(1));
  if (c.length === 14 && c[0] === '0') { add(c.slice(1)); if (c[1] === '0') add(c.slice(2)); }
  if (c.length === 8) { const a = upcEtoA(c); if (a) { add(a); add('0' + a); } }
  return out;
}
/** A food he already logged/saved with this barcode — works offline. */
export function findLocalBarcode(code, ...lists) {
  const want = new Set(barcodeVariants(code));
  for (const list of lists) for (const f of list || []) if (f && f.barcode && barcodeVariants(f.barcode).some(v => want.has(v))) return f;
  return null;
}
const OFF_FIELDS = 'code,product_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,serving_quantity,serving_quantity_unit,nutrition_data_per,last_modified_t,nutriments';

/** USDA branded food → one labelled serving. Uses labelNutrients (the printed label) when present, else per-100 × serving. */
export function normalizeUsdaBranded(f) {
  const base = normalizeUsda(f);
  const L = f.labelNutrients || null;
  const lv = k => (L && L[k] && Number.isFinite(+L[k].value) ? +L[k].value : null);
  if (!base && lv('calories') == null) return null;
  const unit0 = String(f.servingSizeUnit || '').toLowerCase();
  const unit = unit0 === 'ml' || unit0 === 'mlt' ? 'ml' : 'g';
  const sg = num(f.servingSize);
  const grams = sg && ['g', 'grm', 'ml', 'mlt'].includes(unit0) ? Math.round(sg * 10) / 10 : null;
  const name = (f.description || 'USDA food') + (f.brandName || f.brandOwner ? ' · ' + (f.brandName || f.brandOwner) : '');
  const updated = Math.max(Date.parse(f.modifiedDate || '') || 0, Date.parse(f.publishedDate || '') || 0) || undefined;
  const food = { ...(base || {}), id: 'usda-' + f.fdcId, name, brand: f.brandName || f.brandOwner || '', source: 'usda', barcode: String(f.gtinUpc || ''), unit, fdcId: f.fdcId, ...(updated ? { updated } : {}) };
  if (!grams) return { ...food, servingLabel: '100 ' + unit };
  const k = grams / 100;
  const fiber = usdaNutrient(f, ['fiber, total dietary', '1079', '291']);
  const pick = (labelKey, v100, round) => { const l = lv(labelKey); return l != null ? round(l) : round((v100 || 0) * k); };
  const LK = { kcal: 'calories', protein: 'protein', fat: 'fat', carbs: 'carbohydrates' };
  const missing = (base ? (base.missing || []) : Object.keys(LK)).filter(k => lv(LK[k]) == null);
  return { ...food, servingLabel: f.householdServingFullText ? `${f.householdServingFullText} (${grams} ${unit})` : `${grams} ${unit}`,
    servingGrams: grams, grams, qty: 1, label: !!(L && Object.keys(L).length),
    missing: missing.length ? missing : undefined,
    kcal: pick('calories', base?.kcal, Math.round), protein: pick('protein', base?.protein, r1), fat: pick('fat', base?.fat, r1), carbs: pick('carbohydrates', base?.carbs, r1),
    ...(lv('fiber') != null || fiber != null ? { fiber: pick('fiber', fiber, r1) } : {}) };
}

/**
 * Barcode → food, cross-checked. Built-in label fixes first; then Open Food Facts (v2, v0 on network trouble)
 * and USDA FoodData Central branded foods (by UPC, the label numbers) side by side.
 * - both found and they agree → OFF, marked "matches USDA"
 * - they disagree → USDA's label numbers (unless they fail the sanity check), the other kept as food.alt, and a warning
 * - every result carries food.issues (checkFood + disagreement) and food.sourceNote
 * Throws { code: 'empty' | 'network' | 'notfound' | 'nonutrition' } with a plain-words message. opts.fetchJson is for tests.
 */
export async function lookupBarcode(code, { fetchJson = getJson, usdaKey = USDA_DEMO_KEY, onStep = () => {}, crossCheck = true } = {}) {
  const barcode = String(code || '').replace(/\D/g, '');
  if (!barcode) throw fail('Type the numbers under the barcode.', 'empty');
  const ver = verifiedFood(barcode);
  if (ver) return ver;
  const variants = barcodeVariants(barcode);
  let answered = false, netFail = false, noNutrition = false, usdaTried = false, usdaReached = false;
  const tryOff = async (base, label) => {
    onStep(label);
    for (const v of variants) {
      let data;
      try { data = await fetchJson(`${base}${v}.json?fields=${OFF_FIELDS}`); answered = true; }
      catch { netFail = true; return null; }
      if (data && data.status === 1 && data.product) {
        const food = normalizeOff(data.product);
        if (food) return food;
        noNutrition = true;
      }
    }
    return null;
  };
  const tryUsda = async () => {
    usdaTried = true; onStep('USDA');
    const want = new Set(variants.map(v => v.replace(/^0+/, '')));
    // USDA only matches the exact stored form (12, 13 or 14 digits), so ask for all of them in one search
    const forms = [...new Set(variants.filter(x => x.length >= 12).flatMap(x => [x, x.padStart(13, '0'), x.padStart(14, '0')]))];
    for (const v of forms.length ? [forms.join(' ')] : []) {
      let data;
      const url = `${USDA_SEARCH}?api_key=${encodeURIComponent(usdaKey)}&query=${encodeURIComponent(v)}&dataType=Branded&pageSize=10`;
      try { data = await fetchJson(url, { ms: 9000 }); }
      catch (e) { // the free key allows a few calls per minute: wait once, then give up quietly
        if (!/429/.test(String(e && e.message))) return null;
        await new Promise(r => setTimeout(r, 2500));
        try { data = await fetchJson(url, { ms: 9000 }); } catch { return null; }
      }
      answered = true; usdaReached = true;
      const hits = (data && data.foods || []).filter(f => want.has(String(f.gtinUpc || '').replace(/^0+/, '')))
        .sort((a, b) => String(b.publishedDate || '').localeCompare(String(a.publishedDate || '')));
      if (!hits.length) continue;
      let hit = hits[0];
      try { // the printed label numbers live on the food's own page
        const full = await fetchJson(`${USDA_FOOD}${hit.fdcId}?api_key=${encodeURIComponent(usdaKey)}`, { ms: 7000 });
        if (full && full.labelNutrients) hit = { ...hit, labelNutrients: full.labelNutrients, servingSize: full.servingSize ?? hit.servingSize, servingSizeUnit: full.servingSizeUnit ?? hit.servingSizeUnit, householdServingFullText: full.householdServingFullText ?? hit.householdServingFullText };
      } catch { /* search numbers are fine */ }
      const food = normalizeUsdaBranded(hit);
      if (food) return food;
      noNutrition = true;
    }
    return null;
  };
  let off = await tryOff(OFF_PRODUCT_V2, 'Open Food Facts');
  if (!off && netFail) { netFail = false; off = await tryOff(OFF_PRODUCT, 'Open Food Facts (backup)'); }
  const usda = (crossCheck || !off) ? await tryUsda() : null;
  let food = null;
  if (off && usda) {
    const offIssues = checkFood(off), usdaIssues = checkFood(usda);
    if (sameNumbers(off, usda) && !offIssues.length) food = { ...off, sourceNote: 'Open Food Facts · matches USDA label ✓', checked: true };
    else {
      // Both passed the checks but disagree: the more recently updated record wins (labels change — e.g. USDA's 2023
      // Fairlife chocolate record is an old formula; the 2025 label matches Open Food Facts). Unknown dates → USDA.
      const offNewer = off.updated && usda.updated && off.updated - usda.updated > 180 * 864e5;
      const useUsda = offIssues.length && !usdaIssues.length ? true : usdaIssues.length && !offIssues.length ? false : !offNewer;
      const pick = useUsda ? usda : off, alt = useUsda ? off : usda;
      const altIssues = useUsda ? offIssues : usdaIssues;
      food = { ...pick, sourceNote: useUsda ? 'USDA FoodData Central (label) · Open Food Facts disagreed' : 'Open Food Facts (newer) · USDA disagreed', alt: { ...alt, issues: altIssues, sourceNote: useUsda ? 'Open Food Facts' : 'USDA FoodData Central (label)' },
        disagree: `The two databases disagree. Open Food Facts: ${mline(off)} per ${off.servingLabel}. USDA: ${mline(usda)} per ${usda.servingLabel}.` };
    }
  } else if (off) food = { ...off, sourceNote: 'Open Food Facts' + (usdaReached ? ' · not on USDA' : usdaTried ? ' · USDA check unavailable' : '') };
  else if (usda) food = { ...usda, sourceNote: 'USDA FoodData Central' + (usda.label ? ' (label)' : '') };
  if (food) {
    food.barcode = barcode;
    food.issues = checkFood(food);
    if (food.disagree && !sameNumbers(food, food.alt)) food.issues.unshift({ code: 'disagree', text: food.disagree });
    return food;
  }
  if (!answered) throw fail('Couldn’t reach the food database. Check your signal and tap Look up again.', 'network');
  if (noNutrition) throw fail('That product has no nutrition facts in the databases.', 'nonutrition');
  throw fail('No product found for that barcode.', 'notfound');
}

export async function searchUsda(q, key = USDA_DEMO_KEY) {
  const url = `${USDA_SEARCH}?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(q)}&pageSize=8&dataType=Foundation,SR Legacy,Survey%20(FNDDS)`;
  const data = await getJson(url);
  return (data.foods || []).map(normalizeUsda).filter(Boolean);
}

/**
 * Search built-in first, then OFF, then USDA. Offline → builtin only + needsSignal.
 * USDA DEMO_KEY failures (rate limit / blocked) are ignored.
 */
export async function searchFoods(q, { online = typeof navigator === 'undefined' ? true : navigator.onLine } = {}) {
  const query = String(q || '').trim();
  const builtin = searchBuiltin(query);
  if (!query) return { ok: true, results: builtin, builtin, remote: [], needsSignal: false };
  if (online === false) return { ok: true, results: builtin, builtin, remote: [], needsSignal: true };
  const remote = [];
  try { remote.push(...await searchOpenFoodFacts(query)); } catch { /* soft */ }
  try { remote.push(...await searchUsda(query)); } catch { /* DEMO_KEY may 429/403 */ }
  const seen = new Set(builtin.map(f => f.name.toLowerCase()));
  const merged = [...builtin];
  for (const f of remote) {
    const k = f.name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(f);
  }
  return { ok: true, results: merged, builtin, remote, needsSignal: false };
}
