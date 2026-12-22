// The machine's skeleton in metres, standing: where every pin is. Asset space: Z up, front +X, the ground
// under the hips is the origin. Everything else is built round these points.

import { dmath, type Vec2, type Vec3 } from '@developerz.ai/ts23d';

export type Lod = 0 | 1 | 2;
export type Side = 1 | -1;
/** Heights of the cab's steps. Kneeling takes half a metre off them: the lowest is then a stair. */
export const STEPS = [1.08, 1.35, 1.62] as const;

export const SIDES = [1, -1] as const;
/** Node suffix: left is +Y. */
export const tag = (s: Side): string => (s > 0 ? 'l' : 'r');

/** Pin to pin, and the ankle pin's height over the sole. */
export const LEG = { thigh: 1.15, shin: 1.15, ankle: 0.34 } as const;
export const HIP = { y: 1.02, z: 2.39 } as const;

/** Fore-and-aft plane point of a leg part, as [x, z]. */
export const polar = (from: Vec2, angle: number, along: number, front = 0): Vec2 => {
  const [s, c] = [dmath.sin(angle), dmath.cos(angle)];
  // `angle` 0 hangs straight down; positive swings the lower end backwards, as a turn about +Y does.
  return [from[0] - s * along + c * front, from[1] - c * along - s * front];
};

export interface Bend {
  readonly thigh: number;
  readonly shin: number;
}

/** Thigh and shin angles that put the ankle at `v` from the hip, knee to the rear. */
export function bend(v: Vec2): Bend {
  const d = dmath.hypot(v[0], v[1]);
  const { thigh: a, shin: b } = LEG;
  const line = dmath.atan2(-v[0], -v[1]);
  const open = (x: number): number => dmath.acos(Math.min(1, Math.max(-1, x)));
  return {
    thigh: line + open((a * a + d * d - b * b) / (2 * a * d)),
    shin: line - open((b * b + d * d - a * a) / (2 * b * d)),
  };
}

const HIP_AT: Vec2 = [0, HIP.z];
export const REST: Bend = bend([0, LEG.ankle - HIP.z]);
export const KNEE_AT: Vec2 = polar(HIP_AT, REST.thigh, LEG.thigh);
export const ANKLE_AT: Vec2 = [0, LEG.ankle];

/** What a ram's end is pinned to. */
export type Bone = 'hull' | 'thigh' | 'shin' | 'foot';

export interface Ram {
  readonly name: string;
  /** Barrel and rod pins at rest, [x, z]. */
  readonly from: Vec2;
  readonly to: Vec2;
  readonly on: Bone;
  readonly pushes: Bone;
  /** Eye of the barrel to its open end, metres. */
  readonly barrel: number;
  /** Outer radii of barrel and rod. */
  readonly bore: number;
  readonly rod: number;
}

export const RAMS: readonly Ram[] = [
  {
    name: 'hip_ram',
    from: [-0.7, 2.72],
    to: polar(HIP_AT, REST.thigh, 0.62, -0.17),
    on: 'hull',
    pushes: 'thigh',
    barrel: 0.58,
    bore: 0.066,
    rod: 0.036,
  },
  {
    name: 'knee_ram',
    from: polar(HIP_AT, REST.thigh, 0.24, 0.19),
    to: polar(KNEE_AT, REST.shin, 0.52, 0.16),
    on: 'thigh',
    pushes: 'shin',
    barrel: 0.68,
    bore: 0.078,
    rod: 0.044,
  },
  {
    name: 'ankle_ram',
    from: polar(ANKLE_AT, REST.shin, -0.8, -0.15),
    to: [-0.27, 0.33],
    on: 'shin',
    pushes: 'foot',
    barrel: 0.46,
    bore: 0.05,
    rod: 0.028,
  },
];

/** The battery on the bridge: how far it rolls to either side, and its weight. */
export const BALLAST = { travel: 0.7, kg: 3000, z: 3.02 } as const;

/** A foot's sole from the ankle: length along X, and its reach inwards and outwards along Y. */
export const FOOT = { front: 0.61, rear: -0.61, inner: 0.88, outer: 0.26 } as const;

/** Bridge, from below to its top, and half its length along Y. */
export const BRIDGE = { low: 2.5, top: 2.93, half: 1.24, front: 0.3, rear: -0.3 } as const;

export const at3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]];
