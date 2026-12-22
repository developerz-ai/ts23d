// Builds the path tracer's bounding-volume hierarchy over a scene's triangles: binned SAH
// (bvh-sah.ts), top down, into three flat arrays that worker threads share. A node is one cache
// line (64 bytes) holding BOTH children's boxes and links, so a ray tests a pair per memory fetch;
// boxes and vertices are stored as the scene's own 32-bit floats, which hold them exactly.
// Deterministic: fixed bins, fixed axis order, in-place partition.

import { BINS, binOf, boxArea, grow, LEAF, type Split, sahSplit } from './bvh-sah.ts';

/** 32-bit words per node. */
export const NODE = 16;
/** Word offsets in a node of its left and right child: box (6 floats), then in `LINK`… */
export const RIGHT = 6;
/** …the left child's (link, count) and the right child's, as integers. */
export const LINK = 12;
/** The count of a child that holds nothing (0 = an inner node, more = a leaf's triangles). */
export const EMPTY = -1;

export interface BvhData {
  /**
   * Node 0 holds the root as its left child and nothing on its right. Link = child node, or the
   * first slot of a leaf. The integer words are read through an Int32Array on the same buffer.
   */
  readonly node: Float32Array;
  /** Per slot (leaf order): the triangle's three corners, 9 floats. */
  readonly tri: Float32Array;
  /** Slot → scene triangle index. */
  readonly id: Int32Array;
  /** Inner nodes on the longest way down: the deepest a traversal stack gets. */
  readonly depth: number;
}

/** The integer view of a node array's links. */
export const linksOf = (node: Float32Array): Int32Array =>
  new Int32Array(node.buffer, node.byteOffset, node.length);

export function buildBvh(positions: Float32Array, indices: Uint32Array): BvhData {
  const n = indices.length / 3;
  const id = new Int32Array(n);
  const tb = new Float32Array(n * 6);
  const cen = new Float64Array(n * 3);
  const span = new Float64Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  for (let t = 0; t < n; t++) {
    id[t] = t;
    const ia = (indices[t * 3] ?? 0) * 3;
    const ib = (indices[t * 3 + 1] ?? 0) * 3;
    const ic = (indices[t * 3 + 2] ?? 0) * 3;
    for (let k = 0; k < 3; k++) {
      const a = positions[ia + k] ?? 0;
      const b = positions[ib + k] ?? 0;
      const c = positions[ic + k] ?? 0;
      tb[t * 6 + k] = Math.min(a, b, c);
      tb[t * 6 + 3 + k] = Math.max(a, b, c);
      const m = (a + b + c) / 3;
      cen[t * 3 + k] = m;
      if (m < (span[k] ?? 0)) span[k] = m;
      if (m > (span[k + 3] ?? 0)) span[k + 3] = m;
    }
  }
  const b = new Builder(id, tb, cen);
  if (n > 0) b.child(0, 0, n, span, 1);
  const tri = new Float32Array(n * 9);
  for (let s = 0; s < n; s++) {
    const t = (id[s] ?? 0) * 3;
    for (let v = 0; v < 3; v++) {
      const p = (indices[t + v] ?? 0) * 3;
      const q = s * 9 + v * 3;
      tri[q] = positions[p] ?? 0;
      tri[q + 1] = positions[p + 1] ?? 0;
      tri[q + 2] = positions[p + 2] ?? 0;
    }
  }
  return { node: b.node.slice(0, b.nodes * NODE), tri, id, depth: b.depth };
}

const split: Split = { axis: 0, at: 0 };
const box = new Float64Array(6);

class Builder {
  readonly node: Float32Array;
  private readonly link: Int32Array;
  nodes = 1;
  depth = 0;

  constructor(
    private readonly o: Int32Array,
    private readonly tb: Float32Array,
    private readonly cen: Float64Array,
  ) {
    // Every inner node parts at least two triangles, plus node 0.
    this.node = new Float32Array((o.length + 1) * NODE);
    this.link = linksOf(this.node);
    // Inside-out boxes: no ray enters node 0's empty side, nor the root's of an empty scene.
    for (const at of [0, RIGHT]) {
      this.node.fill(Infinity, at, at + 3);
      this.node.fill(-Infinity, at + 3, at + 6);
    }
    this.link[LINK + 1] = EMPTY;
    this.link[LINK + 3] = EMPTY;
  }

  /**
   * Fill the child whose box starts at word `at` with the triangles `o[start…end)`, whose
   * centroids span `span`; `level` counts the inner nodes above it.
   */
  child(at: number, start: number, end: number, span: Float64Array, level: number): void {
    const { o, tb } = this;
    box.fill(Infinity, 0, 3);
    box.fill(-Infinity, 3, 6);
    for (let i = start; i < end; i++) grow(box, 0, tb, (o[i] ?? 0) * 6);
    this.node.set(box, at);
    const word = at % NODE === 0 ? at + LINK : at - RIGHT + LINK + 2;
    this.depth = Math.max(this.depth, level);
    const n = end - start;
    if (n <= LEAF || !sahSplit(o, start, end, tb, this.cen, span, boxArea(box, 0), split)) {
      this.link[word] = start;
      this.link[word + 1] = n;
      return;
    }
    const left = new Float64Array(6);
    const right = new Float64Array(6);
    const mid = this.partition(start, end, span, left, right);
    const me = this.nodes++;
    this.link[word] = me;
    this.link[word + 1] = 0;
    this.child(me * NODE, start, mid, left, level + 1);
    this.child(me * NODE + RIGHT, mid, end, right, level + 1);
  }

  /** Part `o[start…end)` at `split` in place; returns the first of the right side and fills both
   *  sides' centroid bounds. */
  private partition(
    start: number,
    end: number,
    span: Float64Array,
    left: Float64Array,
    right: Float64Array,
  ): number {
    const { o, cen } = this;
    const { axis, at } = split;
    const k0 = span[axis] ?? 0;
    const scale = BINS / ((span[axis + 3] ?? 0) - k0);
    let i = start;
    let j = end - 1;
    while (i <= j) {
      const t = o[i] ?? 0;
      // A zero-width span makes the bin NaN, which goes right: the halving below then splits it.
      if (binOf((cen[t * 3 + axis] ?? 0) - k0, scale) <= at) i++;
      else {
        o[i] = o[j] ?? 0;
        o[j--] = t;
      }
    }
    const mid = i === start || i === end ? (start + end) >> 1 : i;
    this.spanOf(start, mid, left);
    this.spanOf(mid, end, right);
    return mid;
  }

  /** Bounds of the centroids of `o[start…end)` into `out`. */
  private spanOf(start: number, end: number, out: Float64Array): void {
    const { o, cen } = this;
    let x0 = Infinity;
    let y0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let z1 = -Infinity;
    for (let i = start; i < end; i++) {
      const c = (o[i] ?? 0) * 3;
      const x = cen[c] ?? 0;
      const y = cen[c + 1] ?? 0;
      const z = cen[c + 2] ?? 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    out[0] = x0;
    out[1] = y0;
    out[2] = z0;
    out[3] = x1;
    out[4] = y1;
    out[5] = z1;
  }
}
