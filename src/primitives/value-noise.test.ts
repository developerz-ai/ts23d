import { expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '../core/index.ts';
import { valueNoise } from './value-noise.ts';

/** The definition, one corner at a time: hash x, then y, then z through the shuffled table. */
function plain(seed: number, scale: number, octaves: number): (p: Vec3) => number {
  const rng = createRng(seed);
  const perm: number[] = [];
  const vals: number[] = [];
  for (let i = 0; i < 256; i++) {
    perm.push(i);
    vals.push(rng.next() * 2 - 1);
  }
  for (let i = 255; i > 0; i--) {
    const j = rng.int(0, i);
    [perm[i], perm[j]] = [perm[j] ?? 0, perm[i] ?? 0];
  }
  const hash = (i: number): number => perm[i & 255] ?? 0;
  const corner = (x: number, y: number, z: number): number =>
    vals[hash(hash(hash(x & 255) + (y & 255)) + (z & 255))] ?? 0;
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  return (p) => {
    let [sum, norm] = [0, 0];
    for (let o = 0; o < octaves; o++) {
      const f = (1 / scale) * dmath.pow(2, o);
      const [x, y, z] = [p[0] * f, p[1] * f, p[2] * f];
      const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
      const along = (b: number, c: number): number =>
        lerp(corner(i, j + b, k + c), corner(i + 1, j + b, k + c), fade(x - i));
      const face = (c: number): number => lerp(along(0, c), along(1, c), fade(y - j));
      sum += dmath.pow(0.5, o) * lerp(face(0), face(1), fade(z - k));
      norm += dmath.pow(0.5, o);
    }
    return sum / norm;
  };
}

it('is the plain lattice noise to the bit, across the wrap at 256 and below zero', () => {
  const rng = createRng(11);
  for (const [scale, octaves] of [
    [0.3, 3],
    [1, 1],
    [0.02, 5],
  ] as const) {
    const noise = valueNoise(createRng(5), { scale, octaves });
    const want = plain(5, scale, octaves);
    const other = plain(6, scale, octaves);
    let differs = 0;
    for (let n = 0; n < 4000; n++) {
      const w = n % 2 ? 2 : 300 * scale;
      const p: Vec3 = [rng.range(-w, w), rng.range(-w, w), rng.range(-w, w)];
      if (!Object.is(noise(p), want(p))) throw new Error(`differs at ${p.join(', ')}`);
      if (noise(p) !== other(p)) differs++;
    }
    expect(differs).toBeGreaterThan(3900);
  }
});
