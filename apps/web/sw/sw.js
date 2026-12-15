// The web app's service worker: the app's own files are kept on the device, so that once opened it
// opens without a network, and a new build waits until the user reloads into it. The notes are not
// here; they are in the browser's own storage. Requests elsewhere (OneDrive) go on as they are.
// The build writes the version and the list of files in (see vite.config.ts).

const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `scrawl-${VERSION}`;

let opened = null;
const openCache = () => (opened ??= caches.open(CACHE));

// The page is asked for as a browser asks for it: only then does Cloudflare put its Web Analytics
// script in, so that an opening from the device is counted too.
self.addEventListener('install', (event) => {
  const requests = FILES.map((file) => (file === '/' ? new Request(file, { headers: { Accept: 'text/html' } }) : file));
  event.waitUntil(openCache().then((cache) => cache.addAll(requests)));
});

// The version taking over drops the files of the ones before. The page opening waits only for it
// to take over, not for those files to go, so that the first opening of a new version is not
// late; what is left, should the worker stop on the way, the next version drops.
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
  caches
    .keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('scrawl-') && key !== CACHE).map((key) => caches.delete(key))))
    .catch(() => undefined);
});

// The user chose to reload into the new version.
self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

// Every address of the app opens the app; precached shell files come from the device, and lazy
// chunks / fonts / help assets are fetched on demand and kept in this version's cache for offline use.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const key = request.mode === 'navigate' ? '/' : url.pathname;
  const cacheable = key.startsWith('/assets/') || key.startsWith('/icons/');
  event.respondWith(
    openCache().then((cache) =>
      cache.match(key).then(
        (kept) =>
          kept ??
          fetch(request).then((response) => {
            if (cacheable && response.ok) void cache.put(key, response.clone()).catch(() => undefined);
            return response;
          }),
      ),
    ),
  );
});
