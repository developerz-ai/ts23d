// The regions an asset samples: none missed (a renderer would read a blank row), however its UVs
// lie: on an edge, outside the sheet, across cells or wrapped round them.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, type Mesh } from '../core/index.ts';
import { REGIONS, regionAt, regionsSampled } from './regions.ts';
import { CELLS, cellRect, STRIP_H, STRIPS, stripRect } from './trim-sheet.ts';

/** One triangle with these UVs. */
const tri = (uvs: readonly number[]): Mesh => ({
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]),
  normals: new Float32Array([0, -1, 0, 0, -1, 0, 0, -1, 0]),
  uvs: new Float32Array(uvs),
  colors: new Float32Array(9).fill(1),
  indices: new Uint32Array([0, 1, 2]),
});
const asset = (...uvs: readonly (readonly number[])[]) =>
  compile(
    defineAsset({
      name: 'regions',
      kind: 'prop',
      budget: { triangles: [9, 9, 9] },
      build: (ctx) => {
        uvs.forEach((u, i) => {
          ctx.part(`p${i}`, tri(u));
        });
      },
    }),
  );

describe('regionAt', () => {
  it('gives every strip and cell a region of its own, and clamps V off the sheet', () => {
    const strips = STRIPS.map((id) => regionAt(0.3, (stripRect(id).v0 + stripRect(id).v1) / 2));
    const cells = CELLS.map((id) => {
      const r = cellRect(id);
      return regionAt((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
    });
    const all = [...strips, ...cells];
    expect(new Set(all).size).toBe(STRIPS.length + CELLS.length);
    expect(Math.max(...all)).toBeLessThan(REGIONS);
    expect(regionAt(0.5, -3)).toBe(0);
    expect(regionAt(0.5, 7)).toBe(regionAt(0.5, 0.999));
    expect(regionAt(-0.25, 0.95)).toBe(regionAt(0.75, 0.95));
    // −1e-17 − floor(−1e-17) is 1: the row's first cell, not the one after its last.
    expect(regionAt(-1e-17, 0.95)).toBe(regionAt(0, 0.95));
  });
});

describe('regionsSampled', () => {
  it('a triangle inside one row samples that row alone; its edge, the neighbour too', () => {
    const inside = [0, 5.2 * STRIP_H, 3, 5.8 * STRIP_H, 1, 5.5 * STRIP_H];
    expect(regionsSampled(asset(inside))).toEqual([5]);
    const edge = [0, 5 * STRIP_H, 3, 5.8 * STRIP_H, 1, 5.5 * STRIP_H];
    expect(regionsSampled(asset(edge))).toEqual([4, 5]);
  });

  it('ends for a U too large to count in cells, at the cell such a U reads', () => {
    const far = 1_125_899_906_842_624;
    for (const u of [far, -far, far * 1_099_511_627_776]) {
      const cell = asset([u, 0.95, u, 0.95, u, 0.95]);
      expect(regionsSampled(cell)).toContain(regionAt(u, 0.95));
    }
  });

  it('marks every column where a U is so large that interpolating it moves it', () => {
    const u = 1_099_511_627_776;
    const [b, c] = [0.3, 0.1];
    const has = regionsSampled(asset([u, 0.95, u, 0.95, u, 0.95]));
    expect(has).toContain(regionAt(u * (1 - b - c) + u * b + u * c, 0.95));
  });

  it('marks every column when one corner is too far out to count from', () => {
    const far = 1e18;
    // Sampled at weights 1/4, 1/4 and 1/2 the two far corners cancel: U is 1/16 there.
    const has = regionsSampled(asset([-far, 0.95, far, 0.95, 0.125, 0.95]));
    expect(has).toContain(regionAt(0.0625, 0.95));
    expect(has).toContain(regionAt(0.125, 0.95));
    expect(has).toContain(regionAt(0.95, 0.95));
  });

  it('holds the region of every point of every triangle', () => {
    const cases = [
      [0.1, -0.4, 0.2, -0.1, 0.3, 0.02],
      [0.1, 0.8, 0.9, 1.3, 0.4, 0.95],
      [-0.1, 0.9, 0.1, 0.9, 0.05, 0.99],
      [2.95, 0.88, 3.2, 0.93, 3, 0.9],
      [0, 0.3, 40, 0.31, 7, 0.33],
      [0.4, 0.5, 5, 0.99, 0.1, 0.9],
    ] as const;
    for (const uv of cases) {
      const has = new Set(regionsSampled(asset(uv)));
      for (let i = 0; i <= 40; i++)
        for (let j = 0; j <= 40 - i; j++) {
          const [b, c] = [i / 40, j / 40];
          const a = 1 - b - c;
          const u = uv[0] * a + uv[2] * b + uv[4] * c;
          const v = uv[1] * a + uv[3] * b + uv[5] * c;
          expect(has.has(regionAt(u, v))).toBe(true);
        }
    }
  });

  it('joins the regions of several assets', () => {
    const at = (row: number) =>
      asset([0, (row + 0.2) * STRIP_H, 1, (row + 0.8) * STRIP_H, 0, 0.5 * STRIP_H + row * STRIP_H]);
    expect(regionsSampled([at(9), at(3), at(9)])).toEqual([3, 9]);
  });
});
