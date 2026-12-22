// Asking first may only save work: a grid told of one point answers it like a grid told of all.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, merge } from '../core/index.ts';
import { box, cylinder } from '../primitives/index.ts';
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

describe('sector volume', () => {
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
