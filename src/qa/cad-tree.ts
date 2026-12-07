// The bounding-box tree cad-pairs.ts walks against itself: median split on the longest axis,
// leaves of ≤ LEAF triangles, big planar faces split off first into subtrees of their own, and
// per node the plane all its triangles lie in, the corner they all share when their fan round it
// cannot cross itself (cad-hub.ts), and the shell they all belong to (when they do). cad-prune.ts
// uses them to skip node pairs that cannot hold a crossing.

import { groupSplit, planeGroups } from './cad-groups.ts';
import { safeFan } from './cad-hub.ts';

const LEAF = 8;
/** Distance from a plane under which a corner lies in it, metres (the weld grid's 1 µm). */
export const FLAT = 1e-6;

export interface Tree {
  /** Per node: min xyz, max xyz. */
  readonly box: number[];
  /** Per node: left child or −1 for a leaf, right child, first triangle slot, slot count. */
  readonly node: number[];
  /** Triangle per slot. */
  readonly order: Int32Array;
  /** Per node: unit normal xyz and offset of the plane all its triangles lie in, all facing
   *  along the normal; NaN when none. */
  readonly flat: number[];
  /** Per node: the welded corner every one of its triangles has, round a fan that cannot cross
   *  itself (a cone's apex); −1 when none. */
  readonly hub: number[];
  /** Per node: the shell every one of its triangles belongs to; −1 when several. */
  readonly shell: number[];
  /** Per node: min xyz, max xyz of its triangles' unit normals (zero for a degenerate one). */
  readonly normals: number[];
}

/**
 * `tbox`: per triangle min xyz, max xyz. `plane`: per triangle unit normal xyz (zero when degenerate) and
 * offset. `tri`: per triangle its three corners. `ids`: per triangle its three welded corner ids
 * (vertex indices into `P`). `shellOf`: per triangle its shell.
 */
export function buildTree(
  tbox: Float64Array,
  plane: Float64Array,
  tri: Float64Array,
  ids: Int32Array,
  n: number,
  P: ArrayLike<number>,
  shellOf: Int32Array,
): Tree {
  const group = planeGroups(plane, n);
  const order = Int32Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => (group[a] ?? 0) - (group[b] ?? 0) || a - b,
  );
  const box: number[] = [];
  const normals: number[] = [];
  const node: number[] = [];
  const flat: number[] = [];
  const hub: number[] = [];
  const shell: number[] = [];
  const shellAt = (start: number, count: number): number => {
    const s = shellOf[order[start] ?? 0] ?? -1;
    for (let i = start + 1; i < start + count; i++) if (shellOf[order[i] ?? 0] !== s) return -1;
    return s;
  };
  const fanHub = (start: number, count: number, inherited: number): number => {
    if (inherited >= 0) return inherited;
    const v = hubOf(start, count);
    return v >= 0 && safeFan(P, ids, order.subarray(start, start + count), v) ? v : -1;
  };
  const hubOf = (start: number, count: number): number => {
    const first = order[start] ?? 0;
    for (let c = 0; c < 3; c++) {
      const v = ids[first * 3 + c] ?? -1;
      let all = true;
      for (let s = start + 1; s < start + count && all; s++) {
        const t = order[s] ?? 0;
        all = ids[t * 3] === v || ids[t * 3 + 1] === v || ids[t * 3 + 2] === v;
      }
      if (all) return v;
    }
    return -1;
  };
  const centre = (t: number, k: number): number =>
    (tbox[t * 6 + k] ?? 0) + (tbox[t * 6 + 3 + k] ?? 0);
  const planeOf = (start: number, count: number): number[] => {
    const none = [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
    let unit = none;
    for (let s = start; s < start + count && unit === none; s++) {
      const t = order[s] ?? 0;
      const [x, y, z, d] = [0, 1, 2, 3].map((k) => plane[t * 4 + k] ?? 0) as [
        number,
        number,
        number,
        number,
      ];
      const len = Math.sqrt(x * x + y * y + z * z);
      if (len > 0) unit = [x / len, y / len, z / len, d / len];
    }
    if (unit === none) return none;
    const [ux, uy, uz, ud] = unit as [number, number, number, number];
    for (let s = start; s < start + count; s++) {
      const t = order[s] ?? 0;
      // One facing too: a folded triangle in the plane overlaps its neighbour.
      const facing =
        ux * (plane[t * 4] ?? 0) + uy * (plane[t * 4 + 1] ?? 0) + uz * (plane[t * 4 + 2] ?? 0);
      if (facing < 0) return none;
      for (let c = 0; c < 3; c++) {
        const o = t * 9 + c * 3;
        const off = ux * (tri[o] ?? 0) + uy * (tri[o + 1] ?? 0) + uz * (tri[o + 2] ?? 0) - ud;
        if (!(Math.abs(off) <= FLAT)) return none;
      }
    }
    return unit;
  };
  /** Widen node id's normal box by the xyz at `src[i * stride + at]`. */
  const widen = (id: number, i: number, src: ArrayLike<number>, stride: number, at = 0): void => {
    for (let k = 0; k < 3; k++) {
      const v = src[i * stride + at + k] ?? 0;
      normals[id * 6 + k] = Math.min(normals[id * 6 + k] ?? 0, v);
      normals[id * 6 + 3 + k] = Math.max(normals[id * 6 + 3 + k] ?? 0, v);
    }
  };
  const make = (start: number, count: number, inherited: number): number => {
    const id = node.length / 4;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let s = start; s < start + count; s++) {
      const t = order[s] ?? 0;
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k] ?? 0, tbox[t * 6 + k] ?? 0);
        hi[k] = Math.max(hi[k] ?? 0, tbox[t * 6 + 3 + k] ?? 0);
      }
    }
    box.push(...lo, ...hi);
    normals.push(1, 1, 1, -1, -1, -1);
    node.push(-1, -1, start, count);
    const p = planeOf(start, count);
    flat.push(...p);
    // A flat node needs no hub: cad-prune.ts skips it within its shell (`facing`).
    const h = Number.isNaN(p[0]) ? fanHub(start, count, inherited) : inherited;
    hub.push(h);
    shell.push(-1);
    if (count <= LEAF) {
      shell[id] = shellAt(start, count);
      for (let s = start; s < start + count; s++) widen(id, order[s] ?? 0, plane, 4);
      return id;
    }
    let half = groupSplit(group, order, start, count);
    if (half === 0) {
      const span = [0, 1, 2].map((k) => (hi[k] ?? 0) - (lo[k] ?? 0));
      const axis = span.indexOf(Math.max(...span));
      order
        .subarray(start, start + count)
        .sort((a, b) => centre(a, axis) - centre(b, axis) || a - b);
      half = count >> 1;
    }
    const left = make(start, half, h);
    const right = make(start + half, count - half, h);
    node[id * 4] = left;
    node[id * 4 + 1] = right;
    widen(id, left, normals, 6);
    widen(id, left, normals, 6, 3);
    widen(id, right, normals, 6);
    widen(id, right, normals, 6, 3);
    shell[id] = shell[left] === shell[right] ? (shell[left] ?? -1) : -1;
    return id;
  };
  if (n > 0) make(0, n, -1);
  return { box, node, order, flat, hub, shell, normals };
}
