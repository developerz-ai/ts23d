// The salt polygons are ground, not a net drawn on it. Failure first: the old ridges were one white
// (1.5 × the crust's light) along every side of every hexagon, and read as a cartoon.

import { describe, expect, it } from 'bun:test';
import { compile, defineAsset, dmath, hex, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { CREST, cracks, type Field, ridges } from './polygons.ts';

const PLATE = { x0: 0, x1: 24, y0: 0, y1: 24 } as const;
const CRUST = hex('#988e7c');
const none: Field = () => 0;

/** The ridges on a plain plate, covered or buried as asked, and the length of all its cracks. */
function net(o: { taken?: Field; buried?: Field } = {}): { m: Mesh; all: number } {
  const out: { m: Mesh; all: number }[] = [];
  const flat = defineAsset({
    name: 'flat',
    budget: { triangles: [20000, 2000, 200] },
    kind: 'scene',
    build(ctx) {
      const lines = cracks(ctx.rng.fork('cracks'), PLATE);
      const all = lines.reduce((s, [a, b]) => s + dmath.hypot(b[0] - a[0], b[1] - a[1]), 0);
      const ground = { taken: none, buried: none, ...o };
      const m = ridges(ctx, { plate: PLATE, worn: none, crust: () => CRUST, ...ground });
      ctx.part('flat', m);
      out.push({ m, all });
    },
  });
  compile(flat, { lod: 0 });
  const [built] = out;
  if (!built) throw new Error('no ridges built');
  return built;
}

const luma = (c: ArrayLike<number>, i = 0): number =>
  0.2126 * (c[i] ?? 0) + 0.7152 * (c[i + 1] ?? 0) + 0.0722 * (c[i + 2] ?? 0);

/** Brightest ridge vertex against the crust it lies on. */
const contrast = (m: Mesh): number => {
  let top = 0;
  for (let i = 0; i < m.colors.length; i += 3) top = Math.max(top, luma(m.colors, i));
  return top / luma(CRUST);
};

describe('salt polygons', () => {
  it('sees the painted net: fresh white on old crust is far over the limit', () => {
    expect(luma(hex('#e9e3d4')) / luma(CRUST)).toBeGreaterThan(2);
  });

  it('ridges are a shade paler than their crust and low', () => {
    const { m } = net();
    expect(contrast(m)).toBeLessThanOrEqual(CREST + 1e-3);
    expect(CREST).toBeLessThan(1.15);
    const high = m.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...high)).toBeLessThan(0.06);
  });

  it('the net has holes: a fifth to two thirds of the cracks carry no ridge', () => {
    const { m, all } = net();
    let crest = 0;
    const at = (i: number): Vec3 => {
      const v = (m.indices[i] ?? 0) * 3;
      return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0];
    };
    // The crest's edges: both ends well off the ground, one per slope.
    for (let t = 0; t < m.indices.length; t += 3)
      for (const k of [0, 1, 2]) {
        const [a, b] = [at(t + k), at(t + ((k + 1) % 3))];
        if (a[2] > 0.008 && b[2] > 0.008) crest += dmath.hypot(b[0] - a[0], b[1] - a[1]) / 2;
      }
    expect(crest / all).toBeGreaterThan(0.33);
    expect(crest / all).toBeLessThan(0.8);
  });

  it('nothing stands under gravel or blown salt', () => {
    const half: Field = (p) => (p[0] > 12 ? 1 : 0);
    for (const { m } of [net({ taken: half }), net({ buried: half })]) {
      const high = m.positions.filter((_, i) => i % 3 === 0 && (m.positions[i + 2] ?? 0) > 0.008);
      expect(high.length).toBeGreaterThan(100);
      expect(Math.max(...high)).toBeLessThanOrEqual(12.25);
    }
  });
});
