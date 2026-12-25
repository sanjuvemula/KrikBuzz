// Opens the app with no internet, and shows wicket notifications.
const CACHE = 'krikbuzz-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Live data is never answered from the cache: an old score must not look new.
  if (request.method !== 'GET' || url.origin !== location.origin || /^\/(api|ws)\b/.test(url.pathname)) return;

  if (request.mode === 'navigate') event.respondWith(newestPage(request));
  else event.respondWith(cachedFile(request));
});

const PATIENCE_MS = 2500;

// The page: from the network if possible, so fans get new versions at once. If that fails or
// takes too long, the saved page opens with its last score and connects by itself.
async function newestPage(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match('/');
  const fresh = fetch(request).then(async (response) => {
    if (response.ok) await cache.put('/', response.clone());
    return response.ok || !saved ? response : saved;
  });
  if (!saved) return fresh;
  const slow = new Promise((resolve) => { setTimeout(() => resolve(saved.clone()), PATIENCE_MS); });
  return Promise.race([fresh.catch(() => saved), slow]);
}

// Scripts, styles and fonts have a new name whenever they change, so a saved copy is fine.
async function cachedFile(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('push', (event) => {
  const { title, body } = event.data.json();
  // The same tag means a new wicket replaces the old one instead of piling up.
  event.waitUntil(self.registration.showNotification(title, {
    body, tag: 'wicket', renotify: true, icon: '/icon-192.png', badge: '/icon-192.png',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' })
    .then(([open]) => (open ? open.focus() : self.clients.openWindow('/'))));
});
