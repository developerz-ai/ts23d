// The gallery's search: an asset matches when every word typed is somewhere in its title, name,
// category, kind, tags or description. Pure, case and accent blind.

import type { Item } from './item.ts';
import type { Query } from './route.ts';

const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Everything about a card's items (two when it has two tiers) a visitor might type. */
export const haystack = (...items: readonly Item[]): string =>
  plain(
    items
      .flatMap((item) => [
        item.title,
        item.name,
        item.name.replace(/_/g, ' '),
        item.category,
        item.kind,
        ...item.tags,
        item.description,
      ])
      .join('\n'),
  );

export const matches = (hay: string, category: string, q: Query): boolean =>
  (q.category === null || q.category === category) &&
  plain(q.text)
    .split(/\s+/)
    .every((word) => hay.includes(word));

/** What the results line says: `74 assets`, `3 of 74 assets`, `No asset matches “x” in Vehicles`. */
export function resultLine(shown: number, total: number, q: Query): string {
  const where = q.category ? ` in ${q.category}` : '';
  if (shown === 0) return `No asset matches “${q.text}”${where}.`;
  return shown === total ? `${total} assets` : `${shown} of ${total} assets${where}`;
}
