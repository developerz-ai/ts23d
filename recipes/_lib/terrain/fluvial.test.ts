// Water-cut ground. Failure first: raw noise is full of pits its water never leaves; carved, every
// point drains to the river or the edge. Slopes stay under what the rock stands at.

import { describe, expect, it } from 'bun:test';
import {
  createRng,
  dmath,
  fbm,
  gradientNoise2,
  type TerrainGrid,
  terrainGrid,
} from '@developerz.ai/ts23d';
import { carve, drainage, drained, talus } from './fluvial.ts';
import { cellSize, gridMap } from './maps.ts';

const noise = fbm(gradientNoise2(createRng(3)), { scale: 220, octaves: 4 });
const raw = terrainGrid({
  rect: [-500, -500, 500, 500],
  cells: 64,
  height: (x, y) => 400 + 180 * noise(x, y),
});
const cut = carve(raw, {
  steps: 30,
  incision: 0.1,
  uplift: gridMap(raw, () => 2),
  stand: () => 0.9,
  fixed: Uint8Array.from(gridMap(raw, (x) => (Math.abs(x) < 20 ? 1 : 0))),
});
/** Points whose water stops at a hollow inside the tile (not at the river or the edge). */
const pits = (g: TerrainGrid): number => {
  const d = drainage(g.z, g.nx, g.ny, cellSize(g));
  const sink = gridMap(g, (x, y, k) =>
    d.receiver[k] === k && Math.abs(x) >= 20 && Math.abs(x) < 499 && Math.abs(y) < 499 ? 1 : 0,
  );
  return sink.reduce((s, v) => s + v, 0);
};

describe('carve', () => {
  it('drains the hollows raw noise leaves', () => {
    expect(pits(raw)).toBeGreaterThan(8);
    expect(pits(cut)).toBe(0);
  });
  it('gathers water: the busiest gully drains far more ground than on raw noise', () => {
    const most = (g: TerrainGrid): number =>
      Math.max(...drained(drainage(g.z, g.nx, g.ny, cellSize(g))));
    expect(most(cut)).toBeGreaterThan(1.5 * most(raw));
  });
  it('lays its slopes back to what the rock stands at', () => {
    // Share of points standing steeper than soft rock may, over the point their water runs to.
    const steep = (g: TerrainGrid): number => {
      const d = drainage(g.z, g.nx, g.ny, cellSize(g));
      let n = 0;
      for (let k = 0; k < g.z.length; k++)
        if (((g.z[k] ?? 0) - (g.z[d.receiver[k] ?? k] ?? 0)) / (d.run[k] ?? 1) > 0.95) n++;
      return n / g.z.length;
    };
    const shape = (stand: number): TerrainGrid =>
      carve(raw, {
        steps: 30,
        incision: 0.1,
        uplift: gridMap(raw, () => 14),
        stand: () => stand,
        fixed: Uint8Array.from(gridMap(raw, (x) => (Math.abs(x) < 20 ? 1 : 0))),
      });
    const free = steep(shape(5));
    expect(free).toBeGreaterThan(0.15);
    expect(steep(shape(0.7))).toBeLessThan(free / 4);
  });
  it('keeps the river and the border where they were', () => {
    gridMap(raw, (x, y, k) => {
      if (Math.abs(x) < 20 || Math.abs(x) === 500 || Math.abs(y) === 500)
        expect(cut.z[k]).toBe(raw.z[k] ?? Number.NaN);
      return 0;
    });
  });
  it('is the same twice', () => {
    const again = carve(raw, {
      steps: 3,
      incision: 0.1,
      uplift: gridMap(raw, () => 2),
      stand: () => 0.9,
      fixed: new Uint8Array(raw.z.length),
    });
    const twin = carve(raw, {
      steps: 3,
      incision: 0.1,
      uplift: gridMap(raw, () => 2),
      stand: () => 0.9,
      fixed: new Uint8Array(raw.z.length),
    });
    expect(again.z).toEqual(twin.z);
  });
});

describe('talus', () => {
  // A 100 m cliff at x = 0 over ground that falls 20° away from it.
  const cliff = terrainGrid({
    rect: [-300, -300, 300, 300],
    cells: 60,
    height: (x) => (x < 0 ? 400 : 300 - 0.36 * x),
  });
  it('lays debris under a cliff and none on top of it', () => {
    const { cover, grid } = talus(cliff, { cliff: 1.1, repose: 0.72, depth: 10 });
    const at = (x: number): number => 30 * grid.nx + Math.round((x + 300) / 10);
    expect(cover[at(30)] ?? 0).toBeGreaterThan(0.2);
    expect(cover[at(-100)] ?? 1).toBe(0);
    expect(grid.z[at(30)] ?? 0).toBeGreaterThan(cliff.z[at(30)] ?? 0);
  });
  it('sheds nothing from gentle ground', () => {
    const hill = terrainGrid({
      rect: [-300, -300, 300, 300],
      cells: 60,
      height: (x, y) => 200 + 60 * dmath.sin(x / 150) + 40 * dmath.cos(y / 170),
    });
    expect(Math.max(...talus(hill, { cliff: 1.1, repose: 0.72, depth: 10 }).cover)).toBe(0);
  });
  it('sheds the same from a cliff when the ground and its grid are turned a quarter', () => {
    // Cells of 5 × 10 m: the load used to count a cell's width across X, whichever way the cliff looked.
    const shed = (nx: number, ny: number, height: (x: number, y: number) => number): number => {
      const g = { rect: [0, 0, 300, 300] as const, nx, ny, z: new Float64Array(nx * ny) };
      const z = gridMap(g, height);
      const { cover } = talus({ ...g, z }, { cliff: 1.1, repose: 0.72, depth: 10 });
      return cover.reduce((sum, c) => sum + c, 0);
    };
    const face = (d: number): number => Math.max(0, Math.min(100, 2 * (150 - d))) - 0.1 * d;
    const east = shed(61, 31, (x) => face(x));
    expect(east).toBeGreaterThan(20);
    expect(shed(31, 61, (_x, y) => face(y))).toBeCloseTo(east, 6);
  });
});
