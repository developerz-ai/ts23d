import { describe, expect, it } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import { foldField } from './cloth-folds.ts';
import type { V } from './kit.ts';

const line: V[] = [
  [0, 0, 0.1],
  [0, 0, -0.1],
];

describe('cloth folds', () => {
  it('a valley sinks and a ridge rises at its line, and nothing moves a width away', () => {
    const f = foldField([
      { path: line, width: 0.02, amp: 0.005, fade: [0, 0] },
      { path: line.map((p): V => [0.1, 0, p[2]]), width: 0.02, amp: -0.004, fade: [0, 0] },
    ]);
    expect(f.h([0, 0, 0])).toBeCloseTo(0.005, 6);
    expect(f.h([0.1, 0, 0])).toBeCloseTo(-0.004, 6);
    expect(f.h([0.05, 0, 0])).toBe(0);
  });
  it('crossing ridges take the higher, never their sum (no lump where folds meet)', () => {
    const f = foldField([
      { path: line, width: 0.02, amp: 0.005, fade: [0, 0] },
      { path: line.map((p): V => [p[2], 0, 0]), width: 0.02, amp: 0.004, fade: [0, 0] },
    ]);
    expect(f.h([0, 0, 0])).toBeCloseTo(0.005, 6);
  });
  it('fades in along its length', () => {
    const f = foldField([{ path: line, width: 0.02, amp: 0.005, fade: [0.5, 0] }]);
    expect(f.h([0, 0, 0.1])).toBe(0);
    expect(f.h([0, 0, -0.1])).toBeCloseTo(0.005, 6);
  });
  it('is never steeper than its declared bound (the mesher culls by it)', () => {
    const f = foldField([
      { path: line, width: 0.012, amp: 0.006, widen: 2 },
      { path: line.map((p): V => [0.01, 0, p[2]]), width: 0.01, amp: -0.004 },
    ]);
    let worst = 0;
    const e = 1e-5;
    for (let x = -0.03; x <= 0.04; x += 0.0013)
      for (let z = -0.1; z <= 0.1; z += 0.0071) {
        const g = (f.h([x + e, 0, z]) - f.h([x - e, 0, z])) / (2 * e);
        const gz = (f.h([x, 0, z + e]) - f.h([x, 0, z - e])) / (2 * e);
        worst = Math.max(worst, dmath.hypot(g, gz));
      }
    expect(worst).toBeGreaterThan(0.1);
    expect(worst).toBeLessThanOrEqual(f.lipschitz);
  });
});
