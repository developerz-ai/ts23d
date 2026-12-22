// Centre lines derived from the skeleton: the smoothed neck and tail paths and their radius
// profiles. Leaf module (skeleton only), so body parts, spines and scales share them without
// import cycles.

import type { Vec3 } from '@developerz.ai/ts23d';
import { spline } from '../_lib/creature/curve.ts';
import { SK } from './skeleton.ts';

/** Linear interpolation through a radius list at fraction t. */
function profile(r: readonly number[], t: number): number {
  const x = Math.min(1, Math.max(0, t)) * (r.length - 1);
  const k = Math.floor(x);
  const a = r[Math.min(k, r.length - 1)] ?? 0.1;
  const b = r[Math.min(k + 1, r.length - 1)] ?? a;
  return a + (b - a) * (x - k);
}

/** The neck centre line, smoothed. */
export const neckPath = (): Vec3[] => spline(SK.neck, 6);
export const neckRadius = (t: number): number => profile(SK.neckR, t);

/** Tail centre line (world), from inside the body's stump to the tip. */
export const tailPath = (): Vec3[] => spline(SK.tail.slice(1), 6);
export const tailRadius = (t: number): number => profile(SK.tailR.slice(1), t);

/** The trunk's line in flow order: down the neck from the head, through the chest and the hips to the
 *  tail's root, with the girth at each node. */
export function trunkLine(): { path: Vec3[]; radius: number[] } {
  const neck = neckPath();
  const back = spline(
    [
      [1.05, 0, 1.85],
      [0.5, 0, 1.62],
      [-0.2, 0, 1.57],
      [-0.8, 0, 1.64],
      SK.hips.at,
      [-1.7, 0, 1.6],
      [-2.3, 0, 1.3],
    ],
    5,
  );
  const girth = [0.55, 0.6, 0.53, 0.42, 0.5, 0.5, 0.45];
  const n = neck.length - 1;
  return {
    path: [...neck.reverse(), ...back.slice(1)],
    radius: [
      ...neck.map((_, i) => neckRadius(1 - i / n)),
      ...back.map((_, i) => profile(girth, i / (back.length - 1))).slice(1),
    ],
  };
}
