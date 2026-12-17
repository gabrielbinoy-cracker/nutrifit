const CACHE = 'nutrifit-v1';
const SHELL = ['./','index.html','styles.css','config.js','manifest.webmanifest','js/app.js','js/api.js','js/core.js','js/ui.js','js/food.js','js/views.js','icons/logo.png','icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('nutrifit-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Network first for our own files only; user data (Supabase) is never cached.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !SHELL.some(p => new URL(p, location).pathname === u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
self.addEventListener('push', e => {
  const d = e.data?.json() || {};
  e.waitUntil(self.registration.showNotification(d.title || 'NutriFit', { body: d.body, icon: 'icons/icon-192.png', data: d.url || './' }));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.openWindow(e.notification.data)); });
