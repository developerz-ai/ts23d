// The tree walk finds exactly the pairs a try of every pair finds, at rest and posed.

import { describe, expect, it } from 'bun:test';
import { createRng, merge } from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { pierces, SelfCrossings, weldIds } from './self-intersect.ts';

const rng = createRng(11);

/** `n` loose triangles about 30 cm across in a 1 m cube. */
const tangle = (n: number): Float32Array => {
  const out = new Float32Array(n * 9);
  for (let t = 0; t < n; t++) {
    const at = [rng.range(0, 1), rng.range(0, 1), rng.range(0, 1)];
    for (let k = 0; k < 9; k++) out[t * 9 + k] = (at[k % 3] ?? 0) + rng.range(-0.15, 0.15);
  }
  return out;
};

/** Every pair, tried one by one. */
function brute(P: Float32Array): string[] {
  const out: string[] = [];
  const edges = [
    [0, 3],
    [3, 6],
    [6, 0],
  ] as const;
  for (let a = 0; a < P.length; a += 9)
    for (let b = a + 9; b < P.length; b += 9)
      if (edges.some(([p, q]) => pierces(P, a + p, a + q, P, b) || pierces(P, b + p, b + q, P, a)))
        out.push(`${a / 9}-${b / 9}`);
  return out.sort();
}

const named = (pairs: readonly number[]): string[] => {
  const out: string[] = [];
  for (let i = 0; i < pairs.length; i += 2) {
    const [a, b] = [pairs[i] ?? 0, pairs[i + 1] ?? 0];
    out.push(`${Math.min(a, b)}-${Math.max(a, b)}`);
  }
  return out.sort();
};

const own = (n: number): Uint32Array => new Uint32Array(n * 3).map((_, i) => i);
const apart = (n: number): Int32Array => new Int32Array(n * 3).map((_, i) => i);

describe('SelfCrossings', () => {
  it('counts no pair that shares a corner, however folded', () => {
    const b = box({ size: [1, 1, 1], color: [1, 1, 1] });
    expect(new SelfCrossings(b.positions, b.indices, weldIds(b.positions)).at()).toEqual([]);
    const two = merge([b, box({ size: [1, 1, 1], at: [0.4, 0.3, 0.2], color: [1, 1, 1] })]);
    const cross = new SelfCrossings(two.positions, two.indices, weldIds(two.positions)).at();
    expect(cross.length).toBeGreaterThan(0);
  });

  it('finds the pairs brute force finds, at rest and after every vertex moved', () => {
    const rest = tangle(150);
    const s = new SelfCrossings(rest, own(150), apart(150));
    const want = brute(rest);
    expect(want.length).toBeGreaterThan(20);
    expect(named(s.at())).toEqual(want);
    expect(s.count()).toBe(want.length);
    // The tree keeps the rest pose's order: only its boxes follow.
    const posed = tangle(150);
    expect(named(s.at(posed))).toEqual(brute(posed));
    expect(s.count(posed)).toBe(brute(posed).length);
    expect(named(s.at())).toEqual(want);
  });
});
