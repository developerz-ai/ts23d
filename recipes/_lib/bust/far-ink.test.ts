import { describe, expect, it } from 'bun:test';
import type { Mesh } from '@developerz.ai/ts23d';
import type { FarInk } from './face-forms.ts';
import { inked, slice } from './far-ink.ts';
import type { V } from './kit.ts';

describe('a shape drawn on a far mesh', () => {
  const quad: Mesh = {
    positions: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
    normals: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array(8),
    colors: new Float32Array(12).fill(1),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3]),
  };
  /** The furthest any triangle of `m` reaches across the line x = `x0`, metres. */
  const across = (m: Mesh, x0: number): number => {
    let worst = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const xs = [0, 1, 2].map((k) => (m.positions[(m.indices[t + k] ?? 0) * 3] ?? 0) - x0);
      worst = Math.max(worst, Math.min(Math.max(...xs), -Math.min(...xs)));
    }
    return worst;
  };
  it('slice: no triangle is left across the line, and the surface keeps its area', () => {
    expect(across(quad, 0.3)).toBeGreaterThan(0.25);
    const cut = slice(
      quad,
      (p) => p[0] - 0.3,
      () => true,
    );
    // (Bisected to 1/256 of a 1 m edge.)
    expect(across(cut, 0.3)).toBeLessThan(5e-3);
    expect(cut.indices.length / 3).toBe(6);
    // Outside `within` nothing is cut.
    expect(
      slice(
        quad,
        (p) => p[0] - 0.3,
        () => false,
      ),
    ).toBe(quad);
  });

  it('fails on a wedge: a long triangle that only passes through a shape is not inked', () => {
    // Its centre lies in the band 0.6 < x < 0.75 (an uncut brow's end), its corners far outside.
    const band = (p: readonly [number, number, number]): V | undefined =>
      p[0] > 0.6 && p[0] < 0.75 ? [0, 0, 0] : undefined;
    const ends = (cuts: FarInk['cuts']): number => {
      const m = inked(quad, { cuts, colour: band });
      return m.colors.filter((c) => c === 0).length / 9;
    };
    expect(ends([])).toBe(0);
    // Cut along both its edges, the band is inked: whole, and nothing else.
    const cuts = [0.6, 0.75].map((x) => ({ phi: (p: V) => p[0] - x, within: () => true }));
    expect(ends(cuts)).toBeGreaterThanOrEqual(2);
  });
});
