// Builds the bounding-volume hierarchy behind every QA distance and overlap query
// (contact-bvh.ts): flat typed arrays, nodes in depth-first order (a node's left child is the
// next one), triangles copied in leaf order so a leaf reads one run of memory. Positions are
// 32-bit floats, so 32-bit boxes hold them exactly.

/** Triangles a leaf may hold. */
const LEAF = 4;
/** Deepest stack a walk needs: the median split halves every node, and a walk leaves at most one
 *  node behind a level. */
export const STACK_DEPTH = 64;

export interface BvhNodes {
  /** 9 floats per slot: the triangles in leaf order. */
  readonly tri: Float32Array;
  /** Triangle in each slot. */
  readonly order: Int32Array;
  /** Per node: min xyz, max xyz. */
  readonly box: Float32Array;
  /** Per node: triangles in it when it is a leaf, 0 for an inner node. */
  readonly count: Int32Array;
  /** Per node: first slot of a leaf, or the right child of an inner node (left = node + 1). */
  readonly link: Int32Array;
}

/** Reorder o[lo..hi) so o[k] holds the k-th smallest key, smaller ones before it (quickselect,
 *  middle pivot, ties broken by index — deterministic). */
function select(o: Int32Array, lo: number, hi: number, k: number, key: Float32Array): void {
  let l = lo;
  let r = hi - 1;
  while (l < r) {
    const pivot = o[(l + r) >> 1] ?? 0;
    const pk = key[pivot] ?? 0;
    let i = l;
    let j = r;
    while (i <= j) {
      for (;;) {
        const t = o[i] ?? 0;
        const v = key[t] ?? 0;
        if (!(v < pk || (v === pk && t < pivot))) break;
        i++;
      }
      for (;;) {
        const t = o[j] ?? 0;
        const v = key[t] ?? 0;
        if (!(pk < v || (pk === v && pivot < t))) break;
        j--;
      }
      if (i <= j) {
        const t = o[i] ?? 0;
        o[i] = o[j] ?? 0;
        o[j] = t;
        i++;
        j--;
      }
    }
    if (k <= j) r = j;
    else if (k >= i) l = i;
    else return;
  }
}

/** The triangles as 9 floats each, slot i holding triangle `order[i]`. */
function soupOf(positions: Float32Array, indices: Uint32Array, order: Int32Array): Float32Array {
  const soup = new Float32Array(order.length * 9);
  for (let i = 0; i < order.length; i++)
    for (let c = 0; c < 3; c++) {
      const v = (indices[(order[i] ?? 0) * 3 + c] ?? 0) * 3;
      const o = i * 9 + c * 3;
      soup[o] = positions[v] ?? 0;
      soup[o + 1] = positions[v + 1] ?? 0;
      soup[o + 2] = positions[v + 2] ?? 0;
    }
  return soup;
}

/** Fills every node's box from the triangles under it, children (which follow it) first. */
function fitBoxes({ tri, box, count, link }: BvhNodes, nodes: number): void {
  for (let node = nodes - 1; node >= 0; node--) {
    const o = node * 6;
    const c = count[node] ?? 0;
    const s = link[node] ?? 0;
    for (let k = 0; k < 3; k++) {
      let lo = Infinity;
      let hi = -Infinity;
      if (c > 0)
        for (let i = s * 9 + k; i < (s + c) * 9; i += 3) {
          const x = tri[i] ?? 0;
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
      else {
        const [l, r] = [o + 6 + k, s * 6 + k];
        lo = Math.min(box[l] ?? 0, box[r] ?? 0);
        hi = Math.max(box[l + 3] ?? 0, box[r + 3] ?? 0);
      }
      box[o + k] = lo;
      box[o + 3 + k] = hi;
    }
  }
}

/** The same tree over the same triangles after their vertices moved: far cheaper than building
 *  one for each pose of a skin. */
export function refitBvh(b: BvhNodes, positions: Float32Array, indices: Uint32Array): BvhNodes {
  const tri = soupOf(positions, indices, b.order);
  const moved: BvhNodes = { ...b, tri, box: new Float32Array(b.box.length) };
  fitBoxes(moved, b.box.length / 6);
  return moved;
}

/** The hierarchy over the triangles of `positions`: read through `indices` when given, else 9
 *  floats each. */
export function buildBvh(positions: Float32Array, indices?: Uint32Array): BvhNodes {
  const n = Math.floor(indices ? indices.length / 3 : positions.length / 9);
  const order = new Int32Array(n);
  for (let t = 0; t < n; t++) order[t] = t;
  const soup = indices ? soupOf(positions, indices, order) : positions;
  // Twice the box centre on each axis: the split key.
  const mid = [new Float32Array(n), new Float32Array(n), new Float32Array(n)] as const;
  mid.forEach((m, k) => {
    for (let t = 0; t < n; t++) {
      const a = soup[t * 9 + k] ?? 0;
      const b = soup[t * 9 + 3 + k] ?? 0;
      const c = soup[t * 9 + 6 + k] ?? 0;
      m[t] = Math.min(a, b, c) + Math.max(a, b, c);
    }
  });
  const cap = Math.max(1, 2 * n);
  const count = new Int32Array(cap);
  const link = new Int32Array(cap);
  let nodes = 0;
  const grow = (start: number, end: number): number => {
    const node = nodes++;
    if (end - start <= LEAF) {
      count[node] = end - start;
      link[node] = start;
      return node;
    }
    let key = mid[0];
    let wide = -1;
    for (const m of mid) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = start; i < end; i++) {
        const v = m[order[i] ?? 0] ?? 0;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (hi - lo > wide) {
        wide = hi - lo;
        key = m;
      }
    }
    const half = (start + end) >> 1;
    select(order, start, end, half, key);
    grow(start, half);
    link[node] = grow(half, end);
    return node;
  };
  if (n > 0) grow(0, n);
  const tri = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const t = (order[i] ?? 0) * 9;
    for (let k = 0; k < 9; k++) tri[i * 9 + k] = soup[t + k] ?? 0;
  }
  const made: BvhNodes = {
    tri,
    order,
    box: new Float32Array(nodes * 6),
    count: count.slice(0, nodes),
    link: link.slice(0, nodes),
  };
  fitBoxes(made, nodes);
  return made;
}
