const CACHE_KEY = '1.0.6';
const CACHE_KEY_OLD = ['1.0.1', '1.0.2', '1.0.3', '1.0.4', '1.0.5'];
const urlsToCache = [];

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(CACHE_KEY).then((cache) => cache.addAll(urlsToCache)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then((cacheNames) => Promise.all(cacheNames.filter((cacheName) => CACHE_KEY_OLD.includes(cacheName)).map((cacheName) => caches.delete(cacheName)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);
    if (
        url.origin !== self.location.origin ||
        e.request.method !== 'GET' ||
        e.request.cache === 'no-store' ||
        e.request.headers.has('Range') ||
        url.pathname === '/index.txt' ||
        url.pathname === '/index.txt/' ||
        url.pathname.startsWith('/_server-islands/')
    ) {
        return;
    }

    const cache = caches.open(CACHE_KEY).catch(() => undefined);
    const cacheResponse = cache.then((cache) => cache?.match(e.request)).catch(() => undefined);
    const fetchedResponse = fetch(e.request);

    // Keep the background cache update alive even when a cached response is returned.
    e.waitUntil(fetchedResponse.then(async (networkResponse) => {
        if (!networkResponse.ok || networkResponse.status === 206 || /\b(?:no-store|private)\b/i.test(networkResponse.headers.get('Cache-Control') || '')) {
            return;
        }

        const response = networkResponse.clone();
        await (await cache)?.put(e.request, response);
    }).catch((error) => {
        console.warn('Cache update failed:', error);
    }));

    e.respondWith(cacheResponse.then((response) => response || fetchedResponse));
});
