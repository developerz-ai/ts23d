// The terrain ground's UVs. Failure first: the ground material mapped at different scales along X
// and Y drew thin streaks along +Y, and rows of triangles that reach over a turn of the material drew
// streaks across the tile.

import { describe, expect, it } from 'bun:test';
import { heightfield, stripRect } from '@developerz.ai/ts23d';
import { drawnHeight, groundUV } from './ground.ts';
import { TERRAIN_GROUND } from './materials.ts';
import { groundHeight } from './river-shows.ts';

describe('groundUV', () => {
  // The tiles' three meshes: 8, 17 and 62 m to a row. The material turns every 88 m, between two rows.
  it.each([240, 120, 32])('has one scale along X and Y on every triangle: %i cells', (n) => {
    const rect = [-1000, -1000, 1000, 1000] as const;
    const m = groundUV(
      heightfield({ rect, cells: [n, n], height: () => 5, color: [1, 1, 1] }),
      [n, n],
      rect,
    );
    const r = stripRect(TERRAIN_GROUND);
    for (let t = 0; t < m.indices.length; t += 3) {
      const v = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      const across = (a: ArrayLike<number>, size: number, c: number): number => {
        const all = v.map((k) => a[k * size + c] ?? 0);
        return Math.max(...all) - Math.min(...all);
      };
      // Strip metres per ground metre along X (U, `r.metres` a repeat) and Y (V, 4 m a row).
      const alongX = (across(m.uvs, 2, 0) / (r.u1 - r.u0)) * r.metres;
      const alongY = (across(m.uvs, 2, 1) / (r.v1 - r.v0)) * 4;
      expect(alongX / alongY).toBeGreaterThan(0.95);
      expect(alongX / alongY).toBeLessThan(1.05);
    }
  });
});

describe('drawnHeight', () => {
  it('reads the mesh as drawn: under the field on a crest a coarse mesh cuts off', () => {
    const crest = (x: number, y: number): number => 100 - Math.abs(x - 3) - 0.5 * Math.abs(y + 7);
    const rect = [-60, -60, 60, 60] as const;
    const coarse = heightfield({ rect, cells: [6, 6], height: crest, color: [1, 1, 1] });
    const drawn = drawnHeight(coarse, [6, 6], rect);
    expect(drawn(3, -7)).toBeLessThan(crest(3, -7) - 2);
    const truth = groundHeight(coarse);
    for (let x = -59; x < 60; x += 7.3)
      for (let y = -59; y < 60; y += 5.9) expect(drawn(x, y)).toBeCloseTo(truth(x, y), 3);
  });
  it('splits each cell along the diagonal the mesh does', () => {
    // Flat but for one corner of each cell, so the two ways to split it differ by metres.
    const rect = [0, 0, 20, 20] as const;
    const twisted = heightfield({
      rect,
      cells: [2, 2],
      height: (x, y) => (Math.round(x / 10 + 2 * (y / 10)) % 2 ? 8 : 0) + (y > 5 && x > 5 ? 3 : 0),
      color: [1, 1, 1],
    });
    const drawn = drawnHeight(twisted, [2, 2], rect);
    const truth = groundHeight(twisted);
    for (const [x, y] of [
      [7, 2],
      [2, 7],
      [17, 3],
      [12, 9],
      [6, 14],
      [18, 13],
    ] as const)
      expect(drawn(x, y)).toBeCloseTo(truth(x, y), 4);
  });
});
