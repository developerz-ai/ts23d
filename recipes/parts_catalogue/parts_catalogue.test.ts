// The catalogue's flange is the CAD tier's first consumer. With the committed `cad` cache entry it
// is the exact solid (holes up to LOD1, hub fillet and rim chamfer at LOD0) at the triangles the
// tolerances chose, carrying evidence the `cad` gate passes; without it, the lathe body with the
// same bounds. Either way it is DN100 PN16 (EN 1092-1): D 220 mm, K 180 mm, C 20 mm, within 2 %.
// No test runs a kernel: the cache is read from disk.

import { afterEach, describe, expect, it } from 'bun:test';
import { join } from 'node:path';
import {
  type BuildContext,
  boundsOf,
  cad,
  checkCadFallback,
  clearNeuralSources,
  compile,
  defineAsset,
  dmath,
  type Lod,
  type Mesh,
  runQa,
} from '@developerz.ai/ts23d';
import { provideRecipeNeural } from '../../src/cli/neural-store.ts';
import { cadFlange, flangeBody, flange as flangePart } from '../_parts/index.ts';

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
  const c = compile(bench, { lod });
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

  it('the fallback keeps the solid’s bounds within 2 %', async () => {
    const fallback = flangeOf(0);
    expect(fallback.part.cad).toBeUndefined();
    await cached();
    const solid = flangeOf(0);
    expect(() => checkCadFallback('flange', solid.mesh, fallback.mesh)).not.toThrow();
    expect(flangeBody(P, 0).indices.length).toBe(fallback.mesh.indices.length);
  });
});
