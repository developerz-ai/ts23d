// The far (LOD2) walls cull only faces that surviving geometry hides. Failure first: roofless
// stages (scaffold, rubble, foundation) lost every inward face, and a side wall lost its end even
// where the front or back wall it butts against had been knocked down.

import { describe, expect, it } from 'bun:test';
import { boundsOf, createRng, dmath, type Mesh, type Vec3 } from '@developerz.ai/ts23d';
import { compiled } from '@developerz.ai/ts23d/testing';
import { cornersOf, cross } from '../_lib/hull/bands.ts';
import { topAt } from './fall.ts';
import { type Bay, bays, EAVES, HALF_X, HALF_Y, ROWS, WALL_T, wallCells } from './plan.ts';
import { gables, porch } from './roof.ts';
import { rts_barracks, rts_barracks_damaged } from './rts_barracks.ts';
import { CORNERS, quoinRows, walls } from './walls.ts';

/** Triangle centroids of `m` whose unit normal is within ~8° of `dir`. */
function facing(m: Mesh | null, dir: Vec3): Vec3[] {
  const out: Vec3[] = [];
  if (!m) return out;
  const p = (i: number): Vec3 => [
    m.positions[i * 3] ?? 0,
    m.positions[i * 3 + 1] ?? 0,
    m.positions[i * 3 + 2] ?? 0,
  ];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [p(m.indices[t] ?? 0), p(m.indices[t + 1] ?? 0), p(m.indices[t + 2] ?? 0)];
    const u: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: Vec3 = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const l = dmath.norm(n) || 1;
    if ((n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2]) / l > 0.99)
      out.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]);
  }
  return out;
}

/** The front wall's inner face (x = HALF_X − WALL_T/2, facing −X): seen only from inside. */
const frontInside = (m: Mesh | null) =>
  facing(m, [-1, 0, 0]).filter((c) => Math.abs(c[0] - (HALF_X - WALL_T / 2)) < 1e-3);

describe('walls LOD2 culling', () => {
  it('keeps the inner faces of a roofless hall (scaffold)', () => {
    const list = wallCells('scaffold', 'intact', createRng(3));
    expect(frontInside(walls(2, list, createRng(1), false).walls).length).toBeGreaterThan(0);
  });
  it('still drops them under the roof (complete)', () => {
    const list = wallCells('complete', 'intact', createRng(3));
    expect(frontInside(walls(2, list, createRng(1), true).walls)).toEqual([]);
  });
  it('drops the eaves-course top of the gable ends under a roof, keeps it without one', () => {
    const tops = (roofed: boolean) =>
      facing(walls(2, bays(), createRng(1), roofed).walls, [0, 0, 1]).filter(
        (c) => Math.abs(c[2] - EAVES) < 1e-3 && Math.abs(Math.abs(c[0]) - HALF_X) < WALL_T,
      );
    expect(tops(true)).toEqual([]);
    expect(tops(false).length).toBeGreaterThan(0);
  });
  it("keeps a side wall's end where the front wall it butts against is gone", () => {
    const list = bays();
    const corner = list.find((b) => b.id === 'front_0');
    for (const row of corner?.cells ?? []) row[0] = false;
    // The right wall starts against front_0: its start face looks +X at x = HALF_X − WALL_T/2.
    const end = facing(walls(2, list, createRng(1), true).walls, [1, 0, 0]).filter(
      (c) => Math.abs(c[0] - (HALF_X - WALL_T / 2)) < 1e-3 && Math.abs(c[1] + HALF_Y) < WALL_T,
    );
    expect(end.length).toBeGreaterThan(0);
  });
  it("drops a side wall's end buried in a standing front wall", () => {
    const end = facing(walls(2, bays(), createRng(1), true).walls, [1, 0, 0]).filter(
      (c) => Math.abs(c[0] - (HALF_X - WALL_T / 2)) < 1e-3,
    );
    expect(end).toEqual([]);
  });
});

describe('quoin stacks', () => {
  const origin: Vec3 = [0, 0, 0];
  const [a, b] = [CORNERS[0] ?? origin, CORNERS[1] ?? origin];
  it('stand full height on an intact hall', () => {
    expect(quoinRows(bays(), a)).toBe(ROWS);
    expect(quoinRows(bays(), b)).toBe(ROWS);
  });
  it('a corner knocked down to 3 courses truncates its own stack only', () => {
    // Failure first: both stacks took the minimum over every bay meeting either corner.
    const list = bays();
    for (const bay of list.filter((x) => x.id === 'front_0'))
      for (let r = 3; r < bay.cells.length; r++) bay.cells[r]?.fill(false);
    const lowered = [quoinRows(list, a), quoinRows(list, b)].sort((x, y) => x - y);
    expect(lowered).toEqual([3, ROWS]);
  });
});

describe('sill stains (D591)', () => {
  const lum = (m: Mesh, i: number): number =>
    0.2126 * (m.colors[i * 3] ?? 0) +
    0.7152 * (m.colors[i * 3 + 1] ?? 0) +
    0.0722 * (m.colors[i * 3 + 2] ?? 0);
  const mean = (a: number[]): number => a.reduce((p, q) => p + q, 0) / Math.max(1, a.length);

  it('darken the stones under each sill, not the stones beside them, and add no decal', () => {
    const list = wallCells('complete', 'intact', createRng(3));
    const w = walls(0, list, createRng(1), true, true);
    expect(Object.keys(w)).not.toContain('stains');
    const m = w.walls;
    if (!m || w.sills.length === 0) throw new Error('no walls or sills');
    const [under, beside] = [[] as number[], [] as number[]];
    for (const b of list) {
      const sill = w.sills.find((s) => {
        const t = (s[0] - b.origin[0]) * b.dir[0] + (s[1] - b.origin[1]) * b.dir[1];
        const o = (s[0] - b.origin[0]) * b.out[0] + (s[1] - b.origin[1]) * b.out[1];
        return Math.abs(t - b.len / 2) < 0.05 && o > WALL_T / 2 && o < WALL_T / 2 + 0.4;
      });
      if (!sill) continue;
      for (let i = 0; i < m.positions.length / 3; i++) {
        const [x, y, z] = [
          m.positions[i * 3] ?? 0,
          m.positions[i * 3 + 1] ?? 0,
          m.positions[i * 3 + 2] ?? 0,
        ];
        const t = (x - b.origin[0]) * b.dir[0] + (y - b.origin[1]) * b.dir[1];
        const o = (x - b.origin[0]) * b.out[0] + (y - b.origin[1]) * b.out[1];
        // The outward face, 0.35–0.9 m below the sill (rain runs from under the string course).
        if (Math.abs(o - WALL_T / 2) > 0.04 || z > sill[2] - 0.35 || z < sill[2] - 0.9) continue;
        if (Math.abs(t - b.len / 2) < 0.12) under.push(lum(m, i));
        else if (Math.abs(t - b.len / 2) > 0.6 && t > 0 && t < b.len) beside.push(lum(m, i));
      }
    }
    expect(under.length).toBeGreaterThan(20);
    expect(mean(under)).toBeLessThan(mean(beside) * 0.92);
  });
});

describe('window reveal (D594)', () => {
  const coords = (b: Bay, m: Mesh, i: number): { t: number; o: number; z: number } => {
    const [x, y] = [
      (m.positions[i * 3] ?? 0) - b.origin[0],
      (m.positions[i * 3 + 1] ?? 0) - b.origin[1],
    ];
    return {
      t: x * b.dir[0] + y * b.dir[1],
      o: x * b.out[0] + y * b.out[1],
      z: m.positions[i * 3 + 2] ?? 0,
    };
  };

  /** Per pane: depth behind its shallower jamb's front, read on the jambs' inner arris (no sill). */
  function recesses(list: readonly Bay[], frames: Mesh, panes: Mesh): number[] {
    const out: number[] = [];
    for (const b of list) {
      const pane = Array.from({ length: panes.positions.length / 3 }, (_, i) =>
        coords(b, panes, i),
      ).filter((p) => p.t > 0 && p.t < b.len && Math.abs(p.o - WALL_T / 2) < 0.06);
      if (!pane.length) continue;
      const [t0, t1] = [Math.min(...pane.map((p) => p.t)), Math.max(...pane.map((p) => p.t))];
      const [z0, z1] = [Math.min(...pane.map((p) => p.z)), Math.max(...pane.map((p) => p.z))];
      const glass = Math.max(...pane.map((p) => p.o));
      const fronts = [t0, t1].map((edge) => {
        let front = Number.NEGATIVE_INFINITY;
        for (let i = 0; i < frames.positions.length / 3; i++) {
          const p = coords(b, frames, i);
          if (
            Math.abs(p.t - edge) < 1e-3 &&
            p.z >= z0 - 1e-3 &&
            p.z <= z1 + 1e-3 &&
            p.o > 0 &&
            p.o < 0.8
          )
            front = Math.max(front, p.o);
        }
        return front;
      });
      out.push(Math.min(...fronts) - glass);
    }
    return out;
  }

  /** `frames` with one bay's surround pushed back flush with its pane. */
  function flushOne(b: Bay, frames: Mesh, panes: Mesh): Mesh {
    const glass = Math.max(
      ...Array.from({ length: panes.positions.length / 3 }, (_, i) => coords(b, panes, i))
        .filter((p) => p.t > 0 && p.t < b.len && Math.abs(p.o - WALL_T / 2) < 0.06)
        .map((p) => p.o),
    );
    const positions = new Float32Array(frames.positions);
    for (let i = 0; i < positions.length / 3; i++) {
      const p = coords(b, frames, i);
      if (p.t <= 0 || p.t >= b.len || p.o <= glass || p.o > 0.8) continue;
      positions[i * 3] = (positions[i * 3] ?? 0) - b.out[0] * (p.o - glass);
      positions[i * 3 + 1] = (positions[i * 3 + 1] ?? 0) - b.out[1] * (p.o - glass);
    }
    return { ...frames, positions };
  }

  it('fails a single window flush with its jambs, though its sill and the others stand proud', () => {
    const list = wallCells('complete', 'intact', createRng(3));
    const w = walls(0, list, createRng(1), true, true);
    if (!w.frames || !w.windows) throw new Error('no windows');
    const b = list.find((x) => !x.door && x.dir[0] !== 0);
    if (!b) throw new Error('no side bay');
    const flush = flushOne(b, w.frames, w.windows);
    expect(Math.min(...recesses(list, flush, w.windows))).toBeLessThan(0.12);
  });

  for (const lod of [0, 1] as const)
    it(`LOD${lod}: every light sits at least 12 cm behind both its jambs`, () => {
      const list = wallCells('complete', 'intact', createRng(3));
      const w = walls(lod, list, createRng(1), true, true);
      if (!w.frames || !w.windows) throw new Error('no windows');
      const r = recesses(list, w.frames, w.windows);
      expect(r.length).toBe(w.sills.length);
      expect(Math.min(...r)).toBeGreaterThanOrEqual(0.12);
    });
});

describe('lamps behind the glass', () => {
  /** The distinct tones of a pane mesh, as red values. */
  const tones = (m: Mesh): Set<number> =>
    new Set(
      Array.from({ length: m.colors.length / 3 }, (_, i) =>
        Math.round((m.colors[i * 3] ?? 0) * 1000),
      ),
    );

  it('a hall on fire has no lit window beside its burnt wall', () => {
    const list = wallCells('complete', 'damaged', createRng(3));
    const w = walls(0, list, createRng(1), true, true, false, false);
    expect(w.windows).toBeNull();
    if (!w.dark) throw new Error('no dark panes');
    expect(Math.max(...w.dark.colors)).toBeLessThan(0.1);
  });
  it('no two lights of a lit window glow alike', () => {
    const list = wallCells('complete', 'intact', createRng(3));
    const w = walls(0, list, createRng(1), true, true);
    if (!w.windows) throw new Error('no windows');
    // Six lights a window; one flat tone was one card of colour.
    expect(tones(w.windows).size).toBeGreaterThan(w.sills.length * 4);
  });
});

describe('the gable and the porch', () => {
  for (const lod of [0, 1] as const)
    it(`LOD${lod}: the moulding round the oculus faces out`, () => {
      const m = gables(lod, true).oculus?.ring;
      if (!m) throw new Error('no oculus');
      const b = boundsOf(m);
      const z0 = (b.min[2] + b.max[2]) / 2;
      let [inward, seen] = [0, 0];
      for (let t = 0; t < m.indices.length; t += 3) {
        const [p, q, r] = cornersOf(m, t).map((c) => c.p) as [Vec3, Vec3, Vec3];
        // (Inside 64 cm there is iron tracery too, whose bars have a back.)
        if (Math.max(...[p, q, r].map((v) => dmath.hypot(v[1], v[2] - z0))) < 0.64) continue;
        seen++;
        const n = cross(p, q, r);
        const c = [0, 1, 2].map(
          (k) => ((p[k] ?? 0) + (q[k] ?? 0) + (r[k] ?? 0)) / 3,
        ) as unknown as Vec3;
        // The middle of the moulding's own section, beside this face.
        const away = dmath.hypot(c[1], c[2] - z0) || 1;
        const core: Vec3 = [
          b.min[0] + 0.07,
          (c[1] / away) * 0.72,
          z0 + ((c[2] - z0) / away) * 0.72,
        ];
        if (n[0] * (c[0] - core[0]) + n[1] * (c[1] - core[1]) + n[2] * (c[2] - core[2]) < 0)
          inward++;
      }
      expect(inward).toBe(0);
      expect(seen).toBeGreaterThan(60);
    });
  it('LOD2: no porch post stands open beside the beam it carries', () => {
    const m = porch(2);
    // Posts 42 cm deep, the beam 30: what of the head stuck out had no top.
    for (const y of [2.1, -2.1])
      for (const dx of [-0.18, 0, 0.18])
        expect([y, dx, topAt(m, HALF_X + 2 + dx, y)]).not.toContain(null);
  });
});

describe('a hall on fire', () => {
  it('keeps the names of its panes, and none of them glows', () => {
    const of = (a: typeof rts_barracks) => {
      const { parts, glow } = compiled(a, 0);
      const lit = (glow ?? []).flatMap((g) => g.parts);
      return ['windows', 'oculus'].map((n) => [parts.some((p) => p.name === n), lit.includes(n)]);
    };
    expect(of(rts_barracks)).toEqual([
      [true, true],
      [true, true],
    ]);
    expect(of(rts_barracks_damaged)).toEqual([
      [true, false],
      [true, false],
    ]);
  }, 120_000);
});

describe('a breach in an unroofed wall', () => {
  /** Blocks standing on nothing: the cell under them is gone. */
  const hanging = (list: readonly Bay[]): number =>
    list
      .filter((b) => !b.door)
      .reduce(
        (n, b) =>
          n +
          b.cells.reduce(
            (k, row, r) => k + row.filter((on, c) => on && r > 0 && !b.cells[r - 1]?.[c]).length,
            0,
          ),
        0,
      );
  it('counts a block left over a hole', () => {
    const list = bays();
    const row = list.find((b) => b.id === 'right_1')?.cells[3];
    if (row) row[0] = false;
    expect(hanging(list)).toBe(1);
  });
  it('takes the courses above it down too', () => {
    for (let seed = 1; seed < 12; seed++)
      expect(hanging(wallCells('scaffold', 'damaged', createRng(seed)))).toBe(0);
  });
});
