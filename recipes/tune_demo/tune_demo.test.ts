import { describe, expect, it } from 'bun:test';
import { dmath, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { compile, defineAsset, type TuneSpec } from '../../src/core/index.ts';
import { toGlb } from '../../src/export/index.ts';
import { loadMasks, scoreValues, spaceOf } from '../../src/tune/index.ts';
import { rayHit } from '../_lib/finish/field.ts';
import saved from './tune.json';
import { OCHRE, STAMP, tune_demo } from './tune_demo.ts';

const spec = tune_demo.tune as TuneSpec;
const values = saved.tune_demo.values;
const masks = loadMasks(spec, import.meta.dir);

describe('tune_demo', () => {
  it('the hand-set defaults do not match the drawing', () => {
    const s = scoreValues(tune_demo, spaceOf(spec).defaults, masks);
    expect(1 - s.total).toBeLessThan(0.7);
  });

  it('the committed tune.json does (front IoU ≥ 0.93)', () => {
    const s = scoreValues(tune_demo, values, masks);
    expect(1 - s.total).toBeGreaterThanOrEqual(0.93);
  });

  it('compiles identically from tune.json and from the same values passed in', () => {
    const { saved: _, ...bare } = spec;
    const without = defineAsset({ ...tune_demo, tune: bare });
    for (const lod of [0, 1, 2] as const)
      expect(toGlb(compile(tune_demo, { lod }))).toEqual(
        toGlb(compile(without, { lod, tuned: values })),
      );
    // …and differently without them: the file is what changes the model.
    expect(toGlb(compile(without))).not.toEqual(toGlb(compile(tune_demo)));
  });

  it('LOD2 profile climbs monotonically at the lowest allowed belly (no folded wall)', () => {
    // Failure first: bellyZ 0.25 put the belly station (0.15 m) after the 0.18 m one.
    const body = compile(tune_demo, { lod: 2, tuned: { ...values, bellyZ: 0.25 } }).parts.find(
      (p) => p.name === 'body',
    )?.mesh;
    expect(body).toBeDefined();
    // Lathe rings in profile order: the outer wall's ring heights, first vertex of each ring.
    const P = body?.positions ?? new Float32Array();
    const zs: number[] = [];
    for (let i = 0; i < P.length / 3; i++) {
      const z = P[i * 3 + 2] ?? 0;
      if (zs.length === 0 || Math.abs(z - (zs[zs.length - 1] ?? 0)) > 1e-6) zs.push(z);
    }
    for (let k = 1; k < zs.length; k++)
      expect(zs[k] ?? 0).toBeGreaterThanOrEqual((zs[k - 1] ?? 0) - 1e-6);
  });

  // Every upright stroke lay on one straight slab while the shoulder leans inwards: up to 4.9 mm off it.
  // The stamp's relief is 1.4 mm, 1.6 measured level on the leaning wall.
  // Each end was a pipe stuck through a disc, whose rim stood off the clay like a ragged collar.
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: a handle spreads over the wall and ends on it, all the way round`, () => {
      const parts = compiled(tune_demo, lod).parts;
      const body = parts.find((p) => p.name === 'body')?.mesh;
      if (!body) throw new Error('no body');
      for (const name of ['handle_l', 'handle_r']) {
        const m = parts.find((p) => p.name === name)?.mesh;
        if (!m) throw new Error(`no ${name}`);
        const uses = new Map<string, number>();
        const edges: [string, number, number][] = [];
        for (let i = 0; i < m.indices.length; i++) {
          const [a = 0, b = 0] = [m.indices[i], m.indices[i - (i % 3) + ((i + 1) % 3)]];
          const key = a < b ? `${a} ${b}` : `${b} ${a}`;
          uses.set(key, (uses.get(key) ?? 0) + 1);
          edges.push([key, a, b]);
        }
        // Its two rims, the only edges with one face.
        const rim = new Set(edges.flatMap(([k, a, b]) => (uses.get(k) === 1 ? [a, b] : [])));
        expect([name, rim.size >= 10]).toEqual([name, true]);
        for (const v of rim) {
          const [x = 0, y = 0, z = 0] = m.positions.slice(v * 3, v * 3 + 3);
          const r = dmath.hypot(x, y);
          const hit = rayHit(body, [(x / r) * 0.5, (y / r) * 0.5, z], [-x / r, -y / r, 0]);
          if (!hit) throw new Error('no wall behind the rim');
          expect(Math.abs(dmath.hypot(hit[0], hit[1]) - r)).toBeLessThan(0.0015);
        }
      }
    });

  // Chips a sixth of the rim long, on LOD1's 18 sides, painted it tan between two dark ones.
  it('the lip is dark with wine at every LOD', () => {
    for (const lod of [0, 1, 2] as const) {
      const m = compiled(tune_demo, lod).parts.find((p) => p.name === 'body')?.mesh;
      if (!m) throw new Error('no body');
      let [sum, n] = [0, 0];
      for (let v = 0; v < m.positions.length / 3; v++) {
        const [x = 0, y = 0, z = 0] = m.positions.slice(v * 3, v * 3 + 3);
        if (z < 0.585 || dmath.hypot(x, y) < 0.06) continue;
        sum += m.colors[v * 3] ?? 0;
        n++;
      }
      expect([lod, n > 20]).toEqual([lod, true]);
      expect([lod, sum / n < 0.24]).toEqual([lod, true]);
    }
  });

  it('the lettering lies on the wall', () => {
    const m = compiled(tune_demo, 0).parts.find((p) => p.name === 'body')?.mesh;
    if (!m) throw new Error('no body');
    const is = (v: number, c: Vec3): boolean =>
      [0, 1, 2].every((k) => Math.abs((m.colors[v * 3 + k] ?? 0) - (c[k] ?? 0)) < 1e-3);
    const letter = (v: number): boolean => is(v, OCHRE) || is(v, STAMP);
    const bare: number[] = [];
    for (let t = 0; t < m.indices.length; t += 3) {
      const ids = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
      if (!ids.some(letter)) bare.push(...ids);
    }
    const wall = { ...m, indices: Uint32Array.from(bare) };
    for (const color of [OCHRE, STAMP]) {
      let [seen, off] = [0, 0];
      for (let v = 0; v < m.positions.length / 3; v++) {
        if (!is(v, color)) continue;
        const [x, y, z] = [0, 1, 2].map((k) => m.positions[v * 3 + k] ?? 0) as [
          number,
          number,
          number,
        ];
        const r = dmath.hypot(x, y);
        const hit = rayHit(wall, [x / r, y / r, z], [-x / r, -y / r, 0]);
        if (!hit) continue;
        seen++;
        off = Math.max(off, r - dmath.hypot(hit[0], hit[1]));
      }
      expect(seen).toBeGreaterThan(50);
      expect(off).toBeLessThan(0.0018);
    }
  });
});
