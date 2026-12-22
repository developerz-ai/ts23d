// Vite plugin: the committed outputs under `recipes/<folder>/out/<asset>/` as the page sees them.
// `virtual:ts23d-media` is the light card data (so the gallery needs no compile), everything else
// is files under `media/`: renders, facts.json per asset, WAVs, and the committed model outputs
// (`media/neural/<folder>/<key>/`) the compile worker builds a model tier from.

import { extname } from 'node:path';
import type { Plugin } from 'vite';
import type { Media } from './media.ts';

const ID = 'virtual:ts23d-media';
const RESOLVED = `\0${ID}`;
const TYPES: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.wav': 'audio/wav',
  '.json': 'application/json',
};

/** `media()` is the site's one `Media`, ready once the config is resolved. */
export function mediaPlugin(media: () => Promise<Media>): Plugin {
  let loaded = false;
  return {
    name: 'ts23d-media',
    resolveId: (id) => (id === ID ? RESOLVED : null),
    async load(id) {
      if (id !== RESOLVED) return null;
      const m = await media();
      // Asked again in a dev session: a watched manifest changed, so scan the outputs again.
      if (loaded) await m.load();
      loaded = true;
      for (const file of m.manifests) this.addWatchFile(file);
      return [
        `export const MEDIA = ${JSON.stringify(m.entries)};`,
        `export const NEURAL = ${JSON.stringify(m.neural)};`,
        `export const UNRENDERED = ${JSON.stringify(m.unrendered)};`,
      ].join('\n');
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = /\/(media\/[\w./-]+)$/.exec((req.url ?? '').split('?')[0] ?? '')?.[1];
        if (!path) return next();
        media().then((m) => {
          const bytes = m.files.get(path)?.();
          if (!bytes) return next();
          res.setHeader('content-type', TYPES[extname(path)] ?? 'application/octet-stream');
          res.end(bytes);
        }, next);
      });
    },
    async generateBundle() {
      for (const [fileName, read] of (await media()).files) {
        const source = read();
        if (source) this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}
