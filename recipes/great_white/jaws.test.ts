// The lower jaw's ring is one closed surface: floor meets skin at the lip's edge all the way back,
// including behind the hinge where the ring narrows to close inside the throat.

import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { X_MOUTH } from './anatomy.ts';
import { JAW_REAR, jawRing } from './jaws.ts';

const far = (a: readonly number[], b: readonly number[]): number =>
  dmath.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

describe('lower jaw ring', () => {
  it('closes at the lip edge: floor and skin meet at both edges from chin to the rear', () => {
    const open: string[] = [];
    for (let k = 0; k <= 60; k++) {
      const x = X_MOUTH - 0.006 + ((JAW_REAR - X_MOUTH + 0.006) * k) / 60;
      // Just inside the floor next to each edge (a → 2π meets a = 0, a → π⁺ meets a = π).
      for (const [edge, floor] of [
        [0, 2 * Math.PI - 1e-4],
        [Math.PI, Math.PI + 1e-4],
      ] as const) {
        const d = far(jawRing(x, edge), jawRing(x, floor));
        if (d > 0.001)
          open.push(`x ${x.toFixed(3)} a ${edge.toFixed(2)}: ${(d * 100).toFixed(1)} cm`);
      }
    }
    expect(open).toEqual([]);
  });
});
