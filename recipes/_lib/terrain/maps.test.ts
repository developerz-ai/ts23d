// Per-point maps. Failure first: a one-point bright line must come out softened when a coarser
// mesh reads it, or it switches from vertex to vertex.

import { describe, expect, it } from 'bun:test';
import { terrainGrid } from '@developerz.ai/ts23d';
import { boxBlur, type Cover, cellSize, coverAt, gridMap } from './maps.ts';

const g = terrainGrid({ rect: [0, 0, 60, 30], cells: 6, height: () => 0 });

describe('coverAt', () => {
  const line = gridMap(g, (x) => (x === 30 ? 1 : 0));
  const cover: Cover = { color: [line, line, line], forest: line };
  it('spreads a one-point line over its neighbours when asked, keeps it whole at radius 0', () => {
    expect(coverAt(g, cover, 0)(30, 15)[0]).toBe(1);
    expect(coverAt(g, cover, 1)(30, 15)[0]).toBeCloseTo(1 / 3, 9);
    expect(coverAt(g, cover, 1)(20, 15)[0]).toBeCloseTo(1 / 3, 9);
  });
});

describe('gridMap', () => {
  it('hands each point its plan position, on cells that need not be square', () => {
    expect(cellSize(g)).toEqual([10, 5]);
    const at = gridMap(g, (x, y) => x * 100 + y);
    expect(at[2 * g.nx + 3]).toBe(3010);
  });
});

describe('boxBlur', () => {
  it('spreads one point over its (2r + 1)² box and keeps the total', () => {
    const m = new Float64Array(49);
    m[24] = 9;
    const b = boxBlur(m, 7, 7, 1);
    expect(b[24]).toBeCloseTo(1, 12);
    expect(b[16]).toBeCloseTo(1, 12);
    expect(b.reduce((s, v) => s + v, 0)).toBeCloseTo(9, 12);
  });
});
