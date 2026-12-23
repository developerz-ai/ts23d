// What an engine would not draw, for a recipe's own test: `backMap` counts, this adds six eyes all
// round the asset (the `backs` gate looks from the sheet's five) and tells it in square metres, so
// one small part can be held to nothing at all. From above the horizon only: what stands on the
// ground may lack its base.

import { backMap, type CompiledAsset, dmath, type Eye } from '@developerz.ai/ts23d';

/** Bearings and elevations, degrees: all round, near eye level and steeper. */
const EYES = (
  [
    [20, 10],
    [80, 30],
    [140, 10],
    [200, 30],
    [260, 10],
    [320, 30],
  ] as const
).map(([azimuth, elevation]): Eye => {
  const [a, e] = [(azimuth * Math.PI) / 180, (elevation * Math.PI) / 180];
  const out = dmath.cos(e);
  return {
    label: `${azimuth}°/${elevation}°`,
    dir: [-dmath.cos(a) * out, -dmath.sin(a) * out, -dmath.sin(e)],
    up: [0, 0, 1],
  };
});

/** Square metres of back in the worst view, by part name; `pixel` metres per sample. */
export function backsSeen(asset: CompiledAsset, pixel: number): Map<string, number> {
  const worst = new Map<string, number>();
  for (const eye of EYES)
    for (const { part, area } of backMap(asset, eye, { px: pixel }).parts)
      worst.set(part, Math.max(worst.get(part) ?? 0, area));
  return worst;
}

/** Square metres of back that `part` shows in its worst view. A part that is not there shows none, so a
 * renamed one would pass every limit: here it throws. */
export function backOf(asset: CompiledAsset, part: string, pixel: number): number {
  if (!asset.parts.some((p) => p.name === part && p.mesh))
    throw new Error(`${asset.name} has no mesh '${part}' at LOD${asset.lod}`);
  return backsSeen(asset, pixel).get(part) ?? 0;
}
