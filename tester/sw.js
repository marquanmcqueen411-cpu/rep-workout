// Offline-first service worker. Bump VERSION when you change files.
// Same-origin app shell only — YouTube embeds are never cached here.
const VERSION = 'rep-tester-v2.17.2';
const ASSETS = [
  './', './index.html', './styles.css', './manifest.json',
  './src/app.js', './src/store.js', './src/logic.js', './src/program.js', './src/exercises.js', './src/exercises-extra.js', './src/plan-generator.js', './src/plan-builder.js', './src/body.js', './src/gains.js', './src/plan-cues.js', './src/charts.js', './src/progression.js', './src/renpho.js', './src/garmin.js', './src/garmin-ui.js', './src/garmin-auto.js', './src/milestones.js', './src/periodization.js', './src/milestones-ui.js', './src/plates.js', './src/fatloss.js', './src/checkin.js', './src/backup.js', './src/swap.js', './src/foods.js', './src/food-api.js', './src/expenditure.js', './src/volume.js', './src/summary.js', './src/sleep.js', './src/cardio.js', './src/demo.js', './src/share-card.js', './src/deload.js', './src/adaptive.js', './src/scanner.js', './src/sync.js', './src/sync-client.js', './src/edition.js', './src/injection.js', './src/tester.js', './src/supp-schedule.js', './src/update.js', './vendor/zxing.min.js',
  './icons/icon-v232.svg', './icons/icon-180-v232.png', './icons/icon-192-v232.png', './icons/icon-512-v232.png', './icons/maskable-512-v232.png',
];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('rep-tester') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  if (e.data && (e.data.type === 'SKIP_WAITING' || e.data === 'SKIP_WAITING')) self.skipWaiting();
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // Never intercept the tester edition — it has its own worker and cache.
  if (!url.pathname.includes('/tester/')) return;
  // version.json must never be served from cache (GitHub Pages also caches for 10 min).
  if (url.pathname.endsWith('/version.json')) {
    e.respondWith((async () => {
      if (typeof self.navigator !== 'undefined' && self.navigator.onLine === false) {
        return new Response(JSON.stringify({ offline: true }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      }
      try { return await fetch(new Request(req, { cache: 'no-store' })); }
      catch { return new Response(JSON.stringify({ offline: true }), { status: 503, headers: { 'Content-Type': 'application/json' } }); }
    })());
    return;
  }
  const p = url.pathname;
  const shell = req.mode === 'navigate' || req.destination === 'document' || req.destination === 'script' || req.destination === 'style'
    || p.endsWith('/index.html') || p.endsWith('/src/app.js') || p.endsWith('/src/update.js') || p.endsWith('/styles.css') || /\/$/.test(p);
  if (shell) {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const cached = async () => (await c.match(req, { ignoreSearch: true })) || (await c.match('./index.html'));
      if (typeof self.navigator !== 'undefined' && self.navigator.onLine === false) return cached();
      try {
        const r = await fetch(req, { cache: 'no-store' });
        if (r.ok) c.put(req, r.clone());
        return r;
      } catch {
        return cached();
      }
    })());
    return;
  }
  // Other static assets: stale-while-revalidate
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit || c.match('./index.html'));
    return hit || net;
  }));
});
// Tap the rest-over notification → back to the open workout.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    return c ? c.focus() : self.clients.openWindow('./');
  }));
});
