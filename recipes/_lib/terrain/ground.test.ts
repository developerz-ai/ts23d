// The terrain ground's UVs. Failure first: the ground material mapped at different scales along X
// and Y drew thin streaks along +Y.

import { describe, expect, it } from 'bun:test';
import { heightfield, type Mesh, stripRect } from '@developerz.ai/ts23d';
import { drawnHeight, groundUV } from './ground.ts';
import { TERRAIN_GROUND } from './materials.ts';
import { groundHeight } from './river-shows.ts';

describe('groundUV', () => {
  it('maps the ground at the same material scale along X and Y (no streaks along +Y)', () => {
    // A flat 40 m square of ground inside one row, normal +Z.
    const flat: Mesh = {
      positions: new Float32Array([0, 0, 5, 40, 0, 5, 40, 40, 5, 0, 40, 5]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array(8),
      colors: new Float32Array(12),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    };
    const m = groundUV(flat);
    const r = stripRect(TERRAIN_GROUND);
    // Strip metres per ground metre along X (U, `r.metres` a repeat) and Y (V, 4 m a row).
    const alongX = (((m.uvs[2] ?? 0) - (m.uvs[0] ?? 0)) / (r.u1 - r.u0)) * r.metres;
    const alongY = Math.abs(((m.uvs[7] ?? 0) - (m.uvs[1] ?? 0)) / (r.v1 - r.v0)) * 4;
    expect(alongX / alongY).toBeGreaterThan(0.8);
    expect(alongX / alongY).toBeLessThan(1.25);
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
});
