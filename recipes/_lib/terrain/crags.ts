// Bare rock on a terrain tile. The ground material lies on the tile in plan, which is right for what is
// flat; on a cliff it is drawn out down the face, to twice its length at 60°, and the wall looked blurred
// and waxy. Here the steep, bare triangles of a surface leave it for a rock of their own: jointed crag,
// laid on the face itself in ribbons (ribbon-uv.ts), so it is as sharp on a wall as on a ledge.

import {
  defineMaterial,
  dmath,
  type Mesh,
  merge,
  type Rng,
  tex,
  type Vec3,
} from '@developerz.ai/ts23d';
import { MAP } from './materials.ts';
import { ribbonUV } from './ribbon-uv.ts';
import { trueBand } from './strip-inset.ts';

/** Metres of rock one row stands for: a texel is 2 m, a block a third of the row. */
const ROW = 64;

/** Blocks some 20 m across, bent out of their polygons (straight ones read as dried mud), their joints
 * no more than a hint: the ribs and gullies of the ground itself do the work. */
const bend = tex.noise({ size: 0.5, octaves: 3, seed: 154 });
const block = tex.cells({ size: 0.62, jitter: 1, out: 'id', seed: 151 }).warp(bend, 0.35);
const joint = tex
  .cells({ size: 0.62, jitter: 1, out: 'edge', seed: 151 })
  .warp(bend, 0.35)
  .smoothstep(0.16, 0.02);
const breaks = tex.ridged({ size: 1.1, octaves: 4, seed: 152 });
const rough = tex.noise({ size: 0.24, octaves: 2, seed: 153 });
const crag = breaks.mul(0.5).add(block.mul(0.25)).add(rough.mul(0.25)).sub(joint.mul(0.1)).clamp();

export const TERRAIN_CRAG = defineMaterial({
  id: 'terrain_crag',
  row: 5,
  scaleMetres: ROW / MAP,
  spanMetres: 64,
  roughness: 0.88,
  graph: tex.material({
    height: crag,
    depth: 0.09,
    albedo: breaks
      .remap(0.74, 1.08)
      .mul(block.remap(0.88, 1.04))
      .mul(rough.remap(0.86, 1.06))
      .mul(joint.remap(1, 0.86))
      .clamp(0, 1),
    roughness: crag.remap(0.94, 0.82),
  }),
  description: 'Bare mountain rock: broken faces and blocks some 20 m across; near-white, tinted.',
  sources: ['https://en.wikipedia.org/wiki/Joint_(geology)'],
});

/** Steeper than this (cosine of the slope, about 37°) and bare, a face is a crag; a far mesh, whose
 * coarse cells lay every slope back, counts from about 26°. */
const STEEP = [0.8, 0.9] as const;

/** Rock by its colour: neither green with plants nor white with snow. */
const bare = (c: Vec3): boolean =>
  c[1] < 1.08 * Math.max(c[0], c[2]) && Math.min(c[0], c[1], c[2]) < 0.6;

/** `surface` (metres) with its steep bare triangles on `TERRAIN_CRAG`; the rest stays as it was. */
export function cragged(surface: Mesh, rng: Rng, far = false): Mesh {
  const [rock, rest]: [number[], number[]] = [[], []];
  const [I, P, C] = [surface.indices, surface.positions, surface.colors];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t] ?? 0, I[t + 1] ?? 0, I[t + 2] ?? 0] as const;
    const at = (k: 0 | 1 | 2, c: number): number => P[v[k] * 3 + c] ?? 0;
    const [ux, uy, uz] = [at(1, 0) - at(0, 0), at(1, 1) - at(0, 1), at(1, 2) - at(0, 2)];
    const [wx, wy, wz] = [at(2, 0) - at(0, 0), at(2, 1) - at(0, 1), at(2, 2) - at(0, 2)];
    const n: Vec3 = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    const mean = (c: number): number => v.reduce((s, k) => s + (C[k * 3 + c] ?? 0) / 3, 0);
    const steep = n[2] < STEEP[far ? 1 : 0] * dmath.hypot(n[0], n[1], n[2]);
    (steep && bare([mean(0), mean(1), mean(2)]) ? rock : rest).push(...v);
  }
  const part = (ids: readonly number[]): Mesh => ({ ...surface, indices: Uint32Array.from(ids) });
  if (rock.length === 0) return surface;
  return merge([part(rest), ribbonUV(part(rock), TERRAIN_CRAG, trueBand(ROW), rng, MAP)]);
}
