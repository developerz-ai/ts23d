// The room a bevel has: a plate with many holes has it, and a hole that grows into its neighbour is
// still found among them.

import { expect, it } from 'bun:test';
import type { Vec2 } from '../core/index.ts';
import { insetRegion, largestBevel } from './svg-inset.ts';
import { CROWDED, plate } from './svg-inset-fixtures.ts';

it('a plate with a thousand holes, a row and a column of ten thousand, a comb: all have room', () => {
  // `any-pair.test.ts` counts what is compared; every pair of these edges took over a minute.
  for (const [what, region] of Object.entries(CROWDED)) {
    const { holes } = insetRegion(region, 0.1) ?? {};
    expect([what, holes?.length]).toEqual([what, region.holes.length]);
  }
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
