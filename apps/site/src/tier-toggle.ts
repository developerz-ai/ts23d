// The two tiers of one asset: the CPU tier (no GPU, no model, deterministic) and the model tier
// (built with committed model outputs, `neural/*/record.json`). Two layouts: a pair of recipes,
// `<name>` and `<name>_hybrid` (the hybrid never gets its own card: its CPU asset's switch reaches
// it), or ONE recipe that holds both (`selfTiered`: a model-first asset whose build without the
// cache is its CPU fallback; it opens on the model tier, `?tier=cpu` opens the fallback).
// Pure: which item a page shows on which tier; `page/tier-switch.ts` draws the control.

import type { Tier } from './credits-panel.ts';

export type { Tier } from './credits-panel.ts';

const HYBRID = '_hybrid';

interface Named {
  readonly name: string;
  readonly folder: string;
}

/** `wolf_hybrid` → `wolf`; null for a name that is not a hybrid. */
export const baseOf = (name: string): string | null =>
  name.endsWith(HYBRID) && name.length > HYBRID.length ? name.slice(0, -HYBRID.length) : null;

/**
 * The model-tier variant of `item`: the asset `<name>_hybrid`, only when its folder has committed
 * neural records (a hybrid with no cache compiles as the CPU asset, so it would show nothing new).
 */
export function pairOf<T extends Named>(
  item: Named,
  items: readonly T[],
  neural: Readonly<Record<string, readonly unknown[]>>,
): T | null {
  if (baseOf(item.name)) return null;
  const hybrid = items.find((i) => i.name === `${item.name}${HYBRID}`);
  return hybrid && (neural[hybrid.folder]?.length ?? 0) > 0 ? hybrid : null;
}

/** True when `item`'s own recipe folder has committed neural records: both tiers are this recipe. */
export const selfTiered = (
  item: Named,
  neural: Readonly<Record<string, readonly unknown[]>>,
): boolean => !baseOf(item.name) && (neural[item.folder]?.length ?? 0) > 0;

/**
 * True for a hybrid with committed records whose CPU asset is not listed (`bear_hybrid`: the CPU
 * bear is `brown_bear`, so no `<name>` pairs with it). Its card and page are the model tier, with
 * no switch: built without its model outputs it is not the asset its renders show.
 */
export const modelOnly = (
  item: Named,
  items: readonly Named[],
  neural: Readonly<Record<string, readonly unknown[]>>,
): boolean => {
  const base = baseOf(item.name);
  return (
    base !== null && !items.some((i) => i.name === base) && (neural[item.folder]?.length ?? 0) > 0
  );
};

/** The grid's items: every hybrid whose CPU asset is listed is left out (the switch reaches it). */
export function gridItems<T extends Named>(items: readonly T[]): T[] {
  const names = new Set(items.map((i) => i.name));
  return items.filter((i) => {
    const base = baseOf(i.name);
    return !base || !names.has(base);
  });
}

/** One asset page: the item whose renders and numbers it shows, on which tier. */
export interface View<T extends Named> {
  /** The item the page belongs to (a hybrid's CPU asset; its URL names this one). */
  readonly base: T;
  /** What is shown: the hybrid on the model tier of a pair, else `base`. */
  readonly item: T;
  readonly tier: Tier;
  /** True when the page offers the "CPU tier / Model tier" switch. */
  readonly both: boolean;
  /** True when both tiers are one recipe: its CPU tier is the build without the model outputs. */
  readonly fallback: boolean;
}

/**
 * What tells one view from another. The item's name does not: both tiers of a one-recipe asset
 * show the same item. The static page declares it, so the browser knows what it need not redraw.
 */
export const viewKey = (v: View<Named>): string => `${v.base.name}@${v.tier}`;

/**
 * The page `name` opens, or null for an unknown name. An asset with a model tier (one recipe
 * holding both, or a `_hybrid` pair) opens on it unless the CPU tier was asked for.
 */
export function viewOf<T extends Named>(
  name: string,
  asked: Tier | null,
  items: readonly T[],
  neural: Readonly<Record<string, readonly unknown[]>>,
): View<T> | null {
  const named = items.find((i) => i.name === name);
  if (!named) return null;
  const paired = items.find((i) => i.name === baseOf(name));
  const base = paired && pairOf(paired, items, neural)?.name === name ? paired : named;
  const hybrid = pairOf(base, items, neural);
  const fallback = selfTiered(base, neural);
  const both = hybrid !== null || fallback;
  const tier: Tier =
    modelOnly(base, items, neural) || (both && (base !== named || asked !== 'cpu'))
      ? 'models'
      : 'cpu';
  return { base, item: tier === 'models' && hybrid ? hybrid : base, tier, both, fallback };
}
