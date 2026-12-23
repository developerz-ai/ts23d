// What became of each recipe part in the exported tree: whether it kept a node of its own, and which
// exported part holds its triangles (itself, or the pivot or `<pivot>_<layer>` it merged into). A
// name alone does not say so: a part called `body_glass` can merge into `body` while the body's
// panes become a node called `body_glass`. Clips and colliders ask here before they take a node for
// a part.

import type { CompiledAsset } from '../core/index.ts';

export interface Written {
  /** Recipe parts with a node of their own, which clips, motions and engines may move. */
  readonly own: ReadonlySet<string>;
  /** Recipe part → the exported part its triangles are in. */
  readonly into: ReadonlyMap<string, string>;
}

const known = new WeakMap<CompiledAsset, Written>();

/** Records where a merged asset's parts came from; returns that asset. */
export function mergedFrom(asset: CompiledAsset, written: Written): CompiledAsset {
  known.set(asset, written);
  return asset;
}

/** What `mergedFrom` recorded; without a merge every part is itself. */
export function writtenAs(asset: CompiledAsset): Written {
  const names = asset.parts.map((p) => p.name);
  return known.get(asset) ?? { own: new Set(names), into: new Map(names.map((n) => [n, n])) };
}
