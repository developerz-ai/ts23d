// The value noise and the scar slab of _lib/creature/texture-paint.ts, number for number, so a
// mask made here lies exactly where the Blender paint step put its own.

import type { Vec3 } from '@developerz.ai/ts23d';
import type { Box } from './surface.ts';

export const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const [PX, PY, PZ, PS] = [374761393, 668265263, 2147483629, 1274126177];
/** The value of a lattice point from the sum of its coordinates × PX, PY and PZ and the seed × PS. */
const hash = (sum: number): number => {
  let n = sum >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 2246822519) >>> 0;
  return ((n ^ (n >>> 15)) & 0xffff) / 65535;
};

/** Seeded value noise in 0..1 with features `scale` metres across. */
export const vnoise = (p: Vec3, scale: number, seed: number): number =>
  noiseField(scale, seed)(p[0], p[1], p[2]);

/** `vnoise` of one scale and seed for a brush that walks over the skin: while it stays in one cell
 *  of the lattice, the values at that cell's corners are kept. */
export function noiseField(
  scale: number,
  seed: number,
): (px: number, py: number, pz: number) => number {
  let [x, y, z] = [Number.NaN, Number.NaN, Number.NaN];
  let [a, b, c, d, e, f, g, h] = [0, 0, 0, 0, 0, 0, 0, 0];
  return (px, py, pz) => {
    const qx = px / scale + 1000;
    const qy = py / scale + 1000;
    const qz = pz / scale + 1000;
    if (Math.floor(qx) !== x || Math.floor(qy) !== y || Math.floor(qz) !== z) {
      x = Math.floor(qx);
      y = Math.floor(qy);
      z = Math.floor(qz);
      const o = Math.imul(x, PX) + Math.imul(y, PY) + Math.imul(z, PZ) + Math.imul(seed, PS);
      a = hash(o);
      b = hash(o + PX);
      c = hash(o + PY);
      d = hash(o + PX + PY);
      e = hash(o + PZ);
      f = hash(o + PX + PZ);
      g = hash(o + PY + PZ);
      h = hash(o + PX + PY + PZ);
    }
    const fx = ease(qx - x);
    const fy = ease(qy - y);
    const fz = ease(qz - z);
    const gx = 1 - fx;
    const gy = 1 - fy;
    const gz = 1 - fz;
    // One term per corner, in the order numpy adds them: another order rounds differently.
    return (
      gx * gy * gz * a +
      fx * gy * gz * b +
      gx * fy * gz * c +
      fx * fy * gz * d +
      gx * gy * fz * e +
      fx * gy * fz * f +
      gx * fy * fz * g +
      fx * fy * fz * h
    );
  };
}

/** `sstep(0, 1, t)` of a share that already lies in 0..1. */
const ease = (t: number): number => t * t * (3 - 2 * t);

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
  const dx = p[0] - s.at[0];
  const dy = p[1] - s.at[1];
  const dz = p[2] - s.at[2];
  const r2 = (dx * dx + dy * dy + dz * dz) / (s.reach * s.reach);
  if (r2 >= 1) return 0;
  const a = s.normal[0];
  const b = s.normal[1];
  const c = s.normal[2];
  const l = Math.sqrt(a * a + b * b + c * c) || 1;
  const plane = (dx * a + dy * b + dz * c) / l;
  // Further off than it can wander: nothing, whatever the noise says.
  if (Math.abs(plane) > (Math.abs(s.wobble) + s.half * wider) * 1.001) return 0;
  const bend = s.wobble * (vnoise(p, s.reach * 0.6, s.seed) - 0.5) * 2;
  const off = Math.abs(plane + bend);
  return 1 - sstep(0.6, 1, off / (s.half * wider * (1 - r2)));
}

/** The box that holds every place the strokes paint, whatever `wider` is. */
export function strokesBox(strokes: readonly Stroke[]): Box {
  const edge = (k: 0 | 1 | 2, side: 1 | -1): number =>
    side * Math.max(...strokes.map((s) => side * s.at[k] + s.reach * 1.001));
  return {
    lo: [edge(0, -1), edge(1, -1), edge(2, -1)],
    hi: [edge(0, 1), edge(1, 1), edge(2, 1)],
  };
}
