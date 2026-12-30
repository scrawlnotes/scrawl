// The web app's service worker: the app's own files are kept on the device, so that once opened it
// opens without a network, and a new build waits until the user reloads into it. The notes are not
// here; they are in the browser's own storage. Requests elsewhere (OneDrive) go on as they are.
// The build writes the version and the list of files in (see vite.config.ts).

const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = `scrawl-${VERSION}`;
const INSTALL_CONCURRENCY = 12;

let opened = null;
const openCache = () => (opened ??= caches.open(CACHE));

const expectsHtml = (path) => path === '/' || path.endsWith('.html');

/**
 * Whether a response is a real copy of `path`: HTTP 2xx, and HTML only for HTML paths.
 * Cloudflare's SPA fallback returns 200 text/html for missing hashed assets after a deploy, which
 * must never be accepted during install, copied from an older cache, or saved at runtime.
 */
function isValid(path, response) {
  if (!response || !response.ok) return false;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  const isHtml = type.includes('text/html');
  return expectsHtml(path) ? isHtml : !isHtml;
}

/**
 * A file from the network. The browser may keep the app's page in the place of a built file, for a
 * year (it was asked for as a new version went out): then it is asked for past what is kept.
 */
async function load(path, request) {
  const response = await fetch(request);
  return path.startsWith('/assets/') && response.ok && !isValid(path, response) ? fetch(request, { cache: 'reload' }) : response;
}

/**
 * Installs every file in `FILES` into `CACHE`, reusing unchanged content-hashed `/assets/*` files
 * from previous `scrawl-*` caches (only after verifying they are still valid and not HTML).
 * If even one file is missing, non-2xx, or unexpectedly HTML, installation aborts and drops the
 * partial cache so the previously active version keeps running untouched.
 */
async function installAll() {
  const cache = await openCache();
  const priorKeys = (await caches.keys()).filter((key) => key.startsWith('scrawl-') && key !== CACHE);
  const priorCaches = await Promise.all(priorKeys.map((key) => caches.open(key)));
  let cursor = 0;
  let firstError = null;

  const findReusable = async (file) => {
    // Only content-hashed `/assets/*` files are immutable across builds; `/` and public files always refresh.
    if (!file.startsWith('/assets/')) return null;
    for (const prev of priorCaches) {
      const hit = await prev.match(file);
      if (hit && isValid(file, hit)) return hit;
    }
    return null;
  };

  const installOne = async (file) => {
    const reused = await findReusable(file);
    if (reused) {
      await cache.put(file, reused.clone());
      return;
    }
    // The page is asked for as a browser asks for it: only then does Cloudflare put its Web
    // Analytics script in, so that an opening from the device is counted too.
    const request = file === '/' ? new Request(file, { headers: { Accept: 'text/html' } }) : file;
    const response = await load(file, request);
    if (!isValid(file, response)) {
      throw new Error(`Invalid asset for ${file}: status=${response.status} type=${response.headers.get('content-type') || 'none'}`);
    }
    await cache.put(file, response);
  };

  const worker = async () => {
    while (!firstError && cursor < FILES.length) {
      const file = FILES[cursor++];
      try {
        await installOne(file);
      } catch (error) {
        firstError ??= error;
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(INSTALL_CONCURRENCY, FILES.length) }, worker));
  if (firstError) {
    opened = null;
    await caches.delete(CACHE).catch(() => undefined);
    throw firstError;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(installAll());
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

// Every address of the app opens the app; its files come from the device, from the network only
// when they are not kept (and never caching HTML fallback responses under asset URLs).
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const key = request.mode === 'navigate' ? '/' : url.pathname;
  const cacheable = key.startsWith('/assets/') || key.startsWith('/icons/');
  event.respondWith(
    openCache().then((cache) =>
      cache.match(key).then((kept) => {
        if (kept && isValid(key, kept)) return kept;
        return load(key, request).then((response) => {
          if (cacheable && isValid(key, response)) void cache.put(key, response.clone()).catch(() => undefined);
          return response;
        });
      }),
    ),
  );
});
