// Test fixtures for insetting (not exported): outlines with thousands of edges, most of them far apart.

import { dmath, type Vec2 } from '../core/index.ts';
import type { Region } from './svg-triangulate.ts';

/** A plate of 40 × `rows` round holes of radius `r`, 10 apart and well clear of the plate's edge. */
export const plate = (rows: number, r: number) => ({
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

const N = 10_000;
const square = (x: number, y: number): Vec2[] => [
  [x, y],
  [x, y + 1],
  [x + 1, y + 1],
  [x + 1, y],
];
const plateOf = (w: number, h: number): Vec2[] => [
  [-5, -5],
  [w, -5],
  [w, h],
  [-5, h],
];
const teeth = Array.from({ length: N }, (_, i): Vec2[] => [
  [9, i * 2],
  [9, i * 2 + 1],
  [5, i * 2 + 1],
  [5, i * 2 + 2],
]);

/** Whichever axis they are swept along, one of these has all its edges level with each other on it. */
export const CROWDED: Readonly<Record<string, Region>> = {
  plate: plate(25, 2),
  row: { outer: plateOf(N * 3, 5), holes: Array.from({ length: N }, (_, i) => square(i * 3, 0)) },
  // Wide, too: it is where the holes stand that counts.
  column: {
    outer: plateOf(N * 6, N * 3),
    holes: Array.from({ length: N }, (_, i) => square(0, i * 3)),
  },
  // Its teeth share their x, not their y.
  comb: { outer: [[0, 0], ...teeth.flat(), [0, 2 * N]], holes: [] },
};
