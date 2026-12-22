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
  const area = (m: Mesh): number => {
    let sum = 0;
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a = 0, b = 0, c = 0] = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
      const P = m.positions;
      const [ux, uy] = [(P[b] ?? 0) - (P[a] ?? 0), (P[b + 1] ?? 0) - (P[a + 1] ?? 0)];
      const [vx, vy] = [(P[c] ?? 0) - (P[a] ?? 0), (P[c + 1] ?? 0) - (P[a + 1] ?? 0)];
      // (Signed: a triangle turned over, or in another's place, does not add up.)
      sum += (ux * vy - uy * vx) / 2;
    }
    return sum;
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
    expect(area(cut)).toBeCloseTo(area(quad), 6);
    // (A triangle that stands in for a lost one is seen: the line's two sides differ in size.)
    const twice = {
      ...cut,
      indices: cut.indices.map((v, i) => (i < 3 ? (cut.indices[i + 3] ?? v) : v)),
    };
    expect(Math.abs(area(twice) - area(quad))).toBeGreaterThan(0.05);
    // Outside `within` nothing is cut.
    expect(
      slice(
        quad,
        (p) => p[0] - 0.3,
        () => false,
      ),
    ).toBe(quad);
  });

  it('asks `within` at the crossing itself, and just inside it, not where the vertex may stand', () => {
    // The line lies 2 % along the edge; a vertex keeps 8 % clear of a corner.
    const asked: { at: number; inside: number }[] = [];
    const cut = slice(
      quad,
      (p) => p[0] - 0.02,
      (p, _n, inside) => {
        asked.push({ at: p[0], inside: inside.p[0] });
        return true;
      },
    );
    expect(asked.length).toBe(3);
    for (const q of asked) {
      expect(Math.abs(q.at - 0.02)).toBeLessThan(5e-3);
      expect(q.inside).toBeLessThan(0.02);
    }
    expect(Math.min(...cut.positions.filter((x, i) => i % 3 === 0 && x > 0))).toBeCloseTo(0.08, 6);
  });

  it('fails on lips painted dark: between two shapes a triangle takes the ink most of it lies in', () => {
    // The mouth's dark line runs under the lips; uncut, a triangle's centre may lie on it while two
    // of its corners are lip.
    const [dark, lips]: V[] = [
      [0, 0, 0],
      [0.5, 0, 0],
    ];
    const count = (m: Mesh, c: V | undefined): number => {
      let n = 0;
      for (let i = 0; i < m.colors.length; i += 3)
        if (c?.every((x, k) => x === m.colors[i + k])) n++;
      return n / 3;
    };
    // (The first triangle's centre is at x = 2/3, its samples at 0.47, 0.77 and 0.77.)
    const mouth = (p: V): V | undefined => (p[0] > 0.7 ? lips : p[0] > 0.6 ? dark : undefined);
    const m = inked(quad, { cuts: [], colour: mouth });
    expect(count(m, lips)).toBe(1);
    expect(count(m, dark)).toBe(0);
    // With the line under one corner too, as much of it is line as lip: the centre decides.
    const line = inked(quad, {
      cuts: [],
      colour: (p) => (p[0] > 0.7 ? lips : p[0] > 0.4 ? dark : undefined),
    });
    expect(count(line, dark)).toBe(1);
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
