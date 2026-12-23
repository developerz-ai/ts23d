// What lies under a tree lies on its patch, clear of the bole. Failure first: twigs and the end of a shed limb
// stuck out over the rim into the air.

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, planar, type Vec3 } from '@developerz.ai/ts23d';
import { farShed, type Litter, litter, reachOf } from './litter.ts';

/** An egg of a patch: 3 m out one way, 2 m the other. */
const patch = planar({
  points: Array.from({ length: 96 }, (_, k): Vec3 => {
    const a = (k / 96) * 2 * Math.PI;
    const r = 2.5 + 0.5 * dmath.cos(a);
    return [r * dmath.cos(a), r * dmath.sin(a), 0.005];
  }),
  color: [1, 1, 1],
  strip: 'plain',
});
const rim = (a: number): number => 2.5 + 0.5 * dmath.cos(a);
const plan: Omit<Litter, 'lod'> = {
  reach: reachOf(patch),
  clear: 0.7,
  shed: [[[0.4, -1.5], 0.3, 1.2]],
  twigs: 40,
  cones: 10,
  grass: [12, 9],
  blade: [
    [0.1, 0.2, 0.05],
    [0.4, 0.4, 0.2],
  ],
};
/** Angle, way out and height of every corner. */
const corners = (m: Mesh): { a: number; out: number; z: number }[] =>
  Array.from({ length: m.positions.length / 3 }, (_, v) => {
    const [x = 0, y = 0, z = 0] = m.positions.subarray(v * 3, v * 3 + 3);
    return { a: dmath.atan2(y, x), out: dmath.hypot(x, y), z };
  });

describe('reachOf', () => {
  it('is the rim to within the hair the grass keeps off it, nor much short of it', () => {
    for (let k = 0; k < 50; k++) {
      const a = (k / 50) * 2 * Math.PI;
      expect(plan.reach(a) / rim(a)).toBeWithin(0.94, 1.015);
    }
  });
});

describe('litter', () => {
  it('lies on the patch, not over its rim nor in the bole', () => {
    const low = corners(litter({ ...plan, lod: 0 }, createRng(5))).filter((c) => c.z < 0.05);
    expect(low.length).toBeGreaterThan(800);
    for (const { a, out } of low) {
      expect(out).toBeLessThan(1.02 * rim(a));
      expect(out).toBeGreaterThan(0.55);
    }
  });

  it('is only the shed limbs at LOD1, and a sliver for each far off, where they lie', () => {
    const [mid, far] = [litter({ ...plan, lod: 1 }, createRng(5)), farShed(plan.shed)];
    expect(mid.indices.length / 3).toBeLessThan(60);
    expect(far.indices.length / 3).toBe(plan.shed.length);
    const x = (m: Mesh): number[] => Array.from(m.positions).filter((_, i) => i % 3 === 0);
    expect(Math.max(...x(far))).toBeCloseTo(Math.max(...x(mid)), 0);
    // Seen from above.
    expect(far.normals[2]).toBe(1);
    const [ax = 0, ay = 0, , bx = 0, by = 0, , cx = 0, cy = 0] = far.positions;
    expect((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)).toBeGreaterThan(0);
  });
});
