// A low heap of loose stuff on the ground (thrown earth, slopped mortar, grit against a fallen piece):
// highest near its middle, running out to nothing along a ragged edge, and paling with it as the thin
// rim dries. A flat dark shape on the ground reads as a hole or a sticker; a heap takes light.

import { dmath, type Lod, type Mesh, MeshBuilder, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { projectStripUV } from '../_lib/terrain/strip-inset.ts';

/** Dry salt dust: what every heap in the yard thins out to. */
const DRY: Vec3 = [0.5, 0.46, 0.38];

export interface MoundOptions {
  /** Centre on the ground. */
  readonly at: Vec3;
  /** Half extents in plan (m). */
  readonly r: readonly [number, number];
  readonly h: number;
  readonly color: Vec3;
  /** What it thins out to; default dry salt dust. */
  readonly edge?: Vec3;
}

export function mound(lod: Lod, rng: Rng, o: MoundOptions): Mesh {
  const n = [14, 8, 6][lod] ?? 6;
  const rings = lod === 0 ? [0.3, 0.65, 1] : lod === 1 ? [0.55, 1] : [1];
  const edge = o.edge ?? DRY;
  const b = new MeshBuilder();
  const lobes = Array.from({ length: n }, () => rng.range(0.68, 1.12));
  const vertex = (t: number, i: number): number => {
    const a = (i / n) * Math.PI * 2;
    // The middle is round; only the rim runs out in tongues.
    const k = t * (1 + ((lobes[i % n] ?? 1) - 1) * t);
    const [x, y] = [dmath.cos(a) * o.r[0] * k, dmath.sin(a) * o.r[1] * k];
    const high = t === 1 ? 0 : o.h * (1 - t * t) * rng.range(0.7, 1.15);
    const [nx, ny] = [(2 * o.h * dmath.cos(a) * t) / o.r[0], (2 * o.h * dmath.sin(a) * t) / o.r[1]];
    const l = dmath.hypot(nx, ny, 1);
    const f = t * t * rng.range(0.75, 1);
    return b.vertex({
      p: [o.at[0] + x, o.at[1] + y, o.at[2] + high],
      n: [nx / l, ny / l, 1 / l],
      uv: [0, 0],
      color: [0, 1, 2].map((c) => (o.color[c] ?? 0) + ((edge[c] ?? 0) - (o.color[c] ?? 0)) * f) as [
        number,
        number,
        number,
      ],
    });
  };
  const heart = vertex(0, 0);
  const id = rings.map((t) => Array.from({ length: n }, (_, i) => vertex(t, i)));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    b.tri(heart, id[0]?.[i] ?? 0, id[0]?.[j] ?? 0);
    for (let r = 0; r + 1 < rings.length; r++)
      b.quad(id[r]?.[i] ?? 0, id[r + 1]?.[i] ?? 0, id[r + 1]?.[j] ?? 0, id[r]?.[j] ?? 0);
  }
  return projectStripUV(b.build(), 'concrete', 1);
}
