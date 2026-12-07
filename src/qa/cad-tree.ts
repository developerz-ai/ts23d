// The bounding-box tree cad-pairs.ts walks against itself: median split on the longest axis,
// leaves of ≤ LEAF triangles, big planar faces split off first into subtrees of their own, and
// per node the plane all its triangles lie in and the corner they all share (when they do).
// cad-prune.ts uses both to skip node pairs that cannot hold a crossing.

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
  /** Per node: unit normal xyz and offset of the plane all its triangles lie in; NaN when none. */
  readonly flat: number[];
  /** Per node: the welded corner every one of its triangles has (a fan's apex); −1 when none. */
  readonly hub: number[];
}

/** Triangles in one plane this many or more keep a subtree of their own. */
const GROUP = 32;

/**
 * Plane group per triangle: the triangles of one big planar face share an id (normal to 1e-3,
 * offset to 0.1 mm: it shapes the tree, `coplanar` decides); the rest share the last id, n.
 */
function planeGroups(plane: Float64Array, n: number): Int32Array {
  const key: string[] = [];
  const size = new Map<string, number>();
  for (let t = 0; t < n; t++) {
    const [x, y, z, d] = [0, 1, 2, 3].map((k) => plane[t * 4 + k] ?? 0) as [
      number,
      number,
      number,
      number,
    ];
    const len = Math.sqrt(x * x + y * y + z * z);
    const k = len > 0 ? [x, y, z].map((v) => Math.round((v / len) * 1e3)).join() : '';
    key.push(len > 0 ? `${k},${Math.round((d / len) * 1e4)}` : '');
    size.set(key[t] ?? '', (size.get(key[t] ?? '') ?? 0) + 1);
  }
  const ids = new Map<string, number>();
  return Int32Array.from(key, (k) => {
    if (k === '' || (size.get(k) ?? 0) < GROUP) return n;
    const id = ids.get(k) ?? ids.size;
    ids.set(k, id);
    return id;
  });
}

/** Slot count of the left child when [start, start + count) spans several plane groups: the
 *  group boundary nearest the middle; 0 when it is one group (split in space). */
function groupSplit(group: Int32Array, order: Int32Array, start: number, count: number): number {
  let best = 0;
  for (let s = start + 1; s < start + count; s++)
    if (group[order[s] ?? 0] !== group[order[s - 1] ?? 0]) {
      const at = s - start;
      if (best === 0 || Math.abs(at - count / 2) < Math.abs(best - count / 2)) best = at;
    }
  return best;
}

/**
 * `tbox`: per triangle min xyz, max xyz. `plane`: per triangle (unnormalised) normal xyz and
 * offset. `tri`: per triangle its three corners. `ids`: per triangle its three welded corner ids.
 */
export function buildTree(
  tbox: Float64Array,
  plane: Float64Array,
  tri: Float64Array,
  ids: Int32Array,
  n: number,
): Tree {
  const group = planeGroups(plane, n);
  const order = Int32Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => (group[a] ?? 0) - (group[b] ?? 0) || a - b,
  );
  const box: number[] = [];
  const node: number[] = [];
  const flat: number[] = [];
  const hub: number[] = [];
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
      for (let c = 0; c < 3; c++) {
        const o = t * 9 + c * 3;
        const off = ux * (tri[o] ?? 0) + uy * (tri[o + 1] ?? 0) + uz * (tri[o + 2] ?? 0) - ud;
        if (!(Math.abs(off) <= FLAT)) return none;
      }
    }
    return unit;
  };
  const make = (start: number, count: number): number => {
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
    node.push(-1, -1, start, count);
    flat.push(...planeOf(start, count));
    hub.push(hubOf(start, count));
    if (count <= LEAF) return id;
    let half = groupSplit(group, order, start, count);
    if (half === 0) {
      const span = [0, 1, 2].map((k) => (hi[k] ?? 0) - (lo[k] ?? 0));
      const axis = span.indexOf(Math.max(...span));
      order
        .subarray(start, start + count)
        .sort((a, b) => centre(a, axis) - centre(b, axis) || a - b);
      half = count >> 1;
    }
    const left = make(start, half);
    const right = make(start + half, count - half);
    node[id * 4] = left;
    node[id * 4 + 1] = right;
    return id;
  };
  if (n > 0) make(0, n);
  return { box, node, order, flat, hub };
}
