// The river's bed and surface. Failure first: a surface laid over humpy ground it was not cut into
// is buried by it (the chain of dark blobs); with its bed cut, all of it shows. A surface that stops
// short of the tile's edge, folds over at a bend, or runs straight across the tile between the places
// where its course leaves and comes back.

import { describe, expect, it } from 'bun:test';
import {
  compile,
  defineAsset,
  dmath,
  heightfield,
  type Mesh,
  sampler,
  stripRect,
  terrainGrid,
} from '@developerz.ai/ts23d';
import { TERRAIN_WATER } from './materials.ts';
import { buried, groundHeight, riverShows } from './river-shows.ts';
import { acrossRiver, cutBed, type River, waterSurface } from './water.ts';

const rect = [-500, -500, 500, 500] as const;
const river: River = {
  path: Array.from({ length: 41 }, (_, i): [number, number] => [
    -800 + i * 40,
    60 * dmath.sin(i / 4),
  ]),
  width: () => 28,
  level: (x) => 100 - 0.02 * x,
};
const humps = terrainGrid({
  rect,
  cells: 128,
  height: (x, y) => 101 - 0.02 * x + 4 * dmath.sin(x / 17) * dmath.cos(y / 23),
});
const cut = cutBed(humps, river, { depth: 3, bank: 0.05, reach: 40 }).grid;
const mesh = (g: typeof humps, cells: number) =>
  heightfield({ rect, cells: [cells, cells], height: sampler(g), color: [0.5, 0.5, 0.5] });
const water = waterSurface(river, {
  rect,
  step: 15,
  lift: 0,
  ground: sampler(cut),
  deep: [0, 0, 1],
  shallow: [0, 1, 1],
});

describe('cutBed', () => {
  it('uncut ground buries the river in places; its bed lets all of it show', () => {
    expect(buried(mesh(humps, 128), water)).toBeGreaterThan(0.2);
    expect(buried(mesh(cut, 128), water)).toBe(0);
  }, 120_000);
  it('only lowers the ground, and only near the river', () => {
    let far = 0;
    for (let k = 0; k < cut.z.length; k++) {
      expect(cut.z[k] ?? 0).toBeLessThanOrEqual(humps.z[k] ?? 0);
      const y = rect[1] + (Math.floor(k / cut.nx) * 1000) / 128;
      if (Math.abs(y) < 60 + 14 + 8 + 40) continue;
      expect(cut.z[k]).toBe(humps.z[k] ?? Number.NaN);
      far++;
    }
    expect(far).toBeGreaterThan(1000);
  });
  it('runs out into high ground without a step', () => {
    // Ground 10 m over the water: the cut was still 8.6 m deep where it ended.
    const flat = terrainGrid({ rect: [-100, -100, 100, 100], cells: 100, height: () => 10 });
    const straight: River = {
      path: [
        [-200, 0],
        [200, 0],
      ],
      width: () => 20,
      level: () => 0,
    };
    const { grid } = cutBed(flat, straight, { depth: 3, bank: 0.05, reach: 40 });
    const z = Array.from({ length: 51 }, (_, j) => grid.z[(50 + j) * 101 + 50] ?? 0);
    expect(z[0]).toBeLessThan(-3);
    expect(z.at(-1)).toBe(10);
    for (let j = 1; j < z.length; j++) expect((z[j] ?? 0) - (z[j - 1] ?? 0)).toBeLessThan(2);
  });
});

/** A river `width` m wide along `path`, at level 0 over ground far below it. */
const drawn = (
  path: River['path'],
  step: number,
  on: readonly [number, number, number, number],
  level: River['level'] = () => 0,
): Mesh =>
  waterSurface(
    { path, width: () => 20, level },
    { rect: on, step, lift: 0, ground: () => 50, deep: [0, 0, 1], shallow: [0, 1, 1] },
  );
type Plan = [number, number];
const faces = (m: Mesh): [Plan, Plan, Plan][] =>
  Array.from({ length: m.indices.length / 3 }, (_, t) => {
    const at = (k: number): Plan => {
      const v = (m.indices[t * 3 + k] ?? 0) * 3;
      return [m.positions[v] ?? 0, m.positions[v + 1] ?? 0];
    };
    return [at(0), at(1), at(2)];
  });
const area = ([a, b, c]: [Plan, Plan, Plan]): number =>
  ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
const total = (m: Mesh): number => faces(m).reduce((sum, f) => sum + area(f), 0);

describe('waterSurface', () => {
  it('ends flush with the tile and faces up', () => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < water.positions.length; i += 3) {
      lo = Math.min(lo, water.positions[i] ?? 0);
      hi = Math.max(hi, water.positions[i] ?? 0);
    }
    expect([lo, hi]).toEqual([-500, 500]);
    const P = (k: number): number[] => Array.from(water.positions.subarray(k * 3, k * 3 + 2));
    for (let t = 0; t < water.indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => P(water.indices[t + k] ?? 0));
      const up =
        ((b?.[0] ?? 0) - (a?.[0] ?? 0)) * ((c?.[1] ?? 0) - (a?.[1] ?? 0)) -
        ((b?.[1] ?? 0) - (a?.[1] ?? 0)) * ((c?.[0] ?? 0) - (a?.[0] ?? 0));
      expect(up).toBeGreaterThanOrEqual(-1e-2);
    }
  });

  const tile = [0, 0, 100, 100] as const;
  it('reaches the end of a course that stops on the border between two rows', () => {
    const m = drawn(
      [
        [0, 50],
        [100, 50],
      ],
      30,
      tile,
    );
    expect(total(m)).toBeCloseTo(100 * 20, 2);
  });

  it.each([1, 7, 30])('turns a right angle without a fold, rows every %i m', (step) => {
    for (const side of [1, -1]) {
      const m = drawn(
        [
          [-60, 0],
          [0, 0],
          [0, 60 * side],
        ],
        step,
        [-100, -100, 100, 100],
      );
      for (const f of faces(m)) expect(area(f)).toBeGreaterThan(-1e-4);
      // Two reaches of 60 m on one mitre; coarse rows cut across the corner itself.
      if (step === 1 || step === 30) expect(total(m)).toBeCloseTo(2 * 60 * 20, 1);
      else expect(total(m) / (2 * 60 * 20)).toBeGreaterThan(0.9);
    }
  });

  it.each([
    [
      'out over the north edge, in over the east one',
      [
        [50, 50],
        [50, 150],
        [150, 150],
        [150, 50],
        [50, 50],
      ],
      // Two reaches of 50 m, each to its own edge.
      2 * 50 * 20,
      10,
    ],
    [
      'out over the west edge, round the corner and in over the north one',
      [
        [50, 50],
        [-50, 50],
        [-50, 150],
        [70, 150],
        [70, 60],
      ],
      50 * 20 + 40 * 20,
      10,
    ],
    [
      'in over the west edge, seen from 50 m outside it',
      [
        [-30, 0],
        [30, 80],
      ],
      50 * 20,
      50,
    ],
  ] as const)('draws nothing between two runs on the tile: %s', (_, path, open, step) => {
    const m = drawn(path, step, tile);
    // (The first course ends where it began: its two ends lie over each other on 10 × 10 m.)
    expect(total(m)).toBeCloseTo(open, 0);
    for (const [a, b, c] of faces(m)) {
      const [x, y] = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
      const near = Math.min(
        ...path.slice(1).map((q, i) => {
          const p = path[i] ?? q;
          const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
          const t = Math.max(
            0,
            Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy)),
          );
          return dmath.hypot(x - p[0] - dx * t, y - p[1] - dy * t);
        }),
      );
      expect(near).toBeLessThan(10.01);
    }
  });

  it('draws no bridge where rows further apart than the bends skip them', () => {
    // Out over the south edge at x = 20 and back in at x = 50, on one step of 50 m.
    const m = waterSurface(
      {
        path: [
          [20, 5],
          [20, -5],
          [50, -5],
          [50, 5],
        ],
        width: () => 4,
        level: () => 0,
      },
      { rect: tile, step: 50, lift: 0, ground: () => 50, deep: [0, 0, 1], shallow: [0, 1, 1] },
    );
    expect(total(m)).toBeCloseTo(2 * 5 * 4, 6);
    for (const f of faces(m))
      for (const [x] of f) expect(Math.min(Math.abs(x - 20), Math.abs(x - 50))).toBeLessThan(2.001);
  });

  it('keeps a river that is wider than its last reach is long', () => {
    // Its bend and its end both crossed the first row, and with one row left there was no water.
    const m = drawn(
      [
        [0, 0],
        [5, 0],
        [5, 5],
      ],
      5,
      [-50, -50, 50, 50],
    );
    expect(total(m)).toBeGreaterThan(100);
    for (const f of faces(m)) expect(area(f)).toBeGreaterThan(-1e-4);
  });

  it('lies level from bank to bank on a reach that crosses the fall of the valley', () => {
    const m = drawn(
      [
        [10, 10],
        [90, 90],
      ],
      10,
      tile,
      (x) => 100 - 0.2 * x,
    );
    // The open water's three points of a row share one U, so one distance down the river.
    const level = new Map<number, number>();
    for (let v = 0; v < m.positions.length / 3; v++) {
      if (Math.abs(acrossRiver(m.uvs[v * 2 + 1] ?? 0)) > 0.9) continue;
      const u = m.uvs[v * 2] ?? 0;
      const z = m.positions[v * 3 + 2] ?? 0;
      expect(z).toBe(level.get(u) ?? z);
      level.set(u, z);
    }
    expect(level.size).toBeGreaterThan(8);
  });
});

describe('buried', () => {
  /** One triangle of open water, 10 m along each leg, at z = 1. */
  const v = stripRect(TERRAIN_WATER);
  const one: Mesh = {
    positions: new Float32Array([0, 0, 1, 10, 0, 1, 0, 10, 1]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 1, 2].flatMap(() => [v.u0, (v.v0 + v.v1) / 2])),
    colors: new Float32Array(9),
    indices: new Uint32Array([0, 1, 2]),
  };
  const flat = (on: readonly [number, number, number, number], z: number): Mesh =>
    heightfield({ rect: [...on], cells: [1, 1], height: () => z, color: [1, 1, 1] });

  it('sees a rise that covers a side of a triangle and not its middle', () => {
    // x < 1 of the triangle: 19 % of it.
    const share = buried(flat([-5, -5, 1, 15], 2), one);
    expect(share).toBeGreaterThan(0.13);
    expect(share).toBeLessThan(0.25);
  });

  it('measures what is narrower than any spacing of looks', () => {
    // Ground over 0 < x < 0.2 of the triangle: 1.98 of its 50 m², which no look a metre apart met.
    expect(buried(flat([-5, -5, 0.2, 15], 2), one)).toBeCloseTo(1.98 / 50, 6);
    // A slope that comes out of the water half way along it: only the part over the water counts.
    const slope = heightfield({
      rect: [-20, -20, 20, 20],
      cells: [1, 1],
      height: (x) => 1 + (x - 5),
      color: [1, 1, 1],
    });
    expect(buried(slope, one)).toBeCloseTo(0.25, 6);
  });

  it('does not count the edges tucked under low, wide banks', () => {
    // Water 0.2 m over flat ground, 40 m wide: its edges slope no more than a rapid does.
    const m = waterSurface(
      {
        path: [
          [-100, 0],
          [100, 0],
        ],
        width: () => 40,
        level: () => 0.2,
      },
      {
        rect: [-50, -50, 50, 50],
        step: 10,
        lift: 0,
        ground: () => 0,
        deep: [0, 0, 1],
        shallow: [0, 1, 1],
      },
    );
    expect(buried(flat([-60, -60, 60, 60], 0), m)).toBe(0);
  });
});

describe('riverShows', () => {
  const ground = mesh(cut, 128);
  /** A tile with a slab `tall` metres over the water, its near edge so far from the river's middle. */
  const tile = (name: string, from: number, tall: number) =>
    riverShows(
      'river',
      'terrain',
    )(
      compile(
        defineAsset({
          name: `tile_${name}`,
          kind: 'terrain',
          budget: { triangles: [100000, 100000, 100000] },
          build(ctx) {
            ctx.part('terrain', ground);
            ctx.part('river', water);
            ctx.part(
              'forest',
              heightfield({
                rect: [-500, from, 500, from + 150],
                cells: [1, 1],
                height: () => 110 + tall,
                color: [0, 0.2, 0],
              }),
            );
          },
        }),
      ),
    );
  it('sees woods that lie over the water, and woods that stand before it', () => {
    // Failure first: it looked at the terrain alone, and passed with half a river under the trees.
    const over = tile('covered', -75, 20);
    expect(over).toHaveLength(1);
    expect(over[0]?.message).toMatch(/'forest' lies over \d/);
    expect(tile('hidden', 80, 120)[0]?.message).toMatch(/lies over 0\.0 % .* hides [1-9]\d/);
  }, 120_000);
  it('lets woods stand back from the bank', () => {
    expect(tile('clear', 130, 20)).toEqual([]);
  }, 120_000);
});

describe('groundHeight', () => {
  it('reads the mesh, not the field, and nothing off its plan', () => {
    const h = groundHeight(
      heightfield({ rect: [0, 0, 100, 100], cells: [1, 1], height: (x) => x, color: [1, 1, 1] }),
    );
    expect(h(25, 40)).toBeCloseTo(25, 6);
    expect(h(140, 40)).toBe(-Infinity);
  });
});
