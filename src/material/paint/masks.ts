// Weathering masks applied over a painted canvas: rust streaks (vertical runs from a patchy
// source, darker and rougher, killing metalness) and grime (dirt pooling toward the bottom of the
// region — world-down is low V — plus soft vertical rain streaks). Rust also pushes `mix` toward
// albedo2, which only shows on material strips that carry a colour pair. `flaked` is where a paint
// film has come off, for every painter with a `chips` param.

import { dmath } from '../../core/index.ts';
import { type Canvas, noiseAt, smooth } from './canvas.ts';
import { type Cell, isoNoise, worley } from './relief.ts';

const cell: Cell = { f1: 0, f2: 0, id: 0 };

/**
 * How far a paint film is gone at (xm, ym), 0..1. Flakes are scattered whole, one in some cells of
 * a `size` metre grid: cutting off the peaks of a noise gave specks one texel tall instead, which on
 * a big plate read as dashes. `chips` sets how many there are and, a little, how big: 0 is a whole
 * film, 0.2 bares about 2 % of it, 0.5 a fifth, 1 most of it. `reach` scales them by place: more
 * than 1 where the film fails first, 0 where it never does.
 */
export function flaked(
  c: Canvas,
  xm: number,
  ym: number,
  size: number,
  chips: number,
  seed: number,
  reach = 1,
): number {
  if (chips <= 0 || reach <= 0) return 0;
  // They come in patches, where they are more and larger and run together.
  const patch = Math.max(0, 1 + 2 * isoNoise(c, xm, ym, 0.3, seed + 5));
  const share = Math.min(1, chips * chips * patch);
  worley(c, xm, ym, size, seed, cell);
  if (cell.id >= share) return 0;
  // Radius in cells: larger or smaller by the flake's own number, its rim chewed.
  const r = (0.3 + 0.3 * chips) * (0.6 + (0.6 * cell.id) / share + 0.3 * patch) * reach;
  const rim = cell.f1 + (0.1 + 0.4 * chips) * isoNoise(c, xm, ym, size, seed + 3);
  return smooth(r + 0.04, r - 0.04, rim);
}

export function rustStreaks(c: Canvas, amount: number, seed: number): void {
  if (amount <= 0) return;
  const pu = c.metresU / c.w;
  const pv = c.metresV / c.h;
  for (let y = 0; y < c.h; y++) {
    const ym = (y + 0.5) * pv;
    for (let x = 0; x < c.w; x++) {
      const xm = (x + 0.5) * pu;
      const run = noiseAt(c, xm, ym, 0.025, 0.6, seed, 3);
      const patch = noiseAt(c, xm, ym, 0.3, 0.3, seed + 1, 2);
      const m = amount * smooth(0.15, 0.6, run) * smooth(-0.1, 0.4, patch);
      if (m <= 0) continue;
      const i = y * c.w + x;
      c.tone[i] = (c.tone[i] ?? 1) * (1 - 0.4 * m);
      c.rough[i] = Math.min(1, (c.rough[i] ?? 0.8) + 0.2 * m);
      // Rust is dielectric: a texel is under the streak or not (metalness stays 0 or 1).
      if (m >= 0.5) c.metal[i] = 0;
      c.mix[i] = Math.min(1, (c.mix[i] ?? 0) + m);
    }
  }
}

export function grime(c: Canvas, amount: number, seed: number): void {
  if (amount <= 0) return;
  const pu = c.metresU / c.w;
  const pv = c.metresV / c.h;
  for (let y = 0; y < c.h; y++) {
    const ym = (y + 0.5) * pv;
    const low = dmath.pow(1 - ym / c.metresV, 2);
    for (let x = 0; x < c.w; x++) {
      const xm = (x + 0.5) * pu;
      const streak = smooth(0, 0.7, noiseAt(c, xm, ym, 0.05, 0.5, seed, 3));
      const blot = 0.6 + 0.4 * noiseAt(c, xm, ym, 0.2, 0.2, seed + 1, 3);
      const m = amount * Math.min(1, low * blot + 0.35 * streak);
      const i = y * c.w + x;
      c.tone[i] = (c.tone[i] ?? 1) * (1 - 0.3 * m);
      c.rough[i] = Math.min(1, (c.rough[i] ?? 0.8) + 0.1 * m);
    }
  }
}
