// The room a bevel has: a plate with many holes is answered at once, and a hole that grows into its
// neighbour is still found among them.

import { expect, it } from 'bun:test';
import { dmath, type Vec2 } from '../core/index.ts';
import { insetRegion, largestBevel } from './svg-inset.ts';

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
  const t0 = process.cpuUsage();
  expect(insetRegion(plate(25, 2), 0.1)?.holes).toHaveLength(1000);
  expect(process.cpuUsage(t0).user).toBeLessThan(5_000_000); // 0.06 s on a free core
});

it('a row and a column of ten thousand holes: each is compared with the few level with it', () => {
  const n = 10_000;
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
  const row = {
    outer: plateOf(n * 3, 5),
    holes: Array.from({ length: n }, (_, i) => square(i * 3, 0)),
  };
  const column = {
    outer: plateOf(n * 6, n * 3), // wide, too: it is where the holes stand that counts
    holes: Array.from({ length: n }, (_, i) => square(0, i * 3)),
  };
  for (const region of [row, column]) {
    const t0 = process.cpuUsage();
    expect(insetRegion(region, 0.1)?.holes).toHaveLength(n);
    expect(process.cpuUsage(t0).user).toBeLessThan(5_000_000); // 0.05 s on a free core; all pairs: 10 s
  }
});

it('a comb with ten thousand teeth: they share their x, not their y', () => {
  const outer: Vec2[] = [[0, 0]];
  for (let i = 0; i < 10_000; i++)
    outer.push([9, i * 2], [9, i * 2 + 1], [5, i * 2 + 1], [5, i * 2 + 2]);
  outer.push([0, 20_000]);
  const t0 = process.cpuUsage();
  expect(insetRegion({ outer, holes: [] }, 0.1)).not.toBeNull();
  expect(process.cpuUsage(t0).user).toBeLessThan(5_000_000);
});

it('an outline that retreats past its hole is refused, though nothing crosses', () => {
  const region = {
    outer: [
      [0, 0],
      [20, -10],
      [20, 10],
    ] as Vec2[],
    holes: [
      [
        [0.4, -0.1],
        [0.4, 0.1],
        [0.6, 0.1],
        [0.6, -0.1],
      ] as Vec2[],
    ],
  };
  expect(insetRegion(region, 0.01)).not.toBeNull();
  expect(insetRegion(region, 2)).toBeNull();
});

it('a hole that grows round a pointed neighbour is refused, though nothing crosses', () => {
  const square = (r: number): Vec2[] => [
    [-r, -r],
    [r, -r],
    [r, r],
    [-r, r],
  ];
  const diamond: Vec2[] = [
    [2, 0],
    [3, 0.1],
    [4, 0],
    [3, -0.1],
  ];
  const region = { outer: square(11.25), holes: [square(1).reverse(), diamond] };
  expect(insetRegion(region, 0.1)).not.toBeNull();
  expect(insetRegion(region, 5)).toBeNull();
});

it('a bevel far beyond the drawing still gets the largest that fits named', () => {
  const [region] = [plate(2, 4.5)];
  const fits = largestBevel([region], 1e14);
  expect(fits).toBeGreaterThan(0.45);
  expect(insetRegion(region, fits)).not.toBeNull();
});

it('holes that grow into each other are refused', () => {
  expect(insetRegion(plate(2, 4.5), 0.4)).not.toBeNull();
  expect(insetRegion(plate(2, 4.5), 0.6)).toBeNull();
});
