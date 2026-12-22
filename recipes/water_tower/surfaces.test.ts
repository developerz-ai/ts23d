// The tower's roof and tub at true scale. Failure first: one band of shingles over a whole 3.9 m
// side, as the roof used to be mapped, pulls every shingle into a wedge running to the apex.
import { describe, expect, it } from 'bun:test';
import { compile, createRng, planar, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { acrossStrips, stretchedShare } from '../_lib/hull/stretch.ts';
import { SHINGLES, shingleSide } from './shingles.ts';
import { STAVES_MAT } from './staves.ts';
import { water_tower } from './water_tower.ts';

const side = { a: [3.7, -2.1, 0], b: [3.7, 2.1, 0], apex: [0, 0, 1.05] } as const satisfies Record<
  string,
  Vec3
>;
const color: Vec3 = [0.2, 0.2, 0.2];
const lods = [0, 1, 2] as const;

describe('water_tower roof', () => {
  it('one band over the whole side is stretched; the courses are not', () => {
    const one = planar({ points: [side.a, side.b, side.apex], color, strip: SHINGLES });
    expect(stretchedShare(one, [SHINGLES], 1.7)).toBe(1);
    // The butts (12 mm faces, a sliver of the strip) are the only faces off scale.
    for (const lod of [0, 1] as const)
      expect(
        stretchedShare(shingleSide(createRng(1), side, lod, color), [SHINGLES], 1.2),
      ).toBeLessThan(0.08);
  });

  it('every shingle face looks up and out', () => {
    for (const lod of lods) {
      const m = shingleSide(createRng(1), side, lod, color);
      for (let t = 0; t < m.indices.length; t += 3) {
        const [p, q, r] = [0, 1, 2].map((k): Vec3 => {
          const i = (m.indices[t + k] ?? 0) * 3;
          return [m.positions[i] ?? 0, m.positions[i + 1] ?? 0, m.positions[i + 2] ?? 0];
        }) as [Vec3, Vec3, Vec3];
        const up = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        const outward = (q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]);
        expect(up > 0 || outward > 0).toBe(true);
      }
    }
  });

  for (const lod of lods)
    it(`LOD${lod}: no triangle runs from one strip to another; the tub is on its own staves`, () => {
      const parts = compile(water_tower, { lod }).parts;
      for (const p of parts)
        if (p.mesh) expect([p.name, acrossStrips(p.mesh)]).toEqual([p.name, 0]);
      const r = stripRect(STAVES_MAT);
      const tank = parts.find((p) => p.name === 'tank')?.mesh;
      expect(tank?.uvs.every((v, i) => i % 2 === 0 || (v >= r.v0 && v <= r.v1))).toBe(true);
    });
});
