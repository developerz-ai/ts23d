// GitHub Pages build of the demo. Recipes and the site import `@developerz.ai/ts23d` straight from
// ../../src, so the library compiles client-side as-is. Only PNG decoding touches node:zlib, and a few
// corners the site never calls touch node:fs, node:path and node:os; stubs keep those imports
// resolvable (the dev server refuses them otherwise). `mediaPlugin` publishes the committed
// renders (recipes/<folder>/out/<asset>/) so the gallery grid needs no compile; `pagesPlugin`
// writes the home page and one page per asset from them.

import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { Media } from './media.ts';
import { mediaPlugin } from './media-plugin.ts';
import { pagesPlugin } from './pages-plugin.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const lib = fileURLToPath(new URL('../../src', import.meta.url));
const zlibStub = fileURLToPath(new URL('./src/shims/zlib.ts', import.meta.url));
const nodeStub = fileURLToPath(new URL('./src/shims/node.ts', import.meta.url));

/** Both plugins read one `Media`. */
function site(): Plugin[] {
  let ready: Promise<Media> = Promise.reject(new Error('the Vite config is not resolved'));
  ready.catch(() => undefined);
  const media = (): Promise<Media> => ready;
  return [
    {
      name: 'ts23d-site',
      // Started here, not at the first module that asks: encoding runs beside the bundling, and
      // spawning image tools from a process whose heap is still small is far cheaper.
      configResolved({ base, cacheDir, command }) {
        const m = new Media(join(root, 'recipes'), base, command === 'build' ? cacheDir : null);
        ready = m.load().then(() => m);
      },
    },
    mediaPlugin(media),
    pagesPlugin(media),
  ];
}

export default defineConfig({
  base: '/ts23d/',
  plugins: [site()],
  resolve: {
    alias: [
      { find: /^@developerz\.ai\/ts23d$/, replacement: `${lib}/index.ts` },
      { find: /^node:zlib$/, replacement: zlibStub },
      { find: /^node:(fs|path|os)$/, replacement: nodeStub },
      { find: /^@developerz\.ai\/ts23d\/(.+)$/, replacement: `${lib}/$1/index.ts` },
    ],
  },
  server: { fs: { allow: ['../..'] } },
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 800 },
});
