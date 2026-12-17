import { auth, db } from './api.js';
import { S, $, esc, bind, toast, guard } from './ui.js';
import { ymd } from './core.js';
import { foodView, addView, scanView } from './food.js';
import { homeView, nutritionView, hydrationView, skinView, historyView, profileView } from './views.js';

const ICONS = { home: 'M3 11l9-8 9 8v10h-6v-6H9v6H3z', food: 'M6 2v8a3 3 0 006 0V2M9 2v20M17 2c-2 2-2 8 0 10v10', scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 9a3 3 0 100 6 3 3 0 000-6z', nutrition: 'M4 20V10M10 20V4M16 20v-7M22 20H2', more: 'M5 12h.01M12 12h.01M19 12h.01' };
const views = { home: homeView, food: foodView, add: addView, scan: scanView, nutrition: nutritionView, hydration: hydrationView, skin: skinView, history: historyView, profile: el => profileView(el),
  more: el => { bind(el, {}); el.innerHTML = `<h1>More</h1>${[['hydration','Hydration'],['skin','Skin Care'],['history','History'],['profile','Profile']].map(([k, l]) => `<a class="card link" href="#${k}">${l}<span>›</span></a>`).join('')}`; } };
const app = $('#app');
let drawing = 0;
S.draw = guard(async () => {
  if (!auth.user || !S.profile) return;
  const now = ymd();                      // the app may have been open across midnight
  if (now !== S.today) { if (S.date === S.today) S.date = now; S.today = now; }
  const route = views[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
  const mine = ++drawing, el = document.createElement('main'), current = $('main', app);
  const sameRoute = current?.dataset.route === route, y = scrollY;
  el.dataset.route = route; el.className = sameRoute ? '' : 'enter';
  await views[route](el);
  if (mine !== drawing) return;           // a newer render won
  app.replaceChildren(el, nav(route));
  scrollTo(0, sameRoute ? y : 0);
});
function nav(route) {
  const n = document.createElement('nav'); n.id = 'nav';
  const active = { add: 'food', hydration: 'more', skin: 'more', history: 'more', profile: 'more' }[route] || route;
  n.innerHTML = ['home','food','scan','nutrition','more'].map(k => `<a href="#${k}" class="${k === active ? 'on' : ''} ${k}"><svg viewBox="0 0 24 24"><path d="${ICONS[k]}"/></svg><span>${k[0].toUpperCase() + k.slice(1)}</span></a>`).join('');
  return n;
}

function authView(message = '') {
  const el = document.createElement('main'); el.className = 'auth enter';
  el.innerHTML = `<img class="logo" src="icons/logo.png" alt="NutriFit">${message ? `<p class="note">${esc(message)}</p>` : ''}
  <button class="google" data-act="google">Continue with Google</button>
  <small>NutriFit saves your profile, food, water and skin care entries to your account. Ages 18 and over.</small>`;
  bind(el, { google: () => auth.google() });
  app.replaceChildren(el);
}

async function start() {
  const uid = auth.user.id;
  const [profile, prefs, foods] = await Promise.all([db.select('profiles', 'id=eq.' + uid), db.select('user_preferences', 'user_id=eq.' + uid), db.select('food_database', 'order=name.asc')]);
  S.profile = profile[0] || null; S.prefs = prefs[0]; S.foods = foods; S.date = ymd();
  if (!S.profile) { const el = document.createElement('main'); profileView(el, true); app.replaceChildren(el); }
  else await S.draw();
}

// Fallback reminders while the app is open (push covers the closed app once configured)
const shown = new Set();
setInterval(() => {
  if (!S.prefs || S.prefs.push_subscription) return;
  const now = new Date(), hm = now.toTimeString().slice(0, 5);
  for (const [list, text] of [[S.prefs.water_reminders, 'Water reminder'], [S.prefs.skin_reminders, 'Skin care reminder']])
    for (const r of list) { const key = `${ymd()}|${text}|${r.id}`; if (r.on && r.time === hm && !shown.has(key)) { shown.add(key); toast(`${text}: ${r.label}`); } }
}, 20000);

addEventListener('hashchange', () => S.draw());
addEventListener('visibilitychange', () => { if (!document.hidden && ymd() !== S.today) S.draw(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
guard(async () => {
  try {
    await auth.fromUrl();
    if (auth.user) await start(); else authView();
  } catch (e) {
    if (e.signIn) return authView('Google sign-in did not finish: ' + e.message);
    app.innerHTML = `<main class="auth"><img class="logo" src="icons/logo.png" alt="NutriFit"><p>Could not connect: ${esc(e.message)}</p><button>Try again</button></main>`;
    $('button', app).onclick = () => location.reload();
  }
})();
