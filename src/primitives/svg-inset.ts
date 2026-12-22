// Insets an outline for a bevel, and says how wide a bevel a shape has room for. Past the radius of
// a rounded corner an edge of the inset outline turns round, and past half the width of a stroke its
// two sides cross: either way the chamfer folds over itself and the cap cannot be filled.

import { dmath, orient2d, type Vec2 } from '../core/index.ts';
import { anyPair } from './any-pair.ts';
import { contains, type Region, signedArea } from './svg-triangulate.ts';

/** Offset a loop (material on its left) inward by d, mitred, the mitre capped at 3 d. */
export function inset(loop: readonly Vec2[], d: number): Vec2[] {
  const n = loop.length;
  return loop.map((p, i) => {
    const a = loop[(i + n - 1) % n] ?? p;
    const b = loop[(i + 1) % n] ?? p;
    const l0 = dmath.hypot(p[0] - a[0], p[1] - a[1]) || 1;
    const l1 = dmath.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const n0: Vec2 = [-(p[1] - a[1]) / l0, (p[0] - a[0]) / l0];
    const n1: Vec2 = [-(b[1] - p[1]) / l1, (b[0] - p[0]) / l1];
    const k = Math.min(3, 1 / Math.max(1e-6, (1 + n0[0] * n1[0] + n0[1] * n1[1]) / 2));
    return [p[0] + ((n0[0] + n1[0]) / 2) * d * k, p[1] + ((n0[1] + n1[1]) / 2) * d * k];
  });
}

/** An edge must keep this share of its length: less is a chamfer face (almost) without area. */
const KEPT = 1e-3;

/** Every edge of the inset loop still runs the way its edge of `loop` does. */
function keepsEdges(loop: readonly Vec2[], inner: readonly Vec2[]): boolean {
  return loop.every((p, i) => {
    const j = (i + 1) % loop.length;
    const [q, a, b] = [loop[j] ?? p, inner[i] ?? p, inner[j] ?? p];
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    return (b[0] - a[0]) * ex + (b[1] - a[1]) * ey > KEPT * (ex * ex + ey * ey);
  });
}

/** Two edges with no common end meet. */
function meet(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]))
    return false;
  if (Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1]))
    return false;
  const side = (p: Vec2, q: Vec2, r: Vec2): number => orient2d(p[0], p[1], q[0], q[1], r[0], r[1]);
  return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0;
}

/** Smallest and largest coordinate of `points` on one axis. */
function extent(points: readonly Vec2[], axis: 0 | 1): [number, number] {
  let [lo, hi] = [Infinity, -Infinity];
  for (const p of points) {
    lo = Math.min(lo, p[axis]);
    hi = Math.max(hi, p[axis]);
  }
  return [lo, hi];
}

/** Edges of all loops together, none meeting another it is not joined to. */
function simple(loops: readonly (readonly Vec2[])[]): boolean {
  const edges = loops.flatMap((l, k) =>
    l.map((a, i) => ({ a, b: l[(i + 1) % l.length] ?? a, k, i, n: l.length })),
  );
  return !anyPair(
    edges,
    ({ a, b }, axis) => [Math.min(a[axis], b[axis]), Math.max(a[axis], b[axis])],
    (e, f) => {
      const joined = e.k === f.k && ((e.i + 1) % e.n === f.i || (f.i + 1) % f.n === e.i);
      return !joined && meet(e.a, e.b, f.a, f.b);
    },
  );
}

/** Every hole inside the outline and outside the other holes, of loops that do not cross: one point
 *  tells. A thin outline can retreat past a hole, and a hole swallow a pointed one, whose corners the
 *  mitre cap holds back, without a crossing left to see. */
function apart(outer: readonly Vec2[], holes: readonly (readonly Vec2[])[]): boolean {
  const all = holes.map((loop) => ({
    loop,
    at: loop[0] ?? ([Number.NaN, Number.NaN] as const),
    box: [extent(loop, 0), extent(loop, 1)] as const,
  }));
  if (!all.every(({ at }) => contains(outer, at[0], at[1]))) return false;
  type Hole = (typeof all)[number];
  const holds = ({ box: [x, y], loop }: Hole, { at }: Hole): boolean =>
    at[0] >= x[0] && at[0] <= x[1] && at[1] >= y[0] && at[1] <= y[1] && contains(loop, ...at);
  return !anyPair(
    all,
    (h, axis) => h.box[axis],
    (g, h) => holds(g, h) || holds(h, g),
  );
}

/** The region inset by d (holes grow), or null where it has no room for that. */
export function insetRegion(r: Region, d: number): Region | null {
  const loops = [r.outer, ...r.holes];
  const inner = loops.map((l) => inset(l, d));
  if (!inner.every((l, i) => keepsEdges(loops[i] ?? l, l))) return null;
  const [outer = [], ...holes] = inner;
  if (!(signedArea(outer) > 0) || !simple(inner)) return null;
  if (!apart(outer, holes)) return null;
  return { outer, holes };
}

/** The largest bevel below `d` (which does not fit) that every region has room for, 3 digits; 0 for
 *  an outline that crosses itself. */
export function largestBevel(regions: readonly Region[], d: number): number {
  // No outline can be inset by half its width: a bevel far too wide starts the search there.
  const half = (r: Region, axis: 0 | 1): number => {
    const [lo, hi] = extent(r.outer, axis);
    return (hi - lo) / 2;
  };
  let [fits, not] = [0, Math.min(d, ...regions.flatMap((r) => [half(r, 0), half(r, 1)]))];
  for (let i = 0; i < 40; i++) {
    const mid = (fits + not) / 2;
    if (regions.every((r) => insetRegion(r, mid))) fits = mid;
    else not = mid;
  }
  if (fits < 1e-9) return 0;
  // Rounded down, so the number in the message works itself.
  const unit = dmath.pow(10, Math.floor(dmath.log10(fits)) - 2);
  return Number((Math.floor(fits / unit) * unit).toPrecision(3));
}
