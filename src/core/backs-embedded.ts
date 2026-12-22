// Does a closed body keep clear of itself? Two of its triangles may meet in the corner or the side
// they share and nowhere else. Shown by a plane between them, looked for among the few that can
// lie there; where none is found the answer is no, which says only that it is not shown. Flat
// numbers throughout: this runs once, cold, on every small asset.

import type { Mesh } from './mesh.ts';

/** Clear distance asked for, in lengths of the body, and what counts as on the plane itself. */
const CLEAR = 1e-7;
const ON = 1e-12;

/** The triangles of a body: three corners each, their places, their normals. */
class Body {
  readonly p: Float64Array;
  readonly n: Float64Array;
  readonly ids: Int32Array;
  readonly count: number;
  /** Place of a zero vector in `n`. */
  readonly zero: number;
  /** Largest coordinate, about the first corner. */
  size = 0;
  /** Six times the volume. */
  six = 0;

  constructor({ positions: P, indices: I }: Mesh, ids: Int32Array, first: readonly number[]) {
    this.count = first.length;
    this.p = new Float64Array(first.length * 9);
    this.n = new Float64Array(first.length * 3 + 3);
    this.zero = first.length * 3;
    this.ids = new Int32Array(first.length * 3);
    // About its own corner, so that a small body far out keeps its digits.
    const o = (ids[I[first[0] ?? 0] ?? 0] ?? 0) * 3;
    const { p, n } = this;
    first.forEach((t, i) => {
      for (let c = 0; c < 3; c++) {
        // The one corner of each place, so that what is shared is shared to the bit.
        const v = ids[I[t + c] ?? 0] ?? 0;
        this.ids[i * 3 + c] = v;
        for (let k = 0; k < 3; k++) {
          const x = (P[v * 3 + k] ?? 0) - (P[o + k] ?? 0);
          p[i * 9 + c * 3 + k] = x;
          if (Math.abs(x) > this.size) this.size = Math.abs(x);
        }
      }
      const a = i * 9;
      crossOf(p, a + 3, a, p, a + 6, a);
      n.set(d, i * 3);
      this.six += (p[a] ?? 0) * d[0] + (p[a + 1] ?? 0) * d[1] + (p[a + 2] ?? 0) * d[2];
    });
  }
}

/** The direction last made: a plane's normal, of any length. */
const d: [number, number, number] = [0, 0, 0];

/** `d` = (A[a1] − A[a0]) × (B[b1] − B[b0]), points at those places. */
function crossOf(
  A: Float64Array,
  a1: number,
  a0: number,
  B: Float64Array,
  b1: number,
  b0: number,
): void {
  const ux = (A[a1] ?? 0) - (A[a0] ?? 0);
  const uy = (A[a1 + 1] ?? 0) - (A[a0 + 1] ?? 0);
  const uz = (A[a1 + 2] ?? 0) - (A[a0 + 2] ?? 0);
  const vx = (B[b1] ?? 0) - (B[b0] ?? 0);
  const vy = (B[b1 + 1] ?? 0) - (B[b0 + 1] ?? 0);
  const vz = (B[b1 + 2] ?? 0) - (B[b0 + 2] ?? 0);
  d[0] = uy * vz - uz * vy;
  d[1] = uz * vx - ux * vz;
  d[2] = ux * vy - uy * vx;
}

const along = (p: Float64Array, a: number): number =>
  (p[a] ?? 0) * d[0] + (p[a + 1] ?? 0) * d[1] + (p[a + 2] ?? 0) * d[2];

/** The plane across `d` has triangle s on one side and t on the other. `ks`, `kt`: the corner both
 *  have, or −1; it lies on the plane, and of one of them nothing else does. */
function partsThem(b: Body, s: number, t: number, ks: number, kt: number): boolean {
  const l = Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
  if (!(l > 0)) return false;
  const from = ks < 0 ? 0 : along(b.p, s * 9 + ks * 3);
  let [slo, shi, tlo, thi] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let c = 0; c < 3; c++) {
    if (c !== ks) {
      const h = along(b.p, s * 9 + c * 3) - from;
      if (h < slo) slo = h;
      if (h > shi) shi = h;
    }
    if (c !== kt) {
      const h = along(b.p, t * 9 + c * 3) - from;
      if (h < tlo) tlo = h;
      if (h > thi) thi = h;
    }
  }
  const clear = CLEAR * b.size * l;
  if (ks < 0) return slo - thi > clear || tlo - shi > clear;
  const on = ON * b.size * l;
  return (
    (slo > clear && thi < on) ||
    (thi < -clear && slo > -on) ||
    (tlo > clear && shi < on) ||
    (shi < -clear && tlo > -on)
  );
}

/** Some plane parts triangles s and t: one of either, one across a side of either, or one along a
 *  side of both. */
function parted(b: Body, s: number, t: number, ks: number, kt: number): boolean {
  const { p, n, zero } = b;
  for (const r of [s, t]) {
    for (let k = 0; k < 3; k++) d[k as 0 | 1 | 2] = n[r * 3 + k] ?? 0;
    if (partsThem(b, s, t, ks, kt)) return true;
  }
  for (const r of [s, t])
    for (let e = 0; e < 3; e++) {
      crossOf(n, r * 3, zero, p, r * 9 + ((e + 1) % 3) * 3, r * 9 + e * 3);
      if (partsThem(b, s, t, ks, kt)) return true;
    }
  for (let e = 0; e < 3; e++)
    for (let f = 0; f < 3; f++) {
      crossOf(
        p,
        s * 9 + ((e + 1) % 3) * 3,
        s * 9 + e * 3,
        p,
        t * 9 + ((f + 1) % 3) * 3,
        t * 9 + f * 3,
      );
      if (partsThem(b, s, t, ks, kt)) return true;
    }
  return false;
}

/** Triangles s and t meet in what they share and nowhere else. */
function apart(b: Body, s: number, t: number): boolean {
  let shared = 0;
  let ks = 0;
  let kt = 0;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      if (b.ids[s * 3 + i] === b.ids[t * 3 + j]) {
        shared++;
        ks = i;
        kt = j;
      }
  if (shared === 0) return parted(b, s, t, -1, -1);
  if (shared === 1) return parted(b, s, t, ks, kt);
  // On a common side they meet there alone, or lie folded flat with nothing between them. All three:
  // a sheet of no thickness, or one face twice.
  return shared === 2;
}

/** The axis along which the fewest spans lo … hi, three to a triangle, lie over each other. */
function axisOf(lo: Float64Array, hi: Float64Array): number {
  const n = lo.length / 3;
  const pairs = [0, 1, 2].map((k) => {
    const [from, to] = [lo, hi].map((v) => v.filter((_, i) => i % 3 === k).sort());
    // For every end, how many have begun by then.
    let begun = 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      while (begun < n && (from?.[begun] ?? 0) <= (to?.[i] ?? 0)) begun++;
      sum += begun;
    }
    return sum;
  });
  return pairs.indexOf(Math.min(...pairs));
}

/** The body made of the triangles at `first` (their first index) keeps clear of itself, and its
 *  volume is positive: it is wound outward. `ids`: the place of each vertex. */
export function embeddedOutward(m: Mesh, ids: Int32Array, first: readonly number[]): boolean {
  const b = new Body(m, ids, first);
  const { p, count, size } = b;
  if (!(b.six > CLEAR * size * size * size && size < Infinity)) return false;
  const lo = new Float64Array(count * 3);
  const hi = new Float64Array(count * 3);
  for (let i = 0; i < count; i++)
    for (let k = 0; k < 3; k++) {
      const [x, y, z] = [p[i * 9 + k] ?? 0, p[i * 9 + 3 + k] ?? 0, p[i * 9 + 6 + k] ?? 0];
      lo[i * 3 + k] = Math.min(x, y, z);
      hi[i * 3 + k] = Math.max(x, y, z) + 2 * CLEAR * size;
    }
  const over = (s: number, t: number, k: number): boolean =>
    (lo[t * 3 + k] ?? 0) <= (hi[s * 3 + k] ?? 0) && (lo[s * 3 + k] ?? 0) <= (hi[t * 3 + k] ?? 0);
  // In order along one axis, a triangle meets only those that begin before it ends: the axis where the
  // fewest do. A flat lid is all in one place along its own.
  const k = axisOf(lo, hi);
  const order = Array.from({ length: count }, (_, i) => i).sort(
    (s, t) => (lo[s * 3 + k] ?? 0) - (lo[t * 3 + k] ?? 0),
  );
  for (let i = 0; i < count; i++) {
    const s = order[i] ?? 0;
    for (let j = i + 1; j < count; j++) {
      const t = order[j] ?? 0;
      if ((lo[t * 3 + k] ?? 0) > (hi[s * 3 + k] ?? 0)) break;
      if (over(s, t, (k + 1) % 3) && over(s, t, (k + 2) % 3) && !apart(b, s, t)) return false;
    }
  }
  return true;
}
