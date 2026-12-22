// Seeded 3D value noise for SDF displacement (rock pitting, skin wrinkles): a shuffled lattice
// from the recipe's Rng, quintic-faded trilinear interpolation, fractal octaves. Deterministic.

import type { Rng } from '../core/index.ts';
import type { Field } from './sdf-ops.ts';

/**
 * Seeded fractal value noise in [−1, 1]: `scale` = metres per feature, `octaves` halve the scale
 * and amplitude each time. Same Rng state → same field, bit for bit.
 */
export function valueNoise(
  rng: Rng,
  o: { readonly scale?: number; readonly octaves?: number } = {},
): Field {
  const perm = new Uint8Array(512);
  const vals = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    perm[i] = i;
    vals[i] = rng.next() * 2 - 1;
  }
  for (let i = 255; i > 0; i--) {
    const j = rng.int(0, i);
    const t = perm[i] ?? 0;
    perm[i] = perm[j] ?? 0;
    perm[j] = t;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i] ?? 0;
  // The lattice value behind each last hash, read in one step.
  const last = new Float64Array(512);
  for (let i = 0; i < 512; i++) last[i] = vals[perm[i] ?? 0] ?? 0;
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  const one = (x: number, y: number, z: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const u = fade(x - xi);
    const v = fade(y - yi);
    const w = fade(z - zi);
    // Hash the cell's four vertical edges, then read both ends of each.
    const y0 = yi & 255;
    const y1 = (yi + 1) & 255;
    const z0 = zi & 255;
    const z1 = (zi + 1) & 255;
    const a = perm[xi & 255] ?? 0;
    const b = perm[(xi + 1) & 255] ?? 0;
    const a0 = perm[a + y0] ?? 0;
    const a1 = perm[a + y1] ?? 0;
    const b0 = perm[b + y0] ?? 0;
    const b1 = perm[b + y1] ?? 0;
    const low = lerp(
      lerp(last[a0 + z0] ?? 0, last[b0 + z0] ?? 0, u),
      lerp(last[a1 + z0] ?? 0, last[b1 + z0] ?? 0, u),
      v,
    );
    const high = lerp(
      lerp(last[a0 + z1] ?? 0, last[b0 + z1] ?? 0, u),
      lerp(last[a1 + z1] ?? 0, last[b1 + z1] ?? 0, u),
      v,
    );
    return lerp(low, high, w);
  };
  const s = 1 / (o.scale ?? 1);
  const octaves = o.octaves ?? 3;
  return (p) => {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let f = s;
    for (let i = 0; i < octaves; i++) {
      sum += amp * one(p[0] * f, p[1] * f, p[2] * f);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  };
}
