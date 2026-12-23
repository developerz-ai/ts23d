// Gate `inside-out`: a body whose faces all look inward, winding and normals alike, so
// `normals-winding` sees them agree. This file judges closed bodies, inward.ts open ones (a tube, a
// rib, a casting with an open end). Our own renders draw a face from both sides and hide it; the
// exported material is one-sided (cutouts alone are not; a sheet built `doubleSided` has a second
// set of faces), so an engine shows the far wall instead of the skin. The signed volume tells: it is negative. A cavity (the bore of a
// hollow ball, a bubble a sculpt leaves inside) looks inward too, and rightly so: it lies inside
// another body.

import type { CompiledAsset } from '../core/index.ts';
import { assetShells, type Shell } from './connections-shells.ts';
import { excused, inwardOpen } from './inward.ts';
import { within } from './shell-nesting.ts';
import { oriented, senseOf } from './shell-sense.ts';
import type { Finding, Gate } from './types.ts';

/** It lies in a body that looks outward, and in nothing nearer: a body that stands in a cavity is
 *  no cavity itself, however many skins lie round both. `hosts`: the smallest first. */
function isCavity(s: Shell, hosts: readonly Shell[], bodies: ReadonlyMap<Shell, -1 | 1>): boolean {
  const nearest = hosts.find((h) => h !== s && within(s, h));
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
  const hosts = [...bodies.keys()].sort((a, b) => a.volume - b.volume);
  const fine = excused(asset);
  const inward = [...bodies].flatMap(([s, sense]) =>
    sense < 0 && (s.closed || !fine.has(s.part)) && oriented(s) && !isCavity(s, hosts, bodies)
      ? [s]
      : [],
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
