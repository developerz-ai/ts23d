// Node pairs of the cad-tree.ts tree that cannot hold a crossing or overlapping triangle pair, so
// cad-pairs.ts never enumerates their triangles. So skip: disjoint boxes; two nodes of one shell
// in one plane facing one way (a planar B-rep face, fans and slivers included: within a shell they
// tile the face); two nodes round one shared corner whose fan cannot cross itself (a cone's apex,
// cad-hub.ts); a flat node with the other's whole box on one side of its plane (a disc cap against
// the cone wall it bounds; `beside`). Coplanar triangles of different shells, or facing opposite
// ways, are compared in the plane (cad-coplanar.ts). Crossings shallower than FLAT (1 µm) are not
// counted.

import { FLAT, type Tree } from './cad-tree.ts';

/** Unit normals this parallel (cos ≥) may name one plane; the extents decide (`facing`). */
const PARALLEL = 1 - 1e-9;

const planeAt = (flat: readonly number[], x: number): [number, number, number, number] => [
  flat[x * 4] ?? Number.NaN,
  flat[x * 4 + 1] ?? Number.NaN,
  flat[x * 4 + 2] ?? Number.NaN,
  flat[x * 4 + 3] ?? Number.NaN,
];

/** Largest |a·c − d| over the 8 corners of node y's box (exact: the function is linear). */
function reach(t: Tree, y: number, a: readonly number[], d: number): number {
  let most = 0;
  for (let c = 0; c < 8; c++) {
    const s =
      (a[0] ?? 0) * (t.box[y * 6 + (c & 1 ? 3 : 0)] ?? 0) +
      (a[1] ?? 0) * (t.box[y * 6 + 1 + (c & 2 ? 3 : 0)] ?? 0) +
      (a[2] ?? 0) * (t.box[y * 6 + 2 + (c & 4 ? 3 : 0)] ?? 0) -
      d;
    most = Math.max(most, Math.abs(s));
  }
  return most;
}

/**
 * Do flat nodes x and y lie in one plane (x = y: is x flat)? 1 facing one way, −1 facing opposite
 * ways, 0 not. Their normals may differ by rounding, so bound how far each node's plane drifts
 * from the other's across the node's own box: panels a few µrad apart part by more than FLAT
 * across a metre.
 */
function facing(t: Tree, x: number, y: number): number {
  const [ax, ay, az, ad] = planeAt(t.flat, x);
  if (x === y) return Number.isNaN(ax) ? 0 : 1;
  const [bx, by, bz, bd] = planeAt(t.flat, y);
  const cos = ax * bx + ay * by + az * bz;
  if (!(Math.abs(cos) >= PARALLEL)) return 0;
  const s = Math.sign(cos);
  const dn = [ax - s * bx, ay - s * by, az - s * bz];
  const dd = ad - s * bd;
  return reach(t, x, dn, dd) <= FLAT && reach(t, y, dn, dd) <= FLAT ? s : 0;
}

/**
 * Can no triangle of node y cross or overlap one of flat node x? True when y's box lies wholly on
 * one side of x's plane, beyond FLAT; or touches it within FLAT and no triangle of y can lie in
 * the plane (y flat in another plane, or no normal of y parallel to x's): then y meets the plane
 * in lines and points only (a cylinder wall against its cap).
 */
function beside(t: Tree, x: number, y: number): boolean {
  const [nx, ny, nz, d] = planeAt(t.flat, x);
  if (Number.isNaN(nx)) return false;
  let [lo, hi] = [Infinity, -Infinity];
  for (let c = 0; c < 8; c++) {
    const s =
      nx * (t.box[y * 6 + (c & 1 ? 3 : 0)] ?? 0) +
      ny * (t.box[y * 6 + 1 + (c & 2 ? 3 : 0)] ?? 0) +
      nz * (t.box[y * 6 + 2 + (c & 4 ? 3 : 0)] ?? 0) -
      d;
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  }
  if (lo > FLAT || hi < -FLAT) return true;
  if (lo < -FLAT && hi > FLAT) return false;
  if (facing(t, y, y) === 1) return facing(t, x, y) === 0;
  return !mayLieIn(t, y, [nx, ny, nz]);
}

/** Below this |cos| between unit normals no triangle lies in a plane within FLAT (any triangle
 *  over ~0.1 mm tall); a sliver is ignored. */
const IN_PLANE = 1 - 1e-4;

/** May node y hold a triangle (anti)parallel to unit normal n? Bounded by y's box of normals. */
function mayLieIn(t: Tree, y: number, n: readonly [number, number, number]): boolean {
  let [up, down] = [0, 0];
  for (let k = 0; k < 3; k++) {
    const [lo, hi] = [t.normals[y * 6 + k] ?? 0, t.normals[y * 6 + 3 + k] ?? 0];
    const c = n[k] ?? 0;
    up += Math.max(c * lo, c * hi);
    down += Math.max(-c * lo, -c * hi);
  }
  return up >= IN_PLANE || down >= IN_PLANE;
}

const overlap = (box: readonly number[], x: number, y: number): boolean => {
  for (let k = 0; k < 3; k++)
    if ((box[x * 6 + k] ?? 0) > (box[y * 6 + 3 + k] ?? 0)) return false;
    else if ((box[y * 6 + k] ?? 0) > (box[x * 6 + 3 + k] ?? 0)) return false;
  return true;
};

/** Can no triangle pair across nodes x and y (x = y: within x) cross or overlap? */
export function noCrossing(t: Tree, x: number, y: number): boolean {
  if ((t.hub[x] ?? -1) >= 0 && t.hub[x] === t.hub[y]) return true;
  const shell = t.shell[x] ?? -1;
  if (shell >= 0 && shell === t.shell[y] && facing(t, x, y) === 1) return true;
  if (x === y) return false;
  return !overlap(t.box, x, y) || beside(t, x, y) || beside(t, y, x);
}
