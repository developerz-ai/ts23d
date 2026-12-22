// The asset page's content as HTML, slot by slot (`data-slot` in index.html): the build fills them
// into the asset's static page, the browser fills them when a visitor moves from asset to asset.

import { formatCount } from '../count.ts';
import { creditsHtml } from '../credits-panel.ts';
import { dossierUrl, folderUrl, type Item, recipeUrl } from '../item.ts';
import type { MediaFacts, MediaNeural } from '../media-types.ts';
import { assetPath, searchOf } from '../route.ts';
import { gridItems, type View } from '../tier-toggle.ts';
import { EMPTY, external, type Html, html } from './html.ts';
import { heroImage } from './lead.ts';
import { measuresHtml, metres, qualityHtml, rendersHtml, sourcesHtml } from './panels.ts';
import { tierSwitch } from './tier-switch.ts';
import { useHtml } from './use.ts';

/** The numbers of one asset, from its committed manifest or (never rendered yet) the worker's. */
export interface Numbers {
  readonly triangles: readonly number[];
  readonly drawCalls: readonly number[];
  readonly real: {
    readonly length: number;
    readonly width: number;
    readonly height: number;
  } | null;
}

export function lodTable(n: Numbers): Html {
  if (!n.triangles.length) return EMPTY;
  return html`<table class="lod-table"><caption class="visually-hidden">Per level of detail</caption><thead><tr><td></td>${n.triangles.map(
    (_, i) => html`<th scope="col">LOD${i}</th>`,
  )}</tr></thead><tbody><tr><th scope="row">triangles</th>${n.triangles.map(
    (t) => html`<td>${formatCount(t)}</td>`,
  )}</tr><tr><th scope="row">draw calls</th>${n.drawCalls.map((d) => html`<td>${d}</td>`)}</tr></tbody></table>`;
}

export const realSize = (n: Numbers): Html =>
  n.real
    ? html`${metres(n.real.length)} × ${metres(n.real.width)} × ${metres(n.real.height)}`
    : html`not declared`;

const count = (n: number | undefined, one: string, many = `${one}s`): string | null =>
  n ? `${n} ${n === 1 ? one : many}` : null;

function badges(item: Item, f: MediaFacts | null): Html {
  const { media } = item;
  const qa = media?.qa;
  const facts = [
    media?.score ? `agent critique ${media.score.toFixed(1)} / 10` : null,
    count(f?.clips.length, 'clip'),
    count(f?.pivots.length, 'moving part'),
    count(media?.emitters, 'emitter'),
    count(media?.sockets, 'socket'),
    count(media?.liveries, 'livery', 'liveries'),
  ];
  return html`${
    qa &&
    html`<span class="badge qa ${qa.pass ? 'pass' : 'fail'}">${qa.pass ? 'QA pass' : `QA: ${qa.findings} findings`}</span>`
  }${facts.map((t) => t && html`<span class="badge">${t}</span>`)}`;
}

/** Links to the cards before and after this one in the gallery (it wraps around). */
function pager(root: string, item: Item, items: readonly Item[]): Html {
  const cards = gridItems(items);
  const at = cards.findIndex((i) => i.name === item.name);
  const prev = cards.at(at - 1);
  const next = cards[(at + 1) % cards.length];
  if (at < 0 || !prev || !next || prev === item) return EMPTY;
  return html`<a href="${assetPath(root, prev.name)}" rel="prev">← ${prev.title}</a><a href="${assetPath(root, next.name)}" rel="next">${next.title} →</a>`;
}

export interface Around {
  /** The site's root path, ending in `/`. */
  readonly base: string;
  readonly items: readonly Item[];
  readonly neural: Readonly<Record<string, readonly MediaNeural[]>>;
}

/**
 * Every slot of the page. `facts` is null while they load (or for a recipe with no committed
 * renders): those panels stay empty and hidden.
 */
export function assetSlots(v: View<Item>, facts: MediaFacts | null, around: Around) {
  const { item, base } = v;
  const { neural } = around;
  const query = searchOf({ text: '', category: base.category });
  const records = v.tier === 'models' ? (neural[item.folder] ?? []) : [];
  const numbers: Numbers = item.media ?? { triangles: [], drawCalls: [], real: null };
  return {
    category: html`<a href="${around.base}${query}#gallery">${base.category}</a>`,
    crumb: html`${base.name}`,
    pager: pager(around.base, base, around.items),
    title: html`${item.title}`,
    description: html`${item.description}`,
    badges: badges(item, facts),
    lods: lodTable(numbers),
    real: realSize(numbers),
    links: html`${external(dossierUrl(item), 'Dossier and references')} ${external(recipeUrl(item), 'Recipe on GitHub')} ${external(folderUrl(item), 'Folder')}`,
    poster: heroImage(item),
    tiers: v.both ? tierSwitch(`Tier of ${base.name}`, 'page-tier', v.tier) : EMPTY,
    credits: creditsHtml({
      tier: v.tier,
      paired: v.both,
      fallback: v.fallback,
      neural: records,
      data: item.media?.data ?? [],
      folder: item.folder,
    }),
    use: facts ? useHtml(item, facts, records.length > 0) : EMPTY,
    measures: facts ? measuresHtml(facts) : EMPTY,
    sources: facts ? sourcesHtml(facts) : EMPTY,
    quality: facts ? qualityHtml(item, facts) : EMPTY,
    renders: facts ? rendersHtml(item, facts) : EMPTY,
  } as const satisfies Record<string, Html>;
}
