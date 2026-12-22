// Vite plugin: writes the site's pages. index.html is only a shell; home gets its cards and every
// asset gets a page of its own (`<name>/index.html`: title, description, share image, facts,
// sources), plus sitemap.xml. The dev server fills the same shell per request, so what a developer
// sees is what is published.

import type { Plugin } from 'vite';
import type { Media } from './media.ts';
import { itemsOf } from './src/item.ts';
import { assetPage, assetPages, homePage, type Site } from './src/page/pages.ts';
import { routeOf } from './src/route.ts';
import { viewOf } from './src/tier-toggle.ts';

const siteOf = (m: Media): Site => ({
  base: m.base,
  items: itemsOf(m.entries),
  neural: m.neural,
  factsOf: (name) => m.factsOf(name),
});

export function pagesPlugin(media: () => Promise<Media>): Plugin {
  let shell: string | null = null;
  return {
    name: 'ts23d-pages',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      async handler(html, ctx) {
        const site = siteOf(await media());
        // A build renders the shell once, with its script and style tags in; keep it for the rest.
        if (!ctx.server) shell = html;
        const url = new URL(ctx.originalUrl ?? site.base, 'http://localhost');
        const route = ctx.server ? routeOf(site.base, url) : null;
        const view =
          route?.view === 'asset' ? viewOf(route.name, route.tier, site.items, site.neural) : null;
        return view ? assetPage(html, site, view) : homePage(html, site);
      },
    },
    async generateBundle() {
      if (shell === null) throw new Error('index.html was not rendered before the asset pages');
      for (const [fileName, source] of assetPages(shell, siteOf(await media())))
        this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
