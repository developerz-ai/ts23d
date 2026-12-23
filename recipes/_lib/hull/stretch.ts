// How far a texture strip is pulled out of its real scale, measured on a built mesh: world metres
// per metre of strip, per triangle, along the worst direction. 1 is true scale; `steel_painted`
// squeezed into one band over a 1.5 m hull plate is 3, which is what turned its paint chips into
// black dashes. Recipe tests hold their big plates to it (`stretchedShare`).

import {
  dmath,
  type Mesh,
  materialOf,
  type StripId,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { cornersOf, cross } from './bands.ts';

/** World metres per strip metre in the worst direction of one triangle (Infinity: no UV area). */
function stretchOf(
  p: readonly [Vec3, Vec3, Vec3],
  st: readonly (readonly [number, number])[],
): number {
  const [s0 = [0, 0], s1 = [0, 0], s2 = [0, 0]] = st;
  const [a1, b1, a2, b2] = [s1[0] - s0[0], s1[1] - s0[1], s2[0] - s0[0], s2[1] - s0[1]];
  const det = a1 * b2 - a2 * b1;
  if (Math.abs(det) < 1e-9) return Infinity;
  // World step per strip metre along U and V: the columns whose larger singular value we want.
  const step = (k: number, x: number, y: number): number =>
    (((p[1][k] ?? 0) - (p[0][k] ?? 0)) * x + ((p[2][k] ?? 0) - (p[0][k] ?? 0)) * y) / det;
  let [e, f, g] = [0, 0, 0];
  for (const k of [0, 1, 2]) {
    const [u, v] = [step(k, b2, -b1), step(k, -a2, a1)];
    e += u * u;
    f += u * v;
    g += v * v;
  }
  return Math.sqrt((e + g + dmath.hypot(e - g, 2 * f)) / 2);
}

/**
 * Share of the area on `strips` (0..1) stretched more than `limit` times; NaN when nothing lies on
 * them, so that no limit holds for paint that never arrived. The strips are told by the row the
 * vertices sit on, so call it on a mesh of the compile that maps them.
 */
export function stretchedShare(m: Mesh, strips: readonly StripId[], limit = 1.3): number {
  const rects = strips.map((id) => ({ r: stripRect(id), vm: materialOf(id).recipe.scaleMetres }));
  let [all, bad] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const q = cornersOf(m, t);
    const mid = (q[0].uv[1] + q[1].uv[1] + q[2].uv[1]) / 3;
    const on = rects.find(({ r }) => mid > r.v0 && mid < r.v1);
    if (!on) continue;
    const { r, vm } = on;
    const area = dmath.norm(cross(q[0].p, q[1].p, q[2].p)) / 2;
    const st = q.map(({ uv }): readonly [number, number] => [
      (uv[0] / (r.u1 - r.u0)) * r.metres,
      ((uv[1] - r.v0) / (r.v1 - r.v0)) * vm,
    ]);
    all += area;
    if (stretchOf([q[0].p, q[1].p, q[2].p], st) > limit) bad += area;
  }
  return bad / all;
}

/** Closer than this to a strip's border (share of a row), a corner counts as lying on it. */
const ON = 1e-3;

/** Share of a mesh's area (0..1) that lies on `strips`, all three corners of a triangle on the same one: a
 *  panel that fell off its paint, or runs off it into the next strip, shows here. */
export function coveredShare(m: Mesh, strips: readonly StripId[]): number {
  const rects = strips.map((id) => stripRect(id));
  let [all, on] = [0, 0];
  for (let t = 0; t < m.indices.length; t += 3) {
    const q = cornersOf(m, t);
    const area = dmath.norm(cross(q[0].p, q[1].p, q[2].p)) / 2;
    all += area;
    const slack = (r: { v0: number; v1: number }): number => ON * (r.v1 - r.v0);
    if (rects.some((r) => q.every(({ uv }) => uv[1] > r.v0 - slack(r) && uv[1] < r.v1 + slack(r))))
      on += area;
  }
  return on / all;
}

/**
 * Triangles whose corners sit on different strips, so the texture between them runs through every
 * material in between. The usual cause: colours matched to a strip by `restrip` after wear had
 * already darkened some of the vertices. Cells (V ≥ 0.875) are left out.
 */
export function acrossStrips(m: Mesh): number {
  const plain = stripRect('plain');
  const rowH = plain.v1 - plain.v0;
  let n = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const vs = cornersOf(m, t).map((q) => q.uv[1] / rowH);
    const [lo, hi] = [Math.min(...vs), Math.max(...vs)];
    // A corner on the border belongs to either strip.
    if (hi * rowH < 0.875 && hi > Math.floor(lo + ON) + 1 + ON) n++;
  }
  return n;
}
