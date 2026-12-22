// The salt flat is one closed slab, its skin facing the sky. Failure first: the ragged border pushed the
// outer row of the sheet past the next one, so the edge of the plate lay folded over, face down; and a
// rim drawn at its own steps left the sheet's edge in the air.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  defineAsset,
  type Lod,
  type Mesh,
  merge,
  tiled,
  valueNoise,
} from '@developerz.ai/ts23d';
import { assertClosed, assertManifold } from '@developerz.ai/ts23d/testing';
import { drift } from './drifts.ts';
import { brokenPlate, PLATE, ragged, SALT, sheet } from './flat.ts';
import { DRIFTS, taken } from './ground.ts';
import type { Field } from './polygons.ts';

/** Share of the mesh's triangles, seen from above, that face the ground. */
function faceDown(m: Mesh): number {
  let down = 0;
  const p = (i: number, k: number): number => m.positions[(m.indices[i] ?? 0) * 3 + k] ?? 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [ux, uy] = [p(t + 1, 0) - p(t, 0), p(t + 1, 1) - p(t, 1)];
    const [vx, vy] = [p(t + 2, 0) - p(t, 0), p(t + 2, 1) - p(t, 1)];
    if (ux * vy - uy * vx < -1e-9) down++;
  }
  return down / (m.indices.length / 3);
}

const RECT = [0, 0, 6, 6] as const;
/** Rows of 0.5 m, narrower than the 0.75 m the border breaks inward. */
const crust = (): Mesh =>
  tiled({
    origin: [0, 0, 0],
    u: [6, 0, 0],
    v: [0, 6, 0],
    color: [1, 1, 1],
    strip: 'concrete',
    segments: 12,
    vMetres: 0.5,
  });

describe('salt flat', () => {
  it('sees a border pushed past the next row', () => {
    const m = crust();
    const positions = m.positions.map((v, i) => (i % 3 === 1 && v < 1e-6 ? 0.75 : v));
    expect(faceDown({ ...m, positions })).toBeGreaterThan(0.05);
  });
  it('a border broken 0.75 m deep folds nothing over', () => {
    expect(faceDown(ragged(crust(), RECT, 0.75, () => 1))).toBe(0);
    expect(faceDown(ragged(crust(), RECT, 0.75, (p) => (p[0] % 1 < 0.5 ? 1 : 0)))).toBe(0);
  });
  it('nor at a corner, where both borders push at once', () => {
    // Tents 0.5 m wide, as sharp as the sheet can show: the corner still while both sides next to it
    // give way in full, and the corner in full while they stand.
    const tent = (d: number): number => Math.max(0, 1 - 2 * Math.abs(d));
    const beside: Field = (p) => tent(p[0] + p[1] - 0.5);
    const corner: Field = (p) => tent(p[0] + p[1]);
    for (const noise of [beside, corner])
      for (const deep of [0.5, 0.75]) expect(faceDown(ragged(crust(), RECT, deep, noise))).toBe(0);
  });

  /** The plate of the scene at a LOD, without what lies on it. */
  const slab = (lod: Lod, build = brokenPlate): Mesh => {
    let m: Mesh | undefined;
    const asset = defineAsset({
      name: 'slab',
      budget: { triangles: [12000, 4000, 1000] },
      kind: 'prop',
      build(ctx) {
        const { x0, y0, x1, y1 } = PLATE;
        const noise = valueNoise(ctx.rng.fork('edge'), { scale: 1.7, octaves: 3 });
        const top = sheet(ctx, 'salt', [x0, y0, x1, y1], 0, 'concrete', SALT, 0.75);
        m = build(top, [x0, y0, x1, y1], 0.75, (p) => 0.5 + 0.5 * noise(p));
        ctx.part('slab', m);
      },
    });
    compile(asset, { lod });
    return m ?? merge([]);
  };

  it('sees the crust alone: an open sheet', () => {
    expect(() => assertClosed(slab(0, ragged))).toThrow(/open edge/);
  });

  it('is one closed slab at every LOD: crust, lip, silt and underside share their edges', () => {
    for (const lod of [0, 1, 2] as const) {
      assertClosed(slab(lod));
      assertManifold(slab(lod));
    }
  });

  it('salt drifts bank out onto open ground, not into what they lie against', () => {
    // The middle of a bank's toe, `deep` out on the left of its run.
    const toe = (a: readonly [number, number], b: readonly [number, number], deep: number) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.sqrt(dx * dx + dy * dy);
      return [(a[0] + b[0]) / 2 - (dy / l) * deep, (a[1] + b[1]) / 2 + (dx / l) * deep, 0] as const;
    };
    const [, a, b, deep] = DRIFTS[0] ?? ['', [0, 0], [0, 0], 0];
    expect(taken(toe(b, a, deep))).toBe(1 - taken(toe(a, b, deep)));
    for (const [key, from, to, reach] of DRIFTS)
      expect([key, taken(toe(from, to, reach))]).toEqual([key, 0]);
  });

  it('drifts lie face up', () => {
    let m: Mesh | undefined;
    const bank = defineAsset({
      name: 'bank',
      budget: { triangles: [100, 50, 10] },
      kind: 'prop',
      build(ctx) {
        m = drift(ctx, 'bank', [0, 0], [6, 0], 0.7);
        ctx.part('bank', m);
      },
    });
    compile(bank, { lod: 0 });
    expect(m && faceDown(m)).toBe(0);
  });
});
