// Installs the service worker and saves this page's files, so that even a first-time
// visitor can open the app again without internet.
export async function setUpOffline() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  try {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    await document.fonts.ready;
    const files = performance.getEntriesByType('resource')
      .map(({ name }) => new URL(name))
      .filter((url) => url.origin === window.location.origin && url.pathname.startsWith('/assets/'))
      .map((url) => url.pathname);
    const [cacheName] = await caches.keys().then((names) => (names.length ? names : ['krikbuzz-v1']));
    const cache = await caches.open(cacheName);
    await removeOldFiles(cache, files);
    await cache.addAll(['/', '/favicon.svg', '/manifest.webmanifest', '/theme.js', ...new Set(files)]);
  } catch (error) {
    console.warn('Offline mode is not available:', error);
  }
}

async function removeOldFiles(cache, files) {
  const saved = await cache.keys();
  await Promise.all(saved
    .filter(({ url }) => new URL(url).pathname.startsWith('/assets/') && !files.includes(new URL(url).pathname))
    .map((request) => cache.delete(request)));
}
