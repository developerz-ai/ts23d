// The asteroid's field. Failure first: the ground jumped by a hundredth of a crater's radius at its rim.

import { describe, expect, it } from 'bun:test';
import { profile } from './body.ts';

describe('a crater', () => {
  it('has a rim without a step, and ground thrown out that ends at nothing', () => {
    let last = profile(0, 2);
    for (let rho = 0.001; rho < 5; rho += 0.001) {
      const z = profile(rho, 2);
      // No steeper than the far side of the rim, where the ejecta falls away.
      expect(Math.abs(z - last)).toBeLessThan(0.0021);
      last = z;
    }
    expect(profile(2, 2)).toBeCloseTo(0.325, 3);
    expect(last).toBe(0);
  });
});
