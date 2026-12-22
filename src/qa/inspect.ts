// Inspector: geometry queries over a compiled asset in world space, for checks, scripts and
// agents ("how far is the track from the hull?", "does the wheel sink into the fender?").
// Part selectors are names or globs: 'track_l_*', 'road_wheel_*_3', '*_hatch'.

import { type Bounds, type CompiledAsset, type Mesh, merge, worldMeshes } from '../core/index.ts';
import { samplePoints } from './geometry.ts';
import { meshBounds, solidIndex, triangleGrid } from './geometry-cache.ts';

export const glob = (pattern: string): RegExp =>
  new RegExp(
    `^${pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replaceAll('*', '.*')
      .replaceAll('?', '.')}$`,
  );

export interface Penetration {
  /** Deepest sampled point of A inside B's solid, metres (0 = none). */
  readonly depth: number;
  readonly samples: number;
}

export interface Inspector {
  readonly asset: CompiledAsset;
  parts(selector: string): string[];
  mesh(selector: string): Mesh | null;
  bounds(selector: string): Bounds | null;
  /** Smallest surface-to-surface distance (0 when touching or intersecting), capped at `max`. */
  distance(a: string, b: string, max?: number): number;
  /** How deep A's surface goes inside B's closed solid. */
  penetration(a: string, b: string): Penetration;
}

export function inspect(asset: CompiledAsset): Inspector {
  const world = worldMeshes(asset.parts);
  const parts = (sel: string): string[] => [...world.keys()].filter((n) => glob(sel).test(n));
  // Checks ask about the same parts over and over: build each merged mesh and index once.
  const meshes = new Map<string, Mesh | null>();
  const mesh = (sel: string): Mesh | null => {
    if (!meshes.has(sel)) {
      const ms = parts(sel).flatMap((n) => world.get(n) ?? []);
      meshes.set(sel, ms.length ? merge(ms) : null);
    }
    return meshes.get(sel) ?? null;
  };
  const near = (a: Bounds, b: Bounds, eps: number): boolean =>
    [0, 1, 2].every(
      (k) => (a.min[k] ?? 0) <= (b.max[k] ?? 0) + eps && (b.min[k] ?? 0) <= (a.max[k] ?? 0) + eps,
    );
  return {
    asset,
    parts,
    mesh,
    bounds: (sel) => {
      const m = mesh(sel);
      return m ? meshBounds(m) : null;
    },
    distance(a, b, max = 1) {
      const ma = mesh(a);
      const mb = mesh(b);
      if (!ma || !mb || !near(meshBounds(ma), meshBounds(mb), max)) return max;
      return Math.min(max, triangleGrid(mb).nearestOf(samplePoints(ma, 0.05, 8), max));
    },
    penetration(a, b) {
      const ma = mesh(a);
      const mb = mesh(b);
      if (!ma || !mb) return { depth: 0, samples: 0 };
      const bb = meshBounds(mb);
      if (!near(meshBounds(ma), bb, 0)) return { depth: 0, samples: 0 };
      const { bvh } = triangleGrid(mb);
      const solid = solidIndex(mb);
      const { min, max } = bb;
      const pts = samplePoints(ma, 0.1, 3);
      let depth = 0;
      let count = 0;
      for (let i = 0; i < pts.length; i += 3) {
        const x = pts[i] ?? 0;
        const y = pts[i + 1] ?? 0;
        const z = pts[i + 2] ?? 0;
        if (x < min[0] || x > max[0] || y < min[1] || y > max[1] || z < min[2] || z > max[2])
          continue;
        if (!solid.insideAt(x, y, z)) continue;
        count++;
        depth = Math.max(depth, bvh.nearest(x, y, z, 0.5, depth));
      }
      return { depth, samples: count };
    },
  };
}
