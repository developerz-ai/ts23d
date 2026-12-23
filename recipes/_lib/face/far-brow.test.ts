// A far brow is a band with a shape: painted on a vertex every 15 mm it was a square smudge (D1415).

import { expect, it } from 'bun:test';
import type { Vec3 } from '@developerz.ai/ts23d';
import { farBrows } from './far-brow.ts';

/** A brow 5 cm long that rises to its arch and falls again, on a flat face looking +X. */
const LINE = Array.from({ length: 13 }, (_, i): Vec3 => {
  const t = i / 12;
  return [0.1, 0.012 + 0.05 * t, 0.4 + 0.006 * t * (1.3 - t)];
});
const flat = { on: (p: Vec3): Vec3 => [0.1, p[1], p[2]], normal: (): Vec3 => [1, 0, 0] };

it('is thin, tapers to its tail, faces out and mirrors', () => {
  const half = 0.0034;
  const other = LINE.map(([x, y, z]): Vec3 => [x, -y, z]);
  const m = farBrows([LINE, other], flat, half, [0.1, 0.05, 0.02]);
  expect(m.indices.length / 3).toBe(16);
  const P = m.positions;
  /** Height of the band at a step from its head, 0 … 4, of the left (0) or the right brow (1). */
  const tall = (step: number, side: 0 | 1): number => {
    const v = (side * 5 + step) * 2;
    return Math.abs((P[(v + 1) * 3 + 2] ?? 0) - (P[v * 3 + 2] ?? 0));
  };
  for (const side of [0, 1] as const) {
    expect(tall(1, side)).toBeLessThan(2.1 * half);
    expect(tall(4, side)).toBeLessThan(0.2 * tall(1, side));
    expect(tall(1, side)).toBeCloseTo(tall(1, side === 0 ? 1 : 0), 6);
  }
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3) as [number, number, number];
    const at = (i: number, k: number): number => P[i + k] ?? 0;
    const x =
      (at(b, 1) - at(a, 1)) * (at(c, 2) - at(a, 2)) - (at(c, 1) - at(a, 1)) * (at(b, 2) - at(a, 2));
    expect(x).toBeGreaterThan(0);
  }
});
