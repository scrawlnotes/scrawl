import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Every file under `dir`, as a path from it. */
function filesIn(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path, root) : [relative(root, path).split('\\').join('/')];
  });
}

/**
 * The web app's service worker (`sw/sw.js`), written into the build with its version and the list
 * of the app's files, so that every screen works completely offline and never fetches stale hashed
 * chunks after a new deploy. Legacy `.woff` fallbacks are excluded since every browser supporting
 * Service Workers and OPFS uses `.woff2`.
 */
function serviceWorker(): Plugin {
  return {
    name: 'scrawl-service-worker',
    apply: 'build',
    writeBundle(options) {
      const outDir = options.dir ?? here('./dist');
      // Built from files actually written to `outDir` so Vite-stripped empty CSS chunks (e.g. `phone-*.js`) never enter FILES.
      // `_headers` is read by the host, not served, and `.well-known` by Apple; `.woff` is an unused fallback beside `.woff2`.
      const names = filesIn(outDir)
        .filter((name) => name !== 'sw.js' && name !== '_headers' && !name.startsWith('.well-known') && !name.endsWith('.map') && !name.endsWith('.woff'))
        .sort();
      const worker = readFileSync(here('./sw/sw.js'), 'utf8');
      // The worker's own code counts too: changed alone, it would install into the cache of the version running.
      const hash = createHash('sha256').update(worker);
      for (const name of names) {
        hash.update(name);
        hash.update(readFileSync(join(outDir, name)));
      }
      const files = ['/', ...names.filter((name) => name !== 'index.html').map((name) => `/${name}`)];
      for (const file of files) {
        const onDisk = join(outDir, file === '/' ? 'index.html' : file.slice(1));
        if (!existsSync(onDisk) || !statSync(onDisk).isFile()) {
          throw new Error(`Service worker precache lists missing file: ${file}`);
        }
      }
      const source = worker
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files));
      writeFileSync(join(outDir, 'sw.js'), source);
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  // The app's version, the desktop app's: the web is built from the same code and shows it in Settings › About,
  // with when it was built, which for the web is when it went out.
  define: {
    __APP_VERSION__: JSON.stringify(JSON.parse(readFileSync(here('../desktop/package.json'), 'utf8')).version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  // The desktop shell expects 5173; a preview that cannot have it passes another port in PORT.
  server: { port: Number(process.env.PORT) || 5173, strictPort: true },
  // Loaded only when a note goes out as a PDF or a collection to or from Excel: bundled as dev starts,
  // not found the first time, when dev stops and reloads every page open on it.
  optimizeDeps: { include: ['pdfmake/build/pdfmake', 'xlsx'] },
});
