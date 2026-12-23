// The far legs' muscles lie along the bones they move. The upper arm's leaned the thigh's way, across
// its own arm, and its corners stood out of the shoulder like a torn sleeve.

import { describe, expect, it } from 'bun:test';
import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { legsLowpoly } from './legs.ts';
import { SK } from './skeleton.ts';

/** Where a point lies along a → b: 0 at a, 1 at b. */
function along(p: Vec3, a: Vec3, b: Vec3): number {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const r: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  return (r[0] * d[0] + r[1] * d[1] + r[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
}

/** Distance from a point to the segment a → b. */
function off(p: Vec3, a: Vec3, b: Vec3): number {
  const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const r: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = Math.max(0, Math.min(1, along(p, a, b)));
  return dmath.hypot(r[0] - d[0] * t, r[1] - d[1] * t, r[2] - d[2] * t);
}

describe('far legs', () => {
  it('the upper arm covers its bone at both ends, and no corner stands further off than it is thick', () => {
    const { positions } = legsLowpoly();
    const { shoulder, elbow } = SK.fore;
    // How far the skin stands off the bone: anywhere from the elbow up, a quarter of the way down the
    // bone, and three quarters.
    let [far, high, low] = [0, 0, 0];
    for (let i = 0; i < positions.length; i += 3) {
      const p: Vec3 = [positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0];
      // The left foreleg.
      if (p[0] < 0 || p[1] < 0) continue;
      const [t, d] = [along(p, shoulder, elbow), off(p, shoulder, elbow)];
      if (p[2] > elbow[2]) far = Math.max(far, d);
      if (t > 0.15 && t < 0.35) high = Math.max(high, d);
      if (t > 0.7 && t < 0.9) low = Math.max(low, d);
    }
    expect(far).toBeLessThan(0.36);
    // Without the muscle the first has no skin at all, and the second the bare elbow's 0.19.
    expect(high).toBeGreaterThan(0.25);
    expect(low).toBeGreaterThan(0.25);
  });
});
