// The walk, the kneel and the stand, solved here and baked as keys. Feet are placed first and the legs
// follow (two-bone solution per frame), so a planted foot cannot slide; the battery is moved over
// the standing foot before the other one lifts; rams are aimed from pin to pin.

import { type Clip, dmath, quatFromAxisAngle, type Vec2 } from '@developerz.ai/ts23d';
import {
  ANKLE_AT,
  at3,
  BALLAST,
  type Bend,
  type Bone,
  bend,
  HIP,
  KNEE_AT,
  LEG,
  polar,
  RAMS,
  type Ram,
  REST,
  SIDES,
  type Side,
  tag,
} from './plan.ts';

/** `stance` is the share of a cycle a foot is planted; `stride` what the machine travels per cycle. */
export const WALK = { seconds: 5, stride: 1.4, stance: 0.74, lift: 0.27 } as const;
export const KNEEL = { seconds: 3, drop: 0.5 } as const;

const TURN = Math.PI * 2;
const clamp = (t: number): number => Math.min(1, Math.max(0, t));
/** Starts and stops without a jerk: 3 t of battery hang on it. */
const ease = (t: number): number => {
  const c = clamp(t);
  return c * c * c * (c * (6 * c - 15) + 10);
};
const frac = (t: number): number => t - Math.floor(t);

export interface FootPose {
  /** Ankle, fore and aft from the hip's plumb line, and up from where it stands. */
  readonly x: number;
  readonly up: number;
  /** Turn about Y; positive lifts the heel. */
  readonly tilt: number;
}

export interface Pose {
  /** Bridge up, metres. */
  readonly rise: number;
  readonly ballast: number;
  readonly feet: Readonly<Record<Side, FootPose>>;
}

/** Where a foot is at `phase` 0..1 of its own cycle: planted first, then in the air. */
export function footAt(phase: number): FootPose {
  const { stride, stance, lift } = WALK;
  const reach = (stride * stance) / 2;
  if (phase < stance) return { x: reach - stride * phase, up: 0, tilt: 0 };
  const q = (phase - stance) / (1 - stance);
  // Leaves and meets the ground at the ground's own speed.
  const slope = -stride * (1 - stance);
  const [q2, q3] = [q * q, q * q * q];
  const x =
    -reach * (2 * q3 - 3 * q2 + 1) +
    slope * (q3 - 2 * q2 + q) +
    reach * (-2 * q3 + 3 * q2) +
    slope * (q3 - q2);
  const s = dmath.sin(Math.PI * q);
  return { x, up: lift * s * s, tilt: 0.09 * s * s * dmath.cos(Math.PI * q) };
}

/** The battery is over the left foot while the right one swings, and the other way round. */
export function ballastAt(u: number): number {
  const shift = WALK.stance - 0.5;
  const side = (t: number): number => (t < shift ? 2 * ease(t / shift) - 1 : 1);
  return BALLAST.travel * (u < 0.5 ? side(u) : -side(u - 0.5));
}

/** The left foot lands at u = 0, the right half a cycle later. */
export function walkAt(u: number): Pose {
  return {
    rise: 0.018 * dmath.cos(2 * TURN * (u - 0.12)) - 0.018,
    ballast: ballastAt(frac(u)),
    feet: { 1: footAt(frac(u)), [-1]: footAt(frac(u + 0.5)) } as Record<Side, FootPose>,
  };
}

const STILL: FootPose = { x: 0, up: 0, tilt: 0 };
const kneelAt = (t: number): Pose => ({
  rise: -KNEEL.drop * ease(t),
  ballast: 0,
  feet: { 1: STILL, [-1]: STILL } as Record<Side, FootPose>,
});

/** Leg angles for a foot under a bridge that has risen by `rise`. */
export const legOf = (f: FootPose, rise: number): Bend =>
  bend([f.x, f.up + LEG.ankle - HIP.z - rise]);

const turned = (p: Vec2, about: Vec2, a: number): Vec2 => {
  const [x, z] = [p[0] - about[0], p[1] - about[1]];
  const [s, c] = [dmath.sin(a), dmath.cos(a)];
  return [about[0] + x * c + z * s, about[1] - x * s + z * c];
};

/** Where a point fixed to `bone` at rest is now, in the bridge's own space. */
export function carried(p: Vec2, bone: Bone, leg: Bend, tilt: number): Vec2 {
  const hip: Vec2 = [0, HIP.z];
  if (bone === 'hull') return p;
  if (bone === 'thigh') return turned(p, hip, leg.thigh - REST.thigh);
  const knee = polar(hip, leg.thigh, LEG.thigh);
  const moved = (from: Vec2, to: Vec2, a: number): Vec2 => {
    const q = turned(p, from, a);
    return [q[0] + to[0] - from[0], q[1] + to[1] - from[1]];
  };
  if (bone === 'shin') return moved(KNEE_AT, knee, leg.shin - REST.shin);
  return moved(ANKLE_AT, polar(knee, leg.shin, LEG.shin), tilt);
}

/** Turn of each bone about Y against the bridge, from rest. */
const spun = (bone: Bone, leg: Bend, tilt: number): number =>
  bone === 'hull'
    ? 0
    : bone === 'thigh'
      ? leg.thigh - REST.thigh
      : bone === 'shin'
        ? leg.shin - REST.shin
        : tilt;

/** Angle of the line between two points, as a turn about +Y counts it. */
const heading = (a: Vec2, b: Vec2): number => dmath.atan2(-(b[1] - a[1]), b[0] - a[0]);

/** Turn of a ram's barrel against the part it is pinned to, and the distance between its pins. */
export function aim(r: Ram, leg: Bend, tilt: number): { turn: number; length: number } {
  const [a, b] = [carried(r.from, r.on, leg, tilt), carried(r.to, r.pushes, leg, tilt)];
  const turn = heading(a, b) - heading(r.from, r.to) - spun(r.on, leg, tilt);
  return {
    turn: turn - TURN * Math.round(turn / TURN),
    length: dmath.hypot(b[0] - a[0], b[1] - a[1]),
  };
}

/** One pose per key into tracks. Everything the clips move is named here once. */
function bake(name: string, seconds: number, loop: boolean, poses: readonly Pose[]): Clip {
  const times = Float32Array.from(poses, (_, i) => (i / (poses.length - 1)) * seconds);
  const turn = (part: string, angle: (p: Pose) => number) => ({
    part,
    path: 'rotation' as const,
    times,
    values: Float32Array.from(poses.flatMap((p) => quatFromAxisAngle([0, 1, 0], angle(p)))),
  });
  /** `by` is how far from its place at rest, as a clip's translation always is. */
  const move = (part: string, by: (p: Pose) => readonly number[]) => ({
    part,
    path: 'translation' as const,
    times,
    values: Float32Array.from(poses.flatMap((p) => [...by(p)])),
  });
  const legs = SIDES.flatMap((s) => {
    const leg = (p: Pose): Bend => legOf(p.feet[s], p.rise);
    const tilt = (p: Pose): number => p.feet[s].tilt;
    const n = tag(s);
    return [
      turn(`thigh_${n}`, (p) => leg(p).thigh - REST.thigh),
      turn(`shin_${n}`, (p) => leg(p).shin - REST.shin - (leg(p).thigh - REST.thigh)),
      turn(`foot_${n}`, (p) => tilt(p) - (leg(p).shin - REST.shin)),
      ...RAMS.flatMap((r) => {
        const rest = at3([r.to[0] - r.from[0], r.to[1] - r.from[1]], 0);
        const long = dmath.hypot(rest[0], rest[2]);
        return [
          turn(`${r.name}_${n}`, (p) => aim(r, leg(p), tilt(p)).turn),
          move(`${r.name.replace('ram', 'rod')}_${n}`, (p) => {
            const k = aim(r, leg(p), tilt(p)).length / long - 1;
            return [rest[0] * k, 0, rest[2] * k];
          }),
        ];
      }),
    ];
  });
  return {
    name,
    seconds,
    loop,
    tracks: [
      move('hull', (p) => [0, 0, p.rise]),
      move('ballast', (p) => [0, p.ballast, 0]),
      ...legs,
    ],
  };
}

const even = (n: number): number[] => Array.from({ length: n + 1 }, (_, i) => i / n);

export function walkerClips(): Clip[] {
  const down = even(30).map(kneelAt);
  return [
    bake('walk', WALK.seconds, true, even(100).map(walkAt)),
    bake('kneel', KNEEL.seconds, false, down),
    bake('stand', KNEEL.seconds, false, [...down].reverse()),
  ];
}
