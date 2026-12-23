// Asking first may only save work: a grid told of one point answers it like a grid told of all.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, merge } from '../core/index.ts';
import { box, cylinder } from '../primitives/index.ts';
import { SweepGrid } from './clash-raster.ts';
import { sectorVolume } from './clash-sector.ts';
import { TriangleBvh } from './contact-bvh.ts';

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
    const { rings } = grid;
    for (let s = 0; s < 96; s++) for (let r = 0; r < rings; r++) grid.want(s, r, -4, 4);
    expect(grid.any(48, Math.floor(99.95 / grid.ring), -4, 4)).toBe(true);
    expect(grid.any(48, Math.floor(rings / 2), -4, 4)).toBe(false);
    // A kilobyte a cell: all were asked about, and one in fifty holds body.
    expect(grid.held).toBeLessThan((96 * rings * grid.bins) / 8 / 20);
  });
});

describe('sector volume', () => {
  it('sees a small panel near a hinge that reaches 200 m, wherever along the hinge it stands', () => {
    // 24 mm by 30 mm, less than a raster step there, in slices 2 cm deep.
    for (let z = 0.1; z < 1.9; z += 0.09) {
      const panel = box({ size: [0.024, 0.001, 0.03], at: [1, 0, z], color: grey });
      const arm = box({ size: [200, 0.1, 2], at: [100, 0, 0], color: grey });
      const far = {
        ...arm,
        positions: arm.positions.map((v, i) => (i % 3 === 0 && v < 1 ? 199 : v)),
      };
      const v = sectorVolume(merge([panel, far]), [0, 0, 0], [0, 0, 1], [0, (80 * Math.PI) / 180]);
      const way = (40 * Math.PI) / 180;
      const p: [number, number, number] = [dmath.cos(way), dmath.sin(way), z + 0.015];
      v.expect?.(Float64Array.from(p));
      expect([z, v.inside(...p)]).toEqual([z, true]);
    }
  });

  it('is as exact as the body itself, close to the hinge of a wide leaf too', () => {
    // Fins at every slant round the hinge of a leaf 8 m wide: there a bin is a hair, a raster step 80.
    const fins = Array.from({ length: 12 }, (_, i): number[] => {
      const [a, tilt, r] = [i * 0.5, i * 0.9, 0.12 + 0.03 * i];
      const [x, y] = [dmath.cos(a) * r, dmath.sin(a) * r];
      const [dx, dy] = [dmath.cos(tilt) * 0.1, dmath.sin(tilt) * 0.1];
      return [x - dx, y - dy, 0, x + dx, y + dy, 0, x + dx, y + dy, 2, x - dx, y - dy, 0].concat([
        x + dx,
        y + dy,
        2,
        x - dx,
        y - dy,
        2,
      ]);
    }).flat();
    const leaf = [0.5, 0, 0, 8, 0, 0, 8, 0, 2];
    const positions = Float32Array.from([...fins, ...leaf]);
    const n = positions.length / 3;
    const body = {
      positions,
      normals: new Float32Array(n * 3),
      uvs: new Float32Array(n * 2),
      colors: new Float32Array(n * 3),
      indices: new Uint32Array(n).map((_, i) => i),
    };
    const skin = new TriangleBvh(positions);
    const sector = sectorVolume(body, [0, 0, 0], [0, 0, 1], [0, 0.4]);
    const points = Array.from({ length: 400 }, () => {
      const [a, r] = [rng.range(0, 6.28), rng.range(0.05, 0.6)];
      return [r * dmath.cos(a), r * dmath.sin(a), rng.range(0.1, 1.9)] as const;
    });
    sector.expect?.(Float64Array.from(points.flat()));
    /** Does the point's arc of rest angles, a centimetre and `more` in and out as well, meet the skin? */
    const swept = ([x, y, z]: readonly [number, number, number], more: number): boolean => {
      const r = dmath.hypot(x, y);
      const [phi, tol] = [dmath.atan2(y, x), (0.01 + more) / r];
      // So near the hinge the turn is all tolerance.
      if (tol > 0.2) return false;
      return [-0.01 - more, 0, 0.01 + more].every((by) =>
        [-more, 0, more].every((up) => {
          for (let k = 0; k <= 600; k++) {
            const [a, q] = [phi - 0.4 + tol + ((0.4 - 2 * tol) * k) / 600, r + by];
            if (skin.nearest(q * dmath.cos(a), q * dmath.sin(a), z + up, 0.0015) < Infinity)
              return true;
          }
          return false;
        }),
      );
    };
    const found = points.filter(([x, y, z]) => sector.inside(x, y, z));
    expect(found.length).toBeGreaterThan(20);
    // It accuses nothing that is clear, and misses nothing deeper than the tolerance by a raster step.
    expect(found.filter((p) => !swept(p, 0))).toEqual([]);
    expect(points.filter((p) => swept(p, 0.006) && !found.includes(p))).toEqual([]);
  });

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
