// River meanders. Failure first: the least-cost floor path is a straight run (it read as a road);
// meandered, it must leave the line by tens of metres where the floor allows, stay on it where
// it does not, and still leave the tile where the valley does.

import { describe, expect, it } from 'bun:test';
import { dmath, terrainGrid } from '@developerz.ai/ts23d';
import { alongRiver, meander, valleyPath } from './river.ts';

const straight: [number, number][] = [
  [0, 0],
  [2000, 0],
];

describe('meander', () => {
  it('swings a straight run into bends up to ~1.35 × the amplitude off its line', () => {
    const out = meander(straight, { amplitude: () => 50, wavelength: 400, step: 20 });
    const off = out.map((p) => Math.abs(p[1]));
    expect(Math.max(...off)).toBeGreaterThan(40);
    expect(Math.max(...off)).toBeLessThanOrEqual(50 * 1.35 + 1e-9);
  });
  it('stays on the line where the amplitude is 0 (a gorge)', () => {
    const out = meander(straight, {
      amplitude: (x) => (x < 1000 ? 0 : 50),
      wavelength: 400,
      step: 20,
    });
    for (const p of out) if (p[0] < 1000) expect(Math.abs(p[1])).toBeLessThan(1e-9);
  });
  it('keeps both ends where the path leaves the tile', () => {
    const out = meander(straight, { amplitude: () => 50, wavelength: 400, step: 20 });
    expect(out[0]).toEqual([0, 0]);
    const last = out[out.length - 1] ?? [0, 0];
    expect(last[0]).toBeCloseTo(2000, 9);
    expect(last[1]).toBeCloseTo(0, 9);
  });
});

describe('alongRiver', () => {
  it('reads the level at the nearest point of the course, straight between points', () => {
    const level = alongRiver(
      [
        [0, 0],
        [100, 0],
        [100, 100],
      ],
      [10, 5, 1],
    );
    expect(level(50, 30)).toBeCloseTo(7.5, 9);
    expect(level(130, 50)).toBeCloseTo(3, 9);
    expect(level(-50, 0)).toBe(10);
  });
});

describe('valleyPath', () => {
  it('keeps to the valley floor instead of crossing the ridge between its ends', () => {
    // A valley along y = 200 sin(x/300) with 1:2 sides, falling toward +X.
    const floor = (x: number): number => 200 * dmath.sin(x / 300);
    const g = terrainGrid({
      rect: [-1000, -1000, 1000, 1000],
      cells: 64,
      height: (x, y) => 100 - 0.02 * x + 0.5 * Math.abs(y - floor(x)),
    });
    const path = valleyPath(g, 1200);
    expect(path[0]?.[0]).toBe(-1000);
    expect(path[path.length - 1]?.[0]).toBe(1000);
    for (const [x, y] of path) expect(Math.abs(y - floor(x))).toBeLessThan(60);
  });
});
