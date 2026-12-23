// Far shut lines: the two panels of a line split it at stations of their own, and on a coarse skin
// one's chords cut the other's corners: a black wedge stands open between them. Here the finer edge
// is laid on the coarser one's chords, so both follow one polyline and only the shut line is left.

import type { Mesh, Vec3 } from '@developerz.ai/ts23d';
import { cross, dmath, length, sub } from '@developerz.ai/ts23d';

const at = (m: Mesh, v: number): Vec3 => [
  m.positions[v * 3] ?? 0,
  m.positions[v * 3 + 1] ?? 0,
  m.positions[v * 3 + 2] ?? 0,
];

/** How far a corner may move, metres: more than any chord of the far skin is off. */
const REACH = 0.12;
/** From how near it takes the other side's corner. */
const SNAP = 0.03;

const apart = (p: Vec3, q: Vec3): number =>
  dmath.hypot(p[0] - q[0], dmath.hypot(p[1] - q[1], p[2] - q[2]));

const key = (p: Vec3): string => p.map((c) => Math.round(c * 1e4)).join();

/** Key of the one of `corners` nearest to `q`: a corner is taken once, or two would fall together. */
function nearest(q: Vec3, corners: readonly Vec3[]): string {
  let best: Vec3 | null = null;
  for (const c of corners) if (!best || apart(c, q) < apart(best, q)) best = c;
  return best ? key(best) : '';
}

/** The open edges of a sheet: those only one triangle has. */
export function openEdges(m: Mesh): [Vec3, Vec3][] {
  const seen = new Map<string, { edge: [Vec3, Vec3]; n: number }>();
  for (let t = 0; t < m.indices.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = at(m, m.indices[t + k] ?? 0);
      const b = at(m, m.indices[t + ((k + 1) % 3)] ?? 0);
      const id = [key(a), key(b)].sort().join('|');
      const e = seen.get(id);
      if (e) e.n++;
      else seen.set(id, { edge: [a, b], n: 1 });
    }
  return [...seen.values()].filter((e) => e.n === 1).map((e) => e.edge);
}

/** The point of an edge nearest to `p`. */
export function onEdge(p: Vec3, [a, b]: readonly [Vec3, Vec3]): Vec3 {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1;
  const t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l2;
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
}

/** Whether a point lies along an open edge of `to`: a line between panels is a station of the skin, and where
 *  the skin curves in plan its points are up to a decimetre off any one x. */
export function beside(to: Mesh, within = 0.06): (p: Vec3) => boolean {
  const rail = openEdges(to);
  return (p) => rail.some((e) => apart(p, onEdge(p, e)) < within);
}

/**
 * `m` with the corners of its edge at `line` moved onto the open edges of `to` there, and
 * `off` metres along the car from them: a shut line beside a panel that opens, nothing between two
 * that do not.
 */
export function laidOn(m: Mesh, to: Mesh, line: (p: Vec3) => boolean, off = 0): Mesh {
  const rail = openEdges(to).filter(([a, b]) => line(a) && line(b));
  const own = openEdges(m).filter(([a, b]) => line(a) && line(b));
  const corners = own.flat();
  const positions = new Float32Array(m.positions);
  for (let v = 0; v < positions.length / 3; v++) {
    const p = at(m, v);
    if (!corners.some((c) => apart(c, p) < 1e-5)) continue;
    let best: Vec3 | null = null;
    for (const e of rail) {
      const q = onEdge(p, e);
      if (apart(p, q) < REACH && (!best || apart(p, q) < apart(p, best))) best = q;
    }
    // Beside one of the other side's corners, that corner: laid next to it, the chord cuts it off.
    const corner = rail.flat().find((q) => apart(q, p) < SNAP && nearest(q, corners) === key(p));
    if (corner) best = corner;
    if (best) positions.set([best[0] + off, best[1], best[2]], v * 3);
  }
  return { ...m, positions };
}

/** Without the faces a move has closed up: two corners laid on one point leave nothing between them. */
function whole(m: Mesh): Mesh {
  const kept: number[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [i, j, k] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const [a, b, c] = [at(m, i), at(m, j), at(m, k)];
    if (length(cross(sub(b, a), sub(c, a))) > 1e-6) kept.push(i, j, k);
  }
  return { ...m, indices: new Uint32Array(kept) };
}

/**
 * Two sheets of one skin that meet along a seam, sewn: each edge laid on the other in turn until both follow
 * one line. (Only one side laid on the other left that one's own bulge standing 3 cm proud: a black blade.)
 */
export function sewn(a: Mesh, b: Mesh): [Mesh, Mesh] {
  let [p, q] = [a, b];
  for (let pass = 0; pass < 3; pass++) {
    const near = [beside(p), beside(q)] as const;
    const line = (v: Vec3): boolean => near[0](v) && near[1](v);
    p = laidOn(p, q, line);
    q = laidOn(q, p, line);
  }
  return [whole(p), whole(q)];
}
