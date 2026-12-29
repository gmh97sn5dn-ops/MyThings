/* Keeps the app available offline and delivers new versions. To release: change VERSION here and in version.js to the same value.
   Only the app's own files are stored here, never your tasks. */
const VERSION = '0.15.0', PREFIX = 'mythings-', CACHE = PREFIX + VERSION;
const FILES = ['index.html', 'style.css', 'theme.js', 'app.js', 'model.js', 'crypto.js', 'store.js', 'vault.js', 'sync.js', 'github.js', 'fetcher.js', 'calendar-job.mjs', 'nacl.js', 'import.js', 'receive.js', 'series.js', 'crm.js', 'funnel.js', 'appointments.js', 'ical.js', 'version.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const got = await Promise.all(FILES.map(async f => { const r = await fetch(f + '?v=' + VERSION, { cache: 'reload' }); if (!r.ok) throw Error(f); return [f, r] }));
  if (!(await got.find(x => x[0] === 'version.js')[1].clone().text()).includes(`VERSION='${VERSION}'`)) throw Error('version.js is not updated yet'); // the browser tries again later
  const c = await caches.open(CACHE); for (const [f, r] of got) await c.put(f, r);
})()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k); await clients.claim() })()));
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting() });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => await (await caches.open(CACHE)).match(e.request.mode === 'navigate' ? 'index.html' : e.request, { ignoreSearch: true }) || fetch(e.request))());
});
