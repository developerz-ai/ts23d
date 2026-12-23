// The built tile. Failure first: the mesh's boundary must be the field itself at every LOD (an edge
// eased or lowered toward the floor leaves a notch wherever two tiles meet) but for the river's bed,
// the walls' top must be the surface's own border row (no seam, no saw-tooth of its own), and the
// far LOD stays in the terrain band.

import { describe, expect, it } from 'bun:test';
import {
  type Asset,
  createRng,
  type Lod,
  type Mesh,
  sampler,
  type Vec3,
} from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { pieceSizes } from '../_lib/terrain/pieces.ts';
import { meadowLost, woodedShare } from '../_lib/terrain/woods.ts';
import { FLOOR, RECT, tileField, valleyFrame } from './field.ts';
import {
  mountain_range,
  mountain_range_b,
  mountain_range_c,
  mountainRange,
  VARIANTS,
} from './mountain_range.ts';

const across = valleyFrame(createRng(VARIANTS.mountain_range.seed), {
  ...mountainRange.defaults,
  ...VARIANTS.mountain_range.params,
});
const field = sampler(
  tileField(createRng(VARIANTS.mountain_range.seed), {
    ...mountainRange.defaults,
    ...VARIANTS.mountain_range.params,
  }),
);
const SIDE = 0.05;
const onCut = (x: number, y: number): boolean =>
  Math.abs(Math.abs(x) - RECT[2]) < 1e-3 || Math.abs(Math.abs(y) - RECT[3]) < 1e-3;
/** Plan position to the centimetre: the skirt and surface rows are matched on it. */
const key = (x: number, y: number): string => `${Math.round(x * 100)},${Math.round(y * 100)}`;

/** The surface's border vertices and the walls' top vertices, keyed by plan position. */
function edges(m: Mesh): { surface: Map<string, Vec3>; skirt: Map<string, Vec3> } {
  const surface = new Map<string, Vec3>();
  const skirt = new Map<string, Vec3>();
  for (let i = 0; i < m.positions.length / 3; i++) {
    const [x, y, z] = [
      m.positions[i * 3] ?? 0,
      m.positions[i * 3 + 1] ?? 0,
      m.positions[i * 3 + 2] ?? 0,
    ];
    if (!onCut(x, y)) continue;
    if (Math.abs(m.normals[i * 3 + 2] ?? 0) >= SIDE) surface.set(key(x, y), [x, y, z]);
    else if (z > (skirt.get(key(x, y))?.[2] ?? 1e-3)) skirt.set(key(x, y), [x, y, z]);
  }
  return { surface, skirt };
}

describe.each([0, 1, 2] as Lod[])('mountain_range LOD%i', (lod) => {
  const c = compiled(mountain_range, lod);
  const terrain = c.parts.find((p) => p.name === 'terrain')?.mesh;
  if (!terrain) throw new Error('no terrain part');
  const { surface, skirt } = edges(terrain);
  const cells = [240, 120, 32][lod] ?? 0;

  it('has the boundary of the untouched field (neighbour tiles meet flush)', () => {
    expect(surface.size).toBe(4 * cells);
    // Float32 positions: within a few ulps of the field's height at that very point. On the valley
    // floor the river's bed is cut into it, never raised.
    let bed = 0;
    for (const [x, y, z] of surface.values()) {
      if (z < field(x, y) - 2e-4) {
        expect(Math.abs(across(x, y)[1])).toBeLessThan(FLOOR + 40);
        bed++;
      } else expect(z - field(x, y)).toBeLessThan(2e-4);
    }
    expect(bed).toBeLessThan(0.1 * surface.size);
  });
  it("tops the skirt with the surface's own border row", () => {
    for (const [k, p] of surface) expect(skirt.get(k)).toEqual(p);
    // Between two points of the row a rock contact may end, down where the soil does.
    for (const [k, [x, y, z]] of skirt)
      if (!surface.has(k)) expect(z).toBeLessThan(field(x, y) - 0.5);
  });
  it('stays in its triangle budget', () => {
    const tris = c.parts.reduce((s, p) => s + (p.mesh ? p.mesh.indices.length / 3 : 0), 0);
    expect(tris).toBeLessThanOrEqual([140000, 40000, 4000][lod] ?? 0);
  });
});

describe('mountain_range far snow', () => {
  // Failure first: averaged over the ground a far vertex stands for, snow was half grey wherever
  // its edge crossed a 59 m cell, and the snowfields turned to fog. Far, about as much ground is
  // white as near, and little of it is in between.
  const lumas = (asset: Asset, lod: Lod): number[] => {
    const m = compiled(asset, lod).parts.find((p) => p.name === 'terrain')?.mesh;
    if (!m) throw new Error('no terrain part');
    const n = [240, 120, 32][lod] ?? 0;
    return Array.from({ length: (n + 1) * (n + 1) }, (_, k) => {
      const [r, g, b] = [m.colors[k * 3] ?? 0, m.colors[k * 3 + 1] ?? 0, m.colors[k * 3 + 2] ?? 0];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    });
  };
  const share = (l: readonly number[], lo: number, hi: number): number =>
    l.filter((v) => v >= lo && v < hi).length / l.length;
  for (const asset of [mountain_range, mountain_range_b, mountain_range_c])
    it(`${asset.name}: the snowfields keep their size and their edge at LOD2`, () => {
      const [near, far] = [lumas(asset, 0), lumas(asset, 2)];
      const white = share(near, 0.75, 2);
      expect(white).toBeGreaterThan(0.004);
      expect(share(far, 0.75, 2)).toBeGreaterThan(0.6 * white);
      expect(share(far, 0.75, 2)).toBeLessThan(1.4 * white);
      expect(share(far, 0.6, 0.75)).toBeLessThan(0.6 * share(far, 0.75, 2));
    }, 120_000);
});

describe('mountain_range snow', () => {
  // Failure first: a snowfield was one white, a hole in the picture.
  for (const asset of [mountain_range, mountain_range_b, mountain_range_c])
    it(`${asset.name}: is white in the sun and blue in its hollows, near and far`, () => {
      for (const lod of [0, 2] as const) {
        const m = compiled(asset, lod).parts.find((p) => p.name === 'terrain')?.mesh;
        if (!m) throw new Error('no terrain part');
        const n = [240, 120, 32][lod] ?? 0;
        const blue: number[] = [];
        for (let k = 0; k < (n + 1) * (n + 1); k++) {
          const [r, g, b] = [0, 1, 2].map((c) => m.colors[k * 3 + c] ?? 0) as [
            number,
            number,
            number,
          ];
          if (0.2126 * r + 0.7152 * g + 0.0722 * b >= 0.75) blue.push(b - r);
        }
        blue.sort((a, b) => a - b);
        const at = (q: number): number => blue[Math.floor(q * (blue.length - 1))] ?? 0;
        expect(at(0.9) - at(0.1)).toBeGreaterThan(0.1);
      }
    }, 120_000);
});

describe('mountain_range far forest', () => {
  // Failure first: 120 spires 30 m wide covered a twentieth of the woods, dots on bare ground.
  const forest = (asset: Asset, lod: Lod): Mesh => {
    const m = compiled(asset, lod).parts.find((p) => p.name === 'forest')?.mesh;
    if (!m) throw new Error('no forest part');
    return m;
  };
  for (const asset of [mountain_range, mountain_range_b, mountain_range_c])
    it(`${asset.name}: LOD2 covers over half of what is wood near by`, () => {
      expect(woodedShare(forest(asset, 0), forest(asset, 2))).toBeGreaterThan(0.5);
    }, 120_000);
  // Failure first: the woods ran down to the water and over a third to a half of the open meadow along it.
  for (const asset of [mountain_range, mountain_range_b, mountain_range_c])
    it(`${asset.name}: LOD2 leaves the meadow along the river open`, () => {
      const river = compiled(asset, 1).parts.find((p) => p.name === 'river')?.mesh;
      if (!river) throw new Error('no river part');
      const { lost, open } = meadowLost(forest(asset, 0), forest(asset, 2), river);
      expect(open).toBeGreaterThan(30);
      expect(lost / open).toBeLessThan(0.2);
    }, 120_000);
  // Failure first: 165 broad stands were as many loose triangles, larger than a ridge.
  for (const asset of [mountain_range, mountain_range_b, mountain_range_c])
    it(`${asset.name}: the woods are a few continuous canopies at LOD2, no loose triangle`, () => {
      const pieces = pieceSizes(forest(asset, 2));
      expect(pieces.length).toBeLessThanOrEqual(20);
      expect(pieces.at(-1)).toBeGreaterThanOrEqual(8);
    }, 120_000);
});
