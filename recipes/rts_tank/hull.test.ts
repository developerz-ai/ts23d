// A welded hull has no knife edges. Failure first: a bare prism, whose deck met its sides in one sharp
// line that caught no light, and whose glacis ran out into a 25-degree blade over the tracks.

import { describe, expect, it } from 'bun:test';
import { type Mesh, merge, prism, type Vec2 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { rts_tank } from './rts_tank.ts';

const SIDE = 1.4;

/** Area of the faces that lean outwards over the hull's long edges: neither deck nor side. */
function bevel(m: Mesh): number {
  let area = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const p = [0, 1, 2].map((k) => {
      const v = (m.indices[t + k] ?? 0) * 3;
      return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0] as const;
    });
    const [a, b, c] = p;
    if (!a || !b || !c || p.some((q) => Math.abs(q[1]) < SIDE)) continue;
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const l = Math.sqrt(n.reduce((s, x) => s + x * x, 0));
    const out = Math.abs(n[1] ?? 0) / l;
    if (out > 0.4 && out < 0.9) area += l / 2;
  }
  return area;
}

/** How far the hull's foremost point is below the glacis line's end: the height of its blunt nose. */
function nose(m: Mesh): number {
  let front = -9;
  for (let v = 0; v < m.positions.length; v += 3) front = Math.max(front, m.positions[v] ?? 0);
  let [lo, hi] = [9, -9];
  for (let v = 0; v < m.positions.length; v += 3)
    if ((m.positions[v] ?? 0) > front - 1e-4) {
      lo = Math.min(lo, m.positions[v + 2] ?? 0);
      hi = Math.max(hi, m.positions[v + 2] ?? 0);
    }
  return hi - lo;
}

/** Whether the first face met going straight up at (`x`, `y`) looks down, by its winding. */
function facesDown(m: Mesh, x: number, y: number): boolean {
  let [low, down] = [Infinity, false];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const v = (m.indices[t + k] ?? 0) * 3;
      return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0] as const;
    });
    if (!a || !b || !c) continue;
    const twice = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(twice) < 1e-9) continue;
    const u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / twice;
    const v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / twice;
    if (u < 0 || v < 0 || u + v > 1) continue;
    const z = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v;
    if (z < low) [low, down] = [z, twice < 0];
  }
  return down;
}

const hull = (lod: 0 | 1 | 2): Mesh => {
  const m = compiled(rts_tank, lod).parts.find((p) => p.name === 'hull')?.mesh;
  if (!m) throw new Error('no hull');
  return m;
};

describe('the hull', () => {
  it('sees a bare prism as all edge', () => {
    const profile: readonly Vec2[] = [
      [2.62, 0.93],
      [1.55, 1.42],
      [-2.3, 1.42],
      [-2.62, 0.93],
    ];
    const bare = prism({ profile, depth: 2.97, plane: 'xz', color: [1, 1, 1] });
    expect(bevel(bare)).toBe(0);
    expect(nose(bare)).toBe(0);
  });
  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: a bevel along the deck and the glacis on both sides, and a blunt nose`, () => {
      // Five metres of edge a side, four centimetres of bevel.
      expect(bevel(hull(lod))).toBeGreaterThan(2 * 5 * 0.04);
      expect(nose(hull(lod))).toBeGreaterThan(0.03);
    });

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: is closed underneath between the tracks, up to the nose and the tail`, () => {
      // The belly ended 2 cm short of the nose: from below one looked up into the empty hull.
      const m = hull(lod);
      const open: string[] = [];
      // Finely at both ends, where the two halves of the hull meet.
      const ends = Array.from({ length: 12 }, (_, i) => 0.0025 + i * 0.005);
      const stations = [
        ...ends.map((d) => 2.48 - d),
        ...ends.map((d) => d - 2.62),
        ...[-2, -1, 0, 1, 2],
      ];
      for (const y of [0.013, 0.41, 0.93])
        for (const x of stations) if (!facesDown(m, x, y)) open.push(`x ${x.toFixed(4)}, y ${y}`);
      expect(open).toEqual([]);
    });

  for (const lod of [0, 1, 2] as const)
    it(`LOD${lod}: is closed under the fenders, over the tracks`, () => {
      // Far, one looked up past the tracks into the empty upper hull.
      const { parts } = compiled(rts_tank, lod);
      const m = merge(
        ['hull', 'hull_kit', 'fender_soles'].flatMap(
          (n) => parts.find((p) => p.name === n)?.mesh ?? [],
        ),
      );
      const open: string[] = [];
      for (const y of [1.02, 1.2, 1.44, -1.02, -1.2, -1.44])
        for (const x of [-2.5, -2.2, -1, 0.1, 1.3, 2.4])
          if (!facesDown(m, x, y)) open.push(`x ${x}, y ${y}`);
      expect(open).toEqual([]);
    });
});
