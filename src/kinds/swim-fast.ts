// The fast start, a non-looping swim clip: stage 1 bends the body into a C, stage 2 throws it the
// other way as the mean heading turns, stage 3 swims off at burst frequency [D15]. The bite is in
// swim-bite.ts.

import type { Clip, Vec3 } from '../core/index.ts';
import { dmath } from '../core/index.ts';
import { bakeChainClip } from './chain-bake.ts';
import { ramp } from './chain-drivers.ts';
import { type ChainField, fadeField, sumFields } from './chain-field.ts';
import { bodyWave, finDrives, type SwimRig } from './swim-rig.ts';

const DEG = Math.PI / 180;
/** Stage 1, mean 51.6 ms in a 12 to 13 cm fish [D15], whose fast band is 22 Hz [SR23]: as a share
 *  of a fast tail beat it carries across sizes [D]. */
const STAGE_ONE_BEATS = 0.0516 * 22;
/** Mean stage 1 turn [D15]. */
const TURN = 77.2 * DEG;
/** Share of the turn the C bend reverses to in stage 2 (design). */
const REBOUND = 0.5;
/** Swim-off stage, tail beats (design). */
const SWIM_BEATS = 2;

/** One fast start to the left (side 1) or right (-1), ending in burst swimming. */
export function cstartClip(rig: SwimRig, name: string, side: 1 | -1): Clip {
  const f = rig.burstHz;
  const t1 = (STAGE_ONE_BEATS / f) * rig.p.startSlow;
  const t2 = t1; // No published stage 2 time in the opened sources (design).
  const t3 = SWIM_BEATS / f;
  const T = t1 + t2 + t3;
  const U = rig.p.stride * f * rig.L;
  // b: end-to-end body bend. m: mean body heading. The head leads the mean by half the bend.
  const bend = (t: number): number =>
    TURN *
    (2 * ramp(t, 0, t1) -
      (2 + REBOUND * 2) * ramp(t, t1, t1 + t2) +
      REBOUND * 2 * ramp(t, t1 + t2, t1 + t2 + t3 / 2));
  const mean = (t: number): number => TURN * ramp(t, t1, t1 + t2);
  const steps = 400;
  const path: Vec3[] = [[0, 0, 0]];
  for (let i = 1; i <= steps; i++) {
    const t = ((i - 0.5) * T) / steps;
    const v = U * ramp(t, t1, t1 + t2);
    const h = side * mean(t);
    const p = path[i - 1] ?? [0, 0, 0];
    path.push([p[0] + (v * dmath.cos(h) * T) / steps, p[1] + (v * dmath.sin(h) * T) / steps, 0]);
  }
  const alpha = rig.p.alpha?.burst ?? 0;
  const swim = fadeField(bodyWave(rig, f, alpha), (t) => ramp(t, t1 + t2, t1 + t2 + t3 / 2));
  const curl: ChainField = { kn: (_s, t) => -side * rig.z * bend(t) };
  return bakeChainClip({
    name,
    plan: rig.plan,
    seconds: T,
    loop: false,
    cycles: T * f,
    drives: [{ chain: rig.body, field: sumFields(swim, curl) }, ...finDrives(rig, f, swim)],
    root: (t) => {
      const i = Math.min(steps, Math.max(0, Math.round((t / T) * steps)));
      return {
        pos: path[i] ?? [0, 0, 0],
        yaw: side * (mean(t) + bend(t) / 2),
      };
    },
    recoil: { chains: rig.path, axes: [0, 1] },
  });
}
