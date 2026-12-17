// Pure logic (no DOM) so it can be unit tested with Node.
export const NUTRIENTS = [
  ['kcal','Calories','kcal','energy'],
  ['carb','Carbohydrates','g','macro'],['protein','Protein','g','macro'],['fat','Total fat','g','macro'],['fiber','Dietary fiber','g','macro'],
  ['vit_a','Vitamin A','mcg','vitamin'],['b1','Vitamin B1','mg','vitamin'],['b2','Vitamin B2','mg','vitamin'],['b3','Vitamin B3','mg','vitamin'],
  ['b6','Vitamin B6','mg','vitamin'],['b9','Vitamin B9','mcg','vitamin'],['b12','Vitamin B12','mcg','vitamin'],['vit_c','Vitamin C','mg','vitamin'],
  ['vit_d','Vitamin D','mcg','vitamin'],['vit_e','Vitamin E','mg','vitamin'],['vit_k','Vitamin K','mcg','vitamin'],
  ['calcium','Calcium','mg','mineral'],['iron','Iron','mg','mineral'],['magnesium','Magnesium','mg','mineral'],['zinc','Zinc','mg','mineral'],
  ['potassium','Potassium','mg','mineral'],['sodium','Sodium','mg','mineral'],['phosphorus','Phosphorus','mg','mineral'],['iodine','Iodine','mcg','mineral']
].map(([key, label, unit, group]) => ({ key, label, unit, group }));
export const MEALS = [['breakfast','Breakfast'],['morning_snack','Morning Snack'],['lunch','Lunch'],['evening_snack','Evening Snack'],['dinner','Dinner']];
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const round = v => Math.round(v * 1000) / 1000;

export function scale(nutrients, factor) {
  return Object.fromEntries(NUTRIENTS.map(({ key }) => [key, isNum(nutrients?.[key]) ? round(nutrients[key] * factor) : null]));
}
export const forGrams = (food, grams) => scale(food.nutrients, grams / 100);
export function toGrams(food, qty, unit) {
  const size = { g: 1, serving: food.serving_g, piece: food.piece_g, cup: food.cup_g }[unit];
  return size ? round(qty * size) : null;
}
export const unitsFor = f => ['serving', 'g', ...(f.piece_g ? ['piece'] : []), ...(f.cup_g ? ['cup'] : [])];
/** total is null when NO entry has a value, so "unavailable" is never shown as zero. */
export function totals(entries) {
  return Object.fromEntries(NUTRIENTS.map(({ key }) => {
    const known = entries.filter(e => isNum(e.nutrients?.[key]));
    return [key, { total: known.length ? round(known.reduce((s, e) => s + e.nutrients[key], 0)) : null, known: known.length, of: entries.length }];
  }));
}
export function contributors(entries, key) {
  const m = new Map();
  for (const e of entries) if (isNum(e.nutrients?.[key]) && e.nutrients[key] > 0) m.set(e.name, (m.get(e.name) || 0) + e.nutrients[key]);
  const sum = [...m.values()].reduce((a, b) => a + b, 0);
  return [...m].map(([name, amount]) => ({ name, amount: round(amount), share: amount / sum })).sort((a, b) => b.amount - a.amount);
}
/** Gentle notes only. Never a deficiency diagnosis, only when data is complete for the day. */
export function suggestions(entries) {
  if (entries.length < 3) return [];
  const t = totals(entries);
  return [['protein','protein','dal, curd, egg, fish or pulses'],['fiber','fiber','fruit, vegetables, pulses or whole grains'],
    ['fat','fat','nuts, seeds or a little oil'],['carb','carbohydrate','rice, chapati, fruit or tubers'],['vit_c','vitamin C','guava, orange or other fruit and vegetables']]
    .filter(([k]) => t[k].known === t[k].of && t[k].total < 1)
    .map(([, label, ideas]) => `Today's diary shows almost no ${label} so far. If you like, ${ideas} could complement your meals.`);
}
export function search(foods, q, limit = 30) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return foods.filter(f => words.every(w => (f.name + ' ' + f.category).toLowerCase().includes(w)))
    .sort((a, b) => (b.name.toLowerCase().startsWith(words[0] || '') - a.name.toLowerCase().startsWith(words[0] || '')) || a.name.length - b.name.length)
    .slice(0, limit);
}
/** "2 idli, 1 cup sambar, 100g curd" -> [{text, food, qty, unit, grams}] */
export function parseTyped(foods, text) {
  return text.split(/,|\n|\+| and (?=\d)/i).map(s => s.trim()).filter(Boolean).map(part => {
    const m = part.match(/^(\d+(?:\.\d+)?|\d+\/\d+|half|one|two|three|four)?\s*(g|gm|grams?|cups?|pieces?|pcs?|servings?|plates?|bowls?|glass(?:es)?)?\b\s*(?:of\s+)?(.*)$/i);
    const words = { half: .5, one: 1, two: 2, three: 3, four: 4 };
    const [a, b] = (m[1] || '1').toLowerCase().split('/');
    const qty = words[a] ?? Number(a) / Number(b || 1);
    const u = (m[2] || '').toLowerCase();
    const name = (m[3] || '').trim();
    const stem = name.toLowerCase().replace(/(es|s)$/, '');
    const food = name ? (search(foods, name, 1)[0] || search(foods, stem, 1)[0]) : null;
    let unit = /^g/.test(u) && !u.startsWith('glass') ? 'g' : u.startsWith('cup') ? 'cup' : /^(pie|pc)/.test(u) ? 'piece' : 'serving';
    if (!u && food?.piece_g) unit = 'piece';
    if (food && !toGrams(food, qty, unit)) unit = 'serving';
    return { text: part, food: food || null, qty, unit, grams: food ? toGrams(food, qty, unit) : null };
  });
}
const pad = n => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
export const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
export const fmt = (v, unit = '') => v == null ? 'Unavailable' : `${v >= 100 ? Math.round(v) : v >= 10 ? +v.toFixed(1) : +v.toFixed(2)}${unit && ' ' + unit}`;
export const isAnimalFood = f => ['Meat','Fish','Seafood','Eggs'].includes(f.category) || /chicken|beef|mutton|fish|egg|omelette|prawn/i.test(f.name);
