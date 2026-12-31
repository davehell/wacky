// Offline cache for the installed app: the page itself is fetched fresh when there is a network and
// falls back to the cached copy without one; everything else (hashed scripts, icons, fonts) is served
// from the cache first. The worker starts only after the first visit has loaded its files, so while it
// installs it stores them itself: whatever the page links to, and the fonts (nice to have, not required).
const CACHE = 'divoka-kola-v3';

async function precache() {
  const cache = await caches.open(CACHE);
  const page = await fetch('./', { cache: 'reload' });
  if (!page.ok) throw new Error('page ' + page.status);
  const html = await page.clone().text();
  const links = [...html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]+)"[^>]*>/g)]
    .filter((m) => !m[0].includes('preconnect')).map((m) => new URL(m[1].replace(/&amp;/g, '&'), self.registration.scope).href);
  await cache.addAll(links.filter((u) => u.startsWith(self.location.origin)));
  await Promise.all(links.filter((u) => !u.startsWith(self.location.origin)).map(async (u) => {
    const css = await fetch(u);
    if (!css.ok) return;
    // one file serves several weights, and addAll refuses duplicates
    const files = new Set([...(await css.clone().text()).matchAll(/url\((https:[^)]+)\)/g)].map((m) => m[1]));
    await cache.put(u, css);
    await cache.addAll([...files]);
  }).map((p) => p.catch(() => {})));
  // the page goes in last, so it is never there without its files
  await cache.put('./', page);
}

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(precache()); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith('http')) return;
  const put = (res) => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  };
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(put).catch(() => caches.match(req, { ignoreVary: true }).then((r) => r || caches.match('./', { ignoreVary: true }))));
    return;
  }
  // the files are stored under a plain request, a page asks for them with an Origin header: not a difference
  e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then(put)));
});
