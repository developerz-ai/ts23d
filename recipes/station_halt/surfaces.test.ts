// Brick, painted ironwork and lettering of the station. Failure first: materials went on by colour
// after the ground grime had darkened the column feet, so 120 triangles ran through every strip of
// the sheet; and the brick strip shown whole lost the bed joint at each wall row.
import { describe, expect, it } from 'bun:test';
import { defineAsset, dmath, grime, hex, lathe, merge, stripRect } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { backsSeen } from '../_lib/backs.ts';
import { restrip } from '../_lib/finish/finish.ts';
import { cornersOf, cross } from '../_lib/hull/bands.ts';
import { acrossStrips, stretchedShare } from '../_lib/hull/stretch.ts';
import { BRICK } from './brickwork.ts';
import { canopyRoof } from './canopy.ts';
import { CANOPY, JOINERY, SHEET } from './materials.ts';
import { station_halt } from './station_halt.ts';

const lods = [0, 1, 2] as const;

/** Whether two lists rise and fall together. */
const sameOrder = (a: readonly number[], b: readonly number[]): boolean =>
  a.every((x, i) =>
    a.every((y, j) => Math.abs(x - y) < 1e-6 || x > y === (b[i] ?? 0) > (b[j] ?? 0)),
  );

describe('station_halt surfaces', () => {
  it('matching materials after grime is what tears a column across the sheet', () => {
    const paint = hex('#4a2d22');
    const post = lathe({
      profile: [
        [0.1, 0],
        [0.1, 0.4],
        [0.1, 3],
      ],
      segments: 8,
      color: paint,
    });
    const rules = [{ from: paint, strip: JOINERY }];
    const dirt = { ground: 0.7, groundStrength: 0.3 };
    expect(acrossStrips(restrip(grime(post, dirt), rules))).toBeGreaterThan(0);
    expect(acrossStrips(grime(restrip(post, rules), dirt))).toBe(0);
  });

  it('every face of the canopy roof is lit by its own slope, the sheared bars too', () => {
    const o = { wall: [0, 4.2], front: [3, 3.4], halfY: 6, thick: 0.06 } as const;
    const roof = defineAsset({
      name: 'canopy_roof',
      kind: 'prop',
      budget: { triangles: [2000, 2000, 2000] },
      build: (ctx) => ctx.part('roof', merge(Object.values(canopyRoof(o, ctx.lod)))),
    });
    for (const lod of lods) {
      const m = compiled(roof, lod).parts[0]?.mesh;
      if (!m) throw new Error('no roof');
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = cornersOf(m, t);
        const n = cross(a.p, b.p, c.p);
        const along = n[0] * a.n[0] + n[1] * a.n[1] + n[2] * a.n[2];
        expect(along / dmath.norm(n)).toBeGreaterThan(0.999);
      }
    }
  });

  for (const lod of lods)
    it(`LOD${lod}: the canopy's glazing is glass, and nothing shows the back of its faces`, () => {
      const station = compiled(station_halt, lod);
      const glass = station.parts.find((p) => p.name === 'canopy_glass');
      expect(glass?.surface).toBe('glass');
      expect(glass?.mesh?.indices.length).toBeGreaterThanOrEqual(12);
      // Through the glass one sees the slab's far edges from behind, a strip 10 cm high.
      const seen = [...backsSeen(station, 0.03)].filter(([, m2]) => m2 > 0.1);
      expect(seen).toEqual([]);
    });

  it('both dials of the platform clock face away from its case', () => {
    // Each faced the other: an engine drew a brown box.
    const m = compiled(station_halt, 0).parts.find((p) => p.name === 'clock')?.mesh;
    if (!m) throw new Error('no clock');
    const dials = { left: 0, right: 0 };
    for (let t = 0; t < m.indices.length; t += 3) {
      const corners = cornersOf(m, t);
      const [a, b, c] = corners;
      const off = [a, b, c].map(({ p }) => p[1] - 1.2);
      if (!off.every((y) => Math.abs(Math.abs(y) - 0.051) < 1e-4)) continue;
      const out = cross(a.p, b.p, c.p)[1] * (off[0] ?? 0);
      expect(out).toBeGreaterThan(0);
      // Read from its own side, U runs to the right and V up: mirrored, the hours would run backwards.
      const way = Math.sign(off[0] ?? 0);
      const read = (f: (q: (typeof corners)[number]) => number): number[] => corners.map(f);
      const [u, right] = [read((q) => q.uv[0]), read((q) => -way * q.p[0])];
      const [v, up] = [read((q) => q.uv[1]), read((q) => q.p[2])];
      expect(sameOrder(u, right) && sameOrder(v, up)).toBe(true);
      if ((off[0] ?? 0) > 0) dials.left++;
      else dials.right++;
    }
    expect(dials).toEqual({ left: 2, right: 2 });
  });

  it('the sheets lap at the same places on top of the canopy and under it', () => {
    const m = compiled(station_halt, 2).parts.find((p) => p.name === 'canopy')?.mesh;
    if (!m) throw new Error('no canopy');
    const r = stripRect(CANOPY);
    const laps = new Map<boolean, Set<number>>([
      [true, new Set()],
      [false, new Set()],
    ]);
    for (let i = 0; i < m.positions.length / 3; i++) {
      const v = m.uvs[i * 2 + 1] ?? 0;
      if (v < r.v0 || v > r.v1) continue;
      const up = (m.normals[i * 3 + 2] ?? 0) > 0;
      const along = (((m.uvs[i * 2] ?? 0) - r.u0) / (r.u1 - r.u0)) * r.metres;
      // Where this corner stands from the nearest lap, along +Y on both faces.
      const lap = (((up ? -1 : 1) * along - (m.positions[i * 3 + 1] ?? 0)) / SHEET) % 1;
      laps.get(up)?.add(Math.round(((lap + 1) % 1) * 50) % 50);
    }
    const [top, under] = [laps.get(true), laps.get(false)];
    expect(top?.size).toBe(1);
    expect([...(under ?? [])]).toEqual([...(top ?? [])]);
  });

  for (const lod of lods)
    it(`LOD${lod}: no triangle runs from one strip to another`, () => {
      for (const p of compiled(station_halt, lod).parts)
        if (p.mesh) expect([p.name, acrossStrips(p.mesh)]).toEqual([p.name, 0]);
    });

  for (const lod of lods)
    for (const name of ['building', 'roof', 'platform'])
      it(`LOD${lod} ${name}: brick stands at true scale, clear of the strip's smeared edges`, () => {
        const m = compiled(station_halt, lod).parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name}`);
        const r = stripRect(BRICK);
        // Up the wall the strip is painted squeezed to 5/9 and shown stretched back by it: 1.8.
        expect(stretchedShare(m, [BRICK], 1.82)).toBeLessThan(0.02);
        const smear = ((r.v1 - r.v0) * 10) / 64;
        for (let t = 0; t < m.indices.length; t += 3) {
          const vs = [0, 1, 2].map((k) => m.uvs[(m.indices[t + k] ?? 0) * 2 + 1] ?? 0);
          const mid = vs.reduce((sum, v) => sum + v / 3, 0);
          if (mid < r.v0 || mid > r.v1) continue;
          expect(Math.min(...vs)).toBeGreaterThan(r.v0 + smear);
          expect(Math.max(...vs)).toBeLessThan(r.v1 - smear);
        }
      });
});
