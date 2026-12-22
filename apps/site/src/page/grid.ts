// The gallery's cards and category chips as HTML, for the build and for a redraw in the browser.

import { BLURB, CATEGORIES } from '../categories.ts';
import { creditLine } from '../credits-panel.ts';
import type { Item } from '../item.ts';
import type { MediaNeural } from '../media-types.ts';
import type { Query } from '../route.ts';
import { gridItems, pairOf } from '../tier-toggle.ts';
import { card, type Tiers } from './card.ts';
import { type Html, html } from './html.ts';

type Neural = Readonly<Record<string, readonly MediaNeural[]>>;

export const tiersOf =
  (items: readonly Item[], neural: Neural) =>
  (item: Item): Tiers => {
    const hybrid = pairOf(item, items, neural);
    return hybrid && { hybrid, line: creditLine(neural[hybrid.folder] ?? []) };
  };

export const gridHtml = (base: string, items: readonly Item[], neural: Neural): Html =>
  html`${gridItems(items).map((i) => card(base, i, tiersOf(items, neural)(i)))}`;

/** `All` and every category that has a card, with its count. */
export function chipsHtml(items: readonly Item[], q: Query): Html {
  const cards = gridItems(items);
  const chip = (label: string, value: string, n: number, title?: string): Html =>
    html`<button type="button" class="chip" data-category="${value}" aria-pressed="${String((q.category ?? '') === value)}"${title && html` title="${title}"`}>${label}<span class="chip-n">${n}</span></button>`;
  return html`${chip('All', '', cards.length)}${CATEGORIES.map((c) => {
    const n = cards.filter((i) => i.category === c).length;
    return n > 0 && chip(c, c, n, BLURB[c]);
  })}`;
}
