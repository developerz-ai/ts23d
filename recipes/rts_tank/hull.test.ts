// A welded hull has no knife edges. Failure first: a bare prism, whose deck met its sides in one sharp
// line that caught no light, and whose glacis ran out into a 25-degree blade over the tracks.

import { describe, expect, it } from 'bun:test';
import { compile, type Mesh, prism, type Vec2 } from '@developerz.ai/ts23d';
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

const hull = (lod: 0 | 1 | 2): Mesh => {
  const m = compile(rts_tank, { lod }).parts.find((p) => p.name === 'hull')?.mesh;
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
});
