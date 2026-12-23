// Looking only where two parts come near each other finds what looking everywhere finds: the same
// slits, pixel for pixel.

import { describe, expect, it } from 'bun:test';
import {
  type CompiledAsset,
  compile,
  createRng,
  defineAsset,
  type Mesh,
  type Vec3,
} from '../core/index.ts';
import { box } from '../primitives/index.ts';
import { scanGaps, undeclaredGaps } from './gaps.ts';
import { slitRegions } from './slit-regions.ts';

const color: Vec3 = [0.5, 0.5, 0.5];
const slab = (size: Vec3, at: Vec3): Mesh => box({ size, at, color });
const yard = (parts: Record<string, Mesh>, extra: object = {}): CompiledAsset =>
  compile(
    defineAsset({
      name: 'yard',
      kind: 'prop',
      budget: { triangles: [9999, 9999, 9999] },
      ...extra,
      build: (ctx) => {
        for (const [name, mesh] of Object.entries(parts)) ctx.part(name, mesh);
      },
    }),
  );
/** Two panels `gap` apart with a wall 0.4 m behind them, `away` from the origin. */
const doors = (gap: number, x = 0, name = ''): Record<string, Mesh> => ({
  [`left${name}`]: slab([0.05, 0.5, 1], [x + 0.4, -0.25 - gap / 2, 0]),
  [`right${name}`]: slab([0.05, 0.5, 1], [x + 0.4, 0.25 + gap / 2, 0]),
  [`wall${name}`]: slab([0.05, 1.4, 1], [x, 0, 0]),
});

describe('undeclaredGaps', () => {
  it('finds a slit between two parts, none where they are declared, and none in a lone part', () => {
    const open = yard(doors(0.02));
    expect(undeclaredGaps(open).length).toBeGreaterThan(0);
    expect(undeclaredGaps(open)).toEqual(scanGaps(open).gaps);
    const said = yard(doors(0.02), { gaps: [{ parts: ['left', 'right'], why: 'a double door' }] });
    expect(undeclaredGaps(said)).toEqual([]);
    expect(undeclaredGaps(yard({ box: slab([1, 1, 1], [0, 0, 0]) }))).toEqual([]);
  });

  it('reads the declarations once, not for every pair of neighbours', () => {
    const reads = (n: number): number => {
      let count = 0;
      const row = Array.from({ length: n }, (_, i) => [`p${i}`, slab([1, 1, 1], [i, 0, 0])]);
      const a = yard(Object.fromEntries(row));
      const parts = a.parts.map((p) =>
        Object.defineProperty({ ...p }, 'motion', { get: () => void count++ }),
      );
      expect(undeclaredGaps({ ...a, parts })).toEqual([]);
      return count;
    };
    expect(reads(80)).toBeLessThan(3 * reads(40));
  });

  it('is the whole scan, slit for slit, for yards of slabs that nearly touch', () => {
    const rng = createRng(9);
    let slits = 0;
    for (let i = 0; i < 5; i++) {
      const parts: Record<string, Mesh> = {};
      for (let k = 0; k < 3; k++)
        Object.assign(parts, doors(rng.range(0.004, 0.08), k * rng.range(0.6, 3), `_${k}`));
      for (let k = 0; k < 6; k++) {
        const size: Vec3 = [rng.range(0.05, 1.5), rng.range(0.05, 1.5), rng.range(0.05, 1)];
        const at: Vec3 = [rng.range(-1, 6), rng.range(-2, 2), rng.range(0, 1.5)];
        parts[`slab_${k}`] = slab(size, at);
      }
      const asset = yard(parts);
      const all = scanGaps(asset).gaps;
      expect(undeclaredGaps(asset)).toEqual(all);
      slits += all.length;
    }
    expect(slits).toBeGreaterThan(3);
  }, 120_000);
});

describe('slitRegions', () => {
  const view = { axis: 0, u: 1, v: 2, width: 400, height: 300, px: 0.01, min: [0, 0, 0] } as const;
  const o = {
    maxWidth: 0.05,
    minWidth: 0.02,
    minDepth: 0.2,
    minLength: 0.2,
    rimSpan: 0.08,
    maxStep: 0.08,
  };
  const regions = (a: Mesh, b: Mesh, v = view, wanted = true) =>
    slitRegions(v, [a, b], o, () => wanted);

  it('asks nothing of parts too far apart, a step apart in depth, or not wanted', () => {
    const post = slab([0.1, 0.1, 1], [1, 1, 0]);
    expect(regions(post, slab([0.1, 0.1, 1], [1, 1.12, 0]))).toHaveLength(1);
    expect(regions(post, slab([0.1, 0.1, 1], [1, 1.4, 0]))).toEqual([]);
    expect(regions(post, slab([0.1, 0.1, 1], [1.15, 1.12, 0]))).toHaveLength(1);
    expect(regions(post, slab([0.1, 0.1, 1], [1.3, 1.12, 0]))).toEqual([]);
    expect(regions(post, slab([0.1, 0.1, 1], [1, 1.12, 0]), view, false)).toEqual([]);
  });

  it('asks nothing of a picture with no room for two rims and a slit', () => {
    const [a, b] = [slab([0.1, 0.05, 0.1], [0, 0.03, 0]), slab([0.1, 0.05, 0.1], [0, 0.1, 0])];
    const small = { ...view, width: 17, height: 17 };
    expect(regions(a, b, small as unknown as typeof view)).toEqual([]);
    expect(regions(a, b, { ...small, width: 18 } as unknown as typeof view)).toHaveLength(1);
  });
});
