// What the cover reads off the ground. Failure first: on the tile's first and last row the missing
// neighbour across Y was read from another column, so ground falling along X alone counted as a north or
// a south face there, and the treeline jumped along the cut.

import { describe, expect, it } from 'bun:test';
import { createRng, terrainGrid } from '@developerz.ai/ts23d';
import { groundCover, northness } from './cover.ts';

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

describe('the ground under a gully (D1433)', () => {
  /** Woods on a slope of 0.4 before a wall of 1.3 that ends at y = 400, one gully down it at x = 400. */
  const g = terrainGrid({
    rect: [0, 0, 800, 800],
    cells: 100,
    height: (x, y) => {
      const up = 800 - y;
      const cut = Math.max(0, 1 - Math.abs(x - 400) / 200);
      return up > 400 ? 160 + (up - 400) * 1.3 - 60 * cut * Math.min(1, (up - 400) / 60) : up * 0.4;
    },
  });
  const each = (v: number): Float64Array => new Float64Array(g.z.length).fill(v);
  const cover = groundCover(createRng(5), {
    grid: g,
    geology: {
      base: -100,
      units: [{ thickness: 2000, color: [0.3, 0.28, 0.25], stand: 1.3 }],
      foot: () => -100,
      soil: () => 1,
      soilColor: [0.1, 0.08, 0.05],
      bedrock: () => Number.POSITIVE_INFINITY,
      fillColor: [0.3, 0.3, 0.3],
    },
    datum: 0,
    treeline: 3000,
    snow: each(0),
    river: each(5000),
    halfWidth: () => 5,
    pasture: 0,
  });
  /** Mean of a map over the strip 20 to 70 m before the wall's foot, 24 m either side of `x`. */
  const mean = (map: Float64Array, x: number): number => {
    const at: number[] = [];
    for (let k = 0; k < map.length; k++) {
      const [px, py] = [(k % g.nx) * 8, Math.floor(k / g.nx) * 8];
      if (Math.abs(px - x) <= 24 && py >= 420 && py <= 470) at.push(map[k] ?? 0);
    }
    return at.reduce((a, b) => a + b, 0) / at.length;
  };

  it('is pale stone without a tree, between woods that reach the wall', () => {
    const woods = Math.max(mean(cover.forest, 150), mean(cover.forest, 650));
    expect(woods).toBeGreaterThan(0.5);
    expect(mean(cover.forest, 400)).toBeLessThan(0.6 * woods);
    expect(mean(cover.color[0], 400)).toBeGreaterThan(1.5 * mean(cover.color[0], 650));
  });
});
