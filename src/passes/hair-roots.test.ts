import { describe, expect, test } from 'bun:test';
import { createRng, type Mesh, Ts23dError } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { poissonRoots } from './hair-roots.ts';

describe('poissonRoots at high density', () => {
  // 600 m² × 300 /m² × 2 darts: far more than a spread call's argument limit.
  const big = box({ size: [10, 10, 10], color: [1, 1, 1] });

  test('fails with the card cap, not a stack overflow, when a zone asks for too many roots', () => {
    let caught: unknown;
    try {
      poissonRoots(big, () => 300, createRng(1), 5000);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(Ts23dError);
    expect((caught as Ts23dError).code).toBe('T3D_RECIPE_INVALID');
    expect((caught as Ts23dError).message).toMatch(/cap 5000/);
  }, 120_000);

  test('roots that grow no card do not count against the cap, and are still returned', () => {
    const small = box({ size: [1, 1, 1], color: [1, 1, 1] });
    const free = poissonRoots(small, () => 300, createRng(1));
    const top = free.filter((r) => r.p[2] > 0.999).length;
    expect(top).toBeGreaterThan(50);
    const onTop = (r: { p: readonly number[] }): boolean => (r.p[2] ?? 0) > 0.999;
    expect(poissonRoots(small, () => 300, createRng(1), top, onTop)).toEqual(free);
    expect(() => poissonRoots(small, () => 300, createRng(1), top - 1, onTop)).toThrow(/cap/);
    expect(
      poissonRoots(
        small,
        () => 300,
        createRng(1),
        0,
        () => false,
      ),
    ).toEqual(free);
  });

  test('ends on a scalp so far out that a cell number has no next one', () => {
    const e = 2e-6;
    const tiny: Mesh = {
      ...box({ size: [1, 1, 1], color: [1, 1, 1] }),
      positions: Float32Array.of(17_179_869_184, 0, 0, 17_179_869_184, e, 0, 17_179_869_184, 0, e),
      indices: Uint32Array.of(0, 1, 2),
    };
    expect(poissonRoots(tiny, () => 1e12, createRng(1)).length).toBeGreaterThan(0);
  });

  test('the cap leaves a zone under it untouched', () => {
    const small = box({ size: [1, 1, 1], color: [1, 1, 1] });
    const free = poissonRoots(small, () => 300, createRng(1));
    expect(free.length).toBeGreaterThan(600);
    expect(poissonRoots(small, () => 300, createRng(1), 20000)).toEqual(free);
  });
});
