// Points on a static part that the clashes gate asks a swept volume about. A mesh's own samples
// (surface-samples.ts) are made once, for every sweep, and capped per triangle: past a few metres
// they thin out. So a long triangle is halved here, for one sweep, until its pieces are short
// enough or lie clear of it: a mast 80 m tall costs what passes it. What a wall of such triangles
// comes to fits in no memory, so the points are handed on a batch at a time.

import { dmath, type Mesh, type Vec3 } from '../core/index.ts';
import { type Put, sectionSamples } from './clash-section.ts';
import type { Volume } from './clash-sweep.ts';
import { samplePoints } from './geometry.ts';

/** Sample spacing on the static parts (m), and the face-interior lattice cap per triangle: 400
 *  points are 28 steps a side. */
const STEP = 0.1;
const INTERIOR = 400;
/** Longest side the lattice still covers at STEP, metres. */
const LONG = 28 * STEP;
/** Sweeps up to this far across, corner to corner, are asked at STEP, metres: a rotor 80 m wide. */
const FINE = 150;
/** Points handed on at once. */
const BATCH = 8192;
/** The batch being filled: one for all, asked for each part and sweep and never two at a time. */
const batch = new Float64Array(BATCH * 3);

const apart = (p: Vec3, q: Vec3): number => dmath.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
const middle = (p: Vec3, q: Vec3): Vec3 => [
  (p[0] + q[0]) / 2,
  (p[1] + q[1]) / 2,
  (p[2] + q[2]) / 2,
];

/** The box of a triangle meets the volume's, and its span along the band the band. */
function comesNear(v: Volume, p: Vec3, q: Vec3, r: Vec3): boolean {
  for (const k of [0, 1, 2] as const)
    if (Math.max(p[k], q[k], r[k]) < v.min[k] || Math.min(p[k], q[k], r[k]) > v.max[k])
      return false;
  if (!v.band) return true;
  const { dir, lo, hi } = v.band;
  const along = (c: Vec3): number => c[0] * dir[0] + c[1] * dir[1] + c[2] * dir[2];
  const [a, b, c] = [along(p), along(q), along(r)];
  return Math.max(a, b, c) > lo && Math.min(a, b, c) < hi;
}

type Tri = readonly [Vec3, Vec3, Vec3];
const known = new WeakMap<Mesh, readonly Tri[]>();

/** The triangles too long for the mesh's own samples; most meshes have none. Every sweep asks. */
function longTriangles(mesh: Mesh): readonly Tri[] {
  const hit = known.get(mesh);
  if (hit) return hit;
  const { positions: P, indices: I } = mesh;
  const out: Tri[] = [];
  const corner = (t: number): Vec3 => {
    const i = (I[t] ?? 0) * 3;
    return [P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0];
  };
  for (let t = 0; t + 2 < I.length; t += 3) {
    const [p, q, r] = [corner(t), corner(t + 1), corner(t + 2)];
    const longest = Math.max(apart(p, q), apart(q, r), apart(r, p));
    // A corner that is no number has no halves: `non-finite` reports it.
    if (longest > LONG && longest < Infinity) out.push([p, q, r]);
  }
  known.set(mesh, out);
  return out;
}

/** Points every STEP over the long triangles, near the volume; farther apart where that is wider
 *  than FINE, so that no sweep asks for more than some million of a triangle. False when `put` wants
 *  no more. */
function longSamples(mesh: Mesh, v: Volume, put: Put): boolean {
  const coarse = Math.max(1, apart(v.min, v.max) / FINE);
  const [step, long] = [STEP * coarse, LONG * coarse];
  const cover = (p: Vec3, q: Vec3, r: Vec3, longest: number): boolean => {
    const n = Math.max(1, Math.ceil(longest / step));
    for (let i = 0; i <= n; i++)
      for (let j = 0; i + j <= n; j++) {
        const at = (k: 0 | 1 | 2): number =>
          p[k] + ((q[k] - p[k]) * i) / n + ((r[k] - p[k]) * j) / n;
        if (!put(at(0), at(1), at(2))) return false;
      }
    return true;
  };
  const piece = (p: Vec3, q: Vec3, r: Vec3): boolean => {
    if (!comesNear(v, p, q, r)) return true;
    const [l0, l1, l2] = [apart(q, r), apart(r, p), apart(p, q)];
    const longest = Math.max(l0, l1, l2);
    if (longest <= long) return cover(p, q, r, longest);
    // The corner opposite the longest side first.
    const [o, b, c] = l0 === longest ? [p, q, r] : l1 === longest ? [q, r, p] : [r, p, q];
    const m = middle(b, c);
    return piece(o, b, m) && piece(o, m, c);
  };
  return longTriangles(mesh).every(([p, q, r]) => piece(p, q, r));
}

/** The samples of a static part that lie in the box of the volume, xyz after xyz, a batch at a time:
 *  `take` reads it at once, for the next one overwrites it, and says whether it wants more. */
export function samplesNear(mesh: Mesh, v: Volume, take: (batch: Float64Array) => boolean): void {
  const { min, max } = v;
  let n = 0;
  const put: Put = (x, y, z) => {
    if (x < min[0] || x > max[0] || y < min[1] || y > max[1] || z < min[2] || z > max[2])
      return true;
    batch[n] = x;
    batch[n + 1] = y;
    batch[n + 2] = z;
    n += 3;
    if (n < batch.length) return true;
    n = 0;
    return take(batch);
  };
  const own = samplePoints(mesh, STEP, 4, INTERIOR);
  for (let i = 0; i < own.length; i += 3)
    if (!put(own[i] ?? 0, own[i + 1] ?? 0, own[i + 2] ?? 0)) return;
  if (longSamples(mesh, v, put) && sectionSamples(mesh, v, put) && n > 0)
    take(batch.subarray(0, n));
}
