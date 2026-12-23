// Flat colours on a mesh's own faces: no triangle more, the same form under the same light, and an edge
// where two colours meet (failure first: on shared corners they blend).

import { describe, expect, it } from 'bun:test';
import { type Mesh, planar } from '@developerz.ai/ts23d';
import { facePainted } from './face-paint.ts';

const RED = [1, 0, 0] as const;
const sheet: Mesh = {
  ...planar({
    points: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
    color: [0.5, 0.5, 0.5],
  }),
  joints: new Uint16Array(16).map((_, i) => i),
  weights: new Float32Array(16).fill(0.25),
  morphs: [{ name: 'smile', positions: new Float32Array(12).map((_, i) => i / 100) }],
};
/** What a triangle's three corners read in an attribute of `size` numbers. */
const corners = (m: Mesh, a: ArrayLike<number>, size: number, t: number): number[][] =>
  [0, 1, 2].map((k) => {
    const v = m.indices[t * 3 + k] ?? 0;
    return Array.from({ length: size }, (_, i) => a[v * size + i] ?? 0);
  });

describe('facePainted', () => {
  const half = facePainted(sheet, (t) => (t === 0 ? [...RED] : undefined));

  it('paints one face whole and leaves its neighbour as it was', () => {
    expect(corners(half, half.colors, 3, 0)).toEqual([[...RED], [...RED], [...RED]]);
    expect(corners(half, half.colors, 3, 1)).toEqual(corners(sheet, sheet.colors, 3, 1));
  });

  it('moves no corner, normal, texture point or bone', () => {
    expect(half.indices.length).toBe(sheet.indices.length);
    for (const [key, size] of [
      ['positions', 3],
      ['normals', 3],
      ['uvs', 2],
      ['joints', 4],
      ['weights', 4],
    ] as const)
      for (const t of [0, 1])
        expect(corners(half, half[key] ?? [], size, t)).toEqual(
          corners(sheet, sheet[key] ?? [], size, t),
        );
  });

  it('splits a morph with its corners: it has one delta a vertex', () => {
    const [was, is] = [sheet, half].map((m) => m.morphs?.[0]?.positions ?? new Float32Array());
    expect(is?.length).toBe(half.positions.length);
    for (const t of [0, 1])
      expect(corners(half, is ?? [], 3, t)).toEqual(corners(sheet, was ?? [], 3, t));
  });

  it('goes on sharing corners between faces of one colour', () => {
    const one = facePainted(sheet, () => [...RED]);
    expect(one.positions.length).toBe(sheet.positions.length);
  });
});
