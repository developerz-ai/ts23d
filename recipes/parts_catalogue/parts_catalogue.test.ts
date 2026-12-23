// The catalogue's flange is the CAD tier's first consumer. With the committed `cad` cache entry it
// is the exact solid (holes up to LOD1, hub fillet and rim chamfer at LOD0) at the triangles the
// tolerances chose, carrying evidence the `cad` gate passes; without it, the lathe body with the
// same bounds. Either way it is DN100 PN16 (EN 1092-1): D 220 mm, K 180 mm, C 20 mm, within 2 %.
// No test runs a kernel: the cache is read from disk.

import { afterEach, describe, expect, it } from 'bun:test';
import { join } from 'node:path';
import {
  type BuildContext,
  backViews,
  boundsOf,
  cad,
  checkCadFallback,
  clearNeuralSources,
  defineAsset,
  dmath,
  type Lod,
  type Mesh,
  runQa,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { cadFlange, flangeBody, flange as flangePart, wheel } from '../_parts/index.ts';

const file = join(import.meta.dir, 'parts_catalogue.ts');
const P = flangePart.params({});
const AT = [1, 2, 0.5] as const;
/** Only the flange, at the catalogue's params, so a test compiles 0.5k triangles, not 60k. */
const bench = defineAsset({
  name: 'flange_bench',
  kind: 'prop',
  description: 'the catalogue flange alone',
  budget: { triangles: [6000, 3000, 1000] },
  build(ctx: BuildContext) {
    cadFlange(ctx, 'flange', {}, [...AT]);
  },
});
const cached = () => provideRecipeNeural(file, ['flange_bench'], true);
const flangeOf = (lod: Lod) => {
  const c = compiled(bench, lod);
  const part = c.parts.find((p) => p.name === 'flange');
  if (!part?.mesh) throw new Error('no flange part');
  return { c, part, mesh: part.mesh };
};

/** D, C and K of a flange mesh (part frame) and its nut parts. */
function dims(mesh: Mesh, nuts: readonly (readonly number[])[]) {
  const b = boundsOf(mesh);
  // The plate's back face: the highest vertex outside the hub.
  let back = 0;
  for (let i = 0; i < mesh.positions.length / 3; i++) {
    const [x = 0, y = 0, z = 0] = [0, 1, 2].map((k) => mesh.positions[i * 3 + k]);
    if (dmath.hypot(x, y) > 0.1) back = Math.max(back, z);
  }
  const k = nuts.map(([x = 0, y = 0]) => 2 * dmath.hypot(x - AT[0], y - AT[1]));
  return { d: b.max[0] - b.min[0], c: back, k };
}

/** Hole centres of a drilled flange mesh (part frame), measured, not read from the program: each
 *  hole-wall vertex (normal level, between hub and rim) plus the hole radius along its normal
 *  (which points into the hole) is its axis; grouped by the nearest of `n` angular sectors. */
function holeCentres(mesh: Mesh, holeR: number, n: number): [number, number][] {
  const sums = Array.from({ length: n }, () => [0, 0, 0]);
  for (let i = 0; i < mesh.positions.length / 3; i++) {
    const [x = 0, y = 0] = [mesh.positions[i * 3], mesh.positions[i * 3 + 1]];
    const [nx = 0, ny = 0, nz = 0] = [0, 1, 2].map((k) => mesh.normals[i * 3 + k]);
    const r = dmath.hypot(x, y);
    if (Math.abs(nz) > 0.1 || r < 0.075 || r > 0.1) continue;
    const c = [x + holeR * nx, y + holeR * ny];
    const turn = dmath.atan2(c[1] ?? 0, c[0] ?? 0) / (2 * Math.PI);
    const s = sums[(Math.round((turn < 0 ? turn + 1 : turn) * n - 0.5) + n) % n];
    if (!s) continue;
    s[0] = (s[0] ?? 0) + (c[0] ?? 0);
    s[1] = (s[1] ?? 0) + (c[1] ?? 0);
    s[2] = (s[2] ?? 0) + 1;
  }
  return sums.map(([sx = 0, sy = 0, k = 0]) => [sx / k, sy / k]);
}

afterEach(() => clearNeuralSources());

describe('parts_catalogue flange: failures first', () => {
  it('a fallback 10 % larger than the solid fails the bounds check', async () => {
    await cached();
    const solid = flangeOf(0).mesh;
    const big = flangeBody(flangePart.params({ outer: 0.242, thickness: 0.022 }), 0);
    expect(() => checkCadFallback('flange', solid, big)).toThrow('T3D_RECIPE_INVALID');
  });
});

describe('parts_catalogue flange', () => {
  it('builds the exact solid from the committed cache, gated per LOD', async () => {
    await cached();
    const tris = ([0, 1, 2] as Lod[]).map((lod) => {
      const { c, part, mesh } = flangeOf(lod);
      expect(part.cad?.lod).toBe(lod);
      expect(part.cad?.deviation).toBeLessThanOrEqual((part.cad?.chord ?? 0) * 1.05);
      expect(runQa(c, [cad])).toEqual([]);
      return mesh.indices.length / 3;
    });
    // Fillet and chamfer at LOD0, holes up to LOD1, a plain revolve at LOD2.
    expect(tris).toEqual([2180, 804, 156]);
  });

  it('is DN100 PN16: D 220 and C 20 within 2 %, K 180 within 0.2 % (cad and fallback)', async () => {
    const check = () => {
      const { c, mesh } = flangeOf(0);
      const nuts = c.parts.filter((p) => p.name.startsWith('flange_nut_')).map((p) => p.at);
      expect(nuts).toHaveLength(8);
      // Part meshes are in the part frame; `at` places them.
      const m = dims(mesh, nuts);
      expect(Math.abs(m.d / 0.22 - 1)).toBeLessThan(0.02);
      expect(Math.abs(m.c / 0.02 - 1)).toBeLessThan(0.02);
      // K is a drilled dimension: tighter than 2 % (the old 182.9 mm circle was 1.6 % off).
      for (const k of m.k) expect(Math.abs(k / 0.18 - 1)).toBeLessThan(0.002);
    };
    check();
    await cached();
    check();
  });

  it('the drilled holes are measured on the 180 mm circle, each under its nut (cached LOD0)', async () => {
    await cached();
    const { c, mesh } = flangeOf(0);
    const nuts = c.parts
      .filter((p) => p.name.startsWith('flange_nut_'))
      .map((p) => [p.at[0] - AT[0], p.at[1] - AT[1]] as const);
    const holes = holeCentres(mesh, 0.009, nuts.length);
    expect(holes).toHaveLength(8);
    holes.forEach(([x, y], i) => {
      expect(Math.abs((2 * dmath.hypot(x, y)) / 0.18 - 1)).toBeLessThan(0.002);
      const [nx = 0, ny = 0] = nuts[i] ?? [];
      expect(dmath.hypot(x - nx, y - ny)).toBeLessThan(0.0005);
    });
  });

  it('the fallback keeps the solid’s bounds within 2 %', async () => {
    const fallback = flangeOf(0);
    expect(fallback.part.cad).toBeUndefined();
    await cached();
    const solid = flangeOf(0);
    expect(() => checkCadFallback('flange', solid.mesh, fallback.mesh)).not.toThrow();
    expect(flangeBody(P, 0).indices.length).toBe(fallback.mesh.indices.length);
  });
});

describe('wheel', () => {
  it('turns its face outward at every LOD: an engine draws the disc from the front alone', () => {
    const bench = defineAsset({
      name: 'wheel_bench',
      kind: 'prop',
      budget: { triangles: [20000, 6000, 1000] },
      build: (ctx) => {
        wheel(ctx, 'wheel', {});
      },
    });
    // From the styled face (−Y) and all round it, above the ground.
    for (const lod of [0, 1, 2] as const)
      for (const { view, share } of backViews(compiled(bench, lod)))
        expect({ lod, view, back: share > 0.0005 }).toEqual({ lod, view, back: false });
  });
});
