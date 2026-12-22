// Ground cover is scattered by the hundred, so what must hold is what a player catches: no plant off
// the ground at any LOD, no LOD that changes the plant's size, leaves lit on the side he sees, and
// variants that are not copies of each other.

import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  compile,
  type Mesh,
  merge,
  runQa,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import {
  assertConnected,
  assertDeterministic,
  assertLodSilhouette,
} from '@developerz.ai/ts23d/testing';
import { Cards, cross, dot, fitOf, fitted, sub } from './cards.ts';
import * as plants from './ground_cover.ts';
import { BLADE, FROND, FROND_CELLS, frond, frondOutline } from './strips.ts';

const all = Object.values(plants);
const LODS = [0, 1, 2] as const;
const meshOf = (a: (typeof all)[number], lod: 0 | 1 | 2): Mesh =>
  merge(compile(a, { lod }).parts.flatMap((p) => (p.mesh ? [p.mesh] : [])));
const uv = (x: number, y: number): readonly [number, number] => [x, y];
const white: Vec3 = [1, 1, 1];

/** Triangles whose winding disagrees with their vertices' normals. */
function backwards(m: Mesh): number {
  const v = (a: Float32Array, i: number): Vec3 => [
    a[i * 3] ?? 0,
    a[i * 3 + 1] ?? 0,
    a[i * 3 + 2] ?? 0,
  ];
  let bad = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [m.indices[t] ?? 0, m.indices[t + 1] ?? 0, m.indices[t + 2] ?? 0];
    const p = v(m.positions, a);
    const face = cross(sub(v(m.positions, b), p), sub(v(m.positions, c), p));
    const n = [a, b, c].map((i) => v(m.normals, i));
    if (n.reduce((s, q) => s + dot(q, face), 0) < 0) bad++;
  }
  return bad;
}

describe('cards', () => {
  it('winds a leaf to its normals whichever way round it is drawn', () => {
    for (const flip of [1, -1])
      for (const at of [0.3, -0.3]) {
        const c = new Cards(0.35);
        c.kite([at, 0, 0], [at, 0, 0.1], [at * 1.4, 0, 0.2], [0, 0.02 * flip, 0], uv, white);
        c.blade(
          [
            { at: [at, 0, 0], across: [0, flip, 0], width: 0.01, along: 0 },
            { at: [at * 1.2, 0, 0.1], across: [0, flip, 0], width: 0.01, along: 0.5 },
            { at: [at * 1.8, 0, 0.12], across: [0, flip, 0], width: 0, along: 1 },
          ],
          uv,
          () => white,
        );
        const m = c.build(BLADE);
        expect(m.indices.length / 3).toBe(5);
        expect(backwards(m)).toBe(0);
      }
  });

  it('turns every leaf front out of the plant, on both sides of it', () => {
    for (const at of [0.3, -0.3]) {
      const c = new Cards(0);
      c.kite([at, 0, 0], [at, 0, 0.1], [at, 0, 0.2], [0, 0.02, 0], uv, white);
      expect(Math.sign(c.build(BLADE).normals[0] ?? 0)).toBe(Math.sign(at));
    }
  });

  const hung = (): Mesh => {
    const c = new Cards(0.3);
    c.kite([0, -0.1, 0.4], [0.1, 0, 0.5], [0, 0.1, 0.7], [0.1, 0, 0], uv, white);
    return c.build(BLADE);
  };

  it('refuses to stretch a plant onto a size it did not grow to', () => {
    expect(() => fitOf([hung()], [0.2, 0.2, 0.5])).toThrow('declares 0.2 × 0.2 × 0.5 m');
  });

  it('brings a plant that hangs in the air down to the ground at its published size', () => {
    const raw = hung();
    const b = boundsOf(fitted(raw, fitOf([raw], [0.21, 0.19, 0.29])));
    expect(b.min[2]).toBeCloseTo(0, 5);
    expect(b.max[2]).toBeCloseTo(0.29, 5);
    expect(b.max[0] - b.min[0]).toBeCloseTo(0.21, 5);
  });

  it('keeps normals square to a leaf it stretches unevenly', () => {
    const c = new Cards(0);
    c.kite([0, 0, 0.2], [0.1, 0, 0.1], [0.2, 0, 0], [0, 0.05, 0], uv, white);
    const m = fitted(c.build(BLADE), { scale: [1.1, 1, 0.9], shift: [0, 0, 0] });
    const n: Vec3 = [m.normals[0] ?? 0, m.normals[1] ?? 0, m.normals[2] ?? 0];
    // The leaf runs 0.22 m out and 0.18 m down.
    expect(dot(n, [0.22, 0, -0.18])).toBeCloseTo(0, 6);
    expect(dot(n, n)).toBeCloseTo(1, 6);
  });
});

describe('fern frond', () => {
  it('narrows to both ends, widest a little above the middle of the blade', () => {
    expect(frondOutline(0)).toBeLessThan(0.45);
    expect(frondOutline(1)).toBeLessThan(0.01);
    expect(frondOutline(0.5)).toBeGreaterThan(0.95);
  });

  /** Pinnae a cell is painted with, from their pitch half-way out, where all of them reach. */
  const painted = (cell: number): number => {
    const even = { fine: 0.5, broad: 0.5, cell: () => 0.5 };
    const starts = Array.from({ length: 4000 }, (_, i) => 0.3 + i / 10000).filter(
      (a) => frond(a, 0.5, even, cell).inside > 0 && frond(a - 1e-4, 0.5, even, cell).inside <= 0,
    );
    return (starts.length - 1) / ((starts.at(-1) ?? 0) - (starts[0] ?? 0));
  };
  // The young fern once went from 20 cut pinnae a side to 24 painted ones.
  for (const [a, pairs] of [
    [plants.fern_male, 24],
    [plants.fern_male_young, 20],
  ] as const)
    it(`${a.name}: the painted frond has the ${pairs} pinna pairs of the cut one`, () => {
      const r = stripRect(FROND);
      for (const lod of [1, 2] as const) {
        const m = meshOf(a, lod);
        const cells = new Set<number>();
        for (let i = 0; i < m.uvs.length; i += 2)
          cells.add(Math.floor((((m.uvs[i] ?? 0) - r.u0) / (r.u1 - r.u0)) * FROND_CELLS));
        for (const cell of cells) expect(painted(cell), `cell ${cell}`).toBeCloseTo(pairs, 0);
      }
    });
});

describe.each(all.map((a) => [a.name, a] as const))('%s', (_, a) => {
  const { length, width, height } = a.real ?? { length: 0, width: 0, height: 0 };

  it('stands on the ground at every LOD', () => {
    for (const lod of LODS) {
      const low = boundsOf(meshOf(a, lod)).min[2];
      // Stems may start up to 2 cm down in the soil; a gap over it shows.
      expect(low).toBeGreaterThan(-0.02);
      expect(low).toBeLessThan(0.006);
    }
  });

  it('keeps its height and spread at every LOD, so a switch does not pop', () => {
    for (const lod of LODS) {
      const b = boundsOf(meshOf(a, lod));
      const got = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
      for (const [k, want] of [length, width, height].entries())
        expect((got[k] ?? 0) / want, `lod ${lod} axis ${k}`).toBeWithin(0.72, 1.2);
    }
  });

  it('grows from any seed, inside its budget, at the published size, and passes QA', () => {
    for (let seed = 1; seed <= 20; seed++)
      for (const lod of LODS) {
        const c = compile(a, { lod, seed });
        const m = merge(c.parts.flatMap((p) => (p.mesh ? [p.mesh] : [])));
        const at = `seed ${seed} lod ${lod}`;
        expect(m.indices.length / 3, at).toBeLessThanOrEqual(a.budget.triangles[lod]);
        expect(boundsOf(m).max[2] / height, at).toBeWithin(0.72, 1.2);
        // QA of a near bush costs more than all the rest together: every fifth seed of the two bushes.
        const costly = lod === 0 && a.name.startsWith('bush_');
        if (!costly || seed % 5 === 0) expect(runQa(c), at).toEqual([]);
      }
  }, 60_000);

  it('costs little enough to scatter: at most 60 triangles far off', () => {
    expect(meshOf(a, 2).indices.length / 3).toBeLessThanOrEqual(60);
  });
});

describe('the set', () => {
  it('has no two variants alike', () => {
    const shape = all.map((a) => meshOf(a, 0).positions.slice(0, 600).join());
    expect(new Set(shape).size).toBe(all.length);
  });

  it('joins every shoot to its stem, whatever the seed', () => {
    for (const seed of [3, 8, 11, 16]) assertConnected(plants.bush_dogwood, { seed });
  }, 60_000);

  it('keeps the bush and the fern the same shape far off', () => {
    assertLodSilhouette(plants.bush_dogwood, 0.7);
    assertLodSilhouette(plants.fern_male, 0.5);
  });

  it('keeps every culm in its place at every LOD', () => {
    const { height } = plants.grass_tuft_seeding.real ?? { height: 1 };
    const tops = (lod: 0 | 1 | 2): Set<string> => {
      const { positions: p } = meshOf(plants.grass_tuft_seeding, lod);
      const out = new Set<string>();
      for (let i = 0; i < p.length; i += 3)
        if ((p[i + 2] ?? 0) > 0.7 * height)
          out.add([0, 1, 2].map((k) => (p[i + k] ?? 0).toFixed(5)).join());
      return out;
    };
    const near = tops(0);
    // The stem's tip is the one point each LOD draws alike: six culms, six shared tips.
    for (const lod of [1, 2] as const)
      expect([...tops(lod)].filter((v) => near.has(v)).length, `lod ${lod}`).toBe(6);
  });

  it('grows the same plant every time', () => {
    assertDeterministic(plants.grass_tuft_seeding);
  });
});
