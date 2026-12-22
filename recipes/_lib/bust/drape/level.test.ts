import { expect, test } from 'bun:test';
import { dmath } from '@developerz.ai/ts23d';
import type { V } from '../kit.ts';
import { column, level } from './level.ts';

const N = 72;
/** Columns down a cylinder of radius 0.1; every fifth starts 12 mm higher than its neighbours. */
const ring = Array.from({ length: N }, (_, i) => {
  const a = (i / N) * 2 * Math.PI;
  const top = i % 5 === 0 ? 0.212 : 0.2;
  return column(
    Array.from(
      { length: 41 },
      (_, j): V => [0.1 * dmath.cos(a), 0.1 * dmath.sin(a), top * (1 - j / 40)],
    ),
  );
});

/** The sharpest kink of row `k` round the ring, metres. */
const kink = (rows: readonly (readonly V[])[], k: number): number =>
  Math.max(
    ...rows.map((_, i) => {
      const z = (d: number): number => rows[(i + d + N) % N]?.[k]?.[2] ?? 0;
      return Math.abs(z(-1) - 2 * z(0) + z(1));
    }),
  );

test('even steps down uneven columns leave a kinked row; levelled rows run fair', () => {
  const even = ring.map((c) => c.points.filter((_, j) => j % 4 === 0));
  expect(kink(even, 3)).toBeGreaterThan(0.012);
  const fair = level(ring, 11);
  for (const k of [2, 4, 6]) expect(kink(fair, k)).toBeLessThan(0.002);
});

test('levelling only slides points along their columns, in order, ending at the foot', () => {
  for (const [i, col] of level(ring, 11).entries()) {
    const a = (i / N) * 2 * Math.PI;
    for (const p of col) {
      expect(p[0]).toBeCloseTo(0.1 * dmath.cos(a), 9);
      expect(p[1]).toBeCloseTo(0.1 * dmath.sin(a), 9);
    }
    expect(col.at(-1)?.[2]).toBeCloseTo(0, 9);
    for (let k = 1; k < col.length; k++)
      expect(col[k - 1]?.[2] ?? 0).toBeGreaterThan(col[k]?.[2] ?? 0);
  }
});
