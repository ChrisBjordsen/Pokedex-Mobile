const APP_CACHE = 'poketracker-1025-app-v1';
const MEDIA_CACHE = 'poketracker-1025-media-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg'
];

const EXTERNAL_WARM_CACHE = [
  'https://cdn.tailwindcss.com',
  'https://pokeapi.co/api/v2/pokemon?limit=1025'
];

// Instalación: guardar archivos base
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(APP_CACHE);
      await cache.addAll(APP_SHELL);

      // Precarga en segundo plano de recursos externos (sin bloquear si alguno falla)
      const mediaCache = await caches.open(MEDIA_CACHE);
      await Promise.allSettled(
        EXTERNAL_WARM_CACHE.map((url) =>
          fetch(url).then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              return mediaCache.put(url, res.clone());
            }
          })
        )
      );
      self.skipWaiting();
    })()
  );
});

// Activación: limpiar versiones antiguas de caché
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== APP_CACHE && key !== MEDIA_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// Interceptar peticiones de red
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // No interceptar tráfico en tiempo real de Firebase
  if (
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('identitytoolkit.googleapis.com') ||
    url.hostname.includes('firebase')
  ) {
    return;
  }

  // Navegación HTML: red primero, caché si estás offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(APP_CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Sprites, fuentes y Tailwind CDN: caché primero, luego red
  const isMediaOrCDN =
    url.hostname === 'raw.githubusercontent.com' ||
    url.hostname === 'cdn.tailwindcss.com' ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';

  if (isMediaOrCDN) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(MEDIA_CACHE).then((c) => c.put(request, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // PokéAPI y archivos locales: red primero con respaldo en caché
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(APP_CACHE).then((c) => c.put(request, copy));
        }
        return res;
      })
      .catch(() => caches.match(request))
  );
});