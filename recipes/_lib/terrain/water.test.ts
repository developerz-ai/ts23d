// The river's bed and surface. Failure first: a surface laid over humpy ground it was not cut into
// is buried by it (the chain of dark blobs); with its bed cut, all of it shows.

import { describe, expect, it } from 'bun:test';
import { dmath, heightfield, sampler, terrainGrid } from '@developerz.ai/ts23d';
import { buried, groundHeight } from './river-shows.ts';
import { cutBed, type River, waterSurface } from './water.ts';

const rect = [-500, -500, 500, 500] as const;
const river: River = {
  path: Array.from({ length: 41 }, (_, i): [number, number] => [
    -800 + i * 40,
    60 * dmath.sin(i / 4),
  ]),
  width: () => 28,
  level: (x) => 100 - 0.02 * x,
};
const humps = terrainGrid({
  rect,
  cells: 128,
  height: (x, y) => 101 - 0.02 * x + 4 * dmath.sin(x / 17) * dmath.cos(y / 23),
});
const cut = cutBed(humps, river, { depth: 3, bank: 0.05, reach: 40 }).grid;
const mesh = (g: typeof humps, cells: number) =>
  heightfield({ rect, cells: [cells, cells], height: sampler(g), color: [0.5, 0.5, 0.5] });
const water = waterSurface(river, {
  rect,
  step: 15,
  lift: 0,
  ground: sampler(cut),
  deep: [0, 0, 1],
  shallow: [0, 1, 1],
});

describe('cutBed', () => {
  it('uncut ground buries the river in places; its bed lets all of it show', () => {
    expect(buried(mesh(humps, 128), water)).toBeGreaterThan(0.2);
    expect(buried(mesh(cut, 128), water)).toBe(0);
  });
  it('only lowers the ground, and only near the river', () => {
    let far = 0;
    for (let k = 0; k < cut.z.length; k++) {
      expect(cut.z[k] ?? 0).toBeLessThanOrEqual(humps.z[k] ?? 0);
      const y = rect[1] + (Math.floor(k / cut.nx) * 1000) / 128;
      if (Math.abs(y) < 60 + 14 + 8 + 40) continue;
      expect(cut.z[k]).toBe(humps.z[k] ?? Number.NaN);
      far++;
    }
    expect(far).toBeGreaterThan(1000);
  });
});

describe('waterSurface', () => {
  it('ends flush with the tile and faces up', () => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < water.positions.length; i += 3) {
      lo = Math.min(lo, water.positions[i] ?? 0);
      hi = Math.max(hi, water.positions[i] ?? 0);
    }
    expect([lo, hi]).toEqual([-500, 500]);
    const P = (k: number): number[] => Array.from(water.positions.subarray(k * 3, k * 3 + 2));
    for (let t = 0; t < water.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => P(water.indices[t + k] ?? 0));
      const up =
        ((b?.[0] ?? 0) - (a?.[0] ?? 0)) * ((c?.[1] ?? 0) - (a?.[1] ?? 0)) -
        ((b?.[1] ?? 0) - (a?.[1] ?? 0)) * ((c?.[0] ?? 0) - (a?.[0] ?? 0));
      expect(up).toBeGreaterThanOrEqual(-1e-2);
    }
  });
});

describe('groundHeight', () => {
  it('reads the mesh, not the field, and nothing off its plan', () => {
    const h = groundHeight(
      heightfield({ rect: [0, 0, 100, 100], cells: [1, 1], height: (x) => x, color: [1, 1, 1] }),
    );
    expect(h(25, 40)).toBeCloseTo(25, 6);
    expect(h(140, 40)).toBe(-Infinity);
  });
});
