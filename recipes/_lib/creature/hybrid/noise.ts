// The value noise and the scar slab of _lib/creature/texture-paint.ts, number for number, so a
// mask made here lies exactly where the Blender paint step put its own.

import type { Vec3 } from '@developerz.ai/ts23d';

export const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const hash = (x: number, y: number, z: number, seed: number): number => {
  let n =
    (Math.imul(x, 374761393) +
      Math.imul(y, 668265263) +
      Math.imul(z, 2147483629) +
      Math.imul(seed, 1274126177)) >>>
    0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 2246822519) >>> 0;
  return ((n ^ (n >>> 15)) & 0xffff) / 65535;
};

/** Seeded value noise in 0..1 with features `scale` metres across. */
export function vnoise(p: Vec3, scale: number, seed: number): number {
  const [qx, qy, qz] = [p[0] / scale + 1000, p[1] / scale + 1000, p[2] / scale + 1000];
  const [x, y, z] = [Math.floor(qx), Math.floor(qy), Math.floor(qz)];
  const [fx, fy, fz] = [sstep(0, 1, qx - x), sstep(0, 1, qy - y), sstep(0, 1, qz - z)];
  let out = 0;
  for (let k = 0; k < 8; k++) {
    const [i, j, l] = [k & 1, (k >> 1) & 1, k >> 2];
    out +=
      (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * (l ? fz : 1 - fz) * hash(x + i, y + j, z + l, seed);
  }
  return out;
}

export function fbm(p: Vec3, scale: number, seed: number, octaves = 3): number {
  let [out, amp, total] = [0, 1, 0];
  for (let k = 0; k < octaves; k++) {
    out += amp * vnoise(p, scale / (1 << k), seed + 31 * k);
    total += amp;
    amp *= 0.5;
  }
  return out / total;
}

/** One claw stroke: where a thin plane through `at` cuts the skin within `reach`. */
export interface Stroke {
  readonly at: Vec3;
  readonly normal: Vec3;
  /** Half its width at the middle, metres; it tapers to nothing at `reach`. */
  readonly half: number;
  readonly reach: number;
  /** How far it wanders off the plane, metres. */
  readonly wobble: number;
  readonly seed: number;
}

/** 0..1: how deep inside the stroke a point lies; `wider` swells it (the healed margin). */
export function strokeAt(s: Stroke, p: Vec3, wider = 1): number {
  const d: Vec3 = [p[0] - s.at[0], p[1] - s.at[1], p[2] - s.at[2]];
  const r2 = (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) / (s.reach * s.reach);
  if (r2 >= 1) return 0;
  const [a, b, c] = s.normal;
  const l = Math.sqrt(a * a + b * b + c * c) || 1;
  const bend = s.wobble * (vnoise(p, s.reach * 0.6, s.seed) - 0.5) * 2;
  const off = Math.abs((d[0] * a + d[1] * b + d[2] * c) / l + bend);
  return 1 - sstep(0.6, 1, off / (s.half * wider * (1 - r2)));
}
