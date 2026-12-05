/* Service worker Absensi Natal 2026 — GKPS Tangerang
 *
 * - Halaman aplikasi (index.html): SALINAN DI PERANGKAT DULU, supaya aplikasi terbuka seketika.
 *   Sambil berjalan, versi di hosting dicek di latar belakang. Bila berbeda, salinan diganti dan
 *   halaman menampilkan banner "Versi aplikasi baru tersedia → Muat Ulang".
 *   Pembukaan pertama (belum ada salinan) tetap mengambil dari jaringan.
 * - Ikon, logo, font: CACHE DULU lalu diperbarui di latar belakang.
 * - Firebase (database, login) TIDAK disentuh — selalu langsung ke server.
 *
 * Ubah VERSION setiap kali sw.js ini diubah.
 */
const VERSION = 'natal2026-v3';
const CACHE = 'natal2026-' + VERSION;
const PRECACHE = [
  './',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'apple-touch-icon.png',
  'favicon-32.png',
  'LOGO-GKPS-ASLI-1.png',
  'logo-tema-gkps.jpg'
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Satu per satu: file yang tidak ada (mis. logo belum di-upload) tidak menggagalkan pemasangan
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (res.ok) await cache.put(url, res);
      } catch (e) { /* abaikan */ }
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('natal2026-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

const UPDATE_MARK = '__natal2026_app_updated__';
const notifyClients = async () => {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  list.forEach(c => c.postMessage({ type: 'APP_UPDATED' }));
};

self.addEventListener('message', (event) => {
  // "Muat Ulang" di banner: sw.js baru langsung aktif
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  // Halaman baru selesai dimuat: apakah sudah ada versi baru yang terunduh?
  if (event.data === 'ASK_UPDATE') {
    event.waitUntil(caches.open(CACHE).then(c => c.match(UPDATE_MARK)).then(hit => {
      if (hit && event.source) event.source.postMessage({ type: 'APP_UPDATED' });
    }));
  }
});

const SCOPE_PATH = new URL('./', self.location).pathname;
// Halaman aplikasi = alamat folder (…/) atau …/index.html. Halaman HTML lain di folder yang sama disimpan terpisah.
const isAppPage = (url) => url.pathname === SCOPE_PATH || url.pathname === SCOPE_PATH + 'index.html';

// Bandingkan isi dua versi halaman (sidik SHA-256)
const digest = async (res) => {
  const buf = await crypto.subtle.digest('SHA-256', await res.arrayBuffer());
  return Array.from(new Uint8Array(buf)).join(',');
};

// Ambil versi terbaru di latar belakang. 'no-cache' memakai ETag, jadi bila belum berubah server
// cukup menjawab 304 tanpa mengirim ulang 2 MB.
const revalidatePage = async (key, cachedCopy) => {
  try {
    const cache = await caches.open(CACHE);
    const res = await fetch(new URL(key, self.location).href, { cache: 'no-cache' });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return;
    if ((await digest(res.clone())) === (await digest(cachedCopy))) return;
    await cache.put(key, res);
    if (key === './') {
      await cache.put(UPDATE_MARK, new Response('1'));
      await notifyClients();
    }
  } catch (e) { /* offline / sinyal hilang: coba lagi saat dibuka berikutnya */ }
};

const cacheFirstPage = async (event) => {
  const request = event.request;
  const cache = await caches.open(CACHE);
  const url = new URL(request.url);
  const key = isAppPage(url) ? './' : url.origin + url.pathname;
  const cached = await cache.match(key);
  if (!cached) return networkFirstPage(request);
  if (key === './') await cache.delete(UPDATE_MARK); // yang ditampilkan sekarang = salinan terbaru
  event.waitUntil(revalidatePage(key, cached.clone()));
  return cached;
};

const networkFirstPage = async (request) => {
  const cache = await caches.open(CACHE);
  const url = new URL(request.url);
  const key = isAppPage(url) ? './' : url.origin + url.pathname;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000); // sinyal lemah: jangan menunggu terlalu lama
    const res = await fetch(request, { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(timer);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (e) {
    return (await cache.match(key)) || (await cache.match(request, { ignoreSearch: true })) ||
      new Response('<h1 style="font-family:sans-serif">Offline</h1><p style="font-family:sans-serif">Aplikasi belum tersimpan di perangkat ini. Buka sekali saat online.</p>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
};

const cacheFirst = async (request) => {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: request.mode !== 'cors' });
  const refresh = fetch(request).then(res => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  return hit || (await refresh) || Response.error();
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    if (req.mode === 'navigate') { event.respondWith(cacheFirstPage(event)); return; }
    if (url.pathname.endsWith('/sw.js')) return;
    event.respondWith(cacheFirst(req));
    return;
  }
  if (FONT_HOSTS.includes(url.hostname)) { event.respondWith(cacheFirst(req)); return; }
  // Lainnya (Firebase, Google login, dll.) langsung ke jaringan
});
