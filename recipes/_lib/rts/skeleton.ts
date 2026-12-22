// The Saltmarch figure's joints. A 1.79 m body at seven heads stands on both feet, one a step ahead
// of the other and the toes turned out; the arms are solved from what the hands hold, so a rifle, a
// pick or an empty hand each gives its own elbows. Everything here is a point or an axis: body.ts
// and hands.ts put flesh and cloth on it, and gear reads the same joints to follow the limbs.

import {
  add,
  cross,
  dmath,
  dot,
  normalize,
  type Rng,
  scale,
  sub,
  Ts23dError,
  type Vec3,
} from '@developerz.ai/ts23d';

/**
 * Stance and head of one figure (D597): `splay` sets the feet apart (each ankle `splay` × 0.9 m
 * outboard of its hip) and `headYaw` turns the head about the neck (+ = toward +Y). Callers draw
 * them per instance from their rng.
 */
export interface Pose {
  readonly splay: number;
  readonly headYaw: number;
}

/** The figure's default pose: feet a little apart, looking ahead. */
export const DEFAULT_POSE: Pose = { splay: 0.07, headYaw: 0 };

/** A pose for one instance of a unit from its own rng: feet 5–11 % apart, head ±0.3 rad. */
export const unitPose = (rng: Rng): Pose => ({
  splay: rng.range(0.05, 0.11),
  headYaw: rng.range(-0.3, 0.3),
});

/** What a hand closes round: a handle of radius `r` through `at` along unit `axis`. */
export interface Hold {
  readonly at: Vec3;
  /** Along the handle, toward the thumb. */
  readonly axis: Vec3;
  readonly r: number;
  /** The way the knuckles point (made square to the axis): the wrist comes from behind it. */
  readonly reach: Vec3;
}

/** A hold with its axes made square: X = reach, Z = axis. */
export const squared = (h: Hold): Hold => {
  const axis = normalize(h.axis);
  const reach = sub(h.reach, scale(axis, dot(h.reach, axis)));
  if (dmath.hypot(...reach) < 1e-6)
    throw new Ts23dError('T3D_RECIPE_INVALID', {
      cause: `a hold's reach [${h.reach.join(', ')}] runs along its handle [${h.axis.join(', ')}], so the hand has no palm side`,
      fix: 'point reach the way the knuckles face, across the handle: [1, 0, 0] for an upright one',
    });
  return { ...h, axis, reach: normalize(reach) };
};

/** Life-size glove (m): the wrist sits this far behind the handle and this far off its side. */
export const HAND = { back: 0.088, palm: 0.017 } as const;

/** Where the wrist lands for a hold; `side` +1 left hand, −1 right hand. */
function wristOf(h: Hold, side: 1 | -1): Vec3 {
  const q = squared(h);
  const across = scale(cross(q.axis, q.reach), side);
  return add(q.at, add(scale(q.reach, -HAND.back), scale(across, q.r + HAND.palm)));
}

/** The middle joint of a two-bone limb a → b with lengths la, lb, bent toward `pole`. */
export function bend(a: Vec3, b: Vec3, la: number, lb: number, pole: Vec3): Vec3 {
  const d = sub(b, a);
  const gap = dmath.hypot(...d);
  // Ends that meet give no line to bend from: the first bone goes straight to the pole, or forward
  // where there is none.
  if (gap < 1e-6)
    return add(a, scale(dmath.hypot(...pole) > 1e-6 ? normalize(pole) : [1, 0, 0], la));
  // Nearer than the bones can fold, or further than they reach: as close as they come.
  const len = Math.min(Math.max(gap, Math.abs(la - lb)), (la + lb) * 0.999);
  const u = normalize(d);
  const x = (la * la - lb * lb + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, la * la - x * x));
  const side = sub(pole, scale(u, dot(pole, u)));
  // A pole along the limb says nothing: any side will do, always the same one.
  const out =
    dmath.hypot(...side) > 1e-6
      ? normalize(side)
      : normalize(cross(u, Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  return add(a, add(scale(u, x), scale(out, h)));
}

export interface Leg {
  readonly hip: Vec3;
  readonly knee: Vec3;
  readonly ankle: Vec3;
  /** Heading of the foot (rad about +Z, + = toward +Y). */
  readonly toe: number;
}

export interface Arm {
  readonly shoulder: Vec3;
  readonly elbow: Vec3;
  readonly wrist: Vec3;
}

/** Half the hip-joint and shoulder-joint spans, and the bone lengths (m). */
const HIP = { y: 0.095, z: 0.915 } as const;
const SHOULDER: Vec3 = [-0.005, 0.185, 1.4];
const THIGH = 0.425;
const SHIN = 0.405;
const UPPER = 0.285;
const FORE = 0.255;
/** Ankle height, and how far the left foot stands ahead and the right one behind. */
const ANKLE = { z: 0.1, left: 0.075, right: -0.085 } as const;

/** Side `s` (+1 left, −1 right) of the stance. */
export function legOf(s: 1 | -1, pose: Pose): Leg {
  const hip: Vec3 = [0, s * HIP.y, HIP.z];
  const x = s > 0 ? ANKLE.left : ANKLE.right;
  const ankle: Vec3 = [x, s * (HIP.y + pose.splay * 0.9), ANKLE.z];
  // Toes out 9–14°, the trailing foot more; the knee tracks over them.
  const toe = s * (s > 0 ? 0.16 : 0.24);
  const knee = bend(hip, ankle, THIGH, SHIN, [1, s * 0.22, 0]);
  return { hip, knee, ankle, toe };
}

/** Side `s` of the shoulders; the arm reaches `hold`, or hangs easy with the elbow a little bent. */
export function armOf(s: 1 | -1, hold: Hold | undefined): Arm {
  const shoulder: Vec3 = [SHOULDER[0], s * SHOULDER[1], SHOULDER[2]];
  const wrist: Vec3 = hold ? wristOf(hold, s) : [0.05, s * 0.265, 0.885];
  // Elbows hang down, out and a little behind the ribs.
  return { shoulder, wrist, elbow: bend(shoulder, wrist, UPPER, FORE, [-0.55, s * 0.75, -0.9]) };
}
