// Area-weighted samples of a shell's surface, the points the contact patch is measured at: the
// corners and edge midpoints of each triangle (no area, but they catch corner and edge contacts)
// and the centroids of its k² parts. Counted first, so a capped set writes only the samples its
// stride keeps.

import type { Bounds } from '../core/index.ts';
import type { Shell } from './connections-shells.ts';
import { probeOf } from './contact-probe.ts';

export interface Samples {
  /** xyz per sample. */
  readonly p: Float64Array;
  /** Face normal per sample (unit). */
  readonly n: Float64Array;
  /** Area each sample stands for, m². */
  readonly w: Float64Array;
  /** Triangle each sample lies on: where its nine floats start. */
  readonly of: Int32Array;
  readonly count: number;
}

/** Where the weightless samples sit, as shares of the two sides from the first corner. */
const RIM = [0, 0, 1, 0, 0, 1, 0.5, 0, 0, 0.5, 0.5, 0.5] as const;
const RIM_COUNT = RIM.length / 2;

const length = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z);

const arrays = (count: number): Omit<Samples, 'count'> => ({
  p: new Float64Array(count * 3),
  n: new Float64Array(count * 3),
  w: new Float64Array(count),
  of: new Int32Array(count),
});

/** Most samples a contact patch is measured at. */
export const PATCH_CAP = 2000;
const shared = arrays(PATCH_CAP);

/** The samples of `a` a patch on `b` is measured at, in arrays the next call writes over: a tower
 *  has a hundred thousand pairs of pieces, and new arrays for each cost more than the maths.
 *  Only the first `count` samples are this pair's. */
export const patchSamples = (a: Shell, b: Shell, pad: number, step: number): Samples =>
  samplesIn(a, b.bounds, pad, step, PATCH_CAP, 4, shared);

/** Samples of `s` on triangles inside `box` (+pad): each triangle cut into k² parts (k from `step`,
 *  at most `maxSplit`);
 *  above `cap` samples a fixed stride keeps every k-th one with its weight scaled (deterministic).
 *  `into`, when given, holds at least `cap` samples and is written instead of new arrays. */
export function samplesIn(
  s: Shell,
  box: Bounds | null,
  pad: number,
  step: number,
  cap = PATCH_CAP,
  maxSplit = 4,
  into?: Omit<Samples, 'count'>,
): Samples {
  const P = s.mesh.positions;
  const tris = box
    ? probeOf(s).trianglesIn(
        [box.min[0] - pad, box.min[1] - pad, box.min[2] - pad],
        [box.max[0] + pad, box.max[1] + pad, box.max[2] + pad],
      )
    : null;
  const n = tris ? tris.length : P.length / 9;
  // Parts along a side per triangle; 0 for one with no area, which gives no samples.
  const split = new Int32Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const k = splitOf(P, (tris ? (tris[i] ?? 0) : i) * 9, step, maxSplit);
    split[i] = k;
    if (k > 0) total += RIM_COUNT + k * k;
  }
  const stride = Math.max(1, Math.ceil(total / cap));
  const count = Math.ceil(total / stride);
  const out: Samples = { ...(into ?? arrays(count)), count };
  // The running sample number, and the next one the stride keeps.
  let from = 0;
  let next = 0;
  for (let i = 0; i < n; i++) {
    const k = split[i] ?? 0;
    if (k === 0) continue;
    const to = from + RIM_COUNT + k * k;
    if (next < to) next = write(out, P, (tris ? (tris[i] ?? 0) : i) * 9, k, from, next, stride);
    from = to;
  }
  return out;
}

/** Parts a side of the triangle at P[o..o+9) is cut into (0 for a triangle with no area). */
function splitOf(P: Float32Array, o: number, step: number, maxSplit: number): number {
  const ax = P[o] ?? 0;
  const ay = P[o + 1] ?? 0;
  const az = P[o + 2] ?? 0;
  const bx = P[o + 3] ?? 0;
  const by = P[o + 4] ?? 0;
  const bz = P[o + 5] ?? 0;
  const cx = P[o + 6] ?? 0;
  const cy = P[o + 7] ?? 0;
  const cz = P[o + 8] ?? 0;
  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  if (length(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-14) return 0;
  const longest = Math.max(
    length(ux, uy, uz),
    length(vx, vy, vz),
    length(bx - cx, by - cy, bz - cz),
  );
  return Math.min(maxSplit, Math.max(1, Math.ceil(longest / step)));
}

/** Writes the samples the stride keeps of one triangle, whose first sample is number `from`;
 *  returns the next number to keep. */
function write(
  out: Samples,
  P: Float32Array,
  o: number,
  k: number,
  from: number,
  next: number,
  stride: number,
): number {
  const ax = P[o] ?? 0;
  const ay = P[o + 1] ?? 0;
  const az = P[o + 2] ?? 0;
  const ux = (P[o + 3] ?? 0) - ax;
  const uy = (P[o + 4] ?? 0) - ay;
  const uz = (P[o + 5] ?? 0) - az;
  const vx = (P[o + 6] ?? 0) - ax;
  const vy = (P[o + 7] ?? 0) - ay;
  const vz = (P[o + 8] ?? 0) - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const len = length(nx, ny, nz);
  const w = (len / 2 / (k * k)) * stride;
  let keep = next;
  const put = (fu: number, fv: number, weight: number): void => {
    const j = keep / stride;
    out.p[j * 3] = ax + ux * fu + vx * fv;
    out.p[j * 3 + 1] = ay + uy * fu + vy * fv;
    out.p[j * 3 + 2] = az + uz * fu + vz * fv;
    out.n[j * 3] = nx / len;
    out.n[j * 3 + 1] = ny / len;
    out.n[j * 3 + 2] = nz / len;
    out.w[j] = weight;
    out.of[j] = o;
    keep += stride;
  };
  let at = from;
  for (let r = 0; r < RIM_COUNT; r++, at++)
    if (at === keep) put(RIM[r * 2] ?? 0, RIM[r * 2 + 1] ?? 0, 0);
  // Centroids of the k² sub-triangles of a regular split (upward and downward ones).
  for (let i = 0; i < k; i++)
    for (let j = 0; j + i < k; j++) {
      if (at++ === keep) put((i + 1 / 3) / k, (j + 1 / 3) / k, w);
      if (j + i < k - 1 && at++ === keep) put((i + 2 / 3) / k, (j + 2 / 3) / k, w);
    }
  return keep;
}
