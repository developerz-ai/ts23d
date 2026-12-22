// What an animal's tests measure on its claws: whether each is rooted in the paw as it is meshed at a
// LOD. A toe thinner than the cells drops out of the mesh and leaves its claw in the air.

import {
  type Asset,
  compile,
  type Lod,
  triBvh,
  type Vec3,
  worldMeshes,
} from '@developerz.ai/ts23d';

/** Per claw, how far its deepest vertex lies off the hide, metres:
 *  negative in it, positive clear of it. */
export function clawRoots(asset: Asset, lod: Lod): number[] {
  const parts = new Map(worldMeshes(compile(asset, { lod }).parts));
  const [claws, hide] = [parts.get('claws'), parts.get('body')];
  if (!claws || !hide) return [];
  const skin = triBvh(hide);
  const off = Array.from({ length: claws.positions.length / 3 }, (_, i): number => {
    const p: Vec3 = [
      claws.positions[i * 3] ?? 0,
      claws.positions[i * 3 + 1] ?? 0,
      claws.positions[i * 3 + 2] ?? 0,
    ];
    return skin.distance(p) * (skin.winding(p) > 0.5 ? -1 : 1);
  });
  // One claw: what triangles join, and the caps that share its points but not its vertices.
  const first = new Map<string, number>();
  const of = off.map((_, i): number => {
    const key = [0, 1, 2].map((k) => Math.round((claws.positions[i * 3 + k] ?? 0) * 1e5)).join();
    const at = first.get(key) ?? i;
    first.set(key, at);
    return at;
  });
  const root = (i: number): number => {
    let r = i;
    while (of[r] !== undefined && of[r] !== r) r = of[r] ?? r;
    return r;
  };
  for (let t = 0; t < claws.indices.length; t += 3)
    for (const k of [1, 2]) of[root(claws.indices[t + k] ?? 0)] = root(claws.indices[t] ?? 0);
  const deepest = new Map<number, number>();
  off.forEach((d, i) => void deepest.set(root(i), Math.min(d, deepest.get(root(i)) ?? Infinity)));
  return [...deepest.values()];
}
