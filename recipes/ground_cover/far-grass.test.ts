// Grass far off: as many blades, as thin, as the triangles allow. Failure first (D1425): LOD1 kept a third
// of the blades 2.4 times as wide, LOD2 a fifth or a quarter up to six times as wide, so the tuft became a
// handful of straps, and the heads of the culms fell apart into loose diamonds.
import { describe, expect, it } from 'bun:test';
import { dmath, type Mesh, stripRect, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { stripLeft } from '../_lib/trees/engine-mips.ts';
import { dot, sub } from './cards.ts';
import { grass_tuft, grass_tuft_dry, grass_tuft_seeding } from './ground_cover.ts';
import { PANICLE_CELL, SPRAY, SPRAY_CELLS, STEM_CELL, spray } from './spray.ts';

const TUFTS = [
  ['grass_tuft', grass_tuft, 96],
  ['grass_tuft_seeding', grass_tuft_seeding, 78],
  ['grass_tuft_dry', grass_tuft_dry, 80],
] as const;
const even = { fine: 0.5, broad: 0.5, cell: () => 0.5 };

interface Corner {
  readonly p: Vec3;
  readonly cell: number;
  readonly along: number;
}

const meshOf = (asset: typeof grass_tuft, lod: 1 | 2): Mesh => {
  const m = compiled(asset, lod).parts.find((p) => p.name === 'blades')?.mesh;
  if (!m) throw new Error('no blades');
  return m;
};

/** Every vertex of a far tuft, and where on its cell of the painted strip it lies. */
function corners(m: Mesh): Corner[] {
  const r = stripRect(SPRAY);
  return Array.from({ length: m.positions.length / 3 }, (_, v) => {
    const inRow = Math.floor(((m.uvs[v * 2 + 1] ?? 0) - r.v0) / (r.v1 - r.v0)) === 0;
    const u = (((m.uvs[v * 2] ?? 0) - r.u0) / (r.u1 - r.u0)) * SPRAY_CELLS;
    const cell = inRow ? Math.floor(u) : -1;
    const p: Vec3 = [
      m.positions[v * 3] ?? 0,
      m.positions[v * 3 + 1] ?? 0,
      m.positions[v * 3 + 2] ?? 0,
    ];
    return { p, cell, along: (u - cell - 0.004) / 0.992 };
  });
}

/** Lengths of the painted stretches across a cell, as shares of its width. */
function runs(cell: number, along: number): number[] {
  const N = 400;
  const out: number[] = [];
  let open = 0;
  for (let i = 0; i <= N; i++) {
    const on = i < N && spray(along, (i + 0.5) / N, even, cell).inside > 0;
    if (on) open++;
    else if (open > 0) {
      out.push(open / N);
      open = 0;
    }
  }
  return out;
}

/** The two ends of every cross-line of the cards of blades. */
const lines = (all: readonly Corner[]): (readonly [Corner, Corner])[] =>
  all.flatMap((a, i) => {
    const b = all[i + 1];
    const pair = b && a.cell >= 0 && a.cell < PANICLE_CELL && b.cell === a.cell;
    return pair && Math.abs(a.along - b.along) < 1e-4 ? [[a, b] as const] : [];
  });
const apart = (a: Vec3, b: Vec3): number => dmath.hypot(...sub(a, b));

describe.each(TUFTS)('%s far off', (_, asset, blades) => {
  it.each([
    [1, 0.6, 0.018],
    [2, 0.25, 0.035],
  ] as const)('is blades, not straps, at LOD%d', (lod, share, broad) => {
    const cards = lines(corners(meshOf(asset, lod)));
    // Counted where the blades of a card have parted and none has ended yet.
    const feet = cards.filter(([a]) => a.along < 1e-3);
    const shown = feet.reduce((n, [a]) => n + runs(a.cell, 0.5).length, 0);
    expect(shown).toBeGreaterThan(share * blades);
    const widest = Math.max(
      ...cards.map(([a, b]) => apart(a.p, b.p) * Math.max(0, ...runs(a.cell, a.along))),
    );
    expect(widest).toBeWithin(0.005, broad);
  });

  it('is not thinned away by the plain mips an engine builds', () => {
    for (const lod of [1, 2] as const) {
      const [half = 0, quarter = 0, eighth = 0] = stripLeft(compiled(asset, lod), 'blades');
      expect(Math.min(half, quarter), `LOD${lod}`).toBeGreaterThan(0.7);
      // Here a pixel is wider than 3 cm, and the plant is a dozen of them tall.
      expect(eighth, `LOD${lod}`).toBeGreaterThan(0.45);
    }
  });
});

describe('a far culm', () => {
  // The heads hung on the bent stem's path once, and far off the stem is one straight blade.
  it.each([1, 2] as const)('stands in the middle of its painted head at LOD%d', (lod) => {
    const all = corners(meshOf(grass_tuft_seeding, lod));
    const stems = all.flatMap((c, i) => {
      const [b, tip] = [all[i + 1], all[i + 2]];
      if (c.cell !== STEM_CELL || b?.cell !== STEM_CELL || tip?.cell !== STEM_CELL) return [];
      const foot: Vec3 = [(c.p[0] + b.p[0]) / 2, (c.p[1] + b.p[1]) / 2, (c.p[2] + b.p[2]) / 2];
      return tip.p[2] > 0.4 && c.p[2] < 0.05 ? [[foot, tip.p] as const] : [];
    });
    const heads = all.filter((c) => c.cell === PANICLE_CELL);
    expect(stems.length).toBe(6);
    expect(heads.length).toBe(lod === 1 ? 48 : 24);
    // A card's corners go round it: the lower two, then the upper two.
    for (let i = 0; i < heads.length; i += 2) {
      const [a, b] = [heads[i]?.p, heads[i + 1]?.p];
      if (!a || !b) continue;
      const mid: Vec3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const off = Math.min(
        ...stems.map(([foot, tip]) => {
          const [axis, to] = [sub(tip, foot), sub(mid, foot)];
          const s = dot(to, axis) / dot(axis, axis);
          return dmath.hypot(to[0] - s * axis[0], to[1] - s * axis[1], to[2] - s * axis[2]);
        }),
      );
      expect(off).toBeLessThan(0.002);
    }
  });
});
