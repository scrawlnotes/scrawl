import { describe, expect, it } from 'vitest';
import swTemplate from '../sw/sw.js?raw';
import { installChunkErrorListener, isChunkError, LazyBoundary, subscribeChunkError } from './LazyBoundary';

type Listener = (event: unknown) => void;

class MemoryCache {
  readonly entries = new Map<string, Response>();

  private keyOf(req: RequestInfo | URL): string {
    if (typeof req === 'string') return req;
    const url = req instanceof URL ? req.href : req.url;
    return url.startsWith('http') ? new URL(url).pathname : url;
  }

  async match(req: RequestInfo | URL): Promise<Response | undefined> {
    return this.entries.get(this.keyOf(req))?.clone();
  }

  async put(req: RequestInfo | URL, response: Response): Promise<void> {
    this.entries.set(this.keyOf(req), response.clone());
  }
}

class MemoryCaches {
  readonly stores = new Map<string, MemoryCache>();

  async open(name: string): Promise<MemoryCache> {
    let store = this.stores.get(name);
    if (!store) {
      store = new MemoryCache();
      this.stores.set(name, store);
    }
    return store;
  }

  async keys(): Promise<string[]> {
    return [...this.stores.keys()];
  }

  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name);
  }
}

const ORIGIN = 'https://app.scrawlnotes.com';

const pathOf = (input: RequestInfo | URL): string => {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return new URL(raw, ORIGIN).pathname;
};

class SwRequest extends Request {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(typeof input === 'string' ? new URL(input, ORIGIN) : input, init);
  }
}

function loadSw(version: string, files: string[], caches: MemoryCaches, fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const listeners: Record<string, Listener> = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: Listener) => {
      listeners[type] = listener;
    },
    skipWaiting: () => undefined,
    clients: { claim: () => Promise.resolve() },
  };
  const source = swTemplate.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files));
  new Function('self', 'caches', 'fetch', 'Request', 'URL', source)(self, caches, fetcher, SwRequest, URL);

  const install = async () => {
    let work: Promise<unknown> = Promise.resolve();
    listeners.install!({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  };

  const request = async (path: string, mode: RequestMode = 'cors'): Promise<Response> => {
    let out: Promise<Response> | null = null;
    listeners.fetch!({
      request: { method: 'GET', url: `${ORIGIN}${path}`, mode },
      respondWith: (promise: Promise<Response>) => {
        out = promise;
      },
    });
    return await out!;
  };

  return { install, request };
}

const ok = (body: string, contentType: string) => new Response(body, { status: 200, headers: { 'Content-Type': contentType } });

describe('service worker (sw.js)', () => {
  it('reuses valid unchanged hashed assets from prior caches and refreshes non-hashed files', async () => {
    const caches = new MemoryCaches();
    const prior = await caches.open('scrawl-v1');
    await prior.put('/', ok('<html>v1</html>', 'text/html; charset=utf-8'));
    await prior.put('/assets/same-111.js', ok('export const a = 1;', 'application/javascript'));
    await prior.put('/manifest.webmanifest', ok('{"v":1}', 'application/manifest+json'));

    const fetched: string[] = [];
    const fetcher = async (input: RequestInfo | URL) => {
      const path = pathOf(input);
      fetched.push(path);
      if (path === '/') return ok('<html>v2</html>', 'text/html; charset=utf-8');
      if (path === '/manifest.webmanifest') return ok('{"v":2}', 'application/manifest+json');
      if (path === '/assets/new-222.js') return ok('export const b = 2;', 'application/javascript');
      return new Response('missing', { status: 404 });
    };

    const sw = loadSw('v2', ['/', '/manifest.webmanifest', '/assets/same-111.js', '/assets/new-222.js'], caches, fetcher);
    await sw.install();

    expect(fetched.sort()).toEqual(['/', '/assets/new-222.js', '/manifest.webmanifest']);
    const next = await caches.open('scrawl-v2');
    expect(await (await next.match('/assets/same-111.js'))?.text()).toBe('export const a = 1;');
    expect(await (await next.match('/'))?.text()).toBe('<html>v2</html>');
  });

  it('refuses to copy a poisoned HTML asset from an older cache and fetches a valid copy instead', async () => {
    const caches = new MemoryCaches();
    const prior = await caches.open('scrawl-v1');
    await prior.put('/assets/same-111.js', ok('<!doctype html><body>SPA</body>', 'text/html; charset=utf-8'));

    const fetched: string[] = [];
    const fetcher = async (input: RequestInfo | URL) => {
      const path = pathOf(input);
      fetched.push(path);
      if (path === '/') return ok('<html>v2</html>', 'text/html; charset=utf-8');
      if (path === '/assets/same-111.js') return ok('export const fixed = true;', 'application/javascript');
      return new Response('missing', { status: 404 });
    };

    const sw = loadSw('v2', ['/', '/assets/same-111.js'], caches, fetcher);
    await sw.install();

    expect(fetched).toContain('/assets/same-111.js');
    const next = await caches.open('scrawl-v2');
    expect(await (await next.match('/assets/same-111.js'))?.text()).toBe('export const fixed = true;');
  });

  it('aborts installation and drops partial cache if any asset returns SPA HTML fallback or 404', async () => {
    const caches = new MemoryCaches();
    const prior = await caches.open('scrawl-v1');
    await prior.put('/', ok('<html>v1</html>', 'text/html'));

    const fetcher = async (input: RequestInfo | URL) => {
      const path = pathOf(input);
      if (path === '/') return ok('<html>v2</html>', 'text/html; charset=utf-8');
      if (path === '/assets/ok-1.js') return ok('export const ok = 1;', 'application/javascript');
      // Cloudflare SPA fallback: 200 OK text/html for a missing hashed JS chunk!
      if (path === '/assets/gone-2.js') return ok('<!doctype html><html>fallback</html>', 'text/html; charset=utf-8');
      return new Response('not found', { status: 404 });
    };

    const sw = loadSw('v2', ['/', '/assets/ok-1.js', '/assets/gone-2.js'], caches, fetcher);
    await expect(sw.install()).rejects.toThrow(/Invalid asset/);
    expect(caches.stores.has('scrawl-v2')).toBe(false);
    expect(caches.stores.has('scrawl-v1')).toBe(true);
  });

  it('asks again, past what the browser keeps, for a file it keeps the page in place of', async () => {
    const caches = new MemoryCaches();
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (pathOf(input) === '/') return ok('<html>v2</html>', 'text/html; charset=utf-8');
      return init?.cache === 'reload' ? ok('export const a = 1;', 'application/javascript') : ok('<!doctype html><html>kept</html>', 'text/html; charset=utf-8');
    };

    const sw = loadSw('v2', ['/', '/assets/a-1.js'], caches, fetcher);
    await sw.install();
    expect(await (await (await caches.open('scrawl-v2')).match('/assets/a-1.js'))?.text()).toBe('export const a = 1;');
    expect(await (await sw.request('/assets/b-2.js')).text()).toBe('export const a = 1;');
  });

  it('never caches a 200 text/html SPA fallback response during runtime fetch of an asset', async () => {
    const caches = new MemoryCaches();
    const fetcher = async () => ok('<!doctype html><html>SPA fallback</html>', 'text/html; charset=utf-8');
    const sw = loadSw('v2', [], caches, fetcher);

    const response = await sw.request('/assets/old-chunk-xyz.js');
    expect(response.status).toBe(200);
    const cache = await caches.open('scrawl-v2');
    expect(await cache.match('/assets/old-chunk-xyz.js')).toBeUndefined();
  });
});

describe('isChunkError & vite:preloadError', () => {
  it('recognizes stale/missing chunk errors across browsers and ignores unrelated errors', () => {
    expect(isChunkError(new TypeError('Failed to fetch dynamically imported module: https://app.scrawlnotes.com/assets/Help-123.js'))).toBe(true);
    expect(isChunkError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkError(new Error('Unable to preload CSS for /assets/Fields-123.css'))).toBe(true);
    expect(isChunkError(new Error('Refused to execute script because of strict MIME type checking'))).toBe(true);
    expect(isChunkError(new Error('Cannot read properties of undefined'))).toBe(false);
  });

  it('does not preventDefault vite:preloadError so __vitePreload re-throws the real chunk error to LazyBoundary', async () => {
    // Minimal window stub for Node vitest environment mirroring Vite's compiled __vitePreload helper.
    const listeners = new Map<string, ((event: Event) => void)[]>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window: unknown }).window = {
      addEventListener: (type: string, fn: (event: Event) => void) => {
        const list = listeners.get(type) ?? [];
        list.push(fn);
        listeners.set(type, list);
      },
      dispatchEvent: (event: Event) => {
        for (const fn of listeners.get(event.type) ?? []) fn(event);
        return !event.defaultPrevented;
      },
      location: { reload: () => undefined },
    };
    let reported = 0;
    const off = subscribeChunkError(() => reported++);
    try {
      installChunkErrorListener();
      // Exact behavior of Vite's compiled __vitePreload catch handler:
      const vitePreloadCatch = (err: unknown) => {
        const event = new Event('vite:preloadError', { cancelable: true }) as Event & { payload?: unknown };
        event.payload = err;
        (globalThis as unknown as { window: { dispatchEvent: (e: Event) => boolean } }).window.dispatchEvent(event);
        if (!event.defaultPrevented) throw err;
      };
      const missingErr = new TypeError('Failed to fetch dynamically imported module: https://app.scrawlnotes.com/assets/Help-missing.js');
      let caught: unknown = null;
      await Promise.reject(missingErr)
        .catch(vitePreloadCatch)
        .then((mod) => (mod as unknown as { Help: unknown }).Help)
        .catch((err) => {
          caught = err;
        });

      expect(reported).toBe(1);
      // Must propagate the real chunk error (NOT TypeError reading property of undefined).
      expect(caught).toBe(missingErr);
      expect(LazyBoundary.getDerivedStateFromError(caught)).toEqual({ chunkFailed: true, fatal: null });
    } finally {
      off();
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
