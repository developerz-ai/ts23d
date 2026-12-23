import { describe, expect, it } from 'bun:test';
import type { CompiledAsset, Mesh, Part, Vec3 } from '../core/index.ts';
import { dmath, merge } from '../core/index.ts';
import { boxMesh } from './fixtures.ts';
import { massProperties } from './mass.ts';
import { cornersOf, sharedBy } from './occupancy.ts';

const asset = (meshes: Mesh[], extra: Partial<Part> = {}): CompiledAsset => ({
  name: 'probe',
  kind: 'prop',
  lod: 0,
  budget: { triangles: [1e6, 1e6, 1e6] },
  real: null,
  checks: [],
  parts: [
    {
      name: 'merged',
      mesh: merge(meshes),
      at: [0, 0, 0],
      parent: null,
      yaw: 0,
      motion: null,
      ...extra,
    },
  ],
});
const solo = (m: Mesh) => massProperties(asset([m])).parts[0];
const yawed = (m: Mesh, a: number): Mesh => {
  const p = Float32Array.from(m.positions);
  for (let i = 0; i < p.length; i += 3) {
    const [x, y] = [p[i] ?? 0, p[i + 1] ?? 0];
    p[i] = x * dmath.cos(a) - y * dmath.sin(a);
    p[i + 1] = x * dmath.sin(a) + y * dmath.cos(a);
  }
  return { ...m, positions: p };
};
const cube = (at: Vec3, strip = 'iron', size = 1): Mesh => boxMesh([size, size, size], at, strip);

describe('union occupancy (D22: overlapping solids in one part count once)', () => {
  it('two unit cubes overlapping by half weigh 1.5 m³, not the 2 m³ a summed integral gives', () => {
    const p = massProperties(asset([cube([0, 0, 0]), cube([0.5, 0, 0])]));
    expect(p.parts[0]?.volume).toBeCloseTo(1.5, 6);
    expect(p.mass).toBeCloseTo(1.5 * 7850, 2);
    expect(p.centerOfMass[0]).toBeCloseTo(0.25, 6);
    // Union is a 1.5 × 1 × 1 box: Izz = m/12 · (1.5² + 1²).
    expect(p.inertia[2][2]).toBeCloseTo(((1.5 * 7850) / 12) * (1.5 * 1.5 + 1), 1);
    expect(p.inertia[0][0]).toBeCloseTo(((1.5 * 7850) / 12) * 2, 1);
  });

  it('a cube inside a cube weighs the outer cube', () => {
    expect(solo(merge([cube([0, 0, 0]), cube([0.1, 0, 0], 'iron', 0.5)]))?.volume).toBeCloseTo(
      1,
      6,
    );
  });

  it('separate cubes stay exact (fast path, no sampling error)', () => {
    const p = massProperties(asset([cube([0, 0, 0]), cube([1, 0, 0]), cube([5, 5, 5])]));
    expect(p.parts[0]?.volume).toBeCloseTo(3, 12);
    expect(p.volumeError).toBe(0);
    expect(p.openShells).toBe(0);
    expect(p.mass).toBeCloseTo(3 * 7850, 8);
  });

  it('an inverted cube overlapping a normal one still unions', () => {
    const flipped = cube([0.5, 0, 0]);
    const ix = Uint32Array.from(flipped.indices);
    for (let i = 0; i < ix.length; i += 3)
      [ix[i + 1], ix[i + 2]] = [ix[i + 2] ?? 0, ix[i + 1] ?? 0];
    const p = solo(merge([cube([0, 0, 0]), { ...flipped, indices: ix }]));
    expect(p?.volume).toBeCloseTo(1.5, 6);
    expect(p?.invertedShells).toBe(1);
  });

  it('the overlap takes the densest material once', () => {
    const p = massProperties(asset([cube([0, 0, 0], 'oak'), cube([0.5, 0, 0], 'iron')]));
    expect(p.mass).toBeCloseTo(0.5 * 750 + 1 * 7850, 1);
  });

  it('non-grid-aligned overlap lands within the reported error bound', () => {
    // A unit cube and the same cube yawed 45°: union footprint = 2 − octagon 2(√2 − 1).
    const want = 2 - 2 * (Math.SQRT2 - 1);
    const p = solo(merge([cube([0, 0, 0]), yawed(cube([0, 0, 0]), Math.PI / 4)]));
    const err = p?.volumeError ?? 0;
    expect(err).toBeGreaterThan(0);
    expect(err).toBeLessThan(0.1);
    expect(Math.abs((p?.volume ?? 0) - want)).toBeLessThanOrEqual(err);
    expect(Math.abs((p?.volume ?? 0) - want)).toBeLessThan(0.01);
  });

  it('an open shell inside a closed one adds nothing; alone it is filled where rays fall through', () => {
    const lidless = cube([0, 0, 0], 'iron', 0.5);
    const open = { ...lidless, indices: lidless.indices.slice(0, lidless.indices.length - 6) };
    const inside = solo(merge([cube([0, 0, 0]), open]));
    expect(inside?.openShells).toBe(1);
    expect(inside?.volume).toBeCloseTo(1, 6);
    expect(solo(open)?.volume).toBeCloseTo(0.125, 6);
  });

  it('thin pieces on a coarse grid weigh no less than the largest of them, whichever way they lie', () => {
    // One lies inside the other, so the larger is all there is. A ray through both stands for a cell
    // many times as wide as they are thick.
    const lidless = (m: Mesh): Mesh => ({ ...m, indices: m.indices.slice(0, 24) });
    const cases: [string, Mesh, Mesh, number][] = [
      ['open plates', lidless(boxMesh([1, 0.002, 1])), boxMesh([0.9, 0.001, 0.8]), 0.002],
      ['closed plates', boxMesh([1, 0.002, 1]), boxMesh([0.9, 0.001, 0.8]), 0.002],
      ['rods', boxMesh([1, 0.002, 0.002]), boxMesh([0.9, 0.001, 0.001]), 0.000004],
    ];
    for (const [what, outer, inner, volume] of cases)
      for (const turn of [0, 0.1, Math.PI / 4, 1.2]) {
        const p = massProperties(
          asset([yawed(outer, turn), yawed(inner, turn)], { density: 1000 }),
        );
        const all = volume + (solo(inner)?.volume ?? 0);
        expect(p.mass, `${what} ${turn}`).toBeGreaterThan(999 * volume);
        expect(p.mass, `${what} ${turn}`).toBeLessThan(1001 * all);
        expect(p.parts[0]?.volume ?? 0, `${what} ${turn}`).toBeGreaterThan(0.999 * volume);
        for (const c of p.centerOfMass) expect(Math.abs(c), `${what} ${turn}`).toBeLessThan(0.02);
      }
  });

  it('boards laid into each other count what each adds, however thin and however they lie', () => {
    const board = (y: number): Mesh => boxMesh([4, 0.02, 1], [0, y, 0], 'oak');
    // A block turned a third of a right angle on a sheet through it: the sheet crosses it aslant.
    const block = yawed(boxMesh([1, 1, 1], [0, 0, 0], 'oak'), Math.PI / 6);
    const sheet = boxMesh([3, 0.003, 2], [0, 0, 0], 'oak');
    const cases: [string, Mesh[], number][] = [
      ['a sheet through a block', [block, sheet], 1.018 - 0.003 / dmath.cos(Math.PI / 6)],
      ['two boards', [board(0), board(0.01)], 0.12],
      ['a stack of three', [board(0), board(0.01), board(0.02)], 0.16],
      ['across each other', [board(0), boxMesh([0.2, 0.02, 3], [1, 0.015, 0], 'oak')], 0.091],
      ['a batten let in', [board(0), boxMesh([3.9, 0.02, 0.04], [0, 0.015, 0.2], 'oak')], 0.08234],
    ];
    for (const [what, boards, volume] of cases)
      for (const turn of [0, 0.1, Math.PI / 4, 1.2, Math.PI / 2]) {
        const p = massProperties(asset(boards.map((b) => yawed(b, turn))));
        // What they share is what is measured: a few hundredths of it, however little that is.
        const shared = (total: number): number =>
          boards.reduce((sum, b) => sum + (solo(b)?.volume ?? 0), 0) - total;
        const got = shared(p.parts[0]?.volume ?? 0);
        expect(Math.abs(got / shared(volume) - 1), `${what} ${turn}`).toBeLessThan(0.03);
        expect(Math.abs(p.mass / (750 * volume) - 1), `${what} ${turn}`).toBeLessThan(0.002);
        expect(Math.min(...p.inertiaDiagonal), `${what} ${turn}`).toBeGreaterThan(0);
      }
  });

  it('a shell that lies twice in one place still counts once there', () => {
    // Sharing an edge or a corner makes one shell of them, which lies twice where the small box is.
    const edge = boxMesh([0.8, 0.8, 1], [-0.1, -0.1, 0], 'iron');
    for (const [what, box] of [
      ['edge', edge],
      ['corner', cube([-0.1, -0.1, -0.1], 'iron', 0.8)],
    ] as const) {
      const volume = solo(merge([cube([0, 0, 0]), box]))?.volume ?? 0;
      expect(Math.abs(volume - 1), what).toBeLessThan(0.02);
    }
  });

  it('a sheet with two sides and nothing between them weighs nothing, and says so exactly', () => {
    const p = massProperties(asset([boxMesh([1, 1, 0])]));
    expect([p.mass, p.volumeError]).toEqual([0, 0]);
  });

  const tris = (m: Mesh) =>
    Array.from(
      { length: m.indices.length / 3 },
      (_, t) =>
        [0, 1, 2].map((k): Vec3 => {
          const i = m.indices[t * 3 + k] ?? 0;
          return [
            m.positions[i * 3] ?? 0,
            m.positions[i * 3 + 1] ?? 0,
            m.positions[i * 3 + 2] ?? 0,
          ];
        }) as unknown as readonly [Vec3, Vec3, Vec3],
    );
  const frame = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ] as const;
  const few = 1e-9;

  it('few rays still find an edge between them, and what lies aslant', () => {
    const own = cornersOf(tris(cube([0.5, 0, 0.5])));
    // 0.31 m at either end and a strip that joins them, so that all three are one region.
    const slotted = [
      boxMesh([0.31, 0.1, 1], [0.155, 0, 0.5]),
      boxMesh([0.31, 0.1, 1], [0.845, 0, 0.5]),
      boxMesh([1, 0.1, 0.05], [0.5, 0, 0.025]),
    ].map((m) => cornersOf(tris(m)));
    const slots = 0.1 * (0.62 + 0.38 * 0.05);
    expect(Math.abs(sharedBy(own, slotted, frame, few).moments.mass / slots - 1)).toBeLessThan(
      0.03,
    );
    // Every ray through its thin side crosses it; along it most miss.
    const aslant = [cornersOf(tris(yawed(boxMesh([0.5, 0.003, 0.9]), 0.035)))];
    const block = cornersOf(tris(cube([0, 0, 0])));
    const sheet = 0.5 * 0.003 * 0.9;
    expect(Math.abs(sharedBy(block, aslant, frame, few).moments.mass / sheet - 1)).toBeLessThan(
      0.03,
    );
  });

  it('one closed shell counts nothing twice, and what two share is deterministic', () => {
    const one = cornersOf(tris(cube([0, 0, 0])));
    expect(sharedBy(one, [], frame, 1).moments.mass).toBe(0);
    const other = cornersOf(tris(yawed(cube([0.2, 0.1, 0]), 0.3)));
    const both = sharedBy(one, [other], frame, 1);
    expect(both.moments.mass).toBeGreaterThan(0.5);
    expect(JSON.stringify(sharedBy(one, [other], frame, 1))).toBe(JSON.stringify(both));
  });
});
