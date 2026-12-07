// Do two triangles in one plane overlap with positive area (cad-pairs.ts)? Two solids merged
// without a boolean leave such pairs (boxes offset along one axis share coplanar side faces; two
// bodies touching face to face leave a zero-thickness wall), and no edge pierces the other
// triangle, so the 3D crossing test misses them. A shared boundary is not an overlap: adjacent
// triangles meet along an edge, and touching within FLAT counts as touching.

import { FLAT } from './cad-tree.ts';

type P2 = readonly [number, number];

/** Side of p from line a→b: ±1 when farther than FLAT from it, 0 on it. */
function side(a: P2, b: P2, p: P2): number {
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
  const o = ux * (p[1] - a[1]) - uy * (p[0] - a[0]);
  const tol = FLAT * Math.sqrt(ux * ux + uy * uy);
  return o > tol ? 1 : o < -tol ? -1 : 0;
}

const properCross = (p: P2, q: P2, r: P2, s: P2): boolean =>
  side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0;

function strictlyIn(t: readonly P2[], p: P2): boolean {
  const [a, b, c] = t as [P2, P2, P2];
  const s = [side(a, b, p), side(b, c, p), side(c, a, p)];
  return s.every((v) => v > 0) || s.every((v) => v < 0);
}

/**
 * `tri`: per triangle its three corners (xyz); `normal`: a normal of their shared plane. The
 * triangles are projected onto the axis plane the normal is closest to.
 */
export function coplanarOverlap(
  tri: ArrayLike<number>,
  a: number,
  b: number,
  normal: readonly [number, number, number],
): boolean {
  const n = normal.map(Math.abs);
  const drop =
    (n[0] ?? 0) >= (n[1] ?? 0) && (n[0] ?? 0) >= (n[2] ?? 0)
      ? 0
      : (n[1] ?? 0) >= (n[2] ?? 0)
        ? 1
        : 2;
  const [i, j] = [(drop + 1) % 3, (drop + 2) % 3];
  const flat = (t: number): P2[] =>
    [0, 1, 2].map((c): P2 => [tri[t * 9 + c * 3 + i] ?? 0, tri[t * 9 + c * 3 + j] ?? 0]);
  const [A, B] = [flat(a), flat(b)];
  for (let x = 0; x < 3; x++)
    for (let y = 0; y < 3; y++)
      if (properCross(A[x] as P2, A[(x + 1) % 3] as P2, B[y] as P2, B[(y + 1) % 3] as P2))
        return true;
  const mid = (t: readonly P2[]): P2 => [
    ((t[0]?.[0] ?? 0) + (t[1]?.[0] ?? 0) + (t[2]?.[0] ?? 0)) / 3,
    ((t[0]?.[1] ?? 0) + (t[1]?.[1] ?? 0) + (t[2]?.[1] ?? 0)) / 3,
  ];
  // No boundaries cross: they overlap only if one lies inside the other (equal ones included).
  return (
    [...B, mid(B)].some((p) => strictlyIn(A, p)) || [...A, mid(A)].some((p) => strictlyIn(B, p))
  );
}
