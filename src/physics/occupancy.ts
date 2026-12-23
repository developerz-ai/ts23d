// What one closed shell shares with others, by ray-interval integration: a grid of rays over the
// region where they meet, cast through its thin side; per ray every crossing (exact top-left rule via
// orient2d, so a watertight mesh is crossed exactly once per surface) updates that shell's winding; a
// point is in a shell that winds around it. A ray measures lengths exactly and stands for a cell across,
// so a thin overlap is as good as a thick one. Only what is SHARED is sampled: solid.ts takes it off
// the shells' exact integrals. Deterministic.

import { orient2d, type Vec3 } from '../core/index.ts';
import { type Bounds, regionOf } from './meeting.ts';
import { emptyMoments, type Moments } from './moments.ts';

export type Tri = readonly [Vec3, Vec3, Vec3];
/** x, y, z of the corners of a shell's triangles, nine numbers each: a small shell is held against
 *  all of a large one, so this is read far more often than built. */
export type Corners = Float64Array;
export const cornersOf = (tris: readonly Tri[]): Corners => Float64Array.from(tris.flat(2));
/** A right-handed frame of unit vectors. */
export type Axes = readonly [Vec3, Vec3, Vec3];

export interface Shared {
  /** At density 1: its mass is the volume (m³). */
  readonly moments: Moments;
  /** First-order estimate of |error| in the volume (m³): jumps between neighbouring rays. */
  readonly error: number;
}

/** Rays along each side of a region: the most where it may hold the whole part, fewer the less of
 *  the part it can hold, since its share of the error is as small. */
const RAYS = 96;
const FEWEST_RAYS = 6;
/** Where in its cell a ray stands: a little further along in each row, and in each column. Rays in
 *  straight lines would miss the same edge all along it. Across and up go by steps of their own, or
 *  the rays of a region's diagonal would all stand on it, where bars that cross meet. And each region
 *  starts elsewhere (`turn`), or the like joints of a lattice would all be off by the same. */
const across = (row: number, turn: number): number =>
  ((row + 0.5) * 0.6180339887498949 + turn * 0.7548776662466927) % 1;
const up = (col: number, turn: number): number =>
  ((col + 0.5) * 0.4142135623730951 + turn * 0.5698402909980532) % 1;
interface Prepared {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly cx: number;
  readonly cy: number;
  readonly a: Vec3;
  readonly b: Vec3;
  readonly c: Vec3;
  /** +1 entering (normal faces −Z), −1 leaving; already CCW-normalised in xy. */
  readonly dir: number;
  /** Shell index. */
  readonly src: number;
}

/** Rasterisation top-left rule for a CCW edge a→b: owns the points exactly on it. */
const ownsEdge = (ax: number, ay: number, bx: number, by: number): boolean =>
  by < ay || (by === ay && bx < ax);

/** On the inner side of the edge a→b of a CCW triangle. */
function within(ax: number, ay: number, bx: number, by: number, x: number, y: number): boolean {
  // Axis-parallel edges (most of hard-surface kit) have an exact sign without the predicate.
  const o =
    ax === bx
      ? Math.sign(ax - x) * Math.sign(by - ay)
      : ay === by
        ? Math.sign(ay - y) * Math.sign(ax - bx)
        : orient2d(ax, ay, bx, by, x, y);
  return o > 0 || (o === 0 && ownsEdge(ax, ay, bx, by));
}

const covers = (t: Prepared, x: number, y: number): boolean =>
  within(t.ax, t.ay, t.bx, t.by, x, y) &&
  within(t.bx, t.by, t.cx, t.cy, x, y) &&
  within(t.cx, t.cy, t.ax, t.ay, x, y);

function zAt(t: Prepared, x: number, y: number): number {
  const d = (t.bx - t.ax) * (t.cy - t.ay) - (t.by - t.ay) * (t.cx - t.ax);
  const u = ((t.bx - x) * (t.cy - y) - (t.by - y) * (t.cx - x)) / d;
  const v = ((t.cx - x) * (t.ay - y) - (t.cy - y) * (t.ax - x)) / d;
  return u * t.a[2] + v * t.b[2] + (1 - u - v) * t.c[2];
}

function prepare(tri: Tri, src: number): Prepared | null {
  const [p, q, r] = tri;
  // Axis-aligned walls (common, and exactly degenerate) skip the exact predicate's slow path.
  if ((p[0] === q[0] && q[0] === r[0]) || (p[1] === q[1] && q[1] === r[1])) return null;
  const o = orient2d(p[0], p[1], q[0], q[1], r[0], r[1]);
  if (o === 0) return null; // edge-on to every +Z ray
  const [a, b, c] = o > 0 ? [p, q, r] : [p, r, q];
  return {
    ax: a[0],
    ay: a[1],
    bx: b[0],
    by: b[1],
    cx: c[0],
    cy: c[1],
    a,
    b,
    c,
    dir: o > 0 ? -1 : 1,
    src,
  };
}

interface Grid {
  readonly x0: number;
  readonly y0: number;
  readonly hx: number;
  readonly hy: number;
  readonly n: number;
}

function boundsOf(at: Corners): Bounds {
  let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < at.length; i += 3) {
    const [x, y, z] = [at[i] ?? 0, at[i + 1] ?? 0, at[i + 2] ?? 0];
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (z < z0) z0 = z;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
    if (z > z1) z1 = z;
  }
  return { lo: [x0, y0, z0], hi: [x1, y1, z1] };
}

/** `at` in the frame `axes`. */
function turned(at: Corners, axes: Axes): Corners {
  const out = new Float64Array(at.length);
  for (let i = 0; i < at.length; i += 3) {
    const [x, y, z] = [at[i] ?? 0, at[i + 1] ?? 0, at[i + 2] ?? 0];
    for (let k = 0; k < 3; k++) {
      const a = axes[k];
      if (a) out[i + k] = a[0] * x + a[1] * y + a[2] * z;
    }
  }
  return out;
}

type Span = readonly [i0: number, i1: number, j0: number, j1: number];

/** The columns of rays the bounds of the triangle at `i` can reach, seen along the axis that is
 *  neither `u` nor `v`; null when it is outside. */
function spanOf(at: Corners, i: number, u: number, v: number, g: Grid): Span | null {
  const [au, bu, cu] = [at[i + u] ?? 0, at[i + 3 + u] ?? 0, at[i + 6 + u] ?? 0];
  const i0 = Math.max(0, Math.floor((Math.min(au, bu, cu) - g.x0) / g.hx));
  const i1 = Math.min(g.n - 1, Math.floor((Math.max(au, bu, cu) - g.x0) / g.hx));
  if (i0 > i1) return null;
  const [av, bv, cv] = [at[i + v] ?? 0, at[i + 3 + v] ?? 0, at[i + 6 + v] ?? 0];
  const j0 = Math.max(0, Math.floor((Math.min(av, bv, cv) - g.y0) / g.hy));
  const j1 = Math.min(g.n - 1, Math.floor((Math.max(av, bv, cv) - g.y0) / g.hy));
  return j0 > j1 ? null : [i0, i1, j0, j1];
}

/** Triangles per ray column (CSR). */
function binned(spans: readonly Span[], n: number): { start: Uint32Array; items: Uint32Array } {
  const start = new Uint32Array(n * n + 1);
  for (const [i0, i1, j0, j1] of spans)
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) start[j * n + i + 1] = (start[j * n + i + 1] ?? 0) + 1;
  for (let k = 1; k < start.length; k++) start[k] = (start[k] ?? 0) + (start[k - 1] ?? 0);
  const fill = start.slice(0, -1);
  const items = new Uint32Array(start[start.length - 1] ?? 0);
  spans.forEach(([i0, i1, j0, j1], ti) => {
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const at = fill[j * n + i] ?? 0;
        items[at] = ti;
        fill[j * n + i] = at + 1;
      }
  });
  return { start, items };
}

/** What `own` has in common with the union of `others`; without others, what it counts more than
 *  once. `axes` is the frame to lay the rays in; `share`, what of the part's volume that can be at most;
 *  `turn`, a number of its own for each region. */
export function sharedBy(
  own: Corners,
  others: readonly Corners[],
  axes: Axes,
  share: number,
  turn = 0,
): Shared {
  const moments = emptyMoments();
  const local = [own, ...others].map((c) => turned(c, axes));
  const [mine, ...theirs] = local.map(boundsOf);
  const region = mine && (others.length > 0 ? regionOf(mine, theirs) : mine);
  if (!region || !(share > 0)) return { moments, error: 0 };
  const size = region.hi.map((v, k) => v - (region.lo[k] ?? 0));
  const [w, u, v] = [0, 1, 2]
    .map((k): [number, number, number] => [k, (k + 1) % 3, (k + 2) % 3])
    .reduce((a, b) => ((size[b[0]] ?? 0) < (size[a[0]] ?? 0) ? b : a));
  const at = (b: ArrayLike<number>, k: number): number => b[k] ?? 0;
  const n = Math.max(FEWEST_RAYS, Math.min(RAYS, Math.ceil(RAYS * Math.sqrt(share))));
  const g: Grid = {
    x0: at(region.lo, u),
    y0: at(region.lo, v),
    hx: at(size, u) / n,
    hy: at(size, v) / n,
    n,
  };
  const tris: Prepared[] = [];
  const spans: Span[] = [];
  local.forEach((shell, src) => {
    const corner = (i: number): Vec3 => [at(shell, i + u), at(shell, i + v), at(shell, i + w)];
    for (let i = 0; i < shell.length; i += 9) {
      const span = spanOf(shell, i, u, v, g);
      const p = span && prepare([corner(i), corner(i + 3), corner(i + 6)], src);
      if (!p) continue;
      tris.push(p);
      spans.push(span);
    }
  });
  const { start, items } = binned(spans, n);
  const [U, V, W] = [axes[u], axes[v], axes[w]] as Axes;
  const A = g.hx * g.hy;
  const add = (x: number, y: number, z0: number, z1: number, times: number): void => {
    const len = z1 - z0;
    const m = times * A * len;
    const z = (z0 + z1) / 2;
    const c = [0, 1, 2].map((k) => x * at(U, k) + y * at(V, k) + z * at(W, k));
    moments.mass += m;
    for (let i = 0; i < 3; i++) {
      moments.first[i] = at(moments.first, i) + m * at(c, i);
      for (let j = 0; j < 3; j++)
        moments.second[i * 3 + j] =
          at(moments.second, i * 3 + j) +
          m *
            (at(c, i) * at(c, j) +
              (g.hx * g.hx * at(U, i) * at(U, j) +
                g.hy * g.hy * at(V, i) * at(V, j) +
                len * len * at(W, i) * at(W, j)) /
                12);
    }
  };
  const thick = new Float64Array(n * n);
  const wind = new Int32Array(local.length);
  const hits: { z: number; src: number; dir: number }[] = [];
  for (let cell = 0; cell < n * n; cell++) {
    const [k0, k1] = [start[cell] ?? 0, start[cell + 1] ?? 0];
    if (k0 === k1) continue;
    const [col, row] = [cell % n, Math.floor(cell / n)];
    const x = g.x0 + (col + across(row, turn)) * g.hx;
    const y = g.y0 + (row + up(col, turn)) * g.hy;
    hits.length = 0;
    for (let k = k0; k < k1; k++) {
      const t = tris[items[k] ?? 0];
      // Its own triangles come first: a ray that misses them shares nothing.
      if (!t || (t.src > 0 && hits.length === 0)) break;
      if (covers(t, x, y)) hits.push({ z: zAt(t, x, y), src: t.src, dir: t.dir });
    }
    hits.sort((a, b) => a.z - b.z || a.src - b.src || a.dir - b.dir);
    let covering = 0;
    let prev = 0;
    for (const h of hits) {
      const turns = wind[0] ?? 0;
      const times = turns === 0 ? 0 : others.length === 0 ? turns - 1 : covering > 0 ? 1 : 0;
      if (times !== 0 && h.z > prev) {
        add(g.x0 + (col + 0.5) * g.hx, g.y0 + (row + 0.5) * g.hy, prev, h.z, times);
        thick[cell] = (thick[cell] ?? 0) + times * (h.z - prev);
      }
      const was = wind[h.src] ?? 0;
      wind[h.src] = was + h.dir;
      if (h.src > 0) covering += (was + h.dir === 0 ? 0 : 1) - (was === 0 ? 0 : 1);
      prev = h.z;
    }
    wind.fill(0);
  }
  return { moments, error: jumps(thick, n) * (A / 2) };
}

/** Midpoint-rule error lives where the sampled thickness jumps: half a cell per jump. */
function jumps(thick: Float64Array, n: number): number {
  const t = (i: number, j: number): number =>
    i < 0 || j < 0 || i >= n || j >= n ? 0 : (thick[j * n + i] ?? 0);
  let sum = 0;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++)
      sum += Math.abs(t(i, j) - t(i - 1, j)) + Math.abs(t(i, j) - t(i, j - 1));
  return sum;
}
