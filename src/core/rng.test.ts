import { describe, expect, it } from 'bun:test';
import { Ts23dError } from './errors.ts';
import { createRng, forkSeed } from './rng.ts';

describe('createRng', () => {
  it('is deterministic per seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });

  it('forks are independent of draws on the parent', () => {
    const a = createRng(7);
    a.next();
    expect(a.fork('wheels').next()).toBe(createRng(7).fork('wheels').next());
  });

  it('gives each name its own stream, also names that differ in one character', () => {
    const names = Array.from({ length: 20_000 }, (_, i) => `leaf_${i}`);
    expect(new Set(names.map((n) => forkSeed(1, n))).size).toBe(names.length);
    expect(forkSeed(1, 'ab')).not.toBe(forkSeed(1, 'ba'));
  });

  it('int reaches both ends and every value about equally often', () => {
    const r = createRng(9);
    const seen = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 60_000; i++) {
      const v = r.int(1, 6) - 1;
      seen[v] = (seen[v] ?? 0) + 1;
    }
    expect(seen.length).toBe(6);
    // 10 000 each; 5 standard deviations (91) either way.
    for (const n of seen) expect(Math.abs(n - 10_000)).toBeLessThan(456);
  });

  it('differs across seeds', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });
});

describe('createRng input', () => {
  it('refuses a non-integer or non-finite seed with T3D_RECIPE_INVALID', () => {
    for (const seed of [1.7, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => createRng(seed)).toThrow(Ts23dError);
    expect(() => createRng(-3)).not.toThrow();
  });

  it('refuses a missing or non-finite bound: NaN would travel into the mesh', () => {
    const r = createRng(1) as unknown as Record<'range' | 'int', (...a: unknown[]) => number>;
    for (const call of [() => r.range(5), () => r.range(0, Number.NaN), () => r.int(6)])
      expect(call).toThrow(/needs two finite bounds/);
    expect(r.range(2, 2)).toBe(2);
    expect(r.int(3, 3)).toBe(3);
  });

  it('int gives whole numbers inside fractional bounds', () => {
    const r = createRng(3);
    const seen = new Set(Array.from({ length: 200 }, () => r.int(0.5, 4.5)));
    expect([...seen].sort()).toEqual([1, 2, 3, 4]);
    expect(() => r.int(6, 1)).toThrow(/int\(6, 1\) needs two finite bounds, low first/);
  });

  it('int(0, list.length - 1) of an empty list is 0, so `list[i] ?? other` works', () => {
    expect(createRng(3).int(0, -1)).toBe(0);
  });

  it('range takes its bounds in either order', () => {
    const r = createRng(3);
    for (let i = 0; i < 50; i++) expect(Math.abs(r.range(1, -1))).toBeLessThanOrEqual(1);
  });

  it('pick([]) throws a coded error with a fix', () => {
    let err: unknown;
    try {
      createRng(1).pick([]);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(Ts23dError);
    expect((err as Ts23dError).code).toBe('T3D_RECIPE_INVALID');
    expect((err as Ts23dError).fix).toMatch(/at least one/);
  });
});
