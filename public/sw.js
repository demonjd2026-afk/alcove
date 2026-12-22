/*
 * Alcove's service worker: makes the app open with no network after one visit.
 *
 * It stores only this site's own files and only answers GET requests. It
 * never sees anyone's data — that lives in IndexedDB, which this file does
 * not touch.
 *
 *  - Pages: network first, so an online visit always gets the latest version;
 *    the saved copy is used only when the network fails.
 *  - /assets/*: cache first. Their names are content hashes, so a cached file
 *    can never be stale.
 *  - Everything else from this origin (fonts, icon, manifest): cached copy at
 *    once, refreshed in the background.
 */
const CACHE = 'alcove-shell-v2';

// Module scripts, the stylesheet and preloaded fonts are requested in CORS
// mode, so they carry an Origin header. A server that answers with
// "Vary: Origin" would make those requests miss copies saved without it.
// Every file here is static and same-origin, so Vary can be ignored safely.
const MATCH = { ignoreVary: true };

async function precacheShell() {
  const cache = await caches.open(CACHE);
  const page = await fetch('/', { cache: 'no-store' });
  const html = await page.clone().text();
  await cache.put('/', page);

  const urls = new Set(['/theme-init.js', '/manifest.webmanifest', '/icon.svg',
    '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png',
    '/fonts/instrument-serif-400.woff2', '/fonts/instrument-serif-400-italic.woff2']);
  for (const m of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) urls.add(m[1]);

  // Code split out of the main script is loaded later, on demand. Find those
  // files by name in the scripts already listed, so they are saved now too.
  for (const url of [...urls].filter((u) => u.endsWith('.js') && u.startsWith('/assets/'))) {
    const js = await (await fetch(url)).text();
    for (const m of js.matchAll(/["'`/]((?:assets\/)?[\w.-]+-[\w-]{8}\.js)["'`]/g)) {
      urls.add(m[1].startsWith('assets/') ? `/${m[1]}` : `/assets/${m[1]}`);
    }
  }
  await Promise.all([...urls].map((u) => cache.add(u).catch(() => undefined)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(CACHE);
        cache.put('/', fresh.clone());
        return fresh;
      } catch {
        return (await caches.match('/', MATCH)) ?? Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const hit = await caches.match(request, MATCH);
      if (hit) return hit;
      const fresh = await fetch(request);
      if (fresh.ok) (await caches.open(CACHE)).put(request, fresh.clone());
      return fresh;
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request, MATCH);
    const refresh = fetch(request).then((fresh) => {
      if (fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    }).catch(() => undefined);
    return hit ?? (await refresh) ?? Response.error();
  })());
});
