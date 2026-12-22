// Point-to-surface distance through a bounding-volume hierarchy. Long diagonal members (a 160 m
// lattice girder, a car's sweeping panel) fill thousands of cells of a uniform grid; a BVH holds
// each triangle once, so build is O(n log n) and a radius-capped query visits a few leaves.
// Distances stay squared until the answer, and the nearer child is searched first, so the best
// so far cuts the rest away.

import { type BvhNodes, buildBvh, STACK_DEPTH } from './bvh-build.ts';
import { pointTriDist2 } from './point-triangle.ts';

/** Squared distance from a point to the box at `B[o..o+6)`; 0 inside it. */
function boxDist2(B: Float32Array, o: number, x: number, y: number, z: number): number {
  const x0 = B[o] ?? 0;
  const x1 = B[o + 3] ?? 0;
  const y0 = B[o + 1] ?? 0;
  const y1 = B[o + 4] ?? 0;
  const z0 = B[o + 2] ?? 0;
  const z1 = B[o + 5] ?? 0;
  const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
  const dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
  const dz = z < z0 ? z0 - z : z > z1 ? z - z1 : 0;
  return dx * dx + dy * dy + dz * dz;
}

/** Squared distance from a point to the triangle at `T[q..q+9)`. */
const triDist2 = (T: Float32Array, q: number, x: number, y: number, z: number): number =>
  pointTriDist2(
    x,
    y,
    z,
    T[q] ?? 0,
    T[q + 1] ?? 0,
    T[q + 2] ?? 0,
    T[q + 3] ?? 0,
    T[q + 4] ?? 0,
    T[q + 5] ?? 0,
    T[q + 6] ?? 0,
    T[q + 7] ?? 0,
    T[q + 8] ?? 0,
  );

/** Distance from a point to the nearest of the first `n` triangles of `T` (what `collect` left
 *  there); Infinity when there are none. */
export function nearestOf(T: Float32Array, n: number, x: number, y: number, z: number): number {
  let best = Infinity;
  for (let q = 0; q < n * 9; q += 9) {
    const d = triDist2(T, q, x, y, z);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

export class TriangleBvh {
  /** The flat tree, for searches that walk it themselves (segment-contact.ts). */
  readonly nodes: BvhNodes;
  private readonly stack = new Int32Array(STACK_DEPTH);
  private readonly far = new Float64Array(STACK_DEPTH);

  /** Over `indices` into `positions`, or over 9 floats a triangle. */
  constructor(positions: Float32Array, indices?: Uint32Array) {
    this.nodes = buildBvh(positions, indices);
  }

  /** Distance from (x, y, z) to the nearest triangle within r, else Infinity. A caller after the
   *  deepest of many points passes the depth it has as `floor`: the search ends at the first
   *  triangle that near, and returns a distance no greater. */
  nearest(x: number, y: number, z: number, r: number, floor = 0): number {
    const { tri: T, box: B, count, link, order } = this.nodes;
    if (order.length === 0) return Infinity;
    const { stack, far } = this;
    // A hair over r²: whether the root of the winner is within r is settled at the end.
    let best = r * r * (1 + 1e-15);
    const enough = floor * floor;
    let found = false;
    let top = 0;
    let node = 0;
    if (boxDist2(B, 0, x, y, z) > best) return Infinity;
    for (;;) {
      const c = count[node] ?? 0;
      if (c > 0) {
        const s = (link[node] ?? 0) * 9;
        for (let q = s; q < s + c * 9; q += 9) {
          const d = triDist2(T, q, x, y, z);
          if (d <= best) {
            best = d;
            found = true;
          }
        }
        if (found && best <= enough) break;
      } else {
        let near = node + 1;
        let other = link[node] ?? 0;
        let dn = boxDist2(B, near * 6, x, y, z);
        let df = boxDist2(B, other * 6, x, y, z);
        if (df < dn) {
          [near, other] = [other, near];
          [dn, df] = [df, dn];
        }
        if (df <= best) {
          stack[top] = other;
          far[top++] = df;
        }
        if (dn <= best) {
          node = near;
          continue;
        }
      }
      while (top > 0 && (far[top - 1] ?? 0) > best) top--;
      if (top === 0) break;
      node = stack[--top] ?? 0;
    }
    const d = Math.sqrt(best);
    return found && d <= r ? d : Infinity;
  }

  /** Copies the triangles within r of (x, y, z) into `out` (9 floats each) and returns how many
   *  there are, or −1 when they do not fit. */
  collect(x: number, y: number, z: number, r: number, out: Float32Array): number {
    const { tri: T, box: B, count, link, order } = this.nodes;
    if (order.length === 0) return 0;
    const { stack } = this;
    const most = r * r * (1 + 1e-12);
    let n = 0;
    let top = 1;
    stack[0] = 0;
    while (top > 0) {
      const node = stack[--top] ?? 0;
      if (boxDist2(B, node * 6, x, y, z) > most) continue;
      const c = count[node] ?? 0;
      const s = link[node] ?? 0;
      if (c === 0) {
        stack[top++] = s;
        stack[top++] = node + 1;
        continue;
      }
      for (let q = s * 9; q < (s + c) * 9; q += 9) {
        if (triDist2(T, q, x, y, z) > most) continue;
        if (n + 9 > out.length) return -1;
        for (let k = 0; k < 9; k++) out[n + k] = T[q + k] ?? 0;
        n += 9;
      }
    }
    return n / 9;
  }

  /** Triangles whose boxes overlap [lo, hi], ascending (deterministic). */
  within(lo: readonly number[], hi: readonly number[]): number[] {
    const { order } = this.nodes;
    return this.slotsIn(lo, hi).map((i) => order[i] ?? 0);
  }

  /** The places in the tree of the triangles whose boxes overlap [lo, hi], in the order of the
   *  triangles' numbers. */
  slotsIn(lo: readonly number[], hi: readonly number[]): number[] {
    const out: number[] = [];
    const { tri: T, box: B, count, link, order } = this.nodes;
    if (order.length === 0) return out;
    const { stack } = this;
    const [x0 = 0, y0 = 0, z0 = 0] = lo;
    const [x1 = 0, y1 = 0, z1 = 0] = hi;
    let top = 1;
    stack[0] = 0;
    while (top > 0) {
      const node = stack[--top] ?? 0;
      const o = node * 6;
      if (
        (B[o] ?? 0) > x1 ||
        (B[o + 3] ?? 0) < x0 ||
        (B[o + 1] ?? 0) > y1 ||
        (B[o + 4] ?? 0) < y0 ||
        (B[o + 2] ?? 0) > z1 ||
        (B[o + 5] ?? 0) < z0
      )
        continue;
      const c = count[node] ?? 0;
      const s = link[node] ?? 0;
      if (c === 0) {
        stack[top++] = s;
        stack[top++] = node + 1;
        continue;
      }
      for (let i = s; i < s + c; i++) {
        const q = i * 9;
        if (
          overlaps(T[q] ?? 0, T[q + 3] ?? 0, T[q + 6] ?? 0, x0, x1) &&
          overlaps(T[q + 1] ?? 0, T[q + 4] ?? 0, T[q + 7] ?? 0, y0, y1) &&
          overlaps(T[q + 2] ?? 0, T[q + 5] ?? 0, T[q + 8] ?? 0, z0, z1)
        )
          out.push(i);
      }
    }
    return out.sort((a, b) => (order[a] ?? 0) - (order[b] ?? 0));
  }
}

/** A tree of only the triangles whose boxes overlap [lo, hi], from a shallower walk. It knows
 *  nothing of a triangle just outside: for the distances of the whole tree, grow the box round the
 *  points by the largest radius they will be asked with. */
export function localBvh(
  whole: TriangleBvh,
  lo: readonly number[],
  hi: readonly number[],
): TriangleBvh {
  const { tri, order } = whole.nodes;
  const near = whole.slotsIn(lo, hi);
  if (near.length * 2 > order.length) return whole;
  const soup = new Float32Array(near.length * 9);
  near.forEach((s, i) => {
    soup.set(tri.subarray(s * 9, s * 9 + 9), i * 9);
  });
  return new TriangleBvh(soup);
}

/** The span of three corners meets [lo, hi]. */
const overlaps = (a: number, b: number, c: number, lo: number, hi: number): boolean =>
  !((a > hi && b > hi && c > hi) || (a < lo && b < lo && c < lo));
