// Crossing or overlapping triangle pairs of one CAD tessellation through a bounding-box tree
// walked against itself (each overlapping pair of boxes visited once, no seen-set).
// `crossingPairs` (self-intersect.ts) hashes triangles into a uniform grid and compares every pair
// per cell: on a kernel's fans and slivers (a disc cap is one fan; a planar face spans its boundary
// with long thin triangles) one cell holds thousands of triangles and its seen-set ran out of
// memory on a 30k-triangle cylinder. Whole node pairs that cannot meet are skipped (cad-prune.ts).
// Per pair: a shared edge is contact, not a crossing; a pair sharing one corner meets beyond it
// only where an edge opposite that corner pierces the other triangle; coplanar triangles of two
// shells, or facing opposite ways, are tested for area overlap in their plane (cad-coplanar.ts);
// the rest are rejected when one lies wholly on one side of the other's plane, then go to the
// exact edge-through-triangle test (the one `crossingPairs` uses).

import { coplanarOverlap } from './cad-coplanar.ts';
import { noCrossing } from './cad-prune.ts';
import { buildTree, FLAT } from './cad-tree.ts';
import { segmentHitsTriangle } from './self-intersect.ts';

type V = readonly [number, number, number];

export interface Crossings {
  readonly count: number;
  /** Centroid of the first crossing triangle's box (absent when none cross). */
  readonly at?: V;
}

/**
 * Crossing or overlapping pairs among all triangles; `weld[v]` names the corner a vertex shares
 * with its twins, `shellOf[t]` the shell triangle t belongs to (cad-mesh.ts).
 */
export function cadCrossings(
  P: ArrayLike<number>,
  indices: ArrayLike<number>,
  weld: Int32Array,
  shellOf: Int32Array,
): Crossings {
  const n = Math.floor(indices.length / 3);
  const ids = Int32Array.from({ length: n * 3 }, (_, i) => {
    const v = indices[i] ?? 0;
    return weld[v] ?? v;
  });
  const tri = new Float64Array(n * 9);
  const tbox = new Float64Array(n * 6);
  const plane = new Float64Array(n * 4);
  for (let t = 0; t < n; t++) {
    for (let c = 0; c < 3; c++)
      for (let k = 0; k < 3; k++)
        tri[t * 9 + c * 3 + k] = P[(indices[t * 3 + c] ?? 0) * 3 + k] ?? 0;
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [tri[t * 9 + k] ?? 0, tri[t * 9 + 3 + k] ?? 0, tri[t * 9 + 6 + k] ?? 0];
      tbox[t * 6 + k] = Math.min(a, b, c);
      tbox[t * 6 + 3 + k] = Math.max(a, b, c);
    }
    const [e, f] = [0, 1].map((j) =>
      [0, 1, 2].map((k) => (tri[t * 9 + (j + 1) * 3 + k] ?? 0) - (tri[t * 9 + k] ?? 0)),
    ) as [number[], number[]];
    const nx = (e[1] ?? 0) * (f[2] ?? 0) - (e[2] ?? 0) * (f[1] ?? 0);
    const ny = (e[2] ?? 0) * (f[0] ?? 0) - (e[0] ?? 0) * (f[2] ?? 0);
    const nz = (e[0] ?? 0) * (f[1] ?? 0) - (e[1] ?? 0) * (f[0] ?? 0);
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    const [ux, uy, uz] = [nx / len, ny / len, nz / len];
    plane.set(
      [
        ux,
        uy,
        uz,
        ux * (tri[t * 9] ?? 0) + uy * (tri[t * 9 + 1] ?? 0) + uz * (tri[t * 9 + 2] ?? 0),
      ],
      t * 4,
    );
  }
  const corner = (t: number, c: number): V => [
    tri[t * 9 + c * 3] ?? 0,
    tri[t * 9 + c * 3 + 1] ?? 0,
    tri[t * 9 + c * 3 + 2] ?? 0,
  ];
  /** Signed distance of corner c of `b` from `a`'s (unit) plane. */
  const dist = (a: number, b: number, c: number): number =>
    (plane[a * 4] ?? 0) * (tri[b * 9 + c * 3] ?? 0) +
    (plane[a * 4 + 1] ?? 0) * (tri[b * 9 + c * 3 + 1] ?? 0) +
    (plane[a * 4 + 2] ?? 0) * (tri[b * 9 + c * 3 + 2] ?? 0) -
    (plane[a * 4 + 3] ?? 0);
  /** Does every corner of `b` lie on one side of `a`'s plane (or on it)? Then they cannot cross. */
  const oneSide = (a: number, b: number): boolean => {
    let [pos, neg] = [false, false];
    for (let c = 0; c < 3; c++) {
      const s = dist(a, b, c);
      if (s > 0) pos = true;
      else if (s < 0) neg = true;
    }
    return !(pos && neg);
  };
  const inPlane = (a: number, b: number): boolean =>
    Math.abs(dist(a, b, 0)) <= FLAT &&
    Math.abs(dist(a, b, 1)) <= FLAT &&
    Math.abs(dist(a, b, 2)) <= FLAT;
  /** Does an edge of `a` (only the one opposite corner `skip`, when given) pierce `b`? */
  const edgesPierce = (a: number, b: number, skip = -1): boolean => {
    for (let c = 0; c < 3; c++) {
      if (skip >= 0 && c !== (skip + 1) % 3) continue;
      if (
        segmentHitsTriangle(
          corner(a, c),
          corner(a, (c + 1) % 3),
          corner(b, 0),
          corner(b, 1),
          corner(b, 2),
        )
      )
        return true;
    }
    return false;
  };
  let count = 0;
  let at: V | undefined;
  /** Do a and b cross or overlap? Contact confined to shared corners or a shared edge is not. */
  const meets = (a: number, b: number): boolean => {
    let shared = 0;
    let [ca, cb] = [-1, -1];
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        if (ids[a * 3 + i] === ids[b * 3 + j]) {
          shared++;
          [ca, cb] = [i, j];
        }
    if (shared >= 2) return false;
    if (inPlane(a, b) && inPlane(b, a)) {
      const facing = dot3(a, b) > 0;
      if (facing && shellOf[a] === shellOf[b]) return false;
      return coplanarOverlap(tri, a, b, [
        plane[a * 4] ?? 0,
        plane[a * 4 + 1] ?? 0,
        plane[a * 4 + 2] ?? 0,
      ]);
    }
    if (oneSide(a, b) || oneSide(b, a)) return false;
    // Sharing one corner, they meet beyond it only where an opposite edge pierces the other.
    if (shared === 1) return edgesPierce(a, b, ca) || edgesPierce(b, a, cb);
    return edgesPierce(a, b) || edgesPierce(b, a);
  };
  const dot3 = (a: number, b: number): number =>
    (plane[a * 4] ?? 0) * (plane[b * 4] ?? 0) +
    (plane[a * 4 + 1] ?? 0) * (plane[b * 4 + 1] ?? 0) +
    (plane[a * 4 + 2] ?? 0) * (plane[b * 4 + 2] ?? 0);
  const test = (a: number, b: number): void => {
    for (let k = 0; k < 3; k++)
      if (
        (tbox[a * 6 + k] ?? 0) > (tbox[b * 6 + 3 + k] ?? 0) ||
        (tbox[b * 6 + k] ?? 0) > (tbox[a * 6 + 3 + k] ?? 0)
      )
        return;
    if (!meets(a, b)) return;
    count++;
    const mid = (k: number): number => ((tbox[a * 6 + k] ?? 0) + (tbox[a * 6 + 3 + k] ?? 0)) / 2;
    at ??= [mid(0), mid(1), mid(2)];
  };
  const tree = buildTree(tbox, plane, tri, ids, n, P, shellOf);
  const { node, order } = tree;
  const leaf = (x: number): boolean => (node[x * 4] ?? -1) < 0;
  const slots = (x: number): [number, number] => [node[x * 4 + 2] ?? 0, node[x * 4 + 3] ?? 0];
  const across = (x: number, y: number): void => {
    if (noCrossing(tree, x, y)) return;
    if (leaf(x) && leaf(y)) {
      const [xs, xn] = slots(x);
      const [ys, yn] = slots(y);
      for (let i = xs; i < xs + xn; i++)
        for (let j = ys; j < ys + yn; j++) test(order[i] ?? 0, order[j] ?? 0);
      return;
    }
    const [big, small] = leaf(y) || (!leaf(x) && slots(x)[1] >= slots(y)[1]) ? [x, y] : [y, x];
    across(node[big * 4] ?? 0, small);
    across(node[big * 4 + 1] ?? 0, small);
  };
  const within = (x: number): void => {
    if (noCrossing(tree, x, x)) return;
    if (leaf(x)) {
      const [s, c] = slots(x);
      for (let i = s; i < s + c; i++)
        for (let j = i + 1; j < s + c; j++) test(order[i] ?? 0, order[j] ?? 0);
      return;
    }
    const [l, r] = [node[x * 4] ?? 0, node[x * 4 + 1] ?? 0];
    within(l);
    within(r);
    across(l, r);
  };
  if (n > 1) within(0);
  return at ? { count, at } : { count };
}
