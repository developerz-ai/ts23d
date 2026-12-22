// A woody shoot as a path, and the way along and across it: what the bush's stems, leaves and berry
// heads are set on.

import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { add, cross, lerp, mul, sub, unit } from './cards.ts';

export const GOLDEN = Math.PI * (3 - Math.sqrt(5));
export const UP: Vec3 = [0, 0, 1];

export interface Shoot {
  readonly path: readonly Vec3[];
  readonly radius: number;
  /** 0 a stem from the root, 1 a side shoot. */
  readonly level: 0 | 1;
  readonly turn: number;
}

/** A path that leaves along `dir` and bends toward the light. */
export function reach(from: Vec3, dir: Vec3, length: number, steps: number, lift: number): Vec3[] {
  const out: Vec3[] = [from];
  let [p, d] = [from, unit(dir)];
  for (let k = 0; k < steps; k++) {
    p = add(p, d, length / steps);
    out.push(p);
    d = unit(add(d, UP, lift / steps));
  }
  return out;
}
/** Point and direction at share `t` of a path. */
export function along(path: readonly Vec3[], t: number): { at: Vec3; dir: Vec3 } {
  const x = Math.min(path.length - 1.0001, Math.max(0, t * (path.length - 1)));
  const [a, b] = [path[Math.floor(x)] ?? UP, path[Math.floor(x) + 1] ?? UP];
  return { at: lerp(a, b, x - Math.floor(x)), dir: unit(sub(b, a)) };
}
/** Unit vector across `dir`, turned by `turn` about it. */
export function across(dir: Vec3, turn: number): Vec3 {
  const e = unit(cross(dir, Math.abs(dir[2]) > 0.95 ? [1, 0, 0] : UP));
  return add(mul(e, dmath.cos(turn)), cross(dir, e), dmath.sin(turn));
}
