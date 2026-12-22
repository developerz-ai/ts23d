// Two measures of a wooden thing, for tests: does the grain climb the staves, and how many separate
// boards does a flat top have.

import type { Mesh } from '@developerz.ai/ts23d';

/** A triangle's three vertex numbers. */
const corners = (m: Mesh, t: number): readonly [number, number, number] => [
  m.indices[t] ?? 0,
  m.indices[t + 1] ?? 0,
  m.indices[t + 2] ?? 0,
];
const at = (m: Mesh, v: number, k: 0 | 1 | 2): number => m.positions[v * 3 + k] ?? 0;

/**
 * Of the triangles with one level edge and a height of `tall` metres or more (the sides of staves), the
 * share whose grain (U) climbs: along the level edge it does not move, because it runs square to it, and
 * from there to the third corner it does.
 */
export function uprightShare(m: Mesh, tall = 0): number {
  let [up, all] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = corners(m, t);
    const z = [a, b, c].map((v) => at(m, v, 2));
    if (Math.max(...z) - Math.min(...z) < Math.max(tall, 1e-4)) continue;
    const level = (
      [
        [a, b, c],
        [b, c, a],
        [c, a, b],
      ] as const
    ).find(([p, q]) => Math.abs(at(m, p, 2) - at(m, q, 2)) < 1e-6);
    if (!level) continue;
    all++;
    const [p, q, tip] = level.map((v) => m.uvs[v * 2] ?? 0);
    const moves = (from = 0, to = 0): boolean => Math.abs(from - to) >= 1e-6;
    if (!moves(p, q) && moves(p, tip)) up++;
  }
  return all === 0 ? 0 : up / all;
}

/** The boards of a top at height `z`: their extents along Y, joined where they touch or overlap. */
export function boardsAt(m: Mesh, z: number): readonly (readonly [number, number])[] {
  const spans: [number, number][] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const tri = corners(m, t);
    if (tri.some((v) => Math.abs(at(m, v, 2) - z) > 1e-4)) continue;
    const y = tri.map((v) => at(m, v, 1));
    spans.push([Math.min(...y), Math.max(...y)]);
  }
  spans.sort((p, q) => p[0] - q[0]);
  const joined: [number, number][] = [];
  for (const [lo, hi] of spans) {
    const last = joined.at(-1);
    if (last && lo < last[1] + 1e-4) last[1] = Math.max(last[1], hi);
    else joined.push([lo, hi]);
  }
  return joined;
}

/**
 * Metres of wood one texel covers across the strip, over the triangles `where` picks (by unit normal):
 * the coarsest of them, Infinity where a face is smeared from one line of texels, or where there is no such
 * face. A sheet `size` texels high has rows of 32 at 2048, so a board painted into one row is a blur from
 * arm's length.
 */
export function texelAcross(
  m: Mesh,
  size: number,
  where: (n: readonly number[]) => boolean,
): number {
  let worst = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = corners(m, t);
    const [e, f] = [b, c].map((v) => ([0, 1, 2] as const).map((k) => at(m, v, k) - at(m, a, k)));
    const [ex = 0, ey = 0, ez = 0] = e ?? [];
    const [fx = 0, fy = 0, fz = 0] = f ?? [];
    const n = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
    const area = Math.sqrt(n.reduce((s, x) => s + x * x, 0));
    if (area < 1e-9 || !where(n.map((x) => x / area))) continue;
    const v = (i: number): number => m.uvs[i * 2 + 1] ?? 0;
    // The gradient of V over the triangle's own plane, in texels a metre.
    const [p, q] = [v(b) - v(a), v(c) - v(a)];
    const [ee, ef, ff] = [
      ex * ex + ey * ey + ez * ez,
      ex * fx + ey * fy + ez * fz,
      fx * fx + fy * fy + fz * fz,
    ];
    const g = Math.sqrt(Math.max(0, (p * p * ff - 2 * p * q * ef + q * q * ee) / (area * area)));
    worst = Math.max(worst, g > 1e-9 ? 1 / (g * size) : Infinity);
  }
  return worst > 0 ? worst : Infinity;
}
