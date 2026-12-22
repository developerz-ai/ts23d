// The head loft: it holds its sections (a flat bridge and upright sides a cone cannot), passes
// through its stations, and stays shallow enough for the mesher (a steeper field loses surface).

import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '../core/index.ts';
import { type HeadStation, headLoft, sectionAt } from './creature-head-loft.ts';

const at = (x: number, top: number, bottom: number, half: number, square = 0.6): HeadStation => ({
  ...{ x, top, bottom, half, square, taper: 0.15 },
});
/** A wolf-sized muzzle and brow: the stop drops 5 cm in 6 cm. */
const HEAD = [
  at(0, 0.09, -0.08, 0.09, 0.1),
  at(0.13, 0.09, -0.08, 0.09, 0.2),
  at(0.19, 0.045, -0.05, 0.055),
  at(0.24, 0.03, -0.045, 0.043),
  at(0.28, 0.018, -0.042, 0.034),
];

describe('headLoft', () => {
  const f = headLoft(HEAD, 0.008).field;
  /** Half-width at (x, z), marching out from the middle. */
  const half = (x: number, z: number): number => {
    let y = 0;
    while (y < 0.3 && f([x, y, z]) < 0) y += 0.0002;
    return y;
  };

  it('a cone rounds its bridge off; the loft keeps it broad three quarters of the way up', () => {
    const [mid, high, wide] = sectionAt(HEAD)(0.24);
    // An ellipse is down to 0.66 of its width at 0.75 of its height, less the taper: 0.58.
    expect(half(0.24, mid + 0.75 * high) / wide).toBeGreaterThan(0.68);
  });

  it('passes through its stations and stops at both ends', () => {
    for (const s of HEAD.slice(1, -1)) {
      expect(half(s.x, (s.top + s.bottom) / 2)).toBeCloseTo(s.half, 2);
      expect(Math.abs(f([s.x, 0, s.top]))).toBeLessThan(0.003);
      expect(Math.abs(f([s.x, 0, s.bottom]))).toBeLessThan(0.003);
    }
    expect(f([0.29, 0, -0.01])).toBeGreaterThan(0);
    expect(f([-0.01, 0, 0])).toBeGreaterThan(0);
  });

  it('lies wholly inside its bounds, whichever way its sides lean: a jaw was planed flat by them', () => {
    // The mesher clamps the field to the box, so what stands out of it is cut off.
    for (const taper of [-0.3, 0, 0.3]) {
      const leaning = headLoft(
        HEAD.map((s) => ({ ...s, taper })),
        0.008,
      );
      const [lo, hi] = leaning.bounds;
      const along = (k: 0 | 2, i: number): number => lo[k] + ((hi[k] - lo[k]) * i) / 60;
      for (let i = 0; i <= 60; i++)
        for (let j = 0; j <= 60; j++)
          expect(leaning.field([along(0, i), hi[1], along(2, j)])).toBeGreaterThan(0);
    }
  });

  it('is never steeper than the mesher assumes (1.25) in and round the head', () => {
    const rng = createRng(3);
    const h = 1e-5;
    let worst = 0;
    for (let i = 0; i < 20000; i++) {
      const p: Vec3 = [
        -0.03 + 0.34 * rng.next(),
        -0.12 + 0.24 * rng.next(),
        -0.12 + 0.24 * rng.next(),
      ];
      const d = f(p);
      const g = [0, 1, 2].map((k) => {
        const q: [number, number, number] = [...p];
        q[k as 0 | 1 | 2] += h;
        return (f(q) - d) / h;
      });
      worst = Math.max(worst, dmath.hypot(g[0] ?? 0, g[1] ?? 0, g[2] ?? 0));
    }
    expect(worst).toBeLessThan(1.25);
  });
});
