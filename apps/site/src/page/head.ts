// A page's metadata: title, description, canonical URL, the image a shared link shows, and
// schema.org data that only states what the page itself holds. No file is hosted (a GLB is compiled
// on the visitor's machine), so a 3DModel carries no contentUrl; its licence is stated only when
// the recipe is the whole source (model outputs and map data keep their own terms).

import { type Item, REPO, recipeUrl } from '../item.ts';
import type { MediaEntry } from '../media-types.ts';
import { assetPath } from '../route.ts';
import { Html, html } from './html.ts';
import { HOME_TITLE, pageTitle } from './titles.ts';

export const ORIGIN = 'https://developerz-ai.github.io';
const HOME_TEXT =
  'ts23d is a free, deterministic 3D asset generator: a coding agent writes TypeScript recipes that compile to game-ready GLB. Browse the assets, open one live, download its GLB.';

type Json = Readonly<Record<string, unknown>>;

interface Meta {
  readonly title: string;
  readonly description: string;
  readonly url: string;
  readonly image: { readonly media: MediaEntry; readonly alt: string } | null;
  readonly data: Json;
}

/** JSON inside a script element: `<` could close it, so it is written as an escape. */
const jsonLd = (data: Json): Html =>
  new Html(
    `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c')}</script>`,
  );

function head(m: Meta): Html {
  const hero = m.image?.media.hero;
  return html`<title>${m.title}</title>
    <meta name="description" content="${m.description}" />
    <meta name="robots" content="max-image-preview:large" />
    <link rel="canonical" href="${m.url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="ts23d" />
    <meta property="og:url" content="${m.url}" />
    <meta property="og:title" content="${m.title}" />
    <meta property="og:description" content="${m.description}" />
    ${
      hero &&
      html`<meta property="og:image" content="${ORIGIN}${hero}" />
    <meta property="og:image:width" content="1600" />
    <meta property="og:image:height" content="900" />
    <meta property="og:image:alt" content="${m.image?.alt}" />
    `
    }<meta name="twitter:card" content="summary_large_image" />
    ${jsonLd(m.data)}`;
}

/** At most `max` characters, cut at a word, for a description a search result can show whole. */
export function clip(text: string, max = 200): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:(–—-]+$/, '')}…`;
}

export const homeHead = (base: string, lead: Item | null): Html =>
  head({
    title: HOME_TITLE,
    description: HOME_TEXT,
    url: `${ORIGIN}${base}`,
    image: lead?.media ? { media: lead.media, alt: `Render of ${lead.title}` } : null,
    data: {
      '@type': 'SoftwareSourceCode',
      name: 'ts23d',
      description: HOME_TEXT,
      url: `${ORIGIN}${base}`,
      codeRepository: REPO,
      programmingLanguage: 'TypeScript',
      license: 'https://spdx.org/licenses/MIT.html',
    },
  });

/** `own` is true when the recipe alone makes the asset: no model outputs, no licensed data. */
export function assetHead(base: string, page: Item, shown: Item, own: boolean): Html {
  const url = `${ORIGIN}${assetPath(base, page.name)}`;
  const description = clip(shown.description);
  return head({
    title: pageTitle(shown),
    description,
    url,
    image: shown.media ? { media: shown.media, alt: `Render of ${shown.title}` } : null,
    data: {
      '@type': '3DModel',
      name: shown.title,
      description,
      url,
      ...(shown.media?.hero ? { image: `${ORIGIN}${shown.media.hero}` } : {}),
      ...(shown.tags.length ? { keywords: shown.tags.join(', ') } : {}),
      encodingFormat: 'model/gltf-binary',
      isAccessibleForFree: true,
      isBasedOn: recipeUrl(shown),
      ...(own ? { license: 'https://spdx.org/licenses/MIT.html' } : {}),
    },
  });
}

/** sitemap.xml over the site's own pages: home and one per card. */
export const sitemap = (base: string, items: readonly Item[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n${html`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[
    base,
    ...items.map((i) => assetPath(base, i.name)),
  ].map((path) => html`\n  <url><loc>${ORIGIN}${path}</loc></url>`)}\n</urlset>\n`}`;
