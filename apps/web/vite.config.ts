import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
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
 * of the app's critical shell files so it opens offline fast without precaching megabytes of lazy
 * chunks (pdfmake, xlsx, livekit, emojibase, 117 language modes, 68 help pages, legacy .woff).
 * Lazy assets are cached on demand in sw.js's fetch handler once visited.
 */
function serviceWorker(): Plugin {
  return {
    name: 'scrawl-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const publicDir = here('./public');
      // `_headers` is read by the host, not served: nothing to keep.
      const allNames = [...Object.keys(bundle).filter((name) => !name.endsWith('.map')), ...filesIn(publicDir).filter((name) => name !== '_headers')].sort();
      const hash = createHash('sha256');
      for (const name of allNames) {
        hash.update(name);
        const item = bundle[name];
        if (!item) hash.update(readFileSync(join(publicDir, name)));
        else hash.update(item.type === 'chunk' ? item.code : item.source);
      }

      // Walk only the critical boot graph: index.html entry + dynamic `start` boot chunk + their static imports & CSS.
      const critical = new Set<string>();
      const visitChunk = (fileName: string) => {
        if (critical.has(fileName)) return;
        const item = bundle[fileName];
        if (!item || item.type !== 'chunk') return;
        critical.add(fileName);
        for (const imported of item.imports) visitChunk(imported);
        const meta = (item as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata;
        if (meta?.importedCss) {
          for (const css of meta.importedCss) critical.add(css);
        }
      };
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue;
        // Include HTML entry chunks and the primary app boot chunk (`src/start.tsx`), not `/meet`.
        if (item.isEntry || item.facadeModuleId?.endsWith('/src/start.tsx') || item.facadeModuleId?.endsWith('\\src\\start.tsx')) {
          visitChunk(item.fileName);
        }
      }
      // Include primary latin/latin-ext woff2 fonts + phone.css (needed offline on mobile) + public icons/manifest.
      for (const name of allNames) {
        const item = bundle[name];
        if (!item) {
          critical.add(name);
          continue;
        }
        if (item.type === 'asset') {
          if (name.endsWith('.woff2') && /-(latin|latin-ext)-/.test(name)) critical.add(name);
          else if (name.endsWith('.css') && /phone/i.test(name)) critical.add(name);
        }
      }

      const files = ['/', ...[...critical].filter((name) => name !== 'index.html').sort().map((name) => `/${name}`)];
      const source = readFileSync(here('./sw/sw.js'), 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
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
