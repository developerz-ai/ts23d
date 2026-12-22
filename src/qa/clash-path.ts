// Swept volume of a part on a path (orbit, crank, piston) for the clashes gate: the moving body's
// own bounding box, carried through the real motion (motionPose, the same poses the GLB bakes).
// Seen from the body, a still point moves: from each pose to the next along a line, near enough. It
// is swept when one of those lines runs through the box, so nothing is stepped over however long
// the arm or thin the body: a coupling rod sweeps its circle, a connecting rod its tilting stroke.

import {
  type BakedMotion,
  cyclesOf,
  dmath,
  LOOP_SECONDS,
  type Mesh,
  motionPose,
  quatRotate,
  rateOf,
  type Vec3,
} from '../core/index.ts';
import { dot, shave, type Volume } from './clash-sweep.ts';

/** Poses per cycle: 48, or more where the line would leave the true way by over a millimetre, or a
 *  quarter of a thinner body. */
const MIN_POSES = 48;
const MAX_POSES = 4096;
const SAGITTA = 0.001;

type Pose = ReturnType<typeof motionPose>;

/** The eight corners of a box. */
function cornersOf(lo: readonly number[], hi: readonly number[]): Vec3[] {
  const out: Vec3[] = [];
  for (const x of [lo[0] ?? 0, hi[0] ?? 0])
    for (const y of [lo[1] ?? 0, hi[1] ?? 0])
      for (const z of [lo[2] ?? 0, hi[2] ?? 0]) out.push([x, y, z]);
  return out;
}

/** Where a pose carries a point of the body, in the pivot's frame. */
function carried({ rotation, offset }: Pose, p: Vec3): Vec3 {
  const q = quatRotate(rotation, p);
  return [q[0] + offset[0], q[1] + offset[1], q[2] + offset[2]];
}

/** Poses round one cycle, near enough for `corners` to go straight from one to the next, `most`
 *  metres off their way at the farthest. */
function posesOf(motion: BakedMotion, corners: readonly Vec3[], most: number): Pose[] {
  // One cycle of the clip: the time of a whole turn at the baked (rounded) rate.
  const cycle = LOOP_SECONDS / Math.abs(cyclesOf(rateOf(motion)));
  const round = (n: number): Pose[] =>
    Array.from({ length: n }, (_, i) => motionPose(motion, (i / n) * cycle));
  const poses = round(MIN_POSES);
  // Between two poses a way bends off its chord by an eighth of how much the step changes.
  let bend = 0;
  for (const c of corners) {
    const way = poses.map((p) => carried(p, c));
    way.forEach((b, i) => {
      const a = way.at(i - 1) ?? b;
      const d = way[(i + 1) % way.length] ?? b;
      const off = ([0, 1, 2] as const).map((k) => a[k] - 2 * b[k] + d[k]);
      bend = Math.max(bend, dmath.hypot(off[0] ?? 0, off[1] ?? 0, off[2] ?? 0) / 8);
    });
  }
  // Twice the poses, a quarter of the bend.
  const n = Math.ceil(MIN_POSES * Math.sqrt(bend / most));
  return n > MIN_POSES ? round(Math.min(MAX_POSES, n)) : poses;
}

/** The line a → b runs through the inside of the box lo–hi. */
function through(a: Vec3, b: Vec3, lo: readonly number[], hi: readonly number[]): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const k of [0, 1, 2] as const) {
    const d = b[k] - a[k];
    const below = (lo[k] ?? 0) - a[k];
    const above = (hi[k] ?? 0) - a[k];
    if (d === 0) {
      if (below >= 0 || above <= 0) return false;
      continue;
    }
    t0 = Math.max(t0, d > 0 ? below / d : above / d);
    t1 = Math.min(t1, d > 0 ? above / d : below / d);
    if (t0 >= t1) return false;
  }
  return true;
}

/**
 * `mesh` (world space) moving by `motion` about the pivot `origin`, whose own frame is yawed by
 * `yaw` about Z. One cycle is enough: every cycle retraces it.
 */
export function pathVolume(mesh: Mesh, origin: Vec3, yaw: number, motion: BakedMotion): Volume {
  const c = dmath.cos(yaw);
  const s = dmath.sin(yaw);
  const toLocal = (p: Vec3): Vec3 => {
    const d: Vec3 = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]];
    return [d[0] * c + d[1] * s, -d[0] * s + d[1] * c, d[2]];
  };
  const toWorld = (p: Vec3): Vec3 => [
    origin[0] + p[0] * c - p[1] * s,
    origin[1] + p[0] * s + p[1] * c,
    origin[2] + p[2],
  ];
  // The body's box in its own (yawed) frame, so a yawed rod is not fattened by a world AABB.
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const P = mesh.positions;
  for (let i = 0; i < P.length; i += 3) {
    const l = toLocal([P[i] ?? 0, P[i + 1] ?? 0, P[i + 2] ?? 0]);
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k] ?? 0, l[k] ?? 0);
      hi[k] = Math.max(hi[k] ?? 0, l[k] ?? 0);
    }
  }
  const corners = cornersOf(lo, hi);
  const eps = [0, 1, 2].map((k) => shave((hi[k] ?? 0) - (lo[k] ?? 0)));
  const inLo = lo.map((v, k) => v + (eps[k] ?? 0));
  const inHi = hi.map((v, k) => v - (eps[k] ?? 0));
  const thin = Math.min(...[0, 1, 2].map((k) => (hi[k] ?? 0) - (lo[k] ?? 0)));
  // A sheet has no thickness: a tenth of a millimetre is as fine as it gets.
  const poses = posesOf(motion, corners, Math.min(SAGITTA, Math.max(thin, 4e-4) / 4));
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const pose of poses)
    for (const p of corners) {
      const w = toWorld(carried(pose, p));
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k] ?? 0, w[k] ?? 0);
        max[k] = Math.max(max[k] ?? 0, w[k] ?? 0);
      }
    }
  // The middle of the box at each pose, and how far from it the box can reach.
  const mid: Vec3 = [
    ((lo[0] ?? 0) + (hi[0] ?? 0)) / 2,
    ((lo[1] ?? 0) + (hi[1] ?? 0)) / 2,
    ((lo[2] ?? 0) + (hi[2] ?? 0)) / 2,
  ];
  const reach = dmath.hypot((hi[0] ?? 0) - mid[0], (hi[1] ?? 0) - mid[1], (hi[2] ?? 0) - mid[2]);
  const middles = poses.map((pose) => carried(pose, mid));
  // How near the middle a point must come during the step to be reached in it, squared.
  const near = middles.map((m, i) => {
    const next = middles[(i + 1) % middles.length] ?? m;
    const d = reach + dmath.hypot(next[0] - m[0], next[1] - m[1], next[2] - m[2]) + SAGITTA;
    return d * d;
  });
  /** A point of the pivot's frame, seen from the body in a pose. */
  const seen = (pose: Pose, l: Vec3): Vec3 =>
    quatRotate(
      pose.rotation,
      [l[0] - pose.offset[0], l[1] - pose.offset[1], l[2] - pose.offset[2]],
      true,
    );
  const band = thinBand(origin, [c, s], inLo, inHi, poses);
  return {
    min,
    max,
    ...(band ? { band } : {}),
    inside: (x, y, z) => {
      const l = toLocal([x, y, z]);
      return poses.some((pose, i) => {
        const [mx, my, mz] = middles[i] ?? mid;
        const [dx, dy, dz] = [l[0] - mx, l[1] - my, l[2] - mz];
        if (dx * dx + dy * dy + dz * dz > (near[i] ?? 0)) return false;
        const next = poses[(i + 1) % poses.length] ?? pose;
        return through(seen(pose, l), seen(next, l), inLo, inHi);
      });
    },
  };
}

/**
 * The band along the body's thinnest local axis, when every pose keeps that axis fixed (a rod
 * orbiting about its own thickness axis): the swept volume then never leaves the band the rod's
 * thickness carried by the poses' offsets. Undefined when a pose tilts it.
 */
function thinBand(
  origin: Vec3,
  [c, s]: readonly [number, number],
  inLo: readonly number[],
  inHi: readonly number[],
  poses: readonly Pose[],
): Volume['band'] {
  const spans = [0, 1, 2].map((k) => (inHi[k] ?? 0) - (inLo[k] ?? 0));
  const k = spans.indexOf(Math.min(...spans));
  const e: Vec3 = [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0];
  let lo = Infinity;
  let hi = -Infinity;
  for (const pose of poses) {
    if (dot(quatRotate(pose.rotation, e), e) < 1 - 1e-9) return undefined;
    lo = Math.min(lo, pose.offset[k] ?? 0);
    hi = Math.max(hi, pose.offset[k] ?? 0);
  }
  // Local axis k in world space (the pivot frame is yawed about Z).
  const dir: Vec3 = k === 0 ? [c, s, 0] : k === 1 ? [-s, c, 0] : [0, 0, 1];
  const at = dot(origin, dir);
  return { dir, lo: at + (inLo[k] ?? 0) + lo, hi: at + (inHi[k] ?? 0) + hi };
}
