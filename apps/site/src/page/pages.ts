// The static pages: index.html is the shell, and each page is that shell with its slots filled.
// Home gets the cards; an asset's page gets the asset (visible at once, without JavaScript) and
// drops the home view, so its text is about that asset alone.

import type { Item } from '../item.ts';
import type { MediaFacts, MediaNeural } from '../media-types.ts';
import { gridItems, type View, viewKey, viewOf } from '../tier-toggle.ts';
import { assetSlots } from './asset.ts';
import { assetHead, homeHead, sitemap } from './head.ts';
import { homeSlots } from './home.ts';
import type { Html } from './html.ts';
import { featured } from './lead.ts';

export interface Site {
  /** The site's root path, ending in `/`. */
  readonly base: string;
  readonly items: readonly Item[];
  readonly neural: Readonly<Record<string, readonly MediaNeural[]>>;
  readonly factsOf: (name: string) => MediaFacts | null;
}

/** Replace the one place `from` occurs; a shell that lost it (or has two) fails the build. */
function swap(page: string, from: string | RegExp, to: string): string {
  const found = typeof from === 'string' ? page.split(from).length - 1 : page.match(from)?.length;
  if (found !== 1) throw new Error(`index.html: expected one ${from}, found ${found ?? 0}`);
  return page.replace(from, () => to);
}

const HEAD = '<!--head-->';
const HOME = /<!--home-->[\s\S]*<!--\/home-->/g;
const slot = (name: string): RegExp =>
  new RegExp(`(?<=<([\\w-]+)\\b[^<>]*\\sdata-slot="${name}"[^<>]*>)[^<]*(?=</\\1>)`, 'g');

/** Put every slot's HTML into its `data-slot` element (empty, or holding placeholder text). */
export function fill(page: string, slots: Readonly<Record<string, Html>>): string {
  return Object.entries(slots).reduce(
    (out, [name, value]) => swap(out, slot(name), value.text),
    page,
  );
}

export const homePage = (shell: string, s: Site): string =>
  fill(
    swap(shell, HEAD, homeHead(s.base, featured(s.items)[0] ?? null).text),
    homeSlots(s.base, s.items, s.neural, s.factsOf),
  );

export function assetPage(shell: string, s: Site, v: View<Item>): string {
  const records = s.neural[v.item.folder]?.length ?? 0;
  const own = !(v.tier === 'models' && records) && !v.item.media?.data.length;
  let page = swap(shell, HEAD, assetHead(s.base, v.base, v.item, own).text);
  page = swap(page, HOME, '');
  page = swap(page, '<div data-view="home">', '<div data-view="home" hidden>');
  page = swap(
    page,
    '<article class="asset" data-view="asset" hidden',
    `<article class="asset" data-view="asset" data-filled="${viewKey(v)}"`,
  );
  return fill(page, assetSlots(v, s.factsOf(v.item.name), s));
}

/** Every page but home, by file name: one per asset with committed renders, and the sitemap. */
export function* assetPages(shell: string, s: Site): Generator<readonly [string, string]> {
  for (const { name } of s.items) {
    const v = viewOf(name, null, s.items, s.neural);
    if (v) yield [`${name}/index.html`, assetPage(shell, s, v)];
  }
  yield ['sitemap.xml', sitemap(s.base, gridItems(s.items))];
}
