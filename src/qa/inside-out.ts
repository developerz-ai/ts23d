// Gate `inside-out`: a body whose faces all look inward, winding and normals alike, so
// `normals-winding` sees them agree. This file judges closed bodies, inward.ts open ones (a tube, a
// rib, a casting with an open end). The trim sheet is drawn from both sides and hides it; where
// back faces are culled (a part's own texture set, an engine's one-sided material) the far wall
// shows instead of the skin. The signed volume tells: it is negative. A cavity (the bore of a
// hollow ball, a bubble a sculpt leaves inside) looks inward too, and rightly so: it lies inside
// another body.

import type { CompiledAsset } from '../core/index.ts';
import { assetShells, type Shell } from './connections-shells.ts';
import { inwardOpen } from './inward.ts';
import { within } from './shell-nesting.ts';
import { oriented, senseOf } from './shell-sense.ts';
import type { Finding, Gate } from './types.ts';

/** It lies in a body that looks outward, and in nothing nearer: a body that stands in a cavity is
 *  no cavity itself, however many skins lie round both. */
function isCavity(s: Shell, bodies: ReadonlyMap<Shell, -1 | 1>): boolean {
  let nearest: Shell | undefined;
  for (const h of bodies.keys())
    if (h !== s && (!nearest || h.volume < nearest.volume) && within(s, h)) nearest = h;
  return nearest !== undefined && bodies.get(nearest) === 1;
}

export const insideOut: Gate = (asset: CompiledAsset): Finding[] => {
  const shells = assetShells(asset);
  const bodies = new Map<Shell, -1 | 1>();
  const open: Shell[] = [];
  for (const s of shells) {
    const sense = senseOf(s);
    if (sense !== 0) bodies.set(s, sense);
    else if (!s.closed) open.push(s);
  }
  const inward = [...bodies].flatMap(([s, sense]) =>
    sense < 0 && oriented(s) && !isCavity(s, bodies) ? [s] : [],
  );
  const found = new Map<string, { bodies: number; tris: number; first: Shell }>();
  for (const s of [...inward, ...inwardOpen(asset, open, shells)]) {
    const tris = s.mesh.indices.length / 3;
    const f = found.get(s.part);
    if (f) {
      f.bodies++;
      f.tris += tris;
    } else found.set(s.part, { bodies: 1, tris, first: s });
  }
  return [...found].map(([part, { bodies, tris, first }]) => ({
    gate: 'inside-out',
    code: 'T3D_QA_INSIDE_OUT',
    part,
    message: `'${part}': ${bodies === 1 ? 'a body' : `${bodies} bodies`} (${tris} triangles) drawn inside out, the first at (${first.centroid.map((v) => v.toFixed(2)).join(', ')}) m: where back faces are culled its far wall shows, not its skin`,
    fix: 'turn the body: swap two indices of every triangle, and negate the normals that look inward too (after a mirror by hand, x → −x, they are right already). Usual cause: a lathe profile that runs down the axis instead of up, often one written for the left side and negated for the right',
  }));
};
