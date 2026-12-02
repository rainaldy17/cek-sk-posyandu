// Service worker Cek SK Posyandu.
// NAIKKAN VERSION setiap rilis supaya pengguna mendapat banner "Versi baru tersedia".
const VERSION = 'v1.0.0';
const CACHE = 'ceksk-' + VERSION;

// Aset inti: di-cache saat instal supaya aplikasi langsung bisa offline.
const INTI = [
  './', 'index.html', 'styles.css', 'app.js', 'reader.js', 'rules.js', 'wilayah.json', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'vendor/fonts/plus-jakarta-sans-latin-400-normal.woff2', 'vendor/fonts/plus-jakarta-sans-latin-600-normal.woff2',
  'vendor/fonts/plus-jakarta-sans-latin-700-normal.woff2', 'vendor/fonts/plus-jakarta-sans-latin-800-normal.woff2',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/mammoth.browser.min.js',
  'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js',
  'vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js',
  'vendor/lang/ind.traineddata.gz',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(INTI.map(u => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('ceksk-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // tidak ada permintaan ke pihak lain yang ditangani
  const isHalaman = req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname === new URL('./', self.registration.scope).pathname;
  e.respondWith(isHalaman ? networkFirst(req) : cacheFirst(req));
});

async function networkFirst(req) {
  const c = await caches.open(CACHE);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) c.put('index.html', res.clone());
    return res;
  } catch {
    return (await c.match('index.html')) || (await c.match('./')) || Response.error();
  }
}

async function cacheFirst(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === 'basic') c.put(req, res.clone());
  return res;
}
