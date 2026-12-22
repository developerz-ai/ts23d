// The far legs' muscles lie along the bones they move. The upper arm's leaned the thigh's way, across
// its own arm, and its corners stood out of the shoulder like a torn sleeve.

import { describe, expect, it } from 'bun:test';
import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { legsLowpoly } from './legs.ts';
import { SK } from './skeleton.ts';

/** Distance from a point to the segment a → b. */
function off(p: Vec3, a: Vec3, b: Vec3): number {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const r: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const t = Math.max(0, Math.min(1, (r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) / l2));
  return dmath.hypot(r[0] - d[0] * t, r[1] - d[1] * t, r[2] - d[2] * t);
}

describe('far legs', () => {
  it('no corner of the upper arm stands further off its bone than the arm is thick', () => {
    const { positions } = legsLowpoly();
    const { shoulder, elbow } = SK.fore;
    let far = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const p: Vec3 = [positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0];
      // The left foreleg from the elbow up.
      if (p[0] > 0 && p[1] > 0 && p[2] > elbow[2]) far = Math.max(far, off(p, shoulder, elbow));
    }
    expect(far).toBeLessThan(0.36);
  });
});
