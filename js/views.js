import { db, fn, auth } from './api.js';
import { MEALS, NUTRIENTS, totals, contributors, suggestions, fmt, ymd, addDays, forGrams, isAnimalFood } from './core.js';
import { S, $, esc, bind, toast, logsFor, bar, nutrientRows, dateNav, dayActions } from './ui.js';

const waterFor = (from, to = from) => db.select('hydration_logs', `log_date=gte.${from}&log_date=lte.${to}&order=created_at.asc`);
const skinData = async (from, to = from) => Promise.all([db.select('skincare_products', 'order=position.asc'), db.select('skincare_logs', `log_date=gte.${from}&log_date=lte.${to}`)]);
const ml = rows => rows.reduce((s, r) => s + r.amount_ml, 0);
const skinList = (products, logs, date) => ['morning','night'].map(r => `<h3>${r === 'morning' ? 'Morning' : 'Night'}</h3>${products.filter(p => p.routine === r && p.active && !p.deleted).map(p => {
  const done = logs.some(l => l.product_id === p.id && l.log_date === date);
  return `<button class="item check ${done ? 'done' : ''}" data-act="skin" data-id="${p.id}" data-done="${done ? 1 : ''}" aria-pressed="${done}"><span>${esc(p.name)}<small>${done ? 'Completed' : p.optional ? 'Optional' : 'Not marked'}</small></span><b>${done ? '✓' : '○'}</b></button>`;
}).join('') || '<p class="muted">No steps enabled.</p>'}`).join('');
const toggleSkin = async ({ id, done }) => {
  if (done) await db.remove('skincare_logs', `product_id=eq.${id}&log_date=eq.${S.date}`);
  else await db.insert('skincare_logs', { product_id: id, log_date: S.date });
  S.draw();
};
const addWater = async amount => { await db.insert('hydration_logs', { log_date: S.date, amount_ml: amount }); S.draw(); };
const topLine = (logs, k) => contributors(logs, k).slice(0, 3).map(c => esc(c.name)).join(', ') || '—';

export async function homeView(el) {
  S.date = ymd();
  const [logs, water, [products, done]] = await Promise.all([logsFor(S.date), waterFor(S.date), skinData(S.date)]);
  const t = totals(logs), goal = S.prefs.water_goal_ml;
  const macros = NUTRIENTS.filter(n => n.group === 'macro');
  const grams = macros.slice(0, 3).map(n => t[n.key].total || 0), sum = grams.reduce((a, b) => a + b, 0) || 1;
  const overview = g => NUTRIENTS.filter(n => n.group === g).map(n => `<span class="chip ${t[n.key].total > 0 ? 'on' : ''}">${n.label.replace('Vitamin ', '')}<b>${t[n.key].total == null ? '—' : fmt(t[n.key].total, n.unit)}</b></span>`).join('');
  el.innerHTML = `<header class="top"><img src="icons/icon-192.png" alt="NutriFit" width="48" height="48"><div><h1>Hi, ${esc(S.profile.full_name.split(' ')[0])}</h1><small>${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</small></div></header>
  <section class="card hero"><small>Calories consumed today</small><big>${fmt(t.kcal.total ?? 0)}</big><small>estimated kcal</small>
    <div class="split" aria-label="Share of carbohydrate, protein and fat by weight">${grams.map((g, i) => `<i class="s${i}" style="flex:${g / sum}"></i>`).join('')}</div>
    <small class="legend"><i class="s0"></i>Carbs <i class="s1"></i>Protein <i class="s2"></i>Fat (by weight)</small></section>
  <div class="two">${macros.map(n => `<a class="card stat" href="#nutrition"><small>${n.label}</small><big>${fmt(t[n.key].total ?? (logs.length ? null : 0), 'g')}</big><small>${topLine(logs, n.key)}</small></a>`).join('')}</div>
  ${suggestions(logs).map(s => `<p class="note">${s}</p>`).join('')}
  <section class="card"><h2>Vitamins</h2><div class="chips">${overview('vitamin')}</div></section>
  <section class="card"><h2>Minerals</h2><div class="chips">${overview('mineral')}</div></section>
  <section class="card"><header><h2>Today's meals</h2><a href="#food">Diary</a></header>${MEALS.map(([k, l]) => { const m = logs.filter(e => e.meal_type === k);
    return m.length ? `<div class="item"><span>${l}<small>${m.map(e => esc(e.name)).join(', ')}</small></span><b>${fmt(totals(m).kcal.total)} kcal</b></div>` : ''; }).join('') || '<p class="muted">No meals yet. <a href="#add">Add your first</a>.</p>'}</section>
  <section class="card"><header><h2>Water</h2><a href="#hydration">Open</a></header><p><b>${ml(water)} ml</b> logged</p>${bar(ml(water) / goal, 'Hydration')}<button class="ghost" data-act="water">+ 250 ml</button></section>
  <section class="card"><header><h2>Skin care</h2><a href="#skin">Open</a></header>${skinList(products, done, S.date)}</section>`;
  bind(el, { water: () => addWater(250), skin: toggleSkin });
}

let chat = [], group = 'macro';
export async function nutritionView(el) {
  const logs = await logsFor(S.date);
  const t = totals(logs);
  const quick = ['How much protein did I get?','Which foods contributed most carbohydrates and fats?','What vitamins and minerals are present?','Is today reasonably balanced?','What could complement my meals?','Suggest 10 other protein sources, including Kerala foods','Suggest other fiber sources'];
  const veg = /vegetarian|vegan/i.test(S.profile.dietary_preference || '') && !/non/i.test(S.profile.dietary_preference);
  const vegan = /vegan/i.test(S.profile.dietary_preference || '');
  const rich = k => S.foods.filter(f => !(veg && isAnimalFood(f)) && !(vegan && (f.category === 'Dairy' || /paneer|curd|milk|ghee|cheese/i.test(f.name))))
    .map(f => ({ f, v: forGrams(f, f.serving_g)[k] })).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 15)
    .map(({ f, v }) => `<div class="item"><span>${esc(f.name)}<small>${esc(f.serving_label)} · ${fmt(forGrams(f, f.serving_g).kcal)} kcal</small></span><b>${fmt(v, 'g')}</b></div>`).join('');
  el.innerHTML = `<h1>Nutrition</h1>${dateNav()}
  <section class="card hero"><small>Estimated intake</small><big>${fmt(t.kcal.total ?? 0)}</big><small>kcal</small></section>
  <nav class="tabs">${[['macro','Macros'],['vitamin','Vitamins'],['mineral','Minerals']].map(([k, l]) => `<button class="${group === k ? 'on' : ''}" data-act="group" data-k="${k}">${l}</button>`).join('')}</nav>
  <section class="card">${logs.length ? nutrientRows(logs, group) + '<small>* Partial: some foods have no data, so the real amount may be higher.</small>' : '<p class="muted">Log food to see your intake.</p>'}</section>
  <section class="card"><h2>By meal</h2>${MEALS.map(([k, l]) => { const m = logs.filter(e => e.meal_type === k); if (!m.length) return ''; const x = totals(m);
    return `<details class="row"><summary><span>${l}</span><b>${fmt(x.kcal.total)} kcal</b></summary>${m.map(e => `<div class="item"><span>${esc(e.name)}<small>C ${fmt(e.nutrients.carb, 'g')} · P ${fmt(e.nutrients.protein, 'g')} · F ${fmt(e.nutrients.fat, 'g')} · Fiber ${fmt(e.nutrients.fiber, 'g')}</small></span><b>${fmt(e.nutrients.kcal)} kcal</b></div>`).join('')}</details>`; }).join('') || '<p class="muted">No meals.</p>'}</section>
  <section class="card"><h2>Nutrition assistant</h2><div class="chat">${chat.map(m => `<p class="${m.role}">${esc(m.content)}</p>`).join('')}</div>
    <div class="chips">${quick.map(q => `<button class="chip" data-act="ask">${q}</button>`).join('')}</div>
    <form class="stack" data-form="send"><input name="q" placeholder="Ask about your food" required maxlength="500" aria-label="Question"><button>Ask</button></form>
    <small>Uses Google's free AI. Google may keep and review what you send, so do not type names, health conditions or other personal details. Not medical advice.</small></section>
  <section class="card"><h2>Foods by nutrient</h2><p class="muted">Up to 15 options per serving. Not filtered for allergies, so check ingredients.</p>
    <details class="row"><summary>Protein sources</summary>${rich('protein')}</details><details class="row"><summary>Fiber sources</summary>${rich('fiber')}</details></section>`;
  const ask = async q => {
    chat.push({ role: 'user', content: q }, { role: 'assistant', content: 'Thinking…' }); S.draw();
    const last = chat.at(-1);
    try { last.content = (await fn('ai', { action: 'chat', date: S.date, messages: chat.slice(0, -1).slice(-10) })).reply; }
    catch (e) { last.content = 'Assistant unavailable: ' + e.message; }
    if (location.hash === '#nutrition') S.draw();
  };
  bind(el, { ...dayActions, group: ({ k }) => { group = k; S.draw(); }, ask: (_, b) => ask(b.textContent), send: ({ q }) => ask(q) });
}

async function savePrefs(patch) { const [row] = await db.update('user_preferences', 'user_id=eq.' + auth.user.id, patch); S.prefs = row; }
const reminderRows = (kind, list, doneIds = null) => list.map(r => `<div class="item reminder"><span>${esc(r.label)}</span>
  <input type="time" value="${r.time}" data-change="time" data-k="${kind}" data-id="${r.id}" aria-label="${esc(r.label)} time">
  <label class="switch"><input type="checkbox" ${r.on ? 'checked' : ''} data-change="on" data-k="${kind}" data-id="${r.id}"><i></i><span class="sr">Enable ${esc(r.label)}</span></label>
  ${doneIds ? `<button class="ghost" data-act="done" data-id="${r.id}" ${doneIds.includes(r.id) ? 'disabled' : ''}>${doneIds.includes(r.id) ? '✓ Done' : 'Done'}</button>` : ''}</div>`).join('');
const patchReminder = async (kind, id, patch) => { await savePrefs({ [kind]: S.prefs[kind].map(r => r.id === id ? { ...r, ...patch } : r) }); toast('Reminder saved'); };
export async function enableNotifications() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return toast('On iPhone, add NutriFit to your Home Screen first (iOS 16.4 or later).');
  if (await Notification.requestPermission() !== 'granted') return toast('Notifications were not allowed.');
  const key = window.NUTRIFIT_CONFIG.VAPID_PUBLIC_KEY;
  if (!key) return toast('Reminders will show while the app is open. Push is not configured yet.');
  const reg = await navigator.serviceWorker.ready;
  const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  await savePrefs({ push_subscription: sub.toJSON(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  toast('Push notifications enabled');
}
const reminderActions = { time: ({ k, id }, t) => t.value && patchReminder(k, id, { time: t.value }), on: ({ k, id }, t) => patchReminder(k, id, { on: t.checked }), notify: enableNotifications };

export async function hydrationView(el) {
  const all = await waterFor(addDays(S.date, -6), S.date), today = all.filter(r => r.log_date === S.date), total = ml(today), goal = S.prefs.water_goal_ml;
  const active = /very|high|athlete/i.test(S.profile.activity_level || '');
  el.innerHTML = `<h1>Hydration</h1>${dateNav()}
  <section class="card hero"><div class="ring" style="--p:${Math.min(100, total / goal * 100)}"><div><big>${total}</big><small>ml logged</small></div></div></section>
  <div class="four">${[100,200,250,500].map(v => `<button data-act="add" data-v="${v}">+${v}</button>`).join('')}</div>
  <form class="inline" data-form="custom"><input name="v" type="number" min="10" max="2000" placeholder="Custom ml" required aria-label="Custom amount"><button>Add</button></form>
  ${total >= 4000 ? '<p class="note">You have logged a lot of water. There is no need to keep drinking to fill a number; very large amounts can be harmful.</p>' : ''}
  <section class="card"><h2>Guidance</h2><p>Drink to thirst and spread water through the day. ${active ? 'With your activity level, you may want more around exercise. ' : ''}Heat and humidity, as in a Kerala summer, can raise your needs. If a doctor has advised limiting fluids (for example for kidney or heart conditions), follow that advice.</p>
    <label>My daily progress marker (ml)<input type="number" min="1000" max="4000" step="100" value="${goal}" data-change="goal"></label></section>
  <section class="card"><h2>Reminders</h2>${reminderRows('water_reminders', S.prefs.water_reminders, today.map(r => r.reminder_id))}<button class="ghost" data-act="notify">Enable notifications</button></section>
  <section class="card"><h2>Today's entries</h2>${today.filter(r => r.amount_ml).map(r => `<div class="item"><span>${r.amount_ml} ml<small>${new Date(r.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></span><button class="ghost" data-act="del" data-id="${r.id}" aria-label="Delete">✕</button></div>`).join('') || '<p class="muted">Nothing yet.</p>'}</section>
  <section class="card"><h2>Last 7 days</h2>${Array.from({ length: 7 }, (_, i) => addDays(S.date, -i)).map(d => { const v = ml(all.filter(r => r.log_date === d)); return `<div class="src"><span>${d}</span><span>${v} ml</span>${bar(v / goal, d)}</div>`; }).join('')}</section>`;
  bind(el, { ...dayActions, ...reminderActions,
    add: ({ v }) => addWater(Number(v)), custom: ({ v }) => addWater(Math.round(Number(v))),
    del: async ({ id }) => { await db.remove('hydration_logs', 'id=eq.' + id); S.draw(); },
    done: async ({ id }) => { await db.insert('hydration_logs', { log_date: S.date, amount_ml: 0, reminder_id: id }); S.draw(); },
    goal: async (_, t) => { await savePrefs({ water_goal_ml: Math.min(4000, Math.max(1000, Math.round(Number(t.value)) || 2000)) }); S.draw(); } });
}

export async function skinView(el) {
  const [products, logs] = await skinData(addDays(S.date, -27), S.date);
  const req = products.filter(p => p.active && !p.deleted && !p.optional);
  const score = d => logs.filter(l => l.log_date === d && req.some(p => p.id === l.product_id)).length;
  const days = Array.from({ length: 28 }, (_, i) => addDays(S.date, i - 27));
  el.innerHTML = `<h1>My Skin Care</h1>${dateNav()}<section class="card">${skinList(products, logs, S.date)}</section>
  <section class="card"><h2>Reminders</h2>${reminderRows('skin_reminders', S.prefs.skin_reminders)}<button class="ghost" data-act="notify">Enable notifications</button></section>
  <section class="card"><h2>Weekly history</h2>${[0,1,2,3].map(w => { const week = days.slice(w * 7, w * 7 + 7), n = week.reduce((s, d) => s + score(d), 0);
    return `<div class="week"><small>${week[0].slice(5)} to ${week[6].slice(5)}</small>${week.map(d => `<i title="${d}: ${score(d)}/${req.length}" style="opacity:${score(d) ? .3 + .7 * score(d) / req.length : .12}"></i>`).join('')}<small>${n}/${req.length * 7}</small></div>`; }).join('')}<small>Optional steps are not counted.</small></section>
  <section class="card"><h2>Customise routine</h2>${products.filter(p => !p.deleted).sort((a, b) => a.routine.localeCompare(b.routine) || a.position - b.position).map(p => `<div class="item"><input value="${esc(p.name)}" data-change="rename" data-id="${p.id}" maxlength="100" aria-label="Product name">
    <label class="switch"><input type="checkbox" ${p.active ? 'checked' : ''} data-change="active" data-id="${p.id}"><i></i><span class="sr">Enabled</span></label>
    <button class="ghost" data-act="del" data-id="${p.id}" aria-label="Delete ${esc(p.name)}">✕</button></div><small>${p.routine}${p.optional ? ' · optional' : ''}</small>`).join('')}
  <form class="stack" data-form="add"><input name="name" placeholder="New product name" required maxlength="100" aria-label="New product"><div class="two"><select name="routine" aria-label="Routine"><option value="morning">Morning</option><option value="night">Night</option></select><button>Add product</button></div></form></section>`;
  const patch = async (id, body) => { await db.update('skincare_products', 'id=eq.' + id, body); S.draw(); };
  bind(el, { ...dayActions, ...reminderActions, skin: toggleSkin,
    rename: ({ id }, t) => t.value.trim() && patch(id, { name: t.value.trim() }),
    active: ({ id }, t) => patch(id, { active: t.checked }),
    del: ({ id }) => confirm('Remove this product? Past history is kept.') && patch(id, { deleted: true }),
    add: async d => { await db.insert('skincare_products', { name: d.name.trim(), routine: d.routine, position: products.length + 1 }); S.draw(); } });
}

let span = 7, metric = 'kcal', month = null;
export async function historyView(el) {
  const today = ymd(); month ||= S.date.slice(0, 7);
  const [y, m] = month.split('-').map(Number), first = `${month}-01`, len = new Date(y, m, 0).getDate(), last = `${month}-${len}`;
  const from = addDays(today, -(span - 1)), lo = [from, first, S.date].sort()[0], hi = [today, last].sort()[1];
  const [days, water, [products, skin], logs] = await Promise.all([
    db.select('nutrition_logs', `log_date=gte.${lo}&log_date=lte.${hi}`), waterFor(lo, hi), skinData(lo, hi), logsFor(S.date)]);
  const range = Array.from({ length: span }, (_, i) => addDays(from, i));
  const value = d => metric === 'water' ? ml(water.filter(r => r.log_date === d)) || null : metric === 'skin' ? skin.filter(l => l.log_date === d).length || null : days.find(x => x.log_date === d)?.totals[metric] ?? null;
  const vals = range.map(value), max = Math.max(1, ...vals.map(v => v || 0));
  const logged = days.filter(d => d.log_date >= from && d.log_date <= today);
  const avg = k => { const v = logged.map(d => d.totals[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const names = id => products.find(p => p.id === id)?.name || 'Removed product';
  el.innerHTML = `<h1>History</h1>
  <section class="card"><header><button class="ghost" data-act="month" data-d="-1" aria-label="Previous month">‹</button><h2>${new Date(y, m - 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h2><button class="ghost" data-act="month" data-d="1" aria-label="Next month">›</button></header>
    <div class="cal">${['S','M','T','W','T','F','S'].map(d => `<small>${d}</small>`).join('')}${'<span></span>'.repeat(new Date(y, m - 1, 1).getDay())}${Array.from({ length: len }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, '0')}`;
      return `<button data-act="date" data-d="${d}" class="${d === S.date ? 'on' : ''} ${days.some(x => x.log_date === d) ? 'has' : ''}" ${d > today ? 'disabled' : ''}>${i + 1}</button>`; }).join('')}</div></section>
  <section class="card"><h2>${S.date}</h2>${logs.map(e => `<div class="item"><span>${esc(e.name)}<small>${MEALS.find(x => x[0] === e.meal_type)[1]}</small></span><b>${fmt(e.nutrients.kcal)} kcal</b></div>`).join('') || '<p class="muted">No food logged.</p>'}
    <p>Water: <b>${ml(water.filter(r => r.log_date === S.date))} ml</b></p><p>Skin care: ${skin.filter(l => l.log_date === S.date).map(l => esc(names(l.product_id))).join(', ') || 'none marked'}</p>
    ${logs.length ? `<details class="row"><summary>All nutrients</summary>${['macro','vitamin','mineral'].map(g => nutrientRows(logs, g)).join('')}</details>` : ''}</section>
  <nav class="tabs"><button class="${span === 7 ? 'on' : ''}" data-act="span" data-v="7">Week</button><button class="${span === 30 ? 'on' : ''}" data-act="span" data-v="30">Month</button></nav>
  <section class="card"><select data-change="metric" aria-label="Chart">${[...NUTRIENTS.map(n => [n.key, n.label]), ['water','Water (ml)'], ['skin','Skin care steps']].map(([k, l]) => `<option value="${k}" ${k === metric ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <div class="chart">${vals.map((v, i) => `<i style="height:${(v || 0) / max * 100}%" title="${range[i]}: ${v == null ? 'no data' : fmt(v)}"></i>`).join('')}</div>
    <header><small>${range[0].slice(5)}</small><small>Highest ${fmt(Math.max(0, ...vals.map(v => v || 0)))}</small><small>${range.at(-1).slice(5)}</small></header></section>
  <section class="card"><h2>${span === 7 ? 'Weekly' : 'Monthly'} summary</h2><p class="muted">Average per day with food logged (${logged.length} of ${span} days).</p>
    ${NUTRIENTS.map(n => `<div class="item"><span>${n.label}</span><b class="${avg(n.key) == null ? 'muted' : ''}">${fmt(avg(n.key), n.unit)}</b></div>`).join('')}</section>`;
  bind(el, {
    month: ({ d }) => { month = ymd(new Date(y, m - 1 + Number(d), 1)).slice(0, 7); S.draw(); },
    date: ({ d }) => { S.date = d; S.draw(); }, span: ({ v }) => { span = Number(v); S.draw(); }, metric: (_, t) => { metric = t.value; S.draw(); } });
}

const ACTIVITY = ['Mostly seated','Lightly active','Moderately active','Very active'];
const DIETS = ['No preference','Vegetarian','Eggetarian','Non-vegetarian','Vegan'];
export function profileView(el, onboarding = false) {
  const p = S.profile || { full_name: auth.user.user_metadata?.full_name?.slice(0, 80) };
  const input = (name, label, attrs = '') => `<label>${label}<input name="${name}" value="${esc(p[name])}" ${attrs}></label>`;
  const select = (name, label, opts) => `<label>${label}<select name="${name}">${opts.map(o => `<option ${p[name] === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`;
  el.innerHTML = `<h1>${onboarding ? 'Set up your profile' : 'Profile'}</h1><form class="card stack" data-form="save">
    ${input('full_name','Full name','required maxlength="80"')}<div class="two">${input('age','Age','type="number" min="18" max="120" required')}${input('height_cm','Height (cm)','type="number" min="80" max="250" step="any" required')}</div>
    ${input('weight_kg','Weight (kg)','type="number" min="20" max="350" step="any" required')}${select('activity_level','Activity level',ACTIVITY)}${select('dietary_preference','Dietary preference',DIETS)}
    ${input('allergies','Food allergies','placeholder="e.g. peanuts, prawns" maxlength="300"')}${input('restrictions','Food restrictions','placeholder="e.g. no beef" maxlength="300"')}${input('preferences','Nutrition preferences','placeholder="e.g. Kerala meals" maxlength="300"')}
    <button>${onboarding ? 'Start using NutriFit' : 'Save changes'}</button></form>
    ${onboarding ? '' : `<section class="card"><p>${esc(auth.user.email)}</p><button class="ghost" data-act="notify">Enable notifications</button><button class="alt" data-act="logout">Log out</button></section>
    <section class="card"><h2>Install on iPhone</h2><p>Open NutriFit in Safari, tap Share, then <b>Add to Home Screen</b>.</p></section>`}`;
  bind(el, { notify: enableNotifications,
    save: async d => {
      const num = k => Number(d[k]);
      const [row] = await db.upsert('profiles', { ...d, id: auth.user.id, age: num('age'), height_cm: num('height_cm'), weight_kg: num('weight_kg'), updated_at: new Date().toISOString() }, 'id');
      S.profile = row; toast('Profile saved'); if (onboarding) { location.hash = 'home'; S.draw(); }
    },
    logout: async () => { await auth.signOut(); location.hash = ''; location.reload(); } });
}
