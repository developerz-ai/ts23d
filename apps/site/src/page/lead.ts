// The home page's stage: which assets it shows, the still render everybody sees first, and the
// label that says what it is.

import { formatCount } from '../count.ts';
import type { Item } from '../item.ts';
import { assetPath } from '../route.ts';
import { EMPTY, type Html, html } from './html.ts';

/**
 * The assets the home page's stage shows, in turn, the first as its still render. All of them are
 * code from end to end (no model outputs), because that is what the headline beside them says and
 * a live one then fetches nothing but its recipe.
 */
export const FEATURED: readonly string[] = [
  'roadster_v10',
  'tiger_1',
  'great_white',
  'loco_440',
  'dropship',
  'king_cobra',
  'eiffel_tower',
  'bluefin_tuna',
  'city_block',
  'mountain_range',
];

export const featured = (items: readonly Item[]): Item[] =>
  FEATURED.flatMap((n) => items.find((i) => i.name === n) ?? []);

/** The label on the stage: what it shows, and the way in. */
export function leadLabel(base: string, item: Item, lod = 0): Html {
  const tris = item.media?.triangles[lod];
  return html`<a class="showcase-label" href="${assetPath(base, item.name)}"><span class="label-k">Now showing</span><strong>${item.title}</strong><span class="label-meta">${item.category}${
    tris !== undefined && ` · ${formatCount(tris)} tris at LOD${lod}`
  }</span><span class="label-go" aria-hidden="true">Open →</span></a>`;
}

/** The beauty render shown until a live model lands. */
export const heroImage = (item: Item): Html =>
  item.media?.hero
    ? html`<img src="${item.media.hero}" srcset="${item.media.card} 800w, ${item.media.hero} 1600w" sizes="(min-width: 980px) 65vw, 100vw" width="1600" height="900" alt="Render of ${item.title}" fetchpriority="high" />`
    : EMPTY;
