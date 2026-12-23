// The beds on the far tile. Failure first: a red bed forty metres thick was averaged into the pale rock
// over sixty metres of ground, and where the near mountain has its red band the far one was grey.

import { describe, expect, it } from 'bun:test';
import { type Asset, hex, type Lod, type Mesh } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { markerBed } from './far-beds.ts';
import { DOLOMITE, GNEISS, LIMESTONE } from './geology.ts';
import { mountain_range, mountain_range_b } from './mountain_range.ts';

function terrain(asset: Asset, lod: Lod): Mesh {
  const m = compiled(asset, lod).parts.find((p) => p.name === 'terrain')?.mesh;
  if (!m) throw new Error('no terrain part');
  return m;
}
const red = (m: Mesh, v: number): number =>
  (m.colors[v * 3] ?? 0) / Math.max(1e-6, m.colors[v * 3 + 1] ?? 0);

/** How red a tile is at (x, y), seen from above: red over green, 1 for grey. */
function redAt(m: Mesh): (x: number, y: number) => number {
  const tris: (readonly [number, number, number])[] = [];
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0] as const;
    if (v.every((k) => Math.abs(m.normals[k * 3 + 2] ?? 0) > 0.05)) tris.push(v);
  }
  const at = (v: number, c: number): number => m.positions[v * 3 + c] ?? 0;
  return (x, y) => {
    for (const [a, b, c] of tris) {
      const area = (p: number, q: number): number =>
        (at(p, 0) - x) * (at(q, 1) - y) - (at(q, 0) - x) * (at(p, 1) - y);
      const [u, v, w] = [area(b, c), area(c, a), area(a, b)];
      if (u < 0 || v < 0 || w < 0 || u + v + w === 0) continue;
      return (u * red(m, a) + v * red(m, b) + w * red(m, c)) / (u + v + w);
    }
    throw new Error(`no ground at (${x}, ${y})`);
  };
}

describe('the far beds', () => {
  for (const [asset, band] of [
    [mountain_range, 1.3],
    [mountain_range_b, 1.3],
  ] as const)
    it(`${asset.name}: the red rock is red from afar, and no more of the mountain is`, () => {
      const [near, far] = [terrain(asset, 0), terrain(asset, 2)];
      const reds = (m: Mesh, cells: number): number[] =>
        Array.from({ length: (cells + 1) * (cells + 1) }, (_, v) => v).filter(
          (v) => red(m, v) > band,
        );
      const there = reds(near, 240);
      expect(there.length).toBeGreaterThan(300);
      const look = redAt(far);
      const same = there.filter(
        (v) => look(near.positions[v * 3] ?? 0, near.positions[v * 3 + 1] ?? 0) > 1.16,
      );
      expect(same.length / there.length).toBeGreaterThan(0.7);
      const share = reds(far, 32).length / (33 * 33) / (there.length / (241 * 241));
      expect(share).toBeLessThan(2);
    }, 120_000);

  it('leaves the border where the walls stand on it', () => {
    const m = terrain(mountain_range, 2);
    for (let i = 0; i <= 32; i++)
      for (const v of [i, i * 33, i * 33 + 32, 32 * 33 + i]) {
        const [x, y] = [m.positions[v * 3] ?? 0, m.positions[v * 3 + 1] ?? 0];
        expect(Math.max(Math.abs(x), Math.abs(y))).toBe(1000);
        expect([x, y].every((c) => Math.abs(c / 62.5 - Math.round(c / 62.5)) < 1e-3)).toBe(true);
      }
  });
});

describe('markerBed', () => {
  it('is the thin bed that stands out from its neighbours, and none where every bed is thick', () => {
    const of = (r: typeof LIMESTONE): number => r.units[markerBed(r.units)]?.thickness ?? 0;
    expect([LIMESTONE, DOLOMITE, GNEISS].map(of)).toEqual([40, 38, 70]);
    const thick = { thickness: 200, color: hex('#aa3322'), stand: 1 };
    expect(markerBed([thick, { ...thick, color: hex('#888888') }])).toBe(-1);
  });
});
