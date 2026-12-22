// A wheel's flange looks outwards on both sides of the engine. The right one is the left one's
// profile mirrored, which runs backwards: every face of it looked at the axle.
import { describe, expect, it } from 'bun:test';
import { flangeMesh } from './wheels.ts';

const R = 0.4;

describe('loco_440 flanges', () => {
  for (const s of [1, -1])
    it(`side ${s}: the rim faces away from the axle`, () => {
      const { positions: P, normals: N } = flangeMesh(1, R, s * 0.7, s);
      let rim = 0;
      for (let i = 0; i < P.length; i += 3) {
        const [x, z] = [P[i] ?? 0, P[i + 2] ?? 0];
        const out = (N[i] ?? 0) * x + (N[i + 2] ?? 0) * z;
        // The two flat faces lie square to the axle; the rim is the widest ring.
        if (Math.sqrt(x * x + z * z) < R + 0.027 || Math.abs(N[i + 1] ?? 0) > 0.9) continue;
        rim++;
        expect(out).toBeGreaterThan(0);
      }
      expect(rim).toBeGreaterThan(8);
    });
});
