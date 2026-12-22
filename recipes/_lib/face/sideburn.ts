// The hair in front of the ears. A hairline drawn in one sweep from the forehead to behind the ear
// leaves the side of the head bare, and any haircut over it reads as shaved below a cap. Here the
// hair comes down between the temple and the ear to the tragion, as a strip two fingers wide that
// narrows on its way. The sculpted cap keeps its own line above: the strip is painted scalp under
// short locks lying down the cheek, so it has no edge to it.

import { dmath, type Field, type Vec3 } from '@developerz.ai/ts23d';

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export interface EarFront {
  /** The left tragion (the notch in front of the ear), metres. */
  readonly tragion: Vec3;
  /** Head scale. */
  readonly s: number;
  /** > 0 closer to an ear than hair may grow. */
  readonly ear: Field;
  /** How far below the tragion it runs, metres: down into a beard (default 0). */
  readonly down?: number;
}

/** The strip (≤ 0 inside), both sides; its top runs on up into the temple's hair. */
export function sideburn({ tragion: t, s, ear, down = 0 }: EarFront): Field {
  return (p) => {
    const up = clamp01((p[2] - t[2]) / (0.045 * s));
    // (Its edges wander a millimetre or two: ruled, it is a sticker.)
    const wander = (dmath.sin((p[2] * 420) / s) + dmath.sin((p[2] * 910) / s + 1)) * 0.0008 * s;
    const front = p[0] - t[0] - (0.017 + 0.017 * up * up) * s - wander;
    const back = t[0] - 0.012 * s - p[0];
    const foot =
      t[2] - down + (0.001 + 0.25 * Math.max(0, p[0] - t[0] - 0.006 * s)) * s - p[2] - wander;
    const side = 0.72 * Math.abs(t[1]) - Math.abs(p[1]);
    return Math.max(front, back, foot, side, ear(p));
  };
}

/** Where hair grows: the cap's line and the strip, their corner at the temple rounded. */
export function withSideburn(cap: Field, strip: Field, s: number): Field {
  const k = 0.012 * s;
  return (p) => {
    const [a, b] = [cap(p), strip(p)];
    const h = Math.max(0, k - Math.abs(a - b)) / k;
    return Math.min(a, b) - (h * h * k) / 4;
  };
}

/** 1 on the strip below the cap's edge, easing to 0 a finger inside the cap: how far a lock there is
 *  combed down the cheek instead of with the rest. */
export const downShare = (cap: number, strip: number, s: number): number =>
  strip > 0.004 * s ? 0 : clamp01(1 + cap / (0.012 * s));

/** `comb` with the strip's locks laid down the cheek, a little back. */
export function combedDown(
  comb: (p: Vec3, n: Vec3) => Vec3,
  cap: Field,
  strip: Field,
  s: number,
): (p: Vec3, n: Vec3) => Vec3 {
  return (p, n) => {
    const w = downShare(cap(p), strip(p), s);
    const c = comb(p, n);
    if (w === 0) return c;
    const l = dmath.hypot(c[0], c[1], c[2]) || 1;
    return [(c[0] / l) * (1 - w) - 0.22 * w, (c[1] / l) * (1 - w), (c[2] / l) * (1 - w) - 0.97 * w];
  };
}
