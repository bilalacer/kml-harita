/*
 * KML Harita — çevrimdışı çalışma
 * - Uygulama dosyaları ve kütüphaneler telefonda saklanır, internet yokken de açılır.
 * - index.html önce internetten istenir (güncellemeler hemen gelsin), yoksa saklanan kullanılır.
 * - Gezilen uydu karoları saklanır (en fazla KARO_SINIRI adet); daha önce bakılan yerler çekim yokken de görünür.
 * - TKGM sorguları hiçbir zaman saklanmaz.
 */
const SURUM = 'kml-harita-v3';
const UYGULAMA = SURUM + '-uygulama';
const KAROLAR = 'kml-harita-karolar-v2';   // eski (bozuk karo içerebilen) depo silinir
const KARO_SINIRI = 1500;

const DOSYALAR = [
  './', './index.html', './manifest.json', './icon-180.png', './icon-192.png', './icon-512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/@tmcw/togeojson@5.8.1/dist/togeojson.umd.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(UYGULAMA).then(c => c.addAll(DOSYALAR)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(adlar => Promise.all(adlar.filter(a => a !== UYGULAMA && a !== KAROLAR).map(a => caches.delete(a))))
      .then(() => self.clients.claim())
  );
});

async function karoSiniri() {
  const c = await caches.open(KAROLAR);
  const anahtarlar = await c.keys();
  for (let i = 0; i < anahtarlar.length - KARO_SINIRI; i++) await c.delete(anahtarlar[i]);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // TKGM: her zaman internetten, asla saklama
  if (url.hostname.endsWith('tkgm.gov.tr') || url.pathname.endsWith('.php')) return;

  // Uydu karoları: önce internet (bozuk ya da eski karo kalmasın), internet yoksa saklanan
  if (url.hostname.endsWith('google.com') && url.pathname.startsWith('/vt')) {
    const anahtar = req.url.replace(/&_r=\d+$/, '');   // yeniden deneme eki aynı karoyu bozmasın
    e.respondWith(
      fetch(req)
        .then(yanit => {
          if (yanit.ok || yanit.type === 'opaque') {
            const kopya = yanit.clone();
            caches.open(KAROLAR).then(c => c.put(anahtar, kopya)).then(karoSiniri);
          }
          return yanit;
        })
        .catch(async () => (await caches.match(anahtar)) || Response.error())
    );
    return;
  }

  // Sayfanın kendisi: önce internet, yoksa saklanan
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then(yanit => {
          const kopya = yanit.clone();
          if (yanit.ok) caches.open(UYGULAMA).then(c => c.put('./index.html', kopya));
          return yanit;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Diğer uygulama dosyaları ve kütüphaneler: önce saklanan
  e.respondWith(caches.match(req).then(k => k || fetch(req)));
});
