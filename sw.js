/* Service worker Absensi Natal 2026 — GKPS Tangerang
 *
 * - Halaman aplikasi (index.html): JARINGAN DULU. Bila online selalu memuat versi terbaru dari hosting,
 *   bila offline memakai salinan terakhir. Jadi perubahan HTML langsung sampai ke semua perangkat
 *   yang sudah memasang aplikasi, tanpa harus hapus cache.
 * - Ikon, logo, font: CACHE DULU lalu diperbarui di latar belakang.
 * - Firebase (database, login) TIDAK disentuh — selalu langsung ke server.
 *
 * Ubah VERSION setiap kali sw.js ini diubah.
 */
const VERSION = 'natal2026-v1';
const CACHE = 'natal2026-' + VERSION;
const PRECACHE = [
  './',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png',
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

// Halaman mengirim pesan ini saat pengguna menekan "Muat Ulang" di banner versi baru
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

const SCOPE_PATH = new URL('./', self.location).pathname;
// Halaman aplikasi = alamat folder (…/) atau …/index.html. Halaman HTML lain di folder yang sama disimpan terpisah.
const isAppPage = (url) => url.pathname === SCOPE_PATH || url.pathname === SCOPE_PATH + 'index.html';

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
    if (req.mode === 'navigate') { event.respondWith(networkFirstPage(req)); return; }
    if (url.pathname.endsWith('/sw.js')) return;
    event.respondWith(cacheFirst(req));
    return;
  }
  if (FONT_HOSTS.includes(url.hostname)) { event.respondWith(cacheFirst(req)); return; }
  // Lainnya (Firebase, Google login, dll.) langsung ke jaringan
});
