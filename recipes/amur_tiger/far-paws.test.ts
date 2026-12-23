// The far paw's toes stand out of its front with the gap between them drawn in. Failure first: the gap
// reached further forward than either toe, a beak on every ring.

import { describe, expect, it } from 'bun:test';
import type { Vec3 } from '@developerz.ai/ts23d';
import { farPaw } from './far-paws.ts';

describe('the far paw', () => {
  it('draws the gap in between the toes on every ring of the foot', () => {
    const [sx, sy, sz] = [0.088, 0.075, 0.082];
    const at: Vec3 = [0.5, 0.2, 0];
    const paw = farPaw(
      at,
      [sx, sy, sz],
      { at: [0.48, 0.2, 0.1], r: 0.04 },
      { at: [0.46, 0.2, 0.4], r: 0.05 },
      () => [1, 1, 1],
    );
    const points = Array.from(
      { length: paw.positions.length / 3 },
      (_, i): Vec3 => [
        paw.positions[i * 3] ?? 0,
        paw.positions[i * 3 + 1] ?? 0,
        paw.positions[i * 3 + 2] ?? 0,
      ],
    );
    for (const z of [0, 0.38 * sz, 0.85 * sz]) {
      const front = points.filter((p) => Math.abs(p[2] - z) < 1e-6 && p[0] > at[0] + 0.3 * sx);
      const side = (p: Vec3): number => p[1] - at[1];
      const gap = front.filter((p) => Math.abs(side(p)) < 1e-6).map((p) => p[0]);
      const [left, right] = [1, -1].map((s) =>
        front.filter((p) => side(p) * s > 0.4 * sy).map((p) => p[0]),
      );
      expect(gap.length).toBeGreaterThan(0);
      for (const toe of [left, right]) {
        expect(toe?.length).toBeGreaterThan(0);
        // By half a centimetre: less is lost at the distance this mesh is for.
        expect(Math.max(...gap)).toBeLessThan(Math.max(...(toe ?? [])) - 0.005);
      }
    }
  });
});
