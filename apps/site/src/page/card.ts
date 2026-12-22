// One gallery card: the committed beauty render, title, name, triangles and category, linking to
// the asset's own page. An asset with a model tier shows it (with its credit line) and carries a
// "CPU tier / Model tier" switch beside the link; hybrids have no card of their own. The image's
// alt is empty because the title beside it is the same link's text.

import { formatCount } from '../count.ts';
import { categoryLine, type Item } from '../item.ts';
import { assetPath } from '../route.ts';
import type { Tier } from '../tier-toggle.ts';
import { type Html, html } from './html.ts';
import { tierSwitch } from './tier-switch.ts';

/** An asset's model-tier variant and its credit line, or null for an asset with one card face. */
export type Tiers = { readonly hybrid: Item; readonly line: string } | null;

/** The card link of `item` on `tier` (its hybrid's render and numbers on the model tier). */
export function cardLink(base: string, item: Item, tiers: Tiers, tier: Tier): Html {
  const shown = tiers && tier === 'models' ? tiers.hybrid : item;
  const { media } = shown;
  const tris = media?.triangles[0];
  const path = assetPath(base, item.name, tiers && tier === 'cpu' ? 'cpu' : null);
  return html`<a class="card" href="${path}" data-asset="${item.name}"><div class="card-media">${
    media?.card
      ? html`<img src="${media.card}" width="800" height="450" alt="" loading="lazy" decoding="async" />`
      : html`<img width="800" height="450" alt="" data-live-card="${shown.name}" />`
  }${media?.qa && !media.qa.pass && html`<span class="card-qa">QA fail</span>`}</div><div class="card-body"><h3 class="card-title">${shown.title}</h3><p class="card-meta"><code>${shown.name}</code>${
    tris !== undefined && html`<span>${formatCount(tris)} tris</span>`
  }</p><p class="card-cat">${categoryLine(shown)}</p>${
    tiers && tier === 'models' && html`<p class="card-credit">${tiers.line}</p>`
  }</div></a>`;
}

export const card = (base: string, item: Item, tiers: Tiers): Html =>
  html`<li data-name="${item.name}"${tiers && html` class="has-tiers"`}>${cardLink(base, item, tiers, 'models')}${
    tiers && tierSwitch(`Tier of ${item.name}`, `card-tier-${item.name}`, 'models')
  }</li>`;
