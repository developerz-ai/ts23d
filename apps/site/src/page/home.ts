// The home page's content as HTML, slot by slot: the lead asset, the search's starting state, the
// cards, and "how it works" (one real contact sheet, two engine snippets). Build only.

import { highlight } from '../highlight.ts';
import { type Item, PACKAGE } from '../item.ts';
import type { MediaFacts, MediaNeural } from '../media-types.ts';
import type { Query } from '../route.ts';
import { resultLine } from '../search.ts';
import { gridItems } from '../tier-toggle.ts';
import { chipsHtml, gridHtml } from './grid.ts';
import { EMPTY, type Html, html } from './html.ts';
import { featured, heroImage, leadLabel } from './lead.ts';

type Neural = Readonly<Record<string, readonly MediaNeural[]>>;

/** Every ts23d pivot keeps the recipe's local axes: Z is up, X is forward. */
const THREE = `const tank = (await loader.loadAsync('tiger_1_lod0.glb')).scene;
const turret = tank.getObjectByName('turret');
const gun = tank.getObjectByName('gun');
turret.rotation.z = yaw;  // local Z is up
gun.rotation.y = -pitch;  // local Y: trunnions`;
const GODOT = `var tank = preload("res://tiger_1_lod0.glb").instantiate()
add_child(tank)
var turret = tank.find_child("turret")
var gun = tank.find_child("gun")
turret.rotate_object_local(Vector3.BACK, yaw)  # local Z up
gun.rotate_object_local(Vector3.UP, -pitch)`;

/** A snippet that may scroll sideways, so the keyboard must be able to reach it. */
const sample = (text: string, syntax: 'ts' | 'hash'): Html =>
  html`<pre class="binding" tabindex="0"><code>${highlight(text, syntax)}</code></pre>`;

function sheetFigure(item: Item | undefined, facts: MediaFacts | null): Html {
  const sheet = facts?.images.sheet;
  if (!item || !sheet) return EMPTY;
  return html`<figure class="sheet-figure"><img src="${sheet.src}" width="${sheet.width}" height="${sheet.height}" alt="Contact sheet of ${item.title}: orthographic views the agent reads before its next edit" loading="lazy" decoding="async" /><figcaption>recipes/${item.folder}/out/${item.name}/sheet.png, from t3d shot</figcaption></figure>`;
}

const NONE: Query = { text: '', category: null };

export function homeSlots(
  base: string,
  items: readonly Item[],
  neural: Neural,
  factsOf: (name: string) => MediaFacts | null,
) {
  const lead = featured(items)[0];
  const cards = gridItems(items).length;
  return {
    'lead-image': lead ? heroImage(lead) : EMPTY,
    'lead-label': lead ? leadLabel(base, lead) : EMPTY,
    install: html`bun add ${PACKAGE}`,
    chips: chipsHtml(items, NONE),
    results: html`${resultLine(cards, cards, NONE)}`,
    grid: gridHtml(base, items, neural),
    'how-sheet': sheetFigure(
      items.find((i) => i.name === 'tiger_1'),
      factsOf('tiger_1'),
    ),
    'how-three': sample(THREE, 'ts'),
    'how-godot': sample(GODOT, 'hash'),
  } as const satisfies Record<string, Html>;
}
