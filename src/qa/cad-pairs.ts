// Crossing triangle pairs of one CAD tessellation through a bounding-box tree walked against
// itself (each overlapping pair of boxes visited once, no seen-set). `crossingPairs`
// (self-intersect.ts) hashes triangles into a uniform grid and compares every pair per cell: on
// a kernel's fans and slivers (a disc cap is one fan; a planar face spans its boundary with long
// thin triangles) one cell holds thousands of triangles and its seen-set ran out of memory on a
// 30k-triangle cylinder. Whole node pairs that cannot cross are skipped (cad-prune.ts); pairs
// that share a welded corner, or where one triangle lies wholly on one side of the other's plane,
// are rejected before the exact edge-through-triangle test (the one `crossingPairs` uses).

import { noCrossing } from './cad-prune.ts';
import { buildTree } from './cad-tree.ts';
import { segmentHitsTriangle } from './self-intersect.ts';

type V = readonly [number, number, number];

export interface Crossings {
  readonly count: number;
  /** Centroid of the first crossing triangle's box (absent when none cross). */
  readonly at?: V;
}

/** Crossing pairs among all triangles; `weld[v]` names the corner a vertex shares with its twins. */
export function cadCrossings(
  P: ArrayLike<number>,
  indices: ArrayLike<number>,
  weld: Int32Array,
): Crossings {
  const n = Math.floor(indices.length / 3);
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
    plane.set(
      [
        nx,
        ny,
        nz,
        nx * (tri[t * 9] ?? 0) + ny * (tri[t * 9 + 1] ?? 0) + nz * (tri[t * 9 + 2] ?? 0),
      ],
      t * 4,
    );
  }
  const corner = (t: number, c: number): V => [
    tri[t * 9 + c * 3] ?? 0,
    tri[t * 9 + c * 3 + 1] ?? 0,
    tri[t * 9 + c * 3 + 2] ?? 0,
  ];
  /** Does every corner of `b` lie on one side of `a`'s plane (or on it)? Then they cannot cross. */
  const oneSide = (a: number, b: number): boolean => {
    let [pos, neg] = [false, false];
    for (let c = 0; c < 3; c++) {
      const s =
        (plane[a * 4] ?? 0) * (tri[b * 9 + c * 3] ?? 0) +
        (plane[a * 4 + 1] ?? 0) * (tri[b * 9 + c * 3 + 1] ?? 0) +
        (plane[a * 4 + 2] ?? 0) * (tri[b * 9 + c * 3 + 2] ?? 0) -
        (plane[a * 4 + 3] ?? 0);
      if (s > 0) pos = true;
      else if (s < 0) neg = true;
    }
    return !(pos && neg);
  };
  const edgesPierce = (a: number, b: number): boolean => {
    for (let c = 0; c < 3; c++)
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
    return false;
  };
  let count = 0;
  let at: V | undefined;
  const test = (a: number, b: number): void => {
    for (let k = 0; k < 3; k++)
      if (
        (tbox[a * 6 + k] ?? 0) > (tbox[b * 6 + 3 + k] ?? 0) ||
        (tbox[b * 6 + k] ?? 0) > (tbox[a * 6 + 3 + k] ?? 0)
      )
        return;
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const va = indices[a * 3 + i] ?? 0;
        const vb = indices[b * 3 + j] ?? 0;
        if ((weld[va] ?? va) === (weld[vb] ?? vb)) return;
      }
    if (oneSide(a, b) || oneSide(b, a)) return;
    if (!edgesPierce(a, b) && !edgesPierce(b, a)) return;
    count++;
    const mid = (k: number): number => ((tbox[a * 6 + k] ?? 0) + (tbox[a * 6 + 3 + k] ?? 0)) / 2;
    at ??= [mid(0), mid(1), mid(2)];
  };
  const ids = Int32Array.from({ length: n * 3 }, (_, i) => {
    const v = indices[i] ?? 0;
    return weld[v] ?? v;
  });
  const tree = buildTree(tbox, plane, tri, ids, n);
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
