import { db, fn } from './api.js';
import { MEALS, NUTRIENTS, forGrams, scale, toGrams, unitsFor, totals, contributors, search, parseTyped, fmt, ymd, addDays } from './core.js';
import { S, $, esc, bind, toast, logsFor, dateNav, dayActions, guard } from './ui.js';

const nowMeal = () => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 12 ? 'morning_snack' : h < 16 ? 'lunch' : h < 19 ? 'evening_snack' : 'dinner'; };
let meal = nowMeal(), tray = [], mode = 'search', picked = null, scan = null, editing = null;
const mealSelect = v => `<select data-change="meal" aria-label="Meal">${MEALS.map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
const kc = e => e.nutrients.kcal == null ? 'kcal unavailable' : fmt(e.nutrients.kcal) + ' kcal';
const macroLine = n => `Carbs ${fmt(n.carb, 'g')} · Protein ${fmt(n.protein, 'g')} · Fat ${fmt(n.fat, 'g')} · Fiber ${fmt(n.fiber, 'g')}`;
const entry = (food, grams, method) => ({ name: food.name, grams, nutrients: forGrams(food, grams), method, source: food.source });
const save = items => db.insert('food_logs', items.map(i => ({ log_date: S.date, meal_type: meal, name: i.name, grams: i.grams || null, nutrients: i.nutrients, method: i.method, source: i.source || null })));

export async function foodView(el) {
  const [logs, saved, past] = await Promise.all([logsFor(S.date), db.select('meals', 'order=created_at.desc'),
    db.select('food_logs', `log_date=gte.${addDays(S.date, -14)}&log_date=lt.${S.date}&order=log_date.desc`)]);
  const groups = {};
  for (const e of past) (groups[`${e.log_date}|${e.meal_type}`] ||= []).push(e);
  el.innerHTML = `<h1>Food diary</h1>${dateNav()}
  <section class="card hero"><small>Estimated calories</small><big>${fmt(totals(logs).kcal.total ?? 0)}</big></section>
  <a class="btn" href="#add">+ Add food</a>
  ${MEALS.map(([k, label]) => {
    const items = logs.filter(e => e.meal_type === k);
    return `<section class="card"><header><h2>${label}</h2><span>${items.length ? fmt(totals(items).kcal.total) + ' kcal' : ''}</span></header>
    ${items.length ? `<p class="muted">${macroLine(Object.fromEntries(Object.entries(totals(items)).map(([a, b]) => [a, b.total])))}</p>` : ''}
    ${items.map(e => editing === e.id ? `<form class="item stack" data-form="edit" data-id="${e.id}"><b>${esc(e.name)}</b>
        <label>${e.grams ? 'Weight in grams' : 'Number of servings (1 = as saved)'}<input name="qty" type="number" step="any" min="0.01" max="5000" value="${e.grams || 1}" required></label>
        <label>Meal<select name="meal">${MEALS.map(([m, l]) => `<option value="${m}" ${m === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <button>Save changes</button><button type="button" class="ghost" data-act="cancel">Cancel</button></form>`
      : `<div class="item"><span>${esc(e.name)}<small>${e.grams ? fmt(e.grams, 'g') + ' · ' : ''}${kc(e)}<br>${macroLine(e.nutrients)}</small></span>
        <span class="actions"><button class="ghost" data-act="edit" data-id="${e.id}">Edit</button><button class="ghost" data-act="del" data-id="${e.id}" aria-label="Delete ${esc(e.name)}">✕</button></span></div>`).join('') || '<p class="muted">Nothing logged.</p>'}
    ${items.length ? `<button class="ghost" data-act="keep" data-m="${k}">Save as frequent meal</button>` : ''}</section>`;
  }).join('')}
  <section class="card"><h2>Saved meals</h2>${saved.map(m => `<div class="item"><span>${esc(m.name)}<small>${m.items.map(i => esc(i.name)).join(', ')}</small></span>
    <span><button class="ghost" data-act="use" data-id="${m.id}">Add</button><button class="ghost" data-act="unsave" data-id="${m.id}" aria-label="Delete saved meal">✕</button></span></div>`).join('') || '<p class="muted">Save a meal above to reuse it.</p>'}
  <p class="muted">Added meals go to: ${mealSelect(meal)}</p></section>
  <section class="card"><h2>Repeat a previous meal</h2>${Object.entries(groups).slice(0, 10).map(([k, items]) => {
    const [d, m] = k.split('|');
    return `<div class="item"><span>${MEALS.find(x => x[0] === m)[1]} · ${d}<small>${items.map(i => esc(i.name)).join(', ')}</small></span><button class="ghost" data-act="repeat" data-k="${k}">Repeat</button></div>`;
  }).join('') || '<p class="muted">No meals in the previous 14 days.</p>'}</section>`;
  const find = id => logs.find(e => e.id === id);
  bind(el, {
    ...dayActions, meal: (_, t) => meal = t.value,
    edit: ({ id }) => { editing = id; S.draw(); }, cancel: () => { editing = null; S.draw(); },
    del: async ({ id }) => { if (confirm('Delete this entry?')) { await db.remove('food_logs', 'id=eq.' + id); S.draw(); } },
    keep: async ({ m }) => {
      const name = prompt('Name this meal', MEALS.find(x => x[0] === m)[1]); if (!name?.trim()) return;
      await db.insert('meals', { name: name.trim(), items: logs.filter(e => e.meal_type === m).map(({ name, grams, nutrients, source }) => ({ name, grams, nutrients, source })) });
      S.draw();
    },
    use: async ({ id }) => { await save(saved.find(m => m.id === id).items.map(i => ({ ...i, method: 'repeat' }))); toast('Meal added'); S.draw(); },
    unsave: async ({ id }) => { await db.remove('meals', 'id=eq.' + id); S.draw(); },
    repeat: async ({ k }) => { meal = k.split('|')[1]; await save(groups[k].map(i => ({ ...i, method: 'repeat' }))); toast('Meal repeated'); S.draw(); }
  });
  el.onsubmit = guard(async ev => {
    ev.preventDefault(); const f = ev.target, e = find(f.dataset.id), qty = Number(f.qty.value);
    await db.update('food_logs', 'id=eq.' + e.id, { meal_type: f.meal.value, grams: e.grams ? qty : null, nutrients: scale(e.nutrients, qty / (e.grams || 1)) });
    editing = null; S.draw();
  });
}

export function addView(el) {
  const trayHtml = () => !tray.length ? '' : `<section class="card"><h2>Ready to save (${tray.length})</h2>${tray.map((i, n) => `<div class="item"><span>${esc(i.name)}<small>${i.grams ? fmt(i.grams, 'g') + ' · ' : ''}${kc(i)}</small></span><button class="ghost" data-act="drop" data-n="${n}" aria-label="Remove">✕</button></div>`).join('')}
    <button data-act="commit">Save to diary</button></section>`;
  const results = q => search(S.foods, q).map(f => `<button class="item pick" data-act="pick" data-id="${f.id}"><span>${esc(f.name)}<small>${esc(f.category)} · ${esc(f.serving_label)} (${f.serving_g} g)</small></span><b>${fmt(forGrams(f, f.serving_g).kcal)} kcal</b></button>`).join('') || '<p class="muted">No match. Try another name, or enter values manually.</p>';
  const picker = () => !picked ? '' : `<form class="card stack" data-form="addPicked"><h2>${esc(picked.name)}</h2>
    <div class="two"><label>Quantity<input name="qty" type="number" step="any" min="0.1" max="5000" value="1" required data-change="preview"></label>
    <label>Unit<select name="unit" data-change="unit">${unitsFor(picked).map(u => `<option value="${u}">${u === 'g' ? 'grams' : u}</option>`).join('')}</select></label></div>
    <p id="preview" class="muted"></p><small>${esc(picked.source)}</small><button>Add to list</button></form>`;
  const body = {
    search: `<input id="q" type="search" placeholder="Search puttu, dal, banana…" autocomplete="off" aria-label="Search foods"><div id="picker">${picker()}</div><div id="results">${results('')}</div>`,
    type: `<form class="stack" data-form="typed"><label>What did you eat?<textarea name="text" rows="3" placeholder="2 idli, 1 cup sambar, 100 g curd" required></textarea></label><button>Match foods</button></form><p class="muted">Check each match before saving.</p>`,
    manual: `<form class="card stack" data-form="manual"><label>Food name<input name="name" required maxlength="120"></label>
      <label>Weight in grams (optional)<input name="grams" type="number" step="any" min="1" max="5000"></label>
      <p class="muted">Enter totals for what you ate. Leave unknown values blank.</p>
      <div class="two">${NUTRIENTS.filter(n => n.group === 'energy' || n.group === 'macro').map(n => `<label>${n.label} (${n.unit})<input name="${n.key}" type="number" step="any" min="0"></label>`).join('')}</div>
      <details><summary>Vitamins and minerals</summary><div class="two">${NUTRIENTS.filter(n => n.group === 'vitamin' || n.group === 'mineral').map(n => `<label>${n.label} (${n.unit})<input name="${n.key}" type="number" step="any" min="0"></label>`).join('')}</div></details>
      <button>Add to list</button></form>`
  };
  el.innerHTML = `<h1>Add food</h1>${dateNav()}${mealSelect(meal)}
    <nav class="tabs">${[['search','Search'],['type','Type'],['manual','Manual']].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-act="mode" data-k="${k}">${l}</button>`).join('')}<a href="#scan">AI Scan</a></nav>
    ${trayHtml()}${body[mode]}`;
  const preview = () => {
    const f = el.querySelector('[data-form=addPicked]'); if (!f) return;
    const g = toGrams(picked, Number(f.qty.value), f.unit.value), n = forGrams(picked, g);
    $('#preview', el).textContent = `${fmt(g, 'g')} · about ${fmt(n.kcal)} kcal · ${macroLine(n)}`;
  };
  preview();
  bind(el, {
    ...dayActions, meal: (_, t) => meal = t.value, mode: ({ k }) => { mode = k; S.draw(); },
    pick: ({ id }) => { picked = S.foods.find(f => String(f.id) === id); $('#picker', el).innerHTML = picker(); preview(); $('#picker', el).scrollIntoView({ behavior: 'smooth' }); },
    preview, unit: (_, t) => { t.form.qty.value = t.value === 'g' ? picked.serving_g : 1; preview(); },
    addPicked: d => { tray.push(entry(picked, toGrams(picked, Number(d.qty), d.unit), 'search')); picked = null; S.draw(); },
    typed: ({ text }) => {
      const parsed = parseTyped(S.foods, text), missed = parsed.filter(p => !p.food);
      tray.push(...parsed.filter(p => p.food).map(p => entry(p.food, p.grams, 'type'))); S.draw();
      if (missed.length) toast('Not found: ' + missed.map(m => m.text).join(', ') + '. Use Search or Manual.');
    },
    manual: d => {
      const nutrients = Object.fromEntries(NUTRIENTS.map(n => [n.key, d[n.key] === '' || d[n.key] == null ? null : Number(d[n.key])]));
      tray.push({ name: d.name.trim(), grams: d.grams ? Number(d.grams) : null, nutrients, method: 'manual', source: 'Entered by you' }); S.draw();
    },
    drop: ({ n }) => { tray.splice(n, 1); S.draw(); },
    commit: async (_, t) => { t.disabled = true; try { await save(tray); } finally { t.disabled = false; } tray = []; toast('Saved to diary'); location.hash = 'food'; }
  });
  const q = $('#q', el); if (q) q.oninput = () => $('#results', el).innerHTML = results(q.value);
}

async function shrink(file) {
  const img = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .82);
}
// An AI item uses catalogue values when matched; otherwise only AI macro estimates (no invented micronutrients).
const scanFood = i => S.foods.find(f => f.name === i.match) || { name: i.name, nutrients: Object.fromEntries(['kcal','carb','protein','fat','fiber'].map(k => [k, i.per100?.[k] ?? null])), source: 'AI photo estimate' };
const scanEntries = () => scan.items.map(i => ({ ...entry(scanFood(i), i.grams, 'scan'), name: scanFood(i).name }));

export function scanView(el) {
  const review = () => {
    const entries = scanEntries(), t = totals(entries);
    return `<section class="card"><p><b>Estimates only.</b> A photo cannot give exact weights or nutrients. Check each food and quantity.</p>${scan.note ? `<p class="muted">${esc(scan.note)}</p>` : ''}</section>
    ${scan.items.map((i, n) => { const f = scanFood(i), v = entries[n].nutrients;
      const avail = g => NUTRIENTS.filter(x => x.group === g && v[x.key] != null).map(x => `${x.label.replace('Vitamin ', '')} ${fmt(v[x.key], x.unit)}`).join(' · ') || 'Unavailable';
      return `<section class="card stack"><header><h2>${esc(f.name)}</h2><button class="ghost" data-act="drop" data-n="${n}" aria-label="Remove">✕</button></header>
      <small>AI saw: ${esc(i.name)} · confidence ${esc(i.confidence || 'unknown')} · ${esc(f.source)}</small>
      <label>Wrong food? Choose another<select data-change="match" data-n="${n}"><option value="">Keep AI estimate: ${esc(i.name)}</option>${[...S.foods].sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option ${x.name === i.match ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <label>Estimated grams<input type="number" min="1" max="3000" value="${i.grams}" data-change="grams" data-n="${n}"></label>
      <p><b>${fmt(v.kcal)} kcal</b><br>${macroLine(v)}</p><p class="muted">Vitamins: ${avail('vitamin')}<br>Minerals: ${avail('mineral')}</p></section>`; }).join('')}
    <section class="card"><h2>Main contributors</h2>${[['carb','Carbohydrates'],['protein','Protein'],['fat','Fats']].map(([k, l]) => `<p><b>${l}</b> (${fmt(t[k].total, 'g')}): ${contributors(entries, k).slice(0, 3).map(c => `${esc(c.name)} ${Math.round(c.share * 100)}%`).join(', ') || 'No data'}</p>`).join('')}
    ${mealSelect(meal)}<button data-act="confirm" ${scan.items.length ? '' : 'disabled'}>Confirm and save</button></section>`;
  };
  el.innerHTML = `<h1>AI food scanner</h1>
    <div class="two"><label class="btn">Take photo<input type="file" accept="image/*" capture="environment" data-change="photo" hidden></label>
    <label class="btn alt">From gallery<input type="file" accept="image/*" data-change="photo" hidden></label></div>
    <p class="muted">Photos go to Google's free AI, which may keep and review them. Photograph only food, with no faces or documents. NutriFit does not store the photo.</p>
    ${scan ? `<img class="shot" src="${scan.image}" alt="Your meal">${scan.busy ? '<p class="pulse">Analysing your meal…</p>' : scan.error ? `<p>${esc(scan.error)}</p>` : review()}` : ''}`;
  bind(el, {
    photo: async (_, t) => {
      if (!t.files[0]) return;
      const image = await shrink(t.files[0]); const mine = scan = { image, busy: true, items: [] }; S.draw();
      try {
        const r = await fn('ai', { action: 'scan', image: image.split(',')[1] });
        Object.assign(mine, { busy: false, note: r.note, items: (r.items || []).map(i => ({ ...i, grams: Math.min(3000, Math.max(1, Math.round(i.grams) || 100)) })) });
        if (!mine.items.length) mine.error = 'No food was recognised. Try a clearer photo or add it by search.';
      } catch (e) { Object.assign(mine, { busy: false, error: e.message }); }
      if (location.hash === '#scan') S.draw();
    },
    match: ({ n }, t) => { scan.items[n].match = t.value || null; S.draw(); },
    grams: ({ n }, t) => { scan.items[n].grams = Math.min(3000, Math.max(1, Number(t.value) || 1)); S.draw(); },
    drop: ({ n }) => { scan.items.splice(n, 1); S.draw(); },
    meal: (_, t) => meal = t.value,
    confirm: async (_, t) => { t.disabled = true; S.date = ymd(); await save(scanEntries()); scan = null; toast('Saved to today'); location.hash = 'food'; }
  });
}
