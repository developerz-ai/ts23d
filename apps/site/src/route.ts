// Routing, the pure part. Every asset has its own page (`/ts23d/<name>/`, a static file, so a
// refresh, a shared link and a crawler all work); the CPU tier of an asset that opens on its model
// tier is `?tier=cpu`. The gallery's search and category live in the home page's query. Links from
// before (`/ts23d/#tiger_1`, `#ranger@cpu`) still open their asset. main.ts does the DOM.

import type { Tier } from './tier-toggle.ts';

export interface Place {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

/** What a URL names: the home page, or an asset (known or not) on an asked tier. */
export type Route =
  | { readonly view: 'home' }
  | { readonly view: 'asset'; readonly name: string; readonly tier: Tier | null };

const HOME: Route = { view: 'home' };

/**
 * An asset's address. `base` is the site's root path, ending in `/`; `search` the query it is
 * reached with, of which everything but the tier and the gallery's own is kept (`?quality=low`).
 */
export function assetPath(
  base: string,
  name: string,
  tier: Tier | null = null,
  search = '',
): string {
  const p = new URLSearchParams(search);
  for (const own of ['tier', 'q', 'category']) p.delete(own);
  if (tier === 'cpu') p.set('tier', 'cpu');
  const query = p.toString();
  return `${base}${name}/${query && `?${query}`}`;
}

/** The route of a page URL, or null when it is outside the site. */
export function routeOf(base: string, place: Place): Route | null {
  if (!place.pathname.startsWith(base)) return null;
  const rest = place.pathname.slice(base.length).replace(/(^|\/)index\.html$/, '');
  if (rest === '') return HOME;
  const name = /^([\w-]+)\/?$/.exec(rest)?.[1];
  if (!name) return null;
  const tier = new URLSearchParams(place.search).get('tier') === 'cpu' ? 'cpu' : null;
  return { view: 'asset', name, tier };
}

const CPU_SUFFIX = '@cpu';

/**
 * The asset an old hash link names (`#tiger_1`, `#ranger@cpu`), or null for an in-page anchor. A
 * malformed escape (`#%E0`) names nothing instead of throwing inside the router.
 */
export function hashAsset(
  hash: string,
  known: (name: string) => boolean,
): { readonly name: string; readonly tier: Tier | null } | null {
  let name = hash.replace(/^#/, '');
  try {
    name = decodeURIComponent(name);
  } catch {
    return null;
  }
  const cpu = name.endsWith(CPU_SUFFIX);
  if (cpu) name = name.slice(0, -CPU_SUFFIX.length);
  return known(name) ? { name, tier: cpu ? 'cpu' : null } : null;
}

/** The gallery's state, as the home page's query says it. */
export interface Query {
  readonly text: string;
  readonly category: string | null;
}

export function queryOf(search: string): Query {
  const p = new URLSearchParams(search);
  return { text: p.get('q')?.trim() ?? '', category: p.get('category') };
}

/** `?q=tank&category=Vehicles`, or '' for the whole gallery. */
export function searchOf(q: Query): string {
  const p = new URLSearchParams();
  if (q.text.trim()) p.set('q', q.text.trim());
  if (q.category) p.set('category', q.category);
  const s = p.toString();
  return s && `?${s}`;
}

/** Why a view is being shown: first load, a click, Back or Forward, or the same entry changing. */
export type Cause = 'load' | 'push' | 'pop' | 'replace';

/**
 * Where a view just shown scrolls to. Never anywhere for a change that is no navigation (a recipe's
 * card arriving late, a tier switch): the visitor may have scrolled on since (D193). Back, Forward
 * and a refresh return to where the entry was left (`left`); an anchor wins only without that.
 */
export function landing(
  cause: Cause,
  left: number | null,
  anchor: boolean,
): number | 'anchor' | 'stay' {
  if (cause === 'replace') return 'stay';
  if (left !== null && cause !== 'push') return left;
  if (anchor) return 'anchor';
  return cause === 'push' ? 0 : 'stay';
}

/** What a click handler needs of the event and its link to decide who navigates. */
export interface Click {
  readonly button: number;
  readonly modified: boolean;
  readonly target: string;
  readonly download: boolean;
  readonly sameOrigin: boolean;
}

/** True for a plain click this page may handle; a new tab, a download or another site is the browser's. */
export const isPlainClick = (c: Click): boolean =>
  c.button === 0 &&
  !c.modified &&
  !c.download &&
  c.sameOrigin &&
  (c.target === '' || c.target === '_self');
