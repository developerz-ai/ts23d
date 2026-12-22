import { describe, expect, it } from 'bun:test';
import { createRng, dmath, type Mesh, sdf, type Vec3 } from '@developerz.ai/ts23d';
import {
  band,
  closest,
  distTo,
  type NodeGrid,
  propagate,
  trianglesOf,
  W,
} from './mesh-distance.ts';

const rng = createRng(11);
/** Loose triangles of every size: slivers, a huge flat one, doubled ones (ties). */
const soup: Mesh = (() => {
  const P: number[] = [];
  for (let t = 0; t < 60; t++) {
    const c = [0, 0, 0].map(() => rng.range(-0.05, 0.05));
    const r = t % 10 === 0 ? 0.0001 : t % 7 === 0 ? 0.08 : 0.012;
    for (let v = 0; v < 3; v++)
      for (let k = 0; k < 3; k++) P.push((c[k] ?? 0) + rng.range(-r, r) * (t % 9 === 0 ? k : 1));
  }
  P.push(...P.slice(0, 90)); // ten of them twice
  const n = P.length / 3;
  return {
    positions: Float32Array.from(P),
    normals: new Float32Array(P.length),
    uvs: new Float32Array(n * 2),
    colors: new Float32Array(P.length),
    indices: Uint32Array.from({ length: n }, (_, i) => i),
  };
})();
const ball: Mesh = sdf({
  field: (p) => dmath.hypot(p[0], p[1], p[2]) - 0.04,
  bounds: [
    [-0.05, -0.05, -0.05],
    [0.05, 0.05, 0.05],
  ],
  resolution: 0.015,
  color: () => [1, 1, 1],
});
const grid: NodeGrid = { origin: [-0.075, -0.075, -0.075], cell: 0.0107, n: [15, 14, 16] };
const node = (at: number): Vec3 => {
  const [nx, ny] = grid.n;
  const k = Math.floor(at / (nx * ny));
  const j = Math.floor((at - k * nx * ny) / nx);
  const i = at - (k * ny + j) * nx;
  const [x, y, z] = grid.origin;
  return [x + i * grid.cell, y + j * grid.cell, z + k * grid.cell];
};

/** The distance through `closest`'s weights, as the band read it before `dist`. */
function plain(m: Mesh, t: number, [x, y, z]: Vec3): number {
  const v = [0, 1, 2].map((e) => (m.indices[t + e] ?? 0) * 3);
  const c = (e: number, k: number): number => m.positions[(v[e] ?? 0) + k] ?? 0;
  closest(x, y, z, c(0, 0), c(0, 1), c(0, 2), c(1, 0), c(1, 1), c(1, 2), c(2, 0), c(2, 1), c(2, 2));
  const [a = 0, b = 0, d = 0] = W;
  const at = (k: number): number => a * c(0, k) + b * c(1, k) + d * c(2, k);
  return dmath.hypot(x - at(0), y - at(1), z - at(2));
}

const all = (m: Mesh): Int32Array => new Int32Array(m.indices.length / 3).map((_, i) => i * 3);

describe('mesh distance', () => {
  for (const [name, m] of [
    ['a soup of slivers, big flats and doubles', soup],
    ['a ball', ball],
  ] as const) {
    it(`${name}: the band is every node against every triangle in turn, to the bit`, () => {
      const reach = 0.03;
      const got = band(trianglesOf(m.positions, m.indices), all(m), grid, reach);
      const val = new Float32Array(got.val.length).fill(Number.POSITIVE_INFINITY);
      const tri = new Int32Array(got.tri.length).fill(-1);
      for (let at = 0; at < val.length; at++)
        for (const t of all(m)) {
          const d = plain(m, t, node(at));
          if (d <= reach && d < (val[at] ?? 0)) {
            val[at] = d;
            tri[at] = t;
          }
        }
      expect(tri.filter((t) => t >= 0).length).toBeGreaterThan(500);
      expect(got.val).toEqual(val);
      expect(got.tri).toEqual(tri);
    });
  }

  it('of a triangle listed twice the first is kept, unless its distance rounds up to a float', () => {
    const one = [0, 0, 0, 1, 0, 0, 0, 1, 0];
    const G = trianglesOf(
      Float32Array.from([...one, ...one]),
      Uint32Array.from([0, 1, 2, 3, 4, 5]),
    );
    const kept = (origin: Vec3): number | undefined =>
      band(G, Int32Array.of(0, 3), { origin, cell: 1, n: [1, 1, 1] }, 3).tri[0];
    expect(kept([0, 0, -1])).toBe(0);
    expect(Math.fround(Math.sqrt(2))).toBeLessThan(Math.sqrt(2));
    expect(kept([-1, -1, 0])).toBe(0);
    expect(Math.fround(Math.sqrt(5))).toBeGreaterThan(Math.sqrt(5));
    expect(kept([-1, -2, 0])).toBe(3);
  });

  it('distTo is the distance through the closest point’s weights', () => {
    for (let i = 0; i < 3000; i++) {
      const p: Vec3 = [rng.range(-0.1, 0.1), rng.range(-0.1, 0.1), rng.range(-0.1, 0.1)];
      const t = 3 * rng.int(0, soup.indices.length / 3 - 1);
      expect(distTo(soup.positions, soup.indices, t, ...p)).toBeCloseTo(plain(soup, t, p), 12);
    }
  });

  it('propagate fills the grid outward: a ball’s distances stay within a cell of the true ones', () => {
    const G = trianglesOf(ball.positions, ball.indices);
    const { val, tri } = band(G, all(ball), grid, 0.015);
    const cutoff = 0.06;
    propagate(val, tri, grid, G, cutoff);
    for (let at = 0; at < val.length; at++) {
      const p = node(at);
      const true_ = Math.min(...Array.from(all(ball), (t) => plain(ball, t, p)));
      const v = val[at] ?? Number.NaN;
      if (true_ >= cutoff) expect(v).toBe(Math.fround(cutoff));
      else {
        expect(v).toBeGreaterThan(true_ - 1e-6); // a distance to some triangle: never short
        expect(v).toBeLessThan(true_ + grid.cell);
      }
    }
  });
});
