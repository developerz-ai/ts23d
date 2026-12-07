// Node pairs of the cad-tree.ts tree that cannot hold a crossing triangle pair, so cad-pairs.ts
// never enumerates their triangles. A pair crosses only when its boxes overlap, it shares no
// corner, and each triangle has corners strictly on both sides of the other's plane. So skip:
// disjoint boxes; two nodes in one plane (a planar B-rep face, fans and slivers included); two
// nodes round one shared corner (a cone's apex fan); a flat node with the other's whole box on one
// side of its plane, within FLAT (a disc cap against the cone wall it bounds). Crossings shallower
// than FLAT (1 µm) are not counted.

import { FLAT, type Tree } from './cad-tree.ts';

/** Unit normals this parallel (|cos| ≥) name one plane. */
const PARALLEL = 1 - 1e-9;

const planeAt = (flat: readonly number[], x: number): [number, number, number, number] => [
  flat[x * 4] ?? Number.NaN,
  flat[x * 4 + 1] ?? Number.NaN,
  flat[x * 4 + 2] ?? Number.NaN,
  flat[x * 4 + 3] ?? Number.NaN,
];

/** Do nodes x and y lie in one plane (x = y: is x flat)? NaN (no plane) fails both tests. */
function coplanar(flat: readonly number[], x: number, y: number): boolean {
  const [ax, ay, az, ad] = planeAt(flat, x);
  const [bx, by, bz, bd] = planeAt(flat, y);
  const cos = ax * bx + ay * by + az * bz;
  return Math.abs(cos) >= PARALLEL && Math.abs(ad - Math.sign(cos) * bd) <= FLAT;
}

/** Does node y's whole box lie on one side of flat node x's plane (within FLAT)? */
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
  return lo >= -FLAT || hi <= FLAT;
}

const overlap = (box: readonly number[], x: number, y: number): boolean => {
  for (let k = 0; k < 3; k++)
    if ((box[x * 6 + k] ?? 0) > (box[y * 6 + 3 + k] ?? 0)) return false;
    else if ((box[y * 6 + k] ?? 0) > (box[x * 6 + 3 + k] ?? 0)) return false;
  return true;
};

/** Can no triangle pair across nodes x and y (x = y: within x) cross? */
export function noCrossing(t: Tree, x: number, y: number): boolean {
  if ((t.hub[x] ?? -1) >= 0 && t.hub[x] === t.hub[y]) return true;
  if (coplanar(t.flat, x, y)) return true;
  if (x === y) return false;
  return !overlap(t.box, x, y) || beside(t, x, y) || beside(t, y, x);
}
