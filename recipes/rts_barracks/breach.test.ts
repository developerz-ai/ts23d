// The breach is open from course to course. Failure first: at LOD1 the last course under the ridge strip
// ran on over the hole, a ledge of slates ten metres long with nothing under it.
import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Vec2 } from '@developerz.ai/ts23d';
import { RIDGE_STRIP, roofGap } from './blow.ts';
import { HALF_X } from './plan.ts';
import { OVERHANG, PITCH, RIDGE, roofSlopes, SLOPE_W } from './roof.ts';

describe('the roof over the breach', () => {
  it('LOD1: no course lies further over the hole than its edge is ragged', () => {
    const verge = -HALF_X - OVERHANG;
    const gap = (v: number): Vec2 | null => roofGap(v, SLOPE_W, verge);
    const m = roofSlopes(1, -1, gap, createRng(9));
    if (!m) throw new Error('no roof');
    const [c, s] = [dmath.cos(PITCH), dmath.sin(PITCH)];
    let worst = 0;
    for (let t = 0; t < m.indices.length; t += 3)
      // Along the sides of each face: a course's own corners are all at its ends.
      for (const [i, j] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ] as const)
        for (let q = 0; q <= 40; q++) {
          const [a = 0, b = 0] = [i, j].map((k) => (m.indices[t + k] ?? 0) * 3);
          const [x = 0, y = 0, z = 0] = [0, 1, 2].map((k) => {
            const [from = 0, to = 0] = [m.positions[a + k], m.positions[b + k]];
            return from + ((to - from) * q) / 40;
          });
          const v = -y * c + (RIDGE - z) * s;
          const open = v > RIDGE_STRIP + 0.05 ? gap(v) : null;
          if (open) worst = Math.max(worst, Math.min(x - verge - open[0], open[1] - x + verge));
        }
    // One step of the ragged edge is 0.84 m at the most.
    expect(worst).toBeLessThan(0.85);
  });
});
