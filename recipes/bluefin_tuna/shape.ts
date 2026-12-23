// Atlantic bluefin proportions and the trunk's surface as points. t is the fraction of fork length from the snout.
// Fin and depth numbers are percentages of fork length: README.md.

import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { gauss, profile, smooth, spow } from '../_lib/body-plan-kit.ts';

export type Lod = 0 | 1 | 2;

export const FL = 2;
export const Z0 = 0.62;
export const X0 = FL / 2;
export const xOf = (t: number): number => X0 - t * FL;
export const tOf = (x: number): number => (X0 - x) / FL;
export const T_TAIL = 0.955;
export const T_HEAD = 0.245;

const halfWidth = profile([
  [0, 0],
  [0.008, 0.017],
  [0.03, 0.043],
  [0.07, 0.074],
  [0.13, 0.122],
  [0.2, 0.166],
  [0.3, 0.205],
  [0.4, 0.218],
  [0.5, 0.206],
  [0.62, 0.162],
  [0.74, 0.106],
  [0.84, 0.058],
  [0.91, 0.03],
  [0.955, 0.016],
  [0.985, 0.006],
]);
const halfTop = profile([
  [0, 0],
  [0.008, 0.019],
  [0.03, 0.05],
  [0.07, 0.091],
  [0.13, 0.142],
  [0.2, 0.19],
  [0.3, 0.243],
  [0.4, 0.26],
  [0.5, 0.246],
  [0.62, 0.197],
  [0.74, 0.133],
  [0.84, 0.074],
  [0.91, 0.036],
  [0.955, 0.019],
  [0.985, 0.006],
]);
const halfBelow = profile([
  [0, 0],
  [0.008, 0.019],
  [0.03, 0.045],
  [0.07, 0.084],
  [0.13, 0.13],
  [0.2, 0.186],
  [0.3, 0.243],
  [0.4, 0.26],
  [0.5, 0.244],
  [0.62, 0.192],
  [0.74, 0.127],
  [0.84, 0.069],
  [0.91, 0.033],
  [0.955, 0.017],
  [0.985, 0.006],
]);

const EXP = 2 / 2.1;

export function plainPoint(t: number, a: number): Vec3 {
  const [s, c] = [dmath.sin(a), dmath.cos(a)];
  return [
    xOf(t),
    halfWidth(t) * spow(s, EXP),
    Z0 + (c >= 0 ? halfTop(t) : halfBelow(t)) * spow(c, EXP),
  ];
}
export const topZ = (t: number): number => Z0 + halfTop(t);
export const belowZ = (t: number): number => Z0 - halfBelow(t);
export const widthAt = (t: number): number => halfWidth(t);

/** Height share of the mouth line along the head, -1 belly .. 1 back. */
const mouthLine = profile([
  [0.004, -0.1],
  [0.05, -0.34],
  [0.1, -0.47],
  [0.125, -0.5],
]);

/** Where the mouth's line runs round the head at `t`, in the section's angle from the back. */
export function mouthAngle(t: number): number {
  const down = dmath.pow((-mouthLine(t) * halfTop(t)) / Math.max(1e-4, halfBelow(t)), 1 / EXP);
  const c = -Math.min(0.95, down);
  return dmath.atan2(Math.sqrt(1 - c * c), c);
}

/** The angle of the trunk's column `a`: on the head the columns crowd to the mouth, four times as close there,
 * so that its lips are drawn and not one coarse smudge. The same number of them, in the same order. */
export function columnAt(t: number, a: number): number {
  const pull = 0.75 * (1 - smooth(0.13, 0.2, t));
  if (pull <= 0) return a;
  const left = a > Math.PI;
  const side = left ? 2 * Math.PI - a : a;
  const off = side - mouthAngle(t);
  // The middle of the back and of the belly stay where they are.
  const free = smooth(0, 0.4, side) * smooth(0, 0.4, Math.PI - side);
  const turned = side - pull * off * dmath.exp(-dmath.pow(off / 0.35, 2)) * free;
  return left ? 2 * Math.PI - turned : turned;
}

/** Rear edge of a plate of the gill cover at this section angle: round, farthest back at mid-height. */
const coverT = (a: number, base: number, round = 0.075): number => {
  const side = Math.abs(dmath.atan2(dmath.sin(a), dmath.cos(a)));
  return base - round * dmath.pow(side - 1.55, 2);
};

/** The trunk's rings lean the way the gill cover's edge does, so that both its plates end along one: straight
 * round the body, the edge was a hoop far off and a row of beads up close. */
export const leant = (t: number, a: number): number =>
  t -
  Math.min(0.055, T_HEAD - coverT(a, T_HEAD)) *
    smooth(0.08, T_HEAD, t) *
    (1 - smooth(T_HEAD, 0.31, t));

interface Marks {
  /** The gape between the jaws. */
  readonly mouth: number;
  /** The lips along it, above and below. */
  readonly lip: number;
  /** The slit behind the plates of the gill cover, and how far those plates stand up, 0 to 1. */
  readonly cover: number;
  readonly plate: number;
  /** The jaw's plate over the corner of the mouth, and the two nostrils before the eye. */
  readonly jaw: number;
  readonly nostril: number;
}

/** A plate whose rear edge is `d` metres before a point: it rises to that edge, and ends there. */
const plated = (d: number, rise: number): number =>
  smooth(-rise, -0.012, d) * (1 - smooth(-0.004, 0.006, d));

export function marks(t: number, a: number, h: number): Marks {
  const side = Math.abs(dmath.atan2(dmath.sin(a), dmath.cos(a)));
  const lateral = smooth(0.35, 0.7, side);
  // In metres down the side of the head, so that the line runs on out to the snout.
  const off = (h - mouthLine(t)) * Math.max(0.01, halfTop(t));
  const jaw = t < 0.125 ? (1 - smooth(0.112, 0.125, t)) * lateral : 0;
  const mouth = jaw * gauss(off, 0.0042 * smooth(-0.02, 0.04, t));
  const lip =
    jaw * smooth(0.005, 0.03, t) * (gauss(off - 0.011, 0.005) + 0.7 * gauss(off + 0.01, 0.005));
  // Two plates, one over the other: the cover, and the cheek's before it. Each ends in a free edge.
  // Both run out over the nape and before the throat, where the trunk's rings no longer lean as far as they do
  // (`leant`): drawn on to there, they stood in puckers above and notched the line of the throat.
  const flank = smooth(0.62, 1.1, side) * (1 - smooth(1.98, 2.45, side));
  const [back, cheek] = [(t - coverT(a, T_HEAD)) * FL, (t - coverT(a, T_HEAD - 0.062, 0.051)) * FL];
  const cover = flank * Math.max(gauss(back - 0.009, 0.0065), 0.5 * gauss(cheek - 0.008, 0.005));
  const plate = flank * (plated(back, 0.1) + 0.55 * plated(cheek, 0.07));
  // The upper jaw's bone lies along the lip and ends in a rounded paddle under the eye.
  const paddle = Math.max(0, 1 - dmath.pow((t - 0.103) / 0.027, 2));
  const along = off - 0.004 - 0.012 * paddle;
  const jawbone =
    lateral *
    smooth(0.03, 0.06, t) *
    (1 - smooth(0.124, 0.13, t)) *
    (1 - smooth(0.006 + 0.012 * paddle, 0.012 + 0.012 * paddle, Math.abs(along)));
  const nostril = Math.max(
    ...[0.052, 0.061].map((at) =>
      gauss(dmath.hypot((t - at) * FL, (side - 0.95) * Math.max(0.02, halfTop(t))), 0.0032),
    ),
  );
  return { mouth, lip, cover, plate, jaw: jawbone * (1 - mouth), nostril };
}

export const share = (p: Vec3, t: number): number => (p[2] - Z0) / Math.max(0.01, halfTop(t));

export function trunkPoint(t: number, a: number, lod: Lod): Vec3 {
  const p = plainPoint(t, a);
  let [y, z] = [p[1], p[2] - Z0];
  const r = dmath.hypot(y, z) || 1;
  if (lod < 2) {
    const m = marks(t, a, share(p, t));
    const e = eyeCentre(y >= 0 ? 1 : -1);
    const dent = gauss(dmath.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]), 0.05);
    const push =
      -0.012 * m.mouth * smooth(0.004, 0.05, t) +
      0.003 * m.lip +
      0.005 * m.jaw +
      0.009 * m.plate -
      0.007 * m.cover -
      0.004 * m.nostril -
      0.006 * dent;
    y += (y / r) * push;
    z += (z / r) * push;
  }
  // The median caudal keel, with two small keels behind it on the fin base.
  const keel = keelAt(t);
  y += Math.sign(y) * keel * gauss(z, 0.009 + 0.012 * smooth(0.96, 0.9, t));
  return [p[0], y, Z0 + z];
}

/** Lateral reach of the median caudal keel and the two small keels behind it, metres. */
export const keelAt = (t: number): number =>
  0.046 * smooth(0.865, 0.91, t) * (1 - smooth(0.945, 0.975, t)) +
  0.016 * gauss((t - 0.962) * FL, 0.022);

/** Where the eye is: share of the length, angle round the head. */
export const T_EYE = 0.091;
export const EYE_ANGLE = 1.22;
export const eyeCentre = (side: 1 | -1): Vec3 => {
  const p = plainPoint(T_EYE, EYE_ANGLE);
  return [p[0], p[1] * side, p[2]];
};
