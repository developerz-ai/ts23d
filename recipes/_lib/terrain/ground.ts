// The terrain tiles' ground (mountain_range, real_valley): its UVs and the conifers on it. The library's per-triangle ground strips switch material at every triangle border
// and squeeze each triangle's V on its own, which renders as diagonal stripe banding over every
// slope; here the surface stays welded, its colour lives in smooth per-vertex blends, and one
// near-white material painted at map scale (materials.ts) gives it grain.

import {
  dmath,
  type Mesh,
  MeshBuilder,
  mappedOnto,
  type Rng,
  stripRect,
  type TerrainGrid,
  type Vec3,
} from '@developerz.ai/ts23d';
import { TERRAIN_GROUND } from './materials.ts';
import { STRIP_INSET } from './strip-inset.ts';

/** Ground metres across the usable part of one row of the ground material. */
const BAND = 128 * (1 - 2 * STRIP_INSET);

/**
 * A `heightfield` surface laid on the ground material in plan, at one scale both ways. V runs up and
 * down the material's row by turns, and it turns on a row of the mesh: a triangle that reached over a
 * turn got nearly the same V at both ends, a streak right across the tile. So the material is drawn at
 * the scale nearest to life at which a whole number of rows fills it.
 */
export function groundUV(
  m: Mesh,
  cells: readonly [number, number],
  rect: readonly [number, number, number, number],
): Mesh {
  const r = stripRect(TERRAIN_GROUND);
  const uvs = new Float32Array(m.uvs.length);
  const deep = (rect[3] - rect[1]) / cells[1];
  const band = deep * Math.max(1, Math.round(BAND / deep));
  const span = (1024 * band) / BAND;
  for (let i = 0; i < m.positions.length / 3; i++) {
    const x = m.positions[i * 3] ?? 0;
    const t = ((m.positions[i * 3 + 1] ?? 0) - rect[1]) / band;
    const f = t - 2 * Math.floor(t / 2);
    uvs[i * 2] = r.u0 + (x / span) * (r.u1 - r.u0);
    uvs[i * 2 + 1] =
      r.v0 + (r.v1 - r.v0) * (STRIP_INSET + (f <= 1 ? f : 2 - f) * (1 - 2 * STRIP_INSET));
  }
  return mappedOnto({ ...m, uvs }, TERRAIN_GROUND);
}

/**
 * Height of a `heightfield` surface as it is drawn, at any (x, y) on it: the plane of the triangle
 * over the point, not the field it was sampled from (a far mesh cuts metres off a crest).
 */
export function drawnHeight(
  surface: Mesh,
  cells: readonly [number, number],
  rect: readonly [number, number, number, number],
): (x: number, y: number) => number {
  const [cx, cy] = cells;
  const z = (i: number, j: number): number => surface.positions[(j * (cx + 1) + i) * 3 + 2] ?? 0;
  return (x, y) => {
    const fx = Math.min(cx, Math.max(0, ((x - rect[0]) / (rect[2] - rect[0])) * cx));
    const fy = Math.min(cy, Math.max(0, ((y - rect[1]) / (rect[3] - rect[1])) * cy));
    const i = Math.min(cx - 1, Math.floor(fx));
    const j = Math.min(cy - 1, Math.floor(fy));
    const [u, v] = [fx - i, fy - j];
    const [a, c] = [z(i, j), z(i + 1, j + 1)];
    // Each cell is split along its (i, j) → (i + 1, j + 1) diagonal.
    if (u >= v) return a + (z(i + 1, j) - a) * u + (c - z(i + 1, j)) * v;
    return a + (c - z(i, j + 1)) * u + (z(i, j + 1) - a) * v;
  };
}

/**
 * `count` conifer impostors (3-sided spires, 3 triangles) where `forest(x, y)`
 * (0..1) is high, its foot under the lowest ground round it by `height`. Sizes in metres.
 */
export function conifers(
  g: TerrainGrid,
  height: (x: number, y: number) => number,
  forest: (x: number, y: number) => number,
  count: number,
  size: { readonly height: [number, number]; readonly radius: number },
  color: Vec3,
  rng: Rng,
): Mesh {
  const r = stripRect(TERRAIN_GROUND);
  const uv: [number, number] = [r.u0 + 0.01, (r.v0 + r.v1) / 2];
  const mb = new MeshBuilder();
  const [x0, y0, x1, y1] = g.rect;
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 12; tries++) {
    const x = x0 + rng.next() * (x1 - x0);
    const y = y0 + rng.next() * (y1 - y0);
    if (rng.next() > forest(x, y)) continue;
    placed++;
    const h = size.height[0] + rng.next() * (size.height[1] - size.height[0]);
    const rad = size.radius * (0.7 + 0.5 * rng.next());
    const a0 = rng.next() * Math.PI * 2;
    const k = 0.75 + 0.35 * rng.next();
    const tint: Vec3 = [color[0] * k, color[1] * k, color[2] * k];
    const ring = [0, 1, 2].map((s): [number, number] => {
      const a = a0 + (s / 3) * Math.PI * 2;
      return [x + dmath.cos(a) * rad, y + dmath.sin(a) * rad];
    });
    const z = Math.min(height(x, y), ...ring.map((p) => height(p[0], p[1]))) - 0.4;
    const top: Vec3 = [x, y, height(x, y) + h];
    const base = ring.map((p): Vec3 => [p[0], p[1], z]);
    for (let s = 0; s < 3; s++) {
      const p = base[s] ?? top;
      const q = base[(s + 1) % 3] ?? top;
      const e1: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const e2: Vec3 = [top[0] - p[0], top[1] - p[1], top[2] - p[2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1];
      const ny = e1[2] * e2[0] - e1[0] * e2[2];
      const nz = e1[0] * e2[1] - e1[1] * e2[0];
      const l = dmath.hypot(nx, ny, nz) || 1;
      const n: Vec3 = [nx / l, ny / l, nz / l];
      const dark: Vec3 = [tint[0] * 0.7, tint[1] * 0.7, tint[2] * 0.7];
      mb.tri(
        mb.vertex({ p, n, uv, color: dark }),
        mb.vertex({ p: q, n, uv, color: dark }),
        mb.vertex({ p: top, n, uv, color: tint }),
      );
    }
  }
  return mappedOnto(mb.build(), TERRAIN_GROUND);
}
