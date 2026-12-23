// The walls carry what the real ones do. Failure first: every window and door had a stone box for a
// head, a slab of stretched block joints on a type whose openings are arched, and twelve metres of
// gable brick had one window on them.
import { describe, expect, it } from 'bun:test';
import { boundsOf, cross, dot, type Mesh, stripRect, sub, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { station_halt } from './station_halt.ts';
import { ARCH_BRICK, archHead, posterBoard, RISE } from './walls.ts';

const at = (m: Mesh, v: number): Vec3 => [
  m.positions[v * 3] ?? 0,
  m.positions[v * 3 + 1] ?? 0,
  m.positions[v * 3 + 2] ?? 0,
];
const head = (lod: 0 | 1 | 2): Mesh =>
  archHead(
    {
      width: 1.05,
      height: 1.85,
      at: [0, 0, 0],
      facing: 'front',
      brick: [1, 0, 0],
      infill: [0, 1, 0],
    },
    lod,
  );

describe('station_halt arches', () => {
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: a ring one brick deep springs from the jambs, every face to the outside`, () => {
      const m = head(lod);
      const b = boundsOf(m);
      expect(b.min[2]).toBeCloseTo(1.85, 6);
      expect(b.max[2]).toBeCloseTo(1.85 + RISE + 0.225, lod === 0 ? 1 : 1);
      // Its skewbacks stand on jambs that end 0.625 m out.
      expect(b.max[1]).toBeGreaterThan(0.525);
      expect(b.max[1]).toBeLessThan(0.625);
      for (let t = 0; t < m.indices.length; t += 3) {
        const [i = 0, j = 0, k = 0] = m.indices.slice(t, t + 3);
        const way = cross(sub(at(m, j), at(m, i)), sub(at(m, k), at(m, i)));
        const n: Vec3 = [
          m.normals[i * 3] ?? 0,
          m.normals[i * 3 + 1] ?? 0,
          m.normals[i * 3 + 2] ?? 0,
        ];
        expect(dot(way, n)).toBeGreaterThan(0);
      }
    });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: every window and door has one, and none keeps a stone lintel`, () => {
      const stone = stripRect('stone');
      const arch = stripRect(ARCH_BRICK);
      const openings = compiled(station_halt, lod).parts.filter(
        (p) => /^(window|door)_/.test(p.name) && p.mesh,
      );
      expect(openings.length).toBe(17);
      for (const { name, mesh } of openings) {
        const on = (r: { v0: number; v1: number }): number =>
          [...(mesh?.uvs ?? [])].filter((v, i) => i % 2 === 1 && v > r.v0 + 1e-4 && v < r.v1 - 1e-4)
            .length;
        const uv = mesh?.uvs ?? [];
        let ring = 0;
        for (let i = 1; i < uv.length; i += 2)
          if ((uv[i] ?? 0) >= arch.v0 - 1e-6 && (uv[i] ?? 0) <= arch.v1 + 1e-6) ring++;
        expect([name, ring > 12]).toEqual([name, true]);
        expect([name, on(stone)]).toEqual([name, 0]);
      }
    });
});

describe('station_halt poster boards', () => {
  it('show a picture: land, something on it and a name, not one fading sheet', () => {
    // Failure first: each poster was two triangles going from one colour to another.
    for (const lod of [0, 1] as const)
      for (const k of [0, 1]) {
        const m = posterBoard({ at: [0, 0, 0], facing: 'front', frame: [0, 0, 0], k }, lod);
        const colours = new Set<string>();
        for (let v = 0; v < m.colors.length; v += 3) {
          const across = at(m, v / 3);
          if (across[0] > 0 && Math.max(...m.colors.subarray(v, v + 3)) > 0.1)
            colours.add(m.colors.subarray(v, v + 3).join());
        }
        expect([lod, k, colours.size > 6]).toEqual([lod, k, true]);
      }
  });

  it('hang clear of every window', () => {
    const { parts } = compiled(station_halt, 0);
    const boards = parts.find((p) => p.name === 'poster_boards')?.mesh;
    if (!boards) throw new Error('no boards');
    const windows = parts.filter((p) => p.name.startsWith('window_') && p.mesh);
    for (const w of windows) {
      const b = boundsOf(w.mesh as Mesh);
      for (let v = 0; v < boards.positions.length / 3; v++) {
        const p = at(boards, v);
        expect(
          [0, 1, 2].every(
            (k) => (p[k] ?? 0) > (b.min[k] ?? 0) - 0.05 && (p[k] ?? 0) < (b.max[k] ?? 0) + 0.05,
          ),
        ).toBe(false);
      }
    }
  });
});
