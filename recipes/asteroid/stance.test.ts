// The rock keeps its height as it goes away, and every crystal on it is one. Failure first: a crater's rim and the
// growth of coarse cells made the far rock 0.7 m higher than the near one, and of some crystals no more than the
// tip came out, a thorn on bare rock beside the bunch.

import { describe, expect, it } from 'bun:test';
import { type Lod, type Mesh, triBvh, type Vec3, worldMeshes } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { asteroid, asteroid_b, asteroid_c } from './asteroid.ts';

const point = (m: Mesh, v: number): Vec3 => [
  m.positions[v * 3] ?? 0,
  m.positions[v * 3 + 1] ?? 0,
  m.positions[v * 3 + 2] ?? 0,
];

for (const a of [asteroid, asteroid_b, asteroid_c]) {
  const part = (lod: Lod, name: string): Mesh => {
    const m = new Map(worldMeshes(compiled(a, lod).parts)).get(name);
    if (!m) throw new Error(`no ${name}`);
    return m;
  };
  describe(a.name, () => {
    it('is as high from afar as up close, to a quarter of a metre', () => {
      const top = (lod: Lod): number => {
        const m = part(lod, 'rock');
        let z = -Infinity;
        for (let v = 0; v < m.positions.length / 3; v++) z = Math.max(z, point(m, v)[2]);
        return z;
      };
      expect(Math.abs(top(2) - top(0))).toBeLessThan(0.25);
    }, 120_000);

    it('grows no crystal of which only the tip shows', () => {
      const [m, rock] = [part(0, 'ore_crystals'), triBvh(part(0, 'rock'))];
      const key = (v: number): string =>
        point(m, v)
          .map((c) => Math.round(c * 1e4))
          .join();
      // Crystals stand in one another but share no corner: each is what its triangles join.
      const root = new Map<string, string>();
      const of = (k: string): string => {
        let at = k;
        while ((root.get(at) ?? at) !== at) at = root.get(at) ?? at;
        return at;
      };
      for (let t = 0; t < m.indices.length; t += 3)
        for (const k of [1, 2])
          root.set(of(key(m.indices[t + k] ?? 0)), of(key(m.indices[t] ?? 0)));
      const clear = new Map<string, number>();
      for (let v = 0; v < m.positions.length / 3; v++) {
        const p = point(m, v);
        const off = rock.winding(p) < 0.5 ? rock.distance(p) : 0;
        const id = of(key(v));
        clear.set(id, Math.max(clear.get(id) ?? 0, off));
      }
      expect(clear.size).toBeGreaterThan(24);
      expect(Math.min(...clear.values())).toBeGreaterThan(0.18);
    }, 120_000);
  });
}
