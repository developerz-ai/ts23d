// Exact contact between a segment and a triangle soup, for the two gates that ask whether an
// edge of one part reaches another (`floating-parts`, `connections`). The distance from a segment
// to a triangle is 0 where it passes through (Möller–Trumbore), else the least of its two ends to
// the face and of the segment to the three sides (Ericson, Real-Time Collision Detection §5.1.9),
// so a rod through the middle of an open sheet is found however long the rod or large the
// triangle: nothing is stepped over. Long oblique segments are cut into pieces, each walking the
// triangle tree only near that piece. The pieces cover the segment, so the cut never changes
// whether there is contact; where several points touch, it may change which of them is reported.

import type { Vec3 } from '../core/index.ts';
import { type BvhNodes, STACK_DEPTH } from './bvh-build.ts';
import type { TriangleBvh } from './contact-bvh.ts';
import { alongSegment, segmentTriangle } from './segment-triangle.ts';

export interface SegmentHit {
  /** The point of the segment nearest the triangles (where it passes through, when it does). */
  readonly at: Vec3;
  /** Its distance to them; 0 where the segment passes through one. */
  readonly gap: number;
}

/** Shortest piece a segment is cut into. */
const MIN_PIECE = 0.25;

/** Piece length for a partner of that diagonal: at most 64 pieces across it, so a 300 m tower
 *  costs an edge no more index queries than a 16 m vehicle. */
export const pieceFor = (diag: number): number => Math.max(MIN_PIECE, diag / 64);

/** Rounding room of the box reject, metres: it may keep a triangle a hair beyond the limit, never
 *  drop one within it. */
const HAIR = 1e-9;

const lerp = (p: Vec3, q: Vec3, t: number): Vec3 => [
  p[0] + (q[0] - p[0]) * t,
  p[1] + (q[1] - p[1]) * t,
  p[2] + (q[2] - p[2]) * t,
];

/** The stretch of segment p → q inside the box lo..hi, or null (slab clipping). */
export function clipSegment(p: Vec3, q: Vec3, lo: Vec3, hi: Vec3): readonly [Vec3, Vec3] | null {
  let t0 = 0;
  let t1 = 1;
  for (let k = 0; k < 3; k++) {
    const from = p[k] ?? 0;
    const d = (q[k] ?? 0) - from;
    const below = (lo[k] ?? 0) - from;
    const above = (hi[k] ?? 0) - from;
    // Only one that does not move at all along this axis is parallel to the slab: any other, however
    // short, may start outside and end inside.
    if (d === 0) {
      if (below > 0 || above < 0) return null;
      continue;
    }
    t0 = Math.max(t0, d > 0 ? below / d : above / d);
    t1 = Math.min(t1, d > 0 ? above / d : below / d);
    if (t0 > t1) return null;
  }
  return [t0 <= 0 ? p : t0 >= 1 ? q : lerp(p, q, t0), t1 <= 0 ? p : t1 >= 1 ? q : lerp(p, q, t1)];
}

/** Does segment p + t·d (t in 0..1) pass the box at `B[o..o+6)` grown by `pad`? */
function passes(
  B: Float32Array,
  o: number,
  px: number,
  py: number,
  pz: number,
  dx: number,
  dy: number,
  dz: number,
  pad: number,
): boolean {
  let t0 = 0;
  let t1 = 1;
  const x0 = (B[o] ?? 0) - pad - px;
  const x1 = (B[o + 3] ?? 0) + pad - px;
  if (dx > 0) {
    t0 = Math.max(t0, x0 / dx);
    t1 = Math.min(t1, x1 / dx);
  } else if (dx < 0) {
    t0 = Math.max(t0, x1 / dx);
    t1 = Math.min(t1, x0 / dx);
  } else if (x0 > 0 || x1 < 0) return false;
  if (t0 > t1) return false;
  const y0 = (B[o + 1] ?? 0) - pad - py;
  const y1 = (B[o + 4] ?? 0) + pad - py;
  if (dy > 0) {
    t0 = Math.max(t0, y0 / dy);
    t1 = Math.min(t1, y1 / dy);
  } else if (dy < 0) {
    t0 = Math.max(t0, y1 / dy);
    t1 = Math.min(t1, y0 / dy);
  } else if (y0 > 0 || y1 < 0) return false;
  if (t0 > t1) return false;
  const z0 = (B[o + 2] ?? 0) - pad - pz;
  const z1 = (B[o + 5] ?? 0) + pad - pz;
  if (dz > 0) {
    t0 = Math.max(t0, z0 / dz);
    t1 = Math.min(t1, z1 / dz);
  } else if (dz < 0) {
    t0 = Math.max(t0, z1 / dz);
    t1 = Math.min(t1, z0 / dz);
  } else if (z0 > 0 || z1 < 0) return false;
  return t0 <= t1;
}

const stack = new Int32Array(STACK_DEPTH);
/** What the last `searchPiece` found: the distance, and where along the piece. */
let foundGap = Infinity;
let foundAlong = 0;

/**
 * Searches the tree for the triangle piece a → b comes nearest, within `reach` (or, when `below`,
 * strictly nearer than it). The first triangle in mesh order within `eps` wins; else the nearest
 * one, ties to the first. False when there is none.
 */
function searchPiece(
  { tri: T, order, box: B, count, link }: BvhNodes,
  a: Vec3,
  b: Vec3,
  eps: number,
  reach: number,
  below: boolean,
): boolean {
  if (order.length === 0) return false;
  const [px, py, pz] = a;
  const dx = b[0] - px;
  const dy = b[1] - py;
  const dz = b[2] - pz;
  let gap = reach;
  let winner = below ? -1 : order.length;
  let hit = false;
  let lim = reach;
  let top = 1;
  stack[0] = 0;
  while (top > 0) {
    const node = stack[--top] ?? 0;
    if (!passes(B, node * 6, px, py, pz, dx, dy, dz, lim + HAIR)) continue;
    const c = count[node] ?? 0;
    const s = link[node] ?? 0;
    if (c === 0) {
      stack[top++] = s;
      stack[top++] = node + 1;
      continue;
    }
    for (let i = s; i < s + c; i++) {
      const t = order[i] ?? 0;
      // Once one is within eps, only an earlier triangle can take its place.
      if (hit && t > winner) continue;
      const d = segmentTriangle(a, b, T, i * 9, lim);
      if (d <= eps && d <= reach && !(below && d >= reach)) {
        hit = true;
        lim = Math.min(lim, eps);
      } else if (hit || !(d < gap || (d === gap && t < winner))) continue;
      else lim = d;
      winner = t;
      gap = d;
      foundAlong = alongSegment();
    }
  }
  foundGap = gap;
  return winner >= 0 && winner < order.length;
}

/** Where segment p → q comes nearest the triangles of `bvh`, searched out to `reach`: the first
 *  point within `eps` of one (gap 0 where the segment passes through it), else the nearest within
 *  `reach`, else null. `piece` is the longest stretch searched at once (`pieceFor`). */
export function nearestOnSegment(
  p: Vec3,
  q: Vec3,
  bvh: TriangleBvh,
  eps: number,
  reach: number,
  piece: number,
): SegmentHit | null {
  // An axis-aligned segment's box is already thin: only the second-longest extent widens it.
  const x = Math.abs(q[0] - p[0]);
  const y = Math.abs(q[1] - p[1]);
  const z = Math.abs(q[2] - p[2]);
  const second = Math.max(Math.min(x, y), Math.min(Math.max(x, y), z));
  const n = Math.max(1, Math.ceil(second / piece));
  let best: SegmentHit | null = null;
  let a = p;
  for (let i = 1; i <= n; i++) {
    const b = i === n ? q : lerp(p, q, i / n);
    if (searchPiece(bvh.nodes, a, b, eps, best ? best.gap : reach, best !== null)) {
      best = { at: lerp(a, b, foundAlong), gap: foundGap };
      if (foundGap <= eps) return best;
    }
    a = b;
  }
  return best;
}
