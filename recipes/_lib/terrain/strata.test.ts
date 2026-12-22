// The cut sides of a terrain tile. Failure first: one texture row stretched over a 1,000 m wall
// (32 texels, blurred brown: varnished wood); a border under the block's base; a contact line that
// leaves a gap in the wall.

import { describe, expect, it } from 'bun:test';
import { dmath, heightfield, hex, type Mesh, stripRect } from '@developerz.ai/ts23d';
import { TERRAIN_BEDS, WALL_ROW } from './materials.ts';
import { cutBlock, type Geology, unitAt } from './strata.ts';

const RED = hex('#aa3322');
const GREY = hex('#888888');
const rock: Geology = {
  base: 0,
  units: [
    { thickness: 90, color: RED, stand: 1 },
    { thickness: 60, color: GREY, stand: 1 },
  ],
  foot: (x) => 0.1 * x + 30 * dmath.sin(x / 200),
  soil: () => 8,
  soilColor: [0.2, 0.1, 0.05],
  bedrock: (x) => (Math.abs(x) < 200 ? 60 : Infinity),
  fillColor: [0.5, 0.45, 0.3],
};
const N = 32;
const surface = (lift = 300): Mesh =>
  heightfield({
    rect: [-1000, -1000, 1000, 1000],
    cells: [N, N],
    height: (x, y) => lift + 120 * dmath.sin(x / 130) + 60 * dmath.cos(y / 90),
    color: [0.5, 0.5, 0.5],
  });
/** The wall triangles of the south cut (normal −Y), as vertex indices. */
const south = (m: Mesh): number[][] => {
  const out: number[][] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    if (v.every((k) => (m.normals[k * 3 + 1] ?? 0) === -1)) out.push(v);
  }
  return out;
};

describe('cutBlock', () => {
  const s = surface();
  const m = cutBlock(s, [N, N], rock, { stride: 4 });

  it('refuses a border that dips to the base, and a stride that skips the corner', () => {
    expect(() => cutBlock(surface(100), [N, N], rock, { stride: 4 })).toThrow(/not above the base/);
    expect(() => cutBlock(s, [N, N], rock, { stride: 5 })).toThrow(/does not divide/);
  });

  it('draws rock at true scale: a texture row never stands for more than WALL_ROW metres', () => {
    const r = stripRect(TERRAIN_BEDS);
    let seen = 0;
    for (const v of south(m)) {
      const inBeds = v.every((k) => {
        const f = ((m.uvs[k * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0);
        return f >= 0 && f <= 1;
      });
      if (!inBeds) continue;
      const [lo, hi] = [Math.min(...v.map((k) => m.positions[k * 3 + 2] ?? 0)), 0];
      for (const k of v) {
        const dz = (m.positions[k * 3 + 2] ?? 0) - lo + hi;
        if (dz < 1) continue;
        const base = v.find((q) => m.positions[q * 3] === m.positions[k * 3] && q !== k);
        if (base === undefined) continue;
        const dv = Math.abs((m.uvs[k * 2 + 1] ?? 0) - (m.uvs[base * 2 + 1] ?? 0)) / (r.v1 - r.v0);
        const rise = Math.abs((m.positions[k * 3 + 2] ?? 0) - (m.positions[base * 3 + 2] ?? 0));
        expect(rise / dv).toBeCloseTo(WALL_ROW, 0);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('covers each wall exactly once: no gap at a contact, no overlap', () => {
    let area = 0;
    for (const [a, b, c] of south(m)) {
      const p = (k: number | undefined): [number, number] => [
        m.positions[(k ?? 0) * 3] ?? 0,
        m.positions[(k ?? 0) * 3 + 2] ?? 0,
      ];
      const [A, B, C] = [p(a), p(b), p(c)];
      // Counter-clockwise seen from outside, so every signed area is positive.
      const twice = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      expect(twice).toBeGreaterThan(-0.5);
      area += twice / 2;
    }
    let under = 0;
    for (let i = 0; i < N; i++)
      under += (((s.positions[i * 3 + 2] ?? 0) + (s.positions[i * 3 + 5] ?? 0)) / 2) * (2000 / N);
    expect(area / under).toBeCloseTo(1, 4);
  });

  it("tops the wall with the surface's own border points", () => {
    const top = new Map<number, number>();
    for (const v of south(m))
      for (const k of v) {
        const x = m.positions[k * 3] ?? 0;
        top.set(x, Math.max(top.get(x) ?? -Infinity, m.positions[k * 3 + 2] ?? 0));
      }
    expect(top.size).toBe(N + 1);
    for (let i = 0; i <= N; i++)
      expect(top.get(s.positions[i * 3] ?? 0)).toBe(s.positions[i * 3 + 2] ?? 0);
  });
});

describe('unitAt', () => {
  it('names the unit at a height, and repeats the stack above and below', () => {
    expect(unitAt(rock.units, 10).color).toBe(RED);
    expect(unitAt(rock.units, 100).color).toBe(GREY);
    expect(unitAt(rock.units, 160).color).toBe(RED);
    expect(unitAt(rock.units, -10).color).toBe(GREY);
  });
});
