// What the cover reads off the ground. Failure first: on the tile's first and last row the missing
// neighbour across Y was read from another column, so ground falling along X alone counted as a north or
// a south face there, and the treeline jumped along the cut.

import { describe, expect, it } from 'bun:test';
import { terrainGrid } from '@developerz.ai/ts23d';
import { northness } from './cover.ts';

const tile = (height: (x: number, y: number) => number) =>
  terrainGrid({ rect: [-100, -100, 100, 100], cells: 20, height });

describe('northness', () => {
  it('is nothing on ground that falls along X alone, on the border rows too', () => {
    for (const north of northness(tile((x) => 300 - 0.8 * x))) expect(north).toBeCloseTo(0, 9);
  });
  it('is the same on the border rows as inside, on one slope to the north', () => {
    const g = tile((_x, y) => 300 - 0.3 * y);
    const north = northness(g);
    const row = (j: number): number => north[j * g.nx + 10] ?? 0;
    expect(row(10)).toBeCloseTo(0.48, 6);
    // (The ground is blurred by a cell first, which takes a third off the slope at its very edge.)
    expect(row(0)).toBeCloseTo(0.32, 6);
    expect(row(20)).toBeCloseTo(row(0), 6);
  });
});
