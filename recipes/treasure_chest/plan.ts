// The chest's measurements in one place, metres, from the dossier (README.md): +X front, Y along the
// front (the viewer's right is +Y), ground at z = 0 under the straps that run beneath the bottom.

import { dmath, hex, type Rng, type Vec3 } from '@developerz.ai/ts23d';
import { hash } from '../_lib/surface/noise.ts';

export const LID = { back: -0.236, front: 0.236, width: 0.93, edge: 0.028, top: 0.5 } as const;
export const BODY = {
  back: -0.2275,
  front: 0.2175,
  width: 0.895,
  bottom: 0.0045,
  top: 0.402,
  wall: 0.028,
  floor: 0.022,
} as const;
/** The hinge line: the lid turns about it, opening is a turn about −Y. */
export const HINGE: Vec3 = [-0.2295, 0, 0.4025];
/** Knuckle line of the hasps, on the front edge of the lid. */
export const HASP = { x: 0.2432, z: 0.424 } as const;

/** Straps by Y. Over the lid and down the back they are one line; the middle one moves aside for the lock. */
export const BACK_STRAPS = [-0.328, -0.224, -0.098, -0.011, 0.116, 0.2, 0.33] as const;
export const FRONT_STRAPS = [-0.328, -0.224, -0.098, 0.016, 0.116, 0.2, 0.33] as const;
export const STRAP = { width: 0.032, flare: 0.05, thickness: 0.0032 } as const;
/** Corner bands: five per corner, tucked under the outer straps. */
export const BANDS = [0.084, 0.156, 0.228, 0.3, 0.372] as const;
/** Straps on the end walls, by X; the inner two carry the rings. */
export const END_STRAPS = [-0.14, -0.05, 0.04, 0.13] as const;
export const RING = { x: [-0.05, 0.04], z: 0.292, radius: 0.033, wire: 0.0043 } as const;
/** The lock plate on the front, and the slot its hasp's loop goes through. */
export const PLATE = { y: 0.009, z: 0.3205, width: 0.146, height: 0.125 } as const;

/** Cut into the front plank behind the plate's openings: the lock, and room for its hasp's loop. */
export const MORTISE = { y: [-0.03, 0.032], z: [0.2865, 0.3485], depth: 0.008 } as const;

/** Hasps: Y, where the staple stands on the body, and how far the hasp hangs below it. */
export const HASPS = [
  { name: 'hasp_l', y: -0.276, staple: 0.297, tail: 0.028 },
  { name: 'hasp_c', y: 0.048, staple: 0.222, tail: 0.034 },
  { name: 'hasp_r', y: 0.272, staple: 0.297, tail: 0.028 },
] as const;
export const LOCK_HASP = { name: 'hasp_lock', y: -0.012, end: 0.285 } as const;

/** Black iron; the strip carries its colour, so this only sets how light it reads. */
export const IRON_TINT = hex('#cfc8c1');
export const RUBBED_TINT = hex('#dcd6cf');

/** Soft 3D value noise in −1..1 with features `size` metres across. */
export function cloud(p: Vec3, size: number, seed: number): number {
  const [x, y, z] = [p[0] / size, p[1] / size, p[2] / size];
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (v: number): number => v * v * (3 - 2 * v);
  const [u, v, w] = [s(x - i), s(y - j), s(z - k)];
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const [a, b, d] = [c & 1, (c >> 1) & 1, (c >> 2) & 1];
    const weight = (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
    sum += weight * hash(i + a, (j + b) * 131 + (k + d) * 7919, seed);
  }
  return 2 * sum - 1;
}

/** Height of the lid's outside at `x`: a circular arc from edge to edge. */
export function dome(x: number): number {
  const half = (LID.front - LID.back) / 2;
  const base = BODY.top + 0.0005 + LID.edge;
  const rise = LID.top - 0.0036 - base;
  const r = (half * half + rise * rise) / (2 * rise);
  const c = x - (LID.front + LID.back) / 2;
  return base + rise - r + Math.sqrt(Math.max(0, r * r - c * c));
}

/** Unit normal of the dome at `x`, pointing up and out. */
export function domeNormal(x: number): Vec3 {
  const e = 0.001;
  const dz = (dome(x + e) - dome(x - e)) / (2 * e);
  const l = dmath.hypot(dz, 1);
  return [-dz / l, 0, 1 / l];
}

/** A rng per piece, so adding a nail to one strap never moves another. */
export const seedOf = (rng: Rng, name: string): number => rng.fork(name).int(1, 1_000_000);
