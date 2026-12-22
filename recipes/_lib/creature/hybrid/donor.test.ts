// The search for the skin a healed place copies finds what a plain look at every texel finds.

import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { donors } from './donor.ts';
import { each } from './paint.ts';
import { point, type Surface, surfaceOf } from './surface.ts';

const SIZE = 96;
/** A hide bent over 25 cm like a flank; `charts` lays it that many times side by side in the map. */
function flank(charts: number): Mesh {
  const [positions, uvs, indices]: [number[], number[], number[]] = [[], [], []];
  const N = 12;
  for (let c = 0; c < charts; c++)
    for (let i = 0; i <= N; i++)
      for (const z of [0, 0.25]) {
        const a = (i / N) * 2;
        positions.push(0.12 * dmath.cos(a), 0.12 * dmath.sin(a), z);
        uvs.push((c + 0.1 + (0.8 * i) / N) / charts, 0.9 - z * 3.2);
        const v = positions.length / 3 - 1;
        if (i < N && z === 0) indices.push(v, v + 2, v + 3, v, v + 3, v + 1);
      }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(positions.length).fill(0.577),
    uvs: new Float32Array(uvs),
    colors: new Float32Array(positions.length).fill(1),
    indices: new Uint32Array(indices),
  };
}

/** The texels of a band round the hide's middle, marked. */
function band(s: Surface): { texels: number[]; skip: Uint8Array } {
  const texels: number[] = [];
  const skip = new Uint8Array(s.tri.length);
  each(s, (t, p) => {
    if (Math.abs(p[2] - 0.12) > 0.02) return;
    texels.push(t);
    skip[t] = 1;
  });
  return { texels, skip };
}
const squared = (a: Vec3, b: Vec3): number =>
  (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]);

describe('donors', () => {
  it('finds nothing where every step leads off the skin', () => {
    const s = surfaceOf(flank(1), SIZE);
    const { texels, skip } = band(s);
    expect(texels.length).toBeGreaterThan(200);
    expect(new Set(donors(s, texels, skip, [[2, 0, 0]]))).toEqual(new Set([-1]));
    expect(donors(s, [], skip, [[0, 0, 0.05]])).toHaveLength(0);
  });

  it('copies nothing where no step is given, and leaves the maps as they are', () => {
    const s = surfaceOf(flank(1), SIZE);
    const { texels, skip } = band(s);
    expect(donors(s, texels, skip, [])).toEqual(new Int32Array(texels.length).fill(-1));
  });

  it('looks only where there is skin, however far apart its steps lead', () => {
    const s = surfaceOf(flank(1), SIZE);
    const { texels, skip } = band(s);
    const near = donors(s, texels.slice(0, 1), skip, [[0, 0, 0]]);
    const far: Vec3 = [1000, 1000, 0];
    expect(donors(s, texels.slice(0, 1), skip, [[0, 0, 0], far])).toEqual(near);
    expect(near[0]).toBeGreaterThanOrEqual(0);
  });

  it('reaches as far to every side: six whole cells past the one a step leads to', () => {
    // Two patches of a sheet, the second 6.7 cm further on: over six centimetres, in the sixth cell.
    const patch = (x: number, u: number) => ({
      at: [x, 0, 0, x + 0.0005, 0, 0, x + 0.0005, 0, 0.0005, x, 0, 0.0005],
      uv: [u, 0.6, u + 0.02, 0.6, u + 0.02, 0.58, u, 0.58],
    });
    const two = [patch(0.001, 0.2), patch(0.068, 0.7)];
    const s = surfaceOf(
      {
        positions: new Float32Array(two.flatMap(({ at }) => at)),
        normals: new Float32Array(24).fill(1),
        uvs: new Float32Array(two.flatMap(({ uv }) => uv)),
        colors: new Float32Array(24).fill(1),
        indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]),
      },
      SIZE,
    );
    const skip = new Uint8Array(s.tri.length);
    const texels: number[] = [];
    each(s, (t, p) => {
      if (p[0] > 0.03) return;
      texels.push(t);
      skip[t] = 1;
    });
    expect(texels.length).toBeGreaterThan(0);
    for (const t of donors(s, texels, skip, [[0, 0, 0]]))
      expect(point(s, Math.max(t, 0))[0]).toBeCloseTo(0.068, 2);
  });

  it('takes the nearest whole texel of all, whether a step lands or stops short of the skin', () => {
    const s = surfaceOf(flank(1), SIZE);
    const { texels, skip } = band(s);
    for (const step of [
      [0, 0, 0.05],
      [0.03, 0.02, 0],
    ] as const) {
      const found = donors(s, texels, skip, [step]);
      for (const [n, t] of texels.entries()) {
        const p = point(s, t);
        const at: Vec3 = [p[0] + step[0], p[1] + step[1], p[2] + step[2]];
        let least = Number.POSITIVE_INFINITY;
        each(s, (o, q) => {
          if (skip[o] !== 1) least = Math.min(least, squared(q, at));
        });
        expect(squared(point(s, found[n] ?? 0), at)).toBe(least);
      }
    }
  });

  it('of two texels as near takes the one in the place’s own centimetre, on either side', () => {
    // Texels 2^-9 m apart: every place is exact, and so are the distances to both neighbours.
    const s = surfaceOf(
      {
        positions: new Float32Array([0, 0, 0, 0.25, 0, 0, 0.25, 0, 0.25, 0, 0, 0.25]),
        normals: new Float32Array(12).fill(1),
        uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
        colors: new Float32Array(12).fill(1),
        indices: new Uint32Array([0, 2, 1, 0, 3, 2]),
      },
      128,
    );
    const middle = 128 * 64;
    // Column 4 lies at 8.8 mm, column 5 at 10.7 mm: the first centimetre ends between them.
    for (const [column, taken] of [
      [4, 3],
      [5, 6],
    ] as const) {
      const skip = Uint8Array.from(s.tri, (_, t) => (t % 128 === column ? 1 : 0));
      expect(donors(s, [middle + column], skip, [[0, 0, 0]])).toEqual(
        Int32Array.of(middle + taken),
      );
    }
  });

  it('of texels at one place takes the first in the map', () => {
    const s = surfaceOf(flank(2), SIZE * 2);
    const { texels, skip } = band(s);
    const found = donors(s, texels, skip, [[0, 0, 0.05]]);
    const first = new Map<string, number>();
    each(s, (t, p) => {
      if (skip[t] !== 1 && !first.has(p.join())) first.set(p.join(), t);
    });
    // Both charts show each place, and padding shows some of them again.
    for (const t of found) expect(t).toBe(first.get(point(s, t).join()) ?? -1);
  });
});
