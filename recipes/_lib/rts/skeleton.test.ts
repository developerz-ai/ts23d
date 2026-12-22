// Joints from awkward input: a hold with no palm side is refused by name, and a limb asked to fold
// further than its bones allow still has a joint. Both used to come out as NaN or a flat hand.

import { describe, expect, it } from 'bun:test';
import { dmath, sub, type Vec3 } from '@developerz.ai/ts23d';
import { bend, type Hold, squared } from './skeleton.ts';

/** A hold on an upright handle, the knuckles pointing along `reach`. */
const upright = (reach: Vec3): Hold => ({ at: [0.26, 0, 1.05], axis: [0, 0, 1], r: 0.018, reach });

describe('joints', () => {
  it('refuse a hold whose knuckles point along the handle: it has no palm side', () => {
    expect(() => squared(upright([0, 0, 1]))).toThrow(/T3D_RECIPE_INVALID/);
    expect(() => squared(upright([0, 0, -2]))).toThrow(/T3D_RECIPE_INVALID/);
  });

  it('bend to a finite joint when the ends meet, or are nearer than the bones can fold', () => {
    const a: Vec3 = [0.1, 0.2, 1];
    // With no pole too: the joint came out on the first end, and the bone had no length.
    for (const [la, lb] of [
      [0.3, 0.2],
      [0.2, 0.3],
      [0.3, 0.3],
    ] as const)
      for (const gap of [0, 1e-9, 0.02])
        for (const pole of [
          [0, 1, 0],
          [0, 0, 0],
        ] as const) {
          const j = bend(a, [0.1, 0.2, 1 - gap], la, lb, pole);
          // The first bone keeps its length; the second is off by what cannot be folded away.
          expect(dmath.hypot(...sub(j, a))).toBeCloseTo(la, 6);
        }
  });

  it('bend somewhere, both bones whole, when the pole lies along the limb', () => {
    for (const end of [
      [0, 0, 0.4],
      [0.4, 0, 0],
      [0, -0.3, 0.2],
    ] as Vec3[]) {
      const j = bend([0, 0, 0], end, 0.285, 0.255, end);
      expect(dmath.hypot(...j)).toBeCloseTo(0.285, 6);
      expect(dmath.hypot(...sub(j, end))).toBeCloseTo(0.255, 6);
    }
  });
});
