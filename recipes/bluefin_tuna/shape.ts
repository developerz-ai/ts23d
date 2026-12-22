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
  [0.008, 0.012],
  [0.03, 0.036],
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
  [0.008, 0.014],
  [0.03, 0.047],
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
  [0.008, 0.01],
  [0.03, 0.033],
  [0.07, 0.074],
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

/** Rear edge of the gill cover at this section angle: it bulges back at mid-height. */
const coverT = (a: number, base: number): number => {
  const side = Math.abs(dmath.atan2(dmath.sin(a), dmath.cos(a)));
  return base - 0.03 * dmath.pow(side - 1.5, 2);
};

interface Marks {
  readonly mouth: number;
  readonly cover: number;
}

export function marks(t: number, a: number, h: number): Marks {
  const side = Math.abs(dmath.atan2(dmath.sin(a), dmath.cos(a)));
  const lateral = smooth(0.35, 0.7, side);
  const mouth =
    t < 0.125 ? gauss(h - mouthLine(t), 0.05) * (1 - smooth(0.112, 0.125, t)) * lateral : 0;
  const cover =
    Math.max(
      gauss((t - coverT(a, T_HEAD)) * FL, 0.009),
      0.55 * gauss((t - coverT(a, T_HEAD - 0.045)) * FL, 0.007),
    ) *
    smooth(0.45, 0.8, side) *
    (1 - smooth(2.55, 2.85, side));
  return { mouth, cover };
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
    const push = -0.009 * m.mouth - 0.009 * m.cover - 0.006 * dent;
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
