// Stones at the foot of the wall. Failure first (D1433): the scree the cliffs shed was computed and then lay
// under forest and meadow, so no gully in three valleys had anything at its mouth.
import { describe, expect, it } from 'bun:test';
import { dmath, type TerrainGrid } from '@developerz.ai/ts23d';
import { fansOf, screeFans } from './scree.ts';

const N = 101;
const STEP = 8;
const SIDE = (N - 1) * STEP;
/** A wall of slope 1.3 down to y = 400, ground of slope 0.4 before it, one gully at x = 400. */
const height = (_x: number, y: number): number => {
  const up = SIDE - y;
  return up > 400 ? 160 + (up - 400) * 1.3 : up * 0.4;
};
const grid: TerrainGrid = {
  nx: N,
  ny: N,
  rect: [0, 0, SIDE, SIDE],
  z: Float64Array.from({ length: N * N }, (_, k) =>
    height((k % N) * STEP, Math.floor(k / N) * STEP),
  ),
};
const each = (f: (x: number, y: number) => number): Float64Array =>
  Float64Array.from({ length: N * N }, (_, k) => f((k % N) * STEP, Math.floor(k / N) * STEP));
const input = {
  grid,
  slope: each((_x, y) => (SIDE - y > 400 ? 1.3 : 0.4)),
  wet: each((x) => (Math.abs(x - 400) < 9 ? 0.5 : 0.1)),
  river: each(() => 500),
};

describe('a scree fan', () => {
  const fans = fansOf(input);
  const cover = screeFans(input, () => 0);
  const at = (x: number, y: number): number =>
    cover[Math.round(y / STEP) * N + Math.round(x / STEP)] ?? 0;

  it('starts where the gully leaves the wall, and there only', () => {
    expect(fans.length).toBe(1);
    const [fan] = fans;
    expect(Math.abs((fan?.x ?? 0) - 400)).toBeLessThan(10);
    expect(Math.abs((fan?.y ?? 0) - 400)).toBeLessThan(50);
    expect(fan?.way[1] ?? 0).toBeGreaterThan(0.99);
  });

  it('widens downhill, thins out and leaves the wall alone', () => {
    // (The wall ends at y = 400.)
    const wide = (y: number): number =>
      Array.from({ length: N }, (_, i) => at(i * STEP, y)).filter((w) => w > 0.3).length;
    expect(at(400, 424)).toBeGreaterThan(0.9);
    expect(wide(488)).toBeGreaterThan(wide(416));
    expect(at(400, 424)).toBeGreaterThan(at(400, 552));
    expect(at(400, 680)).toBe(0);
    expect(at(400, 360)).toBe(0);
    expect(at(640, 440)).toBe(0);
  });

  it('is not laid where the river would carry it off, nor under every gully of a tile', () => {
    expect(fansOf({ ...input, river: each(() => 20) })).toEqual([]);
    const many = fansOf({ ...input, wet: each(() => 0.5) });
    expect(many.length).toBeWithin(2, 27);
    for (const [i, a] of many.entries())
      for (const b of many.slice(i + 1))
        expect(dmath.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(140);
  });
});
