// One gallery item: what a card and an asset page know before anything compiles. Pure (no virtual
// media module), so the build renders the same titles, order and links as the browser. The category
// rule lives in `categories.ts`, the flagship order in `flagships.ts`.

import { CATEGORIES, type Category, categoryOf } from './categories.ts';
import { byCodeUnit } from './compare.ts';
import { flagshipRank } from './flagships.ts';
import type { MediaEntry } from './media-types.ts';

export interface Item {
  readonly name: string;
  /** Folder under recipes/ holding the recipe, its dossier README and its committed renders. */
  readonly folder: string;
  /** Entry module under recipes/, e.g. `t34/t34.ts`. */
  readonly file: string;
  readonly kind: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly category: Category;
  readonly title: string;
  /** Null for a recipe with no committed renders yet. */
  readonly media: MediaEntry | null;
}

const MAX_TITLE = 60;

/**
 * "Tiger I mid production (late 1943) — Zimmerit, …" → "Tiger I mid production". A one-word aside
 * is dropped where it stands ("Amur (Siberian) tiger"), a longer one ends the title; a full stop
 * ends it only before a new sentence ("No. 60" stays whole) and a comma never inside a number.
 */
export function titleOf(name: string, description: string): string {
  const head =
    description
      .replace(/ \(\w+\)(?= \w)/g, '')
      .split(/\s[—–-]\s|[:;(]|,(?!\d)|\.(?=\s+[A-Z]|$)/)[0]
      ?.trim() ?? '';
  // "Teaching asset: a sun-browned arm…" names what the file is for, not the thing.
  const names = head.length >= 3 && head.length <= MAX_TITLE && !head.startsWith('Teaching asset');
  return (names ? head : name.replace(/_/g, ' ')).replace(/^\w/, (c) => c.toUpperCase());
}

export const toItem = (
  m: Pick<Item, 'name' | 'folder' | 'kind' | 'description' | 'tags' | 'media'> & {
    readonly file?: string;
  },
): Item => ({
  ...m,
  file: m.file ?? `${m.folder}/${m.folder}.ts`,
  category: categoryOf(m.kind, m.tags, m.name),
  title: titleOf(m.name, m.description),
});

/**
 * Tell apart items that share a title: a family (`rts_barracks`, `rts_barracks_scaffold_rubble`)
 * describes itself once, so its variants add what their name adds.
 */
export function distinct(items: readonly Item[]): Item[] {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.title, (counts.get(i.title) ?? 0) + 1);
  return items.map((i) => {
    if ((counts.get(i.title) ?? 0) < 2 || !i.name.startsWith(`${i.folder}_`)) return i;
    const variant = i.name.slice(i.folder.length + 1).replace(/_/g, ', ');
    return { ...i, title: `${i.title} · ${variant}` };
  });
}

/** Flagships first (in their order), then category order, then name (code units, any locale). */
export function order(items: readonly Item[]): Item[] {
  const flag = (i: Item): number => flagshipRank(i.name);
  const rank = (i: Item): number => CATEGORIES.indexOf(i.category);
  return [...items].sort(
    (a, b) => flag(a) - flag(b) || rank(a) - rank(b) || byCodeUnit(a.name, b.name),
  );
}

/** The gallery's items: every asset with committed renders, and `more` that have none yet. */
export const itemsOf = (media: readonly MediaEntry[], more: readonly Item[] = []): Item[] =>
  order(distinct([...media.map((m) => toItem({ ...m, media: m })), ...more]));

/** `Vehicles`, or `Props · scene` when the kind says something the category does not. */
export const categoryLine = (i: Item): string =>
  i.category.toLowerCase().startsWith(i.kind) ? i.category : `${i.category} · ${i.kind}`;

export const PACKAGE = '@developerz.ai/ts23d';
export const REPO = 'https://github.com/developerz-ai/ts23d';
export const folderUrl = (i: Item): string => `${REPO}/tree/main/recipes/${i.folder}`;
export const dossierUrl = (i: Item): string => `${REPO}/blob/main/recipes/${i.folder}/README.md`;
export const recipeUrl = (i: Item, file = i.file): string => `${REPO}/blob/main/recipes/${file}`;
