// The tower's roof and tub at true scale. Failure first: one band of shingles over a whole 3.9 m
// side, as the roof used to be mapped, pulls every shingle into a wedge running to the apex.
import { describe, expect, it } from 'bun:test';
import {
  createRng,
  DEFAULT_SHEET,
  planar,
  sheetFor,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backsSeen } from '../_lib/backs.ts';
import { cornersOf, cross } from '../_lib/hull/bands.ts';
import { acrossStrips, stretchedShare } from '../_lib/hull/stretch.ts';
import { drawnOut } from '../_lib/surface/drawn.ts';
import { SHINGLES, SHINGLES_FAR, shingleSide } from './shingles.ts';
import { STAVE_BAND, STAVES_MAT } from './staves.ts';
import { water_tower } from './water_tower.ts';

const side = { a: [3.7, -2.1, 0], b: [3.7, 2.1, 0], apex: [0, 0, 1.05] } as const satisfies Record<
  string,
  Vec3
>;
const color: Vec3 = [0.2, 0.2, 0.2];
const lods = [0, 1, 2] as const;
const strips = [SHINGLES, SHINGLES_FAR];

describe('water_tower roof', () => {
  it('one band over the whole side is stretched; the courses are not', () => {
    const one = planar({ points: [side.a, side.b, side.apex], color, strip: SHINGLES });
    expect(stretchedShare(one, [SHINGLES], 1.7)).toBe(1);
    // The butts (12 mm faces, a sliver of the strip) are the only faces off scale.
    for (const lod of lods)
      expect(stretchedShare(shingleSide(createRng(1), side, lod, color), strips, 1.2)).toBeLessThan(
        0.08,
      );
  });

  for (const lod of lods)
    it(`LOD${lod}: the tower's own roof is all shingles, at their own size`, () => {
      const m = compiled(water_tower, lod).parts.find((p) => p.name === 'roof')?.mesh;
      if (!m) throw new Error('no roof');
      const rows = strips.map(stripRect);
      let shingled = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = cornersOf(m, t);
        const n = cross(a.p, b.p, c.p);
        const area = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) / 2;
        if (n[2] / 2 < 0.9 * area) continue;
        const v = (a.uv[1] + b.uv[1] + c.uv[1]) / 3;
        if (rows.some((q) => v > q.v0 && v < q.v1)) shingled += area;
      }
      // Six sides 4.3 m along the eave and 3.8 m up the fall.
      expect(shingled).toBeGreaterThan(45);
      expect(stretchedShare(m, strips, 1.2)).toBeLessThan(0.08);
    });

  it('says which strip its shingles lie on, so the sheet paints it for them', () => {
    for (const lod of lods)
      expect(shingleSide(createRng(1), side, lod, color).mapped?.map((m) => String(m.id))).toEqual([
        lod === 2 ? SHINGLES_FAR : SHINGLES,
      ]);
  });

  it('LOD2: a row of shingles ends where a course does, so none is cut short at a join', () => {
    const m = compiled(water_tower, 2).parts.find((p) => p.name === 'roof')?.mesh;
    if (!m) throw new Error('no roof');
    const r = stripRect(SHINGLES_FAR);
    let corners = 0;
    for (let i = 1; i < m.uvs.length; i += 2) {
      const course = (((m.uvs[i] ?? 0) - r.v0) / (r.v1 - r.v0)) * 12;
      if (course < 0 || course > 12) continue;
      corners++;
      expect(Math.abs(course - Math.round(course))).toBeLessThan(0.01);
    }
    // Six sides of three rows, the top one a triangle.
    expect(corners).toBe(6 * (4 + 4 + 3));
  });

  // The boards under the eaves faced the tub, and the spout's bell had no inside.
  for (const lod of lods)
    it(`LOD${lod}: no part of the tower shows the back of its faces`, () => {
      const seen = backsSeen(compiled(water_tower, lod), 0.02);
      expect([...seen].filter(([, m2]) => m2 > (lod === 2 ? 0.1 : 0.015))).toEqual([]);
    });

  it('every shingle face looks the way its normals do: up the slope, or out of a butt', () => {
    for (const lod of lods) {
      const m = shingleSide(createRng(1), side, lod, color);
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = cornersOf(m, t);
        const n = cross(a.p, b.p, c.p);
        expect(n[0] * a.n[0] + n[1] * a.n[1] + n[2] * a.n[2]).toBeGreaterThan(0);
        expect(a.n[0]).toBeGreaterThan(0);
      }
    }
  });

  it('a stave is one board: a dark seam either side of it, no joint along it', () => {
    const near = compiled(water_tower, 0);
    const r = stripRect(STAVES_MAT);
    const { size, albedo } = sheetFor([near], { ...DEFAULT_SHEET, size: 2048 });
    const rows = Math.round((r.v1 - r.v0) * size);
    const top = Math.round(r.v0 * size);
    const texel = (x: number, y: number): number => albedo[((top + y) * size + x) * 4 + 1] ?? 0;
    const mean = (y: number): number => {
      let sum = 0;
      for (let x = 0; x < size; x++) sum += texel(x, y);
      return sum / size;
    };
    const board = rows / STAVE_BAND;
    // The two boards the staves show.
    for (const k of [1, 2]) {
      const middle = mean(Math.round((k + 0.5) * board));
      for (const edge of [k * board, (k + 1) * board - 1])
        expect(mean(Math.round(edge)) / middle).toBeLessThan(0.85);
      // A butt joint darkens the board from edge to edge at one place along it.
      let joints = 0;
      for (let x = 0; x < size; x++) {
        let most = 0;
        for (let y = Math.ceil((k + 0.25) * board); y < (k + 0.75) * board; y++)
          most = Math.max(most, texel(x, y));
        if (most < middle * 0.7) joints++;
      }
      expect(joints).toBe(0);
    }
  });

  for (const lod of lods)
    it(`LOD${lod}: no triangle runs from one strip to another; the tub is on its own staves`, () => {
      const parts = compiled(water_tower, lod).parts;
      for (const p of parts)
        if (p.mesh) expect([p.name, acrossStrips(p.mesh)]).toEqual([p.name, 0]);
      const r = stripRect(STAVES_MAT);
      const tank = parts.find((p) => p.name === 'tank')?.mesh;
      expect(tank?.uvs.every((v, i) => i % 2 === 0 || (v >= r.v0 && v <= r.v1))).toBe(true);
    });
});

// Far, the core's boards lay level: its facets were mapped on the plain strip with no width at all across
// the grain, and then moved to the weathered wood by their colour.
describe('water_tower core', () => {
  for (const lod of lods)
    it(`LOD${lod}: its boards stand, and are not drawn out`, () => {
      const m = compiled(water_tower, lod).parts.find((p) => p.name === 'core')?.mesh;
      if (!m) throw new Error('no core');
      const { area, share } = drawnOut(m, ['wood', 'wood_weathered'], 2.5);
      expect(area).toBeGreaterThan(30);
      // The planks of its door are narrower than a board of the strip.
      expect(share).toBeLessThan(0.2);
    });
});
