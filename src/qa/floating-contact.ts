// Contact the sparse surface samples miss (`floating-parts`): a post sunk 3 cm into its base has
// no sample within 2 cm of the base's skin, a 3 m rail through two 4 cm posts has none near
// either, and a probe through the middle of an open nose skin has none at all. Each edge of `a`
// is clipped to `b`'s box and measured against `b`'s triangles exactly (segment-contact.ts): an
// edge that passes through a triangle, or comes within reach of one anywhere along its length,
// is contact, whether `b` is closed or an open sheet. A part wholly inside a hollow closed part
// and clear of its walls crosses nothing: it still floats.

import type { Bounds, Mesh, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { meshBounds, triangleGrid } from './geometry-cache.ts';
import { clipSegment, nearestOnSegment, pieceFor } from './segment-contact.ts';

/** Longest stretch of an edge searched at once among `m`'s triangles. */
function pieceOf(m: Mesh): number {
  const b = meshBounds(m);
  return pieceFor(dmath.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]));
}

/** Every triangle edge of `a`, cut to where it passes `box` (+`pad`); an edge two triangles
 *  share comes twice, which costs little next to finding them. Return true from `visit` to stop. */
function eachEdge(
  a: Mesh,
  box: Bounds,
  pad: number,
  visit: (p: Vec3, q: Vec3) => boolean,
): boolean {
  const P = a.positions;
  const I = a.indices;
  const lo: Vec3 = [box.min[0] - pad, box.min[1] - pad, box.min[2] - pad];
  const hi: Vec3 = [box.max[0] + pad, box.max[1] + pad, box.max[2] + pad];
  const at = (i: number): Vec3 => [P[i * 3] ?? 0, P[i * 3 + 1] ?? 0, P[i * 3 + 2] ?? 0];
  // Only a triangle that reaches the box has an edge that passes it.
  for (const t of triangleGrid(a).bvh.within(lo, hi))
    for (let e = 0; e < 3; e++) {
      const p = at(I[t * 3 + e] ?? 0);
      const q = at(I[t * 3 + ((e + 1) % 3)] ?? 0);
      const cut = clipSegment(p, q, lo, hi);
      if (cut && visit(cut[0], cut[1])) return true;
    }
  return false;
}

/** An edge of `a` passes through a triangle of `b` or comes within `eps` of one. */
export function edgesTouch(a: Mesh, b: Mesh, eps: number): boolean {
  const { bvh } = triangleGrid(b);
  const piece = pieceOf(b);
  return eachEdge(
    a,
    meshBounds(b),
    eps,
    (p, q) => nearestOnSegment(p, q, bvh, eps, eps, piece) !== null,
  );
}

/** Least distance from `a`'s edges to `b`'s surface, searched out to `reach`. */
export function edgeGap(a: Mesh, b: Mesh, reach: number): number {
  const { bvh } = triangleGrid(b);
  const piece = pieceOf(b);
  let best = reach;
  eachEdge(a, meshBounds(b), reach, (p, q) => {
    best = nearestOnSegment(p, q, bvh, 0, best, piece)?.gap ?? best;
    return best <= 0;
  });
  return best;
}
