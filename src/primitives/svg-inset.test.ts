// The room a bevel has: a plate with many holes is answered at once, and a hole that grows into its
// neighbour is still found among them.

import { expect, it } from 'bun:test';
import { dmath, type Vec2 } from '../core/index.ts';
import { insetRegion } from './svg-inset.ts';

/** A plate of 40 × `rows` round holes of radius `r`, 10 apart and well clear of the plate's edge. */
const plate = (rows: number, r: number) => ({
  outer: [
    [-9, -9],
    [409, -9],
    [409, rows * 10 + 9],
    [-9, rows * 10 + 9],
  ] as Vec2[],
  holes: Array.from({ length: 40 * rows }, (_, i) =>
    Array.from({ length: 32 }, (_, k): Vec2 => {
      const a = (-k / 32) * 2 * Math.PI;
      const [x, y] = [5 + (i % 40) * 10, 5 + Math.floor(i / 40) * 10];
      return [x + r * dmath.cos(a), y + r * dmath.sin(a)];
    }),
  ),
});

it('a thousand holes: every pair of 32,000 edges compared took over a minute', () => {
  const t0 = performance.now();
  expect(insetRegion(plate(25, 2), 0.1)?.holes).toHaveLength(1000);
  expect(performance.now() - t0).toBeLessThan(5000); // 0.06 s on a free core
});

it('holes that grow into each other are refused', () => {
  expect(insetRegion(plate(2, 4.5), 0.4)).not.toBeNull();
  expect(insetRegion(plate(2, 4.5), 0.6)).toBeNull();
});
