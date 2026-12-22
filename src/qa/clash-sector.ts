// Swept volume of a hinged part (sway) for the clashes gate: only the sector it travels through,
// resolved to millimetres (D23). The rest-pose surface is rasterised (triangle interiors too)
// into an occupancy grid of (axial slice, radial ring, angular bin) (clash-raster.ts); a point is
// swept when its own ring — and the rings CLASH_EPS either side — held body at some rest angle the
// travel carries onto it. Ends of travel are shrunk by CLASH_EPS of arc, so skin a few mm past the
// closed (or fully open) panel is clearance, not a clash, however long the panel.

import type { Mesh, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { SweepGrid } from './clash-raster.ts';
import { AxisFrame, dot, shave, type Volume } from './clash-sweep.ts';
import { TriangleBvh } from './contact-bvh.ts';
import { nearestOnSegment } from './segment-contact.ts';
import { CLASH_EPS } from './types.ts';

/** What the grid must hold for a point to be swept: rings r0 … r1 of a slice, each with body in
 *  bins j0 … j1. */
interface Needs {
  readonly slice: number;
  readonly r0: number;
  readonly r1: number;
  readonly j0: number;
  readonly j1: number;
  /** Bins a raster step spans there. */
  readonly slack: number;
  /** The point along the axis and from it, and the exact arc of rest angles that reach it. */
  readonly a: number;
  readonly r: number;
  readonly from: number;
  readonly to: number;
}

/** How far a chord of the exact arc may leave it, and what counts as meeting the skin, metres. */
const SAGITTA = 0.001;
const TOUCH = 0.0015;

/**
 * The sector `mesh` sweeps rotating about `axis` through `pivot` by θ ∈ `range` (radians,
 * rest = 0; positive = right-handed about `axis`).
 */
export function sectorVolume(
  mesh: Mesh,
  pivot: Vec3,
  axis: Vec3,
  range: readonly [number, number],
): Volume {
  // Vertices in the axis frame (a along the axis, x/y in the plane): linear in position, so a
  // triangle's interior is the same barycentric blend there. a and r peak at vertices.
  const frame = new AxisFrame(pivot, axis);
  const P = mesh.positions;
  const n = P.length / 3;
  const va = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  let lo = Infinity;
  let hi = -Infinity;
  let rMax = 0;
  for (let i = 0; i < n; i++) {
    const [px, py, pz] = [P[i * 3] ?? 0, P[i * 3 + 1] ?? 0, P[i * 3 + 2] ?? 0];
    const a = frame.along(px, py, pz);
    const x = frame.across(px, py, pz);
    const y = frame.up(px, py, pz);
    va[i] = a;
    vx[i] = x;
    vy[i] = y;
    if (a < lo) lo = a;
    if (a > hi) hi = a;
    rMax = Math.max(rMax, dmath.hypot(x, y));
  }
  const grid = new SweepGrid({ a: va, x: vx, y: vy, indices: mesh.indices, lo, hi, rMax });
  const [from, to] = range;
  const reach = rMax + Math.max(Math.abs(lo), Math.abs(hi));
  const ea = shave(hi - lo);
  const at = dot(pivot, frame.u);
  /** The rings and bins that must hold body for a point to be swept; null when none can. */
  const needs = (px: number, py: number, pz: number): Needs | null => {
    const a = frame.along(px, py, pz);
    const r = frame.radius(px, py, pz);
    if (a < lo + ea || a > hi - ea || r < CLASH_EPS) return null;
    // Deeper than CLASH_EPS radially: the point's ring and the rings ±CLASH_EPS must all be swept.
    const r0 = Math.floor((r - CLASH_EPS) / grid.ring);
    const r1 = Math.floor((r + CLASH_EPS) / grid.ring);
    if (r1 >= grid.rings) return null;
    // Rest angles φ − θ for θ ∈ [from, to] land on p; shrink the run by CLASH_EPS of arc.
    const phi = dmath.atan2(frame.up(px, py, pz), frame.across(px, py, pz));
    const tol = CLASH_EPS / r;
    const [first, last] = [phi - to + tol, phi - from - tol];
    if (last < first) return null;
    // The raster's points lie up to a step apart: the skin at either end may be marked a step on.
    const slack = Math.ceil(grid.stride / (r * grid.width));
    const j0 = Math.floor(first / grid.width) - slack;
    const j1 = Math.min(j0 + grid.bins - 1, Math.floor(last / grid.width) + slack);
    return { slice: grid.slice(a), r0, r1, j0, j1, slack, a, r, from: first, to: last };
  };
  // The body at rest in the axis frame, for the exact question: does the arc that ends in the point
  // meet its skin? The grid says in which bins to look; its cells are centimetres wide, and more on
  // a wide leaf, and would accuse what stands clear by less.
  let skin: TriangleBvh | undefined;
  const meets = (n: Needs, r: number): boolean => {
    skin ??= new TriangleBvh(
      Float32Array.from({ length: va.length * 3 }, (_, i) => {
        const v = Math.floor(i / 3);
        return (i % 3 === 0 ? va[v] : i % 3 === 1 ? vx[v] : vy[v]) ?? 0;
      }),
      mesh.indices,
    );
    const body = skin;
    // Chords that leave the arc by a millimetre at most.
    const turn = Math.sqrt((8 * SAGITTA) / r);
    let done = n.from;
    return grid.any(n.slice, Math.floor(r / grid.ring), n.j0, n.j1, (j) => {
      const start = Math.max(done, (j - n.slack) * grid.width);
      const end = Math.min(n.to, (j + 1 + n.slack) * grid.width);
      if (end < start) return false;
      done = end;
      const pieces = Math.max(1, Math.ceil((end - start) / turn));
      const at = (i: number): Vec3 => {
        const phi = start + ((end - start) * i) / pieces;
        return [n.a, r * dmath.cos(phi), r * dmath.sin(phi)];
      };
      for (let i = 0; i < pieces; i++)
        if (nearestOnSegment(at(i), at(i + 1), body, TOUCH, TOUCH, 1)) return true;
      return false;
    });
  };
  return {
    min: [pivot[0] - reach, pivot[1] - reach, pivot[2] - reach],
    max: [pivot[0] + reach, pivot[1] + reach, pivot[2] + reach],
    band: { dir: frame.u, lo: at + lo + ea, hi: at + hi - ea },
    expect: (points) => {
      for (let i = 0; i < points.length; i += 3) {
        const n = needs(points[i] ?? 0, points[i + 1] ?? 0, points[i + 2] ?? 0);
        if (n) for (let k = n.r0; k <= n.r1; k++) grid.want(n.slice, k, n.j0, n.j1);
      }
    },
    inside: (px, py, pz) => {
      const n = needs(px, py, pz);
      if (!n) return false;
      for (let k = n.r0; k <= n.r1; k++) if (!grid.any(n.slice, k, n.j0, n.j1)) return false;
      return [n.r - CLASH_EPS, n.r, n.r + CLASH_EPS].every((r) => meets(n, r));
    },
  };
}
