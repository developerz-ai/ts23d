// Ray–triangle queries for the path tracer over the shared tree of bvh-build.ts: closest hit with
// an optional surface filter (alpha-tested cards drop out), and an any-hit query for shadow rays.
// The answer is defined by the plain left-to-right walk: of hits at the same distance (coincident
// faces, a shared edge) the one it meets first wins. `closest` looks into the nearer child first,
// which visits far fewer nodes, and repeats the ray left to right only when two hits tie. The back
// of a two-sided sheet gives way to its front (facing.ts), as in the rasters.

import { ONE_PLACE, opposed } from '../facing.ts';
import { type BvhData, LINK, linksOf, NODE, RIGHT } from './bvh-build.ts';

/**
 * True when the hit at (tri, b1, b2) counts (a cutout texel above the alpha cut, say). `slot` is
 * the triangle's place in the tree's left-to-right order. Must not remember: a ray may ask twice.
 */
export type HitFilter = (tri: number, b1: number, b2: number, slot: number) => boolean;

/** Closest-hit record: distance along the ray, triangle and its barycentrics of vertices b, c. */
export interface Hit {
  t: number;
  tri: number;
  b1: number;
  b2: number;
}

export const newHit = (): Hit => ({ t: 0, tri: -1, b1: 0, b2: 0 });

/** Hits within this factor of the closest repeat the ray in order: above rounding, below geometry. */
const TIE = 1 + 1e-9;
/** A front within this factor of a nearer back may be the other side of one sheet. */
const FRONT = 1 + ONE_PLACE;
/** Slack on a box's far side: a flat box must not lose a ray to rounding. */
const SLACK = 1.0000001;

export class PathBvh {
  private readonly box: Float32Array;
  private readonly link: Int32Array;
  private readonly tri: Float32Array;
  private readonly id: Int32Array;
  /** Children still to visit, as (link, count) pairs, and how far along the ray each box starts. */
  private readonly todo: Int32Array;
  private readonly near: Float64Array;

  constructor(d: BvhData) {
    this.box = d.node;
    this.link = linksOf(d.node);
    this.tri = d.tri;
    this.id = d.id;
    this.todo = new Int32Array(d.depth * 2);
    this.near = new Float64Array(d.depth);
  }

  /** Closest hit with t in (0, tmax) that `f` keeps; fills `hit`, returns whether found. */
  closest(o: ArrayLike<number>, d: ArrayLike<number>, tmax: number, hit: Hit, f?: HitFilter) {
    return this.walk(o, d, tmax, hit, false, false, f);
  }

  /** Any kept hit with t in (0, tmax): the shadow-ray query. */
  occluded(o: ArrayLike<number>, d: ArrayLike<number>, tmax: number, f?: HitFilter): boolean {
    return this.walk(o, d, tmax, NONE, true, false, f);
  }

  private walk(
    o: ArrayLike<number>,
    d: ArrayLike<number>,
    tmax: number,
    h: Hit,
    any: boolean,
    inOrder: boolean,
    f?: HitFilter,
  ): boolean {
    const ox = o[0] ?? 0;
    const oy = o[1] ?? 0;
    const oz = o[2] ?? 0;
    const dx = d[0] ?? 0;
    const dy = d[1] ?? 0;
    const dz = d[2] ?? 0;
    const ix = 1 / dx;
    const iy = 1 / dy;
    const iz = 1 / dz;
    // Word offsets of the box sides the ray meets first and last, per axis.
    const nx = ix < 0 ? 3 : 0;
    const ny = iy < 0 ? 4 : 1;
    const nz = iz < 0 ? 5 : 2;
    const fx = 3 - nx;
    const fy = 5 - ny;
    const fz = 7 - nz;
    const { box: B, link: L, tri: T, todo, near } = this;
    let best = tmax;
    /** Nothing past here matters: the closest hit so far, with room for ties and, if that hit is
     *  a back, for the front it gives way to; never past tmax. */
    let lim = tmax;
    let runnerUp = Infinity;
    let slot = -1;
    let b1 = 0;
    let b2 = 0;
    /** The closest hit is a back, and how far the closest front is. */
    let away = false;
    let front = Infinity;
    let top = 0;
    let link = 0;
    let count = 0;
    for (;;) {
      if (count === 0) {
        // Both children's slabs. A ray in the plane of a box's face divides 0 by 0 there: the NaN
        // fails its comparison, so that axis sets no limit.
        const b = link * NODE;
        const c = b + RIGHT;
        const w = b + LINK;
        let l0 = 0;
        let l1 = Infinity;
        let r0 = 0;
        let r1 = Infinity;
        let s = ((B[b + nx] ?? 0) - ox) * ix;
        if (s > l0) l0 = s;
        s = ((B[b + ny] ?? 0) - oy) * iy;
        if (s > l0) l0 = s;
        s = ((B[b + nz] ?? 0) - oz) * iz;
        if (s > l0) l0 = s;
        s = ((B[b + fx] ?? 0) - ox) * ix;
        if (s < l1) l1 = s;
        s = ((B[b + fy] ?? 0) - oy) * iy;
        if (s < l1) l1 = s;
        s = ((B[b + fz] ?? 0) - oz) * iz;
        if (s < l1) l1 = s;
        s = ((B[c + nx] ?? 0) - ox) * ix;
        if (s > r0) r0 = s;
        s = ((B[c + ny] ?? 0) - oy) * iy;
        if (s > r0) r0 = s;
        s = ((B[c + nz] ?? 0) - oz) * iz;
        if (s > r0) r0 = s;
        s = ((B[c + fx] ?? 0) - ox) * ix;
        if (s < r1) r1 = s;
        s = ((B[c + fy] ?? 0) - oy) * iy;
        if (s < r1) r1 = s;
        s = ((B[c + fz] ?? 0) - oz) * iz;
        if (s < r1) r1 = s;
        const left = l0 <= l1 * SLACK && l0 <= lim;
        const right = r0 <= r1 * SLACK && r0 <= lim;
        if (left || right) {
          const go = left && (!right || inOrder || l0 <= r0) ? w : w + 2;
          if (left && right) {
            const wait = go === w ? w + 2 : w;
            todo[top * 2] = L[wait] ?? 0;
            todo[top * 2 + 1] = L[wait + 1] ?? 0;
            near[top++] = go === w ? r0 : l0;
          }
          link = L[go] ?? 0;
          count = L[go + 1] ?? 0;
          continue;
        }
      }
      for (let s = link; s < link + count; s++) {
        const q = s * 9;
        const ax = T[q] ?? 0;
        const ay = T[q + 1] ?? 0;
        const az = T[q + 2] ?? 0;
        const e1x = (T[q + 3] ?? 0) - ax;
        const e1y = (T[q + 4] ?? 0) - ay;
        const e1z = (T[q + 5] ?? 0) - az;
        const e2x = (T[q + 6] ?? 0) - ax;
        const e2y = (T[q + 7] ?? 0) - ay;
        const e2z = (T[q + 8] ?? 0) - az;
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-18 && det < 1e-18) continue;
        const inv = 1 / det;
        const sx = ox - ax;
        const sy = oy - ay;
        const sz = oz - az;
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y;
        const qy = sz * e1x - sx * e1z;
        const qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t <= 0 || t >= tmax || t > lim) continue;
        if (f && !f(this.id[s] ?? 0, u, v, s)) continue;
        if (any) return true;
        // The determinant's sign is the winding: positive for a side turned to the ray.
        if (det > 0 && t < front) front = t;
        if (t >= best) {
          if (t < runnerUp) runnerUp = t;
          continue;
        }
        if (slot >= 0) runnerUp = best;
        best = t;
        lim = Math.min(tmax, t * (det > 0 ? (inOrder ? 1 : TIE) : FRONT));
        slot = s;
        away = det < 0;
        b1 = u;
        b2 = v;
      }
      do {
        if (top === 0) {
          /** A back with a front in its place, which may be the other side of its own sheet. */
          const pair = away && front <= best * FRONT;
          if (!inOrder && slot >= 0 && (pair || runnerUp <= best * TIE))
            return this.walk(o, d, Math.min(tmax, lim * TIE), h, any, true, f);
          if (pair) {
            // Asked once more for that side alone: other fronts may lie in the same place.
            const p = slot * 9;
            const own: HitFilter = (i, u, v, s) =>
              opposed(T, p, p + 3, p + 6, T, s * 9, s * 9 + 3, s * 9 + 6) && (!f || f(i, u, v, s));
            if (this.walk(o, d, Math.min(tmax, best * FRONT * TIE), h, false, true, own))
              return true;
          }
          h.t = best;
          h.tri = slot < 0 ? -1 : (this.id[slot] ?? 0);
          h.b1 = b1;
          h.b2 = b2;
          return slot >= 0;
        }
        top--;
      } while ((near[top] ?? 0) > lim);
      link = todo[top * 2] ?? 0;
      count = todo[top * 2 + 1] ?? 0;
    }
  }
}

/** Where `occluded` puts a hit nobody reads. */
const NONE = newHit();
