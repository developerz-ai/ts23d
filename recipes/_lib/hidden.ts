// Check builder: parts that live inside a shell stay inside it. `hidden('carpet', '-Z')` looks at
// the asset from below, as a camera under a raised car would, and fails when a matching part is the
// nearest thing on any patch of the view: a carpet through the floor, a gearbox under its tray, a
// seat rail beside the sill. It asks what is SEEN, not where a bounding box ends, so a sloped or
// stepped underside needs no hand-written limit, and a hole in the floor is caught as well.

import {
  boundsOf,
  type Check,
  type CheckFinding,
  depthView,
  inspect,
  merge,
  pixelToWorld,
  type Vec3,
  viewName,
  worldMeshes,
} from '@developerz.ai/ts23d';

export type Side = '-X' | '+X' | '-Y' | '+Y' | '-Z' | '+Z';

/** Metres per pixel: finer than the thinnest trim sheet that matters, still under 0.1 s per view. */
const PX = 0.005;
/** One stray pixel on a shared edge is rounding; this many together is a visible patch. */
const MIN_PIXELS = 8;

/** No part matching `selector` can be seen from `side` (rest pose, orthographic). */
export const hidden =
  (selector: string, side: Side): Check =>
  (asset) => {
    const inside = new Set(inspect(asset).parts(selector));
    // Far LODs may drop a part; one missing up close is a typo or a rename, not a hidden part.
    if (inside.size === 0)
      return asset.lod > 0
        ? []
        : [
            {
              message: `no part matches '${selector}', so nothing is checked from ${side}`,
              fix: `name a part of '${asset.name}', or drop the check`,
            },
          ];
    const world = [...worldMeshes(asset.parts)];
    const names = world.map(([name]) => name);
    const meshes = world.map(([, mesh]) => mesh);
    const axis = ({ X: 0, Y: 1, Z: 2 } as const)[side[1] as 'X' | 'Y' | 'Z'];
    const view = depthView(meshes, boundsOf(merge(meshes)), axis, side[0] === '+' ? 1 : -1, PX);
    const seen = new Map<string, { pixels: number; nearest: number; at: Vec3 }>();
    for (let row = 0; row < view.height; row++)
      for (let col = 0; col < view.width; col++) {
        const k = row * view.width + col;
        const name = names[view.part[k] ?? -1];
        if (name === undefined || !inside.has(name)) continue;
        const depth = view.depth[k] ?? Infinity;
        const old = seen.get(name);
        if (!old || depth < old.nearest)
          seen.set(name, {
            pixels: (old?.pixels ?? 0) + 1,
            nearest: depth,
            at: pixelToWorld(view, col, row, depth),
          });
        else old.pixels++;
      }
    return [...seen]
      .filter(([, s]) => s.pixels >= MIN_PIXELS)
      .map(
        ([part, s]): CheckFinding => ({
          part,
          message: `'${part}' shows through the shell seen from ${viewName(view)}: ${(s.pixels * PX * PX * 1e4).toFixed(0)} cm² in view, furthest out at [${s.at.map((v) => v.toFixed(3)).join(', ')}] m`,
          fix: `bring '${part}' back inside at that point, or close the shell over it`,
        }),
      );
  };
