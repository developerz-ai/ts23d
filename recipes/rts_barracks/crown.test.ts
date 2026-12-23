// A drum's top course closes into a ring. Failure first: it was laid from square boxes, so wedges of
// daylight stood between them and the broken ones read as loose cubes on a rim.

import { describe, expect, it } from 'bun:test';
import { box, createRng, dmath, type Mesh, merge, place } from '@developerz.ai/ts23d';
import { crown } from './crown.ts';

const R = 1.8;
const N = 22;

/** The widest gap (m) at the drum's outer face between neighbouring stones of the first course. */
function widestJoint(stones: readonly Mesh[]): number {
  const spans = stones.map((m) => {
    const as: number[] = [];
    for (let i = 0; i < m.positions.length; i += 3) {
      const [x, y] = [m.positions[i] ?? 0, m.positions[i + 1] ?? 0];
      if (dmath.hypot(x, y) > R - 0.03) as.push(dmath.atan2(y, x));
    }
    // Across the ±π seam: measure round the stone's own first corner.
    const a0 = as[0] ?? 0;
    const rel = as.map((a) => {
      const d = a - a0;
      return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d;
    });
    return [a0 + Math.min(...rel), a0 + Math.max(...rel)] as const;
  });
  let worst = 0;
  for (let i = 0; i + 1 < spans.length; i++) {
    const [a, b] = [spans[i], spans[i + 1]];
    if (!a || !b) continue;
    const gap = b[0] - a[1];
    worst = Math.max(worst, (gap < -Math.PI ? gap + 2 * Math.PI : gap) * R);
  }
  return worst;
}

describe('crown', () => {
  it('sees the wedges between square boxes', () => {
    const mid = R - 0.22;
    const arc = ((2 * Math.PI * mid) / N) * 0.93;
    const square = Array.from({ length: 6 }, (_, i) => {
      const a = (i / N) * Math.PI * 2;
      return place(box({ size: [0.44, arc, 0.5], color: [1, 1, 1] }), {
        at: [dmath.cos(a) * mid, dmath.sin(a) * mid, 0],
        yaw: a,
      });
    });
    expect(widestJoint(square)).toBeGreaterThan(0.05);
  });
  it('a course being laid is cut to the ring: no daylight through its joints', () => {
    const stones = crown(0, [0, 0, 0], R, 1, 'laying', createRng(2));
    expect(stones.length).toBeGreaterThan(8);
    expect(widestJoint(stones)).toBeLessThan(0.002);
  });
  it('a broken top loses corners, not whole blocks: no top stone is a plain box', () => {
    const m = merge(crown(0, [0, 0, 0], R, 3, 'broken', createRng(2)));
    let slanted = 0;
    for (let i = 0; i < m.normals.length; i += 3)
      if (Math.abs(m.normals[i + 2] ?? 0) > 0.35 && Math.abs(m.normals[i + 2] ?? 0) < 0.93)
        slanted++;
    expect(slanted).toBeGreaterThan(60);
  });
});
