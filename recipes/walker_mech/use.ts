// What a season in the woods leaves on the legs (LOD0): brushwood drags pale lines across the plates, and oil
// weeps from the ram pins and runs down the paint. Both are slivers laid a millimetre over a plate, for the
// plates have no vertex between their edges that could carry a colour.

import { dmath, type Mesh, MeshBuilder, type Vec2, type Vec3 } from '@developerz.ai/ts23d';
import { rayHit } from '../_lib/finish/field.ts';
import { under } from '../_lib/finish/stains.ts';
import { hash } from '../_lib/surface/noise.ts';
import { COLOR, coat, PRIMER } from './kit.ts';

/** How far a mark stands off its plate. */
export const PROUD = 0.0012;

/** Paint scraped thin, not through. */
const SCRAPED: Vec3 = [0.8, 0.36, 0.17];
const OIL: Vec3 = [0.035, 0.026, 0.02];

/** The two faces of a bone's plates that look outwards: which way, and how far from its middle. */
export interface Faces {
  readonly bone: Mesh;
  readonly y: number;
}

/** Whether the plate itself is what one sees at (x, z), not a hose, a pin or a cut-out. */
const bareAt = ({ bone, y }: Faces, s: 1 | -1, [x, z]: Vec2): boolean => {
  const hit = rayHit(bone, [x, s * (y + 0.2), z], [0, -s, 0]);
  return hit !== null && Math.abs(hit[1] - s * y) < 1e-4;
};

/** A flat polygon on face `s`, given counter-clockwise as seen from −Y (x to the right, z up). */
function sliver(
  b: MeshBuilder,
  y: number,
  s: 1 | -1,
  shape: readonly Vec2[],
  colors: readonly Vec3[],
) {
  const ids = shape.map(([x, z], i) =>
    b.vertex({
      p: [x, s * (y + PROUD), z],
      n: [0, s, 0],
      uv: [0, 0],
      color: colors[i] ?? [1, 1, 1],
    }),
  );
  if (s > 0) ids.reverse();
  for (let k = 1; k + 1 < ids.length; k++) b.tri(ids[0] ?? 0, ids[k] ?? 0, ids[k + 1] ?? 0);
}

/** Where the brush passes: `count` tries between two heights, most of them near the lower one. */
export interface Swath {
  readonly x: Vec2;
  readonly z: Vec2;
  readonly count: number;
}

/** Scratches that run fore and aft, as the leg swings through the brush: one in four down to the primer. */
export function scratches(on: Faces, { x, z, count }: Swath, seed: number): Mesh[] {
  const kinds = [new MeshBuilder(), new MeshBuilder()] as const;
  const laid = [0, 0];
  for (const s of [1, -1] as const)
    for (let i = 0; i < count; i++) {
      const r = (k: number): number => hash(i, k + (s > 0 ? 0 : 20), seed);
      const [cx, cz] = [x[0] + (x[1] - x[0]) * r(0), z[0] + (z[1] - z[0]) * r(1) * r(1)];
      const [half, wide, lean] = [
        0.016 + 0.075 * r(2) * r(2),
        0.0008 + 0.0014 * r(3),
        0.36 * r(4) - 0.18,
      ];
      const [dx, dz] = [half * dmath.cos(lean), half * dmath.sin(lean)];
      const shape: Vec2[] = [
        [cx - dx, cz - dz],
        [cx + dx * 0.3 + wide * dmath.sin(lean), cz + dz * 0.3 - wide * dmath.cos(lean)],
        [cx + dx, cz + dz],
        [cx + dx * 0.1 - wide * dmath.sin(lean), cz + dz * 0.1 + wide * dmath.cos(lean)],
      ];
      if (!shape.every((p) => bareAt(on, s, p))) continue;
      const deep = r(5) < 0.25 ? 1 : 0;
      sliver(kinds[deep], on.y, s, shape, []);
      laid[deep] = (laid[deep] ?? 0) + 1;
    }
  return [SCRAPED, PRIMER].flatMap((color, k) =>
    laid[k] ? [coat(kinds[k as 0 | 1].build(), { color, lod: 0 })] : [],
  );
}

/** Oil from under a pin: a run from `from` to `to`, dark down its middle, that fades out to both sides and at
 *  its foot into the paint it lies on. */
export function weep(on: Faces, from: Vec2, to: Vec2, wide: number, seed: number): Mesh {
  const b = new MeshBuilder();
  const steps = 7;
  for (const s of [1, -1] as const) {
    // No two pins weep alike: one side has run further than the other.
    const far = 0.62 + 0.38 * hash(1, s + 5, seed);
    const strong = 0.7 + 0.25 * hash(2, s + 5, seed);
    const rows = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const x = from[0] + (to[0] - from[0]) * t * far + 0.006 * (hash(i, s + 3, seed) - 0.5);
      const z = from[1] + (to[1] - from[1]) * t * far;
      const half = wide * (0.75 - 0.3 * t + 0.25 * hash(i, s + 9, seed));
      return ([-1, -0.35, 0.35, 1] as const).map((k): { p: Vec2; color: Vec3 } => {
        const p: Vec2 = [x + k * half, z];
        const paint = under(on.bone, [p[0], s * on.y, z], [0, s, 0]) ?? COLOR.body;
        const oil = Math.abs(k) === 1 ? 0 : strong * Math.sqrt(1 - t);
        const c = (v: 0 | 1 | 2): number => paint[v] + (OIL[v] - paint[v]) * oil;
        return { p, color: [c(0), c(1), c(2)] };
      });
    });
    for (let i = 0; i < steps; i++)
      for (let k = 0; k < 3; k++) {
        const [hl, hr, ll, lr] = [
          rows[i]?.[k],
          rows[i]?.[k + 1],
          rows[i + 1]?.[k],
          rows[i + 1]?.[k + 1],
        ];
        if (!hl || !hr || !ll || !lr) continue;
        const corners = [ll, lr, hr, hl];
        sliver(
          b,
          on.y,
          s,
          corners.map((c) => c.p),
          corners.map((c) => c.color),
        );
      }
  }
  return coat(b.build(), { lod: 0 });
}
