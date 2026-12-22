import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Vec3 } from '../core/index.ts';
import { cachedField } from './field-cache.ts';

describe('cachedField', () => {
  it('refuses a table size that is not one: 32 made a single slot, −1 a native RangeError', () => {
    for (const size of [32, -1, 2.5, Number.NaN])
      expect(() => cachedField(() => 0, size)).toThrow(/T3D_RECIPE_INVALID.*size/);
  });

  it('0 and −0 are two points: a field that tells them apart is not answered from the other', () => {
    const f = cachedField((p) => dmath.atan2(p[1], p[0]));
    expect(f([-1, 0, 0])).toBe(Math.PI);
    expect(f([-1, -0, 0])).toBe(-Math.PI);
    expect(f([-1, 0, 0])).toBe(Math.PI);
  });

  it('two points in one slot never share an answer: the smallest table returns the field’s bits', () => {
    const rng = createRng(3);
    const raw = (p: Vec3): number => p[0] * 3 + p[1] * 5 - p[2] / 7;
    const points: Vec3[] = Array.from({ length: 50 }, () => [rng.next(), rng.next(), rng.next()]);
    for (const size of [0, 1, 12]) {
      const f = cachedField(raw, size);
      for (let i = 0; i < 4000; i++) {
        const p = points[rng.int(0, points.length - 1)] ?? [0, 0, 0];
        expect(f(p)).toBe(raw(p));
      }
    }
  });

  it('asks once for a point asked again, and again for one its neighbour pushed out', () => {
    let calls = 0;
    const count = (p: Vec3): number => {
      calls++;
      return p[0];
    };
    const f = cachedField(count);
    for (let i = 0; i < 5; i++) f([1, 2, 3]);
    expect(calls).toBe(1);
    const one = cachedField(count, 0); // a single slot
    calls = 0;
    for (let i = 0; i < 3; i++) {
      one([1, 0, 0]);
      one([2, 0, 0]);
    }
    expect(calls).toBe(6);
  });
});
