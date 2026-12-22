// Asking first may only save work: a grid told of one point answers it like a grid told of all.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, merge } from '../core/index.ts';
import { box, cylinder } from '../primitives/index.ts';
import { SweepGrid } from './clash-raster.ts';
import { sectorVolume } from './clash-sector.ts';

const grey: [number, number, number] = [0.5, 0.5, 0.5];
/** A door leaf with a handle, hinged on the Z axis: 90 cm wide, 2 m tall. */
const door = merge([
  box({ size: [0.9, 0.04, 2], at: [0.45, 0, 0], color: grey }),
  cylinder({ radius: 0.02, length: 0.12, segments: 8, axis: 'y', at: [0.8, 0.06, 1], color: grey }),
]);
const rng = createRng(3);
/** Points all over the reach of both bodies, thickest where the loose triangles are. */
const cloud = Float64Array.from({ length: 6000 }, (_, i) =>
  i % 3 === 2 ? rng.range(0.7, 1.3) : rng.range(-0.8, 0.8),
);
/** Loose triangles from a few centimetres to half a metre across, all round the hinge. */
const debris = {
  positions: new Float32Array(9 * 60).map((_, i) => {
    const size = Math.floor(i / 9) % 2 === 0 ? 0.05 : 0.5;
    const angle = Math.floor(i / 9);
    const at = [dmath.cos(angle) * 0.6, dmath.sin(angle) * 0.6, 1][i % 3] ?? 0;
    return at + rng.range(-size, size) / 2;
  }),
  normals: new Float32Array(9 * 60),
  uvs: new Float32Array(6 * 60),
  colors: new Float32Array(9 * 60),
  indices: new Uint32Array(3 * 60).map((_, i) => i),
};
const quarter = () => sectorVolume(door, [0, 0, 0], [0, 0, 1], [0, Math.PI / 2]);

describe('SweepGrid', () => {
  it('holds bits for the cells the body touches, not for all that were asked about', () => {
    // The rim of a gate 100 m wide: one long thin triangle at the far end of its reach.
    const grid = new SweepGrid({
      a: Float64Array.from([0, 2, 0]),
      x: Float64Array.from([99.9, 99.9, 100]),
      y: Float64Array.from([0, 0, 0]),
      indices: new Uint32Array([0, 1, 2]),
      lo: 0,
      hi: 2,
      rMax: 100,
    });
    for (let s = 0; s < 96; s++) for (let r = 0; r < 10_000; r++) grid.want(s, r, -4, 4);
    expect(grid.any(48, 9_990, -4, 4)).toBe(true);
    expect(grid.any(48, 5_000, -4, 4)).toBe(false);
    // 1 KB a cell: 960,000 cells were asked about, about a thousand hold body.
    expect(grid.held).toBeLessThan(4_000_000);
  });
});

describe('sector volume', () => {
  it('sweeps a leaf without holes, however wide it is', () => {
    for (const wide of [1, 4, 6, 20, 60]) {
      const leaf = box({ size: [wide, 0.05, 2], at: [wide / 2, 0, 0], color: grey });
      const v = sectorVolume(leaf, [0, 0, 0], [0, 0, 1], [0, Math.PI / 2]);
      // Along the bisector of its quarter turn, at every height.
      const at = Float64Array.from({ length: 600 }, (_, i) => {
        const k = Math.floor(i / 3);
        return i % 3 === 2 ? 0.1 + 0.009 * k : wide * (0.1 + 0.004 * k) * Math.SQRT1_2;
      });
      v.expect?.(at);
      let swept = 0;
      for (let i = 0; i < at.length; i += 3)
        if (v.inside(at[i] ?? 0, at[i + 1] ?? 0, at[i + 2] ?? 0)) swept++;
      expect([wide, swept]).toEqual([wide, 200]);
    }
  });

  it('sweeps the quarter turn the leaf opens through, and nothing behind it', () => {
    const v = quarter();
    const probe = Float64Array.from([0.4, 0.4, 1, 0.4, -0.4, 1, -0.4, 0.4, 1, 0.8, 0.8, 1]);
    v.expect?.(probe);
    expect([0, 3, 6, 9].map((i) => v.inside(probe[i] ?? 0, probe[i + 1] ?? 0, 1))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('answers a point alone as it does among thousands', () => {
    for (const volume of [quarter, () => sectorVolume(debris, [0, 0, 0], [0, 0, 1], [-0.2, 0.2])]) {
      const all = volume();
      all.expect?.(cloud);
      let swept = 0;
      for (let i = 0; i < cloud.length; i += 15) {
        const p = cloud.slice(i, i + 3);
        const [x = 0, y = 0, z = 0] = p;
        const alone = volume();
        alone.expect?.(p);
        expect(alone.inside(x, y, z)).toBe(all.inside(x, y, z));
        if (all.inside(x, y, z)) swept++;
      }
      expect(swept).toBeGreaterThan(5);
    }
  });
});
