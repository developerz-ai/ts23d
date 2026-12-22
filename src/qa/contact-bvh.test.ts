// The triangle tree answers exactly what trying every triangle answers: no walk may cut away the
// nearest one, and no cut may let a farther one through.

import { describe, expect, it } from 'bun:test';
import { createRng } from '../core/index.ts';
import { localBvh, nearestOf, TriangleBvh } from './contact-bvh.ts';
import { pointTriDist } from './point-triangle.ts';

const rng = createRng(7);
const between = (lo: number, hi: number): number => rng.range(lo, hi);

/** `n` triangles in a 2 m cube: specks, long slivers and big sheets, and one with no area. */
function soup(n: number): Float32Array {
  const out = new Float32Array(n * 9);
  for (let t = 0; t < n; t++) {
    const size = [0.02, 0.4, 2][t % 3] ?? 1;
    const at = [between(-1, 1), between(-1, 1), between(-1, 1)];
    for (let k = 0; k < 9; k++) out[t * 9 + k] = (at[k % 3] ?? 0) + between(-size, size) / 2;
  }
  out.copyWithin(3, 0, 3);
  out.copyWithin(6, 0, 3);
  return out;
}

const T = soup(300);
const distances = (x: number, y: number, z: number): number[] =>
  Array.from({ length: T.length / 9 }, (_, t) => {
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0, i = 0] = T.subarray(t * 9);
    return pointTriDist(x, y, z, a, b, c, d, e, f, g, h, i);
  });
const points = Array.from(
  { length: 200 },
  () => [between(-1.5, 1.5), between(-1.5, 1.5), between(-1.5, 1.5)] as const,
);
const bvh = new TriangleBvh(T);

describe('TriangleBvh', () => {
  it('finds nothing beyond the radius, and in no triangles at all', () => {
    expect(bvh.nearest(9, 9, 9, 5)).toBe(Infinity);
    const near = bvh.nearest(0, 0, 0, 1);
    expect(near).toBeGreaterThan(0);
    expect(bvh.nearest(0, 0, 0, near * 0.999)).toBe(Infinity);
    expect(new TriangleBvh(new Float32Array(0)).nearest(0, 0, 0, 1)).toBe(Infinity);
  });

  it('nearest is the least of all the distances, bit for bit, at any radius', () => {
    for (const [x, y, z] of points) {
      const least = Math.min(...distances(x, y, z));
      for (const r of [0.05, 0.3, 4])
        expect(bvh.nearest(x, y, z, r)).toBe(least <= r ? least : Infinity);
    }
  });

  it('with a floor, stops at a triangle that near and never overstates', () => {
    for (const [x, y, z] of points) {
      const least = bvh.nearest(x, y, z, 4);
      const d = bvh.nearest(x, y, z, 4, 0.2);
      expect(Math.max(0.2, d)).toBe(Math.max(0.2, least));
    }
  });

  it('collect holds every triangle within the radius, or says they do not fit', () => {
    const room = new Float32Array(300 * 9);
    for (const [x, y, z] of points) {
      const near = distances(x, y, z).filter((d) => d <= 0.25);
      expect(bvh.collect(x, y, z, 0.25, room)).toBe(near.length);
      expect(nearestOf(room, near.length, x, y, z)).toBe(Math.min(Infinity, ...near));
      if (near.length > 0)
        expect(bvh.collect(x, y, z, 0.25, new Float32Array((near.length - 1) * 9))).toBe(-1);
    }
  });

  it('within lists exactly the triangles whose boxes meet, in order, and indices agree', () => {
    const lo = [-0.3, -0.2, -0.1];
    const hi = [0.2, 0.4, 0.3];
    const meets = (t: number): boolean =>
      [0, 1, 2].every((k) => {
        const v = [T[t * 9 + k] ?? 0, T[t * 9 + 3 + k] ?? 0, T[t * 9 + 6 + k] ?? 0];
        return Math.min(...v) <= (hi[k] ?? 0) && Math.max(...v) >= (lo[k] ?? 0);
      });
    const want = Array.from({ length: 300 }, (_, t) => t).filter(meets);
    expect(want.length).toBeGreaterThan(10);
    expect(bvh.within(lo, hi)).toEqual(want);
    const indices = new Uint32Array(900).map((_, i) => i);
    expect(new TriangleBvh(T, indices).within(lo, hi)).toEqual(want);
  });

  it('measures the slope of a face exactly: 1, not √2 to its corner', () => {
    const slope = new TriangleBvh(new Float32Array([0, 0, 0, 2, 0, 0, 0, 0, 2]));
    expect(slope.nearest(1, 1, 1, 4)).toBe(1);
  });

  it('collects a triangle with no area by its distance, on either side of the cutoff', () => {
    const out = new Float32Array(90);
    for (const line of [
      [0, 0, 0, 0, 0, 0, 2, 2, 0],
      [0, 0, 0, 2, 2, 0, 0, 0, 0],
    ]) {
      const one = new TriangleBvh(Float32Array.from(line));
      // √½ = 0.707 away.
      expect(one.collect(0, 1, 0, 0.25, out)).toBe(0);
      expect(one.collect(1, 0, 0, 0.1, out)).toBe(0);
      expect(one.collect(0, 1, 0, 0.71, out)).toBe(1);
      expect(one.nearest(0, 1, 0, 1)).toBeCloseTo(Math.SQRT1_2, 6);
    }
  });

  it('a local tree of an indexed one holds the triangles the indices name', () => {
    // Stored far first, named near first.
    const at = (x: number): number[] => [x, 0, 0, x + 1, 0, 0, x, 1, 0];
    const positions = Float32Array.from([...at(50), ...at(60), ...at(0)]);
    const whole = new TriangleBvh(positions, new Uint32Array([6, 7, 8, 0, 1, 2, 3, 4, 5]));
    const local = localBvh(whole, [-1, -1, -1], [2, 2, 1]);
    expect(local.nodes.order.length).toBe(1);
    expect(local.nearest(0, 0, 0.5, 1)).toBe(0.5);
  });

  it('a local tree answers like the whole one inside its box', () => {
    const local = localBvh(bvh, [-0.2, -0.2, -0.2], [0.2, 0.2, 0.2]);
    expect(local.nodes.order.length).toBeLessThan(150);
    for (let i = 0; i < 100; i++) {
      const [x, y, z] = [between(-0.1, 0.1), between(-0.1, 0.1), between(-0.1, 0.1)];
      expect(local.nearest(x, y, z, 0.1)).toBe(bvh.nearest(x, y, z, 0.1));
    }
  });
});
