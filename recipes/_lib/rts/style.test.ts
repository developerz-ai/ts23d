// The team chevron is a real V. Failure first: its arms' ends were listed inner before outer, so the
// outline crossed itself and the plate came out as two slivers with a notch.

import { describe, expect, it } from 'bun:test';
import type { Mesh, Vec2 } from '@developerz.ai/ts23d';
import { chevronPlan } from './style.ts';

/** Area (m²) of the mesh's top face: self-crossing outlines lose or double some. */
function topArea(m: Mesh): number {
  let sum = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k): Vec2 => {
      const i = m.indices[t + k] ?? 0;
      return [m.positions[i * 3] ?? 0, m.positions[i * 3 + 1] ?? 0];
    });
    const up = m.normals[(m.indices[t] ?? 0) * 3 + 2] ?? 0;
    if (up < 0.9 || !a || !b || !c) continue;
    sum += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  return sum;
}

describe('chevronPlan', () => {
  it('covers two arms: `arm` deep along X over the whole span', () => {
    const [len, span, arm] = [0.7, 1.2, 0.3];
    const m = chevronPlan([0, 0, 0], len, span, arm, 0.04, [1, 0, 0]);
    expect(topArea(m)).toBeCloseTo(arm * span, 5);
  });
});
