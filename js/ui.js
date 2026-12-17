import { db } from './api.js';
import { NUTRIENTS, ymd, addDays, totals, contributors, fmt } from './core.js';
export const S = { profile: null, prefs: null, foods: [], date: ymd(), today: ymd(), draw: () => {} };
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3500);
}
export const guard = f => async (...a) => { try { await f(...a); } catch (e) { console.error(e); toast(e.message || 'Something went wrong'); } };
/** data-act clicks and data-change inputs inside the view */
export function bind(el, actions) {
  el.onclick = guard(async e => { const t = e.target.closest('[data-act]'); if (t && actions[t.dataset.act]) await actions[t.dataset.act](t.dataset, t, e); });
  el.onchange = guard(async e => { const t = e.target.closest('[data-change]'); if (t && actions[t.dataset.change]) await actions[t.dataset.change](t.dataset, t, e); });
  el.onsubmit = guard(async e => {
    e.preventDefault(); const f = e.target, btn = f.querySelector('button[type=submit],button:not([type])');
    if (btn) btn.disabled = true;
    try { await actions[f.dataset.form]?.(Object.fromEntries(new FormData(f)), f); } finally { if (btn) btn.disabled = false; }
  });
}
export const logsFor = (from, to = from) => db.select('food_logs', `log_date=gte.${from}&log_date=lte.${to}&order=created_at.asc`);
export const bar = (frac, label) => `<div class="bar" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${Math.round(Math.min(1, frac) * 100)}"><i style="width:${Math.min(100, frac * 100)}%"></i></div>`;
export function nutrientRows(entries, group) {
  const t = totals(entries);
  return NUTRIENTS.filter(n => n.group === group).map(n => {
    const c = contributors(entries, n.key), v = t[n.key];
    return `<details class="row"><summary><span>${n.label}<small>${c.length ? 'Mostly ' + c.slice(0, 2).map(x => esc(x.name)).join(', ') : v.total == null ? 'No data for these foods' : 'No sources recorded'}</small></span>
      <b class="${v.total == null ? 'muted' : ''}">${fmt(v.total, n.unit)}${v.total != null && v.known < v.of ? '*' : ''}</b></summary>
      ${c.map(x => `<div class="src"><span>${esc(x.name)}</span><span>${fmt(x.amount, n.unit)}</span>${bar(x.share, x.name)}</div>`).join('')}
      <small>Data available for ${v.known} of ${v.of} items.</small></details>`;
  }).join('');
}
export const dateNav = () => `<div class="datenav"><button class="ghost" data-act="day" data-d="-1" aria-label="Previous day">‹</button>
  <input type="date" data-change="setdate" value="${S.date}" max="${ymd()}" aria-label="Date">
  <button class="ghost" data-act="day" data-d="1" aria-label="Next day" ${S.date >= ymd() ? 'disabled' : ''}>›</button></div>`;
export const dayActions = {
  day: ({ d }) => { const next = addDays(S.date, Number(d)); if (next <= ymd()) { S.date = next; S.draw(); } },
  setdate: (_, t) => { if (t.value && t.value <= ymd()) { S.date = t.value; S.draw(); } }
};
