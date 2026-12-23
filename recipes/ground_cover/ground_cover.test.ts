// Ground cover is scattered by the hundred, so what must hold is what a player catches: no plant off
// the ground at any LOD, no LOD that changes the plant's size, leaves lit on the side he sees, and
// variants that are not copies of each other.

import { describe, expect, it } from 'bun:test';
import {
  boundsOf,
  dmath,
  type Mesh,
  merge,
  runQa,
  stripRect,
  type Vec3,
} from '@developerz.ai/ts23d';
import { lodColour } from '@developerz.ai/ts23d/qa';
import {
  assertConnected,
  assertDeterministic,
  assertLodSilhouette,
  compiled,
} from '@developerz.ai/ts23d/testing';
import { stripLeft } from '../_lib/trees/engine-mips.ts';
import { Cards, cross, dot, fitOf, fitted, sub } from './cards.ts';
import { HEAD_CELL } from './grass.ts';
import * as plants from './ground_cover.ts';
import {
  BERRY_HEAD,
  BLADE,
  BLADE_CELLS,
  FROND,
  FROND_CELLS,
  frond,
  frondOutline,
} from './strips.ts';

const all = Object.values(plants);
const LODS = [0, 1, 2] as const;
const meshOf = (a: (typeof all)[number], lod: 0 | 1 | 2): Mesh =>
  merge(compiled(a, lod).parts.flatMap((p) => (p.mesh ? [p.mesh] : [])));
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

  it('keeps its colour at every LOD', () => {
    // The dogwoods' twig cards were a third darker than their leaves (10.5), the painted fronds of the
    // ferns yellower than the pinnae they stand for (6.2).
    for (const { lod, apart } of lodColour(LODS.map((l) => compiled(a, l))))
      expect({ lod, near: apart < 4 }).toEqual({ lod, near: true });
  });

  it('grows from any seed, inside its budget, at the published size, and passes QA', () => {
    for (let seed = 1; seed <= 20; seed++)
      for (const lod of LODS) {
        const c = compiled(a, lod, seed);
        const m = merge(c.parts.flatMap((p) => (p.mesh ? [p.mesh] : [])));
        const at = `seed ${seed} lod ${lod}`;
        expect(m.indices.length / 3, at).toBeLessThanOrEqual(a.budget.triangles[lod]);
        expect(boundsOf(m).max[2] / height, at).toBeWithin(0.72, 1.2);
        // QA of a near bush costs more than all the rest together: every fifth seed of the two bushes.
        const costly = lod === 0 && a.name.startsWith('bush_');
        if (!costly || seed % 5 === 0) expect(runQa(c), at).toEqual([]);
      }
  }, 120_000);

  it('costs little enough to scatter: at most 60 triangles far off', () => {
    expect(meshOf(a, 2).indices.length / 3).toBeLessThanOrEqual(60);
  });
});

/** Metres from `p` to the nearest of a net of points on a triangle, 2 cm apart or closer on a far card. */
function away(p: Vec3, t: readonly Vec3[]): number {
  const [a, b, c] = t;
  if (!a || !b || !c) return Infinity;
  const [u, v] = [sub(b, a), sub(c, a)];
  const n = Math.ceil(Math.max(dmath.norm(u), dmath.norm(v)) / 0.02);
  let best = Infinity;
  for (let i = 0; i <= n; i++)
    for (let j = 0; i + j <= n; j++) {
      const q = [0, 1, 2].map(
        (k) => (a[k] ?? 0) + ((u[k] ?? 0) * i + (v[k] ?? 0) * j) / n - (p[k] ?? 0),
      );
      best = Math.min(best, dmath.hypot(q[0] ?? 0, q[1] ?? 0, q[2] ?? 0));
    }
  return best;
}

describe('the set', () => {
  it('has no two variants alike', () => {
    const shape = all.map((a) => meshOf(a, 0).positions.slice(0, 600).join());
    expect(new Set(shape).size).toBe(all.length);
  });

  it('keeps the leaf of the twig cards in the plain mips an engine builds', () => {
    for (const lod of [1, 2] as const)
      for (const left of stripLeft(compiled(plants.bush_dogwood, lod)))
        expect(left, `lod ${lod}`).toBeWithin(0.85, 1.15);
  });

  it('joins every shoot to its stem, whatever the seed', () => {
    for (const seed of [3, 8, 11, 16]) assertConnected(plants.bush_dogwood, { seed });
  }, 120_000);

  it('keeps the bush and the fern the same shape far off', () => {
    assertLodSilhouette(plants.bush_dogwood, 0.7);
    assertLodSilhouette(plants.fern_male, 0.5);
  });

  // Failure first: twig cards laid on a sphere made a hollow ball (1.2 times as
  // wide above as at the foot).
  it('keeps the dogwood a vase at LOD2: narrow at the root crown, wide above', () => {
    for (const a of [plants.bush_dogwood, plants.bush_dogwood_fruiting]) {
      const m = compiled(a, 2).parts.find((p) => p.name === 'leaves')?.mesh;
      if (!m) throw new Error('no leaves');
      const tall = boundsOf(m).max[2];
      const spread = (lo: number, hi: number): number => {
        const r: number[] = [];
        // Along every card, not at its corners only: a card is one quad.
        for (let t = 0; t < m.indices.length; t += 3)
          for (const [u, v] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [0.5, 0.5],
            [0.5, 0],
            [0, 0.5],
          ] as const) {
            const at = (c: number): number =>
              [1 - u - v, u, v].reduce(
                (s, k, i) => s + k * (m.positions[(m.indices[t + i] ?? 0) * 3 + c] ?? 0),
                0,
              );
            if (at(2) >= lo * tall && at(2) < hi * tall) r.push(dmath.hypot(at(0), at(1)));
          }
        return r.reduce((s, x) => s + x, 0) / r.length;
      };
      expect(spread(0.55, 0.95) / spread(0, 0.3)).toBeGreaterThan(1.35);
    }
  });

  // Failure first: heads a fingertip across deep in the leaves, and none at all at LOD2.
  it('shows the berries at every LOD: as white a crop far off as near by', () => {
    const white = (lod: 0 | 1 | 2): number => {
      const m = compiled(plants.bush_dogwood_fruiting, lod).parts.find(
        (p) => p.name === 'stems',
      )?.mesh;
      if (!m) throw new Error('no stems');
      let area = 0;
      for (let t = 0; t < m.indices.length; t += 3) {
        const i = [0, 1, 2].map((k) => (m.indices[t + k] ?? 0) * 3);
        if (!i.every((v) => Math.min(...m.colors.subarray(v, v + 3)) > 0.5)) continue;
        const [a, b, c] = i.map(
          (v): Vec3 => [m.positions[v] ?? 0, m.positions[v + 1] ?? 0, m.positions[v + 2] ?? 0],
        );
        if (a && b && c) area += dmath.norm(cross(sub(b, a), sub(c, a))) / 2;
      }
      return area;
    };
    expect(white(0)).toBeGreaterThan(0.045);
    // Far off the heads are painted on cards; a bare white face among the stems is a chip of paper.
    for (const lod of [1, 2] as const) expect(white(lod)).toBe(0);
    const rect = stripRect(BERRY_HEAD);
    for (const lod of [1, 2] as const) {
      const m = compiled(plants.bush_dogwood_fruiting, lod).parts.find(
        (p) => p.name === 'leaves',
      )?.mesh;
      if (!m) throw new Error('no leaves');
      let area = 0;
      const [heads, twigs]: [Vec3[][], Vec3[][]] = [[], []];
      for (let t = 0; t < m.indices.length; t += 3) {
        const i = [0, 1, 2].map((k) => m.indices[t + k] ?? 0);
        const painted = i.every((v) => {
          const y = m.uvs[v * 2 + 1] ?? -1;
          return y > Math.min(rect.v0, rect.v1) && y < Math.max(rect.v0, rect.v1);
        });
        const [a, b, c] = i.map(
          (v): Vec3 => [
            m.positions[v * 3] ?? 0,
            m.positions[v * 3 + 1] ?? 0,
            m.positions[v * 3 + 2] ?? 0,
          ],
        );
        if (!a || !b || !c) continue;
        (painted ? heads : twigs).push([a, b, c]);
        if (painted) area += dmath.norm(cross(sub(b, a), sub(c, a))) / 2;
      }
      expect(area).toBeGreaterThan(0.04);
      // As much white beside the bush would pass for a crop. Each head, two faces to a card, is held by a
      // twig: on its 6 cm stalk at LOD1, laid on the leaves at LOD2.
      for (let h = 0; h < heads.length; h += 2) {
        const card = [...(heads[h] ?? []), ...(heads[h + 1] ?? [])];
        const [x, y, z] = [0, 1, 2].map((k) => card.reduce((s, p) => s + (p[k] ?? 0) / 6, 0));
        const heart: Vec3 = [x ?? 0, y ?? 0, z ?? 0];
        const held = Math.min(...twigs.map((t) => away(heart, t)));
        expect(held, `LOD${lod}, head ${h / 2}`).toBeLessThan(lod === 1 ? 0.09 : 0.035);
      }
    }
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
  }, 120_000);
});

describe('a far culm', () => {
  // Failure first: the clumps hung on the bent stem's path, and far off the stem is one straight blade.
  it('carries its clumps on the stem that is drawn', () => {
    const m = meshOf(plants.grass_tuft_seeding, 2);
    const r = stripRect(BLADE);
    const at = (v: number): Vec3 => [
      m.positions[v * 3] ?? 0,
      m.positions[v * 3 + 1] ?? 0,
      m.positions[v * 3 + 2] ?? 0,
    ];
    const cell = (v: number): number => {
      const u = ((m.uvs[v * 2] ?? 0) - r.u0) / (r.u1 - r.u0);
      return Math.floor((u - Math.floor(u)) * BLADE_CELLS);
    };
    const faces = Array.from({ length: m.indices.length / 3 }, (_, t) =>
      [0, 1, 2].map((k) => m.indices[t * 3 + k] ?? 0).sort((a, b) => at(a)[2] - at(b)[2]),
    );
    // Each blade that stands up, as the line from the middle of its foot to its tip.
    const stems = faces.flatMap(([a = 0, b = 0, c = 0]) => {
      if (cell(a) === HEAD_CELL || at(c)[2] < 0.45) return [];
      const [p, q] = [at(a), at(b)];
      return [[[(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] as Vec3, at(c)] as const];
    });
    // The foot of each clump: the lowest corner of its lower triangle.
    const feet = faces.flatMap(([a = 0, b = 0]) =>
      cell(a) === HEAD_CELL && at(b)[2] - at(a)[2] > 0.02 && at(a)[2] < 0.62 ? [at(a)] : [],
    );
    expect(stems.length).toBeGreaterThanOrEqual(6);
    expect(feet.length).toBeGreaterThanOrEqual(6);
    let worst = 0;
    for (const p of feet)
      worst = Math.max(
        worst,
        Math.min(
          ...stems.map(([foot, tip]) => {
            const axis = sub(tip, foot);
            const s = dot(sub(p, foot), axis) / dot(axis, axis);
            const off = sub(p, foot);
            return dmath.hypot(off[0] - s * axis[0], off[1] - s * axis[1], off[2] - s * axis[2]);
          }),
        ),
      );
    expect(worst).toBeLessThan(0.002);
  });
});
