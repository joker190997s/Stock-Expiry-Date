/* Stock Expiry PWA service worker
 * v2 — fixes "installed but the app will not open":
 *   - v1 cached the start URL as a *redirected* response (e.g. "/" -> "/index.html", http -> https).
 *     Chrome refuses to answer a navigation with a redirected response (net::ERR_FAILED), so the
 *     installed app showed an error instead of opening. Redirected responses are now rebuilt as clean ones.
 *   - Page loads are network-first (always fresh) with the cached copy as offline fallback.
 *   - The worker can never answer with "nothing": there is always a fallback page.
 */
const VERSION = 'v6';
const CACHE = 'stock-expiry-pwa-' + VERSION;
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './cloud.js'
];
const NAV_TIMEOUT_MS = 6000;
const OFFLINE_HTML =
  '<!doctype html><html lang="th"><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"><title>ออฟไลน์</title>' +
  '<body style="font-family:system-ui,sans-serif;padding:32px;line-height:1.6">' +
  '<h2>ยังเปิดแอปไม่ได้</h2>' +
  '<p>ไม่พบข้อมูลที่บันทึกไว้ในเครื่อง กรุณาเชื่อมต่ออินเทอร์เน็ตแล้วเปิดแอปอีกครั้ง</p></body></html>';

/* A redirected Response cannot be used to answer a navigation. Rebuild it as a normal one. */
async function clean(res) {
  if (!res.redirected) return res;
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // one failing file must not abort the whole install
    await Promise.all(CORE.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (res.ok) await cache.put(url, await clean(res));
      } catch (_) { /* ignore: will be cached on first use */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('stock-expiry-pwa-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function navigate(req) {
  const cache = await caches.open(CACHE);
  const scopePath = new URL(self.registration.scope).pathname;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), NAV_TIMEOUT_MS);
  try {
    const res = await fetch(req.url, { cache: 'no-cache', signal: ctrl.signal }); // follows redirects
    clearTimeout(timer);
    if (res.ok) {
      const out = await clean(res);
      const p = new URL(req.url).pathname;
      if (p === scopePath || p === scopePath + 'index.html') cache.put('./index.html', out.clone()).catch(() => {});
      return out;
    }
  } catch (_) { clearTimeout(timer); }
  const hit = (await cache.match('./index.html', { ignoreSearch: true })) || (await cache.match('./', { ignoreSearch: true }));
  return hit || new Response(OFFLINE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function asset(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const net = fetch(req).then(async (res) => {
    if (!(res.ok && res.type === 'basic')) return res;
    const out = await clean(res);
    cache.put(req, out.clone()).catch(() => {});
    return out;
  });
  if (hit) { net.catch(() => {}); return hit; } // stale-while-revalidate
  try { return await net; } catch (_) { return new Response('', { status: 504, statusText: 'Offline' }); }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(req.mode === 'navigate' ? navigate(req) : asset(req));
});
